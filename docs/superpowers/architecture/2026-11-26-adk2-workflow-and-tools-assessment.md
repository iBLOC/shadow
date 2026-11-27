# ADK 2.0 工作流 × 工具面评估：「工具是不是工作流的一部分」

> **日期**：2026-11-26 ｜ **性质**：读数型评估（**零生产代码改动**）
> **触发**：用户逐字（「adk2.0 的 workflow 我们是否已经完全支持　tools 也是 workflow 的一部分　评估我们现在内置的工具是否都转化成了 workflow 的一部分」）
> **ADK 侧权威**：官方文档一手（adk.dev/2.0/ 及六篇子文档）＋ 仓内官方词表快照（google/adk-go@dfe94f9cb4e8）
> **我们侧权威**：源码位置 ＋ **真编译探针读数**（隔离副本，16 种节点 × 生产注册表）
> **续**：父仓 U+3916 条之前那把「ADK 2.0 workflow 图兼容评估」（2026-11-18）—— 本条是它的**第二次实测**，逐条订正了它。

---

## 0. 结论先行（两句 ＋ 四个数字）

1. **「ADK 2.0 的 workflow」我们不是「完全支持」**：**引擎侧基本到位**（synapse 的 2.0 引擎 42 条判据全绿，路由排他／多路路由／节点级重试／节点级超时／HITL 暂停恢复／隔离作用域全都有），**节点侧只装上了三分之一**（16 种节点里**生产能编出来的只有 6 种**），**端脑 flow 面与对话面仍是两个世界**。
2. **「工具是 workflow 的一部分」—— 我们内置的工具一个都没转化**过去：ADK 2.0 的引擎里有 ⟪ToolNode⟫（工具即节点）这一族，**零构造点**；端脑的 ⟪FlowValidationError::UnknownTool⟫（原话：「tool_name '…' not found in telencephalon tool registry」）**零构造点**；flow 面对端脑工具注册表的引用**零处**。
3. 四个数字：**16** 种节点声明 ／ **6** 种生产能编 ／ **9** 种装不上 ／ **5** 个 ⟪llm⟫ 节点参数被悄悄丢掉。
   ⚠️ **这三个数字已被两刀改写**（**以今天为准**：**15** 种生产能编 ／ **1** 种装不上〔只剩 ⟪plugin⟫〕／ **0** 个参数被丢）⇒ ⇒ 详见下面两段状态更新 ＋ ⟪2026-11-26-adk2-workflow-node-params.md⟫。

