# synapse 升级到 ADK 2.0：影响评估与迁移设计

> **日期**：2026-11-18 ｜ **性质**：评估 ＋ 第一刀已落地（synapse 侧新引擎）
> **口径**：ADK 侧＝官方文档一手（`https://adk.dev/2.0/` ＋ 8 篇子文档）；我们侧＝**读码取证 ＋ 探针/单测读数**
> **前提**：产品仍在开发 ⇒ **不保留向后兼容**，线上的形状可以直接一次切
> **⚠️ 更新（2026-12-09）**：本文写于 2026-11-18，其中「现状」指的是**当时**的 synapse。
> **P4a（落地提交 `dc76107`）之后，旧 BSP 图引擎一族与 `adk::multiagent` 已退场** —— 本文凡涉及那两族的段落已就地标注；
> 未标注的段落讲的是**分期与判断**，仍然有效。**依据提交**：`dc76107`（P4a 退役）＋ `9c8e7c7`／`23ebf87`（兼容面收口与返工）；入口页见文末 §8。

---

## 0. 结论先行（五句）

1. **可行，而且成本比想象低** —— 这条判断**至今成立**：synapse 的「ADK 1.x 标准」**几乎无人使用** ⇒ ⇒ 改的是**地基**，不是**承重墙**。⚠️ 但第 1 节那张「现状表」讲的是 **2026-11-18 当时**的形状 —— 见第 3 条。
2. **第一刀已落，第四刀也已落** —— 第一刀：synapse 新增 `src/adk/workflow/`（**当时 9 文件 2030 行**）：ADK 2.0 的 Workflow Runtime 语义（**路由真生效**／节点级重试／节点级超时／HITL 两态／动态节点／join 屏障／确定性终结点）⇒ ⇒ **当时 16 条真单测全绿 ＋ 两道真变异各恰好 2 条红**。**第四刀（P4a）：旧 BSP 图引擎一族退役** —— 落地提交 **`dc76107`**（分期表记 2026-11-20，git 作者日期 2026-11-27 ⇒ ⇒ **同一刀，两枚日期**）⇒ ⇒ `src/compose/graph`／`src/adk/multiagent`／`src/adk/agent/react` 连同它们的 examples／tests **一并退场**。
3. **「要退场的过时代码约 7500 行」是 2026-11-18 的估算，不是现状** —— 那一刀里 synapse 侧的两族（`compose/graph` 978 ＋ `adk/multiagent` 782）**已退场**（`dc76107`）；**现存 1.x 面只剩两样**：**桥接面**（`adk::agent` trait ＋ `adk::stream` 事件类型 —— 2.0 引擎自己 import，见 `src/adk/mod.rs` 的 `pub use agent::{Agent, AgentError, AgentEvent, AgentInput, AgentOutput};`）＋ **单智能体** `adk::react`／`adk::deep`。
4. **三套 workflow 描述符并存**（16 节点 kind／5 节点 kind／旧的 compose 图）**是最大的债** ⇒ ⇒ 升级的真正价值不是「加功能」，是**把三套并成一套**。
5. **有一格不许删**：**learner**（从轨迹蒸馏工作流 ＋ 发布成海马体「思维定式」跨 agent 复用）—— **ADK 2.0 没有这一格**，它是我们的独有资产。

---

## 1. 我们现在的「ADK 1.x 标准」是什么（读码取证）

