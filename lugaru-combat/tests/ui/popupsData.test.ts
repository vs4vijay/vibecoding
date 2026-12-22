/**
 * Pure popup-text formatting [ui-ux-overhaul 5.1; combat-hud spec]. The
 * spec's examples are the contract: "REVERSAL +30" for named bonuses and
 * "×4 COMBO +266" for combo records (uppercase comes from the CSS
 * text-transform, not from this formatter).
 */
import { describe, expect, it } from 'vitest';

import { formatPopupText } from '../../src/ui/popups';

describe('formatPopupText', () => {
  it('formats named bonuses as "LABEL +points"', () => {
    expect(formatPopupText('Reversal', 30, 'named', 0)).toBe('Reversal +30');
    expect(formatPopupText('Leg Cannon', 100, 'named', 0)).toBe('Leg Cannon +100');
  });

  it('formats combo records as "×N Combo +points" from the chain length', () => {
    expect(formatPopupText('Combo', 266, 'combo', 4)).toBe('×4 Combo +266');
    expect(formatPopupText('Combo', 66, 'combo', 1)).toBe('×1 Combo +66');
  });

  it('ignores the chain length for named records', () => {
    expect(formatPopupText('Stealth Kill', 100, 'named', 7)).toBe('Stealth Kill +100');
  });
});
