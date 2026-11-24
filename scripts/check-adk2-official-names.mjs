#!/usr/bin/env node
/**
 * ADK 2.0 **官方名词对齐闸**
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 用户指令（逐字）：「adk2.0兼容尽量与官方一致使用官方相同的名词」。
 *
 * ⇒ ⇒ 「与官方一致」这句话必须有**证据**，否则它只是一句口号。本闸对着
 *   **官方一手快照**（`fixtures/adk2/adk2_official_vocab.json`，**脚本产物**：
 *   `scripts/refresh-adk2-upstream-vocab.mjs` —— 一手取自 `google/adk-go` main）
 *   判我们的事件面与请求输入面**用的是不是官方的名字**。
 *
 * ## 为什么「同名不同义」比「不同名」更危险
 *
 * 我们的 `NodeInfo` 与官方 `NodeInfo` **同名** ⇒ ⇒ 读代码的人会以为它们是
 * 同一个东西 ⇒ ⇒ 而我们的字段是「谁 / 哪个 workflow / 第几次」，官方的是
 * 「path / messageAsOutput / outputFor」⇒ ⇒ **同名不同义**比改名危险得多
 * ⇒ ⇒ 本闸把 `NodeInfo`／`RequestInput` 的 wire 字段集合**钉死成官方那一份**
 * （不多不少）。
 *
 * ## 十四条
 *
 *   N1 官方快照自洽（五个 struct 在位 ＋ `interruptId` 必填）
 *   N2 事件**类型名**对齐官方（官方叫 `Event` ⇒ 旧名 `WorkflowEvent` 不许回来）
 *   N3 事件字段名 ⊆ 官方 ＋ 我们实现的那几个必须齐
 *   N4 官方标了「必填」的字段不许被 `skip_serializing_if` 跳过
 *   N5 `NodeInfo` 的 wire 字段集合 == 官方那三个（**同名不同义**的治法）
 *   N6 `RequestInput` 的 wire 字段集合 == 官方那四个
 *   N7 `routes` 是**字符串**数组（官方 `[]string`）
 *   N8 配置字段名对齐官方（`retry_config` / `backoff_factor` …）
 *   N9 **负控**：端脑不许再写旧的 wire 名（`"node_info"` 那种字面量）
 *   N10 路由家族**逐字官方**（`Route`／`StringRoute`／`IntRoute`／`BoolRoute`／
 *        `MultiRoute` ＋ `Default` 哨兵；旧名 `RouteValue`／`RouteMatcher` 不许回来）
 *   N11 匹配按官方那枚**字符串**（官方 `matchRoute` = `slices.Contains(event.Routes, …)`）
 *   N12 官方 `Default` 哨兵**自己恒不匹配**（`defaultRoute.Matches` 恒 false）
 *   N13 官方 `Event` 的**必上线字段**（非 omitempty：id／timestamp／invocationId／author／actions）
 *        **必须在我们的事件上出现** ⇒ ⇒ 缺席＝官方消费者读到零值
 *   N14 官方 `EventActions` 的两个 delta 字段**必须出场**（哪怕空对象）⇒ ⇒ 缺席＝整条事件被带走
 *   N15 官方那族「时间／UUID provider 可注入」⇒ 名词逐字 ＋ 事件构造走 provider
 *   N16 端脑宿主补的事件走**同一个**平台 ＋ 平台真到引擎
 *   N17 **旧引擎不许回来**（P4a 刀，2026-11-20）：`compose::graph`／`tool_node`／
 *        `chain`／`node`／`state`／`checkpoint` 那一族 ＋ `adk::multiagent` 那一族
 *        ＋ `GraphReActAgent`／`agent::react` —— 已随新引擎整体退休 ⇒ ⇒ 任何一个
 *        名字在 synapse 源码（剥注释后）重新出现 ＝ 旧面回归
 *
 * ⚠️ **方向是「我们 ⊆ 官方」**，不是「我们 = 官方」⇒ ⇒ 官方多出来的字段
 *   （`id` / `timestamp` / `invocationId` / `branch` / `actions` /
 *   `longRunningToolIds`）**不是缺陷**，只是「我们还没用」。
 *
 * ⚠️ **判据的形状不许靠「我记得源码长什么样」** —— 本闸**解析** Rust 源码里
 *   逐字存在的 `#[serde(rename = "…")]` ＋ `skip_serializing_if` ⇒ ⇒ 改回旧写法
 *   立刻红。
 *
 * ## 用法
 *
 *   node scripts/check-adk2-official-names.mjs              # 判
 *   node scripts/check-adk2-official-names.mjs --self-test  # 判据自检
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 17;

/** 官方词表快照（**脚本产物**）。 */
export const VOCAB_REL = 'fixtures/adk2/adk2_official_vocab.json';

/** 官方事件类型名（adk-go：`session.Event`；adk-python：`google.adk.Event`）。 */
export const OFFICIAL_EVENT_TYPE = 'Event';

/** 旧名 —— 负控用（不许回来）。 */
export const LEGACY_EVENT_TYPE = 'WorkflowEvent';

/** 我们实现的那几个官方事件字段（官方 Event 上确实有这些 wire 名）。 */
export const IMPLEMENTED_EVENT_SLOTS = [
  'author',
  'nodeInfo',
  'output',
  'routes',
  'isolationScope',
  'requestedInput',
];

/** 旧的 wire 名 —— 负控用（不许回来）。 */
export const LEGACY_WIRE_NAMES = ['node_info', 'requested_input', 'isolation_scope'];

/** 官方路由家族（`google/adk-go` `workflow`）—— 名字**逐字**。 */
export const OFFICIAL_ROUTE_TYPES = ['Route', 'StringRoute', 'IntRoute', 'BoolRoute', 'MultiRoute'];

/** 官方那个兜底哨兵（`var Default Route = &defaultRoute{}`）。 */
export const OFFICIAL_ROUTE_SENTINEL = 'Default';

/** 旧名 —— 负控用（不许回来）：**只判「声明」**，不判「词出现」。 */
export const LEGACY_ROUTE_DECLS = ['RouteValue', 'RouteMatcher'];

/**
 * **旧引擎那一族**（P4a 刀，2026-11-20 已整体退休）—— **不许回来**。
 *
 * ⚠️ 两类词元分开钉：
 *   ❶ **模块路径**（`compose::graph` … ＋ `adk::multiagent`）—— 引擎搬家躲不掉；
 *   ❷ **类型名**（按**词边界**）—— `RouterSupervisor` 回来＝旧的多 agent 族回来。
 *
 * ⚠️ **不钉裸词** `multiagent`／`Supervisor`：前者会咬到合法变量名，后者是
 *   `adk::deep::Supervisor`（**活着的那一个**，零消费方但不在退场清单 ⇒ ⇒
 *   留给产品拍板，见台账「仍然欠着的」）。
 */
export const LEGACY_ENGINE_PATHS = [
  'compose::graph',
  'compose::tool_node',
  'compose::chain',
  'compose::node',
  'compose::state',
  'compose::checkpoint',
  'adk::multiagent',
  'adk::agent::react',
  // ⚠️ **声明形状**也要钉（自检当场逮到的洞）：`use crate::adk::multiagent::…`
  //   被拔了，`pub mod multiagent;` 照样能把目录挂回来 ⇒ ⇒ 两种写法各钉一枚。
  'mod multiagent',
];
export const LEGACY_ENGINE_TYPES = [
  'GraphReActAgent',
  'GraphReActAgentBuilder',
  'RouterSupervisor',
  'RouterSupervisorBuilder',
  'HandoffSupervisor',
  'HybridSupervisor',
  'AgentTool',
  'ToolsNode',
  'CompiledGraph',
  'NodeTriggerMode',
];

/**
 * 旧 Rust 字段名 → 官方 slot 的归一（**只用于「找那个 struct」与「覆盖检查」**）。
 * ⚠️ 归一**不许**用在「我们的 wire 名 ⊆ 官方」那条上 —— 那条要拿**原名**比，
 *   否则旧名会被归一成官方名 ⇒ ⇒ 负控就失效了。
 */
export function canonSlot(name) {
  const map = {
    node_info: 'nodeInfo',
    requested_input: 'requestedInput',
    isolation_scope: 'isolationScope',
  };
  return map[name] || name;
}

/**
 * 判「官方那个名字**在场**」—— 两种形态都算：类型（`pub enum Route` /
 * `pub struct StringRoute`）**或**枚举变体（`StringRoute(String)`）。
 * ⚠️ **不判形态**（官方是 Go 接口，Rust 这边是枚举）⇒ ⇒ 只判「名字在不在」。
 */
export function declaresOfficialName(src, name) {
  const asType = new RegExp('(?:pub\\s+enum|pub\\s+struct|pub\\s+trait|pub\\s+type|type)\\s+' + name + '\\b');
  const asVariant = new RegExp('^\\s*' + name + '\\s*[({,]', 'm');
  return asType.test(src) || asVariant.test(src);
}