| 位置 | 体量 | 形状 |
|---|---|---|
| ~~`synapse/src/adk/`（含 `multiagent`）~~ | **当时 27 文件 / 4642 行** | ⚠️ **已退场（`dc76107`）** —— 那一族（`multiagent`／`agent::react`／`compose::graph`）连同它的 examples／tests 一并迁走 |
| ~~`synapse/src/compose/graph/`~~ | **当时 7 文件 / 978 行** | ⚠️ **已退场（`dc76107`）** —— BSP 图引擎退役 |
| `synapse/src/adk/`（**现状**） | 7 个 `pub mod`：`agent`／`deep`／`react`／`runner`／`state`／`stream`／`workflow` | **桥接面**（`adk::agent` trait ＋ `adk::stream` 事件类型 —— 2.0 引擎自己 import ⇒ ⇒ **不许删**）＋ **单智能体** `adk::react`（`ChatModelAgent`）／`adk::deep`（`DeepAgent`／`Supervisor`） |
| `synapse/src/compose/`（**现状**） | 只剩 `runnable/` | 流式与管道内核（pipe／stream／typed_lambda）—— **旧 BSP 图引擎那六个模块（`graph`／`tool_node`／`chain`／`node`／`state`／`checkpoint`）已退场** |
| `telencephalon/src/flow/` | 55 文件 / **4235 行** | 自研通用图引擎：**16 种节点 kind** ＋ compiler（validate/build）＋ executor（ParallelPolicy）＋ 14 适配器 ＋ tracer（逐节点 trace ＋ 质量分）＋ **learner** ＋ `/api/flows*` API |
| `telencephalon/crates/workflow-*` | 4 文件 / **1534 行** | 编辑器面向：**5 种节点**（source／transform／agent／sink／**rule**）＋ 三色 DFS 环检 ＋ provenance（尝试→学习→固定）＋ `workflow-runtime`（**只有 dry_run**）＋ `workflow-engine`（真执行器，zen-engine 的 0-LLM Rule 分支） |

⚠️ **三套描述符并存**：端脑的 16 节点 kind（客户端 `/api/flows` 正连它）／crates 的 5 节点 kind（桌面 Studio 正产它）／synapse 的 compose 图（`GraphReActAgent` 在用）。
⚠️ 而 **crates 那套在端脑服务端零引用**、全仓 `/api/workflow` 零命中 ⇒ ⇒ **编辑器画的图今天就没有服务端接口接收**。

---

## 2. ADK 2.0 目标语义 → 我们的落点

| ADK 2.0 概念 | 我们现在 | 升级后（synapse `adk::workflow`） | 状态 |
|---|---|---|---|
| `Workflow(edges=[...])` | 三套各说各话 | `Workflow` ＋ `chain()`／`route()`／`entry()`／`default_route()` | ✅ 已落 |
| 节点即一切（Agent／Tool／Function／人机／动态／join） | 端脑 16 kind，synapse 无节点概念 | `FunctionNode`／`AgentNode`／`ToolNode`／`HumanNode`／`DynamicNode`／`JoinNode` | ✅ 已落 |
| router 发路由值，多路并行放行 | **无**（分支被编译期丢掉） | `RouterNode` ＋ 官方 `Route` 家族（`StringRoute`／`IntRoute`／`BoolRoute`／`MultiRoute`） | ✅ 已落 |
| `Default` 兜底哨兵 | 无 | `Route::default_route()`（**匹配一律按官方那枚字符串**） | ✅ 已落 |
| 节点级重试（退避＋抖动） | **全仓 0 处** | `RetryConfig{max_attempts, initial_delay, backoff_factor, should_retry}` | ✅ 已落 |
| 节点级超时（每次尝试） | 只有全流程一个值 | `NodeConfig::timeout` | ✅ 已落 |
| HITL ＋ `rerunOnResume` 两态 | `human` 适配器是桩 | `HumanNode` ＋ handoff（默认）／re-entry ＋ `Checkpoint` | ✅ 已落 |
| 动态节点（宿主语言编排） | `code` 适配器是直通桩 | `DynamicNode` ＋ `DynamicCtx::run_node`（**已完成的子节点自动跳过**） | ✅ 已落 |
| 会话状态 ＋ `temp:` 作用域 | 每个节点拿新建空 ctx | `WorkflowState`（共享 ＋ 作用域） | ✅ 已落 |
| 事件形状（id／timestamp／invocationId／author／actions ＋ nodeInfo／output／routes） | `FlowEvent` 自成一套 | `Event`（**按 ADK 2.0 命名**，官方那五个**必上线**字段齐） | ✅ 已落 |
| `platform`（时间／UUID **provider 可注入** ⇒ deterministic、replay-safe） | 无（时间与 id 写死 ⇒ ⇒ 重放对不上） | `Platform`（官方 `TimeProvider`／`UUIDProvider` ＋ `Event::new_with` ＋ `Workflow::with_platform`） | ✅ 已落 |
| 图即 agent（统一节点运行时） | 无 | `WorkflowAgent`（实现既有 `Agent` trait） | ✅ 已落 |
| 协作模式（chat／task／single_turn） | 无 | 我们的**叶区模型**更强（ADK 在图工作流里还禁用了 task） | ➖ 不照搬 |

