#!/usr/bin/env node
/**
 * **跨仓语种词表一致性闸** —— 「统一语言枚举」这件事的**承重判据**。
 *
 * ## 这一闸守什么
 *
 * ⚠️ 语种的**词汇与语义**住在家族级 crate（`synapse/crates/languages`，
 * 照 `crates/modalities` 的先例）⇒ ⇒ **Rust 侧四仓共用同一份**。
 * ⇒ ⇒ 但 **Dart／TS 侧不能 path-depend Rust** ⇒ ⇒ 那一侧只能**抄一份**
 * ⇒ ⇒ **两份必漂** ⇒ ⇒ 所以要有这一闸：**逐字比对**。
 *
 * ## 三头（2026-12-08 第六刀）
 *
 * ⚠️ 桌面端（TS）也接上了同一套词汇与归一 ⇒ ⇒ 这一闸从**两头**变**三头**：
 * · **词表**（5 条 id／label）—— Rust ⇄ Dart ⇄ TS
 * · **输出语言指令**（5 句）—— Rust ⇄ Dart ⇄ TS
 * · **归一用例表**（19 条）—— Rust ⇄ Dart ⇄ TS
 * · **音色 locale 映射**（6 档）—— Dart ⇄ TS（⚠️ **Rust 侧没有这一格**：
 *   服务器按**语言**挑 TTS 族，**locale 是客户端**（系统嗓子）的概念 ⇒ ⇒
 *   硬要在 Rust 侧造一张就是造一张没人用的表）。
 *
 * ## 为什么用「静态抽文本」而不是运行时比对
 *
 * ⚠️ Dart 那一侧**跑不起来**（要 Flutter 环境）⇒ ⇒ 闸必须是**纯文本**的
 * ⇒ ⇒ CI 与本机都能跑 ⇒ ⇒ **判据不许依赖运行环境**。
 *
 * ## 退出码
 *
 * - `0` 绿（多头逐字一致）
 * - `1` 红（不一致 ／ 自检红）
 * - `2` 判不了（读不到文件）
 *
 * ## 尺子自己失明的那一族
 *
 * ⚠️ **注释里写着被查的字样 ⇒ ⇒ 尺子必须自己剥**（共享实现
 * `scripts/lib/strip-comments.mjs`：Rust 的块注释**可嵌套**、Dart／TS 的不可
 * ⇒ ⇒ 两边参数不同）⇒ ⇒ 不剥就是一堆误报。
 * ⚠️ **自检必须证明尺子不是恒零的假读数**（`--self-test`：真样本一致 ＋
 * 坏样本必须被抓）。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { stripComments } from './lib/strip-comments.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..');            // 父仓（shadow）
const FAMILY = path.resolve(REPO, '..');          // 家族根（iBLOC）

const RUST = path.join(FAMILY, 'synapse', 'crates', 'languages', 'src', 'lib.rs');
const DART = path.join(REPO, 'shadow-mobile', 'lib', 'text_language.dart');
const TS = path.join(REPO, 'shadow-desktop', 'src', 'lib', 'language.ts');

/** Rust 侧词表：`LANGUAGES` 数组 ＋ `id()`／`label()` 的 match 分支。 */
function extractRust(text) {
  const code = stripComments(text, { nested: true, rust: true });
  const idMap = new Map();
  const labelMap = new Map();
  for (const m of code.matchAll(/Self::([A-Za-z]+)\s*=>\s*Some\("([a-z-]+)"\)/g)) {
    idMap.set(m[1], m[2]);
  }
  for (const m of code.matchAll(/Self::([A-Za-z]+)\s*=>\s*"([^"]+)"/g)) {
    labelMap.set(m[1], m[2]);
  }
  const arr = code.match(/pub const LANGUAGES:\s*&\[Language\]\s*=\s*&\[([\s\S]*?)\];/);
  if (!arr) return null;
  const names = [...arr[1].matchAll(/Language::([A-Za-z]+)/g)].map((m) => m[1]);
  return names.map((n) => ({ id: idMap.get(n) ?? null, label: labelMap.get(n) ?? null }));
}

