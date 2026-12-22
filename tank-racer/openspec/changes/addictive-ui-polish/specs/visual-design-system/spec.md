# Spec Delta

## Purpose

A shared visual design system for Tank Racer's HUD and screen overlays: one spacing/alignment grid, one type scale, one panel treatment and one motion vocabulary — so every widget reads as part of the same game and stays legible over any circuit's sky/ground.

## ADDED Requirements

### Requirement: Single alignment grid for HUD and screens
All HUD widgets and screen cards SHALL align to one shared spacing scale (a small fixed set of margin steps derived from one base unit) so that widgets anchored to the same corner or edge share identical inset values. Existing widget positions (minimap top-left, race block top-right, speed bottom-right, health/power bottom-left; per-half equivalents in 2P) SHALL be preserved.

#### Scenario: Same-corner widgets share insets
- **WHEN** two HUD widgets are anchored to the same screen corner in 1P (or in one 2P half)
- **THEN** both use the same inset values from the shared spacing scale instead of the current mixed 16/20/24px values

#### Scenario: Widget positions unchanged
- **WHEN** the design system is applied
- **THEN** each HUD widget remains in its existing corner region and no layout reflows during a race

### Requirement: Readable panel treatment over bright scenes
Every persistent HUD text widget SHALL sit on (or carry) a translucent dark panel or an equivalent contrast treatment so it remains readable over the brightest dressing (desert sand, glacier snow, metro neon). Screen cards SHALL share one card style (background, border, radius, shadow) instead of per-screen one-offs.

#### Scenario: HUD legible on the brightest circuit
- **WHEN** the HUD is viewed over GLACIER LOOP's snow dressing and over DUST BOWL's sand
- **THEN** speed, lap/position, health and score readouts have a consistent dark backdrop or contrast treatment and remain readable

#### Scenario: One card style across screens
- **WHEN** the title, results, podium and pause cards are shown
- **THEN** they share the same card background, border, corner radius and shadow treatment

### Requirement: Type scale hierarchy
Text across HUD and screens SHALL use one defined type scale (display, heading, body, caption steps, viewport-clamped) so that the same kind of information renders at the same size everywhere — e.g. the title heading, results heading and podium heading use the same step; numeric readouts keep tabular figures.

#### Scenario: Same kind of text, same size
- **WHEN** the player views the title card, results card and podium card
- **THEN** their headings all render at the same "heading" scale step, and their body/hint text at the same body step

#### Scenario: Numbers stay tabular
- **WHEN** times or scores update rapidly in any readout
- **THEN** digits do not cause neighboring text to shift horizontally (tabular numeric rendering)

### Requirement: Motion vocabulary with reduced-motion fallbacks
New entrance/emphasis animations (card entrance, widget pops, score count-up) SHALL use the established one-shot class idiom, SHALL be short (< ~1.5s), and every one SHALL have a `prefers-reduced-motion` fallback that reduces it to a gentle opacity change with no scale, slide or strobe.

#### Scenario: Reduced motion softens new animations
- **WHEN** the OS reports `prefers-reduced-motion: reduce` and a results card or score readout animates
- **THEN** the animation runs as a gentle opacity fade with no scale/strobe movement

#### Scenario: Normal motion plays fully
- **WHEN** reduced motion is not requested and the results card appears
- **THEN** the card animates in once and settles into its final aligned position

### Requirement: 2P split-screen layout integrity
In 2-player mode each half SHALL remain an independent view: any widget added by this design system (score/combo, panels) SHALL be scoped inside a half, and the single shared centered minimap SHALL remain between the halves. No new widget SHALL span across the divider or displace existing per-half widgets.

#### Scenario: Score appears independently per half
- **WHEN** both human players' scores differ in a 2P race
- **THEN** each half shows only its own player's score and combo state

#### Scenario: Divider stays clear
- **WHEN** the score/panel widgets are rendered in 2P
- **THEN** nothing overlaps the center split divider or the centered minimap