> ⚠️ **订正（2026-11-26 当天，实施刀）**：本文下面写的 ⟪FlowError::UnknownTool⟫
>   **是误名** ⇒ ⇒ 那个变体**根本不存在** ⇒ ⇒ 真变体是
>   ⟪FlowValidationError::UnknownTool⟫（⟪src/flow/error.rs:73⟫）⇒ ⇒ 因此
>   「零构造点」这件事**从来就被量错了**（上一刀的闸 F6 量的是一个不存在的字面
>   ⇒ ⇒ **假零**）⇒ ⇒ 详见 ⟪2026-11-26-adk2-workflow-tool-node.md⟫。
>
> ⚠️ **状态更新（2026-11-26 当天，实施刀）**：本文 §5 的 **P0①（tool 节点接到
>   端脑工具注册表）已经落地** ⇒ ⇒ 「装不上」的 **9 种降成 8 种** ⇒ ⇒
>   端脑 flow 面与对话面**不再是两个世界**（工具面合上了第一格）⇒ ⇒
>   「一个都没转化」这句话**只对本文写作当时成立**。
>
> ⚠️ **状态更新（2026-11-26 当天，第二刀）**：**P0②（其余带配置的节点装上）**
>   与 **P0③（⟪llm⟫ 六格参数逐格生效）** **都已经落地** ⇒ ⇒ 「装不上」的
>   **8 种降成 1 种**（**只剩 ⟪plugin⟫** —— 端脑**压根没有插件面** ⇒ ⇒ 没有承载体）
>   ⇒ ⇒ ⟪llm⟫ 被丢的参数 **5 ⇒ 0** ⇒ ⇒ **参数面合上了** ⇒ ⇒
>   详见 ⟪2026-11-26-adk2-workflow-node-params.md⟫。
>
> ⚠️ **状态更新（2026-11-27，第四刀）**：**P0④（⟪plugin⟫ 节点没有承载体）**
>   **已落地** ⇒ ⇒ 选的是**「明确退役」**（**不建**插件面 —— 整个生态**查无承载体**）
>   ⇒ ⇒ 退役名单住在 ⟪src/flow/schema/availability.rs⟫（**唯一真相源**）
>   ⇒ ⇒ canonical 目录每一种带 **available** 一格 ⇒ ⇒ **「在册」（wire schema 收）
>   与「可达」（真能编出来）分成两格** ⇒ ⇒ 客户端**只画可达的**、
>   服务端**存不进去**退役的那种（**422**，建图那一刻就说清是「退役」而不是「漏装配」）
>   ⇒ ⇒ 父仓闸加 **B9「目录不许承诺它做不到的事」**
>   ⇒ ⇒ 详见 ⟪2026-11-27-adk2-workflow-reachability.md⟫。
>
> ⚠️ **第二刀翻出来的更贵的一层**：**「装上了」与「可达」是两格** ⇒ ⇒
>   knowledge／skill 打的两个路由**端脑压根没有** ⇒ ⇒ 装上了也是 404
>   ⇒ ⇒ 「有文件没装配」只是第一层 ⇒ ⇒ **第二层是「装配了但指向一个不存在的东西」**
>   ⇒ ⇒ 而那一层**更贵**（看着像通了）。
>
> ⚠️ **状态更新（2026-11-27，第三刀）**：**「在册」还分两格** —— 服务端那一格做实了
>   （15 种能编、参数逐格生效）⇒ ⇒ 而**客户端那一格一直是空的**：两个画布
>   （桌面端 Studio ＋ 端脑仓 apps/editor）都停在 2026-09-25 那次搬家**之前**
>   ⇒ ⇒ 产出 parietal 那一族 ⇒ ⇒ 与服务端 16 种**零重叠**⇒ ⇒ **用户画的图服务端不认**
>   ⇒ ⇒ 第三刀把 canonical 定案（服务端那一份）＋ 端脑导出目录 ＋ 画布照着它画
>   ⇒ ⇒ 详见 ⟪2026-11-27-adk2-workflow-authoring-surface.md⟫。
>
> ⚠️ **第三刀翻出来的第三格**：「在册（服务端）／在册（客户端）／**可达**」是**三格**
>   ⇒ ⇒ 每一格要单独量、单独钉 ⇒ ⇒ 上一刀的读数**没有覆盖**客户端那一格。

---

## 1. 问的是什么

用户问的是两件事，它们**不是同一件事**：

| | 问法 | 真正的判据 |
|---|---|---|
| ❶ | 「ADK 2.0 的 workflow 我们是否完全支持」 | **引擎能力** ＋ **节点装配** ＋ **线上形状**，三层分别量 |
| ❷ | 「tools 也是 workflow 的一部分……内置的工具是否都转化成了 workflow 的一部分」 | **内置工具清单** 逐一对照 **工作流可达性** |

⚠️ 这两件事**很容易被一句「支持 ADK 2.0」糊过去** ⇒ ⇒ 而本仓的现状恰好就是那句话最像真的、而两件事**其实都没成**。

---

## 2. ADK 2.0 侧：官方口径（三格）

| 官方那一族 | 官方口径（2026-11-26 复核，与 11-18 那次一致） |
|---|---|
| **图工作流** | ⟪Workflow(name=…, edges=[…])⟫；edges 是「行」：一行链 ⟪("START", a, b, c)⟫ 顺序执行；一行路由 ⟪(router, {"BUG": h1})⟫ 分发。**节点类型包含 Tool**（工具即节点）—— 这是 ❷ 的官方根据。 |
| **路由** | 节点发出路由值（Python ⟪Event(route=[…])⟫／TS ⟪createEvent({route})⟫）；**多路由 ⇒ 多分支同时放行**；⟪DEFAULT_ROUTE⟫ 兜底未命中值。 |
| **韧性三件套** | 节点级重试（⟪RetryConfig{max_attempts, initial_delay, exceptions[]}⟫）、节点级超时（每次尝试）、**HITL 暂停／恢复**（⟪RequestInput⟫ ＋ ⟪rerunOnResume⟫ 两态 ＋ 自动 checkpoint）。 |

