/**
 * localStorage-backed best-score persistence [spec §9].
 *
 * Guarded try/catch on every read/write: when localStorage is absent or
 * throws (private browsing, quota exceeded), the game continues; scores
 * simply don't persist. Pure UI-layer module — no three/Rapier, no sim.
 */

import type { Difficulty } from '../types';

const LS_KEY = 'lugaru-best-scores';
type BestScores = Record<Difficulty, number>;

/**
 * Load the per-difficulty best scores from localStorage.
 * Returns null when the key is absent, the JSON is invalid, or
 * localStorage itself is unavailable.
 */
export function loadBests(): BestScores | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return parsed as BestScores;
  } catch {
    return null;
  }
}

/**
 * Persist a score for the given difficulty.
 * Only overwrites when the new score exceeds the existing best.
 * Returns true on success or when no write was needed, false on error.
 */
export function saveBest(difficulty: Difficulty, score: number): boolean {
  try {
    const existing: BestScores = loadBests() ?? ({} as BestScores);
    const prev = existing[difficulty];
    if (prev !== undefined && prev >= score) return true; // no improvement
    existing[difficulty] = score;
    localStorage.setItem(LS_KEY, JSON.stringify(existing));
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// UI prefs [ui-ux-overhaul D6] — a separate `lugaru-ui-prefs` key so the
// bests key above stays byte-for-byte behaviorally identical. Same guarded
// try/catch contract: absent/broken storage silently falls back to defaults
// (load) or a no-op false (save).
// ---------------------------------------------------------------------------

const PREFS_KEY = 'lugaru-ui-prefs';

/** Mode a user can pick in the menu — matches MenuChoice['mode'] in menu.ts. */
export type UiMode = 'tutorial' | 'arena';

/** Last menu selection + mute flag, persisted across sessions. */
export interface UiPrefs {
  muted: boolean;
  lastMode: UiMode | null;
  lastDifficulty: Difficulty | null;
}

export const DEFAULT_UI_PREFS: UiPrefs = {
  muted: false,
  lastMode: null,
  lastDifficulty: null,
};

function isUiMode(v: unknown): v is UiMode {
  return v === 'tutorial' || v === 'arena';
}

function isDifficulty(v: unknown): v is Difficulty {
  return v === 'easy' || v === 'normal' || v === 'hard';
}

/**
 * Load the UI prefs. Absent key or storage trouble → defaults. Invalid
 * field values fall back per-field, so one corrupt field never discards
 * the others. Returns a fresh object — callers may mutate freely.
 */
export function loadUiPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw === null) return { ...DEFAULT_UI_PREFS };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { ...DEFAULT_UI_PREFS };
    }
    const o = parsed as Record<string, unknown>;
    return {
      muted: typeof o.muted === 'boolean' ? o.muted : DEFAULT_UI_PREFS.muted,
      lastMode: isUiMode(o.lastMode) ? o.lastMode : null,
      lastDifficulty: isDifficulty(o.lastDifficulty) ? o.lastDifficulty : null,
    };
  } catch {
    return { ...DEFAULT_UI_PREFS };
  }
}

/**
 * Persist the UI prefs. Returns true on success, false when localStorage
 * is unavailable or throws (same silent-fallback contract as saveBest).
 */
export function saveUiPrefs(prefs: UiPrefs): boolean {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}