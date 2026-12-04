use serde::{Deserialize, Serialize};

/// Classification of a GitHub release asset.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AssetType {
    Installer,
    Portable,
    Msi,
    Plugin,
    Extension,
    Archive,
    Macos,
    Linux,
    Mobile,
    Checksum,
    Other,
}

/// Update state for a tracked GitHub application.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum UpdateStatus {
    UpToDate,
    UpdateAvailable,
    NotInstalled,
    Unknown,
}

/// A classified and priority-ranked GitHub release asset.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WindowsAsset {
    pub id: u64,
    pub name: String,
    pub download_url: String,
    pub size: u64,
    pub content_type: Option<String>,
    pub asset_type: AssetType,
    #[serde(default)]
    pub priority: u8,
}

/// Metadata and filtered Windows assets for a single GitHub release.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReleaseInfo {
    pub tag_name: String,
    pub name: Option<String>,
    pub published_at: Option<String>,
    pub html_url: String,
    pub prerelease: bool,
    pub body: Option<String>,
    pub windows_assets: Vec<WindowsAsset>,
}

/// Summary of a GitHub repository returned from search or direct lookup.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RepoSummary {
    pub owner: String,
    pub repo: String,
    pub full_name: String,
    pub description: Option<String>,
    pub html_url: String,
    pub avatar_url: Option<String>,
    pub stars: u64,
    pub latest_release: Option<ReleaseInfo>,
}

/// A GitHub application tracked locally by the user.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TrackedApp {
    pub id: String,
    pub owner: String,
    pub repo: String,
    pub full_name: String,
    pub description: Option<String>,
    pub html_url: String,
    pub avatar_url: Option<String>,
    pub installed_version: Option<String>,
    pub latest_version: Option<String>,
    pub update_status: UpdateStatus,
    pub downloaded_file_path: Option<String>,
    pub selected_asset_name: Option<String>,
    pub last_checked: Option<String>,
    pub latest_release: Option<ReleaseInfo>,
}

/// Result returned after downloading a Windows release asset.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DownloadResult {
    pub repo_full_name: String,
    pub tag_name: String,
    pub asset_name: String,
    pub file_path: String,
    pub bytes_downloaded: u64,
}

/// Lifecycle state of an active or recent download.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DownloadStatus {
    Downloading,
    Completed,
    Cancelled,
    Failed,
}

/// Persistent download state tracked in Tauri managed state.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DownloadState {
    pub download_id: String,
    pub repo_full_name: String,
    pub asset_id: u64,
    pub asset_name: String,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: Option<f64>,
    pub status: DownloadStatus,
    pub saved_path: Option<String>,
    pub error: Option<String>,
}

/// Metadata for a file already present in the local app download folder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LocalDownloadFile {
    pub file_name: String,
    pub full_path: String,
    pub size_bytes: u64,
    pub modified_timestamp: Option<String>,
    pub detected_version: Option<String>,
}

/// Response from GitHub's OAuth Device Flow `/login/device/code` endpoint.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DeviceCodeResponse {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
}

/// Authenticated GitHub user profile from `/user`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GitHubUser {
    pub login: String,
    pub name: Option<String>,
    pub avatar_url: String,
    pub html_url: String,
}

/// Decoded repository README content and metadata from `/repos/{owner}/{repo}/readme`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RepoReadme {
    pub content: String,
    pub html_url: String,
    pub default_branch: String,
    #[serde(default)]
    pub is_html: bool,
}

impl TrackedApp {
    /// Recomputes `update_status` from `installed_version` and `latest_version`
    /// using numeric/semver-aware comparison.
    pub fn refresh_update_status(&mut self) {
        self.update_status = match (&self.installed_version, &self.latest_version) {
            (None, _) => UpdateStatus::NotInstalled,
            (Some(_), None) => UpdateStatus::Unknown,
            (Some(installed), Some(latest)) => {
                match compare_versions(latest, installed) {
                    std::cmp::Ordering::Greater => UpdateStatus::UpdateAvailable,
                    std::cmp::Ordering::Equal | std::cmp::Ordering::Less => UpdateStatus::UpToDate,
                }
            }
        };
    }
}

