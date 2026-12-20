//! Read-only drive scanner for Windows and macOS. Walks folders in parallel and returns the JSON shape
//! the viewer reads (window.DISK): folder tree pruned to what matters, junk, old installers, big files.
//! It never changes, moves or deletes anything.

use rayon::prelude::*;
use serde::Serialize;
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf, MAIN_SEPARATOR};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

const MB: u64 = 1_048_576;
const CACHE: &[&str] = &[
    "cache", "caches", "cache_data", "code cache", "gpucache", "cache2", "shadercache", "dxcache",
    "grshadercache", "crashdumps", "inetcache", "d3dscache", "nv_cache",
];
const DEV_JUNK: &[&str] = &["node_modules", "__pycache__", ".venv", ".gradle", "deriveddata"];
const INSTALLER_EXT: &[&str] = &["exe", "msi", "iso", "zip", "rar", "7z", "dmg", "pkg"];

#[cfg(windows)]
pub const OS: &str = "windows";
#[cfg(target_os = "macos")]
pub const OS: &str = "mac";
#[cfg(all(unix, not(target_os = "macos")))]
pub const OS: &str = "linux";

#[derive(Serialize, Clone)]
pub struct Drive {
    pub n: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub label: String,
    total: f64,
    free: f64,
}

impl Drive {
    #[allow(dead_code)]
    pub fn used_bytes(&self) -> u64 {
        ((self.total - self.free) * MB as f64) as u64
    }
}

struct Node {
    n: String,
    s: u64,
    k: u64,
    m: String,
    f: bool,
    c: Vec<Node>,
}

struct Item {
    p: String,
    s: u64,
    m: String,
    cat: Option<&'static str>,
}

/// One entry of a folder listing, from the file system or from the NTFS file table.
pub(crate) struct Ent {
    pub name: String,
    pub dir: bool,
    pub size: u64,
    pub mtime: u64,
    /// links, junctions, cloud placeholders, other volumes: never walked or counted
    pub skip: bool,
    /// the folder's record number when the source is the file table
    pub id: u32,
}

/// Where folder listings come from.
pub(crate) trait Source: Sync {
    fn list(&self, ctx: &Ctx, path: &Path, id: u32) -> Option<Vec<Ent>>;
}

/// The normal way: ask the file system, folder by folder.
pub(crate) struct FsSource;
impl Source for FsSource {
    fn list(&self, ctx: &Ctx, path: &Path, _id: u32) -> Option<Vec<Ent>> {
        let rd = fs::read_dir(path).ok()?;
        Some(
            rd.flatten()
                .filter_map(|e| {
                    // A DirEntry's metadata does not follow links, and on Windows it comes with the listing.
                    let md = e.metadata().ok()?;
                    Some(Ent {
                        name: e.file_name().to_string_lossy().into_owned(),
                        dir: md.is_dir(),
                        size: if md.is_dir() { 0 } else { disk_size(&md) },
                        mtime: md.modified().map(secs).unwrap_or(0),
                        skip: skip_entry(ctx, &md),
                        id: 0,
                    })
                })
                .collect(),
        )
    }
}

/// FNV-1a of a lowercase path: the key of the per-folder totals the live watcher keeps.
pub fn fnv(s: &str) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}
pub fn key(p: &Path) -> u64 {
    fnv(&lower(p))
}

/// (folder key, bytes of the files directly in it, bytes of everything under it)
pub type IdxEntry = [u64; 3];

pub(crate) struct Ctx {
    files: AtomicU64,
    bytes: AtomicU64,
    unreadable: AtomicU64,
    bin: AtomicU64,
    current: Mutex<String>,
    junk: Mutex<Vec<Item>>,
    big: Mutex<Vec<Item>>,
    installers: Mutex<Vec<Item>>,
    downloads: String,
    user_temp: String,
    sys_temp: String,
    /// Junk is never offered under these (the OS's own folders).
    no_junk: Vec<String>,
    /// Never walked into: other volumes and system mirrors.
    skip: Vec<String>,
    bin_path: String,
    #[allow(dead_code)]
    root_dev: Option<u64>,
    month_ago: u64,
    idx: Mutex<Vec<IdxEntry>>,
    /// every file and folder name, for instant search (see search.rs)
    names: Mutex<String>,
}

