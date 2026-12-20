// No console window in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod update;
mod apps;
mod practice;
mod safety;
mod scan;
mod search;
mod watch;
#[cfg(windows)]
mod mft;

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

fn now_secs() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

/// Installed apps, biggest first in the viewer.
#[tauri::command]
async fn list_apps() -> Vec<apps::App> {
    tauri::async_runtime::spawn_blocking(apps::list).await.unwrap_or_default()
}

/// Windows: starts the app's own uninstaller. macOS: moves the .app to the Trash.
#[tauri::command]
fn uninstall_app(id: String) -> Result<String, String> {
    apps::uninstall(&id)
}

/// Makes the folder of harmless practice files (about 50 MB) and says what is in it.
#[tauri::command]
async fn make_practice() -> Result<practice::Practice, String> {
    tauri::async_runtime::spawn_blocking(practice::make).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn practice_info() -> Option<practice::Practice> {
    practice::info()
}

#[tauri::command]
fn list_drives() -> Vec<scan::Drive> {
    scan::drives()
}

fn cache_file(app: &AppHandle, drive: &str) -> Result<PathBuf, String> {
    let root = scan::drive_root(drive)?;
    let r = root.to_string_lossy();
    // "C" on Windows; "root" or "Volumes_Backup" on a Mac.
    let name: String = if cfg!(windows) {
        r.chars().next().unwrap_or('X').to_string()
    } else if r == "/" {
        "root".into()
    } else {
        r.trim_matches('/').chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect()
    };
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("scans");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(format!("{}.json", name)))
}

/// The last scan of a drive, so the city opens instantly. Stays on this PC only.
#[tauri::command]
fn load_cache(app: AppHandle, drive: String) -> Option<String> {
    cache_file(&app, &drive).ok().and_then(|p| std::fs::read_to_string(p).ok())
}

#[tauri::command]
async fn scan_drive(app: AppHandle, drive: String) -> Result<String, String> {
    let root = scan::drive_root(&drive)?;
    let a = app.clone();
    let out = tauri::async_runtime::spawn_blocking(move || scan::scan(&root, &a))
        .await
        .map_err(|e| e.to_string())??;
    if let Ok(p) = cache_file(&app, &drive) {
        keep_previous(&p);
        let _ = std::fs::write(&p, &out.json);
        let _ = std::fs::write(p.with_extension("idx"), scan::idx_bytes(&out.idx));
        let _ = std::fs::write(p.with_extension("names"), &out.names);
    }
    Ok(out.json)
}

/// The scan before this one stays as C.prev.json, so the app can show what changed since then.
fn keep_previous(cache: &std::path::Path) {
    if cache.exists() {
        let _ = std::fs::rename(cache, cache.with_extension("prev.json"));
    }
}

/// The scan before the current one, if there is one.
#[tauri::command]
fn load_prev(app: AppHandle, drive: String) -> Option<String> {
    cache_file(&app, &drive).ok().and_then(|p| std::fs::read_to_string(p.with_extension("prev.json")).ok())
}

/// Every file and folder whose name matches, biggest first. "no-index" until a scan has written the name list.
#[tauri::command]
async fn search_files(app: AppHandle, drive: String, q: String) -> Result<Vec<search::Hit>, String> {
    let file = cache_file(&app, &drive)?.with_extension("names");
    tauri::async_runtime::spawn_blocking(move || {
        let ix = search::load(&file)?;
        Ok(search::search(&ix, &q, 200))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Opens a file or folder with its usual app.
#[tauri::command]
fn open_path(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.is_absolute() || !p.exists() {
        return Err("That item isn't there any more.".into());
    }
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::Shell::ShellExecuteW;
        let w = |s: &str| -> Vec<u16> { s.encode_utf16().chain(Some(0)).collect() };
        let (verb, file) = (w("open"), w(&path));
        let r = unsafe { ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), 1) };
        if (r as isize) <= 32 {
            return Err("Windows couldn't open it.".into());
        }
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open").arg(&path).spawn().map(|_| ()).map_err(|e| e.to_string())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open").arg(&path).spawn().map(|_| ()).map_err(|e| e.to_string())
    }
}

/// Keeps the city up to date with the drive. False when there is no saved index to start from yet.
#[tauri::command]
fn watch_drive(app: AppHandle, drive: String) -> Result<bool, String> {
    let root = scan::drive_root(&drive)?;
    let idx = match std::fs::read(cache_file(&app, &drive)?.with_extension("idx")) {
        Ok(b) => scan::idx_from(&b),
        Err(_) => return Ok(false),
    };
    if idx.is_empty() {
        return Ok(false);
    }
    watch::start(app, root, idx)?;
    Ok(true)
}

