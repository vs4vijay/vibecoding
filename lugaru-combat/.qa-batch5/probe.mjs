// Probe 2: full trajectory after a synthetic punch from the dummy's front.
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5173/?debug=god');
await page.waitForFunction(() => window.__lugaru?.game);
await page.locator('.lg-btn:has-text("Tutorial")').click();
await page.waitForTimeout(1200);

const probe = await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const H = window.__lugaru.game.devHandles;
  const p = H.playerSim.state;
  p.pos.x = 5; p.pos.z = 0;
  // wait for punch step dummy
  let d = null;
  for (let i = 0; i < 60 && !d; i++) {
    await sleep(100);
    d = H.world.fighters.find((f) => f.id === 'tut_dummy');
  }
  if (!d) return { error: 'no dummy' };
  await sleep(400);
  // front placement: dummy heading π faces (0,+1) → stand at +Z
  p.pos.x = d.pos.x;
  p.pos.z = d.pos.z + 1.0;
  p.heading = Math.atan2(-(d.pos.x - p.pos.x), -(d.pos.z - p.pos.z));
  await sleep(250);
  const before = {
    ppos: { x: p.pos.x, z: p.pos.z }, phead: p.heading, pstance: p.stance,
    dpos: { x: d.pos.x, z: d.pos.z }, dhead: d.heading, dalerted: d.alerted, dhp: d.hp,
    dist: Math.hypot(d.pos.x - p.pos.x, d.pos.z - p.pos.z),
    wall: H.world.wall ? { prox: H.world.wall.proximityM } : null,
  };
  const canvas = document.getElementById('game');
  canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
  const traj = [];
  for (let i = 0; i < 25; i++) {
    await sleep(40);
    traj.push({
      t: i * 40,
      phase: p.phase.t,
      move: p.currentMove?.id ?? null,
      dhp: d.hp,
      dphase: d.phase.t,
    });
  }
  canvas.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
  return { before, traj, hint: document.querySelector('.lg-hint:not([class*="hidden"])')?.textContent };
});
console.log(JSON.stringify(probe, null, 1));
await browser.close();
