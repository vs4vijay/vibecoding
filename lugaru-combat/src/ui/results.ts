/**
 * Results overlay [ui-ux-overhaul D9; endgame-screens spec] — the run-end
 * scoreboard: letter grade (gradeFor against the data/hud.ts thresholds),
 * count-up score tally (ANY input skips it; reduced motion renders the
 * final value immediately), NEW BEST celebration or best-delta line,
 * per-label breakdown (label / hits / points), run time, and Retry
 * (default-focused so Enter restarts the same difficulty) + Menu buttons.
 *
 * NEW BEST contract: show() receives `previousBest` — the stored best for
 * the difficulty BEFORE this run was saved (null = nothing stored). The
 * game layer reads it before saveBest() so persistence behavior (key,
 * format, only-overwrite-on-improve) is untouched.
 *
 * Presentation only: DOM + rAF on the render path; the tally and skip
 * listeners are owned by show()/hide(). Pure DOM — no three/Rapier.
 */

import type { Difficulty } from '../types';
import type { ScoreBreakdownRow } from '../combat/scoring';
import { RESULTS_TALLY_DURATION_MS } from '../data/hud';
import { gradeFor, type Grade } from './grades';
import { injectUIStyles, el, cascade } from './dom';

/** Formatted result the game layer passes in. */
export interface ResultsData {
  total: number;
  breakdown: readonly ScoreBreakdownRow[];
  elapsedMs: number;
  /** Best for this difficulty as stored BEFORE this run was saved; null = first run. */
  previousBest: number | null;
  difficulty: Difficulty;
}

/** Results intents game.ts subscribes to — the overlay never acts alone. */
export interface ResultsCallbacks {
  onRetry: () => void;
  onMenu: () => void;
  /** Fired once per show (sting hook — the SFX batch wires it) [D7]. */
  onShown?: () => void;
  /** Fired once per show when the run beat the stored best (sting hook) [D7]. */
  onNewBest?: () => void;
}

/** Accent class per grade letter — S/A rust, B/C bone, D dim. */
const GRADE_CLASS: Record<Grade, string> = {
  S: 'lg-results-grade--s',
  A: 'lg-results-grade--a',
  B: 'lg-results-grade--b',
  C: 'lg-results-grade--c',
  D: 'lg-results-grade--d',
};

