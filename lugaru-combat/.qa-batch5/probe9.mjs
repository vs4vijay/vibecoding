import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

await page.goto('http://localhost:5173/?debug=god');
await page.waitForFunction(() => window.__lugaru?.game);
await page.locator('.lg-btn:has-text("Arena")').click();
await page.waitForFunction(() => window.__lugaru.game.devHandles.enemies.length > 0, null, { timeout: 15000 });
await page.waitForTimeout(500);

const rows = await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const H = window.__lugaru.game.devHandles;
  const p = H.playerSim.state;
  const canvas = document.getElementById('game');
  const rows = [];
  for (let i = 0; i < 4; i++) {
    const e = H.enemies.find((en) => en.sim.state.phase.t !== 'ko');
    if (!e) { rows.push({ i, note: 'no enemy' }); break; }
    const es = e.sim.state;
    p.heading = Math.PI; // face +Z (forwardXZ(π) = (0, +1))
    es.pos.x = p.pos.x;
    es.pos.z = p.pos.z + 0.95;
    for (let k = 0; k < 30 && p.phase.t !== 'idle'; k++) await sleep(40);
    canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    setTimeout(() => canvas.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true })), 60);
    await sleep(500);
    rows.push({
      i,
      enemy: es.id,
      ehp: es.hp,
      ko: es.phase.t === 'ko',
      pmove: p.currentMove?.id ?? null,
      score: document.querySelector('[data-ui="hud-score"] .lg-hud-score-value')?.textContent,
      popups: Array.from(document.querySelectorAll('.lg-popup'))
        .filter((el) => el.style.display !== 'none')
        .map((el) => el.textContent),
      mode: document.querySelector('[data-ui="hud"]')?.classList.contains('hidden') ? 'hud-hidden' : 'hud-visible',
    });
  }
  return rows;
});
console.log(JSON.stringify(rows, null, 1));
console.log('ERRORS:', errors.length ? errors.slice(0, 5) : 'none');
await browser.close();
