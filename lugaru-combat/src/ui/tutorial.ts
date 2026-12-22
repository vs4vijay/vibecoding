/**
 * Interactive tutorial — 6 gated steps [spec §8], guided panel [D10].
 *
 * Progression lives in tutorialModel.ts (pure, node-testable); this class
 * is presentation + sim-hook plumbing only:
 *   - the tutorial panel (bottom-right): "Step N of 6" header, current
 *     objective, six-row checklist with completion checkmarks, and the
 *     always-visible key-cap Skip control (clickable only while the
 *     pointer is unlocked; Esc keeps working under pointer lock via the
 *     keydown binding below and game.ts's onKey → skipAll).
 *   - a step-success confirmation: the completed row's checkmark plays
 *     while the objective line reads "✓ Objective complete", and only when
 *     the model's confirm beat ends does the next objective appear.
 *
 * Game.ts pushes per-step events and reads `{ done, hint }` from update().
 * Public surface kept for game.ts: done, currentStepIndex, currentStepId,
 * marker, requirements, update, show, hide, skipAll, dispose.
 *
 * No three/Rapier. No sim imports.
 */

import { injectUIStyles, el } from './dom';
import { TutorialModel, TUTORIAL_STEPS, type TutorialEvent, type StepRequirements } from './tutorialModel';

// Re-exported for game.ts's existing `import { Tutorial, type TutorialEvent }`.
export type { TutorialEvent, StepRequirements } from './tutorialModel';

/** Callback fired when a step's success condition fires — batch 10 wires
 *  the stepSuccess SFX patch here (this batch it stays a visual-only beat). */
export type StepSuccessCallback = (stepIndex: number, stepId: string) => void;

const SKIP_KEY = 'Escape';

export class Tutorial {
  /** Step-success hook [batch 10: sfx.stepSuccess]. Fired exactly once per
   *  completed step, at the moment its checkmark confirmation starts. */
  onStepSuccess: StepSuccessCallback | null = null;

  private readonly model = new TutorialModel();
  private panel: HTMLDivElement | null = null;
  private headerEl: HTMLDivElement | null = null;
  private objectiveEl: HTMLDivElement | null = null;
  private rows: HTMLLIElement[] = [];
  private skipButton: HTMLButtonElement | null = null;
  private skipHandler: ((e: KeyboardEvent) => void) | null = null;
  private skipClickHandler: (() => void) | null = null;
  /** Panel sync gate — DOM is written only when phase:stepIndex changes. */
  private lastSyncSig = '';

  constructor() {
    injectUIStyles();
    this.buildPanel();

    // ESC skips all. game.ts's onKey handles the in-tutorial case; this
    // window-level binding preserves the original fallback path (both are
    // idempotent through the model's skip()).
    this.skipHandler = (e: KeyboardEvent) => {
      if (e.code === SKIP_KEY) this.skipAll();
    };
    window.addEventListener('keydown', this.skipHandler);
  }

  get done(): boolean {
    return this.model.done;
  }
  get currentStepIndex(): number {
    return this.model.stepIndex;
  }
  get currentStepId(): string {
    return this.model.currentStepId;
  }
  get marker(): { x: number; z: number } | null {
    return this.model.marker;
  }
  get requirements(): StepRequirements {
    return this.model.requirements;
  }

  /**
   * Advance one sim step. Returns `{ done, hint }` — `done` is true when
   * all steps are completed or the player skipped. `nowMs` is the game's
   * sim-time accumulator (drives the confirmation beat; freezes on pause).
   */
  update(
    events: readonly TutorialEvent[],
    playerPos: { x: number; z: number },
    nowMs: number,
  ): { done: boolean; hint: string } {
    const result = this.model.update(events, playerPos, nowMs);
    if (result.completedIndex >= 0 && this.onStepSuccess) {
      this.onStepSuccess(result.completedIndex, TUTORIAL_STEPS[result.completedIndex]?.id ?? '');
    }
    this.syncPanel();
    return { done: result.done, hint: result.hint };
  }

