/**
 * Main menu overlay — explicit-start flow [ui-ux-overhaul D6; menu-flow
 * spec]. Title, mode chips, difficulty chips with stored bests, controls
 * reference panel, mute toggle, and a START control that is the ONLY way to
 * launch. Clicking a chip only changes the selection (the breaking change
 * from the old auto-start menu); the pure selection state lives in
 * MenuModel (menuModel.ts) — this class is presentation: it renders the
 * selection handed to show() and forwards click intents to game.ts via
 * callbacks, never launching anything itself.
 *
 * START is auto-focused on show so Enter launches. The menu only ever shows
 * pre-pointer-lock, so claiming focus here can never steal it from combat.
 *
 * Pure DOM — no three/Rapier. No sim imports.
 */

import type { Difficulty } from '../types';
import { injectUIStyles, el, cascade } from './dom';
import { renderControlsReference } from './controlsReference';
import type { MenuMode, MenuSelection } from './menuModel';

/** Kept for callers that speak in "a launchable choice" terms [D6]. */
export type MenuChoice = MenuSelection;

/** Bests per difficulty as read from persistence (missing = not set). */
export type MenuBests = Partial<Record<Difficulty, number>>;

/** Menu intents game.ts subscribes to — the overlay never acts alone. */
export interface MenuCallbacks {
  onSelectMode: (mode: MenuMode) => void;
  onSelectDifficulty: (difficulty: Difficulty) => void;
  /** START activated — game.ts launches from its MenuModel. */
  onStart: () => void;
  /** Mute toggle flipped — argument is the NEW muted state. */
  onToggleMute: (muted: boolean) => void;
}

/** Everything the menu needs re-rendered on each show. */
export interface MenuShowConfig {
  selection: MenuSelection;
  bests: MenuBests | null;
  muted: boolean;
}

const MODE_ITEMS: ReadonlyArray<{ id: MenuMode; label: string }> = [
  { id: 'tutorial', label: 'Tutorial' },
  { id: 'arena', label: 'Arena' },
];

