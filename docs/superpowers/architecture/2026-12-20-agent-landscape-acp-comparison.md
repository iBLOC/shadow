# 外部编码工具接入同口径对比（ACP 为主判据）：五个候选 × shadow 侧接法与三档结论

> 2026-12-20 · iBLOC/shadow · 「外部编码工具统一走 ACP —— 逐个候选取证，然后回答『shadow 自己起 opencode server 该不该保留』」
> 取证日期 **2026-12-20**（两批取数：**01:2x** 首批 ＋ **03:5x** 收尾复核，逐条标注见 §0 与 §9）· 本轮**只读取证与结论**：仓内除本文、索引行与台账条目外**没有一行产品代码改动**；**未装任何新工具**、**未起任何长驻服务**、**兄弟仓只读**。

---

## 0. 口径与来源纪律

| 条 | 口径 |
|---|---|
| **主判据** | **ACP（Agent Client Protocol）入口是否存在**。每个候选都写清：形态（stdio／tcp）、怎么起、协议版本、关键方法名。HTTP SDK／MCP／A2A 降为**次要出路**，列在表里但不当判据 |
| **事实源** | ① 官方文档站 ② 官方仓库／官方 npm 元数据 ③ 官方 SDK 文档 ④ crates.io／docs.rs ⑤ **本机读数**（注册表、CLI `--help`、app.asar／bundle 逐字扫描）⑥ **仓内读数**（文件＋行号）⑦ **兄弟仓已提交代码**（本轮新增一族，见 §6.1） |
| **官方自报 vs 第三方复现** | 分开标注。ACP 适配器（`claude-agent-acp`／`codex-acp`）是**独立仓库**，本文标「官方 ACP 注册库下的适配器仓库」，**不**当厂商自报 |
| **未装 ≠ 不支持** | 本机没装的工具，**判定依据取自官方文档与官方适配器仓库**，不是「没装 ⇒ 不支持」；本机安装态**单独一栏** |
| **本仓侧** | 只描述**已提交**行为并给出文件＋行号；**人日与行数是评估结论**，明确标注 |
| **同名不同物** | shadow 现有的「ACP 总线」是 **Agent Communication Protocol**（进程内广播），**不是** Zed 的 Agent Client Protocol ⇒ 本文一律写全称区分 |
| **来源标注（本文新加）** | 每条外部／本机断言分两类：**〔实测〕**＝本轮（2026-12-20）在本机跑出来的（命令输出／逐字扫描）；**〔文档〕**＝本轮联网取到的官方页面正文（**附页面路径 ＋ 取数时刻**） |
| **两批取数时刻**（**本轮未复核到正文的页面**一律在 §9 单列） | **第一批（本会话早期）2026-12-20 01:2x**（MCode CLI 文档、crates.io、npm 元数据等）｜**第二批（收尾复核）2026-12-20 03:5x**（opencode／Zed／Claude／OpenAI／ACP SDK quickstart **均 HTTP 200 复核成功**）｜⚠️ 凡第二批**取不到正文**的页面（MCode 两页返回**搜索存根**、ACP 官网 **network error**）⇒ 一律标「**文档记载，本轮未复核到正文**」并写明原因（见 §9） |

---

## 1. 这一轮要回答的三个问题

1. **五个候选**（MiniMax Code／ZCode／Claude Code／Codex／opencode）各自**有没有 ACP 入口**，形态是什么 ⇒ ⇒ 一张**同口径对照表**（§6，9 个维度）；
2. **三档结论**：**① 能直接兼容**（shadow 改成派给它）／**② 能兼容但要加适配层**（写清加什么、人日）／**③ 不兼容**（写清差在哪）；
3. **单独回答**：在有 MiniMax Code／ZCode 的前提下，**shadow 自己起 `opencode serve` 这条路该不该保留**（§8）。

### 1.1 ACP 是什么（主判据的准绳）

ACP 是 **Agent Client Protocol**（Zed Industries 起头，Apache-2.0）：**宿主（client）** 把活派给**另一个 agent（ACP agent）**去跑。

