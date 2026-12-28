#!/usr/bin/env node
/**
 * 桌面端菜单浮层**宽度**闸 —— 判据本体。
 * ============================================================================
 *
 * ## 它补的是哪一格
 * ⚠️ 2026-12-17 宽度那一刀把「浮层宽度 ≤ 侧栏宽度」这条规则写进了
 *   menus.css（`max-width: var(--menu-surface-max-width)`）
 *   ⇒ ⇒ **但没有任何闸卡它** ⇒ ⇒ 删掉那一行，普通跑仍然 EXIT=0
 *   ⇒ ⇒ 「宽度」那一格是**瞎的**。
 * ⇒ ⇒ 本刀补两件事：
 *   ❶ **规则本身**改成**构造性成立** —— 侧栏宽度、浮层宽度上限、触发器宽
 *      三条**从同一个令牌出**（`--sidebar-width` ⇒ 派生）⇒ ⇒ 不再是两处
 *      数字碰巧相等；
 *   ❷ **给这一格造闸** —— 五族静态判据（规则写对了没有）＋
 *      一族真渲染判据（渲染出来真的没超宽没有）。
 *
 * ## 为什么静态判据不算够
 * ⚠️ 宽度这件事**只有真浏览器能量**（jsdom 没有布局 ⇒ 量出 0）
 *   ⇒ ⇒ 静态判据只能证明「上限写在那里」
 *   ⇒ ⇒ 证明不了「渲染出来确实没超宽」
 *   ⇒ ⇒ 所以真渲染那一层是**主判据**，静态那一层是**兜底**。
 *
 * ## 判据族
 *   W1 宽度三条口径同源（令牌链：侧栏 ⇒ 上限 ⇒ 触发器上限）
 *   W2 四个菜单面都被上限覆盖（表面／listbox／popper 外壳／viewport）
 *   W3 侧栏宽度吃同一个令牌（主导航侧栏 ＋ 对话页第二列）
 *   W4 触发器宽口径来自同一令牌（select.tsx 不许再写「面板＝触发器宽」）
 *   W5 浮层宽度不再散落成 px 常量（menuWidth／className 宽度）
 *   W6 真渲染量测（浏览器里逐个菜单面量宽度）
 *
 * ## 退出码
 *   0 绿 ｜ 1 红（有违规）｜ 2 判不了（读不到／量不到 ⇒ ≠ 没问题）
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  RULE_COUNT,
  TOKENS_JSON,
  TOKENS_CSS,
  MENU_CSS,
  LAYOUT_TSX,
  CONVERSATION_PAGE,
  SELECT_TSX,
  DROPDOWN_TSX,
  CONTEXT_TSX,
  RETIRED_CREATE_MENU_TSX,
  DESKTOP_SRC,
  SIDEBAR_TOKEN,
  MAX_WIDTH_TOKEN,
  TRIGGER_WIDTH_TOKEN,
  PREFERRED_WIDTH_TOKEN,
  SIDEBAR_TOKEN_KEY,
  SIDEBAR_WIDTH_CLASS,
  LITERAL_LENGTH_RE,
  LITERAL_W_ARBITRARY_RE,
  LITERAL_W_SCALE_RE,
} from './desktop-menu-width-registry.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');

const V = (kind, rel, line, text, why) => ({ kind, rel, line, text, why });

export function readRel(root, rel) {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf8');
  } catch {
    return null;
  }
}

export function listFiles(root, relDir, exts) {
  const out = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (exts.some((x) => e.name.endsWith(x))) {
        out.push(path.relative(root, p).split(path.sep).join('/'));
      }
    }
  };
  walk(path.join(root, relDir));
  return out.sort();
}

/** CSS 注释剥掉（注释里的话不算规则）。 */
export function stripCssComments(src) {
  return String(src || '').replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * 取一个文件里**真正生效的 className 值**（只认属性，不认注释）。
 * ⚠️ 为什么不能全篇扫字面量：注释里写着「此前是 w-[280px]」是**病史**，
 *   不是代码 ⇒ ⇒ 扫全文会拿病史当现行 ⇒ ⇒ 假红。
 */
export function classNameValues(text) {
  const out = [];
  const src = String(text || '');
  for (const m of src.matchAll(/className\s*=\s*"([^"]*)"/g)) out.push(m[1]);
  for (const m of src.matchAll(/className\s*=\s*\{([\s\S]{0,600}?)\}/g)) {
    for (const s of m[1].matchAll(/'([^']*)'|"([^"]*)"/g)) {
      out.push(s[1] !== undefined ? s[1] : s[2]);
    }
  }
  return out;
}

