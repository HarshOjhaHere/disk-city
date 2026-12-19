//! Keeps the city up to date: watches the scanned drive for changes and tells the window how much
//! each changed folder grew or shrank. It uses the per-folder totals the scan saved (scan::IdxEntry),
//! re-reads only the folders that changed, and never changes anything on disk.

use crate::scan::{self, IdxEntry};
use notify::{RecursiveMode, Watcher};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

/// folder key -> (bytes directly in it, bytes under it)
pub struct Totals {
    root: PathBuf,
    map: HashMap<u64, (u64, u64)>,
}

/// One folder that changed, and by how many bytes.
#[derive(Debug, PartialEq)]
pub struct Change {
    pub path: PathBuf,
    pub delta: i64,
}

impl Totals {
    pub fn new(root: &Path, idx: &[IdxEntry]) -> Totals {
        Totals { root: root.to_path_buf(), map: idx.iter().map(|e| (e[0], (e[1], e[2]))).collect() }
    }

    fn files_in(dir: &Path) -> u64 {
        fs::read_dir(dir)
            .map(|rd| {
                rd.flatten()
                    .filter_map(|e| e.metadata().ok())
                    .filter(|m| !m.is_dir() && !reparse(m))
                    .map(|m| scan::disk_size(&m))
                    .sum()
            })
            .unwrap_or(0)
    }

    /// Adds a folder that is new to us, and everything under it. Returns its total.
    fn measure(&mut self, dir: &Path) -> u64 {
        let direct = Self::files_in(dir);
        let mut sub = direct;
        if let Ok(rd) = fs::read_dir(dir) {
            for e in rd.flatten() {
                if let Ok(m) = e.metadata() {
                    if m.is_dir() && !reparse(&m) {
                        sub += self.measure(&e.path());
                    }
                }
            }
        }
        self.map.insert(scan::key(dir), (direct, sub));
        sub
    }

    /// Moves the "under it" totals of every folder above `dir` (and `dir` itself) by `d`.
    fn bubble(&mut self, dir: &Path, d: i64) {
        let mut p = Some(dir);
        while let Some(q) = p {
            if let Some(e) = self.map.get_mut(&scan::key(q)) {
                e.1 = (e.1 as i64 + d).max(0) as u64;
            }
            if q == self.root {
                break;
            }
            p = q.parent();
        }
    }

    /// Works out what the changed paths mean in bytes per folder.
    pub fn apply(&mut self, paths: &HashSet<PathBuf>) -> Vec<Change> {
        let mut out = Vec::new();
        let mut dirs: HashSet<PathBuf> = HashSet::new();
        for p in paths {
            if !p.starts_with(&self.root) {
                continue;
            }
            let k = scan::key(p);
            match fs::symlink_metadata(p) {
                Ok(m) if m.is_dir() && !reparse(&m) => {
                    if self.map.contains_key(&k) {
                        dirs.insert(p.clone()); // something about the folder itself changed
                    } else if let Some(parent) = p.parent() {
                        let total = self.measure(p) as i64; // a folder we have never seen: count all of it
                        if total != 0 {
                            self.bubble(parent, total);
                            out.push(Change { path: parent.to_path_buf(), delta: total });
                        }
                    }
                }
                Ok(_) => {
                    if let Some(parent) = p.parent() {
                        dirs.insert(parent.to_path_buf());
                    }
                }
                Err(_) => {
                    if let Some((_, sub)) = self.map.remove(&k) {
                        // a whole folder went away
                        if let Some(parent) = p.parent() {
                            if sub != 0 {
                                self.bubble(parent, -(sub as i64));
                                out.push(Change { path: parent.to_path_buf(), delta: -(sub as i64) });
                            }
                        }
                    } else if let Some(parent) = p.parent() {
                        dirs.insert(parent.to_path_buf()); // a file went away
                    }
                }
            }
        }
        for d in dirs {
            if !d.is_dir() {
                continue;
            }
            let k = scan::key(&d);
            let now = Self::files_in(&d);
            match self.map.get(&k).copied() {
                Some((old, _)) => {
                    let delta = now as i64 - old as i64;
                    if let Some(e) = self.map.get_mut(&k) {
                        e.0 = now;
                    }
                    if delta != 0 {
                        self.bubble(&d, delta);
                        out.push(Change { path: d, delta });
                    }
                }
                None => {
                    // the folder is new too (its parent will report it when its own event arrives)
                    let total = self.measure(&d) as i64;
                    if let Some(parent) = d.parent() {
                        if total != 0 && self.map.contains_key(&scan::key(parent)) {
                            self.bubble(parent, total);
                            out.push(Change { path: parent.to_path_buf(), delta: total });
                        }
                    }
                }
            }
        }
        out
    }
}

#[cfg(windows)]
fn reparse(m: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    m.file_attributes() & 0x400 != 0
}
#[cfg(unix)]
fn reparse(m: &fs::Metadata) -> bool {
    m.file_type().is_symlink()
}

struct Running {
    _watcher: notify::RecommendedWatcher,
    stop: std::sync::Arc<std::sync::atomic::AtomicBool>,
}
static CURRENT: Mutex<Option<Running>> = Mutex::new(None);

