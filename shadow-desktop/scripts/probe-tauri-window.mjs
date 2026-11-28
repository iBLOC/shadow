// 真 Tauri 窗口探针 —— B1/B2 的最后一格（WebView2 真实合成）。
//
// 用法（两步）：
//   1. WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9222" \
//        src-tauri/target/debug/shadow-desktop.exe
//   2. node scripts/probe-tauri-window.mjs
//
// 依赖：@playwright/test（devDependency）。通过 CDP 附到真窗口 ⇒ 不截图也可量
// 计算样式（真合成器的输出，不是 headless 的近似）。
//
// ⚠️ 与 probe-sidebar.mjs 的区别：那边量的是**浏览器里跑的前端**（同引擎但
// 不是产品壳）；这边量的是**产品真身** —— Tauri 窗口 ＋ 内嵌大脑 ＋ 真窗口
// 的原生滚动条。玻璃那一格在这里定论。
import { chromium } from '@playwright/test';

const CDP = process.env.TAURI_CDP || 'http://localhost:9222';

const browser = await chromium.connectOverCDP(CDP, { timeout: 20000 });
const ctx = browser.contexts()[0];
if (!ctx) {
  console.error('CDP 附上了但没有 context');
  process.exit(2);
}
const page = ctx.pages().find((p) => (p.url() || '').includes('localhost')) || ctx.pages()[0];
console.log('附到页面:', page.url().slice(0, 80));

const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.waitForTimeout(2500);

// 跳过大脑门（30 秒才出现）
const skip = page.locator('[data-testid="brain-skip"]');
await skip.waitFor({ state: 'visible', timeout: 40000 }).catch(() => {});
if (await skip.count()) await skip.first().click();
await page.waitForSelector('aside', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(1500);

const out = await page.evaluate(() => {
  const cs = (el) => (el ? getComputedStyle(el) : null);
  const aside = document.querySelector('aside');
  const html = document.documentElement;
  const links = [...document.querySelectorAll('aside a')].map((a) => ({
    href: a.getAttribute('href'),
    ariaCurrent: a.getAttribute('aria-current'),
  }));
  return {
    /** Tauri 形态标记 —— 探针自证：附的是真窗口不是普通浏览器 */
    tauri: Boolean(window.__TAURI_INTERNALS__),
    ua: navigator.userAgent.slice(0, 90),
    aside: aside
      ? {
          width: Math.round(aside.getBoundingClientRect().width),
          backdrop: cs(aside).backdropFilter.slice(0, 40),
          vars: {
            blur: cs(aside).getPropertyValue('--shadow-glass-blur').trim(),
            surface: cs(aside).getPropertyValue('--glass-surface').trim(),
          },
        }
      : null,
    linkCount: links.length,
    chatSelected: links.find((l) => l.href === '/chat')?.ariaCurrent ?? null,
    modeSync: (() => {
      const dt = html.getAttribute('data-theme');
      const dark = html.classList.contains('dark');
      return { dataTheme: dt, hasDarkClass: dark, inSync: (dt === 'dark') === dark };
    })(),
    /** 原生滚动条那一格：aside 的 nav 在窄内容下 overflow-y:auto */
    navScrollable: (() => {
      const nav = document.querySelector('aside nav');
      if (!nav) return null;
      return {
        overflowY: cs(nav).overflowY,
        canScroll: nav.scrollHeight > nav.clientHeight,
      };
    })(),
    bodyChildCount: document.body.querySelectorAll('*').length,
  };
});

await page.screenshot({ path: process.env.TEMP + '/tauri-window.png' });
console.log(JSON.stringify({ ...out, pageErrors: errors.slice(0, 4) }, null, 2));
browser.close();
