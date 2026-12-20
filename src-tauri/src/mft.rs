//! Turbo scan for Windows: reads the NTFS file table ($MFT) of a drive in one pass instead of asking
//! for every folder, the way fast search tools do. Opening a drive this way needs admin rights, so the app
//! runs itself elevated (`disk-city.exe --mft C: <json> <idx>`) for just this job; that copy writes the scan
//! to the given files and exits. Read-only: the drive is opened for reading and nothing is written to it.

use crate::scan::{self, Ctx, Ent, Source};
use std::path::Path;

const FILE_SIG: &[u8; 4] = b"FILE";

fn u16le(b: &[u8], o: usize) -> u16 {
    u16::from_le_bytes([b[o], b[o + 1]])
}
fn u32le(b: &[u8], o: usize) -> u32 {
    u32::from_le_bytes(b[o..o + 4].try_into().unwrap())
}
fn u64le(b: &[u8], o: usize) -> u64 {
    u64::from_le_bytes(b[o..o + 8].try_into().unwrap())
}
/// NTFS time (100 ns steps since 1601) to Unix seconds.
fn unix(ft: u64) -> u64 {
    (ft / 10_000_000).saturating_sub(11_644_473_600)
}

/// What one record contributes. `target` is the base record it belongs to.
#[derive(Default, Debug, PartialEq)]
pub struct Rec {
    pub target: u32,
    pub in_use: bool,
    pub dir: bool,
    pub base: bool,
    pub name: Option<(String, u8)>, // name and its namespace (0 POSIX, 1 Win32, 2 DOS, 3 both)
    pub parent: u32,
    pub size: Option<u64>,
    pub mtime: Option<u64>,
    pub reparse: Option<bool>,
}

/// Undo the "update sequence" NTFS stamps on the last two bytes of every sector of a record.
pub fn fixup(buf: &mut [u8], sector: usize) -> bool {
    if buf.len() < 48 {
        return false;
    }
    let off = u16le(buf, 4) as usize;
    let cnt = u16le(buf, 6) as usize;
    if cnt < 2 || off + cnt * 2 > buf.len() {
        return false;
    }
    let usn = [buf[off], buf[off + 1]];
    for i in 1..cnt {
        let end = i * sector - 2;
        if end + 2 > buf.len() || buf[end..end + 2] != usn {
            return false;
        }
        buf[end] = buf[off + i * 2];
        buf[end + 1] = buf[off + i * 2 + 1];
    }
    true
}

/// Reads one (already fixed-up) FILE record numbered `no`.
pub fn parse(b: &[u8], no: u32) -> Option<Rec> {
    if b.len() < 56 || &b[0..4] != FILE_SIG {
        return None;
    }
    let flags = u16le(b, 0x16);
    let base_ref = u64le(b, 0x20) & 0xFFFF_FFFF_FFFF;
    let mut r = Rec { target: if base_ref == 0 { no } else { base_ref as u32 }, in_use: flags & 1 != 0, dir: flags & 2 != 0, base: base_ref == 0, ..Default::default() };
    let mut o = u16le(b, 0x14) as usize;
    while o + 16 <= b.len() {
        let typ = u32le(b, o);
        if typ == 0xFFFF_FFFF {
            break;
        }
        let len = u32le(b, o + 4) as usize;
        if len < 16 || o + len > b.len() {
            break;
        }
        let a = &b[o..o + len];
        let nonres = a[8] != 0;
        let name_len = a[9];
        match typ {
            0x10 if !nonres && len >= 0x18 => {
                let v = u16le(a, 0x14) as usize;
                if v + 0x24 <= a.len() {
                    r.mtime = Some(unix(u64le(a, v + 0x08)));
                    r.reparse = Some(u32le(a, v + 0x20) & 0x400 != 0);
                }
            }
            0x30 if !nonres && len >= 0x18 => {
                let v = u16le(a, 0x14) as usize;
                if v + 0x42 <= a.len() {
                    let ns = a[v + 0x41];
                    let n = a[v + 0x40] as usize;
                    let better = match &r.name { None => true, Some((_, old)) => *old == 2 && ns != 2 };
                    if better && v + 0x42 + n * 2 <= a.len() {
                        let w: Vec<u16> = (0..n).map(|i| u16le(a, v + 0x42 + i * 2)).collect();
                        r.name = Some((String::from_utf16_lossy(&w), ns));
                        r.parent = (u64le(a, v) & 0xFFFF_FFFF_FFFF) as u32;
                    }
                }
            }
            0x80 if name_len == 0 => {
                if nonres {
                    if len >= 0x38 && u64le(a, 0x10) == 0 {
                        r.size = Some(u64le(a, 0x30));
                    }
                } else if len >= 0x14 {
                    r.size = Some(u32le(a, 0x10) as u64);
                }
            }
            _ => {}
        }
        o += len;
    }
    Some(r)
}

