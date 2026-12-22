// Batch 1 verification: menu theme screenshot + reduced-motion evidence.
// Uses a dedicated headless Chromium (background panes throttle rAF).
import { chromium } from '@playwright/test';

const QA = '/Volumes/Main/GitHub/vibecoding/lugaru-combat/.qa-batch1';
const DEV = 'http://localhost:5173/';
const browser = await chromium.launch({ headless: true });

async function inspect(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const uiRoot = document.getElementById('ui-root')!;
    let banner = document.getElementById('qa-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.className = 'lg-banner';
      banner.id = 'qa-banner';
      banner.textContent = 'Wave 1';
      uiRoot.appendChild(banner);
    }
    const cs = getComputedStyle(banner);
    const btn = document.querySelector('.lg-btn') as HTMLElement;
    const chip = document.querySelector('.lg-chip') as HTMLElement;
    return {
      bannerAnimation: cs.animationName,
      bannerAnimationDuration: cs.animationDuration,
      btnTransition: getComputedStyle(btn).transitionProperty,
      btnFontFamily: getComputedStyle(btn).fontFamily,
      chipFontFamily: chip ? getComputedStyle(chip).fontFamily : 'n/a',
      titleFontFamily: getComputedStyle(document.querySelector('.lg-title')!).fontFamily,
      titleColor: getComputedStyle(document.querySelector('.lg-title')!).color,
    };
  });
}

// ---- pass 1: normal motion ----
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.emulateMedia({ reducedMotion: 'no-preference' });
await page.goto(DEV, { waitUntil: 'load' });
await page.waitForSelector('.lg-title', { timeout: 20000 });
await page.waitForTimeout(800); // let entrance animation settle
const normal = await inspect(page);
console.log('NORMAL      :', JSON.stringify(normal));

// focus-visible evidence: Tab to the first button, read its focus styling
await page.keyboard.press('Tab');
const focus = await page.evaluate(() => {
  const f = document.querySelector(':focus-visible') as HTMLElement | null;
  if (!f) return { focused: null };
  const cs = getComputedStyle(f);
  return { focused: f.textContent, boxShadow: cs.boxShadow, borderColor: cs.borderColor, outline: cs.outlineWidth };
});
console.log('FOCUS-VISIBLE:', JSON.stringify(focus));

await page.screenshot({ path: `${QA}/menu-theme.png` });

// ---- pass 2: reduced motion (fresh reload so styles recalc under the media) ----
const page2 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page2.emulateMedia({ reducedMotion: 'reduce' });
await page2.goto(DEV, { waitUntil: 'load' });
await page2.waitForSelector('.lg-title', { timeout: 20000 });
await page2.waitForTimeout(300);
const reduced = await inspect(page2);
console.log('REDUCED     :', JSON.stringify(reduced));
await page2.screenshot({ path: `${QA}/menu-theme-reduced-motion.png` });

await browser.close();
