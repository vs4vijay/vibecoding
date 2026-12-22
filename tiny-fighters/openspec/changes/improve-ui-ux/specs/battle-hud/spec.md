# Spec Delta — battle-hud

## Purpose

Defines in-battle presentation: a HUD that tells players apart at a glance, visible hit feedback, a pause overlay that every input device can leave, and an audio mute control.

## ADDED Requirements

### Requirement: HUD bars identify their player

Each fighter's health/mana bars in the HUD SHALL be labeled so players can identify their own fighter at a glance: a player number and nameplate rendered in that player's assigned player color, matching the colors used on the Fighter Select screen. The HUD MUST stay inside the letterboxed 960×540 view at all window sizes.

#### Scenario: Player can find their bar

- **WHEN** a match with 2+ human players is running
- **THEN** each human-controlled fighter's HUD entry shows their player number in their player color

### Requirement: Hit feedback is rendered

The battle view SHALL render visible feedback when hits land (the sim-tallied hit-flash count), so that successful attacks produce an on-screen reaction — e.g. a brief flash cue on the HUD or on the affected fighter. A landed hit MUST NOT be completely invisible in presentation.

#### Scenario: Landed hit produces visible feedback

- **WHEN** an attack connects and the sim tallies a hit flash
- **THEN** a visible flash cue appears in the battle view for a short time and then clears

### Requirement: Pause is escapable from every device

While the pause overlay is open, the player SHALL be able to resume from any connected input device: keyboard (the same control that opened pause, or Escape), gamepad confirm, or pointer/touch click on the Resume item. Opening pause and then having no pointer MUST NOT leave the player stuck.

#### Scenario: Keyboard resumes pause

- **WHEN** the pause overlay is open and the player presses Escape or their pause control again
- **THEN** the match resumes

#### Scenario: Gamepad resumes pause

- **WHEN** the pause overlay is open and a connected gamepad presses its confirm button
- **THEN** the match resumes

### Requirement: Mute control with persistent state

The game SHALL provide a mute/unmute toggle reachable from the pause overlay and the Title screen. The muted state SHALL persist across sessions in localStorage under exactly the key `tiny.muted`, and the control SHALL reflect the current state (muted vs unmuted icon/label).

#### Scenario: Mute persists across reload

- **WHEN** the player mutes audio, reloads the page, and opens the pause overlay
- **THEN** the mute control shows the muted state and no audio plays

#### Scenario: Unmute restores audio

- **WHEN** the player unmutes from the pause overlay
- **THEN** battle audio is audible again and `tiny.muted` no longer holds a muted value

### Requirement: Persistence keys stay fixed

The UI MUST NOT introduce any new localStorage keys: audio mute state uses exactly `tiny.muted` and input bindings use exactly `tiny.bindings.v1`.

#### Scenario: Storage audit after a session

- **WHEN** a session uses the mute toggle and the remap overlay
- **THEN** the only localStorage keys written are `tiny.muted` and `tiny.bindings.v1`
