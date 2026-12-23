<p align="center">
  <img src="public/logo.png" alt="KitKat Music Logo" width="120" height="120" />
</p>

<h1 align="center">KitKat Music</h1>

<p align="center">
  <strong>Dynamic Island Desktop Music Player for Windows</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Windows%2010%20%7C%2011-0078D6?logo=windows&logoColor=white" alt="Platform" />
  <img src="https://img.shields.io/badge/Framework-Tauri%20v2-24C8D8?logo=tauri&logoColor=white" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-2021-DEA584?logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Version-v1.3.0-4CC3F7" alt="Version" />
  <img src="https://img.shields.io/badge/License-MIT-C4F261" alt="License MIT" />
</p>

---

## Overview

KitKat Music is a lightweight Dynamic Island music player for Windows built with Tauri v2, Rust, TypeScript, and Vite. It rests at the top edge of your screen and expands into a frosted glass player with native Win32 Acrylic blur, fast search, queue controls, and light/dark themes.

## Key Features

- **Dynamic Island States:** Morphs smoothly between hidden wake bar (`240x6`), compact pill (`280x36`), expanded player (`540|580|640 x 144`), search drawer (`304px`), and queue drawer (`304px`) using custom spring physics.
- **Transparent Overlay & Click-Through:** Fixed `640x360` scaled frameless overlay with Win32 `GetCursorPos` / `GetAsyncKeyState` click-through and click-outside collapse.
- **In-Process Rust Streaming Engine:** Persistent `innertube-rs` client (`src-tauri/src/innertube.rs`) with 30-minute / 64-entry stream caching, in-flight deduplication, radio Up-Next fetching, and background track prefetching.
- **Local `axum` Audio Proxy:** Binds `127.0.0.1:0` (`src-tauri/src/proxy.rs`) with `Range` seeking, CORS headers, chunked streaming, and automatic `403` URL refresh.
- **Real-Time Visualizer & Queue:** HTML5 `<audio>` (`crossOrigin="anonymous"`) routed through Web Audio `AnalyserNode` for live pill EQ (`Bars`, `Wave`, `Pulse`, `Off`), shuffle/repeat/auto-advance, persisted volume, and `navigator.mediaSession` media keys.
- **Sky Glass Minimal UI:** Light and Dark glass modes, `Inter` typography, Sky Blue (`#4CC3F7`) active accents, Sunlit Lime (`#C4F261`) play/pause pill, custom CSS tooltips, and live interactive Settings preview.
- **System Tray & Updates:** Tray menu to toggle island, open Settings, check GitHub Releases updates, or quit; optional Windows startup registry entry.

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| Desktop Runtime | Tauri v2 |
| Backend | Rust (`tokio`, `axum`, `reqwest`, `innertube-rs`, `windows`) |
| Frontend | Vanilla TypeScript, Vanilla CSS, Vite 6 |
| Audio | HTML5 `<audio>` + Web Audio `AnalyserNode` + Media Session API |
| OS Integration | Win32 `GetCursorPos`, `GetAsyncKeyState`, transparent always-on-top overlay |

## Development

```bash
npm install
npm run tauri dev
```

## Build & Verify

```bash
cd src-tauri && cargo check && cargo test --lib
npm run build
npm test
```

## Controls

| Action | Control |
| :--- | :--- |
| Play / Pause | `Space` (when panel or queue is expanded) or Media Play/Pause key |
| Previous / Next Track | Media Previous/Next keys or transport buttons |
| Step Back / Collapse | `Escape` or click outside the island |
| Open Settings | Gear button in island header or system tray menu |

## License

Released under the [MIT License](LICENSE).