const DIFFICULTY_ITEMS: ReadonlyArray<{ id: Difficulty; label: string }> = [
  { id: 'easy', label: 'Easy' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' },
];

/** Placeholder for a difficulty with no stored best yet. */
const BEST_UNSET_TEXT = 'BEST —';

export class MenuOverlay {
  private readonly root: HTMLDivElement;
  private readonly modeButtons = new Map<MenuMode, HTMLButtonElement>();
  private readonly diffButtons = new Map<Difficulty, HTMLButtonElement>();
  private readonly bestLabels = new Map<Difficulty, HTMLElement>();
  private readonly muteButton: HTMLButtonElement;
  private readonly startButton: HTMLButtonElement;
  /** Local mirror of the model state — refreshed from show() and clicks. */
  private selection: MenuSelection = { mode: 'arena', difficulty: 'normal' };
  private muted = false;
  private callbacks: MenuCallbacks | null = null;

  constructor(parent: HTMLElement) {
    injectUIStyles();
    // Frosted scrim [aaa-ui-polish D2] — menu and pause are the only frost
    // surfaces (scene idle/paused; never mid-combat). @supports falls back
    // to the deep scrim in browsers without backdrop-filter.
    this.root = el('div', 'lg-overlay lg-backdrop lg-backdrop--frost');
    this.root.dataset.ui = 'menu';

    // Entrance cascade [aaa-ui-polish D3] — indexes are set ONCE here at
    // construction: title reveals via its own D8 treatment (slot 0), then
    // sections → actions → controls reference. The overlay hides via
    // .hidden (display:none), so the sequence replays on every show().
    this.root.appendChild(el('div', 'lg-title', 'LUGARU'));

    // Mode chips — selection only, never launches [menu-flow spec].
    const modeSection = cascade(el('div', 'lg-menu-section'), 1);
    modeSection.setAttribute('role', 'group');
    modeSection.setAttribute('aria-label', 'Mode');
    modeSection.appendChild(el('div', 'lg-menu-label', 'Mode'));
    const modeRow = el('div', 'lg-menu-row');
    for (const item of MODE_ITEMS) {
      const btn = el('button', 'lg-chip', item.label);
      btn.type = 'button';
      btn.dataset.ui = `menu-mode-${item.id}`;
      btn.addEventListener('click', () => this.selectMode(item.id));
      this.modeButtons.set(item.id, btn);
      modeRow.appendChild(btn);
    }
    modeSection.appendChild(modeRow);
    this.root.appendChild(modeSection);

    // Difficulty chips, each with its stored best underneath.
    const diffSection = cascade(el('div', 'lg-menu-section'), 2);
    diffSection.setAttribute('role', 'group');
    diffSection.setAttribute('aria-label', 'Difficulty');
    diffSection.appendChild(el('div', 'lg-menu-label', 'Difficulty'));
    const diffRow = el('div', 'lg-menu-row');
    for (const item of DIFFICULTY_ITEMS) {
      const best = el('span', 'lg-chip-best lg-chip-best--unset', BEST_UNSET_TEXT);
      best.dataset.ui = `menu-best-${item.id}`;
      const btn = el(
        'button',
        'lg-chip lg-chip--stacked',
        el('span', 'lg-chip-label', item.label),
        best,
      );
      btn.type = 'button';
      btn.dataset.ui = `menu-diff-${item.id}`;
      btn.addEventListener('click', () => this.selectDifficulty(item.id));
      this.diffButtons.set(item.id, btn);
      this.bestLabels.set(item.id, best);
      diffRow.appendChild(btn);
    }
    diffSection.appendChild(diffRow);
    this.root.appendChild(diffSection);

    // Actions: START (the only launch control, auto-focused on show) + mute.
    const actions = cascade(el('div', 'lg-menu-actions'), 3);
    this.startButton = el('button', 'lg-btn lg-menu-start', 'Start');
    this.startButton.type = 'button';
    this.startButton.dataset.ui = 'menu-start';
    this.startButton.addEventListener('click', () => this.callbacks?.onStart());
    actions.appendChild(this.startButton);
    this.muteButton = el('button', 'lg-chip', '');
    this.muteButton.type = 'button';
    this.muteButton.dataset.ui = 'menu-mute';
    this.muteButton.addEventListener('click', () => {
      // Mirror locally (like the chips), then forward the NEW state —
      // game.ts persists it; the SFX batch will consume it later.
      this.muted = !this.muted;
      this.refreshMute();
      this.callbacks?.onToggleMute(this.muted);
    });
    actions.appendChild(this.muteButton);
    this.root.appendChild(actions);

    // Controls reference [menu-flow spec] — every gameplay binding with its
    // key, visible before the first run without opening any other screen.
    // Shared helper (controlsReference.ts) so menu + pause render identical
    // content from one source. The cascade index belongs to THIS surface
    // (the shared builder stays index-free), so it is applied by the caller.
    this.root.appendChild(cascade(renderControlsReference('menu-controls'), 4));

    parent.appendChild(this.root);
  }

  /**
   * Show the menu, refreshed with the current selection, bests and mute
   * state. Bests are re-read by the caller (game.ts) on every show — a run
   * may have updated them.
   */
  show(config: MenuShowConfig, callbacks: MenuCallbacks): void {
    this.callbacks = callbacks;
    this.selection = { mode: config.selection.mode, difficulty: config.selection.difficulty };
    this.muted = config.muted;
    this.refreshSelection();
    this.refreshBests(config.bests);
    this.refreshMute();
    this.root.classList.remove('hidden');
    // Enter starts. Safe pre-pointer-lock (see header note).
    this.startButton.focus({ preventScroll: true });
  }

  hide(): void {
    this.callbacks = null;
    this.root.classList.add('hidden');
  }

  private selectMode(mode: MenuMode): void {
    if (mode === this.selection.mode) return;
    this.selection.mode = mode;
    this.refreshSelection();
    this.callbacks?.onSelectMode(mode);
  }

  private selectDifficulty(difficulty: Difficulty): void {
    if (difficulty === this.selection.difficulty) return;
    this.selection.difficulty = difficulty;
    this.refreshSelection();
    this.callbacks?.onSelectDifficulty(difficulty);
  }

  /** aria-pressed + selected class on every mode/difficulty chip. */
  private refreshSelection(): void {
    for (const [id, btn] of this.modeButtons) {
      const selected = id === this.selection.mode;
      btn.setAttribute('aria-pressed', String(selected));
      btn.classList.toggle('lg-chip--selected', selected);
    }
    for (const [id, btn] of this.diffButtons) {
      const selected = id === this.selection.difficulty;
      btn.setAttribute('aria-pressed', String(selected));
      btn.classList.toggle('lg-chip--selected', selected);
    }
  }

  /** "BEST 1200" per difficulty, placeholder when none is stored. */
  private refreshBests(bests: MenuBests | null): void {
    for (const [id, label] of this.bestLabels) {
      const best = bests?.[id];
      if (best === undefined) {
        label.textContent = BEST_UNSET_TEXT;
        label.classList.add('lg-chip-best--unset');
      } else {
        label.textContent = `BEST ${best}`;
        label.classList.remove('lg-chip-best--unset');
      }
    }
  }

  /** Mute chip: pressed = muted; label states the CURRENT sound state. */
  private refreshMute(): void {
    this.muteButton.textContent = this.muted ? 'Sound: Off' : 'Sound: On';
    this.muteButton.setAttribute('aria-pressed', String(this.muted));
    this.muteButton.setAttribute('aria-label', 'Toggle sound');
  }
}