⚠️ **官方词表已落成仓内快照**：⟪fixtures/adk2/adk2_official_vocab.json⟫（⟪scripts/refresh-adk2-upstream-vocab.mjs⟫ 的产物，取自 google/adk-go@dfe94f9cb4e8）⇒ ⇒ 官方词表闸 ⟪check-adk2-official-names.mjs⟫ **17/17 绿**（本轮实测）。

---

## 3. 我们侧：三层现状

### 3.1 引擎层（synapse src/adk/workflow/）—— **基本到位**

本轮实测：⟪cargo test --offline --lib adk::workflow⟫ ⇒ **42 过 / 0 红**。逐条读数摘录：

| 官方那一族 | 我们这侧的真判据 | 读数 |
|---|---|---|
| 路由**排他**（没命中的分支要被跳过） | ⟪routing_activates_only_the_matching_branch⟫ | ✔ |
| 多路由同时放行 | ⟪multi_route_dispatches_to_every_matching_branch⟫ | ✔ |
| 兜底路由 | ⟪default_route_catches_unmatched_values⟫ | ✔ |
| 节点级重试 | ⟪retry_policy_retries_until_success⟫／⟪retry_policy_exhausted_returns_the_error⟫ | ✔ |
| 节点级超时 | ⟪node_timeout_fails_the_node⟫ | ✔ |
| HITL 暂停／恢复 | ⟪human_node_interrupts_and_handoff_resumes⟫／⟪handoff_delivers_the_human_reply_to_the_next_node⟫／⟪an_answer_carrying_the_pending_id_resumes_the_run⟫ | ✔ |
| 并行分支隔离 | ⟪branch_isolation_hides_a_sibling_branch_write⟫／⟪join_merges_the_branch_states_into_the_parent_scope⟫ | ✔ |
| 会话状态跨节点 | ⟪state_is_shared_between_nodes⟫／⟪temp_state_keys_are_dropped_at_the_end_of_a_run⟫ | ✔ |
| 事件形状逐字对齐官方 | ⟪the_event_uses_the_official_wire_names⟫／⟪the_required_official_fields_are_always_on_the_wire⟫／⟪the_routes_on_the_wire_are_strings⟫／⟪the_invocation_id_is_one_per_run_and_honours_the_caller⟫／⟪the_official_platform_makes_events_replayable⟫ | ✔ |
| 流式出口 | ⟪sink_fires_while_the_run_is_still_going⟫／⟪workflow_agent_stream_carries_the_node_text_as_a_delta⟫／⟪workflow_agent_stream_reports_a_pause_as_paused_with_the_engine_id⟫ | ✔ |
| 环检测 | ⟪cycles_are_reported_as_deadlock⟫ | ✔ |

⇒ ⇒ **11-18 那份评估里「九格缺口」的引擎侧（路由真生效／重试／节点级超时／HITL）已经补上了** —— 这一刀把它**逐条订正**为「已到位」。

### 3.2 装配层（端脑 src/flow/）—— **只装上三分之一**

端脑的 flow 面**确实是 ADK 2.0 的图**（⟪src/flow/runtime/build.rs⟫）：

- 编译面：⟪synapse::adk::workflow::engine::Workflow⟫（**11-18 那份评估说的旧 BSP 图引擎 ⟪compose::graph⟫ 已经退场**）；
- 边：⟪Edge::routed⟫／⟪Edge::chain⟫，路由值用 ⟪Route::string⟫／⟪Route::default_route⟫；
- 隔离：⟪IsolationMode::Branch⟫（并行分支互不可见）；
- 节点策略：⟪NodeConfig::with_timeout⟫（节点级超时）＋ ⟪RetryConfig::with_initial_delay⟫（节点级重试）；
- HITL：⟪human⟫ 节点是**闸门**不是叶子（⟪AdapterNode::with_hitl⟫ ⇒ ⟪WorkflowError::Interrupt(RequestInput)⟫）＋ ⟪api/resume.rs⟫（官方 ⟪ResumeEntry⟫ 四字段 ＋ 按 id 配对 ＋ **键消费一次**）＋ 暂停时 checkpoint **落盘**（⟪PausedRun⟫）。

