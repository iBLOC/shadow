// 侧栏（astryx SideNav）真渲染探针 —— B2 的视觉契约量具。
// 用法：npx vite preview --port 4173 & node scripts/probe-sidebar.mjs http://localhost:4173/chat
// 依赖：@playwright/test（devDependency）＋ 系统 Edge（channel: msedge ⇒ 不下载浏览器）
//
// ⚠️ **headless 量不了 backdrop-filter**：无 GPU 合成时 Chromium 会把这条声明
// 算成 "none"（变量与 CSS 规则都真在）⇒ ⇒ 玻璃层必须用**真 Tauri 窗口**看，
// 这一格不许拿 headless 的 "none" 当「玻璃丢了」。
// B2 侧栏真渲染探针 —— 点掉「不等了，进入」后量真实 SideNav。
import { chromium } from '@playwright/test';

const URL = process.argv[2] || 'http://localhost:4173/chat';
// ⚠️ **加 --headed 才有 GPU 合成** —— 只有有头模式才量得到 backdrop-filter
// （headless 会把它算成 none，见文件头顶的说明）。
const headed = process.argv.includes('--headed');
const browser = await chromium.launch({ channel: 'msedge', headless: !headed });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.addInitScript(() => {
  localStorage.setItem('shadow_setup_complete', '1');
  // ⚠️ **明暗预种**（2026-11-28）—— B1 的「明暗只有一个真相源」这一格在
  // 真浏览器里还没验过：themeStore 是 zustand persist（key=theme-storage），
  // 预种 `?mode=light` ⇒ 页面起来后 astryx 的 `data-theme` 必须是 light
  // 且 `.dark` class 不在；`?mode=dark` 反之。两种都跑过 ⇒ 两向都验了。
  const mode = new URLSearchParams(location.search).get('mode');
  if (mode === 'light' || mode === 'dark') {
    localStorage.setItem(
      'theme-storage',
      JSON.stringify({
        state: {
          theme: mode,
          appearance: {
            accentSeed: '#71717A',
            glassIntensity: 1,
            surfaceOverride: null,
            chatBackground: null,
          },
        },
        version: 0,
      }),
    );
  }
});
await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(2500);

// 「不等了，进入」要等满 30 秒（BRAIN_ESCAPE_AFTER_MS）才出现 ⇒ 等 34 秒再点。
const skip = page.locator('[data-testid="brain-skip"]');
await skip.waitFor({ state: 'visible', timeout: 45000 }).catch(() => {});
if (await skip.count()) {
  await skip.first().click();
}
// 点掉大脑门之后还有一道「模型配置」探测：浏览器里它必然失败 ⇒ 判成
// `unknown` ⇒ **不踢**（这条是产品纪律）⇒ 只是要等探测超时 ⇒ 等 aside 出现。
await page.waitForSelector('aside', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(1500);

const out = await page.evaluate(() => {
  const cs = (el) => (el ? getComputedStyle(el) : null);
  const aside = document.querySelector('aside');
  const sectTitles = [...document.querySelectorAll('aside *')]
    .filter((el) => el.children.length === 0)
    .map((el) => (el.textContent || '').trim())
    .filter((s) => s.startsWith('nav.section.') || s.startsWith('surface.') || s.startsWith('layout.'))
    .slice(0, 16);
  const links = [...document.querySelectorAll('aside a')].map((a) => ({
    href: a.getAttribute('href'),
    text: (a.textContent || '').trim().slice(0, 20),
    ariaCurrent: a.getAttribute('aria-current'),
  }));
  const dot = document.querySelector('aside .h-2\\.5');
  return {
    hasLayout: Boolean(aside),
    aside: aside
      ? {
          width: Math.round(aside.getBoundingClientRect().width),
          padding: cs(aside).padding,
          // ⚠️ 标准属性被 autoprefixer/压缩去重了（产物里只剩 -webkit-），
          // 所以两个都读 —— 只读标准名会得到 `none` 的**假象**。
          backdrop: cs(aside).backdropFilter.slice(0, 34),
          webkitBackdrop: (cs(aside).webkitBackdropFilter || '').slice(0, 34),
          borderRight: cs(aside).borderRightWidth,
          /** 玻璃的三件套变量 —— 有一个不在，`backdrop-filter` 整条声明就失效。 */
          vars: {
            blur: cs(aside).getPropertyValue('--shadow-glass-blur').trim(),
            sat: cs(aside).getPropertyValue('--shadow-glass-saturation').trim(),
            surface: cs(aside).getPropertyValue('--glass-surface').trim(),
          },
          className: aside.className,
        }
      : null,
    sectionTitles: sectTitles,
    linkCount: links.length,
    links: links.slice(0, 10),
    statusDot: dot ? { cls: dot.className.slice(0, 40), h: Math.round(dot.getBoundingClientRect().height) } : null,
    astryxThemeAttr: document.documentElement.getAttribute('data-astryx-theme'),
    themeAttr: document.documentElement.getAttribute('data-theme'),
    /** 明暗那一格：astryx 的 data-theme 必须与 `.dark` class 同步（一个真相源）。 */
    modeSync: (() => {
      const dt = document.documentElement.getAttribute('data-theme');
      const dark = document.documentElement.classList.contains('dark');
      return { dataTheme: dt, hasDarkClass: dark, inSync: dt === null ? null : (dt === 'dark') === dark };
    })(),
  };
});

await page.screenshot({ path: process.env.TEMP + '/b2-sidebar.png' });
await browser.close();
console.log(JSON.stringify({ ...out, pageErrors: errors.slice(0, 4) }, null, 2));
