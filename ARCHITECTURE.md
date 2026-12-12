# Shadow 平台架构 / Platform Architecture

> 本文描述的是**现状**。历史设计记录在 `docs/superpowers/{specs,plans,scenarios}/`（按日期存档，记录的是**当时**的决策）。两者冲突时以本文与 [`AGENTS.md`](AGENTS.md) 为准。

## 一句话

桌面端与移动端是**同一个 agent 的两个终端**。所有通信都走 **大脑 → 端脑 → 叶区**，客户端不直接调推理。

## 组件与职责

| 组件 | 仓库 | 角色 |
|---|---|---|
| **大脑** `encephalon` | iBLOC/encephalon | 顶层封装：thalamus（间脑）+ ACP 总线 + 端脑 + **单一** neuron 运行时。桌面端 `Embedded::boot()`；移动端编译成 `libencephalon.so` 跑在 App 进程内。 |
| **端脑** `telencephalon` | iBLOC/telencephalon | **agent 运行时**：会话、agent 注册表、A2A 网关、WASM host、MCP 管理、意图路由、工具调用、工作流。客户端**唯一**的对话对象。 |
| **叶区** lobes | iBLOC/{temporal,prefrontal,parietal} | 端脑内的 native lobe。**prefrontal = 意图诊断（flow selection）＋ 任务**；temporal = 对话（用前额叶的诊断结论回话）；parietal = 编排。⚠️ **2026-12-09 订正**：原先把意图诊断算在颞叶头上 ⇒ ⇒ 那一格**过期**了 —— 意图诊断已搬进前额叶（端脑里**只有**前额叶那一份实现，颞叶只**用**它的结论）。 |
| **杏仁核** `amygdala` | iBLOC/amygdala | **独立进程**的叶区：实时情绪判断。主要与 **颞叶**（对话面）和 **海马体**（情绪时间线）通信，作为 native agent 注册进端脑（`POST /telencephalon/lobes/amygdala`）。判定走确定性打分器 —— **亚毫秒，不等模型**；模型精修只在判定已经回到线上之后发生。 |
| **推理** `neuron` | iBLOC/neuron | **唯一推理实例**，OpenAI 兼容面 `/v1/chat/completions`。**叶区**调它，客户端不调它。 |
| **记忆** `hippocampus` | iBLOC/hippocampus | 长时记忆，挂在端脑面的 `/hippocampus/api/*` 下。 |

> 「叶区」不是一个独立进程：它是端脑进程内的 native lobe，由端脑持有、端脑调用。

## 链路

### 桌面端 —— 进程内 sidecar

```text
React 前端 (WebView)
   │  HTTP  端脑方言
   ▼
127.0.0.1:60080  大脑那张面（脑面 · 桌面 Rust 侧 telencephalon_http.rs 起）
   │
   ├── /shadow/v1/*            会话 / agent
   ├── /api/telencephalon/*    管理面：状态 / provider / MCP / 任务 / 语音 / thalamus 预览
   ├── /hippocampus/api/*      海马体（长时记忆）
   └── /v1/chat/completions    neuron 的 OpenAI 兼容面（挂在脑面根；叶区也指这里）
   │
   ▼
端脑内部：叶区 temporal / prefrontal / parietal (native lobe)
   │
   ▼
neuron（router-only，**没有自己的端口**）← 唯一推理实例，经脑面上的 /v1/* 进出
```

**装配只有一个入口**（三个宿主共用 —— 各拼各的必然漂）：

- `encephalon::surface::build_brain_face(options, neuron, FaceContent)` —— **大脑那张面**的唯一组装处（`encephalon/src/surface.rs`）。面里装什么由 `FaceContent` 选：`EndbrainOnly` / `EndbrainPlusNeuron` / `Full`（桌面端与独立服务器用 `Full` ⇒ 端脑方言 ＋ 推理面 ＋ `/hippocampus`；**移动端发行默认档 `mobile-memory` 也用 `Full`** ⇒ ⇒ 同样是端脑方言 ＋ 推理面 ＋ `/hippocampus`；只有非默认的 `mobile` 档才用 `EndbrainPlusNeuron`）。⚠️ **2026-12-09 订正**：原文写「移动端默认 `EndbrainPlusNeuron` ⇒ 不挂海马体」**已作废** —— Lance 就在 `mobile-memory` 档的产物里（产物级字节扫描验过）。
  ⚠️ **桌面端不许自己拼面** —— `scripts/check-brain-chain.mjs` 的 `single-brain-face-entrypoint` 规则会拦（三个宿主都必须走这一个入口）。
