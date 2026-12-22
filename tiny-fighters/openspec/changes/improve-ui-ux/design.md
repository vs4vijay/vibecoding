# Design — improve-ui-ux

## Context

All menus are DOM overlays mounted in `#ui` above a fixed `<canvas width=960 height=540>`; every scrap of CSS lives in the `<style>` block in `index.html`. `src/ui/kit.ts` provides `el()`/`panel()`/`onMenuKeys()`. Menus are P1-keyboard + mouse-click only; gamepads can join at select (`pad-join.ts`) but cannot navigate menus. The renderer already pins its own `VIEW_W=960 / VIEW_H=540` constants and the camera letterboxes the arena inside that logical view — nothing reads `canvas.width` for layout except `battle.draw()`'s clear. Audio already persists mute state under `tiny.muted` (`MUTED_KEY`, `toggleMute()`), but no UI calls it. The mapper (`src/input/mapper.ts`) is complete (load/remap/persist/duplicate-guard) but battle wires keyboards via bare `resolveKeymaps()` and each remap overlay builds a throwaway mapper — persisted remaps never reach gameplay. The fighters atlas exposes one `<charId>_idle` frame per archetype, so portraits need no new art.

Constraints that shape everything below: sim stays untouched (golden hash); persistence keys stay exactly `tiny.bindings.v1` / `tiny.muted`; logical view stays 960×540; bun-only tooling; `tests/ui/scenes.test.ts` (581 lines) pins most current scene behavior and uses a fake DOM.

## Goals / Non-Goals

**Goals:**
- One shared menu-cursor controller used by every scene, driven by keyboard + pointer + gamepad.
- Window-fit scaling with DPR-crisp backing store, layout-neutral to the sim.
- Visible per-player identity in select and battle HUD, using the existing player colors and idle sprites.
- Live binding pipeline: boot-load → gameplay → remap overlay → Controls display, one mapper instance.
- CSS extracted from `index.html` into a real stylesheet with design tokens; kit gains primitive components.

**Non-Goals:**
- No sim, data-sheet, or golden-hash changes; no match timer; no new art/audio assets; no new storage keys; no canvas-side UI framework (DOM overlay stays); no unification of the two rAF loops (see Decisions).

## Decisions

### D1 — Scaling: DPR-aware backing store, transform-pinned logical view

`main.ts` owns a `fitCanvas()` resize handler: compute contain-fit scale `s = min(winW/960, winH/540)`, set CSS `width/height` on the canvas to `960·s × 540·s`, set the backing store to `round(960·s·dpr) × round(540·s·dpr)`, and `ctx.setTransform(s·dpr, 0, 0, s·dpr, 0, 0)` before each frame's draw. All existing draw code keeps logical coordinates — the renderer's `VIEW_W/VIEW_H` and camera math are untouched, satisfying the "scaling never changes sim coordinates" invariant.

- *Alternative considered:* CSS-only `max-width/max-height` scaling — trivial but leaves a 1× backing store (blurry on HiDPI/large windows, fails the crispness spec). Rejected.
- *Alternative considered:* scaling via CSS `transform` on a wrapper — same blur problem.
- `battle.draw()` changes its clear from `canvas.width/height` to clearing the full backing store before the transform reset (or `clearRect(0,0,960,540)` under the transform). Touchpad and `#ui` overlay keep fixed positioning; overlay text scales via a root `font-size` set from `s` (one CSS var, `--ui-scale`), so menus grow/shrink with the canvas.

### D2 — Menu controller in kit, not per-scene ad-hoc code

Add a small `menu()` helper to `src/ui/kit.ts`: takes item elements + an "activate(index)" callback, owns the cursor index, applies `.selected`, and exposes `move(±1)`, `setCursor(i)`, `activate()` and a `dispose()`. Scenes keep their layouts; they just hand items in.

