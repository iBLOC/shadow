# 桌面端对话内容：AG-UI ／ A2UI ／ OpenUI Lang 三协议落地核实

- 日期：2026-12-16
- 工作树：`C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261216-cb17bd38`（分支 `feat/auto-20261216-cb17bd38`，未合 master、未推远端）
- 证据目录：`C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261216-cb17bd38\artifacts\conversation-three-protocols-20261216\`
- 口径：**主机级**（未合 master、未推远端 ⇒ 不许称「CI 上绿」）

## 0. 一句话结论

三种协议**都已经在对话内容里真的渲染出来过**（AG-UI ＝ 这一轮的线缆与工具结果；A2UI ＝ 真大脑吐的那块面；OpenUI Lang ＝ 真模型产的程序经官方渲染器画出的卡），**但其中一格是假绿**：A2UI 内联那条路把官方 SDK 的错误当成一次性垃圾桶丢掉 ⇒ ⇒ **官方拒了载荷 ⇒ 界面上什么都没有 ⇒ 失败长得像成功**。本刀把这一格**接上并用行为锚定的判据钉住**（掏空判据 ⇒ 普通跑必红），另有两处**如实登记为未落地**（ai-sdk 那条路零消费方；OpenUI 的识别判据不吃 markdown 围栏）。

---

## 1. 台架：什么是真的，什么是替身（先说清，避免把替身读成产品）

| 件 | 真/替身 | 读数 |
|---|---|---|
| 端脑（AG-UI 线缆 ＋ A2UI 面） | **真** | `encephalon-server.exe`（436,504,064 B @2026-12-14）起在**回环** `127.0.0.1:60091`，`/healthz` 200 |
| A2UI 面（组件树） | **真** | 面里的那张卡来自**真任务表**（`POST /api/encephalon/tasks` 建的活任务）⇒ 载荷逐字来自真大脑 |
| AG-UI 帧（`brain` 档） | **真** | 桥**原样代理**真大脑的 `ag-ui:stream`，一帧不改（见 `real-brain-agui-frames.json`） |
| 模型（OpenUI Lang 那段文本） | **真** | MiniMax-M3.1-Flash（读桌面端自己那份 `~/.shadow/providers.json`，凭据只进内存、不落日志） |
| OpenUI 提示词 | **真** | **从线缆上抓下来的**（`openui-prompt-captured.txt`，3818 B ＝ 官方生成器那段 ＋ 两条追加规则 ＋ 用户原问）⇒ 模型读到的就是生产那一版 |
| AG-UI 帧（`openui`/`three` 档的文本与工具结果） | **替身** | 真大脑这台**没有 LLM 引擎**（`no engine registered for model 'llm/Qwen/Qwen3.5-4B'`）⇒ ⇒ 本机 SSE 桥**替大脑**把模型的增量翻成大脑形状的帧（**与仓里 `openui.protocolRate.live.test.ts` 同一口径**：模型是真的、线缆是大脑形状的、客户端是生产那一份） |
| 客户端 | **真（生产那一份）** | `AguiClient` → `AguiDriver` → `runAguiTurn` → 真组件，一个字节没改 |
| 界面 | **真页面** | 桌面端 **web 形态**（`vite --config vite.config.web.ts`，Chrome 159 headless 驱动）⇒ ⚠️ **不是 Tauri 窗口**（按约束不整包 build 桌面安装包） |

⚠️ **web 形态有两处台架噪声（不是产品缺陷）**：① `/api/flows/traces/ingest` 401（trace 旁路在 admin 门后，web 形态拿不到 admin token）；② 官方 OpenUI 运行时在 **dev 模式**会去公网 CDN 取 devtools（`cdn.jsdelivr.net/npm/@openuidev/devtools@0`）⇒ 断网设备上是一条失败请求（**官方包自己的注释说它不进 production graph** ⇒ 出包不受影响）。

---

## 2. 三协议各自的落地位置与实跑读数

### 2.1 AG-UI（这一轮的线缆与工具产物）

- **落地位置**：**传输层**（`POST /shadow/v1/conversations/{id}/ag-ui:stream` ⇒ `src/lib/agui/client.ts` ⇒ `driver.ts` ⇒ `conversationTurn.ts`）。它在对话内容里的**可见产物**有四样，全部落在**助手那一条消息**里：
  1. **文本气泡**（`TEXT_MESSAGE_CONTENT`）→ `src/pages/ConversationPage.tsx` 的气泡；
  2. **工具卡**（`TOOL_CALL_*` ＝ 本机工具；`CUSTOM/encephalon_tool_result` ＝ 叶区工具结果）→ `ToolCallMessageCard`；
  3. **承载的 A2UI 面**（`ACTIVITY_SNAPSHOT`）→ 消息下面那块 `A2uiOpsSurface`；
  4. **失败原话**（`RUN_ERROR`）→ 红色错误气泡（**不吞**）。
- **实跑读数（`brain` 档，真大脑）**：
  - 真大脑吐的帧逐字：`RUN_STARTED` → `ACTIVITY_SNAPSHOT(activityType=a2ui-surface, messageId=a2ui-surface-shadow.tasks, replace=true)` → `RUN_ERROR`；
  - 面在界面里画出来了：`[data-testid="a2ui-task-card"]` 的 `data-status=in_progress`、`data-priority=high`，标题＝**活体任务表里那一条**；`[data-testid="a2ui-surface"]` 的 `data-surface-empty=false`；**未知组件占位 0 个**；
  - `RUN_ERROR` 的原话进了界面：`错误: neuron returned 404 Not Found: {"error":{"type":"no_engine_for_model","message":"no engine registered for model 'llm/Qwen/Qwen3.5-4B'"}}` ⇒ ⇒ **面已经交到用户眼前，失败也照样说**（这一格是「失败不许长得像成功」的正面读数）。
- **证据**：`brain-02-message-clip.png`、`brain-01-conversation.png`、`real-brain-agui-frames.json`、`brain-report.json`。

### 2.2 A2UI（两条承载，都实跑过）

| 承载 | 载荷从哪来 | 落在哪 | 实跑读数 |
|---|---|---|---|
| **① AG-UI `ACTIVITY_SNAPSHOT`**（主路） | 真大脑的 `ag-ui:stream` 里那条 activity ⇒ content ＝ A2UI v1.0 消息数组 | **同一条助手消息下面**（`A2uiOpsSurface`） | 面画出来了（见 2.1）｜官方 SDK **零错**（判据 ❶ 钉住） |
| **② 客户端工具 `show_a2ui_surface`** | 桌面端**自己**打大脑的 `POST /a2a`（带 `X-A2A-Extensions: https://a2ui.org/a2a-extension/a2ui/v1.0`） | **工具卡内联**（`ToolCallMessageCard` → `A2uiToolSurface`） | 工具卡显示「已完成／已展开「任务看板」／done in 57ms · result carried in the next turn」，卡里是**真**的那张 TaskCard；AG-UI 续轮回了一句「任务看板已经画在上面了。」 |

