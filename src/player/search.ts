import { invoke } from "@tauri-apps/api/core";
import { renderIcon, renderSpinner } from "../core/icons";
import type { TrackMetadata } from "../core/audio";

export type SearchResult = TrackMetadata;

const RECENT_SEARCHES_KEY = "kitkat-recent-searches";
const MAX_RECENT_SEARCHES = 5;

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s): s is string => typeof s === "string" && s.trim().length > 0).slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function saveRecentSearch(query: string): void {
  const q = query.trim();
  if (!q) return;
  try {
    const existing = loadRecentSearches().filter((s) => s.toLowerCase() !== q.toLowerCase());
    existing.unshift(q);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(existing.slice(0, MAX_RECENT_SEARCHES)));
  } catch {
    // Ignore storage failures
  }
}

export class SearchManager {
  private timer: number | null = null;
  private currentQueryId = 0;
  private isSearchOpen = false;
  private inputEl: HTMLInputElement | null = null;
  private resultsEl: HTMLElement | null = null;
  private clearBtn: HTMLButtonElement | null = null;

  onTrackSelect?: (track: TrackMetadata) => void;
  onQueueAdd?: (track: TrackMetadata) => void;
  onSearchOpen?: () => void;
  onSearchClose?: () => void;

  close(): void {
    this.isSearchOpen = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  clearInput(): void {
    this.currentQueryId++;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.inputEl) this.inputEl.value = "";
    this.clearBtn?.classList.remove("visible");
    if (this.resultsEl) this.resultsEl.innerHTML = "";
    this.isSearchOpen = false;
  }