---

## 3. 爆炸半径（实测）

| 仓库 | 现状 | 升级影响 |
|---|---|---|
| **synapse** | ⚠️ **当时**：`src/adk`（4642 行）＋ `compose/graph`（978）⇒ ⇒ **现状**：`src/adk` 只剩**桥接面**（`agent`／`stream`）＋ 单智能体（`react`／`deep`）＋ `workflow`，`compose` 只剩 `runnable/` | **改地基**（那一刀当时的设计）⇒ ⇒ **已执行完毕**：新 `adk::workflow` 取代了 `multiagent` 的编排位与 `compose::graph` 的执行位；`GraphReActAgent` **已随旧图迁走**（`dc76107`） |
| **telencephalon** | `src/flow`（4235 行／55 文件）＋ `crates/workflow-*`（1534） | **最大一块**：compiler／validate 保留，**executor 删除**，14 适配器改写成节点实现，tracer 换事件形状，**learner 保留**；`/api/flows` 的节点 kind **线上形状变化** |
| **parietal** | workflow 已迁走，只剩 iot_sense／chat_bi_query | **零影响** |
| **shadow-desktop** | `WorkflowStudioPage.tsx`（产 5 节点 schema）＋ `FlowsPage.tsx`＋ `telencephalonClient.ts` | **两处要改**：Studio 产新 schema；客户端调新端点；顺手修 `POST /api/flows/by-name/{name}/invoke` **服务端不存在**（端点地图自报 missing） |
| **shadow-mobile** | 只有 flows CRUD ＋ traces-ingest | 小改 |
| **hippocampus／prefrontal／occipital／temporal／amygdala／diencephalon／neuron** | **零引用** `synapse::adk` | **零影响** |

**关键前提**：`synapse::adk` 全树几乎无人使用 ⇒ ⇒ 「升级 ADK 标准」不会连累十二个叶区仓；真正要改的是 **synapse 自己 ＋ 端脑 flow 层 ＋ 两个客户端**。

---

## 4. 删什么／改什么／留什么

### 4.1 退场（过时代码）

| 对象 | 体量 | 处置 |
|---|---|---|
| 端脑 `src/flow/executor` ＋ 自研 BSP 语义 | ~600 行 | **删** ⇒ 用 synapse 新引擎 |
| 端脑 `src/flow` 的 16 种节点 kind | ~500 行 | **改** ⇒ 收敛成 ADK 2.0 的节点种类（lobe／a2a／mcp／knowledge 等做成节点实现，而不是 kind） |
| 端脑 `crates/workflow-*`（5 节点 schema ＋ dry_run runtime） | 1534 行 | **删** ⇒ 描述符并入新 schema；桌面 Studio 改产新格式 |
| ~~synapse `compose/graph`~~ | ~~978 行~~ | ✅ **已删**（`dc76107`）—— 前提「`GraphReActAgent` 先迁到新引擎」**已满足且已执行**（它与旧图**一并**迁走） |
| ~~synapse `adk/multiagent/*`~~ | ~~782 行~~ | ✅ **已退役**（`dc76107`）—— **不是**「标 deprecated 再留过渡期」，是**连过渡期都没有**（零消费方 ⇒ ⇒ 直接退场） |

### 4.2 保留（不许动）

