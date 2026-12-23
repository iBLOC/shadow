# 「主动消息（评估后发）」契约 —— 第一刀

> 信封：epoch=2026-12-21 | authority=measured | scope=project | source=用户逐字
> 「**主动消息由前额叶定时扫描决定是否让颞叶/客户端给用户侧发消息是否可行**」
> ＋「**shadow 从来没有主动给我发过任何消息**」＋「**对比其他 agent 的主动消息实现比如 openclaw**」
> | 改动=**prefrontal 仓**（新工作树）〔评估器 ＋ 抑制面 ＋ 静默语义 ＋ 状态 ＋ 反思触发 ＋ 读面〕
> ＋**encephalon 仓**（新工作树）〔`NotificationType::Proactive` ＋ 收件箱 `ingest` 写入口〕
> ＋**shadow 仓**（本工作树）〔客户端投递面 ＋ 新闸 ＋ CI 接线 ＋ 本文件〕
> | 未合 master、未推远端 | status=active | supersedes=none

---

## ① 结论（先说人话）

**可行，而且方向对。** 但要点不在「让前额叶定时扫描」，而在**多一个「评估器」**：

1. **触发源**不是新东西 —— 前额叶**已经有**两个定时器（提醒池 60 秒、调度器 30 秒）。
   ⇒ 这一刀**不新起第二个定时器**，把评估挂在**既有的 60 秒循环**里。
2. **评估器**才是新东西 —— 「这次扫描有没有值得打扰用户的事」必须落成
   **可判定的规则**，而不是模型自由心证 ⇒ ⇒ 本刀给出**八条**（R1–R8），
   每条都有**机器可读**的理由枚举（`SuppressReason`）。
3. **投递面**不许新造 —— 桌面端**只认大脑一个地址**（2026-11-02 用户拍板：
   「坚持嵌入式，所有的入口都在大脑」）⇒ ⇒ 前额叶把评估通过的那一条投进
   **大脑那张收件箱**（`POST /api/encephalon/notifications/ingest`）⇒ ⇒
   客户端**既有**的轮询就能拿到 ⇒ ⇒ **零新通道、零新地址**。
4. **静默**要留读数 —— 「评估为无事可说」⇒ ⇒ **不吵用户**、但**留一轮记录**
   ⇒ ⇒ 「为什么这一轮没主动发」**可回溯**（对齐 openclaw 的 `HEARTBEAT_OK`）。

---

## ② 对比表（先答用户点名的那件事）

> ⚠️ **来源性质标注**：openclaw 的**官方文档站**是 `docs.openclaw.kr`（本刀经检索取到正文摘录，
> 未单独 fetch 全文）；主对话先前读到的 `moltbotden.com` 那页是**第三方站点** ⇒
> 下面以官方文档站为主，第三方页只作旁证。
> Letta 的 `docs.letta.com/configuration/memory`（讲 dreaming）本刀**实读**了；
> `letta.com/blog/sleep-time-compute` 取自检索正文。
> Claude Code 的 `code.claude.com/docs/en/hooks-guide` 取自检索正文。

