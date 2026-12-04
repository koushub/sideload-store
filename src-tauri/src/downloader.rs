use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use chrono::{DateTime, Utc};
use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION, USER_AGENT};
use reqwest::Client;
use tauri::{AppHandle, Emitter, Manager};
use thiserror::Error;
use tokio::fs;
use tokio::io::AsyncWriteExt;

use crate::models::{
    DownloadResult, DownloadState, DownloadStatus, LocalDownloadFile, WindowsAsset,
};

const APP_USER_AGENT: &str = "sideload-store/0.1.0 (Windows; Tauri)";
pub const DOWNLOAD_PROGRESS_EVENT: &str = "download-progress";
pub const DEFAULT_DOWNLOAD_SUBFOLDER: &str = "Sideload Store";

pub type DownloadStateMap = Arc<Mutex<HashMap<String, DownloadState>>>;

#[derive(Debug, Error)]
pub enum DownloadError {
    #[error("Failed to resolve Downloads directory: {0}")]
    DownloadDir(String),
    #[error("Invalid file or repository name: {0}")]
    InvalidPathSegment(String),
    #[error("Download cancelled")]
    Cancelled,
    #[error("Download failed with HTTP status {0}")]
    HttpStatus(u16),
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

fn resolve_download_root(
    app: &AppHandle,
    custom_dir: Option<&str>,
) -> Result<PathBuf, DownloadError> {
    if let Some(dir) = custom_dir.map(str::trim).filter(|d| !d.is_empty()) {
        return Ok(PathBuf::from(dir));
    }
    let downloads = app
        .path()
        .download_dir()
        .map_err(|e| DownloadError::DownloadDir(e.to_string()))?;
    Ok(downloads.join(DEFAULT_DOWNLOAD_SUBFOLDER))
}

/// Resolves `<custom_dir or Downloads/Sideload Store>/<repo-name>/`.
pub fn target_download_dir(
    app: &AppHandle,
    repo_name: &str,
    custom_dir: Option<&str>,
) -> Result<PathBuf, DownloadError> {
    let safe_repo = sanitize_segment(repo_name)?;
    let root = resolve_download_root(app, custom_dir)?;
    Ok(root.join(safe_repo))
}

/// Scans `<custom_dir or Downloads/Sideload Store>/<repo-name>/` for existing downloaded files.
pub fn scan_local_downloads(
    app: &AppHandle,
    repo_name: &str,
    custom_dir: Option<&str>,
) -> Result<Vec<LocalDownloadFile>, DownloadError> {
    let dir = target_download_dir(app, repo_name, custom_dir)?;
    scan_local_downloads_in_dir(&dir)
}

/// Ensures `<custom_dir or Downloads/Sideload Store>/<repo-name>/` exists and returns its path.
pub fn ensure_download_folder_exists(
    app: &AppHandle,
    repo_name: &str,
    custom_dir: Option<&str>,
) -> Result<String, DownloadError> {
    let dir = target_download_dir(app, repo_name, custom_dir)?;
    std::fs::create_dir_all(&dir)?;
    Ok(dir.to_string_lossy().into_owned())
}

/// Removes any leftover `.part` files inside `<Downloads>/Sideload Store/<repo>/`.
pub fn cleanup_orphan_part_files(
    app: &AppHandle,
    custom_dir: Option<&str>,
) -> Result<usize, DownloadError> {
    let root = resolve_download_root(app, custom_dir)?;
    cleanup_orphan_part_files_in_root(&root)
}

/// Removes leftover `.part` files inside immediate subdirectories (and root) of `root`.
pub fn cleanup_orphan_part_files_in_root(root: &Path) -> Result<usize, DownloadError> {
    if !root.exists() {
        return Ok(0);
    }
    let mut removed = 0usize;
    for entry in std::fs::read_dir(root)? {
        let entry = entry?;
        let path = entry.path();
        if path.is_file() && path.extension().and_then(|e| e.to_str()) == Some("part") {
            if std::fs::remove_file(&path).is_ok() {
                removed += 1;
            }
        } else if path.is_dir() {
            if let Ok(sub_entries) = std::fs::read_dir(&path) {
                for sub in sub_entries.flatten() {
                    let sub_path = sub.path();
                    if sub_path.is_file()
                        && sub_path.extension().and_then(|e| e.to_str()) == Some("part")
                        && std::fs::remove_file(&sub_path).is_ok()
                    {
                        removed += 1;
                    }
                }
            }
        }
    }
    Ok(removed)
}

/// Scans a local directory for completed download files (ignoring `.part` files).
pub fn scan_local_downloads_in_dir(dir: &Path) -> Result<Vec<LocalDownloadFile>, DownloadError> {
    if !dir.exists() {
        return Ok(Vec::new());
    }

    let mut files = Vec::new();
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let file_name = entry.file_name().to_string_lossy().into_owned();
        if file_name.ends_with(".part") {
            continue;
        }
        let metadata = entry.metadata()?;
        let modified_timestamp = metadata
            .modified()
            .ok()
            .map(|t| DateTime::<Utc>::from(t).to_rfc3339());
        let detected_version = extract_version_from_filename(&file_name);

        files.push(LocalDownloadFile {
            file_name: file_name.clone(),
            full_path: path.to_string_lossy().into_owned(),
            size_bytes: metadata.len(),
            modified_timestamp,
            detected_version,
        });
    }