⚠️ **但「节点种类」这一格，生产装配只有五种**（⟪src/flow/adapter/registry.rs⟫ 的 ⟪with_default_adapters⟫）：

| 分类 | 节点种类 |
|---|---|
| **生产注册表装了**（5） | answer／variable／code／human／condition |
| **build.rs 特判**（1） | parallel（要 blob） |
| **装不上**（9） | **llm／lobe／skill／tool／loop／knowledge／http_request／plugin／subflow** |

⇒ ⇒ **运行级读数**（隔离副本真编译，见 §6）：16 种节点各放进一条最小 flow（start → probe → answer），用**生产注册表**真编一次 ⇒ ⇒ **6 种编得出来、9 种编不出来**，原话逐字：

⟪AdapterInstantiation { kind: "tool", name: "probe", message: "no adapter registered for node kind 'tool'" }⟫

（⟪llm⟫／⟪lobe⟫／⟪skill⟫／⟪loop⟫／⟪knowledge⟫／⟪http_request⟫／⟪plugin⟫／⟪subflow⟫ 同形。）

⚠️ **「装不上」的定义要说清**：那九个适配器**文件都在**（⟪src/flow/adapter/⟫ 下 llm／lobe／skill／mcp／http／knowledge／loop_node／subflow 八个文件）⇒ ⇒ **它们只是没被装进生产注册表** ⇒ ⇒ 缺的不是代码，是**装配**（带配置的那几个还需要配置来源）。

### 3.3 工具层（端脑 src/tools/）—— **和上面两层都不通**

| 那一族 | 装的是什么 | 线形 | 谁在用 |
|---|---|---|---|
| ⟪McpToolProvider⟫ | MCP 服务器的工具 | ⟪mcp:⟨server⟩:⟨tool⟩⟫ | ⟪ToolRegistry::dispatch⟫ |
| ⟪WasmToolProvider⟫ | 用户装的 WASM 叶区 | ⟪wasm:⟨name⟩⟫ | 同上 |
| ⟪WebToolProvider⟫ | web 能力面（按需挂载） | ⟪web_fetch⟫／⟪web_read⟫ | 同上（配置面没端点 ⇒ ⇒ **压根不挂** ⇒ ⇒ 模型看不见一个用不了的工具） |
| ⟪DeviceToolProvider⟫ | 设备工具 | —— | **已下线**（测试注释自认：「设备经 MCP 注册那条死路，本轮下线了」） |
| **客户端工具** | 设备声明、**设备执行**的那一族 | 由设备随消息带上来 | ⟪agent_loop⟫ |

⇒ ⇒ 全部挂在 ⟪ToolRegistry⟫（⟪src/tools/mod.rs⟫）⇒ ⇒ 而 ⟪ToolRegistry⟫ 只被**对话那条路**用（⟪src/tools/agent_loop.rs⟫，98 KB 的函数调用环）。

---

## 4. ❶ 答：「ADK 2.0 的 workflow 我们是否完全支持」

**不是。** 三层分别量：

| 层 | 官方那一族 | 我们 | 判定 |
|---|---|---|---|
| **引擎** | 图＋边＋路由＋重试＋超时＋HITL＋隔离＋事件形状 | synapse 2.0 引擎 42 条全绿 | ✔ **到位** |
| **装配** | 「ADK 2.0 的一切都是节点」 | 16 种里生产能编 6 种 | ✗ **装上三分之一** |
| **线上形状** | 官方事件／路由／interrupt 线形 | ⟪check-adk2-official-names⟫ **17/17 绿**；flow 面 ⟪check-flow-wire⟫ 十条 | ✔ **到位** |

