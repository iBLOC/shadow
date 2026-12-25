# 任务体系契约（单一体系 · 人机共用 · 任务树 · 权重进度）

> **本件是产品契约，不是实现细节。**
> 来源＝用户 2026-12-23 11:5x 逐字拍板（见 §1.1 原文）＋ 参照物 `@deepseek-ai/dsh-timeline`（0.3.0-rc4，实验性、默认关闭）。
> 取证日＝2026-12-23。**本刀只读取证 ＋ 写本件**：除本文件外零产品代码改动、零分支改动、零推远端。
> 文中每条「今天怎么走」都指回仓里的文件＋行号；读不到的面写「未测到＋缺什么数据」（§8）。

---

## 1. 契约目标

### 1.1 用户逐字（原文，不改语义）

> 颞叶确认完需求给前额叶
> 前额叶自己就应该派给枕叶
> 用户再问就是任务进行中呢才对
> 好了之后枕页反馈前额叶任务完成了
> 任务体系应该只有一套 人和shadow共用
> 有的任务shadow需要人来做就挂给用户
> 看看dsh插件timeline在0.3.0-rc4版本作为实验插件包含任务树任务进度等等
> 这也是我们建立任务体系的目标

补充口径（同日 12:1x）：

> **任务体系这套改造，桌面端与移动端两端都要完成**，不能只改一端。
> ⇒ 落点方案里两端客户端要分头列（各改哪些文件、缺哪一格）。

拆成七条可判的条款：

| 编号 | 条款 | 可判口径 |
|---|---|---|
| C-1 | 颞叶确认完需求，把任务交给**前额叶** | 交接面存在且被调用；不是颞叶直接指派执行者 |
| C-2 | **前额叶自己**派给枕叶 | 派单动作发生在前额叶这一层 |
| C-3 | 用户再问 ⇒ 答案是「**任务进行中**」 | 不是「任务不存在」，也不是重新建一遍 |
| C-4 | 枕叶做完**反馈前额叶** ⇒ 任务完成 | 完成状态**由执行方回报**，不是由用户手点 |
| C-5 | 任务体系**只有一套**，人和 shadow 共用 | 不是两套台账 |
| C-6 | 有的任务 shadow 需要人来做 ⇒ **挂给用户** | 人是**执行方的一种取值**，不是另一套台账，也不是一种状态 |
| C-7 | 目标形态＝dsh-timeline 形态 | 任务树 ＋ 进度 ＋ 报告 ＋ 人机共用的执行方 |

### 1.2 参照物（dsh-timeline 0.3.0-rc4）要点与本件的对应

| dsh 能力 | 本件落点 |
|---|---|
| 任务树（task tree）＋进度条跟随当前会话 | §4.4 任务树 ＋ §4.8 客户端进度面 |
| 替代 Todo 工具：agent 把工作拆成任务与子任务、**跨轮保持计划** | §4.2 `steps` ＋ §4.3 状态机（计划落库不落会话） |
| 子代理向主代理**回报进度与阻塞** | §4.1 执行方回报通道 ＋ §4.5 变更历史 |
| 主代理把结果记进**共享任务树** | §4.7 真相源判定（单一存储） |
| **进度按树里记录的权重计算** | §4.4 权重进度算法（带测试向量） |
| 分段进度条：已完成／进行中／待办／**被阻塞** | §4.3 状态集（必须有 `Blocked`）＋ §4.8 |
| 对话里可展开进度卡看**最近任务变更**与前后进度 | §4.5 变更历史 ＋ §4.8 |
| 长时间无成功任务更新 ⇒ 提醒 agent 记录进度 | §4.5 停滞检测 |
| 后台按 **15 分／1 时／4 时**生成定时报告，可对比区间 | §4.6 报告面 |
| 任务或报告的 Discussion 里直接提问与反馈 | §4.8 讨论面 |

---

## 2. 实读：今天这条链路怎么走（逐段 ＋ 断点）

### 2.0 一句话结论

**今天存在「颞叶 → 前额叶 → 任务库」这一段；不存在「前额叶 → 枕叶 → 回报 → 完成」这一段。**
两段之间没有连线：任务建出来之后，**没有任何执行方会接它、也没有任何东西会把它标成完成**，完成只能靠用户手动改状态。

### 2.1 段一：颞叶确认需求 → 交给前额叶 ✅ 存在

**（a）独立颞叶仓 `C:\Projects\iBLOC\temporal` —— 这一段是 stub。**

- `temporal/src/dialog/intent.rs:1-2` 逐字：
  `//! Stub intent classification. Real LLM-based intent (or prefrontal A2A delegation) lands in a later sprint.`
- `temporal/src/dialog/intent.rs:4` `pub fn classify(text: &str) -> &'static str` —— 只按关键词返回 `"memory" | "vision" | "sensor" | "task"`（`:4-17`），**没有**任何向 prefrontal 的委派。

**（b）脑仓内嵌颞叶 —— 这一段是真的。**

- `encephalon/src/lobes/intent.rs:23` 逐字：「大脑保留的是「**按意图分发**」的编排能力（转给 prefrontal／查记忆／开视觉…）」
- `encephalon/src/lobes/intent.rs:39/41/43`：`Intent::TaskCreate(TaskRequest)`／`TaskConfirm(TaskConfirmation)`／`TaskQuery(String)`；解析在 `:517`（task_create）／`:543`（task_confirm）／`:570`（task_query）。
- `encephalon/src/lobes/mod.rs:431-442`：`Intent::TaskCreate` ⇒ `forward_to_prefrontal("create_task", …)`。
- `encephalon/src/lobes/mod.rs:443-450`：`Intent::TaskConfirm` ⇒ `forward_to_prefrontal("confirm_task", …)`。
- `encephalon/src/lobes/mod.rs:452-479`：`Intent::TaskUpdate` ⇒ `forward_to_prefrontal("update_task", …)`（注释明写这条分支「以前根本不存在」⇒ 掉进默认分支走聊天 ⇒ 「失败长得像成功」）。
- `encephalon/src/lobes/mod.rs:480-490`：`Intent::TaskQuery` ⇒ `forward_to_prefrontal("query_tasks", …)`。
- `encephalon/src/lobes/mod.rs:3243-3283` `forward_to_prefrontal()`：POST `{base}/api/encephalon/prefrontal/dispatch`（`:3250`），请求体 `{agent:"prefrontal", text:"{action}:{payload}", skill: action}`（`:3254-3258`），回包取 `reply`（`:3274-3279`）。
- 门型：`encephalon/src/api/door_policy.txt:216` ⇒ `/api/encephalon/prefrontal/dispatch  *  admin`。

> **断点 ①（澄清层缺失）**：颞叶这一层**不做需求澄清**，也没有「澄清 ↔ 用户」的来回。今天的「确认」只有一次布尔（`confirmed`），由用户点（客户端 `/confirm`）或大脑给 `task_confirm` 意图。契约要求的「待澄清」这一段今天**不存在**。

### 2.2 段二：前额叶收到 ⇒ 建单 ✅ 存在（但有**两个不同的前额叶**）

**（a）脑仓内嵌的前额叶叶区（对话面走的就是它）。**

- `encephalon/src/lobes/mod.rs:3647` `pub struct PrefrontalLobe`（含 `task_store: Arc<task_store::TaskStore>`）。
- `encephalon/src/lobes/mod.rs:3893/3912/3936/3959` 四支动作（`create_task`／`confirm_task`／`update_task`／`query_tasks`）；`handle()` 把 `"{action}:{payload}"` 拆成动作＋负载。
- `encephalon/src/lobes/mod.rs:3893-3911` `"create_task"` ⇒ `self.task_store.create_task(request)`，回话里带**任务编号**（注释：「任务号要给用户看（2026-11-08）」）。
- `encephalon/src/lobes/mod.rs:3912` `"confirm_task"` ⇒ 缺 `task_id` 时去库里取 `pending_task_id()`（0 个或 ≥2 个 ⇒ 明确报错，**不猜**）。
- `encephalon/src/lobes/mod.rs:3936` `"update_task"` ⇒ 缺 id 时取 `updatable_task_id()`。
- `encephalon/src/lobes/mod.rs:3959` `"query_tasks"` ⇒ 回**清单**（图标 `⏳/🔄/✅/❌/⚠️` ＋ 标题 ＋ 优先级）。

**（b）独立前额叶仓 `C:\Projects\iBLOC\prefrontal` 自带的任务库 —— 是**另一份**。**

