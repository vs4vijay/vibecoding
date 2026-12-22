# Spec Delta — match-setup-screens

## Purpose

Defines the behavior of the pre-battle screens — Title, Mode, Fighter Select, and Stage Select — so players can see who picked what, understand their choices, and back out at every step.

## ADDED Requirements

### Requirement: Title opens directly on the menu

The Title screen SHALL present the main menu (VS Mode, Controls, About) immediately, with one item selected; it MUST NOT gate menu access behind a "press attack" prompt. Title SHALL be the only screen where defend/Esc does not navigate back.

#### Scenario: Title shows ready menu

- **WHEN** the Title screen becomes active
- **THEN** the menu items are shown with one item selected and are immediately operable

### Requirement: Mode cards explain themselves

The Mode screen SHALL present each mode (FFA, Teams) as a card with a one-line description of the mode's rules, and SHALL offer a Back option returning to Title.

#### Scenario: Mode selection shows description

- **WHEN** the cursor is on a mode card
- **THEN** the card's description of what that mode does is visible

#### Scenario: Back from Mode

- **WHEN** the defend control (or Escape, or the Back item) is pressed on the Mode screen
- **THEN** the flow returns to Title

### Requirement: Fighter Select shows per-player identity

The Fighter Select screen SHALL make every human player's state visible on the grid itself:

- Each joined player has a cursor in their player color on the character cell they are currently on.
- A character cell picked by a player carries a visible owner mark (player color + number).
- Joined players that have not confirmed are distinguishable from confirmed players.
- Each character cell shows the character's portrait (rendered from the existing sprite atlas), not only a text id.

#### Scenario: Second player joins and sees their cursor

- **WHEN** P2 presses their join/attack control on the Fighter Select screen
- **THEN** a P2-colored cursor appears on the grid and P2's chip updates, without moving P1's cursor or pick

#### Scenario: Picked character shows owner

- **WHEN** a player has picked a character
- **THEN** that cell displays the owning player's color and player number

#### Scenario: Character shows portrait

- **WHEN** the Fighter Select grid is rendered
- **THEN** each character cell displays that character's portrait from the sprite atlas

### Requirement: Pointer joining respects the clicked context

When a not-yet-joined player clicks a character cell (or join affordance) with the mouse/touch, the game SHALL join the next free human slot as a result of that click — the pointer is no longer hardwired to player 1. When every human slot is already joined, clicks re-pick for the lowest-numbered joined player (see "Joined players can change their pick").

#### Scenario: Mouse click joins next free slot

- **WHEN** P1 and P2 are already joined, and a click lands on a character cell
- **THEN** the newly joining player is P3 (the next free slot), not P1

#### Scenario: Pointer re-picks when everyone joined

- **WHEN** all four human slots are joined and a click lands on a cell
- **THEN** P1's pick moves to that cell

### Requirement: Duplicate picks stay allowed and become visibly attributed

Multiple players MAY pick the same character (the 8-fighter roster shares 6 archetypes, so duplicates are required) — this rule SHALL NOT change. Each character cell picked by one or more joined players SHALL visibly carry every owner's player-color mark so duplicate picks are legible at a glance (today the ownership data exists but is not rendered).

#### Scenario: Duplicate pick shows all owners

- **WHEN** two players have picked the same character
- **THEN** that cell displays both players' color/number marks

#### Scenario: Duplicate pick is accepted

- **WHEN** a player picks a character already owned by another player
- **THEN** the pick applies (no rejection)

### Requirement: Joined players can change their pick

Every joined human player SHALL be able to change their character before the flow advances: that player's direction controls move their own cursor across the grid (with wrap or clamping, never leaving the grid), and their pick follows their cursor. Today a joined keyboard player cannot change characters at all; this MUST be possible without un-joining.

#### Scenario: Keyboard player changes pick

- **WHEN** a joined player presses a direction control
- **THEN** that player's cursor moves on the grid and their pick updates, without affecting other players' cursors or picks

#### Scenario: Pointer re-picks for a joined player

- **WHEN** every human slot is already joined and a click lands on a character cell
- **THEN** the lowest-numbered joined player's cursor and pick move to that cell

### Requirement: Flow gate and join-state visibility

The flow SHALL NOT advance to Stage Select until at least one human has joined, and the screen SHALL continuously show each joined player's pick and team in player-colored chips. When confirm is attempted (or shown) with no humans joined, the screen SHALL communicate that at least one player must join.

#### Scenario: Confirm blocked before anyone joins

- **WHEN** no human has joined and confirm is attempted
- **THEN** the flow stays on Fighter Select and the screen indicates a player must join first

#### Scenario: Chips reflect join state

- **WHEN** players join, change team, or change pick
- **THEN** the per-player chips update to show player number, pick, and team in that player's color

### Requirement: Stage Select previews stages and allows back

The Stage Select screen SHALL present each stage as a card with a visual preview (rendered from existing stage/atlas assets or their palette), and SHALL offer a Back option returning to Fighter Select. The random seed SHALL be shown in a labeled chip (not a bare number) with a short note that rematch uses a new seed.

#### Scenario: Stage cards show preview and back

- **WHEN** the Stage Select screen becomes active
- **THEN** each stage card shows a visual preview, and a Back option returns to Fighter Select

#### Scenario: Seed is explained

- **WHEN** the Stage Select screen is shown
- **THEN** the current match seed is displayed in a labeled chip together with a note that rematches roll a new seed
