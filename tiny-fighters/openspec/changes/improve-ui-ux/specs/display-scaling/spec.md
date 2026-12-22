# Spec Delta — display-scaling

## Purpose

Defines how the game's fixed 960×540 logical view scales to fill any browser window, so the game is fully visible and crisp on small laptops, large monitors, and everything between — without ever changing simulation coordinates.

## ADDED Requirements

### Requirement: Canvas scales to fit the window

The game view SHALL scale to fit the browser window using a contain-fit: the full 960×540 logical view MUST remain visible, with uniform letterboxing/pillarboxing bars filling the remaining space. The view MUST NOT be cropped, stretched, or overflow the window at any window size.

#### Scenario: Window smaller than the logical view

- **WHEN** the browser window is smaller than 960×540 logical pixels
- **THEN** the entire game view is visible, scaled down proportionally, with no clipped UI

#### Scenario: Window larger than the logical view

- **WHEN** the browser window is larger than 960×540 logical pixels
- **THEN** the game view is scaled up proportionally and centered, with letterbox bars filling the leftover space

#### Scenario: Window resized mid-session

- **WHEN** the window is resized while any scene is active
- **THEN** the view re-fits to the new size without a page reload and without changing what is on screen

### Requirement: Scaling does not change simulation coordinates

All render scaling MUST be presentation-only: the logical 960×540 view and the camera's arena mapping SHALL stay authoritative for layout, and scaling MUST NOT alter fighter positions, HUD layout coordinates, or hit feedback positions.

#### Scenario: Scaling is layout-neutral

- **WHEN** the same replay/match is viewed at two different window sizes
- **THEN** fighters, projectiles, and HUD elements occupy the same logical positions in both views

### Requirement: Crisp rendering on high-DPI displays

On displays with a device pixel ratio above 1, the canvas backing store SHALL be sized so the scaled view renders crisply (no visible blur from CSS-only upscaling of a 1× backing store), while continuing to use the logical coordinate system for all drawing.

#### Scenario: High-DPI display renders sharply

- **WHEN** the game runs on a device with devicePixelRatio > 1
- **THEN** canvas-rendered art and HUD text are drawn at the display's effective resolution, not pixel-doubled from a 960×540 backing store

#### Scenario: Standard-DPI display is unaffected

- **WHEN** the game runs with devicePixelRatio = 1
- **THEN** rendering behaves exactly as before this change
