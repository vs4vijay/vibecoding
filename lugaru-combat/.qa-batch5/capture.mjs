// Throwaway QA capture for ui-ux-overhaul batch 5 (task 5.1): score popups.
// Runs a god-mode tutorial + arena drive against the dev server on :5173 and
// captures popup screenshots plus the #lg-popups DOM node-count bound.
// Start the dev server first: rtk bun run dev  (then: bun .qa-batch5/capture.mjs)
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const OUT = new URL('.', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(20_000);

const log = (...a) => console.log('[qa]', ...a);

// ---- helpers (Node side) ----------------------------------------------------

async function popupTexts() {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('.lg-popup'))
      .filter((el) => el.style.display !== 'none' && el.textContent)
      .map((el) => el.textContent),
  );
}

/** Poll until at least one popup is on screen, then screenshot immediately. */
async function shotWhenPopup(name, timeoutMs = 10_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const texts = await popupTexts();
    if (texts.length > 0) {
      await page.screenshot({ path: `${OUT}${name}.png` });
      log(`screenshot ${name}.png — popups visible:`, texts);
      return texts;
    }
    await page.waitForTimeout(50);
  }
  log(`WARNING: no popup appeared within ${timeoutMs}ms for ${name}`);
  return [];
}

/**
 * Teleport the player to `dist` meters in FRONT of fighter `id` (along the
 * target's facing) and face the target. Front placement keeps the target's
 * "facing me" true so close-range attacks resolve as punches instead of the
 * higher-priority stealth-kill row (which side/rear placement would trigger
 * against unaware dummies).
 */
async function alignInFrontOf(id, dist) {
  await page.evaluate(
    ([fid, d]) => {
      const H = window.__lugaru.game.devHandles;
      const p = H.playerSim.state;
      const t = H.world.fighters.find((f) => f.id === fid);
      if (!t) return;
      // faced direction = (-sin h, -cos h)
      p.pos.x = t.pos.x - Math.sin(t.heading) * d;
      p.pos.z = t.pos.z - Math.cos(t.heading) * d;
      p.heading = Math.atan2(-(t.pos.x - p.pos.x), -(t.pos.z - p.pos.z));
    },
    [id, dist],
  );
}

/** Teleport the player `dist` meters BEHIND fighter `id` and face it. */
async function alignBehindOf(id, dist) {
  await page.evaluate(
    ([fid, d]) => {
      const H = window.__lugaru.game.devHandles;
      const p = H.playerSim.state;
      const t = H.world.fighters.find((f) => f.id === fid);
      if (!t) return;
      p.pos.x = t.pos.x + Math.sin(t.heading) * d;
      p.pos.z = t.pos.z + Math.cos(t.heading) * d;
      p.heading = Math.atan2(-(t.pos.x - p.pos.x), -(t.pos.z - p.pos.z));
    },
    [id, dist],
  );
}

async function mouseTap(holdMs = 60) {
  await page.evaluate((hold) => {
    const canvas = document.getElementById('game');
    // bubbles: true is REQUIRED — InputManager listens for mouseup on
    // window, and a non-bubbling synthetic event never releases the button
    // (pressed.attack would never re-arm after the first tap).
    canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    setTimeout(
      () => canvas.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true })),
      hold,
    );
  }, holdMs);
}

async function hint() {
  return page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('.lg-hint')).filter(
      (e) => !e.classList.contains('hidden') && e.offsetParent !== null,
    );
    return els.length ? (els[els.length - 1].textContent ?? '') : '';
  });
}

async function waitForHintIncludes(substr, timeoutMs = 15_000) {
  try {
    await page.waitForFunction(
      (s) => {
        const els = Array.from(document.querySelectorAll('.lg-hint')).filter(
          (e) => !e.classList.contains('hidden') && e.offsetParent !== null,
        );
        const text = els.length ? (els[els.length - 1].textContent ?? '') : '';
        return text.includes(s);
      },
      substr,
      { timeout: timeoutMs },
    );
    return true;
  } catch {
    log(`WARNING: hint never included "${substr}" — hint is now:`, await hint());
    return false;
  }
}

// ---- boot --------------------------------------------------------------------

await page.goto('http://localhost:5173/?debug=god');
await page.waitForFunction(() => window.__lugaru?.game);

// DOM node-count sampler: #lg-popups children + total nodes, every 100ms.
await page.evaluate(() => {
  window.__popupSample = { maxChildren: 0, maxNodes: 0, samples: 0 };
  const t = setInterval(() => {
    const layer = document.getElementById('lg-popups');
    if (!layer) return;
    const nodes = layer.querySelectorAll('*').length + 1;
    window.__popupSample.maxChildren = Math.max(window.__popupSample.maxChildren, layer.children.length);
    window.__popupSample.maxNodes = Math.max(window.__popupSample.maxNodes, nodes);
    window.__popupSample.samples++;
  }, 100);
  window.__popupStop = () => clearInterval(t);
});

