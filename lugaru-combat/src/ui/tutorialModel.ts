/**
 * Tutorial progression state machine [ui-ux-overhaul D10] — PURE module.
 *
 * Owns everything about tutorial step progression that is not presentation:
 * the six step definitions (id, checklist label, objective text), their
 * spawn requirements, the per-step success conditions (moved verbatim from
 * the old tutorial.ts update()), and the progression transitions — advance
 * via a two-phase success confirmation, skip, complete, reset.
 *
 * No DOM, no three/Rapier, no wall clock: the confirmation beat is judged
 * against a `nowMs` injected by the caller (game.ts feeds the sim-time
 * accumulator), so vitest can drive the whole flow deterministically in a
 * bare node environment. tutorial.ts keeps the DOM (panel, skip control)
 * and forwards sim events into this model.
 *
 * Two-phase confirmation [tutorial-guidance spec: Step success confirmation]:
 * when a step's success condition fires, the model enters 'confirming' —
 * the just-completed step shows its checkmark while the NEXT objective is
 * held back. Only after TUTORIAL_CONFIRM_BEAT_MS of sim time does the
 * model advance to 'active' on the next step and expose its objective.
 * Events arriving during the beat are gated (dropped), so stray hits never
 * pre-count toward the next step.
 */

/** Stable ids for branching in game.ts (spawn requirements, knife throw). */
export type TutorialStepId =
  | 'movement'
  | 'punch'
  | 'reversal'
  | 'legCannon'
  | 'knife'
  | 'stealth';

/** Events the game layer pushes per sim step. */
export interface TutorialEvent {
  type: 'punch' | 'reversal' | 'legCannon' | 'knifePicked' | 'knifeThrown' | 'stealthKill';
}

/** One tutorial step's presentation + progression metadata. */
export interface TutorialStepMeta {
  readonly id: TutorialStepId;
  /** Short checklist label (row text). */
  readonly label: string;
  /** Full objective text shown while the step is active (ex-hint line). */
  readonly objective: string;
}

/** What the game layer must provide for a given step. */
export interface StepRequirements {
  /** If true, the game layer should spawn a dummy wolf. */
  needsDummy: boolean;
  /** If true, spawn a scripted punching attacker. */
  needsAttacker: boolean;
  /** If true, spawn a sleeper wolf. */
  needsSleeper: boolean;
  /** If true, spawn a knife pickup on the ground. */
  needsKnife: boolean;
}

/** The six gated steps, in order [spec §8]. */
export const TUTORIAL_STEPS: readonly TutorialStepMeta[] = [
  { id: 'movement', label: 'Movement', objective: 'Move to the marker (WASD to walk)' },
  { id: 'punch', label: 'Punch', objective: 'Land 3 punches on the dummy (LMB to punch)' },
  { id: 'reversal', label: 'Reversal', objective: "Reverse the attacker's punch (tap Shift as it swings)" },
  { id: 'legCannon', label: 'Leg cannon', objective: 'Leg cannon the dummy (run + Space to jump-kick)' },
  { id: 'knife', label: 'Knife throw', objective: 'Crouch by the knife to pick it up, then tap Shift again to throw' },
  { id: 'stealth', label: 'Stealth kill', objective: 'Sneak behind the sleeper and attack (crouch-walk, then LMB)' },
];

/** Spawn requirements per step, index-aligned with TUTORIAL_STEPS. */
export const STEP_REQUIREMENTS: readonly StepRequirements[] = [
  { needsDummy: false, needsAttacker: false, needsSleeper: false, needsKnife: false }, // movement
  { needsDummy: true,  needsAttacker: false, needsSleeper: false, needsKnife: false }, // punch
  { needsDummy: false, needsAttacker: true,  needsSleeper: false, needsKnife: false }, // reversal
  { needsDummy: true,  needsAttacker: false, needsSleeper: false, needsKnife: false }, // legCannon
  { needsDummy: false, needsAttacker: false, needsSleeper: false, needsKnife: true  }, // knife
  { needsDummy: false, needsAttacker: false, needsSleeper: true,  needsKnife: false }, // stealth
];

/** Marker position for the movement step (world XZ, Y derived by game.ts). */
export const MOVEMENT_MARKER = { x: 5, z: 0 };
/** Movement-step success radius around the marker. */
export const REACH_THRESHOLD_M = 1.2;
/** Punches required to clear the punch step. */
export const PUNCH_GOAL = 3;
/**
 * How long (sim ms) the success confirmation holds before the next
 * objective is introduced. Presentation pacing — lives beside the other
 * tutorial progression constants (as they did in tutorial.ts), not in
 * src/data/, which is reserved for combat timing/damage tunables.
 */
export const TUTORIAL_CONFIRM_BEAT_MS = 900;

/** Progression phase: active objective / success confirmation / finished. */
export type TutorialPhase = 'active' | 'confirming' | 'done';

/** Result of one model.update() — what the game/presentation must react to. */
export interface TutorialUpdateResult {
  /** True once the run is over (all steps completed or skipped). */
  readonly done: boolean;
  /** True when THIS update ended the run (fire the handoff exactly once). */
  readonly finished: boolean;
  /** Index of the step completed by THIS update, or −1 (success hook fires). */
  readonly completedIndex: number;
  /** True when THIS update ended the confirm beat (next objective appears). */
  readonly advanced: boolean;
  /** Active objective text ('' while confirming or done). */
  readonly hint: string;
}

export class TutorialModel {
  private readonly steps: readonly TutorialStepMeta[];
  /**
   * Index of the active step while 'active'; the JUST-COMPLETED step while
   * 'confirming' (the checkmark row); unchanged once 'done'.
   */
  private cursor = 0;
  private phaseState: TutorialPhase = 'active';
  private punchCount = 0;
  private confirmStartMs = 0;
  private skipped = false;

