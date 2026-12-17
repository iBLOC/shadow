#!/usr/bin/env node
/**
 * AG-UI 承载 A2UI 的 **wire 形状闸**
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 2026-11-17 那一刀把「面向用户的 A2UI 面」的承载从 A2A 换成 AG-UI
 * （用户裁决：「agui 主要是对用户 和 agent 间无关」＋「多种协议尽量都要兼容
 * 所以保留 a2a」）⇒ ⇒ **面只有一份、承载有两条**：
 *
 *   · **AG-UI** ＝ 对用户那条（官方口径：AG-UI 是 Agent↔User 的标准传输绑定）
 *   · **A2A**   ＝ agent↔agent 那条（**不许删** ⇒ v0.8 旧客户端那条路也不许断）
 *
 * ## 为什么要有闸（自造形状的代价）
 *
 * 上一刀自曝过三处「失败长得像成功」—— 全是**自造协议形状**的代价
 * ⇒ ⇒ 这一刀的形状**只认官方一手**：
 *
 *   · 官方 npm 「@ag-ui/a2ui-middleware」v0.0.16 的 buildLifecycleActivity：
 *     {type:"ACTIVITY_SNAPSHOT", messageId:"a2ui-surface-<surfaceId>",
 *      activityType:"a2ui-surface", content:<ops 数组>, replace:true}
 *   · 官方 npm 「@ag-ui/core」**v1.0.5**（registry latest，2026-11-18 实取）：
 *     EventType 含 ACTIVITY_SNAPSHOT／ACTIVITY_DELTA；ActivitySnapshotEvent
 *     的字段就是上面那五个 ⇒ ⇒ 词表本身见仓内快照（下面的 V 组）。
 *
 * ⚠️ **字段数恰为 5** —— 官方 runtime 不认多字段 ⇒ ⇒ 大脑多塞一个字段
 *   ⇒ ⇒ 官方 SDK 那一侧可能整个 activity 被拒 ⇒ ⇒ 界面上「什么都没有」
 *   ⇒ ⇒ **失败长得像成功**。
 *
 * ## 九条
 *
 *   W1 契约形状：发布的契约逐字是官方那五个字段 ＋ content 是非空的 v1.0 ops 数组
 *   W2 四份副本逐字一致（父仓 ＋ 大脑 ＋ 桌面端 ＋ 移动端）
 *   W3 三处字面量一致（activity 类型名 ＋ messageId 前缀）
 *   W4 两端认得 ACTIVITY_SNAPSHOT（不在「已知事件类型」里 ⇒ ⇒ 面静默消失）
 *   W5 大脑产出的 activity 字段**恰为 5 个**（不多不少）
 *   W6 面只有一份：两条承载都调 a2ui::render_view（不许分叉出第二个产出函数）
 *   W7 **负控**：A2A 那条路仍在（大脑 /a2a ＋ 桌面 /a2a ＋ 移动端 message/stream）
 *   W8 版本口径：AG-UI 侧固定 v1.0；A2A 侧仍按客户端声明协商（v0.8 旧路不断）
 *   W9 **AG-UI 那条路的 view 请求体必须是官方 part 形状**（`kind:"text"`）
 *      ⇒ ⇒ 否则自己的提取器认不出来 ⇒ ⇒ 那块面永远不会出现在流里
 *
 * ## V 组：上游词表对齐（R4，2026-11-18 加）
 *
 * 官方 npm 包**没装进两端** ⇒ ⇒ 两端的 AG-UI 线形状是**手搓**的
 * ⇒ ⇒ 「我们与上游一致」这件事**从来没有人真正对着上游核过**。
 * ⇒ ⇒ 现在把上游词表**取成仓内快照**（`fixtures/a2ui/agui_upstream_event_types.json`，
 *   **脚本产物**：`scripts/refresh-agui-upstream-vocab.mjs` —— 一手取自 npm tarball），
 * 闸就能**对着上游**判。
 *
 *   V1 快照自洽：package/version/取证元数据齐 ＋ 词表非空 ＋ 每项形如大写蛇
 *   V2 桌面端「已知事件类型」⊆ 上游词表
 *   V3 移动端「已知事件类型」⊆ 上游词表
 *   V4 大脑发出的事件类型 ⊆ 上游词表（**只认大写蛇** —— 大脑那份源码里 `"type"`
 *      还有内容 part 的 "text"/"image" 与 outcome 的 "cancelled" ⇒ ⇒ 那些不是事件类型）
 *   V5 发方（大脑）必须覆盖**核心六件套**（RUN_STARTED／RUN_FINISHED／RUN_ERROR／
 *      TEXT_MESSAGE_START／TEXT_MESSAGE_CONTENT／TEXT_MESSAGE_END）
 *
 * ⚠️ **方向是「我们 ⊆ 上游」**，不是「我们 = 上游」⇒ ⇒ 官方多出来的类型
 *   （1.0.5 新增的 SUBAGENT_* 家族）**不是缺陷**，只是「我们还没用」。
 * ⚠️ 快照由脚本产出（**不手打**）：一次教训是正则 `X{3,}` 把 3 字符的 `RAW` 漏了，
 *   而 `RAW` 恰恰是官方词表的一员 ⇒ ⇒ 抽取**不设长度下限**。
 *
 * ## I 组：暂停那一族的线上形状（R4 剩余 ＋ R2❹❻，2026-11-19 加）
 *
 * 官方口径（`@ag-ui/core@1.0.5` 逐字）：`RunFinishedInterruptOutcome =
 * { type: "interrupt", interrupts: Interrupt[] }`；`Interrupt` 八字段
 * （`subagentRunId?/id✱/reason✱/message?/toolCallId?/responseSchema?/
 * expiresAt?/metadata?`）；「Resuming means starting a **new run** whose
 * resume entries answer these interrupts」—— resume entries **按 id 配对**。
 *
 *   I1 形状快照自洽：`fixtures/a2ui/agui_upstream_interrupt_shapes.json`
 *      （脚本产物）对死闸里钉的官方那一份（字段集／必填／判别字面量／并集）
 *   I2 大脑的暂停 outcome 是官方形状（`"type": "interrupt"` ＋ `interrupts`
 *      数组 ＋ 由唯一的 `agui_interrupt` 产地构建）
 *   I3 大脑线上的 `Interrupt` 字段 ⊆ 官方八字段，且 `id`/`reason` 在场
 *      （**不许发明字段**——装了就是冒充官方语义）
 *   I4 **引擎的 interruptId 逐字到线上**：大脑 a2a client 的 `Paused` 那条
 *      **实现链**（那条臂 ＋ 它调的具名函数）把 `request.interrupt_id` 抄进
 *      线上 id ⇒ ⇒ **不许现编 UUID**（现编的那枚对不回引擎 ⇒ ⇒ resume 没法
 *      配对；裸 `Interrupted` 的旧对端那条**兜底臂**除外——那一版没有载荷，
 *      如实记账）
 *   I5 1.x 总线上**必须有暂停事件**：synapse `AgentStreamEvent::Paused`
 *      （`request: RequestInput` 原样上车）＋ `is_terminal` 把 Paused 当终态
 *      ＋ workflow agent 的流上不再发裸 `Interrupted`（载荷全丢的旧路）
 *
 * ⚠️ 暂停**不是失败**：以前暂停退化成 `RUN_ERROR`（后来修成官方 outcome），
 *   但引擎填的那枚 id 在 1.x 总线上被丢 ⇒ ⇒ 线上的 `Interrupt.id` 是现编的
 *   ⇒ ⇒ 「id 到了，但 resume 配不上对」——失败长得像成功的同族（暂停长得
 *   像「能续跑」，其实配不回）。
 *
 * ⚠️⚠️ **落地次序（这一刀踩出来的真约束）**：I4／I5 判的是**兄弟仓**的源码
 *   （大脑 `src/a2a/client.rs` ＋ synapse 的总线面）⇒ ⇒ CI 上这道闸读的是
 *   **各仓 HEAD**（workflow 里 checkout 的是发布分支）⇒ ⇒ **父仓这道闸落地
 *   的那一刻，兄弟仓那两处改动必须已经在 HEAD 上** ⇒ ⇒ 否则 CI 判红而真因
 *   是「次序」不是「形状」⇒ ⇒ **推链次序：synapse ＋ 大脑 先推，父仓后推**。
 *   ⚠️ 而本地读的是**工作树**⇒ ⇒ **本地绿不代表 CI 绿**（承「闸读的是不是
 *   真正发出去的那个东西」那一族）。
 *
 * ## J 组：回答要**按 id 配对**（官方 `resume` 那一栏，2026-11-19 加）
 *
 * 官方一手：`RunAgentInput.resume?: ResumeEntry[]` ＝ *「Answers to the
 * interrupts that ended a previous run, when this run continues from one.」*；
 * `ResumeEntry.interruptId` ＝ *「The interrupt being answered.」*⇒ ⇒ **id
 * 是配对的钥匙**（官方引擎那一侧：`NodeState.ResumedInputs` ＝ *「keyed by
 * its InterruptID」*，节点侧 `ctx.ResumedInput(id)` ＝ **按 id 取**）。
 *
 *   J1 官方 `resume` 那一栏在大脑请求面**在场**（四字段逐字）—— 以前**没有**
 *      ⇒ ⇒ serde **静默忽略** ⇒ ⇒ 客户端按官方形状带来的回答**整段被丢掉**
 *   J2 「只有 resume、没有 user message」那一轮**不许**被当硬错（官方
 *      `messages` 可为空数组 ⇒ ⇒ 官方形状允许那一轮）
 *   J3 引擎必须有**按 id 配对**的续跑入口 ＋ 配不上时**专门的错**
 *   J4 `ResumeInfo`（agent 那张嘴）必须带 interrupt id
 *   J5 大脑 driver 必须**接住** `resume`（不许「收了又扔」）
 *
 * ⚠️ **这一族量的是「回答有没有配上对」** —— 形状全对而语义全错的那一支：
 *   以前 id 一路都在（引擎填了、线上报了）⇒ ⇒ 但**回答回来的那一栏根本没
 *   人在** ⇒ ⇒ 「暂停长得像能续跑，其实配不回对」。
 *
 * ## K 组：「用户看得见」那一格（2026-11-22 加）
 *
 * ⚠️ **为什么要有这一组**：第三刀钉死了「大脑真吐面」（真 HTTP ＋ 真 SSE）
 * ⇒ ⇒ 但那格量的是「**大脑真的吐了面**」⇒ ⇒ **不是**「客户端画出来了」
 * ⇒ ⇒ 客户端那一向一直只有**夹具级**证据 ⇒ ⇒ 「用户看得见」没人钉。
 * ⇒ ⇒ 而用户的裁决是「**agui 主要是对用户**」⇒ ⇒ 这一格才是承重的那一格。
 *
 *   K1 桌面端那条判据在，**且真的断言了那张任务卡画出来了**（同行肯定侧）
 *   K2 桌面端那条判据**真的喂官方 SDK**（surfaceFromMessages）
 *   K3 移动端那条判据在，**且真的断言了那张任务卡画出来了**（同行肯定侧）
 *   K4 移动端那条判据**真的喂官方 processor**（ingestA2uiOps）
 *
 * ⚠️ **判据要钉「同行肯定侧」而不是「这个词出现过」** —— 这一刀真撞过两次：
 *   ❶ 只数全文词元 ⇒ ⇒ 断言那行删了，**注释里**还留着那个词 ⇒ ⇒ 闸照样绿；
 *   ❷ 改成「按行取」仍不够 ⇒ ⇒ 移动端那份还有一条**否定的**断言
 *      （`findsNothing`）⇒ ⇒ 删掉**肯定**那行、留下**否定**那行 ⇒ ⇒ 闸照样绿。
 *   ⇒ ⇒ 通形：**「这个词出现过」与「这一行断言了它」是两件事**
 *   ⇒ ⇒ 判据要钉**肯定那一侧**与对象**同行**（`hasPositiveLine`）。
 *
 * ## L 组：活体那一格（2026-11-22 加）
 *
 * ⚠️ **为什么要有这一组**：第三刀钉「大脑真吐面」（真 HTTP ＋ 真 SSE）、
 * 第四刀钉「客户端画出来」（官方 SDK ＋ DOM）⇒ ⇒ **两半之间那根线没人拉过**
 * ⇒ ⇒ 「大脑吐的面」与「客户端画的面」**从没在同一个进程里对过账**
 * ⇒ ⇒ 而 `a2ui.live.test.tsx` 的头里逐字写着「内联承载那一格的活体证据欠着」。
 *
 * ⚠️ **这一族最会「失败长得像成功」**：大脑吐面那一跳若断了 ⇒ ⇒ 界面**只是
 * 少了一块面板** ⇒ ⇒ 用户看到的是「它没给我看板」⇒ ⇒ **没有任何报错**。
 *
 *   L1 桌面端那条**活体**判据在，**且真的断言了那张任务卡画出来了**
 *      （同行肯定侧）＋ 不许降级成占位
 *   L2 它**真的打真的大脑**（AGUI_LIVE_URL ＋ streamTurn）⇒ ⇒ 且**不许**拿
 *      假 fetch（fetchImpl）冒充一台活脑
 *   L3 它**默认跳过**（skipIf(!live)）⇒ ⇒ 「大脑没起」不许变成一条红
 *   L4 它**逐字对账**（读仓里那份发布的契约 ＋ toEqual）⇒ ⇒ 真产出的面
 *      与发布契约不许漂
 *
 * ⚠️ **L2 为什么钉「不许有 fetchImpl」**（否定式判据）：活体那一格的价值
 *   全在「**那台大脑是真的**」⇒ ⇒ 一旦有人塞进假 fetch ⇒ ⇒ 判据立刻变成
 *   「对着自己造的字节测自己」⇒ ⇒ **零校验力**（自造形状那一族的老毛病）
 *   ⇒ ⇒ 静态层必须把这条**钉死**。
 *
 * ## 用法
 *
 *   node scripts/check-agui-a2ui-wire.mjs              # 判
 *   node scripts/check-agui-a2ui-wire.mjs --self-test  # 判据自检（37/37）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（源没读全 ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const NL = String.fromCharCode(10);

/**
 * ⚠️ **本闸量的是「ADK 2.0 兼容面」里的**桥接面**（1.x ↔ 2.0）** —— I5／J3／J4 量的是总线暂停事件、
 *   暂停载荷、引擎按 id 配对续跑、`ResumeInfo` 带 id。
 * ⚠️ **「退役族不许回来」那一格不归本闸**（本闸没红是正常的 —— 那些路径仍在 master）：
 *   ① synapse `tests/adk2_compat_surface.rs` 的 **P4 格**（判**代码形状**）；
 *   ② 父仓 `scripts/check-adk2-official-names.mjs` 的 **N17**（判**名字面量**）。
 * ⇒ ⇒ 三道闸各管一面，合起来才是完整读数。详见父仓文档 §8。
 */