- **实跑读数（承载 ②）**：`a2ui-tool-02-message-clip.png` ＋ `a2ui-tool-report.json`；**承载 ①**：`brain-02-message-clip.png`。
- **协议层**：官方 `@a2ui/web_core` 0.16.1 ＋ `@a2ui/react` 0.16.1（**零翻译**：大脑说什么就喂什么，目录键／载荷形状／组件 id 一个都不改）。
- **本仓自建目录**（`TaskCard`／`AgentStatusIndicator`）与大脑发的 `@catalogId` 逐字一致（`https://raw.githubusercontent.com/iBLOC/shadow/main/a2ui/catalogs/v1/catalog.json`）⇒ ⇒ 官方 SDK 能按**组件自己的目录键**找到它。

### 2.3 OpenUI Lang（官方运行时）

- **落地位置**：**助手那一条消息的内容位** —— 判据是 `looksLikeOpenUiProgram(msg.content)`（**第一行必须是 `root =`**）⇒ ⇒ 命中就**用官方渲染器画成面**，**不把程序当文字贴在气泡里**。
- **协议栈**：官方 `@openuidev/react-lang` 1.3.0（渲染器 ＋ 组件目录 ＋ `createLibrary`）＋ 官方 `@openuidev/lang-core` 1.3.0（流式解析器 ＋ 消息协议）⇒ ⇒ **没有自写第二份协议实现**。
- **实跑读数（真模型）**：
  - 官方提示词**从线缆上抓下来**逐字看过（`openui-prompt-captured.txt`）：官方生成器那 7 条语法规则 ＋ 两条组件签名 ＋ 本仓追加的两条（根组件只能二选一／可选参数是位置参数）＋ **用户原问在最后**；
  - 模型回的原文是**裸程序**：`root = TaskCard("写完发布说明", "截止时间：明天上午", "pending", "high")`；
  - 官方渲染器画出那张卡：`[data-testid="openui-task-card"]` 的 `data-status=pending`、`data-priority=high`，标题「写完发布说明」；
  - **协议产线率 ＝ 10/10 ＝ 100%**（官方解析器零错；根类型 TaskCard 6 ＋ AgentStatusIndicator 4 ⇒ 两个组件都被问到）；
  - **桌面端这一段的首帧**：第一块增量 → 增量组件树第一次有根，**p50 1 ms／p90 4 ms／max 110 ms**（地板是 ≤300 ms）；**端到端首帧** p50 2331 ms／p90 4378 ms ⇒ ⇒ **这一段由模型决定，不是桌面端**。
