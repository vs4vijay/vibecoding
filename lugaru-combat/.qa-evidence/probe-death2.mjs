// Probe 3: why doesn't the point-blank wolf kill an idle hp=1 player?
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

for (let i = 0; i < 30; i++) {
  await page.evaluate(() => {
    const L = window.__lugaru;
    const living = (L.game.enemies ?? []).filter((e) => e.sim.state.phase.t !== 'ko');
    if (living.length === 0) return;
    const p = L.playerSim.state;
    living[0].sim.state.pos.x = p.pos.x;
    living[0].sim.state.pos.z = p.pos.z + 0.7;
  });
  await page.waitForTimeout(1000);
  const s = await page.evaluate(() => {
    const L = window.__lugaru;
    const p = L.playerSim.state;
    const g = L.game;
    const enemies = (g.enemies ?? []).map((e) => {
      const st = e.sim.state;
      const d = Math.hypot(st.pos.x - p.pos.x, st.pos.z - p.pos.z);
      const brainState = e.brain ? (e.brain.state ?? e.brain.mode ?? '?') : 'n/a';
      return `${st.species} t=${st.phase.t} d=${d.toFixed(2)} brain=${brainState} hp=${st.hp}`;
    });
    const paused = !!document.querySelector('[data-ui="pause"]:not(.hidden)');
    const deathUp = !!document.querySelector('[data-ui="death"]:not(.hidden)');
    return { hp: p.hp, pphase: p.phase.t, enemies, paused, deathUp };
  });
  console.log(`t=${i + 1}s`, JSON.stringify(s));
  if (s.deathUp) break;
}
await browser.close();
