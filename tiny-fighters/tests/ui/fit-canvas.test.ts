// tests/ui/fit-canvas.test.ts — responsive display scaling (design D1,
// display-scaling spec). Pins:
//   • pure contain-fit math: the full 960×540 view is always visible, the
//     aspect is preserved, the spare axis letterboxes, the backing store is
//     round(css·dpr), and s = min(winW/960, winH/540) — at dpr 1 and 2;
//   • installCanvasFit: the registered resize handler re-fits the SAME canvas
//     (CSS box, backing store, pinned s·dpr transform) without reload and
//     moves --ui-scale with s;
//   • domViewportSource: a real "resize" listener is registered, re-fits on
//     fire, and detaches cleanly.
import { describe, test, expect } from "bun:test";
import {
  computeFit,
  domViewportSource,
  installCanvasFit,
  type ViewportSnapshot,
} from "../../src/ui/fit-canvas";
import { VIEW_W, VIEW_H } from "../../src/render/renderer";
import { FakeElement } from "./fake-dom";

// --- fakes ----------------------------------------------------------------------

interface RecordedOp {
  op: string;
  a?: number; b?: number; c?: number; d?: number; e?: number; f?: number;
  x?: number; y?: number; w?: number; h?: number;
}

/** 2D-context stub recording the calls the fit wiring makes. */
function makeRecordingCtx(): {
  calls: RecordedOp[];
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
} {
  const calls: RecordedOp[] = [];
  return {
    calls,
    setTransform(a, b, c, d, e, f) {
      calls.push({ op: "setTransform", a, b, c, d, e, f });
    },
  };
}

/** Fake #game canvas: FakeElement geometry + injected 2D context. */
function makeFakeCanvas(ctx: ReturnType<typeof makeRecordingCtx>): HTMLCanvasElement {
  const canvas = new FakeElement("canvas");
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  (canvas as unknown as { getContext: () => unknown }).getContext = () => ctx;
  return canvas as unknown as HTMLCanvasElement;
}

/** Fake --ui-scale carrier: records custom properties set via setProperty. */
function makeScaleRoot(): { root: HTMLElement; vars: Record<string, string> } {
  const vars: Record<string, string> = {};
  const root = {
    style: {
      setProperty(key: string, value: string): void {
        vars[key] = value;
      },
    },
  };
  return { root: root as unknown as HTMLElement, vars };
}

/** Stub globalThis properties for one test body, restoring afterwards. */
function withGlobals(stubs: Record<string, unknown>, run: () => void): void {
  const g = globalThis as unknown as Record<string, unknown>;
  const saved = new Map<string, unknown>();
  for (const key of Object.keys(stubs)) saved.set(key, g[key]);
  Object.assign(g, stubs);
  try {
    run();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete g[key];
      else g[key] = value;
    }
  }
}

// --- pure contain-fit math --------------------------------------------------------