/// Data runs of a non-resident attribute: (first cluster, number of clusters). Sparse runs are skipped.
pub fn runs(a: &[u8]) -> Vec<(u64, u64)> {
    let mut out = Vec::new();
    let mut o = u16le(a, 0x20) as usize;
    let mut lcn: i64 = 0;
    while o < a.len() && a[o] != 0 {
        let h = a[o];
        let (ls, os) = ((h & 0xF) as usize, (h >> 4) as usize);
        if ls == 0 || o + 1 + ls + os > a.len() {
            break;
        }
        let mut len: u64 = 0;
        for i in 0..ls {
            len |= (a[o + 1 + i] as u64) << (8 * i);
        }
        if os > 0 {
            let mut off: i64 = 0;
            for i in 0..os {
                off |= (a[o + 1 + ls + i] as i64) << (8 * i);
            }
            if a[o + ls + os] & 0x80 != 0 {
                off -= 1 << (8 * os); // negative jump
            }
            lcn += off;
            out.push((lcn as u64, len));
        }
        o += 1 + ls + os;
    }
    out
}

/// The whole file table, folded into a tree of names and sizes.
pub struct Table {
    name: Vec<String>,
    dir: Vec<bool>,
    skip: Vec<bool>,
    size: Vec<u64>,
    mtime: Vec<u64>,
    /// children of record i are kids[start[i]..start[i+1]]
    start: Vec<u32>,
    kids: Vec<u32>,
}

impl Table {
    /// Builds the table from parsed records (index = record number).
    pub fn build(n: usize, recs: impl Iterator<Item = Rec>) -> Table {
        let mut name = vec![String::new(); n];
        let mut ns = vec![255u8; n];
        let mut parent = vec![u32::MAX; n];
        let mut dir = vec![false; n];
        let mut used = vec![false; n];
        let mut skip = vec![false; n];
        let mut size = vec![0u64; n];
        let mut mtime = vec![0u64; n];
        for r in recs {
            let t = r.target as usize;
            if t >= n {
                continue;
            }
            if r.base {
                used[t] = r.in_use;
                dir[t] = r.dir;
            }
            if let Some((nm, s)) = r.name {
                let better = ns[t] == 255 || (ns[t] == 2 && s != 2);
                if better {
                    name[t] = nm;
                    ns[t] = s;
                    parent[t] = r.parent;
                }
            }
            if let Some(s) = r.size {
                size[t] = s;
            }
            if let Some(m) = r.mtime {
                mtime[t] = m;
            }
            if let Some(rp) = r.reparse {
                skip[t] = rp;
            }
        }
        // Children lists, without NTFS's own hidden files (records below 16, except the root, 5).
        let mut count = vec![0u32; n + 1];
        let ok = |i: usize| used[i] && (i >= 16) && (parent[i] as usize) < n && parent[i] as usize != i && ns[i] != 255;
        for i in 0..n {
            if ok(i) {
                count[parent[i] as usize] += 1;
            }
        }
        let mut start = vec![0u32; n + 1];
        for i in 0..n {
            start[i + 1] = start[i] + count[i];
        }
        let mut fill = start.clone();
        let mut kids = vec![0u32; start[n] as usize];
        for i in 0..n {
            if ok(i) {
                let p = parent[i] as usize;
                kids[fill[p] as usize] = i as u32;
                fill[p] += 1;
            }
        }
        Table { name, dir, skip, size, mtime, start, kids }
    }
}

