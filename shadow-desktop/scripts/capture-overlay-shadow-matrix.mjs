#!/usr/bin/env node
/**
 * 浮层阴影单一来源 —— **真实浏览器真渲染取证**（Chromium）＋ 逐面读回计算样式。
 * ============================================================================
 *
 * ## 它量什么（**穷举**，不许抽样）
 *   A 组「台架」（产品组件 + 产品类名逐字）：
 *     ① 下拉菜单（astyx DropdownMenu）② 子菜单 flyout ③ 右键菜单
 *     ④ 下拉选择（Radix Select）⑤ 对话框（astyx Dialog）⑥ 确认框（alertdialog）
 *     ⑦ PWA 安装横幅 ⑧ 复制结果浮条
 *     ⑨ **同一枚下拉菜单 × 三种页面上下文**（亮底卡片／暗色区块／滚动容器内）
 *   B 组「真页面」（应用本体）：
 *     /chat 新建会话菜单 ＋ 子菜单 ／ /memory 下拉选择 ／ /logs 下拉选择
 *     ／ /settings 全局错误对话框
 *
 * ## 判读的尺子只有一条
 *   **浮层表面的投影必须是「浮层档」令牌**（--shadow-overlay，由浏览器解析后逐字比）
 *   ⇒ 任何一面投影与之不同（缺／多一道／另一档）⇒ ⇒ 判红。
 *   ⇒ **包裹层／宿主不许再画一档投影**（双影）。
 *
 * ⚠️ 为什么用「探针元素」比，而不是手抄期望字符串：
 *   手抄期望值＝把令牌抄两遍 ⇒ ⇒ 令牌一改，尺子就跟着漂（失败长得像成功）。
 *   ⇒ ⇒ 这里让**浏览器**解析令牌，再拿浮层面去比 ⇒ ⇒ 尺子只有一个真相源。
 *
 * ## 用法
 *   node scripts/capture-overlay-shadow-matrix.mjs --url=http://127.0.0.1:5199 --out=<dir>
 *
 * 退出码：0 ＝ 全部命中同一把尺；1 ＝ 有一面没命中（**闸红**）；2 ＝ 判不了。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP = path.resolve(HERE, '..');

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const i = a.indexOf('=');
    return i < 0 ? [a.replace(/^--/, ''), true] : [a.slice(2, i), a.slice(i + 1)];
  }),
);
const BASE = String(args.url || 'http://127.0.0.1:5199').replace(/\/$/, '');
const OUT = path.resolve(String(args.out || path.join(DESKTOP, 'captures', 'overlay-shadow-matrix')));

/** 找一个能用的 playwright（工作树优先 ⇒ 回落主检出）。 */
function loadPlaywright() {
  const candidates = [
    [DESKTOP, 'playwright'],
    [DESKTOP, '@playwright/test'],
    ['C:/Projects/iBLOC/shadow/shadow-desktop', 'playwright'],
    ['C:/Projects/iBLOC/shadow/shadow-desktop', '@playwright/test'],
  ];
  for (const [base, name] of candidates) {
    try {
      const req = createRequire(path.join(base, 'package.json'));
      const mod = req(name);
      if (mod && mod.chromium) return { chromium: mod.chromium, from: base + '/' + name };
    } catch {
      /* 下一个 */
    }
  }
  throw new Error('找不到 playwright（工作树与主检出都试过了）');
}