- `prefrontal/src/task_store.rs:6` `pub enum TaskStatus { Backlog, Todo, InProgress, Done }`
- `prefrontal/src/task_store.rs:64` `pub struct Task { id, title, description, status, priority, assigned_agent, created_at, completed_at }`
- `prefrontal/src/task_store.rs:91` `pub struct TaskStore` ⇒ `RwLock<Vec<Task>>`，**纯内存、无落盘**。
- 对外面：`prefrontal/src/server/routes.rs:110-111` ⇒ `/api/tasks` GET list／POST create；handler 在 `prefrontal/src/server/handlers.rs:1103`（list）与 `:1124`（create）。
- 另有 `prefrontal/src/server/a2a_task_store.rs`（A2A 协议级任务表，`AppState` 共享 `Arc`）与 `prefrontal/src/cluster/task_client.rs`（Supervisor 走海马体面，见 §3）。

> **断点 ②（同名不同物）**：脑仓的「前额叶叶区」与 `prefrontal/` 仓的「前额叶」**同名、不同物、不同存储**。契约落地时必须钉死「哪一份是真相源」（§4.7）。
> **断点 ③（第三份台账）**：前额叶仓那份 `task_store.rs` 是**在飞面之外**的独立一份台账；移动端今天**已经不再**用它（见 §3.2 ❶）。

### 2.3 段三：前额叶 → 枕叶（派单）⚠️ 只有零散能力，没有通用派单

**脑仓内嵌前额叶今天只有三种派单形态**：

| 派单 | 落点 | 目标怎么选 |
|---|---|---|
| 感知调度 | `encephalon/src/lobes/mod.rs:3750` `dispatch_perception` ⇒ `state.lobe_registry.get_runtime("parietal")` | 写死「顶叶 parietal」 |
| 按 skill 直发叶区 | `encephalon/src/lobes/mod.rs:2238` `dispatch_to_skill` ⇒ `state.lobe_cache.find_by_skill(skill)` | 按 **skill 名**在注册表里找第一个匹配的叶区 |
| 数据类任务 | `encephalon/src/lobes/mod.rs:2292` `dispatch_data_task` ⇒ `dispatch_to_skill(DATA_TASK_SKILL, …)` | 写死数据类 skill |

视觉那一支走枕叶：`encephalon/src/lobes/mod.rs:1834-1856` `dispatch_visual_qa`（`:1845` 按 VISUAL_SKILL 找叶区）⇒ `dispatch_to_skill(VISUAL_SKILL, …)`；枕叶在脑仓里是**内嵌原生叶区**（`encephalon/src/lobes/mod.rs:1734` `state.native_lobes.get_runtime("occipital")`）。

**前额叶仓自己的派单**：

- `prefrontal/src/tools/a2a_delegate.rs`：工具 `a2a_delegate`，入参 `peer_id` ＋ `message` ＋ `wait`（默认 true）⇒ `registry.delegate_to_peer` 或 `registry.fire_and_forget`。
- `prefrontal/src/a2a_outbound.rs:221` `delegate_to_peer`（等结果）／`:264` `fire_and_forget`（不等）⇒ 都走 `A2AOutboundClient::send_task`（`:99`）⇒ 对端 `/a2a/tasks/send`。
- 派单目标怎么选：**今天没有能力词表**。`prefrontal/src/cluster/supervisor.rs:283` 逐字注释说明查 mental-model 的 key 是「**目标 agent 名本身**」（`tag = agent_id.to_string()`，`:283`）；命中就按 `flow_definition` 展开成 steps（`:300-320`），没命中就**单步任务**（`:325-343`）。
- ⇒ 结论：**选谁由调用方给 `peer_id`／`agent_id` 决定，前额叶自己不判断「这件事该谁做」。**

**枕叶今天有没有任务面与回报通道**：**没有。**

- `occipital/src/main.rs:251` `pub struct FaceRecognitionSkill`（`skill_id() == "face_recognition"`），`:263` `handle()`。
- `occipital/src/main.rs:373` `pub struct ImageUnderstandingSkill`（`skill_id() == "image_understanding"`），`:385` `handle()`。
- `occipital/src/hippocampus_client.rs`：只有 `store_face_embedding`／`store_image_blob`／`search_face_match`／`recent_embeddings` ⇒ **没有任何任务／回执接口**。
- `occipital/src/neuron_client.rs`：只做视觉推理调用。

> **断点 ④（派单层薄）**：C-2 要求「前额叶自己就该派给枕叶」。今天前额叶**没有**「按任务内容选执行方」的能力，也没有一条「派单 ⇒ 记进任务树 ⇒ 可查」的通道。派单只是「发一条 A2A 消息」。
> **断点 ⑤（枕叶不接任务）**：枕叶是纯执行体，**既不接任务也不回报** ⇒ C-4 今天在枕叶这一侧完全不存在。

### 2.4 段四：枕叶做完 → 回报前额叶 → 任务完成 ❌ **不存在**

**（a）A2A 协议层有「回报」，但只是回话。**

- `prefrontal/src/server/a2a_handler.rs:49` 起：`handle_task()` 跑完 agent 后构造 `Task { status: { state: A2ATaskState::Completed, message: Some(agent_response) } }`（`:104`）。
- ⇒ 「执行方回话给主代理」在**协议层**存在。
- 但这条回话**只带文本**（`a2a_handler.rs:76` `agent_response`），**不写任何任务库**。

**（b）任务库那一格没人写。**

- `prefrontal/src/cluster/supervisor.rs:223` `submit_task()` ⇒ `cluster/task_client.rs:157` 写 `status: TaskStatus::Pending` ⇒ **永远是 Pending**。
- `prefrontal/src/cluster/supervisor.rs:336` `delegate_a2a()` ⇒ 返回字面量 `"task delegated"`（`:354`）⇒ **不回写任务记录**。
- `fire_and_forget`（`a2a_outbound.rs:264`）⇒ 连结果都不等 ⇒ 更没有回写。
- 海马体那面的 HTTP 面**没有改状态的路由**（见 §3.2 ❷）⇒ 就算想回写也**没有专门端点**，只能整体 upsert。

**（c）脑仓侧：生产路径上没有任何人把任务标成完成或进行中。**

实读 `encephalon/src` 全仓：

- `TaskStatus::Completed` 的**写入**只出现在**测试**里（`lobes/task_store.rs:1531`、`api/tasks_admin.rs:321`）与解析器（`lobes/task_store.rs:1350-1351`）。
- 生产路径上唯一的状态改写是**逾期**：`encephalon/src/lobes/scheduler.rs:175` ⇒ `.update_task_status(&task.id, TaskStatus::Overdue)`。
- ⇒ `InProgress` 在生产路径上**一次都没被写过**。

**（d）今天「完成」的实际发生方式**：**用户手动改**。

- 移动端：`shadow-mobile/lib/services/encephalon/encephalon_client.dart:2364` ⇒ `POST /api/encephalon/tasks/{id}/status`；看板拖拽入口在 `shadow-mobile/lib/screens/task_board_screen.dart:458`。
- 桌面端：`shadow-desktop/src/stores/taskBoardDataStore.ts` 的 `updateEncephalonTask`／`confirmEncephalonTask`／`deleteEncephalonTask`（三者都只改**脑面**那份）。

> **断点 ⑥（这是整条链最核心的那一格）**：C-4「完成状态由执行方回报给前额叶」**今天不存在**。完成＝用户手点。⇒ 这正是 C-3「用户再问应该是『任务进行中』」今天做不到的根因：**没有任何执行方在动这条任务**，所以库里只有 `Pending`。

### 2.5 段五：用户再问 ⇒ 「任务进行中」 ⚠️ 半个

今天回「进行中」的那条路：`encephalon/src/lobes/mod.rs:3959` `query_tasks` ⇒ 回**当前清单**，进行中的那条带 `🔄`（`:3973` 映射 `TaskStatus::InProgress`）。

三处不足：

1. **入口不稳**：「再问」要靠意图分类落到 `task_query`（`lobes/intent.rs:570`）⇒ 分类器是采样⇒会漂⇒**不是稳定口径**。
2. **没有绑定**：回的是**当前清单**，不是「**我上一次问的那件事**」⇒ ⇒ 库里**没有**「会话 ↔ 任务」的绑定字段。
3. **那一档是空的**：因为 §2.4(c) ⇒ 生产路径上 `InProgress` **一次都没被写过** ⇒ 「任务进行中」这一档**今天恒空**。

### 2.6 段六：客户端今天能显示哪几种状态

**移动端（Flutter）**：`shadow-mobile/lib/screens/task_board_screen.dart`

- `:31` `tasksNotifierProvider`；`:284` `class TasksNotifier`；`:291` `loadTasks()`。
- `:42` `class TaskBoardColumn`：`backlog / todo / in-progress / done / failed / cancelled`（**六列**）。
- `:63` `boardColumnOf(encephalonStatus, {confirmed})`：脑面五态 `Pending/InProgress/Completed/Cancelled/Overdue` ⇒ 六列（`Pending` 按 `confirmed` 拆 backlog／todo；`Overdue` ⇒ failed 列）。
- `:214` `class TaskInfo`：`id/title/status/priority/description/tags/createdAt/completedAt/dueTime/confirmed/confirmationPoints` ⇒ **没有** 执行方／父子／权重／阻塞／变更历史。
- 详情／编辑弹窗：`shadow-mobile/lib/widgets/task_detail_dialog.dart:10`、`shadow-mobile/lib/widgets/task_edit_dialog.dart:18`。

