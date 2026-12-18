# 桌面端「模型页拆三页」—— 供应商接入 / 本地模型 / 默认模型

> 落点：2026-12-18「桌面端模型页信息架构拆成三个独立页」那一刀 ｜ 仓：shadow ｜ 分支：`feat/desktop-model-split-20261218`（基于 master `140257cc`）
> ⚠️ **本刀只改桌面端** ⇒ ⇒ 移动端**一页未动**（只动了一处**生成物**：`shadow-mobile/lib/navigation/nav.g.dart`，见 §5）。
> ⚠️ 行号会随代码漂 ⇒ ⇒ 复核请按**函数名／文件名**定位。

## ❶ 这一刀是什么（用户原话）

> 「桌面端『本地模型管理』与『默认模型设置』拆成三个页：供应商接入 / 本地模型 / 默认模型。用户判断放一页太长——『本地模型管理』是资产管理（装了什么、能下什么、占多少盘），『默认模型设置』是行为配置（每种能力默认用哪个、绑给哪个 agent），两类操作的心智模型不同，混在一屏容易误点。」

⇒ ⇒ 判据：**三类操作、三种心智模型 ⇒ ⇒ 三页，三页各自可直达**（不靠一屏里的 tab／折叠区）。

## ❷ 三页落点（路由 / 内容 / 从哪儿来）

| 页 | 路由 | 侧栏格 | 内容 | 来源 |
|---|---|---|---|---|
| **本地模型** | `/models` | 「本地模型」 | 装了什么／能下什么／占多少盘：可得面（`GET /v1/models/available`）、支持面（`GET /v1/models/supported`）、源清单面（`GET /v1/models/sources`）、删除面（`POST /v1/models/delete`）、下载任务进度（`GET /v1/models/pull`） | 上一刀的「模型下载」页（`ModelDownloadPage.tsx`）**整页归位**；输入模态**来源**那一列从**目录面**（`GET /v1/models`）合并进来 |
| **默认模型** | `/models/defaults` | 「默认模型」 | 每种能力默认用哪个（`CapabilityDefaultsCard`）＋ 哪些叶区单独指定了（`LobeModelMatrixCard`） | 从旧「模型管理」页**迁出**（两张卡一张没改） |
| **供应商接入** | `/providers` | 「供应商接入」 | 预设供应商、API Key、模型清单拉取、外部工具导入导出 | 旧 `ProvidersPage.tsx`（桌面那一支）＋ 旧「模型管理」页里 **legacy 云供应商那一支（web 构建）归位**（`LegacyCloudProvidersPanel.tsx`） |

⇒ ⇒ **「供应商接入」这一页有两条腿**：桌面（Tauri）走 **Tauri 命令**那一页；web 构建走**大脑面**那一页（旧「模型管理」页里那半张云供应商表归位而来，`LegacyCloudProvidersPanel.tsx`）⇒ ⇒ 两条腿**打的是同一张面**（大脑的供应商注册表）⇒ ⇒ 能力是同一个 ⇒ ⇒ **分派在路由层**（`App.tsx` 那条 `/providers` 路由按 `isTauri()` 选腿）⇒ ⇒ 两个页面组件**各自不判环境**（判据测各自那一腿时不用先声明「我是桌面」）。

**退场的东西**（都是重复实现，不是能力）：

- `src/pages/ModelsPage.tsx`（1261 行）—— 旧「模型管理」整页。
- `src/pages/ModelDownloadPage.tsx` —— 内容**归位**到「本地模型」页。
- `src/components/business/LocalEnginePanel/`（整个目录）—— **零 importer 的死代码**（与旧 `ModelsPage` 里那份 `LocalEngineTab` 重复）。

⇒ ⇒ 副作用：**桌面端少了一份「下模型」的实现**（旧页里自己轮询任务、自己画任务行、自己挑源的那套）⇒ ⇒ 现在**只有一份**：store 读面 ＋ `PullJobRow` 一处渲染 ＋ 百分比只有 `lib/pullPercent.ts` 一把尺。

