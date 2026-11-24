# ADK 2.0 兼容评估：ADK 2.0 的执行图 vs 我们的 workflow

> **评估日期**：2026-11-18 ｜ **性质**：读数型评估（**零生产代码改动**）
> **ADK 侧权威**：官方文档一手（`https://adk.dev/2.0/` 及六篇子文档），不是二手博客
> **我们侧权威**：仓内代码位置 ＋ 一次真实探针实测（2 场景 × 5 轮）

---

## 0. 结论先行（四句）

1. **范式同构** —— ADK 2.0 的 Workflow Runtime 与我们的 workflow 引擎是**同一种范式**：节点 ＋ 边 ＋ 显式路由，把确定性代码与 LLM 混在同一张图里执行。
   「像」像在**骨架**，不在**实现成熟度**：ADK 2.0 有九格语义我们缺，我们则多一格 ADK 没有（**flow learner**）。
2. **不能直接采用** —— 我们脑栈**全是 Rust**（端脑／海马体／前额叶／顶叶／synapse／neuron…），ADK 2.0 官方 SDK 只有 Python／TypeScript／Go／Kotlin／Java，**没有 Rust SDK**。
3. **现实路径两条** —— ① **语义借鉴**（按 ADK 2.0 的语义把缺的那九格补到 Rust 栈上）② **协议层互操作**（A2A ＋ MCP ⇒ 外部 ADK agent 作为一个**叶区**接进端脑）。
4. **评估副产品（已实测）** —— 我们自己的**条件路由在两层都是空的**：编译器层把 condition 节点剔出图、引擎层根本没有「否决／跳过」原语 ⇒ **「工作流有分支」这件事在我们这儿目前不成立**。

---

## 1. ADK 2.0 一手事实（官方文档）

### 1.1 版本与时间线

| 语种 | 版本 | GA 日期 | 官方注记 |
|---|---|---|---|
| Python | v2.0.0 | **2026-05-19**（I/O） | Workflow Runtime 首发 |
| Go | v2.0.0 | **2026-06-30** | `workflow` 包 ＋ `workflowagent.New` |
| TypeScript | v2.0.0 | **2026-08-21** | 节点重试／超时 API 标 experimental |
| Kotlin | 图工作流 v1.5.0 | — | **实验性**（ExperimentalWorkflowApi） |

### 1.2 官方把编排分成三种风格（并在往图上收敛）

- **Graph-based workflows**（`/graphs/`）—— 声明式图 ＋ 显式路由。
- **Dynamic workflows**（`/graphs/dynamic/`）—— 用宿主语言写循环／条件／递归。
- **Prebuilt workflow agents**（sequential／parallel／loop）—— **Python 与 TS 已 deprecated**，官方自己说「新代码请用图」。

### 1.3 图的形状（官方原话口径）

- 定义：`Workflow(name=..., edges=[...])`；**edges 是「行」**：
  - 一行链：`("START", a, b, c)` ⇒ 顺序执行；
  - 一行路由：`(router, {"BUG": h1, "CUSTOMER_SUPPORT": h2})` ⇒ 路由分发。
- 节点类型：**Agent**（LlmAgent 直接进图）／**Function node**（`node()`、`FunctionNode`、Go `workflow.NewFunctionNode`）／**Tool**／**人机节点**；Go 另有 **EmittingFunctionNode**、**AgentNode**、**DynamicNode**、**JoinNode**（fan-in 屏障）。
- 路由机制：**router 节点发出路由值**（Python `Event(route=[...])`／TS `createEvent({route})`／Go `ev.Routes = []string`）；
  - **多路由 ⇒ 多分支同时放行**（分类器可回多个类别）；
  - `DEFAULT_ROUTE` 兜底未命中值；
  - Go 侧 `StringRoute / IntRoute / BoolRoute`。
- 数据流：**上一个节点的返回值就是下一个节点的入参**（`event.output`）⇒ 官方口径「不需要写 session state」；`inputSchema/outputSchema`（Zod／Pydantic）约束形状；`ctx.state.set/get` 带作用域（`temp:` 前缀＝会话级临时）。
- agent 进图规则：**默认 `single_turn`**；`chat` 模式 agent **只能直接跟在 START 之后**（它吃对话历史，不吃节点入参）。

### 1.4 韧性三件套（ADK 2.0 的招牌，也是我们最缺的三格）

