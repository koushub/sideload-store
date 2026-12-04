import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FolderDown,
  FolderOpen,
  Globe,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  cancelGitHubDeviceFlow,
  openExternalUrl,
  pollGitHubDeviceToken,
  startGitHubDeviceFlow,
} from "../api";
import type { DeviceCodeResponse, GitHubUser } from "../types";
import { formatDate } from "../utils/format";

const DEFAULT_GITHUB_CLIENT_ID = "Ov23lihzfHqSoh1uzhis";

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
    </svg>
  );
}

interface SettingsViewProps {
  token: string;
  onSaveToken: (token: string) => void;
  githubUser: GitHubUser | null;
  downloadDir: string;
  onSaveDownloadDir: (dir: string) => void;
  catalogUrl: string;
  catalogSource: "bundled" | "remote";
  catalogCount: number;
  catalogLoading: boolean;
  catalogError: string | null;
  lastCatalogCheckAt: string | null;
  onSaveCatalogUrl: (url: string) => void;
  onRefreshCatalog: (url: string) => void;
  onResetCatalog: () => void;
}

export function SettingsView({
  token,
  onSaveToken,
  githubUser,
  downloadDir,
  onSaveDownloadDir,
  catalogUrl,
  catalogSource,
  catalogCount,
  catalogLoading,
  catalogError,
  lastCatalogCheckAt,
  onSaveCatalogUrl,
  onRefreshCatalog,
  onResetCatalog,
}: SettingsViewProps) {
  const [draftToken, setDraftToken] = useState(token);
  const [showToken, setShowToken] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [draftCatalogUrl, setDraftCatalogUrl] = useState(catalogUrl);

  const [deviceFlow, setDeviceFlow] = useState<DeviceCodeResponse | null>(null);
  const [authStarting, setAuthStarting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  async function handleStartSignIn() {
    setAuthStarting(true);
    setAuthError(null);
    try {
      const flow = await startGitHubDeviceFlow(DEFAULT_GITHUB_CLIENT_ID);
      setDeviceFlow(flow);
      setAuthStarting(false);

      void openExternalUrl(flow.verification_uri);

      const accessToken = await pollGitHubDeviceToken({
        clientId: DEFAULT_GITHUB_CLIENT_ID,
        deviceCode: flow.device_code,
        interval: flow.interval,
      });

      setDeviceFlow(null);
      setDraftToken(accessToken);
      onSaveToken(accessToken);
    } catch (err) {
      setAuthStarting(false);
      setDeviceFlow(null);
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.toLowerCase().includes("cancelled")) {
        setAuthError(msg);
      }
    }
  }

  async function handleCancelSignIn() {
    if (!deviceFlow) return;
    const code = deviceFlow.device_code;
    setDeviceFlow(null);
    try {
      await cancelGitHubDeviceFlow(code);
    } catch {
      // Ignore
    }
  }

  async function handleCopyCode() {
    if (!deviceFlow) return;
    try {
      await navigator.clipboard.writeText(deviceFlow.user_code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }

  function handleSignOut() {
    setDraftToken("");
    onSaveToken("");
  }

  function handleSavePat(e: React.FormEvent) {
    e.preventDefault();
    onSaveToken(draftToken.trim());
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  }

  async function handleBrowseFolder() {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Select Download Folder",
      defaultPath: downloadDir || undefined,
    });
    if (typeof selected === "string" && selected.trim()) {
      onSaveDownloadDir(selected.trim());
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-[#8E8E93]">
          Preferences &amp; Auth
        </p>
        <h1 className="font-display-condensed mt-1 text-4xl font-extrabold tracking-tight text-[#F3F3EE] sm:text-5xl">
          SETTINGS
        </h1>
      </div>

      {/* GitHub Account Bento Card */}
      <div className="rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-6">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F3F3EE] text-[#121212]">
            <GitHubIcon className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display-condensed text-2xl font-bold text-[#F3F3EE]">
              GITHUB ACCOUNT
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-[#A1A1AA]">
              {token
                ? "Authenticated requests enjoy a 5,000 requests/hour rate limit."
                : "Sign in with your GitHub account to raise the API limit from 60 to 5,000 requests/hour."}
            </p>
          </div>
        </div>

        {/* Signed-in profile card */}
        {token ? (
          <div className="mt-5 flex flex-col justify-between gap-4 rounded-xl bg-[#C5D6D0] p-4 text-[#121212] sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              {githubUser ? (
                <>
                  <img
                    src={githubUser.avatar_url}
                    alt={githubUser.login}
                    className="h-11 w-11 rounded-xl border border-[#121212]/20 object-cover"
                  />
                  <div>
                    <div className="text-sm font-bold">
                      {githubUser.name || githubUser.login}
                    </div>
                    <div className="font-mono text-xs text-[#121212]/80">
                      @{githubUser.login} • 5,000 req/hr active
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <div className="text-sm font-bold">GitHub Token Active</div>
                  <div className="font-mono text-xs text-[#121212]/80">
                    5,000 req/hr limit enabled
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#121212] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#F3F3EE] transition hover:bg-[#242428]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        ) : deviceFlow ? (
          /* Device Flow Verification Card */
          <div className="mt-5 rounded-xl border border-[#2E2E32] bg-[#121212] p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#F3F3EE]">
                  Enter this code on GitHub
                </p>
                <p className="mt-1 text-xs text-[#A1A1AA]">
                  Your browser has been opened to{" "}
                  <button
                    type="button"
                    onClick={() => void openExternalUrl(deviceFlow.verification_uri)}
                    className="inline-flex items-center gap-1 font-mono text-[#FF6B57] underline hover:text-[#ff7f6e]"
                  >
                    {deviceFlow.verification_uri}
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCancelSignIn()}
                className="inline-flex items-center gap-1 rounded-full border border-[#2A2A2D] bg-[#1B1B1D] px-3 py-1.5 text-xs font-semibold text-[#F3F3EE] transition hover:border-[#FF6B57] hover:text-[#FF6B57]"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <div className="rounded-xl border border-[#FF6B57] bg-[#1B1B1D] px-5 py-3 font-mono text-2xl font-bold tracking-[0.25em] text-[#FF6B57]">
                {deviceFlow.user_code}
              </div>

              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F3EE] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-white"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Code
                  </>
                )}
              </button>
            </div>

            <div className="mt-4 flex items-center gap-2 font-mono text-xs text-[#A1A1AA]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF6B57]" />
              Waiting for GitHub authorization...
            </div>
          </div>
        ) : (
          /* Prominent Sign in with GitHub CTA */
          <div className="mt-5">
            <button
              type="button"
              disabled={authStarting}
              onClick={() => void handleStartSignIn()}
              className="inline-flex items-center gap-2.5 rounded-full bg-[#FF6B57] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-[#ff7f6e] disabled:opacity-50"
            >
              {authStarting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Starting Sign-In...
                </>
              ) : (
                <>
                  <GitHubIcon className="h-4 w-4" />
                  Sign in with GitHub
                </>
              )}
            </button>
          </div>
        )}

        {authError && (
          <div className="mt-4 rounded-xl border border-[#FF6B57] bg-[#121212] px-4 py-3 text-xs text-[#FF6B57]">
            {authError}
          </div>
        )}

        {/* Collapsible Advanced PAT Fallback */}
        <div className="mt-6 border-t border-[#2A2A2D] pt-4">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#8E8E93] transition hover:text-[#F3F3EE]"
          >
            {showAdvanced ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
            Advanced
          </button>

          {showAdvanced && (
            <form
              onSubmit={handleSavePat}
              className="mt-3 space-y-2.5 rounded-xl border border-[#2A2A2D] bg-[#121212] p-4"
            >
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#F3F3EE]">
                <KeyRound className="h-3.5 w-3.5 text-[#7B7EF8]" />
                Use a Personal Access Token instead
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type={showToken ? "text" : "password"}
                    value={draftToken}
                    onChange={(e) => setDraftToken(e.target.value)}
                    placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                    className="w-full rounded-xl border border-[#2E2E32] bg-[#1B1B1D] py-2 pl-3 pr-9 font-mono text-xs text-[#F3F3EE] placeholder-[#71717A] outline-none focus:border-[#F3F3EE]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-[#F3F3EE]"
                    title={showToken ? "Hide token" : "Show token"}
                  >
                    {showToken ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-full bg-[#F3F3EE] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-white"
                >
                  {savedNotice ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Saved
                    </>
                  ) : (
                    "Save"
                  )}
                </button>

                {token && (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    title="Clear token"
                    className="inline-flex items-center justify-center rounded-full border border-[#2A2A2D] bg-[#1B1B1D] px-2.5 text-[#8E8E93] transition hover:border-[#FF6B57] hover:text-[#FF6B57]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Download Directory Bento Card */}
      <div className="rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-6">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#C5D6D0] text-[#121212]">
            <FolderDown className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display-condensed text-2xl font-bold text-[#F3F3EE]">
              DOWNLOAD DIRECTORY
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Downloaded Windows installers, MSIs, and portable archives are saved into a{" "}
              <code className="rounded bg-[#121212] px-1.5 py-0.5 font-mono text-[#F3F3EE]">
                &lt;repo-name&gt;
              </code>{" "}
              subfolder inside:
            </p>
            <div className="mt-3 rounded-xl border border-[#2E2E32] bg-[#121212] px-3.5 py-2.5 font-mono text-xs text-[#C5D6D0]">
              {downloadDir ? downloadDir : "Downloads/Sideload Store (Default)"}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleBrowseFolder()}
                className="inline-flex items-center gap-2 rounded-full bg-[#F3F3EE] px-5 py-2 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-white"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Browse
              </button>

              {downloadDir && (
                <button
                  type="button"
                  onClick={() => onSaveDownloadDir("")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#2A2A2D] bg-[#121212] px-4 py-2 text-xs font-semibold text-[#F3F3EE] transition hover:border-[#F3F3EE]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset to Default
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Remote Catalog JSON URL Bento Card */}
      <div className="rounded-2xl border border-[#2A2A2D] bg-[#1B1B1D] p-6">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#7B7EF8] text-[#121212]">
            <Globe className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display-condensed text-2xl font-bold text-[#F3F3EE]">
                DISCOVER CATALOG
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  catalogSource === "remote"
                    ? "bg-[#C5D6D0] text-[#121212]"
                    : "border border-[#2E2E32] bg-[#121212] text-[#A1A1AA]"
                }`}
              >
                {catalogSource === "remote" ? "Remote Active" : "Bundled"} •{" "}
                {catalogCount} Apps
              </span>
            </div>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Optionally point Discover to a live raw{" "}
              <code className="rounded bg-[#121212] px-1.5 py-0.5 font-mono text-[#F3F3EE]">
                catalog.json
              </code>{" "}
              URL on GitHub. Auto-checks once every 7 days on startup and falls back cleanly if offline.
            </p>
            {lastCatalogCheckAt && (
              <p className="mt-1 font-mono text-[11px] text-[#8E8E93]">
                Last checked: {formatDate(lastCatalogCheckAt)}
              </p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSaveCatalogUrl(draftCatalogUrl);
                if (draftCatalogUrl.trim()) {
                  onRefreshCatalog(draftCatalogUrl);
                }
              }}
              className="mt-3.5 space-y-3"
            >
              <input
                type="url"
                value={draftCatalogUrl}
                onChange={(e) => setDraftCatalogUrl(e.target.value)}
                placeholder="https://raw.githubusercontent.com/you/repo/main/Catalog/catalog.json"
                className="w-full rounded-xl border border-[#2E2E32] bg-[#121212] px-3.5 py-2.5 font-mono text-xs text-[#F3F3EE] placeholder-[#71717A] outline-none focus:border-[#F3F3EE]"
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  disabled={catalogLoading}
                  className="inline-flex items-center gap-2 rounded-full bg-[#F3F3EE] px-5 py-2 text-xs font-bold uppercase tracking-wider text-[#121212] transition hover:bg-white disabled:opacity-50"
                >
                  {catalogLoading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Refreshing...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      Check for Catalog Updates
                    </>
                  )}
                </button>

                {(catalogUrl || draftCatalogUrl) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftCatalogUrl("");
                      onResetCatalog();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#2A2A2D] bg-[#121212] px-4 py-2 text-xs font-semibold text-[#F3F3EE] transition hover:border-[#F3F3EE]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset to Bundled Catalog
                  </button>
                )}
              </div>
            </form>

            {catalogError && (
              <div className="mt-3 rounded-xl border border-[#FF6B57] bg-[#121212] px-3.5 py-2.5 text-xs text-[#FF6B57]">
                {catalogError}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
