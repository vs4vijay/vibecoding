/**
 * Procedural WebAudio SFX layer [ui-ux-overhaul D7; audio-feedback spec].
 *
 * No audio assets: every sound is a short synthesized envelope (oscillator
 * or filtered noise) scheduled on a lazily-created AudioContext. Design
 * contract (D7 + autoplay-policy-safety spec):
 *  - The AudioContext is created only on the first user gesture (pointer or
 *    key); before that every patch is a silent no-op — never throws, never
 *    logs.
 *  - Every public call is guarded: muted or context-less → no-op, and any
 *    audio-system failure is contained so gameplay continues unaffected.
 *  - A voice budget (SFX_VOICE_CAP) refuses new voices beyond the cap; the
 *    budget sweeps expired voices by scheduled END TIME, so a suspended or
 *    failed context (whose `onended` never fires) can never wedge it shut.
 *  - `setMuted` short-circuits admission (zero new scheduling) AND zeroes a
 *    master gain, so even already-scheduled tails produce no sound.
 *  - The module NEVER reads the sim's seeded RNG or sim clock (it uses
 *    `performance.now()` and the AudioContext clock only), so the
 *    determinism suite is unaffected.
 *
 * Two layers:
 *  - `SfxState` — the pure admission/heartbeat state machine (mute ordering,
 *    hover throttle, voice budget, heartbeat edges). Node-testable: no DOM,
 *    no WebAudio, clocks injected as arguments.
 *  - `SfxController` — the WebAudio side: gesture listener, context + master
 *    gain lifecycle, patch scheduling. Without a context every patch is a
 *    no-op, so constructing/calling it in node is safe too.
 *
 * Patch tunables live in the PATCHES table below (one documented site —
 * data/hud.ts carries the shared gains/caps this layer reads).
 */

import { SFX_GAINS, SFX_HOVER_THROTTLE_MS, SFX_VOICE_CAP } from '../data/hud';
import { mulberry32 } from '../core/rng';

// ---------------------------------------------------------------------------
// Patch tunables — the single site for every synthesis number [D7]
// ---------------------------------------------------------------------------

/**
 * Hit-tick pitch mapping: combo tier (0 = base chain hit … 4 = peak tier,
 * as `comboState().tier` indexes COMBO_CHAIN_POINTS) → ascending minor-third
 * steps from a 330 Hz base:
 *
 *   tier:  0     1     2     3     4
 *   Hz:    330   392   466   554   659    (330 × 2^(3·tier/12))
 */
const HIT_TICK_BASE_HZ = 330;
/** Semitone steps per combo tier (3 = minor third). */
const HIT_TICK_SEMITONES_PER_TIER = 3;
/** Highest tier the mapping indexes (== COMBO_CHAIN_POINTS.length − 1). */
const HIT_TICK_MAX_TIER = 4;

/** Heartbeat lub-dub period; the dub follows the lub by the delay below. */
const HEARTBEAT_PERIOD_MS = 1000;
const HEARTBEAT_DUB_DELAY_MS = 140;
/** Length of the shared white-noise buffer (banner whoosh source). */
const NOISE_BUFFER_SEC = 0.5;
/** Fixed seed for the noise buffer — deterministic, never Math.random. */
const NOISE_SEED = 0x5f3759df;

/** One synthesized voice inside a patch: a swept oscillator, or ('noise') a
 *  band-pass-swept white-noise grain (fromHz/toHz = filter sweep). */
interface TonePatch {
  readonly source: OscillatorType | 'noise';
  readonly fromHz: number;
  readonly toHz: number;
  readonly delayMs: number;
  readonly ms: number;
}

type PatchName = keyof typeof SFX_GAINS;

