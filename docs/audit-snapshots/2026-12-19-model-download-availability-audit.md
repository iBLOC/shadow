# 两端模型下载功能可用性核查（桌面端 / 移动端 / neuron）

> 核查对象：shadow 桌面端（React/Tauri 2）、shadow 移动端（Flutter）、neuron（下载服务端）
> 核查时点：2026-12-19
> 基线提交：shadow master `3d6f770d` ｜ neuron `origin/main 522eb98`
> 口径：**只诊断与给建议 —— 不落代码、不合线、不推远端**
> 落笔位置：工作树 `C:\Projects\iBLOC\shadow\.worktrees\audit-model-download-20261219` ／ 分支 `docs/audit-model-download-20261219` ／ 提交 `cbefc653` → `43b5202a` → `8cc5bc88`（3 个提交，**未合 master、未推远端**；主检出仍在 master `3d6f770d`，跟踪面干净，只剩那 5 个既有未跟踪文件）
> ⚠️ **行号会随代码漂** ⇒ 复核请按**函数名／文件名**定位。shadow 侧行号以 master `3d6f770d` 为准；neuron 侧以 `522eb98` 为准（neuron 主检出另有他人在飞改动，落在 `catalog.rs`／`handlers.rs`／`resumable.rs` 的**测试段**与 `catalog.rs` 的一个新增方法，本报告引用的**生产行号**不受影响）。

## ❶ 判定总表

| 格 | 桌面端 | 移动端 |
|---|---|---|
| ❶ 下载任务管理页 | **不可用** | **半可用** |
| ❷ 下载进度 | **半可用** | **半可用** |
| ❸ 断点续传 | **半可用**（服务端能用；客户端间接可用） | **半可用**（同） |
| ❹ 局域网传递模型 | **不可用（未实现）** | **不可用（未实现）** |

**一句话**：**下载本身两端都能发起、都能看见字节数；「任务管理」与「断点续传」这两格的真实短板都不在 neuron，而在客户端；局域网传模型是零实现。**

⚠️ **master 现状与在途两刀严格分开**（见 ❾）：在途刀 A 会把桌面端 ❶ 从「不可用」抬到「半可用」，但**尚未提交、尚未过闸**，本表按 master 现状写。

---

## ❷ ❶ 下载任务管理页

### 2.1 桌面端 —— **不可用**

**（a）没有独立任务管理页，也没有历史任务页。**

- 路由：`shadow-desktop/src/App.tsx:164` → `/models` → `LocalModelsPage`；`App.tsx:169` → `/models/download` → `<Navigate to="/models" replace />` ⇒ ⇒ **旧的「模型下载」页已撤**，`/models/download` 现在只是重定向。
- 导航可达：`shadow-desktop/src/navigation/nav.g.ts:83` → `{ id: "models", route: "/models" }`。
- `/tasks`（`App.tsx:154` → `TaskBoardPage`）**不是**下载任务页：`TaskBoardPage.tsx:35` 用的是 `useTaskBoardStore`，`:109` 标题取 `tasks.title`，列是 backlog／todo／in-progress／review／done ⇒ ⇒ 工作流看板，与模型下载无关。
- Tauri 侧零命中：`grep 'models/pull|pull_jobs|download_task|models/download'` 在 `shadow-desktop/src-tauri/src` **零命中**。

**（b）任务行只有一处渲染，且刷新页面后整张表是空的 —— 这是桌面端这一格判「不可用」的决定性一条。**

- 渲染点：`shadow-desktop/src/pages/LocalModelsPage.tsx:286-289`（`activeJobs` 过滤）＋ `:341-343`（`<PullJobRow>`）；`PullJobRow` 定义在 `shadow-desktop/src/components/models/NeuronCatalogCard.tsx:42`。全仓 `PullJobRow` 的引用只有 `LocalModelsPage.tsx:25`（import）与 `:342`（使用）两处。
- ⚠️ **master 的 `init()` 不拉任务表**：`shadow-desktop/src/stores/modelDownloadStore.ts:164`（`init: async () => {`）→ `:170` 只有 `await get().refresh();`（拉可得面／支持面／目录面）**⇒ 任务表 `jobs` 恒为 `{}`**。`refreshJobsInto` 只在两处被调：`:117` 起的函数体本身，调用点只有 `:209`（`startDownload` 里点完立刻刷）＋ `:211`（轮询表）。
  ⇒ ⇒ **刷新页面／重开 App ⇒ 在跑的任务、失败的任务，一个都不露**；轮询表也不起（只有 `startDownload` 才起表）⇒ ⇒ 连「下载到哪儿了」都无从看起。
  ⇒ ⇒ 只有「本次会话里亲手点过下载」这一条路径下，任务行才存在。
