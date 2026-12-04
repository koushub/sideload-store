use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use futures_util::future::join_all;
use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, AUTHORIZATION, USER_AGENT};
use reqwest::{Client, StatusCode};
use serde::Deserialize;
use thiserror::Error;
use url::Url;

use crate::filter::{rank_and_classify_assets, RawReleaseAsset};
use crate::models::{DeviceCodeResponse, GitHubUser, ReleaseInfo, RepoReadme, RepoSummary};

const GITHUB_API_BASE: &str = "https://api.github.com";
const APP_USER_AGENT: &str = "sideload-store/0.1.0 (Windows; Tauri)";

/// Default GitHub OAuth App Client ID for Device Flow sign-in.
pub const DEFAULT_GITHUB_CLIENT_ID: &str = "Ov23lihzfHqSoh1uzhis";

#[derive(Debug, Error)]
pub enum GitHubError {
    #[error("Query cannot be empty")]
    EmptyQuery,
    #[error("Invalid GitHub repository URL or identifier: {0}")]
    InvalidRepoInput(String),
    #[error("GitHub API rate limit exceeded. Sign in with GitHub or add a Personal Access Token in Settings to increase limits to 5,000 req/hr.")]
    RateLimited,
    #[error("Repository not found: {0}")]
    NotFound(String),
    #[error("{0}")]
    Auth(String),
    #[error("GitHub API error ({status}): {message}")]
    Api { status: u16, message: String },
    #[error("HTTP request failed: {0}")]
    Http(#[from] reqwest::Error),
}

/// Parsed user input for repository lookup or search.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RepoQuery {
    Direct { owner: String, repo: String },
    Search(String),
}

/// Parses a GitHub URL (`https://github.com/owner/repo`), `owner/repo` slug,
/// or a free-text keyword search query.
pub fn parse_repo_input(input: &str) -> Result<RepoQuery, GitHubError> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err(GitHubError::EmptyQuery);
    }

    // Check if input looks like a URL
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        let url = Url::parse(trimmed)
            .map_err(|_| GitHubError::InvalidRepoInput(trimmed.to_string()))?;
        let host = url.host_str().unwrap_or_default().to_ascii_lowercase();
        if host != "github.com" && host != "www.github.com" {
            return Err(GitHubError::InvalidRepoInput(trimmed.to_string()));
        }

        let segments: Vec<&str> = url
            .path_segments()
            .map(|s| s.filter(|seg| !seg.is_empty()).collect())
            .unwrap_or_default();

        if segments.len() < 2 {
            return Err(GitHubError::InvalidRepoInput(trimmed.to_string()));
        }

        let owner = segments[0].to_string();
        let repo = segments[1].trim_end_matches(".git").to_string();
        if !is_valid_slug_part(&owner) || !is_valid_slug_part(&repo) {
            return Err(GitHubError::InvalidRepoInput(trimmed.to_string()));
        }

        return Ok(RepoQuery::Direct { owner, repo });
    }

    // Check if input is an `owner/repo` slug
    if !trimmed.contains(char::is_whitespace) && trimmed.contains('/') {
        let parts: Vec<&str> = trimmed.split('/').filter(|p| !p.is_empty()).collect();
        if parts.len() == 2 && is_valid_slug_part(parts[0]) && is_valid_slug_part(parts[1]) {
            return Ok(RepoQuery::Direct {
                owner: parts[0].to_string(),
                repo: parts[1].trim_end_matches(".git").to_string(),
            });
        }
    }

    Ok(RepoQuery::Search(trimmed.to_string()))
}

fn is_valid_slug_part(part: &str) -> bool {
    !part.is_empty()
        && part
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
}

/// Async GitHub REST API client.
#[derive(Debug, Clone)]
pub struct GitHubClient {
    client: Client,
    base_url: String,
}

impl Default for GitHubClient {
    fn default() -> Self {
        Self::new()
    }
}

impl GitHubClient {
    pub fn new() -> Self {
        let client = Client::builder()
            .user_agent(APP_USER_AGENT)
            .build()
            .expect("failed to build reqwest client");
        Self {
            client,
            base_url: GITHUB_API_BASE.to_string(),
        }
    }