    files.sort_by(|a, b| b.modified_timestamp.cmp(&a.modified_timestamp));
    Ok(files)
}

/// Stream-downloads a `WindowsAsset` into `<target_dir>/<asset-name>`.
#[allow(clippy::too_many_arguments)]
pub async fn download_windows_asset(
    app: &AppHandle,
    download_id: &str,
    repo_full_name: &str,
    repo_name: &str,
    tag_name: &str,
    asset: &WindowsAsset,
    token: Option<&str>,
    custom_dir: Option<&str>,
    cancel_flag: Option<&AtomicBool>,
    state_map: Option<&DownloadStateMap>,
) -> Result<DownloadResult, DownloadError> {
    let dir = target_download_dir(app, repo_name, custom_dir)?;
    download_asset_to_dir(
        Some(app),
        download_id,
        &dir,
        repo_full_name,
        tag_name,
        asset,
        token,
        cancel_flag,
        state_map,
    )
    .await
}

/// Stream-downloads a `WindowsAsset` into the specified directory (creating it if needed),
/// updating `state_map` and emitting `download-progress` events via Tauri's `Emitter`.
#[allow(clippy::too_many_arguments)]
pub async fn download_asset_to_dir(
    app: Option<&AppHandle>,
    download_id: &str,
    target_dir: &Path,
    repo_full_name: &str,
    tag_name: &str,
    asset: &WindowsAsset,
    token: Option<&str>,
    cancel_flag: Option<&AtomicBool>,
    state_map: Option<&DownloadStateMap>,
) -> Result<DownloadResult, DownloadError> {
    let safe_asset_name = sanitize_segment(&asset.name)?;

    if is_cancelled(cancel_flag) {
        update_and_emit(
            app,
            state_map,
            DownloadState {
                download_id: download_id.to_string(),
                repo_full_name: repo_full_name.to_string(),
                asset_id: asset.id,
                asset_name: safe_asset_name,
                downloaded_bytes: 0,
                total_bytes: None,
                percent: None,
                status: DownloadStatus::Cancelled,
                saved_path: None,
                error: None,
            },
        );
        return Err(DownloadError::Cancelled);
    }

    fs::create_dir_all(target_dir).await?;

    let part_path = target_dir.join(format!("{safe_asset_name}.part"));

    let mut headers = HeaderMap::new();
    headers.insert(USER_AGENT, HeaderValue::from_static(APP_USER_AGENT));
    if let Some(pat) = token.map(str::trim).filter(|t| !t.is_empty()) {
        if let Ok(val) = HeaderValue::from_str(&format!("Bearer {pat}")) {
            headers.insert(AUTHORIZATION, val);
        }
    }

    let client = Client::builder().user_agent(APP_USER_AGENT).build()?;
    let mut response = match client.get(&asset.download_url).headers(headers).send().await {
        Ok(resp) => resp,
        Err(err) => {
            let msg = err.to_string();
            update_and_emit(
                app,
                state_map,
                DownloadState {
                    download_id: download_id.to_string(),
                    repo_full_name: repo_full_name.to_string(),
                    asset_id: asset.id,
                    asset_name: safe_asset_name,
                    downloaded_bytes: 0,
                    total_bytes: None,
                    percent: None,
                    status: DownloadStatus::Failed,
                    saved_path: None,
                    error: Some(msg),
                },
            );
            return Err(DownloadError::Http(err));
        }
    };

    if !response.status().is_success() {
        let code = response.status().as_u16();
        let err = DownloadError::HttpStatus(code);
        update_and_emit(
            app,
            state_map,
            DownloadState {
                download_id: download_id.to_string(),
                repo_full_name: repo_full_name.to_string(),
                asset_id: asset.id,
                asset_name: safe_asset_name,
                downloaded_bytes: 0,
                total_bytes: None,
                percent: None,
                status: DownloadStatus::Failed,
                saved_path: None,
                error: Some(err.to_string()),
            },
        );
        return Err(err);
    }

    let total_bytes = response.content_length().filter(|&len| len > 0);
    let mut file = fs::File::create(&part_path).await?;
    let mut bytes_downloaded: u64 = 0;
    let mut last_emit = Instant::now();

    emit_progress(
        app,
        state_map,
        download_id,
        repo_full_name,
        asset.id,
        &safe_asset_name,
        0,
        total_bytes,
        DownloadStatus::Downloading,
        None,
        None,
    );

    loop {
        if is_cancelled(cancel_flag) {
            drop(file);
            let _ = fs::remove_file(&part_path).await;
            emit_progress(
                app,
                state_map,
                download_id,
                repo_full_name,
                asset.id,
                &safe_asset_name,
                bytes_downloaded,
                total_bytes,
                DownloadStatus::Cancelled,
                None,
                None,
            );
            return Err(DownloadError::Cancelled);
        }

        let chunk_res = response.chunk().await;
        let data = match chunk_res {
            Ok(Some(d)) => d,
            Ok(None) => break,
            Err(err) => {
                drop(file);
                let _ = fs::remove_file(&part_path).await;
                let msg = err.to_string();
                emit_progress(
                    app,
                    state_map,
                    download_id,
                    repo_full_name,
                    asset.id,
                    &safe_asset_name,
                    bytes_downloaded,
                    total_bytes,
                    DownloadStatus::Failed,
                    None,
                    Some(msg),
                );
                return Err(DownloadError::Http(err));
            }
        };

        if is_cancelled(cancel_flag) {
            drop(file);
            let _ = fs::remove_file(&part_path).await;
            emit_progress(
                app,
                state_map,
                download_id,
                repo_full_name,
                asset.id,
                &safe_asset_name,
                bytes_downloaded,
                total_bytes,
                DownloadStatus::Cancelled,
                None,
                None,
            );
            return Err(DownloadError::Cancelled);
        }

        file.write_all(&data).await?;
        bytes_downloaded += data.len() as u64;

        if last_emit.elapsed().as_millis() >= 60 {
            emit_progress(
                app,
                state_map,
                download_id,
                repo_full_name,
                asset.id,
                &safe_asset_name,
                bytes_downloaded,
                total_bytes,
                DownloadStatus::Downloading,
                None,
                None,
            );
            last_emit = Instant::now();
        }
    }

    file.flush().await?;
    drop(file);

    let resolved_path = unique_destination_path(target_dir, &safe_asset_name);
    let resolved_name = resolved_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(&safe_asset_name)
        .to_string();
    fs::rename(&part_path, &resolved_path).await?;

    let saved_path = resolved_path.to_string_lossy().into_owned();
    emit_progress(
        app,
        state_map,
        download_id,
        repo_full_name,
        asset.id,
        &resolved_name,
        bytes_downloaded,
        total_bytes.or(Some(bytes_downloaded)),
        DownloadStatus::Completed,
        Some(saved_path.clone()),
        None,
    );

    Ok(DownloadResult {
        repo_full_name: repo_full_name.to_string(),
        tag_name: tag_name.to_string(),
        asset_name: resolved_name,
        file_path: saved_path,
        bytes_downloaded,
    })
}

