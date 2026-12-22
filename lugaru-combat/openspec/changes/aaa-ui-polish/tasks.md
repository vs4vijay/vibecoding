# Tasks

## 1. Tunables

- [x] 1.1 Add `GHOST_DELAY_MS`, `GHOST_DRAIN_MS`, `TICKER_MIN_STEP`, `TICKER_CHASE_FRACTION` to `src/data/hud.ts` with calibration comments (per design D9); verify `bun run typecheck` passes.

## 2. Material system (dom.ts)

- [x] 2.1 Add material tokens to the `:root` sheet (`--lg-panel-grad`, `--lg-edge-light`, `--lg-glow-accent`, bracket/glow values per design D1); verify `bun run typecheck` and dev server boots with no console errors.
- [x] 2.2 Apply the layered treatment to `.lg-panel`, `.lg-btn`, `.lg-chip`, `.lg-key` (gradient surfaces, inset edge highlights, `drop-shadow()` ambient glows, panel corner brackets via `::before/::after`) keeping clip geometry and all existing states distinct; verify in the browser that hover/active/focus-visible/selected states remain visually distinct and unchanged in behavior.
- [x] 2.3 Re-audit contrast of `--lg-faint`/`--lg-bone-dim` text over the new material treatment and update the audit comments in the stylesheet; verify measured ratios still meet the documented floors (worst-case scrim-over-sky backdrop included).

## 3. Chrome layer

- [x] 3.1 Add the static `#lg-chrome` div (vignette radial-gradient + inline SVG `feTurbulence` grain data-URI tile, z 4, `pointer-events: none`, created once at UI boot per design D2); verify in the browser that grain/vignette shows over the canvas on menu and during combat, sits below HUD text and overlays, passes clicks through, and adds no nodes after startup.
- [x] 3.2 Add the `--frost` modifier (`backdrop-filter` + `@supports` deep-scrim fallback) to the menu and pause scrims only; verify browser screenshots show frost (or fallback) on menu/pause and none during combat.

## 4. Choreography (cascade, title, flourish)

- [x] 4.1 Add the `.lg-anim` cascade utility (`--lg-i` × `--lg-stagger` delay calc) and the reduced-motion collapse rule (`animation-delay: 0s` + `lg-fade`) per design D3; verify with reduced-motion emulation that cascading elements appear together as one fade.
- [x] 4.2 Apply cascade indexes to the static structures in `menu.ts`, `pause.ts`, `results.ts`, `death.ts` without touching any `data-ui` attribute; verify `bun run test:e2e` stays green and overlays reveal in sequence in the browser.
- [x] 4.3 Implement the menu title treatment (gradient fill via `background-clip: text`, `drop-shadow()` glow, divider draw-in, tracking-settle reveal) with its reduced-motion fade per design D8; verify with menu screenshots in normal and reduced-motion modes.
- [x] 4.4 Add the `::after` sheen sweep to `.lg-btn`/`.lg-chip` on hover (transform-only per design D4); verify in the browser the sweep plays with no layout shift and is absent under reduced motion (existing transition-property narrowing).

## 5. HUD flourishes

- [x] 5.1 Implement and unit-test the pure helpers `deriveGhostBar` (state machine: idle → delay → drain → idle; healing snaps; reduced-motion skip input) and `deriveTicker` (bounded chase, exact convergence) in `src/ui/hud.ts` + `tests/ui/hudData.test.ts`; verify `rtk vitest run tests/ui/hudData.test.ts` passes.
- [x] 5.2 Add the ghost fill div and segment ticks to the hp widget, driving the ghost from `runMs` per design D5; verify in the browser that a hit snaps the fill and drains the ghost after the tunable delay, the danger pulse is untouched, and no ghost appears on healing.
- [x] 5.3 Wire the score ticker through the existing diff-before-write sync path; verify in the browser the displayed score chases awards and settles at the exact total, and snaps immediately under reduced motion.
- [x] 5.4 Add the combo-tier impact pulse (one-shot class restart per design D7); verify in the browser the pulse fires exactly once per tier escalation and degrades to an opacity-only flash under reduced motion, with existing combo tests still green.

## 6. Banner and endgame

- [x] 6.1 Upgrade `lg-banner-in` to the slam (scale settle + tracking tighten + one-shot underline flash) with the reduced-motion retarget; verify in the browser the wave banner slams in and fades under reduced motion.
- [x] 6.2 Add the grade stamp-in reveal, glow accents on NEW BEST and the death title, and reduced-motion fades; verify with results/death screenshots that grade bands, celebration text, wave/attempt context, and focused Retry are unchanged.

## 7. Integration and evidence

- [x] 7.1 Run the full gate: `rtk vitest run`, `bun run typecheck`, `bun run build` all green with `data-ui` selectors untouched.
- [x] 7.2 Capture the evidence pass (dedicated headless Chromium): menu, tutorial step, arena combat, pause, results, death — normal plus a reduced-motion subset — into `openspec/changes/aaa-ui-polish/evidence/` with a README, and confirm zero console errors.
