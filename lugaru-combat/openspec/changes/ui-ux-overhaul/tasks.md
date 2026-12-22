# Tasks

## 1. Theme foundation (visual identity)

- [x] 1.1 Add bundled display font: drop OFL-licensed Teko woff2 (latin subset) into `src/ui/assets/fonts/`, reference it from the token sheet with a subpath-safe relative `url()` and `font-display: block`; add `rel="preload"` in `index.html`. Verify: `bun run build` emits the hashed font asset and the built page loads it from a subpath with no 404s.
- [x] 1.2 Rewrite the CSS in `src/ui/dom.ts` as a token sheet (palette custom properties, type scale, spacing, motion durations) plus shared component classes (`.lg-btn`, `.lg-chip`, `.lg-panel`, `.lg-banner`, `.lg-key` key-caps) with rest/hover/active/focus-visible states; existing overlays keep working on the shared classes. Verify: `bun run typecheck` + `bun run test` green; dev-server screenshot of the menu shows the new theme.
- [x] 1.3 Add reduced-motion handling for all overlay animations (banners, transitions degrade to fades under `prefers-reduced-motion`). Verify: emulating reduced motion in the browser removes transform/shake animations (screenshot or style inspection).

## 2. Pure foundations: tunables, ledger accessors, prefs

- [x] 2.1 Create `src/data/hud.ts` with all new tunables: popup lifetime/cap, grade thresholds per difficulty, tally duration, combo-bar warning fraction, SFX gains/voice cap. Verify: `bun run typecheck` green; values referenced nowhere else (grep for magic numbers in later reviews).
- [x] 2.2 Extend `ScoreLedger` (pure): add `comboState(nowMs)` read accessor and a drained event log (`drainEvents()` with `{kind, label, points, hits?}` records appended by `award()`/`registerComboHit()`). Verify: new `tests/combat/scoring.test.ts` cases for comboState window math (active/expired/remaining) and event draining fail on regression; full suite green.
- [x] 2.3 Extend `src/ui/persistence.ts` with guarded `lugaru-ui-prefs` storage (muted flag, last mode/difficulty selection) keeping the existing bests key untouched. Verify: `tests/ui/persistence.test.ts` covers save/load/fallback (storage unavailable) for the new key.

## 3. Combo scoring wiring (sim-side, minimal)

- [x] 3.1 In `game.ts`: add a `simNowMs` accumulator advanced in `simStep`, and call `ledger.registerComboHit(simNowMs)` in `landHit` only for landed player strikes (`attackerSim === playerSim`), after named-award application; enemy hits never advance the chain. Verify: `bun run test` + `bun run typecheck` green; determinism suite (`tests/sim/`) unchanged and passing.
- [x] 3.2 Drain ledger events once per sim step in `game.ts` into a small queue consumed by the render path (popups/SFX in later groups). Verify: typecheck green; events observed in dev via the F3 debug overlay or a temporary console-free probe removed before commit.

## 4. Combat HUD

- [x] 4.1 Create `src/ui/hud.ts` — `HudOverlay` with health bar (danger state pulse), wave progress ("Wave N of M" + enemies remaining), score readout with combo counter and draining chain-window bar, weapon/durability indicator, run timer (mm:ss); diff-before-write DOM updates from a reusable snapshot object. Verify: `bun run typecheck`; new unit test for the pure snapshot-derivation helper (hp fraction, low-HP flag, enemies alive, timer formatting) in `tests/ui/hudData.test.ts`.
- [x] 4.2 Wire `game.ts`: build the snapshot in `tick()` (render path only), gate visibility by mode (visible arena/tutorial, dimmed under pause, hidden menu/results), and hide the weapon indicator when unarmed. Verify: `bun run test` green (no sim-path allocations touched); browser pass shows HP drop on hit and wave counter advancing (screenshots).
- [x] 4.3 Update `tests/playwright/game-loop.test.ts` to assert HUD elements (wave text, score > 0 after a KO via god mode) and the new menu flow selectors. Verify: `rtk vitest run tests/playwright/game-loop.test.ts` passes against the dev build.

## 5. Score popups

- [x] 5.1 Create the pooled popup layer (cap/lifetime from `data/hud.ts`): popups anchored to victim world positions captured in `landHit`, projected via `camera3d.project()` each rendered frame, transform/opacity-only, oldest-culled when capped, fade-only under reduced motion. Verify: `bun run typecheck` + `bun run test` green; browser pass shows "REVERSAL +30" and combo popups during a god-mode run (screenshot), and no DOM node count growth beyond pool size.

