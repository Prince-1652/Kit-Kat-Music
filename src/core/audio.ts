import { invoke } from "@tauri-apps/api/core";

export interface TrackMetadata {
  id: string;
  title: string;
  uploader: string;
  duration_secs?: number | null;
  thumbnail_url?: string | null;
}

interface StreamPayload {
  stream_url: string;
  title: string;
  artist: string;
  thumbnail_url?: string | null;
  duration_secs?: number | null;
}

export interface AudioTrack {
  id: string;
  title: string;
  artist: string;
  thumbnailUrl?: string;
  durationSecs?: number;
  streamUrl: string;
}

export type PlaybackState = "idle" | "buffering" | "playing" | "paused" | "error";
export type RepeatMode = "off" | "all" | "one";

export interface QueueSnapshot {
  queue: AudioTrack[];
  currentIndex: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
}

const VOLUME_STORAGE_KEY = "kitkat-volume";
const DEFAULT_VOLUME = 0.85;
const MAX_CONSECUTIVE_SKIPS = 2;

function loadPersistedVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw === null) return DEFAULT_VOLUME;
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_VOLUME;
    return Math.max(0, Math.min(1, parsed));
  } catch {
    return DEFAULT_VOLUME;
  }
}

export class AudioEngine {
  readonly audio = new Audio();
  currentTrack: AudioTrack | null = null;
  state: PlaybackState = "idle";
  statusMessage: string | null = null;

  queue: AudioTrack[] = [];
  currentIndex = -1;
  shuffle = false;
  repeatMode: RepeatMode = "off";

  private prefetchedId: string | null = null;
  private playRequestSeq = 0;
  private consecutiveSkips = 0;

  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;

  private stateListeners = new Set<(state: PlaybackState) => void>();
  private timeListeners = new Set<(current: number, duration: number) => void>();
  private endedListeners = new Set<() => void>();
  private queueListeners = new Set<(snapshot: QueueSnapshot) => void>();
  private trackListeners = new Set<(track: AudioTrack | null) => void>();
  private errorListeners = new Set<(message: string | null) => void>();

  onStateChange?: (state: PlaybackState) => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onEnded?: () => void;

  constructor() {
    this.audio.crossOrigin = "anonymous";
    this.audio.preload = "auto";
    this.audio.volume = loadPersistedVolume();

    this.audio.addEventListener("playing", () => {
      this.consecutiveSkips = 0;
      this.setStatusMessage(null);
      this.setState("playing");
    });
    this.audio.addEventListener("pause", () => {
      if (this.state !== "idle" && this.state !== "error") {
        this.setState("paused");
      }
    });
    this.audio.addEventListener("waiting", () => this.setState("buffering"));
    this.audio.addEventListener("timeupdate", () => {
      const cur = this.audio.currentTime || 0;
      const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
      this.onTimeUpdate?.(cur, dur);
      for (const listener of this.timeListeners) {
        listener(cur, dur);
      }
      this.maybePrefetchNext(cur, dur);
    });
    this.audio.addEventListener("ended", () => {
      this.onEnded?.();
      for (const listener of this.endedListeners) {
        listener();
      }
      void this.playNext(false);
    });
    this.audio.addEventListener("error", (e) => {
      console.error("Audio error event:", this.audio.error, e);
      if (this.currentTrack && this.audio.src) {
        this.handlePlaybackFailure();
      }
    });
  }

