// Group 7.2 — cross-platform font check, TITLE screen (desktop + 390x844).
// State A: system stack as shipped (macOS Chromium should resolve DIN Alternate
// — proven via document.fonts.check + canvas measured-width parity between the
// shipped stack and explicit "DIN Alternate", vs plain sans-serif).
// State B: devtools-override equivalent — inject `* { font-family: sans-serif
// !important }` and re-assert the same layout contract. No overflow (per-element
// containment inside the title card; NOT document scrollWidth — the callout
// shine pseudo inflates it by design) and no pairwise text overlap.
async (page) => {
  const DIR = "/Volumes/Main/GitHub/vibecoding/tank-racer/.qa/aaa-ui-overhaul/group7/";
  const report = {};
  await page.goto("http://localhost:7443/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.__tankracerWorld?.phase === "title");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(2000); // let entrance animations settle

  const geo = () =>
    page.evaluate(() => {
      const card = document.querySelector("#screen-title .title-card");
      const cr = card?.getBoundingClientRect();
      const textEls = card
        ? [...card.querySelectorAll("h1, h2, h3, p, div, span, button")].filter(
            (el) => el.textContent.trim().length > 0 && el.children.length === 0,
          )
        : [];
      const contained = textEls.filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.width === 0 ||
          (r.x >= cr.x - 2 &&
            r.y >= cr.y - 2 &&
            r.x + r.width <= cr.x + cr.width + 2 &&
            r.y + r.height <= cr.y + cr.height + 2)
        );
      }).length;
      // leaf text nodes must not horizontally overflow themselves
      const selfOverflow = textEls.filter((el) => {
        const cs = getComputedStyle(el);
        if (cs.whiteSpace === "nowrap" || cs.overflow === "hidden" || el.className.includes("callout"))
          return el.scrollWidth > el.clientWidth + 1;
        return false;
      }).length;
      // pairwise leaf overlap among siblings in the same column flow
      let overlaps = 0;
      const overlapPairs = [];
      for (let i = 0; i < textEls.length; i++) {
        for (let j = i + 1; j < textEls.length; j++) {
          const a = textEls[i].getBoundingClientRect();
          const b = textEls[j].getBoundingClientRect();
          const ix = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
          const iy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
          // only count real occlusion: >4px intersection in both axes
          if (ix > 4 && iy > 4) {
            overlaps++;
            if (overlapPairs.length < 6)
              overlapPairs.push([textEls[i].className, textEls[j].className, ix, iy]);
          }
        }
      }
      const h1 = document.querySelector("#screen-title h1");
      return {
        cardRect: cr ? { x: cr.x, y: cr.y, w: cr.width, h: cr.height } : null,
        leafCount: textEls.length,
        containedCount: contained,
        selfOverflowCount: selfOverflow,
        overlapPairs,
        h1Font: h1 ? getComputedStyle(h1).fontFamily : null,
      };
    });

  const faceProbe = () =>
    page.evaluate(() => {
      const c = document.createElement("canvas").getContext("2d");
      const txt = "TANK RACER 0000";
      c.font = '700 100px "DIN Alternate"';
      const wDin = c.measureText(txt).width;
      c.font = '700 100px sans-serif';
      const wSans = c.measureText(txt).width;
      c.font =
        '700 100px "Bahnschrift", "DIN Alternate", "Franklin Gothic Medium", "Roboto Condensed", "Arial Narrow", system-ui, sans-serif';
      const wStack = c.measureText(txt).width;
      return {
        dinAlternateAvailable: document.fonts.check('700 32px "DIN Alternate"'),
        bahnschriftAvailable: document.fonts.check('700 32px "Bahnschrift"'),
        wDin: +wDin.toFixed(1),
        wStack: +wStack.toFixed(1),
        wSans: +wSans.toFixed(1),
        stackMatchesDin: Math.abs(wStack - wDin) < 0.5,
        stackMatchesSans: Math.abs(wStack - wSans) < 0.5,
      };
    });

  // --- State A: shipped stack (macOS) ---
  report.din = {};
  report.din.desktopFace = await faceProbe();
  report.din.desktop = await geo();
  await page.screenshot({ path: DIR + "72-title-din-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  report.din.phone = await geo();
  await page.screenshot({ path: DIR + "72-title-din-phone.png" });

  // --- State B: forced generic fallback (devtools override equivalent) ---
  await page.addStyleTag({
    content: "* { font-family: sans-serif !important; }",
  });
  await page.waitForTimeout(300);
  report.sans = {};
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(600);
  report.sans.desktop = await geo();
  report.sans.desktopFace = await faceProbe();
  await page.screenshot({ path: DIR + "72-title-sans-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  report.sans.phone = await geo();
  await page.screenshot({ path: DIR + "72-title-sans-phone.png" });

  return JSON.stringify(report, null, 1);
}