/**
 * 旧名的**声明**（负控用）—— ⚠️ **只判「声明」，不判「词出现」**
 *   ⇒ ⇒ doc 里的历史叙述（「我们以前叫 RouteValue」）**不误伤**
 *   ⇒ ⇒ 与「负控要判说的是不是自己的东西」同一族。
 */
export function declaresLegacyName(src, name) {
  const re = new RegExp('(?:pub\\s+enum|pub\\s+struct|pub\\s+trait|pub\\s+type|type)\\s+' + name + '\\b');
  return re.test(src);
}

// ── 源码解析（纯函数） ───────────────────────────────────────────────────────

/** 去掉 Rust 注释（行注释与块注释两种）⇒ ⇒ 注释里的话不算判据。 */
export function stripRustComments(src) {
  return String(src || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ');
}

/**
 * 抽 Rust 的 `pub struct` 及其字段。
 * 每个字段记：Rust 名、wire 名（`rename` 优先，否则默认同名）、是否被跳过、类型。
 */
export function parseRustStructs(source) {
  const src = stripRustComments(source);
  const structs = {};
  const re = /pub\s+struct\s+([A-Za-z_]\w*)\s*(?:<[^>]*>)?\s*\{/g;
  let m;
  while ((m = re.exec(src))) {
    const name = m[1];
    const open = src.indexOf('{', m.index);
    let depth = 0;
    let i = open;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    structs[name] = { name, fields: parseRustFields(src.slice(open + 1, i)) };
  }
  return structs;
}

/**
 * `serde(...)` 的属性体里**有没有一个独立的 `skip` 选项**。
 *
 * ⚠️⚠️ **这一刀自己撞出来的真缺陷**：原来那版用 `skip\s*]` / `skip\s*,` 去
 *   判 ⇒ ⇒ **漏掉了 serde 唯一正确的写法** `#[serde(rename = "x", skip)]`
 *   —— 那里 `skip` 后面跟的是 **`)`**（`serde(...)` 先闭括号，再闭方括号）⇒ ⇒
 *   那个正则**不匹配** ⇒ ⇒ **尺子钝了**（真变异 M3 装上 `skip` 当场没红）⇒ ⇒
 *   而 `#[serde(skip)]`（没改名时）反而**能**匹配 ⇒ ⇒ **尺子只在一种写法上准**。
 * ⇒ ⇒ 修法：**把 `serde(...)` 里的选项逐个切开**（按逗号），再看有没有一个
 *   选项**逐字**是 `skip` ⇒ ⇒ `skip_serializing_if` 不会误伤（它不是独立选项）。
 */
export function hasSerdeSkip(attr) {
  const m = /serde\s*\(([^)]*)\)/.exec(String(attr || ''));
  if (!m) return false;
  return /(^|,)\s*skip\s*(,|$)/.test(m[1]);
}

/** struct 体里的字段。 */
export function parseRustFields(body) {
  const fields = [];
  let attrs = [];
  for (const raw of body.split('\n')) {
    const t = raw.trim();
    if (!t) continue;
    if (t.startsWith('#[')) {
      attrs.push(t);
      continue;
    }
    const fm = /^pub\s+([a-z_]\w*)\s*:\s*(.+?),?$/.exec(t);
    if (!fm) {
      attrs = [];
      continue;
    }
    const attr = attrs.join(' ');
    const rn = /rename\s*=\s*"([^"]+)"/.exec(attr);
    // ⚠️⚠️ **`skip` 与 `skip_serializing_if` 是两件事**（真撞过）：
    //   · `#[serde(skip)]` ⇒ ⇒ **永远不上线**（字段不在线上）
    //   · `skip_serializing_if` ⇒ ⇒ **没值时不出场**，有值时照样上线
    //   ⇒ ⇒ 官方自己的形状就是**稀疏**的（`output` / `routes` 没值就不出现）
    //   ⇒ ⇒ 把两者当同一件事 ⇒ ⇒ 一个完全合规的事件会被判成「少了字段」。
    const never = hasSerdeSkip(attr);
    const omittable = /skip_serializing_if/.test(attr);
    fields.push({
      rust: fm[1],
      wire: rn ? rn[1] : fm[1],
      renamed: !!rn,
      never,
      omittable,
      skipped: never,
      type: fm[2].replace(/,\s*$/, '').trim(),
    });
    attrs = [];
  }
  return fields;
}

/** 字段的 wire 名集合（**只有 `serde(skip)` 的才永远不上线** ⇒ 才算出去）。 */
export function wireNames(struct) {
  if (!struct) return [];
  return struct.fields.filter((f) => !f.never).map((f) => f.wire);
}

/**
 * 找「事件那个 struct」—— **按形状找，不按名字找** ⇒ ⇒ 改名不该误伤别的判据。
 * ⚠️ **数的是「有那个字段」，不是「那个字段上线」** —— 官方自己的形状就是**稀疏**的
 *   （`output` / `routes` / `requestedInput` 没有值就不出现）⇒ ⇒ 若按
 *   「上线」数 ⇒ ⇒ 一个完全合规的事件会被判成「找不到」。
 */
export function findEventStruct(structs) {
  let best = null;
  let bestScore = -1;
  for (const st of Object.values(structs)) {
    const covered = new Set(st.fields.map((f) => canonSlot(f.wire)));
    let score = 0;
    for (const slot of IMPLEMENTED_EVENT_SLOTS) if (covered.has(slot)) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = st;
    }
  }
  return bestScore >= 3 ? best : null;
}

/** 官方快照里那个 struct 的 wire 名集合。 */
export function officialWireNames(snapshot, structName) {
  const st = snapshot && snapshot.structs && snapshot.structs[structName];
  if (!st) return null;
  return st.fields.filter((f) => f.json).map((f) => f.json);
}

/** 官方快照里「必填」（没有 omitempty）的 wire 名集合。 */
export function officialRequiredNames(snapshot, structName) {
  const st = snapshot && snapshot.structs && snapshot.structs[structName];
  if (!st) return [];
  return st.fields.filter((f) => f.json && !f.omitempty).map((f) => f.json);
}

/**
 * 帕卡 → 蛇形（`NewUUID` → `new_uuid`；`WithTimeProvider` → `with_time_provider`）。
 *
 * ⚠️ **连着的大写要当成一个缩写**（`NewUUID` **不是** `new_u_u_i_d`）⇒ ⇒
 *   否则官方的 `NewUUID` 在我们这边会被算成 `new_u_u_i_d` ⇒ ⇒ 判据会永远红。
 */
export function toSnake(name) {
  return String(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();
}

/**
 * 取某个 `impl` 块里某个函数的**函数体**（按大括号配对）。
 *
 * ⚠️ **必须按 impl 切开**（这一刀自己撞出来的）：裸搜 `fn new(` 会先撞上
 *   `RequestInput::new` ⇒ ⇒ 判的**不是**我们想判的那个函数 ⇒ ⇒ 「形状对了
 *   语义错了」的同族（尺子量的是邻居）⇒ ⇒ 与「有界窗口正则会被邻居顶缸」
 *   同一族，只是这里连窗口都不是 ⇒ ⇒ **要按单元切开**。
 */
export function extractFnBody(src, fnName, implName) {
  let scope = String(src || '');
  if (implName) {
    const im = new RegExp('impl\\s+' + implName + '\\s*\\{').exec(scope);
    if (!im) return null;
    const open = scope.indexOf('{', im.index);
    let depth = 0;
    let close = -1;
    for (let i = open; i < scope.length; i++) {
      if (scope[i] === '{') depth++;
      else if (scope[i] === '}') {
        depth--;
        if (depth === 0) { close = i; break; }
      }
    }
    if (close < 0) return null;
    scope = scope.slice(open + 1, close);
  }
  const m = new RegExp('fn\\s+' + fnName + '\\s*\\(').exec(scope);
  if (!m) return null;
  const open = scope.indexOf('{', m.index);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < scope.length; i++) {
    if (scope[i] === '{') depth++;
    else if (scope[i] === '}') {
      depth--;
      if (depth === 0) return scope.slice(open + 1, i);
    }
  }
  return null;
}

/**
 * 取某个调用点的**参数**（按圆括号配对）—— 一个调用点一个字符串。
 *
 * ⚠️ **为什么要按调用点切开**：判「事件构造走没走平台」时，若只判
 *   「这个文件里出现过 `.platform`」⇒ ⇒ **邻居**（别的函数、别的参数、
 *   甚至一行注释）就能把它顶缸 ⇒ ⇒ 与「裸搜函数名会撞邻居」「有界窗口
 *   会被邻居满足」同一族 ⇒ ⇒ 这里要**逐个调用点**判。
 */
