/**
 * 桌面端浮层与滚动条闸 —— 判据引擎
 * ============================================================================
 *
 * ## 它补的是哪一格
 * ⚠️ 2026-12-15 实测：「桌面端这个菜单的阴影和滚动条问题一直没解决」——
 *   真因不是纪律松，是**没有尺子**：
 *   · 阴影：`tailwind.config.ts` 的 boxShadow 只覆盖 sm/md/lg ⇒ ⇒ `shadow-xl`
 *     与**裸** `shadow` 落回 Tailwind v4 内建的硬编码 rgba；
 *   · 滚动条：App.css 里只有 4 条 `::-webkit-scrollbar*` 私有伪元素，
 *     **没有**标准属性（scrollbar-width / scrollbar-color），
 *     而且滑块色写死 `hsl(var(--border))` ⇒ ⇒ 暗色下 12% 白、亮色下 90% 亮度
 *     ⇒ ⇒ 两套主题里滑块都几乎看不见。
 * ⇒ ⇒ 这道闸把那把尺子补上：**五族判据，每族都带正控/负控，且负控并入普通跑**。
 *
 * ## 五族判据
 *   R1 阴影令牌化 —— boxShadow 覆盖表**盖住 Tailwind v4 内建刻度的全部档**
 *      ＋ 每个取值都指向 var(--shadow-elevation-*)；源码里不许散写 rgba 与 px
 *   R2 滚动条双写 —— 标准属性（scrollbar-width / scrollbar-color）**与**
 *      WebKit 私有伪元素必须同时在；取值全部来自 --scrollbar-* 令牌；
 *      且明暗两套滑块色必须**不同**（相同 ⇒ 等于没分主题）
 *   R3 浮层走原语 —— 源码里不许再出现手写浮层（role=menu/menuitem/listbox/dialog
 *      或 fixed inset-0 + z-50）⇒ ⇒ 必须走仓内 ui/ 原语封装
 *   R4 孤儿浮层 —— 已知缺口名单里的组件必须**仍无产品调用点**
 *      ⇒ ⇒ 谁把它接到产品上，闸立刻红 ⇒ ⇒ 「先迁到原语，再从名单里划掉」
 *   R5 单一真相源 —— 滚动条规则只许出现在 styles/scrollbar.css 一处
 *
 * ## ⚠️ **掏空判据 ⇒ 普通跑 EXIT=1**（2026-12-15 用户定的对抗式要求）
 * 本引擎把**每族判据的变异用例并入普通路径**：普通跑除了扫真仓，
 * 还会把每族判据各跑一次「改坏样本」
 * ⇒ ⇒ 判据被掏空（语法合法、恒真）⇒ ⇒ 那条变异样本不会被判红
 * ⇒ ⇒ 闸立刻红（kind=rule-disabled）⇒ ⇒ **失败不再长得像成功**。
 *
 * ## 退出码
 *   0 绿 ｜ 1 红（有违规／判据失能）｜ 2 判不了（读不到 ⇒ ≠ 没问题）
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { stripComments } from './strip-comments.mjs';
import {
  RULE_COUNT,
  RULE_FAMILY_IDS,
  TAILWIND_BUILTIN_SHADOW_SCALE,
  ALLOWED_CUSTOM_OVERLAYS,
  ORPHAN_OVERLAYS,
  DESKTOP_SRC,
  SCROLLBAR_CSS,
  TAILWIND_CONFIG,
  TAILWIND_THEME_CSS,
  REQUIRED_SCROLLBAR_VARS,
  ASTRYX_MENU_BASE,
  FORBIDDEN_OVERLAY_IMPORTS,
  ASTRYX_THEME_FILE,
  ASTRYX_SHADOW_ALIASES,
  OVERLAY_SHADOW_TOKEN,
  OVERLAY_SHADOW_COMPOSED_FROM,
  TOKENS_CSS,
  INDEX_CSS,
  ASTRYX_POPOVER_CLASS,
  OVERLAY_CONTENT_ANCHORS,
  OVERLAY_TIER_ANCHORS,
  SCROLLBAR_STANDARD_GUARD,
  MENU_CSS,
  MENU_SURFACE_CLASS,
  MENU_ROW_CLASS,
  MENU_SURFACE_ANCHORS,
  MENU_GEOMETRY_TOKENS,
  MENU_SCROLLBAR_FORBIDDEN,
  MENU_SUBMENU_FORBIDDEN_MARKERS,
  MENU_SUBMENU_EXCLUDED_PREFIX,
  OVERLAYS_CSS,
  OVERLAY_SURFACE_CLASSES,
  OVERLAY_SURFACE_STRUCTURAL,
  OVERLAY_WRAPPER_CLASS,
  FORBIDDEN_OVERLAY_SHADOW_CLASS,
  SIDEBAR_LAYOUT,
} from './desktop-overlay-surface-registry.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');

const V = (kind, rel, line, text, why) => ({ kind, rel, line, text, why });

/**
 * **阴影档位引用的合法形态** —— 每一档都必须解析到**我们的**令牌。
 * · `var(--shadow-elevation-*)` —— 三档抬升（design-tokens.json 投影）
 * · `var(--shadow-overlay)`     —— **浮层档**（2026-12-16）：elevation-lg ＋ 一道内描边
 *   ⚠️ 它本身也是令牌（由 tokens.css 从 elevation-lg ＋ overlay-edge 组出来）
 *   ⇒ ⇒ 不是第二套真相源。
 * ⚠️ 任何**别处**的写法（写死 rgba / px / 任意值）都不在允许集合里。
 */
const SHADOW_TOKEN_REF = /var\(--shadow-(?:elevation-[a-z0-9]+|overlay)\)/;

/** 读仓里的一段文件（相对仓根）—— 读不到返回 null（**不是**空串） */
export function readRel(root, rel) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) return null;
  return fs.readFileSync(p, 'utf8');
}

/** 递归列目录下的文件（返回相对仓根的路径） */
export function listFiles(root, relDir, exts) {
  const base = path.join(root, relDir);
  if (!fs.existsSync(base)) return [];
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else if (!exts || exts.some((x) => e.name.endsWith(x))) {
        out.push(path.relative(root, abs).split(path.sep).join('/'));
      }
    }
  };
  walk(base);
  return out.sort();
}

/** CSS 只剥块注释（CSS 里 `//` 不是注释 —— url(https://…) 会被误伤） */
export function stripCssComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

/**
 * 解析 `boxShadow: { … }` 覆盖表 —— 这是**实际生效的解析表**（行为锚点）。
 * ⚠️ 不是「文件里出现了 shadow-elevation 字样」—— 那是注释，不是行为。
 */
export function parseBoxShadowTable(text) {
  if (!text) return null;
  const i = text.indexOf('boxShadow');
  if (i < 0) return null;
  const open = text.indexOf('{', i);
  if (open < 0) return null;
  let depth = 0;
  let end = -1;
  for (let k = open; k < text.length; k++) {
    const ch = text[k];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) { end = k; break; } }
  }
  if (end < 0) return null;
  // ⚠️ **先剥注释** —— 注释里写着「以前那一档是 overlay: "var(--shadow-overlay)"」
  //   的话，naive 的解析会把它当成**一档真的存在** ⇒ ⇒ 判据读到的不是行为。
  //   （2026-12-24 实测踩到：闸报「刻度里还留着 overlay 档」，而配置文件里那一行
  //     早删了 —— 命中的其实是注释。）
  const body = stripComments(text.slice(open + 1, end), {});
  const entries = [];
  const re = /(['"]?)([A-Za-z0-9_-]+)\1\s*:\s*(['"])([\s\S]*?)\3/g;
  let m;
  while ((m = re.exec(body))) entries.push({ key: m[2], value: m[4] });
  return { entries, raw: body };
}

/**
 * **实装的** Tailwind v4 内建阴影刻度 —— 从 `tailwindcss/theme.css` 里读出来。
 *
 * ⚠️ 为什么必须从包里读：注册表里那份刻度表是**手抄的** ⇒ ⇒ 抄漏一档 ⇒ ⇒ 闸也跟着漏
 *   （2026-12-15 独立复核实测：注册表少 `2xl` ⇒ ⇒ 删掉覆盖表的 `2xl` 档，闸普通跑判绿
 *   ⇒ ⇒ 那一档漏回 Tailwind 内建 rgba 时闸放行 ⇒ ⇒ 正是本刀要杜绝的情形）
 *   ⇒ ⇒ 权威来源＝**实装的包** ⇒ ⇒ 手抄的那份只当**镜像**，两者对不上就红。
 * ⚠️ `--inset-shadow-*`／`--drop-shadow-*`／`--text-shadow-*` **不是** boxShadow 刻度；
 *   `--shadow-inner` 也是另一个工具（inset）⇒ ⇒ 一律不认。
 * @returns {string[]|null} 读不到 ⇒ null（调用方自己决定怎么判 ⇒ 不许静默当「没有更多档」）
 */
export function readTailwindBuiltinShadowScale(root) {
  const text = readRel(root, TAILWIND_THEME_CSS);
  if (!text) return null;
  const tiers = new Set();
  const re = /^\s*--shadow-([a-z0-9-]+)\s*:/gm;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] === 'inner') continue;
    tiers.add(m[1]);
  }
  if (!tiers.size) return null;
  // 裸 `shadow`（DEFAULT）在 theme.css 里没有单独的变量名 ⇒ ⇒ 手工补上这一档。
  return ['DEFAULT', ...[...tiers].sort()];
}

/** ============================ R1 阴影令牌化 ============================ */
/**
 * @param {object} input
 *   tailwindConfig —— 覆盖表原文
 *   sources —— 被扫的源文件
 *   builtinScale —— **实装的**内建刻度（读不到就传 null）⇒ ⇒ 权威口径
 *   registryScale —— 注册表里手抄的那份 ⇒ ⇒ 只当**镜像**，与实装对不上要红
 */