- **任务行字段**（`NeuronCatalogCard.tsx`）：
  - 标题：`:74` `{engine}/{reference}` ＋ `:75` `· {current_file}`；
  - 状态徽章：`:77-85`（failed／completed／cancelled 三枚，其余**裸显状态词**）；
  - 进度条：`:87` `{active && pct != null && <Progress value={pct} />}`；
  - 字节行：`:91` `bytes_downloaded` ＋ `:92` `/ total_bytes` ＋ `· {pct}%`；
  - 取消按钮：`:94-103`（只对 `active`，调用 `:60` 的 `pullCancel`）；
  - 失败分型：`:106` `kindLabel`；服务端原话：`:107-110` `job.error`。
  ⇒ ⇒ **没有「重试」按钮**，也没有「续传状态」这一格。

**（c）服务端其实已经把「任务管理页」的数据备好了 —— 客户端没接。**

- `neuron/src/models/puller.rs:572-575` 的注释逐字写着：`list_all()` 是「Used by `GET /v1/models/pull` (without a job id) to render **the manager's task list** — both active downloads and recent completed / failed ones.」⇒ ⇒ **服务端已经供「在跑 ＋ 最近完成／失败」全量任务**（出仓：`neuron/src/models/handlers.rs:678` 的 `list_pull_jobs`，任务面只有一份 `job_json`，列表与详情共用 ⇒ ⇒ 两处不可能漂）。
- ⚠️ 但这份历史是**内存里**的：`puller.rs:56` `jobs: Arc<Mutex<HashMap<JobId, DownloadJob>>>` ⇒ ⇒ **neuron 一重启，历史蒸发**（落盘的 `neuron/src/models/jobs_store.rs` 只存**未完成**任务用于续跑）。
  ⇒ ⇒ 「历史任务页」即便客户端做了，也只是**本次大脑进程内**的历史 —— 要真历史，服务端得把终态任务也落盘。

### 2.2 移动端 —— **半可用**

- 也没有独立任务页：`shadow-mobile/lib/router/app_router.dart:274-277` → `/models` → `ModelManagementScreen`；`:337` 把 `/manage/models` 重定向到 `/models`。`surface.modelDownload`（`shadow-mobile/lib/navigation/nav.g.dart:149`）**只是标签映射，没有对应导航项** ⇒ ⇒ 没有第二个「模型下载」入口。
- 页面只有两段：`shadow-mobile/lib/screens/model_management_screen.dart:236` `downloading = pull.activeJobs`（→ `:277-287` 「下载中」段）＋ `:239-241` `downloaded`（→ `:289-300` 「已下载」段）。**没有历史任务段。**
- **比桌面端强的一格**：移动端进页会拉任务表 —— `shadow-mobile/lib/providers/neuron_pull_provider.dart:155` `_client.neuronPullJobs()`（与目录面并发拉）＋ `:163` `_syncPolling()` ⇒ ⇒ **重开页面能接上在跑任务**。
- **失败任务在移动端任何地方都不露**：`neuron_pull_provider.dart:105-113` 的 `jobFor()` 只回 `j.isActive`（`:107`）⇒ ⇒ 下载抽屉里那两枚本该给用户看的东西**不可达**：
  - 「失败」芯片：`shadow-mobile/lib/widgets/models/neuron_download_sheet.dart:659`（`if (j.isFailed)`）—— `j` 来自 `:455` `pull.jobFor(e)`；
  - 「重试」按钮：`neuron_download_sheet.dart:700-708`（`TextButton(onPressed: onDownload, child: Text(retryLabel))`）—— 同样在 `isFailed` 分支里。
  ⇒ ⇒ **代码写了，用户点不到。** 服务端的 `failure_kind` 分型（移动端 `neuron_download_sheet.dart:459` 的 `_failureLabel(l10n, pull.jobFor(e))`）同样因此空转。
- ⚠️ 两端都解析了 `retryable` 却**一处没消费**（桌面 `shadow-desktop/src/lib/encephalonClient.ts:1364`；移动 `shadow-mobile/lib/services/encephalon/encephalon_client.dart:4135`／`:4175`）⇒ ⇒ 契约要求的「按 `retryable` 给重试按钮」两端都没兑现（详见 ❹）。

---

## ❸ ❷ 下载进度

### 3.1 桌面端 —— **半可用**

**一把尺子（真的只有一把）。**