## ❸ 哪些原有操作路径变了（逐条）

| 原来落在哪 | 现在落在哪 | 为什么 |
|---|---|---|
| ASR 缺口横幅「下载本地模型」出口 → `/models/download` | → `/models` | 那一页已归位到「本地模型」 |
| ASR 缺口横幅「指档」出口 → `/models`（能力档卡**塞在**旧模型页里） | → `/models/defaults` | 能力档卡搬去了「默认模型」页，**它现在有独立路由** |
| A2UI 动作 `openModelSettings` → `/models` | → `/models/defaults` | 那一格说的是「模型**设置**」＝ 默认模型 |
| 模型引导页「本地模型」卡 → `/models` | 不变 | |
| 模型引导页「云供应商」卡 → `/models`（旧模型页那一屏） | → `/providers` | 供应商接入有了自己的页 |
| 侧栏「模型」一格同时管 `/models` 与 `/models/download` | 三格各自亮 | 侧栏高亮改成**最长匹配优先**（`/models/defaults` 只亮「默认模型」那一格） |
| 旧「模型管理」页里「云供应商／本地引擎」两个 tab | 拆成三个独立页 | 本刀本身 |

**断不了的**（如实记）：旧 `/models` 这一条路径**不再**指向「模型管理」整页 ⇒ ⇒ 旧书签（旧页里那些默认模型设置、云供应商操作）**落到「本地模型」页**，不是原页 —— 但**每一项操作都还在**（默认模型 → `/models/defaults`；云供应商 → `/providers`），只是**不在同一屏**了。

## ❹ 旧入口与重定向

| 旧路径 | 现在的命运 |
|---|---|
| `/models/download`（旧「模型下载」页） | **保留为重定向**（`<Navigate to="/models" replace/>`）⇒ ⇒ 旧深链、书签、ASR 快捷出口都还进得来、落得对 |
| `/models`（旧「模型管理」整页） | **不再**是那一页 ⇒ ⇒ 落「本地模型」页（见 §3 的「断不了的」） |
| `/models/defaults` | **新增**（此前不存在） |

## ❺ 导航真源与生成物

真源是仓根 `agent-surface.json`（**不是** `nav.g.ts`，那份是生成物）：

- `models` ⇒ canonical `/models`（＝本地模型）｜labelKey `surface.models`（桌面值改为「本地模型」）。
- `model-defaults`（**新**，原 `model-settings` 那个空占位改写而来）⇒ canonical `/models/defaults`｜form `{desktop:page, mobile:none}` ⇒ ⇒ 桌面端专属 ⇒ ⇒ C2（两端同形态）不判。
- `providers` ⇒ canonical `/providers`（不变）｜labelKey `surface.providers`（桌面值改为「供应商接入」）。
- `model-download` ⇒ **降级成旧入口**：form 两端都 `none`（**没有这个页面了**）＋ canonical 仍留 `/models/download` ＋ 桌面端保留那条重定向路由。

⇒ ⇒ 两端导航**重新生成**（`node scripts/gen_nav.mjs`）⇒ 桌面端 `nav.g.ts` 多一格「默认模型」（图标 `SlidersHorizontal`）。

⚠️ **顺带修的既有漂移**：`shadow-mobile/lib/navigation/nav.g.dart` 里 `case 'surface.encephalon'` 的**位置不对**（生成器按码位排序，它排在了 `surface.tasks` 之后）⇒ ⇒ master 上那个生成物**本来就与生成器不同步** ⇒ ⇒ 本刀重生成时**顺手修好了**（这一格是移动端**唯一**的改动，且只是 switch 分支的顺序）。

## ❻ 闸与测试的迁移（逐道）

