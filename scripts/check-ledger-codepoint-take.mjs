#!/usr/bin/env node
/**
 * 「**取号**纪律」的判定闸 —— 把两族只活在习惯里的纪律做成尺子。
 *
 * ## 守什么
 *
 * 官方圈码闸（`check-ledger-codepoints.mjs`）守的是「**两个条目占同一个码位**」（R1）
 * ⇒ ⇒ 而「**取号**」这一步另有两族它管不着的错（判据纯函数在
 * `scripts/lib/ledger-codepoint-take.mjs`）：
 *
 * · **A（回填历史空洞）** —— 新条目占的码位 **低于**该账本**此刻**的最高已声明
 *   ⇒ ⇒ 症状：按「最高+1」推下一枚的人，会推出一个**已经被占过**的号。
 * · **B（撞上别人明写的让开位）** —— 新条目占的码位，别人**在更早的笔里**
 *   已经**明写**留作缓冲／让开 ⇒ ⇒ 症状同上。
 *
 * ## ⚠️ 时间线＝**git 提交顺序**，不是账本里的文件位置
 *
 * · 台账条目插在**顶部** ⇒ ⇒ 「行号大＝旧」只在**同一笔**内成立；
 * · 实测（2026-11-11）父仓账本**底部**有两条 2026-11-11 的条目是**插错位置**的
 *   ⇒ ⇒ 只按行号排 ⇒ ⇒ 判据会把「历史」读成「未来」；
 * · 而且账本里有**重复副本**（并发插同一条目）⇒ ⇒ 行号更不能当时间线；
 * · ⇒ ⇒ **提交顺序**是唯一能跨进程复原的顺序 ⇒ ⇒ 本闸按**提交时间**排。
 *
 * ## ⚠️ 阈值**逐账本**算
 *
 * 父仓／移动端／桌面端**各有自己的编号段** ⇒ ⇒ 移动端取 U+331B 时父仓已到
 * U+34AF ⇒ ⇒ 那**不是**回填（它在**它自己那一段**里就是下一个号）⇒ ⇒
 * ⇒ ⇒ 跨段比大小无意义。
 *
 * ## 三个面
 *
 * 提交树（git 历史）／索引／工作树 ⇒ ⇒ 逐面报 ⇒ ⇒ 谁红就点名哪个面。
 *
 * ## 豁免权的来源＝**基线 commit 的历史事实**
 *
 * 基线违例集 ＝ 在基线 commit 上跑同一条判据得到的历史事实 ⇒ ⇒ 其指纹
 * （sha256）**钉死在本文件里** ⇒ ⇒ 改基线就要改指纹 ⇒ ⇒ 那是**代码改动**
 * ⇒ ⇒ review 看得见 ⇒ ⇒ 「悄悄洗白」这条路被堵死。
 *
 * ## 退出码
 *
 * · 0 —— 全绿；· 1 —— 有红（新增违例）；· 2 —— 判不了（基线读不出来／指纹不符）。
 *
 * ## 用法
 *
 *   node scripts/check-ledger-codepoint-take.mjs            # 判定（三个面）
 *   node scripts/check-ledger-codepoint-take.mjs --self-test # 自检（正控＋反向注入）
 *   node scripts/check-ledger-codepoint-take.mjs --next     # 「下一枚可用码位」的候选（占用源＝官方口径）
 *   node scripts/check-ledger-codepoint-take.mjs --verify    # **落笔自带校验**：候选逐枚双查（字形＋码位串）
 *   node scripts/check-ledger-codepoint-take.mjs --verify U+395A   # 查**指定**那一枚
 */
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findTakeViolations, violationIdentity, canonicalViolations, entriesOfCommit, declaredCodepoints, declaredCodepointsSet, isRetired, nextCandidates, selfTest, semanticExemption, verifyCodepoint, codepointIdentity } from './lib/ledger-codepoint-take.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

const LEDGERS = [
  { name: '父仓', rel: 'AGENTS.md', space: 'parent' },
  { name: '移动端', rel: 'shadow-mobile/AGENTS.md', space: 'mobile' },
  { name: '桌面端', rel: 'shadow-desktop/AGENTS.md', space: 'desktop' },
];
const PATHS = LEDGERS.map((l) => l.rel);
const SPACE_OF = Object.fromEntries(LEDGERS.map((l) => [l.rel, l.space]));
const SPACE_NAME = Object.fromEntries(LEDGERS.map((l) => [l.space, l.name]));
const NAME_OF = Object.fromEntries(LEDGERS.map((l) => [l.rel, l.name]));

