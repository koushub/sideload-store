use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};
use thiserror::Error;

use crate::models::TrackedApp;

const TRACKED_APPS_FILENAME: &str = "tracked_apps.json";

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("Failed to resolve Tauri app data directory: {0}")]
    AppDataDir(String),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("JSON serialization error: {0}")]
    Json(#[from] serde_json::Error),
}

/// Returns the path to `tracked_apps.json` inside Tauri's `app_data_dir`.
pub fn tracked_apps_path(app: &AppHandle) -> Result<PathBuf, StorageError> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| StorageError::AppDataDir(e.to_string()))?;
    Ok(dir.join(TRACKED_APPS_FILENAME))
}

/// Loads all tracked apps from the given JSON file, returning an empty list if not yet created.
pub fn load_apps_from_path(path: &Path) -> Result<Vec<TrackedApp>, StorageError> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let content = fs::read_to_string(path)?;
    if content.trim().is_empty() {
        return Ok(Vec::new());
    }
    let apps: Vec<TrackedApp> = serde_json::from_str(&content)?;
    Ok(apps)
}

/// Persists all tracked apps to the given JSON file, creating parent directories if needed.
pub fn save_apps_to_path(path: &Path, apps: &[TrackedApp]) -> Result<(), StorageError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let json = serde_json::to_string_pretty(apps)?;
    fs::write(path, json)?;
    Ok(())
}

/// Inserts or updates a tracked app by its case-insensitive `id` (`owner/repo`).
pub fn upsert_app_at_path(path: &Path, app_entry: TrackedApp) -> Result<Vec<TrackedApp>, StorageError> {
    let mut apps = load_apps_from_path(path)?;
    if let Some(existing) = apps
        .iter_mut()
        .find(|a| a.id.eq_ignore_ascii_case(&app_entry.id))
    {
        *existing = app_entry;
    } else {
        apps.push(app_entry);
    }
    save_apps_to_path(path, &apps)?;
    Ok(apps)
}

/// Removes a tracked app by `id` (`owner/repo`), returning the updated list.
pub fn remove_app_at_path(path: &Path, app_id: &str) -> Result<Vec<TrackedApp>, StorageError> {
    let mut apps = load_apps_from_path(path)?;
    apps.retain(|a| !a.id.eq_ignore_ascii_case(app_id));
    save_apps_to_path(path, &apps)?;
    Ok(apps)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::UpdateStatus;
    use tempfile::TempDir;

    fn sample_app(id: &str) -> TrackedApp {
        TrackedApp {
            id: id.to_string(),
            owner: "acme".to_string(),
            repo: "tool".to_string(),
            full_name: id.to_string(),
            description: Some("A tool".to_string()),
            html_url: format!("https://github.com/{id}"),
            avatar_url: None,
            installed_version: Some("v1.0.0".to_string()),
            latest_version: Some("v1.1.0".to_string()),
            update_status: UpdateStatus::UpdateAvailable,
            downloaded_file_path: Some("C:\\Users\\test\\Downloads\\Sideload Store\\tool\\tool.exe".to_string()),
            selected_asset_name: Some("tool.exe".to_string()),
            last_checked: Some("2026-12-02T12:00:00Z".to_string()),
            latest_release: None,
        }
    }

    #[test]
    fn roundtrips_upsert_load_and_remove() {
        let dir = TempDir::new().unwrap();
        let file = dir.path().join("nested").join("tracked_apps.json");

        assert!(load_apps_from_path(&file).unwrap().is_empty());

        let app1 = sample_app("acme/tool");
        let after_add = upsert_app_at_path(&file, app1).unwrap();
        assert_eq!(after_add.len(), 1);
        assert_eq!(after_add[0].update_status, UpdateStatus::UpdateAvailable);

        let mut updated = after_add[0].clone();
        updated.installed_version = Some("v1.1.0".to_string());
        updated.refresh_update_status();
        let after_update = upsert_app_at_path(&file, updated).unwrap();
        assert_eq!(after_update.len(), 1);
        assert_eq!(after_update[0].update_status, UpdateStatus::UpToDate);

        let loaded = load_apps_from_path(&file).unwrap();
        assert_eq!(loaded, after_update);

        let after_remove = remove_app_at_path(&file, "ACME/TOOL").unwrap();
        assert!(after_remove.is_empty());
    }
}
