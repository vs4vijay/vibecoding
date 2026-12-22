import type { World } from "./game";
import type { TankState } from "./tank";
import { TOTAL_LAPS, drawTrackOutline, fitTrackOutline } from "./track";
import { formatRaceTime } from "./format";
import { COMBO_WINDOW_S } from "./score";

/** Boost pads use ×1.5; pickup boost is ×1.4 — used to distinguish the slot text. */
const PICKUP_BOOST_MULT = 1.4;

/** Multiplier at which the combo indicator tints gold (top of the chain). */
const COMBO_HOT_TIER = 2.5;

/** Score readout width — zero-padded arcade counter (rolls over gracefully). */
const SCORE_DIGITS = 6;

/** Ordinal position plaque labels (AAA-ui-overhaul 2.3). Races are 4 tanks;
 * anything out of range falls back to "NTH" defensively. */
const ORDINALS = ["1ST", "2ND", "3RD", "4TH"] as const;

/** Phase 13 player accents (match the on-screen tank liveries). */
const P1_COLOR = "#41d9ff";
const P2_COLOR = "#ffa04d";
const AI_DOT_COLOR = "#e05a4e";

interface PanelRefs {
  speed: HTMLDivElement;
  lap: HTMLDivElement;
  pos: HTMLDivElement;
  time: HTMLDivElement;
  best: HTMLDivElement;
  healthFill: HTMLDivElement;
  power: HTMLDivElement;
  // Score readout + combo indicator (skill-score 3.2). `score` is the value
  // line and the pop target; combo = indicator row, comboMult = "×N" text,
  // comboFill = the window-timer bar fill.
  score: HTMLDivElement;
  combo: HTMLDivElement;
  comboMult: HTMLDivElement;
  comboFill: HTMLDivElement;
  // Transient event elements (hit vignette, wrong-way banner, lap/pos pops).
  // Only the on*() API touches these — updatePanel's cached writer never does,
  // and buildHud recreates them fresh so no transient class survives a rebuild.
  vignette: HTMLDivElement;
  wrongway: HTMLDivElement;
  lapPop: HTMLDivElement;
  posChip: HTMLDivElement;
}

/** Last-rendered values per panel — DOM is only touched on change. */
interface PanelCache {
  speed: number;
  lap: string;
  pos: string;
  time: string;
  best: string;
  hpPct: number;
  hpColor: string;
  power: string | null;
  score: string;
  mult: string;
  comboPct: number;
  comboTier: string;
  /** Last-seen payout stamp — a strictly newer stamp replays the pop. */
  payoutAt: number;
}

interface Panel {
  tank: TankState;
  /** Player slot into World.scores (0 = P1, 1 = P2 in 2P). */
  slot: number;
  posOf(): number;
  refs: PanelRefs;
  cache: PanelCache;
}

export interface Hud {
  /** Rebuild the HUD layout for the given mode (Phase 13). */
  setMode(twoPlayer: boolean): void;
  /** One-shot red edge flash over this player's view (shell hit). */
  onHit(tank: TankState): void;
  /** Persistent pulsing low-HP vignette while true; clears when false. */
  setLowHp(tank: TankState, low: boolean): void;
  /** Flash the lap counter and pop the completed lap time near it. */
  onLap(tank: TankState, lapTime: number): void;
  /** Pulse the POS readout; gained=true shows ▲, false ▼. */
  onPositionChange(tank: TankState, gained: boolean): void;
  /** Pop the power-up slot when a pickup arms/consumes. kind: "boost" | "shield" | "triple". */
  onPickup(tank: TankState, kind: "boost" | "shield" | "triple"): void;
  /** Show/hide the flashing WRONG WAY! banner for this player's view. */
  onWrongWay(tank: TankState, active: boolean): void;
}

/**
 * Phase 2/8/13 HUD. In 1P this is the classic layout (unchanged ids/CSS).
 * In 2P split-screen each half gets a compact color-coded panel and ONE
 * minimap sits centered between the halves, highlighting both players.
 */
