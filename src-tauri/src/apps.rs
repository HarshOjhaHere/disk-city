//! Installed apps and uninstalling them.
//! Windows: the list Windows keeps in the registry, and the app's own uninstaller (the same one
//! Settings › Apps runs). macOS: the .app bundles in /Applications and ~/Applications, moved to the
//! Trash through Finder so Put Back works. Apple's own apps are never listed.

use rayon::prelude::*;
use serde::Serialize;
use std::fs;
use std::path::Path;

#[derive(Serialize, Clone)]
pub struct App {
    /// Windows: "HKLM64|<key>"; macOS: the .app path. Uninstall looks it up again from this.
    id: String,
    name: String,
    publisher: String,
    version: String,
    /// MB
    size: f64,
    location: String,
    date: String,
    /// Shared runtimes and drivers: other apps may need them.
    caution: bool,
}

/// Bytes on disk under a folder, links not followed. Stops counting after `budget` entries.
fn dir_size(p: &Path, budget: &std::sync::atomic::AtomicI64) -> u64 {
    use std::sync::atomic::Ordering::Relaxed;
    let rd = match fs::read_dir(p) { Ok(r) => r, Err(_) => return 0 };
    let mut files = 0u64;
    let mut dirs = Vec::new();
    for e in rd.flatten() {
        if budget.fetch_sub(1, Relaxed) <= 0 { break; }
        let md = match e.metadata() { Ok(m) => m, Err(_) => continue };
        if md.file_type().is_symlink() { continue; }
        if md.is_dir() { dirs.push(e.path()); } else { files += crate::scan::disk_size(&md); }
    }
    files + dirs.par_iter().map(|d| dir_size(d, budget)).sum::<u64>()
}

fn caution(name: &str, publisher: &str) -> bool {
    let n = name.to_lowercase();
    ["runtime", "redistributable", "driver", ".net", "visual c++", "webview2", "framework", "sdk", "chipset", "firmware"]
        .iter().any(|w| n.contains(w))
        || publisher.to_lowercase().starts_with("microsoft corporation") && !n.contains("teams") && !n.contains("office") && !n.contains("365")
}

/* ---------------- Windows ---------------- */

#[cfg(windows)]
const UNINSTALL: &str = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall";

#[cfg(windows)]
fn sources() -> Vec<(&'static str, winreg::RegKey, u32)> {
    use winreg::enums::*;
    vec![
        ("HKLM64", winreg::RegKey::predef(HKEY_LOCAL_MACHINE), KEY_WOW64_64KEY),
        ("HKLM32", winreg::RegKey::predef(HKEY_LOCAL_MACHINE), KEY_WOW64_32KEY),
        ("HKCU", winreg::RegKey::predef(HKEY_CURRENT_USER), 0),
    ]
}

#[cfg(windows)]
fn open_entry(id: &str) -> Result<winreg::RegKey, String> {
    use winreg::enums::KEY_READ;
    let (src, key) = id.split_once('|').ok_or("Unknown app.")?;
    if key.is_empty() || key.contains('\\') { return Err("Unknown app.".into()); }
    let (_, root, flag) = sources().into_iter().find(|s| s.0 == src).ok_or("Unknown app.")?;
    root.open_subkey_with_flags(format!("{}\\{}", UNINSTALL, key), KEY_READ | flag)
        .map_err(|_| "That app isn't installed any more.".to_string())
}

