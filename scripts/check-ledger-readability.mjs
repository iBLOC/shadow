#!/usr/bin/env node
/**
 * 台账可读性闸 —— 「台账写得下去」不许长得像「台账写好了」
 * ============================================================================
 *
 * ## 它守什么
 *
 * 2026-12-01 三次实测事故（同一个族，三种形态）：
 *
 *   ① **整份压扁** —— 父仓 AGENTS.md 被并发会话的提交从 590 条压成 9 条
 *      （⇒ ⇒ 移动端台账里 28 处「父仓 → U+XXXX」枚举全部悬空）。
 *   ② **整条丢失** —— 父仓 U+3934 条查无此条（工作树与 HEAD 都没有）。
 *   ③ **整条压成一行** —— 桌面端 U+3906 条在盘上是一整行 8908 字符，
 *      **34 个段落换行被写成了 ASCII 逗号**。
 *
 * ## ⚠️ 为什么既有账本闸红不了形态 ③
 *
 * 形态 ③ 里**条目数不变、码位不变、圈码声明照旧在** ⇒ ⇒
 * check-ledger-codepoints.mjs 的「码位两两不同 ＋ 注解与真实码位一致」
 * **一条都红不了** ⇒ ⇒ 台账已经不能读，而闸报「零违规」⇒ ⇒ **假绿**。
 *
 * ⇒ ⇒ 既有闸查的是「**自洽**」，这一道查的是「**可读**」⇒ ⇒
 * 两者是不同性质 ⇒ ⇒ 不能用同一道闸冒充。
 *
 * ## 三条（判据在 scripts/lib/ledger-readability.mjs，纯函数、零 I/O）
 *
 *   R1 单行条目 —— 正文必须跨行
 *   R2 段落被连续 ASCII 逗号顶替
 *   R3 正文里至少要有一个独占行首的段落标记行
 *   R4 整本不许塌 —— 工作树面的条目数相对提交树面掉到 50% 以下
 *
 * ⚠️ **R4 为什么必须判「工作树面」**：实测（2026-12-01）把工作树面的父仓
 * 台账压成 1 条（**不进暂存区**）⇒ ⇒ 提交前闸 EXIT=0（「这一笔没动台账
 * ⇒ ⇒ 不判」）／暂存面回退闸看不见（同因）／提交面回退闸只扫历史
 * ⇒ ⇒ **工作树面那一格没有任何闸在看** ⇒ ⇒ 而那正是覆写发生的地方。
 * ⚠️ **R4 为什么用比例不用绝对数**：**条目退役是合法演进**（提交面回退闸
 * 明确把它划在射程之外）⇒ ⇒ 实测合法演进最多一次掉 5 条 ⇒ ⇒ 而事故是
 * 683 → 9 ⇒ ⇒ 50% 这一刀把两者分得很开 ⇒ ⇒ 闸不会恒红。

 * ## 三个面
 *
 * 工作树 ／ 索引 ／ 提交树 **各判一遍** ⇒ ⇒ 谁红就点名哪个面 ⇒ ⇒
 * 「你修好了但没提交」与「master 就是坏的」不再被混成一句话。
 *
 * ## 退出码
 *
 * · 0 —— 全绿；· 1 —— 有红；· 2 —— 判不了（账本不在／基线读不出来／指纹不符）。
 *
 * ## 用法
 *
 *   node scripts/check-ledger-readability.mjs                 # 判定（三个面）
 *   node scripts/check-ledger-readability.mjs --self-test     # 判据自检（N/N）
 *   node scripts/check-ledger-readability.mjs --face=worktree # 只判工作树面
 */
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  RULE_COUNT,
  BASELINE_COMMIT,
  BASELINE_EXEMPT_DIGEST,
  baselineExemptSet,
  entryBodies,
  evaluate,
  exemptDigest,
} from './lib/ledger-readability.mjs';

const REPO = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** 三本账本 —— 路径与账本闸同款（父仓／移动端／桌面端）。 */
const LEDGERS = [
  { name: '父仓', rel: 'AGENTS.md' },
  { name: '移动端', rel: 'shadow-mobile/AGENTS.md' },
  { name: '桌面端', rel: 'shadow-desktop/AGENTS.md' },
];