/// Parses a version tag like `v1.10.0-beta.1` into numeric core segments and an optional pre-release suffix.
fn parse_version_parts(tag: &str) -> (Vec<u64>, Option<String>) {
    let trimmed = tag.trim();
    let no_prefix = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);

    let without_build = no_prefix.split('+').next().unwrap_or(no_prefix);
    let (core_str, pre_str) = match without_build.split_once('-') {
        Some((core, pre)) if !pre.trim().is_empty() => (core, Some(pre.trim().to_ascii_lowercase())),
        _ => (without_build, None),
    };

    let nums: Vec<u64> = core_str
        .split('.')
        .filter_map(|part| {
            let digits: String = part.chars().take_while(|c| c.is_ascii_digit()).collect();
            if digits.is_empty() {
                None
            } else {
                digits.parse::<u64>().ok()
            }
        })
        .collect();

    (nums, pre_str)
}

/// Compares two version tags numerically (`1.10.0 > 1.2.0`, `1.2.0 > 1.2.0-beta.1`).
pub fn compare_versions(a: &str, b: &str) -> std::cmp::Ordering {
    let (nums_a, pre_a) = parse_version_parts(a);
    let (nums_b, pre_b) = parse_version_parts(b);

    if nums_a.is_empty() || nums_b.is_empty() {
        return a.trim().to_ascii_lowercase().cmp(&b.trim().to_ascii_lowercase());
    }

    let max_len = nums_a.len().max(nums_b.len());
    for i in 0..max_len {
        let va = *nums_a.get(i).unwrap_or(&0);
        let vb = *nums_b.get(i).unwrap_or(&0);
        match va.cmp(&vb) {
            std::cmp::Ordering::Equal => continue,
            non_eq => return non_eq,
        }
    }

    match (pre_a, pre_b) {
        (None, None) => std::cmp::Ordering::Equal,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (Some(_), None) => std::cmp::Ordering::Less,
        (Some(pa), Some(pb)) => pa.cmp(&pb),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cmp::Ordering;

    #[test]
    fn compares_numeric_versions_and_prereleases() {
        assert_eq!(compare_versions("1.10.0", "1.2.0"), Ordering::Greater);
        assert_eq!(compare_versions("v1.2.0", "1.2.0"), Ordering::Equal);
        assert_eq!(compare_versions("1.2.0", "1.2.0-beta.1"), Ordering::Greater);
        assert_eq!(compare_versions("v2.0", "v2.0.0"), Ordering::Equal);
        assert_eq!(
            compare_versions("1.0.0-beta", "1.0.0-alpha"),
            Ordering::Greater
        );
    }

    #[test]
    fn refreshes_tracked_app_update_status_numerically() {
        let mut app = TrackedApp {
            id: "acme/app".into(),
            owner: "acme".into(),
            repo: "app".into(),
            full_name: "acme/app".into(),
            description: None,
            html_url: "https://github.com/acme/app".into(),
            avatar_url: None,
            installed_version: Some("v1.2.0".into()),
            latest_version: Some("v1.10.0".into()),
            update_status: UpdateStatus::Unknown,
            downloaded_file_path: None,
            selected_asset_name: None,
            last_checked: None,
            latest_release: None,
        };
        app.refresh_update_status();
        assert_eq!(app.update_status, UpdateStatus::UpdateAvailable);

        app.installed_version = Some("1.10.0".into());
        app.refresh_update_status();
        assert_eq!(app.update_status, UpdateStatus::UpToDate);

        app.installed_version = None;
        app.refresh_update_status();
        assert_eq!(app.update_status, UpdateStatus::NotInstalled);
    }
}