- **证据**：`openui-02-message-clip.png`、`openui-01-conversation.png`、`openui-protocol-rate-10samples.json`、`openui-prompt-captured.txt`。

---

## 3. 三协议同时出现：顺序与共存

**实跑场景（`three` 档，一轮之内）**：AG-UI 文本（承载 OpenUI 程序）＋ AG-UI `ACTIVITY_SNAPSHOT`（承载 A2UI 面）＋ AG-UI `CUSTOM`（叶区工具结果）同在一条助手消息里。

**界面顺序（上→下）**：
1. **OpenUI Lang 面**（占住「内容位」⇒ 程序文本**不**以气泡形式出现）；
2. **A2UI 面**（AG-UI activity 承载的那块，落在同一条消息的**下面**）；
3. **AG-UI 工具卡**（叶区工具结果 ⇒ **另起一条消息**，因此排在最后）。

⇒ ⇒ 三者**互不覆盖**：内容位给 OpenUI、消息下方给 A2UI、工具结果给工具卡。

**证据**：`three-02-message-clip.png`（一张图里三块都在）、`three-01-conversation.png`、`three-report.json`。

---

## 4. 失败兜底：用户到底看到什么（逐条实测）

| 场景 | 线缆上发生了什么 | 改前用户看到 | 改后用户看到 |
|---|---|---|---|
| `a2ui-broken` | 真大脑的 activity 里把组件 id 改成非法的 `task-0`（UAX #31 不合法）⇒ ⇒ 官方 SDK **整条拒** | **「未收到回复」**（面没了，**一声不吭**）⇒ ⇒ **失败长得像成功** | **「未收到回复」＋ `[VALIDATION_FAILED] Component id 'task-0' must be a valid UAX #31 identifier`**（官方 SDK 的原话） |
| `openui-broken` | 程序里 `status` 传了词表外的值 | 面照画（状态落默认 `pending`）＋ **无任何提示** | 同左 ＋ **官方解析器的原话**：`field "/status" expects one of ["pending", "in_progress", ...] but got "not_a_status"` |
| `unknown-event` | 流里夹一个客户端不认识的 AG-UI 事件类型（`SOME_FUTURE_EVENT`） | 普通文本气泡照常显示 | 同左（规范要求消费者**忽略**未知类型 ⇒ 不炸、不提示） |
| `a2ui-unknown` | 面里挂一个**客户端不认识的组件类型**（`FancyTrendChart`，且挂在 root 的 children 上） | — | **占位**（虚线框 ＋ 写着组件类型名 `FancyTrendChart`）＋ 其余组件照画 ⇒ ⇒ **不是一块空白** |
| 真大脑 `RUN_ERROR` | 脑说「没有引擎」 | — | 红色错误气泡 ＋ **原话**（`no engine registered for model ...`） |
| 孤儿组件 | 面里多一个**没挂到 root** 的组件 ⇒ ⇒ 官方判 `INTEGRITY_ERROR` 整条拒 | 同 `a2ui-broken`（沉默） | 同 `a2ui-broken`（**原话出来**） |

---

## 5. 本刀改了什么（代码面，只动了授权范围内的两处）

### 5.1 修：A2UI 内联面「官方拒了就沉默」（`src/components/chat/A2uiToolSurface.tsx`）