  private ensureAudioGraph(): void {
    if (this.audioCtx) {
      if (this.audioCtx.state === "suspended") {
        this.audioCtx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(this.audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      this.audioCtx = ctx;
      this.sourceNode = source;
      this.analyser = analyser;
      this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
    } catch (err) {
      console.warn("Web Audio AnalyserNode unavailable:", err);
    }
  }

  addStateListener(fn: (state: PlaybackState) => void): () => void {
    this.stateListeners.add(fn);
    return () => this.stateListeners.delete(fn);
  }

  addTimeListener(fn: (current: number, duration: number) => void): () => void {
    this.timeListeners.add(fn);
    return () => this.timeListeners.delete(fn);
  }

  addEndedListener(fn: () => void): () => void {
    this.endedListeners.add(fn);
    return () => this.endedListeners.delete(fn);
  }

  addQueueListener(fn: (snapshot: QueueSnapshot) => void): () => void {
    this.queueListeners.add(fn);
    return () => this.queueListeners.delete(fn);
  }

  addTrackListener(fn: (track: AudioTrack | null) => void): () => void {
    this.trackListeners.add(fn);
    return () => this.trackListeners.delete(fn);
  }

  addErrorListener(fn: (message: string | null) => void): () => void {
    this.errorListeners.add(fn);
    return () => this.errorListeners.delete(fn);
  }

  getQueueSnapshot(): QueueSnapshot {
    return {
      queue: [...this.queue],
      currentIndex: this.currentIndex,
      shuffle: this.shuffle,
      repeatMode: this.repeatMode,
    };
  }

  private emitQueue(): void {
    const snap = this.getQueueSnapshot();
    for (const listener of this.queueListeners) {
      listener(snap);
    }
  }

  private emitTrack(): void {
    for (const listener of this.trackListeners) {
      listener(this.currentTrack);
    }
  }

  private setStatusMessage(msg: string | null): void {
    this.statusMessage = msg;
    for (const listener of this.errorListeners) {
      listener(msg);
    }
  }

  private metadataToTrack(track: TrackMetadata, streamUrl = ""): AudioTrack {
    return {
      id: track.id,
      title: track.title,
      artist: track.uploader,
      thumbnailUrl: track.thumbnail_url ?? undefined,
      durationSecs: track.duration_secs ?? undefined,
      streamUrl,
    };
  }

  async play(track: AudioTrack): Promise<void> {
    this.ensureAudioGraph();
    this.currentTrack = track;
    this.emitTrack();
    this.setStatusMessage(null);
    this.audio.pause();
    this.audio.crossOrigin = "anonymous";
    this.audio.src = track.streamUrl;
    this.audio.load();
    this.setState("buffering");
    try {
      await this.audio.play();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      console.error("Play failed:", err, "src:", track.streamUrl?.substring(0, 80));
      this.setState("error");
      throw err;
    }
  }

  async playTrackFromSearch(track: TrackMetadata): Promise<void> {
    const seq = ++this.playRequestSeq;
    this.prefetchedId = null;
    this.consecutiveSkips = 0;
    this.setStatusMessage(null);
    this.setState("buffering");

    const pendingTrack = this.metadataToTrack(track);
    this.currentTrack = pendingTrack;
    this.queue = [pendingTrack];
    this.currentIndex = 0;
    this.emitTrack();
    this.emitQueue();

    try {
      const stream = await invoke<StreamPayload>("get_stream_url", { videoId: track.id });
      if (seq !== this.playRequestSeq) return;

      const resolved: AudioTrack = { ...pendingTrack, streamUrl: stream.stream_url };
      this.queue[0] = resolved;
      this.emitQueue();
      await this.play(resolved);
      if (seq !== this.playRequestSeq) return;

      // Populate Up-Next in background without failing playback
      invoke<TrackMetadata[]>("get_up_next", { videoId: track.id })
        .then((items) => {
          if (this.currentTrack?.id !== track.id) return;
          const existing = new Set(this.queue.map((t) => t.id));
          let added = false;
          for (const item of items) {
            if (!existing.has(item.id)) {
              existing.add(item.id);
              this.queue.push(this.metadataToTrack(item));
              added = true;
            }
          }
          if (added) {
            this.emitQueue();
          }
        })
        .catch(() => {});
    } catch (err) {
      if (seq !== this.playRequestSeq) return;
      this.setState("error");
      this.setStatusMessage(err instanceof Error ? err.message : String(err));
      throw err;
    }
  }

  addToQueue(track: TrackMetadata): void {
    const exists = this.queue.some((t) => t.id === track.id);
    if (!exists) {
      this.queue.push(this.metadataToTrack(track));
      this.emitQueue();
    }
    if (!this.currentTrack || this.state === "idle") {
      const idx = this.queue.findIndex((t) => t.id === track.id);
      if (idx >= 0) {
        void this.jumpToQueueIndex(idx);
      }
    }
  }

  removeFromQueue(index: number): void {
    if (index < 0 || index >= this.queue.length) return;
    const removingActive = index === this.currentIndex;
    this.queue.splice(index, 1);

    if (this.queue.length === 0) {
      this.stopAndReset();
      return;
    }

    if (index < this.currentIndex) {
      this.currentIndex -= 1;
      this.emitQueue();
      return;
    }

    if (removingActive) {
      const nextIndex = Math.min(index, this.queue.length - 1);
      this.currentIndex = nextIndex;
      this.emitQueue();
      void this.jumpToQueueIndex(nextIndex);
      return;
    }

    this.emitQueue();
  }

  clearUpcoming(): void {
    if (this.currentTrack && this.currentIndex >= 0 && this.currentIndex < this.queue.length) {
      this.queue = [this.queue[this.currentIndex]];
      this.currentIndex = 0;
    } else {
      this.queue = [];
      this.currentIndex = -1;
    }
    this.prefetchedId = null;
    this.emitQueue();
  }

  async jumpToQueueIndex(index: number): Promise<void> {
    if (index < 0 || index >= this.queue.length) return;
    const seq = ++this.playRequestSeq;
    const target = this.queue[index];
    this.currentIndex = index;
    this.prefetchedId = null;
    this.setStatusMessage(null);
    this.currentTrack = target;
    this.emitTrack();
    this.emitQueue();
    this.setState("buffering");

    try {
      let streamUrl = target.streamUrl;
      if (!streamUrl) {
        const stream = await invoke<StreamPayload>("get_stream_url", { videoId: target.id });
        if (seq !== this.playRequestSeq) return;
        streamUrl = stream.stream_url;
        this.queue[index] = { ...target, streamUrl };
        this.emitQueue();
      }
      await this.play({ ...target, streamUrl });
    } catch (err) {
      if (seq !== this.playRequestSeq) return;
      console.error("Failed to play queued track:", err);
      this.handlePlaybackFailure();
    }
  }

  private pickNextIndex(manual: boolean): number {
    if (this.queue.length === 0) return -1;
    if (!manual && this.repeatMode === "one" && this.currentIndex >= 0) {
      return this.currentIndex;
    }
    if (this.shuffle && this.queue.length > 1) {
      let candidate = this.currentIndex;
      while (candidate === this.currentIndex) {
        candidate = Math.floor(Math.random() * this.queue.length);
      }
      return candidate;
    }
    if (this.currentIndex + 1 < this.queue.length) {
      return this.currentIndex + 1;
    }
    if (this.repeatMode === "all" && this.queue.length > 0) {
      return 0;
    }
    return -1;
  }

  async playNext(manual = false): Promise<void> {
    if (!manual && this.repeatMode === "one" && this.currentTrack && this.audio.src) {
      this.seek(0);
      this.resume();
      return;
    }
    const nextIdx = this.pickNextIndex(manual);
    if (nextIdx === -1) {
      this.audio.pause();
      this.setState("idle");
      return;
    }
    await this.jumpToQueueIndex(nextIdx);
  }

  async playPrev(): Promise<void> {
    if (!this.currentTrack) return;
    if ((this.audio.currentTime || 0) > 3) {
      this.seek(0);
      return;
    }
    if (this.currentIndex > 0) {
      await this.jumpToQueueIndex(this.currentIndex - 1);
      return;
    }
    if (this.repeatMode === "all" && this.queue.length > 0) {
      await this.jumpToQueueIndex(this.queue.length - 1);
      return;
    }
    this.seek(0);
  }

  toggleShuffle(): void {
    this.shuffle = !this.shuffle;
    this.emitQueue();
  }

  cycleRepeatMode(): void {
    if (this.repeatMode === "off") this.repeatMode = "all";
    else if (this.repeatMode === "all") this.repeatMode = "one";
    else this.repeatMode = "off";
    this.emitQueue();
  }

  togglePlayPause(): void {
    if (!this.currentTrack) return;
    if (this.state === "playing") {
      this.pause();
    } else if (this.audio.src) {
      this.resume();
    }
  }

  pause(): void {
    this.audio.pause();
  }

  resume(): void {
    if (this.audio.src) {
      this.ensureAudioGraph();
      this.audio.play().catch(() => this.setState("error"));
    }
  }

  seek(seconds: number): void {
    if (Number.isFinite(seconds) && this.audio.src) {
      try {
        const hasDur = Number.isFinite(this.audio.duration) && this.audio.duration > 0;
        const max = hasDur ? this.audio.duration : seconds;
        this.audio.currentTime = Math.max(0, Math.min(max, seconds));
      } catch {
        // Ignore seek error if media element is not in ready state yet
      }
    }
  }

  getVolume(): number {
    return this.audio.volume;
  }

  setVolume(fraction: number): void {
    const clamped = Math.max(0, Math.min(1, fraction));
    this.audio.volume = clamped;
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, clamped.toFixed(3));
    } catch {
      // Ignore storage failure
    }
  }