| 对象 | 触发原语 | 有没有「**评估后发**」 | 静默语义 | 状态记账 | 免打扰 | 许可与可否借鉴 |
|---|---|---|---|---|---|---|
| **openclaw Heartbeat**（周期查账） | 周期（默认 `30m`；Anthropic OAuth 下 `1h`）⇒ 每次心跳开一个会话、读工作区 `HEARTBEAT.md`、按清单逐项查 | ✅ **有**：清单之外由模型判断「有没有值得注意的」；但**判据在清单里**（人类写的），不是机器规则 | ✅ **`HEARTBEAT_OK`**：无事可说就回这一句 ⇒ **不外发消息** | ✅ `memory/heartbeat-state.json` 记上次查过什么（避免重复查） | ✅ `activeHours{start,end,timezone}` 时段外直接跳过；`target:"none"` 可完全不外发 | MIT（其仓 README 已实读）⇒ ✅ **机制可借鉴**（静默口令 ＋ 状态文件 ＋ 时段窗） |
| **openclaw Cron**（定点任务） | 定点（例：每周一 9:00 汇总 GitHub 动态） | ❌ **没有**：到点**必发**（要「不吵」就别用 Cron） | ❌ 无静默语义 | — | — | 同上 ⇒ ⚠️ **只可借鉴「不该抄」的那一格**（我们家族历史上「到点就响」的老毛病就是这一族） |
| **openclaw Webhooks**（事件驱动） | 外部事件（PR 打开就评审） | ❌ **没有**：事件即触发 | ❌ | — | — | 同上 ⇒ **事件驱动 ≠ 评估驱动**（这一族用户举的第二个场景正落在这一格 ⇒ ⇒ 我们要补的正是「评估」那一层） |
| **Letta dreaming / sleep-time agents**（后台反思） | 周期 ＋ 条件（做完 N 步／上下文压缩后）⇒ 后台子代理整理记忆 | ✅ **有**（后台那一份自己判断「哪些记忆要合并／作废」） | ⚠️ **半有**：后台动作**不打断**当前对话（"without interrupting your active work"）⇒ 但那是「不打断对话」，**不是**「不打扰用户」 | ✅ 记忆块本身是状态（git 背书） | — | 开源（**Apache-2.0 未核**：本刀未逐字读 LICENSE）⇒ ⚠️ **只借鉴机制**（后台跑 ＋ 可配频率 ＋ 强模型做后台活），**不抄代码** |
| **Claude Code hooks**（生命周期钩子） | **事件驱动**（文件改完／任务结束／等输入 ⇒ 跑一条用户命令） | ❌ **没有扫描面** ⇒ ⇒ **不适用**我们这一族 | ❌ 无（钩子该响就响） | — | ✅ 钩子是**用户自己配的** ⇒ 天然是「用户可控」 | 闭源产品（文档可读）⇒ ❌ **不可借鉴实现**；只借鉴「可把外发动作交给一条用户命令」这个思路 |
| **我们家族自己的基线**：脑仓 60 秒提醒调度器（`encephalon/src/lobes/scheduler.rs`） | 周期（60 秒）扫任务表 ⇒ 到点把提醒推进收件箱 | ❌ **没有**：到点就进收件箱（**这正是用户抱怨的「从来没有主动发过」的镜像**：有提醒，没消息） | ❌ | ❌（去重键只在收件箱那一格） | ❌ | 家族自有 ⇒ ⚠️ **这一格是我们要改的**：提醒归提醒，**主动消息是另一族**（不能混成一条通道） |

### ②.1 从对比里读出来的三条结论

1. **「评估后发」不是 openclaw 的默认档** —— 默认档是 Cron（**必发**）与 Webhook（**事件即发**）；
   **只有 Heartbeat 是「扫了再决定说不说」**，而且它的「评估」是**清单 ＋ 模型判断**，
   不是机器规则 ⇒ ⇒ 我们要抄的是**结构**（触发 ＋ 判断 ＋ 静默 ＋ 记账 ＋ 时段），
   **不是**它的实现。
2. **静默必须**有**一个明确的口令**（openclaw 的 `HEARTBEAT_OK`）⇒ ⇒ 我们用
   `Decision::Silent{reason}` —— **理由是枚举**（机器可读）⇒ ⇒ 比口令更可回溯。
3. **状态记账不可省**（openclaw 的 `heartbeat-state.json`）⇒ ⇒ 我们把
   「已说过什么 ＋ 每轮读数」**落盘**（`~/.prefrontal/proactive/state.json`），
   ⇒ ⇒ 重启不重复骚扰，且「为什么没发」查得到。

---

## ③ 我们自己的契约（每条都可被机器判读）

> ⚠️ **不许出现「视情况而定」** ⇒ ⇒ 每条都有对应**闸判据**（`scripts/check-proactive-push.mjs`）
> ＋ **可数读数**。括号里＝闸的规则号。

### ❶ 触发源

| 契约 | 判据 |
|---|---|
| 评估挂在**既有**的 60 秒提醒池循环里（`ReminderPool::run_once`） | 那一族**零** `tokio::spawn`／`interval`（R04）＋ 提醒池那一轮**必须**调 `tick`（R05） |
| **不许**新起第二个定时器 | 同上（R04） |
| 反思那一支是**冷却**，不是定时器：每轮问「到点没」，到点才发**一个** HTTP 请求 | `PREFRONTAL_PROACTIVE_REFLECT_INTERVAL_SECONDS` 必须在（R08） |

### ❷ 评估器（**穷尽**的抑制面）

| # | 规则 | 判据 |
|---|---|---|
| R1 | **免打扰优先** —— 开关开着 ⇒ 这一轮**一条都不许发** | `SuppressReason::Dnd` 必须存在（R02） |
| R2 | **活跃时段** —— 不在窗口内 ⇒ 不发 | `OutsideActiveHours`（R02） |
| R3 | **每日上限** —— 今天说得够多 ⇒ 不发 | `DailyCap`（R02） |
| R4 | **类型白名单** —— 不在名单里的类型不发 | `KindNotAllowed`（R02） |
| R5 | **置信阈值** —— 置信度不够不发 | `LowConfidence`（R02） |
| R6 | **事件冷却** —— 同一事件冷却期内不发 | `Cooldown`（R02） |
| R7 | **同主题重复** —— 同一主题最近说过就不发 | `DuplicateTopic`（R02） |
| R8 | **每轮上限** —— 默认一轮**一句** | `RoundBudget`（R02） |

