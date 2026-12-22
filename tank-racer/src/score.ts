// Pure skill-score math — combo multiplier, drift ticks, near-miss arm/confirm,
// perfect-start window, plus gap/medal/streak helpers. No THREE, no DOM, no
// clock reads: callers feed per-frame values and a race-clock `now`, so every
// rule is unit-testable. All mutable state is one plain serializable
// ScoreState (the future ScoreRuntime seed in game.ts); functions mutate it in
// place and return whatever the caller needs (payouts, award flags).

// --- Base point values (single tunable surface, per spec skill-score) ---

export const HIT_POINTS = 150;
export const WRECK_POINTS = 300;
export const NEAR_MISS_POINTS = 100;
export const DRIFT_TICK_POINTS = 25;
export const PERFECT_START_POINTS = 50;

// --- Combo multiplier rules ---

export const COMBO_MAX = 5;
export const COMBO_STEP = 0.5;
/** Seconds any scoring event buys before the multiplier decays back to ×1. */
export const COMBO_WINDOW_S = 3;

// --- Drift scoring rules ---

/** Accumulated active-drift seconds between ticks. */
export const DRIFT_TICK_S = 0.5;
/** Lateral slip (u/s, absolute) needed to count as drifting. */
export const DRIFT_LATERAL_MIN = 8;
/** Forward speed floor (u/s) — slow crawls never drift-score. */
export const DRIFT_SPEED_FLOOR = 12;

// --- Near-miss rules ---

/** Proximity (u) that can arm a near-miss candidate. */
export const NEAR_MISS_DIST = 3.2;
/** Both tanks must exceed this speed (u/s) for a pass to arm. */
export const NEAR_MISS_SPEED_FLOOR = 20;
/** Contact-free seconds after arming before separation pays out. */
export const NEAR_MISS_CONFIRM_S = 0.4;
/** Per-rival silence after an award before a new candidate may arm. */
export const NEAR_MISS_COOLDOWN_S = 2.5;

// --- Perfect start / launch boost (reward-loop) ---

/** Window opens this long before "GO!" ... */
export const PERFECT_START_EARLY_S = 0.4;
/** ... and closes this long after it. */
export const PERFECT_START_LATE_S = 0.05;
export const LAUNCH_BOOST_S = 1.5;
export const LAUNCH_BOOST_MULT = 1.3;

// --- State ---

/** Per-rival near-miss state machine (arm/confirm + cooldown). */
export interface NearMissPair {
  /** Race-clock time the candidate was armed, or null when idle. */
  armedAt: number | null;
  /** Race-clock time of the last award; cooldown lives off this. */
  lastAward: number;
}

/**
 * The whole score runtime for one human racer. Plain serializable on purpose:
 * game.ts holds it directly and can JSON-roundtrip it if ever needed.
 */
export interface ScoreState {
  score: number;
  /** Combo multiplier, ×1..×COMBO_MAX. */
  multiplier: number;
  /** Seconds left before the multiplier decays to ×1. */
  comboTimer: number;
  /** Active-drift seconds accrued toward the next drift tick. */
  driftTime: number;
  /** Near-miss state per rival id. */
  pairs: Record<string, NearMissPair>;
}

/** Sentinel for "never awarded": far enough back that no cooldown is live. */
const NEVER_AWARDED = -1e9;

export function createScoreState(): ScoreState {
  return { score: 0, multiplier: 1, comboTimer: 0, driftTime: 0, pairs: {} };
}

// --- Combo multiplier ---

/**
 * A discrete scoring event (hit, wreck, near-miss, perfect start — never a
 * drift tick): grow the multiplier by COMBO_STEP toward COMBO_MAX and reset
 * the window. Payout happens BEFORE this — callers pay base × old multiplier,
 * then call this (awardEvent below does both in the right order).
 */
export function comboAfterEvent(state: ScoreState): ScoreState {
  state.multiplier = Math.min(COMBO_MAX, state.multiplier + COMBO_STEP);
  state.comboTimer = COMBO_WINDOW_S;
  return state;
}

/**
 * Per-frame combo decay. The timer counts down; on expiry the multiplier
 * snaps back to ×1 so the next event pays base value again.
 */
export function comboDecay(state: ScoreState, dt: number): ScoreState {
  state.comboTimer = Math.max(0, state.comboTimer - dt);
  if (state.comboTimer <= 0) state.multiplier = 1;
  return state;
}

