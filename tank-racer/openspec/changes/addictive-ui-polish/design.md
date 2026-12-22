# Design

## Context

The game is feature-complete through Phase 15 (SPEC.md): `game.ts` owns a `Phase` state machine (`title | countdown | race | results | podium`), `World.standings` is recomputed every frame, each `Racer` records `finishTime`, and `TankState` already exposes everything the new systems need — `velocity` (XZ, drift = lateral slip), `input`, `spinTimer`, `wreckTimer`, `boostTimer`/`boostMultiplier` (reusable for the launch boost). The HUD uses a per-panel cached-writer pattern with one-shot transient classes (`hud.ts`, Phase 16 idioms in `style.css`); screens are lazy-built DOM (`screens.ts`); audio is oscillator blips (`audio.ts`); the unarchived `race-feedback-hud-juice` change already owns the `race-feedback`/`race-vfx` capabilities and is left untouched. Repo conventions: pure framework-free logic modules (`spline.ts` style), bun tests for pure logic only, no assets, `prefers-reduced-motion` fallbacks for every animation.

## Goals / Non-Goals

**Goals:**
- One token-driven visual pass (spacing/type/panels/motion) applied without renaming any DOM id or CSS class the 2P split-screen depends on.
- Scoring/combo/near-miss/drift as pure, unit-testable functions; `game.ts` only orchestrates.
- Title attract mode that reuses existing world/track data (spline table, minimap outline) with zero new scene content.
- Persistence via the established namespaced localStorage pattern (`tankracer.*`), safe in private mode.

**Non-Goals:**
- No physics, AI, grip or race-rule changes (the launch boost reuses the existing boost mechanism and applies to humans only).
- No new tracks/tanks/modes, no network/backend, no asset files, no font downloads (system monospace identity stays).
- No leaderboard/social features; streak stays display-only.

## Decisions

### D1 — New pure module `src/score.ts` for all scoring math
`score.ts` exports framework-free functions and constants taking scalar/plain-object inputs (game.ts extracts from `THREE.Vector3`):
- `nearMissCheck(mover, rival, dt, state)` — proximity arm/confirm logic.
- `driftTick(lateralSpeed, forwardSpeed, throttle, spinTimer, dt, state)` → points or 0.
- `comboAfterEvent(state)` / `comboDecay(state, dt)` — multiplier growth (×1 → cap ×5, +0.5 per discrete event), 3s decay timer, wreck reset.
- `formatGap(seconds)`, `medalFor(totalTime, medalTimes)` → `"gold"|"silver"|"bronze"|null`.
- `nextStreak(prev: {last: string; count: number} | null, today: string)` → new count (calendar-day math on `YYYY-MM-DD` strings).
Constants (`HIT_POINTS = 150`, `WRECK_POINTS = 300`, `NEAR_MISS_POINTS = 100`, `DRIFT_TICK_POINTS = 25`, `PERFECT_START_POINTS = 50`, thresholds) live here as the single tunable surface.

*Why not fold into game.ts/hud.ts:* repo convention keeps pure logic testable without THREE or DOM (like `spline.test.ts`); scoring balance tuning then never touches orchestration. *Alternative rejected:* a class-based `ScoreSystem` — unnecessary state machinery for four small pure rules.