fn is_cancelled(flag: Option<&AtomicBool>) -> bool {
    flag.is_some_and(|f| f.load(Ordering::Relaxed))
}

#[allow(clippy::too_many_arguments)]
fn emit_progress(
    app: Option<&AppHandle>,
    state_map: Option<&DownloadStateMap>,
    download_id: &str,
    repo_full_name: &str,
    asset_id: u64,
    asset_name: &str,
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
    status: DownloadStatus,
    saved_path: Option<String>,
    error: Option<String>,
) {
    let percent = total_bytes
        .filter(|&t| t > 0)
        .map(|t| ((downloaded_bytes as f64 / t as f64) * 100.0).min(100.0));

    let payload = DownloadState {
        download_id: download_id.to_string(),
        repo_full_name: repo_full_name.to_string(),
        asset_id,
        asset_name: asset_name.to_string(),
        downloaded_bytes,
        total_bytes,
        percent,
        status,
        saved_path,
        error,
    };

    update_and_emit(app, state_map, payload);
}

fn update_and_emit(
    app: Option<&AppHandle>,
    state_map: Option<&DownloadStateMap>,
    payload: DownloadState,
) {
    if let Some(map) = state_map {
        if let Ok(mut guard) = map.lock() {
            guard.insert(payload.download_id.clone(), payload.clone());
        }
    }
    if let Some(handle) = app {
        let _ = handle.emit(DOWNLOAD_PROGRESS_EVENT, payload);
    }
}

