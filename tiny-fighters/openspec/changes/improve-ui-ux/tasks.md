# Tasks

## 1. Style foundation (D7)

- [x] 1.1 Extract the `<style>` block from `index.html` into `src/ui/styles.css`, import it from `src/main.ts`, and define `:root` design tokens (`--gold`, `--team-red`, `--team-blue`, `--p1`–`--p4`, `--bg-panel`, `--border`, `--ui-scale`) — verify the page renders identically via `bun run dev` and `bun test tests/ui/` stays green
- [x] 1.2 Add `--ui-scale` root font-size wiring and ≥24px tap-target rules to `.card.action`/`.tbtn`/new components — verify at a 500px-wide window that all menu items remain tappable and readable
- [x] 1.3 Extend `src/ui/kit.ts` with the shared `menu()` controller (cursor index, `.selected` paint, `move/setCursor/activate/dispose`) plus `pointerenter → setCursor` on items — verify with new `tests/ui/kit-menu.test.ts` covering hover-sync, click-activate, keyboard move/activate, and always-one-selected on construction

## 2. Live bindings pipeline (D3, custom-bindings spec)

- [x] 2.1 Create the shared Mapper in `main.ts` (`createMapper({humanSlots:[0,1,2,3]})` + `loadBindings(storage)` at boot) and expose it on `SceneCtx` as `bindings` — verify with a boot-level test that a stored override in `tiny.bindings.v1` is present in `ctx.bindings.bindings()` after `main()` setup
- [x] 2.2 Switch `battle.wireSources()` to resolve keyboards from `ctx.bindings.bindings()` and route `kit.onMenuKeys()` through the shared mapper's keymaps (keep the P1+P3 Quote/Enter fallback semantics) — verify a test: persisted remap of P1 attack changes which key fires attack in a battle input poll
- [x] 2.3 Make `buildRemapOverlay` accept and mutate the shared mapper (persist on every bind, unchanged duplicate guard) instead of constructing a throwaway — verify `tests/input/mapper.test.ts` still passes plus a new test that a remap made via the overlay is reflected in `bindings()` without reload
- [x] 2.4 Update the Controls scene to render each player's effective bindings from the mapper, marking entries that differ from `DEFAULT_KEYMAPS` as customized — verify a fake-dom test with one loaded remap shows the custom key and a "customized" mark

## 3. Responsive display scaling (D1, display-scaling spec)

- [x] 3.1 Implement `fitCanvas()` in `main.ts`: contain-fit CSS size, DPR-scaled backing store, `ctx.setTransform(s·dpr,…)` per frame, and set `--ui-scale` — verify at window sizes 1280×720, 400×700, and 2560×1440 that the full view is visible, centered, and letterboxed (dev server + e2e smoke screenshots)
- [x] 3.2 Update `battle.draw()` to clear the full backing store under the reset transform so no DPR-scaled residue draws — verify a manual dpr=2 check renders crisp text and no ghosting across 60 frames
- [x] 3.3 Add a resize listener that re-fits without reload and verify scene content (menu + battle) re-fits live; grep-gate that no renderer/camera code reads `canvas.width` as a logical size — verify `bun run build` passes and `grep -rn "canvas.width" src/render src/ui` shows only battle's clear

## 4. Title / Mode / Stage Select pass (D2, match-setup-screens spec)

- [x] 4.1 Rebuild the Title menu on the kit `menu()` controller: menu open and selected immediately (drop the "press attack" gate), gamepad navigation via a `padMenuNavigator()` polled in `update()`, and a footer MUTE toggle calling `ctx.audio.toggleMute()` — verify `tests/ui/scenes.test.ts` title tests updated + new: gamepad down/attack activates, mute toggle flips state and persists `tiny.muted`
- [x] 4.2 Add one-line mode descriptions to FFA/Teams cards and a Back item (defend/Esc returns to Title) on the Mode scene — verify a fake-dom test: defend on Mode returns to Title; selected card shows its description
- [x] 4.3 Rebuild Stage Select cards with a palette/sprite preview block, a labeled seed chip (`SEED <n>` + "rematch rolls a new seed" note), and a Back item returning to Fighter Select — verify fake-dom test: defend returns to select with the same `MatchSetup`; seed chip text present

