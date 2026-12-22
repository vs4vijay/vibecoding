/**
 * Combo scoring ledger [spec §3.6; plan Task 9]. ScoreLedger is pure data —
 * no DOM, no clock: registerComboHit takes nowMs so the caller injects the
 * time. The chain table (66→133→266→533→1066, then decay) and every award
 * constant are pinned here exactly as the brief lists them.
 */
import { describe, expect, it } from 'vitest';
import {
  ScoreLedger,
  registerComboHit,
  SCORE_EVENTS,
  type ScoreEvent,
} from '../../src/combat/scoring';
import { COMBO_CHAIN_POINTS, COMBO_WINDOW_MS } from '../../src/data/tuning';
import { SCORE_EVENT_LOG_CAP } from '../../src/data/hud';

describe('combo chain', () => {
  it('4 fast punches score 66+133+266+533', () => {
    const l = new ScoreLedger();
    let t = 0;
    const pts = [1, 2, 3, 4].map(() => registerComboHit(l, (t += 200)));
    expect(pts).toEqual([66, 133, 266, 533]);
    expect(l.total()).toBe(998);
  });

  it('5th hit lands the ×16 peak at 1066', () => {
    const l = new ScoreLedger();
    let t = 0;
    for (let i = 0; i < 5; i++) registerComboHit(l, (t += 200));
    expect(l.breakdown().find((b) => b.label === 'Combo')).toMatchObject({ count: 5 });
    expect(l.total()).toBe(66 + 133 + 266 + 533 + 1066);
  });

  it('a 3s gap resets the chain to hit one (66)', () => {
    const l = new ScoreLedger();
    registerComboHit(l, 0);
    registerComboHit(l, 100);
    // First hit past the window: chain restarts at 66.
    expect(registerComboHit(l, 100 + COMBO_WINDOW_MS + 500)).toBe(66);
    // And it chains onward from the fresh start.
    expect(registerComboHit(l, 100 + COMBO_WINDOW_MS + 700)).toBe(133);
  });

  it('hits spaced exactly COMBO_WINDOW_MS apart keep chaining', () => {
    const l = new ScoreLedger();
    const a = registerComboHit(l, 0);
    const b = registerComboHit(l, COMBO_WINDOW_MS); // exactly on the edge
    expect(a).toBe(66);
    expect(b).toBe(133); // still chained
  });

  it('decays past the 5th hit: 6th=533, 7th=355', () => {
    const l = new ScoreLedger();
    let t = 0;
    for (let i = 0; i < 7; i++) registerComboHit(l, (t += 200));
    const combo = l.breakdown().find((b) => b.label === 'Combo')!;
    // 66+133+266+533+1066 + 533 + 355 = 2952
    expect(combo.points).toBe(2952);
    expect(combo.count).toBe(7);
    expect(l.total()).toBe(2952);
  });
});

