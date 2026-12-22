// @vitest-environment jsdom
import { test, expect, type Page } from '@playwright/test';

/**
 * Dev-only tooling handle injected by main.ts (window.__lugaru, DEV builds
 * only) — read-only sim handles used here to place an enemy point-blank so
 * a scripted punch can land deterministically.
 */
interface LugaruHandles {
  playerSim: { state: { heading: number; pos: { x: number; y: number; z: number } } };
  enemies: readonly {
    sim: { state: { pos: { x: number; y: number; z: number }; phase: { t: string } } };
  }[];
}

/** Teleport the first living enemy right in front of the player (+Z). */
async function placeFirstEnemyInFront(page: Page): Promise<void> {
  await page.evaluate(() => {
    const L = (window as unknown as { __lugaru?: LugaruHandles }).__lugaru;
    if (!L || L.enemies.length === 0) return;
    const player = L.playerSim.state;
    const enemy = L.enemies[0].sim.state;
    if (enemy.phase.t === 'ko') return;
    player.heading = 0; // face +Z
    enemy.pos.x = player.pos.x;
    enemy.pos.z = player.pos.z + 0.6;
  });
}

/** Read the persisted UI prefs (lugaru-ui-prefs) from the page. */
async function readUiPrefs(page: Page): Promise<{
  muted: boolean;
  lastMode: string | null;
  lastDifficulty: string | null;
}> {
  const raw = await page.evaluate(() => localStorage.getItem('lugaru-ui-prefs'));
  return JSON.parse(raw ?? 'null') as {
    muted: boolean;
    lastMode: string | null;
    lastDifficulty: string | null;
  };
}

