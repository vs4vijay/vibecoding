/**
 * Combat HUD [ui-ux-overhaul D3; combat-hud spec] — one HudOverlay synced
 * per rendered frame from a reusable, preallocated snapshot object that
 * game.ts mutates from sim state in tick() (render path — never simStep).
 * The overlay diffs every field against its last-written value and only
 * touches the DOM on change, so DOM writes stay proportional to change.
 *
 * Pure module: DOM + theme tokens + data imports only — no three/Rapier.
 * The snapshot-derivation helpers (deriveHudData / writeHudData /
 * formatRunTimer / formatDurabilityPips) and the feedback-flourish models
 * (deriveGhostBar / deriveTicker [aaa-ui-polish D5/D6]) are exported for
 * direct unit testing (tests/ui/hudData.test.ts) and reuse.
 *
 * Presentation notes:
 * - Health bar fill tracks hpFraction; a trailing ghost fill shows the
 *   pre-damage fraction after a hit and drains to it after the tunable
 *   delay (healing snaps, no ghost); segment ticks paint on the track as
 *   pure decoration. At/below HUD_LOW_HP_FRACTION the widget flips to the
 *   danger presentation (blood color + opacity pulse — opacity-only, so
 *   reduced motion needs no special case there).
 * - Displayed score chases the sim score through the deriveTicker chase
 *   (exact convergence, instant downward clamp); reduced motion snaps it.
 * - Combo: while active, a "×N" counter escalates via tier classes — each
 *   tier increase replays a one-shot scale-and-settle impact pulse (an
 *   opacity-only flash under reduced motion) — and a bar drains with the
 *   remaining chain window (warning color under
 *   COMBO_BAR_WARNING_FRACTION). When the window expires with stale hits
 *   the widget plays a one-shot opacity-fade "lost ×N" flash, then hides.
 * - Weapon indicator is hidden entirely while unarmed; durability renders
 *   as ◆/◇ pips only for weapons that can break by wear.
 * - Run timer is mm:ss, formatted only when the displayed second changes.
 */

import { injectUIStyles, el } from './dom';
import {
  COMBO_BAR_WARNING_FRACTION,
  COMBO_WINDOW_MS,
  GHOST_DELAY_MS,
  GHOST_DRAIN_MS,
  HUD_LOW_HP_FRACTION,
  TICKER_CHASE_FRACTION,
  TICKER_MIN_STEP,
} from '../data/hud';

/**
 * Raw per-frame fields game.ts reads off sim/render state. Flat + scalar so
 * one preallocated instance can be mutated in place every tick with zero
 * steady-state allocation. `waveIndex` is 0-based; negative means no wave is
 * running (tutorial) and hides the wave widget.
 */
export interface HudRawInput {
  hp: number;
  maxHp: number;
  waveIndex: number;
  wavesTotal: number;
  enemiesTotal: number;
  enemiesDowned: number;
  score: number;
  comboActive: boolean;
  comboHits: number;
  comboTier: number;
  comboWindowRemainingMs: number;
  weapon: string | null;
  durability: number | null;
  weaponMaxDurability: number | null;
  runMs: number;
  visible: boolean;
  dim: boolean;
}

/** Derived HUD state the overlay renders (what `deriveHudData` produces). */
export interface HudSnapshot {
  visible: boolean;
  dim: boolean;
  /** hp/maxHp clamped to 0..1. */
  hpFraction: number;
  /** True at or below HUD_LOW_HP_FRACTION (matches the render vignette). */
  lowHp: boolean;
  showWave: boolean;
  /** 1-based wave number (waveIndex + 1); meaningless when !showWave. */
  waveNumber: number;
  wavesTotal: number;
  enemiesAlive: number;
  score: number;
  comboActive: boolean;
  /** Chain length; stays reported (stale) while inactive for "lost ×N". */
  comboHits: number;
  /** Index into the chain point table, 0-based; drives escalation classes. */
  comboTier: number;
  comboWindowRemainingMs: number;
  comboWindowTotalMs: number;
  weapon: string | null;
  durability: number | null;
  weaponMaxDurability: number | null;
  runMs: number;
}

/** Zeroed snapshot — the initial-diff baseline for a fresh overlay. */
export function emptyHudSnapshot(): HudSnapshot {
  return {
    visible: false,
    dim: false,
    hpFraction: 0,
    lowHp: false,
    showWave: false,
    waveNumber: 0,
    wavesTotal: 0,
    enemiesAlive: 0,
    score: 0,
    comboActive: false,
    comboHits: 0,
    comboTier: 0,
    comboWindowRemainingMs: 0,
    comboWindowTotalMs: 0,
    weapon: null,
    durability: null,
    weaponMaxDurability: null,
    runMs: 0,
  };
}

