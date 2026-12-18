# 宿主侧取证 —— 「客户端只消费 neuron 的模型面」

> 落点：2026-12-18「两端客户端改成只调接口」那一刀 ｜ 仓：shadow ｜ 分支：`feat/auto-20261218-c9acee3a`
> ⚠️ **行号会随代码漂** ⇒ ⇒ 本文件的行号以**本刀合并时的提交**为准 ⇒ ⇒ 复核时请按**函数名**定位。
> ⚠️ 宿主侧＝neuron（模型面）与 encephalon（大脑＝客户端那把 base URL 的根）。

## ❶ 宿主侧（neuron）：四张面 ＋ 下载 ＋ 删除 **全在它那边**

| 面 | 路由 | 实现落点 |
|---|---|---|
| 目录面 | `GET /v1/models` | `src/models/handlers.rs:63`（`list_models`）｜数据源 `src/models/catalog.rs:343`（`entries`） |
| 支持面 | `GET /v1/models/supported` | `src/models/handlers.rs:180`（`list_supported_models`）｜`src/models/contract.rs:208`（`supported_surface`）｜`src/models/catalog.rs:274`（`supported`） |
| 可得面 | `GET /v1/models/available` | `src/models/handlers.rs:188`（`list_available_models`）｜`src/models/contract.rs:373`（`available_surface`） |
| 下载契约面 | `GET /v1/models/download` | `src/models/handlers.rs:196`（`describe_download`）｜`src/models/contract.rs:508`（`download_descriptor`） |
| 源清单面 | `GET /v1/models/sources` | `src/models/handlers.rs:210`（`list_model_sources`） |
| 下载（发起） | `POST /v1/models/pull` | `src/models/handlers.rs:523`（`pull_model`） |
| 下载（进度） | `GET /v1/models/pull` ／ `GET /v1/models/pull/{job_id}` | `src/models/handlers.rs:678`（`list_pull_jobs`）／ `:715`（`pull_status`） |
| 下载（取消） | `DELETE /v1/models/pull/{job_id}` | `src/models/handlers.rs:695`（`cancel_pull_job`） |
| 删除契约面 | `GET /v1/models/removal` | `src/models/handlers.rs:827`（`describe_removal`）｜`src/models/contract.rs:44`（`removal_descriptor`） |
| 删除（执行） | `POST /v1/models/delete` | `src/models/handlers.rs:769`（`remove_model`）｜定位 `src/models/removal.rs:143`（`resolve_removal_target`）／执行 `:213`（`remove_installed_model`） |

路由注册：`src/server/mod.rs:71-125`（**只加面、不改面** ⇒ ⇒ 目录面语义一字未动）。

### 那些「读数」也都在宿主侧

- **失败分型** `failure_kind` —— 枚举 `src/models/job.rs:33-43`（`InsufficientDiskSpace`／`Network`／`Verification`／`SourceUnavailable`／`Other`）｜字段 `src/models/job.rs:87`｜落值 `src/models/puller.rs:254`（源不可达）／`:305`（空间不足）／`:394`＋`:455`（其余）｜出仓 `src/models/handlers.rs:448`。
- **源回退** `source_used` ／ `fallback_reason` —— 字段 `src/models/job.rs:79`／`:81`｜落值 `src/models/puller.rs:256`／`:269-270`｜出仓 `src/models/handlers.rs:441-442`。
- **空间判定** `space_check` —— `src/models/contract.rs:423`／`:466`／`:492`（`space_check_json`）。
- **删除回执** —— `src/models/removal.rs:105-140`（`RemovalReport`：outcome／deleted／bytes_deleted／file_count／files_deleted／free_bytes_before／free_bytes_after／reclaimed_bytes／error）。

### ⚠️ 客户端改前用的那个「老 registry 删除面」

`DELETE /v1/models/{engine}/{id}` ⇒ `src/models/handlers.rs:732`（`delete_model`）⇒ `src/models/registry.rs:236-243`。

- 它**真删盘上目录**（`src/models/registry.rs:242` 的 `fs::remove_dir_all`）—— 这一条**不许**说成「只注销不删文件」。
- 但它**成功只回 204 无回执** ⇒ ⇒ 客户端拿不到「删了多少／空间变化／删了哪些文件」。
- 且**「本来就没装」回 400**（`src/models/registry.rs:240` 的 `model not found`）⇒ ⇒ **不幂等** ⇒ ⇒ 用户删第二次看到的是失败。
- 新面（`POST /v1/models/delete`）才有**三态回执**（`deleted`／`not_installed`＝幂等成功／`partial`）＋**边界安全闸**（目标必须在受管根下：拒绝 traversal／过浅目录／非目录，见 `src/models/removal.rs:143-212` 的 `resolve_removal_target` 与 `src/models/contract.rs:63-71` 的 rejections 表）。