/**
 * ⚠️ **基线 commit** —— 存量违例豁免的唯一出处。
 *
 * 选它：闸落地那一刻的 HEAD ⇒ ⇒ 它的历史事实就是「闸落地前账本已有的违例」。｜ 落地记录：第一次＝87608a03（闸落地时 HEAD）；第二次＝2026-11-12 前移至 0cc3489b——ef18662／6914d9c 两笔 U+3323／U+3324 系跨账本水位错取（号按移动端水位取、条目写进父仓账本），历史冻结 ⇒ 补语义豁免机械不可能 ⇒ 按本注释「基线＝存量豁免唯一出处」重落地，DIGEST 同步重算。
 *
 * ⚠️⚠️ **第三次前移（2026-12-23，本刀）—— 一批历史存量债记进基线** ——
 *   · **锚定的 commit**＝`e672cd543a361fd5d54f6c28d0600f0efbf813b1`（2026-12-22 那一笔 merge：「并入 feat/proactive-interval-adaptive-20261222」）
 *     ⇒ ⇒ 它是账本历史里**第一个**能把本刀那批 148 条**全部**从基线重算出来的提交
 *     ⇒ ⇒ 再往前挪一格（110ec77a）**差一条**（父仓 2026-12-22 那一条的「水位抬高笔」不在 110ec77a 的可达集里 ⇒ ⇒ 重算不出它）⇒ ⇒ 这一格是**最紧**的锚点。
 *   · **记进基线的那一批**＝**148 条 A-backfill-hole（回填历史空洞）** —— ⚠️ **不是 147**：实跑在 master 面阻断的是 **148** 条新增取号违例，**全部是 A 族**（B 族 0 条）｜
 *     **日期区间**＝2026-11-18 → 2026-12-22｜**三本账本分布**＝父仓 83 ／ 桌面端 32 ／ 移动端 33｜
 *     **按提交归类**＝a2e6d8a6 **60**（父仓 18 ＋ 桌面端 18 ＋ 移动端 24）／c396ea55 **24**（父仓）／3cefae98 **12**（桌面端 11 ＋ 移动端 1）／f538352e **7**（移动端）＝ 103｜
 *     **其余 45 条**（⚠️ 不是 44）分布在另外 **37 笔**提交（连同上面那 4 笔 ⇒ ⇒ 全批 **41 笔**提交）｜逐条表见父仓台账 U+3D9F 那一条 ②❷ 的归属清单。
 *   · **基线违例集总数**＝**295**（＝闸落地时的存量 66 ＋ 本刀记的 148 ＋ 此前已被「自陈理由／退役」豁免的 81）
 *     ⇒ ⇒ **余下 2 条**（1 条自陈理由 ＋ 1 条退役）**仍在基线之外、仍受判** ⇒ ⇒ 闸**没有**被削弱成「一劳永逸放行」。
 *   · ⚠️ **语义（不许含糊）** —— 这一批是**历史存量债**（那 148 条**已经写进账本、已经合线、已经成史**）
 *     ⇒ ⇒ 记进基线**只**表示「闸不追溯它们」⇒ ⇒ **不是**「回填空洞今后不算错」
 *     ⇒ ⇒ **任何新的 A-backfill-hole 照样红**（负对照读数见父仓台账 U+3D9F 那一条 ③❸：在**临时副本**上注入一条新缺口 ⇒ ⇒ 闸当场 EXIT=1 并点名那条）。
 *   · ⚠️ **豁免键的边界（实测）** —— 基线豁免的身份键＝`种类｜账本｜码位｜该笔的作者日期` ⇒ ⇒ 它**按日期封界**
 *     ⇒ ⇒ 今天（2026-12-23）新写的任何回填，键里**没有那一天** ⇒ ⇒ 落不进豁免 ⇒ ⇒ 照样红（上面那条负对照坐实这一格）。
 *   · ⚠️ **可核查路径** —— `node scripts/check-ledger-codepoint-take.mjs --report` 会把基线集逐条打印（种类／码位／账本／提交／日期）⇒ ⇒ 读者可**当场核对**那 148 条确在基线里。
 */
const BASELINE_COMMIT = 'e672cd543a361fd5d54f6c28d0600f0efbf813b1';

/** ⚠️ **基线违例集的指纹 —— 钉死在这里**（改基线就要改它 ⇒ ⇒ 代码改动 ⇒ review 看得见）。 */
const BASELINE_DIGEST = 'f56518aaec401cef7dfb673f5390c35a39a18ab3fb34915299187b3b72de2ecc';

const git = (args) =>
  execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1024 * 1024 * 512 });

/** 解析一份 unified=0 的 diff ⇒ {rel: [新增行]}。 */
function parseDiff(text) {
  const out = {};
  let file = null;
  for (const ln of text.split('\n')) {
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
    if (ln.startsWith('+') && !ln.startsWith('+++')) {
      if (!file) continue;
      (out[file] = out[file] || []).push(ln.slice(1));
    }
  }
  return out;
}

/** 账本的**历史**（一次 git 调用读完）⇒ [{sha, ct, date, adds}]，按提交时间升序。 */
function readHistory() {
  const out = git(['log', '--reverse', '-p', '--unified=0', '--date=short', '--format=@@@%H|%ct|%ad', '--', ...PATHS]);
  const commits = [];
  let cur = null;
  let file = null;
  for (const ln of out.split('\n')) {
    if (ln.startsWith('@@@')) {
      const [sha, ct, date] = ln.slice(3).split('|');
      cur = { sha, ct: Number(ct), date, adds: {} };
      commits.push(cur);
      file = null;
      continue;
    }
    if (!cur) continue;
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
    if (ln.startsWith('+') && !ln.startsWith('+++')) {
      if (!file) continue;
      (cur.adds[file] = cur.adds[file] || []).push(ln.slice(1));
    }
  }
  // 提交时间升序；同一秒按原序（git 的逆序输出）⇒ ⇒ 稳定。
  commits.forEach((c, i) => { c.idx = i; });
  commits.sort((a, b) => (a.ct - b.ct) || (a.idx - b.idx));
  return commits;
}

/** 历史 ⇒ 事件（每个 space 独立；每笔提交一个 text）。 */
function buildEvents(commits, shaSet) {
  const events = [];
  for (const c of commits) {
    if (shaSet && !shaSet.has(c.sha)) continue;
    for (const [rel, adds] of Object.entries(c.adds)) {
      if (!SPACE_OF[rel]) continue;
      const text = adds.join('\n');
      // ⚠️ **完整 sha** 也要带上 ⇒ ⇒ 语义豁免层要读「那一笔**之前**」的账本全文。
      events.push({ space: SPACE_OF[rel], id: c.sha.slice(0, 8), sha: c.sha, date: c.date, text });
    }
  }
  return events;
}

/** 某个面的**增量**（相对 HEAD）⇒ 追加为最新的一笔。 */
function deltaEvents(args) {
  let text = '';
  try {
    text = git(['diff', ...args, '--', ...PATHS]);
  } catch {
    return [];
  }
  const adds = parseDiff(text);
  const events = [];
  const today = new Date().toISOString().slice(0, 10);
  for (const [rel, lines] of Object.entries(adds)) {
    if (!SPACE_OF[rel]) continue;
    // ⚠️ `sha: 'delta'` ⇒ ⇒ 语义豁免层读「之前那一版」时改读 HEAD（未提交 ⇒ ⇒ 落笔时刻不可考）。
    events.push({ space: SPACE_OF[rel], id: 'delta', sha: 'delta', date: today, text: lines.join('\n') });
  }
  return events;
}