/** Being wrecked resets the chain immediately — no graceful decay. */
export function comboReset(state: ScoreState): ScoreState {
  state.multiplier = 1;
  state.comboTimer = 0;
  return state;
}

/**
 * Pay a discrete scoring event: base × current (pre-growth) multiplier is
 * added to the score, then the combo climbs and its window resets. Returns
 * the points awarded (for the HUD pop). Drift ticks must NOT use this —
 * they pay without growing (see driftTick).
 */
export function awardEvent(basePoints: number, state: ScoreState): number {
  const points = Math.round(basePoints * state.multiplier);
  state.score += points;
  comboAfterEvent(state);
  return points;
}

// --- Drift scoring ---

/**
 * Per-frame drift accrual for one human racer.
 *
 * Drift is active only while |lateralSpeed| > DRIFT_LATERAL_MIN,
 * forwardSpeed > DRIFT_SPEED_FLOOR, throttle held and spinTimer === 0.
 * Active time accumulates across frames; every full DRIFT_TICK_S pays
 * DRIFT_TICK_POINTS × the CURRENT multiplier (drift refreshes the combo
 * window but never grows the multiplier). Inactive frames pause accrual —
 * accumulated time is kept so a brief lift doesn't erase a near-tick —
 * but a spin-out ENDS the chain: driftTime is wiped and the next tick
 * needs a fresh full window. Returns points paid this frame (0 most frames).
 */
export function driftTick(
  lateralSpeed: number,
  forwardSpeed: number,
  throttle: boolean,
  spinTimer: number,
  dt: number,
  state: ScoreState,
): number {
  // Spin-out always ends the chain, even mid-drift.
  if (spinTimer > 0) {
    state.driftTime = 0;
    return 0;
  }
  const slipping = Math.abs(lateralSpeed) > DRIFT_LATERAL_MIN;
  if (!(slipping && forwardSpeed > DRIFT_SPEED_FLOOR && throttle)) {
    return 0; // pause: keep driftTime (grace), just stop accruing
  }
  state.driftTime += dt;
  if (state.driftTime < DRIFT_TICK_S) return 0;
  state.driftTime -= DRIFT_TICK_S;
  const points = Math.round(DRIFT_TICK_POINTS * state.multiplier);
  state.score += points;
  state.comboTimer = COMBO_WINDOW_S; // refresh, never grow
  return points;
}

// --- Near-miss detection ---

/**
 * Arm/confirm state machine for one human-vs-rival pair, per frame.
 *
 * Timing is purely race-clock based (`now`), so there is no dt parameter:
 * arm/confirm/cooldown all compare stored timestamps against now.
 *
 * - If within NEAR_MISS_DIST, both speeds exceed NEAR_MISS_SPEED_FLOOR and
 *   the per-rival cooldown is not live, a candidate is armed (armedAt = now).
 * - While armed: a collision cancels it (the collision path scores instead);
 *   once NEAR_MISS_CONFIRM_S has elapsed AND the pair has separated past
 *   NEAR_MISS_DIST, it awards once (points = NEAR_MISS_POINTS × multiplier)
 *   and starts a NEAR_MISS_COOLDOWN_S cooldown for that rival.
 * - Speeds dropping below the floor while merely close (not armed) is a no-op.
 *
 * `pair` may be null (first sighting of that rival); the same mutated object
 * is returned for the caller to store, keyed by rival id. `multiplier`
 * defaults to 1; integrated callers should use applyNearMiss instead.
 */
export function nearMissCheck(
  dist: number,
  mySpeed: number,
  rivalSpeed: number,
  colliding: boolean,
  pair: NearMissPair | null,
  now: number,
  multiplier = 1,
): { award: boolean; points: number; pair: NearMissPair } {
  const p: NearMissPair = pair ?? { armedAt: null, lastAward: NEVER_AWARDED };
  const result = { award: false, points: 0, pair: p };
  if (colliding) {
    // Contact is not a near-miss: any live candidate dies.
    p.armedAt = null;
    return result;
  }
  if (p.armedAt === null) {
    const onCooldown = now - p.lastAward < NEAR_MISS_COOLDOWN_S;
    const fast =
      mySpeed > NEAR_MISS_SPEED_FLOOR && rivalSpeed > NEAR_MISS_SPEED_FLOOR;
    if (dist < NEAR_MISS_DIST && fast && !onCooldown) p.armedAt = now;
    return result;
  }
  const confirmed = now - p.armedAt >= NEAR_MISS_CONFIRM_S;
  const separated = dist >= NEAR_MISS_DIST;
  if (confirmed && separated) {
    p.armedAt = null;
    p.lastAward = now;
    result.award = true;
    result.points = Math.round(NEAR_MISS_POINTS * multiplier);
  }
  return result;
}

