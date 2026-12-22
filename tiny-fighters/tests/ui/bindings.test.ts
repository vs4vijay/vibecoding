// tests/ui/bindings.test.ts — the live bindings pipeline (design D3,
// custom-bindings spec): one shared Mapper created at boot reaches gameplay,
// menus, the remap overlay and the Controls screen.
//
// 2.1 boot-level: a stored tiny.bindings.v1 override is visible on
//     ctx.bindings.bindings() after the main()-style context wiring.
// 2.2 gameplay: a persisted P1 attack remap changes which key fires attack in
//     a battle input poll; kit.onMenuKeys() routes through the same keymaps
//     (P1+P3 Quote/Enter fallback preserved).
// 2.3 overlay: a remap made via buildRemapOverlay mutates the shared mapper
//     (visible in bindings() without reload), persists immediately, and the
//     duplicate guard is surfaced.
// 2.4 controls: the scene renders effective bindings and marks customized
//     entries (key differs from DEFAULT_KEYMAPS).
import { describe, test, expect, beforeAll } from "bun:test";
import { FakeElement, fakeKey, makeFakeDocument } from "./fake-dom";
import { createMapper, BINDINGS_KEY } from "../../src/input/mapper";
import type { Mapper, StorageLike } from "../../src/input/mapper";
import { onMenuKeys } from "../../src/ui/kit";
import { SceneManager, type Scene, type SceneCtx } from "../../src/ui/scene-manager";
import { createSceneCtx, type SceneFactories } from "../../src/ui/context";
import { createBattleScene } from "../../src/ui/scenes/battle";
import { createControlsScene } from "../../src/ui/scenes/controls";
import { buildRemapOverlay } from "../../src/ui/overlays";
import { freshSlots } from "../../src/ui/flow";
import type { MatchSetup } from "../../src/ui/flow";
import { loadAllContent } from "../../src/content/loader";
import type { ContentCache } from "../../src/content/loader";
import type { SimContext } from "../../src/sim/world";

// --- fake DOM + rAF (scenes.test.ts pattern) -----------------------------------

const { doc } = makeFakeDocument();
(globalThis as { document: unknown }).document = doc;

let nextRafId = 1;
const rafById = new Map<number, FrameRequestCallback>();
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
function pumpFrames(count: number, stepMs = 1000 / 60): void {
  for (let i = 0; i < count; i++) {
    const entries = [...rafById.entries()];
    if (entries.length === 0) break;
    const [, cb] = entries[0]!;
    rafById.clear();
    rafNow += stepMs;
    cb(rafNow);
  }
}

class FakeStorage implements StorageLike {
  private m = new Map<string, string>();
  getItem(key: string): string | null { return this.m.get(key) ?? null; }
  setItem(key: string, value: string): void { this.m.set(key, value); }
}

function makeCtx(bindings: Mapper, over: Partial<SceneCtx> = {}): SceneCtx {
  return {
    sm: {
      overlay: (_root?: unknown) => {},
      closeOverlay: () => null,
      overlayOpen: false,
    } as unknown as SceneManager,
    audio: { onEvent() {}, playMusic() {}, toggleMute() { return false; } },
    bindings,
    fighters: null, // D4 portraits: battle scenes don't blit; tests pass a fake when needed
    goto() {},
    gotoArg: undefined,
    quit() {},
    ...over,
  };
}

// --- content injected from disk (scenes.test.ts pattern) -----------------------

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

// --- 2.1 shared mapper at boot --------------------------------------------------

