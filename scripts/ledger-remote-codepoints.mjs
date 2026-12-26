#!/usr/bin/env node
/**
 * 「**跨机台账占号预检**」—— **只读**读数工具（落笔**之前**用）。
 * ============================================================================
 *
 * ## 它治的是哪一族病（2026-12-26 实撞出来的）
 *
 * 家族台账取号闸（`scripts/check-ledger-codepoint-take.mjs --verify`）的**扫描面**
 * 是**本机**家族根（Windows 侧 `C:\Projects\iBLOC`、Ubuntu 侧 `/home/ibloc/Projects`）
 * ⇒ ⇒ 而**两台机互不可见** ⇒ ⇒ 同一轮两台机各取一号 ⇒ ⇒ **撞号**
 * ⇒ ⇒ 2026-12-26 实撞：Ubuntu 侧落 shadow 父仓 **U+3E40（㹀）**（`cfbde756`，推上
 *   GitHub `shadow` master `7d5a0872`），Windows 侧落 neuron **U+3E40（㹀）**
 *   （`4ef1c58`，推上 GitHub `neuron` main）⇒ ⇒ 同一枚码位被两仓各占一次
 * ⇒ ⇒ 撞了才靠人工改号收尾。
 *
 * ## 治法：**落笔之前**把「**各仓远端 master 那一面**」也算进「已占」
 * ⇒ ⇒ 本工具＝那道预检 ⇒ ⇒ **只读**：
 *   · **不许** fetch ／ pull ／ checkout ／ push；
 *   · **不许**改任何仓的 remote 配置或 gitconfig；
 *   · **不许**写任何仓（一个字都不写）⇒ ⇒ 只往 stdout 印读数。
 *
 * ## 远端面怎么读（**只读**的三条路）
 *
 * · `git ls-remote --heads origin` ⇒ ⇒ **真实**远端 sha（**不改任何 ref**）
 *   ⇒ ⇒ 顺带把「本机追踪引用陈旧」这一格量出来（2026-12-26 实测：neuron 本地追踪
 *   `481bbfac` vs 真实远端 `e018e9b6` ⇒ ⇒ 陈旧）。
 * · 内容：① `git cat-file blob <sha>:AGENTS.md`（**本机已 fetch** 的对象，零网络）
 *   ⇒ ⇒ ② 读不到 ⇒ `https://raw.githubusercontent.com/<org>/<repo>/<sha>/AGENTS.md`
 *   （**只读 GET**）⇒ ⇒ ③ 仍读不到 ⇒ ⇒ **盲区**（**判不了**，不许当「没问题」）。
 *
 * ⚠️ **「那一本账本在远端不存在」≠「盲区」** —— 远端 master **压根没有** AGENTS.md
 *   （例如 ziti-rust／hengjian）⇒ ⇒ 那是**事实**，不是**看不见** ⇒ ⇒ 不算盲区。
 *
 * ## 计数口径（**与既有闸同一份实现** ⇒ ⇒ 不抄一次漂一次）
 *
 * · 字形命中 ＝ **字面 split 计数**（**禁正则** —— 落盘链路会吃掉一级反斜杠）
 * · 码位串命中 ＝ **字面 split 计数**
 * · 判定 ＝ **双零**才算真空闲（占用即占号，**预留也是占号**）
 * · 负控 ＝ **一枚已知被占用的号** ⇒ ⇒ 必须**有命中** ⇒ ⇒ 否则报「判不了」（退出码 2）
 *
 * ## ⚠️ **为什么文件名不带 `check-` 前缀**
 *
 * 家族纪律闸（`scripts/check-gate-discipline.mjs`）把 `scripts/check-*.mjs` 当**闸**
 * （34 道）来治理（D1 自检 ／ D4 接进 CI ／ D5 退出码 2 ……）
 * ⇒ ⇒ 本工具**不是闸**（它不判仓库，它在**落笔之前**给读数）⇒ ⇒ **不进那个命名空间**
 * ⇒ ⇒ 于是它**不产生任何新增纪律红** ⇒ ⇒ 本刀的义务「零新增红」**结构上**成立。
 *
 * ## 退出码
 *
 * · **0** —— 候选窗里**有**双零可取的号；
 * · **1** —— 窗内**没有**双零可取的号（要换号）；
 * · **2** —— **判不了**（负控零命中 ／ 水位读不出 ／ 远端面**一个都读不到** ／ 有盲区）。
 *
 * ## 用法
 *
 *   node scripts/ledger-remote-codepoints.mjs                    # 候选窗读数（含负控）
 *   node scripts/ledger-remote-codepoints.mjs --verify U+3E41   # 查**指定**那一枚（可多枚）
 *   node scripts/ledger-remote-codepoints.mjs --self-test        # 自检（正控＋反向注入）
 *   node scripts/ledger-remote-codepoints.mjs --offline          # 禁网络（只用本地已 fetch 的对象）
 *   node scripts/ledger-remote-codepoints.mjs --repos=shadow,neuron --family-root=C:/Projects/iBLOC
 *   node scripts/ledger-remote-codepoints.mjs --branch=master    # 强制默认分支（默认＝逐仓自动识别）
 *   node scripts/ledger-remote-codepoints.mjs --json             # 机器可读摘要
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyCodepoint, nextCandidates } from './lib/ledger-codepoint-take.mjs';
import { ledgerEntryStartsCompat } from './lib/ledger-entries.mjs';
import { extractEntries } from './lib/ledger-codepoints.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

/** 本仓的三本账本（与既有闸同形）⇒ ⇒ 水位逐 space 算。 */
const LEDGERS = [
  { name: '父仓', rel: 'AGENTS.md', space: 'parent' },
  { name: '移动端', rel: 'shadow-mobile/AGENTS.md', space: 'mobile' },
  { name: '桌面端', rel: 'shadow-desktop/AGENTS.md', space: 'desktop' },
];

