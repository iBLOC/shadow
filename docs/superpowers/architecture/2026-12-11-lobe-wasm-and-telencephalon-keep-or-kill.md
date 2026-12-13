---
**Updated:** 2026-12-11 (initial)
**Status:** 🔵 决策待裁定 —— 只调查，不改产品代码
**Author:** shadow 调查任务（叶区 WASM 化与端脑去留）
**问题原文（用户逐字）:** 「我在想是否还有必要留下端脑这个项目 叶区现在是直接迁入 我还是想回到wasm嵌入的模式可以独立升级」
**收敛后的方向（用户逐字，本轮追加）:** 「wasm runtime 直接落进大脑仓，端脑这一层废除」
**Related:**
- [`2026-09-23-four-lobe-repo-split.md`](./2026-09-23-four-lobe-repo-split.md) —— 当年「叶区拆仓」的决策文档（本轮最重要的对照物）
- `C:\Projects\iBLOC\telencephalon\AGENTS.md` —— 端脑仓自身的台账
- `C:\Projects\iBLOC\synapse\docs\wasm-compilation-guide.md` —— wasm32-wasip2 编译指南
- `C:\Projects\iBLOC\mcp-wasm\README.md` —— 家族里唯一跑通的 wasm 组件样例

---

## 0. 一句话结论（先给答案）

**端脑这个仓该废除；但「废除端脑」与「叶区退 wasm」是两件独立的事，不该捆在一起做。**

- **端脑去留** = 一个**仓库边界**问题，成本低、收益明确 ⇒ **建议废**（并进大脑仓）。
- **叶区 wasm 化** = 一个**运行时边界**问题，收益只在「叶区要能被单独换掉」时才兑现 ⇒ **建议先不整体做**，只在低频叶区试点（下面给出具体判据）。

理由一句话：**端脑在运行时形态上早就不是独立的一层了**（桌面端只 path-depend `encephalon`，端脑已不是 sidecar 进程），它现在只是「大脑仓里一个独立的 crate」。**把它并进大脑仓不改变任何一个运行时行为** ⇒ 这是低风险高确定性的一刀。**而把叶区变成 wasm 组件，是把已经在同一进程里的东西搬到沙箱里** ⇒ 那要付出 ABI、调试、性能、Android 体积四笔代价，换来的是「不重编大脑就能换叶区」——**这个收益目前没有真实用例在要**。

---


## 1. 现状事实（全部带文件与行号）

### 1.1 端脑在运行时形态上**早已不是独立一层**（这是「端脑去留」问题的真正形状）

| 事实 | 证据 | 含义 |
|---|---|---|
| 端脑**无 bin 目标**，纯 library crate | `telencephalon/Cargo.toml` 只有 `[lib]`（`name = "telencephalon"`），**没有 `[[bin]]`** | 端脑**自己不能起进程** |
| HTTP 由大脑仓起 | `encephalon/examples/a2a_server.rs:363` `axum::serve(listener, app)`；`encephalon/src/surface.rs:506` `telencephalon::api::build_full_app_pair(...)` | 端脑**不提供 HTTP 面**，它是被挂载的组件 |
| 桌面端只依赖大脑仓 | `shadow-desktop/src-tauri/Cargo.toml` 只有 `encephalon = { path = "../../../encephalon" }` ＋ `synapse`，**没有 telencephalon 边** | 端脑**已经不在桌面端的依赖图里直接出现** |
| 端脑不再是 sidecar 进程 | `shadow-desktop/src-tauri/Cargo.toml:134`「The endbrain (telencephalon) is no longer spawned as a sidecar binary.」 | 「端脑层」在部署形态上**已经取消** |
| README 自己就这么写 | `telencephalon/README.md:32`「telencephalon 本体是**纯 library crate**，由 encephalon 宿主挂载启动。」 | **任务里引用的那句话至今成立** |

⇒ **「端脑还要不要留」这个问题，问的其实是「一个已经只是 crate 的东西，要不要继续单独开一个仓」。** 而不是「要不要拆掉一层运行时」。

### 1.2 端脑仓装的东西（规模实测）

```
telencephalon  tracked=426 文件  130,968 行（.rs/.dart/.ts/.tsx/.kt/.py）
  src/api        58 文件  36,565 行   ← 脑面对外 HTTP 面
  src/lobes      14 文件  15,444 行   ← 叶区宿主 ＋ 内嵌叶区实现
  src/flow       64 文件   8,648 行   ← 工作流编排
  src/tools       5 文件   4,326 行   ← 工具注册与分发
  src/monitor    12 文件   4,215 行
  src/a2a         7 文件   3,823 行   ← A2A 协议面
  src/mcp         8 文件   2,886 行   ← MCP 宿主（wasm 通道在此）
  src/wasm        6 文件     910 行   ← wasm 运行时包装（wasmtime 经 synapse 进）
  src/registry    3 文件     928 行
  src/security    9 文件   1,974 行
```

**规模口径**：`git ls-files ''*.rs'' …` 逐文件 `Get-Content | Measure-Object -Line` 求和（未提交的工作树面**未计入**）。

### 1.3 家族各仓清点

| 仓 | HEAD | 最近改动 | 规模（文件/行） | 装什么 | 在链路里的角色 |
|---|---|---|---|---|---|
| `telencephalon` | `ef00cce` | 2026-12-10 | 426 / 130,968 | 脑面路由与方言 ＋ 内嵌 4 个叶区 ＋ wasm/MCP 宿主 ＋ 工作流 | 被大脑仓挂载的**组件库** |
| `encephalon` | `befc606` | 2026-12-10 | 37 / 7,857 | A2A server ＋ 路由装配 ＋ 桌面/移动两形态宿主 | **唯一起 HTTP 服务的面** |
| `temporal` | `249b938` | 2026-12-09 | 52 / 15,349 | ASR/TTS 音频管线 ＋ WebRTC 伴生 ＋ 翻译 ＋ 对话 | **独立进程**（起 HTTP，:9100），启动时向端脑注册 |
| `prefrontal` | `08fe222` | 2026-12-09 | 117 / 23,921 | 任务代理 ＋ 集群 ＋ 发现 ＋ 内嵌 runtime | **独立进程**（:18083）＋ **crate**（端脑 path-depend `prefrontal-core`） |
| `parietal` | `47befb7` | 2026-11-27 | 36 / 7,076 | ChatBI ＋ 预测 ＋ 数据流摄取 | **独立进程** ＋ 端脑内嵌 `ParietalLobe` |
| `occipital` | `33c7bba` | 2026-12-04 | 12 / 4,457 | 视觉问答 ＋ 人脸关联 | **独立进程** ＋ 端脑内嵌 `OccipitalLobe` |
| `amygdala` | `74b74b2` | 2026-11-27 | 25 / 5,959 | 情感 ＋ 情绪建模 | **纯外部可选同伴**（HTTP 注册进来） |
| `diencephalon` | `680130f` | 2026-12-05 | 42 / 8,657 | 多模态数据网关（DataFusion ＋ zenoh） | 端脑的 **path 依赖**（`Cargo.toml:240`） |
| `hippocampus` | `bac063c` | 2026-12-05 | 319 / 89,107 | 长期记忆（Lance） | 端脑的 **path 依赖**（3 个 crate，`Cargo.toml:167-174`） |
| `neuron` | `bc3b5dc` | 2026-12-09 | 463 / 131,151 | 推理引擎（LLM/ASR/TTS/embedding） | 端脑的 **path 依赖**（`Cargo.toml:133`） |
| `synapse` | `38c90af` | 2026-12-09 | 425 / 50,783 | A2A 协议 ＋ **wasm 宿主** ＋ 零信任传输 | 端脑的 **path 依赖**（`Cargo.toml:62`） |
| `mcp-wasm` | `6270a0b` | 2026-11-20 | 10 / — | **wasm MCP 样例**（天气 MCP） | 家族里**唯一跑通的 wasm 组件** |

**⚠️ 一个必须说清的形状**：**同名叶区同时存在「端脑内嵌」与「独立进程」两副实现**。
端脑内嵌 4 个：`TemporalLobe`（`src/lobes/mod.rs:64`）、`PrefrontalLobe`（:3167）、`OccipitalLobe`（:3916）、`ParietalLobe`（:4009），注册于 `NativeLobeRegistry::with_temporal_and_agents_and_tasks`（:4551-4600）。
端脑自己注释说得很直白（`telencephalon/Cargo.toml`「4-lobe split」段）：temporal/occipital 的 path 依赖**已移除**，端脑里的 `TemporalLobe` **是纯 HTTP 客户端**，走独立进程的 HTTP 面。

