#!/usr/bin/env node
/**
 * ADK 2.0 工作流 × 工具面 —— 「工具是不是工作流的一部分」这一刀的尺子
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 2026-11-26（评估）问的是两件事：
 *
 *   ❶ **ADK 2.0 的 workflow 我们支持到哪了？**
 *   ❷ **「tools 也是 workflow 的一部分」—— 我们内置的工具转化过去了吗？**
 *
 * 那天的答案：**❶ 引擎侧基本到位，节点侧只装配了三分之一；❷ 一个都没转化。**
 *
 * ⚠️ 2026-11-26 实施 **P0①**（工具进工作流）之后：**❷ 变了** ——
 *   「tool」节点现在走端脑自己的工具注册表
 *   （同一批 provider ＋ 同一道策略门）⇒ ⇒ 两个世界合上了第一格。
 *   这一刀把尺子也一起更新了（**债销了 ⇒ ⇒ 基线变 ⇒ ⇒ 判据不许再让它回去**）。
 *
 * ## 十二条阻断不变量（今天绿 ⇒ ⇒ 以后必须一直绿）
 *
 *   B1 端脑 flow 的编译面**必须**是 ADK 2.0 引擎
 *      （synapse::adk::workflow::engine），且**不许**退回旧 BSP 图引擎
 *      （compose::graph / compose::runnable）。
 *   B2 synapse 引擎**必须**保留 ToolNode
 *      —— ADK 2.0「工具即节点」那一族的**承载体**（删了 ⇒ ⇒ 那一族没有落点）。
 *   B3 端脑 flow schema **必须**保留 tool 节点种类
 *      —— 那一格**不许悄悄删**（删了 ⇒ ⇒ 欠账从视野里消失）。
 *   B4 端脑工具注册表**必须**保留可枚举入口 list_all
 *      —— 「工具清单」的**单一真相源**（没了 ⇒ ⇒ 没人说得清有哪些工具）。
 *   B5 **tool 节点必须经端脑工具注册表派发**（2026-11-26 新加）
 *      —— 老那条 MCP 适配器（自称 kind=tool、直接 HTTP 回去）就是一条
 *      **绕开注册表、也绕开策略门**的旁门 ⇒ ⇒ 它不许复活。
 *   B6 **配置不许住在 payload 里**（2026-11-26 第二刀新加）
 *      —— 带配置的那几种节点，配置住在**节点自己的 type 那一格**
 *      ⇒ ⇒ 适配器只许从 params.<字段> 读
 *      ⇒ ⇒ 不许再从「上一格递下来的那个 JSON」里按名字抠
 *      ⇒ ⇒ 否则「图上写的」与「跑出来的」可以是两个东西。
 *   B7 **canonical 住在服务端**（2026-11-27 第三刀新加）
 *      —— 节点种类的清单由端脑导出（GET /api/flows/schema）
 *      ⇒ ⇒ 客户端不许另抄一份 ⇒ ⇒ 真相源只有一处。
 *   B8 **kind 名只有一套口径**（2026-11-27 第三刀新加）
 *      —— 线上那个 tag（serde 认的）== as_str 说的
 *      ⇒ ⇒ 客户端按哪套发不再是问题。
 *   B9 **目录不许承诺它做不到的事**（2026-11-27 第四刀新加）
 *      —— 「在册」（wire schema 收）与「可达」（真能跑）分成**两格**
 *      ⇒ ⇒ 目录每一种带 available 一格（由**退役名单**推出）
 *      ⇒ ⇒ 目录说「可达」的那种**必须真能编出来**
 *      ⇒ ⇒ 生产装不上的必须**明说退役**（不许沉默）
 *      ⇒ ⇒ 否则「照着目录画」＝「照着画一个跑不了的东西」。
 *   B10 **上限那一格必须真进推理请求体**（2026-11-27 第五刀新加）
 *      —— 「送到」与「生效」分成**两格**：声明了 ≠ 读到了 ≠ 进了请求体
 *      ⇒ ⇒ 请求体那一格必须真的有 max_tokens（只在有值时写）
 *      ⇒ ⇒ 工具链那条路**同口径**（不许「带不带工具」决定上限生不生效）。
 *   B11 **对面那一格不许停在「送到」**（2026-11-27 第五刀新加）
 *      —— 远端叶区那一侧必须有**一个**读法（wire 层 ＋ 技能层）
 *      ⇒ ⇒ 否则端脑送过去了、对面读不到 ⇒ ⇒ 那一格是「送到」不是「生效」。
 *   B12 **对面那一格必须真进对面的 LLM 请求体**（2026-11-27 第六刀新加）
 *      —— 「读得到」与「真消费」分成**两格**：wire 有读法 ≠ 对面用得上
 *      ⇒ ⇒ A2A 入口用唯一读法（synapse::a2a::protocol）取出上限
 *      ⇒ ⇒ 真进对面叶区承载体（prefrontal）的 LlmRequest（每请求覆盖配置档；
 *         没带 ⇒ 仍是配置档 ⇒ 行为逐字不变）⇒ ⇒ provider 请求体真的写那一格。
 *      ⚠️ 叶区那一族（temporal／parietal／occipital 技能）的消费点 —— **第七刀已销账（B13）**
 *         （用户口径：叶区才是真 agent；大脑只准基础工具／环境／服务＋workflow 执行）。
 *   B13 **叶区那一族把上限真消费进各自那次 LLM 调用**（2026-11-27 第七刀新加）
 *      —— B12 销的是 prefrontal 的账；叶区三仓的技能各自调 LLM ⇒ ⇒ 每一处都要真消费
 *      ⇒ ⇒ 读法只用技能层那一格（ctx.max_tokens()；不许自抄 synapse 的 protocol 读法）
 *      ⇒ ⇒ temporal：直送＋翻译两条路的请求体真的写那一格（没带 ⇒ 不写，逐字一致）
 *      ⇒ ⇒ parietal：对话模型顶上那条路真的写（时序模型 /v1/forecast 不是 OpenAI chat ⇒ 无此格）
 *      ⇒ ⇒ occipital：VLM 顶上那条腿认（没带 ⇒ 存量默认 512／1024，行为逐字不变）。
 *
 * ## 九条事实快照（今天绿 ⇒ ⇒ 事实变了就红 ⇒ ⇒ 要人工核）
 *
 *   F1 **节点装配矩阵**（四格：声明 16／单例装配 5／工厂装配 6／装不上 1）
 *   F2 llm 节点**被丢弃**的参数集合（**下限 0** ⇒ ⇒ 债已销，不许回退）
 *   F3 内置工具面的四个名字（mcp: / wasm: / web_fetch / web_read）
 *   F4 桌面端 Studio 的节点种类集合（今天 5 种）
 *   F5 ADK 2.0 ToolNode 的构造点（今天 **0** ⇒ ⇒ 没人造它）
 *   F6 UnknownTool 的构造点（**下限 1** ⇒ ⇒ 债已销，不许回退）
 *   F7 flow 面对端脑工具注册表的引用（**下限 1** ⇒ ⇒ 债已销，不许回退）
 *   F8 **带配置节点的参数逐格生效**（2026-11-26 第二刀新加）
 *      —— 每一格参数都必须真的被读到（params.<字段>）
 *      ⇒ ⇒ 「声明了但没人读」那一族不许悄悄回来。
 *      ⚠️ llm 那一族由 **F2** 量 ⇒ ⇒ 本条管另外七种。
 *   F9 **客户端只画「可达」的**（2026-11-27 第四刀新加）
 *      —— 目录说了「可达」⇒ ⇒ 客户端就得**照着画可达的**
 *      ⇒ ⇒ 不画可达的 ＝ 用户画不出端脑支持的那种
 *      ⇒ ⇒ 画了不可达的 ＝ 用户画出一个必定编不出来的东西
 *   F10 **数字链不许把三值压成两值：「没填」≠「填 0」**（2026-11-29 㤢⑲ 新加）
 *      —— 端脑那侧 ⟪timeout_ms: Option<u64>⟫ 是**三值**（缺席/0/其它）
 *      ⇒ ⇒ 0 是合法值不是哨兵（⟪build.rs⟫ 把 JSON 0 读成 Some(0) ⇒ ⇒ 立即超时）
 *      ⇒ ⇒ 可选数字**不许预填**；空串 ⇒ 「没填」；清空 ⇒ **删键**
 *      ⇒ ⇒ ⟪out[name]=undefined⟫ 键仍存在 ⇒ ⇒ 服务端仍读到「那一格存在」
 *      ⇒ ⇒ **必填而留空**也是一格形状 —— 存之前判住（㤢㑈 补十六），
 *        界面显示 `*` 不等于守卫判过
 *      ⇒ ⇒ **「留空就是没填」对每一类型成立**（㤢㑉 补十七）：守卫的
 *        「没填」= ⟪undefined⟫ **或空串**（必填字符串留空以前一路放行 ⇒ ⇒
 *        存一份空模板 ⇒ ⇒ 跑时空模板 —— 失败长得像成功再前一格）；
 *        可选的空串在 wire 上**换成缺席**（⟪dropBlank⟫）
 *   F11 **condition 的分支绑定：能画 ＋ 判住 ＋ 真进 wire**（2026-11-29 㤢⑶ 新加）
 *      —— 服务端 ⟪validate.rs⟫ 判「声明的每一个分支标签必须有一条出边绑定」
 *      （⟪UnboundBranchLabel⟫）⇒ ⇒ 画布那一格以前写死 null ⇒ ⇒ 用户**结构性地
 *      画不出合法图**：「画得出来」与「存得进去」两格各说各话（承「在册/可达」）
 *      ⇒ ⇒ 边映射真带 ⟪branch⟫（钉到 **build 的段** —— 裸搜会被 parse 那处喂饱）
 *      ⇒ ⇒ 绑定选择器真接回边模型（钉到**调用点**，不是定义）
 *      ⇒ ⇒ 存之前判住（inline 与横幅**同一句话**），且 ⟪createFlow⟫ 之前 return false
 *
 * ⚠️ **快照位钉的是「欠到哪了」不是「对错」** —— F1 的第四格／F2／F5 今天的
 *   基线**就是缺陷**（8 种节点装不上、5 个参数被丢、ToolNode 没人造）。
 *   它们被钉住，是为了让欠账**机器可读**且**不许悄悄长**：
 *   销一条债 ⇒ ⇒ 事实变了 ⇒ ⇒ 闸红 ⇒ ⇒ 人工更新基线（那是**进步**，不是事故）。
 *
 * ⚠️ **F6 曾经是假零**（2026-11-26 真跑自曝）：它量的是
 *   「FlowError::UnknownTool」那个**不存在的字面** ⇒ ⇒ 真变体叫
 *   「FlowValidationError::UnknownTool」⇒ ⇒ 「零构造点」这件事从来没被量到过。
 *   现在量的是**真变体**，并且从「快照 0」翻成了「**下限 1**」
 *   —— 债销了 ⇒ ⇒ 判据不许再让它悄悄回到 0。
 *
 * ## 用法
 *
 *   node scripts/check-adk2-workflow-tools.mjs              # 判
 *   node scripts/check-adk2-workflow-tools.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 37;

/**
 * 事实基线（实测 ⇒ ⇒ 快照位的「今天」）。
 *
 * ⚠️ **基线不是「对」** —— 它是「**欠到哪了**」的可机读快照。
 *   销债 ⇒ ⇒ 改这里（并顺手把那条欠账从设计文档里划掉）。
 */
export const BASELINE = {
  /** 生产注册表装的**单例**适配器（with_default_adapters）。 */
  registered: ['answer', 'code', 'condition', 'human', 'variable'],
  /** 生产注册表装的**工厂**（按节点参数构建的那一族）—— 2026-11-26 起六种。 */
  factoryKinds: ['http_request', 'knowledge', 'llm', 'lobe', 'skill', 'tool'],
  /** schema 声明的节点种类。 */
  declared: [
    'answer', 'code', 'condition', 'http_request', 'human', 'knowledge', 'llm',
    'lobe', 'loop', 'parallel', 'plugin', 'skill', 'start', 'subflow', 'tool', 'variable',
  ],
  /** 生产上装不上的节点种类（start 是入口，不算）。 */
  missing: ['plugin'],
  /** llm 节点声明了、但适配器**没读**的参数（**下限 0** ⇒ ⇒ 债已销）。 */
  llmDropped: [],
  // ⚠️ **桌面端 Studio 的 kind 清单不再钉在这里**（2026-11-27 第三刀）：
  //   那一格改成**从端脑读**（GET /api/flows/schema）⇒ ⇒ 客户端不再有清单
  //   ⇒ ⇒ 这里钉它就是钉一份**已经不存在的东西** ⇒ ⇒ 删掉（改由 F4 的负控盯）。
  /** 内置工具面的四个名字（缺一个就是工具面缩水了）。 */
  toolFaces: ['mcp:', 'wasm:', 'web_fetch', 'web_read'],
};

/**
 * 带配置的那一族 —— 配置住在**节点自己的 type 那一格**。
 *
 * ⚠️ **llm 不在这张表里** ⇒ ⇒ 它由 F2 单量（llmDropped）
 *   ⇒ ⇒ 免得「一处改动撞两条」⇒ ⇒ 自检的「恰好一条红」不成立。
 * ⚠️ **subflow／loop 的映射住在 build.rs**（它们要 blob ⇒ ⇒ 走特判
 *   ⇒ ⇒ 那条路不是同步工厂）⇒ ⇒ 两个文件都算。
 */
export const CONFIGURED_KINDS = {
  tool: ['tool.rs'],
  lobe: ['lobe.rs'],
  skill: ['skill.rs'],
  knowledge: ['knowledge.rs'],
  http_request: ['http.rs'],
  subflow: ['subflow.rs', 'build.rs'],
  loop: ['loop_node.rs', 'build.rs'],
};
/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
export function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/** 去掉注释（行注释 ＋ 块注释）⇒ ⇒ 判「代码」的规则都吃剥过的。 */
export function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split(NL)
    .map((line) => {
      let idx = -1;
      for (let i = 0; i + 1 < line.length; i++) {
        if (line[i] === '/' && line[i + 1] === '/' && line[i - 1] !== ':') {
          idx = i;
          break;
        }
      }
      return idx >= 0 ? line.slice(0, idx) : line;
    })
    .join(NL);
}

/** 从某个标记切到下一个标记（段切分 ⇒ ⇒ 不许整份文件裸搜）。 */
export function segmentBetween(src, startMarker, endMarker) {
  const at = src.indexOf(startMarker);
  if (at < 0) return '';
  const end = src.indexOf(endMarker, at + startMarker.length);
  if (end < 0) return src.slice(at);
  return src.slice(at, end);
}

/** schema 声明的节点种类：as_str 那张表是**唯一真相源**（变体名 → 线形名）。 */
export function parseDeclaredKinds(kindsSrc) {
  const seg = segmentBetween(kindsSrc, 'pub fn as_str(', 'impl NodeKind');
  const pairs = [];
  for (const m of seg.matchAll(/Self::(\w+)\(_\) => "(\w+)"/g)) pairs.push([m[1], m[2]]);
  return pairs;
}

/**
 * **parietal 那一族**（2026-09-25 搬家之前的 kind）—— 与服务端 16 种**零重叠**。
 *
 * ⚠️ **负控用**（F4）⇒ ⇒ 任何编辑器里再出现它们，就是「客户端又抄了一份错的清单」。
 */
