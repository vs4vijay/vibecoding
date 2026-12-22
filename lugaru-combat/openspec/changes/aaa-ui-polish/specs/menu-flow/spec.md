# Spec Delta: menu-flow

## Purpose

Present the existing menu and pause flows with cinematic treatment — frosted scrim, chrome, staggered reveal, display title — while explicitly preserving the explicit-start interaction model shipped by the previous overhaul.

## ADDED Requirements

### Requirement: Cinematic menu presentation
The menu SHALL present over a frosted-glass scrim with the cinematic chrome layer visible, its content revealed by the staggered entrance cascade, and its heading carrying the display title treatment. The presentation is additive: the menu's content (mode chips, difficulty chips with bests, START, mute, controls reference) is unchanged.

#### Scenario: Menu presents cinematically
- **WHEN** the menu is shown
- **THEN** the 3D view behind it is dimmed and frosted, grain/vignette chrome is visible, the title leads the cascade, and all existing menu content and selectors are present

### Requirement: Explicit-start flow preserved
The cinematic presentation SHALL NOT alter the menu's interaction model: activating a mode or difficulty chip SHALL only change the selection, the START control SHALL remain the only way to launch, and START SHALL receive keyboard focus on show.

#### Scenario: Presentation does not auto-start
- **WHEN** the user selects Tutorial then Arena while the cinematic menu is showing
- **THEN** no run begins; activating START launches the selected mode on the selected difficulty

#### Scenario: Keyboard launch path intact
- **WHEN** the menu is shown and the user presses Enter without touching the mouse
- **THEN** the focused START control launches the run

### Requirement: Pause overlay treatment
The pause overlay SHALL adopt the frosted scrim and material treatment while preserving its behavior exactly: Esc, window blur, or pointer-lock loss opens it, Resume is focused by default, Esc resumes, and the frozen game frame remains visible behind the frosted scrim.

#### Scenario: Pause shows the frozen frame frosted
- **WHEN** the player pauses mid-fight
- **THEN** the paused frame is visible but frosted behind the scrim, the material-treated overlay shows Resume/Restart/Menu/mute plus the controls reference, and Enter resumes into the exact pre-pause state