/**
 * 取某个标签（例：`aside`）上的 className 值。
 * ⚠️ 为什么按标签取：**判据要钉「谁画的那一道」** —— 侧栏的宽度规则只该
 *   管侧栏那个元素 ⇒ ⇒ 全篇扫 className 会把图标槽的 `w-[18px]` 之类
 *   也算进来 ⇒ ⇒ 假红 ⇒ ⇒ 那道闸就没人信了。
 */
export function elementClassNameValues(text, tag) {
  const out = [];
  const re = new RegExp('<' + tag + '\\b[^>]*>', 'g');
  for (const m of String(text || '').matchAll(re)) {
    const tagText = m[0];
    const cm = /className\s*=\s*"([^"]*)"/.exec(tagText);
    if (cm) {
      out.push(cm[1]);
      continue;
    }
    const cm2 = /className\s*=\s*\{([\s\S]{0,400}?)\}/.exec(tagText);
    if (cm2) {
      for (const s of cm2[1].matchAll(/'([^']*)'|"([^"]*)"/g)) {
        out.push(s[1] !== undefined ? s[1] : s[2]);
      }
    }
  }
  return out;
}

/** 取一个文件里某个 JSX 属性的**值**（只认属性，不认注释）。 */
export function attrValues(text, attr) {
  const out = [];
  const re = new RegExp('\\b' + attr + '\\s*=\\s*(?:"([^"]*)"|\{([^}]*)\})', 'g');
  for (const m of String(text || '').matchAll(re)) {
    out.push(m[1] !== undefined ? m[1] : m[2]);
  }
  return out;
}

/** 一个 className 值里有没有「写死的宽度」。 */
export function literalWidthsIn(value) {
  const hits = [];
  for (const m of String(value || '').matchAll(LITERAL_W_ARBITRARY_RE)) hits.push(m[0]);
  for (const m of String(value || '').matchAll(LITERAL_W_SCALE_RE)) hits.push(m[0]);
  return hits;
}

/* ============================ W1 宽度三条口径同源 ============================ */

export function ruleWidthTokenChain({ tokensJson, tokensCss }) {
  const violations = [];
  if (tokensJson == null) {
    violations.push(V('width-token-source-unreadable', TOKENS_JSON, 0, '读不到 ' + TOKENS_JSON,
      '⇒ ⇒ 宽度口径的真相源读不到 ⇒ ⇒ 三条口径是不是同源**判不了** ⇒ ⇒ 不许当干净。'));
    return violations;
  }
  let parsed = null;
  try {
    parsed = JSON.parse(tokensJson);
  } catch (e) {
    violations.push(V('width-token-source-unparsable', TOKENS_JSON, 0, 'JSON 解析失败：' + (e && e.message ? e.message : String(e)),
      '⇒ ⇒ 令牌源读不出来 ⇒ ⇒ 宽度口径有没有源**判不了** ⇒ ⇒ 不许当干净。'));
    return violations;
  }
  const layout = parsed && parsed.layout ? parsed.layout : null;
  const sidebar = layout ? layout[SIDEBAR_TOKEN_KEY] : null;
  if (!sidebar || !LITERAL_LENGTH_RE.test(String(sidebar).trim())) {
    violations.push(V('sidebar-width-token-missing', TOKENS_JSON, 0,
      'layout.' + SIDEBAR_TOKEN_KEY + ' = ' + JSON.stringify(sidebar),
      '⇒ ⇒ **侧栏宽度没有令牌** ⇒ ⇒ 浮层宽度上限就只能写死一个数字 ⇒ ⇒ 「浮层宽度 ≤ 侧栏宽度」退回成两处数字碰巧相等 ⇒ ⇒ 改一处忘另一处就漂。'));
    return violations;
  }
  if (tokensCss == null) {
    violations.push(V('width-token-css-unreadable', TOKENS_CSS, 0, '读不到 ' + TOKENS_CSS,
      '⇒ ⇒ 生成的令牌读不到 ⇒ ⇒ 派生链是不是真的连上了**判不了** ⇒ ⇒ 不许当干净。'));
    return violations;
  }
  const css = stripCssComments(tokensCss);
  const chain = [
    [SIDEBAR_TOKEN, String(sidebar).trim()],
    [MAX_WIDTH_TOKEN, 'var(' + SIDEBAR_TOKEN + ')'],
    [TRIGGER_WIDTH_TOKEN, 'var(' + MAX_WIDTH_TOKEN + ')'],
  ];
  for (const [name, want] of chain) {
    const re = new RegExp('(?:^|[;{\\s])' + name + '\\s*:\\s*([^;]+);');
    const m = re.exec(css);
    if (!m) {
      violations.push(V('width-token-chain-broken', TOKENS_CSS, 0, name + ' 不在生成物里',
        '⇒ ⇒ 宽度三条口径的派生链断了 ⇒ ⇒ 上限与侧栏不再是同一个数 ⇒ ⇒ 规则不成立。'));
      continue;
    }
    const got = m[1].trim();
    if (got !== want) {
      violations.push(V('width-token-chain-broken', TOKENS_CSS, 0, name + ' = ' + got + '（应当 ' + want + '）',
        '⇒ ⇒ 宽度口径不是从侧栏宽度派生的 ⇒ ⇒ 「浮层宽度 ≤ 侧栏宽度」变成两处数字碰巧相等 ⇒ ⇒ 改一处就漂。'));
    }
  }
  return violations;
}