  getFrequencyBars(barCount = 4): number[] {
    if (this.state !== "playing" || !this.analyser || !this.freqData) {
      return Array.from({ length: barCount }, () => 0.15);
    }
    this.analyser.getByteFrequencyData(this.freqData);
    // Focus on lower/mid bins (0..24) where music energy lives
    const usableBins = Math.min(24, this.freqData.length);
    const binSize = Math.max(1, Math.floor(usableBins / barCount));
    const bars: number[] = [];
    for (let i = 0; i < barCount; i++) {
      const start = i * binSize;
      const end = Math.min(usableBins, start + binSize);
      let sum = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        sum += this.freqData[j];
        count++;
      }
      const norm = count > 0 ? sum / (count * 255) : 0;
      bars.push(Math.max(0.12, Math.min(1.0, norm)));
    }
    return bars;
  }

  private maybePrefetchNext(currentTime: number, duration: number): void {
    if (duration <= 0) return;
    if (currentTime / duration < 0.75 && duration - currentTime > 15) return;
    const nextIdx = this.pickNextIndex(false);
    if (nextIdx < 0 || nextIdx === this.currentIndex) return;
    const nextTrack = this.queue[nextIdx];
    if (!nextTrack || nextTrack.id === this.prefetchedId) return;
    this.prefetchedId = nextTrack.id;
    invoke("prefetch_track", { videoId: nextTrack.id }).catch(() => {});
  }

  private handlePlaybackFailure(): void {
    this.setState("error");
    const nextIdx = this.pickNextIndex(true);
    if (nextIdx !== -1 && nextIdx !== this.currentIndex && this.consecutiveSkips < MAX_CONSECUTIVE_SKIPS) {
      this.consecutiveSkips += 1;
      this.setStatusMessage("Playback failed — skipping...");
      void this.jumpToQueueIndex(nextIdx);
    } else {
      this.setStatusMessage("Playback failed");
    }
  }

  private stopAndReset(): void {
    this.playRequestSeq++;
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.audio.load();
    this.currentTrack = null;
    this.currentIndex = -1;
    this.prefetchedId = null;
    this.setStatusMessage(null);
    this.emitTrack();
    this.emitQueue();
    this.setState("idle");
  }

  private setState(state: PlaybackState): void {
    if (this.state === state) return;
    this.state = state;
    this.onStateChange?.(state);
    for (const listener of this.stateListeners) {
      listener(state);
    }
  }

  // Keep reference to satisfy strict unused checks
  getHasAudioGraph(): boolean {
    return this.sourceNode !== null && this.analyser !== null;
  }
}