**桌面端（React/TS）**：`shadow-desktop/`

- `src/pages/TaskBoardPage.tsx:32` `TaskBoardPage`：**三段并存** ＝ ①本地 zustand 板（`src/stores/taskBoardStore.ts:35-42` 列 backlog/todo/in-progress/review/done）＋ ②`HippocampusTaskSection`（`src/components/task/HippocampusTaskSection.tsx:35`）＋ ③`EncephalonTaskSection`（`src/components/task/EncephalonTaskSection.tsx:58`）。
- `src/lib/encephalonTasks.ts`：`EncephalonTaskStatus`（五态字面量）／`mapEncephalonTask`／`ENCEPHALON_STATUS_LABEL_KEY`／`isAwaitingConfirmation`。头注释逐字：「桌面的看板列是**本地**状态……而大脑任务是**另一份数据**」＋「与移动端 `boardColumnOf` **同一套** ⇒ ⇒ 两端不会漂」。
- `src/stores/taskBoardDataStore.ts`：`TaskDetailTab = 'overview' | 'subtasks' | 'logs' | 'history'`（**四个页签已经存在**）＋ `computeSubtaskProgress`（只对海马体那份算 `steps` 完成比例）。
- `src/lib/encephalonClient.ts:3069/3093/3106/3120/3141`：`getTasks`／`createTask`／`confirmTask`／`updateTask`／`deleteTask` ⇒ **全部打在 `/api/encephalon/tasks*`**。
- `src/lib/prefrontalClient.ts:682/693/707/735`：`listTasks`／`getTask`／`updateTask`／`deleteTask` ⇒ 打在 `/hippocampus/api/tasks*`。
- `src/types/index.ts:477` `interface Task`（本地那份）**已经带** `assignee?: string`（`:486`）／`agentId?: string`（`:491`）／`workflowPhase?: WorkflowPhase`（`:496`，类型在 `:440`）＋ `plan?: { steps: PlanStep[] … }`（`:497-500`，`PlanStep` 在 `:442`）⇒ **桌面本地板早就有「执行方 ＋ 子步骤」的影子，只是没接服务器。**
- `src/types/index.ts:72` `interface TaskDelegate`（`taskId/goal/context/fileLinks/deadline/priority`）／`:83` `interface TaskResult`（`status: 'pending'|'running'|'completed'|'failed'`）—— **第三套任务形状**（委托／回执），今天没有调用方。

### 2.7 断点汇总表

| # | 断点 | 证据 | 对应条款 |
|---|---|---|---|
| ① | 没有「需求澄清 ↔ 用户」这一层 | `temporal/src/dialog/intent.rs:1-2` stub；脑仓 `confirmed` 只有布尔 | C-1 |
| ② | 两个同名「前额叶」，两份任务库 | `lobes/mod.rs:3647` vs `prefrontal/src/task_store.rs:91` | C-5 |
| ③ | 前额叶仓自己的 `/api/tasks` 是第三份台账，移动端已弃用 | `prefrontal/src/server/routes.rs:110`；移动端注释 | C-5 |
| ④ | 前额叶没有「按内容选执行方」的能力 | `supervisor.rs:283` tag＝agent 名；`a2a_delegate` 入参只有 `peer_id` | C-2 |
| ⑤ | 枕叶不接任务、不回报 | `occipital/src/main.rs:251/373`；`occipital/src/hippocampus_client.rs` 无任务面 | C-2/C-4 |
| ⑥ | **完成只能由用户手点** | 生产路径无 `InProgress/Completed` 写入；`scheduler.rs:175` 只写 `Overdue` | C-4 |
| ⑦ | 「再问」没有会话↔任务绑定 | `Task` 无 `conversation_id` | C-3 |
| ⑧ | 库里的字段不够（无执行方／父子／权重／阻塞／历史） | `lobes/task_store.rs:15-30` | C-5/C-6/C-7 |
| ⑨ | 两端客户端各有本地副本，与服务端面**并行** | `taskBoardStore.ts:35`（桌面本地板）、移动端看板列 | C-5 |
| ⑩ | 海马体 upsert 会**抹掉**任务树 | `hippocampus-server/src/handlers.rs:2087` | C-7 |

---

## 3. 实读：今天有几套任务存储

### 3.1 四套（不是两套）

| # | 存储 | 落点（文件＋行号） | 字段 | 谁写 | 谁读 | 今天的位置 |
|---|---|---|---|---|---|---|
| **❶** | **脑仓颞叶 TaskStore** | `encephalon/src/lobes/task_store.rs:175`（`struct TaskStore`）／`:15`（`struct Task`）／`:31`（`enum TaskStatus`）／`:40`（`enum TaskPriority`） | id(`task-N`), title, description, status(5), priority(4), due_time, reminder, tags, created_at, updated_at, **confirmed**, confirmation_points | 脑仓前额叶技能面（`lobes/mod.rs:3897/3912/3936/3959`）＋ 客户端 | **移动端看板**（`/api/encephalon/tasks`）、**桌面端大脑任务分区** | 唯一的「用户任务台账」，两端都在读它 |
| **❷** | 海马体 TaskRecord | `hippocampus/hippocampus-core/src/task.rs:44`（`TaskRecord`）／`:89`（`TaskStep`）／`:115`（`StepTarget`）／`:159`（`TaskBackend`）／`:212`（`InMemoryTaskBackend`） | task_id, source(3), **target_agent**, status(5), tenant_id, received_at, completed_at, result, error, payload, tags, **steps**, **schedule**, mental_model_id | 前额叶 Supervisor（`prefrontal/src/cluster/task_client.rs:146` `submit`／`:179` `get`／`:205` `list`） | 桌面端 `HippocampusTaskSection`（`/hippocampus/api/tasks`） | 「agent 运行记录」 |
| **❸** | 前额叶仓进程内 TaskStore | `prefrontal/src/task_store.rs:91` | id, title, description, status(4), priority(3), **assigned_agent**, created_at, completed_at | 前额叶 `/api/tasks`（`server/handlers.rs:1124`）＋ `builtin/task_scheduler.rs:59` | 前额叶自己 | 移动端**已经不用**（见下） |
| **❹** | 前额叶 A2A 任务表 | `prefrontal/src/server/a2a_task_store.rs:40` | id, user_message, agent_response, state, updated_at | A2A handler | A2A 客户端 | 协议态 |

### 3.2 两套任务存储的关键事实（决定契约落点）

**❶（移动端已经切到脑面）**：`shadow-mobile/lib/screens/task_board_screen.dart:16-34` 头注释逐字：

> 「任务看板的数据源是**大脑**（temporal lobe 的 `TaskStore`）。⚠️ 这里以前走的是 `PrefrontalClient.getTasks()` —— 前额叶方言的 `/hippocampus/api/tasks`。那条路在手机上**必然失败**……**端点归属**：`tasks` 属脑面的 `/api/encephalon/tasks`，**不在海马体那张面上**。」

⇒ 移动端看板**今天**打的是 `/api/encephalon/tasks`（❶）。

**❷（海马体那面没有改状态端点）**：`hippocampus/hippocampus-server/src/lib.rs:1130-1137` 只有

- `GET  /api/tasks`（list）／`POST /api/tasks`（upsert）
- `GET  /api/tasks/{tenant_id}/{task_id}`（get）／`DELETE /api/tasks/{tenant_id}/{task_id}`

⇒ **没有 PUT/PATCH 改状态**。改状态只能走 `POST /api/tasks` 的 upsert，而那个 upsert 是**整体覆盖**（`hippocampus-server/src/handlers.rs:2087-2112`）：

```rust
steps: req.steps.unwrap_or_default(),   // 不带 steps ⇒ 任务树被抹成空
schedule: req.schedule,                  // 同理
```

⇒ **在 ❷ 上落任务树，等于「下一次改状态就把树抹了」**。

**❸（❷ 的字段其实最接近契约）**：`TaskRecord` 已经有 `target_agent`（执行方）、`steps`（任务树）、`schedule`（定时）——但**没有** title／description／priority／parent／weight／blocked／history，且后端是 `InMemoryTaskBackend`（`task.rs:208-214` 注释逐字：「Tasks are dropped when the process exits; swap for a persistent (Lance-backed) implementation when persistence is required.」）。

**❹（桌面端两段并存）**：`shadow-desktop/src/components/task/EncephalonTaskSection.tsx:38-44` 注释逐字：「桌面上以前看不见它们……现在桌面板上**单开这一块**，直读大脑那张面（`/api/encephalon/tasks`）⇒ ⇒ 与移动端**同一份数据、同一套字面量**。」

