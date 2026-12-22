# Spec Delta: audio-feedback

## Purpose

A small procedural sound layer — synthesized in the browser, no audio assets — that gives UI interactions, hits, combos, and mode transitions tactile feedback, with a persisted mute toggle.

## ADDED Requirements

### Requirement: UI interaction sounds
Activating (and hovering) menu, pause, and results buttons SHALL produce short synthesized UI sounds at modest, tunable gain.

#### Scenario: Button click clicks
- **WHEN** the user clicks START on the menu
- **THEN** a short click sound plays

### Requirement: Combat feedback sounds
Landed hits SHALL produce a hit-confirm tick whose pitch rises with the combo chain tier, knockouts SHALL produce a distinct heavier sting, damage to the player SHALL produce a low thud, and the low-health state SHALL pulse a heartbeat loop until health recovers or the run ends.

#### Scenario: Combo pitch escalates
- **WHEN** chained hits advance the combo from ×2 to ×4
- **THEN** each subsequent hit-confirm tick plays at a higher pitch than the previous tier's

#### Scenario: Low-health heartbeat
- **WHEN** the player enters the low-health state
- **THEN** a heartbeat pulse loops until health rises above the low-health threshold

### Requirement: Transition sounds
Wave-start and wave-clear banners, the tutorial step-success confirmation, and the results NEW BEST celebration SHALL each have a distinct sound.

#### Scenario: Wave banner sound
- **WHEN** a wave-clear banner appears
- **THEN** its distinct whoosh/sting plays

### Requirement: Mute toggle with persistence
A mute control SHALL be available on the menu and pause overlays; the muted state SHALL persist across sessions via guarded storage, and while muted no sound SHALL be produced.

#### Scenario: Mute persists across reload
- **WHEN** the player mutes audio and reloads the page
- **THEN** the game starts muted and produces no sounds

### Requirement: Autoplay-policy safety
The audio layer SHALL only begin producing sound after the user's first interaction (pointer or key), MUST NOT throw or log errors before that, and any audio-system failure SHALL be contained so gameplay continues unaffected.

#### Scenario: Boot without gesture
- **WHEN** the game boots and runs to the menu with no user interaction yet
- **THEN** no audio errors occur and gameplay is unaffected

### Requirement: Sim determinism untouched
The audio layer MUST NOT consume the simulation's seeded RNG or clock and MUST NOT alter simulation behavior; the determinism suite SHALL continue to pass with audio enabled.

#### Scenario: Determinism with audio on
- **WHEN** the same seeded run is replayed with audio enabled versus disabled
- **THEN** the simulation states are identical
