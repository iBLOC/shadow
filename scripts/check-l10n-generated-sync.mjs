#!/usr/bin/env node
/**
 * 闸：移动端 l10n 的**词表 ⇄ 生成物**同步 —— 「界面不许显示裸 key」的反面
 * ============================================================================
 *
 * ## 它守的是什么
 *
 *   ⚠️ **「生成物不许手改」是纪律，不是机制** ⇒ ⇒ 而「生成物不许落后于
 *   词表」**没人盯** ⇒ ⇒ 落后了会怎样？
 *
 *   ❶ **词表加了键、生成物没重生成** ⇒ ⇒ `l10n.新键` **在 Dart 里根本
 *      不存在** ⇒ ⇒ 编译红（这一格是**响的**）。
 *   ❷ **生成物里有键、词表里没有** ⇒ ⇒ 那一格**永远不会被翻译** ⇒ ⇒
 *      中文界面显示英文 ⇒ ⇒ **比裸 key 更隐蔽**（英文用户看不出来）。
 *   ❸ **两份词表（en 模板 ＋ zh）对不齐** ⇒ ⇒ 缺的那一份 ⇒ ⇒ 那个语种
 *      显示**另一种语言**（i18next 的兜底）⇒ ⇒ 破相。
 *
 *   ⇒ ⇒ 三件事都要判 ⇒ ⇒ 而**现有关键闸只管桌面端**（`check-i18n-key-
 *   completeness.mjs` 自己写着「移动端是 arb ＋ 生成物，形状不同，**不在
 *   本闸范围**」）⇒ ⇒ **这一族在移动端是空的**。
 *
 * ## 它怎么判（五条）
 *
 *   ❶ **模板 arb 的每个键 ⇒ 抽象类里都要有取值器**（否则 Dart 侧编不过）。
 *   ❷ **抽象类里的每个取值器 ⇒ 模板 arb 里都要有键**（否则那是**上一次的
 *      残留** ⇒ ⇒ 那一格永远不会被翻译）。
 *   ❸ **模板 arb 的每个键 ⇒ 每个语种文件里都要有实现**（否则那个语种显示
 *      另一种语言）。
 *   ❹ **每个语种文件里的每个实现 ⇒ 模板 arb 里都要有键**（反向的残留）。
 *   ❺ **en 与 zh 两份词表要逐键对齐**（任一方向缺键都判红）。
 *
 * ## 覆盖面（写清楚，免得后来人以为它管了全仓）
 *
 *   · **只管移动端**（`shadow-mobile/lib/l10n/*.arb` ＋
 *     `shadow-mobile/lib/generated/l10n/*`）。
 *   · **只看键的集合**，不看值 ⇒ ⇒ 文案写得好不好不是这一格的事。
 *   · arb 里以 `@` 开头的是**元数据**（描述、占位符）⇒ ⇒ 不算键。
 *
 * ## 退出码
 *
 *   0 绿 / 1 红 / **2 判不了**（词表或生成物读不到 ⇒ ⇒ ≠ 没问题）。
 *
 * 用法：
 *   node scripts/check-l10n-generated-sync.mjs
 *   node scripts/check-l10n-generated-sync.mjs --self-test
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const MOBILE = join(REPO_ROOT, 'shadow-mobile');

const ARB_EN = join(MOBILE, 'lib', 'l10n', 'app_en.arb');
const ARB_ZH = join(MOBILE, 'lib', 'l10n', 'app_zh.arb');
const GEN_ABSTRACT = join(MOBILE, 'lib', 'generated', 'l10n', 'app_localizations.dart');
const GEN_EN = join(MOBILE, 'lib', 'generated', 'l10n', 'app_localizations_en.dart');
const GEN_ZH = join(MOBILE, 'lib', 'generated', 'l10n', 'app_localizations_zh.dart');

export const RULE_COUNT = 5;

function readText(p) {
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

/** arb 的键集合（`@` 开头的是元数据，不算键）。 */
export function arbKeys(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return null;
  }
  return new Set(Object.keys(obj).filter((k) => !k.startsWith('@')));
}

/**
 * 抽象类里的取值器：`String get x;` 与 `String x(Object y);`
 *
 * ⚠️ 只认**声明行**（结尾是 `;`）⇒ ⇒ 实现文件里那种 `String get x => '…'`
 * 不算（那是实现，不是声明）⇒ ⇒ 两边不会互相污染。
 */
export function abstractGetters(text) {
  const out = new Set();
  const re = /^\s*String(?:\s+get)?\s+(\w+)\s*(?:\([^)]*\))?\s*;/gm;
  let m;
  while ((m = re.exec(text)) !== null) out.add(m[1]);
  return out;
}

