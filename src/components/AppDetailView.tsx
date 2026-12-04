import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FolderCheck,
  FolderOpen,
  Loader2,
  Package,
  Star,
  Tag,
  X,
} from "lucide-react";
import {
  addTrackedApp,
  getRepoReadme,
  getRepoReleases,
  openExternalUrl,
  revealInExplorer,
  scanLocalDownloads,
} from "../api";
import type {
  DownloadState,
  LocalDownloadFile,
  ReleaseInfo,
  RepoReadme,
  RepoSummary,
  TrackedApp,
  WindowsAsset,
} from "../types";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { ReadmeHtmlRenderer } from "./ReadmeHtmlRenderer";
import {
  assetTypeBadgeClass,
  assetTypeLabel,
  compareVersions,
  formatBytes,
  formatDate,
  formatStars,
  isWindowsOrPluginAsset,
} from "../utils/format";

interface AppDetailViewProps {
  repo: RepoSummary;
  token: string | null;
  downloadDir: string | null;
  preferredTag?: string | null;
  includePrereleases?: boolean;
  trackedApp: TrackedApp | undefined;
  downloads: Record<string, DownloadState>;
  onStartDownload: (params: {
    repoFullName: string;
    repoName: string;
    tagName: string;
    asset: WindowsAsset;
  }) => Promise<void>;
  onCancelDownload: (downloadId: string) => Promise<void>;
  onBack: () => void;
  onTrackedUpdated: (app: TrackedApp) => void;
  onUntrackApp: (appId: string) => Promise<void>;
}

