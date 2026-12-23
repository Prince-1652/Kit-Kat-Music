import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  DEFAULT_CONFIG,
  loadConfig,
  saveConfig,
  applyThemeToDOM,
  type AppConfig,
  type PanelWidthPreset,
  type SpringPreset,
  type EqStyle,
} from "./core/config";
import { renderIcon } from "./core/icons";

interface UpdateInfo {
  available: boolean;
  current_version: string;
  latest_version: string;
  release_notes: string;
  download_url?: string | null;
  asset_name?: string | null;
}

interface UpdateProgress {
  percent: number;
  downloaded_bytes: number;
  total_bytes: number;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

window.addEventListener("DOMContentLoaded", () => {
  const root = document.getElementById("settings-root");
  if (!root) return;
  const container = root;

  let cfg: AppConfig = loadConfig();
  applyThemeToDOM(cfg);

  let launchAtStartup = false;
  let updateStatus: "idle" | "checking" | "available" | "up-to-date" | "downloading" | "error" =
    "idle";
  let updateData: UpdateInfo | null = null;
  let updateErrorMsg = "";
  let updateProgress: UpdateProgress | null = null;

  let previewMode: "panel" | "pill" = "panel";
  let previewPlaying = true;
  let previewScrubPct = 42;

  function formatTime(secs: number): string {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  }

  function renderSegmented(
    id: string,
    options: { val: string; label: string }[],
    current: string
  ): string {
    return `
      <div class="segmented-group" id="${id}">
        ${options
          .map(
            (o) =>
              `<button type="button" class="segment-btn ${
                current === o.val ? "selected" : ""
              }" data-val="${o.val}">${o.label}</button>`
          )
          .join("")}
      </div>
    `;
  }

  function renderSwitch(id: string, active: boolean): string {
    return `
      <button type="button" class="sky-switch ${active ? "active" : ""}" id="${id}" aria-pressed="${active}">
        <span class="sky-switch-thumb"></span>
      </button>
    `;
  }

  function render() {
    const totalSecs = 214;
    const curSecs = Math.round((previewScrubPct / 100) * totalSecs);
    const version = updateData?.current_version || "1.3.0";

    container.innerHTML = `
      <header class="settings-topbar">
        <div class="topbar-brand">
          <img src="/logo.png" class="topbar-logo" alt="KitKat" />
          <div>
            <div class="topbar-title">KitKat</div>
            <div class="topbar-subtitle">Sky Glass Minimal</div>
          </div>
        </div>
        <span class="version-badge">v${escapeHtml(version)}</span>
      </header>

      <main class="settings-content">
        <!-- 1. Live Interactive Preview -->
        <div class="glass-shell">
          <section class="glass-tile">
            <div class="section-header">
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="section-title">Live Preview</span>
                <span class="section-badge">${previewPlaying ? "Playing" : "Paused"}</span>
              </div>
              ${renderSegmented(
                "preview-mode-group",
                [
                  { val: "panel", label: "Panel" },
                  { val: "pill", label: "Pill" },
                ],
                previewMode
              )}
            </div>

