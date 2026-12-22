# Proposal

## Why

The game underneath is complete and competitive, but the UI still reads as a prototype: a monospace default font, flat translucent boxes, and minimal motion. The presentation layer is now the single biggest gap between "hobby demo" and a shipped title — and it is also the cheapest gap to close, because it touches no gameplay code.

## What Changes

A AAA-grade visual overhaul of every UI surface (HUD, title, countdown, banners, results, championship standings, podium, pause, toasts, touch controls), in the direction of modern racing-game presentation (angular metal-and-glass panels, display typography, cinematic motion):

- **Typography**: replace the global `"Courier New", monospace` default with a DIN/military-style **system font stack** (e.g. Bahnschrift / DIN Alternate / Roboto Condensed fallbacks), heavy weights, uppercase display text with wide tracking, tabular figures for all readouts. No webfont files are bundled — the zero-binary-assets convention stands.
- **Panel language**: chamfered/clipped corners (CSS `clip-path`), layered gradient fills, hairline top-edge highlights, subtle diagonal stripe texture, deeper shadows — one shared system for HUD widgets and screen cards.
- **HUD framing**: plaque-style speed readout with unit label, segmented chevron-notch health bar, framed race block with ordinal position plaque, keycap-style control hints, small inline-SVG accent icons (text-based, no assets).
- **Title screen**: large layered logo treatment, angular menu rows with a glowing selection state, framed track/tank/goals cards, subtle animated backdrop scrim.
- **Screen motion**: staggered card entrances, slide+fade screen transitions, shine sweeps on records/medals, countdown punch-in — every new animation keeps the established one-shot class idiom and a `prefers-reduced-motion` opacity-only fallback.
- **Results/podium**: metallic podium gradients, zebra rows with a player highlight bar, medal/record callout treatment.
- **Color**: extend the existing token set (deeper panel darkness, accent duotone gradients, controlled glows on gold/cyan/orange) rather than replacing it.

Preserved by design: all widget positions and the 2P split-screen layout integrity, every response/responsive breakpoint and touch-control layout, the low-poly PS1-era 3D scene itself (this change is UI-only), all controls and state flow, and the no-new-binary-assets / no-new-dependencies rules.

## Capabilities

### New Capabilities

- `visual-design-system`: Reuses the capability path introduced by the (complete, unarchived) `addictive-ui-polish` change. This delta ADDS the AAA presentation requirements — display typography, chamfered panel language, HUD framing, cinematic screen presentation, motion design — as separate, co-existing requirements. Where treatments overlap (e.g. card styling evolves from flat translucent to chamfered layered), the richer treatment supersedes the earlier look while keeping the same structural guarantees (one shared system, alignment grid, legibility, 2P integrity, reduced-motion fallbacks).

### Modified Capabilities

(none — `openspec/specs/` has no synced main specs yet; deltas in this repo are change-local ADDED requirements per the established organization)

## Impact

- `src/style.css` — the bulk of the work: font stack, panel/widget/card restyling, new keyframes.
- `src/screens.ts` — DOM structure changes for title/results/podium/countdown markup (class hooks, decorative wrappers); screen APIs and data flow unchanged.
- `src/hud.ts` — HUD widget DOM restructure (plaque/segment/bar wrappers); per-frame writer cache and update contract unchanged.
- `index.html` — unchanged (no font links; styles stay in `style.css`).
- No new dependencies, no gameplay modules touched (`game.ts`, `track.ts`, `tank.ts`, …), no new assets.
- Verification: `bun test` / `bun run typecheck` / `bun run build` stay green (pure-logic suites are unaffected); live UI pass with `playwright-cli` screenshots per `docs/GAMES.md`, including 2P split, touch viewport and reduced-motion emulation.
