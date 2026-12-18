/**
 * 菜单浮层实拍 —— **真实浏览器真渲染**（Chromium）＋ 逐面读回计算样式。
 *
 * ## 它量什么
 *
 * 四个菜单面（下拉 / **子菜单 flyout** / 右键 / 下拉选择）逐个量：
 *   · box-shadow —— 与「浏览器自己解析 `var(--shadow-overlay)` 的结果」逐字比；
 *   · border-radius / background-color / padding —— 与令牌探针逐字比；
 *   · **规则归因** —— 哪一条 CSS 规则在画这个面的阴影与内边距；
 *   · popover 宿主 —— 看**有没有第二处阴影**在画（双影 = 观感不闭环）。
 *
 * ## 为什么用「探针元素」比，而不是手抄期望字符串
 *
 * 手抄期望值＝把令牌抄两遍 ⇒ ⇒ 令牌一改，尺子就跟着漂（失败长得像成功）。
 * ⇒ ⇒ 这里让**浏览器**解析令牌，再拿菜单面去比 ⇒ ⇒ 尺子只有一个真相源。
 *
 * ## 用法
 *
 *   node scripts/capture-menu-overlays.mjs --url=http://127.0.0.1:5199/scripts/menu-overlay-harness/index.html
 *
 * 退出码：0 ＝ 四面全部命中同一把尺；1 ＝ 有一面没命中（**闸红**）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP = path.resolve(HERE, '..');
const REPO = path.resolve(DESKTOP, '..');
const OUT = path.join(DESKTOP, 'captures', 'menu-overlay-20261218');

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const i = a.indexOf('=');
    return i < 0 ? [a.replace(/^--/, ''), true] : [a.slice(2, i), a.slice(i + 1)];
  }),
);
const URL_BASE = args.url || 'http://127.0.0.1:5199/scripts/menu-overlay-harness/index.html';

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

/** 浏览器可执行文件：先用 playwright 自带的；找不到就在 ms-playwright 里挑最新的 chromium。 */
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
    .sort();
  for (const d of dirs.reverse()) {
    for (const rel of [['chrome-win', 'chrome.exe'], ['chrome-win64', 'chrome.exe'], ['chrome-linux', 'chrome']]) {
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
    shadow: read('boxShadow', 'var(--shadow-overlay)'),
    radius: read('borderRadius', 'var(--menu-surface-radius)'),
    background: read('backgroundColor', 'hsl(var(--popover))'),
    padding: read('padding', 'var(--menu-surface-padding)'),
    maxHeight: read('maxHeight', 'var(--menu-surface-max-height)'),
  };
  probeEl.remove();

  // 归因：哪些样式规则命中了它，且声明了 padding / box-shadow。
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

  const pick = (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const parent = el.parentElement;
    return {
      role: el.getAttribute('role'),
      fullCls: el.getAttribute('class') || '',
      hasMenuSurface: el.classList.contains('menu-surface'),
      parentCls: parent ? parent.getAttribute('class') || '' : '',
      parentHasAistryxPopover: parent ? parent.classList.contains('astryx-popover') : false,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      boxShadow: cs.boxShadow,
      background: cs.backgroundColor,
      borderRadius: cs.borderRadius,
      padding: cs.padding,
      maxHeight: cs.maxHeight,
      overflowY: cs.overflowY,
      zIndex: cs.zIndex,
      borderTop: cs.borderTopWidth + ' ' + cs.borderTopStyle + ' ' + cs.borderTopColor,
      inTopLayer: !!el.closest('[popover]'),
      paddingRules: rulesFor(el, 'padding'),
      shadowRules: rulesFor(el, 'boxShadow'),
    };
  };

  const hostOf = (el) => {
    const p = el.closest('[popover]');
    const parent = el.parentElement;
    const brief = (node) => {
      if (!node) return null;
      const cs = getComputedStyle(node);
      const r = node.getBoundingClientRect();
      return {
        fullCls: node.getAttribute('class') || '',
        hasAistryxPopover: node.classList.contains('astryx-popover'),
        popoverAttr: node.getAttribute('popover'),
        boxShadow: cs.boxShadow,
        background: cs.backgroundColor,
        borderRadius: cs.borderRadius,
        padding: cs.padding,
        zIndex: cs.zIndex,
        overflow: cs.overflow,
        contain: cs.contain,
        rect: { w: Math.round(r.width), h: Math.round(r.height) },
      };
    };
    return {
      popoverAncestor: brief(p),
      directParent: brief(parent),
      chain: (() => {
        const out = [];
        let n = el;
        let depth = 0;
        while (n && depth < 6) {
          out.push(brief(n));
          n = n.parentElement;
          depth++;
        }
        return out;
      })(),
    };
  };

  const surfaces = [...document.querySelectorAll('[role=menu], [role=listbox]')].map((el) => ({
    surface: pick(el),
    host: hostOf(el),
  }));

  const rows = [...document.querySelectorAll('[role=menuitem], [role=option]')].slice(0, 4).map((el) => {
    const cs = getComputedStyle(el);
    return {
      text: (el.textContent || '').trim().slice(0, 20),
      cls: (el.getAttribute('class') || '').slice(0, 120),
      minHeight: cs.minHeight,
      padding: cs.padding,
      borderRadius: cs.borderRadius,
      fontSize: cs.fontSize,
      gap: cs.gap,
    };
  });

  return { tokens, surfaces, rows, dark: document.documentElement.classList.contains('dark') };
};

