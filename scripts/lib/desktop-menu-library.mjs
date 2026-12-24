#!/usr/bin/env node
/**
 * 桌面端**组件库统一**闸 —— 判据本体（2026-12-20 组件库统一那一刀）
 * ============================================================================
 *
 * ## 它补的是哪一格
 * ⚠️ 2026-07-15 那一刀把菜单／浮层做成 **Radix 底座**（理由：astryx 的阴影
 *   走它自己的 --shadow-low/med/high ⇒ 第二套真相源）⇒ ⇒ **2026-12-16 那个
 *   理由已被消掉**（astryx 那三个 token 现在是我们 elevation 令牌的**别名**，
 *   见 shadow-desktop/src/styles/astryxTheme.ts）⇒ ⇒ 菜单回到 astryx。
 * ⚠️ 2026-12-20 那一刀把**对话框／确认框**也换到 astryx ⇒ ⇒ 这一族把
 *   「底座＝组件库」**钉死**：改了就得改判据，不许悄悄回退。
 *
 * ## 八族判据
 *   L1 底座＝组件库 —— 四个原语必须 import 对应的 astryx 子路径；
 *      已迁走的 Radix/shadcn 包**不许**再被 import（全仓 src 面扫）
 *   L2 依赖白名单 —— package.json 里剩下的每个第三方 UI 包都必须在
 *      白名单里**带理由**；白名单里的却没装 ⇒ 过期条目 ⇒ 判红
 *   L3 手写浮层清零 —— 产品源码里不许再出现 role="dialog" /
 *      role="alertdialog" / fixed inset-0 / modal-backdrop / modal-container
 *      （例外逐条带理由）
 *   L4 **阴影残留**（静态）—— 浮层表面的投影必须来自 **--shadow-overlay**
 *      令牌（不许裸 rgba／裸数值）；对话框表面（.dialog-surface）必须
 *      走同一档；**包裹层不许画第二道影**（.astryx-popover ＝ none）
 *   L5 滚动条单一真相源 —— 只有 styles/scrollbar.css 准写滚动条规则
 *   L6 面宽上限由**侧栏宽度令牌**派生 —— 不许在菜单段写死数字
 *   L7 真渲染（可选）—— 真浏览器里逐面读回：computed 投影**逐字**等于
 *      令牌解析值；包裹层 none；滚动条槽位宽＝令牌宽；面宽 ≤ 上限
 *   L8 **维护态弹层的角色与可关性契约** —— 实测踩出来的：组件库在
 *      `purpose="required"` 档会**强制**把 role 写成 `alertdialog`
 *      （它那行 role 覆盖排在 `{...safeProps}` **之后**）⇒ ⇒ 维护态弹层
 *      若走那一档，role 会被**悄悄**从 `dialog` 改成 `alertdialog`
 *      ⇒ ⇒ 这一族把「走 blocking 档」「适配层吞掉关闭请求」
 *      「产品用例仍断言 role=dialog」三件事一起钉死
 *
 * ## 退出码
 *   0 绿 ｜ 1 红（有违规／判据失能）｜ 2 判不了（读不到／量不到 ⇒ ≠ 没问题）
 *
 * ## 用法
 *   node scripts/check-desktop-menu-library.mjs
 *   node scripts/check-desktop-menu-library.mjs --self-test
 *   node scripts/check-desktop-menu-library.mjs --render
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');

/** 判据族数（自检要印 N/N） */
export const RULE_COUNT = 8;

/* ============================================================
 * 数据／豁免表（只放「事实」与「例外」；判据本体在下面）
 * ============================================================ */

/**
 * **底座锚点** —— 四个浮层原语各必须 import 的组件库子路径。
 * ⚠️ 行为锚点＝**import 那几行**（不是类名、不是 DOM 形状）⇒ ⇒ 上游改编译
 *   产物不会让这一族红，红只因「底座真的换了」。
 */
export const COMPONENT_LIBRARY_BASES = [
  {
    rel: 'shadow-desktop/src/components/ui/dropdown-menu.tsx',
    import: '@astryxdesign/core/DropdownMenu',
    why: '下拉菜单底座（2026-12-16 组件库统一那一刀）',
  },
  {
    rel: 'shadow-desktop/src/components/ui/context-menu.tsx',
    import: '@astryxdesign/core/ContextMenu',
    why: '右键菜单底座（2026-12-16 组件库统一那一刀）',
  },
  {
    rel: 'shadow-desktop/src/components/ui/dialog.tsx',
    import: '@astryxdesign/core/Dialog',
    why: '对话框底座（2026-12-20 组件库统一那一刀）',
  },
  {
    rel: 'shadow-desktop/src/components/ui/alert-dialog.tsx',
    import: '@astryxdesign/core/Dialog',
    why: '确认框底座（2026-12-20）—— astryx 的 AlertDialog 收的是 title/description 字符串、**没有 children 槽** ⇒ ⇒ 装不下 GlobalErrorDialog 的富正文 ⇒ ⇒ 走 Dialog ＋ APG 的 alertdialog 语义（role/aria-labelledby/初始焦点落在 Cancel）',
  },
];

