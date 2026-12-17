#!/usr/bin/env node
/**
 * **OpenUI 模型可见面·追加规则** —— 跨端一份 ＋ 必须含语言规则。
 *
 * ## 这道闸钉的是什么
 *
 * 2026-12-17 事故（用户原话：「怎么用 open ui 就变成英文了」）：
 * OpenUI 那一轮，客户端把**一整段全英文**的官方规格拼在用户那一轮**前面**
 * （openUiTurnInstruction）⇒ ⇒ 模型最后读到的是那段规格
 * ⇒ ⇒ **没有任何一条规则**要求它用用户的语言作答
 * ⇒ ⇒ 卡片文案（标题／描述）回落成英文。
 *
 * ⇒ ⇒ 修法落在**追加规则层**（additionalRules —— 官方生成器把它排在提示词
 * **最后**，那正是模型最后读到的那一段）⇒ ⇒ 加一条**语言规则**：
 *   可见文案随用户的语言走；协议值（status／priority）照词表原样、绝不翻译。
 *
 * ## 为什么这道闸不是「多此一举」
 *
 * ⚠️ **三道闸各钉一格，缺一格就漏**：
 *   · check-openui-prompt-parity.mjs —— 比的是「官方 TS 生成器 vs 移动端
 *     Dart 生成器」⇒ ⇒ 钉的是**生成器**；而那两条追加规则是**本仓自己**
 *     加的（官方包里没有对应物）⇒ ⇒ 官方那一侧是**拿同样的规则**去生成的
 *     ⇒ ⇒ 规则改了**两侧一起**变 ⇒ ⇒ **它不会红**。
 *   · **本闸** —— 钉的是**规则本身**：跨端逐字同款 ＋ 必须含语言规则
 *     ＋ 真接到提示词生成器上。
 *   · check-openui-catalog.mjs —— 钉的是**组件目录**（组件描述也是模型
 *     可见面 ⇒ ⇒ 描述漂了，模型看到的就是另一个组件）。
 *
 * ## 判据
 *
 *   L1 跨端逐字同款   —— 移动端 Dart 的规则数组 ≡ 桌面端 TS 的规则数组
 *   L2 两端 ≡ 登记    —— 两端 ≡ 本闸的 REQUIRED_RULES（登记，不是豁免）
 *   L3 语言规则不许消失 —— 登记里必须**逐字**含 LANGUAGE_RULE（恰好一次）
 *   L4 语言规则不许改弱 —— 登记里必须有一条规则**同时**含两段锚点
 *   L5 真接到提示词上 —— 两端的 additionalRules 都引用那个规则数组
 *
 * ## 退出码
 *
 * **0 绿 / 1 红 / 2 判不了**（源码读不到 ⇒ ≠ 没问题）。
 *
 * ## 用法
 *
 *   node scripts/check-openui-lang-rules.mjs              # 判
 *   node scripts/check-openui-lang-rules.mjs --self-test  # 判据自检
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  codeSnippetAfter,
  findCodeChar,
  findCodeMatch,
  literalsIn,
  matchBracket,
  materialize,
  scanSource,
  splitTopLevel,
} from './lib/source-literals.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DART_PROGRAM = join(
  REPO_ROOT,
  'shadow-mobile',
  'lib',
  'services',
  'openui',
  'openui_program.dart'
);
const TS_PROGRAM = join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'openui', 'program.ts');

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 5;

/**
 * **登记**：追加规则**必须**长这样（两端 ≡ 这份）。
 *
 * ⚠️ **登记不是豁免** —— 它是「**这一段给模型看的话，就这么定**」⇒ ⇒
 * 改了它，两端**一起**改，而且**要在这里一起改**（改动在 diff 里看得见）
 * ⇒ ⇒ 规则被人改弱 ⇒ ⇒ 这道闸立刻红。
 */
export const ROOT_RULE =
  'Root component: the root statement must be exactly one of `root = TaskCard(...)` or `root = AgentStatusIndicator(...)`. Use AgentStatusIndicator when the reply reports the live status of an agent or a brain lobe; use TaskCard for a task, a to-do item or any other concrete work item. Never write `Root(...)` — there is no component named Root in this library.';

export const POSITIONAL_RULE =
  'Optional arguments are positional. To leave an optional argument in the middle empty, pass null for it — e.g. `root = TaskCard("Ship the release", null, "in_progress", "high")`. Never use `name: value` syntax.';