| 闸／测试 | 改了什么 |
|---|---|
| `scripts/check-neuron-client-catalog-only.mjs` | 源键 `desktopModelsPage`/`desktopLocalEngine` → `desktopPage`（本地模型页）＋ `desktopDefaultsPage`（默认模型页）；C9 的「删除回执三态」改判本地模型页；C11 的落点改名；自检夹具与 C10 变异探针同步 |
| `scripts/check-neuron-model-download.mjs` | N13「**三处**消费方都从 lib 取百分比」→ 桌面端现在**只剩一份任务行** ⇒ ⇒ 改成「任务行本体从 lib 取」＋「渲染任务行的页面必须复用那份任务行、不许自带公式」；源键与自检夹具同步 |
| `scripts/check-brain-chain.mjs` | 「本地模型那一半必须走大脑」的点名文件：旧 `ModelsPage`／`LocalEnginePanel` → 本地模型页 ＋ store（都走大脑那个 client）＋ 归位后的 legacy 云供应商面板（地址来自 `encephalonClient.getBaseUrl()`） |
| `scripts/check-failure-masking.mjs` | 删掉那条随死代码退场的债务登记（`LocalEnginePanel` 的 R5）⇒ ⇒ **销账**（否则闸会判「债务清单过期」） |
| `scripts/client-endpoint-map.txt` | 死文件那 14 行删掉；供应商那 4 行**改指**归位后的 `LegacyCloudProvidersPanel.tsx`；**补登记**上一刀新增的 neuron 面端点（桌面 5 条 ＋ 移动 3 条） |
| `fixtures/release/coverage-matrix.json` ＋ 文档总表 | 「模型管理」那一格换成「本地模型（/models）」＋ 新增「默认模型（/models/defaults）」；「模型下载页」那一格（空）**删掉**（那一页没了） |
| 测试面 | 见 `shadow-desktop/tests/**` 与 `shadow-desktop/src/**/__tests__/**`：新页两份页面级测试 ＋ 输入模态那一条重写（改成「目录面 × 可得面按 id 合并」）＋ 侧栏高亮那条拆成三条 ＋ 百分比那条改成**扫描式**判据（不再点名三处）＋ 端点表／深链／词表相关四条跟着改 |

## ❼ 读数

**❶ 判据级（主机）** —— 桌面端 `vitest run` **全量**：

| | 文件 | 过 | 红 | 跳 | 用例 | 过 | 红 | 跳 |
|---|---|---|---|---|---|---|---|---|
| **本刀工作树** | 276 | 261 | **5** | 10 | 2255 | 2195 | **20** | 40 |
| **同基点基线**（master `140257cc`，单独一棵工作树） | 274 | 259 | **5** | 10 | 2251 | 2191 | **20** | 40 |

⇒ ⇒ **条数同源、零新增红**。逐条对账：

- 4 份红文件是**基线同源**（存量债，文件与本刀零重叠）：`tests/e2e/settings-persistence.test.tsx`（14）／`tests/pages/ConversationPageAgui.test.tsx`（3）／`tests/pages/ConversationPageTokenStats.test.tsx`（1）／`src/__tests__/lanDiscoveryRemoved.test.ts`（1）。
- 基线红的 `tests/generatedEol.test.ts`（1 条）**被本刀修绿** —— 它的红因是 `shadow-mobile/lib/navigation/nav.g.dart` 与 `agent-surface.json` 不同步 ⇒ ⇒ 本刀重生成生成物 ⇒ ⇒ 转绿。
- 本刀这一遍多出来的 `tests/e2e/conversation-lifecycle.test.tsx`（1 条）是**负载假红**（那一遍与 `tsc` 并发跑）⇒ ⇒ **单跑 18/18 全绿**（同一族在 2026-12-17 台账里记过）。

**❷ 编译级（主机）** —— `tsc --noEmit -p tsconfig.json` ⇒ ⇒ **EXIT=0**。

**❸ 闸级（父仓，主机）** ——

