# Force Light Mode

<p align="center">
  <strong>English</strong> | <a href="./README_ZH.md">简体中文</a>
</p>

A lightweight Chrome Manifest V3 extension that lets you switch any website or tab back to light mode on demand while keeping Chrome's Force Dark Mode (`chrome://flags/#enable-force-dark`) enabled — with an optional deep mode to override sites' native dark themes as well.

## Preview

| Popup (Per-site memory & Dual modes) | Chrome Extensions Card |
| :---: | :---: |
| ![Force Light Mode Popup](docs/images/popup-preview.png) | ![Chrome Extensions Card](docs/images/extensions-card.png) |

## Features

- **Bypass Force Dark (`L` badge)**: Injects `<meta name="color-scheme" content="only light">` and `:root, html { color-scheme: only light !important; }` at `document_start`, instructing Chrome's Auto Dark Mode to skip the page without flash. Restores the original `<meta>` tag cleanly when turned off.
- **Deep Light Mode (`L+` badge)**: In addition to bypassing Chrome's Auto Dark Mode, rewrites `@media (prefers-color-scheme: dark / light)` rules in same-origin stylesheets and `<link>/<style>` elements, and hooks `window.matchMedia` in the `MAIN` world before page scripts run — without requiring the `debugger` permission or showing any infobar.
- **Per-Site Memory + Per-Tab Temporary Toggle**: Remember preferred sites (including local `file://` HTML files) across sessions, or override a single tab temporarily until it closes.
- **Keyboard Shortcut**: Press `Alt+Shift+L` to toggle the current site (customizable at `chrome://extensions/shortcuts`).
- **Zero Dependencies & Bilingual UI**: Pure vanilla JS / CSS / HTML with built-in English & Simplified Chinese localization (`chrome.i18n`).

## Installation

### Option 1: Download from Releases (Recommended)
1. Download `chrome-force-light-ext-v1.0.0.zip` from the [Releases](../../releases) page and unzip it.
2. Open `chrome://extensions/` in Chrome and enable **Developer mode** (top right).
3. Click **Load unpacked** and select the extracted folder.

### Option 2: Load from Source
1. Clone this repository locally.
2. Open `chrome://extensions/`, enable **Developer mode**, and click **Load unpacked** to select the repository root.

> **Tip for local HTML files (`file://`)**: Open **Details** for this extension on `chrome://extensions/` and enable **Allow access to file URLs**.

## How It Works

| Mode | Best For | Mechanism |
| :--- | :--- | :--- |
| **Bypass Force Dark (`bypass`)** | Light-only sites broken by Chrome's `enable-force-dark` (inverted images, unreadable SVGs, broken contrast) | Dynamically registers a `document_start` script setting `color-scheme: only light`, plus a `MutationObserver` to keep `meta[name="color-scheme"]` intact on SPAs |
| **Deep Light (`deep`)** | Sites implementing native dark mode via `@media (prefers-color-scheme: dark)` or `window.matchMedia` | Extends `bypass` by rewriting same-origin CSS media queries and hooking `window.matchMedia` in the `MAIN` world |

> Note: Built-in `chrome://` pages and the Chrome Web Store restrict extension injection. Cross-origin stylesheets without CORS headers cannot be inspected via CSSOM; those pages still benefit from `color-scheme` and `matchMedia` interception.

## Project Structure

```text
.
├── manifest.json       # Chrome Manifest V3 manifest
├── _locales/           # Built-in i18n messages (en / zh_CN)
├── shared.js           # Site key normalization & shared constants
├── background.js       # Storage, dynamic script registration, badges & shortcuts
├── bypass-early.js     # Zero-flash document_start injection for remembered sites
├── matchmedia-hook.js  # MAIN world window.matchMedia hook for Deep Light mode
├── content.js          # Live toggling, meta backup/restore & CSS media rewriting
├── popup.html/css/js   # Dual-theme adaptive popup UI
├── icons/              # Extension icons (16/32/48/128px)
└── docs/images/        # Preview screenshots
```

## License

[MIT](./LICENSE)
