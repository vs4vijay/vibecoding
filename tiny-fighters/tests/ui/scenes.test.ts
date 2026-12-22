// tests/ui/scenes.test.ts — scene state transitions with a fake DOM (brief).
// Drives the real scene factories through enter/update/exit plus document-level
// key events; battle runs headless with injected content, a fake canvas, and a
// manually pumped rAF queue (deterministic — no wall-clock waits).
import { describe, test, expect, beforeAll } from "bun:test";
import { FakeElement, fakeKey, makeFakeDocument } from "./fake-dom";
import { createMapper } from "../../src/input/mapper";
import { createAudio } from "../../src/audio/audio";
import { loadAllContent } from "../../src/content/loader";
import type { ContentCache } from "../../src/content/loader";
import { freshSlots, buildSlotConfigs, cycleTeam } from "../../src/ui/flow";
import type { MatchSetup, SelectSlot } from "../../src/ui/flow";
import type { SceneCtx } from "../../src/ui/scene-manager";
import type { Assets, Atlas } from "../../src/render/types";
import { CHAR_IDS, PLAYER_COLORS, TEAM_COLORS } from "../../src/ui/kit";
import type { SimContext } from "../../src/sim/world";
import type { WorldState } from "../../src/sim/types";

// --- headless DOM ---------------------------------------------------------------

const { doc, ui } = makeFakeDocument();
const gameCanvas = new FakeElement("canvas") as unknown as FakeElement & {
  getContext: () => null;
  width: number;
  height: number;
};
gameCanvas.id = "game";
gameCanvas.getContext = () => null;
gameCanvas.width = 960;
gameCanvas.height = 540;
(globalThis as { document: unknown }).document = doc;
(globalThis as { window: unknown }).window = {
  addEventListener() {},
  removeEventListener() {},
};

/** rAF pump: captures the callback chain so tests advance frames manually.
 * Handles are unique tokens; cancel removes the pending callback for real,
 * mirroring browser semantics createLoop.stop() relies on. */
let nextRafId = 1;
const rafById = new Map<number, FrameRequestCallback>();
/** Monotonic across the whole test file — createLoop primes on the first
 * frame and needs strictly increasing timestamps afterwards. */
let rafNow = 0;
function installFakeRaf(): void {
  rafById.clear();
  nextRafId = 1;
  (globalThis as { requestAnimationFrame: unknown }).requestAnimationFrame =
    (cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafById.set(id, cb);
      return id;
    };
  (globalThis as { cancelAnimationFrame: unknown }).cancelAnimationFrame =
    (id: number) => {
      rafById.delete(id);
    };
}
function pumpFrames(count: number, stepMs = 1000 / 60): number {
  let ran = 0;
  for (let i = 0; i < count; i++) {
    const entries = [...rafById.entries()];
    if (entries.length === 0) break;
    const [, cb] = entries[0]!;
    rafById.clear();           // consume; cb re-schedules if still running
    rafNow += stepMs;
    cb(rafNow);
    ran++;
  }
  return ran;
}

function fakeCtx(over: Partial<SceneCtx> = {}): SceneCtx & { nav: Array<[string, unknown]>; pushed: unknown[] } {
  const nav: Array<[string, unknown]> = [];
  const pushed: unknown[] = [];
  const base = {
    sm: {
      overlay: (_root?: unknown) => {},
      closeOverlay: () => null,
      overlayOpen: false,
      push: (s: unknown) => { pushed.push(s); },
      pop: () => { pushed.push("pop"); },
    },
    audio: { onEvent() {}, playMusic() {}, toggleMute() { return false; } },
    // Shared boot mapper (design D3) with factory bindings — no overrides.
    bindings: createMapper({ humanSlots: [0, 1, 2, 3] }),
    // D4 portraits: default to the failed-preload shape (magenta fallback);
    // portrait tests pass fakeFightersAtlas().
    fighters: null as Atlas | null,
    goto(title: string, arg?: unknown): void { nav.push([title, arg]); },
    gotoArg: undefined,
    quit(): void {},
  };
  return Object.assign(base, over, { nav, pushed }) as SceneCtx & { nav: Array<[string, unknown]>; pushed: unknown[] };
}

/** Stand-in fighters atlas (D4 portraits): one 48×48 `<id>_idle` frame per
 * archetype; unknown keys throw exactly like the real frameIndex. */
function fakeFightersAtlas(): Atlas {
  const frames = new Map(
    CHAR_IDS.map((id, i) => [`${id}_idle`, { name: `${id}_idle`, x: i * 48, y: 0, w: 48, h: 48 }]),
  );
  return {
    image: {} as Atlas["image"],
    frame(key: string) {
      const f = frames.get(key);
      if (f === undefined) throw new Error(`missing frame "${key}"`);
      return f;
    },
  };
}

/** Stand-in art bundle (6.2 flash test): real blits for the six `<id>_idle`
 * frames, throwing frame() elsewhere so the magenta policy kicks in — the
 * flash overlay draws over both paths. */
function fakeArtAssets(): Omit<Assets, "sheets" | "stages"> {
  const idle = CHAR_IDS.map((id) => `${id}_idle`);
  const atlas = (): Atlas => ({
    image: { width: 64, height: 64 } as unknown as Atlas["image"],
    frame(key: string) {
      const i = idle.indexOf(key);
      if (i < 0) throw new Error(`missing frame "${key}"`);
      return { name: key, x: i * 48, y: 0, w: 48, h: 48 };
    },
  });
  return { fighters: atlas(), props: atlas(), fx: atlas(), bg: atlas() };
}

function setupWith(mode: "ffa" | "teams", joined = 1): MatchSetup {
  const slots = freshSlots();
  for (let i = 0; i < joined; i++) slots[i]!.joined = true;
  return {
    mode,
    selectSlots: slots,
    humans: slots.map((s, i): number => (s.joined ? i : -1)).filter((i) => i >= 0),
    padsBySlot: {},
    stageId: "grassland-dojo",
    seed: 123456789,
  };
}

// --- content injected from disk (loader.test.ts pattern) ------------------------

let cache: ContentCache;
let simCtx: SimContext;

beforeAll(async () => {
  const ids = ["brawler", "swordsman", "fire-caster", "ice-caster", "ninja", "support-mage"];
  const inject: Record<string, unknown> = {};
  for (const id of ids) {
    inject[`characters/${id}.json`] = JSON.parse(
      await Bun.file(new URL(`../../src/data/characters/${id}.json`, import.meta.url)).text(),
    );
  }
  for (const sid of ["grassland-dojo", "rooftop-night"]) {
    inject[`stages/${sid}.json`] = JSON.parse(
      await Bun.file(new URL(`../../src/data/stages/${sid}.json`, import.meta.url)).text(),
    );
  }
  inject["weapons.json"] = await Bun.file(new URL("../../src/data/weapons.json", import.meta.url)).json();
  inject["items.json"] = await Bun.file(new URL("../../src/data/items.json", import.meta.url)).json();
  cache = await loadAllContent(inject);
  simCtx = { sheets: cache.sheets, weapons: cache.weapons, items: cache.items };
});

function stagesMap(): Map<string, (typeof cache.stages) extends ReadonlyMap<string, infer V> ? V : never> {
  return new Map(cache.stages.entries());
}

// --- flow model -------------------------------------------------------------------

