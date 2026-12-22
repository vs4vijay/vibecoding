// Probe 5: replicate the capture punch loop with per-iteration diagnostics.
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
await page.goto('http://localhost:5173/?debug=god');
await page.waitForFunction(() => window.__lugaru?.game);
await page.locator('.lg-btn:has-text("Tutorial")').click();
await page.waitForTimeout(1200);

const rows = [];
for (let i = 0; i < 5; i++) {
  const before = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const H = window.__lugaru.game.devHandles;
    const p = H.playerSim.state;
    const d = H.world.fighters.find((f) => f.id === 'tut_dummy');
    if (!d) return { error: 'no dummy' };
    // front placement
    p.pos.x = d.pos.x - Math.sin(d.heading) * 1.0;
    p.pos.z = d.pos.z - Math.cos(d.heading) * 1.0;
    p.heading = Math.atan2(-(d.pos.x - p.pos.x), -(d.pos.z - p.pos.z));
    await sleep(140);
    return {
      dpos: { x: +d.pos.x.toFixed(2), z: +d.pos.z.toFixed(2), h: +d.heading.toFixed(2) },
      ppos: { x: +p.pos.x.toFixed(2), z: +p.pos.z.toFixed(2), h: +p.heading.toFixed(2) },
      dist: +Math.hypot(d.pos.x - p.pos.x, d.pos.z - p.pos.z).toFixed(2),
      dhp: d.hp, dphase: d.phase.t, pphase: p.phase.t, pstance: p.stance,
    };
  });
  await page.evaluate(() => {
    const canvas = document.getElementById('game');
    canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
    setTimeout(() => canvas.dispatchEvent(new MouseEvent('mouseup', { button: 0 })), 60);
  });
  await page.waitForTimeout(430);
  const after = await page.evaluate(() => {
    const H = window.__lugaru.game.devHandles;
    const d = H.world.fighters.find((f) => f.id === 'tut_dummy');
    const p = H.playerSim.state;
    return { dhp: d.hp, dphase: d.phase.t, pphase: p.phase.t, pmove: p.currentMove?.id ?? null };
  });
  rows.push({ i, before, after });
}
console.log(JSON.stringify(rows, null, 1));
console.log('ERRORS:', errors.length ? errors.slice(0, 3) : 'none');
await browser.close();
