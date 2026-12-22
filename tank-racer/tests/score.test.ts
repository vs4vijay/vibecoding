import { describe, expect, it } from "bun:test";
import {
  COMBO_MAX,
  COMBO_WINDOW_S,
  DRIFT_TICK_POINTS,
  HIT_POINTS,
  NEAR_MISS_POINTS,
  PERFECT_START_POINTS,
  WRECK_POINTS,
  applyNearMiss,
  awardEvent,
  comboAfterEvent,
  comboDecay,
  comboReset,
  createScoreState,
  driftTick,
  formatGap,
  isPerfectStart,
  medalFor,
  nearMissCheck,
  nextStreak,
  todayString,
  type NearMissPair,
  type ScoreState,
} from "../src/score";

// Pure skill-score rules. Every timing value below uses float-exact halves
// (0.25 / 0.5 / 3.0 …) so expectations are exact, not approximately equal.

/** Fast close pass defaults: both tanks well above the floor, inside 3.2u. */
function pass(
  pair: NearMissPair | null,
  now: number,
  over?: { dist?: number; my?: number; rival?: number; colliding?: boolean; mult?: number },
) {
  return nearMissCheck(
    over?.dist ?? 2.5,
    over?.my ?? 30,
    over?.rival ?? 28,
    over?.colliding ?? false,
    pair,
    now,
    over?.mult ?? 1,
  );
}

/** One active-drift frame with every gate comfortably open. */
function drift(dt: number, s: ScoreState, lateral = 10): number {
  return driftTick(lateral, 20, true, 0, dt, s);
}

describe("tunable constants", () => {
  it("exposes the spec'd base values and thresholds", () => {
    expect(HIT_POINTS).toBe(150);
    expect(WRECK_POINTS).toBe(300);
    expect(NEAR_MISS_POINTS).toBe(100);
    expect(DRIFT_TICK_POINTS).toBe(25);
    expect(PERFECT_START_POINTS).toBe(50);
    expect(COMBO_MAX).toBe(5);
    expect(COMBO_WINDOW_S).toBe(3);
  });
});

describe("combo multiplier — climb and cap", () => {
  it("starts at ×1 with an idle timer", () => {
    const s = createScoreState();
    expect(s.multiplier).toBe(1);
    expect(s.comboTimer).toBe(0);
    expect(s.score).toBe(0);
    expect(s.driftTime).toBe(0);
    expect(s.pairs).toEqual({});
  });

  it("grows +0.5 per discrete event up to the ×5 cap", () => {
    const s = createScoreState();
    const seen: number[] = [];
    for (let i = 0; i < 9; i++) {
      comboAfterEvent(s);
      seen.push(s.multiplier);
    }
    // ×1 → ×1.5 → … → ×5, then pinned at the cap.
    expect(seen).toEqual([1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5]);
  });

  it("pays each event at the pre-growth multiplier: ×1 → ×1.5 → … → ×5", () => {
    const s = createScoreState();
    const payouts: number[] = [];
    for (let i = 0; i < 10; i++) payouts.push(awardEvent(100, s));
    // 9th and 10th events both ride the capped ×5.
    expect(payouts).toEqual([100, 150, 200, 250, 300, 350, 400, 450, 500, 500]);
    expect(s.score).toBe(3200); // sum of the payouts
  });

  it("pays hit/wreck/perfect-start base values through awardEvent", () => {
    const s = createScoreState();
    expect(awardEvent(HIT_POINTS, s)).toBe(150);
    expect(awardEvent(HIT_POINTS, s)).toBe(225); // second hit rides ×1.5
    comboReset(s);
    expect(awardEvent(WRECK_POINTS, s)).toBe(300);
    comboReset(s); // perfect start scored from a fresh chain
    comboAfterEvent(s); // ×1.5
    expect(awardEvent(PERFECT_START_POINTS, s)).toBe(75);
  });

  it("resets the window timer on every discrete event", () => {
    const s = createScoreState();
    awardEvent(100, s);
    expect(s.comboTimer).toBe(COMBO_WINDOW_S);
    comboDecay(s, 2);
    expect(s.comboTimer).toBe(1);
    awardEvent(100, s);
    expect(s.comboTimer).toBe(COMBO_WINDOW_S);
  });

  it("keeps the multiplier while decaying inside the window", () => {
    const s = createScoreState();
    awardEvent(100, s);
    awardEvent(100, s);
    expect(s.multiplier).toBe(2);
    comboDecay(s, 2.5);
    expect(s.multiplier).toBe(2);
    expect(s.comboTimer).toBe(0.5);
  });

  it("falls back to ×1 exactly when the window expires", () => {
    const s = createScoreState();
    awardEvent(100, s);
    awardEvent(100, s);
    comboDecay(s, 1);
    comboDecay(s, 1);
    comboDecay(s, 1); // 3s total
    expect(s.comboTimer).toBe(0);
    expect(s.multiplier).toBe(1);
    expect(awardEvent(100, s)).toBe(100); // next event pays base again
  });

  it("comboReset snaps a ×5 chain back to ×1 immediately", () => {
    const s = createScoreState();
    for (let i = 0; i < 8; i++) comboAfterEvent(s); // ×5
    comboReset(s);
    expect(s.multiplier).toBe(1);
    expect(s.comboTimer).toBe(0);
    expect(awardEvent(100, s)).toBe(100);
  });
});

