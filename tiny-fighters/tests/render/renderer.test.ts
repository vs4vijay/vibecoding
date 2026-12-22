import { describe, test, expect } from "bun:test";
import { createRenderer, VIEW_H, VIEW_W } from "../../src/render/renderer";
import type { HudView } from "../../src/render/renderer";
import { FLASH_TICKS } from "../../src/ui/scenes/battle";
import { frameIndex } from "../../src/render/atlas";
import type { AtlasFrame, Assets } from "../../src/render/types";
import type { Fighter, WorldState } from "../../src/sim/types";
import type { FighterBuffer } from "../../src/sim/inputBuffer";
/** Records every draw call so draw order, styles, and alpha can be asserted.
 * `calls` keeps the legacy op tags ("blit"/"text"/"ring"/"rect:…"); `rects` and
 * `texts` add style/alpha/position detail for the HUD-label + hit-flash specs.
 * save/restore snapshot fillStyle+globalAlpha exactly like a real context, so
 * tintFlash's temporary alpha never leaks into later ops. */
class RecordingCtx {
  calls: string[] = [];
  rects: Array<{ x: number; y: number; w: number; h: number; style: string; alpha: number }> = [];
  texts: Array<{ text: string; style: string; x: number; y: number }> = [];
  imageSmoothingEnabled = true;
  fillStyle = "";
  strokeStyle = "";
  lineWidth = 1;
  font = "";
  textAlign: CanvasTextAlign = "left";
  globalAlpha = 1;
  private stateStack: Array<{ fillStyle: string; globalAlpha: number }> = [];
  drawImage(): void { this.calls.push("blit"); }
  fillRect(x: number, y: number, w: number, h: number): void {
    this.calls.push(`rect:${this.fillStyle}:${Math.round(x)},${Math.round(y)},${Math.round(w)},${Math.round(h)}`);
    this.rects.push({ x, y, w, h, style: this.fillStyle, alpha: this.globalAlpha });
  }
  fillText(text: string, x: number, y: number): void {
    this.calls.push("text");
    this.texts.push({ text, style: this.fillStyle, x, y });
  }
  save(): void { this.stateStack.push({ fillStyle: this.fillStyle, globalAlpha: this.globalAlpha }); }
  restore(): void {
    const s = this.stateStack.pop();
    if (s !== undefined) {
      this.fillStyle = s.fillStyle;
      this.globalAlpha = s.globalAlpha;
    }
  }
  translate(): void {}
  scale(): void {}
  beginPath(): void {}
  ellipse(): void { this.calls.push("ring"); }
  stroke(): void {}
  /** Tint rects: the only ops the renderer draws with alpha < 1. */
  tintRects(): Array<{ x: number; y: number; w: number; h: number; style: string; alpha: number }> {
    return this.rects.filter((r) => r.alpha < 1);
  }
}

function frame(name: string): AtlasFrame {
  return { name, x: 0, y: 0, w: 48, h: 64 };
}

function makeAssets(overrides: Partial<Record<"fighters" | "props" | "fx" | "bg", string[]>> = {}): Assets {
  const image = { width: 1024, height: 1024 } as unknown as HTMLImageElement;
  const atlas = (keys?: string[]): Assets["fighters"] => ({
    image,
    frame: keys
      ? frameIndex(keys.map(frame))
      : (() => { throw new Error("missing frame"); }) as never,
  });
  return {
    fighters: atlas(overrides.fighters),
    props: atlas(overrides.props),
    fx: atlas(overrides.fx),
    bg: atlas(overrides.bg),
    sheets: new Map(),
    stages: new Map(),
  };
}


function fighter(partial: Partial<Fighter>): Fighter {
  const buffer: FighterBuffer = {
    push() {}, held: () => ({ a: false, j: false, dHeld: false, dir: { x: 0, z: 0 } }),
    pressLog: () => [], clear() {},
    serialize: () => ({ ring: [], log: [] }) as never,
    restore() {},
  };
  return {
    id: 0, slot: 0, team: "independent", isBot: false,
    charId: "brawler",
    x: 800, y: 0, z: 60, vx: 0, vy: 0, vz: 0,
    facing: 1, state: "idle", stateTick: 0,
    hp: 100, mp: 50, invulnUntilTick: 0,
    hitIds: new Set<number>(), comboCount: 0, comboLastTick: -999,
    buffer,
    ...partial,
  };
}

function world(fighters: Fighter[]): WorldState {
  return {
    tick: 0, seed: 1, rngState: 1,
    stage: {
      id: "grassland-dojo",
      walls: { left: 0, right: 1600, restitution: 0.4 },
      bounds: { w: 1600, h: 480, d: 120 },
      drops: { firstDropTick: 600, intervalTicks: 900, intervalJitterTicks: 180, table: {} },
    },
    fighters, projectiles: [], pickups: [], nextEntityId: fighters.length, over: false,
  };
}

