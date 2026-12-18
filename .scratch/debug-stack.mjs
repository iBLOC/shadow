import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('C:/Projects/iBLOC/shadow/.worktrees/feat-auto-20261216-cb17bd38/shadow-desktop/package.json');
const { chromium } = require('@playwright/test');
const SHADOW_KEY = readFileSync('C:\\Projects\\iBLOC\\encephalon\\target\\a2ui-proof\\shadow.key', 'utf8').trim();
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await context.addInitScript(([key]) => {
  localStorage.setItem('shadow-encephalon-store', JSON.stringify({ state: { connection: { baseUrl: '', apiKey: key, userConfigured: false } }, version: 3 }));
  window.__log = [];
  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    try { const u = typeof input === 'string' ? input : (input && input.url) || String(input);
      const st = (new Error().stack || '').split('\n').slice(1, 5).join(' | ');
      window.__log.push('FETCH ' + u + ' :: ' + st.replace(/http:\/\/127.0.0.1:5173/g, 'APP'));
    } catch {}
    return origFetch.apply(this, arguments);
  };
  const origSet = localStorage.setItem.bind(localStorage);
  localStorage.setItem = function (k, v) {
    if (String(k).includes('encephalon')) window.__log.push('SET ' + k + ' ' + String(v).slice(0, 220));
    return origSet(k, v);
  };
}, [SHADOW_KEY]);
const page = await context.newPage();
await page.goto('http://127.0.0.1:5173/chat', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);
const f = await page.evaluate(() => window.__log);
console.log('LOG:');
for (const l of f.slice(0, 30)) console.log('  ', l);
await browser.close();