/** 实现文件里的取值器：`String get x => '…'` 与 `String x(Object y) {`。 */
export function implGetters(text) {
  const out = new Set();
  let re = /^\s*String\s+get\s+(\w+)\s*=>/gm;
  let m;
  while ((m = re.exec(text)) !== null) out.add(m[1]);
  re = /^\s*String\s+(\w+)\s*\([^)]*\)\s*\{/gm;
  while ((m = re.exec(text)) !== null) out.add(m[1]);
  return out;
}

function diff(a, b) {
  return [...a].filter((x) => !b.has(x)).sort();
}

export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const en = sources.enKeys;
  const zh = sources.zhKeys;
  const abs = sources.abstract;
  const implEn = sources.implEn;
  const implZh = sources.implZh;

  if (!en || !zh || !abs || !implEn || !implZh) {
    add('R1', 'shadow-mobile/lib/l10n', '词表或生成物读不出来 ⇒ ⇒ 这一格判不了');
    return findings;
  }

  // ── R1 模板 arb 的每个键都要有声明 ────────────────────────────────
  {
    const missing = diff(en, abs);
    if (missing.length > 0) {
      add('R1', 'shadow-mobile/lib/generated/l10n/app_localizations.dart',
        `词表里有 ${missing.length} 个键而生成物里**没有**取值器 ⇒ ⇒ 那一格在 Dart 里根本不存在（多半是**忘了重生成**）：${missing.slice(0, 12).join(', ')}`);
    }
  }

  // ── R2 生成物里的每个取值器都要有键 ────────────────────────────────
  {
    const extra = diff(abs, en);
    if (extra.length > 0) {
      add('R2', 'shadow-mobile/lib/generated/l10n/app_localizations.dart',
        `生成物里有 ${extra.length} 个取值器而词表里**没有**对应的键 ⇒ ⇒ 那是**上一次的残留** ⇒ ⇒ 那一格永远不会被翻译：${extra.slice(0, 12).join(', ')}`);
    }
  }

  // ── R3 每个语种都要实现模板的每一个键 ────────────────────────────
  {
    for (const [name, set, file] of [['en', implEn, 'app_localizations_en.dart'], ['zh', implZh, 'app_localizations_zh.dart']]) {
      const missing = diff(en, set);
      if (missing.length > 0) {
        add('R3', `shadow-mobile/lib/generated/l10n/${file}`,
          `${name} 那一侧缺 ${missing.length} 个实现 ⇒ ⇒ 那个语种会显示**另一种语言**：${missing.slice(0, 12).join(', ')}`);
      }
    }
  }

  // ── R4 每个实现都要有键 ──────────────────────────────────────────
  {
    for (const [name, set, file] of [['en', implEn, 'app_localizations_en.dart'], ['zh', implZh, 'app_localizations_zh.dart']]) {
      const extra = diff(set, en);
      if (extra.length > 0) {
        add('R4', `shadow-mobile/lib/generated/l10n/${file}`,
          `${name} 那一侧有 ${extra.length} 个实现而词表里**没有**对应的键 ⇒ ⇒ **残留**：${extra.slice(0, 12).join(', ')}`);
      }
    }
  }

  // ── R5 两份词表要逐键对齐 ────────────────────────────────────────
  {
    const onlyEn = diff(en, zh);
    const onlyZh = diff(zh, en);
    if (onlyEn.length > 0) {
      add('R5', 'shadow-mobile/lib/l10n/app_zh.arb',
        `en 模板有 ${onlyEn.length} 个键而 zh 里没有 ⇒ ⇒ 中文界面会显示英文：${onlyEn.slice(0, 12).join(', ')}`);
    }
    if (onlyZh.length > 0) {
      add('R5', 'shadow-mobile/lib/l10n/app_zh.arb',
        `zh 有 ${onlyZh.length} 个键而 en 模板里没有 ⇒ ⇒ 英文界面会显示中文：${onlyZh.slice(0, 12).join(', ')}`);
    }
  }

  return findings;
}

function collect() {
  const enText = readText(ARB_EN);
  const zhText = readText(ARB_ZH);
  const absText = readText(GEN_ABSTRACT);
  const enGen = readText(GEN_EN);
  const zhGen = readText(GEN_ZH);
  return {
    enKeys: enText === null ? null : arbKeys(enText),
    zhKeys: zhText === null ? null : arbKeys(zhText),
    abstract: absText === null ? null : abstractGetters(absText),
    implEn: enGen === null ? null : implGetters(enGen),
    implZh: zhGen === null ? null : implGetters(zhGen),
  };
}