await page.locator('.lg-btn:has-text("Tutorial")').click();
await waitForHintIncludes('Move to the marker');

// movement → teleport to the marker
await page.evaluate(() => {
  const p = window.__lugaru.game.devHandles.playerSim.state;
  p.pos.x = 5;
  p.pos.z = 0;
});
await waitForHintIncludes('punch');

// ---- step: punch ×3 → ×1/×2/×3 COMBO popups at the dummy ---------------------
// NOTE: prefix matching — 'includes("punch")' would also match the reversal
// step's hint ("Reverse the attacker's punch…").
for (let i = 0; i < 12 && (await hint()).startsWith('Land 3 punches'); i++) {
  await alignInFrontOf('tut_dummy', 1.0);
  await page.waitForTimeout(140);
  await mouseTap();
  await page.waitForTimeout(430);
  if (i === 1) await shotWhenPopup('shot-tutorial-combo', 3000);
}
log('punch step done — popups:', await popupTexts());

// ---- step: reversal → REVERSAL +30 -------------------------------------------
if (await waitForHintIncludes('Reverse the attacker', 8000)) {
  // Position player in front of the scripted attacker, then run a rAF loop
  // that face-tracks + Shift-taps the first startup frame.
  await page.evaluate(() => {
    const H = window.__lugaru.game.devHandles;
    const p = H.playerSim.state;
    const a = H.world.fighters.find((f) => f.id === 'tut_attacker');
    if (a) {
      // stand in front of the attacker (it faces us when scripted)
      p.pos.x = a.pos.x - Math.sin(a.heading) * 1.05;
      p.pos.z = a.pos.z - Math.cos(a.heading) * 1.05;
    }
    window.__revBase = H.playerSim.reversalStats.successes;
    const tick = () => {
      const H2 = window.__lugaru.game.devHandles;
      const pl = H2.playerSim.state;
      const at = H2.world.fighters.find((f) => f.id === 'tut_attacker');
      if (at) {
        const dx = at.pos.x - pl.pos.x;
        const dz = at.pos.z - pl.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 1.15) {
          pl.pos.x = at.pos.x - (dx / d) * 1.05;
          pl.pos.z = at.pos.z - (dz / d) * 1.05;
        }
        pl.heading = Math.atan2(-dx, -dz);
        if (at.phase.t !== 'startup') window.__revTapped = false;
        // Tap INSIDE the reversal window (punch window is 48..200ms from
        // move start — a first-frame tap fires before `from` and whiffs).
        if (
          at.phase.t === 'startup' &&
          at.moveElapsedMs >= 60 &&
          at.moveElapsedMs <= 160 &&
          !window.__revTapped
        ) {
          window.__revTapped = true;
          document.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' }));
          setTimeout(() => document.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft' })), 60);
        }
      }
      if (H2.playerSim.reversalStats.successes > window.__revBase) return; // reversed
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const reversed = await page
    .waitForFunction(
      () => window.__lugaru.game.devHandles.playerSim.reversalStats.successes > window.__revBase,
      null,
      { timeout: 25_000 },
    )
    .then(() => true)
    .catch(() => false);
  log(
    'reversal landed:',
    reversed,
    '— stats:',
    await page.evaluate(() => window.__lugaru.game.devHandles.playerSim.reversalStats),
  );
  if (reversed) await shotWhenPopup('shot-reversal', 4000);
}

// ---- step: legCannon → LEG CANNON +100 + combo popup at the dummy ------------
if (await waitForHintIncludes('eg cannon', 8000)) {
  const legCannonAttempt = () =>
    page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const H = window.__lugaru.game.devHandles;
      const p = H.playerSim.state;
      const key = (code, down) =>
        document.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
      for (let attempt = 0; attempt < 3; attempt++) {
        const d = H.world.fighters.find((f) => f.id === 'tut_dummy');
        if (!d) return 'no-dummy';
        // wait out any self-knockdown from a previous whiff
        for (let i = 0; i < 60 && p.phase.t !== 'idle'; i++) await sleep(60);
        // 5 m runway, dummy ahead
        p.pos.x = d.pos.x - Math.sin(d.heading) * 5.0;
        p.pos.z = d.pos.z - Math.cos(d.heading) * 5.0;
        p.heading = Math.atan2(-(d.pos.x - p.pos.x), -(d.pos.z - p.pos.z));
        key('KeyW', true);
        let pressed = false;
        for (let i = 0; i < 90; i++) {
          await sleep(30);
          const dist = Math.hypot(d.pos.x - p.pos.x, d.pos.z - p.pos.z);
          const spd = Math.hypot(H.playerSim.horizontalVelX, H.playerSim.horizontalVelZ);
          // press near the 2.6 m gate: the lunge covers ~2 m during
          // startup+active, so pressing too deep flies PAST the dummy
          if (spd >= 3.5 && dist <= 2.6 && dist >= 2.35) {
            key('Space', true);
            setTimeout(() => key('Space', false), 110);
            pressed = true;
            break;
          }
        }
        key('KeyW', false);
        if (!pressed) continue;
        // watch for the move to fire and land
        let sawMove = false;
        for (let i = 0; i < 20; i++) {
          await sleep(50);
          if (p.currentMove?.id === 'legCannon') sawMove = true;
          const d2 = H.world.fighters.find((f) => f.id === 'tut_dummy');
          if (d2 && d2.hp < 160) return sawMove ? 'hit' : 'hit-without-move';
        }
        if (sawMove) return 'fired-whiffed';
        return 'jump-only';
      }
      return 'exhausted';
    });
  log('legCannon attempt 1:', await legCannonAttempt());
  await page.waitForTimeout(700);
  await shotWhenPopup('shot-legcannon', 4000);
  log('legCannon attempt 1 — popups:', await popupTexts());
  if (!(await hint()).startsWith('Crouch by the knife')) {
    log('legCannon attempt 2:', await legCannonAttempt());
    await page.waitForTimeout(700);
    log('legCannon attempt 2 — popups:', await popupTexts());
  }
}

// ---- step: knife → pickup + throw (step completion only) ----------------------
if (await waitForHintIncludes('Crouch by the knife', 8000)) {
  const pickedUp = await page.evaluate(() => {
    const H = window.__lugaru.game.devHandles;
    const p = H.playerSim.state;
    if (!H.drops) return false;
    const probe = { id: 0, weaponClass: 'knife', pos: { x: 0, y: 0, z: 0 } };
    const found = H.drops.nearestInto(p.pos, 60, probe);
    if (!found) return false;
    p.pos.x = probe.pos.x;
    p.pos.z = probe.pos.z;
    p.heading = 0;
    return true;
  });
  log('teleported to knife drop:', pickedUp);
  if (pickedUp) {
    // Hold Shift ≥ CONTEXT_CROUCH_PICKUP_MS (250ms) while crouching → pickup.
    await page.evaluate(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' }));
      setTimeout(() => document.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft' })), 450);
    });
    await page.waitForTimeout(700);
    log('weapon after crouch-hold:', await page.evaluate(() => window.__lugaru.game.devHandles.playerSim.state.weapon));
    // Throw: quick second Shift tap while crouched (retry patterns).
    for (let i = 0; i < 6; i++) {
      if (!(await hint()).includes('knife')) break;
      await page.evaluate(() => {
        const tap = (delay, hold) => {
          setTimeout(() => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' })), delay);
          setTimeout(() => document.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft' })), delay + hold);
        };
        tap(0, 420); // re-crouch
        tap(500, 90); // quick tap while crouched → throw
      });
      await page.waitForTimeout(900);
    }
    log('weapon after throw attempts:', await page.evaluate(() => window.__lugaru.game.devHandles.playerSim.state.weapon));
  }
}

// ---- step: stealth → STEALTH KILL +100 ----------------------------------------
// Spine crusher (35 dmg) instant-kills only below 30 hp, so punch the sleeper
// down first, then take the rear-cone stealth window.
if (await waitForHintIncludes('Sneak behind', 8000)) {
  const softenRows = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const H = window.__lugaru.game.devHandles;
    const p = H.playerSim.state;
    const canvas = document.getElementById('game');
    const rows = [];
    for (let i = 0; i < 24; i++) {
      const s = H.world.fighters.find((f) => f.id === 'tut_sleeper');
      if (!s || s.hp <= 25 || s.phase.t === 'ko') break;
      // wait out any self-knockdown (the leg-cannon whiff leaves the player
      // downed — mash jump so the fighter gets back up, then wait for idle)
      for (let k = 0; k < 50 && (p.stance === 'downed' || p.phase.t !== 'idle'); k++) {
        if (p.stance === 'downed' || p.phase.t === 'downed') {
          document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
          setTimeout(() => document.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })), 70);
        }
        await sleep(60);
      }
      // front placement (sleeper heading 0 faces -Z → stand at +Z side… but
      // compute it from the live heading)
      p.pos.x = s.pos.x - Math.sin(s.heading) * 0.9;
      p.pos.z = s.pos.z - Math.cos(s.heading) * 0.9;
      p.heading = Math.atan2(-(s.pos.x - p.pos.x), -(s.pos.z - p.pos.z));
      await sleep(130);
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
      setTimeout(() => canvas.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true })), 60);
      await sleep(430);
      rows.push({
        i,
        php: s.hp,
        move: p.currentMove?.id ?? null,
        stance: p.stance,
        sphase: s.phase.t,
      });
      if (s.phase.t === 'ko') break;
    }
    return rows;
  });
  log('soften rows:', JSON.stringify(softenRows));
  await alignBehindOf('tut_sleeper', 0.9);
  await page.waitForTimeout(150);
  await mouseTap();
  await page.waitForTimeout(500);
  await shotWhenPopup('shot-stealth', 4000);
  log('stealth attempt — popups:', await popupTexts());
}

