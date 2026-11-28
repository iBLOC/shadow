// D2 Badge 真渲染探针 —— 量「astryx 本体 ＋ CVA 全量覆盖」是否逐字等于原 CVA 渲染。
// 期望值来自 CVA 类（rounded-full px-2.5 py-0.5 text-xs font-semibold）。
// 用法：npx vite preview --port 4173 & node scripts/probe-badge.mjs "http://localhost:4173/settings?mode=light"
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

const out = await page.evaluate(() => {
  const cs = (el) => getComputedStyle(el);
  const badges = [...document.querySelectorAll('.astryx-badge')].slice(0, 8);
  return badges.map((b) => {
    const s = cs(b);
    const inner = b.querySelector('span');
    return {
      text: (b.textContent || '').trim().slice(0, 18),
      tag: b.tagName,
      height: s.height,
      radius: s.borderRadius,
      paddingLeft: s.paddingLeft,
      paddingTop: s.paddingTop,
      fontSize: s.fontSize,
      fontWeight: s.fontWeight,
      bg: s.backgroundColor,
      color: s.color,
      border: s.borderColor,
      // 内层 span 必须横排（竖排＝Button 那族已修过的堆叠 bug 复发）
      innerDisplay: inner ? cs(inner).display : null,
      innerAlign: inner ? cs(inner).alignItems : null,
    };
  });
});

await page.screenshot({ path: process.env.TEMP + '/d2-badges.png' });
await browser.close();
console.log(JSON.stringify({ badges: out, pageErrors: errors.slice(0, 4) }, null, 2));
