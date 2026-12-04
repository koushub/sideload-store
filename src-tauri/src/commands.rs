use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use chrono::Utc;
use futures_util::future::join_all;
use tauri::{AppHandle, State};

use crate::downloader::{
    download_windows_asset, ensure_download_folder_exists,
    scan_local_downloads as scan_local_downloads_fs, DownloadStateMap,
};
use crate::github::GitHubClient;
use crate::models::{
    DeviceCodeResponse, DownloadResult, DownloadState, DownloadStatus, GitHubUser,
    LocalDownloadFile, ReleaseInfo, RepoReadme, RepoSummary, TrackedApp, UpdateStatus,
    WindowsAsset,
};
use crate::storage::{
    load_apps_from_path, remove_app_at_path, save_apps_to_path, tracked_apps_path,
    upsert_app_at_path,
};

/// Shared application state managed by Tauri.
pub struct AppState {
    pub github: GitHubClient,
    pub active_downloads: Mutex<HashMap<String, Arc<AtomicBool>>>,
    pub download_states: DownloadStateMap,
    pub active_auth_polls: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            github: GitHubClient::new(),
            active_downloads: Mutex::new(HashMap::new()),
            download_states: Arc::new(Mutex::new(HashMap::new())),
            active_auth_polls: Mutex::new(HashMap::new()),
        }
    }
}

