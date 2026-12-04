import { useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpCircle,
  CheckCircle2,
  Compass,
  Download,
  Loader2,
  Package,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { RepoSummary, TrackedApp, UpdateStatus } from "../types";
import { formatDate, trackedAppToRepoSummary } from "../utils/format";

type FilterKind = "all" | "updates_available" | "up_to_date";

interface TrackedAppsViewProps {
  apps: TrackedApp[];
  loading: boolean;
  checkingUpdates: boolean;
  includePrereleases: boolean;
  onToggleIncludePrereleases: (next: boolean) => void;
  onCheckAllUpdates: () => void;
  onOpenDetail: (repo: RepoSummary, preferredTag?: string | null) => void;
  onMarkUpdated: (app: TrackedApp) => void;
  onUpdateInstalledVersion: (app: TrackedApp, nextVersion: string | null) => Promise<void>;
  onRemoveApp: (appId: string) => void;
  onGoDiscover: () => void;
}

function statusPill(status: UpdateStatus) {
  switch (status) {
    case "update_available":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#FF6B57] px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#121212]">
          <ArrowUpCircle className="h-3 w-3" />
          Update Ready
        </span>
      );
    case "up_to_date":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#C5D6D0] px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#121212]">
          <CheckCircle2 className="h-3 w-3" />
          Up to Date
        </span>
      );
    case "not_installed":
      return (
        <span className="inline-flex items-center rounded-full border border-[#2E2E32] bg-[#242428] px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase text-[#A1A1AA]">
          Not Installed
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center rounded-full bg-[#7B7EF8] px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#121212]">
          Unknown
        </span>
      );
  }
}

