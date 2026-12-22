# Design

## Context

The UI is one stylesheet (`src/style.css`, ~1.8k lines: `:root` tokens, HUD widgets, screen cards, 2P halves, touch controls, responsive blocks, one consolidated `prefers-reduced-motion` block) plus two DOM builders — `src/hud.ts` (widgets created once via `createElement`, per-frame writes through cached refs) and `src/screens.ts` (lazy-built title/countdown/results/podium overlays, `replayAnimation` one-shot class idiom). The global font is `"Courier New", monospace`. Both prior UI changes are implemented but unarchived, so `openspec/specs/` is empty and deltas are change-local ADDED requirements. Constraints that shape the design: **zero binary assets** (`docs/GAMES.md`) — no bundled webfonts or images; all widget positions, 2P split integrity, responsive breakpoints and reduced-motion fallbacks are contractual (see the spec deltas); pure-logic tests must stay green and UI is verified live with `playwright-cli`.

## Goals / Non-Goals

**Goals:**
- A coherent AAA racing-game presentation: DIN-style display typography, angular chamfered panels, framed HUD instruments, cinematic title/results/podium treatment, motion with reduced-motion parity.
- Achieve it almost entirely in CSS + small DOM-structure additions; zero new dependencies, zero assets.

**Non-Goals:**
- Any gameplay, physics, AI, audio or state-machine changes (`game.ts` etc. untouched except, at most, no changes at all).
- Changing widget positions, controls, data flow, or the `Screens`/`Hud` TypeScript APIs.
- Restyling the 3D scene (low-poly PS1 look stays); no textures, models or post-processing.
- Replacing the token system — it is extended (new vars + richer values), not swapped.

## Decisions

**D1 — Typography: system DIN-style stack, no webfonts.**
`font-family: "Bahnschrift", "DIN Alternate", "Franklin Gothic Medium", "Roboto Condensed", "Arial Narrow", system-ui, sans-serif` set once at `html, body`. Bahnschrift ships with Windows 10+, DIN Alternate with macOS/iOS, Roboto Condensed is common on Android; the tail degrades gracefully. *Alternatives:* bundling an open font (@fontsource woff2) — rejected, violates the zero-binary-assets convention; Google Fonts `<link>` — rejected, runtime network fetch breaks offline/self-contained Pages builds. The AAA identity is carried by *treatment* as much as face: heavy weights, uppercase + letter-spacing on display text, `font-variant-numeric: tabular-nums` (already used) for readouts. Font metrics vary per OS, so no text box may depend on exact glyph widths.

**D2 — Panels: CSS `clip-path` chamfers + layered fills, `drop-shadow` for depth.**
One chamfer system as utility classes at three scales (card, plaque, button) parameterized by a `--chamfer` var; corners cut diagonally (top-left + bottom-right for cards, mirrored per half in 2P). Because `clip-path` clips borders and box-shadows, depth comes from `filter: drop-shadow()` on the clipped element and the hairline edge highlight from a layered `linear-gradient` border simulated on a `::before` inset layer. Fill: the existing `--panel-bg` deepened (≈0.78 alpha) with a subtle top-to-bottom gradient. *Alternatives:* SVG/data-URI backgrounds (allowed — text-based — but harder to keep one responsive system); plain border-radius 0 + corner notch overlays (fragile stacking). Cost is bounded: drop-shadow filters apply only to static containers (~10 elements, ~8 max in 2P), never to per-frame-updated value nodes.

**D3 — HUD framing: wrap existing nodes, keep the writer contract.**
`hud.ts` restructures DOM only by adding wrapper/decoration elements around the existing cached refs (plaque around speed, ordinal plaque around position, notch overlay on the health bar, framed power-up slot, keycap chips around hint keys). The per-frame cached-writer pattern is unchanged — value nodes stay the same elements the refs point at, so no per-frame style thrash is added. Health-bar segments are a pure-CSS `repeating-linear-gradient` notch overlay above the existing fill (width transition keeps working); the low-HP pulse classes stay as-is. Icons are minimal inline SVG or CSS chevrons only where they add legibility (power-up slot, wrong-way arrow) — no icon library.

**D4 — Screen presentation: decorative wrappers + class hooks in `screens.ts`.**
Title logo: existing `<h1>` gets a layered treatment (stacked text-shadow, gradient-filled text via background-clip, chrome rule lines) — still plain text, no images. Menu rows (track/tank selectors): selected state gains an accent left-bar + glow (`box-shadow`) + slight brightness step; the existing selection re-render path drives it, no new state. Results: zebra rows + accent highlight bar on human rows; medal/new-record callouts get a `.callout` class with a one-shot shine sweep. Podium: metallic `linear-gradient` fills per tier on the existing `.podium-step.gold/.silver/.bronze`. Backdrop: an edge-only vignette on `#screens` — deliberately *not* a full dim, so the attract-mode flyover stays the star of the title screen.

**D5 — Motion: extend the established idiom; one reduced-motion home.**
New keyframes: staggered card entrance (slide-up + fade, per-child `animation-delay`, each element settled < ~1.5s), countdown punch-in (scale 1.6→1 + blur→0 per step, reusing `replayAnimation`), callout shine sweep, selection glow pulse. Screen-to-screen "transitions" are implemented as these entrance animations on each card show — the player-visible effect is slide+fade, with no departure-animation state machine to get stuck. All new keyframes are re-pointed to opacity-only in the single existing reduced-motion block (`style.css` end). Animations attach only to non-interactive or `pointer-events: none` decoration, so menus are operable mid-entrance.

**D6 — Delivery order: CSS-first, surfaces sequenced, selector names preserved.**
Work per surface (tokens/panels → HUD → title → results/podium → countdown/banners/toasts → touch/responsive), keeping every existing selector working; add classes/wrappers only where the design needs hooks. `bun run typecheck`, `bun test`, `bun run build` stay green per task; live `playwright-cli` passes per surface with screenshots (desktop, 2P, ≤700px phone, reduced-motion emulation). Exact visual tunables (chamfer sizes, gradient stops, glow strengths) are feel-tuned during implementation and recorded in the token block.

## Risks / Trade-offs

- [`clip-path` clips borders/shadows] → `drop-shadow` + gradient edge-layer technique (D2); verify each card and plaque shape on all four circuits.
- [Font fallback renders differently per OS] → tolerant sizes/spacing (no fixed-width text boxes), verify in Chromium with DIN Alternate present *and* with the stack forced to the `sans-serif` fallback via devtools override.
- [`drop-shadow`/gradient cost on HUD] → filters on static containers only (D2/D3); HUD update path unchanged; sanity-check frame rate on the dev server.
- [2P halves are tighter than 1P] → per-half overrides already exist; halve chamfer size via the `--chamfer` var in `.hud-half` and re-verify no overlap with the centered minimap.
- [New look clashes with the unarchived addictive-ui-polish spec's "one card style" wording] → it still holds — one shared system, just richer; the two deltas' requirement names are distinct and merge cleanly at archive.
- [Phone viewport: chamfers + plaques eat space] → D6 touch/responsive pass shrinks chamfers and compresses plaque padding at ≤700px; spec requires zero new overlap.

## Migration Plan

Single change set on top of the current main: CSS rewrite + additive DOM tweaks in `hud.ts`/`screens.ts`. No data or API migrations (localStorage contract untouched). Rollback = revert the implementation commit; no partial states to support.

## Open Questions

None blocking. Visual tunables (chamfer size, gradient stops, glow strength) are intentionally resolved by feel during implementation and recorded as token values.