describe("computeFit — contain-fit math", () => {
  test("1280×720 (16:9, dpr 1): fills the window exactly, no letterbox", () => {
    const fit = computeFit(1280, 720, 1);
    expect(fit.scale).toBeCloseTo(4 / 3);
    expect(fit.cssW).toBeCloseTo(1280);
    expect(fit.cssH).toBeCloseTo(720);
    expect(fit.backingW).toBe(Math.round(fit.cssW));
    expect(fit.backingH).toBe(Math.round(fit.cssH));
    expect(fit.deviceScale).toBeCloseTo(4 / 3);
  });

  test("1280×720 dpr 2: backing store is exactly 2× the CSS box", () => {
    const fit = computeFit(1280, 720, 2);
    expect(fit.cssW).toBeCloseTo(1280);
    expect(fit.cssH).toBeCloseTo(720);
    expect(fit.backingW).toBe(2560);
    expect(fit.backingH).toBe(1440);
    expect(fit.deviceScale).toBeCloseTo(8 / 3);
  });

  test("400×700 (portrait, dpr 1): full view visible, letterbox on the spare axis", () => {
    const fit = computeFit(400, 700, 1);
    // Width is the constraining axis: s = 400/960 → a 400×225 box in 400×700.
    expect(fit.scale).toBeCloseTo(400 / 960);
    expect(fit.cssW).toBeCloseTo(400);
    expect(fit.cssH).toBeCloseTo(225);
    expect(fit.backingW).toBe(400);
    expect(fit.backingH).toBe(225);
    // Contain-fit invariants: whole view inside the window, spare axis barred.
    expect(fit.cssW).toBeLessThanOrEqual(400);
    expect(fit.cssH).toBeLessThanOrEqual(700);
    expect(fit.cssH).toBeLessThan(700);
  });

  test("400×700 dpr 2: backing store is exactly 2× the CSS box", () => {
    const fit = computeFit(400, 700, 2);
    expect(fit.backingW).toBe(800);
    expect(fit.backingH).toBe(450);
  });

  test("2560×1440 (large monitor, dpr 1): uniform upscale", () => {
    const fit = computeFit(2560, 1440, 1);
    expect(fit.scale).toBeCloseTo(8 / 3);
    expect(fit.cssW).toBeCloseTo(2560);
    expect(fit.cssH).toBeCloseTo(1440);
    expect(fit.backingW).toBe(2560);
    expect(fit.backingH).toBe(1440);
  });

  test("2560×1440 dpr 2: 5120×2880 backing store (crisp on HiDPI)", () => {
    const fit = computeFit(2560, 1440, 2);
    expect(fit.backingW).toBe(5120);
    expect(fit.backingH).toBe(2880);
  });

  test("non-integer fit rounds the backing store per axis", () => {
    // 500×500 → s = 500/960; css 500 × 281.25 → backing 500 × 281.
    const fit = computeFit(500, 500, 1);
    expect(fit.cssW).toBeCloseTo(500);
    expect(fit.cssH).toBeCloseTo(281.25);
    expect(fit.backingW).toBe(500);
    expect(fit.backingH).toBe(281);
  });

  test("invariants hold across sizes and dprs: uniform scale, one axis filled, backing = round(css·dpr)", () => {
    const cases: Array<[number, number, number]> = [
      [1280, 720, 1],
      [400, 700, 2],
      [2560, 1440, 1],
      [640, 480, 1],
      [1024, 768, 2],
      [1920, 1080, 1.5],
    ];
    for (const [winW, winH, dpr] of cases) {
      const fit = computeFit(winW, winH, dpr);
      expect(fit.scale).toBeCloseTo(Math.min(winW / VIEW_W, winH / VIEW_H)); // s formula
      expect(fit.cssW / VIEW_W).toBeCloseTo(fit.cssH / VIEW_H);              // aspect preserved
      expect(Math.max(fit.cssW / winW, fit.cssH / winH)).toBeCloseTo(1);     // fills one axis
      expect(fit.cssW).toBeLessThanOrEqual(winW);
      expect(fit.cssH).toBeLessThanOrEqual(winH);
      expect(fit.backingW).toBe(Math.round(fit.cssW * dpr));                 // backing store = round(css·dpr)
      expect(fit.backingH).toBe(Math.round(fit.cssH * dpr));
      expect(fit.deviceScale).toBeCloseTo(fit.scale * dpr);                  // transform factor
    }
  });
});

// --- installCanvasFit wiring ------------------------------------------------------

