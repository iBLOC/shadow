#!/usr/bin/env node
/**
 * 端脑残留闸 —— **判据引擎**（纯函数 · 零依赖）
 * ============================================================================
 *
 * ## 这道闸判什么（七族）
 *
 *   R1  「端脑」二字在运行时代码面里不许再当**标识符**用
 *       · 代码位（剥注释后的标识符位）⇒ ⇒ **零容忍** ⇒ ⇒ 红
 *       · 注释位 ⇒ ⇒ 只许「史证词形」（端脑仓 / 端脑时代 / 端脑 v0.2 …）
 *       · 字符串位 ⇒ ⇒ **单独一档**：登记台账逐文件计数（用户可见文案归 B3 批次）
 *   R2  telencephalon 只许出现在兼容层 / A2A wire 契约 / 旧环境变量回退
 *   R3  产品路径不许写死 :60080（**锚端口形态** ⇒ 毫秒常量不误红）
 *   R4  落地页不许把已废除的那层画成架构图的一层
 *       ⇒ ⇒ **判据本体在** scripts/check-landing-claims.mjs 的 P12（单一真源）
 *       ⇒ ⇒ 本闸**直接调它** ⇒ ⇒ 真判（不是名义委托 ⇒ ⇒ 「恒真」那一格被堵住）
 *   R5  **用户可见文案面**（i18n / l10n / 生成物 / 落地页）⇒ ⇒ 「端脑」**零容忍**
 *   R6  **文档现状真相源面**（README / ARCHITECTURE / INDEX …）⇒ ⇒ 只许**史证词形**
 *   R7  **英文 `endbrain` 标识符族 ＋ 模块路径族**
 *       · 代码位／字符串位**零容忍**；注释位只许**英文史证词形**
 *       · 模块路径（文件名／目录名）里的 endbrain ⇒ ⇒ 一律判红
 *       · ⇒ ⇒ 六族都只盯**中文「端脑」**与 **telencephalon** ⇒ ⇒ 英文那一层此前**无人判**
 *
 * ## 两条纪律（2026-12-15 补）
 * ⚠️ **不许静默默认绿**：每族判据都带**行为探针**（合成坏样本）
 *   ⇒ ⇒ 判据被掏空／改成恒真 ⇒ ⇒ 探针不红 ⇒ ⇒ **普通跑当场红**（EXIT=1）。
 * ⚠️ **不许把「读不到」读成「干净」**：面指不到文件 ⇒ ⇒ 判不了（EXIT=2）。
 *
 * ## 位置纪律（为什么不查字面量存在性）
 * ⚠️ 「文件里出现过 telencephalon 就放过」= 尺子失明 ⇒ ⇒
 *   每条豁免都给的是**允许形态的正则**，必须**整体覆盖**那一处命中
 *   ⇒ ⇒ 「命中了但形态不对」照样判红。
 *
 * ## 退出码
 *   0 绿 ｜ 1 红（有违规）｜ 2 判不了（受管仓没检出 ⇒ ≠ 没问题）
 */

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, sep, resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeMask, rustCodeMask, hashCodeMask, matchBrace } from './strip-comments.mjs';
import {
  CODE_FACES,
  SOURCE_KINDS,
  EXCLUDE_DIRS,
  TEST_PATH_RE,
  R1_HISTORY_FORMS,
  R1_STRING_LEDGER,
  R1_COMMENT_LEDGER,
  R1_COMMENT_LEDGER_EXPIRED,
  GATE_NEGATIVE_FIXTURES,
  R2_EXEMPTIONS,
  R3_EXEMPTIONS,
  R7_EXEMPTIONS,
  R7_HISTORY_FORMS,
  UI_TEXT_FACES,
  DOC_FACES,
  LANDING_FACE,
  RULE_MIN_COVERAGE,
  CN_FALSE_FORMS,
  RULE_COUNT,
} from './endbrain-residue-registry.mjs';
// ⚠️ **R4 的判据本体住在落地页措辞闸里**（scripts/check-landing-claims.mjs 的 P12）
//   ⇒ ⇒ 这里**直接 import 它** ⇒ ⇒ 单一真源 ⇒ ⇒ 两边不会漂
//   ⇒ ⇒ 而且 R4 从「名义委托」变成**真判**（改坏落地页那一格 ⇒ ⇒ 本闸当场红）。
// ⚠️ **那个文件被 import 时不许跑它自己的 main()** ⇒ ⇒ 它已加「直接执行才跑」的闸。
import { archLayerViolations } from '../check-landing-claims.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

/** 本仓根（闸文件所在仓的根）⇒ 换工作树也判得到。 */
export const REPO_ROOT = resolve(HERE, '..', '..');

/** 源文件扩展名 → 用哪套 mask（Rust 有自己的词法 ⇒ 不能用 JS 那套）。 */
export function maskFor(file) {
  const ext = extname(file).toLowerCase();
  if (SOURCE_KINDS.rust.includes(ext)) return rustCodeMask;
  // ⚠️ **2026-12-21 扩面**：`` 行注释族（YAML／TOML／PowerShell／.conf）用自己的位置视图
  //   ⇒ ⇒ 否则那些 `` 注释里的字样会被当成**代码位**（假红）。
  if (SOURCE_KINDS.hash.includes(ext)) return hashCodeMask;
  return codeMask;
}

/** 是不是源文件（闸只判源文件 ⇒ 文档 / 资源 / 生成物不进面）。 */
export function isSourceFile(name) {
  const ext = extname(name).toLowerCase();
  return (
    SOURCE_KINDS.rust.includes(ext) ||
    SOURCE_KINDS.js.includes(ext) ||
    SOURCE_KINDS.dart.includes(ext) ||
    SOURCE_KINDS.text.includes(ext) ||
    // ⚠️ **2026-12-21 扩面**：设备端 C／宿主 Kotlin／`` 注释族。
    SOURCE_KINDS.c.includes(ext) ||
    SOURCE_KINDS.kotlin.includes(ext) ||
    SOURCE_KINDS.hash.includes(ext)
  );
}