/**
 * **不许再出现的底座 import**（全仓 src 面扫）。
 * ⚠️ 这几个包在 master 上是「组件库统一做到一半」的残留（Radix／shadcn 与
 *   astryx 并存）⇒ ⇒ 这一族把它们**钉死**：不许回退。
 */
export const FORBIDDEN_LIBRARY_IMPORTS = [
  '@radix-ui/react-dropdown-menu',
  '@radix-ui/react-context-menu',
  '@radix-ui/react-dialog',
  '@radix-ui/react-alert-dialog',
  '@shadcn/react',
];

/**
 * **残留依赖白名单** —— package.json 里准许留下的第三方 UI 包（逐条带理由）。
 * ⚠️ 为什么要有这一族：「能清就清，保留的必须写清具体理由」是**用户定的约定**
 *   ⇒ ⇒ 光有注释不够 ⇒ ⇒ 这里把它变成**机器判据**：白名单外 ⇒ 红；
 *   白名单里却没装 ⇒ 过期条目 ⇒ 也红（免得理由挂着而包早没了）。
 */
export const RESIDUAL_UI_PACKAGES = [
  {
    pkg: '@radix-ui/react-select',
    why: '组件库 0.7.17 的单选原语（Selector／ComplexSelector／MultiSelector）是**数据驱动**的（options 数组）⇒ ⇒ 选项级 **data-value 透传不了** ⇒ ⇒ 本仓 native-select 适配层（18 处原生 select）与 e2e 判据**读不到真值** ⇒ ⇒ 换它要连判据与 27 个调用点一起重写',
    followUp: '后续刀：① 选项级 data-value 的替代抓手 ② 9 个 Select ＋ 18 个 NativeSelect 调用点的形状迁移 ③ 四个菜单面那把尺重新推导 ④ 六个菜单面的真渲染读数重取',
  },
];

/**
 * **手写浮层的禁止写法** —— 产品源码里出现即红（例外见下面）。
 */
export const HAND_WRITTEN_OVERLAY_BANS = [
  { pattern: 'role="dialog"', label: '手写对话框 role' },
  { pattern: "role='dialog'", label: '手写对话框 role（单引号）' },
  // ⚠️ **不ban role="alertdialog"** —— 组件库的 <dialog> 上标 role=alertdialog
  //   是 **APG 语义**（确认框该有的角色）⇒ ⇒ 不是「手写浮层」⇒ ⇒ 不禁。
  { pattern: 'fixed inset-0', label: '手写整屏浮层' },
  { pattern: 'modal-backdrop', label: '手写遮罩类（整仓零 CSS 定义）' },
  { pattern: 'modal-container', label: '手写容器类（整仓零 CSS 定义）' },
];

/**
 * **手写浮层的例外** —— 逐条带理由；理由不许是「懒得改」。
 */
export const HAND_WRITTEN_OVERLAY_ALLOWLIST = [
  {
    rel: 'shadow-desktop/src/components/PWAInstallPrompt.tsx',
    pattern: 'role="dialog"',
    why: '**角落横幅 / toast 形态**（不是模态，也没有触发器可锚）⇒ ⇒ 组件库的对话框原语（模态 ＋ 焦点陷阱）装不下 ⇒ ⇒ 保留自制；表面已归浮层档（--shadow-overlay）',
  },
  {
    rel: 'shadow-desktop/src/components/ui/loading.tsx',
    pattern: 'fixed inset-0',
    why: '**整页加载幕布**（不是模态对话框）⇒ ⇒ 组件库的 Overlay 是「贴在某个表面上的浮层」，不是整页幕布 ⇒ ⇒ 保留自制（内容是组件库的 Spinner）',
  },
  {
    rel: 'shadow-desktop/src/components/StartupScreen.tsx',
    pattern: 'fixed inset-0',
    why: '**启动画面的退场层**（全程 pointer-events: none，页面已经在下面挂好）⇒ ⇒ 模态原语的遮罩／Esc／焦点陷阱一样都用不上 ⇒ ⇒ 保留自制',
  },
  {
    rel: 'shadow-desktop/src/components/pet/PetSurface.tsx',
    pattern: 'fixed inset-0',
    why: '**桌宠小窗自己的整页层**（另一个原生窗口，不是一个页面里的浮层）⇒ ⇒ 模态原语在这里没有意义 ⇒ ⇒ 保留自制',
  },
];

