/**
 * Shared UI DOM helpers — style injection and element builders.
 *
 * All CSS for menu/tutorial/wave/results/pause overlays is injected once
 * into <head> on first use. Plain DOM — no framework, no three/Rapier.
 *
 * The stylesheet is a TOKEN SHEET (design D1): every color, size, and
 * duration lives in a `--lg-*` custom property under `:root`, and overlays
 * are assembled from shared component classes (.lg-btn, .lg-chip, .lg-panel,
 * .lg-banner, .lg-key). Overlays must not hardcode colors or font families.
 *
 * Font wiring (design D2): the Teko woff2 files are imported with Vite's
 * `?url` suffix — dev serves the source path, `bun run build` emits a
 * base-relative hashed asset (subpath-safe). The resolved URLs are
 * interpolated into the injected stylesheet; a literal relative url() inside
 * a JS-injected <style> would resolve against the page URL (not the module)
 * and 404, because Vite only rewrites url()s that pass through its CSS
 * pipeline.
 */

import tekoRegularUrl from './assets/fonts/Teko-latin.woff2?url';
import tekoSemiboldUrl from './assets/fonts/Teko-latin-600.woff2?url';

let stylesInjected = false;

/**
 * Cinematic chrome grain tile [aaa-ui-polish D2] — an inline SVG whose
 * feTurbulence (fractalNoise, high frequency, 2 octaves) renders ONCE into
 * a 160px seamless tile (stitchTiles='stitch'). The color matrix pins RGB
 * at constant mid-gray and drives ALPHA from the noise's red channel, so
 * each pixel pulls its backdrop toward 0.5 gray by a random amount —
 * bipolar speckle that darkens the bright sky AND lightens the dark
 * ground (a plain desaturated tile is light-only and vanishes on the sky;
 * a constant-alpha tile washes without speckling). Data-URI like the
 * favicon in index.html: no asset file, no 404, subpath-safe. STATIC —
 * there is no <animate> and no JS ever touches this layer, so the chrome
 * cannot animate (the reduced-motion contract holds by construction, with
 * and without the request).
 */
const LG_GRAIN_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'>" +
  "<filter id='g' x='0' y='0' width='100%' height='100%'>" +
  "<feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/>" +
  "<feColorMatrix type='matrix'" +
  " values='0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0.8 0 0 0 0'/>" +
  '</filter>' +
  "<rect width='160' height='160' filter='url(#g)'/>" +
  '</svg>';
/** One-time encode at module load ('#' → %23, '<' → %3C, …) — never on any
 * render path. The extra %27 pass matters: encodeURIComponent leaves the
 * SVG's single quotes bare, and a bare quote would terminate the CSS
 * url('…') string and invalidate the whole declaration. */
const LG_GRAIN_URI = `data:image/svg+xml,${encodeURIComponent(LG_GRAIN_SVG).replace(/'/g, '%27')}`;