| 对象 | 理由 |
|---|---|
| **端脑 `src/flow/learner`** | **ADK 2.0 没有这一格**（trace → draft flow → 人工 promote → 海马体「思维定式」跨 agent 复用）⇒ ⇒ **不许因为「向 ADK 看齐」砍掉** |
| `synapse::a2a` ＋ 叶区模型 | ADK 的 agent 模式替不了我们的 lobe；A2A 是我们跨器官的线 |
| 门闩／安全面（端脑三道门、身份、Ziti） | 与执行模型无关，**本刀一行不碰** |
| `compose::runnable`（pipe／stream／typed_lambda） | 流式与管道能力，ADK 没有等价物 |
| **synapse `adk::agent`（trait）＋ `adk::stream`（事件类型）** | **那是 1.x ↔ 2.0 的桥接面** —— **2.0 引擎自己 import**（`src/adk/workflow/{node,agent,tests}.rs`）⇒ ⇒ **不许删**（这一条在 2026-11-18 那刀是「反直觉」的结论，2026-12-09 仍然成立） |
| tracer 的**质量分** | 质量分是 learner 的输入，删了 learner 就瞎了 |
| zen-engine 的 0-LLM Rule 分支 | 确定性分支不该过 LLM；ADK 没有等价物 |

### 4.3 改写（形状对齐）

- 端脑 `/api/flows` 的 flow 定义 JSON ⇒ 换成 **ADK 2.0 形状**（edges 行 ＋ 节点引用 ＋ 路由表）。
- 端脑事件 ⇒ **ADK 2.0 事件方言**（✅ 已落：`id`／`timestamp`／`invocationId`／`author`／`actions` —— 官方那五个**必上线**字段 —— ＋ `nodeInfo`／`output`／`routes`／`isolationScope`）⇒ ⇒ 这是将来接外部 ADK agent 的前提。

---

## 5. 迁移分期（每期都有验收判据）

| 期 | 内容 | 验收判据 |
|---|---|---|
| **P0 ✅ 本刀** | synapse 新增 `src/adk/workflow/`（ADK 2.0 Workflow Runtime） | **16/16 单测绿** ＋ **2 道真变异各恰好 2 条红** ＋ 还原 sha256 逐字一致 ＋ `cargo check --lib` 零 error |
| **P1** | 端脑 `src/flow` 改写为新引擎的薄适配（compiler／validate 留、executor 删、adapters → 节点实现、tracer → 新事件） | 端脑 `flow` 相关单测全绿 ＋ **一条真 flow 走 `POST /api/flows/{id}/run` 的读数**（带分支、带重试、带 HITL 各一次） |
| **P2** | learner 迁移到新事件形状（**能力不许缩水**） | learner 单测绿 ＋ 「trace → draft → promote → 发布海马体」端到端一次读数 |
| **P3** | 客户端切换（桌面 Studio／FlowsPage／移动端）＋ `/api/flows` 线形状一次性切换 | 桌面 vitest ＋ 移动端单测绿 ＋ **端点地图零 missing**（顺手补或删 `by-name/.../invoke`） |
| **P4 ◐ 部分** | 删除旧代码（端脑旧 executor、`crates/workflow-*`、`compose/graph`、`adk/multiagent`） | **synapse 那一侧 ✅ 已完成**（`dc76107`：旧 BSP 图引擎一族 ＋ `adk/multiagent` 连同 examples／tests／docs 一并迁走；负控＝synapse `tests/adk2_compat_surface.rs` 的 P4 格）｜ **端脑仓那一侧 ◐ 未完成** —— 实测 `crates/workflow-*` **四个 crate 仍在**（`workflow-engine`／`workflow-runtime`／`workflow-schema`／`workflow-trace`）｜ 端脑 `src/flow/executor/` **已空**（文件已删，端脑仓提交 `2aab03a`）｜ ⚠️ **本轮只改文档，不动端脑仓** |
| **P5 ◐ 部分** | ADK 2.0 事件方言上线 ＋ 外部 ADK agent 作为一个**叶区**接入 | **A2A 协议面 ✅ 已升级**（官方 SDK ＋ 官方方法名 ＋ 官方扩展协商；提交 `c1cfc05`／`f5b678b`／`8e2baae`）｜ **「外部 ADK agent 作为一个叶区接入」◐ 未证** —— synapse 侧有 `examples/a2a_sdk_probe.py`／`examples/adk_remote_probe.py` 两个探针；**跨实现那一腿 2026-12-09 已真机级实测**（官方 a2a-sdk 客户端 → synapse 服务端／synapse 客户端 → 官方 ADK 服务端（key-free 离线档），**两个方向全部真机级**；环境 google-adk 2.16.0 ＋ a2a-sdk 1.4.1；依据 synapse 提交 `2744a20`）⇒ ⇒ ⚠️ **是手工读数、不在离线 CI 闸内**（那两腿要装 `google-adk`）｜ ⚠️ **不许说 P5 已完成** |

