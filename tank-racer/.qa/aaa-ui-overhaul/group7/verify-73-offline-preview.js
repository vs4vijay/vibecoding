// Group 7.3 — offline / no-asset audit against the production preview build
// (BASE_PATH=/vibecoding/tank-racer/, served by `bun run preview` on :7444).
// Every request that is NOT to the preview origin is route-aborted (network
// offline); every request to the origin is tracked with its status. The game
// must reach title -> race fully styled with zero failed requests and zero
// font/image fetches.
async (page) => {
  const DIR = "/Volumes/Main/GitHub/vibecoding/tank-racer/.qa/aaa-ui-overhaul/group7/";
  const ORIGIN = "http://localhost:7444";
  const requests = [];
  page.on("request", (r) =>
    requests.push({ url: r.url(), type: r.resourceType() }),
  );
  page.on("response", (res) => {
    const rec = requests.find((r) => r.url === res.url());
    if (rec) rec.status = res.status();
  });
  page.on("requestfailed", (r) => {
    const rec = requests.find((q) => q.url === r.url());
    if (rec) rec.failed = r.failure()?.errorText ?? "failed";
  });
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (u.startsWith(ORIGIN)) return route.continue();
    return route.abort();
  });

  await page.goto(ORIGIN + "/vibecoding/tank-racer/", { waitUntil: "load" });
  await page.waitForFunction(() => window.__tankracerWorld?.phase === "title", null, {
    timeout: 30000,
  });
  await page.waitForTimeout(1500); // entrance settle
  await page.screenshot({ path: DIR + "73-offline-preview-title.png" });

  // Start a race to prove the full game runs from the built bundle offline.
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__tankracerWorld.phase === "race", null, {
    timeout: 30000,
  });
  await page.waitForFunction(() => window.__tankracerWorld.raceTime > 3, null, {
    timeout: 30000,
  });
  await page.waitForTimeout(300);
  const hudLive = await page.evaluate(() => ({
    lapText: document.querySelector(".hud-lap")?.textContent,
    speedVisible:
      !!document.querySelector(".hud-speed") &&
      getComputedStyle(document.querySelector(".hud-speed")).display !== "none",
    minimapVisible:
      !!document.getElementById("hud-minimap") &&
      getComputedStyle(document.getElementById("hud-minimap")).display !== "none",
  }));
  await page.screenshot({ path: DIR + "73-offline-preview-hud.png" });

  await page.unroute("**/*");
  const fontOrImage = requests.filter(
    (r) => r.type === "font" || r.type === "image",
  );
  const failed = requests.filter((r) => r.failed || (r.status && r.status >= 400));
  const external = requests.filter((r) => !r.url.startsWith(ORIGIN));
  return JSON.stringify(
    {
      requests,
      fontOrImageRequests: fontOrImage,
      failedRequests: failed,
      externalAttempts: external,
      hudLive,
      verdict:
        fontOrImage.length === 0 && failed.length === 0 && external.length === 0
          ? "PASS"
          : "FAIL",
    },
    null,
    1,
  );
}
