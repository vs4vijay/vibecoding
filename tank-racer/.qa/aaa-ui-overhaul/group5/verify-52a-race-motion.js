// Group 5.2 — part 1: in-race motion. Championship mode; autopilot teleports
// the player along track.table.points (40 pts/tick, zero velocity, re-centered
// every tick). Verifies: FINAL LAP banner restyle + auto-fade curve, WRONG WAY
// restyle + flash-while-active (triggered physics-true: heading flipped 180° +
// W throttle + backward re-centering, so the spline-t detector arms naturally —
// keyboard reverse is unreachable in 1P because readPlayerInput Math.maxes the
// idle-0 touch/gamepad throttles), pause card staggered entrance
// (playCardEnter), results card entrance samples (slide-up + fade).
async (page) => {
  const shot = "/Volumes/Main/GitHub/vibecoding/tank-racer/.qa/aaa-ui-overhaul/group5/";
  await page.goto("http://localhost:7443/");
  await page.evaluate(() => {
    window.__qa2 = {
      auto: true,
      autoDir: 1,
      bannerEpisodes: [],
      wrongwaySamples: [],
      lastWwKey: "",
      resultsSamples: [],
      resultsT0: 0,
    };
    window.__auto = setInterval(() => {
      const w = window.__tankracerWorld;
      const st = window.__qa2;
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
        const nxt = pts[(st.idx + 3 * st.autoDir + pts.length * 2) % pts.length];
        p.position.x = pt.x;
        p.position.z = pt.z;
        if (p.velocity.set) p.velocity.set(0, 0, 0);
        p.heading = Math.atan2(nxt.x - pt.x, nxt.z - pt.z);
      }
      // banner fade curve: record while a fresh .show animation runs
      const b = document.getElementById("screen-banner");
      if (b && b.getAnimations().length > 0) {
        const last = st.bannerEpisodes[st.bannerEpisodes.length - 1];
        if (!last || last.text !== b.textContent) {
          const cs = getComputedStyle(b);
          st.bannerEpisodes.push({
            text: b.textContent,
            t: performance.now(),
            clipPath: cs.clipPath.slice(0, 60),
            background: cs.backgroundImage.slice(0, 90),
            color: cs.color,
            boxShadow: cs.boxShadow.slice(0, 70),
            curve: [],
          });
        } else if (last.curve.length < 40) {
          last.curve.push(+getComputedStyle(b).opacity.toFixed(2));
        }
      }
      // wrong-way flash: class changes + opacity strobe samples while active
      const ww = document.querySelector(".hud-wrongway");
      if (ww) {
        const cs = getComputedStyle(ww);
        const key = ww.className + "|" + cs.visibility;
        if (key !== st.lastWwKey) {
          st.lastWwKey = key;
          st.wrongwaySamples.push({
            t: Math.round(performance.now()),
            cls: ww.className,
            visibility: cs.visibility,
            opacity: cs.opacity,
            clipPath: cs.clipPath.slice(0, 60),
            background: cs.backgroundImage.slice(0, 90),
          });
        } else if (
          ww.classList.contains("active") &&
          (st.wrongwaySamples.length === 0 ||
            st.wrongwaySamples[st.wrongwaySamples.length - 1].opacity !==
              cs.opacity)
        ) {
          st.wrongwaySamples.push({
            t: Math.round(performance.now()),
            opacity: cs.opacity,
          });
        }
      }
      // results entrance samples while the overlay exists
      const rc = document.querySelector("#screen-results .results-card");
      if (rc) {
        const cs = getComputedStyle(rc);
        st.resultsSamples.push({
          t: Math.round(performance.now() - (st.resultsT0 ?? performance.now())),
          anim: cs.animationName,
          opacity: +cs.opacity.toFixed(2),
          transform: cs.transform,
          cls: rc.className,
        });
      } else {
        st.resultsT0 = performance.now();
      }
    }, 130);
  });
  // championship mode ON, start race 1
  await page.keyboard.press("KeyV");
  const champOn = await page.evaluate(
    () => document.getElementById("screen-champ-select")?.textContent,
  );
  await page.keyboard.press("Enter");
  // --- FINAL LAP banner (fires when lap 3 starts, ~2 autopilot laps in) ---
  await page.waitForFunction(
    () => {
      const b = document.getElementById("screen-banner");
      return b && b.textContent === "FINAL LAP" && b.getAnimations().length > 0;
    },
    null,
    { timeout: 90000 },
  );
  await page.screenshot({ path: shot + "21-banner-final-lap.png" });
  const finalLapInfo = await page.evaluate(() => ({
    lap: window.__tankracerWorld.racers?.[0]?.progress?.lap,
  }));
  await page.waitForTimeout(220);
  await page.screenshot({ path: shot + "22-banner-final-lap-b.png" });
  // --- WRONG WAY: flip heading 180°, hold W, re-center backwards (physics
  // runs for real — only the line is corrected) so t decreases for >0.6s ---
  await page.evaluate(() => {
    window.__qa2.autoDir = -1;
    const p = window.__tankracerWorld.player;
    p.heading = p.heading + Math.PI; // face back down the road
  });
  await page.keyboard.down("KeyW"); // real throttle — merged-input quirk makes S-reverse unreachable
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
  // clear: forward autopilot again (0.4s of forward t disarms)
  await page.evaluate(() => {
    window.__qa2.autoDir = 1;
  });
  await page.waitForFunction(
    () => !document.querySelector(".hud-wrongway")?.classList.contains("active"),
    null,
    { timeout: 30000 },
  );
  const wrongwayArmedClass = await page.evaluate(
    () => window.__qa2.lastWwKey,
  );
  // --- pause: card must enter via playCardEnter (card-enter + child stagger) ---
  await page.keyboard.press("KeyP"); // pause (sim freezes; auto idles too)
  await page.waitForFunction(
    () => document.getElementById("screen-paused") !== null,
    null,
    { timeout: 10000 },
  );
  await page.evaluate(() => (window.__qa2.auto = false));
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
  await page.keyboard.press("KeyP"); // resume
  await page.waitForFunction(
    () => window.__tankracerWorld.phase === "race",
    null,
    { timeout: 10000 },
  );
  // --- resume autopilot, finish the race ---
  await page.evaluate(() => (window.__qa2.auto = true));
  await page.waitForFunction(
    () => window.__tankracerWorld.phase === "results",
    null,
    { timeout: 120000 },
  );
  await page.waitForTimeout(50);
  await page.screenshot({ path: shot + "25-results-entrance-a.png" });
  await page.waitForTimeout(250);
  await page.screenshot({ path: shot + "26-results-entrance-b.png" });
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot + "27-results-settled.png" });
  const resultsInfo = await page.evaluate(() => {
    const st = window.__qa2;
    clearInterval(window.__auto);
    return {
      bannerEpisodes: st.bannerEpisodes,
      wrongwaySamples: st.wrongwaySamples,
      wrongwayArmedClass,
      pauseInfo,
      resultsSamples: st.resultsSamples.slice(0, 24),
      phase: window.__tankracerWorld.phase,
    };
  });
  return JSON.stringify({ champOn, finalLapInfo, ...resultsInfo }, null, 1);
}
