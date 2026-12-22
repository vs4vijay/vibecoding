# Spec Delta: menu-flow

## Purpose

Make the main menu a deliberate, confidence-building launch point — explicit selection then start, visible bests, controls at hand — and define pause as a calm, keyboard-friendly interruption. Replaces the current auto-start-on-click menu behavior.

## ADDED Requirements

### Requirement: Explicit start flow
Clicking a mode or difficulty control on the menu SHALL only change the selection; launching the selected mode SHALL require activating a dedicated START control. This replaces the previous behavior where clicking a mode immediately started the game.

#### Scenario: Selection then start
- **WHEN** the user selects Arena, selects Hard, then clicks START
- **THEN** an arena run begins on Hard difficulty

#### Scenario: Changing selection does not start
- **WHEN** the user clicks Tutorial then Arena without touching START
- **THEN** the menu remains open with the selection updated and no run has begun

### Requirement: Selection persistence
The menu SHALL preselect the mode and difficulty from the player's most recent session, persisted with guarded storage that degrades silently when unavailable.

#### Scenario: Returns to menu
- **WHEN** the player returns to the menu after a Hard arena run
- **THEN** Arena and Hard are already selected

### Requirement: Best scores on menu
The menu SHALL display the stored best score per difficulty alongside its chip (placeholder when none is stored).

#### Scenario: Bests shown per difficulty
- **WHEN** the menu is shown and bests of 1200 (normal) and 3400 (hard) are stored
- **THEN** the Normal row shows 1200, the Hard row shows 3400, and Easy shows a not-set placeholder

### Requirement: Controls reference
The menu SHALL show the control bindings (mouse-look, WASD move, LMB attack, Space jump, Shift crouch/context, R restart, Esc pause/menu) in a compact reference panel, and the pause overlay SHALL repeat it.

#### Scenario: Controls visible before first run
- **WHEN** a first-time player views the menu
- **THEN** every gameplay binding is listed with its key without opening any secondary screen

### Requirement: Pause behavior
Esc, window blur, or pointer-lock loss during play SHALL open the pause overlay with Resume, Restart, and Menu controls; Resume SHALL be focused by default, Esc SHALL resume, and resuming SHALL return to the exact pre-pause mode (arena or tutorial) with pointer lock re-acquired on the next click.

#### Scenario: Blur mid-fight pauses
- **WHEN** the window loses focus during an arena run
- **THEN** the pause overlay appears and the run timer is frozen

#### Scenario: Enter resumes
- **WHEN** the pause overlay is open and the user presses Enter
- **THEN** the game resumes the suspended mode