### 3.3 与在飞面的口径兼容（不重复取证）

另一把刀（会话 `mvs_20ca0bd27d504beeae6dd53b5f94f212`）在查「对话里建的任务为何在看板看不到」。本刀**不重复**该取证，只声明口径：

- **唯一真相源＝❶（脑仓颞叶 TaskStore）**。移动端与桌面端的大脑任务分区都读它（§2.6），口径一致。
- ❷（海马体）**降级**为「执行方回执与步骤明细」，**不是**用户任务台账 ⇒ 与在飞那把刀问的「对话建的任务在哪看」**同答案**（在 ❶）。
- ❸❹ 是前额叶仓**进程内私产**，**不对外** ⇒ 移动端弃用它（§3.2 ❶）这件事就是最终形态，不是临时绕路。

---

## 4. 契约正本

### 4.1 执行方模型（人机共用）

**一个执行方（`assignee`）取值，三种 kind：**

```
Assignee {
  kind: "agent" | "lobe" | "user",
  id:   String,     // agent 名 / 叶区名 / 用户的稳定标识（persona / account id）
  name: String,     // 展示名（用户态＝"我"）
}
```

- **kind = `agent`**：前额叶仓的 agent（走 A2A）。
- **kind = `lobe`**：脑仓内嵌叶区（含枕叶，走 `dispatch_to_skill` 那条路）。
- **kind = `user`**：**人**。⚠️ **这不是一种状态，是执行方的一种取值**（C-6）⇒ ⇒ 挂给用户的任务**同样有** `status`、同样有进度、同样进任务树、同样在 `history` 里留痕。

**人作为执行方的回流通道**（两端同一条 HTTP 面）：

```
POST /api/encephalon/tasks/{id}/assign   { "kind": "user", "id": "<persona>" }   // 挂给用户
POST /api/encephalon/tasks/{id}/report  { "status": "...", "note": "..." }      // 执行方回报（人/agent/lobe 同一条）
```

⇒ **人点一下「我做完了」与枕叶回报「我做完了」走的是同一条端点** ⇒ 这就是「一套」的实现方式（C-5）。

### 4.2 数据结构（真相源 ❶ 上的一条任务）

```rust
pub struct Task {
    pub id: String,                  // "task-N"
    pub title: String,
    pub description: Option<String>,
    pub status: TaskStatus,          // §4.3
    pub assignee: Option<Assignee>,  // §4.1  ← 新增：执行方（人 / agent / 叶区）
    pub priority: TaskPriority,      // Low | Medium | High | Urgent（今天已有，不动）
    pub weight: u32,                 // ← 新增：记录权重，默认 1，§4.4
    pub parent_id: Option<String>,   // ← 新增：父子关系（根任务 = None）
    pub steps: Vec<TaskStep>,        // ← 新增：任务树（子任务），§4.4
    pub blocked_by: Vec<String>,     // ← 新增：阻塞来源（任务号或人）
    pub history: Vec<TaskEvent>,     // ← 新增：变更历史，§4.5
    pub due_time: Option<DateTime<Utc>>,
    pub reminder: Option<ReminderConfig>,
    pub tags: Vec<String>,
    pub confirmed: bool,             // 今天已有：用户是否已点头
    pub confirmation_points: Vec<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub completed_at: Option<DateTime<Utc>>,
}

pub struct TaskStep {
    pub step_id: String,
    pub title: String,
    pub weight: u32,                 // 同上，默认 1
    pub status: TaskStatus,
    pub assignee: Option<Assignee>,
    pub blocked_by: Vec<String>,
    pub order: u32,
    pub parent_id: Option<String>,   // 支持多层树
    pub result: Option<serde_json::Value>,
    pub error: Option<String>,
    pub started_at: Option<DateTime<Utc>>,
    pub completed_at: Option<DateTime<Utc>>,
}

pub struct TaskEvent {              // 变更历史（一行 = 一次变更）
    pub at: DateTime<Utc>,
    pub actor: Assignee,             // 谁改的（人 / agent / 叶区 / system）
    pub field: String,               // "status" | "assignee" | "weight" | "title" | …
    pub from: Option<String>,
    pub to: Option<String>,
    pub note: Option<String>,
}
```

**落盘**：`SNAPSHOT_VERSION` 由 `1`（`lobes/task_store.rs:152`）升到 `2` ⇒ 读旧快照时**按 v1 形状读、再迁移**（v1 全部映射为 `status = Pending`、`weight = 1`、`parent_id = None`、`steps = []`、`history = []`）⇒ **老数据不丢、不炸**。

**新增字段的写入纪律**：只有**服务端**能写 `weight`／`parent_id`／`steps`（见 §7 R2）；客户端的 `/{id}/update` 只能改 title／status／priority／due_time（今天就是这四个，见 `api/tasks_admin.rs` 的 `TaskUpdateBody`）。

### 4.3 状态机

**六个状态，一根轴：**

```
待澄清 Clarify ──► 待确认 Confirm ──► 进行中 InProgress ──► 完成 Completed
                        │                    │  ▲
                        │                    ▼  │
                        └──► 取消 Cancelled   阻塞 Blocked
```

| 状态 | 机器字面量 | 含义 | 谁能让它进入 |
|---|---|---|---|
| 待澄清 | `Clarify` | 需求还没澄清清楚，颞叶还在跟用户来回 | 颞叶（大脑） |
| 待确认 | `Confirm` | 需求已澄清，等用户点头 | 颞叶（大脑）／前额叶 |
| 进行中 | `InProgress` | 已确认且已派单，执行方在做 | **执行方**（人／agent／叶区）回报 |
| 阻塞 | `Blocked` | 执行方报阻塞 | **执行方**回报 ＋ `blocked_by` |
| 完成 | `Completed` | 做完了 | **执行方**回报（C-4 的落点） |
| 取消 | `Cancelled` | 不做了 | 用户／前额叶 |

**不变量**：

1. **`Confirm` 之前不能 `InProgress`** ⇒ 派单前必须用户点头（今天的 `confirmed` 布尔正是这一格）。
2. **`InProgress` → `Completed` 只有执行方能触发**（人或 agent）⇒ 客户端手动改状态**不被允许**把 `InProgress` 直接推到 `Completed`（今天桌面端允许手点完成 —— 那正是断点 ⑥）。⇒ 迁移期：用户手动设 `Completed` ⇒ 记一条 `history`（actor=user）并**如实标出「由用户标记完成」**。
3. **`Blocked` 不是终态**：解除阻塞 ⇒ 回到 `InProgress`。
4. **`Cancelled` 终态**：与今天的 `confirm_task` 拒认语义一致（`lobes/task_store.rs` 里「拒绝 ⇒ Cancelled ＋ 清 confirmed」）。
5. **`Overdue` 不再是独立状态** ⇒ 改为**派生标记**：`due_time < now && status ∉ {Completed, Cancelled}` ⇒ 今天 `scheduler.rs:175` 写进库的那一格改为**读时派生**（保留 `Overdue` 字面量以兼容两端，但**不再由人手设置**）。⚠️ 迁移期两值都认，**派生值优先**。

**与今天脑面五态的映射（迁移表）**：

| 今天（❶ 的 `TaskStatus`） | 契约态 |
|---|---|
| `Pending` ＋ `confirmed=false` | `Confirm`（待确认） |
| `Pending` ＋ `confirmed=true` | `Confirm` →（派单后）`InProgress` |
| `InProgress` | `InProgress` |
| `Completed` | `Completed` |
| `Cancelled` | `Cancelled` |
| `Overdue` | 按 `due_time` 派生（不再单独存） |

> ⚠️ **派生 `Clarify` 的来源**：今天**没有**澄清态 ⇒ 迁移时 `Confirm` 的任务一律落 `Confirm`；`Clarify` 只在**新**流程里由颞叶显式写入（§5 的 D7）。

### 4.4 任务树 ＋ 权重进度算法

**树**：`Task.parent_id` ＋ `Task.steps`（子任务可有子任务 ⇒ 多层）。根任务＝用户视角的那件事；叶子＝执行方真的去做的那些步骤。

**权重**：`weight: u32`（正整数，默认 1，上限 100）⇒ **由大脑／前额叶写**（见 §7 R2）。

**有效权重**：

```
effective_weight(t) = t.weight（若显式记录且 ≥1）
                     否则按状态取默认档：Completed=3, InProgress=2, 其余=1
```

**组进度**（一个节点 ＝ 它的直接子节点集合；叶子节点自身的进度＝按它自己的状态）：

```
progress(node) = Σ_{i ∈ 直接子节点, status_i ≠ Cancelled} effective_weight(i) · [status_i = Completed]
               ÷ Σ_{i ∈ 直接子节点, status_i ≠ Cancelled} effective_weight(i)
```

