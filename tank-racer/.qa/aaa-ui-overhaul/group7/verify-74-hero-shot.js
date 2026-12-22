// Group 7.4 — refresh public/screenshot.png (README hero image).
// Same role as the old shot: 1280x800 mid-race HUD on DUST BOWL, player tank
// on the road with AI rivals in view. Composition: autopilot to mid-race,
// then re-seat the player just behind the leading AI on the straightest
// spline stretch, hold real W throttle so the speed plaque reads a racing
// number, and shoot straight to public/screenshot.png.
async (page) => {
  const OUT = "/Volumes/Main/GitHub/vibecoding/tank-racer/public/screenshot.png";
  const TMP = "/Volumes/Main/GitHub/vibecoding/tank-racer/.qa/aaa-ui-overhaul/group7/74-hero-shot-";
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("http://localhost:7443/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.__tankracerWorld?.phase === "title");

  // Autopilot to get the race going and spread the field.
  await page.evaluate(() => {
    window.__g7 = { idx: null };
    window.__g7auto = setInterval(() => {
      const w = window.__tankracerWorld;
      if (w.phase !== "race" && w.phase !== "countdown") return;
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
      const idx = ((window.__g7.idx ?? best) + 40 + pts.length * 2) % pts.length;
      window.__g7.idx = idx;
      const pt = pts[idx];
      const nxt = pts[(idx + 3 + pts.length * 2) % pts.length];
      p.position.x = pt.x;
      p.position.z = pt.z;
      if (p.velocity.set) p.velocity.set(0, 0, 0);
      p.heading = Math.atan2(nxt.x - pt.x, nxt.z - pt.z);
    }, 110);
  });

  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__tankracerWorld.phase === "race", null, {
    timeout: 30000,
  });
  await page.waitForFunction(() => window.__tankracerWorld.raceTime > 6, null, {
    timeout: 30000,
  });

  // Compose the hero moment.
  await page.evaluate(() => {
    clearInterval(window.__g7auto);
    const w = window.__tankracerWorld;
    const p = w.player;
    const pts = w.track.table.points;
    const N = pts.length;
    const nearest = (x, z) => {
      let bi = 0;
      let bd = Infinity;
      for (let i = 0; i < N; i++) {
        const dx = pts[i].x - x;
        const dz = pts[i].z - z;
        const d = dx * dx + dz * dz;
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
      return bi;
    };
    // straightest stretch: minimal direction change over +-8 samples
    let bestIdx = 0;
    let bestScore = Infinity;
    const sub = (a, b) => ({ x: b.x - a.x, z: b.z - a.z });
    const norm = (v) => Math.hypot(v.x, v.z) || 1;
    for (let i = 0; i < N; i += 4) {
      const a = sub(pts[(i - 8 + N) % N], pts[i]);
      const b = sub(pts[i], pts[(i + 8) % N]);
      const dot =
        (a.x * b.x + a.z * b.z) / (norm(a) * norm(b));
      const dev = 1 - dot;
      if (dev < bestScore) {
        bestScore = dev;
        bestIdx = i;
      }
    }
    // leader AI (best race progress among non-player racers)
    const ais = w.racers.filter((r) => r.tank !== p);
    const leader = ais.reduce((a, b) =>
      b.progress.raceProgress > a.progress.raceProgress ? b : a,
    );
    const li = nearest(leader.tank.position.x, leader.tank.position.z);
    // seat the player a hair behind the straight's midpoint, facing down it,
    // offset laterally toward the road centre right behind the leader
    const seat = pts[(li + 2 + N) % N];
    p.position.x = seat.x;
    p.position.z = seat.z;
    p.position.y = leader.tank.position.y;
    const ahead = pts[(li + 6 + N) % N];
    p.heading = Math.atan2(ahead.x - seat.x, ahead.z - seat.z);
    if (p.velocity.set) p.velocity.set(0, 0, 0);
  });

  // Real throttle for a live speed readout, let the chase camera settle.
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(900);
  await page.screenshot({ path: TMP + "a.png" });
  await page.waitForTimeout(700);
  await page.screenshot({ path: TMP + "b.png" });
  await page.waitForTimeout(700);
  await page.screenshot({ path: TMP + "c.png" });
  await page.keyboard.up("KeyW");

  const live = await page.evaluate(() => ({
    speed: document.querySelector(".hud-speed-value")?.textContent,
    lap: document.querySelector(".hud-lap")?.textContent,
    pos: document.querySelector(".hud-pos")?.textContent,
  }));
  // Pick best frame and write the hero image (a = first, b/c = settled).
  return JSON.stringify({ live });
}
