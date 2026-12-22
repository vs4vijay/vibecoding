# Spec Delta

## Purpose

Make the title screen an arcade attract mode and the player's goal board: a live flyover of the selected circuit behind the card, a drawn track map, per-track records/medals at a glance, a play-streak pill, and one-time onboarding hints — so the game sells itself before the first countdown.

## ADDED Requirements

### Requirement: Attract-mode flyover camera
While the title screen is showing, the world camera SHALL slowly fly along the selected circuit's spline (road and dressing visible, tanks posed on the start grid), looping continuously. Selecting a different track SHALL retarget the flyover to that circuit. On race start the camera SHALL transition into the existing countdown/race view without a visible glitch frame.

#### Scenario: Title shows a living world
- **WHEN** the title screen is displayed
- **THEN** the camera moves smoothly along the selected circuit instead of a static or blank backdrop

#### Scenario: Track switch retargets flyover
- **WHEN** the player cycles to another circuit on the title screen
- **THEN** the flyover camera moves to the newly selected circuit's path

#### Scenario: Seamless handoff into the race
- **WHEN** the player presses start and the countdown begins
- **THEN** the camera reaches the race chase view cleanly (no flash of the world from another location)

### Requirement: Track map preview on the title card
The title card SHALL show a small drawn map of the selected circuit's outline (same schematic the in-race minimap uses), redrawing when the selection changes, with the start/finish marked.

#### Scenario: Map follows track selection
- **WHEN** the player cycles the track selector
- **THEN** the map preview redraws to show the newly selected circuit's shape with its start line

### Requirement: Per-track goals at a glance
For the selected circuit the title card SHALL display: best lap, best total time, best score, and the earned medal (bronze/silver/gold) if any — or a clear empty marker when no record exists. In championship mode the card SHALL still show the series' first circuit's context as it does today (fixed order, picker inert).

#### Scenario: Fresh player sees empty goals
- **WHEN** a player with no stored records views a circuit on the title screen
- **THEN** the best lap/total/score readouts show an empty marker and no medal is displayed

#### Scenario: Returning player sees their bar to beat
- **WHEN** a player with stored records views that circuit
- **THEN** the card shows their best lap, best total, best score and earned medal for it

### Requirement: Play streak pill
The title screen SHALL show a small pill counting consecutive calendar days with at least one race finished (local-timezone calendar days, stored locally). Missing a full calendar day resets the streak to 1; finishing the day's first race extends or starts it. The streak never gates or alters gameplay.

#### Scenario: Consecutive days extend the streak
- **WHEN** the player finished a race yesterday and finishes one today
- **THEN** the pill shows a streak of two or more (previous count + 1)

#### Scenario: Missed day resets the streak
- **WHEN** the player's last finished race was two or more calendar days ago and they finish one today
- **THEN** the pill restarts at 1

#### Scenario: Streak is display-only
- **WHEN** any streak value is shown or updated
- **THEN** race rules, physics and AI behavior are unaffected

### Requirement: One-time onboarding hints
New players SHALL receive short contextual hints, each shown at most once ever (flagged in local storage): the perfect-start tip at their first countdown, a power-up crate tip the first time they pass near a crate, and a shield tip the first time their health drops low with a shield power-up available. Hints appear as the existing toast treatment, never block input, and never repeat once seen.

#### Scenario: First countdown teaches perfect start
- **WHEN** a player who has never seen the perfect-start tip reaches a race countdown
- **THEN** a one-line hint about holding accelerate for the launch appears once

#### Scenario: Hints never repeat
- **WHEN** the player has already seen a given hint in any earlier session
- **THEN** that hint is not shown again

#### Scenario: Hints do not obstruct play
- **WHEN** any onboarding hint is visible
- **THEN** controls remain fully responsive and the hint auto-fades like an ordinary toast
