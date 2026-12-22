import { describe, it, expect } from 'vitest';
import {
  deriveHudData,
  writeHudData,
  emptyHudSnapshot,
  formatRunTimer,
  formatDurabilityPips,
  deriveGhostBar,
  deriveTicker,
  emptyGhostBarState,
  type HudRawInput,
} from '../../src/ui/hud';
import {
  COMBO_WINDOW_MS,
  GHOST_DELAY_MS,
  GHOST_DRAIN_MS,
  HUD_LOW_HP_FRACTION,
  TICKER_CHASE_FRACTION,
  TICKER_MIN_STEP,
} from '../../src/data/hud';

/** Fresh raw input per call — tests are not perf paths, clarity wins. */
function rawInput(over: Partial<HudRawInput> = {}): HudRawInput {
  return {
    hp: 100,
    maxHp: 100,
    waveIndex: 0,
    wavesTotal: 3,
    enemiesTotal: 2,
    enemiesDowned: 0,
    score: 0,
    comboActive: false,
    comboHits: 0,
    comboTier: 0,
    comboWindowRemainingMs: 0,
    weapon: null,
    durability: null,
    weaponMaxDurability: null,
    runMs: 0,
    visible: true,
    dim: false,
    ...over,
  };
}

describe('hudData — hp fraction + low-HP flag', () => {
  it('full health → fraction 1, no danger', () => {
    const s = deriveHudData(rawInput({ hp: 100, maxHp: 100 }));
    expect(s.hpFraction).toBe(1);
    expect(s.lowHp).toBe(false);
  });

  it('40% health shows 40% (fraction 0.4)', () => {
    const s = deriveHudData(rawInput({ hp: 40, maxHp: 100 }));
    expect(s.hpFraction).toBeCloseTo(0.4, 6);
  });

  it('danger flips on at or below the tunable threshold (matches vignette)', () => {
    // Threshold is VIGNETTE_HP_FRACTION (0.4) and the comparison is <=, so
    // the HUD danger state and the render vignette agree at the boundary.
    expect(HUD_LOW_HP_FRACTION).toBeGreaterThan(0);
    expect(HUD_LOW_HP_FRACTION).toBeLessThan(1);
    const at = deriveHudData(rawInput({ hp: HUD_LOW_HP_FRACTION * 100, maxHp: 100 }));
    expect(at.lowHp).toBe(true);
    const above = deriveHudData(rawInput({ hp: HUD_LOW_HP_FRACTION * 100 + 1, maxHp: 100 }));
    expect(above.lowHp).toBe(false);
    const below = deriveHudData(rawInput({ hp: HUD_LOW_HP_FRACTION * 100 - 1, maxHp: 100 }));
    expect(below.lowHp).toBe(true);
  });

  it('clamps overkill and overheal into 0..1', () => {
    expect(deriveHudData(rawInput({ hp: -5, maxHp: 100 })).hpFraction).toBe(0);
    expect(deriveHudData(rawInput({ hp: 120, maxHp: 100 })).hpFraction).toBe(1);
  });

  it('zero maxHp → fraction 0 (no divide-by-zero)', () => {
    const s = deriveHudData(rawInput({ hp: 50, maxHp: 0 }));
    expect(s.hpFraction).toBe(0);
  });

  it('non-integer hp divides by the state maxHp', () => {
    const s = deriveHudData(rawInput({ hp: 7, maxHp: 160 }));
    expect(s.hpFraction).toBeCloseTo(7 / 160, 6);
    expect(s.lowHp).toBe(true);
  });
});

describe('hudData — enemies alive', () => {
  it('alive = total − downed', () => {
    const s = deriveHudData(rawInput({ enemiesTotal: 4, enemiesDowned: 1 }));
    expect(s.enemiesAlive).toBe(3);
  });

  it('all downed → 0', () => {
    const s = deriveHudData(rawInput({ enemiesTotal: 2, enemiesDowned: 2 }));
    expect(s.enemiesAlive).toBe(0);
  });

  it('never negative', () => {
    const s = deriveHudData(rawInput({ enemiesTotal: 1, enemiesDowned: 3 }));
    expect(s.enemiesAlive).toBe(0);
  });
});

