/**
 * SFX admission state machine [ui-ux-overhaul 10.1; audio-feedback spec].
 * Node has no AudioContext (and none is faked): these tests cover the PURE
 * half of src/ui/sfx.ts — mute short-circuit ordering, the hover throttle
 * window, the voice-budget cap with lazy expiry, and heartbeat edge
 * idempotence — plus the guarded no-op behavior of the controller when no
 * audio system exists.
 */
import { describe, expect, it } from 'vitest';

import { SfxController, SfxState, hitTickHz } from '../../src/ui/sfx';
import { SFX_HOVER_THROTTLE_MS, SFX_VOICE_CAP } from '../../src/data/hud';

describe('SfxState', () => {
  it('starts unmuted and flips cleanly', () => {
    const s = new SfxState();
    expect(s.isMuted).toBe(false);
    s.setMuted(true);
    expect(s.isMuted).toBe(true);
    s.setMuted(false);
    expect(s.isMuted).toBe(false);
  });

  it('mute short-circuits hover BEFORE the throttle (no state consumed)', () => {
    const s = new SfxState();
    expect(s.admitHover(1000)).toBe('played');
    s.setMuted(true);
    // Inside what would have been the throttle window — muted wins first.
    expect(s.admitHover(1000 + SFX_HOVER_THROTTLE_MS - 1)).toBe('muted');
    s.setMuted(false);
    // The MUTED refusal left no throttle trace: at the moment where a
    // recorded refusal would still throttle (refusal time + window − 1),
    // only the ORIGINAL t=1000 admission governs and the hover plays.
    expect(s.admitHover(1000 + SFX_HOVER_THROTTLE_MS - 1 + SFX_HOVER_THROTTLE_MS - 1)).toBe(
      'played',
    );
  });

  it('throttles hovers inside the window and admits after it', () => {
    const s = new SfxState();
    expect(s.admitHover(0)).toBe('played');
    expect(s.admitHover(SFX_HOVER_THROTTLE_MS - 1)).toBe('throttled');
    expect(s.admitHover(SFX_HOVER_THROTTLE_MS)).toBe('played');
  });

  it('mute short-circuits voices BEFORE the budget (no slots consumed)', () => {
    const s = new SfxState();
    s.setMuted(true);
    // Refused while muted — none of these may occupy budget slots.
    for (let i = 0; i < SFX_VOICE_CAP; i++) {
      expect(s.admitVoice(0, 60_000)).toBe('muted');
    }
    s.setMuted(false);
    // A full budget is still available after unmuting.
    for (let i = 0; i < SFX_VOICE_CAP; i++) {
      expect(s.admitVoice(0, 60_000)).toBe('played');
    }
    expect(s.admitVoice(0, 60_000)).toBe('capped');
  });

  it('refuses voices at the cap and recovers as they expire (lazy sweep)', () => {
    const s = new SfxState();
    for (let i = 0; i < SFX_VOICE_CAP; i++) {
      expect(s.admitVoice(1000, 500)).toBe('played');
    }
    expect(s.admitVoice(1200, 100)).toBe('capped');
    // At t=1500 the first batch (ends 1500) has expired — every slot freed.
    // Sixteen fresh voices fit again, then the cap refuses the 17th.
    for (let i = 0; i < SFX_VOICE_CAP; i++) {
      expect(s.admitVoice(1500, 100)).toBe('played');
    }
    expect(s.admitVoice(1500, 100)).toBe('capped');
    // At t=4000 everything expired — the budget is fully available again.
    for (let i = 0; i < SFX_VOICE_CAP; i++) {
      expect(s.admitVoice(4000, 100)).toBe('played');
    }
    expect(s.admitVoice(4000, 100)).toBe('capped');
  });

  it('heartbeat start/stop are idempotent rising/falling edges', () => {
    const s = new SfxState();
    expect(s.isHeartbeatWanted).toBe(false);
    expect(s.heartbeatStart()).toBe(true);
    expect(s.isHeartbeatWanted).toBe(true);
    expect(s.heartbeatStart()).toBe(false); // repeat start — no new edge
    expect(s.heartbeatStop()).toBe(true);
    expect(s.isHeartbeatWanted).toBe(false);
    expect(s.heartbeatStop()).toBe(false); // repeat stop — no new edge
  });
});

describe('hitTickHz tier mapping', () => {
  it('maps tiers 0..4 to ascending minor-third steps from 330 Hz', () => {
    expect(hitTickHz(0)).toBeCloseTo(330, 0);
    expect(hitTickHz(1)).toBeCloseTo(330 * Math.pow(2, 3 / 12), 0); // ~392
    expect(hitTickHz(2)).toBeCloseTo(330 * Math.pow(2, 6 / 12), 0); // ~466
    expect(hitTickHz(3)).toBeCloseTo(330 * Math.pow(2, 9 / 12), 0); // ~554
    expect(hitTickHz(4)).toBeCloseTo(330 * Math.pow(2, 12 / 12), 0); // 659
  });

  it('clamps out-of-range tiers', () => {
    expect(hitTickHz(-3)).toBe(hitTickHz(0));
    expect(hitTickHz(9)).toBe(hitTickHz(4));
  });

  it('each tier sounds strictly higher than the previous', () => {
    for (let tier = 1; tier <= 4; tier++) {
      expect(hitTickHz(tier)).toBeGreaterThan(hitTickHz(tier - 1));
    }
  });
});

describe('SfxController without an AudioContext (node)', () => {
  it('every patch is a contained no-op before any gesture/context', () => {
    const controller = new SfxController();
    expect(() => {
      controller.click();
      controller.hover();
      controller.hitTick(2);
      controller.koSting();
      controller.hurtThud();
      controller.heartbeatStart();
      controller.heartbeatStop();
      controller.banner();
      controller.stepSuccess();
      controller.newBest();
      controller.setMuted(true);
      controller.setMuted(false);
    }).not.toThrow();
    expect(controller.muted).toBe(false);
  });

  it('the gesture listener swallows audio-system failure (no AudioContext here)', () => {
    const controller = new SfxController();
    expect(() => {
      const target = new EventTarget();
      controller.initGestureListener(target);
      // Repeat init is idempotent — still only the first listener exists.
      controller.initGestureListener(new EventTarget());
      // Fire the gesture: ensureContext() hits `new AudioContext()` —
      // undefined in node — and must contain the ReferenceError.
      target.dispatchEvent(new Event('pointerdown'));
    }).not.toThrow();
    // Still fully usable (silent) afterwards.
    expect(() => controller.click()).not.toThrow();
    controller.dispose();
  });

  it('dispose is safe to call repeatedly', () => {
    const controller = new SfxController();
    controller.dispose();
    expect(() => controller.dispose()).not.toThrow();
  });
});
