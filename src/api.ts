import { invoke } from "@tauri-apps/api/core";
import { openPath, openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
import type {
  DeviceCodeResponse,
  DownloadResult,
  DownloadState,
  GitHubUser,
  LocalDownloadFile,
  ReleaseInfo,
  RepoReadme,
  RepoSummary,
  TrackedApp,
  WindowsAsset,
} from "./types";

export async function searchOrResolveRepos(
  query: string,
  token: string | null,
): Promise<RepoSummary[]> {
  return invoke<RepoSummary[]>("search_or_resolve_repos", {
    query,
    token: token || null,
  });
}

export async function getRepoReleases(
  owner: string,
  repo: string,
  token: string | null,
): Promise<ReleaseInfo[]> {
  return invoke<ReleaseInfo[]>("get_repo_releases", {
    owner,
    repo,
    token: token || null,
  });
}

export async function listTrackedApps(): Promise<TrackedApp[]> {
  return invoke<TrackedApp[]>("list_tracked_apps");
}

export async function addTrackedApp(params: {
  repo: RepoSummary;
  installedVersion: string | null;
  selectedAssetName: string | null;
}): Promise<TrackedApp> {
  return invoke<TrackedApp>("add_tracked_app", {
    repo: params.repo,
    installedVersion: params.installedVersion,
    selectedAssetName: params.selectedAssetName,
  });
}

export async function removeTrackedApp(appId: string): Promise<TrackedApp[]> {
  return invoke<TrackedApp[]>("remove_tracked_app", { appId });
}

export async function checkAllUpdates(
  token: string | null,
  includePrereleases = false,
): Promise<TrackedApp[]> {
  return invoke<TrackedApp[]>("check_all_updates", {
    token: token || null,
    includePrereleases,
  });
}

export async function downloadAsset(params: {
  repoFullName: string;
  repoName: string;
  tagName: string;
  asset: WindowsAsset;
  markInstalled?: boolean;
  token: string | null;
  downloadId?: string;
  downloadDir?: string | null;
}): Promise<DownloadResult> {
  return invoke<DownloadResult>("download_asset", {
    repoFullName: params.repoFullName,
    repoName: params.repoName,
    tagName: params.tagName,
    asset: params.asset,
    markInstalled: params.markInstalled ?? true,
    token: params.token || null,
    downloadId: params.downloadId ?? null,
    downloadDir: params.downloadDir || null,
  });
}

export async function cancelDownload(downloadId: string): Promise<boolean> {
  return invoke<boolean>("cancel_download", { downloadId });
}

export async function getActiveDownloads(): Promise<DownloadState[]> {
  return invoke<DownloadState[]>("get_active_downloads");
}

export async function clearFinishedDownloads(): Promise<DownloadState[]> {
  return invoke<DownloadState[]>("clear_finished_downloads");
}

export async function scanLocalDownloads(
  repoName: string,
  customDownloadDir: string | null,
): Promise<LocalDownloadFile[]> {
  return invoke<LocalDownloadFile[]>("scan_local_downloads", {
    repoName,
    customDownloadDir: customDownloadDir || null,
  });
}

export async function ensureDownloadFolder(
  repoName: string,
  customDownloadDir: string | null,
): Promise<string> {
  return invoke<string>("ensure_download_folder", {
    repoName,
    customDownloadDir: customDownloadDir || null,
  });
}

export async function revealInExplorer(path: string): Promise<void> {
  try {
    await revealItemInDir(path);
  } catch {
    await openPath(path);
  }
}

export async function startGitHubDeviceFlow(
  clientId: string | null,
): Promise<DeviceCodeResponse> {
  return invoke<DeviceCodeResponse>("start_github_device_flow", {
    clientId: clientId || null,
  });
}

export async function pollGitHubDeviceToken(params: {
  clientId: string | null;
  deviceCode: string;
  interval: number;
}): Promise<string> {
  return invoke<string>("poll_github_device_token", {
    clientId: params.clientId || null,
    deviceCode: params.deviceCode,
    interval: params.interval,
  });
}

export async function cancelGitHubDeviceFlow(
  deviceCode: string,
): Promise<boolean> {
  return invoke<boolean>("cancel_github_device_flow", { deviceCode });
}

export async function getGitHubUser(token: string): Promise<GitHubUser> {
  return invoke<GitHubUser>("get_github_user", { token });
}

export async function getRepoReadme(
  owner: string,
  repo: string,
  token: string | null,
): Promise<RepoReadme | null> {
  return invoke<RepoReadme | null>("get_repo_readme", {
    owner,
    repo,
    token: token || null,
  });
}

export async function openExternalUrl(url: string): Promise<void> {
  try {
    await openUrl(url);
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