### D2 — Score state rides parallel to racers, humans only
`game.ts` owns one `ScoreRuntime` per human tank (P1, P2 in 2P): `{ score, mult, comboTimer, driftAccum, nearMiss: Map<rivalIndex, {armedAt, lastAward}> }`, stored in a plain object next to `racers` (same pattern as per-racer progress). AI tanks get none — no memory, no HUD, no races. Results reads the final score; persistence writes `tankracer.bestscore.<trackId>` on finish (try/catch like `hud.ts`'s best-lap loader).

### D3 — Near-miss = arm on proximity, confirm after 0.4s
Per frame, for each human-vs-rival pair: if horizontal distance < `NEAR_MISS_DIST` (≈3.2u) and both speeds > `NEAR_MISS_SPEED_FLOOR` (≈20u/s) and no live cooldown → arm a candidate. A collision with that rival (existing tank/shell collision hooks) cancels the candidate. If the pair separates past the threshold and 0.4s elapsed with no collision → award +100 × mult, start a 2.5s per-rival cooldown. *Why arm/confirm instead of instant award:* prevents "near-miss then immediately crash" paying both, per spec. *Alternative rejected:* pure-instant award with cooldown — simpler but lets a grazing pass that ends in a wall-squeeze double-dip.

### D4 — Drift ticks pay the current multiplier but don't grow it
Drift condition: lateral speed > `DRIFT_MIN` (≈8u/s), forward speed > 12, throttle held, `spinTimer === 0`. Accumulate drift intensity; every 0.5s of sustained drift pays +25 × current multiplier and refreshes (not grows) the combo timer. *Why:* makes combo growth a deliberate-play reward (hits, near-misses, launches) while long drifts stay lucrative — matches combo-drift games (Burnout) without making drifting the only dominant strategy.

### D5 — Perfect start = throttle-press timing at GO, reuse boost hook
During countdown, track the timestamp of the player's most-recent accelerate press. When GO lands: boost iff press time ∈ `[GO−0.40s, GO+0.05s]` — i.e. you must press *fresh* inside the window, not hold from before it. On success: set `boostTimer = 1.5, boostMultiplier = 1.3` (existing tank fields, zero physics changes), `screens.flashBanner("PERFECT START!")`, an audio sting, +50 × mult (mult ×1 at start). *Why press-time instead of hold-at-GO:* the classic launch mini-game rewards anticipation; hold-from-before would make it a no-op for anyone who just holds throttle. AI path is untouched.

### D6 — Attract camera rides the spline table; lerp into the chase view
Title phase: advance a slow t along `world.track`'s existing spline table (~0.015/s, looping), camera at `point + (side offset, height ≈6u)`, lookAt a point ~15u ahead. Tank grid stays posed as today. On start: during the ~3.2s countdown, lerp camera position/quaternion into the chase-cam pose (smoothstep on countdown progress) — no cut frame. Track switch just retargets t=0 of the new spline (no cross-fade needed; the card redraws anyway). *Alternative rejected:* orbit-around-grid camera — cheaper but shows none of the circuit being selected, which is the selling point.

### D7 — Track map preview = extracted shared outline renderer
Extract the minimap's outline-draw math from `hud.ts` into one exported `drawTrackOutline(ctx, outline, size, opts)` (in `track.ts` next to the outline data). `screens.ts` title card adds a `<canvas>` that calls it on track change; opts add the start-line mark. HUD minimap keeps its tanks/ghost dots on top of the same call. *Why:* one schematic source of truth for title + minimap.

### D8 — Tokens as CSS custom properties; classes/ids untouched
`style.css` gains a `:root` block: `--space-1..5` (4/8/12/16/24px), `--inset-edge` (24px HUD edge inset), type steps `--text-caption/body/heading/display` (clamp()-based), panel vars (`--panel-bg/-border/-radius/-shadow`), accent vars consolidated from the existing hex values (#41d9ff, #ffa04d, #ffd23d, #e05a4e, #ffe9b0, #ff8c00). Existing rules switch their hardcoded 16/20/24px margins and one-off card styles to the vars. No selector renames → zero risk to the 2P `.hud-half` scoping and `@media` blocks. New HUD score widget joins each `PanelRefs` set and follows the cached-writer + one-shot-class idiom.

### D9 — Results gaps and medals computed from `finishTime`
Results rows gain `gap?: string` — computed in game.ts from sorted `finishTime`s: winner keeps total, row n shows `+X.XXs` vs row n−1 (spec: reward-loop). `screens.ts` renders it in the row's time column (small caption above/below the total). Medal logic (`medalFor`) runs for single races only; championship flow untouched (times still recorded).

### D10 — Hints and streak are two tiny pure helpers + three call sites
`src/progress.ts` (or extend `score.ts` — decide at implementation; one module is fine): `nextStreak` (D1) and a hint-flag reader/writer (`tankracer.hint.<key>`). Call sites: countdown start (perfect-start tip), first crate proximity per race (crate tip — one proximity check against the nearest crate t), low-HP first-cross (shield tip). All render via existing `screens.toast()`.

## Risks / Trade-offs

- [Scoring runs per frame for every human-rival pair] → 3 pairs max, scalar math only, DOM writes behind the existing change-cache; negligible vs physics.
- [Near-miss false positives in wall-squeeze/crate clusters] → speed floor + 0.4s confirm window + per-rival cooldown; if playtesting still finds noise, thresholds are single constants in one module.
- [Perfect-start window feels arbitrary] → 0.40s pre-GO window is the genre norm (Mario Kart ~0.4–0.5s); tune via one constant; hint teaches it (D10).
- [Attract camera reveals world edges/fog on track switch] → flyover keeps inside outline bounds; fog already hides draw distance; smoke-tested via existing dev preview before results work begins.
- [localStorage unavailable (private mode)] → every read/write wrapped try/catch (established pattern); features degrade to session-only silently.
- [Medal targets unfair across tank classes] → medal times are absolute per track, consistent with existing best-times design (per-track, tank-agnostic); noted as a deliberate trade-off, revisit only if playtesting complains.
- [Token pass accidentally shifts 2P layout] → no selector renames; visual QA pass (desktop + phone + 2P split) in tasks before completion.

## Migration Plan

Purely additive; no data migration (new `tankracer.*` keys only). Ship as one change; rollback = revert the change commit. localStorage keys never collide with existing ones (`tankracer.best.<trackId>`, mode/ghost/champ flags stay).

## Open Questions

None material. Medal target *values* per track are deferred to an implementation task that runs `scripts/sim-ai.ts` for baseline AI lap times and sets gold/silver/bronze from them — the mechanism (targets in `TrackDef`) is fixed here and does not change specs or task breakdown.