describe('hudData — wave fields', () => {
  it('0-based index maps to 1-based wave number of total', () => {
    const s = deriveHudData(rawInput({ waveIndex: 1, wavesTotal: 3 }));
    expect(s.showWave).toBe(true);
    expect(s.waveNumber).toBe(2);
    expect(s.wavesTotal).toBe(3);
  });

  it('negative waveIndex hides the wave widget (tutorial)', () => {
    const s = deriveHudData(rawInput({ waveIndex: -1, wavesTotal: 3 }));
    expect(s.showWave).toBe(false);
  });
});

describe('hudData — combo fields + window total', () => {
  it('passes active chain fields through', () => {
    const s = deriveHudData(
      rawInput({ comboActive: true, comboHits: 4, comboTier: 3, comboWindowRemainingMs: 900 }),
    );
    expect(s.comboActive).toBe(true);
    expect(s.comboHits).toBe(4);
    expect(s.comboTier).toBe(3);
    expect(s.comboWindowRemainingMs).toBe(900);
  });

  it('inactive chain keeps stale hits for the "lost ×N" presentation', () => {
    const s = deriveHudData(rawInput({ comboActive: false, comboHits: 4, comboTier: 0 }));
    expect(s.comboActive).toBe(false);
    expect(s.comboHits).toBe(4);
  });

  it('fills comboWindowTotalMs from the tuning constant', () => {
    expect(deriveHudData(rawInput()).comboWindowTotalMs).toBe(COMBO_WINDOW_MS);
  });
});

describe('hudData — run timer formatting (mm:ss)', () => {
  it('zero-pads seconds and minutes', () => {
    expect(formatRunTimer(0)).toBe('00:00');
    expect(formatRunTimer(1_000)).toBe('00:01');
    expect(formatRunTimer(65_000)).toBe('01:05');
    expect(formatRunTimer(9_590_000)).toBe('159:50'); // 9590 s
  });

  it('floors partial seconds', () => {
    expect(formatRunTimer(1_999)).toBe('00:01');
    expect(formatRunTimer(59_999)).toBe('00:59');
  });

  it('minutes roll past 59 like the results overlay', () => {
    expect(formatRunTimer(3_600_000)).toBe('60:00');
  });

  it('negative input clamps to 00:00', () => {
    expect(formatRunTimer(-5)).toBe('00:00');
  });
});

describe('hudData — durability pips', () => {
  it('renders filled + empty pips', () => {
    expect(formatDurabilityPips(4, 6)).toBe('◆◆◆◆◇◇');
    expect(formatDurabilityPips(0, 2)).toBe('◇◇');
    expect(formatDurabilityPips(2, 2)).toBe('◆◆');
  });

  it('clamps out-of-range durability', () => {
    expect(formatDurabilityPips(9, 4)).toBe('◆◆◆◆');
    expect(formatDurabilityPips(-1, 4)).toBe('◇◇◇◇');
  });

  it('non-breaking weapons (max 0) render nothing', () => {
    expect(formatDurabilityPips(3, 0)).toBe('');
  });
});

describe('hudData — writeHudData / deriveHudData equivalence', () => {
  it('in-place write matches the pure derivation exactly', () => {
    const raw = rawInput({
      hp: 37,
      maxHp: 160,
      waveIndex: 2,
      score: 1046,
      comboActive: true,
      comboHits: 5,
      comboTier: 4,
      comboWindowRemainingMs: 1200,
      weapon: 'staff',
      durability: 4,
      weaponMaxDurability: 6,
      runMs: 73_000,
      visible: true,
      dim: true,
    });
    const pure = deriveHudData(raw);
    const out = emptyHudSnapshot();
    writeHudData(out, raw);
    expect(out).toEqual(pure);
  });

  it('emptyHudSnapshot is the hidden zeroed baseline', () => {
    const s = emptyHudSnapshot();
    expect(s.visible).toBe(false);
    expect(s.hpFraction).toBe(0);
    expect(s.weapon).toBeNull();
    expect(s.score).toBe(0);
  });
});

