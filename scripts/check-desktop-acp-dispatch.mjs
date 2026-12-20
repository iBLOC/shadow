#!/usr/bin/env node
/**
 * 桌面端的**编码任务派发**只走一条路：**ACP client 形态**（stdio 子进程）。
 *
 * ## 这道闸钉的是什么
 *
 * 2026-12-20 这一刀把桌面端派活的那条路从
 * 「**自己起 opencode serve ＋ HTTP**」换成
 * 「**当 ACP client，起 stdio 子进程**（opencode acp / mcode acp）」。
 *
 * | | 旧形态 | 新形态 |
 * |---|---|---|
 * | 接入 | 自己 spawn opencode serve --port N | spawn opencode acp / mcode acp |
 * | 端口 | **有**（portpicker 随机挑） | **没有**（stdio 管道） |
 * | 协议 | opencode 自家 HTTP /session | ACP（家族既有 client 来说） |
 * | 权限面 | 没有 | **留了插槽**（默认一律不预批） |
 *
 * ## 为什么这道闸值得有
 *
 * 这一族**之前没有任何专项闸**（见报告 §10）⇒ ⇒ 「派活路径有没有偷偷退回
 * 自起服务」「协议层有没有被自己重写一遍」「权限有没有被硬编码成放行」
 * 三件事**全靠人记**⇒ ⇒ 本刀补上。
 *
 * ## 十二条判据
 *
 * 正控六条：接线面在 ＋ 协议层是家族既有实现 ＋ 依赖边开了 acp feature
 * ＋ 派活路径已切 ＋ 失败态可分类 ＋ 前端面在；
 * 负控六条：不自写协议层 ＋ **无端口** ＋ serve 那套**没被删** ＋
 * 权限**不放行** ＋ 默认表**只放原生那两个** ＋ **跨平台**（不许 Windows 专供命令）。
 *
 * ## 用法
 *
 *   node scripts/check-desktop-acp-dispatch.mjs              # 判
 *   node scripts/check-desktop-acp-dispatch.mjs --self-test  # 判据自检（对抗式变异）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 *
 * ⚠️ **这道闸钉的是「当前口径」** —— 将来若要让 Claude Code / Codex 走
 * **第三档**（适配器那档），**必须同刀把本闸改掉**（不许偷偷把适配器
 * 塞进默认表 ⇒ ⇒ 默认表只放**原生 ACP**那两个是当前口径）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 12;

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
export function hits(src, needle) {
  if (!needle || !src) return 0;
  return src.split(needle).length - 1;
}

/**
 * 词边界计数（纯字符串实现 ⇒ ⇒ 不引正则）。
 * ⚠️ 用它盯「不许出现 port 这个**词**」—— 因为 "import" 里也含 port。
 */
export function wordHits(src, word) {
  if (!src || !word) return 0;
  let count = 0;
  let idx = src.indexOf(word);
  while (idx >= 0) {
    const before = idx === 0 ? ' ' : src[idx - 1];
    const after = idx + word.length >= src.length ? ' ' : src[idx + word.length];
    const isWordChar = (c) => /[A-Za-z0-9_]/.test(c);
    if (!isWordChar(before) && !isWordChar(after)) count += 1;
    idx = src.indexOf(word, idx + word.length);
  }
  return count;
}

/**
 * 剥掉 Rust 注释，**保留字符串字面量**。
 *
 * ⚠️ 为什么不能直接搜原文：模块的文档注释里**合法地**提到
 * 「opencode serve --port N」这类旧形态 ⇒ ⇒ 直接搜原文会误伤。
 * ⇒ ⇒ 这一格盯的是**代码**，不是注释。
 * ⚠️ 为什么保留字符串：字符串里出现的 host/port/http 才是真口径
 * （比如把 127.0.0.1 写进字面量）⇒ ⇒ 剥注释时不能把字符串也吃掉。
 */