    fn build_headers(&self, token: Option<&str>) -> Result<HeaderMap, GitHubError> {
        let mut headers = HeaderMap::new();
        headers.insert(USER_AGENT, HeaderValue::from_static(APP_USER_AGENT));
        headers.insert(
            ACCEPT,
            HeaderValue::from_static("application/vnd.github+json"),
        );
        headers.insert(
            "X-GitHub-Api-Version",
            HeaderValue::from_static("2022-11-28"),
        );

        if let Some(pat) = token.map(str::trim).filter(|t| !t.is_empty()) {
            let value = HeaderValue::from_str(&format!("Bearer {pat}"))
                .map_err(|_| GitHubError::InvalidRepoInput("Invalid GitHub token".into()))?;
            headers.insert(AUTHORIZATION, value);
        }

        Ok(headers)
    }

    async fn get_json<T: for<'de> Deserialize<'de>>(
        &self,
        url: &str,
        token: Option<&str>,
        not_found_context: &str,
    ) -> Result<T, GitHubError> {
        let headers = self.build_headers(token)?;
        let resp = self.client.get(url).headers(headers).send().await?;
        let status = resp.status();

        if status == StatusCode::NOT_FOUND {
            return Err(GitHubError::NotFound(not_found_context.to_string()));
        }
        if status == StatusCode::FORBIDDEN || status == StatusCode::TOO_MANY_REQUESTS {
            let remaining = resp
                .headers()
                .get("x-ratelimit-remaining")
                .and_then(|v| v.to_str().ok())
                .unwrap_or("")
                .to_string();
            let message = resp.text().await.unwrap_or_default();
            if remaining == "0"
                || status == StatusCode::TOO_MANY_REQUESTS
                || message.to_ascii_lowercase().contains("rate limit")
            {
                return Err(GitHubError::RateLimited);
            }
            return Err(GitHubError::Api {
                status: status.as_u16(),
                message,
            });
        }
        if !status.is_success() {
            let message = resp.text().await.unwrap_or_default();
            return Err(GitHubError::Api {
                status: status.as_u16(),
                message,
            });
        }

        Ok(resp.json::<T>().await?)
    }

    /// Fetches repository metadata and its latest release with Windows-filtered assets.
    pub async fn fetch_repo_summary(
        &self,
        owner: &str,
        repo: &str,
        token: Option<&str>,
    ) -> Result<RepoSummary, GitHubError> {
        let url = format!("{}/repos/{}/{}", self.base_url, owner, repo);
        let gh_repo: GhRepo = self
            .get_json(&url, token, &format!("{owner}/{repo}"))
            .await?;

        let latest_release = self
            .fetch_latest_release(&gh_repo.owner.login, &gh_repo.name, token)
            .await
            .unwrap_or(None);

        Ok(gh_repo.into_summary(latest_release))
    }

    /// Fetches the latest stable release (falling back to newest release if only prereleases exist).
    pub async fn fetch_latest_release(
        &self,
        owner: &str,
        repo: &str,
        token: Option<&str>,
    ) -> Result<Option<ReleaseInfo>, GitHubError> {
        self.fetch_latest_release_with_options(owner, repo, token, false)
            .await
    }

    /// Fetches the latest release, optionally including pre-releases as the primary target.
    pub async fn fetch_latest_release_with_options(
        &self,
        owner: &str,
        repo: &str,
        token: Option<&str>,
        include_prereleases: bool,
    ) -> Result<Option<ReleaseInfo>, GitHubError> {
        if include_prereleases {
            let releases = self.fetch_releases(owner, repo, token).await?;
            return Ok(releases.into_iter().next());
        }

        let latest_url = format!("{}/repos/{}/{}/releases/latest", self.base_url, owner, repo);
        match self
            .get_json::<GhRelease>(&latest_url, token, &format!("{owner}/{repo}"))
            .await
        {
            Ok(rel) => Ok(Some(rel.into_release_info())),
            Err(GitHubError::NotFound(_)) => {
                // Repo may only have prereleases or no releases at all.
                let releases = self.fetch_releases(owner, repo, token).await?;
                Ok(releases.into_iter().next())
            }
            Err(e) => Err(e),
        }
    }