> ⚠️ **八条必须齐**（少一条＝红）⇒ ⇒ 这就是「不许视情况而定」的**机器形态**。

### ❷.1 候选来源（第二刀补齐的那一格：「未回复的提问」）

> ⚠️ **为什么它是独立的一格** —— 第一刀里 `CandidateKind::UnansweredQuestion`
> **枚举在位、但没有任何来源产出它** ⇒ ⇒ 那是一张**空桌子**（**枚举 ≠ 实现**）。
> ⇒ ⇒ 这一刀补的是两件事：**来源面**（候选从哪来）＋ **判定口径**（够不够格说）。

| 契约 | 判据 |
|---|---|
| 「未回复」的判定：**最后一条用户消息之后没有 assistant 消息**（**system 消息不算回应** —— 那是注入的上下文，不是回答） | 会话面必须有那个尾部读数 ＋ 来源面必须读它（R13） |
| **刚问完不算**（还在推理 ⇒ ⇒ 不许催） | `PREFRONTAL_PROACTIVE_UNANSWERED_GRACE_SECONDS`（默认 **300**）必须在（R14） |
| **悬得越久越值得说** ⇒ ⇒ 阶梯**写死**：5 分钟 → 0.75 ／ 10 分钟 → 0.85 ／ 30 分钟 → 0.9 | `CONF_BASE`／`CONF_MID`／`CONF_HIGH` 三档必须在（R14） |
| **僵尸提问会死**（多老就不管了） | `PREFRONTAL_PROACTIVE_UNANSWERED_MAX_AGE_SECONDS`（默认 **86400**）＋ `TooOld` 必须在（R14） |
| **不许每轮都发同一句** ⇒ ⇒ 事件键 ＝ **会话号 ＋ 消息号**（稳定） | 引擎级单测：「第一轮说出去 → 下一轮被**冷却**压住」 |
| 同一会话里的第二个提问**不一起发** ⇒ ⇒ 一个会话一个主题 | 主题 ＝ 会话号 ⇒ ⇒ 重复窗口压住 |
| **来源面只产候选**（不许绕过抑制面直接投递） | 来源面里**零** `deliver(` ＋ **零** `Decision::Speak`（R15） |
| **默认不开**（零默认行为变更） | 类型白名单默认仍是 `task_progress,insight` ⇒ ⇒ 这一类要显式开：`PREFRONTAL_PROACTIVE_KINDS=task_progress,insight,unanswered_question` |

> ⚠️ **为什么默认不开** —— 这一类是**唯一会打扰到正在对话的人**的一类
> ⇒ ⇒ 打开它等于「用户刚问完、还没答，就可能被提醒」⇒ ⇒ **默认关**、
> 旋钮在手 ⇒ ⇒ 谁想开谁开，**默认行为一字不变**。

### ❸ 投递面

| 契约 | 判据 |
|---|---|
| **投递只发生在 `Decision::Speak` 分支**；评估器里**零**投递调用 | 评估器里不得出现 `deliver(`（R03） |
| 投递**落进大脑那张收件箱**（客户端**既有**轮询能拿到）⇒ ⇒ **不新造通道、不新造地址** | 脑仓必须有 `/api/encephalon/notifications/ingest` ＋ `NotificationType::Proactive`（R11） |
| 客户端**只做投递**：**会话内消息 ＋ 系统通知「两件都要」**（⚠️ **2026-12-23 口径变更** —— 原来是「可见 ⇒ 会话内消息；藏着 ⇒ 系统通知」的**二选一**；用户逐字拍板「两件都要」⇒ ⇒ **可见性不再参与路由**） | 客户端源码里**零**评估词（R09）＋ 必须认 `Proactive` 这一类（R10）＋ 投递面**两条都发** ＋ ack 口径＝**两条都失败才不 ack**（R23） |
| **两条都送不出去才不确认** ⇒ ⇒ 下一轮还会拿到它（⚠️ **2026-12-23 口径变更** —— 原来是「任一条送不出去就不确认」⇒ ⇒ 现在**只有一条成功就照既有语义 ack** ⇒ ⇒ 那一半失败由 `onChannelFailure` 报出去 ⇒ ⇒ 不静默丢失） | 客户端投递函数返回 `false` ⇒ ⇒ 收件箱那条**不 ack** |