describe("flow model", () => {
  test("freshSlots fills 8 with cycling archetypes", () => {
    const s = freshSlots();
    expect(s).toHaveLength(8);
    expect(s.every((x) => !x.joined && x.charId.length > 0)).toBe(true);
    // Archetypes cycle roster order across the 8 slots.
    expect(s[0]!.charId).toBe(s[6]!.charId);
  });

  test("team cycle Independent→Red→Blue→Independent", () => {
    expect(cycleTeam("independent")).toBe("red");
    expect(cycleTeam("red")).toBe("blue");
    expect(cycleTeam("blue")).toBe("independent");
  });

  test("ffa forces everyone independent", () => {
    const slots: SelectSlot[] = freshSlots().map((s, i) => ({
      ...s,
      team: i % 2 === 0 ? "red" : "blue",
      joined: i < 2,
    }));
    const cfgs = buildSlotConfigs(slots, "ffa");
    expect(cfgs.every((c) => c.team === "independent")).toBe(true);
    expect(cfgs.filter((c) => c.isHuman)).toHaveLength(2);
    expect(cfgs.filter((c) => !c.isHuman)).toHaveLength(6);
  });

  test("teams mode deals bots to red/blue, never independent", () => {
    const slots = freshSlots();
    slots[0]!.joined = true;
    slots[0]!.team = "red";
    slots[1]!.joined = true;
    slots[1]!.team = "blue";
    const cfgs = buildSlotConfigs(slots, "teams");
    expect(cfgs[0]).toMatchObject({ isHuman: true, team: "red" });
    expect(cfgs[1]).toMatchObject({ isHuman: true, team: "blue" });
    expect(cfgs.slice(2).every((c) => c.team !== "independent")).toBe(true);
  });
});

// --- title scene --------------------------------------------------------------------

import { createTitleScene } from "../../src/ui/scenes/title";

describe("title scene", () => {
  test("any joined player's Attack advances to mode", () => {
    const scene = createTitleScene([0]);
    const ctx = fakeCtx();
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Comma"));   // P1 attack
    doc.dispatch("keydown", fakeKey("KeyF"));    // P2 attack also advances
    expect(ctx.nav.map(([t]) => t)).toEqual(["mode"]);
    scene.exit();
  });

  test("non-attack keys do not advance", () => {
    const scene = createTitleScene([0]);
    const ctx = fakeCtx();
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("ArrowLeft"));
    doc.dispatch("keydown", fakeKey("Slash"));
    expect(ctx.nav).toHaveLength(0);
    scene.exit();
  });

  test("menu is selected immediately, with no press-attack gate (match-setup spec)", () => {
    const scene = createTitleScene([0]);
    const ctx = fakeCtx();
    scene.enter(ctx);
    const root = scene.root as unknown as FakeElement;
    const items = root.querySelectorAll(".title-item");
    expect(items).toHaveLength(3);
    const selected = items.filter((i) => i.classList.contains("selected"));
    expect(selected).toHaveLength(1);            // exactly one, from construction
    expect(root.querySelectorAll(".press-attack")).toHaveLength(0);  // gate is gone
    scene.exit();
  });

  test("footer SOUND toggle flips the label and persists tiny.muted", () => {
    const store = new Map<string, string>();
    const audio = createAudio({
      storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    });
    const scene = createTitleScene([0]);
    const ctx = fakeCtx({ audio });
    scene.enter(ctx);
    const sound = (scene.root as unknown as FakeElement).querySelectorAll(".card")
      .find((c) => c.textContent.startsWith("SOUND"));
    expect(sound).toBeDefined();
    expect(sound!.textContent).toBe("SOUND: ON");     // engine starts unmuted
    sound!.dispatch("click");
    expect(sound!.textContent).toBe("SOUND: OFF");    // label reflects toggleMute()
    expect(store.get("tiny.muted")).toBe("true");     // persisted by audio.ts
    sound!.dispatch("click");
    expect(sound!.textContent).toBe("SOUND: ON");
    expect(store.get("tiny.muted")).toBe("false");
    scene.exit();
  });

  test("initial SOUND label reflects a persisted mute (isMuted)", () => {
    const store = new Map<string, string>([["tiny.muted", "true"]]);
    const audio = createAudio({
      storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    });
    const scene = createTitleScene([0]);
    scene.enter(fakeCtx({ audio }));
    const sound = (scene.root as unknown as FakeElement).querySelectorAll(".card")
      .find((c) => c.textContent.startsWith("SOUND"));
    expect(sound!.textContent).toBe("SOUND: OFF");
    scene.exit();
  });

  test("gamepad d-pad down then attack activates the second menu item", () => {
    const g = globalThis as { navigator?: unknown };
    const saved = g.navigator;
    let down = false;
    let attack = false;
    g.navigator = {
      getGamepads: () => [
        {
          axes: [0, 0],
          buttons: Array.from({ length: 17 }, (_, i) => ({
            pressed: (i === 13 && down) || (i === 2 && attack),
          })),
        },
      ],
    };
    try {
      const scene = createTitleScene([0]);
      const ctx = fakeCtx();
      scene.enter(ctx);
      down = true;
      scene.update(16);        // d-pad down edge → cursor onto CONTROLS
      down = false;
      scene.update(16);        // release latched (no edge)
      attack = true;
      scene.update(16);        // attack edge → activate selected item
      expect(ctx.pushed).toHaveLength(1);            // Controls pushed, not goto
      scene.exit();
    } finally {
      g.navigator = saved;
    }
  });
});

// --- select scene ----------------------------------------------------------------------

import { createSelectScene } from "../../src/ui/scenes/select";

