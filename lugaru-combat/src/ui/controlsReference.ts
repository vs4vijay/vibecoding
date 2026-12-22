/**
 * Shared controls-reference panel [menu-flow spec: Controls reference] —
 * "the pause overlay SHALL repeat" the menu's binding list, so the list and
 * its markup live in ONE place and both surfaces render identical content
 * (extracted from menu.ts in the pause rebuild [ui-ux-overhaul task 7.1]).
 *
 * Rows mirror src/core/input.ts exactly (WASD AND the arrow keys both move;
 * Shift is ShiftLeft) plus game.ts's global keys (R restart-after-death,
 * Esc pause/menu/skip). F3 is a dev-only debug toggle, not a gameplay
 * binding, and is left out.
 *
 * Pure DOM — no three/Rapier, no sim imports.
 */

import { el } from './dom';

interface ControlRow {
  keys: readonly string[];
  altKeys?: readonly string[];
  desc: string;
}

const CONTROL_ROWS: readonly ControlRow[] = [
  { keys: ['Mouse'], desc: 'Look' },
  { keys: ['W', 'A', 'S', 'D'], altKeys: ['↑', '↓', '←', '→'], desc: 'Move' },
  { keys: ['LMB'], desc: 'Attack' },
  { keys: ['Space'], desc: 'Jump' },
  { keys: ['Shift'], desc: 'Crouch / context (hold)' },
  { keys: ['R'], desc: 'Restart wave (after death)' },
  { keys: ['Esc'], desc: 'Pause / menu / skip tutorial' },
];

/**
 * Build the reference panel. `dataUi` distinguishes the surface ('menu-
 * controls' on the menu, 'pause-controls' on pause); markup, classes, and
 * content are identical for both callers.
 */
export function renderControlsReference(dataUi: string): HTMLDivElement {
  const controls = el('div', 'lg-panel lg-menu-controls');
  controls.dataset.ui = dataUi;
  controls.appendChild(el('div', 'lg-menu-controls-title', 'Controls'));
  for (const row of CONTROL_ROWS) {
    const keys = el('span', 'lg-menu-controls-keys');
    for (const key of row.keys) keys.appendChild(el('span', 'lg-key', key));
    if (row.altKeys) {
      keys.appendChild(el('span', 'lg-menu-controls-or', '/'));
      for (const key of row.altKeys) keys.appendChild(el('span', 'lg-key', key));
    }
    controls.appendChild(
      el('div', 'lg-menu-controls-row', keys, el('span', 'lg-menu-controls-desc', row.desc)),
    );
  }
  return controls;
}