const { chromium, from } = loadPlaywright();
const executablePath = resolveExecutable(chromium);
console.log('▶ playwright：' + from + (executablePath ? '｜浏览器 ' + executablePath : '｜浏览器（用自带路径）'));
console.log('▶ 台架：' + URL_BASE);

fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch(executablePath ? { executablePath } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
page.on('response', (res) => {
  if (res.status() >= 400) logs.push('http ' + res.status() + ': ' + res.url());
});

await page.goto(URL_BASE, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForSelector('[data-testid="conversation-new-button"]', { timeout: 30000 });

const report = { url: URL_BASE, at: new Date().toISOString(), playwright: from, executablePath, probes: [], shots: [], failures: [] };

const shot = async (name) => {
  const file = path.join(OUT, name + '.png');
  await page.screenshot({ path: file });
  report.shots.push(path.relative(REPO, file).split(path.sep).join('/'));
};

const probe = async (label) => {
  const p = await page.evaluate(PROBE);
  report.probes.push({ label, ...p });
  return p;
};

/** 逐面判读：阴影档 / 圆角 / 底色 / 内边距 是否命中令牌探针。 */
function judge(label, p, faces) {
  const t = p.tokens;
  for (const face of faces) {
    const s = face.surface;
    if (!s) {
      report.failures.push(label + '｜' + face.name + '：没量到那个面');
      continue;
    }
    if (s.boxShadow !== t.shadow) {
      report.failures.push(label + '｜' + face.name + '：阴影不是浮层档（实测 ' + s.boxShadow + '）');
    }
    if (s.borderRadius !== t.radius) {
      report.failures.push(label + '｜' + face.name + '：圆角不是菜单档（实测 ' + s.borderRadius + '）');
    }
    if (s.background !== t.background) {
      report.failures.push(label + '｜' + face.name + '：底色不是 popover 档（实测 ' + s.background + '）');
    }
    if (s.padding !== t.padding) {
      report.failures.push(label + '｜' + face.name + '：内边距不是菜单档（实测 ' + s.padding + '）');
    }
    // 双影：包裹层（directParent）与 popover 祖先都不许再画一档阴影。
    for (const host of [face.host && face.host.directParent, face.host && face.host.popoverAncestor]) {
      if (!host) continue;
      if (host.boxShadow && host.boxShadow !== 'none' && host.boxShadow !== t.shadow) {
        report.failures.push(label + '｜' + face.name + '：包裹层另画了一档阴影（' + host.boxShadow + '）⇒ ⇒ 双影');
      }
      if (host.boxShadow && host.boxShadow === t.shadow && face.surface.boxShadow === t.shadow) {
        report.failures.push(label + '｜' + face.name + '：包裹层与菜单面**画了两道**浮层档阴影（' + host.fullCls.slice(0, 40) + '）⇒ ⇒ 双影（阴影比规格重一倍）');
      }
    }
  }
}

/** 找出「可见」的那个面（rect 宽高非零）。 */
const visible = (p, role) => p.surfaces.filter((x) => x.surface.role === role && x.surface.rect.w > 0 && x.surface.rect.h > 0);

for (const theme of ['dark', 'light']) {
  const isDark = theme === 'dark';
  const hasDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  if (hasDark !== isDark) {
    await page.click('[data-testid="theme-toggle"]');
    await page.waitForTimeout(400);
  }

  await shot('01-' + theme + '-idle');
  await probe(theme + '/idle');

  // ① 下拉菜单（产品的新建会话菜单）
  await page.click('[data-testid="conversation-new-button"]');
  await page.waitForTimeout(700);
  await shot('02-' + theme + '-dropdown');
  let p = await probe(theme + '/dropdown');
  judge(theme + '/dropdown', p, visible(p, 'menu').slice(0, 1).map((x) => ({ name: '下拉菜单', surface: x.surface, host: x.host })));

  // ② 子菜单（悬停子菜单行 ⇒ flyout 打开）
  const subRow = page.locator('[role="menuitem"]').filter({ hasText: /会话类型|Session type/ }).first();
  let subOpened = false;
  try {
    await subRow.hover({ timeout: 5000 });
    await page.waitForTimeout(1000);
    subOpened = true;
  } catch (e) {
    report.failures.push(theme + '/submenu：悬停子菜单行失败 ⇒ ' + e.message);
  }
  await shot('03-' + theme + '-submenu');
  p = await probe(theme + '/submenu');
  const flyouts = visible(p, 'menu');
  judge(theme + '/submenu', p, flyouts.slice(-1).map((x) => ({ name: '子菜单 flyout', surface: x.surface, host: x.host })));
  if (!subOpened || flyouts.length < 2) {
    report.failures.push(theme + '/submenu：子菜单没打开（活体实例失能，可见面数 ' + flyouts.length + '）');
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // ③ 右键菜单
  await page.click('[data-testid="cm-trigger"]', { button: 'right' });
  await page.waitForTimeout(800);
  await shot('04-' + theme + '-contextmenu');
  p = await probe(theme + '/contextmenu');
  judge(theme + '/contextmenu', p, visible(p, 'menu').slice(0, 1).map((x) => ({ name: '右键菜单', surface: x.surface, host: x.host })));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // ④ 下拉选择
  await page.click('[data-testid="select-trigger"]');
  await page.waitForTimeout(800);
  await shot('05-' + theme + '-select');
  p = await probe(theme + '/select');
  judge(theme + '/select', p, visible(p, 'listbox').slice(0, 1).map((x) => ({ name: '下拉选择', surface: x.surface, host: x.host })));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
}

await browser.close();

const reportFile = path.join(OUT, 'report.json');
fs.writeFileSync(reportFile, JSON.stringify(report, null, 2), 'utf8');
console.log('▶ 读数：' + path.relative(REPO, reportFile));
console.log('▶ 截图：' + report.shots.length + ' 张 → ' + path.relative(REPO, OUT));
if (logs.length) console.log('▶ 页面日志：\n  ' + logs.slice(0, 20).join('\n  '));
if (report.failures.length) {
  console.error('✗ 未命中同一把尺 ' + report.failures.length + ' 条：');
  for (const f of report.failures) console.error('  · ' + f);
  process.exit(1);
}
console.log('✓ 四个菜单面全部命中同一把尺（阴影 / 圆角 / 底色 / 内边距）。');
process.exit(0);