⇒ ⇒ ⇒ **一句话**：**ADK 2.0 的「引擎」我们有了；ADK 2.0 的「图里能放什么」我们只有三分之一。**

---

## 5. ❷ 答：「内置的工具转化成了 workflow 的一部分吗」

**一个都没有。** 五条证据，逐条可查：

| # | 证据 | 位置 | 读数 |
|---|---|---|---|
| ❶ | ADK 2.0 引擎的 ⟪ToolNode⟫（工具即节点那一族）**零构造点** | synapse ⟪src/adk/workflow/node.rs:274⟫ | 全仓（synapse ＋ 端脑）⟪ToolNode::new⟫ 的调用点 **0**（同名另一族 ⟪thought::types::ToolNode⟫ 不算 —— 那是思维图那一族） |
| ❷ | 端脑 flow 的 ⟪FlowValidationError::UnknownTool⟫（原话「not found in telencephalon tool registry」）**零构造点** | 端脑 ⟪src/flow/error.rs:73⟫ | 全 flow 面 ⟪FlowValidationError::UnknownTool⟫ 构造 **0** ⇒ ⇒ **那条「端脑工具注册表」的路从来没接过** |
| ❸ | flow 面对端脑工具注册表的引用 **0** | 端脑 ⟪src/flow/⟫ 全目录 | ⟪ToolRegistry⟫／⟪tool_runtime⟫ 命中 **0**；⟪AppState⟫ 里**没有**工具注册表字段（工具注册表挂的是 ⟪lobes⟫ 的 ⟪tool_runtime⟫，对话那条腿专用） |
| ❹ | ⟪tool⟫ 节点**唯一**的适配器是 ⟪mcp.rs⟫（自称 kind="tool"）⇒ ⇒ 它只能调 **MCP 那一族**工具（走 HTTP 回端脑），够不着 WASM／web／客户端工具；而且它**没在生产注册表里** ⇒ ⇒ ⟪tool⟫ 节点在生产上**编不出来** | 端脑 ⟪src/flow/adapter/mcp.rs:39⟫ | 见 §3.2 的真编译读数 |
| ❺ | 对话那条路的工具**全部**走 ⟪agent_loop⟫ 的**函数调用环**（LLM 发 tool_call ⇒ 环里 dispatch ⇒ 结果喂回模型）⇒ ⇒ **不经过工作流引擎** ⇒ ⇒ 图里没有这些工具的位置 | 端脑 ⟪src/lobes/mod.rs:837⟫ ＋ ⟪src/tools/agent_loop.rs⟫ | 对话那条腿的调用点逐字 |

⚠️ **还有一处「声明了但不生效」**：⟪llm⟫ 节点的 ⟪LlmParams⟫ 有 **6** 个参数（model／system_prompt／user_message_template／temperature／max_tokens／**tools**），而 ⟪src/flow/adapter/llm.rs⟫ 的请求体**只读 model** ⇒ ⇒ **5 个被悄悄丢掉**（含 ⟪user_message_template⟫ 与 ⟪tools⟫）⇒ ⇒ 图上写的模板与工具，跑的时候**不生效** ⇒ ⇒ **失败长得像成功**。

⚠️ **顺带**：⟪code⟫ 节点至今是**直通桩**（返回入参原样）⇒ ⇒ 「动态节点」那一族（ADK 2.0 的 ⟪@node⟫／⟪ctx.run_node()⟫）**仍缺**。

---

## 6. 读数（分级 ＋ 权威等级）

