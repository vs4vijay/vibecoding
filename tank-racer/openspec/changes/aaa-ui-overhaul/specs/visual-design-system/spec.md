# Spec Delta

## Purpose

A AAA-grade presentation layer for Tank Racer's UI: display typography, angular chamfered panels, framed HUD readouts, cinematic screen treatment and motion — so every surface reads as a shipped racing title while keeping the game's structural guarantees (shared alignment grid, legibility over any circuit, 2P split integrity, reduced-motion fallbacks) and the zero-binary-assets rule.

## ADDED Requirements

### Requirement: Display typography system
All game UI text SHALL render in a DIN/military-style condensed font identity built from locally available system fonts (with a graceful fallback chain ending in a generic family), SHALL NOT load any font files over the network or bundle font binaries, and SHALL keep tabular figures on all numeric readouts. Display-level text (game title, countdown, track names, headings) SHALL be uppercase with letter-spacing; body/hint text SHALL remain sentence-case and legible at caption sizes.

#### Scenario: No font fetches
- **WHEN** the game is loaded offline (or with the network panel open) on any supported OS
- **THEN** the UI text renders entirely from the local system font stack, no font file requests occur, and text never flashes unstyled

#### Scenario: Consistent identity across every surface
- **WHEN** the HUD, title, countdown, results, podium, pause, toasts and touch controls are viewed
- **THEN** they all render in the same font identity (no leftover monospace-default surfaces), with display text uppercase/tracked and numeric readouts tabular

#### Scenario: Readouts do not jiggle
- **WHEN** speed or lap-time values update every frame
- **THEN** digit changes do not shift neighboring text horizontally

### Requirement: Chamfered panel language
HUD widgets and screen cards SHALL share one angular panel system: chamfered (cut) corners instead of plain rounded rectangles, a layered dark fill with a subtle gradient, a hairline light edge highlight, and a drop shadow — the same system across all four screen cards (title, results, championship standings, podium) and the HUD's plaque-style widgets. Panels SHALL keep a dark backing sufficient for legibility over the brightest circuits (sand, snow, neon).

#### Scenario: One panel system everywhere
- **WHEN** the title, results, podium and pause cards and the HUD plaques are viewed side by side
- **THEN** they share the same chamfer geometry, fill treatment, edge highlight and shadow vocabulary (per-corner mirroring aside)

#### Scenario: Legible over the brightest scene
- **WHEN** the restyled HUD is viewed over GLACIER LOOP's snow and DUST BOWL's sand
- **THEN** every readout retains a dark backing or equivalent contrast treatment and remains readable

#### Scenario: Layout contract unchanged
- **WHEN** the panel system is applied
- **THEN** every HUD widget stays in its existing corner region, 2P halves keep independent widgets with a clear divider and centered minimap, and all existing responsive breakpoints still hold with no overlap or clipping introduced by the new shapes

### Requirement: Framed HUD readouts
The HUD's primary readouts SHALL be presented as framed instrument-style widgets: the speed readout as a plaque with a unit label, the health bar as a segmented (notched) bar with a distinct low-health state, the race position as an ordinal plaque (1ST/2ND/…), the power-up slot as a framed slot with an armed state, and keyboard hints as keycap-style chips. All iconography SHALL be inline SVG or pure CSS — no image files.

#### Scenario: Speed reads as an instrument
- **WHEN** the player accelerates during a race
- **THEN** the speed plaque shows the numeric value with a unit label in the shared panel treatment, in both 1P and each 2P half

#### Scenario: Health degrades through segments
- **WHEN** the player takes damage
- **THEN** the notched health bar depletes smoothly while segment notches remain visible, and the existing low-health pulse state still engages at the same threshold

#### Scenario: No binary UI assets
- **WHEN** the production build is inspected
- **THEN** the UI adds no image/font/audio files; decoration is CSS and inline SVG only

### Requirement: Cinematic screen presentation
The title screen SHALL present a large layered game-logo treatment, angular menu rows with a clearly glowing selected state, and framed track/tank/goals cards over a subtle darkened backdrop scrim. Results SHALL use zebra rows with an accent highlight bar on human rows; medal and new-record callouts SHALL get a distinct celebration treatment (glow/shine). The podium SHALL render with metallic per-tier treatments (gold/silver/bronze). Countdown, banners, pause and toasts SHALL receive the same presentation language.

#### Scenario: Title selection is unmistakable
- **WHEN** the player cycles tracks or tanks with keyboard, gamepad or tap
- **THEN** the selected row/card shows the glowing selection state immediately, and unselected rows stay visibly de-emphasized

#### Scenario: Results hierarchy at a glance
- **WHEN** the results card is shown after a race
- **THEN** human rows are visually distinguished from AI rows, the winner is emphasized, and a medal/new-best callout on a human row renders with its celebration treatment

#### Scenario: Podium tiers read as metals
- **WHEN** the championship podium is shown
- **THEN** the gold, silver and bronze steps each carry their own metallic treatment while sharing the panel system

### Requirement: Cinematic motion with reduced-motion parity
Screen entrances SHALL use short, staggered animations (each element < ~1.5s to settle), screen-to-screen transitions SHALL be slide+fade rather than hard cuts, and the countdown SHALL use a punch-in emphasis per step. Every new animation SHALL keep the established one-shot class idiom and SHALL have a `prefers-reduced-motion: reduce` fallback that reduces it to a gentle opacity change (no scale, slide, sweep or strobe). Motion SHALL never delay interactivity: menus are operable as soon as their controls are visible.

#### Scenario: Staggered card entrance settles quickly
- **WHEN** the results card appears
- **THEN** its title, rows and sidebar animate in as a short stagger and all elements settle within ~1.5s of the card appearing

#### Scenario: Reduced motion softens everything new
- **WHEN** the OS reports `prefers-reduced-motion: reduce`
- **THEN** every animation added by this change (entrances, transitions, countdown punch, shine sweeps, selection glow motion) runs as opacity-only fades

#### Scenario: Motion never blocks input
- **WHEN** a card or menu is mid-entrance-animation
- **THEN** the player can already interact with its controls (start race, cycle selection, restart)

### Requirement: Touch and small-viewport parity
The restyled UI SHALL preserve the touch-control layout contract: steering/fire buttons keep at least their previous hit-target size (≥ 44px), remain multi-touch safe, and the phone-viewport HUD rules continue to prevent widget overlap. Decorative treatments SHALL degrade (smaller chamfers, condensed spacing) rather than displace content on small viewports.

#### Scenario: Touch targets survive the restyle
- **WHEN** the game runs on a touch device in race mode
- **THEN** the steer and fire buttons are at least as large as before the change and remain fully usable with two simultaneous touches

#### Scenario: Phone viewport stays clean
- **WHEN** the game is viewed at a phone-sized viewport (≤ 700px) on the title and during a race
- **THEN** no widgets overlap, no chamfered shape clips content, and all readouts remain legible