| 闸 | 读数 |
|---|---|
| `check-agent-surface` | **EXIT=0**（阻断 0／提示 2／信息 5；C1–C4 全绿 ＋ 生成物同步） |
| `check-neuron-client-catalog-only` | **EXIT=0** ＋ `--self-test` **19/19** |
| `check-neuron-model-download` | **15/15** ＋ `--self-test` **24/24** |
| `check-brain-chain` | **EXIT=0** |
| `check-desktop-test-assertions` | **EXIT=0**（315 文件／2447 用例／5217 断言；R1–R5 全 0） |
| `check-i18n-key-completeness` | **1354/1354 EXIT=0** |
| `check-ledger-codepoints` | **EXIT=0**（三面零违规；既存撞号 48 条是基线豁免的历史债） |
| `check-ledger-readability` | **EXIT=0**（6/6 × 三面） |
| `check-gate-discipline` | **EXIT=1（58 条）＝基线同数**（存量债，非本刀引入） |

**❹ 真机级 —— 未测到** —— `tests/e2e-ui/models.spec.ts` 是 Playwright spec ⇒ 本机无浏览器／无大脑实例 ⇒ ⇒ **没真跑**；桌面端**整包出包后点三页**那一格也欠。

**❺ CI 级 —— 未测到**（推送前的读数）。

## ❽ 移动端现状与建议（本刀不动移动端）

- 移动端**没有**这一刀的结构：`/models`（模型管理）仍是一整页（下载／删除都在那儿），侧栏/底 tab 的名字仍是「模型」。
- 移动端**没有**「默认模型」独立页（能力档默认在**代理页**里 ⇒ ⇒ 桌面端 `ASR_CAPABILITY_TIER_ROUTE` 与移动端**不同路径**是既有事实，本刀只改了桌面端那一半）。
- **建议（另刀）**：① 移动端 `/models` 按同样的三分法拆（本地模型／默认模型／供应商接入），② 「默认模型」在移动端也升成独立页 ⇒ ⇒ 两端的 ASR「指档」出口就能落在**同一件事**上（现在两端路径不同 ⇒ ⇒ 判据同源、路由不同）。
- 本刀**刻意没动**移动端的原因：用户拍板「本轮只改桌面端」⇒ ⇒ 移动端的结构问题**留档**在这里，不夹带。

## ❾ 缺口清单（交回 neuron —— 本刀没碰 neuron 仓）

1. **可得面没有「输入模态的来源」那一列** ⇒ ⇒ 桌面端「本地模型」页为了说清「这条模型吃什么是**谁说的**」，**多读了一张目录面**（`GET /v1/models`）做合并 ⇒ ⇒ 建议 neuron 在**可得面／支持面**上也给 `input_modalities_source`（或给一个「模态 + 来源」的合并列）⇒ ⇒ 客户端就只读一张面。
2. **可得面没有「本机装不装得下」的判读**（内存账本那一列只在目录面）⇒ ⇒ 桌面端本地模型页**暂时**没有「本机装不下 ⇒ 置灰」那一格 ⇒ ⇒ 若要这一格，得 neuron 在可得面补。
3. **目录面与可得面两套 id 口径**（现在逐字同形 `engine/裸名`）⇒ ⇒ 客户端按 id 合并是对的，但**没有契约钉住** ⇒ ⇒ 建议 neuron's 契约文档写明「两面的 id 逐字同形」。

## ❿ 既存红（如实记账 —— 与本刀无关）
### ❿-1 三道红闸（如实记账 —— 与本刀无关）

| 闸 | 读数 | 与本刀的关系 |
|---|---|---|
| `check-failure-masking` | **EXIT=1、6 条 fresh**（`PetSurface.tsx:76`／`webrtcPeer.ts:260,265`／移动端三文件） | 本刀**销账**一条（随 `LocalEnginePanel` 死代码退场的那笔 R5 登记） |
| `check-client-endpoint-map` | **EXIT=1、移动端 9 行过期**（全在 `encephalon_client.dart`；8 条是抽取器看不见 `_u(...)` 的**盲区**、1 条真过期） | 本刀动的桌面端那几行**已改指**归位后的面板 |
| `check-release-coverage` | **EXIT=1、24 条不是「已覆盖」** | 本刀三格均 covered |