// ---- arena → multi-KO popups ---------------------------------------------------
// Guarantee arena mode even if a tutorial step flaked: startArena restarts
// wave 1 cleanly (fresh ledger; popups cleared with it).
await page.evaluate(() => window.__lugaru.game.devHandles.startArena());
await page.waitForFunction(
  () => window.__lugaru.game.devHandles.enemies.length > 0,
  null,
  { timeout: 15_000 },
).catch(() => log('WARNING: arena enemies not detected'));

// God-mode one-hit KOs: teleport each enemy right in front of the player and
// punch. Everything in-page so cadence beats the 2.5 s combo window. Note:
// re-read devHandles.enemies on EVERY find — startWave() reassigns the array
// (the stale-boot-snapshot gotcha).
const arenaRows = await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const H = window.__lugaru.game.devHandles;
  const p = H.playerSim.state;
  const canvas = document.getElementById('game');
  const rows = [];
  for (let i = 0; i < 40; i++) {
    // wait for a living enemy (waves spawn after the 3 s clear banner)
    let es = null;
    for (let k = 0; k < 150; k++) {
      const e = window.__lugaru.game.devHandles.enemies.find(
        (en) => en.sim.state.phase.t !== 'ko',
      );
      if (e) {
        es = e.sim.state;
        break;
      }
      await sleep(100);
    }
    if (!es) break;
    // enemy right in front of the player, player facing it
    p.heading = Math.PI; // forwardXZ(π) = (0, +1) → faces the +Z placement
    es.pos.x = p.pos.x;
    es.pos.z = p.pos.z + 0.95;
    // Alert the enemy so the attack resolves as a PUNCH, not the stealth-kill
    // row (freshly spawned patrols are unaware; a spine-crusher hit survives
    // and god-mode then KOs it without any score event → no popup).
    es.alerted = true;
    for (let k = 0; k < 30 && (p.phase.t !== 'idle' || p.stance === 'downed'); k++) await sleep(40);
    // PIN the enemy in the punch arc while the strike resolves — its brain
    // would otherwise walk it out of range during startup frames.
    const pin = setInterval(() => {
      es.pos.x = p.pos.x;
      es.pos.z = p.pos.z + 0.95;
    }, 30);
    canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    setTimeout(() => canvas.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true })), 60);
    await sleep(500);
    clearInterval(pin);
    const pops = Array.from(document.querySelectorAll('.lg-popup'))
      .filter((el) => el.style.display !== 'none')
      .map((el) => el.textContent);
    rows.push({ i, enemy: es.id, ko: es.phase.t === 'ko', popups: pops });
    if (rows.length >= 6) break; // leave popups alive for the screenshot
  }
  return rows;
});
log('arena rows:', JSON.stringify(arenaRows));
// last punch's popup is still inside its 1.2 s lifetime here
await shotWhenPopup('shot-arena-multi', 2000);

// ---- node-count bound ----------------------------------------------------------
const sample = await page.evaluate(() => {
  window.__popupStop();
  return window.__popupSample;
});
log('popup layer node-count:', JSON.stringify(sample));

// Structural invariant: pool created once — 12 children + the layer, never more.
const structure = await page.evaluate(() => {
  const layer = document.getElementById('lg-popups');
  return {
    children: layer?.children.length ?? -1,
    totalNodes: layer ? layer.querySelectorAll('*').length + 1 : -1,
  };
});
log('popup layer structure:', JSON.stringify(structure));

const ok = sample.maxChildren <= 12 && structure.children === 12 && structure.totalNodes === 13;
log(ok ? 'PASS: DOM node count bounded by pool size' : 'FAIL: DOM growth beyond pool size');

await page.screenshot({ path: `${OUT}shot-final.png` });
await browser.close();
log('done');