export function stripRustComments(src) {
  if (!src) return '';
  let out = '';
  let i = 0;
  const n = src.length;
  let inLine = false;
  let inBlock = false;
  let inStr = false;
  while (i < n) {
    const ch = src[i];
    const next = i + 1 < n ? src[i + 1] : '';
    if (inLine) {
      if (ch === NL) { inLine = false; out += ch; }
      i += 1;
      continue;
    }
    if (inBlock) {
      if (ch === '*' && next === '/') { inBlock = false; i += 2; continue; }
      if (ch === NL) out += ch;
      i += 1;
      continue;
    }
    if (inStr) {
      out += ch;
      if (ch === '\\') { out += next; i += 2; continue; }
      if (ch === '"') inStr = false;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') { inLine = true; i += 2; continue; }
    if (ch === '/' && next === '*') { inBlock = true; i += 2; continue; }
    if (ch === '"') { inStr = true; out += ch; i += 1; continue; }
    out += ch;
    i += 1;
  }
  return out;
}

/** 花括号块（从 marker 之后的第一个 { 起，配平到闭括号）。 */
export function stripTestModule(src) {
  if (!src) return '';
  const at = src.indexOf('#[cfg(test)]');
  if (at < 0) return src;
  const modAt = src.indexOf('mod ', at);
  if (modAt < 0) return src.slice(0, at);
  const open = src.indexOf('{', modAt);
  if (open < 0) return src.slice(0, at);
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(0, at) + src.slice(i + 1);
    }
  }
  return src.slice(0, at);
}

export function braceBlockAfter(src, marker) {
  if (!src) return null;
  const at = src.indexOf(marker);
  if (at < 0) return null;
  const open = src.indexOf('{', at);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  return null;
}