describe("select scene", () => {
  test("join on Attack, cycle team on Defend, confirm on Jump hands off setup", () => {
    const scene = createSelectScene();
    const ctx = fakeCtx();
    ctx.gotoArg = setupWith("ffa");
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Comma"));   // P1 joins
    doc.dispatch("keydown", fakeKey("Slash"));   // team → red
    doc.dispatch("keydown", fakeKey("Slash"));   // team → blue
    doc.dispatch("keydown", fakeKey("Period"));  // confirm
    expect(ctx.nav).toHaveLength(1);
    expect(ctx.nav[0]![0]).toBe("stage-select");
    const handed = ctx.nav[0]![1] as MatchSetup;
    expect(handed.selectSlots[0]).toEqual({ joined: true, charId: "brawler", team: "blue" });
    expect(handed.selectSlots[1]!.joined).toBe(false);
    scene.exit();
  });

  test("attack while joined toggles back out", () => {
    const scene = createSelectScene();
    const ctx = fakeCtx();
    ctx.gotoArg = setupWith("ffa");
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Comma"));  // join
    doc.dispatch("keydown", fakeKey("Comma"));  // un-join
    doc.dispatch("keydown", fakeKey("Period")); // confirm
    const handed = ctx.nav[0]?.[1] as MatchSetup | undefined;
    if (handed !== undefined) expect(handed.selectSlots[0]!.joined).toBe(false);
    scene.exit();
  });

  test("duplicate picks allowed across players", () => {
    const scene = createSelectScene();
    const ctx = fakeCtx();
    ctx.gotoArg = setupWith("ffa");
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Comma"));  // P1 joins brawler
    doc.dispatch("keydown", fakeKey("KeyF"));   // P2 joins brawler too — no error
    scene.exit();
  });
  test("pointer tap joins the first free slot as the tapped portrait and confirms", () => {
    const scene = createSelectScene();
    const ctx = fakeCtx();
    ctx.gotoArg = setupWith("ffa", 0);   // nobody joined yet
    scene.enter(ctx);
    const root = scene.root as unknown as FakeElement;
    const cells = root.querySelectorAll(".char-cell");
    expect(cells).toHaveLength(6);
    cells[1]!.dispatch("click");
    const confirmBtn = root.querySelectorAll(".card").find((c: FakeElement) => c.textContent === "CONFIRM");
    expect(confirmBtn).toBeDefined();
    confirmBtn!.dispatch("click");
    expect(ctx.nav).toHaveLength(1);
    expect(ctx.nav[0]![0]).toBe("stage-select");
    const handed = ctx.nav[0]![1] as MatchSetup;
    expect(handed.selectSlots[0]).toEqual({ joined: true, charId: "swordsman", team: "independent" });
    scene.exit();
  });

  test("each cell blits a portrait canvas from the fighters atlas (5.1)", () => {
    const scene = createSelectScene();
    const ctx = fakeCtx({ fighters: fakeFightersAtlas() });
    ctx.gotoArg = setupWith("ffa", 0);
    scene.enter(ctx);
    const root = scene.root as unknown as FakeElement;
    const portraits = root.querySelectorAll("canvas");
    expect(portraits).toHaveLength(6);
    for (const [i, p] of portraits.entries()) {
      expect(p.width).toBe(48);          // blitted from the atlas frame rect
      expect(p.classList.contains("portrait")).toBe(true);
      expect(p.style.display).toBe("");
      // exactly one portrait per character cell
      expect(root.querySelectorAll(".char-cell")[i]!.querySelectorAll("canvas")).toHaveLength(1);
    }
    expect(root.querySelectorAll(".char-cell").every((c) => !c.classList.contains("portrait-fallback"))).toBe(true);
    scene.exit();
  });

  test("atlas failure leaves the magenta fallback class on every cell (5.1)", () => {
    const scene = createSelectScene();
    const ctx = fakeCtx();               // fighters: null — preload failed
    ctx.gotoArg = setupWith("ffa", 0);
    scene.enter(ctx);
    const root = scene.root as unknown as FakeElement;
    const cells = root.querySelectorAll(".char-cell");
    expect(cells.every((c) => c.classList.contains("portrait-fallback"))).toBe(true);
    // hidden canvases + the char name remain as the fallback content
    expect(root.querySelectorAll("canvas").every((c) => c.style.display === "none")).toBe(true);
    expect(cells[0]!.querySelectorAll(".char-name")).toHaveLength(1);
    scene.exit();
  });

  test("P2's direction keys move P2's cursor and pick without touching P1's (5.2)", () => {
    const scene = createSelectScene();
    const ctx = fakeCtx();
    ctx.gotoArg = setupWith("ffa", 0);
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Comma"));  // P1 joins — cursor on brawler (cell 0)
    doc.dispatch("keydown", fakeKey("KeyF"));   // P2 joins — cursor on swordsman (cell 1)
    const root = scene.root as unknown as FakeElement;
    const cells = root.querySelectorAll(".char-cell");
    const inCell = (cellIdx: number, tag: string): boolean =>
      cells[cellIdx]!.querySelectorAll(".player-cursor").some((c) => c.textContent === tag);
    expect(inCell(0, "P1")).toBe(true);
    expect(inCell(1, "P2")).toBe(true);
    doc.dispatch("keydown", fakeKey("KeyD"));   // P2 right → fire-caster (cell 2)
    expect(inCell(2, "P2")).toBe(true);
    expect(inCell(1, "P2")).toBe(false);        // left the old cell
    expect(inCell(0, "P1")).toBe(true);         // P1's cursor untouched
    // Clamped to the 3-wide grid: right on the last column stays put (no wrap).
    doc.dispatch("keydown", fakeKey("KeyD"));
    expect(inCell(2, "P2")).toBe(true);
    expect(inCell(3, "P2")).toBe(false);
    doc.dispatch("keydown", fakeKey("KeyS"));   // P2 down → support-mage (cell 5)
    expect(inCell(5, "P2")).toBe(true);
    doc.dispatch("keydown", fakeKey("KeyS"));   // bottom row: down clamps
    expect(inCell(5, "P2")).toBe(true);
    doc.dispatch("keydown", fakeKey("KeyA"));   // P2 left → ninja (cell 4)
    expect(inCell(4, "P2")).toBe(true);
    // Cursor colors use PLAYER_COLORS.
    const p2cursor = root.querySelectorAll(".player-cursor").find((c) => c.textContent === "P2")!;
    expect(p2cursor.style.borderColor).toBe(PLAYER_COLORS[1]);
    // Confirm hands off the picks that followed the cursors.
    doc.dispatch("keydown", fakeKey("Period")); // P1 jump = global confirm
    const handed = ctx.nav[0]![1] as MatchSetup;
    expect(handed.selectSlots[1]!.charId).toBe("ninja");   // P2's pick followed its cursor
    expect(handed.selectSlots[0]!.charId).toBe("brawler"); // P1 unmoved
    scene.exit();
  });

  test("duplicate picks render two owner marks on the shared cell (5.2)", () => {
    const scene = createSelectScene();
    const ctx = fakeCtx();
    ctx.gotoArg = setupWith("ffa", 0);
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Comma"));  // P1 → brawler (cell 0)
    doc.dispatch("keydown", fakeKey("KeyF"));   // P2 → swordsman (cell 1)
    doc.dispatch("keydown", fakeKey("KeyA"));   // P2 left → brawler too (duplicate)
    const root = scene.root as unknown as FakeElement;
    const marks = root.querySelectorAll(".char-cell")[0]!.querySelectorAll(".owner-mark");
    expect(marks).toHaveLength(2);
    expect(marks.map((m) => m.textContent).sort()).toEqual(["P1", "P2"]);
    expect(marks[0]!.style.color).toBe(PLAYER_COLORS[0]);
    expect(marks[1]!.style.color).toBe(PLAYER_COLORS[1]);
    // The duplicate pick applies — no rejection.
    doc.dispatch("keydown", fakeKey("Period"));
    const handed = ctx.nav[0]![1] as MatchSetup;
    expect(handed.selectSlots[1]!.charId).toBe("brawler");
    scene.exit();
  });

  test("click with P1+P2 joined joins P3 (next free slot), not P1 (5.3)", () => {
    const scene = createSelectScene();
    const ctx = fakeCtx();
    ctx.gotoArg = setupWith("ffa", 0);
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Comma"));    // P1 joins
    doc.dispatch("keydown", fakeKey("KeyF"));     // P2 joins
    const root = scene.root as unknown as FakeElement;
    root.querySelectorAll(".char-cell")[4]!.dispatch("click");   // ninja cell
    expect(ctx.nav).toHaveLength(0);
    doc.dispatch("keydown", fakeKey("Period"));   // confirm
    const handed = ctx.nav[0]![1] as MatchSetup;
    expect(handed.selectSlots[2]).toEqual({ joined: true, charId: "ninja", team: "independent" });
    expect(handed.selectSlots[0]).toMatchObject({ joined: true, charId: "brawler" }); // untouched
    expect(handed.selectSlots[1]).toMatchObject({ joined: true, charId: "swordsman" });
    scene.exit();
  });

  test("click with every human joined re-picks the lowest joined player (P1) (5.3)", () => {
    const scene = createSelectScene();
    const ctx = fakeCtx();
    ctx.gotoArg = setupWith("ffa", 0);
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Comma"));    // P1
    doc.dispatch("keydown", fakeKey("KeyF"));     // P2
    doc.dispatch("keydown", fakeKey("Semicolon"));// P3
    doc.dispatch("keydown", fakeKey("Numpad0"));  // P4 — all four human slots joined
    const root = scene.root as unknown as FakeElement;
    root.querySelectorAll(".char-cell")[4]!.dispatch("click");   // ninja cell
    doc.dispatch("keydown", fakeKey("Period"));   // confirm
    const handed = ctx.nav[0]![1] as MatchSetup;
    expect(handed.selectSlots.filter((s) => s.joined)).toHaveLength(4);  // no 5th join
    expect(handed.selectSlots[0]!.charId).toBe("ninja");   // P1's pick moved
    expect(handed.selectSlots[1]!.charId).toBe("swordsman"); // others untouched
    expect(handed.selectSlots[2]!.charId).toBe("fire-caster");
    expect(handed.selectSlots[3]!.charId).toBe("ice-caster");
    scene.exit();
  });

  test("confirm with zero joined shows the join gate and never advances (5.4)", () => {
    const scene = createSelectScene();
    const ctx = fakeCtx();
    ctx.gotoArg = setupWith("ffa", 0);
    scene.enter(ctx);
    const root = scene.root as unknown as FakeElement;
    const gate = root.querySelectorAll(".join-gate")[0]!;
    expect(gate.textContent).toContain("ATTACK");  // guidance is shown while nobody joined
    expect(gate.style.display).toBe("");
    root.querySelectorAll(".card").find((c) => c.textContent === "CONFIRM")!.dispatch("click");
    expect(ctx.nav).toHaveLength(0);               // flow stays on Fighter Select
    expect(gate.style.display).toBe("");           // guidance still shown
    // Joining hides the gate; confirm then advances.
    doc.dispatch("keydown", fakeKey("Comma"));
    expect(gate.style.display).toBe("none");
    doc.dispatch("keydown", fakeKey("Period"));
    expect(ctx.nav.map(([t]) => t)).toEqual(["stage-select"]);
    scene.exit();
  });

  test("chips show P# · pick · team in the player color and track team cycles (5.4)", () => {
    const scene = createSelectScene();
    const ctx = fakeCtx();
    ctx.gotoArg = setupWith("ffa", 0);
    scene.enter(ctx);
    const root = scene.root as unknown as FakeElement;
    const chip = root.querySelectorAll(".chip")[0]!;
    expect(chip.style.display).toBe("none");       // unjoined → hidden
    doc.dispatch("keydown", fakeKey("Comma"));     // P1 joins
    expect(chip.style.display).toBe("");
    expect(chip.textContent).toBe("P1 · brawler · independent");
    expect(chip.style.borderColor).toBe(PLAYER_COLORS[0]);
    expect(chip.style.color).toBe(TEAM_COLORS.independent);
    doc.dispatch("keydown", fakeKey("Slash"));     // team → red
    expect(chip.textContent).toBe("P1 · brawler · red");
    expect(chip.style.color).toBe(TEAM_COLORS.red);
    doc.dispatch("keydown", fakeKey("ArrowRight"));// P1 cursor right → pick follows
    expect(chip.textContent).toBe("P1 · swordsman · red");
    scene.exit();
  });
});

