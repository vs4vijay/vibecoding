# Spec Delta

## Purpose

Reward *how* you race, not just where you finish: a skill score with a combo multiplier that pays for shell hits, wrecks, near-misses and sustained drifts — persisted per circuit and celebrated like best lap.

## ADDED Requirements

### Requirement: Score events
Each human racer SHALL accumulate score from racing actions, with base values defined as tunable constants: shell hit on a rival (+150), causing a rival's wreck (+300), a near-miss (+100), sustained-drift ticks (+25 per tick), and a perfect launch (+50, when the reward-loop's launch mechanic succeeds). Only the attacking racer's score changes; victims lose no points. AI racers SHALL NOT produce visible score.

#### Scenario: Shell hit pays out
- **WHEN** a human racer's shell strikes a rival tank (not a wreck)
- **THEN** the shooter's score increases by the hit value and the victim's score is unchanged

#### Scenario: Wreck pays more than a hit
- **WHEN** a human racer's shell reduces a rival to zero health
- **THEN** the shooter's score increases by the wreck value (more than a non-wreck hit)

#### Scenario: AI produce no score HUD
- **WHEN** an AI tank hits another tank or drifts
- **THEN** no score readout changes for any player

### Requirement: Near-miss detection
A near-miss SHALL be detected when a human racer passes very close to a rival tank at high speed without any contact: proximity within a small threshold, both moving above a speed floor, and no collision with that rival within a short confirmation window afterward. Each rival SHALL be able to trigger at most one near-miss per short cooldown, and overlapping near-misses with an actual collision SHALL score only the collision path.

#### Scenario: Fast close pass scores once
- **WHEN** the player skims past a rival at speed without touching, inside the proximity threshold
- **THEN** one near-miss is scored for that rival and further near-misses against the same rival are suppressed until the cooldown elapses

#### Scenario: Slow pass scores nothing
- **WHEN** tanks crawl past each other within the proximity threshold below the speed floor
- **THEN** no near-miss is scored

#### Scenario: Contact is not a near-miss
- **WHEN** the close pass ends in a collision within the confirmation window
- **THEN** only the collision's normal outcome applies and no near-miss is scored

### Requirement: Drift scoring
While a human racer holds sustained lateral slip above a threshold with throttle applied and meaningful speed, score SHALL accumulate in periodic ticks proportional to the drift's intensity. Stopping the drift, braking to a stop, or spinning out pauses scoring; a spin-out SHALL end the current drift chain.

#### Scenario: Sustained drift ticks
- **WHEN** the player holds a controlled slide around a corner above the slip threshold
- **THEN** drift points tick in periodically for as long as the slide is sustained

#### Scenario: Spin-out ends the chain
- **WHEN** the player is hit and spins out mid-drift
- **THEN** drift scoring stops immediately for the duration of the spin

### Requirement: Combo multiplier
Scoring events SHALL grow a combo multiplier (from ×1 up to a ×5 cap) and reset a short combo timer (~3s). With no scoring event before the timer expires the multiplier decays back to ×1. Being wrecked SHALL reset the multiplier. Multiplier growth and decay SHALL use fixed, tunable rules.

#### Scenario: Chained events climb the multiplier
- **WHEN** the player scores several events within the combo window
- **THEN** each event's payout is multiplied by the current multiplier and the multiplier climbs toward its cap

#### Scenario: Idle decay
- **WHEN** no scoring event occurs for the combo window duration
- **THEN** the multiplier falls back to ×1 before the next event

#### Scenario: Wreck resets the chain
- **WHEN** the player is wrecked
- **THEN** the combo multiplier resets to ×1

### Requirement: Score HUD per human player
Each human racer's HUD panel SHALL show a live score readout and a combo indicator (multiplier and its remaining-time visual state), placed without displacing existing widgets. Score changes pop briefly; the combo indicator reflects the multiplier's live state. In 2P, each half shows only its own player's score.

#### Scenario: Score and combo visible during a race
- **WHEN** a race is running
- **THEN** each human player can see their current score and combo multiplier state at all times

#### Scenario: Score pop on payout
- **WHEN** a scoring event lands
- **THEN** the score readout pulses briefly and the new value is shown

### Requirement: Best score persistence and celebration
The best score per circuit SHALL persist locally (independent of tank choice) alongside best lap/total. Beating it SHALL be celebrated on the results screen (distinct "NEW BEST SCORE" callout like the existing best-time one), and the title screen SHALL show the stored best score for the selected circuit.

#### Scenario: First race records a baseline
- **WHEN** a player finishes their first race on a circuit
- **THEN** that score is stored as the circuit's best score

#### Scenario: Beaten record is celebrated
- **WHEN** a race ends with a score above the stored best
- **THEN** the results screen shows the new-best callout and the higher score is stored