/** 判据条数（自检与「N/N」读数都用它 ⇒ ⇒ 不许手写一个会漂的数）。 */
export const RULE_COUNT = 33;

/** 上游词表快照（**脚本产物**，见 scripts/refresh-agui-upstream-vocab.mjs）。 */
export const UPSTREAM_SNAPSHOT_REL = 'fixtures/a2ui/agui_upstream_event_types.json';

/** 暂停那一族的**形状**快照（脚本产物，同上；I 组对死它）。 */
export const INTERRUPT_SNAPSHOT_REL = 'fixtures/a2ui/agui_upstream_interrupt_shapes.json';

/**
 * 官方 `Interrupt` 的**八个字段**（一手：`@ag-ui/core@1.0.5` 的
 * `type Interrupt`；闸里钉死一份 ⇒ ⇒ 形状快照与它互为印证）。
 */
export const OFFICIAL_INTERRUPT_FIELDS = [
  'subagentRunId',
  'id',
  'reason',
  'message',
  'toolCallId',
  'responseSchema',
  'expiresAt',
  'metadata',
];

/** 官方必填的两个（`id` 是 resume entries 按 id 配对的那把钥匙）。 */
export const OFFICIAL_INTERRUPT_REQUIRED = ['id', 'reason'];

/** 官方 outcome 并集的三个成员（MUST NOT 发明第四个）。 */
export const OFFICIAL_OUTCOME_UNION = [
  'RunFinishedSuccessOutcome',
  'RunFinishedInterruptOutcome',
  'RunFinishedCancelledOutcome',
];

/** 核心六件套：客户端少一个就挂 ⇒ ⇒ 发方必须齐（V5）。 */
export const CORE_EVENT_TYPES = [
  'RUN_STARTED',
  'RUN_FINISHED',
  'RUN_ERROR',
  'TEXT_MESSAGE_START',
  'TEXT_MESSAGE_CONTENT',
  'TEXT_MESSAGE_END',
];

/** 官方一手常量（真相源见文件头）。 */
export const OFFICIAL_TYPE = 'ACTIVITY_SNAPSHOT';
export const OFFICIAL_ACTIVITY_TYPE = 'a2ui-surface';
export const OFFICIAL_ID_PREFIX = 'a2ui-surface-';
export const OFFICIAL_KEYS = ['type', 'messageId', 'activityType', 'content', 'replace'];
export const V1_MESSAGE_KEYS = ['createSurface', 'updateComponents', 'updateDataModel', 'deleteSurface'];

/** 出现次数（纯字符串计数 ⇒ ⇒ 不引正则 ⇒ ⇒ 不用怕反斜杠被吃）。 */
export function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/**
 * **按行取**：有没有一条**可执行行**含这个词。
 *
 * ⚠️ **为什么不能只数全文词元**（2026-11-22 这一刀真撞过）：
 *   第一版 K1 钉的是「文件里有没有 `a2ui-task-card` 这个词」
 *   ⇒ ⇒ 真变异把**那一行断言**删了 ⇒ ⇒ **文件头的注释里还留着那个词**
 *   ⇒ ⇒ 闸照样绿 ⇒ ⇒ **尺子被注释骗了**。
 *   ⇒ ⇒ 通形：**文件级词元量不到「这一行的对不对」**
 *   ⇒ ⇒ 判据要钉**可判的语义单元**（是不是某一条断言行），
 *   **不是**钉「这个字符串在文件里出现过」。
 *
 * ⚠️ **注释行不算** ⇒ ⇒ 否则「注释里写一句『我们断言了 X』」就能骗过它。
 */
export function hasCodeLine(src, needle) {
  if (!src || !needle) return false;
  for (const raw of String(src).split('\n')) {
    const line = raw.trim();
    if (line === '') continue;
    // ⚠️ **注释行**（// 与块注释的 * / 行）不算「可执行行」。
    if (line.startsWith('//') || line.startsWith('*') || line.startsWith('/*')) continue;
    if (line.includes(needle)) return true;
  }
  return false;
}

/**
 * **按行取（两段词必须在同一行）** —— 「肯定那侧」与「那个对象」必须同行。
 *
 * ⚠️ **为什么两段词**（2026-11-22 这一刀真撞过两次）：
 *   ❶ 第一版只数全文词元 ⇒ ⇒ 断言那一行删了，**注释里**还留着那个词
 *      ⇒ ⇒ 闸照样绿 ⇒ ⇒ 于是改成「按行取」。
 *   ❷ 但「按行取」还不够 ⇒ ⇒ 移动端那份里**还有一条否定的断言**
 *      （`expect(find.text('写周报'), findsNothing);`）
 *      ⇒ ⇒ 删掉**肯定**那行、留下**否定**那行 ⇒ ⇒ 闸照样绿。
 *   ⇒ ⇒ 通形：**「这个词出现过」与「这一行断言了它」是两件事**
 *   ⇒ ⇒ 判据要钉**肯定那一侧**（`findsOneWidget` / `toBeTruthy`）
 *   **与**对象**同行**。
 *
 * @param src 源文本
 * @param objectNeedle 那个对象（`a2ui-task-card` / `写周报` …）
 * @param positiveNeedle 肯定那一侧（`toBeTruthy` / `findsOneWidget` …）
 */
export function hasPositiveLine(src, objectNeedle, positiveNeedle) {
  if (!src || !objectNeedle || !positiveNeedle) return false;
  for (const raw of String(src).split('\n')) {
    const line = raw.trim();
    if (line === '') continue;
    if (line.startsWith('//') || line.startsWith('*') || line.startsWith('/*')) continue;
    if (line.includes(objectNeedle) && line.includes(positiveNeedle)) return true;
  }
  return false;
}

/** marker 之后的第一个引号字符串字面量（单引号或双引号都认）。 */
export function stringLiteralAfter(src, marker) {
  const at = src.indexOf(marker);
  if (at < 0) return null;
  const rest = src.slice(at + marker.length);
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (ch !== '"' && ch !== "'") continue;
    const end = rest.indexOf(ch, i + 1);
    if (end < 0) return null;
    return rest.slice(i + 1, end);
  }
  return null;
}

/** marker 之后的 [...] 块（数组字面量）—— 用来钉「已知事件类型」那份名单。 */
export function bracketBlockAfter(src, marker) {
  const at = src.indexOf(marker);
  if (at < 0) return null;
  const open = src.indexOf('[', at + marker.length);
  if (open < 0) return null;
  const close = src.indexOf(']', open + 1);
  if (close < 0) return null;
  return src.slice(open, close + 1);
}

/** 形如大写蛇的标识（AG-UI 事件类型的形态；⚠️ **不设长度下限** —— RAW 只有 3 个字符）。 */
export function isUpperSnake(s) {
  if (typeof s !== 'string' || s.length === 0) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const upper = c >= 65 && c <= 90;
    const digit = c >= 48 && c <= 57;
    const underscore = c === 95;
    if (i === 0) {
      if (!upper) return false;
      continue;
    }
    if (!upper && !digit && !underscore) return false;
  }
  return true;
}

/** 一个 [...] 块里的引号字符串（单引号或双引号都认）。 */
export function quotedStringsIn(block) {
  const out = [];
  if (!block) return out;
  let i = 0;
  while (i < block.length) {
    const ch = block[i];
    if (ch === "'" || ch === '"') {
      const end = block.indexOf(ch, i + 1);
      if (end < 0) break;
      out.push(block.slice(i + 1, end));
      i = end + 1;
      continue;
    }
    i += 1;
  }
  return out;
}

/**
 * 源码里 `"type": "XXX"` 的字面量 —— **只取大写蛇**。
 * ⚠️ 大脑那份源码里 `"type"` 还有别的用法（内容 part 的 "text"/"image"、
 *   outcome 的 "cancelled"）⇒ ⇒ 只认大写蛇 ⇒ ⇒ 那才是事件类型域。
 */
export function eventTypeLiterals(src) {
  const out = [];
  if (!src) return out;
  // ⚠️ **按行扫 ＋ 剥注释** ⇒ ⇒ 注释里写的 `"type": "XXX"` 不算事件类型
  //   （否则一条注释就能把闸搞成假红 ⇒ ⇒ 那是「判据在数注释」的病）。
  let inBlock = false;
  for (const raw of src.split('\n')) {
    let line = raw;
    if (inBlock) {
      const end = line.indexOf('*/');
      if (end < 0) continue;
      inBlock = false;
      line = line.slice(end + 2);
    }
    const blockOpen = line.indexOf('/*');
    if (blockOpen >= 0) {
      const blockClose = line.indexOf('*/', blockOpen + 2);
      if (blockClose < 0) {
        inBlock = true;
        line = line.slice(0, blockOpen);
      } else {
        line = line.slice(0, blockOpen) + ' ' + line.slice(blockClose + 2);
      }
    }
    const comment = line.indexOf('//');
    const at = line.indexOf('"type"');
    if (at < 0) continue;
    if (comment >= 0 && comment < at) continue;
    const colon = line.indexOf(':', at + 6);
    if (colon < 0) continue;
    const q1 = line.indexOf('"', colon + 1);
    if (q1 < 0) continue;
    if (line.slice(colon + 1, q1).trim() !== '') continue;
    const q2 = line.indexOf('"', q1 + 1);
    if (q2 < 0) continue;
    const value = line.slice(q1 + 1, q2);
    if (isUpperSnake(value)) out.push(value);
  }
  return out;
}

/** 一个 Rust 函数体（从 fn name( 到行首的那个 }）。 */
export function rustFnBody(src, name) {
  const at = src.indexOf('fn ' + name + '(');
  if (at < 0) return null;
  const end = src.indexOf(NL + '}', at);
  if (end < 0) return null;
  return src.slice(at, end + 2);
}

/**
 * 源码里每个具名函数的函数体（按「函数头」切，认任何可见性）。
 * ⚠️ **为什么要它**：判据要沿**调用链**追（Paused 臂 → 它调的具名函数）⇒ ⇒
 *   否则「把翻译抽成具名函数」这种**合法重构**会把判据打红（这一刀真撞到过）。
 */