- **病根**：`A2uiOpsSurface` 调 `surfaceFromMessages(messages as A2uiMessage[], [], onAction)` ⇒ ⇒ 那个 `[]` 是**一次性垃圾桶** ⇒ ⇒ 官方 SDK 的错误数组被丢掉 ⇒ ⇒ `surface` 是 null ⇒ ⇒ 组件 `return null` ⇒ ⇒ **界面上什么都没有**。
- **而 `src/lib/a2uiProtocol.ts` 的文件头写着**「不合规就是**一条明确的错误**，不是一块空白」⇒ ⇒ **那句话当时是假的**（注释说了，做法没做）。
- **修法**：错误数组收进 `useMemo` 的状态 ⇒ ⇒ **面画不出来时**把官方原话画成红框（`data-testid="a2ui-surface-error"`）；**面画得出来但有错时**也把错画在面下面（不吞）。`A2uiToolSurface`（客户端工具那条路）同样接上。
- **不常驻噪音**：正常载荷下官方 SDK **零错**（判据 ❶ 钉住）⇒ ⇒ 只有真出问题才出声。

### 5.2 判据（新增 `src/lib/agui/__tests__/aguiA2uiInlineFailure.test.tsx`，行为锚定）

- **❶** 真契约载荷（仓里那份 `fixtures/agui_activity_v1.json`）⇒ ⇒ 面画出来、卡片有内容、**错误盒不存在**（钉「不常驻报错」）；
- **❷** 非法组件 id ⇒ ⇒ 面**画不出来** ⇒ ⇒ **必须出现一条看得见的错误**（钉「不许沉默」）。
- **对抗式复测**：把错误盒掏空（渲染成 null）⇒ ⇒ **普通跑 EXIT=1（1 failed | 1 passed）** ⇒ ⇒ 还原 ⇒ ⇒ **复绿（2/2）** ⇒ ⇒ 判据**行为锚定**，掏空即红。

### 5.3 回归读数

- `pnpm exec tsc --noEmit` ⇒ **EXIT=0**；
- 协议相关族（`src/lib/agui`、`src/lib/openui`、`src/components/chat`、`clientTools.a2ui`、`a2ui.realbytes`）⇒ ⇒ **26 文件 / 182 用例全绿**（4 文件 7 用例跳过＝需要活体环境变量的那几档）；
- 更大范围（`src/pages` ＋ `src/lib`）⇒ ⇒ **103 文件 / 886 用例全绿**（4 文件 8 用例跳过）；
- **未改** `src/components/ui` 下任何原语、**未改** `shadow-mobile`、**未改** `src/stores/encephalonStore.ts`（本刀为查根因临时插桩过，已逐字还原 ⇒ `git diff` 里只有 `A2uiToolSurface.tsx` 一个已跟踪文件）。

---

## 6. 逐条：已落地 ／ 部分落地 ／ 未落地

### 6.1 已落地（有实跑读数）

1. **AG-UI 作传输层**：真大脑 `ag-ui:stream` ⇒ 真客户端 ⇒ 对话内容里的文本气泡、工具卡、承载面、失败原话。
2. **A2UI 内联（AG-UI activity 承载）**：真大脑吐的 v1.0 载荷 ⇒ 官方 SDK ⇒ 真 TaskCard（状态／优先级逐字）。
3. **A2UI 内联（客户端工具承载）**：`show_a2ui_surface` ⇒ 真 `/a2a` ⇒ 工具卡里的真面。
4. **OpenUI Lang**：官方提示词（官方生成器）→ 真模型 → 官方流式解析器 → 官方渲染器 ⇒ 卡；**产线率 10/10**；桌面端首帧 **p50 1 ms**。
5. **三协议同现一轮**：顺序＝OpenUI 面 → A2UI 面 → 工具卡，互不覆盖。
6. **官方不认识的东西**：AG-UI 未知事件类型 ⇒ 忽略（规范要求）；A2UI 未知组件类型 ⇒ **占位**；A2UI 不合规载荷 ⇒ **原话出来**（本刀修的那一格）。
7. **三协议的词表对齐**：OpenUI 的 TaskCard／AgentStatusIndicator 词表与 A2UI 那一份**逐字对齐**（`src/lib/openui/vocab.ts` ＋ 既有对照片）。

### 6.2 部分落地（能用，但有明确边界）

