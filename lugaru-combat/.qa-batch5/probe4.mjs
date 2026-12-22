// Probe 4: capture page errors + popup layer DOM state after a landed punch.
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

await page.goto('http://localhost:5173/?debug=god');
await page.waitForFunction(() => window.__lugaru?.game);
await page.locator('.lg-btn:has-text("Tutorial")').click();
await page.waitForTimeout(1200);

const result = await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const H = window.__lugaru.game.devHandles;
  const p = H.playerSim.state;
  p.pos.x = 5; p.pos.z = 0;
  let d = null;
  for (let i = 0; i < 60 && !d; i++) {
    await sleep(100);
    d = H.world.fighters.find((f) => f.id === 'tut_dummy');
  }
  if (!d) return { error: 'no dummy' };
  await sleep(400);
  p.pos.x = d.pos.x;
  p.pos.z = d.pos.z + 1.0;
  p.heading = Math.atan2(-(d.pos.x - p.pos.x), -(d.pos.z - p.pos.z));
  await sleep(250);
  const canvas = document.getElementById('game');
  canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
  setTimeout(() => canvas.dispatchEvent(new MouseEvent('mouseup', { button: 0 })), 60);
  await sleep(700);
  const layer = document.getElementById('lg-popups');
  const kids = layer ? Array.from(layer.children).map((c) => ({
    text: c.textContent,
    display: c.style.display,
    opacity: c.style.opacity,
    transform: c.style.transform,
    cls: c.className,
  })) : null;
  return {
    layerExists: !!layer,
    kidCount: layer?.children.length,
    activeKids: kids?.filter((k) => k.display !== 'none'),
    sampleKid: kids?.[0],
    score: document.querySelector('[data-ui="hud-score"] .lg-hud-score-value')?.textContent,
  };
});
console.log(JSON.stringify(result, null, 1));
console.log('ERRORS:', errors.length ? errors.slice(0, 5) : 'none');
await browser.close();