/**
 * **安全地抹掉 Rust 的测试块**。
 *
 * ⚠️ **为什么不直接用共享的 stripTestModules**（2026-12-15 实测撞到）——
 *   共享那份是「找到 cfg(test) 属性之后的**第一对花括号**就整块抹掉」
 *   ⇒ ⇒ 而 synapse/src/transport/ziti/mod.rs 里那句
 *   「#[cfg(all(test, feature = ziti, ...))] mod live_tests;」**没有花括号**
 *   ⇒ ⇒ 共享那份会从那里往后抹掉一大片**产品代码**
 *   ⇒ ⇒ 判据对着空气跑 ⇒ ⇒ **假绿**（家族纪律：失败长得像成功，最危险）。
 * ⇒ ⇒ 所以这里只抹「后面紧跟一个**带花括号的块**」的 cfg(test)。
 */
export function stripRustTestBlocks(src) {
  const ranges = [];
  const re = /#\[cfg\(([^)]*)\)\]/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    if (!/\btest\b/.test(m[1])) continue;
    const tail = src.slice(m.index + m[0].length);
    const head = tail.match(/^\s*(pub\s+(\([^)]*\)\s*)?)?(async\s+)?(mod|fn)\s+[A-Za-z_][\w]*\s*\{/);
    if (!head) continue; // ← 无花括号声明（mod x;）⇒ 不抹
    const open = m.index + m[0].length + tail.indexOf('{');
    const close = matchBrace(src, open);
    if (close < 0) continue;
    ranges.push([m.index, close + 1]);
    re.lastIndex = close + 1;
  }
  if (ranges.length === 0) return src;
  let out = '';
  let pos = 0;
  for (const [a, b] of ranges) {
    out += src.slice(pos, a) + src.slice(a, b).replace(/[^\n]/g, ' ');
    pos = b;
  }
  return out + src.slice(pos);
}

