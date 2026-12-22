/**
 * Death overlay [ui-ux-overhaul D9; endgame-screens spec] — the cinematic
 * "YOU DIED" screen: big blood display title (slow tracking fade-in;
 * opacity-only under reduced motion), the wave/attempt context line
 * ("Wave 2 — Attempt 3"), and Retry (default-focused so Enter restarts the
 * wave) + Menu buttons. The R and Esc keys keep working through game.ts's
 * global key handler — this overlay only forwards button intents, with the
 * same semantics (Retry = restart the current wave, Menu = back to menu).
 *
 * game.ts owns the attempt counter (`waveAttempts`): reset when a new run
 * or wave starts, incremented on each death BEFORE show() — the count
 * includes the death being reported (third death on wave 2 → "Attempt 3").
 *
 * Pure DOM — no three/Rapier, no sim imports.
 */

import { injectUIStyles, el, cascade } from './dom';

/** Death intents game.ts subscribes to — same semantics as the R/Esc keys. */
export interface DeathCallbacks {
  onRetry: () => void;
  onMenu: () => void;
}

/** Context for one death; `waveNumber` null (tutorial) → attempt only. */
export interface DeathShowConfig {
  /** 1-based wave number; null outside the arena. */
  waveNumber: number | null;
  /** Attempts on this wave INCLUDING the death being reported (>= 1). */
  attempt: number;
}

export class DeathOverlay {
  private readonly root: HTMLDivElement;
  private readonly waveEl: HTMLDivElement;
  private readonly retryButton: HTMLButtonElement;
  private readonly menuButton: HTMLButtonElement;
  private callbacks: DeathCallbacks | null = null;

  constructor(parent: HTMLElement) {
    injectUIStyles();
    this.root = el('div', 'lg-overlay lg-death-screen hidden');
    this.root.dataset.ui = 'death';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'You died');

    // Entrance cascade [aaa-ui-polish D3] — indexes set ONCE at
    // construction: the title reveals via its own cinematic lg-death-in
    // (slot 0, no .lg-anim — that would override the keyframe), then wave
    // line → actions. The overlay hides via .hidden (display:none), so the
    // sequence replays on every show().
    this.root.appendChild(el('div', 'lg-death-title', 'You died'));

    this.waveEl = cascade(el('div', 'lg-death-wave', ''), 1);
    this.waveEl.dataset.ui = 'death-wave';
    this.root.appendChild(this.waveEl);

    // Actions: Retry focused by default (Enter retries the wave) [D9].
    const actions = cascade(el('div', 'lg-death-actions'), 2);
    this.retryButton = el('button', 'lg-btn', 'Retry');
    this.retryButton.type = 'button';
    this.retryButton.dataset.ui = 'death-retry';
    this.retryButton.addEventListener('click', () => this.callbacks?.onRetry());
    this.menuButton = el('button', 'lg-btn', 'Menu');
    this.menuButton.type = 'button';
    this.menuButton.dataset.ui = 'death-menu';
    this.menuButton.addEventListener('click', () => this.callbacks?.onMenu());
    actions.appendChild(this.retryButton);
    actions.appendChild(this.menuButton);
    this.root.appendChild(actions);

    parent.appendChild(this.root);
  }

  show(config: DeathShowConfig, callbacks: DeathCallbacks): void {
    this.callbacks = callbacks;
    this.waveEl.textContent = config.waveNumber === null
      ? `Attempt ${config.attempt}`
      : `Wave ${config.waveNumber} — Attempt ${config.attempt}`;
    this.root.classList.remove('hidden');
    this.focusRetry();
  }

  hide(): void {
    this.callbacks = null;
    this.root.classList.add('hidden');
  }

  /**
   * (Re-)claim Retry focus — idempotent; no-ops while hidden or while the
   * pointer is still locked [D9: focus only moves when unlocked]. game.ts
   * exits the lock when the overlay appears and re-asserts from its
   * pointerlockchange handler.
   */
  focusRetry(): void {
    if (this.root.classList.contains('hidden')) return;
    if (document.pointerLockElement !== null) return;
    this.retryButton.focus({ preventScroll: true });
  }
}