- `shadow-desktop/src-tauri/src/lib.rs` —— `encephalon::Embedded::boot(...)`，`Embedded` 只负责**钉住生命周期**（2026-11-03 起 neuron 改成 **router-only**：不再自己监听一个口、`neuron_port` 字段已删，推理面由统一入口挂在脑面上）。
- `shadow-desktop/src-tauri/src/telencephalon_http.rs` —— **宿主起面**：`bind 127.0.0.1:60080` ＋ `axum::serve(listener, brain_face.router)`（它拿的是 `build_brain_face` 的结果，**不再**自己调 `build_app_state` / `build_full_app`）。

前端默认地址取自 `shadow-desktop/src/lib/endpointDefaults.ts`（**唯一**一处，别的模块都从这儿取）：**默认值** = `http://127.0.0.1:60080`（桌面端 sidecar 绑的是 **IPv4** 的 `127.0.0.1:60080`，见 `telencephalon_http.rs` 的 `DEFAULT_ADDR` —— `localhost` 在 IPv6 优先的机器上先解析成 `::1` ⇒ ⇒ 打到没人听的地址）＋ **构建期覆盖** = `VITE_PREFRONTAL_URL`（web 形态**没有 sidecar** ⇒ ⇒ 靠它指到真脑；它是**默认值**不是覆盖值 ⇒ ⇒ 用户在设置里配过的地址仍然赢）。⚠️ **2026-12-09 订正**：原先写「前端 `DEFAULT_BASE_URL = http://127.0.0.1:60080`，**一行都不用改**」⇒ ⇒ 那一格**过期**了 —— 前端早已有**构建期覆盖**这一支。

### 移动端 —— Android 进程内

```text
Flutter UI (Dart)
   │  MethodChannel 'com.ibloc.shadow/encephalon_runtime'
   ▼
MainActivity (Kotlin)  ── JNI ──▶  libencephalon.so (Rust)
                                          │
                                          ├── 大脑（thalamus + ACP 总线）
                                          │     └── neuron（router-only：OpenAI 面挂在脑面上，没有第二个端口）
                                          └── 脑面（端脑方言）  127.0.0.1:0（随机端口）
```

端脑面端口由 `start_agent_surface` 绑 `127.0.0.1:0` 随机分配（端脑方言与 neuron 的 OpenAI 面**同一张面、同一个端口**——neuron 改成 router-only 后没有第二个端口了），JNI 通过 `nativeGetAgentPort` 取回；Dart 侧 `EncephalonMobileService.start()` 拿到 `{port, agentPort}`（两个值相同——字段保留兼容）后，把 `TelencephalonClient` 指向 `http://127.0.0.1:$agentPort`。端脑面没起来时，client **保持**指向外部端脑 `:60080`（指向一个没人监听的端口比指向外部端脑更糟）。

**零信任客户端模式**（显式配置才启用）：宿主调 `setZitiClient(identity, service, …)` 后，手机**不跑自己的大脑**——本地起的是零信任代理，报给 Dart 的端口就是代理的端口 ⇒ Dart 侧零改动，对话与 agent 管理全部落到远端大脑；没配身份 ⇒ 行为与今天一模一样（本地大脑照旧）。

## 协议

| 用途 | 路径 | 方法 |
|---|---|---|
| 创建会话（带人设） | `/shadow/v1/conversations` | POST `{agent?, system?}` |
| 发送消息 | `/shadow/v1/conversations/{id}/messages` | POST |
| 流式消息 | `/shadow/v1/conversations/{id}/messages:stream` | POST（流） |
| 会话列表 / 详情 | `/shadow/v1/conversations[/{id}]` | GET |
| agent 列表 / 详情 | `/shadow/v1/agents[/{name}]` | GET |
| 端脑状态（健康度） | `/api/telencephalon/status` | GET |
| agent 搜索 / 扫描 / 同步 | `/api/telencephalon/agents/{search,scan,sync/*}` | GET / POST |
| agent 管理（建 / 注册 / 装 WASM） | `/api/telencephalon/admin/agents/*` | POST / DELETE |
| MCP 服务器与绑定 | `/api/telencephalon/{mcp,admin/mcp}/*` | GET / POST / DELETE |
| 任务 | `/api/telencephalon/tasks[/{id}/confirm]` | GET / POST |
| 工作流 | `/api/flows` | GET |
| 语音（转写 / 合成） | `/api/telencephalon/voice/{transcribe,synthesize}` | POST |
| 记忆 | `/hippocampus/api/*` | GET / POST / PUT |
| **推理（仅叶区用）** | `/v1/chat/completions` | POST |

