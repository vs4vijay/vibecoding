import { describe, it, expect } from 'vitest';
import {
  MOVEMENT_MARKER,
  PUNCH_GOAL,
  REACH_THRESHOLD_M,
  STEP_REQUIREMENTS,
  TUTORIAL_CONFIRM_BEAT_MS,
  TUTORIAL_STEPS,
  TutorialModel,
  type TutorialEvent,
} from '../../src/ui/tutorialModel';

const FAR = { x: -50, z: -50 }; // far outside the movement threshold

/** Events that satisfy the given step's success condition. */
function successEvents(stepId: string): TutorialEvent[] {
  switch (stepId) {
    case 'movement':
      return [];
    case 'punch':
      return [
        { type: 'punch' },
        { type: 'punch' },
        { type: 'punch' },
      ];
    case 'reversal':
      return [{ type: 'reversal' }];
    case 'legCannon':
      return [{ type: 'legCannon' }];
    case 'knife':
      return [{ type: 'knifePicked' }, { type: 'knifeThrown' }];
    case 'stealth':
      return [{ type: 'stealthKill' }];
    default:
      return [];
  }
}

/** Position that satisfies the movement step (or a neutral spot otherwise). */
function successPos(stepId: string): { x: number; z: number } {
  return stepId === 'movement'
    ? { x: MOVEMENT_MARKER.x, z: MOVEMENT_MARKER.z }
    : FAR;
}

/**
 * Fire the current step's success condition, then run the confirm beat to
 * its end. Returns the sim time after the beat. Fails if nothing completed.
 */
function completeStep(m: TutorialModel, now: number): number {
  const id = m.currentStepId;
  const r = m.update(successEvents(id), successPos(id), now);
  expect(r.completedIndex).toBe(m.stepIndex);
  if (r.done) return now; // final step → finished immediately, no beat
  expect(m.phase).toBe('confirming');
  const rBeat = m.update([], FAR, now + TUTORIAL_CONFIRM_BEAT_MS);
  expect(rBeat.advanced).toBe(true);
  return now + TUTORIAL_CONFIRM_BEAT_MS + 16;
}

describe('tutorialModel — step metadata [D10]', () => {
  it('defines exactly six ordered steps with ids, labels, objectives', () => {
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual([
      'movement', 'punch', 'reversal', 'legCannon', 'knife', 'stealth',
    ]);
    for (const s of TUTORIAL_STEPS) {
      expect(s.label.length).toBeGreaterThan(0);
      expect(s.objective.length).toBeGreaterThan(0);
    }
  });

  it('spawn requirements stay index-aligned with the steps', () => {
    expect(STEP_REQUIREMENTS).toHaveLength(TUTORIAL_STEPS.length);
    const m = new TutorialModel();
    expect(m.requirements.needsDummy).toBe(false); // movement
    m.skip();
    const punch = new TutorialModel();
    void punch.update(successEvents('movement'), successPos('movement'), 0);
    void punch.update([], FAR, TUTORIAL_CONFIRM_BEAT_MS); // advance to punch
    expect(punch.requirements.needsDummy).toBe(true);
    expect(punch.requirements.needsAttacker).toBe(false);
  });

  it('marker exists only on the movement step', () => {
    const m = new TutorialModel();
    expect(m.marker).toEqual({ x: MOVEMENT_MARKER.x, z: MOVEMENT_MARKER.z });
    void m.update(successEvents('movement'), successPos('movement'), 0);
    expect(m.marker).toBeNull(); // confirming — no active step
    void m.update([], FAR, TUTORIAL_CONFIRM_BEAT_MS);
    expect(m.marker).toBeNull(); // punch step
  });
});