/** git show（失败 ⇒ null ⇒ ⇒ 那一面读不到 ⇒ ⇒ 判不了）。 */
function gitShow(spec) {
  try {
    return execFileSync('git', ['show', spec], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch (e) {
    return null;
  }
}

/** 读一个面的三本账本。 */
function readFace(kind) {
  const out = [];
  const missing = [];
  for (const l of LEDGERS) {
    let text = null;
    if (kind === 'worktree') {
      const p = join(REPO, l.rel);
      if (!existsSync(p)) { missing.push(l.rel); continue; }
      text = readFileSync(p, 'utf8');
    } else if (kind === 'index') {
      text = gitShow(':' + l.rel);
    } else {
      text = gitShow('HEAD:' + l.rel);
    }
    if (text == null) { missing.push(l.rel + '（' + kind + ' 面读不到）'); continue; }
    out.push({ name: l.name, text });
  }
  return { ledgers: out, missing };
}

/**
 * 基线豁免集 —— 现场从基线 commit 重算（事实本身）⇒ ⇒ 指纹必须对得上。
 * ⚠️ 对不上 ⇒ ⇒ **判不了**（退出码 2）⇒ ⇒ 不是「有问题」。
 */
function loadExempt() {
  const ledgers = [];
  for (const l of LEDGERS) {
    const text = gitShow(BASELINE_COMMIT + ':' + l.rel);
    if (text == null) return { error: '基线 commit（' + BASELINE_COMMIT.slice(0, 8) + '）读不出来' };
    ledgers.push({ name: l.name, text });
  }
  const set = baselineExemptSet(ledgers);
  const digest = exemptDigest(set);
  if (digest !== BASELINE_EXEMPT_DIGEST) {
    return {
      error:
        '基线豁免集指纹不符（实测 ' + digest + '，钉死的是 ' + BASELINE_EXEMPT_DIGEST + '）\n' +
        '⇒ ⇒ 要么基线变了，要么有人改过豁免集 ⇒ ⇒ **判不了**（不是「有问题」）',
    };
  }
  return { set, digest };
}

/** 判一个面。 */
function judgeFace(kind, exempt, counts) {
  const { ledgers, missing } = readFace(kind);
  if (missing.length > 0) return { kind, cannotJudge: missing };
  const findings = evaluate(ledgers, { exempt, counts });
  return { kind, findings };
}

/**
 * 各面的**条目数**（按台账库自己的切分 ⇒ ⇒ 两种锚形状都认）。
 * ⚠️ R4 要拿「工作树面 vs 提交树面」比 ⇒ ⇒ 两个面的计数必须**同一把尺子**。
 */
function faceCounts(kind) {
  const { ledgers, missing } = readFace(kind);
  if (missing.length > 0) return null;
  return ledgers.map((l) => ({
    name: l.name,
    count: entryBodies(l.text).length,
  }));
}

/**
 * 夹具 —— 与真账本**同形状**（两种锚形状都要有 ⇒ ⇒ 变异要打在夹具真正有的那几行上）。
 */
export function goodFixtures() {
  return [
    {
      name: '父仓',
      text: [
        '**Updated**: 2026-12-01 (㥊 **标题** —— 承 父仓 U+3948 条',
        '',
        '> 信封：epoch=2026-12-01 | authority=measured | scope=project | status=active | supersedes=none',
        '',
        '① **✅ 这一刀落了什么** —— ❶ 一句',
        '　❷ 一句',
        '',
        '② **⚠️ 真撞** —— ❶ 一句',
        '',
        '⑤ **⚠️ 圈码：本条占 U+394A（㥊）** —— 一句',
      ].join('\n'),
    },
    {
      name: '移动端',
      text: [
        '**Updated:** 2026-12-01 (㥆 **标题** —— 一句',
        '',
        '> 信封：epoch=2026-12-01 | authority=measured | scope=project | status=active | supersedes=none',
        '',
        '① **✅ 这一刀落了什么** —— ❶ 一句',
        '',
        '④ **⚠️ 仍然欠着的** —— ❶ 一句',
      ].join('\n'),
    },
  ];
}

/** 一条被压成一行（标题行独占，正文没了）的父仓夹具。 */
function collapsedParent() {
  return [
    '**Updated**: 2026-12-01 (㥊 **标题** —— 承 父仓 U+3948 条',
    '> 信封：epoch=2026-12-01 | authority=measured | scope=project | status=active | supersedes=none',
  ].join('\n');
}

/**
 * 正文跨行、但**一个段落标记行都没有**的父仓夹具。
 * ⚠️ 必须把 ① ② ⑤ 与缩进的 ❷ 全去掉 ⇒ ⇒ 否则 R3 会被它们喂饱（那正是
 * 「判据被无关文本喂饱」的老坑）⇒ ⇒ 变异要打在真正该红的那一格上。
 */
function noParaParent() {
  return [
    '**Updated**: 2026-12-01 (㥊 **标题** —— 承 父仓 U+3948 条',
    '',
    '> 信封：epoch=2026-12-01 | authority=measured | scope=project | status=active | supersedes=none',
    '',
    '正文一行',
    '正文另一行',
  ].join('\n');
}

/**
 * 自检：干净夹具 ＋ 每条判据一种坏法（各**恰好**命中自己那条）。
 * ⚠️ 自检**不依赖磁盘上的真账本** ⇒ ⇒ 夹具形状变了也红。
 */
function selfTest() {
  const good = goodFixtures();
  const cases = [];

  const goodFindings = evaluate(good, { exempt: [] });
  if (goodFindings.length > 0) {
    console.log('  ❌ 干净夹具不该红：');
    for (const f of goodFindings) console.log('     [' + f.rule + '] ' + f.detail);
    process.exit(1);
  }
  console.log('  ✅ 干净夹具全绿');

  // M-R1 —— 把一条压成一行（标题行独占，正文没了）
  cases.push({
    name: 'M-R1 一条被压成一行（正文没跨行）',
    rule: 'R1',
    ledgers: good.map((l) => (l.name === '父仓' ? { ...l, text: collapsedParent() } : l)),
  });

  // M-R2 —— 段落换行被写成连续 ASCII 逗号
  cases.push({
    name: 'M-R2 段落换行被写成连续逗号',
    rule: 'R2',
    ledgers: good.map((l) =>
      l.name === '移动端' ? { ...l, text: l.text.replace('\n\n', ',,') } : l,
    ),
  });

  // M-R3 —— 正文里没有任何独占行首的段落标记行
  cases.push({
    name: 'M-R3 正文里没有独占行首的段落标记行',
    rule: 'R3',
    ledgers: good.map((l) => (l.name === '父仓' ? { ...l, text: noParaParent() } : l)),
  });

  // M-R4 —— 整本塌陷（工作树面条目数掉到提交树面的 50% 以下）
  cases.push({
    name: 'M-R4 整本塌陷（工作树面只剩 1 条 / 提交树面 10 条）',
    rule: 'R4',
    ledgers: good,
    counts: {
      worktree: [{ name: '父仓', count: 1 }, { name: '移动端', count: 2 }],
      commit: [{ name: '父仓', count: 10 }, { name: '移动端', count: 2 }],
    },
  });

  let failed = 0;
  const total = cases.length;
  for (const c of cases) {
    const findings = evaluate(c.ledgers, { exempt: [], counts: c.counts });
    const rules = new Set(findings.map((f) => f.rule));
    const only = rules.size === 1 && rules.has(c.rule);
    if (!only) {
      failed++;
      console.log('  ❌ ' + c.name + '：期望恰好 ' + c.rule + ' 一条红，实得 [' + [...rules].join(', ') + ']');
      for (const f of findings) console.log('     [' + f.rule + '] ' + f.detail);
    } else {
      console.log('  ✅ ' + c.name + ' ⇒ 恰好 ' + c.rule + ' 一条红');
    }
  }

  // 豁免必须真的放行（否则豁免集就是一台洗白机）
  {
    const ledgers = good.map((l) => (l.name === '父仓' ? { ...l, text: collapsedParent() } : l));
    const findings = evaluate(ledgers, { exempt: ['父仓:394A'] });
    if (findings.length !== 0) {
      failed++;
      console.log('  ❌ 豁免没放行：期望零红，实得 ' + findings.length + ' 条');
    } else {
      console.log('  ✅ 豁免放行：基线里的身份键钉上 ⇒ ⇒ 那一条不再红');
    }
  }

  // 豁免必须**只**放行它自己（不能连坐）
  {
    const ledgers = good.map((l) => (l.name === '父仓' ? { ...l, text: collapsedParent() } : l));
    const findings = evaluate(ledgers, { exempt: ['父仓:394A'] });
    const other = evaluate(ledgers, { exempt: ['移动端:394A'] });
    if (findings.length !== 0 || other.length === 0) {
      failed++;
      console.log('  ❌ 豁免的边界不对：钉错账本的豁免不该放行');
    } else {
      console.log('  ✅ 豁免的边界：钉错账本的豁免放行不了（身份键含账本名）');
    }
  }

  // R4 的**边界**：合法退役（掉 5 条 / 676 条 ⇒ 掉幅 < 2%）**不许红**
  {
    const findings = evaluate(good, {
      exempt: [],
      counts: {
        worktree: [{ name: '父仓', count: 671 }, { name: '移动端', count: 152 }],
        commit: [{ name: '父仓', count: 676 }, { name: '移动端', count: 152 }],
      },
    });
    if (findings.length !== 0) {
      failed++;
      console.log('  ❌ R4 把「合法退役」判红了：期望零红，实得 ' + findings.length + ' 条');
    } else {
      console.log('  ✅ R4 的边界：合法退役（掉 5 条）不红 ⇒ ⇒ 闸不会恒红');
    }
  }

  // R4 的**另一半**：工作树面**比**提交树面多（正常演进）不许红
  {
    const findings = evaluate(good, {
      exempt: [],
      counts: {
        worktree: [{ name: '父仓', count: 690 }, { name: '移动端', count: 152 }],
        commit: [{ name: '父仓', count: 676 }, { name: '移动端', count: 152 }],
      },
    });
    if (findings.length !== 0) {
      failed++;
      console.log('  ❌ R4 把「正常演进」判红了：期望零红，实得 ' + findings.length + ' 条');
    } else {
      console.log('  ✅ R4 的另一半：工作树面比提交树面多（新增条目）不红');
    }
  }

  console.log('判据自检：' + (total + 4 - failed) + '/' + (total + 4));
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) { selfTest(); return 0; }

  const faceArg = args.find((a) => a.startsWith('--face='));
  const only = faceArg ? faceArg.slice('--face='.length) : null;
  const faces = only ? [only] : ['worktree', 'index', 'commit'];

  const ex = loadExempt();
  if (ex.error) {
    console.error('❌ 判不了：' + ex.error);
    process.exit(2);
  }

  let red = 0;
  // ⚠️ R4 的两个计数：**工作树面**与**提交树面**（同一把尺子 ⇒ ⇒ 同一把尺子切）
  const wtCounts = faceCounts('worktree');
  const cmCounts = faceCounts('commit');
  const counts = wtCounts && cmCounts ? { worktree: wtCounts, commit: cmCounts } : null;

  // ⚠️ R4 是**跨面**判据（工作树面 vs 提交树面）⇒ ⇒ 它不属于某一个面
  // ⇒ ⇒ 只判一次、单独报（否则三个面各报一遍 ⇒ ⇒ 同一个事实喊三声）。
  let r4Findings = [];
  if (counts) {
    r4Findings = evaluate([], { exempt: ex.set, counts }).filter((f) => f.rule === 'R4');
  }

  for (const face of faces) {
    const res = judgeFace(face, ex.set, null);
    if (res.cannotJudge) {
      console.error('❌ 判不了：' + face + ' 面读不到 ⇒ ⇒ ' + res.cannotJudge.join('、'));
      process.exit(2);
    }
    if (res.findings.length === 0) {
      console.log('✅ ' + face + ' 面：零违规（可读性 ' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据）');
      continue;
    }
    red++;
    console.error('❌ ' + face + ' 面：' + res.findings.length + ' 条红');
    for (const f of res.findings) {
      console.error('  [' + f.rule + '] ' + f.ledger + '（' + (f.cp ? 'U+' + f.cp : '—') + '）');
      console.error('      ' + f.detail);
    }
  }

  if (r4Findings.length > 0) {
    red++;
    console.error('❌ 跨面：' + r4Findings.length + ' 条红（**这一格没有任何别的闸在看**）');
    for (const f of r4Findings) {
      console.error('  [' + f.rule + '] ' + f.ledger);
      console.error('      ' + f.detail);
    }
  }

  if (red > 0) {
    console.error('⇒ ⇒ 台账**读不下去了**（不是「码位不自洽」）⇒ ⇒ 并发会话整份覆写了共享台账？');
    process.exit(1);
  }
  return 0;
}

process.exit(main());