/** 阴影族：浮层表面的投影必须来自这个令牌（**不许**裸 rgba／裸数值）。 */
export const OVERLAY_SHADOW_TOKEN = '--shadow-overlay';

/** 阴影族：这些文件里必须出现的「表面走浮层档」证据（每一处一个标记）。 */
export const OVERLAY_SHADOW_ANCHORS = [
  {
    rel: 'shadow-desktop/src/styles/overlays.css',
    marker: 'box-shadow: var(--shadow-overlay)',
    why: '**浮层投影的唯一出处**（菜单面／对话框面／浮条全在这一条规则里）'
      + '—— 2026-12-24 之前这三族各自声明（menus.css ＋ index.css ＋ Tailwind 工具类）'
      + '⇒ ⇒ 「同一个浮层语言」有三个拼法 ⇒ ⇒ 修了很久还没修完',
  },
  {
    rel: 'shadow-desktop/src/styles/overlays.css',
    marker: '.menu-surface',
    why: '菜单面（四个面共用那把尺）的表面类 —— 投影由上面那一条统一给',
  },
  {
    rel: 'shadow-desktop/src/styles/overlays.css',
    marker: '.dialog-surface',
    why: '对话框面（.dialog-surface）的表面类 —— 组件库那一族自己画的是 --shadow-high ⇒ ⇒ 必须钉到浮层档',
  },
  {
    rel: 'shadow-desktop/src/styles/overlays.css',
    marker: 'box-shadow: none',
    why: '**包裹层不许画第二道影**（.astryx-popover）—— 这一条就是「双影」的真因',
  },
];

/** 滚动条真身（唯一准许写滚动条规则的文件）。 */
export const SCROLLBAR_CSS = 'shadow-desktop/src/styles/scrollbar.css';

/** 滚动条族：这些写法只准出现在上面那一个文件里。 */
export const SCROLLBAR_WRITERS = ['::-webkit-scrollbar', 'scrollbar-width:', 'scrollbar-color:'];

/** 宽度族：上限必须由侧栏令牌派生（这两条是行为锚点）。 */
export const TOKENS_CSS = 'shadow-desktop/src/styles/tokens.css';
export const DESIGN_TOKENS_JSON = 'design-tokens.json';
export const WIDTH_DERIVATION = '--menu-surface-max-width: var(--sidebar-width)';
export const SIDEBAR_TOKEN = '--sidebar-width';

/* ============================================================
 * 判据本体
 * ============================================================ */

function V(kind, rel, line, text, why) {
  return { kind, rel, line: line || 0, text: text || '', why };
}

function readRel(root, rel) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) return null;
  return fs.readFileSync(p, 'utf8');
}

function listSourceFiles(root, relDir, exts) {
  const dir = path.join(root, relDir);
  const out = [];
  const walk = (d) => {
    let entries = [];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name === 'dist' || e.name === 'target') continue;
        walk(full);
      } else if (exts.some((x) => e.name.endsWith(x))) {
        out.push(path.relative(root, full).split(path.sep).join('/'));
      }
    }
  };
  walk(dir);
  return out;
}

/**
 * **注释剥离** —— 判据看的是**代码**，不是注释里写的字样。
 *
 * ⚠️ 为什么需要：像「旧外壳那两个类名（.modal-backdrop / .modal-container）整仓
 *   零 CSS 定义」这类**说明性注释**里会出现被禁的字样 ⇒ ⇒ 不剥离 ⇒ ⇒
 *   闸会把**注释**判成违规 ⇒ ⇒ 那就是「失败长得像成功」的另一种：
 *   改注释就能改判据 ⇒ ⇒ 不可接受。
 *
 * ⚠️ CSS 的注释与 TS 的注释都剥（CSS 用 `/* … *\/`；TS 用 `//` 与块注释）。
 */
export function stripComments(text) {
  if (typeof text !== 'string') return text;
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\r\n]*/g, '$1 ');
}

function lineOf(text, needle) {
  const idx = text.indexOf(needle);
  if (idx < 0) return 0;
  return text.slice(0, idx).split(/\r?\n/).length;
}

