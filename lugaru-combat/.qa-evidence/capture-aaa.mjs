// Evidence capture for openspec change aaa-ui-polish task 7.2.
// Dedicated headless Chromium over the dev server on :5173 (started separately
// with `rtk bun run dev`). Captures the 7 normal-motion states, the 5
// reduced-motion states, and one full console-error traversal log.
//
// Dev-handle nudges used (documented in evidence/README.md):
// - window.__lugaru.game.enemies (live array): a wolf is teleported point-blank
//   to force engagement (the boot-time __lugaru.enemies snapshot is empty —
//   startWave reassigns the array — so the e2e-style teleport is a no-op).
// - playerSim.state.hp = 1 in the death runs so the (real, simulated) killing
//   blow lands quickly; the death pipeline itself (slowmo → overlay) is untouched.
//
// Run: node .qa-evidence/capture-aaa.mjs
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = '/Volumes/Main/GitHub/vibecoding/lugaru-combat/openspec/changes/aaa-ui-polish/evidence';
mkdirSync(OUT, { recursive: true });

const log = (...a) => console.log('[evidence]', ...a);

const browser = await chromium.launch({ headless: true });

/** Fresh isolated page (1280x720) with a console sink. */
async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  const sink = [];
  page.on('console', (msg) => sink.push(`${msg.type()}\t${msg.text()}`));
  page.on('pageerror', (err) => sink.push(`pageerror\t${err.message}`));
  return { ctx, page, sink };
}

const errorsIn = (sink) => sink.filter((l) => l.startsWith('error\t') || l.startsWith('pageerror\t'));

async function saveShot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  log(`shot ${name}.png`);
}

// ---- drives -----------------------------------------------------------------

/** Scripted punch: hold LMB 120ms like the e2e god-run. */
async function punch(page) {
  await page.mouse.down();
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.waitForTimeout(350);
}

/** God-mode drive: punch until the results overlay shows. Wolves close in on
 *  their own (the boot-time enemies snapshot is empty, so the e2e-style
 *  teleport is a no-op — the wolf walks into the punch arc). Optionally
 *  catches the wave-clear banner once mid-drive. */
async function driveToResults(page, clearedBannerShotName = null, timeoutMs = 120_000) {
  const start = Date.now();
  let bannerShot = false;
  while (Date.now() - start < timeoutMs) {
    if (await page.locator('[data-ui="results"]').isVisible()) return;
    if (clearedBannerShotName && !bannerShot) {
      const bannerUp = await page.evaluate(() => {
        const b = document.querySelector('.lg-banner');
        return !!b && !b.classList.contains('hidden');
      });
      if (bannerUp) {
        await saveShot(page, clearedBannerShotName);
        bannerShot = true;
      }
    }
    await punch(page);
  }
  throw new Error('results overlay never appeared');
}

/** Death drive: drop hp to 1 via the dev handle, then steer the player to the
 *  wolf with real keyboard input — strafe-to-turn (the sim faces velocity) +
 *  W to close. A fully stationary player is invisible to the simulated-senses
 *  AI (by design), so the approach supplies the sight/noise stimuli. The
 *  wolf's own attack then kills through the normal pipeline → slowmo → overlay. */
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

async function driveToDeath(page, timeoutMs = 120_000) {
  await page.evaluate(() => {
    window.__lugaru.playerSim.state.hp = 1;
  });
  const held = new Set();
  const setKeys = async (want) => {
    for (const k of ['KeyW', 'KeyA', 'KeyD']) {
      if (want.has(k) && !held.has(k)) { await page.keyboard.down(k); held.add(k); }
      if (!want.has(k) && held.has(k)) { await page.keyboard.up(k); held.delete(k); }
    }
  };
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await page.locator('[data-ui="death"]').isVisible()) break;
    const s = await page.evaluate(() => {
      const L = window.__lugaru;
      const wolf = (L.game.enemies ?? []).find((e) => e.sim.state.phase.t !== 'ko');
      if (!wolf) return null;
      const p = L.playerSim.state;
      const dx = wolf.sim.state.pos.x - p.pos.x;
      const dz = wolf.sim.state.pos.z - p.pos.z;
      return { dist: Math.hypot(dx, dz), err: Math.atan2(-dx, -dz) - p.heading };
    });
    if (s === null) { await page.waitForTimeout(150); continue; }
    const err = wrapPi(s.err);
    const want = new Set();
    if (s.dist > 2.5) {
      if (Math.abs(err) < 0.35) want.add('KeyW');
      else if (err > 0) { want.add('KeyW'); want.add('KeyA'); }
      else { want.add('KeyW'); want.add('KeyD'); }
    }
    await setKeys(want);
    await page.waitForTimeout(150);
  }
  await setKeys(new Set());
  if (!(await page.locator('[data-ui="death"]').isVisible())) {
    throw new Error('death overlay never appeared');
  }
}