---

## 6. 风险与红线

**红线（不许越）**
1. **learner 不许删** —— ADK 2.0 没有这一格。
2. **门闩／安全面一行不碰** —— 执行模型换代 ≠ 改安全面。
3. **叶区模型不照搬 ADK 的 agent 模式** —— ADK 的 task 模式在图工作流里被官方禁用，我们的 lobe 更强。

**风险**
- ① **事件/描述符形状变化** ⇒ 客户端与端脑必须**同刀切**（产品未上线 ⇒ 一刀切即可，不必双写兼容层）。
- ② ~~**`compose/graph` 被 `GraphReActAgent` 依赖** ⇒ 删旧图前必须先把 ReAct 迁到新引擎（P1 一并做）。~~ ⇒ ⇒ **已解**（`dc76107`：`GraphReActAgent` 是旧 BSP 图引擎**唯一的消费方** ⇒ ⇒ 它**随旧图一起退休** ⇒ ⇒ 前置条件由「先迁 ReAct」变成「**两者同退**」）。
- ③ ~~**`adk/multiagent` 有单测与 examples** ⇒ 过渡期保留旧路径并标 deprecated，P4 再删。~~ ⇒ ⇒ **已过期**：`dc76107` **没有**留过渡期（零消费方 ⇒ ⇒ 连同 examples／tests 一并退场）。⚠️ **但那条纪律本身仍成立** —— **「删旧码要连 examples／tests／docs 一起数」**（2026-11-18 那刀就是靠它逮到「`GraphReActAgent` 有人用」）；只是现在那一格由**跑得起来的判据**守着（synapse P4 格），不再靠人工数。
- ④ **共享工作树** ⇒ 本刀**未提交**（synapse 仓只有本刀的两处改动；父仓有兄弟在飞面）。
- ⑤ **并发执行尚未做**：新引擎当前按波次**并发**跑同层节点，但**未实现并行分支的上下文隔离**（ADK 的 `isolationScope`）⇒ ⇒ P5 补。

---

## 7. 这一刀的读数（分级）

| 级别 | 内容 | 状态 |
|---|---|---|
| 编译级 | `cargo check --offline --lib`（synapse） | ✔ 零 error（11s 增量） |
| 运行级 | `cargo test --lib adk::workflow` | ✔ **16/16 绿** |
| 变异级 | M1「落选分支不跳过」⇒ **恰好 2 条红**（routing ＋ default_route）；M2「重试策略失效」⇒ **恰好 2 条红**（retry 两条） | ✔ 两次还原后 sha256 **逐字一致**（归一化行尾） |
| 端到端级 | 端脑真 flow 走 `/api/flows/{id}/run` | ✘ **未做**（P1） |
| 真机级 | 真设备跑带分支的 flow | ✘ **未做** |

⚠️ **权威等级**：ADK 侧＝官方文档一手；我们侧＝**读码取证 ＋ 单测/变异读数**；「端脑真实 flow 的行为」这一格**尚未实测**（P1 才补）。

### 7.1 2026-12-09 补的读数（**归属写明** —— 这一刀是纯文档面）

