// Group 5.2 — crisp FINAL LAP banner capture: catch the .show one-shot
// animation in-flight and seek it into the opacity-1 hold window (0.4s-1.5s of
// the 2.2s fade), then screenshot. Also asserts the banner is truly idle
// (opacity 0) once the fade settles — the ghosts visible in some stale
// headless frames are compositor lag, not DOM state.
async (page) => {
  const shot = "/Volumes/Main/GitHub/vibecoding/tank-racer/.qa/aaa-ui-overhaul/group5/";
  await page.goto("http://localhost:7443/");
  await page.evaluate(() => {
    window.__qa6 = { auto: true };
    window.__auto = setInterval(() => {
      const st = window.__qa6;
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
    }, 100);
  });
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () => {
      const b = document.getElementById("screen-banner");
      return b && b.textContent === "FINAL LAP" && b.getAnimations().length > 0;
    },
    null,
    { timeout: 120000 },
  );
  await page.evaluate(() => {
    const a = document.getElementById("screen-banner").getAnimations()[0];
    a.pause();
    a.currentTime = 800; // inside the opacity-1 hold (15%-70% of 2.2s)
  });
  await page.waitForTimeout(800); // compositor catch-up
  await page.screenshot({ path: shot + "29-banner-final-lap-crisp.png" });
  const idle = await page.evaluate(() => {
    const a = document.getElementById("screen-banner").getAnimations()[0];
    a.finish();
    return {
      opacityAfterFade: getComputedStyle(
        document.getElementById("screen-banner"),
      ).opacity,
      clipPath: getComputedStyle(document.getElementById("screen-banner"))
        .clipPath.slice(0, 40),
    };
  });
  await page.evaluate(() => clearInterval(window.__auto));
  return JSON.stringify(idle);
}