pub fn mb(b: u64) -> f64 {
    (b as f64 / MB as f64 * 10.0).round() / 10.0
}

fn secs(t: SystemTime) -> u64 {
    t.duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

pub fn lower(p: &Path) -> String {
    let s = p.to_string_lossy().to_lowercase();
    if s.len() > 1 { s.trim_end_matches(MAIN_SEPARATOR).to_string() } else { s }
}

/// True when `low` is inside folder `dir` (both lowercase).
fn under(low: &str, dir: &str) -> bool {
    let d = dir.trim_end_matches(MAIN_SEPARATOR);
    low.len() > d.len() && low.starts_with(d) && low[d.len()..].starts_with(MAIN_SEPARATOR)
}

fn home_dir() -> PathBuf {
    let v = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
    PathBuf::from(std::env::var(v).unwrap_or_default())
}

/// Unix seconds to YYYY-MM-DD (UTC; the viewer only shows the day).
pub fn day(t: u64) -> String {
    if t == 0 {
        return String::new();
    }
    let z = (t / 86400) as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{:04}-{:02}-{:02}", y, m, d)
}

/* ---------------- Windows ---------------- */

#[cfg(windows)]
fn now_local() -> String {
    use windows_sys::Win32::Foundation::SYSTEMTIME;
    use windows_sys::Win32::System::SystemInformation::GetLocalTime;
    let mut st: SYSTEMTIME = unsafe { std::mem::zeroed() };
    unsafe { GetLocalTime(&mut st) };
    format!("{:04}-{:02}-{:02} {:02}:{:02}", st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute)
}

/// Fixed, removable and RAM drives that report a size. Network and CD drives are left out.
#[cfg(windows)]
pub fn drives() -> Vec<Drive> {
    use windows_sys::Win32::Storage::FileSystem::{GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives};
    let wide = |s: &str| -> Vec<u16> { s.encode_utf16().chain(Some(0)).collect() };
    let mask = unsafe { GetLogicalDrives() };
    let mut out = Vec::new();
    for i in 0..26u32 {
        if mask & (1 << i) == 0 {
            continue;
        }
        let letter = (b'A' + i as u8) as char;
        let root = wide(&format!("{}:\\", letter));
        let kind = unsafe { GetDriveTypeW(root.as_ptr()) };
        if kind != 2 && kind != 3 && kind != 6 {
            continue;
        }
        let (mut avail, mut total, mut free) = (0u64, 0u64, 0u64);
        let ok = unsafe { GetDiskFreeSpaceExW(root.as_ptr(), &mut avail, &mut total, &mut free) };
        if ok == 0 || total == 0 {
            continue;
        }
        out.push(Drive { n: format!("{}:", letter), label: String::new(), total: mb(total), free: mb(free) });
    }
    out
}

/// "C:" -> "C:\" after checking it is a real drive on this PC.
#[cfg(windows)]
pub fn drive_root(drive: &str) -> Result<PathBuf, String> {
    let d = drive.trim().trim_end_matches('\\').to_uppercase();
    let b = d.as_bytes();
    if b.len() != 2 || !b[0].is_ascii_uppercase() || b[1] != b':' {
        return Err(format!("{} isn't a drive name.", drive));
    }
    if !drives().iter().any(|x| x.n == d) {
        return Err(format!("Drive {} isn't available.", d));
    }
    Ok(PathBuf::from(format!("{}\\", d)))
}

#[cfg(windows)]
fn skip_entry(_ctx: &Ctx, md: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const REPARSE_POINT: u32 = 0x400;
    md.file_attributes() & REPARSE_POINT != 0 // junctions, symlinks, cloud placeholders
}

#[cfg(windows)]
pub fn disk_size(md: &fs::Metadata) -> u64 {
    md.len()
}

/* ---------------- macOS (and other Unix) ---------------- */

#[cfg(unix)]
fn now_local() -> String {
    let t = unsafe { libc::time(std::ptr::null_mut()) };
    let mut tm: libc::tm = unsafe { std::mem::zeroed() };
    unsafe { libc::localtime_r(&t, &mut tm) };
    format!("{:04}-{:02}-{:02} {:02}:{:02}", tm.tm_year + 1900, tm.tm_mon + 1, tm.tm_mday, tm.tm_hour, tm.tm_min)
}

/// (total, free, is a local disk)
#[cfg(unix)]
fn space(p: &Path) -> Option<(u64, u64, bool)> {
    use std::ffi::CString;
    use std::os::unix::ffi::OsStrExt;
    let c = CString::new(p.as_os_str().as_bytes()).ok()?;
    #[cfg(target_os = "macos")]
    {
        let mut s: libc::statfs = unsafe { std::mem::zeroed() };
        if unsafe { libc::statfs(c.as_ptr(), &mut s) } != 0 {
            return None;
        }
        let bs = s.f_bsize as u64;
        let local = (s.f_flags as u64) & (libc::MNT_LOCAL as u64) != 0;
        Some((s.f_blocks as u64 * bs, s.f_bavail as u64 * bs, local))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
        if unsafe { libc::statvfs(c.as_ptr(), &mut s) } != 0 {
            return None;
        }
        let bs = s.f_frsize as u64;
        Some((s.f_blocks as u64 * bs, s.f_bavail as u64 * bs, true))
    }
}

#[cfg(unix)]
fn dev_of(p: &Path) -> Option<u64> {
    use std::os::unix::fs::MetadataExt;
    fs::metadata(p).ok().map(|m| m.dev() as u64)
}

/// The startup disk plus local volumes mounted under /Volumes. Network shares are left out.
#[cfg(unix)]
pub fn drives() -> Vec<Drive> {
    let mut cands: Vec<(PathBuf, String)> = vec![(PathBuf::from("/"), if cfg!(target_os = "macos") { "Macintosh HD".into() } else { "System disk".into() })];
    if cfg!(target_os = "macos") {
        let parent = dev_of(Path::new("/Volumes"));
        if let Ok(rd) = fs::read_dir("/Volumes") {
            for e in rd.flatten() {
                if e.file_type().map(|t| t.is_symlink()).unwrap_or(true) {
                    continue; // "Macintosh HD" is a link back to /
                }
                let p = e.path();
                if dev_of(&p).is_none() || dev_of(&p) == parent {
                    continue; // not a mount point
                }
                cands.push((p, e.file_name().to_string_lossy().into_owned()));
            }
        }
    }
    let mut out = Vec::new();
    for (p, label) in cands {
        if let Some((total, free, local)) = space(&p) {
            if total == 0 || !local {
                continue;
            }
            out.push(Drive { n: p.to_string_lossy().into_owned(), label, total: mb(total), free: mb(free) });
        }
    }
    out
}

/// "/" or "/Volumes/Name", after checking it is a disk on this Mac.
#[cfg(unix)]
pub fn drive_root(drive: &str) -> Result<PathBuf, String> {
    if !drives().iter().any(|x| x.n == drive) {
        return Err(format!("{} isn't available.", drive));
    }
    Ok(PathBuf::from(drive))
}

#[cfg(unix)]
fn skip_entry(ctx: &Ctx, md: &fs::Metadata) -> bool {
    use std::os::unix::fs::MetadataExt;
    if md.file_type().is_symlink() {
        return true; // never follow links
    }
    match ctx.root_dev {
        Some(d) if md.is_dir() => md.dev() as u64 != d, // stay on the disk being scanned
        _ => false,
    }
}

/// Space actually used on disk: sparse files and iCloud placeholders count for what they take.
#[cfg(unix)]
pub fn disk_size(md: &fs::Metadata) -> u64 {
    use std::os::unix::fs::MetadataExt;
    md.blocks() * 512
}

/* ---------------- shared ---------------- */

fn used_bytes(root: &Path) -> u64 {
    let d = root.to_string_lossy().trim_end_matches('\\').to_string();
    drives()
        .into_iter()
        .find(|x| x.n.eq_ignore_ascii_case(&d))
        .map(|x| ((x.total - x.free) * MB as f64) as u64)
        .unwrap_or(0)
}

fn junk_cat(ctx: &Ctx, name: &str, full: &Path, parent: &Path) -> Option<&'static str> {
    let low = lower(full);
    let n = name.to_lowercase();
    if low == ctx.user_temp || (!ctx.sys_temp.is_empty() && low == ctx.sys_temp) {
        return Some("Temp files");
    }
    if ctx.no_junk.iter().any(|d| low == *d || under(&low, d)) {
        return None;
    }
    if DEV_JUNK.contains(&n.as_str()) {
        return Some("Developer junk");
    }
    if n == "target" && parent.join("Cargo.toml").exists() {
        return Some("Developer junk");
    }
    if CACHE.contains(&n.as_str()) {
        return Some("Caches");
    }
    None
}

