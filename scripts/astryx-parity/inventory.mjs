#!/usr/bin/env node
/**
 * 跨端 astryx 令牌清单 —— 一次性盘点（证据产物）
 *
 *   node scripts/astryx-parity/inventory.mjs
 *
 * 两端底座不同（桌面 @astryxdesign/theme-neutral 0.7.17 ／ 移动端社区移植
 * astryx_ui 0.0.8-dev，对齐上游 0.3.0 血统）⇒ ⇒ 「这个槽位在不在」
 * 是**结构事实**，不是配置问题 ⇒ ⇒ 必须逐槽盘出来，缺的那一格才谈得上
 * 显式记 no-equivalent。
 *
 * 产物：astryx-parity/token-inventory.json
 *   desktop.*  —— 上游 theme.css 的逐槽取值
 *   mobile.*   —— 移动端移植 neutral 主题的逐槽取值
 *   onlyDesktop / onlyMobile —— 只在一端存在的槽（no-equivalent 的事实依据）
 *
 * ⚠️ 桌面端那一半读的是 node_modules ⇒ ⇒ 本脚本**不进 CI**（CI 上可能没装
 *   依赖）；它是一次性盘点器，产物落盘后由 check-astryx-token-parity.mjs 钉。
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'astryx-parity', 'token-inventory.json');

const DESKTOP_CSS = join(
  ROOT,
  'shadow-desktop/node_modules/@astryxdesign/theme-neutral/dist/theme.css',
);
const PORT_DIR = join(ROOT, 'shadow-mobile/third_party/astryx_ui/lib/src/theme');

/** 桌面端上游：解析 theme.css 的 `--name: value;` 声明 */
function parseCssTokens(css) {
  const out = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/g;
  let m;
  while ((m = re.exec(css)) !== null) {
    out[m[1]] = m[2].replace(/\s+/g, ' ').trim();
  }
  return out;
}

/**
 * 移动端移植：解析 Dart 主题文件里的 `'--name': AstryxTokenValue(...)`。
 * 取值可能跨行（shadow 系列），所以用括号配平截取。
 */
function parseDartTokens(src) {
  const out = {};
  // 两种写法都要吃：
  //   ① '--x': 'literal'            （token_defaults.dart —— 上游 0.3.0 原样转写）
  //   ② '--x': AstryxTokenValue(...) （themes/neutral.dart —— 移植端主题覆盖）
  const re = /'(--[a-z0-9-]+)'\s*:\s*/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    let i = m.index + m[0].length;
    while (i < src.length && /\s/.test(src[i])) i += 1;
    if (src[i] === "'") {
      const end = src.indexOf("'", i + 1);
      if (end === -1) continue;
      out[m[1]] = src.slice(i + 1, end).replace(/\s+/g, ' ').trim();
      re.lastIndex = end;
      continue;
    }
    if (src.startsWith('AstryxTokenValue', i)) {
      let j = src.indexOf('(', i);
      if (j === -1) continue;
      let depth = 0;
      const start = j + 1;
      while (j < src.length) {
        if (src[j] === '(') depth += 1;
        else if (src[j] === ')') {
          depth -= 1;
          if (depth === 0) break;
        }
        j += 1;
      }
      out[m[1]] = src.slice(start, j).replace(/\s+/g, ' ').trim();
      re.lastIndex = j;
      continue;
    }
    // 其它形态（如 Map 常量引用）跳过
  }
  return out;
}

function readIfExists(p) {
  return existsSync(p) ? readFileSync(p, 'utf8') : '';
}

const desktopPkg = JSON.parse(
  readFileSync(join(ROOT, 'shadow-desktop/node_modules/@astryxdesign/theme-neutral/package.json'), 'utf8'),
);
const portPub = readFileSync(join(ROOT, 'shadow-mobile/third_party/astryx_ui/pubspec.yaml'), 'utf8');
const portVersion = (portPub.match(/^version:\s*(.+)$/m) || [, ''])[1].trim();
const notice = readIfExists(join(ROOT, 'shadow-mobile/third_party/astryx_ui/NOTICE'));
const lineage = (notice.match(/Version tracked:\s*([0-9.]+)/) || [, null])[1];

const desktopTokens = parseCssTokens(readIfExists(DESKTOP_CSS));

const mobileTokens = {};
for (const f of ['themes/neutral.dart', 'tokens/token_defaults.dart']) {
  Object.assign(mobileTokens, parseDartTokens(readIfExists(join(PORT_DIR, f))));
}

// ⚠️ **上游 0.3.0 基线层**（token_defaults.dart：184 个上游 0.3.0 逐槽原样转写）
//    —— 这就是「冻结后的 0.3.0 角色表」的底本，与移植端主题覆盖分开记。
const baselineTokens = parseDartTokens(
  readIfExists(join(PORT_DIR, 'tokens/token_defaults.dart')),
);

const desktopNames = Object.keys(desktopTokens).sort();
const mobileNames = Object.keys(mobileTokens).sort();
const desktopSet = new Set(desktopNames);
const mobileSet = new Set(mobileNames);

const inventory = {
  _note:
    '跨端 astryx 令牌清单 —— 由 scripts/astryx-parity/inventory.mjs 生成（一次性盘点器，不进 CI）。' +
    'desktop.* 读 node_modules（上游 theme.css）；mobile.* 读仓内 vendored 移植的 Dart 主题。',
  generatedBy: 'scripts/astryx-parity/inventory.mjs',
  desktop: {
    packages: {
      '@astryxdesign/core': '0.7.17',
      '@astryxdesign/theme-neutral': desktopPkg.version,
    },
    source: 'node_modules/@astryxdesign/theme-neutral/dist/theme.css',
    tokenCount: desktopNames.length,
    tokens: desktopTokens,
  },
  mobile: {
    package: 'astryx_ui',
    version: portVersion,
    lineage,
    source: 'shadow-mobile/third_party/astryx_ui/lib/src/theme/themes/neutral.dart',
    tokenCount: mobileNames.length,
    tokens: mobileTokens,
  },
  baseline03: {
    _note:
      '上游 0.3.0 血统的逐槽默认值（移动端 vendored 移植的 token_defaults.dart，' +
      '上游 astryx-0.3.0/packages/core/src/theme/tokens.stylex.ts 原样转写）—— ' +
      '「冻结后的 0.3.0 角色表」的底本。',
    tokenCount: Object.keys(baselineTokens).length,
    tokens: baselineTokens,
  },
  onlyDesktop: desktopNames.filter((n) => !mobileSet.has(n)),
  onlyMobile: mobileNames.filter((n) => !desktopSet.has(n)),
  shared: desktopNames.filter((n) => mobileSet.has(n)),
};

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(inventory, null, 2) + '\n', 'utf8');

const colorOnly = (names) => names.filter((n) => n.startsWith('--color-'));
console.log('desktop tokens:', desktopNames.length, '(color:', colorOnly(desktopNames).length + ')');
console.log('mobile  tokens:', mobileNames.length, '(color:', colorOnly(mobileNames).length + ')');
console.log('onlyDesktop (color):', colorOnly(inventory.onlyDesktop).join(', ') || '(none)');
console.log('onlyMobile  (color):', colorOnly(inventory.onlyMobile).join(', ') || '(none)');
console.log('written:', OUT);
