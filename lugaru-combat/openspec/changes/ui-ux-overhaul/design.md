# Design: UI/UX Overhaul

## Context

The UI today is seven small DOM modules (`src/ui/`) styled by one injected CSS string in `dom.ts`, with no art direction and no in-game HUD. The sim already exposes everything the new UI needs: `playerSim.state` (hp, weapon, durability, pos), `WAVES` config, `ScoreLedger` (totals + breakdown), best-score persistence, and a mode machine in `game.ts`. Two gaps matter for the design:

1. **The combo chain is never scored**: `ScoreLedger.registerComboHit()` exists but has no call site — landed strikes only award named bonuses. A visible combo counter requires wiring it into the landed-strike path.
2. **There is no sim-time accumulator in `game.ts`** — combo windows are judged against sim time (`nowMs` injected into `registerComboHit`), and the HUD's combo-window bar needs that same clock to drain correctly.

Constraints from AGENTS.md that shape every decision below: `src/ui/` may import types from the sim but is the presentation layer — all new DOM/audio lives there; `src/combat/` stays pure (no DOM, no three/Rapier, no `Date.now()`/`Math.random()`); all tunables live in `src/data/`; the fixed-step sim path stays allocation-free (HUD updates run on the render path, not in `simStep`).

## Goals / Non-Goals

**Goals:**
- One token-driven theme consumed by every overlay (palette, type, components, motion).
- Glanceable combat HUD + world-anchored score popups driven entirely from the render path.
- Menu/pause/results/death flows that are keyboard-first and celebrate performance (grades, NEW BEST, quick retry).
- Minimal procedural SFX with persisted mute, safe under autoplay policy.
- Keep the full test/typecheck suite green; update the one affected playwright test.

**Non-Goals:**
- No music, no audio asset pipeline (synthesis only).
- No gamepad/touch support; the coarse-pointer guard is untouched.
- No settings menu beyond the mute toggle; no remapping; no new gameplay bindings.
- No sim balance, AI, or combat-mechanics changes.
- No i18n; copy stays English.
- No canvas/WebGL-rendered UI — DOM only.

## Decisions

### D1. Theme: CSS custom properties in the existing injected stylesheet, no framework
`dom.ts` keeps its inject-once model but the CSS string becomes a token sheet (`:root`-scoped custom properties: `--lg-bg`, `--lg-panel`, `--lg-bone`, `--lg-rust`, `--lg-moss`, `--lg-blood`, type scale, radii/clips, motion durations) plus shared component classes (`.lg-btn`, `.lg-chip`, `.lg-panel`, `.lg-banner`, key-cap `.lg-key`). Overlays only reference tokens. Chosen over CSS modules / Tailwind / CSS-in-JS because the project is deliberately framework-free and the injected string is already the established pattern; a separate `.css` asset imported by `dom.ts` would also work and is fine if the string becomes unwieldy.

### D2. Display font: bundled OFL webfont ("Teko"), loaded via Vite asset, `font-display: block`
Teko (SIL OFL, condensed, tall x-height) gives scoreboard-style numerals and aggressive titles — the single biggest "not made by kids" lever. The woff2 ships in `src/ui/assets/fonts/` and is referenced from the token sheet with a relative `url()` so Vite's subpath-safe hashing applies; `index.html` gets a matching `rel="preload"`. Alternatives rejected: CDN link (breaks offline/subpath deployment), system font stack only (cannot produce the visual identity), canvas-rendered text (loses accessibility/DOM testing). Any OFL condensed face meeting the token spec is swappable without touching specs.

### D3. HUD: one `HudOverlay` class synced per rendered frame from a reusable snapshot object
New `src/ui/hud.ts`: `HudOverlay.sync(snapshot)` is called from `game.ts`'s `tick()` (render path) — never from `simStep`. The snapshot is a preallocated object game.ts mutates from sim state (hp, maxHp, waveIndex, wavesTotal, enemiesAlive, score, combo fields, weapon, durability, runMs, lowHp). The HUD diffs against last-frame values and only touches DOM on change. Chosen over per-overlay polling or a pub/sub event bus because the game already has exactly one render tick and a diff-on-sync keeps DOM writes proportional to actual change; an event bus would duplicate state ownership for no gain at this scale.

### D4. Combo visibility: wire `registerComboHit` at the game layer; ledger gains a read accessor and a drained event log
In `game.landHit`, after a landed player strike (`attackerSim === playerSim`), call `ledger.registerComboHit(simNowMs)`; enemy hits never advance the chain. `simNowMs` is a new accumulator in game.ts advanced by `dtMs` inside `simStep` (pure counter — deterministic, no wall clock). `ScoreLedger` (already pure) gains:
- `comboState(nowMs)` → `{ active, hits, windowRemainingMs, tier }` for the HUD's draining bar; and
- a drained event log (`drainEvents(): readonly ScoreEventRecord[]`, records = `{ kind: 'named'|'combo', label, points, hits? }`) appended by `award()`/`registerComboHit()` so popups and SFX hooks can react without the sim knowing about UI.

Alternatives rejected: calling `registerComboHit` inside `combat/hitdetect.applyHit` (blurs "game owns the ledger"; would need ledger threading through a pure function), and polling bucket deltas (fragile, loses chain info). This keeps all sim files pure and the change additive.

