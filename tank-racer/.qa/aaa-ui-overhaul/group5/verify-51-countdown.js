// Group 5.1 — countdown punch-in verification.
// Samples #screen-countdown every 100ms from Enter press through GO + race
// start: label change timestamps (schedule vs COUNTDOWN_STEP=0.8s), the one-shot
// class idiom (.pop/.go), applied keyframes (scale 1.6->1 + blur->0), GO gold
// treatment, and input unlock (velocity stays 0 while W is held during the
// countdown, engages after phase flips to race).
async (page) => {
  await page.goto("http://localhost:7443/");
  await page.evaluate(() => {
    const w = window.__tankracerWorld;
    w && (window.__qa = { samples: [], t0: performance.now() });
    const el = () => document.getElementById("screen-countdown");
    window.__qaTimer = setInterval(() => {
      const e = el();
      if (!e) return;
      const anims = e.getAnimations().map((a) => {
        let kf = null;
        try {
          kf = a.effect.getKeyframes().map((k) => ({
            offset: k.offset,
            transform: k.transform,
            filter: k.filter,
          }));
        } catch {}
        return {
          name: a.animationName,
          duration: a.effect.getTiming().duration,
          kf,
        };
      });
      const cs = getComputedStyle(e);
      const p = window.__tankracerWorld.player;
      window.__qa.samples.push({
        t: Math.round(performance.now() - window.__qa.t0),
        text: e.textContent,
        phase: window.__tankracerWorld.phase,
        cls: e.className,
        color: cs.color,
        textShadow: cs.textShadow.slice(0, 60),
        anims,
        vel: +p.velocity.length().toFixed(2),
        maxVel: Math.max(window.__qa.maxVel ?? 0, p.velocity.length()),
      });
    }, 100);
    // track max velocity once the race phase begins (W held the whole time)
    window.__qa.velPoll = setInterval(() => {
      const p = window.__tankracerWorld.player;
      if (window.__tankracerWorld.phase === "race") {
        window.__qa.maxRaceVel = Math.max(
          window.__qa.maxRaceVel ?? 0,
          p.velocity.length(),
        );
      }
    }, 80);
  });
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () => document.getElementById("screen-countdown")?.textContent === "3",
    null,
    { timeout: 15000 },
  );
  await page.screenshot({ path: ".qa/aaa-ui-overhaul/group5/11-countdown-3.png" });
  await page.waitForFunction(
    () => document.getElementById("screen-countdown")?.textContent === "2",
    null,
    { timeout: 15000 },
  );
  await page.screenshot({ path: ".qa/aaa-ui-overhaul/group5/12-countdown-2.png" });
  await page.keyboard.down("KeyW"); // hold W mid-countdown — input must stay locked
  await page.waitForFunction(
    () => document.getElementById("screen-countdown")?.textContent === "1",
    null,
    { timeout: 15000 },
  );
  await page.screenshot({ path: ".qa/aaa-ui-overhaul/group5/13-countdown-1.png" });
  await page.waitForFunction(
    () => document.getElementById("screen-countdown")?.textContent === "GO!",
    null,
    { timeout: 15000 },
  );
  await page.screenshot({ path: ".qa/aaa-ui-overhaul/group5/14-countdown-go.png" });
  await page.waitForFunction(
    () => window.__tankracerWorld.phase === "race",
    null,
    { timeout: 15000 },
  );
  // W is already held from mid-countdown — velocity must engage only now.
  await page.waitForTimeout(3000);
  await page.keyboard.up("KeyW");
  await page.screenshot({ path: ".qa/aaa-ui-overhaul/group5/15-race-driving.png" });
  const out = await page.evaluate(() => {
    clearInterval(window.__qaTimer);
    clearInterval(window.__qa.velPoll);
    const s = window.__qa.samples;
    const first = (txt) => s.find((x) => x.text === txt)?.t;
    const popSample = s.find((x) => x.anims.length > 0);
    const goSample = s.find((x) => x.cls.includes("go"));
    const preGoVel = s
      .filter((x) => x.phase === "countdown")
      .every((x) => x.vel === 0);
    return {
      labelTimes: {
        three: first("3"),
        two: first("2"),
        one: first("1"),
        go: first("GO!"),
      },
      phaseRaceAt: s.find((x) => x.phase === "race")?.t,
      popSample: popSample && {
        cls: popSample.cls,
        anims: popSample.anims,
      },
      goSample: goSample && {
        cls: goSample.cls,
        color: goSample.color,
        textShadow: goSample.textShadow,
        anims: goSample.anims,
      },
      velocityZeroDuringCountdown: preGoVel,
      maxRaceVelWithWHeld: +(window.__qa.maxRaceVel ?? 0).toFixed(2),
      finalPhase: window.__tankracerWorld.phase,
    };
  });
  return JSON.stringify(out, null, 1);
}
