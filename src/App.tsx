import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  Trash2,
  X,
} from "lucide-react";
import sideloadLogo from "./assets/sideload-logo.png";
import "./App.css";
import {
  addTrackedApp,
  cancelDownload,
  checkAllUpdates,
  clearFinishedDownloads,
  downloadAsset,
  getActiveDownloads,
  getGitHubUser,
  listTrackedApps,
  removeTrackedApp,
  revealInExplorer,
} from "./api";
import { AppDetailView } from "./components/AppDetailView";
import { BottomDock } from "./components/BottomDock";
import { DiscoverView } from "./components/DiscoverView";
import { SettingsView } from "./components/SettingsView";
import { TrackedAppsView } from "./components/TrackedAppsView";
import type {
  CatalogItem,
  DownloadState,
  GitHubUser,
  HistoryEntry,
  NavTab,
  RepoSummary,
  TrackedApp,
  WindowsAsset,
} from "./types";
import { BUNDLED_CATALOG, fetchRemoteCatalog, validateCatalog } from "./utils/catalog";
import {
  compareVersions,
  formatBytes,
  trackedAppToRepoSummary,
} from "./utils/format";

const TOKEN_STORAGE_KEY = "sideload_tracker_github_pat";
const DOWNLOAD_DIR_STORAGE_KEY = "sideload_tracker_download_dir";
const INCLUDE_PRERELEASES_STORAGE_KEY = "sideload_tracker_include_prereleases";
const CATALOG_URL_STORAGE_KEY = "sideload_tracker_catalog_url";
const CATALOG_CACHE_STORAGE_KEY = "sideload_tracker_catalog_cache";
const CATALOG_LAST_CHECK_STORAGE_KEY = "sideload_tracker_catalog_last_check";
const CATALOG_KNOWN_REPOS_STORAGE_KEY = "sideload_tracker_catalog_known_repos";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function readCachedCatalog(hasRemoteUrl: boolean): {
  items: CatalogItem[];
  source: "bundled" | "remote";
} {
  if (hasRemoteUrl) {
    try {
      const raw = localStorage.getItem(CATALOG_CACHE_STORAGE_KEY);
      if (raw) {
        const parsed = validateCatalog(JSON.parse(raw));
        if (parsed) return { items: parsed, source: "remote" };
      }
    } catch {
      // Fall back to bundled
    }
  }
  return { items: BUNDLED_CATALOG, source: "bundled" };
}

function readKnownRepos(fallbackItems: CatalogItem[]): string[] {
  try {
    const raw = localStorage.getItem(CATALOG_KNOWN_REPOS_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((r): r is string => typeof r === "string");
      }
    }
  } catch {
    // Seed from fallback
  }
  const seeded = fallbackItems.map((i) => i.repo.toLowerCase());
  try {
    localStorage.setItem(CATALOG_KNOWN_REPOS_STORAGE_KEY, JSON.stringify(seeded));
  } catch {
    // Ignore
  }
  return seeded;
}

function entryTab(entry: HistoryEntry): NavTab {
  return entry.kind === "detail" ? entry.fromTab : entry.kind;
}

