// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  loadBests,
  saveBest,
  loadUiPrefs,
  saveUiPrefs,
  DEFAULT_UI_PREFS,
} from '../../src/ui/persistence';

const LS_KEY = 'lugaru-best-scores';
const PREFS_KEY = 'lugaru-ui-prefs';

describe('persistence — localStorage best scores', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('empty storage → loadBests returns null', () => {
    expect(loadBests()).toBeNull();
  });

  it('roundtrips: save then load', () => {
    expect(saveBest('normal', 533)).toBe(true);
    expect(loadBests()).toEqual({ normal: 533 });
  });

  it('multiple difficulties accumulated', () => {
    saveBest('easy', 120);
    saveBest('normal', 440);
    saveBest('hard', 770);
    expect(loadBests()).toEqual({ easy: 120, normal: 440, hard: 770 });
  });

  it('only overwrites when new score is higher', () => {
    saveBest('normal', 400);
    saveBest('normal', 600);
    expect(loadBests()).toEqual({ normal: 600 });
    saveBest('normal', 300); // lower — should not overwrite
    expect(loadBests()).toEqual({ normal: 600 });
  });

  it('corrupt JSON in localStorage → loadBests returns null', () => {
    localStorage.setItem(LS_KEY, '{corrupt!!!');
    expect(loadBests()).toBeNull();
  });

  it('saveBest returns false when setItem throws', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    expect(saveBest('hard', 999)).toBe(false);
    spy.mockRestore();
  });
});

describe('persistence — localStorage unavailable', () => {
  let savedDescriptor: PropertyDescriptor | undefined;
  let savedLocalStorage: Storage | undefined;
  beforeEach(() => {
    savedLocalStorage = globalThis.localStorage;
    // Store the original property descriptor
    savedDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    // Remove localStorage so try/catch in persistence.ts hits the catch path
    Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true, writable: true });
  });
  afterEach(() => {
    if (savedDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', savedDescriptor);
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: savedLocalStorage,
        configurable: true,
        writable: true,
      });
    }
  });

  it('loadBests returns null, saveBest returns false when localStorage is undefined', () => {
    expect(loadBests()).toBeNull();
    expect(saveBest('normal', 533)).toBe(false);
  });
});

describe('persistence — ui prefs (lugaru-ui-prefs)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defaults when nothing is stored', () => {
    expect(loadUiPrefs()).toEqual({ muted: false, lastMode: null, lastDifficulty: null });
    expect(loadUiPrefs()).toEqual(DEFAULT_UI_PREFS);
  });

  it('roundtrips save/load and returns a fresh object each load', () => {
    const prefs = { muted: true, lastMode: 'tutorial' as const, lastDifficulty: 'hard' as const };
    expect(saveUiPrefs(prefs)).toBe(true);
    expect(loadUiPrefs()).toEqual(prefs);
    expect(loadUiPrefs()).not.toBe(loadUiPrefs()); // no shared mutable object
  });

  it('corrupt JSON → defaults', () => {
    localStorage.setItem(PREFS_KEY, '{corrupt!!!');
    expect(loadUiPrefs()).toEqual(DEFAULT_UI_PREFS);
  });

  it('invalid field values fall back per-field', () => {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({ muted: 'yes', lastMode: 'sandbox', lastDifficulty: 'impossible' }),
    );
    expect(loadUiPrefs()).toEqual({ muted: false, lastMode: null, lastDifficulty: null });
  });

  it('valid fields survive alongside an invalid one (per-field fallback)', () => {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({ muted: true, lastMode: 'arena', lastDifficulty: 'impossible' }),
    );
    expect(loadUiPrefs()).toEqual({ muted: true, lastMode: 'arena', lastDifficulty: null });
  });

  it('saveUiPrefs returns false when setItem throws', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    expect(saveUiPrefs({ muted: true, lastMode: null, lastDifficulty: null })).toBe(false);
    spy.mockRestore();
  });

  it('never touches the bests key', () => {
    saveBest('normal', 321);
    saveUiPrefs({ muted: true, lastMode: 'arena', lastDifficulty: 'easy' });
    expect(loadBests()).toEqual({ normal: 321 });
    expect(localStorage.getItem(LS_KEY)).toBe(JSON.stringify({ normal: 321 }));
  });
});

describe('persistence — ui prefs, localStorage unavailable', () => {
  let savedDescriptor: PropertyDescriptor | undefined;
  let savedLocalStorage: Storage | undefined;
  beforeEach(() => {
    savedLocalStorage = globalThis.localStorage;
    savedDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true, writable: true });
  });
  afterEach(() => {
    if (savedDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', savedDescriptor);
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: savedLocalStorage,
        configurable: true,
        writable: true,
      });
    }
  });

  it('loadUiPrefs returns defaults, saveUiPrefs returns false when localStorage is undefined', () => {
    expect(loadUiPrefs()).toEqual(DEFAULT_UI_PREFS);
    expect(saveUiPrefs({ muted: true, lastMode: 'tutorial', lastDifficulty: 'easy' })).toBe(false);
  });
});