describe('deriveGhostBar — state machine [aaa-ui-polish D5]', () => {
  // One shared timeline: a 100 → 70 hit lands at HIT_MS.
  const HIT_MS = 1_000;
  const DELAY_END = HIT_MS + GHOST_DELAY_MS;
  const DRAIN_END = DELAY_END + GHOST_DRAIN_MS;

  /** Warm to full health, then take the 100 → 70 hit at HIT_MS. */
  function damaged(state: ReturnType<typeof emptyGhostBarState>): void {
    deriveGhostBar(state, 1, HIT_MS - 16, false);
    deriveGhostBar(state, 0.7, HIT_MS, false);
  }

  it('fresh state is idle: no ghost at any fraction', () => {
    expect(deriveGhostBar(emptyGhostBarState(), 1, 0, false)).toBe(0);
    // A fresh state's first read at a partial fraction counts as healing
    // (lastHpFraction starts at 0), so startup never spawns a ghost.
    expect(deriveGhostBar(emptyGhostBarState(), 0.63, 0, false)).toBe(0);
  });

  it('damage enters the delay phase: ghost holds the pre-damage fraction', () => {
    const g = emptyGhostBarState();
    damaged(g);
    // 100 → 70: ghost snaps to 1.0 immediately and holds for GHOST_DELAY_MS.
    expect(g.ghostFraction).toBe(1);
    expect(g.ghostDelayUntilMs).toBe(DELAY_END);
    expect(g.targetFraction).toBe(0.7);
    expect(deriveGhostBar(g, 0.7, DELAY_END - 1, false)).toBe(1);
  });

  it('after the delay the ghost drains linearly toward the captured fraction', () => {
    const g = emptyGhostBarState();
    damaged(g);
    // Quarter point of the drain: 1.0 → 0.7.
    const quarter = deriveGhostBar(g, 0.7, DELAY_END + GHOST_DRAIN_MS * 0.25, false);
    expect(quarter).toBeCloseTo(1.0 + (0.7 - 1.0) * 0.25, 6);
    // Halfway: exactly between pre-damage and target.
    const half = deriveGhostBar(g, 0.7, DELAY_END + GHOST_DRAIN_MS * 0.5, false);
    expect(half).toBeCloseTo(0.85, 6);
  });

  it('reaching the target idles the ghost (and it stays idle)', () => {
    const g = emptyGhostBarState();
    damaged(g);
    expect(deriveGhostBar(g, 0.7, DRAIN_END, false)).toBe(0);
    expect(g.ghostFraction).toBe(0);
    expect(deriveGhostBar(g, 0.7, DRAIN_END + 5_000, false)).toBe(0);
  });

  it('healing snaps: the fill moves and no ghost trails a gain', () => {
    const g = emptyGhostBarState();
    damaged(g);
    deriveGhostBar(g, 0.9, HIT_MS + 100, false); // healed mid-delay
    expect(g.ghostFraction).toBe(0);
    expect(deriveGhostBar(g, 0.9, DRAIN_END + 1_000, false)).toBe(0);
  });

  it('a bigger hit mid-drain re-snaps the ghost to the higher pre-damage fraction', () => {
    const g = emptyGhostBarState();
    damaged(g);
    const midDrainMs = DELAY_END + GHOST_DRAIN_MS * 0.5;
    expect(deriveGhostBar(g, 0.7, midDrainMs, false)).toBeCloseTo(0.85, 6); // mid-drain
    // Bigger hit 70 → 30 while draining: ghost re-snaps UP to 1.0 (the
    // higher pre-damage fraction) with a fresh delay, never jumps down.
    const hit2Ms = midDrainMs + 16;
    expect(deriveGhostBar(g, 0.3, hit2Ms, false)).toBe(1);
    expect(g.ghostFraction).toBe(1);
    expect(g.ghostDelayUntilMs).toBe(hit2Ms + GHOST_DELAY_MS);
    expect(deriveGhostBar(g, 0.3, hit2Ms + GHOST_DELAY_MS - 1, false)).toBe(1);
    // …and drains to the NEW target.
    expect(deriveGhostBar(g, 0.3, hit2Ms + GHOST_DELAY_MS + GHOST_DRAIN_MS, false)).toBe(0);
  });

  it('a smaller hit mid-drain keeps the higher ghost already in flight', () => {
    const g = emptyGhostBarState();
    deriveGhostBar(g, 1, HIT_MS - 16, false);
    deriveGhostBar(g, 0.5, HIT_MS, false); // pre-damage 1.0, target 0.5
    const midDrainMs = DELAY_END + GHOST_DRAIN_MS * 0.5;
    deriveGhostBar(g, 0.5, midDrainMs, false);
    // 50 → 40: pre-damage 0.5 < ghost start 1.0 → ghost stays at 1.0.
    const hit2Ms = midDrainMs + 16;
    expect(deriveGhostBar(g, 0.4, hit2Ms, false)).toBe(1);
    expect(g.ghostFraction).toBe(1);
    expect(g.targetFraction).toBe(0.4);
  });

  it('same-fraction frames do not restart the delay (drain continues)', () => {
    const stepped = emptyGhostBarState();
    const jumped = emptyGhostBarState();
    damaged(stepped);
    damaged(jumped);
    // Machine `stepped` ticks frame-by-frame at constant hp through the
    // delay and into the drain; machine `jumped` sleeps until the same
    // instant in one call. Identical results ⇒ intermediate frames at an
    // unchanged hp never re-arm the delay.
    const probeMs = DELAY_END + GHOST_DRAIN_MS * 0.6;
    for (let t = HIT_MS; t <= probeMs; t += 16.667) {
      deriveGhostBar(stepped, 0.7, t, false);
    }
    expect(deriveGhostBar(stepped, 0.7, probeMs, false)).toBe(
      deriveGhostBar(jumped, 0.7, probeMs, false),
    );
  });

  it('frozen runMs (pause) freezes the drain exactly where it is', () => {
    const g = emptyGhostBarState();
    damaged(g);
    const frozenMs = DELAY_END + GHOST_DRAIN_MS * 0.5;
    const a = deriveGhostBar(g, 0.7, frozenMs, false);
    const b = deriveGhostBar(g, 0.7, frozenMs, false);
    expect(a).toBe(b);
    expect(a).toBeCloseTo(0.85, 6);
  });

  it('reduced-motion skip input: no ghost ever, state stays idle', () => {
    const g = emptyGhostBarState();
    expect(deriveGhostBar(g, 1, HIT_MS, true)).toBe(0);
    expect(deriveGhostBar(g, 0.7, HIT_MS + 1, true)).toBe(0); // damage — skipped
    expect(deriveGhostBar(g, 0.7, DRAIN_END + 1_000, true)).toBe(0);
    expect(g.ghostFraction).toBe(0);
    expect(g.ghostDelayUntilMs).toBe(0);
    // Turning reduced motion back off resumes from a clean idle.
    expect(deriveGhostBar(g, 0.7, DRAIN_END + 2_000, false)).toBe(0);
  });
});