/* ---------- L1 底座＝组件库 ---------- */
export function ruleComponentLibraryBase({ root, sources, bases, forbidden }) {
  const violations = [];
  for (const b of bases) {
    const text = sources[b.rel];
    if (text === undefined || text === null) {
      violations.push(V('base-missing', b.rel, 0, b.import, '⇒ ⇒ 这个原语文件不在 ⇒ ⇒ 判不了 ⇒ ⇒ 不许当干净。'));
      continue;
    }
    if (!text.includes(b.import)) {
      violations.push(
        V('base-not-library', b.rel, lineOf(text, 'import'), b.import,
          '⇒ ⇒ 底座**不是**组件库 ⇒ ⇒ 这一族不许放行（改了就得改判据，不许悄悄回退）。'),
      );
    }
  }
  for (const rel of Object.keys(sources)) {
    const text = stripComments(sources[rel]);
    for (const pkg of forbidden) {
      if (text.includes("'" + pkg + "'") || text.includes('"' + pkg + '"') || text.includes(pkg + '/')) {
        violations.push(
          V('forbidden-import', rel, lineOf(text, pkg), pkg,
            '⇒ ⇒ 这个底座**已经迁到组件库**了 ⇒ ⇒ 不许再 import（回退会被当场逮到）。'),
        );
      }
    }
  }
  return violations;
}

/* ---------- L2 依赖白名单 ---------- */
export function ruleResidualDependencyList({ pkgJson, whitelist }) {
  const violations = [];
  const deps = Object.assign({}, pkgJson.dependencies || {}, pkgJson.devDependencies || {});
  // ⚠️ **只管「非默认库」的第三方 UI 包** —— astryx 是**默认组件库**（用户定的），
  //   它当然在 package.json 里 ⇒ ⇒ 不进白名单检查的范围。
  const uiPkgRe = /^(@radix-ui\/|@shadcn\/)/;
  const allowed = new Set(whitelist.map((w) => w.pkg));
  for (const name of Object.keys(deps)) {
    if (!uiPkgRe.test(name)) continue;
    if (allowed.has(name)) continue;
    violations.push(
      V('unlisted-ui-package', 'shadow-desktop/package.json', 0, name,
        '⇒ ⇒ 这个第三方 UI 包**不在白名单里** ⇒ ⇒ 要么清掉，要么把「保留理由」写进判据白名单（不许静默保留）。'),
    );
  }
  for (const w of whitelist) {
    if (!deps[w.pkg]) {
      violations.push(
        V('stale-whitelist-entry', 'shadow-desktop/package.json', 0, w.pkg,
          '⇒ ⇒ 白名单里写着这个包，但它**已经不在依赖里** ⇒ ⇒ 过期条目 ⇒ ⇒ 判红（免得理由挂着而包早没了）。'),
      );
    }
  }
  return violations;
}

/* ---------- L3 手写浮层清零 ---------- */
export function ruleNoHandWrittenOverlays({ sources, bans, allowlist }) {
  const violations = [];
  for (const rel of Object.keys(sources)) {
    const text = stripComments(sources[rel]);
    for (const ban of bans) {
      if (!text.includes(ban.pattern)) continue;
      const exemption = allowlist.find((a) => a.rel === rel && a.pattern === ban.pattern);
      if (exemption) continue;
      violations.push(
        V('hand-written-overlay', rel, lineOf(text, ban.pattern), ban.pattern,
          '⇒ ⇒ 这是**手写浮层** ⇒ ⇒ 必须走组件库原语（或在例外表里写清理由）。'),
      );
    }
  }
  return violations;
}

