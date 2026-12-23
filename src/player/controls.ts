import { renderIcon, renderSpinner, safeCssUrl } from "../core/icons";
import type { AudioEngine, AudioTrack, PlaybackState, QueueSnapshot } from "../core/audio";

export interface ControlsDisplayOptions {
  showSeekThumb: boolean;
  showTimestamps: boolean;
  showVolumeSlider: boolean;
  ambientTintEnabled: boolean;
}

export class PlayerControls {
  private isScrubbing = false;
  private showThumb = true;
  private ambientEnabled = true;
  private currentTrack: AudioTrack | null = null;
  private lastQueueSnap: QueueSnapshot | null = null;

  constructor(
    private readonly engine: AudioEngine,
    private readonly container: HTMLElement
  ) {}

  applyDisplayOptions(opts: ControlsDisplayOptions): void {
    this.showThumb = opts.showSeekThumb;
    this.ambientEnabled = opts.ambientTintEnabled;

    const timeCur = this.container.querySelector("#time-current") as HTMLElement | null;
    const timeTot = this.container.querySelector("#time-total") as HTMLElement | null;
    if (timeCur && timeTot) {
      const display = opts.showTimestamps ? "block" : "none";
      timeCur.style.display = display;
      timeTot.style.display = display;
    }

    const thumbDot = this.container.querySelector("#seekbar-thumb-dot") as HTMLElement | null;
    if (thumbDot) {
      thumbDot.classList.toggle("is-hidden", !this.showThumb);
    }

    const volGroup = this.container.querySelector(".vol-group") as HTMLElement | null;
    if (volGroup) {
      volGroup.style.display = opts.showVolumeSlider ? "flex" : "none";
    }

    this.syncAmbientGlow();
  }

  private syncAmbientGlow(): void {
    const glowEl = document.getElementById("island-ambient-glow");
    if (!glowEl) return;
    if (!this.ambientEnabled || !this.currentTrack?.thumbnailUrl) {
      glowEl.style.backgroundImage = "none";
      glowEl.classList.remove("has-art");
      return;
    }
    const safeUrl = safeCssUrl(this.currentTrack.thumbnailUrl);
    if (!safeUrl) {
      glowEl.style.backgroundImage = "none";
      glowEl.classList.remove("has-art");
      return;
    }
    glowEl.style.backgroundImage = safeUrl;
    glowEl.classList.add("has-art");
  }