## 端口

| 端口 | 谁在听 | 说明 |
|---|---|---|
| `60080` | **大脑那张面**（桌面 Rust 侧 `telencephalon_http::serve` 起） | 桌面端固定；移动端嵌入式时是随机端口。**局域网发现开启时**（`lan-discovery.json`，显式）宽绑到所有网卡 ＋ mDNS 自报 `_ibloc-brain._tcp` —— **打开才能被发现**（关＝只听回环，扫不到也连不上）；默认仍只听回环。⚠️ 发现是一条**共享路径**（按服务类型参数化）：主要用于**自己的设备组网**，共鸣（`_shadow._tcp`）复用同一套 browse/advertise 实现。 |
| ~~`8085`~~ | ~~neuron~~ | **已作废**（2026-11-03）：neuron 改成 **router-only**，**不再自己监听** ⇒ 推理面挂在脑面根 `/v1/*`。 |
| `8081` | 外部海马体（独立 hippocampus server 自己的默认口） | **移动端不指向它** —— 手机上默认解析到 `http://localhost:60080/hippocampus`（脑面那张面）；桌面端的海马体在进程内，不占这个端口。 |
| `9500` | 杏仁核 amygdala | 独立进程叶区；`9501` 是它的 Prometheus。 |

> ⚠️ **端口不是「端脑在听」** —— 端脑是**组件**，只提供路由与方言；`bind` 端口、`axum::serve` 的是**宿主**（桌面 Rust 侧 ／ 移动端 .so 内）。见下面的「三种运行形态」。

## 改代码前必读的约束

1. **客户端不许直连推理。** 桌面端的 `neuron_infer` Tauri 命令已整个拆掉。绕过端脑 = 工具调用、意图路由、人格注入、工作流全部失效，而且**不会报错**。
2. **海马体只有一份。** 桌面端 `encephalon` 的 `hippocampus` feature 是**开着的**（`src-tauri/Cargo.toml` 里显式列了 `"hippocampus"`）⇒ ⇒ 海马体状态由**端脑**在 boot 时建、路由从**同一个** state 挂出来（桌面 Rust 侧**不再自己摸** `hippocampus_server`）⇒ ⇒ 两份 Lance 指向同一存储会抢锁。
3. **桌面端不许直接依赖 `telencephalon`。** 端脑的 path 依赖在**大脑仓**里（`encephalon/Cargo.toml` → `../telencephalon`）⇒ ⇒ 桌面端只 path 依赖 `encephalon`（＋ `synapse`）⇒ ⇒ 两份端脑 = 两套 `AppState` / `ConversationStore` 类型，传不过去 —— 而桌面端只需要**大脑那张面**，不需要自己拼端脑。
4. **叶区要指向活着的那张面（大脑那张面），而且端点必须跟着 client 走。** ⚠️ 2026-11-03 起 neuron 改成 **router-only**（不再自己监听一个口、`neuron_port` 字段已删）⇒ ⇒ `stack.neuron_addr()` 那个方法**也被删了**（还在调就编不过，E0599）⇒ ⇒ 叶区一律指**大脑那张面**（它合并了 neuron 的 OpenAI 面，「neuron 与大脑同一张面」是 2026-11-02 起的架构口径）。⚠️ 但装配完仍必须用 `native_lobes.reconfigure(...)` 显式改端点：`neuron::create_router` 每次调用都**重建** `ServerState`，而 `reconfigure` 只改 `NativeLobeRegistry` 的 `runtimes`，shadow API 走的却是另一套 `inner`（`Arc<dyn NativeLobe>`）—— **宿主改完端点、client 仍读硬编码的 `http://localhost:60080`**，于是叶区发起的 LLM 调用 connection refused 而对话照样有回音（2026-10-30 真机定位到的断链，三种形态全中）。**这条已经修好**：端脑仓新增了 `LobeClient::NativeAt(lobe, config, url)`，端点随 client 传递（`telencephalon/src/a2a/skill_router.rs`），注册表里的当前端点**赢**、环境变量降级为兜底。
5. **移动端不许留本地直连编排器。** `MainAgentNotifier`（直接拿 `ModelEngine` 跑 MNN）已删除——留着就可能被重新接上。

