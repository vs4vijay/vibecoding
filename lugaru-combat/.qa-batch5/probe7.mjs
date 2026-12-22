import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5173/?debug=god');
await page.waitForFunction(() => window.__lugaru?.game);
await page.locator('.lg-btn:has-text("Tutorial")').click();
await page.waitForTimeout(1200);

async function punchIter() {
  return page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const H = window.__lugaru.game.devHandles;
    const p = H.playerSim.state;
    p.pos.x = 5; p.pos.z = 0;
    let d = null;
    for (let i = 0; i < 40 && !d; i++) {
      await sleep(100);
      d = H.world.fighters.find((f) => f.id === 'tut_dummy');
    }
    if (!d) return { done: true, note: 'step advanced' };
    // wait for the dummy to settle (hitstun/knockback from a previous punch)
    for (let i = 0; i < 30 && d.phase.t !== 'idle'; i++) await sleep(60);
    p.pos.x = d.pos.x - Math.sin(d.heading) * 1.0;
    p.pos.z = d.pos.z - Math.cos(d.heading) * 1.0;
    p.heading = Math.atan2(-(d.pos.x - p.pos.x), -(d.pos.z - p.pos.z));
    await sleep(140);
    const canvas = document.getElementById('game');
    canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
    setTimeout(() => canvas.dispatchEvent(new MouseEvent('mouseup', { button: 0 })), 60);
    await sleep(430);
    const d2 = H.world.fighters.find((f) => f.id === 'tut_dummy');
    return {
      done: !d2,
      dhp: d2 ? d2.hp : null,
      popups: Array.from(document.querySelectorAll('.lg-popup'))
        .filter((e) => e.style.display !== 'none')
        .map((e) => e.textContent),
    };
  });
}

const rows = [];
for (let i = 0; i < 8; i++) {
  rows.push(await punchIter());
  if (rows[rows.length - 1].done) break;
}
console.log(JSON.stringify(rows, null, 1));
await browser.close();