/* ---------- L4 阴影残留（静态） ---------- */
export function ruleOverlayShadowResidue({ sources, anchors, token }) {
  const violations = [];
  for (const a of anchors) {
    const text = sources[a.rel];
    if (text === undefined || text === null) {
      violations.push(V('shadow-anchor-missing', a.rel, 0, a.marker, '⇒ ⇒ 这个文件不在 ⇒ ⇒ 判不了 ⇒ ⇒ 不许当干净。'));
      continue;
    }
    if (!text.includes(a.marker)) {
      violations.push(
        V('shadow-anchor-missing', a.rel, lineOf(text, 'box-shadow'), a.marker,
          '⇒ ⇒ 读不到「' + a.why + '」的证据 ⇒ ⇒ 判不了 ⇒ ⇒ 不许当干净。'),
      );
    }
  }
  // ⚠️ **裸 rgba 阴影**：浮层表面不许自己写死颜色。
  for (const rel of Object.keys(sources)) {
    if (rel.endsWith('styles/tokens.css')) continue; // 令牌真身（颜色就在那里）
    const text = stripComments(sources[rel]);
    const re = /box-shadow\s*:[^;\n]*rgba\(/gi;
    let m;
    while ((m = re.exec(text)) !== null) {
      violations.push(
        V('raw-rgba-shadow', rel, lineOf(text, m[0]), m[0].trim(),
          '⇒ ⇒ 浮层投影**不许写死 rgba** ⇒ ⇒ 必须走 ' + token + ' 令牌。'),
      );
    }
  }
  return violations;
}

/* ---------- L5 滚动条单一真相源 ---------- */
export function ruleScrollbarSingleSource({ sources, truthSource, writers }) {
  const violations = [];
  for (const rel of Object.keys(sources)) {
    if (rel === truthSource) continue;
    // ⚠️ **令牌文件不算第二处** —— 那里写的是**取值**（--scrollbar-width: 10px），
    //   不是**规则**（::-webkit-scrollbar{…}）⇒ ⇒ 不算第二处真相源。
    if (rel.endsWith('styles/tokens.css')) continue;
    const text = stripComments(sources[rel]);
    for (const w of writers) {
      if (!text.includes(w)) continue;
      violations.push(
        V('second-scrollbar-source', rel, lineOf(text, w), w,
          '⇒ ⇒ 滚动条规则的**唯一真相源**是 ' + truthSource + ' ⇒ ⇒ 别处写了就是第二处 ⇒ ⇒ 判红。'),
      );
    }
  }
  return violations;
}

/* ---------- L6 面宽上限由侧栏令牌派生 ---------- */
export function ruleWidthCapDerivedFromSidebar({ tokensCss, designTokens }) {
  const violations = [];
  if (tokensCss === null) {
    violations.push(V('width-token-missing', TOKENS_CSS, 0, WIDTH_DERIVATION, '⇒ ⇒ 读不到令牌文件 ⇒ ⇒ 判不了。'));
    return violations;
  }
  if (!tokensCss.includes(WIDTH_DERIVATION)) {
    violations.push(
      V('width-cap-not-derived', TOKENS_CSS, lineOf(tokensCss, '--menu-surface-max-width'), WIDTH_DERIVATION,
        '⇒ ⇒ 面宽上限**必须**由 ' + SIDEBAR_TOKEN + ' 派生 ⇒ ⇒ 不许在菜单段写死数字。'),
    );
  }
  if (!tokensCss.includes(SIDEBAR_TOKEN + ':')) {
    violations.push(
      V('sidebar-token-missing', TOKENS_CSS, 0, SIDEBAR_TOKEN, '⇒ ⇒ 侧栏宽度令牌不在 ⇒ ⇒ 派生链断了 ⇒ ⇒ 判不了。'),
    );
  }
  if (designTokens !== null) {
    const menu = designTokens.menu || {};
    const raw = JSON.stringify(menu);
    if (/"surfaceMaxWidth"\s*:\s*"[^"]*\d/.test(raw)) {
      violations.push(
        V('width-cap-hardcoded', DESIGN_TOKENS_JSON, 0, 'menu.surfaceMaxWidth',
          '⇒ ⇒ 设计令牌里**不许**写死面宽上限 ⇒ ⇒ 上限只能由 layout.sidebarWidth 派生。'),
      );
    }
  }
  return violations;
}

/* ---------- 真渲染那一族（L7）：判读报告 ---------- */
export function judgeRenderReport(report, { token }) {
  const violations = [];
  const cases = (report && report.cases) || [];
  for (const c of cases) {
    const rel = '真渲染:' + c.case;
    if (c.shadowMatchesToken === false) {
      violations.push(
        V('render-shadow-not-token', rel, 0, c.boxShadow,
          '⇒ ⇒ 真渲染里这一面的投影**不等于** ' + token + ' 解析出来的值 ⇒ ⇒ 阴影残留（或换档）⇒ ⇒ 判红。'),
      );
    }
    if (c.wrapperShadowIsNone === false) {
      violations.push(
        V('render-wrapper-shadow', rel, 0, c.wrapperBoxShadow,
          '⇒ ⇒ **包裹层画了影** ⇒ ⇒ 与菜单面那道叠起来 ＝ 双影 ⇒ ⇒ 这正是「菜单怎么还是有阴影」的机理。'),
      );
    }
    if (typeof c.scrollbarGutter === 'number' && c.scrollbarWidthToken) {
      const expected = parseInt(c.scrollbarWidthToken, 10);
      const scrolls = c.scrollbarGutter > 0;
      if (scrolls && Number.isFinite(expected) && c.scrollbarGutter !== expected) {
        violations.push(
          V('render-scrollbar-width', rel, 0, String(c.scrollbarGutter) + 'px',
            '⇒ ⇒ 滚动条槽位宽 ' + c.scrollbarGutter + 'px ≠ 令牌 ' + expected + 'px ⇒ ⇒ 滚动条没走全局那一套。'),
        );
      }
    }
    if (c.capToken && typeof c.width === 'number') {
      const cap = parseInt(c.capToken, 10);
      if (Number.isFinite(cap) && c.width > cap) {
        violations.push(
          V('render-width-over-cap', rel, 0, c.width + 'px',
            '⇒ ⇒ 面宽 ' + c.width + 'px > 上限 ' + cap + 'px ⇒ ⇒ 判红。'),
        );
      }
    }
  }
  // ⚠️ **滚动条真身**：页面上**真的在滚**的容器 ⇒ ⇒ 槽位宽必须等于令牌宽
  //   （标准属性 ＋ WebKit 私有伪元素两套互斥 ⇒ ⇒ Chromium 走私有那一支）
  for (const sc of (report && report.scrollers) || []) {
    const expected = parseInt(sc.token, 10);
    if (Number.isFinite(expected) && sc.gutterY !== expected) {
      violations.push(
        V('render-scrollbar-width', '真渲染:滚动容器 ' + sc.tag + (sc.cls ? '.' + sc.cls : ''), 0,
          String(sc.gutterY) + 'px',
          '⇒ ⇒ 这个容器**真的在滚**，可它的滚动条槽位是 ' + sc.gutterY + 'px ≠ 令牌 ' + expected +
          'px ⇒ ⇒ 滚动条没走全局那一套 ⇒ ⇒ 判红。'),
      );
    }
  }
  return violations;
}