/** Rust 侧输出语言指令：`reply_instruction` 的 match 分支。 */
function extractRustInstructions(text) {
  const code = stripComments(text, { nested: true, rust: true });
  const idMap = new Map();
  for (const m of code.matchAll(/Self::([A-Za-z]+)\s*=>\s*Some\("([a-z-]+)"\)/g)) {
    idMap.set(m[1], m[2]);
  }
  const out = [];
  for (const m of code.matchAll(/Language::([A-Za-z]+)\s*=>\s*Some\("([^"]+)"\)/g)) {
    const id = idMap.get(m[1]);
    if (id) out.push({ id, text: m[2] });
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Rust 侧**归一用例表**：`LANGUAGE_TAG_CASES` 数组 ⇒ ⇒ 产出 `tag=id` 行。 */
function extractRustTagCases(text) {
  const code = stripComments(text, { nested: true, rust: true });
  const arr = code.match(/LANGUAGE_TAG_CASES:[^=]*=\s*&\[([\s\S]*?)\];/);
  if (!arr) return null;
  return [...arr[1].matchAll(/\(\s*"([^"]*)"\s*,\s*"([^"]*)"\s*\)/g)].map((m) => m[1] + '=' + m[2]);
}

/** Dart 侧词表：`kTextLanguages` 数组。 */
function extractDart(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const arr = code.match(/kTextLanguages\s*=\s*\[([\s\S]*?)\];/);
  if (!arr) return null;
  return [...arr[1].matchAll(/TextLanguageInfo\(\s*'([^']+)'\s*,\s*'([^']+)'\s*\)/g)].map((m) => ({
    id: m[1],
    label: m[2],
  }));
}

/** Dart 侧输出语言指令：`kReplyInstructions` 映射。 */
function extractDartInstructions(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const arr = code.match(/kReplyInstructions\s*=\s*\{([\s\S]*?)\};/);
  if (!arr) return null;
  return [...arr[1].matchAll(/'([a-z-]+)'\s*:\s*'([^']+)'/g)]
    .map((m) => ({ id: m[1], text: m[2] }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Dart 侧**归一用例表**：`kLanguageTagCases` 数组 ⇒ ⇒ 产出 `tag=id` 行。 */
function extractDartTagCases(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const arr = code.match(/kLanguageTagCases\s*=\s*\[([\s\S]*?)\];/);
  if (!arr) return null;
  return [...arr[1].matchAll(/\[\s*'([^']*)'\s*,\s*'([^']*)'\s*\]/g)].map((m) => m[1] + '=' + m[2]);
}

/** Dart 侧**音色 locale 映射**：`kTextLanguageLocales`。 */
function extractDartLocales(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const arr = code.match(/kTextLanguageLocales\s*=\s*\{([\s\S]*?)\};/);
  if (!arr) return null;
  return [...arr[1].matchAll(/'([a-z-]+)'\s*:\s*'([^']+)'/g)]
    .map((m) => ({ id: m[1], locale: m[2] }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** TS 侧词表：`TEXT_LANGUAGES` 数组。 */
function extractTs(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const arr = code.match(/TEXT_LANGUAGES:\s*TextLanguageInfo\[\]\s*=\s*\[([\s\S]*?)\];/);
  if (!arr) return null;
  return [...arr[1].matchAll(/\{\s*id:\s*'([^']+)'\s*,\s*label:\s*'([^']+)'\s*\}/g)].map((m) => ({
    id: m[1],
    label: m[2],
  }));
}

/** TS 侧输出语言指令：`REPLY_INSTRUCTIONS` 映射。 */
function extractTsInstructions(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const arr = code.match(/REPLY_INSTRUCTIONS:\s*Record<string,\s*string>\s*=\s*\{([\s\S]*?)\};/);
  if (!arr) return null;
  return [...arr[1].matchAll(/([a-z-]+):\s*'([^']*)'/g)]
    .map((m) => ({ id: m[1], text: m[2] }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** TS 侧**归一用例表**：`LANGUAGE_TAG_CASES` 数组。 */
function extractTsTagCases(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const arr = code.match(/LANGUAGE_TAG_CASES:\s*\[string,\s*string\]\[\]\s*=\s*\[([\s\S]*?)\];/);
  if (!arr) return null;
  return [...arr[1].matchAll(/\[\s*'([^']*)'\s*,\s*'([^']*)'\s*\]/g)].map((m) => m[1] + '=' + m[2]);
}

/** TS 侧**音色 locale 映射**：`TEXT_LANGUAGE_LOCALES`。 */
function extractTsLocales(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const arr = code.match(/TEXT_LANGUAGE_LOCALES:\s*Record<string,\s*string>\s*=\s*\{([\s\S]*?)\};/);
  if (!arr) return null;
  return [...arr[1].matchAll(/([a-z-]+):\s*'([^']+)'/g)]
    .map((m) => ({ id: m[1], locale: m[2] }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * **多头逐字比对**（两两比）⇒ 差异清单（空数组＝一致）。
 *
 * ⚠️ 条目可以是对象（词表／指令／locale）或字符串（归一用例表）⇒ ⇒
 * ⇒ 一律归一成字符串再比 ⇒ ⇒ 一把尺子量所有格子。
 */
function compareAcross(heads, what) {
  const diffs = [];
  for (let i = 0; i < heads.length; i++) {
    for (let j = i + 1; j < heads.length; j++) {
      const a = heads[i].items;
      const b = heads[j].items;
      const an = heads[i].name;
      const bn = heads[j].name;
      if (!a || !b) {
        diffs.push('读不出' + what + '（' + an + '／' + bn + '）');
        continue;
      }
      if (a.length !== b.length) {
        diffs.push(what + '条数不同：' + an + ' ' + a.length + ' ／ ' + bn + ' ' + b.length);
      }
      const n = Math.min(a.length, b.length);
      for (let k = 0; k < n; k++) {
        const as = typeof a[k] === 'string' ? a[k] : JSON.stringify(a[k]);
        const bs = typeof b[k] === 'string' ? b[k] : JSON.stringify(b[k]);
        if (as !== bs) {
          diffs.push(what + '第 ' + (k + 1) + ' 条不同：' + an + '「' + as + '」／ ' + bn + '「' + bs + '」');
        }
      }
    }
  }
  return diffs;
}

function readOrNull(p) {
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

/** 读三头 ⇒ 抽四格 ⇒ 装成 heads（抽不出的那格＝null ⇒ 判不了）。 */
function loadAll() {
  const rustText = readOrNull(RUST);
  const dartText = readOrNull(DART);
  const tsText = readOrNull(TS);
  const missing = [];
  if (rustText === null) missing.push(RUST);
  if (dartText === null) missing.push(DART);
  if (tsText === null) missing.push(TS);
  if (missing.length > 0) return { missing };
  return {
    rustText,
    dartText,
    tsText,
    vocab: [
      { name: 'Rust', items: extractRust(rustText) },
      { name: 'Dart', items: extractDart(dartText) },
      { name: 'TS', items: extractTs(tsText) },
    ],
    instructions: [
      { name: 'Rust', items: extractRustInstructions(rustText) },
      { name: 'Dart', items: extractDartInstructions(dartText) },
      { name: 'TS', items: extractTsInstructions(tsText) },
    ],
    tags: [
      { name: 'Rust', items: extractRustTagCases(rustText) },
      { name: 'Dart', items: extractDartTagCases(dartText) },
      { name: 'TS', items: extractTsTagCases(tsText) },
    ],
    locales: [
      { name: 'Dart', items: extractDartLocales(dartText) },
      { name: 'TS', items: extractTsLocales(tsText) },
    ],
  };
}

function selfTest() {
  const all = loadAll();
  if (all.missing) {
    console.error('✖ 自检判不了：读不到文件（' + all.missing.join(' ／ ') + '）');
    return 2;
  }
  let checks = 0;
  /** 真样本必须一致（否则尺子瞎了）。 */
  const real = [
    ['词表', all.vocab],
    ['输出语言指令', all.instructions],
    ['归一用例表', all.tags],
    ['音色 locale 映射', all.locales],
  ];
  for (const [what, heads] of real) {
    checks++;
    const d = compareAcross(heads, what);
    if (d.length !== 0) {
      console.error('✖ 自检红：' + what + '的真样本就不一致 ⇒ ' + d.join(' ／ '));
      return 1;
    }
  }
  /** 坏样本必须被抓（否则尺子是恒零的假读数）。 */
  const tsVocab = all.vocab[2].items;
  const tsInstr = all.instructions[2].items;
  const tsTags = all.tags[2].items;
  const tsLocales = all.locales[1].items;
  const cases = [
    ['词表 label 不同', all.vocab, '词表', tsVocab.map((x, i) => (i === 0 ? { id: x.id, label: '错一个' } : x))],
    ['词表 id 不同', all.vocab, '词表', tsVocab.map((x, i) => (i === 0 ? { id: 'xx', label: x.label } : x))],
    ['词表条数不同', all.vocab, '词表', tsVocab.slice(0, Math.max(1, tsVocab.length - 1))],
    ['指令文案不同', all.instructions, '输出语言指令', tsInstr.map((x, i) => (i === 0 ? { id: x.id, text: '错一句' } : x))],
    ['指令条数不同', all.instructions, '输出语言指令', tsInstr.slice(0, Math.max(1, tsInstr.length - 1))],
    ['归一行不同', all.tags, '归一用例表', tsTags.map((x, i) => (i === 0 ? 'zh=错一个' : x))],
    ['归一条数不同', all.tags, '归一用例表', tsTags.slice(0, Math.max(1, tsTags.length - 1))],
    ['locale 值不同', all.locales, '音色 locale 映射', tsLocales.map((x, i) => (i === 0 ? { id: x.id, locale: 'xx-XX' } : x))],
    ['locale 条数不同', all.locales, '音色 locale 映射', tsLocales.slice(0, Math.max(1, tsLocales.length - 1))],
  ];
  for (const [name, heads, what, sample] of cases) {
    checks++;
    const mutated = heads.map((h, i) => (i === heads.length - 1 ? { name: h.name, items: sample } : h));
    if (compareAcross(mutated, what).length === 0) {
      console.error('✖ 自检红：尺子抓不住「' + name + '」这一格（恒零的假读数）');
      return 1;
    }
  }
  console.log('✔ 自检 ' + checks + '/' + checks + '（真样本一致 ＋ 九种坏样本都被抓住）');
  return 0;
}

function main() {
  if (process.argv.includes('--self-test')) {
    process.exit(selfTest());
  }
  const all = loadAll();
  if (all.missing) {
    console.error('✖ 判不了：读不到文件（' + all.missing.join(' ／ ') + '）');
    process.exit(2);
  }
  const groups = [
    ['词表', all.vocab],
    ['输出语言指令', all.instructions],
    ['归一用例表', all.tags],
    ['音色 locale 映射', all.locales],
  ];
  let bad = 0;
  for (const [what, heads] of groups) {
    const diffs = compareAcross(heads, what);
    if (diffs.length === 0) continue;
    bad++;
    console.error('✖ 语种' + what + '跨仓不一致：');
    for (const d of diffs) console.error('   · ' + d);
  }
  if (bad > 0) process.exit(1);
  const vocab = all.vocab[0].items || [];
  console.log('✔ 语种跨仓一致（' + vocab.length + ' 条：' + vocab.map((r) => r.id).join(' ／ ') + '）＋ 输出语言指令 ' + (all.instructions[0].items || []).length + ' 句 ＋ 归一用例表 ' + (all.tags[0].items || []).length + ' 条 ＋ 音色 locale ' + (all.locales[0].items || []).length + ' 档（三头：Rust ⇄ Dart ⇄ TS）');
  process.exit(0);
}

main();
