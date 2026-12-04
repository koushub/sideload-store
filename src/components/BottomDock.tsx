import { Compass, PackageCheck, Settings } from "lucide-react";
import type { NavTab } from "../types";

interface BottomDockProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  updatesAvailableCount: number;
}

export function BottomDock({
  activeTab,
  onSelectTab,
  updatesAvailableCount,
}: BottomDockProps) {
  const items: Array<{
    id: NavTab;
    label: string;
    icon: typeof PackageCheck;
    badge?: number;
  }> = [
    {
      id: "tracked",
      label: "TRACKED",
      icon: PackageCheck,
      badge: updatesAvailableCount > 0 ? updatesAvailableCount : undefined,
    },
    {
      id: "discover",
      label: "DISCOVER",
      icon: Compass,
    },
    {
      id: "settings",
      label: "SETTINGS",
      icon: Settings,
    },
  ];

  return (
    <nav
      aria-label="Primary Navigation"
      className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full border border-[#2E2E32] bg-[#1B1B1D] p-1.5 shadow-2xl"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold tracking-wide transition-colors ${
              isActive
                ? "bg-[#F3F3EE] text-[#121212]"
                : "text-[#A1A1AA] hover:bg-[#252529] hover:text-[#F3F3EE]"
            }`}
          >
            <Icon className="h-4 w-4" />
            <span className="font-display-condensed text-sm tracking-wider">
              {item.label}
            </span>
            {item.badge !== undefined && (
              <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-[#FF6B57] px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-[#121212]">
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
