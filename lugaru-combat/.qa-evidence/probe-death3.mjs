// Probe 5: steering death drive (chaseCam.yaw + W).
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.setDefaultTimeout(20_000);

await page.goto('http://localhost:5173/');
await page.locator('[data-ui="menu"]').waitFor({ state: 'visible' });
await page.locator('[data-ui="menu-start"]').click();
await page.locator('[data-ui="hud"]').waitFor({ state: 'visible' });

await page.evaluate(() => { window.__lugaru.playerSim.state.hp = 1; });
await page.keyboard.down('KeyW');
const start = Date.now();
for (let i = 0; i < 60; i++) {
  if (await page.locator('[data-ui="death"]').isVisible()) {
    console.log(`DEATH overlay up after ${((Date.now() - start) / 1000).toFixed(1)}s`);
    break;
  }
  const d = await page.evaluate(() => {
    const L = window.__lugaru;
    const wolf = (L.game.enemies ?? []).find((e) => e.sim.state.phase.t !== 'ko');
    if (!wolf) return -1;
    const p = L.playerSim.state;
    const dx = wolf.sim.state.pos.x - p.pos.x;
    const dz = wolf.sim.state.pos.z - p.pos.z;
    L.chaseCam.yaw = Math.atan2(-dx, -dz);
    return Math.hypot(dx, dz);
  });
  if (i % 5 === 0) {
    const brain = await page.evaluate(() => {
      const w = (window.__lugaru.game.enemies ?? [])[0];
      return `${w?.brain?.state}/${w?.sim.state.phase.t}`;
    });
    console.log(`t=${((Date.now() - start) / 1000).toFixed(0)}s dist=${d.toFixed(2)} wolf=${brain}`);
  }
  await page.waitForTimeout(200);
}
await page.keyboard.up('KeyW');
await page.waitForTimeout(3500); // slowmo + overlay settle
const up = await page.locator('[data-ui="death"]').isVisible();
console.log('death overlay visible (settled):', up);
if (up) {
  await page.waitForTimeout(1200);
  await page.screenshot({ path: '/tmp/death-probe.png' });
  const focused = await page.locator('[data-ui="death-retry"]').evaluate((el) => el === document.activeElement);
  console.log('retry focused:', focused);
}
await browser.close();