/// Resolves a GitHub URL, `owner/repo` string, or keyword search query into repository summaries
/// with Windows-filtered latest release assets.
#[tauri::command]
pub async fn search_or_resolve_repos(
    query: String,
    token: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<RepoSummary>, String> {
    state
        .github
        .resolve_or_search(&query, token.as_deref())
        .await
        .map_err(|e| e.to_string())
}

/// Fetches recent releases for a specific repository with Windows-filtered assets.
#[tauri::command]
pub async fn get_repo_releases(
    owner: String,
    repo: String,
    token: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<ReleaseInfo>, String> {
    state
        .github
        .fetch_releases(&owner, &repo, token.as_deref())
        .await
        .map_err(|e| e.to_string())
}

/// Lists all tracked apps persisted in Tauri's `app_data_dir`.
#[tauri::command]
pub async fn list_tracked_apps(app: AppHandle) -> Result<Vec<TrackedApp>, String> {
    let path = tracked_apps_path(&app).map_err(|e| e.to_string())?;
    load_apps_from_path(&path).map_err(|e| e.to_string())
}

/// Adds or updates a tracked app in local storage, preserving existing downloaded path/release if omitted.
#[tauri::command]
pub async fn add_tracked_app(
    repo: RepoSummary,
    installed_version: Option<String>,
    selected_asset_name: Option<String>,
    app: AppHandle,
) -> Result<TrackedApp, String> {
    let path = tracked_apps_path(&app).map_err(|e| e.to_string())?;
    let existing = load_apps_from_path(&path)
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|a| a.id.eq_ignore_ascii_case(&repo.full_name));

    let effective_release = repo
        .latest_release
        .or_else(|| existing.as_ref().and_then(|e| e.latest_release.clone()));
    let latest_version = effective_release
        .as_ref()
        .map(|r| r.tag_name.clone())
        .or_else(|| existing.as_ref().and_then(|e| e.latest_version.clone()));

    let mut tracked = TrackedApp {
        id: repo.full_name.clone(),
        owner: repo.owner,
        repo: repo.repo,
        full_name: repo.full_name,
        description: repo.description,
        html_url: repo.html_url,
        avatar_url: repo.avatar_url,
        installed_version,
        latest_version,
        update_status: UpdateStatus::Unknown,
        downloaded_file_path: existing.as_ref().and_then(|e| e.downloaded_file_path.clone()),
        selected_asset_name: selected_asset_name
            .or_else(|| existing.as_ref().and_then(|e| e.selected_asset_name.clone())),
        last_checked: Some(Utc::now().to_rfc3339()),
        latest_release: effective_release,
    };
    tracked.refresh_update_status();

    upsert_app_at_path(&path, tracked.clone()).map_err(|e| e.to_string())?;
    Ok(tracked)
}

/// Removes a tracked app by `id` (`owner/repo`) and returns the remaining tracked apps.
#[tauri::command]
pub async fn remove_tracked_app(
    app_id: String,
    app: AppHandle,
) -> Result<Vec<TrackedApp>, String> {
    let path = tracked_apps_path(&app).map_err(|e| e.to_string())?;
    remove_app_at_path(&path, &app_id).map_err(|e| e.to_string())
}

/// Checks all tracked repositories for new Windows releases and persists updated metadata.
#[tauri::command]
pub async fn check_all_updates(
    token: Option<String>,
    include_prereleases: Option<bool>,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<TrackedApp>, String> {
    let path = tracked_apps_path(&app).map_err(|e| e.to_string())?;
    let apps = load_apps_from_path(&path).map_err(|e| e.to_string())?;

    let token_ref = token.as_deref();
    let include_pre = include_prereleases.unwrap_or(false);
    let github = &state.github;

    let updated_futures = apps.into_iter().map(|mut tracked| async move {
        if let Ok(latest) = github
            .fetch_latest_release_with_options(&tracked.owner, &tracked.repo, token_ref, include_pre)
            .await
        {
            tracked.latest_version = latest.as_ref().map(|r| r.tag_name.clone());
            tracked.latest_release = latest;
            tracked.last_checked = Some(Utc::now().to_rfc3339());
            tracked.refresh_update_status();
        }
        tracked
    });

    let updated = join_all(updated_futures).await;
    save_apps_to_path(&path, &updated).map_err(|e| e.to_string())?;
    Ok(updated)
}

/// Stream-downloads a `WindowsAsset` into `<custom_dir or Downloads/Sideload Store>/<repo-name>/`
/// and updates the corresponding tracked app record if present.
#[tauri::command]
pub async fn download_asset(
    repo_full_name: String,
    repo_name: String,
    tag_name: String,
    asset: WindowsAsset,
    mark_installed: Option<bool>,
    token: Option<String>,
    download_id: Option<String>,
    download_dir: Option<String>,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<DownloadResult, String> {
    // Guard against duplicate concurrent downloads for the same repo + asset.
    {
        let states = state
            .download_states
            .lock()
            .map_err(|_| "Failed to lock download states".to_string())?;
        if let Some(existing) = states.values().find(|d| {
            d.status == DownloadStatus::Downloading
                && d.repo_full_name.eq_ignore_ascii_case(&repo_full_name)
                && d.asset_name.eq_ignore_ascii_case(&asset.name)
        }) {
            return Err(format!("ALREADY_DOWNLOADING:{}", existing.download_id));
        }
    }

    let id = download_id.unwrap_or_else(|| asset.id.to_string());
    let cancel_flag = Arc::new(AtomicBool::new(false));
    {
        let mut active = state
            .active_downloads
            .lock()
            .map_err(|_| "Failed to lock active downloads".to_string())?;
        active.insert(id.clone(), Arc::clone(&cancel_flag));
    }

    let download_outcome = download_windows_asset(
        &app,
        &id,
        &repo_full_name,
        &repo_name,
        &tag_name,
        &asset,
        token.as_deref(),
        download_dir.as_deref(),
        Some(cancel_flag.as_ref()),
        Some(&state.download_states),
    )
    .await;

    if let Ok(mut active) = state.active_downloads.lock() {
        active.remove(&id);
    }

    let result = download_outcome.map_err(|e| e.to_string())?;

    let path = tracked_apps_path(&app).map_err(|e| e.to_string())?;
    let mut apps = load_apps_from_path(&path).map_err(|e| e.to_string())?;
    if let Some(tracked) = apps
        .iter_mut()
        .find(|a| a.id.eq_ignore_ascii_case(&repo_full_name))
    {
        tracked.downloaded_file_path = Some(result.file_path.clone());
        tracked.selected_asset_name = Some(result.asset_name.clone());
        if mark_installed.unwrap_or(true) {
            tracked.installed_version = Some(tag_name);
        }
        tracked.refresh_update_status();
        save_apps_to_path(&path, &apps).map_err(|e| e.to_string())?;
    }

    Ok(result)
}

/// Signals an active download to cancel and clean up its partial file.
#[tauri::command]
pub async fn cancel_download(
    download_id: String,
    state: State<'_, AppState>,
) -> Result<bool, String> {
    let active = state
        .active_downloads
        .lock()
        .map_err(|_| "Failed to lock active downloads".to_string())?;
    if let Some(flag) = active.get(&download_id) {
        flag.store(true, Ordering::Relaxed);
        Ok(true)
    } else {
        Ok(false)
    }
}

/// Lists all active and recent download states tracked in Tauri managed state.
#[tauri::command]
pub async fn get_active_downloads(
    state: State<'_, AppState>,
) -> Result<Vec<DownloadState>, String> {
    let guard = state
        .download_states
        .lock()
        .map_err(|_| "Failed to lock download states".to_string())?;
    Ok(guard.values().cloned().collect())
}

/// Removes completed, cancelled, and failed downloads from Tauri managed state.
#[tauri::command]
pub async fn clear_finished_downloads(
    state: State<'_, AppState>,
) -> Result<Vec<DownloadState>, String> {
    let mut guard = state
        .download_states
        .lock()
        .map_err(|_| "Failed to lock download states".to_string())?;
    guard.retain(|_, d| d.status == DownloadStatus::Downloading);
    Ok(guard.values().cloned().collect())
}

/// Scans `<DownloadDir>/Sideload Store/<repo-name>/` (or custom directory) for existing files.
#[tauri::command]
pub async fn scan_local_downloads(
    repo_name: String,
    custom_download_dir: Option<String>,
    app: AppHandle,
) -> Result<Vec<LocalDownloadFile>, String> {
    scan_local_downloads_fs(&app, &repo_name, custom_download_dir.as_deref())
        .map_err(|e| e.to_string())
}

/// Ensures the download folder for `<repo-name>` exists and returns its path.
#[tauri::command]
pub async fn ensure_download_folder(
    repo_name: String,
    custom_download_dir: Option<String>,
    app: AppHandle,
) -> Result<String, String> {
    ensure_download_folder_exists(&app, &repo_name, custom_download_dir.as_deref())
        .map_err(|e| e.to_string())
}

/// Starts GitHub's OAuth Device Flow and returns the verification URI and `user_code`.
#[tauri::command]
pub async fn start_github_device_flow(
    client_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<DeviceCodeResponse, String> {
    state
        .github
        .start_device_flow(client_id.as_deref())
        .await
        .map_err(|e| e.to_string())
}

/// Polls GitHub's OAuth token endpoint until authorization succeeds, fails, or is cancelled.
#[tauri::command]
pub async fn poll_github_device_token(
    client_id: Option<String>,
    device_code: String,
    interval: u64,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let cancel_flag = Arc::new(AtomicBool::new(false));
    {
        let mut polls = state
            .active_auth_polls
            .lock()
            .map_err(|_| "Failed to lock active auth polls".to_string())?;
        polls.insert(device_code.clone(), Arc::clone(&cancel_flag));
    }

    let result = state
        .github
        .poll_device_token(
            client_id.as_deref(),
            &device_code,
            interval,
            Some(cancel_flag.as_ref()),
        )
        .await;

    if let Ok(mut polls) = state.active_auth_polls.lock() {
        polls.remove(&device_code);
    }

    result.map_err(|e| e.to_string())
}

/// Cancels an active GitHub Device Flow polling loop.
#[tauri::command]
pub async fn cancel_github_device_flow(
    device_code: String,
    state: State<'_, AppState>,
) -> Result<bool, String> {
    let polls = state
        .active_auth_polls
        .lock()
        .map_err(|_| "Failed to lock active auth polls".to_string())?;
    if let Some(flag) = polls.get(&device_code) {
        flag.store(true, Ordering::Relaxed);
        Ok(true)
    } else {
        Ok(false)
    }
}

/// Fetches the authenticated GitHub user's profile (`/user`).
#[tauri::command]
pub async fn get_github_user(
    token: String,
    state: State<'_, AppState>,
) -> Result<GitHubUser, String> {
    state
        .github
        .fetch_user(&token)
        .await
        .map_err(|e| e.to_string())
}

/// Fetches and decodes a repository's README Markdown.
#[tauri::command]
pub async fn get_repo_readme(
    owner: String,
    repo: String,
    token: Option<String>,
    state: State<'_, AppState>,
) -> Result<Option<RepoReadme>, String> {
    state
        .github
        .fetch_readme(&owner, &repo, token.as_deref())
        .await
        .map_err(|e| e.to_string())
}