/**
 * 纯函数：各源的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const dispatch = sources.dispatch || '';
  const lib = sources.lib || '';
  const cargo = sources.cargo || '';
  const store = sources.store || '';
  const types = sources.types || '';

  const dispatchCode = stripRustComments(stripTestModule(dispatch));
  const libCode = stripRustComments(stripTestModule(lib));

  // A1 —— **接线面在**（派活器 ＋ dispatch 入口）
  if (hits(dispatchCode, 'pub struct AcpDispatcher') === 0
    || hits(dispatchCode, 'pub async fn dispatch') === 0) {
    add('A1', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
      '桌面端的 ACP 派活器不见了（或没有 dispatch 入口）⇒ ⇒ 派活路径没有新形态');
  }

  // A2 —— **协议层是家族既有实现**（不是自己写的 client）
  if (hits(dispatchCode, 'synapse::acp') === 0
    || hits(dispatchCode, 'AcpClient') === 0
    || hits(dispatchCode, 'AcpAgentSpec') === 0) {
    add('A2', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
      '桌面端没有用家族既有的 synapse::acp（AcpClient / AcpAgentSpec）⇒ ⇒ 协议层被重写了一遍');
  }

  // A3 —— **不自写协议层**（方法名不许出现在代码里）
  //
  // ⚠️ 盯的是**代码**（注释剥掉）⇒ ⇒ 文档里讨论协议是合法的，
  //    代码里自己写方法名不是。
  for (const m of ['session/new', 'session/prompt', 'session/update', 'session/cancel', 'session/request_permission']) {
    if (hits(dispatchCode, m) > 0) {
      add('A3', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
        '代码里出现了 ACP 方法名「' + m + '」⇒ ⇒ 协议层在自己写 ⇒ ⇒ 违反「不自建外部协议适配层」');
    }
  }

  // A4 —— **依赖边**：synapse 的 acp feature 开着
  const synapseLine = (cargo.split(NL).find((l) => l.trim().startsWith('synapse =')) || '');
  if (hits(synapseLine, 'features') === 0 || hits(synapseLine, '"acp"') === 0) {
    add('A4', 'shadow-desktop/src-tauri/Cargo.toml',
      '桌面端的 synapse 依赖没开 acp feature ⇒ ⇒ 桌面端拿不到家族既有的 ACP client');
  }

  // A5 —— **无端口**（结构事实）
  //
  // ⚠️ 用词边界计数："import" 里也含 port ⇒ ⇒ 不能裸计数。
  if (wordHits(dispatchCode, 'port') > 0 || wordHits(dispatchCode, 'host') > 0) {
    add('A5', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
      'ACP 派活面里出现了 port / host ⇒ ⇒ 又长出监听面 ⇒ ⇒ ACP 是 stdio 形态，不该有端口');
  }
  for (const m of ['pick_unused_port', '127.0.0.1', 'http://', 'reqwest']) {
    if (hits(dispatchCode, m) > 0) {
      add('A5', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
        'ACP 派活面里出现了「' + m + '」⇒ ⇒ 又长出监听面 ⇒ ⇒ 协议面必须是 stdio');
    }
  }

  // A6 —— **派活路径已切**到 ACP
  const wfBlock = braceBlockAfter(libCode, 'async fn workflow_execute_step');
  if (!wfBlock) {
    add('A6', 'shadow-desktop/src-tauri/src/lib.rs',
      'workflow_execute_step 不见了 ⇒ ⇒ 派活路径没有新形态');
  } else {
    if (hits(wfBlock, 'acp_dispatcher') === 0 || hits(wfBlock, 'dispatch') === 0) {
      add('A6', 'shadow-desktop/src-tauri/src/lib.rs',
        'workflow_execute_step 没走 acp_dispatcher ⇒ ⇒ 派活路径还是旧形态');
    }
    for (const m of ['opencode_manager', 'create_session', 'send_message']) {
      if (hits(wfBlock, m) > 0) {
        add('A6', 'shadow-desktop/src-tauri/src/lib.rs',
          'workflow_execute_step 里还有「' + m + '」⇒ ⇒ 派活路径仍然依赖自起的 serve ＋ HTTP');
      }
    }
  }

  // A7 —— **serve 那套没被删**（能力保留，退役另开一刀）
  if (!existsSync(join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'opencode_manager.rs'))) {
    add('A7', 'shadow-desktop/src-tauri/src/opencode_manager.rs',
      'opencode_manager.rs 不见了 ⇒ ⇒ 这一刀把 serve 那套删了 ⇒ ⇒ 退役是另开一刀，不许混进来');
  }
  for (const cmd of ['opencode_launch', 'opencode_install', 'opencode_stop']) {
    if (hits(libCode, cmd) === 0) {
      add('A7', 'shadow-desktop/src-tauri/src/lib.rs',
        'Tauri 命令「' + cmd + '」不见了 ⇒ ⇒ serve 那套的装机／停止面被提前退役了');
    }
  }

  // A8 —— **权限面留位，且不放行**
  if (hits(dispatchCode, 'trait AcpPermissionBroker') === 0
    || hits(dispatchCode, 'DenyAllPermissions') === 0) {
    add('A8', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
      '权限插槽不见了 ⇒ ⇒ 第二档没有位置插权限回包');
  }
  const brokerBlock = braceBlockAfter(dispatchCode, 'impl AcpPermissionBroker for DenyAllPermissions');
  if (!brokerBlock || hits(brokerBlock, 'AcpPermissionDecision::Deny') === 0) {
    add('A8', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
      '默认 broker 不是一律 Deny ⇒ ⇒ 权限被硬编码成放行了');
  } else if (hits(brokerBlock, 'AcpPermissionDecision::Allow') > 0) {
    add('A8', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
      '默认 broker 里有 Allow ⇒ ⇒ 权限被硬编码成放行了');
  }

  // A9 —— **失败态可分类**
  for (const v of ['AgentNotFound', 'Connect', 'NoFinalEvent', 'AgentError', 'Timeout', 'Cancelled']) {
    if (hits(dispatchCode, v) === 0) {
      add('A9', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
        '错误分类少了「' + v + '」⇒ ⇒ 失败态没法逐类区分 ⇒ ⇒ 前端给不出不同的失败出口');
    }
  }

  // A10 —— **默认表只放原生 ACP 那两个**
  //
  // ⚠️ claude / codex 走的是第三档（适配器），zcode 是不接 ⇒ ⇒
  //    这三个词出现在默认表里 ⇒ ⇒ 口径漂了。
  for (const m of ['claude-agent-acp', 'codex-acp', 'zcode']) {
    if (hits(dispatchCode, m) > 0) {
      add('A10', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
        '默认 agent 表里出现了「' + m + '」⇒ ⇒ 口径漂了（当前只有原生 ACP 那两个）');
    }
  }
  if (hits(dispatchCode, '"opencode"') === 0 || hits(dispatchCode, '"mcode"') === 0) {
    add('A10', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
      '默认 agent 表里没有 opencode / mcode ⇒ ⇒ 原生 ACP 那两个没接上');
  }
  if (hits(dispatchCode, '"acp"') === 0) {
    add('A10', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
      '默认 agent 表不是走 acp 子命令 ⇒ ⇒ 形态错了');
  }

  // A11 —— **跨平台**（不许 Windows 专供命令）
  for (const m of ['powershell', 'netsh', 'taskkill', 'cmd /c', 'cmd.exe']) {
    if (hits(dispatchCode, m) > 0) {
      add('A11', 'shadow-desktop/src-tauri/src/acp_dispatch.rs',
        'ACP 派活面里出现了「' + m + '」⇒ ⇒ Windows 专供 ⇒ ⇒ 桌面端要跑在 Ubuntu 等平台');
    }
  }

  // A12 —— **前端面**在，且 agent 表**没有端口格**
  if (hits(store, 'acp_dispatch_task') === 0 || hits(store, 'acp_list_agents') === 0) {
    add('A12', 'shadow-desktop/src/stores/acpStore.ts',
      '前端没有 ACP 派活面（acp_dispatch_task / acp_list_agents）⇒ ⇒ 新形态只有后端，前端还在旧路上');
  }
  const entryBlock = braceBlockAfter(types, 'export interface AcpAgentEntry');
  if (!entryBlock) {
    add('A12', 'shadow-desktop/src/types/index.ts',
      '前端类型里没有 AcpAgentEntry ⇒ ⇒ ACP 面没有类型');
  } else if (hits(entryBlock, 'port') > 0 || hits(entryBlock, 'endpoint') > 0) {
    add('A12', 'shadow-desktop/src/types/index.ts',
      'AcpAgentEntry 里带着 port / endpoint ⇒ ⇒ ACP 是 stdio 形态，不该有端口');
  }

  return findings;
}

/** 读不到的源 ⇒ ⇒ 退出码 2（**判不了**，不是「没问题」）。 */
function readSource(label, path) {
  if (!existsSync(path)) return { missing: label };
  try {
    return { text: readFileSync(path, 'utf8') };
  } catch (error) {
    return { missing: label + '（读不出来：' + error.message + '）' };
  }
}

