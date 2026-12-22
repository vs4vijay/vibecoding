# Proposal

## Why

Tank Racer is feature-complete (4 circuits, 3 tanks, championship, ghost, 2P, touch, gamepad) but its UI is a stack of independently-grown text widgets and its reward structure stops at "finish position + best lap". There is no score to chase, no goal short of 1st place, and no celebration of *how* you raced — the hooks that make arcade combat racers (Burnout, Mario Kart, the original Tank Racer) replayable. Meanwhile the HUD/screens have drifted into inconsistent margins (16/20/24px), mixed sizes, and a dense all-text title card, so the presentation undersells a game that already feels good to drive.

## What Changes

- **Visual design system**: CSS design tokens (spacing scale, accent palette, panel style, type scale) applied across HUD and screens; one normalized margin/alignment grid; readable panels behind widgets; entrance animations that respect `prefers-reduced-motion`. No DOM id/CSS-class removals that 2P split-screen depends on — this is an alignment/consistency pass on the existing layout.
- **Title screen as arcade attract mode**: the world camera slowly flies the selected track's spline behind the title card; the card gains a canvas-drawn track map preview (reuses minimap outline code), per-track medal + best-time display, and a clearer selected-item hierarchy with key-cap styled hints.
- **Skill score + combo chain**: points for shell hits, wrecks, near-misses (fast close pass without contact), and sustained drifts; a combo multiplier (×1–×5) that decays after ~3s without a scoring event; per-track best score persisted and celebrated like best lap; HUD score + combo readout per human player (both halves in 2P).
- **Perfect-start launch boost**: holding accelerate as "GO!" lands within a short timing window grants a brief ×1.3 boost with a "PERFECT START!" banner + sting; untimed or too-early starts get nothing (no stall penalty).
- **Goal ladder on results**: finishing rows show the gap to the finisher directly ahead ("+0.84s behind RIVAL-1"); per-track bronze/silver/gold medal target total times (in `TrackDef`, tuned via `scripts/sim-ai.ts`) awarded on results and displayed on the title screen.
- **Habit hooks**: one-time contextual hints for new players (perfect-start tip at first countdown, crate/power-up tip, low-health shield tip — localStorage-flagged, once each); a display-only "DAY N STREAK" pill on the title screen counting consecutive calendar days played.
- **New pure-logic module** `src/score.ts` (score events, combo decay, near-miss/drift detection helpers, medal thresholds) with bun tests; no new dependencies, no assets, no network.

Out of scope: new tracks/tanks/modes, physics or AI behavior changes beyond the perfect-start boost, multiplayer balance changes, leaderboard backends, paid/reward streak mechanics.

## Capabilities

### New Capabilities
- `visual-design-system`: shared design tokens and alignment rules for all HUD widgets and screen overlays (spacing, type scale, panel treatment, motion rules incl. reduced-motion).
- `title-attract-mode`: title-screen presentation — attract camera, track map preview, medal/best-time goals display, streak pill, onboarding hint surface.
- `skill-score`: score events, combo multiplier, HUD presentation per human player, best-score persistence and celebration.
- `reward-loop`: perfect-start launch boost, results gap-to-ahead, per-track medal thresholds and awards.

### Modified Capabilities
(none — `openspec/specs/` is empty; the unarchived `race-feedback-hud-juice` change owns `race-feedback`/`race-vfx` and is untouched by this change)

## Impact

- **Code**: `src/style.css` (tokens + alignment pass), `src/screens.ts` (title/results/podium restructure), `src/hud.ts` (score/combo widget per panel), `src/game.ts` (scoring orchestration, perfect-start timing, attract camera, streak/hints persistence), new `src/score.ts` (pure logic), `src/track.ts` (medal times in `TrackDef`), `src/audio.ts` (score blip, perfect-start sting, medal fanfare), `src/juice.ts` (near-miss flash hook).
- **Tests**: new `tests/score.test.ts` (pure scoring, combo decay, near-miss, medals); existing tests must stay green.
- **Conventions honored**: `bun` (never npm), no external assets (medal icons as text/CSS glyphs), all new DOM transient events follow the established remove→reflow→add one-shot class idiom, `prefers-reduced-motion` fallbacks for every new animation.
- **Risk notes**: scoring must not slow the sim (pure functions, cached DOM writes like existing HUD); 2P split-screen keeps one DOM structure per half; perfect-start boost is humans-only so AI grid behavior is unchanged.