1. **OpenUI 的识别判据只吃「第一行就是 `root =`」** ⇒ ⇒ 模型若把程序包在 markdown 围栏里（实测：`` ```lang root = TaskCard(...) ``` ``）⇒ ⇒ **面不出来**，用户看到的是**一坨原始文本**（实测 `openui-fenced` 档：`openuiSurface` 为空）。
   - 影响面：10 次真模型采样里 **0 次**带围栏 ⇒ ⇒ **低频**，不是常态；
   - 没改的理由：那个判据是**故意**用「稳定的语法特征」而不是「能不能解析出来」（后者会让气泡在流式中途从文字翻成面 ⇒ 界面在闪）⇒ ⇒ 要吃围栏就得**同时**改判据与喂给渲染器的文本（那是协议层翻译），**不是本刀该顺手做的**；**这一格记作产品决策，待拍板**。
2. **OpenUI 模式是「下一轮」的开关**（AG-UI 请求面没有 system 字段 ⇒ ⇒ 官方提示只能走「用户轮附加」）⇒ ⇒ **普通对话一个字都不受影响**（默认关）；已经发出去的那一轮改不了。
3. **OpenUI 那块面在对话里占住内容位** ⇒ ⇒ 程序原文**不**以文字形式出现（用户看不到源码）。这是与 A2UI 一致的设计取舍，**不是丢数据**（原文仍在 `msg.content` 里、在历史里）。
4. **A2UI v0.8 不支持**：大脑的 `/.well-known/agent.json` 同时宣告 v1.0 与 v0.8 两个扩展（都 `required:false`）⇒ ⇒ 桌面端只声明 v1.0（`A2UI_EXTENSION_URI`）⇒ ⇒ 走 v1.0 那条。**这是桌面端的主动选择，不是缺口**。
5. **本刀的界面读数取自 web 形态**（Tauri 窗口未实跑）⇒ ⇒ 按约束不整包 build 桌面安装包；**组件库那一刀若动了 `src/components/ui` 的原语，两边要在合线后再合跑一次**（组件层变了 ⇒ DOM 读数可能要重取）。

### 6.3 未落地（如实写明）

1. **ai-sdk 那条路零消费方** —— `@ai-sdk/react` 4.x、`src/lib/useEncephalonChat.ts`、`src/lib/aiSdkEncephalonTransport.ts` 都**在仓里**，但**对话页一条都不走它**（对话页走的是 AG-UI 直连）⇒ ⇒ 「已装 ai-sdk」**不等于**「ai-sdk 的流在驱动界面」。本刀**没有**把它接上（那是一次架构改写，不在「核实并补齐三协议产物」的范围里）。
2. **官方 OpenUI 运行时在 dev 模式会伸手公网 CDN 取 devtools**（`cdn.jsdelivr.net/npm/@openuidev/devtools@0`）⇒ ⇒ 局域网断网设备上是一条失败请求（实测 `ERR_CONNECTION_RESET`）⇒ ⇒ **不影响渲染**（面照画）；官方包自己的注释说它不进 production graph ⇒ ⇒ **出包面未实跑**。
3. **真大脑这台没有 LLM 引擎** ⇒ ⇒ 「OpenUI 程序由**大脑**吐出来」这一条**本刀没跑通**（跑通的是「同一个大脑形状的 AG-UI 线缆 ＋ 真模型」）⇒ ⇒ **端到端（大脑内起模型 ⇒ 模型产 OpenUI 程序 ⇒ 对话里成面）这一格仍欠**。
4. **AG-UI 的「每轮工具续轮」在真大脑上没跑通**：真大脑这台没有模型，工具闭环跑不完 ⇒ ⇒ 本刀的 AG-UI 工具闭环读数来自桥（`three` 档的 `CUSTOM` 工具结果 ＋ `a2ui-tool` 档的 `TOOL_CALL` ⇒ ⇒ 客户端**续轮**回来了「任务看板已经画在上面了。」）⇒ ⇒ **协议形状对**，但**不是真大脑驱动的**。
5. **Tauri 原生窗口（真机）读数全欠** —— 按约束不整包 build 桌面安装包 ⇒ ⇒ 本刀全部读数是「桌面端 web 形态 ＋ 真大脑 ＋ 真模型」。

---

## 7. 附带发现（不在本刀射程，未改；如实登记）

