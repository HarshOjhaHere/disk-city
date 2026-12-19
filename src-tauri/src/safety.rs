//! The last line of defence before anything goes to the Recycle Bin or the Trash.
//! The viewer only offers junk it found, but this check runs on every path regardless.

use std::path::{Component, Path};

fn lower_parts(p: &Path) -> Vec<String> {
    p.components()
        .filter_map(|c| match c {
            Component::Normal(s) => Some(s.to_string_lossy().to_lowercase()),
            _ => None,
        })
        .collect()
}

fn home_parts() -> Option<Vec<String>> {
    let v = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
    std::env::var(v).ok().filter(|h| !h.is_empty()).map(|h| lower_parts(Path::new(&h)))
}

pub fn check(p: &Path) -> Result<(), String> {
    if !p.is_absolute() {
        return Err("That isn't a full path.".into());
    }
    if p.components().any(|c| matches!(c, Component::ParentDir | Component::CurDir)) {
        return Err("That path isn't allowed.".into());
    }
    let parts = lower_parts(p);
    if parts.len() < 2 {
        return Err("Disk City won't remove a whole drive or a top-level folder.".into());
    }
    os_check(p, &parts)
}

/* ---------------- Windows ---------------- */

/// Top-level names Windows needs. Checked on every drive, case-insensitively.
#[cfg(windows)]
const LOCKED_TOP: &[&str] = &[
    "windows", "program files", "program files (x86)", "programdata", "$recycle.bin",
    "system volume information", "recovery", "boot", "efi", "msocache", "perflogs",
    "pagefile.sys", "hiberfil.sys", "swapfile.sys", "dumpstack.log.tmp", "bootmgr",
];

/// Folders directly inside the user's profile that must never be binned as a whole.
#[cfg(windows)]
const USER_DIRS: &[&str] = &[
    "desktop", "documents", "downloads", "pictures", "music", "videos", "onedrive", "appdata",
    "favorites", "contacts", "saved games", "links", "searches", "3d objects",
];

#[cfg(windows)]
fn os_check(p: &Path, parts: &[String]) -> Result<(), String> {
    if !matches!(p.components().next(), Some(Component::Prefix(_))) {
        return Err("That isn't a full path.".into());
    }
    let windows_temp = parts[0] == "windows" && parts[1] == "temp";
    if LOCKED_TOP.contains(&parts[0].as_str()) && !windows_temp {
        return Err("Windows needs this, so Disk City won't touch it.".into());
    }
    if parts[0] == "users" && parts.len() <= 2 {
        return Err("Disk City won't remove a user's whole folder.".into());
    }
    if let Some(home) = home_parts() {
        let h = home.len();
        if parts == &home[..] {
            return Err("Disk City won't remove your user folder.".into());
        }
        if parts.len() == h + 1 && parts[..h] == home[..] && USER_DIRS.contains(&parts[h].as_str()) {
            return Err("Disk City won't remove one of your main folders.".into());
        }
        let appdata_sub = ["local", "roaming", "locallow"];
        if parts.len() == h + 2 && parts[..h] == home[..] && parts[h] == "appdata" && appdata_sub.contains(&parts[h + 1].as_str()) {
            return Err("Disk City won't remove a whole AppData folder.".into());
        }
    }
    Ok(())
}

/* ---------------- macOS and other Unix ---------------- */

/// Top-level folders the system owns. /Users and /Volumes have their own rules below.
#[cfg(unix)]
const LOCKED_TOP: &[&str] = &[
    "system", "library", "usr", "bin", "sbin", "private", "etc", "var", "tmp", "cores", "dev",
    "opt", "applications", "nix", "home", "network", "automount",
];

/// Folders directly inside the home folder that must never be trashed as a whole.
#[cfg(unix)]
const USER_DIRS: &[&str] = &[
    "desktop", "documents", "downloads", "pictures", "music", "movies", "library",
    "applications", "public", "sites", ".trash", "icloud drive",
];

#[cfg(unix)]
fn os_check(_p: &Path, parts: &[String]) -> Result<(), String> {
    // The per-user temp folder lives under /private/var/folders: that one is fine.
    let temp = std::fs::canonicalize(std::env::temp_dir()).unwrap_or_else(|_| std::env::temp_dir());
    let tp = lower_parts(&temp);
    if tp.len() >= 3 && parts.len() >= tp.len() && parts[..tp.len()] == tp[..] {
        return Ok(());
    }
    if parts[0] == "volumes" {
        // Another disk: /Volumes/<disk>/<top folder> is as far up as it goes.
        if parts.len() < 4 {
            return Err("Disk City won't remove a whole drive or a top-level folder.".into());
        }
        return Ok(());
    }
    if LOCKED_TOP.contains(&parts[0].as_str()) {
        return Err("macOS needs this, so Disk City won't touch it.".into());
    }
    if parts[0] == "users" && parts.len() <= 2 {
        return Err("Disk City won't remove a user's whole folder.".into());
    }
    if let Some(home) = home_parts() {
        let h = home.len();
        if parts == &home[..] {
            return Err("Disk City won't remove your home folder.".into());
        }
        if parts.len() == h + 1 && parts[..h] == home[..] && USER_DIRS.contains(&parts[h].as_str()) {
            return Err("Disk City won't remove one of your main folders.".into());
        }
        if parts.len() == h + 2 && parts[..h] == home[..] && parts[h] == "library" && parts[h + 1] != "caches" {
            return Err("Disk City won't remove a whole Library folder.".into());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn blocks_system_and_top_level() {
        for p in ["C:\\", "C:\\Windows\\System32", "D:\\Program Files\\x", "C:\\Users", "C:\\Users\\Someone", "C:\\pagefile.sys", "C:\\Games", "C:\\a\\..\\Windows\\x", "relative\\path"] {
            assert!(check(Path::new(p)).is_err(), "should block {p}");
        }
    }
    #[cfg(windows)]
    #[test]
    fn allows_junk() {
        for p in ["C:\\Windows\\Temp\\abc.tmp", "C:\\Users\\Someone\\AppData\\Local\\Temp\\x", "D:\\code\\site\\node_modules", "C:\\Games\\Cache"] {
            assert!(check(Path::new(p)).is_ok(), "should allow {p}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn blocks_system_and_top_level() {
        let home = std::env::var("HOME").unwrap();
        for p in [
            "/".to_string(), "/System/Library".into(), "/Library/Caches".into(), "/usr/local/x".into(), "/Applications/Safari.app".into(),
            "/Users".into(), "/Users/someone".into(), "/Volumes/Backup".into(), "/Volumes/Backup/Photos".into(), "/a/../System/x".into(),
            "relative/path".into(), home.clone(), format!("{home}/Documents"), format!("{home}/Library"), format!("{home}/Library/Preferences"), format!("{home}/.Trash"),
        ] {
            assert!(check(Path::new(&p)).is_err(), "should block {p}");
        }
    }
    #[cfg(unix)]
    #[test]
    fn allows_junk() {
        let home = std::env::var("HOME").unwrap();
        let temp = std::fs::canonicalize(std::env::temp_dir()).unwrap().join("x");
        for p in [
            format!("{home}/Library/Caches"), format!("{home}/Library/Caches/com.example"), format!("{home}/code/site/node_modules"),
            format!("{home}/Library/Developer/Xcode/DerivedData"), "/Volumes/Backup/code/node_modules".into(), temp.to_string_lossy().into_owned(),
        ] {
            assert!(check(Path::new(&p)).is_ok(), "should allow {p}");
        }
    }
}
