// src/ui/fit-canvas.ts — responsive display scaling (design D1, display-scaling
// spec). The logical view stays 960×540 and stays authoritative: the canvas
// gets a contain-fit CSS box, a DPR-scaled backing store, and a pinned s·dpr
// ctx transform, so every frame keeps drawing in logical coordinates. Scaling
// is presentation-only — the renderer's VIEW_W/VIEW_H, the camera's letterbox
// mapping and all sim coordinates are untouched.
import { VIEW_W, VIEW_H } from "../render/renderer";

/** Contain-fit geometry for one (window, DPR) pair. */
export interface FitResult {
  /** Contain-fit scale s = min(winW/960, winH/540). */
  scale: number;
  /** CSS layout box in px: 960·s × 540·s (letterbox bars come from the page). */
  cssW: number;
  cssH: number;
  /** Backing store in device px: round(css · dpr) — crisp on HiDPI. */
  backingW: number;
  backingH: number;
  /** Device scale s·dpr — the ctx.setTransform factor. */
  deviceScale: number;
}

/** Pure contain-fit math (D1): the full 960×540 view stays visible with the
 * aspect preserved, the spare axis gets letterbox bars, and the backing store
 * tracks the CSS box × dpr so HiDPI renders at native resolution. */
export function computeFit(winW: number, winH: number, dpr: number): FitResult {
  const scale = Math.min(winW / VIEW_W, winH / VIEW_H);
  const cssW = VIEW_W * scale;
  const cssH = VIEW_H * scale;
  return {
    scale,
    cssW,
    cssH,
    backingW: Math.round(cssW * dpr),
    backingH: Math.round(cssH * dpr),
    deviceScale: scale * dpr,
  };
}

// --- DOM wiring ----------------------------------------------------------------

export interface ViewportSnapshot {
  width: number;
  height: number;
  dpr: number;
}

/** Where viewport sizes come from; injectable so tests never touch window. */
export interface ViewportSource {
  snapshot(): ViewportSnapshot;
  /** Subscribe to viewport changes (resize + DPR); returns an unsubscriber. */
  onViewportChange(refit: () => void): () => void;
}

export interface CanvasFitTargets {
  canvas: HTMLCanvasElement;
  /** Element carrying the --ui-scale custom property (documentElement). */
  scaleRoot: HTMLElement;
}

/**
 * Fit the canvas now and re-fit on every viewport change (design D1: CSS box
 * 960·s × 540·s, backing store round(960·s·dpr) × round(540·s·dpr), --ui-scale
 * set to s so the DOM overlay scales with the canvas). Returns the
 * unsubscriber — the app never detaches, tests do.
 */
export function installCanvasFit(targets: CanvasFitTargets, viewport: ViewportSource): () => void {
  const apply = (): void => {
    const { width, height, dpr } = viewport.snapshot();
    const fit = computeFit(width, height, dpr);
    const cv = targets.canvas;
    cv.style.width = `${fit.cssW}px`;
    cv.style.height = `${fit.cssH}px`;
    // Backing-store assignment resets the 2D context state, so re-pin the fit
    // transform right after. battle.draw() additionally clears under the
    // identity transform and restores around it each frame, which re-applies
    // this transform — logical-coordinate drawing always lands on device px.
    cv.width = fit.backingW;
    cv.height = fit.backingH;
    targets.scaleRoot.style.setProperty("--ui-scale", `${fit.scale}`);
    const g = cv.getContext("2d");
    if (g !== null) g.setTransform(fit.deviceScale, 0, 0, fit.deviceScale, 0, 0);
  };
  apply();
  return viewport.onViewportChange(apply);
}

// --- real-browser viewport source ----------------------------------------------

/** Structural window surface (tests inject look-alikes instead). */
interface DomWindowLike {
  readonly innerWidth: number;
  readonly innerHeight: number;
  readonly devicePixelRatio: number;
  addEventListener(type: string, fn: () => void): void;
  removeEventListener(type: string, fn: () => void): void;
  matchMedia?(query: string): {
    addEventListener?(type: string, fn: () => void): void;
    removeEventListener?(type: string, fn: () => void): void;
  };
}

/** The real browser viewport: window size + devicePixelRatio. */
export function domViewportSource(): ViewportSource {
  const win = globalThis as unknown as DomWindowLike;
  const dpr = (): number => (win.devicePixelRatio > 0 ? win.devicePixelRatio : 1);
  return {
    snapshot: () => ({ width: win.innerWidth, height: win.innerHeight, dpr: dpr() }),
    onViewportChange(refit) {
      win.addEventListener("resize", refit);
      // devicePixelRatio changes (browser zoom, dragging between displays)
      // fire no resize event: arm a resolution query at the current DPR and
      // re-arm after each fire so the next DPR change re-fits too.
      let detachMq: (() => void) | null = null;
      const arm = (): void => {
        if (typeof win.matchMedia !== "function") return;
        const mq = win.matchMedia(`(resolution: ${dpr()}dppx)`);
        const mqAdd = mq.addEventListener;
        const mqRemove = mq.removeEventListener;
        if (typeof mqAdd !== "function" || typeof mqRemove !== "function") return;
        const onChange = (): void => {
          refit();
          detachMq?.(); // the fired query is stale — re-arm at the new DPR
          arm();
        };
        mqAdd("change", onChange);
        detachMq = () => mqRemove("change", onChange);
      };
      arm();
      return () => {
        win.removeEventListener("resize", refit);
        detachMq?.();
      };
    },
  };
}