describe("select gamepad join", () => {
  test("pad attack press joins the next open slot and records padsBySlot", () => {
    const g = globalThis as { navigator?: unknown };
    const saved = g.navigator;
    g.navigator = {
      getGamepads: () => [
        { axes: [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 2 })) },
      ],
    };
    try {
      const scene = createSelectScene();
      const ctx = fakeCtx();
      const setup = setupWith("ffa");
      ctx.gotoArg = setup;
      scene.enter(ctx);
      scene.update(16);
      const setup2 = ctx.gotoArg as MatchSetup;
      expect(setup2.padsBySlot[0]).toBe(0);
      expect(Object.keys(setup2.padsBySlot)).toEqual(["0"]);
      scene.exit();
    } finally {
      g.navigator = saved;
    }
  });

  test("same pad pressing attack twice claims exactly one slot", () => {
    const g = globalThis as { navigator?: unknown };
    const saved = g.navigator;
    let attackDown = true; // held when the scene enters
    g.navigator = {
      getGamepads: () => [
        { axes: [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 2 && attackDown })) },
      ],
    };
    try {
      const scene = createSelectScene();
      const ctx = fakeCtx();
      const setup = setupWith("ffa");
      ctx.gotoArg = setup;
      scene.enter(ctx);
      scene.update(16);     // rising edge 1 → pad 0 claims slot 0
      attackDown = false;   // release…
      scene.update(16);     // …observed by this poll (no edge)
      attackDown = true;    // …re-press
      scene.update(16);     // rising edge 2 — same pad must NOT take slot 1
      const setup2 = ctx.gotoArg as MatchSetup;
      expect(setup2.padsBySlot).toEqual({ 0: 0 });
      scene.exit();
    } finally {
      g.navigator = saved;
    }
  });

  // Regression (final review): re-entering select with the SAME setup object
  // (rematch flow) reset `slots` but not `setup.padsBySlot`, so a pad that
  // joined the previous match was permanently refused by joinPad's
  // includes-check — the pad could never join again.
  test("pad re-joins after re-entering select with the same setup (padsBySlot reset)", () => {
    const g = globalThis as { navigator?: unknown };
    const saved = g.navigator;
    let attackDown = false;
    g.navigator = {
      getGamepads: () => [
        { axes: [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 2 && attackDown })) },
      ],
    };
    try {
      const scene = createSelectScene();
      const ctx = fakeCtx();
      const setup = setupWith("ffa");
      ctx.gotoArg = setup;
      scene.enter(ctx);
      attackDown = true;
      scene.update(16);                     // rising edge → pad 0 claims slot 0
      expect(setup.padsBySlot[0]).toBe(0);
      attackDown = false;
      scene.update(16);                     // release observed by this poll
      scene.exit();
      scene.enter(ctx);                     // rematch: SAME setup, gotoArg unchanged
      expect(Object.keys(setup.padsBySlot)).toHaveLength(0); // stale claim cleared
      attackDown = true;
      scene.update(16);                     // rising edge → pad 0 must join AGAIN
      expect(setup.padsBySlot[0]).toBe(0);
      doc.dispatch("keydown", fakeKey("Period"));             // confirm hands over join state
      const handed = ctx.nav[0]![1] as MatchSetup;
      expect(handed.selectSlots[0]!.joined).toBe(true);       // pad-joined slot stayed joined
      scene.exit();
    } finally {
      g.navigator = saved;
    }
  });

  test("pad 1 taking slot 0 does not block slot 1 (per-slot pad check)", () => {
    const g = globalThis as { navigator?: unknown };
    const saved = g.navigator;
    g.navigator = {
      getGamepads: () => [
        null, // index 0 disconnected — sparse arrays must stay positional
        { axes: [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 2 })) },
      ],
    };
    try {
      const scene = createSelectScene();
      const ctx = fakeCtx();
      const setup = setupWith("ffa");
      ctx.gotoArg = setup;
      scene.enter(ctx);
      scene.update(16);
      const setup2 = ctx.gotoArg as MatchSetup;
      expect(setup2.padsBySlot[0]).toBe(1);         // slot 0 took pad 1
      expect(setup2.padsBySlot[1]).toBeUndefined(); // slot 1 stays open
      scene.exit();
    } finally {
      g.navigator = saved;
    }
  });
});

// --- mode + stage-select scenes -----------------------------------------------------------

import { createModeScene } from "../../src/ui/scenes/mode";
import { createStageSelectScene } from "../../src/ui/scenes/stage-select";