**测试向量（钉死，闸可照抄）**：

| # | 场景 | 算式 | 结果 |
|---|---|---|---|
| V1 | 同级两条，都没记权重：一条完成、一条未开始 | 3 ÷ (3+1) | **75%**（与 dsh-timeline 读数一致） |
| V2 | 同级两条，都没记权重：一条完成、一条进行中 | 3 ÷ (3+2) | 60% |
| V3 | 同级两条，都没记权重：一条完成、一条阻塞 | 3 ÷ (3+1) | 75%（阻塞档＝1，占位置不占完成） |
| V4 | 同级两条，**记了**权重 2 与 8：一条完成、一条未开始 | 2 ÷ (2+8) | **20%**（⇒「进度按树里记录的权重计算」） |
| V5 | 同级两条，都没记权重：一条完成、一条取消 | 3 ÷ 3 | **100%**（取消不占分母） |
| V6 | 叶子节点自身 | Completed ⇒ 100%；InProgress ⇒ 2/3；Blocked ⇒ 0% | — |

> ⚠️ **「记录权重优先」是 C-7 的关键**：没记权重时按状态取默认档 ⇒ 与 dsh 的 75% 读数一致；记了权重就按记的算 ⇒ 「按树里记录的权重计算」成立。**两种读法同时满足**，避免参照物语义歧义变成实现歧义。

**分段进度条**（dsh 的四段）：按**子节点的 `effective_weight` 之和**切成四段 —— 已完成（Completed）／进行中（InProgress）／被阻塞（Blocked）／待办（Confirm ＋ Clarify ＋ 未开始）⇒ 每段的**长度按权重**、不是按条数。

### 4.5 变更历史 ＋ 停滞检测

- **每一次**状态／执行方／权重／父子／标题变更都写一行 `TaskEvent`（§4.2）⇒ ⇒ 「打开任务可读变更历史」（dsh）落地。
- **执行方的每一次回报都进 `history`**（人回报与 agent 回报同一条路）⇒ ⇒ 「子代理向主代理回报进度与阻塞」有据可查。
- **停滞检测**（dsh「长时间无成功任务更新会提醒 agent 记录进度」）：`InProgress` 且 `updated_at` 超过阈值（建议 30 分钟）⇒ 前额叶生成一条提醒，要求执行方补一次进度回报 ⇒ **只提醒一次**（幂等键＝任务号＋阈值窗口）。

### 4.6 报告面（15 分／1 时／4 时）

- 三档窗口：**15 分钟／1 小时／4 小时**（与 dsh 一致）。
- 报告内容：窗口内**状态变化**的任务数、完成任务数、阻塞任务、权重进度的前后对比（dsh 的「可对比不同区间」）。
- 报告**落哪**：报告是**派生读数**，不是新的台账 ⇒ 由 ❶ 现算（`GET /api/encephalon/tasks/reports?window=15m`）＋ 前额叶仓那侧落**历史快照**用于跨区间对比。
- ⚠️ 前额叶**已有**一个周期轮询器（`prefrontal/src/reminder_pool/mod.rs:1-40` 逐字：「按周期扫一次大脑那张任务表（**周期自适应**：有本地模型 ⇒ 60 秒／没有 ⇒ 3600 秒）」）⇒ ⇒ **报告生成必须复用它，不许另起第二个定时器**（与在飞事项约定一致）。

### 4.7 真相源判定（契约落在哪个存储上）

**判定：契约落在 ❶（脑仓颞叶 TaskStore）上。**

**硬判据：启动必须落到一个可写的任务表文件（否则 ❶ 不成立为真相源）。**

理由（逐条可判）：

1. **两端客户端已经在读它**（移动端 `task_board_screen.dart:16-34`＋桌面端 `EncephalonTaskSection.tsx:58`）⇒ ⇒ 落在它上面 ⇒ 「用户再问」与「看板看到」**天然是同一份**（C-3／C-5）。
2. **它是唯一有落盘故事的那份**（`TaskSnapshot` ＋ `SNAPSHOT_VERSION`）⇒ ⇒ 任务树／历史／权重不会「进程一退全没」。
3. **它今天已经在对话链路上**（颞叶→前额叶→建单，§2.1／§2.2）⇒ ⇒ C-1 不需要新建面。
4. **❷ 海马体那条 upsert 会抹掉 steps**（§3.2 ❷）⇒ ⇒ 任务树**不能**落在 ❷。
5. **❸❹ 是前额叶进程内私产**、移动端已弃用 ❸（§3.2 ❶）⇒ ⇒ 落在它们身上会**再加一套**（＝违约）。

**各存储的最终定位：**

| 存储 | 定位 | 对外 |
|---|---|---|
| ❶ 脑仓颞叶 TaskStore | **唯一真相源**：用户任务台账 ＋ 任务树 ＋ 权重 ＋ 历史 | 两端客户端 ＋ 颞叶 ＋ 前额叶 |
| ❷ 海马体 TaskRecord | **执行回执与步骤明细**（谁做了什么、结果、错误） | 桌面端现有分区（逐步并入 ❶ 的展示） |
| ❸ 前额叶进程内 TaskStore | **退役**（或只读镜像）⇒ 对外不再暴露 `/api/tasks` | 无 |
| ❹ 前额叶 A2A 任务表 | **协议态**（A2A 会话内的 task），不是用户任务 | 无 |

### 4.8 客户端呈现面契约（两端同一套语义）

**必须出现的五件**（两端都要有，**不是**一端有）：

1. **任务树**：父子层级 ＋ 展开。
2. **分段进度条**：已完成／进行中／待办／被阻塞四段，**长度按权重**（§4.4）。
3. **「任务进行中」这一档**：两端都能看到这条任务**正在被谁做**。
4. **执行方徽标**：人／agent／叶区三态可辨。
5. **变更历史 ＋ 讨论**：任务详情里可读最近变更、可提问。

**两端共用的 HTTP 面（⚠️ 明确写死，避免落成两套平行接口）**：

```
GET    /api/encephalon/tasks                       # 列表（含树与权重）
GET    /api/encephalon/tasks/{id}                  # 单条
GET    /api/encephalon/tasks/{id}/tree             # 子树
GET    /api/encephalon/tasks/{id}/progress         # 分段进度（权重算出来的）
GET    /api/encephalon/tasks/reports?window=15m    # 定时报告（§4.6）
POST   /api/encephalon/tasks                       # 建
POST   /api/encephalon/tasks/{id}/confirm          # 确认／拒认
POST   /api/encephalon/tasks/{id}/update           # 改 title/status/priority/due_time
POST   /api/encephalon/tasks/{id}/dispatch         # 前额叶派单（C-2）
POST   /api/encephalon/tasks/{id}/report           # 执行方回报（C-4）
POST   /api/encephalon/tasks/{id}/assign           # 挂给用户（C-6）
DELETE /api/encephalon/tasks/{id}
```

⇒ **桌面端与移动端打的是同一组端点**（今天两端的大脑任务分区已经同端点：桌面 `encephalonClient.ts:3069-3143`／移动 `encephalon_client.dart:2322-2432`）⇒ ⇒ 契约只扩端点、**不新增端点族**。

---

## 5. 分仓落点与量级

> **量级口径**：改动文件数 ＋ 大致行数（含测试与文案）。**大脑侧**与**两端客户端**分头列。
> ⚠️ 本节是**方案**，不是本刀已做的改动。

### 5.1 大脑侧（谁存、谁派、谁回报）

#### 5.1.1 脑仓 `C:\Projects\iBLOC\encephalon`（❶ 真相源，**主战场**）

| 文件 | 改什么 | 量级 |
|---|---|---|
| `src/lobes/task_store.rs` | `Task` 加 assignee／weight／parent_id／steps／blocked_by／history；`TaskStatus` 扩六态；`TaskStep`／`TaskEvent`／`Assignee` 新类型；快照 v1→v2 ＋ 迁移读；`Overdue` 改派生；`update_task_fields` 拆「谁能改哪一格」 | **~450 行** |
| `src/api/tasks_admin.rs` | 加 `/{id}/dispatch`、`/{id}/report`、`/{id}/assign`、`/{id}/tree`、`/{id}/progress`、`/reports`；`/{id}/update` 收窄（不许改 weight／parent） | **~220 行** |
| `src/lobes/mod.rs:3647` `PrefrontalLobe` | 加技能动作 `dispatch_task`（派单给叶区）、`report_task`（接回报）；`query_tasks` 回「**任务进行中**」口径（C-3）＋ 会话↔任务绑定 | **~180 行** |
| `src/lobes/intent.rs` | 意图契约加 `TaskClarify`（待澄清）＋ assignee／stage | **~60 行** |
| `src/lobes/scheduler.rs:175` | `Overdue` 改读时派生 | **~20 行** |
| `src/a2a/a2ui.rs:237/264` | A2UI 任务卡扩：分段进度条 ＋ 执行方徽标 ＋ 阻塞段 | **~120 行** |
| `src/state.rs:184` | 任务库挂载点确认（❶ 已是 `AppState.task_store`） | ~0 |
| 新增 `tests/task_contract_*.rs` | 契约判据（状态机／权重向量 V1-V6／迁移／幂等） | **~300 行** |

