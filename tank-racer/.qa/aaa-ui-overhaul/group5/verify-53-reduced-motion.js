// Group 5.3 — whole-change reduced-motion audit. Emulates
// prefers-reduced-motion: reduce and walks title → countdown → race → results
// → podium, asserting every animation the change added (entrances, punch-in,
// sweeps, glow motion, vignette) plus the flagged pre-existing strobes runs
// opacity-only (no transform/filter/visibility in the applied keyframes).
// The audit helper is installed in-page (window.__audit) — functions defined
// in Node don't serialize into page.evaluate.
async (page) => {
  const shot = "/Volumes/Main/GitHub/vibecoding/tank-racer/.qa/aaa-ui-overhaul/group5/";
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("http://localhost:7443/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.evaluate(() => {
    window.__audit = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      const anims = el.getAnimations().map((a) => {
        let kf = null;
        try {
          kf = a.effect.getKeyframes().map((k) => ({
            offset: k.offset,
            opacity: k.opacity,
            transform: k.transform,
            filter: k.filter,
            visibility: k.visibility,
          }));
        } catch {}
        return { name: a.animationName, kf };
      });
      return { anim: cs.animationName, dur: cs.animationDuration, anims };
    };
    window.__qa7 = {
      auto: true,
      autoDir: 1,
      hudPops: [],
      banner: null,
      ww: null,
      err: null,
    };
    window.__auto = setInterval(() => {
      const st = window.__qa7;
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
          st.idx =
            ((st.idx ?? best) + st.autoDir * 90 + pts.length * 2) % pts.length;
          const pt = pts[st.idx];
          const nxt =
            pts[(st.idx + 3 * st.autoDir + pts.length * 2) % pts.length];
          p.position.x = pt.x;
          p.position.z = pt.z;
          if (p.velocity.set) p.velocity.set(0, 0, 0);
          p.heading = Math.atan2(nxt.x - pt.x, nxt.z - pt.z);
        }
        for (const sel of [
          ".hud-lap.flash",
          ".hud-pos.pulse",
          ".hud-lap-pop.show",
          ".hud-pos-chip.show",
          ".hud-vignette.low",
          ".hud-vignette.flash",
        ]) {
          const el = document.querySelector(sel);
          if (el && !st.hudPops.some((x) => x.sel === sel)) {
            st.hudPops.push({
              sel,
              anim: getComputedStyle(el).animationName,
              dur: getComputedStyle(el).animationDuration,
            });
          }
        }
        const b = document.getElementById("screen-banner");
        if (b && b.getAnimations().length > 0 && !st.banner) {
          st.banner = {
            text: b.textContent,
            anim: getComputedStyle(b).animationName,
            dur: getComputedStyle(b).animationDuration,
            anims: b.getAnimations().map((a) => {
              let kf = null;
              try {
                kf = a.effect.getKeyframes().map((k) => ({
                  offset: k.offset,
                  opacity: k.opacity,
                  transform: k.transform,
                  filter: k.filter,
                }));
              } catch {}
              return { name: a.animationName, kf };
            }),
          };
        }
        const ww = document.querySelector(".hud-wrongway.active");
        if (ww && !st.ww) {
          const a = ww.getAnimations()[0];
          let kf = null;
          try {
            kf = a.effect.getKeyframes().map((k) => ({
              offset: k.offset,
              opacity: k.opacity,
              transform: k.transform,
              visibility: k.visibility,
            }));
          } catch {}
          st.ww = {
            anim: getComputedStyle(ww).animationName,
            anims: [{ name: a?.animationName, kf }],
          };
        }
      } catch (e) {
        st.err = String(e);
      }
    }, 100);
  });

  // --- TITLE -----------------------------------------------------------------
  await page.waitForFunction(
    () => document.querySelector("#screen-title .title-card") !== null,
    null,
    { timeout: 20000 },
  );
  await page.waitForTimeout(250);
  await page.screenshot({ path: shot + "41-reduced-title.png" });
  const titleAudit = await page.evaluate(() => ({
    card: window.__audit(document.querySelector("#screen-title .title-card")),
    child: window.__audit(
      document.querySelector("#screen-title .title-card > .subtitle"),
    ),
    press: window.__audit(document.querySelector("#screen-title .press")),
    vignettePseudo: (() => {
      const s = getComputedStyle(document.getElementById("screens"), "::after");
      return { anim: s.animationName, opacity: s.opacity };
    })(),
    selectionRow: (() => {
      const s = getComputedStyle(document.querySelector(".track-select"));
      return { anim: s.animationName, transitionDur: s.transitionDuration };
    })(),
  }));

  // --- COUNTDOWN ---------------------------------------------------------------
  await page.keyboard.press("KeyV"); // championship → podium reachable later
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () => document.getElementById("screen-countdown")?.textContent === "3",
    null,
    { timeout: 20000 },
  );
  const popAudit = await page.evaluate(() => ({
    pop: window.__audit(document.getElementById("screen-countdown")),
  }));
  await page.waitForFunction(
    () => document.getElementById("screen-countdown")?.textContent === "GO!",
    null,
    { timeout: 20000 },
  );
  const goAudit = await page.evaluate(() => ({
    go: window.__audit(document.getElementById("screen-countdown")),
    goColor: getComputedStyle(document.getElementById("screen-countdown"))
      .color,
  }));
  await page.screenshot({ path: shot + "42-reduced-countdown-go.png" });

  // --- RACE --------------------------------------------------------------------
  await page.waitForFunction(
    () => window.__tankracerWorld?.phase === "race",
    null,
    { timeout: 30000 },
  );
  // force low HP for the vignette pulse (hud.setLowHp reads hp per frame)
  await page.evaluate(() => {
    window.__tankracerWorld.player.hp = 1;
  });
  // wrong-way: flip + W + backward re-centering (physics-true trigger)
  await page.evaluate(() => {
    window.__qa7.autoDir = -1;
    const p = window.__tankracerWorld.player;
    p.heading = p.heading + Math.PI;
  });
  await page.keyboard.down("KeyW");
  await page.waitForFunction(
    () => document.querySelector(".hud-wrongway")?.classList.contains("active"),
    null,
    { timeout: 60000 },
  );
  await page.keyboard.up("KeyW");
  await page.screenshot({ path: shot + "43-reduced-wrongway-vignette.png" });
  await page.evaluate(() => {
    window.__qa7.autoDir = 1;
  });
  // race to results (banner fires naturally at lap 3)
  await page.waitForFunction(
    () => window.__tankracerWorld?.phase === "results",
    null,
    { timeout: 180000 },
  );
  await page.waitForTimeout(60);
  await page.screenshot({ path: shot + "44-reduced-results.png" });
  const resultsAudit = await page.evaluate(() => ({
    card: window.__audit(document.querySelector("#screen-results .results-card")),
    row: window.__audit(document.querySelector("#screen-results .result-row")),
    press: window.__audit(document.querySelector("#screen-results .press")),
    calloutSweep: (() => {
      const c = document.querySelector("#screen-results .callout");
      if (!c) return null;
      const s = getComputedStyle(c, "::after");
      return {
        anim: s.animationName,
        opacity: s.opacity,
        running: c.getAnimations({ pseudoElement: "::after" }).length,
      };
    })(),
  }));
  const raceAudit = await page.evaluate(() => ({
    hudPops: window.__qa7.hudPops,
    banner: window.__qa7.banner,
    ww: window.__qa7.ww,
    err: window.__qa7.err,
  }));

  // --- races 2-4 → PODIUM ------------------------------------------------------
  for (let r = 2; r <= 4; r++) {
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      () => window.__tankracerWorld?.phase === "results",
      null,
      { timeout: 180000 },
    );
  }
  await page.keyboard.press("Enter"); // results 4 → podium
  await page.waitForFunction(
    () => window.__tankracerWorld?.phase === "podium",
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(60);
  await page.screenshot({ path: shot + "45-reduced-podium.png" });
  const podiumAudit = await page.evaluate(() => ({
    card: window.__audit(document.querySelector("#screen-podium .podium-card")),
    step: window.__audit(document.querySelector(".podium-step")),
    crown: window.__audit(document.querySelector(".podium-crown")),
  }));

  const phase = await page.evaluate(() => {
    clearInterval(window.__auto);
    return window.__tankracerWorld.phase;
  });
  return JSON.stringify(
    { titleAudit, popAudit, goAudit, raceAudit, resultsAudit, podiumAudit, phase },
    null,
    1,
  );
}
