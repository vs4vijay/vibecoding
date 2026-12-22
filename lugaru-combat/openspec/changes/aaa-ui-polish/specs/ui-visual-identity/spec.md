# Spec Delta: ui-visual-identity

## Purpose

Extend the shared "hunter" identity from competent flat components to AAA production values — layered materials, cinematic chrome, and choreographed motion — while holding the existing token discipline, reduced-motion contract, and contrast floors.

## ADDED Requirements

### Requirement: Material depth system
Shared components (panels, buttons, chips, key caps) SHALL present layered depth — a gradient surface treatment, a lit edge highlight, corner bracket details on panels, and a soft ambient glow on accent surfaces — with every color, gradient, and shadow drawn from the shared token set. The existing clipped-corner geometry, hover, active, selected, and keyboard-focus states SHALL remain distinct under the material treatment.

#### Scenario: Components share the material treatment
- **WHEN** the menu, pause, results, and death overlays render panels and buttons
- **THEN** all surfaces carry the same layered material treatment from shared tokens, with no per-overlay hardcoded colors or shadows, and selected chips remain visibly distinct from unselected ones

#### Scenario: Hover and focus stay distinguishable
- **WHEN** the user hovers a button and separately tabs keyboard focus onto it
- **THEN** the hover state shows the flourish treatment and the focus state still shows a clearly visible focus ring, and the two states do not look identical

### Requirement: Cinematic chrome layer
The game SHALL render a static film-grain and vignette treatment over the canvas, above the 3D view and below all overlays and the HUD chrome, and the menu and pause scrims SHALL apply a frosted-glass treatment over what is behind them. The chrome SHALL be static (no continuously animating pixels), SHALL NOT intercept pointer input, and SHALL NOT add DOM nodes after startup.

#### Scenario: Chrome present and correctly layered
- **WHEN** the menu, an arena run, and the pause overlay are each displayed
- **THEN** the grain/vignette treatment is visible over the 3D view in all three, overlays and HUD text remain fully readable above it, and clicks pass through the chrome layer to the canvas or controls beneath

#### Scenario: Chrome is static
- **WHEN** the game idles on the menu with reduced motion both requested and not requested
- **THEN** the grain pattern does not animate in either case (static texture), and the DOM node count is unchanged after startup

### Requirement: Staggered entrance choreography
Overlay content SHALL reveal as a choreographed cascade — the heading first, then content groups and actions in sequence — using per-element delays derived from a shared token, in place of the current single-block overlay fade.

#### Scenario: Menu reveals as a cascade
- **WHEN** the menu is shown after a run ends
- **THEN** the title, selection sections, actions, and controls reference become visible in sequence rather than as one simultaneous block

#### Scenario: Reduced-motion cascade
- **WHEN** the overlay cascade plays with reduced motion requested
- **THEN** all elements appear together as a single opacity fade with no per-element movement

### Requirement: Interactive flourish feedback
Buttons and chips SHALL play a short transform/opacity-only flourish (a light sweep across the surface) on pointer hover, in addition to the existing color transitions. The flourish SHALL NOT apply to keyboard focus presentation, SHALL NOT cause layout shifts, and SHALL degrade to a color-only transition under reduced motion.

#### Scenario: Hover flourish
- **WHEN** the pointer moves over a menu chip or button
- **THEN** a one-shot light sweep crosses the surface with no text or layout movement

#### Scenario: Reduced-motion flourish
- **WHEN** hovering with reduced motion requested
- **THEN** the surface responds with its color transition only and no sweep

### Requirement: Display title treatment
The menu title SHALL receive a layered display treatment — gradient text fill, a subtle accent glow, and an animated accent divider — with a tracking-settle reveal, consistent with the death title's established reveal language.

#### Scenario: Title reveal
- **WHEN** the menu is shown
- **THEN** the title fades in while its tracking settles and its accent divider draws in; the treatment is composed from shared tokens

#### Scenario: Reduced-motion title
- **WHEN** the menu is shown with reduced motion requested
- **THEN** the title appears with a plain fade and the divider without motion

### Requirement: Fidelity respects legibility and motion budgets
All new material, chrome, and flourish effects SHALL preserve the audited text-contrast floors on their worst-case backdrops, SHALL confine continuous cost to nothing (no per-frame JS or CSS animation loops beyond the existing HUD sync), and SHALL degrade to opacity-only fades under reduced motion. One-shot letter-spacing reveals are permitted only where the death title already establishes the pattern.

#### Scenario: Contrast floor under chrome
- **WHEN** tertiary-contrast text renders over a panel with the grain and glow treatments active
- **THEN** its measured contrast against the effective backdrop still meets the audited floor recorded in the stylesheet

#### Scenario: No continuous animation loops
- **WHEN** the game sits idle on the menu for ten seconds
- **THEN** no new continuously-running CSS animations or per-frame DOM writes are active beyond the pre-existing danger-pulse patterns (which are absent on the menu)