/// Starts watching `root` (stops any earlier watch). Changes reach the window as "disk-changed".
pub fn start(app: AppHandle, root: PathBuf, idx: Vec<IdxEntry>) -> Result<(), String> {
    use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
    if let Some(old) = CURRENT.lock().unwrap().take() {
        old.stop.store(true, Relaxed);
    }
    let (tx, rx) = channel::<notify::Result<notify::Event>>();
    let mut w = notify::recommended_watcher(tx).map_err(|e| e.to_string())?;
    w.watch(&root, RecursiveMode::Recursive).map_err(|e| e.to_string())?;
    let stop = std::sync::Arc::new(AtomicBool::new(false));
    let stop2 = stop.clone();
    std::thread::spawn(move || {
        let mut totals = Totals::new(&root, &idx);
        drop(idx);
        let mut pending: HashSet<PathBuf> = HashSet::new();
        let mut first: Option<Instant> = None;
        loop {
            if stop2.load(Relaxed) {
                return;
            }
            let mut quiet = false;
            match rx.recv_timeout(Duration::from_millis(700)) {
                Ok(Ok(ev)) => {
                    if pending.len() < 20_000 {
                        pending.extend(ev.paths);
                    }
                    first.get_or_insert_with(Instant::now);
                }
                Ok(Err(_)) => {}
                Err(RecvTimeoutError::Disconnected) => return,
                Err(RecvTimeoutError::Timeout) => quiet = true,
            }
            // Wait for a quiet moment (or at most 6 seconds) and then look at what changed.
            let ready = first.map_or(false, |t| t.elapsed() > Duration::from_secs(6) || (quiet && t.elapsed() > Duration::from_millis(2000)));
            if ready && !pending.is_empty() {
                let batch = std::mem::take(&mut pending);
                first = None;
                let changes = totals.apply(&batch);
                if !changes.is_empty() {
                    let list: Vec<_> = changes
                        .iter()
                        .map(|c| json!({ "p": c.path.to_string_lossy(), "d": c.delta as f64 / 1_048_576.0 }))
                        .collect();
                    let _ = app.emit("disk-changed", json!({ "changes": list, "drives": scan::drives() }));
                }
            }
        }
    });
    *CURRENT.lock().unwrap() = Some(Running { _watcher: w, stop });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dc-watch-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("a").join("b")).unwrap();
        fs::write(d.join("a").join("one.bin"), vec![0u8; 1000]).unwrap();
        fs::write(d.join("a").join("b").join("two.bin"), vec![0u8; 3000]).unwrap();
        d
    }
    fn baseline(root: &Path) -> Totals {
        let mut t = Totals { root: root.to_path_buf(), map: HashMap::new() };
        t.measure(root);
        t
    }
    /// Size as the scanner counts it: exact on Windows, whole disk blocks on a Mac.
    fn sz(p: &Path) -> i64 {
        scan::disk_size(&fs::metadata(p).unwrap()) as i64
    }
    fn set(p: &[&Path]) -> HashSet<PathBuf> {
        p.iter().map(|x| x.to_path_buf()).collect()
    }

    #[test]
    fn delta_on_new_file() {
        let r = tmp("newfile");
        let mut t = baseline(&r);
        let before = t.map[&scan::key(&r)].1 as i64;
        let f = r.join("a").join("b").join("three.bin");
        fs::write(&f, vec![0u8; 500]).unwrap();
        let ch = t.apply(&set(&[&f]));
        assert_eq!(ch, vec![Change { path: r.join("a").join("b"), delta: sz(&f) }]);
        assert_eq!(t.map[&scan::key(&r)].1 as i64, before + sz(&f));
        let _ = fs::remove_dir_all(&r);
    }

    #[test]
    fn delta_on_removed_dir() {
        let r = tmp("rmdir");
        let mut t = baseline(&r);
        let b = r.join("a").join("b");
        let two = sz(&b.join("two.bin"));
        let one = sz(&r.join("a").join("one.bin"));
        fs::remove_dir_all(&b).unwrap();
        let ch = t.apply(&set(&[&b]));
        assert_eq!(ch, vec![Change { path: r.join("a"), delta: -two }]);
        assert_eq!(t.map[&scan::key(&r)].1 as i64, one);
        let _ = fs::remove_dir_all(&r);
    }

    #[test]
    fn delta_on_new_dir_with_files() {
        let r = tmp("newdir");
        let mut t = baseline(&r);
        let before = t.map[&scan::key(&r)].1 as i64;
        let n = r.join("a").join("new");
        fs::create_dir_all(n.join("deep")).unwrap();
        fs::write(n.join("x.bin"), vec![0u8; 200]).unwrap();
        fs::write(n.join("deep").join("y.bin"), vec![0u8; 300]).unwrap();
        // the watcher reports the folder and the files in it; the folder must be counted once
        let ch = t.apply(&set(&[&n, &n.join("x.bin"), &n.join("deep").join("y.bin")]));
        let total: i64 = ch.iter().map(|c| c.delta).sum();
        let added = sz(&n.join("x.bin")) + sz(&n.join("deep").join("y.bin"));
        assert_eq!(total, added);
        assert_eq!(t.map[&scan::key(&r)].1 as i64, before + added);
        let _ = fs::remove_dir_all(&r);
    }

    #[test]
    fn delta_on_removed_file() {
        let r = tmp("rmfile");
        let mut t = baseline(&r);
        let f = r.join("a").join("one.bin");
        let one = sz(&f);
        fs::remove_file(&f).unwrap();
        let ch = t.apply(&set(&[&f]));
        assert_eq!(ch, vec![Change { path: r.join("a"), delta: -one }]);
        let _ = fs::remove_dir_all(&r);
    }
}
