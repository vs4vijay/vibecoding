# Evidence — ui-ux-overhaul, batch 11 (final integration & verification)

Fresh captures from the current build (dev server + dev handles, headless Chromium, 1280×720; coarse-pointer shot at Pixel-5 emulation). Each capture was preceded by DOM assertions (element text, aria state, visible `:focus-visible` inset ring, popup/banner visibility), then reviewed against the six spec capabilities.

| File | Shows | Spec capability |
| --- | --- | --- |
| `01-menu.png` | Teko display title; Arena+Normal preselected; bests per difficulty (BEST — / 1200 / 3400); full controls reference; START with visible keyboard-focus ring | `ui-visual-identity` (shared tokens, visible focus); `menu-flow` (explicit start, bests on menu, controls reference) |
| `02-tutorial-step.png` | Panel: "Step 1 of 6" + objective + 6-step checklist + key-cap Skip; HUD visible during tutorial | `tutorial-guidance` (step progress, always-visible skip); `combat-hud` (HUD in tutorial) |
| `03-arena-combat.png` | Full HUD (health, mm:ss timer, "Wave 2 of 3 / 0 enemies standing", score 66, ×1 combo with chain-window bar); "WAVE CLEARED" banner; world-anchored "×1 COMBO +66" popup at the victim | `combat-hud` (all widgets + popups); `ui-visual-identity` (banner component) |
| `04-pause.png` | Pause overlay: controls reference repeated, Resume focused (ring), Restart/Menu/Sound, HUD dimmed but readable behind | `menu-flow` (pause behavior, controls repeat); `combat-hud` (dimmed visibility) |
| `05-results.png` | Grade S; tally settled at 5826 (= NEW BEST — 5826); per-label breakdown; run time; Retry default-focused | `endgame-screens` (grade, new-best celebration, tally, breakdown, retry emphasis) |
| `06-death.png` | "YOU DIED" cinematic title, "Wave 1 — Attempt 1", Retry default-focused | `endgame-screens` (death screen quick retry) |
| `07-coarse-pointer.png` | Pixel-5 (touch) load: keyboard/mouse warning shown, game never boots (no menu DOM) | `ui-visual-identity` (coarse-pointer guard unchanged) |

Notes:
- `audio-feedback` has no visual artifact — it is covered by `tests/ui/sfx.test.ts` (pure state machine), the batch-10 browser pass (`.qa-batch10/`), and the zero-console-error runs in batch 11 (autoplay policy + mute persistence asserted in `tests/playwright/game-loop.test.ts`).
- Reduced-motion + keyboard-only flow (menu → arena → pause → resume, no mouse) is a persistent gate: `tests/playwright/a11y-flow.test.ts`.