**小计：~1350 行，8 个文件。**

#### 5.1.2 前额叶仓 `C:\Projects\iBLOC\prefrontal`（派单 ＋ 回报 ＋ 报告）

| 文件 | 改什么 | 量级 |
|---|---|---|
| `src/cluster/task_client.rs:146/179/205` | `submit` 写 ❶（不是海马体）＋ 回报路径 `report`；`TaskRecord` 补 weight／assignee／steps | ~150 行 |
| `src/cluster/supervisor.rs:223/336` | `submit_task` 写 ❶；`delegate_a2a` **回报后写回 ❶**（今天只回字符串） | ~120 行 |
| `src/tools/a2a_delegate.rs` | 派单结果落进 ❶ 的任务树（C-2 的执行方选择面） | ~90 行 |
| `src/server/handlers.rs:1103/1124` ＋ `src/server/routes.rs:110-111` | `/api/tasks` **退役**（转 ❶ 或标只读）⇒ 消掉 ❸ | ~80 行 |
| `src/reminder_pool/*` | **复用现有周期**生成 15m／1h／4h 报告（不许另起定时器）＋ 停滞提醒 | ~200 行 |
| `src/task_store.rs` | 进程内那份降级／退役 | ~40 行 |

**小计：~680 行，7 个文件。**

#### 5.1.3 枕叶仓 `C:\Projects\iBLOC\occipital`（接任务 ＋ 回报）

| 文件 | 改什么 | 量级 |
|---|---|---|
| `src/main.rs:251/373` | 加第三个技能 `task_execution`：接一单任务、做、回报 | ~150 行 |
| 新增 `src/task_reporter.rs` | 回报通道（打 ❶ 的 `/{id}/report`）＋ 幂等重试 | ~120 行 |
| `src/hippocampus_client.rs` | **不动**（脸／图像面与任务面无关） | 0 |

**小计：~270 行，3 个文件（其中 1 个新增）。**

#### 5.1.4 独立颞叶仓 `C:\Projects\iBLOC\temporal`

| 文件 | 改什么 | 量级 |
|---|---|---|
| `src/dialog/intent.rs:1-17` | stub 换成真分类 ＋ **澄清回合**（待澄清↔用户）＋ 交给前额叶 | ~200 行 |

**小计：~200 行，1 个文件。**

> **大脑侧合计：~2500 行，19 个文件（含 2 个新增）。**

### 5.2 桌面端客户端 `shadow-desktop`（React/TS）

> ⚠️ **今天桌面端有「三份」**：①本地 zustand 板（`src/stores/taskBoardStore.ts`）②海马体分区 ③大脑任务分区。契约落地后**三者合流到 ❶**。

| 文件 | 改什么 | 量级 |
|---|---|---|
| `src/lib/encephalonTasks.ts` | `EncephalonTask` 加 `assignee/weight/parentId/steps/progress/blocked/history`；`mapEncephalonTask` 解析；`ENCEPHALON_STATUS_LABEL_KEY` 扩六态（含 `Blocked`）＋ 新增「任务进行中」标签 | ~120 行 |
| `src/lib/encephalonClient.ts:3069-3143` | 加 `dispatchTask`／`reportTask`／`assignTask`／`getTaskTree`／`getTaskProgress`／`getTaskReports`（**全部打 §4.8 那组端点**） | ~110 行 |
| `src/stores/taskBoardDataStore.ts` | 加那 6 格 ＋ `computeWeightedProgress`（§4.4 V1-V6 逐条实现 ＋ 单测）＋ `reportTask` 回流 | ~160 行 |
| `src/components/task/EncephalonTaskSection.tsx:58` | **分段进度条**（四段按权重）＋ **执行方徽标**（人／agent／叶区）＋ **「任务进行中」呈现** ＋ 树形展开 | ~260 行 |
| `src/components/task/TaskDetailDialog.tsx:247` | 树／变更历史（`history` 页签已存在，`TaskDetailTab` 在 `taskBoardDataStore.ts`）／讨论面 | ~180 行 |
| `src/components/task/HippocampusTaskSection.tsx:35` | 降级为「执行回执」分区（或并入 ❶ 展示）⇒ 消掉「两份数据」 | ~80 行 |
| `src/pages/TaskBoardPage.tsx:32` | **任务树视图**入口 ＋ 进度总览条 ＋ 三段合流 | ~150 行 |
| `src/stores/taskBoardStore.ts:35` | 本地板与 ❶ 合流（或标为纯本地草稿区）⇒ 消掉第三份台账 | ~120 行 |
| `src/types/index.ts:477/486/496` | `Task`（本地）与 `EncephalonTask`（线上）**对齐字段并注明谁是真相源**；`TaskDelegate`／`TaskResult`（`:72`／`:83`）接 ❶ 或退役 | ~60 行 |
| `src/locales/*/tasks.json` | 新文案（六态、执行方、树、报告、讨论） | ~60 行 |
| 新增／扩 `src/components/task/__tests__/*.test.tsx`、`src/stores/__tests__/taskBoardDataStore.test.ts` | 权重向量 V1-V6 ＋ 分段条 ＋ 执行方渲染 ＋ 派单／回报／指派调用 | ~300 行 |

**桌面端合计：~1600 行，11 个文件（含 1 个新增）。**

**桌面端今天缺的那几格（点名）**：

| 契约要素 | 桌面端今天在哪 | 缺什么 |
|---|---|---|
| 「任务进行中」 | `EncephalonTaskSection.tsx` 有 `InProgress` 的 Badge（`STATUS_VARIANT`） | **那一档恒空**（§2.4c）＋ 没有「正在被谁做」 |
| 任务树 | `HippocampusTaskSection.tsx:146` 有 `computeSubtaskProgress`（只对海马体那份算 `steps`） | 大脑任务**没有**树；本地 `Task.plan.steps`（`types/index.ts:497`）**没接服务器** |
| 进度条 | 只有 `{completed}/{total}` 文字（`HippocampusTaskSection.tsx:164`） | **没有分段条**、**没有权重** |
| 执行方 | 本地 `Task.agentId`（`:491`）／`assignee`（`:486`） | **没有「人」这个取值**；没接服务器 |
| 指派给用户 | 无 | 要新增 `assignTask` ＋ UI ＋ 状态回流（人回报走同一条 `report`） |
| 变更历史 | `TaskDetailTab` 有 `'history'` 页签 | 该页签**没有真实数据源**（❶ 没有 `history`） |
| 报告 | 无 | 要新增 15m／1h／4h 报告视图 ＋ 区间对比 |

### 5.3 移动端客户端 `shadow-mobile`（Flutter/Dart）

| 文件 | 改什么 | 量级 |
|---|---|---|
| `lib/services/encephalon/encephalon_client.dart:2309-2432` | 加 `dispatchTask`／`reportTask`／`assignTask`／`getTaskTree`／`getTaskProgress`／`getTaskReports`（**同一组端点**，与桌面端一字不差的路径） | ~130 行 |
| `lib/screens/task_board_screen.dart:31/42/63/214/284` | `TaskInfo` 加 assignee／weight／parentId／steps／progress／blocked／history；`boardColumnOf` 扩（`Blocked` 列）；**「任务进行中」**呈现 ＋ **执行方徽标** ＋ **分段进度条** ＋ 树形展开 | ~320 行 |
| `lib/widgets/task_detail_dialog.dart:10` | 树／变更历史／讨论 | ~180 行 |
| `lib/widgets/task_edit_dialog.dart:18` | **执行方选择器**（人／叶区／agent）＋ 只读显示权重 | ~140 行 |
| `lib/l10n/app_{zh,en}.arb` ＋ `lib/generated/l10n/*` | 新文案（六态、执行方、树、报告、讨论、等待回复） | ~120 行 |
| 新增 `test/unit/task_contract_test.dart`、扩 `test/widget/task_board_screen_test.dart` | 权重向量 V1-V6 ＋ 六态映射 ＋ 分段条 ＋ 指派／回报调用 | ~280 行 |

**移动端合计：~1170 行，7 个文件（含 1 个新增）。**

**移动端今天缺的那几格（点名）**：