#[cfg(windows)]
pub fn list() -> Vec<App> {
    use winreg::enums::KEY_READ;
    let mut out: Vec<App> = Vec::new();
    for (src, root, flag) in sources() {
        let Ok(k) = root.open_subkey_with_flags(UNINSTALL, KEY_READ | flag) else { continue };
        for name in k.enum_keys().flatten() {
            let Ok(sk) = k.open_subkey_with_flags(&name, KEY_READ | flag) else { continue };
            let s = |v: &str| sk.get_value::<String, _>(v).unwrap_or_default().trim().to_string();
            let d = |v: &str| sk.get_value::<u32, _>(v).unwrap_or(0);
            let display = s("DisplayName");
            if display.is_empty() || s("UninstallString").is_empty() || d("SystemComponent") == 1 || !s("ParentKeyName").is_empty() {
                continue;
            }
            let rt = s("ReleaseType").to_lowercase();
            if rt.contains("update") || rt.contains("hotfix") { continue; }
            let date = s("InstallDate");
            let date = if date.len() == 8 && date.bytes().all(|b| b.is_ascii_digit()) { format!("{}-{}-{}", &date[..4], &date[4..6], &date[6..]) } else { String::new() };
            let publisher = s("Publisher");
            out.push(App {
                id: format!("{}|{}", src, name),
                caution: caution(&display, &publisher),
                name: display,
                publisher,
                version: s("DisplayVersion"),
                size: crate::scan::mb(d("EstimatedSize") as u64 * 1024),
                location: s("InstallLocation").trim_matches('"').trim_end_matches('\\').to_string(),
                date,
            });
        }
    }
    // The same app is often listed twice (per-user and machine-wide).
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()).then(b.size.partial_cmp(&a.size).unwrap()));
    out.dedup_by(|b, a| a.name.eq_ignore_ascii_case(&b.name) && a.version == b.version);
    // No size in the registry: measure the install folder (only real, non-system folders).
    let budget = std::sync::atomic::AtomicI64::new(400_000);
    out.par_iter_mut().for_each(|a| {
        if a.size == 0.0 && !a.location.is_empty() {
            let p = Path::new(&a.location);
            if p.is_absolute() && p.components().count() > 2 && p.is_dir() {
                a.size = crate::scan::mb(dir_size(p, &budget));
            }
        }
    });
    out
}

/// "C:\x\uninst.exe" /S  ->  (program, arguments)
#[cfg(windows)]
fn split_cmd(s: &str) -> (String, String) {
    let s = s.trim();
    if let Some(rest) = s.strip_prefix('"') {
        if let Some(i) = rest.find('"') { return (rest[..i].to_string(), rest[i + 1..].trim().to_string()); }
    }
    let low = s.to_ascii_lowercase();
    if let Some(i) = low.find(".exe") { return (s[..i + 4].to_string(), s[i + 4..].trim().to_string()); }
    match s.find(' ') { Some(i) => (s[..i].to_string(), s[i + 1..].trim().to_string()), None => (s.to_string(), String::new()) }
}

/// Starts the app's own uninstaller. Windows asks for permission when it needs admin rights;
/// the uninstaller then asks its own questions.
#[cfg(windows)]
pub fn uninstall(id: &str) -> Result<String, String> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    let k = open_entry(id)?;
    let cmd: String = k.get_value("UninstallString").map_err(|_| "This app has no uninstaller.".to_string())?;
    let (prog, mut args) = split_cmd(&cmd);
    if Path::new(&prog).file_name().map_or(false, |f| f.to_string_lossy().eq_ignore_ascii_case("msiexec.exe")) {
        // "/I{GUID}" opens the repair screen; "/X{GUID}" removes.
        args = args.replace("/I{", "/X{").replace("/i{", "/X{").replace("/I {", "/X {");
    }
    let w = |s: &str| -> Vec<u16> { s.encode_utf16().chain(Some(0)).collect() };
    let (verb, file, params) = (w("open"), w(&prog), w(&args));
    let r = unsafe { ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), file.as_ptr(), params.as_ptr(), std::ptr::null(), 1) } as isize;
    match r {
        r if r > 32 => Ok("started".into()),
        5 => Err("Windows didn't get permission to run the uninstaller.".into()),
        2 | 3 => Err("The uninstaller is missing. The app may already be gone.".into()),
        r => Err(format!("Couldn't start the uninstaller (error {}).", r)),
    }
}

/* ---------------- macOS ---------------- */

#[cfg(target_os = "macos")]
fn app_dirs() -> Vec<std::path::PathBuf> {
    let mut v = vec![std::path::PathBuf::from("/Applications")];
    if let Ok(h) = std::env::var("HOME") { v.push(Path::new(&h).join("Applications")); }
    v
}

