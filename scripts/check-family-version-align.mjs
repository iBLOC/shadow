#!/usr/bin/env node
/**
 * 闸：**家族版本位对账** —— 家族各仓的版本位 ＋ v0.0.1 标签（2026-12-13）。
 * ============================================================================
 *
 * ## 它守什么（家族版本规范 §2／§3／§5／§6.3 的落点）
 *
 *   ❶ **每个自家仓的版本位 ＝ 0.0.1**
 *      · Rust 仓：根 `Cargo.toml` 的 `version` ＋ **workspace 成员包**一并看；
 *      · shadow 桌面端：`tauri.conf.json` ＋ `src-tauri/Cargo.toml` ＋ `package.json`；
 *      · shadow 移动端：`pubspec.yaml` 的 **versionName**。
 *   ❷ **每个自家仓有 `v0.0.1` 标签**，形态是 **annotated**，
 *      且 **peeled target 是该仓默认分支 HEAD 的祖先提交**（§5：版本名 ↔ 标签一一对应）。
 *
 *      ⚠️ **「祖先」而不是「＝」（2026-12-13 23:4x 用户定案）** ——
 *      标签 ＝ **发布时点**的那一个提交 ⇒ ⇒ 主线继续往前走**不该**让发布标签判红
 *      ⇒ ⇒ 合一次主线、发一次版，标签就必然不再是 HEAD ⇒ ⇒ 「＝ HEAD」这条规则
 *      **与「合主线」天然对立**（合完必红）⇒ ⇒ 放宽为祖先口径：
 *      **peeled 落在默认分支的历史里**就合法（主线往前走了也合法），
 *      **peeled 落在历史之外**才判红 ⇒ ⇒ 要发新版就**新切一枚版本号的新标签**
 *      （`v0.0.2`），旧标签留在原地当史实。
 *
 *      ⚠️ **浅克隆里「不是祖先」不可信**（2026-12-13 23:5x 实测）—— `git merge-base
 *      --is-ancestor` 在**历史被截断**的检出里会把「截断」读成「不是祖先」（退出码 1）
 *      ⇒ ⇒ 那个「红」是**假的** ⇒ ⇒ 浅克隆下改报**判不了**（不许判红）
 *      ⇒ ⇒ CI 侧配套：`git fetch --unshallow` 把历史取全 ⇒ ⇒ 那一格才是**真判**。
 *   ❸ **版本名 ↔ Android versionCode 一一对应**（0.0.1 ↔ 1，§3.1），
 *      且「**release 版不得删除用户数据**」**有闸覆盖**（没有 ⇒ ⇒ 登记缺口，判红）。
 *
 * ## 为什么这道闸**不读 §4 的快照表**
 *
 *   §6.3 登记的缺口原文是「一个仓偷偷把版本号改成 0.2.0，**没有任何东西会红**」
 *   ⇒ ⇒ 这道闸**逐个仓实读版本位、逐个仓实问 git**
 *   ⇒ ⇒ §4 那张表过期了不会让这道闸说谎（**表是账，闸是尺**）。
 *   ⇒ ⇒ 闸里**不许**写死任何读数（commit sha／tag 对象名／版本号的快照）。
 *
 * ## 读的是**哪一个提交**
 *
 *   版本位读**该仓默认分支的 HEAD**；标签读它自己 peel 出来的那个提交
 *   ⇒ ⇒ 两者之间按**祖先关系**对齐（peeled 必须是 HEAD 的祖先）
 *   ⇒ ⇒ 「版本位 ↔ 标签」这两件事不会张冠李戴（peeled 落在主线之外 ⇒ ⇒ 判红）。
 *   ⚠️ 另有一格读**工作树**（家族主检出）⇒ ⇒ 「工作树里改了但没提交」也判红。
 *
 * ## 跨仓 ⇒ ⇒ 「兄弟仓不在位」判不了（退出码 2），不是判红
 *
 *   （与 `scripts/check-legacy-residue-all.mjs` 同一口径；§6.3 明写。）
 *
 * ## 覆盖边界（**说清楚，免得被当成「全管到了」**）
 *
 *   · **管**：每个自家仓的**根包 ＋ workspace 成员包** ＋ 下面那张**显式额外包**表
 *     （§4.1 里那些**不是 workspace 成员**的家族包）＋ shadow 桌面端三处 ＋ 移动端 pubspec。
 *   · **多 manifest 形态的仓**（resonance：**仓根没有 manifest**）⇒ ⇒
 *     用 `IN_SCOPE` 里那个条目**逐个点名**要读哪几份 manifest ⇒ ⇒ 读数照样实读；
 *   · **不管（且是设计如此）**：shadow 仓里的**私件**
 *     （`benchmark/Cargo.toml`、`bench-helper-apk/tools/onnx-probe/Cargo.toml`、
 *     `shadow-desktop/e2e-tests/package.json` —— §4.1 行 7／8 明写「不在发布口径内」）；
 *     mirage 的成员包（数字人线未合主线 ⇒ ⇒ 整仓是例外）；
 *     crates.io 的占用名单（§7 已降级为**备录** ⇒ ⇒ **不是发布判据**）。
 *
 * ## 读数怎么拿（**批量 ＋ 并行** —— 不是为了快，是为了跑得完）
 *
 *   ⚠️ 逐仓逐文件 spawn git ⇒ ⇒ 一次跑要**一分钟**（Windows 上每个 git 进程都贵）
 *      ⇒ ⇒ 自检跑十遍就超时 ⇒ ⇒ 治理闸会把「跑不完」读成「闸自己坏了」。
 *   ⇒ ⇒ 治法：**一次 for-each-ref 拿全 refs（含标签与 origin/HEAD 的 symref）**
 *      ＋ **一次 cat-file --batch 拿全清单文件** ＋ **各仓并发**。
 *      ⇒ ⇒ 一次跑落到**几秒**。
 *
 * ## 用法
 *
 *   node scripts/check-family-version-align.mjs
 *   node scripts/check-family-version-align.mjs --self-test
 *   node scripts/check-family-version-align.mjs --json
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（判不了 ≠ 没问题）。
 */

