// No console window in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod update;
mod apps;
mod safety;
mod scan;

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
    let json = tauri::async_runtime::spawn_blocking(move || scan::scan(&root, &a))
        .await
        .map_err(|e| e.to_string())??;
    if let Ok(p) = cache_file(&app, &drive) {
        let _ = std::fs::write(p, &json);
    }
    Ok(json)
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
            update::app_version
        ])
        .run(tauri::generate_context!())
        .expect("Disk City failed to start");
}
