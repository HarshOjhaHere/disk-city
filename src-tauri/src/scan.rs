//! Read-only drive scanner. Walks folders in parallel and returns the same JSON shape
//! the viewer reads (window.DISK): folder tree pruned to what matters, junk, old installers, big files.
//! It never changes, moves or deletes anything.

use rayon::prelude::*;
use serde::Serialize;
use serde_json::{json, Value};
use std::fs;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

const MB: u64 = 1_048_576;
const REPARSE_POINT: u32 = 0x400;
const CACHE: &[&str] = &[
    "cache", "cache_data", "code cache", "gpucache", "cache2", "shadercache", "dxcache",
    "grshadercache", "crashdumps", "inetcache", "d3dscache", "nv_cache",
];
const DEV_JUNK: &[&str] = &["node_modules", "__pycache__", ".venv", ".gradle"];
const INSTALLER_EXT: &[&str] = &["exe", "msi", "iso", "zip", "rar", "7z"];

#[derive(Serialize, Clone)]
pub struct Drive {
    n: String,
    total: f64,
    free: f64,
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

struct Ctx {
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
    win_temp: String,
    windir: String,
    month_ago: u64,
}

pub fn mb(b: u64) -> f64 {
    (b as f64 / MB as f64 * 10.0).round() / 10.0
}

fn secs(t: SystemTime) -> u64 {
    t.duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// Unix seconds to YYYY-MM-DD (UTC; the viewer only shows the day).
fn day(t: u64) -> String {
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

fn now_local() -> String {
    use windows_sys::Win32::Foundation::SYSTEMTIME;
    use windows_sys::Win32::System::SystemInformation::GetLocalTime;
    let mut st: SYSTEMTIME = unsafe { std::mem::zeroed() };
    unsafe { GetLocalTime(&mut st) };
    format!("{:04}-{:02}-{:02} {:02}:{:02}", st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute)
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

/// Fixed, removable and RAM drives that report a size. Network and CD drives are left out.
pub fn drives() -> Vec<Drive> {
    use windows_sys::Win32::Storage::FileSystem::{GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives};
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
        out.push(Drive { n: format!("{}:", letter), total: mb(total), free: mb(free) });
    }
    out
}

/// "C:" -> "C:\" after checking it is a real drive on this PC.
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

fn used_bytes(root: &Path) -> u64 {
    let d = root.to_string_lossy().trim_end_matches('\\').to_uppercase();
    drives()
        .into_iter()
        .find(|x| x.n == d)
        .map(|x| ((x.total - x.free) * MB as f64) as u64)
        .unwrap_or(0)
}

fn junk_cat(ctx: &Ctx, name: &str, full: &Path, parent: &Path) -> Option<&'static str> {
    let low = full.to_string_lossy().to_lowercase();
    let n = name.to_lowercase();
    if low.starts_with(&format!("{}\\", ctx.windir)) && low != ctx.win_temp {
        return None;
    }
    if DEV_JUNK.contains(&n.as_str()) {
        return Some("Developer junk");
    }
    if n == "target" && parent.join("Cargo.toml").exists() {
        return Some("Developer junk");
    }
    if low == ctx.user_temp || low == ctx.win_temp {
        return Some("Temp files");
    }
    if CACHE.contains(&n.as_str()) {
        return Some("Caches");
    }
    None
}

fn scan_dir(ctx: &Ctx, path: &Path, name: String, depth: u32, in_junk: bool) -> Node {
    let mut node = Node { n: name, s: 0, k: 0, m: String::new(), f: false, c: Vec::new() };
    if let Ok(t) = fs::metadata(path).and_then(|m| m.modified()) {
        node.m = day(secs(t));
    }
    if depth <= 3 {
        if let Ok(mut c) = ctx.current.lock() {
            *c = path.to_string_lossy().into_owned();
        }
    }
    let rd = match fs::read_dir(path) {
        Ok(r) => r,
        Err(_) => {
            ctx.unreadable.fetch_add(1, Relaxed);
            return node;
        }
    };
    let in_downloads = path.to_string_lossy().to_lowercase().starts_with(&ctx.downloads);
    let mut dirs = Vec::new();
    for e in rd.flatten() {
        // On Windows a DirEntry's metadata comes from the directory listing and does not follow links.
        let md = match e.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        if md.file_attributes() & REPARSE_POINT != 0 {
            continue; // junctions, symlinks, cloud placeholders: never walk into or count them
        }
        let fname = e.file_name().to_string_lossy().into_owned();
        if md.is_dir() {
            dirs.push((e.path(), fname));
            continue;
        }
        let size = md.len();
        node.s += size;
        node.k += 1;
        ctx.files.fetch_add(1, Relaxed);
        ctx.bytes.fetch_add(size, Relaxed);
        let mt = md.modified().map(secs).unwrap_or(0);
        if size >= 100 * MB {
            let p = e.path().to_string_lossy().into_owned();
            ctx.big.lock().unwrap().push(Item { p, s: size, m: day(mt), cat: None });
            node.c.push(Node { n: fname.clone(), s: size, k: 1, m: day(mt), f: true, c: Vec::new() });
        }
        if in_downloads && size > 10 * MB && mt < ctx.month_ago {
            let ext = Path::new(&fname).extension().map(|x| x.to_string_lossy().to_lowercase());
            if ext.map_or(false, |x| INSTALLER_EXT.contains(&x.as_str())) {
                let p = e.path().to_string_lossy().into_owned();
                ctx.installers.lock().unwrap().push(Item { p, s: size, m: day(mt), cat: None });
            }
        }
    }
    let kids: Vec<(Node, Option<&'static str>, PathBuf)> = dirs
        .into_par_iter()
        .map(|(p, n)| {
            let cat = if in_junk { None } else { junk_cat(ctx, &n, &p, path) };
            let ch = scan_dir(ctx, &p, n, depth + 1, in_junk || cat.is_some());
            (ch, cat, p)
        })
        .collect();
    for (ch, cat, p) in kids {
        node.s += ch.s;
        node.k += ch.k;
        if let Some(c) = cat {
            if ch.s > 20 * MB {
                let p = p.to_string_lossy().into_owned();
                ctx.junk.lock().unwrap().push(Item { p, s: ch.s, m: ch.m.clone(), cat: Some(c) });
            }
        }
        if depth == 0 && ch.n.eq_ignore_ascii_case("$recycle.bin") {
            ctx.bin.store(ch.s, Relaxed);
        }
        node.c.push(ch);
    }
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

pub fn scan(root: &Path, app: &AppHandle) -> Result<String, String> {
    let t0 = Instant::now();
    let home = std::env::var("USERPROFILE").unwrap_or_default().to_lowercase();
    let windir = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into()).to_lowercase();
    let ctx = Ctx {
        files: AtomicU64::new(0),
        bytes: AtomicU64::new(0),
        unreadable: AtomicU64::new(0),
        bin: AtomicU64::new(0),
        current: Mutex::new(String::new()),
        junk: Mutex::new(Vec::new()),
        big: Mutex::new(Vec::new()),
        installers: Mutex::new(Vec::new()),
        downloads: format!("{}\\downloads", home),
        user_temp: std::env::temp_dir().to_string_lossy().trim_end_matches('\\').to_lowercase(),
        win_temp: format!("{}\\temp", windir),
        windir,
        month_ago: secs(SystemTime::now()).saturating_sub(30 * 86400),
    };
    let label = root.to_string_lossy().trim_end_matches('\\').to_string();
    let used = used_bytes(root);
    let done = AtomicBool::new(false);
    let tree = std::thread::scope(|s| {
        s.spawn(|| {
            while !done.load(Relaxed) {
                let cur = ctx.current.lock().map(|c| c.clone()).unwrap_or_default();
                let _ = app.emit(
                    "scan-progress",
                    json!({ "files": ctx.files.load(Relaxed), "bytes": ctx.bytes.load(Relaxed), "used": used, "path": cur }),
                );
                std::thread::sleep(Duration::from_millis(200));
            }
        });
        let t = scan_dir(&ctx, root, label.clone(), 0, false);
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
        "drives": drives(),
        "junk": items(ctx.junk.into_inner().unwrap(), 60),
        "installers": items(ctx.installers.into_inner().unwrap(), 30),
        "big": items(ctx.big.into_inner().unwrap(), 80),
        "tree": to_json(&tree),
    });
    serde_json::to_string(&data).map_err(|e| e.to_string())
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
}