describe('tutorialModel — two-phase success confirmation [spec: Step success confirmation]', () => {
  it('holds the next objective during the confirm beat, then introduces it', () => {
    const m = new TutorialModel();
    expect(m.phase).toBe('active');
    expect(m.currentStepId).toBe('movement');
    expect(m.currentObjective).toBe(TUTORIAL_STEPS[0].objective);

    const r = m.update([], { x: MOVEMENT_MARKER.x, z: MOVEMENT_MARKER.z }, 1000);
    expect(r.completedIndex).toBe(0);
    expect(r.done).toBe(false);
    expect(m.phase).toBe('confirming');
    expect(m.currentStep).toBeNull(); // step-2 objective NOT introduced yet
    expect(m.currentStepId).toBe('');
    expect(m.currentObjective).toBe('');
    expect(m.isStepComplete(0)).toBe(true); // checkmark shows immediately
    expect(m.isStepCurrent(1)).toBe(false);
    expect(m.stepNumber).toBe(1); // header stays "Step 1 of 6" mid-beat

    // Just before the beat ends: still confirming.
    const early = m.update([], FAR, 1000 + TUTORIAL_CONFIRM_BEAT_MS - 16);
    expect(early.advanced).toBe(false);
    expect(m.phase).toBe('confirming');

    // Beat boundary: next objective appears.
    const adv = m.update([], FAR, 1000 + TUTORIAL_CONFIRM_BEAT_MS);
    expect(adv.advanced).toBe(true);
    expect(adv.completedIndex).toBe(-1);
    expect(adv.hint).toBe(TUTORIAL_STEPS[1].objective);
    expect(m.phase).toBe('active');
    expect(m.stepIndex).toBe(1);
    expect(m.currentStepId).toBe('punch');
    expect(m.stepNumber).toBe(2); // header now "Step 2 of 6"
    expect(m.isStepComplete(0)).toBe(true);
    expect(m.isStepCurrent(1)).toBe(true);
  });

  it('events arriving during the confirm beat are gated (never pre-count)', () => {
    const m = new TutorialModel();
    void m.update([], successPos('movement'), 0); // movement done → confirming
    // Three punches during the beat would satisfy the NEXT step outright.
    const gated = m.update(
      [{ type: 'punch' }, { type: 'punch' }, { type: 'punch' }],
      FAR,
      16,
    );
    expect(gated.completedIndex).toBe(-1);
    expect(m.stepIndex).toBe(0);

    void m.update([], FAR, TUTORIAL_CONFIRM_BEAT_MS); // advance to punch
    // If the gated punches had counted, 2 punches would now complete it.
    const two = m.update([{ type: 'punch' }, { type: 'punch' }], FAR, TUTORIAL_CONFIRM_BEAT_MS + 16);
    expect(two.completedIndex).toBe(-1);
    expect(m.stepIndex).toBe(1); // still on punch step
    const three = m.update([{ type: 'punch' }], FAR, TUTORIAL_CONFIRM_BEAT_MS + 32);
    expect(three.completedIndex).toBe(1);
  });

  it('wrong events never complete a step (regression guards on conditions)', () => {
    const m = new TutorialModel();
    // Movement out of range stays incomplete.
    const far = m.update([], { x: MOVEMENT_MARKER.x + REACH_THRESHOLD_M, z: MOVEMENT_MARKER.z }, 0);
    expect(far.completedIndex).toBe(-1);
    expect(m.stepIndex).toBe(0);
    // Punch step ignores legCannon events.
    void m.update([], successPos('movement'), 0);
    void m.update([], FAR, TUTORIAL_CONFIRM_BEAT_MS);
    const wrong = m.update([{ type: 'legCannon' }], FAR, TUTORIAL_CONFIRM_BEAT_MS);
    expect(wrong.completedIndex).toBe(-1);
    expect(m.stepIndex).toBe(1);
  });

  it('knife step completes on knifeThrown, not on knifePicked alone', () => {
    const m = new TutorialModel();
    let now = 0;
    // Drive to the knife step (4 transitions: movement→punch→reversal→legCannon→knife).
    for (let i = 0; i < 4; i++) now = completeStep(m, now);
    expect(m.currentStepId).toBe('knife');
    const picked = m.update([{ type: 'knifePicked' }], FAR, now);
    expect(picked.completedIndex).toBe(-1);
    const thrown = m.update([{ type: 'knifeThrown' }], FAR, now + 16);
    expect(thrown.completedIndex).toBe(4);
  });
});