describe("2.1 shared mapper at boot", () => {
  test("stored tiny.bindings.v1 override reaches ctx.bindings.bindings() after main()-style setup", () => {
    const storage = new FakeStorage();
    storage.setItem(BINDINGS_KEY, JSON.stringify({ 0: { attack: "KeyQ" } }));

    // Exactly the main.ts boot wiring (design D3): one createMapper +
    // one loadBindings, then handed to createSceneCtx.
    const bindings = createMapper({ humanSlots: [0, 1, 2, 3] });
    bindings.loadBindings(storage);

    let ctxAtEnter: SceneCtx | undefined;
    const trackingScene = (): Scene => ({
      enter(c?: SceneCtx) { ctxAtEnter = c; },
      exit() {},
      update() {},
      root: { style: {} } as unknown as HTMLElement,
    });
    const factories = Object.fromEntries(
      (["title", "mode", "select", "stage-select", "battle", "results"] as const)
        .map((k) => [k, trackingScene]),
    ) as unknown as SceneFactories;

    const sm = new SceneManager();
    const ctx = createSceneCtx(sm, { onEvent() {}, playMusic() {}, toggleMute() { return false; } }, factories, bindings, null);
    sm.mount(new FakeElement("div") as unknown as HTMLElement, ctx);
    ctx.goto("title");

    expect(ctxAtEnter).toBeDefined();
    expect(ctxAtEnter!.bindings).toBe(bindings);           // one live instance
    expect(ctxAtEnter!.bindings.bindings()[0]!["KeyQ"]).toBe("attack");
    expect(ctxAtEnter!.bindings.bindings()[0]!["Comma"]).toBeUndefined();
    // Unremapped slots keep factory defaults (sanitized sparse merge).
    expect(ctxAtEnter!.bindings.bindings()[1]!["KeyF"]).toBe("attack");
  });

  test("corrupt stored payload keeps boot alive on factory defaults", () => {
    const storage = new FakeStorage();
    storage.setItem(BINDINGS_KEY, "{not json");
    const bindings = createMapper({ humanSlots: [0, 1, 2, 3] });
    expect(() => bindings.loadBindings(storage)).not.toThrow();
    expect(bindings.bindings()[0]!["Comma"]).toBe("attack");
  });
});

// --- 2.2 gameplay + menus read the shared mapper --------------------------------

describe("2.2 shared mapper drives gameplay and menus", () => {
  test("persisted P1 attack remap changes which key fires attack in a battle input poll", () => {
    installFakeRaf();
    const storage = new FakeStorage();
    storage.setItem(BINDINGS_KEY, JSON.stringify({ 0: { attack: "KeyQ" } }));
    const bindings = createMapper({ humanSlots: [0, 1, 2, 3] });
    bindings.loadBindings(storage);

    const events: Array<{ type: string; who?: number }> = [];
    const ctx = makeCtx(bindings, {
      audio: {
        onEvent: (e: { type: string; who?: number }) => events.push(e),
        playMusic() {},
        toggleMute() { return false; },
      } as SceneCtx["audio"],
    });
    const setup = setupWith("ffa", 1);
    setup.selectSlots[0]!.charId = "fire-caster"; // D>A special emits castFire on attack press
    ctx.gotoArg = setup;

    const scene = createBattleScene(
      () => ({ ctx: simCtx, stages: stagesMap() }),
      () => Promise.reject(new Error("no art")),
    );
    scene.enter(ctx);
    pumpFrames(1);                                // loop prime
    // Two pumps per keypress: createLoop's FP accumulator can emit a frame
    // whose delta sits one ulp under tickMs (zero updates), so one pump does
    // not guarantee a poll — two always run at least one update, keeping the
    // D → > → A token sequence on three distinct sim ticks.
    doc.dispatch("keydown", fakeKey("Slash"));    // defend (default) → "D" token
    pumpFrames(2);
    doc.dispatch("keydown", fakeKey("ArrowRight")); // direction → ">" token (D>A needs it)
    pumpFrames(2);
    doc.dispatch("keydown", fakeKey("KeyQ"));     // REMAPPED attack → "A" token
    pumpFrames(2);                                // matchSpecial "D>A" → castFire
    const casts = (): Array<{ type: string; who?: number }> =>
      events.filter((e) => e.type === "castFire" && e.who === 0);
    expect(casts()).toHaveLength(1);

    doc.dispatch("keydown", fakeKey("Comma"));    // OLD attack key — unmapped now
    pumpFrames(2);
    expect(casts()).toHaveLength(1);              // no attack fired on the old key
    scene.exit();
  });

  test("onMenuKeys routes through the mapper keymaps: remapped P1 attack activates menus", () => {
    const mapper = createMapper({ humanSlots: [0, 1, 2, 3] });
    mapper.remap(0, "attack", "KeyQ");
    const hits: Array<[number, string]> = [];
    const dispose = onMenuKeys(doc, [0], (slot, action) => hits.push([slot, action]), mapper.bindings());
    doc.dispatch("keydown", fakeKey("KeyQ"));   // remapped attack
    doc.dispatch("keydown", fakeKey("Comma"));  // old key — must do nothing
    dispose();
    expect(hits).toEqual([[0, "attack"]]);
  });

  test("mapper keymaps keep the P1+P3 Quote/Enter fallback for menus", () => {
    const mapper = createMapper({ humanSlots: [0, 1, 2, 3] });
    const hits: Array<[number, string]> = [];
    const dispose = onMenuKeys(doc, [0, 2], (slot, action) => hits.push([slot, action]), mapper.bindings());
    doc.dispatch("keydown", fakeKey("Quote"));   // P3 fallback jump
    doc.dispatch("keydown", fakeKey("Enter"));   // P3 fallback defend
    doc.dispatch("keydown", fakeKey("Comma"));   // P1 attack (first claimant; P3's Comma removed)
    dispose();
    expect(hits).toEqual([[2, "jump"], [2, "defend"], [0, "attack"]]);
  });
});