  render(): void {
    const initialVol = this.engine.getVolume();

    this.container.innerHTML = `
      <div class="player-main">
        <div class="album-art-wrap has-placeholder" id="player-art-wrap">
          <img id="player-art" src="" alt="" style="display:none;" />
          <div id="art-placeholder">${renderIcon("music", "icon placeholder-music-icon")}</div>
        </div>
        <div class="player-details">
          <div class="details-header">
            <div class="track-text">
              <div class="track-title" id="track-title">KitKat Music</div>
              <div class="track-artist" id="track-artist">Search a song to start</div>
            </div>
          </div>
          <div class="seekbar-row" id="seekbar-row">
            <span class="time-label" id="time-current">0:00</span>
            <div class="seekbar-track-container">
              <div class="seekbar-track-bg"></div>
              <div class="seekbar-fill" id="seekbar-fill"></div>
              <div class="seekbar-thumb-dot" id="seekbar-thumb-dot"></div>
              <input type="range" id="scrubber" class="seekbar-input" min="0" max="100" step="0.1" value="0" aria-label="Seek position" />
            </div>
            <span class="time-label" id="time-total">0:00</span>
          </div>
          <div class="controls-bottom-row">
            <div class="transport-group">
              <button id="btn-prev" class="btn-transport" type="button" data-tooltip="Previous" aria-label="Previous Track" disabled>${renderIcon("skipBack")}</button>
              <button id="btn-play" class="btn-play-lime" type="button" data-tooltip="Play / Pause" aria-label="Play / Pause" disabled>${renderIcon("play")}</button>
              <button id="btn-next" class="btn-transport" type="button" data-tooltip="Next" aria-label="Next Track" disabled>${renderIcon("skipForward")}</button>
            </div>
            <div class="vol-group">
              <button id="btn-vol" class="btn-vol-icon" type="button" data-tooltip="Mute" aria-label="Mute / Unmute">${renderIcon(initialVol === 0 ? "volumeX" : "volume2")}</button>
              <input type="range" id="vol-slider" class="vol-slider" min="0" max="1" step="0.02" value="${initialVol}" aria-label="Volume" />
            </div>
          </div>
        </div>
      </div>
    `;

    const artImg = this.container.querySelector("#player-art") as HTMLImageElement;
    const placeholder = this.container.querySelector("#art-placeholder") as HTMLElement;
    const artWrap = this.container.querySelector("#player-art-wrap") as HTMLElement;
    artImg.addEventListener("error", () => {
      artImg.style.display = "none";
      placeholder.style.display = "flex";
      artWrap.classList.add("has-placeholder");
    });

    const playBtn = this.container.querySelector("#btn-play") as HTMLButtonElement;
    const prevBtn = this.container.querySelector("#btn-prev") as HTMLButtonElement;
    const nextBtn = this.container.querySelector("#btn-next") as HTMLButtonElement;

    playBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.engine.togglePlayPause();
    });
    prevBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      void this.engine.playPrev();
    });
    nextBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      void this.engine.playNext(true);
    });

    const scrubber = this.container.querySelector("#scrubber") as HTMLInputElement;
    const seekbarFill = this.container.querySelector("#seekbar-fill") as HTMLElement;
    const thumbDot = this.container.querySelector("#seekbar-thumb-dot") as HTMLElement;
    const timeCur = this.container.querySelector("#time-current") as HTMLElement;
    const timeTot = this.container.querySelector("#time-total") as HTMLElement;
    const seekbarRow = this.container.querySelector("#seekbar-row") as HTMLElement;

    const updateSeekbar = (pct: number) => {
      const clamped = Math.max(0, Math.min(100, pct));
      seekbarFill.style.width = `${clamped}%`;
      thumbDot.style.left = `clamp(6px, ${clamped}%, calc(100% - 6px))`;
    };
    updateSeekbar(0);

    const commitSeek = () => {
      if (!this.isScrubbing) return;
      this.isScrubbing = false;
      seekbarRow.classList.remove("is-scrubbing");
      const dur = Number.isFinite(this.engine.audio.duration) ? this.engine.audio.duration : 0;
      const targetTime = (parseFloat(scrubber.value) / 100) * dur;
      this.engine.seek(targetTime);
    };

    scrubber.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      this.isScrubbing = true;
      seekbarRow.classList.add("is-scrubbing");
    });
    scrubber.addEventListener("pointerup", commitSeek);
    scrubber.addEventListener("change", commitSeek);
    scrubber.addEventListener("click", (e) => e.stopPropagation());
    window.addEventListener("pointerup", () => {
      if (this.isScrubbing) commitSeek();
    });
    scrubber.addEventListener("input", () => {
      const val = parseFloat(scrubber.value);
      updateSeekbar(val);
      const dur = Number.isFinite(this.engine.audio.duration) ? this.engine.audio.duration : 0;
      timeCur.textContent = this.formatTime((val / 100) * dur);
    });

    const volSlider = this.container.querySelector("#vol-slider") as HTMLInputElement;
    const volBtn = this.container.querySelector("#btn-vol") as HTMLButtonElement;
    let lastNonZeroVol = initialVol > 0 ? initialVol : 0.85;

    const updateVolTrack = (val: number) => {
      const pct = Math.round(val * 100);
      volSlider.style.background = `linear-gradient(to right, var(--color-primary) ${pct}%, rgba(18, 43, 64, 0.14) ${pct}%)`;
    };
    updateVolTrack(initialVol);

    volSlider.addEventListener("click", (e) => e.stopPropagation());
    volSlider.addEventListener("input", () => {
      const val = parseFloat(volSlider.value);
      if (val > 0) lastNonZeroVol = val;
      this.engine.setVolume(val);
      updateVolTrack(val);
      volBtn.innerHTML = renderIcon(val === 0 ? "volumeX" : "volume2");
    });
    volBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (this.engine.getVolume() > 0) {
        lastNonZeroVol = this.engine.getVolume();
        this.engine.setVolume(0);
        volSlider.value = "0";
        updateVolTrack(0);
        volBtn.innerHTML = renderIcon("volumeX");
      } else {
        this.engine.setVolume(lastNonZeroVol);
        volSlider.value = String(lastNonZeroVol);
        updateVolTrack(lastNonZeroVol);
        volBtn.innerHTML = renderIcon("volume2");
      }
    });

    this.engine.addStateListener((state) => {
      this.syncPlaybackUI(state);
      if (state === "idle" && !this.isScrubbing && !this.engine.currentTrack) {
        scrubber.value = "0";
        updateSeekbar(0);
        timeCur.textContent = "0:00";
        timeTot.textContent = "0:00";
      }
    });

    this.engine.addTrackListener((track) => {
      this.updateTrackInfo(track);
      this.syncTransportButtons();
    });

    this.engine.addQueueListener((snap) => {
      this.lastQueueSnap = snap;
      this.syncTransportButtons();
    });

    this.engine.addErrorListener((msg) => {
      const artistEl = this.container.querySelector("#track-artist");
      if (!artistEl) return;
      if (msg) {
        artistEl.textContent = msg;
        artistEl.classList.add("is-error");
      } else {
        artistEl.classList.remove("is-error");
        artistEl.textContent = this.currentTrack?.artist || "Search a song to start";
      }
    });

    this.engine.addTimeListener((current, duration) => {
      if (!this.isScrubbing && duration > 0) {
        const pct = (current / duration) * 100;
        scrubber.value = pct.toFixed(2);
        updateSeekbar(pct);
        timeCur.textContent = this.formatTime(current);
        timeTot.textContent = this.formatTime(duration);
      }
    });
  }

  private syncPlaybackUI(state: PlaybackState): void {
    const playBtn = this.container.querySelector("#btn-play") as HTMLButtonElement | null;
    const artWrap = this.container.querySelector("#player-art-wrap");
    if (playBtn) {
      if (state === "buffering") {
        playBtn.innerHTML = renderSpinner("kk-spinner forest");
      } else {
        playBtn.innerHTML = renderIcon(state === "playing" ? "pause" : "play");
      }
    }
    artWrap?.classList.toggle("is-playing", state === "playing");
    this.syncTransportButtons();
  }

  private syncTransportButtons(): void {
    const playBtn = this.container.querySelector("#btn-play") as HTMLButtonElement | null;
    const prevBtn = this.container.querySelector("#btn-prev") as HTMLButtonElement | null;
    const nextBtn = this.container.querySelector("#btn-next") as HTMLButtonElement | null;
    const hasTrack = Boolean(this.currentTrack);

    if (playBtn) playBtn.disabled = !hasTrack;
    if (prevBtn) prevBtn.disabled = !hasTrack;

    if (nextBtn) {
      if (!hasTrack) {
        nextBtn.disabled = true;
      } else if (this.lastQueueSnap) {
        const hasNext =
          this.lastQueueSnap.currentIndex + 1 < this.lastQueueSnap.queue.length ||
          this.lastQueueSnap.repeatMode !== "off" ||
          (this.lastQueueSnap.shuffle && this.lastQueueSnap.queue.length > 1);
        nextBtn.disabled = !hasNext;
      } else {
        nextBtn.disabled = true;
      }
    }
  }

  updateTrackInfo(track: AudioTrack | null): void {
    this.currentTrack = track;
    const titleEl = this.container.querySelector("#track-title");
    const artistEl = this.container.querySelector("#track-artist");
    const artImg = this.container.querySelector("#player-art") as HTMLImageElement | null;
    const placeholder = this.container.querySelector("#art-placeholder") as HTMLElement | null;
    const artWrap = this.container.querySelector("#player-art-wrap");

    if (!track) {
      if (titleEl) titleEl.textContent = "KitKat Music";
      if (artistEl) {
        artistEl.classList.remove("is-error");
        artistEl.textContent = "Search a song to start";
      }
      if (artImg) artImg.style.display = "none";
      if (placeholder) placeholder.style.display = "flex";
      artWrap?.classList.add("has-placeholder");
      this.syncAmbientGlow();
      return;
    }

    if (titleEl) titleEl.textContent = track.title;
    if (artistEl) {
      artistEl.classList.remove("is-error");
      artistEl.textContent = track.artist;
    }
    if (artImg) {
      if (track.thumbnailUrl && /^https?:\/\//i.test(track.thumbnailUrl)) {
        artImg.src = track.thumbnailUrl;
        artImg.style.display = "block";
        if (placeholder) placeholder.style.display = "none";
        artWrap?.classList.remove("has-placeholder");
      } else {
        artImg.style.display = "none";
        if (placeholder) placeholder.style.display = "flex";
        artWrap?.classList.add("has-placeholder");
      }
    }

    this.syncAmbientGlow();
  }

  private formatTime(secs: number): string {
    if (!Number.isFinite(secs) || secs < 0) return "0:00";
    const totalSecs = Math.floor(secs);
    const h = Math.floor(totalSecs / 3600);
    const m = Math.floor((totalSecs % 3600) / 60);
    const s = totalSecs % 60;
    const sStr = s < 10 ? `0${s}` : `${s}`;
    if (h > 0) {
      const mStr = m < 10 ? `0${m}` : `${m}`;
      return `${h}:${mStr}:${sStr}`;
    }
    return `${m}:${sStr}`;
  }
}