function judge() {
  const sources = collect();
  // ⚠️ 纪律 D5（no-cannot-judge-exit）：闸必须能用**退出码 2**表达「判不了」
  //   ⇒ ⇒ 「源没读全」与「真有问题」必须分得开（分不开就是一个假绿）。
  const missing = Object.keys(sources).filter((k) => sources[k] === null);
  if (missing.length > 0) {
    console.error(
      '⚠ **判不了**（退出码 2）：读不到 ' + missing.join(' / ') +
      ' ⇒ ⇒ 那几格从没被查过 ⇒ ⇒ 不许当成绿。',
    );
    process.exit(2);
  }
  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error(`✘ ${findings.length} 处违规：`);
    for (const f of findings) {
      console.error(`   [${f.rule}] ${f.file}：${f.detail}`);
    }
    return 1;
  }
  console.log(`✔ 移动端 l10n：词表 ⇄ 生成物 五条判据全绿`);
  return 0;
}

/** 自检：每条规则各造一处坏法 ⇒ ⇒ 恰好命中自己那条。 */
function selfTest() {
  const base = collect();
  if (!base.enKeys || !base.abstract) {
    console.error('self-test: 读不出词表或生成物 ⇒ 判不了');
    return false;
  }
  const clean = evaluate(base);
  if (clean.length !== 0) {
    console.error(`self-test: 基线就不干净（${clean.length} 处）⇒ 判据有问题`);
    for (const c of clean) console.error(`   [${c.rule}] ${c.detail}`);
    return false;
  }

  // ⚠️ **样本键从数据里取，不写死任何一个键名**（2026-12-07 记一笔）：
  // 原来这里写死 'modelBenchmark' ⇒ ⇒ 那个键一旦被删（它是宿主侧那屏
  // 的键，删掉是**正常的**），三条变异就变成「什么都没改」⇒ ⇒ 闸自己
  // 报「没被逮到」⇒ ⇒ ⇒ **闸红了，而红的原因是它自己写死了一个
  // 会被正常删掉的键** ⇒ ⇒ ⇒ 假红。
  // ⇒ ⇒ 治法＝**取一个五面都在的键**（en 词表／抽象类／en 实现／
  // zh 实现／zh 词表都有它）⇒ ⇒ 删掉哪一把键都不影响它。
  const common = [...base.enKeys]
    .filter((k) => base.abstract.has(k) && base.implEn.has(k) &&
      base.implZh.has(k) && base.zhKeys.has(k))
    .sort()[0];
  if (!common) {
    console.error('self-test: 找不到一个五面都在的样本键 ⇒ 判不了');
    return false;
  }

  const mutations = [
    // ⚠️ R1 的坏法选「抽象类少一个取值器」而不是「词表多一把键」——
    // 后者会**连带**触发 R3（那个语种也没实现）与 R5（另一份词表也没有）
    // ⇒ ⇒ 那不是判据不独立，是**那件事本来就坏三处** ⇒ ⇒ 判据是对的。
    ['R1', (s) => ({ ...s, abstract: new Set([...s.abstract].filter((k) => k !== common)) })],
    ['R2', (s) => ({ ...s, abstract: new Set([...s.abstract, 'ghostGetterInGenerated']) })],
    ['R3', (s) => ({ ...s, implEn: new Set([...s.implEn].filter((k) => k !== common)) })],
    ['R4', (s) => ({ ...s, implZh: new Set([...s.implZh, 'ghostImplInLocale']) })],
    ['R5', (s) => ({ ...s, zhKeys: new Set([...s.zhKeys].filter((k) => k !== common)) })],
  ];

  let pass = 0;
  for (const [rule, mutate] of mutations) {
    const findings = evaluate(mutate(base));
    const hit = findings.filter((f) => f.rule === rule);
    if (hit.length === 0) {
      console.error(`FAIL  变异 ${rule} 没被逮到`);
      continue;
    }
    const others = findings.filter((f) => f.rule !== rule);
    if (others.length > 0) {
      console.error(`FAIL  变异 ${rule} 连带命中了 ${others.map((o) => o.rule).join('/')}`);
      continue;
    }
    console.log(`PASS  变异 ${rule} 恰好命中自己那条`);
    pass++;
  }
  console.log(`\nself-test: ${pass}/${mutations.length} ${pass === mutations.length ? 'PASS' : 'FAIL'}`);
  return pass === mutations.length;
}

const arg = process.argv[2];
if (arg === '--self-test') {
  process.exit(selfTest() ? 0 : 1);
}
process.exit(judge());