describe("mode scene", () => {
  test("attack on cursor card opens select with seeded setup", () => {
    const scene = createModeScene([0]);
    const ctx = fakeCtx();
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Comma"));
    expect(ctx.nav).toHaveLength(1);
    expect(ctx.nav[0]![0]).toBe("select");
    const setup = ctx.nav[0]![1] as MatchSetup;
    expect(setup.mode).toBe("ffa");
    expect(setup.selectSlots).toHaveLength(8);
    expect(setup.seed).toBeGreaterThanOrEqual(0);
    expect(setup.seed).toBeLessThan(1e9);
    scene.exit();
  });

  test("right moves cursor onto teams card", () => {
    const scene = createModeScene([0]);
    const ctx = fakeCtx();
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("ArrowRight"));
    doc.dispatch("keydown", fakeKey("Comma"));
    expect((ctx.nav[0]![1] as MatchSetup).mode).toBe("teams");
    scene.exit();
  });

  test("defend, Escape and the BACK item all return to Title", () => {
    const scene = createModeScene([0]);
    const ctx = fakeCtx();
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Slash"));        // P1 defend
    expect(ctx.nav.map(([t]) => t)).toEqual(["title"]);
    scene.exit();

    const scene2 = createModeScene([0]);
    const ctx2 = fakeCtx();
    scene2.enter(ctx2);
    doc.dispatch("keydown", fakeKey("Escape"));
    expect(ctx2.nav.map(([t]) => t)).toEqual(["title"]);
    scene2.exit();

    const scene3 = createModeScene([0]);
    const ctx3 = fakeCtx();
    scene3.enter(ctx3);
    (scene3.root as unknown as FakeElement).querySelectorAll(".card")
      .find((c) => c.textContent === "BACK")!
      .dispatch("click");
    expect(ctx3.nav.map(([t]) => t)).toEqual(["title"]);
    scene3.exit();
  });

  test("exactly the selected card shows its one-line description", () => {
    const scene = createModeScene([0]);
    const ctx = fakeCtx();
    scene.enter(ctx);
    const descs = (scene.root as unknown as FakeElement).querySelectorAll(".mode-desc");
    expect(descs).toHaveLength(2);
    expect(descs[0]!.style.display).toBe("");         // FFA selected → visible
    expect(descs[1]!.style.display).toBe("none");
    doc.dispatch("keydown", fakeKey("ArrowRight"));   // cursor → TEAMS
    scene.update(16);                                 // syncDesc runs per tick
    expect(descs[0]!.style.display).toBe("none");
    expect(descs[1]!.style.display).toBe("");
    scene.exit();
  });
});

describe("stage-select scene", () => {
  test("cursor moves between two cards; attack confirms current card", () => {
    const scene = createStageSelectScene([0]);
    const ctx = fakeCtx();
    const setup = setupWith("ffa");
    ctx.gotoArg = setup;
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("ArrowRight"));
    doc.dispatch("keydown", fakeKey("Comma"));
    expect(ctx.nav).toHaveLength(1);
    expect((ctx.nav[0]![1] as MatchSetup).stageId).toBe("rooftop-night");
    scene.exit();
  });

  test("defend returns to select with the SAME MatchSetup", () => {
    const scene = createStageSelectScene([0]);
    const ctx = fakeCtx();
    const setup = setupWith("ffa");
    ctx.gotoArg = setup;
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Slash"));      // P1 defend
    expect(ctx.nav).toHaveLength(1);
    expect(ctx.nav[0]![0]).toBe("select");
    expect(ctx.nav[0]![1]).toBe(setup);             // identical object handed back
    expect((ctx.nav[0]![1] as MatchSetup).stageId).toBe("grassland-dojo"); // untouched
    scene.exit();
  });

  test("Escape and the BACK item also return to select with the same setup", () => {
    const scene = createStageSelectScene([0]);
    const ctx = fakeCtx();
    const setup = setupWith("ffa");
    ctx.gotoArg = setup;
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Escape"));
    expect(ctx.nav.map(([t]) => t)).toEqual(["select"]);
    expect(ctx.nav[0]![1]).toBe(setup);
    scene.exit();

    const scene2 = createStageSelectScene([0]);
    const ctx2 = fakeCtx();
    ctx2.gotoArg = setup;
    scene2.enter(ctx2);
    (scene2.root as unknown as FakeElement).querySelectorAll(".card")
      .find((c) => c.textContent === "BACK")!
      .dispatch("click");
    expect(ctx2.nav.map(([t]) => t)).toEqual(["select"]);
    expect(ctx2.nav[0]![1]).toBe(setup);
    scene2.exit();
  });

  test("seed is shown in a labeled chip with the rematch note", () => {
    const scene = createStageSelectScene([0]);
    const ctx = fakeCtx();
    ctx.gotoArg = setupWith("ffa");                  // seed 123456789
    scene.enter(ctx);
    const root = scene.root as unknown as FakeElement;
    const chip = root.querySelectorAll(".seed-chip");
    expect(chip).toHaveLength(1);
    expect(chip[0]!.textContent).toBe("SEED 123456789");
    const note = root.querySelectorAll(".seed");
    expect(note).toHaveLength(1);
    expect(note[0]!.textContent).toBe("rematch rolls a new seed");
    scene.exit();
  });

  test("each stage card shows a palette preview strip", () => {
    const scene = createStageSelectScene([0]);
    scene.enter(fakeCtx());
    const root = scene.root as unknown as FakeElement;
    const previews = root.querySelectorAll(".stage-preview");
    expect(previews).toHaveLength(2);
    expect(root.querySelectorAll(".stage-swatch")).toHaveLength(6);
    // Swatches carry the sampled palette colors.
    const first = previews[0]!.children[0] as FakeElement;
    expect(first.style.background).toMatch(/^#/);
    scene.exit();
  });
});

// --- battle scene (headless integration) -----------------------------------------------------

import { createBattleScene, FLASH_TICKS } from "../../src/ui/scenes/battle";

describe("battle scene", () => {
  test("spawns match, plays stage music, steps sim, feeds audio events", async () => {
    installFakeRaf();
    const heard: string[] = [];
    const music: string[] = [];
    const ctx = fakeCtx({
      audio: {
        onEvent: (e: { type: string }) => heard.push(e.type),
        playMusic: (stageId: string) => music.push(stageId),
        toggleMute: () => false,
      } as SceneCtx["audio"],
    });
    const scene = createBattleScene(
      () => ({ ctx: simCtx, stages: stagesMap() }),
      () => Promise.reject(new Error("no art in tests")),
    );
    ctx.gotoArg = setupWith("ffa", 1);
    scene.enter(ctx);
    expect(music).toEqual(["grassland-dojo"]);
    const ran = pumpFrames(600);            // ~10 simulated seconds
    expect(ran).toBeGreaterThan(0);
    scene.exit();                            // teardown stops the loop
    expect(pumpFrames(5)).toBe(0);           // loop dead after exit
  });

  test("esc opens pause overlay; active scene stays battle (overlay ≠ scene)", async () => {
    installFakeRaf();
    const overlays: FakeElement[] = [];
    const ctx = fakeCtx({
      sm: {
        overlay(root?: FakeElement) {
          if (root !== undefined) overlays.push(root);
        },
        closeOverlay: () => null,
        overlayOpen: false,
      } as unknown as SceneCtx["sm"],
    });
    const scene = createBattleScene(
      () => ({ ctx: simCtx, stages: stagesMap() }),
      () => Promise.reject(new Error("no art")),
    );
    ctx.gotoArg = setupWith("ffa", 1);
    scene.enter(ctx);
    pumpFrames(3);
    doc.dispatch("keydown", fakeKey("Escape"));
    expect(overlays).toHaveLength(1);
    scene.exit();
  });

  test("match end navigates to results with winner and K/D standings", async () => {
    installFakeRaf();
    const ctx = fakeCtx();
    const scene = createBattleScene(
      () => ({ ctx: simCtx, stages: stagesMap() }),
      () => Promise.reject(new Error("no art")),
    );
    ctx.gotoArg = setupWith("ffa", 1);
    scene.enter(ctx);
    // Deterministic seed + neutral human input → fixed outcome. FFA is last
    // man standing: the match runs until one fighter remains (7 KOs), not
    // until the first kill. Cap far above; break once the transition lands.
    for (let i = 0; i < 40_000 && ctx.nav.length === 0; i++) pumpFrames(60);
    expect(ctx.nav.length).toBeGreaterThan(0);
    const [target, payload] = ctx.nav[0]!;
    expect(target).toBe("results");
    const outcome = (payload as { outcome: { winnerTeam: string; kd: Array<{ kills: number; deaths: number }> } }).outcome;
    expect(outcome.winnerTeam).toBe("independent");
    expect(outcome.kd).toHaveLength(8);
    const totalDeaths = outcome.kd.reduce((sum, r) => sum + r.deaths, 0);
    expect(totalDeaths).toBe(7);                    // one survivor, seven KOs
    const totalKills = outcome.kd.reduce((sum, r) => sum + r.kills, 0);
    expect(totalKills).toBe(totalDeaths);           // every KO credited exactly once
    scene.exit();
  }, 20_000);
});

