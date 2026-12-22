# Spec Delta: endgame-screens

## Purpose

Make run endings — victory results and death — into hooks for the next attempt: graded performance, celebrated personal bests, and one-input retries.

## ADDED Requirements

### Requirement: Letter grade on results
The results screen SHALL display a letter grade (S, A, B, C, or D) derived from the run's total score against per-difficulty grade thresholds held in tunables, with S requiring the highest total.

#### Scenario: Grade reflects thresholds
- **WHEN** a Normal run ends with a total that meets the S threshold
- **THEN** the results screen shows grade S; a total below the D threshold shows D

### Requirement: New-best celebration and best delta
When the final score exceeds the stored best for the difficulty, the results screen SHALL present a NEW BEST celebration with a distinct animated presentation; otherwise it SHALL show the standing best and the point gap to it.

#### Scenario: First-place finish celebrated
- **WHEN** a run ends with a total above the stored best for its difficulty
- **THEN** the results screen shows the NEW BEST celebration and the stored best is updated

#### Scenario: Best not beaten
- **WHEN** a run ends below the stored best
- **THEN** the screen shows the stored best and the shortfall (e.g. "320 points from your best")

### Requirement: Score tally animation
The results total SHALL count up from zero to the final value over a tunable duration, and any user input (click or key) SHALL skip the animation to the final value immediately. With reduced motion requested the final value renders without counting up.

#### Scenario: Tally is skippable
- **WHEN** the tally is animating and the player clicks
- **THEN** the total immediately displays the final value

### Requirement: Retry emphasis
On the results screen the Retry control SHALL receive keyboard focus by default so Enter restarts immediately, and the existing R-key restart SHALL continue to work.

#### Scenario: Enter retries
- **WHEN** the results screen is shown and the user presses Enter
- **THEN** a new run starts on the same difficulty without using the mouse

### Requirement: Breakdown retained
The results screen SHALL retain the per-label score breakdown (label, hit count, points) and the run time alongside the new grade and celebration elements.

#### Scenario: Breakdown rows listed
- **WHEN** a run with reversals and combo points ends
- **THEN** the breakdown lists each scored label with its count and accumulated points

### Requirement: Death screen quick retry
The death overlay SHALL present a cinematic "YOU DIED" treatment with the current wave and the attempt count for that wave, SHALL focus the Retry control by default, and SHALL preserve the existing bindings (R retries the wave, Esc returns to the menu).

#### Scenario: Death context and retry
- **WHEN** the player dies on wave 2 for the third time
- **THEN** the overlay reads "YOU DIED" with "Wave 2 — Attempt 3" context and Enter (focused Retry) restarts wave 2