- 实现：`shadow-desktop/src/lib/pullPercent.ts:22-28` —— 服务端 `percent` 优先 → 否则 `bytes_downloaded / total_bytes` → 否则 `undefined`（**算不出就不画条**，不拿字节冒充百分比）。
- 闸：`shadow-desktop/src/lib/__tests__/pullPercent.shared.test.ts:69-95`（❶ 除实现处无内联公式 ❷ 凡调用者必须从 `lib/pullPercent` import ❸ 实现只有一处 ❹ 尺子不是空转）。
- **实跑读数**：`npx vitest run src/lib/__tests__/pullPercent.shared.test.ts src/components/models/__tests__/neuronPullPercent.test.ts` → **2 文件 8 条全过，EXIT=0**。
- ⚠️ `pullPercent.ts:13` 的注释说「桌面端**三处**渲染任务行」是**陈旧的**：master 上 `pullPercent(` 的**生产消费方只有一处**（`NeuronCatalogCard.tsx:52`）⇒ ⇒ 注释与现实已经漂了。

**`verifying` 档在 master 的客户端看不见（两端都看不见）。**

- 服务端状态词表：`neuron/src/models/job.rs:201`（`(JobStatus::Verifying, "\"verifying\"")`）＋ `neuron/src/models/puller.rs:349`（`DownloadPhase::Verifying => JobStatus::Verifying`）⇒ ⇒ 校验期间任务状态**就是** `verifying`；`job.rs:167-170` 的 `is_terminal()` 也明确把 `Verifying` 算作**非终态**。
- 桌面端：`NeuronCatalogCard.tsx:51` `const active = job.status === 'pending' || job.status === 'in_progress';`（**没有 verifying**）⇒ ⇒ **校验期进度条藏起来**；`LocalModelsPage.tsx:286-289` 的 `activeJobs` 同样没有 verifying ⇒ ⇒ **校验期整行消失**。
- 更糟：`shadow-desktop/src/stores/modelDownloadStore.ts:146-148` 的 `anyActive` 也只有 pending／in_progress ⇒ ⇒ **校验期轮询停表** ⇒ ⇒ 「完成」那一拍永远采不到 ⇒ ⇒ 连带 **ASR 自动注册**（`:126-137`：只挑「这一拍刚跑完且成功」的任务）跑不到 ⇒ ⇒ 「下载完了却转写不了」。

**服务端字段缺 `percent` 时桌面端的表现。**

- 服务端确实会给 `percent`：`neuron/src/models/handlers.rs:433-435`（`bytes_downloaded`／`total_bytes`／`percent`）；算不出时是 `null`（`neuron/src/models/job.rs:113-121`，分母＝**计划总量** `total_bytes`，为 0 或缺 ⇒ `None`）。
- 缺 `percent` ⇒ 桌面端退到 `bytes/total`；若 `total_bytes` 也缺 ⇒ `pullPercent` 返回 `undefined` ⇒ ⇒ **进度条不画**（`NeuronCatalogCard.tsx:87` 的 `pct != null` 守住）⇒ ⇒ **但字节文本照画**（`:91-92` 只显示「已收 X 字节」）⇒ ⇒ 表现＝「有数字没条」，**不出现假百分比**。这一格是对的。

### 3.2 移动端 —— **半可用**

**三处百分比算法（不是一把尺），且一处都没有闸。**

1. `shadow-mobile/lib/services/encephalon/encephalon_client.dart:4182-4188` `progressPercent`（服务端 `percent` 优先 → 否则 `bytes/total` → 否则 null）—— 用于通知文案（`shadow-mobile/lib/providers/neuron_pull_provider.dart:217`）与抽屉文字（`neuron_download_sheet.dart:647`）。
2. `shadow-mobile/lib/screens/model_management_screen.dart:344-348` ＋ `:392` —— **进度条**用**内联** `bytesDownloaded / totalBytes`，**不看服务端 `percent`**。
3. `shadow-mobile/lib/widgets/models/neuron_download_sheet.dart:613-617` —— **进度条**同样内联。

- ⚠️ **当前数值是一致的**（服务端 `percent` 的分母也是 `total_bytes`，`neuron/src/models/job.rs:113-121`）⇒ ⇒ 今天看不出分歧；真正的风险是**没有共享闸**：桌面端那把尺被 `pullPercent.shared.test.ts` 钉着，移动端这三处**一处都没钉** ⇒ ⇒ 服务端一旦改口径，移动端会静悄悄漂。

**`verifying` 档在移动端也不可见。**