### ❹ 静默语义

| 契约 | 判据 |
|---|---|
| 评估为「无事可说」⇒ ⇒ **零投递**、**零用户可见噪音** | R03 |
| 但**必须留一轮读数**（含机器可读的理由）⇒ ⇒ 「为什么没发」可回溯 | 轮次**落盘** ＋ 读面 `/api/proactive/rounds`（R07） |

### ❺ 用户可控

| 旋钮 | 默认 | 作用 |
|---|---|---|
| `PREFRONTAL_PROACTIVE_DND` | `0` | 免打扰（一开 ⇒ 一条都不发） |
| `PREFRONTAL_PROACTIVE_ACTIVE_HOURS_START` / `_END` | `480` / `1320`（本地 08:00–22:00） | 活跃时段（**本地**分钟数；起止相同＝全天） |
| `PREFRONTAL_PROACTIVE_COOLDOWN_SECONDS` | `3600` | 同一事件的冷却 |
| `PREFRONTAL_PROACTIVE_REPEAT_WINDOW_SECONDS` | `21600` | 同一主题的重复窗口 |
| `PREFRONTAL_PROACTIVE_MAX_PER_DAY` / `_MAX_PER_ROUND` | `3` / `1` | 每日上限／每轮上限 |
| `PREFRONTAL_PROACTIVE_MIN_CONFIDENCE` | `0.6` | 置信阈值 |
| `PREFRONTAL_PROACTIVE_KINDS` | `task_progress,insight` | 类型白名单 |
| `PREFRONTAL_PROACTIVE_ENABLED` | `1` | 总开关 |
| `PREFRONTAL_PROACTIVE_REFLECT_ENABLED` / `_INTERVAL_SECONDS` | `0` / `3600` | 反思那一支（**默认关**） |

> ⚠️ 三档（免打扰／时段／冷却）必须**可配**（R06）—— 这一格钉死「用户可控」不是空话。

---

## ④ 第一刀落点（仓 / 文件 / 读数）

### ❶ prefrontal 仓（工作树 `.worktrees/proactive-eval-20261221`，分支 `feat/proactive-eval-20261221`）

| 文件 | 落了什么 |
|---|---|
| `src/proactive/mod.rs`（新） | 引擎 ＋ 配置 ＋ 任务进度候选 ＋ 轮次读数 |
| `src/proactive/evaluator.rs`（新） | **八条抑制面** ＋ `Decision{Speak,Silent}` ＋ 纯函数评估 |
| `src/proactive/state.rs`（新） | 落盘状态（已投递 ＋ 主题 ＋ 每日计数 ＋ 轮次 ＋ 出箱 ＋ 任务状态快照） |
| `src/proactive/delivery.rs`（新） | 投递 trait ＋ `Local`（只进前额叶出箱）／`Brain`（投大脑收件箱） |
| `src/proactive/reflect.rs`（新） | 定时调 `POST {hippocampus}/api/reflect` ⇒ 洞察候选（**间隔是冷却**） |
| `src/proactive/sources.rs`（**第二刀新**） | **候选来源面**：「未回复的提问」那一格的来源 ＋ 判定口径（阶梯／过期／只看尾部） |
| `src/session.rs`（**第二刀改**） | 会话面加**尾部读数**（`pending_question`）—— 只扫尾部，**不克隆整份历史** |
| `src/proactive/mod.rs`（**第二刀改**） | 两个新旋钮 ＋ 会话面接线 ＋ `observe_sessions`（每轮都扫） |
| `src/server/state.rs`（**第二刀改**） | `AppState` 把**同一张**会话表交给引擎（换会话管理器时**一起换**，否则扫的是没人用的旧表） |
| `src/reminder_pool/mod.rs`（改） | **既有 60 秒循环**里加一段：扫描 → 评估 → 投递（**不新起定时器**） |
| `src/server/state.rs`（改） | `AppState` 挂引擎 ＋ 让它跟着提醒池走 |
| `src/server/proactive_handler.rs`（新）＋ `routes.rs`（改） | 读面：`GET /api/proactive/rounds`、`GET /api/proactive/messages` |
| `src/lib.rs`（改） | 挂模块 |

### ❷ encephalon 仓（工作树 `.worktrees/proactive-ingest-20261221`，分支 `feat/proactive-ingest-20261221`）