  constructor(steps: readonly TutorialStepMeta[] = TUTORIAL_STEPS) {
    this.steps = steps;
  }

  get stepCount(): number {
    return this.steps.length;
  }

  get stepIndex(): number {
    return this.cursor;
  }

  get phase(): TutorialPhase {
    return this.phaseState;
  }

  /** True when all steps are completed or the tutorial was skipped. */
  get done(): boolean {
    return this.phase === 'done';
  }

  /** True when the run ended via skip (checklist completion is withheld). */
  get isSkipped(): boolean {
    return this.skipped;
  }

  /** The active step's metadata, or null while confirming/done. */
  get currentStep(): TutorialStepMeta | null {
    return this.phaseState === 'active' ? this.steps[this.cursor] ?? null : null;
  }

  /** Active step id ('' while confirming/done) — game.ts branches on it. */
  get currentStepId(): string {
    return this.currentStep?.id ?? '';
  }

  /** Active objective text ('' while confirming/done). */
  get currentObjective(): string {
    return this.currentStep?.objective ?? '';
  }

  /**
   * 1-based step number for the "Step N of M" header — while confirming
   * this stays on the just-completed step's number.
   */
  get stepNumber(): number {
    return Math.min(this.stepIndex + 1, this.steps.length);
  }

  /** Movement marker for the current step, or null. */
  get marker(): { x: number; z: number } | null {
    return this.currentStepId === 'movement' ? MOVEMENT_MARKER : null;
  }

  /** Spawn requirements for the current step index. */
  get requirements(): StepRequirements {
    return STEP_REQUIREMENTS[this.stepIndex] ?? STEP_REQUIREMENTS[0];
  }

  /** Row i shows the completed (checked, struck) state. */
  isStepComplete(i: number): boolean {
    if (this.skipped) return false;
    if (this.phaseState === 'done') return i >= 0 && i < this.steps.length;
    if (i < 0 || i >= this.steps.length) return false;
    return this.phaseState === 'confirming' ? i <= this.cursor : i < this.cursor;
  }

  /** Row i is the active objective (highlighted). */
  isStepCurrent(i: number): boolean {
    return this.phaseState === 'active' && i === this.cursor;
  }

  /** Row i just completed and is playing its confirmation beat. */
  isStepConfirming(i: number): boolean {
    return this.phaseState === 'confirming' && i === this.cursor;
  }

  /**
   * Advance one sim step. Consumes the step's success conditions (moved
   * verbatim from the old tutorial.ts), drives the confirm beat, and
   * reports what changed via TutorialUpdateResult. `nowMs` is the caller's
   * sim-time accumulator — the beat freezes whenever the sim does (pause).
   */
  update(
    events: readonly TutorialEvent[],
    playerPos: { x: number; z: number },
    nowMs: number,
  ): TutorialUpdateResult {
    if (this.phaseState === 'done') {
      return { done: true, finished: false, completedIndex: -1, advanced: false, hint: '' };
    }

    // Confirm-beat expiry → introduce the next objective.
    let advanced = false;
    if (this.phaseState === 'confirming' && nowMs - this.confirmStartMs >= TUTORIAL_CONFIRM_BEAT_MS) {
      this.cursor++;
      this.phaseState = 'active';
      this.punchCount = 0;
      advanced = true;
    }
    if (this.phaseState === 'confirming') {
      // Gated: events landing during the beat don't pre-count.
      return { done: false, finished: false, completedIndex: -1, advanced: false, hint: '' };
    }

    if (this.stepSucceeded(events, playerPos)) {
      const completedIndex = this.cursor;
      this.punchCount = 0;
      if (completedIndex + 1 >= this.steps.length) {
        // Final step: hand straight to the arena (no next objective to hold).
        this.phaseState = 'done';
        return { done: true, finished: true, completedIndex, advanced: false, hint: '' };
      }
      this.phaseState = 'confirming';
      this.confirmStartMs = nowMs;
      return { done: false, finished: false, completedIndex, advanced: false, hint: '' };
    }

    return {
      done: false,
      finished: false,
      completedIndex: -1,
      advanced,
      hint: this.currentObjective,
    };
  }

  /** Skip all remaining steps (Esc binding / skip control). Idempotent. */
  skip(): boolean {
    if (this.phaseState === 'done') return false;
    this.skipped = true;
    this.phaseState = 'done';
    return true;
  }

  /** Fresh run — back to step 1 of 6 (startTutorial). */
  reset(): void {
    this.cursor = 0;
    this.phaseState = 'active';
    this.punchCount = 0;
    this.confirmStartMs = 0;
    this.skipped = false;
  }

  /** Success condition for the ACTIVE step (verbatim from old update()). */
  private stepSucceeded(
    events: readonly TutorialEvent[],
    playerPos: { x: number; z: number },
  ): boolean {
    switch (this.currentStepId) {
      case 'movement': {
        const dx = playerPos.x - MOVEMENT_MARKER.x;
        const dz = playerPos.z - MOVEMENT_MARKER.z;
        return Math.hypot(dx, dz) < REACH_THRESHOLD_M;
      }
      case 'punch':
        for (const ev of events) {
          if (ev.type === 'punch') this.punchCount++;
        }
        return this.punchCount >= PUNCH_GOAL;
      case 'reversal':
        return events.some((ev) => ev.type === 'reversal');
      case 'legCannon':
        return events.some((ev) => ev.type === 'legCannon');
      case 'knife':
        // Complete after the knife is thrown (which implies it was picked up).
        return events.some((ev) => ev.type === 'knifeThrown');
      case 'stealth':
        return events.some((ev) => ev.type === 'stealthKill');
      default:
        return false;
    }
  }
}
