import { emit, listen } from "@tauri-apps/api/event";

export type PanelWidthPreset = "compact" | "default" | "wide";
export type SpringPreset = "snappy" | "balanced" | "gentle";
export type EqStyle = "bars" | "wave" | "pulse" | "off";
export type ThemeMode = "light" | "dark";

export interface AppConfig {
  themeMode: ThemeMode;
  panelWidth: PanelWidthPreset;
  artCornerRadius: number; // 12..22
  ambientTintEnabled: boolean;
  ambientTintOpacity: number; // 0..0.20
  showSeekThumb: boolean;
  showTimestamps: boolean;
  showVolumeSlider: boolean;
  autoMinimizeSecs: number; // 0 | 3 | 5 | 8 | 12
  springPreset: SpringPreset;
  eqStyle: EqStyle;
  autoCheckUpdates: boolean;
}

export const DEFAULT_CONFIG: AppConfig = {
  themeMode: "light",
  panelWidth: "default",
  artCornerRadius: 16,
  ambientTintEnabled: true,
  ambientTintOpacity: 0.12,
  showSeekThumb: true,
  showTimestamps: true,
  showVolumeSlider: true,
  autoMinimizeSecs: 5,
  springPreset: "balanced",
  eqStyle: "bars",
  autoCheckUpdates: true,
};

const STORAGE_KEY = "kitkat-desktop-config";

const VALID_THEMES: ThemeMode[] = ["light", "dark"];
const VALID_PANEL_WIDTHS: PanelWidthPreset[] = ["compact", "default", "wide"];
const VALID_SPRINGS: SpringPreset[] = ["snappy", "balanced", "gentle"];
const VALID_EQ: EqStyle[] = ["bars", "wave", "pulse", "off"];
const VALID_AUTO_MINIMIZE = [0, 3, 5, 8, 12];

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function sanitizeConfig(raw: unknown): AppConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const island =
    obj.island && typeof obj.island === "object" && !Array.isArray(obj.island)
      ? (obj.island as Record<string, unknown>)
      : null;

  const themeMode: ThemeMode = VALID_THEMES.includes(obj.themeMode as ThemeMode)
    ? (obj.themeMode as ThemeMode)
    : DEFAULT_CONFIG.themeMode;

  const panelWidthRaw = obj.panelWidth;
  const panelWidth: PanelWidthPreset = VALID_PANEL_WIDTHS.includes(
    panelWidthRaw as PanelWidthPreset
  )
    ? (panelWidthRaw as PanelWidthPreset)
    : DEFAULT_CONFIG.panelWidth;

  const artCornerRadius =
    typeof obj.artCornerRadius === "number" && Number.isFinite(obj.artCornerRadius)
      ? Math.round(clamp(obj.artCornerRadius, 12, 22))
      : DEFAULT_CONFIG.artCornerRadius;

  const ambientTintEnabled =
    typeof obj.ambientTintEnabled === "boolean"
      ? obj.ambientTintEnabled
      : typeof island?.albumCoverBgBlur === "boolean"
      ? island.albumCoverBgBlur
      : DEFAULT_CONFIG.ambientTintEnabled;

  const ambientTintOpacity =
    typeof obj.ambientTintOpacity === "number" && Number.isFinite(obj.ambientTintOpacity)
      ? clamp(obj.ambientTintOpacity, 0, 0.2)
      : DEFAULT_CONFIG.ambientTintOpacity;

  const showSeekThumb =
    typeof obj.showSeekThumb === "boolean" ? obj.showSeekThumb : DEFAULT_CONFIG.showSeekThumb;

  const showTimestamps =
    typeof obj.showTimestamps === "boolean" ? obj.showTimestamps : DEFAULT_CONFIG.showTimestamps;

  const showVolumeSlider =
    typeof obj.showVolumeSlider === "boolean"
      ? obj.showVolumeSlider
      : typeof island?.showVolumeControl === "boolean"
      ? island.showVolumeControl
      : DEFAULT_CONFIG.showVolumeSlider;

  const autoMinimizeSecs =
    typeof obj.autoMinimizeSecs === "number" && VALID_AUTO_MINIMIZE.includes(obj.autoMinimizeSecs)
      ? obj.autoMinimizeSecs
      : DEFAULT_CONFIG.autoMinimizeSecs;

  const springCandidate = obj.springPreset ?? island?.springSpeed;
  const springPreset: SpringPreset = VALID_SPRINGS.includes(springCandidate as SpringPreset)
    ? (springCandidate as SpringPreset)
    : DEFAULT_CONFIG.springPreset;

  const eqCandidate = obj.eqStyle ?? island?.eqStyle;
  const eqStyle: EqStyle = VALID_EQ.includes(eqCandidate as EqStyle)
    ? (eqCandidate as EqStyle)
    : DEFAULT_CONFIG.eqStyle;

  const autoCheckUpdates =
    typeof obj.autoCheckUpdates === "boolean"
      ? obj.autoCheckUpdates
      : typeof island?.autoCheckUpdates === "boolean"
      ? island.autoCheckUpdates
      : DEFAULT_CONFIG.autoCheckUpdates;

  return {
    themeMode,
    panelWidth,
    artCornerRadius,
    ambientTintEnabled,
    ambientTintOpacity,
    showSeekThumb,
    showTimestamps,
    showVolumeSlider,
    autoMinimizeSecs,
    springPreset,
    eqStyle,
    autoCheckUpdates,
  };
}

export function loadConfig(): AppConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    return sanitizeConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveConfig(cfg: AppConfig): void {
  const clean = sanitizeConfig(cfg);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    window.dispatchEvent(new CustomEvent("kitkat-config-changed", { detail: clean }));
    emit("config-updated", clean).catch(() => {});
  } catch (err) {
    console.error("Failed to save config:", err);
  }
}

export function applyThemeToDOM(cfg: AppConfig, root: HTMLElement = document.documentElement): void {
  root.dataset.theme = cfg.themeMode === "dark" ? "dark" : "light";
  const widthPx =
    cfg.panelWidth === "compact" ? 540 : cfg.panelWidth === "wide" ? 640 : 580;
  root.style.setProperty("--kk-panel-width", `${widthPx}px`);
  root.style.setProperty("--kk-art-radius", `${clamp(cfg.artCornerRadius, 12, 22)}px`);
  root.style.setProperty(
    "--kk-ambient-opacity",
    `${cfg.ambientTintEnabled ? clamp(cfg.ambientTintOpacity, 0, 0.2).toFixed(2) : "0"}`
  );
}

export function listenForConfigUpdates(callback: (cfg: AppConfig) => void): () => void {
  const localHandler = (e: Event) => {
    callback(sanitizeConfig((e as CustomEvent<AppConfig>).detail));
  };
  window.addEventListener("kitkat-config-changed", localHandler);

  let unlistenTauri: (() => void) | null = null;
  listen<AppConfig>("config-updated", (event) => {
    callback(sanitizeConfig(event.payload));
  })
    .then((unlisten) => {
      unlistenTauri = unlisten;
    })
    .catch(() => {});

  return () => {
    window.removeEventListener("kitkat-config-changed", localHandler);
    unlistenTauri?.();
  };
}