### D5. Score popups: pooled DOM layer with world→screen projection on the render path
A fixed pool (cap from tunables, default 12) of absolutely-positioned divs in a dedicated `#lg-popups` layer under `ui-root`. Each popup stores its anchor world position (victim pos at award time, captured in `landHit` from the HitEvent → victim state) plus age; `tick()` projects anchors with `camera3d.project()` and writes `transform: translate3d(...)` + opacity — compositor-friendly, no layout. Expired/capped popups return to the pool. Reduced motion: fade only, no rise. Alternatives rejected: three.js sprites/text (adds render-pass complexity and font plumbing), world-attached CSS3D (heavier, and DOM already established).

### D6. Menu flow: selection model extracted as a pure module; START required
New `src/ui/menuModel.ts` — pure selection state machine (mode + difficulty, validation, defaults) so vitest covers the flow without DOM. `MenuOverlay` becomes: title, mode chips, difficulty chips (each showing its stored best), controls reference panel, mute toggle, START (auto-focused, Enter activates). Persistence of last selection + mute goes in `persistence.ts` under a new `lugaru-ui-prefs` key (existing `lugaru-best-scores` untouched). This fixes the auto-start footgun flagged in the proposal and is the **breaking** change for tooling that clicked Arena to start.

### D7. SFX: one `src/ui/sfx.ts`, lazily-created AudioContext on first gesture, synthesized patches
No audio files: short oscillator/noise envelopes for `click`, `hover` (throttled), `hitTick` (pitch scales with combo tier), `koSting`, `hurtThud`, `heartbeat` (looped, gated by low-HP state), `banner`, `stepSuccess`, `newBest`. AudioContext creation waits for the first pointer/key gesture (autoplay policy); every call is try/catch-contained; a voice cap (tunable, default 16) prevents stacking; muted state short-circuits everything. The module exposes `setMuted`, `onHudSnapshot`-style setters used by game.ts — it never reads sim RNG/clock, so the determinism suite is unaffected.

### D8. Grades and thresholds: pure data + pure helper
`src/data/hud.ts` holds popup lifetime/cap, low-HP threshold (reuses `VIGNETTE_HP_FRACTION` unless tuning says otherwise — default: reuse), combo-bar warning fraction, grade thresholds per difficulty (`{ S, A, B, C }` cutoffs; D = below C), tally duration, SFX gains/voice cap. `src/ui/grades.ts` exposes `gradeFor(total, difficulty)` — pure, unit-tested; thresholds chosen so Normal S ≈ a clean run with several style bonuses (calibrated in implementation against ledger numbers, documented in the data file).

### D9. Results/death/pause: rebuild on the shared components; focus management explicit
`results.ts` gains grade, NEW BEST block, count-up tally (rAF-driven, input-skippable, reduced-motion-aware), best-delta line, and `Retry` as the default-focused element. `pause.ts` gains the controls reference and Resume default focus. The death overlay (currently inline in `game.ts`) moves to `src/ui/death.ts` for consistency, showing wave + per-wave attempt count (game.ts tracks `waveAttempts`, incremented on death, reset on wave advance/start). Focus only moves when the pointer is unlocked, so pointer-lock combat never gets stolen focus.

### D10. Tutorial: progress UI driven by existing step transitions
`tutorial.ts` already exposes `currentStepIndex`/`currentStepId`; extend it to report step-transition events so the HUD-side tutorial panel (progress "Step N of 6", checklist, checkmark+sting on advance) stays presentational. Skip remains Esc (works under pointer lock) and gains a visible key-cap control that is clickable when the pointer is unlocked. Completion/skip flows into the arena with a "Tutorial complete" banner reusing the banner component.

## Risks / Trade-offs

- **DOM churn during heavy combat** → HUD diffs before writing; popups are pooled, transform/opacity-only, capped; HUD sync runs once per rendered frame, not per sim step.
- **Combo bar needs sim time on the render path** → `simNowMs` accumulator advanced in `simStep`; drift vs. wall clock is irrelevant because the ledger already runs on sim time.
- **Font adds a request and FOUT risk** → single small OFL woff2 (~40–60 kB latin subset), `font-display: block` + preload; the title briefly falling back is acceptable and invisible after first load (cached).
- **Playwright flakiness against animations** → the updated game-loop test targets stable selectors (`data-ui` attributes), and the app respects `prefers-reduced-motion`, which the test can emulate to skip tally/celebration animations.
- **Audio quirks across browsers** (autoplay, suspended contexts) → context created/resumed only on user gesture, every call guarded, and mute-off is the only audible default path anyway; failures are silent by design.
- **Grade thresholds may misgrade** until calibrated → thresholds live in pure data with unit tests on ordering (S > A > B > C > D), so recalibrating is a data edit, not logic churn.

## Migration Plan

Single deployable static build; no server or data migration. New localStorage keys (`lugaru-ui-prefs`) are additive; the existing `lugaru-best-scores` key and format are unchanged, so old bests carry over. Rollback = revert the change commit; additive keys are inert afterward. The one behavioral break (menu no longer auto-starts) is deliberate and called out in the specs; the playwright loop test is updated in the same change.

## Open Questions

None blocking. Font face final choice (any OFL condensed display face) and exact grade cutoffs are calibratable during implementation without changing specs or task order.