## 5. Fighter Select overhaul (D4, match-setup-screens spec)

- [x] 5.1 Preload the fighters atlas in `main.ts` and pass it via `SceneCtx`; render `<charId>_idle` portraits into each character cell with magenta-box fallback on atlas failure — verify fake-dom test: each cell contains a canvas; atlas-failure path leaves the magenta class
- [x] 5.2 Add per-player grid cursors: joined player's direction keys move their cursor (clamped to the 3×2 grid) and their `charId` follows; render each player's cursor overlay and every cell's owner marks in `PLAYER_COLORS` — verify new tests: P2 moves cursor/pick without touching P1's; duplicate picks render two owner marks; join/un-join/team-cycle/confirm semantics unchanged (existing tests stay green)
- [x] 5.3 Rework pointer joining: click joins the next unjoined human slot; when all humans are joined, click re-picks the lowest-numbered joined player — verify tests: with P1+P2 joined a click joins P3; with all joined a click moves P1's pick
- [x] 5.4 Make the no-humans-joined gate explicit: confirm attempts show "join with ATTACK" guidance and never advance; chips continuously show `P# · pick · team` in player colors — verify test: confirm blocked with zero joined; chip text/color updates on team cycle

## 6. Battle HUD, pause, mute (D5/D6, battle-hud spec)

- [x] 6.1 Label HUD bars with player number + nameplate in that player's color (humans first, bots after), keeping all bars inside the 960×540 view — verify fake-dom/canvas test on `drawBars` output labels and a dpr=2 manual check
- [x] 6.2 Render hit feedback: pass the existing `FlashState[]` into `renderer.draw()` as a read-only optional param, tint the victim sprite (strength→alpha) and blink the victim's nameplate while ticks>0 — verify a canvas-snapshot test that a `hit` event produces a visible flash for ≤FLASH_TICKS and clears after
- [x] 6.3 Rebuild the pause overlay on the kit `menu()` controller: keyboard (Escape/pause key again via `togglePause` close path), gamepad confirm/defend, and click all resume; Resume is selected by default — verify tests: Escape toggles closed, gamepad confirm resumes, click resumes (extends existing pause tests)
- [x] 6.4 Add a MUTE item to the pause overlay calling `ctx.audio.toggleMute()` and reflecting the returned state — verify test: toggling flips the label and writes `tiny.muted`

## 7. Results presentation (D6, results-presentation spec)

- [x] 7.1 Add the missing `.banner`/`.standings`/`.kd-row` styles to `src/ui/styles.css`; colorize standings rows with `PLAYER_COLORS`, show player number, character, team (when non-independent), and K/D — verify fake-dom test: rows carry the classes and colors after a finished match payload
- [x] 7.2 Convert Rematch / Change Setup / Title into visible kit-`menu()` items with input hints, keeping the existing attack/jump/defend shortcuts and adding pointer + gamepad activation — verify tests: click Rematch starts rematch with seed+1; click Change Setup returns to select; gamepad confirm rematches; existing results payload tests stay green

## 8. Integration & gates

- [x] 8.1 Run the full suite and gates: `bun test` (all UI/input/sim suites), `bun run build` (tsc + determinism + sprite-refs gates) — verify golden hash `tests/golden/match-001.sha256` unchanged
- [x] 8.2 Run `bun scripts/soak.ts` and `python3 scripts/e2e-smoke.py` against a running dev server (dedicated headless Chromium) — verify soak termination/NaN guard passes and e2e screenshots show the new menus, HUD labels, and letterboxed scaling
- [x] 8.3 Confirm storage-key invariant: exercise mute + remap + a full match in a browser session and verify localStorage contains only `tiny.bindings.v1` and `tiny.muted` — verify via e2e script assertion or manual devtools check, and record the result in the PR description
