import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5173/?debug=god');
await page.waitForFunction(() => window.__lugaru?.game);
await page.locator('.lg-btn:has-text("Tutorial")').click();
await page.waitForTimeout(1200);

const out = await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const H = window.__lugaru.game.devHandles;
  const p = H.playerSim.state;
  p.pos.x = 5; p.pos.z = 0;
  let d = null;
  for (let i = 0; i < 40 && !d; i++) {
    await sleep(100);
    d = H.world.fighters.find((f) => f.id === 'tut_dummy');
  }
  if (!d) return { error: 'no dummy' };
  p.pos.x = d.pos.x - Math.sin(d.heading) * 1.0;
  p.pos.z = d.pos.z - Math.cos(d.heading) * 1.0;
  p.heading = Math.atan2(-(d.pos.x - p.pos.x), -(d.pos.z - p.pos.z));
  await sleep(140);
  const snap = (s) => ({ hp: s.hp, phase: s.phase.t, stance: s.stance, x: +s.pos.x.toFixed(2), z: +s.pos.z.toFixed(2), h: +s.heading.toFixed(2), alerted: s.alerted });
  const before1 = { p: snap(p), d: snap(d) };
  const canvas = document.getElementById('game');
  canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
  setTimeout(() => canvas.dispatchEvent(new MouseEvent('mouseup', { button: 0 })), 60);
  await sleep(900); // let punch 1 fully resolve + dummy settle
  const after1 = { p: snap(p), d: snap(d), dist: +Math.hypot(d.pos.x - p.pos.x, d.pos.z - p.pos.z).toFixed(2) };
  // align again exactly like iteration 2
  for (let i = 0; i < 30 && d.phase.t !== 'idle'; i++) await sleep(60);
  p.pos.x = d.pos.x - Math.sin(d.heading) * 1.0;
  p.pos.z = d.pos.z - Math.cos(d.heading) * 1.0;
  p.heading = Math.atan2(-(d.pos.x - p.pos.x), -(d.pos.z - p.pos.z));
  await sleep(140);
  const before2 = { p: snap(p), d: snap(d), dist: +Math.hypot(d.pos.x - p.pos.x, d.pos.z - p.pos.z).toFixed(2) };
  canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
  const traj = [];
  for (let i = 0; i < 14; i++) {
    await sleep(60);
    traj.push({ t: i * 60, pmove: p.currentMove?.id ?? null, pphase: p.phase.t, dhp: d.hp, dist: +Math.hypot(d.pos.x - p.pos.x, d.pos.z - p.pos.z).toFixed(2) });
  }
  canvas.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
  return { before1, after1, before2, traj };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
