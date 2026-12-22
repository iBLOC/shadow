# 「端脑」在 UI 与文档面的复查 —— 盘点零残留 ＋ 两道既有闸复跑（2026-12-19）

> **分支** `chore/endbrain-ui-doc-recheck-20261219` ｜ **基线** master `78221c52` ｜ **工作树** `.worktrees/endbrain-ui-doc-recheck-20261219`
> **本刀只动 UI 文案与文档；未新造闸；未改任何既有闸的判据／豁免表／允许清单；未合 master、未推远端。**

## 0. 一句话结论

**用户可见面的「端脑」命中是 0**（桌面 i18n／移动 l10n＋生成物／落地页／桌面 `src`／移动 `lib`／Android res／Tauri conf／NSIS —— 逐面扫过、逐面为零）⇒ ⇒ **本刀的清理改动是 0 行**。

文档面剩下的命中**全部合规**：R6「现状真相源面」68 个 `.md` 里共 **7 行**，其中 **5 行是史证词形**（「端脑这一层已废除」「端脑仓」）、**2 行是假阳性词形**（「移动端脑…」「桌面端脑面…」）⇒ ⇒ 既有闸 `scripts/check-endbrain-residue.mjs` 判它**零违规**。

真正被这一刀抓到的不是残留，是**一个会骗人的读数**：**从隔离工作树跑跨仓闸，会拿到「EXIT=0 全绿、覆盖面却是空的」**（§3.2）⇒ ⇒ **绿不是证据，「扫到了几个仓」才是**。

## 1. 盘点清单

扫法：`git grep` 打在 **master 已提交状态**（`78221c52`）上，词表＝`端脑｜端侧大脑｜endbrain｜EndBrain｜Endbrain｜END_BRAIN`；分档用的是**既有闸自己的面定义**（`scripts/lib/endbrain-residue-registry.mjs` 的 `UI_TEXT_FACES`／`DOC_FACES`／`CODE_FACES`），不是另起一套口径。

### 1.1 全仓总账（tracked 文件，逐行）

| 档 | 命中行 | 说明 |
|---|---|---|
| 全仓 tracked 合计 | **8600** | master `78221c52` |
| ② 台账三本 | 3890 | 根 `AGENTS.md` 3046 ＋ 桌面端 336 ＋ 移动端 508（只追加不改写） |
| ③ 文档面（`.md`／`.html`／`.txt`，不含台账） | 3946 | 其中现状真相源面 7 行（§1.3）＋ 史证档案 3939 行 |
| ④ 非文档非台账（代码／夹具／CI／配置） | 764 | `scripts` 390／`shadow-mobile` 293／`shadow-desktop` 28／`shadow-esp32` 19／`benchmark` 12／`fixtures` 10／`.github` 7／`agent-surface.json` 3／`.gitignore` 2 |

### 1.2 A 档 · 用户可见面 —— **命中 0**

| 面 | 路径 | 命中 |
|---|---|---|
| 桌面 i18n | `shadow-desktop/src/i18n/*.json` | **0** |
| 桌面界面源码 | `shadow-desktop/src/**`（tsx/ts/css，含运行期兜底文案） | **0** |
| 桌面入口 HTML | `shadow-desktop/index.html` | **0** |
| 移动 l10n | `shadow-mobile/lib/l10n/*.arb` | **0** |
| 移动 l10n 生成物 | `shadow-mobile/lib/generated/l10n/*.dart` | **0** |
| 移动界面源码 | `shadow-mobile/lib/**`（l10n／generated 之外） | **0** |
| 落地页 | `landing/**` | **0** |
| Android 资源 | `shadow-mobile/android/app/src/main/res/**` | **0**（唯一 1 处在 `file_paths.xml:7` 的 **XML 注释**里，用户看不见） |
| AndroidManifest | `shadow-mobile/android/app/src/main/AndroidManifest.xml` | **0**（唯一 1 处在 `:59` 的 **XML 注释**里） |
| Tauri 配置 | `shadow-desktop/src-tauri/tauri.conf.json` | **0** |
| NSIS 安装器 | `shadow-desktop/src-tauri/nsis/**` | **0** |
| 兄弟仓用户可见面 | `encephalon`／`synapse`／`neuron` 的 `*.json/*.arb/*.dart/*.html/*.xml/*.rs/*.kt` | **0**（残留全在注释／测试／`Cargo.toml` 注释里 ⇒ 见 §4.3） |