const PATCHES: Record<PatchName, readonly TonePatch[]> = {
  // UI click: short high blip.
  click: [{ source: 'square', fromHz: 880, toHz: 660, delayMs: 0, ms: 40 }],
  // UI hover: softer, quieter blip (gain already ½ of click via SFX_GAINS).
  hover: [{ source: 'triangle', fromHz: 520, toHz: 480, delayMs: 0, ms: 30 }],
  // Hit confirm: flat-ish percussive square tick; pitch comes from the tier
  // (see hitTickHz) with a slight drop for attack.
  hitTick: [{ source: 'square', fromHz: HIT_TICK_BASE_HZ, toHz: 0, delayMs: 0, ms: 45 }],
  // KO: heavier two-tone descending sting (fifth + octave below, staggered).
  koSting: [
    { source: 'sawtooth', fromHz: 392, toHz: 147, delayMs: 0, ms: 300 },
    { source: 'sine', fromHz: 196, toHz: 74, delayMs: 50, ms: 280 },
  ],
  // Player hurt: low sine thump.
  hurtThud: [{ source: 'sine', fromHz: 95, toHz: 45, delayMs: 0, ms: 130 }],
  // Heartbeat: lub-dub pair scheduled once per period by the pump loop.
  heartbeat: [
    { source: 'sine', fromHz: 64, toHz: 40, delayMs: 0, ms: 110 },
    { source: 'sine', fromHz: 58, toHz: 38, delayMs: HEARTBEAT_DUB_DELAY_MS, ms: 100 },
  ],
  // Wave banner: rising band-passed noise whoosh.
  banner: [{ source: 'noise', fromHz: 300, toHz: 2400, delayMs: 0, ms: 420 }],
  // Tutorial step success: two-note ascending confirm (C5 → G5).
  stepSuccess: [
    { source: 'triangle', fromHz: 523.25, toHz: 523.25, delayMs: 0, ms: 110 },
    { source: 'triangle', fromHz: 783.99, toHz: 783.99, delayMs: 110, ms: 150 },
  ],
  // NEW BEST: short fanfare arpeggio (C5-E5-G5-C6).
  newBest: [
    { source: 'triangle', fromHz: 523.25, toHz: 523.25, delayMs: 0, ms: 95 },
    { source: 'triangle', fromHz: 659.25, toHz: 659.25, delayMs: 95, ms: 95 },
    { source: 'triangle', fromHz: 783.99, toHz: 783.99, delayMs: 190, ms: 95 },
    { source: 'triangle', fromHz: 1046.5, toHz: 1046.5, delayMs: 285, ms: 200 },
  ],
};

/** Combo tier → hit-tick pitch in Hz (clamped to 0..HIT_TICK_MAX_TIER). */
export function hitTickHz(tier: number): number {
  const t = Math.max(0, Math.min(HIT_TICK_MAX_TIER, Math.floor(tier)));
  return HIT_TICK_BASE_HZ * Math.pow(2, (HIT_TICK_SEMITONES_PER_TIER * t) / 12);
}

// ---------------------------------------------------------------------------
// Pure admission/heartbeat state machine (node-testable — no WebAudio)
// ---------------------------------------------------------------------------

export type VoiceAdmission = 'played' | 'muted' | 'capped' | 'throttled';

export class SfxState {
  private muted = false;
  private lastHoverMs = Number.NEGATIVE_INFINITY;
  private heartbeatWanted = false;
  /** Scheduled end times of admitted voices (budget swept lazily). */
  private readonly voiceEndsMs: number[] = [];

  get isMuted(): boolean {
    return this.muted;
  }