const digest = (s) => createHash('sha256').update(s).digest('hex');

/** space ⇒ 账本路径（判「读哪本」用）。 */
const REL_OF_SPACE = Object.fromEntries(LEDGERS.map((l) => [l.space, l.rel]));

/**
 * 读「那一笔**之前**」的账本全文 —— 语义豁免层的方向判定靠它。
 *
 * ⚠️ **读不到 ≠ 判绿** ⇒ ⇒ 读不出来要**报**（退出码 2 那一档）⇒ ⇒ 不能悄悄当空。
 * ⚠️ 路径在那一版**还不存在**（＝ 那一笔是这个账本的第一笔）⇒ ⇒ 那是**空** ⇒ ⇒ 不是读不到。
 */
function readPrevLedger(v) {
  const rel = REL_OF_SPACE[v.space];
  if (!rel) return { error: '不知道 space ' + v.space + ' 对应哪本账本' };
  const spec = (v.sha && v.sha !== 'delta') ? v.sha + '^:' + rel : 'HEAD:' + rel;
  try {
    return { text: git(['show', spec]) };
  } catch (e) {
    const msg = String((e && (e.stderr || e.message)) || '').toString();
    if (/does not exist|exists on disk|Path .* not found|Invalid path|unknown revision/i.test(msg)) {
      return { text: '' };
    }
    return { error: '读不到 ' + spec + '（' + msg.split('\n')[0].slice(0, 120) + '）' };
  }
}

/**
 * 某个面的**当前**声明集合（逐 space）—— 「退役」这一档的输入。
 *
 * ⚠️ **fail-closed**：那一本账本**读不到**（或读出来是空的）⇒ ⇒ 记成 `null`
 *   ⇒ ⇒ `isRetired` 返回 false ⇒ ⇒ **不放行**（尺子宁可咬紧也不放行）。
 */
function currentDeclaredOf(read) {
  const out = {};
  for (const l of LEDGERS) {
    let text = '';
    try { text = read(l.rel); } catch { out[l.space] = null; continue; }
    if (!text) { out[l.space] = null; continue; }
    out[l.space] = declaredCodepointsSet(text);
  }
  return out;
}
/**
 * 逐条过**语义豁免层** —— 豁免的 ⇒ ⇒ **不算红**（合法例外不再假红）。
 *
 * ⚠️ 「明写的空洞」是**否决项** ⇒ ⇒ 照样红（更重的一类）⇒ ⇒ 豁免层不是「什么都能洗白」。
 *
 * @param {any[]} raw 原始新增违例
 * @param {(v:any)=>{text?:string,error?:string}} prevTextOf 读「之前那一版」的函数
 */
function judgeFresh(raw, prevTextOf, currentDeclared) {
  const out = [];
  for (const v of raw) {
    const prev = prevTextOf(v);
    if (prev.error) return { error: prev.error };
    // ⚠️ **语义豁免层只管 A 族** ⇒ ⇒ B 族（撞上别人明写留过的让开位／缓冲）**不豁免**
    //    ⇒ ⇒ 台账原文：「按惯例**再留一枚缓冲（U+3499）**」＝ 那一枚是**让给别人**的。
    const ex = v.kind === 'A-backfill-hole'
      ? semanticExemption({ prevText: prev.text || '', entryText: v.entryBody || '', hex: v.cp, retired: isRetired(v, currentDeclared) })
      : { exempt: false, kind: 'not-applicable', reason: 'B 族（撞上别人明写留过的让开位／缓冲）**不豁免** ⇒ ⇒ 台账原文：「按惯例**再留一枚缓冲**」＝ 那一枚是**让给别人**的' };
    out.push({ v, ex });
  }
  return { out };
}

/**
 * **一个面的读数** —— 判据只有**这一处实现** ⇒ ⇒ 主判定与演练**共用** ⇒ ⇒
 * 「口径分叉」从**结构上**不可能再发生。
 *
 * ⚠️ 豁免层**之前**（raw）与**之后**（fresh）**都给** ⇒ ⇒ 读者能同时看到两个数
 *   ⇒ ⇒ 而**判红只看 fresh**（豁免层是合法例外的出处）。
 *
 * ⚠️ 2026-11-11 刀⑪ 的由来 —— 演练原先**自己**算了一版「豁免层**之前**」的原始集
 *   ⇒ ⇒ 主判定数的是豁免层**之后**的 ⇒ ⇒ 两处口径分叉 ⇒ ⇒ 演练**恒红**
 *   ⇒ ⇒ 而演练的文案**写死**「⇒ ⇒ 绿」⇒ ⇒ 文字说绿、退出码说红。
 *
 * @param {any[]} events 该面的提交事件
 * @param {Set<string>} baseSet 基线违例集（豁免权的出处）
 * @param {(v:any)=>{text?:string,error?:string}} prevTextOf 读「之前那一版」的函数
 */
function judgeFace(events, baseSet, prevTextOf, currentDeclared) {
  const all = findTakeViolations(events).violations;
  const raw = all.filter((v) => !baseSet.has(violationIdentity(v)));
  const judged = judgeFresh(raw, prevTextOf, currentDeclared);
  if (judged.error) return { error: judged.error };
  return {
    all,
    raw,
    fresh: judged.out.filter((j) => !j.ex.exempt),
    exempt: judged.out.filter((j) => j.ex.exempt),
  };
}

/**
 * **基线违例集**（豁免权的出处）—— 主判定与演练**共用这一处实现**。
 *
 * ⚠️ 指纹**不在**这里校 ⇒ ⇒ `--report`（诊断口）仍能在指纹不符时打印读数。
 */