/**
 * **语言规则** —— 本闸存在的**唯一理由**。
 *
 * ⚠️ 它管**可见文案**（title／description／message）
 * ⚠️ 它**不许**碰**协议值**（status／priority）—— 那两个是词表里的值
 *   ⇒ ⇒ 翻译了就过不了词表校验 ⇒ ⇒ 明文规定「照词表原样、绝不翻译」。
 */
export const LANGUAGE_RULE =
  'Language: write every user-visible string (title, description, message) in the language the user is writing in. Keep the enumerated values (status, priority) exactly as the vocabulary lists them — those are protocol values, never translated.';

/** 语言规则里**必须**在的两段锚点（少一段 ⇒ ⇒ 这条规则被改弱了 ⇒ ⇒ 红）。 */
export const LANGUAGE_ANCHORS = [
  'in the language the user is writing in',
  'never translated',
];

/** 登记：追加规则的**全集**（顺序即提示词里的顺序）。 */
export const REQUIRED_RULES = [ROOT_RULE, POSITIONAL_RULE, LANGUAGE_RULE];

/**
 * 从**移动端 Dart** 源码里取出追加规则数组 ＋ 「有没有真接到提示词上」。
 * ⚠️ 零 I/O（吃源码字符串）⇒ ⇒ 自检能喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function extractDartRules(src) {
  const { strings, mask } = scanSource(src);
  const decl = findCodeMatch(src, mask, /const\s+List<String>\s+openUiRootRules\s*=\s*<String>/);
  if (!decl) return { rules: null, wired: false };
  const open = findCodeChar(src, mask, decl.index + decl[0].length, '[');
  if (open < 0) return { rules: null, wired: false };
  const close = matchBracket(src, mask, open);
  if (close < 0) return { rules: null, wired: false };
  const parts = splitTopLevel(src, mask, open + 1, close, ',');
  const rules = parts
    .map(([s, e]) => materialize(literalsIn(strings, s, e)))
    .filter((x) => x.trim() !== '');
  const wired = wiringSnippet(src, mask).includes('openUiRootRules');
  return { rules, wired };
}

/** 从**桌面端 TS** 源码里取出追加规则数组 ＋ 「有没有真接到提示词上」。 */
export function extractTsRules(src) {
  const { strings, mask } = scanSource(src);
  const decl = findCodeMatch(src, mask, /export\s+const\s+OPENUI_ROOT_RULES\b[^=]*=/);
  if (!decl) return { rules: null, wired: false };
  const open = findCodeChar(src, mask, decl.index + decl[0].length, '[');
  if (open < 0) return { rules: null, wired: false };
  const close = matchBracket(src, mask, open);
  if (close < 0) return { rules: null, wired: false };
  const parts = splitTopLevel(src, mask, open + 1, close, ',');
  const rules = parts
    .map(([s, e]) => materialize(literalsIn(strings, s, e)))
    .filter((x) => x.trim() !== '');
  const wired = wiringSnippet(src, mask).includes('OPENUI_ROOT_RULES');
  return { rules, wired };
}

/** 提示词生成器那里 additionalRules 后面那一段代码。 */
function wiringSnippet(src, mask) {
  const m = findCodeMatch(src, mask, /additionalRules\s*:/);
  if (!m) return '';
  return codeSnippetAfter(src, mask, m.index + m[0].length);
}