describe("driftTick", () => {
  it("needs lateral slip above the threshold (strict)", () => {
    const s = createScoreState();
    expect(drift(0.5, s, 8)).toBe(0); // exactly at threshold: no
    expect(drift(0.5, s, 7.9)).toBe(0);
    expect(s.driftTime).toBe(0);
  });

  it("counts slip on either side (negative lateral)", () => {
    const s = createScoreState();
    expect(drift(0.5, s, -10)).toBe(DRIFT_TICK_POINTS);
  });

  it("needs forward speed above the floor (strict)", () => {
    const s = createScoreState();
    expect(driftTick(10, 12, true, 0, 0.5, s)).toBe(0);
    expect(driftTick(10, 11.9, true, 0, 0.5, s)).toBe(0);
    expect(s.driftTime).toBe(0);
  });

  it("needs throttle held", () => {
    const s = createScoreState();
    expect(driftTick(10, 20, false, 0, 0.5, s)).toBe(0);
    expect(s.driftTime).toBe(0);
  });

  it("pays every full 0.5s of accumulated active drift, keeping remainders", () => {
    const s = createScoreState();
    expect(drift(0.25, s)).toBe(0);
    expect(drift(0.25, s)).toBe(DRIFT_TICK_POINTS); // 0.5s hit
    expect(s.driftTime).toBe(0);
    expect(drift(0.25, s)).toBe(0); // fresh window
    expect(drift(0.25, s)).toBe(DRIFT_TICK_POINTS);
    expect(s.score).toBe(50);
  });

  it("carries a partial window across the tick boundary", () => {
    const s = createScoreState();
    expect(drift(0.75, s)).toBe(DRIFT_TICK_POINTS); // pays once at 0.5s
    expect(s.driftTime).toBeCloseTo(0.25, 12);
    expect(drift(0.25, s)).toBe(DRIFT_TICK_POINTS); // remainder completes tick 2
  });

  it("pauses on a lift instead of erasing a near-tick", () => {
    const s = createScoreState();
    drift(0.375, s); // almost a tick
    expect(driftTick(2, 5, false, 0, 1, s)).toBe(0); // lifted for a full second
    expect(drift(0.125, s)).toBe(DRIFT_TICK_POINTS); // 0.375 + 0.125 completes it
  });

  it("a spin-out ends the chain and wipes accrued time", () => {
    const s = createScoreState();
    drift(0.375, s);
    expect(driftTick(10, 20, true, 0.8, 0.1, s)).toBe(0); // spinning
    expect(s.driftTime).toBe(0); // chain dead
    expect(drift(0.375, s)).toBe(0); // must re-earn a full window after the spin
    expect(drift(0.125, s)).toBe(DRIFT_TICK_POINTS);
  });

  it("ticks pay the current multiplier and refresh — never grow — the combo", () => {
    const s = createScoreState();
    awardEvent(100, s); // ×1.5, window full
    comboDecay(s, 2.5); // 0.5s left
    expect(drift(0.5, s)).toBe(38); // round(25 × 1.5) = 38
    expect(s.multiplier).toBe(1.5); // unchanged
    expect(s.comboTimer).toBe(COMBO_WINDOW_S); // refreshed to full
  });

  it("long drift chains never grow the multiplier", () => {
    const s = createScoreState();
    for (let i = 0; i < 4; i++) expect(drift(0.5, s)).toBe(DRIFT_TICK_POINTS);
    expect(s.multiplier).toBe(1);
    expect(s.score).toBe(100);
    expect(s.comboTimer).toBe(COMBO_WINDOW_S);
  });
});