test.describe('Lugaru game shell E2E', () => {
  test('full loop: menu → arena → wave 1 → results → retry', async ({ page }) => {
    await page.goto('/');

    // Wait for canvas and UI to load
    await expect(page.locator('#game')).toBeVisible();
    await expect(page.locator('#ui-root')).toBeVisible();

    // Menu: HUD fully hidden [combat-hud: visibility by mode]
    const hud = page.locator('[data-ui="hud"]');
    await expect(hud).toBeHidden();

    // Menu should be visible with title and the explicit-start controls
    // [menu-flow spec: explicit start flow — D6 breaking change]
    const menu = page.locator('[data-ui="menu"]');
    await expect(menu).toBeVisible();
    await expect(page.locator('.lg-title')).toHaveText('LUGARU');
    const startBtn = page.locator('[data-ui="menu-start"]');
    await expect(startBtn).toBeVisible();

    // Fresh profile → defaults preselected (arena/normal) + best placeholders
    await expect(page.locator('[data-ui="menu-mode-arena"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-ui="menu-diff-normal"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-ui="menu-best-easy"]')).toHaveText('BEST —');
    await page.screenshot({ path: '.qa-batch6/1-menu-default.png' });

    // Selection-only clicks [menu-flow spec: changing selection does not
    // start]. Mirror the spec scenario: Tutorial then Arena, no START.
    await page.locator('[data-ui="menu-mode-tutorial"]').click();
    await expect(menu).toBeVisible();
    await expect(page.locator('[data-ui="menu-mode-tutorial"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-ui="menu-mode-arena"]').click();
    await expect(menu).toBeVisible();
    await expect(page.locator('[data-ui="menu-mode-arena"]')).toHaveAttribute('aria-pressed', 'true');
    // Difficulty: Hard [menu-flow spec scenario: selection then start]
    await page.locator('[data-ui="menu-diff-hard"]').click();
    await expect(menu).toBeVisible();
    await expect(page.locator('[data-ui="menu-diff-hard"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-ui="menu-diff-normal"]')).toHaveAttribute('aria-pressed', 'false');
    // Selection visibly changed but the menu is still open — evidence shot.
    // (Small settle wait: the canvas rAF loop keeps the compositor busy and
    // an immediate screenshot can race a stale frame; the aria-pressed
    // assertions above are the correctness gate, this is only evidence.)
    await page.waitForTimeout(250);
    await page.screenshot({ path: '.qa-batch6/2-menu-arena-hard-selected.png' });

    // START launches the selected mode [menu-flow spec: selection then start]
    await startBtn.click();
    await expect(page.locator('.lg-title')).toBeHidden({ timeout: 5000 });
    await page.screenshot({ path: '.qa-batch6/3-arena-started.png' });

    // HUD appears in arena with its widgets [combat-hud spec]
    await expect(hud).toBeVisible();
    await expect(page.locator('[data-ui="hud-hp"]')).toBeVisible();
    await expect(page.locator('[data-ui="hud-wave"] .lg-hud-wave-main')).toHaveText('Wave 1 of 3');
    await expect(page.locator('[data-ui="hud-wave"] .lg-hud-wave-sub')).toHaveText('1 enemy standing');
    await expect(page.locator('[data-ui="hud-timer"]')).toHaveText(/\d{2}:\d{2}/);
    await expect(page.locator('[data-ui="hud-score"] .lg-hud-score-value')).toHaveText('0');
    // Player spawns unarmed → weapon indicator hidden
    await expect(page.locator('[data-ui="hud-weapon"]')).toBeHidden();

    // Wait a moment for the game loop
    await page.waitForTimeout(1000);

    // Test ESC pause during fight — HUD dims but stays readable
    await page.keyboard.press('Escape');
    const pause = page.locator('[data-ui="pause"]');
    await expect(pause).toBeVisible();
    await expect(page.locator('.lg-pause-title')).toHaveText('Paused');
    // Controls reference repeats on pause [menu-flow spec: Controls reference]
    await expect(page.locator('[data-ui="pause-controls"]')).toBeVisible();
    await expect(hud).toBeVisible();
    await expect(hud).toHaveClass(/lg-hud--dim/);
    const resumeBtn = page.locator('[data-ui="pause-resume"]');
    await expect(resumeBtn).toBeVisible();
    // Resume focused by default [menu-flow spec: Pause behavior]
    await expect(resumeBtn).toBeFocused();

    // Enter resumes (default focus activates Resume) [menu-flow spec:
    // scenario: Enter resumes]
    await page.keyboard.press('Enter');
    await expect(pause).toBeHidden();
    await expect(hud).not.toHaveClass(/lg-hud--dim/);

    // Test tab blur auto-pause
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.waitForTimeout(500);
    await expect(pause).toBeVisible();
    await page.locator('[data-ui="pause-resume"]').click();

    // Pause → Menu: HUD hides again on returning to the menu
    await page.keyboard.press('Escape');
    await expect(pause).toBeVisible();
    await page.locator('[data-ui="pause-menu"]').click();
    await expect(page.locator('.lg-title')).toBeVisible();
    await expect(hud).toBeHidden();

    // Returns-to-menu persistence [menu-flow spec: selection persistence] —
    // Arena + Hard (the picks made above) are still selected.
    await expect(page.locator('[data-ui="menu-mode-arena"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-ui="menu-diff-hard"]')).toHaveAttribute('aria-pressed', 'true');

    // Mute toggle persists immediately [D6] — audio itself lands later.
    const muteBtn = page.locator('[data-ui="menu-mute"]');
    await muteBtn.click();
    await expect(muteBtn).toHaveAttribute('aria-pressed', 'true');
    const prefsMuted = await readUiPrefs(page);
    console.log('[qa-batch6] lugaru-ui-prefs after mute on:', JSON.stringify(prefsMuted));
    expect(prefsMuted).toEqual({ muted: true, lastMode: 'arena', lastDifficulty: 'hard' });
    await muteBtn.click();
    await expect(muteBtn).toHaveAttribute('aria-pressed', 'false');
    const prefsUnmuted = await readUiPrefs(page);
    console.log('[qa-batch6] lugaru-ui-prefs after mute off:', JSON.stringify(prefsUnmuted));
    expect(prefsUnmuted).toEqual({ muted: false, lastMode: 'arena', lastDifficulty: 'hard' });

    // God-mode run: score > 0 after a landed punch (registers combo points)
    // followed by the dev god-mode lethal on the damaged enemy.
    await page.goto('/?debug=god');
    await expect(menu).toBeVisible();
    // Reload persistence [menu-flow spec]: same context, prefs carried over —
    // Arena + Hard are already selected on the fresh page.
    await expect(page.locator('[data-ui="menu-mode-arena"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-ui="menu-diff-hard"]')).toHaveAttribute('aria-pressed', 'true');
    // START auto-focus → Enter launches [D6].
    await expect(startBtn).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.lg-title')).toBeHidden({ timeout: 5000 });
    await expect(hud).toBeVisible();

    const scoreValue = page.locator('[data-ui="hud-score"] .lg-hud-score-value');
    await expect
      .poll(
        async () => {
          await placeFirstEnemyInFront(page);
          await page.mouse.down();
          await page.waitForTimeout(120);
          await page.mouse.up();
          await page.waitForTimeout(300);
          return Number((await scoreValue.textContent()) ?? '0');
        },
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0);

    // KO → 3s clear banner → wave counter advances [combat-hud: wave progress]
    const waveMain = page.locator('[data-ui="hud-wave"] .lg-hud-wave-main');
    await expect(waveMain).toHaveText('Wave 2 of 3', { timeout: 15_000 });

    // Screenshot for verification
    await page.screenshot({ path: 'shots/verify-full-loop.png', fullPage: true });
  });
});
