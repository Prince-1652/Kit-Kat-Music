export type IslandMode = "hidden" | "pill" | "panel" | "panel-search" | "panel-queue";

export class IslandFSM {
  private current: IslandMode = "hidden";
  private isMusicPlaying = false;
  onChange?: (mode: IslandMode, prev: IslandMode) => void;

  get mode(): IslandMode {
    return this.current;
  }

  get isPlaying(): boolean {
    return this.isMusicPlaying;
  }

  setPlaying(playing: boolean): void {
    this.isMusicPlaying = playing;
    if (
      this.current !== "panel" &&
      this.current !== "panel-search" &&
      this.current !== "panel-queue"
    ) {
      this.transition(playing ? "pill" : "hidden");
    }
  }

  expand(): void {
    this.transition("panel");
  }

  openSearch(): void {
    this.transition("panel-search");
  }

  expandSearch(): void {
    this.openSearch();
  }

  collapseSearch(): void {
    if (this.current === "panel-search") {
      this.transition("panel");
    }
  }

  openQueue(): void {
    this.transition("panel-queue");
  }

  closeQueue(): void {
    if (this.current === "panel-queue") {
      this.transition("panel");
    }
  }

  collapse(): void {
    this.transition(this.isMusicPlaying ? "pill" : "hidden");
  }

  hide(): void {
    this.transition("hidden");
  }

  toggle(): void {
    if (
      this.current === "panel" ||
      this.current === "panel-search" ||
      this.current === "panel-queue"
    ) {
      this.collapse();
    } else {
      this.expand();
    }
  }

  private transition(next: IslandMode): void {
    if (this.current === next) return;
    const prev = this.current;
    this.current = next;
    this.onChange?.(next, prev);
  }
}
