# Spec Delta: endgame-screens

## Purpose

Give run endings AAA cinematic weight — an impact grade reveal, glow-accented celebrations, and material-treated panels — while preserving every existing result element, focus default, and retry binding.

## ADDED Requirements

### Requirement: Grade stamp-in reveal
On the results screen the letter grade SHALL reveal with an impact treatment — a one-shot scale-and-settle stamp accompanied by a brief accent flash — after which the grade holds its existing per-band color. Under reduced motion the grade SHALL appear with a plain fade.

#### Scenario: Grade stamps in
- **WHEN** the results screen is shown with an S grade
- **THEN** the grade letter stamps in once with the accent flash and then holds the S-band color steady

#### Scenario: Reduced-motion grade
- **WHEN** the results screen is shown with reduced motion requested
- **THEN** the grade appears with a plain fade and no scale movement

### Requirement: Glow-accented celebrations
The NEW BEST celebration and the death title SHALL carry a subtle accent glow treatment in their existing colors, and the death title SHALL keep its tracking-settle reveal. The treatments are additive; celebration content, delta lines, and death context (wave, attempt count) are unchanged.

#### Scenario: NEW BEST glows
- **WHEN** a run beats the stored best
- **THEN** the NEW BEST celebration renders with its accent glow and unchanged text and behavior

#### Scenario: Death title keeps its language
- **WHEN** the player dies
- **THEN** the death title reveals with its tracking settle under an added glow accent, with wave/attempt context and focused Retry unchanged

### Requirement: Endgame material and cascade treatment
The results, death, and pause endgame panels SHALL adopt the shared material depth system and the staggered entrance cascade; all previously specified elements (grade, tally, breakdown, time, actions, focus defaults, key bindings) remain present and functional.

#### Scenario: Results panel presents with material and cascade
- **WHEN** a run ends in victory
- **THEN** the results panel carries the material treatment, its content reveals as a cascade, and grade/tally/breakdown/actions all appear with the Retry control still focused by default

#### Scenario: Existing endgame behavior survives the pass
- **WHEN** the player uses the tally skip (any input), Enter-retry on results, or R-retry on death
- **THEN** each behaves exactly as before the fidelity pass