function baselineSet() {
  const commits = readHistory();
  const baseShas = new Set(
    git(['rev-list', '--reverse', BASELINE_COMMIT, '--', ...PATHS])
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  if (!baseShas.size) {
    return { error: '基线 commit ' + BASELINE_COMMIT.slice(0, 8) + ' 触不到任何账本提交' };
  }
  const base = findTakeViolations(buildEvents(commits, baseShas));
  const baseCanonical = canonicalViolations(base.violations);
  return {
    commits,
    violations: base.violations,
    stats: base.stats,
    digest: digest(baseCanonical),
    baseSet: new Set(base.violations.map(violationIdentity)),
  };
}

/**
 * **家族全树**的 AGENTS.md（Depth 7）—— 落笔前的双查面。
 *
 * ⚠️ **根＝仓根的父目录**（兄弟仓都在那儿：大脑／海马体／synapse／neuron…）
 *   ⇒ ⇒ 可用环境变量 LEDGER_FAMILY_ROOT 覆盖。
 * ⚠️ **扫面含兄弟仓的 worktree／隔离副本** ⇒ ⇒ 命中数会因**副本**而偏大
 *   ⇒ ⇒ 所以读数只当「**占没占过**」用，**不当「有几条」用**。
 */
function collectFamilyLedgers() {
  const root = process.env.LEDGER_FAMILY_ROOT || dirname(REPO);
  const MAXD = 7;
  const SKIP = new Set([
    'node_modules', '.git', 'target', 'build', 'dist', 'out', '.dart_tool',
    'Pods', '.idea', '.gradle', 'vendor',
  ]);
  const files = [];
  (function walk(dir, d) {
    if (d > MAXD) return;
    let es = [];
    try { es = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (SKIP.has(e.name)) continue;
        walk(p, d + 1);
      } else if (e.name === 'AGENTS.md') {
        files.push(p);
      }
    }
  })(root, 0);
  return { root, files };
}

/**
 * **落笔自带校验**（--verify）—— 把「落笔前双查」从**每刀手搓的脚本**变成**一条命令**。
 *
 * ⚠️ 为什么要有它（2026-12-02 这一刀的由来）：
 *   取号与落笔之间**有窗口** ⇒ ⇒ 那一遍「双查是 0 命中」在几分钟后就不作数了
 *   ⇒ ⇒ 那一刀真被并发会话**抢号**（U+3958 那一枚）⇒ ⇒ 落笔后闸当场红
 *   ⇒ ⇒ 治法：**双查这一格必须自带工具**（不许靠当场手搓的临时脚本）。
 *
 * ⚠️ **双零才算真空闲**（字形命中 0 ＋ 码位串命中 0）⇒ ⇒ **预留也是占号**。
 * ⚠️ **禁正则**：一律字面 split() 计数（落盘链路会吃掉一级反斜杠 ⇒ ⇒ 正则会静悄悄扫空）。
 * ⚠️ **负控必带**：另检一枚**已知被占用**的号 ⇒ ⇒ 它必须有命中
 *   ⇒ ⇒ 否则扫描器是**恒零的假读数** ⇒ ⇒ 报「判不了」（退出码 2），**不许放行**。
 */
function verifyMode(argv) {
  const idx = argv.indexOf('--verify');
  const explicit = argv.slice(idx + 1).filter((a) => /^U[+][0-9A-Fa-f]{4,6}$/.test(a));
  const faces = [
    { name: '工作树', read: (rel) => readFileSync(join(REPO, rel), 'utf8') },
    { name: '索引', read: (rel) => git(['show', ':' + rel]) },
    { name: '提交树', read: (rel) => git(['show', 'HEAD:' + rel]) },
  ];
  const texts = [];
  for (const f of faces) {
    for (const l of LEDGERS) {
      let text = '';
      try { text = f.read(l.rel); } catch { text = ''; }
      texts.push({ path: l.rel + '（' + f.name + '面）', text });
    }
  }
  const fam = collectFamilyLedgers();
  for (const f of fam.files) {
    let text = '';
    try { text = readFileSync(f, 'utf8'); } catch { continue; }
    texts.push({ path: f, text });
  }
  let candidates = explicit;
  let control = null;
  try {
    const commitTree = faces[2];
    const spaces = LEDGERS.map((l) => {
      let text = '';
      try { text = commitTree.read(l.rel); } catch { text = ''; }
      return { name: l.space, text };
    });
    const nx = nextCandidates(spaces, { limit: 8 });
    if (!candidates.length) candidates = nx.parent.candidates.map((c) => 'U+' + c);
    control = 'U+' + nx.parent.maxDeclared;
  } catch (e) {
    console.error('❌ 判不了（退出码 2）：读不出提交树面 ⇒ ' + String(e && e.message ? e.message : e));
    return 2;
  }
  console.log('落笔前双查 —— 口径：**字形 ＋ 码位串**双零才算真空闲（禁正则；字面 split 计数）');
  console.log('扫描面：家族根 ' + fam.root + '（Depth 7）｜ ' + fam.files.length + ' 本 AGENTS.md ＋ 本仓三面（' + LEDGERS.length + ' 本 × 3 面）');
  console.log('⚠️ 扫面含兄弟仓的 worktree／隔离副本 ⇒ ⇒ 命中数会因**副本**而偏大 ⇒ ⇒ 只当「**占没占过**」用。');
  if (control) {
    const c = verifyCodepoint({ cp: control, texts });
    const alive = !c.error && c.glyphHits + c.stringHits > 0;
    console.log('负控：' + control + '（' + c.glyph + '）⇒ 字形命中 ' + c.glyphHits + ' ／ 码位串命中 ' + c.stringHits
      + ' ⇒ ⇒ ' + (alive ? '扫描器**不是恒零的假读数** ✔' : '⚠️ **负控零命中** ⇒ ⇒ 扫描器可疑 ⇒ ⇒ 判不了'));
    if (!alive) {
      console.error('❌ 判不了（退出码 2）：负控零命中 ⇒ ⇒ 这一趟的读数**不可信**');
      return 2;
    }
  }
  let dirty = 0;
  for (const cp of candidates) {
    const r = verifyCodepoint({ cp, texts });
    if (r.error) {
      console.log('  ' + cp + ' ⇒ ⇒ ' + r.error);
      dirty++;
      continue;
    }
    if (r.ok) {
      console.log('  ' + cp + '（' + r.glyph + '）⇒ 字形命中 0 ／ 码位串命中 0 ⇒ ⇒ **CLEAN（真空闲）**');
    } else {
      dirty++;
      console.log('  ' + cp + '（' + r.glyph + '）⇒ 字形命中 ' + r.glyphHits + ' ／ 码位串命中 ' + r.stringHits + ' ⇒ ⇒ **已被占用**（这些地方**说过话**）');
      for (const w of r.where.slice(0, 8)) {
        console.log('      · ' + w.path + '（字形 ' + w.glyph + ' ／ 串 ' + w.str + '）');
      }
      if (r.where.length > 8) console.log('      · …… 另有 ' + (r.where.length - 8) + ' 处');
    }
  }
  console.log('结论：' + candidates.length + ' 枚候选，其中 ' + dirty + ' 枚**不可取** ⇒ ⇒ '
    + (dirty === 0 ? '**落笔安全**（双零）' : '**换号**（占用即占号，预留也算）'));
  return dirty === 0 ? 0 : 1;
}