## 三种运行形态，同一条链路

| 形态 | 大脑那张面对外端口 | 叶区 → LLM 指向 | 修在哪 |
|---|---|---|---|
| 桌面端主进程（进程内嵌） | `127.0.0.1:60080`（**桌面 Rust 侧** `telencephalon_http::serve` 起） | **大脑那张面**（router-only ⇒ neuron 没有独立 listener） | shadow 仓 `src-tauri/src/telencephalon_http.rs` |
| 移动端 App（`libencephalon.so`） | 随机端口（`start_agent_surface` 绑 `127.0.0.1:0`） | 同上 | 大脑仓 `point_lobes_at_neuron`（已合并） |
| 独立大脑（`encephalon-server`） | `:8082` | 同上 | 同上 |

**为什么叶区指「大脑那张面」而不是 neuron 自己的 listener**：2026-11-03 起 neuron 改成 **router-only**（不再自己监听一个口）⇒ ⇒ 脑面里合并的那张 neuron 路由**就是**活着的那个实例（`neuron::create_router` 重建 `ServerState` 导致「不是活实例」的旧问题随之消失）。更要紧的是叶区的默认端点 `http://localhost:60080` 在移动端与独立大脑上**没有任何东西在听**（那张面分别是随机端口和 `:8082`）⇒ ⇒ 这就是 2026-10-30 那次「叶区 connection refused 而对话照样有回音」的成因 ⇒ ⇒ **今天已闭环**：端脑 boot 后会 `note_bound` 把真实地址写回，并 `point_lobes_at_neuron` 把叶区指到脑面自己。

### LLM 供给：叶区要的是一个 OpenAI 兼容端点

叶区发起的 LLM 调用最终落到 neuron's OpenAI 面，而那个面上**有没有模型**是宿主说了算的。三种供给方式：

| 方式 | 怎么做 | 适用 |
|---|---|---|
| 本地权重 | neuron 扫模型目录，`/v1/models` 里 `available=true` | 桌面端 / 有权重的环境 |
| **远端引擎** | `telencephalon::neuron_embed::register_remote_llm` 把一个 OpenAI 兼容端点注册进 `state.engines.llm` | **手机**（环境变量注入不了） |
| 环境变量 | `NEURON_REMOTE_BASE_URL` / `NEURON_REMOTE_MODELS` | 独立进程、桌面端 |

⚠️ **手机端只能走「远端引擎」**：neuron 的 remote 引擎只认环境变量，而 Android App 进程的环境变量由 zygote 决定、宿主注入不了（Android 10+ 连 `/proc/<pid>/environ` 都读不到）。于是移动端有一条**程序化**通道：

```text
App 的云端供应商设置 → MethodChannel → JNI → EmbeddedConfig.llm_provider
   → register_remote_llm（注册进 neuron 派发表）
   → set_default_model_for_all_lobes（叶区按这个模型 id 请求）
```

⚠️ **注册引擎 ≠ 叶区会用它**：叶区是**按模型 id** 请求 neuron's OpenAI 面的，宿主还要把叶区的默认模型指过去。两件事都要做，否则叶区只会去 `/v1/models` 里翻本地权重，最后报 `NO_MODEL_CONFIGURED`。

⚠️ **两个仓的 neuron 版本必须一致**（**这条现在是历史隐患，但纪律仍在**）：`telencephalon` 与 `encephalon` 各自锁自己的 `Cargo.lock`，`[patch]` 只在各自 workspace 生效 —— 不同版本会出现「telencephalon 自己编得过、encephalon 编不过」的情况（2026-10-30 实测：encephalon 锁在 `401f86c`，那里还没有 `neuron::engine::remote`）。⚠️ 今天两边都 path 依赖同一个 `../neuron`（0.1.0）⇒ ⇒ 隐患暂时不成立，但**改动 neuron 版本时两边仍要一起动**。