export function functionBodies(src) {
  const header = /\n((?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)\s*\()/g;
  const hits = [];
  let m;
  while ((m = header.exec(src))) hits.push({ name: m[2], start: m.index });
  const out = new Map();
  for (let i = 0; i < hits.length; i++) {
    const start = hits[i].start;
    const end = i + 1 < hits.length ? hits[i + 1].start : src.length;
    out.set(hits[i].name, src.slice(start, end));
  }
  return out;
}

/** 不是函数调用的那些括号（关键字／构造器）—— 别把它们当「被调的函数」。 */
const NOT_A_CALL = new Set([
  'if', 'match', 'while', 'for', 'return', 'Some', 'None', 'Ok', 'Err',
  'format', 'String', 'Vec', 'clone', 'into', 'to_string', 'new', 'push',
  'send', 'await', 'as_str', 'unwrap', 'expect', 'iter', 'map', 'collect',
]);

/**
 * 从 startMarker 切到**下一个** endMarker（match 臂的切段）。
 * ⚠️ 段边界按**语法锚点**切（U+37DC 那一课：按「下一个同名函数」切会把
 *   合法的那处也切进来）—— match 臂的锚是下一枚变体名。
 */
export function segmentBetween(src, startMarker, endMarker) {
  const at = src.indexOf(startMarker);
  if (at < 0) return null;
  const end = src.indexOf(endMarker, at + startMarker.length);
  if (end < 0) return src.slice(at);
  return src.slice(at, end);
}

/** json! 宏里那些 "key": 的键（不引正则 ⇒ ⇒ 逐行剥引号）。 */
export function jsonMacroKeys(body) {
  const keys = [];
  for (const line of body.split(NL)) {
    const t = line.trim();
    if (!t.startsWith('"')) continue;
    const close = t.indexOf('"', 1);
    if (close < 0) continue;
    const key = t.slice(1, close);
    const rest = t.slice(close + 1).trim();
    if (!rest.startsWith(':')) continue;
    keys.push(key);
  }
  return keys;
}

/** 稳定序列化（键排序）⇒ ⇒ 四份副本的一致性不受键序／缩进影响。 */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
}

