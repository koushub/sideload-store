<div align="center">
  <img src="src/assets/sideload-logo.png" alt="Sideload Store Logo" width="96" height="96" />
  <h1>Sideload Store</h1>
  <p>A Windows desktop app store I built for discovering, downloading, and tracking GitHub Releases.</p>

  <p>
    <img src="https://img.shields.io/badge/Tauri-v2-24C8D8?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/Rust-Edition_2024-000000?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
    <img src="https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  </p>
</div>

---

## Why I Built This

I download a lot of open-source Windows tools directly from GitHub Releases, and keeping track of which version I have installed or hunting through dozens of `.tar.gz`, macOS, and Linux assets just to find the right `.exe` got tedious fast.

So I built **Sideload Store** to turn GitHub Releases into a lightweight desktop app store. I can browse a curated catalog, paste any GitHub repo URL or `owner/repo` slug, grab the right Windows binary without digging through asset lists, and check all my tracked apps for updates in one place.

---

## What I Implemented

- **Curated Catalog & Remote Sync:** I bundled a starter [`Catalog/catalog.json`](Catalog/catalog.json) with category filters and featured picks. I also added an optional remote catalog URL setting that checks GitHub once every 7 days on startup and highlights newly added repos with a **New** badge.
- **Windows-First Asset Ranking:** I wrote a release asset classifier in Rust that ranks `.exe` installers, `.msi` packages, portable `.zip`/`.7z` builds, plugins, and extensions at the top while pushing macOS, Linux, mobile, and checksum files down.
- **Background Download Manager:** Downloads stream in the background into `Downloads/Sideload Store/<repo-name>/` (or any custom folder I pick in Settings). I included live progress tracking, cancellation, automatic `.part` cleanup, non-overwriting filenames like `app (1).exe`, and local folder detection so already-downloaded files show **In Folder** and **Open in Folder**.
- **Version Tracking & Pre-releases:** I implemented numeric semver comparison, local persistence for tracked apps, a global pre-release toggle, and a one-click **Check All Updates** flow.
- **GitHub Device Flow Sign-In:** Unauthenticated GitHub API calls cap out at 60 requests/hour, so I integrated GitHub's OAuth Device Flow (plus an optional Personal Access Token fallback) to unlock 5,000 requests/hour.

---

## Screenshots

| Discover Catalog | App Detail & Releases |
| :---: | :---: |
| ![Discover Catalog](docs/screenshots/Discover%20Catalog.jpg) | ![App Detail View](docs/screenshots/App%20Detail%20View.jpg) |
| *Curated catalog with category filters, new repo alerts, and GitHub search* | *Windows-ranked release assets, local folder detection, and README viewer* |

| Tracked Apps | Settings |
| :---: | :---: |
| ![Tracked Apps View](docs/screenshots/Tracked%20Apps%20View.jpg) | ![Settings View](docs/screenshots/Settings%20View.jpg) |
| *Installed version tracking with one-click update checks* | *GitHub Device Flow auth, custom download folder, and remote catalog sync* |

---

## Tech Stack

- **Desktop Shell:** [Tauri v2](https://v2.tauri.app/) (`tauri`, `tauri-plugin-dialog`, `tauri-plugin-opener`)
- **Backend:** Rust (`reqwest`, `tokio`, `serde`, `chrono`)
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, `react-markdown` + `dompurify`

---

## Running Locally

You'll need [Node.js](https://nodejs.org/) (v18+), [Rust](https://www.rust-lang.org/tools/install), and the Tauri v2 [Windows prerequisites](https://v2.tauri.app/start/prerequisites/) (MSVC build tools and WebView2).

```bash
# Install dependencies
npm install

# Start the app in dev mode
npm run tauri dev

# Build the Windows installer & executable
npm run tauri build
```

---

## How I Manage the Catalog

The curated app list lives in [`Catalog/catalog.json`](Catalog/catalog.json), where each app entry looks like this:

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

Whenever I want to add new apps without rebuilding the desktop app, I update `Catalog/catalog.json` and push it to GitHub. Since the **Discover Catalog** setting points to the raw `catalog.json` URL (`https://raw.githubusercontent.com/koushub/sideload-store/main/Catalog/catalog.json`), the app picks up new entries on its weekly check (or when I hit refresh) and flags them in Discover.