describe('deriveTicker — bounded chase [aaa-ui-polish D6]', () => {
  it('settled display equals the actual value exactly', () => {
    expect(deriveTicker(1_234, 1_234)).toBe(1_234);
    expect(deriveTicker(0, 0)).toBe(0);
  });

  it('chases a big award with a bounded step, never exceeding the actual', () => {
    const next = deriveTicker(0, 1_000);
    expect(next).toBe(Math.min(1_000, Math.ceil(1_000 * TICKER_CHASE_FRACTION)));
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThanOrEqual(1_000);
  });

  it('floors the tail with TICKER_MIN_STEP so small awards still land', () => {
    expect(deriveTicker(999, 1_000)).toBe(1_000); // ceil(1 * 0.2) = 1
    expect(deriveTicker(998, 1_000)).toBe(999); // ceil(2 * 0.2) = 1
    expect(deriveTicker(0, 1)).toBe(1); // a +1 award converges immediately
    expect(TICKER_MIN_STEP).toBeGreaterThanOrEqual(1);
  });

  it('run restart converges DOWNWARD instantly (never displays more than actual)', () => {
    expect(deriveTicker(2_064, 0)).toBe(0);
    expect(deriveTicker(500, 120)).toBe(120);
  });

  it('repeated application is monotone, bounded, and lands exactly', () => {
    const target = 1_234;
    let displayed = 0;
    let frames = 0;
    while (displayed !== target && frames < 10_000) {
      const next = deriveTicker(displayed, target);
      expect(next).toBeGreaterThan(displayed);
      expect(next).toBeLessThanOrEqual(target);
      displayed = next;
      frames++;
    }
    expect(displayed).toBe(target);
    // Geometric chase: a full-run-size gap settles well inside a second.
    expect(frames).toBeLessThan(60);
  });

  it('follows a rising score through multiple awards', () => {
    let displayed = 0;
    for (const award of [266, 532, 1_066]) {
      while (displayed !== award) displayed = deriveTicker(displayed, award);
      expect(displayed).toBe(award);
    }
  });
});
