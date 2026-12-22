import { describe, it, expect } from 'vitest';
import { gradeFor, type Grade } from '../../src/ui/grades';
import { GRADE_THRESHOLDS } from '../../src/data/hud';
import type { Difficulty } from '../../src/types';

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

/** Rank for monotonicity assertions — higher rank = better grade. */
const RANK: Record<Grade, number> = { D: 0, C: 1, B: 2, A: 3, S: 4 };

describe('gradeFor — data sanity', () => {
  it('thresholds strictly decrease S > A > B > C within every difficulty', () => {
    for (const d of DIFFICULTIES) {
      const t = GRADE_THRESHOLDS[d];
      expect(t.S).toBeGreaterThan(t.A);
      expect(t.A).toBeGreaterThan(t.B);
      expect(t.B).toBeGreaterThan(t.C);
    }
  });
});

describe('gradeFor — threshold ordering per difficulty', () => {
  for (const d of DIFFICULTIES) {
    it(`${d}: cutoffs land exactly on S/A/B/C and low totals on D`, () => {
      const t = GRADE_THRESHOLDS[d];
      expect(gradeFor(t.S, d)).toBe('S');
      expect(gradeFor(t.A, d)).toBe('A');
      expect(gradeFor(t.B, d)).toBe('B');
      expect(gradeFor(t.C, d)).toBe('C');
      expect(gradeFor(t.C - 1, d)).toBe('D');
      expect(gradeFor(0, d)).toBe('D');
    });

    it(`${d}: grade never decreases as the total increases (full-range sweep)`, () => {
      const top = GRADE_THRESHOLDS[d].S + 1;
      let lastRank = RANK.D;
      for (let total = 0; total <= top; total++) {
        const rank = RANK[gradeFor(total, d)];
        expect(rank).toBeGreaterThanOrEqual(lastRank);
        lastRank = rank;
      }
      // The sweep must actually reach the top band.
      expect(lastRank).toBe(RANK.S);
    });
  }
});

describe('gradeFor — boundary cases', () => {
  for (const d of DIFFICULTIES) {
    it(`${d}: exactly at a cutoff → that grade; one below → next lower`, () => {
      const t = GRADE_THRESHOLDS[d];
      expect(gradeFor(t.S, d)).toBe('S');
      expect(gradeFor(t.S - 1, d)).toBe('A');
      expect(gradeFor(t.A, d)).toBe('A');
      expect(gradeFor(t.A - 1, d)).toBe('B');
      expect(gradeFor(t.B, d)).toBe('B');
      expect(gradeFor(t.B - 1, d)).toBe('C');
      expect(gradeFor(t.C, d)).toBe('C');
      expect(gradeFor(t.C - 1, d)).toBe('D');
    });

    it(`${d}: degenerate totals grade D`, () => {
      expect(gradeFor(-1, d)).toBe('D');
      expect(gradeFor(Number.NEGATIVE_INFINITY, d)).toBe('D');
    });
  }

  it('the same total can grade differently per difficulty (hard curve is steepest)', () => {
    // A total that meets the easy S cutoff falls short of the hard S cutoff.
    const t = GRADE_THRESHOLDS;
    expect(t.hard.S).toBeGreaterThan(t.easy.S);
    expect(gradeFor(t.easy.S, 'easy')).toBe('S');
    expect(gradeFor(t.easy.S, 'hard')).not.toBe('S');
  });
});