// --- pause overlay on the kit menu controller (battle-hud 6.3/6.4) ---------------------

interface PauseHarness {
  ctx: ReturnType<typeof fakeCtx>;
  scene: ReturnType<typeof createBattleScene>;
  /** Overlay stack mirror: sm.overlay pushes, sm.closeOverlay pops. */
  stack: FakeElement[];
  store: Map<string, string>;
}

/** Battle with a recording overlay stack and a real audio engine over a fake
 * store, so pause close paths and the MUTE item's persistence are observable. */
function openPauseBattle(store = new Map<string, string>()): PauseHarness {
  installFakeRaf();
  const stack: FakeElement[] = [];
  const ctx = fakeCtx({
    sm: {
      // Mirrors SceneManager.overlay: accepts a bare element OR a `{root}`
      // carrier (PauseOverlay) and records the element itself.
      overlay(arg?: unknown) {
        if (arg === undefined) return;
        const carrier = arg as { root?: FakeElement };
        stack.push(carrier.root !== undefined ? carrier.root : (arg as FakeElement));
      },
      closeOverlay() { return stack.pop() ?? null; },
      overlayOpen: false,
      push() {},
      pop() {},
    } as unknown as SceneCtx["sm"],
    audio: createAudio({
      storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    }),
  });
  const scene = createBattleScene(
    () => ({ ctx: simCtx, stages: stagesMap() }),
    () => Promise.reject(new Error("no art")),
  );
  ctx.gotoArg = setupWith("ffa", 1);
  scene.enter(ctx);
  pumpFrames(2);
  return { ctx, scene, stack, store };
}

function pauseCards(h: PauseHarness): FakeElement[] {
  return h.stack[h.stack.length - 1]!.querySelectorAll(".card");
}

describe("pause overlay on kit menu() (battle-hud 6.3)", () => {
  test("RESUME is selected by default — exactly one selected item from construction", () => {
    const h = openPauseBattle();
    doc.dispatch("keydown", fakeKey("Escape"));
    expect(h.stack).toHaveLength(1);
    const selected = h.stack[0]!.querySelectorAll(".selected");
    expect(selected).toHaveLength(1);
    expect(selected[0]!.textContent).toBe("RESUME");
    h.scene.exit();
  });

  test("Escape toggles pause closed (pause control again) and can reopen it", () => {
    const h = openPauseBattle();
    doc.dispatch("keydown", fakeKey("Escape"));
    expect(h.stack).toHaveLength(1);
    doc.dispatch("keydown", fakeKey("Escape"));
    expect(h.stack).toHaveLength(0);
    // Reopening works — proves closePause really cleared the `paused` gate.
    doc.dispatch("keydown", fakeKey("Escape"));
    expect(h.stack).toHaveLength(1);
    h.scene.exit();
  });

  test("click on RESUME resumes (overlay pops)", () => {
    const h = openPauseBattle();
    doc.dispatch("keydown", fakeKey("Escape"));
    pauseCards(h).find((c) => c.textContent === "RESUME")!.dispatch("click");
    expect(h.stack).toHaveLength(0);
    h.scene.exit();
  });

  test("gamepad confirm resumes; gamepad defend backs out", () => {
    const g = globalThis as { navigator?: unknown };
    const saved = g.navigator;
    let attack = false;
    let defend = false;
    g.navigator = {
      getGamepads: () => [
        {
          axes: [0, 0],
          buttons: Array.from({ length: 17 }, (_, i) => ({
            pressed: (i === 2 && attack) || (i === 1 && defend),
          })),
        },
      ],
    };
    try {
      const h = openPauseBattle();
      doc.dispatch("keydown", fakeKey("Escape"));
      attack = true;
      h.scene.update(16);                    // confirm edge → RESUME activates
      expect(h.stack).toHaveLength(0);
      doc.dispatch("keydown", fakeKey("Escape"));  // open pause again
      attack = false;
      defend = true;
      h.scene.update(16);                    // defend edge → backs out
      expect(h.stack).toHaveLength(0);
      h.scene.exit();
    } finally {
      g.navigator = saved;
    }
  });

  test("REMAP keeps its behavior: down+attack swaps pause for the remap overlay, CLOSE restores pause", () => {
    const h = openPauseBattle();
    doc.dispatch("keydown", fakeKey("Escape"));
    doc.dispatch("keydown", fakeKey("ArrowDown"));   // cursor → REMAP
    doc.dispatch("keydown", fakeKey("Comma"));       // P1 attack activates
    expect(h.stack).toHaveLength(1);
    expect(h.stack[0]!.classList.contains("remap")).toBe(true);
    h.stack[0]!.querySelectorAll(".card").find((c) => c.textContent === "CLOSE")!.dispatch("click");
    expect(h.stack).toHaveLength(1);
    expect(h.stack[0]!.classList.contains("pause")).toBe(true);
    h.scene.exit();
  });

  test("QUIT keeps its behavior: cursor down×3 + attack tears down and navigates to title", () => {
    const h = openPauseBattle();
    doc.dispatch("keydown", fakeKey("Escape"));
    doc.dispatch("keydown", fakeKey("ArrowDown"));
    doc.dispatch("keydown", fakeKey("ArrowDown"));
    doc.dispatch("keydown", fakeKey("ArrowDown"));   // cursor → QUIT TO MENU
    doc.dispatch("keydown", fakeKey("Comma"));
    expect(h.stack).toHaveLength(0);
    expect(h.ctx.nav.map(([t]) => t)).toEqual(["title"]);
  });
});

describe("pause MUTE item (battle-hud 6.4)", () => {
  test("SOUND toggle flips the label and persists tiny.muted", () => {
    const h = openPauseBattle();
    doc.dispatch("keydown", fakeKey("Escape"));
    const sound = pauseCards(h).find((c) => c.textContent.startsWith("SOUND"))!;
    expect(sound.textContent).toBe("SOUND: ON");     // engine starts unmuted
    sound.dispatch("click");
    expect(sound.textContent).toBe("SOUND: OFF");    // label reflects toggleMute()
    expect(h.store.get("tiny.muted")).toBe("true");  // persisted by audio.ts
    sound.dispatch("click");
    expect(sound.textContent).toBe("SOUND: ON");
    expect(h.store.get("tiny.muted")).toBe("false");
    h.scene.exit();
  });

  test("SOUND label reflects a persisted mute when pause opens (isMuted initial paint)", () => {
    const h = openPauseBattle(new Map([["tiny.muted", "true"]]));
    doc.dispatch("keydown", fakeKey("Escape"));
    expect(pauseCards(h).find((c) => c.textContent.startsWith("SOUND"))!.textContent).toBe("SOUND: OFF");
    h.scene.exit();
  });
});

// --- battle hit-flash on the canvas (battle-hud 6.2) -----------------------------------