| 能力 | ADK 2.0 口径 |
|---|---|
| **节点级重试** | `RetryConfig{max_attempts, initial_delay, exceptions[]}` 挂在节点上；**没配重试策略的节点不重试**；`ctx.attempt_count` 可见 |
| **节点级超时** | `timeout`（**每次尝试**的上限），超时以 `NodeTimeoutError` 出现，可被重试策略捕获 |
| **HITL 暂停／恢复** | `RequestInput{message, payload, response_schema}` 让图暂停；恢复两态：`rerunOnResume=true`（**re-entry**：节点体重跑，已完成子节点从 checkpoint 跳过）／`false`（**handoff**：用户回复直接交给下游，被中断节点不再跑，**叶节点默认**） |
| **自动 checkpoint** | 动态工作流「成功的子节点在恢复时自动跳过 ⇒ 复杂逻辑默认可持久可恢复」 |

Go 侧对应物：`workflow.NewRequestInputEvent` ＋ 返回 `workflow.ErrNodeInterrupted`；动态编排用 `workflow.ResumeOrRequestInput`；重试用 `workflow.DefaultRetryConfig()` ＋ `ShouldRetry`。

### 1.5 1.x → 2.0 的破坏性变更（官方逐条列的）

- **事件 schema**：Python 加 `node_info`／`output`；TS 加 `output`／`route`／`nodeInfo`／`isolationScope`；Go 加 `IsolationScope`／`Routes`／`RequestedInput`／`Output`／`NodeInfo`。
  ⇒ 自定义 session 存储的**刚性列**要改；下游若做 `additionalProperties:false` 的严格 JSON 校验**会拒收**。
- **BaseAgent 继承 BaseNode**：1.x 里 `_run_async_impl()`／`generate_content()` 的自定义覆盖会被**静默忽略**（改用 `BeforeAgentCallback/AfterAgentCallback`）。
- **不许手工 append 事件**：直接 `session.events.append()` 会绕过图引擎、破坏确定性；事件必须由节点 yield。
- **自动重试的陷阱**：工具里留 `except Exception:` 会**永久关掉**该步的重试；`except BaseException` 会吞掉 `NodeInterruptedError` ⇒ **HITL 暂停失效**。
- Go：模块路径大版本（`google.golang.org/adk/v2`）、`session.NewEvent` 要 `context.Context` 首参。
- TS/Python：`SequentialAgent/ParallelAgent/LoopAgent` 已 deprecated；**`Workflow` 目前不能作为 LlmAgent 的 sub-agent**。

### 1.6 协作模式（`/workflows/collaboration/`）

| | `chat`（默认） | `task` | `single_turn` |
|---|---|---|---|
| HITL | 完全对话 | 仅澄清 | **不允许** |
| 控制流 | 手动交回 | 完成即自动回父（依赖 `finish_task`） | 立刻返回 |
| 并行 | 不支持 | 不支持 | **支持** |

⚠️ 官方注记：**task 模式在 Python 2.0.0 的图工作流里被禁用**（未来再开）。task／single_turn 各跑在自己的 **session 分支** ⇒ 并行时互不可见对方事件。已知限制：task 模式 agent 必须是叶子。

---

## 2. 我们的 workflow 是什么（实测，三层 ＋ 一条脑级路由）

### 2.1 `synapse::compose::graph` —— 共享运行时（Rust）

DAG channel（`AllPredecessor`）＋ Pregel channel（`AnyPredecessor`）；`add_edge`／`add_branch`／`add_conditional_edge`；`max_steps`（默认 100）；编译选项里有 `interrupt_before_nodes`／`interrupt_after_nodes`；**checkpoint 数据结构齐全**（`CheckPointStore` 内存／文件 ＋ `CheckPoint{channels, inputs, state, rerun_nodes, sub_graphs, interrupt_id2_addr, interrupt_id2_state}`）—— 但这套**中断机制没被 flow 层接上**。

### 2.2 `telencephalon/src/flow/` —— 通用图工作流引擎（客户端走 `/api/flows*`）

