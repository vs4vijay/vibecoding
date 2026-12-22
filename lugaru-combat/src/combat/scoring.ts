/**
 * Combo scoring ledger [spec §3.6; plan Task 9]. ScoreLedger accumulates
 * named bonus awards and combo-chain hits into per-label buckets for the
 * results screen breakdown; registerComboHit implements the ×2 ×4 ×8 ×16
 * chain (66→133→266→533→1066) with a COMBO_WINDOW_MS timeout — hits spaced
 * further apart restart the chain — decaying geometrically past the peak.
 *
 * Pure data: no DOM, no clock. Callers inject nowMs (sim time, not
 * Date.now) so replays and tests stay deterministic.
 *
 * HUD-facing surface [ui-ux-overhaul D4]: comboState(nowMs) reads the live
 * chain without mutating it, and drainEvents() hands out (and clears) the
 * bounded log of score events appended by award()/registerComboHit() so the
 * presentation layer can react without the sim knowing about UI.
 */

import {
  COMBO_CHAIN_POINTS,
  COMBO_DECAY_NUMERATOR,
  COMBO_WINDOW_MS,
  SCORE_LEG_CANNON,
  SCORE_NICE_AIM,
  SCORE_NINJA_THROW,
  SCORE_REVERSAL,
  SCORE_REVERSAL_KO,
  SCORE_STEALTH_KILL,
  SCORE_STYLE_WALLKICK,
} from '../data/tuning';
import { SCORE_EVENT_LOG_CAP } from '../data/hud';

/** Every named award the ledger accepts [spec §3.6 table]. */
export const SCORE_EVENTS = {
  REVERSAL: SCORE_REVERSAL,
  REVERSAL_KO: SCORE_REVERSAL_KO,
  STEALTH_KILL: SCORE_STEALTH_KILL,
  LEG_CANNON: SCORE_LEG_CANNON,
  NICE_AIM: SCORE_NICE_AIM,
  STYLE_WALLKICK: SCORE_STYLE_WALLKICK,
  NINJA_THROW: SCORE_NINJA_THROW,
} as const;

/** One named bonus award — plain data so any effect layer can emit it. */
export type ScoreEvent = { readonly [K in keyof typeof SCORE_EVENTS]: { type: K } }[keyof typeof SCORE_EVENTS];

/** Results-screen line: one bucket's label, accumulated points, hit count. */
export interface ScoreBreakdownRow {
  label: string;
  points: number;
  count: number;
}

/**
 * Live combo-chain snapshot for the HUD's draining bar [D4]. Read-only:
 * querying never mutates chain state.
 * - `hits` is the length of the most recent chain; it intentionally stays
 *   reported (stale) while inactive so the HUD can render the "lost ×N"
 *   presentation when the chain expires.
 * - `windowRemainingMs` is the ms of chain gap left before expiry; 0 when
 *   inactive. The HUD drains its bar against this.
 * - `tier` indexes the chain table (0 = 66-hit base, …, capped at
 *   COMBO_CHAIN_POINTS.length − 1 past the peak); 0 when inactive.
 */
export interface ComboState {
  active: boolean;
  hits: number;
  windowRemainingMs: number;
  tier: number;
}

/**
 * One drained score event for popups and SFX hooks [D4]: `award()` appends
 * kind 'named' records, registerComboHit() appends kind 'combo' records
 * carrying the chain length after that hit. Consumed exactly once via
 * drainEvents() — draining never touches score or breakdown.
 */
export interface ScoreEventRecord {
  kind: 'named' | 'combo';
  label: string;
  points: number;
  /** Combo records only: chain hit count after this hit. */
  hits?: number;
}

/** Human-facing labels for the results screen, keyed like SCORE_EVENTS. */
const LABELS: Record<keyof typeof SCORE_EVENTS, string> = {
  REVERSAL: 'Reversal',
  REVERSAL_KO: 'Reversal KO',
  STEALTH_KILL: 'Stealth Kill',
  LEG_CANNON: 'Leg Cannon',
  NICE_AIM: 'Nice Aim',
  STYLE_WALLKICK: 'Style: Wallkick',
  NINJA_THROW: 'Ninja Throw',
};

const COMBO_LABEL = 'Combo';

interface Bucket {
  label: string;
  points: number;
  count: number;
}

export class ScoreLedger {
  private buckets = new Map<string, Bucket>();
  private score = 0;
  /** Drained event log [D4]; bounded by SCORE_EVENT_LOG_CAP (oldest dropped). */
  private events: ScoreEventRecord[] = [];