- `shadow-mobile/lib/services/encephalon/encephalon_client.dart:4197` `bool get isActive => status == 'pending' || status == 'in_progress';` ⇒ ⇒ **校验期「下载中」整段少一行**；`shadow-mobile/lib/providers/neuron_pull_provider.dart:245` 的 `anyActive` 用同一个 `isActive` ⇒ ⇒ **校验期轮询停表** ⇒ ⇒ 与桌面端同一个病。

**服务端字段缺 `percent` 时移动端的表现。**

- 文字：`neuron_download_sheet.dart:647` `j.percentLabel ?? downloadingLabel` ⇒ ⇒ **算不出就退成「下载中」，不显示假百分比**（这一格对）。
- 但 `/models` 页的**条**会退成**不定长动画**（`model_management_screen.dart:345-348` 的 `progress` 为 null ⇒ `LinearProgressIndicator(value: null)`）⇒ ⇒ 「一个转圈的条 ＋ 一行字节数」。

---

## ❹ ❸ 断点续传

### 4.1 neuron 侧 —— **能用**（能力边界清楚）

| 能力 | 有没有 | 落点（neuron） |
|---|---|---|
| HTTP Range 续传 | ✅ | `src/models/resumable.rs:106`（从 `.part` 播种游标）＋ `:136`（`Range: bytes=<offset>-`） |
| 三种合法响应形状 | ✅ | `resumable.rs:168`（206 追加／200+Content-Range 追加／200 无 Content-Range ⇒ 从头重来） |
| 断点记录存哪 | ✅ **两处** | **字节级**在盘上 `<最终名>.part`（`resumable.rs:56` `PART_SUFFIX`／`:59` `part_path_for`；走完改名 `:271`）｜**任务级**在模型库根的 `.pull-jobs.json`（`src/models/jobs_store.rs:72` `default_path`），**只存未完成任务** |
| 跨进程续跑 | ✅ | `src/models/puller.rs:509` `resume_pending()` ＋ `src/server/state.rs:1293`（大脑启动时调） |
| 整文件跳过 | ✅ | `src/models/plan.rs:425`（`let mut skip = true`）＋ `:441`（校验不过 ⇒ `skip = false`）＋ `:446` |
| sha256 校验 | ✅ | `plan.rs:182` `verify_sha256`／`:204` `sha256_file_off_runtime`（摘要挪到 `spawn_blocking`） |
| 同一次任务内的重试 | ✅ | `resumable.rs:124`（`MAX_TOTAL_ATTEMPTS = 100`，`:131` 指数退避）＋ `:158`（5xx／429 退避重试，4xx 直接失败） |
| 失败/取消保留半成品 | ✅ | `puller.rs:582-586`（取消也留 `.part` 给下一次 pull 续）＋ 测试 `puller.rs:959-988` |
| 独立分片／多连接 | ❌ | 只有**一个** Range 游标，**没有**分片调度 |

⇒ ⇒ **服务端这一格是完整的**：字节级 ＋ 任务级 ＋ 跨进程 ＋ 整文件跳过 ＋ 校验 ＋ 失败续跑。

### 4.2 客户端侧 —— **间接可用，没接**（缺口在这一侧）

- **两端客户端都没有任何 Range／断点逻辑**，只调三个接口：
  - 桌面端：`shadow-desktop/src/lib/encephalonClient.ts:3388`（`pull`＝POST）／`:3410`（`pullJobs`＝GET）／`:3414`（`pullCancel`＝DELETE）；
  - 移动端：`shadow-mobile/lib/services/encephalon/encephalon_client.dart:2674`（`neuronPull`）／`:2704`（`neuronPullJobs`）／`:2721`（cancel）。
  ⇒ ⇒ **断点续传 100% 由服务端承担**（这正符合事项约定「客户端不许自己实现下载器」）。
- **重试＝重发一次 `POST /v1/models/pull`**：桌面端 `shadow-desktop/src/pages/LocalModelsPage.tsx:203`（模型行上的下载按钮）→ `:290-296` `doDownload` → `shadow-desktop/src/stores/modelDownloadStore.ts:197` `startDownload` ⇒ ⇒ 服务端重新规划时命中 `plan.rs:425-446` 跳过整文件 ＋ `resumable.rs:106` 从 `.part` 接着下。
  ⚠️ 但**失败任务行上没有重试按钮**（`NeuronCatalogCard.tsx:42-111` 只有取消）⇒ ⇒ 用户要重试得自己回到模型行再点一次下载 ⇒ ⇒ **「续传」在界面上没有一等公民位**。
  ⚠️ 移动端那枚「重试」按钮**存在但不可达**（见 2.2）⇒ ⇒ 两端在「失败→重试→接着下」这条用户路径上：**桌面端是「找得到但绕」，移动端是「有但点不到」**。
