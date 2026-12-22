# Proposal: UI/UX Overhaul — Polished, Addictive, Usable

## Why

The prototype's interface is functional but reads as amateur ("made by kids"): default system fonts, flat MS-Paint green buttons, bare text banners. More critically, the game gives the player almost no feedback while fighting — there is **no health bar, no wave/score/combo display, and no hit feedback beyond a red vignette** — and the strongest addictive hooks already built into the sim (the ×2×4×8 combo chain, per-difficulty best scores, style bonuses like Reversal/Ninja Throw) are **completely invisible** to the player. The menu also auto-starts the game the moment a mode button is clicked, so difficulty can't be chosen deliberately.

A UI/UX pass is the highest-leverage remaining work: the combat sim, waves, scoring, and AI are done; what's missing is the layer that makes players *feel* the systems and want one more run.

## What Changes

- **Visual identity system** (replaces the current ad-hoc CSS): dark "hunter" art direction — matte-black panels, bone/rust/moss palette, bundled condensed display font, sharp clipped-corner components, consistent focus states, `prefers-reduced-motion` support. Applied across every overlay.
- **In-game HUD** (new): player health bar with low-HP state, wave progress (Wave 2/3 + enemies-remaining pips), live score with combo counter and chain-window bar, weapon/durability indicator, run timer.
- **Combat feedback** (new): floating score popups world-anchored over kills/bonuses (Reversal!, Ninja Throw!, ×4 COMBO), KO sting banner, damage-direction flash — render-side only, pooled DOM.
- **Menu redesign** (**BREAKING** interaction change): mode + difficulty are *selections*; an explicit START button launches the run. Shows per-difficulty best scores and a controls reference. Fixes the auto-start footgun.
- **Tutorial redesign**: visible step progress (Step 2/6) with a checklist, per-step success confirmation (checkmark + sting), always-visible Skip, completion banner flowing into the arena.
- **Results screen**: letter grade (S/A/B/C/D from score thresholds), NEW BEST celebration with animation, count-up score tally, breakdown table kept, Retry button emphasized and focused by default, best-score delta line ("Beat your best by 320").
- **Death screen**: cinematic "YOU DIED" treatment with quick-retry (R + default-focused button) and wave/attempt context.
- **Pause screen**: gains a controls reference and consistent component styling; Resume focused by default.
- **Minimal procedural SFX layer** (new, no audio assets): WebAudio-synthesized UI clicks, hit-confirm ticks, combo pitch escalation, KO sting, low-HP pulse, wave-banner whoosh; mute toggle persisted to localStorage.
- **Tunables discipline**: all new timings/thresholds (popup lifetimes, grade cutoffs, combo-bar warning fraction, SFX gains) live in a new pure-data `src/data/hud.ts`.

## Capabilities

### New Capabilities
- `ui-visual-identity`: shared design-token theme (palette, typography, components, motion, accessibility) all overlays consume.
- `combat-hud`: in-combat HUD (health, wave progress, score/combo, weapon, timer) and world-anchored score popups.
- `menu-flow`: main menu selection flow (explicit start, best scores, controls reference) and pause overlay behavior.
- `tutorial-guidance`: gated tutorial step progress, success confirmation, skip affordance, completion handoff.
- `endgame-screens`: results screen (grade, best celebration, tally, retry emphasis) and death screen (quick retry, attempt context).
- `audio-feedback`: procedural SFX layer with persisted mute toggle.

### Modified Capabilities

(none — the project has no existing specs; all capabilities above are new)

## Impact

- **Code**: `src/ui/dom.ts` (theme tokens + component CSS rewrite), new `src/ui/hud.ts`, `src/ui/sfx.ts`, rewrites of `menu.ts`/`tutorial.ts`/`results.ts`/`pause.ts`; `src/game.ts` gains HUD snapshot wiring, score-event plumbing, and SFX hooks in render paths only; small pure additions to `src/combat/scoring.ts` (combo-state read accessor, drained event log); `index.html` (font preload, root tweaks); `src/data/hud.ts` (new pure-data tunables); `src/ui/persistence.ts` (mute + menu selections persistence).
- **Constraints respected**: sim/renderer separation untouched — HUD/SFX live in `src/ui/` and read sim state pushed from `game.ts`'s render path; `src/combat/` stays three/Rapier-free and DOM-free; no new gameplay keys (locked control scheme unchanged); no `Date.now()`/`Math.random()` in sim paths.
- **Tests**: `tests/playwright/game-loop.test.ts` must be updated for the explicit-START menu flow (clicking Arena no longer auto-starts); new vitest coverage for grade thresholds, combo read accessor, SFX state machine (pure parts), and persistence of mute; live browser screenshot pass for visual verification per AGENTS.md.
- **Dependencies**: one bundled woff2 display font asset (local, no CDN — build must stay deployable from any subpath). No new runtime packages; SFX uses the browser's WebAudio API directly.