/** Menu-cascade capture: after a menu show(), poll the .lg-anim opacities at
 *  ~25ms and screenshot the moment at least two elements differ (the ~500ms
 *  mid-cascade window: dur=180ms, stagger=70ms, 4 indexed elements). */
async function captureCascade(page, name, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ops = await page.evaluate(() => {
      const menu = document.querySelector('[data-ui="menu"]');
      if (!menu || menu.classList.contains('hidden')) return null;
      return Array.from(menu.querySelectorAll('.lg-anim')).map((el) =>
        Number(getComputedStyle(el).opacity),
      );
    });
    if (ops && ops.some((o) => o < 0.95) && ops.some((o) => o > 0.02)) {
      await saveShot(page, name);
      log(`cascade ${name}: opacities=[${ops.map((o) => o.toFixed(2)).join(',')}] — mid-cascade caught`);
      return true;
    }
    await page.waitForTimeout(25);
  }
  log(`WARN: ${name} — no mid-cascade frame within ${timeoutMs}ms`);
  return false;
}

// ===========================================================================
// RUN A — main traversal (normal motion) + console log
// boot → menu → tutorial → menu (cascade catch) → arena → pause → resume → menu
// ===========================================================================
const A = await newPage();
await A.page.goto('http://localhost:5173/');
await A.page.locator('#game').waitFor({ state: 'visible' });

// 1. menu settled (cascade complete, chips, grain/vignette).
await A.page.locator('[data-ui="menu"]').waitFor({ state: 'visible' });
await A.page.waitForTimeout(1700);
await saveShot(A.page, 'menu');

// 2. tutorial: TUTORIAL chip + START → step panel visible.
await A.page.locator('[data-ui="menu-mode-tutorial"]').click();
await A.page.locator('[data-ui="menu-start"]').click();
await A.page.locator('[data-ui="tutorial"]').waitFor({ state: 'visible' });
await A.page.locator('[data-ui="tutorial-step"]').waitFor({ state: 'visible' });
await A.page.waitForTimeout(900); // panel cascade settle
await saveShot(A.page, 'tutorial-step');

// 3. tutorial → menu: blur auto-pauses (Esc in tutorial skips to arena), then
//    pause-menu returns to the menu.
await A.page.evaluate(() => window.dispatchEvent(new Event('blur')));
await A.page.locator('[data-ui="pause"]').waitFor({ state: 'visible' });
await A.page.locator('[data-ui="pause-menu"]').click();

// 4. menu-cascade: the show() replays the entrance cascade — catch it live.
await captureCascade(A.page, 'menu-cascade');
await A.page.waitForTimeout(1300); // settle for the run through menu

// 5. arena: ARENA chip + START → HUD, wave 1 of 3, wolves closing in.
await A.page.locator('[data-ui="menu-mode-arena"]').click();
await A.page.locator('[data-ui="menu-start"]').click();
const hud = A.page.locator('[data-ui="hud"]');
await hud.waitFor({ state: 'visible' });
await A.page.locator('[data-ui="hud-wave"] .lg-hud-wave-main').filter({ hasText: 'Wave 1 of 3' }).waitFor({ state: 'visible' });
await A.page.waitForTimeout(1500); // wolves visible mid-approach, HUD settled
await saveShot(A.page, 'arena-combat');

// 6. pause: Escape → frost scrim + material panel, cascade settled, Resume focused.
await A.page.keyboard.press('Escape');
await A.page.locator('[data-ui="pause"]').waitFor({ state: 'visible' });
await A.page.waitForTimeout(1300);
await saveShot(A.page, 'pause');

// 7. resume (Enter — Resume is focused), then Escape → pause-menu → menu.
await A.page.keyboard.press('Enter');
await A.page.locator('[data-ui="pause"]').waitFor({ state: 'hidden' });
await A.page.keyboard.press('Escape');
await A.page.locator('[data-ui="pause"]').waitFor({ state: 'visible' });
await A.page.locator('[data-ui="pause-menu"]').click();
await A.page.locator('[data-ui="menu"]').waitFor({ state: 'visible' });

writeFileSync(`${OUT}/console-traversal.log`, A.sink.join('\n') + '\n');
log(`RUN A traversal console: ${A.sink.length} messages, ${errorsIn(A.sink).length} errors`);
await A.ctx.close();