const UI_CSS = `
/* ============================================================
   LUGARU UI — token sheet [design D1]
   Palette: matte black / bone / rust / moss / blood ("hunter")
   ============================================================ */

@font-face {
  font-family: 'Teko';
  font-style: normal;
  font-weight: 400;
  font-display: block;
  src: url('${tekoRegularUrl}') format('woff2');
}
@font-face {
  font-family: 'Teko';
  font-style: normal;
  font-weight: 600;
  font-display: block;
  src: url('${tekoSemiboldUrl}') format('woff2');
}

:root {
  /* -- palette: surfaces -- */
  --lg-bg: #0c0e0a;               /* void behind everything */
  --lg-bg-deep: #080907;
  --lg-panel: #161a12;            /* raised surface */
  --lg-panel-raised: #1f2418;     /* hover surface */
  --lg-line: #2f3624;             /* hairline borders */
  --lg-line-strong: #4a5536;      /* emphasized borders */

  /* -- palette: ink --
     Contrast audits [11.1 contrast audit; recomputed for the D1 material
     gradients]. Method: WCAG 2.x relative luminance; alpha layers
     (scrim, chip glass, selected wash) composited per-channel in
     gamma-encoded sRGB (out = fg*a + bg*(1-a)); worst case = lightest
     gradient endpoint / brightest sky (#bcd6e4, scene.ts SKY). */
  --lg-bone: #eae5d6;             /* primary text */
  /* secondary text: 6.79:1 on the lightest --lg-panel-grad endpoint,
     6.99:1 on chip glass over the scrim-over-sky backdrop, 5.79:1 on the
     selected-chip material, 5.88:1 on the worst-case scrim-over-sky
     backdrop (results/death text sits there), 7.52:1 on flat --lg-panel */
  --lg-bone-dim: #b0a995;
  /* tertiary text (micro-labels, checklist): 5.41:1 on the lightest
     --lg-panel-grad endpoint (worst panel case), 5.57:1 on chip glass
     over the scrim-over-sky backdrop, 4.61:1 on the selected-chip
     material (unset best line), 4.69:1 on the worst-case scrim-over-sky
     backdrop (was 5.99:1 / 4.69:1 on the pre-material flat surfaces) */
  --lg-faint: #9e9681;

  /* -- palette: accents -- */
  --lg-rust: #c9663c;             /* primary accent (action) */
  --lg-rust-bright: #e58a55;
  --lg-rust-deep: #7e3f22;
  --lg-rust-wash: rgba(201, 102, 60, 0.14);
  --lg-moss: #8fa05e;             /* secondary accent (progress/best) */
  --lg-moss-bright: #b3c67c;
  --lg-blood: #a03329;            /* danger */
  --lg-blood-bright: #d95a4a;

  /* -- palette: scrims & focus -- */
  --lg-scrim: rgba(8, 9, 7, 0.82);
  --lg-scrim-deep: rgba(8, 9, 7, 0.92);
  --lg-focus: #f0a35e;            /* keyboard focus ring */

  /* -- cinematic chrome [aaa-ui-polish D2/D9] --------------------------
     Static film grain + vignette on #lg-chrome (created once at UI boot).
     D9: purely presentational values stay CSS tokens here — grain opacity
     and vignette stops are NOT src/data tunables. The menu/pause frost
     blur/saturate ride the same family; the frost scrim itself reuses
     --lg-scrim unchanged, so the audited contrast floors above (computed
     on the 0.82-alpha scrim) remain exactly valid. */
  --lg-chrome-opacity: 0.1;                  /* grain tile opacity (measured: ±2–12 8-bit levels speckle, std 1.6, over the scene) */
  --lg-vignette-inner: rgba(0, 0, 0, 0);     /* vignette center: clear */
  --lg-vignette-inner-stop: 55%;             /* where edge darkening begins */
  --lg-vignette-outer: rgba(4, 5, 3, 0.55);  /* vignette edge: darkened */
  --lg-frost-blur: 14px;                     /* menu/pause backdrop blur */
  --lg-frost-saturate: 0.85;                 /* menu/pause backdrop desaturation */

  /* -- type -- */
  --lg-font-display: 'Teko', 'Arial Narrow', sans-serif;
  --lg-font-body: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif;
  --lg-text-2xs: 0.6875rem;
  --lg-text-xs: 0.8125rem;
  --lg-text-sm: 0.9375rem;
  --lg-text-md: 1.125rem;
  --lg-text-lg: 1.375rem;         /* buttons/chips (Teko renders small) */
  --lg-text-xl: 1.875rem;         /* overlay headings */
  --lg-text-2xl: 2.75rem;         /* banners */
  --lg-text-display: clamp(4.5rem, 13vw, 7.5rem);  /* menu title */
  --lg-track: 0.05em;
  --lg-track-wide: 0.14em;
  --lg-track-title: 0.08em;      /* menu title resting tracking (D8 settle target) */

  /* -- spacing -- */
  --lg-space-1: 0.25rem;
  --lg-space-2: 0.5rem;
  --lg-space-3: 0.75rem;
  --lg-space-4: 1rem;
  --lg-space-5: 1.5rem;
  --lg-space-6: 2rem;
  --lg-space-7: 3rem;
  --lg-space-8: 4rem;

  /* -- motion -- */
  --lg-dur-fast: 100ms;
  --lg-dur-med: 180ms;
  --lg-dur-slow: 360ms;
  --lg-ease-out: cubic-bezier(0.22, 0.68, 0.32, 1);
  /* Entrance cascade + hover sheen cadence [aaa-ui-polish D3/D4/D9] —
     purely presentational timing, so these stay CSS tokens here, NOT
     src/data tunables. --lg-stagger is the per-index delay unit consumed
     by the .lg-anim utility (delay = --lg-i × --lg-stagger). */
  --lg-stagger: 70ms;            /* cascade cadence per index */
  --lg-dur-title: 720ms;         /* menu title tracking settle */
  --lg-dur-sheen: 560ms;         /* hover sheen sweep */
  --lg-dur-pulse: 260ms;         /* combo impact pulse one-shot [aaa-ui-polish D7] */
  --lg-dur-slam: 420ms;          /* wave-banner slam one-shot [aaa-ui-polish D8] — same family as --lg-dur-slow */
  --lg-dur-stamp: 460ms;         /* grade stamp-in one-shot [aaa-ui-polish D8; endgame-screens spec] */
  --lg-sheen: rgba(234, 229, 214, 0.16);     /* sheen highlight (bone @ 16%) */
  --lg-sheen-grad: linear-gradient(
    115deg, transparent 42%, var(--lg-sheen) 50%, transparent 58%);

  /* -- shape: clipped corners -- */
  --lg-cut: 10px;
  --lg-cut-sm: 6px;
  --lg-clip: polygon(
    var(--lg-cut) 0, 100% 0, 100% calc(100% - var(--lg-cut)),
    calc(100% - var(--lg-cut)) 100%, 0 100%, 0 var(--lg-cut)
  );
  --lg-clip-sm: polygon(
    var(--lg-cut-sm) 0, 100% 0, 100% calc(100% - var(--lg-cut-sm)),
    calc(100% - var(--lg-cut-sm)) 100%, 0 100%, 0 var(--lg-cut-sm)
  );

  /* -- material depth [design D1: layered surfaces] ------------------
     Layered treatment for .lg-panel/.lg-btn/.lg-chip/.lg-key: vertical
     gradient surfaces (light falls from above), inset edge highlights +
     inner ambience (these render INSIDE the clip region), ambient
     drop-shadow() outer glows (see the verification note below — clip-path
     also clips same-element filter output in current Chromium), plus rust
     corner brackets on .lg-panel. Gradient endpoints hug the flat palette
     values above so the contrast audits (see --lg-faint/--lg-bone-dim)
     stay valid; the lightest endpoint of each gradient is the audited
     worst case. */
  --lg-panel-grad: linear-gradient(
    180deg, #1e2416 0%, var(--lg-panel) 42%, #101309 100%);
  --lg-panel-grad-raised: linear-gradient(
    180deg, #282f1c 0%, var(--lg-panel-raised) 45%, #171b0e 100%);
  /* chips rest as dark glass (translucent panel tones over the scrim) */
  --lg-chip-grad: linear-gradient(
    180deg, rgba(22, 26, 18, 0.66) 0%, rgba(13, 16, 9, 0.66) 100%);
  /* selected = rust wash layered OVER the chip glass (keeps the composite
     dark enough for the audited floors, unlike the bare wash) */
  --lg-selected-grad:
    linear-gradient(180deg, rgba(201, 102, 60, 0.16) 0%, rgba(201, 102, 60, 0.08) 100%),
    var(--lg-chip-grad);
  --lg-edge-light: rgba(234, 229, 214, 0.10);  /* top-edge inset highlight (bone @ 10%) */
  --lg-edge-shade: rgba(0, 0, 0, 0.40);        /* inner bottom shade */
  --lg-glow-shade: rgba(0, 0, 0, 0.50);        /* neutral ambient halo */
  --lg-glow-accent: rgba(201, 102, 60, 0.35);  /* rust ambient glow (hover flourish) */
  --lg-glow-accent-soft: rgba(201, 102, 60, 0.26);
  /* inset shadow stacks (render INSIDE the clip region, unlike outer
     box-shadow): edge pair + the D1 "inner ambience" vignettes. The panel
     ambience only darkens edges, so the contrast audits below stay valid. */
  --lg-edge-hi: inset 0 1px 0 var(--lg-edge-light);
  --lg-edge-lo: inset 0 -1px 0 var(--lg-edge-shade);
  --lg-amb-panel: inset 0 0 18px rgba(0, 0, 0, 0.25);
  --lg-amb-accent: inset 0 0 12px var(--lg-glow-accent);
  --lg-glow-key: 0 1px 2px var(--lg-glow-shade);
  /* ambient outer glows: drop-shadow() because outer box-shadow would be
     clipped by clip-path. NOTE [11.1 verification]: Chromium paints
     clip-path AFTER filter on the SAME element, so a halo on a clipped
     element is clipped away too. The accent surfaces (.lg-btn/.lg-chip)
     therefore keep the clip on their ::before surface and carry the
     filter on the element itself, where the halo escapes and follows the
     clipped shape. Banner/popups keep their text shadows (no filters
     there). */
  --lg-glow-rest: drop-shadow(0 2px 6px var(--lg-glow-shade));
  --lg-glow-hover: drop-shadow(0 2px 12px var(--lg-glow-accent));
  --lg-glow-press: drop-shadow(0 1px 2px var(--lg-glow-shade));
  --lg-glow-selected: drop-shadow(0 0 8px var(--lg-glow-accent-soft));
  --lg-glow-panel: drop-shadow(0 6px 22px var(--lg-glow-shade));
  /* Endgame glow accents [aaa-ui-polish D8; endgame-screens spec]: low-alpha
     halos applied via text-shadow on PLAIN-FILL text (NEW BEST moss line,
     death title). text-shadow is correct here — unlike the menu title these
     elements are NOT background-clip:text, so there is no transparent fill
     for the shadow to show through. Alphas kept low so the halo only lifts
     the backdrop a touch; the audited glyph-contrast floors above are
     computed against the scrim, and the glyph colors themselves are
     untouched. */
  --lg-glow-moss: rgba(143, 160, 94, 0.40);   /* NEW BEST halo (moss @ 40%) */
  --lg-glow-blood: rgba(217, 90, 74, 0.32);   /* death-title halo (blood-bright @ 32%) */
  /* Menu title glow [D8]: drop-shadow() because the title's fill is
     background-clip:text (transparent glyphs) — a text-shadow would render
     the shadow of the TRANSPARENT fill through the gradient. */
  --lg-glow-title: drop-shadow(0 2px 24px var(--lg-glow-shade));
  /* Menu title gradient fill [D8]: bone melting into rust, top to bottom;
     both stops are audited-palette inks on the frosted-scrim backdrop. */
  --lg-title-grad: linear-gradient(180deg, var(--lg-bone) 24%, var(--lg-rust) 82%);
  --lg-bracket: rgba(201, 102, 60, 0.55);      /* panel corner brackets */
  --lg-bracket-size: 14px;

  /* -- combat HUD flourishes [aaa-ui-polish D5; purely presentational] -- */
  --lg-hud-ghost: rgba(234, 229, 214, 0.5);  /* ghost damage trail (bone @ 50%) */
  --lg-hud-tick: rgba(234, 229, 214, 0.2);   /* hp segment ticks (bone @ 20%) */
}

/* ---- overlay base ---- */
.lg-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  z-index: 10;
  font-family: var(--lg-font-body);
  font-size: var(--lg-text-md);
  color: var(--lg-bone);
  animation: lg-overlay-in var(--lg-dur-med) var(--lg-ease-out) both;
}

/* ---- entrance cascade [aaa-ui-polish D3] ----
   Opt static overlay children into the staggered reveal: .lg-anim + an
   inline --lg-i index (set ONCE at construction via the cascade()
   helper — menu/pause/results/death are built in their constructors).
   Delay = index × --lg-stagger; fill-mode both holds the from state
   (invisible) during the delay, so later elements wait their turn while
   the overlay's own lg-overlay-in plays. Overlays hide via .hidden
   (display:none, index.html), which tears down rendering — CSS animations
   restart when the overlay is shown again, so the sequence replays on
   every show(). Elements without .lg-anim keep today's behavior. The
   reduced-motion block collapses the whole cascade to ONE simultaneous
   opacity fade (animation-delay: 0s + lg-fade). */
.lg-anim {
  animation: lg-cascade-in var(--lg-dur-med) var(--lg-ease-out) both;
  animation-delay: calc(var(--lg-i, 0) * var(--lg-stagger));
}

/* semi-transparent backdrop */
.lg-backdrop {
  background: var(--lg-scrim);
}

/* Frosted-glass scrim modifier [aaa-ui-polish D2; menu-flow spec] —
   applied ONLY by the menu and pause overlays (the two states where the
   scene is idle or paused; never mid-combat, where blurring a live WebGL
   frame would cost GPU for nothing). backdrop-filter samples everything
   painted beneath the element — the canvas AND the #lg-chrome layer —
   which is exactly the intended frost. The scrim color stays
   var(--lg-scrim), so the audited text-contrast floors (worst-case
   scrim-over-sky backdrop) are unchanged; the blur only removes
   high-frequency detail behind the text. Browsers without
   backdrop-filter fall back to the deep scrim (the established
   endgame-screens look) via the @supports block. Static filter — no
   animation, reduced-motion contract untouched. */
.lg-backdrop--frost {
  -webkit-backdrop-filter: blur(var(--lg-frost-blur)) saturate(var(--lg-frost-saturate));
  backdrop-filter: blur(var(--lg-frost-blur)) saturate(var(--lg-frost-saturate));
}
@supports not ((backdrop-filter: blur(4px)) or (-webkit-backdrop-filter: blur(4px))) {
  .lg-backdrop--frost {
    background: var(--lg-scrim-deep);
  }
}

/* ---- components ---------------------------------------------------- */

/* Panel: boxed surface for grouped content. Material depth [design D1]:
   gradient surface (light from above), inset top-edge highlight + inner
   bottom shade + inner ambience — panels are deliberately INSET-ONLY
   depth: the spec's soft ambient OUTER glow belongs to the accent
   surfaces (.lg-btn/.lg-chip), and both pseudo-elements here are occupied
   by the corner brackets. (The element-level drop-shadow below is kept
   from D1 but is clipped by the panel's own clip-path — see the glow
   token note.) Corner brackets ride the two SQUARE corners (the clip
   polygon cuts top-left/bottom-right) via ::before/::after — no new DOM. */
.lg-panel {
  position: relative;
  background: var(--lg-panel-grad);
  border: 1px solid var(--lg-line);
  clip-path: var(--lg-clip);
  padding: var(--lg-space-5) var(--lg-space-6);
  box-shadow:
    var(--lg-edge-hi),
    var(--lg-edge-lo),
    var(--lg-amb-panel);
  filter: var(--lg-glow-panel);
}
.lg-panel::before,
.lg-panel::after {
  content: '';
  position: absolute;
  width: var(--lg-bracket-size);
  height: var(--lg-bracket-size);
  pointer-events: none;
}
.lg-panel::before {
  top: 7px;
  right: 7px;
  border-top: 2px solid var(--lg-bracket);
  border-right: 2px solid var(--lg-bracket);
}
.lg-panel::after {
  bottom: 7px;
  left: 7px;
  border-bottom: 2px solid var(--lg-bracket);
  border-left: 2px solid var(--lg-bracket);
}

/* Button: Teko display face, clipped corners, rust hover.
   Material depth [design D1 + 11.1 verification]: the clipped SURFACE
   (gradient, border, inset edge shadows) lives on ::before, and the
   ambient glow is filter: drop-shadow() on the ELEMENT itself — Chromium
   paints clip-path after filter on the same element, so a halo on a
   clipped element would be clipped too; one layer down, the halo escapes
   and follows the clipped shape. The element is unclipped, so the
   :focus-visible ring on ::before can never be cut. Content stays above
   the surface via the stacking context (isolation + filter) and
   z-index:-1. ::after is reserved for the sheen sweep [task 4.4]. */
.lg-btn {
  position: relative;
  isolation: isolate;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--lg-font-display);
  font-size: var(--lg-text-lg);
  font-weight: 600;
  letter-spacing: var(--lg-track);
  text-transform: uppercase;
  line-height: 1;
  color: var(--lg-bone);
  background: none;
  border: none; /* the border lives on the ::before surface (UA outset killed) */
  /* +1px side padding keeps the outer geometry identical to the old
     1px-bordered box */
  padding: calc(var(--lg-space-2) + 1px) calc(var(--lg-space-5) + 1px)
    var(--lg-space-2);
  cursor: pointer;
  outline: none;
  /* Sheen containment [task 4.4]: overflow:hidden is the STATIONARY clip
     that parks the ::after sweep strip fully out of sight at rest and
     while it crosses (the strip itself is cut to the corner shape and
     inset below the cut rows — see the sheen block). The element-level
     glow filter above is NOT affected: overflow clips descendants, the
     drop-shadow is applied to the element's own composited result. */
  overflow: hidden;
  filter: var(--lg-glow-rest);
  transition:
    color var(--lg-dur-fast) var(--lg-ease-out),
    transform var(--lg-dur-fast) var(--lg-ease-out),
    filter var(--lg-dur-fast) var(--lg-ease-out);
}
.lg-btn::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: var(--lg-panel-grad);
  border: 1px solid var(--lg-line-strong);
  clip-path: var(--lg-clip);
  box-shadow: var(--lg-edge-hi), var(--lg-edge-lo);
  transition:
    background-color var(--lg-dur-fast) var(--lg-ease-out),
    border-color var(--lg-dur-fast) var(--lg-ease-out),
    box-shadow var(--lg-dur-fast) var(--lg-ease-out);
}
/* Hover flourish: raised gradient + rust border + inner rust ambience on
   the surface, rust halo on the element. Stays distinct from
   :focus-visible (ring replaces the edge shadows, no ambience, no rust). */
.lg-btn:hover {
  filter: var(--lg-glow-hover);
}
.lg-btn:hover::before {
  background: var(--lg-panel-grad-raised);
  border-color: var(--lg-rust);
  box-shadow: var(--lg-edge-hi), var(--lg-edge-lo), var(--lg-amb-accent);
}
.lg-btn:active {
  transform: translateY(1px);
  filter: var(--lg-glow-press);
}
.lg-btn:active::before {
  background: var(--lg-rust-deep);
  border-color: var(--lg-rust-bright);
  box-shadow: var(--lg-edge-hi);
}
.lg-btn:focus-visible {
  color: var(--lg-bone);
}
.lg-btn:focus-visible::before {
  border-color: var(--lg-focus);
  box-shadow: inset 0 0 0 1px var(--lg-focus);
}
/* Selected/engaged button (legacy class kept; --selected is the new hook) */
.lg-btn-active,
.lg-btn--selected {
  color: var(--lg-bone);
}
.lg-btn-active::before,
.lg-btn--selected::before {
  background: var(--lg-rust-wash);
  border-color: var(--lg-rust);
}

/* Chip: compact selector for mode/difficulty choices. Selected state has
   two hooks — the .lg-chip--selected class AND [aria-pressed='true'].
   Material depth [design D1 + 11.1 verification]: chips rest as dark
   glass (--lg-chip-grad, translucent panel tones) on a clipped ::before
   surface; the ambient glow rides the element so the halo follows the
   clipped shape (see the .lg-btn note for the paint-order rationale).
   ::after is reserved for the sheen sweep [task 4.4]. */
.lg-chip {
  position: relative;
  isolation: isolate;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--lg-font-display);
  font-size: var(--lg-text-md);
  font-weight: 600;
  letter-spacing: var(--lg-track);
  text-transform: uppercase;
  line-height: 1;
  color: var(--lg-bone-dim);
  background: none;
  border: none; /* the border lives on the ::before surface (UA outset killed) */
  /* +1px side padding keeps the outer geometry identical to the old
     1px-bordered box */
  padding: calc(var(--lg-space-2) + 1px) calc(var(--lg-space-4) + 1px);
  cursor: pointer;
  outline: none;
  /* Sheen containment [task 4.4] — see the .lg-btn note. */
  overflow: hidden;
  filter: var(--lg-glow-rest);
  transition:
    color var(--lg-dur-fast) var(--lg-ease-out),
    transform var(--lg-dur-fast) var(--lg-ease-out),
    filter var(--lg-dur-fast) var(--lg-ease-out);
}
.lg-chip::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: var(--lg-chip-grad);
  border: 1px solid var(--lg-line);
  clip-path: var(--lg-clip-sm);
  box-shadow: var(--lg-edge-hi);
  transition:
    background-color var(--lg-dur-fast) var(--lg-ease-out),
    border-color var(--lg-dur-fast) var(--lg-ease-out),
    box-shadow var(--lg-dur-fast) var(--lg-ease-out);
}
.lg-chip:hover {
  color: var(--lg-bone);
  filter: var(--lg-glow-hover);
}
.lg-chip:hover::before {
  background: var(--lg-panel-grad-raised);
  border-color: var(--lg-line-strong);
}
.lg-chip:active {
  transform: translateY(1px);
  filter: var(--lg-glow-press);
}
.lg-chip:focus-visible {
  color: var(--lg-bone);
}
.lg-chip:focus-visible::before {
  border-color: var(--lg-focus);
  box-shadow: inset 0 0 0 1px var(--lg-focus);
}
.lg-chip--selected,
.lg-chip[aria-pressed='true'] {
  color: var(--lg-rust-bright);
  filter: var(--lg-glow-selected);
}
/* rust wash layered over the chip glass (--lg-selected-grad) — keeps the
   composite dark enough for the audited --lg-faint floors (best line) */
.lg-chip--selected::before,
.lg-chip[aria-pressed='true']::before {
  background: var(--lg-selected-grad);
  border-color: var(--lg-rust);
}

/* Hover sheen sweep [task 4.4; design D4] — a one-shot light strip that
   crosses the surface on hover. TRANSFORM-ONLY: the transition moves
   translateX and nothing else, so no layout property is ever touched.
   Geometry (three walls keep it inside the cut-corner silhouette):
   - overflow:hidden on the component (see .lg-btn) is the STATIONARY clip:
     the strip parks at translateX(-130%) and 130%, both fully outside the
     padding box, so the gradient band only paints mid-transition;
   - the strip is inset vertically by the cut size (--lg-cut / --lg-cut-sm),
     so it cannot paint into the notch triangles (they live entirely within
     the cut rows that the strip never enters, even though the overflow
     clip is a rectangle);
   - clip-path mirrors the surface polygon (same --lg-clip/--lg-clip-sm
     token as ::before), keeping the strip shaped like its component.
   Hover-only selector: focus never triggers the flourish. Reduced motion:
   the RM block narrows this pseudo's transition-property to color channels,
   dropping transform — the strip then snaps between the two invisible
   parked positions, i.e. the sweep is absent. */
.lg-btn::after,
.lg-chip::after {
  content: '';
  position: absolute;
  z-index: 1; /* above the ::before surface; translucent over the label */
  pointer-events: none;
  background: var(--lg-sheen-grad);
  transform: translateX(-130%);
  transition: transform var(--lg-dur-sheen) var(--lg-ease-out);
}
.lg-btn::after {
  inset: var(--lg-cut) 0;
  clip-path: var(--lg-clip);
}
.lg-chip::after {
  inset: var(--lg-cut-sm) 0;
  clip-path: var(--lg-clip-sm);
}
.lg-btn:hover::after,
.lg-chip:hover::after {
  transform: translateX(130%);
}

/* Key-cap: inline keyboard reference. Material depth [D1]: raised gradient
   + inset top-edge highlight; the 3px bottom border stays the keycap wall
   and a tight outer shadow lifts it — keys are NOT clip-path'd, so a plain
   outer box-shadow works here (no drop-shadow filter needed). */
.lg-key {
  display: inline-block;
  min-width: 1.8em;
  padding: 0.1em 0.45em 0.2em;
  font-family: var(--lg-font-body);
  font-size: var(--lg-text-xs);
  font-weight: 600;
  line-height: 1.3;
  text-align: center;
  color: var(--lg-bone);
  background: var(--lg-panel-grad-raised);
  border: 1px solid var(--lg-line-strong);
  border-bottom-width: 3px;
  border-radius: 4px;
  box-shadow: var(--lg-edge-hi), var(--lg-glow-key);
  vertical-align: middle;
}

/* Banner: centered wave/notice callout.
   Slam entrance [aaa-ui-polish D8]: ONE keyframes timeline does the whole
   motion — scale settles 1.45 → 1 (with a slight 0.985 press-past so the
   landing reads as impact), letter-spacing tightens wide → resting
   --lg-track-wide, opacity ramps in over the first half. The flanking rules
   (::before/::after — the banner's only pseudos, already the underline
   elements D8 names) flash once in the same window: rust-bright + a rust
   glow blooming then settling back to the resting rust hairline, with a
   scaleX stretch matching the slam's settle. Both animations restart on
   every show (the element hides via .hidden / display:none, which tears
   down rendering), so the slam and flash are one-shot per banner. */
.lg-banner {
  position: absolute;
  top: 18%;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: var(--lg-space-5);
  font-family: var(--lg-font-display);
  font-size: var(--lg-text-2xl);
  font-weight: 600;
  letter-spacing: var(--lg-track-wide);
  text-transform: uppercase;
  line-height: 1;
  color: var(--lg-bone);
  text-shadow: 0 2px 18px rgba(0, 0, 0, 0.8);
  pointer-events: none;
  white-space: nowrap;
  animation: lg-banner-in var(--lg-dur-slam) var(--lg-ease-out) both;
}
.lg-banner::before,
.lg-banner::after {
  content: '';
  width: 3rem;
  height: 2px;
  background: var(--lg-rust);
  animation: lg-banner-rule-flash var(--lg-dur-slam) var(--lg-ease-out) both;
}

/* ---- menu ---- */
/* Display title treatment [aaa-ui-polish D8]: gradient fill clipped to the
   glyphs (background-clip: text) and the glow as filter: drop-shadow() —
   NOT text-shadow, which on a clipped (transparent-fill) title renders the
   shadow of the empty fill THROUGH the gradient (see --lg-glow-title).
   The reveal mirrors the death title's motion language [D9]: opacity fades
   in while tracking settles (one-shot letter-spacing); the accent divider
   (::after) draws in once via scaleX after the settle begins, delayed in
   cascade units. Reduced motion degrades to a plain fade with a static
   divider (see the RM block). */
.lg-title {
  font-family: var(--lg-font-display);
  font-size: var(--lg-text-display);
  font-weight: 600;
  line-height: 0.9;
  letter-spacing: var(--lg-track-title);
  color: var(--lg-bone);
  filter: var(--lg-glow-title);
  margin-bottom: var(--lg-space-5);
  animation: lg-title-in var(--lg-dur-title) var(--lg-ease-out) both;
}
/* Gradient fill is progressive enhancement: without background-clip:text
   support the title falls back to flat bone ink (color above), never to
   invisible. */
@supports ((-webkit-background-clip: text) or (background-clip: text)) {
  .lg-title {
    background: var(--lg-title-grad);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    -webkit-text-fill-color: transparent;
  }
}
.lg-title::after {
  content: '';
  display: block;
  width: 7.5rem;
  height: 4px;
  margin: var(--lg-space-3) auto 0;
  background: var(--lg-rust);
  clip-path: var(--lg-clip-sm);
  transform-origin: center;
  animation: lg-title-divider-in var(--lg-dur-slow) var(--lg-ease-out)
    calc(var(--lg-stagger) * 4) both;
}

.lg-menu-row {
  display: flex;
  gap: var(--lg-space-4);
  margin-bottom: var(--lg-space-5);
}

/* Difficulty radios restyled as chips; the radio input stays keyboard-
   focusable (visually hidden, not display:none) so Tab/arrow users get a
   visible focus ring via :has(). */
.lg-radio-group {
  display: flex;
  gap: var(--lg-space-3);
  margin-bottom: var(--lg-space-6);
}
.lg-radio-group label {
  position: relative;
}
.lg-radio-group input[type='radio'] {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.lg-radio-group input[type='radio']:checked + span {
  color: inherit;
}
.lg-radio-group label:has(input:checked) {
  color: var(--lg-rust-bright);
  background: var(--lg-rust-wash);
  border-color: var(--lg-rust);
}
.lg-radio-group label:has(input:focus-visible) {
  border-color: var(--lg-focus);
  box-shadow: inset 0 0 0 1px var(--lg-focus);
  color: var(--lg-bone);
}

/* Menu — explicit-start flow [ui-ux-overhaul D6]: labelled chip sections,
   bests under difficulty chips, START + mute actions row, controls
   reference panel. All token-based; selected-chip styling comes from the
   shared .lg-chip--selected/[aria-pressed] hooks above. */
.lg-menu-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--lg-space-2);
  margin-bottom: var(--lg-space-4);
}
.lg-menu-section .lg-menu-row {
  margin-bottom: 0; /* section spacing owns the rhythm */
}
.lg-menu-label {
  font-size: var(--lg-text-2xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: var(--lg-track-wide);
  color: var(--lg-faint);
}
/* Difficulty chip with its best line stacked under the label. */
.lg-chip--stacked {
  flex-direction: column;
  gap: 2px;
  min-width: 6.5rem;
}
.lg-chip-best {
  font-family: var(--lg-font-body);
  font-size: var(--lg-text-2xs);
  font-weight: 600;
  letter-spacing: var(--lg-track-wide);
  text-transform: uppercase;
  color: var(--lg-moss);
}
.lg-chip-best--unset {
  color: var(--lg-faint);
}
.lg-menu-actions {
  display: flex;
  align-items: center;
  gap: var(--lg-space-3);
  margin: var(--lg-space-2) 0 var(--lg-space-5);
}
.lg-menu-start {
  min-width: 13rem;
  font-size: var(--lg-text-xl);
}
.lg-menu-controls {
  display: flex;
  flex-direction: column;
  gap: var(--lg-space-1);
  width: min(26rem, 88vw);
  box-sizing: border-box;
}
.lg-menu-controls-title {
  font-size: var(--lg-text-2xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: var(--lg-track-wide);
  color: var(--lg-bone-dim);
  margin-bottom: var(--lg-space-2);
}
.lg-menu-controls-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--lg-space-4);
  min-width: 0;
  font-size: var(--lg-text-xs);
  color: var(--lg-bone-dim);
}
.lg-menu-controls-keys {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: var(--lg-space-1);
}
/* Compact caps: 8 caps + slash (the move row) must share the row with its
   description, so the reference panel shrinks them below .lg-key default. */
.lg-menu-controls .lg-key {
  min-width: 1.5em;
  padding: 0.08em 0.3em 0.18em;
  font-size: var(--lg-text-2xs);
}
.lg-menu-controls-desc {
  white-space: nowrap;
  text-align: right;
}
.lg-menu-controls-or {
  color: var(--lg-faint);
  padding: 0 var(--lg-space-1);
}

.lg-hint {
  position: absolute;
  bottom: 10%;
  left: 50%;
  transform: translateX(-50%);
  background: var(--lg-scrim-deep);
  border: 1px solid var(--lg-line);
  clip-path: var(--lg-clip-sm);
  padding: var(--lg-space-3) var(--lg-space-5);
  font-family: var(--lg-font-body);
  font-size: var(--lg-text-sm);
  color: var(--lg-bone-dim);
  pointer-events: none;
  white-space: nowrap;
}

/* ---- results [endgame-screens spec; design D8/D9] -------------------
   Grade letter + count-up tally headline, NEW BEST celebration or
   standing-best delta line, per-label breakdown, run time. The
   celebration pops in (opacity + scale); the reduced-motion block
   degrades it to a fade like every other keyframe here. */
.lg-results {
  text-align: center;
}
.lg-results-title {
  font-family: var(--lg-font-display);
  font-size: var(--lg-text-xl);
  font-weight: 600;
  letter-spacing: var(--lg-track-wide);
  text-transform: uppercase;
  color: var(--lg-bone-dim);
  margin-bottom: var(--lg-space-5);
}
.lg-results-headline {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: var(--lg-space-7);
  margin-bottom: var(--lg-space-3);
}
.lg-results-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--lg-space-2);
}
.lg-results-stat-label {
  font-size: var(--lg-text-2xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: var(--lg-track-wide);
  color: var(--lg-faint);
}
/* Grade letter: accent per band — S/A rust, B/C bone, D dim.
   Stamp-in [aaa-ui-polish D8; endgame-screens spec]: one-shot
   scale-and-settle (slams down from 1.6, presses past to 0.92, rests at 1)
   with a brief accent flash in the first ~40% — brightness lift plus a
   currentColor text-shadow bloom, so the flash takes the band's OWN token
   color and no per-band keyframes are needed. The keyframes never touch
   the color property, so the band classes (--s/--a/--b/--c/--d) keep
   winning during AND after the animation; fill-mode both holds the 100%
   keyframe, whose scale(1)/no-filter/no-shadow end state is identical to
   the base style.
   Cascade slot [D3]: joins the overlay sequence via the inherited --lg-i
   (the cascaded .lg-results-headline ancestor's index) × --lg-stagger
   delay, like the best line below. */
.lg-results-grade {
  font-family: var(--lg-font-display);
  font-size: clamp(4.5rem, 10vw, 6.5rem);
  font-weight: 600;
  line-height: 0.85;
  letter-spacing: var(--lg-track);
  color: var(--lg-bone);
  transform-origin: center;
  animation: lg-grade-stamp var(--lg-dur-stamp) var(--lg-ease-out) both;
  animation-delay: calc(var(--lg-i, 0) * var(--lg-stagger));
}
.lg-results-grade--s,
.lg-results-grade--a { color: var(--lg-rust-bright); }
.lg-results-grade--b,
.lg-results-grade--c { color: var(--lg-bone); }
.lg-results-grade--d { color: var(--lg-faint); }
.lg-results-tally {
  font-family: var(--lg-font-display);
  font-size: clamp(3rem, 7vw, 4.5rem);
  font-weight: 600;
  line-height: 0.9;
  letter-spacing: var(--lg-track);
  color: var(--lg-bone);
}
/* NEW BEST celebration (pops in, moss) vs the dimmer delta line.
   Accent glow [aaa-ui-polish D8]: moss halo rides text-shadow next to the
   existing dark drop — this is plain-fill text (no background-clip:text),
   so text-shadow is the correct, cheaper mechanism (see --lg-glow-moss).
   The --delta modifier's text-shadow: none drops it for free. */
.lg-results-best {
  font-family: var(--lg-font-display);
  font-size: var(--lg-text-xl);
  font-weight: 600;
  letter-spacing: var(--lg-track-wide);
  text-transform: uppercase;
  color: var(--lg-moss-bright);
  text-shadow:
    0 2px 14px rgba(0, 0, 0, 0.7),
    0 0 18px var(--lg-glow-moss);
  margin-bottom: var(--lg-space-5);
  animation: lg-results-best-in var(--lg-dur-slow) var(--lg-ease-out) both;
  /* Cascade slot [D3]: keeps its own pop keyframe but joins the overlay
     sequence via the shared index × stagger delay (inline --lg-i set by
     results.ts). The --delta modifier below still cancels animation
     entirely (shorthand reset includes the delay). */
  animation-delay: calc(var(--lg-i, 0) * var(--lg-stagger));
}
.lg-results-best--delta {
  font-size: var(--lg-text-md);
  letter-spacing: var(--lg-track);
  color: var(--lg-bone-dim);
  text-shadow: none;
  animation: none;
}
.lg-results-breakdown {
  margin: 0 auto var(--lg-space-4);
  border-collapse: collapse;
  font-size: var(--lg-text-sm);
}
.lg-results-breakdown th {
  padding: var(--lg-space-1) var(--lg-space-4);
  border-bottom: 1px solid var(--lg-line-strong);
  font-size: var(--lg-text-2xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: var(--lg-track-wide);
  color: var(--lg-faint);
}
.lg-results-breakdown td {
  padding: var(--lg-space-1) var(--lg-space-4);
  border-bottom: 1px solid var(--lg-line);
}
.lg-results-breakdown td:first-child {
  text-align: left;
  color: var(--lg-bone-dim);
}
.lg-results-breakdown td:not(:first-child) {
  text-align: right;
  font-family: var(--lg-font-display);
  font-size: var(--lg-text-md);
  font-weight: 600;
  letter-spacing: var(--lg-track);
  color: var(--lg-bone);
}
.lg-results-time {
  font-family: var(--lg-font-display);
  font-size: var(--lg-text-md);
  letter-spacing: var(--lg-track);
  color: var(--lg-bone-dim);
  margin-bottom: var(--lg-space-5);
}
.lg-results-actions {
  display: flex;
  gap: var(--lg-space-3);
}
.lg-results-actions .lg-btn {
  min-width: 8.5rem;
}

/* ---- death overlay [endgame-screens spec; design D9] -----------------
   Cinematic YOU DIED: blood display title fading in while its tracking
   tightens (opacity + letter-spacing, no layout transforms); the
   reduced-motion block degrades it to a plain fade. Glow accent [D8]:
   blood halo via text-shadow — plain fill (no background-clip:text), so
   text-shadow is correct and cheap (see --lg-glow-blood). */
.lg-death-screen {
  background: var(--lg-scrim-deep);
}
.lg-death-title {
  font-family: var(--lg-font-display);
  font-size: clamp(4.5rem, 13vw, 7.5rem);
  font-weight: 600;
  line-height: 0.9;
  letter-spacing: var(--lg-track-wide);
  text-transform: uppercase;
  color: var(--lg-blood-bright);
  text-shadow:
    0 2px 28px rgba(0, 0, 0, 0.85),
    0 0 26px var(--lg-glow-blood);
  margin-bottom: var(--lg-space-2);
  animation: lg-death-in 1.1s var(--lg-ease-out) both;
}
.lg-death-wave {
  font-family: var(--lg-font-display);
  font-size: var(--lg-text-lg);
  font-weight: 600;
  letter-spacing: var(--lg-track-wide);
  text-transform: uppercase;
  color: var(--lg-bone-dim);
  margin-bottom: var(--lg-space-6);
}
.lg-death-actions {
  display: flex;
  gap: var(--lg-space-3);
}
.lg-death-actions .lg-btn {
  min-width: 8.5rem;
}

/* ---- pause overlay [D9: shared components + controls reference] ---- */
.lg-pause-title {
  font-family: var(--lg-font-display);
  font-size: var(--lg-text-xl);
  font-weight: 600;
  letter-spacing: var(--lg-track-wide);
  text-transform: uppercase;
  margin-bottom: var(--lg-space-5);
}
/* Resume | Restart | Menu | mute — one actions row, equal heights. */
.lg-pause-actions {
  display: flex;
  align-items: stretch;
  gap: var(--lg-space-3);
  margin-bottom: var(--lg-space-5);
}
.lg-pause-actions .lg-btn {
  min-width: 8.5rem;
}

/* ---- tutorial panel [tutorial-guidance spec; design D10] ------------
   Compact panel, bottom-right: the HUD owns top-left (hp/timer),
   top-center (wave), top-right (score/combo) and bottom-left (weapon) —
   the bottom-right corner is the only free one. Z 6 = HUD layer, under
   the overlays (10), so pause/death cover it. The panel root is
   pointer-events-none (canvas keeps combat clicks); only the skip
   control re-enables pointer events and guards on
   document.pointerLockElement, so it is clickable exactly when the mouse
   is free. Every animation is opacity-only — the reduced-motion contract
   (degrade to fades) holds by construction. */
.lg-tutorial {
  position: absolute;
  right: var(--lg-space-5);
  bottom: var(--lg-space-5);
  z-index: 6;
  display: flex;
  flex-direction: column;
  gap: var(--lg-space-2);
  width: min(18rem, 42vw);
  box-sizing: border-box;
  padding: var(--lg-space-4) var(--lg-space-5);
  pointer-events: none;
  animation: lg-fade var(--lg-dur-med) var(--lg-ease-out) both;
}
.lg-tutorial-header {
  font-family: var(--lg-font-display);
  font-size: var(--lg-text-lg);
  font-weight: 600;
  letter-spacing: var(--lg-track-wide);
  text-transform: uppercase;
  line-height: 1;
  color: var(--lg-rust-bright);
}
/* Fixed min-height so the objective swap never reflows the checklist. */
.lg-tutorial-objective {
  min-height: 2.6em;
  font-size: var(--lg-text-sm);
  line-height: 1.3;
  color: var(--lg-bone);
}
.lg-tutorial-objective--confirm {
  color: var(--lg-moss-bright);
  animation: lg-fade var(--lg-dur-fast) linear both;
}
.lg-tutorial-checklist {
  list-style: none;
  margin: 0 0 var(--lg-space-1);
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--lg-space-1);
}
.lg-tutorial-step {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--lg-space-3);
  font-size: var(--lg-text-2xs);
  letter-spacing: var(--lg-track);
  text-transform: uppercase;
  color: var(--lg-faint);
  transition:
    color var(--lg-dur-fast) linear,
    opacity var(--lg-dur-fast) linear;
}
.lg-tutorial-step--current {
  color: var(--lg-bone);
}
.lg-tutorial-step--done {
  color: var(--lg-faint);
  /* 0.89 is the deepest dim that keeps the struck-through row >= 4.5:1 on
     the panel GRADIENT (4.58:1 at the lightest --lg-panel-grad endpoint;
     11.1 contrast audit, recomputed for the D1 material gradients — 0.85
     measured 4.31:1 there). The strike + check carry "done". */
  opacity: 0.89;
  text-decoration: line-through;
}
.lg-tutorial-check {
  opacity: 0;
  color: var(--lg-moss-bright);
  transition: opacity var(--lg-dur-fast) linear;
}
.lg-tutorial-step--done .lg-tutorial-check {
  opacity: 1;
}
/* Success flourish on the just-completed row (opacity-only pop). */
.lg-tutorial-step--confirm .lg-tutorial-check {
  animation: lg-fade var(--lg-dur-slow) var(--lg-ease-out) both;
}
/* Always-visible skip: key-cap + label, clickable only when the pointer
   is unlocked (click handler guards on pointerLockElement). */
.lg-tutorial-skip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--lg-space-2);
  align-self: stretch;
  font-family: var(--lg-font-display);
  font-size: var(--lg-text-md);
  font-weight: 600;
  letter-spacing: var(--lg-track);
  text-transform: uppercase;
  line-height: 1;
  color: var(--lg-bone-dim);
  background: transparent;
  border: 1px solid var(--lg-line);
  clip-path: var(--lg-clip-sm);
  padding: var(--lg-space-2) var(--lg-space-3);
  cursor: pointer;
  outline: none;
  pointer-events: auto;
  transition:
    background-color var(--lg-dur-fast) var(--lg-ease-out),
    border-color var(--lg-dur-fast) var(--lg-ease-out),
    color var(--lg-dur-fast) var(--lg-ease-out),
    transform var(--lg-dur-fast) var(--lg-ease-out);
}
.lg-tutorial-skip:hover {
  color: var(--lg-bone);
  background: var(--lg-panel-raised);
  border-color: var(--lg-rust);
}
.lg-tutorial-skip:active {
  transform: translateY(1px);
}
.lg-tutorial-skip:focus-visible {
  border-color: var(--lg-focus);
  box-shadow: inset 0 0 0 1px var(--lg-focus);
  color: var(--lg-bone);
}

/* ---- combat HUD [combat-hud spec; design D3] ------------------------
   One absolute, pointer-events-none layer below the overlays (z 6 < 10).
   Reads only tokens; every HUD animation is opacity-only, so the
   reduced-motion contract (degrade to fades) holds by construction. */
.lg-hud {
  position: absolute;
  inset: 0;
  z-index: 6;
  pointer-events: none;
  font-family: var(--lg-font-body);
  color: var(--lg-bone);
  transition: opacity var(--lg-dur-med) var(--lg-ease-out);
}
.lg-hud--dim { opacity: 0.5; }

.lg-hud-widget {
  position: absolute;
  display: flex;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.7);
}
.lg-hud-num {
  font-family: var(--lg-font-display);
  font-weight: 600;
  line-height: 1;
  letter-spacing: var(--lg-track);
}
.lg-hud-label {
  font-size: var(--lg-text-2xs);
  text-transform: uppercase;
  letter-spacing: var(--lg-track-wide);
  color: var(--lg-bone-dim);
}

/* top-left: health + timer */
.lg-hud-topleft {
  top: var(--lg-space-5);
  left: var(--lg-space-5);
  flex-direction: column;
  align-items: flex-start;
  gap: var(--lg-space-3);
}
.lg-hud-hp {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--lg-space-1);
  width: min(300px, 30vw);
}
/* Track + segment ticks [aaa-ui-polish 5.2]: ticks are a repeating gradient
   ON the track background — pure decoration, no extra DOM nodes; the fills
   (ghost, then real) paint above them in DOM order and the real fill's
   edge keeps tracking the exact hp fraction regardless of tick positions.
   position:relative anchors the two absolutely-positioned fills. */
.lg-hud-hp-track {
  position: relative;
  width: 100%;
  height: 10px;
  background:
    repeating-linear-gradient(
      90deg,
      var(--lg-hud-tick) 0,
      var(--lg-hud-tick) 1px,
      transparent 1px,
      transparent 10%
    ),
    var(--lg-bg-deep);
  border: 1px solid var(--lg-line-strong);
  clip-path: var(--lg-clip-sm);
}
.lg-hud-hp-ghost,
.lg-hud-hp-fill {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
}
/* Ghost-damage trail [aaa-ui-polish D5]: width driven per frame from
   src/ui/hud.ts (delay + drain tunables live in src/data/hud.ts); pale
   bone so it reads as recently-lost vitality behind the moss fill. */
.lg-hud-hp-ghost {
  width: 0%;
  background: var(--lg-hud-ghost);
}
.lg-hud-hp-fill {
  width: 100%;
  background: var(--lg-moss);
}
.lg-hud-hp--danger .lg-hud-hp-fill {
  background: var(--lg-blood-bright);
  animation: lg-hud-pulse 0.9s ease-in-out infinite;
}
.lg-hud-hp--danger .lg-hud-label {
  color: var(--lg-blood-bright);
}
.lg-hud-timer .lg-hud-num {
  font-size: var(--lg-text-lg);
  color: var(--lg-bone-dim);
}

/* top-center: wave progress */
.lg-hud-wave {
  top: var(--lg-space-5);
  left: 50%;
  transform: translateX(-50%);
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.lg-hud-wave-main {
  font-size: var(--lg-text-lg);
  letter-spacing: var(--lg-track-wide);
  text-transform: uppercase;
}
.lg-hud-wave-sub {
  font-size: var(--lg-text-xs);
  letter-spacing: var(--lg-track-wide);
  text-transform: uppercase;
  color: var(--lg-bone-dim);
}

/* top-right: score + combo */
.lg-hud-topright {
  top: var(--lg-space-5);
  right: var(--lg-space-5);
  flex-direction: column;
  align-items: flex-end;
  gap: var(--lg-space-2);
}
.lg-hud-score {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--lg-space-1);
}
.lg-hud-score-value { font-size: var(--lg-text-xl); }
.lg-hud-combo {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--lg-space-1);
}
.lg-hud-combo-count {
  font-size: var(--lg-text-lg);
  color: var(--lg-bone);
}
/* Chain-tier escalation [combat-hud spec]: color + size step per tier. */
.lg-hud-combo--t1 .lg-hud-combo-count { color: var(--lg-rust); }
.lg-hud-combo--t2 .lg-hud-combo-count,
.lg-hud-combo--t3 .lg-hud-combo-count {
  color: var(--lg-rust-bright);
  font-size: var(--lg-text-xl);
}
.lg-hud-combo--t4 .lg-hud-combo-count {
  color: var(--lg-blood-bright);
  font-size: var(--lg-text-2xl);
}
.lg-hud-combo-bar {
  width: 132px;
  height: 4px;
  background: var(--lg-bg-deep);
  border: 1px solid var(--lg-line);
}
.lg-hud-combo-bar-fill {
  width: 100%;
  height: 100%;
  background: var(--lg-rust);
}
.lg-hud-combo-bar--warn .lg-hud-combo-bar-fill {
  background: var(--lg-blood-bright);
}
/* "lost ×N" presentation: one-shot opacity fade, then animationend hides it. */
.lg-hud-combo--lost .lg-hud-combo-count {
  color: var(--lg-faint);
  font-size: var(--lg-text-lg);
  animation: lg-hud-lost 0.7s ease-out both;
}
.lg-hud-combo--lost .lg-hud-combo-bar {
  visibility: hidden;
}
/* Combo impact pulse [aaa-ui-polish D7]: one-shot scale-and-settle on the
   counter, replayed per tier escalation by hud.ts via the remove-class →
   force-reflow → add-class restart idiom (animationend removes the class).
   Transform-only, anchored at the right edge (top-right widget). Reduced
   motion swaps the keyframe to the opacity-only lg-fade (RM block). */
.lg-hud-combo-count--pulse {
  transform-origin: right center;
  animation: lg-hud-combo-pulse var(--lg-dur-pulse) var(--lg-ease-out);
}

/* bottom-left: weapon */
.lg-hud-weapon {
  bottom: var(--lg-space-5);
  left: var(--lg-space-5);
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}
.lg-hud-weapon-name {
  font-size: var(--lg-text-lg);
  text-transform: uppercase;
  letter-spacing: var(--lg-track-wide);
}
.lg-hud-weapon-pips {
  font-size: var(--lg-text-sm);
  color: var(--lg-rust-bright);
  letter-spacing: 0.2em;
}

@keyframes lg-hud-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}
@keyframes lg-hud-lost {
  from { opacity: 1; }
  to { opacity: 0; }
}
/* Combo impact pulse [aaa-ui-polish D7]: quick scale up, settle back. */
@keyframes lg-hud-combo-pulse {
  0% { transform: scale(1); }
  35% { transform: scale(1.3); }
  100% { transform: scale(1); }
}

/* ---- world-anchored score popups [combat-hud spec; design D5] --------
   One pooled, absolute, pointer-events-none layer (popups.ts owns the 12
   divs — the DOM node count is fixed for the page's lifetime). Z 5: above
   the canvas, below the HUD chrome (6) and the overlays (10); the damage
   vignette (z 5, later in DOM order) paints over popups at low HP, which
   reads as intentional diegetic darkening. Position/motion are driven per
   frame from popups.ts via transform + opacity only — no keyframes here,
   and the JS side skips the rise/scale under prefers-reduced-motion, so
   the reduced-motion contract (degrade to fades) holds by construction. */
#lg-popups {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 5;
}
.lg-popup {
  position: absolute;
  top: 0;
  left: 0;
  font-family: var(--lg-font-display);
  font-weight: 600;
  font-size: var(--lg-text-2xl);
  line-height: 1;
  letter-spacing: var(--lg-track);
  text-transform: uppercase;
  white-space: nowrap;
  color: var(--lg-rust-bright);
  text-shadow: 0 2px 14px rgba(0, 0, 0, 0.85);
  will-change: transform, opacity;
}
.lg-popup--named {
  color: var(--lg-rust-bright);
}
.lg-popup--combo {
  color: var(--lg-bone);
}

/* ---- cinematic chrome layer [aaa-ui-polish D2; ui-visual-identity] ---
   ONE static div (#lg-chrome), created ONCE at UI boot (game.ts
   constructor → ensureUIChrome(); guarded singleton below) and never
   touched again. Full z stack: canvas < #lg-chrome (4) < #lg-popups (5) <
   damage vignette (5) < .lg-hud / .lg-tutorial (6) < overlays (10), so
   grain/vignette sit over the 3D view while every text layer stays
   readable above them. pointer-events: none — clicks pass through to the
   canvas/controls beneath (pseudo-elements are not hit-tested separately).
   Layer split: the vignette gradient paints on the element background and
   the grain tile rides ::before, so the grain-only --lg-chrome-opacity
   does not fade the vignette — two layers, zero extra DOM nodes. STATIC by
   construction: no animation or transition is ever attached here, so the
   reduced-motion contract (grain never animates) holds with and without
   the request, and there is no per-frame cost of any kind. */
#lg-chrome {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 4;
  background: radial-gradient(
    ellipse at center,
    var(--lg-vignette-inner) var(--lg-vignette-inner-stop),
    var(--lg-vignette-outer) 100%
  );
}
#lg-chrome::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image: url('${LG_GRAIN_URI}');
  background-repeat: repeat;
  opacity: var(--lg-chrome-opacity);
}

/* ---- keyframes (reduced-motion block below degrades every one) ---- */
@keyframes lg-overlay-in {
  from { opacity: 0; transform: translateY(12px); }
  to   { opacity: 1; transform: translateY(0); }
}
/* Wave-banner slam [aaa-ui-polish D8]: scale settle + tracking tighten +
   opacity ramp in ONE timeline; the -50% centering transform is carried
   through every keyframe. The settle dips to 0.985 before resting at 1 so
   the landing reads as impact. */
@keyframes lg-banner-in {
  0% {
    opacity: 0;
    transform: translateX(-50%) scale(1.45);
    letter-spacing: 0.34em;
  }
  40% { opacity: 1; }
  62% { transform: translateX(-50%) scale(0.985); }
  100% {
    opacity: 1;
    transform: translateX(-50%) scale(1);
    letter-spacing: var(--lg-track-wide);
  }
}
/* One-shot underline flash on the banner's flanking rules [D8]: bright
   rust + rust glow bloom in the first half, settle back to the resting
   hairline; the scaleX stretch mirrors the slam's press-past. */
@keyframes lg-banner-rule-flash {
  0% {
    opacity: 0;
    transform: scaleX(0.3);
    background: var(--lg-rust-bright);
    box-shadow: 0 0 14px var(--lg-glow-accent);
  }
  35% {
    opacity: 1;
    transform: scaleX(1.2);
  }
  60% {
    background: var(--lg-rust-bright);
    box-shadow: 0 0 14px var(--lg-glow-accent);
  }
  100% {
    opacity: 1;
    transform: scaleX(1);
    background: var(--lg-rust);
    box-shadow: 0 0 0 transparent;
  }
}
@keyframes lg-fade {
  from { opacity: 0; }
  to   { opacity: 1; }
}
@keyframes lg-results-best-in {
  from { opacity: 0; transform: scale(0.85); }
  to   { opacity: 1; transform: scale(1); }
}
@keyframes lg-death-in {
  from { opacity: 0; letter-spacing: 0.35em; }
  to   { opacity: 1; letter-spacing: var(--lg-track-wide); }
}
/* Grade stamp-in [aaa-ui-polish D8; endgame-screens spec]: slam down from
   1.6, press past to 0.92, settle at 1. The accent flash (brightness lift +
   a currentColor bloom — currentColor resolves to whichever band class is
   set, so one keyframe serves S/A/B/C/D) plays in the first ~40% and is
   fully gone by the end. The color property is never animated, so the
   band classes own it throughout; fill-mode both parks the element at the
   100% state, which equals the base style (scale 1, no filter, no shadow). */
@keyframes lg-grade-stamp {
  0% {
    opacity: 0;
    transform: scale(1.6);
    filter: brightness(1.35);
    text-shadow: 0 0 24px currentColor;
  }
  25% { opacity: 1; }
  40% {
    transform: scale(0.92);
    filter: brightness(1.35);
    text-shadow: 0 0 24px currentColor;
  }
  70% {
    transform: scale(1.04);
    filter: none;
    text-shadow: none;
  }
  100% {
    opacity: 1;
    transform: scale(1);
    filter: none;
    text-shadow: none;
  }
}
/* Entrance cascade element reveal [D3]: small rise + fade. Reduced motion
   swaps this for the opacity-only lg-fade with zero delay (RM block). */
@keyframes lg-cascade-in {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
/* Menu title reveal [D8]: the death title's language (opacity + tracking
   settle) retargeted to the title's own resting tracking. */
@keyframes lg-title-in {
  from { opacity: 0; letter-spacing: 0.35em; }
  to   { opacity: 1; letter-spacing: var(--lg-track-title); }
}
/* Accent divider draw-in [D8]: one scaleX from the center. */
@keyframes lg-title-divider-in {
  from { transform: scaleX(0); }
  to   { transform: scaleX(1); }
}

/* ---- reduced motion [spec: Motion respects reduced-motion] ----------
   Every keyframe animation degrades to an opacity-only fade and every
   transition drops its transform channel. Layout transforms (the -50%
   centering on .lg-banner/.lg-hint) are untouched because the fade
   keyframes never animate transform. */
@media (prefers-reduced-motion: reduce) {
  .lg-overlay {
    animation-name: lg-fade;
    animation-timing-function: linear;
  }
  .lg-banner {
    animation-name: lg-fade;
    animation-timing-function: linear;
  }
  /* Banner slam [D8]: the element fades (above); the flanking rules drop
     their one-shot flash entirely and rest static — the parent's fade
     covers their opacity. */
  .lg-banner::before,
  .lg-banner::after {
    animation: none;
  }
  /* Cascade collapse [D3]: every cascading element loses its stagger delay
     and degrades to the opacity-only fade — the whole overlay appears as
     ONE simultaneous fade with no per-element movement. */
  .lg-anim {
    animation-name: lg-fade;
    animation-delay: 0s;
    animation-timing-function: linear;
  }
  /* Sheen sweep dropped for free [D4]: narrowing transition-property to
     color/box-shadow channels removes the ::after strip's transform
     transition, so on hover it snaps between its two clipped-invisible
     parked positions — no sweep, color transition only. */
  .lg-btn,
  .lg-chip,
  .lg-btn::before,
  .lg-chip::before,
  .lg-btn::after,
  .lg-chip::after,
  .lg-tutorial-skip,
  .lg-radio-group label {
    transition-property: background-color, border-color, color, box-shadow;
    transition-timing-function: linear;
  }
  .lg-btn:active,
  .lg-chip:active,
  .lg-tutorial-skip:active {
    transform: none;
  }
  /* Endgame animations degrade to plain fades [endgame-screens spec]:
     the NEW BEST celebration drops its scale pop, the death title drops
     its tracking move, and the grade stamp [D8] drops its scale + accent
     flash for a plain fade (cascade delay collapsed like .lg-anim).
     Static glow accents need no retarget. The results tally skips its
     count-up in JS. */
  .lg-results-best {
    animation-name: lg-fade;
    animation-timing-function: linear;
    animation-delay: 0s; /* cascade slot collapsed too [D3] */
  }
  .lg-results-grade {
    animation-name: lg-fade;
    animation-timing-function: linear;
    animation-delay: 0s;
  }
  .lg-death-title {
    animation-name: lg-fade;
    animation-timing-function: linear;
  }
  /* Menu title [D8]: plain fade; divider visible without motion. */
  .lg-title {
    animation-name: lg-fade;
    animation-timing-function: linear;
  }
  .lg-title::after {
    animation: none;
  }
  /* Combo impact pulse [aaa-ui-polish D7]: opacity-only flash, no scale. */
  .lg-hud-combo-count--pulse {
    animation-name: lg-fade;
    animation-timing-function: linear;
  }
}
`;

