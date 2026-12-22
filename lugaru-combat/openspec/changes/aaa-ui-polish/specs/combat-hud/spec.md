# Spec Delta: combat-hud

## Purpose

Add AAA-grade feedback flourishes to the existing combat HUD — a ghost-damage health bar, segment ticks, an animated score ticker, and a combo impact pulse — without changing what the HUD reports, when it updates, or its render-path plumbing.

## ADDED Requirements

### Requirement: Ghost-damage health bar
When the player takes damage, the health bar SHALL show a trailing "ghost" fill at the pre-damage fraction that, after a tunable delay, drains to the current health fraction over a tunable duration; on healing, the fill SHALL move immediately with no ghost. The ghost fill SHALL NOT alter the existing danger presentation (danger color and pulse still govern the real fill at or below the low-health threshold).

#### Scenario: Damage leaves a draining ghost
- **WHEN** the player takes a hit from 100% to 70% health
- **THEN** the real fill snaps to 70% immediately and a ghost fill drains from 100% to 70% after the tunable delay

#### Scenario: Healing snaps
- **WHEN** the player's health increases
- **THEN** the fill moves to the new fraction immediately and no ghost appears

#### Scenario: Reduced-motion ghost
- **WHEN** damage is taken with reduced motion requested
- **THEN** no drain animation plays — the ghost is skipped and the bar shows only the real fill

### Requirement: Health bar segment ticks
The health bar track SHALL display fixed segment ticks as a surface detail so health can be read in fractions at a glance; the ticks are presentation only and the fill continues to track the exact health fraction.

#### Scenario: Ticks are decoration only
- **WHEN** the player's health is at an arbitrary fraction such as 63%
- **THEN** the fill edge sits at 63% of the track regardless of tick positions, with ticks visible behind it

### Requirement: Animated score ticker
The HUD's displayed score SHALL chase the actual score — increasing toward it with bounded per-frame movement under a tunable behavior — and SHALL converge on the exact actual value. When the score is settled the display SHALL equal the actual value exactly.

#### Scenario: Score chases a hit
- **WHEN** a strike awards points and the next rendered frame reads the HUD
- **THEN** the displayed value has moved toward the new total without exceeding it, and settles at the exact total shortly after

#### Scenario: Reduced-motion ticker
- **WHEN** points are awarded with reduced motion requested
- **THEN** the displayed score equals the actual score immediately with no chase

### Requirement: Combo impact pulse
When the combo chain escalates to a higher tier, the combo counter SHALL play a one-shot impact pulse (brief scale-and-settle); the pulse SHALL NOT retrigger while the tier stays unchanged and SHALL degrade to an opacity-only flash under reduced motion.

#### Scenario: Tier escalation pulses once
- **WHEN** a chained hit raises the combo from tier 1 to tier 2, and later chained hits stay within tier 2
- **THEN** the pulse plays exactly once at the escalation and not on subsequent same-tier hits

#### Scenario: Reduced-motion pulse
- **WHEN** a tier escalation occurs with reduced motion requested
- **THEN** the counter responds with an opacity-only flash and no scale movement

### Requirement: HUD reporting unchanged by flourishes
The flourishes SHALL NOT change what the HUD displays or when it updates: health, wave, score, combo, weapon, and timer continue to track sim state within one rendered frame via the existing per-frame snapshot, all flourishes are driven on the render path from values the HUD already receives, and the steady-state DOM node count grows only by the fixed ghost-fill element.

#### Scenario: Values still track during sustained combat
- **WHEN** a sustained fight produces frequent damage, scoring, and combo changes
- **THEN** every HUD field still reflects current sim state within one rendered frame, and the existing HUD test selectors continue to pass