⇒ ⇒ **「界面上不许再出现『端脑』字样」这一条，今天已经成立** —— 且不是「没人看过」，是既有闸 R5（用户可见文案面・零容忍）在盯。

### 1.3 B 档 · 文档现状真相源面（R6 LIVE 面）—— 7 行，逐条定性

R6 的面＝仓根 `.md` **排除**史证族（台账／文件名带日期／`docs/superpowers/**`（INDEX 除外）／`docs/audit-snapshots/`／`benchmark/docs/integration-notes/`／`.local/`）⇒ ⇒ **68 个 `.md` 进面**。

| # | 文件:行 | 原文片段 | 词形分类 | 处置 |
|---|---|---|---|---|
| 1 | `README.md:67` | 「⚠️ **端脑这一层已于 2026-12-12 废除并并入大脑仓**」 | 史证词形 `/端脑这一层/` | **不动**（注册表原话：「根 README.md 与根 ARCHITECTURE.md 的那两行**必须留**」） |
| 2 | `ARCHITECTURE.md:14` | 「⚠️ **2026-12-12：端脑这一层已废除**」 | 史证词形 | **不动**（同上） |
| 3 | `docs/superpowers/architecture/INDEX.md:51` | 「桌面端 → 大脑 → **端脑仓** → neuron」 | 史证词形 `/端脑仓/` | 不动 |
| 4 | `docs/superpowers/architecture/INDEX.md:53` | 「neuron 只有**端脑仓**引用它」 | 史证词形 | 不动 |
| 5 | `shadow-desktop/ARCHITECTURE.md:86` | 「（原**端脑仓**那一层，已于 2026-12-12 并入大脑仓）」 | 史证词形 | 不动 |
| 6 | `benchmark/docs/neuron-android-backend-audit.md:110` | 「**桌面端脑面**内嵌的 neuron」 | **假阳性词形**（`桌面端`＋`脑面` 挨着） | 不动（`CN_FALSE_FORMS` 豁免） |
| 7 | `shadow-mobile/ARCHITECTURE.md:105` | 「移动端脑**不带**海马体」 | **假阳性词形**（`移动端`＋`脑` 挨着） | 不动（`CN_FALSE_FORMS` 豁免） |

⇒ ⇒ **7 行全部合规，零违规** ⇒ ⇒ **「改写或删除」的对象不存在** ⇒ ⇒ 本刀在 UI／文档正文上**一个字都没改**。

**为什么那 5 行史证词形不能改**：它们说的不是「端脑还在」，而是「**端脑这一层已废除**」⇒ ⇒ 那是**今天仍然成立的事实**，改掉＝把现状说明改假；而且注册表明写「必须留」⇒ ⇒ 改它＝**改闸的判据口径**，与「不许改判据、放宽白名单来凑绿」直接冲突。

### 1.4 C 档 · 史证档案（3939 行）—— 不改原文

`docs/superpowers/**`（带日期的决策／实测记录，含端脑专项决策记录本身）、`docs/audit-snapshots/`、`benchmark/docs/integration-notes/`、`docs/architecture/2026-12-18-family-merge-closure-report.md`（5 行是**分支名** `feat/endbrain-residue-20261216` 等）⇒ ⇒ 仓自己的口径：文件名带日期 ⇒ ⇒ 史证 ⇒ ⇒ **改了就是把历史记录改假**。

### 1.5 D 档 · 台账（3890 行）—— 只追加不改写

