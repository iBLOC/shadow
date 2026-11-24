# ADK 2.0 升级后的协议面兼容性评估（AG-UI ／ A2UI ／ A2A）

> 2026-11-18 ｜ 触发：用户「全面升级 adk2.0 完成后验收代码质量评估兼容程度，我怀疑 agui a2ui a2a 等部分可能会出现不兼容的情况」
>
> 本刀做两件事：**①** 把三块协议面逐条对着上游与自家代码核一遍（结论＋证据）；
> **②** 把审计逮到的**头号风险当场修掉**（2.0 引擎缺事件出口 ⇒ 流式会丢）。

---

## 0. 结论先行（五句）

1. **「全面升级」还没完成**：ADK 2.0 的新引擎（`synapse::adk::workflow`）已经落地并接管了**端脑 flow 面**，
   但 **AG-UI ／ A2UI ／ A2A 三块面仍然骑在 ADK 1.x 的 agent 层上**（`synapse::adk::agent::AgentStreamEvent`）
   ⇒ ⇒ 今天**没有崩**，但**也没升级**。
2. **用户怀疑的不兼容是真的，但不在「协议形状」上，在「事件出口」上**：
   2.0 引擎只把事件攒成 `Vec` 在结束时交出去 ⇒ ⇒ `WorkflowAgent` 只能走 trait 的默认
   `stream_run`（**整个 run 缓冲成一条终事件**）⇒ ⇒ **协议面一旦切到 2.0，流式就没了**
   （AG-UI 的 `TEXT_MESSAGE_CONTENT` 增量会消失）——**本刀已修**（见 §4）。
3. **官方协议面本身是对齐的**：AG-UI 的 `ACTIVITY_SNAPSHOT`／`ACTIVITY_DELTA` **是官方事件类型**
   （@ag-ui/core 0.0.53 实装可查）；A2UI 我们实现的是 **v1.0 的 ops 面**（**刻意不要** v0.8 的
   `surfaceUpdate`／`beginRendering`）；A2A 的 `input-required` 状态与双 agent-card 路径都在。
4. **真正的长期风险是「手搓」**：官方 npm 包**没有**装进桌面端／移动端 ⇒ ⇒ 线形状是我们自己写的
   ⇒ ⇒ 官方升级**不会自动传导** ⇒ ⇒ 需要判据把上游词表钉住（§5 的 R4）。
5. **P4（删旧码）踩得到协议面吗？——踩不到，但删除清单要改，而且我原来那份清单还漏了一处要害**：
   端脑 src 对 `adk::react`／`adk::multiagent`／`GraphReActAgent` **零引用**；
   而 `compose::graph` **只**被 `synapse::adk::agent::react::graph_react.rs` 引用。
   ⚠️ **但「`GraphReActAgent` 全仓无人使用」是错的（本刀自查订正）** —— 它在 `synapse/src/adk/mod.rs` 是 **`pub use` 公开导出**，另有 **6 个 examples ＋ 1 个 test ＋ README ＋ docs（含 zh 镜像）** 在用 ⇒ ⇒ 删它会**打断 synapse 仓自己的 examples/tests 编译** ⇒ ⇒ 不是「安全」，是「要一起迁」。
   ⚠️ **更要紧的是：`adk::agent`（trait）＋ `adk::stream`（事件类型）根本不能删** —— **2.0 引擎自己 import 它们** ⇒ ⇒ 那是 **1.x ↔ 2.0 的桥接面** ⇒ ⇒ **「全面升级 ⇒ 旧的删掉」这个直觉在这里是反的**（§2.4）。

---

## 1. 审计范围与口径

**范围**：三块协议面 ＋ ADK 2.0 升级对它们的影响面。

| 面 | 服务端（端脑／synapse） | 桌面端 | 移动端 |
|---|---|---|---|
| **AG-UI** | 端脑 `src/api/shadow/agui.rs`（`AguiTranslator`） | `src/lib/agui/{types,bridge,driver,protocol}.ts` | `lib/agui/{agui_types,agui_bridge,agui_driver}.dart` |
| **A2UI** | 端脑 `src/a2a/a2ui.rs` ＋ `src/a2a/a2ui_v1.rs` ＋ `src/api/a2ui_gateway.rs` | `src/lib/a2uiProtocol.ts` ＋ `A2uiSurface.tsx` | `lib/services/a2ui/*` ＋ `lib/agui/a2ui_activity.dart` |
| **A2A** | synapse `src/a2a/*` ＋ 端脑 `src/a2a/{client,gateway,skill_router}.rs` | `src/lib/telencephalonClient.ts` | `lib/agents/a2a/*` |

