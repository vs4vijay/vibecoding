// Probe: what happens in the arena when the player idles (death-run debug).
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.setDefaultTimeout(20_000);
page.on('console', (m) => console.log('[page]', m.type(), m.text().slice(0, 160)));

await page.goto('http://localhost:5173/');
await page.locator('[data-ui="menu"]').waitFor({ state: 'visible' });
await page.locator('[data-ui="menu-start"]').click();
await page.locator('[data-ui="hud"]').waitFor({ state: 'visible' });

for (let i = 0; i < 12; i++) {
  await page.waitForTimeout(4000);
  const s = await page.evaluate(() => {
    const L = window.__lugaru;
    const hp = L.playerSim.state.hp;
    const phase = L.playerSim.state.phase.t;
    const enemies = L.enemies.map((e) => `${e.sim.state.species}:${e.sim.state.phase.t}:hp${Math.round(e.sim.state.hp)}`);
    const paused = !!document.querySelector('[data-ui="pause"]:not(.hidden)');
    const deathUp = !!document.querySelector('[data-ui="death"]:not(.hidden)');
    const dim = document.querySelector('[data-ui="hud"]')?.className ?? '';
    return { hp, phase, enemies, paused, deathUp, dim: dim.includes('lg-hud--dim') };
  });
  console.log(`t=${(i + 1) * 4}s`, JSON.stringify(s));
  if (s.deathUp) break;
}
await browser.close();
