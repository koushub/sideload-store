<div align="center">
  <img src="src/assets/sideload-logo.png" alt="Sideload Store Logo" width="96" height="96" />
  <h1>Sideload Store</h1>
  <p>A fast, editorial Windows desktop app store for discovering, downloading, and tracking GitHub Releases.</p>

  <p>
    <img src="https://img.shields.io/badge/Tauri-v2-24C8D8?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/Rust-Edition_2024-000000?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
    <img src="https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  </p>
</div>

---

## Overview

**Sideload Store** turns GitHub Releases into a clean, curated Windows app store. Browse a built-in catalog of open-source Windows apps, search any GitHub repository by URL or `owner/repo` slug, download installers or portable builds directly to your machine, and track installed versions with one-click update checks.

---

## Key Features

- **Curated Discovery & Remote Catalog Sync** — Ships with a bundled [`Catalog/catalog.json`](Catalog/catalog.json) and optionally syncs with a remote raw `catalog.json` URL every 7 days on startup, surfacing **New** repo badges and notifications when new apps are added.
- **Windows-First Asset Ranking** — Automatically filters and ranks release attachments so `.exe` installers, `.msi` packages, portable `.zip`/`.7z` archives, plugins, and extensions appear at the top.
- **Background Download Manager** — Streams downloads into `Downloads/Sideload Store/<repo-name>/` (or a custom directory) with live progress bars, cancellation support, non-clobbering filenames (`file (1).exe`), orphan `.part` cleanup, and local folder detection (**In Folder** / **Open in Folder**).
- **Version Tracking & Pre-release Support** — Track installed apps, compare semantic versions numerically, toggle pre-release tracking globally, and check all tracked apps for updates at once.
- **One-Click GitHub Device Flow Sign-In** — Authenticate with GitHub via OAuth Device Flow (or an optional Personal Access Token) to raise the GitHub API rate limit from 60 to 5,000 requests/hour.

---

## Screenshots

| Discover Catalog | App Detail & Releases |
| :---: | :---: |
| ![Discover View](docs/screenshots/discover.png) | ![App Detail View](docs/screenshots/app-detail.png) |
| *Curated catalog with category filters and GitHub repo search* | *Windows-ranked release assets, local folder detection, and README viewer* |

| Tracked Apps |
| :---: |
| ![Tracked Apps View](docs/screenshots/tracked.png) |
| *Installed version tracking with one-click update checks* |

---

## Tech Stack

- **Desktop Runtime:** [Tauri v2](https://v2.tauri.app/) (`tauri`, `tauri-plugin-dialog`, `tauri-plugin-opener`)
- **Backend:** Rust (`reqwest`, `tokio`, `serde`, `chrono`)
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, `react-markdown` + `dompurify`

---

## Development Setup

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+ recommended)
- [Rust](https://www.rust-lang.org/tools/install) (with MSVC build tools on Windows)
- Tauri v2 [Windows prerequisites](https://v2.tauri.app/start/prerequisites/) (WebView2)

### Commands

```bash
# Install frontend dependencies
npm install

# Run in development mode (hot reload + Tauri backend)
npm run tauri dev

# Build production Windows installer & executable
npm run tauri build
```

---

## Updating the Catalog

The curated app list lives in [`Catalog/catalog.json`](Catalog/catalog.json). Each entry follows this structure:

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

To publish catalog updates without shipping a new app binary:

1. Edit `Catalog/catalog.json` and push the changes to your GitHub repository.
2. In **Settings → Discover Catalog**, paste the raw GitHub URL to `Catalog/catalog.json` (e.g., `https://raw.githubusercontent.com/<user>/sideload-store/main/Catalog/catalog.json`).
3. Sideload Store will automatically check for catalog updates every 7 days and highlight newly added repositories in **Discover**.