**口径**：
- **形状对不对** ⇒ 对着**上游一手**（npm registry／官方仓库／本地实装的官方包）核，不对自家文档核。
- **升级有没有动到它** ⇒ 追**依赖图**（谁 import 谁），不靠读注释。
- **能不能编译/跑** ⇒ 真单测 ＋ 真变异，不靠读码断言。

---

## 2. ADK 2.0 升级的真实覆盖面（读码取证）

### 2.1 新引擎（2.0）已落地

`synapse/src/adk/workflow/`：`engine.rs`（960 行）、`node.rs`（547）、`state.rs`（69）、
`route.rs`（75）、`event.rs`（61）、`agent.rs`（146）、`tests.rs`（416）、`isolation_tests.rs`（145）、
**`stream_tests.rs`（本刀新增，4 条）**。

### 2.2 旧的 1.x 层**仍在**（协议面骑的就是它）

| 模块 | 行数 | 谁在用 |
|---|---|---|
| `adk/agent/mod.rs`（`Agent` trait ＋ `AgentStreamEvent`） | 84 | **端脑 `src/a2a/client.rs:7`（A2A）**、`adk/workflow/agent.rs`（桥） |
| `adk/stream/{event,forward}.rs` | 98 ＋ 47 | **端脑 `src/a2a/client.rs:8`** |
| `adk/agent/react/{graph_react,state}.rs` | 191 ＋ 200 | 只有 `adk/mod.rs:10` 的 re-export ⇒ **无人使用** |
| `adk/react.rs` | 830 | `adk/multiagent/router.rs:13` |
| `adk/deep.rs` | 306 | — |
| `adk/multiagent/*` | 782 | 只被自己内部用 |

⇒ ⇒ **AG-UI／A2UI／A2A 三块面今天跑的是 1.x 的事件总线**（`AgentStreamEvent`），
端脑的 `AguiTranslator` 吃的就是它（`src/api/shadow/agui.rs:58`：`use crate::a2a::client::TelencephalonStreamEvent;`）。

### 2.3 桥已经存在（这是好消息）

`adk/workflow/agent.rs` 的 `WorkflowAgent` **用 1.x 的 `Agent` trait 实现 2.0 的引擎**
⇒ ⇒ 2.0 的工作流**本来就能**被那三块面消费 ⇒ ⇒ **兼容性的工作不需要重写协议面**，
只需要把「**事件怎么出去**」补上（§4）。

---

### 2.4 代码质量验收：**旧层不是负担，是桥**（本刀自查的第二个收获）

**体量（读码实测）**：

| 面 | 规模 |
|---|---|
| synapse `src/adk/workflow/`（2.0 新引擎） | 11 文件 / **2785 行** |
| synapse `src/adk/` 其余（1.x 层：`react.rs`／`multiagent/`／`agent/`／`deep.rs`／`stream/`／`state/`／`runner/`） | 19 文件 / **≈2601 行** |
| 端脑 `src/flow/`（已被 2.0 接管） | **4481 行** |

⇒ ⇒ 双轨**几乎等量** ⇒ ⇒ 「升级完了把旧的删掉」这件事的**真实工作量就在这 ≈2601 行**上。

**但删不动 —— 因为旧层现在是桥**（⚠️ 本刀自查订正了我上一刀的判断）：