function main() {
  const reads = [
    ['dispatch', 'shadow-desktop/src-tauri/src/acp_dispatch.rs', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'acp_dispatch.rs')],
    ['lib', 'shadow-desktop/src-tauri/src/lib.rs', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'src', 'lib.rs')],
    ['cargo', 'shadow-desktop/src-tauri/Cargo.toml', join(REPO_ROOT, 'shadow-desktop', 'src-tauri', 'Cargo.toml')],
    ['store', 'shadow-desktop/src/stores/acpStore.ts', join(REPO_ROOT, 'shadow-desktop', 'src', 'stores', 'acpStore.ts')],
    ['types', 'shadow-desktop/src/types/index.ts', join(REPO_ROOT, 'shadow-desktop', 'src', 'types', 'index.ts')],
  ];

  const missing = [];
  const sources = {};
  for (const row of reads) {
    const got = readSource(row[1], row[2]);
    if (got.missing) {
      missing.push(got.missing);
      continue;
    }
    sources[row[0]] = got.text;
  }

  if (missing.length > 0) {
    console.error('❌ 判不了：这些源没读全 ⇒ ⇒ 这一格**没验成**（≠ 没问题）');
    for (const m of missing) console.error('   · ' + m);
    process.exit(2);
  }

  const findings = evaluate(sources);
  const broken = new Set(findings.map((f) => f.rule));
  const passed = RULE_COUNT - broken.size;
  if (findings.length === 0) {
    console.log('✅ 桌面端编码任务派发只走 ACP client 形态（stdio 子进程）：' + passed + '/' + RULE_COUNT + ' 条判据全过');
    console.log('   · 正控：接线面在 ＋ 协议层用家族既有 synapse::acp ＋ acp feature 开着 ＋ 派活路径已切 ＋ 失败态可分类 ＋ 前端面在');
    console.log('   · 负控：不自写协议层 ＋ 无端口 ＋ serve 那套没被删 ＋ 权限不放行 ＋ 默认表只放原生那两个 ＋ 跨平台');
    process.exit(0);
  }
  console.error('❌ 桌面端编码任务派发只走 ACP client 形态（stdio 子进程）：' + passed + '/' + RULE_COUNT + ' 条判据全过');
  for (const f of findings) {
    console.error('   · [' + f.rule + '] ' + f.file + ' ⇒ ⇒ ' + f.detail);
  }
  process.exit(1);
}

