# Spec Delta — custom-bindings

## Purpose

Defines how player key remaps behave as a whole: persisted bindings load at boot and actually drive gameplay, the remap overlay edits the live bindings, and the Controls screen shows the bindings that are really in effect.

## ADDED Requirements

### Requirement: Persisted bindings apply to gameplay

At boot, the game SHALL load persisted key remaps from localStorage key `tiny.bindings.v1` and apply them to all subsequent gameplay input — including battles started after a reload. A saved remap MUST NOT be display-only: if a binding is persisted, that key drives that player's action in the next session's battle.

#### Scenario: Remap survives reload into battle

- **WHEN** the player remaps P1 attack to a new key, reloads the page, and starts a battle
- **THEN** P1's attack fires on the new key (and no longer on the old key)

### Requirement: Remap overlay edits live bindings

The in-game remap overlay SHALL edit the same binding state that gameplay reads, so a remap made mid-session affects the current and subsequent battles without a reload. Unbinding/rebinding behavior (old key released when claimed by a new action) SHALL be preserved.

#### Scenario: Remap applies immediately

- **WHEN** the player remaps P1 defend during a battle via the pause overlay
- **THEN** P1's defend fires on the new key for the remainder of that battle and afterward

### Requirement: Controls screen shows effective bindings

The Controls screen SHALL display each player's effective bindings — defaults merged with any persisted remaps — and SHALL visibly mark remapped entries as customized. It MUST NOT show only factory defaults when remaps are in effect.

#### Scenario: Controls screen reflects a remap

- **WHEN** P1's attack is remapped to a custom key and the Controls screen is opened
- **THEN** P1's attack row shows the custom key with a visible "customized" indication

### Requirement: Duplicate detection is preserved

The existing cross-player duplicate-binding guard SHALL remain: binding a key that another player/action already uses SHALL move or reject the claim as it does today, and the UI SHALL surface the outcome to the player.

#### Scenario: Duplicate bind is guarded

- **WHEN** a player attempts to bind a key already bound to another player's action
- **THEN** the previous claim is resolved per the existing rule (old binding released) and the remap list reflects the final state