| 文件 | 落了什么 |
|---|---|
| `src/lobes/notification_inbox.rs`（改） | 新增 `NotificationType::Proactive`（**没有截止时间** ⇒ 不许冒充提醒） |
| `src/api/notifications.rs`（改） | 新增 `POST /api/encephalon/notifications/ingest`（**admin 门**，与 ack 同一把尺）＋ 去重键回退 ＋ 类型解析 |

### ❸ shadow 仓（本工作树，分支 `feat/auto-20261221-57aae09e`）

| 文件 | 落了什么 |
|---|---|
| `shadow-desktop/src/lib/proactiveInbox.ts`（新） | **投递面**：可见 ⇒ 会话内消息；藏着 ⇒ 系统通知；送不出去 ⇒ `false`（不 ack）　⚠️ **2026-12-23 口径已改**（见下面那条订正） |
| `shadow-desktop/src/lib/notify.ts`（改） | 窗口可见性**收成一把尺**（`isWindowVisible`） |
| `shadow-desktop/src/lib/encephalonClient.ts`（改） | 通知类型加上 `'Proactive'` |
| `shadow-desktop/src/App.tsx`（改） | 既有那条提醒轮询里加分支：`Proactive` ⇒ 走投递面 |
| `shadow-desktop/src/i18n/{zh-CN,en-US}.json`（改） | `proactive.title` |
| `shadow-desktop/src/lib/__tests__/proactiveInbox.test.ts`（新） | 投递面单测 |
| `scripts/check-proactive-push.mjs`（新） | **跨仓 12 条**判据 ＋ **12 枚**对抗式变异自检 |
| `.github/workflows/proactive-push.yml`（新） | CI 接线（**独立成文件** ⇒ 接线面零共享） |

> ⚠️ **2026-12-23 口径订正（用户逐字拍板「两件都要」）** —— 上面那张表里 `proactiveInbox.ts`
> 那一行的「可见 ⇒ 会话内消息；藏着 ⇒ 系统通知」**已被改掉** ⇒ ⇒ 现在是
> **两条都发**（会话内消息 ＋ 系统通知，**可见性不参与路由**）⇒ ⇒ **任一条送不出去不连累另一条**
> ⇒ ⇒ **ack 口径＝两条都失败才不 ack**（只有一条成功就照既有语义 ack ⇒ ⇒ 那一半失败由
> `onChannelFailure` 报出去 ⇒ ⇒ 不静默丢失）⇒ ⇒ 机器判据＝闸 **R23**（＋ **M25–M28** 四枚变异）
> ⇒ ⇒ 落点＝`shadow-desktop/src/lib/proactiveInbox.ts`（文件头注释写着那条口径）＋
> `shadow-desktop/src/App.tsx`（接线那一面）＋ `scripts/check-proactive-push.mjs`。
> ⚠️ **移动端那一侧不在这一刀里**（它的投递面是 `shadow-mobile/lib/main.dart` 那一族）。

---

## ⑤ 读数

### ❶ 判据级（真跑）

| 读数 | 结果 |
|---|---|
| `node scripts/check-proactive-push.mjs` | **12/12 全过**，EXIT=0，印 `PROACTIVE_PUSH 12/12` |
| `node scripts/check-proactive-push.mjs --self-test` | **12/12**，EXIT=0（12 枚对抗式变异逐条被逮） |
| **改前红** | 同一道闸跑**改前那棵树**（detached 基线工作树 ＋ 兄弟仓主检出）⇒ ⇒ **0/12 全红**，EXIT=1 |

### ❷ 单测级（真跑）

| 读数 | 结果 |
|---|---|
| 前额叶 `cargo test -p prefrontal-core --lib proactive::` | **25 条 ／ 25 全过**（0 failed，EXIT=0） |
| 桌面端 `vitest run src/lib/__tests__/proactiveInbox.test.ts` | **1 文件 ／ 5 用例 ／ 5 全过**（EXIT=0） |

### ❸ 编译级

| 读数 | 结果 |
|---|---|
| 前额叶 `cargo check -p prefrontal-core --lib` | **EXIT=0**（只余 4 条既有 warning） |
| 桌面端 `pnpm exec tsc --noEmit` | **EXIT=0** |
| 桌面端 `pnpm exec eslint`（四个改动文件） | **EXIT=0** |

### ❺ 第二刀（「未回复的提问」那一格）的读数

