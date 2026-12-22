# Evidence — aaa-ui-polish task 7.2

Live-browser evidence pass for the aaa-ui-polish change, captured 2026-10-03
against the Vite dev server (`rtk bun run dev`, http://localhost:5173, DEV
build) with a **dedicated headless Chromium** (`chromium.launch({
headless: true })` from the repo's `@playwright/test` install — the launch
path the repo's e2e suite uses; background-pane rAF throttling therefore does
not apply). Viewport 1280×720, one isolated browser context per run (fresh
`localStorage` per run).

Capture driver (kept for reproduction): `/.qa-evidence/capture-aaa.mjs`
(`node .qa-evidence/capture-aaa.mjs`).

## Files

### Normal motion

| File | Shows |
| --- | --- |
| `menu.png` | Main menu fully settled: cascade complete, title treatment (gradient + divider), material chips (mode / difficulty with BEST placeholders), START auto-focused (visible ring), controls reference with corner brackets, frost scrim + vignette + grain over the idle scene. |
| `menu-cascade.png` | One mid-cascade frame right after a menu `show()`: entrance cascade replaying — controls reference panel still at opacity 0, actions section fading in (sampled opacities `[0.48, 0.00, 0.00, 0.00]` across the four `.lg-anim` elements; dur 180 ms, stagger 70 ms). |
| `tutorial-step.png` | Tutorial mode, step 1 of 6: step panel (STEP 1 OF 6, objective line, full step checklist, ESC SKIP TUTORIAL) + green marker ring in the world, HUD up. |
| `arena-combat.png` | Arena run in progress, wave 1: HUD settled — health bar with tick marks + run timer, `WAVE 1 OF 3` banner with `1 ENEMY STANDING` sub-line, score 0, weapon slot hidden (player unarmed). |
| `arena-wave-clear.png` | Bonus catch: the transient `WAVE CLEARED` banner (divider rules) between waves, with combo popup (`×1 COMBO +66`), score 66 and ×1 combo multiplier chip, KO'd wolf ragdoll mid-flight. |
| `pause.png` | Pause overlay: frost scrim + material panel, cascade settled, RESUME focused (ring) / RESTART / MENU / SOUND: ON, controls reference repeated. |
| `results.png` | Results after clearing all 3 waves: grade `S` stamped with its per-band color, score, `NEW BEST` line, tally + breakdown table, run time, RETRY focused (ring) / MENU. |
| `death.png` | Death screen: `YOU DIED` title with red glow + tracking settled, `WAVE 1 — ATTEMPT 1` context line, RETRY focused (ring) / MENU, scene dimmed behind. |

### Reduced-motion subset (`prefers-reduced-motion: reduce`)

Emulated per-page via Playwright's `page.emulateMedia({ reducedMotion:
'reduce' })` (same mechanism as `tests/playwright/a11y-flow.test.ts`). The
cascade collapses to a single opacity-only fade; layouts are identical.

| File | Shows |
| --- | --- |
| `rm-menu.png` | Reduced-motion menu, settled. |
| `rm-arena-combat.png` | Reduced-motion arena combat with HUD, wave 1. |
| `rm-pause.png` | Reduced-motion pause overlay. |
| `rm-results.png` | Reduced-motion results (grade S, tally, RETRY focused). |
| `rm-death.png` | Reduced-motion death screen (RETRY focused). |

### Console logs

| File | Coverage |
| --- | --- |
| `console-traversal.log` | The full traversal run (see below). **0 errors, 0 pageerrors.** |
| `console-results-run.log` | God-mode results run. 0 errors. |
| `console-death-run.log` | Death run. 0 errors. |
| `console-reduced-run.log` | Reduced-motion menu→arena→pause run. 0 errors. |
| `console-reduced-results.log` | Reduced-motion results run. 0 errors. |
| `console-reduced-death.log` | Reduced-motion death run. 0 errors. |

**Console result: ZERO console errors / page errors across every run.** The
only non-debug messages are two acceptable warnings:

1. `using deprecated parameters for the initialization function; pass a
   single object instead` — the known pre-existing Rapier `init()`
   deprecation warning emitted by the rapier3d-compat library itself
   (documented as acceptable in the task).
2. `[.WebGL-*] GL Driver Message … GPU stall due to ReadPixels` — a
   driver-level *performance* notice triggered by the screenshot capture
   itself (Chromium reads back the framebuffer for each screenshot), not an
   application error. It appears only in the traversal log because that run
   takes the most screenshots.

## How the states were reached

- **Boot / menu** — plain page load; menu settles after the entrance cascade
  (~1.7 s).
- **Menu cascade** — the cascade replays on every overlay `show()` (the
  overlay hides via `display:none`). The driver clicks pause → MENU to
  re-show the menu on a fully loaded page, polls the `.lg-anim` computed
  opacities at ~25 ms, and screenshots the moment at least two elements
  differ (the ~500 ms mid-cascade window).
- **Tutorial** — TUTORIAL chip → START (real clicks).
- **Arena** — ARENA chip → START (real clicks).
- **Pause** — `Escape` keypress in the arena (same as the e2e suite). The
  tutorial→menu leg uses a synthetic `window` `blur` event (Escape in
  tutorial means "skip all steps"), identical to the established e2e
  traversal in `tests/playwright/game-loop.test.ts`.
- **Resume** — `Enter` (RESUME is auto-focused).
- **Results** — real gameplay drive: `/?debug=god` (the repo's existing dev
  verify flag: player invulnerable, landed strikes are lethal), then scripted
  LMB punches (120 ms hold, same cadence as the god-mode e2e) until all 3
  waves are cleared — 6 KOs + two wave-clear banners — and the results
  overlay shows on its own. No overlay API was driven directly.
- **Death** — real gameplay drive: player hp set to 1 via the dev handle,
  then the player is *steered into the wolf with real keyboard input*
  (strafe-to-turn + forward; the sim faces velocity). A fully stationary
  player is deliberately invisible to the simulated-senses AI (sight cone +
  hearing), so the approach supplies the stimuli. The wolf engages and its
  own attack kills through the normal damage pipeline → slow-mo → overlay.
  Death run reaches the overlay in ~5 s.
- **Reduced motion** — separate pages in the same pass with
  `reducedMotion: 'reduce'` emulated before load; same traversals.

Dev-handle nudges used (all dev-build-only `window.__lugaru` handles; no sim
code was changed for this pass):

- `playerSim.state.hp = 1` in the death runs, so the (real, simulated)
  killing blow lands quickly instead of after ~8 wolf hits.
- The god-mode results runs use the existing `?debug=god` URL flag.
- Note: the boot-time `__lugaru.enemies` snapshot is empty (the game
  reassigns the array per wave), which silently disables the e2e-style
  enemy-teleport helper; the death drive therefore reads the live array via
  `__lugaru.game.enemies` only to *locate* the wolf for steering — it never
  teleports or modifies enemies.

## Known degrade notes

- Frost scrims (menu, pause) use `backdrop-filter` with an `@supports`
  fallback to the deep opaque scrim for browsers without backdrop-filter
  support — on such browsers the menu/pause background is darker and
  non-blurred by design.
- Reduced motion swaps every keyframe animation for opacity-only fades with
  zero stagger (`.lg-anim` delay collapses to 0), so the cascade shots have
  no reduced-motion counterpart — `rm-menu` etc. show the settled state.
- The arena-combat shot shows score 0 / timer 00:01 by design: the run is
  captured ~1.5 s after START, before the first exchange.
