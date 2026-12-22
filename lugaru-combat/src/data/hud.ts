/**
 * HUD & endgame tunables [ui-ux-overhaul D8] — every number the combat HUD,
 * score popups, results tally, grade curve, and SFX layer read lives here
 * (global constraints: no magic numbers outside src/data/).
 *
 * Pure data: no three/Rapier/DOM imports, no side effects — safe to import
 * from src/combat/ (the ScoreLedger event-log bound lives here too) and from
 * src/ui/ presentation code alike.
 *
 * ---------------------------------------------------------------------------
 * GRADE CALIBRATION (Normal column; Easy/Hard shifted −25% / +20%)
 *
 * Score sources per arena run (5 enemies: 3 wolves @160 hp + 2 rabbits
 * @100 hp = 680 total hp): every landed player strike feeds the combo chain
 * (66 base → 1066 at the 5th chained hit, hyperbolic decay past it) and
 * named bonuses award 30–150 each (REVERSAL 30, NINJA_THROW 60, REVERSAL_KO
 * / STEALTH_KILL / LEG_CANNON 100, NICE_AIM / STYLE_WALLKICK 150).
 *
 * Strikes deal ~10–30 damage (punch 10, kicks 14, wallKick 25, legCannon 30,
 * sword 22), so clearing all five enemies takes roughly 25–40 landed
 * strikes. With average chaining (runs of 3–5 hits, some resets — a 4-hit
 * chain scores 998, a 5-hit 2064) a clean run with NO named bonuses lands
 * ≈ 2000–3000 points → that straddles the Normal B/C line (C 1000, B 2000).
 * The same strike volume with tighter chaining (a couple of 5-hit peaks)
 * plus several style bonuses (≈ +500) reaches ≈ 4000–5000 → Normal S 4500,
 * with A 3000 midway. Easy shifts down (enemies rarely reverse at
 * reversalChance 0.15, sloppier fights); Hard shifts up (longer fights, more
 * player reversal/stealth chances to cash in). Recalibrating is a data edit;
 * grade tests pin ordering S > A > B > C per difficulty.
 * ---------------------------------------------------------------------------
 * FEEDBACK FLOURISH CALIBRATION [aaa-ui-polish D9]
 *
 * Two perceived-feedback smoothers, both consumed per rendered frame
 * (~16.7 ms) by src/ui/hud.ts. Ghost-damage bar: the full envelope is
 * GHOST_DELAY_MS + GHOST_DRAIN_MS ≈ 1 s — the same "let it read, then let
 * it go" window as a 1200 ms popup; healing snaps, only damage trails.
 * Score ticker: at TICKER_CHASE_FRACTION 0.2/frame a full-run gap
 * (≈2000–5000 pts) decays geometrically to within a few points in <0.7 s,
 * and TICKER_MIN_STEP 1 floors the tail so a +1 gain still converges
 * exactly instead of stalling below one step.
 * ---------------------------------------------------------------------------
 */

import { VIGNETTE_HP_FRACTION } from './tuning';
import type { Difficulty } from '../types';

// --- Score popups [D5] -------------------------------------------------------

/** Popup rise+fade lifetime (ms) before it returns to the pool. */
export const SCORE_POPUP_LIFETIME_MS = 1200;
/** Max concurrent popups; oldest culled first. Doubles as the DOM pool size. */
export const SCORE_POPUP_CAP = 12;
/**
 * Bound on the ScoreLedger's drained event log [D4]: records beyond this
 * drop oldest-first so an undrained ledger cannot grow unbounded. Consumers
 * are expected to drain every sim step; the cap is defensive only.
 */
export const SCORE_EVENT_LOG_CAP = 64;

// --- Health / combo bar [combat-hud spec] ------------------------------------

/**
 * Low-HP danger threshold — deliberately the same diegetic fraction the
 * render vignette already uses, so HUD and screen treatment agree.
 */
export const HUD_LOW_HP_FRACTION = VIGNETTE_HP_FRACTION;