| 旧件 | 谁在用（synapse 仓内） | 能不能删 |
|---|---|---|
| `adk::agent`（trait）＋ `adk::stream`（事件类型） | **2.0 引擎自己**（`src/adk/workflow/{node,agent,tests}.rs` ＋ `stream_tests.rs`）、`src/acp/*`（4 文件）、`src/a2a/*`（3 文件） | ❌ **不能删** —— 那是 1.x ↔ 2.0 的**桥接面** |
| `adk::agent::react::graph_react.rs`（`compose::graph` 的唯一引用者） | `src/adk/mod.rs` 的 **`pub use` 公开导出** ＋ **6 个 examples** ＋ `tests/graph_react_agent_test.rs` ＋ README ＋ docs（含 zh 镜像） | ⚠️ **不是死码** ⇒ ⇒ 删它要**成对迁**，否则 examples/tests 编译红 |
| `adk::multiagent/` | 自包含，但 `router.rs` 依赖 `adk::react::ChatModelAgent` | ⚠️ 与 `react.rs` **必须成对** |
| `crates/workflow-*` | —— | ⚠️ 在**端脑仓**（behavior-stub／decision-stub／feedback-loop／workflow-engine／workflow-runtime／workflow-schema／workflow-trace），**不是 synapse 的** |

⇒ ⇒ **P4 的删除清单要重写**，且有一条**反直觉**的结论：
**「全面升级 ⇒ 把 1.x 删掉」在这里不成立** —— 1.x 的 trait 与事件类型**已经变成 2.0 的对外契约**。
真正能删的只有「**没有人用**」的那部分，而**判定「没人用」必须连 examples／tests／templates／docs 一起数**
—— ⚠️ 我上一刀就踩了这个坑（只看了 `src/` 就断言 `GraphReActAgent` 无人使用 ⇒ ⇒ 本刀用真 grep 逮到并订正）。

---

## 3. 协议面逐条核对（对着上游）

### 3.1 AG-UI —— ✅ 对齐（含一条曾被怀疑的）

| 我们发的 | 上游 | 结论 |
|---|---|---|
| `RUN_STARTED` / `TEXT_MESSAGE_START·CONTENT·END` / `TOOL_CALL_START·ARGS·END` / `RUN_FINISHED` / `RUN_ERROR` / `CUSTOM` | @ag-ui/core 的 EventType | ✅ 一致 |
| `ACTIVITY_SNAPSHOT`（A2UI 面） | **@ag-ui/core 0.0.53 实装导出 `ActivitySnapshotEvent`／`ActivityDeltaEvent`／`ActivityMessage`** | ✅ **是官方事件类型**（曾被怀疑是自造 ⇒ 实测证伪） |

- 上游一手：本地实装 `ibloc-hr-agent/node_modules/.pnpm/@ag-ui+core@0.0.53` 的 `dist/index.d.ts`
  逐字导出 `ActivitySnapshotEvent`／`ActivityDeltaEvent`／`ActivityMessage`。
- `@ag-ui/a2ui-middleware` 的 registry `latest` = **0.0.16** ⇒ ⇒ 端脑引用的版本是最新的 ✓。
- 端脑那处 `ACTIVITY_SNAPSHOT` 的形状（`messageId: "a2ui-surface-<surfaceId>"`、`activityType: "a2ui-surface"`、
  `content: <ops>`、`replace: true`）是**照官方 `buildLifecycleActivity` 抄的** ⇒ ⇒ 形状可认。
- ⚠️ **上游的版本口径在动**（2026-11-18 续刀实测）：npm registry 的 `dist-tags.latest` 已到 **1.0.5**，
  而 `check-agui-a2ui-wire.mjs` 的文件头写的是 **v1.0.4** ⇒ ⇒ **我们钉的是落后一版的口径**。
  逐字比对：1.0.5 的 `EventType` **31 个**（0.0.53 是 **33 个**）⇒ ⇒ **1.0 删了 6 个 deprecated 的
  `THINKING_*`，加了 3 个 `SUBAGENT_*`** ⇒ ⇒ **我们不受影响**（我们用的 11 个全部 ⊆ 1.0.5）。
  ⇒ ⇒ 治法＝把上游词表**取成仓内快照**（`fixtures/a2ui/agui_upstream_event_types.json`，**脚本产物**：
  `scripts/refresh-agui-upstream-vocab.mjs` —— 一手取自 npm tarball）＋ 闸加 **V 组五条**（见 §6）。