export function App() {
  const [history, setHistory] = useState<HistoryEntry[]>([{ kind: "tracked" }]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const currentEntry = history[historyIndex] ?? { kind: "tracked" };
  const activeTab = entryTab(currentEntry);

  const [trackedApps, setTrackedApps] = useState<TrackedApp[]>([]);
  const [loadingTracked, setLoadingTracked] = useState(true);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [token, setToken] = useState<string>(() => {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });

  const [githubUser, setGithubUser] = useState<GitHubUser | null>(null);

  const [downloadDir, setDownloadDir] = useState<string>(() => {
    try {
      return localStorage.getItem(DOWNLOAD_DIR_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });

  const [includePrereleases, setIncludePrereleases] = useState<boolean>(() => {
    try {
      return localStorage.getItem(INCLUDE_PRERELEASES_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  const [downloads, setDownloads] = useState<Record<string, DownloadState>>({});
  const [downloadsPopoverOpen, setDownloadsPopoverOpen] = useState(false);
  const downloadsPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!downloadsPopoverOpen) return;
    function handleMouseDown(e: MouseEvent) {
      if (
        downloadsPopoverRef.current &&
        !downloadsPopoverRef.current.contains(e.target as Node)
      ) {
        setDownloadsPopoverOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDownloadsPopoverOpen(false);
      }
    }
    window.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [downloadsPopoverOpen]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void getActiveDownloads()
      .then((list) => {
        if (list.length === 0) return;
        setDownloads((prev) => {
          const next = { ...prev };
          for (const item of list) {
            next[item.download_id] = item;
          }
          return next;
        });
      })
      .catch(() => {});

    void listen<DownloadState>("download-progress", (event) => {
      const payload = event.payload;
      setDownloads((prev) => ({
        ...prev,
        [payload.download_id]: payload,
      }));
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      unlisten?.();
    };
  }, []);

  const [catalogUrl, setCatalogUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(CATALOG_URL_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });

  const initialCatalog = useMemo(
    () => readCachedCatalog(Boolean(catalogUrl.trim())),
    // Only compute initial snapshot once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [catalogItems, setCatalogItems] = useState<CatalogItem[]>(
    initialCatalog.items,
  );
  const [catalogSource, setCatalogSource] = useState<"bundled" | "remote">(
    initialCatalog.source,
  );
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [lastCatalogCheckAt, setLastCatalogCheckAt] = useState<string | null>(
    () => {
      try {
        return localStorage.getItem(CATALOG_LAST_CHECK_STORAGE_KEY);
      } catch {
        return null;
      }
    },
  );
  const [knownCatalogRepos, setKnownCatalogRepos] = useState<string[]>(() =>
    readKnownRepos(initialCatalog.items),
  );

  const newCatalogRepos = useMemo(() => {
    const knownSet = new Set(knownCatalogRepos.map((r) => r.toLowerCase()));
    return catalogItems
      .map((i) => i.repo.toLowerCase())
      .filter((repo) => !knownSet.has(repo));
  }, [catalogItems, knownCatalogRepos]);

  const loadCatalogFromUrl = useCallback(async (urlToLoad: string) => {
    const trimmed = urlToLoad.trim();
    if (!trimmed) {
      setCatalogItems(BUNDLED_CATALOG);
      setCatalogSource("bundled");
      setCatalogError(null);
      return;
    }
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const remote = await fetchRemoteCatalog(trimmed);
      const nowIso = new Date().toISOString();
      setCatalogItems(remote);
      setCatalogSource("remote");
      setLastCatalogCheckAt(nowIso);
      try {
        localStorage.setItem(CATALOG_CACHE_STORAGE_KEY, JSON.stringify(remote));
        localStorage.setItem(CATALOG_LAST_CHECK_STORAGE_KEY, nowIso);
      } catch {
        // Ignore storage errors
      }
    } catch (err) {
      setCatalogError(
        `${err instanceof Error ? err.message : String(err)} Using cached/bundled catalog.`,
      );
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  // Weekly background auto-check on startup when remote catalog URL is configured
  useEffect(() => {
    const trimmed = catalogUrl.trim();
    if (!trimmed) return;
    const lastMs = lastCatalogCheckAt ? Date.parse(lastCatalogCheckAt) : NaN;
    const isStale =
      !lastCatalogCheckAt ||
      Number.isNaN(lastMs) ||
      Date.now() - lastMs >= SEVEN_DAYS_MS;
    if (isStale) {
      void loadCatalogFromUrl(trimmed);
    }
    // Run on startup / URL change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogUrl]);

  const handleDismissNewCatalogRepos = useCallback(() => {
    const allRepos = Array.from(
      new Set([
        ...knownCatalogRepos.map((r) => r.toLowerCase()),
        ...catalogItems.map((i) => i.repo.toLowerCase()),
      ]),
    );
    setKnownCatalogRepos(allRepos);
    try {
      localStorage.setItem(
        CATALOG_KNOWN_REPOS_STORAGE_KEY,
        JSON.stringify(allRepos),
      );
    } catch {
      // Ignore
    }
  }, [knownCatalogRepos, catalogItems]);

  useEffect(() => {
    if (!token.trim()) {
      setGithubUser(null);
      return;
    }
    let cancelled = false;
    void getGitHubUser(token.trim())
      .then((user) => {
        if (!cancelled) setGithubUser(user);
      })
      .catch(() => {
        if (!cancelled) setGithubUser(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;

  const pushHistory = useCallback(
    (next: HistoryEntry) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        const current = sliced[sliced.length - 1];
        if (
          current &&
          current.kind === next.kind &&
          (next.kind === "tracked" ||
            next.kind === "settings" ||
            (next.kind === "discover" &&
              current.kind === "discover" &&
              current.query === next.query &&
              current.hasSearched === next.hasSearched) ||
            (next.kind === "detail" &&
              current.kind === "detail" &&
              current.repo.full_name === next.repo.full_name))
        ) {
          return prev;
        }
        const updated = [...sliced, next];
        setHistoryIndex(updated.length - 1);
        return updated;
      });
    },
    [historyIndex],
  );

  const goBack = useCallback(() => {
    setHistoryIndex((idx) => (idx > 0 ? idx - 1 : idx));
  }, []);

  const goForward = useCallback(() => {
    setHistoryIndex((idx) => (idx < history.length - 1 ? idx + 1 : idx));
  }, [history.length]);

  // Intercept hardware mouse Back (button 3 / buttons & 8) and Forward (button 4 / buttons & 16)
  useEffect(() => {
    function handleAuxOrMouseDown(e: MouseEvent) {
      if (
        e.button === 3 ||
        e.button === 4 ||
        (e.buttons & 8) !== 0 ||
        (e.buttons & 16) !== 0
      ) {
        e.preventDefault();
      }
    }

    function handleMouseUp(e: MouseEvent) {
      if (e.button === 3 || (e.buttons & 8) !== 0) {
        e.preventDefault();
        goBack();
      } else if (e.button === 4 || (e.buttons & 16) !== 0) {
        e.preventDefault();
        goForward();
      }
    }

    window.addEventListener("auxclick", handleAuxOrMouseDown);
    window.addEventListener("mousedown", handleAuxOrMouseDown);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("auxclick", handleAuxOrMouseDown);
      window.removeEventListener("mousedown", handleAuxOrMouseDown);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [goBack, goForward]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoadingTracked(true);
      try {
        const list = await listTrackedApps();
        if (cancelled) return;
        setTrackedApps(list);
        const homeEntry: HistoryEntry =
          list.length === 0
            ? {
                kind: "discover",
                query: "",
                results: [],
                hasSearched: false,
              }
            : { kind: "tracked" };
        setHistory([homeEntry]);
        setHistoryIndex(0);
      } catch (err) {
        if (!cancelled) {
          setBannerError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setLoadingTracked(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const updatesAvailableCount = useMemo(
    () =>
      trackedApps.filter((a) => a.update_status === "update_available").length,
    [trackedApps],
  );

  function handleSaveToken(nextToken: string) {
    setToken(nextToken);
    try {
      if (nextToken) {
        localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
      } else {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        setGithubUser(null);
      }
    } catch {
      // Ignore storage errors
    }
  }

  function handleSaveDownloadDir(nextDir: string) {
    setDownloadDir(nextDir);
    try {
      if (nextDir) {
        localStorage.setItem(DOWNLOAD_DIR_STORAGE_KEY, nextDir);
      } else {
        localStorage.removeItem(DOWNLOAD_DIR_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  function handleSaveCatalogUrl(nextUrl: string) {
    const trimmed = nextUrl.trim();
    setCatalogUrl(trimmed);
    try {
      if (trimmed) {
        localStorage.setItem(CATALOG_URL_STORAGE_KEY, trimmed);
      } else {
        localStorage.removeItem(CATALOG_URL_STORAGE_KEY);
        localStorage.removeItem(CATALOG_CACHE_STORAGE_KEY);
        localStorage.removeItem(CATALOG_LAST_CHECK_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    if (!trimmed) {
      setCatalogItems(BUNDLED_CATALOG);
      setCatalogSource("bundled");
      setCatalogError(null);
      setLastCatalogCheckAt(null);
    }
  }

  function handleToggleIncludePrereleases(nextVal: boolean) {
    setIncludePrereleases(nextVal);
    try {
      localStorage.setItem(
        INCLUDE_PRERELEASES_STORAGE_KEY,
        nextVal ? "true" : "false",
      );
    } catch {
      // Ignore
    }
  }

  async function handleCheckAllUpdates() {
    setCheckingUpdates(true);
    setBannerError(null);
    try {
      const updated = await checkAllUpdates(token || null, includePrereleases);
      setTrackedApps(updated);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingUpdates(false);
    }
  }

  const handleStartDownload = useCallback(
    async (params: {
      repoFullName: string;
      repoName: string;
      tagName: string;
      asset: WindowsAsset;
    }) => {
      // Prevent duplicate concurrent download for the exact same repo + asset_name
      const alreadyActive = Object.values(downloads).find(
        (d) =>
          d.status === "downloading" &&
          d.repo_full_name.toLowerCase() === params.repoFullName.toLowerCase() &&
          d.asset_name.toLowerCase() === params.asset.name.toLowerCase(),
      );
      if (alreadyActive) {
        return;
      }

      const downloadId = `${params.repoFullName}:${params.asset.id}:${Date.now()}`;
      setDownloads((prev) => ({
        ...prev,
        [downloadId]: {
          download_id: downloadId,
          repo_full_name: params.repoFullName,
          asset_id: params.asset.id,
          asset_name: params.asset.name,
          downloaded_bytes: 0,
          total_bytes: params.asset.size > 0 ? params.asset.size : null,
          percent: params.asset.size > 0 ? 0 : null,
          status: "downloading",
          saved_path: null,
          error: null,
        },
      }));

      try {
        const res = await downloadAsset({
          repoFullName: params.repoFullName,
          repoName: params.repoName,
          tagName: params.tagName,
          asset: params.asset,
          markInstalled: true,
          token: token || null,
          downloadId,
          downloadDir: downloadDir || null,
        });

        setDownloads((prev) => ({
          ...prev,
          [downloadId]: {
            download_id: downloadId,
            repo_full_name: params.repoFullName,
            asset_id: params.asset.id,
            asset_name: res.asset_name,
            downloaded_bytes: res.bytes_downloaded,
            total_bytes: res.bytes_downloaded,
            percent: 100,
            status: "completed",
            saved_path: res.file_path,
            error: null,
          },
        }));

        setTrackedApps((prev) =>
          prev.map((a) => {
            if (a.id.toLowerCase() !== params.repoFullName.toLowerCase()) {
              return a;
            }
            const nextStatus = a.latest_version
              ? compareVersions(a.latest_version, params.tagName) > 0
                ? "update_available"
                : "up_to_date"
              : a.update_status;
            return {
              ...a,
              installed_version: params.tagName,
              downloaded_file_path: res.file_path,
              selected_asset_name: res.asset_name,
              update_status: nextStatus,
            };
          }),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.startsWith("ALREADY_DOWNLOADING:")) {
          setDownloads((prev) => {
            const next = { ...prev };
            delete next[downloadId];
            return next;
          });
          return;
        }
        const isCancelled = msg.toLowerCase().includes("cancelled");
        setDownloads((prev) => ({
          ...prev,
          [downloadId]: {
            download_id: downloadId,
            repo_full_name: params.repoFullName,
            asset_id: params.asset.id,
            asset_name: params.asset.name,
            downloaded_bytes: prev[downloadId]?.downloaded_bytes ?? 0,
            total_bytes: prev[downloadId]?.total_bytes ?? null,
            percent: prev[downloadId]?.percent ?? null,
            status: isCancelled ? "cancelled" : "failed",
            saved_path: null,
            error: isCancelled ? null : msg,
          },
        }));
      }
    },
    [downloads, token, downloadDir],
  );

  const handleCancelDownload = useCallback(async (downloadId: string) => {
    try {
      await cancelDownload(downloadId);
    } catch {
      // Ignore if already finished
    }
  }, []);

  const handleClearFinishedDownloads = useCallback(async () => {
    try {
      const remaining = await clearFinishedDownloads();
      const map: Record<string, DownloadState> = {};
      for (const item of remaining) {
        map[item.download_id] = item;
      }
      setDownloads(map);
    } catch {
      setDownloads((prev) => {
        const next: Record<string, DownloadState> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (v.status === "downloading") next[k] = v;
        }
        return next;
      });
    }
  }, []);

  async function handleMarkUpdated(app: TrackedApp) {
    if (!app.latest_version) return;
    try {
      const saved = await addTrackedApp({
        repo: trackedAppToRepoSummary(app),
        installedVersion: app.latest_version,
        selectedAssetName: app.selected_asset_name,
      });
      handleTrackedUpdated(saved);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleUpdateInstalledVersion(
    app: TrackedApp,
    nextVersion: string | null,
  ) {
    try {
      const saved = await addTrackedApp({
        repo: trackedAppToRepoSummary(app),
        installedVersion: nextVersion,
        selectedAssetName: app.selected_asset_name,
      });
      handleTrackedUpdated(saved);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleRemoveApp(appId: string) {
    try {
      const remaining = await removeTrackedApp(appId);
      setTrackedApps(remaining);
      if (remaining.length === 0 && currentEntry.kind === "tracked") {
        setHistory([
          {
            kind: "discover",
            query: "",
            results: [],
            hasSearched: false,
          },
        ]);
        setHistoryIndex(0);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    }
  }

  function handleTrackedUpdated(saved: TrackedApp) {
    setTrackedApps((prev) => {
      const idx = prev.findIndex(
        (a) => a.id.toLowerCase() === saved.id.toLowerCase(),
      );
      if (idx === -1) return [...prev, saved];
      const next = [...prev];
      next[idx] = saved;
      return next;
    });
  }

  const homeTab: NavTab = trackedApps.length === 0 ? "discover" : "tracked";

  const resetToHome = useCallback(
    (targetTab?: NavTab) => {
      const resolved = targetTab ?? homeTab;
      const rootEntry: HistoryEntry =
        resolved === "discover"
          ? {
              kind: "discover",
              query: "",
              results: [],
              hasSearched: false,
            }
          : resolved === "settings"
            ? { kind: "settings" }
            : { kind: "tracked" };
      setHistory([rootEntry]);
      setHistoryIndex(0);
    },
    [homeTab],
  );

  function handleSelectTab(tab: NavTab) {
    if (tab === homeTab) {
      resetToHome(tab);
      return;
    }
    if (tab === "tracked") {
      pushHistory({ kind: "tracked" });
    } else if (tab === "discover") {
      pushHistory({
        kind: "discover",
        query: "",
        results: [],
        hasSearched: false,
      });
    } else {
      pushHistory({ kind: "settings" });
    }
  }

  function handleOpenDetail(
    repo: RepoSummary,
    fromTab: NavTab,
    preferredTag?: string | null,
  ) {
    pushHistory({ kind: "detail", repo, fromTab, preferredTag });
  }

  const selectedTrackedApp =
    currentEntry.kind === "detail"
      ? trackedApps.find(
          (a) =>
            a.id.toLowerCase() === currentEntry.repo.full_name.toLowerCase(),
        )
      : undefined;

  const isSignedIn = Boolean(githubUser || token.trim());
  const allDownloadsList = useMemo(
    () => Object.values(downloads).reverse(),
    [downloads],
  );
  const activeDownloadsList = useMemo(
    () => allDownloadsList.filter((d) => d.status === "downloading"),
    [allDownloadsList],
  );
  const hasFinishedDownloads = useMemo(
    () => allDownloadsList.some((d) => d.status !== "downloading"),
    [allDownloadsList],
  );

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#121212] text-[#F3F3EE]">
      {/* Minimal Editorial Top Bar */}
      <header className="border-b border-[#2A2A2D] bg-[#121212]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-3.5">
          {/* Left: App mark + condensed title + context */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => resetToHome()}
              className="flex items-center gap-2.5 text-left"
            >
              <img
                src={sideloadLogo}
                alt="Sideload Store"
                className="h-8 w-8 shrink-0 rounded-lg border border-[#2A2A2D] object-cover"
              />
              <span className="font-display-condensed text-lg font-extrabold tracking-wide text-[#F3F3EE]">
                SIDELOAD STORE
              </span>
            </button>

            {currentEntry.kind === "detail" && (
              <span className="hidden truncate font-mono text-xs text-[#8E8E93] sm:inline">
                / {currentEntry.repo.full_name}
              </span>
            )}
          </div>

          {/* Right: Active Downloads Popover + GitHub Auth Status Pill + Back/Forward */}
          <div className="flex shrink-0 items-center gap-2.5">
            {allDownloadsList.length > 0 && (
              <div ref={downloadsPopoverRef} className="relative">
                <button
                  type="button"
                  onClick={() => setDownloadsPopoverOpen((v) => !v)}
                  title="View Downloads"
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[11px] font-bold transition ${
                    activeDownloadsList.length > 0
                      ? "bg-[#FF6B57] text-[#121212] hover:bg-[#ff7f6e]"
                      : "border border-[#2A2A2D] bg-[#1B1B1D] text-[#C5D6D0] hover:border-[#F3F3EE]"
                  }`}
                >
                  <Download
                    className={`h-3 w-3 ${
                      activeDownloadsList.length > 0 ? "animate-bounce" : ""
                    }`}
                  />
                  {activeDownloadsList.length > 0 ? (
                    <span>
                      {activeDownloadsList.length} DL
                      {activeDownloadsList[0]?.percent !== null &&
                      activeDownloadsList[0]?.percent !== undefined
                        ? ` • ${activeDownloadsList[0].percent.toFixed(0)}%`
                        : ""}
                    </span>
                  ) : (
                    <span>{allDownloadsList.length}</span>
                  )}
                </button>

                {downloadsPopoverOpen && (
                  <div className="absolute right-0 top-full z-50 mt-2 w-96 rounded-2xl border border-[#2E2E32] bg-[#1B1B1D] p-4 shadow-2xl">
                    <div className="flex items-center justify-between gap-2 border-b border-[#2A2A2D] pb-2.5">
                      <span className="font-display-condensed text-lg font-bold tracking-wide text-[#F3F3EE]">
                        DOWNLOADS
                      </span>
                      <div className="flex items-center gap-2">
                        {hasFinishedDownloads && (
                          <button
                            type="button"
                            onClick={() => void handleClearFinishedDownloads()}
                            className="inline-flex items-center gap-1 rounded-full border border-[#2A2A2D] bg-[#121212] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase text-[#A1A1AA] transition hover:border-[#F3F3EE] hover:text-[#F3F3EE]"
                          >
                            <Trash2 className="h-3 w-3" />
                            Clear Finished
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDownloadsPopoverOpen(false)}
                          className="rounded-full p-1 text-[#8E8E93] hover:bg-[#2A2A2D] hover:text-[#F3F3EE]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 max-h-80 space-y-2.5 overflow-y-auto pr-0.5">
                      {allDownloadsList.map((dl) => (
                        <div
                          key={dl.download_id}
                          className="rounded-xl border border-[#2A2A2D] bg-[#121212] p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="truncate font-mono text-xs font-semibold text-[#F3F3EE]">
                                {dl.asset_name}
                              </div>
                              <div className="truncate font-mono text-[10px] text-[#8E8E93]">
                                {dl.repo_full_name}
                              </div>
                            </div>

                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                dl.status === "downloading"
                                  ? "bg-[#FF6B57] text-[#121212]"
                                  : dl.status === "completed"
                                    ? "bg-[#C5D6D0] text-[#121212]"
                                    : "border border-[#2E2E32] bg-[#1B1B1D] text-[#A1A1AA]"
                              }`}
                            >
                              {dl.status}
                            </span>
                          </div>

                          {dl.status === "downloading" && (
                            <div className="mt-2.5 space-y-1.5">
                              <div className="flex items-center justify-between font-mono text-[11px] text-[#C5D6D0]">
                                <span>
                                  {formatBytes(dl.downloaded_bytes)}
                                  {dl.total_bytes
                                    ? ` / ${formatBytes(dl.total_bytes)}`
                                    : ""}
                                  {dl.percent !== null
                                    ? ` (${dl.percent.toFixed(0)}%)`
                                    : ""}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCancelDownload(dl.download_id)
                                  }
                                  className="rounded-full bg-[#FF6B57] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#121212] transition hover:bg-[#ff7f6e]"
                                >
                                  Cancel
                                </button>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#2A2A2D]">
                                {dl.percent !== null ? (
                                  <div
                                    className="h-full rounded-full bg-[#FF6B57] transition-[width] duration-150"
                                    style={{
                                      width: `${Math.min(100, Math.max(0, dl.percent))}%`,
                                    }}
                                  />
                                ) : (
                                  <div className="h-full w-1/3 animate-pulse rounded-full bg-[#FF6B57]" />
                                )}
                              </div>
                            </div>
                          )}

                          {dl.status === "completed" && dl.saved_path && (
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="truncate font-mono text-[10px] text-[#8E8E93]">
                                {formatBytes(dl.downloaded_bytes)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void revealInExplorer(dl.saved_path!)
                                }
                                className="inline-flex items-center gap-1 rounded-full bg-[#F3F3EE] px-2.5 py-1 text-[10px] font-bold uppercase text-[#121212] transition hover:bg-white"
                              >
                                <FolderOpen className="h-3 w-3" />
                                Open Folder
                              </button>
                            </div>
                          )}

                          {dl.status === "failed" && dl.error && (
                            <p className="mt-1.5 text-[11px] text-[#FF6B57]">
                              {dl.error}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => handleSelectTab("settings")}
              title="Account & Settings"
              className="inline-flex items-center gap-2 rounded-full border border-[#2A2A2D] bg-[#1B1B1D] px-3 py-1.5 text-xs font-medium transition hover:border-[#3E3E44]"
            >
              {githubUser ? (
                <>
                  <img
                    src={githubUser.avatar_url}
                    alt={githubUser.login}
                    className="h-4 w-4 rounded-full object-cover"
                  />
                  <span className="font-mono text-[11px] text-[#C5D6D0]">
                    @{githubUser.login}
                  </span>
                </>
              ) : isSignedIn ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-[#C5D6D0]" />
                  <span className="font-mono text-[11px] text-[#C5D6D0]">
                    PAT ACTIVE
                  </span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-[#FF6B57]" />
                  <span className="font-mono text-[11px] text-[#A1A1AA]">
                    60 REQ/HR
                  </span>
                </>
              )}
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!canGoBack}
                onClick={goBack}
                title="Back (Mouse Back)"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#2A2A2D] bg-[#1B1B1D] text-[#F3F3EE] transition hover:border-[#3E3E44] hover:bg-[#242428] disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={!canGoForward}
                onClick={goForward}
                title="Forward (Mouse Forward)"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#2A2A2D] bg-[#1B1B1D] text-[#F3F3EE] transition hover:border-[#3E3E44] hover:bg-[#242428] disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Centered Editorial Content */}
      <main className="flex-1 overflow-y-auto px-6 pb-28 pt-7">
        <div className="mx-auto max-w-5xl">
          {bannerError && (
            <div className="mb-6 rounded-2xl border border-[#FF6B57] bg-[#1B1B1D] px-4 py-3 text-sm text-[#FF6B57]">
              {bannerError}
            </div>
          )}

          {currentEntry.kind === "detail" ? (
            <AppDetailView
              repo={currentEntry.repo}
              token={token || null}
              downloadDir={downloadDir || null}
              preferredTag={currentEntry.preferredTag}
              includePrereleases={includePrereleases}
              trackedApp={selectedTrackedApp}
              downloads={downloads}
              onStartDownload={handleStartDownload}
              onCancelDownload={handleCancelDownload}
              onBack={goBack}
              onTrackedUpdated={handleTrackedUpdated}
              onUntrackApp={handleRemoveApp}
            />
          ) : currentEntry.kind === "tracked" ? (
            <TrackedAppsView
              apps={trackedApps}
              loading={loadingTracked}
              checkingUpdates={checkingUpdates}
              includePrereleases={includePrereleases}
              onToggleIncludePrereleases={handleToggleIncludePrereleases}
              onCheckAllUpdates={() => void handleCheckAllUpdates()}
              onOpenDetail={(repo, preferredTag) =>
                handleOpenDetail(repo, "tracked", preferredTag)
              }
              onMarkUpdated={(app) => void handleMarkUpdated(app)}
              onUpdateInstalledVersion={handleUpdateInstalledVersion}
              onRemoveApp={(id) => void handleRemoveApp(id)}
              onGoDiscover={() => handleSelectTab("discover")}
            />
          ) : currentEntry.kind === "discover" ? (
            <DiscoverView
              token={token || null}
              trackedApps={trackedApps}
              catalogItems={catalogItems}
              newCatalogRepos={newCatalogRepos}
              onDismissNewRepos={handleDismissNewCatalogRepos}
              hasRemoteCatalog={Boolean(catalogUrl.trim())}
              catalogLoading={catalogLoading}
              onCheckCatalogUpdates={() => void loadCatalogFromUrl(catalogUrl)}
              initialQuery={currentEntry.query}
              initialResults={currentEntry.results}
              initialHasSearched={currentEntry.hasSearched}
              onCommitSearch={(query, results) =>
                pushHistory({
                  kind: "discover",
                  query,
                  results,
                  hasSearched: true,
                })
              }
              onClearSearch={() =>
                pushHistory({
                  kind: "discover",
                  query: "",
                  results: [],
                  hasSearched: false,
                })
              }
              onSelectRepo={(repo) => handleOpenDetail(repo, "discover")}
            />
          ) : (
            <SettingsView
              token={token}
              onSaveToken={handleSaveToken}
              githubUser={githubUser}
              downloadDir={downloadDir}
              onSaveDownloadDir={handleSaveDownloadDir}
              catalogUrl={catalogUrl}
              catalogSource={catalogSource}
              catalogCount={catalogItems.length}
              catalogLoading={catalogLoading}
              catalogError={catalogError}
              lastCatalogCheckAt={lastCatalogCheckAt}
              onSaveCatalogUrl={handleSaveCatalogUrl}
              onRefreshCatalog={(url) => void loadCatalogFromUrl(url)}
              onResetCatalog={() => handleSaveCatalogUrl("")}
            />
          )}
        </div>
      </main>

      {/* Floating Bottom Pill Dock */}
      <BottomDock
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        updatesAvailableCount={updatesAvailableCount}
      />
    </div>
  );
}

export default App;