⚠️ **listener 与 router 必须共用同一份 `ServerState`**：neuron 的 `run_embedded` 把 state 建了**两份**（一份给 `NeuronHandle.state`，另一份在 `create_router` 里、**那份才是真正在服务请求的**）⇒ 往 `NeuronHandle.state` 注册的引擎，listener **完全看不见**（真机表现：`no engine registered for model 'xxx'`）。`telencephalon` 因此自己建一份 state 并让 listener 与 `NeuronEmbed::state` 共用它。

## 分布式计算：大脑是**一组模块**，不是一个进程

> **2026-11-04** —— 叶区与海马体都可以**放在别的受信设备上**；本地那个关掉，远端顶上。

大脑由三类模块组成，其中两类已经可以**放置**：

| 模块 | 切远端的机制 | 远端地址长什么样 |
|---|---|---|
| **叶区**（颞叶 / 顶叶 / 枕叶 / 前额叶 …） | `telencephalon/src/lobe_placement.rs` 的放置表（`local ⇄ remote`） | 对端的 A2A 端点：`/_zt/<service>/a2a/tasks/send` |
| **海马体**（长时记忆） | `synapse/src/hippo_target.rs` 的**显式覆盖** | `http://127.0.0.1:<代理口>/_zt/<service>/hippocampus` |
| neuron 模型 | **当前随叶区同机**（还没有独立放置） | —— |

### 「关掉本地叶区」的语义 ＝ 从 native 注册表里**拿不到**它

⇒ ⇒ 现成的 HTTP A2A 回落自动接管（`skill_router` → `LobeClient::Http`；`prefrontal` → `target.reachable_url()`，**公布地址优先于监听地址**）⇒ ⇒ **dispatch 逻辑一行不用改**。

⚠️ **放置表与注册表分开存**：注册表说「本地有哪些」，放置表说「它们在哪儿」⇒ ⇒ 「本地还剩几个叶区」这个分布式计算最需要的视图不会被混掉。

### 海马体的地址规则只有一份

`显式覆盖 › HIPPOCAMPUS_HOST › ${TELENCEPHALON_PUBLIC_URL}/hippocampus › 本机`（`synapse/src/hippo_target.rs`）⇒ ⇒ 端脑（`hippo_store` / `hippo_mirror` / `flow::learner`）、前额叶、桌面端、移动端**全走这一条** ⇒ ⇒ 谁也不许自己抄一遍优先级。

⚠️ **「显式覆盖」这一档存在的原因**：**Android 进程设不了环境变量** ⇒ ⇒ 移动端只能走 setter（`setHippocampusBaseUrl` / `setZitiClient` / `setZitiServer`）。

### ⚠️ **海马体只有一份** —— 「两个大脑各连同一个 rustfs」与本文档上面第 2 条约束直接冲突

Lance 数据集是**单写者**；`local_s3_sync` 是**单向备份**（远端被本地覆盖），**不是共享存储** ⇒ ⇒ 两个 hippocampus 实例指向同一个 rustfs ⇒ ⇒ **谁后写谁覆盖**，而且**不报错**。

⇒ ⇒ **正确形态：一个海马体服务 ＋ `tenant_id` 区分各 agent**（`hippocampus/hippocampus-storage/src/lance/config.rs` 的 `StorageMode` 注释自己写着这一句）⇒ ⇒ 「多台设备共享记忆」＝ **那些设备不跑本地海马体**，记忆读写走那一个。

### 四个产品场景

| 场景 | 形态 | 走到的机制 |
|---|---|---|
| 一 · 手机性能不够 | 手机**不启动大脑**，直接用 PC 的 | 零信任**客户端**模式（手机起代理，Dart 侧零改动） |
| 二 · 手机性能一般 | 手机只留颞叶 / 顶叶 / 海马体 | 叶区放置（其余标 `remote`）＋ 海马体指向 PC（**按上面那条改成「只跑一个海马体」**） |
| 三 · 手机性能过剩 | 手机跑整颗大脑，**PC 反过来**用它的 | 零信任**服务端**模式（手机发布脑面，走 `encephalon/src/ziti.rs` 的**唯一** serve） |
| 四 · 多台备用机 | 主力机留颞叶 / 前额叶 / 海马体；备用机起顶叶 / 枕叶 ＋ 模型 | 叶区放置（顶叶 / 枕叶在备用机）＋ 海马体指向主力机 |