| 契约要素 | 移动端今天在哪 | 缺什么 |
|---|---|---|
| 「任务进行中」 | `task_board_screen.dart:63` `boardColumnOf` 有 `in-progress` 列 | **那一列恒空**（§2.4c）＋ 没有「谁在做」 |
| 任务树 | 无 | 要新增（`steps`／`parentId` 渲染） |
| 进度条 | 无 | 要新增分段条 |
| 执行方 | 无 | 要新增徽标 ＋ 指派给用户 |
| 指派给用户 | 无 | `task_edit_dialog.dart` 要加「挂给我」 |
| 状态回流 | 拖拽改状态（`:458`） | 改口径：完成**必须**走 `report`（执行方回报） |
| 变更历史／讨论 | `task_detail_dialog.dart` 有详情弹窗 | 无历史、无讨论 |

### 5.4 两端共同约定（⚠️ 写死，避免平行接口）

1. **同一组 HTTP 端点**（§4.8）⇒ 两端**不新增**端点族，只扩参数。
2. **同一套字面量**：状态六态 ＋ 执行方三 kind ＋ 优先级四档 ⇒ 两端**各自**有一份映射表（桌面 `lib/encephalonTasks.ts`、移动 `lib/screens/task_board_screen.dart`）⇒ ⚠️ 两处**必须同步改**，且**都要有对照判据**（桌面已有 `src/lib/__tests__/prefrontalClientTaskMapping.test.ts` 这类先例）。
3. **同一套权重算法**：两端**不各算一份** ⇒ 进度**由服务端算**（§4.8 的 `/{id}/progress`）⇒ 两端只渲染 ⇒ ⇒ 杜绝「两端显示不同百分比」。
4. **同一份真相源**：❶ ⇒ 两端都**不**再维护本地任务台账（桌面 `taskBoardStore.ts` 那份要么并入、要么降级为「本地草稿」）。

---

## 6. 落地顺序（先落哪一刀能贯通一条最小链路）

> 判据：**每一刀结束时，都能在真机上看到「用户说一句 ⇒ 任务建出来 ⇒ 有人在做 ⇒ 做完了 ⇒ 再问还是它 ⇒ 已完成」这条完整链路**。

| 序 | 刀 | 落点 | 贯通到哪 | 前置 |
|---|---|---|---|---|
| **D0** | **❶ 扩字段 ＋ 快照迁移 ＋ 端点就位** | 脑仓 `lobes/task_store.rs` ＋ `api/tasks_admin.rs` | 只有数据层：六态 ＋ 执行方 ＋ 权重 ＋ 树 ＋ 历史 ＋ 三个新端点（`dispatch/report/assign`）＋ 进度端点 | 无 |
| **D1** | **最小闭环：前额叶派单 → 执行方回报 → 完成**（C-2/C-4） | 脑仓 `lobes/mod.rs`（`PrefrontalLobe` 的 `dispatch_task`／`report_task`）＋ 执行方**用脑仓内嵌枕叶**（`lobes/mod.rs:1734` 那条 native lobe） | 「颞叶确认 → 前额叶派单 → 枕叶做 → 回报 → `Completed`」**一条链贯通**；客户端只读 | D0 |
| **D2** | **C-3「再问＝任务进行中」** | 脑仓 `lobes/mod.rs:3959` `query_tasks` ＋ 会话↔任务绑定 | 用户再问 ⇒ 回「**任务进行中**（谁在做）」，**不重建一遍** | D1 |
| **D3** | **人机共用执行方**（C-5/C-6） | 脑仓 `assign` ＋ 回报端点 ＋ 桌面 `EncephalonTaskSection.tsx`／移动 `task_board_screen.dart` 的指派 UI ＋ 人回报回流 | 「挂给用户」跑通：人点「我做完了」与枕叶回报**同一条端点** | D1 |
| **D4** | **任务树 ＋ 权重进度 ＋ 两端呈现**（C-7） | 脑仓 `steps`／`weight` ＋ `/{id}/tree`／`/{id}/progress` ＋ **桌面** `TaskBoardPage.tsx`／`EncephalonTaskSection.tsx`／`TaskDetailDialog.tsx` ＋ **移动** `task_board_screen.dart`／`task_detail_dialog.dart` | 两端都能看见树 ＋ 分段进度条 | D1（＋ D0 的权重字段） |
| **D5** | **变更历史 ＋ 讨论 ＋ 定时报告**（dsh 那一档） | 脑仓 `history` ＋ 前额叶 `reminder_pool`（**复用现有周期**）＋ 两端报告视图 | 15m／1h／4h 报告 ＋ 区间对比 ＋ 停滞提醒 | D4 |
| **D6** | **收敛：①退役 ❸❹、❷ 降级、桌面本地板并流** | 前额叶 `server/handlers.rs`／`routes.rs`；桌面 `taskBoardStore.ts`／`HippocampusTaskSection.tsx` | 「**只有一套**」在**结构上**成立（不是靠约定） | D3＋D4 |
| **D7** | **独立颞叶仓真分类 ＋ 澄清回合**；**独立枕叶仓接任务** | `temporal/src/dialog/intent.rs`；`occipital/src/main.rs` ＋ 新增 `task_reporter.rs` | 独立仓形态也走同一套（今天脑仓内嵌的那条先通） | D1 |

> **一句话**：
> **D0 → D1 → D2** 三刀就能贯通「颞叶确认 → 前额叶派单 → 枕叶执行 → 回报完成 → 再问是『任务进行中』」这一条最小链路（C-1/C-2/C-3/C-4）；**D3/D4** 把「人机共用」与「任务树＋权重进度」接上（C-5/C-6/C-7）；**D5/D6/D7** 是收口与铺开。
> ⚠️ **D1 建议用脑仓内嵌枕叶**（`lobes/mod.rs:1734`）而不是独立枕叶仓 ⇒ 因为独立枕叶今天**连任务面都没有**（§2.3），先接它会把 D1 拖成两条刀。

---

## 7. 风险清单（含堵法）

### R1 「用户手动改状态」与「agent 回报状态」冲突

- **现象**：今天桌面／移动都能手点完成（移动 `task_board_screen.dart:458`）；一旦 agent 也在回报，两个写者抢同一格 ⇒ 后写覆盖先写 ⇒ **用户看到的完成可能是假的**。
- **堵法**：
  1. **单一写入口**：状态只接受 `report` 端点的写入（执行方回报，人／agent／叶区同一条）；`update` 端点**收窄**到 title／priority／due_time（§5.1.1）。
  2. **冲突靠 `history` 判**：每一次状态变更带 `actor`（§4.2）⇒ 冲突时**保留两条记录**（谁在什么时候改的）⇒ 界面显示「**由用户标记完成**」而不是二选一覆盖。
  3. **终态单向**：`Completed`／`Cancelled` 是单向的（今天 `lobes/task_store.rs` 的 `confirm_task` 已经有这个约束：非 `Pending` 拒绝确认）⇒ 扩展到「完成不被自动改回进行中」。
  4. **迁移期不许假装**：今天那种手点完成 ⇒ **如实标出 actor=user**，不伪装成执行方回报。

### R2 任务树权重被 agent 乱写

- **现象**：权重直接决定进度百分比（§4.4）⇒ agent 若能自由写 `weight`，就能把「1% 的活」报成「99% 的活」。
- **堵法**：
  1. **权重不是执行方字段**：`weight` 只由**大脑／前额叶**写（它派单时决定这件事占多少），**执行方回报端点 `report` 不接受 `weight` 字段**（§4.2 的写入纪律）⇒ 回报里带了 `weight` ⇒ **明确报错**（不是静默忽略）。
  2. **客户端不可写**：`/{id}/update` 白名单不含 `weight`（§5.1.1）。
  3. **上下界**：`weight ∈ [1, 100]`；超出 ⇒ 报错（不许静默夹到边界）。
  4. **改权重要留痕**：每次 `weight` 变更写 `history` 一行（actor ＝ 谁改的）。
  5. **子任务权重和 ≤ 父任务权重**：防止把一个父任务拆成总权重 100 的子任务（进度虚高）。
- **残余风险**：大脑自己乱写 ⇒ 需要一条闸钉「执行方回报不得携带权重」。

### R3 挂给用户的任务超时无人响应

- **现象**：`assignee.kind = "user"` ⇒ 任务在等人 ⇒ 人不在 ⇒ 永远 `InProgress` ⇒ 进度条卡死 ＋ 「任务进行中」变成一句假话。
- **堵法**：
  1. **两档超时，各有明确去处**：
     - **软超时**（默认 24h）⇒ 状态**不变**，但 `blocked_by` 记一条「等待用户响应」⇒ 进度条上「**被阻塞**」段吃它（§4.4 的分段条有阻塞段 ⇒ 这一格终于有用）。
     - **硬超时**（默认 72h）⇒ 由**前额叶**（不是用户）把任务转 `Blocked` ＋ 记 `history`（actor=prefrontal，note 写明「用户 72 小时未响应」）⇒ **不许自动取消**（取消是人的决定）。
  2. **提醒幂等**：同一「任务号＋超时档」只提醒一次（沿用前额叶 `reminder_pool` 那套「槽位键落盘」的做法，`prefrontal/src/reminder_pool/state.rs:43` `PoolState::key`）⇒ 重启不重响。
  3. **可转派**：阻塞的人任务**可以被前额叶改派回 agent**（`assign` 端点改 `assignee`）⇒ 人的沉默不会让事情永久停住。
  4. **如实**：超时**不**改写成「完成」也不改写成「取消」⇒ 只标阻塞。

