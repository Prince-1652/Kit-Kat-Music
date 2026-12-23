import { AudioEngine } from "./core/audio";
import { setupMediaSession, updateMediaMetadata } from "./core/media_session";
import { IslandFSM } from "./island/fsm";
import { IslandView } from "./island/view";
import { SearchManager } from "./player/search";
import { QueueDrawer } from "./player/queue";
import { PlayerControls, type ControlsDisplayOptions } from "./player/controls";
import { renderIcon, safeCssUrl } from "./core/icons";
import {
  loadConfig,
  applyThemeToDOM,
  listenForConfigUpdates,
  type AppConfig,
} from "./core/config";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

function mapDisplayOptions(cfg: AppConfig): ControlsDisplayOptions {
  return {
    showSeekThumb: cfg.showSeekThumb,
    showTimestamps: cfg.showTimestamps,
    showVolumeSlider: cfg.showVolumeSlider,
    ambientTintEnabled: cfg.ambientTintEnabled,
  };
}

window.addEventListener("DOMContentLoaded", () => {
  const island = document.getElementById("island")!;
  const pill = document.getElementById("island-pill")!;
  const panel = document.getElementById("island-panel")!;

  let currentConfig: AppConfig = loadConfig();
  applyThemeToDOM(currentConfig);

  const engine = new AudioEngine();
  const fsm = new IslandFSM();
  const view = new IslandView(island);
  view.updatePhysics(currentConfig.springPreset);
  view.setPanelWidth(currentConfig.panelWidth);

  setupMediaSession(engine);

  let disappearTimer: number | null = null;

  function clearDisappear() {
    if (disappearTimer) {
      clearTimeout(disappearTimer);
      disappearTimer = null;
    }
  }

  function scheduleDisappear() {
    clearDisappear();
    if (currentConfig.autoMinimizeSecs <= 0) return;
    disappearTimer = window.setTimeout(() => {
      fsm.hide();
    }, currentConfig.autoMinimizeSecs * 1000);
  }

  const searchManager = new SearchManager();
  const queueDrawer = new QueueDrawer(engine);

  function handleCollapse() {
    if (
      fsm.mode === "panel" ||
      fsm.mode === "panel-search" ||
      fsm.mode === "panel-queue"
    ) {
      searchManager.close();
      (document.getElementById("search-input") as HTMLInputElement | null)?.blur();
      fsm.collapse();
      scheduleDisappear();
    }
  }

  // Render Pill content
  pill.innerHTML = `
    <div class="pill-thumb is-placeholder" id="pill-thumb">${renderIcon("music")}</div>
    <div class="pill-title" id="pill-title">KitKat Music</div>
    <div class="pill-eq" id="pill-eq">
      <span class="bar"></span><span class="bar"></span>
      <span class="bar"></span><span class="bar"></span>
    </div>
  `;

  function updatePillEqDom(style: "bars" | "wave" | "pulse" | "off") {
    const pillEq = document.getElementById("pill-eq");
    const pillThumb = document.getElementById("pill-thumb");
    if (!pillEq) return;

    if (style === "off") {
      pillEq.style.display = "none";
      pillThumb?.classList.remove("has-pulse");
      return;
    }

    pillEq.style.display = "flex";
    pillEq.className = `pill-eq style-${style}`;

    if (style === "pulse") {
      pillThumb?.classList.add("has-pulse");
      pillEq.innerHTML = `<span class="pulse-orb"></span>`;
    } else {
      pillThumb?.classList.remove("has-pulse");
      pillEq.innerHTML = `
        <span class="bar"></span><span class="bar"></span>
        <span class="bar"></span><span class="bar"></span>
      `;
    }
  }

  updatePillEqDom(currentConfig.eqStyle);

  // Render Panel content: Header Search + Queue Button + Settings Button + Drawers + Player
  panel.innerHTML = `
    <div class="panel-header">
      <div class="search-bar">
        ${renderIcon("search", "icon search-leading-icon")}
        <input type="text" id="search-input" placeholder="Search songs..." autocomplete="off" spellcheck="false" />
        <button id="btn-clear" class="btn-clear" type="button" data-tooltip="Clear" data-tooltip-pos="bottom" aria-label="Clear search">${renderIcon("x")}</button>
      </div>
      <button id="btn-queue-header" class="btn-header-circle" type="button" data-tooltip="Up Next" data-tooltip-pos="bottom" aria-label="Up Next Queue">
        ${renderIcon("queue")}
        <span id="queue-count-badge" class="queue-count-badge" style="display:none;">0</span>
      </button>
      <button id="btn-settings-header" class="btn-header-circle" type="button" data-tooltip="Settings" data-tooltip-pos="bottom" aria-label="Settings">
        ${renderIcon("settings")}
      </button>
    </div>
    <div id="search-results" class="search-results"></div>
    <div id="queue-drawer" class="queue-drawer"></div>
    <div id="player-controls-container"></div>
  `;

  const btnQueue = panel.querySelector("#btn-queue-header") as HTMLButtonElement;
  const queueBadge = panel.querySelector("#queue-count-badge") as HTMLElement;
  const btnSettings = panel.querySelector("#btn-settings-header") as HTMLButtonElement;
  const searchInput = panel.querySelector("#search-input") as HTMLInputElement;
  const searchResults = panel.querySelector("#search-results") as HTMLElement;
  const searchBar = panel.querySelector(".search-bar") as HTMLElement;
  const clearBtn = panel.querySelector("#btn-clear") as HTMLButtonElement;
  const queueContainer = panel.querySelector("#queue-drawer") as HTMLElement;
  const playerContainer = panel.querySelector("#player-controls-container") as HTMLElement;

  const controls = new PlayerControls(engine, playerContainer);
  controls.render();
  controls.applyDisplayOptions(mapDisplayOptions(currentConfig));
  queueDrawer.setup(queueContainer);
  searchManager.setup(searchInput, searchResults, clearBtn, searchBar);

  btnQueue.addEventListener("click", (e) => {
    e.stopPropagation();
    clearDisappear();
    if (fsm.mode === "panel-queue") {
      fsm.closeQueue();
    } else {
      searchManager.close();
      fsm.openQueue();
    }
  });

  btnSettings.addEventListener("click", (e) => {
    e.stopPropagation();
    invoke("open_settings").catch((err) => console.error("Failed to open settings:", err));
  });

  fsm.onChange = (mode) => {
    view.setMode(mode);
    btnQueue.classList.toggle("is-active", mode === "panel-queue");
    syncEqLoop();
    if (mode !== "panel-search") {
      searchManager.close();
    }
    if (mode === "pill") {
      scheduleDisappear();
    } else {
      clearDisappear();
    }
  };
  view.setMode(fsm.mode);

  // Mouse hover over island wakes or cancels disappear
  island.addEventListener("mouseenter", () => {
    clearDisappear();
    if (fsm.mode === "hidden") {
      fsm.expand();
    }
  });

  island.addEventListener("mouseleave", () => {
    if (fsm.mode === "pill") {
      scheduleDisappear();
    }
  });

  island.addEventListener("click", () => {
    clearDisappear();
    if (fsm.mode === "hidden" || fsm.mode === "pill") {
      fsm.expand();
    }
  });

  window.addEventListener("blur", () => {
    handleCollapse();
  });

  try {
    void listen("click-outside", () => {
      handleCollapse();
    });
    void listen("tray-toggle", () => {
      if (fsm.mode === "hidden") {
        fsm.expand();
      } else {
        fsm.hide();
      }
    });
    void listen("tray-open", () => {
      fsm.expand();
    });
  } catch {
    // Ignore if running outside Tauri
  }

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (fsm.mode === "panel-search") {
        searchManager.close();
        searchInput.blur();
        fsm.collapseSearch();
      } else if (fsm.mode === "panel-queue") {
        fsm.closeQueue();
      } else {
        handleCollapse();
      }
      return;
    }

    if (e.key === " ") {
      const tag = (document.activeElement?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
      if (fsm.mode === "panel" || fsm.mode === "panel-queue") {
        e.preventDefault();
        engine.togglePlayPause();
      }
    }
  });

  listenForConfigUpdates((newCfg) => {
    currentConfig = newCfg;
    applyThemeToDOM(newCfg);
    view.updatePhysics(newCfg.springPreset);
    view.setPanelWidth(newCfg.panelWidth);
    controls.applyDisplayOptions(mapDisplayOptions(newCfg));
    updatePillEqDom(newCfg.eqStyle);
  });

  searchManager.onSearchOpen = () => {
    fsm.openSearch();
  };

  searchManager.onSearchClose = () => {
    fsm.collapseSearch();
  };

  searchManager.onTrackSelect = (track) => {
    fsm.collapseSearch();
    searchManager.clearInput();
    void engine.playTrackFromSearch(track).catch((err) => {
      console.error("Track play failed:", err);
    });
  };

  searchManager.onQueueAdd = (track) => {
    engine.addToQueue(track);
  };

  // Sync pill & media session with active track
  engine.addTrackListener((track) => {
    updateMediaMetadata(track);
    const pillTitle = document.getElementById("pill-title");
    const pillThumb = document.getElementById("pill-thumb");
    if (!track) {
      if (pillTitle) pillTitle.textContent = "KitKat Music";
      if (pillThumb) {
        pillThumb.style.backgroundImage = "none";
        pillThumb.innerHTML = renderIcon("music");
        pillThumb.classList.add("is-placeholder");
      }
      return;
    }
    if (pillTitle) pillTitle.textContent = `${track.title} - ${track.artist}`;
    if (pillThumb) {
      const safeUrl = safeCssUrl(track.thumbnailUrl);
      if (safeUrl) {
        pillThumb.innerHTML = "";
        pillThumb.style.backgroundImage = safeUrl;
        pillThumb.classList.remove("is-placeholder");
      } else {
        pillThumb.style.backgroundImage = "none";
        pillThumb.innerHTML = renderIcon("music");
        pillThumb.classList.add("is-placeholder");
      }
    }
  });

  engine.addQueueListener((snap) => {
    const upcoming =
      snap.currentIndex >= 0
        ? Math.max(0, snap.queue.length - snap.currentIndex - 1)
        : snap.queue.length;
    if (upcoming > 0) {
      queueBadge.textContent = upcoming > 9 ? "9+" : String(upcoming);
      queueBadge.style.display = "flex";
    } else {
      queueBadge.style.display = "none";
    }
  });

  engine.addStateListener((state) => {
    fsm.setPlaying(state === "playing" || state === "buffering");
    syncEqLoop();
  });

  engine.addEndedListener(() => {
    scheduleDisappear();
  });

  // Real Web Audio AnalyserNode visualizer loop for Pill
  let eqRafId: number | null = null;

  function runEqLoop(time: number) {
    if (fsm.mode === "pill" && engine.state === "playing") {
      const style = currentConfig.eqStyle;
      if (style === "bars") {
        const bars = engine.getFrequencyBars(4);
        const barEls = pill.querySelectorAll<HTMLElement>(".bar");
        for (let i = 0; i < barEls.length && i < bars.length; i++) {
          barEls[i].style.transform = `scaleY(${bars[i]})`;
        }
      } else if (style === "wave") {
        const bars = engine.getFrequencyBars(4);
        const avg = (bars[0] + bars[1] + bars[2] + bars[3]) / 4;
        const barEls = pill.querySelectorAll<HTMLElement>(".bar");
        for (let i = 0; i < barEls.length; i++) {
          const waveFactor = 0.35 + 0.65 * Math.sin(time * 0.007 + i * 1.3);
          const scale = Math.max(0.16, Math.min(1.0, (avg * 0.75 + 0.25) * waveFactor));
          barEls[i].style.transform = `scaleY(${scale})`;
        }
      } else if (style === "pulse") {
        const bars = engine.getFrequencyBars(4);
        const bass = bars[0] || 0.35;
        const orb = pill.querySelector<HTMLElement>(".pulse-orb");
        if (orb) {
          orb.style.transform = `scale(${0.75 + bass * 0.55})`;
          orb.style.opacity = `${0.5 + bass * 0.5}`;
        }
      }
      eqRafId = requestAnimationFrame(runEqLoop);
    } else {
      resetEqVisuals();
    }
  }

  function resetEqVisuals() {
    if (eqRafId !== null) {
      cancelAnimationFrame(eqRafId);
      eqRafId = null;
    }
    const barEls = pill.querySelectorAll<HTMLElement>(".bar");
    for (let i = 0; i < barEls.length; i++) {
      barEls[i].style.transform = "scaleY(0.18)";
    }
    const orb = pill.querySelector<HTMLElement>(".pulse-orb");
    if (orb) {
      orb.style.transform = "scale(0.8)";
      orb.style.opacity = "0.45";
    }
  }

  function syncEqLoop() {
    if (fsm.mode === "pill" && engine.state === "playing" && currentConfig.eqStyle !== "off") {
      if (eqRafId === null) {
        eqRafId = requestAnimationFrame(runEqLoop);
      }
    } else {
      resetEqVisuals();
    }
  }
});