- 服务端契约明确要求客户端给重试按钮：`neuron/src/models/job.rs:171-175` —— 「失败可以重试吗 —— 断点续传在那 ⇒ ⇒ 失败**可重试**（重试接着下，不是从头再来）⇒ ⇒ **客户端据此给「重试」按钮而不是「从头下载」**」⇒ ⇒ **两端都没兑现这一条**。
- ⚠️ 「杀掉 App 再打开，下载自己继续」这一格也是**服务端**兜的（`server/state.rs:1293`），不是客户端能力；移动端的前台服务保活（`neuron_pull_provider.dart:206-240`）是加法不是替代。

### 4.3 结论

**断点续传＝「服务端能用，客户端半可用」。缺口明确在客户端侧**：两端都缺「续传状态」这一格（多少字节已落盘、还剩多少、能不能续）与「失败→重试」这条一等公民路径。**neuron 侧不需要再补。**

---

## ❺ ❹ 局域网传递模型 —— **不可用（两端都未实现）**

**代码里不存在这个能力。** 逐条证据：

- **neuron 侧零命中**：`grep '/lan|lan_models|lan/'` 在 `neuron/src` 全树 **零命中**；`neuron/src/server/mod.rs:71-125` 的模型路由只有 `/v1/models` 那一族（`/v1/models`、`/supported`、`/available`、`/download`、`/sources`、`/pull`、`/pull/{job_id}`、`/removal`、`/delete`、`/{engine}/{id}`）⇒ ⇒ **没有清单面、没有字节面**。
- **neuron 的下载源只有三个公网源**：`neuron/src/models/source.rs:389-433` —— `huggingface`／`hf-mirror`／`modelscope` ⇒ ⇒ **没有对端源、没有本地目录源**。
- `GET /v1/models/{engine}/{id}` 只回元数据与文件名清单，**不回字节**。
- **桌面端**：局域网发现那一族**已被删除**（`shadow-desktop/src/__tests__/lanDiscoveryRemoved.test.ts:54-92`：mdns 只剩「共鸣」浏览路径，brain 自报已删）⇒ ⇒ 现在桌面端只剩「局域网大脑共享**推理**」（`shadow-desktop/src/i18n/zh-CN.json:842-906`：白名单设备、扫描局域网、向对端提问）⇒ ⇒ **推的是推理请求，不是模型字节**。
- **移动端**：`shadow-mobile/lib/services/lan_shared_pairing.dart:74` `lanRoutableCapabilities = <String>['llm']`（只认 `llm` 推理）＋ `:80` `fileModelIds` **留空**（注释逐字：「模型文件分发这一档（**第 3 刀**才落地 ⇒ ⇒ 这一刀留空）」）＋ `shadow-mobile/lib/screens/lan_shared_pairing_screen.dart:609`（那一档**不许勾**）。
- 仓内设计稿把缺口写死：`docs/superpowers/architecture/2026-12-11-lan-brain-mesh-and-shared-authorization.md:409`（§5.1 能力① 模型文件分发）＋ `:883`（⬜ `/lan/models` 清单面、⬜ Range 字节面、⬜ 种子节点选择规则、⬜ 架构/版本不匹配前置判定）。
- 对外口径已经一致：落地页 `landing/index.html:142` 标「规划中」，`scripts/check-landing-claims.mjs:192` 有对应判据 ⇒ ⇒ **对外没有说假话**。

### 最小落点建议（按代价从低到高）

1. **先在 neuron 加一个「对端源」**（不是新路由）：`neuron/src/models/source.rs` 的 `SourceRegistry` 里注册一个 `lan` 源，实现 `Source` trait（`list`／`download`），`download` 内部发 `GET http://<peer>/lan/models/{id}/{file}` ＋ `Range` ⇒ ⇒ **直接复用现成的 `resumable.rs` 续传与 `plan.rs` 的 sha256 跳过**。
   ⇒ 这一刀**不需要新清单面**（清单可由 `GET /v1/models/sources` 那条链给），只要对端能吐字节。
   ⇒ 客户端**一个字都不用改**：`POST /v1/models/pull` 本来就收源（`neuron/src/models/puller.rs:39-53` 的 `source_override`／`candidates`／`source_requested`），两端也已经有「选源」那一格（桌面端 `LocalModelsPage.tsx:55` 的 `SourcePickerDialog` ＋ `:400-407`）。
