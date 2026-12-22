# Spec Delta — menu-navigation

## Purpose

Defines the single cursor/focus model shared by every menu screen, so menus are fully operable with keyboard, mouse, gamepad, or touch — with consistent confirm/back conventions and a always-visible selection state.

## ADDED Requirements

### Requirement: Every menu item is reachable by keyboard

On every menu screen, the player-1 keyboard controls (and the arrow keys as a universal fallback) SHALL move the selection cursor between selectable items, and attack SHALL activate the selected item. Navigation MUST NOT dead-end: from any item, the cursor can reach every other selectable item on that screen.

#### Scenario: Keyboard navigation moves cursor

- **WHEN** the cursor is on a menu item and the down (or player-1 move-right, for horizontal layouts) control is pressed
- **THEN** the cursor moves to the next item in the layout order

#### Scenario: Back control leaves a menu

- **WHEN** the defend control (or Escape) is pressed on a menu screen other than Title
- **THEN** the screen returns to the previous screen in the flow

### Requirement: Mouse pointer controls the cursor

On every menu screen, hovering a selectable item with the pointer SHALL move the selection cursor to it, and clicking it SHALL activate it. The hovered item and the keyboard cursor MUST always be the same item — there is never a visible hover highlight separate from the selection.

#### Scenario: Hover syncs the cursor

- **WHEN** the pointer moves over a selectable menu item
- **THEN** that item becomes the selected item (same visual state as keyboard selection)

#### Scenario: Click activates

- **WHEN** a selectable menu item is clicked
- **THEN** it activates exactly as if attack were pressed while it was selected

### Requirement: Gamepads navigate menus

When at least one gamepad is connected, its d-pad/left stick SHALL move the menu cursor and its face buttons SHALL follow the same confirm/back mapping used in battle (attack confirms, defend goes back). Gamepad navigation works on every menu screen — not only fighter select.

#### Scenario: Gamepad navigates title menu

- **WHEN** a gamepad is connected and its d-pad down is pressed on the Title menu
- **THEN** the cursor moves to the next item

#### Scenario: Gamepad confirms

- **WHEN** the gamepad attack button is pressed on a menu screen
- **THEN** the selected item activates

### Requirement: Touch taps activate menu items

On touch devices, tapping a selectable menu item SHALL activate it, with the same effect as a pointer click. Tap targets MUST be at least large enough for an adult finger (no sub-24-logical-px tap targets introduced by new UI).

#### Scenario: Tap activates menu item

- **WHEN** a menu item is tapped on a touch screen
- **THEN** it activates with the same effect as a click

### Requirement: Selection is always visible

Exactly one selectable item per screen SHALL carry the selected state at all times, and the selected state SHALL be clearly distinguishable from unselected items (stronger than color alone: e.g. border, arrow, and/or background change). Screens MUST NOT render selectable items with no visible selection.

#### Scenario: Fresh screen shows selection

- **WHEN** any menu screen becomes active
- **THEN** exactly one selectable item displays the selected state immediately, without requiring an input first
