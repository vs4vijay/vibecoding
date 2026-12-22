# Design: AAA UI Polish

## Context

`ui-ux-overhaul` shipped the current stack this change builds on (all observed in code):

- `src/ui/dom.ts` — one injected CSS string, `:root`-scoped `--lg-*` token sheet (hunter palette, type scale, spacing, motion durations, clip polygons), shared component classes (`.lg-btn`, `.lg-chip`, `.lg-panel`, `.lg-banner`, `.lg-key`), and a reduced-motion block that retargets every keyframe to `lg-fade`. Fonts load via Vite `?url` imports.
- `src/ui/hud.ts` — `HudOverlay.sync(snapshot)` called from `game.ts`'s render tick with a preallocated, game-mutated snapshot (`HudRawInput`); the overlay diffs every field before writing DOM. Exported pure derivation helpers (`deriveHudData`, etc.) are unit-tested in `tests/ui/hudData.test.ts`. Popups skip motion under `prefers-reduced-motion` via a JS `matchMedia` check — a UI-layer precedent for motion queries.
- `src/ui/popups.ts` — pooled transform/opacity popup layer (z 5); HUD chrome is z 6; overlays z 10.
- `src/data/hud.ts` — the HUD/endgame tunable file (popup lifetime/cap, tally duration, grade thresholds, SFX gains).
- Layering to respect: canvas < `#lg-popups` (5) < `.lg-hud` (6) < overlays (10). Playwright tests target stable `data-ui` attributes.

Constraints that shape the design: token-sheet discipline (no hardcoded colors/fonts in overlays), reduced-motion degrades to fades, contrast floors are audited in comments (e.g. `--lg-faint` at 5.99:1 on panels), zero steady-state allocation on the render path, `src/data/` owns gameplay-adjacent numbers, no new runtime dependencies.

## Goals / Non-Goals

**Goals:**
- Layered material depth, cinematic chrome, and choreographed motion across all overlays, all token-driven.
- HUD flourishes (ghost bar, ticks, ticker, combo pulse) with zero new render-path allocation and diff-before-write preserved.
- Pure, unit-testable derivation helpers for everything the HUD computes.
- Full suite + typecheck green; evidence screenshots per AGENTS.md.

**Non-Goals:**
- No changes to flows, IA, copy, bindings, focus logic, persistence, or SFX patches.
- No sim/render-arch changes; no new DOM pools; no canvas/WebGL UI.
- No animated grain, no video/lightfield assets, no new fonts.
- No redesign of tutorial panel structure (it inherits the material system via shared classes).

## Decisions

### D1. Materials: layered CSS on the existing component classes, no new DOM
`.lg-panel`, `.lg-btn`, `.lg-chip` gain depth from new tokens (`--lg-panel-grad`, `--lg-edge-light`, `--lg-glow-accent`, bracket color) applied as: gradient backgrounds, `inset` box-shadows for the top edge highlight and inner ambience, and `::before/::after` corner brackets on `.lg-panel`. Rationale: keeps the token discipline and the existing clip geometry; alternatives rejected — a second stylesheet (same thing, more indirection) and reworking components into layered DOM (node growth, selector churn, test breakage).
**clip-path gotcha (corrected during apply, verified by A/B pixel measurement):** outer `box-shadow` is clipped away by `clip-path` — and so is a same-element `filter: drop-shadow()`: Chromium paints `clip-path` after `filter` on the SAME element, so the halo is clipped too. The working mechanism: the clipped surface (clip-path polygon + gradient + inset shadows) lives on the component's `::before` pseudo-element and the ambient `drop-shadow()` filter sits on the element itself, which is unclipped — the halo escapes and follows the clipped shape. `.lg-panel` keeps inset-only depth by design (the outer glow is a spec requirement on accent surfaces, and the panel's both pseudos carry the corner brackets); `.lg-key` is unclipped, so a plain outer `box-shadow` works there. Inner highlights use `inset` shadows (inside the clip region). Inherently low-selectivity elements (banner, popups) keep their existing text shadows.

### D2. Chrome: one static `#lg-chrome` div, inline SVG grain data-URI, frost only where the game is already idle
A single `position:absolute; inset:0; pointer-events:none` div is inserted once at UI boot: a vignette `radial-gradient` plus a grain tile from an inline SVG `feTurbulence` data-URI (repeats, `opacity: var(--lg-chrome-opacity)`) — no asset file, no 404, subpath-safe (favicon precedent). Z-index 4: above canvas, below popups (5), HUD (6), overlays (10) so all text stays readable. Menu/pause scrims add a `--frost` modifier (`backdrop-filter: blur(...) saturate(...)` with an `@supports` fallback to the existing deep scrim), gated to menu/pause only — the two states where the scene is idle or paused, never mid-combat.
Alternatives rejected: animated grain (continuous compositing cost + reduced-motion conflict), per-overlay vignettes (four copies of one thing), backdrop-filter in combat (GPU cost over a live WebGL canvas).

### D3. Cascade: `--lg-i` index custom property × `--lg-stagger` token
Overlays opt elements into the reveal cascade with `style="--lg-i:N"` and a `.lg-anim` class; delay is `calc(var(--lg-i) * var(--lg-stagger))`. `show()` paths set indexes once at construction (overlays rebuild rarely; menu/pause/results/death are static structures). Reduced-motion block forces `animation-delay: 0s` + `lg-fade` so the cascade collapses to one simultaneous fade, per spec.
Alternative rejected: JS-driven sequencing (rAF timers) — more code, no test benefit, and CSS already owns the motion language.