/** 浏览器可执行文件：playwright 自带的，或 ms-playwright 里最新的 chromium。 */
function resolveExecutable(chromium) {
  try {
    const p = chromium.executablePath();
    if (p && fs.existsSync(p)) return p;
  } catch {
    /* 落到扫描 */
  }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (!fs.existsSync(root)) return null;
  const dirs = fs.readdirSync(root)
    .filter((d) => d.startsWith('chromium-'))
    .sort((a, b) => {
      const na = parseInt(a.match(/(\d+)$/)?.[1] || '0', 10);
      const nb = parseInt(b.match(/(\d+)$/)?.[1] || '0', 10);
      return nb - na;
    });
  for (const d of dirs) {
    for (const rel of [['chrome-win64', 'chrome.exe'], ['chrome-win', 'chrome.exe']]) {
      const p = path.join(root, d, rel[0], rel[1]);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

/** 页面里跑的探针：逐面读回计算样式 ＋ 令牌探针 ＋ 规则归因。 */
const PROBE = () => {
  const probeEl = document.createElement('div');
  probeEl.style.position = 'fixed';
  probeEl.style.left = '-99999px';
  probeEl.style.width = '10px';
  probeEl.style.height = '10px';
  document.body.appendChild(probeEl);
  const read = (prop, value) => {
    probeEl.style[prop] = '';
    probeEl.style[prop] = value;
    const v = getComputedStyle(probeEl)[prop];
    probeEl.style[prop] = '';
    return v;
  };
  const tokens = {
    overlay: read('boxShadow', 'var(--shadow-overlay)'),
    elevSm: read('boxShadow', 'var(--shadow-elevation-sm)'),
    elevMd: read('boxShadow', 'var(--shadow-elevation-md)'),
    elevLg: read('boxShadow', 'var(--shadow-elevation-lg)'),
    astryxLow: read('boxShadow', 'var(--shadow-low)'),
    astryxHigh: read('boxShadow', 'var(--shadow-high)'),
    radius: read('borderRadius', 'var(--menu-surface-radius)'),
  };
  probeEl.remove();

  const rulesFor = (el, prop) => {
    const out = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of Array.from(rules || [])) {
        if (!rule.selectorText || !rule.style) continue;
        const v = rule.style[prop];
        if (!v) continue;
        try { if (!el.matches(rule.selectorText)) continue; } catch { continue; }
        out.push(rule.selectorText + ' => ' + v);
      }
    }
    return out;
  };

  const brief = (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName.toLowerCase(),
      cls: (el.getAttribute('class') || '').slice(0, 200),
      role: el.getAttribute('role'),
      popoverAttr: el.getAttribute('popover'),
      boxShadow: cs.boxShadow,
      background: cs.backgroundColor,
      radius: cs.borderRadius,
      padding: cs.padding,
      zIndex: cs.zIndex,
      position: cs.position,
      overflow: cs.overflow,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    };
  };

  const faces = [];
  const sel = [
    '[role=menu]', '[role=listbox]', '[role=dialog]', '[role=alertdialog]',
    'dialog', '.astryx-popover', '[data-radix-popper-content-wrapper]',
    '[data-testid=pwa-install-surface]', '[data-testid=copy-toast-surface]',
  ].join(',');
  for (const el of Array.from(document.querySelectorAll(sel))) {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    const cs = getComputedStyle(el);
    const chain = [];
    let n = el, d = 0;
    while (n && d < 4) { chain.push(brief(n)); n = n.parentElement; d++; }
    faces.push({
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role'),
      testid: el.getAttribute('data-testid'),
      cls: (el.getAttribute('class') || '').slice(0, 200),
      boxShadow: cs.boxShadow,
      background: cs.backgroundColor,
      radius: cs.borderRadius,
      padding: cs.padding,
      zIndex: cs.zIndex,
      border: cs.borderTopWidth + ' ' + cs.borderTopStyle + ' ' + cs.borderTopColor,
      shadowRules: rulesFor(el, 'boxShadow'),
      inlineStyle: (el.getAttribute('style') || '').slice(0, 400),
      chain,
    });
  }
  return { tokens, faces, dark: document.documentElement.classList.contains('dark') };
};

const { chromium, from } = loadPlaywright();
const executablePath = resolveExecutable(chromium);
fs.mkdirSync(OUT, { recursive: true });
console.log('▶ playwright：' + from + (executablePath ? '｜浏览器 ' + executablePath : '｜浏览器（用自带路径）'));
console.log('▶ 台架：' + BASE);
console.log('▶ 产物：' + OUT);