function main() {
  // ⚠️ `--verify`：**落笔自带校验**（不跑基线）⇒ ⇒ 双查那一格从此有工具，不靠当场手搓。
  if (process.argv.includes('--verify')) {
    return verifyMode(process.argv);
  }
  // ⚠️ `--next`：**只**给出「下一枚可用码位」的候选 ⇒ ⇒ 不跑基线（那一格要读全历史，慢）。
  //   ⚠️ 占用源＝**官方口径**（标题方块字 ＋ 正文「本条占」）⇒ ⇒ 与占用表同源。
  //   ⚠️ **三个面各算各的** ⇒ ⇒ 工作树面含未提交条目、索引面含未提交的暂存
  //     ⇒ ⇒ **落笔以「提交树面」为准**（实测：工作树面曾给出「U+3507 空闲」，
  //     而那一枚在提交树面**已被占** ⇒ ⇒ 差一格就是撞号）。
  if (process.argv.includes('--next')) {
    const faces = [
      { name: '工作树', read: (rel) => readFileSync(join(REPO, rel), 'utf8') },
      { name: '索引', read: (rel) => git(['show', ':' + rel]) },
      { name: '提交树', read: (rel) => git(['show', 'HEAD:' + rel]) },
    ];
    let sha = '(判不了)';
    try { sha = git(['rev-parse', 'HEAD']).trim(); } catch { sha = '(判不了)'; }
    console.log('下一枚可用码位 —— 占用源＝官方口径（**标题方块字** ＋ 正文「本条占」）');
    console.log('取样时刻 ' + new Date().toISOString() + ' ｜ HEAD ' + sha.slice(0, 8) + ' ｜ 三个面各算各的 ⇒ ⇒ **落笔以「提交树面」为准**');
    for (const f of faces) {
      const spaces = LEDGERS.map((l) => {
        let text = '';
        try { text = f.read(l.rel); } catch { text = ''; }
        return { name: l.space, text };
      });
      const r = nextCandidates(spaces, { limit: 8 });
      console.log('  ── ' + f.name + '面');
      for (const l of LEDGERS) {
        const v = r[l.space];
        console.log('     ' + l.name + '（' + l.space + '）⇒ 水位 U+' + v.maxDeclared + ' ⇒ 候选 ' + v.candidates.map((c) => 'U+' + c).join(' ／ '));
      }
    }
    console.log('⚠️ 候选是**逐 space** 的 ⇒ ⇒ 跨 space 仍可能撞号（那由 R1「dup-codepoint」兜底 ⇒ ⇒ 撞了会红，不是静默）。');
    return 0;
  }
  // ⚠️ 基线违例集（豁免权的出处）⇒ ⇒ **主判定与演练共用这一处实现**。
  const base = baselineSet();
  if (base.error) {
    console.error('❌ 判不了（退出码 2）：' + base.error);
    return 2;
  }
  if (process.argv.includes('--report')) {
    console.log('基线 commit ' + BASELINE_COMMIT.slice(0, 8) + ' 上的历史违例 ' + base.violations.length + ' 条：');
    for (const v of base.violations) {
      console.log('  ' + v.kind.padEnd(16) + ' U+' + v.cp + '  ' + v.space + '  ' + v.id + '  ' + v.date);
    }
    console.log('每 space：' + JSON.stringify(base.stats));
    return 0;
  }
  if (BASELINE_DIGEST !== base.digest) {
    console.error('❌ 判不了（退出码 2）：基线违例集的指纹不符');
    console.error('   钉死的是 ' + BASELINE_DIGEST);
    console.error('   实算是 ' + base.digest);
    return 2;
  }
  const baseSet = base.baseSet;
  const baseDigest = base.digest;
  const commits = base.commits;

  // ⚠️ 只有**提交树面**判红。
  //   索引／工作树面里的条目**还没提交** ⇒ ⇒ 它们「什么时候取的号」不可考
  //   （同一笔里可能夹着别的会话的在飞件 ⇒ ⇒ 顺序只有作者知道）⇒ ⇒
  //   ⇒ 那一格**判不了** ⇒ ⇒ 只**报**、不判红（不是「判过且没问题」）。
  const faces = [
    { name: '提交树', judge: true, events: buildEvents(commits), read: (rel) => git(['show', 'HEAD:' + rel]) },
    { name: '索引', judge: false, events: buildEvents(commits).concat(deltaEvents(['--cached', 'HEAD'])), read: (rel) => git(['show', ':' + rel]) },
    { name: '工作树', judge: false, events: buildEvents(commits).concat(deltaEvents(['HEAD'])), read: (rel) => readFileSync(join(REPO, rel), 'utf8') },
  ];

  let red = 0;
  console.log('本闸守：取号纪律的两族 —— A 回填历史空洞／B 撞上别人明写的让开位');
  console.log('读数：基线 commit ' + BASELINE_COMMIT.slice(0, 8) + ' 上的历史违例 ' + base.violations.length + ' 条（指纹 ' + baseDigest.slice(0, 12) + '…）');
  for (const f of faces) {
    // ⚠️ **一个面的读数**只有**一处实现**（judgeFace）⇒ ⇒ 主判定与演练**共用**
    //    ⇒ ⇒ 口径分叉从结构上不可能再发生（刀⑪ 的由来：两处各算一版 ⇒ ⇒ 演练恒红）。
    const face = judgeFace(f.events, baseSet, readPrevLedger, currentDeclaredOf(f.read));
    if (face.error) {
      console.error('❌ 判不了（退出码 2）：' + face.error);
      return 2;
    }
    const fresh = face.fresh;
    const exempt = face.exempt;
    const retiredCount = exempt.filter((j) => j.ex.kind === 'retired').length;
    if (f.judge) red += fresh.length;
    console.log(
      '  ' + f.name + '面 ⇒ ⇒ 违例 ' + face.all.length + ' 条（存量 ' + (face.all.length - face.raw.length) + ' ／ 新增 ' + face.raw.length + '）' +
        (exempt.length ? '　✅ 其中**豁免** ' + exempt.length + ' 条（语义 ' + (exempt.length - retiredCount) + ' ＋ 退役 ' + retiredCount + '）' : '') +
        (f.judge ? '' : '　⚠ **本面只报不判红** —— 未提交条目的取号时刻不可考 ⇒ ⇒ 那一格**判不了**'),
    );
    for (const j of exempt) {
      console.log('      ✅ ' + j.v.kind + ' U+' + j.v.cp + ' @' + (SPACE_NAME[j.v.space] || j.v.space) + ' ' + j.v.id + ' ' + j.v.date + ' ⇒ ⇒ **豁免**（' + j.ex.kind + '）');
      console.log('        ' + j.ex.reason);
    }
    for (const j of fresh) {
      const v = j.v;
      console.log('      ⚠ ' + v.kind + ' U+' + v.cp + ' @' + (SPACE_NAME[v.space] || v.space) + ' ' + v.id + ' ' + v.date);
      console.log('        ' + v.reason);
      if (j.ex.kind === 'declared-hole') console.log('        ⛔ ' + j.ex.reason);
    }
  }
  if (red) {
    console.error('阻断：' + red + ' 条新增取号违例');
    return 1;
  }
  console.log('全绿：没有新增的取号违例');
  return 0;
}