根 `AGENTS.md` 3046／`shadow-desktop/AGENTS.md` 336／`shadow-mobile/AGENTS.md` 508 ⇒ ⇒ 家族纪律「**只追加不改写**」⇒ ⇒ 用户 2026-12-16 明令：「台账里记录『已废除』这一决定的历史条目」不许清理。

## 2. 实际改动

| 类别 | 改动量 |
|---|---|
| **UI 文案（用户能看见的字）** | **0 行**（没有命中可改） |
| **文档正文（现状真相源面）** | **0 行**（7 行全是史证／假阳性词形） |
| **新增留痕** | 2 份：本文件 ＋ 根 `AGENTS.md` 一条台账条目（U+3CC0） |
| 未改 | 版本号／端点／闸的判据／豁免表／允许清单／负控夹具／任何产品代码 |

## 3. 两道既有闸的复跑读数

### 3.1 端脑残留闸 `scripts/check-endbrain-residue.mjs`（在隔离工作树里跑，`shadow`＝本工作树）

| | 读数 |
|---|---|
| EXIT | **0** |
| 判据 | **6/6 通过**（R1 中文标识符／R2 telencephalon／R3 硬编码端口／R4 落地页架构图／R5 用户可见文案面／R6 文档现状真相源面） |
| 扫描面 | **2327 个文件**（shadow／encephalon／synapse／neuron） |
| 判据内白名单 | **15 个文件，15 条都在成立** |
| 改动后复跑 | **逐条相同**（EXIT=0／6/6／15 条都在成立）⇒ ⇒ **零新增违规** |

### 3.2 跨仓 legacy 闸 `scripts/check-legacy-residue-all.mjs` —— ⚠️ **从工作树跑是假绿**

**第一次跑（工作树里）**：`EXIT=0`，输出却写着「扫描位置：`C:\Projects\iBLOC\shadow\.worktrees`」⇒ ⇒ 家族布局被解析到了**工作树的父目录**⇒ ⇒ **14 个兄弟仓一个都没扫到**（「本地也没 clone 这些仓」）⇒ ⇒ **绿，但覆盖面是空的** ⇒ ⇒ 这正是「不许把读不到读成干净」那一族。

**第二次跑（仓根，`C:\Projects\iBLOC\shadow`）**：

| | 读数 |
|---|---|
| EXIT | **0** |
| 发现的仓 | 19 个（`C:\Projects\iBLOC` 一层子目录 ＋ 自身）⇒ ⇒ 布局正确 |
| 本闸管的仓 | **17 个逐仓「残留 0 处」**（agent-memory-benchmark 122／amygdala 22／diencephalon 38／hengjian 227／hippocampus 190／ibloc-hr-agent 164／ibloc-hr-tools 112／lance-graph 129／mcp-wasm 8／mirage 107／neuron 397／occipital 10／parietal 33／prefrontal 119／resonance 271／synapse 281／temporal 50／ziti-rust 16） |
| 跳过的仓 | `shadow`（自有闸）／`encephalon`（自有闸）⇒ ⇒ 这两个由各自仓内的闸判 |
| 判据 ④ 引擎副本一致性 | ✔ `encephalon` 那份旧名副本（`scripts/lib/cortex-residue.mjs`）**内容逐字节相同**（行尾归一后 24732 字符／磁盘 36766 字节） |
| 判据族 | 逐仓「cortex＋endbrain」＝ **两族默认全开** |
| 改动后复跑 | 本刀**没改任何代码面**⇒ ⇒ 读数不变 ⇒ ⇒ **零新增** |

**⚠️ 口径说明（必须说清）**：仓根那一遍是在**主检出**跑的，主检出的 34 个在飞文件里目标词命中**只落在 `AGENTS.md`**（文档行 ⇒ 历史豁免族），另 33 个文件**零命中**⇒ ⇒ **本刀的改动不影响任何读数**。

### 3.3 shadow 自有 legacy 闸 `scripts/check-legacy-residue.mjs` —— **存量红，逐条相同**