/**
 * Derive snapshot fields into `out` in place — the allocation-free form
 * game.ts calls every rendered frame. Pure: touches nothing but `out`.
 */
export function writeHudData(out: HudSnapshot, raw: HudRawInput): void {
  const maxHp = raw.maxHp > 0 ? raw.maxHp : 0;
  const hpFraction = maxHp > 0 ? Math.min(1, Math.max(0, raw.hp / maxHp)) : 0;
  out.visible = raw.visible;
  out.dim = raw.dim;
  out.hpFraction = hpFraction;
  out.lowHp = hpFraction <= HUD_LOW_HP_FRACTION;
  out.showWave = raw.waveIndex >= 0;
  out.waveNumber = raw.waveIndex + 1;
  out.wavesTotal = raw.wavesTotal;
  out.enemiesAlive = Math.max(0, raw.enemiesTotal - raw.enemiesDowned);
  out.score = raw.score;
  out.comboActive = raw.comboActive;
  out.comboHits = raw.comboHits;
  out.comboTier = raw.comboTier;
  out.comboWindowRemainingMs = raw.comboWindowRemainingMs;
  out.comboWindowTotalMs = COMBO_WINDOW_MS;
  out.weapon = raw.weapon;
  out.durability = raw.durability;
  out.weaponMaxDurability = raw.weaponMaxDurability;
  out.runMs = raw.runMs;
}

/** Pure/functional form of writeHudData — returns a fresh snapshot. */
export function deriveHudData(raw: HudRawInput): HudSnapshot {
  const out = emptyHudSnapshot();
  writeHudData(out, raw);
  return out;
}

/**
 * Elapsed run time as zero-padded mm:ss — byte-identical to the results
 * overlay's Time line so HUD and results always agree.
 */