- **Keyboard:** `onMenuKeys()` gains an optional resolved-keymap parameter (see D3) so P1 remaps drive menu navigation; arrow keys are added as a universal fallback (they currently work only incidentally via P1's map).
- **Pointer:** each item gets `pointerenter → setCursor(i)` (hover = selection, one highlight, no separate hover state) and existing click = activate.
- **Gamepad:** a `padMenuNavigator()` polled from each scene's `update()` (scenes already poll there): d-pad/left-stick edges move the cursor (with an initial-delay + repeat cadence), attack confirms, defend backs. Reads `systemSnapshot(i)` for connected pads, mirroring how battle polls pads.
- **Touch:** taps already dispatch click; no extra work beyond keeping tap targets ≥24 logical px (new components enforce this via CSS).

### D3 — One live Mapper at boot

`main.ts` creates a single `createMapper({ humanSlots: [0,1,2,3] })`, calls `loadBindings(storage)` once, and passes it through `SceneCtx` (field `bindings`). Battle resolves keyboards from `bindings.bindings()` instead of `resolveKeymaps()`; `buildRemapOverlay` receives that mapper instead of constructing its own and persists on every successful bind (unchanged behavior). The Controls scene renders `bindings.bindings()` — effective maps — and flags entries that differ from `DEFAULT_KEYMAPS` as customized. `kit.onMenuKeys()` takes keymaps from the same source so P1's remapped attack still confirms menus. Corrupt payloads keep the existing sanitize-and-ignore path (never crash boot).

### D4 — Per-player cursors on the select grid

Extend each `SelectSlot` view with a cursor cell index (initialized to the slot's roster-order default archetype). While joined, a player's direction actions move their cursor (clamped to the 3×2 grid) and their `charId` follows it; join/un-join (attack), team cycle (defend), and global confirm (jump) keep today's semantics so the existing flow tests keep passing. The grid renders per-player cursors as colored overlays (`PLAYER_COLORS[i]` border + `P#` tag), and each cell renders every owner's mark. Pointer clicks join the next unjoined slot; when all humans are joined they re-pick the lowest-numbered joined player (spec'd behavior).

Portraits: each cell gets a small `<canvas>` blitted once from `assets.fighters.frame("<charId>_idle")`. Battle-scene art loads lazily today; select needs the fighters atlas at scene build, so `main.ts` preloads the fighters atlas (only — props/fx/bg stay lazy) and hands it via `SceneCtx`. Magenta-box fallback applies on atlas failure (existing policy).

### D5 — Hit-flash rendering (render-only)

`FlashState[]` is already tallied in battle. Pass a read-only `flashes` view into `renderer.draw()` as an optional parameter; the renderer tints the victim sprite with a white/red overlay (`strength` → alpha, cleared when `ticks` hits 0) and blinks the victim's HUD nameplate. Pure presentation — the sim never sees it.

### D6 — Pause/mute/results as kit components

- Pause overlay: built from the same `menu()` controller so it has a cursor; Resume is the default selected item; keyboard (Escape or the pause key again — battle's `togglePause()` learns to close when `paused`), gamepad confirm/defend, and click all resume. Remap/Quit unchanged in behavior.
- Mute: pause overlay and Title footer get a MUTE toggle calling the existing `ctx.audio.toggleMute()`; label reflects the returned state. Persistence is already inside `audio.ts` (`tiny.muted`) — no new storage code.
- Results: add the missing `.banner/.standings/.kd-row` styles; standings rows colorize with `PLAYER_COLORS`; Rematch/Change Setup/Menu become real menu items (clickable + keyboard + gamepad) replacing the invisible key shortcuts; hints text stays.

### D7 — Stylesheet + tokens, no CSS-in-JS

Move the `<style>` block to `src/ui/styles.css` (imported by `main.ts`; Vite bundles it). Tokens as CSS custom properties on `:root` (`--gold`, `--team-red/blue`, `--p1..p4`, `--bg-panel`, `--border`, `--ui-scale`). `kit.ts` keeps the TS color constants for canvas/inline-style use, with a comment pairing them to the CSS vars (single source would need getComputedStyle round-trips — not worth it for six literals). Components (`.card.action`, `.hint`, `.chip`, new `.cursor`, `.portrait`) get the focus/selected/tap-target rules once, in CSS.

### D8 — Two rAF loops stay

`main.ts`'s UI ticker and battle's internal loop both exist today and tests pump them separately. Unifying them risks pause/teardown semantics for zero user-visible gain — document the pairing in `main.ts` (already commented) and move on.

## Risks / Trade-offs

- **[tests/ui/scenes.test.ts churn]** cursor/pause/pointer-join behavior changes break pinned tests → update tests in the same task as each behavior change; fake-dom harness gains a `pointerenter`/gamepad-snapshot helper.
- **[DPR transform leaks]** any code that still reads `canvas.width` as a logical size draws wrong at dpr>1 → grep-gate in review + one manual check at dpr=2 (e2e smoke runs at dpr=1).
- **[Gamepad menu nav double-fires with pad-join]** at select, pressing attack confirms a pick and pad-join may also fire → pad-join consumes the press edge first (existing watcher semantics); the navigator ignores pads that just joined this frame.
- **[Portraits depend on atlas load timing]** select now needs the fighters atlas before first paint → preload in `main.ts` alongside content (one small PNG); magenta fallback keeps boot unblockable.
- **[Duplicate-code claims in menus]** P1/P3 share `,`/`/` until the fallback resolves — `onMenuKeys` already mirrors `resolveKeymaps` including the P3 fallback; routing it through the shared mapper (D3) removes that duplication rather than adding to it.
- **[Scope creep into sim]** HUD identity wants player numbers — they come from slot order in the UI layer only; no `WorldState` fields added.

## Migration Plan

Single deployable (no schema/data migrations). Storage keys unchanged, so existing players' saved bindings keep working — and start actually applying for the first time. Rollback = revert the commit; nothing persisted is reshaped.

## Open Questions

None blocking. If portraits prove visually muddy at 140×96 cell size, fall back to tinted silhouette + archetype initial (CSS-only) — a presentation choice inside the same spec.