/** 一批 ops 里的 surfaceId —— **口径照官方**（createSurface ▸ updateComponents ▸ updateDataModel ▸ deleteSurface）。 */
export function surfaceIdOfOps(ops) {
  if (!Array.isArray(ops)) return null;
  for (const op of ops) {
    if (!op || typeof op !== 'object') continue;
    for (const key of V1_MESSAGE_KEYS) {
      const body = op[key];
      if (body && typeof body === 'object' && typeof body.surfaceId === 'string' && body.surfaceId !== '') {
        return body.surfaceId;
      }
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

  const contract = sources.contract;
  const copies = sources.copies || {};
  const encephalonAgui = sources.encephalonAgui || '';
  const encephalonGateway = sources.encephalonGateway || '';
  const encephalonA2ui = sources.encephalonA2ui || '';
  const desktopTypes = sources.desktopTypes || '';
  const desktopActivity = sources.desktopActivity || '';
  const desktopA2uiClient = sources.desktopA2uiClient || '';
  const mobileEvents = sources.mobileEvents || '';
  const mobileActivity = sources.mobileActivity || '';
  const mobileService = sources.mobileService || '';
  const desktopSurfaceJudge = sources.desktopSurfaceJudge || '';
  const mobileSurfaceJudge = sources.mobileSurfaceJudge || '';
  const desktopLiveJudge = sources.desktopLiveJudge || '';

  // W1 —— 契约形状（官方那五个字段，一字不多一字不少）
  if (!contract || typeof contract !== 'object' || Array.isArray(contract)) {
    add('W1', 'fixtures/a2ui/agui_activity_v1.json', '契约读不出来（不是对象）⇒ ⇒ 官方形状没有落地处');
  } else {
    const keys = Object.keys(contract).sort();
    const expect = OFFICIAL_KEYS.slice().sort();
    if (canonicalJson(keys) !== canonicalJson(expect)) {
      add('W1', 'fixtures/a2ui/agui_activity_v1.json',
        '契约的字段集必须逐字是那五个（' + expect.join(' / ') + '）⇒ ⇒ 现在是 ' + keys.join(' / '));
    }
    if (contract.type !== OFFICIAL_TYPE) {
      add('W1', 'fixtures/a2ui/agui_activity_v1.json', 'type 必须是 ' + OFFICIAL_TYPE + ' ⇒ ⇒ 现在是 ' + contract.type);
    }
    if (contract.activityType !== OFFICIAL_ACTIVITY_TYPE) {
      add('W1', 'fixtures/a2ui/agui_activity_v1.json',
        'activityType 必须是 ' + OFFICIAL_ACTIVITY_TYPE + ' ⇒ ⇒ 现在是 ' + contract.activityType);
    }
    if (contract.replace !== true) {
      add('W1', 'fixtures/a2ui/agui_activity_v1.json', 'replace 必须是 true ⇒ ⇒ 现在是 ' + contract.replace);
    }
    if (!Array.isArray(contract.content) || contract.content.length === 0) {
      add('W1', 'fixtures/a2ui/agui_activity_v1.json',
        'content 必须是**非空**的 ops 数组（官方：content 里放 operations 数组）⇒ ⇒ 现在是 ' + JSON.stringify(contract.content));
    } else {
      for (let i = 0; i < contract.content.length; i++) {
        const op = contract.content[i];
        const ok = op && typeof op === 'object' && !Array.isArray(op) &&
          op.version === '1.0' && V1_MESSAGE_KEYS.some((k) => k in op);
        if (!ok) {
          add('W1', 'fixtures/a2ui/agui_activity_v1.json',
            'content[' + i + '] 不是一条 v1.0 的 A2UI 消息（version:"1.0" ＋ 四种消息键之一）');
        }
      }
      const sid = surfaceIdOfOps(contract.content);
      if (sid === null) {
        add('W1', 'fixtures/a2ui/agui_activity_v1.json', 'ops 里读不出 surfaceId ⇒ ⇒ messageId 对不上');
      } else if (contract.messageId !== OFFICIAL_ID_PREFIX + sid) {
        add('W1', 'fixtures/a2ui/agui_activity_v1.json',
          'messageId 必须是 ' + OFFICIAL_ID_PREFIX + sid + '（官方：前缀 ＋ surfaceId）⇒ ⇒ 现在是 ' + contract.messageId);
      }
    }
  }

  // W2 —— 四份副本逐字一致
  const canonical = contract ? canonicalJson(contract) : null;
  const copyLabels = {
    encephalon: 'encephalon/tests/fixtures/agui_activity_v1.json',
    desktop: 'shadow-desktop/src/lib/agui/__tests__/fixtures/agui_activity_v1.json',
    mobile: 'shadow-mobile/test/support/fixtures/agui_activity_v1.json',
  };
  for (const key of ['encephalon', 'desktop', 'mobile']) {
    const copy = copies[key];
    if (!copy) {
      add('W2', copyLabels[key], '副本读不出来 ⇒ ⇒ 对账没有对象');
      continue;
    }
    if (canonicalJson(copy) !== canonical) {
      add('W2', copyLabels[key], '副本与发布的契约**不逐字一致**⇒ ⇒ 有一端拿着旧的形状');
    }
  }

  // W3 —— 三处字面量一致（大脑 / 桌面端 / 移动端）
  const impls = [
    ['encephalon/src/api/shadow/agui.rs', encephalonAgui, 'A2UI_ACTIVITY_TYPE', 'A2UI_ACTIVITY_ID_PREFIX'],
    ['shadow-desktop/src/lib/agui/a2uiActivity.ts', desktopActivity, 'A2UI_ACTIVITY_TYPE', 'A2UI_ACTIVITY_ID_PREFIX'],
    ['shadow-mobile/lib/agui/a2ui_activity.dart', mobileActivity, 'a2uiActivityType', 'a2uiActivityIdPrefix'],
  ];
  for (const row of impls) {
    const file = row[0];
    const src = row[1];
    const typeLiteral = stringLiteralAfter(src, row[2]);
    const prefixLiteral = stringLiteralAfter(src, row[3]);
    if (typeLiteral !== OFFICIAL_ACTIVITY_TYPE) {
      add('W3', file, 'activity 类型名必须是 ' + OFFICIAL_ACTIVITY_TYPE + ' ⇒ ⇒ 现在是 ' + typeLiteral);
    }
    if (prefixLiteral !== OFFICIAL_ID_PREFIX) {
      add('W3', file, 'messageId 前缀必须是 ' + OFFICIAL_ID_PREFIX + ' ⇒ ⇒ 现在是 ' + prefixLiteral);
    }
  }

  // W4 —— 两端认得这个事件类型（认不得 ⇒ ⇒ 面静默消失 ⇒ 失败长得像成功）
  const desktopKnown = bracketBlockAfter(desktopTypes, 'AGUI_KNOWN_EVENT_TYPES');
  if (!desktopKnown || desktopKnown.indexOf("'ACTIVITY_SNAPSHOT'") < 0) {
    add('W4', 'shadow-desktop/src/lib/agui/types.ts',
      '已知事件类型里没有 ACTIVITY_SNAPSHOT ⇒ ⇒ 那条 activity 被当成「不认识」⇒ ⇒ 面静默消失');
  }
  const mobileKnown = bracketBlockAfter(mobileEvents, 'aguiKnownEventTypes');
  if (!mobileKnown || mobileKnown.indexOf("'ACTIVITY_SNAPSHOT'") < 0) {
    add('W4', 'shadow-mobile/lib/agui/agui_events.dart',
      '已知事件类型里没有 ACTIVITY_SNAPSHOT ⇒ ⇒ 那条 activity 被当成「不认识」⇒ ⇒ 面静默消失');
  }

  // W5 —— 大脑产出的 activity 字段**恰为 5 个**
  const body = rustFnBody(encephalonAgui, 'a2ui_activity');
  if (!body) {
    add('W5', 'encephalon/src/api/shadow/agui.rs', '找不到 a2ui_activity 这个产出函数 ⇒ ⇒ 形状无处可钉');
  } else {
    const keys = jsonMacroKeys(body);
    if (canonicalJson(keys.slice().sort()) !== canonicalJson(OFFICIAL_KEYS.slice().sort())) {
      add('W5', 'encephalon/src/api/shadow/agui.rs',
        'activity 的字段必须逐字是那五个（多一个官方 runtime 可能整个拒）⇒ ⇒ 现在是 ' + keys.join(' / '));
    }
  }

  // W6 —— 面只有一份（两条承载共用同一个产出函数）
  if (hits(encephalonGateway, 'a2ui::render_view(') === 0) {
    add('W6', 'encephalon/src/api/a2ui_gateway.rs',
      'A2A 那条路没有共用 a2ui::render_view ⇒ ⇒ 两条承载各画各的 ⇒ ⇒ 面不再逐字同形');
  }
  if (hits(encephalonAgui, 'a2ui::render_view(') === 0) {
    add('W6', 'encephalon/src/api/shadow/agui.rs',
      'AG-UI 那条路没有共用 a2ui::render_view ⇒ ⇒ 两条承载各画各的 ⇒ ⇒ 面不再逐字同形');
  }

  // W7 —— **负控**：A2A 那条路仍在（用户裁决「保留 a2a」）
  if (hits(encephalonGateway, '"/a2a"') === 0) {
    add('W7', 'encephalon/src/api/a2ui_gateway.rs',
      '大脑的 /a2a 路由不见了 ⇒ ⇒ 「保留 a2a」那条用户裁决被悄悄删了');
  }
  if (hits(desktopA2uiClient, '/a2a') === 0) {
    add('W7', 'shadow-desktop/src/lib/a2uiClient.ts',
      '桌面端不再打 /a2a ⇒ ⇒ 旧客户端那条路断了');
  }
  if (hits(mobileService, 'message/stream') === 0) {
    add('W7', 'shadow-mobile/lib/services/a2ui/a2ui_agent_service.dart',
      '移动端不再走 A2A 的 message/stream ⇒ ⇒ 旧客户端那条路断了');
  }

  // W8 —— 版本口径（AG-UI 固定 v1.0；A2A 仍按客户端声明协商）
  if (hits(encephalonAgui, 'A2uiVersion::V1_0') === 0) {
    add('W8', 'encephalon/src/api/shadow/agui.rs',
      'AG-UI 侧的版本必须固定 v1.0（两端客户端都是 v1.0）⇒ ⇒ 现在不是');
  }
  if (hits(encephalonGateway, 'resolve_version') === 0) {
    add('W8', 'encephalon/src/api/a2ui_gateway.rs',
      'A2A 侧必须仍按客户端声明协商版本（resolve_version）⇒ ⇒ 固定 v1.0 会把 v0.8 旧客户端那条路掐断');
  }

  // W9 —— AG-UI 那条路的 view 请求体必须是**官方 part 形状**
  //      ⇒ ⇒ 否则自己的提取器认不出来 ⇒ ⇒ 那块面永远不会出现在流里。
  //
  // ⚠️ **这一条是 2026-11-22 那道真链判据逮出来的**：
  //   大脑造的那个 view 请求体里 part **没带 `kind`** ⇒ ⇒ `a2ui::extract_text`
  //   只认带 kind/type 的 part ⇒ ⇒ 视图认不出来 ⇒ ⇒ **面静默消失**
  //   ⇒ ⇒ 而单元判据与静态闸**全绿** ⇒ ⇒ **失败长得像成功**。
  const viewReqAt = encephalonAgui.indexOf('let view_req');
  if (viewReqAt < 0) {
    add('W9', 'encephalon/src/api/shadow/agui.rs',
      'AG-UI 那条路里找不到 view 请求体的构造 ⇒ ⇒ 这一格判不了（面怎么来的都没钉住）');
  } else {
    const viewReq = encephalonAgui.slice(viewReqAt, viewReqAt + 260);
    if (!/"kind"\s*:\s*"text"/.test(viewReq)) {
      add('W9', 'encephalon/src/api/shadow/agui.rs',
        'view 请求体里的 part 必须带 `kind:"text"`（官方 part 形状）⇒ ⇒ `a2ui::extract_text` 只认带 kind/type 的 part ⇒ ⇒ 视图认不出来 ⇒ ⇒ 那块面永远不出现');
    }
  }

  // W10 —— **不许按关键词猜视图**（2026-12-17 那一刀）
  //
  // ⚠️ **为什么这一格存在**：脑仓 `a2ui::resolve_view` 以前有第三档
  //   「关键词兜底」（文本里有「任务 / task / agent…」就当成「用户要看
  //   哪张面」）⇒ ⇒ 而客户端开 **OpenUI** 时会把官方提示词**拼在用户
  //   消息最前面** ⇒ ⇒ 那段提示词**必然**含 `TaskCard` 与
  //   `AgentStatusIndicator` ⇒ ⇒ **每一轮** OpenUI 都被认成「用户要看
  //   任务板」⇒ ⇒ 界面上多出一张**空**任务板（`Tasks (0)` /
  //   `No tasks yet.`）⇒ ⇒ 用户问的是照片里是什么，界面却在答别的。
  //
  // ⚠️ **认形状不认关键词**：判据看的是 `resolve_view` **函数体里**有没有
  //   「按文本内容匹配」那种调用（`.contains(`）⇒ ⇒ 换个写法（`matches!`
  //   / `find`）也一样会被逮到 ⇒ ⇒ 而**注释里**写一句「任务」**不会**
  //   把闸喂绿（正文里的注释在函数体里，但「形状」那一格认的是调用）。
  //
  // ⚠️ **两条正控**（不许把「视图」整个删掉 ⇒ ⇒ 那会变成「永远不出面」
  //   ＝ 能力没了 ⇒ ⇒ 那是另一种失败，长得像「成功」）：
  //   ① 文本指令那一档（`a2ui:<view>` 前缀）必须还在；
  //   ② metadata 字符串形那一档（`a2uiView`）必须还在。
  const resolveBody = rustFnBody(encephalonA2ui, 'resolve_view');
  if (!resolveBody) {
    add('W10', 'encephalon/src/a2a/a2ui.rs',
      '脑仓那份视图判定读不出来（找不到 `resolve_view` 的函数体）⇒ ⇒ 这一格判不了（不许按关键词猜那一格没钉住）');
  } else {
    if (hits(resolveBody, '.contains(') > 0) {
      add('W10', 'encephalon/src/a2a/a2ui.rs',
        '视图判定里又出现了「按文本内容匹配」的调用 ⇒ ⇒ 关键词兜底那一档回来了 ⇒ ⇒ 客户端注入的协议指令（OpenUI 提示词里必然带 TaskCard / AgentStatusIndicator）会被当成「用户说的话」⇒ ⇒ 每轮 OpenUI 都附一张空任务板');
    }
    if (hits(resolveBody, 'strip_prefix("a2ui:")') === 0) {
      add('W10', 'encephalon/src/a2a/a2ui.rs',
        '文本指令那一档（`a2ui:<view>` 前缀）不见了 ⇒ ⇒ 视图只剩 metadata 一条路 ⇒ ⇒ 手测 / curl 那条路断了');
    }
    if (hits(resolveBody, 'a2uiView') === 0) {
      add('W10', 'encephalon/src/a2a/a2ui.rs',
        'metadata 字符串形那一档（`a2uiView`）不见了 ⇒ ⇒ 显式指名少了一半 ⇒ ⇒ 客户端按那种写法指名时认不出来');
    }
  }

  // ── V 组：上游词表对齐（R4）────────────────────────────────────────
  // ⚠️ **方向是「我们 ⊆ 上游」** ⇒ ⇒ 官方多出来的类型不是缺陷（那只是「我们还没用」）。
  const upstream = sources.upstreamVocab;
  const upstreamTypes = upstream && Array.isArray(upstream.eventTypes) ? upstream.eventTypes : null;
  const upstreamSet = new Set(upstreamTypes || []);

  // V1 —— 快照自洽（它必须能被机器核对 ⇒ ⇒ 不许是手抄的）
  if (!upstream || typeof upstream !== 'object') {
    add('V1', UPSTREAM_SNAPSHOT_REL, '上游词表快照读不出来（不是对象）⇒ ⇒ 「我们 ⊆ 上游」无从判');
  } else {
    if (!upstream.package || !upstream.version) {
      add('V1', UPSTREAM_SNAPSHOT_REL, '快照缺 package/version ⇒ ⇒ 钉的是哪一版说不清');
    }
    const src = upstream.source || {};
    if (!src.kind || !src.tarballShasum || !src.file) {
      add('V1', UPSTREAM_SNAPSHOT_REL,
        '快照缺取证元数据（kind／tarballShasum／file）⇒ ⇒ 「这是从上游取的」没有凭据');
    }
    if (!upstreamTypes || upstreamTypes.length === 0) {
      add('V1', UPSTREAM_SNAPSHOT_REL, '快照的词表是空的 ⇒ ⇒ 「我们 ⊆ 上游」会恒成立');
    } else {
      const bad = upstreamTypes.filter((t) => !isUpperSnake(t));
      if (bad.length) {
        add('V1', UPSTREAM_SNAPSHOT_REL,
          '快照里有不是大写蛇的项（' + bad.join(', ') + '）⇒ ⇒ 抄错了（或抽取时漏了长度下限）');
      }
    }
  }

  const desktopNames = quotedStringsIn(bracketBlockAfter(desktopTypes, 'AGUI_KNOWN_EVENT_TYPES'));
  const mobileNames = quotedStringsIn(bracketBlockAfter(mobileEvents, 'aguiKnownEventTypes'));
  const encephalonNames = eventTypeLiterals(encephalonAgui);

  if (upstreamTypes) {
    const subset = (rule, file, names) => {
      const bad = names.filter((n) => !upstreamSet.has(n));
      if (bad.length) {
        add(rule, file, '这些事件类型不在上游词表里（' + bad.join(', ') +
          '）⇒ ⇒ 官方 runtime 可能整条不认 ⇒ ⇒ 面静默消失');
      }
    };
    subset('V2', 'shadow-desktop/src/lib/agui/types.ts', desktopNames);
    subset('V3', 'shadow-mobile/lib/agui/agui_events.dart', mobileNames);
    subset('V4', 'encephalon/src/api/shadow/agui.rs', encephalonNames);
  }

  // V5 —— 核心六件套：发方必须齐（客户端少一个就挂）
  const missingCore = CORE_EVENT_TYPES.filter((c) => !encephalonNames.includes(c));
  if (missingCore.length) {
    add('V5', 'encephalon/src/api/shadow/agui.rs',
      '发方缺核心事件类型（' + missingCore.join(', ') + '）⇒ ⇒ 客户端会挂');
  }

  // ── I 组：暂停那一族的线上形状（R4 剩余 ＋ R2❹❻）────────────────────
  // 官方口径：resume entries **按 id 配对** ⇒ ⇒ 线上的 `Interrupt.id`
  // 必须是引擎填的那一枚（现编 ⇒ ⇒ 配不上对 ⇒ ⇒ 暂停长得像「能续跑」）。
  const shapes = sources.upstreamShapes;
  const clientSrc = sources.encephalonClient || '';
  const busEventSrc = sources.synapseStreamEvent || '';
  const busAgentSrc = sources.synapseWorkflowAgent || '';
  // J 组的新源（大脑的请求面 ＋ driver ＋ synapse 的引擎面 ＋ agent 面）
  const resumeSrc = sources.encephalonResume || '';
  const driverSrc = sources.encephalonDriver || '';
  const engineSrc = sources.synapseEngine || '';
  const agentInfoSrc = sources.synapseAgentInfo || '';

  // I1 —— 形状快照自洽（快照是脚本产物 ⇒ 它必须对死闸里钉的官方那份）
  if (!shapes || typeof shapes !== 'object') {
    add('I1', INTERRUPT_SNAPSHOT_REL, '形状快照读不出来（不是对象）⇒ ⇒ 暂停那一族无从判');
  } else {
    if (!shapes.package || !shapes.version) {
      add('I1', INTERRUPT_SNAPSHOT_REL, '快照缺 package/version ⇒ ⇒ 钉的是哪一版说不清');
    }
    const src = shapes.source || {};
    if (!src.kind || !src.tarballShasum || !src.declarationFile || !Array.isArray(src.declarations)) {
      add('I1', INTERRUPT_SNAPSHOT_REL,
        '快照缺取证元数据（kind／tarballShasum／declarationFile／declarations）⇒ ⇒ 「从上游取的」没有凭据');
    }
    const fields = shapes.interrupt && Array.isArray(shapes.interrupt.fields) ? shapes.interrupt.fields : null;
    if (!fields || canonicalJson(fields.slice().sort()) !== canonicalJson(OFFICIAL_INTERRUPT_FIELDS.slice().sort())) {
      add('I1', INTERRUPT_SNAPSHOT_REL,
        'Interrupt 字段集与官方八字段对不上（闸里钉的那份：' + OFFICIAL_INTERRUPT_FIELDS.join(' / ') + '）');
    } else {
      const req = Array.isArray(shapes.interrupt.required) ? shapes.interrupt.required : [];
      for (const r of OFFICIAL_INTERRUPT_REQUIRED) {
        if (!req.includes(r)) add('I1', INTERRUPT_SNAPSHOT_REL, 'required 缺 ' + r + '（官方必填）');
      }
      for (const r of req) {
        if (!OFFICIAL_INTERRUPT_FIELDS.includes(r)) add('I1', INTERRUPT_SNAPSHOT_REL, 'required 里有不在字段集里的：' + r);
      }
    }
    const outcomes = shapes.outcomes;
    if (!outcomes || typeof outcomes !== 'object') {
      add('I1', INTERRUPT_SNAPSHOT_REL, 'outcomes 段缺失 ⇒ ⇒ 三个 outcome 的形状没钉住');
    } else {
      for (const key of ['success', 'interrupt', 'cancelled']) {
        const o = outcomes[key];
        if (!o || typeof o !== 'object' || o.discriminator !== key) {
          add('I1', INTERRUPT_SNAPSHOT_REL, 'outcome「' + key + '」缺失或判别字面量不是 "' + key + '"');
        }
      }
      const union = Array.isArray(outcomes.union) ? outcomes.union : [];
      if (canonicalJson(union.slice().sort()) !== canonicalJson(OFFICIAL_OUTCOME_UNION.slice().sort())) {
        add('I1', INTERRUPT_SNAPSHOT_REL, 'outcome 并集与官方三个成员对不上（' + union.join(' / ') + '）');
      }
    }
  }

  // I2 —— 大脑的暂停 outcome 是官方形状（挂在 RUN_FINISHED 上，不是独立事件）
  if (hits(encephalonAgui, '"type": "interrupt"') === 0) {
    add('I2', 'encephalon/src/api/shadow/agui.rs',
      'RUN_FINISHED 上没有官方的 interrupt outcome ⇒ ⇒ 暂停要么被当错误（RUN_ERROR）要么被当成功（缺 outcome 即 success）');
  }
  if (hits(encephalonAgui, '"interrupts":') === 0) {
    add('I2', 'encephalon/src/api/shadow/agui.rs',
      'outcome 里没有 interrupts 数组 ⇒ ⇒ 官方说「an interrupt outcome with nothing to answer」不算合规');
  }
  if (hits(encephalonAgui, 'agui_interrupt') === 0) {
    add('I2', 'encephalon/src/api/shadow/agui.rs',
      'Interrupt 没有唯一的产地（agui_interrupt）⇒ ⇒ 多处各编各的 ⇒ ⇒ 形状迟早漂');
  }

  // I3 —— 大脑线上的 Interrupt 字段 ⊆ 官方八字段（id/reason 必须在场）
  const interruptFn = rustFnBody(encephalonAgui, 'agui_interrupt');
  if (!interruptFn) {
    add('I3', 'encephalon/src/api/shadow/agui.rs', 'agui_interrupt 函数不见了 ⇒ ⇒ 线上形状没有产地可判');
  } else {
    const keys = jsonMacroKeys(interruptFn);
    for (const need of OFFICIAL_INTERRUPT_REQUIRED) {
      if (!keys.includes(need)) add('I3', 'encephalon/src/api/shadow/agui.rs', 'Interrupt 缺官方必填字段 ' + need);
    }
    const invented = keys.filter((k) => !OFFICIAL_INTERRUPT_FIELDS.includes(k));
    if (invented.length) {
      add('I3', 'encephalon/src/api/shadow/agui.rs',
        '线上塞了官方没有的字段（' + invented.join(', ') + '）⇒ ⇒ 官方 runtime 可能整个拒 ⇒ ⇒ 面静默消失');
    }
  }

  // I4 —— 引擎的 interruptId 逐字到线上（**不许现编**）
  //
  // ⚠️ **判据的形状（这一刀自己撞出来的，两次）**：❶ 第一版判「`AgentStreamEvent::Paused`
  //   那一段」⇒ ⇒ 而把翻译抽成**具名函数**（探针要与真实现共用同一份 ⇒ ⇒
  //   不许复刻）之后 ⇒ ⇒ 那一段里就**没有** `interrupt_id` 了 ⇒ ⇒ 判据
  //   **当场把重构判红** ⇒ ⇒ 好现象（重构不该悄悄绕过判据）。❷ 第二版按
  //   「下一个函数」切 ⇒ ⇒ 而**合法的那条兜底臂**（裸 `Interrupted` ⇒ ⇒
  //   现编 UUID 是对的〔旧对端没有官方 id〕）与 Paused 臂**同在一个函数**
  //   ⇒ ⇒ 被误伤。
  // ⇒ ⇒ 正解＝**沿调用链追**：Paused 臂 ＋ 它调的具名函数 ⇒ ⇒ 「抄 id」
  //   与「现编 UUID」判在**同一处**，而兜底臂**不在链上** ⇒ ⇒ 合法重构
  //   不误伤、非法现编仍被逮住。
  if (hits(clientSrc, 'AgentStreamEvent::Paused') === 0) {
    add('I4', 'encephalon/src/a2a/client.rs',
      '对端的暂停没有走 Paused 那条臂 ⇒ ⇒ 引擎的 interruptId 到不了线上 ⇒ ⇒ resume 配不上对');
  } else {
    const arm = segmentBetween(clientSrc, 'AgentStreamEvent::Paused', 'AgentStreamEvent::') || '';
    const bodies = functionBodies(clientSrc);
    // 链＝那条臂 ＋ 臂里**调用到**的具名函数（它们各自的名字在 bodies 里）。
    let chain = arm;
    const callRe = /([a-z_][A-Za-z0-9_]*)\s*\(/g;
    let cm;
    while ((cm = callRe.exec(arm))) {
      const name = cm[1];
      if (NOT_A_CALL.has(name)) continue;
      const body = bodies.get(name);
      if (body) chain += '\n' + body;
    }
    if (chain.indexOf('interrupt_id') < 0) {
      add('I4', 'encephalon/src/a2a/client.rs',
        'Paused 那条实现链没有把 request.interrupt_id 抄进线上 id ⇒ ⇒ 客户端拿到的 id 对不回引擎');
    }
    // 负控：**这条链上**不许现编 UUID（兜底臂不在链上 ⇒ ⇒ 不会被误伤）。
    if (chain.indexOf('Uuid::new_v4') >= 0) {
      add('I4', 'encephalon/src/a2a/client.rs',
        'Paused 那条实现链现编了一枚 UUID ⇒ ⇒ 线上的 id 不是引擎那枚（裸 Interrupted 的兜底臂除外——那一版没有官方 id）');
    }
  }

  // ── 本闸量的是**哪一面**（2026-12-09 补的指路注释；判据一个字没动）────────────
  // ⚠️ **本闸只判「桥接面」（1.x ↔ 2.0）** —— I5／J3／J4 量的都是**桥接面**：总线的暂停事件、暂停载荷、
  //   引擎按 id 配对续跑、`ResumeInfo` 带 id ⇒ ⇒ 这些路径**仍在** master ⇒ ⇒ **本闸没红是正常的**。
  // ⚠️ **「退役族不许回来」那一格不归本闸** —— 它由**两道别的闸**判：
  //   ① **synapse** `tests/adk2_compat_surface.rs` 的 **P4 格**（剥注释判**代码形状**：退役的类型名不许再被
  //      `adk` 导出、退役的模块名不许再被挂回 `compose`、不许再挂 `multiagent`；负控＝新面必须仍在）；
  //   ② **父仓** `scripts/check-adk2-official-names.mjs` 的 **N17**（把 synapse 的 `src` ∪ `tests` 剥注释后
  //      搜退役族**名字面量** ⇒ ⇒ 名字重新出现 ＝ 旧面回归；退出码 1 是阻断级）。
  // ⇒ ⇒ **三道闸各管一面，合起来才是「ADK 2.0 兼容面」的完整读数**；本闸管的是其中**一面**。
  // ⚠️ **不许靠放宽本闸的判据来让别的面变绿** —— 各面各由各自的闸负责。
  // 文档：父仓 `docs/superpowers/architecture/2026-11-18-adk2-protocol-compat-assessment.md` §8。
  // ──────────────────────────────────────────────────────────────────────────

  // I5 —— 1.x 总线上必须有暂停事件（官方 RequestInput 原样上车）
  if (hits(busEventSrc, 'Paused') === 0 || hits(busEventSrc, 'request: RequestInput') === 0) {
    add('I5', 'synapse/src/adk/stream/event.rs',
      '1.x 总线上没有带载荷的暂停事件 ⇒ ⇒ 引擎填的 interruptId 在总线这一层就被丢掉');
  }
  const termSeg = rustFnBody(busEventSrc, 'is_terminal');
  if (!termSeg || termSeg.indexOf('Paused') < 0) {
    add('I5', 'synapse/src/adk/stream/event.rs',
      'is_terminal 没把 Paused 当终态 ⇒ ⇒ 消费者读下去会把「停」读成「还在跑」');
  }
  if (hits(busAgentSrc, 'AgentStreamEvent::Paused') === 0) {
    add('I5', 'synapse/src/adk/workflow/agent.rs',
      '工作流 agent 的流上没有发 Paused ⇒ ⇒ 暂停还是只能表达成错误');
  }
  if (hits(busAgentSrc, 'error: AgentError::Interrupted') > 0) {
    add('I5', 'synapse/src/adk/workflow/agent.rs',
      '裸 `Interrupted` 的旧路还在流上（载荷全丢 ⇒ ⇒ 协议面只能现编 id）');
  }

  // ── J 组：回答要**按 id 配对**（官方 `resume` 那一栏）──────────────────
  //
  // 官方一手（`@ag-ui/core@1.0.5`）：`RunAgentInput.resume?: ResumeEntry[]`
  // ＝ *「Answers to the interrupts that ended a previous run, when this run
  // continues from one.」*；`ResumeEntry.interruptId` ＝ *「The interrupt
  // being answered.」*⇒ ⇒ **id 是配对的钥匙**。
  // 官方引擎那一侧（`google/adk-go` `workflow/state.go`）：
  // `NodeState.ResumedInputs` ＝ *「accumulates response payloads … **keyed
  // by its InterruptID**」*⇒ ⇒ 节点侧 `ctx.ResumedInput(req.InterruptID)`
  // ＝ **按 id 取**。
  //
  // ⚠️ **这一族量的是「回答有没有配上对」** —— 以前：大脑**没有** `resume`
  //   那一栏 ⇒ ⇒ serde **静默忽略** ⇒ ⇒ 客户端按官方形状带来的回答**整段
  //   被丢掉**；而引擎的 `resume()` **完全不看 id** ⇒ ⇒ 答一枚**别的**提问
  //   也会照跑 ⇒ ⇒ **「暂停长得像能续跑，其实配不回对」**。

  // J1 —— 官方 `resume` 那一栏必须在大脑的请求面**在场**
  if (hits(resumeSrc, 'pub(super) resume:') === 0 && hits(resumeSrc, 'pub resume:') === 0) {
    add('J1', 'encephalon/src/api/shadow/agui.rs',
      '官方 `RunAgentInput.resume` 那一栏不在请求面里 ⇒ ⇒ serde 默认**静默忽略** ⇒ ⇒ 客户端按官方形状带来的回答**整段被丢掉**');
  }
  // J1 的第二半：那一栏的四字段（官方 `ResumeEntry`）
  for (const field of ['interrupt_id', 'status', 'payload']) {
    if (hits(resumeSrc, field) === 0) {
      add('J1', 'encephalon/src/api/shadow/agui.rs',
        '官方 `ResumeEntry` 的字段「' + field + '」不在 ⇒ ⇒ 那一栏的形状没对齐');
    }
  }

  // J2 —— **不许把 resume 的 payload 混进 user text**（官方那是两栏）
  if (hits(resumeSrc, 'has_resume') === 0) {
    add('J2', 'encephalon/src/api/shadow/agui.rs',
      '「只有 resume、没有 user message」那一轮仍被当硬错 ⇒ ⇒ **官方形状的 resume 那一轮会被拒掉**（官方 `messages` 可为空数组）');
  }

  // J3 —— **引擎必须按 id 配对**（官方 `ctx.ResumedInput(id)` 那一族）
  if (hits(engineSrc, 'resume_answering') === 0) {
    add('J3', 'synapse/src/adk/workflow/engine.rs',
      '引擎没有「按 id 配对」的续跑入口 ⇒ ⇒ 回答一枚**别的**提问也会照跑 ⇒ ⇒ 「跑得像成功、其实答的不是那一次」');
  }
  if (hits(engineSrc, 'InterruptIdMismatch') === 0) {
    add('J3', 'synapse/src/adk/workflow/engine.rs',
      '配不上 id 时没有专门的错 ⇒ ⇒ 要么默默跑（假装答对了）要么报一个泛错（看不出是 id 的问题）');
  }

  // J4 —— **agent 那张嘴**也要带 id（`ResumeInfo`）
  if (hits(agentInfoSrc, 'interrupt_id') === 0) {
    add('J4', 'synapse/src/adk/agent/mod.rs',
      '`ResumeInfo` 没有 interrupt id ⇒ ⇒ agent 那张嘴**没法说清在回答哪一次** ⇒ ⇒ 那枚 id 到不了引擎');
  }

  // J5 —— **不许把 resume 静默丢掉**（大脑 driver 那侧要接住它）
  //
  // ⚠️ **判的是「那一栏（字段声明）在场」**，不是「这个词出现过」———
  //   第一版数「出现次数 > 0」⇒ ⇒ 变异删掉**字段声明**后，同一个词还在
  //   另一处（`let resume_answers = …`）⇒ ⇒ 判据照样绿 ⇒ ⇒ 自检当场红
  //   ⇒ ⇒ 这正是「判存在性」与「判那一位」的区别。
  if (hits(driverSrc, 'pub(super) resume_answers:') === 0) {
    add('J5', 'encephalon/src/api/shadow.rs',
      '大脑 driver 没有接住 `resume` ⇒ ⇒ 那一栏被收了又扔了 ⇒ ⇒ 「收下但不生效」比「没收」更难查');
  }


  // ── K 组：「用户看得见」那一格（2026-11-22 这一刀加）────────────────
  //
  // ⚠️ **为什么要有这一组**：第三刀钉死了「大脑真吐面」（真 HTTP ＋ 真 SSE）
  // ⇒ ⇒ 但那格量的是「**大脑真的吐了面**」⇒ ⇒ **不是**「客户端画出来了」
  // ⇒ ⇒ 客户端那一向一直只有**夹具级**证据 ⇒ ⇒ 「用户看得见」没人钉。
  // ⇒ ⇒ 而用户的裁决是「**agui 主要是对用户**」⇒ ⇒ 这一格才是承重的那一格。
  //
  // ⚠️ **静态层与真链层的分工**：真链判据量「走到了没有」，静态闸量「改坏了没有」
  // ⇒ ⇒ 两条缺一不可 ⇒ ⇒ 这里钉的是「**那两条判据还在、而且真的钉到了那一格**」。
  //
  // ⚠️ **为什么不能只钉「文件在」**：文件在 ≠ 判据钉到了那一格 ⇒ ⇒
  //   一次改名就能骗过它 ⇒ ⇒ 所以每条都额外钉**判据里的实质动作**。

  // K1 —— 桌面端那条判据在，**且真的断言了 DOM**（不是只到「ops 非空」）
  if (!desktopSurfaceJudge) {
    add('K1', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiSurface.test.tsx',
      '桌面端没有「用户看得见」那一格的判据 ⇒ ⇒ 「大脑吐了面」与「用户看见面」之间那一跳没人钉 ⇒ ⇒ 失败会长得像成功');
  } else {
    if (!hasPositiveLine(desktopSurfaceJudge, 'a2ui-task-card', 'toBeTruthy')) {
      add('K1', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiSurface.test.tsx',
        '桌面端判据里没有断言那张**任务卡**真的画出来了 ⇒ ⇒ 官方 SDK 把不认识的面降级成占位时（面出来了、卡片是空的）这一格照样绿');
    }
    if (!hasCodeLine(desktopSurfaceJudge, 'a2ui-unknown-component')) {
      add('K1', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiSurface.test.tsx',
        '桌面端判据里没有**不许降级成占位**那一条 ⇒ ⇒ 「面出来了、卡片是空的」不会被逮到');
    }
  }

  // K2 —— 桌面端那条判据**真的喂官方 SDK**（不许自己写一套解析冒充）
  if (desktopSurfaceJudge && !hasCodeLine(desktopSurfaceJudge, 'surfaceFromMessages')) {
    add('K2', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiSurface.test.tsx',
      '桌面端判据没有把 ops 喂给**官方 SDK**（surfaceFromMessages）⇒ ⇒ 「面建不建得出」这一格没被官方那一版量到 ⇒ ⇒ 协议漂了没人知道');
  }

  // K3 —— 移动端那条判据在，**且真的断言了 widget 树**（不是只到「surface id 在名单里」）
  if (!mobileSurfaceJudge) {
    add('K3', 'shadow-mobile/test/widget/agui_a2ui_surface_test.dart',
      '移动端没有「用户看得见」那一格的判据 ⇒ ⇒ 手机上那一跳没人钉 ⇒ ⇒ 「面静默消失」在真机上会长得像成功');
  } else {
    if (!hasPositiveLine(mobileSurfaceJudge, "find.text('写周报')", 'findsOneWidget')) {
      add('K3', 'shadow-mobile/test/widget/agui_a2ui_surface_test.dart',
        '移动端判据里没有断言那张**任务卡**真的画出来了 ⇒ ⇒ 官方 SDK 降级成占位时（面出来了、卡片是空的）这一格照样绿');
    }
    if (!hasCodeLine(mobileSurfaceJudge, 'find.byType(A2uiSurface)')) {
      add('K3', 'shadow-mobile/test/widget/agui_a2ui_surface_test.dart',
        '移动端判据里没有断言**官方渲染器**（A2uiSurface）真的在 ⇒ ⇒ 界面画的到底是不是官方那一版，没人在看');
    }
  }

  // K4 —— 移动端那条判据**真的喂官方 SDK**（不许自己写一套解析冒充）
  if (mobileSurfaceJudge && !hasCodeLine(mobileSurfaceJudge, 'ingestA2uiOps')) {
    add('K4', 'shadow-mobile/test/widget/agui_a2ui_surface_test.dart',
      '移动端判据没有把 ops 喂进**官方 processor**（ingestA2uiOps）⇒ ⇒ 「面建不建得出」这一格没被官方那一版量到 ⇒ ⇒ 协议漂了没人知道');
  }


  // L 组 —— 活体那一格（大脑真吐面 ⇒ 真客户端 ⇒ 真 DOM）
  //
  // ⚠️ **静态层与真链层的分工**：这一组量的是「**那条活体判据还在、而且真的
  // 钉到了那一格**」⇒ ⇒ 真链那一格由它自己跑（默认跳过 ⇒ ⇒ 手动跑）
  // ⇒ ⇒ 静态闸的职责是「**别把它悄悄降级成夹具级**」。
  if (!desktopLiveJudge) {
    add('L1', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiLive.test.tsx',
      '桌面端没有「真的大脑 ⇒ 真客户端 ⇒ 真 DOM」那一格的活体判据 ⇒ ⇒ 大脑吐的面与客户端画的面从没在同一个进程里对过账 ⇒ ⇒ 「面静默消失」在真机上会长得像成功');
  } else {
    if (!hasPositiveLine(desktopLiveJudge, 'a2ui-task-card', 'toBeTruthy')) {
      add('L1', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiLive.test.tsx',
        '活体判据里没有断言那张**任务卡**真的画出来了 ⇒ ⇒ 官方 SDK 把不认识的面降级成占位时（面出来了、卡片是空的）这一格照样绿');
    }
    if (!hasCodeLine(desktopLiveJudge, 'a2ui-unknown-component')) {
      add('L1', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiLive.test.tsx',
        '活体判据里没有**不许降级成占位**那一条 ⇒ ⇒ 「面出来了、卡片是空的」不会被逮到');
    }
  }

  // L2 —— 它**真的打真的大脑**（不许拿假 fetch 冒充一台活脑）
  if (desktopLiveJudge) {
    if (!hasCodeLine(desktopLiveJudge, 'AGUI_LIVE_URL')) {
      add('L2', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiLive.test.tsx',
        '活体判据没有读 **AGUI_LIVE_URL** ⇒ ⇒ 它打的那台大脑不是「活的」⇒ ⇒ 活体那一格名存实亡');
    }
    if (!hasCodeLine(desktopLiveJudge, 'streamTurn')) {
      add('L2', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiLive.test.tsx',
        '活体判据没有走**真流**（streamTurn）⇒ ⇒ 它没在消费大脑真的吐出来的 SSE ⇒ ⇒ 「面到不到客户端」没被量到');
    }
    if (hasCodeLine(desktopLiveJudge, 'fetchImpl')) {
      add('L2', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiLive.test.tsx',
        '活体判据里塞了**假 fetch**（fetchImpl）⇒ ⇒ 它对着自己造的字节测自己 ⇒ ⇒ **零校验力**（自造形状那一族的老毛病）');
    }
  }

  // L3 —— 它**默认跳过**（大脑没起 ⇒ 不许变成一条红 ⇒ ⇒ 否则会被加白 ⇒ ⇒ 那一格就永久死了）
  if (desktopLiveJudge && !hasCodeLine(desktopLiveJudge, 'skipIf(!live)')) {
    add('L3', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiLive.test.tsx',
      '活体判据**没有默认跳过** ⇒ ⇒ 「大脑没起」会变成一条红 ⇒ ⇒ 于是它会被加白 ⇒ ⇒ 那一格就永久死了');
  }

  // L4 —— 它**逐字对账**（真产出的面 vs 仓里那份发布的契约）
  if (desktopLiveJudge) {
    if (!hasCodeLine(desktopLiveJudge, 'agui_activity_v1.json')) {
      add('L4', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiLive.test.tsx',
        '活体判据**没有读仓里那份发布的契约**（agui_activity_v1.json）⇒ ⇒ 真进程产出的面与发布契约不许对账 ⇒ ⇒ 漂了没人知道');
    }
    if (!hasPositiveLine(desktopLiveJudge, 'toEqual', 'strip(')) {
      add('L4', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiLive.test.tsx',
        '活体判据**没有逐字比对**那张卡（toEqual）⇒ ⇒ 「形状对、内容错」这一族不会被逮到');
    }
  }

  return findings;
}

/** 读不到的源 ⇒ ⇒ 退出码 2（**判不了**，不是「没问题」）。 */
function readSource(label, path, isJson) {
  if (!existsSync(path)) return { missing: label };
  const raw = readFileSync(path, 'utf8');
  if (!isJson) return { text: raw };
  try {
    return { json: JSON.parse(raw) };
  } catch (error) {
    return { missing: label + '（不是合法 JSON：' + error.message + '）' };
  }
}

function main() {
  const end = sibling(REPO_ROOT, 'encephalon');
  const syn = sibling(REPO_ROOT, 'synapse');
  const reads = [
    ['contract', 'fixtures/a2ui/agui_activity_v1.json', join(REPO_ROOT, 'fixtures', 'a2ui', 'agui_activity_v1.json'), true],
    ['copyEncephalon', 'encephalon/tests/fixtures/agui_activity_v1.json', join(end, 'tests', 'fixtures', 'agui_activity_v1.json'), true],
    ['copyDesktop', 'shadow-desktop/src/lib/agui/__tests__/fixtures/agui_activity_v1.json', join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'agui', '__tests__', 'fixtures', 'agui_activity_v1.json'), true],
    ['copyMobile', 'shadow-mobile/test/support/fixtures/agui_activity_v1.json', join(REPO_ROOT, 'shadow-mobile', 'test', 'support', 'fixtures', 'agui_activity_v1.json'), true],
    ['encephalonAgui', 'encephalon/src/api/shadow/agui.rs', join(end, 'src', 'api', 'shadow', 'agui.rs'), false],
    ['encephalonGateway', 'encephalon/src/api/a2ui_gateway.rs', join(end, 'src', 'api', 'a2ui_gateway.rs'), false],
    ['encephalonA2ui', 'encephalon/src/a2a/a2ui.rs', join(end, 'src', 'a2a', 'a2ui.rs'), false],
    ['encephalonClient', 'encephalon/src/a2a/client.rs', join(end, 'src', 'a2a', 'client.rs'), false],
    ['encephalonResume', 'encephalon/src/api/shadow/agui.rs', join(end, 'src', 'api', 'shadow', 'agui.rs'), false],
    ['encephalonDriver', 'encephalon/src/api/shadow.rs', join(end, 'src', 'api', 'shadow.rs'), false],
    ['synapseStreamEvent', 'synapse/src/adk/stream/event.rs', join(syn, 'src', 'adk', 'stream', 'event.rs'), false],
    ['synapseWorkflowAgent', 'synapse/src/adk/workflow/agent.rs', join(syn, 'src', 'adk', 'workflow', 'agent.rs'), false],
    ['synapseEngine', 'synapse/src/adk/workflow/engine.rs', join(syn, 'src', 'adk', 'workflow', 'engine.rs'), false],
    ['synapseAgentInfo', 'synapse/src/adk/agent/mod.rs', join(syn, 'src', 'adk', 'agent', 'mod.rs'), false],
    ['desktopTypes', 'shadow-desktop/src/lib/agui/types.ts', join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'agui', 'types.ts'), false],
    ['desktopActivity', 'shadow-desktop/src/lib/agui/a2uiActivity.ts', join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'agui', 'a2uiActivity.ts'), false],
    ['desktopA2uiClient', 'shadow-desktop/src/lib/a2uiClient.ts', join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'a2uiClient.ts'), false],
    ['mobileEvents', 'shadow-mobile/lib/agui/agui_events.dart', join(REPO_ROOT, 'shadow-mobile', 'lib', 'agui', 'agui_events.dart'), false],
    ['mobileActivity', 'shadow-mobile/lib/agui/a2ui_activity.dart', join(REPO_ROOT, 'shadow-mobile', 'lib', 'agui', 'a2ui_activity.dart'), false],
    ['mobileService', 'shadow-mobile/lib/services/a2ui/a2ui_agent_service.dart', join(REPO_ROOT, 'shadow-mobile', 'lib', 'services', 'a2ui', 'a2ui_agent_service.dart'), false],
    ['desktopSurfaceJudge', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiSurface.test.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'agui', '__tests__', 'aguiA2uiSurface.test.tsx'), false],
    ['mobileSurfaceJudge', 'shadow-mobile/test/widget/agui_a2ui_surface_test.dart', join(REPO_ROOT, 'shadow-mobile', 'test', 'widget', 'agui_a2ui_surface_test.dart'), false],
    ['desktopLiveJudge', 'shadow-desktop/src/lib/agui/__tests__/aguiA2uiLive.test.tsx', join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'agui', '__tests__', 'aguiA2uiLive.test.tsx'), false],
    ['upstreamVocab', UPSTREAM_SNAPSHOT_REL, join(REPO_ROOT, 'fixtures', 'a2ui', 'agui_upstream_event_types.json'), true],
    ['upstreamShapes', INTERRUPT_SNAPSHOT_REL, join(REPO_ROOT, 'fixtures', 'a2ui', 'agui_upstream_interrupt_shapes.json'), true],
  ];

  const missing = [];
  const sources = { copies: {} };
  for (const row of reads) {
    const key = row[0];
    const label = row[1];
    const got = readSource(label, row[2], row[3]);
    if (got.missing) {
      missing.push(got.missing);
      continue;
    }
    if (row[3]) {
      if (key === 'contract') sources.contract = got.json;
      else if (key === 'upstreamVocab') sources.upstreamVocab = got.json;
      else if (key === 'upstreamShapes') sources.upstreamShapes = got.json;
      else sources.copies[key.replace('copy', '').toLowerCase()] = got.json;
    } else {
      sources[key] = got.text;
    }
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
    console.log('✅ AG-UI 承载 A2UI 的 wire 形状：' + passed + '/' + RULE_COUNT + ' 条判据全过');
    console.log('   · 官方五字段 ＋ 四份副本逐字一致 ＋ 三处字面量一致');
    console.log('   · 两端认得 ACTIVITY_SNAPSHOT ＋ 大脑字段恰为 5 ＋ 面只有一份');
    console.log('   · 负控：A2A 那条路仍在 ＋ 版本口径（AG-UI 固定 v1.0／A2A 仍协商）');
    console.log('   · 上游词表对齐（@ag-ui/core@' + (sources.upstreamVocab.version || '?') +
      '）：三端 ⊆ 上游 ＋ 核心六件套齐');
    console.log('   · 暂停那一族（@ag-ui/core@' + (sources.upstreamShapes.version || '?') +
      '）：outcome 形状官方 ＋ Interrupt ⊆ 八字段 ＋ 引擎 interruptId 逐字到线上 ＋ 总线上有暂停事件');
    console.log('   · 「用户看得见」那一格：两端都真的喂官方 SDK ＋ 都真的断言那张任务卡画出来了');
    process.exit(0);
  }
  console.error('❌ AG-UI 承载 A2UI 的 wire 形状：' + passed + '/' + RULE_COUNT + ' 条判据全过');
  for (const f of findings) {
    console.error('   · [' + f.rule + '] ' + f.file + ' ⇒ ⇒ ' + f.detail);
  }
  process.exit(1);
}