describe("battle hit-flash canvas snapshot (battle-hud 6.2)", () => {
  test("a landed hit paints a visible flash overlay that clears again", async () => {
    installFakeRaf();
    const heard: string[] = [];
    const ctx = fakeCtx({
      audio: {
        onEvent: (e: { type: string }) => heard.push(e.type),
        playMusic() {},
        toggleMute: () => false,
      } as SceneCtx["audio"],
    });
    // Per-frame flash probe: tintFlash is the only renderer op drawn at
    // alpha < 1, so "alpha<1 fillRect" uniquely marks flash frames; the D1
    // clearRect is the frame boundary that resets the flag.
    const probe = {
      globalAlpha: 1,
      stack: [] as number[],
      frameFlash: false,
      maxFlashAlpha: 0,
      save() { this.stack.push(this.globalAlpha); },
      restore() { const a = this.stack.pop(); if (a !== undefined) this.globalAlpha = a; },
      setTransform() {},
      clearRect() { this.frameFlash = false; },
      fillRect() {
        if (this.globalAlpha < 1 && this.globalAlpha > 0) {
          this.frameFlash = true;
          this.maxFlashAlpha = Math.max(this.maxFlashAlpha, this.globalAlpha);
        }
      },
      drawImage() {},
      beginPath() {},
      ellipse() {},
      stroke() {},
      fillText() {},
      translate() {},
      scale() {},
      imageSmoothingEnabled: true,
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      font: "",
      textAlign: "left" as CanvasTextAlign,
    };
    const canvas = new FakeElement("canvas");
    canvas.id = "game";
    canvas.width = 960;
    canvas.height = 540;
    (canvas as unknown as { getContext: () => unknown }).getContext = () => probe;
    doc.appendChild(canvas);
    const scene = createBattleScene(
      () => ({ ctx: simCtx, stages: stagesMap() }),
      () => Promise.resolve(fakeArtAssets()),
    );
    ctx.gotoArg = setupWith("ffa", 1);
    scene.enter(ctx);
    await new Promise((resolve) => setTimeout(resolve, 0)); // art promise settles
    const flags: boolean[] = [];
    const origWarn = console.warn;
    console.warn = () => {};                 // magenta placeholders expected
    try {
      for (let guard = 0; guard < 7200; guard++) {
        if (pumpFrames(1) === 0) break;      // loop stopped (match finished)
        flags.push(probe.frameFlash);
        const first = flags.indexOf(true);
        if (first >= 0 && flags.length > first + FLASH_TICKS + 20) break;
      }
    } finally {
      console.warn = origWarn;
    }
    expect(heard).toContain("hit");                    // a hit event fired
    const first = flags.indexOf(true);
    expect(first).toBeGreaterThanOrEqual(0);           // flash became visible
    expect(flags.slice(first).includes(false)).toBe(true); // …and cleared after
    expect(probe.maxFlashAlpha).toBeGreaterThan(0);    // visible, not invisible
    expect(probe.maxFlashAlpha).toBeLessThanOrEqual(0.6);
    scene.exit();
    doc.removeChild(canvas);
  }, 20_000);
});

// --- battle canvas clear (display-scaling D1) ------------------------------------------

describe("battle canvas clear (display-scaling D1)", () => {
  test("draw wipes the full backing store under identity, then restores the fit transform", () => {
    installFakeRaf();
    const ops: Array<Record<string, number | string>> = [];
    const ctx2d = {
      save: (): void => {
        ops.push({ op: "save" });
      },
      setTransform: (a: number, b: number, c: number, d: number, e: number, f: number): void => {
        ops.push({ op: "setTransform", a, b, c, d, e, f });
      },
      clearRect: (x: number, y: number, w: number, h: number): void => {
        ops.push({ op: "clearRect", x, y, w, h });
      },
      restore: (): void => {
        ops.push({ op: "restore" });
      },
    };
    // Stand-in #game sized like a DPR-scaled backing store (as installCanvasFit
    // leaves it): the clear must cover ALL of it, not the 960×540 logical box.
    const canvas = new FakeElement("canvas");
    canvas.id = "game";
    canvas.width = 2560;
    canvas.height = 1440;
    (canvas as unknown as { getContext: () => unknown }).getContext = () => ctx2d;
    doc.appendChild(canvas);
    const ctx = fakeCtx();
    const scene = createBattleScene(
      () => ({ ctx: simCtx, stages: stagesMap() }),
      () => Promise.reject(new Error("no art")),
    );
    try {
      ctx.gotoArg = setupWith("ffa", 1);
      scene.enter(ctx);
      pumpFrames(2);                         // prime + first rendered frame
      const clearIdx = ops.findIndex((o) => o.op === "clearRect");
      expect(clearIdx).toBeGreaterThan(-1);
      expect(ops.slice(clearIdx - 2, clearIdx + 2)).toEqual([
        { op: "save" },
        { op: "setTransform", a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },  // identity reset
        { op: "clearRect", x: 0, y: 0, w: 2560, h: 1440 },           // full backing store
        { op: "restore" },                                           // fit transform re-applied
      ]);
    } finally {
      scene.exit();                          // stops the battle loop
      doc.removeChild(canvas);
    }
  });
});

// --- title menu + controls ------------------------------------------------------------

import { createControlsScene, createAboutScene } from "../../src/ui/scenes/controls";

describe("title menu", () => {
  test("attack on default cursor (VS MODE) still goes straight to mode", () => {
    const scene = createTitleScene();
    const ctx = fakeCtx();
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("Comma"));
    expect(ctx.nav[0]![0]).toBe("mode");
    scene.exit();
  });

  test("down then attack pushes Controls; Defend pops back to title", () => {
    const scene = createTitleScene();
    const ctx = fakeCtx();
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("ArrowDown"));
    doc.dispatch("keydown", fakeKey("Comma"));
    expect(ctx.pushed).toHaveLength(1);              // Controls pushed, not a goto
    scene.exit();

    const controls = createControlsScene();
    const ctx2 = fakeCtx();
    controls.enter(ctx2);
    doc.dispatch("keydown", fakeKey("Slash"));       // P1 defend
    expect(ctx2.pushed).toEqual(["pop"]);
    controls.exit();
  });

  test("attack on ABOUT pushes the about scene", () => {
    const scene = createTitleScene();
    const ctx = fakeCtx();
    scene.enter(ctx);
    doc.dispatch("keydown", fakeKey("ArrowDown"));
    doc.dispatch("keydown", fakeKey("ArrowDown"));
    doc.dispatch("keydown", fakeKey("Comma"));
    expect(ctx.pushed).toHaveLength(1);
    scene.exit();
  });
});

describe("controls scene", () => {
  test("defend does NOT pop while an overlay is open", () => {
    const controls = createControlsScene();
    const ctx = fakeCtx({ sm: { overlay() {}, closeOverlay() {}, overlayOpen: true, push() {}, pop() {} } as never });
    controls.enter(ctx);
    doc.dispatch("keydown", fakeKey("Slash"));
    expect(ctx.pushed).toEqual([]);                  // guard held
    controls.exit();
  });

  test("about scene renders text and pops on defend", () => {
    const about = createAboutScene();
    const ctx = fakeCtx();
    about.enter(ctx);
    expect(about.root.textContent!.length).toBeGreaterThan(50);
    doc.dispatch("keydown", fakeKey("Slash"));
    expect(ctx.pushed).toEqual(["pop"]);
    about.exit();
  });
});

// --- results scene on the kit menu controller (results-presentation 7.1/7.2) ------------

import { createResultsScene } from "../../src/ui/scenes/results";
import type { MatchOutcome } from "../../src/ui/scenes/results";

type KdRow = MatchOutcome["kd"][number];

function kdRow(slot: number, charId: string, team: KdRow["team"], isHuman: boolean, kills: number, deaths: number): KdRow {
  return { slot, charId, team, isHuman, kills, deaths };
}

/** Results scene entered with a finished-match payload under a fresh fake ctx. */
function enterResults(payload: { setup: MatchSetup; outcome: MatchOutcome }): {
  scene: ReturnType<typeof createResultsScene>;
  ctx: ReturnType<typeof fakeCtx>;
  root: FakeElement;
} {
  const scene = createResultsScene();
  const ctx = fakeCtx();
  ctx.gotoArg = payload;
  scene.enter(ctx);
  return { scene, ctx, root: scene.root as unknown as FakeElement };
}