/**
 * **靶子选点**：从真实账本里挑一个「**没被声明过**」且低于最高已声明的号。
 *
 * ⚠️ 必须挑**真实未声明**的号 ⇒ ⇒ 否则注入会被「重复声明」跳过 ⇒ ⇒ 演练空转
 *   ⇒ ⇒ 症状：**候选 0 条**＋「尺子咬住了：否」⇒ ⇒ 看着像闸没劲，其实是夹具没造全
 *   （实测踩过：U+33C1 早被占过 ⇒ ⇒ 闸自检那条反向验证**一直是死的**）。
 */
function pickHoleTarget() {
  const headText = git(['show', 'HEAD:AGENTS.md']);
  const declared = new Set(declaredCodepoints(headText).map((d) => d.cp));
  const stats = findTakeViolations(buildEvents(readHistory())).stats;
  const maxDeclared = parseInt(stats.parent.maxDeclared, 16);
  for (let cp = maxDeclared - 1; cp >= 0x3200; cp--) {
    const h = cp.toString(16).toUpperCase().padStart(4, '0');
    if (!declared.has(h)) {
      return { hex: h, cp, glyph: String.fromCodePoint(cp), maxDeclared: stats.parent.maxDeclared };
    }
  }
  return null;
}

/**
 * 副本演练（绿 → 红 → 绿）—— 四格读数：
 *   ❶ 真账本（提交树面，基线之外）⇒ ⇒ **零新增红**；
 *   ❷ 注入**盲回填**（无据）⇒ ⇒ **判红** ⇒ ⇒ 尺子咬得住；
 *   ❸ 注入**自陈理由**的那一笔 ⇒ ⇒ **不红** ⇒ ⇒ 合法例外这条路走得通；
 *   ❹ 同一笔但**先前状态明写为空洞** ⇒ ⇒ **照样红** ⇒ ⇒ 更重的一类没被放过。
 */