/// Extracts a conservative semver-like version (e.g. `1.5.3` or `v1.10.0`) from an asset filename,
/// ignoring architecture, bitness, and resolution tokens (`x64`, `x86_64`, `arm64`, `32`, `64`, `1080p`).
pub fn extract_version_from_filename(name: &str) -> Option<String> {
    const IGNORED_TOKENS: &[&str] = &[
        "x64", "x86", "x86_64", "arm64", "aarch64", "win32", "win64", "32", "64", "1080p",
        "720p", "2160p", "4k", "2k", "utf8",
    ];

    for token in name.split(|c: char| c == '-' || c == '_' || c == ' ') {
        let lower = token.to_ascii_lowercase();
        if IGNORED_TOKENS.contains(&lower.as_str()) {
            continue;
        }
        let trimmed = token
            .trim_end_matches(".exe")
            .trim_end_matches(".msi")
            .trim_end_matches(".zip")
            .trim_end_matches(".7z");
        let core = trimmed
            .strip_prefix('v')
            .or_else(|| trimmed.strip_prefix('V'))
            .unwrap_or(trimmed);
        let parts: Vec<&str> = core.split('.').collect();
        if (2..=4).contains(&parts.len())
            && parts.iter().all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit()))
        {
            return Some(trimmed.to_string());
        }
    }
    None
}

