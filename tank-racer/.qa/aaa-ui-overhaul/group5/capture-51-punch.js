// Group 5.1 — crisp mid-punch captures. Headless rendering is ~1-3fps, so a
// live screenshot lands on a random frame of the 0.8s pop. Instead: catch the
// one-shot animation in-flight, seek it to a fixed progress (still paused),
// force a compositing frame, screenshot, then let it finish. This renders the
// exact keyframe states (scale>1 + blur for "3"/"GO!", gold fill on GO).
async (page) => {
  const shot = "/Volumes/Main/GitHub/vibecoding/tank-racer/.qa/aaa-ui-overhaul/group5/";
  await page.goto("http://localhost:7443/");
  await page.keyboard.press("Enter");
  // "3" at 100ms into its pop: scale ~1.45, blur ~1.2px, opacity ~0.6
  await page.waitForFunction(
    () => document.getElementById("screen-countdown")?.textContent === "3",
    null,
    { timeout: 15000 },
  );
  await page.evaluate(() => {
    const a = document.getElementById("screen-countdown").getAnimations()[0];
    a.pause();
    a.currentTime = 100;
  });
  await page.waitForTimeout(700); // let the compositor draw the seeked frame
  await page.screenshot({ path: shot + "16-punch-3-mid.png" });
  await page.evaluate(() => {
    const e = document.getElementById("screen-countdown");
    e.getAnimations().forEach((a) => a.finish());
  });
  // "GO!" at 150ms into countdownPopGo: scale ~1.7, blur ~1.5px, gold + glow
  await page.waitForFunction(
    () => document.getElementById("screen-countdown")?.textContent === "GO!",
    null,
    { timeout: 15000 },
  );
  await page.evaluate(() => {
    const a = document.getElementById("screen-countdown").getAnimations()[0];
    a.pause();
    a.currentTime = 150;
  });
  await page.waitForTimeout(700);
  await page.screenshot({ path: shot + "17-punch-go-mid.png" });
  await page.evaluate(() => {
    const e = document.getElementById("screen-countdown");
    e.getAnimations().forEach((a) => a.finish());
  });
  return "captured";
}