| 档 | 读数 | 结果 |
|---|---|---|
| 判据级 | `node scripts/check-proactive-push.mjs`（**12 → 15 条**） | **15/15 全过**，EXIT=0，印 `PROACTIVE_PUSH 15/15` |
| 判据级 | `node scripts/check-proactive-push.mjs --self-test`（**12 → 15 枚**变异） | **SELF_TEST 15/15**，EXIT=0（15 枚逐条被逮） |
| 判据级 | **改前红**（同一道闸跑**改前那棵前额叶树** ＝ 无 `sources.rs` 的那一份） | **11/15**，EXIT=1 —— 红的**正是** R04（新模块入册）＋ **R13/R14/R15 三条新判据** |
| 单测级 | 前额叶 `cargo test -p prefrontal-core --lib proactive::` | **40 条 ／ 40 全过**（第一刀 25 ＋ 本刀 **15**） |
| 单测级 | 前额叶 `cargo test -p prefrontal-core --lib session::` | **8 条 ／ 8 全过**（原有 4 ＋ 本刀 **4**） |
| 编译级 | 前额叶 `cargo check -p prefrontal-core --lib` | **EXIT=0** |

> ⚠️ **「改前红」的读法**：这一刀的新判据**只**对**没有来源面**的那棵树红
> ⇒ ⇒ 那三条判据**真的**在盯「那一格是不是空的」，不是装饰。

### ❹ 既有闸（相对基线零新增红）

纪律闸 EXIT=1＝**148** 道闸／已接进 CI **142**／违规 **60** 条（＝基线逐条相同）；
闸分母覆盖 EXIT=0（53 个 workflow）｜YAML 合法 EXIT=0（55 个文件）｜
i18n 键完备 EXIT=0（1460/1460）｜台账可读性 EXIT=0（三面 6/6）｜
替换字符 EXIT=1＝37 处／89 个（＝基线，本刀文件零命中）｜落地页措辞 EXIT=0（12/12 族）。

### ❺ 权威等级（如实标）

- **已取**：判据级 ＋ 单测级 ＋ 编译级（前端）＋ 编译级（前额叶）。
- **未取**：**装机级**（「用户真的收到一条主动消息」要整包 ＋ 真机）；
  **脑仓那一格的编译级**（机器级余量，本刀未编）。

---

## ⑥ 落地页候补文案（**只给文案与位置，不改编輯落地页文件**）

> ⚠️ 落地页规矩：只描述**已提交代码**里存在的行为 ⇒ ⇒ 本刀**未合 master**
> ⇒ ⇒ 未合之前若要挂上去，**必须**带「规划中」标签。

**位置 A（推荐）**：`landing/index.html` 的 **「一家人的五种用法」**（`id="stories"`，
第 459 行起）—— 加第五张用户故事卡，与其它「规划中」卡同款（`tag planned`）。

> **卡标题**：它想说话的时候才说话
>
> **卡正文**：前额叶每分钟扫一遍待办与任务进度，**扫到值得说的才说**：
> 任务完成了、进度有变化、反思出了新发现，才会主动来找你。
> 没事的时候它**不出声** —— 不弹窗、不刷屏；但每一轮都留了记录，
> 「为什么这次没找我」随时查得到。免打扰开关、活跃时段、每类事件的冷却都能配。
>
> **英文**：It speaks only when there is something worth saying — a finished task,
> a real change in progress, a new insight. Otherwise it stays quiet, and every
> round is recorded so you can check why it stayed quiet.

**位置 B（备选）**：`landing/index.html` 的 **roadmap 清单**（`id="roadmap"`，第 650 行起，
「会议接入与纪要」那一项之后）—— 加一条：

> 主动消息：前额叶定时扫描、**评估后发**；免打扰、活跃时段与冷却可配。

> ⚠️ **证据面**：落地页底部有「证据出处」区 ⇒ ⇒ 接线那一刀要补一条指向
> `scripts/check-proactive-push.mjs` 与本契约的出处行（**本刀不碰落地页文件**）。

---

## ⑦ 仍然欠着的（如实记）

1. **装机级读数未取** —— 「用户真的收到一条主动消息」要整包 ＋ 真机 ⇒ ⇒ 本刀到
   **判据级 ＋ 编译级 ＋ 单测级**。
2. **脑仓那一格未编译** —— 脑仓改动（ingest ＋ 新枚举）**本刀未编译**
   （机器级：C 盘／内存余量与其它会话在飞的构建）⇒ ⇒ 脑仓侧读数 =
   **源码级 + 闸级**，**不是**编译级。
3. **「未回复的提问」那一格** —— **第二刀已补齐**（来源面 ＋ 判定口径 ＋ 回归测试
   ＋ 闸三条）⇒ ⇒ 但**默认不开**（白名单默认仍是 `task_progress,insight`）⇒ ⇒
   要真到用户侧还要：① 显式开白名单 ② 投递切 `brain` ③ 那一类**仍只是前额叶出箱**
   （没切 `brain` 时用户侧收不到）⇒ ⇒ **这一格现在是「能算、不吵人」**。