export function initHud(world: World): Hud {
  const rootEl = document.getElementById("hud");
  if (!rootEl) {
    // No #hud in the DOM — every transient event becomes a no-op.
    return {
      setMode() { /* no #hud in DOM */ },
      onHit() {},
      setLowHp() {},
      onLap() {},
      onPositionChange() {},
      onPickup() {},
      onWrongWay() {},
    };
  }
  const root: HTMLElement = rootEl;

  // --- Minimap canvas + geometry caches (survive setMode rebuilds) ----------
  let minimap: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let panels: Panel[] = [];

  // Must match drawTrackOutline's default margin — dots, pads and the start
  // tick share the outline's fit so they land exactly on the stroked path.
  const MARGIN = 12;
  let minX = 0, maxX = 0, minZ = 0, maxZ = 0;
  let scale = 1;
  let minimapReady = false;
  let hudTrack = world.track;

  // --- Best-lap readout (spec: HUD shows current/best lap time) ---------------
  // Shows the fastest human lap completed this race, falling back to the
  // stored per-track record — the same `tankracer.best.<trackId>` blob the
  // title screen reads (game.ts owns writing it at the results screen).
  // Records are per-track across humans, so both 2P halves share one value.
  let storedBestLap = loadStoredBestLap(world.track.def.id);
  let displayBestLap: number | null = storedBestLap;

  function loadStoredBestLap(trackId: string): number | null {
    try {
      const raw = localStorage.getItem(`tankracer.best.${trackId}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { lap?: unknown };
      return typeof parsed.lap === "number" ? parsed.lap : null;
    } catch {
      return null; // private mode etc. — the readout just shows this race's laps
    }
  }

  function recomputeMinimap(): void {
    // Fit math comes from the shared outline renderer (title-attract-mode D7)
    const fit = fitTrackOutline(world.track.outline, minimap!.width, MARGIN);
    minX = fit.minX;
    maxX = fit.maxX;
    minZ = fit.minZ;
    maxZ = fit.maxZ;
    scale = fit.scale;
    minimapReady = true;
    hudTrack = world.track;
    // Track switched on the title screen → pick up the new circuit's record
    storedBestLap = loadStoredBestLap(world.track.def.id);
    displayBestLap = storedBestLap;
  }

  const toCanvas = (p: { x: number; z: number }): [number, number] => [
    (p.x - minX) * scale + (minimap!.width - (maxX - minX) * scale) / 2,
    (p.z - minZ) * scale + (minimap!.height - (maxZ - minZ) * scale) / 2,
  ];

  // --- Element helpers -------------------------------------------------------
  function div(id?: string, className?: string): HTMLDivElement {
    const d = document.createElement("div");
    if (id) d.id = id;
    if (className) d.className = className;
    return d;
  }

  /** Restart a one-shot CSS animation by force-reflowing between class toggles
   * (same idiom as replayAnimation in screens.ts). */
  function replay(el: HTMLElement, className: string): void {
    el.classList.remove(className);
    void el.offsetWidth; // reflow so the animation can restart
    el.classList.add(className);
  }

  /** The panel owning this tank — undefined for unknown/AI tanks. */
  function panelOf(tank: TankState): Panel | undefined {
    return panels.find((p) => p.tank === tank);
  }

  /**
   * Per-view event overlays. Vignette + wrong-way banner cover the whole view
   * (#hud in 1P, one .hud-half in 2P — same elements, different parent), while
   * the lap/pos pops live inside the view's race block next to the readouts
   * they annotate. Both pops are persistent reusable elements replayed via the
   * idiom above, so triggering them never allocates.
   */
  function buildTransients(
    view: HTMLElement,
    raceBlock: HTMLElement,
  ): Pick<PanelRefs, "vignette" | "wrongway" | "lapPop" | "posChip"> {
    const vignette = div(undefined, "hud-vignette");
    const wrongway = div(undefined, "hud-wrongway");
    wrongway.textContent = "WRONG WAY!";
    const lapPop = div(undefined, "hud-lap-pop");
    const posChip = div(undefined, "hud-pos-chip");
    raceBlock.append(lapPop, posChip);
    view.append(vignette, wrongway);
    return { vignette, wrongway, lapPop, posChip };
  }

  function makeMinimap(className?: string): void {
    minimap = document.createElement("canvas");
    minimap.id = "hud-minimap";
    if (className) minimap.className = className;
    minimap.width = 170;
    minimap.height = 170;
    root.appendChild(minimap);
    ctx = minimap.getContext("2d")!;
  }

  function mkPanel(tank: TankState, slot: number, posOf: () => number, refs: PanelRefs): Panel {
    return {
      tank,
      slot,
      posOf,
      refs,
      cache: {
        speed: -1, lap: "", pos: "", time: "", best: "",
        hpPct: -1, hpColor: "", power: null,
        score: "", mult: "", comboPct: -1, comboTier: "", payoutAt: -1,
      },
    };
  }

  /**
   * Score readout + combo indicator (skill-score 3.2), shared by the 1P root
   * and each 2P half. Absolutely positioned atop the bottom-left health/power
   * stack (CSS owns the geometry); per-half accent colors come from the
   * .hud-half.left/.right scoped rules, so no builder parameter is needed.
   * Values start at the neutral ×1 idle state the cached writer maintains.
   */
  function buildScoreBlock(parent: HTMLElement): Pick<PanelRefs, "score" | "combo" | "comboMult" | "comboFill"> {
    const block = div(undefined, "hud-score");
    const score = div(undefined, "hud-score-value");
    score.textContent = `SCORE ${"0".repeat(SCORE_DIGITS)}`;
    const combo = div(undefined, "hud-combo idle");
    const comboMult = div(undefined, "hud-combo-mult");
    comboMult.textContent = "×1";
    const comboBar = div(undefined, "hud-combo-bar");
    const comboFill = div(undefined, "hud-combo-fill");
    comboBar.appendChild(comboFill);
    combo.append(comboMult, comboBar);
    block.append(score, combo);
    parent.appendChild(block);
    return { score, combo, comboMult, comboFill };
  }

  /**
   * Speed plaque (AAA-ui-overhaul 2.1, design D3): the classic speed readout
   * element (id/class `hud-speed`, still the CSS positioning + touch/media
   * hook) gains the chamfered plaque treatment and becomes the container for
   * the per-frame value row plus a static "KM/H" caption row. The cached
   * writer keeps writing textContent into a value node — only the unit text
   * moved out of the per-frame string into that caption.
   */
  function buildSpeedPlaque(id: string | undefined): { plaque: HTMLDivElement; value: HTMLDivElement } {
    const plaque = div(id, "hud-speed chamfer-plaque");
    const value = div(undefined, "hud-speed-value");
    const unit = div(undefined, "hud-speed-unit");
    unit.textContent = "KM/H";
    plaque.append(value, unit);
    return { plaque, value };
  }

  /**
   * Health block (2.2): same bar+fill structure as before, plus one decoration
   * child — the pure-CSS segment overlay painted above the fill. The fill
   * element the cached writer drives (inline width/background) is untouched,
   * so the width transition and the low-HP color thresholds behave identically.
   * 1P passes ids (classic Phase 2 CSS hooks); halves are class-only.
   */
  function buildHealthBlock(ids: boolean): { block: HTMLDivElement; fill: HTMLDivElement } {
    const block = div(ids ? "hud-health" : undefined, "hud-health");
    const bar = div(ids ? "hud-health-bar" : undefined, "hud-health-bar");
    const fill = div(ids ? "hud-health-fill" : undefined, "hud-health-fill");
    const notches = div(undefined, "hud-health-notches");
    bar.append(fill, notches);
    block.appendChild(bar);
    return { block, fill };
  }

  /** Power-up slot (2.4): the existing slot element itself joins the panel
   * system; the writer's armed class toggle drives the bright edge + glow. */
  function buildPowerSlot(id: string | undefined): HTMLDivElement {
    return div(id, "hud-power chamfer-plaque");
  }

  /**
   * Race block (2.3): framed lap/pos/time/best rows. The chamfered backdrop is
   * a decoration LAYER (position:absolute, inset 0) rather than a clip on the
   * block itself — the lap/pos one-shot pulses scale past the panel edge and
   * must not be cut off by an ancestor clip-path. The pos readout sits in its
   * own ordinal plaque inside the block. Rows keep their classic 1P ids (plus
   * the classes the 2P halves always had — which also lets the .flash/.pulse/
   * .pop selectors reach the 1P rows at all).
   */
  function buildRaceBlock(
    id: string | undefined,
    accentClass: string,
  ): Pick<PanelRefs, "lap" | "pos" | "time" | "best"> & { block: HTMLDivElement } {
    const block = div(id, "hud-race");
    const panel = div(undefined, "hud-race-panel chamfer-plaque");
    block.appendChild(panel);
    const lap = div(id ? "hud-lap" : undefined, `hud-lap ${accentClass}`.trim());
    const posPlaque = div(undefined, "hud-pos-plaque chamfer-plaque");
    const pos = div(id ? "hud-pos" : undefined, `hud-pos ${accentClass}`.trim());
    posPlaque.appendChild(pos);
    const time = div(id ? "hud-time" : undefined, "hud-time");
    const best = div(id ? "hud-best" : undefined, "hud-best");
    block.append(lap, posPlaque, time, best);
    return { block, lap, pos, time, best };
  }

  /** Phase 13 compact panel inside one half of a .hud-half container. */
  function buildCompactHalf(half: HTMLElement, accentClass: string, tag: string, slot: number, tank: TankState, posOf: () => number): void {
    const race = buildRaceBlock(undefined, accentClass);
    const speed = buildSpeedPlaque(undefined);
    const power = buildPowerSlot(undefined);
    const health = buildHealthBlock(false);

    // Score block appends itself to the half (same absolute-positioning
    // pattern as the other widgets — DOM order is irrelevant to placement).
    const score = buildScoreBlock(half);

    const label = div(undefined, `hud-player-tag ${accentClass}`);
    label.textContent = tag;

    half.append(label, power, health.block, speed.plaque, race.block);
    // Overlays are built inside THIS half, so P1/P2 transients stay independent.
    const trans = buildTransients(half, race.block);
    panels.push(
      mkPanel(tank, slot, posOf, {
        speed: speed.value, lap: race.lap, pos: race.pos, time: race.time,
        best: race.best, healthFill: health.fill, power, ...score, ...trans,
      }),
    );
  }

  /** Build the whole HUD for the active mode; wipes whatever existed. */
  function buildHud(twoPlayer: boolean): void {
    root.innerHTML = "";
    panels = [];

    if (!twoPlayer) {
      // Classic single-player layout (ids unchanged since Phase 2); the
      // widgets themselves join the chamfered plaque system (group 2).
      const speed = buildSpeedPlaque("hud-speed");
      root.appendChild(speed.plaque);

      const health = buildHealthBlock(true);
      root.appendChild(health.block);

      const power = buildPowerSlot("hud-power");
      root.appendChild(power);

      const score = buildScoreBlock(root);

      const race = buildRaceBlock("hud-race", "");
      root.appendChild(race.block);

      makeMinimap();

      // Overlays cover the whole #hud; the pops sit inside #hud-race. All are
      // absolutely positioned, so the classic layout geometry is untouched.
      const trans = buildTransients(root, race.block);
      panels.push(
        mkPanel(world.player, 0, () => world.playerPosition, {
          speed: speed.value, lap: race.lap, pos: race.pos, time: race.time,
          best: race.best, healthFill: health.fill, power, ...score, ...trans,
        }),
      );
      return;
    }

    // Split-screen: vertical divider + two compact color-coded halves
    const divider = div(undefined, "hud-split-divider");
    root.appendChild(divider);

    const left = div(undefined, "hud-half left");
    const right = div(undefined, "hud-half right");
    root.appendChild(left);
    root.appendChild(right);

    buildCompactHalf(left, "accent-p1", "P1", 0, world.player, () => world.playerPosition);
    buildCompactHalf(right, "accent-p2", "P2", 1, world.player2!, () => world.playerPosition2);

    // ONE minimap, centered between the halves
    makeMinimap("centered");
  }

  // --- Per-frame updates -------------------------------------------------------

  function updatePanel(p: Panel): void {
    const t = p.tank;
    const c = p.cache;

    const s = Math.abs(Math.round(t.velocity.length() * 3.6)); // fake km/h
    if (s !== c.speed) {
      c.speed = s;
      // 2.1: digits only — the unit lives on the plaque's static KM/H caption
      p.refs.speed.textContent = `${s}`;
    }

    const prog = world.racers.find((r) => r.tank === t)?.progress;
    if (prog) {
      const lapText = `LAP ${Math.min(prog.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
      if (lapText !== c.lap) {
        c.lap = lapText;
        p.refs.lap.textContent = lapText;
      }
      const timeText = formatRaceTime(prog.lapTime);
      if (timeText !== c.time) {
        c.time = timeText;
        p.refs.time.textContent = timeText;
      }
      const bestText = `BEST ${
        displayBestLap !== null ? formatRaceTime(displayBestLap) : "--:--.-"
      }`;
      if (bestText !== c.best) {
        c.best = bestText;
        p.refs.best.textContent = bestText;
      }
    }

    // 2.3: the POS readout is an ordinal plaque ("1ST".."4TH") whose medal
    // colors come from a place-* class — same cached, change-only write path
    // as before (onPositionChange still pulses this exact node on ▲/▼).
    const pos = p.posOf();
    const posText =
      pos >= 1 && pos <= ORDINALS.length ? ORDINALS[pos - 1] : `${pos}TH`;
    if (posText !== c.pos) {
      c.pos = posText;
      p.refs.pos.textContent = posText;
      const place = Math.min(Math.max(pos, 1), ORDINALS.length);
      p.refs.pos.classList.remove("place-1", "place-2", "place-3", "place-4");
      p.refs.pos.classList.add(`place-${place}`);
    }

    // Health bar: only touch the DOM when the integer % changes
    const hpPct = Math.max(0, Math.round((t.hp / t.maxHp) * 100));
    if (hpPct !== c.hpPct) {
      c.hpPct = hpPct;
      p.refs.healthFill.style.width = `${hpPct}%`;
    }
    const hpColor = hpPct > 60 ? "#41d977" : hpPct > 30 ? "#ffc23d" : "#e05a4e";
    if (hpColor !== c.hpColor) {
      c.hpColor = hpColor;
      p.refs.healthFill.style.background = hpColor;
    }

    // Power-up slot: armed pickup only (boost auto-consumes)
    const powerText = t.tripleShots > 0
      ? `TRIPLE x${t.tripleShots}`
      : t.shield
      ? "SHIELD"
      : t.boostTimer > 0 && t.boostMultiplier === PICKUP_BOOST_MULT
      ? "BOOST"
      : "";
    if (powerText !== c.power) {
      c.power = powerText;
      p.refs.power.textContent = powerText;
      p.refs.power.style.opacity = powerText ? "1" : "0.35";
      // 2.4: armed state lights the slot's bright edge + glow (CSS-only);
      // same cached, change-only cadence as the text/opacity writes above.
      p.refs.power.classList.toggle("armed", powerText !== "");
    }

    // Score readout + combo indicator (skill-score 3.2). One runtime per
    // human slot (0 = P1, 1 = P2); the array is empty before the first race
    // and AI tanks have no entry, so this panel simply keeps its last values.
    const rt = world.scores[p.slot];
    if (!rt) return;

    const scoreText = `SCORE ${
      String(Math.max(0, rt.state.score)).padStart(SCORE_DIGITS, "0")
    }`;
    if (scoreText !== c.score) {
      c.score = scoreText;
      p.refs.score.textContent = scoreText;
    }

    // Multiplier climbs in exact ×0.5 steps — show "×2", not "×2.0".
    const m = rt.state.multiplier;
    const multText = `×${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}`;
    if (multText !== c.mult) {
      c.mult = multText;
      p.refs.comboMult.textContent = multText;
    }

    // Combo window bar: remaining time as a left-anchored fill (transform
    // only — no layout). Integer percent keeps writes change-only between
    // frames; the 3s denominator is the score.ts combo window.
    const pct = Math.round((rt.state.comboTimer / COMBO_WINDOW_S) * 100);
    if (pct !== c.comboPct) {
      c.comboPct = pct;
      p.refs.comboFill.style.transform = `scaleX(${pct / 100})`;
    }

    // ×1 with no live window reads neutral (dimmed — same 0.35 idles as the
    // power slot); ≥×2.5 tints the whole indicator gold at the top of the chain.
    const tier = m <= 1 && rt.state.comboTimer <= 0
      ? "idle"
      : m >= COMBO_HOT_TIER
      ? "hot"
      : "live";
    if (tier !== c.comboTier) {
      c.comboTier = tier;
      p.refs.combo.classList.toggle("idle", tier === "idle");
      p.refs.combo.classList.toggle("hot", tier === "hot");
    }

    // Payout pop: `at` is the race-clock stamp game.ts mutates in place.
    // Compares strictly newer so the per-race runtime rebuild (which
    // restamps at -1) never replays the previous race's last pop.
    if (rt.payout.at !== c.payoutAt) {
      const fresh = rt.payout.at > c.payoutAt;
      c.payoutAt = rt.payout.at;
      if (fresh) replay(p.refs.score, "pop");
    }
  }

  function drawMinimap(): void {
    if (!ctx || !minimap) return;
    ctx.clearRect(0, 0, minimap.width, minimap.height);
    ctx.fillStyle = "rgba(10, 14, 20, 0.55)";
    ctx.beginPath();
    ctx.roundRect(0, 0, minimap.width, minimap.height, 8);
    ctx.fill();

    // Track outline — the shared schematic renderer (D7); defaults reproduce
    // this minimap's stroke exactly.
    drawTrackOutline(ctx, world.track.outline, minimap.width);

    // Start line tick
    const [sx, sy] = toCanvas(world.track.points[0]);
    ctx.fillStyle = "#f5f5f5";
    ctx.fillRect(sx - 3, sy - 3, 6, 6);

    // Boost pads
    ctx.fillStyle = "#ff8c00";
    for (const pad of world.track.pads) {
      const [px, py] = toCanvas({ x: pad.cx, z: pad.cz });
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tanks — both humans highlighted in their own accent colors (Phase 13)
    for (const racer of world.racers) {
      const [x, y] = toCanvas(racer.tank.position);
      const isP1 = racer.tank === world.player;
      const isP2 = world.twoPlayer && racer.tank === world.player2;
      ctx.fillStyle = isP1 ? P1_COLOR : isP2 ? P2_COLOR : AI_DOT_COLOR;
      ctx.beginPath();
      ctx.arc(x, y, isP1 || isP2 ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (isP1 || isP2) {
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  function update() {
    // Track switched on the title screen → recompute minimap geometry once
    // (also covers the very first frames, before any recompute has run).
    if (world.track !== hudTrack || !minimapReady) recomputeMinimap();
    // Best-lap readout value: the fastest lap completed by a HUMAN this race
    // (panels are exactly the human tanks; AI laps are never eligible for the
    // per-track records), falling back to the stored record between races.
    // Live-updates the moment a lap event lowers a racer's bestLap.
    let raceBestLap: number | null = null;
    for (const p of panels) {
      const lap = world.racers.find((r) => r.tank === p.tank)?.progress.bestLap;
      if (
        lap !== null && lap !== undefined &&
        (raceBestLap === null || lap < raceBestLap)
      ) {
        raceBestLap = lap;
      }
    }
    displayBestLap = raceBestLap ?? storedBestLap;
    for (const p of panels) updatePanel(p);
    drawMinimap();
    requestAnimationFrame(update);
  }

  buildHud(world.twoPlayer);
  update();

  // --- Transient event API (fire-and-forget; game.ts wires these later) ------
  // All lookups go by tank identity so each call lands on exactly one panel —
  // in 2P that keeps P1/P2 vignettes, banners and chips fully independent.

  return {
    setMode(twoPlayer: boolean) {
      if (
        (twoPlayer && panels.length === 2) ||
        (!twoPlayer && panels.length === 1)
      ) {
        return; // already in the requested layout
      }
      buildHud(twoPlayer);
    },

    onHit(tank: TankState): void {
      const p = panelOf(tank);
      if (p) replay(p.refs.vignette, "flash");
    },

    setLowHp(tank: TankState, low: boolean): void {
      const p = panelOf(tank);
      // Persistent class, not a one-shot: the CSS pulse loops while it's set.
      // It composes with .flash, which runs on the vignette's ::after layer.
      if (p) p.refs.vignette.classList.toggle("low", low);
    },

    onLap(tank: TankState, lapTime: number): void {
      const p = panelOf(tank);
      if (!p) return;
      replay(p.refs.lap, "flash");
      p.refs.lapPop.textContent = `LAP ${formatRaceTime(lapTime)}`;
      replay(p.refs.lapPop, "show");
    },

    onPositionChange(tank: TankState, gained: boolean): void {
      const p = panelOf(tank);
      if (!p) return;
      replay(p.refs.pos, "pulse");
      const chip = p.refs.posChip;
      chip.textContent = gained ? "▲" : "▼";
      chip.classList.remove("gain", "loss", "show");
      chip.classList.add(gained ? "gain" : "loss");
      void chip.offsetWidth; // reflow so the animation can restart
      chip.classList.add("show");
    },

    onPickup(tank: TankState, _kind: "boost" | "shield" | "triple"): void {
      // One pop for every kind — the slot text (already cached in updatePanel)
      // is what tells the kinds apart.
      const p = panelOf(tank);
      if (p) replay(p.refs.power, "pop");
    },

    onWrongWay(tank: TankState, active: boolean): void {
      const p = panelOf(tank);
      if (p) p.refs.wrongway.classList.toggle("active", active);
    },
  };
}
