# Tasks

Visual tunables (chamfer sizes, gradient stops, glow strengths) are feel-tuned during implementation and recorded as `:root` token values per design D6. Live UI verification uses `playwright-cli` against the dedicated headless Chromium on `bun run dev` (docs/GAMES.md #4); `bun run typecheck`, `bun test` and `bun run build` stay green throughout.

## 1. Typography + panel foundation (design D1/D2)

- [x] 1.1 Replace the `html, body` font with the system DIN stack (`"Bahnschrift", "DIN Alternate", "Franklin Gothic Medium", "Roboto Condensed", "Arial Narrow", system-ui, sans-serif`) and sweep `style.css` for any other `font-family` declarations (all surfaces inherit the one identity). Verify `bun run dev` shows no Courier New anywhere (title, HUD, results, toasts) and text never flashes unstyled on reload with the network throttled offline.
- [x] 1.2 Extend the `:root` token block: deepened `--panel-bg` (≈0.78 alpha) + panel gradient stops, `--chamfer` var with card/plaque/button size steps, glow-strength vars for gold/cyan/orange, edge-highlight color. Keep every existing token name working. Verify `bun run typecheck` + `bun run build` pass (no consumer broken).
- [x] 1.3 Add the chamfered panel system: `clip-path` utility classes at the three scales + `filter: drop-shadow()` depth + layered-gradient hairline edge highlight on a `::before` inset layer (design D2). Convert `.title-card`, `.results-card`, `.podium-card` and the pause card to it — same positions, same alignment grid. Verify side-by-side in devtools that all four cards share chamfer geometry, fill, highlight and shadow; no content clipped on the smallest card (pause).
- [x] 1.4 Halve the chamfer scale inside `.hud-half` via the `--chamfer` var and re-point all new keyframes/animations into the single reduced-motion block at the end of `style.css` as they land (block extended continuously, not retrofitted). Verify with devtools reduced-motion emulation after this group and each later group: new motion is opacity-only.
- [x] 1.5 Live pass on DUST BOWL + GLACIER LOOP (brightest scenes): restyled cards/plaques keep a dark backing and stay legible; screenshot both. Verify `playwright-cli` screenshots show readable panels over sand and snow.

## 2. HUD framing (design D3)

- [x] 2.1 Speed plaque: wrap the existing speed node in a chamfered plaque container with a unit label ("KM/H" caption row) — the cached per-frame writer keeps pointing at the same value node. Verify in `bun run dev` (1P): value updates per frame, no layout shift, plaque matches the panel system.
- [x] 2.2 Health bar segments: add the `repeating-linear-gradient` notch overlay above the existing fill (design D3), keeping the width transition and existing low-HP `.low` pulse threshold. Verify: taking damage depletes smoothly through visible notches; at ≤30% the pulse still engages and clears on respawn.
- [x] 2.3 Position + race block framing: ordinal position plaque (1ST/2ND/3RD/4TH styling) and framed lap/time readout rows inside the shared panel treatment. Verify: position changes still pulse with ▲/▼ chips (race-feedback 4.3 behavior unchanged), tabular digits (no jiggle on rapid updates).
- [x] 2.4 Power-up slot + keycap hints: framed slot with armed state (bright edge + glow) and keycap-style chips on control-hint text. Verify: pickup pop (`.hud-power` one-shot) still fires on arm/consume per kind, hints read as keycaps without new icons files.
- [x] 2.5 2P split check: every plaque/segment renders per half at the halved chamfer scale, nothing overlaps the divider or centered minimap. Verify via `playwright-cli` 2P screenshots (P1 cyan / P2 orange accents intact).

## 3. Title screen presentation (design D4)

- [x] 3.1 Logo treatment: layered text-shadow + gradient-filled `h1` + chrome rule lines (still plain text; no images). Verify: renders on all four tracks' backdrops without legibility loss, degrades when the gradient text path is unsupported (fallback solid color).
- [x] 3.2 Menu rows: glowing selection state (accent left-bar + box-shadow glow + brightness step) on the track/tank selector rows and mode toggles; unselected rows de-emphasized. Verify with keyboard cycling (`←→↑↓`), gamepad cycling, and tap: selection updates instantly, no animation delay blocks input.
- [x] 3.3 Card + goals/goals-block framing: track map canvas, goals rows, streak pill and mode pills get the panel/plaque treatments; edge-only backdrop vignette on `#screens` (center clear so the attract flyover stays visible). Verify: title card entrance staggered ≤1.5s total, flyover remains bright in the center, `6.3` goals block still renders fresh-vs-returning profiles correctly.
- [x] 3.4 Attract-mode continuity check: starting a race still blends camera with no cut frame and no leftover vignette during countdown. Verify in `bun run dev` across a title → countdown → race run.

## 4. Results, podium, pause, toasts (design D4)

- [x] 4.1 Results card: zebra rows, accent highlight bar on human rows (P1 cyan / P2 orange), winner emphasis; gaps/medals/NEW BEST callouts get the `.callout` treatment with a one-shot shine sweep. Verify: single-race results with a medal + new best score render the callouts; 2P results highlight both rows; championship race keeps its sidebar intact and styled.
- [x] 4.2 Podium: metallic per-tier gradient fills on `.podium-step.gold/.silver/.bronze` within the panel system; champion line glows gold. Verify with a finished 4-race series (or devtools-forced podium): three tiers read distinctly, entrance stagger settles ≤1.5s.
- [x] 4.3 Pause + toasts: pause card joins the panel system; toasts get the plaque treatment with the existing auto-fade behavior. Verify: P/Esc pause card renders clean over a paused race; the 2P-blocked toast still shows when enabling 2P with touch/gamepad active.

## 5. Countdown, banners, screen motion (design D5)

- [x] 5.1 Countdown punch-in: per-step scale 1.6→1 + blur→0 keyframes via the `replayAnimation` idiom, "GO!" in the gold treatment; race unlock timing unchanged (`COUNTDOWN_STEP` cross-reference comment preserved). Verify: 3/2/1/GO animation timing matches the current step duration and the race starts on schedule.
- [x] 5.2 Card entrance/transition pass: staggered slide-up+fade entrances on results, podium and pause (per-child `animation-delay`); banners (`FINAL LAP`, `WRONG WAY` styling refresh) keep their auto-fade. Verify: no hard cuts between title → results → podium → title in a full championship loop; wrong-way banner still flashes while active.
- [x] 5.3 Reduced-motion audit for the whole change: emulate `prefers-reduced-motion: reduce` and walk title → countdown → race → results → podium. Verify every new animation (entrances, punch-in, sweeps, selection glow motion, vignette) runs opacity-only with no scale/slide/strobe.

## 6. Touch + small-viewport parity

- [x] 6.1 Phone viewport (≤700px): compress chamfer scale and plaque padding; confirm the existing responsive blocks still prevent overlap with the new shapes. Verify via `playwright-cli` at 390×844 on title, race HUD and results — no overlap, no clipped content, readouts legible.
- [x] 6.2 Touch controls: restyle steer/fire buttons with the panel language while keeping ≥ previous hit-target size (≥44px) and multi-touch safety; `.touch-mode` HUD placements unchanged. Verify on the touch emulation: steer + fire simultaneously works, buttons visually match the system.

## 7. Final integration verification

- [x] 7.1 Full-circuit sweep: run each of the four tracks end-to-end (countdown → 3 laps → results) checking HUD plaques, segments, vignettes and panels against bright/dark dressings. Verify `playwright-cli` screenshots per track archived alongside the pass, console clean.
- [x] 7.2 Cross-platform font check: verify Chromium renders DIN Alternate (macOS) and force the `sans-serif` fallback via devtools override — layout holds with no overflow/overlap in both. Verify screenshots of title + race HUD in both states.
- [x] 7.3 Offline/no-asset audit: production build (`BASE_PATH=/vibecoding/tank-racer/ bun run build`) contains no new binary assets (no font/image files in `dist`), and the game renders fully with the network offline. Verify `dist` file listing + an offline `bun run preview` pass.
- [x] 7.4 Docs + green gates: refresh `public/screenshot.png` with the restyled race HUD, note the visual overhaul in README's project-layout/docs as needed, and confirm `bun test`, `bun run typecheck`, `bun run build` all green. Verify the new screenshot is embedded and the gates pass from repo root.