/// Windows: runs this app again with admin rights, just to read the drive's file table. "declined" when
/// the person says no to the Windows prompt.
#[cfg(windows)]
fn run_elevated(exe: &std::path::Path, args: &str) -> Result<u32, String> {
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError};
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject, INFINITE};
    use windows_sys::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
    let w = |s: &str| -> Vec<u16> { s.encode_utf16().chain(Some(0)).collect() };
    let (verb, file, params) = (w("runas"), w(&exe.to_string_lossy()), w(args));
    let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
    info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
    info.fMask = SEE_MASK_NOCLOSEPROCESS;
    info.lpVerb = verb.as_ptr();
    info.lpFile = file.as_ptr();
    info.lpParameters = params.as_ptr();
    info.nShow = 0;
    if unsafe { ShellExecuteExW(&mut info) } == 0 {
        let e = unsafe { GetLastError() };
        return Err(if e == 1223 { "declined".into() } else { format!("Couldn't start the turbo scan (error {}).", e) });
    }
    if info.hProcess.is_null() {
        return Err("Couldn't start the turbo scan.".into());
    }
    let mut code = 1u32;
    unsafe {
        WaitForSingleObject(info.hProcess, INFINITE);
        GetExitCodeProcess(info.hProcess, &mut code);
        CloseHandle(info.hProcess);
    }
    Ok(code)
}

