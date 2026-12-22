// Probe 4: does KeyW move the player? Is brainWorld.enemies populated?
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.setDefaultTimeout(20_000);

await page.goto('http://localhost:5173/');
await page.locator('[data-ui="menu"]').waitFor({ state: 'visible' });
await page.locator('[data-ui="menu-start"]').click();
await page.locator('[data-ui="hud"]').waitFor({ state: 'visible' });

const read = () => page.evaluate(() => {
  const L = window.__lugaru;
  const p = L.playerSim.state;
  const w = (L.game.enemies ?? [])[0];
  const wd = w ? Math.hypot(w.sim.state.pos.x - p.pos.x, w.sim.state.pos.z - p.pos.z) : -1;
  return {
    p: `${p.pos.x.toFixed(1)},${p.pos.z.toFixed(1)} h=${p.heading.toFixed(2)} t=${p.phase.t}`,
    wolfBrain: w?.brain?.state ?? 'none',
    wolfPhase: w?.sim.state.phase.t ?? 'none',
    wd: wd.toFixed(2),
    wolfHp: w?.sim.state.hp,
    playerHp: p.hp,
    dead: !!document.querySelector('[data-ui="death"]:not(.hidden)'),
  };
});

console.log('before:', JSON.stringify(await read()));
await page.keyboard.down('KeyW');
await page.waitForTimeout(1500);
console.log('holding W:', JSON.stringify(await read()));
await page.waitForTimeout(1500);
console.log('holding W+:', JSON.stringify(await read()));
await page.keyboard.up('KeyW');
console.log('released:', JSON.stringify(await read()));
await page.waitForTimeout(4000);
console.log('+4s:', JSON.stringify(await read()));
await page.waitForTimeout(6000);
console.log('+10s:', JSON.stringify(await read()));
await page.waitForTimeout(10000);
console.log('+20s:', JSON.stringify(await read()));
await browser.close();
