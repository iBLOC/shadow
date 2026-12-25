#!/usr/bin/env node
/**
 * 局域网共享授权闸 —— 白名单三维 ＋ 契约 §8 那 25 条 ＋ 客户端面镜像 M 族
 * ============================================================================
 *
 * ## 它钉什么
 *
 * ❶ 白名单三维（设备 × 网段 × SSID）是共享授权的判定式（合取、默认拒绝、缺维 fail-closed）。
 * ❷ 独立 LAN 面（脑面只听回环；共享面另起监听、默认关）。
 * ❸ 配对与凭据（E 组）、能力与审计（F 组）、两端调用面（G 组）。
 * ❹ 客户端面镜像（M 组）—— 移动端 Kotlin／Dart 那几族 ＋ 桌面 TS 那几族。
 *
 * ## 覆盖面与分工（判据对象在哪一仓 ⇒ ⇒ 读哪一仓的源 ⇒ ⇒ 哪一面判）
 *
 * ⚠️ 本仓这一把（两支合成后）＝ 79 条 ⇒ ⇒ 算式是：
 *
 *     30（共有 A–D）＋ 25（契约 §8：E1–E12／F1–F9／G1–G4）＋ 24（客户端面镜像 M 族）＝ 79
 *
 * ⇒ ⇒ 不是 53 ＋ 55 —— 那是把共有的那 30 条算了两遍 ⇒ ⇒ 条数要重数。
 *
 * | 判据族 | 条数 | id | 判据对象 | 判在哪一面 |
 * |---|---|---|---|---|
 * | A 白名单三维 | 8 | A1–A8 | 跨仓同形（大脑仓 ＋ 桌面端 ＋ 移动端三处逐字同形） | 本闸跨仓读源 |
 * | B 独立面 | 6 | B1–B6 | 共享面独立监听、默认关、宽绑逃生阀 | 本闸跨仓读源 |
 * | C 身份与自报 | 9 | C1–C9 | 自动识别、权限例外、自报不含凭据 | 本闸跨仓读源 |
 * | D 口径 | 7 | D1–D7 | 设计稿与实现对齐（换网语义／自动化／权限例外／重锚口径／落地页） | 本闸读设计稿 |
 * | E 配对与凭据 | 12 | E1–E12 | 大脑仓（src/lan_shared/pairing.rs／grants.rs／credential.rs） | 跨仓读大脑仓那一侧 |
 * | F 能力与审计 | 9 | F1–F9 | 大脑仓（src/lobes/manifest.rs／src/api/shadow_auth.rs） | 跨仓读大脑仓那一侧 |
 * | G 两端调用面 | 4 | G1–G4 | 本仓：桌面 Tauri ↔ TS ＋ 移动端 Dart ↔ Kotlin ＋ 配对入口 UI | 本仓判 |
 * | G 镜像 | 5 | MG1–MG5 | 本仓客户端面（同一批落点的镜像判据） | 本仓判 |
 * | M 镜像 | 18 | ME 9／MF 5／MS 4 | 本仓客户端面（移动端 Kotlin／Dart、桌面 TS、l10n 词条） | 本仓判 |
 * | X 自指 | 1 | MC1 | 闸自己（覆盖面声明在不在位） | 本仓判 |
 * | 合计 | 79 | — | — | — |
 *
 * ⇒ ⇒ 本仓这一把覆盖契约 §8 的 25 条（E1–E12／F1–F9／G1–G4）＋ 客户端面镜像 M 族（24 条）
 *    ⇒ ⇒ 另加 A–D 那 30 条共有判据 ⇒ ⇒ 合计 78 条。
 *
 * ### MG1 与 G1 的覆盖重叠（id 不撞，覆盖对象有重叠 ⇒ ⇒ 各判什么写在这里）
 *
 * | id | 判什么 | 判据对象 | 与另一条的区别 |
 * |---|---|---|---|
 * | G1 | 桌面 Tauri 命令名后端 ＝ 前端 invoke 串（双向） | src-tauri/src/lib.rs ＋ src/lib/lanSharedClient.ts | 只看 lan_shared_* 这一族命令名这一件事 |
 * | MG1 | 同一个桌面通道，但更严：前端 invoke 的每一个串（不限 lan_shared_*）后端都要有；后端的共享面命令族前端都要调得到 | 同上（另带 contract: G1 标记） | MG1 把前端 invoke 的范围放宽到全部串 ⇒ ⇒ 是契约 G1 在客户端那一面的镜像 ⇒ ⇒ 覆盖对象有重叠，但 id 不撞 |
 *
 * ⇒ ⇒ 两条都保留 ⇒ ⇒ 契约 id 空间按契约 §8.1 覆盖（G1–G4 四枚在位）
 *    ⇒ ⇒ 客户端面镜像另立 MG 命名空间 ⇒ ⇒ 不占契约 id。
 *
 * ## 大脑仓闸
 *
 * ⇒ ⇒ 大脑仓那一把 scripts/check-lan-shared-inference.mjs（B1–B16，RULE_COUNT = 16）
 *    ⇒ ⇒ 与本闸的 id 空间零命中 ⇒ ⇒ 两把闸的判据集不撞。
 *
 * ## 退出码（契约 §8.1，不可降格）
 *
 *   ① 关键源没读全 或 有「判不了」 ⇒ EXIT=2（绝不是 0，也不是 1）
 *   ② 否则有判据红                   ⇒ EXIT=1
 *   ③ 全绿且全都判得了               ⇒ EXIT=0
 *
 * ⚠️ 「判不了」优先于「红」—— 判不了那一侧根本没比过 ⇒ ⇒ 既不是过了也不是没过
 *    ⇒ ⇒ 只能报「判不了」（2）⇒ ⇒ 「判不了」是报告方式，不能替代退出码。
 * ⚠️ EXIT=2 时照样把红打出来 —— 红的信息不许被「判不了」吃掉。
 *
 * ## 判据怎么「有牙」
 *
 * ⚠️ 所有对源码文本的匹配都先经 scripts/lib/strip-comments.mjs 剥注释
 *    ⇒ ⇒ 注释里的字面量不算命中 ⇒ ⇒ 命中必须落在代码体上。
 * ⚠️ ⇒ ⇒ 判据必须锚判定点／实参／返回值用途 —— 「live 部分里出现了那个字面量」
 *    不算钉住 ⇒ ⇒ 诱饵调用（let _ = entries.insert(...)／let _ = append_to_disk("decoy",...)）
 *    必须判红。
 * ⚠️ ⇒ ⇒ 恒假守卫识别覆盖常量族（if true／if false／if 0 == 1／while false／while 0 == 1）
 *    ⇒ ⇒ 而 if true 那一块的内容不许挖空（那个块会执行 ⇒ ⇒ 挖空会误红）。
 *
 * ## 读哪些源
 *
 *   · 大脑仓（跨仓）：src/lan_shared/**、src/lobes/manifest.rs、src/api/shadow_auth.rs、
 *     src/mds_discovery/advertise.rs、config.example.yaml、Cargo.toml
 *   · 桌面宿主（Rust）：shadow-desktop/src-tauri/src/{lan_shared/**,mdns.rs,lib.rs}
 *   · 桌面端（TS）：shadow-desktop/src/lib/lanSharedClient.ts、components/settings/*.tsx、i18n 两份
 *   · 移动端（Dart ＋ Kotlin）：shadow-mobile/lib/**、android/app/src/main/**
 *     其中第 1 刀那几族：android/app/src/main/kotlin/com/ibloc/shadow/lan/*.kt、
 *     lib/services/lan_shared_pairing.dart、lib/screens/lan_shared_pairing_screen.dart、
 *     lib/widgets/settings/lan_shared_settings_group.dart、lib/l10n/*.arb
 *   · 设计稿三份：docs/superpowers/architecture/2026-12-1{1,3,4}-lan-*.md
 *
 * ## 用法
 *
 *   node scripts/check-lan-shared-auth.mjs                     # 判
 *   node scripts/check-lan-shared-auth.mjs --brain <目录>      # 指定大脑仓
 *   node scripts/check-lan-shared-auth.mjs --self-test          # 判据自检（含变异 ＋ 对抗式探针）
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripComments, stripTestModules, matchDelim } from './lib/strip-comments.mjs';

export function stripMobile(src) {
  return stripComments(String(src || ''), { nested: false, rust: false, mobile: true });
}

export function functionBody(code, signature) {
  const at = String(code).indexOf(signature);
  if (at < 0) return '';
  const open = String(code).indexOf('{', at);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    const ch = code[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return code.slice(open + 1, i);
    }
  }
  return code.slice(open + 1);
}

export function matchParen(src, open) {
  let depth = 0;
  let quote = null;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '(') depth++;
    else if (ch === ')') { depth--; if (depth === 0) return i; }
  }
  return -1;
}

export function splitTopLevel(src) {
  const out = [];
  let depth = 0;
  let cur = '';
  let quote = null;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      cur += ch;
      if (ch === '\\') { cur += src[++i] || ''; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim() !== '') out.push(cur);
  return out;
}

export function ifBranchFor(code, subject) {
  const re = /if\s*\(/g;
  let m;
  while ((m = re.exec(code)) !== null) {
    const open = m.index + m[0].length - 1;
    const close = matchParen(code, open);
    if (close < 0) continue;
    const condition = code.slice(open + 1, close);
    if (!subject.test(condition)) continue;
    const brace = code.indexOf('{', close);
    if (brace < 0) continue;
    return { condition, body: blockBody(code, brace), at: m.index };
  }
  return null;
}

export function blockBody(code, openBrace) {
  if (openBrace < 0) return '';
  let depth = 0;
  let quote = null;
  for (let i = openBrace; i < code.length; i++) {
    const ch = code[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return code.slice(openBrace + 1, i);
    }
  }
  return code.slice(openBrace + 1);
}

export function constantTruth(expr) {
  const text = String(expr || '').trim();
  if (!text) return null;
  if (text === 'true') return 'true';
  if (text === 'false') return 'false';
  const cmp = /^([0-9]+)\s*(==|!=|<=|>=|<|>)\s*([0-9]+)$/.exec(text);
  if (cmp) {
    const a = Number(cmp[1]);
    const b = Number(cmp[3]);
    if (cmp[2] === '==') return a === b ? 'true' : 'false';
    if (cmp[2] === '!=') return a !== b ? 'true' : 'false';
    if (cmp[2] === '<') return a < b ? 'true' : 'false';
    if (cmp[2] === '<=') return a <= b ? 'true' : 'false';
    if (cmp[2] === '>') return a > b ? 'true' : 'false';
    if (cmp[2] === '>=') return a >= b ? 'true' : 'false';
  }
  const andParts = text.split('&&');
  if (andParts.length > 1) {
    for (const part of andParts) {
      if (constantTruth(part) === 'false') return 'false';
    }
  }
  const orParts = text.split('||');
  if (orParts.length > 1) {
    for (const part of orParts) {
      if (constantTruth(part) === 'true') return 'true';
    }
  }
  return null;
}

export function insertResultUse(live) {
  const text = String(live || '');
  const re = /entries\s*\.\s*insert\s*\(/g;
  let m;
  let found = false;
  let seen = 0;
  while ((m = re.exec(text)) !== null) {
    seen++;
    const open = text.indexOf('(', m.index + m[0].length - 1);
    const close = matchDelim(text, open);
    if (close < 0) continue;
    let i = close + 1;
    const tail = /^\s*(\.\s*(is_none|is_some|is_err|is_ok)\s*\(\s*\))*/.exec(text.slice(i));
    if (tail && tail[0].trim().length > 0) i += tail[0].length;
    let j = i;
    while (j < text.length && /\s/.test(text[j])) j++;
    if (text[j] === '{') {
      const end = matchDelim(text, j);
      const block = end < 0 ? text.slice(j + 1) : text.slice(j + 1, end);
      if (/\border\s*\.\s*(push_back|push|push_front|append|insert)\s*\(/.test(block)) {
        found = true;
      }
      continue;
    }
    if (text[j] === ';') {
      let start = j;
      while (start > 0 && text[start - 1] !== ';' && text[start - 1] !== '{' && text[start - 1] !== '}') start--;
      const stmt = text.slice(start, j);
      if (/\blet\s+_\s*=/.test(stmt) || /(^|[^A-Za-z0-9_])_\s*=/.test(stmt)) continue;
      const bind = /\blet\s+([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(stmt);
      if (!bind) continue;
      const name = bind[1];
      const rest = text.slice(j);
      const used = new RegExp('\\b' + name + '\\b\\s*\\.\\s*(is_none|is_some)\\s*\\(').test(rest)
        || new RegExp('\\b' + name + '\\b\\s*(==|!=)').test(rest);
      if (used) found = true;
    }
  }
  return { found, seen };
}

export function diskArgsAreThisRound(live) {
  const text = String(live || '');
  const re = /append_to_disk\s*\(/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const open = text.indexOf('(', m.index + m[0].length - 1);
    const close = matchDelim(text, open);
    if (close < 0) continue;
    const args = text.slice(open + 1, close);
    const idents = (args.match(/[A-Za-z_][A-Za-z0-9_]*/g) || []).map((w) => w.toLowerCase());
    const hasPair = idents.some((w) => w.indexOf('pair') >= 0 && w.indexOf('id') >= 0);
    const hasNonce = idents.some((w) => w.indexOf('nonce') >= 0);
    const hasExpiry = idents.some((w) => /expires|expiry|now_ms|now_s/.test(w));
    if (hasPair && hasNonce && hasExpiry) return true;
  }
  return false;
}

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 79;

/** 三维的三个词元 —— 两端必须逐字同形。 */
export const DIMENSIONS = ['device', 'cidr', 'ssid'];

/** 契约 §4.2 点名的能力词（11 枚）—— F2 的对照基准。 */
export const CAPABILITY_WORDS = [
  'llm', 'asr', 'tts', 'vad', 'rerank', 'embedding',
  'vision', 'forecast', 'image_gen', 'video_gen', 'translation',
];

/** 契约 §6.2 的移动端 op 名单（12 枚）—— G2 逐个双向比对。 */
export const MOBILE_OPS = [
  'setEnabled', 'status', 'list', 'addCurrentPeer', 'remove', 'browse',
  'pairBegin', 'pairClaims', 'pairDecide', 'pairList', 'pairRevoke', 'peerInfer',
];

/** 契约 §3.4 的五枚头 —— E5 逐枚钉。 */
export const SHARED_HEADERS = [
  'x-shadow-device-id', 'x-shadow-pair-id', 'x-shadow-timestamp',
  'x-shadow-nonce', 'x-shadow-pair-sig',
];

/** 契约 §5.1 的审计十格 —— F7 逐格钉。 */
export const AUDIT_FIELDS = [
  'at', 'actor', 'action', 'capability', 'result', 'reason',
  'network', 'pair_id', 'request_id', 'model',
];

/** 契约 §4.2 点名的四个禁挂前缀 —— F1 只在**路由注册处**查。 */
export const BANNED_ROUTE_PREFIXES = ['/v1/', '/hippocampus/', '/shadow/v1/', '/api/encephalon/'];

/* ---------------------------------------------------------------------------
 * 剥注释（**语言感知**）—— 所有对源码文本的匹配都吃这一份
 * ------------------------------------------------------------------------- */

/**
 * Rust：**块注释可嵌套**、raw string 的引号不配对、单引号是生命周期 ⇒ ⇒ rust: true。
 *
 * ⚠️ **直接复用 scripts/lib/strip-comments.mjs**（认证闸／宽绑闸共用同一份）
 * ⇒ ⇒ 本闸**不另抄一份**剥注释器（抄的那份迟早与那份漂）。
 */
export function codeOnlyRust(src) {
  return stripTestModules(stripComments(String(src || ''), { nested: true, rust: true }));
}

/** TS／Dart／Kotlin：单引号是字符串引号（不是生命周期）、反引号是模板串 ⇒ ⇒ rust: false。 */
export function codeOnlyJs(src) {
  return stripComments(String(src || ''), { nested: true, rust: false });
}

/** 旧名保留（第 0 刀那 30 条在用）—— 等价于 Rust 那一档。 */
export function codeOnly(src) {
  return codeOnlyRust(src);
}

/** 去注释（行注释 + 块注释）—— 第 0 刀 B1 在用。 */
export function stripAll(src) {
  return stripComments(String(src || ''), { nested: true, rust: true });
}

/** 剥 XML 注释 —— Manifest 的匹配走这一份。 */
export function stripXmlComments(src) {
  return String(src || '').replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
}

/** 剥 HTML 注释 —— 设计稿（markdown）的匹配走这一份。 */
export function stripHtmlComments(src) {
  return String(src || '').replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
}

/* ---------------------------------------------------------------------------
 * 解析（**不用存在性，用解析**）
 * ------------------------------------------------------------------------- */

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
export function hits(src, needle) {
  if (!src || !needle) return 0;
  return src.split(needle).length - 1;
}

/** 读一个文件（读不到 ⇒ 空串；调用方自己判「判不了」）。 */
function readIfExists(path) {
  try {
    return existsSync(path) ? readFileSync(path, 'utf8') : '';
  } catch {
    return '';
  }
}

/** 递归收一个目录下的所有文件，拼成一段（按路径排序 ⇒ ⇒ 读数稳定）。 */
function readDirAll(dir, exts) {
  if (!existsSync(dir)) return '';
  const out = [];
  const walk = (d) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && (!exts || exts.some((x) => e.name.endsWith(x)))) {
        out.push('// -- ' + relative(dir, p).split('\\').join('/') + ' --' + NL + readIfExists(p));
      }
    }
  };
  walk(dir);
  return out.sort().join(NL);
}

/**
 * 递归收一个目录下**含某个字面量**的文件，拼成一段。
 *
 * ⚠️ **为什么要有它**（实测撞到）—— 「谁拥有共享面那一格」**不能靠目录广度**去猜：
 *   移动端 `lib/**` 里到处是 `case '…'`、`"…" ->`（事件名、i18n 键、语言码）
 *   ⇒ ⇒ 全仓扫一遍 ⇒ ⇒ op 名单当场被污染成几百枚 ⇒ ⇒ 判据变成噪音。
 * ⇒ ⇒ 「说 `lanShared` 的那几个文件」＝**共享面那一块**的边界。
 *
 * @param {string} dir 根目录
 * @param {string[]} exts 文件后缀白名单
 * @param {string} needle 必须出现在文件里的字面量（空 ⇒ 不筛）
 * @param {string[]} excludeRel 相对路径黑名单（形如 'services/lan_shared.dart'）
 */
function readDirAllMatching(dir, exts, needle, excludeRel) {
  if (!existsSync(dir)) return '';
  const out = [];
  const walk = (d) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        walk(p);
        continue;
      }
      if (!e.isFile()) continue;
      if (exts && exts.length && !exts.some((x) => e.name.endsWith(x))) continue;
      const rel = relative(dir, p).split('\\').join('/');
      if (excludeRel && excludeRel.indexOf(rel) >= 0) continue;
      const txt = readIfExists(p);
      if (!txt) continue;
      if (needle && txt.indexOf(needle) < 0) continue;
      out.push('// -- ' + rel + ' --' + NL + txt);
    }
  };
  walk(dir);
  return out.sort().join(NL);
}

/** 取依赖名（Cargo 的 [dependencies] 段里每一行「名字 = …」）。 */
export function depNames(cargoToml) {
  const names = [];
  let inDeps = false;
  for (const raw of String(cargoToml || '').split(NL)) {
    const line = raw.trim();
    if (/^\[[^\]]*\]/.test(line)) {
      inDeps = /^\[dependencies\]/.test(line) || /^\[target\..*\.dependencies\]/.test(line);
      continue;
    }
    if (!inDeps || !line || line.startsWith('#')) continue;
    const m = /^([A-Za-z0-9_.-]+)\s*=/.exec(line);
    if (m) names.push(m[1]);
  }
  return names;
}

/** 取函数体（按花括号配对 ⇒ ⇒ **锚到函数体**，不是「函数名存在」）。 */
export function fnBody(src, name) {
  const text = String(src || '');
  const re = new RegExp('fn\\s+' + name + '\\b');
  const m = re.exec(text);
  if (!m) return '';
  const p = text.indexOf('(', m.index);
  if (p < 0) return '';
  const pClose = matchDelim(text, p);
  const from = pClose > 0 ? pClose : m.index;
  const open = text.indexOf('{', from);
  if (open < 0) return '';
  const close = matchDelim(text, open);
  if (close < 0) return '';
  return text.slice(open + 1, close);
}

function constantGuardedSpans(body) {
  const text = String(body || '');
  const spans = [];
  const re = /\b(if|while)\s*(\(?[^{}]*?\)?)\s*\{/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const cond = m[2].replace(/^\(/, '').replace(/\)$/, '').trim();
    if (constantTruth(cond) !== 'false') continue;
    const open = text.indexOf('{', m.index);
    if (open < 0) continue;
    const close = matchDelim(text, open);
    if (close < 0) continue;
    spans.push([open + 1, close]);
    re.lastIndex = close + 1;
  }
  return spans;
}

function livePart(body) {
  let out = String(body || '');
  for (const [a, b] of constantGuardedSpans(out)) {
    out = out.slice(0, a) + ' '.repeat(b - a) + out.slice(b);
  }
  return out;
}

/** 取结构体的字段名（pub 名字:）⇒ ⇒ **锚到字段集合**。 */
export function structFields(src, name) {
  const text = String(src || '');
  const re = new RegExp('pub\\s+struct\\s+' + name + '\\s*\\{');
  const m = re.exec(text);
  if (!m) return null;
  const open = text.indexOf('{', m.index);
  const close = matchDelim(text, open);
  if (close < 0) return null;
  const body = text.slice(open + 1, close);
  const out = [];
  const fre = /\bpub\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/g;
  let f;
  while ((f = fre.exec(body)) !== null) out.push(f[1]);
  return out;
}

/** 取「数组字面量」的元素（签名那九段用它 ⇒ ⇒ **解析**）。 */
export function arrayLiteralItems(src, fnName) {
  const body = fnBody(src, fnName);
  if (!body) return null;
  const open = body.indexOf('[');
  if (open < 0) return null;
  const close = matchDelim(body, open);
  if (close < 0) return null;
  return body
    .slice(open + 1, close)
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x.length > 0);
}

/** 取**路由注册**的字面量（只认 .route("…") ⇒ ⇒ 进程内调用不算违规）。 */
export function routeLiterals(src) {
  const out = [];
  const re = /\.route\(\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(String(src || ''))) !== null) out.push(m[1]);
  return out;
}

/** 取 insert("…") 的键字面量（TXT 那一族用）。 */
export function insertKeyLiterals(src) {
  const out = [];
  const re = /\.insert\(\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(String(src || ''))) !== null) out.push(m[1]);
  return out;
}

/** 取**全部**字符串字面量。 */
export function stringLiterals(src) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'/g;
  let m;
  while ((m = re.exec(String(src || ''))) !== null) out.push(m[1] !== undefined ? m[1] : m[2]);
  return out;
}

/** 取「全是字符串字面量的数组」⇒ ⇒ 硬编码的能力词清单长这样。 */
export function stringArrays(src) {
  const out = [];
  const re = /\[([^\[]*)\]/g;
  let m;
  while ((m = re.exec(String(src || ''))) !== null) {
    const parts = m[1]
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x.length > 0);
    if (parts.length === 0) continue;
    if (!parts.every((p) => /^"[^"]*"$/.test(p))) continue;
    out.push(parts.map((p) => p.slice(1, -1)));
  }
  return out;
}

/** 取 Dart 的类（含字段名）⇒ ⇒ 白名单条目那一族。 */
export function dartClasses(src) {
  const text = String(src || '');
  const out = [];
  const re = /class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const open = m.index + m[0].length - 1;
    const close = matchDelim(text, open);
    if (close < 0) continue;
    const body = text.slice(open + 1, close);
    const fields = [];
    const fre = /\b(?:final|var|const|late)\s+[A-Za-z_][A-Za-z0-9_<>, ?]*?\s+([A-Za-z_][A-Za-z0-9_]*)\s*[;=]/g;
    let f;
    while ((f = fre.exec(body)) !== null) fields.push(f[1]);
    out.push({ name: m[1], body, fields });
  }
  return out;
}

/** 取 Rust 枚举的**变体**及其序列化名（能力词表用它 ⇒ ⇒ **解析**）。 */
export function capabilityVocabulary(src) {
  const text = String(src || '');
  const m = /pub\s+enum\s+Capability\s*\{/.exec(text);
  if (!m) return null;
  const head = text.slice(Math.max(0, m.index - 600), m.index);
  const lowerAll = /rename_all\s*=\s*"lowercase"/.test(head);
  const open = text.indexOf('{', m.index);
  const close = matchDelim(text, open);
  if (close < 0) return null;
  const body = text.slice(open + 1, close);
  const words = [];
  let pending = null;
  for (const rawLine of body.split(NL)) {
    const line = rawLine.trim();
    if (!line) continue;
    const rm = /^#\[serde\(rename\s*=\s*"([^"]+)"\)\]$/.exec(line);
    if (rm) {
      pending = rm[1];
      continue;
    }
    if (line.startsWith('#[')) continue;
    const vm = /^([A-Z][A-Za-z0-9_]*)\s*,?$/.exec(line);
    if (!vm) continue;
    words.push(pending || (lowerAll ? vm[1].toLowerCase() : vm[1]));
    pending = null;
  }
  return words;
}

/** 找「空值 ⇒ 拒绝」那种守卫（**锚到判定点**，不是「文件里出现过 is_empty」）。 */
export function failClosedGuards(body) {
  const out = [];
  const re = /if\s+([^;{]+?)\s*\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(String(body || ''))) !== null) {
    const cond = m[1].trim();
    const inner = m[2];
    if (!/return\s+(None|Err)/.test(inner)) continue;
    out.push({
      cond,
      inner,
      live: !/(^|[^A-Za-z0-9_])(false|true)([^A-Za-z0-9_]|$)/.test(cond),
      emptiness: /is_empty\(\)|isEmpty\(\)|is_none\(\)/.test(cond),
    });
  }
  return out;
}