    /// Fetches recent releases for a repository with Windows-filtered assets.
    /// Falls back to repository tags if no formal GitHub releases exist.
    pub async fn fetch_releases(
        &self,
        owner: &str,
        repo: &str,
        token: Option<&str>,
    ) -> Result<Vec<ReleaseInfo>, GitHubError> {
        let url = format!(
            "{}/repos/{}/{}/releases?per_page=15",
            self.base_url, owner, repo
        );
        let raw: Vec<GhRelease> = self
            .get_json(&url, token, &format!("{owner}/{repo}"))
            .await?;

        let releases: Vec<ReleaseInfo> = raw
            .into_iter()
            .filter(|r| !r.draft)
            .map(GhRelease::into_release_info)
            .collect();

        if !releases.is_empty() {
            return Ok(releases);
        }

        // Fall back to tags when a repository has no published releases.
        let tags_url = format!(
            "{}/repos/{}/{}/tags?per_page=10",
            self.base_url, owner, repo
        );
        let tags: Vec<GhTag> = self
            .get_json(&tags_url, token, &format!("{owner}/{repo}"))
            .await
            .unwrap_or_default();

        Ok(tags
            .into_iter()
            .map(|t| ReleaseInfo {
                tag_name: t.name.clone(),
                name: Some(format!("{} (Tag only — no published release)", t.name)),
                published_at: None,
                html_url: format!("https://github.com/{owner}/{repo}/releases/tag/{}", t.name),
                prerelease: false,
                body: None,
                windows_assets: Vec::new(),
            })
            .collect())
    }

    /// Searches GitHub repositories by keyword and attaches their latest Windows release info.
    pub async fn search_repos(
        &self,
        query: &str,
        token: Option<&str>,
    ) -> Result<Vec<RepoSummary>, GitHubError> {
        let mut url = Url::parse(&format!("{}/search/repositories", self.base_url))
            .expect("valid base url");
        url.query_pairs_mut()
            .append_pair("q", query)
            .append_pair("sort", "stars")
            .append_pair("order", "desc")
            .append_pair("per_page", "6");

        let search_res: GhSearchResponse = self
            .get_json(url.as_str(), token, query)
            .await?;

        let futures = search_res.items.into_iter().map(|item| async move {
            let latest = self
                .fetch_latest_release(&item.owner.login, &item.name, token)
                .await
                .unwrap_or(None);
            item.into_summary(latest)
        });

        Ok(join_all(futures).await)
    }

    /// Resolves a GitHub URL, `owner/repo` string, or keyword query into `RepoSummary` entries.
    pub async fn resolve_or_search(
        &self,
        input: &str,
        token: Option<&str>,
    ) -> Result<Vec<RepoSummary>, GitHubError> {
        match parse_repo_input(input)? {
            RepoQuery::Direct { owner, repo } => {
                let summary = self.fetch_repo_summary(&owner, &repo, token).await?;
                Ok(vec![summary])
            }
            RepoQuery::Search(query) => self.search_repos(&query, token).await,
        }
    }