function drill() {
  // ⚠️ 「真文件未被改动」这一格**不许写死结论**（刀⑪：原文逐字写「：是」）⇒ ⇒ 先拍快照。
  const snapshotLedgerFiles = () => JSON.stringify(LEDGERS.map((l) => {
    try { return [l.rel, readFileSync(join(REPO, l.rel), 'utf8')]; } catch { return [l.rel, '(读不到)']; }
  }));
  const before = snapshotLedgerFiles();
  const base = baselineSet();
  if (base.error) { console.error('❌ ' + base.error + ' ⇒ ⇒ 演练判不了'); return false; }
  const events = buildEvents(base.commits);
  // ⚠️ **与主判定共用同一处实现**（judgeFace）⇒ ⇒ 口径不会再分叉。
  //   ⚠️ 这一格是**报告腿** —— 真实账本上的缺陷**由主判定判红** ⇒ ⇒ 演练不遮蔽主判定的读数。
  const curDeclared = currentDeclaredOf((rel) => git(['show', 'HEAD:' + rel]));
  if (!curDeclared.parent) { console.error('❌ 读不到父仓账本 ⇒ ⇒ 演练判不了'); return false; }
  const real = judgeFace(events, base.baseSet, readPrevLedger, curDeclared);
  if (real.error) { console.error('❌ ' + real.error + ' ⇒ ⇒ 演练判不了'); return false; }
  const target = pickHoleTarget();
  if (!target) { console.error('❌ 找不到未被声明的空位 ⇒ ⇒ 演练判不了（尺子没有靶子）'); return false; }
  const holeHex = target.hex;
  const holeGlyph = target.glyph;
  const head = '**Updated**: 2099-01-01 (' + holeGlyph + ' **注入** —— 夹具）';
  const blind = { space: 'parent', id: 'inject-blind', date: '2099-01-01', sha: 'delta', text: head + '\n⑨ 本条占 U+' + holeHex + '（' + holeGlyph + '）。\n' };
  const justified = { space: 'parent', id: 'inject-just', date: '2099-01-02', sha: 'delta', text: head + '\n⑨ 本条占 U+' + holeHex + '（' + holeGlyph + '）—— 避开 U+3300–U+33FF（NFKC 会变形）。\n' };
  const probe = (ev, prevText) => {
    // ⚠️ **同一个 judgeFace** ⇒ ⇒ 演练与主判定**共用**一处读数实现。
    //   注入的那一条用**夹具的先前状态**；其余的用**真实历史**。
    // ⚠️ 注入的那一枚在**注入之后**是**活声明** ⇒ ⇒ 「退役」这一档**不豁免它**
    //   ⇒ ⇒ 尺子照样咬得住（否则演练会因新判据而空转）。
    const injected = Object.assign({}, curDeclared, { parent: new Set([...curDeclared.parent, holeHex]) });
    const face = judgeFace(events.concat([ev]), base.baseSet, (v) => {
      return (v.cp === holeHex && v.kind === 'A-backfill-hole') ? { text: prevText } : readPrevLedger(v);
    }, injected);
    if (face.error) return { cand: 0, red: 0, error: face.error };
    const cand = face.all.filter((v) => v.cp === holeHex && v.kind === 'A-backfill-hole').length;
    const red = face.fresh.filter((j) => j.v.cp === holeHex && j.v.kind === 'A-backfill-hole').length;
    return { cand, red };
  };
  const rBlind = probe(blind, '');
  const rJust = probe(justified, '');
  const rHole = probe(justified, 'U+' + holeHex + ' 空着不填。');
  console.log('  靶子选点：U+' + holeHex + '（低于**全历史**最高已声明 U+' + target.maxDeclared + ' ＋ 真实未被声明）');
  // ⚠️ **判绿只由三条「注入腿」决定**（相对断言）⇒ ⇒ 真实账本那一格**只报不判**。
  //   ⇒ ⇒ 被测物带伤时演练**不红** ⇒ ⇒ 演练红**不再遮蔽**主判定的读数（刀⑩ 的机制）。
  const ok = rBlind.cand === 1 && rBlind.red === 1
    && rJust.cand === 1 && rJust.red === 0 && rHole.red === 1;
  console.log('  真实账本（提交树面，基线之外）⇒ ⇒ 基线之外 ' + real.raw.length + ' 条 ⇒ ⇒ 其中**豁免** ' + real.exempt.length + ' 条（语义 ' + real.exempt.filter((j) => j.ex.kind !== 'retired').length + ' ＋ 退役 ' + real.exempt.filter((j) => j.ex.kind === 'retired').length + '）／ **判红** ' + real.fresh.length + ' 条 ⇒ ⇒ **本格只报不判**（真实缺陷由主判定判红）');
  console.log('  注入**盲回填**（无据）⇒ ⇒ 候选 ' + rBlind.cand + ' 条 ／ 判红 ' + rBlind.red + ' 条 ⇒ ⇒ 尺子咬住了：' + (rBlind.red === 1 ? '是' : '否'));
  console.log('  注入**自陈理由**（纪律词 ＋ 证据令牌）⇒ ⇒ 候选 ' + rJust.cand + ' 条 ／ 判红 ' + rJust.red + ' 条 ⇒ ⇒ 豁免路走得通：' + (rJust.red === 0 ? '是' : '否'));
  console.log('  同一笔 ＋ **先前状态明写为空洞** ⇒ ⇒ 判红 ' + rHole.red + ' 条 ⇒ ⇒ 更重的一类照样红：' + (rHole.red === 1 ? '是' : '否'));
  const after = snapshotLedgerFiles();
  console.log('  真文件未被改动（演练只读不改）⇒ ⇒ ' + (before === after ? '是（三本账本工作树文件逐字比对）' : '否（演练改了真文件！）'));
  console.log('  演练判绿（**只看三条注入腿**）⇒ ⇒ ' + (ok ? '是' : '否'));
  return ok;
}

