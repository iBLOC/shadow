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
 *   R5 被删的那条 —— 参照系（提交树面）占着、这个面不占 ⇒ ⇒ 逐条点名
 *   R6 提交面已经删掉的那一条 —— **回放历史** ⇒ ⇒ 占位归零的那一次
 *      ⇒ ⇒ 「删除台账条目 <符号>」声明过 ⇒ ⇒ 合法退役 ⇒ ⇒ 放行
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
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// ⚠️ **声明的解析必须与提交前那把尺子共用一份**（暂存面那把）⇒ ⇒ 两把尺子说同一种话。
import { declaresDeletion } from './lib/ledger-declaration.mjs';

import {
  RULE_COUNT,
  BASELINE_COMMIT,
  BASELINE_EXEMPT_DIGEST,
  baselineExemptSet,
  entryBodies,
  evaluate,
  exemptDigest,
  HEADER_LINE_RE,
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

/**
 * 判一个面。
 * @param {string} kind 面名
 * @param {string[]} exempt 豁免集（R1/R2/R3 用）
 * @param {object|null} counts 各面条目数（R4 用）
 * @param {object|null} extra R5 的数据（基线占位集等）
 */
function judgeFace(kind, exempt, counts, extra) {
  const { ledgers, missing } = readFace(kind);
  if (missing.length > 0) return { kind, cannotJudge: missing };
  const opts = { exempt, counts };
  if (extra) {
    opts.referenceOccupied = extra.referenceOccupied;
    opts.faceName = extra.faceName;
    // ⚠️ **承接集要跨三个面一起算** ⇒ ⇒ 否则「工作树面少的那条」
    //   若恰好被**同一面里**的另一条承接 ⇒ ⇒ 判据会自己放行自己
    //   ⇒ ⇒ 用**三面合计**的正文来算承接（更严 ⇒ ⇒ 不漏）。
    opts.occupied = occupiedOf(ledgers);
    opts.inherited = inheritedCodepoints([
      ...ledgers,
      ...readFace('index').ledgers,
      ...readFace('commit').ledgers,
    ]);
  }
  const findings = evaluate(ledgers, opts);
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

/** 一份账本正文里**所有条目占着的码位**（升序去重）。 */
function occupiedOf(ledgers) {
  const out = new Set();
  for (const l of ledgers) {
    for (const b of entryBodies(l.text || '')) {
      if (b.cp) out.add(String(b.cp).toUpperCase());
    }
  }
  return [...out].sort();
}

/**
 * **参照占位集** —— **提交树面（HEAD）此刻**哪些码位占着条目。
 *
 * ⚠️⚠️ **为什么参照系是「提交树面」而不是「固定基线」**（这一刀自己
 *   踩出来的）：第一版拿基线 commit（b26af295）当参照系 ⇒ ⇒ 真文件反向
 *   验证时删掉真台账里**最新那一条**（U+394A）⇒ ⇒ 闸报**零违规**
 *   ⇒ ⇒ 尺子失灵 ⇒ ⇒ 查出来：那条是**基线之后**才有的 ⇒ ⇒ **基线
 *   看不见它** ⇒ ⇒ 拿静止的历史切片当参照系 ⇒ ⇒ 新长出来的那一片
 *   **天然盲** ⇒ ⇒ 参照系必须是**此刻**的那一份。
 * ⚠️ 它同时天然覆盖「**提交树面已经丢了**」那一格：提交树面里没有的
 *   条目，参照系里也没有 ⇒ ⇒ 那一格归**提交面回退闸／R4**管 ⇒ ⇒
 *   两道闸**分工不重叠**。
 */
function referenceOccupied() {
  const out = new Set();
  for (const l of LEDGERS) {
    const text = gitShow('HEAD:' + l.rel);
    if (text == null) return null;
    for (const b of entryBodies(text)) {
      if (b.cp) out.add(String(b.cp).toUpperCase());
    }
  }
  return [...out].sort();
}

/**
 * **删除事件扫描** —— 找出「某条被整条删掉（占位 ≥1 → 0）」的那些提交。
 *
 * ⚠️⚠️ **为什么 R6 必须扫历史**（而不是像 R5 那样只看三个面）：R6 管的
 *   是「**已经进了历史**」的那一格 ⇒ ⇒ 它在 HEAD 面上**查无此条**
 *   ⇒ ⇒ 参照系里也没有 ⇒ ⇒ 只能靠**回放历史**才看得见。
 *
 * ⚠️ **怎么算「整条删除」**：按**占位计数**重放历史（不是集合！）⇒ ⇒
 *   某码位的占位数从 ≥1 掉到 **0** ⇒ ⇒ 那一条被整条删了。
 *   ⚠️ **为什么必须用计数而不是集合**：删**重复副本**是 N → N-1（N-1 ≥ 1）
 *   ⇒ ⇒ 集合看不见它（那个码位还在）⇒ ⇒ 用集合会把「去重」误判成
 *   「整条删除」⇒ ⇒ 实测 ⟪243060ee⟫ 那笔掉 3 条，全是 2 → 1（去重）。
 *
 * ⚠️ **「合法退役」的凭据**：那一笔的**提交信息**里点名了那个码位 ⇒ ⇒
 *   说明作者知道自己在删哪一条 ⇒ ⇒ 放行。
 *   ⚠️ **豁免集＝基线 commit 的历史事实 ＋ 钉指纹**（与另两道闸同款家法）
 *   ⇒ ⇒ 改豁免集＝改代码＝review 看得见。
 *
 * @returns {{events: object[], exempt: string[], digest: string}|null}
 */
function scanDeletionEvents() {
  const out = execFileSync('git', [
    'log', '--reverse', '-p', '--unified=0', '--format=@@@%H',
    '--', ...LEDGERS.map((l) => l.rel),
  ], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });

  const count = new Map();      // 码位 → 当前占位数
  const ledgerOf = new Map();   // 码位 → 它住在哪本账本
  const zeroAt = new Map();     // 码位 → 归零那笔（后来又出现 ⇒ ⇒ 划掉）
  let sha = null;
  let file = null;
  for (const ln of out.split('\n')) {
    if (ln.startsWith('@@@')) { sha = ln.slice(3).slice(0, 8); file = null; continue; }
    if (ln.startsWith('diff --git ')) {
      const m = ln.match(/ b\/(.+)$/);
      file = m ? m[1] : null;
      continue;
    }
    if (ln.startsWith('+++ ')) {
      const m = ln.match(/\+\+\+ b\/(.+)$/);
      file = m ? m[1] : file;
      continue;
    }
    if (!file || !LEDGERS.some((l) => l.rel === file)) continue;
    if (ln.startsWith('---') || ln.startsWith('+++') || ln.startsWith('@@')) continue;
    const sign = ln[0];
    if (sign !== '+' && sign !== '-') continue;
    // ⚠️⚠️ **必须直接匹配标题行**（不能拿 entryBodies 切）—— entryBodies
    //   是按「**整份台账**的结构」切条目的 ⇒ ⇒ 喂它**一行** diff 片段 ⇒ ⇒
    //   它切不出条目 ⇒ ⇒ cp 为 null ⇒ ⇒ 整趟扫描**一条都扫不到**
    //   ⇒ ⇒ 闸报「零违规」⇒ ⇒ **尺子失灵**（这一刀自己踩到）。
    const m = ln.slice(1).match(HEADER_LINE_RE);
    if (!m) continue;
    const cp = m[1].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
    const cur = count.get(cp) || 0;
    if (sign === '+') {
      count.set(cp, cur + 1);
      // ⚠️⚠️ **又出现了 ⇒ ⇒ 不是「永久丢失」** ⇒ ⇒ 从候选里划掉。
      //   ⚠️ **为什么必须这么判**：真历史里有一大批「删了又以**另一个码位**
      //   回来」的**换号重写**（实测 353 次归零事件里绝大多数是这一族）
      //   ⇒ ⇒ 若只看「归零」就判红 ⇒ ⇒ 闸会红 353 次 ⇒ ⇒ 恒红。
      zeroAt.delete(cp);
      if (!ledgerOf.has(cp)) ledgerOf.set(cp, file);
    } else if (cur >= 1) {
      count.set(cp, cur - 1);
      // ⚠️ 归零 ⇒ ⇒ 那一条被**整条删掉**了（不是去重：去重是 N → N-1 且 N-1 ≥ 1）
      if (cur - 1 === 0) {
        zeroAt.set(cp, { cp, sha, ledger: file, from: cur });
      }
    }
  }
  // ⚠️ 只有「归零之后**再也没有出现过**」的那些 ⇒ ⇒ 才是「永久丢失」
  const lost = [...zeroAt.values()];
  // ⚠️ **「合法退役」的凭据＝那一笔的提交信息里点名了那个码位**
  //   ⇒ ⇒ 形状必须与提交前闸**建议的文案**同款（「删除台账条目 <符号>」）
  //   ⇒ ⇒ 否则两把尺子各说各话 ⇒ ⇒ 一把放行、另一把判红 ⇒ ⇒ 用户懵。
  for (const ev of lost) {
    ev.declared = commitDeclares(ev.sha, ev.cp);
  }
  return lost;
}

/**
 * 那一笔提交的信息里**点名了**被删的那条吗？
 *
 * ⚠️⚠️ **解析必须与提交前那把尺子共用一份**（scripts/lib/ledger-declaration.mjs）
 *   ⇒ ⇒ 否则「一把放行、另一把判红」⇒ ⇒ 用户懵。
 *
 * ⚠️⚠️ **口径也一起收紧了**（2026-12-02 这一刀量出来的）：声明必须**贴脸**
 *   ——「删除台账条目」**后面紧跟着**那个符号才算数
 *   ⇒ ⇒ 「删除台账条目 <符号>」这种**占位写法不算**
 *   ⇒ ⇒ 短语与符号**隔得老远**也不算（那是散文，不是声明）。
 *   ⇒ ⇒ **为什么必须收**：本仓的**提交信息带着整份台账条目的信封正文**
 *   ⇒ ⇒ 一条讲「删除声明机制」的条目正文里**同时**含「删除台账条目」与那个码位
 *   ⇒ ⇒ 宽松口径下那笔提交**顺带**「声明」了它根本没删的那些码位
 *   ⇒ ⇒ **事故长得像声明** ⇒ ⇒ 闸漏放行。
 */
function commitDeclares(sha, cp) {
  let msg = '';
  try {
    msg = execFileSync('git', ['log', '-1', '--format=%B', sha], { encoding: 'utf8', maxBuffer: 1e8 });
  } catch (e) {
    return false;
  }
  return declaresDeletion(msg, cp);
}

/**
 * **R6 的豁免集** —— 「R6 落地之前就已经永久丢失」的那些（存量债）。
 *
 * ⚠️⚠️ **参照点为什么不是那三道闸共用的基线 commit（b26af295）** ——
 *   这一刀自己量出来的：基线是 **2026-11-08**，而那两次「整条删除」发生在
 *   **11-09**（U+3422 于 ⟪e96b5650⟫）与 **11-18**（U+37B1 于
 *   ⟪4d7398e7⟫）⇒ ⇒ **两次都在基线之后** ⇒ ⇒ 基线**抓不到**它们
 *   （实测：基线父链上「归零且不回来」＝ **0 枚**）⇒ ⇒ 若用基线当参照点
 *   ⇒ ⇒ 这两枚会被误判成「事故」⇒ ⇒ **误指控**。
 *   ⇒ ⇒ 参照点必须是「**R6 落地前**的那一版」⇒ ⇒ 此刻它们已经永久
 *   消失 ⇒ ⇒ 属**存量债** ⇒ ⇒ 豁免 ⇒ ⇒ 而**此后**的任何一次「整条
 *   删除」一律判红。
 *
 * ⚠️ **豁免集钉指纹** ⇒ ⇒ 想给它加一条 ⇒ ⇒ 必须改这个文件 ⇒ ⇒
 *   **代码改动** ⇒ ⇒ review 看得见 ⇒ ⇒ 「悄悄洗白」被堵死。
 */
const R6_EXEMPT_DIGEST =
  'a0289cb295740b191b5050f9e407313c7daaf798f83ad9190e65d98b1d996c94';

/**
 * **R6 豁免集的参照 commit** —— R6 落地前的那一版（存量债的边界）。
 * ⚠️ 改它＝改豁免集＝**代码改动** ⇒ ⇒ review 看得见。
 */
const R6_EXEMPT_REF = '0524404d';

/** R6 豁免集的规范串（身份键排序后逗号连接）⇒ ⇒ 指纹的输入。 */
export function r6ExemptDigest(list) {
  const canon = [...new Set((list || []).map((x) => String(x)))].sort().join(',');
  return createHash('sha256').update(canon).digest('hex');
}

/** 基线时刻「已经被整条删掉」的码位（现场从基线**之前**的历史重放算出来）。 */
function baselineDeletedCodepoints() {
  // ⚠️ 存量债＝「**基线之前**就消失、且此后没回来」的码位 ⇒ ⇒ 扫基线的父链
  //   ⇒ ⇒ 基线时刻它们**已经**不在了 ⇒ ⇒ 属存量 ⇒ ⇒ 豁免。
  const before = execFileSync('git', [
    'log', '--reverse', '-p', '--unified=0', '--format=@@@%H',
    R6_EXEMPT_REF + '^',
    '--', ...LEDGERS.map((l) => l.rel),
  ], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  const count = new Map();
  const zeroAt = new Map();
  let file = null;
  for (const ln of before.split('\n')) {
    if (ln.startsWith('@@@')) { file = null; continue; }
    if (ln.startsWith('diff --git ')) { const m = ln.match(/ b\/(.+)$/); file = m ? m[1] : null; continue; }
    if (ln.startsWith('+++ ')) { const m = ln.match(/\+\+\+ b\/(.+)$/); file = m ? m[1] : file; continue; }
    if (!file || !LEDGERS.some((l) => l.rel === file)) continue;
    if (ln.startsWith('---') || ln.startsWith('+++') || ln.startsWith('@@')) continue;
    const sign = ln[0];
    if (sign !== '+' && sign !== '-') continue;
    const m = ln.slice(1).match(HEADER_LINE_RE);
    if (!m) continue;
    // ⚠️⚠️ **形状必须带 U+ 前缀**（这一刀第三次踩「两边形状不同」那一族）：
    //   判据那边（R6）用的码位是**裸十六进制**（'394A'）⇒ ⇒ 而这里若
    //   算成带前缀的 ⇒ ⇒ 豁免集**对不上** ⇒ ⇒ 闸报「指纹不符」⇒ ⇒
    //   **判不了** ⇒ ⇒ 而实情是「豁免集没问题」⇒ ⇒ 白白卡住整道闸。
    //   ⇒ ⇒ 这里统一成**带前缀**（'U+394A'）⇒ ⇒ 判据那边做归一。
    const cp = 'U+' + m[1].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
    const cur = count.get(cp) || 0;
    if (sign === '+') { count.set(cp, cur + 1); zeroAt.delete(cp); }
    else if (cur >= 1) { count.set(cp, cur - 1); if (cur - 1 === 0) zeroAt.set(cp, true); }
  }
  return [...zeroAt.keys()].sort();
}

/**
 * **承接集** —— 「这条被别条继承了」的码位。
 *
 * ⚠️ **形状必须与真账本里已有的形状同款**（不新造）：真账本里写的是
 *   「承 U+3948 条」／「承 父仓 U+3922 条」／「承 某某 条」⇒ ⇒
 *   ⇒ 只认这两种：① 数字码位 ＋ 「条」 ② 方块字 ＋ 「条」。
 * ⚠️ **必须带「条」**：只凭方块字会把「❶ ② ③」这类列表序号当成引用
 *   ⇒ ⇒ 那是最大的假阳性源（同码位闸 R6 的教训）。
 *
 * @param {{name: string, text: string}[]} ledgers 三个面的正文
 * @returns {string[]} 被承接的码位（升序去重）
 */
export function inheritedCodepoints(ledgers) {
  const out = new Set();
  // 数字形状：「承 … U+XXXX 条」（承 与 码位之间允许少量别的字）
  const NUM = /承[^\n]{0,24}?U\+([0-9A-Fa-f]{4,6})[^\n]{0,8}?条/g;
  // 字形形状：「承 … 㥊 条」（㥊 落在带圈数字段或 CJK 兼容/扩展 A 段）
  const GLY = /承[^\n]{0,12}?([\u2460-\u24FF\u3200-\u4DBF])[ \t]*条/g;
  for (const l of ledgers || []) {
    const text = String(l.text || '');
    let m;
    NUM.lastIndex = 0;
    while ((m = NUM.exec(text)) !== null) out.add('U+' + m[1].toUpperCase());
    GLY.lastIndex = 0;
    while ((m = GLY.exec(text)) !== null) {
      const cp = m[1].codePointAt(0);
      out.add('U+' + cp.toString(16).toUpperCase().padStart(4, '0'));
    }
  }
  return [...out].sort();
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

  // M-R5 —— 一条被整条删掉（参照系占着，如今这个面不占）
  // ⚠️ 参照系＝**提交树面（HEAD）此刻** ⇒ ⇒ 掉**一条**也照样红 ⇒ ⇒
  //   这正是「R4 比数量、掉 1 条碰不到」那一格。
  // ⚠️ **码位形状刻意两种都写**（带前缀 U+394A ＋ 裸 394A）⇒ ⇒
  //   证明判据**两侧都能归一**（这一刀自己踩过：两边形状不同 ⇒ ⇒
  //   承接永远放行不了 ⇒ ⇒ 尺子没按设计工作）。
  cases.push({
    name: 'M-R5 一条被整条删掉（参照系占着，如今查无此条）',
    rule: 'R5',
    ledgers: good,
    r5: {
      referenceOccupied: ['U+394A', '3948'],
      occupied: ['394A'],
      inherited: [],
    },
  });

  // M-R6 —— **历史面**：某笔提交把一条**整条删掉**（占位 ≥1 → 0）
  // ⚠️ 这是 R5 **看不见**的那一格 ⇒ ⇒ 参照系里也没有它 ⇒ ⇒ R5 不红。
  cases.push({
    name: 'M-R6 提交把一条整条删掉（已进历史）',
    rule: 'R6',
    ledgers: good,
    r6: {
      deletionEvents: [{ cp: '394A', sha: 'abc1234', ledger: 'AGENTS.md', from: 1 }],
    },
  });

  let failed = 0;
  const total = cases.length;
  for (const c of cases) {
    const findings = evaluate(c.ledgers, {
      exempt: [],
      counts: c.counts,
      ...(c.r5 || {}),
      ...(c.r6 || {}),
    });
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

  // R5 的**边界**：被别条**承接**（正文里写着「承 U+XXXX 条」）⇒ ⇒ 合法续作 ⇒ ⇒ 不红
  // ⚠️ **两种形状各测一次**（带前缀 ＋ 裸码位）⇒ ⇒ 钉住「归一」这件事
  //   （这一刀自己踩过：两侧形状不同 ⇒ ⇒ 承接永远放行不了）。
  {
    const withPrefix = evaluate(good, {
      exempt: [],
      referenceOccupied: ['U+394A'],
      occupied: [],
      inherited: ['U+394A'],
    });
    const bare = evaluate(good, {
      exempt: [],
      referenceOccupied: ['394A'],
      occupied: [],
      inherited: ['394A'],
    });
    if (withPrefix.length !== 0 || bare.length !== 0) {
      failed++;
      console.log('  ❌ R5 把「被承接的续作」判红了：带前缀实得 ' + withPrefix.length +
        ' 条 / 裸码位实得 ' + bare.length + ' 条（期望都零红）');
    } else {
      console.log('  ✅ R5 的边界：被别条承接的续作不红（带前缀／裸码位**两种形状**都放行）' +
        '⇒ ⇒ 合法演进碰不到它');
    }
  }

  // R5 的**另一半**：基线占着、如今还占着 ⇒ ⇒ 不红
  {
    const findings = evaluate(good, {
      exempt: [],
      referenceOccupied: ['U+394A'],
      occupied: ['U+394A'],
      inherited: [],
    });
    if (findings.length !== 0) {
      failed++;
      console.log('  ❌ R5 把「还在的那条」判红了：期望零红，实得 ' + findings.length + ' 条');
    } else {
      console.log('  ✅ R5 的另一半：基线占着、如今还占着 ⇒ ⇒ 不红');
    }
  }

  // ⚠️⚠️ **R4 与 R5 的分工**（本刀的核心口径）：掉**一条** ⇒ ⇒
  //   R4（比数量、掉幅 < 50%）**不红** ⇒ ⇒ 而 R5 **红** ⇒ ⇒
  //   ⇒ 形态 ②「整条丢失」那一格**只有 R5 看得见**。
  {
    const counts = {
      worktree: [{ name: '父仓', count: 9 }, { name: '移动端', count: 2 }],
      commit: [{ name: '父仓', count: 10 }, { name: '移动端', count: 2 }],
    };
    const onlyR5 = evaluate(good, {
      exempt: [],
      counts,
      referenceOccupied: ['U+394A'],
      occupied: [],
      inherited: [],
    });
    const rules = new Set(onlyR5.map((f) => f.rule));
    if (rules.size !== 1 || !rules.has('R5')) {
      failed++;
      console.log('  ❌ R4/R5 分工不对：掉一条时期望恰好 R5 一条红，实得 [' + [...rules].join(', ') + ']');
    } else {
      console.log('  ✅ R4/R5 的分工：掉一条 ⇒ ⇒ R4 不红、R5 恰好红 1 条 ⇒ ⇒ 形态 ② 只有 R5 看得见');
    }
  }

  // R6 的**边界**：豁免集里的（**存量债**）⇒ ⇒ 放行
  {
    const findings = evaluate(good, {
      exempt: ['deleted:394A'],
      deletionEvents: [{ cp: '394A', sha: 'abc1234', ledger: 'AGENTS.md', from: 1 }],
    });
    if (findings.length !== 0) {
      failed++;
      console.log('  ❌ R6 把「豁免集里的存量债」判红了：期望零红，实得 ' + findings.length + ' 条');
    } else {
      console.log('  ✅ R6 的边界：豁免集里的存量债不红 ⇒ ⇒ 闸不会恒红');
    }
  }

  // R6 的**另一半**：那一笔**声明了**自己在删哪一条 ⇒ ⇒ 合法退役 ⇒ ⇒ 不红
  {
    const findings = evaluate(good, {
      exempt: [],
      deletionEvents: [{ cp: '394A', sha: 'abc1234', ledger: 'AGENTS.md', from: 1, declared: true }],
    });
    if (findings.length !== 0) {
      failed++;
      console.log('  ❌ R6 把「已声明的合法退役」判红了：期望零红，实得 ' + findings.length + ' 条');
    } else {
      console.log('  ✅ R6 的另一半：那一笔声明了 ⇒ ⇒ 合法退役不红');
    }
  }

  // ⚠️⚠️ **R5 与 R6 的分工**（本刀的核心口径）：一条**已经进了历史**
  //   ⇒ ⇒ R5（参照系＝提交树面此刻）**看不见它** ⇒ ⇒ 而 R6 **看得见**
  //   ⇒ ⇒ 「提交面那一格」不再隐形。
  {
    const findings = evaluate(good, {
      exempt: [],
      referenceOccupied: ['394A'],
      occupied: [],          // 这个面里查无此条
      inherited: [],
      deletionEvents: [{ cp: '394A', sha: 'abc1234', ledger: 'AGENTS.md', from: 1 }],
    });
    const rules = new Set(findings.map((f) => f.rule));
    if (!rules.has('R6')) {
      failed++;
      console.log('  ❌ R5/R6 分工不对：期望 R6 也红（它看得见已进历史的那一条），实得 [' +
        [...rules].join(', ') + ']');
    } else {
      console.log('  ✅ R5/R6 的分工：已进历史的那一条 ⇒ ⇒ R5 不红、R6 看得见');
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

  // ⚠️⚠️ **声明口径的三条边界**（2026-12-02 这一刀收紧的）
  //   ⇒ ⇒ 解析实现在 scripts/lib/ledger-declaration.mjs（**与提交前那把尺子共用一份**）
  //   ⇒ ⇒ 「一把放行、另一把判红」是这一族最贵的病 ⇒ ⇒ 两边必须同一份实现。
  {
    const msg = 'test: 退役一条\n\n删除台账条目 ' + String.fromCodePoint(0x394A) + '（U+394A）\n';
    if (declaresDeletion(msg, '394A') !== true) {
      failed++;
      console.log('  ❌ 声明口径：贴脸写了「删除台账条目 <符号>」⇒ ⇒ 应当算声明');
    } else {
      console.log('  ✅ 声明口径：贴脸写了「删除台账条目 <符号>」⇒ ⇒ 算声明');
    }
  }
  {
    const msg = 'test: 退役一条\n\n按规矩写：删除台账条目 <符号>\n';
    if (declaresDeletion(msg, '394A') !== false) {
      failed++;
      console.log('  ❌ 声明口径：**占位**写法「删除台账条目 <符号>」⇒ ⇒ 不该算声明');
    } else {
      console.log('  ✅ 声明口径：**占位**写法「删除台账条目 <符号>」⇒ ⇒ 不算声明');
    }
  }
  {
    const msg = 'test: 讲讲「删除台账条目 <符号>」这个机制，顺带提一句 U+394A\n';
    if (declaresDeletion(msg, '394A') !== false) {
      failed++;
      console.log('  ❌ 声明口径：短语与码位**隔得老远**⇒ ⇒ 不该算声明（防「事故长得像声明」）');
    } else {
      console.log('  ✅ 声明口径：短语与码位**隔得老远**⇒ ⇒ 不算声明（防「事故长得像声明」）');
    }
  }

  {
    const msg = 'test: 引述一句「删除台账条目 ' + String.fromCodePoint(0x394A) + '（U+394A）」的写法，顺带提一句 U+394A\n';
    if (declaresDeletion(msg, '394A') !== false) {
      failed++;
      console.log('  ❌ 声明口径：**引述**（写在句子中间）⇒ ⇒ 不该算声明');
    } else {
      console.log('  ✅ 声明口径：**引述**（写在句子中间）⇒ ⇒ 不算声明');
    }
  }

  // ⚠️ 分母＝**用例实际条数** ＋ **边界用例条数**（不许手写一个会漂的数 ⇒ ⇒ 加用例后读数仍对得上）
  const extraCases = 10; // 豁免放行 ＋ 豁免边界 ＋ R5 边界 ＋ R5 另一半 ＋ R4/R5 分工 ＋ R4 边界 ＋ R4 另一半 ＋ **声明口径四条边界**
  const grand = total + extraCases;
  console.log('判据自检：' + (grand - failed) + '/' + grand);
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

  // ⚠️ R5 的参照系：**提交树面（HEAD）此刻占着的码位**。
  //   ⚠️ **为什么不是固定基线**：第一版拿基线当参照系 ⇒ ⇒ 真文件反向
  //   验证时删掉「基线之后才有的那一条」⇒ ⇒ 闸报零违规 ⇒ ⇒ 尺子失灵
  //   ⇒ ⇒ 参照系必须是**此刻**的那一份 ⇒ ⇒ 才包含最新的那些条目。
  const refOcc = referenceOccupied();
  if (refOcc == null) {
    console.error('❌ 判不了：提交树面（HEAD）的台账读不出来 ⇒ ⇒ R5 判不了');
    process.exit(2);
  }

  // ⚠️ R6 —— **历史面**判据（扫描全部历史 ⇒ ⇒ 扫一次就够 ⇒ ⇒ 不逐面重复）
  //   ⚠️ 它管的是「**已经进了历史**」的那一格 ⇒ ⇒ R5（参照系＝HEAD 此刻）
  //   **看不见** ⇒ ⇒ 两道闸分工不重叠。
  let r6Findings = [];
  {
    const events = scanDeletionEvents();
    const exemptList = baselineDeletedCodepoints();
    const digest = r6ExemptDigest(exemptList);
    if (digest !== R6_EXEMPT_DIGEST) {
      console.error('❌ 判不了：R6 豁免集指纹不符（实测 ' + digest + '，钉死的是 ' + R6_EXEMPT_DIGEST + '）');
      console.error('   ⇒ ⇒ 要么基线变了，要么有人改过豁免集 ⇒ ⇒ **判不了**（不是「有问题」）');
      process.exit(2);
    }
    // ⚠️ 豁免集**要喂进判据库**（判据库自己认 'deleted:' + 码位）
    //   ⇒ ⇒ 不许在闸外偷偷过滤 ⇒ ⇒ 否则判据库那条豁免路径**形同虚设**
    //   ⇒ ⇒ 自检喂的假豁免就测不到它。
    const r6Exempt = exemptList.map((cp) => 'deleted:' + String(cp).toUpperCase().replace(/^U\+/, ''));
    const r6ExemptAll = [...ex.set, ...r6Exempt];
    // ⚠️⚠️ **不许在这里把 declared 硬编码成 false**（这一刀自己踩到）：
    //   扫描里**已经**算好了「那一笔有没有声明」（commitDeclares）⇒ ⇒
    //   在这里覆盖掉 ⇒ ⇒ **声明路径形同虚设** ⇒ ⇒ 合法退役被误判成事故
    //   ⇒ ⇒ 闸会恒红 ⇒ ⇒ 白白卡住。
    r6Findings = evaluate([], { exempt: r6ExemptAll, deletionEvents: events })
      .filter((f) => f.rule === 'R6');
  }

  for (const face of faces) {
    const res = judgeFace(face, ex.set, null, {
      referenceOccupied: refOcc,
      faceName: face + ' 面',
    });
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

  // ⚠️ R6 也是**跨面**判据（扫的是**历史**⇒ ⇒ 不属于某一个面）⇒ ⇒ 单独报。
  if (r6Findings.length > 0) {
    red++;
    console.error('❌ 历史面：' + r6Findings.length + ' 条红（**提交树面已经丢的那一条**）');
    for (const f of r6Findings) {
      console.error('  [' + f.rule + '] ' + f.ledger + '（' + (f.cp ? 'U+' + f.cp : '—') + '）');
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