/// Turbo scan: reads the NTFS file table (needs admin; Windows asks first). Same result as scan_drive.
#[cfg(windows)]
#[tauri::command]
async fn scan_drive_turbo(app: AppHandle, drive: String) -> Result<String, String> {
    use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
    use std::sync::Arc;
    use tauri::Emitter;
    let root = scan::drive_root(&drive)?;
    let d = root.to_string_lossy().trim_end_matches('\\').to_string();
    let cache = cache_file(&app, &drive)?;
    let (tj, ti) = (cache.with_extension("turbo.json"), cache.with_extension("turbo.idx"));
    let prog = std::path::PathBuf::from(format!("{}.progress", tj.to_string_lossy()));
    let errf = std::path::PathBuf::from(format!("{}.err", tj.to_string_lossy()));
    for f in [&tj, &ti, &ti.with_extension("names"), &prog, &errf] {
        let _ = std::fs::remove_file(f);
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let args = format!("--mft {} \"{}\" \"{}\"", d, tj.to_string_lossy(), ti.to_string_lossy());
    let done = Arc::new(AtomicBool::new(false));
    let (d2, a2, p2) = (done.clone(), app.clone(), prog.clone());
    std::thread::spawn(move || {
        while !d2.load(Relaxed) {
            if let Ok(s) = std::fs::read_to_string(&p2) {
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&s) {
                    let _ = a2.emit("scan-progress", v);
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(250));
        }
    });
    let code = tauri::async_runtime::spawn_blocking(move || run_elevated(&exe, &args)).await.map_err(|e| e.to_string());
    done.store(true, Relaxed);
    let code = code??;
    let _ = std::fs::remove_file(&prog);
    if code != 0 {
        let msg = std::fs::read_to_string(&errf).unwrap_or_else(|_| "The turbo scan stopped.".into());
        let _ = std::fs::remove_file(&errf);
        return Err(msg);
    }
    let json = std::fs::read_to_string(&tj).map_err(|e| e.to_string())?;
    keep_previous(&cache);
    let _ = std::fs::rename(&tj, &cache);
    let _ = std::fs::rename(&ti, cache.with_extension("idx"));
    let _ = std::fs::rename(ti.with_extension("names"), cache.with_extension("names"));
    Ok(json)
}

#[cfg(not(windows))]
#[tauri::command]
async fn scan_drive_turbo(_app: AppHandle, _drive: String) -> Result<String, String> {
    Err("Turbo scan is only on Windows.".into())
}

#[derive(Deserialize)]
struct TrashReq {
    p: String,
    /// Move what's inside the folder instead of the folder itself (Temp, caches),
    /// so apps that expect the folder to exist keep working.
    contents: bool,
}

#[derive(Serialize)]
struct TrashRes {
    ok: bool,
    moved: usize,
    failed: usize,
    at: i64,
    err: Option<String>,
}

fn trash_one(r: TrashReq) -> TrashRes {
    let at = now_secs();
    let fail = |e: String| TrashRes { ok: false, moved: 0, failed: 0, at, err: Some(e) };
    let path = PathBuf::from(&r.p);
    if let Err(e) = safety::check(&path) {
        return fail(e);
    }
    if !path.exists() {
        return fail("It's already gone.".into());
    }
    let targets: Vec<PathBuf> = if r.contents && path.is_dir() {
        match std::fs::read_dir(&path) {
            Ok(rd) => rd.flatten().map(|e| e.path()).collect(),
            Err(e) => return fail(e.to_string()),
        }
    } else {
        vec![path]
    };
    if targets.is_empty() {
        return TrashRes { ok: true, moved: 0, failed: 0, at, err: None };
    }
    let (mut moved, mut failed) = (0, 0);
    if trash::delete_all(&targets).is_ok() {
        moved = targets.len();
    } else {
        // Some were probably in use. Retry one by one and count what actually left.
        for t in &targets {
            if !t.exists() || trash::delete(t).is_ok() {
                moved += 1;
            } else {
                failed += 1;
            }
        }
    }
    let err = if moved == 0 { Some("It's in use by another program.".into()) } else { None };
    TrashRes { ok: moved > 0, moved, failed, at, err }
}

#[tauri::command]
async fn trash_paths(items: Vec<TrashReq>) -> Result<Vec<TrashRes>, String> {
    tauri::async_runtime::spawn_blocking(move || items.into_iter().map(trash_one).collect())
        .await
        .map_err(|e| e.to_string())
}

#[derive(Deserialize)]
#[cfg_attr(target_os = "macos", allow(dead_code))]
struct RestoreReq {
    p: String,
    since: i64,
}

/// Puts back what Disk City moved: items in the Recycle Bin whose original path is the given
/// path or inside it, and that were binned since that moment.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
async fn restore_paths(items: Vec<RestoreReq>) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let all = trash::os_limited::list().map_err(|e| e.to_string())?;
        let pick: Vec<_> = all
            .into_iter()
            .filter(|it| {
                let op = it.original_path().to_string_lossy().to_lowercase();
                items.iter().any(|r| {
                    let p = r.p.to_lowercase();
                    it.time_deleted >= r.since - 5 && (op == p || op.starts_with(&format!("{}{}", p, std::path::MAIN_SEPARATOR)))
                })
            })
            .collect();
        let n = pick.len();
        if n > 0 {
            trash::os_limited::restore_all(pick).map_err(|e| format!("{:?}", e))?;
        }
        Ok(n)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// macOS doesn't let apps read the Trash's list of original locations, so Finder does it:
/// items Disk City moves there keep "Put Back".
#[cfg(target_os = "macos")]
#[tauri::command]
async fn restore_paths(items: Vec<RestoreReq>) -> Result<usize, String> {
    let _ = items;
    Err("On a Mac, open the Trash in Finder, select it and choose Put Back.".into())
}

/// Opens Finder with the item selected.
#[cfg(target_os = "macos")]
#[tauri::command]
fn reveal(path: String) -> Result<(), String> {
    if !PathBuf::from(&path).is_absolute() {
        return Err("That isn't a full path.".into());
    }
    std::process::Command::new("open").arg("-R").arg(&path).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Opens the file manager on the item's folder.
#[cfg(all(unix, not(target_os = "macos")))]
#[tauri::command]
fn reveal(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let dir = p.parent().ok_or("That isn't a full path.")?;
    std::process::Command::new("xdg-open").arg(dir).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Opens File Explorer with the item selected.
#[cfg(windows)]
#[tauri::command]
fn reveal(path: String) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let p = PathBuf::from(&path);
    if path.contains('"') || !p.is_absolute() {
        return Err("That isn't a full path.".into());
    }
    std::process::Command::new("explorer.exe")
        .raw_arg(format!("/select,\"{}\"", path))
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

fn main() {
    // The elevated copy started by scan_drive_turbo: read the file table, write the result, exit.
    #[cfg(windows)]
    {
        let a: Vec<String> = std::env::args().collect();
        if a.len() == 5 && a[1] == "--mft" {
            std::process::exit(mft::cli(&a[2], &a[3], &a[4]));
        }
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            list_drives,
            load_cache,
            scan_drive,
            trash_paths,
            restore_paths,
            reveal,
            list_apps,
            uninstall_app,
            update::check_update,
            update::install_update,
            update::app_version,
            make_practice,
            practice_info,
            watch_drive,
            scan_drive_turbo,
            load_prev,
            search_files,
            open_path
        ])
        .run(tauri::generate_context!())
        .expect("Disk City failed to start");
}
