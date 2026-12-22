# Spec Delta — results-presentation

## Purpose

Defines the post-match Results screen: a readable, styled standings presentation with discoverable actions, so players immediately understand who won and what input leads where.

## ADDED Requirements

### Requirement: Results screen is styled and readable

The Results screen SHALL render its banner and per-fighter standings with the intended styles (defined stylesheet classes present and applied): the winner/match outcome is visually distinct, and each standings row shows player number, character, team (when applicable), and K/D, using each player's assigned player color for identification.

#### Scenario: Standings render styled

- **WHEN** a match ends and the Results screen is shown
- **THEN** the outcome banner and all K/D rows render with the defined results styles and player colors, not unstyled default text

### Requirement: Results actions are discoverable

The Results screen SHALL offer and visibly label the same action set on every session: rematch (attack), change setup (jump — returns to Fighter Select), and back to Title (defend). Each action's controlling input SHALL be shown as an on-screen hint.

#### Scenario: Action hints are visible

- **WHEN** the Results screen is shown
- **THEN** on-screen hints list rematch / change setup / menu together with the inputs that trigger them

#### Scenario: Actions navigate as labeled

- **WHEN** the player presses attack on the Results screen
- **THEN** a rematch starts with a new seed; pressing jump returns to Fighter Select; pressing defend returns to Title

### Requirement: Pointer and gamepad can trigger results actions

The Results screen action hints SHALL also be operable by clicking the labeled actions with pointer/touch, and by gamepad confirm (rematch) / defend (menu), consistent with the shared menu-navigation model.

#### Scenario: Click rematch

- **WHEN** the player clicks the "Rematch" action on the Results screen
- **THEN** a rematch starts with a new seed