  get isHeartbeatWanted(): boolean {
    return this.heartbeatWanted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  /**
   * Hover gate. Mute short-circuits BEFORE the throttle check (muting never
   * consumes nor depends on throttle state); within
   * SFX_HOVER_THROTTLE_MS of the last admitted hover the request is refused
   * without advancing the window.
   */
  admitHover(nowMs: number): VoiceAdmission {
    if (this.muted) return 'muted';
    if (nowMs - this.lastHoverMs < SFX_HOVER_THROTTLE_MS) return 'throttled';
    this.lastHoverMs = nowMs;
    return 'played';
  }

  /**
   * Voice-budget gate. Mute short-circuits before the budget; voices whose
   * scheduled end has passed are swept lazily (no onended dependency); at
   * SFX_VOICE_CAP live voices the new one is refused silently.
   */
  admitVoice(nowMs: number, durationMs: number): VoiceAdmission {
    if (this.muted) return 'muted';
    for (let i = this.voiceEndsMs.length - 1; i >= 0; i--) {
      if (this.voiceEndsMs[i] <= nowMs) this.voiceEndsMs.splice(i, 1);
    }
    if (this.voiceEndsMs.length >= SFX_VOICE_CAP) return 'capped';
    this.voiceEndsMs.push(nowMs + Math.max(0, durationMs));
    return 'played';
  }

  /** Rising edge — true only on the inactive → wanted transition. */
  heartbeatStart(): boolean {
    if (this.heartbeatWanted) return false;
    this.heartbeatWanted = true;
    return true;
  }

  /** Falling edge — true only on the wanted → inactive transition. */
  heartbeatStop(): boolean {
    if (!this.heartbeatWanted) return false;
    this.heartbeatWanted = false;
    return true;
  }
}

// ---------------------------------------------------------------------------
// WebAudio controller
// ---------------------------------------------------------------------------

export class SfxController {
  private readonly state: SfxState;
  private ctx: AudioContext | null = null;
  /** Master gain — zeroed while muted so even scheduled tails are silent. */
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private gestureTarget: EventTarget | null = null;
  private gestureHandler: (() => void) | null = null;
  private heartbeatTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(state: SfxState = new SfxState()) {
    this.state = state;
  }

  get muted(): boolean {
    return this.state.isMuted;
  }

  /**
   * One-time window gesture listener (pointerdown/keydown): creates and
   * resumes the AudioContext per autoplay policy [D7]. Idempotent; removed
   * after the first gesture.
   */
  initGestureListener(target: EventTarget = window): void {
    if (this.gestureHandler !== null) return;
    this.gestureHandler = () => {
      this.removeGestureListener();
      this.ensureContext();
    };
    this.gestureTarget = target;
    target.addEventListener('pointerdown', this.gestureHandler);
    target.addEventListener('keydown', this.gestureHandler);
  }

  setMuted(muted: boolean): void {
    this.state.setMuted(muted);
    const master = this.masterGain;
    if (master !== null) {
      try {
        master.gain.value = muted ? 0 : 1;
      } catch {
        /* contained [D7] */
      }
    }
  }

  // --- Patches (all no-ops while muted or before the first gesture) -------

  click(): void {
    this.playPatch(SFX_GAINS.click, PATCHES.click);
  }

  hover(): void {
    if (this.state.isMuted || this.ctx === null) return;
    if (this.state.admitHover(performance.now()) !== 'played') return;
    this.playPatch(SFX_GAINS.hover, PATCHES.hover);
  }

  /** Hit confirm — `tier` is the combo tier (see hitTickHz for the mapping). */
  hitTick(tier: number): void {
    const hz = hitTickHz(tier);
    const tone: TonePatch = { ...PATCHES.hitTick[0], fromHz: hz, toHz: hz * 0.9 };
    this.playPatch(SFX_GAINS.hitTick, [tone]);
  }

  koSting(): void {
    this.playPatch(SFX_GAINS.koSting, PATCHES.koSting);
  }

  hurtThud(): void {
    this.playPatch(SFX_GAINS.hurtThud, PATCHES.hurtThud);
  }

  /** Low-health loop — rising edge only; beats self-gate while muted. */
  heartbeatStart(): void {
    if (this.state.heartbeatStart() && this.heartbeatTimer === null) {
      this.pumpHeartbeat();
    }
  }