export function TrackedAppsView({
  apps,
  loading,
  checkingUpdates,
  includePrereleases,
  onToggleIncludePrereleases,
  onCheckAllUpdates,
  onOpenDetail,
  onMarkUpdated,
  onUpdateInstalledVersion,
  onRemoveApp,
  onGoDiscover,
}: TrackedAppsViewProps) {
  const [filter, setFilter] = useState<FilterKind>("all");
  const [search, setSearch] = useState("");
  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [draftVersion, setDraftVersion] = useState("");
  const [savingVersion, setSavingVersion] = useState(false);

  const counts = useMemo(() => {
    let updates = 0;
    let upToDate = 0;
    for (const app of apps) {
      if (app.update_status === "update_available") updates++;
      else if (app.update_status === "up_to_date") upToDate++;
    }
    return { all: apps.length, updates, upToDate };
  }, [apps]);

  const filteredApps = useMemo(() => {
    const term = search.trim().toLowerCase();
    return apps.filter((app) => {
      if (
        filter === "updates_available" &&
        app.update_status !== "update_available"
      ) {
        return false;
      }
      if (filter === "up_to_date" && app.update_status !== "up_to_date") {
        return false;
      }
      if (!term) return true;
      return (
        app.repo.toLowerCase().includes(term) ||
        app.owner.toLowerCase().includes(term) ||
        (app.description ?? "").toLowerCase().includes(term)
      );
    });
  }, [apps, filter, search]);

  return (
    <div className="space-y-6">
      {/* Top Bento Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[#8E8E93]">
            Library &amp; Updates
          </p>
          <h1 className="font-display-condensed mt-1 text-4xl font-extrabold tracking-tight text-[#F3F3EE] sm:text-5xl">
            TRACKED APPS
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onToggleIncludePrereleases(!includePrereleases)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider transition ${
              includePrereleases
                ? "border-[#7B7EF8] bg-[#7B7EF8] text-[#121212]"
                : "border-[#2A2A2D] bg-[#1B1B1D] text-[#A1A1AA] hover:border-[#3E3E44] hover:text-[#F3F3EE]"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                includePrereleases ? "bg-[#121212]" : "bg-[#71717A]"
              }`}
            />
            Pre-releases: {includePrereleases ? "ON" : "OFF"}
          </button>

          <button
            type="button"
            disabled={checkingUpdates || apps.length === 0}
            onClick={onCheckAllUpdates}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#F3F3EE] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-white disabled:opacity-45"
          >
            {checkingUpdates ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Checking...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" />
                Check Updates
              </>
            )}
          </button>
        </div>
      </div>

      {/* Bento Stat Tiles */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#8E8E93]">
            Total Tracked
          </div>
          <div className="font-display-condensed mt-1 text-4xl font-extrabold text-[#F3F3EE]">
            {counts.all}
          </div>
        </div>

        <div className="rounded-2xl bg-[#FF6B57] p-4 text-[#121212]">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#121212]/80">
            Updates Ready
          </div>
          <div className="font-display-condensed mt-1 text-4xl font-extrabold">
            {counts.updates}
          </div>
        </div>

        <div className="rounded-2xl bg-[#C5D6D0] p-4 text-[#121212]">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#121212]/80">
            Up to Date
          </div>
          <div className="font-display-condensed mt-1 text-4xl font-extrabold">
            {counts.upToDate}
          </div>
        </div>
      </div>

      {/* Filter Pills & Search */}
      {apps.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "all", label: `ALL (${counts.all})` },
                { id: "updates_available", label: `UPDATES READY (${counts.updates})` },
                { id: "up_to_date", label: `UP TO DATE (${counts.upToDate})` },
              ] as const
            ).map((pill) => {
              const active = filter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilter(pill.id)}
                  className={`rounded-full px-4 py-1.5 font-mono text-xs font-semibold transition ${
                    active
                      ? "bg-[#F3F3EE] text-[#121212]"
                      : "border border-[#2A2A2D] bg-[#1B1B1D] text-[#A1A1AA] hover:border-[#3E3E44] hover:text-[#F3F3EE]"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter tracked apps..."
              className="w-full rounded-xl border border-[#2A2A2D] bg-[#1B1B1D] py-2 pl-9 pr-3 text-xs text-[#F3F3EE] placeholder-[#71717A] outline-none focus:border-[#F3F3EE]"
            />
          </div>
        </div>
      )}

      {/* App List / Empty States */}
      {loading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-6 text-sm text-[#A1A1AA]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading tracked apps...
        </div>
      ) : apps.length === 0 ? (
        <div className="rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-12 text-center">
          <Package className="mx-auto h-11 w-11 text-[#71717A]" />
          <h2 className="font-display-condensed mt-4 text-3xl font-bold text-[#F3F3EE]">
            NO TRACKED APPS YET
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#A1A1AA]">
            Search GitHub or paste a repository URL to track and download Windows releases.
          </p>
          <button
            type="button"
            onClick={onGoDiscover}
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#FF6B57] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-[#ff7f6e]"
          >
            <Compass className="h-4 w-4" />
            Discover Apps
          </button>
        </div>
      ) : filteredApps.length === 0 ? (
        <div className="rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-8 text-center text-sm text-[#A1A1AA]">
          No tracked apps match the current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredApps.map((app) => {
            const hasUpdate = app.update_status === "update_available";
            const isEditing = editingAppId === app.id;
            return (
              <div
                key={app.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenDetail(trackedAppToRepoSummary(app))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenDetail(trackedAppToRepoSummary(app));
                  }
                }}
                className="group flex min-w-0 cursor-pointer flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-5 transition hover:border-[#F3F3EE]/50 md:flex-row md:items-center"
              >
                <div className="flex min-w-0 items-start gap-4">
                  {app.avatar_url ? (
                    <img
                      src={app.avatar_url}
                      alt={app.owner}
                      className="h-12 w-12 shrink-0 rounded-xl border border-[#2A2A2D] object-cover"
                    />
                  ) : (
                    <div className="font-display-condensed flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#2A2A2D] text-xl font-bold text-[#F3F3EE]">
                      {app.repo[0]?.toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-display-condensed text-2xl font-bold leading-none text-[#F3F3EE]">
                        {app.repo}
                      </h3>
                      <span className="truncate font-mono text-xs text-[#8E8E93]">
                        {app.owner}/{app.repo}
                      </span>
                      {statusPill(app.update_status)}
                    </div>

                    {app.description && (
                      <p className="mt-1.5 line-clamp-1 text-xs text-[#A1A1AA]">
                        {app.description}
                      </p>
                    )}

                    {/* Version transition & inline editor */}
                    <div
                      className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-xs"
                      onClick={(e) => {
                        if (isEditing) e.stopPropagation();
                      }}
                    >
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setSavingVersion(true);
                            void onUpdateInstalledVersion(
                              app,
                              draftVersion.trim() || null,
                            ).finally(() => {
                              setSavingVersion(false);
                              setEditingAppId(null);
                            });
                          }}
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={draftVersion}
                            onChange={(e) => setDraftVersion(e.target.value)}
                            placeholder="v1.0.0"
                            className="w-28 rounded-md border border-[#F3F3EE] bg-[#121212] px-2 py-0.5 font-mono text-xs text-[#F3F3EE] outline-none"
                          />
                          <button
                            type="submit"
                            disabled={savingVersion}
                            className="rounded-full bg-[#C5D6D0] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#121212] hover:bg-white disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingAppId(null);
                            }}
                            className="inline-flex items-center rounded-full border border-[#2A2A2D] bg-[#121212] p-0.5 text-[#8E8E93] hover:text-[#F3F3EE]"
                            title="Cancel"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          title="Click to edit installed version"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingAppId(app.id);
                            setDraftVersion(app.installed_version ?? "");
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-[#2E2E32] bg-[#121212] px-2 py-0.5 text-[#D4D4D8] transition hover:border-[#F3F3EE]"
                        >
                          <span>{app.installed_version ?? "uninstalled"}</span>
                          <Pencil className="h-2.5 w-2.5 text-[#8E8E93]" />
                        </button>
                      )}

                      <ArrowRight className="h-3.5 w-3.5 text-[#71717A]" />
                      <span
                        className={`rounded-md px-2 py-0.5 font-semibold ${
                          hasUpdate
                            ? "bg-[#FF6B57]/20 text-[#FF6B57]"
                            : "border border-[#2E2E32] bg-[#121212] text-[#C5D6D0]"
                        }`}
                      >
                        {app.latest_version ?? "—"}
                      </span>
                      {app.last_checked && (
                        <span className="ml-1 text-[11px] text-[#71717A]">
                          Checked {formatDate(app.last_checked)}
                        </span>
                      )}
                    </div>

                    {app.downloaded_file_path && (
                      <p className="mt-1.5 truncate font-mono text-[11px] text-[#71717A]">
                        {app.downloaded_file_path}
                      </p>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDetail(
                        trackedAppToRepoSummary(app),
                        hasUpdate ? app.latest_version : null,
                      );
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                      hasUpdate
                        ? "bg-[#FF6B57] text-[#121212] hover:bg-[#ff7f6e]"
                        : "bg-[#F3F3EE] text-[#121212] hover:bg-white"
                    }`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    {hasUpdate
                      ? `Update ${app.latest_version ?? ""}`.trim()
                      : "Open"}
                  </button>

                  {hasUpdate && app.latest_version && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onMarkUpdated(app);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#C5D6D0]/40 bg-[#C5D6D0]/15 px-3.5 py-2 text-xs font-semibold text-[#C5D6D0] transition hover:bg-[#C5D6D0] hover:text-[#121212]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Updated
                    </button>
                  )}

                  <button
                    type="button"
                    title="Delete from tracked apps"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveApp(app.id);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#2A2A2D] bg-[#121212] px-3.5 py-2 text-xs font-semibold text-[#A1A1AA] transition hover:border-[#FF6B57] hover:bg-[#FF6B57]/15 hover:text-[#FF6B57]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