describe("nearMissCheck — arm/confirm", () => {
  it("arms a fast close pass without awarding", () => {
    const res = pass(null, 0);
    expect(res.award).toBe(false);
    expect(res.pair.armedAt).toBe(0);
  });

  it("awards only after 0.4s AND separation from the rival", () => {
    const res = pass(null, 0); // arm
    const early = pass(res.pair, 0.25, { dist: 6 }); // separated, too soon
    expect(early.award).toBe(false);
    expect(early.pair.armedAt).toBe(0); // still armed
    const stillClose = pass(res.pair, 0.6, { dist: 2.5 }); // 0.6s but never separated
    expect(stillClose.award).toBe(false);
    const done = pass(res.pair, 0.8, { dist: 7 }); // confirmed + separated
    expect(done.award).toBe(true);
    expect(done.points).toBe(100);
    expect(done.pair.armedAt).toBe(null); // one award per arm
    expect(done.pair.lastAward).toBe(0.8);
  });

  it("never arms on a slow pass below the speed floor", () => {
    const res = pass(null, 0, { my: 15, rival: 12 });
    expect(res.pair.armedAt).toBe(null);
    expect(pass(res.pair, 1, { dist: 8, my: 15, rival: 12 }).award).toBe(false);
  });

  it("needs BOTH speeds over the floor, strictly", () => {
    // Rival exactly at the floor: no arm.
    expect(pass(null, 0, { rival: 20 }).pair.armedAt).toBe(null);
    // Player exactly at the floor: no arm.
    expect(pass(null, 0, { my: 20 }).pair.armedAt).toBe(null);
  });

  it("distance exactly at the threshold is not a proximity", () => {
    expect(pass(null, 0, { dist: 3.2 }).pair.armedAt).toBe(null);
    expect(pass(null, 0, { dist: 3.19 }).pair.armedAt).not.toBe(null);
  });

  it("contact cancels an armed candidate for good", () => {
    const res = pass(null, 0); // arm
    const bump = pass(res.pair, 0.2, { colliding: true });
    expect(bump.award).toBe(false);
    expect(bump.pair.armedAt).toBe(null);
    // Separating later must not resurrect the dead candidate.
    expect(pass(bump.pair, 0.7, { dist: 8 }).award).toBe(false);
  });

  it("a collision at arm time is not a near-miss either", () => {
    const res = pass(null, 0, { colliding: true });
    expect(res.pair.armedAt).toBe(null);
    expect(res.award).toBe(false);
  });

  it("suppresses re-arming against a rival until the 2.5s cooldown elapses", () => {
    const res = pass(null, 0); // arm
    const award = pass(res.pair, 0.5, { dist: 6 }); // award at t=0.5
    expect(award.award).toBe(true);
    // 1.5s later: close and fast again, but cooling down.
    const soon = pass(award.pair, 2.0);
    expect(soon.pair.armedAt).toBe(null);
    expect(pass(soon.pair, 2.6, { dist: 7 }).award).toBe(false);
    // Exactly 2.5s after the award the boundary opens (not < cooldown).
    const again = pass(award.pair, 3.0);
    expect(again.pair.armedAt).toBe(3.0);
    expect(pass(again.pair, 3.5, { dist: 7 }).award).toBe(true);
  });

  it("rejects double-arming: the original arm time wins", () => {
    const res = pass(null, 0); // arm at 0
    pass(res.pair, 0.3); // still close — must NOT refresh armedAt
    expect(res.pair.armedAt).toBe(0);
    // Award at 0.5 only works because arming stayed at t=0 (0.5 − 0 ≥ 0.4).
    expect(pass(res.pair, 0.5, { dist: 6 }).award).toBe(true);
  });

  it("is a no-op when speeds drop while merely close and unarmed", () => {
    const res = pass(null, 0, { my: 10, rival: 8 }); // too slow to arm
    expect(res.pair.armedAt).toBe(null);
    expect(pass(res.pair, 2, { my: 10, rival: 8 }).award).toBe(false);
  });

  it("scales the payout by the multiplier", () => {
    const res = pass(null, 0, { mult: 2 });
    expect(pass(res.pair, 0.5, { dist: 6, mult: 2 }).points).toBe(200);
  });

  it("mutates the caller's pair in place and keeps it JSON-plain", () => {
    // lastAward far back so no cooldown is live at now = 1.
    const pair: NearMissPair = { armedAt: null, lastAward: -1000 };
    const res = pass(pair, 1);
    expect(res.pair).toBe(pair);
    expect(res.pair.armedAt).toBe(1);
    const round = JSON.parse(JSON.stringify(pair)) as NearMissPair;
    expect(round).toEqual(pair);
  });
});

