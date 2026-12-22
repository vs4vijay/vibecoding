/**
 * Menu selection state machine [ui-ux-overhaul D6] — PURE module.
 *
 * Owns the menu's mode + difficulty selection only: transitions, defensive
 * validation of restored values, and defaults. No DOM, no three/Rapier, no
 * storage, no side effects — persistence lives in persistence.ts and the
 * wiring in game.ts, so vitest can exercise the selection flow in a bare
 * node environment.
 *
 * The START gate itself lives in the overlay/game wiring: calling
 * selectMode/selectDifficulty never launches anything — that is the
 * menu-flow spec's breaking change from the old auto-start menu.
 */

import type { Difficulty } from '../types';

/** Mode a player can pick in the menu — matches UiMode in persistence.ts. */
export type MenuMode = 'tutorial' | 'arena';

/** One full menu selection — mode + difficulty. */
export interface MenuSelection {
  mode: MenuMode;
  difficulty: Difficulty;
}

/**
 * Defaults when nothing has been selected or restored — the pre-overhaul
 * menu's default choice, kept deliberately (task 6.1).
 */
export const DEFAULT_MENU_SELECTION: Readonly<MenuSelection> = {
  mode: 'arena',
  difficulty: 'normal',
};

/** Defensive guard for restored/unknown mode values (case-sensitive). */
export function isMenuMode(v: unknown): v is MenuMode {
  return v === 'tutorial' || v === 'arena';
}

/** Defensive guard for restored/unknown difficulty values (case-sensitive). */
export function isMenuDifficulty(v: unknown): v is Difficulty {
  return v === 'easy' || v === 'normal' || v === 'hard';
}

export class MenuModel {
  private mode: MenuMode;
  private difficulty: Difficulty;

  /**
   * Seed from last-session picks (UiPrefs fields, passed through game.ts).
   * Any absent/invalid field — storage is validated upstream but this stays
   * defensive — falls back to the default for that field only.
   */
  constructor(restored?: { mode?: unknown; difficulty?: unknown }) {
    this.mode = isMenuMode(restored?.mode)
      ? restored.mode
      : DEFAULT_MENU_SELECTION.mode;
    this.difficulty = isMenuDifficulty(restored?.difficulty)
      ? restored.difficulty
      : DEFAULT_MENU_SELECTION.difficulty;
  }

  getMode(): MenuMode {
    return this.mode;
  }

  getDifficulty(): Difficulty {
    return this.difficulty;
  }

  /** Fresh copy — callers may mutate the result without corrupting the model. */
  getSelection(): MenuSelection {
    return { mode: this.mode, difficulty: this.difficulty };
  }

  /**
   * Select a mode. Unknown values are rejected (state untouched). Returns
   * whether the selection changed, so the caller can skip redundant
   * persistence/DOM writes.
   */
  selectMode(mode: unknown): boolean {
    if (!isMenuMode(mode) || mode === this.mode) return false;
    this.mode = mode;
    return true;
  }

  /**
   * Select a difficulty. Same contract as selectMode: reject unknown values,
   * report whether anything changed.
   */
  selectDifficulty(difficulty: unknown): boolean {
    if (!isMenuDifficulty(difficulty) || difficulty === this.difficulty) {
      return false;
    }
    this.difficulty = difficulty;
    return true;
  }

  /**
   * Restore last-session picks (UiPrefs' lastMode/lastDifficulty; null or
   * invalid = leave that field as-is). Same defensive validation as the
   * constructor. Returns whether anything changed.
   */
  restoreFrom(lastMode: unknown, lastDifficulty: unknown): boolean {
    let changed = false;
    if (isMenuMode(lastMode) && lastMode !== this.mode) {
      this.mode = lastMode;
      changed = true;
    }
    if (isMenuDifficulty(lastDifficulty) && lastDifficulty !== this.difficulty) {
      this.difficulty = lastDifficulty;
      changed = true;
    }
    return changed;
  }
}
