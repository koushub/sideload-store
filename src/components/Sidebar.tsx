import { Compass, PackageCheck, Settings, ShieldCheck } from "lucide-react";
import type { GitHubUser, NavTab } from "../types";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  updatesAvailableCount: number;
  trackedCount: number;
  hasPat: boolean;
  githubUser: GitHubUser | null;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  updatesAvailableCount,
  trackedCount,
  hasPat,
  githubUser,
}: SidebarProps) {
  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof PackageCheck;
    badge?: number;
    badgeAccent?: boolean;
  }> = [
    {
      id: "tracked",
      label: "Tracked Apps",
      icon: PackageCheck,
      badge:
        updatesAvailableCount > 0
          ? updatesAvailableCount
          : trackedCount > 0
            ? trackedCount
            : undefined,
      badgeAccent: updatesAvailableCount > 0,
    },
    {
      id: "discover",
      label: "Discover / Add",
      icon: Compass,
    },
    {
      id: "settings",
      label: "Settings",
      icon: Settings,
    },
  ];

  const isSignedIn = Boolean(githubUser || hasPat);

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-white/8 bg-[#10151c] px-3 py-5">
      {/* Brand header */}
      <div className="mb-6 flex items-center gap-3 px-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-400/15 text-sky-300 ring-1 ring-sky-400/25">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-100">
            Sideload Store
          </h1>
          <p className="truncate text-xs text-zinc-400">Windows GitHub Store</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-sky-400/15 text-sky-200 ring-1 ring-sky-400/25"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 ${
                    isActive
                      ? "text-sky-300"
                      : "text-zinc-400 group-hover:text-zinc-200"
                  }`}
                />
                {item.label}
              </span>
              {item.badge !== undefined && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    item.badgeAccent
                      ? "bg-sky-400 text-slate-950"
                      : "bg-white/10 text-zinc-300"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer status */}
      <div className="mt-4 rounded-xl border border-white/8 bg-[#151b24] p-3 text-xs">
        {githubUser ? (
          <div className="flex items-center gap-2.5">
            <img
              src={githubUser.avatar_url}
              alt={githubUser.login}
              className="h-7 w-7 shrink-0 rounded-full border border-white/10 object-cover"
            />
            <div className="min-w-0">
              <div className="truncate font-medium text-emerald-300">
                Signed in as @{githubUser.login}
              </div>
              <div className="text-[11px] text-zinc-500">5,000 req/hr</div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between text-zinc-400">
              <span>GitHub API</span>
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  isSignedIn ? "text-emerald-300" : "text-zinc-300"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isSignedIn ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                />
                {isSignedIn ? "Token Active" : "Unauthenticated"}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              {isSignedIn
                ? "5,000 req/hr limit"
                : "60 req/hr — sign in via Settings"}
            </p>
          </>
        )}
      </div>
    </aside>
  );
}
