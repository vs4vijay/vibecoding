// Batch 1 verification: built page served from a SUBPATH must load the
// bundled Teko font with no 404s / console font-fetch errors.
import { chromium } from '@playwright/test';

const url = 'http://127.0.0.1:8123/dist/';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const bad: string[] = [];
const fontResponses: string[] = [];
page.on('response', (r) => {
  if (r.url().includes('.woff2')) fontResponses.push(`${r.status()} ${r.url()}`);
  if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`);
});
const consoleErrors: string[] = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(3000); // rapier init + font load
const info = await page.evaluate(() => ({
  w400: document.fonts.check('400 32px Teko'),
  w600: document.fonts.check('600 32px Teko'),
  titleFont: getComputedStyle(document.querySelector('.lg-title')!).fontFamily,
  titleVisible: !!document.querySelector('.lg-title'),
}));
console.log('URL:', url);
console.log('woff2 responses:', JSON.stringify(fontResponses, null, 2));
console.log('fonts.check:', JSON.stringify(info));
console.log('bad responses (>=400):', bad.length ? JSON.stringify(bad) : 'none');
console.log('console errors:', consoleErrors.length ? JSON.stringify(consoleErrors) : 'none');
await browser.close();