⚠️ 这一道**改前就是红**，本刀**零新增**（口径：改前＝master `78221c52` 的 `git archive` 纯净副本，改后＝本隔离工作树）。

| 项 | 改前（master HEAD 纯净副本） | 改后（隔离工作树） |
|---|---|---|
| EXIT | **1** | **1**（相同） |
| 仓根范围（`scripts/` ＋ `agent-surface.json`） | ✗ **残留 3 处** | ✗ **残留 3 处**（相同） |
| 桌面端范围（`shadow-desktop/scripts/check-legacy-residue.mjs`） | ✗ **残留 3 处**（退出码 1） | ✗ **残留 3 处**（退出码 1，相同） |
| 移动端范围（`shadow-mobile/scripts/check-legacy-residue.mjs`） | ✓ 残留 0 处（606 文件／6 目标） | ✓ **同** |
| 顶层对账 | ✗ **2 处缺口**（`landing`／`.gitattributes`） | ✗ **2 处缺口**（相同） |
| 跨仓子范围 | 没检出兄弟仓 ⇒ 没覆盖 ⇒ 不阻断 | 同 |
| 汇总 | **3 / 4 个范围有阻断问题** | **3 / 4**（相同） |

⚠️ **基线那一遍多出的第 3 处缺口（`baseline.tar`）是本次测量自己造的产物**（`git archive` 的中间 tar 落在导出目录里）⇒ ⇒ 不是真实差异 ⇒ ⇒ 真实 master 基线就是 2 处，与改后**逐条相同**。

**那 6 处「残留」分别是什么（逐条点名，不凭印象）**：

- 仓根 3 处 ＝ `scripts/check-endbrain-residue.mjs:8`、`scripts/lib/endbrain-residue-registry.mjs:12`、`:13` ⇒ ⇒ **正是判据族必须保留的那三行**（用户本轮指令 ④ 明令不动）⇒ ⇒ **按设计红**。
- 桌面端 3 处 ＝ `src-tauri/src/encephalon_http.rs:932`（旧拼法 `CORTEX_NEURON_URL`）／`src-tauri/vendor/sherpa-onnx/README.md:287-288`（**ARM「Cortex A7」CPU 架构名**，与端脑概念无关）⇒ ⇒ 兼容层保留标识符 ＋ 第三方 vendor ⇒ ⇒ **用户 2026-12-16 明令不许清理**。

⇒ ⇒ **本刀不改判据、不放宽白名单、不动那三行** ⇒ ⇒ 存量红**按存量红如实报**。

## 4. 代码／路由／模块路径层残留清单（**只读，交回**）

**本刀一行未动**（按约定：代码／路由／模块路径层的残留只做盘点，是否另开一刀由主对话拍板）。

### 4.1 闸面之内（既有闸已判 ⇒ 合规）

- `shadow-desktop/src-tauri/src/encephalon_http.rs:569-571`（3 行，注释）—— 「端脑并入大脑仓」「端脑 crate」＝ **史证词形**（`/端脑并入/`、`/端脑\s*crate/i`）⇒ ⇒ R1 注释位放行。
- `scripts/**`（390 行）—— 闸族文件／判据字面量 ⇒ ⇒ `CRITERION_FAMILY_ALLOWED` 登记 **15 条必须保留的措辞**（含 `check-endbrain-residue.mjs:8` 与 `endbrain-residue-registry.mjs:12-13` 那几行）⇒ ⇒ **按纪律不动**。
- `shadow-mobile/lib/**`、`shadow-desktop/src/**`、`shadow-mobile/test/**`、`shadow-desktop/tests/**` —— R1 面内，中文「端脑」**代码位 0**。

### 4.2 闸面之外（**盲区** —— 既有闸根本不看这些面）＝ 336 行

