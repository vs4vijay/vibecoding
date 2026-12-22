# Spec Delta: ui-visual-identity

## Purpose

Establish a single, shared visual identity — palette, typography, components, motion — that every overlay (menu, HUD, tutorial, results, death, pause) consumes, so the game reads as one deliberate, mature product instead of default browser styling.

## ADDED Requirements

### Requirement: Shared design tokens
All overlay UI SHALL draw colors, typography sizes, spacing, and surface treatments from one shared token set. Individual overlays MUST NOT define their own palette or font-family values.

#### Scenario: Overlays share one theme
- **WHEN** the menu, HUD, tutorial hint, results, death, and pause overlays are rendered
- **THEN** their text, accents, panels, and buttons all use the shared theme's palette and display font, with no per-overlay hardcoded colors or fonts

### Requirement: Bundled display typography
The UI SHALL use a bundled display typeface for titles, buttons, and numeric readouts (loaded from a local asset, no network fetch at runtime), keeping body/hint text legible at gameplay distances.

#### Scenario: Offline and subpath deployment
- **WHEN** the built game is served from any subpath with no network access beyond the host
- **THEN** the display font renders from the bundled asset and no console font-fetch errors appear

### Requirement: Consistent interactive components
All buttons, selection chips, and panels SHALL share one component style with distinct rest, hover, active/selected, and visible keyboard-focus states across every overlay.

#### Scenario: Keyboard focus is visible
- **WHEN** the user Tabs through menu buttons
- **THEN** the focused button shows a clearly visible focus state (outline/highlight), and Enter/Space activates it

#### Scenario: Selected difficulty is distinct
- **WHEN** a difficulty chip is selected on the menu
- **THEN** it renders in the selected state and differs visibly from unselected chips

### Requirement: Motion respects reduced-motion preference
Overlay transitions and animations (banners, count-ups, celebrations) SHALL be suppressed or reduced to simple fades when the user's system requests reduced motion.

#### Scenario: Reduced motion requested
- **WHEN** the OS/browser reports a reduced-motion preference and a wave banner or results celebration plays
- **THEN** the element appears without large transforms, shakes, or count-up animation

### Requirement: Coarse-pointer guard unchanged
The existing keyboard-and-mouse requirement (coarse-pointer warning) SHALL continue to gate game startup; the UI overhaul MUST NOT introduce touch targets or alter that guard's behavior.

#### Scenario: Touch-only device
- **WHEN** the game loads on a coarse-pointer device
- **THEN** the same keyboard/mouse warning appears and the game does not start
