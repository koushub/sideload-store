<div align="center">
  <img src="src/assets/sideload-logo.png" alt="Sideload Store Logo" width="96" height="96" />
  <h1>Sideload Store</h1>
  <p>A fast Windows desktop app store for discovering, downloading, and tracking GitHub Releases.</p>

  <p>
    <img src="https://img.shields.io/badge/Tauri-v2-24C8D8?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/Rust-Edition_2024-000000?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
    <img src="https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  </p>
</div>

---

## Download & Quick Start (Portable)

Sideload Store ships as a standalone portable Windows `.exe` with no installation required.

1. Download the latest portable `.exe` from the [GitHub Releases](https://github.com/koushub/sideload-store/releases) page.
2. Double-click the executable to launch. No installer or setup wizard needed.

---

## Why Sideload Store

Grabbing open-source Windows apps directly from GitHub Releases usually means sifting through dozens of `.tar.gz`, macOS, and Linux attachments just to find the right installer, and manually checking back for updates.

Sideload Store turns GitHub Releases into a lightweight desktop app store. Browse a curated catalog, paste any GitHub repository URL or `owner/repo` slug, download Windows builds directly, and check tracked apps for updates in one place.

---

## Features

- **Curated Catalog & Remote Sync:** Ships with a bundled [`Catalog/catalog.json`](Catalog/catalog.json) featuring category filters and featured picks. Optionally syncs with a remote raw `catalog.json` URL every 7 days on startup and highlights newly added repositories with a **New** badge.
- **Windows-First Asset Ranking:** Filters and ranks release attachments in Rust so `.exe` installers, `.msi` packages, portable `.zip`/`.7z` builds, plugins, and extensions appear at the top, while macOS, Linux, mobile, and checksum files stay out of the way.
- **Background Download Manager:** Streams downloads into `Downloads/Sideload Store/<repo-name>/` (or a custom directory) with live progress, cancellation, automatic `.part` cleanup, non-overwriting filenames (`app (1).exe`), and local folder detection (**In Folder** / **Open in Folder**).
- **Version Tracking & Pre-releases:** Compares semantic versions numerically, persists tracked apps locally, supports global pre-release toggling, and provides one-click **Check All Updates**.
- **GitHub Device Flow Sign-In:** Integrates GitHub's OAuth Device Flow (plus an optional Personal Access Token fallback) to raise the GitHub API rate limit from 60 to 5,000 requests/hour.

---

## Screenshots

| Discover Catalog | App Detail & Releases |
| :---: | :---: |
| ![Discover Catalog](docs/screenshots/Discover%20Catalog.jpg) | ![App Detail View](docs/screenshots/App%20Detail%20View.jpg) |
| *Curated catalog with category filters, new repo alerts, and GitHub search* | *Windows-ranked release assets, local folder detection, and README viewer* |

| Tracked Apps |
| :---: |
| ![Tracked Apps View](docs/screenshots/Tracked%20Apps%20View.jpg) |
| *Installed version tracking with one-click update checks* |

---

## Tech Stack

- **Desktop Shell:** [Tauri v2](https://v2.tauri.app/) (`tauri`, `tauri-plugin-dialog`, `tauri-plugin-opener`)
- **Backend:** Rust (`reqwest`, `tokio`, `serde`, `chrono`)
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, `react-markdown` + `dompurify`

---

## Running Locally

Requires [Node.js](https://nodejs.org/) (v18+), [Rust](https://www.rust-lang.org/tools/install), and the Tauri v2 [Windows prerequisites](https://v2.tauri.app/start/prerequisites/) (MSVC build tools and WebView2).

```bash
# Install dependencies
npm install

# Start the app in dev mode
npm run tauri dev

# Build the production executable
npm run tauri build
```

---

## Updating the Catalog

The curated app list lives in [`Catalog/catalog.json`](Catalog/catalog.json), where each entry follows this format:

```json
{
  "id": "localsend",
  "name": "LocalSend",
  "repo": "localsend/localsend",
  "category": "Utilities",
  "tagline": "Fast, offline cross-platform file sharing over local Wi-Fi.",
  "featured": true
}
```

Updating `Catalog/catalog.json` and pushing to GitHub publishes new apps without needing to ship a new binary. Pointing the remote catalog URL to `https://raw.githubusercontent.com/koushub/sideload-store/main/Catalog/catalog.json` lets Sideload Store pick up new entries automatically on its weekly check and highlight them in **Discover**.