import {
  existsSync, readFileSync, readdirSync,
  mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, basename, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';

const SELF = fileURLToPath(import.meta.url);
const LINE = '='.repeat(72);

/** **家族版本名口径**（§2）：起点 0.0.1，此后每发一版递增。 */
const FAMILY_VERSION = '0.0.1';
/** **家族标签口径**（§5）：版本名 0.0.1 ↔ 标签 v0.0.1。 */
const FAMILY_TAG = 'v0.0.1';
/** **起步对应关系**（§3.1）：0.0.1 ↔ versionCode 1。 */
const START_VERSION_CODE = 1;

/**
 * **自家仓清单（14 个）** —— 家族版本口径管到的全部仓。
 *
 * ⚠️ **这里放的是「仓」不是「读数」** ⇒ ⇒ 版本号、标签对象名、commit sha
 *    **一个字都不许写在这里** ⇒ ⇒ 全部实读。
 */
const IN_SCOPE = [
  { dir: 'shadow', label: 'shadow（桌面端 ＋ 移动端）', kind: 'shadow' },
  { dir: 'neuron', label: 'neuron', kind: 'rust' },
  { dir: 'synapse', label: 'synapse', kind: 'rust' },
  { dir: 'encephalon', label: '大脑仓 encephalon', kind: 'rust' },
  { dir: 'ziti-rust', label: 'ziti-rust', kind: 'rust' },
  { dir: 'hippocampus', label: '海马体 hippocampus', kind: 'rust' },
  { dir: 'diencephalon', label: '间脑 diencephalon', kind: 'rust' },
  { dir: 'prefrontal', label: '前额叶 prefrontal', kind: 'rust' },
  { dir: 'occipital', label: '枕叶 occipital', kind: 'rust' },
  { dir: 'parietal', label: '顶叶 parietal', kind: 'rust' },
  { dir: 'temporal', label: '颞叶 temporal', kind: 'rust' },
  { dir: 'amygdala', label: '杏仁核 amygdala', kind: 'rust' },
  { dir: 'hengjian', label: '恒剑 hengjian', kind: 'rust' },
  {
    dir: 'resonance',
    label: 'resonance（引擎＋服务端＋桌面端＋前端）',
    kind: 'multi-manifest',
    // ⚠ **resonance 仓根没有 manifest**（根目录零 Cargo.toml／零 package.json）
    //    ⇒ ⇒ 「根包 ＋ workspace 成员包」那一档**够不着它** ⇒ ⇒ **六处逐个点名**。
    // ⚠ **写死的是路径**（不是读数）⇒ ⇒ 版本位照样实读。
    manifests: [
      { path: 'engine/Cargo.toml', label: '引擎 crate（resonance-engine）', type: 'cargo' },
      { path: 'server/Cargo.toml', label: '服务端 crate（server）', type: 'cargo' },
      { path: 'resonance-desktop/src-tauri/Cargo.toml', label: '桌面端 Rust 包（resonance-desktop）', type: 'cargo' },
      { path: 'resonance-desktop/src-tauri/tauri.conf.json', label: '桌面端 Tauri 应用版本（tauri.conf.json）', type: 'json' },
      { path: 'resonance-desktop/package.json', label: '桌面端 npm 包（resonance-desktop）', type: 'json' },
      { path: 'web/package.json', label: '前端 npm 包（@resonance/frontend）', type: 'json' },
    ],
  },
];

/**
 * **例外仓清单** —— **不纳入**家族版本口径，但**必须写明为什么**。
 *
 * ⚠️ **例外不是免检** ⇒ ⇒ 每条都带一个**可核的前提**（`expect`）：
 *    前提变了 ⇒ ⇒ 判红 ⇒ ⇒ 「要么恢复原状，要么把它移进纳入清单」
 *    ⇒ ⇒ **清单不许过期**（这一族跟 `scripts/client-endpoint-map.txt` 同一纪律）。
 */
const EXCEPTIONS = [
  {
    dir: 'mcp-wasm',
    reason: '大脑功能 —— 用户 2026-12-13 定：**不切家族标签**（不纳入家族发布口径）；⚠ **2026-12-23 实测订正**：它**已有远端且已推远端**（origin ＝ https://github.com/iBLOC/mcp-wasm.git，默认分支 main）⇒ ⇒ 前提改成「**有远端，但远端地址与最新推送 sha 必须如实标注**」（登记面 ＝ scripts/lib/family-exception-remotes.json）',
    expect: 'remote-declared-no-tag',
  },
  {
    dir: 'mirage',
    reason: '数字人线**未合主线** —— 不纳入家族版本口径（不切家族标签）',
    expect: 'no-tag',
  },
  {
    dir: 'lance-graph',
    reason: '**第三方谱系**（随上游 lance 14 走 0.5.x）—— §2 明令不归一',
    expect: 'not-normalized',
  },
  {
    dir: 'agent-memory-benchmark',
    reason: '第三方／基准工具仓 —— 不在家族发布口径内',
    expect: 'no-tag',
  },
  {
    dir: 'ibloc-hr-agent',
    reason: '工具仓（HR 线）—— 不在家族发布口径内',
    expect: 'no-tag',
  },
  {
    dir: 'ibloc-hr-tools',
    reason: '工具仓（HR 线）—— ⚠ **origin 指向 `gitee.com`，不是 GitHub 地址** ⇒ ⇒ 「家族分发走 GitHub 地址」这格**对它不成立**',
    expect: 'no-tag',
  },
  {
    dir: 'hippo-base',
    reason: 'hippocampus 仓的 **linked worktree** —— 同一仓不重复计',
    expect: 'worktree-of',
    of: 'hippocampus',
  },
  {
    dir: 'hippo-iso',
    reason: 'hippocampus 仓的 **linked worktree** —— 同一仓不重复计',
    expect: 'worktree-of',
    of: 'hippocampus',
  },
  {
    dir: 'synapse-wip',
    reason: 'synapse 仓的 **linked worktree** —— 同一仓不重复计',
    expect: 'worktree-of',
    of: 'synapse',
  },
  {
    dir: 'bench-tools',
    reason: '工具仓（**且不是 git 仓**）—— 不在家族发布口径内',
    expect: 'not-a-repo',
  },
  {
    dir: 'synapse-wt-android-tls-20261213',
    reason: '临时工作副本（**且不是 git 仓**）—— 不在家族发布口径内',
    expect: 'not-a-repo',
  },
];

/**
 * **显式额外包** —— §4.1 列的家族包里，有两个**不是 workspace 成员**
 * （所以「成员包一并看」那一档够不着它们）⇒ ⇒ 在这里**逐个点名**。
 *
 * ⚠️ 写死的是**路径**（不是读数）⇒ ⇒ 版本位照样实读。
 */
const EXTRA_PACKAGES = [
  {
    repo: 'synapse',
    path: 'templates/agent/Cargo.toml',
    label: '成员包 my-agent（synapse/templates/agent）',
  },
  {
    repo: 'prefrontal',
    path: 'agents/github_search/Cargo.toml',
    label: '成员包 github-search-agent（prefrontal/agents/github_search）',
  },
  {
    repo: 'neuron',
    path: 'tools/acestep-candle-probe/Cargo.toml',
    label: '成员包 acestep-candle-probe（neuron/tools/）',
  },
  {
    repo: 'neuron',
    path: 'tools/acestep-candle-runner/Cargo.toml',
    label: '成员包 acestep-candle-runner（neuron/tools/）',
  },
];

/** **守「release 版不得删除用户数据」的那道闸**（在 shadow 仓内）。 */
const DATA_SAFETY_GATE = 'scripts/check-desktop-installer-data-safety.mjs';
/** 那道闸必须真的**碰到**的那几处（只查文件在位＝「有闸但没守」＝ 假绿）。 */
const DATA_SAFETY_MARKERS = [
  { re: /data_root/, what: '数据根走用户级目录（不在安装目录里）' },
  { re: /PREUNINSTALL/, what: '删除动作挂在守卫后面（升级／静默模式删不掉）' },
  { re: /publishedVersionCode/, what: '发布地板的基数（已正式发布过的最大 versionCode）' },
  { re: /minReleaseVersionCode/, what: '发布地板（release 任务的硬断言）' },
];

let failed = 0;
let checks = 0;
const cannotJudge = [];
const records = [];

// ── 判据输出 ────────────────────────────────────────────────────────────
/**
 * **例外仓的「远端如实标注」登记面** —— 例外仓**可以有**远端，但远端地址与最新推送 sha
 *   **必须如实标注**（这个文件就是那块登记面）。
 */
const EXCEPTION_REMOTES_FILE = 'scripts/lib/family-exception-remotes.json';

/**
 * **登记面在哪儿** —— 三处挨个找，第一个在位的就是它：
 *   ① `--exception-remotes=<path>`（显式指定）；② shadow 仓根下的 `scripts/lib/family-exception-remotes.json`；
 *   ③ 闸脚本自己旁边的 `lib/family-exception-remotes.json`（**同一个仓的另一个副本** ⇒ ⇒ 在隔离工作树里跑闸也不会读错面）。
 * ⚠️ **为什么登记面不在闸里** —— 闸里**不许写死任何读数**（sha／标签对象名／版本号快照）
 *    ⇒ ⇒ 登记面是**另一个文件** ⇒ ⇒ 闸只**实读 ＋ 比对**，登记过期就判红。
 */
function resolveExceptionRemotesPath(shadowRoot) {
  const explicit = argValue('exception-remotes');
  if (explicit) return resolve(explicit);
  if (shadowRoot) {
    const inShadow = join(shadowRoot, EXCEPTION_REMOTES_FILE.split('/').join(sep));
    if (existsSync(inShadow)) return inShadow;
  }
  const beside = join(dirname(SELF), 'lib', 'family-exception-remotes.json');
  if (existsSync(beside)) return beside;
  return null;
}

/**
 * **读登记面** —— 读不到（不在位／JSON 坏了）⇒ ⇒ status 'missing'
 *    ⇒ ⇒ 那一格**判不了**（退出码 2），**不许**拿半张表凑绿，也**不许**当成「没登记」。
 */
function loadExceptionRemotes(shadowRoot) {
  const p = resolveExceptionRemotesPath(shadowRoot);
  if (!p) return { status: 'missing', data: null, path: null };
  try {
    const j = JSON.parse(readFileSync(p, 'utf8'));
    if (!j || typeof j !== 'object' || Array.isArray(j)) return { status: 'missing', data: null, path: p };
    return { status: 'ok', data: j, path: p };
  } catch (e) {
    return { status: 'missing', data: null, path: p };
  }
}
function judge(ok, okMsg, badMsg, section) {
  checks += 1;
  records.push({ section: section || '', ok: !!ok, msg: ok ? okMsg : badMsg });
  if (ok) {
    console.log('  ✓ ' + okMsg);
  } else {
    console.error('  ✗ ' + badMsg);
    failed += 1;
  }
}

/**
 * **判不了** —— 输入不在位 ⇒ ⇒ **不判红**（退出码 2）。
 * ⚠️ 「没验成」与「验过了没问题」是两格 ⇒ ⇒ 折成一格就是「失败长得像成功」。
 */
function cannotJudgeOne(what, reason) {
  cannotJudge.push(what + '：' + reason);
  records.push({ section: 'cannot-judge', ok: false, msg: what + '：' + reason });
  console.warn('  ! ' + what + ' ⇒ ⇒ **判不了**（' + reason + '）—— 不是「没问题」。');
}

// ── 参数与根定位 ────────────────────────────────────────────────────────
function argValue(name) {
  const hit = process.argv.slice(2).find((a) => a.startsWith('--' + name + '='));
  return hit ? hit.slice(name.length + 3) : null;
}

const SELF_TEST = process.argv.includes('--self-test');
const JSON_OUT = process.argv.includes('--json');

/**
 * **shadow 仓根** —— 往上找那个**名字叫 shadow 且带 scripts/** 的祖先。
 *
 * ⚠️ **为什么不能直接用「脚本所在目录的父目录」**：闸住在隔离工作树里
 *    （`shadow/.worktrees/<分支>/scripts/`）⇒ ⇒ 那样会算成
 *    `shadow/.worktrees` ⇒ ⇒ **家族根就找错了** ⇒ ⇒ 全部仓都「不在位」。
 */
function locateShadowRoot() {
  if (argValue('shadow-root')) return resolve(argValue('shadow-root'));
  let dir = dirname(SELF);
  for (let i = 0; i < 10; i++) {
    if (basename(dir) === 'shadow' && existsSync(join(dir, 'scripts'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/** **家族根** ＝ shadow 仓根的上一级（兄弟仓都在那一层）。 */
function locateFamilyRoot(shadowRoot) {
  if (argValue('family-root')) return resolve(argValue('family-root'));
  if (!shadowRoot) return null;
  return dirname(shadowRoot);
}

// ── git 实读（**批量 ＋ 并行**）──────────────────────────────────────────
/** **跑一条 git**（异步；失败 ⇒ ⇒ null，不许拿默认值凑绿）。 */
function gitRun(dir, args) {
  return new Promise((done) => {
    const child = spawn('git', ['-C', dir, ...args], { windowsHide: true });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => done({ status: null, stdout: '', stderr: String(e) }));
    child.on('close', (code) => done({ status: code, stdout: out, stderr: err }));
  });
}

async function gitOut(dir, args) {
  const r = await gitRun(dir, args);
  if (r.status !== 0) return null;
  return String(r.stdout || '').trim();
}

/**
 * **祖先判定** —— `git merge-base --is-ancestor A B`：
 *   退出码 **0** ＝ A 是 B 的祖先（**含 A ＝ B**）；**1** ＝ 不是；
 *   其它退出码 ＝ **判不了**（不许当「不是」用）。
 *
 * ⚠️ **为什么不用「peeled ＝ HEAD」**：那条规则与「合主线」天然对立
 *    （合一次主线标签就必然不再是 HEAD ⇒ ⇒ 闸必红）⇒ ⇒ 放宽为祖先口径。
 */
async function isAncestor(dir, ancestor, descendant) {
  const r = await gitRun(dir, ['merge-base', '--is-ancestor', ancestor, descendant]);
  if (r.status === 0) return true;
  if (r.status === 1) return false;
  return null;
}

/**
 * **一次 cat-file --batch 拿多个文件**（每个仓的清单文件一次读完）。
 *
 * ⚠️ **输入必须逐字是 LF** ⇒ ⇒ Windows 上用 PowerShell 管道会把它改成 CRLF
 *    ⇒ ⇒ git 会把路径读成「带一个 
」⇒ ⇒ **全部 missing**（踩过）
 *    ⇒ ⇒ 这里自己往 stdin 写 `\n`。
 */
async function catFileBatch(dir, ref, paths) {
  const out = new Map();
  if (!paths.length) return out;
  const r = await new Promise((done) => {
    const child = spawn('git', ['-C', dir, 'cat-file', '--batch'], { windowsHide: true });
    const bufs = [];
    child.stdout.on('data', (d) => { bufs.push(d); });
    child.stderr.on('data', (d) => { bufs.push(d); });
    child.on('error', (e) => done({ status: null, buf: Buffer.concat(bufs) }));
    child.on('close', (code) => done({ status: code, buf: Buffer.concat(bufs) }));
    child.stdin.write(paths.map((p) => ref + ':' + p).join('\n') + '\n');
    child.stdin.end();
  });
  // ⚠️ **必须按字节切** ⇒ ⇒ 拼成字符串再切会**错位**：
  //    UTF-8 多字节字符（中文注释）在 JS 字符串里占 1 个码元、字节上是 2～3 个
  //    ⇒ ⇒ 第一个中文文件之后的偏移全错 ⇒ ⇒ 后面的文件全被读成「missing」。
  let pos = 0;
  for (const p of paths) {
    const nl = r.buf.indexOf(10, pos);
    if (nl < 0) { out.set(p, null); continue; }
    const header = r.buf.slice(pos, nl).toString('utf8').trim();
    if (header.endsWith(' missing')) { out.set(p, null); pos = nl + 1; continue; }
    const size = Number(header.split(' ')[2]);
    if (!Number.isFinite(size)) { out.set(p, null); pos = nl + 1; continue; }
    out.set(p, r.buf.slice(nl + 1, nl + 1 + size).toString('utf8'));
    pos = nl + 1 + size + 1; // 内容后面还有一个换行
  }
  return out;
}

/**
 * **一个仓的事实** —— 全部实读，不许用默认值。
 */
async function repoFacts(dir) {
  const facts = { isRepo: false, defaultBranch: null, localHead: null, originHead: null };
  if (!existsSync(join(dir, '.git'))) return facts;
  facts.isRepo = true;

  const [refsOut, remotesOut] = await Promise.all([
    gitOut(dir, [
      'for-each-ref',
      '--format=%(refname)%09%(objecttype)%09%(objectname)%09%(*objectname)%09%(symref)',
      'refs/heads', 'refs/remotes', 'refs/tags/' + FAMILY_TAG,
    ]),
    gitOut(dir, ['config', '--get-regexp', '^remote\\.']),
  ]);

  const refs = new Map();
  if (refsOut) {
    for (const line of refsOut.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parts = line.split('\t');
      // ⚠️ **最后一行的空字段会被整体 trim 掉** ⇒ ⇒ 不能死等 5 段（少一段也要认）。
      refs.set(parts[0], {
        type: parts[1] || '',
        object: parts[2] || '',
        peeled: parts[3] || '',
        symref: parts[4] || '',
      });
    }
  }

  // 默认分支：origin/HEAD 的 symref → 本地 main/master → 唯一的远端分支 → 唯一的本地分支。
  const originHead = refs.get('refs/remotes/origin/HEAD');
  if (originHead && originHead.symref) {
    facts.defaultBranch = originHead.symref.replace(/^refs\/remotes\/origin\//, '');
  }
  if (!facts.defaultBranch) {
    for (const cand of ['main', 'master']) {
      if (refs.has('refs/heads/' + cand)) { facts.defaultBranch = cand; break; }
    }
  }
  if (!facts.defaultBranch) {
    const remoteBranches = [...refs.keys()]
      .filter((k) => k.startsWith('refs/remotes/origin/') && !k.endsWith('/HEAD'));
    if (remoteBranches.length === 1) {
      facts.defaultBranch = remoteBranches[0].replace('refs/remotes/origin/', '');
    }
  }
  if (!facts.defaultBranch) {
    const localBranches = [...refs.keys()].filter((k) => k.startsWith('refs/heads/'));
    if (localBranches.length === 1) {
      facts.defaultBranch = localBranches[0].replace('refs/heads/', '');
    }
  }

  if (facts.defaultBranch) {
    const local = refs.get('refs/heads/' + facts.defaultBranch);
    const origin = refs.get('refs/remotes/origin/' + facts.defaultBranch);
    facts.localHead = local ? local.object : null;
    facts.originHead = origin ? origin.object : null;
    // ⚠️ **读哪一个 ref**：本地有该分支的 ref 就读本地（那是「这个仓的 HEAD」），
    //    本地没有（CI 的 PR 检出只有 merge ref）⇒ ⇒ 读远端追踪 ref ⇒ ⇒ **不许猜**。
    facts.branchRef = facts.localHead
      ? 'refs/heads/' + facts.defaultBranch
      : (facts.originHead ? 'refs/remotes/origin/' + facts.defaultBranch : null);
    facts.branchHead = facts.localHead || facts.originHead;
    facts.branchHeadFrom = facts.localHead
      ? '本地 ' + facts.defaultBranch
      : (facts.originHead ? 'origin/' + facts.defaultBranch : '(读不到)');
  }

  // 标签：objecttype ＝ tag ⇒ annotated；\*objectname ＝ peeled 的那个提交。
  const tag = refs.get('refs/tags/' + FAMILY_TAG);
  if (tag) {
    facts.tagExists = true;
    facts.tagType = tag.type;
    facts.tagObject = tag.object;
    facts.tagPeeled = tag.peeled || tag.object;
  }

  // ⚠️ **祖先口径**（2026-12-13 23:4x 用户定案）：标签 ＝ 发布时点的提交
  //    ⇒ ⇒ 主线继续往前走**不该**让发布标签判红 ⇒ ⇒ 判「peeled 是默认分支 HEAD 的祖先」。
  // ⚠️ **相等即祖先**（一个提交是它自己的祖先）⇒ ⇒ 相同就**不用**再 spawn 一次
  //    git merge-base --is-ancestor ⇒ ⇒ 每个仓省两次进程启动
  //    ⇒ ⇒ 自检要跑 12 遍闸 ⇒ ⇒ 这个省法很值钱（实测每仓省 2 次 spawn）。
  if (facts.tagPeeled && facts.branchHead) {
    facts.peeledInBranch = facts.tagPeeled === facts.branchHead
      ? true
      : await isAncestor(dir, facts.tagPeeled, facts.branchHead);
  }
  if (facts.tagPeeled && facts.originHead) {
    facts.peeledInOrigin = facts.tagPeeled === facts.originHead
      ? true
      : await isAncestor(dir, facts.tagPeeled, facts.originHead);
  }

  // 远端（一次 config --get-regexp 拿全）。
  const remoteNames = new Set();
  let originUrl = null;
  if (remotesOut) {
    for (const line of remotesOut.split(/\r?\n/)) {
      const m = line.match(/^remote\.([^.]+)\.(url|fetch)\s+(.*)$/);
      if (!m) continue;
      remoteNames.add(m[1]);
      if (m[1] === 'origin' && m[2] === 'url') originUrl = m[3].trim();
    }
  }
  facts.remotes = [...remoteNames].join(',');
  facts.remoteUrl = originUrl;

  // ⚠️ **浅克隆**（CI 上 actions/checkout 默认 depth 1）⇒ ⇒ **标签不在本地**
  //    ⇒ ⇒ 「标签没取下来」≠「标签不存在」⇒ ⇒ 那一格要报**判不了**，不是判红。
  // ⚠️ **问 git 自己**（不是看 `.git/shallow` 文件在不在）⇒ ⇒ linked worktree 里
  //    `.git` 是**文件**不是目录 ⇒ ⇒ 看文件会误判成「不是浅克隆」
  //    ⇒ ⇒ 那会让浅克隆的**假红**溜过去。
  facts.shallow = (await gitOut(dir, ['rev-parse', '--is-shallow-repository'])) === 'true'
    || existsSync(join(dir, '.git', 'shallow'));
  return facts;
}

// ── 清单文件解析 ────────────────────────────────────────────────────────
/**
 * **极小的 TOML 读法** —— 只读这道闸要的那几格（不引第三方依赖）。
 * ⚠️ 只认「节名 → 键 → 值」⇒ ⇒ 别的形状读不出来时**报判不了**，不猜。
 */
function parseTomlSections(text) {
  const sections = {};
  let cur = '';
  let pendingKey = null;
  let pendingVal = '';
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (pendingKey !== null) {
      pendingVal += ' ' + line;
      if (pendingVal.includes(']')) {
        sections[cur] = sections[cur] || {};
        sections[cur][pendingKey] = pendingVal;
        pendingKey = null;
        pendingVal = '';
      }
      continue;
    }
    if (!line || line.startsWith('#')) continue;
    // ⚠️ **[[bin]] 这种「表数组」头也要认** ⇒ ⇒ 否则它的键会**漏回上一个节**
    //    （漏回 [package] ⇒ ⇒ 包名被 [[bin]] 的 name 覆盖 ⇒ ⇒ 读数张冠李戴）。
    const h = line.match(/^\[\[?([^\]]+)\]\]?$/);
    if (h) {
      cur = h[1].trim();
      sections[cur] = sections[cur] || {};
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_.\-"]+)\s*=\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1].trim();
    const val = kv[2].trim();
    if (val.startsWith('[') && !val.includes(']')) {
      pendingKey = key;
      pendingVal = val;
      continue;
    }
    sections[cur] = sections[cur] || {};
    sections[cur][key] = val;
  }
  return sections;
}

function strVal(v) {
  if (typeof v !== 'string') return null;
  const m = v.match(/^"([^"]*)"/);
  return m ? m[1] : null;
}

function arrVal(v) {
  if (typeof v !== 'string') return [];
  if (!v.startsWith('[')) return [];
  const out = [];
  const re = /"([^"]*)"/g;
  let x;
  while ((x = re.exec(v)) !== null) out.push(x[1]);
  return out;
}

/** **读一个 Cargo 清单的版本位**（显式值 ＋ 继承值都认）。 */
function cargoVersionOf(text) {
  const secs = parseTomlSections(text);
  const pkg = secs['package'] || {};
  const wsPkg = secs['workspace.package'] || {};
  const wsVersion = strVal(wsPkg.version);
  if (pkg.version !== undefined) {
    return { version: strVal(pkg.version), inherited: false, name: strVal(pkg.name), wsVersion, secs };
  }
  if (pkg['version.workspace'] === 'true') {
    return { version: wsVersion, inherited: true, name: strVal(pkg.name), wsVersion, secs };
  }
  return { version: null, inherited: false, name: strVal(pkg.name), wsVersion, secs };
}

/**
 * **展开 workspace 成员里的 glob**（例：`members = ["crates/*"]`）。
 * ⚠️ 读不出来 ⇒ ⇒ null（判不了），不许当成「没有成员」。
 */
async function expandMember(repoDir, ref, pattern) {
  if (!pattern.includes('*')) return [pattern];
  const star = pattern.indexOf('*');
  const prefix = pattern.slice(0, star);
  const suffix = pattern.slice(star + 1);
  const dir = prefix.replace(/\/$/, '');
  const listing = await gitOut(repoDir, ['ls-tree', '--name-only', ref + ':' + dir]);
  if (listing === null) return null;
  const out = [];
  for (const e of listing.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
    if (suffix && !e.endsWith(suffix)) continue;
    out.push(dir + '/' + e);
  }
  return out;
}

/**
 * **Rust 仓的版本位**（根包 ＋ workspace 成员包）。
 * @returns {Promise<{packages: Array, notes: Array, missing: string|null}>}
 */
async function readRustVersions(repoDir, ref, repoName) {
  const out = { packages: [], notes: [], missing: null };
  const rootText = (await catFileBatch(repoDir, ref, ['Cargo.toml'])).get('Cargo.toml');
  if (rootText === null || rootText === undefined) {
    out.missing = 'Cargo.toml';
    return out;
  }
  const root = cargoVersionOf(rootText);
  const secs = root.secs;
  const ws = secs['workspace'] || {};

  if (root.version !== null) {
    out.packages.push({
      path: 'Cargo.toml',
      label: root.inherited ? '根包（继承 workspace.package）' : '根包',
      version: root.version,
      raw: root.version,
    });
  } else if (root.wsVersion !== null) {
    // 纯虚拟 workspace：根不是包，仓的版本位＝ [workspace.package].version。
    out.packages.push({
      path: 'Cargo.toml',
      label: '根清单 [workspace.package]（虚拟 workspace）',
      version: root.wsVersion,
      raw: root.wsVersion,
    });
  } else {
    out.notes.push('根 Cargo.toml 里读不到版本位（既无 [package].version，也无 [workspace.package].version）');
  }

  const members = arrVal(ws.members || '');
  const memberPaths = [];
  for (const m of members) {
    if (m.startsWith('..')) {
      out.notes.push('成员 ' + m + ' 是**跨仓**成员 ⇒ ⇒ 由那个仓自己判（这里不重复计）');
      continue;
    }
    const expanded = await expandMember(repoDir, ref, m);
    if (expanded === null) {
      out.notes.push('成员 ' + m + ' 展开不出来（读不到 ref 里的目录）');
      continue;
    }
    memberPaths.push(...expanded);
  }

  // §4.1 里那几个**不是 workspace 成员**的家族包（显式点名）⇒ ⇒ 一并读。
  const extras = EXTRA_PACKAGES.filter((x) => x.repo === repoName);

  // **一次 cat-file --batch 读完所有成员清单**（不是一个成员一次 git）。
  const batch = await catFileBatch(
    repoDir,
    ref,
    memberPaths.map((p) => p + '/Cargo.toml').concat(extras.map((x) => x.path)),
  );
  for (const x of extras) {
    const text = batch.get(x.path);
    if (text === null || text === undefined) {
      out.notes.push('额外包 ' + x.path + ' 读不到');
      continue;
    }
    const mv = cargoVersionOf(text);
    out.packages.push({
      path: x.path,
      label: x.label,
      version: mv.version,
      raw: mv.version,
    });
  }
  for (const p of memberPaths) {
    const text = batch.get(p + '/Cargo.toml');
    if (text === null || text === undefined) {
      out.notes.push('成员包 ' + p + ' 的 Cargo.toml 读不到');
      continue;
    }
    const mv = cargoVersionOf(text);
    // ⚠️ 成员包写 `version.workspace = true` ⇒ ⇒ 继承**根**清单的 [workspace.package].version
    const memberVersion = mv.version === null && mv.inherited ? root.wsVersion : mv.version;
    out.packages.push({
      path: p + '/Cargo.toml',
      label: '成员包 ' + (mv.name || p),
      version: memberVersion,
      raw: memberVersion,
      inherited: mv.inherited,
    });
  }
  return out;
}

/**
 * **shadow 仓的版本位**（桌面端三处 ＋ 移动端 pubspec）。
 * ⚠️ 移动端 pubspec 的 `version: 0.0.1+1` ⇒ ⇒ **版本名 0.0.1** ＋ **build 号 1**
 *    （build 号就是 Android 的 versionCode ⇒ ⇒ §3.1 的「0.0.1 ↔ 1」）。
 */
async function readShadowVersions(repoDir, ref) {
  const out = { packages: [], notes: [], missing: null, mobile: null, gradle: null };
  const paths = [
    'shadow-desktop/src-tauri/tauri.conf.json',
    'shadow-desktop/src-tauri/Cargo.toml',
    'shadow-desktop/package.json',
    'shadow-mobile/pubspec.yaml',
    'shadow-mobile/android/app/build.gradle.kts',
  ];
  const batch = await catFileBatch(repoDir, ref, paths);

  const tauri = batch.get(paths[0]);
  if (tauri === null || tauri === undefined) {
    out.missing = paths[0];
    return out;
  }
  let tauriVersion = null;
  try {
    tauriVersion = JSON.parse(tauri).version || null;
  } catch (e) {
    out.notes.push('tauri.conf.json 解析不了：' + e.message);
  }
  out.packages.push({
    path: paths[0],
    label: '桌面端 Tauri 应用版本（tauri.conf.json）',
    version: tauriVersion,
    raw: tauriVersion,
  });

  const desktopCargo = batch.get(paths[1]);
  if (desktopCargo === null || desktopCargo === undefined) {
    out.notes.push(paths[1] + ' 读不到');
  } else {
    const cv = cargoVersionOf(desktopCargo);
    out.packages.push({
      path: paths[1],
      label: '桌面端 Rust 包（src-tauri/Cargo.toml）',
      version: cv.version,
      raw: cv.version,
    });
  }

  const pkgJson = batch.get(paths[2]);
  if (pkgJson === null || pkgJson === undefined) {
    out.notes.push(paths[2] + ' 读不到');
  } else {
    let v = null;
    try {
      v = JSON.parse(pkgJson).version || null;
    } catch (e) {
      out.notes.push('package.json 解析不了：' + e.message);
    }
    out.packages.push({
      path: paths[2],
      label: '桌面端 npm 包（package.json）',
      version: v,
      raw: v,
    });
  }

  const pub = batch.get(paths[3]);
  if (pub === null || pub === undefined) {
    out.notes.push(paths[3] + ' 读不到');
  } else {
    const m = pub.match(/^version:\s*(\S+)\s*$/m);
    const raw = m ? m[1] : null;
    const plus = raw ? raw.indexOf('+') : -1;
    const name = raw === null ? null : (plus >= 0 ? raw.slice(0, plus) : raw);
    const build = raw !== null && plus >= 0 ? raw.slice(plus + 1) : null;
    out.mobile = { raw, versionName: name, build: build === null ? null : Number(build) };
    out.packages.push({
      path: paths[3],
      label: '移动端版本名（pubspec.yaml 的 versionName）',
      version: name,
      raw,
    });
  }

  const gradle = batch.get(paths[4]);
  if (gradle === null || gradle === undefined) {
    out.notes.push(paths[4] + ' 读不到');
  } else {
    const min = gradle.match(/val\s+minVersionCode\s*=\s*(\d+)/);
    const pubd = gradle.match(/val\s+publishedVersionCode\s*=\s*(\d+)/);
    const rel = gradle.match(/val\s+minReleaseVersionCode\s*=\s*publishedVersionCode\s*\+\s*(\d+)/);
    const relNum = gradle.match(/val\s+minReleaseVersionCode\s*=\s*(\d+)/);
    out.gradle = {
      minVersionCode: min ? Number(min[1]) : null,
      publishedVersionCode: pubd ? Number(pubd[1]) : null,
      minReleaseVersionCode: rel ? Number(pubd ? pubd[1] : 0) + Number(rel[1]) : (relNum ? Number(relNum[1]) : null),
      minReleaseIsFormula: !!rel,
      text: gradle,
    };
  }
  return out;
}

/**
 * **多 manifest 形态的仓的版本位**（resonance：**仓根没有 manifest** ⇒ ⇒
 * 「根包 ＋ workspace 成员包」那一档够不着它 ⇒ ⇒ 逐个点名要读哪几份）。
 *
 * ⚠️ **写死的是路径**（不是读数）⇒ ⇒ 版本号照样实读。
 * ⚠️ **每一份都点名了类型**（`cargo` 读 `[package].version`／`json` 读 `version` 字段）
 *    ⇒ ⇒ 桌面端 tauri.conf.json 那种「不是 Cargo 也不是 npm」的形状也读得到。
 */
async function readMultiManifestVersions(repoDir, ref, manifests) {
  const out = { packages: [], notes: [], missing: null, mobile: null, gradle: null };
  if (!manifests || !manifests.length) {
    out.missing = '(清单为空)';
    return out;
  }
  const batch = await catFileBatch(repoDir, ref, manifests.map((m) => m.path));
  for (const m of manifests) {
    const text = batch.get(m.path);
    if (text === null || text === undefined) {
      out.missing = m.path;
      continue;
    }
    let version = null;
    if (m.type === 'json') {
      try {
        version = JSON.parse(text).version || null;
      } catch (e) {
        out.notes.push(m.path + ' 解析不了：' + e.message);
      }
    } else {
      version = cargoVersionOf(text).version;
    }
    out.packages.push({
      path: m.path,
      label: m.label,
      version: version,
      raw: version,
    });
  }
  return out;
}

/** **工作树里那个文件的版本位**（用于「工作树 ↔ 默认分支」那一格）。 */
function workTreeVersion(familyRoot, repoDirName, entry) {
  const p = join(familyRoot, repoDirName, entry.path.split('/').join(sep));
  if (!existsSync(p)) return null;
  const text = readFileSync(p, 'utf8');
  if (entry.path.endsWith('.json')) {
    try {
      return JSON.parse(text).version || null;
    } catch (e) {
      return null;
    }
  }
  if (entry.path.endsWith('pubspec.yaml')) {
    const m = text.match(/^version:\s*(\S+)\s*$/m);
    return m ? m[1] : null;
  }
  return cargoVersionOf(text).version;
}

// ── 自检入口（**必须**在判据之前：自检要跑自己的子进程）──────────────────
if (SELF_TEST) await selfTest();

// ── 定位根 ──────────────────────────────────────────────────────────────
const shadowRoot = locateShadowRoot();
const familyRoot = locateFamilyRoot(shadowRoot);

console.log(LINE);
console.log('家族版本位对账 —— 版本位 ＋ v0.0.1 标签 ＋ Android 两格地板');
console.log(LINE);
console.log('家族根：' + (familyRoot || '（**找不到** ⇒ ⇒ 判不了）'));
console.log('shadow 仓：' + (shadowRoot || '（**找不到** ⇒ ⇒ 判不了）'));
console.log('');

if (!familyRoot || !existsSync(familyRoot)) {
  cannotJudgeOne('家族根', '目录不在位：' + (familyRoot || '(null)'));
  console.log('');
  console.log(LINE);
  console.warn('判不了：家族根不在位 ⇒ ⇒ 这一格**没验成**（不是「没问题」）。');
  console.log(LINE);
  process.exit(2);
}

// ── A. 清单覆盖率 ───────────────────────────────────────────────────────
console.log('▶ A. 清单覆盖率（家族根下每个顶层目录都得有归属）');
console.log('');

const topDirs = readdirSync(familyRoot, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
  .map((d) => d.name)
  .sort();

const inScopeDirs = new Set(IN_SCOPE.map((r) => r.dir));
const exceptionDirs = new Set(EXCEPTIONS.map((r) => r.dir));
const unclassified = topDirs.filter((d) => !inScopeDirs.has(d) && !exceptionDirs.has(d));

judge(
  unclassified.length === 0,
  '家族根下 ' + topDirs.length + ' 个顶层目录都有归属（纳入 ' + IN_SCOPE.length + ' ／ 例外 ' + EXCEPTIONS.length + '）',
  '这 ' + unclassified.length + ' 个目录没进清单：' + unclassified.join('、') +
    ' ⇒ ⇒ **清单不许过期**（新仓长出来了 ⇒ ⇒ 要么纳入，要么写明例外）。',
  'A',
);

for (const r of IN_SCOPE) {
  if (!topDirs.includes(r.dir)) {
    cannotJudgeOne('自家仓 ' + r.dir, '目录不在位（清单列了它 ⇒ ⇒ 家族少一个仓）');
  }
}
console.log('');

// ── 逐仓实读（**各仓并发**）──────────────────────────────────────────────
const entries = IN_SCOPE.filter((r) => topDirs.includes(r.dir));
const collected = await Promise.all(entries.map(async (repo) => {
  const dir = join(familyRoot, repo.dir);
  const facts = await repoFacts(dir);
  if (!facts.isRepo) return { repo, dir, facts, versions: null, problem: '目录在，但**不是 git 仓**' };
  if (!facts.defaultBranch) {
    return { repo, dir, facts, versions: null, problem: '读不出默认分支（origin/HEAD 也没有，本地也没有 main/master）' };
  }
  if (!facts.branchRef) {
    return { repo, dir, facts, versions: null, problem: '默认分支（' + facts.defaultBranch + '）的 HEAD 读不到' };
  }
  const versions = repo.kind === 'shadow'
    ? await readShadowVersions(dir, facts.branchRef)
    : repo.kind === 'multi-manifest'
      ? await readMultiManifestVersions(dir, facts.branchRef, repo.manifests)
      : await readRustVersions(dir, facts.branchRef, repo.dir);
  if (versions.missing) {
    return { repo, dir, facts, versions, problem: versions.missing + ' 读不到（默认分支 ' + facts.defaultBranch + '）' };
  }
  return { repo, dir, facts, versions, problem: null };
}));
const repoData = new Map();
for (const c of collected) {
  if (c.problem) {
    cannotJudgeOne('自家仓 ' + c.repo.dir, c.problem);
    continue;
  }
  repoData.set(c.repo.dir, c);
}

// ── B. 版本位 ───────────────────────────────────────────────────────────
console.log('▶ B. 每个自家仓的版本位 ＝ ' + FAMILY_VERSION + '（版本名口径 §2）');
console.log('');

for (const repo of IN_SCOPE) {
  const d = repoData.get(repo.dir);
  if (!d) continue;
  for (const p of d.versions.packages) {
    if (p.version === null) {
      cannotJudgeOne(repo.label + ' 的 ' + p.label, '版本位读不到');
      continue;
    }
    judge(
      p.version === FAMILY_VERSION,
      repo.label + '：' + p.label + ' 的版本位 ＝ ' + p.version + '（' + p.path + '）',
      repo.label + '：' + p.label + ' 的版本位是 **' + p.version + '**（' + p.path +
        '）⇒ ⇒ 家族版本名口径要求 ' + FAMILY_VERSION + '（§2：一次发版涉及的所有仓／所有包同一个版本号）。',
      'B',
    );
  }
  for (const n of d.versions.notes) {
    console.warn('    · ' + repo.label + '：' + n);
  }
}

// 桌面端三处必须**互相一致**（§6.1 ①：今天没有闸 ⇒ ⇒ 这一刀补上）。
{
  const d = repoData.get('shadow');
  if (d) {
    const desktop = d.versions.packages.filter((p) => p.path.indexOf('shadow-desktop/') === 0);
    const versions = desktop.map((p) => p.version).filter((v) => v !== null);
    const same = versions.length === desktop.length && new Set(versions).size === 1;
    judge(
      same,
      'shadow 桌面端三处版本位互相一致（' + versions.join(' ＝ ') + '）',
      'shadow 桌面端三处版本位不一致：' +
        desktop.map((p) => p.path + ' ＝ ' + p.version).join(' ／ ') +
        ' ⇒ ⇒ 桌面端会打出一个「版本号对不上」的包。',
      'B',
    );
  }
}

// 工作树 ↔ 默认分支（版本位被手改还没提交 ⇒ ⇒ 也判红）。
console.log('');
for (const repo of IN_SCOPE) {
  const d = repoData.get(repo.dir);
  if (!d) continue;
  const dirty = [];
  for (const p of d.versions.packages) {
    const wt = workTreeVersion(familyRoot, repo.dir, p);
    if (wt === null) continue;
    const expected = p.path.endsWith('pubspec.yaml') ? p.raw : p.version;
    if (wt !== expected) dirty.push(p.path + '（工作树 ' + wt + ' ／ 提交 ' + expected + '）');
  }
  judge(
    dirty.length === 0,
    repo.label + '：工作树里的版本位与默认分支（' + d.facts.defaultBranch + '）一致',
    repo.label + '：工作树里的版本位与默认分支对不上 ⇒ ⇒ ' + dirty.join('、') +
      ' ⇒ ⇒ 提交前对不上（发版取的是提交树，不是工作树）。',
    'B',
  );
}
console.log('');

// ── C. Android 版本名 ↔ versionCode ─────────────────────────────────────
console.log('▶ C. 移动端：版本名 ↔ versionCode 一一对应（§3.1）＋ 两格地板（§3.3）');
console.log('');

{
  const d = repoData.get('shadow');
  if (!d) {
    cannotJudgeOne('shadow 移动端', 'shadow 仓不在位或读不到 ⇒ ⇒ 移动端这一格没验成');
  } else {
    const mobile = d.versions.mobile;
    const gradle = d.versions.gradle;
    if (!mobile || mobile.build === null) {
      cannotJudgeOne('移动端 versionCode', 'pubspec.yaml 的 version 读不到（形如 0.0.1+N）');
    } else if (!gradle || gradle.minVersionCode === null || gradle.publishedVersionCode === null || gradle.minReleaseVersionCode === null) {
      cannotJudgeOne('移动端两格地板', 'build.gradle.kts 里的三个地板常量读不到');
    } else {
      const vc = mobile.build;
      const name = mobile.versionName;
      judge(
        name === FAMILY_VERSION,
        '移动端版本名 ＝ ' + name + '（pubspec.yaml 的 versionName）',
        '移动端版本名是 **' + name + '** ⇒ ⇒ 家族版本名口径要求 ' + FAMILY_VERSION + '。',
        'C',
      );
      judge(
        gradle.minReleaseIsFormula && gradle.minReleaseVersionCode === gradle.publishedVersionCode + 1,
        '发布地板写法自洽：minReleaseVersionCode ＝ publishedVersionCode ＋ 1 ＝ ' +
          gradle.publishedVersionCode + ' ＋ 1 ＝ ' + gradle.minReleaseVersionCode,
        '发布地板写法不自洽：publishedVersionCode ＝ ' + gradle.publishedVersionCode +
          '，minReleaseVersionCode ＝ ' + gradle.minReleaseVersionCode +
          ' ⇒ ⇒ 它必须恒等于「已正式发布过的最大 versionCode ＋ 1」（§3.3）。',
        'C',
      );
      judge(
        vc >= gradle.minVersionCode,
        'versionCode ＝ ' + vc + ' ≥ 构建地板 minVersionCode ＝ ' + gradle.minVersionCode,
        'versionCode ＝ ' + vc + ' < 构建地板 minVersionCode ＝ ' + gradle.minVersionCode +
          ' ⇒ ⇒ 这一版连编都编不出来（覆盖安装会被系统拒）。',
        'C',
      );
      judge(
        vc >= gradle.publishedVersionCode + 1,
        'versionCode ＝ ' + vc + ' ≥ 已正式发布过的最大 versionCode ＋ 1 ＝ ' +
          (gradle.publishedVersionCode + 1) + '（§3.3 发布地板）',
        'versionCode ＝ ' + vc + ' < 已正式发布过的最大 versionCode ＋ 1 ＝ ' +
          (gradle.publishedVersionCode + 1) + ' ⇒ ⇒ 这一版不够格当正式版发出去。',
        'C',
      );
      if (gradle.publishedVersionCode === 0) {
        judge(
          vc === START_VERSION_CODE,
          '起步一一对应：版本名 ' + name + ' ↔ versionCode ' + vc + '（§3.1：0.0.1 ↔ 1）',
          '版本名 ' + name + ' ↔ versionCode ' + vc +
            ' ⇒ ⇒ 家族还没正式发布过（publishedVersionCode ＝ 0）⇒ ⇒ 起步对应关系必须是 ' +
            FAMILY_VERSION + ' ↔ ' + START_VERSION_CODE + '（§3.1）。',
          'C',
        );
      } else {
        console.log('  · 已正式发布过（publishedVersionCode ＝ ' + gradle.publishedVersionCode +
          '）⇒ ⇒ 起步那一格（0.0.1 ↔ 1）不适用于今天这一版（§3.3：两者此后各自递增）。');
      }
      console.log('    · 注：publishedVersionCode ＝ ' + gradle.publishedVersionCode +
        ' 是**构建脚本自报**的值 ⇒ ⇒ 这一闸核的是**规则接线**（地板怎么算），不是「外部世界真的发过几版」。');
    }
  }
}
console.log('');

// ── D. v0.0.1 标签 ───────────────────────────────────────────────────────
console.log('▶ D. ' + FAMILY_TAG + ' 标签：存在 ／ annotated ／ peeled 落在默认分支的历史里（祖先提交）／ 已推上远端（§5）');
console.log('');

for (const repo of IN_SCOPE) {
  const d = repoData.get(repo.dir);
  if (!d) continue;
  const f = d.facts;
  const short = (s) => (s ? String(s).slice(0, 8) : '(无)');

  if (!f.tagExists && f.shallow) {
    // ⚠️ **浅克隆里没有标签 ≠ 标签不存在** ⇒ ⇒ 报判不了（不许当成「没打标签」判红）。
    cannotJudgeOne(
      repo.label + ' 的 ' + FAMILY_TAG + ' 标签',
      '这个仓是**浅克隆**（CI 上 actions/checkout 默认 depth 1）⇒ ⇒ 标签没取下来 ⇒ ⇒ 判不了（不是「标签不存在」）',
    );
  } else {
    judge(
      !!f.tagExists,
      repo.label + '：' + FAMILY_TAG + ' 标签在位',
      repo.label + '：**没有** ' + FAMILY_TAG + ' 标签 ⇒ ⇒ 消费方按 tag 取不到这一版（§5：版本名 0.0.1 ⇔ 标签 v0.0.1）。',
      'D',
    );
  }

  if (f.tagExists) {
    judge(
      f.tagType === 'tag',
      repo.label + '：' + FAMILY_TAG + ' 是 **annotated** 标签（与叶区族既有形态一致）',
      repo.label + '：' + FAMILY_TAG + ' 的形态是 **' + f.tagType + '**（commit ＝ lightweight）' +
        ' ⇒ ⇒ 家族标签形态不统一（叶区族是 annotated）。',
      'D',
    );
    // ⚠️ **祖先口径**（2026-12-13 23:4x 用户定案）：标签 ＝ **发布时点**的那一个提交
    //    ⇒ ⇒ 主线继续往前走**不该**让发布标签判红 ⇒ ⇒ 判「peeled 落在默认分支的历史里」。
    //    ⚠️ **判不了 ≠ 判红**：祖先判定跑不出来（三态）⇒ ⇒ 报「判不了」（退出码 2），不许当成「不是祖先」。
    if (f.peeledInBranch === null || f.peeledInBranch === undefined) {
      cannotJudgeOne(
        repo.label + ' 的 peeled target 归属',
        '祖先判定跑不出来（peeled ＝ ' + short(f.tagPeeled) + '，默认分支 ' + f.defaultBranch +
          ' 的 HEAD ＝ ' + short(f.branchHead) + '）⇒ ⇒ 「peeled 在不在默认分支的历史里」这一格判不了',
      );
    } else if (!f.peeledInBranch && f.shallow) {
      // ⚠️ **浅克隆里「不是祖先」这个结论**不可信**（2026-12-13 23:5x 实测）：
      //    `git merge-base --is-ancestor` 在**历史被截断**的检出里会把「截断」
      //    读成「不是祖先」（退出码 1）⇒ ⇒ 那个「红」是**假的** ⇒ ⇒ 改报判不了。
      cannotJudgeOne(
        repo.label + ' 的 peeled target 归属',
        '这个检出是**浅克隆** ⇒ ⇒ 历史被截断 ⇒ ⇒ git 在浅克隆里会把「截断」读成「不是祖先」（退出码 1）' +
          '⇒ ⇒ 这个「不是祖先」**不可信** ⇒ ⇒ 这一格判不了（要判它得把历史取全：git fetch --unshallow）',
      );
    } else {
      judge(
        f.peeledInBranch,
        repo.label + '：peeled target ＝ ' + short(f.tagPeeled) + ' 落在默认分支 ' + f.defaultBranch +
          ' 的历史里（是它的祖先提交；HEAD ＝ ' + short(f.branchHead) + '，读的是 ' + f.branchHeadFrom +
          '）⇒ ⇒ 主线往前走不判红（要发新版就新切一枚版本号的新标签）',
        repo.label + '：peeled target ＝ ' + short(f.tagPeeled) + ' **不落在**默认分支 ' + f.defaultBranch +
          ' 的历史里（HEAD ＝ ' + short(f.branchHead) + '）⇒ ⇒ 这枚标签指的是主线之外的提交' +
          '（§5：标签必须落在默认分支的历史里）⇒ ⇒ 要发新版就新切一枚版本号的新标签。',
        'D',
      );
    }
    if (!f.originHead) {
      cannotJudgeOne(
        repo.label + ' 的 origin/' + f.defaultBranch,
        '远端追踪 ref 读不到（这个检出没有 refs/remotes/origin/' + f.defaultBranch + '）⇒ ⇒ 「标签有没有推上远端」这一格判不了',
      );
    } else {
      if (f.peeledInOrigin === null || f.peeledInOrigin === undefined) {
        cannotJudgeOne(
          repo.label + ' 的标签与 origin/' + f.defaultBranch,
          '祖先判定跑不出来（peeled ＝ ' + short(f.tagPeeled) + '，origin/' + f.defaultBranch +
            ' 的 HEAD ＝ ' + short(f.originHead) + '）⇒ ⇒ 「标签有没有推上远端」这一格判不了',
        );
      } else if (!f.peeledInOrigin && f.shallow) {
        // ⚠️ **同一条护栏**（浅克隆里「不是祖先」不可信 ⇒ ⇒ 不许拿它判红）。
        cannotJudgeOne(
          repo.label + ' 的标签与 origin/' + f.defaultBranch,
          '这个检出是**浅克隆** ⇒ ⇒ 历史被截断 ⇒ ⇒ 「不是祖先」这个结论**不可信**' +
            '⇒ ⇒ 这一格判不了（要判它得把历史取全：git fetch --unshallow）',
        );
      } else {
        judge(
          f.peeledInOrigin,
          repo.label + '：peeled target ＝ ' + short(f.tagPeeled) + ' 落在 origin/' + f.defaultBranch +
            ' 的历史里（HEAD ＝ ' + short(f.originHead) + '）⇒ ⇒ 标签指向的提交已经推上远端（按 GitHub 地址取得到）',
          repo.label + '：peeled target ＝ ' + short(f.tagPeeled) + ' **不落在** origin/' + f.defaultBranch +
            ' 的历史里（HEAD ＝ ' + short(f.originHead) + '）⇒ ⇒ 标签指向的提交**还没推上去** ⇒ ⇒ 消费方按 tag 取到的是别的东西。',
          'D',
        );
      }
    }
  }

  judge(
    /(^|\n)\s*origin\b/.test(f.remotes || ''),
    repo.label + '：有 origin 远端（分发走 GitHub 地址 ⇒ ⇒ 标签要能被按地址取到）',
    repo.label + '：**没有 origin 远端** ⇒ ⇒ 家族分发走 GitHub 地址（§5）⇒ ⇒ 这个仓取不到。',
    'D',
  );
  if (f.remoteUrl) {
    judge(
      /github\.com/i.test(f.remoteUrl),
      repo.label + '：origin 指向 GitHub 地址（' + f.remoteUrl + '）',
      repo.label + '：origin 指向 **' + f.remoteUrl + '** ⇒ ⇒ 家族分发走 GitHub 地址（§5）。',
      'D',
    );
  }
}
console.log('');

// ── E. 例外仓 ───────────────────────────────────────────────────────────
console.log('▶ E. 例外仓：**前提仍然成立**（例外不是免检 ⇒ ⇒ 前提变了要判红）');
console.log('');

const exceptionRemotes = loadExceptionRemotes(shadowRoot);

const excCollected = await Promise.all(EXCEPTIONS.map(async (ex) => {
  const dir = join(familyRoot, ex.dir);
  if (!existsSync(dir)) return { ex, dir, absent: true };
  const facts = await repoFacts(dir);
  let ofFacts = null;
  if (ex.expect === 'worktree-of') {
    const ofDir = join(familyRoot, ex.of);
    ofFacts = await repoFacts(ofDir);
    ofFacts.commonDir = await gitOut(ofDir, ['rev-parse', '--git-common-dir']);
  }
  if (ex.expect === 'not-normalized' && facts.isRepo) {
    facts.commonDir = await gitOut(dir, ['rev-parse', '--git-common-dir']);
  }
  return { ex, dir, absent: false, facts, ofFacts };
}));

for (const item of excCollected) {
  const ex = item.ex;
  if (item.absent) {
    console.log('  · 例外仓 ' + ex.dir + ' 不在位 ⇒ ⇒ 这一格跳过（清单不许过期由 A 段管）。');
    continue;
  }
  const facts = item.facts;
  if (ex.expect === 'not-a-repo') {
    judge(
      !facts.isRepo,
      '例外仓 ' + ex.dir + '：仍**不是 git 仓**（' + ex.reason + '）',
      '例外仓 ' + ex.dir + ' **变成 git 仓了** ⇒ ⇒ 例外理由过期 ⇒ ⇒ 要么纳入清单，要么改例外理由。',
      'E',
    );
    continue;
  }
  if (!facts.isRepo) {
    cannotJudgeOne('例外仓 ' + ex.dir, '目录在，但不是 git 仓（这一格的前提读不到）');
    continue;
  }
  if (ex.expect === 'no-remote-no-tag') {
    judge(
      !facts.remotes,
      '例外仓 ' + ex.dir + '：**没有远端**（' + ex.reason + '）',
      '例外仓 ' + ex.dir + ' 有远端（' + facts.remotes + '）⇒ ⇒ 「不推远端」这个前提过期了。',
      'E',
    );
    judge(
      !facts.tagExists,
      '例外仓 ' + ex.dir + '：**没有** ' + FAMILY_TAG + ' 标签（' + ex.reason + '）',
      '例外仓 ' + ex.dir + ' 已经有 ' + FAMILY_TAG + ' 标签 ⇒ ⇒ 「不切标签」这个前提过期了。',
      'E',
    );
  } else if (ex.expect === 'remote-declared-no-tag') {
    // ⚠️ **这一档是 2026-12-23 口径订正刀换掉的** —— 旧档是「例外仓**不得有**远端」
    //    ⇒ ⇒ 事实变了（mcp-wasm **已有远端且已推远端**）⇒ ⇒ 那条判红是**过期口径**在红。
    // ⇒ ⇒ 新口径：**可以有远端**，但远端地址与最新推送 sha **必须如实标注**（登记面）
    //    ⇒ ⇒ 且登记要与**实况逐字对得上** ⇒ ⇒ 四格实读核对（❶❷❸❹）＋ ❺「不切标签」保留。
    const decl = (exceptionRemotes.status === 'ok' && exceptionRemotes.data[ex.dir]) || null;
    const fieldsOk = !!(decl && decl.remoteUrl && decl.remoteBranch && decl.remoteHead);
    if (exceptionRemotes.status !== 'ok') {
      // ⚠️ **登记面读不到 ⇒ ⇒ 判不了**（不是「没登记」⇒ ⇒ 更不是「没问题」）。
      cannotJudgeOne('例外仓 ' + ex.dir + ' 的远端登记面', '登记文件读不到（' + EXCEPTION_REMOTES_FILE + '）');
    } else {
      judge(
        fieldsOk,
        '例外仓 ' + ex.dir + '：**已如实标注**远端地址与最新推送 sha（' + (decl ? decl.remoteUrl + ' ／ ' + decl.remoteBranch + ' ／ ' + String(decl.remoteHead).slice(0, 12) : '') + '）',
        '例外仓 ' + ex.dir + '：**没有如实标注**远端地址与最新推送 sha（登记文件 ' + EXCEPTION_REMOTES_FILE + ' 里缺它的条目，或字段不全）⇒ ⇒ 「有远端但必须如实标注」这个前提过期了 ⇒ ⇒ 要么如实标注，要么把它移进纳入清单。',
        'E',
      );
    }
    if (fieldsOk) {
      // ❷ 远端地址：实读 origin ＝ 登记。
      judge(
        facts.remoteUrl === decl.remoteUrl,
        '例外仓 ' + ex.dir + '：origin ＝ ' + facts.remoteUrl + '（与登记**逐字一致**）',
        '例外仓 ' + ex.dir + '：origin ＝ **' + (facts.remoteUrl || '(读不到)') + '** ⇒ ⇒ 与登记的 **' + decl.remoteUrl + '** 对不上 ⇒ ⇒ 「如实标注远端地址」这个前提过期了。',
        'E',
      );
      // ❸ 本地远端追踪 ref ＝ 登记的「最新推送 sha」。
      const mirror = await gitOut(item.dir, ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/' + decl.remoteBranch]);
      if (!mirror) {
        cannotJudgeOne('例外仓 ' + ex.dir + ' 的本地远端追踪 ref', 'refs/remotes/origin/' + decl.remoteBranch + ' 读不到');
      } else {
        judge(
          mirror === decl.remoteHead,
          '例外仓 ' + ex.dir + '：本地 refs/remotes/origin/' + decl.remoteBranch + ' ＝ ' + mirror + '（与登记**逐字一致**）',
          '例外仓 ' + ex.dir + '：本地 refs/remotes/origin/' + decl.remoteBranch + ' ＝ **' + mirror + '** ⇒ ⇒ 与登记的 **' + decl.remoteHead + '** 对不上 ⇒ ⇒ 「如实标注最新推送 sha」这个前提过期了。',
          'E',
        );
      }
      // ❹ 远端尖端实读（ls-remote）＝ 登记的「最新推送 sha」。
      const ls = await gitOut(item.dir, ['ls-remote', 'origin', 'refs/heads/' + decl.remoteBranch]);
      if (ls === null) {
        cannotJudgeOne('例外仓 ' + ex.dir + ' 的远端尖端实读', 'git ls-remote origin refs/heads/' + decl.remoteBranch + ' 读不到（网络／凭据／远端不可达）');
      } else {
        const tip = (ls.split(/\r?\n/)[0] || '').split(/\s+/)[0] || '';
        judge(
          tip === decl.remoteHead,
          '例外仓 ' + ex.dir + '：远端 refs/heads/' + decl.remoteBranch + ' ＝ ' + tip + '（与登记**逐字一致**）',
          '例外仓 ' + ex.dir + '：远端 refs/heads/' + decl.remoteBranch + ' ＝ **' + tip + '** ⇒ ⇒ 与登记的 **' + decl.remoteHead + '** 对不上 ⇒ ⇒ 「如实标注最新推送 sha」这个前提过期了（远端又推了 ⇒ ⇒ 登记要跟上）。',
          'E',
        );
      }
    }
    // ❺ **不切标签**（原判据，**一字不改**）—— 「不切标签」这条前提**仍然成立**。
    judge(
      !facts.tagExists,
      '例外仓 ' + ex.dir + '：**没有** ' + FAMILY_TAG + ' 标签（' + ex.reason + '）',
      '例外仓 ' + ex.dir + ' 已经有 ' + FAMILY_TAG + ' 标签 ⇒ ⇒ 「不切标签」这个前提过期了。',
      'E',
    );
  } else if (ex.expect === 'no-tag') {
    judge(
      !facts.tagExists,
      '例外仓 ' + ex.dir + '：**没有** ' + FAMILY_TAG + ' 标签（' + ex.reason + '）',
      '例外仓 ' + ex.dir + ' 已经有 ' + FAMILY_TAG + ' 标签 ⇒ ⇒ 例外前提变了 ⇒ ⇒ 要么纳入清单，要么改例外理由。',
      'E',
    );
  } else if (ex.expect === 'not-normalized') {
    const versions = await readRustVersions(item.dir, facts.branchRef || 'HEAD', ex.dir);
    const all = versions.packages.map((p) => p.version).filter((v) => v !== null);
    if (versions.missing || all.length === 0) {
      // ⚠️ **读不到版本位 ⇒ ⇒ 不能说「没被归一」** ⇒ ⇒ 那是「判不了」，不是「绿」。
      cannotJudgeOne(
        '例外仓 ' + ex.dir + ' 的版本位',
        (versions.missing || '成员包') + ' 读不到（默认分支 ' + (facts.defaultBranch || '未知') + '）',
      );
    } else {
      // ⚠️ 「被归一」＝ **有任何一个包的版本位变成了 0.0.1** ⇒ ⇒ 不是「全部都变成 0.0.1」。
      const normalized = all.some((v) => v === FAMILY_VERSION);
      judge(
        !normalized,
        '例外仓 ' + ex.dir + '：**没被归一**（版本位 ' + all.join('／') + '，没有一个是 ' + FAMILY_VERSION + '）—— ' + ex.reason,
        '例外仓 ' + ex.dir + ' 有一个包的版本位变成了 ' + FAMILY_VERSION + '（版本位 ' + all.join('／') +
          '）⇒ ⇒ 它是**第三方谱系**（' + ex.reason + '）⇒ ⇒ 不许动它的版本位。',
        'E',
      );
    }
  } else if (ex.expect === 'worktree-of') {
    const ofFacts = item.ofFacts;
    const common = await gitOut(item.dir, ['rev-parse', '--git-common-dir']);
    const same = !!common && !!ofFacts && !!ofFacts.commonDir &&
      resolve(item.dir, common) === resolve(join(familyRoot, ex.of), ofFacts.commonDir);
    judge(
      same,
      '例外仓 ' + ex.dir + '：仍是 ' + ex.of + ' 仓的 linked worktree（同一仓不重复计）',
      '例外仓 ' + ex.dir + ' **不再**是 ' + ex.of + ' 仓的工作树（common dir ＝ ' +
        common + ' vs ' + (ofFacts ? ofFacts.commonDir : '(读不到)') + '）⇒ ⇒ 它要么变成了独立仓，要么换了归属。',
      'E',
    );
  }
}
console.log('');

// ── F. 「release 版不得删除用户数据」有没有闸覆盖 ─────────────────────────
console.log('▶ F. 「release 版不得删除用户数据」这一条**有没有闸覆盖**（§3 / release 数据保全）');
console.log('');

{
  const gatePath = shadowRoot ? join(shadowRoot, DATA_SAFETY_GATE.split('/').join(sep)) : null;
  if (!gatePath || !existsSync(gatePath)) {
    judge(
      false,
      '',
      '**没有闸覆盖** ⇒ ⇒ 缺口：' + DATA_SAFETY_GATE + ' 不在位（shadowRoot ＝ ' + (shadowRoot || '(null)') +
        '）⇒ ⇒ 「release 版不得删除用户数据」这一条**没人守**（不许假装有）。',
      'F',
    );
  } else {
    const src = readFileSync(gatePath, 'utf8');
    judge(true, '覆盖闸在位：' + DATA_SAFETY_GATE, '', 'F');
    for (const m of DATA_SAFETY_MARKERS) {
      judge(
        m.re.test(src),
        '覆盖闸真的碰到「' + m.what + '」',
        '覆盖闸里**看不到**「' + m.what + '」⇒ ⇒ 「有闸」只是有文件，不代表真的守住了这一格。',
        'F',
      );
    }
  }
}
console.log('');

// ── 打印与退出 ───────────────────────────────────────────────────────────
console.log(LINE);
if (JSON_OUT) {
  console.log(JSON.stringify({
    familyRoot,
    shadowRoot,
    checks,
    failed,
    cannotJudge,
    records,
  }, null, 2));
}
if (failed > 0) {
  console.error(failed + ' / ' + checks + ' 条判据不通过。');
  console.log(LINE);
  process.exit(1);
}
if (cannotJudge.length > 0) {
  console.warn('判不了：' + cannotJudge.length + ' 项 ⇒ ⇒ 这些格**没验成**（不是「没问题」）：');
  for (const c of cannotJudge) console.warn('  · ' + c);
  console.log(LINE);
  process.exit(2);
}
console.log(checks + ' 条判据，全部通过。');
console.log(LINE);
process.exit(0);

// ══════════════════════════════════════════════════════════════════════════
// 自检 —— 用**合成的家族夹具**证明「这道闸有牙」。
//
// ⚠️ **为什么是合成夹具而不是复制真的家族**：
//   复制真的 ⇒ ⇒ 自检就变成「真的家族对不对」，而不是「这道闸有没有牙」
//   ⇒ ⇒ 尺子坏掉时自检也会跟着坏 ⇒ ⇒ **自己写的尺子自己判红**。
//   ⇒ ⇒ 所以夹具里造的是**真 git 仓**（真 init／真 commit／真 tag）
//   ⇒ ⇒ 突变是**真的**（改版本位、删标签、换轻量标签、标签后加提交……）。
// ══════════════════════════════════════════════════════════════════════════
async function selfTest() {
  const dir = mkdtempSync(join(tmpdir(), 'shadow-family-version-'));
  const cases = [];
  try {
    const base = join(dir, 'base');
    await makeFixture(base);

    cases.push({ name: '全对 ⇒ 退出码 0', root: copyFamily(base, join(dir, 'c0')), want: 0 });

    const v = copyFamily(base, join(dir, 'c1'));
    patchCargo(v, 'neuron', 'version = "0.2.0"');
    cases.push({ name: '版本位被偷偷改成 0.2.0 ⇒ 退出码 1', root: v, want: 1 });

    const t = copyFamily(base, join(dir, 'c2'));
    git(join(t, 'amygdala'), ['tag', '-d', FAMILY_TAG]);
    cases.push({ name: 'v0.0.1 标签缺失 ⇒ 退出码 1', root: t, want: 1 });

    const lw = copyFamily(base, join(dir, 'c3'));
    git(join(lw, 'temporal'), ['tag', '-d', FAMILY_TAG]);
    git(join(lw, 'temporal'), ['tag', FAMILY_TAG]);
    cases.push({ name: '标签是 lightweight（不是 annotated）⇒ 退出码 1', root: lw, want: 1 });

    // ⚠️ **正控（祖先口径）**：标签打完之后主线**又往前走了一笔**
    //    ⇒ ⇒ peeled 不再是 HEAD，但**仍然是 HEAD 的祖先** ⇒ ⇒ **必须判绿**。
    const moved = copyFamily(base, join(dir, 'c4'));
    writeFileSync(join(moved, 'parietal', 'after-tag.txt'), 'x\n', 'utf8');
    git(join(moved, 'parietal'), ['add', '-A']);
    git(join(moved, 'parietal'), ['commit', '-m', 'tag 之后的提交']);
    cases.push({ name: 'peeled 指向更早的祖先提交（主线往前走）⇒ 退出码 0', root: moved, want: 0 });

    // ⚠️ **负控（祖先口径）**：peeled 落在默认分支的**历史之外**
    //    ⇒ ⇒ 标签指的是主线之外的提交 ⇒ ⇒ 判红（这条才是新口径的牙齿）。
    const offHist = copyFamily(base, join(dir, 'c9'));
    git(join(offHist, 'parietal'), ['checkout', '-q', '-b', 'side-tag']);
    writeFileSync(join(offHist, 'parietal', 'off-history.txt'), 'x\n', 'utf8');
    git(join(offHist, 'parietal'), ['add', '-A']);
    git(join(offHist, 'parietal'), ['commit', '-q', '-m', '主线之外的提交']);
    git(join(offHist, 'parietal'), ['tag', '-d', FAMILY_TAG]);
    git(join(offHist, 'parietal'), ['tag', '-a', FAMILY_TAG, '-m', FAMILY_TAG]);
    git(join(offHist, 'parietal'), ['checkout', '-q', 'master']);
    cases.push({ name: 'peeled 落在默认分支历史之外 ⇒ 退出码 1', root: offHist, want: 1 });

    // ⚠️ **浅克隆用例**（2026-12-13 23:5x 实测踩到的那一刀）：历史被截断
    //    ⇒ ⇒ git merge-base --is-ancestor 把「截断」读成「不是祖先」
    //    ⇒ ⇒ 那会**假红** ⇒ ⇒ 这一格必须报**判不了**（退出码 2），不许判红。
    const shallow = copyFamily(base, join(dir, 'c10'));
    writeFileSync(join(shallow, 'parietal', 'after-tag.txt'), 'x\n', 'utf8');
    git(join(shallow, 'parietal'), ['add', '-A']);
    git(join(shallow, 'parietal'), ['commit', '-m', 'tag 之后的提交']);
    const shallowHead = git(join(shallow, 'parietal'), ['rev-parse', 'HEAD']).stdout.trim();
    writeFileSync(join(shallow, 'parietal', '.git', 'shallow'), shallowHead, 'utf8');
    cases.push({ name: '浅克隆里历史被截断 ⇒ ⇒ 祖先关系判不了（不是判红）⇒ 退出码 2', root: shallow, want: 2 });

    // ⚠️ **多 manifest 形态的仓（resonance）也要有牙** —— 改它的版本位 ⇒ ⇒ 判红
    const res = copyFamily(base, join(dir, 'c11'));
    patchFile(res, 'resonance', 'engine/Cargo.toml', (s) => s.replace('version = "0.0.1"', 'version = "0.2.0"'));
    gitCommitAll(res, 'resonance');
    cases.push({ name: 'resonance（多 manifest 形态）的版本位被改成 0.2.0 ⇒ 退出码 1', root: res, want: 1 });

    const vc = copyFamily(base, join(dir, 'c5'));
    patchFile(vc, 'shadow', 'shadow-mobile/pubspec.yaml', (s) => s.replace('version: 0.0.1+1', 'version: 0.0.1+2'));
    gitCommitAll(vc, 'shadow');
    cases.push({ name: '版本名 ↔ versionCode 对不上（0.0.1 ↔ 2）⇒ 退出码 1', root: vc, want: 1 });

    const third = copyFamily(base, join(dir, 'c6'));
    patchFile(third, 'lance-graph', 'crates/lance-graph/Cargo.toml', (s) => s.replace('0.5.4', '0.0.1'));
    gitCommitAll(third, 'lance-graph');
    cases.push({ name: '第三方谱系（lance-graph）被误归一 ⇒ 退出码 1', root: third, want: 1 });

    const gap = copyFamily(base, join(dir, 'c7'));
    rmSync(join(gap, 'shadow', 'scripts', 'check-desktop-installer-data-safety.mjs'), { force: true });
    gitCommitAll(gap, 'shadow');
    cases.push({ name: '「release 不删数据」没有闸覆盖 ⇒ 退出码 1（缺口登记）', root: gap, want: 1 });

    const stray = copyFamily(base, join(dir, 'c8'));
    const strayDir = join(stray, 'brand-new-repo');
    mkdirSync(strayDir, { recursive: true });
    writeFileSync(join(strayDir, 'Cargo.toml'), '[package]\nname = "brand-new-repo"\nversion = "0.0.1"\n', 'utf8');
    gitInit(strayDir);
    gitCommitAll(stray, 'brand-new-repo');
    cases.push({ name: '家族根长出一个没进清单的仓 ⇒ 退出码 1', root: stray, want: 1 });

    // ⚠️ **新判据（2026-12-23 口径订正刀）**：例外仓**可以有**远端，但远端地址与最新推送 sha
    //    **必须如实标注** ⇒ ⇒ 每一种「没如实标注」都要判红（这一族要有牙）。
    const staleHead = copyFamily(base, join(dir, 'c12'));
    patchFile(staleHead, 'shadow', 'scripts/lib/family-exception-remotes.json',
      (s) => s.replace(/"remoteHead":\s*"[0-9a-f]{40}"/, '"remoteHead": "' + '0'.repeat(40) + '"'));
    cases.push({ name: '例外仓登记的「最新推送 sha」过期 ⇒ 退出码 1', root: staleHead, want: 1 });

    const wrongUrl = copyFamily(base, join(dir, 'c13'));
    patchFile(wrongUrl, 'shadow', 'scripts/lib/family-exception-remotes.json',
      (s) => s.replace(/"remoteUrl":\s*"[^"]*"/, '"remoteUrl": "https://example.invalid/not-the-real-remote.git"'));
    cases.push({ name: '例外仓登记的「远端地址」与实况对不上 ⇒ 退出码 1', root: wrongUrl, want: 1 });

    const noReg = copyFamily(base, join(dir, 'c14'));
    patchFile(noReg, 'shadow', 'scripts/lib/family-exception-remotes.json',
      (s) => s.replace(/"mcp-wasm":\s*\{[\s\S]*?\n  \}/, '"mcp-wasm": {}'));
    cases.push({ name: '例外仓根本没有登记远端 ⇒ 退出码 1', root: noReg, want: 1 });

    const tagged = copyFamily(base, join(dir, 'c15'));
    git(join(tagged, 'mcp-wasm'), ['tag', '-a', FAMILY_TAG, '-m', FAMILY_TAG]);
    cases.push({ name: '例外仓被切了 ' + FAMILY_TAG + ' 标签 ⇒ 退出码 1（不切标签这格仍有牙）', root: tagged, want: 1 });

    cases.push({ name: '家族根不在位 ⇒ 退出码 2（判不了）', root: join(dir, 'nope'), want: 2 });

    // ⚠️ **每条用例一份独立的家族副本** ⇒ ⇒ 可以**并发**跑
    //    ⇒ ⇒ 自检不占整轮时间（治理闸给自检的预算是 300 秒）。
    // ⚠️ **并发度 3**（实测值，不是拍的）—— 2026-12-14 实测：
    //    并发 6 ⇒ ⇒ 用例段从 ~63 s 涨到 ~110 s（本机磁盘被打满 ⇒ ⇒ **并发更高反而更慢**）
    //    ⇒ ⇒ 提速只能靠**少干活**，不能靠**多并发**。
    const LIMIT = 3;
    const results = new Array(cases.length);
    let next = 0;
    async function worker() {
      while (true) {
        const i = next++;
        if (i >= cases.length) return;
        const c = cases[i];
        const res = await runGateCase(c);
        results[i] = { c, code: res.code, out: res.out };
      }
    }
    await Promise.all([worker(), worker(), worker()]);

    let broken = 0;
    for (const r of results) {
      const ok = r.code === r.c.want;
      if (!ok) broken += 1;
      console.log((ok ? '  [PASS] ' : '  [FAIL] ') + r.c.name + '（拿到 ' + r.code + '）');
      if (!ok) console.log(r.out.slice(0, 3000));
    }
    if (broken > 0) {
      console.error('❌ 自检失败：' + broken + ' 条');
      process.exit(1);
    }
    console.log('自检：' + cases.length + '/' + cases.length + ' 例全过');
    process.exit(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** **跑一次闸（异步子进程）** —— 自检用的就是它。 */
function runGateCase(c) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [
      SELF,
      '--family-root=' + c.root,
      '--shadow-root=' + join(c.root, 'shadow'),
    ], { windowsHide: true });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('error', (e) => done({ code: null, out: String(e) }));
    child.on('close', (code) => done({ code, out }));
  });
}

// ── 自检夹具 ────────────────────────────────────────────────────────────
/** **跑一条 git**（夹具里用；不设全局配置 ⇒ ⇒ 不动用户 git 配置）。 */
function git(dir, args, allowFail) {
  const r = spawnSync('git', [
    '-C', dir,
    '-c', 'user.name=shadow-gate-fixture',
    '-c', 'user.email=fixture@example.invalid',
    // ⚠️ **init.templateDir 置空** ⇒ ⇒ git init 不拷那一堆样例钩子
    //    ⇒ ⇒ 夹具少几千个文件 ⇒ ⇒ 「复制整个家族」那一段快一个量级。
    '-c', 'init.templateDir=',
    ...args,
  ], { encoding: 'utf8', windowsHide: true });
  if (!allowFail && (r.error || r.status !== 0)) {
    let listing = '(读不到)';
    try { listing = readdirSync(dir).join(','); } catch (e) { /* 目录读不到就照实说 */ }
    throw new Error(
      'git ' + args.join(' ') + ' 失败（dir ＝ ' + dir +
      '；目录内容 ＝ ' + listing +
      '；.git 在位 ＝ ' + existsSync(join(dir, '.git')) +
      '）：' + (r.stderr || r.stdout || r.error),
    );
  }
  return r;
}

function gitInit(dir) {
  git(dir, ['init', '-q', '-b', 'master']);
}

function gitCommitAll(familyRoot, repoName) {
  const dir = join(familyRoot, repoName);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'fixture']);
}

function writeFileDeep(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, 'utf8');
}

function patchFile(root, repo, rel, fn) {
  const p = join(root, repo, rel.split('/').join(sep));
  writeFileSync(p, fn(readFileSync(p, 'utf8')), 'utf8');
}

function patchCargo(root, repo, replacement) {
  patchFile(root, repo, 'Cargo.toml', (s) => s.replace(/version = "[^"]*"/, replacement));
}

/**
 * **复制整个合成家族**（每条突变用例一份干净的底子）。
 *
 * ⚠️ **工作树登记是绝对路径** ⇒ ⇒ 复制完必须**重挂**：
 *    否则 hippo-base／hippo-iso 的 .git 仍指回原件 ⇒ ⇒ 「同一仓不重复计」那一格
 *    在副本上会判红（common dir 指回原件）⇒ ⇒ **尺子量的是尺子自己**。
 */
function copyFamily(src, dst) {
  cpSync(src, dst, { recursive: true });
  const hippo = join(dst, 'hippocampus');
  const wtMeta = join(hippo, '.git', 'worktrees');
  if (existsSync(wtMeta)) rmSync(wtMeta, { recursive: true, force: true });
  for (const wt of ['hippo-base', 'hippo-iso']) {
    const target = join(dst, wt);
    rmSync(target, { recursive: true, force: true });
    git(hippo, ['worktree', 'add', '-q', '--detach', target]);
  }
  return dst;
}

/**
 * **造一个合成家族** —— 13 个自家仓 ＋ 4 个例外仓 ＋ 真 git 仓／真标签。
 */
async function makeFixture(root) {
  const fam = root;
  mkdirSync(fam, { recursive: true });

  // ⚠️ **mcp-wasm 先造** —— 它是「例外仓但**有远端**」那一档 ⇒ ⇒ 登记面（远端地址 ＋ 最新推送 sha）
  //    要照着它写 ⇒ ⇒ 顺序得在 shadow 夹具**之前**（登记面写在 shadow 夹具里）。
  const mcp = makeMcpWasmFixture(fam);

  // ⚠️ **各仓并发造** ⇒ ⇒ 夹具那一段不占整轮自检的时间。
  await Promise.all(IN_SCOPE.map(async (repo) => {
    const dir = join(fam, repo.dir);
    mkdirSync(dir, { recursive: true });
    if (repo.dir === 'shadow') writeShadowFixture(dir, mcp);
    else if (repo.kind === 'multi-manifest') writeMultiManifestFixture(dir, repo.manifests);
    else writeRustFixture(dir, repo.dir);
    gitInit(dir);
    gitCommitAll(fam, repo.dir);
    git(dir, ['tag', '-a', FAMILY_TAG, '-m', FAMILY_TAG]);
    git(dir, ['remote', 'add', 'origin', 'https://github.com/iBLOC/' + repo.dir + '.git']);
    // 让 refs/remotes/origin/master 与本地 HEAD 同步（夹具里没有真的 fetch）。
    const head = git(dir, ['rev-parse', 'HEAD']).stdout.trim();
    git(dir, ['update-ref', 'refs/remotes/origin/master', head]);
    git(dir, ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/master']);
  }));


  // lance-graph：第三方谱系（0.5.4），无家族标签。
  {
    const dir = join(fam, 'lance-graph');
    mkdirSync(dir, { recursive: true });
    writeFileDeep(join(dir, 'Cargo.toml'),
      '[workspace]\nmembers = ["crates/lance-graph", "crates/lance-graph-benches"]\n');
    writeFileDeep(join(dir, 'crates', 'lance-graph', 'Cargo.toml'),
      '[package]\nname = "lance-graph"\nversion = "0.5.4"\nedition = "2021"\n');
    writeFileDeep(join(dir, 'crates', 'lance-graph-benches', 'Cargo.toml'),
      '[package]\nname = "lance-graph-benches"\nversion = "0.1.0"\nedition = "2021"\n');
    gitInit(dir);
    gitCommitAll(fam, 'lance-graph');
    git(dir, ['remote', 'add', 'origin', 'https://github.com/lance-community/lance-graph.git']);
  }

  // hippo-base ／ hippo-iso：hippocampus 仓的两个 linked worktree。
  const hippo = join(fam, 'hippocampus');
  for (const wt of ['hippo-base', 'hippo-iso']) {
    git(hippo, ['worktree', 'add', '-q', '--detach', join(fam, wt)]);
  }

  return fam;
}


/**
 * **mcp-wasm 夹具** —— 「例外仓但**有远端**」那一档（2026-12-23 口径订正刀换掉了旧夹具的「无远端」形态）。
 * ⚠️ 远端用**本地裸仓**（不联网）⇒ ⇒ 自检不依赖网络 ⇒ ⇒ 也不受「GitHub 上有没有这个仓」影响。
 * ⚠️ 裸仓放在**家族根之外**（`<家族根>/../`）⇒ ⇒ A 段「清单不许过期」不会把它当成新仓。
 */
function makeMcpWasmFixture(fam) {
  const dir = join(fam, 'mcp-wasm');
  mkdirSync(dir, { recursive: true });
  writeRustFixture(dir, 'mcp-wasm');
  gitInit(dir);
  gitCommitAll(fam, 'mcp-wasm');
  const originPath = join(dirname(fam), 'mcp-wasm-origin.git');
  git(fam, ['init', '--bare', '-q', '-b', 'master', originPath]);
  git(dir, ['remote', 'add', 'origin', originPath]);
  git(dir, ['push', '-q', 'origin', 'master:master']);
  const head = git(dir, ['rev-parse', 'HEAD']).stdout.trim();
  return {
    dir: 'mcp-wasm',
    remoteUrl: originPath,
    remoteBranch: 'master',
    remoteHead: head,
  };
}
/**
 * **Rust 仓的夹具** —— 刻意造出**四种 manifest 形状**，让自检真的走到那几条路：
 *   · 普通单包仓（根包显式版本位）；
 *   · **虚拟 workspace**（根不是包，版本位在 [workspace.package]）；
 *   · **glob 成员**（members ＝ ["crates/*"]）＋ **继承**版本位 ＋ **跨仓**成员。
 */
function writeRustFixture(dir, name) {
  if (name === 'hippocampus') {
    writeFileDeep(join(dir, 'Cargo.toml'), [
      '[workspace]',
      'members = [',
      '    "hippocampus-core",',
      '    "../synapse",',
      ']',
      '',
      '[workspace.package]',
      'version = "0.0.1"',
      'edition = "2021"',
      '',
    ].join('\n'));
    writeFileDeep(join(dir, 'hippocampus-core', 'Cargo.toml'),
      '[package]\nname = "hippocampus-core"\nversion = "0.0.1"\nedition = "2021"\n');
    return;
  }
  if (name === 'neuron') {
    // 根包 ＋ 两个**不是 workspace 成员**的家族包（acestep 探针/跑手）
    writeFileDeep(join(dir, 'Cargo.toml'),
      '[package]\nname = "neuron"\nversion = "0.0.1"\nedition = "2021"\n');
    writeFileDeep(join(dir, 'tools', 'acestep-candle-probe', 'Cargo.toml'),
      '[package]\nname = "acestep-candle-probe"\nversion = "0.0.1"\nedition = "2021"\n');
    writeFileDeep(join(dir, 'tools', 'acestep-candle-runner', 'Cargo.toml'),
      '[package]\nname = "acestep-candle-runner"\nversion = "0.0.1"\nedition = "2021"\n');
    return;
  }
  if (name === 'synapse') {
    // 根包 ＋ **不是 workspace 成员**的家族包（my-agent）
    writeFileDeep(join(dir, 'Cargo.toml'),
      '[package]\nname = "synapse"\nversion = "0.0.1"\nedition = "2021"\n');
    writeFileDeep(join(dir, 'templates', 'agent', 'Cargo.toml'),
      '[package]\nname = "my-agent"\nversion = "0.0.1"\nedition = "2021"\n');
    return;
  }
  if (name === 'prefrontal') {
    // 根包 ＋ **不是 workspace 成员**的家族包（github-search-agent）
    writeFileDeep(join(dir, 'Cargo.toml'),
      '[package]\nname = "prefrontal-core"\nversion = "0.0.1"\nedition = "2021"\n');
    writeFileDeep(join(dir, 'agents', 'github_search', 'Cargo.toml'),
      '[package]\nname = "github-search-agent"\nversion = "0.0.1"\nedition = "2021"\n');
    return;
  }
  if (name === 'hengjian') {
    writeFileDeep(join(dir, 'Cargo.toml'), [
      '[workspace]',
      'members = ["crates/*"]',
      '',
      '[workspace.package]',
      'version = "0.0.1"',
      'edition = "2021"',
      '',
    ].join('\n'));
    writeFileDeep(join(dir, 'crates', 'hengjian-core', 'Cargo.toml'),
      '[package]\nname = "hengjian-core"\nversion.workspace = true\nedition.workspace = true\n');
    writeFileDeep(join(dir, 'crates', 'hengjian-ai', 'Cargo.toml'),
      '[package]\nname = "hengjian-ai"\nversion = "0.0.1"\nedition = "2021"\n');
    return;
  }
  if (name === 'ziti-rust') {
    writeFileDeep(join(dir, 'Cargo.toml'), '[workspace]\nmembers = ["crates/ziti-v2"]\n');
    writeFileDeep(join(dir, 'crates', 'ziti-v2', 'Cargo.toml'),
      '[package]\nname = "ziti-v2"\nversion = "0.0.1"\nedition = "2021"\n');
    return;
  }
  writeFileDeep(join(dir, 'Cargo.toml'),
    '[package]\nname = "' + name + '"\nversion = "0.0.1"\nedition = "2021"\n\n[dependencies]\n');
}

/**
 * **多 manifest 形态的仓的夹具** —— 按 `IN_SCOPE` 里那份清单**逐个点名**造文件。
 * ⚠️ 造不出那几份 ⇒ ⇒ 闸在夹具上会**判不了**（退出码 2）⇒ ⇒ 自检会假红。
 */
function writeMultiManifestFixture(dir, manifests) {
  for (const m of manifests) {
    const p = join(dir, m.path.split('/').join(sep));
    if (m.type === 'json') {
      writeFileDeep(p, JSON.stringify({ name: 'fixture-pkg', version: '0.0.1' }, null, 2));
    } else {
      writeFileDeep(p, '[package]\nname = "fixture-pkg"\nversion = "0.0.1"\nedition = "2021"\n');
    }
  }
}

/** **shadow 仓的夹具**（桌面端三处 ＋ 移动端 pubspec ＋ 两格地板 ＋ 数据安全闸）。 */
function writeShadowFixture(dir, mcp) {
  // ⚠️ **登记面**（例外仓的远端地址 ＋ 最新推送 sha）—— 夹具这一份要跟夹具自己的远端**逐字一致**。
  writeFileDeep(join(dir, 'scripts', 'lib', 'family-exception-remotes.json'),
    JSON.stringify({
      '_说明': '夹具：例外仓的远端登记面 —— 远端地址与最新推送 sha 必须如实标注。',
      [mcp.dir]: { remoteUrl: mcp.remoteUrl, remoteBranch: mcp.remoteBranch, remoteHead: mcp.remoteHead },
    }, null, 2));
  writeFileDeep(join(dir, 'shadow-desktop', 'src-tauri', 'tauri.conf.json'),
    JSON.stringify({ productName: 'Shadow Desktop', version: '0.0.1', identifier: 'com.ibloc.shadow-desktop' }, null, 2));
  writeFileDeep(join(dir, 'shadow-desktop', 'src-tauri', 'Cargo.toml'),
    '[package]\nname = "shadow-desktop"\nversion = "0.0.1"\nedition = "2021"\n');
  writeFileDeep(join(dir, 'shadow-desktop', 'package.json'),
    JSON.stringify({ name: 'shadow-desktop', private: true, version: '0.0.1' }, null, 2));
  writeFileDeep(join(dir, 'shadow-mobile', 'pubspec.yaml'),
    'name: shadow_mobile\ndescription: fixture\npublish_to: \'none\'\nversion: 0.0.1+1\n\nenvironment:\n  sdk: ^3.13.0\n');
  writeFileDeep(join(dir, 'shadow-mobile', 'android', 'app', 'build.gradle.kts'),
    [
      'val minVersionCode = 1',
      'val publishedVersionCode = 0',
      'val minReleaseVersionCode = publishedVersionCode + 1',
      '',
    ].join('\n'));
  writeFileDeep(join(dir, 'scripts', 'check-desktop-installer-data-safety.mjs'),
    [
      '// fixture',
      "const DATA_ROOT_RS = 'shadow-desktop/src-tauri/src/data_root.rs';",
      "judge(/data_root/.test(dataRoot), '数据根走用户级目录');",
      "judge(/NSIS_HOOK_PREUNINSTALL/.test(hooks), '删除动作挂在守卫后面');",
      "const pv = gradle.match(/val\\s+publishedVersionCode\\s*=\\s*(\\d+)/);",
      "judge(/minReleaseVersionCode/.test(gateBlock), '发布地板');",
      '',
    ].join('\n'));
}