fn scan_dir<S: Source>(ctx: &Ctx, src: &S, path: &Path, id: u32, name: String, mtime: u64, depth: u32, in_junk: bool) -> Node {
    let mut node = Node { n: name, s: 0, k: 0, m: day(mtime), f: false, c: Vec::new() };
    if depth <= 3 {
        if let Ok(mut c) = ctx.current.lock() {
            *c = path.to_string_lossy().into_owned();
        }
    }
    let ents = match src.list(ctx, path, id) {
        Some(v) => v,
        None => {
            ctx.unreadable.fetch_add(1, Relaxed);
            return node;
        }
    };
    let in_downloads = under(&lower(path), &ctx.downloads) || lower(path) == ctx.downloads;
    let mut dirs = Vec::new();
    let mut names: Vec<(String, u64)> = Vec::new();
    for e in ents {
        if e.skip {
            continue;
        }
        if e.dir {
            let p = path.join(&e.name);
            if !ctx.skip.contains(&lower(&p)) {
                dirs.push((p, e.name, e.id, e.mtime));
            }
            continue;
        }
        let size = e.size;
        names.push((e.name.clone(), size));
        node.s += size;
        node.k += 1;
        ctx.files.fetch_add(1, Relaxed);
        ctx.bytes.fetch_add(size, Relaxed);
        let mt = e.mtime;
        if size >= 100 * MB {
            let p = path.join(&e.name).to_string_lossy().into_owned();
            ctx.big.lock().unwrap().push(Item { p, s: size, m: day(mt), cat: None });
            node.c.push(Node { n: e.name.clone(), s: size, k: 1, m: day(mt), f: true, c: Vec::new() });
        }
        if in_downloads && size > 10 * MB && mt < ctx.month_ago {
            let ext = Path::new(&e.name).extension().map(|x| x.to_string_lossy().to_lowercase());
            if ext.map_or(false, |x| INSTALLER_EXT.contains(&x.as_str())) {
                let p = path.join(&e.name).to_string_lossy().into_owned();
                ctx.installers.lock().unwrap().push(Item { p, s: size, m: day(mt), cat: None });
            }
        }
    }
    let direct = node.s;
    let kids: Vec<(Node, Option<&'static str>, PathBuf)> = dirs
        .into_par_iter()
        .map(|(p, n, cid, mt)| {
            let cat = if in_junk { None } else { junk_cat(ctx, &n, &p, path) };
            let ch = scan_dir(ctx, src, &p, cid, n, mt, depth + 1, in_junk || cat.is_some());
            (ch, cat, p)
        })
        .collect();
    for (ch, cat, p) in kids {
        node.s += ch.s;
        node.k += ch.k;
        if let Some(c) = cat {
            if ch.s > 20 * MB {
                let ps = p.to_string_lossy().into_owned();
                ctx.junk.lock().unwrap().push(Item { p: ps, s: ch.s, m: ch.m.clone(), cat: Some(c) });
            }
        }
        if lower(&p) == ctx.bin_path {
            ctx.bin.store(ch.s, Relaxed);
        }
        node.c.push(ch);
    }
    ctx.idx.lock().unwrap().push([key(path), direct, node.s]);
    let mut block = String::new();
    crate::search::push_block(&mut block, path, node.s, &names);
    ctx.names.lock().unwrap().push_str(&block);
    // Keep only what is big enough to draw, like the Python scanner.
    let minimum = (40 * MB).max((node.s as f64 * 0.004) as u64);
    node.c.sort_by(|a, b| b.s.cmp(&a.s));
    if depth >= 5 {
        node.c.clear();
    } else {
        let kept: Vec<Node> = node.c.drain(..).take(16).filter(|k| k.s >= minimum).collect();
        node.c = kept;
    }
    node
}

fn to_json(n: &Node) -> Value {
    let mut o = json!({ "n": n.n, "s": mb(n.s), "k": n.k, "m": n.m });
    if n.f {
        o["f"] = json!(1);
    }
    if !n.c.is_empty() {
        o["c"] = Value::Array(n.c.iter().map(to_json).collect());
    }
    o
}

fn items(mut v: Vec<Item>, limit: usize) -> Value {
    v.sort_by(|a, b| b.s.cmp(&a.s));
    Value::Array(
        v.into_iter()
            .take(limit)
            .map(|i| {
                let mut o = json!({ "p": i.p, "s": mb(i.s), "m": i.m });
                if let Some(c) = i.cat {
                    o["cat"] = json!(c);
                }
                o
            })
            .collect(),
    )
}

/// Scans with the normal file-system walk, reporting progress to the window.
pub fn scan(root: &Path, app: &AppHandle) -> Result<Out, String> {
    scan_with(root, &FsSource, &|v: Value| {
        let _ = app.emit("scan-progress", v);
    })
}

/// Scans `root` with any source. `progress` gets {files, bytes, used, path} about five times a second.
/// What a scan produces: the viewer's JSON, the per-folder totals for the live watcher, the name list for search.
pub struct Out {
    pub json: String,
    pub idx: Vec<IdxEntry>,
    pub names: String,
}

pub(crate) fn scan_with<S: Source>(root: &Path, src: &S, progress: &(dyn Fn(Value) + Sync)) -> Result<Out, String> {
    let t0 = Instant::now();
    let home = home_dir();
    let temp = fs::canonicalize(std::env::temp_dir()).unwrap_or_else(|_| std::env::temp_dir());
    let label = {
        let s = root.to_string_lossy().to_string();
        if s.len() > 1 { s.trim_end_matches(MAIN_SEPARATOR).to_string() } else { s }
    };

    #[cfg(windows)]
    let (sys_temp, no_junk, skip, bin_path, root_dev) = {
        let windir = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into()).to_lowercase();
        (format!("{}\\temp", windir), vec![windir], Vec::<String>::new(), lower(&root.join("$Recycle.Bin")), None)
    };
    #[cfg(unix)]
    let (sys_temp, no_junk, skip, bin_path, root_dev) = {
        let sys: Vec<String> = ["/system", "/library", "/private", "/usr", "/bin", "/sbin", "/applications", "/opt", "/cores"].iter().map(|s| s.to_string()).collect();
        let skip: Vec<String> = if label == "/" {
            ["/system/volumes", "/volumes", "/dev", "/net", "/home", "/automount"].iter().map(|s| s.to_string()).collect()
        } else {
            Vec::new()
        };
        let rd = if label == "/" { None } else { dev_of(root) };
        (String::new(), sys, skip, lower(&home.join(".Trash")), rd)
    };

    let ctx = Ctx {
        files: AtomicU64::new(0),
        bytes: AtomicU64::new(0),
        unreadable: AtomicU64::new(0),
        bin: AtomicU64::new(0),
        current: Mutex::new(String::new()),
        junk: Mutex::new(Vec::new()),
        big: Mutex::new(Vec::new()),
        installers: Mutex::new(Vec::new()),
        downloads: lower(&home.join("Downloads")),
        user_temp: lower(&temp),
        sys_temp,
        no_junk,
        skip,
        bin_path,
        root_dev,
        month_ago: secs(SystemTime::now()).saturating_sub(30 * 86400),
        idx: Mutex::new(Vec::new()),
        names: Mutex::new(String::new()),
    };
    let root_mtime = fs::metadata(root).and_then(|m| m.modified()).map(secs).unwrap_or(0);
    let used = used_bytes(root);
    let done = AtomicBool::new(false);
    let tree = std::thread::scope(|s| {
        s.spawn(|| {
            while !done.load(Relaxed) {
                let cur = ctx.current.lock().map(|c| c.clone()).unwrap_or_default();
                progress(json!({ "files": ctx.files.load(Relaxed), "bytes": ctx.bytes.load(Relaxed), "used": used, "path": cur }));
                std::thread::sleep(Duration::from_millis(200));
            }
        });
        let t = scan_dir(&ctx, src, root, 5, label.clone(), root_mtime, 0, false);
        done.store(true, Relaxed);
        t
    });
    let data = json!({
        "at": now_local(),
        "secs": t0.elapsed().as_secs(),
        "files": ctx.files.load(Relaxed),
        "unreadable": ctx.unreadable.load(Relaxed),
        "bin": mb(ctx.bin.load(Relaxed)),
        "root": label,
        "os": OS,
        "sep": MAIN_SEPARATOR.to_string(),
        "drives": drives(),
        "junk": items(ctx.junk.into_inner().unwrap(), 60),
        "installers": items(ctx.installers.into_inner().unwrap(), 30),
        "big": items(ctx.big.into_inner().unwrap(), 80),
        "tree": to_json(&tree),
    });
    let json = serde_json::to_string(&data).map_err(|e| e.to_string())?;
    Ok(Out { json, idx: ctx.idx.into_inner().unwrap(), names: ctx.names.into_inner().unwrap() })
}