// ===========================================================================
// RUN B — results (normal motion, ?debug=god kill loop)
// ===========================================================================
const B = await newPage();
await B.page.goto('http://localhost:5173/?debug=god');
await B.page.locator('[data-ui="menu"]').waitFor({ state: 'visible' });
await B.page.locator('[data-ui="menu-start"]').click();
await B.page.locator('[data-ui="hud"]').waitFor({ state: 'visible' });
await driveToResults(B.page, 'arena-wave-clear');
await B.page.locator('[data-ui="results-retry"]').waitFor({ state: 'visible' });
const resultsRetryFocused = await B.page.locator('[data-ui="results-retry"]').evaluate((el) => el === document.activeElement);
log(`results retry focused: ${resultsRetryFocused}`);
await B.page.waitForTimeout(1400); // grade stamp settle
await saveShot(B.page, 'results');
writeFileSync(`${OUT}/console-results-run.log`, B.sink.join('\n') + '\n');
log(`RUN B console: ${B.sink.length} messages, ${errorsIn(B.sink).length} errors`);
await B.ctx.close();

// ===========================================================================
// RUN C — death (normal motion, idle player + point-blank wolf)
// ===========================================================================
const C = await newPage();
await C.page.goto('http://localhost:5173/');
await C.page.locator('[data-ui="menu"]').waitFor({ state: 'visible' });
await C.page.locator('[data-ui="menu-start"]').click();
await C.page.locator('[data-ui="hud"]').waitFor({ state: 'visible' });
await driveToDeath(C.page);
await C.page.locator('[data-ui="death-retry"]').waitFor({ state: 'visible' });
const deathRetryFocused = await C.page.locator('[data-ui="death-retry"]').evaluate((el) => el === document.activeElement);
log(`death retry focused: ${deathRetryFocused}`);
await C.page.waitForTimeout(1400); // title glow + tracking settle
await saveShot(C.page, 'death');
writeFileSync(`${OUT}/console-death-run.log`, C.sink.join('\n') + '\n');
log(`RUN C console: ${C.sink.length} messages, ${errorsIn(C.sink).length} errors`);
await C.ctx.close();

// ===========================================================================
// RUN D/E/F — reduced-motion subset (emulateMedia reducedMotion: 'reduce')
// ===========================================================================
async function reducedPage() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const sink = [];
  page.on('console', (msg) => sink.push(`${msg.type()}\t${msg.text()}`));
  page.on('pageerror', (err) => sink.push(`pageerror\t${err.message}`));
  return { ctx, page, sink };
}

const D = await reducedPage();
await D.page.goto('http://localhost:5173/');
await D.page.locator('[data-ui="menu"]').waitFor({ state: 'visible' });
await D.page.waitForTimeout(700); // reduced cascade = single simultaneous fade
await saveShot(D.page, 'rm-menu');
await D.page.locator('[data-ui="menu-start"]').click();
await D.page.locator('[data-ui="hud"]').waitFor({ state: 'visible' });
await D.page.waitForTimeout(1500);
await saveShot(D.page, 'rm-arena-combat');
await D.page.keyboard.press('Escape');
await D.page.locator('[data-ui="pause"]').waitFor({ state: 'visible' });
await D.page.waitForTimeout(500);
await saveShot(D.page, 'rm-pause');
writeFileSync(`${OUT}/console-reduced-run.log`, D.sink.join('\n') + '\n');
log(`RUN D console: ${D.sink.length} messages, ${errorsIn(D.sink).length} errors`);
await D.ctx.close();

const E = await reducedPage();
await E.page.goto('http://localhost:5173/?debug=god');
await E.page.locator('[data-ui="menu"]').waitFor({ state: 'visible' });
await E.page.locator('[data-ui="menu-start"]').click();
await E.page.locator('[data-ui="hud"]').waitFor({ state: 'visible' });
await driveToResults(E.page);
await E.page.locator('[data-ui="results-retry"]').waitFor({ state: 'visible' });
await E.page.waitForTimeout(1200);
await saveShot(E.page, 'rm-results');
writeFileSync(`${OUT}/console-reduced-results.log`, E.sink.join('\n') + '\n');
log(`RUN E console: ${E.sink.length} messages, ${errorsIn(E.sink).length} errors`);
await E.ctx.close();

const F = await reducedPage();
await F.page.goto('http://localhost:5173/');
await F.page.locator('[data-ui="menu"]').waitFor({ state: 'visible' });
await F.page.locator('[data-ui="menu-start"]').click();
await F.page.locator('[data-ui="hud"]').waitFor({ state: 'visible' });
await driveToDeath(F.page);
await F.page.locator('[data-ui="death-retry"]').waitFor({ state: 'visible' });
await F.page.waitForTimeout(1200);
await saveShot(F.page, 'rm-death');
writeFileSync(`${OUT}/console-reduced-death.log`, F.sink.join('\n') + '\n');
log(`RUN F console: ${F.sink.length} messages, ${errorsIn(F.sink).length} errors`);
await F.ctx.close();

await browser.close();
log('DONE');