describe("renderer smoke (recording stub context)", () => {
  test("missing art draws magenta boxes without throwing and warns once", () => {
    const stub = new RecordingCtx();
    const ctx = stub as unknown as CanvasRenderingContext2D;
    const r = createRenderer();
    const warns: string[] = [];
    const orig = console.warn;
    console.warn = (m: string) => warns.push(m);
    r.draw(world([fighter({})]), ctx, makeAssets());
    console.warn = orig;
    expect(stub.calls.filter((c) => c.startsWith("rect:#FF00FF")).length).toBeGreaterThan(0);
    expect(warns.length).toBe(1); // once per missing key, not per frame
  });
  test("fighters blit back-to-front by ground z; only team fighters get a ring", () => {
    const stub = new RecordingCtx();
    const ctx = stub as unknown as CanvasRenderingContext2D;
    const r = createRenderer();
    r.draw(world([
      fighter({ charId: "brawler", z: 100 }),
      fighter({ charId: "ninja", z: 20, team: "blue" }),
    ]), ctx, makeAssets({ fighters: ["brawler_idle", "ninja_idle"] }));
    // The z=20 fighter sorts first; its ring is drawn under its sprite.
    const firstRing = stub.calls.indexOf("ring");
    const ninjaBlit = stub.calls.indexOf("blit");
    expect(firstRing).toBeGreaterThanOrEqual(0);
    expect(firstRing).toBeLessThan(ninjaBlit);
    expect(stub.calls.filter((c) => c === "ring").length).toBe(1);
  });

  test("HUD bars close the draw pass after all world sprites", () => {
    const stub = new RecordingCtx();
    const ctx = stub as unknown as CanvasRenderingContext2D;
    const r = createRenderer();
    r.draw(world([fighter({ team: "red" })]), ctx, makeAssets({ fighters: ["br_idle"] }));
    expect(stub.calls.lastIndexOf("ring")).toBeLessThan(stub.calls.indexOf("text"));
  });
});

// --- battle-hud spec: labeled bars (6.1) + hit-flash rendering (6.2) -------------------

/** HUD view for tests: `slots` maps fighter slot → player number. Colors follow
 * the UI layer's PLAYER_COLORS ordering (kit.ts), which battle.ts forwards. */
const TEST_PLAYER_COLORS = ["#FFD24A", "#7BD66F", "#5AB4E8", "#F28CB1"];
function hudView(tags: Array<[slot: number, playerNo: number]> = [], flashes?: HudView["flashes"]): HudView {
  return {
    players: new Map(tags.map(([slot, playerNo]) => [slot, { playerNo, color: TEST_PLAYER_COLORS[playerNo - 1] ?? "#FFF" }])),
    ...(flashes !== undefined ? { flashes } : {}),
  };
}

describe("HUD bar labels (battle-hud 6.1)", () => {
  test("humans get 'P# charId' in their player color; bots keep a plain white charId", () => {
    const stub = new RecordingCtx();
    const ctx = stub as unknown as CanvasRenderingContext2D;
    const r = createRenderer();
    r.draw(world([
      fighter({ slot: 0, isBot: true, charId: "ninja" }),
      fighter({ slot: 1, charId: "brawler" }),
      fighter({ slot: 3, charId: "swordsman" }),
    ]), ctx, makeAssets({ fighters: ["brawler_idle", "swordsman_idle", "ninja_idle"] }),
      hudView([[1, 1], [3, 3]]));
    expect(stub.texts.map((t) => t.text)).toEqual(["P1 brawler", "P3 swordsman", "ninja"]);
    expect(stub.texts[0]!.style).toBe(TEST_PLAYER_COLORS[0]!);
    expect(stub.texts[1]!.style).toBe(TEST_PLAYER_COLORS[2]!);    expect(stub.texts[2]!.style).toBe("#FFF"); // bot: plain nameplate, no color
  });

  test("humans lead the display order even when bots occupy lower slots", () => {
    const stub = new RecordingCtx();
    const ctx = stub as unknown as CanvasRenderingContext2D;
    const r = createRenderer();
    r.draw(world([
      fighter({ slot: 0, isBot: true, charId: "ninja" }),
      fighter({ slot: 5, charId: "brawler" }),
    ]), ctx, makeAssets({ fighters: ["brawler_idle", "ninja_idle"] }), hudView([[5, 2]]));
    expect(stub.texts.map((t) => t.text)).toEqual(["P2 brawler", "ninja"]);
  });

  test("every bar and label stays inside the letterboxed 960×540 view (8 fighters, 2×4 grid)", () => {
    const stub = new RecordingCtx();
    const ctx = stub as unknown as CanvasRenderingContext2D;
    const r = createRenderer();
    const ids = ["brawler", "swordsman", "fire-caster", "ice-caster", "ninja", "support-mage"];
    const fighters = Array.from({ length: 8 }, (_, i): Fighter =>
      fighter({ slot: i, charId: ids[i % ids.length]!, isBot: i >= 4 }));
    r.draw(world(fighters), ctx,
      makeAssets({ fighters: ids.map((id) => `${id}_idle`) }),
      hudView([[0, 1], [1, 2], [2, 3], [3, 4]]));
    expect(stub.texts.length).toBe(8);
    for (const t of stub.texts) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.x).toBeLessThanOrEqual(VIEW_W);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeLessThanOrEqual(VIEW_H);
    }
    for (const rc of stub.rects) {
      expect(rc.x).toBeGreaterThanOrEqual(0);
      expect(rc.y).toBeGreaterThanOrEqual(0);
      expect(rc.x + rc.w).toBeLessThanOrEqual(VIEW_W);
      expect(rc.y + rc.h).toBeLessThanOrEqual(VIEW_H);
    }
  });
});

