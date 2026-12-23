# KitKat Music

Dynamic Island desktop music player for Windows built with Tauri v2, Rust, TypeScript, and Vite.

## Architecture

- **Desktop shell:** Tauri v2 (`island` frameless transparent `640x360` overlay + `settings` `640x720` window).
- **Audio backend:** Persistent in-process Rust InnerTube client (`src-tauri/src/innertube.rs`) using `innertube-rs` with a 30-minute stream cache, Up-Next radio resolution, and background prefetching.
- **Local proxy:** In-process `axum` HTTP proxy bound to `127.0.0.1:0` (`src-tauri/src/proxy.rs`) supporting `Range` seeking, CORS headers, chunked streaming, and automatic `403` URL refresh.
- **Windowing:** Fixed scaled overlay positioned at top center with Win32 `GetCursorPos` / `GetAsyncKeyState` click-through and click-outside detection (`src-tauri/src/window.rs`).
- **Playback & visualizer:** HTML5 `<audio>` (`crossOrigin="anonymous"`) routed through a Web Audio `AnalyserNode` for real-time pill EQ, queue/shuffle/repeat/auto-advance, persisted volume, and OS `navigator.mediaSession` controls.
- **Design system:** **Sky Glass Minimal** (`DESIGN.md`) with frosted sky surfaces, `Inter` typography, Sky Blue (`#4CC3F7`) active accents, Sunlit Lime (`#C4F261`) play/pause pill, and inverted ink (`#12161A`) primary CTAs.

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

## Keyboard & Interaction

- `Space`: Play / Pause (when island panel or queue drawer is expanded and focus is not in an input/button).
- `Escape`: Step back one state (`panel-search` / `panel-queue` -> `panel` -> `pill` / `hidden`).
- Media keys: Play/Pause, Next Track, Previous Track, Seek via `navigator.mediaSession`.

## License

MIT License ([LICENSE](LICENSE)).