| 级 | 内容 | 状态 |
|---|---|---|
| **文档级** | ADK 2.0 官方文档一手（六篇子文档）＋ 仓内官方词表快照（google/adk-go@dfe94f9cb4e8） | ✔ 本轮复核 |
| **判据级** | synapse ⟪cargo test --offline --lib adk::workflow⟫ ⇒ **42 过 / 0 红**；官方词表闸 **17/17**；本刀新闸 **11/11** ＋ 自检 **13/13** | ✔ |
| **运行级** | **16 种节点 × 生产注册表**真编译探针（隔离副本）⇒ ⇒ **6 编译得出／9 编译不出**，原话逐字 | ✔ |
| **编译级** | 隔离副本 ⟪cargo test --offline --test flow_node_kind_matrix_probe⟫ ⇒ 编译通过（**31.55 s**） | ✔ |
| **闸级** | 纪律闸**没有一条**指向本刀（红的那 10 条全在**别人在飞面**的六道闸：external-tools／l10n-generated-sync／memory-layer-surface／neuron-accel-chain／tts-voice-surface／client-tools）；YAML 闸 **40 文件零违规** | ✔（本刀零违规） |
| ⚠️ **流水线级** | 本轮**未提交** ⇒ ⇒ CI 没跑过这一刀 | ✘ |
| ⚠️ **真机级** | 这一刀是**源码面评估**（不涉及设备）⇒ ⇒ **不适用**（不是「欠」，是「不在这条轴上」） | —— |

### 6.1 探针复现方式（隔离副本）

⚠️ **端脑仓当前编译不过**（⟪src/api/images.rs:329⟫ 的类型不匹配 ⇒ **别人在飞面的「图参考生成」半成品**，与 flow 零交集）⇒ ⇒ 所以走隔离副本：

⟪powershell
# ① 复制端脑（不含 target／.git）到仓内 .local/
robocopy C:\Projects\iBLOC\telencephalon C:\Projects\iBLOC\shadow\.local\teleph-flow-probe /E /XD target .git
# ② 路径依赖改绝对路径（../synapse → C:/Projects/iBLOC/synapse，其余同理）
# ③ 副本里修掉在飞面的那处类型错（generate_with_reference(&state, …)）
# ④ 探针放在 tests/flow_node_kind_matrix_probe.rs（每种节点各编一次）
$env:CARGO_TARGET_DIR='C:\Projects\iBLOC\telencephalon\target'   # 复用依赖缓存
cargo test --offline --manifest-path …\teleph-flow-probe\Cargo.toml --test flow_node_kind_matrix_probe -- --nocapture
⟫

---

## 7. 六处真撞（这一刀自己撞出来的）

1. **「schema 里有」≠「生产装得上」** —— 九种节点在生产注册表下**编不出来**，而**编译不报错、测试全绿、闸也全绿** ⇒ ⇒ 因为**没有一条测试从生产注册表出发把 16 种节点各编一遍** ⇒ ⇒ 通形：**「声明」与「装配」是两格**；只判声明那一格 ⇒ ⇒ 永远绿。
2. **「有适配器文件」≠「有生产适配器」** —— ⟪adapter/mcp.rs⟫ 自称 kind="tool" ⇒ ⇒ 读目录时**看起来**「tool 节点有适配器」⇒ ⇒ 其实它没进生产注册表，**而且**它只能调 MCP 那一族工具 ⇒ ⇒ 通形：**「文件存在」与「被装配」是两格**；而且**同名 kind 可能来自另一个族**（mcp 的 tool ≠ 端脑工具注册表的 tool）。
3. **「参数声明了」≠「参数生效」** —— ⟪llm⟫ 节点六格参数只生效一格 ⇒ ⇒ 图上写模板、跑的时候不生效 ⇒ ⇒ 通形：**schema 的参数要在适配器里逐格对上**（本刀把它做成闸里的 F2）。
4. **「承载体留了」≠「接上了」** —— synapse 有 ⟪ToolNode⟫（零构造点）、端脑有 ⟪FlowValidationError::UnknownTool⟫（零构造点）⇒ ⇒ 两边都留了**「将来要用的那一格」**⇒ ⇒ 而**零构造点这件事本身没有任何闸会红** ⇒ ⇒ 本刀把「零构造点」做成闸里的 F5／F6。
5. **尺子自己的毛病（真跑自曝）** —— B1 第一版钉「⟪synapse::adk::workflow::engine::Workflow⟫」那个完整串，而真源码写的是 ⟪use synapse::adk::workflow::engine::{Edge, IsolationMode, Workflow};⟫ ⇒ ⇒ **尺子量的是 import 形状，不是「用没用 ADK 2.0 引擎」这件事** ⇒ ⇒ 改成钉**模块路径** ⇒ ⇒ 通形：**判行为就判行为，别判某个写法**。
6. **闸的自检逮到「一处改动撞两条」** —— F1（生产装配）与 F3（装不上的那一组）是**同一份事实的两面**（装一个适配器 ⇒ ⇒ 两格同时变）⇒ ⇒ 拆成两条 ⇒ ⇒ 自检的「恰好一条红」不成立 ⇒ ⇒ 尺子在教人同时改两处 ⇒ ⇒ 并成**一条矩阵判据**（三格一起动、一次报警）。