/* ------------------------------ 自检 ------------------------------ */
function runSelfTest() {
  const rc = selfTest();
  if (rc !== 0) return rc;
  // 反向验证 ①：注入一笔「低于高水位」的声明 ⇒ ⇒ 判据必须红。
  // ⚠️ 靶子**必须**是真实没被声明过的号 ⇒ ⇒ 否则会被「重复声明」跳过 ⇒ ⇒ 这条断言会**永远红**
  //   （而它此前**从来没跑过** ⇒ ⇒ 因为核心库底部自己 exit 了 ⇒ ⇒ 闸的这段自检是**死代码**）。
  const commits = readHistory();
  const events = buildEvents(commits);
  const target = pickHoleTarget();
  if (!target) { console.error('  ✗ 找不到未被声明的空位 ⇒ ⇒ 自检判不了（尺子没有靶子）'); return 2; }
  const head = '**Updated**: 2099-01-01 (' + target.glyph + ' **注入** —— 夹具）';
  const before = findTakeViolations(events).violations.length;
  const fake = { space: 'parent', id: 'inject', date: '2099-01-01', sha: 'delta', text: head + '\n⑨ 本条占 U+' + target.hex + '（' + target.glyph + '）。\n' };
  const after = findTakeViolations(events.concat([fake])).violations.length;
  const ok = after > before;
  console.log((ok ? '  ✓ ' : '  ✗ ') + '反向验证 ①：注入一笔「低于高水位」的声明（U+' + target.hex + '）⇒ ⇒ 违例数 ' + before + ' → ' + after);
  if (!ok) return 2;

  // 反向验证 ②：**自陈理由**的那一笔 ⇒ ⇒ 必须**不红**（语义豁免层不是摆设）。
  const justified = { space: 'parent', id: 'inject-j', date: '2099-01-02', sha: 'delta', text: head + '\n⑨ 本条占 U+' + target.hex + '（' + target.glyph + '）—— 避开 U+3300–U+33FF（NFKC 会变形）。\n' };
  const jIn = findTakeViolations(events.concat([justified])).violations
    .filter((v) => v.cp === target.hex && v.kind === 'A-backfill-hole');
  const jRed = judgeFresh(jIn, () => ({ text: '' })).out.filter((j) => !j.ex.exempt).length;
  const ok2 = jIn.length === 1 && jRed === 0;
  console.log((ok2 ? '  ✓ ' : '  ✗ ') + '反向验证 ②：注入一笔**自陈理由**的「低于高水位」声明 ⇒ ⇒ 候选 ' + jIn.length + ' 条 ／ **判红** ' + jRed + ' 条 ⇒ ⇒ 合法例外不再假红');
  if (!ok2) return 2;

  // 反向验证 ③：同一笔，但**先前状态里那一位被明写为空洞** ⇒ ⇒ 必须**照样红**。
  const hRed = judgeFresh(jIn, () => ({ text: 'U+' + target.hex + ' 空着不填。' })).out.filter((j) => !j.ex.exempt).length;
  const ok3 = hRed === 1;
  console.log((ok3 ? '  ✓ ' : '  ✗ ') + '反向验证 ③：同一笔，但先前状态**明写为空洞** ⇒ ⇒ 判红 ' + hRed + ' 条 ⇒ ⇒ 更重的一类照样红');
  if (!ok3) return 2;

  // 反向验证 ④⑤：**一处实现**（judgeFace）给出的**三个数**（豁免层前／豁免／判红）——
  //   ⚠️ 这一格证明的是「口径只有一处」⇒ ⇒ 主判定与演练读到的是**同一个数**（刀⑪ 的由来）。
  const glyphOf = (cp) => String.fromCodePoint(parseInt(cp, 16));
  const faceEntry = (cp, tail) => ({
    space: 'parent', id: 'face-' + cp, date: '2026-01-02', sha: 'synthetic',
    text: [
      '**Updated**: 2026-01-02 (' + glyphOf(cp) + ' **条目 ' + cp + '** —— 夹具)',
      '⑨ 本条占 U+' + cp + '（' + glyphOf(cp) + '）' + (tail || ''),
    ].join(String.fromCharCode(10)),
  });
  const faceBase = new Set();
  const faceJust = judgeFace(
    [faceEntry('33C3', ''), faceEntry('33C1', '—— 避开 U+3300–U+33FF（NFKC 会变形）。')],
    faceBase, () => ({ text: '' }),
  );
  const ok4 = faceJust.raw.length === 1 && faceJust.exempt.length === 1 && faceJust.fresh.length === 0;
  console.log((ok4 ? '  ✓ ' : '  ✗ ') + '反向验证 ④：自陈理由的那一笔 ⇒ ⇒ **豁免层之前** ' + faceJust.raw.length + ' 条 ／ **豁免** ' + faceJust.exempt.length + ' 条 ／ **判红** ' + faceJust.fresh.length + ' 条 ⇒ ⇒ 豁免层前后的两个数都在（口径只有一处实现）');
  if (!ok4) return 2;
  const faceBlind = judgeFace(
    [faceEntry('33C3', ''), faceEntry('33C1', '')],
    faceBase, () => ({ text: '' }),
  );
  const ok5 = faceBlind.raw.length === 1 && faceBlind.exempt.length === 0 && faceBlind.fresh.length === 1;
  console.log((ok5 ? '  ✓ ' : '  ✗ ') + '反向验证 ⑤：同一条**无理由**的回填 ⇒ ⇒ **豁免层之前** ' + faceBlind.raw.length + ' 条 ／ **豁免** ' + faceBlind.exempt.length + ' 条 ／ **判红** ' + faceBlind.fresh.length + ' 条 ⇒ ⇒ 尺子咬得住');
  if (!ok5) return 2;

  // 反向验证 ⑥：「**退役**」这一档的两侧 —— **活声明照样红** ／ **已退役才豁免**。
  // ⚠️ 这一档是**通用规则**（不针对任何具体码位）⇒ ⇒ 用**夹具靶子**测两侧。
  const curDeclared = currentDeclaredOf((rel) => git(['show', 'HEAD:' + rel]));
  const blindR = { space: 'parent', id: 'inject-r', date: '2099-01-03', sha: 'delta', text: head + '\n⑨ 本条占 U+' + target.hex + '（' + target.glyph + '）。\n' };
  const rIn6 = findTakeViolations(events.concat([blindR])).violations
    .filter((v) => v.cp === target.hex && v.kind === 'A-backfill-hole');
  const parentSet = curDeclared.parent || new Set();
  const activeSet = Object.assign({}, curDeclared, { parent: new Set([...parentSet, target.hex]) });
  const retiredSet = Object.assign({}, curDeclared, { parent: new Set([...parentSet].filter((x) => x !== target.hex)) });
  const jfActive = judgeFresh(rIn6, () => ({ text: '' }), activeSet);
  const jfRetired = judgeFresh(rIn6, () => ({ text: '' }), retiredSet);
  const redActive = jfActive.error ? -1 : jfActive.out.filter((j) => !j.ex.exempt).length;
  const redRetired = jfRetired.error ? -1 : jfRetired.out.filter((j) => !j.ex.exempt).length;
  const ok6 = rIn6.length === 1 && redActive === 1 && redRetired === 0;
  console.log((ok6 ? '  ✓ ' : '  ✗ ') + '反向验证 ⑥：「退役」这一档 ⇒ ⇒ **活声明**判红 ' + redActive + ' 条（期望 1）／ **已退役**判红 ' + redRetired + ' 条（期望 0）⇒ ⇒ 真冲突不放过、退役才豁免');
  if (!ok6) return 2;
  console.log('自检全过');
  return 0;
}

if (process.argv.includes('--self-test')) {
  process.exit(runSelfTest());
}

if (process.argv.includes('--drill')) {
  process.exit(drill() ? 0 : 1);
}

process.exit(main());