| 族 | 行数 | 代表位置 |
|---|---|---|
| 移动端 `integration_test/**`（**不在** R1 面里 —— 进面的是 `shadow-mobile/test/`） | 约 145 | `encephalon_test_endpoint.dart` 38／`xplat_memory_test.dart` 29／`account_export_test.dart` 23／`shadow_key.dart` 10＋`shadow_key_test.dart` 10／… |
| Android 宿主 Kotlin（`shadow-mobile/android/app/src/main/kotlin/**`） | 约 48 | `EncephalonRuntime.kt` 18／`MainActivity.kt` 10／`AsrSelfTestHost.kt` 3／`TtsManager.kt` 3／`lan/*` 5／… |
| 固件 `shadow-esp32/**` | 19 | `dialog_task.c` 11（注释里「the 端脑's」这种**中英混写**）／`vad.c` 2／`io_task.c` 2／`ice.c` 1／`net_task.c` 1／`ws_client.c` 1／`prj.conf` 1 |
| 闸的输入夹具 `fixtures/release/coverage-matrix.json` | 10 | `feature` 标签「端脑连接／状态页」「端脑任务真运行档」「端脑接入（地址／门／钥匙／租户）」＋ `id` 键 `mobile.endbrain_access` 等（**闸按 `id`／路径匹配，不按 `feature` 文本** ⇒ 改标签文本不影响闸） |
| CI `.github/workflows/ci.yml` | 7 | 闸步注释 |
| `agent-surface.json` | 3 | 「**端脑没有**这条路由」＝ 已退役那台服务器当时有哪些路由 ⇒ ⇒ 改掉＝改假历史 |
| 其余 | 约 104 | `shadow-mobile/tool/*.mjs` 7／`shadow-desktop/playwright.config.ts` 5／`shadow-mobile/scripts/check-legacy-residue.mjs` 5／`shadow-desktop/scripts/check-legacy-residue.mjs` 4／`build.gradle.kts` 4／`.gitignore` 2／`pubspec.yaml` 1／`AndroidManifest.xml` 1／`file_paths.xml` 1／`benchmark/**` 12／… |

### 4.3 兄弟仓（执行目录外，只读）

| 仓 | 命中行 | 位置与性质 |
|---|---|---|
| `encephalon` | 36 | `Cargo.toml` 9（**全是注释**：并仓说明／feature 沿革）／`src/api/mod.rs` 2（**注释**：旧路由前缀兼容别名）／`src/config/bind.rs` 2（注释）／`src/config/mod.rs` 1／`src/lib.rs` 1／`src/mobile/mod.rs` 1／`src/ziti_host.rs` 1／`src/flow/schema/catalog.rs` 1／`tests/*` 8 |
| `synapse` | 12 | `src/lobe/encephalon_registration.rs` 4（注释：「端脑 v0.3 改名」「端脑 v0.2 时代」）／`src/net/bind.rs` 4（注释）／`src/hippo_target.rs` 1／`src/providers/model_capabilities.rs` 1／`src/transport/mod.rs` 1／**`src/tenant.rs:144` 1 处是**活代码**（测试函数名 `the_endbrains_own_principal_shape_survives_intact`）⇒ ⇒ 唯一一个「不是注释」的英文标识符残留** |
| `neuron` | 2 | `src/adapter/openai_chat.rs:322`／`src/asr/registry.rs:109`（注释：「端脑仓早就在发这个形状」） |
| `mirage` | 0 | — |

### 4.4 兼容层保留标识符（用户 2026-12-16 明令**不许**清理）

`telencephalon` 族（路由前缀 `/api/telencephalon/*`、环境变量 `TELENCEPHALON_*`、`CORTEX_*`、A2A 元数据键 `__cortex_meta_v1__`、`shadow-mobile/test/unit/endbrain_endpoint_test.dart` 等**文件名**）⇒ ⇒ **本刀一行未动**。

## 5. 仍然欠着的

