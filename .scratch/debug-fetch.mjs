import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('C:/Projects/iBLOC/shadow/.worktrees/feat-auto-20261216-cb17bd38/shadow-desktop/package.json');
const { chromium } = require('@playwright/test');
const SHADOW_KEY = readFileSync('C:\\Projects\\iBLOC\\encephalon\\target\\a2ui-proof\\shadow.key', 'utf8').trim();
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await context.addInitScript(([key]) => {
  localStorage.setItem('shadow-encephalon-store', JSON.stringify({ state: { connection: { baseUrl: '', apiKey: key, userConfigured: false } }, version: 3 }));
  window.__fetches = [];
  const orig = window.fetch;
  window.fetch = function (input, init) {
    try { const u = typeof input === 'string' ? input : (input && input.url) || String(input); window.__fetches.push(String(u)); } catch {}
    return orig.apply(this, arguments);
  };
}, [SHADOW_KEY]);
const page = await context.newPage();
await page.goto('http://127.0.0.1:5173/chat', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);
const f = await page.evaluate(() => window.__fetches);
const seen = [];
for (const u of f) { const k = u.replace(/[0-9]{6,}/g, 'N'); if (!seen.includes(k)) seen.push(k); }
console.log('FETCH URLs (dedup):');
for (const u of seen) console.log('  ', u);
await browser.close();