### R4 定时报告与实时进度重复

- **现象**：一边是实时进度条（树算出来的），一边是 15m／1h／4h 报告 ⇒ 同一个事实说两遍 ⇒ 用户看到「进度 60%」＋「报告说 40%」⇒ **失败长得像成功**（数字打架）。
- **堵法**：
  1. **报告是派生读数，不是第二份真相**：报告里的进度**必须由同一个 `progress` 函数现算**（§4.4）⇒ ⇒ 报告与进度条**不可能打架**（同一算法、同一时刻）。
  2. **报告只讲「变化」**：报告只写窗口内**发生了什么**（谁完成了、谁阻塞了、进度从 X 到 Y）⇒ **不重复**当前进度。
  3. **单一周期**：报告由前额叶**现有**的周期轮询器生成（`prefrontal/src/reminder_pool/mod.rs:1-40`，自适应 60s／3600s）⇒ **不许另起第二个定时器**（与在飞事项约定一致）⇒ 不产生两个互相打架的刷新源。
  4. **区间可对比**：报告带 `window` ＋ `from/to` ⇒ 两份报告能对齐成一张时间线。

### R5 海马体 upsert 抹掉任务树（今天就有这颗雷）

- **现象**：`hippocampus-server/src/handlers.rs:2087-2112` 的 `upsert_task` 是**整体覆盖**，`steps: req.steps.unwrap_or_default()` ⇒ 任何一次不带 `steps` 的写 ⇒ **任务树被抹成空**。
- **堵法**：
  1. 契约树**落 ❶**（§4.7）⇒ ❷ 不承载树 ⇒ 这颗雷**踩不到**。
  2. ❷ 若要保留 `steps` ⇒ upsert 必须改成**读-改-写合并**（缺字段＝保留原值），并配一条判据。

### R6 两端客户端落成两套平行接口

- **现象**：桌面端已经有 `/hippocampus/api/tasks`（`prefrontalClient.ts:682`）与 `/api/encephalon/tasks`（`encephalonClient.ts:3069`）**两个族**；移动端曾经也走过前额叶方言（今天已切，§3.2 ❶）⇒ ⇒ 再扩一轮很容易**再加一族**。
- **堵法**：
  1. **只扩 §4.8 那组端点**（`/api/encephalon/tasks*`）⇒ 两端打同一族。
  2. 桌面端 `HippocampusTaskSection` **降级**为「执行回执」并逐步并入 ❶ ⇒ 消掉 `/hippocampus/api/tasks` 族。
  3. **对照判据**：跨端契约 fixture（脑仓已有 `shadow/fixtures/a2ui/tasks_surface.json` 这类先例，见 `encephalon/src/a2a/a2ui_i18n.rs:32`）⇒ 两端各自的映射表都要有判据钉住。

### R7 四套存储继续漂

- **现象**：❶❷❸❹ 今天并存（§3.1）⇒ 不收敛的话「只有一套」只是口号。
- **堵法**：D6 刀**显式退役** ❸（`prefrontal/src/server/handlers.rs:1124` ＋ `routes.rs:110-111`）⇒ ❹ 标为协议态不对外 ⇒ ❷ 降级为回执面 ⇒ 并加一条闸：**新增任务存储必须登记在这张表里**（与家族里「清单不许过期」那族闸同源）。

### R8 「再问」答非所问（意图漂移）

- **现象**：C-3 要求「用户再问 ⇒ 任务进行中」；今天「再问」靠意图分类落到 `task_query`（`lobes/intent.rs:570`）⇒ 分类器是采样⇒会漂⇒ 可能落进聊天 ⇒ 答非所问。
- **堵法**：
  1. **会话↔任务绑定**（§6 的 D2）⇒ 只要这个会话里有**未完成**任务 ⇒ 「再问」**先查任务**、再决定要不要问模型 ⇒ 意图分类**不再是唯一入口**。
  2. **查得到就说查得到**：有任务 ⇒ 回「**任务进行中**（执行方 ＋ 权重进度）」；没有 ⇒ 回「**当前没有任务**」⇒ ⇒ 「任务不存在」与「任务进行中」**分得开**（C-3 的另一半）。
  3. **不重建**：再问**不许**触发 `create_task` ⇒ 加判据：同一会话已有未完成任务时，`TaskCreate` 意图**不许**新建 ⇒ 改成「改那条」。

### R9 迁移期老数据与新字面量打架

- **现象**：❶ 的快照是 v1（`SNAPSHOT_VERSION = 1`）⇒ 新代码读老快照会炸或静默丢字段。
- **堵法**：**显式版本迁移**：v1 → v2 读时迁移（§4.2）＋ 认不得的版本**明确报错、不静默当空库**（今天 `with_persistence` 已经有这个纪律：`UnknownVersion` ⇒ 落盘关掉、内存模式、报 error）⇒ **沿用同一纪律**，不新造。

---

## 8. 未测到 / 未读到（如实记）

| 面 | 状态 | 缺什么数据 / 怎么补 |
|---|---|---|
| **真机端到端**（说一句 ⇒ 派单 ⇒ 执行 ⇒ 回报 ⇒ 再问） | **未测到** | 本刀零产品代码改动 ⇒ 没有可测的新面。补测条件＝D1 落地 ＋ 脑仓起真机 ＋ 装机 |
| **枕叶作为独立仓接任务** | **未测到** | 枕叶今天的 A2A 入口形状未实读（只读了 `main.rs` 与 `hippocampus_client.rs`）；补测＝实读 `occipital` 的 A2A 注册与 `synapse::lobe` 的 `LobeApp` 接线 |
| **前额叶仓独立进程的 `/api/tasks` 被谁消费** | **未读到** | 移动端**已弃用**（§3.2 ❶）⇒ 桌面端？未见调用。补测＝全家族扫 `/api/tasks` 的调用方 |
| **❷ 的 `steps` 今天有没有真实数据** | **未读到** | `InMemoryTaskBackend` 是进程内存 ⇒ 无历史数据可查。补测＝起脑仓看 `GET /hippocampus/api/tasks` 有没有 `steps` 非空的行 |
| **脑仓内嵌枕叶能否接一单「任务」** | **未测到** | `dispatch_to_skill` 是**按 skill 找叶区**⇒ 枕叶今天只有两个 skill（`face_recognition`／`image_understanding`）⇒ 「接一单任务」这个 skill 还不存在。补测＝D1 加第三个技能后实测 |
| **用户在同一会话里「再问」的意图命中率** | **未测到** | 分类器漂移率需要采样。补测＝对着活脑面重复采样 |
| **DSH 插件（`@deepseek-ai/dsh-timeline` 0.3.0-rc4）内部实现** | **未读到（本刀未联网）** | 本刀只按用户转述的官方描述要点对齐。补测＝读该包源码／官方文档，核对「权重」与「分段」的确切算法 |
| **两端真机渲染**（分段条／树／执行方徽标） | **未测到** | 本刀只出契约，无实现。补测＝D4 落地后两端各跑一遍真机 |

---

## 9. 与在飞面的关系

| 在飞面 | 与本件的关系 |
|---|---|
| 会话 `mvs_20ca0bd27d504beeae6dd53b5f94f212`（「对话里建的任务为何在看板看不到」） | **不重复取证**。本件给的是**口径**：真相源＝❶（脑仓颞叶 TaskStore）⇒ 两端看板都读它 ⇒ 那把刀问的「任务在哪看」答案是 ❶。本件 §3.3 |
| 会话 `mvs_65591fbe9b84471ba9c9f0b980291953`（客户端建任务补 reminder 字段） | 那刀补的是**建任务请求体带提醒字段**（两端各一处）；本件的建任务请求**要加 assignee／weight／parent 等字段** ⇒ ⇒ **D0 落地时要与那刀对齐字段名与格式**，别让两刀各写一份形状 |
| 前额叶「定时轮询任务池」事项 | 本件 §4.6 的报告生成**必须复用**那个既有周期（`prefrontal/src/reminder_pool/mod.rs:1-40`）⇒ **不许另起第二个定时器**；且报告只讲「变化」，实时进度条只讲「当前」⇒ R4 |
| 「主动消息」投递面 | 与本件**不冲突**：本件是任务体系的树／进度／报告，不改投递通道 |

---

*本件由 2026-12-23 的只读取证刀产出：除本文件外，**零产品代码改动、零分支改动、零推远端**。*
