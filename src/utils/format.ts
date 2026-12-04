import type { AssetType, RepoSummary, TrackedApp, WindowsAsset } from "../types";

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatStars(stars: number): string {
  if (stars >= 1000) {
    return `${(stars / 1000).toFixed(stars >= 10000 ? 0 : 1)}k`;
  }
  return stars.toLocaleString();
}

export function formatDate(iso: string | null): string {
  if (!iso) return "Unknown date";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function assetTypeLabel(assetType: AssetType): string {
  switch (assetType) {
    case "installer":
      return "INSTALLER";
    case "msi":
      return "MSI";
    case "portable":
      return "PORTABLE";
    case "plugin":
      return "PLUGIN";
    case "extension":
      return "EXTENSION";
    case "archive":
      return "ARCHIVE";
    case "macos":
      return "macOS";
    case "linux":
      return "Linux";
    case "mobile":
      return "Mobile";
    case "checksum":
      return "Checksum";
    case "other":
      return "Other";
  }
}

export function assetTypeBadgeClass(assetType: AssetType): string {
  switch (assetType) {
    case "installer":
      return "bg-[#FF6B57] text-[#121212]";
    case "msi":
      return "bg-[#7B7EF8] text-[#121212]";
    case "portable":
      return "bg-[#C5D6D0] text-[#121212]";
    case "plugin":
      return "bg-[#7B7EF8] text-[#121212]";
    case "extension":
      return "bg-[#C5D6D0] text-[#121212]";
    case "archive":
      return "bg-[#F3F3EE] text-[#121212]";
    case "macos":
    case "linux":
    case "mobile":
      return "border border-[#2E2E32] bg-[#242428] text-[#A1A1AA]";
    case "checksum":
      return "border border-[#2A2A2D] bg-[#121212] text-[#71717A]";
    case "other":
      return "border border-[#2E2E32] bg-[#242428] text-[#8E8E93]";
  }
}

export function isWindowsOrPluginAsset(asset: WindowsAsset): boolean {
  if (typeof asset.priority === "number" && asset.priority > 0) {
    return asset.priority <= 2;
  }
  return (
    asset.asset_type === "installer" ||
    asset.asset_type === "msi" ||
    asset.asset_type === "portable" ||
    asset.asset_type === "plugin" ||
    asset.asset_type === "extension" ||
    asset.asset_type === "archive"
  );
}

export function trackedAppToRepoSummary(app: TrackedApp): RepoSummary {
  return {
    owner: app.owner,
    repo: app.repo,
    full_name: app.full_name,
    description: app.description,
    html_url: app.html_url,
    avatar_url: app.avatar_url,
    stars: 0,
    latest_release: app.latest_release,
  };
}

function parseVersionParts(tag: string): { nums: number[]; pre: string | null } {
  const trimmed = tag.trim().replace(/^[vV]/, "");
  const withoutBuild = trimmed.split("+")[0] ?? trimmed;
  const dashIdx = withoutBuild.indexOf("-");
  const coreStr = dashIdx === -1 ? withoutBuild : withoutBuild.slice(0, dashIdx);
  const preStr =
    dashIdx === -1 ? null : withoutBuild.slice(dashIdx + 1).trim().toLowerCase() || null;

  const nums = coreStr
    .split(".")
    .map((p) => {
      const m = /^\d+/.exec(p);
      return m ? Number.parseInt(m[0], 10) : Number.NaN;
    })
    .filter((n) => !Number.isNaN(n));

  return { nums, pre: preStr };
}

/** Returns > 0 if a > b, 0 if equal, < 0 if a < b (numeric semver-aware). */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);

  if (pa.nums.length === 0 || pb.nums.length === 0) {
    return a.trim().toLowerCase().localeCompare(b.trim().toLowerCase());
  }

  const maxLen = Math.max(pa.nums.length, pb.nums.length);
  for (let i = 0; i < maxLen; i++) {
    const va = pa.nums[i] ?? 0;
    const vb = pb.nums[i] ?? 0;
    if (va !== vb) return va - vb;
  }

  if (!pa.pre && !pb.pre) return 0;
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  return (pa.pre ?? "").localeCompare(pb.pre ?? "");
}