/**
 * Integrated near-miss for game.ts: reads/writes the pair inside
 * state.pairs[rivalId], pays with the state's current multiplier and — since
 * a near-miss is a discrete scoring event — grows the combo via
 * awardEvent-style rules (pay pre-growth multiplier, then climb).
 * Use this OR nearMissCheck per pair, never both.
 */
export function applyNearMiss(
  dist: number,
  mySpeed: number,
  rivalSpeed: number,
  colliding: boolean,
  rivalId: string,
  now: number,
  state: ScoreState,
): { award: boolean; points: number } {
  const res = nearMissCheck(
    dist,
    mySpeed,
    rivalSpeed,
    colliding,
    state.pairs[rivalId] ?? null,
    now,
    state.multiplier,
  );
  state.pairs[rivalId] = res.pair;
  if (!res.award) return { award: false, points: 0 };
  state.score += res.points;
  comboAfterEvent(state);
  return { award: true, points: res.points };
}

// --- Perfect start (reward-loop launch window) ---

/**
 * True when the racer was already holding accelerate within the timing
 * window: `secondsRelativeToGo` is the moment throttle went down relative to
 * "GO!" (negative = early). Window is [GO−PERFECT_START_EARLY_S,
 * GO+PERFECT_START_LATE_S], boundaries inclusive; holding earlier than that
 * is jumping the gun, later is a plain start.
 */
export function isPerfectStart(secondsRelativeToGo: number): boolean {
  return (
    secondsRelativeToGo >= -PERFECT_START_EARLY_S &&
    secondsRelativeToGo <= PERFECT_START_LATE_S
  );
}

// --- Results / title helpers ---

/**
 * "+0.84s" style gap for results rows. Truncates to hundredths — same
 * display-truncation rule as formatRaceTime's tenths. Negative or non-finite
 * inputs (DNF-ish, bad clock) get the em-dash used for non-finishers.
 */
export function formatGap(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  const hundredths = Math.floor(seconds * 100);
  const whole = Math.floor(hundredths / 100);
  const frac = hundredths % 100;
  return `+${whole}.${String(frac).padStart(2, "0")}s`;
}

export type Medal = "gold" | "silver" | "bronze";

export interface MedalTimes {
  gold: number;
  silver: number;
  bronze: number;
}

/** Highest tier whose target time is met; at-or-under counts. */
export function medalFor(
  totalTime: number,
  medalTimes: MedalTimes,
): Medal | null {
  if (totalTime <= medalTimes.gold) return "gold";
  if (totalTime <= medalTimes.silver) return "silver";
  if (totalTime <= medalTimes.bronze) return "bronze";
  return null;
}

/** Local date as a YYYY-MM-DD string, for streak bookkeeping. */
export function todayString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Days since 1970-01-01 for a proleptic-Gregorian civil date
 * (Howard Hinnant's days_from_civil). Pure integer math so streak logic
 * never touches the clock or timezones.
 */
function daysFromCivil(y: number, m: number, d: number): number {
  const yAdj = m <= 2 ? y - 1 : y;
  const era = Math.floor((yAdj >= 0 ? yAdj : yAdj - 399) / 400);
  const yoe = yAdj - era * 400; // [0, 399]
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function parseDay(s: string): number {
  const [y, m, d] = s.split("-").map(Number);
  return daysFromCivil(y, m, d);
}

/**
 * Streak count after today's race. `today`/`prev.last` are local YYYY-MM-DD
 * strings so tests are deterministic: first ever → 1; same day → count
 * unchanged; yesterday → count + 1; anything older (or inconsistent) → 1.
 */
export function nextStreak(
  prev: { last: string; count: number } | null,
  today: string,
): number {
  if (!prev) return 1;
  if (prev.last === today) return prev.count;
  const diff = parseDay(today) - parseDay(prev.last);
  return diff === 1 ? prev.count + 1 : 1;
}
