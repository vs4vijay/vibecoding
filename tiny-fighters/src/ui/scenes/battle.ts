// src/ui/scenes/battle.ts — the integration scene: builds SlotConfig[] →
// spawnMatch → router wiring → 60 Hz loop stepping stepWorld; events feed
// audio + HUD flashes; Esc (or the touch pad's pause button) toggles the
// Pause overlay — a kit-menu() overlay (RESUME/REMAP/MUTE/QUIT, design D6)
// that freezes stepping while mounted and is escapable from every device
// (battle-hud spec: the pause key again, gamepad confirm/defend, click);
// match end captures the final state and navigates to Results.
import { createLoop } from "../loop";
import { el, padMenuNavigator, PLAYER_COLORS } from "../kit";
import type { PadMenuNavigator } from "../kit";
import { spawnMatch, stepWorld } from "../../sim/world";
import type { SimContext } from "../../sim/world";
import type { InputFrame, SimEvent, WorldState } from "../../sim/types";
import { MAX_FIGHTERS } from "../../sim/constants";
import { createKeyboardSource, resolveKeymaps, type Source } from "../../input/keyboard";
import { systemSnapshot, type SnapshotProvider } from "../../input/gamepad";
import { createRouter, type RoutedSource } from "../../input/router";
import { createCompositeSource } from "../../input/composite";
import { createRenderer } from "../../render/renderer";
import type { HudView, Renderer } from "../../render/renderer";
import type { Assets } from "../../render/types";
import { loadAtlas } from "../../render/atlas";
import { buildPauseOverlay, buildRemapOverlay } from "../overlays";
import type { PauseOverlay } from "../overlays";
import type { Scene, SceneCtx } from "../scene-manager";
import { createTouchSource, hasTouch, type TouchSource } from "../../input/touch";
import { mountTouchPad } from "../touchpad";
import type { MatchOutcome } from "./results";
import { buildSlotConfigs, type MatchSetup } from "../flow";

const TICK_MS = 1000 / 60;
const MAX_CATCH_UP_MS = 250;
/** Sim ticks a hit-flash overlay stays up after a landed hit (design D5,
 * battle-hud spec). Exported so tests can pin the visible-flash window. */
export const FLASH_TICKS = 10;

interface FlashState {
  strength: number;
  ticks: number;
}

