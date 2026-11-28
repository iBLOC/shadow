// D3 Card 真渲染探针 —— 换前后各跑一次，逐字段对账（baseline vs astryx 壳）。
// 用法：npx vite preview --port 4173 & node scripts/probe-card.mjs "http://localhost:4173/settings?mode=light"
import { chromium } from '@playwright/test';

const URL = process.argv[2] || 'http://localhost:4173/settings';
const browser = await chromium.launch({ channel: 'msedge', headless: false });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.addInitScript(() => {
  localStorage.setItem('shadow_setup_complete', '1');
  const mode = new URLSearchParams(location.search).get('mode');
  if (mode === 'light' || mode === 'dark') {
    localStorage.setItem(
      'theme-storage',
      JSON.stringify({
        state: {
          theme: mode,
          appearance: { accentSeed: '#6366F1', glassIntensity: 1, surfaceOverride: null, chatBackground: null },
        },
        version: 0,
      }),
    );
  }
});
await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(2500);
const skip = page.locator('[data-testid="brain-skip"]');
await skip.waitFor({ state: 'visible', timeout: 40000 }).catch(() => {});
if (await skip.count()) await skip.first().click();
await page.waitForSelector('aside', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(2000);

// 我们的 Card 根 = rounded-lg ＋ border ＋ (glass|bg-card)；可传第三个参数指选择器
const SEL = process.argv[3] || '.rounded-lg.border';
const out = await page.evaluate((sel) => {
  const cs = (el) => getComputedStyle(el);
  const cards = [...document.querySelectorAll(sel)].slice(0, 6);
  return cards.map((c) => {
    const s = cs(c);
    return {
      isAstryx: (c.className || '').includes('astryx-card'),
      tag: c.tagName,
      height: Math.round(c.getBoundingClientRect().height),
      radius: s.borderRadius,
      border: `${s.borderWidth} ${s.borderStyle} ${s.borderColor}`,
      boxShadow: s.boxShadow.slice(0, 90),
      bg: s.backgroundColor,
      backdrop: s.backdropFilter.slice(0, 46),
      overflow: s.overflow,
      padding: s.padding,
      firstChild: c.firstElementChild ? `${c.firstElementChild.tagName}:${(c.firstElementChild.className||'').split(' ')[0]}` : null,
    };
  });
}, SEL);

await page.screenshot({ path: process.env.TEMP + '/d3-cards.png' });
await browser.close();
console.log(JSON.stringify({ cards: out, pageErrors: errors.slice(0, 4) }, null, 2));
