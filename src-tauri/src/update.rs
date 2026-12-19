//! Updating from inside the app.
//! The app asks GitHub for the latest release's `latest.json`; if it names a newer version, the app can
//! download it, check its signature against the public key built into this app, install it and restart.
//! An update that isn't signed by the Disk City release key is refused.

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::UpdaterExt;

#[derive(Serialize)]
pub struct Available {
    version: String,
    current: String,
    notes: Option<String>,
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<Option<Available>, String> {
    let up = app.updater().map_err(|e| e.to_string())?;
    Ok(up.check().await.map_err(|e| e.to_string())?.map(|u| Available {
        version: u.version.clone(),
        current: u.current_version.clone(),
        notes: u.body.clone(),
    }))
}

/// Downloads and installs the newest version, reporting progress as `update-progress` events
/// (bytes so far, total bytes if known), then restarts into it.
#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    let up = app.updater().map_err(|e| e.to_string())?;
    let Some(u) = up.check().await.map_err(|e| e.to_string())? else {
        return Err("You already have the newest version.".into());
    };
    let mut got: u64 = 0;
    let a = app.clone();
    u.download_and_install(
        move |chunk, total| {
            got += chunk as u64;
            let _ = a.emit("update-progress", (got, total));
        },
        || {},
    )
    .await
    .map_err(|e| e.to_string())?;
    app.restart();
}

#[tauri::command]
pub fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}