- **schema**：**16 种节点 kind**（start／answer／llm／lobe／skill／tool／code／condition／loop／parallel／variable／knowledge／http_request／plugin／human／subflow）；边带 `when`／`branch`／`to_port`；变量与表达式（`{{input.x}}`／`{{var.y}}`／`{{node.z}}`）；provenance。
- **编译器**：validate（单 start、至少一个 answer、边端点存在、分支标签已绑定）＋ build（解析适配器 → synapse 图）。
- **执行器**：有界 BSP 遍历；`ParallelPolicy{max_concurrency=16, per_node_timeout_ms, join_mode, failure_mode, min_success}`；取消令牌。
- **14 个适配器**：llm／lobe／skill／a2a／mcp／http／knowledge／tool／code／variable／answer／human／condition／loop／parallel／subflow。
- **tracer**：逐节点 trace 行 ＋ 质量分 → `trace.jsonl`。
- **learner（ADK 没有的那一格）**：聚合 trace → LLM 摘要 → **draft flow** → 人工 promote／reject → **发布成海马体「思维定式」**，跨 agent 复用。
- **API**：CRUD／run／executions／drafts／traces-ingest（`api/mod.rs:257` 已挂 `flow_router`）。

### 2.3 `telencephalon/crates/workflow-*` —— 顶叶遗留、编辑器面向

- `workflow-schema`：**5 种节点**（source／transform／agent／sink／**rule**）＋ DAG（三色 DFS 环检）＋ provenance（origin＝conversation／editor／task_trace，attempt_count＝「尝试→学习→固定」）。
- `workflow-runtime`：**只有 dry_run**（发 "would_source"／"would_prompt"／"would_write" 合成事件），注释自认「真叶区／真 agent 调用留给 v1.1」。
- `workflow-engine`：**真执行器**（dispatch key＝kind＋主配置 → 注册的 `NodeHandler`；上游产物合并喂下游）；**RuleNodeHandler 用 zen-engine（GoRules JDM）做 0-LLM 分支**，有真单测（27.3→notify／22→ignore／读上游产物）。
- ⚠️ **这整套 crates 在端脑服务端零引用**（`telencephalon/src` 里 grep `workflow_engine|workflow_schema|workflow_runtime` ＝ 0 命中）；全仓 `/api/workflow` ＝ 0 命中 ⇒ **编辑器画的图没有服务端接口接收**。
- 桌面端 `WorkflowStudioPage.tsx` 产出的正是这套 5 节点 schema（自研 SVG 连线、localStorage 存、JSON 导出）。

### 2.4 叶区调度 —— 脑级 workflow

端脑 `src/lobes/`（task_store／scheduler／model_resolution／intent…）＋ `src/a2a/skill_router.rs`（skill→叶区 A2A 路由）＋ `src/tools/intercept.rs`（工具拦截）＋ `src/mcp/`／`src/wasm/`。

---

## 3. 逐条对照（ADK 2.0 ↔ 我们）