| 项 | 事实 | 来源 |
|---|---|---|
| 传输 | **newline-delimited JSON-RPC over stdin/stdout**（子进程形态） | [官方 Python SDK quickstart](https://agentclientprotocol.github.io/python-sdk/quickstart/) |
| 协议版本 | **v1 稳定**；v2 是 draft（feature `unstable_protocol_v2`） | 同上 |
| 关键方法 | `initialize`（带 `protocolVersion`）→ `session/new`（带 `cwd` ＋ `mcpServers`）→ `session/prompt` → `session/update`（**流式通知**）→ `session/request_permission` → `session/cancel` | 同上 |
| 角色分工 | shadow 是 **client**（宿主），编码端是 **agent**（被派活的那个） | 同上 |
| Rust 侧现成件 | crates.io `agent-client-protocol` **最新 5.9.0**（2026-12-11，Apache-2.0），feature **`process`**（原生子进程）＋ **`stdio`**（传输适配） | [crates.io](https://crates.io/api/v1/crates/agent-client-protocol) · [docs.rs](https://docs.rs/agent-client-protocol/latest/agent_client_protocol/) |
| Rust 侧上手形状 | `Client.v1().name("my-client").connect_with(transport, …)` → `cx.send_request(InitializeRequest::new(ProtocolVersion::V1))` → `cx.build_session_cwd()?.run_until(…)` → `session.send_prompt(…)` | [docs.rs](https://docs.rs/agent-client-protocol/latest/agent_client_protocol/) |
| 协议官方站点 | https://agentclientprotocol.com/ | **仓内已提交代码的引用**：`C:/Projects/iBLOC/prefrontal/src/acp_outbound.rs:33` 的 `[acp]: https://agentclientprotocol.com/` ｜⚠️ 本轮 2026-12-20 03:5x 联网取该站 **network error** ⇒ ⇒ 本文**不引该站正文**，只引这条**可核的仓内引用** |

⇒ ⇒ **两条对本轮结论直接有用的推论**：

- **ACP 的原生形状就是「stdin/stdout 子进程」**，不是 HTTP 服务 ⇒ ⇒ shadow 当 client 时**不必起任何外部工具的服务**（这正是 §8.2❷ 那条约束的落点）；
- Rust 侧**有现成 crate**（带 `process` ＋ `stdio`）⇒ ⇒ shadow 的「客户端胶水」**不必手写协议层**；**而且家族里已经有一份能用的实现**（`synapse::acp::AcpClient` ＋ `prefrontal` 的 `acp_delegate`，见 §6.1）⇒ ⇒ §6.4 的口径是「**复用 ＋ 接线**」，不是「从零自建」。

---

## 2. 候选一：MiniMax Code —— **ACP 原生，但本机缺 CLI**

### 2.1 官方口径

| 断言 | 来源 |
|---|---|
| **`mcode acp` 把 MiniMax Code 作为 Agent Client Protocol server 运行** | [CLI 集成页](https://agent.minimaxi.com/docs/cli/integrations.md) |
| 命令参考里 `acp` 一行逐字：**「通过 stdio 启动 Agent Client Protocol server」** | [命令参考](https://agent.minimaxi.com/docs/cli/reference.md) |
| ACP server **经 stdin/stdout 通信**，**stdout 只走协议消息**，**日志写 stderr** | 同上 |
| 启动形状：`mcode acp`；可带 `--profile <name>`；环境变量 `MINIMAX_PROFILE`、`MINIMAX_DATA_DIR` | 同上 |
| 编辑器配置形状：`{"agent_servers":{"minimax-code":{"type":"custom","command":"mcode","args":["acp"],"env":{}}}}` | 同上 |
| 能力边界：回复／工具状态、文件位置与 Diff、**权限确认**与问题选择、**取消运行**、模型与 Plan 控制、`/btw`（协议方法 `mcode/session/btw`）、`contextWindow` 与用量展示 | 同上 |
| 认证：`mcode login`，或 `mcode acp login --region <region>` | 同上 |
| 三种入口表：TUI ／ Headless（`mcode exec`）／ **ACP（「通过 ACP stdio 接入编辑器或其他 Agent 宿主」）** | [功能页](https://agent.minimaxi.com/docs/cli/features.md) |

**Headless 那条另算**（不是 ACP）：`mcode exec` 有完整 headless 参数表（`--input/--input-format/--cwd/--file/--model/--effort/--prompt-mode/--session/--continue/--permission/--timeout/--max-steps/--output-format{text,json,stream-json}/--output-schema/-o`）与 `ExecResult` JSON 形状（`schemaVersion`／`type:"exec.result"`／`runId`／`sessionId`／`turnId`／`status`／`output`／`model`／`usage`／`durationMs`）⇒ ⇒ 它是**次要出路**（脚本／CI 形态），不是本轮主判据 ｜ 来源：[自动化页](https://agent.minimaxi.com/docs/cli/automation.md)。

**再一条次要出路**：TypeScript SDK `@minimax-ai/code-sdk`（走本机 `mcode exec --output-format stream-json` 驱动 CLI，要求 CLI ≥ 0.6.3）｜来源：[SDK 页](https://agent.minimaxi.com/docs/cli/sdk.md)。

### 2.2 本机读数（装没装、桌面端有没有）

| 读数 | 结果 |
|---|---|
| `Get-Command mcode` | **NOT-ON-PATH** |
| `C:\Users\87462\AppData\Local\Programs\MiniMax Code`（注册表 DisplayName **MiniMax Code 3.1.27**）下有无 `mcode.exe`／`.cmd`／`.ps1` | **无** |
| `npm ls -g --depth=0` | pnpm 目录 → **`(empty)`** |
| `C:\Users\87462\.minimax\bin` 内容 | 只有 `mcode-tools*.cmd` ＋ `mavis-trash*` ⇒ ⇒ **无 `mcode` CLI** |
| 桌面端 `C:\Users\87462\AppData\Local\Programs\MiniMax Code\resources\app.asar` 里的 ACP 协议符号 | **全部 0 命中**（`agentclientprotocol`／`session/new`／`session/prompt`／`session/request_permission`／`mcode/session/btw`／`AgentSideConnection`／`ClientSideConnection`）｜**统计口径（本轮实测）**：asar 头递归 **文件总数 28 568**；按最后一个后缀判定 **`.js` ＝ 17 816**、**`.js+.mjs+.cjs` ＝ 20 131**；本轮实扫范围＝`.js/.mjs/.cjs/.json/.html/.css` 共 **21 028** 个文件（**333 003 651 B**）⇒ ⇒ `contextWindow` 在该范围内命中 **3 509** 次（那是**模型目录字段**，与 ACP 无关） |

⇒ ⇒ **桌面端在、CLI 不在**；**ACP 入口在 CLI，不在桌面端** ⇒ ⇒ 这是一条**装机缺口，不是接口缺口**。

**附带发现（不在本轮结论内，但值得记一笔）**：MCode 安装目录带 `C:\Users\87462\AppData\Local\Programs\MiniMax Code\resources\resources\shadow-desktop-host\1.0.0\win32-x64\component.json`（bundleId `com.minimax.shadow-desktop-host`，exe `minimax-background-desktop.exe`），`C:\Users\87462\.minimax\shadow-desktop\host.log` 记录它以命名管道 `\\.\pipe\minimax-shadow-<uuid>` 起 shadow 桌面宿主（preflight `edition=0xa1`）⇒ ⇒ **桌面端与 shadow 之间已有一条宿主通道**（与本轮的「外部编码工具接入」是两条不同的面，但未来可能合流）。

---

## 3. 候选二：ZCode —— **方向相反：有 ACP SDK，但出口是自有协议**

### 3.1 本机安装与 CLI 形态

| 读数 | 结果 |
|---|---|
| 注册表 | **ZCode 4.2.1**，`C:\Program Files\ZCode`（`ZCode.exe`；`C:\Program Files\ZCode\resources\app.asar` 389 107 495 B；`C:\Program Files\ZCode\resources\glm\zcode.cjs` 16 198 741 B） |
| 数据面 | `C:\Users\87462\.zcode\`（`cli/{agents,artifacts,db,exec,log,memories,plugins,rollout}`、`v2/`、`backup/`、`workspace/`）＋ `AppData\Roaming\ZCode\{session,rum-electron-store}` |
| CLI 入口 | `C:\Program Files\ZCode\resources\glm\zcode.cjs`；其 `.node-bundle-meta.json` 逐字：`source: apps/zcode-cli/packages/cli/dist/zcode.cjs`、`runtime: electron-node`、`version: 0.13.3`、`spawnArgs: ["app-server","--stdio"]`、`nativeConfigDir: ".zcode/cli"` |
| CLI 命令表（从包内 help 字符串逐字取） | **`app-server`**（「Run the ZCode Protocol stdio app server」）／`commands`／`doctor`／`login [zai|bigmodel]`／`logout`／`plugins`／`skills`／`tui`／`version`；选项含 `-p/--prompt`、`--cwd`、`--resume <sessionId>`、`--target`、`--mode {build,edit,plan,yolo,guarded}`、`--surface {terminal,desktop}`、`--attach`、`--browser-use` |

### 3.2 ACP 判定（本轮决定性的一格）

| 读数 | 结果 | 含义 |
|---|---|---|
| ZCode 自带 `node_modules/@agentclientprotocol/sdk@0.21.1`（Zed Industries，Apache-2.0）——**它就装在 `C:\Program Files\ZCode\resources\app.asar` 里**（本轮实测命中路径：`node_modules/@agentclientprotocol/sdk/dist/{acp.js,jsonrpc.js,stream.js,schema/*.js}`） | **SDK 在** | 但「有 SDK」≠「是 ACP agent」 |
| ZCode **自己的**代码（工件＝`C:\Program Files\ZCode\resources\glm\zcode.cjs`，单文件 16 198 741 B）里 `agentclientprotocol`／`session/prompt`／`session/request_permission` | **0 命中**；`session/new` **1 命中**（错误串「session/new 超时」上下文，**不是方法表**） | **它自己不是 ACP agent**（⚠️ 该读数**只对 `zcode.cjs` 成立**，见上一行） |
| ⚠️ **但 ZCode 安装包的 `resources\app.asar` 里 ACP 符号是有的**（本轮实测：asar 头递归 **31 963** 个文件） | `agentclientprotocol` **274** 次／`session/new` **5**／`session/prompt` **12**／`session/request_permission` **4** | 命中**全部来自内嵌的 SDK**（下一行那条「自带 SDK」**就在 asar 里**）；ZCode **自己的**代码里这些方法名仍是 0 ⇒ ⇒ **结论不变（ZCode 不对外提供 ACP agent），但「0 命中」这句话只对 `zcode.cjs` 成立** |
| `zcode.cjs` 里 `clientCapabilities` 的命中处逐字 | 是 **MCP**：`io.modelcontextprotocol/clientCapabilities`，协议修订 **`2026-07-28`** | 那不是 ACP |
| 唯一与 ACP 相关的命中是**目录名**：`v2/acp-config`、`v2/acp-auth`、`v2/acp-traffic-proxy`、`v2/acp-stream-diagnostics` | 各命中 1 次，且都出现在同一份「目录类别 → 路径」清单里 | ZCode 桌面端把 ACP 当**上游对端**（做 config／auth／traffic-proxy／stream-diagnostics 的**客户端侧**设施） |

### 3.3 ZCode 自己的协议（这才是它的可编程入口）

`zcode.cjs` 内逐字常量：`spt="ZCode Protocol"`、`apt=1`；方法命名空间是

```
session.created / session.closed / session.upserted / session.persisted
turn.started / turn.completed / turn.failed / turn.phase.*
permission.requested / permission.resolved
tool.call.started / tool.call.completed / tool.call.failed
stream.chunk · message.* · plan.enter / plan.exit
```

外加 **9 个 `zcode/*` 扩展方法**（`zcode/browserUse`、`zcode/toolSurface`、`zcode/errorPresentation` 等）。

⇒ ⇒ **没有 `session/new`／`session/prompt` 这套 ACP 方法名**（`session/new` 仅 1 次，出现在错误串「session/new 超时」的上下文里，不是方法表）。

⇒ ⇒ **结论**：ZCode 的可编程入口是 **ZCode Protocol（自有）**，**不是 ACP**。

---

## 4. 候选三／四：Claude Code 与 Codex —— **自身没有 ACP 入口，但有适配器**

### 4.1 Claude Code

| 断言 | 来源 |
|---|---|
| 本机 `Get-Command claude` | **NOT-ON-PATH**（**未装**） |
| 官方编程面是 **Claude Agent SDK**（Python／TypeScript），跨语言驱动同一 agent loop | [Agent SDK 概览](https://code.claude.com/docs/en/agent-sdk/overview) |
| 官方 headless 形状：**把 CLI 当子进程跑**，加 `-p` 与 `--output-format json` | 同上 |
| **Claude Code 自身没有 ACP 入口**；ACP 形态是**适配器**：`agentclientprotocol/claude-agent-acp`（前 `zed-industries/claude-code-acp`，Apache-2.0，**v0.113.0**，2026-11-26），用官方 Claude Agent SDK 实现 ACP agent | 该适配器仓库 |
| npm 包 `@zed-industries/claude-code-acp` **0.16.2** | [npm](https://www.npmjs.com/package/@zed-industries/claude-code-acp) |
| ⚠️ **该页现文已改，不作逐字引文**：现文用 **ACP Registry** 这套说法（第 17 行逐字「The ACP Registry is the primary way to install common External Agents in Zed.」）并把 Codex／Claude 列为其支持的外部 agent（第 34／33 行）⇒ ⇒ **抓取版本里没有** `codex-acp`／`claude-agent-acp`／`adapter` 字样⇒ ⇒ 「适配器」这个事实改由**适配器仓库**（`agentclientprotocol/claude-agent-acp`，Apache-2.0）＋ **npm 包**（`@zed-industries/claude-code-acp` **0.16.2**）独立支撑 | [Zed 文档](https://zed.dev/docs/ai/external-agents)（**现文**，11 442 B） |

⇒ ⇒ **Claude Code 能当编码执行端**，但走 ACP 的前提是**旁边有那个适配器进程**（第三方，不是 Claude Code 自带）。

### 4.2 Codex

| 断言 | 来源 |
|---|---|
| 本机 `Get-Command codex` | **NOT-ON-PATH**（**未装**） |
| 官方三面：**非交互式用 `codex exec`**／代码驱动用 **Codex SDK**／要保持对话、流式事件与审批用 **`codex app-server`**（双向 JSON-RPC；JSON-RPC lite 变体＝无 `jsonrpc:"2.0"` 头、JSONL over stdio；官方脚注说「stdio 指容器内 stdin/stdout，托管形态下常被隧道成持久连接」） | [Unlocking the Codex harness](https://openai.com/index/unlocking-the-codex-harness/) |
| **Codex 自身没有 ACP 入口**；ACP 形态是**适配器** `agentclientprotocol/codex-acp`（npm 包名 **`codex-agent-acp`**，**2.14.1**，2026-12-03） | 同上 ＋ [npm](https://www.npmjs.com/package/codex-agent-acp) |
| 适配器自述逐字：**「codex-acp is a stdio ACP agent server. It starts the Codex App Server, translates ACP requests into Codex operations, and maps Codex events back into the client」** | 同上 |
| ⚠️ **不可逐字复现**：Zed 页**现文已改**（现文＝「ACP Registry 是安装外部 agent 的主路径」，只列 Codex／Claude，**没有** `codex-acp` 字样）⇒ ⇒ 该事实改由 **npm 包 `codex-agent-acp` 2.14.1** ＋ **适配器仓库 `agentclientprotocol/codex-acp`** 独立支撑（上一行）｜现文只作「Zed 侧存在 Codex 接入路径」的**存在性**证据，**不作逐字引文** | 同上（**现文**） |
| 另有第三方 `cola-io/codex-acp`（**社区，非官方**） | —— |

⇒ ⇒ **Codex 能当编码执行端**，同样靠适配器；适配器内部再起 Codex App Server。

---

## 5. 候选五：opencode —— **原生 ACP（五个候选里原生自带 ACP 的两个之一，且本机已装）**

### 5.1 本机真机读数

| 读数 | 结果 |
|---|---|
| 注册表 DisplayName | **OpenCode 2.4.2**，`C:\Users\87462\AppData\Local\Programs\@opencode-aidesktop` |
| CLI 二进制 | `C:\Users\87462\AppData\Local\Programs\@opencode-aidesktop\resources\opencode-cli.exe`；`opencode-cli.version` → **`2.4.2`**；**`opencode` 不在 PATH** |
| `opencode-cli.exe --help` 子命令表 | 含 **`acp`（描述逐字「Start an Agent Client Protocol server」）**、**`serve`（描述逐字「Start the v2 API and web server」）**、`api`、`run`、`service`、`session`、`mcp`、`auth` 等 |
| `opencode-cli.exe acp --help` | 逐字：`DESCRIPTION Start an Agent Client Protocol server` ／ `USAGE opencode acp [flags]` ／ flag `--login` |

### 5.2 官方文档口径

| 断言 | 来源 |
|---|---|
| `opencode acp` 走 **newline-delimited JSON-RPC over stdin/stdout，ACP protocol version 1** | [ACP 页](https://opencode.ai/docs/cli/acp/) |
| 逐字：**「`opencode acp` starts a private OpenCode server for its own use. It doesn't connect to the shared background service, and it doesn't open a network port for ACP.」** | 同上 |
| agent capabilities：`loadSession`／`mcpCapabilities{http:true,sse:false}`／`promptCapabilities{embeddedContext:true,image:true}`／`sessionCapabilities{additionalDirectories,close,delete,fork,list,resume}` | 同上 |
| 会话方法：`session/new`（**cwd 必须是绝对路径**）、`session/load`（重放历史）、`session/resume`、`session/fork`、`session/close`、`session/delete`、`session/list`（每页 ≤100、带 cwd 过滤与 cursor）、`session/prompt`（**同时只允许一个**）、`session/cancel` | 同上 |
| 权限面走 ACP 协议的 `session/request_permission`（**协议层事实**：该方法名是 ACP 规范里的；⚠️ **本页正文里没有这个字面串** —— 现文用散文写「OpenCode rejects pending permission requests」，第 150 行）｜认证方法 `opencode-login`（agent 型或 terminal 型）；`--print-logs` 把日志写 stderr | 同上 |
| 默认**共享后台服务**（`opencode service start/stop/set disabled`）；`--standalone` 私有；`--server <url>` 指定；`opencode run` 供脚本／CI | [CLI 页](https://opencode.ai/docs/cli/) |

⇒ ⇒ **五个候选里，原生自带 ACP agent 入口的是两个**：MiniMax Code（`mcode acp`）与 opencode（`opencode acp`）；Claude Code／Codex 的 ACP 要靠外部适配器；ZCode 压根不是 ACP。⇒ ⇒ 在**本机已装**的两个候选里，opencode 是**唯一「自己就实现 ACP agent」的**（另一个已装的是 ZCode，而它不是 ACP）。

---

## 6. 同口径对照表（本轮主交付物）

**读法**：每格＝同一维度下的**事实**，不是打分。未装的工具，**判断依据取自官方文档与官方适配器仓库**（本机安装态单独一栏）。**本表共 9 个维度**（① ACP 入口有没有 ② ACP 形态 ③ 协议版本／关键方法 ④ 次要出路 ⑤ 本机安装态 ⑥ 接进 shadow 的协议面 ⑦ shadow 侧工作量 ⑧ 能不能当编码执行端 ⑨ 许可／来源）｜**来源简标**（每格都带）：〔M〕＝§2 MiniMax Code｜〔Z〕＝§3 ZCode｜〔C〕＝§4.1 Claude Code｜〔X〕＝§4.2 Codex｜〔O〕＝§5 opencode｜〔S〕＝§6.1 shadow／家族现状｜〔F〕＝§6.4 家族既有实现（synapse ＋ prefrontal）—— **简标指向的章节里是完整链接或本机读数**。

| 维度 | **MiniMax Code** | **ZCode** | **Claude Code** | **Codex** | **opencode** | **shadow 现有栈（本仓已提交）** |
|---|---|---|---|---|---|---|
| **ACP 入口有没有** 〔M〕〔Z〕〔C〕〔X〕〔O〕〔S〕 | ✅ **有，且原生**（`mcode acp`，在 CLI 里）〔M〕 | ❌ **没有**（自带 ACP **SDK** 但只当**客户端侧**设施用）〔Z〕 | ⚠️ **自身没有**；靠**适配器** `claude-agent-acp` 〔C〕 | ⚠️ **自身没有**；靠**适配器** `codex-acp` 〔X〕 | ✅ **有，且原生**（`opencode acp`）〔O〕 | 三处检索面内**零接入**（`shadow-desktop`／`encephalon/src`／`diencephalon`）〔S〕，**但家族里已有 ACP 实现**（synapse ＋ prefrontal）〔F〕 |
| **ACP 形态（怎么起／怎么连）** 〔M〕〔Z〕〔C〕〔X〕〔O〕 | **stdio** 子进程：`mcode acp`（可带 `--profile`；stdout 只走协议消息、日志走 stderr）〔M〕 | —— | **stdio** 子进程（适配器进程）〔C〕 | **stdio** 子进程（适配器进程；内部再起 Codex App Server）〔X〕 | **stdio** 子进程：`opencode acp`（**自起私有 server，不连共享后台，不开网络端口**）〔O〕 | —— |
| **协议版本 / 关键方法** 〔M〕〔Z〕〔C〕〔X〕〔O〕 | ACP v1 族：`initialize`→`session/new`→`session/prompt`→`session/update`→`session/request_permission`→`session/cancel`；另有扩展方法 `mcode/session/btw` 〔M〕 | 自有 **ZCode Protocol**（`spt="ZCode Protocol"`、`apt=1`）：`session.created/closed/upserted/persisted`、`turn.started/completed/failed/phase.*`、`permission.requested/resolved`、`tool.call.started/completed/failed`、`stream.chunk`、`message.*`、`plan.enter/exit` ＋ 9 个 `zcode/*` 扩展 〔Z〕 | ACP v1 族（经适配器）〔C〕 | ACP v1 族（经适配器）〔X〕 | ACP **version 1**；`session/new`（cwd 必须绝对路径）／`load`／`resume`／`fork`／`close`／`delete`／`list`（≤100/页、cwd 过滤＋cursor）／`prompt`（同时只允许一个）／`cancel`；权限走 `session/request_permission` 〔O〕 | —— |
| **次要出路（非 ACP）** 〔M〕〔Z〕〔C〕〔X〕〔O〕〔S〕 | **Headless CLI** `mcode exec`（`--output-format stream-json` ＋ `ExecResult` JSON 形状）；**TypeScript SDK** `@minimax-ai/code-sdk` 〔M〕 | 同上：**ZCode Protocol**（`app-server --stdio`） 〔Z〕 | **Claude Agent SDK**（Python／TS）；headless `-p` ＋ `--output-format json` 〔C〕 | `codex exec`；**Codex SDK**；`codex app-server`（双向 JSON-RPC／JSONL over stdio）〔X〕 | `opencode serve`（v2 API＋web server）；`opencode run`；共享后台服务 〔O〕 | **A2A**（入站 `encephalon/src/a2a_server.rs` ＋ 出站 `encephalon/src/a2a/gateway.rs`）；**MCP**（桌面 `shadow-desktop/src-tauri/src/mcp_catalog.rs`／大脑 `encephalon/src/mcp/`）；**AG-UI** 〔S〕 |
| **本机安装态（2026-12-20）** 〔M〕〔Z〕〔C〕〔X〕〔O〕 | ⚠️ **桌面端 3.1.27 在、CLI 未装**（`mcode` 不在 PATH；安装目录无 CLI；npm 全局空；`C:\Users\87462\.minimax\bin` 无 CLI）⇒ ⇒ **ACP 入口当前不可用**（**装机缺口，不是接口缺口**）〔M〕 | ✅ **已装 4.2.1**（`C:\Program Files\ZCode`） 〔Z〕 | ❌ **未装**（不在 PATH）〔C〕 | ❌ **未装**（不在 PATH）〔X〕 | ✅ **已装 2.4.2**（CLI 在 `C:\Users\87462\AppData\Local\Programs\@opencode-aidesktop\resources\opencode-cli.exe`，**不在 PATH**）〔O〕 | —— |
| **接进 shadow 的协议面** 〔M〕〔Z〕〔C〕〔X〕〔O〕〔S〕〔F〕 | ✅ **ACP（stdio 子进程）** —— shadow 当 **client**，当 subprocess 起 〔M〕 | ❌ **不能直接进 ACP 面**；要进就得 shadow 自写 ZCode Protocol ↔ ACP 翻译 〔Z〕 | ✅ **ACP（stdio 子进程）** —— 但要先有适配器二进制 〔C〕 | ✅ **ACP（stdio 子进程）** —— 但要先有适配器二进制 〔X〕 | ✅ **ACP（stdio 子进程）** 〔O〕 | shadow 宿主／大脑侧现有面：**A2A／MCP／AG-UI** 〔S〕；**ACP 在宿主与大脑侧零接入**，**但家族里已有**（prefrontal 工具面 ＋ synapse 客户端库）〔F〕 |
| **shadow 侧工作量（评估结论，非已落地事实）** 〔M〕〔Z〕〔C〕〔X〕〔O〕 | **＋1–3 人日**（复用同一条 ACP 通道；只多「spawn 参数 ＋ 认证态 ＋ 能力差异」三处配置）＋ **装机链另计**（CLI 分发／版本钉）〔M〕 | **25–45 人日**（自写协议翻译 ＋ **长期跟着 ZCode 版本走**）⇒ ⇒ 与「不自建外部协议适配层」冲突 ⇒ ⇒ **不接** 〔Z〕 | **＋2–5 人日/个**（不写翻译；只管适配器的获取、版本钉、spawn 参数、失败态）〔C〕 | **＋2–5 人日/个**（同上）〔X〕 | **14–25 人日**（**复用**家族既有实现 ＋ 桌面端接线 ＋ **补权限面**；见 §6.4）〔F〕（**含**把 `serve` ＋ HTTP 那条换掉）〔O〕 | —— |
| **能不能当编码执行端** 〔M〕〔Z〕〔C〕〔X〕〔O〕 | ✅ **能** —— ACP 原生。**前提**：本机装上 CLI（本轮**未装**）〔M〕 | ❌ **不能**（除非自写翻译层）〔Z〕 | ✅ **能** —— 前提是适配器装上 〔C〕 | ✅ **能** —— 前提是适配器装上 〔X〕 | ✅ **能** —— **五个里最省事**（**原生自带 ACP 的两个之一**，且本机已装）〔O〕 | —— |
| **许可／来源** 〔M〕〔Z〕〔C〕〔X〕〔O〕〔S〕 | 闭源厂商产品 〔M〕 | 闭源厂商产品 〔Z〕 | 适配器：Apache-2.0（官方 ACP 注册库下的适配器仓库） 〔C〕 | 适配器：npm `codex-agent-acp`（注册库下）；另有**社区** `cola-io/codex-acp` 〔X〕 | 开源 〔O〕 | 自有 〔S〕 |

### 6.1 shadow 侧现状（已提交行为，逐条带路径）

| 事实 | 位置 |
|---|---|
| 外部类型枚举 `ExternalAgentType = 'opencode' \| 'openclaw' \| 'claude' \| 'custom' \| 'mcp'` | `shadow-desktop/src/types/index.ts:12` |
| 协议枚举 `AgentProtocol = 'a2a' \| 'opencode' \| 'openclaw' \| 'mcp'` | `shadow-desktop/src/types/index.ts:15` |
| **`openclaw` 只有类型／i18n／卡片颜色，无任何实现**；**`claude` 同理** | `shadow-desktop/src/types/index.ts:12,44`、`shadow-desktop/src/components/business/AgentCard/AgentCard.tsx:15`、`shadow-desktop/src/i18n/en-US.json:481` ＋ `shadow-desktop/src/i18n/zh-CN.json:481` |
| 桌面端 opencode 实现：**自己起 server** | `shadow-desktop/src-tauri/src/opencode_manager.rs`（**212 行**） |
| → `launch()` 第 **36** 行起；`.args(["serve","--port",&port])` 第 **45** 行 | 同上 |
| → `check_installed()` 第 **75** 行（跑 `opencode --version`） | 同上 |
| → `install()` 第 **84** 行；第 **86** 行逐字 `sh -c "curl -fsSL https://raw.githubusercontent.com/anomalyco/opencode/main/install.sh \| sh"`（⚠️ **org 疑为旧名**：官方现址 `github.com/sst/opencode` HTTP 200，而 `anomalyco` 那条路径本机 raw 取不到） | 同上 |
| → `stop()` 第 **97** 行；`kill` 被 **`#[cfg(unix)]`**（第 **104** 行）包着 ⇒ ⇒ **Windows 上「停」其实没停** | 同上 |
| 前端 opencode store（**107 行**），invoke 的命令名逐字 `opencode_list_instances`／`opencode_launch`／`opencode_stop`／`opencode_check_installed`／`opencode_install` | `shadow-desktop/src/stores/opencodeStore.ts` |
| Tauri 命令注册 ＋ handler | `shadow-desktop/src-tauri/src/lib.rs:**629-635**` ／ `:1693` 起 |
| 大脑侧「ACP」总线＝ **Agent Communication Protocol**（**同名不同物**），首行逐字「//! ACP (Agent Communication Protocol) envelope types.」 | `C:/Projects/iBLOC/encephalon/src/acp.rs:1` |
| 同上，bus 首行逐字「//! In-process ACP message bus, backed by `tokio::sync::broadcast`.」 | `C:/Projects/iBLOC/encephalon/src/bus.rs:1` |
| 逐字：「⚠️ The bus is **in-process**. A question that has to cross a process boundary goes over A2A, not over ACP.」 | `C:/Projects/iBLOC/encephalon/src/acp.rs:86-87` |
| ⇒ ⇒ **现有 ACP 总线既不能当 ACP client，也不能当 ACP host**：它没有角色、没有握手、没有跨进程 | 同上 |
| 跨进程那条是 **A2A**：入站 `C:/Projects/iBLOC/encephalon/src/a2a_server.rs`（`/a2a/tasks/send` 等）＋ 出站 `C:/Projects/iBLOC/encephalon/src/a2a/gateway.rs`（`ENCEPHALON_A2A_PEERS`，可选 mTLS）＋ `encephalon/src/a2a/client.rs` ⇒ ⇒ **在 A2A 上 shadow 同时能当 client 与 server** | `C:/Projects/iBLOC/encephalon/src/a2a/` ＋ `C:/Projects/iBLOC/encephalon/src/a2a_server.rs` |
| 兄弟仓已有 Rust ACP crate 先例：`agent-client-protocol = { version = "2.2", optional = true }` ＋ feature `acp` | `C:/Projects/iBLOC/prefrontal/Cargo.toml:53,160`；`C:/Projects/iBLOC/synapse/Cargo.toml:139,183` |
| 桌面端 **无**该依赖 | `shadow-desktop/src-tauri/Cargo.toml`（grep 零命中） |
| **兄弟仓已有 ACP 客户端实现（synapse）** —— `AcpClient::connect` **spawn 子进程并跑 `initialize` 握手**；`prompt` 每次开一个**新** `session/new`（握手复用），事件经 `translate_update` 翻译 | `C:/Projects/iBLOC/synapse/src/acp/`：`client.rs` **382** 行、`translate.rs` **203** 行、`spec.rs` **127** 行、`mod.rs` **83** 行、`session.rs` **20** 行 ＝ **815 行**（**已提交**：`git ls-files src/acp` 五条全在索引里）｜依赖 `agent_client_protocol::schema::v1::{InitializeRequest, NewSessionRequest}` |
| **兄弟仓已有 ACP 出站委托（prefrontal）** —— 工具描述逐字「Dispatch a task to an external ACP coding agent (OpenCode, Claude Code, Codex, …) and return its final output.」 | `C:/Projects/iBLOC/prefrontal/src/acp_outbound.rs` **466** 行（`AcpOutboundRegistry`；注释逐字「Built on `synapse::acp::AcpClient`, which owns the subprocess spawn + `initialize` handshake」）＋ `src/tools/acp_delegate.rs` **201** 行＋ `src/bin/acp_stub_agent.rs` **73** 行（测试桩）＋ `tests/acp_delegate.rs` **191** 行 ＝ **931 行**（**已提交**：`6fbfd17 feat(prefrontal): ACP 出站委托`） |
| 既有实现的**架构口径**逐字：「ACP reaches *external CLI coding agents* spawned as local subprocesses over stdio. Both feed the same tool surface (`a2a_delegate` / `acp_delegate`).」 | `C:/Projects/iBLOC/prefrontal/src/acp_outbound.rs:9-11`（同文件 `:4-5` 点名「OpenCode, Claude Code (via `claude-agent-acp`), Codex (via `codex-acp`), Gemini, …」） |
| **既有实现的缺口**：`session/request_permission` 在两仓**零命中** ⇒ ⇒ **权限确认面不在既有实现里** | `C:/Projects/iBLOC/synapse`（0 处）、`C:/Projects/iBLOC/prefrontal`（0 处）（本轮全仓 `.rs` 扫描） |
| **父仓台账早有这条记录**（本轮最初漏掉的那一格） | `AGENTS.md:21930`（**合线树实测行号**；基线 `7d1a0898` 为 21872）逐字：「**ACP outbound delegation** (2026-09-27, local) | prefrontal `acp_delegate` tool + `acp_outbound` registry dispatch tasks to ACP coding agents (OpenCode / Claude Code / Codex) via `synapse::acp::AcpClient`; `Config.acp` presets; `acp_stub_agent` test double;」 |
| **三处检索面内零 ACP 接入**（⚠️ **检索范围不含兄弟仓** ⇒ ⇒ 「全家桶零 ACP 接入」这句**标签宽于检索范围**，已按实物改写）：在 `shadow-desktop`／`encephalon/src`／`diencephalon` 三处 grep `session/new\|session/prompt\|agentclientprotocol`，命中全是 **AG-UI／MCP 的 `protocolVersion`** | `shadow-desktop/src/lib/agui/protocol.ts`、`encephalon/src/mcp/transport_clients.rs:503-511` 的 `2024-11-05`、`diencephalon/examples/mcp_http_server.rs` |

### 6.2 一条必须点破的事：shadow 现有的「ACP」**不是** ACP

|  | 名称 | 跨进程？ | 角色分工 | 协议方法名 |
|---|---|---|---|---|
| **shadow 现有那条** | Agent **Communication** Protocol | ❌ **进程内**（`tokio::sync::broadcast`） | 无（广播总线） | `AcpEnvelope{id,from,to,topic,event,at_ms,reply_to}`、`publish/request/serve` |
| **本轮主判据那条** | Agent **Client** Protocol | ✅ **跨进程**（stdio 子进程） | **client ⇄ agent** | `initialize`／`session/new`／`session/prompt`／`session/update`／`session/request_permission`／`session/cancel` |

⇒ ⇒ 「shadow 已经有 ACP」这句话**在本轮是假的**（那是一条**同名**的进程内总线）⇒ ⇒ ACP 这条线在 shadow 侧是**全新面**，不是「接线」。

### 6.3 大脑 ACP 总线 与 ACP 的角色分工能不能对上？

**不能直接对上，但方向是通的**：

- 大脑那条总线是**进程内**的、**无角色**的（谁都能 publish 谁都能 serve）⇒ ⇒ 它**没有**「宿主派活给编码 agent」这个语义；
- ACP 要的恰恰是**有角色**的：shadow 当 **client**，编码端当 **agent**，中间有 **initialize 握手**与**协议版本协商**；
- ⇒ ⇒ 两者**不是同一个东西的两代版本**，而是**两个不同的协议面** ⇒ ⇒ 正确的接法是**用家族既有的 ACP 面**（prefrontal 的 `acp_delegate` ＋ synapse 的 `AcpClient`，见 §6.1），**不是**把总线改造成 ACP。
- ⇒ ⇒ **「ACP 这条线在 shadow 侧是全新面」这句也要改**：ACP 那条面**已经在家族里开好了**（`prefrontal` 的 `acp_delegate` 工具 ＋ `synapse::acp::AcpClient`，§6.1）⇒ ⇒ 缺的不是「一条面」，而是**桌面端那侧没接线** ＋ **权限面没做**。

### 6.4 客户端胶水：复用还是重写（评估结论）

**落点建议（本轮修订）**：**不新建 ACP client** —— 家族里**已经有一份可用的**（`synapse::acp::AcpClient` **815** 行 ＋ `prefrontal` 的 `AcpOutboundRegistry`／`acp_delegate` **931** 行，**均已提交**，见 §6.1）⇒ ⇒ 桌面端要做的是**接线**（把 `opencode serve` ＋ HTTP 那条换成调既有 `acp_delegate`），**不是**在桌面端或大脑侧重写协议层。

**为什么落在 prefrontal／synapse 这一侧**：既有实现的注释逐字写着「ACP reaches *external CLI coding agents* spawned as local subprocesses over stdio. Both feed the same tool surface (`a2a_delegate` / `acp_delegate`).」⇒ ⇒ 家族对这件事的既有分工是：**工具面（prefrontal）派活 ＋ 客户端库（synapse）说协议**；shadow 桌面端只需**成为派活的那一方**（它已经在派 A2A 活给 peer，见 `DelegateToPeerDialog`／`a2a_delegate`）⇒ ⇒ **「在大脑侧重写一个 ACP client」这个原建议作废**（那会与既有实现重复）。

| # | 件 | 量级 |
|---|---|---|
| 1 | **桌面端接线**：把 `shadow-desktop/src/stores/opencodeStore.ts`（107 行）那套 serve／HTTP 语义，换成**调既有 `acp_delegate`**（发任务 ＋ 收最终输出 ＋ 流式事件） | **5–10 人日** |
| 2 | **权限面**（**既有实现缺这一格**：两仓 `session/request_permission` **0 命中**）：把 ACP 的权限回包落成**问用户**的确认卡（对齐端脑那套 allow／ask／deny 语义） | **3–5 人日** |
| 3 | **配置／装机／失败态收口**：`Config.acp` 预设搬到桌面侧、适配器二进制版本钉、崩溃与超时归一、失败上报 | **3–5 人日** |
| 4 | 判据与闸 ＋ 真机读数（**这一族目前没有专项闸**，见 §10） | **3–5 人日** |

⇒ ⇒ **合计 ≈ 14–25 人日**（**复用口径**：上表四档**直接相加** 5–10 ＋ 3–5 ＋ 3–5 ＋ 3–5；**各档之间有少量重叠**，实际可略低于相加值；复用**既有 815 ＋ 931 行，**不是**从零自建）｜⚠️ **另一档（自建口径）**：若**不**复用、自建 ACP client，则 ≈ **18–32 人日**、Rust 侧约 **800–1 500 行** —— 那是**与既有实现重复**的**自建**口径，**不推荐**；**14–25 与 18–32 是两个不同口径的两个数，不是同一个数的两个值**。

⚠️ **这一格的边界**：① 既有实现**能**做的：`initialize` 握手、`session/new`、`session/prompt`、`session/update` 事件翻译（`translate.rs`）＋ 子进程托管 ⇒ ⇒ **协议层不用手写**；② 既有实现**不能**做的：**权限回包**（`session/request_permission` 零命中）⇒ ⇒ 权限面必须**新做**；③ 「`session/new` 的 cwd 必须是绝对路径」这条**约束仍然成立**（§5.2 官方口径）⇒ ⇒ 复用不豁免它：**shadow 给编码端的工作目录口径**仍要定。

---

## 7. 三档结论

### 7.1 ① 能直接兼容（shadow 改成派给它）

| 候选 | 派发形状 | shadow 侧要做的事（**评估结论**） |
|---|---|---|
| **opencode** | `opencode acp`（stdio 子进程） | 见 §6.4（**复用**家族既有 ACP 实现 ＋ 桌面端接线 ＋ **补权限面**，**14–25 人日**） |
| **MiniMax Code** | `mcode acp`（stdio 子进程） | **同一条派活通道**（同一个 `acp_delegate` 面，只是 spawn 命令不同）＋ **1–3 人日**（spawn 参数／认证态／能力差异三处配置）＋ **装机链另计**（CLI 分发／版本钉） |

**这两条能直接兼容，是因为 ACP 本身就是「stdio 子进程」这个形状** ⇒ ⇒ shadow 不需要为它们写任何协议翻译 ⇒ ⇒ **而且连客户端都不用写**（家族已有 `synapse::acp::AcpClient` ＋ `prefrontal` 的 `acp_delegate`，§6.1）⇒ ⇒ 桌面端要做的只是**接线 ＋ 补权限面**（§6.4）。

### 7.2 ② 能兼容但要加适配层（写清加什么、人日）

| 候选 | 加什么适配层 | 人日（评估结论） | 谁背这个适配器 |
|---|---|---|---|
| **Claude Code** | **不写协议翻译**；写的是「**装适配器 ＋ 管适配器生命周期**」：`@zed-industries/claude-code-acp`（0.16.2）的获取、版本钉、spawn 参数、崩溃／退出码归一、失败态上报 | **2–5** | **第三方**（`agentclientprotocol/claude-agent-acp`，Apache-2.0） |
| **Codex** | 同上，适配器是 **`codex-agent-acp`**（2.14.1） | **2–5** | **第三方**（`agentclientprotocol/codex-acp`；另有**社区** `cola-io/codex-acp`） |

⇒ ⇒ 这两档的**关键区别**是：**shadow 不写协议翻译**（符合「不自建外部协议适配层」），但**要对一个自己不完全掌控的第三方进程负责**（版本漂、行为变化、退出语义）⇒ ⇒ 适配器升级必须**跟上游一起钉**，不能各装各的。｜✅ **家族既有的实现已经点名这两个适配器**（第三方佐证）：`C:/Projects/iBLOC/prefrontal/src/acp_outbound.rs:4-5` 逐字「OpenCode, Claude Code (via `claude-agent-acp`), Codex (via `codex-acp`), Gemini, …」⇒ ⇒ 「适配器是官方 ACP 形态」这件事，**不只**由上游仓库说明，**家族里已在用**。

### 7.3 ③ 不兼容（差在哪）

| 候选 | 差在哪 |
|---|---|
| **ZCode** | ① **协议不同**：它的可编程出口是**自有的 ZCode Protocol**（`app-server --stdio`，方法名 `session.created`／`turn.started`／`permission.requested`／`tool.call.*`／`stream.chunk`…），**没有一个 ACP 方法名**（`session/new`／`session/prompt` 零命中）；② **方向相反**：它自带 `@agentclientprotocol/sdk@0.21.1`，但那套设施（`v2/acp-config`／`acp-auth`／`acp-traffic-proxy`／`acp-stream-diagnostics`）是**客户端侧**的（去**连**别人的 ACP agent），不是**对外提供** ACP agent；③ 要接它，shadow 必须**自写 ZCode Protocol ↔ ACP 翻译层**（**25–45 人日**，评估结论），且要**长期跟着 ZCode 版本走** ⇒ ⇒ 与「不自建外部协议适配层」这条硬约束**正面冲突** ⇒ ⇒ **结论：不接** |
⚠️ **口径澄清**：ZCode 安装包里**确实**有 ACP 符号（§3.2 实测 asar 内 `agentclientprotocol` **274** 次），但**全部来自内嵌的 SDK**（客户端侧设施），ZCode **自己的**代码里 ACP 方法名仍是 0 ⇒ ⇒ 「ZCode 不对外提供 ACP agent」这个**结论不变**，变的只是**读数按工件分开**（`zcode.cjs` 一侧 0 命中 ＋ asar 一侧 274 次）。

---

## 8. 单独回答：shadow 自己起 `opencode serve` 这条路该不该保留？

### 8.1 推荐（**一句话**）

**「保留 opencode 这个编码执行端，但把接入形态从『shadow 自己起 `opencode serve` ＋ HTTP』换成『shadow 当 ACP client 起 `opencode acp` 子进程（stdio）』。」**

**换句话说：该保留的是**能力**，该换掉的是**形态**。⇒ ⇒ **`opencode serve` 这条具体路径，在新形态落位后退役**（不是立刻删，是「不再作为默认接入面」）。

### 8.2 理由（四条，逐条带读数）

**❶ 官方有现成的替代入口，而且是同一个工具自己家的** —— `opencode acp`（本机真机读到子命令 `acp`，描述逐字「Start an Agent Client Protocol server」；`acp --help` 逐字 `DESCRIPTION Start an Agent Client Protocol server` ／ `USAGE opencode acp [flags]`）。

**❷ 官方文档明写新形态不开网络端口** —— 逐字：**「`opencode acp` starts a private OpenCode server for its own use. It doesn't connect to the shared background service, and it doesn't open a network port for ACP.」** ⇒ ⇒ 与「**shadow 不起外部工具的服务**」这条约束**完全对齐**；而 `serve` 形态恰恰是**要开一个 localhost 监听面**的。

**❸ `serve` 形态在本仓有三处具体代价（都是已提交行为，不是推测）**：

| 代价 | 读数 |
|---|---|
| **端口面** | `launch()` 用 `portpicker::pick_unused_port()` 随机选端口，再 `.args(["serve","--port",&port])` ⇒ ⇒ 多一个监听面、多一类（防火墙／安全软件／多实例）干扰面；ACP 子进程**没有端口** |
| **进程面** | `stop()` 里的 `kill` 被 **`#[cfg(unix)]`** 包着（`opencode_manager.rs:104`）⇒ ⇒ **Windows 上「停了」其实没停**（只把状态改成 `Stopped`）⇒ ⇒ ACP 形态下子进程句柄在 shadow 自己手里，**能真停** |
| **装机面** | `install()` 用 `sh -c "curl -fsSL … \| sh"`（`:86`）⇒ ⇒ **Windows 上 `sh` 未必在**；且 URL 里的 org `anomalyco` 与官方现址 `sst/opencode` 对不上 ⇒ ⇒ 这条装机链在 Windows 上**本来就脆** |

**❹ 通道统一面：五个候选里四个有 ACP 入口**（opencode 原生／MiniMax Code 原生／Claude Code 与 Codex 经适配器）⇒ ⇒ **其中原生自带的是两个** ⇒ ⇒ shadow 侧**只需要一条 ACP client 通道 ＋ 一张「候选 → spawn 命令 ＋ 能力差异」的配置表** ⇒ ⇒ 而 `serve` 是**第二套协议**（HTTP ＋ opencode 自己的 `/session` API）⇒ ⇒ 两条通道并存＝**两套会话模型、两套权限模型、两套错误处理**，而 `session/request_permission` 与 `permission.requested` 的语义**本来就该统一**｜⚠️ **补一条既有实现的证据**：`session/request_permission` 在 `synapse`／`prefrontal` 两仓**零命中** ⇒ ⇒ **整个家族都还没有权限回包** ⇒ ⇒ §6.4 第 2 格不是「顺手加」，是**必须新做的那一格**。

### 8.3 换成 ACP 之后，shadow 侧具体要写什么

| 现在的（`serve` 路径） | 换成 ACP 之后 |
|---|---|
| `shadow-desktop/src-tauri/src/opencode_manager.rs`（**212 行**）自己 spawn `opencode serve --port N`，再自己选端口、自己存 `port` 字段 | spawn `opencode acp`，**stdio 管道**，**无端口字段** |
| `POST http://127.0.0.1:{port}/session`（建会话） | `session/new`（**cwd 必须是绝对路径**） |
| `POST /session/{id}/message`（发消息） | `session/prompt` ＋ `session/update`（流式通知）＋ `session/cancel` |
| ——（`serve` 这条路**没有**权限回包面）⚠️ **依据**：**整个家族都缺这一格**（`session/request_permission` 在 `synapse`／`prefrontal` 两仓**零命中**） | `session/request_permission` ⇒ 落成**问用户**的确认卡 |
| `stop()` 在 Windows 上**不杀进程** | 子进程句柄在 shadow 手里 ⇒ **能真停** |
| 装机：`sh -c curl \| sh` | 装机链**另立**（官方安装器／包管理器），并且**要钉 org 名字**（现址 `sst/opencode`） |

**代价**：§6.4 那张胶水清单（**14–25 人日**，**复用**口径，评估结论；§6.4 里那档「若不复用、自建」的 **18–32 人日**是**自建**口径、**不推荐**，两者别混用）＋ **一条过渡期**（`serve` 与 `acp` 并存一段时间，老形态退役后再拆）⇒ ⇒ 粗估 **＋3–5 人日**过渡成本。

### 8.4 三个必须一起说清的边界

1. **这不等于「退休 opencode 能力」** —— 桌面端的 opencode 是产品要的能力（`ExternalAgentType` 里就有它、前端有 store、有卡片、有 i18n）⇒ ⇒ **删能力是产品决定，不是本轮技术评估能替的** ⇒ ⇒ 本条只给「换接入形态」的推荐。
2. **过渡期必须留退路** —— `serve` 形态是**已提交且已有前端入口**的行为 ⇒ ⇒ 直接换形态会**打断已有用户路径** ⇒ ⇒ 建议「新形态先做、老形态标为 legacy 并保留一个版本周期」。
3. **别把「官方文档说不开端口」读成「opencode 内部不起 server」** —— 逐字说的是 **private server（给自己用）＋ 不开网络端口** ⇒ ⇒ 换形态省掉的是**监听面与端口协调**，不是 opencode 内部的进程。

---

## 9. 局限声明（未查到清单 ＋ 本文的诚实边界）

| 项 | 状态 |
|---|---|
| **MiniMax Code 的 CLI 本机没装** | **未装**（读数见 §2.2）⇒ ⇒ 本文关于「MCode 有 ACP 入口」的判断**来自官方文档**（`integrations.md`／`reference.md`／`features.md`），**不是本机跑出来的** ⇒ ⇒ **本机端到端 ACP 往返未验证** |
| **Claude Code／Codex 的 ACP 往返** | 两家**本机都未装**（不在 PATH）⇒ ⇒ 「有 ACP 入口」的判断**来自官方文档 ＋ 适配器仓库 ＋ npm 元数据**（逐条见 §4）⇒ ⇒ **适配器未在本机跑过** |
| **opencode 的 ACP 往返** | ✅ **本机真机读到**（子命令 ＋ `--help` 逐字）＋ 官方文档方法集 ⇒ ⇒ 但**本轮未真的起一次 `opencode acp` 子进程做握手**（本轮**不起长驻服务**）⇒ ⇒ **握手与流式通知未实跑** |
| **ZCode 的 ACP 判定** | ✅ **本机逐字扫描**（**按工件分开**：`zcode.cjs` 一侧 ACP 方法名 0 命中；`resources\app.asar` 一侧 274 次**全部来自内嵌 SDK**）⇒ ⇒ 但「它也能提供某种我没看到的 ACP 入口」这一可能性**没有官方文档正面排除**（**未查到** ZCode 官方 ACP 文档页；原因：本轮未取到该页）⇒ ⇒ 本文只按**本机取证**记 |
| **MCode 两页本轮未复核到正文** | 2026-12-20 03:5x 复核 `https://agent.minimaxi.com/docs/cli/integrations.md` 与 `.../reference.md`：**HTTP 200，但返回的是该站的**搜索 API 存根**（1 827／3 398 B，形如「Use this search API to find relevant content across this site…」）⇒ ⇒ 这两条按「**文档记载，本轮未复核到正文**」处理；正文取自本会话早期（2026-12-20 01:2x）取到的版本 |
| **ACP 官网本轮取不到** | 2026-12-20 03:5x 取 `https://agentclientprotocol.com/` **network error** ⇒ ⇒ 本文**不引该站正文**；协议官方站点只经**仓内已提交代码的引用**（`C:/Projects/iBLOC/prefrontal/src/acp_outbound.rs:33`）引用 |
| **本轮联网复核成功的页面（2026-12-20 03:5x，均 HTTP 200）** | `https://opencode.ai/docs/cli/acp/`（14 361 B）｜`https://zed.dev/docs/ai/external-agents`（11 442 B）｜`https://code.claude.com/docs/en/agent-sdk/overview`（3 651 B）｜`https://openai.com/index/unlocking-the-codex-harness/`（16 406 B）｜`https://agentclientprotocol.github.io/python-sdk/quickstart/`（3 919 B）｜⚠️ 第一批（01:2x）取的 MCode CLI 页与 crates.io／npm 元数据**未再联网复核** |
| **与复核口径的数值差异（不掩盖）** | `.js` 计数：本轮 **17 816**（复核者 17 821）｜`.js+.mjs+.cjs`：本轮 **20 131**（复核者 20 136）｜`contextWindow`：本轮 **3 509**（复核者 4 106）｜ZCode asar `agentclientprotocol`：本轮 **274**（复核者 275）⇒ ⇒ 差异来自**后缀判定与扫描范围**（本轮实扫＝`.js/.mjs/.cjs/.json/.html/.css` 共 21 028 文件／333 003 651 B；asar 计数只数**文件内容**里的字面出现）⇒ ⇒ 本文写**本方口径与实测值**，不写未复核的他人读数 |
| **家族既有 ACP 实现（本轮补测）** | ✅ **已提交**（`git ls-files src/acp` 五条全在索引；`6fbfd17 feat(prefrontal): ACP 出站委托`）⇒ ⇒ §6.1 的四行、§6.4 的「复用而非重写」口径、§8.2❹ 的权限缺口**都基于这两份已提交代码** |
| **shadow 侧人日与行数** | 全部是**评估结论**，不是已落地事实 ⇒ ⇒ 依据是「ACP crate 省掉协议层、但省不掉会话／提示流／权限三格」这一形状判断 |
| **本轮改了什么** | 仓内**只有三处**：本文 ＋ `INDEX.md` 索引行 ＋ `AGENTS.md` 台账条目；**零产品代码改动**、**未装任何工具**、**未起任何服务**；**兄弟仓只读**（未改其一行）｜⚠️ **合线与推送的逐字读回不在本文**：按仓内惯例落在 `AGENTS.md` 本条（U+3CD8）的 **⑦ 合线与推送读数** 里 |
| **本轮工作树与 master 的关系** | 本文档落在隔离工作树 `C:\Projects\iBLOC\shadow\.worktrees\feat-agent-landscape-acp-20261220`（分支 `feat/agent-landscape-acp-20261220`，基点 `c71f3ffa`）⇒ ⇒ 本刀**期间** master 被并发会话推到 `f3b31a6a`（含 `fd1ac709` 桌面端启动路径那笔）⇒ ⇒ **§6.1 的行号已按「合线后的 master 树」重验**：master 改了 `opencode_manager.rs`（11 行）与 `lib.rs`（1 行）⇒ ⇒ `opencode_manager.rs` 由 211 行变 **212 行**、内部行号**整体 +1**；`lib.rs` 注册块由 `:628-634` 变 `:629-635`、handler 由 `:1692` 变 `:1693` ⇒ ⇒ **本文引行号一律是合线后的号**（分支上的旧号已作废）｜⚠️ **目录计数按 git 树重数**：master 期间新增的那份 `.md` 在 `docs/` 下、**不在** `docs/superpowers/architecture/` 里 ⇒ ⇒ `git diff c71f3ffa master -- docs/superpowers/architecture` **为空** ⇒ ⇒ 合线后该目录仍是 **87** 个文件（85 份 .md ＋ 2 份非 .md），**不是 88** |
| **兄弟仓** | 本轮**一字未动**（`encephalon`／`prefrontal`／`synapse` 只**读**：读了 `synapse/src/acp/`（815 行）与 `prefrontal/src/acp_outbound.rs`、`prefrontal/src/tools/acp_delegate.rs`、`prefrontal/src/bin/acp_stub_agent.rs`＋`tests/acp_delegate.rs`（931 行），并跑了全仓 `.rs` 的 `session/request_permission` 扫描）⇒ ⇒ 文中对它们的描述全是**读数**，不是提案落地 |

---

## 10. 复跑与续做

**每格带来源简标**（简标指向 §2–§5／§6.1／§6.4 里的**完整链接或本机读数**），再在 §6 表加一行 ⇒ ⇒ 「官方自报 vs 第三方复现」两栏不许合并；**「本机安装态」与「ACP 入口有没有」必须分两栏**（这正是「未装 ≠ 不支持」的落点）；**维度数照 §6 的 9 个走**，新增维度要同时改 §6 读法行与本行；
- **本机读数怎么复跑**：
  - opencode：`& 'C:\Users\87462\AppData\Local\Programs\@opencode-aidesktop\resources\opencode-cli.exe' acp --help`
  - MCode 装没装：`Get-Command mcode`；桌面端有无 ACP：`C:\Users\87462\AppData\Local\Programs\MiniMax Code\resources\app.asar` 里 grep `agentclientprotocol`
  - ZCode 协议面：`C:\Program Files\ZCode\resources\glm\zcode.cjs` 里读 `spt="ZCode Protocol"` 那一段常量
  - shadow 侧：`shadow-desktop/src-tauri/src/opencode_manager.rs`（**212 行**）、`shadow-desktop/src/stores/opencodeStore.ts`（107 行）、`shadow-desktop/src/types/index.ts:12,15`
- **本文不替代任何一盏闸**：它是取证与结论，**不是**判据；落任何一刀都要另配闸（我们那套「先写判据、再写实现」的习惯）⇒ ⇒ **注意：仓内目前没有「编码执行端接入」这一族的专项闸**（`scripts/check-external-tools.mjs` 管的是**外部工具的模型配置接线与密钥材料纪律**，不是执行端接入）⇒ ⇒ 要动这块，**先补闸**。
