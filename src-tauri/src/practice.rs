//! Practice files: a folder of harmless made-up files people can safely blow up to try Disk City.
//! It only ever writes inside `<home>/Documents/Disk City Practice` (or `<home>/Disk City Practice`
//! when there is no Documents folder), and never deletes anything itself.

use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

pub const FOLDER: &str = "Disk City Practice";
const MB: u64 = 1_048_576;

/// (sub folder, files with their sizes in MB). About 50 MB in all.
const SET: &[(&str, &[(&str, u64)])] = &[
    ("Old Downloads", &[("setup_old_game_v1.exe", 9), ("holiday_photos_backup.zip", 7), ("big_presentation_draft.pdf", 3)]),
    ("Screen Recordings", &[("recording_monday.mp4", 8), ("recording_tuesday.mp4", 6), ("tutorial_take_3.mp4", 4)]),
    ("Game Replays", &[("replay_0412.rep", 5), ("replay_0413.rep", 4), ("replay_0414.rep", 2)]),
    ("Temp Junk", &[("cache_0001.tmp", 1), ("cache_0002.tmp", 1)]),
];

#[derive(Serialize, Clone)]
pub struct Item {
    pub p: String,
    /// MB
    pub s: f64,
}

#[derive(Serialize)]
pub struct Practice {
    pub path: String,
    pub items: Vec<Item>,
}

pub fn root_in(home: &Path) -> PathBuf {
    let docs = home.join("Documents");
    if docs.is_dir() { docs.join(FOLDER) } else { home.join(FOLDER) }
}

fn home() -> PathBuf {
    PathBuf::from(std::env::var(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).unwrap_or_default())
}

fn size_of(dir: &Path) -> u64 {
    fs::read_dir(dir)
        .map(|rd| rd.flatten().filter_map(|e| e.metadata().ok()).filter(|m| m.is_file()).map(|m| m.len()).sum())
        .unwrap_or(0)
}

/// What is in the practice folder now: one item per sub folder that still exists.
pub fn info_in(root: &Path) -> Option<Practice> {
    if !root.is_dir() {
        return None;
    }
    let items = SET
        .iter()
        .map(|(sub, _)| root.join(sub))
        .filter(|p| p.is_dir())
        .map(|p| Item { s: (size_of(&p) as f64 / MB as f64 * 10.0).round() / 10.0, p: p.to_string_lossy().into_owned() })
        .collect();
    Some(Practice { path: root.to_string_lossy().into_owned(), items })
}

/// Makes (or tops up) the practice folder. Files that already exist with the right size are left alone.
pub fn make_in(root: &Path) -> Result<Practice, String> {
    fs::create_dir_all(root).map_err(|e| e.to_string())?;
    let readme = root.join("READ ME.txt");
    if !readme.exists() {
        fs::write(&readme, "These files were made by Disk City so you can practice removing things.\r\nThey are filler with nothing inside. Blow them up as often as you like.\r\nYou can make them again from the tour or the Customize panel.\r\n").map_err(|e| e.to_string())?;
    }
    let line = b"Disk City practice file. Nothing important in here, safe to delete.\n";
    let mut block = Vec::with_capacity(MB as usize);
    while block.len() + line.len() <= MB as usize {
        block.extend_from_slice(line);
    }
    block.resize(MB as usize, b' ');
    for (sub, files) in SET {
        let dir = root.join(sub);
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        for (name, mb) in *files {
            let f = dir.join(name);
            if fs::metadata(&f).map(|m| m.len() == mb * MB).unwrap_or(false) {
                continue;
            }
            let mut out = fs::File::create(&f).map_err(|e| e.to_string())?;
            for _ in 0..*mb {
                out.write_all(&block).map_err(|e| e.to_string())?;
            }
        }
    }
    info_in(root).ok_or_else(|| "The practice folder could not be read back.".into())
}

pub fn make() -> Result<Practice, String> {
    make_in(&root_in(&home()))
}

pub fn info() -> Option<Practice> {
    info_in(&root_in(&home()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dc-practice-test-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("Documents")).unwrap();
        d
    }

    #[test]
    fn practice_is_idempotent() {
        let home = tmp("idem");
        let root = root_in(&home);
        let a = make_in(&root).unwrap();
        let b = make_in(&root).unwrap();
        assert_eq!(a.items.len(), 4);
        assert_eq!(b.items.len(), 4);
        let total: f64 = b.items.iter().map(|i| i.s).sum();
        assert_eq!(total.round(), 50.0);
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn practice_stays_inside() {
        let home = tmp("inside");
        let root = root_in(&home);
        assert!(root.starts_with(home.join("Documents")));
        let p = make_in(&root).unwrap();
        for it in &p.items {
            assert!(Path::new(&it.p).starts_with(&root));
        }
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn tops_up_after_a_partial_delete() {
        let home = tmp("topup");
        let root = root_in(&home);
        make_in(&root).unwrap();
        fs::remove_dir_all(root.join("Game Replays")).unwrap();
        assert_eq!(info_in(&root).unwrap().items.len(), 3);
        assert_eq!(make_in(&root).unwrap().items.len(), 4);
        let _ = fs::remove_dir_all(&home);
    }
}