4. **投递默认落在前额叶自己的出箱**（`Local`）⇒ ⇒ 要真的到用户侧，
   需 `PREFRONTAL_PROACTIVE_DELIVERY=brain` ＋ 脑仓那条 ingest 入口 ＋ 桌面端那一格。
5. **移动端**（`shadow-mobile`）**未接** —— 本刀只做桌面端投递面。

---

## ⑧ 轮次频率自适应（这一刀：**60 秒 ⇄ 3600 秒**）

> 信封：epoch=2026-12-22 | authority=measured | scope=project | source=用户逐字
> 「**60秒的组频率太高了模型成本太大只有在有本地模型的情况下才这样否则一个小时一次即可减少云端供应商成本**」
> | 改动=**prefrontal 仓**（新 `src/proactive/interval.rs` ＋ 改 `src/reminder_pool/mod.rs`
> ＋ 改 `src/server/{state,reminder_pool_handler,routes}.rs`）＋**shadow 仓**（本工作树：
> 闸 **15 → 19 条**判据 ／ **15 → 19 枚**变异 ＋ 本节）｜**未改任何投递形态**
> | 读数=见 ⑧❿（补节） | status=active | supersedes=none

### ❶ 契约（一句话）

**同一段代码，两种周期**：**前额叶配置的那一枚模型是 neuron 本地推理出来的 ⇒ 60 秒一轮／否则 ⇒ 3600 秒一轮**
⇒ ⇒ 「只有云端模型可用时，60 秒一轮的供应商费用不可接受」这条**成本约束**变成了代码里的判据。

⚠️ **口径换过（2026-12-22 第二刀）** —— 旧口径是「**引擎看着像本地**」（provider 类型是本地引擎那种／地址是回环）
⇒ ⇒ **那不是本地的证明**（回环地址背后可能是一台绑了云服务的本机大脑）⇒ ⇒ 云端模型会被当成本地
⇒ ⇒ 新口径＝「**那一枚模型是不是 neuron 本地跑出来的**」（见 ❸）。

### ❷ 权威来源（**定死一个**）

| 面 | 是不是判据 | 为什么 |
|---|---|---|
| **neuron 的模型目录面**（`engine_impl` 那一列）—— **宿主注入**成 `NeuronLegProbe` | ✅ **就是它**（判「本地还是云端」） | 前额叶**不许**依赖 neuron（本仓 `Cargo.toml` 明禁）⇒ ⇒ 由**宿主**注入；脑仓内嵌路线＝**进程内**读 neuron's 目录（**零网络往返、零模型调用**）⇒ ⇒ 桌面 sidecar 路线＝宿主那一格**自带缓存**（不许每轮一次网络往返） |
| **前额叶自己的「可用模型聚合面」**（provider 聚合） | ◐ **只**回答「配置的是哪一枚模型」（默认 provider 那枚） | 进程内只读 ⇒ ⇒ 零成本；但它**判不了**「本地还是云端」（那要 neuron's 腿面）⇒ ⇒ **不再**拿它判腿 |
| 「本地模型登记面」（`/api/models/local`） | ❌ 不用 | 它读的是 `model_advertiser_store.list_all().first()` ⇒ ⇒ **HashMap 顺序不保证** ⇒ ⇒ 读到的可能是**别的设备**登记的模型 ⇒ ⇒ **归属不可判定** ⇒ ⇒ 按保守档处理，**不**当权威来源 |

### ❸ 「本地引擎那类」与「云端 API 那类」怎么分

| 归属（neuron 的**腿**） | 判据（neuron's `engine_impl`） | 生效周期 |
|---|---|---|
| **本地腿**（neuron **本地推理**出来的） | `candle`／`litert`／`mistralrs`／`llamacpp`／`mnn` ＋ candle 上的模型族（`mage_vl`／`gemma2`／`mxbai`／`jina`） | **60 秒** |
| **云腿**（走云端供应商） | `remote`（脑仓把云服务注册成 neuron 的 remote 引擎）／`cloud`（neuron 目录面自己写下的「这一族只能走云端」） | **3600 秒** |
| **判不出**（腿面没接／那一枚不在目录里／那条腿不认识） | ⇒ ⇒ 保守档 | **3600 秒**（**保守档**：宁可少发不可多花钱） |