describe("applyNearMiss — state integration", () => {
  it("arms, awards into state.score, and grows the combo as a discrete event", () => {
    const s = createScoreState();
    expect(applyNearMiss(2.5, 30, 28, false, "r1", 0, s).award).toBe(false);
    const res = applyNearMiss(6, 30, 28, false, "r1", 0.5, s);
    expect(res.award).toBe(true);
    expect(res.points).toBe(100);
    expect(s.score).toBe(100);
    expect(s.multiplier).toBe(1.5); // discrete event growth
    expect(s.comboTimer).toBe(COMBO_WINDOW_S);
  });

  it("pays with the state's multiplier and stores per-rival state", () => {
    const s = createScoreState();
    awardEvent(100, s); // ×1.5
    expect(applyNearMiss(6, 30, 28, false, "r1", 0.5, s).award).toBe(false); // never armed
    applyNearMiss(2.5, 30, 28, false, "r1", 1.0, s); // arm
    const res = applyNearMiss(6, 30, 28, false, "r1", 1.5, s);
    expect(res.points).toBe(150); // 100 × 1.5, pre-growth
    expect(s.multiplier).toBe(2);
    // Cooldown lives per rival inside the state.
    expect(applyNearMiss(2.5, 30, 28, false, "r1", 2.0, s).award).toBe(false);
    expect(s.pairs.r1.armedAt).toBe(null);
  });
});

describe("isPerfectStart", () => {
  it("accepts the closed window [GO−0.40, GO+0.05]", () => {
    expect(isPerfectStart(-0.4)).toBe(true); // window opens
    expect(isPerfectStart(0)).toBe(true); // on GO
    expect(isPerfectStart(0.05)).toBe(true); // window closes
  });

  it("rejects jumping the gun or being late", () => {
    expect(isPerfectStart(-0.41)).toBe(false);
    expect(isPerfectStart(-2)).toBe(false);
    expect(isPerfectStart(0.06)).toBe(false);
    expect(isPerfectStart(1)).toBe(false);
  });
});