- **父仓已有一道协议面 wire 闸**：`scripts/check-agui-a2ui-wire.mjs`（**8 条判据**）—— 本刀实测 **8/8 全过**
  （官方五字段 ＋ 四份副本逐字一致 ＋ 两端认得 `ACTIVITY_SNAPSHOT` ＋ 端脑字段恰为 5 ＋ 面只有一份 ＋ A2A 那条路仍在）。
  ⇒ ⇒ **这正是 R4 的边界**：那道闸钉的是**我们内部四份副本彼此一致**（端脑 ↔ 桌面端 ↔ 移动端 ↔ 文档），
  ⇒ ⇒ 它**不钉「与上游词表一致」** ⇒ ⇒ 上游改词表时**这道闸照样绿** ⇒ ⇒ R4 需要的正是那道**对着上游**的判据。

### 3.2 A2UI —— ✅ 对齐（且是**刻意**的版本选择）

- 我们实现的是 **A2UI v1.0 的 ops 面**：`createSurface` → `updateComponents` → `updateDataModel` → `deleteSurface`
  （端脑 `src/a2a/a2ui_v1.rs:13` 的注释与单测 `msgs[0].get("surfaceUpdate").is_none()` 都钉住这一点）。
- v0.8 的 `surfaceUpdate`／`beginRendering` **刻意不要** ⇒ ⇒ 渲染门取消，`createSurface` 一到就渲染。
- ⚠️ **注意**：A2UI **不是** AG-UI 的一部分 ⇒ ⇒ 它俩的版本要**分别**对，不要拿 AG-UI 的版本号说事。

### 3.3 A2A —— ✅ 对齐（但**两代协议并存**）

- 我们有**两代**形状：synapse `src/a2a/protocol.rs`（v0.1：`Message`／`Task`／`TaskStatus`／`Artifact`／
  `PushNotificationConfig`）与 `synapse::schema::Message`（v0.2）。
- 转换点**只有一处**：端脑 `src/a2a/client.rs:345` 的 `protocol_to_schema`（v0.1 → v0.2）。
- agent card **双路径**：`/.well-known/agent.json` ＋ `/.well-known/agent-card.json`
  （synapse `src/a2a/server.rs` ＋ 端脑 `src/api/well_known_router.rs:9`）⇒ ⇒ v0.2／v0.3 两种发现方式都兼容 ✓。
- `input-required` 状态：官方规范里有，我们也有 ✓。
- JSON-RPC 方法名：`message/send`、`message/stream`（端脑 `src/api/a2ui_gateway.rs:5` 的注释与测试）✓。

---

## 4. 本刀修掉的那一条（头号风险）：**2.0 引擎缺事件出口**

### 4.1 症状（读码取证）

- 2.0 引擎把事件攒在 `RunState.events: Vec<WorkflowEvent>`，**结束时**才随 `RunOutcome` 交出
  ⇒ ⇒ **没有「发生时」的出口**。
- `WorkflowAgent`（`adk/workflow/agent.rs`）只实现了 `run` ＋ `resume` ⇒ ⇒ `stream_run` 走
  `adk/agent/mod.rs:62` 的**默认实现** ⇒ ⇒ 那个默认实现是
  「**把整个 run 缓冲成一条 `Final`**」。
- ⇒ ⇒ **后果**：AG-UI／A2UI／A2A 三块面一旦切到 ADK 2.0，**流式就没了**
  （AG-UI 的 `TEXT_MESSAGE_CONTENT` 增量消失，只剩一条终消息）⇒ ⇒ **这就是用户怀疑的「不兼容」的真身**。

### 4.2 修法（三件）

1. **引擎加事件出口**：`synapse/src/adk/workflow/engine.rs` ＋
   `pub type EventSink = Arc<dyn Fn(WorkflowEvent) + Send + Sync>`、
   `run_with_sink(input, sink)`、`resume_with_sink(checkpoint, user_input, sink)`
   ⇒ ⇒ 事件**发生时**就交给 sink（同时仍攒进 run 的事件表，结束后可整批取回）。
2. **桥接回 1.x 事件总线**：`WorkflowAgent::stream_run` 把 2.0 的**节点事件**映射成
   `StepTransition`（进度）＋ `TokenDelta`（节点的文本输出），
   并以 `Final`／`Error` 收尾 ⇒ ⇒ **协议面可以切到 2.0 而不丢流式**。