/**
 * **维护态弹层的角色与可关性契约**（2026-12-20 组件库统一那一刀的实测）
 *
 * ⚠️ **为什么要有这一族** —— 实测事实：组件库 `<dialog>` 上那行
 *   `{...(purpose === 'required' ? {role: 'alertdialog'} : undefined)}`
 *   **排在 `{...safeProps}` 之后** ⇒ ⇒ 组件库自己写的 role **覆盖**调用点
 *   给的 role ⇒ ⇒ 维护态弹层（存储迁移）若走 `required` 档，它的 role 会被
 *   **悄悄**从 `dialog` 变成 `alertdialog` ⇒ ⇒ 产品既有契约
 *   （`MemoryStorageCard` 那条用例断言 `findByRole('dialog')`）就红了
 *   ⇒ ⇒ 处置是**本仓适配层加一档 `blocking`**（组件库的 `form` 档
 *   ＋ 关闭请求一律吞掉 ＋ role 固定 `dialog`），**不是**改产品用例。
 *   ⇒ ⇒ 这一族把那三件事**钉死**：谁把它改回 `required`（或把「吞掉关闭
 *   请求」那行删了、或把产品用例改成 alertdialog）⇒ ⇒ 判红。
 */
export const BLOCKING_OVERLAY_CONTRACT = [
  {
    rel: 'shadow-desktop/src/components/settings/StorageMigrationDialog.tsx',
    mustContain: ['purpose="blocking"'],
    mustNotContain: ['purpose="required"'],
    why: '维护态弹层（存储迁移）必须走 blocking 档（不可关 ＋ role 仍是 dialog）',
  },
  {
    rel: 'shadow-desktop/src/components/ui/dialog.tsx',
    mustContain: [
      "isBlocking ? 'form' : purpose",
      'if (isBlocking) return;',
      "role ?? 'dialog'",
    ],
    mustNotContain: [],
    why: '适配层必须把 blocking 档映射成「组件库 form ＋ 吞掉关闭请求 ＋ role 固定 dialog」',
  },
  {
    rel: 'shadow-desktop/src/components/settings/__tests__/MemoryStorageCard.test.tsx',
    mustContain: ["findByRole('dialog')"],
    mustNotContain: [],
    why: '产品用例必须仍断言 role=dialog（**不许**为了让改造通过而改判据）',
  },
];

/* ---------- L8 维护态弹层的角色与可关性契约 ---------- */
export function ruleBlockingOverlayContract({ sources, contract }) {
  const violations = [];
  for (const c of contract) {
    const raw = sources[c.rel];
    if (raw === undefined || raw === null) {
      violations.push(
        V('blocking-contract-missing', c.rel, 0, c.mustContain.join(' | '),
          '⇒ ⇒ 这个文件不在 ⇒ ⇒ 判不了 ⇒ ⇒ 不许当干净。'),
      );
      continue;
    }
    // ⚠️ **剥注释再判** —— 说明性注释里出现「purpose="required"」是**解释**
    //   （为什么不用它），不是**违规** ⇒ ⇒ 改注释不许改判据。
    const text = stripComments(raw);
    for (const needle of c.mustContain) {
      if (text.includes(needle)) continue;
      violations.push(
        V('blocking-contract-missing', c.rel, lineOf(text, needle), needle,
          '⇒ ⇒ ' + c.why + ' ⇒ ⇒ 读不到「' + needle + '」⇒ ⇒ 判红。'),
      );
    }
    for (const needle of c.mustNotContain || []) {
      if (!text.includes(needle)) continue;
      violations.push(
        V('blocking-contract-banned', c.rel, lineOf(text, needle), needle,
          '⇒ ⇒ ' + c.why + ' ⇒ ⇒ 不许出现「' + needle + '」⇒ ⇒ 判红。'),
      );
    }
  }
  return violations;
}