/**
 * 纯函数：两端的源码 ＋ 登记 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources, registry = REQUIRED_RULES) {
  const findings = [];
  const add = (rule, detail) => findings.push({ rule, detail });
  const dartSrc = sources?.dart;
  const tsSrc = sources?.ts;
  if (typeof dartSrc !== 'string' || typeof tsSrc !== 'string') {
    add('L0', '两端的源码没读全 ⇒ ⇒ 判不了');
    return findings;
  }
  const d = extractDartRules(dartSrc);
  const t = extractTsRules(tsSrc);
  if (!d.rules) {
    add('L1', '移动端那侧没找到追加规则数组（openUiRootRules）⇒ ⇒ 判不了');
    return findings;
  }
  if (!t.rules) {
    add('L1', '桌面端那侧没找到追加规则数组（OPENUI_ROOT_RULES）⇒ ⇒ 判不了');
    return findings;
  }

  // L1 —— 跨端逐字同款
  if (d.rules.length !== t.rules.length) {
    add(
      'L1',
      '两条追加规则的**条数**不一样（移动端 ' +
        d.rules.length +
        ' ／ 桌端 ' +
        t.rules.length +
        '）⇒ ⇒ 两端模型看到的不是同一段规则'
    );
  } else {
    for (let i = 0; i < d.rules.length; i++) {
      if (d.rules[i] !== t.rules[i]) {
        add(
          'L1',
          '第 ' +
            (i + 1) +
            ' 条两端**不同款**：移动端「' +
            d.rules[i] +
            '」 ≠ 桌端「' +
            t.rules[i] +
            '」'
        );
      }
    }
  }

  // L2 —— 两端 ≡ 登记
  for (const side of [
    ['移动端', d.rules],
    ['桌面端', t.rules],
  ]) {
    const name = side[0];
    const rules = side[1];
    if (rules.length !== registry.length) {
      add(
        'L2',
        name +
          '那侧的规则**条数**与登记不一致（' +
          rules.length +
          ' ／ 登记 ' +
          registry.length +
          '）⇒ ⇒ 要么两端一起改并同步闸里的登记，要么是漂移'
      );
    } else {
      for (let i = 0; i < rules.length; i++) {
        if (rules[i] !== registry[i]) {
          add(
            'L2',
            name +
              '那侧第 ' +
              (i + 1) +
              ' 条与登记不一致 ⇒ ⇒ 登记在 scripts/check-openui-lang-rules.mjs 的 REQUIRED_RULES（要么两端一起改并同步登记，要么是漂移）'
          );
        }
      }
    }
  }

  // L3 —— 登记里必须逐字含语言规则（恰好一次）
  const langHits = registry.filter((r) => r === LANGUAGE_RULE).length;
  if (langHits !== 1) {
    add(
      'L3',
      '登记里的语言规则出现 ' +
        langHits +
        ' 次（期望 1 次）⇒ ⇒ 语言规则被删了或被改了 ⇒ ⇒ 「OpenUI 回英文」那道防线就空了'
    );
  }

  // L4 —— 登记里必须有一条规则**同时**含两段锚点（防「规则被改弱」）
  const strong = registry.filter(
    (r) => LANGUAGE_ANCHORS.every((a) => r.includes(a))
  );
  if (strong.length !== 1) {
    add(
      'L4',
      '登记里**同时**含两段锚点（' +
        LANGUAGE_ANCHORS.join(' ／ ') +
        '）的规则有 ' +
        strong.length +
        ' 条（期望 1 条）⇒ ⇒ 语言规则被改弱了（可见文案要随用户语言 ＋ 协议值绝不翻译，两段都要在）'
    );
  }

  // L5 —— 规则数组真的接到提示词生成器上
  if (!d.wired) {
    add('L5', '移动端那侧没把 openUiRootRules 接到 additionalRules 上 ⇒ ⇒ 规则写了但模型看不到');
  }
  if (!t.wired) {
    add('L5', '桌面端那侧没把 OPENUI_ROOT_RULES 接到 additionalRules 上 ⇒ ⇒ 规则写了但模型看不到');
  }

  return findings;
}

/** 自检：喂**故意不一致**的夹具 ⇒ ⇒ 尺子必须会红。 */
export function selfTest() {
  const WEAK_LANG =
    'Language: write every user-visible string (title, description, message) in the language the user is writing in.';
  const dartSource = (rules) =>
    [
      'const List<String> openUiRootRules = <String>[',
      ...rules.map((r) => "  '" + r + "',"),
      '];',
      'String openUiSystemPrompt({String? preamble}) {',
      '  return library.systemPrompt(',
      '    PromptOptions(preamble: preamble, additionalRules: openUiRootRules),',
      '  );',
      '}',
    ].join('\n');
  const tsSource = (rules, wired = true) =>
    [
      'export const OPENUI_ROOT_RULES: readonly string[] = [',
      ...rules.map((r) => "  '" + r + "',"),
      '];',
      'export function openUiSystemPrompt(preamble?: string): string {',
      '  return openUiLibrary.prompt({',
      '    ...(preamble ? { preamble } : {}),',
      '    additionalRules: ' + (wired ? '[...OPENUI_ROOT_RULES]' : '[]') + ',',
      '  });',
      '}',
    ].join('\n');
  const both = (rules) => ({
    dart: dartSource(rules),
    ts: tsSource(rules),
  });
  const twoRules = [ROOT_RULE, POSITIONAL_RULE];
  const cases = [
    {
      name: '两端一致且 ≡ 登记 ⇒ 不该红',
      sources: both(REQUIRED_RULES),
      registry: REQUIRED_RULES,
      expect: 0,
    },
    {
      name: '⚠️ 移动端少一条语言规则 ⇒ 该红（跨端条数 ＋ 与登记不一致）',
      sources: { dart: dartSource(twoRules), ts: tsSource(REQUIRED_RULES) },
      registry: REQUIRED_RULES,
      expect: 2,
    },
    {
      name: '⚠️ 桌端那条措辞差一个字 ⇒ 该红（跨端不同款 ＋ 与登记不一致）',
      sources: {
        dart: dartSource(REQUIRED_RULES),
        ts: tsSource([ROOT_RULE, POSITIONAL_RULE + ' ', LANGUAGE_RULE]),
      },
      registry: REQUIRED_RULES,
      expect: 2,
    },
    {
      name: '⚠️ 登记里把语言规则删了 ⇒ 该红（L3 ＋ L4）',
      sources: both(twoRules),
      registry: twoRules,
      expect: 2,
    },
    {
      name: '⚠️ 语言规则被改弱（去掉「协议值绝不翻译」那半句）⇒ 该红（L3 ＋ L4）',
      sources: both([ROOT_RULE, POSITIONAL_RULE, WEAK_LANG]),
      registry: [ROOT_RULE, POSITIONAL_RULE, WEAK_LANG],
      expect: 2,
    },
    {
      name: '⚠️ 规则数组没接到提示词生成器上 ⇒ 该红',
      sources: { dart: dartSource(REQUIRED_RULES), ts: tsSource(REQUIRED_RULES, false) },
      registry: REQUIRED_RULES,
      expect: 1,
    },
    {
      name: '⚠️ 源码没读全 ⇒ 该红（判不了）',
      sources: { dart: null, ts: tsSource(REQUIRED_RULES) },
      registry: REQUIRED_RULES,
      expect: 1,
    },
  ];
  let failed = 0;
  let passed = 0;
  for (const c of cases) {
    const findings = evaluate(c.sources, c.registry);
    if (findings.length !== c.expect) {
      failed++;
      console.error(
        '✗ 自检失败：' +
          c.name +
          '（期望 ' +
          c.expect +
          ' 条，实际 ' +
          findings.length +
          ' 条：' +
          JSON.stringify(findings) +
          '）'
      );
    } else {
      passed++;
      console.log('✓ 自检：' + c.name);
    }
  }
  // ⚠️ **末尾印可数读数（N/N）** —— 纪律 D3：接进 CI 的闸，它的自检必须
  // 印出「跑了多少条、过了多少条」⇒ ⇒ 否则「读数不可比」。
  console.log('自检：' + passed + '/' + cases.length + ' 条全绿');
  return failed === 0;
}