⇒ **「叶区现在是直接迁入」的准确说法**：**端脑内嵌的是「叶区的调度壳」（对话路由、意图、模型槽位），不是叶区的实现本体**（音频管线、视觉问答、任务代理都还在各自仓里跑进程）。**这与用户原话有出入，本文档按事实写。**

### 1.4 端脑职责二分清单（回答新增问题 ❶）

**A 块 — 脑面对外 HTTP 契约（方言层）**

| 职责 | 文件与行号 | 谁在调用 |
|---|---|---|
| 对外路由与方言 | `src/api/`（58 文件 36,565 行）；路由装配 `src/api/mod.rs` | 桌面端 `telencephalon_http.rs`、移动端 `telencephalon_client.dart` |
| A2UI 目录键约定 | `src/a2a/a2ui_v1.rs:34` `BASIC_CATALOG_V1_ID`、:42 `SHADOW_CATALOG_ID`；:125 组件级 `catalogId` 覆盖；:420-424 **判据钉住「组件上不得出现 `@catalogId`」**（`@catalogId` 是保留指令前缀，写错则**不报错也不渲染**） | 客户端 `genui_surface.dart:165` `definition.catalogId ?? standardCatalogId` |
| 60 秒提醒调度器 | `src/lobes/scheduler.rs:36` `check_interval_seconds: 60`；:113 首个 tick 延后一周期；:91 `start()` | 端脑 boot 拉起；写盘在 task_store |
| task_store 写盘 | `src/lobes/task_store.rs:169` `path: PathBuf`、:193 `resolve_tasks_file()`、:725-727 `TELENCEPHALON_TASKS_FILE`（旧名 `CORTEX_TASKS_FILE`）、:687 `write_snapshot`、:697 「没有 `serde_json` 的构建里落盘这层**不存在**」 | 前额叶与对话**共用同一份**（:4543 取证注释：两个 registry 各自的 `TaskStore` 导致「对话建的任务在任务板看不见」） |

**B 块 — 叶区宿主 / 组件运行时**

| 职责 | 文件与行号 | 谁在调用 |
|---|---|---|
| 内嵌叶区实现 | `src/lobes/mod.rs:64/3167/3916/4009`（4 个 `impl NativeLobe`） | `NativeLobeRegistry`；A2A skill_router |
| 叶区注册表与放置 | `src/registry/`（928 行）、`src/lobe_placement.rs`（本地/远端放置表） | `a2a/skill_router.rs:308` `native_registry.get(name)` |
| wasm 运行时包装 | `src/wasm/runtime.rs`（`WasmManager`、`ResourceQuota`：内存/燃料/墙钟/网络策略）、`src/wasm/http_bridge.rs`（`handle(req_ptr,req_len)->i32` 约定）、`src/wasm/store.rs`（二进制存海马体 blob） | `api/wasm_route.rs:14` `/wasm/{name}/a2a/tasks/send` |
| MCP wasm 宿主 | `src/mcp/instance_manager.rs`（按 `(name,version)` 做 LRU 模块缓存）、`src/mcp/server.rs` | `api/mcp_admin.rs` |
| 工具注册与拦截 | `src/tools/`（4,326 行） | `api/tool_catalog.rs` |
| 工作流编排 | `src/flow/`（8,648 行） | flow 节点走 `LobeDispatch` |

**废除端脑层时两块分别落到哪里**

| A 块 | → **大脑仓 `encephalon`**（它已经是唯一的 HTTP 面） |
|---|---|
| B 块 · 内嵌叶区 | → **大脑仓 `encephalon`**（作为其 `src/lobes/`） |
| B 块 · wasm 运行时 | → **大脑仓**（wasmtime 已经**已经在**大脑的依赖图里，见 2.2） |
| B 块 · MCP 宿主 | → **大脑仓** |
| 独立叶区仓（temporal/prefrontal/parietal/occipital/amygdala） | **不动** ⇒ 它们本来就是独立进程，走 A2A/HTTP 注册 |

### 1.5 耦合面：叶区需要宿主提供什么、需要回调宿主什么（回答问题 ❸）

这是 wasm 化成本的**唯一硬指标**。以下全部来自 `telencephalon/src/lobes/mod.rs`（端脑内嵌叶区的那一份）。

**热路径（每次对话都要跑）**

| 叶区 | 需要宿主提供 | 证据（文件:行号） |
|---|---|---|
| temporal（对话） | **记忆读写** | `mod.rs:171` `query_memories(text, telencephalon_url, admin_token, retention_days)`；:550 `hippo_store::user_memory_uri`、:551 `upsert_memory`、:601 `teach_fact`、:641 `list_memories`、:695 `delete_memory` |
| temporal | **情感层（查同伴注册表 ＋ 发 HTTP）** | `mod.rs:166` `emotion::turn_affect(Some(self.agents.as_ref()), …)`；`emotion.rs:42` `AMYGDALA = "amygdala"`、:49-53 **500ms 上限**、:195 `reqwest::Client` |
| temporal | **LLM 推理** | `mod.rs:673` `send_chat_completion(body, &openai_base_url, trace)`；:1007 `check_llm_available`（打 `/v1/models`） |
| temporal | **意图**（由大脑给，端脑不许自己推理） | `mod.rs:287-289` 纪律注释；`intent.rs:366` `openai_base_url`、:412 `send_chat_completion` |
| temporal | **工具链运行时** | `mod.rs:74` `tool_runtime: Arc<RwLock<Option<Arc<crate::tools::agent_loop::ToolRuntime>>>>`；:933 `run_conversation_with_token`；:958 `ToolRuntime::new(ToolRegistry::new(…))` |
| temporal | **模型解析 ＋ 上限** | `mod.rs:239` `synapse::a2a::protocol::extract_max_tokens(&message)`；:2228 `resolve_model_with_token` |
| temporal | **内部凭据** | `mod.rs:2430-2431` `security::internal_token::INTERNAL_HEADER`、:2749-2751 |
| temporal | **同伴注册表** | `mod.rs:88` `agents: Arc<crate::registry::LobeCache>` |
| temporal | **视觉任务面** | `mod.rs:4297` `visual_task::agent_source::resolve_agent_frame_source`、:4335 `run_visual_task`、:4280 `vision_pipeline::CascadeConfig` |
| temporal | **「现在」的时间语义** | `mod.rs:191` `now: extract_now(message)`（由 `api/shadow.rs` 的 `resolve_turn_now` 填） |

**低频**

| 叶区 | 需要宿主提供 | 证据 |
|---|---|---|
| scheduler（提醒） | 通知收件箱 ＋ 任务库 | `scheduler.rs:21-22` `use super::notification_inbox::…; use super::task_store::…`；:132 `get_tasks_needing_reminder()`、:154 `get_due_tasks()`、:48 `broadcast::Sender<Notification>` |
| task_store | 文件系统 ＋ `serde_json`（可选） | `task_store.rs:7-12`、:169、:218、:687、:697、:725 |
| prefrontal | 任务库（与对话共用同一份） | `mod.rs:4543` 取证注释；:4571 `PrefrontalLobe::new().with_task_store(tasks.clone())` |
| parietal | 数据融合 ＋ LLM 客户端 | `mod.rs:4040` `impl NativeLobe for ParietalLobe` |
| occipital | 视觉 ＋ 记忆（人脸关联） | `mod.rs:3946` |

**叶区需要回调宿主什么（反向）**

| 回调 | 证据 |
|---|---|
| 记忆读（每轮常驻检索） | `mod.rs:145-151` 注释：「记忆层常驻…检索是**事实**（海马体干的事），挂不挂不该由分类器的骰子决定 ⇒ ⇒ **每一轮都按本轮这句话查一次**」 |
| 记忆写 | `mod.rs:551/601/695/3573/3805/3810` |
| 事件流（A2UI/AGUI 推送） | `mod.rs:13` `api::trace::TraceBroadcaster`；:2354 `a2a::a2ui_v1::render_vision_config_v1` |
| 取消 / 任务状态 | `task_store.rs` 的 `update_task_status`、`delete_task` |
| 配置 | `mod.rs:2726` `config::bind::resolve_bind_http(...).self_call_base_url()` |
| 时钟 / 随机数 | `task_store.rs:873` `parse_due_time`（本地时区）；`scheduler.rs:113` `tokio::time::sleep` |