  hide(): void {
    this.panel?.classList.add('hidden');
  }

  show(): void {
    this.model.reset();
    this.lastSyncSig = '';
    this.panel?.classList.remove('hidden');
    this.syncPanel();
  }

  /** Skip all remaining tutorial steps (Esc binding / skip control). */
  skipAll(): void {
    if (this.model.skip()) this.hide();
  }

  dispose(): void {
    if (this.skipHandler) {
      window.removeEventListener('keydown', this.skipHandler);
      this.skipHandler = null;
    }
    if (this.skipClickHandler && this.skipButton) {
      this.skipButton.removeEventListener('click', this.skipClickHandler);
      this.skipClickHandler = null;
    }
    this.panel?.remove();
    this.panel = null;
  }

  // -------------------------------------------------------------------------
  // Panel (presentation only — all state read from the model)
  // -------------------------------------------------------------------------

  private buildPanel(): void {
    const root = el('div', 'lg-panel lg-tutorial');
    root.dataset.ui = 'tutorial';

    this.headerEl = el('div', 'lg-tutorial-header');
    this.headerEl.dataset.ui = 'tutorial-step';

    this.objectiveEl = el('div', 'lg-tutorial-objective');
    this.objectiveEl.dataset.ui = 'tutorial-objective';

    const list = el('ol', 'lg-tutorial-checklist');
    list.dataset.ui = 'tutorial-checklist';
    for (const step of TUTORIAL_STEPS) {
      const row = el('li', 'lg-tutorial-step');
      row.dataset.ui = `tutorial-step-row-${step.id}`;
      row.appendChild(el('span', 'lg-tutorial-step-label', step.label));
      row.appendChild(el('span', 'lg-tutorial-check', '✓'));
      list.appendChild(row);
      this.rows.push(row);
    }

    this.skipButton = el('button', 'lg-tutorial-skip');
    this.skipButton.type = 'button';
    this.skipButton.dataset.ui = 'tutorial-skip';
    this.skipButton.appendChild(el('span', 'lg-key', 'Esc'));
    this.skipButton.appendChild(document.createTextNode('Skip tutorial'));
    this.skipClickHandler = () => {
      // Clickable only while the pointer is unlocked; under pointer lock
      // Esc (existing binding) is the skip path.
      if (document.pointerLockElement !== null) return;
      this.skipAll();
    };
    this.skipButton.addEventListener('click', this.skipClickHandler);

    root.appendChild(this.headerEl);
    root.appendChild(this.objectiveEl);
    root.appendChild(list);
    root.appendChild(this.skipButton);
    root.classList.add('hidden');
    document.getElementById('ui-root')?.appendChild(root);
    this.panel = root;
  }

  /** Push model state into the panel — DOM writes only on a real
   *  phase:stepIndex transition (never per sim step). */
  private syncPanel(): void {
    if (!this.panel || !this.headerEl || !this.objectiveEl) return;
    const sig = `${this.model.phase}:${this.model.stepIndex}`;
    if (sig === this.lastSyncSig) return;
    this.lastSyncSig = sig;

    this.headerEl.textContent = `Step ${this.model.stepNumber} of ${this.model.stepCount}`;

    if (this.model.phase === 'confirming') {
      // Success confirmation beat: checkmark row plays, next objective held.
      this.objectiveEl.textContent = '✓ Objective complete';
      this.objectiveEl.classList.add('lg-tutorial-objective--confirm');
    } else {
      this.objectiveEl.classList.remove('lg-tutorial-objective--confirm');
      this.objectiveEl.textContent = this.model.currentObjective;
    }

    for (let i = 0; i < this.rows.length; i++) {
      this.rows[i].classList.toggle('lg-tutorial-step--done', this.model.isStepComplete(i));
      this.rows[i].classList.toggle('lg-tutorial-step--current', this.model.isStepCurrent(i));
      this.rows[i].classList.toggle('lg-tutorial-step--confirm', this.model.isStepConfirming(i));
    }
  }
}
