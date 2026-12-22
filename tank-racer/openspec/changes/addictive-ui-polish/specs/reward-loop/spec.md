# Spec Delta

## Purpose

Close the "one more run" loop: a perfect-start launch mini-game every countdown, results that show how close the next position was, and a bronze/silver/gold medal ladder per circuit that gives non-winners a goal.

## ADDED Requirements

### Requirement: Perfect-start launch boost
At the end of the countdown, a human racer who is holding accelerate during a short timing window around "GO!" SHALL receive a brief launch boost (modest speed multiplier for ~1.5s) with a "PERFECT START!" banner, an audio sting, and a small score bonus. Holding too early (before the window opens) or too late SHALL grant nothing — no stall or penalty. AI racers SHALL NOT use or need the mechanic; their start behavior is unchanged.

#### Scenario: Timed launch is rewarded
- **WHEN** the player is holding accelerate within the timing window as "GO!" lands
- **THEN** the tank launches with the brief boost, the banner and sting play, and launch points are awarded

#### Scenario: Too early earns nothing
- **WHEN** the player has held accelerate since well before the timing window opened
- **THEN** the tank launches normally with no boost, banner or points

#### Scenario: Too late earns nothing
- **WHEN** the player starts accelerating after the timing window closed
- **THEN** the tank launches normally with no boost, banner or points

#### Scenario: AI starts unchanged
- **WHEN** the countdown ends
- **THEN** AI tanks launch exactly as they did before this change

### Requirement: Gap-to-ahead on results
The results screen SHALL show, for each finisher after 1st, the time gap to the finisher immediately ahead ("+0.84s" style); the winner shows their total time; non-finishers keep the existing em-dash treatment. Gap computation SHALL use each finisher's recorded total time.

#### Scenario: Runner-up sees the margin
- **WHEN** the player finishes 2nd behind a finished rival
- **THEN** the player's row shows the exact time gap to the 1st-place finisher

#### Scenario: Mid-pack rows chain correctly
- **WHEN** four tanks finish in order
- **THEN** each row after the winner shows its gap to the row directly above it

#### Scenario: Non-finishers unaffected
- **WHEN** a racer did not finish (wrecked until timeout, or still racing)
- **THEN** their row shows the existing em-dash and no gap

### Requirement: Per-track medal ladder
Each circuit's track data SHALL define bronze, silver and gold target total times (gold demanding a near-clean fast run; bronze reachable by a mid-pack finish). When a human racer finishes a single race at or under a target, the results screen SHALL award that medal — the highest tier reached — alongside the existing best-time callouts. Championship races record times but medal award remains a single-race celebration.

#### Scenario: Gold for a fast clean run
- **WHEN** a human racer's total time is at or under the gold target
- **THEN** the results screen shows a gold medal

#### Scenario: Between tiers
- **WHEN** a total time is above the gold target but at or under the silver target
- **THEN** the results screen shows a silver medal

#### Scenario: Slower than bronze shows none
- **WHEN** a total time exceeds the bronze target
- **THEN** no medal is shown for that race

### Requirement: Medals visible on the title card
The title screen SHALL display, for the selected circuit, the best medal earned so far (gold > silver > bronze), persisted locally. Players who have not earned a medal see no medal marker.

#### Scenario: Best medal persists across sessions
- **WHEN** a player earns a silver medal, then views the title screen in a later session
- **THEN** the card shows the silver medal for that circuit

#### Scenario: Higher medal replaces lower
- **WHEN** a player who owns bronze later earns gold on the same circuit
- **THEN** the title card thereafter shows gold