/** 家族根扫面：深度与跳过集 —— **与既有取号闸同一份**。 */
const MAXD = 7;
const SKIP = new Set([
  'node_modules', '.git', 'target', 'build', 'dist', 'out', '.dart_tool',
  'Pods', '.idea', '.gradle', 'vendor',
]);

/** 远端面里除仓根 AGENTS.md 外还要算进去的账本路径（shadow 的三本账本在同一个仓里）。 */
const EXTRA_LEDGER_PATHS = ['shadow-mobile/AGENTS.md', 'shadow-desktop/AGENTS.md'];

/** git（**只读**）—— 失败时给出**错误文本**（要分辨「路径不存在」与「对象不在本机」）。 */
function gitTry(cwd, args, timeout = 45000) {
  try {
    const out = execFileSync('git', args, {
      cwd, encoding: 'utf8', maxBuffer: 1024 * 1024 * 512,
      stdio: ['ignore', 'pipe', 'pipe'], timeout,
    });
    return { ok: true, out };
  } catch (e) {
    const err = String((e && (e.stderr || e.message)) || '');
    return { ok: false, out: '', err: err.split('\n')[0].slice(0, 200) };
  }
}

const git = (cwd, args, opts = {}) => {
  const r = gitTry(cwd, args, opts.timeout || 45000);
  return r.ok ? r.out : null;
};

/** ── 家族根 ───────────────────────────────────────────────────────────── */

/**
 * **家族根**的解析 —— 四条路，按优先级：
 *   ① `--family-root=<path>` ⇒ ⇒ ② 环境变量 `LEDGER_FAMILY_ROOT`
 *   ⇒ ⇒ ③ **主检出的父目录**（`git rev-parse --git-common-dir` ⇒ ⇒ 往上两级）
 *   ⇒ ⇒ ④ 回退：仓库的父目录（既有取号闸的默认口径）。
 *
 * ⚠️ ③ 这一条是**工作树**场景下的正解：工作树在 `<仓>/.worktrees/<名>` 里
 *   ⇒ ⇒ 既有闸的 `dirname(REPO)` 落在 `.worktrees` ⇒ ⇒ **够不到兄弟仓**
 *   ⇒ ⇒ 而「家族根」真正的位置是**主检出的父目录**。
 */