describe("hit-flash rendering (battle-hud 6.2)", () => {
  test("a heavy hit tints the victim sprite red at full strength alpha", () => {
    const stub = new RecordingCtx();
    const ctx = stub as unknown as CanvasRenderingContext2D;
    const r = createRenderer();
    r.draw(world([fighter({})]), ctx, makeAssets({ fighters: ["brawler_idle"] }),
      hudView([], [{ strength: 1, ticks: 5 }]));
    const tints = stub.tintRects();
    expect(tints).toHaveLength(1);
    expect(tints[0]!.style).toBe("#E23B3B"); // heavy → red overlay
    expect(tints[0]!.alpha).toBeCloseTo(0.6); // strength 1 → peak alpha
    expect(tints[0]!.w).toBe(48);             // overlay covers the sprite bounds
    expect(tints[0]!.h).toBe(64);
  });

  test("a light hit tints white at half strength alpha", () => {
    const stub = new RecordingCtx();
    const ctx = stub as unknown as CanvasRenderingContext2D;
    const r = createRenderer();
    r.draw(world([fighter({})]), ctx, makeAssets({ fighters: ["brawler_idle"] }),
      hudView([], [{ strength: 0.5, ticks: 5 }]));
    const tints = stub.tintRects();
    expect(tints).toHaveLength(1);
    expect(tints[0]!.style).toBe("#FFF");
    expect(tints[0]!.alpha).toBeCloseTo(0.3); // 0.6 × 0.5
  });

  test("the flash lasts at most FLASH_TICKS ticks and clears itself at 0", () => {
    const r = createRenderer();
    for (let ticks = FLASH_TICKS; ticks >= 1; ticks--) {
      const stub = new RecordingCtx();
      r.draw(world([fighter({})]), stub as unknown as CanvasRenderingContext2D,
        makeAssets({ fighters: ["brawler_idle"] }), hudView([], [{ strength: 1, ticks }]));
      expect(stub.tintRects()).toHaveLength(1); // visible while ticks > 0
    }
    const stub = new RecordingCtx();
    r.draw(world([fighter({})]), stub as unknown as CanvasRenderingContext2D,
      makeAssets({ fighters: ["brawler_idle"] }), hudView([], [{ strength: 1, ticks: 0 }]));
    expect(stub.tintRects()).toHaveLength(0); // cleared — no residue
  });

  test("no flash state (or zero ticks) leaves the presentation untouched", () => {
    const r = createRenderer();
    for (const hud of [undefined, hudView()] as const) {
      const stub = new RecordingCtx();
      r.draw(world([fighter({})]), stub as unknown as CanvasRenderingContext2D,
        makeAssets({ fighters: ["brawler_idle"] }), hud);
      expect(stub.tintRects()).toHaveLength(0);
    }
  });

  test("the victim's nameplate blinks while the flash is live (hidden on odd ticks)", () => {
    const r = createRenderer();
    const draw = (ticks: number): number => {
      const stub = new RecordingCtx();
      r.draw(world([fighter({ slot: 0 })]), stub as unknown as CanvasRenderingContext2D,
        makeAssets({ fighters: ["brawler_idle"] }),
        hudView([[0, 1]], [{ strength: 1, ticks }]));
      return stub.texts.length;
    };
    expect(draw(FLASH_TICKS)).toBe(1); // even → visible
    expect(draw(FLASH_TICKS - 1)).toBe(0); // odd → blinked off
    expect(draw(1)).toBe(0);
    expect(draw(0)).toBe(1); // flash over → nameplate back on
  });
});
