/**
 * Pause overlay [ui-ux-overhaul D9; menu-flow spec: Pause behavior] —
 * Resume | Restart | Menu on the shared theme components (.lg-btn/.lg-chip/
 * .lg-panel), the SAME controls reference panel as the menu (shared via
 * controlsReference.ts), and a mute chip that mirrors the persisted prefs
 * state (game.ts writes through setUiMuted, the same helper the menu uses).
 *
 * Opened by Esc, window blur, or pointer-lock loss (game.ts wiring). Resume
 * is focused by default so Enter resumes; Esc resumes via game.ts's global
 * key handler; the RESTART/MENU buttons keep game.ts's existing semantics
 * (fresh arena run / back to the menu).
 *
 * Focus moves only when the pointer is unlocked [D9]: pause opens out of
 * pointer-locked combat, and focus must never be claimed while the lock is
 * still held. Because Esc/blur only INITIATE the unlock (pointerlockchange
 * settles a tick later), game.ts re-asserts focus via focusResume() from its
 * pointerlockchange handler — this method is idempotent and no-ops while
 * hidden or locked.
 *
 * Pure DOM — no three/Rapier, no sim imports.
 */

import { injectUIStyles, el, cascade } from './dom';
import { renderControlsReference } from './controlsReference';

/** Pause intents game.ts subscribes to — the overlay never acts alone. */
export interface PauseCallbacks {
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  /** Mute toggle flipped — argument is the NEW muted state. */
  onToggleMute: (muted: boolean) => void;
}

/** Everything the pause needs re-rendered on each show. */
export interface PauseShowConfig {
  muted: boolean;
}

export class PauseOverlay {
  private readonly root: HTMLDivElement;
  private readonly resumeButton: HTMLButtonElement;
  private readonly restartButton: HTMLButtonElement;
  private readonly menuButton: HTMLButtonElement;
  private readonly muteButton: HTMLButtonElement;
  /** Local mirror of the prefs state — refreshed from show() and clicks. */
  private muted = false;
  private callbacks: PauseCallbacks | null = null;

  constructor(parent: HTMLElement) {
    injectUIStyles();
    // Frosted scrim [aaa-ui-polish D2] — menu and pause are the only frost
    // surfaces (scene idle/paused; never mid-combat). The frozen frame
    // stays visible but frosted behind the scrim [menu-flow spec].
    this.root = el('div', 'lg-overlay lg-backdrop lg-backdrop--frost hidden');
    this.root.dataset.ui = 'pause';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Paused');

    // Entrance cascade [aaa-ui-polish D3] — indexes set ONCE at
    // construction: title → actions → controls reference. The overlay
    // hides via .hidden (display:none), so the sequence replays on every
    // show() (Esc, blur, pointer-lock loss).
    this.root.appendChild(cascade(el('div', 'lg-pause-title', 'Paused'), 0));

    // Actions row: Resume (default), Restart, Menu, mute chip.
    const actions = cascade(el('div', 'lg-pause-actions'), 1);
    this.resumeButton = el('button', 'lg-btn', 'Resume');
    this.resumeButton.type = 'button';
    this.resumeButton.dataset.ui = 'pause-resume';
    this.resumeButton.addEventListener('click', () => this.callbacks?.onResume());
    this.restartButton = el('button', 'lg-btn', 'Restart');
    this.restartButton.type = 'button';
    this.restartButton.dataset.ui = 'pause-restart';
    this.restartButton.addEventListener('click', () => this.callbacks?.onRestart());
    this.menuButton = el('button', 'lg-btn', 'Menu');
    this.menuButton.type = 'button';
    this.menuButton.dataset.ui = 'pause-menu';
    this.menuButton.addEventListener('click', () => this.callbacks?.onMenu());
    this.muteButton = el('button', 'lg-chip', '');
    this.muteButton.type = 'button';
    this.muteButton.dataset.ui = 'pause-mute';
    this.muteButton.addEventListener('click', () => {
      // Mirror locally (like the menu chip), then forward the NEW state —
      // game.ts persists it through the same setUiMuted helper the menu uses.
      this.muted = !this.muted;
      this.refreshMute();
      this.callbacks?.onToggleMute(this.muted);
    });
    actions.appendChild(this.resumeButton);
    actions.appendChild(this.restartButton);
    actions.appendChild(this.menuButton);
    actions.appendChild(this.muteButton);
    this.root.appendChild(actions);

    // Controls reference — shared with the menu so both surfaces list the
    // bindings identically [menu-flow spec: Controls reference]. The
    // cascade index belongs to THIS surface (the shared builder stays
    // index-free), so it is applied by the caller.
    this.root.appendChild(cascade(renderControlsReference('pause-controls'), 2));

    parent.appendChild(this.root);
  }

  /** Show the overlay, refreshed with the current mute state. */
  show(config: PauseShowConfig, callbacks: PauseCallbacks): void {
    this.callbacks = callbacks;
    this.muted = config.muted;
    this.refreshMute();
    this.root.classList.remove('hidden');
    // Resume focused by default [D9] — now, if the pointer is already
    // unlocked (pointer-lock-loss path); game.ts re-asserts via focusResume()
    // when the Esc/blur unlock settles.
    this.focusResume();
  }

  hide(): void {
    this.callbacks = null;
    this.root.classList.add('hidden');
  }

  /**
   * (Re-)claim Resume focus — idempotent; no-ops while hidden or while the
   * pointer is still locked [D9: focus only moves when unlocked].
   */
  focusResume(): void {
    if (this.root.classList.contains('hidden')) return;
    if (document.pointerLockElement !== null) return;
    this.resumeButton.focus({ preventScroll: true });
  }

  /** Mute chip: pressed = muted; label states the CURRENT sound state. */
  private refreshMute(): void {
    this.muteButton.textContent = this.muted ? 'Sound: Off' : 'Sound: On';
    this.muteButton.setAttribute('aria-pressed', String(this.muted));
    this.muteButton.setAttribute('aria-label', 'Toggle sound');
  }
}