describe('bonus awards', () => {
  it('stealth kill awards exactly STEALTH_KILL once per event', () => {
    const l = new ScoreLedger();
    expect(l.award({ type: 'STEALTH_KILL' })).toBe(100);
    expect(l.award({ type: 'REVERSAL' })).toBe(30);
    expect(l.award({ type: 'REVERSAL_KO' })).toBe(100);
    expect(l.award({ type: 'LEG_CANNON' })).toBe(100);
    expect(l.award({ type: 'NICE_AIM' })).toBe(150);
    expect(l.award({ type: 'STYLE_WALLKICK' })).toBe(150);
    expect(l.award({ type: 'NINJA_THROW' })).toBe(60);
    expect(l.total()).toBe(100 + 30 + 100 + 100 + 150 + 150 + 60);
  });

  it('breakdown aggregates label, points and count; total matches sum', () => {
    const l = new ScoreLedger();
    l.award({ type: 'STEALTH_KILL' });
    l.award({ type: 'STEALTH_KILL' });
    registerComboHit(l, 10);
    registerComboHit(l, 20);
    const bd = l.breakdown();
    expect(bd).toHaveLength(2);
    expect(bd.find((b) => b.label === 'Stealth Kill')).toMatchObject({
      points: 200,
      count: 2,
    });
    expect(bd.find((b) => b.label === 'Combo')).toMatchObject({ points: 199, count: 2 });
    const sum = bd.reduce((acc, b) => acc + b.points, 0);
    expect(sum).toBe(l.total());
  });

  it('SCORE_EVENTS covers every brief-listed constant', () => {
    expect(SCORE_EVENTS.STEALTH_KILL).toBe(100);
    expect(SCORE_EVENTS.REVERSAL).toBe(30);
    expect(SCORE_EVENTS.REVERSAL_KO).toBe(100);
    expect(SCORE_EVENTS.LEG_CANNON).toBe(100);
    expect(SCORE_EVENTS.NICE_AIM).toBe(150);
    expect(SCORE_EVENTS.STYLE_WALLKICK).toBe(150);
    expect(SCORE_EVENTS.NINJA_THROW).toBe(60);
  });

  it('unknown award types are rejected loudly (typo safety)', () => {
    const l = new ScoreLedger();
    expect(() =>
      l.award({ type: 'STELTH_KILL' } as unknown as ScoreEvent),
    ).toThrow(/unknown score event/i);
  });
});

describe('comboState read accessor [D4]', () => {
  it('reports an empty inactive chain before any hit', () => {
    const l = new ScoreLedger();
    expect(l.comboState(5000)).toEqual({ active: false, hits: 0, windowRemainingMs: 0, tier: 0 });
  });

  it('is active inside the chain gap with the correct remaining ms', () => {
    const l = new ScoreLedger();
    registerComboHit(l, 1000);
    const s = l.comboState(1000 + 400);
    expect(s.active).toBe(true);
    expect(s.hits).toBe(1);
    expect(s.windowRemainingMs).toBe(COMBO_WINDOW_MS - 400);
    expect(s.tier).toBe(0);
  });

  it('stays active exactly at the gap edge with 0 remaining', () => {
    const l = new ScoreLedger();
    registerComboHit(l, 0);
    const s = l.comboState(COMBO_WINDOW_MS);
    expect(s.active).toBe(true);
    expect(s.windowRemainingMs).toBe(0);
  });

  it('expires past the gap: inactive, 0 remaining, last chain length retained', () => {
    const l = new ScoreLedger();
    registerComboHit(l, 0);
    registerComboHit(l, 200); // chain length 2
    const s = l.comboState(200 + COMBO_WINDOW_MS + 1);
    expect(s.active).toBe(false);
    expect(s.windowRemainingMs).toBe(0);
    expect(s.tier).toBe(0);
    expect(s.hits).toBe(2); // stale length feeds the "lost ×2" presentation
  });

  it('windowRemainingMs drains monotonically toward 0', () => {
    const l = new ScoreLedger();
    registerComboHit(l, 0);
    let prev = COMBO_WINDOW_MS + 1;
    for (let t = 0; t <= COMBO_WINDOW_MS; t += 500) {
      const s = l.comboState(t);
      expect(s.active).toBe(true);
      expect(s.windowRemainingMs).toBe(COMBO_WINDOW_MS - t);
      expect(s.windowRemainingMs).toBeLessThanOrEqual(prev);
      prev = s.windowRemainingMs;
    }
  });

  it('tier follows the chain table position and caps past the peak', () => {
    const l = new ScoreLedger();
    let t = 0;
    const expectedTiers = [0, 1, 2, 3, 4];
    for (let i = 0; i < 5; i++) {
      registerComboHit(l, (t += 200));
      expect(l.comboState(t).tier).toBe(expectedTiers[i]);
      expect(l.comboState(t).hits).toBe(i + 1);
    }
    // Hits 6 and 7 stay pinned at the top tier (table length − 1).
    registerComboHit(l, (t += 200));
    registerComboHit(l, (t += 200));
    expect(l.comboState(t).tier).toBe(COMBO_CHAIN_POINTS.length - 1);
    expect(l.comboState(t).hits).toBe(7);
  });

  it('a hit after expiry restarts the chain at hits 1 / tier 0', () => {
    const l = new ScoreLedger();
    registerComboHit(l, 0);
    registerComboHit(l, 100);
    expect(registerComboHit(l, 100 + COMBO_WINDOW_MS + 1)).toBe(66);
    expect(l.comboState(100 + COMBO_WINDOW_MS + 1)).toEqual({
      active: true,
      hits: 1,
      windowRemainingMs: COMBO_WINDOW_MS,
      tier: 0,
    });
  });

  it('querying never mutates chain state (a later hit still chains)', () => {
    const l = new ScoreLedger();
    registerComboHit(l, 0);
    for (let t = 0; t <= COMBO_WINDOW_MS; t += 250) l.comboState(t);
    // Querying consumed none of the gap: a hit exactly at the edge chains.
    expect(registerComboHit(l, COMBO_WINDOW_MS)).toBe(133);
  });
});

