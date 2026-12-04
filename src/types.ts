export type AssetType =
  | "installer"
  | "portable"
  | "msi"
  | "plugin"
  | "extension"
  | "archive"
  | "macos"
  | "linux"
  | "mobile"
  | "checksum"
  | "other";

export type UpdateStatus =
  | "up_to_date"
  | "update_available"
  | "not_installed"
  | "unknown";

export interface WindowsAsset {
  id: number;
  name: string;
  download_url: string;
  size: number;
  content_type: string | null;
  asset_type: AssetType;
  priority?: number;
}

export interface ReleaseInfo {
  tag_name: string;
  name: string | null;
  published_at: string | null;
  html_url: string;
  prerelease: boolean;
  body: string | null;
  windows_assets: WindowsAsset[];
}

export interface RepoSummary {
  owner: string;
  repo: string;
  full_name: string;
  description: string | null;
  html_url: string;
  avatar_url: string | null;
  stars: number;
  latest_release: ReleaseInfo | null;
}

export interface TrackedApp {
  id: string;
  owner: string;
  repo: string;
  full_name: string;
  description: string | null;
  html_url: string;
  avatar_url: string | null;
  installed_version: string | null;
  latest_version: string | null;
  update_status: UpdateStatus;
  downloaded_file_path: string | null;
  selected_asset_name: string | null;
  last_checked: string | null;
  latest_release: ReleaseInfo | null;
}

export interface DownloadResult {
  repo_full_name: string;
  tag_name: string;
  asset_name: string;
  file_path: string;
  bytes_downloaded: number;
}

export type DownloadStatus = "downloading" | "completed" | "cancelled" | "failed";

export interface DownloadState {
  download_id: string;
  repo_full_name: string;
  asset_id: number;
  asset_name: string;
  downloaded_bytes: number;
  total_bytes: number | null;
  percent: number | null;
  status: DownloadStatus;
  saved_path: string | null;
  error: string | null;
}

export interface LocalDownloadFile {
  file_name: string;
  full_path: string;
  size_bytes: number;
  modified_timestamp: string | null;
  detected_version: string | null;
}

export interface DeviceCodeResponse {
  device_code: string;
  user_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
}

export interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
}

export interface RepoReadme {
  content: string;
  html_url: string;
  default_branch: string;
  is_html?: boolean;
}

export interface CatalogItem {
  id: string;
  name: string;
  repo: string;
  category: string;
  featured: boolean;
  tagline: string;
}

export type NavTab = "tracked" | "discover" | "settings";

export type HistoryEntry =
  | { kind: "tracked" }
  | { kind: "discover"; query: string; results: RepoSummary[]; hasSearched: boolean }
  | { kind: "detail"; repo: RepoSummary; fromTab: NavTab; preferredTag?: string | null }
  | { kind: "settings" };