// --- 2.3 remap overlay mutates the shared mapper ---------------------------------

describe("2.3 remap overlay edits the live bindings", () => {
  test("a bind via the overlay is reflected in bindings() without reload and persists", () => {
    const storage = new FakeStorage();
    const saved = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
    try {
      const mapper = createMapper({ humanSlots: [0, 1, 2, 3] });
      const root = buildRemapOverlay({ onClose() {} }, mapper) as unknown as FakeElement;

      const card = (text: string): FakeElement => {
        const hit = (root as unknown as FakeElement).querySelectorAll(".card")
          .find((c) => c.textContent === text);
        expect(hit).toBeDefined();
        return hit!;
      };
      card("ATTACK").dispatch("click");            // pick action
      doc.dispatch("keydown", fakeKey("KeyQ"));    // capture → mapper.remap(0, attack, KeyQ)

      // Live, no reload: the shared mapper instance carries the bind.
      expect(mapper.bindings()[0]!["KeyQ"]).toBe("attack");
      expect(mapper.bindings()[0]!["Comma"]).toBeUndefined();
      // Persisted immediately under tiny.bindings.v1.
      expect(JSON.parse(storage.getItem(BINDINGS_KEY)!)).toEqual({ "0": { attack: "KeyQ" } });

      // Close detaches the capture listener — later keys must not rebind.
      card("CLOSE").dispatch("click");
      doc.dispatch("keydown", fakeKey("KeyW"));
      expect(mapper.bindings()[0]!["KeyW"]).toBeUndefined();
    } finally {
      if (saved !== undefined) Object.defineProperty(globalThis, "localStorage", saved);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  test("duplicate cross-slot bind still binds but surfaces the guard outcome", () => {
    const mapper = createMapper({ humanSlots: [0, 1, 2, 3] });
    const root = buildRemapOverlay({ onClose() {} }, mapper) as unknown as FakeElement;
    const card = (text: string): FakeElement => {
      const hit = root.querySelectorAll(".card").find((c) => c.textContent === text);
      expect(hit).toBeDefined();
      return hit!;
    };
    card("ATTACK").dispatch("click");
    doc.dispatch("keydown", fakeKey("KeyQ"));      // P1 attack ← KeyQ
    card("P2").dispatch("click");
    card("ATTACK").dispatch("click");
    doc.dispatch("keydown", fakeKey("KeyQ"));      // P2 attack ← KeyQ (duplicate with P1)

    expect(mapper.duplicateErrors()).toHaveLength(1);
    const status = root.querySelector(".hint");
    expect(status).toBeDefined();
    expect(status!.textContent).toContain("⚠");
    expect(status!.textContent).toContain("KeyQ");
  });
});

// --- 2.4 controls screen shows effective bindings --------------------------------

describe("2.4 controls screen shows effective bindings", () => {
  test("with one loaded remap the scene shows the custom key and the customized mark", () => {
    const mapper = createMapper({ humanSlots: [0, 1, 2, 3] });
    mapper.remap(0, "attack", "KeyQ");
    const ctx = makeCtx(mapper);
    const scene = createControlsScene();
    scene.enter(ctx);
    const root = scene.root as unknown as FakeElement;

    // The custom key is rendered AND marked customized.
    const marked = root.querySelectorAll(".customized").map((e) => e.textContent);
    expect(marked.some((t) => t!.includes("KeyQ = Attack"))).toBe(true);

    // Unremapped entries render unmarked.
    const plain = root.querySelectorAll(".bind").find((b) => b.textContent === "Period = Jump");
    expect(plain).toBeDefined();
    expect(plain!.classList.contains("customized")).toBe(false);
    scene.exit();
  });

  test("factory-only bindings (no ctx override path) render unmarked", () => {
    const mapper = createMapper({ humanSlots: [0, 1, 2, 3] });
    const ctx = makeCtx(mapper);
    const scene = createControlsScene();
    scene.enter(ctx);
    const root = scene.root as unknown as FakeElement;
    const attack = root.querySelectorAll(".bind").find((b) => b.textContent!.startsWith("Comma = Attack"));
    expect(attack).toBeDefined();
    expect(attack!.classList.contains("customized")).toBe(false);
    scene.exit();
  });
});