/* ============================ W2 四个菜单面都被上限覆盖 ============================ */

export function ruleMenuSurfaceCap({ menusCss }) {
  const violations = [];
  if (menusCss == null) {
    violations.push(V('menu-cap-file-unreadable', MENU_CSS, 0, '读不到 ' + MENU_CSS,
      '⇒ ⇒ 菜单统一语言读不到 ⇒ ⇒ 四个菜单面有没有上限**判不了** ⇒ ⇒ 不许当干净。'));
    return violations;
  }
  const css = stripCssComments(menusCss);
  const surface =
    /\.menu-surface[^{}]*\{[^{}]*\}/.exec(css) ||
    /\[popover\]\s*>\s*\[role=['"]menu['"]\][^{}]*\{[^{}]*\}/.exec(css);
  if (!surface) {
    violations.push(V('menu-cap-surface-rule-missing', MENU_CSS, 0, '没有菜单表面规则',
      '⇒ ⇒ 菜单面根本没有统一的盒子 ⇒ ⇒ 四个面各自的宽度各自说了算 ⇒ ⇒ 上限无处可挂。'));
  } else if (!new RegExp('max-width\\s*:\\s*var\\(' + MAX_WIDTH_TOKEN + '\\)\\s*!important').test(surface[0])) {
    violations.push(V('menu-cap-surface-missing', MENU_CSS, 0, surface[0].slice(0, 180),
      '⇒ ⇒ 菜单表面**没有宽度上限** ⇒ ⇒ 面宽由内容说了算 ⇒ ⇒ 触发器一宽，面就宽 ⇒ ⇒ 「浮层宽度 ≤ 侧栏宽度」不成立。'));
  }
  const listbox = /\[role=['"]listbox['"]\][^{}]*\{[^{}]*\}/.exec(css);
  if (!listbox) {
    violations.push(V('menu-cap-listbox-missing', MENU_CSS, 0, '没有 [role=listbox] 规则',
      '⇒ ⇒ 下拉选择那一面没有宽度公式 ⇒ ⇒ Radix「面板＝触发器宽」的老口径没人压 ⇒ ⇒ 它可以比侧栏宽。'));
  } else if (!listbox[0].includes(TRIGGER_WIDTH_TOKEN)) {
    violations.push(V('menu-cap-listbox-not-token', MENU_CSS, 0, listbox[0].slice(0, 220),
      '⇒ ⇒ 下拉选择的宽度公式**不走触发器宽上限令牌** ⇒ ⇒ 触发器宽那一档没被同一个令牌压住 ⇒ ⇒ 三条口径不同源。'));
  }
  if (!/\[data-radix-popper-content-wrapper\][^{}]*\{[^{}]*min-width\s*:\s*0\s*!important/.test(css)) {
    violations.push(V('menu-cap-popper-wrapper-unbound', MENU_CSS, 0, 'popper 外壳的 min-width 没归零',
      '⇒ ⇒ Radix 把「与触发器同宽」写成**行内** min-width ⇒ ⇒ 外壳不归零 ⇒ ⇒ 面板可以比触发器还宽 ⇒ ⇒ 上限被架空。'));
  }
  if (!/\[role=['"]listbox['"]\]\s*\[data-radix-select-viewport\][^{}]*\{[^{}]*min-width\s*:\s*0\s*!important/.test(css)) {
    violations.push(V('menu-cap-viewport-unbound', MENU_CSS, 0, 'viewport 的 min-width 没归零',
      '⇒ ⇒ viewport 自带「与触发器同宽」的下限 ⇒ ⇒ 内容从面板里溢出去 ⇒ ⇒ 面板看起来比上限还宽。'));
  }
  return violations;
}

/* ============================ W3 侧栏宽度吃同一个令牌 ============================ */

/**
 * ⚠️ **2026-12-28 聊天记录连续形态刀 · 口径反转（对话页那一列退役）**
 *
 * 原来这一族要求**两处**侧栏（主导航侧栏 ＋ 对话页第二列）都吃同一个令牌
 * ⇒ ⇒ 那一刀把**会话列整列删掉**（对话页只剩连续时间线一列）
 * ⇒ ⇒ 「对话页第二列」这件事**已经不存在了**
 * ⇒ ⇒ 继续要求它存在 ＝ 要求已退役的东西回来 ⇒ ⇒ 口径必须反过来：
 *   · **主导航侧栏（Layout.tsx）**：仍是宽度的**分母** ⇒ ⇒ 必须有 aside 且吃令牌（不许变）；
 *   · **对话页（ConversationPage.tsx）**：那一列**不许再回来** ⇒ ⇒ 出现 aside 就判红
 *     （不管它带的是令牌宽度还是写死的数字 —— 退役就是退役）。
 */
export function ruleSidebarUsesToken({ layoutTsx, conversationPage }) {
  const violations = [];

  // ---- 主导航侧栏：宽度的分母，不许消失 ----
  if (layoutTsx == null) {
    violations.push(V('sidebar-file-unreadable', LAYOUT_TSX, 0, '读不到 ' + LAYOUT_TSX,
      '⇒ ⇒ 主导航侧栏读不到 ⇒ ⇒ 「浮层宽度 ≤ 侧栏宽度」的分母**判不了** ⇒ ⇒ 不许当干净。'));
  } else {
    const values = elementClassNameValues(layoutTsx, 'aside');
    if (!values.length) {
      violations.push(V('sidebar-aside-missing', LAYOUT_TSX, 0, '主导航侧栏 里没有 aside 元素',
        '⇒ ⇒ 侧栏那一格读不到 ⇒ ⇒ 它的宽度有没有源**判不了** ⇒ ⇒ 不许当干净。'));
    } else {
      const hasToken = values.some((v) => v.includes(SIDEBAR_WIDTH_CLASS));
      if (!hasToken) {
        violations.push(V('sidebar-not-token-driven', LAYOUT_TSX, 0,
          '主导航侧栏 的宽度类里没有 ' + SIDEBAR_WIDTH_CLASS,
          '⇒ ⇒ 侧栏宽度与浮层宽度上限**不是同一个令牌** ⇒ ⇒ 「浮层宽度 ≤ 侧栏宽度」退回两处数字各自漂。'));
      }
      const lits = [];
      for (const v of values) lits.push(...literalWidthsIn(v));
      if (lits.length) {
        violations.push(V('sidebar-width-literal', LAYOUT_TSX, 0, lits.join('、'),
          '⇒ ⇒ 侧栏宽度写死了数字 ⇒ ⇒ 与浮层上限各写各的 ⇒ ⇒ 改一处就漂。'));
      }
    }
  }

  // ---- 对话页第二列：已退役 ⇒ ⇒ 不许回来 ----
  if (conversationPage == null) {
    violations.push(V('sidebar-file-unreadable', CONVERSATION_PAGE, 0, '读不到 ' + CONVERSATION_PAGE,
      '⇒ ⇒ 对话页读不到 ⇒ ⇒ 那一列有没有回来**判不了** ⇒ ⇒ 不许当干净。'));
  } else {
    const values = elementClassNameValues(conversationPage, 'aside');
    if (values.length) {
      violations.push(V('sidebar-retired-column-present', CONVERSATION_PAGE, 0,
        '对话页里又有 ' + values.length + ' 个 aside 元素',
        '⇒ ⇒ 「会话列」已于 2026-12-28 随会话概念整族退役 ⇒ ⇒ 对话页只剩连续时间线一列 ⇒ ⇒ 这一列不许再回来 ⇒ ⇒ 它一回来就多出一个宽度分母，而宽度纪律只在主导航侧栏那一处。'));
    }
  }
  return violations;
}

/* ============================ W4 触发器宽口径来自同一令牌 ============================ */

export function ruleTriggerWidthToken({ selectTsx }) {
  const violations = [];
  if (selectTsx == null) {
    violations.push(V('trigger-width-file-unreadable', SELECT_TSX, 0, '读不到 ' + SELECT_TSX,
      '⇒ ⇒ 下拉选择原语读不到 ⇒ ⇒ 触发器宽那一档有没有源**判不了** ⇒ ⇒ 不许当干净。'));
    return violations;
  }
  const values = classNameValues(selectTsx);
  const scattered = values.filter((v) => v.includes('--radix-select-trigger-width'));
  if (scattered.length) {
    violations.push(V('trigger-width-rule-scattered', SELECT_TSX, 0, scattered.join(' | ').slice(0, 220),
      '⇒ ⇒ 「面板＝触发器宽」这条老口径又写在组件上了 ⇒ ⇒ 它是**第二处真相源** ⇒ ⇒ 组件里写一次、样式表里压一次 ⇒ ⇒ 谁赢看层叠顺序 ⇒ ⇒ 不可判定。'));
  }
  const lits = [];
  for (const v of values) {
    for (const m of String(v).matchAll(/\bmin-w-\[([^\]]+)\]/g)) {
      const inner = m[1];
      if (inner.includes('var(')) continue;
      if (LITERAL_LENGTH_RE.test(inner)) lits.push(m[0]);
    }
  }
  if (lits.length) {
    violations.push(V('trigger-width-literal', SELECT_TSX, 0, lits.join('、'),
      '⇒ ⇒ 下拉选择的宽度下限写死了数字 ⇒ ⇒ 与菜单几何令牌各写各的 ⇒ ⇒ 四个面不是同一把尺。'));
  }
  return violations;
}

/* ============================ W5 浮层宽度不再散落成常量 ============================ */

export function ruleNoScatteredWidthLiterals({ dropdownTsx, contextTsx, createMenu, srcFiles }) {
  const violations = [];
  const prims = [
    [DROPDOWN_TSX, dropdownTsx, '下拉菜单原语'],
    [CONTEXT_TSX, contextTsx, '右键菜单原语'],
  ];
  for (const [rel, text, label] of prims) {
    if (text == null) {
      violations.push(V('menu-width-file-unreadable', rel, 0, '读不到 ' + rel,
        '⇒ ⇒ ' + label + '读不到 ⇒ ⇒ 它的面宽有没有源**判不了** ⇒ ⇒ 不许当干净。'));
      continue;
    }
    const values = attrValues(text, 'menuWidth');
    if (!values.length) {
      violations.push(V('menu-width-missing', rel, 0, label + ' 没有面宽',
        '⇒ ⇒ 面宽没给 ⇒ ⇒ 它由内容说了算 ⇒ ⇒ 一条长菜单就能把面撑到侧栏之外。'));
      continue;
    }
    for (const v of values) {
      if (v !== 'var(' + PREFERRED_WIDTH_TOKEN + ')') {
        violations.push(V('menu-width-not-token', rel, 0, 'menuWidth="' + v + '"',
          '⇒ ⇒ 面宽**没走令牌** ⇒ ⇒ 宽度又散落成一个写死的数字 ⇒ ⇒ 四个菜单面不是同一把尺。'));
      }
    }
  }
  // ---- 已退役的「新建会话菜单」文件：**不许再存在**（2026-12-28 口径反转）----
  //   为什么反转：原来这一族要求「那个活体调用点必须存在、且面宽走令牌」
  //   ⇒ ⇒ 2026-12-28 那一刀把「新建会话菜单」连同会话概念整族退役、文件删掉
  //   ⇒ ⇒ 继续要求它存在 ＝ 要求已退役的东西回来 ⇒ ⇒ 口径反过来钉。
  //   ⚠️ 连「内容读不到」也判红：这一族的口径是「**不许存在**」
  //   ⇒ ⇒ 文件在不在就够判 ⇒ ⇒ 没有「判不了」的洞。
  if (createMenu && createMenu.exists) {
    violations.push(V('menu-width-retired-file-present', RETIRED_CREATE_MENU_TSX, 0,
      '文件还在（' + (createMenu.text == null ? '内容读不到' : '内容可读') + '）',
      '⇒ ⇒ 「新建会话菜单」已于 2026-12-28 随会话概念整族退役 ⇒ ⇒ 这个文件**不许再存在** ⇒ ⇒ 它一回来就是一个**僵尸调用点**（产品里已无任何入口能打开它）⇒ ⇒ 面宽纪律会多一个假分母。'));
  }
  for (const f of srcFiles || []) {
    const text = f.text;
    if (text == null) continue;
    for (const v of attrValues(text, 'menuWidth')) {
      const t = String(v).trim();
      if (t.startsWith('var(')) continue;
      if (LITERAL_LENGTH_RE.test(t)) {
        violations.push(V('menu-width-literal-anywhere', f.rel, 0, 'menuWidth="' + t + '"',
          '⇒ ⇒ 全仓有菜单把面宽写成字面量 ⇒ ⇒ 宽度上限/面宽散落成 px 常量 ⇒ ⇒ 这正是本刀要消灭的那一格。'));
      }
    }
  }
  return violations;
}

/* ============================ W6 真渲染量测 ============================ */

/**
 * 判**真渲染读数** —— 「浮层宽度 ≤ 侧栏宽度」。
 * ⚠️ 一个面都没量到 ⇒ ⇒ **判不了**（不当绿）—— 这正是「失败长得像成功」
 *   那一族：量不到东西不等于量过了。
 */
export function judgeRenderReport(report) {
  const violations = [];
  const cases = (report && report.cases) || [];
  // ⚠️ **量测失败不许被吞掉**（2026-12-28 补）—— 以前 report.failures 只进日志
  //   ⇒ ⇒ 「打开失败／没量到可见面」那一格在判据里**看不见**
  //   ⇒ ⇒ 失败长得像成功 ⇒ ⇒ 现在失败一律算违规（kind=render-case-failed）。
  for (const f of (report && report.failures) || []) {
    violations.push(V('render-case-failed', DESKTOP_SRC, 0, String(f),
      '⇒ ⇒ 那一格**没量成**（打开失败／没量到可见面）⇒ ⇒ 「浮层宽度 ≤ 侧栏宽度」在那一面上**没验成** ⇒ ⇒ ≠ 没问题。'));
  }
  if (!cases.length) {
    violations.push(V('render-no-measurement', DESKTOP_SRC, 0, '一个菜单面都没量到',
      '⇒ ⇒ 真渲染那一格**没量到东西** ⇒ ⇒ 「浮层宽度 ≤ 侧栏宽度」判不了 ⇒ ⇒ 不许当干净。'));
    return violations;
  }
  for (const c of cases) {
    // ---- 退役入口：只判「在不在」（不许回来）----
    if (c.retired) {
      if (c.present) {
        violations.push(V('render-retired-entry-present', c.case || '(未知名)', 0, '退役入口还在页面上',
          '⇒ ⇒ 这一格（新建会话入口）已于 2026-12-28 随会话概念整族退役 ⇒ ⇒ 它不许再出现在界面上 ⇒ ⇒ 它一回来，界面与产品契约就又对不上了。'));
      }
      continue;
    }
    if (c.sidebarWidth == null) {
      violations.push(V('render-no-sidebar', c.case || '(未知名)', 0, '量到面宽但没量到侧栏基准',
        '⇒ ⇒ 侧栏基准读不到 ⇒ ⇒ 「浮层宽度 ≤ 侧栏宽度」没有分母 ⇒ ⇒ 判不了。'));
      continue;
    }
    if (typeof c.width !== 'number') {
      violations.push(V('render-no-width', c.case || '(未知名)', 0, '读数里没有面宽',
        '⇒ ⇒ 面宽读不到 ⇒ ⇒ 判不了。'));
      continue;
    }
    if (c.width > c.sidebarWidth) {
      violations.push(V('render-overlay-wider-than-sidebar', c.case || '(未知名)', 0,
        '浮层 ' + c.width + 'px > 侧栏 ' + c.sidebarWidth + 'px',
        '⇒ ⇒ 真渲染量到浮层比侧栏宽 ⇒ ⇒ 用户看到的就是「菜单比侧边栏宽」⇒ ⇒ 规则不成立。'));
    }
  }
  return violations;
}

/* ============================ 夹具与变异用例 ============================ */

export const GOOD_FIXTURE = {
  tokensJson: JSON.stringify(
    {
      layout: { sidebarWidth: '260px' },
      menu: { surfaceMinWidth: '160px', surfacePreferredWidth: '176px' },
    },
    null,
    2,
  ),
  tokensCss: [
    ':root {',
    '  --sidebar-width: 260px;',
    '  --menu-surface-min-width: 160px;',
    '  --menu-surface-preferred-width: 176px;',
    '  --menu-surface-max-width: var(--sidebar-width);',
    '  --menu-surface-trigger-width: var(--menu-surface-max-width);',
    '}',
  ].join('\n'),
  menusCss: [
    '.menu-surface,',
    "[popover] > [role='menu'] {",
    '  min-width: var(--menu-surface-min-width) !important;',
    '  max-width: var(--menu-surface-max-width) !important;',
    '}',
    '',
    "[role='listbox'] {",
    '  min-width: max(',
    '    var(--menu-surface-min-width),',
    '    min(var(--radix-select-trigger-width), var(--menu-surface-trigger-width))',
    '  ) !important;',
    '}',
    '',
    '[data-radix-popper-content-wrapper] {',
    '  min-width: 0 !important;',
    '}',
    '',
    "[role='listbox'] [data-radix-select-viewport] {",
    '  min-width: 0 !important;',
    '}',
  ].join('\n'),
  layoutTsx: '<aside className="flex w-[var(--sidebar-width)] flex-shrink-0 flex-col border-r">',
  // ⚠️ 对话页只剩连续时间线一列 ⇒ ⇒ **不许**再有 aside（那一列已退役）
  conversationPage: '<main className="flex-1 overflow-y-auto"><div className="chat-timeline" /></main>',
  selectTsx:
    'const C = () => <SelectPrimitive.Content className="menu-surface min-w-[var(--menu-surface-min-width)]" />;\n' +
    'const V = () => <SelectPrimitive.Viewport className="w-full min-w-0" />;',
  dropdownTsx: 'menuWidth="var(--menu-surface-preferred-width)"',
  contextTsx: 'menuWidth="var(--menu-surface-preferred-width)"',
  // ⚠️ 「新建会话菜单」已退役 ⇒ ⇒ 干净的样子就是**它不在**
  createMenu: { exists: false, text: null },
};

/** 跑五族静态判据。 */
export function runStaticRules(fx) {
  const v = [];
  v.push(...ruleWidthTokenChain({ tokensJson: fx.tokensJson, tokensCss: fx.tokensCss }));
  v.push(...ruleMenuSurfaceCap({ menusCss: fx.menusCss }));
  v.push(...ruleSidebarUsesToken({ layoutTsx: fx.layoutTsx, conversationPage: fx.conversationPage }));
  v.push(...ruleTriggerWidthToken({ selectTsx: fx.selectTsx }));
  v.push(...ruleNoScatteredWidthLiterals({
    dropdownTsx: fx.dropdownTsx,
    contextTsx: fx.contextTsx,
    createMenu: fx.createMenu,
    srcFiles: [],
  }));
  return v;
}

const replaced = (text, from, to) => String(text).split(from).join(to);

/**
 * 变异用例 —— **每一条都必须被抓住**。
 * ⚠️ 「掏空判据 ⇒ 普通跑 EXIT=1」是这一族的设计：
 *   变异用例**并入普通路径** ⇒ ⇒ 判据被掏空（恒真）⇒ ⇒ 那条变异样本不会被判红
 *   ⇒ ⇒ 闸在普通路径上直接红（kind=rule-disabled）。
 */
export const POSITIVE_CONTROLS = [
  {
    name: 'W1 变异：浮层宽度上限退回写死的数字 ⇒ ⇒ 判红',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          tokensCss: replaced(GOOD_FIXTURE.tokensCss, '--menu-surface-max-width: var(--sidebar-width);', '--menu-surface-max-width: 260px;'),
        }),
      ).length > 0,
  },
  {
    name: 'W1 变异：触发器宽上限那一档没了 ⇒ ⇒ 判红',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          tokensCss: replaced(GOOD_FIXTURE.tokensCss, '  --menu-surface-trigger-width: var(--menu-surface-max-width);\n', ''),
        }),
      ).length > 0,
  },
  {
    name: 'W1 变异：令牌源里没有侧栏宽度 ⇒ ⇒ 判红',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          tokensJson: JSON.stringify({ menu: { surfaceMinWidth: '160px' } }, null, 2),
        }),
      ).length > 0,
  },
  {
    name: 'W2 变异：表面规则少了宽度上限 ⇒ ⇒ 判红',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          menusCss: replaced(GOOD_FIXTURE.menusCss, '  max-width: var(--menu-surface-max-width) !important;\n', ''),
        }),
      ).length > 0,
  },
  {
    name: 'W2 变异：下拉选择的公式不走触发器宽令牌 ⇒ ⇒ 判红',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          menusCss: replaced(
            GOOD_FIXTURE.menusCss,
            'min(var(--radix-select-trigger-width), var(--menu-surface-trigger-width))',
            'min(var(--radix-select-trigger-width), var(--menu-surface-max-width))',
          ),
        }),
      ).length > 0,
  },
  {
    name: 'W2 变异：popper 外壳的 min-width 没归零 ⇒ ⇒ 判红',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          menusCss: replaced(GOOD_FIXTURE.menusCss, '[data-radix-popper-content-wrapper] {\n  min-width: 0 !important;\n}\n', ''),
        }),
      ).length > 0,
  },
  {
    name: 'W3 变异：主导航侧栏宽度写死数字 ⇒ ⇒ 判红',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          layoutTsx: '<aside className="flex w-[260px] flex-shrink-0 flex-col">',
        }),
      ).length > 0,
  },
  {
    name: 'W3 变异：对话页那一列（已退役）回来且宽度写死 ⇒ ⇒ 判红',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          conversationPage: '<aside className="flex w-[280px] flex-shrink-0 flex-col">',
        }),
      ).length > 0,
  },
  {
    name: 'W3 变异：对话页那一列用令牌宽度回来 ⇒ ⇒ 判红（退役就是退役，宽度合规也不行）',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          conversationPage: '<aside className="flex w-[var(--sidebar-width)] flex-shrink-0 flex-col border-r">',
        }),
      ).length > 0,
  },
  {
    name: 'W3 变异：主导航侧栏（宽度分母）没了 ⇒ ⇒ 判红',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          layoutTsx: '<div className="flex flex-shrink-0 flex-col" />',
        }),
      ).length > 0,
  },
  {
    name: 'W4 变异：select 又写回了「面板＝触发器宽」⇒ ⇒ 判红',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          selectTsx:
            'const C = () => <SelectPrimitive.Content className="menu-surface min-w-[var(--menu-surface-min-width)]" />;\n' +
            'const V = () => <SelectPrimitive.Viewport className="w-full min-w-[var(--radix-select-trigger-width)]" />;',
        }),
      ).length > 0,
  },
  {
    name: 'W5 变异：下拉菜单的面宽写死数字 ⇒ ⇒ 判红',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          dropdownTsx: 'menuWidth="11rem"',
        }),
      ).length > 0,
  },
  {
    name: 'W5 变异：右键菜单的面宽写死数字 ⇒ ⇒ 判红',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          contextTsx: 'menuWidth="10rem"',
        }),
      ).length > 0,
  },
  {
    name: 'W5 变异：退役的「新建会话菜单」文件复活 ⇒ ⇒ 判红（不许存在，不管内容多干净）',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          createMenu: { exists: true, text: '<DropdownMenuContent align="end" className="w-[var(--menu-surface-preferred-width)]">' },
        }),
      ).length > 0,
  },
  {
    name: 'W5 变异：退役文件复活且内容读不到 ⇒ ⇒ 判红（口径是「不许存在」，不是「不许写坏」）',
    run: () =>
      runStaticRules(
        Object.assign({}, GOOD_FIXTURE, {
          createMenu: { exists: true, text: null },
        }),
      ).length > 0,
  },
  {
    name: '正控：干净的一套 ⇒ ⇒ 零违规',
    run: () => runStaticRules(GOOD_FIXTURE).length === 0,
  },
  {
    name: 'W6 渲染：真量到浮层比侧栏宽 ⇒ ⇒ 判红',
    run: () =>
      judgeRenderReport({ cases: [{ case: '合成用例', width: 1140, sidebarWidth: 260 }] }).length > 0,
  },
  {
    name: 'W6 渲染：全都窄于或等于侧栏 ⇒ ⇒ 判绿',
    run: () =>
      judgeRenderReport({
        cases: [
          { case: '合成用例甲', width: 176, sidebarWidth: 260 },
          { case: '合成用例乙', width: 260, sidebarWidth: 260 },
        ],
      }).length === 0,
  },
  {
    name: 'W6 渲染：一个面都没量到 ⇒ ⇒ 判不了（不当绿）',
    run: () => judgeRenderReport({ cases: [] }).length > 0,
  },
];