    /// Resolves the effective OAuth Client ID, falling back to `DEFAULT_GITHUB_CLIENT_ID`.
    fn resolve_client_id<'a>(&self, client_id: Option<&'a str>) -> Result<&'a str, GitHubError> {
        let candidate = client_id
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(DEFAULT_GITHUB_CLIENT_ID);
        if candidate.is_empty() {
            return Err(GitHubError::Auth(
                "No GitHub OAuth Client ID configured. Enter one in Settings -> Advanced (or set DEFAULT_GITHUB_CLIENT_ID)."
                    .to_string(),
            ));
        }
        Ok(candidate)
    }

    /// Starts GitHub's OAuth Device Flow by requesting a device & user verification code.
    pub async fn start_device_flow(
        &self,
        client_id: Option<&str>,
    ) -> Result<DeviceCodeResponse, GitHubError> {
        let cid = self.resolve_client_id(client_id)?;
        let resp = self
            .client
            .post("https://github.com/login/device/code")
            .header(USER_AGENT, APP_USER_AGENT)
            .header(ACCEPT, "application/json")
            .json(&serde_json::json!({
                "client_id": cid,
                "scope": "public_repo"
            }))
            .send()
            .await?;

        if !resp.status().is_success() {
            let status = resp.status().as_u16();
            let message = resp.text().await.unwrap_or_default();
            return Err(GitHubError::Api { status, message });
        }

        let body: GhDeviceCodeOrError = resp.json().await?;
        if let Some(err) = body.error {
            return Err(GitHubError::Auth(
                body.error_description.unwrap_or(err),
            ));
        }

        Ok(DeviceCodeResponse {
            device_code: body.device_code.unwrap_or_default(),
            user_code: body.user_code.unwrap_or_default(),
            verification_uri: body
                .verification_uri
                .unwrap_or_else(|| "https://github.com/login/device".to_string()),
            expires_in: body.expires_in.unwrap_or(900),
            interval: body.interval.unwrap_or(5).max(1),
        })
    }

    /// Polls GitHub's `/login/oauth/access_token` endpoint until authorization succeeds,
    /// expires, is denied, or is cancelled locally.
    pub async fn poll_device_token(
        &self,
        client_id: Option<&str>,
        device_code: &str,
        interval: u64,
        cancel_flag: Option<&AtomicBool>,
    ) -> Result<String, GitHubError> {
        let cid = self.resolve_client_id(client_id)?;
        let mut poll_secs = interval.max(5);

        loop {
            // Sleep in 250ms increments so cancellation responds immediately.
            let ticks = poll_secs * 4;
            for _ in 0..ticks {
                if cancel_flag.is_some_and(|f| f.load(Ordering::Relaxed)) {
                    return Err(GitHubError::Auth("GitHub sign-in cancelled.".to_string()));
                }
                tokio::time::sleep(Duration::from_millis(250)).await;
            }

            let resp = self
                .client
                .post("https://github.com/login/oauth/access_token")
                .header(USER_AGENT, APP_USER_AGENT)
                .header(ACCEPT, "application/json")
                .json(&serde_json::json!({
                    "client_id": cid,
                    "device_code": device_code,
                    "grant_type": "urn:ietf:params:oauth:grant-type:device_code"
                }))
                .send()
                .await?;

            if !resp.status().is_success() {
                let status = resp.status().as_u16();
                let message = resp.text().await.unwrap_or_default();
                return Err(GitHubError::Api { status, message });
            }

            let payload: GhAccessTokenResponse = resp.json().await?;
            if let Some(token) = payload.access_token.filter(|t| !t.is_empty()) {
                return Ok(token);
            }

            match payload.error.as_deref() {
                Some("authorization_pending") => continue,
                Some("slow_down") => {
                    poll_secs += 5;
                    continue;
                }
                Some("expired_token") => {
                    return Err(GitHubError::Auth(
                        "The verification code expired. Please try signing in again.".to_string(),
                    ));
                }
                Some("access_denied") => {
                    return Err(GitHubError::Auth(
                        "GitHub authorization was denied.".to_string(),
                    ));
                }
                Some(other) => {
                    return Err(GitHubError::Auth(
                        payload
                            .error_description
                            .unwrap_or_else(|| other.to_string()),
                    ));
                }
                None => {
                    return Err(GitHubError::Auth(
                        "Unexpected response from GitHub OAuth.".to_string(),
                    ));
                }
            }
        }
    }

    /// Fetches the authenticated GitHub user's profile from `/user`.
    pub async fn fetch_user(&self, token: &str) -> Result<GitHubUser, GitHubError> {
        let url = format!("{}/user", self.base_url);
        self.get_json(&url, Some(token), "authenticated user").await
    }

    /// Fetches GitHub's rendered HTML README from `/repos/{owner}/{repo}/readme`
    /// using `Accept: application/vnd.github.html+json`.
    pub async fn fetch_readme(
        &self,
        owner: &str,
        repo: &str,
        token: Option<&str>,
    ) -> Result<Option<RepoReadme>, GitHubError> {
        let url = format!("{}/repos/{}/{}/readme", self.base_url, owner, repo);
        let mut headers = self.build_headers(token)?;
        headers.insert(
            ACCEPT,
            HeaderValue::from_static("application/vnd.github.html+json"),
        );

        let resp = self.client.get(&url).headers(headers).send().await?;
        let status = resp.status();

        if status == StatusCode::NOT_FOUND {
            return Ok(None);
        }
        if status == StatusCode::FORBIDDEN || status == StatusCode::TOO_MANY_REQUESTS {
            let remaining = resp
                .headers()
                .get("x-ratelimit-remaining")
                .and_then(|v| v.to_str().ok())
                .unwrap_or("")
                .to_string();
            let message = resp.text().await.unwrap_or_default();
            if remaining == "0"
                || status == StatusCode::TOO_MANY_REQUESTS
                || message.to_ascii_lowercase().contains("rate limit")
            {
                return Err(GitHubError::RateLimited);
            }
            return Err(GitHubError::Api {
                status: status.as_u16(),
                message,
            });
        }
        if !status.is_success() {
            let message = resp.text().await.unwrap_or_default();
            return Err(GitHubError::Api {
                status: status.as_u16(),
                message,
            });
        }

        let html = resp.text().await?;
        if !html.trim().is_empty() {
            return Ok(Some(RepoReadme {
                content: html,
                html_url: format!("https://github.com/{owner}/{repo}#readme"),
                default_branch: "HEAD".to_string(),
                is_html: true,
            }));
        }

        // Fallback to raw Markdown if HTML response was empty.
        let mut raw_headers = self.build_headers(token)?;
        raw_headers.insert(
            ACCEPT,
            HeaderValue::from_static("application/vnd.github.raw+json"),
        );
        let raw_resp = self.client.get(&url).headers(raw_headers).send().await?;
        if !raw_resp.status().is_success() {
            return Ok(None);
        }
        let raw_md = raw_resp.text().await?;
        if raw_md.trim().is_empty() {
            return Ok(None);
        }
        Ok(Some(RepoReadme {
            content: raw_md,
            html_url: format!("https://github.com/{owner}/{repo}#readme"),
            default_branch: "HEAD".to_string(),
            is_html: false,
        }))
    }
}

