// Group 5.2 — part 2: wrong-way (early, mid-lap-1) + clear, pause entrance,
// results entrance. Same autopilot as 52a but the interval body is wrapped in
// try/catch and stores the last error, so a mid-run throw can't silently kill
// sampling. Wrong-way is triggered physics-true: heading flipped 180° + W
// throttle (keyboard reverse is unreachable in 1P — readPlayerInput Math.maxes
// the idle-0 touch/gamepad throttles) + backward re-centering.
async (page) => {
  const shot = "/Volumes/Main/GitHub/vibecoding/tank-racer/.qa/aaa-ui-overhaul/group5/";
  await page.goto("http://localhost:7443/");
  await page.evaluate(() => {
    window.__qa3 = {
      auto: true,
      autoDir: 1,
      bannerEpisodes: [],
      wrongwaySamples: [],
      lastWwKey: "",
      resultsSamples: [],
      resultsT0: 0,
      lastErr: null,
      ticks: 0,
    };
    window.__auto = setInterval(() => {
      const st = window.__qa3;
      try {
        st.ticks++;
        const w = window.__tankracerWorld;
        if (!w || !w.track) return;
        if (st.auto && (w.phase === "race" || w.phase === "countdown")) {
          const p = w.player;
          const pts = w.track.table.points;
          let best = 0;
          let bd = Infinity;
          for (let i = 0; i < pts.length; i++) {
            const dx = pts[i].x - p.position.x;
            const dz = pts[i].z - p.position.z;
            const d = dx * dx + dz * dz;
            if (d < bd) {
              bd = d;
              best = i;
            }
          }
          st.idx =
            ((st.idx ?? best) + st.autoDir * 40 + pts.length * 2) % pts.length;
          const pt = pts[st.idx];
          const nxt =
            pts[(st.idx + 3 * st.autoDir + pts.length * 2) % pts.length];
          p.position.x = pt.x;
          p.position.z = pt.z;
          if (p.velocity.set) p.velocity.set(0, 0, 0);
          p.heading = Math.atan2(nxt.x - pt.x, nxt.z - pt.z);
        }
        // banner: episode on fresh .show; opacity sampled every tick while the
        // episode is open (until opacity settles back at 0)
        const b = document.getElementById("screen-banner");
        if (b) {
          const fresh = b.getAnimations().length > 0;
          const last = st.bannerEpisodes[st.bannerEpisodes.length - 1];
          if (fresh && (!last || last.text !== b.textContent)) {
            const cs = getComputedStyle(b);
            st.bannerEpisodes.push({
              text: b.textContent,
              clipPath: cs.clipPath.slice(0, 40),
              color: cs.color,
              curve: [parseFloat(getComputedStyle(b).opacity).toFixed(2)],
            });
          } else if (last && last.text === b.textContent) {
            const op = parseFloat(getComputedStyle(b).opacity).toFixed(2);
            if (last.curve.length === 0 || last.curve[last.curve.length - 1] !== op) {
              last.curve.push(op);
            }
            if (!fresh && op === 0) st.bannerEpisodes.done = true;
          }
        }
        // wrong-way: record class/visibility changes + opacity strobe values
        const ww = document.querySelector(".hud-wrongway");
        if (ww) {
          const cs = getComputedStyle(ww);
          const key = ww.className + "|" + cs.visibility;
          if (key !== st.lastWwKey) {
            st.lastWwKey = key;
            st.wrongwaySamples.push({
              t: st.ticks,
              cls: ww.className,
              visibility: cs.visibility,
              opacity: cs.opacity,
              clip: cs.clipPath.slice(0, 40),
            });
          } else if (
            ww.classList.contains("active") &&
            (st.wrongwaySamples.length < 2 ||
              st.wrongwaySamples[st.wrongwaySamples.length - 1].opacity !==
                cs.opacity)
          ) {
            st.wrongwaySamples.push({ t: st.ticks, opacity: cs.opacity });
          }
        }
        // results entrance samples while the overlay exists
        const rc = document.querySelector("#screen-results .results-card");
        if (rc) {
          const cs = getComputedStyle(rc);
          if (st.resultsSamples.length < 30) {
            st.resultsSamples.push({
              t: Math.round(
                performance.now() - (st.resultsT0 ?? performance.now()),
              ),
              anim: cs.animationName,
              opacity: +cs.opacity.toFixed(2),
              transform: cs.transform,
            });
          }
        } else {
          st.resultsT0 = performance.now();
        }
      } catch (e) {
        st.lastErr = String(e);
      }
    }, 130);
  });
  await page.keyboard.press("KeyV");
  await page.keyboard.press("Enter");
  // --- WRONG WAY early (mid-lap 1): flip + W + backward re-centering ---
  await page.waitForFunction(
    () => window.__tankracerWorld?.phase === "race",
    null,
    { timeout: 30000 },
  );
  await page.evaluate(() => {
    window.__qa3.autoDir = -1;
    const p = window.__tankracerWorld.player;
    p.heading = p.heading + Math.PI;
  });
  await page.keyboard.down("KeyW");
  await page.waitForFunction(
    () => document.querySelector(".hud-wrongway")?.classList.contains("active"),
    null,
    { timeout: 60000 },
  );
  for (let i = 0; i < 5; i++) {
    await page.screenshot({ path: shot + `23-wrongway-flash-${i + 1}.png` });
    await page.waitForTimeout(170);
  }
  await page.keyboard.up("KeyW");
  // --- clear: forward again; 0.4s of forward spline-t disarms ---
  await page.evaluate(() => {
    window.__qa3.autoDir = 1;
  });
  await page.waitForFunction(
    () => !document.querySelector(".hud-wrongway")?.classList.contains("active"),
    null,
    { timeout: 45000 },
  );
  const disarmOut = await page.evaluate(() => ({
    wwSamples: window.__qa3.wrongwaySamples,
    lastKey: window.__qa3.lastWwKey,
  }));
  // --- pause: card must enter via playCardEnter ---
  await page.keyboard.press("KeyP");
  await page.waitForFunction(
    () => document.getElementById("screen-paused") !== null,
    null,
    { timeout: 10000 },
  );
  await page.evaluate(() => (window.__qa3.auto = false));
  const pauseInfo = await page.evaluate(() => {
    const card = document.querySelector("#screen-paused .results-card");
    if (!card) return null;
    const h2 = card.querySelector("h2");
    return {
      cardCls: card.className,
      cardAnim: getComputedStyle(card).animationName,
      h2Anim: getComputedStyle(h2).animationName,
      cardAnims: card.getAnimations().map((a) => a.animationName),
      childAnims: h2.getAnimations().map((a) => a.animationName),
    };
  });
  await page.screenshot({ path: shot + "24-pause-entrance.png" });
  // resume + pause again to prove the entrance replays (re-pause never
  // hard-cuts)
  await page.keyboard.press("KeyP");
  await page.waitForFunction(
    () => window.__tankracerWorld.phase === "race",
    null,
    { timeout: 10000 },
  );
  await page.keyboard.press("KeyP");
  await page.waitForFunction(
    () => document.getElementById("screen-paused") !== null,
    null,
    { timeout: 10000 },
  );
  const rePauseInfo = await page.evaluate(() => ({
    cardCls: document.querySelector("#screen-paused .results-card")?.className,
    anims: document
      .querySelector("#screen-paused .results-card")
      ?.getAnimations()
      .map((a) => a.animationName),
  }));
  await page.keyboard.press("KeyP"); // resume for the race finish
  await page.waitForFunction(
    () => window.__tankracerWorld.phase === "race",
    null,
    { timeout: 10000 },
  );
  // --- finish the race (2 laps left, ~20-30s) ---
  await page.evaluate(() => (window.__qa3.auto = true));
  await page.waitForFunction(
    () => window.__tankracerWorld.phase === "results",
    null,
    { timeout: 150000 },
  );
  await page.waitForTimeout(40);
  await page.screenshot({ path: shot + "25-results-entrance-a.png" });
  await page.waitForTimeout(220);
  await page.screenshot({ path: shot + "26-results-entrance-b.png" });
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot + "27-results-settled.png" });
  const out = await page.evaluate(() => {
    const st = window.__qa3;
    clearInterval(window.__auto);
    return {
      bannerEpisodes: st.bannerEpisodes,
      wrongwaySamples: st.wrongwaySamples,
      resultsSamples: st.resultsSamples,
      lastErr: st.lastErr,
      ticks: st.ticks,
      phase: window.__tankracerWorld.phase,
    };
  });
  return JSON.stringify({ ...disarmOut, pauseInfo, rePauseInfo, ...out }, null, 1);
}