## ❷ 宿主侧（大脑 encephalon）：新面随**脑面根**可达 ⇒ ⇒ 客户端 base URL 不用改

- `src/api/mod.rs:482-484` —— `outer = outer.merge(n)`（neuron 的 router 并到**根**，不是 nest 到 `/neuron`）。
- `src/neuron_embed.rs:472` —— `neuron_router(state)`。
- `src/neuron_embed.rs:1283` —— `Router::new().merge(embed.router())`。
- `src/api/neuron_public.rs:1008-1009` —— 反向验证的对照面（真机上 `/neuron/v1/models` ⇒ 404、`/v1/models` ⇒ 401 ⇒ ⇒ 路由在**根**）。

⇒ ⇒ 两端客户端那把 base URL（大脑根）**直接就能打到** `/v1/models/supported`／`available`／`sources`／`removal`／`delete`。

## ❸ 客户端侧「**自己实现**」的落点（改前，HEAD `46617e91`）

### 桌面端（真·自持一份）

- **静态模型表** —— `shadow-desktop/src/lib/modelDownloadService.ts:23-74`（`AVAILABLE_MODELS` 五条硬编码）。
- **自己取源**（源写死在客户端） —— 同文件 `:76`（`HF_MIRROR = 'https://huggingface.co'`）＋ `:78-80`（`getModelDownloadUrl`）。
- **自己下载**（浏览器里下权重） —— 同文件 `:170`（`downloadModel`）＋ `:188`（`fetch(url)`）＋ `:195`（`resp.body.getReader()`）。
- **自己删**（IndexedDB） —— 同文件 `:82`（`DB_NAME = 'shadow-models'`）＋ `:96`（`indexedDB.open`）＋ `:150`（`deleteDownloadedModel`）。
- store 那一族调用 —— `shadow-desktop/src/stores/modelDownloadStore.ts:4-7`（import）＋ `:36`／`:58`／`:100`（`listDownloadedModels`）＋ `:47`（`downloadModel`）＋ `:83`（`deleteDownloadedModel`）＋ `:105`（`hasDownloadedModel`）。
- **写死的六档能力表** —— `shadow-desktop/src/pages/ModelsPage.tsx:184` ＋ `shadow-desktop/src/components/business/LocalEnginePanel/LocalEnginePanel.tsx:77`（把 neuron 的 decision／ocr／imagegen／vad／music **五档藏起来**）。
- **手拼老 registry 删除 URL** —— `shadow-desktop/src/pages/ModelsPage.tsx:553-578`（`:566` 的 `fetch(... /v1/models/${engine}/${...}, { method: 'DELETE' })`）。
- **下载页＝客户端静态表页** —— `shadow-desktop/src/pages/ModelDownloadPage.tsx:7-8`（读 store）＋ `:16-25`（卡片读 `availableModels`）。

### 移动端（**本来就没有**本地下载器）

- 改前移动端**一直是** neuron's `pull`（`shadow-mobile/lib/providers/neuron_pull_provider.dart:185` 的 `job.percentLabel`）⇒ ⇒ 「自己下载」那一格**本来就没有可删的东西** ⇒ ⇒ 本刀在移动端改的是**清单来源／删除面／失败分型／能力档**，不是下载器。
- **老 registry 删除面** —— `shadow-mobile/lib/services/encephalon/encephalon_client.dart:2729-2748`（`:2736` 拼 `/v1/models/${engine}/${id}`）＋ `shadow-mobile/lib/providers/neuron_pull_provider.dart:329-332`。
- **出厂默认表没标清是什么** —— `shadow-mobile/lib/services/models/known_models.dart`（改前没有「这不是模型清单」这句）。
- **客户端自算 sha256／自判磁盘空间** —— 两端**改前也没有**（`sha256`／`statvfs`／`disk_usage` 在改前两端源码里**零命中**）⇒ ⇒ 这一格是「**本来就干净**」，本刀是**把它钉住**（闸 C3／C4），不是「修掉」。

## ❹ 客户端侧（改后）：**只剩调用**

### 桌面端