| 读数 | 归属哪个仓 | 状态 |
|---|---|---|
| 「旧 BSP 图引擎一族 ＋ `adk::multiagent` 已退场」 | **synapse**（提交 `dc76107`） | ✔ 读码取证：`src/adk/mod.rs` 只挂七项；`src/adk/multiagent/` ＋ `src/compose/graph.rs` **不存在** |
| 「退役族不许回来」被跑得起来的判据钉住 | **synapse**（`tests/adk2_compat_surface.rs` 的 P4 格） | ✔ `cargo test --offline --test adk2_compat_surface` **11 passed / 0 failed** |
| 「ADK 2.0 兼容面」钉成判据 ＋ 文档与实现逐条对齐 | **synapse**（提交 `9c8e7c7` ＋ 返工 `23ebf87`） | ✔ 两笔都在 `origin/master`（本地 master ＝ 远端，**快进**） |
| 「我们的 ADK 2.0 名字逐字在官方词表里」 | **父仓**（`scripts/check-adk2-official-names.mjs`） | ✔ **17/17 全绿** ／ 自检 **53/53** |
| 「AG-UI／A2UI 桥接面」 | **父仓**（`scripts/check-agui-a2ui-wire.mjs`） | ✔ **32/32 全过** ／ 自检 **37/37** |
| 「跨仓代码面是干净的（只有文档在讲旧拓扑）」 | **父仓** | ✔ 实测：父仓 `src/` ＋ `shadow-desktop/src/` ＋ `shadow-mobile/lib/` 对退役族**零命中**（命中的 27 处**全在 `docs/**`**） |
| 「端脑仓 P4 那一侧」 | **端脑仓** | ✔ 实测 `src/flow/executor/` **已空** ＋ `crates/workflow-*` **四个 crate 仍在** ⇒ ⇒ **P4 ◐ 部分** |
| 「与官方 SDK 真互通（跨实现）」 | —— | ✔ **已验（两个方向，2026-12-09 复测）** —— 官方 a2a-sdk 客户端 → synapse 服务端 ＋ synapse 客户端 → 官方 ADK 服务端（key-free 离线档），**两个方向全部真机级实测**（环境 google-adk 2.16.0 ＋ a2a-sdk 1.4.1；依据 synapse 提交 `2744a20`）⇒ ⇒ ⚠️ **手工读数、不在离线 CI 闸内**（那两腿要装 `google-adk`） |

⚠️ **这一刀（2026-12-09）没做的事**：**产品代码一个字没改**（父仓只改文档 ＋ 闸的注释）⇒ ⇒ 上面每一条读数**都不是**「本刀改出来的」，而是**「本刀核过的现状」**。

---

## 8. 参考

- ADK 2.0：https://adk.dev/2.0/ ｜ 图工作流 https://adk.dev/graphs/ ｜ 路由 https://adk.dev/graphs/routes/
- 动态工作流 https://adk.dev/graphs/dynamic/ ｜ 人机 https://adk.dev/graphs/human-input/ ｜ 重试 https://adk.dev/graphs/retry/
- 数据处理 https://adk.dev/graphs/data-handling/ ｜ 协作 https://adk.dev/workflows/collaboration/
- 我们侧（**现状**）：`synapse/src/adk/workflow/`（2.0 引擎）、`synapse/src/adk/{agent,stream}`（**桥接面 —— 1.x ↔ 2.0，不许删**）、`synapse/src/adk/{react,deep}`（单智能体）、
  `telencephalon/src/flow/`（端脑通用引擎）、`telencephalon/crates/workflow-*`（编辑器栈）、`shadow-desktop/src/pages/WorkflowStudioPage.tsx`
- **已退场**（synapse 侧，落地提交 **`dc76107`**）：`synapse/src/compose/graph/`（旧 BSP 图引擎）、`synapse/src/adk/multiagent/`、`synapse/src/adk/agent/react/`（含 `GraphReActAgent`）—— 连同它们的 examples／tests 一并迁走
- **入口指针**：synapse `docs/concepts/adk2.md`（英文）＋ `docs/zh/concepts/adk2.md`（中文镜像）—— 那两页把「支持什么／退役什么／怎么复现」逐条对着实现写清了