### ❿-2 本刀途中改过的两个设计（为什么改）

1. **「供应商接入」的分派从页面内提到路由层** —— 第一版写在 `ProvidersPage` 里（`isTauri()` 判一下）⇒ ⇒ **jsdom 默认自称 web** ⇒ ⇒ **5 份桌面判据当场红 22 条**，而产品一个字没坏 ⇒ ⇒ 治法不是把判据改弱，是**让两个页面组件各自不判环境**、分派落在 `App.tsx` 那条 `/providers` 路由上 ⇒ ⇒ 5 份桌面判据**一个字没改**就绿了 ⇒ ⇒ 外加一份新判据（`ProvidersDispatch.test.tsx`）钉住「两腿各打各的面」。
2. **中间层 `ProvidersRoute.tsx` 删掉** —— `pageRouting` 判据要求 `src/pages/` 里每个 `*Page` 模块都在 `App.tsx` 里被**逐字点名** ⇒ ⇒ 中间层会让 `LegacyProvidersPage` 变成「没人挂的孤儿」⇒ ⇒ 分派直接落在路由上，两条腿都被点名 ⇒ ⇒ 闸自然绿。

### ❿-3 圈码撞车（跨会话）

取号闸的家族根默认＝**仓根的父目录** ⇒ ⇒ 在工作树里跑**只扫到 `.worktrees`** ⇒ ⇒ **主检出里并行会话已占的 U+3C28**（启动画面那一刀）**没进扫面** ⇒ ⇒ 第一遍双查报了「CLEAN（0／0）」⇒ ⇒ 改成家族根 `C:\Projects\iBLOC`（411 本 AGENTS.md）重扫 ⇒ ⇒ U+3C28 **已被占用** ⇒ ⇒ 上延窗口逐枚双查 ⇒ ⇒ 本条取 **U+3C36（㰶）**（窗口内最高的一枚双零）。
## ❿❶ 合线与推送读回（2026-12-18）

| 环节 | 读数 |
|---|---|
| **保全在飞面** | 主检出 41 条在飞改动（44 个文件）先逐字节落指纹，再 `git stash push -u` ⇒ 工作树清零 |
| **合 master** | `git merge --no-ff feat/desktop-model-split-20261218` ⇒ master `140257cc` → **`694a3cce`**（EXIT=0） |
| **贴回在飞面** | `git stash apply` ⇒ **只有 `shadow-desktop/AGENTS.md` 一处冲突**（两刀都在顶部插条目）⇒ 手工合并，两条都留 |
| **逐字节核对** | 44 个文件里 **42 个完全一致**；只有两处重叠文件变成「两刀合一」（`AppInitializer.tsx`：StartupScreen ＋ `MODEL_SETUP_PATHS` 含 `/models/defaults` 都在；`AGENTS.md`：㰨 ＋ 㰶 两条都在） |
| **推送** | `git push --no-follow-tags origin master` ⇒ **EXIT=0**（`140257cc..694a3cce`）；⚠ **远端标签一个都没推**（仍是原来 3 条） |
| **读回①（ls-remote）** | 远端 master ＝ **`694a3cce…`** ＝ 本地 master（逐字相同） |
| **读回②（全新 clone）** | clone HEAD ＝ `694a3cce…`；**tree 哈希 ＝ `58879382759d1ea8938e32ac1b7153992ce9765a` ＝ 本地 `master^{tree}`** ⇒ 逐字节一致；11 份关键文件 **blob 哈希 11/11 相同**；新三页／legacy 面板／本快照**都在**，旧 `ModelsPage.tsx`／`ModelDownloadPage.tsx`／`LocalEnginePanel/` **都不在** |