---

## 8. 仍然欠着的 ＋ 下一刀清单

| 优先级 | 欠账 | 落点建议 |
|---|---|---|
| **P0**（**已落地** 2026-11-26） | ⟪tool⟫ 节点接到**端脑工具注册表**（不是只 MCP 那一族） | **已做**：新增 ⟪ToolAdapter⟫（读 ⟪ToolRegistry::dispatch_as⟫，带 ⟪Surface::Flow⟫ ＋ ⟪Principal::Admin⟫ ＋ 会话 id）＋ ⟪FlowValidationError::UnknownTool⟫ 那个变体**在编译期有了构造点**；详见 ⟪2026-11-26-adk2-workflow-tool-node.md⟫ |
| **P0**（**已落地** 2026-11-26 第二刀） | 生产注册表装上那**九种**（带配置的那几个要有配置来源） | **已做**：上一刀落的**工厂**（按节点参数构建）＋ 这一刀的**六条工厂**（llm／knowledge／http_request／lobe／skill／tool）＋ **build.rs 两个特判**（subflow／loop 要 blob ⇒ ⇒ 走不了同步工厂）⇒ ⇒ 装不上 **9 ⇒ 1**（只剩 ⟪plugin⟫）；详见 ⟪2026-11-26-adk2-workflow-node-params.md⟫ |
| **P0**（**已落地** 2026-11-26 第二刀） | ⟪llm⟫ 节点六格参数逐格生效（尤其 ⟪user_message_template⟫ 与 ⟪tools⟫） | **已做**：六格全部落到请求体 ＋ ⟪tools⟫ 那一格**自带工具环**（回什么工具调用 ⇒ ⇒ 经 ⟪ToolRegistry::dispatch_as⟫ 派发 ⇒ ⇒ 同一道策略门 ⇒ ⇒ 再喂回去）⇒ ⇒ 被丢的参数 **5 ⇒ 0** |
| **P0**（**已落地** 2026-11-27 第四刀） | ⟪plugin⟫ 节点**没有承载体**（端脑压根没有插件面） | **已做**：选**「明确退役」**（不建插件面 ⇒ ⇒ 整个生态查无承载体）⇒ ⇒ 退役名单是**唯一真相源**（⟪src/flow/schema/availability.rs⟫）⇒ ⇒ 目录每一种带 **available** 一格（**在册**／**可达**两格）⇒ ⇒ 客户端**只画可达的**＋ 编译期 ⟪UnsupportedKind⟫（**退役**与**漏装配**长得不一样）＋ ⟪POST /api/flows⟫ **存之前就拒**（422）＋ 父仓闸 **B9**；详见 ⟪2026-11-27-adk2-workflow-reachability.md⟫ |
| **P0**（**已落地** 2026-11-27 第五刀＋第六刀＋第七刀） | ⟪lobe⟫ 节点的 ⟪max_tokens⟫ 是「**送到**」不是「生效」 | **已做**：**「送到」与「生效」分成两格** ⇒ ⇒ 端脑**原生叶区真生效**（⟪extract_max_tokens⟫ 两读法 ⇒ ⇒ 两条聊天路的**请求体**里真的有那一格 ⇒ ⇒ 真 socket 抓请求体为证）⇒ ⇒ 远端形态「送到可证／对面读得到可证（B11）／**prefrontal 支线真消费**（B12：入口唯一读法 → ⟪process_with_tools_capped⟫ → provider 请求体，真 socket 为证）／**叶区那一族真消费**（B13：temporal 直送＋翻译两条路／parietal 对话模型那条路／occipital VLM 顶上那条腿——存量默认 512／1024 逐字保留）⇒ ⇒ 父仓闸 **B10**（原生真生效）＋ **B11**（对面有唯一读法）＋ **B12**（对面真消费）＋ **B13**（叶区真消费）；详见 ⟪2026-11-27-adk2-workflow-max-tokens-effectiveness.md⟫ ＋ ⟪2026-11-27-adk2-workflow-max-tokens-remote-carrier.md⟫ |
| **P1**（**新欠** 2026-11-26 第二刀） | ⟪http_request⟫ 默认**只准打回环**（SSRF 门） | 要放开是**产品决定**（schema 里那一格还没有） |
| **P1**（**已落地** 2026-11-27 第三刀） | 桌面端 Studio（5 节点）与服务端 schema（16 种）**对不上** ⇒ ⇒ 编辑器画的图跑不了 | **已做**：**canonical 定案＝服务端那 16 种**（parietal 自己的 AGENTS.md 写着 workflow schema ＋ runtime 已于 2026-09-25 迁往 telencephalon ⇒ ⇒ 客户端抄的那份**已经没人认**）⇒ ⇒ 端脑新增 ⟪GET /api/flows/schema⟫ 导出目录 ⇒ ⇒ 桌面端画布**照着它画**（客户端不再有清单）＋ 真接 ⟪POST /api/flows⟫ ⇒ ⇒ 端脑仓 ⟪apps/editor⟫（第二个画布副本）**明确退役**；详见 ⟪2026-11-27-adk2-workflow-authoring-surface.md⟫ |
| **P1** | ⟪code⟫ 节点仍是直通桩 | 真跑（宿主语言动态节点那一族） |
| **P2** | 工作流节点里能调**客户端工具**（设备执行那一族） | 需要设备那条腿在图里有位置 |
| **P2** | 工作流面与对话面**合流**（今天一个走图、一个走函数调用环） | 这一族是「大合流」，不宜与上面几条混着做 |