2. **对端字节端点（neuron 侧）**：`src/server/mod.rs` 加 `GET /lan/models/{id}/{file}`，复用 `reqwest` 那套 `Range` 语义（206／200+Content-Range／200 无 Content-Range 三形状与 `resumable.rs:168` 对齐）；清单面 `GET /lan/models` 回 `{id, files:[{name, bytes, sha256}]}`（sha256 形状照抄 `scripts/neuron-bundled-models.json`）。
3. **种子节点选择**：先做「用户手点对端 ⇒ 指定源」这一档 —— 桌面端已有「扫描局域网」能力可复用（`zh-CN.json:855` `lan.scan`）⇒ ⇒ **自动种子选择可以推后**。
4. **架构／版本前置判定**：客户端在 `POST /v1/models/pull` 之前先读对端清单比对 arch／quant ⇒ 落在「选源」那一格。

---

## ❻ ❺ master 现状 vs 在途两刀（**在途的不算已完成**）

| 在途刀 | 工作树 ／ 分支 | 提交状态 | 它改哪几格 | 对本报告结论的影响 |
|---|---|---|---|---|
| **A：桌面端下载进度显示** | `.worktrees/feat-download-progress-ui-20261219` ／ `feat/download-progress-ui-20261219` | **全部未提交**（5 个 `M` ＋ 2 个新测试文件 `??`）｜基点 `3d6f770d`（＝master 尖） | 格 ❶（桌面）＋格 ❷（桌面） | **把桌面端 ❶ 从「不可用」抬到「半可用」**：`init()` 里会拉任务表（先 `refreshJobsInto` 后起表，带 `pollEpoch` 代数防「卸载后起表」）、`verifying` 会被算成在跑（任务行、徽章、`anyActive` 三处同改）、页面卸载停表。但**仍没有历史任务页**（`activeJobs` 仍只有 pending／in_progress／verifying／failed）。**且这些改动尚未入任何提交 ⇒ 未过本报告这一轮的闸。** |
| **B：两端模型页改走 neuron 类型面** | `.worktrees/feat-model-type-surface-20261219` ／ `feat/model-type-surface-20261219` | **全部未提交**｜基点 `05857ff8`（**比 master 落后 2 个提交**） | 格 ❶❷❸❹ **都不改**（那是「类型档位」那条线） | **对本报告四格的结论零影响。** 附带一条：master 上移动端 `shadow-mobile/lib/services/models/known_models.dart:5-22` 已经把那张表降级成「出厂默认参数表」并写明「**不是模型目录**」⇒ ⇒ 客户端静态表在**清单**这一格上其实已经拆干净了。 |

⇒ ⇒ **本报告四格结论全部按 master 现状写**；在途刀 A 只出现在「目标状态」这一栏，**不计入「已完成」**。

---

## ❼ 实跑读数（本机，2026-12-19）

| 读数 | 命令 | 结果 |
|---|---|---|
| 桌面端类型检查 | `cd shadow-desktop && npx tsc --noEmit` | **EXIT=0** |
| 桌面端百分比闸 | `cd shadow-desktop && npx vitest run src/lib/__tests__/pullPercent.shared.test.ts src/components/models/__tests__/neuronPullPercent.test.ts` | **2 文件 8 条全过，EXIT=0** |
| 移动端下载/进度测试 | `cd shadow-mobile && flutter test test/widget/neuron_download_percent_test.dart test/widget/model_management_screen_test.dart test/widget/models_screen_test.dart` | **11 条全过，EXIT=0** |
| **neuron 模型面判据** | `cargo test --manifest-path C:\Projects\iBLOC\neuron\Cargo.toml --lib models:: -- --test-threads=4`（MSVC 环境按 `scripts/release-desktop.mjs:241-276` 的口径注入 `vcvars64.bat`） | **test result: ok. 165 passed; 0 failed; 0 ignored; 0 measured; 1233 filtered out; finished in 32.77s** —— 含 `models::resumable::tests::resume_accepts_200_with_content_range`／`resume_truncates_on_200_without_content_range`／`models::puller::tests::the_verifying_phase_reaches_the_job_with_the_right_percent` 等**逐条 ok** |
| 桌面接线闸 | `node scripts/check-neuron-model-download.mjs` | **15/15 绿，EXIT=0** |
| 客户端模型面闸 | `node scripts/check-neuron-client-catalog-only.mjs` | **12/12 条判据成立，EXIT=0** |
| 替换字符闸 | `node scripts/check-replacement-chars.mjs` | **EXIT=1 ＝ 3 处存量债**（`AGENTS.md|a2878c8e9c1ffc10`、`AGENTS.md|3f0316c10ad5cd18`、`shadow-desktop/src-tauri/src/lan_shared/client.rs|c184b9dab78ec4b8`）＝ 与基线**同三处同哈希** ⇒ ⇒ **本报告零新增** |