/* ---------- 正控（变异用例）：每族坏法必须被逮住 ---------- */
export function makeContext(root) {
  const sources = {};
  for (const rel of listSourceFiles(root, 'shadow-desktop/src', ['.ts', '.tsx', '.css'])) {
    sources[rel] = readRel(root, rel);
  }
  const pkgPath = path.join(root, 'shadow-desktop/package.json');
  const pkgJson = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, 'utf8')) : {};
  const designPath = path.join(root, DESIGN_TOKENS_JSON);
  const designTokens = fs.existsSync(designPath) ? JSON.parse(fs.readFileSync(designPath, 'utf8')) : null;
  return {
    root,
    sources,
    pkgJson,
    designTokens,
    tokensCss: readRel(root, TOKENS_CSS),
    menusCss: readRel(root, 'shadow-desktop/src/styles/menus.css'),
    indexCss: readRel(root, 'shadow-desktop/src/index.css'),
    scrollbarCss: readRel(root, SCROLLBAR_CSS),
  };
}

function runRules(ctx) {
  const violations = []
    .concat(ruleComponentLibraryBase({
      root: ctx.root,
      sources: ctx.sources,
      bases: COMPONENT_LIBRARY_BASES,
      forbidden: FORBIDDEN_LIBRARY_IMPORTS,
    }))
    .concat(ruleResidualDependencyList({ pkgJson: ctx.pkgJson, whitelist: RESIDUAL_UI_PACKAGES }))
    .concat(ruleNoHandWrittenOverlays({
      sources: ctx.sources,
      bans: HAND_WRITTEN_OVERLAY_BANS,
      allowlist: HAND_WRITTEN_OVERLAY_ALLOWLIST,
    }))
    .concat(ruleOverlayShadowResidue({
      sources: ctx.sources,
      anchors: OVERLAY_SHADOW_ANCHORS,
      token: OVERLAY_SHADOW_TOKEN,
    }))
    .concat(ruleScrollbarSingleSource({
      sources: ctx.sources,
      truthSource: SCROLLBAR_CSS,
      writers: SCROLLBAR_WRITERS,
    }))
    .concat(ruleWidthCapDerivedFromSidebar({ tokensCss: ctx.tokensCss, designTokens: ctx.designTokens }))
    .concat(ruleBlockingOverlayContract({ sources: ctx.sources, contract: BLOCKING_OVERLAY_CONTRACT }));
  return violations;
}