⚠️ **证据等级**：两条放置腿都有**承载级**读数（生产**同一条**代码路径在 loopback 上真跑）；**真网级**（真的 controller ＋ edge router）仍**一次都没跑过** ⇒ ⇒ 5 条 `#[ignore]` 已备好（`synapse/src/transport/ziti/live_tests.rs`）。

⇒ ⇒ **仍然欠着**：① 手机身份文件分发 UI；② 两端「大脑来源」的可点开关（Rust 侧机制齐了，UI 没有入口）；③ neuron 模型还没有独立放置（当前「叶区 ＋ 模型」绑在一台机器上）。

## 杏仁核（独立进程叶区）

```text
用户 → 端脑内嵌的 temporal（影子对话真正在跑的那条路）
             │  A2A
             ▼
          端脑 telencephalon ──REST /emotion/observe（500ms 上限）──▶ 杏仁核 amygdala（:9500）
             ▲                                                                │
             │ system prompt 尾部挂一条情绪注记（ambient 信号）              │
             └──────────────────────────────────────────────────────────────┘
                                                                          │ 情绪时间线 + 心境快照
                                                                          ▼
                                                                       海马体 hippocampus

杏仁核 ──POST /a2a/tasks/send (skill=emotion_affect)──▶ 颞叶 temporal（独立服务，WebRTC/直连那条路）
          只有心境真的突变时才推；推的是「持续心境」，不是「这一轮的情绪」
```

* **⚠️ 影子对话这条路上没有颞叶仓那个独立服务** —— 端脑内嵌的 `TemporalLobe`
  才是影子对话真正在跑的实现（`skill_router.rs` 里 `temporal` 走进程内的
  `LobeClient::NativeAt`）。颞叶仓的 `AMYGDALA_URL` 那条路服务于它自己的
  WebRTC/直连场景。**别把两者当成同一条路。**
* **拉（影子对话这一轮）**：端脑按注册表里 name=`amygdala` 的那条记录打
  `POST {url}/emotion/observe`（body `{"text":"…"}`）⇒
  `{emotion, confidence, valence, arousal, mood}` —— 确定性打分器，亚毫秒，
  **不等模型、不等海马体**。注记挂在 persona 尾部 ⇒ 落在 system message 里
  最靠近用户轮次的位置（`compose_system_prompt` / `llm_messages` / `call_llm`
  的签名一个都没改）。注记带**两层**信号：**这一句**的判定 + **持续心境**
  （`mood.dominant` / `mood.streak`）—— 语气该跟的是**心境**，不是单句。
* **⚠️ 情绪这条路的叶区只拿注册表的「只读视图」，不是 `AppState`** —— ⚠️ **前提变了**：
  端脑 boot 时会把 `AppState` **附给 native 叶区**（`attach_app_state`）⇒ ⇒ 调 `handle`
  时 `app_state` 现在是 `Some` ⇒ ⇒ 「有 AppState 就会去起摄像头 runner」这件事对
  **别的**叶区（`VisualTask` 分支）成立 ⇒ ⇒ 而**情绪**只需要「谁注册了、在哪」⇒ ⇒
  给它一份 `Arc<LobeCache>`（与端脑注册叶区用的是**同一份**）就够，别的什么都给不了它。
* **推（心境突变）**：杏仁核只有心境**突变**（主标签变了，或效价移动超阈值）
  才回推颞叶的 `emotion_affect` skill，让对话调整语气。
  ⚠️ 回推 payload **必须带 `user_id`** —— synapse 的 `JsonCtx` 把它收在具名字段，
  少了它每一次技能调用都报 `invalid context: missing field user_id`；
  而回推是 best-effort 的 ⇒ **这个失败从来没人看见**。
* **记忆**：每轮判定一条（`dimension=session`，uri `emotion:event:<会话id>:<ts>`），
  每 N 轮一条心境快照（`dimension=user`，uri `emotion:profile:<用户id>:<ts>`）。

⚠️ **注册路径**：`POST /telencephalon/lobes/{name}`（端脑挂的是这个）。
`synapse::lobe::register_with_encephalon` **先打这个新路径**，只有它 404 才回落旧路径 `/encephalon/lobes/{name}`（`synapse/src/lobe/encephalon_registration.rs`）⇒ ⇒ temporal / occipital 的自注册**今天不会 404**。
杏仁核**没有**用那个 helper：自己打正确路径，只有正确路径 404 时才回落旧路径。