function formatTime(ms: number): string {
  const mm = Math.floor(ms / 60000);
  const ss = Math.floor((ms % 60000) / 1000);
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export class ResultsOverlay {
  private readonly root: HTMLDivElement;
  private readonly gradeEl: HTMLDivElement;
  private readonly tallyEl: HTMLDivElement;
  private readonly bestEl: HTMLDivElement;
  private readonly breakdownBody: HTMLTableSectionElement;
  private readonly timeEl: HTMLDivElement;
  private readonly retryButton: HTMLButtonElement;
  private readonly menuButton: HTMLButtonElement;

  private callbacks: ResultsCallbacks | null = null;

  // --- Count-up tally state (render path; show/hide own the rAF loop and
  // the skip listeners — nothing runs while the overlay is hidden). ---
  private tallyRaf = 0;
  private tallyActive = false;
  private tallyStartMs = 0;
  private tallyFinal = 0;
  private skipListenersAttached = false;

  private readonly onSkipInput = (): void => {
    this.skipTally();
  };

  private readonly tallyFrame = (): void => {
    if (!this.tallyActive) return;
    const t = Math.min((performance.now() - this.tallyStartMs) / RESULTS_TALLY_DURATION_MS, 1);
    // Ease-out cubic: fast start, gentle settle on the final value.
    const eased = 1 - Math.pow(1 - t, 3);
    this.tallyEl.textContent = String(Math.round(eased * this.tallyFinal));
    if (t < 1) {
      this.tallyRaf = requestAnimationFrame(this.tallyFrame);
    } else {
      this.tallyActive = false;
      this.tallyRaf = 0;
    }
  };

  constructor(parent: HTMLElement) {
    injectUIStyles();
    this.root = el('div', 'lg-overlay lg-backdrop lg-results hidden');
    this.root.dataset.ui = 'results';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Run complete');

    // Entrance cascade [aaa-ui-polish D3] — indexes set ONCE at
    // construction: title → headline → best line → breakdown → time →
    // actions. The overlay hides via .hidden (display:none), so the
    // sequence replays on every show().
    this.root.appendChild(cascade(el('div', 'lg-results-title', 'Run complete'), 0));

    // Headline: grade letter + score tally, side by side.
    const headline = cascade(el('div', 'lg-results-headline'), 1);
    const gradeStat = el('div', 'lg-results-stat');
    gradeStat.appendChild(el('div', 'lg-results-stat-label', 'Grade'));
    this.gradeEl = el('div', 'lg-results-grade', '—');
    this.gradeEl.dataset.ui = 'results-grade';
    gradeStat.appendChild(this.gradeEl);
    const scoreStat = el('div', 'lg-results-stat');
    scoreStat.appendChild(el('div', 'lg-results-stat-label', 'Score'));
    this.tallyEl = el('div', 'lg-results-tally', '0');
    this.tallyEl.dataset.ui = 'results-tally';
    scoreStat.appendChild(this.tallyEl);
    headline.appendChild(gradeStat);
    headline.appendChild(scoreStat);
    this.root.appendChild(headline);

    // NEW BEST celebration or best-delta line (content set per show).
    // Cascade slot 2 via inline --lg-i ONLY [D3]: this element keeps its
    // own lg-results-best-in pop keyframe; its CSS rule consumes the
    // index × stagger delay (cascade() would override that keyframe).
    this.bestEl = el('div', 'lg-results-best');
    this.bestEl.dataset.ui = 'results-best';
    this.bestEl.style.setProperty('--lg-i', '2');
    this.root.appendChild(this.bestEl);

    // Per-label breakdown: label / hits / points [endgame-screens spec].
    const table = cascade(el('table', 'lg-results-breakdown'), 3);
    table.dataset.ui = 'results-breakdown';
    const thead = el('thead', '');
    const headRow = el('tr', '');
    headRow.appendChild(el('th', '', 'Label'));
    headRow.appendChild(el('th', '', 'Hits'));
    headRow.appendChild(el('th', '', 'Points'));
    thead.appendChild(headRow);
    table.appendChild(thead);
    this.breakdownBody = el('tbody', '');
    table.appendChild(this.breakdownBody);
    this.root.appendChild(table);

    this.timeEl = cascade(el('div', 'lg-results-time'), 4);
    this.root.appendChild(this.timeEl);

    // Actions: Retry is the default-focused control (Enter restarts) [D9].
    const actions = cascade(el('div', 'lg-results-actions'), 5);
    this.retryButton = el('button', 'lg-btn', 'Retry');
    this.retryButton.type = 'button';
    this.retryButton.dataset.ui = 'results-retry';
    this.retryButton.addEventListener('click', () => this.callbacks?.onRetry());
    this.menuButton = el('button', 'lg-btn', 'Menu');
    this.menuButton.type = 'button';
    this.menuButton.dataset.ui = 'results-menu';
    this.menuButton.addEventListener('click', () => this.callbacks?.onMenu());
    actions.appendChild(this.retryButton);
    actions.appendChild(this.menuButton);
    this.root.appendChild(actions);

    parent.appendChild(this.root);
  }

  show(data: ResultsData, callbacks: ResultsCallbacks): void {
    this.callbacks = callbacks;

    // Grade [D8] — derived from the same total the tally counts up to.
    const grade = gradeFor(data.total, data.difficulty);
    this.gradeEl.textContent = grade;
    this.gradeEl.className = `lg-results-grade ${GRADE_CLASS[grade]}`;

    this.startTally(data.total);

    // Best line: celebration when this run beat the stored best (a first
    // run with nothing stored counts as a new best), else the shortfall.
    const isNewBest = data.previousBest === null || data.total > data.previousBest;
    if (isNewBest) {
      this.bestEl.textContent = `New best — ${data.total}`;
      this.bestEl.classList.remove('lg-results-best--delta');
      callbacks.onNewBest?.();
    } else {
      const prev = data.previousBest ?? 0;
      const delta = prev - data.total;
      this.bestEl.textContent = delta === 0
        ? `Tied your best — ${prev}`
        : `Best ${prev} — ${delta} points from your best`;
      this.bestEl.classList.add('lg-results-best--delta');
    }

    // Breakdown rows (rebuilt per show — table content only).
    this.breakdownBody.replaceChildren();
    for (const row of data.breakdown) {
      const tr = el('tr', '');
      tr.appendChild(el('td', '', row.label));
      tr.appendChild(el('td', '', String(row.count)));
      tr.appendChild(el('td', '', String(row.points)));
      this.breakdownBody.appendChild(tr);
    }

    this.timeEl.textContent = `Time ${formatTime(data.elapsedMs)}`;

    this.root.classList.remove('hidden');
    callbacks.onShown?.();
    // Retry focused by default [D9] — game.ts exits the pointer lock around
    // this call; focusRetry() re-asserts from the pointerlockchange handler
    // when the unlock settles.
    this.focusRetry();
  }

  hide(): void {
    this.callbacks = null;
    this.cancelTally();
    this.detachSkipListeners();
    this.root.classList.add('hidden');
  }

  /**
   * (Re-)claim Retry focus — idempotent; no-ops while hidden or while the
   * pointer is still locked [D9: focus only moves when unlocked].
   */
  focusRetry(): void {
    if (this.root.classList.contains('hidden')) return;
    if (document.pointerLockElement !== null) return;
    this.retryButton.focus({ preventScroll: true });
  }

  // --- Tally internals -----------------------------------------------------

  private startTally(total: number): void {
    this.cancelTally();
    this.tallyFinal = total;
    // Reduced motion renders the final value without counting up [spec].
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || RESULTS_TALLY_DURATION_MS <= 0 || total <= 0) {
      this.tallyEl.textContent = String(total);
      return;
    }
    this.tallyActive = true;
    this.tallyStartMs = performance.now();
    this.tallyEl.textContent = '0';
    this.attachSkipListeners();
    this.tallyRaf = requestAnimationFrame(this.tallyFrame);
  }

  /** Jump the tally to its final value (input skip or loop completion). */
  private skipTally(): void {
    if (!this.tallyActive) return;
    this.cancelTally();
    this.tallyEl.textContent = String(this.tallyFinal);
  }

  private cancelTally(): void {
    this.tallyActive = false;
    if (this.tallyRaf !== 0) {
      cancelAnimationFrame(this.tallyRaf);
      this.tallyRaf = 0;
    }
  }

  /**
   * ANY input skips the count-up [endgame-screens spec]: capture-phase
   * window listeners while the overlay is shown; buttons still receive
   * their events (no stopPropagation), so a click both skips and activates.
   */
  private attachSkipListeners(): void {
    if (this.skipListenersAttached) return;
    window.addEventListener('keydown', this.onSkipInput, true);
    window.addEventListener('pointerdown', this.onSkipInput, true);
    this.skipListenersAttached = true;
  }

  private detachSkipListeners(): void {
    if (!this.skipListenersAttached) return;
    window.removeEventListener('keydown', this.onSkipInput, true);
    window.removeEventListener('pointerdown', this.onSkipInput, true);
    this.skipListenersAttached = false;
  }
}