⚠️ **本条只落评估与尺子** —— **没有动任何生产代码**（端脑／synapse／桌面端／移动端零改动）⇒ ⇒ 上面那张表是**下一刀**的清单，不是本刀的完成度。
⚠️ **后续几刀已经把其中五条销了**（P0①／P0②／P0③／P0④／P0⑤——P0⑤ 的「对面生效」一段第六刀接续：prefrontal 支线真消费已落，**叶区那一族消费仍是 P0 主线欠账**）⇒ ⇒ 以 ⟪2026-11-26-adk2-workflow-tool-node.md⟫ ＋ ⟪2026-11-26-adk2-workflow-node-params.md⟫ ＋ ⟪2026-11-27-adk2-workflow-reachability.md⟫ ＋ ⟪2026-11-27-adk2-workflow-max-tokens-effectiveness.md⟫ ＋ ⟪2026-11-27-adk2-workflow-max-tokens-remote-carrier.md⟫ 为准。

---

## 9. 参考

- ADK 2.0 入口：https://adk.dev/2.0/ ｜ 图工作流 https://adk.dev/graphs/ ｜ 路由 https://adk.dev/graphs/routes/ ｜ 人机介入 https://adk.dev/graphs/human-input/ ｜ 重试与超时 https://adk.dev/graphs/retry/
- 官方词表快照：⟪fixtures/adk2/adk2_official_vocab.json⟫（google/adk-go@dfe94f9cb4e8，2026-11-19 取）
- 我们侧：
  - 引擎：synapse ⟪src/adk/workflow/{engine,node,route,event,state}.rs⟫
  - 装配：端脑 ⟪src/flow/{schema/kinds,adapter/registry,runtime/build}.rs⟫
  - 工具：端脑 ⟪src/tools/{mod,agent_loop,intercept,web_provider}.rs⟫
  - 线上形状闸：父仓 ⟪scripts/check-flow-wire.mjs⟫（十条）＋ ⟪scripts/check-adk2-official-names.mjs⟫（十七条）
  - **本刀的尺子**：父仓 ⟪scripts/check-adk2-workflow-tools.mjs⟫（二十一条 ＋ 三十七格自检）
