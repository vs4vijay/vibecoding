# Tasks

## 1. Visual design tokens + alignment pass (visual-design-system)

- [x] 1.1 Add the `:root` token block to `src/style.css`: spacing steps (`--space-1..5` = 4/8/12/16/24px), HUD edge inset, type scale (`--text-caption/body/heading/display`, clamp()-based), panel vars (bg/border/radius/shadow), accent vars consolidated from the existing hex values. Verify `bun run build` and `bun run typecheck` pass.
- [x] 1.2 Convert existing HUD/widget margins and title/results/podium card styles to the tokens — no selector renames, no position changes; same-corner widgets end up with identical insets. Verify by screenshotting the title screen, a race HUD and a 2P split view on the dev server and confirming widget corners align.
- [x] 1.3 Add card entrance animations (title, results, podium) using the one-shot class idiom, each with a `prefers-reduced-motion: reduce` opacity-only fallback. Verify with devtools reduced-motion emulation that no scale/strobe runs, and that normal motion plays once and settles.

## 2. Pure score module (skill-score core)

- [x] 2.1 Create `src/score.ts`: tunable constants (HIT 150, WRECK 300, NEAR_MISS 100, DRIFT_TICK 25, PERFECT_START 50; thresholds), combo growth/decay/reset (×1→×5, +0.5 per discrete event, 3s timer, wreck reset), `formatGap`, `medalFor`, `nextStreak`. Add `tests/score.test.ts` covering each rule (chain climb, idle decay, wreck reset, gap format, medal tiers, streak extend/reset/same-day). Verify `bun test` passes.
- [x] 2.2 Add `driftTick` (lateral-speed threshold + throttle + speed floor + spin-out gate, 0.5s tick accrual) and `nearMissCheck` (arm on proximity at speed, 0.4s no-collision confirm, 2.5s per-rival cooldown, contact cancels) to `src/score.ts` with tests for each spec scenario. Verify `bun test` passes.

## 3. Score runtime, HUD + persistence (skill-score wiring)

- [x] 3.1 In `game.ts`: create one score runtime per human tank, advance combo decay + drift ticks per frame, and award points at the existing shell-hit/wreck outcome sites (multiplier applied). Verify via a headless smoke check on `worldRef` that a scripted hit raises the player's score and the victim's is unchanged.
- [x] 3.2 In `hud.ts`: add score readout + combo indicator (multiplier + timer bar) to each panel's refs and cached writers, with one-shot pop classes on payout. Verify in-browser (1P) that the readout updates, pops on events, and doesn't displace existing widgets.
- [x] 3.3 Verify 2P split-screen: each half shows only its own player's score/combo, nothing overlaps the divider or the centered minimap. Verify via devtools 2P mode screenshots.
- [x] 3.4 Add score blip / combo-tier sounds to `audio.ts` following the oscillator-blip pattern (silent no-op before init). Verify sounds play in-race and the game still boots with audio uninitialized.
- [x] 3.5 Persist best score per track (`tankracer.bestscore.<trackId>`, try/catch), celebrate with a "NEW BEST SCORE" callout on results, and show best score in the title goals block (hook added here, rendered in 6.3). Verify by finishing two races in-browser (second, higher score triggers the callout; localStorage holds the best).

## 4. Perfect-start launch boost (reward-loop)

- [x] 4.1 Track the player's latest accelerate-press timestamp during countdown; at GO, award the launch iff the press is within `[GO−0.40s, GO+0.05s]`: set `boostTimer = 1.5` / `boostMultiplier = 1.3` (existing fields), flash "PERFECT START!", play the sting, award +50 × multiplier. Verify in-browser: press in window → boost + banner; hold-from-before → nothing; late press → nothing; AI starts unchanged (observe a race).
- [x] 4.2 Show the one-time perfect-start hint at the first countdown (localStorage-flagged, rendered via `screens.toast`). Verify it shows exactly once across two sessions and never blocks input.
- [x] 4.3 Document the launch mechanic in README (controls section note). Verify the text matches observed behavior.

## 5. Results gaps + medal ladder (reward-loop)

- [x] 5.1 Compute per-row time gaps from sorted `finishTime`s in `game.ts` results data; render "+0.84s"-style gaps in the results rows (winner total unchanged, non-finishers keep the em-dash). Verify in-browser with a 4-finisher race that gaps chain correctly and a DNF row shows no gap.
- [x] 5.2 Add `medalTimes` (gold/silver/bronze) to all four `TrackDef`s, tuned from `scripts/sim-ai.ts` baseline lap times (record chosen values in a code comment). Verify the sim script runs clean on all tracks and the values are committed.
- [x] 5.3 Award the highest-reached medal on single-race results (fanfare + medal display; championship untouched) and persist/display the best medal per track on the title card (`tankracer.medal.<trackId>`). Verify `medalFor` unit tests (2.1) plus an in-browser finish under gold shows gold and persists across reload.
- [x] 5.4 Add the remaining one-time hints: power-up crate tip on first crate proximity and shield tip on first low-HP crossing (localStorage-flagged toasts). Verify each shows once and never repeats.

## 6. Title attract mode + map preview + goals (title-attract-mode)

- [x] 6.1 Extract a shared `drawTrackOutline` renderer from `hud.ts`'s minimap math; add the title card's map canvas with start-line mark, redrawing on track change. Verify the title map follows track cycling and the in-race minimap is pixel-unchanged.
- [x] 6.2 Implement the attract-mode flyover camera for the title phase (slow spline ride, loop, retarget on track switch) with a smooth lerp into the chase camera across the countdown. Verify in-browser: living title backdrop, track switch retargets, start→countdown has no cut frame.
- [x] 6.3 Build the title goals block for the selected circuit: best lap, best total, best score, medal — or empty markers when absent (championship mode keeps today's fixed-order behavior). Verify fresh-profile vs returning-profile states in-browser (clear localStorage vs populated).
- [x] 6.4 Wire the streak pill: update on race finish via `nextStreak`, display on title. Verify the three flows in-browser by editing the stored date: same day (no change), yesterday (+1), two+ days ago (reset to 1).

## 7. Integration QA + docs

- [x] 7.1 Run `bun test`, `bun run build`, `bun run typecheck` — all green. Verify no new TS errors and existing tests untouched-passing.
- [x] 7.2 Playwright screenshot pass (desktop, phone viewport, 2P split): title with map/goals/streak, race HUD with score/combo over GLACIER LOOP (brightest scene), results with gap + medal. Verify alignment, panel readability, and reduced-motion fallbacks per the visual-design-system spec.
- [x] 7.3 Update README: score/combo, medals, perfect start, streak, attract mode section. Verify every documented behavior against the running build.
- [x] 7.4 Performance sanity: race on GLACIER LOOP with the score HUD active holds ~60fps (devtools performance panel). Verify no regression vs pre-change baseline of the same track.