- 支持面 —— `shadow-desktop/src/lib/encephalonClient.ts:3292`（`supported`）。
- 可得面 —— 同文件 `:3303`（`available`）。
- 源清单面 —— 同文件 `:3314`（`sources`）＋ 界面 `shadow-desktop/src/pages/ModelDownloadPage.tsx:67`。
- 删除契约面 —— 同文件 `:3326`（`removalContract`）。
- 删除面 —— 同文件 `:3338`（`deleteModel`）＋ `:3353`（接住 500 的 `partial` 回执）。
- 下载发起 —— 同文件 `:3374`（`pull`，可带 `source`）。
- 查进度 —— 同文件 `:3396`（`pullJobs`）＋ `shadow-desktop/src/stores/modelDownloadStore.ts:108`。
- 失败分型 —— `shadow-desktop/src/lib/neuronModelSurface.ts:53`（`NEURON_FAILURE_KINDS`）＋ `:77`（`neuronFailureKindLabel`）＋ 界面 `shadow-desktop/src/components/models/NeuronCatalogCard.tsx:55`。
- 删除回执三态 —— `shadow-desktop/src/lib/neuronModelSurface.ts:109`（`neuronRemovalOutcomeLabel`）＋ 界面 `shadow-desktop/src/pages/ModelsPage.tsx:609` ＋ `shadow-desktop/src/components/business/LocalEnginePanel/LocalEnginePanel.tsx:176`。
- 能力档由支持面派生 —— `shadow-desktop/src/components/models/modelCapabilityTabs.tsx:67`（`modelCapabilityTabs`）＋ `shadow-desktop/src/pages/ModelsPage.tsx:574-586` ＋ `LocalEnginePanel.tsx:145-156`。
- 不可用原因 —— `shadow-desktop/src/lib/neuronModelSurface.ts:205`（`neuronUnavailableReason`）＋ 界面 `shadow-desktop/src/pages/ModelDownloadPage.tsx:358`。
- 源选择与 id 口径 —— `shadow-desktop/src/lib/neuronModelId.ts:26`（`pullIdFor`）＋ `shadow-desktop/src/pages/ModelsPage.tsx:898`。

### 移动端

- 支持面 —— `shadow-mobile/lib/services/encephalon/encephalon_client.dart:2735`（`neuronSupported`）。
- 可得面 —— 同文件 `:2749`（`neuronAvailable`）。
- 源清单面 —— 同文件 `:2762`（`neuronModelSources`）＋ 界面 `shadow-mobile/lib/widgets/models/neuron_download_sheet.dart:831`。
- 删除契约面 —— 同文件 `:2797`（`neuronRemovalContract`）。
- 删除面 —— 同文件 `:2808`（`neuronDeleteModel`）。
- 下载发起 —— 同文件 `:2674`（`neuronPull`，可带 `source`）。
- 查进度 —— 同文件 `:2704`（`neuronPullJobs`）＋ `shadow-mobile/lib/providers/neuron_pull_provider.dart:258`（`_tick`）。
- 失败分型 —— `shadow-mobile/lib/services/models/neuron_model_surface.dart:50`（`neuronFailureKindLabel`）＋ 界面 `shadow-mobile/lib/widgets/models/neuron_download_sheet.dart:797`（`_failureLabel`）／`:459`（挂到任务行）。
- 删除回执三态 —— `neuron_model_surface.dart:76`（`neuronRemovalOutcomeLabel`）＋ 界面 `neuron_download_sheet.dart:156`。
- 能力档由支持面派生 —— `neuron_model_surface.dart:100`（`neuronCapabilityWords`）＋ `shadow-mobile/lib/providers/neuron_pull_provider.dart:174`／`:186`（`_loadSupported`）。
- 不可用原因 —— `encephalon_client.dart:3894`／`:3896`／`:3907` ＋ 界面 `neuron_download_sheet.dart:409-411`。
- 「出厂默认表」的降级标注 —— `shadow-mobile/lib/services/models/known_models.dart`（文件头「这不是「模型清单」」）。

## ❺ 结论

客户端侧**已无**：本地静态模型表（桌面那份**整个文件删掉**；移动那份**降级**为「表单出厂默认」且文件头写明）、浏览器下载器、IndexedDB 删除器、写死的六档能力表、自己排源、自己算 sha256、自己判磁盘空间。

⇒ ⇒ 「**哪些模型存在／能不能下／装没装／下不动为什么／删了多少／空间够不够**」**全部只有 neuron 一个真相来源**。

## ❻ 这一格的未测项

见交付报告的「未测项清单」—— 真机级下载／删除、源回退成功路径、下载中写满卷、旧件在盘按两份算、CLI 兜底腿摘要校验**均未测**。