describe("formatGap", () => {
  it("formats zero", () => {
    expect(formatGap(0)).toBe("+0.00s");
  });

  it("formats sub-second gaps", () => {
    expect(formatGap(0.84)).toBe("+0.84s");
    expect(formatGap(0.1)).toBe("+0.10s");
  });

  it("truncates to hundredths like formatRaceTime truncates tenths", () => {
    expect(formatGap(1.999)).toBe("+1.99s"); // never rounds up
    expect(formatGap(9.999)).toBe("+9.99s");
  });

  it("formats larger gaps as plain seconds", () => {
    expect(formatGap(9.99)).toBe("+9.99s");
    expect(formatGap(83.417)).toBe("+83.41s");
  });

  it("gives DNF-ish inputs the em-dash", () => {
    expect(formatGap(-0.01)).toBe("—");
    expect(formatGap(NaN)).toBe("—");
    expect(formatGap(Infinity)).toBe("—");
  });
});

describe("medalFor", () => {
  const times = { gold: 60, silver: 75, bronze: 90 };

  it("awards gold at or under the gold target", () => {
    expect(medalFor(60, times)).toBe("gold"); // exactly at target counts
    expect(medalFor(59.9, times)).toBe("gold");
  });

  it("awards silver in the silver band", () => {
    expect(medalFor(60.01, times)).toBe("silver");
    expect(medalFor(75, times)).toBe("silver"); // exactly at target counts
  });

  it("awards bronze in the bronze band", () => {
    expect(medalFor(75.01, times)).toBe("bronze");
    expect(medalFor(90, times)).toBe("bronze"); // exactly at target counts
  });

  it("gives nothing over the bronze target", () => {
    expect(medalFor(90.01, times)).toBe(null);
    expect(medalFor(120, times)).toBe(null);
  });
});

describe("nextStreak", () => {
  it("starts a streak of 1 on the first ever race", () => {
    expect(nextStreak(null, "2026-10-03")).toBe(1);
  });

  it("leaves the count unchanged on a same-day repeat", () => {
    expect(nextStreak({ last: "2026-10-03", count: 4 }, "2026-10-03")).toBe(4);
  });

  it("extends by one when the last race was yesterday", () => {
    expect(nextStreak({ last: "2026-10-02", count: 4 }, "2026-10-03")).toBe(5);
  });

  it("resets to 1 when the last race was two days ago", () => {
    expect(nextStreak({ last: "2026-10-01", count: 9 }, "2026-10-03")).toBe(1);
  });

  it("handles month, year and leap-day boundaries as one day", () => {
    expect(nextStreak({ last: "2025-12-31", count: 2 }, "2026-01-01")).toBe(3);
    expect(nextStreak({ last: "2024-02-29", count: 2 }, "2024-03-01")).toBe(3);
    expect(nextStreak({ last: "2026-02-28", count: 2 }, "2026-03-01")).toBe(3);
  });

  it("resets rather than crashing on a backwards/malformed last date", () => {
    expect(nextStreak({ last: "2026-10-05", count: 3 }, "2026-10-03")).toBe(1);
  });
});

describe("todayString", () => {
  it("formats a local Date as zero-padded YYYY-MM-DD", () => {
    expect(todayString(new Date(2026, 9, 3))).toBe("2026-10-03");
    expect(todayString(new Date(2026, 0, 7))).toBe("2026-01-07");
  });
});

describe("ScoreState serializability", () => {
  it("survives a JSON round-trip with its combo/drift/pair state intact", () => {
    const s = createScoreState();
    awardEvent(100, s);
    drift(0.5, s);
    applyNearMiss(2.5, 30, 28, false, "r1", 0, s);
    const round = JSON.parse(JSON.stringify(s)) as ScoreState;
    expect(round).toEqual(s);
    expect(round.multiplier).toBe(1.5);
    expect(round.pairs.r1.armedAt).toBe(0);
  });
});