❶ **史证档案 3939 行里的「端脑」仍然可见** —— 带日期的决策／实测记录不改原文（改了就是把历史改假）⇒ ⇒ 读者仍能在历史稿里看到这个词 ⇒ ⇒ 若要给它们加「**史证标注**」banner，是**另开一刀**（这一格在 2026-12-15 的台账里就已登记为欠账）。
❷ **闸的盲区 336 行**（§4.2）—— 既有闸**根本不看** `shadow-esp32`／Kotlin 宿主／`integration_test`／夹具／CI ⇒ ⇒ 「端脑清理完了」在那一族**没有自动化证据** ⇒ ⇒ 要不要给这几族**补面**（＝改既有闸的扫描范围）**由主对话拍板**（本刀按约定不新造闸、也不改既有闸的范围）。
❸ **`synapse/src/tenant.rs:144`** 是唯一一个活代码里的 `endbrain` 标识符（测试函数名）⇒ ⇒ 真要清就该归到「代码层」那一刀，不属本刀。
❹ **真 CI 未跑** —— 本刀未推任何远端 ⇒ ⇒ GitHub Actions 那一次还没发生。
❺ **真机级未测到** —— 本刀只动文档／台账，不涉及设备面。

## 6. 补节 —— 合线／推送／清理读数（2026-12-22 收口）

> 本节**只追加**，不改写上面任何一字（本文是带日期的史证档）。

- **合线**：`612cc419`（＝`--no-ff`，双亲 `4a33ed97` ＋ `d98a7216`）—— 2026-12-19 16:19:30，**零冲突、纯追加 211 行／零删除**。
- **推送**：shadow `master` **一条引用**（直连一次性绕开失效代理、**零 force**）⇒ ⇒ **三处 sha 逐字一致**＝`023d37eb`；**祖先判定 EXIT=0**。
- **清理**：工作树 `.worktrees/endbrain-ui-doc-recheck-20261219` 与本地分支 `chore/endbrain-ui-doc-recheck-20261219` **已不在盘上** ⇒ ⇒ **零残留**。
- **⚠️ 据实更正**：本文 L4 那句「未合 master、未推远端」与 §5❹ 那句「本刀未推任何远端」**都是落笔时刻（2026-12-19 13:3x）的事实** ⇒ ⇒ 已被上面三条取代 ⇒ ⇒ **不改写** ⇒ ⇒ **以本节为准**。
- **闸读数（收口时在 master `023d37eb` 上复跑）**：端脑残留闸 **EXIT=0（判据 7/7，2849 文件）**｜跨仓 legacy 闸 **EXIT=0（18 仓／2338 文件 全绿）**｜shadow 自有 legacy 闸 **EXIT=1（存量红：仓根 3 处 ＋ 桌面端 3 处 ＋ 顶层对账 2 处缺口 ＋ 移动端 0 处）**｜台账撞号 **EXIT=0** ＋ 可读性 **EXIT=0**。
- **本节落笔并合线后复跑**：三道闸**逐条相同** ⇒ ⇒ **零新增**。
- **⚠️ §4.2 那份盲区清单的落点（2026-12-21 那把刀）**：端脑残留闸已长到 **7 族**（新增 **R7 英文 `endbrain` 标识符族＋模块路径族**），并把 §4.2 交回的那些盲区面（`shadow-esp32/app`／`shadow-mobile/android`／`shadow-mobile/integration_test`／`shadow-mobile/tool`／`shadow-mobile/scripts`／`shadow-desktop/scripts`）**补进了扫描面** ⇒ ⇒ 那份清单**已落地**；但那些面上**只有 R2／R7**，**R1（中文措辞）不在** ⇒ ⇒ 那 **145 处中文残留仍是欠账**。
- **口径提醒**：在**主检出**里跑端脑残留闸会走进 `shadow-mobile/.dart_tool`（429.8 MB 依赖源码树）⇒ ⇒ 要在**干净工作树**里跑；且**未跟踪的 `.md` 也进 R6 的面** ⇒ ⇒ 临时笔记放 `.local/`。