export function createBattleScene(
  content: () => {
    ctx: SimContext;
    stages: Assets["stages"];
  },
  loadArt: () => Promise<Omit<Assets, "sheets" | "stages">>,
): Scene {
  const root = el("div", { cls: "scene battle" });
  let ctxRef: SceneCtx | undefined;
  let setup: MatchSetup | null = null;

  let world: WorldState | null = null;
  let simCtx: SimContext | null = null;
  let assets: Assets | null = null;
  let artPromise: Promise<void> | null = null;
  let loop: ReturnType<typeof createLoop> | null = null;
  let renderer: Renderer | null = null;
  let pollInputs: (() => InputFrame[]) | null = null;
  let detachEsc: (() => void) | null = null;
  let touch: TouchSource | null = null;
  let destroyTouchPad: (() => void) | null = null;
  let paused = false;
  let outcome: MatchOutcome | null = null;
  /** Mounted pause overlay (design D6) — non-null exactly while the pause
   * menu is on the overlay stack (remap swaps it out, so `paused` alone can't
   * distinguish "pause open" from "remap open"). */
  let pauseMenu: PauseOverlay | null = null;
  let pausePads: PadMenuNavigator | null = null;
  const kills = new Array<number>(MAX_FIGHTERS).fill(0);
  const deaths = new Array<number>(MAX_FIGHTERS).fill(0);
  const flashes: FlashState[] = Array.from({ length: MAX_FIGHTERS }, () => ({ strength: 0, ticks: 0 }));
  const padProviders: SnapshotProvider[] = [];

  // --- input wiring ---------------------------------------------------------

  /** Keyboard per joined human slot, resolved from the shared boot mapper
   * (design D3: persisted remaps drive gameplay; the mapper's effective maps
   * already include the P3 fallback + overrides). Gamepads by connection
   * order; bots handled inside stepWorld. */
  function wireSources(): void {
    if (setup === null) return;
    const humans = setup.humans.length > 0 ? [...setup.humans] : [0];
    const keymaps = ctxRef?.bindings.bindings() ?? resolveKeymaps(humans);
    padProviders.length = 0;
    const routed: RoutedSource[] = [];
    for (const [i, slot] of humans.entries()) {
      const keyboard = createKeyboardSource(globalThis.document, keymaps[slot] ?? keymaps[0]!);
      const padIndex = setup.padsBySlot[slot];
      // Touch pad drives the first human slot; everywhere else it is absent.
      const touchSource = i === 0 ? touch : null;
      if (padIndex === undefined && touchSource === null) {
        routed.push({ slot, source: keyboard });
        continue;
      }
      const pads: SnapshotProvider[] = [];
      if (padIndex !== undefined) {
        const provider: SnapshotProvider = () => systemSnapshot(padIndex);
        padProviders.push(provider);
        pads.push(provider);
      }
      routed.push({ slot, source: createCompositeSource({ keyboard, pads, ...(touchSource !== null ? { touch: touchSource } : {}) }) });
    }
    pollInputs = createRouter(routed).poll;
  }
  // --- pause ----------------------------------------------------------------

  /** Open the pause overlay, or — battle-hud spec — close it again when the
   * pause control fires while pause is already open (Escape / the touch pad's
   * pause button). No-op while the remap capture is open (unchanged: only its
   * CLOSE item leaves that screen). */
  function togglePause(): void {
    if (ctxRef === undefined || world === null || world.over) return;
    if (pauseMenu !== null) {
      closePause();
      return;
    }
    if (paused) return; // remap capture open — Escape stays inert there
    paused = true;
    pauseMenu = buildPauseOverlay({
      audio: ctxRef.audio,
      onResume: closePause,
      onRemap() {
        // Swap pause → remap on the overlay stack (behavior unchanged).
        detachPauseMenu();
        ctxRef?.sm.closeOverlay();
        openRemap();
      },
      onQuit() {
        detachPauseMenu();
        ctxRef?.sm.closeOverlay();
        teardown();
        ctxRef?.goto("title");
      },
      // Shared mapper's effective keymaps (design D3): remapped keys drive
      // the pause menu exactly like every other scene's menu.
      keymaps: ctxRef.bindings.bindings(),
    });
    ctxRef.sm.overlay(pauseMenu);
    // Gamepad menu nav (D6): every connected pad drives the overlay's cursor;
    // confirm activates (RESUME is selected by default), defend backs out.
    pausePads = padMenuNavigator({
      move: (delta) => pauseMenu?.cursor.move(delta),
      confirm: () => pauseMenu?.cursor.activate(),
      back: () => closePause(),
    });
  }

  function closePause(): void {
    if (pauseMenu === null) return;
    detachPauseMenu();
    ctxRef?.sm.closeOverlay();
    paused = false;
  }

  /** Drop the overlay's listeners and the pad navigator without touching the
   * stack (callers pop the overlay themselves). */
  function detachPauseMenu(): void {
    pauseMenu?.dispose();
    pauseMenu = null;
    pausePads = null;
  }

  function openRemap(): void {
    if (ctxRef === undefined) return;
    // The shared mapper (design D3): binds mutate the live bindings gameplay
    // reads and persist immediately — no throwaway mapper.
    ctxRef.sm.overlay(buildRemapOverlay({
    onClose() {
      // Pop the remap overlay first (it pushed itself onto the overlay stack),
      // then re-open pause so Resume stays reachable.
      ctxRef?.sm.closeOverlay();
      paused = false;
      togglePause();
    },
    }, ctxRef.bindings));
  }

  function attachEsc(): void {
    detachEsc?.();
    const listener = (ev: Event): void => {
      const e = ev as KeyboardEvent;
      if (e.code === "Escape") togglePause();
    };
    globalThis.document.addEventListener("keydown", listener);
    detachEsc = () => globalThis.document.removeEventListener("keydown", listener);
  }

  // --- match lifecycle ------------------------------------------------------

  function startMatch(): void {
    const c = content();
    simCtx = c.ctx;
    const stage = c.stages.get(setup!.stageId);
    if (stage === undefined) throw new Error(`battle: unknown stage "${setup!.stageId}"`);
    // Brief: battle builds SlotConfig[] from select state right here.
    const slots = buildSlotConfigs(setup!.selectSlots, setup!.mode);
    world = spawnMatch({ seed: setup!.seed, stage, slots, sheets: simCtx!.sheets });
    setup!.humans = slots.map((s, i): number => (s.isHuman ? i : -1)).filter((i) => i >= 0);
    kills.fill(0);
    deaths.fill(0);
    for (const f of flashes) {
      f.strength = 0;
      f.ticks = 0;
    }
    detachPauseMenu();
    paused = false;
    outcome = null;
    destroyTouchPad?.();
    destroyTouchPad = null;
    touch = null;
    if (hasTouch()) {
      touch = createTouchSource();
      destroyTouchPad = mountTouchPad(root, touch, togglePause);
    }
    wireSources();
    attachEsc();
    renderer = createRenderer();
    loop = createLoop({ tickMs: TICK_MS, maxCatchUpMs: MAX_CATCH_UP_MS, update: tick, render: draw });
    loop.start();
    ctxRef?.audio.playMusic(setup!.stageId);
    loadArtAsync(c.stages);
  }

  function loadArtAsync(stages: Assets["stages"]): void {
    if (artPromise !== null || assets !== null) return;
    artPromise = loadArt()
      .then((art) => {
        assets = { ...art, sheets: simCtx !== null ? simCtx.sheets : new Map(), stages };
      })
      .catch(() => {
        assets = null; // §4 art-failure policy: magenta boxes, match continues.
      });
  }

  function tick(): void {
    if (world === null || simCtx === null || pollInputs === null || paused || world.over) return;
    const result = stepWorld(world, pollInputs(), simCtx);
    world = result.state;
    tally(result.events);
    for (const f of flashes) if (f.ticks > 0) f.ticks--;
    if (world.over) finish(result.events);
  }

  function tally(events: readonly SimEvent[]): void {
    let pendingAttacker: number | null = null;
    for (const e of events) {
      ctxRef?.audio.onEvent(e);
      if (e.type === "hit") {
        pendingAttacker = e.attacker;
        const f = flashes[e.victim];
        if (f !== undefined) {
          f.strength = e.heavy ? 1 : 0.5;
          f.ticks = FLASH_TICKS;
        }
      } else if (e.type === "ko") {
        const d = deaths[e.victim];
        if (d !== undefined) deaths[e.victim] = d + 1;
        if (pendingAttacker !== null && pendingAttacker !== e.victim) {
          const k = kills[pendingAttacker];
          if (k !== undefined) kills[pendingAttacker] = k + 1;
        }
        pendingAttacker = null;
      }
    }
  }

  function finish(events: readonly SimEvent[]): void {
    loop?.stop();
    const endEvent = events.find((e): e is Extract<SimEvent, { type: "matchEnd" }> => e.type === "matchEnd");
    outcome = {
      winnerTeam: endEvent !== undefined ? endEvent.winnerTeam : "draw",
      kd: (world?.fighters ?? []).map((f) => ({
        slot: f.slot,
        charId: f.charId,
        team: f.team,
        isHuman: !f.isBot,
        kills: kills[f.slot] ?? 0,
        deaths: deaths[f.slot] ?? 0,
      })),
    };
    ctxRef?.goto("results", { setup, outcome });
  }

  function draw(): void {
    if (world === null) return;
    const canvas = globalThis.document.querySelector<HTMLCanvasElement>("#game");
    if (canvas === null) return;
    const g = canvas.getContext("2d");
    if (g === null) return;
    // Display scaling (design D1): wipe the whole DPR-scaled backing store
    // under the identity transform — a scaled clearRect could leave sub-pixel
    // residue at odd s·dpr — then restore, which re-applies the fit transform
    // pinned by main.ts's installCanvasFit, so the frame below keeps drawing
    // in logical 960×540 coordinates.
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.restore();
    if (renderer !== null && assets !== null) renderer.draw(world, g, assets, hudView());
  }

  /**
   * Read-only HUD view for the renderer (design D5/D6, battle-hud spec):
   * player numbers/colors computed HERE from slot order — the UI layer owns
   * the slot→player mapping, the sim carries no player numbers — plus the
   * UI-tallied hit-flash state (sprite tint + nameplate blink while active).
   */
  function hudView(): HudView {
    const players = new Map<number, { playerNo: number; color: string }>();
    for (const slot of setup?.humans ?? []) {
      players.set(slot, { playerNo: slot + 1, color: PLAYER_COLORS[slot] ?? "#FFF" });
    }
    return { players, flashes };
  }

  // --- scene contract -------------------------------------------------------

  return {
    root,
    enter(c?: SceneCtx) {
      ctxRef = c ?? ctxRef;
      const arg = ctxRef?.gotoArg as MatchSetup | undefined;
      if (arg !== undefined && Array.isArray(arg.selectSlots)) {
        setup = arg;
        outcome = null;
        startMatch();
      }
    },
    exit() {
      teardown();
    },
    update(dtMs: number) {
      // Pause overlay gamepad navigation (D6): the manager ticks only the
      // active scene, and battle stays active under the overlay. Gameplay
      // pads are routed inside tick(), which is frozen while paused — no
      // double handling.
      if (pauseMenu !== null) pausePads?.poll(dtMs);
    },
  };

  function teardown(): void {
    loop?.stop();
    loop = null;
    detachEsc?.();
    detachEsc = null;
    detachPauseMenu();
    destroyTouchPad?.();
    destroyTouchPad = null;
    touch = null;
    pollInputs = null;
    world = null;
    paused = false;
  }
}