export const PARIETAL_KINDS = ['source', 'transform', 'agent', 'sink', 'rule'];

/**
 * **编辑器里自己抄的 kind 清单**（负控用）。
 *
 * ⚠️ **剥掉注释再数** ⇒ ⇒ 说明文字里提到那五个词不算 ⇒ ⇒ 免得误伤。
 */
export function parseHardcodedKinds(editorSrc) {
  const code = stripComments(editorSrc || '');
  const found = [];
  for (const k of PARIETAL_KINDS) {
    if (hits(code, "'" + k + "'") > 0 || hits(code, '"' + k + '"') > 0) found.push(k);
  }
  return found;
}

/** 帕卡 → 蛇形（SubFlow ⇒ sub_flow）—— serde 的 rename_all 就是这个口径。 */
export function toSnakeCase(name) {
  return String(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();
}

/**
 * 某个变体在**线上**那个 tag（serde 认的那个）。
 *
 * ⚠️ serde 的 rename_all = "snake_case" 会把变体名 SubFlow 写成 sub_flow
 *   ⇒ ⇒ 除非变体上挂了 #[serde(rename = "…")]，否则 tag 就是蛇形变体名。
 */
export function serdeTagOf(kindsSrc, variant) {
  const seg = segmentBetween(kindsSrc, 'pub enum NodeKind {', 'impl NodeKind');
  let pending = '';
  for (const line of seg.split(NL)) {
    const t = line.trim();
    const attr = /^#\[serde\((.*)\)\]$/.exec(t);
    if (attr) {
      const rm = /rename\s*=\s*"([^"]+)"/.exec(attr[1]);
      pending = rm ? rm[1] : '';
      continue;
    }
    const vm = /^([A-Z]\w*)\s*\(/.exec(t);
    if (vm) {
      if (vm[1] === variant) return pending || toSnakeCase(vm[1]);
      pending = '';
      continue;
    }
    if (t.startsWith('#[')) continue;
    pending = '';
  }
  return '';
}

