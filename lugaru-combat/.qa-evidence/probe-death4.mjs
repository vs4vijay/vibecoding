// Probe 6: bang-bang steering death drive (strafe-to-turn + W to close).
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

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const held = new Set();
async function setKeys(want) {
  for (const k of ['KeyW', 'KeyA', 'KeyD']) {
    if (want.has(k) && !held.has(k)) { await page.keyboard.down(k); held.add(k); }
    if (!want.has(k) && held.has(k)) { await page.keyboard.up(k); held.delete(k); }
  }
}

const start = Date.now();
for (let i = 0; i < 150; i++) {
  if (await page.locator('[data-ui="death"]').isVisible()) {
    console.log(`DEATH overlay up after ${((Date.now() - start) / 1000).toFixed(1)}s`);
    break;
  }
  const s = await page.evaluate(() => {
    const L = window.__lugaru;
    const wolf = (L.game.enemies ?? []).find((e) => e.sim.state.phase.t !== 'ko');
    if (!wolf) return null;
    const p = L.playerSim.state;
    const dx = wolf.sim.state.pos.x - p.pos.x;
    const dz = wolf.sim.state.pos.z - p.pos.z;
    return { dist: Math.hypot(dx, dz), heading: p.heading, err: Math.atan2(-dx, -dz) - p.heading, brain: wolf.brain?.state ?? '?' };
  });
  if (s === null) { await page.waitForTimeout(200); continue; }
  const err = wrap(s.err);
  const want = new Set();
  if (s.dist > 2.5) {
    if (Math.abs(err) < 0.35) want.add('KeyW');
    else if (err > 0) { want.add('KeyW'); want.add('KeyA'); }
    else { want.add('KeyW'); want.add('KeyD'); }
  }
  await setKeys(want);
  if (i % 10 === 0) console.log(`t=${((Date.now() - start) / 1000).toFixed(0)}s dist=${s.dist.toFixed(2)} err=${err.toFixed(2)} keys=[${[...held].join(',')}] wolf=${s.brain}`);
  await page.waitForTimeout(150);
}
await setKeys(new Set());
await page.waitForTimeout(3500); // slowmo + overlay settle
const up = await page.locator('[data-ui="death"]').isVisible();
console.log('death overlay visible (settled):', up);
if (up) {
  await page.waitForTimeout(1200);
  await page.screenshot({ path: '/tmp/death-probe2.png' });
  const focused = await page.locator('[data-ui="death-retry"]').evaluate((el) => el === document.activeElement);
  console.log('retry focused:', focused);
}
await browser.close();