function main() {
  if (process.argv.includes('--self-test')) {
    process.exit(selfTest() ? 0 : 1);
  }
  for (const p of [DART_PROGRAM, TS_PROGRAM]) {
    if (!existsSync(p)) {
      console.error('判不了：源码读不到（' + p + '）');
      process.exit(2);
    }
  }
  let dartSrc;
  let tsSrc;
  try {
    dartSrc = readFileSync(DART_PROGRAM, 'utf8');
    tsSrc = readFileSync(TS_PROGRAM, 'utf8');
  } catch (e) {
    console.error('判不了：源码读坏了 ⇒ ' + e.message);
    process.exit(2);
  }
  const findings = evaluate({ dart: dartSrc, ts: tsSrc });
  if (findings.length > 0) {
    console.error('✗ OpenUI 追加规则有问题（' + findings.length + ' 处）：');
    for (const f of findings) console.error('  [' + f.rule + '] ' + f.detail);
    process.exit(1);
  }
  const d = extractDartRules(dartSrc);
  console.log(
    '✓ OpenUI 追加规则：跨端逐字同款 ＋ 含语言规则 ＋ 真接到提示词上（' +
      RULE_COUNT +
      ' 条判据 ／ 规则 ' +
      d.rules.length +
      ' 条）'
  );
  console.log('  ℹ 模型最后读到的那一段（追加规则，按提示词里的顺序）：');
  for (let i = 0; i < d.rules.length; i++) {
    console.log('    ' + (i + 1) + ') ' + d.rules[i]);
  }
  process.exit(0);
}

// ⚠️ **只有被直接执行时才跑** —— 这个文件同时被别处 import（取证／自检脚本）
//    ⇒ ⇒ import 时**不许**跑 main（否则 import 的一方会被直接 process.exit 掉）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
