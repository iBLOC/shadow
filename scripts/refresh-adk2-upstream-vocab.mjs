#!/usr/bin/env node
/**
 * ADK 2.0 官方词表快照的**刷新器** —— 「与官方同名」这一族的治法
 * ============================================================================
 *
 * ## 它解决什么
 *
 * 用户指令（逐字）：「adk2.0兼容尽量与官方一致使用官方相同的名词」。
 *
 * ⇒ ⇒ 「我们与官方一致」这句话，在**没有一手快照**之前，是**没有证据的**：
 *   我们说 `WorkflowEvent`，官方叫 `Event`；我们序列化 `node_info`，
 *   官方是 `nodeInfo`；我们的 `NodeInfo` 与官方 `NodeInfo` **同名不同义**
 *   （我们的 = 谁/哪个 workflow/第几次；官方的 = path/messageAsOutput/outputFor）
 *   ⇒ ⇒ 「同名不同义」比「不同名」更危险。
 *
 * 本脚本把官方词表**取成仓内快照**（JSON）⇒ ⇒ 闸
 * （scripts/check-adk2-official-names.mjs）就能**对着官方**判
 * 「我们的每一个名字都在官方词表里」。
 *
 * ⚠️ **快照是脚本产物，不是手打的** —— 手打字段名，人眼迟早抄错一个
 *   ⇒ ⇒ 抽取只认「Go 源码里逐字存在的 struct 字段 + json tag」。
 *
 * ⚠️ **一手取自 `google/adk-go` main 分支**（官方 Go 实现）+ 取 commit sha
 *   作取证元数据 ⇒ ⇒ 快照能回答「这是哪一版官方的」。
 *
 * ## 用法
 *
 *   node scripts/refresh-adk2-upstream-vocab.mjs            # 抓上游并写快照
 *   node scripts/refresh-adk2-upstream-vocab.mjs --check      # 只比对，不写（CI 友好）
 *
 *   node scripts/refresh-adk2-upstream-vocab.mjs --input-dir .local/adk2-upstream
 *   node scripts/refresh-adk2-upstream-vocab.mjs --input-dir .local/adk2-upstream --commit <sha>
 *
 * ⚠️ **`--input-dir` 为什么存在**：本机到 `raw.githubusercontent.com` 的连接会被
 *   重置（实测 `ECONNRESET`，而 npm registry 通）⇒ ⇒ 抓取那一段由**能出网
 *   的那一侧**完成（取回的原文逐字存进该目录），**解析与写快照仍然由本脚本做**
 *   ⇒ ⇒ 快照仍然是**脚本产物**，不是手打的。
 *
 * ⚠️ **需要网络** ⇒ ⇒ 它**不是闸**（闸不许依赖网络）⇒ ⇒ 它的名字不叫
 *   `check-*.mjs` ⇒ ⇒ 不进闸纪律的分母（见 scripts/check-gate-discipline.mjs）。
 *
 * 退出码：**0 绿（已写／一致）/ 1 红（有差异且 --check）/ 2 判不了（取不到上游）**。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SNAPSHOT_REL = 'fixtures/adk2/adk2_official_vocab.json';

const RAW = 'https://raw.githubusercontent.com/google/adk-go/main/';
const API = 'https://api.github.com/repos/google/adk-go/commits/main';

/** 我们关心的官方文件（**路径相对于仓库根**，逐字）。 */
export const UPSTREAM_FILES = [
  'session/session.go',
  'workflow/config.go',
  'workflow/state.go',
  'workflow/workflow.go',
  'workflow/request_input.go',
  // ⚠️ **`platform` 包**：官方把「现在」与「id」做成**可注入的 provider**
  //   （`platform.WithTimeProvider` / `platform.WithUUIDProvider`）⇒ ⇒ 官方
  //   `NewEvent(ctx, …)` 从 **ctx** 上取 ⇒ ⇒ 那句注释逐字写着「deterministic,
  //   replay-safe events」⇒ ⇒ 这一族是**官方名词**，必须进快照。
  'platform/time.go',
  'platform/uuid.go',
];

