// Group 5.2 — part 3: results-card entrance samples (slide-up + fade proof)
// via a fast single race (autopilot +100 pts/tick). Fixed opacity parsing —
// computed opacity is a string; parseFloat before toFixed.
async (page) => {
  const shot = "/Volumes/Main/GitHub/vibecoding/tank-racer/.qa/aaa-ui-overhaul/group5/";
  await page.goto("http://localhost:7443/");
  await page.evaluate(() => {
    window.__qa4 = { auto: true, samples: [], t0: 0, err: null };
    window.__auto = setInterval(() => {
      const st = window.__qa4;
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
        const rc = document.querySelector("#screen-results .results-card");
        if (rc) {
          const cs = getComputedStyle(rc);
          if (st.samples.length < 30) {
            st.samples.push({
              t: Math.round(performance.now() - (st.t0 || performance.now())),
              anim: cs.animationName,
              opacity: parseFloat(cs.opacity).toFixed(2),
              transform: cs.transform,
              cls: rc.className,
            });
          }
        } else {
          st.t0 = performance.now();
        }
      } catch (e) {
        st.err = String(e);
      }
    }, 100);
  });
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () => window.__tankracerWorld?.phase === "results",
    null,
    { timeout: 180000 },
  );
  await page.waitForTimeout(40);
  await page.screenshot({ path: shot + "25-results-entrance-a.png" });
  await page.waitForTimeout(220);
  await page.screenshot({ path: shot + "26-results-entrance-b.png" });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: shot + "27-results-settled.png" });
  const out = await page.evaluate(() => {
    const st = window.__qa4;
    clearInterval(window.__auto);
    return { samples: st.samples, err: st.err };
  });
  return JSON.stringify(out, null, 1);
}
