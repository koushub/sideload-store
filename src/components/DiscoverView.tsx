import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Package,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { openExternalUrl, searchOrResolveRepos } from "../api";
import type { CatalogItem, RepoSummary, TrackedApp } from "../types";
import { formatStars, isWindowsOrPluginAsset } from "../utils/format";

interface DiscoverViewProps {
  token: string | null;
  trackedApps: TrackedApp[];
  catalogItems: CatalogItem[];
  newCatalogRepos: string[];
  onDismissNewRepos: () => void;
  hasRemoteCatalog: boolean;
  catalogLoading: boolean;
  onCheckCatalogUpdates: () => void;
  initialQuery: string;
  initialResults: RepoSummary[];
  initialHasSearched: boolean;
  onCommitSearch: (query: string, results: RepoSummary[]) => void;
  onClearSearch: () => void;
  onSelectRepo: (repo: RepoSummary) => void;
}

export function DiscoverView({
  token,
  trackedApps,
  catalogItems,
  newCatalogRepos,
  onDismissNewRepos,
  hasRemoteCatalog,
  catalogLoading,
  onCheckCatalogUpdates,
  initialQuery,
  initialResults,
  initialHasSearched,
  onCommitSearch,
  onClearSearch,
  onSelectRepo,
}: DiscoverViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<RepoSummary[]>(initialResults);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(initialHasSearched);

  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [openingCatalogId, setOpeningCatalogId] = useState<string | null>(null);

  // Sync local state when navigating through history (Back/Forward)
  useEffect(() => {
    setQuery(initialQuery);
    setResults(initialResults);
    setHasSearched(initialHasSearched);
    setError(null);
  }, [initialQuery, initialResults, initialHasSearched]);

  const trackedIds = useMemo(
    () => new Set(trackedApps.map((a) => a.id.toLowerCase())),
    [trackedApps],
  );

  const newRepoSet = useMemo(
    () => new Set(newCatalogRepos.map((r) => r.toLowerCase())),
    [newCatalogRepos],
  );

  const newItems = useMemo(
    () => catalogItems.filter((item) => newRepoSet.has(item.repo.toLowerCase())),
    [catalogItems, newRepoSet],
  );

  const categories = useMemo(() => {
    const unique = Array.from(new Set(catalogItems.map((i) => i.category)));
    const base = ["All"];
    if (newItems.length > 0) base.push("New");
    if (catalogItems.some((i) => i.featured)) base.push("Featured");
    return [...base, ...unique];
  }, [catalogItems, newItems.length]);

  const featuredItems = useMemo(
    () => catalogItems.filter((item) => item.featured),
    [catalogItems],
  );

  const filteredCatalog = useMemo(() => {
    if (selectedCategory === "All") return catalogItems;
    if (selectedCategory === "New") return newItems;
    if (selectedCategory === "Featured") return featuredItems;
    return catalogItems.filter((item) => item.category === selectedCategory);
  }, [catalogItems, featuredItems, newItems, selectedCategory]);

  // Reset "New" filter back to "All" if user dismisses new items
  useEffect(() => {
    if (selectedCategory === "New" && newItems.length === 0) {
      setSelectedCategory("All");
    }
  }, [selectedCategory, newItems.length]);

  async function runSearch(searchTerm: string) {
    const trimmed = searchTerm.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setHasSearched(true);
    try {
      const data = await searchOrResolveRepos(trimmed, token);
      setResults(data);
      onCommitSearch(trimmed, data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setResults([]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void runSearch(query);
  }

  function handleClearToCatalog() {
    setQuery("");
    setResults([]);
    setError(null);
    setHasSearched(false);
    onClearSearch();
  }

  async function handleOpenCatalogItem(item: CatalogItem) {
    if (openingCatalogId) return;
    setOpeningCatalogId(item.id);
    setError(null);
    try {
      const resolved = await searchOrResolveRepos(item.repo, token);
      if (resolved.length > 0) {
        onSelectRepo(resolved[0]);
      } else {
        setError(`Repository ${item.repo} could not be resolved on GitHub.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOpeningCatalogId(null);
    }
  }

  function renderCatalogCard(item: CatalogItem, isHeroFeatured = false) {
    const owner = item.repo.split("/")[0] ?? "";
    const isTracked = trackedIds.has(item.repo.toLowerCase());
    const isNew = newRepoSet.has(item.repo.toLowerCase());
    const isOpening = openingCatalogId === item.id;

    return (
      <div
        key={`${isHeroFeatured ? "feat-" : ""}${item.id}`}
        onClick={() => void handleOpenCatalogItem(item)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            void handleOpenCatalogItem(item);
          }
        }}
        className={`group flex min-w-0 cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border p-5 transition ${
          isNew
            ? "border-[#7B7EF8] bg-[#1B1B1D] hover:border-[#FF6B57]"
            : isHeroFeatured
              ? "border-[#FF6B57]/40 bg-[#1B1B1D] hover:border-[#FF6B57]"
              : "border-[#2A2A2D] bg-[#1B1B1D] hover:border-[#F3F3EE]/50"
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <img
                src={`https://github.com/${owner}.png?size=96`}
                alt={owner}
                loading="lazy"
                className="h-8 w-8 shrink-0 rounded-lg border border-[#2A2A2D] bg-[#121212] object-cover"
              />
              <span className="truncate font-mono text-xs text-[#8E8E93]">
                {item.repo}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {isNew && (
                <span className="rounded-full bg-[#7B7EF8] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#121212]">
                  New
                </span>
              )}
              {item.featured && (
                <span className="rounded-full bg-[#FF6B57] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#121212]">
                  Featured
                </span>
              )}
              {isTracked && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#C5D6D0] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#121212]">
                  <CheckCircle2 className="h-3 w-3" />
                  Tracked
                </span>
              )}
            </div>
          </div>

          <h3 className="font-display-condensed mt-3 text-2xl font-bold tracking-tight text-[#F3F3EE] group-hover:text-[#FF6B57]">
            {item.name}
          </h3>
          <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[#A1A1AA]">
            {item.tagline}
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between gap-2">
          <span className="rounded-md border border-[#2E2E32] bg-[#121212] px-2.5 py-1 font-mono text-[11px] font-medium text-[#C5D6D0]">
            {item.category}
          </span>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F3EE] px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-[#121212] transition group-hover:bg-white">
            {isOpening ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Opening
              </>
            ) : (
              "Open"
            )}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Editorial Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[#8E8E93]">
            GitHub Release Index
          </p>
          <h1 className="font-display-condensed mt-1 text-4xl font-extrabold tracking-tight text-[#F3F3EE] sm:text-5xl">
            DISCOVER WINDOWS APPS
          </h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Browse the curated store catalog or paste any GitHub URL,{" "}
            <code className="rounded bg-[#1B1B1D] px-1.5 py-0.5 font-mono text-xs text-[#C5D6D0]">
              owner/repo
            </code>
            , or keyword.
          </p>
        </div>

        {hasSearched && (
          <button
            type="button"
            onClick={handleClearToCatalog}
            className="inline-flex items-center gap-1.5 self-start rounded-full border border-[#2A2A2D] bg-[#1B1B1D] px-4 py-2 text-xs font-semibold text-[#F3F3EE] transition hover:border-[#F3F3EE]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Catalog
          </button>
        )}
      </div>

      {/* High-contrast Search Bar */}
      <form onSubmit={handleSubmit} className="flex gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="https://github.com/localsend/localsend  or  localsend/localsend  or  file sharing"
            className="w-full rounded-2xl border border-[#323236] bg-[#1B1B1D] py-3.5 pl-11 pr-10 text-sm text-[#F3F3EE] placeholder-[#71717A] outline-none transition focus:border-[#F3F3EE]"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={handleClearToCatalog}
              title="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#8E8E93] transition hover:bg-[#2A2A2D] hover:text-[#F3F3EE]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="inline-flex items-center gap-2 rounded-2xl bg-[#FF6B57] px-6 py-3.5 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-[#ff7f6e] disabled:opacity-45"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Searching
            </>
          ) : (
            "Search"
          )}
        </button>
      </form>

      {/* Error */}
      {error && (
        <div className="rounded-2xl border border-[#FF6B57] bg-[#1B1B1D] px-4 py-3 text-sm text-[#FF6B57]">
          {error}
        </div>
      )}

      {/* Orion-Style Catalog Feed (when no active search is running) */}
      {!hasSearched && (
        <div className="space-y-6">
          {/* Flashy New Repos Added Banner */}
          {newItems.length > 0 && (
            <div className="rounded-2xl border border-[#FF6B57] bg-[#7B7EF8] p-5 text-[#121212]">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#FF6B57] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-[#121212]">
                      +{newItems.length} NEW
                    </span>
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#121212]/80">
                      Catalog Updated
                    </span>
                  </div>
                  <h2 className="font-display-condensed mt-1.5 text-3xl font-extrabold leading-none tracking-tight text-[#121212]">
                    NEW REPOS ADDED TO CATALOG
                  </h2>
                  <p className="mt-1.5 truncate font-mono text-xs font-medium text-[#121212]/85">
                    {newItems
                      .slice(0, 4)
                      .map((i) => i.name)
                      .join(" • ")}
                    {newItems.length > 4
                      ? ` • +${newItems.length - 4} more`
                      : ""}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory("New")}
                    className="rounded-full bg-[#121212] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#F3F3EE] transition hover:bg-[#242428]"
                  >
                    View New Apps
                  </button>
                  <button
                    type="button"
                    onClick={onDismissNewRepos}
                    className="inline-flex items-center gap-1 rounded-full border border-[#121212]/30 bg-[#F3F3EE] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-white"
                  >
                    <X className="h-3.5 w-3.5" />
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Dynamic Category Filter Pills + Optional Check Catalog Updates */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`rounded-full px-4 py-1.5 font-mono text-xs font-semibold transition ${
                      active
                        ? cat === "Featured"
                          ? "bg-[#FF6B57] text-[#121212]"
                          : cat === "New"
                            ? "bg-[#7B7EF8] text-[#121212]"
                            : "bg-[#F3F3EE] text-[#121212]"
                        : "border border-[#2A2A2D] bg-[#1B1B1D] text-[#A1A1AA] hover:border-[#3E3E44] hover:text-[#F3F3EE]"
                    }`}
                  >
                    {cat === "New" ? `New (${newItems.length})` : cat}
                  </button>
                );
              })}
            </div>

            {hasRemoteCatalog && (
              <button
                type="button"
                disabled={catalogLoading}
                onClick={onCheckCatalogUpdates}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#2A2A2D] bg-[#1B1B1D] px-3.5 py-1.5 font-mono text-[11px] font-semibold text-[#C5D6D0] transition hover:border-[#F3F3EE] disabled:opacity-50"
              >
                {catalogLoading ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Checking...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3 w-3" />
                    Check Catalog
                  </>
                )}
              </button>
            )}
          </div>

          {/* Featured Section */}
          {selectedCategory === "All" && featuredItems.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest text-[#FF6B57]">
                <Sparkles className="h-3.5 w-3.5" />
                Featured Picks
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {featuredItems.map((item) => renderCatalogCard(item, true))}
              </div>
            </section>
          )}

          {/* Catalog Grid */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold uppercase tracking-widest text-[#8E8E93]">
                {selectedCategory === "All"
                  ? `All Apps (${filteredCatalog.length})`
                  : `${selectedCategory} (${filteredCatalog.length})`}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredCatalog.map((item) => renderCatalogCard(item, false))}
            </div>
          </section>
        </div>
      )}

      {/* Loading skeleton for live GitHub search */}
      {loading && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-48 animate-pulse rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-5"
            />
          ))}
        </div>
      )}

      {/* Empty state for live search */}
      {!loading && hasSearched && !error && results.length === 0 && (
        <div className="rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-10 text-center">
          <Package className="mx-auto h-10 w-10 text-[#71717A]" />
          <p className="font-display-condensed mt-3 text-2xl font-bold text-[#F3F3EE]">
            NO REPOSITORIES FOUND
          </p>
          <p className="mt-1 text-xs text-[#A1A1AA]">
            Try a different keyword or paste the exact GitHub repository URL.
          </p>
        </div>
      )}

      {/* Live Search Results Bento Grid */}
      {!loading && hasSearched && results.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {results.map((repo) => {
            const isTracked = trackedIds.has(repo.full_name.toLowerCase());
            const winCount =
              repo.latest_release?.windows_assets.filter(isWindowsOrPluginAsset)
                .length ?? 0;
            const totalAssets = repo.latest_release?.windows_assets.length ?? 0;

            return (
              <div
                key={repo.full_name}
                onClick={() => onSelectRepo(repo)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectRepo(repo);
                  }
                }}
                className="group flex min-w-0 cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-5 transition hover:border-[#F3F3EE]/50"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {repo.avatar_url ? (
                        <img
                          src={repo.avatar_url}
                          alt={repo.owner}
                          className="h-7 w-7 rounded-lg border border-[#2A2A2D] object-cover"
                        />
                      ) : (
                        <div className="font-display-condensed flex h-7 w-7 items-center justify-center rounded-lg bg-[#2A2A2D] text-sm font-bold text-[#F3F3EE]">
                          {repo.owner[0]?.toUpperCase()}
                        </div>
                      )}
                      <span className="truncate font-mono text-xs text-[#8E8E93]">
                        {repo.owner}/{repo.repo}
                      </span>
                    </div>

                    {isTracked && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#C5D6D0] px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#121212]">
                        <CheckCircle2 className="h-3 w-3" />
                        Tracked
                      </span>
                    )}
                  </div>

                  <h3 className="font-display-condensed mt-3 text-2xl font-bold tracking-tight text-[#F3F3EE] group-hover:text-[#FF6B57]">
                    {repo.repo}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[#A1A1AA]">
                    {repo.description || "No repository description provided."}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#2E2E32] bg-[#121212] px-2 py-0.5 text-[#F3F3EE]">
                      <Star className="h-3 w-3 fill-[#FF6B57] text-[#FF6B57]" />
                      {formatStars(repo.stars)}
                    </span>

                    {repo.latest_release && (
                      <span className="rounded-md bg-[#7B7EF8] px-2 py-0.5 text-[11px] font-semibold text-[#121212]">
                        {repo.latest_release.tag_name}
                      </span>
                    )}

                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        winCount > 0
                          ? "bg-[#C5D6D0] text-[#121212]"
                          : "border border-[#2E2E32] bg-[#121212] text-[#71717A]"
                      }`}
                    >
                      {winCount > 0
                        ? `${winCount} WIN/PLUGIN${winCount === 1 ? "" : "S"}`
                        : totalAssets > 0
                          ? `${totalAssets} ASSET${totalAssets === 1 ? "" : "S"}`
                          : "NO ASSETS"}
                    </span>
                  </div>
                </div>

                <div className="mt-5 flex items-center gap-2">
                  <span className="flex-1 rounded-full bg-[#F3F3EE] py-2 text-center text-xs font-bold uppercase tracking-wider text-[#121212] transition group-hover:bg-white">
                    Open
                  </span>
                  <button
                    type="button"
                    title="Open on GitHub"
                    onClick={(e) => {
                      e.stopPropagation();
                      void openExternalUrl(repo.html_url);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[#2A2A2D] bg-[#121212] text-[#A1A1AA] transition hover:border-[#F3F3EE] hover:text-[#F3F3EE]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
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