/** 每个适配器文件自称的 kind（fn kind(&self) -> &'static str { "…" }）。 */
export function parseAdapterKinds(adapters) {
  const out = {};
  for (const [file, src] of Object.entries(adapters || {})) {
    const m = src.match(/fn kind\(&self\) -> &'static str \{\s*"(\w+)"/);
    if (m) out[file.replace(/\.rs$/, '')] = m[1];
  }
  return out;
}

/** 生产注册表装了哪些（reg.register(super::<mod>::… ⇒ 该适配器自称的 kind）。 */
export function parseRegisteredKinds(registrySrc, adapterKinds) {
  const seg = segmentBetween(registrySrc, 'pub fn with_default_adapters', 'pub fn register');
  const out = [];
  for (const m of seg.matchAll(/reg\.register\(super::(\w+)::/g)) {
    const kind = adapterKinds[m[1]];
    if (kind) out.push(kind);
  }
  return [...new Set(out)].sort();
}

/**
 * 生产注册表装的**工厂**（register_factory("kind", …)）—— 带配置的那一族。
 *
 * ⚠️ 为什么单列一格（2026-11-26）：「带配置的那几种」（工具名／模型名／URL）
 *   的配置住在**节点自己**的 type 那一格 ⇒ ⇒ **全局单例装不下**
 *   ⇒ ⇒ 它们走**按节点构建**的那条路 ⇒ ⇒ 「装上了」这件事**不在**
 *   with_default_adapters 那张表里。
 */
export function parseFactoryKinds(stateSrc) {
  const out = [];
  for (const m of (stateSrc || '').matchAll(/register_factory\(\s*"(\w+)"/g)) {
    out.push(m[1]);
  }
  return [...new Set(out)].sort();
}

/**
 * **退役名单**（唯一真相源 availability.rs）—— 「在册」与「可达」的分界。
 *
 * ⚠️ 只取每一条里的**第一个**字面量（kind 名）⇒ ⇒ 理由那一句（CJK）
 *   不参与匹配 ⇒ ⇒ 不会把理由里的词误当成 kind。
 */
export function parseRetiredKinds(src) {
  const seg = segmentBetween(src, 'pub const RETIRED_KINDS', '];');
  const out = [];
  for (const line of seg.split(NL)) {
    // ⚠️ **逐行、整行就是一个 quoted token**（2026-11-27 真跑自曝：
    //   钉「( 后面那个引号」⇒ ⇒ **只认得出第一条** ⇒ ⇒ 多于一条就漏
    //   ⇒ ⇒ 夹具里那条「brand_new」解析不出来 ⇒ ⇒ 变异撞了两条判据）。
    //   ⇒ ⇒ 改成「整行就是一个 kind 名」⇒ ⇒ 理由那一句（散文，带空格与
    //   中文）永远匹配不上 ⇒ ⇒ 不会把理由里的词当成 kind。
    const m = /^\s*"([a-z][a-z0-9_]*)",\s*$/.exec(line);
    if (m) out.push(m[1]);
  }
  return [...new Set(out)].sort();
}

/** build_node 里特判（不需要注册表）的那几种节点。 */
export function parseSpecialKinds(buildSrc, variantToKind) {
  const seg = segmentBetween(buildSrc, 'async fn build_node', '\n}\n');
  const out = [];
  for (const m of seg.matchAll(/NodeKind::(\w+)\(/g)) {
    const kind = variantToKind[m[1]];
    if (kind && !out.includes(kind)) out.push(kind);
  }
  return out;
}

/** LlmParams 的字段名。 */
export function parseLlmParamFields(kindsSrc) {
  const seg = segmentBetween(kindsSrc, 'pub struct LlmParams', 'pub struct LobeParams');
  const out = [];
  for (const m of seg.matchAll(/pub (\w+):/g)) out.push(m[1]);
  return out;
}

/**
 * 某个 Params 结构体的字段名。
 *
 * ⚠️ **词元钉到「从节点参数读到了」那一步**：判「有没有读」而只钉字段名
 *   ⇒ ⇒ 一个叫 params.model_count 的字段能把 model 骗过去
 *   ⇒ ⇒ 钉 **params.<字段>**（约定：工厂里那个局部变量叫 params）。
 */
export function parseParamFields(kindsSrc, structName) {
  const seg = segmentBetween(kindsSrc, 'pub struct ' + structName, '\n}\n');
  const out = [];
  for (const m of seg.matchAll(/pub (\w+):/g)) out.push(m[1]);
  return out;
}
/** 一棵源码树里某词元出现几次（树＝{ 路径: 内容 }）。 */
export function countTree(tree, needle) {
  let n = 0;
  for (const src of Object.values(tree || {})) n += hits(src, needle);
  return n;
}

/** 集合比较（排序后逐字比 ⇒ ⇒ 顺序不算事）。 */
export function sameSet(a, b) {
  const x = [...new Set(a || [])].sort();
  const y = [...new Set(b || [])].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

function fmt(list) {
  return (list || []).length ? (list || []).join(', ') : '（空）';
}

/**
 * 纯函数：各源文件的内容 ⇒ ⇒ 结论。
 * ⚠️ **零 I/O** ⇒ ⇒ 自检喂合成夹具 ⇒ ⇒ 自检不会恒绿。
 */
export function evaluate(sources) {
  const findings = [];
  const add = (rule, file, detail) => findings.push({ rule, file, detail });

  const telKinds = sources.telKinds || '';
  const telKindsCode = stripComments(telKinds);
  const telRegistry = stripComments(sources.telRegistry || '');
  const telBuild = stripComments(sources.telBuild || '');
  const telError = stripComments(sources.telError || '');
  const telLlm = stripComments(sources.telLlm || '');
  const telTools = stripComments(sources.telTools || '');
  const telWeb = stripComments(sources.telWeb || '');
  const telState = stripComments(sources.telState || '');
  const telToolAdapter = stripComments(sources.telToolAdapter || '');
  const synNode = stripComments(sources.synNode || '');
  const desktopStudio = sources.desktopStudio || '';
  const telCatalog = stripComments(sources.telCatalog || '');
  const telAvailability = stripComments(sources.telAvailability || '');
  const desktopClient = sources.desktopClient || '';
  const telFlowApi = stripComments(sources.telFlowApi || '');
  const telEditor = stripComments(sources.telEditor || '');
  // ⚠️ **这两个是原样**（不剥注释）⇒ ⇒ 段切分的标记要落在**代码**上
  //   ⇒ ⇒ 用文档注释当结束标记 ⇒ ⇒ 剥掉之后就找不到了 ⇒ ⇒ 尺子会变钝。
  const telLobesRaw = sources.telLobes || '';
  const telLobesCode = stripComments(telLobesRaw);
  const telAgentLoopRaw = sources.telAgentLoop || '';
  const synA2aServer = stripComments(sources.synA2aServer || '');
  const synStatelessSkill = stripComments(sources.synStatelessSkill || '');
  const preA2aHandler = stripComments(sources.preA2aHandler || '');
  const preAgent = stripComments(sources.preAgent || '');
  const preLlm = stripComments(sources.preLlm || '');
  // ⚠️ **叶区三仓**（2026-11-27 第七刀）—— B13 的判据源。
  const temporalMain = stripComments(sources.temporalMain || '');
  const temporalDirectAudio = stripComments(sources.temporalDirectAudio || '');
  const temporalNeuronChat = stripComments(sources.temporalNeuronChat || '');
  const temporalTranslation = stripComments(sources.temporalTranslation || '');
  const parietalForecast = stripComments(sources.parietalForecast || '');
  const parietalLlm = stripComments(sources.parietalLlm || '');
  const occNeuron = stripComments(sources.occNeuron || '');
  const occMain = stripComments(sources.occMain || '');
  const temporalTree = sources.temporalTree || {};
  const parietalTree = sources.parietalTree || {};
  const occipitalTree = sources.occipitalTree || {};
  const adapters = {};
  for (const [k, v] of Object.entries(sources.telAdapters || {})) adapters[k] = stripComments(v);
  const synTree = sources.synTree || {};
  const telTree = sources.telTree || {};
  const telFlowTree = sources.telFlowTree || {};

  // ── B1：编译面必须是 ADK 2.0 引擎，不许退回旧 BSP 图引擎 ────────────
  {
    // ⚠️ **词元只钉到模块路径，不钉到具体那枚类型名**（2026-11-26 真跑自曝）：
    //   真源码写的是「use synapse::adk::workflow::engine::{Edge, IsolationMode, Workflow};」
    //   ⇒ ⇒ 钉「engine::Workflow」那个完整串 ⇒ ⇒ **尺子自己的毛病**（它量的是
    //   某一个 import 形状，不是「用没用 ADK 2.0 引擎」这件事）。
    if (hits(telBuild, 'adk::workflow::engine') === 0) {
      add('B1', 'encephalon/src/flow/runtime/build.rs',
        'flow 的编译面**没有**用 ADK 2.0 的引擎（adk::workflow::engine）⇒ ⇒ 这一刀钉的那条路断了');
    }
    if (hits(telBuild, 'compose::runnable') > 0 || hits(telBuild, 'compose::graph') > 0) {
      add('B1', 'encephalon/src/flow/runtime/build.rs',
        'flow 的编译面又出现旧 BSP 图引擎（compose::）⇒ ⇒ 两套引擎并存 ⇒ ⇒ 图行为会漂');
    }
  }

  // ── B2：引擎必须保留 ToolNode（ADK 2.0「工具即节点」的承载体）──────
  {
    if (hits(synNode, 'pub struct ToolNode') === 0) {
      add('B2', 'synapse/src/adk/workflow/node.rs',
        'ADK 2.0 引擎的 ToolNode 没了 ⇒ ⇒ 「工具即节点」那一族没有落点了');
    }
  }

  // ── B3：schema 必须保留 tool 节点种类（欠账不许从视野里消失）──────
  {
    if (hits(telKindsCode, 'Tool(ToolParams)') === 0) {
      add('B3', 'encephalon/src/flow/schema/kinds.rs',
        'schema 里的 tool 节点种类没了 ⇒ ⇒ 「工具是工作流的一部分」那一格从视野里消失了');
    }
  }

  // ── B4：工具注册表必须保留可枚举入口（工具清单的单一真相源）──────────
  {
    if (hits(telTools, 'pub async fn list_all') === 0) {
      add('B4', 'encephalon/src/tools/mod.rs',
        '工具注册表没有可枚举入口（list_all）⇒ ⇒ 没人说得清「到底有哪些工具」');
    }
  }

  // ── B5：tool 节点必须经端脑工具注册表派发（不许有旁门）──────────────
  //
  // ⚠️ **这一条是 2026-11-26 新加的**：老那条 MCP 适配器自称 kind=tool，
  //   却直接 HTTP 回端脑调 MCP 服务器 ⇒ ⇒ **绕开了注册表**
  //   ⇒ ⇒ 也**绕开了那道策略门**（user_only／destructive 两格）。
  //   现在 tool 节点走注册表 ⇒ ⇒ 那一族仍然可达，但**多了门**。
  const adapterKinds = parseAdapterKinds(adapters);
  {
    if (hits(telToolAdapter, 'dispatch_as') === 0) {
      add('B5', 'encephalon/src/flow/adapter/tool.rs',
        'tool 适配器**没有**经 ToolRegistry 派发（dispatch_as）⇒ ⇒ 又有一条绕开注册表的旁门');
    }
    if (hits(telToolAdapter, 'Surface::Flow') === 0) {
      add('B5', 'encephalon/src/flow/adapter/tool.rs',
        'tool 适配器派发时**没有**带 Surface::Flow ⇒ ⇒ 策略门认不出「这是工作流面」');
    }
    // ⚠️ **词元要精确到「方法签名」那一步**（2026-11-26 真跑自曝）：
    //   判「有没有 precheck」而只钉 'precheck' ⇒ ⇒ 一个叫
    //   「precheck_removed」的方法照样骗过它 ⇒ ⇒ 钉 'fn precheck(&self)'。
    if (hits(telToolAdapter, 'fn precheck(&self)') === 0 || hits(telToolAdapter, 'list_all') === 0) {
      add('B5', 'encephalon/src/flow/adapter/tool.rs',
        'tool 适配器**没有**编译期自查（precheck ＋ list_all）⇒ ⇒ 「引用了不存在的工具」要跑到那一格才失败');
    }
    const claimants = Object.entries(adapterKinds)
      .filter(([, k]) => k === 'tool')
      .map(([f]) => f);
    if (claimants.length > 1) {
      add('B5', 'encephalon/src/flow/adapter/',
        '有 ' + claimants.length + ' 个适配器自称 kind=tool（' + fmt(claimants) + '）⇒ ⇒ 有一条旁门');
    }
  }

  // ── B6：配置不许住在 payload 里 ────────────────────────────────
  //
  // ⚠️ **为什么单列一条**：带配置的那几种节点，配置住在**节点自己的
  //   type 那一格** ⇒ ⇒ 适配器只许从 params.<字段> 读
  //   ⇒ ⇒ 若还从「上一格递下来的那个 JSON」里按名字抠
  //   ⇒ ⇒ 「图上写的」与「跑出来的」可以是两个东西 ⇒ ⇒ 失败长得像成功。
  //
  // ⚠️ **subflow 不在这一族**：它把上一格的值**透传**给子流程
  //   ⇒ ⇒ 那不是「抠配置」⇒ ⇒ 豁免（但它的映射仍由 F8 量）。
  {
    const payloadReaders = [
      ['http.rs', 'http_request'],
      ['knowledge.rs', 'knowledge'],
      ['llm.rs', 'llm'],
      ['lobe.rs', 'lobe'],
      ['skill.rs', 'skill'],
    ];
    const tokens = ['input.get(', 'input['];
    for (const [file, kind] of payloadReaders) {
      const src = adapters[file] || '';
      const offenders = tokens.filter((tok) => hits(src, tok) > 0);
      if (offenders.length > 0) {
        add('B6', 'encephalon/src/flow/adapter/' + file,
          kind + ' 节点**从 payload 里抠配置**（' + offenders.join('、')
            + '）⇒ ⇒ 配置必须住在节点自己的 type 那一格 ⇒ ⇒ 否则图上写的与跑出来的可以是两个东西');
      }
    }
  }
  // ── B7：canonical 住在**服务端**（2026-11-27 第三刀新加）────────────
  //
  // ⚠️ **为什么单列一条**：「服务端能编出来」与「客户端能画出来」是两格
  //   ⇒ ⇒ 上一刀把服务端那一格做实了（15 种能编）
  //   ⇒ ⇒ 这一格是**作者那一格**：客户端画的那张图，服务端得**认**
  //   ⇒ ⇒ 真相源只有一处 ⇒ ⇒ 目录住在服务端、客户端只读。
  {
    // ⚠️ **词元钉到签名那一步**（2026-11-27 真跑自曝）：只钉 'pub fn schema_catalog'
    //   ⇒ ⇒ 一个叫 schema_catalog_removed 的函数照样骗过它 ⇒ ⇒ 钉带括号的。
    if (hits(telCatalog, 'pub fn schema_catalog()') === 0) {
      add('B7', 'encephalon/src/flow/schema/catalog.rs',
        '端脑**没有**导出节点目录（schema_catalog）⇒ ⇒ 客户端只能自己抄 ⇒ ⇒ 真相源裂成两半');
    }
    if (hits(telFlowApi, '/api/flows/schema') === 0) {
      add('B7', 'encephalon/src/flow/api/mod.rs',
        '端脑**没有**那条目录路由（GET /api/flows/schema）⇒ ⇒ 客户端取不到权威清单');
    }
    // ⚠️ **目录是手写的**（Rust 没有反射）⇒ ⇒ 它的防漂判据不许被删
    if (hits(telCatalog, 'every_kind_matches_the_real_serde_shape') === 0
      || hits(telCatalog, 'the_catalog_lists_exactly_the_kinds_the_schema_declares') === 0) {
      add('B7', 'encephalon/src/flow/schema/catalog.rs',
        '目录的**防漂判据**没了（字段集／必填性／类型 那两条）⇒ ⇒ 目录可以悄悄与 kinds.rs 脱节');
    }
  }

  // ── B8：kind 名只有**一套口径**（线上 tag == as_str）────────────────
  //
  // ⚠️ **这一刀撞出来的**：serde 的 rename_all = "snake_case" 会把变体名
  //   SubFlow 写成 **sub_flow**，而 as_str() 说的是 **subflow**
  //   ⇒ ⇒ 客户端按哪套发？⇒ ⇒ 对齐成一套（旧名仍收 ⇒ ⇒ 不砸已存的图）。
  {
    for (const pair of parseDeclaredKinds(telKinds)) {
      const tag = serdeTagOf(telKinds, pair[0]);
      if (tag && tag !== pair[1]) {
        add('B8', 'encephalon/src/flow/schema/kinds.rs',
          'kind 名的两套口径：' + pair[0] + ' 的线上 tag 是 ' + tag + '，as_str 说的是 ' + pair[1]
          + ' ⇒ ⇒ 客户端按哪套发？⇒ ⇒ 对齐成一套');
      }
    }
  }

  // ── F1：节点装配矩阵（四格：声明／单例装配／工厂装配／装不上）────────
  //
  // ⚠️ **为什么并成一条判据**：「装配」与「装不上」是**同一份事实的两面**
  //   —— 装一个适配器 ⇒ ⇒ 两格同时变 ⇒ ⇒ 拆成两条 ⇒ ⇒ 一处改动撞两条
  //   ⇒ ⇒ 自检的「恰好一条红」不成立 ⇒ ⇒ 尺子在教人同时改两处。
  const declaredPairs = parseDeclaredKinds(telKindsCode);
  const variantToKind = Object.fromEntries(declaredPairs);
  const registered = parseRegisteredKinds(telRegistry, adapterKinds);
  const factoryKinds = parseFactoryKinds(telState);
  const special = parseSpecialKinds(telBuild, variantToKind);
  const compilable = [...new Set([...registered, ...factoryKinds, ...special])];
  const declared = declaredPairs.map((p) => p[1]).sort();
  const missing = declared.filter((k) => !compilable.includes(k) && k !== 'start').sort();
  {
    const moved = [];
    if (!sameSet(declared, BASELINE.declared)) moved.push('声明＝' + fmt(declared));
    if (!sameSet(registered, BASELINE.registered)) moved.push('单例装配＝' + fmt(registered));
    if (!sameSet(factoryKinds, BASELINE.factoryKinds)) moved.push('工厂装配＝' + fmt(factoryKinds));
    if (!sameSet(missing, BASELINE.missing)) moved.push('装不上＝' + fmt(missing));
    if (moved.length > 0) {
      add('F1', 'encephalon/src/flow/',
        '节点装配矩阵变了 ⇒ ⇒ ' + moved.join('／')
        + ' ⇒ ⇒ 人工核：销债（改基线）还是新欠？');
    }
    // ⚠️ 生产装配点必须真的是这一份（不许偷偷换成别的注册表）。
    if (hits(telState, 'NodeAdapterRegistry::with_default_adapters()') === 0) {
      add('F1', 'encephalon/src/state.rs',
        '生产装配点**不是** NodeAdapterRegistry::with_default_adapters() ⇒ ⇒ F1 那份基线量错了对象');
    }
  }

  // ── B9：目录不许承诺它做不到的事（2026-11-27 第四刀新加）────────────
  //
  // ⚠️ **为什么单列一条**：第三刀让客户端**照着目录画** ⇒ ⇒ 目录里那一种
  //   画出来必定跑不了（plugin：端脑没有插件面 ⇒ ⇒ 整个生态查无承载体）
  //   ⇒ ⇒ 「照着画」＝「照着画一个跑不了的东西」。
  //   ⇒ ⇒ 「在册」（wire schema 收）与「可达」（真能跑）必须分成**两格**。
  //
  // ⚠️ **这一条借 F1 算出来的那几格**（声明／装得上的／装不上的）
  //   ⇒ ⇒ 同一份事实不许算两遍（算两遍 ⇒ ⇒ 迟早漂）。
  {
    const retired = parseRetiredKinds(telAvailability);
    // ❶ **生产装不上的必须明说退役**（不许沉默）—— 本条的主句。
    const promised = declared.filter((k) => !retired.includes(k));
    const unbacked = promised.filter((k) => !compilable.includes(k) && k !== 'start');
    if (unbacked.length > 0) {
      add('B9', 'encephalon/src/flow/schema/catalog.rs',
        '目录承诺「可达」的那几种里有生产装不上的（' + fmt(unbacked)
        + '）⇒ ⇒ 目录许诺了它做不到的事 ⇒ ⇒ 客户端照着画 ⇒ ⇒ 画出来必定编不出来'
        + ' ⇒ ⇒ 修法：要么装上（生产装配），要么明说退役（availability.rs 的退役名单）');
    }
    // ❷ 退役名单不许有**目录外**的条目（陈旧条目 ⇒ ⇒ 「可达」那一格会算错）。
    const stale = retired.filter((k) => !declared.includes(k));
    if (stale.length > 0) {
      add('B9', 'encephalon/src/flow/schema/availability.rs',
        '退役名单里有目录不存在的 kind（' + fmt(stale) + '）⇒ ⇒ 名单自己漂了 ⇒ ⇒ 「可达」那一格会算错');
    }
    // ❸ **目录那一格必须真的存在**（wire 上要看得见「可达」）。
    if (hits(telCatalog, 'available: bool') === 0) {
      add('B9', 'encephalon/src/flow/schema/catalog.rs',
        '目录的 KindSpec **没有**「可达」那一格（available）⇒ ⇒ 客户端分不出「在册」与「可达」');
    }
    // ⚠️ **退役名单必须真的被目录用**（不许目录里另写一份清单 ⇒ ⇒ 迟早漂）。
    //   ⚠️ **词元要钉到「生产段」那一步**（2026-11-27 真跑自曝）：整份文件里
    //   搜 'availability::is_retired' ⇒ ⇒ **测试段里也写着同一个词元**
    //   ⇒ ⇒ 把生产那处删了照样绿 ⇒ ⇒ 尺子量错了层
    //   ⇒ ⇒ 只看 #[cfg(test)] **之前**的那一段。
    const catalogProd = telCatalog.split('#[cfg(test)]')[0];
    if (hits(catalogProd, 'availability::is_retired') === 0) {
      add('B9', 'encephalon/src/flow/schema/catalog.rs',
        '目录的**生产段**没有用退役名单推「可达」那一格（availability::is_retired）⇒ ⇒ 另有一份清单 ⇒ ⇒ 迟早漂');
    }
  }

  // ── B10：上限那一格必须**真进推理请求体**（2026-11-27 第五刀新加）────
  //
  // ⚠️ **为什么单列一条**：F8 量的是「参数声明了但适配器没读」
  //   ⇒ ⇒ 那一格**读到**就算过 ⇒ ⇒ 而「读到了却没进请求体」**没人量**
  //   ⇒ ⇒ 「送到」与「生效」被混成一句 ⇒ ⇒ 正是这一刀要分开的那两格。
  //
  // ⚠️ **词元要钉到「请求体那一格」那一步**（与第四刀同一族的教训）：
  //   整份文件裸搜 'max_tokens' ⇒ ⇒ **测试段**里也写着它
  //   ⇒ ⇒ 把请求体那一处删了照样绿 ⇒ ⇒ 尺子量错了层
  //   ⇒ ⇒ 只看「组装请求体」到「把它发出去」这一段。
  {
    // ❶ 纯聊天那条路的请求体（**钉到那一段**）。
    const llmFn = segmentBetween(
      telLobesRaw,
      'pub(crate) async fn call_llm_with_token(',
      'pub(crate) async fn resolve_model(',
    );
    const llmBody = segmentBetween(llmFn, 'serde_json::json!({', 'send_chat_completion(body,');
    if (hits(stripComments(llmBody), 'max_tokens') === 0) {
      add('B10', 'encephalon/src/lobes/mod.rs',
        '上限那一格**没有**进推理请求体（call_llm_with_token 的请求体里没有 max_tokens）'
          + '⇒ ⇒ 「声明了、也读到了」但上限不生效 ⇒ ⇒ 「送到」被报成了「生效」');
    }
    // ❷ 那一格必须**真被读**，而且读的是**唯一读法**（钉到调用点，不是定义）。
    //
    // ⚠️ **词元收紧到「对面那一份」的完全限定路径**（2026-12-03 第十一刀）：
    //   原来只钉 `extract_max_tokens(&message)` ⇒ ⇒ 端脑**自抄**一份同名
    //   函数照样命中 ⇒ ⇒ 这道闸反过来**钉死了那份复制**
    //   ⇒ ⇒ 现在钉的是「用的是唯一读法」那一步。
    if (hits(telLobesCode, 'synapse::a2a::protocol::extract_max_tokens(&message)') === 0) {
      add('B10', 'encephalon/src/lobes/mod.rs',
        '上限那一格**没人读**，或读的不是**唯一读法**'
          + '（端脑必须调 synapse::a2a::protocol::extract_max_tokens）'
          + '⇒ ⇒ 自抄一份 ⇒ ⇒ 两份口径迟早漂 ⇒ ⇒ 那一格停在「声明」');
    }
    // ❸ 工具链那条路**同口径**（否则「带不带工具」决定上限生不生效）。
    const toolBody = segmentBetween(
      telAgentLoopRaw,
      'let mut body = json!({',
      'send_chat_completion(body,',
    );
    if (hits(stripComments(toolBody), 'max_tokens') === 0) {
      add('B10', 'encephalon/src/tools/agent_loop.rs',
        '工具链那条路的请求体**没有**上限那一格 ⇒ ⇒ 「带不带工具」会决定上限生不生效');
    }
  }

  // ── B11：对面那一格不许停在「送到」（2026-11-27 第五刀新加）─────────
  //
  // ⚠️ **这一条量的是「对面读得到」，**不是**「对面生效」**
  //   ⇒ ⇒ 对面用不用是**对面部署**的事（承载体在部署仓，不在端脑这一刀）
  //   ⇒ ⇒ 不许把这一条说成「远端形态已生效」。
  {
    if (hits(synA2aServer, 'pub fn extract_max_tokens(body: &Value)') === 0) {
      add('B11', 'synapse/src/lobe/a2a_server.rs',
        '对面**没有**读这一格的办法（extract_max_tokens）⇒ ⇒ 端脑送过去了、对面读不到'
          + ' ⇒ ⇒ 那一格停在「送到」');
    }
    if (hits(synStatelessSkill, 'fn max_tokens(&self) -> Option<u32>') === 0) {
      add('B11', 'synapse/src/lobe/stateless_skill.rs',
        '技能那一层**没有**这一格（SkillContext::max_tokens）⇒ ⇒ 每个技能都得自己挖 metadata'
          + ' ⇒ ⇒ 挖法会各说各话');
    }
  }
  // ── B12：对面那一格必须真进对面的 LLM 请求体（2026-11-27 第六刀新加）────
  //
  // ⚠️ **B11 量的是「对面读得到」，本条量「对面真消费」** —— 读得到 ≠ 用得上
  //   ⇒ ⇒ A2A 入口必须用唯一读法（synapse::a2a::protocol）把上限取出来
  //   ⇒ ⇒ 真进对面叶区承载体（prefrontal）的 LlmRequest（每请求覆盖配置档；
  //       没带 ⇒ 仍是配置档 ⇒ 行为逐字不变）
  //   ⇒ ⇒ provider 组请求体那一格真的写它。
  //   ⚠️ 叶区那一族（temporal／parietal／occipital 技能）的消费点 —— **第七刀已销账（B13）**。
  {
    // ❶ A2A 入口用唯一读法接这一格（钉调用点，不许对面自抄一份）。
    if (hits(preA2aHandler, 'crate::a2a::protocol::extract_max_tokens(&message)') === 0) {
      add('B12', 'prefrontal/src/server/a2a_handler.rs',
        'A2A 入口**没有**用唯一读法接上限那一格（crate::a2a::protocol::extract_max_tokens）'
          + '⇒ ⇒ 对面自抄读法 ⇒ ⇒ 两份口径迟早漂');
    }
    // ❷ 那一格真进 LlmRequest（每请求覆盖配置档 —— 钉那一段）。
    const cappedSeg = segmentBetween(
      preAgent,
      'pub async fn process_with_tools_capped(',
      'let response = self.runtime.llm().chat(request)',
    );
    if (hits(cappedSeg, 'max_tokens.or(self.llm_config.max_tokens)') === 0) {
      add('B12', 'prefrontal/src/agent.rs',
        '带过来的上限**没有**进 LlmRequest（每请求覆盖配置档那一条没了）'
          + '⇒ ⇒ 图上写的上限在对面不生效');
    }
    // ❸ provider 组请求体那一格真的写它（钉 OpenAiCompatibleProvider 的请求体）。
    const compatSeg = segmentBetween(
      preLlm,
      'pub struct OpenAiCompatibleProvider {',
      'pub struct OllamaProvider {',
    );
    if (hits(compatSeg, 'max_tokens: request.max_tokens') === 0) {
      add('B12', 'prefrontal/src/llm.rs',
        'provider 的请求体**没有**写上限那一格 ⇒ ⇒ 送到 LlmRequest 也白送');
    }
  }
  // ── B13：叶区那一族把上限真消费进各自那次 LLM 调用（2026-11-27 第七刀新加）──
  //
  // ⚠️ **B12 销的是 prefrontal 的账；叶区三仓的技能各自调 LLM ⇒ ⇒ 每一处都要真消费**
  //   「对面读得到」（B11）与「对面真消费」按**承载体**分开数：
  //   prefrontal 是 B12 的承载体；temporal／parietal／occipital 的技能是 B13 的。
  //   ⚠️ **读法只用技能层那一格**（ctx.max_tokens()）——不许自抄 synapse 的 protocol 读法
  //     ⇒ ⇒ 两份口径迟早漂（B12❶ 同一族教训）。
  {
    // ❶ temporal 直送：请求体那一格真的写（条件写入，没带 ⇒ 不写 ⇒ 逐字一致）。
    //   ⚠️ **承载体可能搬家**（2026-12-10）—— `8bb1f2a` 把直送改成转发到
    //   `neuron_chat.rs` ⇒ ⇒ 条件写入那一格**不在 `direct_audio.rs` 了** ⇒ ⇒ ⇒
    //   判据承重两件事：① **承载体**（谁真的写请求体）② **转发那一格**
    //   （`direct_audio.rs` 真把上限传下去）⇒ ⇒ 两件都承重 ⇒ ⇒ ⇒
    //   **承重的是行为，不是文件名**（文件名随重构搬家；行为不会）。
    if (hits(temporalNeuronChat, 'if let Some(cap) = max_tokens {') === 0
      || hits(temporalNeuronChat, 'body["max_tokens"] = json!(cap);') === 0) {
      add('B13', 'temporal/src/neuron_chat.rs',
        '直送的**承载体**没有上限那一格（条件写入没了）⇒ ⇒ 图上写的上限在直送路不生效');
    }
    if (hits(temporalDirectAudio, 'chat_with_audio(model, text, payload, max_tokens)') === 0) {
      add('B13', 'temporal/src/direct_audio.rs',
        '直送那一格**没有把上限转发下去** ⇒ ⇒ 上限停在「读到」没进请求体');
    }
    // ❷ 直送的调用点：上限真的被传（钉调用点，不是定义）。
    if (hits(temporalMain, 'direct.send(&model, text, &payload, max_tokens)') === 0) {
      add('B13', 'temporal/src/main.rs',
        '直送的调用点**没有**带上限 ⇒ ⇒ 那一格停在「读到」');
    }
    // ❸ 读法：两个 handle（直送＋对话）都要用技能层那一格。
    if (hits(temporalMain, 'let max_tokens = ctx.max_tokens();') < 2) {
      add('B13', 'temporal/src/main.rs',
        '技能层读法少了（两个 handle 都要 ctx.max_tokens()）⇒ ⇒ 有的路径生效、有的不生效');
    }
    // ❹ temporal 翻译：请求体那一格（活链——resolve_translation 生产调用它）。
    if (hits(temporalTranslation, 'if let Some(cap) = max_tokens {') === 0
      || hits(temporalTranslation, 'body["max_tokens"] = json!(cap);') === 0) {
      add('B13', 'temporal/src/translation.rs',
        '翻译的请求体**没有**上限那一格 ⇒ ⇒ 翻译那条路不生效');
    }
    // ❺ 翻译的调用点：两个 handle 都要带。
    if (hits(temporalMain, '&mm.asr_text, max_tokens)') === 0
      || hits(temporalMain, '&text, max_tokens)') === 0) {
      add('B13', 'temporal/src/main.rs',
        '翻译的调用点**没有**带上限（两个 handle 都要带）⇒ ⇒ 翻译那条路停在「读到」');
    }
    // ❻ 翻译内部：resolve_translation ⇒ translate_with 真透传。
    if (hits(temporalTranslation, 'client.translate_with(text, &model, max_tokens)') === 0) {
      add('B13', 'temporal/src/translation.rs',
        'translate_with 的调用点**没有**透传上限 ⇒ ⇒ 那一格断在中间');
    }
    // ❼ parietal：对话模型顶上那条路的请求体（时序模型 /v1/forecast 无此格）。
    if (hits(parietalLlm, 'if let Some(cap) = max_tokens {') === 0
      || hits(parietalLlm, 'body["max_tokens"] = json!(cap);') === 0) {
      add('B13', 'parietal/src/llm_client.rs',
        '对话模型那条路的请求体**没有**上限那一格 ⇒ ⇒ 图上写的上限在 parietal 不生效');
    }
    // ❽ parietal 透传链：handle 读法 ⇒ forecast_with_llm（钉两处，缺一即断）。
    if (hits(parietalForecast, 'let max_tokens = ctx.max_tokens();') === 0
      || hits(parietalForecast, 'self.forecast_with_llm(&series, req.horizon, &mut warnings, &slot, max_tokens)') === 0) {
      add('B13', 'parietal/src/forecast.rs',
        'handle 的读法或透传断了 ⇒ ⇒ 那一格停在「技能层」进不了 LLM 请求');
    }
    // ❾ occipital 存量默认两格：没带 ⇒ unwrap_or(512)／(1024)（不许悄悄删默认）。
    if (hits(occNeuron, '"max_tokens": max_tokens.unwrap_or(512),') === 0) {
      add('B13', 'occipital/src/neuron_client.rs',
        'understand_image 的存量默认那一格没了（unwrap_or(512)）⇒ ⇒ 没带上限的旧行为变了');
    }
    if (hits(occNeuron, '"max_tokens": max_tokens.unwrap_or(1024),') === 0) {
      add('B13', 'occipital/src/neuron_client.rs',
        'stream_video 的存量默认那一格没了（unwrap_or(1024)）⇒ ⇒ 没带上限的旧行为变了');
    }
    // ❿ occipital 接线：detect 带参 ⇒ process 透传 ⇒ handle 读法 ⇒ 调用点。
    if (hits(occMain, 'let mut result = self.pipeline.process(frame, max_tokens).await?;') === 0
      || hits(occMain, 'let max_tokens = ctx.max_tokens();') === 0
      || hits(occMain, '.detect(&frame, max_tokens)') === 0) {
      add('B13', 'occipital/src/main.rs',
        'FaceDetector 的接线断了（process 透传／handle 读法／调用点）⇒ ⇒ 那一格进不了 VLM 请求');
    }
    // ⓫ **不许自抄读法**：四仓整棵 src 树里不许出现 protocol 那一份（唯一读法在 synapse）。
    //
    // ⚠️ **端脑那棵树原来漏了**（2026-12-03 第十一刀）：扫面只有
    //   temporal／parietal／occipital ⇒ ⇒ 端脑**自抄**一份上限读法
    //   **没人量** ⇒ ⇒ 盲区（而端脑恰恰就是自抄过的那一棵）。
    //
    // ⚠️ **词元钉到「定义那一步」**（不是调用点）⇒ ⇒ 限定路径的调用
    //   （`synapse::a2a::protocol::extract_max_tokens(&message)`）
    //   **不该**被当成自抄 ⇒ ⇒ 判据要挑「替换后不再命中」的那个。
    //
    // ⚠️ **剥注释**再扫 ⇒ ⇒ 墓碑里写着「唯一读法在对面」那句话**不算**自抄。
    const copyTokens = ['max_tokens_from_metadata', 'fn extract_max_tokens('];
    const copiedRead = [temporalTree, parietalTree, occipitalTree, telTree]
      .some((tree) => Object.values(tree).some((src) => copyTokens
        .some((token) => hits(stripComments(src), token) > 0)));
    if (copiedRead) {
      add('B13', 'temporal|parietal|occipital|encephalon（整棵 src 树）',
        '自抄了 protocol 的读法（max_tokens_from_metadata／fn extract_max_tokens()）'
          + '⇒ ⇒ 两份口径迟早漂 ⇒ ⇒ 读法只有那一份（在 synapse）');
    }
  }
  // ── F2：llm 节点被丢弃的参数集合 ────────────────────────────────
  const llmFields = parseLlmParamFields(telKindsCode);
  // ⚠️ **词元钉到 params.<字段>**（2026-11-26 第二刀）：只钉字段名 ⇒ ⇒
  //   一个叫 params.model_count 的字段能把 model 骗过去
  //   ⇒ ⇒ 「有没有读」要钉到「从节点参数读到了」那一步。
  const llmDropped = llmFields.filter((f) => hits(telLlm, 'params.' + f) === 0).sort();
  {
    if (!sameSet(llmDropped, BASELINE.llmDropped)) {
      add('F2', 'encephalon/src/flow/adapter/llm.rs',
        'llm 节点被丢弃的参数集合变了：现在 ' + fmt(llmDropped)
        + '（基线 ' + fmt(BASELINE.llmDropped) + '）⇒ ⇒ 人工核：接上一个（销债）还是新丢一个');
    }
  }

  // ── F3：内置工具面的四个名字 ─────────────────────────────────────
  {
    const all = telTools + telWeb;
    const gone = BASELINE.toolFaces.filter((f) => hits(all, f) === 0);
    if (gone.length > 0) {
      add('F3', 'encephalon/src/tools/mod.rs',
        '内置工具面**少了** ' + fmt(gone) + ' ⇒ ⇒ 工具清单缩水了（不许悄悄少一个）');
    }
  }

  // ── F4：作者面与端脑**同源**（2026-11-27 第三刀改写）────────────────
  //
  // ⚠️ **这一条原来是「快照」**：Studio 的 kind 集合 == 5 种 parietal
  //   ⇒ ⇒ 那一格钉的是「桌面端抄了一份错的清单」这个**缺陷**
  //   ⇒ ⇒ 第三刀把 canonical 端脑 ⇒ ⇒ 客户端**不再有清单**
  //   ⇒ ⇒ 快照位删掉 ⇒ ⇒ 改成三条**正控** ＋ 一条**负控**。
  {
    const studioCode = stripComments(desktopStudio);
    // ⚠️ **词元钉到调用点那一步**（2026-11-27 真跑自曝）：只钉 'getFlowSchema'
    //   ⇒ ⇒ 一个叫 getFlowSchemaX 的方法照样骗过它 ⇒ ⇒ 钉「对象.方法(」这一段。
    if (hits(studioCode, 'encephalonClient.getFlowSchema(') === 0) {
      add('F4', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio **没有**从端脑取节点目录（encephalonClient.getFlowSchema）⇒ ⇒ 客户端又自己抄了一份 ⇒ ⇒ 真相源裂成两半');
    }
    if (hits(studioCode, 'encephalonClient.createFlow(') === 0) {
      add('F4', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio **没有**把图存到端脑（encephalonClient.createFlow ⇒ POST /api/flows）⇒ ⇒ 作者面只落 localStorage ⇒ ⇒ 真图从来没进过端脑');
    }
    if (hits(studioCode, 'encephalonClient.runFlow(') === 0) {
      add('F4', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio **不能**跑图（encephalonClient.runFlow ⇒ POST /api/flows/{id}/run）⇒ ⇒ 作者面与运行面没合上');
    }
    // ⚠️ **负控**：parietal 那一族与服务端**零重叠** ⇒ ⇒ 任何编辑器都不许再产它们。
    for (const pair of [
      ['shadow-desktop/src/pages/WorkflowStudioPage.tsx', desktopStudio],
      ['encephalon/apps/editor/src/App.tsx', telEditor],
    ]) {
      const found = parseHardcodedKinds(pair[1]);
      if (found.length >= 2) {
        add('F4', pair[0],
          '编辑器里又出现了 parietal 那一族（' + fmt(found) + '）⇒ ⇒ 那些 kind 与服务端零重叠 ⇒ ⇒ 画了也跑不了');
      }
    }
  }

  // ── F5：ADK 2.0 ToolNode 的构造点（今天 0）──────────────────────
  {
    // ⚠️ 只认**从 adk::workflow::node 导入**的那一族
    //   （同名另一族 thought::types::ToolNode 不算 —— 那是思维图那一族）。
    let ctor = 0;
    for (const src of Object.values(synTree)) {
      if (hits(src, 'ToolNode::new') === 0) continue;
      if (hits(src, 'workflow::node::ToolNode') > 0) ctor++;
    }
    for (const src of Object.values(telTree)) {
      if (hits(src, 'ToolNode::new') === 0) continue;
      if (hits(src, 'workflow::node::ToolNode') > 0) ctor++;
    }
    if (ctor !== 0) {
      add('F5', 'synapse/src/adk/workflow/node.rs',
        'ADK 2.0 的 ToolNode 有 ' + ctor + ' 处构造点（基线 0）⇒ ⇒ 人工核：谁开始造它了？');
    }
  }

  // ── F6：UnknownTool 的构造点（**下限 1**）────────────────────────
  //
  // ⚠️ **量的是真变体**（2026-11-26 订正）：旧版量的是「FlowError::UnknownTool」
  //   —— 那个字面**根本不存在**（真变体是 FlowValidationError::UnknownTool）
  //   ⇒ ⇒ 「零构造点」这件事从来没被量到过 ⇒ ⇒ **假零**。
  //   债销了（tool 适配器在编译期用它）⇒ ⇒ 从「快照 0」翻成「**下限 1**」：
  //   回到 0 ⇒ ⇒ 「引用了不存在的工具」又没地方拒绝了 ⇒ ⇒ 红。
  {
    const ctor = countTree(telTree, 'FlowValidationError::UnknownTool');
    if (ctor < 1) {
      add('F6', 'encephalon/src/flow/error.rs',
        'FlowValidationError::UnknownTool 的构造点回到 ' + ctor + ' 处（下限 1）'
        + '⇒ ⇒ 「引用了一个不存在的工具」又没地方在编译期拒绝 ⇒ ⇒ 失败长得像成功');
    }
  }

  // ── F7：flow 面对端脑工具注册表的引用（**下限 1**）────────────────
  //
  // ⚠️ 同上：债销了（tool 节点走注册表）⇒ ⇒ 从「快照 0」翻成「下限 1」。
  {
    const refs = countTree(telFlowTree, 'ToolRegistry') + countTree(telFlowTree, 'tool_registry');
    if (refs < 1) {
      add('F7', 'encephalon/src/flow/',
        'flow 面**不再**引用端脑工具注册表（refs=' + refs + '，下限 1）'
        + '⇒ ⇒ 工具面又跟工作流面分家了（两个世界）');
    }
  }

  // ── F8：带配置节点的参数逐格生效 ────────────────────────────────
  //
  // ⚠️ **为什么单列一条**：F2 只量 llm 那一族 ⇒ ⇒ 别的带配置的节点
  //   （模型名／URL／叶区 id／映射…）**没有尺子**
  //   ⇒ ⇒ 「声明了但没人读」在那一族里没人量 ⇒ ⇒ 永远绿。
  {
    const kindToVariant = {};
    for (const [variant, kind] of declaredPairs) kindToVariant[kind] = variant;
    const fileFor = (file) => (file === 'build.rs' ? telBuild : (adapters[file] || ''));
    const unread = [];
    for (const [kind, files] of Object.entries(CONFIGURED_KINDS)) {
      const variant = kindToVariant[kind];
      if (!variant) continue;
      const fields = parseParamFields(telKindsCode, variant + 'Params');
      for (const f of fields) {
        const token = 'params.' + f;
        if (!files.some((file) => hits(fileFor(file), token) > 0)) {
          unread.push(kind + '.' + f);
        }
      }
    }
    if (unread.length > 0) {
      add('F8', 'encephalon/src/flow/adapter/',
        '这些参数**声明了但没人读**：' + fmt(unread)
          + ' ⇒ ⇒ 「图上写的」与「跑出来的」对不上 ⇒ ⇒ 失败长得像成功');
    }
  }

  // ── F9：客户端**只画可达的**那一族（2026-11-27 第四刀新加）──────────
  //
  // ⚠️ **为什么单列一条**：目录说了「可达」⇒ ⇒ 客户端得**照着画**
  //   ⇒ ⇒ 不画可达的 ＝ 用户画不出端脑支持的那种；
  //   ⇒ ⇒ 画了不可达的 ＝ 用户画出一个**必定编不出来**的东西。
  {
    const studioCode = stripComments(desktopStudio);
    // ⚠️ **词元钉到「那一格真的被读了」那一步**：钉 'available' 会骗过
    //   （类型声明里也有这个词）⇒ ⇒ 钉**比较表达式**本身。
    if (hits(studioCode, 'available !== false') === 0) {
      add('F9', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio **没有**按「可达」过滤节点种类 ⇒ ⇒ 要么画不出端脑支持的那种，要么画出端脑已经退役的那种');
    }
    // ⚠️ **词元要钉到「那个接口」那一步**（2026-11-27 真跑自曝）：整份文件里
    //   搜 'available: boolean' ⇒ ⇒ **另一个接口**（模型目录）也有同名字段
    //   ⇒ ⇒ 把 FlowKindSpec 那一格删了照样绿 ⇒ ⇒ 尺子量错了层
    //   ⇒ ⇒ 只看 FlowKindSpec 那个接口段。
    const kindSpec = segmentBetween(desktopClient, 'export interface FlowKindSpec', '\n}');
    if (hits(kindSpec, 'available: boolean') === 0) {
      add('F9', 'shadow-desktop/src/lib/encephalonClient.ts',
        '客户端的 FlowKindSpec **没有**「可达」那一格 ⇒ ⇒ 客户端看不见端脑的判断');
    }
  }

  // ── F10：数字链「没填」≠「填 0」（2026-11-29 㤢⑲ 新加）──────────────
  //
  // ⚠️ **为什么单列一条**：端脑那侧 ⟪timeout_ms: Option<u64>⟫ 是**三值**
  //   （缺席/0/其它）⇒ ⇒ 0 是**合法值**不是哨兵
  //   （⟪build.rs⟫ 的 ⟪.and_then(|v| v.as_u64())⟫ 把 JSON 里的 0 读成 Some(0)
  //   ⇒ ⇒ 每次派发**立即超时**，而图上「存成功了」——失败长得像成功）。
  //   客户端预填 0 或「写 undefined 保键」都把三值压成两值。
  // ⚠️ **词元钉到代码那一步，不钉注释**（stripComments 先剥注释）。
  {
    const studioCode = stripComments(desktopStudio);
    // ❶ 可选数字**不预填** —— 只有必填才填 0 让键存在。
    if (hits(studioCode, 'if (p.required) out[p.name] = 0') === 0) {
      add('F10', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio **把可选数字预填成 0** ⇒ ⇒ 「没填」被说成「填了 0」 ⇒ ⇒ 端脑读 Some(0) ⇒ ⇒ 立即超时');
    }
    // ❷ 空串 ⇒ 「没填」那一格（undefined），不是 0。
    if (hits(studioCode, "if (text.trim() === '') return undefined") === 0) {
      add('F10', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio 数字空串**又被静默转成 0** ⇒ ⇒ 「空」与「没填」两格塌成一格');
    }
    // ❸ 清空 ⇒ **删键** —— ⟪out[name]=undefined⟫ 键仍存在（'x' in obj 为真）。
    if (hits(studioCode, 'delete out[name]') === 0) {
      add('F10', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio 清空参数**写 undefined 而不是删键** ⇒ ⇒ 键仍存在 ⇒ ⇒ 服务端仍读到「那一格存在」');
    }
    // ❹ 「必填而没填」也是一格形状 —— 守卫与 inline 提示**同一句话**。
    if (hits(studioCode, "p.required ? '必填，不能留空'") === 0) {
      add('F10', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio 存之前不判「必填而留空」 ⇒ ⇒ 字段显示 `*` 却只有服务端 422 说真话');
    }
    // ❺ 「留空」就是「没填」**对每一类型成立** —— 守卫的「没填」必须也判空串
    //   （只认 ⟪undefined⟫ ⇒ ⇒ 必填字符串留空一路放行 ⇒ ⇒ 存一份空模板 —— 㤢㑉 补十七）。
    if (hits(studioCode, "typeof value === 'string' && value.trim() === ''") === 0) {
      add('F10', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio 守卫只认 ⟪undefined⟫ 为「没填」 ⇒ ⇒ 字符串留空被存成「填了空」');
    }
    // ❻ 可选的空串在 wire 上**换成缺席** —— 三值语义到字符串那一格。
    if (hits(studioCode, "if (typeof v === 'string' && v.trim() === '') continue") === 0) {
      add('F10', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio 把可选的空串照原样发上去 ⇒ ⇒ 「没填」被存成「填了空」⇒ ⇒ 服务端读到那一格存在');
    }
  }
  // ⚠️ **F11 「condition 的分支绑定：能画 ＋ 判住 ＋ 真进 wire」**（㤢⑶ 新加）
  //   服务端 ⟪validate.rs⟫ 判「每一个声明的分支标签必须有一条出边绑定」
  //   （⟪UnboundBranchLabel⟫）⇒ ⇒ 画布那一格以前写死 null ⇒ ⇒ 用户**结构性地
  //   画不出合法图**：「画得出来」与「存得进去」两格各说各话（承「在册/可达」）。
  //   ⚠️ 词元钉法：❶ 钉到 **build 的段**（整份裸搜会被 parse 那处喂饱 —— 同一课
  //   第四刀已经踩过）；❷ 钉到 onChange 的**调用点**（不是 ⟪updateEdgeBranch⟫ 定义）。
  {
    const studioCode = stripComments(desktopStudio);
    // ❶ wire 的边真带分支 —— 钉到 build 段，不是整份裸搜。
    const buildSeg = segmentBetween(
      studioCode,
      'edges: edges.map((e) => ({',
      'metadata: { tags:',
    );
    if (hits(buildSeg, 'branch: e.branch ?? null') === 0) {
      add('F11', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio wire 的边写死分支 ⇒ ⇒ condition 图必定 422，用户从画布**无从修**');
    }
    // ❷ 导入那一条也抄回那一格 —— 否则合法图往返一次变成非法图。
    if (hits(studioCode, "branch: e.branch ?? null }") === 0) {
      add('F11', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio 导入丢掉分支绑定 ⇒ ⇒ 服务端存的合法图往返后自己撞 422');
    }
    // ❸ 绑定选择器存在（「能画」那一格）。
    if (hits(studioCode, 'workflow-edge-branch-') === 0) {
      add('F11', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio 没有 condition 出边的绑定选择器 ⇒ ⇒ 「能画」那一格缺席');
    }
    // ❴ 选择器真写回边模型 —— 钉到**调用点**（onChange），不是函数定义。
    if (hits(studioCode, 'updateEdgeBranch(e.from, e.to,') === 0) {
      add('F11', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio 选择器 onChange 不写回边 ⇒ ⇒ 选择器是装饰，画完照样非法');
    }
    // ❵ 判住：存之前判，且 ⟪createFlow⟫ 之前 return false —— 只说不拦不算判住。
    const guardSeg = segmentBetween(
      studioCode,
      'const badBranches = unboundBranchErrors(nodes, edges)',
      'createFlow(def)',
    );
    if (hits(guardSeg, 'return false') === 0) {
      add('F11', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio 分支判据只说出来不拦 ⇒ ⇒ createFlow 照样被存一份非法图（失败长得像成功）');
    }
    // ❻ 判据语义与服务端同：**标签被哪条边绑定**，不是「有没有出边」。
    if (hits(studioCode, 'e.branch === label') === 0) {
      add('F11', 'shadow-desktop/src/pages/WorkflowStudioPage.tsx',
        'Studio 只判「有没有出边」不判「标签绑在哪条边」 ⇒ ⇒ 判据与服务端不同源');
    }
  }
  return findings;
}

/** 跨仓判据源 —— **每个文件一个 key**。 */
const SOURCE_FILES = {
  telKinds: { repo: 'encephalon', files: ['src/flow/schema/kinds.rs'] },
  telRegistry: { repo: 'encephalon', files: ['src/flow/adapter/registry.rs'] },
  telBuild: { repo: 'encephalon', files: ['src/flow/runtime/build.rs'] },
  telError: { repo: 'encephalon', files: ['src/flow/error.rs'] },
  telLlm: { repo: 'encephalon', files: ['src/flow/adapter/llm.rs'] },
  telMcp: { repo: 'encephalon', files: ['src/flow/adapter/mcp.rs'] },
  telToolAdapter: { repo: 'encephalon', files: ['src/flow/adapter/tool.rs'] },
  telTools: { repo: 'encephalon', files: ['src/tools/mod.rs'] },
  telWeb: { repo: 'encephalon', files: ['src/tools/web_provider.rs'] },
  telState: { repo: 'encephalon', files: ['src/state.rs'] },
  synNode: { repo: 'synapse', files: ['src/adk/workflow/node.rs'] },
  desktopStudio: { repo: null, files: ['shadow-desktop/src/pages/WorkflowStudioPage.tsx'] },
  telCatalog: { repo: 'encephalon', files: ['src/flow/schema/catalog.rs'] },
  telAvailability: { repo: 'encephalon', files: ['src/flow/schema/availability.rs'] },
  desktopClient: { repo: null, files: ['shadow-desktop/src/lib/encephalonClient.ts'] },
  telFlowApi: { repo: 'encephalon', files: ['src/flow/api/mod.rs'] },
  telEditor: { repo: 'encephalon', files: ['apps/editor/src/App.tsx'] },
  telLobes: { repo: 'encephalon', files: ['src/lobes/mod.rs'] },
  telAgentLoop: { repo: 'encephalon', files: ['src/tools/agent_loop.rs'] },
  synA2aServer: { repo: 'synapse', files: ['src/lobe/a2a_server.rs'] },
  synStatelessSkill: { repo: 'synapse', files: ['src/lobe/stateless_skill.rs'] },
  preA2aHandler: { repo: 'prefrontal', files: ['src/server/a2a_handler.rs'] },
  preAgent: { repo: 'prefrontal', files: ['src/agent.rs'] },
  preLlm: { repo: 'prefrontal', files: ['src/llm.rs'] },
  // ⚠️ **叶区三仓**（2026-11-27 第七刀）：技能层各自调 LLM ⇒ ⇒ 判据源在它们那里。
  temporalMain: { repo: 'temporal', files: ['src/main.rs'] },
  temporalDirectAudio: { repo: 'temporal', files: ['src/direct_audio.rs'] },
  // ⚠️ **直送那一腿的承载体**（2026-12-10 补）—— `8bb1f2a` 把 `direct_audio.rs`
  //   改成**转发**到 `neuron_chat.rs`（线形归 [`NeuronChat`]）⇒ ⇒ 条件写入那一格
  //   **搬走了** ⇒ ⇒ ⇒ 判据若继续钉死 `direct_audio.rs` 就会把「搬走」判成「没了」
  //   ⇒ ⇒ ⇒ 承重改成两件事：① **承载体**（`neuron_chat.rs`）真写那一格
  //   ② **转发那一格**（`direct_audio.rs`）真把上限传下去 ⇒ ⇒ 两件都承重 ⇒ ⇒ ⇒
  //   **判据承重的是行为，不是文件名**（文件名会随重构搬家，行为不会）。
  temporalNeuronChat: { repo: 'temporal', files: ['src/neuron_chat.rs'] },
  temporalTranslation: { repo: 'temporal', files: ['src/translation.rs'] },
  parietalForecast: { repo: 'parietal', files: ['src/forecast.rs'] },
  parietalLlm: { repo: 'parietal', files: ['src/llm_client.rs'] },
  occNeuron: { repo: 'occipital', files: ['src/neuron_client.rs'] },
  occMain: { repo: 'occipital', files: ['src/main.rs'] },
};

const ADAPTER_FILES = [
  'a2a.rs', 'answer.rs', 'code.rs', 'condition.rs', 'http.rs', 'human.rs',
  'knowledge.rs', 'llm.rs', 'lobe.rs', 'loop_node.rs', 'mcp.rs', 'parallel.rs',
  'skill.rs', 'subflow.rs', 'tool.rs', 'variable.rs',
];

function repoBase(repo) {
  if (repo === null) return REPO_ROOT;
  return sibling(REPO_ROOT, repo) || join(REPO_ROOT, repo);
}

/**
 * 读一个源码文件 ⇒ ⇒ **换行统一成 LF** 再给判据。
 *
 * ⚠️ **为什么必须统一**（2026-12-12 实测）：本机 git 是 core.autocrlf=true
 *   ⇒ ⇒ 工作区里的 .rs 文件**在不同仓里换行符不一样**（有的 LF、有的 CRLF）
 *   ⇒ ⇒ 而本闸的段切分标记（'\n}\n' 那一族）**逐字** ⇒ ⇒ CRLF 的文件
 *   ⇒ ⇒ **切不出段** ⇒ ⇒ 段切分退化成「切到文件末尾」
 *   ⇒ ⇒ 解析出**别的结构体的字段** ⇒ ⇒ 判据报「一堆参数没人读」的**假红**
 *   （实测：同一份代码，端脑仓那份（LF）绿，大脑仓并入后那份（CRLF）红）。
 *
 * ⇒ ⇒ **尺子不能被换行符骗** ⇒ ⇒ 读进来先归一。
 */
function readSource(file) {
  return readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
}

/** 递归收集一棵源码树（{ 相对路径: 内容 }）⇒ ⇒ 「零引用」那种判定才有底。 */
export function collectTree(root, relBase = '') {
  const out = {};
  if (!existsSync(root)) return out;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (['target', '.git', 'node_modules', 'dist', 'build'].includes(entry.name)) continue;
    const p = join(root, entry.name);
    const rel = relBase ? relBase + '/' + entry.name : entry.name;
    if (entry.isDirectory()) {
      Object.assign(out, collectTree(p, rel));
    } else if (/\.(rs|ts|tsx|dart)$/.test(entry.name)) {
      try {
        out[rel] = readSource(p);
      } catch {
        /* 读不了 ⇒ 不算数（判不了 ⇒ 退出码 2 那条路） */
      }
    }
  }
  return out;
}

/**
 * 读**真面**的那些源（跨仓）。
 *
 * ⚠️ **导出**（2026-11-27 第四刀）：探针要拿真文件做**反向验证**
 *   （在内存里退化一处 ⇒ ⇒ 看闸是否**恰好**红一条）⇒ ⇒ 而**不许**去改
 *   共享工作树里的真文件（那是别人的在飞面）。
 */
export function readSources() {
  const sources = {};
  const missing = [];
  for (const [key, spec] of Object.entries(SOURCE_FILES)) {
    const base = repoBase(spec.repo);
    for (const rel of spec.files) {
      const path = join(base, rel);
      if (!existsSync(path)) {
        missing.push((spec.repo === null ? '' : spec.repo + '/') + rel);
        continue;
      }
      sources[key] = readSource(path);
    }
  }
  // 适配器目录（每个文件一个 kind）
  const adapterDir = join(repoBase('encephalon'), 'src/flow/adapter');
  sources.telAdapters = {};
  if (existsSync(adapterDir)) {
    for (const f of ADAPTER_FILES) {
      const p = join(adapterDir, f);
      if (!existsSync(p)) {
        missing.push('encephalon/src/flow/adapter/' + f);
        continue;
      }
      sources.telAdapters[f] = readSource(p);
    }
  } else {
    missing.push('encephalon/src/flow/adapter/');
  }
  // 三棵源码树（零引用判定用）
  sources.synTree = collectTree(join(repoBase('synapse'), 'src'));
  sources.telTree = collectTree(join(repoBase('encephalon'), 'src'));
  sources.telFlowTree = collectTree(join(repoBase('encephalon'), 'src/flow'));
  // ⚠️ **叶区三仓的树**（2026-11-27 第七刀）：B13 的「不许自抄读法」是零引用判定
  //   ⇒ ⇒ 判据源必须是**整棵 src 树**（自抄可能发生在任何一个文件里）。
  sources.temporalTree = collectTree(join(repoBase('temporal'), 'src'));
  sources.parietalTree = collectTree(join(repoBase('parietal'), 'src'));
  sources.occipitalTree = collectTree(join(repoBase('occipital'), 'src'));
  if (Object.keys(sources.synTree).length === 0) missing.push('synapse/src/（零引用判定需要整棵树）');
  // ⚠️ **端脑那棵树也是零引用判据的扫面**（2026-12-03 第十一刀）⇒ ⇒
  //   它读不到 ⇒ ⇒ 那条判据**恒绿** ⇒ ⇒ 必须自己说「判不了」（退出码 2）。
  if (Object.keys(sources.telTree).length === 0) missing.push('encephalon/src/（零引用判定需要整棵树）');
  if (Object.keys(sources.telFlowTree).length === 0) missing.push('encephalon/src/flow/（零引用判定需要整棵树）');
  if (Object.keys(sources.temporalTree).length === 0) missing.push('temporal/src/（零引用判定需要整棵树）');
  if (Object.keys(sources.parietalTree).length === 0) missing.push('parietal/src/（零引用判定需要整棵树）');
  if (Object.keys(sources.occipitalTree).length === 0) missing.push('occipital/src/（零引用判定需要整棵树）');
  return { sources, missing };
}

/**
 * **退役名单的夹具**（kind 列表 ⇒ 那张表）。
 *
 * ⚠️ **为什么要有它**：自检的变异要模拟**自洽的变更**
 *   ⇒ ⇒ 改「声明」的那几条变异**必须同时**改退役名单
 *   ⇒ ⇒ 否则一处改动撞两条判据（F1 与 B9）⇒ ⇒ 那不是「两条判据都有牙」，
 *   那是**尺子在教人同时改两处**。
 */
export function retiredFixture(kinds) {
  // ⚠️ **形状照真文件**（真文件里那张表是「&[( … )];」）⇒ ⇒ 解析器
  //   认的那枚左括号必须在这儿（2026-11-27 真跑自曝：夹具少一个左括号 ⇒ ⇒
  //   退役名单解析成空 ⇒ ⇒ 干净夹具假红）。
  const lines = ['pub const RETIRED_KINDS: &[(&str, &str)] = &[('];
  for (const k of kinds) lines.push('    "' + k + '",');
  lines.push('    "端脑没有插件面 ⇒ 整个生态查无此承载体 ⇒ 这一种明确退役",');
  lines.push(')];');
  return lines.join(NL);
}

/** 夹具 —— 与真文件**同形状**（变异要打在夹具真正有的那几行上）。 */
export function goodFixtures() {
  const kinds = [
    'pub struct LlmParams {',
    '    pub model: String,',
    '    pub system_prompt: Option<String>,',
    '    pub user_message_template: String,',
    '    pub temperature: Option<f32>,',
    '    pub max_tokens: Option<u32>,',
    '    pub tools: Vec<String>,',
    '}',
    'pub struct LobeParams {',
    '    pub lobe_id: String,',
    '    pub prompt_template: String,',
    '    pub inputs: serde_json::Value,',
    '    pub max_tokens: Option<u32>,',
    '}',
    'pub struct ToolParams {',
    '    pub tool_name: String,',
    '    pub call_arguments_template: String,',
    '    pub timeout_ms: Option<u64>,',
    '}',
    'pub struct SkillParams {',
    '    pub lobe_id: String,',
    '    pub skill_id: String,',
    '    pub inputs: serde_json::Value,',
    '}',
    'pub struct KnowledgeParams {',
    '    pub query_template: String,',
    '    pub top_k: u32,',
    '    pub namespace: String,',
    '}',
    'pub struct HttpParams {',
    '    pub method: HttpMethod,',
    '    pub url_template: String,',
    '    pub headers: std::collections::HashMap<String, String>,',
    '    pub body_template: Option<String>,',
    '    pub timeout_ms: u64,',
    '}',
    'pub struct SubFlowParams {',
    '    pub flow_ref: SubFlowRef,',
    '    pub input_map: std::collections::HashMap<String, String>,',
    '    pub output_map: std::collections::HashMap<String, String>,',
    '}',
    'pub struct LoopParams {',
    '    pub condition_expression: String,',
    '    pub max_iterations: u32,',
    '    pub body: Box<SubFlowRef>,',
    '}',
    'pub enum NodeKind {',
    '    Start(StartParams),',
    '    Answer(AnswerParams),',
    '    Llm(LlmParams),',
    '    Lobe(LobeParams),',
    '    Skill(SkillParams),',
    '    Tool(ToolParams),',
    '    Code(CodeParams),',
    '    Condition(ConditionParams),',
    '    Loop(LoopParams),',
    '    Parallel(ParallelParams),',
    '    Variable(VariableParams),',
    '    Knowledge(KnowledgeParams),',
    '    HttpRequest(HttpParams),',
    '    Plugin(PluginParams),',
    '    Human(HumanParams),',
    '    #[serde(rename = "subflow", alias = "sub_flow")]',
    '    SubFlow(SubFlowParams),',
    '}',
    'impl NodeKind {',
    '    pub fn as_str(&self) -> &\'static str {',
    '        match self {',
    '            Self::Start(_) => "start",',
    '            Self::Answer(_) => "answer",',
    '            Self::Llm(_) => "llm",',
    '            Self::Lobe(_) => "lobe",',
    '            Self::Skill(_) => "skill",',
    '            Self::Tool(_) => "tool",',
    '            Self::Code(_) => "code",',
    '            Self::Condition(_) => "condition",',
    '            Self::Loop(_) => "loop",',
    '            Self::Parallel(_) => "parallel",',
    '            Self::Variable(_) => "variable",',
    '            Self::Knowledge(_) => "knowledge",',
    '            Self::HttpRequest(_) => "http_request",',
    '            Self::Plugin(_) => "plugin",',
    '            Self::Human(_) => "human",',
    '            Self::SubFlow(_) => "subflow",',
    '        }',
    '    }',
    '}',
  ].join(NL);
  const registry = [
    'pub fn with_default_adapters() -> Self {',
    '    let mut reg = Self::new();',
    '    reg = reg.register(super::answer::AnswerAdapter::new());',
    '    reg = reg.register(super::variable::VariableAdapter::new());',
    '    reg = reg.register(super::code::CodeAdapter::new());',
    '    reg = reg.register(super::human::HumanAdapter::new());',
    '    reg = reg.register(super::condition::ConditionNode::new());',
    '    reg',
    '}',
  ].join(NL);
  const build = [
    'use synapse::adk::workflow::engine::Workflow;',
    'async fn build_node(',
    ') -> Result<Arc<dyn WorkflowNode>, FlowCompileError> {',
    '    match &node.kind {',
    '        NodeKind::Condition(params) => {',
    '        }',
    '        NodeKind::Answer(_) => {',
    '        }',
    '        NodeKind::Human(params) => {',
    '        }',
    '        NodeKind::Parallel(params) => {',
    '        }',
    '        NodeKind::SubFlow(params) => {',
    '            let _ = (params.flow_ref, params.input_map, params.output_map);',
    '        }',
    '        NodeKind::Loop(params) => {',
    '            let _ = (params.condition_expression, params.max_iterations, params.body);',
    '        }',
    '        _ => {',
    '        }',
    '    }',
    '}',
  ].join(NL);
  // ⚠️ **每一格参数都要在夹具里被读到** ⇒ ⇒ 否则 F8 会把干净夹具判红
  //   ⇒ ⇒ 夹具与真源码**同一形状**（约定：工厂里那个局部变量叫 params）。
  const CONFIG_FIELDS = {
    tool: ['tool_name', 'call_arguments_template', 'timeout_ms'],
    llm: ['model', 'system_prompt', 'user_message_template', 'temperature', 'max_tokens', 'tools'],
    lobe: ['lobe_id', 'prompt_template', 'inputs', 'max_tokens'],
    skill: ['lobe_id', 'skill_id', 'inputs'],
    knowledge: ['query_template', 'top_k', 'namespace'],
    http_request: ['method', 'url_template', 'headers', 'body_template', 'timeout_ms'],
    subflow: ['flow_ref', 'input_map', 'output_map'],
    loop: ['condition_expression', 'max_iterations', 'body'],
  };
  const paramsMarker = (fields) => (fields || [])
    .map((f) => '    fn __p_' + f + '(&self) { let _ = "params.' + f + '"; }')
    .join(NL);
  const adapter = (kind) => [
    'impl FlowNodeAdapter for X {',
    '    fn kind(&self) -> &\'static str {',
    '        "' + kind + '"',
    '    }',
    paramsMarker(CONFIG_FIELDS[kind]),
    '}',
  ].join(NL);
  const adapters = {};
  for (const [f, k] of Object.entries({
    'a2a.rs': 'a2a_peer', 'answer.rs': 'answer', 'code.rs': 'code', 'condition.rs': 'condition',
    'http.rs': 'http_request', 'human.rs': 'human', 'knowledge.rs': 'knowledge', 'llm.rs': 'llm',
    'lobe.rs': 'lobe', 'loop_node.rs': 'loop', 'parallel.rs': 'parallel',
    'skill.rs': 'skill', 'subflow.rs': 'subflow', 'tool.rs': 'tool', 'variable.rs': 'variable',
  })) adapters[f] = adapter(k);
  // ⚠️ **mcp.rs 现在是墓碑** —— 它**不再**自称 kind=tool（那条旁门不许复活）。
  adapters['mcp.rs'] = [
    '//! 墓碑 —— 这个适配器被 adapter/tool.rs 取代了。',
    '//! 它以前自称 kind="tool"，却直接 HTTP 回去 ⇒ ⇒ 绕开注册表与策略门。',
  ].join(NL);
  // ⚠️ **端脑 lobes 那份夹具**（2026-12-03 第十一刀）——「与真文件同形状」：
  //   端脑**不再**自抄一份上限读法 ⇒ ⇒ 调用点用**完全限定路径**
  //   ⇒ ⇒ 闸的 B10 ❷ 钉的就是那一步。
  const telLobesFixture = [
    'pub(crate) async fn call_llm_with_token(',
    '    text: &str,',
    '    max_tokens: Option<u32>,',
    ') -> Result<String, String> {',
    '    let mut body = serde_json::json!({',
    '        "model": model,',
    '        "messages": messages,',
    '        "stream": false,',
    '    });',
    '    if let Some(m) = max_tokens {',
    '        body["max_tokens"] = serde_json::json!(m);',
    '    }',
    '    let v = send_chat_completion(body, openai_base_url, trace).await?;',
    '    Ok(v)',
    '}',
    'pub(crate) async fn resolve_model(',
    ') -> Result<String, String> {',
    '    Ok(String::new())',
    '}',
    'fn handle(message: &Message) {',
    '    let max_tokens = synapse::a2a::protocol::extract_max_tokens(&message);',
    '    let _ = max_tokens;',
    '}',
  ].join(NL);
  return {
    telKinds: kinds,
    telRegistry: registry,
    telBuild: build,
    telError: [
      'pub enum FlowError {',
      '    Validation(#[from] FlowValidationError),',
      '}',
      'pub enum FlowValidationError {',
      '    UnknownTool { tool_name: String },',
      '}',
    ].join(NL),
    telLlm: [
      'impl FlowNodeAdapter for LlmAdapter {',
      '    fn kind(&self) -> &\'static str {',
      '        "llm"',
      '    }',
      paramsMarker(CONFIG_FIELDS.llm),
      '    async fn invoke(&self, _ctx: FlowContext, input: Value) -> Result<Value, FlowError> {',
      '        let body = json!({ "model": self.model });',
      '        Ok(body)',
      '    }',
      '}',
    ].join(NL),
    telMcp: adapters['mcp.rs'],
    telToolAdapter: [
      'impl FlowNodeAdapter for ToolAdapter {',
      '    fn kind(&self) -> &\'static str {',
      '        "tool"',
      '    }',
      '    async fn precheck(&self) -> Result<(), FlowValidationError> {',
      '        let all = self.registry.list_all().await;',
      '        Ok(())',
      '    }',
      '    async fn invoke(&self, ctx: FlowContext, input: Value) -> Result<Value, FlowError> {',
      '        let r = self.registry.dispatch_as(',
      '            crate::tools::intercept::Surface::Flow,',
      '            crate::tools::intercept::Principal::Admin,',
      '            None,',
      '            ToolInvocation { name: self.tool_name.clone(), args: input },',
      '        ).await?;',
      '        Ok(r.output)',
      '    }',
      '}',
    ].join(NL),
    telTools: [
      'impl ToolRegistry {',
      '    pub async fn list_all(&self) -> Vec<ToolDescriptor> {',
      '    }',
      '}',
      '    let _mcp_prefix = "mcp:";',
      '    let _wasm_prefix = "wasm:";',
    ].join(NL),
    telWeb: ['"web_fetch"', '"web_read"'].join(NL),
    // ⚠️ **叶区三仓的夹具**（2026-11-27 第七刀）—— 与真文件同形状的那几行。
    temporalDirectAudio: [
      'pub async fn send(',
      '    max_tokens: Option<u32>,',
      '        self.chat.chat_with_audio(model, text, payload, max_tokens).await',
    ].join(NL),
    // ⚠️ **承载体那几行**（与真文件同形状）—— 请求体那一格真在这里写。
    temporalNeuronChat: [
      '    max_tokens: Option<u32>,',
      '    if let Some(cap) = max_tokens {',
      '        body["max_tokens"] = json!(cap);',
      '    }',
    ].join(NL),
    temporalMain: [
      '    let max_tokens = ctx.max_tokens();',
      '    let audio = self.decide_audio(&extra, &mm.asr_text, max_tokens).await;',
      '    match direct.send(&model, text, &payload, max_tokens).await {',
      '    let max_tokens = ctx.max_tokens();',
      '    translation::resolve_translation(self.translation.as_deref(), &mm.asr_text, max_tokens)',
      '    translation::resolve_translation(self.translation.as_deref(), &text, max_tokens)',
    ].join(NL),
    temporalTranslation: [
      '    max_tokens: Option<u32>,',
      '    if let Some(cap) = max_tokens {',
      '        body["max_tokens"] = json!(cap);',
      '    let outcome = client.translate_with(text, &model, max_tokens).await?;',
    ].join(NL),
    parietalLlm: [
      '    max_tokens: Option<u32>,',
      '    if let Some(cap) = max_tokens {',
      '        body["max_tokens"] = json!(cap);',
    ].join(NL),
    parietalForecast: [
      '    let max_tokens = ctx.max_tokens();',
      '    self.forecast_with_llm(&series, req.horizon, &mut warnings, &slot, max_tokens)',
    ].join(NL),
    occNeuron: [
      '            "max_tokens": max_tokens.unwrap_or(512),',
      '            "max_tokens": max_tokens.unwrap_or(1024),',
    ].join(NL),
    occMain: [
      '    let mut result = self.pipeline.process(frame, max_tokens).await?;',
      '    let max_tokens = ctx.max_tokens();',
      '    .detect(&frame, max_tokens)',
    ].join(NL),
    temporalTree: { 'main.rs': 'let max_tokens = ctx.max_tokens();' },
    parietalTree: { 'forecast.rs': 'let max_tokens = ctx.max_tokens();' },
    occipitalTree: { 'main.rs': 'let max_tokens = ctx.max_tokens();' },
    telState: [
      'let tool_registry = Arc::new(crate::tools::default_registry_with(http, mcp, rt, web));',
      'let node_adapter_registry = Arc::new(NodeAdapterRegistry::with_default_adapters()',
      '    .register_factory(',
      '        "tool",',
      '        crate::flow::adapter::ToolAdapter::factory(tool_registry.clone()),',
      '    )',
      '    .register_factory(',
      '        "llm",',
      '        crate::flow::adapter::LlmAdapter::factory(http, deps, tool_registry.clone()),',
      '    )',
      '    .register_factory(',
      '        "knowledge",',
      '        crate::flow::adapter::KnowledgeAdapter::factory(http),',
      '    )',
      '    .register_factory(',
      '        "http_request",',
      '        crate::flow::adapter::HttpAdapter::factory(http),',
      '    )',
      '    .register_factory(',
      '        "lobe",',
      '        crate::flow::adapter::LobeAdapter::factory(dispatch.clone()),',
      '    )',
      '    .register_factory(',
      '        "skill",',
      '        crate::flow::adapter::SkillAdapter::factory(dispatch),',
      '    )',
      ');',
    ].join(NL),
    synNode: [
      'pub struct ToolNode {',
      '    tool: Arc<dyn crate::tools::Tool>,',
      '}',
    ].join(NL),
    synTree: { 'adk/workflow/node.rs': 'pub struct ToolNode {}' },
    telTree: {
      'flow/adapter/tool.rs': 'Err(FlowValidationError::UnknownTool { tool_name: name })',
      // ⚠️ **端脑那棵树里也有 lobes 那个文件**（2026-12-03 第十一刀）
      //   ⇒ ⇒ 「自抄一份」这种坏法**可能落在那里** ⇒ ⇒ 夹具要同形状。
      'lobes/mod.rs': telLobesFixture,
    },
    telFlowTree: { 'adapter/tool.rs': 'use crate::tools::ToolRegistry;' },
    telAdapters: adapters,
    // ⚠️ **canonical 形态**：kind 清单**不在客户端** ⇒ ⇒ 客户端只读端脑那份。
    desktopStudio: [
      'const schema = await encephalonClient.getFlowSchema();',
      'await encephalonClient.createFlow(def);',
      'await encephalonClient.runFlow(flowId, {});',
      'const drawable = schema.kinds.filter((k) => k.available !== false);',
      // F10 的三格（形状与真文件一致 —— 缩进逐字对齐变异串）
      'function defaultParams(spec) {',
      '        if (p.required) out[p.name] = 0',
      '}',
      "function fromText(ty, text) {",
      "    if (text.trim() === '') return undefined",
      '}',
      'function withParam(base, name, value) {',
      '    if (value === undefined) delete out[name]',
      '    else out[name] = value',
      '}',
      "function paramError(p, value) {",
      "    const unfilled = value === undefined || (typeof value === 'string' && value.trim() === '')",
      "    if (unfilled) return p.required ? '必填，不能留空' : null",
      "    return shapeOf(p.ty, value)",
      "}",
      "function dropBlank(obj) {",
      "    if (typeof v === 'string' && v.trim() === '') continue",
      "    out[k] = v",
      "}",
      // F11 的形状（build 段 / parse 行 / 选择器 / 守卫 —— 缩进逐字对齐变异串）
      '    edges: edges.map((e) => ({',
      '      branch: e.branch ?? null,',
      '    })),',
      '    metadata: { tags: [], created_by: null, provenance: null },',
      "    return { from: e.from ?? '', to: e.to ?? '', branch: e.branch ?? null }",
      '                data-testid={`workflow-edge-branch-${e.from}-${e.to}`}',
      '                onChange={(ev) => updateEdgeBranch(e.from, e.to, ev.target.value)}',
      '    const badBranches = unboundBranchErrors(nodes, edges)',
      '    if (badBranches.length) {',
      "      setError('分支绑定不完整：' + badBranches.map((b) => b.why).join('；'))",
      '      return false',
      '    }',
      // ⚠️ ⟪createFlow⟫ 在夹具里**只许出现一次** —— 第二份会把 M-F4b 喂饱（尺子钝）。
      '      if (!edges.some((e) => e.from === n.id && e.branch === label)) {',
      '        bad.push({ label })',
      '      }',
    ].join(NL),
    desktopClient: [
      'export interface FlowKindSpec {',
      '  kind: string',
      '  params: FlowParamSpec[]',
      '  available: boolean',
      '}',
    ].join(NL),
    telCatalog: [
      'pub fn schema_catalog() -> FlowSchema {',
      '    FlowSchema { schema_version: SCHEMA_VERSION.to_string(), kinds: vec![], node_params: vec![] }',
      '}',
      'pub struct KindSpec { pub kind: String, pub params: Vec<ParamSpec>, pub available: bool }',
      'fn kind(name: &str, params: Vec<ParamSpec>) -> KindSpec {',
      '    KindSpec { kind: name.to_string(), params, available: !super::availability::is_retired(name) }',
      '}',
      '#[cfg(test)]',
      'mod tests {',
      '    fn every_kind_matches_the_real_serde_shape() {}',
      '    fn the_catalog_lists_exactly_the_kinds_the_schema_declares() {}',
      '}',
    ].join(NL),
    telAvailability: retiredFixture(['plugin']),
    telFlowApi: [
      'pub fn router(state: FlowApiState) -> Router {',
      '    Router::new()',
      '        .route("/api/flows/schema", get(schema::get_flow_schema))',
      '}',
    ].join(NL),
    telLobes: telLobesFixture,
    telAgentLoop: [
      'pub async fn run_conversation_with_token(',
      '    max_tokens: Option<u32>,',
      ') -> Result<LoopOutcome, String> {',
      '    let mut body = json!({',
      '        "model": model,',
      '        "messages": messages,',
      '        "stream": false,',
      '    });',
      '    if let Some(m) = max_tokens {',
      '        body["max_tokens"] = json!(m);',
      '    }',
      '    let response = crate::lobes::send_chat_completion(body, openai_base_url, trace.clone()).await?;',
      '    Ok(response)',
      '}',
    ].join(NL),
    synA2aServer: [
      'pub fn extract_max_tokens(body: &Value) -> Option<u32> {',
      '    let metadata = request_metadata(body, request_message(body));',
      '    metadata.get("max_tokens").and_then(|v| v.as_u64()).and_then(|n| u32::try_from(n).ok())',
      '}',
    ].join(NL),
    synStatelessSkill: [
      'pub trait SkillContext: Send + Sync {',
      '    fn user_id(&self) -> &str;',
      '    fn max_tokens(&self) -> Option<u32> {',
      '        None',
      '    }',
      '}',
    ].join(NL),
    preA2aHandler: [
      'async fn handle_task(&self, task_id: String, message: A2AMessage) -> Result<Task, A2ATaskError> {',
      '    let max_tokens = crate::a2a::protocol::extract_max_tokens(&message).map(|n| n as usize);',
      '    agent.process_with_tools_capped(&session, &user_message, max_tokens)',
      '}',
    ].join(NL),
    preAgent: [
      'pub async fn process_with_tools(&self, session: &Session, user_input: &str) -> Result<String> {',
      '    self.process_with_tools_capped(session, user_input, None).await',
      '}',
      'pub async fn process_with_tools_capped(',
      '    max_tokens: Option<usize>,',
      ') -> Result<String> {',
      '    let request = LlmRequest {',
      '        max_tokens: max_tokens.or(self.llm_config.max_tokens),',
      '    };',
      '    let response = self.runtime.llm().chat(request).await?;',
      '}',
    ].join(NL),
    preLlm: [
      'pub struct OpenAiCompatibleProvider {',
      '    base_url: String,',
      '}',
      'impl OpenAiCompatibleProvider {',
      '    pub async fn chat(&self, request: LlmRequest) -> Result<LlmResponse> {',
      '        let chat_request = ChatRequest {',
      '            max_tokens: request.max_tokens,',
      '        };',
      '        let response = req.json(&chat_request).send().await?;',
      '    }',
      '}',
      'pub struct OllamaProvider {',
      '}',
    ].join(NL),    telEditor: [
      'export default function App() { return null; }',
    ].join(NL),
  };
}

/** 自检：干净夹具 ＋ 每条判据一种坏法（各**恰好**命中自己那条）。 */
export function selfTest() {
  const good = goodFixtures();
  const mutations = [
    {
      name: 'M-B1 编译面退回旧 BSP 图引擎',
      key: 'telBuild',
      text: good.telBuild
        .replace('use synapse::adk::workflow::engine::Workflow;', 'use synapse::compose::runnable::Runnable;')
        .replace('synapse::adk::workflow::engine::Workflow', 'synapse::compose::runnable::Runnable'),
      rule: 'B1',
    },
    {
      name: 'M-B2 引擎的 ToolNode 被删',
      key: 'synNode',
      text: good.synNode.replace('pub struct ToolNode {', 'pub struct NotAToolNode {'),
      rule: 'B2',
    },
    {
      name: 'M-B3 schema 的 tool 节点种类被删',
      key: 'telKinds',
      text: good.telKinds.replace('    Tool(ToolParams),', ''),
      rule: 'B3',
    },
    {
      name: 'M-B4 工具注册表的可枚举入口被删',
      key: 'telTools',
      text: good.telTools.replace('pub async fn list_all', 'pub async fn list_everything'),
      rule: 'B4',
    },
    {
      name: 'M-B5a tool 节点绕开注册表（直接 HTTP）',
      key: 'telToolAdapter',
      text: good.telToolAdapter
        .replace('self.registry.dispatch_as(', 'http_post('),
      rule: 'B5',
    },
    {
      name: 'M-B5b tool 节点派发时不带工作流那个面',
      key: 'telToolAdapter',
      text: good.telToolAdapter
        .replace('crate::tools::intercept::Surface::Flow', 'crate::tools::intercept::Surface::AgentLoop'),
      rule: 'B5',
    },
    {
      name: 'M-B5c 墓碑复活成第二个自称 tool 的适配器',
      key: 'telAdapters',
      text: { ...good.telAdapters, 'mcp.rs': good.telAdapters['mcp.rs'] + NL + 'fn kind(&self) -> &\'static str { "tool" }' },
      rule: 'B5',
    },
    {
      name: 'M-B5d tool 节点的编译期自查被删',
      key: 'telToolAdapter',
      text: good.telToolAdapter
        .replace('    async fn precheck(&self) -> Result<(), FlowValidationError> {', '    async fn precheck_removed(&self) -> Result<(), FlowValidationError> {'),
      rule: 'B5',
    },
    {
      name: 'M-B6 配置又住回 payload 里了',
      key: 'telAdapters',
      text: {
        ...good.telAdapters,
        'http.rs': good.telAdapters['http.rs'] + NL
          + '    fn __payload(&self) { let _ = input.get("url"); }',
      },
      rule: 'B6',
    },
    {
      name: 'M-B7a 端脑不再导出节点目录',
      key: 'telCatalog',
      text: good.telCatalog.replace('pub fn schema_catalog', 'pub fn schema_catalog_removed'),
      rule: 'B7',
    },
    {
      name: 'M-B7b 目录路由没了',
      key: 'telFlowApi',
      text: good.telFlowApi.replace('/api/flows/schema', '/api/flows/kinds'),
      rule: 'B7',
    },
    {
      name: 'M-B7c 目录的防漂判据被删',
      key: 'telCatalog',
      text: good.telCatalog.replace('every_kind_matches_the_real_serde_shape', 'every_kind_check_removed'),
      rule: 'B7',
    },
    {
      name: 'M-B8 kind 名又变成两套口径（线上 tag 与 as_str 不是同一个词）',
      key: 'telKinds',
      text: good.telKinds.replace('    #[serde(rename = "subflow", alias = "sub_flow")]' + NL, ''),
      rule: 'B8',
    },
    {
      name: 'M-B9a 生产装不上的那一种没明说退役（目录许诺了它做不到的事）',
      key: 'telAvailability',
      text: retiredFixture([]),
      rule: 'B9',
    },
    {
      name: 'M-B10a 上限那一格没进请求体（送到≠生效）',
      key: 'telLobes',
      text: good.telLobes.replace(
        '    if let Some(m) = max_tokens {' + NL
          + '        body["max_tokens"] = serde_json::json!(m);' + NL
          + '    }' + NL,
        '',
      ),
      rule: 'B10',
    },
    {
      name: 'M-B10b 工具链那条路不带上限（带不带工具决定上限生不生效）',
      key: 'telAgentLoop',
      text: good.telAgentLoop.replace(
        '    if let Some(m) = max_tokens {' + NL
          + '        body["max_tokens"] = json!(m);' + NL
          + '    }' + NL,
        '',
      ),
      rule: 'B10',
    },
    {
      name: 'M-B10c 那一格没人读（声明了、没人拿）',
      key: 'telLobes',
      text: good.telLobes.replace(
        'extract_max_tokens(&message)',
        'extract_max_tokens_removed(&message)',
      ),
      rule: 'B10',
    },
    {
      name: 'M-B10d 端脑不走唯一读法（自己那份 / 别的路径）',
      key: 'telLobes',
      text: good.telLobes.replace(
        'synapse::a2a::protocol::extract_max_tokens(&message)',
        'crate::a2a::client::extract_max_tokens(&message)',
      ),
      rule: 'B10',
    },
    {
      name: 'M-B11a 对面没有读这一格的办法',
      key: 'synA2aServer',
      text: good.synA2aServer.replace(
        'pub fn extract_max_tokens',
        'pub fn extract_max_tokens_removed',
      ),
      rule: 'B11',
    },
    {
      name: 'M-B11b 技能那一层拿不到这一格',
      key: 'synStatelessSkill',
      text: good.synStatelessSkill.replace(
        'fn max_tokens(&self) -> Option<u32>',
        'fn max_tokens_removed(&self) -> Option<u32>',
      ),
      rule: 'B11',
    },
    {
      name: 'M-B12a 对面入口不再用唯一读法（自抄一份）',
      key: 'preA2aHandler',
      text: good.preA2aHandler.replace(
        'crate::a2a::protocol::extract_max_tokens(&message)',
        'extract_max_tokens_local(&message)',
      ),
      rule: 'B12',
    },
    {
      name: 'M-B12b 带过来的上限没进 LlmRequest（覆盖没了）',
      key: 'preAgent',
      text: good.preAgent.replace(
        'max_tokens.or(self.llm_config.max_tokens)',
        'self.llm_config.max_tokens',
      ),
      rule: 'B12',
    },
    {
      name: 'M-B12c provider 请求体不写那一格',
      key: 'preLlm',
      text: good.preLlm.replace(
        'max_tokens: request.max_tokens,',
        'max_tokens: None,',
      ),
      rule: 'B12',
    },    {
      name: 'M-F8 带配置节点的参数声明了没人读',
      key: 'telAdapters',
      text: {
        ...good.telAdapters,
        'knowledge.rs': good.telAdapters['knowledge.rs'].replace(
          '    fn __p_top_k(&self) { let _ = "params.top_k"; }' + NL, '',
        ),
      },
      rule: 'F8',
    },
    {
      name: 'M-F1 生产注册表多装了一个适配器',
      key: 'telRegistry',
      text: good.telRegistry.replace(
        '    reg = reg.register(super::condition::ConditionNode::new());',
        '    reg = reg.register(super::condition::ConditionNode::new());'
        + NL + '    reg = reg.register(super::llm::LlmAdapter::new());',
      ),
      rule: 'F1',
    },
    {
      name: 'M-F1b schema 多了一种节点（没有配套适配器）',
      key: 'telKinds',
      text: good.telKinds
        .replace('    SubFlow(SubFlowParams),', '    SubFlow(SubFlowParams),' + NL + '    BrandNew(NewParams),')
        .replace('            Self::SubFlow(_) => "subflow",', '            Self::SubFlow(_) => "subflow",' + NL + '            Self::BrandNew(_) => "brand_new",'),
      // ⚠️ **自洽**：新加的那一种**同时**明说退役 ⇒ ⇒ 目录**没有**许诺它
      //   ⇒ ⇒ 这一条只咬 F1（装配矩阵变了）⇒ ⇒ 不会撞 B9。
      extra: { telAvailability: retiredFixture(['plugin', 'brand_new']) },
      rule: 'F1',
    },
    {
      name: 'M-F1c schema 少了一种节点（那一格从视野里消失）',
      key: 'telKinds',
      text: good.telKinds
        .replace('    Plugin(PluginParams),' + NL, '')
        .replace('            Self::Plugin(_) => "plugin",' + NL, ''),
      // ⚠️ **自洽**：plugin 从 schema 里没了 ⇒ ⇒ 退役名单里那一项也得撤
      //   ⇒ ⇒ 否则「名单里有目录外的东西」是**另一次变更**（B9 ❷ 管它）。
      extra: { telAvailability: retiredFixture([]) },
      rule: 'F1',
    },
    {
      name: 'M-F2 llm 节点多丢一个参数（声明了没人读）',
      key: 'telKinds',
      text: good.telKinds.replace(
        '    pub tools: Vec<String>,',
        '    pub tools: Vec<String>,' + NL + '    pub seed: Option<u64>,',
      ),
      rule: 'F2',
    },
    {
      name: 'M-F3 内置工具面少了一个名字',
      key: 'telWeb',
      text: good.telWeb.replace('"web_read"', '"web_browse"'),
      rule: 'F3',
    },
    {
      name: 'M-F4a Studio 不从端脑取目录了',
      key: 'desktopStudio',
      text: good.desktopStudio.replace('getFlowSchema', 'getFlowSchemaX'),
      rule: 'F4',
    },
    {
      name: 'M-F4b Studio 不把图存到端脑了',
      key: 'desktopStudio',
      text: good.desktopStudio.replace('createFlow', 'createFlowX'),
      rule: 'F4',
    },
    {
      name: 'M-F4c Studio 不能跑图了',
      key: 'desktopStudio',
      text: good.desktopStudio.replace('runFlow', 'runFlowX'),
      rule: 'F4',
    },
    {
      name: 'M-F4d Studio 又自己抄了一份 kind 清单',
      key: 'desktopStudio',
      text: good.desktopStudio + NL
        + "type NodeKind = 'source' | 'transform' | 'agent' | 'sink' | 'rule'",
      rule: 'F4',
    },
    {
      name: 'M-F4e apps/editor 又产 parietal 那一族',
      key: 'telEditor',
      text: good.telEditor + NL
        + "type NodeKind = 'source' | 'transform' | 'agent' | 'sink' | 'rule'",
      rule: 'F4',
    },
    {
      name: 'M-F5 有人开始造 ADK 2.0 的 ToolNode 了',
      key: 'synTree',
      text: {
        'adk/workflow/node.rs': 'use synapse::adk::workflow::node::ToolNode; let n = ToolNode::new("x");',
      },
      rule: 'F5',
    },
    {
      name: 'M-F6 UnknownTool 的构造点回到零',
      key: 'telTree',
      text: { 'flow/adapter/tool.rs': 'let e = "no unknown tool here";' },
      rule: 'F6',
    },
    {
      name: 'M-F7 flow 面不再引用端脑工具注册表',
      key: 'telFlowTree',
      text: { 'adapter/tool.rs': 'use crate::flow::runtime;' },
      rule: 'F7',
    },
    {
      name: 'M-F9a Studio 又把退役的那种也画出来了',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        'const drawable = schema.kinds.filter((k) => k.available !== false);',
        'const drawable = schema.kinds;',
      ),
      rule: 'F9',
    },
    {
      name: 'M-F10a 可选数字又被预填 0',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        '        if (p.required) out[p.name] = 0' + NL,
        '        out[p.name] = 0' + NL,
      ),
      rule: 'F10',
    },
    {
      name: 'M-F10b 数字空串又被转成 0',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        "    if (text.trim() === '') return undefined" + NL,
        '',
      ),
      rule: 'F10',
    },
    {
      name: 'M-F10c 清空又写 undefined 而不是删键',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        '    if (value === undefined) delete out[name]' + NL +
          '    else out[name] = value' + NL,
        '    out[name] = value' + NL,
      ),
      rule: 'F10',
    },
    {
      name: 'M-F10d 存之前不判「必填而留空」（守卫与提示脱钩）',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        "    if (unfilled) return p.required ? '必填，不能留空' : null" + NL,
        '',
      ),
      rule: 'F10',
    },
    {
      name: 'M-F10e 「没填」又只认 ⟪undefined⟫（字符串留空被存成「填了空」）',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        "    const unfilled = value === undefined || (typeof value === 'string' && value.trim() === '')" + NL,
        "    const unfilled = value === undefined" + NL,
      ),
      rule: 'F10',
    },
    {
      name: 'M-F10f 可选的空串又被照原样发上去（不换成缺席）',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        "    if (typeof v === 'string' && v.trim() === '') continue" + NL,
        '',
      ),
      rule: 'F10',
    },
    // ---- F11（㤢⑶）：condition 分支绑定，一格一处变异 ----
    {
      name: 'M-F11a wire 的边又写死 branch: null（build 段退化）',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        '      branch: e.branch ?? null,' + NL,
        '      branch: null,' + NL,
      ),
      rule: 'F11',
    },
    {
      name: 'M-F11b parse 又丢掉那一格（合法图往返变非法）',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        "branch: e.branch ?? null }" + NL,
        "branch: null }" + NL,
      ),
      rule: 'F11',
    },
    {
      name: 'M-F11c 绑定选择器又没有（「能画」那一格缺席）',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        '                data-testid={`workflow-edge-branch-${e.from}-${e.to}`}' + NL,
        '',
      ),
      rule: 'F11',
    },
    {
      name: 'M-F11d 选择器 onChange 又不写回边（装饰）',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        '                onChange={(ev) => updateEdgeBranch(e.from, e.to, ev.target.value)}' + NL,
        '                onChange={() => undefined}' + NL,
      ),
      rule: 'F11',
    },
    {
      name: 'M-F11e 分支判据只说出来不拦（createFlow 之前不 return false）',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        '      return false' + NL,
        '',
      ),
      rule: 'F11',
    },
    {
      name: 'M-F11f 判据语义退化：只判「有没有出边」不判标签绑在哪条边',
      key: 'desktopStudio',
      text: good.desktopStudio.replace(
        '      if (!edges.some((e) => e.from === n.id && e.branch === label)) {' + NL,
        '      if (!edges.some((e) => e.from === n.id)) {' + NL,
      ),
      rule: 'F11',
    },
    {
      name: 'M-B13a 直送的承载体没了那一格（送到≠生效）',
      key: 'temporalNeuronChat',
      text: good.temporalNeuronChat
        .replace('    if let Some(cap) = max_tokens {' + NL, '')
        .replace('        body["max_tokens"] = json!(cap);' + NL, ''),
      rule: 'B13',
    },
    {
      name: 'M-B13c 直送那一格没把上限转发下去（承载体有、转发断了）',
      key: 'temporalDirectAudio',
      text: good.temporalDirectAudio.replace(
        'chat_with_audio(model, text, payload, max_tokens)',
        'chat_with_audio(model, text, payload, None)'),
      rule: 'B13',
    },
    {
      name: 'M-B13b 直送的调用点不带上限',
      key: 'temporalMain',
      text: good.temporalMain.replace(
        'direct.send(&model, text, &payload, max_tokens)',
        'direct.send(&model, text, &payload, None)',
      ),
      rule: 'B13',
    },
    {
      name: 'M-B13c 技能层读法少了一个 handle',
      key: 'temporalMain',
      text: good.temporalMain.replace(
        '    let max_tokens = ctx.max_tokens();' + NL,
        '',
      ),
      rule: 'B13',
    },
    {
      name: 'M-B13d 翻译的请求体那一格没了',
      key: 'temporalTranslation',
      text: good.temporalTranslation
        .replace('    if let Some(cap) = max_tokens {' + NL, '')
        .replace('        body["max_tokens"] = json!(cap);' + NL, ''),
      rule: 'B13',
    },
    {
      name: 'M-B13e 翻译的调用点不带上限',
      key: 'temporalMain',
      text: good.temporalMain
        .replace('&mm.asr_text, max_tokens)', '&mm.asr_text, None)')
        .replace('&text, max_tokens)', '&text, None)'),
      rule: 'B13',
    },
    {
      name: 'M-B13f translate_with 不透传上限',
      key: 'temporalTranslation',
      text: good.temporalTranslation.replace(
        'client.translate_with(text, &model, max_tokens)',
        'client.translate_with(text, &model, None)',
      ),
      rule: 'B13',
    },
    {
      name: 'M-B13g parietal 对话路的请求体那一格没了',
      key: 'parietalLlm',
      text: good.parietalLlm
        .replace('    if let Some(cap) = max_tokens {' + NL, '')
        .replace('        body["max_tokens"] = json!(cap);' + NL, ''),
      rule: 'B13',
    },
    {
      name: 'M-B13h parietal 的读法断了（那一格停在技能层）',
      key: 'parietalForecast',
      text: good.parietalForecast.replace(
        'let max_tokens = ctx.max_tokens();',
        'let max_tokens = None;',
      ),
      rule: 'B13',
    },
    {
      name: 'M-B13i understand_image 的存量默认那一格死了',
      key: 'occNeuron',
      text: good.occNeuron.replace(
        '"max_tokens": max_tokens.unwrap_or(512),',
        '"max_tokens": 512,',
      ),
      rule: 'B13',
    },
    {
      name: 'M-B13j stream_video 的存量默认那一格死了',
      key: 'occNeuron',
      text: good.occNeuron.replace(
        '"max_tokens": max_tokens.unwrap_or(1024),',
        '"max_tokens": 1024,',
      ),
      rule: 'B13',
    },
    {
      name: 'M-B13k occipital 的接线断了（调用点不带）',
      key: 'occMain',
      text: good.occMain.replace(
        '.detect(&frame, max_tokens)',
        '.detect(&frame, None)',
      ),
      rule: 'B13',
    },
    {
      name: 'M-B13l 叶区自抄了 protocol 的读法',
      key: 'temporalTree',
      text: {
        ...(good.temporalTree || {}),
        'a2a.rs': 'let m = crate::a2a::protocol::max_tokens_from_metadata(&extra);',
      },
      rule: 'B13',
    },
    {
      name: 'M-B13m 端脑又自抄了一份上限读法（它恰恰是自抄过的那一棵）',
      key: 'telTree',
      text: {
        ...(good.telTree || {}),
        'lobes/mod.rs': 'pub(crate) fn extract_max_tokens(message: &Message) -> Option<u32> { None }',
      },
      rule: 'B13',
    },
  ];

  const cleanFindings = evaluate({ ...good });
  if (cleanFindings.length > 0) {
    console.log('  ❌ 干净夹具不该红：');
    for (const f of cleanFindings) console.log('     [' + f.rule + '] ' + f.detail);
    process.exit(1);
  }
  console.log('  ✅ 干净夹具全绿');

  let failed = 0;
  const total = mutations.length;
  for (const m of mutations) {
    // ⚠️ **extra** ⇒ ⇒ 有些变异必须**同时**改另一处（改「声明」就得同步改
    //   退役名单）⇒ ⇒ 否则一处改动撞两条判据 ⇒ ⇒ 那不是「都有牙」。
    const sources = { ...good, [m.key]: m.text, ...(m.extra || {}) };
    const findings = evaluate(sources);
    const rules = new Set(findings.map((f) => f.rule));
    const only = rules.size === 1 && rules.has(m.rule);
    if (!only) {
      failed++;
      console.log('  ❌ ' + m.name + '：期望恰好 ' + m.rule + ' 一条红，实得 [' + [...rules].join(', ') + ']');
      for (const f of findings) console.log('     [' + f.rule + '] ' + f.detail);
    } else {
      console.log('  ✅ ' + m.name + ' ⇒ 恰好 ' + m.rule + ' 一条红');
    }
  }
  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    selfTest();
    return;
  }
  const { sources, missing } = readSources();
  if (missing.length > 0) {
    console.error('❌ 判不了：判据源没读全 ⇒ ⇒ 缺失：');
    for (const m of missing) console.error('   - ' + m);
    console.error('（这不是「没问题」，是「没判」）');
    process.exit(2);
  }
  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error('❌ ADK 2.0 工作流 × 工具面闸红：' + findings.length + ' 条');
    for (const f of findings) {
      console.error('  [' + f.rule + '] ' + f.file);
      console.error('      ' + f.detail);
    }
    process.exit(1);
  }
  console.log('✅ ADK 2.0 工作流 × 工具面闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
  console.log('   （快照位钉的是「欠到哪了」：装不上的节点 ' + BASELINE.missing.length
    + ' 种（只剩 ' + fmt(BASELINE.missing) + '）／llm 被丢的参数 '
    + BASELINE.llmDropped.length + ' 个（债已销）／工厂装配 ' + BASELINE.factoryKinds.length
    + ' 种 ⇒ ⇒ 「配置住在节点上」做实了）');
}

// ⚠️ **直接跑才判** —— 被 import 时（探针要拿 evaluate/readSources 做
//   真文件上的反向验证）**不许**顺手判一遍 ⇒ ⇒ 也不许顺手 exit。
const invokedDirectly = process.argv[1]
  ? resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()
  : false;
if (invokedDirectly) main();