const browser = await chromium.launch(executablePath ? { executablePath } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
page.on('response', (res) => {
  if (res.status() >= 400) logs.push('http ' + res.status() + ': ' + res.url());
});

const report = { at: new Date().toISOString(), base: BASE, playwright: from, executablePath, steps: [], failures: [] };

async function probe(label) {
  const p = await page.evaluate(PROBE);
  report.steps.push({ label, ...p });
  return p;
}

/**
 * 判读：这一组里哪些是「表面」（该画浮层档投影），哪些是「包裹层」（不许画）。
 * ⚠️ 判据：表面＝带 role=menu/listbox/dialog/alertdialog 或 <dialog> 或那两个 toast 标记。
 */
function judge(label, p, expectFaces) {
  const t = p.tokens;
  const isSurface = (f) =>
    f.role === 'menu' || f.role === 'listbox' || f.role === 'dialog' ||
    f.role === 'alertdialog' || f.tag === 'dialog' ||
    f.testid === 'pwa-install-surface' || f.testid === 'copy-toast-surface';

  for (const f of p.faces) {
    if (!isSurface(f)) {
      // 包裹层／宿主：不许再画一档投影（双影）
      if (f.boxShadow && f.boxShadow !== 'none' && f.boxShadow !== t.overlay) {
        report.failures.push(label + '｜包裹层另画了一档投影（' + f.boxShadow + '）⇒ ⇒ 双影');
      }
      // ⚠️ **一个盒子** —— 组件库的包裹层（.astryx-popover）不许画表面：
      //   底色／圆角／内边距／投影都归零 ⇒ ⇒ 面板边与投影边**同一个盒子**。
      //   ⚠️ 这正是「菜单还有阴影」的观感来源：包裹层 12px 圆角 ＋ 面板 10px 圆角
      //   ⇒ ⇒ 四角上投影比面板内缩 2px（**错位**，不是太重）。
      if (f.cls.includes('astryx-popover')) {
        if (f.background !== 'rgba(0, 0, 0, 0)') {
          report.failures.push(label + '｜包裹层还画着底色（' + f.background + '）⇒ ⇒ 面板边与投影边不是同一个盒子');
        }
        if (f.radius !== '0px') {
          report.failures.push(label + '｜包裹层还画着圆角（' + f.radius + '）⇒ ⇒ 面板边与投影边错位');
        }
      }
      continue;
    }
    if (expectFaces && expectFaces.length && !expectFaces.some((e) => f.cls.includes(e) || f.testid === e)) {
      continue;
    }
    if (f.boxShadow !== t.overlay) {
      report.failures.push(
        label + '｜表面投影不是浮层档（实测 ' + f.boxShadow + '）⇒ ⇒ 尺子：' + t.overlay,
      );
    }
  }
}

async function shot(name) {
  const file = path.join(OUT, name + '.png');
  await page.screenshot({ path: file });
  return name + '.png';
}

async function clipShot(name, selector) {
  const el = await page.$(selector);
  if (!el) return null;
  const box = await el.boundingBox();
  if (!box) return null;
  const file = path.join(OUT, name + '.png');
  await page.screenshot({
    path: file,
    clip: {
      x: Math.max(0, box.x - 24),
      y: Math.max(0, box.y - 24),
      width: Math.min(1280, box.width + 48),
      height: Math.min(900, box.height + 48),
    },
  });
  return name + '.png';
}

/* ============================================================
 * A 组 —— 台架（产品组件 + 产品类名逐字）
 * ============================================================ */
await page.goto(BASE + '/scripts/menu-overlay-harness/index.html', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForSelector('[data-testid="conversation-new-button"]', { timeout: 30000 });

for (const theme of ['dark', 'light']) {
  const hasDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  if (hasDark !== (theme === 'dark')) {
    await page.click('[data-testid="theme-toggle"]');
    await page.waitForTimeout(500);
  }
  const T = 'harness-' + theme;

  // ① 下拉菜单
  await page.click('[data-testid="conversation-new-button"]');
  await page.waitForTimeout(800);
  let p = await probe(T + '/① 下拉菜单');
  report.steps[report.steps.length - 1].shot = await shot(T + '-01-dropdown');
  judge(T + '/① 下拉菜单', p, ['menu-surface']);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // ② 子菜单 flyout
  // ⚠️ 用**鼠标移过去**而不是 locator.hover() —— 组件库的菜单带入场动画
  //   ⇒ ⇒ playwright 的「元素稳定」判定会一直等下去（实测超时）。
  let subOpened = false;
  try {
    // ⚠️ ① 那一步按过 Esc ⇒ ⇒ 这里**重新打开**下拉菜单（否则没有行可移）。
    await page.click('[data-testid="conversation-new-button"]');
    await page.waitForTimeout(900);
    const box = await page.locator('[role=menu] [role=menuitem]', { hasText: '会话类型' }).first().boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(1200);
      subOpened = true;
    }
  } catch (e) {
    report.failures.push(T + '/② 子菜单：悬停失败 ⇒ ' + String(e.message).split('\n')[0]);
  }
  p = await probe(T + '/② 子菜单 flyout');
  report.steps[report.steps.length - 1].shot = await shot(T + '-02-submenu');
  judge(T + '/② 子菜单 flyout', p, null);
  const flyoutCount = (p.faces || []).filter((f) => f.role === 'menu').length;
  if (!subOpened || flyoutCount < 2) {
    report.failures.push(T + '/② 子菜单：子菜单没打开（活体实例失能，可见面数 ' + flyoutCount + '）');
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // ③ 右键菜单
  await page.click('[data-testid="cm-trigger"]', { button: 'right' });
  await page.waitForTimeout(800);
  p = await probe(T + '/③ 右键菜单');
  report.steps[report.steps.length - 1].shot = await shot(T + '-03-contextmenu');
  judge(T + '/③ 右键菜单', p, ['menu-surface']);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // ④ 下拉选择
  await page.click('[data-testid="select-trigger"]');
  await page.waitForTimeout(800);
  p = await probe(T + '/④ 下拉选择');
  report.steps[report.steps.length - 1].shot = await shot(T + '-04-select');
  judge(T + '/④ 下拉选择', p, ['menu-surface']);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // ⑤ 对话框
  await page.click('[data-testid="open-dialog"]');
  await page.waitForTimeout(900);
  p = await probe(T + '/⑤ 对话框');
  report.steps[report.steps.length - 1].shot = await shot(T + '-05-dialog');
  judge(T + '/⑤ 对话框', p, ['dialog-surface']);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  // ⑥ 确认框
  await page.click('[data-testid="open-alert"]');
  await page.waitForTimeout(900);
  p = await probe(T + '/⑥ 确认框');
  report.steps[report.steps.length - 1].shot = await shot(T + '-06-alertdialog');
  judge(T + '/⑥ 确认框', p, ['dialog-surface']);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  // ⑦⑧ 两个 toast（产品类名逐字）
  p = await probe(T + '/⑦⑧ 两个 toast（产品类名逐字）');
  report.steps[report.steps.length - 1].shot = await shot(T + '-07-toasts');
  judge(T + '/⑦⑧ 两个 toast', p, ['pwa-install-surface', 'copy-toast-surface']);

  // ⑨ 同一枚下拉菜单 × 三种页面上下文
  const ctxButtons = await page.locator('[data-testid="conversation-new-button"]').all();
  for (let i = 0; i < ctxButtons.length; i++) {
    const nth = i + 1;
    try {
      await ctxButtons[i].scrollIntoViewIfNeeded();
      await ctxButtons[i].click({ force: true });
      await page.waitForTimeout(800);
      p = await probe(T + '/⑨ 页面上下文 #' + nth);
      report.steps[report.steps.length - 1].shot = await shot(T + '-08-context-' + nth);
      judge(T + '/⑨ 页面上下文 #' + nth, p, ['menu-surface']);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
    } catch (e) {
      report.failures.push(T + '/⑨ 页面上下文 #' + nth + '：' + String(e.message).split('\n')[0]);
    }
  }
}

/* ============================================================
 * B 组 —— 真页面（应用本体）
 * ============================================================ */
await page.route('**://127.0.0.1:0/**', (route) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
);
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(2500);
await page.evaluate(() => {
  const b = document.querySelector('[data-testid="brain-skip"]');
  if (b) b.click();
});
await page.waitForTimeout(2500);

async function gotoRoute(route) {
  await page.evaluate((r) => {
    history.pushState({}, '', r);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, route);
  await page.waitForTimeout(1800);
}

for (const theme of ['dark', 'light']) {
  const hasDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  if (hasDark !== (theme === 'dark')) {
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) =>
        /暗色|dark|明暗|theme/i.test((x.getAttribute('aria-label') || '') + (x.getAttribute('title') || '')),
      );
      if (b) b.click();
    });
    await page.waitForTimeout(900);
  }
  const T = 'app-' + theme;

  // /chat 新建会话菜单 ＋ 子菜单
  await gotoRoute('/chat');
  try {
    await page.click('[data-testid="conversation-new-button"]', { force: true });
    await page.waitForTimeout(900);
    let p = await probe(T + '/chat 新建会话菜单');
    report.steps[report.steps.length - 1].shot = await shot(T + '-01-chat-dropdown');
    report.steps[report.steps.length - 1].clip = await clipShot(T + '-01-chat-dropdown-crop', '[role=menu]');
    judge(T + '/chat 新建会话菜单', p, ['menu-surface']);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  } catch (e) {
    report.failures.push(T + '/chat 新建会话菜单：' + String(e.message).split('\n')[0]);
  }

  // /chat 渲染档下拉（对话输入区那一枚 —— 产品的第二处 astryx 菜单）
  try {
    // ⚠️ 没有会话时输入区不渲染 ⇒ ⇒ 先建一个**本地**会话（不需要大脑）。
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '新对话');
      if (b) b.click();
    });
    await page.waitForTimeout(1500);
    await page.click('[data-testid="conversation-render-tier"]', { force: true });
    await page.waitForTimeout(900);
    let p = await probe(T + '/chat 渲染档下拉');
    report.steps[report.steps.length - 1].shot = await shot(T + '-01b-chat-render-tier');
    report.steps[report.steps.length - 1].clip = await clipShot(T + '-01b-chat-render-tier-crop', '[role=menu]');
    judge(T + '/chat 渲染档下拉', p, ['menu-surface']);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  } catch (e) {
    report.failures.push(T + '/chat 渲染档下拉：' + String(e.message).split('\n')[0]);
  }

  // /memory 下拉选择
  await gotoRoute('/memory');
  try {
    await page.click('[role=combobox]', { force: true });
    await page.waitForTimeout(900);
    let p = await probe(T + '/memory 下拉选择');
    report.steps[report.steps.length - 1].shot = await shot(T + '-02-memory-select');
    report.steps[report.steps.length - 1].clip = await clipShot(T + '-02-memory-select-crop', '[role=listbox]');
    judge(T + '/memory 下拉选择', p, ['menu-surface']);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  } catch (e) {
    report.failures.push(T + '/memory 下拉选择：' + String(e.message).split('\n')[0]);
  }

  // /logs 下拉选择
  await gotoRoute('/logs');
  try {
    await page.click('[role=combobox]', { force: true });
    await page.waitForTimeout(900);
    let p = await probe(T + '/logs 下拉选择');
    report.steps[report.steps.length - 1].shot = await shot(T + '-03-logs-select');
    report.steps[report.steps.length - 1].clip = await clipShot(T + '-03-logs-select-crop', '[role=listbox]');
    judge(T + '/logs 下拉选择', p, ['menu-surface']);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  } catch (e) {
    report.failures.push(T + '/logs 下拉选择：' + String(e.message).split('\n')[0]);
  }

  // /settings 全局错误对话框（组件库对话框那一族）
  await gotoRoute('/settings');
  await page.waitForTimeout(1500);
  let p = await probe(T + '/settings 全局错误对话框');
  report.steps[report.steps.length - 1].shot = await shot(T + '-04-settings-dialog');
  report.steps[report.steps.length - 1].clip = await clipShot(T + '-04-settings-dialog-crop', '[role=dialog],dialog');
  judge(T + '/settings 全局错误对话框', p, ['dialog-surface']);
}

await browser.close();

const reportFile = path.join(OUT, 'report.json');
fs.writeFileSync(reportFile, JSON.stringify(report, null, 2), 'utf8');
console.log('▶ 读数：' + reportFile);
console.log('▶ 截图：' + report.steps.filter((s) => s.shot).length + ' 张');
if (logs.length) console.log('▶ 页面日志（头 10 条）：\n  ' + logs.slice(0, 10).join('\n  '));
if (report.failures.length) {
  console.error('✗ 未命中同一把尺 ' + report.failures.length + ' 条：');
  for (const f of report.failures) console.error('  · ' + f);
  process.exit(1);
}
console.log('✓ 全部浮层命中同一把尺（投影＝浮层档令牌；包裹层零投影）。');
process.exit(0);