impl Source for Table {
    fn list(&self, _ctx: &Ctx, _path: &Path, id: u32) -> Option<Vec<Ent>> {
        let i = id as usize;
        if i + 1 >= self.start.len() {
            return None;
        }
        Some(
            self.kids[self.start[i] as usize..self.start[i + 1] as usize]
                .iter()
                .map(|&k| {
                    let k = k as usize;
                    Ent { name: self.name[k].clone(), dir: self.dir[k], size: if self.dir[k] { 0 } else { self.size[k] }, mtime: self.mtime[k], skip: self.skip[k], id: k as u32 }
                })
                .collect(),
        )
    }
}

/// Reads the file table of `drive` ("C:"). `tick(records read, records in all)` reports progress.
#[cfg(windows)]
pub fn read_table(drive: &str, tick: &dyn Fn(u64, u64)) -> Result<Table, String> {
    use std::os::windows::fs::FileExt;
    let vol = std::fs::File::open(format!("\\\\.\\{}", drive)).map_err(|e| format!("Couldn't open the drive: {}", e))?;
    let mut boot = vec![0u8; 512];
    vol.seek_read(&mut boot, 0).map_err(|e| e.to_string())?;
    if &boot[3..7] != b"NTFS" {
        return Err("Turbo scan only works on NTFS drives.".into());
    }
    let sector = u16le(&boot, 0x0B) as u64;
    let spc = boot[0x0D] as u64;
    let spc = if spc > 0x80 { 1u64 << (256 - spc) } else { spc };
    let cluster = sector * spc;
    let mft_lcn = u64le(&boot, 0x30);
    let cpr = boot[0x40] as i8;
    let rec = if cpr > 0 { cpr as u64 * cluster } else { 1u64 << (-(cpr as i32)) };
    if sector == 0 || cluster == 0 || rec < 512 || rec > 65536 {
        return Err("This drive's layout isn't one Disk City knows.".into());
    }
    // Record 0 is the file table itself: its $DATA says where the rest of it lives.
    let mut r0 = vec![0u8; rec as usize];
    vol.seek_read(&mut r0, mft_lcn * cluster).map_err(|e| e.to_string())?;
    if !fixup(&mut r0, sector as usize) {
        return Err("The file table looks damaged.".into());
    }
    let (mut table_runs, mut table_size) = (Vec::new(), 0u64);
    let mut o = u16le(&r0, 0x14) as usize;
    while o + 16 <= r0.len() {
        let typ = u32le(&r0, o);
        let len = u32le(&r0, o + 4) as usize;
        if typ == 0xFFFF_FFFF || len < 16 || o + len > r0.len() {
            break;
        }
        if typ == 0x80 && r0[o + 8] != 0 && r0[o + 9] == 0 {
            table_runs = runs(&r0[o..o + len]);
            table_size = u64le(&r0, o + 0x30);
        }
        o += len;
    }
    if table_runs.is_empty() {
        return Err("Couldn't find the file table.".into());
    }
    let n = (table_size / rec) as usize;
    let mut recs = Vec::with_capacity(n);
    let chunk = (4 * 1024 * 1024 / cluster).max(1);
    let mut no: u64 = 0;
    let mut buf = Vec::new();
    for (lcn, len) in table_runs {
        let mut done = 0;
        while done < len && no < n as u64 {
            let take = chunk.min(len - done);
            buf.resize((take * cluster) as usize, 0);
            vol.seek_read(&mut buf, (lcn + done) * cluster).map_err(|e| e.to_string())?;
            for piece in buf.chunks_exact_mut(rec as usize) {
                if no >= n as u64 {
                    break;
                }
                if fixup(piece, sector as usize) {
                    if let Some(r) = parse(piece, no as u32) {
                        if r.in_use || !r.base {
                            recs.push(r);
                        }
                    }
                }
                no += 1;
            }
            done += take;
            tick(no, n as u64);
        }
    }
    Ok(Table::build(n, recs.into_iter()))
}

