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
 * ## 为什么用「静态抽文本」而不是运行时比对
 *
 * ⚠️ Dart 那一侧**跑不起来**（要 Flutter 环境）⇒ ⇒ 闸必须是**纯文本**的
 * ⇒ ⇒ CI 与本机都能跑 ⇒ ⇒ **判据不许依赖运行环境**。
 *
 * ## 退出码
 *
 * - `0` 绿（两仓逐字一致）
 * - `1` 红（不一致 ／ 自检红）
 * - `2` 判不了（读不到文件）
 *
 * ## 尺子自己失明的那一族
 *
 * ⚠️ **注释里写着被查的字样 ⇒ ⇒ 尺子必须自己剥**（共享实现
 * `scripts/lib/strip-comments.mjs`：Rust 的块注释**可嵌套**、Dart 的不可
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

/** Dart 侧输出语言指令：`kReplyInstructions` 映射。 */
function extractDartInstructions(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const arr = code.match(/kReplyInstructions\s*=\s*\{([\s\S]*?)\};/);
  if (!arr) return null;
  return [...arr[1].matchAll(/'([a-z-]+)'\s*:\s*'([^']+)'/g)]
    .map((m) => ({ id: m[1], text: m[2] }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** 输出语言指令逐字比对 ⇒ 差异清单（空数组＝一致）。 */
function compareInstructions(rust, dart) {
  const diffs = [];
  if (!rust || !dart) return ['读不出输出语言指令'];
  if (rust.length !== dart.length) {
    diffs.push('输出语言指令条数不同：Rust ' + rust.length + ' ／ Dart ' + dart.length);
  }
  const n = Math.min(rust.length, dart.length);
  for (let i = 0; i < n; i++) {
    if (rust[i].id !== dart[i].id) {
      diffs.push('输出语言指令第 ' + (i + 1) + ' 条 id 不同：Rust ' + rust[i].id + ' ／ Dart ' + dart[i].id);
    } else if (rust[i].text !== dart[i].text) {
      diffs.push('输出语言指令 ' + rust[i].id + ' 的文案不同：Rust「' + rust[i].text + '」／ Dart「' + dart[i].text + '」');
    }
  }
  return diffs;
}

/** Dart 侧词表：`kTextLanguages` 数组。 */
/** Rust 侧**归一用例表**：`LANGUAGE_TAG_CASES` 数组 ⇒ ⇒ 产出 `tag=id` 行。 */
function extractRustTagCases(text) {
  const code = stripComments(text, { nested: true, rust: true });
  const arr = code.match(/LANGUAGE_TAG_CASES:[^=]*=\s*&\[([\s\S]*?)\];/);
  if (!arr) return null;
  return [...arr[1].matchAll(/\(\s*"([^"]*)"\s*,\s*"([^"]*)"\s*\)/g)].map((m) => m[1] + '=' + m[2]);
}

/** Dart 侧**归一用例表**：`kLanguageTagCases` 数组 ⇒ ⇒ 产出 `tag=id` 行。 */
function extractDartTagCases(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const arr = code.match(/kLanguageTagCases\s*=\s*\[([\s\S]*?)\];/);
  if (!arr) return null;
  return [...arr[1].matchAll(/\[\s*'([^']*)'\s*,\s*'([^']*)'\s*\]/g)].map((m) => m[1] + '=' + m[2]);
}

/** 归一口径逐字比对 ⇒ 差异清单（空数组＝一致）。 */
function compareTagCases(rust, dart) {
  const diffs = [];
  if (!rust || !dart) return ['读不出归一用例表'];
  if (rust.length !== dart.length) {
    diffs.push('归一用例表条数不同：Rust ' + rust.length + ' ／ Dart ' + dart.length);
  }
  const n = Math.min(rust.length, dart.length);
  for (let i = 0; i < n; i++) {
    if (rust[i] !== dart[i]) {
      diffs.push('归一用例表第 ' + (i + 1) + ' 行不同：Rust「' + rust[i] + '」／ Dart「' + dart[i] + '」');
    }
  }
  return diffs;
}

function extractDart(text) {
  const code = stripComments(text, { nested: false, rust: false });
  const arr = code.match(/kTextLanguages\s*=\s*\[([\s\S]*?)\];/);
  if (!arr) return null;
  return [...arr[1].matchAll(/TextLanguageInfo\(\s*'([^']+)'\s*,\s*'([^']+)'\s*\)/g)].map((m) => ({
    id: m[1],
    label: m[2],
  }));
}

/** 逐字比对 ⇒ 返回差异清单（空数组＝一致）。 */
function compare(rust, dart) {
  const diffs = [];
  if (!rust || !dart) return ['读不出词表'];
  if (rust.length !== dart.length) {
    diffs.push('条数不同：Rust ' + rust.length + ' ／ Dart ' + dart.length);
  }
  const n = Math.min(rust.length, dart.length);
  for (let i = 0; i < n; i++) {
    if (rust[i].id !== dart[i].id) {
      diffs.push('第 ' + (i + 1) + ' 条 id 不同：Rust ' + rust[i].id + ' ／ Dart ' + dart[i].id);
    }
    if (rust[i].label !== dart[i].label) {
      diffs.push('第 ' + (i + 1) + ' 条 label 不同：Rust ' + rust[i].label + ' ／ Dart ' + dart[i].label);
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

function selfTest() {
  const rustText = readOrNull(RUST);
  const dartText = readOrNull(DART);
  if (rustText === null || dartText === null) {
    console.error('✖ 自检判不了：读不到词表文件');
    return 2;
  }
  const rust = extractRust(rustText);
  const dart = extractDart(dartText);
  if (!rust || !dart) {
    console.error('✖ 自检判不了：抽不出词表');
    return 2;
  }
  // ① 真样本必须一致（否则尺子瞎了）。
  const real = compare(rust, dart);
  if (real.length !== 0) {
    console.error('✖ 自检红：真样本就不一致 ⇒ ' + real.join(' ／ '));
    return 1;
  }
  // ② 坏样本必须被抓（否则尺子是恒零的假读数）。
  const badLabel = dart.map((d, i) => (i === 0 ? { id: d.id, label: '错一个' } : d));
  const badId = dart.map((d, i) => (i === 0 ? { id: 'xx', label: d.label } : d));
  const short = dart.slice(0, Math.max(1, dart.length - 1));
  const cases = [
    ['label 不同', badLabel],
    ['id 不同', badId],
    ['条数不同', short],
  ];  // ③ **输出语言指令**：真样本一致 ＋ 坏样本（改一句文案／少一条）必须被抓。
  const rustInstr = extractRustInstructions(rustText);
  const dartInstr = extractDartInstructions(dartText);
  if (!rustInstr || !dartInstr) {
    console.error('✖ 自检判不了：抽不出输出语言指令');
    return 2;
  }
  const instrReal = compareInstructions(rustInstr, dartInstr);
  if (instrReal.length !== 0) {
    console.error('✖ 自检红：输出语言指令的真样本就不一致 ⇒ ' + instrReal.join(' ／ '));
    return 1;
  }
  const badText = dartInstr.map((d, i) => (i === 0 ? { id: d.id, text: '错一句' } : d));
  const shortInstr = dartInstr.slice(0, Math.max(1, dartInstr.length - 1));
  for (const [name, sample] of [['指令文案不同', badText], ['指令条数不同', shortInstr]]) {
    if (compareInstructions(rustInstr, sample).length === 0) {
      console.error('✖ 自检红：尺子抓不住「' + name + '」这一格（恒零的假读数）');
      return 1;
    }
  }
  for (const [name, sample] of cases) {
  // ④ **归一口径**：真样本一致 ＋ 坏样本（改一行／少一行）必须被抓。
  const rustTags = extractRustTagCases(rustText);
  const dartTags = extractDartTagCases(dartText);
  if (!rustTags || !dartTags) {
    console.error('✖ 自检判不了：抽不出归一用例表');
    return 2;
  }
  const tagReal = compareTagCases(rustTags, dartTags);
  if (tagReal.length !== 0) {
    console.error('✖ 自检红：归一用例表的真样本就不一致 ⇒ ' + tagReal.join(' ／ '));
    return 1;
  }
  const badTag = dartTags.map((t, i) => (i === 0 ? 'zh=错一个' : t));
  const shortTag = dartTags.slice(0, Math.max(1, dartTags.length - 1));
  for (const [name, sample] of [['归一行不同', badTag], ['归一条数不同', shortTag]]) {
    if (compareTagCases(rustTags, sample).length === 0) {
      console.error('✖ 自检红：尺子抓不住「' + name + '」这一格（恒零的假读数）');
      return 1;
    }
  }

    if (compare(rust, sample).length === 0) {
      console.error('✖ 自检红：尺子抓不住「' + name + '」这一格（恒零的假读数）');
      return 1;
    }
  }
  console.log('✔ 自检 8/8（真样本一致 ＋ label／id／条数／指令文案／指令条数／归一行／归一条数七种坏样本都被抓住）');
  return 0;
}

function main() {
  if (process.argv.includes('--self-test')) {
    process.exit(selfTest());
  }
  const rustText = readOrNull(RUST);
  const dartText = readOrNull(DART);
  if (rustText === null || dartText === null) {
    console.error('✖ 判不了：读不到词表文件（' + (rustText === null ? RUST : DART) + '）');
    process.exit(2);
  }
  const rust = extractRust(rustText);
  const dart = extractDart(dartText);
  if (!rust || !dart) {
    console.error('✖ 判不了：抽不出词表');
    process.exit(2);
  }
  const diffs = compare(rust, dart);
  // ⚠️ **输出语言指令也要逐字一致** —— 端脑云腿那句（Rust）与客户端那份
  // （Dart）**不许各写各的** ⇒ ⇒ 两句不一样 ⇒ ⇒ 两端行为不一样。
  const instructionDiffs = compareInstructions(
    extractRustInstructions(rustText),
    extractDartInstructions(dartText)
  );
  // ⚠️ **归一口径也要逐字一致** —— 「截主标签」这一条规则在 Rust 与 Dart
  // 各写了一份 ⇒ ⇒ 两份必漂 ⇒ ⇒ 前缀匹配那类误判会先在一边复活。
  const tagDiffs = compareTagCases(
    extractRustTagCases(rustText),
    extractDartTagCases(dartText)
  );
  if (diffs.length > 0 || instructionDiffs.length > 0 || tagDiffs.length > 0) {
  console.error('✖ 语种词表跨仓不一致：');
  for (const d of diffs) console.error('   · ' + d);
  for (const d of instructionDiffs) console.error('   · ' + d);
  for (const d of tagDiffs) console.error('   · ' + d);
  process.exit(1);
}
  console.log('✔ 语种词表跨仓一致（' + rust.length + ' 条：' + rust.map((r) => r.id).join(' ／ ') + '）＋ 归一口径一致（' + (extractRustTagCases(rustText) || []).length + ' 条用例）');
  process.exit(0);
}

main();