/**
 * The chain gap constant stays owned by tuning.ts (the chain scoring logic
 * and table live there); re-exported so HUD code has a single import site.
 */
export { COMBO_WINDOW_MS } from './tuning';
/** Combo bar flips to its warning presentation once remaining-chain-fraction falls below this. */
export const COMBO_BAR_WARNING_FRACTION = 0.25;

// --- Results tally [endgame-screens spec] ------------------------------------

/** Score count-up duration (ms); skippable by input, bypassed under reduced motion. */
export const RESULTS_TALLY_DURATION_MS = 1500;

// --- HUD feedback flourishes [aaa-ui-polish D9] ------------------------------

/**
 * Ghost-damage health bar, delay phase (ms): after a hit, the trailing
 * "ghost" fill holds the pre-damage hp fraction for this long before it
 * starts draining to the real hp fraction. Consumed by the HUD health-bar
 * renderer (src/ui/hud.ts) per rendered frame. 400 ms ≈ 24 frames @ 60 fps
 * — long enough for the hit flash + hurt thud to register as the cause,
 * short enough that the trailing fill still feels attached to the hit.
 * Healing snaps the bar immediately (no ghost on gain).
 */
export const GHOST_DELAY_MS = 400;

/**
 * Ghost-damage health bar, drain phase (ms): after GHOST_DELAY_MS the ghost
 * fill drains linearly from the pre-damage fraction to the real hp fraction
 * over this duration. 600 ms ≈ 36 frames @ 60 fps — linear (not eased) so
 * the player can read the magnitude of the loss, and gone before the next
 * typical exchange; delay + drain ≈ 1 s matches the popup-lifetime envelope
 * (SCORE_POPUP_LIFETIME_MS 1200).
 */
export const GHOST_DRAIN_MS = 600;

/**
 * Score ticker floor (points per rendered frame): with the chase fraction
 * alone the per-frame step ceil(gap * TICKER_CHASE_FRACTION) rounds to 0
 * near convergence, so a +1 gain would never land. Min step 1 guarantees
 * the displayed score converges exactly, even on the smallest award.
 */
export const TICKER_MIN_STEP = 1;

/**
 * Score ticker chase fraction (of remaining gap, per rendered frame):
 * next = min(actual, displayed + max(TICKER_MIN_STEP,
 * ceil((actual − displayed) * TICKER_CHASE_FRACTION))). Consumed by the HUD
 * score readout (src/ui/hud.ts). 0.2/frame @ 60 fps closes a full-run gap
 * (≈2000–5000 pts) to within a few points in <0.7 s — fast early chase,
 * gentle settle — and stays comfortably inside the 1500 ms results-tally
 * count-up budget for the same kind of roll-up.
 */
export const TICKER_CHASE_FRACTION = 0.2;

// --- Grades [D8] -------------------------------------------------------------

/** Cutoffs per grade letter; a total below C grades D. */
export interface GradeThresholds {
  S: number;
  A: number;
  B: number;
  C: number;
}

export const GRADE_THRESHOLDS: Record<Difficulty, GradeThresholds> = {
  easy: { S: 3400, A: 2300, B: 1500, C: 750 },
  normal: { S: 4500, A: 3000, B: 2000, C: 1000 },
  hard: { S: 5400, A: 3600, B: 2400, C: 1200 },
};

// --- SFX [D7] ----------------------------------------------------------------

/** Per-patch peak gain (0..1) for the synthesized SFX voice of the same name. */
export const SFX_GAINS = {
  click: 0.5,
  hover: 0.25,
  hitTick: 0.4,
  koSting: 0.6,
  hurtThud: 0.5,
  heartbeat: 0.35,
  banner: 0.5,
  stepSuccess: 0.5,
  newBest: 0.7,
} as const;

/** Max simultaneous SFX voices; plays beyond this cull the oldest. */
export const SFX_VOICE_CAP = 16;
/** Min gap (ms) between two hover ticks so gliding the cursor stays quiet. */
export const SFX_HOVER_THROTTLE_MS = 60;