/** 自检：合成夹具 ⇒ ⇒ 一份合规 ＋ 每条判据各一道坏法（掏空 ⇒ 必红）。 */
function selfTest() {
  const good = {
    dispatch: [
      'use synapse::acp::{AcpAgentSpec, AcpClient, AcpError};',
      '// 文档注释里可以提「opencode serve --port N」这种旧形态。',
      'pub struct AcpDispatcher { agents: BTreeMap<String, AcpAgentEntry> }',
      'pub async fn dispatch(&self, agent_id: &str, task: &str) -> Result<AcpDispatchOutcome, AcpDispatchError> { let _ = (agent_id, task); Ok(AcpDispatchOutcome { agent: String::new(), text: String::new(), tool_calls: vec![], stop_reason: None, duration_ms: 0, events: vec![], permission_denied: vec![] }) }',
      'pub trait AcpPermissionBroker: Send + Sync { fn decide(&self, request: &AcpPermissionRequest) -> AcpPermissionDecision; }',
      'pub struct DenyAllPermissions;',
      'impl AcpPermissionBroker for DenyAllPermissions { fn decide(&self, _request: &AcpPermissionRequest) -> AcpPermissionDecision { AcpPermissionDecision::Deny } }',
      'pub enum AcpDispatchError { AgentNotFound(String, String), Connect { agent: String, reason: String }, NoFinalEvent(String), AgentError { agent: String, reason: String }, Timeout { agent: String, timeout_ms: u64 }, Cancelled(String) }',
      'pub fn default_agents() -> Vec<AcpAgentEntry> { vec![ AcpAgentEntry { id: "opencode".to_string(), command: "opencode".to_string(), args: vec!["acp".to_string()], env: BTreeMap::new(), timeout_secs: 600 }, AcpAgentEntry { id: "mcode".to_string(), command: "mcode".to_string(), args: vec!["acp".to_string()], env: BTreeMap::new(), timeout_secs: 600 } ] }',
    ].join(NL),
    lib: [
      'async fn workflow_execute_step(state: State<\'_, AppState>, _task_id: String, step: PlanStep) -> Result<String, String> {',
      '  let agent_id = acp_dispatch::acp_agent_id_for(&step.agent_type).unwrap_or("opencode");',
      '  let outcome = state.acp_dispatcher.dispatch(agent_id, &step.description).await?;',
      '  Ok(outcome.text)',
      '}',
      '            opencode_launch,',
      '            opencode_install,',
      '            opencode_stop,',
    ].join(NL),
    cargo: 'synapse = { path = "../../../../../synapse", features = ["acp"] }',
    store: "const agents = await safeInvoke<AcpAgentEntry[]>('acp_list_agents'); const outcome = await safeInvoke<AcpDispatchOutcome>('acp_dispatch_task', { agentId, task });",
    types: [
      'export interface AcpAgentEntry {',
      '  id: string;',
      '  command: string;',
      '  args: string[];',
      '  timeout_secs: number;',
      '}',
    ].join(NL),
  };

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const mutate = (base, fn) => {
    const c = clone(base);
    fn(c);
    return c;
  };

  const broken = [
    ['A1', '派活器不见了', mutate(good, (c) => { c.dispatch = c.dispatch.replace('pub struct AcpDispatcher', 'pub struct SomethingElse'); })],
    ['A1', 'dispatch 入口不见了', mutate(good, (c) => { c.dispatch = c.dispatch.replace('pub async fn dispatch', 'pub async fn send'); })],
    ['A2', '协议层换成自己写的 client', mutate(good, (c) => { c.dispatch = c.dispatch.replace('use synapse::acp::{AcpAgentSpec, AcpClient, AcpError};', 'use agent_client_protocol::Client;'); })],
    ['A3', '代码里自己写 ACP 方法名', mutate(good, (c) => { c.dispatch += NL + 'const _METHOD: &str = "session/new";'; })],
    ['A4', 'synapse 没开 acp feature', mutate(good, (c) => { c.cargo = 'synapse = { path = "../../../../../synapse" }'; })],
    ['A5', '又长出端口', mutate(good, (c) => { c.dispatch += NL + 'let port: u16 = 3000;'; })],
    ['A5', '又长出监听面', mutate(good, (c) => { c.dispatch += NL + 'let url = "http://127.0.0.1:3000";'; })],
    ['A6', '派活路径退回旧形态', mutate(good, (c) => { c.lib = c.lib.replace('state.acp_dispatcher.dispatch(agent_id, &step.description)', 'state.opencode_manager.send_message(&instance.id, &session_id, &step.description)'); })],
    ['A7', 'serve 那套被提前退役', mutate(good, (c) => { c.lib = c.lib.replace('            opencode_install,' + NL, ''); })],
    ['A8', '权限被硬编码成放行', mutate(good, (c) => { c.dispatch = c.dispatch.replace('AcpPermissionDecision::Deny }', 'AcpPermissionDecision::Allow }'); })],
    ['A8', '权限插槽不见了', mutate(good, (c) => { c.dispatch = c.dispatch.replace('pub trait AcpPermissionBroker', 'pub trait NotAPermissionBroker'); })],
    ['A9', '失败态少一类', mutate(good, (c) => { c.dispatch = c.dispatch.replace('Timeout { agent: String, timeout_ms: u64 }, ', ''); })],
    ['A10', '默认表混进适配器', mutate(good, (c) => { c.dispatch += NL + 'const _ADAPTER: &str = "claude-agent-acp";'; })],
    ['A10', '默认表漏掉原生那两个', mutate(good, (c) => { c.dispatch = c.dispatch.replaceAll('"mcode"', '"codex"'); })],
    ['A11', '用了 Windows 专供命令', mutate(good, (c) => { c.dispatch += NL + 'let _cmd = "powershell";'; })],
    ['A12', '前端没有 ACP 面', mutate(good, (c) => { c.store = 'export const useAcpStore = create(() => ({}));'; })],
    ['A12', '前端 agent 表带端口格', mutate(good, (c) => { c.types = c.types.replace('  timeout_secs: number;', '  timeout_secs: number;' + NL + '  port: number;'); })],
  ];

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  check('合规夹具 ⇒ 零条发现', evaluate(good).length === 0);

  // ⚠️ 剥注释：文档注释里合法提到旧形态（--port N）⇒ ⇒ 不能误伤。
  check('剥注释：文档里的 --port 不算端口（正控）',
    wordHits(stripRustComments(good.dispatch), 'port') === 0);

  // ⚠️ 生命周期 ('a) 不是字符字面量 —— 否则一路吞到下一个引号，
  //    后面的注释就全没剥掉（这一条是那次误报的根因）。
  check('剥注释：生命周期不吞注释（正控）',
    stripRustComments("fn f(s: State<'_, AppState>) { // port 在这里\n let x = 1; }").indexOf('port') < 0);

  // ⚠️ 词边界：import 里也含 port ⇒ ⇒ 裸计数会误伤。
  check('词边界：import 里的 port 不算端口（正控）',
    wordHits(stripRustComments('use std::process::Command; // import 工具'), 'port') === 0);

  // ⚠️ 字符串字面量要留着：把监听地址写进字面量也是长出监听面。
  check('剥注释保留字符串字面量（正控）',
    hits(stripRustComments('let u = "http://127.0.0.1";'), '127.0.0.1') === 1);

  for (const row of broken) {
    const findings = evaluate(row[2]);
    const hit = findings.some((f) => f.rule === row[0]);
    check('坏法「' + row[1] + '」⇒ 当场逮到 ' + row[0] + '（发现 ' + findings.length + ' 条）', hit);
  }

  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 判据自检没过');
    process.exit(1);
  }
  process.exit(0);
}

const invokedDirectly = process.argv[1] && String(process.argv[1]).endsWith('check-desktop-acp-dispatch.mjs');
if (invokedDirectly) {
  if (process.argv.includes('--self-test')) {
    selfTest();
  } else {
    main();
  }
}