3. **四条真单测**（`synapse/src/adk/workflow/stream_tests.rs`）：
   - `sink_fires_while_the_run_is_still_going` —— **第二个节点读 sink 打的旗**
     ⇒ ⇒ 证明事件在 run 结束**之前**就出去了（这是「流式」与「批量」的唯一分界）。
   - `workflow_agent_stream_is_not_one_buffered_final_event` —— 流里不止一条终事件。
   - `workflow_agent_stream_carries_the_node_text_as_a_delta` —— 节点文本进流。
   - `workflow_agent_stream_reports_a_pause_as_interrupted` —— 暂停如实表达为中断。

### 4.3 诚实记账（这一刀的边界）

- **粒度粗了**：2.0 的事件是**节点级**的，1.x 的 `TokenDelta` 是 **token 级**的
  ⇒ ⇒ 这里把「节点的文本输出」映成**一条** delta ⇒ ⇒ **没丢，但粗了**。
  真正的 token 级增量要由 2.0 的 **agent/LLM 节点自己**往 sink 里吐（那是 P5 的活）。
- **暂停的表达力不够**：1.x 的事件总线**没有** interrupt 事件 ⇒ ⇒ 2.0 的 `RequestInput`
  只能表达成 `AgentError::Interrupted` ⇒ ⇒ 上层可能把「暂停」当成「失败」
  ⇒ ⇒ **HITL 端到端进 AG-UI 事件流，需要给事件总线补一个 interrupt 事件**（§5 的 R2）。
- ⚠️ **2026-11-18 续刀订正**：**协议侧其实能表达** —— 上游 1.0.5 的形状是
  `RunFinishedInterruptOutcome = { type: "interrupt", interrupts: Interrupt[] }` 挂在 **`RUN_FINISHED`** 上
  （**不是**独立事件类型）＋ `Interrupt{ id, reason, message?, toolCallId?, responseSchema?, expiresAt?, metadata? }`；
  官方口径逐字：*「The run is paused, waiting for something outside it. **Resuming means starting a new run**
  whose resume entries answer these interrupts.」* ⇒ ⇒ **resume = 新开一个 run** ＋ `resume: ResumeEntry[]`。
  ⇒ ⇒ 真缺口因此变成**三处**（§5 的 R2）：① 事件总线没有「暂停」事件 ② 我们发 `RUN_FINISHED` 只会是
  成功 outcome ⇒ ⇒ 暂停到了协议面**退化成 `RUN_ERROR`**（**暂停长得像失败**）③ resume 模型不对齐
  （官方「新 run 带 resume entries」vs 我们 2.0 引擎「**同一 run 续跑**（checkpoint）」）。

---

## 5. 风险清单（按严重度）

| # | 风险 | 现状 | 处置 |
|---|---|---|---|
| **R1** | **2.0 引擎没有事件出口 ⇒ 切到 2.0 就丢流式** | 🔴 真缺陷 | ✅ **本刀已修**（§4）＋ 四条判据 |
| **R2** | HITL 暂停到不了协议事件流（**2026-11-18 续刀订正**：上游 1.0.5 **有**原生形状 —— `RUN_FINISHED` 的 `outcome{type:"interrupt", interrupts:[]}`；且 **resume 是新开一个 run**） | 🟠 中 | 三处：① 事件总线补「暂停」事件 ② `RUN_FINISHED` 发 interrupt outcome（现在只会是成功 outcome ⇒ ⇒ 暂停退化成 `RUN_ERROR` ⇒ ⇒ **暂停长得像失败**）③ resume 模型对齐（官方新 run vs 我们同 run 续跑）—— **P2/P3** |
| **R3** | P4 删旧码的清单**本身是错的**（本刀自查逮到） | 🔴 真缺陷 | ① **`adk::agent`／`adk::stream` 不可删** —— 2.0 引擎自己 import（那是桥）② `GraphReActAgent` 是 `pub use` 公开导出 ＋ examples/tests/docs 在用 ⇒ 删它要**成对迁**，不是「安全删」③ `adk/multiagent/router.rs` 依赖 `adk::react::ChatModelAgent` ⇒ `multiagent` 与 `react.rs` **必须成对** ④ `crates/workflow-*` 是**端脑仓**的 7 个 crate，不是 synapse 的 |
| **R4** | 线形状是**手搓**的（官方 npm 包没装进两端）⇒ ⇒ 官方升级不会自动传导 | 🟢 **已治**（2026-11-18 续刀） | ✅ 上游词表取成**仓内快照**（`fixtures/a2ui/agui_upstream_event_types.json`，脚本产物）＋ 闸加 **V 组五条**（三端 ⊆ 上游 ＋ 核心六件套）＋ 刷新脚本一条命令重取 ⇒ ⇒ ⚠️ **剩下「字段形状」那一层没钉** |
| **R5** | A2A 两代协议并存（v0.1 ↔ v0.2）⇒ ⇒ 转换点只有一处 | 🟢 低 | 好处是单点，坏处也是单点 ⇒ 转换点要有判据（P2） |

