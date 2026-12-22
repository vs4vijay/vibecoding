// Group 5.2 — part 4: full championship loop tail. Races 1-4 with the fast
// autopilot, asserting every results show enters via .card-enter (no hard
// cuts), then podium entrance (steps stagger + crown) and the return to the
// title (card entrance + vignette) — the loop title→results→podium→title.
async (page) => {
  const shot = "/Volumes/Main/GitHub/vibecoding/tank-racer/.qa/aaa-ui-overhaul/group5/";
  await page.goto("http://localhost:7443/");
  await page.evaluate(() => localStorage.clear()); // drop stale persisted series
  await page.reload();
  await page.evaluate(() => {
    window.__qa5 = { auto: true, resultsShows: 0, err: null };
    window.__auto = setInterval(() => {
      const st = window.__qa5;
      try {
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
          st.idx = ((st.idx ?? best) + 100) % pts.length;
          const pt = pts[st.idx];
          const nxt = pts[(st.idx + 3) % pts.length];
          p.position.x = pt.x;
          p.position.z = pt.z;
          if (p.velocity.set) p.velocity.set(0, 0, 0);
          p.heading = Math.atan2(nxt.x - pt.x, nxt.z - pt.z);
        }
        // count fresh results-card entrances (card-enter replay per show)
        const rc = document.querySelector("#screen-results .results-card");
        if (rc && rc.className.includes("card-enter") && !st.rcSeen) {
          st.resultsShows++;
          st.rcSeen = true;
        }
        if (!rc) st.rcSeen = false;
      } catch (e) {
        st.err = String(e);
      }
    }, 100);
  });
  await page.keyboard.press("KeyV");
  await page.keyboard.press("Enter");
  // races 1..4: results → Enter → next; after race 4 → podium
  for (let r = 1; r <= 4; r++) {
    await page.waitForFunction(
      () => window.__tankracerWorld?.phase === "results",
      null,
      { timeout: 180000 },
    );
    await page.waitForTimeout(150);
    if (r === 4) {
      await page.screenshot({ path: shot + "28-results-race4.png" });
      break;
    }
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Enter"); // results 4 → podium
  await page.waitForFunction(
    () => window.__tankracerWorld?.phase === "podium",
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(40);
  await page.screenshot({ path: shot + "31-podium-entrance-a.png" });
  await page.waitForTimeout(300);
  await page.screenshot({ path: shot + "32-podium-entrance-b.png" });
  const podiumInfo = await page.evaluate(() => {
    const card = document.querySelector("#screen-podium .podium-card");
    const steps = [...document.querySelectorAll(".podium-step")];
    const crown = document.querySelector(".podium-crown");
    return {
      cardCls: card?.className,
      cardAnim: card && getComputedStyle(card).animationName,
      stepAnims: steps.map(
        (s) =>
          getComputedStyle(s).animationName +
          "@" +
          getComputedStyle(s).animationDelay,
      ),
      crownAnim: crown && getComputedStyle(crown).animationName,
      stepAnimsRunning: steps.flatMap((s) =>
        s.getAnimations().map((a) => a.animationName),
      ),
    };
  });
  await page.keyboard.press("Enter"); // podium → title
  await page.waitForFunction(
    () => window.__tankracerWorld?.phase === "title",
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(60);
  await page.screenshot({ path: shot + "33-title-return.png" });
  const titleInfo = await page.evaluate(() => {
    const card = document.querySelector("#screen-title .title-card");
    const screens = document.getElementById("screens");
    const vig = screens && getComputedStyle(screens, "::after");
    return {
      cardCls: card?.className,
      cardAnim: card && getComputedStyle(card).animationName,
      vignetteClass: screens?.className,
      vignetteAnim: vig?.animationName,
      vignetteAnimDuration: vig?.animationDuration,
    };
  });
  const out = await page.evaluate(() => {
    clearInterval(window.__auto);
    return {
      resultsShows: window.__qa5.resultsShows,
      err: window.__qa5.err,
      phase: window.__tankracerWorld.phase,
    };
  });
  return JSON.stringify({ podiumInfo, titleInfo, ...out }, null, 1);
}