### 闸表（本报告落笔前 ／ 落笔后 · 同一组定向闸的差分）

⚠️ **为什么是「两处」而不是「一处」** —— 本报告落在**工作树**（分支 `docs/audit-model-download-20261219`）上，**主检出的 master 工作树一字未动**（跟踪面干净、只剩那 5 个既有未跟踪文件）⇒ ⇒ **两处各跑同一组闸，差分即「这份文档对闸的影响」**。

| 闸 | 主检出（master，**未落**本报告） | 工作树（**已落**本报告） | 差分 |
|---|---|---|---|
| `check-replacement-chars.mjs` | EXIT=1（3 处存量债，同哈希） | EXIT=1（**同 3 处存量债，同哈希**） | **零新增** ✔ —— 这条**真正判到了本报告本身**：它的判绿面是**提交树面**（`git grep HEAD`），本报告已提交在那棵树上 ⇒ ⇒ 它零命中 ＝ 本报告**零 U+FFFD** |
| `check-secret-plaintext.mjs` | EXIT=1（既存债清单，两条） | EXIT=1（**同两条**） | 零新增 ✔ |
| `check-capability-wording-cross-repo.mjs` | EXIT=0（24 格逐字一致） | EXIT=0 | 同 ✔ |
| `check-language-vocabulary-cross-repo.mjs` | EXIT=0 | EXIT=0 | 同 ✔ |
| `check-ledger-codepoints.mjs` | EXIT=0（234 处歧义引用 ＝ R1 那笔基线豁免债，不重复红） | EXIT=0（同） | 同 ✔ |
| `check-ledger-readability.mjs` | EXIT=0（可读性 6/6） | EXIT=0 | 同 ✔ |
| `check-landing-claims.mjs` | EXIT=0（12/12 族） | EXIT=0 | 同 ✔ |
| `check-readme-claims.mjs` | EXIT=0 | EXIT=0 | 同 ✔ |
| `check-i18n-key-completeness.mjs` | EXIT=0（1356/1356） | EXIT=0 | 同 ✔ |
| `check-neuron-model-download.mjs` | EXIT=0（15/15 绿） | EXIT=0 | 同 ✔ |
| `check-neuron-client-catalog-only.mjs` | EXIT=0（12/12） | EXIT=0 | 同 ✔ |
| `check-neuron-unified-table.mjs` | EXIT=0（546 行口径一致） | **EXIT=2（判不了）** | **路径产物**：它要 `cargo run --offline benchmark` 的 Rust bench 二进制，工作树里没编 ⇒ ⇒ 「没判」**≠**「有问题」 |
| `check-bookkeeping.mjs` | EXIT=0（记账闸绿：18/18 条判据） | **EXIT=2（判不了）** | **路径产物**：它要**兄弟仓**（`sibling(REPO_ROOT,'occipital')`）⇒ ⇒ 工作树在 `.worktrees\` 下 ⇒ ⇒ 兄弟仓没在那儿 ⇒ ⇒ 「没判」**≠**「有问题」 |
| `check-gate-discipline.mjs` | 见下方注 | 见下方注 | 它的扫描面＝`scripts/` ＋ `.github/workflows/`（+ 各闸源码闭包）⇒ ⇒ **本报告在 `docs/` ⇒ ⇒ 不可能被它判红** |

⚠️ **两处 EXIT=2 的读法** —— 退出码 **2 ＝「判不了」**（脚本自己这么写：「这不是『没问题』，是『没判』」），**不是红** ⇒ ⇒ 那两格以**主检出的读数**为准；工作树那两格之所以判不了，是**工作树路径**导致（兄弟仓／bench 二进制不在那儿），与本报告的内容无关。

### 跑不了的（说清为什么，不拿推测当读数）

- **neuron 的 `cargo test --lib models::` 已经真跑出来了**（见上表）—— 但**要写清两件事**：
  ❶ **跑的是工作树，不是纯 `origin/main 522eb98`**：neuron 主检出另有另一会话的**在飞改动**（`src/models/catalog.rs`／`handlers.rs`／`resumable.rs`／`src/server/dispatch.rs`／`src/server/state.rs` 有未提交内容）⇒ ⇒ 本次 165 条是**含那些改动**的结果；整库条数也因此是 165＋1233＝**1398**，比事项简报给定的 1369 多（多的那条来自在飞改动）⇒ ⇒ 引用时必须写清这一点。
  ❷ **只跑了 `models::` 这一族**（1398 条里过了 165 条）⇒ ⇒ 事项简报给定的整库读数（`cargo test --lib` 1369 passed／0 failed）本刀**未复跑**，本报告引用而不冒充本机跑出来的。
- **首次编译的代价**：本机原本**没有** neuron's 编译产物（`C:\Projects\iBLOC\neuron\target` 不存在）⇒ ⇒ 从零编 `Cargo.lock` 里的 **1051 个包**（含 `llama-cpp-sys` 的 CMake/MSVC 那条）。依赖**源码**已缓存（`~/.cargo/registry/cache` 6315 个文件 ⇒ 不用联网），Rust 工具链在位（`cargo 1.100.1`／`rustc 1.100.1`），MSVC 环境按 `scripts/release-desktop.mjs:241-276` 的口径注入（`C:\Program Files\Microsoft Visual Studio\18\Enterprise\VC\Auxiliary\Build\vcvars64.bat`）—— 本刀真编真跑了。
- **真机级（装好的整包 ＋ 真下载）未取** —— 本刀是纯只读诊断，未编包、未装机、未起真下载。
- **全量闸批（145 枚 `check-*.mjs`）未跑完** —— 其中 `check-gate-discipline.mjs` 要把**每一枚已接 CI 的闸**都拉起来跑一遍 `--self-test`，在本机重负载下以小时计 ⇒ ⇒ 本刀改用**「落笔前／落笔后」同一组 13 枚定向闸**做差分（见本节「闸表」）；`check-gate-discipline.mjs` 本身的扫描面＝`scripts/` ＋ `.github/workflows/` ⇒ ⇒ **本报告在 `docs/` ⇒ ⇒ 不可能被它判红**。

---

## ❽ 建议（按性价比排序；本刀不落代码）

1. **把在途刀 A 合线**（它已经把桌面端 ❶ 从「不可用」抬到「半可用」）⇒ ⇒ 当前性价比最高的一步。
2. **两端各补三样东西**（**全在客户端侧，neuron 不用动**）：
   - ❶ **历史任务页**（并让服务端把**终态**任务也落盘，否则只是进程内历史）；
   - ❷ **「失败→重试」按钮**，按服务端 `retryable` 给（桌面端加按钮；移动端把那枚**不可达**的按钮修通 —— 改 `jobFor()` 的过滤，或给失败任务单开一条渲染路径）；
   - ❸ **「续传状态」那一格**（已落盘字节／剩余／可否续）。
3. **`verifying` 状态两端都要显式渲染**（桌面端在途刀 A 已做；移动端要动 `isActive` 的口径或单列一档）⇒ ⇒ 否则摘要窗口那一段用户读成「卡死」。
4. **移动端百分比三处收敛成一把尺**，并仿 `pullPercent.shared.test.ts` 给移动端补一条共享闸 ⇒ ⇒ 今天数值一致，但没闸，早晚会漂。
5. **局域网传模型**：按 ❺ 的四步走。**第一步（neuron 加对端源）就能让「局域网取模型」变成真能用，且客户端零改动** —— 本报告认为这是最划算的一刀。

---

## ❾ 怎么复核（分级验证阶梯）

| 级 | 手段 | 本报告达到的读数 |
|---|---|---|
| 源码级 | 按**函数名**复核本报告每一处 `文件:行号` | ✅ 已逐条实读（两端 ＋ neuron） |
| 判据级 | 桌面 `tsc --noEmit`、`vitest`（百分比口径）、移动 `flutter test`（下载/进度）、桌面接线闸、客户端模型面闸、**neuron `cargo test --lib models::`（165 passed / 0 failed）** | ✅ 全绿（见 ❼） |
| 闸批级 | 替换字符闸 + 定向闸差分（13 枚，主检出 vs 工作树） | ✅ 见 ❼ 的「闸表」 |
| 真机级 | 装好的整包 ＋ 真下载（大文件、校验窗口、失败后重试） | ⛔ **未取**（本刀只诊断，未编包未装机） |
| 真 CI 级 | 推远端后的 CI | ⛔ **未取**（本刀未推任何远端） |

**复核这一格的三个最省事的入口**：① 桌面端开 `/models` 页刷新一次 ⇒ 观察任务行是否**整张消失**（§2.1b）；② 桌面端下载一份大模型，在摘要窗口看任务行是否**整行消失**（§3.1）；③ 移动端下载失败后看抽屉里那枚「重试」按钮**是否点得到**（§2.2）。