export function ruleShadowTokens({ tailwindConfig, sources, builtinScale = null, registryScale = TAILWIND_BUILTIN_SHADOW_SCALE }) {
  const violations = [];
  const table = parseBoxShadowTable(tailwindConfig);
  if (!table) {
    violations.push(V(
      'shadow-table-missing', TAILWIND_CONFIG, 0,
      'boxShadow 覆盖表读不到（表不存在 / 括号不配对）',
      '⇒ ⇒ 读不到实际生效的解析表 ⇒ ⇒ 阴影是否走令牌**判不了** ⇒ ⇒ 不许当干净。',
    ));
    return violations;
  }
  const keys = table.entries.map((e) => e.key);
  for (const e of table.entries) {
    if (e.key === 'none') continue;
    if (!SHADOW_TOKEN_REF.test(e.value)) {
      violations.push(V(
        'shadow-not-token', TAILWIND_CONFIG, 0,
        `boxShadow.${e.key} = ${e.value}`,
        '⇒ ⇒ 这一档不解析到 --shadow-elevation-* ⇒ ⇒ 会落回 Tailwind 内建的硬编码 rgba。',
      ));
    }
  }
  // ⚠️ **刻度口径**：有实装的包就以**它**为准（读不到才回落注册表）⇒ ⇒ 权威来源只有一个。
  const scale = builtinScale && builtinScale.length ? builtinScale : registryScale;
  for (const k of scale) {
    if (!keys.includes(k)) {
      violations.push(V(
        'shadow-scale-uncovered', TAILWIND_CONFIG, 0,
        `boxShadow 覆盖表缺 ${k} 档`,
        `⇒ ⇒ Tailwind v4 内建刻度这一档没被覆盖 ⇒ ⇒ 谁写了 shadow-${k === 'DEFAULT' ? '' : k} 就会落回内建 rgba。`,
      ));
    }
  }
  // ⚠️ **注册表 vs 实装包交叉核对** —— 手抄的那份漏一档 ⇒ ⇒ 闸自己也会漏 ⇒ ⇒ 这里判红。
  if (builtinScale && builtinScale.length) {
    for (const k of builtinScale) {
      if (registryScale.includes(k)) continue;
      violations.push(V(
        'shadow-scale-registry-stale', TAILWIND_CONFIG, 0,
        `注册表刻度表漏了 ${k} 档`,
        '⇒ ⇒ 内建刻度表是**手抄**的 ⇒ ⇒ 抄漏一档 ⇒ ⇒ 那一档漏回内建 rgba 时闸会放行 ⇒ ⇒ 名单必须与实装的 tailwindcss/theme.css 对齐。',
      ));
    }
  }
  for (const f of sources) {
    const code = stripComments(f.text, {});
    code.split(/\r?\n/).forEach((ln, idx) => {
      if (/shadow-\[/.test(ln)) {
        violations.push(V(
          'shadow-arbitrary', f.rel, idx + 1, ln.trim(),
          '⇒ ⇒ 任意值阴影把 rgba 与 px 散写进类名 ⇒ ⇒ 绕过令牌 ⇒ ⇒ 阴影有两套真相源。',
        ));
      }
      const bm = /boxShadow\s*[:=]\s*['"`]([^'"`]*)['"`]/.exec(ln);
      if (bm) {
        const val = bm[1];
        if (val !== 'none' && !SHADOW_TOKEN_REF.test(val)) {
          violations.push(V(
            'shadow-inline-raw', f.rel, idx + 1, ln.trim(),
            '⇒ ⇒ 内联 boxShadow 没走令牌 ⇒ ⇒ 阴影有两套真相源。',
          ));
        }
      }
    });
  }
  return violations;
}

/** ============================ R2 滚动条双写 ============================ */
/** 令牌名 → design-tokens.json scrollbar 段的键（thumb-hover → thumbHover） */
function tokenKeyOf(cssVarName) {
  return cssVarName.replace(/^--scrollbar-/, '').replace(/-([a-z])/g, (m, c) => c.toUpperCase());
}

function hasScrollbarToken(seg, key) {
  if (!seg) return false;
  if (seg[key] !== undefined) return true;
  if (seg.light && seg.light[key] !== undefined) return true;
  if (seg.dark && seg.dark[key] !== undefined) return true;
  return false;
}

export function ruleScrollbarDual({ scrollbarCss, tokensJson }) {
  const violations = [];
  if (scrollbarCss == null) {
    violations.push(V(
      'scrollbar-file-missing', SCROLLBAR_CSS, 0,
      '读不到 styles/scrollbar.css',
      '⇒ ⇒ 滚动条规则的唯一真相源读不到 ⇒ ⇒ **判不了** ⇒ ⇒ 不许当干净。',
    ));
    return violations;
  }
  const code = stripCssComments(scrollbarCss);
  const required = [
    'scrollbar-width',
    'scrollbar-color',
    '::-webkit-scrollbar',
    '::-webkit-scrollbar-track',
    '::-webkit-scrollbar-thumb',
    '::-webkit-scrollbar-corner',
  ];
  for (const token of required) {
    if (!code.includes(token)) {
      violations.push(V(
        'scrollbar-missing-mechanism', SCROLLBAR_CSS, 0,
        `缺 ${token}`,
        '⇒ ⇒ 标准属性与 WebKit 私有伪元素必须**双写** ⇒ ⇒ 缺一半 ⇒ ⇒ 另一半引擎上滑块根本不在那儿（或滑块看不见）。',
      ));
    }
  }
  const used = new Set();
  for (const m of code.matchAll(/var\((--scrollbar-[a-z-]+)\)/g)) used.add(m[1]);
  for (const need of REQUIRED_SCROLLBAR_VARS) {
    if (!code.includes(need)) {
      violations.push(V(
        'scrollbar-not-token', SCROLLBAR_CSS, 0,
        `没用 ${need}`,
        '⇒ ⇒ 这一项的取值**没走令牌** ⇒ ⇒ 写死在那儿 ⇒ ⇒ 明暗两套不会各自成立 ⇒ ⇒ 等于回到写死的 hsl(var(--border))。',
      ));
    }
  }
  if (used.size === 0) {
    violations.push(V(
      'scrollbar-not-token', SCROLLBAR_CSS, 0,
      '一条 var(--scrollbar-*) 都没有',
      '⇒ ⇒ 取值没走令牌 ⇒ ⇒ 明暗两套不会各自成立 ⇒ ⇒ 等于回到写死的 hsl(var(--border))。',
    ));
  }
  const seg = tokensJson && tokensJson.scrollbar;
  if (!seg) {
    violations.push(V(
      'scrollbar-tokens-missing', 'design-tokens.json', 0,
      '没有 scrollbar 段',
      '⇒ ⇒ 令牌源里没有 scrollbar 段 ⇒ ⇒ 滚动条取值无源 ⇒ ⇒ 判不了。',
    ));
    return violations;
  }
  for (const name of used) {
    const key = tokenKeyOf(name);
    if (!hasScrollbarToken(seg, key)) {
      violations.push(V(
        'scrollbar-token-unknown', 'design-tokens.json', 0,
        `令牌 ${name} 不在 scrollbar 段里`,
        '⇒ ⇒ CSS 引用了一个不存在于令牌源的变量 ⇒ ⇒ 取值会落空 ⇒ ⇒ 滑块回到浏览器默认。',
      ));
    }
  }
  const light = seg.light || {};
  const dark = seg.dark || {};
  for (const k of ['thumb', 'thumbHover']) {
    if (!light[k]) {
      violations.push(V(
        'scrollbar-no-light-variant', 'design-tokens.json', 0,
        `light.${k} 缺`,
        '⇒ ⇒ 明暗两套必须**各自**有滑块色 ⇒ ⇒ 缺一套 ⇒ ⇒ 那一套主题里滑块看不见。',
      ));
    }
    if (!dark[k]) {
      violations.push(V(
        'scrollbar-no-dark-variant', 'design-tokens.json', 0,
        `dark.${k} 缺`,
        '⇒ ⇒ 明暗两套必须**各自**有滑块色 ⇒ ⇒ 缺一套 ⇒ ⇒ 那一套主题里滑块看不见。',
      ));
    }
  }
  if (light.thumb && dark.thumb && light.thumb === dark.thumb) {
    violations.push(V(
      'scrollbar-same-variant', 'design-tokens.json', 0,
      `light.thumb === dark.thumb（${light.thumb}）`,
      '⇒ ⇒ 明暗两套滑块色相同 ⇒ ⇒ 等于没分主题 ⇒ ⇒ 「滚动条看不见」会在其中一套主题里原样复发。',
    ));
  }
  return violations;
}

/** ============================ R3 浮层走原语 ============================ */
export function ruleOverlayPrimitive({ sources, allowedRels, orphanRels }) {
  const violations = [];
  for (const f of sources) {
    if (f.rel.startsWith('shadow-desktop/src/components/ui/')) continue;
    if (allowedRels.includes(f.rel) || orphanRels.includes(f.rel)) continue;
    const code = stripComments(f.text, {});
    code.split(/\r?\n/).forEach((ln, idx) => {
      const rm = /role=["'](menu|menuitem|listbox|dialog)["']/.exec(ln);
      if (rm) {
        violations.push(V(
          'handwritten-overlay-role', f.rel, idx + 1, ln.trim(),
          '⇒ ⇒ 手写浮层（role=' + rm[1] + '）⇒ ⇒ 阴影 / 定位 / 焦点各写各的 ⇒ ⇒ 请走仓内原语（ui/dropdown-menu、ui/context-menu、ui/dialog）。',
        ));
      }
      if (/fixed inset-0/.test(ln) && /z-50/.test(ln)) {
        violations.push(V(
          'handwritten-overlay-modal', f.rel, idx + 1, ln.trim(),
          '⇒ ⇒ 手写模态（fixed inset-0 ＋ z-50）⇒ ⇒ 请走 ui/dialog 原语（portal ＋ 遮罩 ＋ Esc ＋ 焦点管理一次到位）。',
        ));
      }
    });
  }
  return violations;
}

/** ============================ R4 孤儿浮层 ============================ */
export function ruleOrphanOverlays({ sources, orphans }) {
  const violations = [];
  for (const o of orphans) {
    const name = path.basename(o.rel).replace(/\.[tj]sx?$/, '');
    for (const f of sources) {
      if (f.rel === o.rel) continue;
      const code = stripComments(f.text, {});
      if (!new RegExp('\\b' + name + '\\b').test(code)) continue;
      violations.push(V(
        'orphan-overlay-wired', f.rel, 0,
        `引用了 ${name}（${o.rel}）`,
        '⇒ ⇒ 名单里的孤儿浮层被接到产品上了 ⇒ ⇒ 它那套类名整仓零 CSS 定义 ⇒ ⇒ 一旦上线就是「文档流里的裸 div」⇒ ⇒ 请先迁到原语，再从名单里划掉。',
      ));
    }
  }
  return violations;
}

/** ============================ R6 菜单底座＝astryx ============================ */
/**
 * @param {object} input
 *   sources —— 被扫的源文件（rel + text）
 *   base —— 行为锚点清单（每个：rel ＋ 必须出现的 import）
 *   forbidden —— 全仓不许再出现的 import
 *
 * ⚠️ 为什么这一族不是「查类名」：astryx 编译成 StyleX 原子类（hash 名）
 *   ⇒ ⇒ DOM 上没有稳定语义类名 ⇒ ⇒ 判类名是脆判据（上游改编译产物就红，
 *   而红因跟「底座换了没」无关）⇒ ⇒ 钉**import**（那是行为锚点）。
 */
export function ruleASTRYXOverlayBase({ sources, base, forbidden }) {
  const violations = [];
  const byRel = new Map(sources.map((f) => [f.rel, f.text]));

  for (const b of base) {
    const text = byRel.get(b.rel);
    if (text == null) {
      violations.push(V(
        'astryx-base-missing', b.rel, 0,
        '读不到 ' + b.rel,
        '⇒ ⇒ 菜单浮层的底座文件读不到 ⇒ ⇒ 底座是不是 astryx **判不了** ⇒ ⇒ 不许当干净。',
      ));
      continue;
    }
    const code = stripComments(text, {});
    if (!code.includes(b.import)) {
      violations.push(V(
        'astryx-base-violated', b.rel, 0,
        '没有 import ' + b.import,
        '⇒ ⇒ 菜单浮层的底座不是 astryx ⇒ ⇒ 用户裁定「astryx 是默认组件库」在这一格失守。',
      ));
    }
  }

  for (const f of sources) {
    const code = stripComments(f.text, {});
    for (const bad of forbidden) {
      const idx = code.indexOf(bad);
      if (idx < 0) continue;
      const line = code.slice(0, idx).split(/\r?\n/).length;
      violations.push(V(
        'astryx-base-regressed', f.rel, line,
        bad,
        '⇒ ⇒ 又把菜单浮层接回 ' + bad + ' ⇒ ⇒ 两个组件库并存 ⇒ ⇒ 撤销 2026-12-16 的裁定。',
      ));
    }
  }
  return violations;
}

/** ============================ R7 astryx 阴影别名 ============================ */
/**
 * astryx 的浮层读 --shadow-low/med/high ⇒ ⇒ 这三个 token 必须是
 * **我们 elevation 令牌的别名** ⇒ ⇒ astryx 浮层的阴影才由我们的令牌算出来
 * ⇒ ⇒ 阴影真相源仍然是**唯一一处**。
 */
export function ruleASTRYXShadowAlias({ themeText, aliases }) {
  const violations = [];
  if (themeText == null) {
    violations.push(V(
      'astryx-shadow-alias-unreadable', ASTRYX_THEME_FILE, 0,
      '读不到 ' + ASTRYX_THEME_FILE,
      '⇒ ⇒ astryx 的阴影别名读不到 ⇒ ⇒ 浮层阴影走哪套令牌**判不了** ⇒ ⇒ 不许当干净。',
    ));
    return violations;
  }
  const code = stripComments(themeText, {});
  for (const [name, target] of aliases) {
    // 形如  '--shadow-low': 'var(--shadow-elevation-sm)'
    const re = new RegExp("'" + name + "'\\s*:\\s*'" + target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "'");
    if (re.test(code)) continue;
    violations.push(V(
      'astryx-shadow-alias-missing', ASTRYX_THEME_FILE, 0,
      name + ' 没有指向 ' + target,
      '⇒ ⇒ astryx 的浮层阴影**不是**我们 elevation 令牌算出来的 ⇒ ⇒ 阴影有两套真相源。',
    ));
  }
  return violations;
}

/** ============================ R5 单一真相源 ============================ */
export function ruleSingleScrollbarSource({ cssFiles }) {
  const violations = [];
  for (const f of cssFiles) {
    if (f.rel === SCROLLBAR_CSS) continue;
    const code = stripCssComments(f.text);
    const idx = code.indexOf('::-webkit-scrollbar');
    if (idx < 0) continue;
    const line = code.slice(0, idx).split(/\r?\n/).length;
    violations.push(V(
      'duplicate-scrollbar-source', f.rel, line,
      '::-webkit-scrollbar',
      '⇒ ⇒ 滚动条规则出现**第二处**真相源 ⇒ ⇒ 两份颜色迟早对不上 ⇒ ⇒ 唯一真相源是 ' + SCROLLBAR_CSS + '。',
    ));
  }
  return violations;
}

/* ============================ R8 浮层表面阴影走「浮层档」 ============================ */
/**
 * 浮层（菜单 / 下拉 / 对话框）表面的阴影必须走**浮层档** `--shadow-overlay`。
 *
 * ⚠️ **为什么单列一族**（R1 兜不住这一格）：R1 只判「有没有走令牌」，
 *   判不了「走的是**哪一档**」⇒ ⇒ 2026-12-16 真机实测里菜单面的阴影
 *   **确实**走了令牌（--shadow-elevation-sm）⇒ ⇒ 闸当时是绿的
 *   ⇒ ⇒ 但那一档是 2px 虚线 ⇒ ⇒ 暗色下落在近黑底上 ＝ 肉眼零分层
 *   ⇒ ⇒ 缺陷就这么漏过了闸 ⇒ ⇒ 这一族钉的是**档位**。
 */
export function ruleOverlaySurfaceShadow({ overlaysCss, tokensCss, selectTsx }) {
  const violations = [];

  // ---- (a) astryx 浮层的**包裹层不许再画阴影**（2026-12-18 实测改判）----
  //   ⚠️ **为什么改判**：2026-12-16 那一族钉的是「`.astryx-popover` 要走浮层档」。
  //   ⚠️ 2026-12-18 的真实 Chromium 实拍（scripts/capture-menu-overlays.mjs）证伪了
  //      它的前提：astyx 的下拉菜单**有两层盒子** ——
  //        ① 包裹层 `.astryx-popover`：透明底 ＋ 0 内边距 ＋ 0 圆角（**它不画表面**）；
  //        ② 内层 `[role=menu]`：底色／圆角／阴影／内边距**都在它身上**。
  //   ⇒ ⇒ 包裹层再画一道 ⇒ ⇒ 与菜单面自己那道**叠在一起**
  //      ⇒ ⇒ **双影**（阴影比规格重一倍）
  //      ⇒ ⇒ 这就是「菜单阴影看着比组件库方案重」的机理。
  //   ⇒ ⇒ 这一族现在盯的是「**只许一道阴影**」；菜单面那道由 R11（menus.css）盯。
  if (overlaysCss == null) {
    violations.push(V(
      'astryx-overlay-shadow-unreadable', OVERLAYS_CSS, 0,
      '读不到 ' + OVERLAYS_CSS,
      '⇒ ⇒ astryx 浮层包裹层有没有多画阴影**判不了** ⇒ ⇒ 不许当干净。',
    ));
  } else {
    const code = stripCssComments(overlaysCss);
    const m = new RegExp('\\.' + ASTRYX_POPOVER_CLASS + '\\s*\\{[^}]*\\}').exec(code);
    if (!m) {
      violations.push(V(
        'astryx-overlay-rule-missing', OVERLAYS_CSS, 0,
        '没有 .' + ASTRYX_POPOVER_CLASS + ' 那条规则',
        '⇒ ⇒ 包裹层不再被钉住 ⇒ ⇒ 它会退回组件库自己的表面（底色 ＋ 12px 圆角）'
        + '⇒ ⇒ 面板边与投影边错位 ⇒ ⇒ 「菜单还有阴影」静默复发。',
      ));
    }
    const bs = m ? /box-shadow\s*:\s*([^;]+)/.exec(m[0]) : null;
    if (bs && !/^\s*none\b/i.test(bs[1])) {
      violations.push(V(
        'astryx-overlay-double-shadow', INDEX_CSS, 0,
        m[0].slice(0, 160),
        '⇒ ⇒ astryx 浮层的**包裹层**又画了一道阴影（' + bs[1].trim() + '）⇒ ⇒ 与菜单面自己那道浮层档**叠在一起** ⇒ ⇒ **双影**（暗色下是一道黑硬边叠在浮层档上 ⇒ ⇒ 用户看到的「菜单仍有阴影」就是它）⇒ ⇒ 2026-12-18 真机实拍就是这个形状。',
      ));
    }
  }

  // ---- (b) 浮层档必须由 elevation 令牌算出来 ----
  if (tokensCss == null) {
    violations.push(V(
      'overlay-token-unreadable', TOKENS_CSS, 0,
      '读不到 ' + TOKENS_CSS,
      '⇒ ⇒ 浮层档令牌读不到 ⇒ ⇒ 浮层阴影有没有源**判不了** ⇒ ⇒ 不许当干净。',
    ));
  } else {
    const code = stripCssComments(tokensCss);
    const m = new RegExp('--' + OVERLAY_SHADOW_TOKEN.replace(/^--/, '') + ':\\s*([^;]+);').exec(code);
    if (!m) {
      violations.push(V(
        'overlay-token-missing', TOKENS_CSS, 0,
        '没有 ' + OVERLAY_SHADOW_TOKEN,
        '⇒ ⇒ 没有浮层档令牌 ⇒ ⇒ 浮层阴影只能写死数值 ⇒ ⇒ 第二套真相源。',
      ));
    } else if (!m[1].includes(OVERLAY_SHADOW_COMPOSED_FROM)) {
      violations.push(V(
        'overlay-token-not-composed', TOKENS_CSS, 0,
        OVERLAY_SHADOW_TOKEN + ' = ' + m[1],
        '⇒ ⇒ 浮层档没有从 ' + OVERLAY_SHADOW_COMPOSED_FROM + ' 算出来 ⇒ ⇒ 它自己是一套数值 ⇒ ⇒ 阴影真相源劈成两半。',
      ));
    }
  }

  // ---- (c) Radix 下拉（那三页的 Select）也要走浮层档 ----
  if (selectTsx == null) {
    violations.push(V(
      'select-overlay-shadow-unreadable', 'shadow-desktop/src/components/ui/select.tsx', 0,
      '读不到 select.tsx',
      '⇒ ⇒ 下拉浮层的阴影读不到 ⇒ ⇒ **判不了** ⇒ ⇒ 不许当干净。',
    ));
  } else {
    const cls = extractClassLiteral(selectTsx, 'max-h-[--radix-select-content-available-height]');
    if (cls == null) {
      violations.push(V(
        'select-content-class-unreadable', 'shadow-desktop/src/components/ui/select.tsx', 0,
        '认不出下拉内容层那串类名',
        '⇒ ⇒ 下拉内容层的阴影读不到 ⇒ ⇒ **判不了** ⇒ ⇒ 不许当干净。',
      ));
    } else if (!/(^|\s)menu-surface(\s|$)/.test(cls)) {
      violations.push(V(
        'select-shadow-not-overlay-tier', 'shadow-desktop/src/components/ui/select.tsx', 0,
        cls.slice(0, 160),
        '⇒ ⇒ 下拉浮层没挂表面类（menu-surface）⇒ ⇒ 它拿不到浮层档投影 ⇒ ⇒ 与 astryx 菜单不是一个阴影语言 ⇒ ⇒ 用户看到的「菜单阴影不一样」就是这么来的。',
      ));
    } else if (/(^|\s)shadow-[a-z0-9-]+(\s|$)/.test(cls)) {
      violations.push(V(
        'select-shadow-utility-duplicated', 'shadow-desktop/src/components/ui/select.tsx', 0,
        cls.slice(0, 160),
        '⇒ ⇒ 下拉浮层又自带了一个 shadow-* 工具类 ⇒ ⇒ 同一个浮层档两种拼法 ⇒ ⇒ 投影有第二个出处。',
      ));
    }
  }
  return violations;
}

/**
 * 从源码里**认出**某一层组件的类名字面量 —— 锚点是那串类名里的一个标记。
 * ⚠️ 为什么不用「按文件读」：同一文件里有好几串类名（触发器 / 内容层 / 各项）
 *   ⇒ ⇒ 必须按标记定位到**内容层**那一串。
 */
export function extractClassLiteral(text, marker) {
  if (!text) return null;
  const code = stripComments(text, {});
  const idx = code.indexOf(marker);
  if (idx < 0) return null;
  // 往左找**包住**标记的那个引号（跳过被反斜杠转义的）
  for (let i = idx - 1; i >= 0; i--) {
    const ch = code[i];
    if (ch !== '"' && ch !== "'" && ch !== '`') continue;
    let bs = 0;
    for (let k = i - 1; k >= 0 && code[k] === '\\'; k--) bs++;
    if (bs % 2 === 1) continue;
    const close = code.indexOf(ch, idx);
    if (close < 0) return null;
    return code.slice(i + 1, close);
  }
  return null;
}

/* ============================ R9 滚动条：两套写法不许同时生效 ============================ */
/**
 * 标准属性（scrollbar-width / scrollbar-color）与 WebKit 私有伪元素
 * **必须互斥地生效**。
 *
 * ⚠️ **实测依据**（2026-12-16，真机原生窗口 ＝ WebView2/Chromium 148）：
 *   元素上只要写了标准属性，Chromium 就**整族忽略** `::-webkit-scrollbar*`
 *   ⇒ ⇒ 宽度/圆角/hover 这三件**只有伪元素做得到**的东西全成死代码。
 * ⇒ ⇒ 所以标准属性必须关在「不认伪元素的引擎」那一支里
 *   （`@supports not selector(::-webkit-scrollbar)`）。
 */
export function ruleScrollbarEngineIsolation({ scrollbarCss }) {
  const violations = [];
  if (scrollbarCss == null) {
    violations.push(V(
      'scrollbar-file-missing', SCROLLBAR_CSS, 0,
      '读不到 ' + SCROLLBAR_CSS,
      '⇒ ⇒ 滚动条规则读不到 ⇒ ⇒ **判不了** ⇒ ⇒ 不许当干净。',
    ));
    return violations;
  }
  const code = stripCssComments(scrollbarCss);
  const guardIdx = code.indexOf(SCROLLBAR_STANDARD_GUARD);
  if (guardIdx < 0) {
    violations.push(V(
      'scrollbar-standard-unconditional', SCROLLBAR_CSS, 0,
      '没有 ' + SCROLLBAR_STANDARD_GUARD,
      '⇒ ⇒ 标准属性与私有伪元素会**同时**生效 ⇒ ⇒ Chromium 会忽略伪元素 ⇒ ⇒ 宽度/圆角/hover 全成死代码（2026-12-16 真机实测）⇒ ⇒ 这就是「滚动条一直没做对」的真因。',
    ));
    return violations;
  }
  // 取 @supports 块的内容（括号配平）
  const open = code.indexOf('{', guardIdx);
  let depth = 0;
  let end = -1;
  for (let k = open; k < code.length; k++) {
    const ch = code[k];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) { end = k; break; } }
  }
  const inner = end < 0 ? '' : code.slice(open + 1, end);
  const outside = code.slice(0, guardIdx) + (end < 0 ? '' : code.slice(end));
  for (const prop of ['scrollbar-width', 'scrollbar-color']) {
    // ⚠️ 判的是**属性声明**（`scrollbar-width:`）不是令牌名 ——
    //    `var(--scrollbar-width)` 是取值，出现在伪元素规则里是**应该的**。
    const decl = new RegExp('(?:^|[;{}\\s])' + prop + '\\s*:');
    if (!decl.test(inner)) {
      violations.push(V(
        'scrollbar-standard-not-guarded', SCROLLBAR_CSS, 0,
        prop + ' 不在 ' + SCROLLBAR_STANDARD_GUARD + ' 里',
        '⇒ ⇒ 不认私有伪元素的引擎（Firefox）就**没有**标准属性可读 ⇒ ⇒ 那一半引擎上滑块又回到浏览器默认。',
      ));
    }
    if (decl.test(outside)) {
      violations.push(V(
        'scrollbar-standard-outside-guard', SCROLLBAR_CSS, 0,
        prop + ' 出现在 ' + SCROLLBAR_STANDARD_GUARD + ' 之外',
        '⇒ ⇒ 它会**无条件**作用到所有元素 ⇒ ⇒ Chromium 随即忽略整族 ::-webkit-scrollbar ⇒ ⇒ 宽度/圆角/hover 全成死代码（2026-12-16 真机实测）。',
      ));
    }
  }
  return violations;
}

/* ============================ R10 浮层内容层不许带裸 border 类 ============================ */
/**
 * 浮层内容层**不许**带裸 `border` 类。
 *
 * ⚠️ **实测依据**（2026-12-16 真机原生窗口）：裸 `border` 只给宽度不给颜色，
 *   颜色回退 `currentcolor` ⇒ ⇒ 暗色下就是一道**近白描边**
 *   （实测 `border: 1px solid rgb(250,250,250)`）。
 *   ⇒ ⇒ 本仓 `@layer base` 里那条 `border-color: hsl(var(--border))` 兜不住：
 *   **astryx 的 reset 层排在我们那层上面**（产物里层序＝base → reset → astryx-base）
 *   ⇒ ⇒ 层序比较先于特异性 ⇒ ⇒ 只能由**内容层自己**显式给颜色（或干脆不要边框）。
 */
export function ruleOverlayContentBorder({ anchors, sources }) {
  const violations = [];
  const byRel = new Map(sources.map((f) => [f.rel, f.text]));
  for (const a of anchors) {
    const text = byRel.get(a.rel);
    if (text == null) {
      violations.push(V(
        'overlay-content-unreadable', a.rel, 0,
        '读不到 ' + a.rel,
        '⇒ ⇒ 浮层内容层读不到 ⇒ ⇒ 它的边框颜色**判不了** ⇒ ⇒ 不许当干净。',
      ));
      continue;
    }
    const cls = extractClassLiteral(text, a.marker);
    if (cls == null) {
      violations.push(V(
        'overlay-content-class-unreadable', a.rel, 0,
        '认不出内容层那串类名（锚点 ' + a.marker + '）',
        '⇒ ⇒ 内容层的类名读不到 ⇒ ⇒ **判不了** ⇒ ⇒ 不许当干净。',
      ));
      continue;
    }
    const tokens = cls.split(/\s+/).filter(Boolean);
    if (tokens.includes('border')) {
      violations.push(V(
        'overlay-content-border-currentcolor', a.rel, 0,
        '内容层带裸 border 类 ⇒ 边框颜色回退 currentcolor',
        '⇒ ⇒ 暗色下是一道近白描边（真机实测 1px solid rgb(250,250,250)）⇒ ⇒ 浮层看着像「描了个白边」而不是「浮起来」⇒ ⇒ 要么显式给边框色，要么不要边框。',
      ));
    }
  }
  return violations;
}

/* ============================ R13 浮层表面：必须走浮层档 ============================ */
/**
 * **所有浮层表面必须走浮层档 `--shadow-overlay`，且不许带裸 `border` 类。**
 *
 * ⚠️ **这一族补的是哪一格**（2026-12-20 真机原生窗口 ＝ WebView2/Chromium 148 实测）：
 *   菜单面一族（astyx 下拉／右键／子菜单 flyout／Radix Select）**已经**统一到浮层档
 *   —— 实测四个面各只有**一道**阴影、逐字同源，唯一绘制者＝
 *   `shadow-desktop/src/styles/menus.css:70` 的 `--shadow-overlay`；
 *   astryx 包裹层 `.astryx-popover` 实测 `none`
 *   ⇒ ⇒ **「包裹层残留」与「双层叠加」两族被实测排除**。
 *   ⇒ ⇒ 但**同一个浮层家族里还有几个面从来没进过浮层档**：
 *   PWA 横幅（`shadow-lg`）／维护态模态（`shadow-xl`）／对话页 toast（`shadow-lg`）
 *   —— 它们的投影解析到 `--shadow-elevation-lg`（与浮层档**投影相同**），
 *   却**缺浮层档自带的那道 1px 内描边**；横幅与模态另外还带着裸 `border`
 *   ⇒ ⇒ **同一个界面里两种「边的语言」**
 *   （菜单面＝浮层档投影＋内描边；这几个面＝elevation 档投影＋裸 border）
 *   ⇒ ⇒ 用户看到的「还有阴影」就是这一族。
 *
 * ⚠️ 为什么**裸 border 也判红**：裸 `border` 只给宽度不给颜色，颜色回退
 *   `currentcolor`（暗色下＝一道近白描边）⇒ ⇒ 边缘就不归浮层档管了
 *   ⇒ ⇒ 与 2026-12-16 那把在 Radix Select 内容层上做过的处理同一族。
 */
export function ruleOverlaySurfaceTier({ anchors, sources }) {
  const violations = [];
  const byRel = new Map((sources || []).map((f) => [f.rel, f.text]));
  for (const a of anchors) {
    const text = byRel.get(a.rel);
    if (text == null) {
      violations.push(V(
        'overlay-tier-anchor-unreadable', a.rel, 0,
        '读不到 ' + a.rel,
        '⇒ ⇒ 那个浮层表面读不到 ⇒ ⇒ 它走没走浮层档**判不了** ⇒ ⇒ 不许当干净。',
      ));
      continue;
    }
    const code = stripComments(text, {});
    const cls = extractClassLiteral(code, a.marker);
    if (cls == null) {
      violations.push(V(
        'overlay-tier-class-unreadable', a.rel, 0,
        '认不出表面那串类名（锚点 ' + a.marker + '）',
        '⇒ ⇒ 表面那串类名读不到 ⇒ ⇒ **判不了** ⇒ ⇒ 不许当干净。',
      ));
      continue;
    }
    const tokens = cls.split(/\s+/).filter(Boolean);
    // ⚠️ 2026-12-24：表面类由「三个入口类」承担（overlay-surface／menu-surface／
    //   dialog-surface）⇒ ⇒ 投影只有一个出处（styles/overlays.css ①）。
    const expect = Array.isArray(a.expect) ? a.expect : ['overlay-surface'];
    if (expect.length && !expect.some((c) => tokens.includes(c))) {
      violations.push(V(
        'overlay-surface-not-overlay-tier', a.rel, 0,
        cls.slice(0, 160),
        '⇒ ⇒ 这个浮层表面**没挂表面类**（' + expect.join(' / ') + '）⇒ ⇒ 它拿不到浮层档投影'
        + '⇒ ⇒ 与菜单面不是同一把尺 ⇒ ⇒ 用户看到「还有阴影」就是这么来的。',
      ));
    }
    for (const t of tokens) {
      if (/^shadow-[a-z0-9-]+$/.test(t)) {
        violations.push(V(
          'overlay-shadow-utility-duplicated', a.rel, 0,
          t,
          '⇒ ⇒ 浮层表面又自带了一个 shadow-* 工具类 ⇒ ⇒ 同一个浮层档两种拼法 ⇒ ⇒ 投影有第二个出处。',
        ));
      }
    }
    for (const t of tokens) {
      if (/^shadow-(?:sm|md|lg|xl|2xl)$/.test(t)) {
        violations.push(V(
          'overlay-surface-wrong-shadow-tier', a.rel, 0,
          t,
          '⇒ ⇒ 浮层表面用了别的投影档（' + t + '）⇒ ⇒ 投影与边缘不再同源 ⇒ ⇒ 两把尺。',
        ));
      }
      if (t === 'border') {
        violations.push(V(
          'overlay-surface-bare-border', a.rel, 0,
          cls.slice(0, 160),
          '⇒ ⇒ 浮层表面带裸 `border` 类 ⇒ ⇒ 边缘不归浮层档管（裸 border 颜色回退 currentcolor）'
          + '⇒ ⇒ 与菜单面（边缘＝浮层档内描边）不是同一把尺。',
        ));
      }
    }
  }
  return violations;
}

/* ============================ R11 菜单面统一（同一把尺） ============================ */
/**
 * 四个菜单面（下拉／右键／子菜单／下拉选择）必须共用**一把尺**：
 *   ① 表面走**浮层档**（--shadow-overlay）—— 不是 astryx 自己的 --shadow-low
 *      （那一档实测是 `rgba(0,0,0,0.28) 0 1px 2px 0` ⇒ 暗色下单层黑硬边）；
 *   ② 三个原语各自挂上同一个表面类（menu-surface）⇒ ⇒ 改一处就是改四处；
 *   ③ 几何数值在令牌里（tokens.css ← design-tokens.json 的 menu 段）。
 *
 * ⚠️ 为什么单列一族：R1 只判「有没有走令牌」，判不了「走的是**哪一档**」；
 *   R8 只盯 index.css 那一条规则与 select.tsx ⇒ ⇒ 右键菜单与子菜单那两面
 *   **从来没被任何一族盯过**（这正是「菜单阴影不一样」的根）。
 */
export function ruleMenuSurfaceUnified({ menusCss, tokensCss, designTokensJson, anchors, sources }) {
  const violations = [];
  const byRel = new Map((sources || []).map((f) => [f.rel, f.text]));

  // ---- (a) 菜单文件在不在 ----
  if (menusCss == null) {
    violations.push(V(
      'menu-surface-file-missing', MENU_CSS, 0,
      '读不到 ' + MENU_CSS,
      '⇒ ⇒ 菜单统一语言的文件读不到 ⇒ ⇒ 四个菜单面是不是同一把尺**判不了** ⇒ ⇒ 不许当干净。',
    ));
  } else {
    const code = stripCssComments(menusCss);
    const surfaceRule = /\.menu-surface[^{}]*\{[^{}]*\}/.exec(code)
      || /\[popover\]\s*>\s*\[role=['"]menu['"]\][^{}]*\{[^{}]*\}/.exec(code);
    if (!surfaceRule) {
      violations.push(V(
        'menu-surface-rule-missing', MENU_CSS, 0,
        '没有菜单表面规则',
        '⇒ ⇒ 菜单面的底色／圆角／投影／内边距没有统一出处 ⇒ ⇒ 四种菜单四种长相 ⇒ ⇒ 用户看到的「菜单不一样」就是这么来的。',
      ));
    } else if (/box-shadow\s*:/.test(surfaceRule[0])) {
      violations.push(V(
        'menu-surface-shadow-duplicated', MENU_CSS, 0,
        surfaceRule[0].slice(0, 160),
        '⇒ ⇒ 菜单文件里又声明了一次投影 ⇒ ⇒ 浮层投影有**第二处出处** ⇒ ⇒ 改一处别的面不动 ⇒ ⇒ 「修了很久还没修完」的机理。'
        + '（投影的真身＝styles/overlays.css ① 那一条。）',
      ));
    }
    if (!/\[popover\]\s*>\s*\[role=['"]menu['"]\]/.test(code)) {
      violations.push(V(
        'menu-surface-internal-faces-missing', MENU_CSS, 0,
        '没有 [popover] > [role=menu] 这条规则',
        '⇒ ⇒ astryx 的右键菜单与子菜单面是它**内部**画的（没有类名钩子）⇒ ⇒ 没有这条规则，那两面就退回 astryx 自己的表面 ⇒ ⇒ 两面不一样。',
      ));
    }
    if (!code.includes('.' + MENU_ROW_CLASS)) {
      violations.push(V(
        'menu-row-rule-missing', MENU_CSS, 0,
        '没有 .' + MENU_ROW_CLASS,
        '⇒ ⇒ 菜单行没有统一出处 ⇒ ⇒ 行高/圆角/内边距各写各的 ⇒ ⇒ 「一处一处打补丁」的根。',
      ));
    }
  }

  // ---- (b) 三个原语必须各自挂上表面类 ----
  for (const a of anchors) {
    const text = byRel.get(a.rel);
    if (text == null) {
      violations.push(V(
        'menu-surface-anchor-unreadable', a.rel, 0,
        '读不到 ' + a.rel,
        '⇒ ⇒ 那个菜单原语读不到 ⇒ ⇒ 它有没有挂表面类**判不了** ⇒ ⇒ 不许当干净。',
      ));
      continue;
    }
    const code = stripComments(text, {});
    if (!code.includes(MENU_SURFACE_CLASS)) {
      violations.push(V(
        'menu-surface-not-attached', a.rel, 0,
        '没有 ' + MENU_SURFACE_CLASS,
        '⇒ ⇒ 这个菜单面没有挂上统一表面类 ⇒ ⇒ 它不跟其它菜单面同一把尺 ⇒ ⇒ 四种菜单四种长相。',
      ));
    }
  }

  // ---- (c) 几何数值必须在令牌里 ----
  if (tokensCss == null) {
    violations.push(V(
      'menu-token-unreadable', TOKENS_CSS, 0,
      '读不到 ' + TOKENS_CSS,
      '⇒ ⇒ 菜单几何令牌读不到 ⇒ ⇒ 数值有没有源**判不了** ⇒ ⇒ 不许当干净。',
    ));
  } else {
    const code = stripCssComments(tokensCss);
    for (const name of MENU_GEOMETRY_TOKENS) {
      if (!code.includes(name + ':')) {
        violations.push(V(
          'menu-geometry-token-missing', TOKENS_CSS, 0,
          '没有 ' + name,
          '⇒ ⇒ 菜单几何少一档令牌 ⇒ ⇒ 那一档只能写死在 CSS 里 ⇒ ⇒ 菜单数值有第二套真相源。',
        ));
      }
    }
  }
  if (designTokensJson == null) {
    violations.push(V(
      'menu-token-source-unreadable', 'design-tokens.json', 0,
      '读不到 design-tokens.json',
      '⇒ ⇒ 菜单令牌源读不到 ⇒ ⇒ 菜单数值有没有源**判不了** ⇒ ⇒ 不许当干净。',
    ));
  } else {
    let parsed = null;
    try {
      parsed = JSON.parse(designTokensJson);
    } catch (e) {
      violations.push(V(
        'menu-token-source-unparsable', 'design-tokens.json', 0,
        'JSON 解析失败',
        '⇒ ⇒ 令牌源读不出来 ⇒ ⇒ 菜单数值有没有源**判不了** ⇒ ⇒ 不许当干净。',
      ));
    }
    if (parsed && !parsed.menu) {
      violations.push(V(
        'menu-token-section-missing', 'design-tokens.json', 0,
        '没有 menu 段',
        '⇒ ⇒ 设计数值的唯一真相源里没有菜单这一段 ⇒ ⇒ 菜单数值不在源上 ⇒ ⇒ 违反仓里的令牌纪律。',
      ));
    }
  }

  // ---- (d) 产品里**不许**再有子菜单调用点（2026-12-28 聊天记录连续形态刀 · **口径反转**）----
  //   为什么反转：子菜单那一面（flyout）是 astryx **内部**画的（没有类名钩子）
  //   => => 它的长相靠结构选择器 `[popover] > [role=menu]` 兜住
  //   => => 2026-12-28 那一刀把「会话概念」整族退役（新建会话菜单 + 它的一级子菜单）
  //   => => 子菜单在产品里**已经没有主人** => => 任何残留调用点都是**退役概念的残留**
  //   => => 口径反过来钉：**不许再有**（一回来就判红 => 不许压红、不许删闸、不许弱闸）。
  const submenuCallsiteFiles = (sources || [])
    .filter((f) => typeof f.rel === 'string' && !f.rel.startsWith(MENU_SUBMENU_EXCLUDED_PREFIX))
    .filter((f) => MENU_SUBMENU_FORBIDDEN_MARKERS.some((m) => new RegExp('\\b' + m + '\\b').test(f.text || '')));
  for (const f of submenuCallsiteFiles) {
    const hit = MENU_SUBMENU_FORBIDDEN_MARKERS.filter((m) => new RegExp('\\b' + m + '\\b').test(f.text || ''));
    violations.push(V(
      'menu-submenu-callsite-present', f.rel, 0,
      hit.join('、'),
      '=> => 子菜单是「新建会话菜单」那一族的概念 => => 会话概念已于 2026-12-28 整族退役 => => 产品里不许再有子菜单调用点 => => 它一回来，那一面（flyout）又变成没人量的死规则（失败长得像成功）。',
    ));
  }
  return violations;
}

/* ============================ R12 菜单内滚动不许自带规则 ============================ */
/**
 * 菜单内滚动**继承**全局那一套（styles/scrollbar.css）⇒ ⇒ 菜单文件里
 * 不许再出现任何滚动条规则 ⇒ ⇒ 两套写法（标准属性给 Firefox、
 * 私有伪元素给 Chromium/WebKit）**互斥**这件事只有一个地方说了算。
 */
export function ruleMenuScrollSingleSource({ menusCss }) {
  const violations = [];
  if (menusCss == null) {
    violations.push(V(
      'menu-scroll-file-unreadable', MENU_CSS, 0,
      '读不到 ' + MENU_CSS,
      '⇒ ⇒ 菜单文件读不到 ⇒ ⇒ 菜单内滚动是不是继承了全局那一套**判不了** ⇒ ⇒ 不许当干净。',
    ));
    return violations;
  }
  const code = stripCssComments(menusCss);
  for (const bad of MENU_SCROLLBAR_FORBIDDEN) {
    const idx = code.indexOf(bad);
    if (idx < 0) continue;
    const line = code.slice(0, idx).split(/\r?\n/).length;
    violations.push(V(
      'menu-scrollbar-duplicated', MENU_CSS, line,
      bad,
      '⇒ ⇒ 菜单文件自己又写了一份滚动条规则 ⇒ ⇒ 滚动条有了**第二处真相源** ⇒ ⇒ Chromium 会因此整族忽略私有伪元素（2026-12-16 真机实测）⇒ ⇒ 宽度/圆角/hover 全成死代码。',
    ));
  }
  if (!/overflow-y\s*:\s*auto/.test(code)) {
    violations.push(V(
      'menu-scroll-missing', MENU_CSS, 0,
      '没有 overflow-y: auto',
      '⇒ ⇒ 菜单没有内部滚动 ⇒ ⇒ 长菜单会一路顶出视口 ⇒ ⇒ 菜单必须在自己的面里滚（滚动条继承全局那一套）。',
    ));
  }
  return violations;
}

/* ============================ R14 浮层投影：全仓只有一个出处 ============================ */
/**
 * **浮层投影只许有一处声明**（2026-12-24 浮层阴影单一来源那一刀）。
 *
 * ⚠️ **为什么这一族是根因那一刀**：
 *   修不好的根不是「某一处写错」⇒ ⇒ 是**投影有三个出处**：
 *     ❶ styles/menus.css 的表面规则（菜单面）
 *     ❷ index.css 的 .dialog-surface（对话框）
 *     ❸ **Tailwind 的 shadow-overlay 工具类**（两个浮条）
 *   ⇒ ⇒ 每补一处、每迁一次组件库就掉一处 ⇒ ⇒ 永远修不完。
 *   ⇒ ⇒ 这一族把「**只许一处**」钉成形状级判据：
 *     · styles/overlays.css ① 那条规则**必须存在**，且取值必须是 var(--shadow-overlay)；
 *     · 三个表面类 ＋ 结构兜底**必须都落在那一条规则里**；
 *     · 别的 CSS 文件里**不许**再出现 box-shadow 声明；
 *     · 产品源码（ts/tsx）里**不许**出现任何 box-shadow 声明（含行内样式）。
 *
 * ⚠️ **读不到＝判不了，不许当干净** —— 规则整体消失时判红（不放过）。
 */
export function ruleOverlayShadowSingleSource({ overlaysCss, cssFiles, sources }) {
  const violations = [];

  if (overlaysCss == null) {
    violations.push(V(
      'overlay-shadow-file-unreadable', OVERLAYS_CSS, 0,
      '读不到 ' + OVERLAYS_CSS,
      '⇒ ⇒ 浮层投影的出处读不到 ⇒ ⇒ 「是不是只有一处」**判不了** ⇒ ⇒ 不许当干净。',
    ));
    return violations;
  }
  const code = stripCssComments(overlaysCss);

  // ---- ❶ 那一条规则必须存在，且取值必须是浮层档令牌 ----
  const rule = /\.overlay-surface[^{}]*\{[^{}]*\}/.exec(code);
  if (!rule) {
    violations.push(V(
      'overlay-shadow-rule-missing', OVERLAYS_CSS, 0,
      '没有 .overlay-surface 开头的那条投影规则',
      '⇒ ⇒ 浮层投影的**唯一出处**没了 ⇒ ⇒ 投影散回各处 ⇒ ⇒ 又回到「一刀刀补」。',
    ));
    return violations;
  }
  const ruleText = rule[0];
  if (!/box-shadow\s*:\s*var\(--shadow-overlay\)/.test(ruleText)) {
    violations.push(V(
      'overlay-shadow-not-token', OVERLAYS_CSS, 0,
      ruleText.slice(0, 200),
      '⇒ ⇒ 那条规则没有走 --shadow-overlay ⇒ ⇒ 浮层档被换成别的值（或写死）⇒ ⇒ 阴影真相源又劈成两半。',
    ));
  }

  // ---- ❷ 三个表面类 ＋ 结构兜底必须都在那一条规则里 ----
  for (const cls of OVERLAY_SURFACE_CLASSES) {
    if (!ruleText.includes('.' + cls)) {
      violations.push(V(
        'overlay-surface-class-not-in-rule', OVERLAYS_CSS, 0,
        ruleText.slice(0, 200),
        '⇒ ⇒ 表面类 .' + cls + ' **不在这条规则里** ⇒ ⇒ 那一族浮层拿不到浮层档投影 ⇒ ⇒ 与其它浮层不是同一把尺。',
      ));
    }
  }
  const structural = OVERLAY_SURFACE_STRUCTURAL.replace(/\s+/g, '');
  const normalizedRule = ruleText.replace(/\s+/g, '');
  if (!normalizedRule.includes(structural)) {
    violations.push(V(
      'overlay-structural-fallback-missing', OVERLAYS_CSS, 0,
      ruleText.slice(0, 200),
      '⇒ ⇒ 结构兜底 ' + OVERLAY_SURFACE_STRUCTURAL + ' 不在那条规则里 ⇒ ⇒ 组件库内部画的那两面（右键菜单／子菜单）没有类名钩子 ⇒ ⇒ 拿不到浮层档。',
    ));
  }

  // ---- ❸ 别的 CSS 文件里不许再声明 box-shadow ----
  for (const f of cssFiles || []) {
    if (f.rel === OVERLAYS_CSS) continue;
    const css = stripCssComments(f.text);
    css.split(/\r?\n/).forEach((ln, idx) => {
      if (!/box-shadow\s*:/.test(ln)) return;
      violations.push(V(
        'overlay-shadow-second-source', f.rel, idx + 1, ln.trim(),
        '⇒ ⇒ 这里又声明了一次投影 ⇒ ⇒ 浮层投影有**第二处出处** ⇒ ⇒ 改一处别的面不动 ⇒ ⇒ 这就是「修了很久还没修完」的机理。',
      ));
    });
  }

  // ---- ❹ 产品源码里不许有 box-shadow 声明（含行内样式） ----
  for (const f of sources || []) {
    const ts = stripComments(f.text, {});
    ts.split(/\r?\n/).forEach((ln, idx) => {
      if (!/box-?shadow\s*[:=]/i.test(ln)) return;
      violations.push(V(
        'overlay-shadow-inline', f.rel, idx + 1, ln.trim(),
        '⇒ ⇒ 源码里写了投影 ⇒ ⇒ 绕过了令牌与那一处出处 ⇒ ⇒ 浮层投影又多一个真相源。',
      ));
    });
  }
  return violations;
}

/* ============================ R15 浮层档只有一个拼法 ============================ */
/**
 * **浮层档不许有两种拼法**。
 *
 * ⚠️ 为什么：Tailwind 的 shadow-overlay 工具类会把同一个令牌包成
 *   --tw-shadow ＋ 四道透明层（inset／ring／ring-offset）
 *   ⇒ ⇒ 实测：菜单面算出来 3 段、浮条算出来 7 段
 *   ⇒ ⇒ **像素一样、计算值不同** ⇒ ⇒ 「同一个浮层语言」名存实亡。
 * ⇒ ⇒ 这一族把拼法收到**一个**：
 *   · Tailwind 的阴影刻度里**不许**再有 overlay 档；
 *   · 产品源码里**不许**再出现 shadow-overlay 这个类名。
 */
export function ruleOverlayShadowOneSpelling({ tailwindConfig, sources, cssFiles }) {
  const violations = [];

  // ---- ❶ Tailwind 刻度里不许再有 overlay 档 ----
  const table = parseBoxShadowTable(tailwindConfig);
  if (!table) {
    violations.push(V(
      'overlay-spelling-table-missing', TAILWIND_CONFIG, 0,
      'boxShadow 覆盖表读不到',
      '⇒ ⇒ 刻度里有没有 overlay 档**判不了** ⇒ ⇒ 不许当干净。',
    ));
  } else {
    for (const e of table.entries) {
      if (e.key !== 'overlay') continue;
      violations.push(V(
        'overlay-shadow-utility-kept', TAILWIND_CONFIG, 0,
        'boxShadow.overlay = ' + e.value,
        '⇒ ⇒ Tailwind 刻度里还留着浮层档 ⇒ ⇒ shadow-overlay 那个工具类'
        + '⇒ ⇒ 会把同一个令牌包成另一套计算值 ⇒ ⇒ 浮层投影又有了第二种拼法。',
      ));
    }
  }

  // ---- ❷ 产品源码里不许再出现 shadow-overlay 这个类名 ----
  const scanner = (rel, text, isCss) => {
    const code = isCss ? stripCssComments(text) : stripComments(text, {});
    code.split(/\r?\n/).forEach((ln, idx) => {
      // 类名出现 ⇒ 前面必须是类名边界（空格／引号），不是 --shadow-overlay
      if (!new RegExp('(^|[\\s"\'])shadow-overlay([\\s"\']|$)').test(ln)) return;
      violations.push(V(
        'overlay-shadow-forbidden-class', rel, idx + 1, ln.trim(),
        '⇒ ⇒ 又用了 shadow-overlay（Tailwind 工具类）'
        + '⇒ ⇒ 同一个浮层档两种拼法 ⇒ ⇒ 浮层投影又有了第二个出处。',
      ));
    });
  };
  for (const f of sources || []) scanner(f.rel, f.text, false);
  for (const f of cssFiles || []) scanner(f.rel, f.text, true);
  return violations;
}

/* ============================ R16 一个浮层只画一个盒子 ============================ */
/**
 * 组件库的包裹层（.astryx-popover）**不许画表面**。
 *
 * ⚠️ **为什么这是「菜单还有阴影」的观感来源**（2026-12-24 真渲染实测）：
 *   astyx 的下拉菜单有**两层盒子** ——
 *     ① 包裹层 .astryx-popover：底色 ＋ 圆角 **12px**（组件库自己的表面样式）
 *     ② 内层 [role=menu]：底色 ＋ 圆角 **10px** ＋ **投影**
 *   ⇒ ⇒ 看得见的面板边是 12px 那一层，画投影的是 10px 那一层
 *      ⇒ ⇒ **四个角上投影比面板内缩 2px**（错位，不是太重）
 *      ⇒ ⇒ 用户看到的「菜单还有阴影」就是它。
 * ⇒ ⇒ 所以包裹层必须连底色／圆角／内边距一起归零
 *      ⇒ ⇒ 面板 ＝ 投影的那个盒子 ＝ 令牌里的 --menu-surface-radius。
 */
export function ruleOverlayWrapperSingleBox({ overlaysCss }) {
  const violations = [];
  if (overlaysCss == null) {
    violations.push(V(
      'overlay-wrapper-file-unreadable', OVERLAYS_CSS, 0,
      '读不到 ' + OVERLAYS_CSS,
      '⇒ ⇒ 包裹层那条规则读不到 ⇒ ⇒ 包裹层有没有画表面**判不了** ⇒ ⇒ 不许当干净。',
    ));
    return violations;
  }
  const code = stripCssComments(overlaysCss);
  const m = new RegExp('\\.' + OVERLAY_WRAPPER_CLASS + '\\s*\\{[^}]*\\}').exec(code);
  if (!m) {
    violations.push(V(
      'overlay-wrapper-rule-missing', OVERLAYS_CSS, 0,
      '没有 .' + OVERLAY_WRAPPER_CLASS + ' 那条规则',
      '⇒ ⇒ 包裹层不再被钉住 ⇒ ⇒ 它会退回组件库自己的表面（底色 ＋ 12px 圆角）'
      + '⇒ ⇒ 面板边与投影边错位 ⇒ ⇒ 「菜单还有阴影」复发（静默复发，不报错）。',
    ));
    return violations;
  }
  const body = m[0];
  const need = [
    [/background\s*:\s*transparent/, '底色', '包裹层还画着底色 ⇒ ⇒ 面板边与投影边不是同一个盒子'],
    [/border-radius\s*:\s*0/, '圆角', '包裹层还画着圆角 ⇒ ⇒ 面板边与投影边错位'],
    [/padding\s*:\s*0/, '内边距', '包裹层还画着内边距 ⇒ ⇒ 面板尺寸与投影盒子不一致'],
    [/box-shadow\s*:\s*none/, '投影', '包裹层还画着投影 ⇒ ⇒ 双影'],
  ];
  for (const [re, name, why] of need) {
    if (re.test(body)) continue;
    violations.push(V(
      'overlay-wrapper-paints-surface', OVERLAYS_CSS, 0,
      body.slice(0, 200),
      '⇒ ⇒ 包裹层没有归零' + name + '（' + why + '）。',
    ));
  }
  return violations;
}

/* ============================ R17 侧栏：表面只许一层 ＋ 根盒不许越界 ============================ */
/**
 * 侧栏那一格**不许有第二层半透明面**；导航根盒**不许越出侧栏**。
 *
 * ⚠️ **为什么要有这一族**（2026-12-27 侧栏灰影那一刀）：
 *   用户三次投诉「这个阴影我已经提了很久了为什么还是有」⇒ ⇒ 真因**不是投影**。
 *   astryx 的 `SideNav` **根盒**自带两条样式（`@astryxdesign/core` 的
 *   `src/SideNav/SideNav.tsx` 的 `styles.root`）：
 *     ❶ `width: 260` —— 宽度**写死**
 *     ❷ `backgroundColor: 'inherit'` —— 背景**跟着父级继承**
 *   ⇒ ⇒ ❷ 把侧栏那层半透明玻璃（`--glass-surface`，暗色 7.8% 白）
 *        **在侧栏自己画过的那层之上再画一遍** ⇒ ⇒ 多叠一层 alpha
 *        ⇒ ⇒ 侧栏里那块区域**读起来就是一块更浅的灰面板**
 *        （用户截图实测：区内 (47,47,47) vs 区外 (29,29,30)；
 *          1-(1-0.078)² = 0.152 ≈ 两倍单层）
 *        ⇒ ⇒ **它从来不是 box-shadow** ⇒ ⇒ 2026-12-24 那一刀
 *            （浮层投影单一出处）**结构上就治不到它**
 *        ⇒ ⇒ 这就是「为什么还是有」的直白答案。
 *   ⇒ ⇒ ❶ 则是另一半：导航根盒 260px 比侧栏内容盒
 *        （227px ＝ 260 − 32 内边距 − 1 边框）宽 33px
 *        ⇒ ⇒ 探出侧栏右边线 ⇒ ⇒ 选中那一格的圆角块探进对话列
 *        （用户截图实测：面板 x=17..276；选中格 x=25..268）。
 * ⇒ ⇒ 这一族把**两个几何事实**钉成形状级判据（不许靠「记得手动改」）：
 *     · 侧栏的玻璃面**只许画一次**（文件里 `glass` 这个类名只许出现一次）；
 *     · 导航根盒**必须被钉成「随侧栏走 ＋ 自己不画面」**
 *       （`width: '100%'` ＋ `backgroundColor: 'transparent'` 必须在 `<SideNav>` 上）。
 */
export function ruleSidebarSingleSurface({ layoutText }) {
  const violations = [];
  if (layoutText == null) {
    violations.push(V(
      'sidebar-layout-unreadable', SIDEBAR_LAYOUT, 0,
      '读不到 ' + SIDEBAR_LAYOUT,
      '⇒ ⇒ 侧栏那一格读不到 ⇒ ⇒ 「有没有第二层玻璃面／根盒有没有越界」**判不了** ⇒ ⇒ 不许当干净。',
    ));
    return violations;
  }
  const code = stripComments(layoutText, {});

  // ---- ❶ 玻璃面只许一层 ----
  const glassHits = code.match(/(?:^|[\s'"\`])glass(?:[\s'"\`]|$)/g) || [];
  if (glassHits.length !== 1) {
    violations.push(V(
      'sidebar-glass-not-single', SIDEBAR_LAYOUT, 0,
      'glass 这个类名出现 ' + glassHits.length + ' 次',
      '⇒ ⇒ 侧栏里出现了 ' + glassHits.length + ' 层半透明玻璃面 ⇒ ⇒ 多叠一层 alpha'
      + ' ⇒ ⇒ 侧栏读起来就是一块更浅的灰面板（用户三次投诉的「阴影／灰影」）'
      + ' ⇒ ⇒ 玻璃面必须**只由侧栏外壳画一次**。',
    ));
  }

  // ---- ❷ 导航根盒：随侧栏走 ＋ 自己不画面 ----
  const start = code.indexOf('<SideNav');
  const end = code.indexOf('</SideNav>');
  if (start < 0 || end < 0) {
    violations.push(V(
      'sidebar-nav-missing', SIDEBAR_LAYOUT, 0,
      '找不到 <SideNav> 元素',
      '⇒ ⇒ 侧栏的导航根盒不见了 ⇒ ⇒ 「根盒有没有被钉住」**判不了** ⇒ ⇒ 不许当干净。',
    ));
    return violations;
  }
  const region = code.slice(start, end);
  const need = [
    [/backgroundColor\s*:\s*'transparent'/, "backgroundColor: 'transparent'",
      '导航根盒会再 inherit 一层半透明玻璃 ⇒ ⇒ 侧栏那块「灰影面板」复发'],
    [/width\s*:\s*'100%'/, "width: '100%'",
      '导航根盒退回组件库写死的 260px ⇒ ⇒ 比侧栏内容盒宽 33px ⇒ ⇒ 越界'],
  ];
  for (const [re, name, why] of need) {
    if (re.test(region)) continue;
    violations.push(V(
      'sidebar-nav-geometry-unpinned', SIDEBAR_LAYOUT, 0,
      '缺 ' + name,
      '⇒ ⇒ ' + why + '。',
    ));
  }
  return violations;
}

/** ============================ 正控/负控（变异并入普通跑） ============================ */
/**
 * ⚠️ **这几条不是「自检专属」** —— 它们在**普通跑**里也会执行。
 *
 * 目的：判据被掏空（语法合法、恒真）时，闸在**普通路径**上就红。
 * 机制：每族判据各有一份「改坏样本」⇒ ⇒ 判据恒真 ⇒ ⇒ 改坏样本不会被判红
 *       ⇒ ⇒ 闸报 kind=rule-disabled ⇒ ⇒ EXIT=1。
 */
const TOKENS_FIXTURE = {
  scrollbar: {
    width: '10px',
    radius: '5px',
    track: 'transparent',
    light: { thumb: '#D4D4D8', thumbHover: '#A1A1AA' },
    dark: { thumb: '#3F3F46', thumbHover: '#52525B' },
  },
};

const GOOD_TAILWIND = [
  "boxShadow: {",
  '  DEFAULT: "var(--shadow-elevation-sm)",',
  '  sm: "var(--shadow-elevation-sm)",',
  '  md: "var(--shadow-elevation-md)",',
  '  lg: "var(--shadow-elevation-lg)",',
  '  xl: "var(--shadow-elevation-lg)",',
  '  "2xl": "var(--shadow-elevation-lg)",',
  '  "2xs": "var(--shadow-elevation-sm)",',
  '  xs: "var(--shadow-elevation-sm)",',
  '  overlay: "var(--shadow-overlay)",',
  '  none: "none",',
  "}",
].join('\n');

/** R14/R15/R16 的正控夹具 —— 浮层投影的**单一出处**那一份（干净的样子）。 */
const GOOD_OVERLAYS_CSS = [
  '.overlay-surface,',
  '.menu-surface,',
  "[popover] > [role='menu']",
  '.dialog-surface {',
  '  box-shadow: var(--shadow-overlay) !important;',
  '}',
  '.astryx-popover {',
  '  background: transparent !important;',
  '  border-radius: 0 !important;',
  '  padding: 0 !important;',
  '  box-shadow: none !important;',
  '}',
].join('\n');

/** R17 的正控夹具 —— 侧栏玻璃面只一层，导航根盒被钉住（2026-12-27 那一刀之后）。 */
const GOOD_SIDEBAR_LAYOUT = [
  '<aside className="flex w-[var(--sidebar-width)] flex-shrink-0 flex-col border-r border-border glass p-4">',
  '  <SideNav',
  '    className="min-h-0 flex-1"',
  '    collapsible={{ isCollapsed: narrow, hasButton: false }}',
  '    style={{',
  "      backgroundColor: 'transparent',",
  "      ...(narrow ? {} : { width: '100%' }),",
  '    }}',
  '  >',
  '    {sections}',
  '  </SideNav>',
  '</aside>',
].join('\n');

/** Tailwind 刻度的干净版本 —— **没有** overlay 档（2026-12-24 那一刀之后）。 */
const GOOD_TAILWIND_NO_OVERLAY = GOOD_TAILWIND
  .split('\n')
  .filter((l) => !l.includes('overlay:'))
  .join('\n');

const GOOD_SCROLLBAR_CSS = [
  '* {',
  '  scrollbar-width: thin;',
  '  scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);',
  '}',
  '::-webkit-scrollbar { width: var(--scrollbar-width); }',
  '::-webkit-scrollbar-track { background: var(--scrollbar-track); }',
  '::-webkit-scrollbar-thumb { background: var(--scrollbar-thumb); }',
  '::-webkit-scrollbar-corner { background: var(--scrollbar-track); }',
].join('\n');

/** R11/R12 的正控夹具 —— 几何令牌与菜单文件。 */
const GOOD_MENUS_CSS = [
  '.menu-surface,',
  "[popover] > [role='menu'] {",
  '  padding: 4px;',
  '}',
  '.menu-row {',
  '  padding: 4px;',
  '}',
  "[role='menu'] { overflow-y: auto !important; }",
].join('\n');

const GOOD_TOKENS_CSS = [
  ':root {',
  '  --menu-surface-radius: 10px;',
  '  --menu-surface-padding: 4px;',
  '  --menu-surface-min-width: 160px;',
  '  --menu-surface-max-height: 320px;',
  '  --menu-row-radius: 6px;',
  '  --menu-row-min-height: 32px;',
  '  --menu-row-padding-block: 6px;',
  '  --menu-row-padding-inline: 10px;',
  '  --menu-row-gap: 8px;',
  '}',
].join('\n');

const GOOD_TOKENS_JSON = JSON.stringify({ menu: { surfaceRadius: '10px', rowRadius: '6px' } });


export const POSITIVE_CONTROLS = [
  {
    rule: 'R1',
    name: '负控 R1：boxShadow 覆盖表少一档 ⇒ 必须判红',
    run: () => {
      const cfg = GOOD_TAILWIND.replace('  xl: "var(--shadow-elevation-lg)",', '').replace('  "2xs": "var(--shadow-elevation-sm)",', '').replace('  xs: "var(--shadow-elevation-sm)",', '');
      const r = ruleShadowTokens({ tailwindConfig: cfg, sources: [] });
      return r.some((x) => x.kind === 'shadow-scale-uncovered');
    },
  },
  {
    rule: 'R1',
    name: '负控 R1：注册表刻度表漏一档（与实装 Tailwind 对不上）⇒ 必须判红',
    run: () => {
      const r = ruleShadowTokens({
        tailwindConfig: GOOD_TAILWIND,
        sources: [],
        builtinScale: ['DEFAULT', '2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl'],
        registryScale: ['DEFAULT', '2xs', 'xs', 'sm', 'md', 'lg', 'xl'],
      });
      return r.some((x) => x.kind === 'shadow-scale-registry-stale');
    },
  },
  {
    rule: 'R1',
    name: '负控 R1：实装刻度含 2xl 而覆盖表缺 2xl ⇒ 必须判红',
    run: () => {
      const cfg = GOOD_TAILWIND.replace('  "2xl": "var(--shadow-elevation-lg)",', '');
      const r = ruleShadowTokens({
        tailwindConfig: cfg,
        sources: [],
        builtinScale: ['DEFAULT', '2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl'],
      });
      return r.some((x) => x.kind === 'shadow-scale-uncovered' && /2xl/.test(x.text));
    },
  },
  {
    rule: 'R1',
    name: '负控 R1：某一档写死 rgba ⇒ 必须判红',
    run: () => {
      const cfg = GOOD_TAILWIND.replace('xl: "var(--shadow-elevation-lg)"', 'xl: "0 20px 25px -5px rgba(0,0,0,0.1)"');
      const r = ruleShadowTokens({ tailwindConfig: cfg, sources: [] });
      return r.some((x) => x.kind === 'shadow-not-token');
    },
  },
  {
    rule: 'R1',
    name: '负控 R1：源码里散写任意值阴影 ⇒ 必须判红',
    run: () => {
      const r = ruleShadowTokens({
        tailwindConfig: GOOD_TAILWIND,
        sources: [{ rel: 'shadow-desktop/src/pages/X.tsx', text: 'const a = <div className="shadow-[0_2px_4px_rgba(0,0,0,0.3)]" />' }],
      });
      return r.some((x) => x.kind === 'shadow-arbitrary');
    },
  },
  {
    rule: 'R2',
    name: '负控 R2：滚动条只剩私有伪元素（去掉标准属性）⇒ 必须判红',
    run: () => {
      const css = '::-webkit-scrollbar { width: 8px; } ::-webkit-scrollbar-thumb { background: #888; }';
      const r = ruleScrollbarDual({ scrollbarCss: css, tokensJson: TOKENS_FIXTURE });
      return r.some((x) => x.kind === 'scrollbar-missing-mechanism');
    },
  },
  {
    rule: 'R2',
    name: '负控 R2：明暗两套滑块色相同 ⇒ 必须判红',
    run: () => {
      const tokens = { scrollbar: { width: '10px', track: 'transparent', light: { thumb: '#888888', thumbHover: '#999999' }, dark: { thumb: '#888888', thumbHover: '#999999' } } };
      const r = ruleScrollbarDual({ scrollbarCss: GOOD_SCROLLBAR_CSS, tokensJson: tokens });
      return r.some((x) => x.kind === 'scrollbar-same-variant');
    },
  },
  {
    rule: 'R2',
    name: '负控 R2：滑块色写死不接令牌 ⇒ 必须判红',
    run: () => {
      const css = GOOD_SCROLLBAR_CSS.replace('var(--scrollbar-thumb)', '#888888');
      const r = ruleScrollbarDual({ scrollbarCss: css, tokensJson: TOKENS_FIXTURE });
      return r.some((x) => x.kind === 'scrollbar-not-token');
    },
  },
  {
    rule: 'R3',
    name: '负控 R3：手写 role=menu 浮层 ⇒ 必须判红',
    run: () => {
      const r = ruleOverlayPrimitive({
        sources: [{ rel: 'shadow-desktop/src/pages/X.tsx', text: 'const a = <div role="menu" className="absolute z-50" />' }],
        allowedRels: [],
        orphanRels: [],
      });
      return r.some((x) => x.kind === 'handwritten-overlay-role');
    },
  },
  {
    rule: 'R3',
    name: '负控 R3：手写模态（fixed inset-0 ＋ z-50）⇒ 必须判红',
    run: () => {
      const r = ruleOverlayPrimitive({
        sources: [{ rel: 'shadow-desktop/src/pages/Y.tsx', text: 'const b = <div className="fixed inset-0 z-50 bg-black/70" />' }],
        allowedRels: [],
        orphanRels: [],
      });
      return r.some((x) => x.kind === 'handwritten-overlay-modal');
    },
  },
  {
    rule: 'R4',
    name: '负控 R4：孤儿浮层被接到产品上 ⇒ 必须判红',
    run: () => {
      const r = ruleOrphanOverlays({
        sources: [{ rel: 'shadow-desktop/src/pages/Z.tsx', text: 'import { MoveSessionDialog } from ../components/MoveSessionDialog;' }],
        orphans: [{ rel: 'shadow-desktop/src/components/MoveSessionDialog.tsx' }],
      });
      return r.some((x) => x.kind === 'orphan-overlay-wired');
    },
  },
  {
    rule: 'R5',
    name: '负控 R5：第二处滚动条规则 ⇒ 必须判红',
    run: () => {
      const r = ruleSingleScrollbarSource({
        cssFiles: [{ rel: 'shadow-desktop/src/App.css', text: '::-webkit-scrollbar { width: 8px; }' }],
      });
      return r.some((x) => x.kind === 'duplicate-scrollbar-source');
    },
  },
  {
    rule: 'R6',
    name: '负控 R6：菜单底座文件里没有 astryx 的 import ⇒ 必须判红',
    run: () => {
      const r = ruleASTRYXOverlayBase({
        sources: [{ rel: 'shadow-desktop/src/components/ui/dropdown-menu.tsx', text: 'import * as React from "react";' }],
        base: [{ rel: 'shadow-desktop/src/components/ui/dropdown-menu.tsx', import: '@astryxdesign/core/DropdownMenu' }],
        forbidden: [],
      });
      return r.some((x) => x.kind === 'astryx-base-violated');
    },
  },
  {
    rule: 'R6',
    name: '负控 R6：又 import 了 @radix-ui/react-dropdown-menu ⇒ 必须判红',
    run: () => {
      const r = ruleASTRYXOverlayBase({
        sources: [{ rel: 'shadow-desktop/src/pages/X.tsx', text: 'import * as D from "@radix-ui/react-dropdown-menu";' }],
        base: [],
        forbidden: ['@radix-ui/react-dropdown-menu'],
      });
      return r.some((x) => x.kind === 'astryx-base-regressed');
    },
  },
  {
    rule: 'R7',
    name: '负控 R7：astryx 的阴影 token 没指向我们的 elevation 令牌 ⇒ 必须判红',
    run: () => {
      const r = ruleASTRYXShadowAlias({
        themeText: "tokens: { '--shadow-low': '0 2px 4px rgba(0,0,0,0.2)' }",
        aliases: [['--shadow-low', 'var(--shadow-elevation-sm)']],
      });
      return r.some((x) => x.kind === 'astryx-shadow-alias-missing');
    },
  },
  {
    rule: 'R1',
    name: '负控 R1：浮层档写死 rgba ⇒ 必须判红（新放行的那一档不许变漏斗）',
    run: () => {
      const cfg = GOOD_TAILWIND.replace('overlay: "var(--shadow-overlay)"', 'overlay: "0 4px 8px rgba(0,0,0,0.3)"');
      const r = ruleShadowTokens({ tailwindConfig: cfg, sources: [] });
      return r.some((x) => x.kind === 'shadow-not-token');
    },
  },
  {
    rule: 'R8',
    name: '负控 R8：astryx 浮层**包裹层**又画一道阴影 ⇒ 必须判红（双影）',
    run: () => {
      const r = ruleOverlaySurfaceShadow({
        overlaysCss: '.astryx-popover { box-shadow: var(--shadow-overlay) !important; }',
        tokensCss: ':root { --shadow-overlay: var(--shadow-elevation-lg), inset 0 0 0 1px #fff; }',
        selectTsx: "const a = 'max-h-[--radix-select-content-available-height] menu-surface'",
      });
      return r.some((x) => x.kind === 'astryx-overlay-double-shadow');
    },
  },
  {
    rule: 'R8',
    name: '负控 R8：包裹层留着 astryx 自己的 --shadow-low（黑硬边）⇒ 必须判红',
    run: () => {
      const r = ruleOverlaySurfaceShadow({
        overlaysCss: '.astryx-popover { box-shadow: var(--shadow-low) !important; }',
        tokensCss: ':root { --shadow-overlay: var(--shadow-elevation-lg), inset 0 0 0 1px #fff; }',
        selectTsx: "const a = 'max-h-[--radix-select-content-available-height] menu-surface'",
      });
      return r.some((x) => x.kind === 'astryx-overlay-double-shadow');
    },
  },
  {
    rule: 'R8',
    name: '正控 R8：包裹层阴影已清零 ⇒ 不许判红（尺子不许误伤）',
    run: () => {
      const r = ruleOverlaySurfaceShadow({
        overlaysCss: '.astryx-popover { box-shadow: none !important; }',
        tokensCss: ':root { --shadow-overlay: var(--shadow-elevation-lg), inset 0 0 0 1px #fff; }',
        selectTsx: "const a = 'max-h-[--radix-select-content-available-height] menu-surface'",
      });
      return r.length === 0;
    },
  },
  {
    rule: 'R8',
    name: '负控 R8：包裹层回到 --shadow-low（另一档）⇒ 同样必须判红',
    run: () => {
      const r = ruleOverlaySurfaceShadow({
        overlaysCss: '.astryx-popover { box-shadow: var(--shadow-low) !important; }',
        tokensCss: ':root { --shadow-overlay: var(--shadow-elevation-lg), inset 0 0 0 1px #fff; }',
        selectTsx: "const a = 'max-h-[--radix-select-content-available-height] menu-surface'",
      });
      return r.some((x) => x.kind === 'astryx-overlay-double-shadow');
    },
  },
  {
    rule: 'R8',
    name: '负控 R8：下拉浮层回到 shadow-md ⇒ 必须判红',
    run: () => {
      const r = ruleOverlaySurfaceShadow({
        overlaysCss: '.astryx-popover { box-shadow: none !important; }',
        tokensCss: ':root { --shadow-overlay: var(--shadow-elevation-lg), inset 0 0 0 1px #fff; }',
        selectTsx: "const a = 'max-h-[--radix-select-content-available-height] shadow-md'",
      });
      return r.some((x) => x.kind === 'select-shadow-not-overlay-tier');
    },
  },
  {
    rule: 'R8',
    name: '负控 R8：浮层档令牌不来自 elevation ⇒ 必须判红',
    run: () => {
      const r = ruleOverlaySurfaceShadow({
        overlaysCss: '.astryx-popover { box-shadow: none !important; }',
        tokensCss: ':root { --shadow-overlay: 0 4px 8px rgba(0,0,0,0.3); }',
        selectTsx: "const a = 'max-h-[--radix-select-content-available-height] menu-surface'",
      });
      return r.some((x) => x.kind === 'overlay-token-not-composed');
    },
  },
  {
    rule: 'R9',
    name: '负控 R9：标准属性无条件写在元素上 ⇒ 必须判红（真机实测那一格）',
    run: () => {
      const css = '::-webkit-scrollbar { width: 10px; }\n* { scrollbar-width: thin; scrollbar-color: var(--scrollbar-thumb) transparent; }';
      const r = ruleScrollbarEngineIsolation({ scrollbarCss: css });
      return r.some((x) => x.kind === 'scrollbar-standard-unconditional');
    },
  },
  {
    rule: 'R9',
    name: '负控 R9：标准属性被移出 @supports ⇒ 必须判红',
    run: () => {
      const css = '@supports not selector(::-webkit-scrollbar) { * { scrollbar-width: thin; } }\n* { scrollbar-color: var(--scrollbar-thumb) transparent; }';
      const r = ruleScrollbarEngineIsolation({ scrollbarCss: css });
      return r.some((x) => x.kind === 'scrollbar-standard-outside-guard');
    },
  },
  {
    rule: 'R10',
    name: '负控 R10：浮层内容层带裸 border 类 ⇒ 必须判红（暗色近白描边那一格）',
    run: () => {
      const r = ruleOverlayContentBorder({
        anchors: [{ rel: 'shadow-desktop/src/components/ui/select.tsx', marker: 'max-h-[--radix-select-content-available-height]' }],
        sources: [{ rel: 'shadow-desktop/src/components/ui/select.tsx', text: "const a = 'max-h-[--radix-select-content-available-height] rounded-md border bg-popover shadow-overlay'" }],
      });
      return r.some((x) => x.kind === 'overlay-content-border-currentcolor');
    },
  },
  {
    rule: 'R11',
    name: '负控 R11：菜单文件里又写一份投影 ⇒ 必须判红（第二处出处）',
    run: () => {
      const r = ruleMenuSurfaceUnified({
        menusCss: '.menu-surface { box-shadow: var(--shadow-low) !important; }\n[popover] > [role=menu] { box-shadow: var(--shadow-low) !important; }\n.menu-row { padding: 4px; }',
        tokensCss: GOOD_TOKENS_CSS,
        designTokensJson: GOOD_TOKENS_JSON,
        anchors: [],
        sources: [],
      });
      return r.some((x) => x.kind === 'menu-surface-shadow-duplicated');
    },
  },
  {
    rule: 'R11',
    name: '负控 R11：右键／子菜单那两面没人兜（缺 [popover] > [role=menu]）⇒ 必须判红',
    run: () => {
      const r = ruleMenuSurfaceUnified({
        menusCss: '.menu-surface { box-shadow: var(--shadow-overlay) !important; }\n.menu-row { padding: 4px; }',
        tokensCss: GOOD_TOKENS_CSS,
        designTokensJson: GOOD_TOKENS_JSON,
        anchors: [],
        sources: [],
      });
      return r.some((x) => x.kind === 'menu-surface-internal-faces-missing');
    },
  },
  {
    rule: 'R11',
    name: '负控 R11：某个菜单原语不挂表面类 ⇒ 必须判红',
    run: () => {
      const r = ruleMenuSurfaceUnified({
        menusCss: GOOD_MENUS_CSS,
        tokensCss: GOOD_TOKENS_CSS,
        designTokensJson: GOOD_TOKENS_JSON,
        anchors: [{ rel: 'shadow-desktop/src/components/ui/context-menu.tsx' }],
        sources: [{ rel: 'shadow-desktop/src/components/ui/context-menu.tsx', text: "const a = 'menu-row';" }],
      });
      return r.some((x) => x.kind === 'menu-surface-not-attached');
    },
  },
  {
    rule: 'R11',
    name: '负控 R11：菜单几何少一档令牌 ⇒ 必须判红',
    run: () => {
      const r = ruleMenuSurfaceUnified({
        menusCss: GOOD_MENUS_CSS,
        tokensCss: ':root { --menu-surface-radius: 10px; }',
        designTokensJson: GOOD_TOKENS_JSON,
        anchors: [],
        sources: [],
      });
      return r.some((x) => x.kind === 'menu-geometry-token-missing');
    },
  },
  {
    rule: 'R11',
    name: '负控 R11：产品里出现子菜单调用点 ⇒ 必须判红（会话概念已退役，子菜单不许回来）',
    run: () => {
      const r = ruleMenuSurfaceUnified({
        menusCss: GOOD_MENUS_CSS,
        tokensCss: GOOD_TOKENS_CSS,
        designTokensJson: GOOD_TOKENS_JSON,
        anchors: [],
        sources: [
          {
            rel: 'shadow-desktop/src/pages/SomePage.tsx',
            text: 'const a = <DropdownMenuSub><DropdownMenuSubTrigger>x</DropdownMenuSubTrigger></DropdownMenuSub>;',
          },
        ],
      });
      return r.some((x) => x.kind === 'menu-submenu-callsite-present');
    },
  },
  {
    rule: 'R11',
    name: '正控 R11：产品里零子菜单调用点 ⇒ 必须判绿（退役后的常态）',
    run: () => {
      const r = ruleMenuSurfaceUnified({
        menusCss: GOOD_MENUS_CSS,
        tokensCss: GOOD_TOKENS_CSS,
        designTokensJson: GOOD_TOKENS_JSON,
        anchors: [],
        sources: [],
      });
      return !r.some((x) => x.kind === 'menu-submenu-callsite-present');
    },
  },
  {
    rule: 'R11',
    name: '正控 R11：子菜单只在原语封装里出现 ⇒ 必须判绿（封装不算产品调用点）',
    run: () => {
      const r = ruleMenuSurfaceUnified({
        menusCss: GOOD_MENUS_CSS,
        tokensCss: GOOD_TOKENS_CSS,
        designTokensJson: GOOD_TOKENS_JSON,
        anchors: [],
        sources: [
          {
            rel: 'shadow-desktop/src/components/ui/dropdown-menu.tsx',
            text: 'export function DropdownMenuSub() { return null; }',
          },
        ],
      });
      return !r.some((x) => x.kind === 'menu-submenu-callsite-present');
    },
  },
  {
    rule: 'R12',
    name: '负控 R12：菜单文件自己又写了一份滚动条规则 ⇒ 必须判红（第二处真相源）',
    run: () => {
      const r = ruleMenuScrollSingleSource({
        menusCss: '::-webkit-scrollbar { width: 8px; }\n[role=menu] { overflow-y: auto; }',
      });
      return r.some((x) => x.kind === 'menu-scrollbar-duplicated');
    },
  },
  {
    rule: 'R12',
    name: '负控 R12：菜单没有内部滚动 ⇒ 必须判红',
    run: () => {
      const r = ruleMenuScrollSingleSource({
        menusCss: '.menu-surface { box-shadow: var(--shadow-overlay) !important; }',
      });
      return r.some((x) => x.kind === 'menu-scroll-missing');
    },
  },
  {
    rule: 'R13',
    name: '负控 R13：浮层表面用别的投影档（shadow-lg）⇒ 必须判红',
    run: () => {
      const r = ruleOverlaySurfaceTier({
        anchors: [{ rel: 'a.tsx', marker: 'TOAST' }],
        sources: [{ rel: 'a.tsx', text: "const x = 'fixed bottom-6 TOAST shadow-lg'" }],
      });
      return r.some((x) => x.kind === 'overlay-surface-wrong-shadow-tier')
        && r.some((x) => x.kind === 'overlay-surface-not-overlay-tier');
    },
  },
  {
    rule: 'R13',
    name: '负控 R13：浮层表面带裸 border 类 ⇒ 必须判红（边缘不归浮层档管）',
    run: () => {
      const r = ruleOverlaySurfaceTier({
        anchors: [{ rel: 'a.tsx', marker: 'TOAST' }],
        sources: [{ rel: 'a.tsx', text: "const x = 'fixed bottom-6 TOAST border border-border shadow-overlay'" }],
      });
      return r.some((x) => x.kind === 'overlay-surface-bare-border');
    },
  },
  {
    rule: 'R13',
    name: '负控 R13：浮层表面没走浮层档 ⇒ 必须判红',
    run: () => {
      const r = ruleOverlaySurfaceTier({
        anchors: [{ rel: 'a.tsx', marker: 'TOAST' }],
        sources: [{ rel: 'a.tsx', text: "const x = 'fixed bottom-6 TOAST shadow-xl'" }],
      });
      return r.some((x) => x.kind === 'overlay-surface-not-overlay-tier');
    },
  },
  {
    rule: 'R13',
    name: '负控 R13：表面那串类名认不出来 ⇒ 必须判红（判不了不许当干净）',
    run: () => {
      const r = ruleOverlaySurfaceTier({
        anchors: [{ rel: 'a.tsx', marker: 'NOT-THERE' }],
        sources: [{ rel: 'a.tsx', text: "const x = 'fixed bottom-6 TOAST shadow-overlay'" }],
      });
      return r.some((x) => x.kind === 'overlay-tier-class-unreadable');
    },
  },
  {
    rule: 'R13',
    name: '正控 R13：表面挂表面类且无裸 border ⇒ 必须不红',
    run: () => {
      const r = ruleOverlaySurfaceTier({
        anchors: [{ rel: 'a.tsx', marker: 'TOAST', expect: ['overlay-surface'] }],
        sources: [{ rel: 'a.tsx', text: "const x = 'fixed bottom-6 TOAST bg-card overlay-surface'" }],
      });
      return r.length === 0;
    },
  },
  {
    rule: 'R14',
    name: '负控 R14：投影那一条规则的取值写死 ⇒ 必须判红',
    run: () => {
      const r = ruleOverlayShadowSingleSource({
        overlaysCss: GOOD_OVERLAYS_CSS.replace('var(--shadow-overlay)', '0 4px 12px rgba(0,0,0,0.2)'),
        cssFiles: [],
        sources: [],
      });
      return r.some((x) => x.kind === 'overlay-shadow-not-token');
    },
  },
  {
    rule: 'R14',
    name: '负控 R14：投影那一条规则整个没了 ⇒ 必须判红（不许放过）',
    run: () => {
      const r = ruleOverlayShadowSingleSource({
        overlaysCss: '.astryx-popover { box-shadow: none !important; }',
        cssFiles: [],
        sources: [],
      });
      return r.some((x) => x.kind === 'overlay-shadow-rule-missing');
    },
  },
  {
    rule: 'R14',
    name: '负控 R14：别的 CSS 文件里又声明一次投影 ⇒ 必须判红（第二处出处）',
    run: () => {
      const r = ruleOverlayShadowSingleSource({
        overlaysCss: GOOD_OVERLAYS_CSS,
        cssFiles: [{ rel: 'shadow-desktop/src/styles/menus.css', text: '.menu-surface { box-shadow: var(--shadow-overlay) !important; }' }],
        sources: [],
      });
      return r.some((x) => x.kind === 'overlay-shadow-second-source');
    },
  },
  {
    rule: 'R14',
    name: '负控 R14：源码里写行内 boxShadow ⇒ 必须判红',
    run: () => {
      const r = ruleOverlayShadowSingleSource({
        overlaysCss: GOOD_OVERLAYS_CSS,
        cssFiles: [],
        sources: [{ rel: 'a.tsx', text: "const s = { boxShadow: '0 4px 12px rgba(0,0,0,0.2)' };" }],
      });
      return r.some((x) => x.kind === 'overlay-shadow-inline');
    },
  },
  {
    rule: 'R14',
    name: '负控 R14：对话框那族没落在那一条规则里 ⇒ 必须判红',
    run: () => {
      const r = ruleOverlayShadowSingleSource({
        overlaysCss: GOOD_OVERLAYS_CSS.replace('.dialog-surface', '.something-else'),
        cssFiles: [],
        sources: [],
      });
      return r.some((x) => x.kind === 'overlay-surface-class-not-in-rule');
    },
  },
  {
    rule: 'R14',
    name: '负控 R14：结构兜底（组件库内部画的那一面）没了 ⇒ 必须判红',
    run: () => {
      const r = ruleOverlayShadowSingleSource({
        overlaysCss: GOOD_OVERLAYS_CSS.replace("[popover] > [role='menu']", '.menu-surface'),
        cssFiles: [],
        sources: [],
      });
      return r.some((x) => x.kind === 'overlay-structural-fallback-missing');
    },
  },
  {
    rule: 'R15',
    name: '负控 R15：Tailwind 刻度里还留着 overlay 档 ⇒ 必须判红',
    run: () => {
      const r = ruleOverlayShadowOneSpelling({
        tailwindConfig: GOOD_TAILWIND,
        sources: [],
        cssFiles: [],
      });
      return r.some((x) => x.kind === 'overlay-shadow-utility-kept');
    },
  },
  {
    rule: 'R15',
    name: '负控 R15：产品源码里又用了 shadow-overlay 工具类 ⇒ 必须判红',
    run: () => {
      const r = ruleOverlayShadowOneSpelling({
        tailwindConfig: GOOD_TAILWIND_NO_OVERLAY,
        sources: [{ rel: 'a.tsx', text: "const x = 'fixed bottom-6 TOAST shadow-overlay';" }],
        cssFiles: [],
      });
      return r.some((x) => x.kind === 'overlay-shadow-forbidden-class');
    },
  },
  {
    rule: 'R16',
    name: '负控 R16：包裹层那条规则没了 ⇒ 必须判红（静默复发不许放过）',
    run: () => {
      const r = ruleOverlayWrapperSingleBox({
        overlaysCss: '.overlay-surface { box-shadow: var(--shadow-overlay) !important; }',
      });
      return r.some((x) => x.kind === 'overlay-wrapper-rule-missing');
    },
  },
  {
    rule: 'R16',
    name: '负控 R16：包裹层还画着底色 ⇒ 必须判红（面板边与投影边不是同一个盒子）',
    run: () => {
      const r = ruleOverlayWrapperSingleBox({
        overlaysCss: GOOD_OVERLAYS_CSS.replace('background: transparent', 'background: hsl(var(--popover))'),
      });
      return r.some((x) => x.kind === 'overlay-wrapper-paints-surface');
    },
  },
  {
    rule: 'R16',
    name: '负控 R16：包裹层还画着投影 ⇒ 必须判红（双影）',
    run: () => {
      const r = ruleOverlayWrapperSingleBox({
        overlaysCss: GOOD_OVERLAYS_CSS.replace('box-shadow: none', 'box-shadow: var(--shadow-overlay)'),
      });
      return r.some((x) => x.kind === 'overlay-wrapper-paints-surface');
    },
  },
  {
    rule: 'R17',
    name: '负控 R17：导航根盒又去 inherit 玻璃面 ⇒ 必须判红（灰影面板复发）',
    run: () => {
      const r = ruleSidebarSingleSurface({
        layoutText: GOOD_SIDEBAR_LAYOUT.replace("backgroundColor: 'transparent',", ''),
      });
      return r.some((x) => x.kind === 'sidebar-nav-geometry-unpinned');
    },
  },
  {
    rule: 'R17',
    name: '负控 R17：导航根盒宽度不钉死 ⇒ 必须判红（越界复发）',
    run: () => {
      const r = ruleSidebarSingleSurface({
        layoutText: GOOD_SIDEBAR_LAYOUT.replace("...(narrow ? {} : { width: '100%' }),", ''),
      });
      return r.some((x) => x.kind === 'sidebar-nav-geometry-unpinned');
    },
  },
  {
    rule: 'R17',
    name: '负控 R17：侧栏里出现第二层玻璃面 ⇒ 必须判红（双层 alpha 复发）',
    run: () => {
      const r = ruleSidebarSingleSurface({
        layoutText: GOOD_SIDEBAR_LAYOUT.replace('border-border glass p-4', 'border-border glass p-4"><div className="glass"'),
      });
      return r.some((x) => x.kind === 'sidebar-glass-not-single');
    },
  },
  {
    rule: 'R17',
    name: '正控 R17：干净的侧栏（玻璃面一层 ＋ 根盒被钉住）⇒ 必须不红',
    run: () => {
      return ruleSidebarSingleSurface({ layoutText: GOOD_SIDEBAR_LAYOUT }).length === 0;
    },
  },
  {
    rule: 'R14/R15/R16',
    name: '正控：干净的那一份（单一出处 ＋ 单一拼法 ＋ 一个盒子）⇒ 必须不红',
    run: () => {
      const a = ruleOverlayShadowSingleSource({
        overlaysCss: GOOD_OVERLAYS_CSS,
        cssFiles: [{ rel: 'shadow-desktop/src/styles/menus.css', text: '.menu-surface { color: red; }' }],
        sources: [],
      });
      const b = ruleOverlayShadowOneSpelling({
        tailwindConfig: GOOD_TAILWIND_NO_OVERLAY,
        sources: [{ rel: 'a.tsx', text: "const x = 'fixed bottom-6 TOAST overlay-surface';" }],
        cssFiles: [],
      });
      const c = ruleOverlayWrapperSingleBox({ overlaysCss: GOOD_OVERLAYS_CSS });
      return a.length === 0 && b.length === 0 && c.length === 0;
    },
  },
];

/** 跑一遍所有变异用例 —— 返回没被抓住的（**空数组 = 判据都活着**） */
export function runPositiveControls() {
  const failed = [];
  for (const c of POSITIVE_CONTROLS) {
    let ok = false;
    try {
      ok = !!c.run();
    } catch (e) {
      ok = false;
    }
    if (!ok) failed.push(c.rule + ' · ' + c.name);
  }
  return { failed, total: POSITIVE_CONTROLS.length };
}

/** ============================ 主跑 ============================ */
export function runGate({ root = REPO_ROOT } = {}) {
  const rels = listFiles(root, DESKTOP_SRC, ['.ts', '.tsx', '.css']);
  const sources = rels
    .filter((r) => r.endsWith('.ts') || r.endsWith('.tsx'))
    .map((rel) => ({ rel, text: readRel(root, rel) }));
  const cssFiles = rels
    .filter((r) => r.endsWith('.css'))
    .map((rel) => ({ rel, text: readRel(root, rel) }));

  const tailwindConfig = readRel(root, TAILWIND_CONFIG);
  // ⚠️ **权威刻度来源＝实装的 tailwindcss/theme.css** ⇒ ⇒ 读得到就以它为准（并与注册表交叉核对）。
  const builtinScale = readTailwindBuiltinShadowScale(root);
  const scrollbarCss = readRel(root, SCROLLBAR_CSS);
  const cannotJudge = [];
  let tokensJson = null;
  const tjText = readRel(root, 'design-tokens.json');
  if (tjText == null) {
    cannotJudge.push({ rel: 'design-tokens.json', why: '读不到令牌源 ⇒ 滚动条取值无源 ⇒ 判不了' });
  } else {
    try {
      tokensJson = JSON.parse(tjText);
    } catch (e) {
      cannotJudge.push({ rel: 'design-tokens.json', why: 'JSON 解析失败 ⇒ 判不了：' + (e && e.message ? e.message : String(e)) });
    }
  }

  const violations = [];
  // ⚠️ **浮层投影那份样式表**（R8／R14／R16 都要读它）—— 提到 families 前面，
  //   因为下面那些跑法（thunk）会引用它 ⇒ ⇒ 早读就不会撞 TDZ。
  const overlaysCss = readRel(root, OVERLAYS_CSS);
  // ⚠️ **判据族清单** —— 族数由这个数组**派生**（不许手写一个会漂的数）。
  //   每项 ＝ [族号, 跑法] ⇒ ⇒ 跑之前先跟注册表的 RULE_FAMILY_IDS 对账。
  const families = [
    ['R1', () => ruleShadowTokens({ tailwindConfig, sources: sources.concat(cssFiles), builtinScale })],
    ['R2', () => ruleScrollbarDual({ scrollbarCss, tokensJson })],
    ['R3', () => ruleOverlayPrimitive({
      sources,
      allowedRels: ALLOWED_CUSTOM_OVERLAYS.map((x) => x.rel),
      orphanRels: ORPHAN_OVERLAYS.map((x) => x.rel),
    })],
    ['R4', () => ruleOrphanOverlays({ sources, orphans: ORPHAN_OVERLAYS })],
    ['R5', () => ruleSingleScrollbarSource({ cssFiles })],
  // ⚠️ **2026-12-16**：R6（菜单底座＝astryx）＋ R7（astryx 阴影别名）
  //   —— 菜单迁到 astryx 之后，浮层的阴影必须**仍然**由我们的令牌算出来。
    // ⚠️ **2026-12-16**：R6（菜单底座＝astryx）＋ R7（astryx 阴影别名）
    //   —— 菜单迁到 astryx 之后，浮层的阴影必须**仍然**由我们的令牌算出来。
    ['R6', () => ruleASTRYXOverlayBase({
      sources,
      base: ASTRYX_MENU_BASE,
      forbidden: FORBIDDEN_OVERLAY_IMPORTS,
    })],
    ['R7', () => ruleASTRYXShadowAlias({
      themeText: readRel(root, ASTRYX_THEME_FILE),
      aliases: ASTRYX_SHADOW_ALIASES,
    })],

  // ⚠️ **2026-12-16**：R8（浮层表面阴影走「浮层档」）／R9（滚动条两套写法不许同时生效）
  //   ／R10（浮层内容层不许带裸 border 类）—— 这三格都是**真机原生窗口**实测出来的。
    // ⚠️ **2026-12-16**：R8（浮层表面阴影走「浮层档」）／R9（滚动条两套写法不许同时生效）
    //   ／R10（浮层内容层不许带裸 border 类）—— 这三格都是**真机原生窗口**实测出来的。
    ['R8', () => ruleOverlaySurfaceShadow({
      indexCss: readRel(root, INDEX_CSS),
      tokensCss: readRel(root, TOKENS_CSS),
      selectTsx: readRel(root, 'shadow-desktop/src/components/ui/select.tsx'),
      overlaysCss: readRel(root, OVERLAYS_CSS),
    })],
    ['R9', () => ruleScrollbarEngineIsolation({ scrollbarCss })],
    ['R10', () => ruleOverlayContentBorder({ anchors: OVERLAY_CONTENT_ANCHORS, sources })],
    // R11/R12 **真正接线**（2026-12-18 那一刀）。
    //   此前这两族的判据函数写好了，但 runGate **没有调用它们**
    //   => => 闸只拿它们自己的合成夹具自测（变异用例会跑）
    //   => => **真实仓从来没有被这两族扫过**
    //   => => 闸自称「12 族全过」，实际只有 10 族在扫真仓 => => 失败长得像成功。
    //   => => 现在两族都吃**真仓**的输入：menus.css / tokens.css / design-tokens.json
    //      / 三个原语锚点 / 产品面（子菜单活体调用点）。
    ['R11', () => ruleMenuSurfaceUnified({
      menusCss: readRel(root, MENU_CSS),
      tokensCss: readRel(root, TOKENS_CSS),
      designTokensJson: tjText,
      anchors: MENU_SURFACE_ANCHORS,
      sources,
    })],
    ['R12', () => ruleMenuScrollSingleSource({ menusCss: readRel(root, MENU_CSS) })],
    // ⚠️ **2026-12-20**：R13（浮层表面必须走浮层档 ＋ 不许裸 border）——
    //   菜单面那一族早已统一（实测四/五个面逐字同源），这一族盯的是**旁支浮层**：
    //   横幅／维护态模态／toast —— 它们从来没进过浮层档 ⇒ ⇒ 两把尺。
    ['R13', () => ruleOverlaySurfaceTier({ anchors: OVERLAY_TIER_ANCHORS, sources })],
    // ⚠️⚠️ **2026-12-24 浮层阴影单一来源那一刀**：R14／R15／R16 三族 ——
    //   R14 投影**全仓只有一个出处**（styles/overlays.css ① 那条规则）
    //   R15 浮层档**只有一个拼法**（Tailwind 刻度里不许再有 overlay 档）
    //   R16 一个浮层**只画一个盒子**（包裹层不许画表面 ⇒ 面板边与投影边同源）
    //   ⇒ ⇒ 这三族才是「为什么修了很久还没修完」的**根因那一层**：
    //      前面的 R8/R11/R13 都是**点名**判据（盯某几处），
    //      这三族盯的是**形状**（不许再有第二个出处／第二种拼法／第二个盒子）。
    ['R14', () => ruleOverlayShadowSingleSource({ overlaysCss, cssFiles, sources })],
    ['R15', () => ruleOverlayShadowOneSpelling({ tailwindConfig, sources, cssFiles })],
    ['R16', () => ruleOverlayWrapperSingleBox({ overlaysCss })],
    //   R17 侧栏**表面只许一层** ＋ **根盒不许越界**（2026-12-27 侧栏灰影那一刀）
    //   ⇒ ⇒ 这一族盯的是「侧栏那块灰影」的**几何事实**：
    //      它不是投影 ⇒ ⇒ R14/R15/R16（投影单一出处）**结构上就管不到它**
    //      ⇒ ⇒ 必须另立一族盯「玻璃面只一层 ＋ 根盒随侧栏走」。
    ['R17', () => ruleSidebarSingleSurface({ layoutText: readRel(root, SIDEBAR_LAYOUT) })],
  ];
  // ⚠️ **对账** —— 族数不许漂：族号必须与注册表的 RULE_FAMILY_IDS 逐字同序同数。
  //   对不上 ⇒ ⇒ 抛错 ⇒ ⇒ 退出码 2（判不了）
  //   ⇒ ⇒ 「打印着 16 族、实际跑 15 族」这件事不许发生。
  const familyIds = families.map((f) => f[0]);
  if (familyIds.join(',') !== RULE_FAMILY_IDS.join(',')) {
    throw new Error('判据族清单与 RULE_FAMILY_IDS 对不上：跑的是 [' + familyIds.join(',') +
      ']，登记的是 [' + RULE_FAMILY_IDS.join(',') + '] ⇒ ⇒ 数目漂了 ⇒ ⇒ 判不了');
  }
  for (const [, run] of families) violations.push(...run());

  // ⚠️ **变异用例并入普通跑** ⇒ ⇒ 判据被掏空时，普通路径就红。
  const controls = runPositiveControls();
  for (const f of controls.failed) {
    violations.push(V('rule-disabled', 'scripts/lib/desktop-overlay-surface.mjs', 0, f, '⇒ ⇒ **判据失能**：这条变异样本没被判红 ⇒ ⇒ 判据已被掏空（恒真）⇒ ⇒ 闸不能再放行。'));
  }

  return {
    root,
    files: rels.length,
    sources: sources.length,
    violations,
    cannotJudge,
    controls,
    ruleCount: RULE_COUNT,
    builtinScale,
    builtinScaleSource: builtinScale ? 'shadow-desktop/node_modules/tailwindcss/theme.css（实装的包）' : '注册表（实装的包读不到 ⇒ 未做交叉核对）',
  };
}