/// Returns a non-overwriting destination path in `target_dir` by appending
/// ` (1)`, ` (2)`, etc. before the extension if `filename` already exists.
pub fn unique_destination_path(target_dir: &Path, filename: &str) -> PathBuf {
    let candidate = target_dir.join(filename);
    if !candidate.exists() {
        return candidate;
    }

    let path = Path::new(filename);
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(filename);
    let ext = path.extension().and_then(|e| e.to_str());

    let mut counter: u32 = 1;
    loop {
        let numbered = match ext {
            Some(e) if !e.is_empty() => format!("{stem} ({counter}).{e}"),
            _ => format!("{stem} ({counter})"),
        };
        let next_candidate = target_dir.join(&numbered);
        if !next_candidate.exists() {
            return next_candidate;
        }
        counter += 1;
    }
}

fn sanitize_segment(raw: &str) -> Result<String, DownloadError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err(DownloadError::InvalidPathSegment(raw.to_string()));
    }

    let sanitized: String = trimmed
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();

    if sanitized.is_empty() || sanitized == "." || sanitized == ".." {
        return Err(DownloadError::InvalidPathSegment(raw.to_string()));
    }

    Ok(sanitized)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn sanitizes_unsafe_windows_characters() {
        assert_eq!(sanitize_segment("my:app/v1?.exe").unwrap(), "my_app_v1_.exe");
        assert!(sanitize_segment("..").is_err());
        assert!(sanitize_segment("   ").is_err());
    }

    #[test]
    fn extracts_version_and_scans_local_downloads() {
        assert_eq!(
            extract_version_from_filename("rustdesk-1.5.3-x86_64.exe"),
            Some("1.5.3".to_string())
        );
        assert_eq!(
            extract_version_from_filename("LocalSend-v1.15.0-win-x64.zip"),
            Some("v1.15.0".to_string())
        );

        let dir = TempDir::new().unwrap();
        std::fs::write(dir.path().join("MyApp-2.4.1-setup.exe"), b"hello").unwrap();
        std::fs::write(dir.path().join("incomplete.exe.part"), b"partial").unwrap();

        let scanned = scan_local_downloads_in_dir(dir.path()).unwrap();
        assert_eq!(scanned.len(), 1);
        assert_eq!(scanned[0].file_name, "MyApp-2.4.1-setup.exe");
        assert_eq!(scanned[0].size_bytes, 5);
        assert_eq!(scanned[0].detected_version.as_deref(), Some("2.4.1"));
    }

    #[test]
    fn generates_non_overwriting_destination_paths() {
        let dir = TempDir::new().unwrap();
        let first = unique_destination_path(dir.path(), "MyApp.exe");
        assert_eq!(first.file_name().unwrap(), "MyApp.exe");

        std::fs::write(&first, b"v1").unwrap();
        let second = unique_destination_path(dir.path(), "MyApp.exe");
        assert_eq!(second.file_name().unwrap(), "MyApp (1).exe");

        std::fs::write(&second, b"v2").unwrap();
        let third = unique_destination_path(dir.path(), "MyApp.exe");
        assert_eq!(third.file_name().unwrap(), "MyApp (2).exe");
    }

    #[test]
    fn ignores_arch_tokens_and_cleans_orphan_parts() {
        assert_eq!(
            extract_version_from_filename("MyApp-win64-x86_64-1080p.exe"),
            None
        );

        let dir = TempDir::new().unwrap();
        let sub = dir.path().join("rustdesk");
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::write(sub.join("rustdesk.exe.part"), b"orphan").unwrap();
        std::fs::write(sub.join("rustdesk-1.5.3.exe"), b"good").unwrap();

        let removed = cleanup_orphan_part_files_in_root(dir.path()).unwrap();
        assert_eq!(removed, 1);
        assert!(!sub.join("rustdesk.exe.part").exists());
        assert!(sub.join("rustdesk-1.5.3.exe").exists());
    }

    #[test]
    fn default_download_subfolder_is_sideload_store() {
        assert_eq!(DEFAULT_DOWNLOAD_SUBFOLDER, "Sideload Store");
    }
}