export function extractCallArgs(src, callee) {
  const scope = String(src || '');
  const out = [];
  const re = new RegExp(String(callee).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\(', 'g');
  let m;
  while ((m = re.exec(scope)) !== null) {
    const open = m.index + m[0].length - 1;
    let depth = 0;
    let close = -1;
    for (let i = open; i < scope.length; i++) {
      if (scope[i] === '(') depth++;
      else if (scope[i] === ')') {
        depth--;
        if (depth === 0) { close = i; break; }
      }
    }
    if (close < 0) break;
    out.push(scope.slice(open + 1, close));
    re.lastIndex = close;
  }
  return out;
}

/** 蛇形 → 帕卡（`backoff_factor` → `BackoffFactor`）。 */
export function toPascal(snake) {
  return String(snake)
    .split('_')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');
}

// ── 判据 ────────────────────────────────────────────────────────────────────

/**
 * 判一次。输入 = { snapshot, synapseEvent, synapseNode, teleSrc }。
 * 返回发现列表（空 = 绿）。每条 = { rule, msg }。
 */
export function evaluate(input) {
  // ⚠️ **一条判据只报一条发现** ⇒ ⇒ 同一族的问题合并成一条 ⇒ ⇒
  //   「恰好一条红」这个读数才有意义（否则一次变异报三条，看起来像三道判据）。
  const byRule = new Map();
  const add = (rule, msg) => {
    if (!byRule.has(rule)) byRule.set(rule, []);
    byRule.get(rule).push(msg);
  };
  const {
    snapshot, synapseEvent, synapseNode, synapseRoute, synapsePlatform, teleSrc,
    teleFlowRuntimeMod, teleFlowRuntimeNode, teleFlowRuntimeBuild,
    synapseSrc, synapseTests,
  } = input || {};

  // ── N1 官方快照自洽 ──
  if (!snapshot || !snapshot.structs) {
    add('N1', '官方词表快照读不到（或没有 structs）⇒ ⇒ 没有判据的真相源');
  } else {
    for (const name of ['Event', 'NodeInfo', 'RequestInput', 'NodeConfig', 'RetryConfig']) {
      if (!snapshot.structs[name]) add('N1', '官方快照里没有 ' + name);
    }
    const ri = officialWireNames(snapshot, 'RequestInput') || [];
    if (!ri.includes('interruptId')) add('N1', '官方 RequestInput 里没有 interruptId');
    const req = officialRequiredNames(snapshot, 'RequestInput');
    if (!req.includes('interruptId')) add('N1', '官方的 interruptId 不是必填（快照与上游对不上？）');
    const ev = officialWireNames(snapshot, 'Event') || [];
    for (const slot of ['nodeInfo', 'output', 'routes', 'requestedInput', 'isolationScope', 'author']) {
      if (!ev.includes(slot)) add('N1', '官方 Event 里没有 ' + slot);
    }
  }

  const structs = parseRustStructs(synapseEvent || '');
  const nodeStructs = parseRustStructs(synapseNode || '');

  // ── N2 事件类型名对齐官方 ──
  // ⚠️ **一条判据只报一条发现** ⇒ ⇒ 变体与负控合并成一条（自检要求「恰好一条红」）。
  if (!structs[OFFICIAL_EVENT_TYPE] || structs[LEGACY_EVENT_TYPE]) {
    add('N2', '事件类型名不跟官方一致（官方叫 `' + OFFICIAL_EVENT_TYPE + '`）');
  }

  const eventStruct = findEventStruct(structs);
  const nodeInfoStruct = structs.NodeInfo;
  const requestInputStruct = structs.RequestInput;

  // ── N3 事件字段名 ⊆ 官方 ＋ 覆盖我们实现的那几个 ──
  if (!eventStruct) {
    add('N3', '找不到「事件那个 struct」（它至少得覆盖 nodeInfo/output/routes 三样）');
  } else {
    const official = officialWireNames(snapshot, 'Event') || [];
    const ours = wireNames(eventStruct);
    for (const w of ours) {
      if (!official.includes(w)) add('N3', '事件字段 `' + w + '` 不在官方 Event 的 wire 名里（官方：' + official.join(', ') + '）');
    }
    // ⚠️ 同上：覆盖看的是「有这个字段」，不是「它上线」⇒ ⇒ 官方稀疏形状不算缺。
    const covered = new Set(eventStruct.fields.map((f) => canonSlot(f.wire)));
    for (const slot of IMPLEMENTED_EVENT_SLOTS) {
      if (!covered.has(slot)) add('N3', '事件少了一个官方字段：' + slot);
    }
  }

  // ── N4 官方标了「必填」的字段不许被跳过 ──
  if (eventStruct) {
    const reqEvent = officialRequiredNames(snapshot, 'Event');
    for (const f of eventStruct.fields) {
      if (!f.never && !f.omittable) continue;
      if (reqEvent.includes(f.wire)) add('N4', '官方必填字段 `' + f.wire + '` 被 skip 了 ⇒ ⇒ 官方消费者会看不到它');
    }
  }
  if (requestInputStruct) {
    const reqRi = officialRequiredNames(snapshot, 'RequestInput');
    for (const f of requestInputStruct.fields) {
      if (!f.never && !f.omittable) continue;
      if (reqRi.includes(f.wire)) add('N4', '官方必填字段 `' + f.wire + '`（RequestInput）被 skip 了');
    }
  }

  // ── N5 NodeInfo 的 wire 字段集合 == 官方那三个 ──
  if (!nodeInfoStruct) {
    add('N5', '找不到 `NodeInfo` struct');
  } else {
    const official = officialWireNames(snapshot, 'NodeInfo') || [];
    const ours = wireNames(nodeInfoStruct);
    const extra = ours.filter((w) => !official.includes(w));
    const missing = official.filter((w) => !ours.includes(w));
    if (extra.length) add('N5', 'NodeInfo 多了官方没有的字段：' + extra.join(', ') + '（同名不同义比不同名更危险）');
    if (missing.length) add('N5', 'NodeInfo 少了官方字段：' + missing.join(', '));
  }

  // ── N6 RequestInput 的 wire 字段集合 == 官方那四个 ──
  if (!requestInputStruct) {
    add('N6', '找不到 `RequestInput` struct');
  } else {
    const official = officialWireNames(snapshot, 'RequestInput') || [];
    const ours = wireNames(requestInputStruct);
    const extra = ours.filter((w) => !official.includes(w));
    const missing = official.filter((w) => !ours.includes(w));
    if (extra.length) add('N6', 'RequestInput 多了官方没有的字段：' + extra.join(', '));
    if (missing.length) add('N6', 'RequestInput 少了官方字段：' + missing.join(', '));
  }

  // ── N7 routes 是字符串数组（官方 `[]string`）──
  if (!eventStruct) {
    add('N7', '找不到「事件那个 struct」⇒ ⇒ 判不了 routes 的元素类型');
  } else {
    const f = eventStruct.fields.find((x) => x.rust === 'routes');
    if (!f) add('N7', '事件里没有 `routes` 字段');
    else if (f.type.replace(/\s+/g, '') !== 'Vec<String>') {
      add('N7', '官方 `routes` 是 `[]string` ⇒ ⇒ 我们的元素类型得是字符串（现在是 `' + f.type + '`）');
    }
  }

  // ── N8 配置字段名对齐官方 ──
  for (const [name, allow] of [
    ['NodeConfig', ['Name']],
    ['RetryConfig', []],
  ]) {
    const st = nodeStructs[name];
    const official = snapshot && snapshot.structs && snapshot.structs[name];
    if (!st) {
      add('N8', '找不到 `' + name + '` struct');
      continue;
    }
    if (!official) {
      add('N8', '官方快照里没有 `' + name + '`');
      continue;
    }
    const officialGo = official.fields.map((f) => f.go);
    for (const f of st.fields) {
      const pascal = toPascal(f.rust);
      if (officialGo.includes(pascal) || allow.includes(pascal)) continue;
      add('N8', name + '.' + f.rust + ' 的名字不在官方那一份里（官方：' + officialGo.join(', ') + '）');
    }
  }

  // ── N9 负控：端脑不许再写旧的 wire 名 ──
  const tele = stripRustComments(teleSrc || '');
  for (const legacy of LEGACY_WIRE_NAMES) {
    const literal = '"' + legacy + '"';
    if (tele.includes(literal)) {
      add('N9', '端脑里还写着旧的 wire 名 ' + literal + ' ⇒ ⇒ 官方消费者读不到');
    }
  }

  // ── N10 路由家族逐字官方（＋旧名不许回来）──
  const routeSrc = stripRustComments(synapseRoute || '');
  const officialRouteTypes = (snapshot && snapshot.route && snapshot.route.types) || [];
  const officialSentinel = (snapshot && snapshot.route && snapshot.route.defaultSentinel) || '';
  if (!officialRouteTypes.length) {
    add('N10', '官方词表快照里没有路由家族 ⇒ ⇒ 没有判据的真相源');
  } else {
    for (const name of OFFICIAL_ROUTE_TYPES) {
      if (!officialRouteTypes.includes(name)) add('N10', '官方路由家族里没有 ' + name + '（快照与上游对不上？）');
    }
    if (officialSentinel !== OFFICIAL_ROUTE_SENTINEL) {
      add('N10', '官方兜底哨兵不是 ' + OFFICIAL_ROUTE_SENTINEL + '（快照说是 ' + officialSentinel + '）');
    }
    if (!routeSrc) {
      add('N10', '读不到 synapse 的路由层源码 ⇒ ⇒ 判不了路由家族');
    } else {
      for (const name of OFFICIAL_ROUTE_TYPES) {
        if (!declaresOfficialName(routeSrc, name)) {
          add('N10', '路由层里没有官方的 ' + name + '（官方家族：' + officialRouteTypes.join(', ') + '）');
        }
      }
      if (!declaresOfficialName(routeSrc, OFFICIAL_ROUTE_SENTINEL)) {
        add('N10', '路由层里没有官方的兜底哨兵 ' + OFFICIAL_ROUTE_SENTINEL + '（官方：var Default Route = &defaultRoute{}）');
      }
      for (const legacy of LEGACY_ROUTE_DECLS) {
        if (declaresLegacyName(routeSrc, legacy)) {
          add('N10', '路由层里还声明着旧名 ' + legacy + ' ⇒ ⇒ 官方消费者读不懂');
        }
      }
    }
  }

  // ── N11 匹配按官方那枚字符串（官方 matchRoute = slices.Contains(event.Routes, …)）──
  if (!routeSrc) {
    add('N11', '读不到 synapse 的路由层源码 ⇒ ⇒ 判不了匹配语义');
  } else {
    const nr = nodeStructs.NodeResult;
    if (!nr) {
      add('N11', '找不到 `NodeResult` struct ⇒ ⇒ 判不了产出侧的路由值形状');
    } else {
      const rf = nr.fields.find((x) => x.rust === 'routes');
      if (!rf) add('N11', 'NodeResult 里没有 `routes` 字段');
      else if (rf.type.replace(/\s+/g, '') !== 'Vec<String>') {
        add('N11', '官方 `Event.Routes` 是 `[]string` ⇒ ⇒ 产出侧也得是官方那枚字符串（现在是 ' + rf.type + '）');
      }
    }
    if (!/fn\s+matches\s*\(\s*&self\s*,\s*emitted\s*:\s*&\[\s*String\s*\]/.test(routeSrc)) {
      add('N11', '官方 `Route.Matches` 读的是**事件上那枚字符串** ⇒ ⇒ 我们的匹配入参得是 `&[String]`');
    }
    for (const arm of ['IntRoute', 'BoolRoute']) {
      // ⚠️ **逐臂判**（这一刀真撞出来的）：原来那版是「这一臂后面 200 字内有没有
      //   to_string()」⇒ ⇒ **BoolRoute 那一臂的 to_string 替 IntRoute 顶了缸**
      //   ⇒ ⇒ 真变异 M2（IntRoute 不再归一）**闸没红** ⇒ ⇒ 尺子钝了
      //   ⇒ ⇒ 修法：**按臂切开**，只量**这一臂**。
      const re = new RegExp('Self::' + arm + '\\([^)]*\\)\\s*=>([^\\n]*)', 'g');
      const bodies = [...routeSrc.matchAll(re)].map((x) => x[1]);
      if (!bodies.length || !bodies.some((b) => b.includes('to_string()'))) {
        add('N11', '官方 `' + arm + '` 按 `fmt.Sprint` 的形状比 ⇒ ⇒ 那一臂必须先归一成字符串');
      }
    }
  }

  // ── N12 官方 `Default` 哨兵自己恒不匹配 ──
  if (!routeSrc) {
    add('N12', '读不到 synapse 的路由层源码 ⇒ ⇒ 判不了兜底哨兵');
  } else if (!/Self::Default\s*=>\s*false\b/.test(routeSrc)) {
    add('N12', '官方 `defaultRoute.Matches` 恒 false ⇒ ⇒ `Default` 哨兵自己**永远不匹配**');
  }

  // ── N13 官方 Event 的「必上线」字段必须在我们的事件上出现 ──
  // ⚠️ 真相源＝**快照里官方标了「非 omitempty」的字段**（id／timestamp／invocationId／
  //   author／actions）⇒ ⇒ 官方消费者读不到就是**零值**，而我们线上**连键都没上线**。
  if (!eventStruct) {
    add('N13', '找不到「事件那个 struct」⇒ ⇒ 判不了必上线字段');
  } else {
    const required = officialRequiredNames(snapshot, 'Event');
    const ours = new Set(wireNames(eventStruct));
    const missing = required.filter((w) => !ours.has(w));
    if (missing.length) {
      add('N13', '官方 Event 的必上线字段我们没有：' + missing.join(', ') + ' ⇒ ⇒ 官方消费者读到的是**零值**（连键都没上线）');
    }
  }

  // ── N14 官方 EventActions 的两个 delta 字段必须出场（哪怕是空对象）──
  // ⚠️ 官方 `NewEvent` **分配了** `stateDelta` / `artifactDelta` ⇒ ⇒ 官方线上是
  //   `{"stateDelta":{},"artifactDelta":{}}`；官方 `MarshalJSON` 的口径是「**nil 才省略，
  //   已分配但空 ⇒ ⇒ 写成 `{}`**」⇒ ⇒ 而 adk-python 那边这两个是 **non-Optional dict**
  //   ⇒ ⇒ **缺席 ⇒ 整个 EventActions 校验失败 ⇒ ⇒ 整条事件被带走**。
  const actionsStruct = structs.EventActions;
  const officialActions = snapshot && snapshot.structs && snapshot.structs.EventActions;
  if (!officialActions) {
    add('N14', '官方快照里没有 EventActions ⇒ ⇒ 没有判据的真相源');
  } else if (!actionsStruct) {
    add('N14', '找不到 `EventActions` struct ⇒ ⇒ 我们的事件没有官方那个 `actions`');
  } else {
    const requiredActions = officialActions.fields.filter((f) => f.json && !f.omitempty).map((f) => f.json);
    for (const wire of requiredActions) {
      const f = actionsStruct.fields.find((x) => x.wire === wire);
      if (!f) {
        add('N14', '我们的 `EventActions` 少了官方的 `' + wire + '` ⇒ ⇒ 官方 `NewEvent` 会分配它');
      } else if (f.never) {
        // ⚠️ **`#[serde(skip)]` 比 `skip_serializing_if` 更狠**（这一刀自己撞出来的）：
        //   它**永远**不上线 ⇒ ⇒ 空的时候缺席、**有值的时候也缺席** ⇒ ⇒
        //   官方消费者校验失败 ⇒ ⇒ 而原来那版判据**只看 `skip_serializing_if`**
        //   ⇒ ⇒ **尺子钝了**（真变异 M3 装上 `skip` 当场没红）⇒ ⇒ 修法：两种都判。
        add('N14', '`EventActions.' + wire + '` 被 `#[serde(skip)]` 吃掉了 ⇒ ⇒ **永远**不上线 ⇒ ⇒ 官方消费者校验失败');
      } else if (f.omittable) {
        add('N14', '`EventActions.' + wire + '` 被 `skip_serializing_if` 吃掉了 ⇒ ⇒ 空的时候也不出场 ⇒ ⇒ 官方消费者校验失败');
      }
    }
  }

  // ── N15 官方那个「时间／UUID provider 可注入」的口子 ──
  // ⚠️ 官方一手（`google/adk-go` `platform/time.go` ＋ `platform/uuid.go`）：
  //   `type TimeProvider func() time.Time` ／ `type UUIDProvider func() string` ／
  //   `WithTimeProvider(ctx, provider)` ／ `WithUUIDProvider(ctx, provider)` ／
  //   `Now(ctx)` ／ `NewUUID(ctx)`；官方 `NewEvent` 的注释逐字说那个口子是
  //   为了 *deterministic, replay-safe events*。
  // ⇒ ⇒ 真相源＝**快照**（`platform` 那一族 ＋ `NewEvent` 实际调了哪几个）⇒ ⇒
  //   官方以后改名，闸自己会跟上（快照 `--check` 会红）。
  const officialPlatform = (snapshot && snapshot.platform) || null;
  const platformCalls = (snapshot && snapshot.eventPlatformCalls) || [];
  if (!officialPlatform || !officialPlatform.types.length || !officialPlatform.funcs.length) {
    add('N15', '官方词表快照里没有 `platform` 那一族 ⇒ ⇒ 没有判据的真相源');
  } else if (!platformCalls.length) {
    add('N15', '快照里没有官方 `NewEvent` 调的 `platform.*` ⇒ ⇒ 没有判据的真相源');
  } else if (!synapsePlatform) {
    add('N15', '我们这边没有 `platform.rs` ⇒ ⇒ 官方那个 provider 那一族**没有家**');
  } else {
    // ❶ 官方那些**名词**必须逐字在场（类型逐字；函数按 Go 名 → 蛇形）。
    for (const t of officialPlatform.types) {
      if (!declaresOfficialName(synapsePlatform, t)) {
        add('N15', '官方 `platform.' + t + '` 在我们这边没有声明 ⇒ ⇒ 官方名词没对齐');
      }
    }
    for (const f of officialPlatform.funcs) {
      const snake = toSnake(f);
      if (!new RegExp('pub\\s+fn\\s+' + snake + '\\s*\\(').test(synapsePlatform)) {
        add('N15', '官方 `platform.' + f + '` 在我们这边没有同名入口（`' + snake + '`）⇒ ⇒ 官方名词没对齐');
      }
    }
    // ❷ 机制：事件构造**必须**走那两个 provider（官方 `NewEvent` 调了哪几个，
    //   快照里写着）⇒ ⇒ 不许写死 `Uuid::new_v4()` ／ `Utc::now()`。
    const body = extractFnBody(stripRustComments(synapseEvent || ''), 'new_with', 'Event');
    if (!body) {
      add('N15', '找不到 `Event::new_with`（官方 `NewEvent(ctx, …)` 的形状 ⇒ ⇒ 事件构造**必须**能拿到 provider）');
    } else {
      for (const call of platformCalls) {
        const snake = toSnake(call);
        if (!body.includes('.' + snake + '()')) {
          add('N15', '事件构造**没有**走官方那个 `' + call + '`（我们要 `' + snake + '()`）⇒ ⇒ id／时间写死 ⇒ ⇒ 重放得不到同一串事件');
        }
      }
      for (const hard of ['Uuid::new_v4', 'Utc::now']) {
        if (body.includes(hard)) {
          add('N15', '事件构造里**写死**了 `' + hard + '` ⇒ ⇒ provider 那个口子形同虚设');
        }
      }
      // ⚠️ **默认档也必须走 provider** —— 否则留一条后门：默认档写死 ⇒ ⇒
      //   重放仍旧对不上（而表面上「provider 口子在那儿」）。
      const def = extractFnBody(stripRustComments(synapseEvent || ''), 'new', 'Event');
      if (def && !def.includes('new_with(')) {
        add('N15', '`Event::new`（默认档）**没有**走 `new_with` ⇒ ⇒ 默认档写死 ⇒ ⇒ 重放仍旧对不上');
      }
    }
  }


  // ── N16 端脑的 flow 事件面必须走**同一个**平台 ──
  // ⚠️ **这一族的承重墙在端脑自己补的事件上**：node-start／flow-end／flow-error
  //   是**端脑**产的（不是引擎产的）⇒ ⇒ 它们以前走 `Event::new`（默认档＝
  //   墙钟＋随机 UUID）⇒ ⇒ 即便引擎接上了 provider，事件流里仍有**随机 id 与
  //   墙钟**⇒ ⇒ 「重放可复现」是假的。
  // ⚠️ **判据只认代码**（`stripRustComments`）：端脑的注释里**确实**写着
  //   `Event::new(` ⇒ ⇒ 不剥注释，尺子会被**注释**顶缸（同一族：尺子被
  //   邻居满足）。
  const flowHostFiles = [
    ['flow/runtime/mod.rs', teleFlowRuntimeMod],
    ['flow/runtime/node.rs', teleFlowRuntimeNode],
  ];
  for (const [label, raw] of flowHostFiles) {
    const src = stripRustComments(raw || '');
    if (!src) {
      add('N16', '读不到端脑的 `' + label + '` ⇒ ⇒ 判不了宿主事件那一格');
      continue;
    }
    // ❶ 默认档构造器**不许**出现（它＝写死的墙钟＋随机 UUID）。
    if (src.includes('Event::new(')) {
      add('N16', '端脑 `' + label + '` 里还有 `Event::new(` ⇒ ⇒ 宿主事件绕开了平台 ⇒ ⇒ id／时间写死 ⇒ ⇒ 重放对不上');
    }
    // ❷ 每个 `Event::new_with(` 调用点都必须**拿平台**（不许就地 new 一个
    //   默认档 ⇒ ⇒ 那还是写死的）。
    const calls = extractCallArgs(src, 'Event::new_with');
    if (!calls.length) {
      add('N16', '端脑 `' + label + '` 里没有 `Event::new_with(` ⇒ ⇒ 宿主事件不走平台');
    }
    for (const args of calls) {
      if (!args.includes('.platform')) {
        add('N16', '端脑 `' + label + '` 有一个 `Event::new_with(` **没有**拿平台（参数：`' + args.trim().slice(0, 60) + '`）⇒ ⇒ 它用的是写死的默认档');
      }
    }
  }
  // ❸ 平台必须**同时到引擎** ⇒ ⇒ 引擎发的事件与宿主补的事件同一套来源。
  const buildSrc = stripRustComments(teleFlowRuntimeBuild || '');
  if (!buildSrc) {
    add('N16', '读不到端脑的 `flow/runtime/build.rs` ⇒ ⇒ 判不了平台有没有到引擎');
  } else if (!/with_platform\s*\(/.test(buildSrc)) {
    add('N16', '端脑 `flow/runtime/build.rs` 没有 `with_platform(` ⇒ ⇒ 平台**没到引擎** ⇒ ⇒ 引擎发的事件与宿主补的事件分属两套来源');
  }

  // ── N17 旧引擎不许回来（P4a 刀，2026-11-20）────────────────────────────
  // ⚠️ **判据只认代码**（剥注释）—— synapse 里好几份**活着**的文件（compose/
  //   mod.rs 的模块文档、workflow/mod.rs／engine.rs／tests.rs 的「旧引擎哪里
  //   错了」考古注释）都**逐字写着** `compose::graph` ⇒ ⇒ 不剥注释，尺子会被
  //   自己的**史证注释**顶缸（与 N16 同一族的坑）。
  // ⚠️ src 与 tests **两处都量**：旧面当年退休时连它的 6 个测试文件一起走 ⇒ ⇒
  //   「测试里先回来」与「实现里回来」是同一件事的两半。
  const synapseBlob = stripRustComments((synapseSrc || '') + '\n' + (synapseTests || ''));
  if (!synapseSrc) {
    add('N17', '读不到 synapse 的 src ⇒ ⇒ 判不了旧引擎那一格');
  } else {
    const hitPaths = LEGACY_ENGINE_PATHS.filter((t) => synapseBlob.includes(t));
    const hitTypes = LEGACY_ENGINE_TYPES.filter((t) =>
      new RegExp('\\b' + t + '\\b').test(synapseBlob));
    if (hitPaths.length || hitTypes.length) {
      const parts = [];
      if (hitPaths.length) parts.push('模块路径 ' + hitPaths.map((t) => '`' + t + '`').join('／'));
      if (hitTypes.length) parts.push('类型名 ' + hitTypes.map((t) => '`' + t + '`').join('／'));
      add('N17', '旧引擎的那一族**回来了**：' + parts.join(' ＋ ')
        + ' ⇒ ⇒ 它们已随 ADK 2.0 新引擎（adk::workflow）整体退休 ⇒ ⇒ 回归＝三条红线里「过时代码删除」那一格被推翻');
    }
  }

  const findings = [];
  for (const [rule, msgs] of byRule) findings.push({ rule, msg: msgs.join(' ／ ') });
  return findings;
}

// ── 真源读取 ────────────────────────────────────────────────────────────────

/** 递归收一个目录下的 .rs 源码（拼成一份，好让负控一次扫完）。 */
export function collectRust(dir) {
  if (!existsSync(dir)) return null;
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (name.endsWith('.rs')) out.push(readFileSync(p, 'utf8'));
    }
  };
  walk(dir);
  return out.join('\n');
}

export function readInput(repoRoot = REPO_ROOT) {
  const vocabPath = join(repoRoot, VOCAB_REL);
  if (!existsSync(vocabPath)) return { missing: ['官方词表快照 ' + VOCAB_REL] };
  const snapshot = JSON.parse(readFileSync(vocabPath, 'utf8'));
  const syn = sibling(repoRoot, 'synapse');
  const tel = sibling(repoRoot, 'telencephalon');
  const synEventPath = join(syn, 'src', 'adk', 'workflow', 'event.rs');
  const synNodePath = join(syn, 'src', 'adk', 'workflow', 'node.rs');
  const synRoutePath = join(syn, 'src', 'adk', 'workflow', 'route.rs');
  // ⚠️ **`platform.rs` 缺了要判红，不是判不了** ⇒ ⇒ 它是**实现**文件（不是夹具）
  //   ⇒ ⇒ 缺了 ⇒ ⇒ 「官方那族名词没有家」⇒ ⇒ 归 N15 判。
  const synPlatformPath = join(syn, 'src', 'adk', 'workflow', 'platform.rs');
  // ⚠️ **端脑那三个 flow 运行时文件也是「实现」文件** ⇒ ⇒ 缺了要**判红**
  //   （归 N16），不是判不了 ⇒ ⇒ 否则「守卫被删掉」会落在「判不了」那一档
  //   ⇒ ⇒ 而「判不了」＝显眼但不阻断 ⇒ ⇒ 没人拦。
  const teleFlowRuntimeModPath = join(tel, 'src', 'flow', 'runtime', 'mod.rs');
  const teleFlowRuntimeNodePath = join(tel, 'src', 'flow', 'runtime', 'node.rs');
  const teleFlowRuntimeBuildPath = join(tel, 'src', 'flow', 'runtime', 'build.rs');
  const missing = [];
  for (const p of [synEventPath, synNodePath, synRoutePath]) if (!existsSync(p)) missing.push(p);
  const teleSrc = collectRust(join(tel, 'src'));
  if (teleSrc === null) missing.push(join(tel, 'src'));
  // ⚠️ **N17 的源**：synapse 的 src（旧引擎住的地方）＋ tests（旧引擎的测试住在
  //   那儿）⇒ ⇒ src 缺了要判红（那是实现面）；tests 缺了判不了（那是可选目录）。
  const synSrc = collectRust(join(syn, 'src'));
  if (synSrc === null) missing.push(join(syn, 'src'));
  const synTests = collectRust(join(syn, 'tests')) || '';
  if (missing.length) return { missing, snapshot };
  return {
    snapshot,
    synapseEvent: readFileSync(synEventPath, 'utf8'),
    synapseNode: readFileSync(synNodePath, 'utf8'),
    synapseRoute: readFileSync(synRoutePath, 'utf8'),
    synapsePlatform: existsSync(synPlatformPath) ? readFileSync(synPlatformPath, 'utf8') : '',
    teleFlowRuntimeMod: existsSync(teleFlowRuntimeModPath) ? readFileSync(teleFlowRuntimeModPath, 'utf8') : '',
    teleFlowRuntimeNode: existsSync(teleFlowRuntimeNodePath) ? readFileSync(teleFlowRuntimeNodePath, 'utf8') : '',
    teleFlowRuntimeBuild: existsSync(teleFlowRuntimeBuildPath) ? readFileSync(teleFlowRuntimeBuildPath, 'utf8') : '',
    teleSrc,
    synapseSrc: synSrc,
    synapseTests: synTests,
  };
}

// ── 主流程 ──────────────────────────────────────────────────────────────────

export function main() {
  const input = readInput();
  if (input.missing && input.missing.length) {
    console.error('❌ 判不了：源没读全 ⇒ ⇒ ' + input.missing.join(' ／ '));
    console.error('   （源没读到 ≠ 没问题）');
    process.exit(2);
  }
  const findings = evaluate(input);
  const byRule = new Map();
  for (const f of findings) byRule.set(f.rule, (byRule.get(f.rule) || 0) + 1);
  const snapshot = input.snapshot;
  console.log('官方词表：' + snapshot.repo + '@' + (snapshot.commit || '?').slice(0, 12) + '（' + (snapshot.retrievedAt || '?') + '）');
  console.log('判据 ' + RULE_COUNT + ' 条：');
  for (const f of findings) console.log('  [' + f.rule + '] ' + f.msg);
  if (!findings.length) {
    console.log('✅ 全绿：' + RULE_COUNT + '/' + RULE_COUNT + ' ⇒ ⇒ 我们的 ADK 2.0 名字逐字在官方词表里');
    process.exit(0);
  }
  console.error('❌ ' + findings.length + ' 条不合规（涉及 ' + byRule.size + '/' + RULE_COUNT + ' 条判据）');
  process.exit(1);
}

// ── 自检（合成夹具，零 I/O） ───────────────────────────────────────────────

function selfTest() {
  const NL = String.fromCharCode(10);
  const goodEvent = [
    '//! ADK 2.0 event.',
    'use serde::{Deserialize, Serialize};',
    '',
    '#[derive(Debug, Clone, Serialize, Deserialize)]',
    'pub struct Event {',
    '    #[serde(rename = "id", default)]',
    '    pub id: String,',
    '    #[serde(rename = "timestamp", default = "now_utc")]',
    '    pub timestamp: chrono::DateTime<chrono::Utc>,',
    '    #[serde(rename = "invocationId", default)]',
    '    pub invocation_id: String,',
    '    #[serde(rename = "author", default)]',
    '    pub author: String,',
    '    #[serde(rename = "actions", default)]',
    '    pub actions: EventActions,',
    '    #[serde(rename = "nodeInfo")]',
    '    pub node_info: NodeInfo,',
    '    #[serde(rename = "output", default, skip_serializing_if = "Option::is_none")]',
    '    pub output: Option<serde_json::Value>,',
    '    #[serde(rename = "routes", default, skip_serializing_if = "Vec::is_empty")]',
    '    pub routes: Vec<String>,',
    '    #[serde(rename = "isolationScope", default, skip_serializing_if = "Option::is_none")]',
    '    pub isolation_scope: Option<String>,',
    '    #[serde(rename = "requestedInput", default, skip_serializing_if = "Option::is_none")]',
    '    pub requested_input: Option<RequestInput>,',
    '}',
    '',
    '#[derive(Debug, Clone, Default, Serialize, Deserialize)]',
    'pub struct EventActions {',
    '    #[serde(rename = "stateDelta", default)]',
    '    pub state_delta: BTreeMap<String, serde_json::Value>,',
    '    #[serde(rename = "artifactDelta", default)]',
    '    pub artifact_delta: BTreeMap<String, i64>,',
    '}',
    '',
    '#[derive(Debug, Clone, Serialize, Deserialize)]',
    'pub struct NodeInfo {',
    '    #[serde(rename = "path", default, skip_serializing_if = "String::is_empty")]',
    '    pub path: String,',
    '    #[serde(rename = "messageAsOutput", default, skip_serializing_if = "Option::is_none")]',
    '    pub message_as_output: Option<bool>,',
    '    #[serde(rename = "outputFor", default, skip_serializing_if = "Option::is_none")]',
    '    pub output_for: Option<Vec<String>>,',
    '}',
    '',
    '#[derive(Debug, Clone, Serialize, Deserialize)]',
    'pub struct RequestInput {',
    '    #[serde(rename = "interruptId", default)]',
    '    pub interrupt_id: String,',
    '    #[serde(rename = "message", default, skip_serializing_if = "String::is_empty")]',
    '    pub message: String,',
    '    #[serde(rename = "responseSchema", default, skip_serializing_if = "Option::is_none")]',
    '    pub response_schema: Option<serde_json::Value>,',
    '    #[serde(rename = "payload", default, skip_serializing_if = "Option::is_none")]',
    '    pub payload: Option<serde_json::Value>,',
    '}',
    '',
    'impl Event {',
    '    pub fn new(invocation_id: impl Into<String>, author: impl Into<String>) -> Self {',
    '        Self::new_with(&Platform::default(), invocation_id, author)',
    '    }',
    '    pub fn new_with(',
    '        platform: &Platform,',
    '        invocation_id: impl Into<String>,',
    '        author: impl Into<String>,',
    '    ) -> Self {',
    '        Self {',
    '            id: platform.new_uuid(),',
    '            timestamp: platform.now(),',
    '            invocation_id: invocation_id.into(),',
    '            author: author.into(),',
    '        }',
    '    }',
    '}',
  ].join(NL);
  const goodNode = [
    '#[derive(Clone)]',
    'pub struct RetryConfig {',
    '    pub max_attempts: u32,',
    '    pub initial_delay: std::time::Duration,',
    '    pub backoff_factor: f64,',
    '    pub should_retry: Option<Arc<dyn Fn(&WorkflowError) -> bool + Send + Sync>>,',
    '}',
    '',
    '#[derive(Debug, Clone)]',
    'pub struct NodeConfig {',
    '    pub name: String,',
    '    pub timeout: Option<std::time::Duration>,',
    '    pub retry_config: Option<RetryConfig>,',
    '    pub rerun_on_resume: Option<bool>,',
    '}',
    '',
    '#[derive(Debug, Clone, Default)]',
    'pub struct NodeResult {',
    '    pub output: serde_json::Value,',
    '    pub routes: Vec<String>,',
    '}',
  ].join(NL);
  const goodRoute = [
    '//! Routing — ADK 2.0 official shape.',
    'use serde::{Deserialize, Serialize};',
    '',
    '#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]',
    'pub enum Route {',
    '    StringRoute(String),',
    '    IntRoute(i64),',
    '    BoolRoute(bool),',
    '    MultiRoute(Vec<String>),',
    '    Default,',
    '}',
    '',
    'impl Route {',
    '    pub fn matches(&self, emitted: &[String]) -> bool {',
    '        match self {',
    '            Self::StringRoute(s) => emitted.iter().any(|e| e == s),',
    '            Self::IntRoute(n) => emitted.iter().any(|e| e == &n.to_string()),',
    '            Self::BoolRoute(b) => emitted.iter().any(|e| e == &b.to_string()),',
    '            Self::MultiRoute(vs) => vs.iter().any(|v| emitted.iter().any(|e| e == v)),',
    '            Self::Default => false,',
    '        }',
    '    }',
    '}',
  ].join(NL);
  const goodPlatform = [
    'pub type TimeProvider = std::sync::Arc<dyn Fn() -> chrono::DateTime<chrono::Utc> + Send + Sync>;',
    'pub type UUIDProvider = std::sync::Arc<dyn Fn() -> String + Send + Sync>;',
    '',
    'pub struct Platform {',
    '    time: TimeProvider,',
    '    uuid: UUIDProvider,',
    '}',
    '',
    'impl Platform {',
    '    pub fn new() -> Self {',
    '        Self {',
    '            time: std::sync::Arc::new(chrono::Utc::now),',
    '            uuid: std::sync::Arc::new(|| uuid::Uuid::new_v4().to_string()),',
    '        }',
    '    }',
    '    pub fn with_time_provider(mut self, provider: TimeProvider) -> Self {',
    '        self.time = provider;',
    '        self',
    '    }',
    '    pub fn with_uuid_provider(mut self, provider: UUIDProvider) -> Self {',
    '        self.uuid = provider;',
    '        self',
    '    }',
    '    pub fn now(&self) -> chrono::DateTime<chrono::Utc> {',
    '        (self.time)()',
    '    }',
    '    pub fn new_uuid(&self) -> String {',
    '        (self.uuid)()',
    '    }',
    '}',
  ].join(NL);
  // ⚠️ **N16 的夹具** —— 端脑 flow 事件面的**宿主事件**必须走平台。
  //   ⚠️ **故意在注释里留一句 `Event::new(`** ⇒ ⇒ 判据**只认代码**
  //   ⇒ ⇒ 这一条夹具本身就是「负控的负控」：注释不许顶缸。
  const goodFlowRuntimeMod = [
    '//! 端脑 flow 运行时。',
    'use synapse::adk::workflow::event::{Event, NodeInfo};',
    '',
    'fn emit_flow_end(obs: &Observer) {',
    '    // 以前这里是 Event::new( … ) ⇒ ⇒ 现在必须走平台。',
    '    let _ = Event {',
    '        node_info: NodeInfo::new("__flow_end__"),',
    '        ..Event::new_with(&obs.platform, obs.execution_id.0.to_string(), "flow")',
    '    };',
    '}',
  ].join(NL);
  const goodFlowRuntimeNode = [
    'fn send_node_start(obs: &Observer) {',
    '    let _ = Event {',
    '        node_info: NodeInfo::new("n1"),',
    '        ..Event::new_with(&obs.platform, obs.execution_id.0.to_string(), "n1")',
    '    };',
    '}',
  ].join(NL);
  const goodFlowRuntimeBuild = [
    'fn build(observer: Option<&Observer>) {',
    '    let mut workflow = Workflow::new("flow");',
    '    workflow.with_invocation_id(execution_id.0.to_string());',
    '    workflow.with_platform(observer.map(|o| o.platform.clone()).unwrap_or_default());',
    '}',
  ].join(NL);
  const goodTele = ['// 端脑', 'let x = "nodeInfo";', 'let y = event.node_info.path;'].join(NL);

  const snapshot = {
    repo: 'google/adk-go',
    commit: 'fixture',
    retrievedAt: '2026-11-18',
    structs: {
      Event: {
        fields: [
          { go: 'ID', json: 'id', omitempty: false },
          { go: 'Timestamp', json: 'timestamp', omitempty: false },
          { go: 'InvocationID', json: 'invocationId', omitempty: false },
          { go: 'IsolationScope', json: 'isolationScope', omitempty: true },
          { go: 'Author', json: 'author', omitempty: false },
          { go: 'Actions', json: 'actions', omitempty: false },
          { go: 'Routes', json: 'routes', omitempty: true },
          { go: 'RequestedInput', json: 'requestedInput', omitempty: true },
          { go: 'Output', json: 'output', omitempty: true },
          { go: 'NodeInfo', json: 'nodeInfo', omitempty: true },
        ],
      },
      NodeInfo: {
        fields: [
          { go: 'Path', json: 'path', omitempty: true },
          { go: 'MessageAsOutput', json: 'messageAsOutput', omitempty: true },
          { go: 'OutputFor', json: 'outputFor', omitempty: true },
        ],
      },
      RequestInput: {
        fields: [
          { go: 'InterruptID', json: 'interruptId', omitempty: false },
          { go: 'Message', json: 'message', omitempty: true },
          { go: 'ResponseSchema', json: 'responseSchema', omitempty: true },
          { go: 'Payload', json: 'payload', omitempty: true },
        ],
      },
      EventActions: {
        fields: [
          { go: 'StateDelta', json: 'stateDelta', omitempty: false },
          { go: 'ArtifactDelta', json: 'artifactDelta', omitempty: false },
        ],
      },
      NodeConfig: {
        fields: [
          { go: 'ParallelWorker', json: null },
          { go: 'RerunOnResume', json: null },
          { go: 'WaitForOutput', json: null },
          { go: 'RetryConfig', json: null },
          { go: 'Timeout', json: null },
          { go: 'EmitsOwnSpan', json: null },
        ],
      },
      RetryConfig: {
        fields: [
          { go: 'MaxAttempts', json: null },
          { go: 'InitialDelay', json: null },
          { go: 'MaxDelay', json: null },
          { go: 'BackoffFactor', json: null },
          { go: 'Jitter', json: null },
          { go: 'ShouldRetry', json: null },
        ],
      },
    },
    route: {
      types: ['Route', 'StringRoute', 'IntRoute', 'BoolRoute', 'MultiRoute'],
      defaultSentinel: 'Default',
    },
    platform: {
      types: ['TimeProvider', 'UUIDProvider'],
      funcs: ['WithTimeProvider', 'WithUUIDProvider', 'Now', 'NewUUID'],
    },
    eventPlatformCalls: ['NewUUID', 'Now'],
  };

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const good = {
    snapshot, synapseEvent: goodEvent, synapseNode: goodNode, synapseRoute: goodRoute,
    synapsePlatform: goodPlatform, teleSrc: goodTele,
    teleFlowRuntimeMod: goodFlowRuntimeMod, teleFlowRuntimeNode: goodFlowRuntimeNode,
    teleFlowRuntimeBuild: goodFlowRuntimeBuild,
    // ⚠️ **N17 的夹具**：与**真源**同形状 —— 一段剥得掉注释的 Rust 源码，
    //   里面**注释里**写着旧名（史证），代码里没有（退休已成事实）。
    synapseSrc: [
      '//! 旧 BSP 引擎（compose::graph）退休后的模块树 —— 考古注释不顶缸。',
      'pub mod agent;',
      'pub mod deep;',
      'pub mod workflow;',
      'fn main() { let _ = 1; }',
    ].join(NL),
    synapseTests: [
      '// tests：GraphReActAgent 那一族的测试已随旧引擎删除。',
      'use synapse::adk::workflow::Workflow;',
    ].join(NL),
  };
  const mutate = (fn) => {
    const c = clone(good);
    fn(c);
    return c;
  };
  const broken = [
    ['N2', '事件类型名退回 WorkflowEvent', mutate((c) => {
      c.synapseEvent = c.synapseEvent.replace('pub struct Event {', 'pub struct WorkflowEvent {');
    })],
    ['N3', 'nodeInfo 退回 node_info', mutate((c) => {
      c.synapseEvent = c.synapseEvent.replace('#[serde(rename = "nodeInfo")]', '#[serde(rename = "node_info")]');
    })],
    ['N4', '官方必填的 interruptId 被 skip 掉', mutate((c) => {
      c.synapseEvent = c.synapseEvent.replace('#[serde(rename = "interruptId", default)]', '#[serde(rename = "interruptId", default, skip_serializing_if = "String::is_empty")]');
    })],
    ['N5', 'NodeInfo 多了自己发明的字段', mutate((c) => {
      c.synapseEvent = c.synapseEvent.replace(
        '    #[serde(rename = "outputFor", default, skip_serializing_if = "Option::is_none")]',
        '    #[serde(rename = "nodeId", default)]' + NL + '    pub node_id: String,' + NL + '    #[serde(rename = "outputFor", default, skip_serializing_if = "Option::is_none")]'
      );
    })],
    ['N6', 'RequestInput 少了官方的 interruptId', mutate((c) => {
      c.synapseEvent = c.synapseEvent.replace('    #[serde(rename = "interruptId", default)]' + NL + '    pub interrupt_id: String,' + NL, '');
    })],
    ['N7', 'routes 的元素不是字符串', mutate((c) => {
      c.synapseEvent = c.synapseEvent.replace('pub routes: Vec<String>,', 'pub routes: Vec<RouteValue>,');
    })],
    ['N8', 'backoff_factor 退回自造的名字', mutate((c) => {
      c.synapseNode = c.synapseNode.replace('pub backoff_factor: f64,', 'pub backoff_multiplier: f64,');
    })],
    ['N9', '端脑又写起旧的 wire 名', mutate((c) => {
      c.teleSrc = c.teleSrc + NL + 'let legacy = "node_info";';
    })],
    ['N10', '兜底哨兵的名字不是官方的 Default', mutate((c) => {
      c.synapseRoute = c.synapseRoute.replace('    Default,', '    DefaultRoute,');
    })],
    ['N11', '匹配入参不是官方那枚字符串', mutate((c) => {
      c.synapseRoute = c.synapseRoute.replace('emitted: &[String]', 'emitted: &[&str]');
    })],
    ['N11', 'IntRoute 那一臂不再按 fmt.Sprint 的形状归一', mutate((c) => {
      c.synapseRoute = c.synapseRoute.replace(
        '            Self::IntRoute(n) => emitted.iter().any(|e| e == &n.to_string()),',
        '            Self::IntRoute(_) => false,'
      );
    })],
    ['N12', 'Default 哨兵自己匹配了', mutate((c) => {
      c.synapseRoute = c.synapseRoute.replace('Self::Default => false,', 'Self::Default => !emitted.is_empty(),');
    })],
    // ⚠️ **N13/N14 的坏法**：官方那五个「必上线」字段与 `actions` 的两个
    //   delta map —— **缺席＝官方消费者读到零值**，而 adk-python 侧那两个
    //   dict 是 non-Optional ⇒ ⇒ 缺席＝整条事件被带走。
    ['N13', '官方必上线的 invocationId 缺席', mutate((c) => {
      c.synapseEvent = c.synapseEvent.replace(
        '    #[serde(rename = "invocationId", default)]' + NL + '    pub invocation_id: String,' + NL,
        ''
      );
    })],
    ['N14', 'actions 的 delta map 被 skip 掉', mutate((c) => {
      c.synapseEvent = c.synapseEvent.replace(
        '    #[serde(rename = "stateDelta", default)]',
        '    #[serde(rename = "stateDelta", default, skip_serializing_if = "BTreeMap::is_empty")],'
      );
    })],
    ['N14', 'actions 的 delta map 被 #[serde(skip)] 吃掉', mutate((c) => {
      c.synapseEvent = c.synapseEvent.replace(
        '    #[serde(rename = "stateDelta", default)]',
        '    #[serde(rename = "stateDelta", skip)],'
      );
    })],
    // ⚠️ **N15 的坏法**：官方那族「时间／UUID provider 可注入」的名词 ＋ 机制。
    ['N15', '事件构造把 id 写死了（不走官方那个 provider）', mutate((c) => {
      c.synapseEvent = c.synapseEvent.split('            id: platform.new_uuid(),').join('            id: uuid::Uuid::new_v4().to_string(),');
    })],
    ['N15', '官方 provider 的类型名被改成自造名', mutate((c) => {
      c.synapsePlatform = c.synapsePlatform.split('UUIDProvider').join('IdProvider');
    })],
    ['N15', '官方 provider 的入口不见了', mutate((c) => {
      c.synapsePlatform = c.synapsePlatform.split('    pub fn with_uuid_provider(mut self, provider: UUIDProvider) -> Self {').join('');
    })],
    ['N14', '我们的事件没有官方那个 actions', mutate((c) => {
      c.synapseEvent = c.synapseEvent.replace(
        '#[derive(Debug, Clone, Default, Serialize, Deserialize)]' + NL +
        'pub struct EventActions {' + NL +
        '    #[serde(rename = "stateDelta", default)]' + NL +
        '    pub state_delta: BTreeMap<String, serde_json::Value>,' + NL +
        '    #[serde(rename = "artifactDelta", default)]' + NL +
        '    pub artifact_delta: BTreeMap<String, i64>,' + NL +
        '}',
        ''
      );
    })],
    // ⚠️ **N16 的坏法**：端脑**宿主补**的事件绕开平台 ＋ 平台没到引擎。
    ['N16', '宿主事件退回 Event::new（绕开平台）', mutate((c) => {
      c.teleFlowRuntimeMod = c.teleFlowRuntimeMod.replace(
        '..Event::new_with(&obs.platform, obs.execution_id.0.to_string(), "flow")',
        '..Event::new(obs.execution_id.0.to_string(), "flow")'
      );
    })],
    ['N16', '宿主事件就地 new 一个默认档（没拿平台）', mutate((c) => {
      c.teleFlowRuntimeNode = c.teleFlowRuntimeNode.replace('&obs.platform', '&Platform::default()');
    })],
    ['N16', '平台没到引擎', mutate((c) => {
      c.teleFlowRuntimeBuild = c.teleFlowRuntimeBuild.replace(
        '    workflow.with_platform(observer.map(|o| o.platform.clone()).unwrap_or_default());' + NL,
        ''
      );
    })],
    // ⚠️ **N17 的坏法**：旧引擎那一族**回来** —— 三种形状各一道（模块声明／
    //   use 路径／类型名）⇒ ⇒ 哪一种都躲不掉。
    ['N17', '旧引擎的模块声明回来了', mutate((c) => {
      c.synapseSrc = c.synapseSrc + NL + 'pub mod multiagent;';
    })],
    ['N17', '旧引擎的 use 路径回来了', mutate((c) => {
      c.synapseSrc = c.synapseSrc + NL + 'use crate::compose::graph::Graph;';
    })],
    ['N17', '旧引擎的类型名回来了', mutate((c) => {
      c.synapseTests = c.synapseTests + NL + 'struct RouterSupervisorBuilder;';
    })],
  ];

  // ⚠️ **负控：判据只认代码** —— 注释里出现 `Event::new(` ⇒ ⇒ 闸**不许**红。
  //   （若判据不剥注释，尺子会被**注释**顶缸 ⇒ ⇒ 与「有界窗口会被邻居满足」
  //   同一族，但这里撞的不是窗口而是**注释**。）
  const negatives = [
    ['注释里写着 Event::new( ⇒ ⇒ 判据只认代码', mutate((c) => {
      c.teleFlowRuntimeNode = c.teleFlowRuntimeNode.replace(
        'fn send_node_start(obs: &Observer) {',
        '// 以前是 Event::new( … ) ⇒ ⇒ 现在走平台。' + NL + 'fn send_node_start(obs: &Observer) {'
      );
    })],
    // ⚠️ **N17 的负控**：史证注释里**逐字写着**旧引擎的模块路径与类型名
    //   （synapse 里活着的文件就是这么写的——考古注释）⇒ ⇒ 不剥注释，
    //   尺子会被**自己家的史证**顶缸。
    ['注释里写着 compose::graph／GraphReActAgent ⇒ ⇒ 判据只认代码', mutate((c) => {
      c.synapseSrc = c.synapseSrc.replace(
        'fn main() { let _ = 1; }',
        '/// 旧 BSP 引擎（compose::graph）与 GraphReActAgent 已退休 —— 这行注释不许红。'
        + NL + 'fn main() { let _ = 1; }'
      );
    })],
  ];

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  const clean = evaluate(good);
  for (const f of clean) console.log('    · 夹具上的发现：[' + f.rule + '] ' + f.msg);
  check('合规夹具 ⇒ 零条发现', clean.length === 0);

  for (const [rule, name, fixture] of broken) {
    const findings = evaluate(fixture);
    const hit = findings.filter((f) => f.rule === rule);
    const others = findings.filter((f) => f.rule !== rule);
    for (const f of findings) console.log('    · 发现：[' + f.rule + '] ' + f.msg);
    check('坏法「' + name + '」⇒ 当场逮到 ' + rule + '（发现 ' + findings.length + ' 条）', hit.length === 1);
    check('坏法「' + name + '」⇒ **恰好一条**红（不多不少）', others.length === 0);
  }

  for (const [name, fixture] of negatives) {
    const findings = evaluate(fixture);
    for (const f of findings) console.log('    · 发现：[' + f.rule + '] ' + f.msg);
    check('负控「' + name + '」⇒ 闸**零发现**（判据只认代码，注释不许顶缸）', findings.length === 0);
  }

  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

if (process.argv[1] && process.argv[1].endsWith('check-adk2-official-names.mjs')) {
  if (process.argv.includes('--self-test')) selfTest();
  else main();
}