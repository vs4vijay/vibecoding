// Group 7.1 — full-circuit sweep for one track (TRACK_INDEX below).
// Autopilot recipe from groups 1-6: teleport player along track.table.points
// (40 pts/tick, zero velocity, re-centered, heading to next point). Runs
// countdown -> 3 laps -> results; screenshots mid-race HUD + results card;
// collects console messages (clean = no errors, no NEW warnings beyond the
// pre-existing three.js PCFSoftShadowMap deprecation).

async (page) => {
  const TRACK_INDEX = 2;
  const SLUG = "glacier-loop";
  const DIR = "/Volumes/Main/GitHub/vibecoding/tank-racer/.qa/aaa-ui-overhaul/group7/";
  await page.setViewportSize({ width: 1280, height: 800 });
  const consoleMsgs = [];
  page.on("console", (m) =>
    consoleMsgs.push({ type: m.type(), text: m.text().slice(0, 200) }),
  );
  page.on("pageerror", (e) =>
    consoleMsgs.push({ type: "pageerror", text: String(e).slice(0, 200) }),
  );

  await page.goto("http://localhost:7443/");
  // Clear persisted series/track/tank so every run starts from defaults.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.__tankracerWorld?.phase === "title");

  // Select the target track (ArrowRight cycles; default after clear = index 0).
  for (let k = 0; k < TRACK_INDEX; k++) {
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(150);
  }
  const trackName = await page.evaluate(
    () => document.getElementById("screen-track-name")?.textContent ?? "",
  );

  // Autopilot interval (page-side; survives for the whole run).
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
      const idx =
        ((window.__g7.idx ?? best) + 40 + pts.length * 2) % pts.length;
      window.__g7.idx = idx;
      const pt = pts[idx];
      const nxt = pts[(idx + 3 + pts.length * 2) % pts.length];
      p.position.x = pt.x;
      p.position.z = pt.z;
      if (p.velocity.set) p.velocity.set(0, 0, 0);
      p.heading = Math.atan2(nxt.x - pt.x, nxt.z - pt.z);
    }, 110);
  });

  await page.keyboard.press("Enter"); // title -> countdown
  await page.waitForFunction(
    () => window.__tankracerWorld.phase === "race",
    null,
    { timeout: 30000 },
  );

  // Let the race settle a few seconds so speed/lap readouts are live.
  await page.waitForFunction(
    () => window.__tankracerWorld.raceTime > 4,
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(400);

  // Mid-race state + geometric HUD assertions.
  const hud = await page.evaluate(() => {
    const w = window.__tankracerWorld;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const vis = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        rect: { x: r.x, y: r.y, w: r.width, h: r.height },
        inViewport:
          r.width > 0 &&
          r.height > 0 &&
          r.x >= -1 &&
          r.y >= -1 &&
          r.x + r.width <= vw + 1 &&
          r.y + r.height <= vh + 1,
        display: cs.display,
        visibility: cs.visibility,
      };
    };
    const speedEl = document.querySelector(".hud-speed");
    const lapEl = document.querySelector(".hud-lap");
    const posEl = document.querySelector(".hud-pos-plaque");
    const healthFill = document.querySelector(".hud-health-fill");
    const health = document.querySelector(".hud-health");
    const vignette = document.querySelector(".hud-vignette");
    const overlap = (a, b) => {
      if (!a || !b) return false;
      const r1 = a.getBoundingClientRect();
      const r2 = b.getBoundingClientRect();
      return !(
        r1.x + r1.width <= r2.x ||
        r2.x + r2.width <= r1.x ||
        r1.y + r1.height <= r2.y ||
        r2.y + r2.height <= r1.y
      );
    };
    const speed = document.querySelector(".hud-speed-value");
    return {
      lap: w.racers[0]?.progress?.lap,
      playerPosition: w.playerPosition,
      lapText: lapEl?.textContent,
      speedText: speed?.textContent,
      speed: vis(speedEl),
      lapBox: vis(lapEl),
      posBox: vis(posEl),
      healthBox: vis(health),
      healthFillWidthPct:
        healthFill && health
          ? +(
              (parseFloat(getComputedStyle(healthFill).width) /
                parseFloat(getComputedStyle(health).width)) *
              100
            ).toFixed(1)
          : null,
      healthNotchBg: (() => {
        const n = document.querySelector(".hud-health-notches");
        return n ? getComputedStyle(n).backgroundImage.slice(0, 70) : null;
      })(),
      vignette: vignette
        ? {
            exists: true,
            cls: vignette.className,
            opacity: getComputedStyle(vignette).opacity,
          }
        : { exists: false },
      speedLapOverlap: overlap(speedEl, lapEl),
      speedPosOverlap: overlap(speedEl, posEl),
      lapPosOverlap: overlap(lapEl, posEl),
    };
  });
  await page.screenshot({ path: DIR + `71-hud-${SLUG}.png` });

  // Drive to the finish (3 laps). Headless ~1-3fps: generous timeout.
  await page.waitForFunction(
    () => window.__tankracerWorld.phase === "results",
    null,
    { timeout: 300000 },
  );
  await page.evaluate(() => clearInterval(window.__g7auto));
  await page.waitForTimeout(1400); // let the entrance stagger settle
  await page.screenshot({ path: DIR + `71-results-${SLUG}.png` });

  const results = await page.evaluate(() => {
    const card = document.querySelector("#screen-results .results-card");
    const rows = card ? [...card.querySelectorAll(".result-row")] : [];
    return {
      phase: window.__tankracerWorld.phase,
      cardExists: !!card,
      cardCls: card?.className,
      rowCount: rows.length,
      playerRows: rows.filter((r) => r.className.includes("player")).map((r) => r.className),
      winnerRow: rows.find((r) => r.className.includes("winner"))?.className ?? null,
      stripeCount: rows.filter((r) => r.className.includes("stripe")).length,
      callouts: [...(card?.querySelectorAll(".callout") ?? [])].map((c) => c.textContent),
      standingsOrder: window.__tankracerWorld.standings.map((r) => r.tank.name ?? "?"),
    };
  });

  // Console cleanliness: allow only the pre-existing PCFSoftShadowMap warning.
  const unexpected = consoleMsgs.filter((m) => {
    if (m.type === "error" || m.type === "pageerror") return true;
    if (m.type === "warning")
      return !m.text.includes("PCFSoftShadowMap") && !m.text.includes("THREE.WebGLRenderer");
    return false;
  });

  return JSON.stringify(
    { trackName, hud, results, consoleCount: consoleMsgs.length, unexpected },
    null,
    1,
  );
}
