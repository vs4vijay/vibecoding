// Group 7.2 — cross-platform font check, RACE HUD (desktop + 390x844).
// Runs a DUST BOWL race with the group-1..6 autopilot, then asserts the HUD
// layout contract in both font states (shipped stack / forced `sans-serif`):
// every widget inside the viewport, zero pairwise overlap between HUD
// blocks, no nowrap leaf overflowing its own box, and lapText correct.
async (page) => {
  const DIR = "/Volumes/Main/GitHub/vibecoding/tank-racer/.qa/aaa-ui-overhaul/group7/";
  const report = {};
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("http://localhost:7443/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.__tankracerWorld?.phase === "title");

  // Autopilot (same recipe as 7.1).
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
  await page.waitForFunction(() => window.__tankracerWorld.raceTime > 4, null, {
    timeout: 30000,
  });
  await page.waitForTimeout(400);

  const geo = () =>
    page.evaluate(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const sel = [
        ".hud-speed",
        ".hud-lap",
        ".hud-pos-plaque",
        ".hud-health",
        ".hud-power",
        ".hud-score",
        "#hud-minimap",
      ];
      const blocks = sel
        .map((s) => document.querySelector(s))
        .filter(Boolean)
        .filter((el) => getComputedStyle(el).display !== "none");
      const r = (el) => el.getBoundingClientRect();
      const outOfViewport = blocks
        .filter((el) => {
          const b = r(el);
          return b.width === 0 || b.x < -1 || b.y < -1 || b.x + b.width > vw + 1 || b.y + b.height > vh + 1;
        })
        .map((el) => el.className);
      const overlaps = [];
      for (let i = 0; i < blocks.length; i++) {
        for (let j = i + 1; j < blocks.length; j++) {
          const a = r(blocks[i]);
          const b = r(blocks[j]);
          const ix = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
          const iy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
          if (ix > 2 && iy > 2) overlaps.push([blocks[i].className, blocks[j].className, +ix.toFixed(1), +iy.toFixed(1)]);
        }
      }
      // nowrap/value leaves must not overflow their own boxes
      const leaves = blocks.flatMap((b) => [...b.querySelectorAll("*")]).filter((el) => {
        if (el.children.length > 0) return false;
        const cs = getComputedStyle(el);
        return cs.whiteSpace === "nowrap" || el.className.includes("value") || el.className.includes("hud-lap");
      });
      const selfOverflow = leaves
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.className);
      const lapEl = document.querySelector(".hud-lap");
      return {
        vw,
        vh,
        blockCount: blocks.length,
        outOfViewport,
        overlaps,
        selfOverflow,
        lapText: lapEl?.textContent,
        fontSample: lapEl ? getComputedStyle(lapEl).fontFamily.slice(0, 80) : null,
      };
    });

  // --- State A: shipped stack (DIN Alternate on macOS) ---
  report.din = {};
  report.din.desktop = await geo();
  await page.screenshot({ path: DIR + "72-race-hud-din-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  report.din.phone = await geo();
  await page.screenshot({ path: DIR + "72-race-hud-din-phone.png" });

  // --- State B: forced generic fallback ---
  await page.addStyleTag({ content: "* { font-family: sans-serif !important; }" });
  await page.waitForTimeout(300);
  report.sans = {};
  report.sans.phone = await geo();
  await page.screenshot({ path: DIR + "72-race-hud-sans-phone.png" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(600);
  report.sans.desktop = await geo();
  await page.screenshot({ path: DIR + "72-race-hud-sans-desktop.png" });

  await page.evaluate(() => clearInterval(window.__g7auto));
  report.phaseAtEnd = await page.evaluate(() => window.__tankracerWorld.phase);
  return JSON.stringify(report, null, 1);
}