1. **web 形态启动门可能被卡死（TDZ 缺陷）** —— `src/stores/encephalonStore.ts` 的 `onRehydrateStorage` 回调里调 `useEncephalonStore.setState(...)` ⇒ ⇒ 在 **web 形态的 ESM 模块图**里，那个回调会在**模块体还没执行完**时跑 ⇒ ⇒ `ReferenceError: Cannot access 'useEncephalonStore' before initialization`（实测捕获）⇒ ⇒ store 的 `connection.baseUrl` 停在**空串** ⇒ ⇒ `AppInitializer` 的探活把**相对 URL**打到 app 自己的 origin ⇒ ⇒ 拿到 vite 的 `index.html` ⇒ ⇒ JSON 解析失败 ⇒ ⇒ 页面永远停在「正在启动大脑…」。
   - 影响面：**web 形态（`pnpm dev:web` / `build:web`）**；生产打包（Tauri）里模块体是同步的 ⇒ 不触发；
   - 本刀**绕开**了它（台架把大脑地址按「用户自己配的」写进持久化 ⇒ 走的是另一条分支）⇒ ⇒ **台架读数不受影响**；
   - **修法建议**（不在授权文件清单内 ⇒ ⇒ 本刀没动）：把 `setState` 换成不依赖模块级 const 的写法（例如在 store 的 `set` 闭包里直接改 connection，或延后到 `queueMicrotask`／`useEffect` 之后）。
2. **`A2uiSurface` 里的「没有根组件」提示与本刀修的那格是两件事** —— 前者（`a2ui-surface-no-root`）是**有面但没根**，后者是**官方整条拒** ⇒ ⇒ 本刀补的是后者。

---

## 8. 怎么验证（每一级说清手段与读数归属）

1. **判据级（行为锚定 ＋ 对抗式）**：`cd shadow-desktop; pnpm vitest run src/lib/agui/__tests__/aguiA2uiInlineFailure.test.tsx` ⇒ ⇒ **2/2 绿**；把 `A2uiSurfaceError` 掏空 ⇒ ⇒ **EXIT=1（1 failed | 1 passed）** ⇒ ⇒ 还原 ⇒ ⇒ 复绿。**属主机级**。
2. **编译级**：`pnpm exec tsc --noEmit` ⇒ ⇒ **EXIT=0**；`pnpm vitest run src/pages src/lib` ⇒ ⇒ **103 文件 / 886 用例全绿**。**属主机级**。
3. **活体台架级（真大脑 ＋ 真模型 ＋ 真浏览器）**：本报告 §2/§3/§4 的全部读数，证据在 `artifacts/conversation-three-protocols-20261216/`（每个档位 3 张 PNG ＋ 1 份 report.json，含 DOM 读数与桥抓下来的请求体）。**属主机级（web 形态）**。
4. **真机级（Tauri 窗口）**：**未跑到**（按约束不整包 build 桌面安装包）⇒ ⇒ 出包后应当重取一遍 §2 的 DOM 读数与截图。
5. **CI 级**：**未跑**（本刀未合 master、未推远端；GitHub 通道不通）⇒ ⇒ **不许说「CI 上它绿」**。

---

## 9. 本刀的文件清单

- **改**：`shadow-desktop/src/components/chat/A2uiToolSurface.tsx`（A2UI 内联面的错误出声 ＋ 客户端工具那条路同款）
- **新**：`shadow-desktop/src/lib/agui/__tests__/aguiA2uiInlineFailure.test.tsx`（行为锚定判据 2 条 ＋ 对抗式复测已跑）
- **证据**：`shadow-desktop/artifacts/conversation-three-protocols-20261216/`（**注意：`artifacts/` 在 `.gitignore` 里** ⇒ 证据留在盘上，不入 git）
- **台架脚手架（不在仓里，在 `.scratch/`）**：`bridge-brain.mjs`（协议桥 ＋ 场景档 ＋ CORS/预检）、`drive-protocols.mjs`（Chrome 驱动 ＋ DOM 读数 ＋ 截图）、`probe-agui.mjs`（真大脑原始帧抓取）、`openui-protocol-rate-20261216.json`（产线率原始报告）
- **未动**：`src/components/ui/**`（组件库那一刀的地盘）、`shadow-mobile/**`、任何其它仓、任何版本号、任何协议契约