⇒ **热路径那一档的耦合面是「记忆读写 ＋ LLM ＋ 工具链 ＋ 情感层 ＋ 凭据 ＋ 注册表」六件**，每件都是**宿主内部类型**（`Arc<RwLock<Option<Arc<ToolRuntime>>>>`、`Arc<LobeCache>`、`hippo_store::*`）⇒ ⇒ **要变成 wasm 组件，每一件都要重新定义成跨边界 ABI**，而且**大部分不是 JSON 能表达的**（共享内存槽、活体引用、流式事件）。


## 2. 现成的 wasm 底座（回答问题 ❹）

### 2.1 底座在家族里**已经建成并跑通过**，不是从零开始

| 组件 | 位置 | 版本/形态 | 证据 |
|---|---|---|---|
| wasm 运行时 | `synapse/Cargo.toml:76` `wasmtime = "50"` | wasmtime **50**（MSRV 1.97） | 端脑 `Cargo.toml` 注释：「2026-11-20 大版本刀 20 → 50，必须与 synapse 那一份同版本，否则依赖图出现**两份 wasmtime** ⇒ ⇒ **4 条 E0308** ⇒ ⇒ 端脑整仓编不过」 |
| wasm 宿主模块 | `synapse/src/wasm/`（7 文件：`package.rs` `runtime.rs` `instance.rs` `manager.rs` `registry.rs` `host_http.rs` `mod.rs`） | core wasm ＋ `Linker` ＋ `Caller` | `synapse/src/wasm/runtime.rs:7` `use wasmtime::{Caller, Config, Engine, Linker, Module, Store}` |
| 组件 ABI | **自定义 C ABI**（**不是** WIT） | `handle(req_ptr: i32, req_len: i32) -> i32`（响应写在同一偏移） | `telencephalon/src/wasm/http_bridge.rs:9-18`：「This convention keeps the ABI minimal (one export, **no imports beyond wasi_snapshot_preview1**）」 |
| 宿主能力（出网） | `env.http_request(req_ptr, req_len, resp_ptr, resp_cap) -> i32` | 12 个错误码，SSRF 姿态（拒本地/私网） | `mcp-wasm/src/abi.rs:5-24`（错误码 -1..-12 逐条列出） |
| 资源配额 | 内存 / 燃料 / 墙钟 / 网络策略 | `telencephalon/src/wasm/runtime.rs:43-59` `ResourceQuota`（默认 100 MB / 1e6 fuel / 30 s / `DenyAll`） | 同上 |
| 二进制存储与版本 | 海马体 blob ＋ 本地 fs mirror，按 `name + version + sha256` | `telencephalon/src/wasm/store.rs:96` `insert`（`hippo::put_blob` ＋ `upsert_memory`）、:121 `list_versions`、:141 `delete`、:172 `get` | `api/wasm_install.rs:310-314`：「Mirror the bytes to `${wasm_modules_dir}/{name}/{version}.wasm`」 |
| 路由面 | `/wasm/{name}/a2a/tasks/send` ＋ `/wasm/{name}/.well-known/agent.json` | 端脑代理 | `telencephalon/src/api/wasm_route.rs:14-15` |
| **跑通的样例** | `mcp-wasm/` —— 天气 MCP 打包成 wasm 插进端脑 | **真引擎跑 wasm 样本 ＋ `env.http_request` 导入，8/8 绿** | `mcp-wasm/tests/wasm_host.rs`；提交 `6270a0b`：「wasmtime 20 → 50.0.3（依赖大版本刀）… 跨 30 个大版本零改动｜tests/wasm_host.rs 8/8 绿（**真引擎跑 wasm 样本**＋env.http_request 导入）」 |
| 编译指南 | `synapse/docs/wasm-compilation-guide.md` | `wasm32-wasip2` ＋ `wit-bindgen = "0.30"` ＋ `crate-type = ["cdylib"]` | 该文档 :14 明确选 wasip2 理由是「wasi:http 出网 ＋ 组件化导入 ＋ 线程模型」 |

⇒ **底座结论**：家族里 wasm **不是没试过**，而是**已有两套并存的 ABI**：
① **现役**＝core wasm ＋ 自定义 C ABI ＋ `wasi_snapshot_preview1`（`mcp-wasm` 走这条，**8/8 真引擎绿**）；
② **指南里写着的**＝`wasm32-wasip2` ＋ WIT ＋ component model（**文档存在，仓里没有跑通的样例**）。

### 2.2 Android 端现状

| 事实 | 证据 |
|---|---|
| **wasmtime 20 交叉编译到 Android：✅ PASS** | `shadow-mobile/scripts/android-cross-probe/README.md` 实测矩阵：「`wasmtime` 20｜`synapse`、`telencephalon`｜✅ PASS｜**此前被误判为主要风险点**」 |
| 真 blocker 不是 wasm，是 `diencephalon` | 同上：「**wasmtime 硬依赖并不是 Android 交叉编译的主要风险点**。wasmtime 20 + cranelift 干净编译到 Android，真正吃重量的是 `diencephalon` 带的 `datafusion 55` + `arrow` + `zenoh`」 |
| wasmtime **已经在** Android 的 `.so` 里 | `shadow-mobile/android/app/src/main/jniLibs/arm64-v8a/libencephalon.so`＝**374.9 MB**；本轮对该文件做字符串计数：**`wasmtime` 258 次、`cranelift` 153 次、`pulley` 45 次、`zstd` 23 次** ⇒ ⇒ wasm 运行时**已经在产物里** |
| 依赖链 | `telencephalon → synapse → wasmtime 50 → cranelift-*`（`telencephalon/Cargo.toml` 里 `wasmtime = "50"` 是**无条件依赖**，不在任何 feature 后面） |
| **但本机没有 wasm 编译目标** | `rustup target list --installed` ⇒ 只有 `aarch64-linux-android` ＋ `x86_64-pc-windows-msvc` ⇒ ⇒ **没有 `wasm32-wasip2`** ⇒ ⇒ **本轮无法在本机编译任何 wasm 组件** |
| 移动端只有 arm64 | `shadow-mobile/android/app/build.gradle.kts` `val supportedAbis = listOf("arm64-v8a")`（注释：「**2026-11-11 订正**：…**只声明真正有运行时的那一个**」） |
| jniLibs 现状 | `libencephalon.so` 374.9 MB ＋ `libonnxruntime.so` 21.2 MB ＋ `libsherpa-onnx-c-api.so` 4.3 MB ＋ `libc++_shared.so` 9.05 MB ＋ `libshadow_aec.so` 1.4 MB |

**⚠️ 未测到**：wasm 组件在 Android 上的**AOT/JIT 读数**（启动耗时、内存占用、单次调用延迟）—— **本机没有 wasm32 目标，也没有真机在跑**，无法量。缺的数据：① `wasm32-wasip2` target 安装；② 真机 ＋ 一枚真组件；③ `wasmtime` 的 `Config::cranelift_opt_level` ＋ `parallel_compilation` 实配。

### 2.3 桌面端（Tauri 2）

桌面端 `shadow-desktop/src-tauri/Cargo.toml` 只依赖 `encephalon` ＋ `synapse` ⇒ ⇒ **wasm 运行时已经在桌面端依赖图里**（经 synapse）。桌面端**没有** wasm 组件的现成消费面（`/wasm/{name}/*` 那条路由在端脑的 `api/wasm_route.rs`，会被并进大脑仓 ⇒ ⇒ 桌面端随大脑一起拿到）。

---

## 3. 历史实验（回答问题 ❽ —— 别凭目录名猜）

### 3.1 `hippo-base` / `hippo-iso` / `tel-base-e6cbe00` / `tel-run` / `tel-run18` / `tel-wt-build` / `wt-tel-verify` / `telencephalon-taskcard` / `telencephalon-verify`

**实测结论：这些不是「叶区隔离／组件化／wasm」的实验残留，而是同仓的 git worktree（隔离检出）。**

证据（`git worktree list`）：

| 目录 | 实际身份 |
|---|---|
| `hippo-base` | `hippocampus` 的 detached worktree（`5e8b1e7`） |
| `hippo-iso` | `hippocampus` 的另一个 detached worktree（同 commit `5e8b1e7`，但**脏 66 项**） |
| `tel-base-e6cbe00` | `telencephalon` 的 detached worktree（`e6cbe00`） |
| `tel-run` | `telencephalon` 的 detached worktree（`0efcf9b`） |
| `tel-run18` | `telencephalon` 的分支 `feat/webrtc-docs-face`（`d2bcdc3`） |
| `tel-wt-build` | `telencephalon` 的 detached worktree（`0a9e60c`） |
| `wt-tel-verify` | `telencephalon` 的 detached worktree（`482e609`） |
| `telencephalon-taskcard` | `telencephalon` 的分支 `feat/task-confirm-card`（`1482813`） |
| `telencephalon-verify` | `telencephalon` 的 detached worktree（`ccd514d`） |

它们的提交内容也印证了这一点 —— `tel-base-e6cbe00` 的 log 全是 **webrtc 真机判据**（「端脑 → 颞叶 → 前额叶 真机一枪」「信令那一跳不再拿客户端自己的 SDP 当 answer」），`hippo-base` 全是**存储/备份**（「真桶往返判据」「一份数据集清单、两个方向」）。

⇒ **结论（失败的结论也是结论）**：**家族历史上从未做过「叶区组件化／wasm 化」的实验** ⇒ ⇒ 本路线**没有既有教训可继承，也没有既有失败可省**。唯一的 wasm 实践是 `mcp-wasm`（一个 MCP 工具，不是叶区）。

### 3.2 唯一的历史「拆仓」决策 —— 也是本轮最重要的对照物

[`2026-09-23-four-lobe-repo-split.md`](./2026-09-23-four-lobe-repo-split.md) 明确写着拆仓的**目的**（:24）：

> Splitting these into independent repos unlocks per-lobe ownership boundaries: each team can ship on its own cadence…

以及 **§3.2 版本节奏**（:145-147）：

> **Versioning cadence**: each lobe repo on its own semver? Or shared workspace version? Recommended: **independent semver**. Lobe owners ship on their own timeline; downstream consumers (shadow-desktop, telencephalon) **pin specific versions**.

⇒ **「叶区要能独立升级」这个诉求，在 2026-09-23 就已经用「拆仓 ＋ 各自 semver ＋ path 依赖」兑现了**。今天的状态就是那条路的**成品**（各叶区仓独立 HEAD、独立 commit 数：prefrontal 95、temporal 62、parietal 46、occipital 30、amygdala 24）。

⇒ **这直接构成对「必须退 wasm 才能独立升级」这一前提的反驳**：**独立升级的门槛是「产物与版本边界」，不是「语言边界」**。一个 Rust crate 独立仓 ＋ 独立 semver ＋ 独立 CI ＝ 已经能独立发版。

### 3.3 一条对「wasm 化」的**正面**历史证据

端脑自己已经把 wasm 当作**一种一等公民的叶区/agent 形态**在产品里跑着：
- `registry` 里 `LobeKind` ＝ `Native / Wasm / Prompt / External`（`telencephalon/README.md:23`）；
- `/wasm/{name}/a2a/tasks/send` 是**产品路由**，不是脚手架；
- wasm 二进制可**在线安装**（`api/wasm_install.rs`，含 URL 源与上传源），装完即用（:325-333：装完注册 MCP server 并生成 `/wasm/{name}` 面）。

⇒ **wasm 通道本身是成熟的、可用的**。这条路要修的不是「wasm 能不能跑」，而是「把叶区搬进去划不划算」。

---

## 4. 「契约零变化」的并仓成本（回答新增问题 ❷）

### 4.1 要搬什么

端脑 `src/` 共 **23 个子目录**（见 1.2）。并进大脑仓意味着：

| 搬什么 | 文件/行数 | 落点 |
|---|---|---|
| `telencephalon/src/api/` | 58 文件 / 36,565 行 | `encephalon/src/api/`（与大脑现有路由装配合并） |
| `telencephalon/src/lobes/` | 14 文件 / 15,444 行 | `encephalon/src/lobes/` |
| `telencephalon/src/` 其余 21 个子目录（flow/tools/monitor/a2a/mcp/vision_pipeline/visual_task/security/bookkeeping/config_center/visual_qa/acl/registry/wasm/secret_store/config/webrtc/lobe_proto/mds_discovery/video_sources/trust_store） | 合计约 **79,000 行** | `encephalon/src/<同名>/` |
| `telencephalon/crates/`（workflow-schema/runtime/engine/trace ＋ decision-stub/behavior-stub/feedback-loop） | 7 个 crate | `encephalon/crates/` |
| `telencephalon/apps/editor` | — | `encephalon/apps/editor` |
| `telencephalon/migrations-legacy/` | — | `encephalon/migrations-legacy/` |

⇒ **端脑 `src/` 总量约 12.4 万行**（130,968 行含 tests/ 等）⇒ ⇒ **并仓是一次 12 万行量级的代码搬迁**。

### 4.2 Cargo path 依赖与 feature 的改法

**端脑依赖的兄弟仓**（`telencephalon/Cargo.toml`）：

| 依赖 | 行号 | 并仓后 |
|---|---|---|
| `synapse = { path = "../synapse", features = ["ziti"] }` | :62 | 保持（大脑已依赖 `../synapse`） |
| `prefrontal = { package = "prefrontal-core", path = "../prefrontal" }` | :86 | 保持 |
| `neuron = { path = "../neuron" }` | :133 | 保持 |
| `hippocampus-core/-server/-storage = { path = "../hippocampus/…" }` | :167-174 | 保持 |
| `diencephalon = { path = "../diencephalon" }` | :240 | 保持 |

⇒ **好消息：端脑的 path 依赖全是「向上指兄弟仓」，没有一个指回自己** ⇒ ⇒ **并仓不产生新的 path 依赖** ⇒ ⇒ **cargo 依赖图结构不变**，只是「telencephalon 这个 crate 变成 encephalon 内部的一个 module」。

**feature 差集（这是真正的坑）**：

| feature | 端脑有？ | 大脑有？ | 大脑侧怎么写 |
|---|---|---|---|
| `turso`（libsql ＋ p256 ＋ jsonwebtoken） | ✅ :409 | ❌ **没有** | 大脑 `telencephalon = [...]` 特征里已显式转发 `telencephalon/turso`（:115）⇒ ⇒ **并仓后要变成大脑自己的一档** |
| `turso-remote` | ✅ :419 | ❌ | 同上 |
| `signing` | ✅ :429 | ❌ | 同上 |
| `flow` | ✅ :276 | 转发（:115 `telencephalon/flow`） | ✅ |
| `hippocampus`（含 `hippocampus-storage`） | ✅ :292 | 转发（:124） | ✅ |
| `dm-rules` | ✅ :297 | 转发（:193） | ✅ |
| `sherpa` | ✅ :372 | 转发（:163） | ✅ |
| `candle/cuda/flash-attn/face-embedding/speaker-embedding/voxcpm/mnn/litert/mistralrs/ocr/ort/tract/llamacpp` | ✅ | 逐条转发 | ✅ |
| `default` | ✅ :275 | — | — |

**⚠️ 用户点名的那个坑，核实后是这样**：大脑仓**提交态**要求 `telencephalon/sherpa`（`encephalon/Cargo.toml:163`），而**端脑提交态确实有 `sherpa` 档**（`telencephalon/Cargo.toml:372` `sherpa = ["neuron/sherpa"]`）⇒ ⇒ **这一格不矛盾**。
真正的矛盾在**反过来那一侧**：端脑的 `default` 含 `hippocampus`（:275），而大脑的 `mobile` 档**故意不转发** `telencephalon/hippocampus`（`encephalon/Cargo.toml` 的 `mobile` 注释详述了原因：Android SELinux 不许建硬链接 ⇒ ⇒ Lance 连不上 ⇒ ⇒ **端脑 panic ⇒ ⇒ App 整个起不来**）⇒ ⇒ **并仓时必须保留这个「按档裁剪」的能力**，否则移动端会因为「端脑代码进了大脑」而误带 Lance。

⇒ **并仓的技术核心不是「搬文件」，是「把端脑的 feature 矩阵原样搬成大脑的 feature 矩阵，且不破坏移动端的裁剪档」**。

### 4.3 人日量级（推导依据）

**推导依据（不是拍脑袋）**：

| 环节 | 依据 | 人日 |
|---|---|---|
| 搬 `src/` 12.4 万行 ＋ `crates/` 7 个 crate ＋ `apps/editor` | 纯机械搬迁：改 `crate::` → `crate::`（crate 名不变则**零改动**）⇒ ⇒ **改 import 路径是主要工作量**；368 文件 × 平均 0.1-0.2 人日/文件（含验证） | **25-40** |
| feature 矩阵重构（22 档逐条对齐 ＋ 移动端裁剪档保住） | 端脑 22 档 vs 大脑 18 档 ⇒ 差 4 档（turso/turso-remote/signing/…）⇒ 每档要连带验「移动端不带 Lance」这一条 ⇒ 4 档 × 1.5 人日 ＋ 全矩阵回归 3 人日 | **9** |
| **契约零变化的验证** | 桌面端 `telencephalon_http.rs` ＋ 移动端 `telencephalon_client.dart` 的路由/地址/响应形状**逐字不变** ⇒ 闸：`check-endpoint-matrix.mjs`（父仓，锁面表）＋ `check-client-endpoint-map` ＋ `check-door-policy-parity` ＋ `check-publish-address` ＋ `check-brain-route-surface`（5 道，每道要修到绿）⇒ ⇒ **本轮未跑**（端脑未提交在飞面 71 项）⇒ 估 5 闸 × 1.5 人日 | **7.5** |
| Android 出包链路重接 | `libencephalon.so` 从「端脑 crate ＋ 大脑 crate」变成「大脑 crate 一个」⇒ `.so` 组装脚本、abiFilters、jniLibs 布局要重跑；**体积变化要实测** | **5** |
| 回滚演练 ＋ 文档 | — | **3** |
| **合计** | | **≈ 50-65 人日** |

⇒ **⚠️ 推不出的部分（如实标注）**：**「12.4 万行搬迁」的真实工时对「端脑那 71 项未提交在飞面」敏感** —— 端脑主检出脏 72 项 ⇒ ⇒ 在飞面与并仓面**高度重叠** ⇒ ⇒ **必须等在飞面落地后才能开工**，否则要重做。**未测到 ＋ 缺什么数据**：端脑 71 项在飞面的内容清单（哪些碰 `src/api/`、哪些碰 `src/lobes/`）。

## 5. 大脑仓内置 wasm 组件宿主的形态（回答新增问题 ❸）

### 5.1 ABI 选型：**沿用现役的自定义 C ABI，不引入 WIT**

| 候选 | 支持证据 | 反对证据 | 判断 |
|---|---|---|---|
| **A. 自定义 C ABI**（core wasm ＋ `handle(ptr,len)->i32`） | **已在产品里跑**：`telencephalon/src/wasm/http_bridge.rs:9-18`；**真引擎绿**：`mcp-wasm` 8/8（提交 `6270a0b` 明写「真引擎跑 wasm 样本＋env.http_request 导入」）；模块缓存已做：`src/mcp/instance_manager.rs` 按 `(name,version)` LRU | 不类型安全、无组件级依赖描述、跨边界传结构体要手写序列化 | **✅ 选它** |
| B. WIT ＋ component model（wasip2） | 编译指南完整：`synapse/docs/wasm-compilation-guide.md`（:14 选型理由、:49-63 manifest 模板、:55 `wit-bindgen = "0.30"`）；wasmtime 50 本身支持 component model | **仓里没有一个跑通的 wasip2 样例**；本机**没装** `wasm32-wasip2` target（`rustup target list --installed` 实测）；组件模型与现役的 `wasi_snapshot_preview1` 路径**不兼容** | ⏸️ 备选，等有真实需求再说 |

**选 A 的决定性理由**：**ABI 一改，所有组件重编**。现在换的是「从哪个仓进大脑」，不是「换一套 ABI」⇒ ⇒ 换 ABI 会把「并仓」这件低风险的事变成高风险。

### 5.2 「叶区改成 .wasm 组件后，独立升级怎么真正兑现」

这是整件事的**核心**，必须说清「兑现」与「不兑现」分别长什么样。

**能兑现的四件事**（全部依赖**已存在**的机制，不需要新写）：

| 兑现点 | 机制 | 证据 |
|---|---|---|
| **不重编大脑即换叶区** | wasm 二进制**独立于 Rust 编译产物**存在，按 `name + version + sha256` 管理 | `src/wasm/store.rs:96` `insert`（`hippo::put_blob` ＋ `upsert_memory`）、:121 `list_versions`、:141 `delete`、:172 `get` |
| **在线安装 / 热换** | 已有的安装面（URL 源 ＋ 上传源）＋ 安装后立即注册路由 | `src/api/wasm_install.rs:301-333`（装完写 fs mirror ＋ 注册 MCP server ＋ 生成 `/wasm/{name}` 面） |
| **多版本并存** | store 按版本列存；bridge 取 `versions.first()` | `src/wasm/http_bridge.rs:81-94` |
| **崩溃隔离 ＋ 资源上限** | 每实例一份 `ResourceQuota`（内存/燃料/墙钟/网络策略） | `src/wasm/runtime.rs:43-59` |

**不能兑现的两件事**（这是 wasm 化的天花板）：

| 兑现不了 | 为什么 |
|---|---|
| **「热路径叶区」的自由替换** | 热路径叶区要**读宿主内部状态**（`Arc<RwLock<Option<Arc<ToolRuntime>>>>`、`Arc<LobeCache>`、`hippo_store::*`）⇒ ⇒ 这些**不能跨 wasm 边界**（不是 JSON 能表达的活体引用）⇒ ⇒ **要么把它们全改成 RPC/IDL（那就不是 wasm 化，是重新设计叶区接口）**，要么热路径叶区**根本不能**变成 wasm 组件 |
| **「Android 上更小」** | wasmtime **已经在** `.so` 里了（374.9 MB 的 `libencephalon.so`，字符串计数：`wasmtime` 258、`cranelift` 153、`pulley` 45）⇒ ⇒ 叶区变 wasm **不减体积**（还可能因为组件自身的重复依赖而变大） |

⇒ **一句话**：**wasm 化兑现的是「运行时可替换」，不是「更小」，也不是「更快」。** 而「运行时可替换」这个收益，**在热路径叶区上被耦合面堵死**，在低频叶区上才有意义。

### 5.3 组件发现与版本协商

**已存在的机制**（复用即可）：
- 发现：`/api/telencephalon/wasm` 列出已装二进制（`api/wasm_install.rs:92-113` `list` 路由 ＋ `wasm_store.list_all()`）；`/wasm/{name}/a2a/tasks/send` 与 `/wasm/{name}/.well-known/agent.json` 是**现成的组件面**（`api/wasm_route.rs:14-15`）。
- 版本：`name + version + sha256` 三元组（`src/wasm/store.rs`）＋ `WasmBinary.version` 字段。

**缺口（如实标注）**：
- **ABI 版本协商** ⇒ **未测到 ＋ 缺什么数据**：现役 C ABI **没有版本字段**（`http_bridge.rs:9-15` 的约定只有 `handle(ptr,len)->i32`，**没有 `abi_version` 导出**）。指南里的 wasip2 路线反而定义了 `synapse_abi_version` 导出（`synapse/docs/wasm-compilation-guide.md:73`）⇒ ⇒ **现役 ABI 缺一个版本握手** ⇒ ⇒ 组件 ABI 演进时**没有拒绝不兼容组件的机制**。
- **组件与叶区语义层的关系** ⇒ **未测到**：现有 `LobeKind` 四值（`Native / Wasm / Prompt / External`，`telencephalon/README.md:23`）里 `Wasm` 是**agent** 的形态，**不是叶区**的形态 ⇒ ⇒ 「叶区作为 wasm 组件」在语义上**还没有落点**（注册表字段、能力声明、心跳、放置表 `lobe_placement.rs` 都要扩）。

### 5.4 toolchain 与产物分发缺口

| 缺口 | 事实 |
|---|---|
| **本机没有 wasm 编译目标** | `rustup target list --installed` ⇒ `aarch64-linux-android` ＋ `x86_64-pc-windows-msvc` ⇒ **无 `wasm32-wasip2`**、无 `wasm32-unknown-unknown` ⇒ ⇒ **本轮无法在本机编译任何 wasm 组件** ⇒ ⇒ 「叶区 wasm 化」的**第一个可执行步骤就是装 target**（`rustup target add wasm32-wasip2`） |
| 产物分发链**已存在** | 海马体 blob ＋ 本地 fs mirror（`src/wasm/store.rs:96`、`api/wasm_install.rs:310-314`）⇒ ⇒ 组件**不需要**走 APK 打包 ⇒ ⇒ **这是 wasm 化对 Android 最大的实际好处：叶区升级不需要重新出 APK**（但组件文件仍要能下载到设备） |
| CI 缺口 | 指南 :95-101 给了 CI 写法（`rustup target add wasm32-wasip2` ＋ `cargo build --release --target wasm32-wasip2` ＋ `wasm-opt -Oz`）；**家族 CI 里有没有这条 workflow** ⇒ **未测到 ＋ 缺什么数据**：需要查各仓 `.github/workflows/` 里是否有 wasm target 构建 job（**本轮未查，因它属于另一仓的 CI 面**） |
| AOT / JIT | `pulley` 出现在 `.so` 字符串计数里（45 次）⇒ ⇒ **wasmtime 50 的 pulley 引擎已在产物里** ⇒ ⇒ 但 **AOT 编译读数未测到**（本机无 wasm target、无真机） |

## 6. 落地顺序与回滚（回答新增问题 ❹）

### 6.1 两条路的对比

| | **路 A：先并仓不改契约**（完全不动 wasm） | **路 B：一次性切换**（并仓 ＋ 叶区全变 wasm 组件） |
|---|---|---|
| 改动面 | 搬 12.4 万行 ＋ 重构 22 档 feature 矩阵 | 路 A ＋ 把热路径叶区的宿主耦合全部重写成跨边界 ABI |
| 运行时行为变化 | **零**（路由/地址/响应形状逐字不变） | 叶区调用全部变成跨边界（序列化开销、延迟、错误语义变化） |
| 可回滚性 | **好** ⇒ 一个 git revert 回到现状（前提：分步提交，每步可编译可测） | **差** ⇒ ABI 一旦发布，组件与大脑互相锁版本 ⇒ ⇒ 回滚＝同时回滚两端 |
| 风险 | 低（主要是机械搬迁 ＋ feature 对齐） | **高**（热路径耦合面 = 记忆/工具链/情感层/注册表/凭据，六件全要重设计） |
| 人日 | **≈ 50-65**（见 4.3） | **≈ 50-65 ＋ 热路径 ABI 重设计（见 6.2）** |
| 兑现用户诉求 | **「端脑不作为独立存在」——完全兑现** | 兑现端脑去留 ＋ 「叶区可独立升级」，但代价大 |

### 6.2 「先并仓」还是「先迁叶区」

**建议：先并仓（路 A），叶区 wasm 化分阶段试点，从低频开始。**

| 阶段 | 内容 | 人日 | 理由（带证据） |
|---|---|---|---|
| **P0** | **并仓，契约零变化**（端脑 `src/` ＋ `crates/` ＋ `apps/editor` 搬进大脑仓；feature 矩阵对齐；5 道契约闸修绿；Android 出包重接） | **50-65** | 见 4.3 |
| **P1** | **wasm 底座进大脑仓**（端脑的 `src/wasm/` ＋ `src/mcp/instance_manager.rs` 随并仓自动进；**额外**：给 C ABI 补 `abi_version` 导出 ＋ 宿主侧版本握手 ＋ 不兼容组件的显式拒绝） | **3-5** | 缺口见 5.3（现役 ABI 无版本握手） |
| **P2** | **低频叶区试点：把 `scheduler`（60 秒提醒）＋ `task_store` 做成 wasm 组件** | **8-12** | 选它们是因为**耦合面最小**：scheduler 只依赖 `notification_inbox` ＋ `task_store`（`scheduler.rs:21-22`）＋ `broadcast::Sender`（:48）⇒ ⇒ **没有热路径那六件**；且**低频**（60 秒一 tick，`scheduler.rs:36`）⇒ ⇒ 跨边界开销可忽略 |
| **P3** | **叶区语义层的 wasm 落点**（注册表扩 `LobeKind` 的叶区形态 ＋ 能力声明 ＋ 心跳 ＋ 放置表） | **5-8** | 缺口见 5.3 |
| **P4** | **热路径叶区（temporal）wasm 化** | **⚠️ 未测到** | 耦合面 1.5 已列出**六件宿主内部类型**（含两个 `Arc<RwLock<…>>` 活体槽）⇒ ⇒ **这不是「搬进 wasm」的工时，而是「重新设计叶区接口」的工时** ⇒ ⇒ **未测到 ＋ 缺什么数据**：需要先做 P2/P3 才能量出真实的跨边界 ABI 形状与每件的序列化成本 ⇒ ⇒ **本轮拒绝给数字（拍脑袋会给错）** |

### 6.3 回滚方式（逐阶段）

| 阶段 | 回滚 |
|---|---|
| P0 | **每个子阶段一个提交**（① 搬 `crates/` ② 搬 `src/api` ③ 搬 `src/lobes` ④ 搬其余 ⑤ feature 对齐 ⑥ Android 出包）⇒ ⇒ 每步可编译可测 ⇒ ⇒ 回滚＝ `git revert` 对应提交 ⇒ ⇒ **不推远端前一切可退** |
| P1 | 纯新增（ABI 版本字段 ＋ 握手）⇒ ⇒ 宿主向后兼容 ⇒ ⇒ 关闭握手即可回退 |
| P2 | scheduler/task_store 的 wasm 版**与现役版并存**，由配置项切换 ⇒ ⇒ 回滚＝切配置项 ⇒ ⇒ **不许一上来就删现役实现** |
| P3/P4 | 同上 |

### 6.4 Android 出包链路在这条路线下会变成什么样

| 现状 | 并仓后（P0） | 叶区 wasm 化后（P2+） |
|---|---|---|
| `libencephalon.so`（374.9 MB，arm64-v8a）＝ 端脑 ＋ 大脑 ＋ synapse ＋ neuron ＋ hippocampus ＋ diencephalon 全静态链 | **仍是同一个 `.so`，只是 crate 边界少了一层** ⇒ ⇒ **体积变化预估极小**（⚠️ 未实测，缺什么数据：并仓后的实际 `.so` 大小，需出包后量） | **不变** ⇒ ⇒ wasmtime 已经在里面（258 次 `wasmtime` 字符串命中）⇒ ⇒ **叶区组件不进 APK**，走海马体 blob ＋ fs mirror 运行时下载 ⇒ ⇒ ⚠️ **新问题：组件下载链在移动端要能走**（端脑的 `api/wasm_install.rs` 依赖海马体，而**移动端不开 hippocampus**（`encephalon/Cargo.toml` `mobile` 档注释：Android SELinux 不许建硬链接 ⇒ Lance 连不上 ⇒ **端脑 panic ⇒ App 整个起不来**））⇒ ⇒ **移动端的组件分发需要另一条通道**（未测到 ＋ 缺什么数据：移动端可用的组件落盘位置与下载面） |
| `abiFilters = ["arm64-v8a"]` | 不变 | 不变 |
| jniLibs 布局 | 不变 | 不变（组件不在 jniLibs） |

## 7. 端脑仓去留的直接答案（回答新增问题 ❺）

### 7.1 若**保留**端脑仓，最小职责集合是什么

| 候选职责 | 能不能留 | 为什么 |
|---|---|---|
| 只留「脑面 HTTP 契约」 | ❌ **不成立** | HTTP 面**本来就由大脑仓起**（`encephalon/examples/a2a_server.rs:363`）⇒ ⇒ 端脑**没有独立的 HTTP 面可留** ⇒ ⇒ 留一个「只出 HTTP 契约但不起 HTTP」的仓 = 留一个**纯 crate 仓** |
| 兼「组件宿主」 | ⚠️ 技术上可行，但**与目标冲突** | 用户目标是「wasm runtime 直接落进大脑仓」⇒ ⇒ 若端脑还兼组件宿主 ⇒ ⇒ wasm runtime **还在端脑** ⇒ ⇒ 目标没达成 |
| 保留「叶区 crate 的集合仓」 | ⚠️ 这是唯一说得通的保留理由 | 即：**端脑仓降级成「叶区 crate 的集合仓」**，只放叶区实现，不放脑面路由 ⇒ ⇒ 但这与「叶区各自独立仓」（现状，1.3 已列）**重复** ⇒ ⇒ 没有增量价值 |

⇒ **结论 A（保留的最小职责）**：**没有自洽的最小职责集合**。端脑一旦不兼 HTTP 面、不兼组件宿主，它剩下的东西要么是「大脑仓的一部分」，要么是「独立叶区仓」——**两边都已有归属**。

### 7.2 若**废除**端脑仓，各块落点

| 端脑仓里的东西 | 落到哪 | 依据 |
|---|---|---|
| **脑面 HTTP 契约**（路由、方言、A2UI 目录键、提醒调度器、task_store 写盘） | **大脑仓 `encephalon/src/`** | 大脑已是唯一 HTTP 面（1.1） |
| **A2UI 目录（`BASIC_CATALOG_V1_ID` / `SHADOW_CATALOG_ID`）** | **大脑仓** `src/a2a/a2ui_v1.rs`（原样搬）＋ **父仓的 A2UI 目录仓**继续做客户端侧目录 | `telencephalon/src/a2a/a2ui_v1.rs:34/42/125/420-424`；客户端 `genui_surface.dart:165` 读的是**同一个键名** ⇒ ⇒ 键名**逐字不变** ⇒ ⇒ 客户端**零改动** |
| **60 秒提醒调度器** | **大脑仓** `src/lobes/scheduler.rs`（原样搬） | `scheduler.rs:36`；它依赖的 `task_store` 与对话侧**共用一份**（`mod.rs:4543`）⇒ ⇒ 必须与 task_store **一起搬**，否则又会分裂成两份库 |
| **task_store 写盘** | **大脑仓** `src/lobes/task_store.rs`（原样搬） | `task_store.rs:169/193/725/687`；落盘路径由环境变量 `TELENCEPHALON_TASKS_FILE`（旧名 `CORTEX_TASKS_FILE`）决定 ⇒ ⇒ **环境变量名逐字保留** ⇒ ⇒ 桌面端/移动端的启动脚本**零改动** |
| **wasm 运行时包装 ＋ MCP wasm 宿主** | **大脑仓** `src/wasm/` ＋ `src/mcp/instance_manager.rs` | wasmtime 已在 synapse ⇒ ⇒ 大脑**已经**有它（1.1 的依赖图） |
| **端脑仓的历史契约文档**（`docs/` 19 个 .md；`docs/superpowers/`、`docs/flows/`、`docs/workflow/`、`docs/audit-snapshots/`） | **大脑仓 `docs/`**，**并保留原路径** | `telencephalon/docs` 下 19 个 .md ⇒ ⇒ **逐字搬，不改内容**（文档里的相对链接需要一并修） |
| **端脑仓自身的台账（`AGENTS.md`）** | **大脑仓 `AGENTS.md`** 增一条「端脑仓已并入」的收口条目 ＋ **端脑仓保留一份归档 README** | 取号纪律见 10 |
| **内嵌叶区实现**（temporal/prefrontal/parietal/occipital 的**壳**） | **大脑仓 `src/lobes/`** | 1.3 已说明它们是「调度壳」不是实现本体 |
| **独立叶区仓**（temporal/parietal/occipital/amygdala/prefrontal） | **完全不动** | 它们本来就是独立进程，走 A2A/HTTP 注册 ⇒ ⇒ **废除端脑仓不影响它们**（⚠️ 但 `telencephalon/README.md` 是它们的**注册目标文档**，链接要改） |

## 8. 反向论证：「只并仓不改契约」是不是已经够了？

这是本轮最该被认真回答的一问。

### 8.1 用户诉求拆解

用户原话有两半：
1. 「还有必要留下端脑这个项目」⇒ **仓库边界问题**。
2. 「我还是想回到 wasm 嵌入的模式可以独立升级」⇒ **运行时边界问题**，动机是「独立升级」。

⇒ **关键追问**：**「独立升级」这个诉求，「并仓不改契约」兑现了吗？**

**答：兑现了，而且早在 2026-09-23 就兑现了。**
- 叶区仓已经独立：`prefrontal` 95 commits、`temporal` 62、`parietal` 46、`occipital` 30、`amygdala` 24，**各自独立 HEAD ＋ 独立 CI**（1.3）。
- 拆仓文档 :147 明写「**independent semver**. Lobe owners ship on their own timeline; downstream consumers pin specific versions」。
- 独立叶区仓**本来就是独立进程**（temporal 起 HTTP :9100、prefrontal :18083、amygdala :9500），**它们已经是运行时可替换的**（杏仁核不注册，端脑就拿不到情感层，`emotion.rs:1-16` 明写「The amygdala is **optional**」「Never fails the turn」）。

⇒ **「独立升级」这件事，独立叶区仓已经做到了；端脑仓挡在中间挡的是「脑面路由」，不是「叶区升级」。**

### 8.2 WASM 相对「并仓不改契约」的**增量收益**

| 增量 | 什么时候真的值钱 | 现在值不值 |
|---|---|---|
| **不重编大脑即换叶区** | 叶区**在同一个 .so 里**、且**改它要重编 374.9 MB 的 `libencephalon.so`** 时 | ⚠️ **现在不值** ⇒ 因为**叶区实现本体根本不在端脑仓里**（1.3：temporal 的音频管线在 `temporal` 仓跑独立进程）⇒ ⇒ 要重编大脑的是「端脑里的那层**壳**」，而壳的变动频率低（temporal 壳最近一次实质改动是 2026-12-01 加 occipital 壳） |
| **崩溃隔离** | 叶区会崩且崩了不能带倒大脑时 | ⚠️ **未测到真需求** ⇒ 独立进程已经给了隔离（叶区进程崩 ⇒ 端脑降级） |
| **资源配额**（内存/燃料/墙钟） | 需要限制某个叶区的消耗时 | ⚠️ 未测到真需求（且独立进程也能限） |
| **组件热更新（换版本不重启）** | 叶区要频繁迭代时 | ⚠️ 未测到真需求（独立进程本来就能热重启） |
| **组件 ABI 演进** | — | ❌ **反效果**：现役 C ABI **无版本握手**（5.3）⇒ ⇒ wasm 化反而**多**了一个要维护的兼容面 |

### 8.3 WASM 相对「并仓不改契约」的**代价**

| 代价 | 量化 |
|---|---|
| **热路径耦合面要全部重写成跨边界 ABI** | 六件宿主内部类型（1.5）⇒ ⇒ 包含两个**活体共享槽**（`Arc<RwLock<Option<Arc<ToolRuntime>>>>`、`Arc<LobeCache>`）⇒ ⇒ **不是 JSON 能表达的** ⇒ ⇒ 要么改 IDL，要么这些能力**留在宿主侧** |
| **跨边界调用开销** | 每一跳要序列化（现有 ABI 的做法是「模块把 JSON 写在 `req_ptr`，宿主读回来」——`http_bridge.rs:9-18`）⇒ ⇒ 热路径上**每轮对话**要跨 N 次边界（情感层 ＋ 记忆 ＋ 意图 ＋ LLM ＋ 工具链）⇒ ⇒ ⚠️ **未测到 ＋ 缺什么数据**：需要真组件在真机上量单次调用延迟与吞吐 |
| **调试变难** | 现在是**同进程 Rust**，断点/日志/`tracing` span 全通；变 wasm 后 ⇒ ⇒ 跨边界栈断、宿主侧看不到组件内日志（除非另做日志桥） |
| **Android 体积不减** | wasmtime **已经在** `.so` 里（2.2：374.9 MB 的 so，`wasmtime` 258 次）⇒ ⇒ 变 wasm **不省体积**（还可能因组件重复依赖而变大） |
| **移动端组件分发是新问题** | 移动端**不开 hippocampus**（Lance 在 Android 上被 SELinux 挡死 ⇒ ⇒ 端脑 panic ⇒ App 起不来）⇒ ⇒ 而现役 wasm 二进制**存海马体 blob**（`src/wasm/store.rs:96`）⇒ ⇒ 移动端**没有现成的组件落盘/下载通道** ⇒ ⇒ P2 阶段要单独解决 |
| **ABI 一改，所有组件重编** | ⇒ ⇒ **这是 wasm 化真正的锁定成本** |

### 8.4 结论（这一段就是给用户看的「wasm 到底多买到了什么」）

**WASM 多买到的是「运行时可替换」——一个只有在「叶区与大脑同处一个编译产物、且改叶区要重编大脑」时才值钱的属性。**

**而本项目的现实是：叶区实现本体已经在独立仓里跑独立进程了。** ⇒ ⇒ 「不重编大脑即换叶区」这个诉求，**独立进程早就兑现了** ⇒ ⇒ wasm 在这一格上买到的增量**很小**。

⇒ **所以推荐不是「用 wasm」也不是「不用 wasm」，而是：**
1. **端脑仓 ⇒ 废（并进大脑仓，契约零变化）** —— 这一刀把用户的第一个诉求（端脑不作为独立存在）**完整兑现**，且**不触碰任何运行时行为**。
2. **叶区 wasm 化 ⇒ 不作为整体路线，只作为低频叶区（scheduler/task_store）的试点** —— 它的价值是「验证组件宿主在大脑仓里的形态」，不是「让叶区能独立升级」（那个已经被独立仓兑现了）。
3. **热路径（temporal）⇒ 不做 wasm** —— 除非将来出现「叶区实现必须进同一个 .so 且要热换」的真需求。

### 8.5 什么条件变了推荐就变

| 触发条件 | 推荐怎么变 |
|---|---|
| 出现一个**叶区实现本体必须进大脑 .so、且要高频热换**的真需求（例如某个叶区要随用户配置实时变版本） | ⇒ **P4 提前**，并先做「热路径耦合面重设计」（1.5 六件逐件定 IDL）⇒ ⇒ 此时 wasm 的增量才兑现 |
| 移动端出现**组件分发通道**（海马体外的落盘＋下载面） | ⇒ P2 试点可提前到移动端 |
| 叶区**实现本体**开始往端脑仓里搬（与现在相反） | ⇒ **wasm 化的必要性上升** ⇒ 因为那时「改叶区＝重编大脑」才成立 |
| 独立叶区仓**停止独立发版**（合并回一个仓） | ⇒ 「独立升级」诉求重新变强 ⇒ ⇒ 此时 wasm 值得重新评估 |
| 用户把「热替换」本身当成产品功能（不是工程手段） | ⇒ wasm 化从「工程选择」变成「产品能力」⇒ ⇒ P2/P3/P4 全做 |
| C ABI 补上**版本握手 ＋ 不兼容组件显式拒绝**（P1） | ⇒ **不改变推荐**（那是 wasm 路线的**前置条件**，不是它的理由） |

## 9. 推荐（可拍板）

**推荐路线：路 A ＋ 分阶段试点（P0 → P1 → P2），不做整体 wasm 化，不做热路径 wasm。**

| 决定 | 推荐 | 一句话理由（带证据） |
|---|---|---|
| **端脑仓去留** | **废除，并进大脑仓 `encephalon`** | 端脑无 bin、无独立 HTTP 面、桌面端已不直接依赖它（1.1）⇒ ⇒ 它已经只是「大脑仓里一个独立的 crate」⇒ ⇒ 并仓**零运行时行为变化**；而保留的「最小职责集合」不自洽（7.1） |
| **叶区要不要退回 wasm** | **整体不回；低频叶区（scheduler/task_store）试点** | 「独立升级」已被独立叶区仓＋各自 semver 兑现（3.2），而 wasm 的增量（运行时可替换）在热路径上被耦合面堵死（1.5、5.2） |
| **wasm runtime 落哪** | **大脑仓**（随并仓自然达成） | wasmtime 已经在大脑的依赖图里（经 synapse），且已在 Android `.so` 里（2.2）⇒ ⇒ **不需要新建底座** |
| **组件 ABI** | **沿用现役自定义 C ABI**（不引入 WIT） | 现役 ABI 有真引擎绿样例（`mcp-wasm` 8/8），而 wasip2/WIT 在仓里**无跑通样例**、本机**无 target**（5.1）⇒ ⇒ 且 ABI 一改所有组件重编（5.2） |
| **迁移顺序** | **先并仓（契约零变化），再补 ABI 版本握手，再低频叶区试点** | 并仓可分步提交逐步回滚（6.3）；热路径 wasm **工时未测到**，拒绝给拍脑袋数字（6.2 P4） |

## 10. 待裁定项（需要用户拍板）

1. **端脑仓是否正式废除？** 若废：① 端脑仓最后 71 项在飞面的**归属**（本轮**不代提交**）；② 端脑仓历史契约文档（19 个 .md）逐字搬进大脑仓还是归档只读？
2. **「独立升级」这个词指哪一层？** 若指「叶区实现本体能独立发版」⇒ **今天已经做到了**（1.3 ＋ 3.2），无需 wasm；若指「叶区与大脑同处一个 .so 时的热替换」⇒ 那要先把叶区实现本体搬进大脑仓，**方向与现在相反** ⇒ ⇒ **这一格的答案决定 wasm 化是否值得**。
3. **热路径叶区是否保留「同进程」？** 若坚持要热替换 ⇒ 需接受 1.5 六件耦合面的重设计工时（**未测到**）。
4. **移动端是否要支持 wasm 组件？** 若要 ⇒ 需先解决「移动端无 hippocampus ⇒ 组件没有落盘/下载通道」这个新问题（6.4）。
5. **C ABI 是否要补版本握手？** 建议补（P1，3-5 人日）⇒ 不兼容组件**显式拒绝**而不是**静默少一个叶区**。
6. **本轮台账条目取号**：本条占 **U+3AEE（㫮）**（官方口径：父仓 `scripts/check-ledger-codepoint-take.mjs --verify`，落笔前那一遍作数，2026-12-11 ⇒ **逐枚双查全部 CLEAN**（具体号数**故意不写**——写出来＝占号） ⇒ ⇒ 取最高水位之上的**最高**一枚；⚠️ **正文不写别的裸号当候选**（写出来＝占号）｜⚠️ **本条不写端脑仓那一本的裸号**（⇒ ⇒ 不占号）｜⚠️ **落笔后已复扫**（见 commit message）

## 11. 未测到清单（缺什么数据）

| 项 | 为什么没量 | 缺什么 |
|---|---|---|
| wasm 组件在 Android 上的 AOT/JIT 读数（启动、内存、单次调用延迟） | 本机**无 wasm32 target**、无真机 | `rustup target add wasm32-wasip2` ＋ 一枚真组件 ＋ 真机 |
| 热路径叶区（temporal）wasm 化的工时 | 跨边界 ABI 形状**还没定**（1.5 六件耦合面） | 先做 P2/P3 量出真实 ABI 形状与序列化成本 |
| 并仓后 `libencephalon.so` 的实际体积变化 | 本轮不出包 | 并仓后跑一次 `build-android-ci.sh` 量前后大小 |
| 家族 CI 里是否有 wasm target 构建 job | 本轮未查（属另一仓 CI 面） | 查各仓 `.github/workflows/` |
| 端脑 71 项在飞面与并仓面的重叠清单 | 在飞面**未提交**（本轮只描述已提交行为） | 端脑主检出的 72 项脏文件清单 |

## 12. 本文档的口径

- **只描述已提交行为**：所有证据取自各仓 **HEAD**（`telencephalon` `ef00cce`、`encephalon` `befc606`、`synapse` `38c90af`、`mcp-wasm` `6270a0b` 等）。
- **在飞、未提交的面**：端脑主检出脏 72 项、neuron 脏 69 项、hippo-iso 脏 66 项、shadow 脏 223 项 ⇒ ⇒ **本轮一律不代改、不代提交**，且**并仓必须等端脑在飞面落地**（4.3 已记）。
- **不联网**：本轮**未 fetch origin**（到 github 的 https 刷新当前 SSL 握手失败）⇒ ⇒ 只用本地已有引用。
- **规模口径**：`git ls-files` ＋ 逐文件行数求和；未提交的工作树面**未计入**。
