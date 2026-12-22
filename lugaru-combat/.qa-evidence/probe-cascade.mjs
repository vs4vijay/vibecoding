// Probe 2: cascade replay timing + live-enemy handle access.
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.setDefaultTimeout(20_000);

// --- Part 1: boot cascade, sampling from navigation commit ---
await page.goto('http://localhost:5173/', { waitUntil: 'commit' });
const samples = [];
const t0 = Date.now();
while (Date.now() - t0 < 8000) {
  const s = await page.evaluate(() => {
    const menu = document.querySelector('[data-ui="menu"]');
    if (!menu || menu.classList.contains('hidden')) return null;
    const els = Array.from(menu.querySelectorAll('.lg-anim')).map((el) =>
      Number(getComputedStyle(el).opacity).toFixed(2),
    );
    return els.join(',');
  });
  if (s !== null) samples.push(`${Date.now() - t0}ms [${s}]`);
  if (samples.length > 2 && s && s.split(',').every((v) => Number(v) >= 1)) break;
  await page.waitForTimeout(60);
}
console.log('BOOT CASCADE SAMPLES:');
console.log(samples.slice(0, 12).join('\n'));

// --- Part 2: does show() replay the cascade? pause-menu round trip ---
await page.locator('[data-ui="menu"]').waitFor({ state: 'visible' });
await page.waitForTimeout(1500);
await page.locator('[data-ui="menu-start"]').click();
await page.locator('[data-ui="hud"]').waitFor({ state: 'visible' });
await page.keyboard.press('Escape');
await page.locator('[data-ui="pause"]').waitFor({ state: 'visible' });
await page.locator('[data-ui="pause-menu"]').click();
const replay = [];
const t1 = Date.now();
while (Date.now() - t1 < 2500) {
  const s = await page.evaluate(() => {
    const menu = document.querySelector('[data-ui="menu"]');
    if (!menu || menu.classList.contains('hidden')) return null;
    const els = Array.from(menu.querySelectorAll('.lg-anim')).map((el) =>
      Number(getComputedStyle(el).opacity).toFixed(2),
    );
    const dur = getComputedStyle(menu).getPropertyValue('--lg-dur-med');
    const stag = getComputedStyle(menu).getPropertyValue('--lg-stagger');
    return `${els.join(',')} dur=${dur} stag=${stag}`;
  });
  if (s !== null) replay.push(`${Date.now() - t1}ms ${s}`);
  if (replay.length > 2 && s && s.split(' ')[0].split(',').every((v) => Number(v) >= 1)) break;
  await page.waitForTimeout(40);
}
console.log('REPLAY SAMPLES (after pause-menu):');
console.log(replay.slice(0, 14).join('\n') || '(none — menu never visible)');

// --- Part 3: live enemies via L.game handle ---
await page.locator('[data-ui="menu-mode-arena"]').click();
await page.locator('[data-ui="menu-start"]').click();
await page.locator('[data-ui="hud"]').waitFor({ state: 'visible' });
await page.waitForTimeout(2000);
const live = await page.evaluate(() => {
  const g = window.__lugaru?.game;
  const arr = g?.enemies;
  if (!arr) return 'no game handle';
  return `count=${arr.length} ` + arr.map((e) => `${e.sim.state.species}:${e.sim.state.phase.t}`).join(' ');
});
console.log('LIVE ENEMIES:', live);
await browser.close();