### D4. Flourish: `::after` sheen sweep on `.lg-btn`/`.lg-chip`
A skewed gradient strip translates across the surface on hover (`transform: translateX(-130%) → 130%`, transition-triggered), clipped by the component's existing clip-path. Transform-only; the reduced-motion block already narrows transition-property to color/box-shadow channels, which drops the sweep for free.
Alternative rejected: `background-position` animation (paints every frame) and JS hover handlers (state for no gain).

### D5. Ghost bar: overlay-side state machine clocked by `runMs`
`hud.ts` adds one ghost fill div inside the existing `.lg-hud-hp-track`. `HudOverlay` keeps `ghostFraction`, `ghostDelayUntilMs`; on a detected hp decrease it sets `ghostFraction` to the pre-damage fraction and `ghostDelayUntilMs = runMs + GHOST_DELAY_MS`; past the delay it drains linearly toward `hpFraction` over `GHOST_DRAIN_MS`; healing or reaching the target idles it. The clock is `runMs` — already in the snapshot, monotonic, and frozen during pause, which is exactly the desired drain behavior, and it adds **no new snapshot fields** (spec: driven from values the HUD already receives).
The drain model is exported as a pure function `deriveGhostBar(state, hpFraction, runMs)` (same pattern as `deriveHudData`) so vitest pins the state machine without DOM. Reduced motion (one `matchMedia` read at construct, popups precedent) skips the ghost entirely.

### D6. Score ticker: pure chase function, diff-before-write unchanged
Displayed value chases the actual: `deriveTicker(displayed, actual)` returns `min(actual, displayed + max(TICKER_MIN_STEP, ceil((actual − displayed) × TICKER_CHASE_FRACTION)))` — bounded per-frame movement, converging exactly; exported and unit-tested. The HUD writes it through the existing diff path, so DOM writes stay proportional to change. The sim score is untouched; the ticker is presentation-only on the value the snapshot already carries. Reduced motion: display snaps to actual.

### D7. Combo pulse: tier-edge one-shot class restart
The overlay tracks last-seen `comboTier`; on increase it replays a one-shot scale-and-settle keyframe on the counter via the remove-class → force-reflow → add-class restart idiom (allocation-free). Reduced-motion block swaps the keyframe to an opacity-only flash (established pattern).

### D8. Banner slam and title treatment: keyframe upgrades within the existing motion language
`lg-banner-in` becomes a slam (scale-down settle + letter-spacing tightening + one-shot underline flash on the `::before/::after` rules). The menu title gets `background-clip: text` gradient fill with an accent divider that draws in via `scaleX`. **Gradient-text gotcha:** `text-shadow` on clipped text renders the shadow of the transparent fill through the gradient — the title glow uses `filter: drop-shadow()` instead. Both reveals use the opacity + letter-spacing pattern the death title already establishes; both retarget to `lg-fade` in the reduced-motion block.

### D9. Tunables split: feedback timings in `src/data/hud.ts`, presentation durations stay CSS tokens
Ghost delay/drain, ticker step/fraction land in `src/data/hud.ts` (`GHOST_DELAY_MS`, `GHOST_DRAIN_MS`, `TICKER_MIN_STEP`, `TICKER_CHASE_FRACTION`) because they shape perceived feedback of sim events — the same category as popup lifetime and tally duration. Purely presentational cadence (stagger, sheen, slam durations, grain opacity) stays as `--lg-*` tokens next to the existing `--lg-dur-*` family, matching how the prior change handled banner/tally durations vs. ledger numbers.

## Risks / Trade-offs

- **clip-path clips shadows** → inset shadows + `drop-shadow()` (D1); verified in the evidence pass.
- **`backdrop-filter` cost over WebGL** → frost gated to menu/pause only, `@supports` fallback to deep scrim, GPU-composited static blur; if the evidence pass shows frame cost, the fallback becomes the default (spec says "frosted-glass treatment", which the deep-scrim fallback visually approximates — a documented degrade, not a spec break).
- **Gradient text + glow artifact** → `drop-shadow()` not `text-shadow` (D8).
- **Ghost/ticker make the HUD "lie" briefly** → they are bounded, converge exactly, and pause with the run; specs pin convergence and the unchanged reporting requirement (`combat-hud` "HUD reporting unchanged").
- **Playwright flakiness vs. new one-shots** → no selector changes; existing tests may emulate reduced motion as before; one-shots end in a settled state.
- **`matchMedia` in a UI module** → presentation-only concern, popups already do it; sim determinism untouched.
- **`runMs` as UI clock is off-label** → documented (D5); if a future feature needs a UI clock that runs while paused, add an explicit `hudNowMs` snapshot field then.

## Migration Plan

Additive CSS, two static divs (chrome + ghost fill), and pure helpers. No storage keys, no asset pipeline, no API changes; `data-ui` selectors untouched. Rollback = revert the change commit. Evidence screenshots re-shot for menu/tutorial/combat/results/death/pause into the change's `evidence/` directory.

## Open Questions

None blocking. Grain tile scale/opacity, stagger cadence, and the sheen timing are calibrated during implementation via the browser evidence pass — data/token edits, not spec changes.