#[cfg(target_os = "macos")]
fn bundle_info(p: &Path) -> Option<(String, String, String)> {
    let v = plist::Value::from_file(p.join("Contents/Info.plist")).ok()?;
    let d = v.as_dictionary()?;
    let g = |k: &str| d.get(k).and_then(|x| x.as_string()).unwrap_or("").to_string();
    let name = [g("CFBundleDisplayName"), g("CFBundleName")].into_iter().find(|s| !s.is_empty())
        .unwrap_or_else(|| p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default());
    Some((g("CFBundleIdentifier"), name, g("CFBundleShortVersionString")))
}

#[cfg(target_os = "macos")]
fn is_app_bundle(p: &Path) -> bool {
    let md = match fs::symlink_metadata(p) { Ok(m) => m, Err(_) => return false };
    md.is_dir() && p.extension().map_or(false, |e| e == "app")
}

#[cfg(target_os = "macos")]
pub fn list() -> Vec<App> {
    let mut paths = Vec::new();
    for dir in app_dirs() {
        if let Ok(rd) = fs::read_dir(&dir) { for e in rd.flatten() { if is_app_bundle(&e.path()) { paths.push(e.path()); } } }
    }
    let budget = std::sync::atomic::AtomicI64::new(2_000_000);
    let mut out: Vec<App> = paths.par_iter().filter_map(|p| {
        let (bid, name, version) = bundle_info(p)?;
        if bid.starts_with("com.apple.") { return None; }
        let date = fs::metadata(p).and_then(|m| m.created().or_else(|_| m.modified())).ok()
            .map(|t| crate::scan::day(t.duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0))).unwrap_or_default();
        let publisher = bid.split('.').nth(1).unwrap_or("").to_string();
        Some(App {
            id: p.to_string_lossy().into_owned(),
            caution: caution(&name, ""),
            name, publisher, version,
            size: crate::scan::mb(dir_size(p, &budget)),
            location: p.to_string_lossy().into_owned(),
            date,
        })
    }).collect();
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}

/// Moves the .app to the Trash through Finder.
#[cfg(target_os = "macos")]
pub fn uninstall(id: &str) -> Result<String, String> {
    let p = Path::new(id);
    let parent_ok = p.parent().map_or(false, |par| app_dirs().iter().any(|d| d == par));
    if !parent_ok || !is_app_bundle(p) || p.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err("Disk City only removes apps in your Applications folder.".into());
    }
    match bundle_info(p) {
        Some((bid, _, _)) if !bid.starts_with("com.apple.") => {}
        _ => return Err("macOS needs this app, so Disk City won't touch it.".into()),
    }
    trash::delete(p).map_err(|e| e.to_string())?;
    Ok("trashed".into())
}

/* ---------------- elsewhere ---------------- */

#[cfg(all(unix, not(target_os = "macos")))]
pub fn list() -> Vec<App> { Vec::new() }
#[cfg(all(unix, not(target_os = "macos")))]
pub fn uninstall(_id: &str) -> Result<String, String> { Err("Use your package manager to remove apps.".into()) }

#[cfg(test)]
mod tests {
    #[cfg(windows)]
    #[test]
    fn splits_commands() {
        use super::split_cmd;
        assert_eq!(split_cmd("\"C:\\A B\\un.exe\" /S"), ("C:\\A B\\un.exe".into(), "/S".into()));
        assert_eq!(split_cmd("MsiExec.exe /I{1-2}"), ("MsiExec.exe".into(), "/I{1-2}".into()));
        assert_eq!(split_cmd("C:\\Prog Files\\x\\un.exe --remove"), ("C:\\Prog Files\\x\\un.exe".into(), "--remove".into()));
    }
    #[cfg(windows)]
    #[test]
    fn rejects_bad_ids() {
        assert!(super::open_entry("HKLM64|..\\..\\Run").is_err());
        assert!(super::open_entry("nope").is_err());
    }
    #[test]
    fn lists_without_crashing() {
        let _ = super::list();
    }
    #[test]
    fn flags_shared_runtimes() {
        assert!(super::caution("Microsoft Visual C++ 2015 Redistributable", "Microsoft Corporation"));
        assert!(!super::caution("Some Photo Editor", "Example Inc."));
    }
}