export function runPositiveControls() {
  const failed = [];
  for (const c of POSITIVE_CONTROLS) {
    let ok = false;
    try {
      ok = !!c.run();
    } catch (e) {
      ok = false;
    }
    if (!ok) failed.push(c.name);
  }
  return { failed, total: POSITIVE_CONTROLS.length };
}

/* ============================ 普通跑 ============================ */

export function runGate({ root = REPO_ROOT } = {}) {
  const violations = [];
  const cannotJudge = [];

  const tokensJson = readRel(root, TOKENS_JSON);
  const tokensCss = readRel(root, TOKENS_CSS);
  const menusCss = readRel(root, MENU_CSS);
  const layoutTsx = readRel(root, LAYOUT_TSX);
  const conversationPage = readRel(root, CONVERSATION_PAGE);
  const selectTsx = readRel(root, SELECT_TSX);
  const dropdownTsx = readRel(root, DROPDOWN_TSX);
  const contextTsx = readRel(root, CONTEXT_TSX);
  const createMenu = {
    exists: fs.existsSync(path.join(root, RETIRED_CREATE_MENU_TSX)),
    text: readRel(root, RETIRED_CREATE_MENU_TSX),
  };

  const srcRels = listFiles(root, DESKTOP_SRC, ['.tsx', '.ts']);
  const srcFiles = srcRels.map((rel) => ({ rel, text: readRel(root, rel) }));

  violations.push(...ruleWidthTokenChain({ tokensJson, tokensCss }));
  violations.push(...ruleMenuSurfaceCap({ menusCss }));
  violations.push(...ruleSidebarUsesToken({ layoutTsx, conversationPage }));
  violations.push(...ruleTriggerWidthToken({ selectTsx }));
  violations.push(...ruleNoScatteredWidthLiterals({
    dropdownTsx,
    contextTsx,
    createMenu,
    srcFiles,
  }));

  const controls = runPositiveControls();
  if (controls.failed.length) {
    violations.push(V(
      'rule-disabled',
      'scripts/lib/desktop-menu-width.mjs',
      0,
      controls.failed.join('、'),
      '⇒ ⇒ 变异用例没被抓住 ⇒ ⇒ 那几条判据被掏空了（恒真）⇒ ⇒ 这道闸此刻**证明不了任何事**。',
    ));
  }

  if (!tokensJson) cannotJudge.push({ rel: TOKENS_JSON, why: '令牌源读不到 ⇒ ⇒ 宽度口径有没有源判不了' });
  if (!tokensCss) cannotJudge.push({ rel: TOKENS_CSS, why: '生成的令牌读不到 ⇒ ⇒ 派生链判不了' });
  if (!menusCss) cannotJudge.push({ rel: MENU_CSS, why: '菜单统一语言读不到 ⇒ ⇒ 上限覆盖判不了' });

  return {
    root,
    files: srcFiles.length,
    sources: srcFiles.length,
    violations,
    cannotJudge,
    controls,
    ruleCount: RULE_COUNT,
  };
}
