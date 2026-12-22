# Spec Delta: tutorial-guidance

## Purpose

Turn the six-step gated tutorial from a single hint line into guided, rewarding onboarding: visible progress, immediate success confirmation, an always-visible skip, and a momentum-preserving handoff into the arena.

## ADDED Requirements

### Requirement: Step progress display
During the tutorial the HUD SHALL show the current step as "Step N of 6" together with the step's objective text, and a compact checklist indicating completed steps.

#### Scenario: Progress advances visibly
- **WHEN** the player completes the movement step
- **THEN** the display moves from "Step 1 of 6" to "Step 2 of 6", the movement step is marked complete in the checklist, and the new objective text is shown

### Requirement: Step success confirmation
Each completed step SHALL produce immediate positive feedback — a completion checkmark presentation plus a confirmation sting — before the next step's objective is introduced.

#### Scenario: Punch step completes
- **WHEN** the third required punch lands
- **THEN** a success confirmation plays (visual checkmark and audio sting) and only then does the step-3 objective appear

### Requirement: Always-visible skip
The tutorial SHALL present a visible Skip control at all times (in addition to the existing Esc binding) that ends the tutorial immediately and starts the arena flow.

#### Scenario: Skip mid-tutorial
- **WHEN** the player activates Skip during the reversal step
- **THEN** the tutorial ends and the arena flow begins, without waiting for step completion

### Requirement: Completion handoff
On completing (or skipping) the tutorial the game SHALL start the arena run and SHALL show a "Tutorial complete" banner over the arena's first wave, preserving momentum without returning to the menu.

#### Scenario: Tutorial completes into arena
- **WHEN** the stealth step completes
- **THEN** the arena's wave 1 begins and a "Tutorial complete" banner is displayed over it
