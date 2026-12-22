// Probe 3: punch lands — does score advance and does a popup spawn?
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5173/?debug=god');
await page.waitForFunction(() => window.__lugaru?.game);
await page.locator('.lg-btn:has-text("Tutorial")').click();
await page.waitForTimeout(1200);

// punch once, then sample HUD score + popups for 2s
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
  const samples = [];
  canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
  setTimeout(() => canvas.dispatchEvent(new MouseEvent('mouseup', { button: 0 })), 60);
  for (let i = 0; i < 30; i++) {
    await sleep(100);
    const visible = Array.from(document.querySelectorAll('.lg-popup'))
      .filter((el) => el.style.display !== 'none')
      .map((el) => `${el.textContent} @${el.style.transform}`);
    const score = document.querySelector('[data-ui="hud-score"] .lg-hud-score-value')?.textContent;
    samples.push({ t: i * 100, score, visible, dhp: d.hp });
  }
  return samples;
});
console.log(JSON.stringify(result.filter((s) => s.score !== '0' || s.visible.length), null, 1));
await browser.close();
