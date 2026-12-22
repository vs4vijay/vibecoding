import { describe, it, expect } from 'vitest';
import {
  DEFAULT_MENU_SELECTION,
  MenuModel,
  isMenuDifficulty,
  isMenuMode,
} from '../../src/ui/menuModel';

describe('menuModel — defaults [task 6.1: keep the pre-overhaul default]', () => {
  it('defaults to arena + normal', () => {
    expect(new MenuModel().getSelection()).toEqual({ mode: 'arena', difficulty: 'normal' });
  });

  it('DEFAULT_MENU_SELECTION documents that default', () => {
    expect(DEFAULT_MENU_SELECTION).toEqual({ mode: 'arena', difficulty: 'normal' });
  });

  it('getSelection returns a copy — mutating it cannot corrupt the model', () => {
    const m = new MenuModel();
    const s = m.getSelection();
    s.mode = 'tutorial';
    s.difficulty = 'hard';
    expect(m.getSelection()).toEqual({ mode: 'arena', difficulty: 'normal' });
  });
});

describe('menuModel — selection transitions', () => {
  it('selectMode returns true on change and false on same-value reselect', () => {
    const m = new MenuModel(); // arena
    expect(m.selectMode('tutorial')).toBe(true);
    expect(m.getMode()).toBe('tutorial');
    expect(m.selectMode('tutorial')).toBe(false);
    expect(m.selectMode('arena')).toBe(true);
    expect(m.getMode()).toBe('arena');
  });

  it('selectMode rejects unknown values without changing state', () => {
    const m = new MenuModel();
    for (const bad of ['sandbox', 'Arena', 'TUTORIAL', '', 42, true, null, undefined, {}]) {
      expect(m.selectMode(bad)).toBe(false);
    }
    expect(m.getMode()).toBe('arena');
  });

  it('selectDifficulty returns true on change and false on same-value reselect', () => {
    const m = new MenuModel(); // normal
    expect(m.selectDifficulty('hard')).toBe(true);
    expect(m.getDifficulty()).toBe('hard');
    expect(m.selectDifficulty('hard')).toBe(false);
    expect(m.selectDifficulty('easy')).toBe(true);
    expect(m.getDifficulty()).toBe('easy');
  });

  it('selectDifficulty rejects unknown values without changing state', () => {
    const m = new MenuModel();
    for (const bad of ['impossible', 'Hard', 'EASY', '', 0, false, null, undefined, []]) {
      expect(m.selectDifficulty(bad)).toBe(false);
    }
    expect(m.getDifficulty()).toBe('normal');
  });

  it('mode and difficulty select independently (spec: selection then start)', () => {
    const m = new MenuModel();
    m.selectMode('arena');
    m.selectDifficulty('hard');
    expect(m.getSelection()).toEqual({ mode: 'arena', difficulty: 'hard' });
    // Switching mode keeps the difficulty picked so far.
    m.selectMode('tutorial');
    expect(m.getSelection()).toEqual({ mode: 'tutorial', difficulty: 'hard' });
  });
});

describe('menuModel — restore from prefs [menu-flow: selection persistence]', () => {
  it('constructor seeds valid restored values', () => {
    const m = new MenuModel({ mode: 'tutorial', difficulty: 'hard' });
    expect(m.getSelection()).toEqual({ mode: 'tutorial', difficulty: 'hard' });
  });

  it('constructor falls back per-field on invalid values', () => {
    expect(new MenuModel({ mode: 'sandbox', difficulty: 'impossible' }).getSelection()).toEqual(
      DEFAULT_MENU_SELECTION,
    );
    expect(new MenuModel({ mode: 'tutorial' }).getSelection()).toEqual({
      mode: 'tutorial',
      difficulty: 'normal',
    });
    expect(new MenuModel({ difficulty: 'easy' }).getSelection()).toEqual({
      mode: 'arena',
      difficulty: 'easy',
    });
    expect(new MenuModel({}).getSelection()).toEqual(DEFAULT_MENU_SELECTION);
    expect(new MenuModel(undefined).getSelection()).toEqual(DEFAULT_MENU_SELECTION);
  });

  it('seeding tolerates the UiPrefs null fields (no stored session yet)', () => {
    const prefs = { muted: true, lastMode: null, lastDifficulty: null };
    const m = new MenuModel({ mode: prefs.lastMode, difficulty: prefs.lastDifficulty });
    expect(m.getSelection()).toEqual(DEFAULT_MENU_SELECTION);
  });

  it('restoreFrom applies only valid fields and reports whether anything changed', () => {
    const m = new MenuModel();
    expect(m.restoreFrom('tutorial', 'hard')).toBe(true);
    expect(m.getSelection()).toEqual({ mode: 'tutorial', difficulty: 'hard' });
    expect(m.restoreFrom(null, null)).toBe(false);
    expect(m.restoreFrom('arena', null)).toBe(true);
    expect(m.getSelection()).toEqual({ mode: 'arena', difficulty: 'hard' });
    expect(m.restoreFrom(null, 'hard')).toBe(false); // already hard
    expect(m.restoreFrom(null, 'easy')).toBe(true);
    expect(m.getSelection()).toEqual({ mode: 'arena', difficulty: 'easy' });
  });

  it('restoreFrom silently ignores invalid values', () => {
    const m = new MenuModel({ mode: 'arena', difficulty: 'normal' });
    expect(m.restoreFrom('sandbox', 'impossible')).toBe(false);
    expect(m.getSelection()).toEqual({ mode: 'arena', difficulty: 'normal' });
  });
});

describe('menuModel — guard predicates', () => {
  it('isMenuMode / isMenuDifficulty accept exactly the valid strings', () => {
    expect(isMenuMode('tutorial')).toBe(true);
    expect(isMenuMode('arena')).toBe(true);
    expect(isMenuMode('sand')).toBe(false);
    expect(isMenuDifficulty('easy')).toBe(true);
    expect(isMenuDifficulty('normal')).toBe(true);
    expect(isMenuDifficulty('hard')).toBe(true);
    expect(isMenuDifficulty('nightmare')).toBe(false);
  });
});