describe("results scene", () => {
  const ffaSetup = setupWith("ffa", 2);
  const ffaOutcome: MatchOutcome = {
    winnerTeam: "independent",
    kd: [
      kdRow(1, "swordsman", "independent", false, 2, 1),
      kdRow(0, "brawler", "independent", true, 3, 1),
      kdRow(4, "ninja", "independent", false, 0, 1),
    ],
  };

  test("standings rows carry .kd-row, player colors and number/character/K-D (7.1)", () => {
    const { scene, root } = enterResults({ setup: ffaSetup, outcome: ffaOutcome });
    expect(root.querySelector(".standings")).toBeDefined();
    expect(root.querySelector(".banner")).toBeDefined();
    const rows = root.querySelectorAll(".kd-row");
    expect(rows).toHaveLength(3);
    // Sorted by kills desc: brawler (3K), swordsman (2K), ninja (0K).
    expect(rows[0]!.textContent).toContain("#1 brawler");
    expect(rows[0]!.textContent).toContain("3K / 1D");
    expect(rows[0]!.style.color).toBe(PLAYER_COLORS[0]);   // slot → player color
    expect(rows[1]!.textContent).toContain("#2 swordsman");
    expect(rows[1]!.textContent).toContain("(CPU)");
    expect(rows[1]!.style.color).toBe(PLAYER_COLORS[1]);
    // Beyond the four humans the row falls back to the team color.
    expect(rows[2]!.textContent).toContain("#5 ninja");
    expect(rows[2]!.style.color).toBe(TEAM_COLORS.independent);
    scene.exit();
  });

  test("team tags only for non-independent teams; banner paints the winner's team color (7.1)", () => {
    const setup = setupWith("teams", 2);
    const outcome: MatchOutcome = {
      winnerTeam: "red",
      kd: [
        kdRow(3, "ice-caster", "blue", false, 1, 1),
        kdRow(0, "brawler", "red", true, 2, 0),
      ],
    };
    const { scene, root } = enterResults({ setup, outcome });
    const rows = root.querySelectorAll(".kd-row");
    // Sorted by kills desc: brawler (2K, red) first, ice-caster (1K, blue) second.
    expect(rows[0]!.textContent).toContain("#1 brawler [RED]");
    expect(rows[1]!.textContent).toContain("#4 ice-caster (CPU) [BLUE]");
    const banner = root.querySelector(".banner")!;
    expect(banner.textContent).toBe("RED WINS");
    expect(banner.style.color).toBe(TEAM_COLORS.red);
    scene.exit();
  });

  test("FFA rows carry no team tag; a draw banner paints white", () => {
    const { scene, root } = enterResults({ setup: ffaSetup, outcome: ffaOutcome });
    for (const row of root.querySelectorAll(".kd-row")) {
      expect(row.textContent).not.toContain("[");
    }
    const draw = enterResults({
      setup: setupWith("ffa", 1),
      outcome: { winnerTeam: "draw", kd: [] },
    });
    const banner = draw.root.querySelector(".banner")!;
    expect(banner.textContent).toBe("DRAW");
    expect(banner.style.color).toBe("#fff");
    scene.exit();
    draw.scene.exit();
  });

  test("REMATCH is selected from construction; click starts a rematch with seed+1 (7.2)", () => {
    const setup = setupWith("ffa", 2);
    const { scene, ctx, root } = enterResults({ setup, outcome: ffaOutcome });
    const selected = root.querySelectorAll(".selected");
    expect(selected).toHaveLength(1);
    expect(selected[0]!.textContent).toBe("REMATCH");
    root.querySelectorAll(".card").find((c) => c.textContent === "REMATCH")!.dispatch("click");
    expect(ctx.nav).toHaveLength(1);
    const [target, arg] = ctx.nav[0]!;
    expect(target).toBe("battle");
    const handed = arg as MatchSetup;
    expect(handed.seed).toBe(setup.seed + 1);
    expect(handed.mode).toBe(setup.mode);
    expect(handed.stageId).toBe(setup.stageId);
    expect(handed.selectSlots).toBe(setup.selectSlots);   // shallow rematch: same slots
    scene.exit();
  });

  test("click CHARACTER SELECT returns to select with the same setup; click MENU returns to title (7.2)", () => {
    const setup = setupWith("ffa", 2);
    const { scene, ctx, root } = enterResults({ setup, outcome: ffaOutcome });
    const cards = root.querySelectorAll(".card");
    cards.find((c) => c.textContent === "CHARACTER SELECT")!.dispatch("click");
    cards.find((c) => c.textContent === "MENU")!.dispatch("click");
    expect(ctx.nav.map((n) => n[0])).toEqual(["select", "title"]);
    expect(ctx.nav[0]![1]).toBe(setup);
    scene.exit();
  });

  test("attack rematches, jump returns to select, defend returns to title (shortcuts kept)", () => {
    const setup = setupWith("ffa", 1);
    const { scene, ctx } = enterResults({ setup, outcome: ffaOutcome });
    doc.dispatch("keydown", fakeKey("Comma"));   // P1 attack → confirm REMATCH
    doc.dispatch("keydown", fakeKey("Period"));  // P1 jump → change setup
    doc.dispatch("keydown", fakeKey("Slash"));   // P1 defend → title
    expect(ctx.nav.map((n) => n[0])).toEqual(["battle", "select", "title"]);
    expect((ctx.nav[0]![1] as MatchSetup).seed).toBe(setup.seed + 1);
    expect(ctx.nav[1]![1]).toBe(setup);
    scene.exit();
  });

  test("hints list every action with the input that triggers it", () => {
    const { scene, root } = enterResults({ setup: ffaSetup, outcome: ffaOutcome });
    const hint = root.querySelector(".hint")!;
    expect(hint.textContent).toContain("Attack = rematch");
    expect(hint.textContent).toContain("Jump = change setup");
    expect(hint.textContent).toContain("Defend = menu");
    scene.exit();
  });

  test("gamepad confirm rematches; d-pad down + confirm changes setup; defend returns to title (7.2)", () => {
    const g = globalThis as { navigator?: unknown };
    const saved = g.navigator;
    let down = false;
    let attack = false;
    let defend = false;
    g.navigator = {
      getGamepads: () => [
        {
          axes: [0, 0],
          buttons: Array.from({ length: 17 }, (_, i) => ({
            pressed: (i === 13 && down) || (i === 2 && attack) || (i === 1 && defend),
          })),
        },
      ],
    };
    try {
      const a = enterResults({ setup: ffaSetup, outcome: ffaOutcome });
      attack = true;
      a.scene.update(16);                    // confirm edge → REMATCH (default cursor)
      attack = false;
      expect(a.ctx.nav).toHaveLength(1);
      expect(a.ctx.nav[0]![0]).toBe("battle");
      expect((a.ctx.nav[0]![1] as MatchSetup).seed).toBe(ffaSetup.seed + 1);
      a.scene.exit();

      const b = enterResults({ setup: ffaSetup, outcome: ffaOutcome });
      down = true;
      b.scene.update(16);                    // d-pad down edge → cursor onto CHARACTER SELECT
      down = false;
      b.scene.update(16);                    // release latched
      attack = true;
      b.scene.update(16);                    // confirm → change setup
      attack = false;
      expect(b.ctx.nav).toHaveLength(1);
      expect(b.ctx.nav[0]![0]).toBe("select");
      b.scene.exit();

      const c = enterResults({ setup: ffaSetup, outcome: ffaOutcome });
      defend = true;
      c.scene.update(16);                    // defend edge → title
      expect(c.ctx.nav).toHaveLength(1);
      expect(c.ctx.nav[0]![0]).toBe("title");
      c.scene.exit();
    } finally {
      g.navigator = saved;
    }
  });
});