  /** Combo-chain state: points the next chained hit is worth + last-hit ms. */
  private chainNextIdx = 0;
  private lastHitMs = Number.NEGATIVE_INFINITY;

  /**
   * Record a named bonus award; returns the points granted. Unknown types
   * throw — a typo'd emitter must fail loudly, not silently score zero.
   */
  award(event: ScoreEvent): number {
    const points = SCORE_EVENTS[event.type];
    if (points === undefined) {
      throw new Error(`unknown score event: ${String((event as { type?: unknown }).type)}`);
    }
    this.score += points;
    this.addBucket(LABELS[event.type], points);
    this.pushEvent({ kind: 'named', label: LABELS[event.type], points });
    return points;
  }

  /**
   * Record one landed strike at sim-time nowMs; returns the points it
   * scores. Inside COMBO_WINDOW_MS of the previous hit the chain advances
   * (66→133→266→533→1066); past the window the chain restarts at 66.
   * Past the peak each extra chained hit is worth COMBO_DECAY_NUMERATOR /
   * (hits past peak + 1), rounded: 533, 355, 267, … — a hyperbolic decay
   * toward zero matching the brief's "533/355/…" pin. Counts toward the
   * Combo bucket either way.
   */
  registerComboHit(nowMs: number): number {
    const chained = nowMs - this.lastHitMs <= COMBO_WINDOW_MS && this.chainNextIdx > 0;
    let pts: number;
    if (!chained) {
      this.chainNextIdx = 1;
      pts = COMBO_CHAIN_POINTS[0];
    } else if (this.chainNextIdx < COMBO_CHAIN_POINTS.length) {
      pts = COMBO_CHAIN_POINTS[this.chainNextIdx++];
    } else {
      const pastPeak = this.chainNextIdx - COMBO_CHAIN_POINTS.length + 1;
      this.chainNextIdx++;
      pts = Math.max(1, Math.round(COMBO_DECAY_NUMERATOR / (pastPeak + 1)));
    }
    this.lastHitMs = nowMs;
    this.score += pts;
    this.addBucket(COMBO_LABEL, pts);
    // After the branch above chainNextIdx always equals the chain length.
    this.pushEvent({ kind: 'combo', label: COMBO_LABEL, points: pts, hits: this.chainNextIdx });
    return pts;
  }

  /**
   * Read the live combo chain at sim-time nowMs without mutating it [D4].
   * See ComboState for the inactive-state contract (stale hits, 0 remaining,
   * tier 0).
   */
  comboState(nowMs: number): ComboState {
    const hits = this.chainNextIdx;
    const remaining = COMBO_WINDOW_MS - (nowMs - this.lastHitMs);
    const active = hits > 0 && remaining >= 0;
    return {
      active,
      hits,
      windowRemainingMs: active ? Math.min(remaining, COMBO_WINDOW_MS) : 0,
      tier: active ? Math.min(hits, COMBO_CHAIN_POINTS.length) - 1 : 0,
    };
  }

  /**
   * Hand out the score events accumulated since the last drain and clear
   * the log [D4]. Each record is consumed exactly once; draining never
   * touches score or breakdown. Allocation-light: returns the internal
   * array and swaps in a fresh one (no copy). Callers on the sim step drain
   * every step, so the array stays tiny; SCORE_EVENT_LOG_CAP bounds growth
   * defensively if a consumer stalls.
   */
  drainEvents(): readonly ScoreEventRecord[] {
    const drained = this.events;
    this.events = [];
    return drained;
  }

  /** Total accumulated score across every award and combo hit. */
  total(): number {
    return this.score;
  }

  /** Per-label rows in first-award order, for the results screen. */
  breakdown(): ScoreBreakdownRow[] {
    return Array.from(this.buckets.values());
  }

  private pushEvent(record: ScoreEventRecord): void {
    if (this.events.length >= SCORE_EVENT_LOG_CAP) this.events.shift();
    this.events.push(record);
  }

  private addBucket(label: string, points: number): void {
    let b = this.buckets.get(label);
    if (b === undefined) {
      b = { label, points: 0, count: 0 };
      this.buckets.set(label, b);
    }
    b.points += points;
    b.count++;
  }
}

/**
 * Free-function form per the Task 9 interface: registerComboHit(ledger,
 * nowMs). The class method holds the implementation; this wrapper keeps
 * the brief's call shape available to callers that prefer it.
 */
export function registerComboHit(ledger: ScoreLedger, nowMs: number): number {
  return ledger.registerComboHit(nowMs);
}