## 6. Menu redesign (explicit start flow)

- [x] 6.1 Extract `src/ui/menuModel.ts` (pure selection state machine: mode + difficulty, defaults, last-selection restore) and rebuild `MenuOverlay`: mode chips, difficulty chips showing stored bests, controls reference panel, mute toggle, START auto-focused (Enter starts). Verify: new `tests/ui/menuModel.test.ts` covers selection/persistence-restore; full suite green.
- [x] 6.2 Update `game.ts` to consume the explicit-start flow and persist last selection via prefs. Verify: `bun run test` green; browser pass: clicking chips only changes selection, START launches (screenshots).
- [x] 6.3 Update playwright menu interactions (Arena click no longer starts; click chip then START) and re-run the loop test. Verify: `rtk vitest run tests/playwright/game-loop.test.ts` passes.

## 7. Pause redesign

- [x] 7.1 Rebuild `PauseOverlay` on shared components: controls reference, Resume focused by default, Esc resumes, mute toggle available. Verify: browser pass screenshot; existing pause/resume playwright assertions (updated selectors) pass.

## 8. Tutorial redesign

- [x] 8.1 Extract pure step-progression helpers from `tutorial.ts` into `src/ui/tutorialModel.ts` (step advance/skip/complete decisions as testable functions; DOM class keeps presentation). Verify: new `tests/ui/tutorialModel.test.ts` drives all six steps + skip and fails on regression; full suite green.
- [x] 8.2 Add the tutorial panel (Step N of 6, objective, completed-step checklist), step-success checkmark + sting hook, visible key-cap skip control (clickable when pointer unlocked, Esc always works), and the "Tutorial complete" banner handoff into arena wave 1. Verify: browser pass walks the tutorial via god/dev handles and captures progress + completion screenshots.

## 9. Results & death screens

- [x] 9.1 Create `src/ui/grades.ts` (`gradeFor(total, difficulty)` against `data/hud.ts` thresholds) and rebuild `ResultsOverlay`: grade display, NEW BEST celebration with animation (fade-only reduced), count-up tally skippable by input, best-delta line, breakdown retained, Retry default-focused. Verify: new `tests/ui/grades.test.ts` covers threshold ordering S>A>B>C>D per difficulty and boundary cases; browser pass on a completed run (screenshots).
- [x] 9.2 Extract the death overlay into `src/ui/death.ts` with "YOU DIED" styling, wave + attempt context (game.ts tracks per-wave attempts, reset on wave start), Retry default-focused, existing R/Esc bindings preserved. Verify: `bun run typecheck` + full suite green; browser pass shows attempt increment across two deaths on the same wave (screenshots).

## 10. Procedural SFX layer

- [x] 10.1 Create `src/ui/sfx.ts`: lazily-created AudioContext on first user gesture, synthesized patches (click, hover-throttled, hitTick with combo-tier pitch, koSting, hurtThud, heartbeat loop, banner, stepSuccess, newBest), voice cap, guarded calls, `setMuted`. Verify: unit tests for the pure scheduling/mute state in `tests/ui/sfx.test.ts` (no AudioContext in node — test the state machine only); full suite green.
- [x] 10.2 Hook SFX from game.ts render paths (UI clicks via overlay callbacks, hit confirm/KO from drained events and landHit, low-HP from the HUD snapshot, banners, tutorial success) and add mute toggles to menu + pause persisted via prefs. Verify: browser pass — sounds fire on click/hit/KO/banner with no console errors before first gesture and when muted; `tests/sim/` determinism suite still passes.

## 11. Final integration & verification

- [x] 11.1 Accessibility + motion sweep: visible focus on every interactive element, contrast check for body text on backdrops, reduced-motion variants for tally/celebration/banner, coarse-pointer guard unchanged. Verify: playwright run with reduced-motion emulation and keyboard-only navigation (Tab/Enter) completes menu → arena → pause → resume.
- [x] 11.2 Update AGENTS.md layout notes (`src/data/hud.ts`, new `src/ui/` modules, combo wiring gotcha) and run the full gate: `rtk vitest run`, `bun run typecheck`, `bun run build`. Verify: all green and the build's subpath-served page shows the complete flow with no console errors.
- [x] 11.3 Deliver visual evidence: headless-Chromium screenshot set (menu, tutorial step, wave combat with HUD + popup, pause, results with grade/NEW BEST, death) attached to the change. Verify: screenshots reviewed against the six spec capabilities.