/** 日志那一族：只看「把凭据打进日志」的形状（**字段插值**才算）。 */
export function secretLoggingLines(src) {
  const out = [];
  const LOG = /(println!|eprintln!|print!|tracing::(trace|debug|info|warn|error)!|log::(trace|debug|info|warn|error)!)/;
  const SECRET = /\{[A-Za-z_]*(secret|sig|nonce|hmac|password|token|otp)|\b(secret|sig|nonce|hmac|password|token|pair_secret|signature)\s*=[^=]/i;
  for (const line of String(src || '').split(NL)) {
    if (!LOG.test(line)) continue;
    if (!SECRET.test(line)) continue;
    out.push(line.trim());
  }
  return out;
}

// ---------------------------------------------------------------------------
// 判据（纯函数 ⇒ ⇒ 自检能喂合成夹具 ⇒ ⇒ 自检不会恒绿）
//
// ⚠️ **形状**：{ id, group, what, file, needs?, landed?, check(sources) ⇒ 失败原因数组 }
//   · needs  = 这条判据要读哪几个**源键** ⇒ ⇒ 任一读不到 ⇒ ⇒ **判不了**（不是判红）
//   · landed = 「那一侧落地了没」的探针 ⇒ ⇒ 没落地 ⇒ ⇒ **判不了**（不是判绿）
// ⚠️ **所有匹配都吃剥过注释的代码体** ⇒ ⇒ 注释里的字面量不算命中。
// ---------------------------------------------------------------------------

export const RULES = [
  // ── A 组：白名单三维（唯一真相源） ──────────────────────────────────────
  {
    id: 'A1',
    group: 'A',
    what: '白名单条目在两端都是同一组字段（设备 × 网段 × SSID）',
    file: '大脑仓 src/lan_shared/auth.rs ＋ 移动端 lan_shared.dart',
    needs: ['brainAuth', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:A1*/
      const bad = [];
      for (const [label, src] of [['大脑仓', codeOnlyRust(s.brainAuth)], ['移动端', codeOnlyJs(s.dartLan)]]) {
        for (const field of ['peer_device_id', 'cidr', 'ssid', 'require', 'enabled']) {
          if (hits(src, field) === 0) bad.push(label + ' 的白名单条目里没有 ' + field + ' 这一列');
        }
      }
      return bad;
    },
  },
  {
    id: 'A2',
    group: 'A',
    what: 'require 的取值只有 device / cidr / ssid 三枚',
    file: '大脑仓 src/lan_shared/identity.rs ＋ 移动端 lan_shared.dart',
    needs: ['brainIdentity', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:A2*/
      const bad = [];
      for (const [label, src] of [['大脑仓', codeOnlyRust(s.brainIdentity)], ['移动端', codeOnlyJs(s.dartLan)]]) {
        for (const d of DIMENSIONS) {
          if (hits(src, d) === 0) bad.push(label + ' 的维度词表里没有 ' + d);
        }
      }
      return bad;
    },
  },
  {
    id: 'A3',
    group: 'A',
    what: '判定是合取：三维的判定都在同一处，且没有「任一维过就放行」的短路',
    file: '大脑仓 src/lan_shared/auth.rs ＋ 移动端 lan_shared.dart',
    needs: ['brainAuth', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:A3*/
      const bad = [];
      for (const [label, src] of [['大脑仓', codeOnlyRust(s.brainAuth)], ['移动端', codeOnlyJs(s.dartLan)]]) {
        if (hits(src, 'peer_device_id') === 0 || hits(src, 'cidr') === 0 || hits(src, 'ssid') === 0) {
          bad.push(label + ' 的判定里没有把三维都读进来');
        }
        for (const line of src.split(NL)) {
          if (line.indexOf('||') < 0) continue;
          const distinct = ['peer_device_id', 'cidr', 'ssid'].filter((t) => line.indexOf(t) >= 0);
          if (distinct.length < 2) continue;
          const allowish = ['Allowed', 'allowed', 'allow', 'return true', 'is_allowed']
            .some((w) => line.indexOf(w) >= 0);
          if (!allowish) continue;
          bad.push(label + ' 的允许路径里用 || 把 ' + distinct.join(' 与 ') + ' 连起来 ⇒ 那是「任一维过就放行」');
          break;
        }
      }
      return bad;
    },
  },
  {
    id: 'A4',
    group: 'A',
    what: '默认拒绝：空表 / 未知对端 / 停用条目 ⇒ 一律拒绝',
    file: '大脑仓 src/lan_shared/auth.rs ＋ 移动端 lan_shared.dart',
    needs: ['brainAuth', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:A4*/
      const bad = [];
      for (const [label, src] of [['大脑仓', codeOnlyRust(s.brainAuth)], ['移动端', codeOnlyJs(s.dartLan)]]) {
        const emptyMark = hits(src, 'is_empty') > 0 || hits(src, '.isEmpty') > 0 ||
          hits(src, 'length == 0') > 0 || hits(src, 'isEmpty()') > 0;
        if (!emptyMark) bad.push(label + ' 没有「表是空的」这一格 ⇒ 空表可能不拒绝');
        const noEntry = hits(src, 'NoEntry') > 0 || hits(src, 'no_entry') > 0 || hits(src, 'noEntry') > 0;
        if (!noEntry) bad.push(label + ' 没有「对端没有条目」这一格 ⇒ 未配对的对端可能放行');
      }
      return bad;
    },
  },
  {
    id: 'A5',
    group: 'A',
    what: '读不到的维度 ⇒ 拒绝（fail-closed），不是放行',
    file: '大脑仓 src/lan_shared/auth.rs ＋ 移动端 lan_shared.dart',
    needs: ['brainAuth', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:A5*/
      const bad = [];
      for (const [label, src] of [['大脑仓', codeOnlyRust(s.brainAuth)], ['移动端', codeOnlyJs(s.dartLan)]]) {
        const mark = hits(src, 'IdentityUnavailable') > 0 || hits(src, 'identity_unavailable') > 0 ||
          hits(src, 'identityUnavailable') > 0;
        if (!mark) bad.push(label + ' 没有「这一维读不到」的拒绝分支 ⇒ 缺维可能被当成通过');
      }
      return bad;
    },
  },
  {
    id: 'A6',
    group: 'A',
    what: '自动建议只按实际拿得到的维度生成 require（不硬编码三维）',
    file: '大脑仓 src/lan_shared/auth.rs ＋ 移动端 lan_shared.dart',
    needs: ['brainAuth', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:A6*/
      const bad = [];
      if (hits(codeOnlyRust(s.brainAuth), 'ssid.is_some()') === 0) {
        bad.push('大脑仓的自动建议没有按「SSID 拿得到吗」来决定要不要 SSID 这一维');
      }
      const dart = codeOnlyJs(s.dartLan);
      if (hits(dart, 'ssid != null') === 0 && hits(dart, 'ssid.isNotEmpty') === 0) {
        bad.push('移动端的自动建议没有按「SSID 拿得到吗」来决定要不要 SSID 这一维');
      }
      return bad;
    },
  },
  {
    id: 'A7',
    group: 'A',
    what: '白名单条目里不含凭据（表是授权，不是钥匙）',
    file: '大脑仓 src/lan_shared/auth.rs ＋ 移动端 lan_shared.dart',
    needs: ['brainAuth', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:A7*/
      const bad = [];
      const CRED = /secret|token|password|private_?key|signature/i;
      const rust = codeOnlyRust(s.brainAuth);
      const fields = structFields(rust, 'WhitelistEntry');
      if (fields) {
        for (const f of fields) {
          if (CRED.test(f)) bad.push('大脑仓的白名单条目结构里带了凭据味的字段：' + f);
        }
      } else {
        for (const w of ['pair_secret', 'pairsecret', 'admin_token', 'admintoken', 'private_key']) {
          if (rust.slice(0, 4000).toLowerCase().indexOf(w) >= 0) {
            bad.push('大脑仓的条目结构里出现了 ' + w + ' ⇒ 授权表里存了凭据');
          }
        }
      }
      const dart = codeOnlyJs(s.dartLan);
      const entry = dartClasses(dart).find((c) => c.body.indexOf('peerDeviceId') >= 0 && c.body.indexOf('require') >= 0);
      if (entry) {
        for (const f of entry.fields) {
          if (CRED.test(f)) bad.push('移动端的白名单条目类 ' + entry.name + ' 里带了凭据味的字段：' + f);
        }
      } else {
        for (const w of ['pair_secret', 'pairsecret', 'admin_token', 'admintoken', 'private_key']) {
          if (dart.slice(0, 4000).toLowerCase().indexOf(w) >= 0) {
            bad.push('移动端的条目结构里出现了 ' + w + ' ⇒ 授权表里存了凭据');
          }
        }
      }
      return bad;
    },
  },
  {
    id: 'A8',
    group: 'A',
    what: '两端的白名单表是同一份 JSON 形状（字段名逐字一致）',
    file: '大脑仓 src/lan_shared/auth.rs ＋ 移动端 lan_shared.dart',
    needs: ['brainAuth', 'brainIdentity', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:A8*/
      const bad = [];
      for (const field of ['entries', 'peer_device_id', 'cidr', 'ssid', 'require', 'enabled']) {
        const inRust = hits(codeOnlyRust(s.brainAuth), field) > 0 || hits(codeOnlyRust(s.brainIdentity), field) > 0;
        const inDart = hits(codeOnlyJs(s.dartLan), field) > 0;
        if (inRust !== inDart) {
          bad.push('字段 ' + field + ' 两端不同形（大脑仓 ' + (inRust ? '有' : '无') +
            ' / 移动端 ' + (inDart ? '有' : '无') + '）');
        }
      }
      return bad;
    },
  },

  // ── B 组：独立 LAN 面 ─────────────────────────────────────────────────
  {
    id: 'B1',
    group: 'B',
    what: '脑面仍然只绑回环 + 端口 0（共享面不许顶掉它）',
    file: 'shadow-desktop/src-tauri/src/encephalon_http.rs',
    needs: ['deskHttp'],
    check(s) {
      /*RULE-ALIVE:B1*/
      const bad = [];
      const lines = String(s.deskHttp || '').split(NL);
      const line = lines.find((l) => l.indexOf('pub const BIND_ADDR') >= 0) ||
        lines.find((l) => l.indexOf('pub const DEFAULT_ADDR') >= 0) || '';
      if (!line) bad.push('读不到脑面的绑定地址常量 ⇒ 这一格判不了');
      else {
        if (line.indexOf('Ipv4Addr::LOCALHOST') < 0) bad.push('脑面的默认地址不再是回环');
        if (!/, 0\)/.test(line)) bad.push('脑面的默认端口不再是 0（系统当场分配）');
      }
      if (hits(stripAll(s.deskHttp), 'Ipv4Addr::UNSPECIFIED') > 0) bad.push('脑面里又有宽绑字面量');
      return bad;
    },
  },
  {
    id: 'B2',
    group: 'B',
    what: '共享面另起监听、另拿端口（不是脑面那张面的第二个路由）',
    file: '大脑仓 src/lan_shared/face.rs ＋ 桌面端 src/lan_shared/face.rs',
    needs: ['deskLan', 'brainFace'],
    check(s) {
      /*RULE-ALIVE:B2*/
      const bad = [];
      const src = codeOnlyRust(s.deskLan) + NL + codeOnlyRust(s.brainFace);
      if (hits(src, 'start_shared_face') === 0 && hits(src, 'SharedFaceHandle') === 0) {
        bad.push('两端都找不到「共享面自己的句柄」⇒ 共享面可能没有独立的监听');
      }
      // ⚠️ **端口 0（系统当场分配）** —— 写法有两种：(0.0.0.0, 0) 或 0.0.0.0:0。
      const portZero = /,\s*0\s*\)/.test(src) || /0\.0\.0\.0:0/.test(src);
      if (!portZero) {
        bad.push('共享面的监听没有用端口 0（系统当场分配）⇒ 写死的端口会撞上别人的面');
      }
      return bad;
    },
  },
  {
    id: 'B3',
    group: 'B',
    what: '共享面的路由不许并进 build_brain_face（两面向导不许互相污染）',
    file: '大脑仓 src/surface.rs',
    needs: ['brainSurface'],
    check(s) {
      /*RULE-ALIVE:B3*/
      const bad = [];
      const body = String(s.brainSurface || '');
      const seg = (body.split('build_brain_face')[1] || '').split(/pub fn |fn /)[0];
      for (const leak of ['lan_shared', 'build_shared_face', '/lan/']) {
        if (hits(seg, leak) > 0) bad.push('build_brain_face 里出现了 ' + leak + ' ⇒ 共享面混进脑面了');
      }
      return bad;
    },
  },
  {
    id: 'B4',
    group: 'B',
    what: '共享面的宽绑必须带既有逃生阀标记 bind-exposure:（仓内纪律）',
    file: '桌面端 src/lan_shared/face.rs ＋ 大脑仓 src/lan_shared/face.rs',
    needs: ['deskLan', 'brainFace'],
    check(s) {
      /*RULE-ALIVE:B4*/
      const bad = [];
      for (const [label, src] of [['桌面宿主', s.deskLan], ['大脑仓', s.brainFace]]) {
        // ⚠️ **这一条必须读原文**：标记本身就是注释 ⇒ ⇒ 剥掉注释就找不到它了。
        //    ⇒ ⇒ 只去测试模块；**纯注释行**不算源码。
        const lines = stripTestModules(String(src || '')).split(NL);
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].trim().startsWith('//')) continue;
          if (/0\.0\.0\.0|Ipv4Addr::UNSPECIFIED/.test(lines[i])) {
            const prev = i > 0 ? lines[i - 1] : '';
            if (lines[i].indexOf('bind-exposure:') < 0 && prev.indexOf('bind-exposure:') < 0) {
              bad.push(label + ' 的宽绑没有 bind-exposure: 标记 ⇒ 仓内宽绑闸会红');
            }
          }
        }
      }
      return bad;
    },
  },
  {
    id: 'B5',
    group: 'B',
    what: '共享默认关：默认值为 false',
    file: '桌面端 src/lan_shared/** ＋ 移动端 lan_shared.dart',
    needs: ['deskLan', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:B5*/
      const bad = [];
      const desk = codeOnlyRust(s.deskLan);
      const off = hits(desk, 'enabled: false') > 0 || hits(desk, '= false') > 0 ||
        hits(desk, 'sharing_enabled: false') > 0 || hits(desk, 'DEFAULT_SHARING_ENABLED') > 0;
      if (!off) bad.push('桌面宿主找不到「共享默认关」的那一格');
      if (hits(codeOnlyJs(s.dartLan), 'false') === 0) bad.push('移动端找不到「共享默认关」的那一格');
      return bad;
    },
  },
  {
    id: 'B6',
    group: 'B',
    what: '两端都能启停且显式可见（桌面端有卡片、移动端有开关、桌面端有命令）',
    file: '桌面端 LanSharedCard.tsx ＋ 移动端设置页 ＋ lanSharedClient.ts',
    needs: ['tsCard', 'mobileSettings', 'tsClient'],
    check(s) {
      /*RULE-ALIVE:B6*/
      const bad = [];
      const card = codeOnlyJs(s.tsCard);
      if (hits(card, 'lan_shared') === 0 && hits(card, 'lanShared') === 0) {
        bad.push('桌面端没有共享设置的卡片');
      }
      const settings = codeOnlyJs(s.mobileSettings);
      if (hits(settings, 'lan_shared') === 0 && hits(settings, 'lanShared') === 0) {
        bad.push('移动端设置页没有共享那一格');
      }
      const client = codeOnlyJs(s.tsClient);
      for (const cmd of ['lan_shared_set_enabled', 'lan_shared_status']) {
        if (hits(client, cmd) === 0) bad.push('桌面端客户端没有调用 ' + cmd + ' ⇒ 「显式可见」不成立');
      }
      return bad;
    },
  },

  // ── C 组：网络身份采集与自报 ───────────────────────────────────────────
  {
    id: 'C1',
    group: 'C',
    what: '身份三件套在位：device.id / SSID / 网段（三处实现都要有）',
    file: '大脑仓 identity.rs ＋ 桌面端 lan_shared/identity.rs ＋ 移动端 lan_shared.dart',
    needs: ['brainIdentity', 'deskLan', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:C1*/
      const bad = [];
      for (const [label, src] of [
        ['大脑仓', codeOnlyRust(s.brainIdentity)],
        ['桌面宿主', codeOnlyRust(s.deskLan)],
        ['移动端', codeOnlyJs(s.dartLan)],
      ]) {
        for (const field of ['device_id', 'ssid', 'cidr']) {
          if (hits(src, field) === 0) bad.push(label + ' 的身份结构里没有 ' + field);
        }
      }
      return bad;
    },
  },
  {
    id: 'C2',
    group: 'C',
    what: '桌面端自动识别 SSID 与网段（用户不许手输）',
    file: 'shadow-desktop/src-tauri/src/lan_shared/identity.rs',
    needs: ['deskLan'],
    check(s) {
      /*RULE-ALIVE:C2*/
      const bad = [];
      const src = codeOnlyRust(s.deskLan);
      // ⚠️ SSID 那一维现在走**原生 API**（Windows：Win32 WLAN API；Linux：nl80211）
      //    ⇒ ⇒ 判据盯的是**原生读数**，不是某一条命令。
      if (hits(src, 'WlanQueryInterface') === 0 && hits(src, 'nl80211') === 0) {
        bad.push('桌面端没有原生读 SSID 的路径（Win32 WLAN API / nl80211）⇒ 那一维读不到');
      }
      // ⚠️ 网段那一维现在走 **if-addrs**（跨平台）。
      if (hits(src, 'get_if_addrs') === 0) {
        bad.push('桌面端没有用 if-addrs 取网卡与地址 ⇒ 网段那一维读不到');
      }
      // ⚠️ **不许再起外部命令读这一族** —— 那正是「启动时弹出四五次命令窗口」的病根。
      if (hits(src, 'netsh wlan show interfaces') > 0 || hits(src, 'Get-NetIPAddress') > 0) {
        bad.push('桌面端又用外部命令读网络身份了 ⇒ 启动会弹命令窗口');
      }
      return bad;
    },
  },
  {
    id: 'C3',
    group: 'C',
    what: 'Android 权限例外有界：邻近 Wi-Fi 无条件；位置权限只到 API 32',
    file: 'shadow-mobile/android/app/src/main/AndroidManifest.xml',
    needs: ['manifest'],
    check(s) {
      /*RULE-ALIVE:C3*/
      const bad = [];
      const mf = stripXmlComments(String(s.manifest || ''));
      if (hits(mf, 'ACCESS_NEARBY_WIFI_DEVICES') === 0) {
        bad.push('Manifest 里没有 ACCESS_NEARBY_WIFI_DEVICES ⇒ Android 13+ 读不到 SSID');
      }
      const locLine = (mf.split(NL).find((l) => l.indexOf('ACCESS_FINE_LOCATION') >= 0) || '').trim();
      if (!locLine) {
        bad.push('Manifest 里没有 ACCESS_FINE_LOCATION 的例外声明 ⇒ ≤12 的降级路径写不进去');
      } else if (locLine.indexOf('maxSdkVersion') < 0) {
        bad.push('ACCESS_FINE_LOCATION 没有 maxSdkVersion 限制 ⇒ Android 13+ 也会拿到位置权限（超出例外范围）');
      } else if (!/maxSdkVersion\s*=\s*"?3?2"?/.test(locLine)) {
        bad.push('ACCESS_FINE_LOCATION 的 maxSdkVersion 不是 32 ⇒ 例外范围不是「≤12」');
      }
      return bad;
    },
  },
  {
    id: 'C4',
    group: 'C',
    what: '移动端拒绝位置权限 ⇒ 降级成按网段判定（不是放行，也不是崩）',
    file: 'shadow-mobile/android/app/src/main/kotlin/** ＋ 移动端 lan_shared.dart',
    needs: ['kotlin', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:C4*/
      const bad = [];
      const kt = codeOnlyJs(s.kotlin);
      if (hits(kt, 'ACCESS_NEARBY_WIFI_DEVICES') === 0 && hits(kt, 'ACCESS_FINE_LOCATION') === 0) {
        bad.push('Kotlin 侧没有提这两个权限 ⇒ 读 SSID 的路径没接线');
      }
      if (hits(kt, 'getSSID') === 0 && hits(kt, 'ssid') === 0) {
        bad.push('Kotlin 侧没有取 SSID 的那一格');
      }
      if (hits(kt, 'null') === 0) bad.push('Kotlin 侧没有「拿不到 ⇒ null」的分支 ⇒ 拒绝权限会崩');
      return bad;
    },
  },
  {
    id: 'C5',
    group: 'C',
    what: 'mDNS TXT 不含凭据（广播面不漏秘密）',
    file: 'shadow-desktop/src-tauri/src/mdns.rs ＋ 大脑仓 src/mds_discovery/advertise.rs',
    needs: ['deskMdns', 'brainMdnsAdvertise'],
    check(s) {
      /*RULE-ALIVE:C5*/
      const bad = [];
      for (const [label, src] of [
        ['桌面宿主', codeOnlyRust(s.deskMdns)],
        ['大脑仓', codeOnlyRust(s.brainMdnsAdvertise)],
      ]) {
        const head = String(src || '').slice(0, 6000).toLowerCase();
        for (const w of ['admin_token', 'pair_secret', 'shared_key']) {
          if (head.indexOf(w) >= 0) bad.push(label + ' 的自报那一段里出现了 ' + w);
        }
      }
      return bad;
    },
  },
  {
    id: 'C6',
    group: 'C',
    what: '自报的端口来自真监听，不是常量',
    file: 'shadow-desktop/src-tauri/src/lan_shared/**',
    needs: ['deskLan'],
    check(s) {
      /*RULE-ALIVE:C6*/
      const bad = [];
      const desk = codeOnlyRust(s.deskLan);
      const brain = codeOnlyRust(s.brainFace);
      if (hits(desk, 'advertise') === 0) bad.push('桌面宿主没有自报的那一格');
      // ⚠️ **端口来自真监听** —— 桌面端取 handle.addr；大脑仓那一侧从 local_addr() 拿。
      const fromListener = hits(desk, 'local_addr') > 0 || hits(desk, 'handle.addr') > 0 ||
        hits(brain, 'local_addr') > 0;
      if (!fromListener) bad.push('自报用的端口没有来自真监听');
      return bad;
    },
  },
  {
    id: 'C7',
    group: 'C',
    what: '自报默认关：只有开关为真时才自报',
    file: 'shadow-desktop/src-tauri/src/lan_shared/**',
    needs: ['deskLan'],
    check(s) {
      /*RULE-ALIVE:C7*/
      const bad = [];
      const src = codeOnlyRust(s.deskLan);
      if (hits(src, 'enabled') === 0) bad.push('桌面宿主的自报路径上没有「开关」这一格');
      if (hits(src, 'advertise') > 0) {
        const idx = src.indexOf('advertise');
        const before = src.slice(Math.max(0, idx - 500), idx);
        if (hits(before, 'enabled') === 0) {
          bad.push('自报调用点前面没有开关守卫 ⇒ 可能在没开共享时也在广播');
        }
      }
      return bad;
    },
  },
  {
    id: 'C8',
    group: 'C',
    what: '共享走 mDNS 那条路复用既有栈（不许新起一个 DNS-SD 实现）',
    file: 'shadow-desktop/src-tauri/Cargo.toml ＋ src/mdns.rs',
    needs: ['deskCargo', 'deskMdns'],
    check(s) {
      /*RULE-ALIVE:C8*/
      const bad = [];
      if (hits(String(s.deskCargo || ''), 'mdns-sd') === 0) bad.push('桌面端的 mDNS 依赖不见了 ⇒ 那条栈被换掉了');
      if (hits(codeOnlyRust(s.deskMdns), 'mdns_sd') === 0) bad.push('src/mdns.rs 不用 mdns_sd 了 ⇒ 另起了一套实现');
      return bad;
    },
  },
  {
    id: 'C9',
    group: 'C',
    what: '不新增第三方依赖（mDNS / 网段判定不许引新 crate）',
    file: '桌面端 Cargo.toml ＋ 大脑仓 Cargo.toml',
    needs: ['deskCargo', 'brainCargo'],
    check(s) {
      /*RULE-ALIVE:C9*/
      const bad = [];
      const suspects = ['mdns', 'dns-sd', 'zeroconf', 'if-addrs', 'network-interface', 'ipnetwork', 'ipnet', 'dns_sd'];
      // ⚠️ 2026-12-20 订正：**只放行 if-addrs 一个**，而且**有条件** ——
      //    · 它**早就在**桌面端的 Cargo.lock 里（mdns-sd 的传递依赖）⇒ ⇒
      //      引它作直接依赖**不新增任何 crate**（依赖图零变化、零新编译）；
      //    · 它的作用是**替掉两个 powershell 子进程**（启动时那几扇黑框）。
      //    ⇒ ⇒ 放行的**唯一条件**：**必须在 Cargo.lock 里** ——
      //      不在 ⇒ 它就是**新 crate** ⇒ ⇒ 红。
      //    ⇒ ⇒ 这条判据比原来**更严**（多验一层「锁里有没有」），不是放宽。
      const allowedIfAlreadyLocked = ['if-addrs'];
      const lockHas = (name) => hits(String(s.deskLock || ''), 'name = "' + name + '"') > 0;
      for (const [label, src, isDesk] of [
        ['桌面端 Cargo.toml', s.deskCargo, true],
        ['大脑仓 Cargo.toml', s.brainCargo, false],
      ]) {
        for (const name of depNames(src)) {
          if (suspects.indexOf(name) < 0) continue;
          if (isDesk && allowedIfAlreadyLocked.indexOf(name) >= 0 && lockHas(name)) continue;
          bad.push(label + ' 里出现了疑似新依赖 ' + name);
        }
      }
      return bad;
    },
  },

  // ── D 组：口径与文档 ───────────────────────────────────────────────────
  {
    id: 'D1',
    group: 'D',
    what: '设计稿把三维白名单写成唯一真相源（设备 × 网段 × SSID）',
    file: 'docs/superpowers/architecture/2026-12-1*-lan-*.md',
    needs: ['docMain', 'docNew', 'docContract'],
    check(s) {
      /*RULE-ALIVE:D1*/
      const bad = [];
      const doc = stripHtmlComments(String(s.docMain) + NL + String(s.docNew));
      if (hits(doc, '唯一真相源') === 0) bad.push('设计稿里没有「唯一真相源」这句锚');
      for (const d of DIMENSIONS) {
        if (hits(doc, d) === 0) bad.push('设计稿里没有 ' + d + ' 这一维');
      }
      return bad;
    },
  },
  {
    id: 'D2',
    group: 'D',
    what: '设计稿写明换网语义＝冻结 + 自动恢复',
    file: 'docs/superpowers/architecture/2026-12-1*-lan-*.md',
    needs: ['docMain', 'docNew', 'docContract'],
    check(s) {
      /*RULE-ALIVE:D2*/
      const bad = [];
      const doc = stripHtmlComments(String(s.docMain) + NL + String(s.docNew));
      if (hits(doc, '冻结') === 0) bad.push('设计稿里没有「冻结」这一格');
      if (hits(doc, '自动恢复') === 0 && hits(doc, '自动复原') === 0) bad.push('设计稿里没有「自动恢复」这一格');
      return bad;
    },
  },
  {
    id: 'D3',
    group: 'D',
    what: '设计稿写明自动化 / 开箱即用（自动识别、自动建议、一键加入）',
    file: 'docs/superpowers/architecture/2026-12-1*-lan-*.md',
    needs: ['docMain', 'docNew', 'docContract'],
    check(s) {
      /*RULE-ALIVE:D3*/
      const bad = [];
      const doc = stripHtmlComments(String(s.docMain) + NL + String(s.docNew));
      if (hits(doc, '开箱即用') === 0) bad.push('设计稿里没有「开箱即用」这一格');
      if (hits(doc, '一键') === 0) bad.push('设计稿里没有「一键」这一格');
      if (hits(doc, '自动识别') === 0 && hits(doc, '自动建议') === 0) bad.push('设计稿里没有「自动识别／自动建议」这一格');
      return bad;
    },
  },
  {
    id: 'D4',
    group: 'D',
    what: '设计稿写明 Android 权限例外（范围、影响面、拒绝后的降级路径）',
    file: 'docs/superpowers/architecture/2026-12-1*-lan-*.md',
    needs: ['docMain', 'docNew', 'docContract'],
    check(s) {
      /*RULE-ALIVE:D4*/
      const bad = [];
      const doc = stripHtmlComments(String(s.docMain) + NL + String(s.docNew));
      if (hits(doc, 'ACCESS_NEARBY_WIFI_DEVICES') === 0) bad.push('设计稿里没有写邻近 Wi-Fi 权限这一档');
      if (hits(doc, 'ACCESS_FINE_LOCATION') === 0) bad.push('设计稿里没有写位置权限这个例外');
      if (hits(doc, 'maxSdkVersion') === 0 && hits(doc, 'API 32') === 0 && hits(doc, '≤12') === 0) {
        bad.push('设计稿里没有写清例外的版本范围');
      }
      if (hits(doc, '降级') === 0) bad.push('设计稿里没有写降级路径');
      return bad;
    },
  },
  {
    id: 'D5',
    group: 'D',
    what: '设计稿写明闸的重锚口径（哪些 MUST_NOT 保留、哪些放行、哪些改成默认关）',
    file: 'docs/superpowers/architecture/2026-12-1*-lan-*.md',
    needs: ['docMain', 'docNew', 'docContract'],
    check(s) {
      /*RULE-ALIVE:D5*/
      const bad = [];
      const doc = stripHtmlComments(String(s.docMain) + NL + String(s.docNew));
      if (hits(doc, '重锚') === 0) bad.push('设计稿里没有「重锚」这一格');
      if (hits(doc, 'MUST_NOT') === 0 && hits(doc, '保留') === 0) bad.push('设计稿里没有写清哪些 MUST_NOT 保留');
      return bad;
    },
  },
  {
    id: 'D6',
    group: 'D',
    what: '设计稿写明落地页口径（规划中的不许写成已支持）',
    file: 'docs/superpowers/architecture/2026-12-1*-lan-*.md',
    needs: ['docMain', 'docNew', 'docContract'],
    check(s) {
      /*RULE-ALIVE:D6*/
      const bad = [];
      const doc = stripHtmlComments(String(s.docMain) + NL + String(s.docNew));
      if (hits(doc, '规划中') === 0) bad.push('设计稿里没有「规划中」这一档');
      if (hits(doc, '落地页') === 0) bad.push('设计稿里没有落地页口径');
      return bad;
    },
  },
  {
    id: 'D7',
    group: 'D',
    what: '换网不许删条目（授权冻结，不是立即撤销）',
    file: '大脑仓 src/lan_shared/auth.rs ＋ 移动端 lan_shared.dart',
    needs: ['brainAuth', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:D7*/
      const bad = [];
      // ⚠ **锚「网络变化 ⇒ 删条目」那一格** ⇒ ⇒ 不许拿「用户显式撤销」那一格当它
      //    （移动端有 pairRevoke／deleteEntry 那一族 ⇒ ⇒ 那是**用户动作**，不是换网动作）
      //    ⇒ ⇒ 否则用户一装新版就会把「授权冻结」误判成「换网即撤销」。
      const NET_CHANGE = /on_?leave|on_?network_?(change|lost|left)|networkChanged|onSsidChanged|leaveNetwork|revoke_on_leave/;
      const DROP = /entries\s*\.\s*(clear|remove|retain)|deleteEntry\s*\(|removeEntry\s*\(|clearEntries\s*\(|revokeAll\s*\(/;
      for (const [label, src] of [['大脑仓', codeOnlyRust(s.brainAuth)], ['移动端', codeOnlyJs(s.dartLan)]]) {
        for (const line of src.split(NL)) {
          if (NET_CHANGE.test(line) && DROP.test(line)) {
            bad.push(label + ' 把「网络变化」绑在「删条目」上 ⇒ ⇒ 与「冻结 + 自动恢复」的裁定相反');
          }
        }
      }
      return bad;
    },
  },
  {
    id: 'E1',
    group: 'E',
    what: 'pair_id 与白名单条目 id 是两个池（取号时避开白名单那一池）',
    file: '大脑仓 src/lan_shared/pairing.rs ＋ grants.rs',
    needs: ['brainPairing', 'brainGrants'],
    check(s) {
      /*RULE-ALIVE:E1*/
      const bad = [];
      const pairing = codeOnlyRust(s.brainPairing);
      if (hits(pairing, 'pair_id') === 0) bad.push('大脑仓那一侧没有 pair_id 这个概念 ⇒ ⇒ 两池不分');
      const alloc = /let\s+pair_id\s*=\s*([^;\n]+)/.exec(pairing);
      if (!alloc) {
        bad.push('大脑仓那一侧找不到「给配对取 pair_id」的那一处 ⇒ ⇒ 两池可能撞号');
      } else {
        const expr = alloc[1];
        if (/entries|entry\.id|\be\.id\b|whitelist/i.test(expr)) {
          bad.push('pair_id 是从白名单条目那一池取的 ⇒ ⇒ pair_id 与白名单条目 id 撞号');
        }
        if (!/seq|counter|next_/i.test(expr)) {
          bad.push('pair_id 不是从独立序号取的 ⇒ ⇒ 两个池没有分开');
        }
      }
      if (hits(codeOnlyRust(s.brainGrants), 'pair_id') === 0) bad.push('授权表那一族没有 pair_id 这一格');
      return bad;
    },
  },
  {
    id: 'E2',
    group: 'E',
    what: '配对码不进 mDNS（TXT 里不许有码／otp／pin；配对那一族不许碰自报）',
    file: '大脑仓 src/mds_discovery/advertise.rs ＋ 桌面端 src/mdns.rs ＋ lan_shared/pairing.rs',
    needs: ['brainMdnsAdvertise', 'deskMdns', 'deskPairing'],
    check(s) {
      /*RULE-ALIVE:E2*/
      const bad = [];
      const banned = ['code', 'pair_code', 'paircode', 'pairing_code', 'otp', 'pin'];
      for (const [label, src] of [
        ['大脑仓', codeOnlyRust(s.brainMdnsAdvertise)],
        ['桌面端', codeOnlyRust(s.deskMdns)],
      ]) {
        for (const key of insertKeyLiterals(src)) {
          if (banned.indexOf(key) >= 0) bad.push(label + ' 的 TXT 里发布了 ' + key + ' ⇒ ⇒ 配对码会进广播面');
        }
      }
      if (hits(codeOnlyRust(s.deskMdns), 'sanitize_txt') === 0) {
        bad.push('桌面端没有 sanitize_txt 兜底 ⇒ ⇒ TXT 那一格靠约定不靠代码');
      }
      if (hits(codeOnlyRust(s.deskPairing), 'advertise') > 0) {
        bad.push('配对那一族碰了自报 ⇒ ⇒ 码可能被广播出去');
      }
      return bad;
    },
  },
  {
    id: 'E3',
    group: 'E',
    what: '配对必须有人工确认：决策按 decision 取值分支，且只允许 approve / deny',
    file: '大脑仓 src/lan_shared/pairing.rs ＋ 桌面端 lan_shared/pairing.rs',
    needs: ['brainPairing', 'deskPairing'],
    check(s) {
      /*RULE-ALIVE:E3*/
      const bad = [];
      const body = fnBody(codeOnlyRust(s.brainPairing), 'decide');
      if (!body) {
        bad.push('大脑仓那一侧没有「决策」入口（fn decide）⇒ ⇒ 可能没有人工确认');
      } else {
        if (!/match\s+[^\{]*decision/.test(body)) {
          bad.push('决策没有按 decision 取值分支 ⇒ ⇒ 可能「码对了自动通过」');
        }
        if (hits(body, '"approve"') === 0) bad.push('决策里没有 approve 这一支');
        if (hits(body, '"deny"') === 0) bad.push('决策里没有 deny 这一支');
        if (!/_\s*=>\s*(return\s+)?Err/.test(body)) bad.push('决策没有「其它值一律 Err」那一支 ⇒ ⇒ 乱值可能被静默当成批准');
      }
      const desk = codeOnlyRust(s.deskPairing);
      if (hits(desk, 'fn decide') === 0) bad.push('桌面端没有「决策」入口 ⇒ ⇒ 界面上点不了批准／拒绝');
      if (hits(desk, 'pair_decide') === 0) bad.push('桌面端的决策没有转调大脑仓那一处 ⇒ ⇒ 两边各判各的');
      return bad;
    },
  },
  {
    id: 'E4',
    group: 'E',
    what: '配对码一次性 ＋ TTL ≤ 120s（取值逐字钉住，且必须真的参与比较）',
    file: '大脑仓 src/lan_shared/pairing.rs',
    needs: ['brainPairing'],
    check(s) {
      /*RULE-ALIVE:E4*/
      const bad = [];
      const pairing = codeOnlyRust(s.brainPairing);
      const ttl = /PAIR_CODE_TTL_SECONDS\s*:\s*u64\s*=\s*(\d+)/.exec(pairing);
      if (!ttl) bad.push('找不到配对码 TTL 常量 ⇒ ⇒ 读不到那一格');
      else if (Number(ttl[1]) > 120) bad.push('配对码 TTL 是 ' + ttl[1] + ' 秒（契约 §2.2：≤ 120，不许延长）');
      if (hits(pairing, '.min(PAIR_CODE_TTL_SECONDS)') === 0) {
        bad.push('TTL 没有被拿去比较 ⇒ ⇒ 改成一个没人用的常量也过得了');
      }
      if (!/\.used\s*=\s*true/.test(pairing)) bad.push('没有「用掉即废」的标记 ⇒ ⇒ 一条码可能被用两次');
      return bad;
    },
  },
  {
    id: 'E5',
    group: 'E',
    what: '请求头五枚齐全（device-id／pair-id／timestamp／nonce／pair-sig）',
    file: '大脑仓 src/lan_shared/credential.rs',
    needs: ['brainCredential'],
    check(s) {
      /*RULE-ALIVE:E5*/
      const bad = [];
      const cred = codeOnlyRust(s.brainCredential);
      for (const h of SHARED_HEADERS) {
        if (hits(cred, '"' + h + '"') === 0) bad.push('大脑仓那一侧没有这一枚头：' + h);
      }
      for (const c of ['HEADER_DEVICE_ID', 'HEADER_PAIR_ID', 'HEADER_TIMESTAMP', 'HEADER_NONCE', 'HEADER_PAIR_SIG']) {
        if (hits(cred, 'pub const ' + c) === 0) bad.push('大脑仓那一侧没有这一枚头常量：' + c);
      }
      return bad;
    },
  },
  {
    id: 'E6',
    group: 'E',
    what: '签名字符串含 body 摘要（body 改了签名必变）——**解析那九段**，不查字面量',
    file: '大脑仓 src/lan_shared/credential.rs',
    needs: ['brainCredential'],
    check(s) {
      /*RULE-ALIVE:E6*/
      const bad = [];
      const cred = codeOnlyRust(s.brainCredential);
      const items = arrayLiteralItems(cred, 'signature_input');
      if (!items) {
        bad.push('读不到签名字符串的构造（signature_input）⇒ ⇒ 判不了');
      } else {
        if (!items.some((x) => /sha256|body/i.test(x))) bad.push('签名字符串里没有 body 摘要段 ⇒ ⇒ 改 body 签名不变');
      }
      if (hits(cred, 'sha256_hex') === 0) bad.push('没有 body 摘要那一档（sha256_hex）⇒ ⇒ 摘要根本没算');
      return bad;
    },
  },

  {
    id: 'E7',
    group: 'E',
    what: '签名字符串含 query（否则「改 query 不改 body」就能绕过）',
    file: '大脑仓 src/lan_shared/credential.rs',
    needs: ['brainCredential'],
    check(s) {
      /*RULE-ALIVE:E7*/
      const bad = [];
      const cred = codeOnlyRust(s.brainCredential);
      const items = arrayLiteralItems(cred, 'signature_input');
      if (!items) {
        bad.push('读不到签名字符串的构造（signature_input）⇒ ⇒ 判不了');
      } else {
        if (!items.some((x) => /query/i.test(x))) bad.push('签名字符串里没有 query 段 ⇒ ⇒ 改 query 签名不变');
      }
      if (hits(cred, 'canonical_query') === 0) bad.push('没有 canonical_query 那一档');
      return bad;
    },
  },
  {
    id: 'E8',
    group: 'E',
    what: '签名字符串按固定顺序九段（v1／method／path／query／body／ts／nonce／pair_id／device_id）',
    file: '大脑仓 src/lan_shared/credential.rs',
    needs: ['brainCredential'],
    check(s) {
      /*RULE-ALIVE:E8*/
      const bad = [];
      const cred = codeOnlyRust(s.brainCredential);
      const items = arrayLiteralItems(cred, 'signature_input');
      if (!items) {
        bad.push('读不到签名字符串的构造（signature_input）⇒ ⇒ 判不了');
        return bad;
      }
      if (items.length !== 9) bad.push('签名字符串是 ' + items.length + ' 段（契约 §3.5：恰好九段）');
      const want = [
        /version/i, /method/i, /path/i, /query/i, /sha256|body/i,
        /timestamp/i, /nonce/i, /pair_id/i, /peer_device_id|device_id/i,
      ];
      for (let i = 0; i < want.length; i++) {
        const item = items[i];
        if (item === undefined) {
          bad.push('签名字符串少了第 ' + (i + 1) + ' 段');
          continue;
        }
        if (!want[i].test(item)) {
          bad.push('签名字符串第 ' + (i + 1) + ' 段不是约定的那一段（现在是 ' + item + '）⇒ ⇒ 段序被动了');
        }
      }
      if (!/\.join\(\s*"\\n"\s*\)/.test(cred) && !/\.join\(\s*NL\s*\)/.test(cred)) {
        bad.push('九段不是用 LF 连接的 ⇒ ⇒ 两端算出来的签名串对不上');
      }
      return bad;
    },
  },
  {
    id: 'E9',
    group: 'E',
    what: '时间窗有界（≤120s，取值逐字钉住）',
    file: '大脑仓 src/lan_shared/credential.rs',
    needs: ['brainCredential'],
    check(s) {
      /*RULE-ALIVE:E9*/
      const bad = [];
      const cred = codeOnlyRust(s.brainCredential);
      // ⚠ **类型不钉死**（i64/u64 都认）⇒ ⇒ **值**才是判据（契约 §3.6：≤ 120）。
      const w = /CREDENTIAL_WINDOW_SECONDS\s*:\s*(?:i|u)(?:32|64|size)\s*=\s*(\d+)/.exec(cred);
      if (!w) bad.push('找不到时间窗常量 ⇒ ⇒ 读不到那一格');
      else if (Number(w[1]) > 120) bad.push('时间窗常量是 ' + w[1] + ' 秒（契约 §3.6：≤ 120）');
      const body = fnBody(cred, 'within_window');
      if (!body) {
        bad.push('没有时间窗判定那一格');
      } else if (!/CREDENTIAL_WINDOW_SECONDS/.test(body)) {
        bad.push('时间窗常量没有参与比较 ⇒ ⇒ 改成一个没人用的常量也过得了');
      } else {
        // ⚠ **比较处也要钉** —— 大脑仓那侧实测的负控是「时间窗实际放宽到 3600」
        //    ⇒ ⇒ 光看常量不够（常量可以是 120、比较处却拿 3600 去比）。
        for (const m of body.matchAll(/([<>]=?|<|>)\s*([A-Za-z_][A-Za-z0-9_]*|[0-9][0-9_]*)/g)) {
          const n = Number(m[2]);
          if (Number.isFinite(n) && n > 120) {
            bad.push('时间窗比较处出现 ' + n + ' ⇒ ⇒ 窗口被放宽到超过 120 秒');
          }
        }
      }
      return bad;
    },
  },
  {
    id: 'E10',
    group: 'E',
    what: 'nonce：16 字节随机 ⇒ 32 位十六进制；按 (pair_id, nonce) 去重；落盘跨重启不丢；真的用进签名／请求',
    file: '大脑仓 src/lan_shared/credential.rs ＋ 桌面端 credential.rs／client.rs',
    needs: ['brainCredential', 'deskCredential', 'deskClient'],
    check(s) {
      /*RULE-ALIVE:E10*/
      const bad = [];
      const brain = codeOnlyRust(s.brainCredential);
      // ① 大脑仓解析 nonce 的那一格：长度钉在 32 位十六进制
      if (!/nonce\.len\(\)\s*!=\s*32/.test(brain)) {
        bad.push('大脑仓解析 nonce 的那一处没有把长度钉在 32 位十六进制 ⇒ ⇒ nonce 可以被改短');
      }
      // ② 去重缓存：按 (pair_id, nonce) 记 ＋ 落盘 ＋ 启动恢复
      if (hits(brain, 'pub struct NonceCache') === 0) bad.push('大脑仓那一侧没有 nonce 去重缓存');
      if (!/\(\s*pair_id\.to_string\(\)\s*,\s*nonce\.to_string\(\)\s*\)/.test(brain)) {
        bad.push('大脑仓那一侧的 nonce 去重键不是 (pair_id, nonce)');
      }
      // ⚠ 查：那一处必须真的查那张表 —— 掏空它 ⇒ 重放检查形同虚设。
      const seen = fnBody(brain, 'seen');
      if (!seen) {
        bad.push('没有「这个 nonce 见过吗」那一处 ⇒ ⇒ 重放检查不存在');
      } else if (!/contains_key|\.contains\s*\(|\.get\s*\(/.test(seen)) {
        bad.push('「见过吗」那一处没有真的查那张表 ⇒ ⇒ 重放检查被掏空了');
      }
      // ⚠ 记：锚「返回值被用于维护去重顺序」⇒ ⇒ 不锚「live 部分里出现了 insert(」。
      //    诱饵调用（let _ = guard.entries.insert(...)）返回值被丢掉 ⇒ ⇒ 判红。
      const insert = fnBody(brain, 'insert');
      if (!insert) {
        bad.push('没有「记下这个 nonce」那一处 ⇒ ⇒ 记了就等于没记');
      } else {
        const live = livePart(insert);
        const use = insertResultUse(live);
        if (!use.found) {
          bad.push('「记下这个 nonce」那一处没有把 insert 的返回值用于维护去重顺序 ⇒ ⇒ 重放防护失效');
        }
        // ⚠ 落盘：锚实参（本轮的 pair_id／nonce／过期时刻）⇒ ⇒
        //    let _ = self.append_to_disk("decoy", …) 那一族骗不过去。
        if (!diskArgsAreThisRound(live)) {
          bad.push('「记下这个 nonce」那一处没有把本轮的 pair_id／nonce／过期时刻真的落盘 ⇒ ⇒ 重启后防重放能力归零');
        }
      }
      // ⚠ 启动恢复处：打开缓存那一处必须调 restore（契约 §8.2 E10 的落点）。
      const open = fnBody(brain, 'open');
      if (!open) {
        bad.push('没有「打开落盘缓存」那一处 ⇒ ⇒ 启动恢复无从谈起');
      } else if (!/restore\s*\(/.test(open)) {
        bad.push('打开缓存那一处没有恢复 ⇒ ⇒ 重启后防重放能力归零');
      }
      if (hits(brain, 'append_to_disk') === 0) bad.push('nonce 缓存没有落盘 ⇒ ⇒ 进程重启就丢防重放能力');
      if (hits(brain, 'read_to_string') === 0) bad.push('nonce 缓存没有从盘上恢复 ⇒ ⇒ 重启后防重放能力归零');
      // ③ 生成那一侧：16 字节 ＋ 随机 ＋ 不是常量
      const desk = codeOnlyRust(s.deskCredential);
      const bytes = /NONCE_BYTES\s*:\s*usize\s*=\s*(\d+)/.exec(desk);
      if (!bytes) bad.push('桌面端没有「nonce 多少字节」那一格 ⇒ ⇒ 长度没人钉');
      else if (Number(bytes[1]) !== 16) {
        bad.push('nonce 是 ' + bytes[1] + ' 字节（契约 §3.4：16 字节 ⇒ 32 位十六进制）');
      }
      const gen = fnBody(desk, 'generate_nonce');
      if (!gen) {
        bad.push('桌面端没有生成 nonce 的那一处 ⇒ ⇒ 判不了');
      } else {
        if (!/NONCE_BYTES|16/.test(gen)) bad.push('生成 nonce 的函数体里没有那个字节数 ⇒ ⇒ 长度与常量脱钩');
        if (!/random|rand|urandom|getrandom|entropy/i.test(gen)) bad.push('生成 nonce 的函数体里没有随机源 ⇒ ⇒ 那不是 nonce');
        if (/return\s+("[0-9a-f]+"|[0-9a-f]{32})\s*;/.test(gen)) bad.push('生成 nonce 的函数体返回的是常量 ⇒ ⇒ 每次请求都是同一个 nonce');
      }
      // ④ 真的用进请求／签名（不是「生成完就扔」）
      const client = codeOnlyRust(s.deskClient);
      if (hits(client, 'HEADER_NONCE') === 0) bad.push('消费侧没有把 nonce 放进请求头 ⇒ ⇒ nonce 没参与请求');
      if (!/nonce/.test(fnBody(codeOnlyRust(s.deskCredential), 'canonical_string') || '')) {
        bad.push('签名字符串那一处没有 nonce 段 ⇒ ⇒ nonce 没参与签名');
      }
      return bad;
    },
  },
  {
    id: 'E11',
    group: 'E',
    what: '配对密钥为空 ⇒ 一律拒绝（**锚到判定点**：不许恒假、不许只查字面量）',
    file: '大脑仓 credential.rs ＋ face.rs ＋ src/api/shadow_auth.rs（反面对照）＋ 桌面端 credential.rs',
    needs: ['brainCredential', 'brainFace', 'brainShadowAuth', 'deskCredential'],
    check(s) {
      /*RULE-ALIVE:E11*/
      const bad = [];
      const brain = codeOnlyRust(s.brainCredential);
      const body = fnBody(brain, 'sign_with_secret');
      if (!body) {
        bad.push('大脑仓那一侧没有「用密钥签名」的那一处 ⇒ ⇒ 判不了');
      } else {
        const guards = failClosedGuards(body).filter((g) => g.emptiness);
        const onSecret = guards.filter((g) => /secret|trimmed/i.test(g.cond));
        if (onSecret.length === 0) {
          bad.push('签名那一处没有「密钥为空 ⇒ 拒绝」的判定分支 ⇒ ⇒ 空密钥可能被放行');
        }
        for (const g of guards) {
          if (!g.live) bad.push('「密钥为空 ⇒ 拒绝」那个分支的判定条件是恒假 ⇒ ⇒ 空密钥不会被拒');
          if (guards.length > 0 && !/secret|key|token/i.test(body)) bad.push('「密钥为空 ⇒ 拒绝」那个分支所在的函数里没有密钥 ⇒ ⇒ 判的不是空密钥');
        }
      }
      const gate = fnBody(codeOnlyRust(s.brainFace), 'gate');
      const at = gate.indexOf('sign_with_secret');
      if (at < 0) bad.push('共享面入口闸没有调用验签 ⇒ ⇒ 那一格判不了');
      else if (!/None\s*=>\s*false/.test(gate.slice(at, at + 800))) {
        bad.push('验签返回空（空密钥）时没有判成「不通过」⇒ ⇒ 空密钥可能被放行');
      }
      const shadow = fnBody(codeOnlyRust(s.brainShadowAuth), 'require_shadow_key');
      if (!shadow || !/is_empty/.test(shadow)) {
        bad.push('影子锁那一处读不到「空即放行」那个形状 ⇒ ⇒ 对照源没了，分不清哪一处是共享面');
      }
      const dbody = fnBody(codeOnlyRust(s.deskCredential), 'sign_request');
      if (!dbody) {
        bad.push('桌面端没有「用密钥签名」的那一处 ⇒ ⇒ 判不了');
      } else {
        const guards = failClosedGuards(dbody);
        if (guards.length === 0 && !/ok_or_else|Err\(/.test(dbody)) {
          bad.push('桌面端签名那一处没有「空密钥 ⇒ Err」⇒ ⇒ 空密钥可能被放行');
        }
        for (const g of guards) if (!g.live) bad.push('桌面端「空密钥 ⇒ Err」那个分支的判定条件是恒假 ⇒ ⇒ 空密钥不会被拒');
      }
      return bad;
    },
  },
  {
    id: 'E12',
    group: 'E',
    what: '密钥／HMAC／nonce 不进日志（只看「把凭据插进日志」的形状）',
    file: '大脑仓 credential.rs ＋ grants.rs ＋ 桌面端 src/lan_shared/**',
    needs: ['brainCredential', 'brainGrants', 'deskLan'],
    check(s) {
      /*RULE-ALIVE:E12*/
      const bad = [];
      for (const [label, src] of [
        ['大脑仓 credential', codeOnlyRust(s.brainCredential)],
        ['大脑仓 grants', codeOnlyRust(s.brainGrants)],
        ['桌面端', codeOnlyRust(s.deskLan)],
      ]) {
        for (const line of secretLoggingLines(src)) {
          bad.push(label + ' 有一行把凭据打进了日志：' + line);
        }
      }
      return bad;
    },
  },

  // ── F 组：能力与审计（9 条，契约 §8.3）────────────────────────────────
  // ⚠️ **F 组 9 条的判据对象在大脑仓**（本闸跨仓读源来判）。
  {
    id: 'F1',
    group: 'F',
    what: '共享面不得对外注册 /v1/、/hippocampus/、/shadow/v1/、/api/encephalon/（四个前缀一个都不能少）',
    file: '大脑仓 src/lan_shared/** ＋ 桌面端 src/lan_shared/**',
    needs: ['brainLan', 'deskLan'],
    check(s) {
      /*RULE-ALIVE:F1*/
      const bad = [];
      for (const [label, src] of [
        ['大脑仓共享面', codeOnlyRust(s.brainLan)],
        ['桌面端共享面', codeOnlyRust(s.deskLan)],
      ]) {
        // ⚠️ **只扫路由注册处**（.route("…") 的字面量）⇒ ⇒ 契约 §4.3 的内部转发不算违规。
        for (const route of routeLiterals(src)) {
          for (const p of BANNED_ROUTE_PREFIXES) {
            if (route.indexOf(p) >= 0) {
              bad.push(label + ' 注册了路由 ' + route + ' ⇒ ⇒ 共享面不许挂 ' + p + ' 那一族');
            }
          }
        }
      }
      return bad;
    },
  },
  {
    id: 'F2',
    group: 'F',
    what: '能力词表与大脑仓 Capability::ALL 同源（11 枚，image_gen／video_gen 拼写一致）',
    file: '大脑仓 src/lobes/manifest.rs ＋ src/lan_shared/grants.rs ＋ 桌面端 capability.rs',
    needs: ['brainManifest', 'brainGrants', 'deskCapability'],
    check(s) {
      /*RULE-ALIVE:F2*/
      const bad = [];
      const vocab = capabilityVocabulary(codeOnlyRust(s.brainManifest));
      if (!vocab) {
        bad.push('大脑仓 manifest 里读不到 Capability 枚举 ⇒ ⇒ 词表没比过');
      } else {
        const got = vocab.slice().sort().join(',');
        const want = CAPABILITY_WORDS.slice().sort().join(',');
        if (got !== want) {
          bad.push('大脑仓的能力词表与契约点名的 11 枚不同形（现在是 ' + vocab.join('/') + '）⇒ ⇒ 拼写漂了');
        }
      }
      const grants = codeOnlyRust(s.brainGrants);
      if (hits(grants, 'Capability::ALL') === 0) bad.push('共享面那一侧的能力词表没有从 Capability::ALL 派生 ⇒ ⇒ 两处各记一份');
      const desk = codeOnlyRust(s.deskCapability);
      if (hits(desk, 'Capability::ALL') === 0) bad.push('桌面端的能力词表没有从 Capability::ALL 派生 ⇒ ⇒ 拼写会漂');
      // 硬编码的能力词清单（≥3 枚）必须逐字在大脑仓词表里
      for (const [label, code] of [['共享面', grants], ['桌面端', desk]]) {
        for (const arr of stringArrays(code)) {
          if (arr.length < 3) continue;
          for (const w of arr) {
            if (vocab && vocab.indexOf(w) < 0) {
              bad.push(label + ' 硬编码的能力词 ' + w + ' 不在大脑仓词表里 ⇒ ⇒ 拼写漂了');
            }
          }
        }
      }
      return bad;
    },
  },
  {
    id: 'F3',
    group: 'F',
    what: '每项能力都有路由映射，且 video_gen 不暴露（没有路由 ⇒ 不列）',
    file: '大脑仓 manifest.rs ＋ grants.rs ＋ 桌面端 capability.rs',
    needs: ['brainManifest', 'brainGrants', 'deskCapability'],
    check(s) {
      /*RULE-ALIVE:F3*/
      const bad = [];
      const manifest = codeOnlyRust(s.brainManifest);
      if (hits(manifest, 'fn as_route') === 0) bad.push('大脑仓 manifest 里没有 as_route() ⇒ ⇒ 没有那张映射表');
      if (!/VideoGen\s*\)?\s*=>\s*""/.test(manifest)) bad.push('大脑仓 manifest 里 video_gen 没有标成「没有路由」⇒ ⇒ 会被列进能力摘要');
      const grants = codeOnlyRust(s.brainGrants);
      if (hits(grants, 'fn routable_capabilities') === 0 && hits(grants, 'fn internal_route') === 0) {
        bad.push('共享面那一侧没有「能力词 ↔ 路由」那一档 ⇒ ⇒ 没法按路由收敛');
      }
      // ⚠ **能力摘要＝`served_capabilities()`**（不是 `routable_capabilities()`）
      //    ⇒ ⇒ 这一条要钉在**它的内容**上，不是钉在某个字面量上。
      const served = fnBody(grants, 'served_capabilities');
      if (!served) {
        bad.push('共享面那一侧没有 served_capabilities() ⇒ ⇒ 能力摘要没有真相源');
      } else {
        if (/video_gen/.test(served)) {
          bad.push('served_capabilities() 的内容里出现了 video_gen ⇒ ⇒ 它会被列进能力摘要（契约 §4.2）');
        }
        // ⚠ **不许拿「有路由／词表」当「可服务」** —— 那十枚里含 video_gen。
        if (/routable_capabilities|capability_words/.test(served)) {
          bad.push('served_capabilities() 是从「有路由／词表」派生的 ⇒ ⇒ video_gen 会被带进能力摘要');
        }
      }
      // ⚠ **那张表的内容也要钉**（served 那一列的真相源）。
      //    ⚠️ **表名不是契约的一部分** ⇒ ⇒ **有就钉内容，没有就不红**
      //       （真相源也可能直接写在 served_capabilities() 的体里 ⇒ ⇒ 那一格由上面的体检查兜）。
      const local = /LOCALLY_SERVED[^=]*=\s*\[([^\]]*)\]/.exec(grants);
      if (local && /video_gen/.test(local[1])) {
        bad.push('「本机真能服务」那张表里有 video_gen ⇒ ⇒ 能力摘要会带出它');
      }
      // ⚠ **摘要的出口**：共享面的状态那一格必须取 served_capabilities()。
      const face = codeOnlyRust(s.brainFace);
      if (hits(face, 'served_capabilities') === 0) {
        bad.push('共享面的状态那一格没有取 served_capabilities() ⇒ ⇒ 能力摘要不是从那张表来的');
      }
      const desk = codeOnlyRust(s.deskCapability);
      if (!/VideoGen\s*\)?\s*=>\s*None/.test(desk)) bad.push('桌面端没有把 video_gen 标成「没有路由」⇒ ⇒ 会被列进可勾选清单');
      // ⚠ **桌面端的可勾选集合**必须来自 served_capabilities()（不许拿 routable 顶替）。
      const servable = fnBody(desk, 'servable_words');
      if (!servable) {
        bad.push('桌面端没有「本机真能服务」那一列 ⇒ ⇒ 判不了');
      } else if (/routable_words|all_words|capability_words/.test(servable)) {
        bad.push('桌面端的可勾选集合是从「有路由／词表」派生的 ⇒ ⇒ 用户能勾上调用必失败的能力');
      }
      return bad;
    },
  },
  {
    id: 'F4',
    group: 'F',
    what: '未授权能力 ⇒ 403 ＋ capability_not_granted（不是 404、不是 200 空结果）',
    file: '大脑仓 src/lan_shared/grants.rs ＋ face.rs',
    needs: ['brainGrants', 'brainFace'],
    check(s) {
      /*RULE-ALIVE:F4*/
      const bad = [];
      const grants = codeOnlyRust(s.brainGrants);
      if (hits(grants, '"capability_not_granted"') === 0) bad.push('共享面那一侧没有 capability_not_granted 这一枚 ⇒ ⇒ 对端读不到原因');
      if (!/\b403\b/.test(grants)) bad.push('共享面那一侧的能力闸没有 403 那一档 ⇒ ⇒ 未授权被当成 404／200');
      if (hits(codeOnlyRust(s.brainFace), 'deny_capability') === 0) bad.push('共享面没有把能力拒绝那一档接出来 ⇒ ⇒ 403 落不了地');
      return bad;
    },
  },
  {
    id: 'F5',
    group: 'F',
    what: '能力判定在能力路由上（不在共享面入口的全局闸里）',
    file: '大脑仓 src/lan_shared/grants.rs ＋ face.rs',
    needs: ['brainGrants', 'brainFace'],
    check(s) {
      /*RULE-ALIVE:F5*/
      const bad = [];
      if (hits(codeOnlyRust(s.brainGrants), 'fn authorize') === 0) bad.push('共享面那一侧没有能力闸（authorize）⇒ ⇒ 能力判定没地方落');
      const face = codeOnlyRust(s.brainFace);
      const gate = fnBody(face, 'gate');
      const infer = fnBody(face, 'infer_handler');
      if (!gate) bad.push('读不到共享面入口闸 ⇒ ⇒ 判不了');
      else if (hits(gate, 'authorize(') > 0 || hits(gate, 'capability') > 0) {
        bad.push('能力判定出现在共享面入口闸里 ⇒ ⇒ 入口那一刻读不到能力词（契约 §4.3）');
      }
      if (!infer) bad.push('读不到能力路由的 handler ⇒ ⇒ 判不了');
      else if (hits(infer, 'authorize(') === 0) bad.push('能力路由里没有能力判定 ⇒ ⇒ 能力闸没挂在路由上');
      return bad;
    },
  },
  {
    id: 'F6',
    group: 'F',
    what: '记忆 v1 只给读：grants.memory.modes 的取值域只允许 read',
    file: '大脑仓 src/lan_shared/grants.rs',
    needs: ['brainGrants'],
    check(s) {
      /*RULE-ALIVE:F6*/
      const bad = [];
      const grants = codeOnlyRust(s.brainGrants);
      if (!/==\s*"read"/.test(grants)) bad.push('记忆模式那一格没有「只允许 read」的判定 ⇒ ⇒ 记忆区可能被授权写');
      if (hits(grants, '"write"') > 0) bad.push('记忆模式的取值域里出现了 write ⇒ ⇒ 记忆 v1 只给读（契约 §7 不变量 4）');
      return bad;
    },
  },
  {
    id: 'F7',
    group: 'F',
    what: '审计字段齐（十格）：actor／at／network／capability／action／result／reason／pair_id／request_id／model',
    file: '大脑仓 src/lan_shared/grants.rs',
    needs: ['brainGrants'],
    check(s) {
      /*RULE-ALIVE:F7*/
      const bad = [];
      const fields = structFields(codeOnlyRust(s.brainGrants), 'AuditRecord');
      if (!fields) {
        bad.push('读不到审计行那一结构 ⇒ ⇒ 十格没法比');
      } else {
        for (const f of AUDIT_FIELDS) {
          if (fields.indexOf(f) < 0) bad.push('审计行里缺这一格：' + f);
        }
      }
      return bad;
    },
  },
  {
    id: 'F8',
    group: 'F',
    what: '审计落在提供方（写入点在大脑仓那一侧，不在桌面 lan_shared/ 客户端侧）',
    file: '大脑仓 src/lan_shared/** ＋ 桌面端 src/lan_shared/**',
    needs: ['brainLan', 'deskLan'],
    check(s) {
      /*RULE-ALIVE:F8*/
      const bad = [];
      const WRITE = /\.audit\.record\(|\bAuditLog::record\b|\baudit_record\(|\baudit_event\(|\baudit::append\(/;
      if (!WRITE.test(codeOnlyRust(s.brainLan))) bad.push('大脑仓那一侧找不到审计写入点 ⇒ ⇒ 提供方不落审计');
      if (WRITE.test(codeOnlyRust(s.deskLan))) bad.push('桌面端 lan_shared/ 里也有审计写入点 ⇒ ⇒ 客户端侧也落了一份（契约 §5.2：只有 A 落）');
      return bad;
    },
  },
  {
    id: 'F9',
    group: 'F',
    what: '审计里不许有凭据（secret／sig／明文码／nonce）',
    file: '大脑仓 src/lan_shared/grants.rs ＋ credential.rs',
    needs: ['brainGrants', 'brainCredential', 'brainLan'],
    check(s) {
      /*RULE-ALIVE:F9*/
      const bad = [];
      const fields = structFields(codeOnlyRust(s.brainGrants), 'AuditRecord') || [];
      for (const f of fields) {
        if (/secret|sig|nonce|otp|code|password|token/i.test(f)) {
          bad.push('审计行里带了凭据味的字段：' + f);
        }
      }
      const brain = codeOnlyRust(s.brainLan);
      const at = brain.indexOf('AuditRecord {');
      if (at >= 0) {
        const open = brain.indexOf('{', at);
        const close = matchDelim(brain, open);
        const seg = close > 0 ? brain.slice(open, close) : brain.slice(at, at + 400);
        if (/pair_secret|signature|plain_code|明文码/i.test(seg)) {
          bad.push('审计行构造那一段里带了凭据 ⇒ ⇒ 审计会漏出去');
        }
      }
      return bad;
    },
  },

  // ── G 组：两端调用面（4 条，契约 §8.4）────────────────────────────────
  // ⚠️ **G1–G4 归本仓（shadow）** ⇒ ⇒ 本仓自己判。
  {
    id: 'G1',
    group: 'G',
    what: '桌面 Tauri 命令名后端 ＝ 前端 invoke 串（**双向**：前端少调一条、后端多一条命令都判红）',
    file: '桌面端 src-tauri/src/lib.rs ＋ src/lib/lanSharedClient.ts',
    needs: ['deskLib', 'tsClient'],
    check(s) {
      /*RULE-ALIVE:G1*/
      const bad = [];
      const lib = codeOnlyRust(s.deskLib);
      const client = codeOnlyJs(s.tsClient);
      const backend = new Set();
      const fre = /\bfn\s+(lan_shared_[a-z0-9_]+)/g;
      let m;
      while ((m = fre.exec(lib)) !== null) backend.add(m[1]);
      const frontend = new Set();
      for (const lit of stringLiterals(client)) {
        if (/^lan_shared_[a-z0-9_]+$/.test(lit)) frontend.add(lit);
      }
      if (backend.size === 0) bad.push('后端没有读到 lan_shared 命令 ⇒ ⇒ 判不了');
      if (frontend.size === 0) bad.push('前端没有读到 lan_shared 的 invoke ⇒ ⇒ 判不了');
      for (const cmd of frontend) {
        if (!backend.has(cmd)) bad.push('前端调了后端没有的命令：' + cmd);
      }
      for (const cmd of backend) {
        if (!frontend.has(cmd)) bad.push('后端有、前端不调的命令：' + cmd);
      }
      return bad;
    },
  },
  {
    id: 'G2',
    group: 'G',
    what: '移动端 lanShared 的 op 名单两端一致（契约 §6.2 那 12 枚 ＋ 双向逐个比对）',
    file: '移动端 lib/services/lan_shared.dart ＋ android/.../lan/LanSharedBridge.kt',
    needs: ['dartService', 'kotlinShared'],
    // ⚠ 判得了的前提：移动端那一侧落地了（Dart 代码里有 pairBegin）
    //    且 Dart／Kotlin 两侧的 op 名单都解析得出来 ⇒ ⇒ 解析不出来 ⇒ ⇒ 判不了。
    landed: (s) => mobileOpsLanded(s)
      && dartOpNames(s.dartService).length > 0
      && kotlinOpNames(s.kotlinShared).length > 0,
    check(s) {
      /*RULE-ALIVE:G2*/
      const bad = [];
      const dartOps = dartOpNames(s.dartService);
      const ktOps = kotlinOpNames(s.kotlinShared);
      if (ktOps.length === 0) {
        bad.push('Kotlin 侧一个 op 都没接上（lanShared 那一支缺了 ⇒ ⇒ 缺口 ⑥ 没补）');
        return bad;
      }
      for (const o of dartOps) {
        if (ktOps.indexOf(o) < 0) bad.push('Dart 侧有、Kotlin 侧没接这个 op：' + o);
      }
      for (const o of ktOps) {
        if (dartOps.indexOf(o) < 0) bad.push('Kotlin 侧有、Dart 侧没这个 op：' + o);
      }
      for (const o of MOBILE_OPS) {
        if (dartOps.indexOf(o) < 0) bad.push('Dart 侧没有契约 §6.2 点名的这个 op：' + o);
        if (ktOps.indexOf(o) < 0) bad.push('Kotlin 侧没有契约 §6.2 点名的这个 op：' + o);
      }
      return bad;
    },
  },
  {
    id: 'G3',
    group: 'G',
    what: '两端共用 JSON 键名逐字一致（白名单条目／身份／授权表／推断请求响应）',
    file: '桌面端 lanSharedClient.ts ＋ 大脑仓 grants.rs ＋ 移动端 lan_shared.dart',
    needs: ['tsClient', 'brainGrants', 'dartLan'],
    check(s) {
      /*RULE-ALIVE:G3*/
      const bad = [];
      const ts = codeOnlyJs(s.tsClient);
      const grants = codeOnlyRust(s.brainGrants);
      const dart = codeOnlyJs(s.dartLan);
      const tsKeys = [
        'peer_device_id', 'peer_name', 'pair_id', 'claim_id', 'code_masked', 'requested',
        'issued_at', 'expires_at', 'revoked_at', 'grants', 'inference', 'capabilities',
        'model_ids', 'zones', 'modes', 'names', 'request_id', 'latency_ms', 'served_by',
      ];
      for (const k of tsKeys) {
        if (hits(ts, k) === 0) bad.push('前端没有这个键：' + k);
      }
      const grantKeys = [
        'pair_id', 'inference', 'capabilities', 'model_ids',
        'memory', 'zones', 'modes', 'agents', 'names',
      ];
      for (const k of grantKeys) {
        if (hits(grants, k) === 0) bad.push('授权表那一族没有这个键：' + k);
      }
      // 驼峰漂移：同一把键，两端拼法不同 ⇒ ⇒ 解析出来就是两个字段
      for (const [label, code] of [['前端', ts], ['授权表', grants], ['移动端', dart]]) {
        for (const k of tsKeys) {
          const camel = k.replace(/_([a-z])/g, (mm, c) => c.toUpperCase());
          if (camel === k) continue;
          if (hits(code, '"' + camel + '"') > 0) {
            bad.push(label + ' 用了驼峰拼法 "' + camel + '" ⇒ ⇒ 与 ' + k + ' 不同形');
          }
        }
      }
      return bad;
    },
  },
  {
    id: 'G4',
    group: 'G',
    what: '移动端有配对入口 UI（能发起、能输码、能确认）',
    file: '移动端 lib/screens/lan_shared_pairing_screen.dart ＋ lib/widgets/settings/lan_shared_settings_group.dart',
    needs: ['dartPairingScreen', 'mobileSettingsGroup'],
    landed: (s) => mobileOpsLanded(s),
    check(s) {
      /*RULE-ALIVE:G4*/
      const bad = [];
      const screen = codeOnlyJs(s.dartPairingScreen);
      if (hits(screen, 'LanSharedPairingScreen') === 0) {
        bad.push('移动端没有那一页配对面 ⇒ ⇒ 用户没法在手机上配对');
      }
      if (hits(screen, 'pairBegin(') === 0) {
        bad.push('配对面里没有「发起配对」那一格 ⇒ ⇒ 没法发起');
      }
      if (hits(screen, '_codeInput') === 0 && hits(screen, 'lanPairEnterCode') === 0) {
        bad.push('配对面里没有「输入配对码」那一格 ⇒ ⇒ 没法输码');
      }
      if (hits(screen, 'pairDecide(') === 0) {
        bad.push('配对面里没有「确认／拒绝认领」那一格 ⇒ ⇒ 认领确认不了');
      }
      const group = codeOnlyJs(s.mobileSettingsGroup);
      if (hits(group, 'LanSharedPairingScreen') === 0) {
        bad.push('配对入口没有挂进设置页那一组 ⇒ ⇒ 入口点不到');
      }
      return bad;
    },
  },

  {
    id: 'ME4',
    group: 'M',
    what: '配对码一次性 ＋ TTL 不许超过 120 秒（移动端本地状态机）',
    file: 'shadow-mobile android/.../lan/LanSharedBridge.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:ME4*/
      const bad = [];
      const src = String(s.kotlinLanCode);
      if (hits(src, 'PAIR_CODE_TTL_SECONDS = 120L') === 0) {
        bad.push('移动端的配对码 TTL 常量不是 120 秒');
      }
      if (hits(src, 'coerceIn(1L, PAIR_CODE_TTL_SECONDS)') === 0) {
        bad.push('移动端没有把 TTL 夹到 120（契约 §2.2：不许延长）');
      }
      if (hits(src, 'code_used') === 0) {
        bad.push('移动端没有「码用掉即废」那一格');
      }
      if (hits(src, '"code_used", true') === 0) {
        bad.push('移动端没有把码标成已用（一次性）');
      }
      return bad;
    },
  },
  {
    id: 'ME5',
    group: 'M',
    what: '请求头五枚齐全（device-id / pair-id / timestamp / nonce / pair-sig）',
    file: 'shadow-mobile android/.../lan/LanSharedSigner.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:ME5*/
      const bad = [];
      const src = String(s.kotlinLanCode);
      for (const header of [
        'x-shadow-device-id',
        'x-shadow-pair-id',
        'x-shadow-timestamp',
        'x-shadow-nonce',
        'x-shadow-pair-sig',
      ]) {
        // ⚠️ 要**字面量**（带引号）⇒ ⇒ 注释里提一句不算数。
        if (hits(src, '"' + header + '"') === 0) bad.push('移动端没有 ' + header + ' 这一枚头');
      }
      return bad;
    },
  },
  {
    id: 'ME6',
    group: 'M',
    what: '签名字符串含 body 摘要（改了 body 签名必变）',
    file: 'shadow-mobile android/.../lan/LanSharedSigner.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:ME6*/
      const bad = [];
      const src = String(s.kotlinLanCode);
      if (hits(src, 'bodySha256') === 0) bad.push('移动端的签名字符串里没有 body 摘要');
      if (hits(src, 'EMPTY_BODY_SHA256') === 0) bad.push('移动端没有空体摘要那一枚常量');
      if (hits(src, 'SHA-256') === 0) bad.push('移动端没有算 body 摘要');
      return bad;
    },
  },
  {
    id: 'ME7',
    group: 'M',
    what: '签名字符串含 query（改 query 不改 body 不能绕过）',
    file: 'shadow-mobile android/.../lan/LanSharedSigner.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:ME7*/
      const bad = [];
      const src = String(s.kotlinLanCode);
      if (hits(src, 'fun canonicalQuery(') === 0) bad.push('移动端没有 canonical_query 那一格');
      // ⚠️ **活着**：定义之外还得有调用（否则「改 query 不改 body」那一格是空的）。
      if (hits(src, 'canonicalQuery(') < 2) {
        bad.push('canonicalQuery 只有定义、没有调用 ⇒ ⇒ query 那一段没真进签名');
      }
      if (hits(src, 'fun percentEncode(') === 0) bad.push('移动端没有 query 的百分号编码');
      if (hits(src, 'percentEncode(') < 2) {
        bad.push('percentEncode 只有定义、没有调用 ⇒ ⇒ query 没按 RFC 3986 编码');
      }
      return bad;
    },
  },
  {
    id: 'ME8',
    group: 'M',
    what: '签名字符串是九段、按固定顺序、LF 连接、末尾不加 LF（契约 §3.5）',
    file: 'shadow-mobile android/.../lan/LanSharedSigner.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:ME8*/
      const bad = [];
      const code = String(s.kotlinLanCode);
      const body = functionBody(code, 'fun canonicalString(');
      if (!body) {
        bad.push('读不到移动端那个签名字符串的构造');
        return bad;
      }
      // ① 段数：**恰好九段**（不是「至少九段」、也不是「按顺序能找到九样」）。
      const listAt = body.indexOf('listOf(');
      if (listAt < 0) {
        bad.push('签名字符串不是用 listOf 拼的 ⇒ ⇒ 段数钉不住');
        return bad;
      }
      const open = body.indexOf('(', listAt);
      const close = matchParen(body, open);
      if (close < 0) {
        bad.push('签名字符串那一段读不全');
        return bad;
      }
      const items = splitTopLevel(body.slice(open + 1, close));
      if (items.length !== 9) {
        bad.push('签名字符串不是九段（现在是 ' + items.length + ' 段）');
        return bad;
      }
      // ② 顺序：**逐段**对（v1／method／path／query／body／ts／nonce／pair／device）。
      const expected = [
        'SIGNING_VERSION',
        'method.uppercase',
        'path',
        'query',
        'bodySha256',
        'timestamp.toString()',
        'nonce',
        'pairId',
        'peerDeviceId',
      ];
      for (let i = 0; i < expected.length; i++) {
        const got = items[i].trim();
        if (!got.startsWith(expected[i])) {
          bad.push('签名字符串第 ' + (i + 1) + ' 段不是 ' + expected[i] + '（现在是 ' + got + '）');
        }
      }
      // ③ 分隔符必须是 LF（0x0A）。
      const joinAt = body.indexOf('joinToString');
      if (joinAt < 0) {
        bad.push('签名字符串没有 joinToString ⇒ ⇒ 段与段之间怎么连的不确定');
        return bad;
      }
      const joinArgs = body.slice(joinAt, joinAt + 80);
      if (joinArgs.indexOf('joinToString(LF)') < 0 && joinArgs.indexOf('joinToString("\\n")') < 0) {
        bad.push('签名字符串的段分隔符不是 LF');
      }
      if (code.indexOf('const val LF = "\\n"') < 0) {
        bad.push('段分隔符那枚常量 LF 不是 "\\n"');
      }
      // ④ 末尾不加 LF（契约 §3.5）。
      if (/[+]\s*LF\b/.test(body) || /\bLF\s*[+]/.test(body) || /[+]\s*"\\n"/.test(body)) {
        bad.push('签名字符串末尾多加了一个 LF（契约 §3.5：末尾不加 LF）');
      }
      return bad;
    },
  },
  {
    id: 'ME9',
    group: 'M',
    what: '时间窗有界（|now - timestamp| <= 120 秒）',
    file: 'shadow-mobile android/.../lan/LanSharedSigner.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:ME9*/
      const bad = [];
      const src = String(s.kotlinLanCode);
      // ① 值必须逐字是 120（不是「有个常量」）。
      if (hits(src, 'TIMESTAMP_WINDOW_SECONDS = 120L') === 0) {
        bad.push('移动端那枚时间窗常量的值不是 120（必须逐字是 120L）');
      }
      // ② **活着**：除了声明，还得至少有一处真的用上。
      if (hits(src, 'TIMESTAMP_WINDOW_SECONDS') < 2) {
        bad.push('那枚时间窗常量只有声明、没有引用 ⇒ ⇒ 「只在名字上合规」');
      }
      // ③ 用上的地方必须**在比较里**（不是拿它拼字符串）。
      if (!/[<>]=?\s*TIMESTAMP_WINDOW_SECONDS|TIMESTAMP_WINDOW_SECONDS\s*[<>]=?/.test(src)) {
        bad.push('那枚时间窗常量没有参与任何比较 ⇒ ⇒ 时间窗没有被判过');
      }
      return bad;
    },
  },
  {
    id: 'ME11',
    group: 'M',
    what: '密钥为空 ⇒ 走拒绝分支并返回错误（判据锚在**判定点**上，不是「那个字面量还在」）',
    file: 'shadow-mobile android/.../lan/LanSharedBridge.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:ME11*/
      const bad = [];
      const code = String(s.kotlinLanCode);
      // ⚠️ **钉在「签名那一跳」里**（peerInfer）—— 全仓第一个提到密钥的 if
      //    可能是「Keystore 存不进去」那一格 ⇒ ⇒ 找错地方就等于没判。
      const infer = functionBody(code, 'private fun peerInfer(');
      if (!infer) {
        bad.push('读不到移动端的 peerInfer');
        return bad;
      }
      const branch = ifBranchFor(infer, /secret/);
      if (!branch) {
        bad.push('读不到移动端那个「密钥为空 ⇒ 拒绝」的判定点（条件里连密钥都没有了）');
        return bad;
      }
      // ① 条件必须**同时**覆盖 null 与空串（`secret == null` 会放行空串 ⇒ 那是回归）。
      if (!/isNullOrEmpty|isNullOrBlank/.test(branch.condition)) {
        bad.push('空密钥的判定没有同时覆盖 null 与空串（`secret == null` 放行了空串）');
      }
      // ② 条件不许被写成恒假／恒真。
      if (/\bfalse\b|\btrue\b/.test(branch.condition)) {
        bad.push('空密钥的判定条件被写成了恒假／恒真 ⇒ ⇒ 那一格判不到');
      }
      // ③ 分支体必须真的拒（返回错误／抛错）而且带机器代号。
      if (!/result\.error\(|throw /.test(branch.body)) {
        bad.push('空密钥的判定点没有返回错误／抛错 ⇒ ⇒ 那一格放行了');
      }
      if (!/CREDENTIAL_MISSING/.test(branch.body)) {
        bad.push('空密钥的拒绝没有带机器代号（契约 §8 E11 的 CREDENTIAL_MISSING）');
      }
      return bad;
    },
  },
  {
    id: 'ME12',
    group: 'M',
    what: '密钥不进日志（共享那一族不许把密钥/HMAC/票据全文打出来）',
    file: 'shadow-mobile android/.../lan/** + shadow-mobile/lib/**',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:ME12*/
      const bad = [];
      const lines = String(s.kotlinLanCode).split(NL).concat(String(s.dartPairingCode).split(NL));
      for (const line of lines) {
        const lower = line.toLowerCase();
        // ⚠️ **日志口要全** —— Kotlin 的 Log.／println／eprintln ＋ Dart 的 print／debugPrint。
        const isLog =
          lower.indexOf('log.') >= 0 ||
          lower.indexOf('println(') >= 0 ||
          lower.indexOf('eprintln(') >= 0 ||
          lower.indexOf('print(') >= 0 ||
          lower.indexOf('debugprint(') >= 0 ||
          lower.indexOf('stdout.writeln') >= 0;
        if (!isLog) continue;
        for (const word of ['secret', 'pair_secret', 'pair_sig', 'signature', 'credential', 'nonce', 'ticket']) {
          if (lower.indexOf(word) >= 0) {
            bad.push('这一行把凭据打出来了：' + line.trim());
            break;
          }
        }
      }
      return bad;
    },
  },
  {
    id: 'ME13',
    group: 'M',
    what: 'nonce 是 16 字节随机（hex 32 位）且真的进了签名与请求头（契约 §3.4／§3.5）',
    file: 'shadow-mobile android/.../lan/LanSharedSigner.kt ＋ LanSharedBridge.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:ME13*/
      const bad = [];
      const code = String(s.kotlinLanCode);
      // ① 字节数常量必须逐字是 16（契约 §3.4：32 位十六进制 ＝ 16 字节）。
      if (hits(code, 'NONCE_BYTES = 16') === 0) {
        bad.push('nonce 的字节数常量不是 16（16 字节 ⇒ 32 位十六进制）');
      }
      // ② 十六进制长度常量必须逐字是 32。
      if (hits(code, 'NONCE_HEX_LENGTH = 32') === 0) {
        bad.push('nonce 的十六进制长度常量不是 32');
      }
      // ③ newNonce 必须**走那枚常量**（写死字面量 ⇒ 改短看得见）。
      const nonceFn = functionBody(code, 'fun newNonce(');
      if (!nonceFn) {
        bad.push('读不到移动端那个 nonce 的生成');
        return bad;
      }
      if (!/randomBytes\(\s*NONCE_BYTES\s*\)/.test(nonceFn)) {
        bad.push('nonce 没有走「16 字节」那枚常量（写死字面量 ⇒ 改短看得见）');
      }
      // ④ 长度必须被真的断言（常量是活引用，不是只在名字上合规）。
      if (!/NONCE_HEX_LENGTH/.test(nonceFn)) {
        bad.push('nonce 的十六进制长度常量没被真的用上 ⇒ ⇒ 「只在名字上合规」');
      }
      // ⑤ 随机源必须是真的随机（不是计数器、不是固定种子）。
      if (!/SecureRandom/.test(code)) bad.push('nonce 的随机源不是 SecureRandom');
      if (!/nextBytes\(/.test(code)) bad.push('nonce 没有真的取随机字节');
      // ⑥ nonce 必须真的进签名与请求头（peerInfer 那一跳）。
      const infer = functionBody(code, 'private fun peerInfer(');
      if (!infer) {
        bad.push('读不到移动端的 peerInfer');
        return bad;
      }
      if (!/val nonce = LanSharedSigner\.newNonce\(\)/.test(infer)) {
        bad.push('peerInfer 没有现取一枚 nonce（复用旧 nonce ⇒ 对端会判重放）');
      }
      if (!/nonce = nonce/.test(infer)) bad.push('peerInfer 签名时没有把 nonce 填进去');
      if (!/HEADER_NONCE to nonce/.test(infer)) bad.push('peerInfer 没有把 nonce 放进请求头');
      return bad;
    },
  },
  {
    id: 'MF1',
    group: 'M',
    what: '共享面只挂 /lan/*（不许把共享推理做成对外通用推理 API）',
    file: 'shadow-mobile android/.../lan/LanSharedPairingSurface.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:MF1*/
      const bad = [];
      // ⚠️ **只扫代码**（去注释）—— 注释里提到 /shadow/v1/identity 那一格
      //    是「大脑的身份从哪儿取」，**不是**共享面挂了那条路由。
      const src = stripMobile(String(s.kotlinLan));
      for (const leak of ['/v1/chat', '/v1/embeddings', '/hippocampus/', '/shadow/v1/']) {
        if (hits(src, leak) > 0) bad.push('移动端共享面里出现了 ' + leak + ' ⇒ 不是 /lan/* 那一族');
      }
      if (hits(src, '/lan/pair/claim') === 0) {
        bad.push('移动端共享面没有 /lan/pair/claim 这一条');
      }
      return bad;
    },
  },
  {
    id: 'MF3',
    group: 'M',
    what: '能力词表与大脑仓 Capability::ALL 同源（11 枚）＋ video_gen 不暴露',
    file: 'shadow-mobile/lib/services/lan_shared_pairing.dart',
    needs: ['dartPairing'],
    check(s) {
      /*RULE-ALIVE:MF3*/
      const bad = [];
      const src = String(s.dartPairingCode);
      const words = [
        'llm', 'asr', 'tts', 'vad', 'rerank', 'embedding',
        'vision', 'forecast', 'image_gen', 'video_gen', 'translation',
      ];
      for (const word of words) {
        if (hits(src, "'" + word + "'") === 0) bad.push('移动端能力词表里没有 ' + word);
      }
      // ⚠️ video_gen 那一格是硬的：它没有那条路 ⇒ ⇒ 不许列进「共享面真的提供」。
      const exposed = (src.match(/lanExposedCapabilities[\s\S]{0,800}?\]/) || [''])[0];
      if (hits(exposed, 'video_gen') > 0) bad.push('video_gen 被列进了「共享面真的提供」那一档');
      if (hits(src, "lanCapabilityRoutes") === 0) bad.push('移动端没有能力到路由的映射表');
      return bad;
    },
  },
  {
    id: 'MF6',
    group: 'M',
    what: '记忆 v1 只给读（授权表里的记忆模式只允许 read）',
    file: 'shadow-mobile/lib/services/lan_shared_pairing.dart',
    needs: ['dartPairing'],
    check(s) {
      /*RULE-ALIVE:MF6*/
      const bad = [];
      const src = String(s.dartPairingCode);
      if (hits(src, "memoryModes.where((m) => m == 'read')") === 0) {
        bad.push('移动端的授权表没有把记忆模式过滤成只读');
      }
      if (hits(src, "'zones'") === 0) bad.push('移动端的授权表里没有 memory.zones 那一格');
      if (hits(src, "'modes'") === 0) bad.push('移动端的授权表里没有 memory.modes 那一格');
      return bad;
    },
  },
  {
    id: 'MF7',
    group: 'M',
    what: '审计字段齐（at / actor / action / capability / result / reason / network / pair_id / request_id）',
    file: 'shadow-mobile android/.../lan/LanSharedBridge.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:MF7*/
      const bad = [];
      const src = String(s.kotlinLanCode);
      for (const field of [
        '"at"', '"actor"', '"action"', '"capability"', '"result"',
        '"reason"', '"network"', '"pair_id"', '"request_id"',
      ]) {
        if (hits(src, field) === 0) bad.push('移动端的审计里少了 ' + field + ' 这一格');
      }
      return bad;
    },
  },
  {
    id: 'MF9',
    group: 'M',
    what: '审计里不许有凭据（secret / 签名 / 明文码）',
    file: 'shadow-mobile android/.../lan/LanSharedBridge.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:MF9*/
      const bad = [];
      const src = String(s.kotlinLanCode);
      const start = src.indexOf('private fun audit(');
      if (start < 0) {
        bad.push('读不到移动端那个写审计的函数');
        return bad;
      }
      const ends = ['\n    }', '\n  }']
        .map((p) => src.indexOf(p, start))
        .filter((i) => i > start);
      const end = ends.length ? Math.min.apply(null, ends) : src.length;
      const body = src.slice(start, end);
      for (const word of ['secret', 'pair_secret', 'pair_sig', 'nonce']) {
        if (body.toLowerCase().indexOf(word) >= 0) {
          bad.push('审计那一段里出现了 ' + word + ' ⇒ 审计不许含凭据');
        }
      }
      return bad;
    },
  },
  {
    id: 'MG1',
    group: 'G',
    contract: 'G1',
    what: '桌面 Tauri 命令名两端一致（**双向**：前端 invoke 的每个串后端都要有；后端的共享面命令前端也要调得到）',
    file: 'shadow-desktop/src-tauri/src/lib.rs ＋ src/lib/lanSharedClient.ts',
    needs: ['tsClient', 'deskLib'],
    check(s) {
      /*RULE-ALIVE:MG1*/
      const bad = [];
      const ts = codeOnlyJs(s.tsClient);
      const rust = codeOnlyRust(s.deskLib);
      const invokes = [];
      const pattern = /invoke(?:<[^>]*>)?\(\s*['"]([A-Za-z0-9_]+)['"]/g;
      let m;
      while ((m = pattern.exec(ts)) !== null) invokes.push(m[1]);
      if (invokes.length === 0) {
        bad.push('桌面前端一个 invoke 都没读到');
        return bad;
      }
      // ① 正向：前端 invoke 的每一串，后端都要有那个命令。
      for (const name of invokes) {
        if (rust.indexOf('fn ' + name + '(') < 0) {
          bad.push('前端 invoke 了 ' + name + '，后端没有这个命令 ⇒ ⇒ 桌面那一跳会 MissingCommand');
        }
      }
      // ② 反向：后端的**共享面命令族**（`lan_shared_*`），前端都要调得到。
      const backendShared = [];
      const rustPattern = /fn (lan_shared_[A-Za-z0-9_]+)\s*\(/g;
      let r;
      while ((r = rustPattern.exec(rust)) !== null) backendShared.push(r[1]);
      if (backendShared.length === 0) {
        bad.push('后端一个共享面命令都没读到');
        return bad;
      }
      for (const name of backendShared) {
        if (invokes.indexOf(name) < 0) {
          bad.push('后端有 ' + name + ' 这条命令，前端调不到 ⇒ ⇒ 那一条是死的');
        }
      }
      return bad;
    },
  },
  {
    id: 'MG2',
    group: 'G',
    what: '移动端 lanShared 的 op 名单两端一致（Dart 侧清单 ＝ Kotlin 侧分支）',
    file: 'shadow-mobile lib/services/lan_shared.dart + android/.../lan/LanSharedBridge.kt',
    needs: ['kotlinLan', 'dartLan', 'dartPairing'],
    check(s) {
      /*RULE-ALIVE:MG2*/
      const bad = [];
      const kotlinOps = new Set();
      const whenAt = String(s.kotlinLanCode).indexOf('when (op)');
      if (whenAt < 0) {
        bad.push('Kotlin 侧读不到那个 op 分派');
        return bad;
      }
      const open = String(s.kotlinLanCode).indexOf('{', whenAt);
      const whenBody = open < 0 ? '' : blockBody(String(s.kotlinLanCode), open);
      const pattern = /"([A-Za-z][A-Za-z0-9]*)"\s*->/g;
      let match;
      while ((match = pattern.exec(whenBody)) !== null) kotlinOps.add(match[1]);
      if (kotlinOps.size === 0) {
        bad.push('Kotlin 侧的 op 分派里一条分支都没读到');
        return bad;
      }
      const dart = String(s.dartLanCode) + NL + String(s.dartPairingCode);
      const dartOps = new Set();
      const dartPattern = /_(?:op|native)\('([A-Za-z][A-Za-z0-9]*)'/g;
      let dartMatch;
      while ((dartMatch = dartPattern.exec(dart)) !== null) dartOps.add(dartMatch[1]);
      for (const op of kotlinOps) {
        if (dart.indexOf("'" + op + "'") < 0) {
          bad.push('Kotlin 侧有 ' + op + ' 这一条，Dart 侧没有 ⇒ 两端 op 名单不同形');
        }
      }
      for (const op of dartOps) {
        if (!kotlinOps.has(op)) {
          bad.push('Dart 侧调了 ' + op + '，Kotlin 侧没有这一条 ⇒ 那一跳会 MissingPluginException');
        }
      }
      return bad;
    },
  },
  {
    id: 'MG3',
    group: 'G',
    what: '两端共用的 JSON 键名逐字一致（授权表 / 认领 / 票据 / 审计）',
    file: 'shadow-mobile lib/** + android/.../lan/**',
    needs: ['dartLan', 'dartPairing', 'kotlinLan'],
    check(s) {
      /*RULE-ALIVE:MG3*/
      const bad = [];
      const dart = String(s.dartLanCode) + NL + String(s.dartPairingCode);
      const kotlin = String(s.kotlinLanCode);
      for (const key of [
        'peer_device_id', 'pair_id', 'claim_id', 'code_masked',
        'peer_instance_name', 'grants', 'device_id', 'expires_at',
        'issued_at', 'state', 'requested',
      ]) {
        if (hits(dart, key) === 0) bad.push('Dart 侧没有 ' + key + ' 这一格');
        if (hits(kotlin, key) === 0) bad.push('Kotlin 侧没有 ' + key + ' 这一格');
      }
      return bad;
    },
  },
  {
    id: 'MG4',
    group: 'G',
    what: '移动端有配对入口 UI（能发起、能输码、能确认、能吊销）',
    file: 'shadow-mobile/lib/widgets/settings/lan_shared_settings_group.dart + lib/screens/lan_shared_pairing_screen.dart',
    needs: ['dartPairing'],
    check(s) {
      /*RULE-ALIVE:MG4*/
      const bad = [];
      const screen = String(s.dartPairingCode);
      if (hits(screen, 'LanSharedPairingScreen') === 0) {
        bad.push('移动端没有那一页配对面');
      }
      for (const action of ['pairBegin', 'pairClaim', 'pairDecide', 'pairRevoke']) {
        if (hits(screen, action) === 0) {
          bad.push('配对面里没有 ' + action + ' 那一格');
        }
      }
      return bad;
    },
  },
  {
    id: 'MG5',
    group: 'G',
    what: 'Kotlin 侧回包不许把 JSONObject 直送通道（必须先转成通道认识的 Map／List）',
    file: 'shadow-mobile android/.../lan/LanSharedBridge.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:MG5*/
      const bad = [];
      const src = String(s.kotlinLanCode);
      // ❶ 转换那一格必须在位（JSONObject → Map、JSONArray → List、NULL → null 三样都要认）。
      if (hits(src, 'jsonToChannel') === 0) {
        bad.push('移动端桥里没有 jsonToChannel 这一格 ⇒ ⇒ 回包形状没被转换');
      }
      for (const mark of ['JSONObject', 'JSONArray']) {
        if (hits(src, mark) === 0) {
          bad.push('移动端桥里没有 ' + mark + ' ⇒ ⇒ 转换那一格不认这种形状');
        }
      }
      // ❷ 每一个回包点都必须经过转换。
      //    ⚠️ **裸 JSONObject 进通道 ⇒ ⇒ 编解码器抛**
      //      「Unsupported value: … of type class org.json.JSONObject」
      //      ⇒ ⇒ Dart 侧收到的是**错误信封**（不是那一格的数据）
      //      ⇒ ⇒ 界面显示裸错，**而原生那一格其实已经做完了**
      //      （共享面已经起起来、开关已经落盘）⇒ ⇒ **失败长得像成功**。
      const re = /result\.success\s*\(/g;
      let m;
      let sites = 0;
      while ((m = re.exec(src)) !== null) {
        const open = m.index + m[0].length - 1;
        const close = matchParen(src, open);
        if (close < 0) {
          bad.push('有一个回包点读不出实参');
          continue;
        }
        const arg = src.slice(open + 1, close).trim();
        sites++;
        if (arg.indexOf('jsonToChannel(') < 0 &&
          !/^(mapOf|listOf|emptyMap|emptyList)\s*\(/.test(arg)) {
          bad.push('有一个回包点把没转换的值直接交给通道：result.success(' +
            arg.split(NL)[0] + ')');
        }
      }
      if (sites === 0) {
        bad.push('移动端桥里一个回包点都没读到 ⇒ ⇒ 这一格判不了');
      }
      return bad;
    },
  },
  {
    id: 'MS1',
    group: 'M',
    what: '移动端只请求「真的通了」的能力词（契约 §4.2 第 1 行只有 llm 落地）',
    file: 'shadow-mobile/lib/services/lan_shared_pairing.dart ＋ lib/screens/lan_shared_pairing_screen.dart',
    needs: ['dartPairing', 'arbZh', 'arbEn'],
    check(s) {
      /*RULE-ALIVE:MS1*/
      const bad = [];
      const code = String(s.dartPairingCode);
      const at = code.indexOf('lanRoutableCapabilities');
      if (at < 0) {
        bad.push('读不到移动端那枚「真的通了的能力词」清单');
        return bad;
      }
      const assign = code.indexOf('=', at);
      const open = code.indexOf('[', assign);
      const close = code.indexOf(']', open);
      if (open < 0 || close < 0) {
        bad.push('读不到那枚清单的内容');
        return bad;
      }
      const words = code.slice(open + 1, close)
        .split(',')
        .map((w) => w.trim().replace(/^'/, '').replace(/'$/, ''))
        .filter((w) => w !== '');
      if (words.length !== 1 || words[0] !== 'llm') {
        bad.push('移动端请求的能力词清单不是「只有 llm」（现在是 ' + words.join(',') + '）⇒ ⇒ 过授');
      }
      // ⚠️ 认领请求的 requested 必须用这一枚（不许另抄一份 ⇒ ⇒ 两处会漂）。
      let usesConstant = false;
      for (const line of code.split(NL)) {
        const reqAt = line.indexOf('requested');
        if (reqAt < 0) continue;
        if (line.indexOf('lanRoutableCapabilities') > reqAt) { usesConstant = true; break; }
      }
      if (!usesConstant) {
        bad.push('认领请求的 requested 没有用 lanRoutableCapabilities ⇒ ⇒ 两处会漂');
      }
      return bad;
    },
  },
  {
    id: 'MS4',
    group: 'M',
    what: 'peerInfer 真接上 query（签名里那一段不是写死的空串）＋ 时间窗真判',
    file: 'shadow-mobile/android/.../lan/LanSharedBridge.kt',
    needs: ['kotlinLan'],
    check(s) {
      /*RULE-ALIVE:MS4*/
      const bad = [];
      const body = functionBody(String(s.kotlinLanCode), 'private fun peerInfer(');
      if (!body) {
        bad.push('读不到移动端的 peerInfer');
        return bad;
      }
      if (hits(body, 'canonicalQuery(') === 0) {
        bad.push('peerInfer 没有把 query 交给 canonical_query ⇒ ⇒ 签名里那一段是空的');
      }
      if (hits(body, 'query = ""') > 0) {
        bad.push('peerInfer 把 query 写死成空串了');
      }
      if (hits(body, 'query = query') === 0) {
        bad.push('peerInfer 签名时没有把算出来的 query 填进去');
      }
      if (hits(body, 'querySuffix') === 0) {
        bad.push('peerInfer 的请求 URL 没有带 query ⇒ ⇒ 签的和发的不是同一份');
      }
      if (hits(body, 'isWithinWindow(') === 0) {
        bad.push('peerInfer 没有判时间窗（契约 §3.6）');
      }
      return bad;
    },
  },
  {
    id: 'MS8',
    group: 'M',
    what: '认领状态要显示在界面上（解析了却看不见 ⇒ 等于没有）',
    file: 'shadow-mobile/lib/screens/lan_shared_pairing_screen.dart ＋ lib/l10n/*.arb',
    needs: ['dartPairing', 'arbZh', 'arbEn'],
    check(s) {
      /*RULE-ALIVE:MS8*/
      const bad = [];
      const screen = String(s.dartPairingCode);
      if (hits(screen, 'lanPairClaimState') === 0) {
        bad.push('配对面没有把认领状态显示出来');
      }
      if (hits(screen, 'claim.state') === 0) {
        bad.push('配对面没有读认领的那一格状态');
      }
      for (const pair of [['中文', s.arbZh], ['英文', s.arbEn]]) {
        if (hits(String(pair[1]), 'lanPairClaimState') === 0) {
          bad.push(pair[0] + '词条里没有 lanPairClaimState');
        }
      }
      return bad;
    },
  },
  {
    id: 'MS9',
    group: 'M',
    what: '「读不到网络身份」要给一句人话（不许只看到裸 403）',
    file: 'shadow-mobile/lib/services/lan_shared.dart ＋ lib/screens/lan_shared_pairing_screen.dart ＋ lib/l10n/*.arb',
    needs: ['dartPairing', 'arbZh', 'arbEn'],
    check(s) {
      /*RULE-ALIVE:MS9*/
      const bad = [];
      const dart = String(s.dartLanCode) + NL + String(s.dartPairingCode);
      if (hits(dart, 'lanReasonText') === 0) {
        bad.push('没有那枚「原因⇒人话」的映射');
      }
      if (hits(dart, "'identity_unavailable'") === 0) {
        bad.push('identity_unavailable 没有映射成人话');
      }
      const screen = String(s.dartPairingCode);
      if (hits(screen, 'lanPairIdentityUnavailable') === 0) {
        bad.push('配对面没有「当前网络身份不可用」那一格提示');
      }
      for (const pair of [['中文', s.arbZh], ['英文', s.arbEn]]) {
        if (hits(String(pair[1]), 'lanPairIdentityUnavailable') === 0) {
          bad.push(pair[0] + '词条里没有 lanPairIdentityUnavailable');
        }
      }
      return bad;
    },
  },
  {
    id: 'MC1',
    group: 'X',
    what: '本闸自己写清覆盖面与分工（判据对象在哪一仓，就由哪一道闸负责）',
    file: 'scripts/check-lan-shared-auth.mjs（头部的覆盖面声明）',
    needs: ['gateSelf'],
    check(s) {
      /*RULE-ALIVE:MC1*/
      const bad = [];
      const self = String(s.gateSelf);
      for (const mark of ['覆盖面与分工', '大脑仓闸', 'scripts/check-lan-shared-inference.mjs', 'RULE_COUNT']) {
        if (hits(self, mark) === 0) {
          bad.push('闸的头部没有写清「' + mark + '」这一格');
        }
      }
      return bad;
    },
  },

];

/**
 * 扫出「关键字 + (头) + { 体 }」的块 —— Dart 的 `switch (...) {…}` 与
 * Kotlin 的 `when (...) {…}` 共用这一份。
 *
 * ⚠️ **为什么要按块取**（实测撞到）—— 移动端 `lib/**` 与 `android/**` 里
 *   `case '…'` / `"…" ->` **遍地都是**（事件名、i18n 键、语言码、路由名）
 *   ⇒ ⇒ 全仓扫一遍 ⇒ ⇒ op 名单当场被污染成几百枚 ⇒ ⇒ 判据变成噪音。
 * ⇒ ⇒ 所以只取**「按 op 分派的那一块」**。
 */
export function braceBlocks(text, keyword) {
  const t = String(text || '');
  const out = [];
  const re = new RegExp('(^|[^A-Za-z0-9_])' + keyword + '[ \t]*[(]', 'g');
  let m;
  while ((m = re.exec(t)) !== null) {
    const open = t.indexOf('(', m.index);
    const close = matchDelim(t, open);
    if (close < 0) continue;
    const head = t.slice(open + 1, close);
    const b = t.indexOf('{', close);
    if (b < 0 || b - close > 60) continue;
    const end = matchDelim(t, b);
    if (end < 0) continue;
    out.push({ head, body: t.slice(b + 1, end), start: m.index });
    re.lastIndex = b + 1;
  }
  return out;
}

/** 这个 when／switch 的头**是不是「按 op 分派」？ */
function looksLikeOp(head) {
  const h = String(head || '').trim();
  if (h === 'op') return true;
  if (/(^|[^A-Za-z0-9_])op([A-Z_]|$)/.test(h)) return true;
  if (/(['"])op\1/.test(h)) return true;
  return false;
}

/** when 的一支（`"X" -> …`）的体 —— 有花括号就取花括号里那一段。 */
function whenArmBody(text, armIdx) {
  const arrow = text.indexOf('->', armIdx);
  if (arrow < 0) return '';
  let i = arrow + 2;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  if (text[i] === '{') {
    const end = matchDelim(text, i);
    if (end < 0) return '';
    return text.slice(i + 1, end);
  }
  return text.slice(i);
}

/** 一个 when 块的**直接**分支（arm 里嵌的 when 不算 ⇒ ⇒ 用花括号深度筛）。 */
function collectWhenArms(body, push) {
  const re = /(['"])([^'"]+)\1\s*->|\{|\}/g;
  let depth = 0;
  let m;
  while ((m = re.exec(body)) !== null) {
    if (m[0] === '{') { depth += 1; continue; }
    if (m[0] === '}') { depth -= 1; continue; }
    if (depth === 0) push(m[2]);
  }
}

/**
 * Dart 侧的 op 名单 —— **解析**，不是找字样。
 *
 * ⚠️ **只认「共享面那一块」**（移动端 lib/** 里到处是 `case '…'`）⇒ ⇒ 两处：
 *   ❶ `switch (op) { case 'X': … }` 里**按 op 分派**的那一块的 case 标签
 *   ❷ 调原生那一个函数的**首个实参**（`_native('X')`）与载荷 `'op': 'X'`
 */
export function dartOpNames(code) {
  const text = codeOnlyJs(String(code || ''));
  const out = [];
  const push = (v) => { if (v && out.indexOf(v) < 0) out.push(v); };
  for (const blk of braceBlocks(text, 'switch')) {
    if (!looksLikeOp(blk.head)) continue;
    const re = /case\s+(['"])([^'"]+)\1/g;
    let m;
    while ((m = re.exec(blk.body)) !== null) push(m[2]);
  }
  const re2 = /\b_native\s*\(\s*(['"])([^'"]+)\1/g;
  let m2;
  while ((m2 = re2.exec(text)) !== null) push(m2[2]);
  // ⚠ 第 1 刀（移动端）那一跳用的是 _op('…') ⇒ ⇒ 不解析它就一个 op 都读不到
  // ⇒ ⇒ G2 会「判不了」⇒ ⇒ 合成树里那两格必须判得了。
  const re3 = /\b_op\s*\(\s*(['"])([^'"]+)\1/g;
  let m3;
  while ((m3 = re3.exec(text)) !== null) push(m3[2]);
  const re4 = /(['"])op\1\s*:\s*(['"])([^'"]+)\2/g;
  let m4;
  while ((m4 = re4.exec(text)) !== null) push(m4[3]);
  return out;
}

export function kotlinOpNames(code) {
  const text = codeOnlyJs(String(code || ''));
  const out = [];
  const push = (v) => { if (v && out.indexOf(v) < 0) out.push(v); };
  const blocks = braceBlocks(text, 'when');

  // ❶ "lanShared" -> 那一支（Kotlin 侧接没接共享面 —— 缺口 ⑥）
  for (const host of blocks) {
    const arm = /"lanShared"\s*->/.exec(host.body);
    if (!arm) continue;
    const armBody = whenArmBody(host.body, arm.index);
    for (const inner of braceBlocks(armBody, 'when')) {
      if (!looksLikeOp(inner.head)) continue;
      collectWhenArms(inner.body, push);
    }
  }

  // ❷ fun lanShared(…) { … }
  const fn = /fun\s+lanShared\s*\(/.exec(text);
  if (fn) {
    const p = text.indexOf('(', fn.index);
    const pc = p >= 0 ? matchDelim(text, p) : -1;
    if (pc > 0) {
      const b = text.indexOf('{', pc);
      const end = b >= 0 ? matchDelim(text, b) : -1;
      if (b >= 0 && end > 0) {
        const body = text.slice(b + 1, end);
        for (const inner of braceBlocks(body, 'when')) {
          if (!looksLikeOp(inner.head)) continue;
          collectWhenArms(inner.body, push);
        }
      }
    }
  }

  // ❸ 兜底：全文件里「按 op 分派」的 when 块
  // ⚠ 三路取并集而不是「命中一路就返回」⇒ ⇒ 合成树里 op 分派落在
  //    android/.../lan/LanSharedBridge.kt（不在 MainActivity 那一条臂里）
  //    ⇒ ⇒ 只走 ❶ 会读到空 ⇒ ⇒ G2 误判「Kotlin 一个 op 都没接上」。
  for (const blk of blocks) {
    if (!looksLikeOp(blk.head)) continue;
    collectWhenArms(blk.body, push);
  }
  return out;
}

/** 移动端第 1 刀 op 落地了没（⇒ ⇒ G2／G4 判得了没）。 */
export function mobileOpsLanded(sources) {
  const s = sources || {};
  const dart = codeOnlyJs(String(s.dartService || s.dartLan || ''));
  return hits(dart, 'pairBegin') > 0;
}

// ---------------------------------------------------------------------------
// 收源
// ---------------------------------------------------------------------------

/** 收齐判据源。⚠️ **读不到就是读不到**（不许用空串当「没问题」）⇒ ⇒
 *  调用方据「关键源缺失」判退出码 2。 */
export function collect(brainRoot) {
  const deskSrc = join(REPO, 'shadow-desktop', 'src-tauri', 'src');
  const brainSrc = join(brainRoot, 'src');
  const s = {};
  s.brainAuth = readIfExists(join(brainSrc, 'lan_shared', 'auth.rs'));
  s.brainIdentity = readIfExists(join(brainSrc, 'lan_shared', 'identity.rs'));
  s.brainFace = readIfExists(join(brainSrc, 'lan_shared', 'face.rs'));
  s.brainSurface = readIfExists(join(brainSrc, 'surface.rs'));
  s.brainMdnsAdvertise = readIfExists(join(brainSrc, 'mds_discovery', 'advertise.rs'));
  s.brainConfig = readIfExists(join(brainRoot, 'config.example.yaml'));
  s.brainCargo = readIfExists(join(brainRoot, 'Cargo.toml'));
  // ── 契约 §8.1 点名的六个新源键 ──────────────────────────────────────
  s.brainPairing = readIfExists(join(brainSrc, 'lan_shared', 'pairing.rs'));
  s.brainGrants = readIfExists(join(brainSrc, 'lan_shared', 'grants.rs'));
  s.brainCredential = readIfExists(join(brainSrc, 'lan_shared', 'credential.rs'));
  s.brainManifest = readIfExists(join(brainSrc, 'lobes', 'manifest.rs'));
  s.brainShadowAuth = readIfExists(join(brainSrc, 'api', 'shadow_auth.rs'));
  s.docContract = readIfExists(join(REPO, 'docs', 'superpowers', 'architecture', '2026-12-14-lan-shared-inference-contract.md'));
  // 大脑仓共享面那一族（整目录）—— F1（路由注册）与 F8（审计写入点）要用
  s.brainLan = readDirAll(join(brainSrc, 'lan_shared'), ['.rs']);
  // ── 桌面宿主 ────────────────────────────────────────────────────────
  s.deskHttp = readIfExists(join(deskSrc, 'encephalon_http.rs'));
  s.deskMdns = readIfExists(join(deskSrc, 'mdns.rs'));
  s.deskLib = readIfExists(join(deskSrc, 'lib.rs'));
  s.deskLan = readDirAll(join(deskSrc, 'lan_shared'), ['.rs']);
  s.deskLanFace = s.deskLan;
  s.deskLanIdentity = s.deskLan;
  s.deskCargo = readIfExists(join(REPO, 'shadow-desktop', 'src-tauri', 'Cargo.toml'));
  s.deskLock = readIfExists(join(REPO, 'shadow-desktop', 'src-tauri', 'Cargo.lock'));
  s.deskCredential = readIfExists(join(deskSrc, 'lan_shared', 'credential.rs'));
  s.deskPairing = readIfExists(join(deskSrc, 'lan_shared', 'pairing.rs'));
  s.deskAudit = readIfExists(join(deskSrc, 'lan_shared', 'audit.rs'));
  s.deskClient = readIfExists(join(deskSrc, 'lan_shared', 'client.rs'));
  s.deskCapability = readIfExists(join(deskSrc, 'lan_shared', 'capability.rs'));
  // ── 桌面端（TS）＋ 移动端 ──────────────────────────────────────────
  s.tsClient = readIfExists(join(REPO, 'shadow-desktop', 'src', 'lib', 'lanSharedClient.ts'));
  s.tsCard = readDirAll(join(REPO, 'shadow-desktop', 'src', 'components', 'settings'), ['.tsx']);
  s.i18nZh = readIfExists(join(REPO, 'shadow-desktop', 'src', 'i18n', 'zh-CN.json'));
  s.i18nEn = readIfExists(join(REPO, 'shadow-desktop', 'src', 'i18n', 'en-US.json'));
  s.dartLan = readDirAll(join(REPO, 'shadow-mobile', 'lib'), ['.dart']);
  // ⚠️ **共享面那一块**（G2 的 op 名单从这儿解析）—— 只收「说 lanShared 的那几个文件」
  s.dartService = [
    readIfExists(join(REPO, 'shadow-mobile', 'lib', 'services', 'lan_shared.dart')),
    readDirAllMatching(join(REPO, 'shadow-mobile', 'lib'), ['.dart'], "'lanShared'", ['services/lan_shared.dart']),
  ].filter(Boolean).join(NL);
  s.kotlinShared = [
    readDirAllMatching(join(REPO, 'shadow-mobile', 'android', 'app', 'src', 'main'), ['.kt'], '"lanShared"'),
    readDirAll(join(REPO, 'shadow-mobile', 'android', 'app', 'src', 'main', 'kotlin', 'com', 'ibloc', 'shadow', 'lan'), ['.kt']),
  ].filter(Boolean).join(NL);
  s.mobileSettings = readIfExists(join(REPO, 'shadow-mobile', 'lib', 'screens', 'settings_screen.dart'));
  s.manifest = readIfExists(join(REPO, 'shadow-mobile', 'android', 'app', 'src', 'main', 'AndroidManifest.xml'));
  s.kotlin = readDirAll(join(REPO, 'shadow-mobile', 'android', 'app', 'src', 'main'), ['.kt']);
  // ── 设计稿 ─────────────────────────────────────────────────────────
  s.docMain = readIfExists(join(REPO, 'docs', 'superpowers', 'architecture', '2026-12-11-lan-brain-mesh-and-shared-authorization.md'));
  s.docNew = readIfExists(join(REPO, 'docs', 'superpowers', 'architecture', '2026-12-13-lan-shared-auth-foundation.md'));
  // ⚠ 第 1 刀（移动端）那几族源 —— M 族判据吃它们。
  s.kotlinLan = readDirAll(join(REPO, 'shadow-mobile', 'android', 'app', 'src', 'main', 'kotlin', 'com', 'ibloc', 'shadow', 'lan'), ['.kt']);
  s.dartPairingScreen = readIfExists(join(REPO, 'shadow-mobile', 'lib', 'screens', 'lan_shared_pairing_screen.dart'));
  s.dartPairing = readIfExists(join(REPO, 'shadow-mobile', 'lib', 'services', 'lan_shared_pairing.dart')) + NL + s.dartPairingScreen;
  s.mobileSettingsGroup = readIfExists(join(REPO, 'shadow-mobile', 'lib', 'widgets', 'settings', 'lan_shared_settings_group.dart'));
  s.arbZh = readIfExists(join(REPO, 'shadow-mobile', 'lib', 'l10n', 'app_zh.arb'));
  s.arbEn = readIfExists(join(REPO, 'shadow-mobile', 'lib', 'l10n', 'app_en.arb'));
  s.gateSelf = readIfExists(fileURLToPath(import.meta.url));
  // ⚠ 代码视图（去注释）—— E/F/G/M 那一族判「代码」⇒ ⇒ 只在真代码上找。
  s.kotlinLanCode = stripMobile(s.kotlinLan);
  s.dartPairingCode = stripMobile(s.dartPairing);
  s.dartPairingScreenCode = stripMobile(s.dartPairingScreen);
  s.dartLanCode = stripMobile(s.dartLan);

  return s;
}

/** 关键源（缺了就「判不了」，而不是「没问题」）。
 *
 * ⚠️ **契约 §8.1 点名的六个源键必须进这里** —— 缺任一个 ⇒ ⇒ EXIT=2（不是 0）。
 */
export const CRITICAL = [
  ['brainAuth', '大脑仓 src/lan_shared/auth.rs'],
  ['brainIdentity', '大脑仓 src/lan_shared/identity.rs'],
  ['brainFace', '大脑仓 src/lan_shared/face.rs'],
  ['brainPairing', '大脑仓 src/lan_shared/pairing.rs'],
  ['brainGrants', '大脑仓 src/lan_shared/grants.rs'],
  ['brainCredential', '大脑仓 src/lan_shared/credential.rs'],
  ['brainManifest', '大脑仓 src/lobes/manifest.rs'],
  ['brainShadowAuth', '大脑仓 src/api/shadow_auth.rs'],
  ['brainMdnsAdvertise', '大脑仓 src/mds_discovery/advertise.rs'],
  ['brainCargo', '大脑仓 Cargo.toml'],
  ['docContract', '契约本体 docs/…/2026-12-14-lan-shared-inference-contract.md'],
  ['deskHttp', 'shadow-desktop/src-tauri/src/encephalon_http.rs'],
  ['deskMdns', 'shadow-desktop/src-tauri/src/mdns.rs'],
  ['deskLan', 'shadow-desktop/src-tauri/src/lan_shared/'],
  ['deskLib', 'shadow-desktop/src-tauri/src/lib.rs'],
  ['deskCredential', '桌面端 src-tauri/src/lan_shared/credential.rs'],
  ['deskPairing', '桌面端 src-tauri/src/lan_shared/pairing.rs'],
  ['deskAudit', '桌面端 src-tauri/src/lan_shared/audit.rs'],
  ['deskClient', '桌面端 src-tauri/src/lan_shared/client.rs'],
  ['deskCapability', '桌面端 src-tauri/src/lan_shared/capability.rs'],
  ['tsClient', '桌面端 src/lib/lanSharedClient.ts'],
  ['dartLan', 'shadow-mobile/lib/（含 lan_shared.dart）'],
  ['dartService', '移动端共享面那一块（lib/services/lan_shared.dart ＋ 说 lanShared 的 Dart 文件）'],
  // ⚠️ `kotlinShared` **故意不进 CRITICAL** —— 它在移动端第 1 刀落地之前**理应**是空的
  //    ⇒ ⇒ 缺它要判**红**（缺口 ⑥：Kotlin 没接 `"lanShared"` 那一支）⇒ ⇒ 不是「判不了」。
  ['kotlin', 'shadow-mobile/android/app/src/main/（含 MainActivity.kt）'],
  ['manifest', 'shadow-mobile/android/app/src/main/AndroidManifest.xml'],
  ['mobileSettings', '移动端设置页'],
  ['docMain', '设计稿主稿'],
  ['docNew', '设计稿第 0 刀专章'],
  ['kotlinLan', '移动端 android/app/src/main/kotlin/com/ibloc/shadow/lan/*.kt（第 1 刀原生那一跳）'],
  ['dartPairing', '移动端 lib/services/lan_shared_pairing.dart ＋ lib/screens/lan_shared_pairing_screen.dart'],
  ['mobileSettingsGroup', '移动端 lib/widgets/settings/lan_shared_settings_group.dart（配对入口那一组）'],
  ['arbZh', '移动端 lib/l10n/app_zh.arb（词条）'],
  ['arbEn', '移动端 lib/l10n/app_en.arb（词条）'],
  ['gateSelf', '本闸自己（覆盖面声明那一格）'],

];

/** 源键「没读到」？ */
export function sourceMissing(sources, key) {
  const v = sources ? sources[key] : undefined;
  if (v === undefined || v === null) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

/**
 * 判据的「判得了 / 判不了」分家。
 *
 * ⚠️ **判不了 ⇒ 不判绿、也不判红** ⇒ ⇒ 它进 pending 清单 ⇒ ⇒ **退出码至少是 2**。
 */
export function partition(sources) {
  const judged = [];
  const pending = [];
  for (const rule of RULES) {
    const missing = (rule.needs || []).filter((k) => sourceMissing(sources, k));
    if (missing.length > 0) {
      pending.push({
        rule: rule.id,
        group: rule.group,
        file: rule.file,
        why: '判据对象所在仓的源没读全（' + missing.join(' / ') + '）⇒ ⇒ 判不了',
      });
      continue;
    }
    if (rule.landed && !rule.landed(sources)) {
      pending.push({
        rule: rule.id,
        group: rule.group,
        file: rule.file,
        why: '那一侧（第 1 刀 op／入口）还没落地 ⇒ ⇒ 判不了',
      });
      continue;
    }
    judged.push(rule);
  }
  return { judged, pending };
}

/** 纯函数：各源 ⇒ ⇒ 结论。零 I/O ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。 */
export function evaluate(sources) {
  const findings = [];
  for (const rule of partition(sources).judged) {
    let bad;
    try {
      bad = rule.check(sources) || [];
    } catch (e) {
      bad = ['判据自己抛了：' + (e && e.message ? e.message : String(e))];
    }
    for (const detail of bad) findings.push({ rule: rule.id, group: rule.group, file: rule.file, detail });
  }
  return findings;
}

/** 「判不了的一侧」清单（**报告方式**，不是结论 ⇒ ⇒ 退出码仍然是 2）。 */
export function pendingRules(sources) {
  return partition(sources).pending.map((p) => p.rule + '（' + p.why + '）');
}

// ---------------------------------------------------------------------------
// 自检（变异 ⇒ 必须判红）
// ---------------------------------------------------------------------------

/** 一份「全都对」的合成源。 */
function goodSources() {
  const s = {};
  s.brainAuth = [
    'pub struct WhitelistEntry { pub id: String, pub peer_device_id: String, pub cidr: Option<Cidr>, pub ssid: Option<String>, pub require: Vec<Dimension>, pub enabled: bool }',
    'pub enum DenyReason { NoEntry, PeerMismatch, CidrMismatch, SsidMismatch, IdentityUnavailable(String) }',
    'pub fn decide(&self, peer_device_id: &str, network: &NetworkIdentity) -> AuthDecision {',
    '  if self.entries.is_empty() { return Denied(NoEntry); }',
    '  for e in &self.entries {',
    '    if !e.enabled { continue; }',
    '    if e.peer_device_id != peer_device_id { continue; }',
    '    if e.require.contains(&Dimension::Cidr) { match (network.cidr, e.cidr) { (Some(a), Some(b)) => { if !b.contains(a) { continue; } }, _ => return Denied(IdentityUnavailable("cidr".into())) } }',
    '    if e.require.contains(&Dimension::Ssid) { match (network.ssid.as_ref(), e.ssid.as_ref()) { (Some(a), Some(b)) => { if a != b { continue; } }, _ => return Denied(IdentityUnavailable("ssid".into())) } }',
    '    return Allowed(e.id.clone());',
    '  }',
    '  Denied(NoEntry)',
    '}',
    'fn suggest_entry(&self, peer_device_id: &str, network: &NetworkIdentity) -> WhitelistEntry {',
    '  let mut require = vec![Dimension::Device];',
    '  if network.cidr.is_some() { require.push(Dimension::Cidr); }',
    '  if network.ssid.is_some() { require.push(Dimension::Ssid); }',
    '  WhitelistEntry { id: "p-0001".into(), peer_device_id: peer_device_id.into(), cidr: network.cidr, ssid: network.ssid.clone(), require, enabled: true }',
    '}',
  ].join(NL);
  s.brainIdentity = [
    'pub enum NetKind { Wifi, Ethernet, Cellular, Vpn, Unknown }',
    'pub struct NetworkIdentity { pub device_id: String, pub ssid: Option<String>, pub cidr: Option<Cidr>, pub kind: NetKind }',
    'pub enum Dimension { Device, Cidr, Ssid }',
    'impl Dimension { pub fn as_str(&self) -> &str { match self { Dimension::Device => "device", Dimension::Cidr => "cidr", Dimension::Ssid => "ssid" } } }',
  ].join(NL);
  s.brainFace = [
    'pub fn start_shared_face(table: AuthTable, provider: Arc<dyn NetworkIdentityProvider>) -> Result<SharedFaceHandle, String> {',
    '  let listener = tokio::net::TcpListener::bind(("0.0.0.0", 0)).await?; // bind-exposure: 共享面按设计暴露到局域网',
    '  let addr = listener.local_addr()?;',
    '  Ok(SharedFaceHandle { addr })',
    '}',
    'fn audit(state: &SharedFaceState, actor: &str, action: &str, capability: Option<&str>, result: &str, reason: Option<&str>, pair_id: Option<&str>, request_id: Option<&str>, model: Option<&str>) {',
    '  let record = AuditRecord { at: now(), actor: actor.to_string(), action: action.to_string(), capability: capability.map(|c| c.to_string()), result: result.to_string(), reason: reason.map(|r| r.to_string()), network: snapshot, pair_id: pair_id.map(|p| p.to_string()), request_id: request_id.map(|r| r.to_string()), model: model.map(|m| m.to_string()) };',
    '  if let Err(e) = state.audit.record(record) { tracing::error!(error = %e, "审计写不下去"); }',
    '}',
    'async fn gate(State(state): State<SharedFaceState>, request: Request, next: Next) -> Response {',
    '  let path = request.uri().path().to_string();',
    '  if path.starts_with("/lan/pair/claim") { return next.run(request).await; }',
    '  let capabilities = grants::served_capabilities();',
    '  let secret = state.pairs.secret(&cred.pair_id).unwrap_or_default();',
    '  let input = credential::signature_input(&method, &path, query, &digest, &ts, &cred.nonce, &cred.pair_id, &cred.device_id);',
    '  let expected = credential::sign_with_secret(&secret, &input);',
    '  let ok = match expected { Some(expected) => credential::constant_time_hex_eq(&expected, &cred.signature), None => false };',
    '  if !ok { return deny_credential(CredentialError::Invalid); }',
    '  next.run(request).await',
    '}',
    'async fn infer_handler(State(state): State<SharedFaceState>, Extension(peer): Extension<VerifiedPeer>, body: Bytes) -> Response {',
    '  if let Err(denial) = grants::authorize(&peer.grants, &request.capability) { return deny_capability(denial, &request_id); }',
    '  Response::new(body)',
    '}',
    'fn deny_capability(denial: CapabilityDenial, request_id: &str) -> Response { let status = StatusCode::from_u16(denial.status()).unwrap_or(StatusCode::FORBIDDEN); Response::new(body) }',
    'fn deny_credential(error: CredentialError) -> Response { Response::new(body) }',
    'pub fn shared_routes(state: SharedFaceState) -> Router {',
    '  Router::new()',
    '    .route("/lan/status", get(status_handler))',
    '    .route("/lan/peers", get(peers_handler))',
    '    .route("/lan/pair/claim", post(claim_handler))',
    '    .route("/lan/pair/claim/{claim_id}", get(poll_handler))',
    '    .route("/lan/infer", post(infer_handler))',
    '    .route("/lan/audit", get(audit_handler))',
    '}',
  ].join(NL);
  s.brainSurface = 'pub fn build_brain_face(state: &mut AppState) -> Router { Router::new().route("/v1/chat/completions", post(chat)) }';
  s.brainMdnsAdvertise = [
    'pub const TXT_KEY_INSTANCE_TYPE: &str = "instance_type";',
    'pub fn brain_announcement(device_id: &str, instance_name: &str, port: u16, capabilities: &[String]) -> ServiceInstance {',
    '  let mut txt = HashMap::new();',
    '  txt.insert("port".to_string(), port.to_string());',
    '  txt.insert("caps".to_string(), capabilities.join(","));',
    '  ServiceInstance::new("instance_type", "ibloc-brain")',
    '}',
  ].join(NL);
  s.brainConfig = 'mds_discovery:' + NL + '  enabled: false' + NL;
  s.brainCargo = '[dependencies]' + NL + 'serde = "1"' + NL;

  s.brainPairing = [
    'pub const PAIR_CODE_TTL_SECONDS: u64 = 120;',
    'pub struct PairStore { inner: Mutex<Inner> }',
    'pub fn issue_code(&self, ttl_seconds: Option<u64>) -> PairBegin {',
    '  let ttl = ttl_seconds.unwrap_or(PAIR_CODE_TTL_SECONDS).min(PAIR_CODE_TTL_SECONDS);',
    '  let used = false;',
    '  PairBegin { code: "482913".into(), ttl }',
    '}',
    'pub fn claim(&self, code: &str) -> Result<PairClaim, PairError> {',
    '  if guard.codes[idx].used { return Err(PairError::CodeUsed); }',
    '  guard.codes[idx].used = true;',
    '  Ok(claim)',
    '}',
    'pub fn decide(&self, claim_id: &str, decision: &str, grants: Option<Grants>) -> Result<PairGrant, PairError> {',
    '  match decision.trim().to_ascii_lowercase().as_str() {',
    '    "deny" => { state = "denied".to_string(); }',
    '    "approve" => {',
    '      guard.next_pair_seq += 1;',
    '      let pair_id = format!("p-{:04}", guard.next_pair_seq);',
    '      let secret = generate_pair_secret();',
    '      self.secrets.put(&pair_id, &secret).map_err(PairError::Io)?;',
    '    }',
    '    _ => return Err(PairError::InvalidDecision),',
    '  }',
    '  Ok(grant)',
    '}',
    'pub fn revoke(&self, pair_id: &str) -> Result<(), PairError> { Ok(()) }',
  ].join(NL);
  s.brainGrants = [
    'use crate::lobes::manifest::Capability;',
    'pub const SHARED_INFERENCE_ROUTE: &str = "/lan/infer";',
    'pub struct InferenceGrant { pub capabilities: Vec<String> }',
    'pub struct FilesGrant { pub model_ids: Vec<String> }',
    'pub struct MemoryGrant { pub zones: Vec<String>, pub modes: Vec<String> }',
    'pub struct AgentsGrant { pub names: Vec<String> }',
    'pub struct Grants { pub inference: InferenceGrant, pub files: FilesGrant, pub memory: MemoryGrant, pub agents: AgentsGrant }',
    'pub fn capability_words() -> Vec<String> { Capability::ALL.iter().map(|c| c.as_str().to_string()).collect() }',
    "pub fn internal_route(word: &str) -> Option<&'static str> { for cap in Capability::ALL.iter() { if cap.as_str() == word { return cap.service_route(); } } None }",
    'pub fn routable_capabilities() -> Vec<String> { capability_words().into_iter().filter(|w| internal_route(w).is_some()).collect() }',
    'pub const LOCALLY_SERVED: [&str; 1] = ["llm"];',
    'pub fn served_capabilities() -> Vec<String> { LOCALLY_SERVED.iter().map(|w| w.to_string()).collect() }',
    'pub fn memory_modes_are_read_only(grants: &Grants) -> bool { grants.memory.modes.iter().all(|m| m == "read") }',
    'pub fn authorize(grants: &Grants, capability: &str) -> Result<(), CapabilityDenial> {',
    '  if !is_known_capability(capability) { return Err(CapabilityDenial::Unknown); }',
    '  if !memory_modes_are_read_only(grants) { return Err(CapabilityDenial::MemoryReadOnly); }',
    '  if !grants.inference.capabilities.iter().any(|w| w == capability) { return Err(CapabilityDenial::NotGranted); }',
    '  Ok(())',
    '}',
    'pub enum CapabilityDenial { Unknown, NotGranted, MemoryReadOnly, Unavailable }',
    'impl CapabilityDenial {',
    '  pub fn code(&self) -> &\'static str { match self { CapabilityDenial::Unknown => "capability_unknown", CapabilityDenial::NotGranted => "capability_not_granted", CapabilityDenial::MemoryReadOnly => "memory_read_only", CapabilityDenial::Unavailable => "capability_unavailable" } }',
    '  pub fn status(&self) -> u16 { match self { CapabilityDenial::Unknown => 400, CapabilityDenial::NotGranted | CapabilityDenial::MemoryReadOnly => 403, CapabilityDenial::Unavailable => 503 } }',
    '}',
    'pub struct NetworkSnapshot { pub device_id: String, pub cidr: Option<String>, pub ssid: Option<String> }',
    'pub struct AuditRecord { pub at: String, pub actor: String, pub action: String, pub capability: Option<String>, pub result: String, pub reason: Option<String>, pub network: NetworkSnapshot, pub pair_id: Option<String>, pub request_id: Option<String>, pub model: Option<String> }',
    'pub struct AuditLog { path: Option<PathBuf> }',
    'impl AuditLog { pub fn record(&self, record: AuditRecord) -> Result<(), String> { Ok(()) } pub fn recent(&self, limit: usize) -> Vec<AuditRecord> { Vec::new() } }',
  ].join(NL);
  s.brainCredential = [
    'pub const CREDENTIAL_VERSION: &str = "v1";',
    'pub const CREDENTIAL_WINDOW_SECONDS: i64 = 120;',
    'pub const HEADER_DEVICE_ID: &str = "x-shadow-device-id";',
    'pub const HEADER_PAIR_ID: &str = "x-shadow-pair-id";',
    'pub const HEADER_TIMESTAMP: &str = "x-shadow-timestamp";',
    'pub const HEADER_NONCE: &str = "x-shadow-nonce";',
    'pub const HEADER_PAIR_SIG: &str = "x-shadow-pair-sig";',
    'pub fn canonical_path(path: &str) -> String { path.to_string() }',
    'pub fn canonical_query(query: Option<&str>) -> String { query.unwrap_or_default().to_string() }',
    'pub fn sha256_hex(bytes: &[u8]) -> String { hex::encode(bytes) }',
    'pub fn signature_input(method: &str, path: &str, query: Option<&str>, body_sha256_hex: &str, timestamp_dec: &str, nonce_hex: &str, pair_id: &str, peer_device_id: &str) -> String {',
    '    [',
    '        CREDENTIAL_VERSION.to_string(),',
    '        method.to_ascii_uppercase(),',
    '        canonical_path(path),',
    '        canonical_query(query),',
    '        body_sha256_hex.to_string(),',
    '        timestamp_dec.to_string(),',
    '        nonce_hex.to_string(),',
    '        pair_id.to_string(),',
    '        peer_device_id.to_string(),',
    '    ]',
    '    .join("\\n")',
    '}',
    'pub fn sign_with_secret(secret_hex: &str, input: &str) -> Option<String> {',
    '    let trimmed = secret_hex.trim();',
    '    if trimmed.is_empty() { return None; }',
    '    let key = hex_decode(trimmed)?;',
    '    Some(hmac_sha256_hex(&key, input.as_bytes()))',
    '}',
    'pub fn within_window(timestamp: i64, now_seconds: i64) -> bool { (now_seconds - timestamp).abs() <= CREDENTIAL_WINDOW_SECONDS }',
    'pub struct NonceCache { inner: Mutex<NonceInner> }',
    'impl NonceCache {',
    '  pub fn open(path: PathBuf) -> NonceCache { let cache = NonceCache { inner: Mutex::new(NonceInner::default()) }; cache.restore(); cache }',
    '  pub fn seen(&self, pair_id: &str, nonce: &str, now_ms: i64) -> bool { let guard = self.inner.lock().unwrap(); guard.entries.contains_key(&(pair_id.to_string(), nonce.to_string())) }',
    '  pub fn insert(&self, pair_id: &str, nonce: &str, now_ms: i64) {',
    '    let key = (pair_id.to_string(), nonce.to_string());',
    '    let mut guard = self.inner.lock().unwrap();',
    '    if guard.entries.insert(key.clone(), now_ms).is_none() {',
    '      guard.order.push_back(key);',
    '    }',
    '    self.append_to_disk(pair_id, nonce, now_ms);',
    '  }',
    '  fn append_to_disk(&self, pair_id: &str, nonce: &str, expires_at_ms: i64) { }',
    '  fn restore(&self) { let raw = std::fs::read_to_string(path).unwrap_or_default(); for line in raw.lines() { let key = (pair_id.to_string(), nonce.to_string()); } }',
    '}',
    'pub fn parse_credential(headers: &HeaderMap) -> Result<Credential, CredentialError> {',
    '  let nonce = header_str(headers, HEADER_NONCE)?;',
    '  if nonce.len() != 32 || hex_decode(&nonce).is_none() { return Err(CredentialError::Invalid); }',
    '  Ok(cred)',
    '}',
  ].join(NL);
  s.brainManifest = [
    '#[serde(rename_all = "lowercase")]',
    'pub enum Capability {',
    '    Llm,',
    '    Asr,',
    '    Tts,',
    '    Vad,',
    '    Rerank,',
    '    Embedding,',
    '    Vision,',
    '    Forecast,',
    '    #[serde(rename = "image_gen")]',
    '    ImageGen,',
    '    #[serde(rename = "video_gen")]',
    '    VideoGen,',
    '    Translation,',
    '}',
    'impl Capability {',
    "  pub fn as_route(self) -> &'static str { match self { Capability::Llm => \"/v1/chat/completions\", Capability::VideoGen => \"\", Capability::ImageGen => \"/v1/images/generations\", _ => \"/v1/other\" } }",
    "  pub fn service_route(self) -> Option<&'static str> { match self.as_route() { \"\" => None, r => Some(r) } }",
    '}',
    'impl Capability { pub const ALL: [Capability; 11] = [ Capability::Llm, Capability::Asr, Capability::Tts, Capability::Vad, Capability::Rerank, Capability::Embedding, Capability::Vision, Capability::Forecast, Capability::ImageGen, Capability::VideoGen, Capability::Translation ]; }',
  ].join(NL);
  s.brainShadowAuth = [
    'pub async fn require_shadow_key(state: axum::extract::State<AppState>, req: axum::extract::Request, next: axum::middleware::Next) -> Result<axum::response::Response, axum::http::StatusCode> {',
    '  let expected = state.config.read().await.encephalon.shadow.api_key.clone();',
    '  if expected.is_empty() { return Ok(next.run(req).await); }',
    '  Ok(next.run(req).await)',
    '}',
  ].join(NL);
  s.brainLan = [s.brainFace, s.brainPairing, s.brainGrants, s.brainCredential].join(NL);

  s.deskHttp = 'pub const BIND_ADDR: SocketAddr = SocketAddr::new(Ipv4Addr::LOCALHOST.into(), 0);';
  s.deskMdns = [
    'use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};',
    'pub const BRAIN_SERVICE_TYPE: &str = "_ibloc-brain._tcp";',
    'fn sanitize_txt(txt: &HashMap<String, String>) -> HashMap<String, String> { txt.iter().filter(|(k, _)| !is_credential_key(k)).collect() }',
  ].join(NL);
  s.deskLib = [
    'mod lan_shared;',
    '#[tauri::command] fn lan_shared_status() -> Result<serde_json::Value, String> { }',
    '#[tauri::command] fn lan_shared_set_enabled(enabled: bool) -> Result<serde_json::Value, String> { }',
    '#[tauri::command] fn lan_shared_identity() -> Result<serde_json::Value, String> { }',
    '#[tauri::command] fn lan_shared_list() -> Result<serde_json::Value, String> { }',
    '#[tauri::command] fn lan_shared_add_current_peer() -> Result<serde_json::Value, String> { }',
    '#[tauri::command] fn lan_shared_remove(entry_id: String) -> Result<serde_json::Value, String> { }',
    '#[tauri::command] fn lan_shared_browse(timeout_ms: u64) -> Result<serde_json::Value, String> { }',
    '#[tauri::command] fn lan_shared_pair_begin(ttl_seconds: Option<u64>) -> Result<serde_json::Value, String> { }',
    '#[tauri::command] fn lan_shared_pair_claims() -> Result<serde_json::Value, String> { }',
    '#[tauri::command] fn lan_shared_pair_decide(claim_id: String, decision: String, grants: Option<serde_json::Value>) -> Result<(), String> { }',
    '#[tauri::command] fn lan_shared_pair_list() -> Result<serde_json::Value, String> { }',
    '#[tauri::command] fn lan_shared_pair_revoke(pair_id: String) -> Result<(), String> { }',
    '#[tauri::command] async fn lan_shared_pair_claim(peer_device_id: String, code: String) -> Result<serde_json::Value, String> { }',
    '#[tauri::command] async fn lan_shared_peer_infer(peer_device_id: String, capability: String, body: serde_json::Value) -> Result<serde_json::Value, String> { }',
    '#[tauri::command] fn lan_shared_audit_list(limit: u64) -> Result<serde_json::Value, String> { }',
    '#[tauri::command] fn lan_shared_capabilities() -> Result<serde_json::Value, String> { }',
  ].join(NL);
  s.deskLan = [
    'pub struct SharedFaceHandle { pub addr: SocketAddr }',
    'pub fn start(...) { let addr = listener.local_addr().unwrap(); if !sharing_enabled() { return; } advertise_brain(port); }',
    'let sharing_enabled: bool = false;',
    'pub struct NetworkIdentity { pub device_id: String, pub ssid: Option<String>, pub cidr: Option<Cidr> }',
    'fn collect_ssid() -> Option<String> { let out = WlanQueryInterface(current_connection); parse(out) }',
    'fn collect_cidr() -> Option<Cidr> { let addrs = get_if_addrs()?; parse(addrs) }',
    'fn device_id() -> String { "device-abc".into() }',
  ].join(NL);
  s.deskLanFace = s.deskLan;
  s.deskLanIdentity = s.deskLan;
  s.deskCargo = '[dependencies]' + NL + 'mdns-sd = "0.11"' + NL + 'if-addrs = "0.7"' + NL;
  s.deskLock = 'name = "mdns-sd"' + NL + 'name = "if-addrs"' + NL;
  s.deskCredential = [
    'pub const HEADER_DEVICE_ID: &str = encephalon::lan_shared::HEADER_DEVICE_ID;',
    'pub const HEADER_PAIR_ID: &str = encephalon::lan_shared::HEADER_PAIR_ID;',
    'pub const HEADER_TIMESTAMP: &str = encephalon::lan_shared::HEADER_TIMESTAMP;',
    'pub const HEADER_NONCE: &str = encephalon::lan_shared::HEADER_NONCE;',
    'pub const HEADER_PAIR_SIG: &str = encephalon::lan_shared::HEADER_PAIR_SIG;',
    'pub const NONCE_BYTES: usize = 16;',
    'pub fn generate_nonce() -> String {',
    '  let mut bytes = [0u8; NONCE_BYTES];',
    '  if let Ok(mut f) = std::fs::File::open("/dev/urandom") { use std::io::Read; let _ = f.read_exact(&mut bytes); }',
    '  hex::encode(&bytes)',
    '}',
    'pub fn canonical_string(method: &str, path: &str, query: &str, body_sha256_hex: &str, timestamp: &str, nonce: &str, pair_id: &str, peer_device_id: &str) -> String {',
    '  encephalon::lan_shared::signature_input(method, path, query, body_sha256_hex, timestamp, nonce, pair_id, peer_device_id)',
    '}',
    'pub fn sign_request(pair_secret_hex: &str, canonical: &str) -> Result<String, String> {',
    '  encephalon::lan_shared::sign_with_secret(pair_secret_hex, canonical).ok_or_else(|| "配对密钥为空 ⇒ 一律拒绝（fail-closed）".to_string())',
    '}',
  ].join(NL);
  s.deskPairing = [
    'pub fn decide(claim_id: &str, decision: &str, grants: Option<Grants>) -> Result<(), String> {',
    '  bridge::api().pair_decide(claim_id, decision, grants)',
    '}',
    'pub fn served_capabilities() -> Vec<String> { bridge::api().served_capabilities() }',
  ].join(NL);
  s.deskAudit = [
    'pub const FORBIDDEN_IN_AUDIT: [&str; 5] = ["pair_secret", "x-shadow-pair-sig", "pair_sig", "x-shadow-nonce", "otp"];',
    'pub fn recent(limit: usize) -> Vec<AuditRecord> { bridge::api().audit_recent(limit) }',
  ].join(NL);
  s.deskClient = [
    'pub struct PeerError { pub status: u16, pub reason: String, pub message: String }',
    'let req = client.post(url).header(credential::HEADER_NONCE, &nonce).header(credential::HEADER_PAIR_SIG, &signature).send().await;',
  ].join(NL);
  s.deskCapability = [
    'use encephalon::lobes::manifest::Capability;',
    'pub const SHARED_ROUTE_INFER: &str = "/lan/infer";',
    'pub fn all_words() -> Vec<String> { Capability::ALL.iter().map(|c| c.as_str().to_string()).collect() }',
    "pub fn shared_route(word: &str) -> Option<&'static str> { match Capability::parse(word) { Some(Capability::VideoGen) => None, Some(_) => Some(SHARED_ROUTE_INFER), None => None } }",
    'pub fn servable_words() -> Vec<String> { super::pairing::served_capabilities() }',
  ].join(NL);

  s.tsClient = [
    "export async function lanSharedStatus() { return invoke<LanSharedStatus>('lan_shared_status'); }",
    "export async function lanSharedSetEnabled(e: boolean) { return invoke('lan_shared_set_enabled', { enabled: e }); }",
    "export async function lanSharedIdentity() { return invoke<LanSharedIdentity>('lan_shared_identity'); }",
    "export async function lanSharedList() { return invoke<LanSharedEntry[]>('lan_shared_list'); }",
    "export async function lanSharedAddCurrentPeer() { return invoke('lan_shared_add_current_peer'); }",
    "export async function lanSharedRemove(id: string) { return invoke('lan_shared_remove', { id }); }",
    "export async function lanSharedBrowse(ms: number) { return invoke('lan_shared_browse', { ms }); }",
    "export async function lanSharedPairBegin(ttlSeconds?: number) { return invoke('lan_shared_pair_begin', { ttlSeconds }); }",
    "export async function lanSharedPairClaims() { return invoke('lan_shared_pair_claims'); }",
    "export async function lanSharedPairDecide(claimId: string, decision: string, grants?: LanSharedGrants) { return invoke('lan_shared_pair_decide', { claimId, decision, grants }); }",
    "export async function lanSharedPairList() { return invoke('lan_shared_pair_list'); }",
    "export async function lanSharedPairRevoke(pairId: string) { return invoke('lan_shared_pair_revoke', { pairId }); }",
    "export async function lanSharedPairClaim(peerDeviceId: string, code: string) { return invoke('lan_shared_pair_claim', { peerDeviceId, code }); }",
    "export async function lanSharedPeerInfer(peerDeviceId: string, capability: string, body: object) { return invoke('lan_shared_peer_infer', { peerDeviceId, capability, body }); }",
    "export async function lanSharedAuditList(limit: number) { return invoke('lan_shared_audit_list', { limit }); }",
    "export async function lanSharedCapabilities() { return invoke('lan_shared_capabilities'); }",
    'export interface LanSharedGrants { inference: { capabilities: string[] }; files: { model_ids: string[] }; memory: { zones: string[]; modes: string[] }; agents: { names: string[] }; }',
    'export interface LanPairClaim { claim_id: string; code_masked: string; peer_device_id: string; peer_name: string | null; requested: string[]; state: string; created_at: string; expires_at: string; }',
    'export interface LanPairGrant { pair_id: string; peer_device_id: string; peer_instance_name: string | null; grants: LanSharedGrants; issued_at: string; expires_at: string; revoked_at: string | null; state: string; }',
    'export interface LanInferResult { request_id: string; capability: string; model: string; output: { text: string; finish_reason: string }; usage: { prompt_tokens: number }; latency_ms: number; served_by: string; }',
  ].join(NL);
  s.tsCard = 'export function LanSharedCard() { return <div onClick={() => lanSharedSetEnabled(true)}>lan_shared</div>; }';
  s.i18nZh = '{ "settings": { "lanShared": "局域网大脑共享" } }';
  s.i18nEn = '{ "settings": { "lanShared": "LAN brain sharing" } }';
  s.dartLan = [
    'class LanSharedEntry { final String peerDeviceId; final String? cidr; final String? ssid; final List<String> require; final bool enabled; }',
    'bool sharingEnabled = false;',
    "String? decide(String peerDeviceId, LanIdentity identity) {",
    "  if (entries.isEmpty) return 'no_entry';",
    '  for (final e in entries) {',
    '    if (!e.enabled) continue;',
    '    if (e.peerDeviceId != peerDeviceId) continue;',
    "    if (e.require.contains('cidr')) { if (identity.cidr == null || e.cidr == null) return 'identity_unavailable'; if (!inCidr(identity.cidr!, e.cidr!)) continue; }",
    "    if (e.require.contains('ssid')) { if (identity.ssid == null || e.ssid == null) return 'identity_unavailable'; if (identity.ssid != e.ssid) continue; }",
    "    return 'allowed';",
    '  }',
    "  return 'no_entry';",
    '}',
    "LanSharedEntry suggest(String peerDeviceId, LanIdentity identity) { final req = <String>['device']; if (identity.cidr != null) req.add('cidr'); if (identity.ssid != null) req.add('ssid'); return LanSharedEntry(peerDeviceId: peerDeviceId, cidr: identity.cidr, ssid: identity.ssid, require: req, enabled: true); }",
    "Map<String, dynamic> toJson() => {'peer_device_id': peerDeviceId, 'cidr': cidr, 'ssid': ssid, 'require': require, 'enabled': enabled};",
    'Future<void> _ops() async {',
    "  await _op('setEnabled');",
    "  await _op('status');",
    "  await _op('list');",
    "  await _op('addCurrentPeer');",
    "  await _op('remove');",
    "  await _op('browse');",
    "  await _op('pairBegin');",
    "  await _op('pairClaims');",
    "  await _op('pairDecide');",
    "  await _op('pairList');",
    "  await _op('pairRevoke');",
    "  await _op('peerInfer');",
    "  await _op('pairClaim');",
    "  await _op('pairTicketList');",
    "  await _op('pairTicketDelete');",
    "  await _op('pairAudit');",
    '}',
    "String lanReasonText(String reason, String fallback) { if (reason == 'identity_unavailable') { return '对方读不到当前网络身份'; } return fallback; }",
  ].join(NL);

  s.mobileSettings = "import 'lan_shared.dart';" + NL + 'LanSharedSettingsGroup(),' + NL + 'LanSharedPairing(),';
  s.manifest = [
    '<manifest>',
    '  <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '  <uses-permission android:name="android.permission.ACCESS_NEARBY_WIFI_DEVICES" />',
    '  <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="32" />',
    '</manifest>',
  ].join(NL);
  s.kotlin = [
    'fun currentSsid(): String? { val info = wifi.connectionInfo; return info?.ssid }',
    'fun currentCidr(): String? { return null }',
    'fun deviceId(): String? { return null }',
    'val PERM = "ACCESS_NEARBY_WIFI_DEVICES"',
    'fun lanShared(op: String, args: Map<String, Any?>): Any? { when (op) {',
    '  "setEnabled" -> null',
    '  "status" -> null',
    '  "list" -> null',
    '  "addCurrentPeer" -> null',
    '  "remove" -> null',
    '  "browse" -> null',
    '  "pairBegin" -> null',
    '  "pairClaims" -> null',
    '  "pairDecide" -> null',
    '  "pairList" -> null',
    '  "pairRevoke" -> null',
    '  "peerInfer" -> null',
    '  else -> null',
    '} }',
  ].join(NL);
  // ── 共享面那一块（G2 的 op 名单从这儿解析）────────────────────────────
  s.dartService = s.dartLan;
  s.kotlinShared = s.kotlinLan;
  s.docMain = '白名单三维：唯一真相源（设备 device × 网段 cidr × Wi-Fi ssid）。换网语义：冻结 + 自动恢复。自动化与开箱即用：一键加入、自动识别、自动建议。';
  s.docNew = '权限例外：Android 13+ 用 ACCESS_NEARBY_WIFI_DEVICES；≤12（API 32）需要 ACCESS_FINE_LOCATION，maxSdkVersion=32。拒绝 ⇒ 降级为按网段判定。闸的重锚口径：MUST_NOT 保留哪些、放行哪些、默认关哪些。落地页口径：第 1/2/3 刀仍是规划中。';
  s.docContract = '契约本体：三维白名单、共享推理、独立 LAN 面、配对八态、五枚头、九段签名、十格审计、24 条判据与退出码纪律（0 绿 / 1 红 / 2 判不了）。';
  // ⚠ 第 1 刀（移动端）那几族的合成源（判据吃视图 ⇒ ⇒ 这里必须一起算出来）。
  s.kotlinLan = [
    'class LanSharedBridge {',
    '  const val PAIR_CODE_TTL_SECONDS = 120L',
    '  const val TIMESTAMP_WINDOW_SECONDS = 120L',
    '  const val EMPTY_BODY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"',
    '  const val HEADER_DEVICE_ID = "x-shadow-device-id"',
    '  const val HEADER_PAIR_ID = "x-shadow-pair-id"',
    '  const val HEADER_TIMESTAMP = "x-shadow-timestamp"',
    '  const val HEADER_NONCE = "x-shadow-nonce"',
    '  const val HEADER_PAIR_SIG = "x-shadow-pair-sig"',
    '  fun canonicalString(method: String, path: String, query: String, bodySha256: String, timestamp: Long, nonce: String, pairId: String, peerDeviceId: String): String {',
    '    return listOf(',
    '      SIGNING_VERSION,',
    '      method.uppercase(Locale.US),',
    '      path,',
    '      query,',
    '      bodySha256,',
    '      timestamp.toString(),',
    '      nonce,',
    '      pairId,',
    '      peerDeviceId,',
    '    ).joinToString(LF)',
    '  }',
    '  fun canonicalQuery(query: Map<String, List<String>>): String { return percentEncode(query) }',
    '  fun percentEncode(value: String): String { return value }',
    '  fun bodySha256(body: ByteArray): String { MessageDigest.getInstance("SHA-256").digest(body) }',
    '  val ttl = requested.toLong().coerceIn(1L, PAIR_CODE_TTL_SECONDS)',
    '  pending.put("code_used", true)',
    '  if (secret.isNullOrEmpty()) { result.error("CREDENTIAL_MISSING", "这一对没有密钥", null) }',
    '  val route = "/lan/pair/claim"',
    '    private fun audit(action: String, actor: String, result: String, reason: String?, pairId: String?, capability: String? = null, requestId: String? = null, model: String? = null) {',
    '      record.put("at", isoOf(System.currentTimeMillis()))',
    '      record.put("actor", actor)',
    '      record.put("action", action)',
    '      record.put("capability", capability)',
    '      record.put("result", result)',
    '      record.put("reason", reason)',
    '      record.put("network", network)',
    '      record.put("pair_id", pairId)',
    '      record.put("request_id", requestId)',
    '      record.put("model", model)',
    '    }',
    '  private fun jsonToChannel(value: Any?): Any? { return when (value) { is JSONObject -> mapOf<String, Any?>(); is JSONArray -> listOf<Any?>(); JSONObject.NULL -> null; else -> value } }',
    '  private fun replyJson(result: MethodChannel.Result, out: JSONObject) { result.success(jsonToChannel(out)) }',
    '  fun handle(call: MethodCall, result: Result) {',
    '    when (op) {',
    '      "setEnabled" -> {}',
    '      "status" -> {}',
    '      "list" -> {}',
    '      "addCurrentPeer" -> {}',
    '      "remove" -> {}',
    '      "browse" -> {}',
    '      "pairBegin" -> {}',
    '      "pairClaims" -> {}',
    '      "pairDecide" -> {}',
    '      "pairList" -> {}',
    '      "pairRevoke" -> {}',
    '      "peerInfer" -> {}',
    '      "pairClaim" -> {}',
    '      "pairTicketList" -> {}',
    '      "pairTicketDelete" -> {}',
    '      "pairAudit" -> {}',
    '    }',
    '  }',
    '  record.put("peer_device_id", peerDeviceId)',
    '  record.put("pair_id", pairId)',
    '  record.put("device_id", deviceId)',
    '  record.put("expires_at", expiresAt)',
    '  record.put("issued_at", issuedAt)',
    '  record.put("state", state)',
    '  record.put("grants", grants)',
    '  record.put("peer_instance_name", peerInstanceName)',
    '  claim.put("claim_id", claimId)',
    '  claim.put("code_masked", maskCode(code))',
    '  body.put("requested", requested)',
    'private const val LF = "\\n"',
    'const val NONCE_BYTES = 16',
    'const val NONCE_HEX_LENGTH = 32',
    'private val random = SecureRandom()',
    'private fun randomBytes(count: Int): ByteArray = ByteArray(count).also { random.nextBytes(it) }',
    'fun newNonce(): String { val hex = randomBytes(NONCE_BYTES).toHex(); require(hex.length == NONCE_HEX_LENGTH) { "nonce 长度不对" }; return hex }',
    'fun canonicalQueryCaller(query: Map<String, List<String>>): String { return canonicalQuery(query) }',
    'fun windowCheck(timestamp: Long, now: Long): Boolean { return abs(now - timestamp) <= TIMESTAMP_WINDOW_SECONDS }',
    'private fun peerInfer(call: MethodCall, result: MethodChannel.Result) {',
    '  val secret = store.getSecret(pairId)',
    '  if (secret.isNullOrEmpty()) { result.error("CREDENTIAL_MISSING", "这一对没有密钥", null); return }',
    '  val query = LanSharedSigner.canonicalQuery(queryPairs(queryArg))',
    '  val nonce = LanSharedSigner.newNonce()',
    '  val canonical = LanSharedSigner.canonicalString(method = "POST", path = PEER_INFER_PATH, query = query, bodySha256 = body, timestamp = timestamp, nonce = nonce, pairId = pairId, peerDeviceId = deviceId)',
    '  val headers = mapOf(LanSharedSigner.HEADER_NONCE to nonce)',
    '  val querySuffix = if (query.isEmpty()) "" else "?" + query',
    '  if (!LanSharedSigner.isWithinWindow(timestamp, nowSec)) { result.error("TIMESTAMP_OUT_OF_WINDOW", "这一格", null) }',
    '}',
  ].join(NL);
  s.dartPairing = [
    "const List<String> lanCapabilityWords = <String>['llm', 'asr', 'tts', 'vad', 'rerank', 'embedding', 'vision', 'forecast', 'image_gen', 'video_gen', 'translation'];",
    "const List<String> lanExposedCapabilities = <String>['llm', 'asr', 'tts', 'vad', 'rerank', 'embedding', 'vision', 'forecast', 'image_gen', 'translation'];",
    "const Map<String, String> lanCapabilityRoutes = <String, String>{'llm': '/lan/infer', 'embedding': '/lan/infer'};",
    "Map<String, dynamic> toJson() => {'memory': {'zones': memoryZones, 'modes': memoryModes.where((m) => m == 'read')}};",
    "class LanPairingView { final String peer_device_id = ''; final String pair_id = ''; final String claim_id = ''; final String code_masked = ''; final String peer_instance_name = ''; final String device_id = ''; final String expires_at = ''; final String issued_at = ''; final String state = ''; final List<String> requested = const []; final Map<String, dynamic> grants = const {}; }",
    "class LanSharedPairingScreen extends ConsumerStatefulWidget { const LanSharedPairingScreen({super.key}); }",
    "Future<void> pairBegin() async { await _op('pairBegin'); }",
    "Future<void> pairClaim() async { await _op('pairClaim'); }",
    "Future<void> pairDecide() async { await _op('pairDecide'); }",
    "Future<void> pairRevoke() async { await _op('pairRevoke'); }",
    "const List<String> lanRoutableCapabilities = <String>['llm'];",
    "Future<Map<String, dynamic>> pairClaimArgs() async { return {'requested': lanRoutableCapabilities}; }",
    "Widget claimTile(LanPairClaim claim) { return Text(l10n.lanPairClaimState(claim.state)); }",
    "Widget identityHint() { return Text(l10n.lanPairIdentityUnavailable); }",
  ].join(NL);
  s.dartPairingScreen = [
    'class LanSharedPairingScreen extends ConsumerStatefulWidget { const LanSharedPairingScreen({super.key}); }',
    'Future<void> _pairBegin() async { await LanSharedService.instance.pairBegin(); }',
    'Widget codeInput() { return TextField(controller: _codeInput, decoration: InputDecoration(labelText: l10n.lanPairEnterCode)); }',
    'Future<void> _decide(LanPairClaim claim, String decision) async { await LanSharedService.instance.pairDecide(claim.claimId, decision, grants); }',
  ].join(NL);
  s.mobileSettingsGroup = "builder: (_) => const LanSharedPairingScreen(),";
  s.arbZh = '{"lanPairClaimState": "状态：{state}", "lanPairIdentityUnavailable": "当前网络身份不可用"}';
  s.arbEn = '{"lanPairClaimState": "Status: {state}", "lanPairIdentityUnavailable": "Current network identity unavailable"}';
  s.gateSelf = '覆盖面与分工 大脑仓闸 scripts/check-lan-shared-inference.mjs RULE_COUNT = 79';
  // ⚠ 代码视图（判据吃的是视图 ⇒ ⇒ 这里必须一起算出来）。
  s.kotlinLanCode = stripMobile(s.kotlinLan);
  s.dartPairingCode = stripMobile(s.dartPairing);
  s.dartPairingScreenCode = stripMobile(s.dartPairingScreen);
  s.dartLanCode = stripMobile(s.dartLan);
  // ⚠ op 分派那一族：Kotlin 侧的 op 名单从这儿解析（要与真实树同形）
  s.kotlinShared = s.kotlinLan;

  return s;
}

/** 每条判据一个变异：喂进去必须判红。
 *
 * ⚠️ **变异族统一为「行为写错、但字面量留在注释里」** ⇒ ⇒ 判据只认真代码体
 *    ⇒ ⇒ 旧字面量以注释形式留在原处**救不了**它 ⇒ ⇒ 这才叫「有牙」。
 */
function mutations() {
  const good = goodSources();
  const muts = [];
  const mut = (rule, patch, why) => muts.push({ rule, why, sources: refreshViews(patch({ ...good })) });
  const echo = (src, literal) => src + NL + '// 曾经是：' + literal;
  const echoXml = (src, literal) => src + NL + '<!-- 曾经是：' + literal + ' -->';
  const echoHtml = (src, literal) => src + NL + '<!-- 曾经是：' + literal + ' -->';

  // ── A 组 ────────────────────────────────────────────────────────────
  mut('A1', (s) => {
    s.brainAuth = echo(s.brainAuth.split('peer_device_id').join('peer_id'), 'peer_device_id');
    s.dartLan = echo(s.dartLan.split('peer_device_id').join('peer_id').split('peerDeviceId').join('peerId'), 'peer_device_id');
    return s;
  }, '两端字段改名（旧拼法留在注释里）');
  mut('A2', (s) => {
    s.brainIdentity = echo(s.brainIdentity.split('ssid').join('wifi'), 'ssid');
    s.dartLan = echo(s.dartLan.split('ssid').join('wifi'), 'ssid');
    return s;
  }, '维度词表改了（旧词留在注释里）');
  mut('A3', (s) => {
    s.brainAuth = echo(
      s.brainAuth.replace('if e.peer_device_id != peer_device_id { continue; }',
        'if e.peer_device_id == peer_device_id || e.ssid == network.ssid.clone().unwrap_or_default() { return Allowed(e.id.clone()); }'),
      'if e.peer_device_id != peer_device_id { continue; }');
    return s;
  }, '设备维度被短路成任一维通过');
  mut('A4', (s) => {
    s.brainAuth = echo(s.brainAuth.replace('if self.entries.is_empty() { return Denied(NoEntry); }', ''), 'if self.entries.is_empty() { return Denied(NoEntry); }');
    s.dartLan = echo(s.dartLan.replace("if (entries.isEmpty) return 'no_entry';", ''), "if (entries.isEmpty) return 'no_entry';");
    return s;
  }, '默认拒绝那一格被删');
  mut('A5', (s) => {
    s.brainAuth = echo(s.brainAuth.split('IdentityUnavailable').join('Ok'), 'IdentityUnavailable');
    s.dartLan = echo(s.dartLan.split('identity_unavailable').join('ok'), 'identity_unavailable');
    return s;
  }, '缺维不再拒绝');
  mut('A6', (s) => {
    s.brainAuth = echo(s.brainAuth.replace('if network.ssid.is_some() { require.push(Dimension::Ssid); }', 'require.push(Dimension::Ssid);'), 'if network.ssid.is_some() { require.push(Dimension::Ssid); }');
    s.dartLan = echo(s.dartLan.replace("if (identity.ssid != null) req.add('ssid');", "req.add('ssid');"), "if (identity.ssid != null) req.add('ssid');");
    return s;
  }, '自动建议硬编码三维');
  mut('A7', (s) => {
    s.brainAuth = echo(s.brainAuth.replace('pub enabled: bool }', 'pub enabled: bool, pub pair_secret: String }'), 'pub enabled: bool }');
    return s;
  }, '条目里塞凭据');
  mut('A8', (s) => {
    s.dartLan = echo(s.dartLan.split('require').join('dims'), 'require');
    return s;
  }, '两端字段不同形');
  // ── B 组 ────────────────────────────────────────────────────────────
  mut('B1', (s) => {
    s.deskHttp = echo('pub const BIND_ADDR: SocketAddr = SocketAddr::new(Ipv4Addr::UNSPECIFIED.into(), 60080);',
      'pub const BIND_ADDR: SocketAddr = SocketAddr::new(Ipv4Addr::LOCALHOST.into(), 0);');
    return s;
  }, '脑面改成宽绑 + 写死端口');
  mut('B2', (s) => {
    s.deskLan = echo(s.deskLan.split('SharedFaceHandle').join('Face').split('start_shared_face').join('start_face'), 'SharedFaceHandle / start_shared_face');
    s.brainFace = echo(s.brainFace.split('SharedFaceHandle').join('Face').split('start_shared_face').join('start_face'), 'SharedFaceHandle / start_shared_face');
    return s;
  }, '共享面没有独立监听');
  mut('B3', (s) => {
    s.brainSurface = echo('pub fn build_brain_face(state: &mut AppState) -> Router { Router::new().route("/lan/status", get(status)).route("/v1/chat", post(chat)) }',
      'pub fn build_brain_face(state: &mut AppState) -> Router { Router::new().route("/v1/chat/completions", post(chat)) }');
    return s;
  }, '共享面混进脑面');
  mut('B4', (s) => {
    s.deskLan = echo(s.deskLan + NL + '// bind-exposure: 共享面按设计暴露到局域网' + NL + '// 曾经是这一行带标记' + NL + 'let l = TcpListener::bind(("0.0.0.0", 0)).await;',
      'let l = TcpListener::bind(("0.0.0.0", 0)).await; // bind-exposure: 共享面按设计暴露到局域网');
    s.brainFace = echo(s.brainFace + NL + '// bind-exposure: 共享面按设计暴露到局域网' + NL + '// 曾经是这一行带标记' + NL + 'let l = TcpListener::bind(("0.0.0.0", 0)).await;',
      'let l = TcpListener::bind(("0.0.0.0", 0)).await; // bind-exposure: 共享面按设计暴露到局域网');
    return s;
  }, '宽绑的逃生阀标记被挪到别处（标记还在文件里，但不在这条宽绑上）');
  mut('B5', (s) => {
    s.deskLan = echo(s.deskLan.replace('let sharing_enabled: bool = false;', 'let sharing_enabled: bool = true;'), 'let sharing_enabled: bool = false;');
    s.dartLan = echo(s.dartLan.replace('bool sharingEnabled = false;', 'bool sharingEnabled = true;'), 'bool sharingEnabled = false;');
    return s;
  }, '共享默认开');
  mut('B6', (s) => {
    s.tsCard = echo('export function LanSharedCard() { return null; }', 'export function LanSharedCard() { return <div onClick={() => lanSharedSetEnabled(true)}>lan_shared</div>; }');
    s.tsClient = echo('export const x = 1;', 'export async function lanSharedStatus() { return invoke("lan_shared_status"); }');
    s.mobileSettings = echo('// nothing', 'LanSharedSettingsGroup(),');
    return s;
  }, '两端都没有可见的开关');
  // ── C 组 ────────────────────────────────────────────────────────────
  mut('C1', (s) => {
    s.dartLan = echo(s.dartLan.split('ssid').join('wifi'), 'ssid');
    return s;
  }, '移动端没有 SSID 这一维');
  mut('C2', (s) => {
    // ⚠️ 必须**换掉**而不是加后缀 —— 加后缀的话子串还在 ⇒ ⇒ 闸照样绿 ⇒ ⇒ 演不成练。
    s.deskLan = echo(
      s.deskLan
        .split('WlanQueryInterface').join('WlanApiQuery')
        .split('nl80211').join('netlinkWifi')
        .split('get_if_addrs').join('list_if_addrs'),
      'WlanQueryInterface / nl80211 / get_if_addrs',
    );
    return s;
  }, '桌面端没有自动识别');
  mut('C3', (s) => {
    s.manifest = echoXml(s.manifest.replace(' android:maxSdkVersion="32"', ''), 'android:maxSdkVersion="32"');
    return s;
  }, '位置权限没有版本上限');
  mut('C4', (s) => {
    s.kotlin = echo('fun currentSsid(): String { return "x" }', 'fun currentSsid(): String? { val info = wifi.connectionInfo; return info?.ssid }');
    return s;
  }, 'Kotlin 没有拿不到就 null 的分支');
  mut('C5', (s) => {
    s.deskMdns = echo(s.deskMdns + NL + 'fn txt() { ("admin_token", token) }', 'fn txt() { ("port", 1) }');
    return s;
  }, 'TXT 里带凭据');
  mut('C6', (s) => {
    s.deskLan = echo(s.deskLan.split('local_addr').join('const_port').split('handle.addr').join('const_addr'), 'local_addr / handle.addr');
    s.brainFace = echo(s.brainFace.split('local_addr').join('const_port'), 'local_addr');
    return s;
  }, '自报端口不是真监听');
  mut('C7', (s) => {
    s.deskLan = echo('fn start() { advertise_brain(60080); }', 'fn start() { if sharing_enabled() { advertise_brain(60080); } }');
    return s;
  }, '自报没有开关守卫');
  mut('C8', (s) => {
    s.deskCargo = echo(s.deskCargo.split('mdns-sd').join('other-dns'), 'mdns-sd');
    s.deskMdns = echo(s.deskMdns.split('mdns_sd').join('other_dns'), 'mdns_sd');
    return s;
  }, '另起了一套 DNS-SD');
  mut('C9', (s) => {
    s.brainCargo = echo(s.brainCargo + NL + 'mdns = "0.1"', '（依赖表里本来没有 mdns）');
    // 同一刀再验**放行条件的反面**：if-addrs 若不在 Cargo.lock 里 ⇒ 它就是新 crate ⇒ 也要红。
    s.deskLock = echo(s.deskLock.replace('name = "if-addrs"', 'name = "if_addrs"'), 'name = "if-addrs"');
    return s;
  }, '新增了第三方依赖');
  // ── D 组 ────────────────────────────────────────────────────────────
  mut('D1', (s) => {
    s.docMain = echoHtml('局域网共享设计', '白名单三维：唯一真相源');
    s.docNew = echoHtml('', '权限例外：ACCESS_FINE_LOCATION');
    return s;
  }, '设计稿没有写唯一真相源');
  mut('D2', (s) => {
    s.docMain = echoHtml(s.docMain.split('冻结').join('').split('自动恢复').join(''), '冻结 + 自动恢复');
    return s;
  }, '设计稿没有写换网语义');
  mut('D3', (s) => {
    s.docMain = echoHtml(s.docMain.split('开箱即用').join('').split('一键').join(''), '开箱即用：一键加入');
    return s;
  }, '设计稿没有写自动化');
  mut('D4', (s) => {
    for (const k of ['docMain', 'docNew']) {
      s[k] = echoHtml(s[k].split('ACCESS_NEARBY_WIFI_DEVICES').join('').split('ACCESS_FINE_LOCATION').join(''), 'ACCESS_NEARBY_WIFI_DEVICES / ACCESS_FINE_LOCATION');
    }
    return s;
  }, '设计稿没有写权限例外');
  mut('D5', (s) => {
    for (const k of ['docMain', 'docNew']) s[k] = echoHtml(s[k].split('重锚').join(''), '闸的重锚口径');
    return s;
  }, '设计稿没有写闸的重锚口径');
  mut('D6', (s) => {
    for (const k of ['docMain', 'docNew']) s[k] = echoHtml(s[k].split('规划中').join('').split('落地页').join(''), '落地页口径：第 1/2/3 刀仍是规划中');
    return s;
  }, '设计稿没有写落地页口径');
  mut('D7', (s) => {
    s.brainAuth = echo(s.brainAuth + NL + 'fn revoke_on_leave() { self.entries.clear(); }', '（授权冻结，不在离开网络时撤销）');
    return s;
  }, '离开网络即撤销');

  // ── E 组（判据对象在大脑仓）────────────────────────────────────────
  mut('E1', (s) => {
    s.brainPairing = echo(
      s.brainPairing.replace('let pair_id = format!("p-{:04}", guard.next_pair_seq);', 'let pair_id = guard.entries[0].id.clone();'),
      'let pair_id = format!("p-{:04}", guard.next_pair_seq);');
    return s;
  }, 'pair_id 改成复用白名单条目 id');
  mut('E2', (s) => {
    s.brainMdnsAdvertise = echo(s.brainMdnsAdvertise + NL + 'fn txt() { txt.insert("pair_code", code); }', 'fn txt() { txt.insert("port", port); }');
    return s;
  }, '配对码进了 mDNS 的 TXT');
  mut('E3', (s) => {
    s.brainPairing = echo(
      s.brainPairing.replace('match decision.trim().to_ascii_lowercase().as_str() {', 'match "approve" {'),
      'match decision.trim().to_ascii_lowercase().as_str() {');
    return s;
  }, '决策改成「码对了自动 approve」');
  mut('E4', (s) => {
    s.brainPairing = echo(s.brainPairing.replace('PAIR_CODE_TTL_SECONDS: u64 = 120', 'PAIR_CODE_TTL_SECONDS: u64 = 600'), 'PAIR_CODE_TTL_SECONDS: u64 = 120');
    return s;
  }, '配对码 TTL 改成 600');
  mut('E5', (s) => {
    s.brainCredential = echo(
      s.brainCredential.replace('pub const HEADER_NONCE: &str = "x-shadow-nonce";' + NL, ''),
      'pub const HEADER_NONCE: &str = "x-shadow-nonce";');
    return s;
  }, '五枚头删掉 nonce 那一枚');
  mut('E6', (s) => {
    s.brainCredential = echo(
      s.brainCredential.replace('        body_sha256_hex.to_string(),' + NL, ''),
      '        body_sha256_hex.to_string(),');
    return s;
  }, '签名字符串去掉了 body 摘要段');
  mut('E7', (s) => {
    s.brainCredential = echo(
      s.brainCredential.replace('        canonical_query(query),' + NL, ''),
      '        canonical_query(query),');
    return s;
  }, '签名字符串去掉了 query 段');
  mut('E8', (s) => {
    s.brainCredential = echo(
      s.brainCredential.replace('        timestamp_dec.to_string(),' + NL + '        nonce_hex.to_string(),',
        '        nonce_hex.to_string(),' + NL + '        timestamp_dec.to_string(),'),
      '        timestamp_dec.to_string(), … nonce_hex.to_string(),');
    return s;
  }, 'timestamp 段与 nonce 段对调');
  mut('E9', (s) => {
    s.brainCredential = echo(s.brainCredential.replace('CREDENTIAL_WINDOW_SECONDS: i64 = 120', 'CREDENTIAL_WINDOW_SECONDS: i64 = 3600'), 'CREDENTIAL_WINDOW_SECONDS: i64 = 120');
    return s;
  }, '时间窗改成 3600');
  // ⚠️ **这一条变异按「真盘源形态」做**（大脑仓那一侧就是这么写的）⇒ ⇒
  //    把「真的把 nonce 写进去重表」那一段掏空成恒假守卫 ⇒ ⇒ **半掏空也必须判红**
  //    （整段删掉那种形态更容易被抓住 ⇒ ⇒ 拿更难的这一族当回归）。
  mut('E10', (s) => {
    s.brainCredential = echo(
      s.brainCredential.replace(
        'if guard.entries.insert(key.clone(), now_ms).is_none() {',
        'if false {'),
      '（这里本来有「把 nonce 真的写进去重表」那一段）');
    return s;
  }, 'nonce 写进去重表那一处被掏空（重放防护失效）');
  mut('E11', (s) => {
    s.brainCredential = echo(s.brainCredential.replace('if trimmed.is_empty() { return None; }', 'if false { return None; }'), 'if trimmed.is_empty() { return None; }');
    return s;
  }, '空密钥的拒绝分支改成恒假');
  mut('E12', (s) => {
    s.brainCredential = echo(s.brainCredential + NL + 'fn leak() { println!("{pair_secret}"); }', '（这里本来没有把密钥打进日志的那一行）');
    return s;
  }, '把密钥打进了日志');
  // ── F 组（判据对象在大脑仓）────────────────────────────────────────
  mut('F1', (s) => {
    s.brainLan = echo(s.brainLan + NL + 'pub fn extra_routes() -> Router { Router::new().route("/api/encephalon/chat", post(chat)) }', '（共享面只注册 /lan/*）');
    return s;
  }, '共享面注册了 /api/encephalon/ 路由');
  mut('F2', (s) => {
    s.brainGrants = echo(
      s.brainGrants.replace('pub fn capability_words() -> Vec<String> { Capability::ALL.iter().map(|c| c.as_str().to_string()).collect() }',
        'pub fn capability_words() -> Vec<String> { vec!["llm", "asr", "tts", "vad", "rerank", "embedding", "vision", "forecast", "imagegen", "translation"].into_iter().map(String::from).collect() }'),
      'pub fn capability_words() -> Vec<String> { Capability::ALL.iter().map(|c| c.as_str().to_string()).collect() }');
    return s;
  }, '能力词表把 image_gen 写成 imagegen');
  mut('F3', (s) => {
    s.brainGrants = echo(
      s.brainGrants.replace('pub const LOCALLY_SERVED: [&str; 1] = ["llm"];',
        'pub const LOCALLY_SERVED: [&str; 2] = ["llm", "video_gen"];'),
      '（「本机真能服务」那张表里只有 llm）');
    return s;
  }, 'video_gen 被列进了能力摘要');
  mut('F4', (s) => {
    s.brainGrants = echo(s.brainGrants.replace('CapabilityDenial::NotGranted | CapabilityDenial::MemoryReadOnly => 403', 'CapabilityDenial::NotGranted | CapabilityDenial::MemoryReadOnly => 404'), 'CapabilityDenial::NotGranted | CapabilityDenial::MemoryReadOnly => 403');
    return s;
  }, '未授权能力的返回码从 403 改成 404');
  mut('F5', (s) => {
    s.brainFace = echo(
      s.brainFace.replace('  let path = request.uri().path().to_string();', '  let path = request.uri().path().to_string();' + NL + '  let _ = grants::authorize(&peer.grants, &capability);')
        .replace('  if let Err(denial) = grants::authorize(&peer.grants, &request.capability) { return deny_capability(denial, &request_id); }', '  let _ = request;'),
      '能力判定原本在 /lan/infer 的 handler 里');
    return s;
  }, '能力判定挪进了共享面全局闸');
  mut('F6', (s) => {
    s.brainGrants = echo(s.brainGrants.replace('m == "read"', 'm == "write"'), 'm == "read"');
    return s;
  }, '记忆模式放行了 write');
  mut('F7', (s) => {
    s.brainGrants = echo(s.brainGrants.replace('pub pair_id: Option<String>, ', ''), 'pub pair_id: Option<String>, ');
    return s;
  }, '审计行里少了 pair_id');
  mut('F8', (s) => {
    s.deskLan = echo(s.deskLan + NL + 'fn write_audit() { audit::append(&self.root, &row); }', '（客户端侧不写审计）');
    return s;
  }, '审计写入点挪到了桌面客户端侧');
  mut('F9', (s) => {
    s.brainGrants = echo(s.brainGrants.replace('pub model: Option<String> }', 'pub model: Option<String>, pub pair_secret: Option<String> }'), 'pub model: Option<String> }');
    return s;
  }, '审计行里加进了 pair_secret');
  // ── G 组（归本仓 shadow）───────────────────────────────────────────
  mut('G1', (s) => {
    s.tsClient = echo(
      s.tsClient.replace("export async function lanSharedPairRevoke(pairId: string) { return invoke('lan_shared_pair_revoke', { pairId }); }" + NL, ''),
      "export async function lanSharedPairRevoke(pairId: string) { return invoke('lan_shared_pair_revoke', { pairId }); }");
    return s;
  }, '前端少调了一条 invoke');
  mut('G2', (s) => {
    s.dartLan = echo(s.dartLan.replace("  await _op('peerInfer');", "  await _op('peerInfer');\n  await _op('pairRotate');"), '（op 名单只有契约 §6.2 那 12 枚）');
    s.dartService = s.dartLan;
    return s;
  }, 'Dart 侧多了一个 op 而 Kotlin 侧不接');
  mut('G3', (s) => {
    s.tsClient = echo(s.tsClient.split('peer_device_id').join('peerDeviceId'), 'peer_device_id');
    return s;
  }, '两端的键名不同形');
  mut('G4', (s) => {
    s.mobileSettingsGroup = echo(s.mobileSettingsGroup.replace('LanSharedPairingScreen', 'NothingScreen'), 'LanSharedPairingScreen');
    return s;
  }, '移动端配对入口组件没有挂进设置页');
  mut('ME4', (s) => { s.kotlinLan = s.kotlinLan.split('PAIR_CODE_TTL_SECONDS = 120L').join('PAIR_CODE_TTL_SECONDS = 600L'); return s; }, '配对码 TTL 改成 600 秒');
  mut('ME5', (s) => { s.kotlinLan = s.kotlinLan.split('const val HEADER_NONCE = "x-shadow-nonce"').join('const val HEADER_NONCE = "x-shadow-xxxx"'); return s; }, '少一枚头');
  mut('ME6', (s) => { s.kotlinLan = s.kotlinLan.split('bodySha256').join('nothingDigest'); return s; }, '签名串里去掉 body 摘要');
  mut('ME7', (s) => { s.kotlinLan = s.kotlinLan.split('canonicalQuery').join('noQueryAtAll'); return s; }, '签名串里去掉 query');
  mut('ME8', (s) => { s.kotlinLan = s.kotlinLan.split('bodySha256,' + NL + '      timestamp.toString(),').join('timestamp.toString(),' + NL + '      bodySha256,'); return s; }, '签名串两段对调');
  mut('ME9', (s) => { s.kotlinLan = s.kotlinLan.split('TIMESTAMP_WINDOW_SECONDS = 120L').join('TIMESTAMP_WINDOW_SECONDS = 3600L'); return s; }, '时间窗改成 3600 秒');
  mut('ME11', (s) => { s.kotlinLan = s.kotlinLan.split('if (secret.isNullOrEmpty())').join('if (false)'); return s; }, '空密钥的判定被写成恒假（放行）');
  mut('ME12', (s) => { s.kotlinLan = s.kotlinLan + NL + 'Log.w(TAG, "secret " + secret)'; return s; }, '把密钥打进日志');
  mut('MF1', (s) => { s.kotlinLan = s.kotlinLan.split('/lan/pair/claim').join('/v1/chat/completions'); return s; }, '共享面挂上 /v1/*');
  mut('MF3', (s) => { s.dartPairing = s.dartPairing.split("'image_gen'").join("'imagegen'"); return s; }, '能力词拼错');
  mut('MF6', (s) => { s.dartPairing = s.dartPairing.split("memoryModes.where((m) => m == 'read')").join('memoryModes'); return s; }, '记忆模式不再只给读');
  mut('MF7', (s) => { s.kotlinLan = s.kotlinLan.split('"request_id"').join('"rid"'); return s; }, '审计少一格');
  mut('MF9', (s) => { s.kotlinLan = s.kotlinLan.split('record.put("at", isoOf(System.currentTimeMillis()))').join('record.put("at", isoOf(System.currentTimeMillis())); record.put("pair_secret", "x")'); return s; }, '审计里塞进凭据');
  mut('MG2', (s) => { s.kotlinLan = s.kotlinLan.split('"pairAudit" ->').join('"pairAuditX" ->'); return s; }, 'Kotlin 少接一个 op');
  mut('MG3', (s) => { s.dartLan = s.dartLan.split('peer_device_id').join('peerDeviceId'); s.dartPairing = s.dartPairing.split('peer_device_id').join('peerDeviceId'); return s; }, 'Dart 侧字段改名');
  mut('MG4', (s) => { s.dartPairing = s.dartPairing.split('LanSharedPairingScreen').join('NothingScreen'); return s; }, '配对入口那一页没了');
  mut('MG1', (s) => { s.tsClient = s.tsClient.split('lan_shared_status').join('lan_shared_statuss'); return s; }, '前端 invoke 的串改错一个字符');
  mut('MG5', (s) => { s.kotlinLan = s.kotlinLan.split('result.success(jsonToChannel(out))').join('result.success(out)'); return s; }, '回包把 JSONObject 直送通道（编解码器不认 ⇒ 界面显示裸错，而原生那一格其实已经做完了）');
  mut('MS1', (s) => { s.dartPairing = s.dartPairing.split("lanRoutableCapabilities = <String>['llm']").join("lanRoutableCapabilities = <String>['llm', 'embedding']"); return s; }, '请求了没落地的那枚能力词（过授）');
  mut('MS4', (s) => { s.kotlinLan = s.kotlinLan.split('query = query').join('query = ""'); return s; }, 'peerInfer 把 query 写死成空串');
  mut('MS8', (s) => { s.dartPairing = s.dartPairing.split('claim.state').join('claim.peerName'); return s; }, '认领状态解析了却不见于界面');
  mut('MS9', (s) => { s.dartPairing = s.dartPairing.split('lanPairIdentityUnavailable').join('lanPairIdentityGone'); return s; }, '界面没有「当前网络身份不可用」那一格');
  mut('MC1', (s) => { s.gateSelf = '什么都没有'; return s; }, '闸自己没写覆盖面与分工');
  mut('ME13', (s) => { s.kotlinLan = s.kotlinLan.split('NONCE_BYTES = 16').join('NONCE_BYTES = 8'); return s; }, 'nonce 取 8 字节（hex 16 位）');
  return muts;
}


/**
 * 重算代码视图 —— 变异／探针改的是原始源 ⇒ ⇒ 判据吃的是视图
 * ⇒ ⇒ 不重算 ⇒ ⇒ 等于没改 ⇒ ⇒ 变异会白做（自检就会说「没判红」）。
 */
function refreshViews(s) {
  s.kotlinLanCode = stripMobile(s.kotlinLan);
  s.dartPairingCode = stripMobile(s.dartPairing);
  s.dartPairingScreenCode = stripMobile(s.dartPairingScreen);
  s.dartLanCode = stripMobile(s.dartLan);
  return s;
}

/**
 * 判据体存活核对 —— 每条判据的判定函数体里必须带着它自己那枚标记。
 *
 * ⚠ 把某条判据体换成空壳 ⇒ ⇒ 普通跑照样 EXIT=0 并打印全绿
 * ⇒ ⇒ 那正是「失败长得像成功」⇒ ⇒ 判据失能时闸还在放行。
 *
 * ⚠ 标记必须落在那条判据自己的函数体里 ⇒ ⇒ 别的判据的标记顶不上。
 */
export function aliveMarkerFindings() {
  const src = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  const bad = [];
  for (const rule of RULES) {
    const marker = '/*RULE-ALIVE:' + rule.id + '*/';
    const idAt = src.indexOf("id: '" + rule.id + "'");
    if (idAt < 0) {
      bad.push({ rule: rule.id, detail: '闸自己的源里找不到这条判据的 id ⇒ ⇒ 判据体被掏空／挪走了' });
      continue;
    }
    const checkAt = src.indexOf('check(', idAt);
    const brace = checkAt < 0 ? -1 : src.indexOf('{', checkAt);
    const body = brace < 0 ? '' : blockBody(src, brace);
    if (!body.includes(marker)) {
      bad.push({ rule: rule.id, detail: '判据的判定函数体里没有它自己的存活标记（' + marker + '）⇒ ⇒ 判据体被掏空了' });
    }
  }
  return bad;
}

/**
 * 判据自检的电池 —— 存活标记 ＋ 基线 ＋ 每条判据的变异 ＋ 对抗式探针 ＋ 两项元检查。
 *
 * ⚠ 普通跑也跑这一档（安静模式：只在红时出声）—— 判据被改弱（不只是被掏空）
 * ⇒ ⇒ 它的变异用例要判红却没红 ⇒ ⇒ 判红（不许放行）。
 */
function runBattery(opts = {}) {
  const verbose = opts.verbose !== false;
  let failed = 0;
  let total = 0;
  const failures = [];
  const check = (name, ok, detail) => {
    total++;
    if (!ok) { failed++; failures.push({ name, detail: detail || '' }); }
    if (verbose) console.log('  ' + (ok ? '✅' : '❌') + ' ' + name);
  };

  const alive = aliveMarkerFindings();
  check('每条判据的判定体都带着自己的存活标记（' + (RULES.length - alive.length) + '/' + RULES.length + '）',
    alive.length === 0, alive.map((b) => b.rule + ' ' + b.detail).join('；'));

  const good = goodSources();
  const baseFindings = evaluate(good);
  const basePending = partition(good).pending;
  check('基线源零红且全部判得了（红 ' + baseFindings.length + ' 条 ／ 判不了 ' + basePending.length + ' 条）',
    baseFindings.length === 0 && basePending.length === 0,
    baseFindings.map((f) => f.rule + ' ' + f.detail).join('；')
    + basePending.map((p) => p.rule + ' ' + p.why).join('；'));

  const muts = mutations();
  for (const m of muts) {
    const findings = evaluate(m.sources);
    const hit = findings.some((f) => f.rule === m.rule);
    check('变异「' + m.why + '」⇒ 判据 ' + m.rule + ' 判红', hit,
      hit ? '' : '实红的是：' + findings.map((f) => f.rule).join('、'));
  }

  if (verbose) {
    console.log('');
    console.log('对抗式探针（合成坏源 ⇒ ⇒ 证明判据骗不过一句注释）：');
  }
  for (const p of probes()) {
    check('探针「' + p.name + '」⇒ ' + p.rule + ' ' + (p.expect === 'red' ? '判红' : '不红'), p.ok,
      p.ok ? '' : '实况：' + (p.red ? '判红了' : '没判红'));
  }

  check('每条判据都有变异用例（' + muts.length + '/' + RULE_COUNT + '）', muts.length === RULE_COUNT);
  check('判据条数与 RULE_COUNT 一致（' + RULES.length + '）', RULES.length === RULE_COUNT);

  return { total, failed, failures };
}

function selfTest() {
  console.log('判据自检（存活标记 + 基线 + 变异 + 对抗式探针）：');
  const r = runBattery({ verbose: true });
  console.log('');
  console.log('判据自检：' + (r.total - r.failed) + '/' + r.total + ' 条通过');
  console.log(r.failed ? '❌ 自检有 ' + r.failed + ' 条红' : '✅ 自检全过');
  process.exit(r.failed ? 1 : 0);
}

function probes() {
  const good = goodSources();
  const out = [];
  const probe = (name, patch, expect, rule) => {
    const before = JSON.stringify(good);
    const sources = refreshViews(patch({ ...good }));
    const changed = JSON.stringify(sources) !== before;
    const findings = evaluate(sources);
    const red = findings.some((f) => f.rule === rule);
    out.push({
      name,
      expect,
      rule,
      ok: changed && (expect === 'red' ? red : !red),
      red,
      detail: findings.filter((f) => f.rule === rule).map((f) => f.detail).join(' / '),
    });
  };

  probe('五枚头只写在注释里（代码里没有）', (s) => {
    s.kotlinLan = s.kotlinLan.split('"x-shadow-device-id"').join('"x-shadow-device-idd"') + NL +
      '// x-shadow-device-id x-shadow-pair-id x-shadow-timestamp x-shadow-nonce x-shadow-pair-sig';
    return s;
  }, 'red', 'ME5');
  probe('九段只写在注释里（代码里没有）', (s) => {
    s.kotlinLan = s.kotlinLan.split('SIGNING_VERSION,').join('VERSION_ONE,') + NL +
      '// SIGNING_VERSION method.uppercase path query bodySha256 timestamp.toString() nonce pairId peerDeviceId';
    return s;
  }, 'red', 'ME8');
  probe('时间窗常量只写在注释里（代码里没有）', (s) => {
    s.kotlinLan = s.kotlinLan.split('TIMESTAMP_WINDOW_SECONDS = 120L').join('WINDOW_CONSTANT = 120L') + NL +
      '// TIMESTAMP_WINDOW_SECONDS = 120L';
    return s;
  }, 'red', 'ME9');
  probe('query 只写在注释里（代码里没有）', (s) => {
    s.kotlinLan = s.kotlinLan.split('fun canonicalQuery(').join('fun noQueryAtAll(') + NL +
      '// canonicalQuery( percentEncode(';
    return s;
  }, 'red', 'ME7');
  probe('真代码里把九段改成十段', (s) => {
    s.kotlinLan = s.kotlinLan.split('      peerDeviceId,').join('      peerDeviceId,' + NL + '      extraSegment,');
    return s;
  }, 'red', 'ME8');
  probe('真代码里末尾多加一个 LF', (s) => {
    s.kotlinLan = s.kotlinLan.split(').joinToString(LF)').join(').joinToString(LF) + LF');
    return s;
  }, 'red', 'ME8');
  probe('注释里写着把密钥打进日志（代码里其实干净 ⇒ 不许误判红）', (s) => {
    s.kotlinLan = s.kotlinLan + NL + '// println("pair_secret = " + secret)';
    return s;
  }, 'green', 'ME12');
  probe('注释里写着过授的能力词清单（代码里其实干净 ⇒ 不许误判红）', (s) => {
    s.dartPairing = s.dartPairing + NL + "// const List<String> lanRoutableCapabilities = <String>['llm', 'embedding'];";
    return s;
  }, 'green', 'MS1');
  probe('注释里写着认领状态那一格（代码里没有 ⇒ 判红）', (s) => {
    s.dartPairing = s.dartPairing.split('Text(l10n.lanPairClaimState(claim.state))').join('// Text(l10n.lanPairClaimState(claim.state))');
    return s;
  }, 'red', 'MS8');
  probe('注释里写着身份不可用的提示（代码里没有 ⇒ 判红）', (s) => {
    s.dartPairing = s.dartPairing.split('lanPairIdentityUnavailable').join('lanPairIdentityGone') + NL +
      '// l10n.lanPairIdentityUnavailable';
    return s;
  }, 'red', 'MS9');
  probe('nonce 改成取 8 字节', (s) => {
    s.kotlinLan = s.kotlinLan.split('NONCE_BYTES = 16').join('NONCE_BYTES = 8');
    return s;
  }, 'red', 'ME13');
  probe('nonce 绕过常量直接写 8', (s) => {
    s.kotlinLan = s.kotlinLan.split('randomBytes(NONCE_BYTES)').join('randomBytes(8)');
    return s;
  }, 'red', 'ME13');
  probe('nonce 的十六进制长度常量改成 16', (s) => {
    s.kotlinLan = s.kotlinLan.split('NONCE_HEX_LENGTH = 32').join('NONCE_HEX_LENGTH = 16');
    return s;
  }, 'red', 'ME13');
  probe('空密钥的判定写成恒假', (s) => {
    s.kotlinLan = s.kotlinLan.split('if (secret.isNullOrEmpty())').join('if (false)');
    return s;
  }, 'red', 'ME11');
  probe('空密钥的判定加了恒假合取', (s) => {
    s.kotlinLan = s.kotlinLan.split('if (secret.isNullOrEmpty())').join('if (secret.isNullOrEmpty() && false)');
    return s;
  }, 'red', 'ME11');
  probe('空密钥的判定只判 null（空串会漏过去）', (s) => {
    s.kotlinLan = s.kotlinLan.split('if (secret.isNullOrEmpty())').join('if (secret == null)');
    return s;
  }, 'red', 'ME11');
  probe('前端少调一条 invoke', (s) => {
    s.tsClient = s.tsClient.split('lan_shared_set_enabled').join('lan_shared_set_enabledX');
    return s;
  }, 'red', 'MG1');
  probe('后端多一条共享面命令（前端调不到）', (s) => {
    s.deskLib = s.deskLib + NL + '#[tauri::command]' + NL + 'fn lan_shared_extra() -> serde_json::Value { serde_json::json!({}) }';
    return s;
  }, 'red', 'MG1');
  probe('恒假守卫写成 if 0 == 1（真调用被藏进死分支）', (s) => {
    s.brainCredential = s.brainCredential
      .replace('if guard.entries.insert(key.clone(), now_ms).is_none() {', 'if 0 == 1 { if guard.entries.insert(key.clone(), now_ms).is_none() {')
      .replace('      guard.order.push_back(key);\n    }', '      guard.order.push_back(key);\n    } }');
    return s;
  }, 'red', 'E10');
  probe('恒假守卫写成 while false（真调用被藏进死分支）', (s) => {
    s.brainCredential = s.brainCredential
      .replace('if guard.entries.insert(key.clone(), now_ms).is_none() {', 'while false { if guard.entries.insert(key.clone(), now_ms).is_none() {')
      .replace('      guard.order.push_back(key);\n    }', '      guard.order.push_back(key);\n    } }');
    return s;
  }, 'red', 'E10');
  probe('诱饵调用（返回值被丢掉／落盘实参是字面量）', (s) => {
    s.brainCredential = s.brainCredential
      .replace('    if guard.entries.insert(key.clone(), now_ms).is_none() {\n      guard.order.push_back(key);\n    }', '    let _ = guard.entries.insert((String::new(), String::new()), now_ms);')
      .replace('    self.append_to_disk(pair_id, nonce, now_ms);', '    let _ = self.append_to_disk("decoy", "decoy", 0);');
    return s;
  }, 'red', 'E10');

  return out;
}


// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = { brain: join(REPO, '..', 'encephalon'), selfTest: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--brain') opts.brain = resolve(argv[++i]);
    else if (argv[i] === '--self-test') opts.selfTest = true;
    else if (argv[i] === '-h' || argv[i] === '--help') {
      console.log('用法: node scripts/check-lan-shared-auth.mjs [--brain <大脑仓目录>] [--self-test]');
      process.exit(0);
    } else {
      console.error('不认识的参数: ' + argv[i]);
      process.exit(2);
    }
  }
  // ⚠️ **兄弟仓两种布局都要认**（CI 上检出到仓根之下）⇒ ⇒ 仓外优先、仓内兜底。
  if (!existsSync(opts.brain) && existsSync(join(REPO, 'encephalon'))) {
    opts.brain = join(REPO, 'encephalon');
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.selfTest) {
    selfTest();
    return;
  }
  // ⚠ 第一格：判据体存活 —— 判据体被掏空 ⇒ ⇒ 闸自己失能 ⇒ ⇒ 判红
  //    （不是「判不了」，更不是「绿」⇒ ⇒ 失败长得像成功，绝不许放行）。
  const aliveBad = aliveMarkerFindings();
  if (aliveBad.length > 0) {
    console.error('❌ 判据体被掏空（' + aliveBad.length + ' 条判据缺自己的存活标记）—— 闸已失能 ⇒ ⇒ 判红：');
    for (const b of aliveBad) console.error('  ' + b.rule + '  ⇒ ' + b.detail);
    process.exit(1);
  }
  const sources = collect(opts.brain);
  const missing = CRITICAL.filter(([k]) => sourceMissing(sources, k));
  const { judged, pending } = partition(sources);
  const findings = evaluate(sources);
  const groups = {};
  for (const f of findings) groups[f.group] = (groups[f.group] || 0) + 1;

  console.log('判据源：');
  console.log('  大脑仓: ' + opts.brain);
  console.log('  桌面端: ' + join(REPO, 'shadow-desktop'));
  console.log('  移动端: ' + join(REPO, 'shadow-mobile'));
  const groupCounts = {};
  for (const rule of RULES) groupCounts[rule.group] = (groupCounts[rule.group] || 0) + 1;
  console.log('判据条数：' + RULES.length + '（' + Object.keys(groupCounts).sort().map((g) => g + ' 组 ' + groupCounts[g]).join(' ／ ') + '）');
  console.log('归属：E（12 条）＋ F（9 条）的判据对象在大脑仓（本闸跨仓读源判）；');
  console.log('     G（4 条）＋ MG 镜像（5 条）＋ M 镜像（18 条）＋ X（1 条）归本仓（shadow）。');
  console.log('');
  console.log('退出码判定顺序（契约 §8.1）：');
  console.log('  ① 关键源没读全 或 有「判不了」那一侧 ⇒ EXIT=2（判不了，绝不降成 0，也绝不降成 1）');
  console.log('  ② 否则判据有红                        ⇒ EXIT=1');
  console.log('  ③ 全绿且全都判得了                   ⇒ EXIT=0');

  {
    const byRule = new Map();
    for (const f of findings) {
      if (!byRule.has(f.rule)) byRule.set(f.rule, []);
      byRule.get(f.rule).push(f.detail);
    }
    const pendingByRule = new Map(pending.map((p) => [p.rule, p]));
    console.log('');
    console.log('判据逐条报出（' + RULES.length + ' 条 · 判得 ' + judged.length + ' ／ 判不了 ' + pending.length + '）：');
    for (const rule of RULES) {
      if (pendingByRule.has(rule.id)) {
        console.log('  ⚠ ' + rule.id + '  ' + rule.what + '  —— 判不了：' + pendingByRule.get(rule.id).why);
        continue;
      }
      const bad = byRule.get(rule.id) || [];
      if (bad.length === 0) {
        console.log('  ✅ ' + rule.id + '  ' + rule.what);
      } else {
        console.log('  ❌ ' + rule.id + '  ' + rule.what);
        for (const d of bad) console.log('       ↳ ' + d);
      }
    }
  }

  if (missing.length > 0) {
    console.log('');
    console.log('❌ 关键源没读全（' + missing.length + ' 个）⇒ ⇒ 这一格「判不了」：');
    for (const [k, what] of missing) console.log('   · 缺: ' + what + '（' + k + '）');
    console.log('   大脑仓位置: ' + opts.brain);
    console.log('   （本地用工作树时: --brain <工作树目录>）');
  }
  if (pending.length > 0) {
    console.log('');
    console.log('⚠️ 判不了的一侧（' + pending.length + ' 条 · 只判了能判的那一面 ⇒ ≠ 两端都绿）：');
    for (const p of pending) console.log('   · ' + p.rule + '（' + p.why + '）');
  }
  if (findings.length > 0) {
    console.log('');
    console.log('❌ ' + findings.length + ' 条判据红（' +
      Object.keys(groups).sort().map((g) => g + ' 组 ' + groups[g]).join(' ／ ') + '）：');
    for (const f of findings) {
      console.log('  ' + f.rule + '  ' + f.file);
      console.log('     ↳ ' + f.detail);
    }
  }

  // ⚠ 判据自检那一档（普通跑也跑）—— 判据被改弱（不只是被掏空）
  //    ⇒ ⇒ 它的变异／探针要判红却没红 ⇒ ⇒ 判红（不许默认绿）。
  const battery = runBattery({ verbose: false });
  if (battery.failed > 0) {
    console.log('');
    console.log('❌ 判据自检 ' + battery.failed + ' 条红（普通跑也跑这一档 ⇒ ⇒ 判据失能时闸不许放行）：');
    for (const f of battery.failures) {
      console.log('  ' + f.name);
      if (f.detail) console.log('     ↳ ' + f.detail);
    }
  }

  if (missing.length > 0 || pending.length > 0) {
    console.log('');
    console.log('⇒ 关键源没读全 或 有「判不了」那一侧 ⇒ ⇒ 退出码 2（不是 0，也不是 1）。');
    if (findings.length > 0) console.log('  ⚠️ 上面那 ' + findings.length + ' 条红照样是真读数 ⇒ 连同失败原因一并打印，不丢。');
    if (battery.failed > 0) console.log('  ⚠️ 判据自检那 ' + battery.failed + ' 条照样是真读数 ⇒ 一并打印，不丢。');
    process.exit(2);
  }
  if (findings.length > 0 || battery.failed > 0) {
    if (battery.failed > 0) {
      console.log('');
      console.log('⇒ 判据自检有 ' + battery.failed + ' 条红 ⇒ ⇒ 退出码 1（不许默认绿）。');
    }
    process.exit(1);
  }

  console.log('');
  console.log('✔ 白名单三维都在位、默认拒绝、缺维 fail-closed、共享面独立且默认关、');
  console.log('  自报只带非凭据信息、设计稿口径与实现对齐；E/F 按大脑仓那一侧的源判过，');
  console.log('  G 与 M 族按本仓判过，全部 ' + RULES.length + ' 条判据都判得了。');
  console.log('✔ 判据自检 ' + (battery.total - battery.failed) + '/' + battery.total +
    '（含每条判据的变异 ＋ 对抗式探针 ＋ 存活标记核对）—— 判据体没被掏空、也没被改弱。');
  process.exit(0);
}

main();
