/**
 * Grade computation [ui-ux-overhaul D8] — pure helper mapping a run's final
 * score to its letter grade against the per-difficulty thresholds in
 * data/hud.ts (GRADE_THRESHOLDS; D = below the C cutoff).
 *
 * Pure logic: data imports only — no DOM, no three/Rapier, no clock. Safe
 * to import from anywhere in the tree and node-testable.
 */

import { GRADE_THRESHOLDS } from '../data/hud';
import type { Difficulty } from '../types';

/** Letter grade; S is the top band, D the bottom band (below the C cutoff). */
export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';

/**
 * Grade a run total against the difficulty's thresholds. Cutoffs are
 * inclusive from the top: a total exactly at a threshold earns that letter;
 * one point below drops to the next lower band.
 */
export function gradeFor(total: number, difficulty: Difficulty): Grade {
  const t = GRADE_THRESHOLDS[difficulty];
  if (total >= t.S) return 'S';
  if (total >= t.A) return 'A';
  if (total >= t.B) return 'B';
  if (total >= t.C) return 'C';
  return 'D';
}
