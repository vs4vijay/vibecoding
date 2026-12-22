# Proposal: AAA UI Polish — Cinematic Visual Fidelity Pass

## Why

The `ui-ux-overhaul` change (complete, this repo) gave the game a coherent "hunter" identity — token sheet, condensed display font, clipped-corner components, a working HUD, and synth SFX. It reads as *competent*, not as a shipped AAA title: surfaces are flat single-color fills, overlays appear with no choreography, the health bar is a plain rectangle that snaps to new values, the wave banner fades in politely, and the menu title is plain text on a flat scrim. The gap between this and the cinematic, material, motion-choreographed UI of AAA games is pure presentation polish — the sim, flows, and information architecture are done and should not move.

## What Changes

A presentation-only fidelity pass across every overlay. Assumption recorded: "AAA look" = materials + depth + motion choreography + HUD flourishes on the existing surfaces; flows, IA, controls, and copy stay as shipped by `ui-ux-overhaul`.

- **Material system**: panels/buttons/chips gain layered depth — gradient surfaces, inset edge highlights, corner-bracket details, soft glows — all as new tokens in the `dom.ts` token sheet; no per-overlay hardcoded colors (extends the existing token discipline).
- **Cinematic chrome layer**: one static film-grain + vignette treatment over the canvas under the overlays; menu/pause scrims get a subtle frosted-glass treatment. Static and opacity-based, so the reduced-motion contract holds by construction.
- **Entrance choreography**: overlays no longer pop in as one block — title, sections, and actions reveal in a staggered cascade (per-element `animation-delay` from a token); the menu title gets a layered treatment (gradient fill, glow, animated rust divider; tracking-settle reveal like the death title).
- **HUD flourishes**: classic AAA ghost-damage bar (a trailing fill drains toward the real hp value after a short delay), segment ticks on the hp track, animated score ticker (value chases its target on the render path), and a one-shot impact pulse on combo-tier escalation. All diff-before-write / transform-and-opacity only, all timings as `src/data/hud.ts` tunables.
- **Banner slam**: wave/KO banners slam in (scale + tracking settle + one-shot underline flash) instead of fading.
- **Endgame polish**: results grade stamps in with an impact treatment; NEW BEST and death title get glow accents; results/death/pause panels adopt the material system.
- **No functional changes**: no new keys, no flow changes, no SFX additions, no sim/render-arch changes; every existing `data-ui` selector and test stays green.

## Capabilities

### New Capabilities

(None — the capability paths below extend the completed-but-unarchived `ui-ux-overhaul` change; its deltas were never synced into `openspec/specs/`, so from the spec tree's perspective these are new files at the same paths.)

- `ui-visual-identity`: material/depth token system, cinematic chrome layer (grain/vignette/frosted scrims), staggered entrance choreography, hover/selection flourishes, menu title treatment — all under the existing token-sheet + reduced-motion + contrast rules.
- `combat-hud`: ghost-damage health bar, segment ticks, score ticker, combo impact pulse — render-path-only, diff-before-write, tunable.
- `menu-flow`: cinematic menu presentation (staggered reveal, title treatment, frosted scrim) with the existing explicit-start flow untouched.
- `endgame-screens`: cinematic results stamp-in, glow-accented celebrations, material-treated endgame panels.

### Modified Capabilities

(none — `openspec/specs/` is empty; see note above)

## Impact

- **Code**: `src/ui/dom.ts` (new tokens + component CSS + chrome/choreography classes — the bulk), `src/ui/hud.ts` (ghost bar + ticker derivation, exported pure helpers for tests), `src/ui/menu.ts`, `src/ui/results.ts`, `src/ui/death.ts`, `src/ui/pause.ts`, `src/ui/popups.ts` (class/token adoption only), `src/data/hud.ts` (new pure-data tunables: ghost-bar delay/drain, ticker behavior, stagger delay, grain opacity, banner timings). `game.ts` only keeps feeding the existing HUD snapshot — ghost-bar/ticker state derives inside the overlay from the values it already receives.
- **Constraints respected**: DOM-only UI; zero steady-state DOM node growth (chrome = 2 static divs, ghost bar = 1 extra div in the existing hp widget); animations confined to transform/opacity (one-shot letter-spacing reveals follow the existing death-title precedent); reduced-motion degrades everything to fades; contrast audits re-checked for any new text/accent treatment; no sim, combat, or determinism surface touched.
- **Tests**: new vitest coverage for the exported pure helpers (ghost-bar drain model, score-ticker chase); existing suites must stay green (`data-ui` selectors unchanged); live browser screenshot pass with evidence per AGENTS.md verification expectations.
- **Dependencies**: none — no new packages, no new font/asset files (grain is an inline SVG `feTurbulence` data-URI).