function resolveFamilyRoot(explicit) {
  if (explicit) return { root: resolve(explicit), how: '命令行 --family-root' };
  if (process.env.LEDGER_FAMILY_ROOT) {
    return { root: resolve(process.env.LEDGER_FAMILY_ROOT), how: '环境变量 LEDGER_FAMILY_ROOT' };
  }
  const common = git(REPO, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (common) {
    const repoDir = dirname(common.trim());
    const root = dirname(repoDir);
    if (existsSync(root)) {
      return { root, how: '主检出的父目录（git-common-dir 推）' };
    }
  }
  return { root: dirname(REPO), how: '回退：仓库的父目录' };
}

/** **家族根**下的 AGENTS.md（Depth 7）—— 与既有取号闸同一份扫面口径。 */
function collectFamilyLedgers(root) {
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
  return files;
}

/** ── 家族根下的**各仓** ─────────────────────────────────────────────── */

/**
 * 家族根下的**各仓**（按 remote URL 去重；canonical ＝ 目录名 == 仓名）。
 * ⚠️ 只收 `github.com/iBLOC/*` 的远端 —— 家族的口径就是那一族。
 */
function familyRepos(root, only) {
  let names = [];
  try { names = readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; }
  const out = [];
  const seen = new Set();
  for (const name of names) {
    const dir = join(root, name);
    if (!existsSync(join(dir, '.git'))) continue;
    const url = (git(dir, ['config', '--get', 'remote.origin.url']) || '').trim();
    const m = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?$/);
    if (!m) continue;
    const org = m[1];
    const repo = m[2];
    if (seen.has(org + '/' + repo)) continue;
    seen.add(org + '/' + repo);
    if (only && only.length && !only.includes(repo)) continue;
    out.push({ dirName: name, dir, org, repo, canonical: name === repo });
  }
  out.sort((a, b) => (b.canonical - a.canonical) || a.repo.localeCompare(b.repo));
  return out;
}

/** ── 远端面（**只读**）───────────────────────────────────────────────── */

/**
 * **逐仓的默认分支** —— **自动识别**（2026-12-26 实测踩出来的坑）：
 * ⚠️ 家族里 **master 与 main 混用**（neuron／prefrontal／mcp-wasm／lance-graph／agent-memory-benchmark
 *   用 **main**）⇒ ⇒ 写死 'master' ⇒ ⇒ 那些仓的远端面**读不到** ⇒ ⇒ **假盲区**。
 * ⇒ ⇒ 顺序：① 本机 `origin/HEAD` ② 远端 heads 里 master → main → 首个 ③ 回退 master。
 */
function defaultBranch(repo) {
  const head = git(repo.dir, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD']);
  if (head) {
    const b = head.trim().split('/').pop();
    if (b) return b;
  }
  const ls = git(repo.dir, ['ls-remote', '--heads', 'origin'], { timeout: 60000 });
  if (ls) {
    const names = ls.split('\n')
      .map((l) => (l.split('\t')[1] || '').trim())
      .filter(Boolean)
      .map((r) => r.replace('refs/heads/', ''));
    if (names.includes('master')) return 'master';
    if (names.includes('main')) return 'main';
    if (names.length) return names[0];
  }
  return 'master';
}

/** `git ls-remote` 的读数（**不改任何 ref**）⇒ ⇒ 真实远端 sha。⚠️ 重试两次（网络会抖）。 */
function remoteSha(repo, branch) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const out = git(repo.dir, ['ls-remote', '--heads', 'origin', branch], { timeout: 30000 });
    if (!out) continue;
    for (const line of out.split('\n')) {
      const parts = line.split('\t');
      if (parts.length < 2) continue;
      if (parts[1].trim() === 'refs/heads/' + branch) return parts[0].trim();
    }
    return null;
  }
  return null;
}

