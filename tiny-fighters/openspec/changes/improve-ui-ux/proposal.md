# Proposal — improve-ui-ux

## Why

The game's UI works but shows its scaffolding: menus are styled with ad-hoc CSS and text-only lists, the canvas is a fixed 960×540 CSS block that clips on small screens and never upscales, only P1's keyboard can navigate menus (gamepads can join a match but can't move a cursor), and several UI bugs undermine trust — persisted key remaps are saved but never applied to gameplay, the results screen references CSS classes that don't exist, hit-flash data is tallied but never drawn, and there is no mute control anywhere. A cohesive UI/UX pass makes the game presentable, playable on any screen, and fair for all 4 local players, without touching the deterministic sim.

## What Changes

- **Responsive display**: the canvas scales to fit the browser window (contain-fit, letterboxed, DPR-aware backing store) while keeping the 960×540 logical view and sim coordinates untouched.
- **Unified menu navigation**: one cursor/focus model shared by all menu scenes — keyboard, mouse (hover syncs cursor + click confirms), gamepad (d-pad/left stick navigates, attack confirms, defend goes back), and touch taps. Consistent Back affordance (defend / Esc) on every scene, including new Back options on Mode and Stage Select.
- **Match-setup screens overhauled**:
  - Title: menu loses the "press attack" gate; opens directly on the menu with a visible selected state.
  - Mode: FFA / Teams cards get one-line descriptions and a Back option.
  - Fighter Select: character cells show atlas portraits instead of text-only ids; each joined player gets a visible cursor with their player color; picked cells carry a visible owner mark; clicking a cell with the mouse joins **that slot's** next free player (not always P1); duplicate-pick rule stays.
  - Stage Select: stage cards get a visual preview block and a Back option; the seed is shown in a readable, labeled chip with an explanation of rematch seeding.
- **Battle HUD improvements**: bars are labeled with player number + archetype-colored nameplate, hit flashes are rendered as real feedback (screen-space flash indicator the sim already tallies), and the HUD stays inside the letterboxed 960×540 view.
- **Pause & audio controls**: pause overlay is resumable from keyboard/gamepad (not click-only), and a mute toggle (persisted to the existing `tiny.muted` key) is reachable from pause and the title footer.
- **Results & controls presentation**: results banner/standings get the styles they currently reference but don't have; the Controls screen shows each player's **effective** bindings (defaults + persisted remaps).
- **Bug fix — applied remaps**: persisted bindings in `tiny.bindings.v1` are loaded at boot and actually drive gameplay input; the remap overlay edits the same live mapper instead of a throwaway one.
- **Style foundation**: the shared palette/type/layout rules move from the inline `<style>` block into a real stylesheet plus a small UI-tokens module, so scenes stop hardcoding colors; component helpers in `src/ui/kit.ts` gain button/panel/hint primitives with a visible selected/focus state.

**Non-goals (recorded assumptions)**: no sim changes of any kind (golden hash untouched — HUD reads world state read-only); no match timer (needs new sim semantics); no new art/audio assets (reuse existing CC0 atlas frames); no new persistence keys beyond the two approved ones; no network/mobile-native features.

## Capabilities

### New Capabilities

- `display-scaling`: how the 960×540 logical view scales to fit any browser window with letterboxing and DPR-aware rendering, without changing sim coordinates.
- `menu-navigation`: cross-screen rules for navigating every menu with keyboard, mouse, gamepad, or touch — cursor model, confirm/back conventions, visible selection state.
- `match-setup-screens`: behavior of the Title, Mode, Fighter Select, and Stage Select screens — joining players, per-player cursors and pick marks, portraits, mode/stage descriptions, back navigation, seed display.
- `battle-hud`: in-battle HUD legibility (player-tagged bars, hit feedback), pause overlay resumability from all devices, and the mute toggle.
- `results-presentation`: post-match results screen presentation and its action set (rematch / change setup / menu).
- `custom-bindings`: persisted key remaps load at boot and actually drive gameplay; the remap overlay edits live bindings and the Controls screen shows each player's effective bindings.

### Modified Capabilities

(none — the project has no main specs yet; all of the above are new)

## Impact

- **Code**: `src/ui/**` (kit, scene-manager, overlays, all 7 scenes, touchpad), `index.html` (style block → extracted stylesheet), `src/main.ts` (canvas scaling/DPR, boot-time binding load), `src/input/mapper.ts` + `src/ui/scenes/battle.ts` (live mapper, effective bindings), `src/render/renderer.ts` (HUD bar rendering, DPR backing store). Two concurrent rAF loops (main.ts + battle) get unified or explicitly documented in design.
- **Tests**: `tests/ui/scenes.test.ts` and related UI tests need updates where behavior changes (pointer-join targeting, title flow, pause resume, remap application); existing golden replay, determinism, and sprite-refs gates must stay green.
- **Persistence**: read/write only `tiny.bindings.v1` and `tiny.muted` (both pre-approved keys; no new keys).
- **Sim**: none — `src/sim/**`, `src/data/**`, and the golden hash are untouched.