            <div class="preview-stage">
              <div class="preview-island mode-${previewMode}" id="preview-island">
                <div class="preview-ambient" id="preview-ambient" style="opacity:${
                  cfg.ambientTintEnabled ? cfg.ambientTintOpacity.toFixed(2) : "0"
                };"></div>

                ${
                  previewMode === "pill"
                    ? `
                  <div class="preview-pill-inner">
                    <span class="preview-pill-art">${renderIcon("music")}</span>
                    <span class="preview-pill-title">Midnight Sky</span>
                    <div class="preview-eq style-${cfg.eqStyle} ${
                        previewPlaying && cfg.eqStyle !== "off" ? "playing" : ""
                      }" id="preview-eq" style="${cfg.eqStyle === "off" ? "display:none;" : ""}">
                      ${
                        cfg.eqStyle === "pulse"
                          ? `<span class="pulse-orb"></span>`
                          : `<span class="bar"></span><span class="bar"></span><span class="bar"></span><span class="bar"></span>`
                      }
                    </div>
                  </div>
                `
                    : `
                  <div class="preview-panel-inner">
                    <div class="preview-search-mock">
                      ${renderIcon("search")}
                      <span>Search songs...</span>
                    </div>
                    <div class="preview-player-row">
                      <div class="preview-art" id="preview-art" style="border-radius:${
                        cfg.artCornerRadius
                      }px;">
                        ${renderIcon("music")}
                      </div>
                      <div class="preview-player-body">
                        <div class="preview-meta">
                          <span class="preview-title">Midnight Sky</span>
                          <span class="preview-artist">KitKat Preview</span>
                        </div>
                        <div class="preview-seek-row">
                          <span class="preview-time" id="preview-time-cur" style="${
                            cfg.showTimestamps ? "" : "display:none;"
                          }">${formatTime(curSecs)}</span>
                          <div class="preview-seek-track">
                            <div class="preview-seek-bg"></div>
                            <div class="preview-seek-fill" id="preview-seek-fill" style="width:${previewScrubPct}%;"></div>
                            <div class="preview-seek-thumb" id="preview-seek-thumb" style="left:${previewScrubPct}%;${
                        cfg.showSeekThumb ? "" : "display:none;"
                      }"></div>
                            <input type="range" class="preview-seek-input" id="preview-scrubber" min="0" max="100" value="${previewScrubPct}" />
                          </div>
                          <span class="preview-time" id="preview-time-tot" style="${
                            cfg.showTimestamps ? "" : "display:none;"
                          }">${formatTime(totalSecs)}</span>
                        </div>
                        <div class="preview-controls">
                          <button type="button" class="prev-btn-circle" aria-label="Previous">${renderIcon("skipBack")}</button>
                          <button type="button" class="prev-btn-lime" id="btn-preview-play" aria-label="Play or Pause">${renderIcon(
                            previewPlaying ? "pause" : "play"
                          )}</button>
                          <button type="button" class="prev-btn-circle" aria-label="Next">${renderIcon("skipForward")}</button>
                          <div class="preview-vol-pill" id="preview-vol-pill" style="${
                            cfg.showVolumeSlider ? "" : "display:none;"
                          }">
                            ${renderIcon("volume2")}
                            <span>85%</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                `
                }
              </div>
            </div>
          </section>
        </div>

        <!-- 2. Appearance & Layout -->
        <div class="glass-shell">
          <section class="glass-tile">
            <div class="section-title">Appearance & Layout</div>

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">Theme</div>
                <div class="setting-desc">Switch between light and dark glass</div>
              </div>
              ${renderSegmented(
                "group-theme-mode",
                [
                  { val: "light", label: "Light" },
                  { val: "dark", label: "Dark" },
                ],
                cfg.themeMode
              )}
            </div>

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">Panel Width</div>
                <div class="setting-desc">Expanded island width (540px, 580px, or 640px)</div>
              </div>
              ${renderSegmented(
                "group-panel-width",
                [
                  { val: "compact", label: "Compact" },
                  { val: "default", label: "Default" },
                  { val: "wide", label: "Wide" },
                ],
                cfg.panelWidth
              )}
            </div>

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">Artwork Corner Radius</div>
                <div class="setting-desc">Rounded shape of album artwork</div>
              </div>
              <div class="slider-row">
                <input type="range" class="sky-slider" id="slider-art-radius" min="12" max="22" step="1" value="${
                  cfg.artCornerRadius
                }" />
                <span class="slider-value" id="val-art-radius">${cfg.artCornerRadius}px</span>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">Ambient Album Tint</div>
                <div class="setting-desc">Soft low-opacity color bleed from active artwork</div>
              </div>
              ${renderSwitch("switch-ambient-tint", cfg.ambientTintEnabled)}
            </div>

            <div class="setting-row ${cfg.ambientTintEnabled ? "" : "is-disabled"}" id="row-ambient-opacity">
              <div class="setting-text">
                <div class="setting-title">Tint Intensity</div>
                <div class="setting-desc">Kept subtle so ink text stays high contrast</div>
              </div>
              <div class="slider-row">
                <input type="range" class="sky-slider" id="slider-ambient-opacity" min="0" max="0.20" step="0.01" value="${
                  cfg.ambientTintOpacity
                }" ${cfg.ambientTintEnabled ? "" : "disabled"} />
                <span class="slider-value" id="val-ambient-opacity">${Math.round(
                  cfg.ambientTintOpacity * 100
                )}%</span>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">Show Seekbar Thumb</div>
                <div class="setting-desc">Keep circular pointer visible on progress pill</div>
              </div>
              ${renderSwitch("switch-seek-thumb", cfg.showSeekThumb)}
            </div>

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">Timestamps</div>
                <div class="setting-desc">Show elapsed and total duration beside seekbar</div>
              </div>
              ${renderSwitch("switch-timestamps", cfg.showTimestamps)}
            </div>

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">Volume Slider</div>
                <div class="setting-desc">Show compact volume pill in player bar</div>
              </div>
              ${renderSwitch("switch-volume-slider", cfg.showVolumeSlider)}
            </div>
          </section>
        </div>

        <!-- 3. Behavior & Motion -->
        <div class="glass-shell">
          <section class="glass-tile">
            <div class="section-title">Behavior & Motion</div>

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">Auto-Minimize</div>
                <div class="setting-desc">Hide pill after inactivity</div>
              </div>
              ${renderSegmented(
                "group-auto-minimize",
                [
                  { val: "0", label: "Never" },
                  { val: "3", label: "3s" },
                  { val: "5", label: "5s" },
                  { val: "8", label: "8s" },
                  { val: "12", label: "12s" },
                ],
                String(cfg.autoMinimizeSecs)
              )}
            </div>

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">Spring Speed</div>
                <div class="setting-desc">Motion feel when island expands and collapses</div>
              </div>
              ${renderSegmented(
                "group-spring-preset",
                [
                  { val: "snappy", label: "Snappy" },
                  { val: "balanced", label: "Balanced" },
                  { val: "gentle", label: "Gentle" },
                ],
                cfg.springPreset
              )}
            </div>

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">Pill Visualizer</div>
                <div class="setting-desc">Real-time Web Audio indicator in compact pill</div>
              </div>
              ${renderSegmented(
                "group-eq-style",
                [
                  { val: "bars", label: "Bars" },
                  { val: "wave", label: "Wave" },
                  { val: "pulse", label: "Pulse" },
                  { val: "off", label: "Off" },
                ],
                cfg.eqStyle
              )}
            </div>

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">Launch at Startup</div>
                <div class="setting-desc">Start KitKat in the background with Windows</div>
              </div>
              ${renderSwitch("switch-startup", launchAtStartup)}
            </div>
          </section>
        </div>

        <!-- 4. App Updates -->
        <div class="glass-shell">
          <section class="glass-tile">
            <div class="section-title">App Updates</div>

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">
                  Version v${escapeHtml(version)}
                  ${
                    updateStatus === "up-to-date"
                      ? `<span class="update-pill">Up to date</span>`
                      : updateStatus === "available"
                      ? `<span class="update-pill">${escapeHtml(updateData?.latest_version || "Available")}</span>`
                      : updateStatus === "checking"
                      ? `<span class="update-pill">Checking...</span>`
                      : updateStatus === "error"
                      ? `<span class="update-pill error">Failed</span>`
                      : ""
                  }
                </div>
                <div class="setting-desc">GitHub Releases installer updater</div>
              </div>
              <button type="button" class="btn-outlined" id="btn-check-updates" ${
                updateStatus === "checking" || updateStatus === "downloading" ? "disabled" : ""
              }>
                ${renderIcon("refreshCw")}
                <span>${updateStatus === "checking" ? "Checking..." : "Check for Updates"}</span>
              </button>
            </div>

            ${
              updateStatus === "available" && updateData
                ? `
              <div class="update-banner">
                <div class="update-banner-head">
                  <span>KitKat ${escapeHtml(updateData.latest_version)} is ready</span>
                  <button type="button" class="btn-inverted" id="btn-install-update">
                    ${renderIcon("download")}
                    <span>Download & Install</span>
                  </button>
                </div>
                ${
                  updateData.release_notes
                    ? `<div class="update-notes">${escapeHtml(updateData.release_notes)}</div>`
                    : ""
                }
              </div>
            `
                : ""
            }

            ${
              updateStatus === "downloading"
                ? `
              <div class="update-banner">
                <div class="update-banner-head">
                  <span>Downloading installer...</span>
                  <span class="version-badge" id="update-pct">${
                    updateProgress ? updateProgress.percent : 0
                  }%</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" id="update-fill" style="width:${
                    updateProgress ? updateProgress.percent : 0
                  }%;"></div>
                </div>
              </div>
            `
                : ""
            }

            ${
              updateStatus === "error"
                ? `<div class="update-banner error">${escapeHtml(
                    updateErrorMsg || "Could not check for updates."
                  )}</div>`
                : ""
            }

            <div class="setting-row">
              <div class="setting-text">
                <div class="setting-title">Auto-Check for Updates</div>
                <div class="setting-desc">Check GitHub releases when opening settings</div>
              </div>
              ${renderSwitch("switch-auto-updates", cfg.autoCheckUpdates)}
            </div>
          </section>
        </div>
      </main>

      <footer class="settings-footer">
        <button type="button" class="btn-outlined" id="btn-reset-defaults">Reset to Defaults</button>
        <button type="button" class="btn-inverted" id="btn-done">Done</button>
      </footer>
    `;

    bindEvents();
  }

  function updateConfigAndRender(next: AppConfig) {
    cfg = next;
    applyThemeToDOM(cfg);
    saveConfig(cfg);
    render();
  }

  function updateConfigLive(next: AppConfig) {
    cfg = next;
    applyThemeToDOM(cfg);
    saveConfig(cfg);
  }

  function bindSegmented(groupId: string, onSelect: (val: string) => void) {
    const group = document.getElementById(groupId);
    if (!group) return;
    group.querySelectorAll<HTMLButtonElement>(".segment-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.getAttribute("data-val");
        if (val !== null) onSelect(val);
      });
    });
  }

  async function performUpdateCheck() {
    updateStatus = "checking";
    updateErrorMsg = "";
    render();
    try {
      const info = await invoke<UpdateInfo>("check_for_updates");
      updateData = info;
      updateStatus = info.available ? "available" : "up-to-date";
    } catch (err) {
      updateStatus = "error";
      updateErrorMsg = err instanceof Error ? err.message : String(err);
    }
    render();
  }

  async function performInstallUpdate() {
    if (!updateData?.download_url) return;
    updateStatus = "downloading";
    updateProgress = { percent: 0, downloaded_bytes: 0, total_bytes: 0 };
    render();
    try {
      await invoke("download_and_install_update", {
        downloadUrl: updateData.download_url,
        filename: updateData.asset_name || "KitKat-Setup.exe",
      });
    } catch (err) {
      updateStatus = "error";
      updateErrorMsg = err instanceof Error ? err.message : String(err);
      render();
    }
  }

  function bindEvents() {
    document.getElementById("btn-done")?.addEventListener("click", () => {
      invoke("close_settings").catch(() => {});
    });

    document.getElementById("btn-reset-defaults")?.addEventListener("click", () => {
      updateConfigAndRender({ ...DEFAULT_CONFIG });
    });

    bindSegmented("preview-mode-group", (val) => {
      previewMode = val === "pill" ? "pill" : "panel";
      render();
    });

    document.getElementById("btn-preview-play")?.addEventListener("click", () => {
      previewPlaying = !previewPlaying;
      render();
    });

    if (previewMode === "pill") {
      document.getElementById("preview-island")?.addEventListener("click", () => {
        previewPlaying = !previewPlaying;
        render();
      });
    }

    const previewScrubber = document.getElementById("preview-scrubber") as HTMLInputElement | null;
    previewScrubber?.addEventListener("input", () => {
      previewScrubPct = parseInt(previewScrubber.value, 10);
      const fill = document.getElementById("preview-seek-fill");
      const thumb = document.getElementById("preview-seek-thumb");
      const cur = document.getElementById("preview-time-cur");
      if (fill) fill.style.width = `${previewScrubPct}%`;
      if (thumb) thumb.style.left = `${previewScrubPct}%`;
      if (cur) cur.textContent = formatTime(Math.round((previewScrubPct / 100) * 214));
    });

    bindSegmented("group-theme-mode", (val) => {
      updateConfigAndRender({ ...cfg, themeMode: val === "dark" ? "dark" : "light" });
    });

    bindSegmented("group-panel-width", (val) => {
      updateConfigAndRender({ ...cfg, panelWidth: val as PanelWidthPreset });
    });

    // Live slider updates WITHOUT full innerHTML re-render
    const artSlider = document.getElementById("slider-art-radius") as HTMLInputElement | null;
    artSlider?.addEventListener("input", () => {
      const val = parseInt(artSlider.value, 10);
      const label = document.getElementById("val-art-radius");
      const art = document.getElementById("preview-art");
      if (label) label.textContent = `${val}px`;
      if (art) art.style.borderRadius = `${val}px`;
      updateConfigLive({ ...cfg, artCornerRadius: val });
    });

    document.getElementById("switch-ambient-tint")?.addEventListener("click", () => {
      updateConfigAndRender({ ...cfg, ambientTintEnabled: !cfg.ambientTintEnabled });
    });

    const tintSlider = document.getElementById("slider-ambient-opacity") as HTMLInputElement | null;
    tintSlider?.addEventListener("input", () => {
      const val = parseFloat(tintSlider.value);
      const label = document.getElementById("val-ambient-opacity");
      const amb = document.getElementById("preview-ambient");
      if (label) label.textContent = `${Math.round(val * 100)}%`;
      if (amb) amb.style.opacity = cfg.ambientTintEnabled ? val.toFixed(2) : "0";
      updateConfigLive({ ...cfg, ambientTintOpacity: val });
    });

    document.getElementById("switch-seek-thumb")?.addEventListener("click", () => {
      updateConfigAndRender({ ...cfg, showSeekThumb: !cfg.showSeekThumb });
    });

    document.getElementById("switch-timestamps")?.addEventListener("click", () => {
      updateConfigAndRender({ ...cfg, showTimestamps: !cfg.showTimestamps });
    });

    document.getElementById("switch-volume-slider")?.addEventListener("click", () => {
      updateConfigAndRender({ ...cfg, showVolumeSlider: !cfg.showVolumeSlider });
    });

    bindSegmented("group-auto-minimize", (val) => {
      updateConfigAndRender({ ...cfg, autoMinimizeSecs: parseInt(val, 10) });
    });

    bindSegmented("group-spring-preset", (val) => {
      updateConfigAndRender({ ...cfg, springPreset: val as SpringPreset });
    });

    bindSegmented("group-eq-style", (val) => {
      updateConfigAndRender({ ...cfg, eqStyle: val as EqStyle });
    });

    document.getElementById("switch-startup")?.addEventListener("click", async () => {
      const next = !launchAtStartup;
      try {
        await invoke("set_launch_at_startup", { enable: next });
        launchAtStartup = next;
      } catch (err) {
        console.error("Failed to update startup setting:", err);
      }
      render();
    });

    document.getElementById("btn-check-updates")?.addEventListener("click", () => {
      void performUpdateCheck();
    });

    document.getElementById("btn-install-update")?.addEventListener("click", () => {
      void performInstallUpdate();
    });

    document.getElementById("switch-auto-updates")?.addEventListener("click", () => {
      updateConfigAndRender({ ...cfg, autoCheckUpdates: !cfg.autoCheckUpdates });
    });
  }

  invoke<boolean>("get_launch_at_startup")
    .then((enabled) => {
      if (typeof enabled === "boolean") {
        launchAtStartup = enabled;
        render();
      }
    })
    .catch(() => {});

  listen<UpdateProgress>("update-download-progress", (event) => {
    updateProgress = event.payload;
    if (updateStatus === "downloading") {
      const fill = document.getElementById("update-fill");
      const pct = document.getElementById("update-pct");
      if (fill) fill.style.width = `${updateProgress.percent}%`;
      if (pct) pct.textContent = `${updateProgress.percent}%`;
    }
  }).catch(() => {});

  listen("trigger-update-check", () => {
    void performUpdateCheck();
  }).catch(() => {});

  if (cfg.autoCheckUpdates) {
    void performUpdateCheck();
  }

  render();
});