describe('drainEvents event log [D4]', () => {
  it('award() appends named records with label and points', () => {
    const l = new ScoreLedger();
    l.award({ type: 'REVERSAL' });
    const events = l.drainEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ kind: 'named', label: 'Reversal', points: 30 });
    expect(events[0].hits).toBeUndefined();
  });

  it('registerComboHit() appends combo records with chain hits and points', () => {
    const l = new ScoreLedger();
    registerComboHit(l, 0);
    registerComboHit(l, 200);
    expect(l.drainEvents()).toEqual([
      { kind: 'combo', label: 'Combo', points: 66, hits: 1 },
      { kind: 'combo', label: 'Combo', points: 133, hits: 2 },
    ]);
  });

  it('records keep insertion order across mixed awards and carry exact payloads', () => {
    const l = new ScoreLedger();
    l.award({ type: 'REVERSAL' }); // 30
    registerComboHit(l, 0); // 66, hits 1
    registerComboHit(l, 200); // 133, hits 2
    l.award({ type: 'NICE_AIM' }); // 150
    const events = l.drainEvents();
    expect(events.map((e) => e.kind)).toEqual(['named', 'combo', 'combo', 'named']);
    expect(events[0].label).toBe('Reversal');
    expect(events[0].points).toBe(30);
    expect(events[1]).toMatchObject({ points: 66, hits: 1 });
    expect(events[2]).toMatchObject({ points: 133, hits: 2 });
    expect(events[3].label).toBe('Nice Aim');
    expect(events[3].points).toBe(150);
  });

  it('decayed past-peak hits record their real points and chain length', () => {
    const l = new ScoreLedger();
    let t = 0;
    for (let i = 0; i < 6; i++) registerComboHit(l, (t += 200));
    const events = l.drainEvents();
    expect(events[5]).toEqual({ kind: 'combo', label: 'Combo', points: 533, hits: 6 });
  });

  it('draining clears the log and leaves score/breakdown untouched', () => {
    const l = new ScoreLedger();
    l.award({ type: 'REVERSAL' });
    registerComboHit(l, 0);
    const before = l.total();
    expect(l.drainEvents()).toHaveLength(2);
    expect(l.drainEvents()).toEqual([]); // second drain is empty
    expect(l.total()).toBe(before);
    expect(l.breakdown().find((b) => b.label === 'Combo')).toMatchObject({ count: 1, points: 66 });
  });

  it('log stays bounded at SCORE_EVENT_LOG_CAP, dropping oldest', () => {
    const l = new ScoreLedger();
    for (let i = 0; i < SCORE_EVENT_LOG_CAP + 6; i++) l.award({ type: 'REVERSAL' });
    const events = l.drainEvents();
    expect(events).toHaveLength(SCORE_EVENT_LOG_CAP);
    expect(
      events.every((e) => e.kind === 'named' && e.label === 'Reversal' && e.points === 30),
    ).toBe(true);
  });
});