describe("installCanvasFit — re-fit wiring", () => {
  test("initial fit: CSS box, DPR backing store, pinned s·dpr transform, --ui-scale = s", () => {
    const ctx = makeRecordingCtx();
    const canvas = makeFakeCanvas(ctx);
    const { root, vars } = makeScaleRoot();
    const vp: ViewportSnapshot = { width: 1920, height: 1080, dpr: 2 }; // s = 2 exactly
    let handler: (() => void) | null = null;
    const source = {
      snapshot: (): ViewportSnapshot => vp,
      onViewportChange(refit: () => void): () => void {
        handler = refit;
        return () => {
          handler = null;
        };
      },
    };

    const detach = installCanvasFit({ canvas, scaleRoot: root }, source);
    expect(typeof handler).toBe("function");
    expect(canvas.style.width).toBe("1920px");
    expect(canvas.style.height).toBe("1080px");
    expect(canvas.width).toBe(3840);                       // round(1920·2)
    expect(canvas.height).toBe(2160);                      // round(1080·2)
    expect(vars["--ui-scale"]).toBe("2");
    expect(ctx.calls).toEqual([{ op: "setTransform", a: 4, b: 0, c: 0, d: 4, e: 0, f: 0 }]); // s·dpr
    detach();
  });

  test("registered handler re-fits the same canvas without reload; --ui-scale follows s", () => {
    const ctx = makeRecordingCtx();
    const canvas = makeFakeCanvas(ctx);
    const { root, vars } = makeScaleRoot();
    const vp: ViewportSnapshot = { width: 1920, height: 1080, dpr: 2 };
    let handler: (() => void) | null = null;
    const source = {
      snapshot: (): ViewportSnapshot => vp,
      onViewportChange(refit: () => void): () => void {
        handler = refit;
        return () => {
          handler = null;
        };
      },
    };
    const detach = installCanvasFit({ canvas, scaleRoot: root }, source);

    // Simulated window resize → live re-fit, same element (no reload).
    vp.width = 480;
    vp.height = 270;
    vp.dpr = 1;                                            // s = 0.5 exactly
    handler!();
    expect(canvas.style.width).toBe("480px");
    expect(canvas.style.height).toBe("270px");
    expect(canvas.width).toBe(480);
    expect(canvas.height).toBe(270);
    expect(vars["--ui-scale"]).toBe("0.5");                // changed from "2"
    expect(ctx.calls).toEqual([
      { op: "setTransform", a: 4, b: 0, c: 0, d: 4, e: 0, f: 0 },
      { op: "setTransform", a: 0.5, b: 0, c: 0, d: 0.5, e: 0, f: 0 },
    ]);

    // Unsubscribe → later viewport events no longer re-fit.
    detach();
    vp.width = 100;
    vp.height = 100;
    expect(handler).toBeNull();
  });
});

// --- real-browser viewport source ---------------------------------------------------

describe("domViewportSource — real resize listener", () => {
  test("registers a resize listener that re-fits live and detaches cleanly", () => {
    const listeners = new Map<string, Set<() => void>>();
    withGlobals(
      {
        innerWidth: 1280,
        innerHeight: 720,
        devicePixelRatio: 1,
        matchMedia: undefined, // keep the DPR-query path out of this test
        addEventListener: (type: string, fn: () => void) => {
          let set = listeners.get(type);
          if (set === undefined) {
            set = new Set();
            listeners.set(type, set);
          }
          set.add(fn);
        },
        removeEventListener: (type: string, fn: () => void) => {
          listeners.get(type)?.delete(fn);
        },
      },
      () => {
        const g = globalThis as unknown as Record<string, number>;
        const ctx = makeRecordingCtx();
        const canvas = makeFakeCanvas(ctx);
        const { root, vars } = makeScaleRoot();

        const detach = installCanvasFit({ canvas, scaleRoot: root }, domViewportSource());
        expect(canvas.style.width).toBe("1280px");         // initial fit ran
        expect(listeners.get("resize")).toBeDefined();
        expect(listeners.get("resize")!.size).toBe(1);
        const initialScale = vars["--ui-scale"];

        // New window size + registered handler → re-fit live, no reload.
        g.innerWidth = 640;
        g.innerHeight = 2000;
        for (const fn of [...listeners.get("resize")!]) fn();
        expect(parseFloat(canvas.style.width)).toBeCloseTo(640);
        expect(parseFloat(canvas.style.height)).toBeCloseTo(360); // 640/960·540
        expect(canvas.width).toBeCloseTo(640);
        expect(canvas.height).toBeCloseTo(360);
        expect(parseFloat(vars["--ui-scale"] ?? "")).toBeCloseTo(2 / 3);
        expect(vars["--ui-scale"]).not.toBe(initialScale); // --ui-scale changed

        // Detach removes the listener — nothing re-fits afterwards.
        detach();
        expect(listeners.get("resize")!.size).toBe(0);
      },
    );
  });
});