/** 我们要抽的官方 struct（**逐字**的名字）。 */
export const WANTED_STRUCTS = ['Event', 'NodeInfo', 'RequestInput', 'NodeConfig', 'RetryConfig', 'NodeState', 'EventActions'];

/**
 * 剥掉 GitHub API 响应外面那层 markdown 围栏。
 * ⚠️ **真撞过**：某些取回通道会把 JSON 包在 ```json … ``` 里
 *   ⇒ ⇒ 直接 JSON.parse 会炸 ⇒ ⇒ 先剥再解。
 */
export function stripFence(text) {
  const m = /```(?:json)?\s*([\s\S]*?)\s*```/.exec(text);
  return m ? m[1] : text;
}

/**
 * 抽 Go 的 struct 字段。
 * ⚠️ **不设长度下限**（承 AG-UI 那次的教训）：字段名短也照样是官方的。
 * ⚠️ **只认带 `json:"..."` tag 的行去拿 JSON 名**；没有 tag 的字段
 *   （`NodeConfig` / `RetryConfig` 就是这样）**照收**，但 `json` 记 null
 *   ⇒ ⇒ 「官方没有 wire 名」这件事本身也是信息。
 */
export function parseGoStructs(source) {
  const structs = {};
  const re = /^type\s+([A-Z]\w*)\s+struct\s*\{/gm;
  let m;
  while ((m = re.exec(source))) {
    const name = m[1];
    const open = source.indexOf('{', m.index);
    const close = source.indexOf('\n}', open);
    if (open < 0 || close < 0) continue;
    const body = source.slice(open + 1, close);
    const fields = [];
    for (const line of body.split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('//')) continue;
      // ⚠️ **类型可以含空格**（官方 `ShouldRetry func(error) bool` 就是）⇒ ⇒
      //   类型段必须吃到「反引号 tag 之前」为止 ⇒ ⇒ 否则官方那个字段会被静默丢掉。
      const fm = /^([A-Z]\w*)\s+(.+?)(?:\s+`([^`]*)`)?\s*$/.exec(t);
      if (!fm) continue;
      const goName = fm[1];
      const goType = fm[2];
      const tag = fm[3] || '';
      let json = null;
      let omitempty = false;
      const jm = /json:"([^"]*)"/.exec(tag);
      if (jm) {
        const parts = jm[1].split(',');
        json = parts[0];
        omitempty = parts.slice(1).includes('omitempty');
      }
      fields.push({ go: goName, type: goType, json, omitempty });
    }
    structs[name] = { name, fields };
  }
  return structs;
}

/** 抽官方导出的**函数**名（`func X(...)`）—— platform 的 provider 靠它认。 */
export function parseGoFuncNames(source) {
  const out = [];
  const re = /^func\s+([A-Z]\w*)\s*\(/gm;
  let m;
  while ((m = re.exec(source))) out.push(m[1]);
  return out;
}

/**
 * 抽官方某个函数的**函数体**（按大括号配对）。
 * ⚠️ **只取函数体，不取整个文件** ⇒ ⇒ 「`NewEvent` 里到底调了 `platform` 的
 *   哪一个」这件事**必须**从那一段里读 ⇒ ⇒ 不许靠「我记得源码长什么样」。
 */
export function parseGoFuncBody(source, name) {
  const re = new RegExp('^func\\s+' + name + '\\s*\\([^)]*\\)[^{\\n]*\\{', 'm');
  const m = re.exec(source);
  if (!m) return null;
  const start = source.indexOf('{', m.index);
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start + 1, i);
    }
  }
  return null;
}

/** 官方 `NewEvent` 里调了 `platform` 的哪几个（**逐字**，不去重顺序）⇒ ⇒ 真相源。 */
export function parsePlatformCalls(source) {
  const body = parseGoFuncBody(source, 'NewEvent');
  if (!body) return [];
  const out = [];
  const re = /platform\.(\w+)/g;
  let m;
  while ((m = re.exec(body))) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

/** 抽官方导出的类型名（`type X ...`）—— 路由家族靠它认。 */
export function parseGoTypeNames(source) {
  const out = [];
  const re = /^type\s+([A-Z]\w*)\b/gm;
  let m;
  while ((m = re.exec(source))) out.push(m[1]);
  return out;
}

/** 抽官方 `var Default Route = …` 这种**哨兵变量**。 */
export function parseGoRouteSentinel(source) {
  const m = /^var\s+(\w+)\s+Route\b/m.exec(source);
  return m ? m[1] : null;
}

/** 从本地目录读上游原文（离线档；文件逐字是上游内容）。 */
export function readUpstreamDir(dir) {
  const files = {};
  for (const f of UPSTREAM_FILES) {
    const p = join(dir, f);
    if (!existsSync(p)) throw new Error('本地副本缺这个文件：' + p);
    files[f] = readFileSync(p, 'utf8');
  }
  return { files, commit: null, committedAt: null };
}

/** 取上游全部文件（一手；不经 shell）。 */
export async function fetchUpstream() {
  const files = {};
  for (const f of UPSTREAM_FILES) {
    const res = await fetch(RAW + f);
    if (!res.ok) throw new Error('取不到 ' + f + '（HTTP ' + res.status + '）');
    files[f] = await res.text();
  }
  let commit = null;
  let committedAt = null;
  try {
    const res = await fetch(API, { headers: { accept: 'application/vnd.github+json' } });
    if (res.ok) {
      const j = JSON.parse(stripFence(await res.text()));
      commit = j.sha || null;
      committedAt = (j.commit && j.commit.committer && j.commit.committer.date) || null;
    }
  } catch {
    // 取不到 sha 不影响词表本身 ⇒ ⇒ 只降级取证元数据，不判不了。
  }
  return { files, commit, committedAt };
}

/** 把上游源码揉成快照。 */
export function buildSnapshot(upstream) {
  const structs = {};
  for (const [file, src] of Object.entries(upstream.files)) {
    for (const [name, st] of Object.entries(parseGoStructs(src))) {
      structs[name] = { ...st, file };
    }
  }
  const wanted = {};
  for (const name of WANTED_STRUCTS) {
    if (!structs[name]) throw new Error('上游没有这个 struct：' + name);
    wanted[name] = structs[name];
  }
  const wf = upstream.files['workflow/workflow.go'] || '';
  const typeNames = parseGoTypeNames(wf);
  const routeTypes = typeNames.filter((n) => n.endsWith('Route') || n === 'Route');
  const sentinel = parseGoRouteSentinel(wf);
  // ⚠️ **`platform` 包**：官方那两个 provider 的**类型**与**函数**名。
  const platformSrc = (upstream.files['platform/time.go'] || '') + '\n' + (upstream.files['platform/uuid.go'] || '');
  const platformTypes = parseGoTypeNames(platformSrc).filter((n) => n === 'TimeProvider' || n === 'UUIDProvider');
  const platformFuncs = parseGoFuncNames(platformSrc).filter((n) => ['WithTimeProvider', 'WithUUIDProvider', 'Now', 'NewUUID'].includes(n));
  // ⚠️ 官方 `NewEvent` 到底调了 `platform` 的哪几个 ⇒ ⇒ **从函数体里读**。
  const eventPlatformCalls = parsePlatformCalls(upstream.files['session/session.go'] || '');
  return {
    repo: 'google/adk-go',
    branch: 'main',
    commit: upstream.commit,
    committedAt: upstream.committedAt,
    retrievedAt: new Date().toISOString().slice(0, 10),
    source: { kind: 'github-raw', base: RAW, files: UPSTREAM_FILES },
    structs: wanted,
    route: { types: routeTypes, defaultSentinel: sentinel },
    platform: { types: platformTypes, funcs: platformFuncs },
    eventPlatformCalls,
  };
}

function diffSnapshot(old, now) {
  const changes = [];
  for (const [name, st] of Object.entries(now.structs)) {
    const before = old.structs && old.structs[name];
    if (!before) {
      changes.push('新增 struct ' + name);
      continue;
    }
    const b = new Set(before.fields.map((f) => f.go));
    const a = new Set(st.fields.map((f) => f.go));
    for (const f of a) if (!b.has(f)) changes.push(name + '.' + f + ' 新增');
    for (const f of b) if (!a.has(f)) changes.push(name + '.' + f + ' 删除');
  }
  // ⚠️ **`platform` 那一族也要比** ⇒ ⇒ 否则官方改了 provider 的名词，
  //   `--check` 照样说「一致」⇒ ⇒ 快照就会过期。
  const pOld = (old.platform && old.platform.types) || [];
  const pNow = (now.platform && now.platform.types) || [];
  for (const n of pNow) if (!pOld.includes(n)) changes.push('platform 类型 ' + n + ' 新增');
  for (const n of pOld) if (!pNow.includes(n)) changes.push('platform 类型 ' + n + ' 删除');
  const fOld = (old.platform && old.platform.funcs) || [];
  const fNow = (now.platform && now.platform.funcs) || [];
  for (const n of fNow) if (!fOld.includes(n)) changes.push('platform 函数 ' + n + ' 新增');
  for (const n of fOld) if (!fNow.includes(n)) changes.push('platform 函数 ' + n + ' 删除');
  const cOld = old.eventPlatformCalls || [];
  const cNow = now.eventPlatformCalls || [];
  if (cOld.join(',') !== cNow.join(',')) {
    changes.push('NewEvent 调的 platform 函数变了：' + (cOld.join(',') || '无') + ' → ' + (cNow.join(',') || '无'));
  }
  return changes;
}

async function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const inputDir = (args.find((a) => a.startsWith('--input-dir=')) || '').slice('--input-dir='.length)
    || (args.includes('--input-dir') ? args[args.indexOf('--input-dir') + 1] : '');
  const commitArg = (args.find((a) => a.startsWith('--commit=')) || '').slice('--commit='.length)
    || (args.includes('--commit') ? args[args.indexOf('--commit') + 1] : '');
  const snapshotPath = join(REPO_ROOT, SNAPSHOT_REL);
  let snapshot;
  try {
    const upstream = inputDir ? readUpstreamDir(resolve(REPO_ROOT, inputDir)) : await fetchUpstream();
    if (commitArg) upstream.commit = commitArg;
    snapshot = buildSnapshot(upstream);
  } catch (error) {
    console.error('❌ 判不了：取不到上游 ⇒ ⇒ ' + (error && error.message ? error.message : String(error)));
    process.exit(2);
  }
  const eventFields = snapshot.structs.Event.fields.filter((f) => f.json).map((f) => f.json);
  const old = existsSync(snapshotPath) ? JSON.parse(readFileSync(snapshotPath, 'utf8')) : null;
  if (checkOnly) {
    if (!old) {
      console.error('❌ 没有快照 ⇒ ⇒ 跑一次不带 --check 的刷新');
      process.exit(1);
    }
    const changes = diffSnapshot(old, snapshot);
    const commitChanged = old.commit !== snapshot.commit;
    if (changes.length || commitChanged) {
      console.error('❌ 快照与上游不一致（commit ' + (old.commit || '?') + ' → ' + (snapshot.commit || '?') + '）');
      for (const c of changes) console.error('   · ' + c);
      if (!changes.length) console.error('   · 字段没变，但 commit 变了 ⇒ ⇒ 跑一次不带 --check 的刷新');
      process.exit(1);
    }
    console.log('✅ 快照与上游一致（commit ' + (snapshot.commit || '?') + ' ／ 事件字段 ' + eventFields.length + ' 个）');
    process.exit(0);
  }
  mkdirSync(join(REPO_ROOT, 'fixtures', 'adk2'), { recursive: true });
  writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  console.log('✅ 已写快照：' + SNAPSHOT_REL);
  console.log('   · 上游 commit ' + (snapshot.commit || '?') + '（' + (snapshot.committedAt || '?') + '）');
  console.log('   · 官方 Event 的 wire 字段：' + eventFields.join(', '));
  console.log('   · 官方路由家族：' + snapshot.route.types.join(', ') + ' ／ 哨兵 ' + snapshot.route.defaultSentinel);
}

if (process.argv[1] && process.argv[1].endsWith('refresh-adk2-upstream-vocab.mjs')) {
  main().catch((error) => {
    console.error('❌ 判不了：' + (error && error.message ? error.message : String(error)));
    process.exit(2);
  });
}