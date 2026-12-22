// @vitest-environment jsdom
import { test, expect, devices } from '@playwright/test';

/**
 * Accessibility + motion E2E [ui-ux-overhaul task 11.1].
 *
 * 1. Keyboard-only flow under `prefers-reduced-motion: reduce` — no mouse
 *    events at all; Tab/Enter/Escape drive menu → arena → pause → resume,
 *    and the reduced-motion contract is asserted on computed styles
 *    [ui-visual-identity: Motion respects reduced-motion + Keyboard focus is
 *    visible; menu-flow: Pause behavior].
 *
 * 2. Coarse-pointer guard unchanged [ui-visual-identity: Coarse-pointer
 *    guard unchanged] — a touch/mobile context matches (pointer: coarse),
 *    the warning shows, and the game never boots (no menu DOM is built).
 */

test.describe('Lugaru a11y E2E', () => {
  test('keyboard-only flow under reduced motion: menu → arena → pause → resume', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');

    await expect(page.locator('#game')).toBeVisible();
    const menu = page.locator('[data-ui="menu"]');
    await expect(menu).toBeVisible();

    // Reduced motion actually applied [ui-visual-identity]: the overlay
    // entrance keyframe degrades from lg-overlay-in (translateY+fade) to the
    // opacity-only lg-fade keyframe under the media query.
    const animName = await menu.evaluate((el) => getComputedStyle(el).animationName);
    expect(animName).toBe('lg-fade');

    // START is auto-focused on show [menu-flow: explicit start flow] — Enter
    // must launch without any pointer interaction.
    const startBtn = page.locator('[data-ui="menu-start"]');
    await expect(startBtn).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(menu).toBeHidden({ timeout: 5000 });

    // Arena running: HUD up, wave 1 of 3 [combat-hud: wave progress].
    const hud = page.locator('[data-ui="hud"]');
    await expect(hud).toBeVisible();
    await expect(page.locator('[data-ui="hud-wave"] .lg-hud-wave-main')).toHaveText('Wave 1 of 3');

    // Esc pauses [menu-flow: pause behavior]; HUD dims but stays visible
    // [combat-hud: HUD visibility by mode].
    await page.keyboard.press('Escape');
    const pause = page.locator('[data-ui="pause"]');
    await expect(pause).toBeVisible();
    await expect(hud).toBeVisible();
    await expect(hud).toHaveClass(/lg-hud--dim/);

    // Resume focused by default → Enter resumes [menu-flow: Enter resumes].
    const resumeBtn = page.locator('[data-ui="pause-resume"]');
    await expect(resumeBtn).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(pause).toBeHidden();
    await expect(hud).not.toHaveClass(/lg-hud--dim/);

    // Tab-only traversal reaches every pause control in DOM order, and the
    // focused control shows the visible focus ring [ui-visual-identity:
    // Keyboard focus is visible].
    await page.keyboard.press('Escape');
    await expect(pause).toBeVisible();
    await expect(resumeBtn).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('[data-ui="pause-restart"]')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('[data-ui="pause-menu"]')).toBeFocused();
    await page.keyboard.press('Tab');
    const muteBtn = page.locator('[data-ui="pause-mute"]');
    await expect(muteBtn).toBeFocused();
    // The clipped chip surface — and its :focus-visible inset ring — lives
    // on ::before [aaa-ui-polish: surface on ::before, glow on the element],
    // so the ring is asserted there.
    const ring = await muteBtn.evaluate((el) => getComputedStyle(el, '::before').boxShadow);
    expect(ring).toContain('inset'); // :focus-visible inset ring is painted

    // Esc resumes from pause too [menu-flow: Pause behavior].
    await page.keyboard.press('Escape');
    await expect(pause).toBeHidden();
    await expect(hud).not.toHaveClass(/lg-hud--dim/);
  });

  test('coarse pointer: warning gates startup, game never boots', async ({ browser }) => {
    const context = await browser.newContext({ ...devices['Pixel 5'] });
    const page = await context.newPage();
    await page.goto('/');

    // The emulation actually matches the guard's media query…
    const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
    expect(coarse).toBe(true);

    // …the warning is shown…
    await expect(page.locator('#coarse-warning')).toBeVisible();
    await expect(page.locator('#coarse-warning')).toHaveText(
      'This game needs a keyboard and mouse.',
    );

    // …and boot() returned before building the Game: no menu overlay exists.
    await expect(page.locator('[data-ui="menu"]')).toHaveCount(0);
    await context.close();
  });
});
