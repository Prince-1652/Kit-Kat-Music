import { renderIcon } from "../core/icons";
import type { AudioEngine, QueueSnapshot } from "../core/audio";

export class QueueDrawer {
  private container: HTMLElement | null = null;

  constructor(private readonly engine: AudioEngine) {}

  setup(container: HTMLElement): void {
    this.container = container;
    this.render(this.engine.getQueueSnapshot());
    this.engine.addQueueListener((snap) => this.render(snap));
  }

  private render(snap: QueueSnapshot): void {
    const el = this.container;
    if (!el) return;

    el.innerHTML = "";

    const header = document.createElement("div");
    header.className = "queue-header";

    const label = document.createElement("span");
    label.className = "queue-title";
    label.textContent = "Up Next";

    const actions = document.createElement("div");
    actions.className = "queue-actions";

    const shuffleBtn = document.createElement("button");
    shuffleBtn.type = "button";
    shuffleBtn.className = `queue-toggle-btn${snap.shuffle ? " active" : ""}`;
    shuffleBtn.setAttribute("data-tooltip", snap.shuffle ? "Shuffle on" : "Shuffle off");
    shuffleBtn.setAttribute("data-tooltip-pos", "bottom");
    shuffleBtn.setAttribute("aria-label", snap.shuffle ? "Shuffle on" : "Shuffle off");
    shuffleBtn.innerHTML = `${renderIcon("shuffle", "icon")}`;
    const shuffleSpan = document.createElement("span");
    shuffleSpan.textContent = "Shuffle";
    shuffleBtn.appendChild(shuffleSpan);
    shuffleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.engine.toggleShuffle();
    });

    const repeatBtn = document.createElement("button");
    repeatBtn.type = "button";
    repeatBtn.className = `queue-toggle-btn${snap.repeatMode !== "off" ? " active" : ""}`;
    repeatBtn.setAttribute("data-tooltip", `Repeat: ${snap.repeatMode}`);
    repeatBtn.setAttribute("data-tooltip-pos", "bottom");
    repeatBtn.setAttribute("aria-label", `Repeat: ${snap.repeatMode}`);
    repeatBtn.innerHTML = `${renderIcon(snap.repeatMode === "one" ? "repeat1" : "repeat", "icon")}`;
    const repeatSpan = document.createElement("span");
    repeatSpan.textContent =
      snap.repeatMode === "one" ? "One" : snap.repeatMode === "all" ? "All" : "Repeat";
    repeatBtn.appendChild(repeatSpan);
    repeatBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.engine.cycleRepeatMode();
    });

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "queue-clear-btn";
    clearBtn.textContent = "Clear";
    clearBtn.disabled = snap.queue.length <= (snap.currentIndex >= 0 ? 1 : 0);
    clearBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.engine.clearUpcoming();
    });

    actions.append(shuffleBtn, repeatBtn, clearBtn);
    header.append(label, actions);
    el.appendChild(header);

    const list = document.createElement("div");
    list.className = "queue-list";

    if (snap.queue.length === 0) {
      const empty = document.createElement("div");
      empty.className = "drawer-empty-state";
      const iconWrap = document.createElement("div");
      iconWrap.className = "drawer-empty-icon";
      iconWrap.innerHTML = renderIcon("queue");
      const emptyTitle = document.createElement("div");
      emptyTitle.className = "drawer-empty-title";
      emptyTitle.textContent = "Queue is empty";
      const emptySub = document.createElement("div");
      emptySub.className = "drawer-empty-sub";
      emptySub.textContent = "Play a song or tap + in search";
      empty.append(iconWrap, emptyTitle, emptySub);
      list.appendChild(empty);
      el.appendChild(list);
      return;
    }

    snap.queue.forEach((track, idx) => {
      const row = document.createElement("div");
      const isActive = idx === snap.currentIndex;
      row.className = `queue-item${isActive ? " is-active" : ""}`;
      row.addEventListener("click", (e) => {
        e.stopPropagation();
        void this.engine.jumpToQueueIndex(idx);
      });

      const dot = document.createElement("span");
      dot.className = "queue-active-dot";

      const thumbWrap = document.createElement("div");
      thumbWrap.className = "row-thumb-wrap";
      const fallback = document.createElement("div");
      fallback.className = "row-thumb-fallback";
      fallback.innerHTML = renderIcon("music");
      thumbWrap.appendChild(fallback);
      if (track.thumbnailUrl && /^https?:\/\//i.test(track.thumbnailUrl)) {
        const img = document.createElement("img");
        img.className = "row-thumb";
        img.src = track.thumbnailUrl;
        img.alt = "";
        img.addEventListener("error", () => {
          img.style.display = "none";
        });
        thumbWrap.appendChild(img);
      }

      const meta = document.createElement("div");
      meta.className = "row-meta";
      const title = document.createElement("div");
      title.className = "row-title";
      title.textContent = track.title;
      title.title = track.title;
      const artist = document.createElement("div");
      artist.className = "row-artist";
      artist.textContent = track.artist;
      meta.append(title, artist);

      const trailing = document.createElement("div");
      trailing.className = "row-trailing";
      const dur = formatDuration(track.durationSecs);
      if (dur) {
        const durEl = document.createElement("span");
        durEl.className = "row-duration";
        durEl.textContent = dur;
        trailing.appendChild(durEl);
      }

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "queue-remove-btn";
      removeBtn.setAttribute("data-tooltip", "Remove");
      removeBtn.setAttribute("data-tooltip-pos", "left");
      removeBtn.setAttribute("aria-label", "Remove from queue");
      removeBtn.innerHTML = renderIcon("x");
      removeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.engine.removeFromQueue(idx);
      });
      trailing.appendChild(removeBtn);

      row.append(dot, thumbWrap, meta, trailing);
      list.appendChild(row);
    });

    el.appendChild(list);
  }
}

function formatDuration(secs?: number): string {
  if (!secs || Number.isNaN(secs) || secs <= 0) return "";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}
