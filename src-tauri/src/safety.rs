//! The last line of defence before anything goes to the Recycle Bin.
//! The viewer only offers junk it found, but this check runs on every path regardless.

use std::path::{Component, Path};

/// Top-level names Windows needs. Checked on every drive, case-insensitively.
const LOCKED_TOP: &[&str] = &[
    "windows", "program files", "program files (x86)", "programdata", "$recycle.bin",
    "system volume information", "recovery", "boot", "efi", "msocache", "perflogs",
    "pagefile.sys", "hiberfil.sys", "swapfile.sys", "dumpstack.log.tmp", "bootmgr",
];

/// Folders directly inside the user's profile that must never be binned as a whole.
const USER_DIRS: &[&str] = &[
    "desktop", "documents", "downloads", "pictures", "music", "videos", "onedrive", "appdata",
    "favorites", "contacts", "saved games", "links", "searches", "3d objects",
];

fn lower_parts(p: &Path) -> Vec<String> {
    p.components()
        .filter_map(|c| match c {
            Component::Normal(s) => Some(s.to_string_lossy().to_lowercase()),
            _ => None,
        })
        .collect()
}

pub fn check(p: &Path) -> Result<(), String> {
    if !p.is_absolute() || !matches!(p.components().next(), Some(Component::Prefix(_))) {
        return Err("That isn't a full path.".into());
    }
    if p.components().any(|c| matches!(c, Component::ParentDir | Component::CurDir)) {
        return Err("That path isn't allowed.".into());
    }
    let parts = lower_parts(p);
    if parts.len() < 2 {
        return Err("Disk City won't remove a whole drive or a top-level folder.".into());
    }
    let windows_temp = parts[0] == "windows" && parts[1] == "temp";
    if LOCKED_TOP.contains(&parts[0].as_str()) && !windows_temp {
        return Err("Windows needs this, so Disk City won't touch it.".into());
    }
    if parts[0] == "users" && parts.len() <= 2 {
        return Err("Disk City won't remove a user's whole folder.".into());
    }
    if let Ok(home) = std::env::var("USERPROFILE") {
        let home = lower_parts(Path::new(&home));
        if parts == home {
            return Err("Disk City won't remove your user folder.".into());
        }
        if parts.len() == home.len() + 1 && parts[..home.len()] == home[..] && USER_DIRS.contains(&parts[home.len()].as_str()) {
            return Err("Disk City won't remove one of your main folders.".into());
        }
        let appdata_sub = ["local", "roaming", "locallow"];
        if parts.len() == home.len() + 2 && parts[..home.len()] == home[..] && parts[home.len()] == "appdata" && appdata_sub.contains(&parts[home.len() + 1].as_str()) {
            return Err("Disk City won't remove a whole AppData folder.".into());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn blocks_system_and_top_level() {
        for p in ["C:\\", "C:\\Windows\\System32", "D:\\Program Files\\x", "C:\\Users", "C:\\Users\\Someone", "C:\\pagefile.sys", "C:\\Games", "C:\\a\\..\\Windows\\x", "relative\\path"] {
            assert!(check(Path::new(p)).is_err(), "should block {p}");
        }
    }
    #[test]
    fn allows_junk() {
        for p in ["C:\\Windows\\Temp\\abc.tmp", "C:\\Users\\Someone\\AppData\\Local\\Temp\\x", "D:\\code\\site\\node_modules", "C:\\Games\\Cache"] {
            assert!(check(Path::new(p)).is_ok(), "should allow {p}");
        }
    }
}