/** 自检：合成夹具 ⇒ ⇒ 八种形状各一（合规 ＋ 七种坏法）。 */
function selfTest() {
  const good = {
    contract: {
      type: OFFICIAL_TYPE,
      messageId: OFFICIAL_ID_PREFIX + 'shadow.tasks',
      activityType: OFFICIAL_ACTIVITY_TYPE,
      content: [{ version: '1.0', createSurface: { surfaceId: 'shadow.tasks' } }],
      replace: true,
    },
    copies: {
      encephalon: {
        type: OFFICIAL_TYPE,
        messageId: OFFICIAL_ID_PREFIX + 'shadow.tasks',
        activityType: OFFICIAL_ACTIVITY_TYPE,
        content: [{ version: '1.0', createSurface: { surfaceId: 'shadow.tasks' } }],
        replace: true,
      },
      desktop: {
        type: OFFICIAL_TYPE,
        messageId: OFFICIAL_ID_PREFIX + 'shadow.tasks',
        activityType: OFFICIAL_ACTIVITY_TYPE,
        content: [{ version: '1.0', createSurface: { surfaceId: 'shadow.tasks' } }],
        replace: true,
      },
      mobile: {
        type: OFFICIAL_TYPE,
        messageId: OFFICIAL_ID_PREFIX + 'shadow.tasks',
        activityType: OFFICIAL_ACTIVITY_TYPE,
        content: [{ version: '1.0', createSurface: { surfaceId: 'shadow.tasks' } }],
        replace: true,
      },
    },
    encephalonAgui: [
      'const A2UI_ACTIVITY_TYPE: &str = "a2ui-surface";',
      'const A2UI_ACTIVITY_ID_PREFIX: &str = "a2ui-surface-";',
      'fn a2ui_activity(surface_id: &str, ops: Vec<Value>) -> Value {',
      '    serde_json::json!({',
      '        "type": "ACTIVITY_SNAPSHOT",',
      '        "messageId": format!("{}{}", A2UI_ACTIVITY_ID_PREFIX, surface_id),',
      '        "activityType": A2UI_ACTIVITY_TYPE,',
      '        "content": ops,',
      '        "replace": true,',
      '    })',
      '}',
      'let ops = a2ui::render_view(&state, &view, a2ui_v1::A2uiVersion::V1_0, locale).await;',
      'let view_req = serde_json::json!({',
      '    "message": { "parts": [ { "kind": "text", "text": text } ] }',
      '});',
      'serde_json::json!({ "type": "RUN_STARTED" })',
      'serde_json::json!({ "type": "TEXT_MESSAGE_START" })',
      'serde_json::json!({ "type": "TEXT_MESSAGE_CONTENT" })',
      'serde_json::json!({ "type": "TEXT_MESSAGE_END" })',
      'serde_json::json!({ "type": "RUN_FINISHED" })',
      'serde_json::json!({ "type": "RUN_ERROR" })',
      // ⚠️ 下面这行是**内容 part** 的 type（小写）⇒ ⇒ 它**不是**事件类型 ⇒ ⇒
      //   V4 若不过滤大写蛇 ⇒ ⇒ 就会把它当成「上游没有的类型」⇒ ⇒ 自检当场红。
      'let part = serde_json::json!({ "type": "text", "text": "hi" });',
      'let cancelled = serde_json::json!({ "type": "cancelled" });',
      // I2/I3 的夹具段：暂停 outcome ＋ 唯一产地。
      'ev["outcome"] = serde_json::json!({',
      '    "type": "interrupt",',
      '    "interrupts": interrupts.iter().map(agui_interrupt).collect::<Vec<_>>(),',
      '});',
      'fn agui_interrupt(i: &DriverInterrupt) -> Value {',
      '    let mut item = serde_json::json!({',
      '        "id": i.id,',
      '        "reason": i.reason,',
      '    });',
      '    item',
      '}',
    ].join(NL),
    encephalonClient: [
      'fn translate_event(event: AgentStreamEvent, peer_url: &str) -> EncephalonStreamEvent {',
      '    match event {',
      '        AgentStreamEvent::Paused { request, .. } => translate_paused(&request, peer_url),',
      '        AgentStreamEvent::Error { error, .. } => match error {',
      '            AgentError::Interrupted => EncephalonStreamEvent::Interrupt {',
      '                id: uuid::Uuid::new_v4().to_string(),',
      '                reason: "agent_interrupted".into(),',
      '            },',
      '            other => EncephalonStreamEvent::Error { message: format!("{other}") },',
      '        },',
      '    }',
      '}',
      'pub fn translate_paused(request: &RequestInput, peer_url: &str) -> EncephalonStreamEvent {',
      '    EncephalonStreamEvent::Interrupt {',
      '        id: request.interrupt_id.clone(),',
      '        reason: "agent_interrupted".into(),',
      '        message: Some(request.message.clone()),',
      '    }',
      '}',
    ].join(NL),
    synapseStreamEvent: [
      'pub enum AgentStreamEvent {',
      '    Final { agent: String, message: Message },',
      '    /// The run paused — it is waiting for something outside it.',
      '    Paused { agent: String, request: RequestInput },',
      '    Error { agent: String, error: AgentError },',
      '}',
      'pub fn is_terminal(&self) -> bool {',
      '    matches!(self, Self::Final { .. } | Self::Paused { .. } | Self::Error { .. })',
      '}',
    ].join(NL),
    synapseWorkflowAgent: [
      'match outcome {',
      '    Ok(RunOutcome::Completed { output, .. }) => { let _ = tx.send(AgentStreamEvent::Final { agent: agent_name.clone(), message: Message::assistant(output_to_text(&output)) }); }',
      '    Ok(RunOutcome::Interrupted { request, .. }) => {',
      '        let _ = tx.send(AgentStreamEvent::Paused { agent: agent_name.clone(), request });',
      '    }',
      '    Err(e) => { let _ = tx.send(AgentStreamEvent::Error { agent: agent_name.clone(), error: AgentError::Agent(e.to_string()) }); }',
      '}',
    ].join(NL),
    // J 组的新源（自检夹具必须与真码同形状 ⇒ ⇒ 否则变异打不中）。
    encephalonResume: [
      'pub(super) struct AguiResumeEntry {',
      '    pub(super) interrupt_id: String,',
      '    pub(super) status: String,',
      '    pub(super) payload: Option<Value>,',
      '    pub(super) metadata: Option<Value>,',
      '}',
      'pub(super) struct RunAgentInputLite {',
      '    pub(super) messages: Vec<AguiMessage>,',
      '    #[serde(default)]',
      '    pub(super) resume: Option<Vec<AguiResumeEntry>>,',
      '}',
      'let has_resume = inp.resume.as_ref().map(|r| !r.is_empty()).unwrap_or(false);',
    ].join(NL),
    encephalonDriver: [
      'pub(super) struct TurnDriverInput {',
      '    pub(super) resume_answers: Option<Vec<ResumeAnswer>>,',
      '}',
      'let resume_answers = resume_answers.filter(|r| !r.is_empty());',
    ].join(NL),
    synapseEngine: [
      'pub async fn resume_answering(',
      '    &self,',
      '    checkpoint: Checkpoint,',
      '    interrupt_id: &str,',
      '    answer: Value,',
      ') -> Result<RunOutcome, WorkflowError> {',
      '    if interrupt_id != checkpoint.pending_input.interrupt_id {',
      '        return Err(WorkflowError::InterruptIdMismatch {',
      '            given: interrupt_id.to_string(),',
      '            expected: checkpoint.pending_input.interrupt_id.clone(),',
      '        });',
      '    }',
      '    self.resume_with_sink(checkpoint, answer, None).await',
      '}',
    ].join(NL),
    synapseAgentInfo: [
      'pub struct ResumeInfo {',
      '    pub user_input: String,',
      '    pub interrupt_id: Option<String>,',
      '}',
    ].join(NL),
    encephalonGateway: [
      '.route("/a2a", post(a2ui_message_stream))',
      'let version = a2ui_v1::resolve_version(&req, header);',
      'let payloads = a2ui::render_view(&state, &view, version, locale).await;',
    ].join(NL),
    // ⚠️ W10 的夹具：**只认显式两档**（metadata 字符串形 ＋ `a2ui:<view>`
    //    前缀）⇒ ⇒ 函数体里**不许**出现「按文本内容匹配」那种调用。
    encephalonA2ui: [
      'pub fn resolve_view(req: &Value) -> Option<String> {',
      '    let metadata = message_of(req).and_then(|m| m.get("metadata"));',
      '    let explicit = metadata.and_then(|m| m.get("a2uiView")).and_then(|v| v.as_str());',
      '    let text = extract_text(req);',
      '    if let Some(rest) = text.trim().strip_prefix("a2ui:") {',
      '        return Some(rest.trim().to_ascii_lowercase());',
      '    }',
      '    None',
      '}',
    ].join(NL),
    desktopTypes: 'export const AGUI_KNOWN_EVENT_TYPES = [' + NL + "  'RUN_STARTED'," + NL + "  'RUN_FINISHED'," + NL + "  'RUN_ERROR'," + NL + "  'TEXT_MESSAGE_START'," + NL + "  'TEXT_MESSAGE_CONTENT'," + NL + "  'TEXT_MESSAGE_END'," + NL + "  'ACTIVITY_SNAPSHOT'," + NL + '] as const;',
    desktopActivity: "export const A2UI_ACTIVITY_TYPE = 'a2ui-surface';" + NL + "export const A2UI_ACTIVITY_ID_PREFIX = 'a2ui-surface-';",
    desktopA2uiClient: "const url = baseUrl + '/a2a';",
    mobileEvents: 'const List<String> aguiKnownEventTypes = <String>[' + NL + "  'RUN_STARTED'," + NL + "  'RUN_FINISHED'," + NL + "  'RUN_ERROR'," + NL + "  'TEXT_MESSAGE_START'," + NL + "  'TEXT_MESSAGE_CONTENT'," + NL + "  'TEXT_MESSAGE_END'," + NL + "  'ACTIVITY_SNAPSHOT'," + NL + '];',
    mobileActivity: "const String a2uiActivityType = 'a2ui-surface';" + NL + "const String a2uiActivityIdPrefix = 'a2ui-surface-';",
    mobileService: "'method': 'message/stream',",
    desktopSurfaceJudge: [
      "import { surfaceFromMessages } from '../../a2uiProtocol';",
      "const surface = surfaceFromMessages(ops!);",
      "await waitFor(() => expect(screen.getByTestId('a2ui-task-card')).toBeTruthy());",
      "expect(screen.queryByTestId('a2ui-unknown-component')).toBeNull();",
    ].join(NL),
    mobileSurfaceJudge: [
      "service.ingestA2uiOps(ops);",
      "expect(find.byType(A2uiSurface), findsOneWidget);",
      "expect(find.text('写周报'), findsOneWidget);",
    ].join(NL),
    desktopLiveJudge: [
      "const LIVE_URL = process.env.AGUI_LIVE_URL;",
      "for await (const ev of client.streamTurn(convId, {",
      "await waitFor(() => expect(screen.getByTestId('a2ui-task-card')).toBeTruthy());",
      "expect(screen.queryByTestId('a2ui-unknown-component')).toBeNull();",
      "describe.skipIf(!live)('AG-UI 承载的那块面 ⇒ 真的大脑 ⇒ 真 DOM', () => {",
      "const contract = JSON.parse(readFileSync(resolve(process.cwd(), 'src/lib/agui/__tests__/fixtures/agui_activity_v1.json'), 'utf8'));",
      "expect(strip(card!)).toEqual(strip(contractCard));",
    ].join(NL),
    upstreamVocab: {
      package: '@ag-ui/core',
      version: '1.0.5',
      source: {
        kind: 'npm-tarball',
        tarballShasum: '7afb3d6585c0baea009fdc1e369a13fa7136c8e1',
        file: 'package/dist/version-DEKfpZNa.d.ts',
      },
      eventTypes: [
        'TEXT_MESSAGE_START', 'TEXT_MESSAGE_CONTENT', 'TEXT_MESSAGE_END',
        'TOOL_CALL_START', 'TOOL_CALL_ARGS', 'TOOL_CALL_END',
        'RUN_STARTED', 'RUN_FINISHED', 'RUN_ERROR',
        'ACTIVITY_SNAPSHOT', 'CUSTOM', 'SUBAGENT_STARTED',
      ],
    },
    upstreamShapes: {
      package: '@ag-ui/core',
      version: '1.0.5',
      source: {
        kind: 'npm-tarball',
        tarballShasum: '7afb3d6585c0baea009fdc1e369a13fa7136c8e1',
        declarationFile: 'package/dist/version-DEKfpZNa.d.ts',
        declarations: [
          'Interrupt', 'RunFinishedSuccessOutcome', 'RunFinishedInterruptOutcome',
          'RunFinishedCancelledOutcome', 'RunFinishedOutcome',
        ],
      },
      interrupt: {
        fields: ['subagentRunId', 'id', 'reason', 'message', 'toolCallId', 'responseSchema', 'expiresAt', 'metadata'],
        required: ['id', 'reason'],
      },
      outcomes: {
        success: { type: 'RunFinishedSuccessOutcome', fields: ['pendingToolCallIds'], required: [], discriminator: 'success' },
        interrupt: { type: 'RunFinishedInterruptOutcome', fields: ['interrupts'], required: ['interrupts'], discriminator: 'interrupt' },
        cancelled: { type: 'RunFinishedCancelledOutcome', fields: [], required: [], discriminator: 'cancelled' },
        union: ['RunFinishedSuccessOutcome', 'RunFinishedInterruptOutcome', 'RunFinishedCancelledOutcome'],
      },
    },
  };

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const mutate = (base, fn) => {
    const c = clone(base);
    fn(c);
    return c;
  };

  const broken = [
    ['W1', '契约多一个字段', mutate(good, (c) => { c.contract.extra = 1; })],
    ['W2', '移动端那份副本漂了', mutate(good, (c) => { c.copies.mobile.activityType = 'a2ui-surface-v2'; })],
    ['W3', '桌面端自造了 activity 名', mutate(good, (c) => { c.desktopActivity = "export const A2UI_ACTIVITY_TYPE = 'a2ui-surface-v2';" + NL + "export const A2UI_ACTIVITY_ID_PREFIX = 'a2ui-surface-';"; })],
    ['W4', '桌面端不认这个事件类型', mutate(good, (c) => { c.desktopTypes = 'export const AGUI_KNOWN_EVENT_TYPES = [' + NL + "  'RUN_STARTED'," + NL + '] as const;'; })],
    ['W5', '大脑多塞了一个字段', mutate(good, (c) => {
      c.encephalonAgui = c.encephalonAgui.replace('        "replace": true,', '        "replace": true,' + NL + '        "surfaceId": surface_id,');
    })],
    ['W6', 'A2A 那条路分叉了产出函数', mutate(good, (c) => {
      c.encephalonGateway = c.encephalonGateway.replace('a2ui::render_view', 'a2ui::render_view_legacy');
    })],
    ['W7', 'A2A 那条路被删了', mutate(good, (c) => { c.desktopA2uiClient = "const url = baseUrl + '/api/turn';"; })],
    ['W8', 'A2A 侧固定了 v1.0（v0.8 旧路被掐断）', mutate(good, (c) => {
      c.encephalonGateway = c.encephalonGateway.replace('a2ui_v1::resolve_version(&req, header)', 'a2ui_v1::A2uiVersion::V1_0');
    })],
    ['W9', 'view 请求体的 part 少了 kind（自己的提取器认不出来 ⇒ ⇒ 面永不出现）', mutate(good, (c) => {
      c.encephalonAgui = c.encephalonAgui.replace('{ "kind": "text", "text": text }', '{ "text": text }');
    })],
    ['W10', '关键词兜底又回来了（按文本内容匹配）', mutate(good, (c) => {
      c.encephalonA2ui = c.encephalonA2ui.replace(
        '    None' + NL + '}',
        '    if text.to_lowercase().contains("task") {' + NL + '        return Some("tasks".into());' + NL + '    }' + NL + '    None' + NL + '}'
      );
    })],
    ['W10', '显式指名那一档被删了（视图认不出来）', mutate(good, (c) => {
      c.encephalonA2ui = c.encephalonA2ui.replace(
        '    if let Some(rest) = text.trim().strip_prefix("a2ui:") {' + NL + '        return Some(rest.trim().to_ascii_lowercase());' + NL + '    }' + NL,
        ''
      );
    })],
    ['V1', '快照里抄错了一个类型（不是大写蛇）', mutate(good, (c) => {
      c.upstreamVocab.eventTypes.push('pause_requested');
    })],
    ['V2', '桌面端认了上游没有的事件类型', mutate(good, (c) => {
      c.desktopTypes = c.desktopTypes.replace("  'ACTIVITY_SNAPSHOT',", "  'ACTIVITY_SNAPSHOT'," + NL + "  'PAUSE_REQUESTED',");
    })],
    ['V3', '移动端认了上游没有的事件类型', mutate(good, (c) => {
      c.mobileEvents = c.mobileEvents.replace("  'ACTIVITY_SNAPSHOT',", "  'ACTIVITY_SNAPSHOT'," + NL + "  'PAUSE_REQUESTED',");
    })],
    ['V4', '大脑发了上游没有的事件类型', mutate(good, (c) => {
      c.encephalonAgui = c.encephalonAgui + NL + 'serde_json::json!({ "type": "PAUSE_REQUESTED" })';
    })],
    ['V5', '发方缺了核心事件类型', mutate(good, (c) => {
      c.encephalonAgui = c.encephalonAgui.replace('serde_json::json!({ "type": "RUN_ERROR" })', 'serde_json::json!({ "type": "RUN_FINISHED" })');
    })],
    ['I1', '形状快照漂了（少一个官方字段）', mutate(good, (c) => {
      c.upstreamShapes.interrupt.fields = c.upstreamShapes.interrupt.fields.filter((f) => f !== 'expiresAt');
    })],
    ['I2', '暂停 outcome 退化成 cancelled（暂停长得像「被取消」）', mutate(good, (c) => {
      c.encephalonAgui = c.encephalonAgui.replace('"type": "interrupt"', '"type": "cancelled"');
    })],
    ['I3', '线上塞了官方没有的字段', mutate(good, (c) => {
      c.encephalonAgui = c.encephalonAgui.replace('        "reason": i.reason,', '        "reason": i.reason,' + NL + '        "expires": "2026-01-01",');
    })],
    ['I4', 'Paused 那条臂现编了 UUID（引擎的 id 没到线上）', mutate(good, (c) => {
      c.encephalonClient = c.encephalonClient.replace('id: request.interrupt_id.clone(),', 'id: uuid::Uuid::new_v4().to_string(),');
    })],
    ['I4', 'Paused 那条链整个不抄引擎的 id（删掉那行）', mutate(good, (c) => {
      c.encephalonClient = c.encephalonClient.replace('        id: request.interrupt_id.clone(),' + NL, '');
    })],
    ['J1', '官方 resume 那一栏不在请求面里（serde 会静默丢掉）', mutate(good, (c) => {
      c.encephalonResume = c.encephalonResume.replace('    pub(super) resume: Option<Vec<AguiResumeEntry>>,' + NL, '');
    })],
    ['J1', '官方 ResumeEntry 的字段少了一个', mutate(good, (c) => {
      c.encephalonResume = c.encephalonResume.replace('    pub(super) status: String,' + NL, '');
    })],
    ['J2', '「只有 resume」那一轮仍被当硬错', mutate(good, (c) => {
      c.encephalonResume = c.encephalonResume.replace('let has_resume = inp.resume.as_ref().map(|r| !r.is_empty()).unwrap_or(false);', '');
    })],
    ['J3', '引擎没有按 id 配对的入口', mutate(good, (c) => {
      c.synapseEngine = c.synapseEngine.replace('pub async fn resume_answering(', 'pub async fn resume_legacy(');
    })],
    ['J3', '配不上 id 时没有专门的错', mutate(good, (c) => {
      c.synapseEngine = c.synapseEngine.replace('InterruptIdMismatch', 'Validation');
    })],
    ['J4', 'ResumeInfo 没有 interrupt id', mutate(good, (c) => {
      c.synapseAgentInfo = c.synapseAgentInfo.replace('    pub interrupt_id: Option<String>,' + NL, '');
    })],
    ['J5', '大脑 driver 没接住 resume（收了又扔）', mutate(good, (c) => {
      c.encephalonDriver = c.encephalonDriver.replace('    pub(super) resume_answers: Option<Vec<ResumeAnswer>>,' + NL, '');
    })],
    ['K1', '桌面端判据删了「任务卡真的画出来了」那一条', mutate(good, (c) => {
      c.desktopSurfaceJudge = c.desktopSurfaceJudge.replace("await waitFor(() => expect(screen.getByTestId('a2ui-task-card')).toBeTruthy());", '');
    })],
    ['K2', '桌面端判据不喂官方 SDK了（自己写了一套解析冒充）', mutate(good, (c) => {
      c.desktopSurfaceJudge = c.desktopSurfaceJudge.replace("import { surfaceFromMessages } from '../../a2uiProtocol';", '');
      c.desktopSurfaceJudge = c.desktopSurfaceJudge.replace('const surface = surfaceFromMessages(ops!);', 'const surface = { id: "x", rootId: "root", componentsModel: { getAll: () => new Map() } };');
    })],
    ['K3', '移动端判据删了「任务卡真的画出来了」那一条', mutate(good, (c) => {
      c.mobileSurfaceJudge = c.mobileSurfaceJudge.replace("expect(find.text('写周报'), findsOneWidget);", '');
    })],
    ['K4', '移动端判据不喂官方 processor了（自己写了一套冒充）', mutate(good, (c) => {
      c.mobileSurfaceJudge = c.mobileSurfaceJudge.replace('service.ingestA2uiOps(ops);', '');
    })],
    ['L1', '活体判据删了「任务卡真的画出来了」那一条', mutate(good, (c) => {
      c.desktopLiveJudge = c.desktopLiveJudge.replace("await waitFor(() => expect(screen.getByTestId('a2ui-task-card')).toBeTruthy());", '');
    })],
    ['L2', '活体判据不读活的大脑的地址了（打的不再是活的）', mutate(good, (c) => {
      c.desktopLiveJudge = c.desktopLiveJudge.replace("const LIVE_URL = process.env.AGUI_LIVE_URL;", "const LIVE_URL = 'http://127.0.0.1:1';");
    })],
    ['L2', '活体判据拿假 fetch 冒充一台活脑', mutate(good, (c) => {
      c.desktopLiveJudge = c.desktopLiveJudge.replace("for await (const ev of client.streamTurn(convId, {", 'const fetchImpl = fakeFetch;' + NL + "for await (const ev of client.streamTurn(convId, {");
    })],
    ['L3', '活体判据不默认跳过了（大脑没起就变红 ⇒ 会被加白 ⇒ 那一格就永久死了）', mutate(good, (c) => {
      c.desktopLiveJudge = c.desktopLiveJudge.replace("describe.skipIf(!live)('AG-UI 承载的那块面 ⇒ 真的大脑 ⇒ 真 DOM', () => {", "describe('AG-UI 承载的那块面 ⇒ 真的大脑 ⇒ 真 DOM', () => {");
    })],
    ['L4', '活体判据不逐字对账那张卡了', mutate(good, (c) => {
      c.desktopLiveJudge = c.desktopLiveJudge.replace('expect(strip(card!)).toEqual(strip(contractCard));', 'expect(strip(card!)).toBeDefined();');
    })],
    ['I5', '总线上又没有暂停事件了（退回裸 Interrupted）', mutate(good, (c) => {
      c.synapseWorkflowAgent = c.synapseWorkflowAgent.replace(
        'AgentStreamEvent::Paused { agent: agent_name.clone(), request }',
        'AgentStreamEvent::Error { agent: agent_name.clone(), error: AgentError::Interrupted }'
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
  check('合规夹具 ⇒ 零条发现', clean.length === 0);

  for (const row of broken) {
    const findings = evaluate(row[2]);
    const hit = findings.some((f) => f.rule === row[0]);
    check('坏法「' + row[1] + '」⇒ 当场逮到 ' + row[0] + '（发现 ' + findings.length + ' 条）', hit);
  }

  console.log('判据自检：' + (total - failed) + '/' + total);
  if (failed > 0) {
    console.error('❌ 自检失败：' + failed + ' 条');
    process.exit(1);
  }
  console.log('✅ 自检通过');
}

if (process.argv[1] && process.argv[1].endsWith('check-agui-a2ui-wire.mjs')) {
  if (process.argv.includes('--self-test')) {
    selfTest();
  } else {
    main();
  }
}