/** Inject shared UI styles into <head> (idempotent). */
export function injectUIStyles(): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const style = document.createElement('style');
  style.textContent = UI_CSS;
  document.head.appendChild(style);
}

/**
 * Create the static cinematic chrome layer (#lg-chrome) [aaa-ui-polish
 * D2] — vignette + film grain above the canvas, below popups (5), HUD (6)
 * and overlays (10). Called ONCE from game.ts's constructor (the UI boot
 * path). The document-id lookup makes this a guarded singleton: any later
 * call (a second Game instance, dev HMR re-running the module) can never
 * duplicate the layer, so there is exactly one #lg-chrome per document,
 * created at boot and then static forever — no per-frame JS, no animation
 * (see the CSS block; the reduced-motion contract holds by construction).
 * Injects the shared stylesheet first (idempotent) so the layer is styled
 * even though this runs ahead of the first overlay constructor.
 */
export function ensureUIChrome(parent: HTMLElement): void {
  injectUIStyles();
  if (document.getElementById('lg-chrome') !== null) return;
  const chrome = document.createElement('div');
  chrome.id = 'lg-chrome';
  // First child of the UI root: below every later sibling in DOM order as
  // well as in z-index (4 < 5/6/10).
  parent.insertBefore(chrome, parent.firstChild);
}

/** Create a DOM element with class and optional children. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  ...children: (string | Node)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  for (const c of children) {
    if (typeof c === 'string') e.appendChild(document.createTextNode(c));
    else e.appendChild(c);
  }
  return e;
}

/**
 * Opt an element into the overlay entrance cascade [aaa-ui-polish D3]:
 * adds .lg-anim and sets its 0-based index as the inline custom property
 * --lg-i (delay = --lg-i × --lg-stagger, see the .lg-anim rule). Call ONCE
 * at construction — the overlays are static structures, and because they
 * hide via .hidden (display:none), the CSS animation restarts on every
 * show() and replays the sequence. Elements that own a dedicated reveal
 * keyframe (menu/death titles, results best line) must NOT be passed here;
 * give them an inline --lg-i only. Generic so callers keep element types.
 */
export function cascade<T extends HTMLElement>(element: T, index: number): T {
  element.classList.add('lg-anim');
  element.style.setProperty('--lg-i', String(index));
  return element;
}