**协议面不受 P4 影响**（正面结论）：端脑 src 里对 `compose::graph`／`compose::runnable`／
`adk::multiagent`／`adk::react`／`adk::deep`／`GraphReActAgent` **零引用**
⇒ ⇒ 那三块面**不骑**将被删的旧码。

---

## 6. 验收判据

**本刀新增（synapse）**：`src/adk/workflow/stream_tests.rs` 四条（见 §4.2）。

**既有闸**（未动）：synapse `cargo test --offline --lib adk::workflow`（21 条 ＋ 本刀 4 条）、
父仓本体闸 14/14、端脑 flow 判据 39＋6＋4＋3、父仓账本闸三面零违规。

**真变异 M5（实测）**：把引擎**第一处** sink 调用改成 `let _ = sink;`（= 2.0 引擎回到「只攒不送」）
⇒ ⇒ **恰好 3 条红**（同一族：流式出口）：
`adk::workflow::stream_tests::sink_fires_while_the_run_is_still_going` ／
`workflow_agent_stream_is_not_one_buffered_final_event` ／
`workflow_agent_stream_carries_the_node_text_as_a_delta`
⇒ ⇒ 中断那处 sink **保留** ⇒ ⇒ 暂停那条 `workflow_agent_stream_reports_a_pause_as_interrupted` **仍绿**
⇒ ⇒ 还原后 sha256 **逐字一致**（`b7056ff3…`）＋ bump mtime ⇒ ⇒ **25/25 回绿**。

---

## 7. 读数（分级）

| 级 | 读数 |
|---|---|
| 编译级✔ | synapse `--lib` 零 error |
| 运行级✔ | `adk::workflow` 全部绿（21 旧 ＋ 4 新） |
| 变异级✔ | 真变异 M5「关掉第一处 sink」⇒ **恰好 3 条红** ⇒ 还原 sha256 逐字一致 ⇒ 25/25 回绿 |
| 协议面既有闸✔ | 父仓 `check-agui-a2ui-wire.mjs` **8/8 全过**（钉内部一致，**不钉与上游一致** ⇒ R4 的边界） |
| 端到端级◐ | 协议面**未**做端到端（本刀动的是引擎与桥） |
| 真机级✘ | 未做 |

---

## 8. 仍然欠着的

1. **P2**：learner 迁移到 ADK 2.0 事件形状 ＋ **R2 的 interrupt 事件**（这一刀已把事件出口修好 ⇒ P2 的前提具备了）。
2. **P3**：客户端与 `/api/flows` 线形状一次性切换。
3. **P4**：删除清单**加一条** `adk/agent/react/graph_react.rs`（与 `compose::graph` 一起删）。
4. **P5**：外部 ADK agent 以叶区接入 —— **这一刀把「2.0 工作流如何流式出去」的路打通了**（P5 的前提也具备了）。
5. **R4**：~~给协议面加一道「上游词表对齐」的判据（下一刀的自然候选）~~ ⇒ ⇒ **已落地**（2026-11-18 续刀：
   闸 `check-agui-a2ui-wire.mjs` 的 **V 组五条** ＋ 仓内快照 ＋ 刷新脚本 ＋ 那道闸**接进 CI**
   ⇒ ⇒ 闸 **13/13** ／自检 **14/14** ／五道真文件真变异各恰好一条红）⇒ ⇒ **剩下的是「字段形状」那一层**
   （`RUN_FINISHED` 的 outcome 形状、`Interrupt` 的八个字段）⇒ ⇒ 下一刀的自然候选。