  setup(
    inputEl: HTMLInputElement,
    resultsContainer: HTMLElement,
    clearBtn?: HTMLButtonElement,
    searchBar?: HTMLElement
  ): void {
    this.inputEl = inputEl;
    this.resultsEl = resultsContainer;
    this.clearBtn = clearBtn ?? null;

    const triggerOpen = () => {
      if (!this.isSearchOpen) {
        this.isSearchOpen = true;
        this.onSearchOpen?.();
      }
      if (inputEl.value.trim().length === 0) {
        this.renderIdleState(resultsContainer, inputEl);
      }
    };

    searchBar?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.target !== clearBtn && !clearBtn?.contains(e.target as Node)) {
        if (document.activeElement === inputEl) {
          triggerOpen();
        } else {
          inputEl.focus();
        }
      }
    });

    inputEl.addEventListener("focus", () => {
      triggerOpen();
    });

    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const q = inputEl.value.trim();
        if (q.length > 0) {
          if (this.timer) clearTimeout(this.timer);
          void this.runSearch(q, resultsContainer);
        }
      }
    });

    inputEl.addEventListener("input", () => {
      const q = inputEl.value.trim();
      clearBtn?.classList.toggle("visible", q.length > 0);

      if (this.timer) clearTimeout(this.timer);

      if (q.length === 0) {
        this.currentQueryId++;
        this.renderIdleState(resultsContainer, inputEl);
        return;
      }

      if (!this.isSearchOpen) {
        this.isSearchOpen = true;
        this.onSearchOpen?.();
      }
      this.timer = window.setTimeout(() => void this.runSearch(q, resultsContainer), 250);
    });

    clearBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.clearInput();
      this.onSearchClose?.();
      inputEl.blur();
    });
  }

  private renderIdleState(container: HTMLElement, inputEl: HTMLInputElement): void {
    container.innerHTML = "";
    const recent = loadRecentSearches();
    const wrap = document.createElement("div");
    wrap.className = "drawer-empty-state";

    if (recent.length > 0) {
      const label = document.createElement("div");
      label.className = "recent-label";
      label.textContent = "Recent Searches";
      const chips = document.createElement("div");
      chips.className = "recent-chips";
      for (const term of recent) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "recent-chip";
        chip.textContent = term;
        chip.addEventListener("click", (e) => {
          e.stopPropagation();
          inputEl.value = term;
          this.clearBtn?.classList.add("visible");
          void this.runSearch(term, container);
        });
        chips.appendChild(chip);
      }
      wrap.append(label, chips);
    } else {
      const iconWrap = document.createElement("div");
      iconWrap.className = "drawer-empty-icon";
      iconWrap.innerHTML = renderIcon("search");
      const title = document.createElement("div");
      title.className = "drawer-empty-title";
      title.textContent = "Search music";
      const hint = document.createElement("div");
      hint.className = "drawer-empty-sub";
      hint.textContent = "Type a song or artist name";
      wrap.append(iconWrap, title, hint);
    }

    container.appendChild(wrap);
  }

  private renderLoading(container: HTMLElement, text: string): void {
    container.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "drawer-loading";
    wrap.innerHTML = renderSpinner("kk-spinner sky");
    const label = document.createElement("span");
    label.className = "drawer-empty-sub";
    label.textContent = text;
    wrap.appendChild(label);
    container.appendChild(wrap);
  }

  private async runSearch(query: string, container: HTMLElement): Promise<void> {
    const queryId = ++this.currentQueryId;
    this.renderLoading(container, "Searching...");

    try {
      const tracks = await invoke<TrackMetadata[]>("search_music", { query });
      if (queryId !== this.currentQueryId) return;

      saveRecentSearch(query);
      container.innerHTML = "";

      if (tracks.length === 0) {
        const empty = document.createElement("div");
        empty.className = "drawer-empty-state";
        const iconWrap = document.createElement("div");
        iconWrap.className = "drawer-empty-icon";
        iconWrap.innerHTML = renderIcon("search");
        const title = document.createElement("div");
        title.className = "drawer-empty-title";
        title.textContent = `No songs found for '${query}'`;
        const sub = document.createElement("div");
        sub.className = "drawer-empty-sub";
        sub.textContent = "Try a different keyword or artist";
        empty.append(iconWrap, title, sub);
        container.appendChild(empty);
        return;
      }

      for (const track of tracks) {
        const row = document.createElement("div");
        row.className = "search-item";
        row.addEventListener("click", (e) => {
          e.stopPropagation();
          this.onTrackSelect?.(track);
        });

        const thumbWrap = document.createElement("div");
        thumbWrap.className = "row-thumb-wrap";
        const fallback = document.createElement("div");
        fallback.className = "row-thumb-fallback";
        fallback.innerHTML = renderIcon("music");
        thumbWrap.appendChild(fallback);
        if (track.thumbnail_url && /^https?:\/\//i.test(track.thumbnail_url)) {
          const img = document.createElement("img");
          img.className = "row-thumb";
          img.src = track.thumbnail_url;
          img.alt = "";
          img.addEventListener("error", () => {
            img.style.display = "none";
          });
          thumbWrap.appendChild(img);
        }

        const meta = document.createElement("div");
        meta.className = "row-meta";
        const titleEl = document.createElement("div");
        titleEl.className = "row-title";
        titleEl.textContent = track.title;
        titleEl.title = track.title;
        const artistEl = document.createElement("div");
        artistEl.className = "row-artist";
        artistEl.textContent = track.uploader;
        meta.append(titleEl, artistEl);

        const trailing = document.createElement("div");
        trailing.className = "row-trailing";
        const dur = this.formatDuration(track.duration_secs ?? undefined);
        if (dur) {
          const durEl = document.createElement("span");
          durEl.className = "row-duration";
          durEl.textContent = dur;
          trailing.appendChild(durEl);
        }

        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "search-add-btn";
        addBtn.setAttribute("data-tooltip", "Add to queue");
        addBtn.setAttribute("data-tooltip-pos", "left");
        addBtn.setAttribute("aria-label", "Add to queue");
        addBtn.innerHTML = renderIcon("plus");
        addBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.onQueueAdd?.(track);
          addBtn.classList.add("added");
          addBtn.innerHTML = renderIcon("check");
          window.setTimeout(() => {
            addBtn.classList.remove("added");
            addBtn.innerHTML = renderIcon("plus");
          }, 900);
        });
        trailing.appendChild(addBtn);

        row.append(thumbWrap, meta, trailing);
        container.appendChild(row);
      }
    } catch {
      if (queryId !== this.currentQueryId) return;
      container.innerHTML = "";
      const alert = document.createElement("div");
      alert.className = "search-error-alert";
      const icon = document.createElement("span");
      icon.className = "search-error-icon";
      icon.innerHTML = renderIcon("wifiOff");
      const msg = document.createElement("span");
      msg.className = "search-error-text";
      msg.textContent = "Search failed. Check your connection.";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "btn-retry-pill";
      retry.textContent = "Retry";
      retry.addEventListener("click", (e) => {
        e.stopPropagation();
        void this.runSearch(query, container);
      });
      alert.append(icon, msg, retry);
      container.appendChild(alert);
    }
  }

  private formatDuration(secs?: number): string {
    if (!secs || Number.isNaN(secs) || secs <= 0) return "";
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  }
}