describe('tutorialModel — full six-step drive + completion handoff', () => {
  it('drives all six steps in order; the final step finishes the run immediately', () => {
    const m = new TutorialModel();
    let now = 0;
    const seenIds: string[] = [];
    for (let i = 0; i < TUTORIAL_STEPS.length; i++) {
      expect(m.stepIndex).toBe(i);
      expect(m.currentStepId).toBe(TUTORIAL_STEPS[i].id);
      seenIds.push(m.currentStepId);
      now = completeStep(m, now);
    }
    expect(seenIds).toEqual(['movement', 'punch', 'reversal', 'legCannon', 'knife', 'stealth']);
    expect(m.phase).toBe('done');
    expect(m.done).toBe(true);
    expect(m.isSkipped).toBe(false);
    expect(m.stepNumber).toBe(6);
    // Every row reads complete once the run finishes.
    for (let i = 0; i < TUTORIAL_STEPS.length; i++) {
      expect(m.isStepComplete(i)).toBe(true);
      expect(m.isStepCurrent(i)).toBe(false);
    }
    // Further updates are inert no-ops (handoff fires exactly once).
    const after = m.update([{ type: 'punch' }], FAR, now);
    expect(after.done).toBe(true);
    expect(after.finished).toBe(false);
    expect(after.completedIndex).toBe(-1);
  });

  it('the final completed update reports finished (the arena-handoff trigger)', () => {
    const m = new TutorialModel();
    let now = 0;
    for (let i = 0; i < TUTORIAL_STEPS.length - 1; i++) now = completeStep(m, now);
    expect(m.currentStepId).toBe('stealth');
    const final = m.update(successEvents('stealth'), FAR, now);
    expect(final.done).toBe(true);
    expect(final.finished).toBe(true);
    expect(final.completedIndex).toBe(5);
    expect(m.phase).toBe('done');
  });

  it('punch step requires three landed punches across separate updates', () => {
    const m = new TutorialModel();
    void m.update([], successPos('movement'), 0);
    void m.update([], FAR, TUTORIAL_CONFIRM_BEAT_MS);
    expect(m.currentStepId).toBe('punch');
    void m.update([{ type: 'punch' }, { type: 'punch' }], FAR, TUTORIAL_CONFIRM_BEAT_MS + 16);
    expect(m.stepIndex).toBe(1); // PUNCH_GOAL − 1: not yet
    expect(PUNCH_GOAL).toBe(3);
    const third = m.update([{ type: 'punch' }], FAR, TUTORIAL_CONFIRM_BEAT_MS + 32);
    expect(third.completedIndex).toBe(1);
  });
});

describe('tutorialModel — skip [spec: Always-visible skip]', () => {
  it('skips from step 1: run ends, no steps read complete', () => {
    const m = new TutorialModel();
    expect(m.skip()).toBe(true);
    expect(m.done).toBe(true);
    expect(m.isSkipped).toBe(true);
    for (let i = 0; i < TUTORIAL_STEPS.length; i++) {
      expect(m.isStepComplete(i)).toBe(false);
    }
    expect(m.skip()).toBe(false); // idempotent
  });

  it('skips mid-tutorial (reversal-step scenario)', () => {
    const m = new TutorialModel();
    let now = 0;
    now = completeStep(m, now); // movement → punch
    now = completeStep(m, now); // punch → reversal
    expect(m.currentStepId).toBe('reversal');
    expect(m.skip()).toBe(true);
    expect(m.done).toBe(true);
    expect(m.isSkipped).toBe(true);
    const after = m.update([{ type: 'reversal' }], FAR, now);
    expect(after.done).toBe(true);
    expect(after.finished).toBe(false);
  });

  it('skips during a confirmation beat', () => {
    const m = new TutorialModel();
    void m.update([], successPos('movement'), 0); // → confirming
    expect(m.phase).toBe('confirming');
    expect(m.skip()).toBe(true);
    expect(m.done).toBe(true);
    expect(m.isSkipped).toBe(true);
  });
});

describe('tutorialModel — reset', () => {
  it('returns a finished run to step 1 of 6', () => {
    const m = new TutorialModel();
    void m.update([], successPos('movement'), 0);
    m.skip();
    m.reset();
    expect(m.phase).toBe('active');
    expect(m.stepIndex).toBe(0);
    expect(m.done).toBe(false);
    expect(m.isSkipped).toBe(false);
    expect(m.stepNumber).toBe(1);
    expect(m.isStepComplete(0)).toBe(false);
    expect(m.currentObjective).toBe(TUTORIAL_STEPS[0].objective);
  });
});