  heartbeatStop(): void {
    if (!this.state.heartbeatStop()) return;
    if (this.heartbeatTimer !== null) {
      clearTimeout(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  banner(): void {
    this.playPatch(SFX_GAINS.banner, PATCHES.banner);
  }

  stepSuccess(): void {
    this.playPatch(SFX_GAINS.stepSuccess, PATCHES.stepSuccess);
  }

  newBest(): void {
    this.playPatch(SFX_GAINS.newBest, PATCHES.newBest);
  }

  /** Tear down listeners, the heartbeat pump and the context. */
  dispose(): void {
    this.removeGestureListener();
    if (this.heartbeatTimer !== null) {
      clearTimeout(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    const ctx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    if (ctx !== null) {
      try {
        void ctx.close().catch(() => {
          /* contained [D7] */
        });
      } catch {
        /* contained [D7] */
      }
    }
  }

  // --- internals ------------------------------------------------------------

  private removeGestureListener(): void {
    if (this.gestureHandler === null || this.gestureTarget === null) return;
    this.gestureTarget.removeEventListener('pointerdown', this.gestureHandler);
    this.gestureTarget.removeEventListener('keydown', this.gestureHandler);
    this.gestureTarget = null;
    this.gestureHandler = null;
  }

  /** Create the context lazily; resume an existing suspended one. Guarded:
   *  any failure leaves ctx null and the layer permanently (silently) off. */
  private ensureContext(): void {
    if (this.ctx !== null) {
      try {
        void this.ctx.resume().catch(() => {
          /* contained [D7] */
        });
      } catch {
        /* contained [D7] */
      }
      return;
    }
    try {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      master.gain.value = this.state.isMuted ? 0 : 1;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = master;
      void ctx.resume().catch(() => {
        /* contained [D7] */
      });
    } catch {
      this.ctx = null;
      this.masterGain = null;
    }
  }

  /** Heartbeat pump: one lub-dub patch per period while wanted. Beats pass
   *  through admitVoice, so a muted layer schedules nothing at all. */
  private pumpHeartbeat(): void {
    this.heartbeatTimer = null;
    if (!this.state.isHeartbeatWanted) return;
    this.playPatch(SFX_GAINS.heartbeat, PATCHES.heartbeat);
    this.heartbeatTimer = setTimeout(() => this.pumpHeartbeat(), HEARTBEAT_PERIOD_MS);
  }

  /**
   * The single scheduling gate: muted → nothing; no context (pre-gesture or
   * failed) → nothing; budget full → nothing. One admission per PATCH (all
   * its tones count as one voice against the cap), then every scheduling
   * failure is contained.
   */
  private playPatch(gainPeak: number, tones: readonly TonePatch[]): void {
    if (this.state.isMuted) return;
    const ctx = this.ctx;
    const master = this.masterGain;
    if (ctx === null || master === null) return;
    let totalMs = 0;
    for (const tone of tones) totalMs = Math.max(totalMs, tone.delayMs + tone.ms);
    if (this.state.admitVoice(performance.now(), totalMs) !== 'played') return;
    try {
      const baseSec = ctx.currentTime;
      for (const tone of tones) this.scheduleTone(ctx, master, baseSec, gainPeak, tone);
    } catch {
      /* contained [D7] — audio failure never affects gameplay */
    }
  }

  private scheduleTone(
    ctx: AudioContext,
    master: GainNode,
    baseSec: number,
    gainPeak: number,
    tone: TonePatch,
  ): void {
    const t0 = baseSec + tone.delayMs / 1000;
    const durSec = Math.max(tone.ms, 1) / 1000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.006, durSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + durSec);
    gain.connect(master);
    if (tone.source === 'noise') {
      const src = ctx.createBufferSource();
      src.buffer = this.ensureNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(Math.max(tone.fromHz, 1), t0);
      filter.frequency.exponentialRampToValueAtTime(Math.max(tone.toHz, 1), t0 + durSec);
      filter.Q.value = 1.2;
      src.connect(filter);
      filter.connect(gain);
      src.start(t0);
      src.stop(t0 + durSec + 0.03);
    } else {
      const osc = ctx.createOscillator();
      osc.type = tone.source;
      osc.frequency.setValueAtTime(Math.max(tone.fromHz, 1), t0);
      if (tone.toHz > 0 && tone.toHz !== tone.fromHz) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(tone.toHz, 1), t0 + durSec);
      }
      osc.connect(gain);
      osc.start(t0);
      osc.stop(t0 + durSec + 0.03);
    }
  }

  /** Shared white-noise grain source for the banner whoosh (built once). */
  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer === null) {
      const len = Math.max(1, Math.floor(ctx.sampleRate * NOISE_BUFFER_SEC));
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      const rng = mulberry32(NOISE_SEED);
      for (let i = 0; i < len; i++) data[i] = rng() * 2 - 1;
      this.noiseBuffer = buffer;
    }
    return this.noiseBuffer;
  }
}