export const POSITIVE_CONTROLS = [
  {
    rule: 'L1',
    name: '负控 L1：把下拉菜单的底座换回 Radix ⇒ 必须判红',
    apply: (ctx) => {
      ctx.sources['shadow-desktop/src/components/ui/dropdown-menu.tsx'] =
        "import * as P from '@radix-ui/react-dropdown-menu';\nexport default P;\n";
    },
  },
  {
    rule: 'L1',
    name: '负控 L1：产品源码里 import 已迁走的 @radix-ui/react-dialog ⇒ 必须判红',
    apply: (ctx) => {
      ctx.sources['shadow-desktop/src/components/ui/dialog.tsx'] =
        "import * as P from '@radix-ui/react-dialog';\nexport default P;\n";
    },
  },
  {
    rule: 'L2',
    name: '负控 L2：往 package.json 里塞一个白名单外的第三方 UI 包 ⇒ 必须判红',
    apply: (ctx) => {
      ctx.pkgJson.dependencies['@radix-ui/react-tooltip'] = '1.0.0';
    },
  },
  {
    rule: 'L2',
    name: '负控 L2：白名单里的包其实没装（过期条目）⇒ 必须判红',
    apply: (ctx) => {
      delete ctx.pkgJson.dependencies['@radix-ui/react-select'];
    },
  },
  {
    rule: 'L3',
    name: '负控 L3：产品源码里再写一个 role="dialog" ⇒ 必须判红',
    apply: (ctx) => {
      ctx.sources['shadow-desktop/src/components/SomeOverlay.tsx'] =
        '<div role="dialog" className="fixed inset-0" />;\n';
    },
  },
  {
    rule: 'L4',
    name: '负控 L4：对话框表面不走浮层档（阴影锚点被删）⇒ 必须判红',
    apply: (ctx) => {
      // ⚠️ 2026-12-24：锚点搬到 styles/overlays.css（浮层投影的**唯一出处**）
      //   ⇒ ⇒ 这一条变异也得改同一处，否则它改不到任何锚点（判据被掏空而不自知）。
      ctx.sources['shadow-desktop/src/styles/overlays.css'] =
        '.overlay-surface, .menu-surface, .dialog-surface {}\n.astryx-popover { box-shadow: none !important; }\n';
    },
  },
  {
    rule: 'L4',
    name: '负控 L4：浮层表面写死 rgba 阴影 ⇒ 必须判红',
    apply: (ctx) => {
      ctx.sources['shadow-desktop/src/styles/menus.css'] =
        '.menu-surface { box-shadow: rgba(0,0,0,0.5) !important; }\n';
    },
  },
  {
    rule: 'L5',
    name: '负控 L5：菜单文件里自带一条滚动条规则 ⇒ 必须判红',
    apply: (ctx) => {
      ctx.sources['shadow-desktop/src/styles/menus.css'] =
        '.menu-surface { }\n::-webkit-scrollbar { width: 8px; }\n';
    },
  },
  {
    rule: 'L6',
    name: '负控 L6：面宽上限改成写死数字（不再由侧栏令牌派生）⇒ 必须判红',
    apply: (ctx) => {
      ctx.tokensCss = (ctx.tokensCss || '').replace(
        '--menu-surface-max-width: var(--sidebar-width);',
        '--menu-surface-max-width: 260px;',
      );
    },
  },
  {
    rule: 'L8',
    name: '负控 L8：维护态弹层改回 purpose="required"（组件库会强制 role=alertdialog）⇒ 必须判红',
    apply: (ctx) => {
      ctx.sources['shadow-desktop/src/components/settings/StorageMigrationDialog.tsx'] =
        'export function StorageMigrationDialog() { return <Dialog open purpose="required" />; }\n';
    },
  },
  {
    rule: 'L8',
    name: '负控 L8：适配层把「blocking 档吞掉关闭请求」那行删了 ⇒ 必须判红',
    apply: (ctx) => {
      ctx.sources['shadow-desktop/src/components/ui/dialog.tsx'] =
        "const astryxPurpose = isBlocking ? 'form' : purpose;\n" +
        "const roleAttr = isBlocking ? (role ?? 'dialog') : role;\n";
    },
  },
  {
    rule: 'L8',
    name: '负控 L8：产品用例把 role=dialog 改成 alertdialog（判据被弱化）⇒ 必须判红',
    apply: (ctx) => {
      ctx.sources['shadow-desktop/src/components/settings/__tests__/MemoryStorageCard.test.tsx'] =
        "const dialog = await screen.findByRole('alertdialog');\n";
    },
  },
];

export function runPositiveControls(root = REPO_ROOT) {
  const results = [];
  for (const c of POSITIVE_CONTROLS) {
    const ctx = makeContext(root);
    c.apply(ctx);
    const violations = runRules(ctx);
    const caught = violations.some((v) => v.kind && ruleKindOf(v) === c.rule);
    results.push({ name: c.name, rule: c.rule, caught, violations });
  }
  return { total: results.length, failed: results.filter((r) => !r.caught), results };
}

function ruleKindOf(violation) {
  const map = {
    'base-not-library': 'L1',
    'base-missing': 'L1',
    'forbidden-import': 'L1',
    'unlisted-ui-package': 'L2',
    'stale-whitelist-entry': 'L2',
    'hand-written-overlay': 'L3',
    'shadow-anchor-missing': 'L4',
    'raw-rgba-shadow': 'L4',
    'second-scrollbar-source': 'L5',
    'width-cap-not-derived': 'L6',
    'width-cap-hardcoded': 'L6',
    'sidebar-token-missing': 'L6',
    'blocking-contract-missing': 'L8',
    'blocking-contract-banned': 'L8',
  };
  return map[violation.kind] || '';
}

export function runGate({ root = REPO_ROOT } = {}) {
  const ctx = makeContext(root);
  const violations = runRules(ctx);
  const controls = runPositiveControls(root);
  return {
    root,
    files: Object.keys(ctx.sources).length,
    violations,
    controls,
    cannotJudge: [],
  };
}