/** 目录里收集源文件。 */
export function walkFiles(root, relBase, out) {
  let ents;
  try {
    ents = readdirSync(join(root, relBase), { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of ents) {
    if (EXCLUDE_DIRS.includes(e.name)) continue;
    const abs = join(root, relBase, e.name);
    if (e.isDirectory()) {
      walkFiles(root, join(relBase, e.name), out);
      continue;
    }
    if (!e.isFile()) continue;
    if (!isSourceFile(e.name)) continue;
    out.push({ abs, rel: join(relBase, e.name).split(sep).join('/') });
  }
}

/**
 * **文案面走面** —— 按 paths 走，收 include 认得的扩展名。
 * ⚠️ **为什么不用 walkFiles**：那道走面器只收「源文件」扩展名
 *   ⇒ ⇒ 文案面的 .json / .arb / .html / .dart 得自己收（.dart 是生成物）。
 */
export function walkTextFiles(root, relBase, out, include) {
  let ents;
  try {
    ents = readdirSync(join(root, relBase), { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of ents) {
    if (EXCLUDE_DIRS.includes(e.name)) continue;
    const abs = join(root, relBase, e.name);
    if (e.isDirectory()) {
      walkTextFiles(root, join(relBase, e.name), out, include);
      continue;
    }
    if (!e.isFile()) continue;
    if (!include.some((re) => re.test(e.name))) continue;
    out.push({ abs, rel: join(relBase, e.name).split(sep).join('/') });
  }
}

/**
 * **文档面走面** —— 从仓根走，收 .md ⇒ ⇒ 排除史证族（台账／带日期的决策记录…）。
 * ⚠️ **为什么从仓根走**：逐份点名会腐烂（新加一份 README 就漏了）
 *   ⇒ ⇒ 用「**排除史证族 ＋ 收其余**」⇒ ⇒ 新文档自动进面。
 */
export function walkDocFiles(root, relBase, out, face) {
  let ents;
  try {
    ents = readdirSync(join(root, relBase), { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of ents) {
    if (EXCLUDE_DIRS.includes(e.name)) continue;
    const abs = join(root, relBase, e.name);
    if (e.isDirectory()) {
      walkDocFiles(root, join(relBase, e.name), out, face);
      continue;
    }
    if (!e.isFile()) continue;
    const rel = join(relBase, e.name).split(sep).join('/');
    if (!face.include.some((re) => re.test(rel))) continue;
    if (face.exclude && face.exclude.some((re) => re.test(rel))) continue;
    out.push({ abs, rel });
  }
}

/**
 * **每族判据的行为探针** —— 合成坏样本 ⇒ ⇒ 判据必须咬住它。
 *
 * ⚠️ **为什么普通跑也要跑探针（2026-12-15）**：
 *   只在 `--self-test` 里验 ⇒ ⇒ 那个格**可以被人跳过**（或者判据被掏空后自检也一起被掏空）
 *   ⇒ ⇒ **普通跑必须自己验「我的牙还在」**⇒ ⇒ 判据不咬探针 ⇒ ⇒ **当场红**（EXIT=1）。
 * ⚠️ **这就是「掏空／恒真 ⇒ 普通跑 EXIT=1」的落点**：不是靠注释提醒，是靠**行为**。
 */
export const RULE_PROBES = [
  { rule: 'R1', kind: 'cn-code', name: 'R1 代码位「端脑」', input: { repo: 'shadow', rel: 'probe.ts', text: 'const 端脑 = 1;\n' } },
  { rule: 'R2', kind: 'telencephalon', name: 'R2 活代码里的 telencephalon', input: { repo: 'shadow', rel: 'probe.ts', text: 'const telencephalon = 1;\n' } },
  { rule: 'R3', kind: 'hardcoded-port', name: 'R3 产品路径写死 :60080', input: { repo: 'shadow', rel: 'probe.ts', text: "const u = 'http://127.0.0.1:60080';\n" } },
  { rule: 'R4', kind: 'retired-arch-layer', name: 'R4 落地页把端脑画成一层', input: { repo: 'shadow', rel: 'landing/index.html', text: '<p class="arch-layer-label">端脑 / Telencephalon</p>\n' } },
  { rule: 'R5', kind: 'cn-ui-copy', name: 'R5 用户可见文案里的「端脑」', input: { repo: 'shadow', rel: 'shadow-desktop/src/i18n/probe.json', text: '{"a":"端脑"}\n' } },
  { rule: 'R6', kind: 'cn-doc', name: 'R6 文档现状面里的「端脑」', input: { repo: 'shadow', rel: 'README.md', text: '# 现状\n\n端脑还在跑。\n' } },
  // ⚠️ **R7 的探针** —— 英文 endbrain 标识符（代码位）⇒ ⇒ 判据不咬它 ⇒ ⇒ 闸当场红。
  { rule: 'R7', kind: 'endbrain-identifier', name: 'R7 活代码里的英文 endbrain 标识符', input: { repo: 'shadow', rel: 'probe.dart', text: 'final String endbrainTestUrl = 1;\n' } },
];

/** 行号（1 基）。 */
export function lineOf(text, index) {
  let n = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

/** 逐处命中（带位置）。 */
export function occurrences(text, mask, needle, opts) {
  const o = opts || {};
  const ci = !!o.caseInsensitive;
  const hay = ci ? text.toLowerCase() : text;
  const nd = ci ? needle.toLowerCase() : needle;
  const out = [];
  for (let i = 0; i + needle.length <= text.length; i++) {
    if (hay.slice(i, i + needle.length) !== nd) continue;
    out.push({ index: i, pos: mask[i] || 'code' });
    i += needle.length - 1;
  }
  return out;
}

/**
 * **「端脑」这个词的命中位置** —— 逐字扫，但**排除两个假阳性复合词**。
 *
 * ⚠️ **为什么必须排除（2026-12-15 实测撞到）**：
 *   「移动端脑不带海马体」「桌面端脑面内嵌的 neuron」里那个「端脑」
 *   **不是**「端脑」这个词 ⇒ ⇒ 它是「移动端／桌面端」＋「脑（面）」两个词挨在一起
 *   ⇒ ⇒ 逐字扫会**误判**⇒ ⇒ 尺子误红 ⇒ ⇒ 尺子被关掉（失败长得像成功，最危险）。
 * ⚠️ **窗口口径**：命中处**前后各 4 字**里出现 CN_FALSE_FORMS 的任一词形
 *   ⇒ ⇒ 这一处**不算**「端脑」⇒ ⇒ 只豁免这两个复合词，别处不放宽。
 */
export function findCnTerm(text) {
  const out = [];
  for (let i = 0; i + 1 < text.length; i++) {
    if (text.charCodeAt(i) !== 0x7aef) continue;
    if (text.charCodeAt(i + 1) !== 0x8111) continue;
    const win = text.slice(Math.max(0, i - 4), i + 6);
    if (CN_FALSE_FORMS.some((re) => re.test(win))) continue;
    out.push(i);
  }
  return out;
}

/** 「端脑」命中（带位置视图）—— 与 findCnTerm 同一个真源。 */
export function cnOccurrences(text, mask) {
  return findCnTerm(text).map((index) => ({ index, pos: mask[index] || 'code' }));
}

/**
 * 命中所在的那一段**字符串字面量**（含引号）。
 *
 * ⚠️ **为什么台账要记「哪一句」而不是「几个」**（2026-12-15 实测撞到）：
 *   逐文件记个数 ⇒ ⇒ 「这个文件登记过 3 处」⇒ ⇒ 新写的**第 4 处**
 *   （一句全新的、用户会看见的话）**不被判红** ⇒ ⇒ 尺子失明。
 *   ⇒ ⇒ 台账改成记**允许形态**（那一句原文）⇒ ⇒ 新句**不在名单里** ⇒ ⇒ 判红。
 */
export function literalOf(mask, text, index) {
  let a = index;
  let b = index + 1;
  while (a > 0 && (mask[a - 1] || 'code') === 'string') a -= 1;
  while (b < text.length && (mask[b] || 'code') === 'string') b += 1;
  return text.slice(a, b);
}

/** HTML 注释（用户看不见 ⇒ 不进文案面的判词）。 */
export function stripHtmlComments(text) {
  return String(text || '').replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
}

/** 兼容层那三行所在的区域（const OLD_API 起 ⇒ fn legacy_route_alias 结束止）。 */
export function compatLayerRegion(text) {
  const startAt = text.indexOf('const OLD_API');
  const fnAt = text.indexOf('fn legacy_route_alias');
  if (startAt < 0 || fnAt < 0) return null;
  const open = text.indexOf('{', fnAt);
  if (open < 0) return null;
  const close = matchBrace(text, open);
  if (close < 0) return null;
  return { start: startAt, end: close + 1 };
}

/** 这条豁免管不管这个文件？ */
export function entriesFor(repo, rel, list) {
  return list.filter((e) => {
    if (e.repos && !e.repos.includes(repo)) return false;
    if (e.files) {
      const ok = e.files.some((f) => rel === f || rel.startsWith(f.endsWith('/') ? f : f + '/'));
      if (!ok) return false;
    }
    return true;
  });
}

/** 一条豁免覆盖到的区间（形态必须**整体覆盖**命中）。 */
export function entryRanges(text, entry, region) {
  const ranges = [];
  for (const re of entry.allow) {
    const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    let m;
    while ((m = rx.exec(text)) !== null) {
      const s = m.index;
      const e = m.index + m[0].length;
      if (region && (e <= region.start || s >= region.end)) continue;
      ranges.push([s, e]);
      if (m.index === rx.lastIndex) rx.lastIndex += 1;
    }
  }
  return ranges;
}

/** 命中是否被某条豁免覆盖。 */
export function isCovered(ranges, index) {
  return ranges.some((r) => index >= r[0] && index < r[1]);
}

/**
 * **判一个文件**（纯函数 ⇒ 自检能喂合成夹具）。
 * @param {{repo:string, rel:string, text:string, ledger?:object}} input
 */
export function evaluate(input) {
  const repo = input.repo;
  const rel = input.rel;
  const text = input.text;
  const ledger = input.ledger || R1_STRING_LEDGER;
  const commentLedger = input.commentLedger || R1_COMMENT_LEDGER;
  const rules = input.rules || ['R1', 'R2', 'R3'];
  const isRust = SOURCE_KINDS.rust.includes(extname(rel).toLowerCase());
  const isTestPath = TEST_PATH_RE.test(rel);
  // ⚠️ **闸自己的负控夹具排除**（不是只写进文档 ⇒ ⇒ 规则里真的排掉）：
  //   那些文件里的 telencephalon / :60080 是**故意写的**（判据的牙齿）
  //   ⇒ ⇒ 扫进去 ⇒ ⇒ 新闸当场自己红 ⇒ ⇒ 等于没有闸。
  const isGateFixture = GATE_NEGATIVE_FIXTURES.includes(rel);

  const violations = [];
  const notes = [];

  // ── R1：中文「端脑」 ────────────────────────────────────────────────
  const mask = maskFor(rel)(text); // ⚠️ maskFor 给的是**函数** ⇒ 必须调用它拿位置视图
  const cn = rules.includes('R1') ? cnOccurrences(text, mask) : [];
  // ⚠️ **注释位登记档**（B1 批次的活清单）—— 这一档在 B1 清完注释后就要**删掉**
  //   ⇒ ⇒ 删掉之后注释位自动变成**零容忍**（只剩「史证词形」放行）。
  const cnComment = cn.filter((o) => o.pos === 'comment');
  const cmKey = repo + ':' + rel;
  const cmReg = commentLedger[cmKey];
  // ⚠️ **登记档到期 ⇒ ⇒ 注释位零容忍**（B1 已把口径改完 ⇒ ⇒ 只许史证词形）
  const commentAllowed =
    !R1_COMMENT_LEDGER_EXPIRED && !!cmReg && cnComment.length <= cmReg.n;
  for (const o of cn) {
    if (o.pos === 'code') {
      violations.push({
        rule: 'R1',
        kind: 'cn-code',
        repo,
        rel,
        line: lineOf(text, o.index),
        text: text.slice(Math.max(0, o.index - 30), o.index + 30).replace(/\n/g, ' '),
        why: '「端脑」出现在代码位（剥注释后的标识符位）⇒ ⇒ 运行时代码里不许再有它',
      });
    }
  }
  // ⚠️ **注释位按文件聚合成一条**（不是一个命中一条）⇒ ⇒ 一千处残留时
  //   输出仍然是**可读的一屏** ⇒ ⇒ 而「红不红」的判据一个字都没变
  //   （仍然是「非史证词形的命中 > 登记数 ⇒ ⇒ 红」）。
  const badComments = [];
  for (const o of cnComment) {
    const win = text.slice(Math.max(0, o.index - 18), o.index + 18);
    const hist = R1_HISTORY_FORMS.some((re) => re.test(win));
    if (!hist) badComments.push(o);
  }
  if (badComments.length > 0 && !commentAllowed) {
    const first = badComments[0];
    violations.push({
      rule: 'R1',
      kind: 'cn-comment',
      repo,
      rel,
      line: lineOf(text, first.index),
      count: badComments.length,
      allowed: cmReg ? cmReg.n : 0,
      text: text.slice(Math.max(0, first.index - 40), first.index + 40).replace(/\n/g, ' '),
      why:
        '注释里的「端脑」不是史证词形 ⇒ ⇒ 口径要改成「大脑」／「脑面」（B1 批次）' +
        (R1_COMMENT_LEDGER_EXPIRED
          ? '（注释位**零容忍** ⇒ ⇒ 这一处要么是**新残留**，要么是**那一仓的 B1 改动还没合进来**）'
          : cmReg
            ? '（登记 ' + cmReg.n + ' 处，实际 ' + cnComment.length +
              ' 处 ⇒ ⇒ 这一仓的 B1 改动还没合进来，或者登记表该重生成）'
            : '（这一档**没登记** ⇒ ⇒ 新残留不许悄悄长出来）'),
    });
  }
  const cnString = cn.filter((o) => o.pos === 'string');
  const key = repo + ':' + rel;
  const registered = ledger[key];
  if (cnString.length > 0 && !registered) {
    violations.push({
      rule: 'R1',
      kind: 'cn-string-unregistered',
      repo,
      rel,
      count: cnString.length,
      why: '字符串位出现「端脑」但**没登记** ⇒ ⇒ 新残留不许悄悄长出来',
    });
  } else if (cnString.length > 0 && registered) {
    // ⚠️ **台账记的是「允许形态」**（那一句原文），不是「几个」（2026-12-15 实测撞到）：
    //   逐文件记个数 ⇒ ⇒ 「这个文件登记过 3 处」⇒ ⇒ 新写的**第 4 处**
    //   （一句全新的、用户会看见的话）**不被判红** ⇒ ⇒ 尺子失明。
    //   ⇒ ⇒ 台账改成记**那一句原文** ⇒ ⇒ 新句**不在名单里** ⇒ ⇒ 判红。
    const allowedForms = Array.isArray(registered.forms) ? registered.forms : null;
    if (allowedForms) {
      const seen = new Set();
      for (const o of cnString) {
        const lit = literalOf(mask, text, o.index);
        seen.add(lit);
        if (allowedForms.indexOf(lit) >= 0) continue;
        violations.push({
          rule: 'R1',
          kind: 'cn-string-form-not-allowed',
          repo,
          rel,
          line: lineOf(text, o.index),
          text: lit.slice(0, 90),
          why: '字符串位的「端脑」**不是登记过的那一句** ⇒ ⇒ 登记过 ≠ 这一处 ⇒ ⇒ 判红（不许拿旧登记给新话放行）',
        });
      }
      for (const form of allowedForms) {
        if (seen.has(form)) continue;
        notes.push({
          rule: 'R1',
          kind: 'cn-string-form-stale',
          repo,
          rel,
          count: 0,
          allowed: 1,
          text: form.slice(0, 90),
          why: '登记的那一句**已经不在这个文件里** ⇒ ⇒ 这条登记可以收窄了',
        });
      }
    } else {
      const allowed = typeof registered.n === 'number' ? registered.n : 0;
      if (cnString.length > allowed) {
        violations.push({
          rule: 'R1',
          kind: 'cn-string-over',
          repo,
          rel,
          count: cnString.length,
          allowed,
          why: '字符串位「端脑」超过登记数 ⇒ ⇒ 有新的未登记残留',
        });
      } else if (cnString.length < allowed) {
        notes.push({
          rule: 'R1',
          kind: 'cn-string-shrinkable',
          repo,
          rel,
          count: cnString.length,
          allowed,
          why: '登记数比实际多 ⇒ ⇒ 这条登记可以收窄了',
        });
      }
    }
  }
  if (cmReg && cnComment.length < cmReg.n) {
    notes.push({
      rule: 'R1',
      kind: 'cn-comment-shrinkable',
      repo,
      rel,
      count: cnComment.length,
      allowed: cmReg.n,
      why: '注释位登记数比实际多 ⇒ ⇒ 可以收窄（B1 清完就删掉整档）',
    });
  }

  // ── R2 / R3：判「活代码」⇒ ⇒ Rust 的测试块先抹掉 ──────────────────
  const live = isRust ? stripRustTestBlocks(text) : text;
  // ⚠️ **2026-12-21 扩面**：非 Rust 那一支改走 maskFor(rel) ⇒ ⇒
  //   `` 行注释族（YAML／TOML／PowerShell／.conf）才能用自己的位置视图
  //   ⇒ ⇒ 否则那些 `` 注释里的 telencephalon 会被当成**活代码**（假红）。
  //   ⚠️ 对既有面（.rs／.ts／.dart／.json）**行为逐字不变**（maskFor 对它们返回 codeMask）。
  const liveMask = isRust ? rustCodeMask(live) : maskFor(rel)(live);

  const tel = rules.includes('R2') && !isGateFixture
    ? occurrences(live, liveMask, 'telencephalon', { caseInsensitive: true }).filter(
        (o) => o.pos !== 'comment',
      )
    : [];
  if (tel.length > 0) {
    const ranges = [];
    for (const entry of entriesFor(repo, rel, R2_EXEMPTIONS)) {
      const region = entry.region === 'legacy-route-alias' ? compatLayerRegion(live) : null;
      for (const r of entryRanges(live, entry, region)) ranges.push(r);
    }
    for (const o of tel) {
      if (!isCovered(ranges, o.index)) {
        violations.push({
          rule: 'R2',
          kind: 'telencephalon',
          repo,
          rel,
          line: lineOf(text, o.index),
          text: live.slice(Math.max(0, o.index - 40), o.index + 40).replace(/\n/g, ' '),
          why: 'telencephalon 出现在活代码里 ⇒ ⇒ 只许兼容层 / wire 契约 / 旧环境变量回退',
        });
      }
    }
  }

  // ⚠️ R3 的面＝**产品路径** ⇒ ⇒ 测试夹具不算（桌面端有 62 处假地址）。
  if (rules.includes('R3') && !isTestPath && !isGateFixture) {
    const port = occurrences(live, liveMask, ':60080').filter((o) => o.pos !== 'comment');
    if (port.length > 0) {
      const ranges = [];
      for (const entry of entriesFor(repo, rel, R3_EXEMPTIONS)) {
        for (const r of entryRanges(live, entry, null)) ranges.push(r);
      }
      for (const o of port) {
        if (!isCovered(ranges, o.index)) {
          violations.push({
            rule: 'R3',
            kind: 'hardcoded-port',
            repo,
            rel,
            line: lineOf(text, o.index),
            text: live.slice(Math.max(0, o.index - 50), o.index + 20).replace(/\n/g, ' '),
            why: '产品路径写死了 :60080 ⇒ ⇒ 蒙端口＝可能写进别人的大脑（B2 批次要清）',
          });
        }
      }
    }
  }

  // ── R4：落地页架构图（真判 ⇒ 判据本体在落地页措辞闸的 P12）────────
  // ⚠️ **为什么不再是「名义委托」**：原来这一族在**本闸里恒真**
  //   （判据住在别的文件里 ⇒ ⇒ 本闸自己从不判 ⇒ ⇒ 改坏了也不红）
  //   ⇒ ⇒ 现在**直接调 P12 的判据本体** ⇒ ⇒ 真判 ⇒ ⇒ 恒真那一格被堵住。
  if (rules.includes('R4')) {
    for (const label of archLayerViolations(text)) {
      violations.push({
        rule: 'R4',
        kind: 'retired-arch-layer',
        repo,
        rel,
        line: 0,
        text: label,
        why: '落地页的架构图里还有一层叫「端脑」⇒ ⇒ 那一层已于 2026-12-12 废除并入大脑仓 ⇒ ⇒ 判红',
      });
    }
  }

  // ── R5 / R6：用户可见文案面 ／ 文档现状真相源面 ────────────────────
  // ⚠️ **R5 零容忍**（用户屏幕上的字 ⇒ ⇒ 连史证词形也不许）；
  //   **R6 只许史证词形**（「端脑这一层已废除」那种 ⇒ ⇒ 史证留得住）。
  if (rules.includes('R5') || rules.includes('R6')) {
    const isHtmlFile = /\.html$/i.test(rel);
    const body = isHtmlFile ? stripHtmlComments(text) : text;
    for (const i of findCnTerm(body)) {
      if (rules.includes('R5')) {
        violations.push({
          rule: 'R5',
          kind: 'cn-ui-copy',
          repo,
          rel,
          line: lineOf(body, i),
          text: body.slice(Math.max(0, i - 30), i + 30).replace(/\n/g, ' '),
          why: '**用户看得见**的文案里出现「端脑」⇒ ⇒ 那一层不存在 ⇒ ⇒ 口径是大脑／脑面（这一面不留豁免口）',
        });
        continue;
      }
      const win = body.slice(Math.max(0, i - 18), i + 18);
      if (R1_HISTORY_FORMS.some((re) => re.test(win))) continue;
      violations.push({
        rule: 'R6',
        kind: 'cn-doc',
        repo,
        rel,
        line: lineOf(body, i),
        text: body.slice(Math.max(0, i - 40), i + 40).replace(/\n/g, ' '),
        why: '文档现状真相源面里出现「端脑」⇒ ⇒ 读者会当成今天的事实 ⇒ ⇒ 改写（或写成「端脑仓」那种史证词形）',
      });
    }
    // ⚠️ **R5 额外钉 Latin**（用户看得见的字里不许出现 telencephalon）
    //   ⇒ ⇒ **文档面不钉**（那里的 Latin 多半是历史路由名／文件名 ⇒ ⇒ 史证）
    if (rules.includes('R5')) {
      const low = body.toLowerCase();
      let at = low.indexOf('telencephalon');
      while (at >= 0) {
        violations.push({
          rule: 'R5',
          kind: 'tel-ui-copy',
          repo,
          rel,
          line: lineOf(body, at),
          text: body.slice(Math.max(0, at - 30), at + 30).replace(/\n/g, ' '),
          why: '**用户看得见**的文案里出现 telencephalon ⇒ ⇒ 那是兼容层／旧契约的事 ⇒ ⇒ 屏幕上不该出现',
        });
        at = low.indexOf('telencephalon', at + 13);
      }
    }
  }

  // ── R7：英文 endbrain 标识符族 ＋ 模块路径族 ─────────────────────────
  // ⚠️ **为什么不抹 Rust 测试块**：R2/R3 抹掉 #[cfg(test)] 是因为测试里那些是**假地址**（夹具）
  //   ⇒ ⇒ 而 R7 要判的**恰恰是测试里的标识符**（synapse src/tenant.rs 那个测试函数名就是残留）
  //   ⇒ ⇒ 所以 R7 判**全文**（不剥测试块）。
  // ⚠️ **为什么必须有这一族**：R1 只盯中文「端脑」、R2 只盯 telencephalon
  //   ⇒ ⇒ 英文 endbrain 标识符**六族全不判** ⇒ ⇒ 「那一层已废除」在英文层没有证据。
  if (rules.includes('R7')) {
    const r7Ranges = [];
    for (const entry of entriesFor(repo, rel, R7_EXEMPTIONS)) {
      for (const r of entryRanges(text, entry, null)) r7Ranges.push(r);
    }
    const r7mask = maskFor(rel)(text);
    for (const o of occurrences(text, r7mask, 'endbrain', { caseInsensitive: true })) {
      if (isCovered(r7Ranges, o.index)) continue;
      if (o.pos === 'comment') {
        const win = text.slice(Math.max(0, o.index - 24), o.index + 24);
        if (R7_HISTORY_FORMS.some((re) => re.test(win))) continue;
      }
      violations.push({
        rule: 'R7',
        kind: 'endbrain-identifier',
        repo,
        rel,
        line: lineOf(text, o.index),
        text: text.slice(Math.max(0, o.index - 40), o.index + 40).replace(/\n/g, ' '),
        why:
          '英文 endbrain 出现在' +
          (o.pos === 'comment' ? '注释' : o.pos === 'string' ? '字符串' : '代码') +
          '位 ⇒ ⇒ 那一层已于 2026-12-12 废除 ⇒ ⇒ 标识符口径是 encephalon（中文：大脑／脑面）',
      });
    }
    // ⚠️ **模块路径族** —— 文件名／目录名里的 endbrain（旧六族**连文件名都不看**）
    const pathRanges = [];
    for (const entry of entriesFor(repo, rel, R7_EXEMPTIONS)) {
      for (const r of entryRanges(rel, entry, null)) pathRanges.push(r);
    }
    const lowRel = rel.toLowerCase();
    let at = lowRel.indexOf('endbrain');
    while (at >= 0) {
      if (!isCovered(pathRanges, at)) {
        violations.push({
          rule: 'R7',
          kind: 'endbrain-path',
          repo,
          rel,
          line: 0,
          text: rel,
          why:
            '**模块路径**里还有 endbrain ⇒ ⇒ 那是一条以「已废除的那一层」命名的活路径 ⇒ ⇒ 改名（新名是 encephalon）',
        });
      }
      at = lowRel.indexOf('endbrain', at + 8);
    }
  }

  return { violations, notes };
}

/**
 * **解析「仓根覆盖」** —— `{仓名: 路径}` 的 JSON。
 *
 * ⚠️ **为什么要有这一格**：闸默认读**磁盘上那个检出**（主检出）
 *   ⇒ ⇒ 「在飞的工作树」里的改动**它看不见** ⇒ ⇒ 合线前的读数永远是旧的
 *   ⇒ ⇒ 「合线后会不会绿」这件事**没法提前证明**。
 * ⇒ ⇒ 显式指定仓根 ⇒ ⇒ 就能对着**将要合进去的那份内容**跑一遍
 *   ⇒ ⇒ 合线**之前**就拿到读数。
 * ⚠️ **不许静默**：JSON 坏了 / 路径不存在 ⇒ ⇒ 抛错或判「判不了」
 *   ⇒ ⇒ 绝不把「读不到」读成「干净」。
 */
export function parseRepoRoots(json) {
  if (!json || !String(json).trim()) return null;
  let obj;
  try {
    obj = JSON.parse(json);
  } catch (e) {
    throw new Error('仓根覆盖不是合法 JSON ⇒ ⇒ 判不了（不是「干净」）：' + json);
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error('仓根覆盖必须是一个 {仓名: 路径} 对象 ⇒ ⇒ 判不了');
  }
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v !== 'string' || !v.trim()) {
      throw new Error('仓根覆盖的 "' + k + '" 不是路径 ⇒ ⇒ 判不了');
    }
    out[k] = v.trim();
  }
  return out;
}

/**
 * **找受管仓** —— 本仓 + 兄弟仓。
 *
 * ⚠️ **两个位置都要认**（家族纪律）：本地＝兄弟目录；CI＝仓根之下。
 * ⚠️ **本仓（shadow）永远用 root 自己** ⇒ ⇒ 不会去判另一个检出。
 */
export function resolveRepos(root, familyRoot, overrides) {
  const map = new Map();
  const missing = [];
  const claimed = new Set();
  // ⚠️ **显式指定的仓根优先**（--repo-roots / ENDBRAIN_REPO_ROOTS）
  //   ⇒ ⇒ 「在飞的工作树」也能被读到 ⇒ ⇒ 合线前就能证明「合线后是绿的」
  //   ⇒ ⇒ 而且**不会**误读「还留在盘上的旧检出」把结论说错。
  // ⚠️ **本仓（shadow）永远用 root 自己** ⇒ ⇒ 不许被覆盖。
  if (overrides) {
    for (const [name, p] of Object.entries(overrides)) {
      if (name === 'shadow') continue;
      if (!p) continue;
      claimed.add(name);
      if (!existsSync(p)) {
        missing.push({ repo: name, path: p });
        continue;
      }
      map.set(name, resolve(p));
    }
  }
  map.set('shadow', root);
  const roots = [];
  if (familyRoot) roots.push(familyRoot);
  // ⚠️ 三层：工作树在 <仓>/.worktrees/<名字> ⇒ ⇒ 家族根在三层之外
  roots.push(resolve(root, '..'), resolve(root, '..', '..'), resolve(root, '..', '..', '..'), root);
  for (const r of roots) {
    let ents;
    try {
      ents = readdirSync(r, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of ents) {
      if (!e.isDirectory()) continue;
      if (e.name === 'shadow') continue; // ← 本仓自己 ⇒ 扫 root
      // ⚠️ **被显式指定的仓不许被自动发现顶替**（2026-12-15 变异复测撞到）
      //   ⇒ ⇒ 指定的路径不存在时**不许**静默回落去读「还留在盘上的旧检出」
      //   ⇒ ⇒ 那会把「读不到」读成「读到了别的」⇒ ⇒ 结论说错。
      if (claimed.has(e.name)) continue;
      const p = join(r, e.name);
      const gitPath = join(p, '.git');
      if (!existsSync(gitPath)) continue;
      let isDir = false;
      try {
        isDir = statSync(gitPath).isDirectory();
      } catch {
        continue;
      }
      if (!isDir) continue; // ← worktree 的 .git 是文件 ⇒ 不是独立仓
      if (!map.has(e.name)) map.set(e.name, p);
    }
  }
  return { repos: map, missing };
}

/**
 * **跑一遍**。
 * @param {{root?:string, familyRoot?:string}} options
 */
export function runGate(options) {
  const opts = options || {};
  const root = opts.root || REPO_ROOT;
  const familyRoot = opts.familyRoot || process.env.ENDBRAIN_FAMILY_ROOT || '';
  const overrides = opts.repoRoots || parseRepoRoots(process.env.ENDBRAIN_REPO_ROOTS || '');
  const { repos, missing } = resolveRepos(root, familyRoot || null, overrides);

  const violations = [];
  const notes = [];
  const cannotJudge = [];
  for (const m of missing) {
    cannotJudge.push({
      repo: m.repo,
      why: '**指定的仓根不存在**（' + m.path + '）⇒ ⇒ 判不了（≠ 没问题）',
    });
  }
  const scannedRepos = [];
  let files = 0;

  // ⚠️ **每族扫到几个单位**（覆盖面）—— 用来判「这一族被掏空了没」。
  const ruleScanned = {};
  // ⚠️ **判不了的族** —— 它们不参与覆盖面判定（读不到 ≠ 掏空 ⇒ ⇒ 那是「判不了」）。
  const ruleCannotJudge = new Set();
  const scanList = (face, list) => {
    for (const f of list) {
      files += 1;
      let text;
      try {
        text = readFileSync(f.abs, 'utf8');
      } catch {
        continue;
      }
      const r = evaluate({ repo: face.repo, rel: f.rel, text, rules: face.rules });
      for (const v of r.violations) violations.push(v);
      for (const n of r.notes) notes.push(n);
      for (const rule of face.rules) ruleScanned[rule] = (ruleScanned[rule] || 0) + 1;
    }
  };

  for (const face of CODE_FACES) {
    const repoRoot = repos.get(face.repo);
    if (!repoRoot) {
      cannotJudge.push({
        repo: face.repo,
        why: '受管仓没检出 ⇒ ⇒ 它的残留本闸看不见 ⇒ ⇒ 判不了（≠ 没问题）',
      });
      for (const rule of face.rules) ruleCannotJudge.add(rule);
      continue;
    }
    if (!scannedRepos.includes(face.repo)) scannedRepos.push(face.repo);
    for (const p of face.paths) {
      const list = [];
      walkFiles(repoRoot, p, list);
      if (list.length === 0) {
        cannotJudge.push({
          repo: face.repo,
          path: p,
          why: '扫描面指不到任何源文件 ⇒ ⇒ 判据对着空气跑 ⇒ ⇒ 判不了',
        });
        for (const rule of face.rules) ruleCannotJudge.add(rule);
        continue;
      }
      scanList(face, list);
    }
  }

  // ── R5：用户可见文案面（i18n / l10n / 生成物 / 落地页）────────────
  for (const face of UI_TEXT_FACES) {
    const repoRoot = repos.get(face.repo);
    if (!repoRoot) {
      cannotJudge.push({
        repo: face.repo,
        why: '文案面所属仓没检出 ⇒ ⇒ 判不了（≠ 没问题）',
      });
      for (const rule of face.rules) ruleCannotJudge.add(rule);
      continue;
    }
    for (const p of face.paths) {
      const list = [];
      walkTextFiles(repoRoot, p, list, face.include);
      if (list.length === 0) {
        cannotJudge.push({
          repo: face.repo,
          path: p,
          why: '文案面指不到任何文件 ⇒ ⇒ 判据对着空气跑 ⇒ ⇒ 判不了',
        });
        for (const rule of face.rules) ruleCannotJudge.add(rule);
        continue;
      }
      scanList(face, list);
    }
  }

  // ── R6：文档现状真相源面（README / ARCHITECTURE / INDEX …）─────────
  for (const face of DOC_FACES) {
    const repoRoot = repos.get(face.repo);
    if (!repoRoot) {
      cannotJudge.push({
        repo: face.repo,
        why: '文档面所属仓没检出 ⇒ ⇒ 判不了（≠ 没问题）',
      });
      for (const rule of face.rules) ruleCannotJudge.add(rule);
      continue;
    }
    const list = [];
    walkDocFiles(repoRoot, '.', list, face);
    if (list.length === 0) {
      cannotJudge.push({
        repo: face.repo,
        path: '(文档面)',
        why: '文档面指不到任何文件 ⇒ ⇒ 判据对着空气跑 ⇒ ⇒ 判不了',
      });
      for (const rule of face.rules) ruleCannotJudge.add(rule);
      continue;
    }
    scanList(face, list);
  }

  // ── R4：落地页（真判 ⇒ 判据本体在落地页措辞闸的 P12）─────────────
  {
    const repoRoot = repos.get(LANDING_FACE.repo);
    const abs = repoRoot ? join(repoRoot, LANDING_FACE.path) : null;
    if (!repoRoot || !abs || !existsSync(abs)) {
      cannotJudge.push({
        repo: LANDING_FACE.repo,
        path: LANDING_FACE.path,
        why: '读不到落地页 ⇒ ⇒ R4 判不了（≠ 没问题）',
      });
      for (const rule of LANDING_FACE.rules) ruleCannotJudge.add(rule);
    } else {
      scanList(LANDING_FACE, [{ abs, rel: LANDING_FACE.path }]);
    }
  }

  // ⚠️ **行为探针** —— 每族判据都必须咬得住一个**合成坏样本**
  //   ⇒ ⇒ 判据被掏空／改成恒真 ⇒ ⇒ 探针不红 ⇒ ⇒ **闸自己红**（EXIT=1）
  //   ⚠️ **这就是「掏空／恒真 ⇒ 普通跑 EXIT=1」的落点**：不是靠注释提醒，是靠**行为**。
  for (const p of RULE_PROBES) {
    const r = evaluate(Object.assign({}, p.input, { rules: [p.rule] }));
    const ok = r.violations.some((v) => v.rule === p.rule && v.kind === p.kind);
    if (!ok) {
      violations.push({
        rule: p.rule,
        kind: 'probe-blinded',
        repo: 'shadow',
        rel: '(探针)',
        line: 0,
        text: p.name,
        why: '这一族判据**咬不住自己的坏样本** ⇒ ⇒ 判据被掏空／恒真 ⇒ ⇒ 判红（不许静默默认绿）',
      });
    }
  }

  // ⚠️ **最小覆盖面** —— 某一族的面被掏空 ⇒ ⇒ 判红（不许静默默认绿）
  for (const [rule, min] of Object.entries(RULE_MIN_COVERAGE)) {
    if (ruleCannotJudge.has(rule)) continue;
    const got = ruleScanned[rule] || 0;
    if (got >= min) continue;
    violations.push({
      rule,
      kind: 'coverage-too-small',
      repo: '-',
      rel: '(覆盖面)',
      line: 0,
      text: '这一族只扫到 ' + got + ' 个单位（要求 ≥ ' + min + '）',
      why: '这一族的面被掏空／指错了 ⇒ ⇒ 判据对着空气跑 ⇒ ⇒ 判红（不许静默默认绿）',
    });
  }

  const byRule = {};
  for (const v of violations) byRule[v.rule] = (byRule[v.rule] || 0) + 1;

  return {
    violations,
    notes,
    cannotJudge,
    files,
    repos: scannedRepos,
    roots: Array.from(repos.entries()).map(([k, v]) => k + '=' + v),
    ruleCount: RULE_COUNT,
    failedRules: Object.keys(byRule).length,
    byRule,
  };
}