| # | 能力 | ADK 2.0 | 我们 | 判定 |
|---|---|---|---|---|
| 1 | 图＋边＋显式路由 | `Workflow(edges=[...])` ＋ route 事件 | `src/flow` 的 nodes/edges ＋ branch 标签 | 骨架同，**路由不生效**（§5） |
| 2 | 节点即 agent（统一运行时） | BaseAgent extends BaseNode；裸 agent 与整张图同一引擎 | `llm` 适配器只是把入参 POST 到 `/v1/chat/completions`（无工具、无 agent loop、无 mode） | ✗ 缺 |
| 3 | 路由值由节点发出（可多路） | `Event(route=[...])`，多路并行放行，DEFAULT_ROUTE 兜底 | 编译器把 branch 标签**写死成常量**；`edge.when`／`to_port` **全仓无人读** | ✗ 缺 |
| 4 | fan-out／fan-in | 并行分支 ＋ **JoinNode 屏障** | `parallel` 节点 join_mode＝all／any／race（**有真单测**） | ✔ 有（join 在节点内，非引擎级屏障） |
| 5 | 循环 | LoopAgent 已 deprecated ⇒ 建议动态工作流 | `loop` 节点固定跑 max_iterations，**condition_expression 从不求值** | ✗ 半缺 |
| 6 | 动态节点（宿主语言） | `@node`／`NewDynamicNode` ＋ `ctx.run_node()` | `code` 适配器**原样返回入参**（桩） | ✗ 缺 |
| 7 | 节点级重试 | `RetryConfig{max_attempts, initial_delay, exceptions[]}` | **全仓 0 处**（flow ＋ crates 都搜过） | ✗ 缺 |
| 8 | 节点级超时 | `timeout`（每次尝试）＋ `NodeTimeoutError` | `per_node_timeout_ms` 是**全流程一个值**，不是每节点 | △ 半 |
| 9 | HITL 暂停／恢复 | RequestInput ＋ rerunOnResume 两态 ＋ 自动 checkpoint | `human` 适配器＝**桩**（"not yet implemented (planned for M3)"）；synapse 有 checkpoint 结构但没接 | ✗ 缺 |
| 10 | 会话状态 | `ctx.state`（带作用域，`temp:` 前缀） | `FlowContext.variables` 存在，但每个节点拿的是**新建的空 ctx**（nil id） | ✗ 形似神不似 |
| 11 | 数据流 | 上游 output ⇒ 下游 input（不写 session state） | synapse channel：节点只拿**第一个**上游的值（`source_keys[0]`） | △ 半 |
| 12 | 节点 schema | `inputSchema/outputSchema`（Zod／Pydantic） | `FlowNode.outputs` 有类型，**编译期不校验入参** | △ 半 |
| 13 | 协作模式 | chat／task／single_turn（task 在图工作流里被禁用） | 无等价模式 | ✗ 缺 |
| 14 | 并行分支隔离 | task／single_turn 各自 session 分支 | 无 | ✗ 缺 |
| 15 | MCP | managed MCP servers | 端脑 `src/mcp/`（transport／store／server／runtime／instance_manager） | ✔ 有 |
| 16 | A2A | 原生 | `synapse::a2a` ＋ 端脑 a2a_gateway ＋ skill_router | ✔ 有（更贴我们的叶区模型） |
| 17 | 可观测 | tracing／metrics／traces ＋ 评估套件 | flow tracer（逐节点 trace ＋ 质量分）＋ **learner** | ✔ 有，且多一格「学习」 |
| 18 | 声明式持久化 | 代码里定义图 | JSON schema ＋ FileFlowBlob（flows/*.json）＋ traces/*.jsonl | ✔ 有 |
| 19 | 事件形状 | Event ＋ node_info／output／route／isolationScope | FlowEvent（NodeStart／NodeEnd／FlowError／FlowEnd） | △ 需方言层 |
| 20 | 官方 SDK 语言 | Python／TS／Go／Kotlin／Java | **全 Rust** | ✗ 直接采用不可行 |

---

## 4. 兼容路径评估

### 4.1 路径一：直接采用 ADK 2.0 —— **不可行**

实测依据：iBLOC 十二个仓里脑相关的**全是 Rust**（amygdala／diencephalon／encephalon／hippocampus／neuron／occipital／parietal／prefrontal／synapse／temporal／telencephalon…），Python 只在 benchmark，TS 在 desktop，Dart 在 mobile，**都不在脑栈里**。
⇒ 采用 ADK 2.0 ＝ 把 Rust 脑栈改写成 Python／Go ＝ 重写 ⇒ **否决**。

### 4.2 路径二：语义借鉴（**推荐**）—— 把 ADK 2.0 的九格补到 Rust 栈

我们**已经有对的位置**（schema／compiler／executor／adapters／trace／blob 都在位），缺的只是语义。按优先级：

| 优先级 | 补哪一格 | 落点建议 |
|---|---|---|
| **P0** | 路由真生效 | ① 引擎层加「否决／跳过」原语（现在 `report(edge, Null)` 只写数据不 `mark_done` ⇒ 拦不住）② 编译器层真求值 condition 表达式 ③ 分支边真的建出来 |
| **P0** | 节点级重试 | 节点配置加 `max_attempts / initial_delay / 可重试错误类型`；异常必须**向上抛**（别在适配器里吞） |
| **P1** | HITL 暂停／恢复 | 接上 synapse 已有的 `CheckPointStore` ＋ `interrupt_id2_*`；实现 handoff（默认）与 re-entry 两态 |
| **P1** | 节点级超时 | 现在只有一个全流程 `per_node_timeout_ms` ⇒ 改成节点级 |
| **P2** | 动态节点 | `code` 适配器真跑（现在是直通桩） |
| **P2** | 会话状态真跨节点 | `FlowContext` 真传下去（现在每个节点新建空 ctx，nil id） |
| **P3** | 多上游合并 | synapse channel 现在取 `source_keys[0]` ⇒ 改成合并／join 语义 |
| **P3** | 节点 schema 编译期校验 | 用上 `FlowNode.outputs` 的类型 |
| **P3** | 协作模式 | 若要做「协调者＋子 agent」，引入 chat／task／single_turn 语义（注意官方在图工作流里也禁了 task） |

### 4.3 路径三：协议层互操作 —— 「ADK agent 当我们的一个叶区」

ADK 2.0 支持 A2A ＋ MCP；我们也有（`synapse::a2a`／端脑 `src/mcp/`）⇒ 最小改造路径是：**把外部 ADK agent 注册成端脑的一个叶区**，由既有 `lobe`／`a2a` 节点 ＋ skill_router 调度。

⚠️ 三条限制要写进设计：
1. **只能传「最终产物」，不能直接传事件流** —— ADK 2.0 的 Event 带 `node_info/output/route/isolationScope`（Go 还多 `requestedInput`），与我们 `FlowEvent` 形状不同 ⇒ 需要一层**事件方言**（我们已有 `client-dialect`／`brain-route-surface` 两道闸在做同类的事）。
2. ADK 的 `Workflow` **不能**作为 LlmAgent 的 sub-agent ⇒ 只能作为**整段流程**接进来。
3. ADK 的 task 模式在图工作流里**被禁用** ⇒ 对外协作能力有限。

### 4.4 一句话结论

> **不换框架，换语义。** 我们和 ADK 2.0 是同一张地图上的两个人；差距不在「有没有图」，在**图里的分支、重试、暂停、状态**这四格还没有真语义。
> 与此同时，**ADK 2.0 值得抄的是那四格的语义与事件形状；不值得抄的是它的 SDK 与语言绑定**（我们没 Rust SDK 可用）。
> 而**我们多出来的那一格（learner：从轨迹蒸馏工作流并跨 agent 复用）是 ADK 2.0 目前没有的** —— 这是我们独有的资产，评估时不要因为「向 ADK 看齐」把它砍掉。

---

## 5. 评估副产品：我们自己的条件路由**在两层都是空的**（已实测）

### 5.1 场景 A：复刻 `telencephalon/src/flow/compiler` 的 condition 处理形状

编译器两处关键行为：
- `compile_with_observer`：`if build::is_sentinel(...) || build::is_condition(...) { continue; }` ⇒ **condition 节点不进图**；
- `install_condition_branches`：condition 的出边只 `add_branch`，**不 `add_edge`**（源码里 `let _ = target; continue;` 把目标直接丢掉），且分支闭包返回的是**标签**而不是目标节点 id。

探针（复刻同一形状，跑 5 轮）读数：

```
A#1 ran=["c", "b"] end={"in":{"x":1},"ran":"b"}
A#2 ran=["b", "c"] end={"in":{"x":1},"ran":"c"}
A#3 ran=["b", "c"] end={"in":{"x":1},"ran":"c"}
A#4 ran=["c", "b"] end={"in":{"x":1},"ran":"b"}
A#5 ran=["b", "c"] end={"in":{"x":1},"ran":"c"}
```

⇒ **两个分支目标全都跑了**（不是「走一条」）⇒ 条件分支退化成**无条件广播**；
⇒ 每个分支节点收到的是**流程输入** `{"x":1}`（不是条件的输出，因为条件节点根本不存在）；
⇒ **最终输出在 b／c 之间漂**（END 取「最后一个前驱」，而前驱来自 HashMap 迭代序 ⇒ 不确定）。

### 5.2 场景 B（负控）：引擎层条件边**用对**了会怎样

把 router 放进图、`router->b`／`router->c` 两条边都建上、分支闭包返回 `"b"`（命中其中一条边）：

```
B#1 ran=["router", "b", "c"] end={...,"ran":"b"}
B#2 ran=["router", "c", "b"] end={...,"ran":"c"}
B#3 ran=["router", "b", "c"] end={...,"ran":"c"}
B#4 ran=["router", "b", "c"] end={...,"ran":"c"}
B#5 ran=["router", "c", "b"] end={...,"ran":"c"}
```

⇒ **c 照样跑** ⇒ 被选中的分支**并不排斥**其它分支。
根因在引擎：`execute_node` 里「否决其它分支」只调用了 `channel.report(edge, Null)`（**只写数据**），
而「节点是否就绪」看的是 `done_nodes` ⇒ **没有 `mark_done` ⇒ 拦不住**；
同时 `DagChannel::all_predecessors_done` 对**没有依赖登记**的节点直接返回 `true`
（`pending.get(node_key).map(...).unwrap_or(true)`）⇒ 无入边的节点**第一轮就可执行**。

### 5.3 结论与修法方向

- **只修端脑的编译器不够**：引擎层没有「跳过」原语这一格也得补（要么给 channel 加 skip 语义，要么让分支边带上「未命中即封锁」的谓词）。
- **修法优先级**：① channel／引擎层加 skip 语义 ② 编译器层真求值条件表达式并把分支边建成带谓词的边 ③ END 的多前驱输出改成**显式 join 节点**（现在靠 HashMap 序取最后一个 ⇒ 不确定）。
- ⚠️ 这一格目前**没有任何测试覆盖**（flow 模块的测试只覆盖 tracer 写行与并行 join；条件分支零测试）⇒ 修的时候必须补真变异。

### 5.4 复现方式

```powershell
# 探针工程（一次性，放在父仓 .local/ 下，已在取数后清理）
$env:CARGO_TARGET_DIR='C:\Projects\iBLOC\synapse\target'   # 复用 synapse 的构建缓存
cargo run --offline --manifest-path C:\Projects\iBLOC\shadow\.local\probe\Cargo.toml
```

探针源码要点（场景 A 片段）：

```rust
let mut g = Graph::<Value, Value>::new(NodeTriggerMode::AllPredecessor);
g.add_node("b", mk("b", ran.clone()));
g.add_node("c", mk("c", ran.clone()));
// condition 节点不入图（复刻 is_condition => continue）
g.add_branch("cond", GraphBranch::new(|_c, _o| Ok(Some("notify".to_string())))); // 只 add_branch，不 add_edge
g.add_edge(START, "cond");
g.add_edge("b", END);
g.add_edge("c", END);
```

---

## 6. 怎么验证这份评估（分级）

| 级别 | 内容 | 状态 |
|---|---|---|
| 文档级 | ADK 侧六篇一手文档（`/2.0/`、`/graphs/`、`/graphs/routes/`、`/graphs/dynamic/`、`/graphs/human-input/`、`/graphs/retry/`、`/graphs/data-handling/`、`/workflows/collaboration/`、`/workflows/patterns/`） | ✔ 本轮读完 |
| 编译级 | 探针工程单独编译运行（synapse 依赖全复用） | ✔ 通过 |
| 运行级（引擎语义） | 2 场景 × 5 轮读数 | ✔ 已实测 |
| 端到端级 | 真 flow JSON 走 `POST /api/flows/{id}/run` 的读数 | ✘ **未做** |
| 真机级 | 端脑在设备上跑带分支的 flow | ✘ **未做** |

⚠️ **权威等级声明**：ADK 侧＝官方文档一手；我们侧＝**代码位置 ＋ 探针读数**，但探针是**复刻形状**而非端脑本体 ⇒ 「端脑真实 flow 的条件分支行为」这一格**尚未直接实测**（见 §7）。

---

## 7. 仍然欠着的

1. **端脑真实 flow 的条件分支读数**（探针是复刻，不是本体）—— 下一刀应当跑一次真 `POST /api/flows/{id}/run`。
2. **两套 workflow 描述符并存且互不相通**：Studio 产 5 节点 schema（crates），引擎吃 16 节点 schema（src/flow），且 **crates 那套在服务端零引用** ⇒ 编辑器画的图现在跑不了。
3. **客户端一个端点是 missing 的**：`POST /api/flows/by-name/{name}/invoke` 在端脑侧不存在（端点地图自报 `missing`）⇒ 桌面端这条调用路径是断的。
4. **ADK 侧还没核的两页**：`/runtime/resume/`（跨进程恢复）与 `/evaluate/`（评估套件）—— 若要深比「可观测／评估」这两格，需补读。
5. **A2A 事件方言**：若要接外部 ADK agent，需要一层事件翻译（ADK 的 `node_info/output/route/isolationScope/requestedInput` ↔ 我们的 `FlowEvent`）。
6. 本评估**未改任何生产代码**、**未提交**（共享工作树有兄弟在飞面）。

---

## 8. 参考

- ADK 2.0 入口：https://adk.dev/2.0/
- 图工作流：https://adk.dev/graphs/ ｜ 路由：https://adk.dev/graphs/routes/ ｜ 动态工作流：https://adk.dev/graphs/dynamic/
- 人机介入：https://adk.dev/graphs/human-input/ ｜ 重试与超时：https://adk.dev/graphs/retry/ ｜ 数据处理：https://adk.dev/graphs/data-handling/
- 协作模式：https://adk.dev/workflows/collaboration/ ｜ 模式清单：https://adk.dev/workflows/patterns/
- 我们侧代码位置：`telencephalon/src/flow/`（schema／compiler／executor／adapter／learner／tracer／api）、
  `synapse/src/compose/graph/`（graph／channel／checkpoint）、
  `telencephalon/crates/workflow-{schema,runtime,engine,trace}/`、
  `shadow-desktop/src/pages/WorkflowStudioPage.tsx`