⇒ ⇒ 另有一笔**第二提交**只带台账 ⑦ 节与本节（合线读数只能事后写 ⇒ ⇒ 追加节，不另占号、不改写原文）⇒ ⇒ 那笔同样走上面这套流程，最终远端 sha 见交付回复。
### ❿❶-1 终读回（另一刀推进 master 之后 —— 2026-12-18）

⚠ **背景**：本刀推完之后，另一刀（陪伴模式「打开视频」＋ 正式包装机读数）把自己的两笔（`031081df` 合并 ＋ `020cc318` 台账）推进到 master ⇒ ⇒ 用户要求：**不 force、不覆盖、推前先 fetch、把本地 master 快进到远端新尖端**。

| 环节 | 读数 |
|---|---|
| **远端与本地关系** | 远端新尖端 `0d62cbb6…` ＝ **双亲 `e8909d20`（本刀的台账补记）＋ `020cc318`（另一刀的台账）** 的合并 ⇒ ⇒ **既含本刀全部提交，也含另一刀两笔** ⇒ ⇒ 本地 master 可**纯快进**（`git merge --ff-only origin/master` ⇒ EXIT=0） |
| **快进** | 本地 master `e8909d20` → **`0d62cbb6`**；**未 force、未 --force-with-lease、未覆盖远端已有的 `031081df`／`020cc318`** |
| **在飞面保全与贴回** | 41 条在飞改动先逐字节落指纹 → `git stash push -u` → 快进 → `git stash apply` ⇒ ⇒ **只有 `shadow-mobile/AGENTS.md` 一处冲突**（两刀都在顶部插条目）⇒ ⇒ 手工合并（**两条都留**）⇒ ⇒ 逐字节核对：44 个文件里 **35 个与原在飞面逐字相同**，9 个是「**两刀合一**」（`shadow-mobile/AGENTS.md`／`AppInitializer.tsx`／`shadow-desktop/AGENTS.md` ＋ 5 个 l10n 文件 ＋ `chat_screen.dart`）⇒ ⇒ **在飞面一条没丢**；l10n 键集实测：**HEAD 的键 LOST=0**、在飞面新增 2 键（`layoutBrandName`／`layoutBrandSubtitle`）、生成物同步 |
| **推送** | `git push origin master` ⇒ ⇒ **EXIT=0（Everything up-to-date）** —— 本刀提交已随那一刀的双亲合并进远端 ⇒ ⇒ 无需再推、也无任何 force 动作 |
| **远端标签** | **仍是原来那 3 条条目**，本刀**一个标签都没推** |
| **读回①（ls-remote）** | 远端 master ＝ **`0d62cbb6e48bfdcd77ea8c3e78cfb0659d80737b`** ＝ 本地 master（逐字相同） |
| **读回②（全新 clone）** | `git clone --depth 1 --branch master` ⇒ ⇒ clone HEAD ＝ `0d62cbb6…`；**远端 tree ＝ `4f7e72d7ff0b10597348a76549cf8404ef3a262d` ＝ 本地 `master^{tree}`** ⇒ ⇒ **逐字节一致**；clone 里本刀三页 ＋ legacy 面板 ＋ 本快照**都在**，旧 `ModelsPage.tsx`／`ModelDownloadPage.tsx`／`LocalEnginePanel/` **都不在**；clone 台账含本刀的 **U+3C36（㰶）** |

⇒ ⇒ 本节随**一笔纯文档补记**落盘（只动本文件 ⇒ ⇒ **不碰在飞面**）⇒ ⇒ 那一笔落盘后远端尖端会再前移一格 ⇒ ⇒ **含本刀全部内容的那个尖端＝`0d62cbb6…`、那个 tree＝`4f7e72d7…`**（终读回取的就是这两枚）；终读回之后的尖端 sha 见交付回复。