/// The elevated copy's job: scan `drive` through its file table and write the scan and totals index.
#[cfg(windows)]
pub fn cli(drive: &str, json_out: &str, idx_out: &str) -> i32 {
    use serde_json::json;
    let prog = format!("{}.progress", json_out);
    let fail = |e: String| {
        let _ = std::fs::write(format!("{}.err", json_out), e);
        1
    };
    let root = match scan::drive_root(drive) {
        Ok(r) => r,
        Err(e) => return fail(e),
    };
    let d = root.to_string_lossy().trim_end_matches('\\').to_string();
    let used = scan::drives().into_iter().find(|x| x.n.eq_ignore_ascii_case(&d)).map(|x| x.used_bytes()).unwrap_or(0);
    let table = match read_table(&d, &|got, all| {
        let _ = std::fs::write(&prog, json!({ "files": got, "bytes": (used as f64 * got as f64 / all.max(1) as f64) as u64, "used": used, "path": "Reading the file table…" }).to_string());
    }) {
        Ok(t) => t,
        Err(e) => return fail(e),
    };
    match scan::scan_with(&root, &table, &|v| {
        let _ = std::fs::write(&prog, v.to_string());
    }) {
        Ok(out) => {
            let names_out = std::path::Path::new(idx_out).with_extension("names");
            if let Err(e) = std::fs::write(idx_out, scan::idx_bytes(&out.idx))
                .and_then(|_| std::fs::write(&names_out, &out.names))
                .and_then(|_| std::fs::write(json_out, &out.json))
            {
                return fail(e.to_string());
            }
            0
        }
        Err(e) => fail(e),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A tiny made-up FILE record: one $STANDARD_INFORMATION, one $FILE_NAME and a resident $DATA.
    fn record(no_parent: u64, name: &str, size: u32, dir: bool) -> Vec<u8> {
        let mut b = vec![0u8; 1024];
        b[0..4].copy_from_slice(b"FILE");
        b[4..6].copy_from_slice(&0x30u16.to_le_bytes()); // update sequence at 0x30
        b[6..8].copy_from_slice(&3u16.to_le_bytes()); // 1 + two sectors
        b[0x30..0x32].copy_from_slice(&[0xAB, 0xCD]);
        b[0x32..0x34].copy_from_slice(&[0x11, 0x22]);
        b[0x34..0x36].copy_from_slice(&[0x33, 0x44]);
        b[0x14..0x16].copy_from_slice(&0x38u16.to_le_bytes());
        b[0x16..0x18].copy_from_slice(&(1u16 | if dir { 2 } else { 0 }).to_le_bytes());
        let mut o = 0x38;
        // $STANDARD_INFORMATION, value at +0x18, 0x48 long
        let si_len = 0x18 + 0x48;
        b[o..o + 4].copy_from_slice(&0x10u32.to_le_bytes());
        b[o + 4..o + 8].copy_from_slice(&(si_len as u32).to_le_bytes());
        b[o + 0x14..o + 0x16].copy_from_slice(&0x18u16.to_le_bytes());
        let ft: u64 = (1_700_000_000 + 11_644_473_600) * 10_000_000;
        b[o + 0x18 + 8..o + 0x18 + 16].copy_from_slice(&ft.to_le_bytes());
        o += si_len;
        // $FILE_NAME
        let w: Vec<u16> = name.encode_utf16().collect();
        let fn_len = (0x18 + 0x42 + w.len() * 2 + 7) & !7;
        b[o..o + 4].copy_from_slice(&0x30u32.to_le_bytes());
        b[o + 4..o + 8].copy_from_slice(&(fn_len as u32).to_le_bytes());
        b[o + 0x14..o + 0x16].copy_from_slice(&0x18u16.to_le_bytes());
        let v = o + 0x18;
        b[v..v + 8].copy_from_slice(&no_parent.to_le_bytes());
        b[v + 0x40] = w.len() as u8;
        b[v + 0x41] = 1;
        for (i, c) in w.iter().enumerate() {
            b[v + 0x42 + i * 2..v + 0x44 + i * 2].copy_from_slice(&c.to_le_bytes());
        }
        o += fn_len;
        // resident $DATA
        b[o..o + 4].copy_from_slice(&0x80u32.to_le_bytes());
        b[o + 4..o + 8].copy_from_slice(&0x18u32.to_le_bytes());
        b[o + 0x10..o + 0x14].copy_from_slice(&size.to_le_bytes());
        o += 0x18;
        b[o..o + 4].copy_from_slice(&0xFFFF_FFFFu32.to_le_bytes());
        // stamp the sector ends the way NTFS does
        b[510..512].copy_from_slice(&[0xAB, 0xCD]);
        b[1022..1024].copy_from_slice(&[0xAB, 0xCD]);
        // what was really there goes in the update sequence array
        b[0x32..0x34].copy_from_slice(&[0, 0]);
        b[0x34..0x36].copy_from_slice(&[0, 0]);
        b
    }

    #[test]
    fn parses_a_record() {
        let mut b = record(5, "hello.txt", 1234, false);
        assert!(fixup(&mut b, 512));
        let r = parse(&b, 40).unwrap();
        assert_eq!(r.target, 40);
        assert!(r.in_use && r.base && !r.dir);
        assert_eq!(r.name, Some(("hello.txt".to_string(), 1)));
        assert_eq!(r.parent, 5);
        assert_eq!(r.size, Some(1234));
        assert_eq!(r.mtime, Some(1_700_000_000));
        assert_eq!(r.reparse, Some(false));
    }

    #[test]
    fn rejects_a_torn_record() {
        let mut b = record(5, "x", 1, false);
        b[1022] = 0; // a sector that was not fully written
        assert!(!fixup(&mut b, 512));
    }

    #[test]
    fn decodes_runs() {
        // header at 0x20 -> runs start at 0x40: 0x21 len=0x18 off=0x34 ; 0x11 len=0x10 off=-0x10 ; end
        let mut a = vec![0u8; 0x50];
        a[0x20..0x22].copy_from_slice(&0x40u16.to_le_bytes());
        a[0x40..0x44].copy_from_slice(&[0x11, 0x18, 0x34, 0x11]);
        a[0x44..0x47].copy_from_slice(&[0x10, 0xF0, 0x00]);
        assert_eq!(runs(&a), vec![(0x34, 0x18), (0x24, 0x10)]);
    }

    #[test]
    fn builds_a_tree_and_scans_it() {
        // 5 = root; 16 = folder "docs" in root; 17 = file in docs; 18 = file in root; 3 = hidden NTFS file
        let mk = |t: u32, nm: &str, p: u32, size: u64, dir: bool| Rec { target: t, in_use: true, dir, base: true, name: Some((nm.into(), 1)), parent: p, size: Some(size), mtime: Some(0), reparse: Some(false) };
        let t = Table::build(20, vec![mk(5, ".", 5, 0, true), mk(16, "docs", 5, 0, true), mk(17, "a.bin", 16, 300, false), mk(18, "b.bin", 5, 50, false), mk(3, "$LogFile", 5, 999, false)].into_iter());
        let names: Vec<String> = t.kids[t.start[5] as usize..t.start[6] as usize].iter().map(|&k| t.name[k as usize].clone()).collect();
        assert_eq!(names, vec!["docs".to_string(), "b.bin".to_string()]);
        assert_eq!(t.kids[t.start[16] as usize..t.start[17] as usize], [17]);
    }
}