⚠️ **海马体的 wire 坑**：请求体是 **camelCase**（`tenantId`/`sessionId` —— 发 snake_case 会被
静默忽略，写进 default 租户）；`dimension` 只能**小写**（`user`/`agent`/`session`/`resources`）；
`content` 是**字符串**。

⚠️ **按路径依赖 synapse 的新 crate 第一次构建会挂**：新解析拿到 `a2a-client-lf 0.2.9`（拉
`a2a-lf 0.4.2`），而 synapse 写的是 `a2a-lf 0.3` 的 API ⇒ 图里两个 `a2a` 版本 ⇒ **synapse 自己
编译不过**。解法：`cargo update -p a2a-client-lf --precise 0.2.5`（杏仁核的 `Cargo.lock` 已钉住）。

### 杏仁核是「可选 agent」：注册状态就是情绪的开关

**情绪在 agent 执行过程中是可选的。** 开关只有一个：**杏仁核有没有注册进端脑**。

* **要情绪** ⇒ 杏仁核注册进端脑（默认），它发布 per-turn 判定，agent 循环里的叶区拿得到。
* **不要情绪** ⇒ **不注册**（`AMYGDALA_REGISTER=0`）⇒ 杏仁核**一条判定都不发**，
  A2A（端脑调它）与 REST（颞叶直连它）两条路都 **404**。

⚠️ **REST 那条路必须一起关**：颞叶是**直连**杏仁核的，绕过了端脑。
只关注册、留着 REST 口子的话，「不注册」就等于没说 —— 颞叶照样把情绪喂进 agent 循环。
注册状态必须是**唯一**的开关，不能有侧门。

未注册时仍可用的是**观测**、不是**参与**：`/health`、`/.well-known/agent.json`、
`/emotion/state`、`/emotion/history`。

| 谁 | 怎么知道 | 它不在时 |
|---|---|---|
| 杏仁核自己 | `AMYGDALA_REGISTER=0` | 不注册、不发布判定；其余照常 |
| 颞叶 temporal（独立服务） | `AMYGDALA_URL`（**没有默认值**，是「去哪问」而不是「要不要情绪」） | 连不上 / 超时 / 404 —— 一律 `None`，那一轮只是没有情绪信息，**对话照常** |
| 端脑 telencephalon | agent 注册表（按 name=`amygdala` 找 url） | 没注册 ⇒ 没东西可问 ⇒ 对话照常，**缺情绪不是错误**；点名一个没注册的 agent ⇒ **404**（没注册 = 不存在） |

端脑侧**没有任何「可选 agent」的特殊逻辑** —— 注册表就是事实来源，
「要不要情绪」由部署方决定，不该由路由器去猜。

## 跨端契约（可执行的守门员）

| 脚本 | 管什么 | CI |
|---|---|---|
| `scripts/check-brain-chain.mjs` | 上面 5 条约束（9 条规则） | `Brain chain check` |
| `scripts/check-agent-surface.mjs` | 能力清单 ↔ 两端路由、生成物漂移、两端手写色值、玻璃语义对等 | `Cross-client consistency check` |
| `scripts/gen_tokens.mjs --check` | 设计 token 漂移 | `Design token drift check` |
| `scripts/gen_nav.mjs --check` | 导航结构漂移 | `Navigation drift check` |
| `brand/gen-icons.mjs --check` | 品牌资产漂移 | `Brand asset drift check` |

## 相关文档

- [`AGENTS.md`](AGENTS.md) —— 唯一知识库：架构决定、踩过的坑、验证记录
- [`docs/superpowers/architecture/2026-10-29-brain-chain.md`](docs/superpowers/architecture/2026-10-29-brain-chain.md) —— 链路改造全文（含改造前后对比）
- [`docs/superpowers/architecture/2026-10-29-cross-platform-design-system.md`](docs/superpowers/architecture/2026-10-29-cross-platform-design-system.md) —— 跨端设计系统（一份真相源，两端投影）
- [`shadow-desktop/ARCHITECTURE.md`](shadow-desktop/ARCHITECTURE.md) —— 桌面端细节
- [`shadow-mobile/ARCHITECTURE.md`](shadow-mobile/ARCHITECTURE.md) —— 移动端细节