⚠️ **旧口径已退役**（2026-12-22 第一刀）：「`ProviderType::Ollama` **或** base_url 是**回环**地址」＝「引擎看着像本地」
⇒ ⇒ **那不是本地的证明** ⇒ ⇒ 判据闸 **R17** 现在**禁**它（塞回去就判红）⇒ ⇒ 变异 **M17** 盯着这一格。

### ❹ 旋钮／读面／判据

| 格 | 落点 |
|---|---|
| **人工覆盖** | `PREFRONTAL_REMINDER_POOL_INTERVAL_SECONDS` ⇒ ⇒ **以 env 为准** ⇒ ⇒ 判据**根本不跑**（连那张面都不读） |
| **生效值读面** | `GET /api/reminder_pool/interval` ⇒ ⇒ **生效周期 ＋ 依据（哪张面／哪一刻判的／指纹／**配置的那一枚模型**／**它归哪条腿**）** |
| **每轮读数** | `GET /api/reminder_pool/rounds` 的每一轮带 `interval_seconds`／`interval_basis`／`interval_source`／`interval_decided_at`／`interval_fingerprint` ⇒ ⇒ 「为什么这一轮是一小时一轮」**可回溯** |
| **判据** | **R16**（周期自适应：两档齐 ＋ 按判据选 ＋ env 可覆盖）／**R17**（判据走 neuron's 腿面 ＋ **禁旧口径** ＋ 零模型调用）／**R18**（指纹 ＋ 缓存 ＋ 零网络）／**R19**（读面说清依据）／**R20**（两档**逐腿**钉死：本地腿 ⇒ 60 秒／云腿 ⇒ 3600 秒）／**R21**（判不出 ⇒ 保守档 3600）／**R22**（「前额叶配置的那一枚模型」这一格在）＋ 对抗式变异 **M16–M24** |

### ❺ 仓里其它 60 秒（**没改**，逐个记理由）

| 那个 60 秒 | 改没改 | 理由 |
|---|---|---|
| 提醒池那个循环（`src/reminder_pool/mod.rs`） | ✅ **改了** | 唯一「**会触发评估并可能投递**」的循环 ⇒ ⇒ 受这条规则管 |
| 大脑自己的 60 秒 scheduler（`encephalon/src/lobes/scheduler.rs`，**另一个仓**；`check_interval_seconds: 60`） | ❌ 没改 | 那是**大脑**的提醒推进节奏，不是本仓的评估循环 ⇒ ⇒ 本刀**不越界**改兄弟仓 |
| 共振发布器心跳（`src/resonance/publisher.rs` 的 `heartbeat_interval`） | ❌ 没改 | 心跳＝**保活** ⇒ 不触发评估、不投递 ⇒ ⇒ 不在成本面上 |
| Neon 连接池空闲超时（`src/persistence/neon.rs`） | ❌ 没改 | 连接池参数，不是循环 |
| shadow-bench 的 HTTP 超时（`src/bin/shadow-bench.rs`） | ❌ 没改 | 压测工具的超时 |
| 工具的每分钟请求上限（`src/tool.rs` 的 `requests_per_minute: 60`） | ❌ 没改 | 限流值，不是周期 |
| 反思那一支的间隔（`src/proactive/reflect.rs`，默认 `3600`） | ❌ 没改 | **间隔是冷却、不是第二个定时器**；它本来就 ≥ 最慢的那一档（3600）⇒ ⇒ 本刀**不另起**第二个定时器 |
| 冷却／重复窗口／每日上限（3600／21600／3） | ❌ 没改 | 抑制面参数，不是周期 |

### ❻ 判据闸的落点（家族惯例：跨仓闸在**父仓** `shadow/scripts/`）

`scripts/check-proactive-push.mjs`：**19 → 22 条**判据 ＋ **19 → 24 枚**变异（2026-12-22 第二刀：R17 换口径 ＋ 新增 R20／R21／R22 ＋ 变异 M20–M24）；
前额叶那一面的**落地标记**换成本刀那一族（`src/proactive/interval.rs` 里有 `NeuronLeg`）
⇒ ⇒ 合线之前主检出**故意**没有这一族 ⇒ ⇒ 「改前红」那一遍读到的就是**主检出**那一面（显式 `PROACTIVE_PREFRONTAL_DIR` 指过去即可）。
⚠️ **两个方向都被钉住** —— M20（把「云腿」那一档改成 60 秒 ⇒ ⇒ 云端模型按 60 秒跑）＋ M21（把「本地腿」那一档改成 3600 秒 ⇒ ⇒ 本地模型被误判成「没有本地模型」）⇒ ⇒ **两条腿各自钉在一行上**（`seconds_for`）。
