/**
 * World-anchored score popups [ui-ux-overhaul D5; combat-hud spec] — a
 * pooled DOM layer driven entirely from the render path. The pool is
 * SCORE_POPUP_CAP divs created ONCE in the constructor (display:none while
 * free); spawning never allocates DOM, and a spawn with no free slot steals
 * the OLDEST active popup (oldest-culled [combat-hud spec: popup cap]).
 *
 * Pure module: DOM + theme tokens + data imports only — no three/Rapier.
 * game.ts owns the camera and hands in a projection callback each frame;
 * this layer only stores scalar world anchors on preallocated slot objects
 * and writes compositor-friendly properties (transform + opacity) for
 * active slots. Rise/scale come from the same transform write; under
 * prefers-reduced-motion the rise and scale are skipped and the popup
 * opacity-fades across its whole lifetime (the established reduced-motion
 * contract: degrade transforms to fades).
 */

import { el, injectUIStyles } from './dom';
import { SCORE_POPUP_CAP, SCORE_POPUP_LIFETIME_MS } from '../data/hud';

export type PopupKind = 'named' | 'combo';

/** Projection output scratch — preallocated by the caller, filled in place. */
export interface PopupProjectOut {
  /** Screen px. */
  x: number;
  /** Screen px. */
  y: number;
  /** False when the anchor is behind the camera (popup parked invisible). */
  visible: boolean;
}

export type PopupProjectFn = (x: number, y: number, z: number, out: PopupProjectOut) => void;

/**
 * Popup text [combat-hud spec examples]: named → "REVERSAL +30" (the CSS
 * uppercases the ledger label), combo → "×4 COMBO +266" from the record's
 * chain-hit count. Pure — exported for unit testing.
 */
export function formatPopupText(
  label: string,
  points: number,
  kind: PopupKind,
  comboHits: number,
): string {
  if (kind === 'combo') return `×${comboHits} ${label} +${points}`;
  return `${label} +${points}`;
}

/**
 * World-space lift applied at projection time: anchors are fighter ground
 * positions (feet), so the popup floats at head height above the body.
 * Presentation constant (render-side, like the CSS below), not a gameplay
 * tunable — the gameplay tunables (lifetime, cap) live in data/hud.ts.
 */
const ANCHOR_LIFT_M = 1.5;
/** Total screen-space rise over the lifetime (px), eased out. */
const POPUP_RISE_PX = 56;
/** Lifetime fraction where the full-motion fade-out begins. */
const POPUP_FADE_START = 0.45;
/** Combo escalation: +4% scale per chain hit (capped), full motion only. */
const COMBO_SCALE_PER_HIT = 0.04;
const COMBO_SCALE_HITS_MAX = 8;

interface PopupSlot {
  el: HTMLDivElement;
  active: boolean;
  ageMs: number;
  /** Anchor world position (scalars — no objects allocated per popup). */
  x: number;
  y: number;
  z: number;
  /** Scale multiplier (combo tiers escalate), 1 for named bonuses. */
  scale: number;
}

export class PopupLayer {
  private readonly layer: HTMLDivElement;
  private readonly slots: PopupSlot[] = [];
  private readonly proj: PopupProjectOut = { x: 0, y: 0, visible: false };
  private reducedMotion = false;

  constructor(parent: HTMLElement) {
    injectUIStyles();

    this.layer = el('div', 'lg-popups');
    this.layer.id = 'lg-popups';
    this.layer.dataset.ui = 'popups';

    for (let i = 0; i < SCORE_POPUP_CAP; i++) {
      const elDiv = el('div', 'lg-popup');
      // Free slots are hidden once here; spawn/update only ever flip
      // active slots between display:block and display:none.
      elDiv.style.display = 'none';
      this.layer.appendChild(elDiv);
      this.slots.push({ el: elDiv, active: false, ageMs: 0, x: 0, y: 0, z: 0, scale: 1 });
    }

    parent.appendChild(this.layer);

    // Reduced motion is read once and tracked via change events — the
    // popup layer is the only consumer, so game.ts stays out of it.
    if (typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = mq.matches;
      mq.addEventListener('change', (e) => {
        this.reducedMotion = e.matches;
      });
    }
  }

  /**
   * Spawn one popup at a world anchor. Called from the render path while
   * consuming drained score events; DOM-node count never changes. When all
   * slots are busy the OLDEST active popup is stolen [combat-hud spec:
   * popup cap — only the newest popups up to the cap remain].
   */
  spawn(
    label: string,
    points: number,
    kind: PopupKind,
    comboHits: number,
    x: number,
    y: number,
    z: number,
  ): void {
    const slot = this.claimSlot();
    slot.active = true;
    slot.ageMs = 0;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.scale =
      kind === 'combo'
        ? 1 + Math.min(comboHits, COMBO_SCALE_HITS_MAX) * COMBO_SCALE_PER_HIT
        : 1;
    slot.el.textContent = formatPopupText(label, points, kind, comboHits);
    slot.el.className = kind === 'combo' ? 'lg-popup lg-popup--combo' : 'lg-popup lg-popup--named';
    slot.el.style.display = 'block';
  }

  /**
   * Age + project every active popup for one rendered frame. `dtMs` may be
   * 0 (paused/frozen): popups stay visible and keep tracking the camera but
   * do not age — matching the HUD run-timer freeze contract.
   */
  update(dtMs: number, project: PopupProjectFn): void {
    const dt = dtMs > 0 ? dtMs : 0;
    const reduced = this.reducedMotion;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      s.ageMs += dt;
      if (s.ageMs >= SCORE_POPUP_LIFETIME_MS) {
        this.release(s);
        continue;
      }
      project(s.x, s.y + ANCHOR_LIFT_M, s.z, this.proj);
      if (!this.proj.visible) {
        // Behind the camera: park invisibly but keep aging normally.
        s.el.style.opacity = '0';
        continue;
      }
      const t = s.ageMs / SCORE_POPUP_LIFETIME_MS;
      // Full motion: eased rise + combo scale escalation, hold opacity,
      // then fade over the tail of the lifetime.
      // Reduced motion: no rise, no scale — a plain whole-life fade.
      const rise = reduced ? 0 : POPUP_RISE_PX * (1 - (1 - t) * (1 - t));
      const scale = reduced ? 1 : s.scale;
      s.el.style.transform =
        `translate3d(${this.proj.x}px, ${this.proj.y + rise}px, 0) translate(-50%, -50%) scale(${scale})`;
      s.el.style.opacity = reduced
        ? String(1 - t)
        : t < POPUP_FADE_START
          ? '1'
          : String(1 - (t - POPUP_FADE_START) / (1 - POPUP_FADE_START));
    }
  }

  /** Deactivate every popup — mode transitions (menu/results/restart). */
  clear(): void {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (s.active) this.release(s);
    }
  }

  /** A free slot, or — when the pool is saturated — the oldest active one. */
  private claimSlot(): PopupSlot {
    let oldest: PopupSlot | null = null;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active) return s;
      if (oldest === null || s.ageMs > oldest.ageMs) oldest = s;
    }
    return oldest!;
  }

  private release(s: PopupSlot): void {
    s.active = false;
    s.el.style.display = 'none';
  }
}