export function formatRunTimer(runMs: number): string {
  const totalSec = Math.max(0, Math.floor(runMs / 1000));
  const mm = Math.floor(totalSec / 60);
  const ss = totalSec % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/**
 * Durability as filled/empty blade pips, e.g. 2 of 6 → "◆◆◇◇◇◇".
 * Clamps durability into 0..max; max <= 0 renders nothing.
 */
export function formatDurabilityPips(durability: number, maxDurability: number): string {
  if (!Number.isFinite(maxDurability) || maxDurability <= 0) return '';
  const d = Math.max(0, Math.min(Math.floor(durability), maxDurability));
  return '◆'.repeat(d) + '◇'.repeat(maxDurability - d);
}

/** Tier escalation class cap (tier indexes the 5-entry chain table). */
const COMBO_TIER_CLASS_MAX = 4;
/** Lost-flash duration — keep in sync with the lg-hud-lost keyframe. */
const COMBO_LOST_ANIMATION_NAME = 'lg-hud-lost';
/** Combo impact pulse — keep in sync with the lg-hud-combo-pulse keyframe. */
const COMBO_PULSE_ANIMATION_NAME = 'lg-hud-combo-pulse';
/** One-shot pulse class replayed on the counter per tier escalation [D7]. */
const COMBO_PULSE_CLASS = 'lg-hud-combo-count--pulse';

// --- Feedback flourishes [aaa-ui-polish D5/D6] -------------------------------

/**
 * Mutable ghost-bar state [aaa-ui-polish D5] — preallocated by the overlay
 * and mutated in place by `deriveGhostBar` every rendered frame (zero
 * steady-state allocation). The clock is the snapshot's `runMs`: monotonic
 * while a run is active and frozen during pause, so the ghost freeze
 * matches the timer.
 */
export interface GhostBarState {
  /**
   * Last-seen hp fraction — how a damage event is detected (strict
   * decrease). Starts at 0 so the very first sync can never read as damage
   * (a first frame below full reads as healing, which idles the ghost).
   */
  lastHpFraction: number;
  /**
   * Fraction the ghost fill drains FROM — the pre-damage hp fraction at the
   * most recent damage event (the higher of the two candidates when a
   * second hit lands mid-drain). `<= 0` means the ghost is idle.
   */
  ghostFraction: number;
  /** `runMs` at which the drain phase begins (hit time + GHOST_DELAY_MS). */
  ghostDelayUntilMs: number;
  /** Fraction the drain heads to (hp fraction captured at the hit). */
  targetFraction: number;
}

/** Zeroed ghost state — idle; first sync can never register as damage. */
export function emptyGhostBarState(): GhostBarState {
  return { lastHpFraction: 0, ghostFraction: 0, ghostDelayUntilMs: 0, targetFraction: 0 };
}

/** Return `state` to the idle phase in place. */
function idleGhostBar(state: GhostBarState): void {
  state.ghostFraction = 0;
  state.ghostDelayUntilMs = 0;
  state.targetFraction = 0;
}

/**
 * Ghost-damage health bar [aaa-ui-polish D5] — the pure drain model behind
 * the HUD's trailing fill, clocked entirely by `runMs`. Mutates `state` in
 * place (the writeHudData pattern) and returns the ghost fill fraction to
 * display this frame (0 = no ghost). State machine: idle → delay (ghost
 * holds the pre-damage fraction for GHOST_DELAY_MS) → drain (linear to the
 * captured hp fraction over GHOST_DRAIN_MS) → idle.
 *
 * - Damage (strict hp decrease): (re)starts the ghost at the HIGHER of the
 *   current ghost fraction and the pre-damage fraction, so a bigger hit
 *   landing mid-drain re-snaps the trail upward instead of jumping down,
 *   and restarts the delay — the ghost never reads as healing.
 * - Healing (strict hp increase): idles immediately — the fill moves and
 *   no ghost trails a gain.
 * - Reaching the target (drain elapsed): idles; the ghost width then sits
 *   at 0 (the real fill covers the target fraction anyway).
 * - Reduced motion: the ghost is skipped entirely — the state is idled and
 *   0 is returned every frame (the bar shows only the real fill).
 * - Pause: `runMs` frozen ⇒ return value frozen — desired drain behavior.
 *
 * Pure with respect to everything but `state`; exported so vitest pins the
 * state machine without DOM (tests/ui/hudData.test.ts).
 */
export function deriveGhostBar(
  state: GhostBarState,
  hpFraction: number,
  runMs: number,
  reducedMotion: boolean,
): number {
  const prevFraction = state.lastHpFraction;
  state.lastHpFraction = hpFraction;

  if (reducedMotion) {
    // Skip input [task 5.1]: no drain animation ever — idle and stay idle.
    idleGhostBar(state);
    return 0;
  }

  if (hpFraction < prevFraction) {
    // Damage: snap the ghost to the higher pre-damage fraction (the stored
    // drain start already sits at or above the current fill mid-drain, so
    // max() keeps the trail continuous and re-snaps it upward on a bigger
    // hit), then arm a fresh delay.
    state.ghostFraction = Math.max(state.ghostFraction, prevFraction);
    state.targetFraction = hpFraction;
    state.ghostDelayUntilMs = runMs + GHOST_DELAY_MS;
  } else if (hpFraction > prevFraction) {
    // Healing snaps: no ghost on gain.
    idleGhostBar(state);
  }

  if (state.ghostFraction <= 0) return 0; // idle
  if (runMs < state.ghostDelayUntilMs) return state.ghostFraction; // delay: hold

  const drainT = (runMs - state.ghostDelayUntilMs) / GHOST_DRAIN_MS;
  if (drainT >= 1) {
    // Reached the target → idle.
    idleGhostBar(state);
    return 0;
  }
  // Drain: linear from the pre-damage fraction toward the captured target.
  return state.ghostFraction + (state.targetFraction - state.ghostFraction) * drainT;
}

/**
 * Score ticker [aaa-ui-polish D6] — one bounded chase step for the HUD's
 * displayed score: `min(actual, displayed + max(TICKER_MIN_STEP,
 * ceil((actual − displayed) × TICKER_CHASE_FRACTION)))`. The ceil keeps
 * every step a whole point and TICKER_MIN_STEP floors the tail, so the
 * display converges on the EXACT actual value in finite frames; the min
 * clamp makes an actual below the display (run restart) converge DOWNWARD
 * instantly — the display never shows more than the sim score. Pure;
 * exported for unit testing. Reduced motion snaps by bypassing this at the
 * call site (display = actual).
 */
export function deriveTicker(displayed: number, actual: number): number {
  const step = Math.max(
    TICKER_MIN_STEP,
    Math.ceil((actual - displayed) * TICKER_CHASE_FRACTION),
  );
  return Math.min(actual, displayed + step);
}

export class HudOverlay {
  private readonly root: HTMLDivElement;
  private readonly hpWidget: HTMLDivElement;
  private readonly hpGhostFill: HTMLDivElement;
  private readonly hpFill: HTMLDivElement;
  private readonly timerValue: HTMLElement;
  private readonly waveWidget: HTMLDivElement;
  private readonly waveMain: HTMLElement;
  private readonly waveSub: HTMLElement;
  private readonly scoreValue: HTMLElement;
  private readonly comboWidget: HTMLDivElement;
  private readonly comboCount: HTMLElement;
  private readonly comboBar: HTMLDivElement;
  private readonly comboBarFill: HTMLDivElement;
  private readonly weaponWidget: HTMLDivElement;
  private readonly weaponName: HTMLElement;
  private readonly weaponPips: HTMLElement;

  // --- last-written diff state (never read for logic, only to skip writes) ---
  private rootVisible = false;
  private rootDim = false;
  private lastHpPct = -1;
  private lastGhostPct = -1;
  private lastLowHp: boolean | null = null;
  private lastTimerSec = -1;
  private lastWaveKey: string | null = null;
  private lastScore = -1;
  private lastComboActive: boolean | null = null;
  private lastComboHits = -1;
  private lastComboTierClass = '';
  private lastComboBarPct = -1;
  private lastComboWarn: boolean | null = null;
  private lastWeaponKey: string | null = null;
  private comboLostShown = false;

  // --- feedback flourish state [aaa-ui-polish D5/D6/D7] ---
  /** Ghost-damage state machine, clocked by runMs (see deriveGhostBar). */
  private readonly ghostState: GhostBarState = emptyGhostBarState();
  /** Displayed (chasing) score — the diff key is this, not the sim score. */
  private displayedScore = 0;
  /** Last-seen combo tier for the one-shot impact pulse (0 when inactive). */
  private lastPulseTier = 0;
  /** Reduced motion read once at construct (popups precedent). */
  private reducedMotion = false;

  constructor(parent: HTMLElement) {
    injectUIStyles();

    // Top-left: vitality + run timer. Ghost trail renders UNDER the real
    // fill (DOM order), segment ticks paint on the track background.
    this.hpGhostFill = el('div', 'lg-hud-hp-ghost');
    this.hpFill = el('div', 'lg-hud-hp-fill');
    const hpTrack = el('div', 'lg-hud-hp-track', this.hpGhostFill, this.hpFill);
    this.hpWidget = el(
      'div',
      'lg-hud-hp',
      el('div', 'lg-hud-label', 'Health'),
      hpTrack,
    );
    this.hpWidget.dataset.ui = 'hud-hp';
    this.timerValue = el('span', 'lg-hud-num lg-hud-timer-value', '00:00');
    const timer = el('div', 'lg-hud-timer', this.timerValue);
    timer.dataset.ui = 'hud-timer';
    const topLeft = el('div', 'lg-hud-widget lg-hud-topleft', this.hpWidget, timer);

    // Top-center: wave progress.
    this.waveMain = el('span', 'lg-hud-num lg-hud-wave-main', '');
    this.waveSub = el('span', 'lg-hud-wave-sub', '');
    this.waveWidget = el('div', 'lg-hud-widget lg-hud-wave hidden', this.waveMain, this.waveSub);
    this.waveWidget.dataset.ui = 'hud-wave';

    // Top-right: score + combo.
    this.scoreValue = el('span', 'lg-hud-num lg-hud-score-value', '0');
    const score = el(
      'div',
      'lg-hud-score',
      el('div', 'lg-hud-label', 'Score'),
      this.scoreValue,
    );
    score.dataset.ui = 'hud-score';
    this.comboCount = el('span', 'lg-hud-num lg-hud-combo-count', '');
    this.comboBarFill = el('div', 'lg-hud-combo-bar-fill');
    this.comboBar = el('div', 'lg-hud-combo-bar', this.comboBarFill);
    this.comboWidget = el('div', 'lg-hud-combo hidden', this.comboCount, this.comboBar);
    this.comboWidget.dataset.ui = 'hud-combo';
    this.comboWidget.addEventListener('animationend', (e) => {
      if (e.animationName === COMBO_LOST_ANIMATION_NAME) this.clearComboLost();
      else if (e.animationName === COMBO_PULSE_ANIMATION_NAME) {
        this.comboCount.classList.remove(COMBO_PULSE_CLASS);
      }
    });
    const topRight = el('div', 'lg-hud-widget lg-hud-topright', score, this.comboWidget);

    // Bottom-left: weapon.
    this.weaponName = el('span', 'lg-hud-num lg-hud-weapon-name', '');
    this.weaponPips = el('span', 'lg-hud-weapon-pips', '');
    this.weaponWidget = el('div', 'lg-hud-widget lg-hud-weapon hidden', this.weaponName, this.weaponPips);
    this.weaponWidget.dataset.ui = 'hud-weapon';

    this.root = el('div', 'lg-hud hidden', topLeft, this.waveWidget, topRight, this.weaponWidget);
    this.root.dataset.ui = 'hud';

    parent.appendChild(this.root);

    // Reduced motion is read once and tracked via change events — the
    // popups.ts precedent; the ghost skip + ticker snap consume it.
    if (typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = mq.matches;
      mq.addEventListener('change', (e) => {
        this.reducedMotion = e.matches;
      });
    }
  }

  /**
   * Diff `s` against the last-written values and update the DOM only where
   * something changed. While the HUD is hidden no widget writes happen at
   * all; on re-show the diff still catches every accumulated change.
   */
  sync(s: HudSnapshot): void {
    if (s.visible !== this.rootVisible) {
      this.rootVisible = s.visible;
      this.root.classList.toggle('hidden', !s.visible);
      if (!s.visible) {
        this.clearComboLost();
        // Reset transient flourishes with the widget writes: a stale ghost
        // drain or ticker chase must never survive into the next run (the
        // last-written ghost pct is also re-armed so the width re-syncs).
        idleGhostBar(this.ghostState);
        this.lastGhostPct = -1;
        this.displayedScore = 0;
        this.lastScore = -1;
      }
    }
    if (!s.visible) return;

    if (s.dim !== this.rootDim) {
      this.rootDim = s.dim;
      this.root.classList.toggle('lg-hud--dim', s.dim);
    }

    // Health bar (fill width + danger presentation).
    const hpPct = Math.round(s.hpFraction * 1000) / 10;
    if (hpPct !== this.lastHpPct) {
      this.lastHpPct = hpPct;
      this.hpFill.style.width = `${hpPct}%`;
    }
    if (s.lowHp !== this.lastLowHp) {
      this.lastLowHp = s.lowHp;
      this.hpWidget.classList.toggle('lg-hud-hp--danger', s.lowHp);
    }
    // Ghost-damage trail [aaa-ui-polish D5]: pure state machine clocked by
    // runMs; reduced motion skips it entirely (returns 0 every frame).
    const ghostPct =
      Math.round(deriveGhostBar(this.ghostState, s.hpFraction, s.runMs, this.reducedMotion) * 1000) /
      10;
    if (ghostPct !== this.lastGhostPct) {
      this.lastGhostPct = ghostPct;
      this.hpGhostFill.style.width = `${ghostPct}%`;
    }

    // Run timer — format only when the displayed second changes.
    const timerSec = Math.floor(s.runMs / 1000);
    if (timerSec !== this.lastTimerSec) {
      this.lastTimerSec = timerSec;
      this.timerValue.textContent = formatRunTimer(timerSec * 1000);
    }

    // Wave progress.
    const waveKey = s.showWave ? `${s.waveNumber}|${s.wavesTotal}|${s.enemiesAlive}` : '';
    if (waveKey !== this.lastWaveKey) {
      this.lastWaveKey = waveKey;
      this.waveWidget.classList.toggle('hidden', !s.showWave);
      if (s.showWave) {
        this.waveMain.textContent = `Wave ${s.waveNumber} of ${s.wavesTotal}`;
        this.waveSub.textContent =
          s.enemiesAlive === 1 ? '1 enemy standing' : `${s.enemiesAlive} enemies standing`;
      }
    }

    // Score ticker [aaa-ui-polish D6]: the displayed value chases the sim
    // score through deriveTicker (bounded step per rendered frame, exact
    // convergence, instant downward clamp on run restart); the diff key is
    // the DISPLAYED value so DOM writes stay proportional to change.
    // Reduced motion snaps the display straight to the sim score.
    this.displayedScore = this.reducedMotion ? s.score : deriveTicker(this.displayedScore, s.score);
    if (this.displayedScore !== this.lastScore) {
      this.lastScore = this.displayedScore;
      this.scoreValue.textContent = String(this.displayedScore);
    }

    // Combo counter + draining chain-window bar + "lost" presentation.
    if (s.comboActive) {
      if (this.comboLostShown) this.clearComboLost();
      if (this.lastComboActive !== true) this.comboWidget.classList.remove('hidden');
      if (s.comboHits !== this.lastComboHits) {
        this.lastComboHits = s.comboHits;
        this.comboCount.textContent = `×${s.comboHits}`;
      }
      // Impact pulse [aaa-ui-polish D7]: one-shot class restart on a tier
      // INCREASE only — same-tier hits never retrigger, a new chain starts
      // from tier 0 (lastPulseTier resets while inactive).
      if (s.comboTier > this.lastPulseTier) this.fireComboPulse();
      this.lastPulseTier = s.comboTier;
      const tierClass = `lg-hud-combo--t${Math.min(s.comboTier, COMBO_TIER_CLASS_MAX)}`;
      if (tierClass !== this.lastComboTierClass) {
        if (this.lastComboTierClass !== '') this.comboWidget.classList.remove(this.lastComboTierClass);
        this.comboWidget.classList.add(tierClass);
        this.lastComboTierClass = tierClass;
      }
      const frac = s.comboWindowTotalMs > 0 ? s.comboWindowRemainingMs / s.comboWindowTotalMs : 0;
      const barPct = Math.max(0, Math.min(100, Math.round(frac * 100)));
      if (barPct !== this.lastComboBarPct) {
        this.lastComboBarPct = barPct;
        this.comboBarFill.style.width = `${barPct}%`;
      }
      const warn = frac < COMBO_BAR_WARNING_FRACTION;
      if (warn !== this.lastComboWarn) {
        this.lastComboWarn = warn;
        this.comboBar.classList.toggle('lg-hud-combo-bar--warn', warn);
      }
    } else if (this.lastComboActive === true && s.comboHits > 0 && !this.comboLostShown) {
      // Window expired with stale chain hits → explicit "lost ×N" flash;
      // hidden again by the animationend listener (clearComboLost).
      this.comboLostShown = true;
      this.comboCount.textContent = `×${s.comboHits}`;
      this.comboWidget.classList.remove('hidden');
      this.comboWidget.classList.add('lg-hud-combo--lost');
    } else if (!this.comboLostShown) {
      this.comboWidget.classList.add('hidden');
    }
    if (!s.comboActive) this.lastPulseTier = 0; // fresh chains pulse from tier 1 again
    this.lastComboActive = s.comboActive;

    // Weapon indicator (hidden entirely while unarmed).
    const weaponKey = `${s.weapon ?? ''}|${s.durability ?? -1}|${s.weaponMaxDurability ?? -1}`;
    if (weaponKey !== this.lastWeaponKey) {
      this.lastWeaponKey = weaponKey;
      const armed = s.weapon !== null;
      this.weaponWidget.classList.toggle('hidden', !armed);
      if (armed) {
        this.weaponName.textContent = s.weapon;
        if (s.durability !== null && s.weaponMaxDurability !== null) {
          this.weaponPips.textContent = formatDurabilityPips(s.durability, s.weaponMaxDurability);
          this.weaponPips.classList.remove('hidden');
        } else {
          this.weaponPips.classList.add('hidden');
        }
      }
    }
  }

  /**
   * Replay the one-shot impact pulse on the combo counter [aaa-ui-polish
   * D7]: remove-class → force-reflow → add-class restarts the CSS animation
   * even when it is already running (allocation-free). The class is removed
   * again by the animationend listener; reduced motion degrades the
   * keyframe to an opacity-only flash in the stylesheet (RM block).
   */
  private fireComboPulse(): void {
    this.comboCount.classList.remove(COMBO_PULSE_CLASS);
    void this.comboCount.offsetWidth; // force reflow so the animation restarts
    this.comboCount.classList.add(COMBO_PULSE_CLASS);
  }

  /** End the lost-flash: hide the combo widget and reset its diff state. */
  private clearComboLost(): void {
    this.comboLostShown = false;
    this.comboWidget.classList.remove('lg-hud-combo--lost');
    // A pending pulse must not resurrect when --lost's animation shorthand
    // stops overriding it.
    this.comboCount.classList.remove(COMBO_PULSE_CLASS);
    this.comboWidget.classList.add('hidden');
    this.lastComboActive = false;
    this.lastComboHits = -1;
    this.lastComboBarPct = -1;
    this.lastComboWarn = null;
    this.lastPulseTier = 0;
    if (this.lastComboTierClass !== '') {
      this.comboWidget.classList.remove(this.lastComboTierClass);
      this.lastComboTierClass = '';
    }
  }
}