/// The totals index as bytes (little-endian u64 triples) and back.
pub fn idx_bytes(v: &[IdxEntry]) -> Vec<u8> {
    let mut out = Vec::with_capacity(v.len() * 24);
    for e in v {
        for x in e {
            out.extend_from_slice(&x.to_le_bytes());
        }
    }
    out
}
pub fn idx_from(b: &[u8]) -> Vec<IdxEntry> {
    b.chunks_exact(24)
        .map(|c| [0, 8, 16].map(|o| u64::from_le_bytes(c[o..o + 8].try_into().unwrap())))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn days() {
        assert_eq!(day(0), "");
        assert_eq!(day(86400), "1970-01-02");
        assert_eq!(day(1_798_675_200), "2026-12-31");
        assert_eq!(day(951_782_400), "2000-02-29");
    }
    #[test]
    fn mb_rounds() {
        assert_eq!(mb(MB), 1.0);
        assert_eq!(mb(MB + MB / 2), 1.5);
    }
    #[test]
    fn under_works() {
        let s = MAIN_SEPARATOR;
        assert!(under(&format!("{s}a{s}b"), &format!("{s}a")));
        assert!(!under(&format!("{s}ab"), &format!("{s}a")));
        assert!(!under(&format!("{s}a"), &format!("{s}a")));
    }
    #[test]
    fn idx_round_trip() {
        let v = vec![[1, 2, 3], [u64::MAX, 0, 7]];
        assert_eq!(idx_from(&idx_bytes(&v)), v);
    }
    #[test]
    fn keys_ignore_case_and_trailing_slash() {
        let s = MAIN_SEPARATOR;
        assert_eq!(key(Path::new(&format!("{s}Ab{s}C{s}"))), key(Path::new(&format!("{s}ab{s}c"))));
    }
    #[test]
    fn finds_drives() {
        assert!(!drives().is_empty());
    }
}