export function AppDetailView({
  repo,
  token,
  downloadDir,
  preferredTag,
  includePrereleases = false,
  trackedApp,
  downloads,
  onStartDownload,
  onCancelDownload,
  onBack,
  onTrackedUpdated,
  onUntrackApp,
}: AppDetailViewProps) {
  const [releases, setReleases] = useState<ReleaseInfo[]>(
    repo.latest_release ? [repo.latest_release] : [],
  );
  const [selectedTag, setSelectedTag] = useState<string>(
    repo.latest_release?.tag_name ?? "",
  );
  const [loadingReleases, setLoadingReleases] = useState(true);
  const [releaseError, setReleaseError] = useState<string | null>(null);
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [readme, setReadme] = useState<RepoReadme | null>(null);
  const [loadingReadme, setLoadingReadme] = useState(true);
  const [readmeExpanded, setReadmeExpanded] = useState(false);
  const [assetFilter, setAssetFilter] = useState<"all" | "windows_plugins">("all");
  const [showAllAssets, setShowAllAssets] = useState(false);
  const [localFiles, setLocalFiles] = useState<LocalDownloadFile[]>([]);

  const repoDownloads = useMemo(
    () =>
      Object.values(downloads).filter(
        (d) => d.repo_full_name.toLowerCase() === repo.full_name.toLowerCase(),
      ),
    [downloads, repo.full_name],
  );

  const activeDownload = useMemo(
    () => repoDownloads.find((d) => d.status === "downloading") ?? null,
    [repoDownloads],
  );

  const latestCompletedDownload = useMemo(() => {
    const completed = repoDownloads.filter((d) => d.status === "completed");
    return completed.length > 0 ? completed[completed.length - 1] : null;
  }, [repoDownloads]);

  const latestFailedDownload = useMemo(() => {
    const failed = repoDownloads.filter((d) => d.status === "failed");
    return failed.length > 0 ? failed[failed.length - 1] : null;
  }, [repoDownloads]);

  const latestCancelledDownload = useMemo(() => {
    const cancelled = repoDownloads.filter((d) => d.status === "cancelled");
    return cancelled.length > 0 ? cancelled[cancelled.length - 1] : null;
  }, [repoDownloads]);

  const localFileByName = useMemo(() => {
    const map = new Map<string, LocalDownloadFile>();
    for (const file of localFiles) {
      map.set(file.file_name.toLowerCase(), file);
    }
    return map;
  }, [localFiles]);

  useEffect(() => {
    let cancelled = false;
    async function loadLocal() {
      try {
        const files = await scanLocalDownloads(repo.repo, downloadDir);
        if (!cancelled) setLocalFiles(files);
      } catch {
        if (!cancelled) setLocalFiles([]);
      }
    }
    void loadLocal();
    return () => {
      cancelled = true;
    };
  }, [
    repo.repo,
    downloadDir,
    latestCompletedDownload?.download_id,
    latestCompletedDownload?.saved_path,
  ]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoadingReleases(true);
      setReleaseError(null);
      try {
        const list = await getRepoReleases(repo.owner, repo.repo, token);
        if (cancelled) return;
        setReleases(list);
        if (list.length > 0) {
          const preferred = preferredTag
            ? list.find((r) => r.tag_name === preferredTag)
            : undefined;
          const defaultRel =
            preferred ??
            (includePrereleases
              ? list[0]
              : list.find((r) => !r.prerelease) ?? list[0]);
          setSelectedTag(defaultRel.tag_name);
        }
      } catch (err) {
        if (!cancelled) {
          setReleaseError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setLoadingReleases(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [repo.owner, repo.repo, token, preferredTag, includePrereleases]);

  useEffect(() => {
    let cancelled = false;
    async function loadReadme() {
      setLoadingReadme(true);
      setReadmeExpanded(false);
      try {
        const data = await getRepoReadme(repo.owner, repo.repo, token);
        if (!cancelled) setReadme(data);
      } catch {
        if (!cancelled) setReadme(null);
      } finally {
        if (!cancelled) setLoadingReadme(false);
      }
    }
    void loadReadme();
    return () => {
      cancelled = true;
    };
  }, [repo.owner, repo.repo, token, preferredTag, includePrereleases]);

  const currentRelease = useMemo(
    () => releases.find((r) => r.tag_name === selectedTag) ?? releases[0] ?? null,
    [releases, selectedTag],
  );

  const recommendedAsset = useMemo(() => {
    if (!currentRelease || currentRelease.windows_assets.length === 0) {
      return null;
    }
    const order = [
      "installer",
      "msi",
      "portable",
      "plugin",
      "extension",
      "archive",
    ] as const;
    for (const kind of order) {
      const match = currentRelease.windows_assets.find(
        (a) => a.asset_type === kind,
      );
      if (match) return match;
    }
    return currentRelease.windows_assets[0];
  }, [currentRelease]);

  const displayedAssets = useMemo(() => {
    if (!currentRelease) return [];
    if (assetFilter === "windows_plugins") {
      return currentRelease.windows_assets.filter(isWindowsOrPluginAsset);
    }
    return currentRelease.windows_assets;
  }, [currentRelease, assetFilter]);

  const hasMoreThanFiveAssets = displayedAssets.length > 5;
  const visibleAssets = useMemo(
    () =>
      hasMoreThanFiveAssets && !showAllAssets
        ? displayedAssets.slice(0, 5)
        : displayedAssets,
    [displayedAssets, hasMoreThanFiveAssets, showAllAssets],
  );

  async function handleDownload(asset: WindowsAsset) {
    if (!currentRelease || activeDownload) return;
    setActionError(null);
    await onStartDownload({
      repoFullName: repo.full_name,
      repoName: repo.repo,
      tagName: currentRelease.tag_name,
      asset,
    });
  }

  async function handleToggleTrack() {
    setTrackingBusy(true);
    setActionError(null);
    try {
      if (trackedApp) {
        await onUntrackApp(trackedApp.id);
        return;
      }
      const enrichedRepo: RepoSummary = {
        ...repo,
        latest_release: releases.find((r) => !r.prerelease) ?? releases[0] ?? repo.latest_release,
      };
      const installedVersion =
        currentRelease?.tag_name ?? repo.latest_release?.tag_name ?? null;
      const saved = await addTrackedApp({
        repo: enrichedRepo,
        installedVersion,
        selectedAssetName: recommendedAsset?.name ?? null,
      });
      onTrackedUpdated(saved);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setTrackingBusy(false);
    }
  }

  const isNewerThanInstalled =
    trackedApp?.installed_version && currentRelease
      ? compareVersions(currentRelease.tag_name, trackedApp.installed_version) > 0
      : false;

  return (
    <div className="space-y-6">
      {/* Top action bar */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-full border border-[#2A2A2D] bg-[#1B1B1D] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#F3F3EE] transition hover:border-[#F3F3EE]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        <button
          type="button"
          onClick={() => void openExternalUrl(repo.html_url)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#2A2A2D] bg-[#1B1B1D] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#F3F3EE] transition hover:border-[#F3F3EE]"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          GitHub
        </button>
      </div>

      {/* Hero Bento Section */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Left 2 cols: App Identity + Primary Sage Download Card */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-2">
          <div className="rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              {repo.avatar_url ? (
                <img
                  src={repo.avatar_url}
                  alt={repo.owner}
                  className="h-20 w-20 shrink-0 rounded-2xl border border-[#2A2A2D] object-cover"
                />
              ) : (
                <div className="font-display-condensed flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-[#2A2A2D] text-3xl font-extrabold text-[#F3F3EE]">
                  {repo.repo[0]?.toUpperCase()}
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-[#8E8E93]">
                    {repo.owner}/{repo.repo}
                  </span>
                  {currentRelease && (
                    <span className="rounded-full bg-[#F3F3EE] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#121212]">
                      {currentRelease.tag_name}
                    </span>
                  )}
                  {currentRelease?.prerelease && (
                    <span className="rounded-full bg-[#7B7EF8] px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#121212]">
                      Pre-release
                    </span>
                  )}
                  {trackedApp && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#C5D6D0] px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#121212]">
                      <CheckCircle2 className="h-3 w-3" />
                      Tracked
                    </span>
                  )}
                </div>

                <h1 className="font-display-condensed mt-2 text-4xl font-extrabold leading-none tracking-tight text-[#F3F3EE]">
                  {repo.repo}
                </h1>
                <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA]">
                  {repo.description || "No description provided."}
                </p>
              </div>
            </div>
          </div>

          {/* Primary Muted Sage Download Action Card */}
          <div className="rounded-2xl bg-[#C5D6D0] p-5 text-[#121212]">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#121212]/70">
                  {recommendedAsset
                    ? `Recommended ${assetTypeLabel(recommendedAsset.asset_type)}`
                    : "Track Repository"}
                </div>
                <div className="truncate font-mono text-sm font-semibold text-[#121212]">
                  {recommendedAsset
                    ? `${recommendedAsset.name} (${formatBytes(recommendedAsset.size)})`
                    : "No Windows binary in selected release"}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {recommendedAsset && (() => {
                  const isDownloadingRec =
                    activeDownload?.asset_name.toLowerCase() ===
                    recommendedAsset.name.toLowerCase();
                  const recLocalFile = localFileByName.get(
                    recommendedAsset.name.toLowerCase(),
                  );

                  if (recLocalFile && !isDownloadingRec) {
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void revealInExplorer(recLocalFile.full_path)
                          }
                          className="inline-flex items-center gap-2 rounded-full bg-[#121212] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#F3F3EE] transition hover:bg-[#242428]"
                        >
                          <FolderOpen className="h-4 w-4" />
                          Open in Folder
                        </button>
                        <button
                          type="button"
                          disabled={activeDownload !== null}
                          onClick={() => void handleDownload(recommendedAsset)}
                          title="Download another copy (non-overwriting)"
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#121212]/25 bg-[#F3F3EE]/80 px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-white disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Re-download
                        </button>
                      </>
                    );
                  }

                  return (
                    <button
                      type="button"
                      disabled={activeDownload !== null}
                      onClick={() => void handleDownload(recommendedAsset)}
                      className="inline-flex items-center gap-2 rounded-full bg-[#121212] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#F3F3EE] transition hover:bg-[#242428] disabled:opacity-50"
                    >
                      {isDownloadingRec ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Downloading
                        </>
                      ) : (
                        <>
                          <Download className="h-4 w-4" />
                          {isNewerThanInstalled ? "Download Update" : "Download"}
                        </>
                      )}
                    </button>
                  );
                })()}

                <button
                  type="button"
                  disabled={trackingBusy}
                  onClick={() => void handleToggleTrack()}
                  title={
                    trackedApp
                      ? "Click to remove from Tracked Apps"
                      : "Track app and mark selected release as installed"
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition disabled:opacity-50 ${
                    trackedApp
                      ? "border-[#121212] bg-[#121212]/10 text-[#121212] hover:border-[#FF6B57] hover:bg-[#FF6B57] hover:text-[#121212]"
                      : "border-[#121212]/25 bg-[#F3F3EE] text-[#121212] hover:bg-white"
                  }`}
                >
                  {trackedApp ? (
                    <>
                      <BookmarkCheck className="h-4 w-4" />
                      Tracked (Untrack)
                    </>
                  ) : (
                    <>
                      <BookmarkPlus className="h-4 w-4" />
                      Mark Installed
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Embedded Live Download Progress Bar + Cancel Pill */}
            {activeDownload && (
              <div className="mt-4 rounded-xl bg-[#121212] p-3.5 text-[#F3F3EE]">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="truncate font-mono">
                    DOWNLOADING {activeDownload.asset_name}
                  </span>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-mono text-[#C5D6D0]">
                      {formatBytes(activeDownload.downloaded_bytes)}
                      {activeDownload.total_bytes
                        ? ` / ${formatBytes(activeDownload.total_bytes)}`
                        : ""}
                      {activeDownload.percent !== null
                        ? ` (${activeDownload.percent.toFixed(0)}%)`
                        : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onCancelDownload(activeDownload.download_id)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#FF6B57] px-3 py-1 font-mono text-[11px] font-semibold uppercase text-[#121212] transition hover:bg-[#ff7f6e]"
                    >
                      <X className="h-3 w-3" />
                      Cancel
                    </button>
                  </div>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#2A2A2D]">
                  {activeDownload.percent !== null ? (
                    <div
                      className="h-full rounded-full bg-[#FF6B57] transition-[width] duration-150"
                      style={{
                        width: `${Math.min(100, Math.max(0, activeDownload.percent))}%`,
                      }}
                    />
                  ) : (
                    <div className="h-full w-1/3 animate-pulse rounded-full bg-[#FF6B57]" />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right col: 3 Bento Stat Tiles */}
        <div className="grid grid-cols-3 gap-3 lg:grid-cols-1">
          <div className="rounded-2xl bg-[#7B7EF8] p-4 text-[#121212]">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#121212]/80">
              Stars
            </div>
            <div className="font-display-condensed mt-1 flex items-center gap-2 text-3xl font-extrabold">
              <Star className="h-5 w-5 fill-[#121212] text-[#121212]" />
              {repo.stars > 0 ? formatStars(repo.stars) : "—"}
            </div>
          </div>

          <div className="rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-4">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#8E8E93]">
              Selected Release
            </div>
            <div className="mt-1 truncate font-mono text-lg font-semibold text-[#F3F3EE]">
              {currentRelease?.tag_name ?? "None"}
            </div>
          </div>

          <div className="rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-4">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#8E8E93]">
              Release Assets
            </div>
            <div className="font-display-condensed mt-1 text-3xl font-extrabold text-[#F3F3EE]">
              {currentRelease?.windows_assets.length ?? 0}
            </div>
          </div>
        </div>
      </div>

      {/* Local Folder Summary + Confirmation / Cancellation / Error Banners */}
      {localFiles.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] px-4 py-3 text-xs">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <div className="flex items-center gap-2 text-[#C5D6D0]">
              <FolderOpen className="h-4 w-4 shrink-0" />
              <span className="font-mono font-semibold">
                {localFiles.length} local file{localFiles.length === 1 ? "" : "s"} in{" "}
                {repo.repo}/
              </span>
            </div>
            <span className="truncate font-mono text-[11px] text-[#8E8E93]">
              Latest: {localFiles[0].file_name} (
              {formatBytes(localFiles[0].size_bytes)})
            </span>
          </div>

          <button
            type="button"
            onClick={() => void revealInExplorer(localFiles[0].full_path)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#F3F3EE] px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#121212] transition hover:bg-white"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Open Folder
          </button>
        </div>
      )}

      {!activeDownload && latestCancelledDownload && !latestCompletedDownload && (
        <div className="rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] px-4 py-3 font-mono text-xs text-[#F3F3EE]">
          Download cancelled for {latestCancelledDownload.asset_name}.
        </div>
      )}

      {!activeDownload && latestCompletedDownload?.saved_path && (
        <div className="flex items-start gap-3 rounded-2xl bg-[#C5D6D0] p-4 text-[#121212]">
          <FolderCheck className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold">
              Downloaded {latestCompletedDownload.asset_name} (
              {formatBytes(latestCompletedDownload.downloaded_bytes)})
            </p>
            <p className="mt-1 break-all font-mono text-xs text-[#121212]/80">
              {latestCompletedDownload.saved_path}
            </p>
          </div>
        </div>
      )}

      {(actionError || latestFailedDownload?.error || releaseError) && (
        <div className="rounded-2xl border border-[#FF6B57] bg-[#1B1B1D] px-4 py-3 text-sm text-[#FF6B57]">
          {actionError || latestFailedDownload?.error || releaseError}
        </div>
      )}

      {/* Releases & Assets Selector */}
      <div className="min-w-0 overflow-x-hidden rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display-condensed text-2xl font-bold text-[#F3F3EE]">
                RELEASES &amp; ASSETS
              </h2>
              {isNewerThanInstalled && (
                <span className="rounded-full bg-[#FF6B57] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#121212]">
                  Update Highlighted
                </span>
              )}
            </div>
            <p className="text-xs text-[#8E8E93]">
              Windows installers, plugins, and extensions are prioritized at the top.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-full border border-[#2E2E32] bg-[#121212] p-0.5">
              <button
                type="button"
                onClick={() => {
                  setAssetFilter("all");
                  setShowAllAssets(false);
                }}
                className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold transition ${
                  assetFilter === "all"
                    ? "bg-[#F3F3EE] text-[#121212]"
                    : "text-[#8E8E93] hover:text-[#F3F3EE]"
                }`}
              >
                All (Windows First)
              </button>
              <button
                type="button"
                onClick={() => {
                  setAssetFilter("windows_plugins");
                  setShowAllAssets(false);
                }}
                className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold transition ${
                  assetFilter === "windows_plugins"
                    ? "bg-[#C5D6D0] text-[#121212]"
                    : "text-[#8E8E93] hover:text-[#F3F3EE]"
                }`}
              >
                Windows &amp; Plugins Only
              </button>
            </div>

            {releases.length > 0 && (
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-[#8E8E93]" />
                <select
                  value={currentRelease?.tag_name ?? ""}
                  onChange={(e) => {
                    setSelectedTag(e.target.value);
                    setShowAllAssets(false);
                  }}
                  className="rounded-xl border border-[#2E2E32] bg-[#121212] px-3 py-2 font-mono text-xs font-medium text-[#F3F3EE] outline-none focus:border-[#F3F3EE]"
                >
                  {releases.map((rel) => (
                    <option key={rel.tag_name} value={rel.tag_name}>
                      {rel.tag_name}
                      {rel.prerelease ? " (Pre-release)" : ""} —{" "}
                      {formatDate(rel.published_at)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {loadingReleases && releases.length === 0 ? (
          <div className="mt-6 flex items-center gap-2 text-sm text-[#A1A1AA]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading releases...
          </div>
        ) : !currentRelease ? (
          <div className="mt-6 rounded-xl border border-[#2A2A2D] bg-[#121212] p-6 text-center text-sm text-[#A1A1AA]">
            No published GitHub releases found for this repo.
          </div>
        ) : displayedAssets.length === 0 ? (
          <div className="mt-6 rounded-xl border border-[#2A2A2D] bg-[#121212] p-6 text-center">
            <Package className="mx-auto h-8 w-8 text-[#71717A]" />
            <p className="mt-2 text-sm font-semibold text-[#F3F3EE]">
              {currentRelease.windows_assets.length === 0
                ? `No release assets in ${currentRelease.tag_name}`
                : `No Windows or plugin assets in ${currentRelease.tag_name}`}
            </p>
            <p className="mt-1 text-xs text-[#8E8E93]">
              {currentRelease.windows_assets.length > 0
                ? "Switch to All (Windows First) to view macOS, Linux, mobile, or checksum files."
                : "This release does not have downloadable binary attachments."}
            </p>
          </div>
        ) : (
          <div className="relative mt-4">
            <div className="divide-y divide-[#2A2A2D] overflow-hidden rounded-xl border border-[#2A2A2D] bg-[#121212]">
              {visibleAssets.map((asset) => {
                const isDownloading =
                  activeDownload?.asset_name.toLowerCase() ===
                  asset.name.toLowerCase();
                const localMatch = localFileByName.get(asset.name.toLowerCase());
                const isInFolder = Boolean(localMatch);
                return (
                  <div
                    key={asset.id}
                    className="flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="truncate font-mono text-sm font-medium text-[#F3F3EE]">
                          {asset.name}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${assetTypeBadgeClass(
                            asset.asset_type,
                          )}`}
                        >
                          {assetTypeLabel(asset.asset_type)}
                        </span>
                        {isInFolder && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#C5D6D0] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#121212]">
                            <FolderCheck className="h-3 w-3" />
                            In Folder
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-[#8E8E93]">
                        {formatBytes(asset.size)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {localMatch && !isDownloading ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void revealInExplorer(localMatch.full_path)
                            }
                            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#C5D6D0] px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-white"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            Open in Folder
                          </button>
                          <button
                            type="button"
                            disabled={activeDownload !== null}
                            onClick={() => void handleDownload(asset)}
                            title="Download another copy (non-overwriting)"
                            className="inline-flex items-center justify-center gap-1 rounded-full border border-[#2E2E32] bg-[#1B1B1D] px-3 py-1.5 font-mono text-[11px] font-semibold text-[#A1A1AA] transition hover:border-[#F3F3EE] hover:text-[#F3F3EE] disabled:opacity-45"
                          >
                            <Download className="h-3 w-3" />
                            Re-download
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={activeDownload !== null}
                          onClick={() => void handleDownload(asset)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F3F3EE] px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-white disabled:opacity-45"
                        >
                          {isDownloading ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Downloading
                            </>
                          ) : (
                            <>
                              <Download className="h-3.5 w-3.5" />
                              Download
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {hasMoreThanFiveAssets && !showAllAssets && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-24 items-end justify-center rounded-b-xl bg-gradient-to-t from-[#1B1B1D] via-[#1B1B1D]/85 to-transparent pb-3">
                <button
                  type="button"
                  onClick={() => setShowAllAssets(true)}
                  className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[#2E2E32] bg-[#121212] px-4 py-1.5 font-mono text-xs font-semibold text-[#F3F3EE] shadow-lg transition hover:border-[#F3F3EE]"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                  Show All ({displayedAssets.length - 5} more)
                </button>
              </div>
            )}

            {hasMoreThanFiveAssets && showAllAssets && (
              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAllAssets(false)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#2A2A2D] bg-[#121212] px-4 py-1.5 font-mono text-xs font-semibold text-[#A1A1AA] transition hover:border-[#F3F3EE] hover:text-[#F3F3EE]"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                  Show Top 5
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Release Notes */}
      {currentRelease?.body && (
        <div className="min-w-0 overflow-x-hidden rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="rounded-full bg-[#7B7EF8] px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#121212]">
                Release Notes
              </span>
              <span className="font-mono text-xs text-[#F3F3EE]">
                {currentRelease.tag_name}
              </span>
            </div>
            <span className="font-mono text-xs text-[#8E8E93]">
              {formatDate(currentRelease.published_at)}
            </span>
          </div>
          <div className="mt-4 max-h-96 overflow-y-auto pr-1">
            <MarkdownRenderer
              content={currentRelease.body}
              owner={repo.owner}
              repo={repo.repo}
              branch={readme?.default_branch ?? "main"}
            />
          </div>
        </div>
      )}

      {/* Compact README Section */}
      {!loadingReadme && readme && readme.content.trim().length > 0 && (
        <div className="min-w-0 overflow-x-hidden rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C5D6D0] px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#121212]">
                <BookOpen className="h-3 w-3" />
                README
              </span>
              <span className="font-mono text-xs text-[#8E8E93]">
                {repo.owner}/{repo.repo} ({readme.default_branch})
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReadmeExpanded((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#2A2A2D] bg-[#121212] px-3.5 py-1.5 text-xs font-semibold text-[#F3F3EE] transition hover:border-[#F3F3EE]"
              >
                {readmeExpanded ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    Collapse
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    Read Full README
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void openExternalUrl(readme.html_url)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F3EE] px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-white"
              >
                <ExternalLink className="h-3 w-3" />
                GitHub
              </button>
            </div>
          </div>

          <div
            className={`relative mt-4 ${
              readmeExpanded ? "" : "max-h-72 overflow-hidden"
            }`}
          >
            {readme.is_html ? (
              <ReadmeHtmlRenderer
                html={readme.content}
                owner={repo.owner}
                repo={repo.repo}
                branch={readme.default_branch}
              />
            ) : (
              <MarkdownRenderer
                content={readme.content}
                owner={repo.owner}
                repo={repo.repo}
                branch={readme.default_branch}
              />
            )}
            {!readmeExpanded && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#1B1B1D] via-[#1B1B1D]/80 to-transparent" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
