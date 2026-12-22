# Spec Delta: combat-hud

## Purpose

Give the player continuous, glanceable feedback while fighting — health, wave progress, score, combo state, weapon, and time — plus world-anchored score popups, so the combat systems that already exist become visible and the run feels alive.

## ADDED Requirements

### Requirement: Persistent health display
During arena and tutorial play the HUD SHALL show the player's health as a bar that updates within one rendered frame of damage or healing, and SHALL enter a danger presentation (distinct color + pulse) while health is at or below the low-health threshold from tunables.

#### Scenario: Damage moves the bar
- **WHEN** the player takes a hit that leaves them at 40% health
- **THEN** the bar shows 40% and is not in the danger state

#### Scenario: Low-health danger state
- **WHEN** the player's health fraction falls to or below the tunable low-health threshold
- **THEN** the bar switches to the danger presentation and pulses until health rises above the threshold or the run ends

### Requirement: Wave progress display
The HUD SHALL show the current wave as "Wave N of M" (M = total wave count) and the number of enemies still standing, updating as enemies are knocked out, and SHALL be hidden outside arena/tutorial modes.

#### Scenario: Enemy count tracks KOs
- **WHEN** wave 2 of 3 starts with 2 enemies and one is knocked out
- **THEN** the HUD reads "Wave 2 of 3" with 1 enemy remaining

### Requirement: Live score and combo counter
The HUD SHALL show the current run score, and while the combo chain is active (inside the combo window) SHALL show the chain hit count with a bar that drains over the remaining chain window; the combo presentation SHALL escalate at higher chain tiers, and the counter SHALL leave with an explicit "lost" presentation when the window expires without a hit.

#### Scenario: Combo appears, escalates, and is lost
- **WHEN** the player lands hits spaced within the combo window, reaching a ×4 chain, then lets the window expire
- **THEN** the combo counter appears on the first chained hit, escalates its presentation by ×4, and plays the lost presentation when the window expires; the HUD score reflects the accumulated combo points throughout

### Requirement: World-anchored score popups
On kills and named bonus awards the game SHALL spawn floating text at the victim's world position (e.g. "REVERSAL +150", "×4 COMBO +266") that rises and fades over a tunable lifetime; concurrent popups are capped at a tunable maximum with the oldest culled first, and popups are pooled so spawning does not allocate unbounded DOM.

#### Scenario: Bonus award produces a popup
- **WHEN** the player lands a reversal against a wolf
- **THEN** a popup labeled with the bonus name and its points appears anchored to the wolf's position and fades out within the tunable lifetime

#### Scenario: Popup cap
- **WHEN** more popups than the tunable cap are requested within their lifetimes
- **THEN** only the newest popups up to the cap remain visible

### Requirement: Weapon indicator
While the player is armed the HUD SHALL show the weapon's identity and remaining durability; unarmed, the indicator SHALL be hidden.

#### Scenario: Knife durability shown
- **WHEN** the player picks up a knife with durability 4
- **THEN** the HUD shows the knife with 4 remaining, and hides entirely once the knife breaks or is thrown

### Requirement: Run timer
The HUD SHALL show elapsed run time as mm:ss, accumulating only while the run is unpaused and the player is alive, and SHALL freeze during pause, death, and results.

#### Scenario: Timer freezes on pause
- **WHEN** the player pauses mid-run and resumes 30 real seconds later
- **THEN** the timer continues from the pre-pause value without counting the paused interval

### Requirement: HUD visibility by mode
The HUD SHALL be visible during arena and tutorial play, dimmed but readable under the pause overlay, and fully hidden in menu and results modes.

#### Scenario: Mode switches visibility
- **WHEN** the player returns to the menu from a run
- **THEN** the HUD is no longer visible
