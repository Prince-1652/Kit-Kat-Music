import { Spring } from "../core/anim";
import { invoke } from "@tauri-apps/api/core";
import type { IslandMode } from "./fsm";

interface IslandSize {
  w: number;
  h: number;
  r: number;
}

export type PanelWidthOption = "compact" | "standard" | "expanded" | "default" | "wide";

export class IslandView {
  private readonly el: HTMLElement;
  private readonly springW = new Spring(240, 0.5, 0.72);
  private readonly springH = new Spring(6, 0.5, 0.72);
  private readonly springR = new Spring(6, 0.5, 0.72);
  private isAnimating = false;
  private lastIpcTime = 0;
  private currentMode: IslandMode = "hidden";
  private panelWidthPx = 580;

  constructor(el: HTMLElement) {
    this.el = el;
  }

  updatePhysics(speed: "snappy" | "balanced" | "gentle"): void {
    let response = 0.5;
    let damping = 0.72;
    if (speed === "snappy") {
      response = 0.35;
      damping = 0.7;
    } else if (speed === "gentle") {
      response = 0.7;
      damping = 0.8;
    }
    this.springW.configure(response, damping);
    this.springH.configure(response, damping);
    this.springR.configure(response, damping);
  }

  setPanelWidth(preset: PanelWidthOption): void {
    if (preset === "compact") {
      this.panelWidthPx = 540;
    } else if (preset === "expanded" || preset === "wide") {
      this.panelWidthPx = 640;
    } else {
      this.panelWidthPx = 580;
    }

    if (
      this.currentMode === "panel" ||
      this.currentMode === "panel-search" ||
      this.currentMode === "panel-queue"
    ) {
      this.springW.set(this.panelWidthPx);
      this.syncBounds(this.panelWidthPx, this.springH.value);
      if (!this.isAnimating) {
        this.isAnimating = true;
        requestAnimationFrame(this.tick);
      }
    }
  }

  private getConfigForMode(mode: IslandMode): IslandSize {
    if (mode === "hidden") {
      return { w: 240, h: 6, r: 6 };
    }
    if (mode === "pill") {
      return { w: 280, h: 36, r: 18 };
    }
    if (mode === "panel") {
      return { w: this.panelWidthPx, h: 144, r: 24 };
    }
    // panel-search & panel-queue
    return { w: this.panelWidthPx, h: 304, r: 24 };
  }

  setMode(mode: IslandMode): void {
    this.currentMode = mode;
    const target = this.getConfigForMode(mode);
    const expanding = target.w > this.springW.value || target.h > this.springH.value;
    this.springW.set(target.w);
    this.springH.set(target.h);
    this.springR.set(target.r);

    this.el.className = `island state-${mode}`;

    if (expanding) {
      this.syncBounds(target.w, target.h);
    }

    if (!this.isAnimating) {
      this.isAnimating = true;
      requestAnimationFrame(this.tick);
    }
  }

  private syncBounds(w: number, h: number): void {
    const winW = window.innerWidth || 640;
    const x = Math.max(0, (winW - w) / 2);
    invoke("update_island_shape", {
      x,
      y: 0,
      w,
      h,
      collapsed: h < 40,
    }).catch(() => {});
  }

  private tick = (time: number): void => {
    const settledW = this.springW.step();
    const settledH = this.springH.step();
    const settledR = this.springR.step();

    const w = this.springW.value;
    const h = this.springH.value;
    const r = this.springR.value;

    this.el.style.width = `${w}px`;
    this.el.style.height = `${h}px`;
    this.el.style.borderRadius = `0 0 ${r}px ${r}px`;

    const allSettled = settledW && settledH && settledR;

    if (allSettled || time - this.lastIpcTime >= 50) {
      this.lastIpcTime = time;
      this.syncBounds(w, h);
    }

    if (!allSettled) {
      requestAnimationFrame(this.tick);
    } else {
      this.isAnimating = false;
    }
  };
}
