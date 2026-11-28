// D1 Button 真渲染探针 —— 量「astryx 本体 ＋ CVA 全量覆盖」是否逐字等于原 CVA 渲染。
// 期望值来自 CVA 类（h-10 px-4 py-2 rounded-md text-sm font-medium bg-primary）。
// 用法：npx vite preview --port 4173 & node scripts/probe-button.mjs "http://localhost:4173/tasks?mode=light"
import { chromium } from '@playwright/test';

const URL = process.argv[2] || 'http://localhost:4173/tasks';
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
// 模型配置探测（web 下必失败 ⇒ unknown ⇒ 不踢）要等超时 ⇒ 等 aside 出现
await page.waitForSelector('aside', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(2000);

const out = await page.evaluate(() => {
  const cs = (el) => getComputedStyle(el);
  const buttons = [...document.querySelectorAll('button')].slice(0, 6);
  return {
    accentVar: cs(document.documentElement)
      .getPropertyValue('--color-accent')
      .trim()
      .slice(0, 90),
    accentOnVar: cs(document.documentElement)
      .getPropertyValue('--color-on-accent')
      .trim()
      .slice(0, 90),
    buttons: buttons.map((b) => {
      const s = cs(b);
      return {
        text: (b.textContent || '').trim().slice(0, 18),
        isAstryx: (b.className || '').includes('astryx-button'),
        nativeDisabled: b.disabled,
        height: s.height,
        paddingLeft: s.paddingLeft,
        radius: s.borderRadius,
        fontSize: s.fontSize,
        fontWeight: s.fontWeight,
        bg: s.backgroundColor,
        color: s.color,
      };
    }),
  };
});

await page.screenshot({ path: process.env.TEMP + '/d1-buttons.png' });
await browser.close();
console.log(JSON.stringify({ ...out, pageErrors: errors.slice(0, 4) }, null, 2));