#[derive(Debug, Deserialize)]
struct GhDeviceCodeOrError {
    device_code: Option<String>,
    user_code: Option<String>,
    verification_uri: Option<String>,
    expires_in: Option<u64>,
    interval: Option<u64>,
    error: Option<String>,
    error_description: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GhAccessTokenResponse {
    access_token: Option<String>,
    error: Option<String>,
    error_description: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GhSearchResponse {
    items: Vec<GhRepo>,
}

#[derive(Debug, Deserialize)]
struct GhOwner {
    login: String,
    avatar_url: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GhRepo {
    name: String,
    full_name: String,
    owner: GhOwner,
    description: Option<String>,
    html_url: String,
    stargazers_count: u64,
}

impl GhRepo {
    fn into_summary(self, latest_release: Option<ReleaseInfo>) -> RepoSummary {
        RepoSummary {
            owner: self.owner.login,
            repo: self.name,
            full_name: self.full_name,
            description: self.description,
            html_url: self.html_url,
            avatar_url: self.owner.avatar_url,
            stars: self.stargazers_count,
            latest_release,
        }
    }
}

#[derive(Debug, Deserialize)]
struct GhRelease {
    tag_name: String,
    name: Option<String>,
    published_at: Option<String>,
    html_url: String,
    prerelease: bool,
    draft: bool,
    body: Option<String>,
    assets: Vec<GhAsset>,
}

impl GhRelease {
    fn into_release_info(self) -> ReleaseInfo {
        let raw_assets: Vec<RawReleaseAsset> = self
            .assets
            .into_iter()
            .map(|a| RawReleaseAsset {
                id: a.id,
                name: a.name,
                browser_download_url: a.browser_download_url,
                size: a.size,
                content_type: a.content_type,
            })
            .collect();

        ReleaseInfo {
            tag_name: self.tag_name,
            name: self.name,
            published_at: self.published_at,
            html_url: self.html_url,
            prerelease: self.prerelease,
            body: self.body,
            windows_assets: rank_and_classify_assets(&raw_assets),
        }
    }
}

#[derive(Debug, Deserialize)]
struct GhTag {
    name: String,
}

#[derive(Debug, Deserialize)]
struct GhAsset {
    id: u64,
    name: String,
    browser_download_url: String,
    size: u64,
    content_type: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_github_https_url() {
        let parsed = parse_repo_input("https://github.com/sharkdp/bat").unwrap();
        assert_eq!(
            parsed,
            RepoQuery::Direct {
                owner: "sharkdp".into(),
                repo: "bat".into()
            }
        );
    }

    #[test]
    fn parses_github_url_with_releases_path_and_git_suffix() {
        let parsed = parse_repo_input("https://github.com/obsidianmd/obsidian-releases.git/").unwrap();
        assert_eq!(
            parsed,
            RepoQuery::Direct {
                owner: "obsidianmd".into(),
                repo: "obsidian-releases".into()
            }
        );

        let with_releases =
            parse_repo_input("https://github.com/localsend/localsend/releases/tag/v1.15.0")
                .unwrap();
        assert_eq!(
            with_releases,
            RepoQuery::Direct {
                owner: "localsend".into(),
                repo: "localsend".into()
            }
        );
    }

    #[test]
    fn parses_owner_repo_slug() {
        let parsed = parse_repo_input("localsend/localsend").unwrap();
        assert_eq!(
            parsed,
            RepoQuery::Direct {
                owner: "localsend".into(),
                repo: "localsend".into()
            }
        );
    }

    #[test]
    fn parses_keyword_search() {
        let parsed = parse_repo_input("windows file manager").unwrap();
        assert_eq!(parsed, RepoQuery::Search("windows file manager".into()));
    }

    #[test]
    fn rejects_empty_input() {
        assert!(matches!(parse_repo_input("   "), Err(GitHubError::EmptyQuery)));
    }
}