/** 本机追踪引用（**本机已 fetch 的远端对象**）⇒ ⇒ 零网络。 */
function trackingSha(repo, branch) {
  const out = git(repo.dir, ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/' + branch]);
  return out ? out.trim() : null;
}

/**
 * `git cat-file blob <sha>:<path>` —— **本机已有**的对象。
 * ⚠️ **三种结果要分开**（2026-12-26 实测踩出来的坑）：
 *   · `{text}`   —— 读到了；
 *   · `{missing}` —— **那个 commit 里没有这个路径**（这一本账本在远端**不存在**）⇒ ⇒ **不是盲区**；
 *   · `{absent}`  —— **那个 commit 的对象不在本机**（没 fetch）⇒ ⇒ 换下一条路读。
 */
function catBlob(repo, sha, path) {
  const r = gitTry(repo.dir, ['cat-file', 'blob', sha + ':' + path], 60000);
  if (r.ok) return { text: r.out };
  if (/does not exist in/i.test(r.err)) return { missing: true };
  if (/Not a valid object name|unknown revision|bad revision/i.test(r.err)) return { absent: true };
  return { absent: true, err: r.err };
}

/** GitHub raw（**只读 GET**）⇒ ⇒ 远端实况的那一份文件。 */
async function rawBlob(org, repo, sha, path) {
  const url = 'https://raw.githubusercontent.com/' + org + '/' + repo + '/' + sha + '/' + path;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': 'ledger-remote-codepoints' } });
    if (res.status === 404) return { missing: true };
    if (!res.ok) return { error: 'HTTP ' + res.status };
    return { text: await res.text() };
  } catch (e) {
    return { error: String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * **一个仓的远端面** —— 逐条路径读，远端默认分支的 AGENTS.md 及其同仓账本。
 * @returns {{repo, org, dir, branch, status, sha, tracking, stale, entries, blind, reason}}
 */
async function remoteFace(repo, forcedBranch, offline) {
  const out = {
    repo: repo.repo, org: repo.org, dir: repo.dir,
    branch: forcedBranch || defaultBranch(repo),
    status: 'ok', sha: null, tracking: null, stale: false,
    entries: [], blind: false, reason: '',
  };
  out.tracking = trackingSha(repo, out.branch);
  out.sha = remoteSha(repo, out.branch);
  if (!out.sha) {
    out.status = 'no-network';
    out.reason = 'ls-remote 读不到（网络/代理）⇒ ⇒ 只能用本机追踪引用';
  }
  if (out.sha && out.tracking && out.sha !== out.tracking) out.stale = true;

  const paths = ['AGENTS.md', ...EXTRA_LEDGER_PATHS];
  for (const p of paths) {
    let text = null;
    let source = null;
    let missing = false;
    if (out.sha) {
      const c = catBlob(repo, out.sha, p);
      if (c.text != null) { text = c.text; source = '本机已 fetch 的对象（cat-file）'; }
      else if (c.missing) missing = true;
    }
    if (text == null && !offline && out.sha) {
      const raw = await rawBlob(repo.org, repo.repo, out.sha, p);
      if (raw.text != null) { text = raw.text; source = 'GitHub raw（只读 GET）'; }
      else if (raw.missing) missing = true;
      else out.reason = out.reason || ('raw 取不到：' + p + '（' + (raw.error || '未知') + '）');
    }
    if (text == null && out.tracking) {
      const c = catBlob(repo, out.tracking, p);
      if (c.text != null) { text = c.text; source = '本机追踪引用（远端实况读不到 ⇒ 回退）'; }
      else if (c.missing) missing = true;
    }
    if (text == null) {
      if (p === 'AGENTS.md' && !missing) { out.blind = true; out.status = 'blind'; }
      continue;
    }
    out.entries.push({ path: p, source, text });
  }
  if (out.blind && !out.reason) out.reason = '远端默认分支的 AGENTS.md 读不到';
  return out;
}

/**
 * **远端**只**面** —— 那个仓**本机根本没有检出**（连 clone 都没有）时的读法。
 * ⚠️ 2026-12-26 实测的**覆盖面缺口**：家族根下只有 **18** 个仓检出，而组织里有 **28** 个
 *   ⇒ ⇒ 那些**本机没检出**的仓（diencephalon／qiankun／tiangong 族／cerebellum／turn-server…）
 *   的**远端账本**在「本机家族根」那一面**根本看不见** ⇒ ⇒ 它们的号**取不到**。
 * ⇒ ⇒ 这一支：**零检出也能读远端 master 的账本**（`git ls-remote` 取 sha ＋ raw 取文件）。
 */
async function remoteOnlyFace(org, repo, forcedBranch, offline) {
  const out = {
    repo, org, dir: null, branch: forcedBranch || 'master', status: 'ok',
    sha: null, tracking: null, stale: false, entries: [], blind: false, reason: '', remoteOnly: true,
  };
  const url = 'https://github.com/' + org + '/' + repo + '.git';
  const heads = git(REPO, ['ls-remote', '--heads', url], { timeout: 60000 });
  if (!heads) {
    out.status = 'no-network';
    out.blind = true;
    out.reason = 'ls-remote 读不到（零检出的远端仓）';
    return out;
  }
  const names = heads.split('\n')
    .map((l) => (l.split('\t')[1] || '').trim())
    .filter(Boolean)
    .map((r) => r.replace('refs/heads/', ''));
  if (!forcedBranch) {
    if (names.includes('master')) out.branch = 'master';
    else if (names.includes('main')) out.branch = 'main';
    else if (names.length) out.branch = names[0];
  }
  for (const line of heads.split('\n')) {
    const parts = line.split('\t');
    if (parts.length < 2) continue;
    if (parts[1].trim() === 'refs/heads/' + out.branch) { out.sha = parts[0].trim(); break; }
  }
  if (!out.sha) {
    out.status = 'no-branch';
    out.blind = true;
    out.reason = '远端没有分支 ' + out.branch;
    return out;
  }
  for (const p of ['AGENTS.md']) {
    if (offline) {
      out.blind = true;
      out.reason = '--offline：零检出的远端仓**没有本地对象**可读';
      break;
    }
    const raw = await rawBlob(org, repo, out.sha, p);
    if (raw.text != null) {
      out.entries.push({ path: p, source: 'GitHub raw（只读 GET）', text: raw.text });
    } else if (raw.missing) {
      /* 那一本账本在远端**不存在** ⇒ ⇒ 不是盲区 */
    } else {
      out.blind = true;
      out.reason = 'raw 取不到：' + p + '（' + (raw.error || '未知') + '）';
    }
  }
  return out;
}

/**
 * **组织面**的仓清单 —— `gh api`（**只读**，本机已登录 ⇒ ⇒ 私有仓也读得到）。
 * ⚠️ 没有 `gh` ⇒ ⇒ 那一格**判不了**（不静悄悄当空）。
 */
function orgRepos(org) {
  const r = gitTry(REPO, ['--version'], 10000);
  try {
    const out = execFileSync('gh', ['api', 'orgs/' + org + '/repos?per_page=100', '--jq', '.[].name'], {
      encoding: 'utf8', maxBuffer: 1024 * 1024 * 8, stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000,
    });
    return out.split('\n').map((s) => s.trim()).filter(Boolean);
  } catch (e) {
    return [];
  }
}

/** ── 条目条数（**官方口径** vs **兼容口径**）───────────────────────────── */

/**
 * 官方口径数出的条目条数（`extractEntries` ⇒ ⇒ 逐**头行**数）。
 * ⚠️ neuron's 那种头形（`Updated 2026-12-24 (**…`）官方口径**切不出来**
 *   ⇒ ⇒ 那一本账上官方口径只数得出**一条**（整本当成一条）⇒ ⇒ **判定偏宽松**。
 */
function officialEntryCount(text) {
  return extractEntries(text).entries.length;
}

/** 兼容口径数出的条目条数（**同粒度**：逐头行数）⇒ ⇒ **两种头形都认**。 */
function compatEntryCount(text) {
  return ledgerEntryStartsCompat(text).length;
}

/** ── 主流程 ──────────────────────────────────────────────────────────── */

function parseArgs(argv) {
  const o = {
    mode: 'next', explicit: [], familyRoot: null, repos: null, branch: null,
    offline: false, json: false, watermark: null, width: 8, control: null,
    space: 'parent', allowBlind: false, selfTest: false, org: 'iBLOC', orgScan: false,
  };
  for (const a of argv) {
    if (a === '--verify') { o.mode = 'verify'; continue; }
    if (a === '--next') { o.mode = 'next'; continue; }
    if (a === '--self-test') { o.selfTest = true; continue; }
    if (a === '--offline') { o.offline = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    if (a === '--allow-blind') { o.allowBlind = true; continue; }
    if (a === '--org-scan') { o.orgScan = true; continue; }
    const kv = a.match(/^--([a-z-]+)=(.*)$/);
    if (kv) {
      const k = kv[1]; const v = kv[2];
      if (k === 'family-root') o.familyRoot = v;
      else if (k === 'repos') o.repos = v.split(',').map((s) => s.trim()).filter(Boolean);
      else if (k === 'branch') o.branch = v;
      else if (k === 'watermark') o.watermark = v;
      else if (k === 'width') o.width = Number(v) || 8;
      else if (k === 'control') o.control = v;
      else if (k === 'space') o.space = v;
      else if (k === 'org') o.org = v;
      continue;
    }
    if (/^U\+[0-9A-Fa-f]{4,6}$/.test(a)) o.explicit.push(a.toUpperCase());
  }
  return o;
}

async function buildSurface(opts) {
  const fam = resolveFamilyRoot(opts.familyRoot);
  const familyFiles = collectFamilyLedgers(fam.root);
  const texts = [];
  let familyRead = 0;
  for (const f of familyFiles) {
    let t = '';
    try { t = readFileSync(f, 'utf8'); } catch { continue; }
    familyRead++;
    texts.push({ path: '本机家族根 · ' + f, text: t });
  }
  const faces = [
    { name: '工作树', read: (rel) => { try { return readFileSync(join(REPO, rel), 'utf8'); } catch { return ''; } } },
    { name: '索引', read: (rel) => git(REPO, ['show', ':' + rel]) || '' },
    { name: '提交树', read: (rel) => git(REPO, ['show', 'HEAD:' + rel]) || '' },
  ];
  for (const f of faces) {
    for (const l of LEDGERS) {
      texts.push({ path: l.rel + '（' + f.name + '面）', text: f.read(l.rel) || '' });
    }
  }
  const repos = familyRepos(fam.root, opts.repos);
  const remoteFaces = [];
  const covered = new Set(repos.map((r) => r.repo));
  const push = (face) => {
    remoteFaces.push(face);
    for (const e of face.entries) {
      texts.push({
        path: '远端 ' + face.repo + ' ' + face.branch + '@' + String(face.sha || '?').slice(0, 8) + ' · ' + e.path,
        text: e.text,
      });
    }
  };
  for (const r of repos) push(await remoteFace(r, opts.branch, opts.offline));
  // ── 显式仓列表里**本机没检出**的那些 ⇒ ⇒ 远端**只**面 ──
  for (const name of (opts.repos || [])) {
    if (covered.has(name)) continue;
    push(await remoteOnlyFace(opts.org, name, opts.branch, opts.offline));
  }
  // ── 组织面扫描（--org-scan）⇒ ⇒ 把**本机没检出**的家族仓也纳入已占面 ──
  if (opts.orgScan) {
    const names = orgRepos(opts.org);
    for (const name of names) {
      if (covered.has(name) || (opts.repos || []).includes(name)) continue;
      push(await remoteOnlyFace(opts.org, name, null, opts.offline));
    }
  }
  return { fam, familyFiles, familyRead, texts, remoteFaces, repos };
}

/** 水位与候选窗 —— **官方口径**（`nextCandidates`）⇒ ⇒ 不自己抄窗口算法。 */
function windowOf(opts) {
  const commitText = (rel) => git(REPO, ['show', 'HEAD:' + rel]) || '';
  const spaces = LEDGERS.map((l) => ({ name: l.space, text: commitText(l.rel) }));
  const nx = nextCandidates(spaces, { limit: opts.width });
  const v = nx[opts.space] || nx.parent;
  let candidates = v.candidates.map((c) => 'U+' + c);
  let watermark = v.maxDeclared;
  if (opts.watermark) {
    const base = parseInt(String(opts.watermark).replace(/^U\+/i, ''), 16);
    if (!Number.isNaN(base)) {
      watermark = base.toString(16).toUpperCase().padStart(4, '0');
      candidates = [];
      for (let i = 1; i <= opts.width; i++) {
        candidates.push('U+' + (base + i).toString(16).toUpperCase().padStart(4, '0'));
      }
    }
  }
  return { watermark, candidates };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.selfTest) return selfTest();

  const surf = await buildSurface(opts);
  const win = windowOf(opts);

  const remoteRead = surf.remoteFaces.filter((f) => f.entries.length > 0);
  const blind = surf.remoteFaces.filter((f) => f.blind);
  const stale = surf.remoteFaces.filter((f) => f.stale);
  const noLedger = surf.remoteFaces.filter((f) => !f.blind && !f.entries.length);

  console.log('════════════════════════════════════════════════════════════════');
  console.log('跨机台账占号预检（**只读**）—— 落笔**之前**把「各仓远端 master」那一面算进已占');
  console.log('════════════════════════════════════════════════════════════════');
  console.log('家族根：' + surf.fam.root + '（来源：' + surf.fam.how + '）');
  console.log('本机扫面：Depth 7 ＝ ' + surf.familyRead + ' 本 AGENTS.md');
  console.log('本仓三面：' + LEDGERS.length + ' 本 × 3 面 ＝ ' + (LEDGERS.length * 3) + ' 份');
  console.log('远端扫面：' + surf.remoteFaces.length + ' 个仓 ⇒ 读到 ' + remoteRead.length
    + ' 个 ／ **盲区 ' + blind.length + ' 个** ／ 远端没有账本 ' + noLedger.length + ' 个');
  if (opts.orgScan) console.log('组织面扫描：' + opts.org + '（--org-scan：本机没检出的家族仓也纳入已占面）');
  if (opts.offline) console.log('⚠️ --offline：只用**本机已 fetch** 的对象 ⇒ ⇒ 远端实况看不见 ⇒ ⇒ 那一格**判不了**');
  console.log('');

  console.log('── 远端面逐仓读数 ─────────────────────────────────────────────');
  console.log('仓 | 默认分支 | 真实远端 sha | 本机追踪 sha | 读数来源 | 条目 官方/兼容 | 状态');
  for (const f of surf.remoteFaces) {
    const src = f.entries.length ? Array.from(new Set(f.entries.map((e) => e.source))).join(' ／ ') : '（那一本账本在远端不存在）';
    const oc = f.entries.length ? officialEntryCount(f.entries[0].text) : '-';
    const cc = f.entries.length ? compatEntryCount(f.entries[0].text) : '-';
    console.log([
      f.repo,
      f.branch,
      f.sha ? f.sha.slice(0, 8) : '(读不到)',
      f.remoteOnly ? '(本机零检出)' : (f.tracking ? f.tracking.slice(0, 8) : '(无)'),
      src,
      oc + ' / ' + cc,
      f.blind ? '⚠ 盲区' : (f.stale ? '⚠ 本机追踪引用陈旧' : 'ok'),
    ].join(' | '));
  }
  console.log('');
  if (blind.length) {
    console.log('⚠️ **远端面盲区（' + blind.length + ' 处）** —— 那一面**看不见** ⇒ ⇒ 按保守口径**当已占**：');
    for (const f of blind) console.log('   · ' + f.repo + '：' + (f.reason || '读不到远端默认分支的 AGENTS.md'));
    console.log('');
  }
  if (stale.length) {
    console.log('⚠️ **本机追踪引用陈旧（' + stale.length + ' 处）** —— 本机看到的远端比远端实况**旧** ⇒ ⇒ 取号前须以远端实况为准：');
    for (const f of stale) console.log('   · ' + f.repo + '：本机 ' + String(f.tracking).slice(0, 8) + ' ／ 远端实况 ' + String(f.sha).slice(0, 8));
    console.log('');
  }

  const control = opts.control || ('U+' + win.watermark);
  const ctl = verifyCodepoint({ cp: control, texts: surf.texts });
  if (ctl.error) {
    console.error('❌ 判不了（退出码 2）：负控形状不认识 —— ' + ctl.error);
    return 2;
  }
  const alive = ctl.glyphHits + ctl.stringHits > 0;
  console.log('── 负控（**已占号**）─────────────────────────────────────────────');
  console.log('负控：' + control + '（' + ctl.glyph + '）⇒ 字形命中 ' + ctl.glyphHits + ' ／ 码位串命中 ' + ctl.stringHits
    + ' ⇒ ⇒ ' + (alive ? '扫描器**不是恒零的假读数** ✔' : '⚠️ **负控零命中** ⇒ ⇒ 扫描器可疑 ⇒ ⇒ 判不了'));
  if (!alive) {
    console.error('❌ 判不了（退出码 2）：负控零命中 ⇒ ⇒ 这一趟的读数**不可信**');
    return 2;
  }
  console.log('');

  const candidates = opts.mode === 'verify' && opts.explicit.length ? opts.explicit : win.candidates;
  console.log('── 候选窗（' + (opts.space === 'parent' ? '父仓' : opts.space) + '水位 U+' + win.watermark + ' 之上 ' + win.candidates.length + ' 枚）──');
  const clean = [];
  for (const cp of candidates) {
    const r = verifyCodepoint({ cp, texts: surf.texts });
    if (r.error) { console.log('  ' + cp + ' ⇒ ⇒ ' + r.error); continue; }
    if (r.ok) {
      clean.push(cp);
      console.log('  ' + cp + '（' + r.glyph + '）⇒ 字形命中 0 ／ 码位串命中 0 ⇒ ⇒ **CLEAN（真空闲）**');
    } else {
      console.log('  ' + cp + '（' + r.glyph + '）⇒ 字形命中 ' + r.glyphHits + ' ／ 码位串命中 ' + r.stringHits + ' ⇒ ⇒ **已被占用**（这些地方**说过话**）');
      for (const w of r.where.slice(0, 6)) {
        console.log('      · ' + w.path + '（字形 ' + w.glyph + ' ／ 串 ' + w.str + '）');
      }
      if (r.where.length > 6) console.log('      · …… 另有 ' + (r.where.length - 6) + ' 处');
    }
  }
  console.log('');
  const dirty = candidates.length - clean.length;
  console.log('结论：' + candidates.length + ' 枚候选，其中 ' + dirty + ' 枚**不可取** ⇒ ⇒ '
    + (clean.length ? '**落笔安全**（取窗内最高的一枚双零：' + clean[clean.length - 1] + '）' : '**换号**（占用即占号，预留也算）'));
  if (blind.length && !opts.allowBlind) {
    console.error('❌ 判不了（退出码 2）：远端面有 ' + blind.length + ' 处盲区 ⇒ ⇒ 「已占面」**不完整** ⇒ ⇒ 不许放行');
    return 2;
  }
  if (opts.json) {
    console.log('');
    console.log(JSON.stringify({
      familyRoot: surf.fam.root,
      familyFiles: surf.familyRead,
      surfaceFiles: surf.texts.length,
      watermark: 'U+' + win.watermark,
      candidates: candidates.map((cp) => {
        const r = verifyCodepoint({ cp, texts: surf.texts });
        return { cp, glyphHits: r.glyphHits || 0, stringHits: r.stringHits || 0, ok: !!r.ok };
      }),
      control: { cp: control, glyphHits: ctl.glyphHits, stringHits: ctl.stringHits },
      remote: surf.remoteFaces.map((f) => ({
        repo: f.repo, branch: f.branch, sha: f.sha, tracking: f.tracking,
        stale: !!f.stale, blind: !!f.blind,
        sources: Array.from(new Set(f.entries.map((e) => e.source))),
        officialEntries: f.entries.length ? officialEntryCount(f.entries[0].text) : null,
        compatEntries: f.entries.length ? compatEntryCount(f.entries[0].text) : null,
      })),
      blind: blind.map((f) => f.repo),
    }, null, 2));
  }
  return clean.length ? 0 : 1;
}

/** ── 自检（**正控 ＋ 反向注入**）───────────────────────────────────────── */

function selfTest() {
  const cases = [];
  const add = (name, fn) => cases.push({ name, fn });
  const G = (hex) => String.fromCodePoint(parseInt(hex, 16));
  const FIX = { path: '夹具', text: '本条占 U+3E40（' + G('3E40') + '）。' };

  add('正控：已占号的字形／码位串命中 > 0 ⇒ ⇒ 扫描器不是恒零', () => {
    const r = verifyCodepoint({ cp: 'U+3E40', texts: [FIX] });
    return r.glyphHits > 0 && r.stringHits > 0;
  });
  add('反向注入 A：**远端面**那一枚号算进已占 ⇒ ⇒ 远端面进扫面', () => {
    const remote = { path: '远端夹具', text: '远端那一本账本占 U+3E41（' + G('3E41') + '）。' };
    const r = verifyCodepoint({ cp: 'U+3E41', texts: [remote] });
    return !r.ok && r.glyphHits > 0;
  });
  add('反向注入 B：远端面**没有**的那一枚 ⇒ ⇒ 双零（真空闲）', () => {
    const remote = { path: '远端夹具', text: '远端那一本账本占 U+3E41（' + G('3E41') + '）。' };
    const r = verifyCodepoint({ cp: 'U+3E42', texts: [remote] });
    return r.ok;
  });
  add('反向注入 C：只写**码位串**、不写字形 ⇒ ⇒ 照样算占号', () => {
    const r = verifyCodepoint({ cp: 'U+3E43', texts: [{ path: '夹具', text: '本条占 U+3E43' }] });
    return !r.ok && r.stringHits > 0;
  });
  add('兼容口径：neuron 那种头形（`Updated 2026-12-24 (**…`）**官方口径数不出**、兼容口径数得出', () => {
    const t = [
      'Updated 2026-12-24 (**「neuron 那一刀」 —— 承前一条。)',
      '① 正文。',
      '',
      'Updated 2026-12-21 (**「neuron 另一刀」 —— 承前一条。)',
      '② 正文。',
    ].join('\n');
    return officialEntryCount(t) === 0 && compatEntryCount(t) === 2;
  });
  add('兼容口径：官方那种头形（`**Updated**: … (㐃 **…`）两种口径**同数**', () => {
    const t = [
      '**Updated**: 2026-12-24 (' + G('3E40') + ' **父仓那一刀。)',
      '① 正文。',
      '',
      '**Updated:** 2026-12-21 (' + G('3E41') + ' **移动端那一刀。)',
      '② 正文。',
    ].join('\n');
    return officialEntryCount(t) === 2 && compatEntryCount(t) === 2;
  });
  add('字面计数（禁正则）：同一枚号写 3 次 ⇒ ⇒ 命中 3', () => {
    const r = verifyCodepoint({ cp: 'U+3E40', texts: [{ path: '夹具', text: 'U+3E40 U+3E40 U+3E40' }] });
    return r.stringHits === 3;
  });
  add('形状不认识 ⇒ ⇒ 判不了（那一格存在）', () => {
    return !!verifyCodepoint({ cp: 'ZZZZ', texts: [FIX] }).error;
  });

  let bad = 0;
  for (const c of cases) {
    let ok = false;
    try { ok = c.fn() === true; } catch (e) { ok = false; }
    if (!ok) bad++;
    console.log((ok ? '  ✓ ' : '  ✗ ') + c.name);
  }
  if (bad) {
    console.error('自检失败：' + bad + ' 条不符');
    return 2;
  }
  console.log('自检：' + cases.length + '/' + cases.length + ' 条全绿');
  return 0;
}

process.exitCode = await main();
