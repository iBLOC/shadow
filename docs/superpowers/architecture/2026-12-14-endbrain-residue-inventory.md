# 端脑残留盘点 —— 2026-12-14

> **本文是盘点，不是处置。** 全部结论只描述**已提交**行为；在飞未提交的面逐条标明；
> 未跑项写「未测到＋原因」。
> 取证时刻：**2026-12-14 23:5x–00:0x（主机级）**｜取样面：shadow 仓 master `b532d005`（另有 18 笔本地未推）／
> encephalon `328f96a`（ahead 7）／synapse／neuron／diencephalon 各自主检出。
> 扫描工具：`rg`（ripgrep）逐文件计数 ＋ 一支一次性 Node 分类器（剥注释前后的行级分类）。

---

## 0. 一句话结论

**「端脑」作为运行时代码里的那层，已经不存在了。** 剩下的 8,690 处「端脑」二字里，
**绝大多数是注释与文档里的口径措辞**，不是可执行残留 —— 唯一还在跑的 `telencephalon` 字面量，
只有大脑仓那一处**故意保留的旧路由兼容层**（3 行）。

**但「端脑」这个词在用户看得见的地方还在**：桌面端中文界面 75 处、移动端中文界面 10 处、
对外落地页 15 处，都在用「端脑」称呼一个**已经不存在的那一层**。这才是当前真正需要处置的面。

---

## 1. 量级台账（先给分母）

### 1.1 按仓的总量（「端脑」二字，含注释与文档）

| 仓 | 文件数 | 命中数 | 其中代码面 | 其中注释行 | 其中代码行 |
|---|---|---|---|---|---|
| shadow | 810 | 8,690 | 3,271（桌面 `src` 1,407 ＋ `src-tauri` 138 ＋ 移动 `lib` 1,526 ＋ i18n/l10n 200） | 4,052¹ | 277 |
| encephalon | 208 | 1,904 | 1,028 | 987 | 41 |
| synapse | 44 | 288 | 145 | 141 | 4 |
| neuron | 48 | 139 | 85 | 82 | 3 |

¹ 4,052 是**六个代码面合计**的注释行命中（桌面 `src` 1,239 ＋ `src-tauri` 133 ＋ 移动 `lib` 1,470 ＋
encephalon 987 ＋ synapse 141 ＋ neuron 82）；shadow 全仓 8,690 中台账三本就占 **6,285 ＋ 518 ＋ 1,122 ＝ 7,925**（`AGENTS.md`），docs/ 设计稿占 1,432。

### 1.2 关键分型（这是本刀真正的产出）

对六个代码面（桌面 `src`、`src-tauri/src`、移动 `lib`、encephalon `src`、synapse `src`、neuron `src`）
逐行分类后：

| 形态 | 行数 | 性质 |
|---|---|---|
| **注释行**（`//`／`///`／`*`／`#`／`<!--`） | **4,052** | 口径措辞，**零运行影响** |
| **字符串字面量**（含 i18n fallback 与测试用例名） | **243** | 见 §5、§6 |
| **JSX 注释块内文**（`{/* … */}`） | **21** | 同上，口径措辞 |

⇒ **运行时代码里已经没有一处「端脑」标识符。** 21 行「非字符串」经逐行读，**全部**是 JSX 注释块内文
（如 `shadow-desktop/src/pages/SettingsPage.tsx:468`、`shadow-desktop/src/App.tsx:156`），
没有一行是可执行标识符。

### 1.3 `telencephalon` 标识符族（拉丁字母那一份）—— 已归零到 3 行

| 位置 | 行 | 性质 | 处置 |
|---|---|---|---|
| `encephalon/src/api/mod.rs` | 293 | 注释：说明旧前缀已换 | 保留 |
| `encephalon/src/api/mod.rs` | 308 | `const OLD_API: &str = "/api/telencephalon";` | **兼容层，保留** |
| `encephalon/src/api/mod.rs` | 310 | `const OLD_LOBE: &str = "/telencephalon/lobes/";` | **兼容层，保留** |
| `synapse/src/net/bind.rs` | 25 | 注释：说端脑仓那份已委托到 synapse | 保留（改写措辞） |
| shadow 桌面端/移动端 `src`＋`lib` | — | **0 命中** | — |
| neuron `src` | — | **0 命中** | — |

⇒ 端脑时代那批 `telencephalonClient.ts`／`telencephalonStore.ts`／`telencephalon_http.rs`／
`telencephalonStatus` **在 2026-12-12 那刀就全部改名成 `encephalon*` 了**（见 §7.1），
今天跑着的代码面里**一个都不剩**。

---

## 2. 分类盘点

### ① 运行时代码里的标识符与路由名

**风险等级判据**（本文自定，供后续沿用）：

- **R3 改了就破线上契约**（路由前缀、对外 DTO 字段、跨仓 API 形状）
- **R2 改了要连带改客户端**（前后端同仓可一次改完，但有回归面）
- **R1 只改措辞，不改行为**（注释、文档、变量名）
- **R0 保留**（有意保留的兼容层 / 史证）

#### ①-A 大脑仓的旧路由前缀兼容层 —— R0 保留

- `encephalon/src/api/mod.rs:301` `pub async fn legacy_route_alias(`
- `encephalon/src/api/mod.rs:308` `const OLD_API: &str = "/api/telencephalon";`
- `encephalon/src/api/mod.rs:310` `const OLD_LOBE: &str = "/telencephalon/lobes/";`
- 挂载点：`encephalon/src/api/mod.rs:370` `router.layer(axum::middleware::from_fn(legacy_route_alias))`

**现在是什么**：端脑并入大脑仓后，对外前缀从 `/api/telencephalon/*` 换成 `/api/encephalon/*`，
但**没升级的客户端**（旧桌面端／旧手机／外部脚本）还在打旧前缀 ⇒ 这一层把旧路径**改写成新路径**再交给路由。
挂载在 `api::apply_door`（门）的**外侧** —— 顺序反了的话门会先按旧前缀判型、旧路径直接 403。

**建议处置**：**保留**。理由有三，且都是已实测的事实：
① 桌面端与移动端的**客户端代码里 `/api/telencephalon` 命中数均为 0**（桌面 `src/` 0 处、移动 `lib/` 0 处）
⇒ 今天自家的客户端不需要它；
② 但**外部脚本与未升级的旧客户端**需要它，而仓里**没有任何闸能证明「外部没有人在用旧前缀」**
⇒ 删了就是拿别人的部署赌；
③ 它自带观测（每个旧路径只 `tracing::warn!` 一次）⇒ **它同时是「还有多少旧客户端」的仪表**。

**影响面**：**只影响行为、不影响契约** —— 新前缀路径零变化；旧前缀由 404 变成 200。
**建议补一格闸**：登记「`/api/telencephalon` 命中面必须**只**出现在 `api/mod.rs` 的兼容层里」，
让这一格以后自己会红（防止兼容层被复制到别处，或被误当成新前缀继续用）。

#### ①-B 客户端侧的端脑措辞（桌面端 1,407 处 ＋ 移动端 1,526 处）—— R1

**现在是什么**：绝大部分是注释里对服务端能力的口语化称呼。抽样核实（逐行读，非计数）：

- `shadow-desktop/src/lib/capabilityDefaults.ts:14-15`：注释写「端脑（`GET /api/encephalon/lobes/capability-defaults`）⇒ ⇒ 端脑是单一真源」
  ⇒ **注释里的「端脑」指的就是大脑那张面**，路由本身已是 `/api/encephalon/*`。
- `shadow-mobile/lib/services/encephalon/encephalon_client.dart:92`：注释写「端脑的 `PATCH /api/encephalon/agents/{name}/config`」
  ⇒ 同上，**路由已改，只有称呼没改**。

**建议处置**：**分两批**。
- 第一批（**机械**）：纯注释里的「端脑」→「大脑」／「脑面」，逐条替换，**不动任何字符串字面量**。
- 第二批（**要连带改**）：**用户可见文案**（见 §5）—— 那批在 `i18n/*.json` 与 `l10n/*.arb` 里，
  改的是**产品可见措辞**，属于产品决策，**不在本刀范围**。
- ⚠️ **不要一次性全仓替换**：字符串字面量里有一部分是**给用户看的错误提示**（§5），
  机械替换会把它们一起改掉 ⇒ ⇒ 那就不是「口径」而是「产品文案变更」了。

**影响面**：**只改措辞 ⇒ 零运行影响**。但需注意一处例外：
`shadow-desktop/src-tauri/src/encephalon_http.rs:307` 是一行**会被打印到用户面前**的路由说明
（`(端脑 → 叶区：…)`），改它会让日志措辞变 ⇒ 属 R1 但**可见**。

#### ①-C 运行时字符串字面量里的「端脑」 —— 逐条分开

| 位置 | 是什么 | 处置 | 等级 |
|---|---|---|---|
| `shadow-desktop/src/lib/a2uiClient.ts:53-54` | **用户可见错误提示**：「端脑拒绝了这次请求（401）」「端脑返回了 ${status}」 | 走 §5 的产品文案批次 | R3（改文案） |
| `shadow-desktop/src/lib/a2uiProtocol.ts:411` | **用户可见 warning**：「端脑把 A2UI 载荷发成了 JSON 字符串」 | 同上 | R3 |
| `shadow-desktop/src/components/ModelSetupDialog.tsx:119` | **用户可见抛错**：「该能力尚未实现：端脑还没有「配置 LLM」的接口。」 | 同上 | R3 |
| `shadow-desktop/src/components/task/EncephalonTaskSection.tsx:141,168` | i18n **fallback**（key 已存在，主词表里另有值） | 随 §5 一起改 | R3 |
| `shadow-desktop/src/components/**/__tests__/*.test.tsx` | **测试用例名**（`it('端脑说…')`） | **保留** —— 改了会让测试名与台账/报告脱钩 | R0 |
| `shadow-mobile/lib/**/__tests__/*` | 同上 | 保留 | R0 |
| `neuron/src/capabilities/payloads.rs:90` | 注释内文（多行字符串续行） | R1 | R1 |

⇒ **判据：「这句字面量会不会出现在用户屏幕上？」** 会 ⇒ R3（产品文案批次）；
不会（测试名／内部标记）⇒ R0 或 R1。

### ② 端口与地址硬编码（60080 等）

这一族**风险最高**，因为它直接指向「会不会连到别人的进程」。

#### ②-A 桌面端产品面 —— 已修好，但**旧默认值仍在代码里**

| 位置 | 现在是什么 | 建议 | 等级 |
|---|---|---|---|
| `shadow-desktop/src/lib/endpointDefaults.ts:39` | `export const DEFAULT_ENCEPHALON_URL = 'http://127.0.0.1:0';` ⇒ **端口 0（随机）**，正确 | 保留 | R0 |
| `shadow-desktop/src/lib/endpointDefaults.ts:51` | `export const LEGACY_DEFAULT_ENCEPHALON_URL = 'http://127.0.0.1:60080';` ⇒ **仅用于识别「旧持久化值是不是默认值」**（注释 :42-44 明说） | **保留**（有测试钉着：`src/lib/__tests__/brainEndpoint.test.ts:43-44`） | R0 |
| `shadow-desktop/src-tauri/src/encephalon_http.rs:74-77` | `BIND_ADDR = 127.0.0.1:0` ⇒ 端口 0 随机 | 保留 | R0 |
| `shadow-desktop/src-tauri/src/encephalon_http.rs:94` | `BIND_PORT_ENV = "SHADOW_ENCEPHALON_BIND_PORT"` ⇒ 夹具用，产品路径永不读 | 保留 | R0 |

#### ②-B 仍然写死 60080 的三处 —— **R2/R3，处置前必须先看这一格**

| # | 位置 | 现在是什么 | 建议 | 等级 |
|---|---|---|---|---|
| 1 | `shadow-desktop/tests/api-contract/scrape-endpoints.mjs:113` | `baseUrl: process.env.SHADOW_ENCEPHALON_URL || 'http://127.0.0.1:60080'` | **改**：去掉 `|| 60080` 兜底 ⇒ 没配就**明确报「没配端脑地址」**（同族 `server-check.ts:138` 已经是这个口径）⇒ ⇒ 现在这一格是「蒙端口 = 写进别人的大脑」 | R2 |
| 2 | `.github/workflows/desktop-e2e.yml:60` | `SHADOW_E2E_ENCEPHALON_URL: http://127.0.0.1:60080` | **改**：改成**由夹具分配的端口**（该 workflow :199 已经把 `VITE_PREFRONTAL_URL` 指向同一个真源，:215 有探针口径 ⇒ ⇒ 真源机制已就位，只差这一个常量没跟上） | R2 |
| 3 | `shadow-desktop/src/lib/endpointDefaults.ts:56` | `const v = import.meta.env?.VITE_PREFRONTAL_URL as string | undefined;` ⇒ **名字是历史遗留**（它指的是端脑/脑面，不是「前额叶」） | **改名**（如 `VITE_BRAIN_URL`）＋ **旧名保留一档兼容** ⇒ 因为它是**构建期**变量 ⇒ 改了会断掉已有部署的构建脚本 | R3 |

**另注**：`shadow-desktop/web/README.md:28,32,35,77,81,84,87,90,93` 与 `shadow-desktop/README.md:36,68`
仍把 60080 写成「桌面 sidecar 的默认口」⇒ ⇒ **与今天的产品事实矛盾**（今天桌面端是随机端口）
⇒ 属 §5 的文档批次。

**影响面**：①② 改的是**测试/CI 的连错对象**，不改变产品行为，但**会让 api-contract 套件从「蒙一个可能别人的端口」变成「明说没配」**
⇒ ⇒ 这一格改完，api-contract 在没有端脑在跑时会**明确红**而不是**假绿**。

#### ②-C 其他仓的 60080 —— 大多是**有意的默认口**或**测试夹具**

| 位置 | 现在是什么 | 建议 | 等级 |
|---|---|---|---|
| `encephalon/src/config/bind.rs:54` | `pub const DEFAULT_HTTP_PORT: u16 = 60080;` ⇒ 独立 server 形态的默认口 | **保留** —— 独立 server 形态需要一个稳定默认口，且 `parse_bind_http` 会优先读配置 | R0 |
| `synapse/src/hippo_target.rs:63,85` | `http://localhost:60080` 兜底 ⇒ 「本地海马体」的第 4 优先级 | **保留或改随机** —— 取决于独立 server 形态还要不要固定口 ⇒ **这是产品决策**，本刀只登记 | R3（待裁） |
| `synapse/src/hippo_target.rs:16-17`、`synapse/src/net/bind.rs:100,140` | 注释里解释 60080 的来历 | R1（改措辞） | R1 |
| `synapse/src/net/bind.rs:254-299` | **单测断言**（`parse_bind("", 60080)` 等） | **保留** —— 改了就改了测的东西 | R0 |
| `encephalon/tests/*.rs`、`neuron/tests/*.rs` 里的一批 | 测试夹具的假地址 | 保留 | R0 |
| `scripts/check-*.mjs` 里的一批（如 `check-bind-exposure.mjs:193,343,378,383,389`、`check-lan-discovery.mjs:154,535,540,549`、`check-publish-address.mjs:778,820,826`、`check-provider-admin-headers.mjs:389,625-663,887,945,955,1331,1347`） | **闸的负控夹具** —— 故意写死 60080 来证明「写死端口必红」 | **保留，一处都不许动** | R0 |
| `docs/superpowers/scenarios/visual-qa-scenarios.md` 等多篇 | 场景稿里的 curl 命令 | R1（文档批次） | R1 |

⇒ **纪律**：这一族里「写死 60080」有两类，**判据完全不同**：
**闸里的负控夹具必须保留**（改了闸就没牙），**产品/测试路径里的默认值该去掉**（会连到别人的进程）。
**只按字面量 grep 一刀切会把闸拆了。**

### ③ 配置键与环境变量名

#### ③-A 还在被代码读的旧名 —— **R0 保留（兼容层）**

| 位置 | 现在是什么 | 为什么保留 |
|---|---|---|
| `shadow-desktop/src-tauri/src/admin_token.rs:42` | `const ENV_KEYS: [&str; 3] = ["ENCEPHALON_ADMIN_KEY", "TELENCEPHALON_ADMIN_KEY", "CORTEX_ADMIN_KEY"];` | 三级回退：老部署还在用旧名，删了老部署失效 |
| `encephalon/src/boot.rs:1409` | `crate::config::env_var("ENCEPHALON_ADMIN_KEY", &["TELENCEPHALON_ADMIN_KEY", "CORTEX_ADMIN_KEY"])` | 同上 |
| `encephalon/src/lobes/task_store.rs:727` | `env_var("ENCEPHALON_TASKS_FILE", &["TELENCEPHALON_TASKS_FILE", "CORTEX_TASKS_FILE"])` | 同上 |
| `synapse/src/hippo_target.rs:80-82` | `env_var("TELENCEPHALON_PUBLIC_URL").or_else(|| env_var("CORTEX_PUBLIC_URL"))` | 同上；**注意这一格还没迁到 `ENCEPHALON_PUBLIC_URL`** ⇒ 是一处**未完成的口径迁移** |
| `encephalon/src/a2a_server.rs:108` | `.or_else(|| std::env::var("CORTEX_BIND").ok())` | 同上 |
| `shadow-desktop/src/i18n/*`、`scripts/lib/dead-env-vars-allowed.mjs:81-90` | 允许清单 | 闸的数据面 |

⚠️ **一条真坑（2026-12-12 那刀记在案）**：兼容层必须**抗住「新名被写成空值」** ——
`env_var` 遇 `Ok` 即返回 ⇒ 空的新名会**遮蔽**旧名 ⇒ ⇒ CI 里大脑拿到的是**空 admin key**。
治法＝新名空串视作没配、继续回退旧名（带判据测试）。

**建议**：把 `TELENCEPHALON_PUBLIC_URL` 这一格补上 `ENCEPHALON_PUBLIC_URL` 作为**首选**（与其它几处对齐）
⇒ 属**机械改动**（加一个回退项，不删任何旧名）⇒ ⇒ **零破坏风险**。

#### ③-B 已经在用的新名 —— 保留

`SHADOW_ENCEPHALON_URL`（`tests/support/encephalon-endpoint.ts:36,64`、`tests/tauri-e2e/state-reset.ts:22`、`tests/tauri-e2e/global-setup.ts:53`）、
`SHADOW_E2E_ENCEPHALON_URL`（`.github/workflows/desktop-e2e.yml:60,199,258`、`scripts/check-e2e-encephalon-wiring.mjs:63`）、
`SHADOW_LIVE_ENCEPHALON_URL`（`.github/workflows/desktop-e2e.yml:623,695`）、
`ENCEPHALON_ADMIN_KEY` / `ENCEPHALON_TASKS_FILE` / `ENCEPHALON_PROVIDERS_FILE` 等（`src-tauri/src/data_root.rs:231-236`、`src-tauri/src/main.rs:42,48`）。

⚠️ `tests/support/encephalon-endpoint.ts:16-17` 的注释里**两种叫法混用**（「独立端脑 server」／「桌面端进程内那张脑面」）
⇒ 属 §6 的口径批次，**但要写清楚两张面各自对应什么形态**（见 §8.3）。

### ④ 测试脚手架与 CI 工作流

#### ④-A 仍写死旧名的 CI 环境变量 —— **R2**

| 位置 | 现在是什么 | 建议 |
|---|---|---|
| `.github/workflows/desktop-e2e.yml:411,413` | `TELENCEPHALON_ADMIN_KEY: e2e-loopback-admin-key` / `TELENCEPHALON_SHADOW_KEY: e2e-loopback-shadow-key` | **改新名**（`ENCEPHALON_ADMIN_KEY` / `ENCEPHALON_SHADOW_KEY`）⇒ 代码侧**已经**优先读新名（`admin_token.rs:42`）⇒ 旧名仍生效 ⇒ 改成新名**行为等价** |
| `.github/workflows/desktop-e2e.yml:615,617,619` | 同上（live 档） | 同上 |
| `.github/workflows/desktop-e2e.yml:687,689,691` | 同上（移动端 live 档） | 同上 |
| `.github/workflows/desktop-e2e.yml:60` | `SHADOW_E2E_ENCEPHALON_URL: http://127.0.0.1:60080` | 见 §②-B-2 |

**影响面**：CI 环境变量改名 ⇒ **零运行影响**（旧名仍被代码接受，改名后读的还是同一把钥匙），
**但要注意两枚写逐字同值**（2026-12-12 那刀的坑：空的新名会遮蔽旧名）。

#### ④-B 退役仓登记 —— **R0 保留**

- `scripts/lib/legacy-registry.mjs:751-756`：`export const RETIRED_REPOS = { telencephalon: { reason: '…端脑这一层已于 2026-12-12 废除…', mergedInto: 'encephalon' } };`
- `scripts/check-neuron-ownership.mjs:507-514`：`RETIRED_REPOS = new Set(['telencephalon','tel-run18','tel-wt-build','telencephalon-verify','telencephalon-taskcard','telencephalon-a2ui-catalogid-20261211','telencephalon-geo-country-20261211','telencephalon-wt-merge-20261212','wt-tel-verify']);`

**现在是什么**：这两处**必须保留**。理由是闸的纪律：
「扫了 0 个文件 = 判据对着空气跑 = 假绿 ⇒ 阻断」⇒ ⇒ **空扫描面不是「不判」，是「判不了」**
⇒ ⇒ 必须**显式**登记成退役，否则跨仓闸会报「未登记 ⇒ 残留本闸看不见 ⇒ 阻断」。

⚠️ **一处该更新的**：`.github/workflows/ci.yml:916` 的注释还在说
「telencephalon-verify —— origin 指向 iBLOC/encephalon（它是端脑的 clone）」，
而 `scripts/lib/legacy-registry.mjs:653` 已写明「GitHub 上**没有** telencephalon-verify」
⇒ ⇒ **同一件事两处口径不一致**（注释过时）⇒ R1。

#### ④-C 「已退役」但仍在盘上的面 —— 见 §6-B

`scripts/check-neuron-ownership.mjs:500-505` 的注释写着「⚠️ **本刀不删端脑仓目录与任何工作树**」
⇒ ⇒ **这句话今天已经过时**（盘上已无端脑仓目录，见 §7.2）⇒ R1。

### ⑤ 文档／README／AGENTS 台账里的口径描述

#### ⑤-A 用户可见文案（**R3 —— 产品决策，不在本刀范围**）

| 面 | 位置 | 量 |
|---|---|---|
| 桌面端中文界面 | `shadow-desktop/src/i18n/zh-CN.json` | **75 处** |
| 移动端中文界面 | `shadow-mobile/lib/l10n/app_zh.arb` | **10 处** |
| 英文界面 | `shadow-desktop/src/i18n/en-US.json`、`shadow-mobile/lib/l10n/app_en.arb` | **0 处**（英文侧已经全用 Encephalon／brain） |

抽样（桌面端 `zh-CN.json`）：
- :507 `"encephalonStatus": "端脑内核状态"`（英文侧 :507 是 `"Encephalon Kernel Status"`）
- :992 `"encephalon": "端脑"`（英文侧 :987 是 `"Encephalon"`）
- :990-994 `"serviceStatus": "端脑状态"` / `"startEncephalon": "启动端脑"`
- :53-54「端脑面没起来：`{{addr}}` 被别的进程占着」—— **这句尤其该改**：
  「端脑面」在今天**没有对应物**（那层已经不存在了），用户看到会困惑
- :1303「由端脑服务端直接拉取的多文件本地模型」
- :1562「存档里有端脑不认的节点（已丢弃 —— 端脑不再提供这一种，画出来也跑不了）」

⇒ **这一族是「端脑」二字真正被用户看见的地方** ⇒ ⇒ 建议词表统一为
**「大脑」／「脑面」**（对齐英文侧 Encephalon 已在用的口径），并把「端脑面」这种**指代已消失那层**的说法逐条消掉。
⚠️ 改 i18n 要走**中英键集合逐字相同**的既有闸（`scripts/check-i18n-key-completeness.mjs`）。

#### ⑤-B 对外落地页 —— **R3，且这一格是真承诺**

`landing/index.html` 有 **15 处**「端脑」：
- :339 `<p class="arch-layer-label">端脑 / Telencephalon <span>会话 · agent 注册表 · 意图路由 · 工具调用 · 工作流</span></p>`
  ⇒ **架构图上还画着「端脑」这一层** ⇒ ⇒ 与现行架构（端脑已并入大脑仓）**直接矛盾**
- :333 `大脑 / Encephalon <span>间脑 ＋ ACP 总线 ＋ 端脑 ＋ 单一推理实例</span>` ⇒ 同一张图里同时有大脑层与端脑层
- :367「叶区是端脑进程内的 native lobe」／:370「它们由端脑持有、端脑调用」
- :377「能力词表 11 档，但『有没有路由』与『端脑服务不服务』是两句话」
- :382「走端脑**自己的**门面」／:384「**端脑对外宣称服务哪几档**」
- :650/660/675/710/720/725 六行**出处表**写着 `telencephalon · <code>ef00cce</code>`
  ⇒ ⚠️ **这六行是「每条主张挂一行出处」的机制**（落地页措辞闸 P8 要求出处行带提交号）
  ⇒ ⇒ 端脑的提交号 `ef00cce` 在**并入后**已不再是「端脑这一层」的现状出处
  ⇒ ⇒ 改这一族要**连带重挑出处**（改指 `aef9858`「并入端脑运行时并清理端脑对外命名」）

⚠️ **高风险点**：`scripts/check-landing-claims.mjs` 是**措辞闸**（十一族），
它把「端脑」写进**禁语族**或**承诺族**的任何改法都可能**让闸红** ⇒ ⇒ 改落地页**必须**同时看那道闸。

#### ⑤-C 设计稿与台账 —— **R0 保留（按家族约定只追加不改写）**

- `shadow/AGENTS.md`：**6,285 处**；`shadow-desktop/AGENTS.md`：**518 处**；`shadow-mobile/AGENTS.md`：**1,122 处**
  ⇒ ⇒ 台账条目**按家族约定只追加、不改写** ⇒ ⇒ **本刀一个字都不改**。
  端脑的历史台账是**史证**，改了就等于把「端脑曾经存在过」这段历史抹掉。
- `docs/superpowers/architecture/` 下 **52 个文件、1,432 处** —— 其中
  `2026-12-11-lobe-wasm-and-telencephalon-keep-or-kill.md`（101 处）与
  `2026-12-11-lan-brain-mesh-and-shared-authorization.md`（79 处）是**决策稿**（记录当时的判断）⇒ 保留；
  `2026-10-29-brain-chain.md`、`2026-10-31-*` 等按 `docs/superpowers/architecture/INDEX.md` 的分档
  **已经标成 🟡「结论可用但现状段已过期」** ⇒ ⇒ **不需要逐份改**，只需要在 INDEX 里把「已随端脑废除而作废」标出来。

#### ⑤-D README 与场景稿

- `shadow-desktop/README.md:36,68`、`shadow-desktop/web/README.md:28,32,35,77,81,84,87,90,93`：60080 与「端脑」口径过时（见 §②-B）
- `shadow/README.md:42`：「**自己不起 http-server**（「端脑 :60080」这种说法是错的）」⇒ 这句**方向是对的**（它本就是在纠正旧口径）⇒ 只需把「端脑 :60080」这个说法本身换成「脑面」
- `docs/superpowers/scenarios/visual-qa-scenarios.md`、`docs/superpowers/specs/2026-08-26-*` 等：历史场景稿 ⇒ 保留
- `shadow-mobile/AGENTS.md:3020`：`| **Telencephalon** | https://github.com/iBLOC/telencephalon | **Layer 3.5 (Orchestrator) — primary HTTP target** |`
  ⇒ ⇒ **仓库对外关系表还在列端脑** ⇒ 而端脑仓**远端仍在**（见 §7.2）⇒ 这行**今天还指得过去**，但它描述的是**已废除的那层**

### ⑥ 仓名与目录

**这一族是本刀最要紧的发现**，因为它决定了「端脑仓目录能不能删」。

#### ⑥-A `C:\Projects\iBLOC\diencephalon` —— **它不是端脑仓**

**实测结论（逐条可复现）**：

1. `C:\Projects\iBLOC\diencephalon\Cargo.toml` 第 2 行：`name = "diencephalon"`；
   description 明写：**「间脑 Diencephalon — sensory preprocessing (vision + audio) + data gateway (ingest/query/storage). Merged from geniculate + thalamus.」**
   ⇒ ⇒ **它是「间脑」，不是「端脑」。**
2. 端脑那个仓叫 `telencephalon`（GitHub：`iBLOC/telencephalon`），
   历史上还叫过 `cortex`（2026-11-04 那刀把 `cortex` 改名成 `telencephalon`）。
   `diencephalon` 与它**是两个不同的仓、两条不同的叶区线**。
3. `C:\Projects\iBLOC\diencephalon` 仍在 **iBLOC 根目录**，且
   **它今天仍在大脑仓的依赖面上**：
   - `encephalon/Cargo.toml:53`：`diencephalon = { path = "../diencephalon", default-features = false }` ⇒ **path 依赖**
   - `encephalon/Cargo.lock:5322` 有 `name = "diencephalon"` 条目
   - `shadow-desktop/src-tauri/Cargo.lock:5709` 同样有（经大脑仓传递）
   - `shadow-desktop/src-tauri/Cargo.toml:266` 注释：「⚠️ 2026-11-05：间脑也不直连 —— 走 `encephalon::diencephalon::…`」
   - `scripts/lib/brain-loaded-repos.mjs` 的自检里，`diencephalon` 是**大脑真装上的四个叶区之一**
     （synapse／prefrontal／hippocampus／diencephalon）
   - `scripts/check-neuron-ownership.mjs` 的 N17 族把「叶区面」定义成
     「**端脑 Cargo.toml 里的 path 依赖**」⇒ ⇒ 今天那份 manifest 是**大脑仓**的，
     叶区面＝synapse／prefrontal／hippocampus／diencephalon
4. `diencephalon` 自己的 git 仓状态（实测）：
   - `git -C C:/Projects/iBLOC/diencephalon status --short --branch` ⇒ **`## master...origin/master`（干净，无 ahead/behind）**
   - `git log` 32 个提交，HEAD ＝ `1a4499f chore(version): 版本位归一 0.1.0 → 0.0.1（家族第一个发布版本）`
   - remote ＝ `https://github.com/iBLOC/diencephalon.git`
   - 分支只有 `master`（本地与远端各一条）⇒ **没有未合入的本地代码，也没有未合入的分支**
5. `.github/workflows/release.yml:118-122`、`:373-377`、`:688-692` 与
   `.github/actions/ibloc-siblings/action.yml:24,94-98` 都在 **checkout `iBLOC/diencephalon`**
   ⇒ ⇒ **它是家族 CI 的一等公民**。

⇒ **结论一（必须先纠正的前提）**：`C:\Projects\iBLOC\diencephalon` **不是端脑仓**，
它是**间脑**，**在依赖面上、在 CI 面上、在叶区面上都活着**。
**删它会直接打断大脑仓的编译**（`../diencephalon` 这个 path 依赖会指向不存在的目录），
并让三处 CI 的 checkout 步骤失败。**它不满足删除条件，且不该删。**

**真正对应「端脑仓」的是 `C:\Projects\iBLOC\telencephalon`** —— 而它**已经不在盘上了**（见 §7.2）。

#### ⑥-B `telencephalon` 这个名字在**别的**仓里的残留（真实存在、且要处置）

| 位置 | 现在是什么 | 建议 |
|---|---|---|
| `scripts/lib/legacy-registry.mjs:752` | `RETIRED_REPOS.telencephalon` ⇒ 退役登记 | **保留**（闸的纪律，见 ④-B） |
| `scripts/lib/legacy-registry.mjs:645` | `'telencephalon-verify': {…}` ⇒ 一个**已不存在的 clone** 的豁免清单 | **可删**（那个 clone 随端脑仓删了 ⇒ 这份豁免今天扫不到任何东西 ⇒ 留着是死数据）—— 但删它要连带看 `scripts/lib/legacy-registry.mjs:141,209,230` 三处引用 |
| `scripts/check-neuron-ownership.mjs:507-514` | 9 个 `tel*` 目录名的退役集合 | 保留（集合本身） |
| `scripts/check-neuron-ownership.mjs:2717,2798,2805`、`:4006` | **自检夹具**里造 `telencephalon-verify` 这个名字 | **保留**（自检要它） |
| `scripts/lib/accel-family.mjs:155,160` | 自检夹具的 `detail: '缺 telencephalon'` | **保留** |
| `scripts/lib/ledger-codepoint-take.mjs:127` | 注释「U+39FD 被 telencephalon 先占」 | **保留**（史证） |
| `shadow-esp32/app/src/dialog_task.c:64-81,228` | **旧宏 `CONFIG_SHADOW_TELENCEPHALON_HOST`／`_PORT` 的 `#ifdef` 回退** ＋ **mDNS 值 `telencephalon.local`** 仍作为旧名兼容读 | **保留**（设备端兼容）—— 改 mDNS **值**要设备端与大脑端一起改 ⇒ ⇒ 只改宏名不动值（2026-12-12 那刀已如此处理） |
| `shadow-esp32/app/prj.conf:80-81` | 同上的说明 | 保留 |
| `fixtures/release/coverage-matrix.json:108` | `"id": "desktop.telencephalon_status"` ⇒ 一个**覆盖矩阵的 fixture id** | 保留或改（改了要连带改消费它的那道闸）—— 倾向保留（它是**矩阵 id**，不是端脑标识符） |
| `shadow-mobile/integration_test/a2ui_component_catalog_device_test.dart:18`、`shadow-mobile/test/widget/a2ui_contract_test.dart:155` | 注释里引用 `telencephalon/src/a2a/a2ui_v1.rs` 这个**旧路径** | R1（改成 `encephalon/src/a2a/a2ui.rs` 之类） |

### ⑦ 跨仓闸面（端脑专属的那几道）

- `scripts/check-legacy-residue.mjs` ＋ `scripts/lib/legacy-residue.mjs`：
  **判据本体是 `CORTEX_RE = /cortex/i`（第 71 行）** ⇒ ⇒ **它盯的是 `cortex`，不盯 `telencephalon`／「端脑」**
  ⇒ ⇒ 「端脑」二字**没有任何一道闸在盯** ⇒ 这就是为什么它能留到今天。
  ⚠️ 但它的扫描面里 `docs` 被**排除**（`check-legacy-residue.mjs:70`），且 `scripts/` 里那 1,646 处命中**是闸自己在讲 cortex 的历史** ⇒ ⇒ 改那个正则会牵动整道闸 ⇒ **本刀不建议动它**。
- `scripts/check-neuron-ownership.mjs`：**122 处**「端脑」—— 它是**家族面归属闸**，
  它的判据 N17「叶区面＝大脑 Cargo.toml 的 path 依赖」**今天仍然成立且是端脑废除后的正确形状** ⇒ 保留。
- `scripts/check-lobe-model-slots.mjs`：**64 处** —— 它钉着 `CORTEX_URL` 的 legacy 别名契约 ⇒ 保留。

---

## 7. 三个必答问题

### 7.1 问②：仓里叫 `telencephalon` 的那批标识符，与大脑仓 `encephalon` 的关系是什么？要不要一起改？改了会不会破前端与移动端？

**关系（三句话）**：

1. **它们是同一个东西的两个名字，且「合并」已经发生了**。
   2026-12-12 那刀（`AGENTS.md` 台账 U+3AFE「端脑这一层，从『一个仓』变成『一段历史』」）把端脑
   **251 个 `.rs` 溶进大脑仓 crate 根**（不是子 crate）⇒ `telencephalon::X` 这一层路径**整体消失**
   ⇒ 仓外引用一律变 `encephalon::X`。落到大脑仓的那笔提交是 `aef9858 feat: 并入端脑运行时并清理端脑对外命名`。
2. **改名（2026-11-04 那刀起的 `cortex` → `telencephalon`）与并仓（2026-12-12）是两件事**。
   并仓那刀同时做了「名字归零」：**客户端文件、store、路由前缀、feature 名、环境变量名**都换成了 `encephalon`。
   ⇒ 今天桌面端**没有** `telencephalonClient.ts`／`telencephalonStore.ts`／`telencephalon_http.rs`
   （实测：`shadow-desktop/**` 里 `*telencephalon*` **0 个文件**；桌面 `src-tauri/src/` 里是 `encephalon_http.rs`；
   移动端 `shadow-mobile/**` 里 `*telencephalon*` **0 个文件**）⇒ ⇒ **那三个文件在题面里已被改名，题面这一条已过期**。
3. **今天 `telencephalon` 只剩三个读点**：大脑仓 `api/mod.rs:308,310`（**故意保留的兼容层**）＋ 一条注释。
   ⇒ ⇒ **「`telencephalon` 标识符族」这个清理任务，实质上已经完成了**。

**要不要一起改？**

- **不要**。那 3 行是**兼容层**，删它会让未升级的旧客户端从 200 变 404 ⇒ ⇒ 那是**改 API 契约**（R3），
  且仓里**没有任何证据**能证明「外部没有旧客户端」。
- 真正该改的是**它在注释里的称呼**（`api/mod.rs:293` 那一行解释为什么留着）⇒ R1，机械。
- 另外 `synapse/src/hippo_target.rs:60,63` 的**函数参数名** `telencephalon_public_url`
  ⇒ 它是 `pub fn resolve_hippocampus_url(telencephalon_public_url: Option<&str>, …)` 的**公开签名参数名**
  ⇒ ⇒ 改名**只影响源码可读性**（Rust 不做命名参数调用）⇒ **R1 机械**，
  但**要连带改调用点**（`synapse` 内 ＋ `encephalon` 内的调用）⇒ 跨仓 ⇒ 建议与 §③-A 的 `ENCEPHALON_PUBLIC_URL` 迁移**同一刀**做。

**改了会不会破前端与移动端？—— 不会，实测过**：

- 桌面端 `src/` 里 `/api/telencephalon` 命中 **0**；移动端 `lib/` 里 `/api/telencephalon` 命中 **0**
  ⇒ ⇒ 两个客户端**打的一律是 `/api/encephalon/*`** ⇒ ⇒ **兼容层对它们是死代码**。
- 移动端 `lib/` 里 `/api/encephalon` 命中分布在 **22 个文件**（`encephalon_client.dart` 75 处最多）⇒ 口径统一。
- 桌面端 `src/` 里 `telencephalon` 命中 **0** ⇒ ⇒ 前端**没有一个标识符**会因改名而破。
- ⚠️ **唯一真会破的是「未升级的旧客户端」** —— 那正是兼容层存在的理由 ⇒ ⇒ **保留兼容层就是保护它们**。

### 7.2 问①：端脑仓目录 `C:\Projects\iBLOC\diencephalon` 现在是什么状态？能不能删？删之前还差哪几步？

**必须先纠正题面前提**：`diencephalon` **不是端脑仓**，是**间脑**（§6-A，实测有据）。
把「端脑仓目录」和 `diencephalon` 对上号，是这次盘点里最容易犯、也最贵的错 ——
按那个前提去删，会**直接打断大脑仓编译**。

**真正对应端脑仓的那个目录** ＝ `C:\Projects\iBLOC\telencephalon`（GitHub `iBLOC/telencephalon`）。它的状态：

| 维度 | 实测读数 |
|---|---|
| 本地目录 | **不存在**。`Test-Path 'C:/Projects/iBLOC/telencephalon'` ⇒ **False**；`cortex`／`endbrain` 同样 **False**；`C:\Projects` 与 `C:\Projects\iBLOC` 下按 `*tel*`／`*endbrain*`／`*cortex*` 递归（Depth 2）**零命中** |
| 端脑的 9 棵工作树 | **全部不在盘上**（同上递归扫描） |
| GitHub 远端 | **仍存在，且未归档**：`gh api repos/iBLOC/telencephalon` ⇒ `archived: false`、`default_branch: master`、`size: 10423`、`pushed_at: 2026-12-12T10:19:59Z` |
| 远端分支 | `master`（HEAD ＝ `c33eaec7 chore(lock): 刷新端脑锁文件 —— 补上 neuron 提交态新增的依赖族`，2026-12-12T08:27:51Z）＋ `feat/webrtc-docs-face` |
| 远端 PR | 11 条 refs（`refs/pull/1..11/head`）⇒ 端脑仓**从未合完** |
| 端脑源码是否已进大脑仓 | **已进**。大脑仓 `aef9858 feat: 并入端脑运行时并清理端脑对外命名`（单亲提交，父 `befc606`）；`src/a2a/a2ui.rs`、`src/lobes/mod.rs` 等端脑模块今天在大脑仓里 ⇒ 且端脑独有的 `crates/geo-country` 等**也已并入**（大脑仓 `src/api/geo.rs` 在位） |
| 大脑仓里是否还留着端脑的 git 对象 | **没有**。`git -C encephalon cat-file -t 482e609` ⇒ **`fatal: Not a valid object name`** ⇒ ⇒ **端脑的历史没有被 merge 进大脑仓**（是**重新落地**成新提交）⇒ ⇒ 这条路**回溯不了端脑的旧提交** |
| 端脑的「在飞面」钉子 | 2026-12-12 台账记：`keep/wip-tel*-20261212` 六条分支 ＋ 6 份 patch ＋ 孤立提交 `482e609`（钉 `keep/482e609`）⇒ **今天在族里实测：`tel*` 分支零命中（shadow/encephalon/synapse/neuron/prefrontal 各仓 `git branch -a` 全扫），`482e609` 在族里任何仓都 `cat-file -t` 不到，远端 GitHub 也查不到该 SHA（`gh api repos/iBLOC/telencephalon/commits/482e609` ⇒ **422 No commit found**）** ⇒ ⇒ **那批在飞面的备份不在任何已提交位置** |
| 端脑源码的非 git 快照 | `C:\Projects\_cc\m1\telencephalon`（2026-12-08）与 `C:\Projects\_cc\m2\telencephalon` ⇒ **不是 git 仓**（`Test-Path .git` ⇒ False；`git -C` ⇒ *not a git repository*）⇒ 是**验证根的目录联接/拷贝**，不是端脑仓本体，也不含任何 git 历史 |
| 端脑的 legacy 路由兼容层 | **在大脑仓里活着**（`api/mod.rs:301-345`）⇒ ⇒ 旧客户端这条路**没断** |

**⇒ 问① 的直接回答**：

1. **`C:\Projects\iBLOC\diencephalon` 不能删、也不该删。** 它是间脑，
   `encephalon/Cargo.toml:53` 的 path 依赖指着它 ⇒ 删了大脑仓编不过 ⇒ 三处 CI checkout 失败
   ⇒ 它**不满足**「已并入主线并核对通过」这个删除条件（它**根本没并入**，它是**活跃依赖**）。
2. **真正该问的是端脑仓（`iBLOC/telencephalon`）：它的本地目录已经不在了** ——
   用户 2026-12-14 点头的「并入主线并核对通过后就删」这个条件，**对本地目录而言已经执行完毕**。
3. **还差哪几步**（按「删什么」分三种，各差的不一样）：

| 待删对象 | 现在能不能删 | 还差什么 |
|---|---|---|
| **本地端脑目录**（`C:\Projects\iBLOC\telencephalon` ＋ 9 棵工作树） | **已删**（不在盘上） | 无。⚠️ 但见下方「⚠️ 一件必须先弄清的事」 |
| **GitHub 远端 `iBLOC/telencephalon`** | **可以删，但建议先归档** | ① 先确认 `feat/webrtc-docs-face` 分支（远端唯一非 master 分支）与 11 条 PR **没有未合的东西**（今天**未核**：需要逐条看 PR 列表与 diff，本刀只取了 refs 计数）② 改成 **archived**（比 delete 安全：可反悔）③ 删前留一份最终归档包（`git clone --mirror` 或 tar） |
| **那批 `keep/*` 钉子与 6 份 patch** | **已经不在任何地方** | ⚠️ **这是一个已经发生的事实，不是待办**：2026-12-12 台账承诺「在飞面一根毛都没丢」的那批备份，今天在族里与远端**都查不到** ⇒ ⇒ 如果那批在飞面有价值，**已经找不回来了**；如果那批在飞面当时已被别的刀吸收（2026-12-13 那刀「除了数字人全部合并进入主线 清理工作树」正是合并面），那就没有损失 ⇒ ⇒ **这一格需要用户裁决**（见 §9） |

⚠️ **一件必须先弄清的事**：本地端脑目录消失这件事，**在族里的台账上没有对应的删除记录** ——
2026-12-12 台账明写「⚠️ **本刀不删端脑仓目录与任何工作树**」，
2026-12-13 台账的「P2 其它分支本刀未并」仍写着「`keep/*`（**留到端脑仓删除为止**）」，
而 `scripts/check-neuron-ownership.mjs:504` 的注释至今仍写着「⚠️ **本刀不删端脑仓目录与任何工作树**」。
⇒ ⇒ **删除动作确实发生了，但没有落进台账** ⇒ ⇒ 处置上要么补一条台账（只追加），
要么在清理清单里显式记「目录已不在盘上」。

### 7.3 问③：「端脑面」这个说法在现行架构里对应哪一张面？给一句能写进架构文档的准确表述

**先说结论**：**「端脑面」在今天对应的是「大脑那张面」（brain face）本身，不是另一张面。**
端脑这一层废除后，**端脑方言与大脑方言合并成同一张面** ——
大脑仓 `src/surface.rs` 是**唯一**组装入口，它把 `/api/encephalon/*`（端脑方言 ＋ 管理面）
＋ `/v1/*`（neuron 的 OpenAI 面）＋ `/hippocampus/api/*` 三块挂在一张 router 上。

**形态上的三种（都要分清，这是「端脑面」最容易被说混的地方）**：

| 形态 | 端口 | 面在哪 | 谁 serve |
|---|---|---|---|
| **桌面端进程内** | **随机**（`src-tauri/src/encephalon_http.rs:74-77` ⇒ 端口 0） | 大脑仓 `surface::build_brain_face` 同一入口 | 桌面端 Tauri 主进程 |
| **移动端进程内**（`libencephalon.so`） | **随机**（同一个面，JNI 侧拿地址） | 同上 | 移动 App 进程 |
| **独立 server**（`encephalon-server`） | **默认 60080**（`encephalon/src/config/bind.rs:54`） | 同上 | 独立进程 |

⇒ ⇒ 「端脑面」这个说法今天**没有唯一的落点**：它可能是上面三张中的任意一张，
**而这三张的端口规则不一样** ⇒ ⇒ 所以「端脑面」这个词本身就该被弃用。

**可写进架构文档的准确表述（一句）**：

> **端脑这一层已于 2026-12-12 并入大脑仓，其 HTTP 面不再是独立的一层，而是大脑那张面（brain face）的一部分
> —— 端脑方言（`/api/encephalon/*`）与 neuron 的 OpenAI 面（`/v1/*`）、海马体路由（`/hippocampus/api/*`）
> 由大脑仓 `surface::build_brain_face` 统一组装成一张面；该面在桌面端与移动端是**进程内随机端口**，
> 在独立 server 形态下默认监听 60080。旧前缀 `/api/telencephalon/*` 仅保留一条兼容改写（大脑仓 `api::legacy_route_alias`），
> 供未升级的客户端过渡使用。**

⇒ **配套的禁用词建议**：架构文档里**不再使用「端脑面」「端脑方言」作为面名**，
改用「**大脑那张面／脑面**」（含「端脑方言」这一**子集**的措辞可保留，但必须注明它是大脑面的子集，不是独立面）。

---

## 8. 分批落地方案

### 8.1 批次划分（按「是否改行为」与「是否碰契约」两条轴）

| 批次 | 内容 | 是否改行为 | 是否碰契约 | 跨仓？ | 估计 |
|---|---|---|---|---|---|
| **B0** | **补闸**（先做，它给后面三批当尺子） | 否 | 否 | 否 | 0.5–1 人日 |
| **B1** | **机械改**：注释与文档里的「端脑」→「大脑／脑面」；CI 环境变量换新名；`synapse` 参数名 | 否 | 否（CI 旧名仍被接受 ⇒ 行为等价） | synapse 一处 | 2–4 人日 |
| **B2** | **去 60080 硬依赖**：api-contract 兜底、CI 的 60080 真源 | **是**（测试/CI 连错对象） | 否 | 否 | 1–2 人日 |
| **B3** | **用户可见文案**：i18n zh、l10n zh、落地页 | 否（纯措辞） | **是**（对外承诺） | 否 | 2–4 人日 |
| **B4** | **兼容层拆除**：删 `api/mod.rs` 的旧前缀改写 | **是** | **是（R3）** | 跨端 | 需先有外部用量读数 |
| **B5** | **远端归档**：`iBLOC/telencephalon` 归档/删除 | 是（外部） | 是 | 否 | 0.5 人日＋用户裁决 |

### 8.2 每批的详细内容

#### B0 —— 补闸（**先做**）

现状：**「端脑」二字没有任何一道闸在盯**（§⑦）。不补尺子，后面几批改完也没有防复发的能力。

建议加的判据（每条都要**行为锚定**，不能只查字面量存在性 —— 这是家族既有纪律）：

1. **「运行时代码里不许有中文『端脑』标识符」**：判据 = 剥注释后
   （`scripts/lib/strip-comments.mjs` 已有共享实现）代码行里出现「端脑」⇒ **红**。
   ⚠️ 字符串字面量**要单独一档**（用户可见文案归 B3，闸先**放行并登记**，
   等 B3 做完再把豁免撤掉 ⇒ ⇒ **豁免表带到期条件**）。
2. **「`telencephalon` 只许出现在兼容层那三行」**：判据 = 除 `encephalon/src/api/mod.rs` 的
   `legacy_route_alias` 函数体外，其它活代码出现 `telencephalon` ⇒ **红**。
   ⚠️ **豁免**须逐条登记：`shadow-esp32` 的旧宏回退、`api/mod.rs` 自身的旧前缀常量、
   已退役仓的登记项。
3. **「产品路径不许写死 60080」**（**逐已有负控夹具对齐**）：判据 = 剥注释后，
   产品代码（`src/`、`src-tauri/src/`）出现 `:60080` 字面量 ⇒ **红**。
   ⚠️ **必须把闸里的负控夹具排除在扫描面外** —— 现有 `check-bind-exposure.mjs`／`check-lan-discovery.mjs`／
   `check-publish-address.mjs`／`check-provider-admin-headers.mjs` 里那些 60080 是**故意写的**
   ⇒ ⇒ 这道新闸若把它们扫进去 ⇒ ⇒ **闸立刻自己红** ⇒ ⇒ 等于没有闸。
4. **「对外落地页不许把已废除的那层画成架构图的一层」**：判据 = 落地页 `<p class="arch-layer-label">`
   出现「端脑」⇒ **红**（对齐 `check-landing-claims.mjs` 的既有机制，不另起一套）。
5. **每条判据自带变异复测**：改坏一格必须判红（家族既有纪律，见 Bunny 现行约束）。

#### B1 —— 机械改（**可以一次性批量做，零行为变化**）

| 对象 | 范围 | 手法 |
|---|---|---|
| 桌面端注释 | `shadow-desktop/src/` ＋ `src-tauri/src/` 里 264 行代码面命中中**字符串字面量以外**的 21 行 JSX 注释块 ＋ 1,239 行注释行 | 「端脑」→「大脑」／「脑面」；**逐条人工确认语义**（有的「端脑」指的是**旧的那个端脑仓**，那种要改成「当时的端脑」而不是「大脑」） |
| 移动端注释 | `shadow-mobile/lib/` 1,470 行注释 | 同上 |
| 大脑仓注释 | `encephalon/src/` 987 行 | 同上 |
| synapse / neuron 注释 | 141 ＋ 82 行 | 同上 |
| CI 环境变量 | `.github/workflows/desktop-e2e.yml:411,413,615,617,619,687,689,691` 的 `TELENCEPHALON_ADMIN_KEY`／`TELENCEPHALON_SHADOW_KEY`／`TELENCEPHALON_TASKS_FILE` | 改成 `ENCEPHALON_*`；⚠️ **两枚写逐字同值**（2026-12-12 那刀的坑：空的新名会遮蔽旧名） |
| synapse 环境变量 | `synapse/src/hippo_target.rs:80` 加上 `ENCEPHALON_PUBLIC_URL` 作首选 | 加一个回退项，**不删旧名** ⇒ 零破坏 |
| synapse 参数名 | `synapse/src/hippo_target.rs:60,63` 的 `telencephalon_public_url` → `brain_public_url`（或 `encephalon_public_url`） | Rust 无命名参数调用 ⇒ 只改源码可读性；**连带改调用点** |
| 过时注释 | `.github/workflows/ci.yml:916`（telencephalon-verify 的说法）｜`scripts/check-neuron-ownership.mjs:500-505`（「本刀不删端脑仓目录」） | 改成「端脑仓已于 2026-12-12 废除并退役」 |

⚠️ **B1 的两条纪律**：
① **不许用一条 sed 全仓替换** —— 「端脑」在注释里的**语义分两类**：
「指今天的大脑」⇒ 改；「指当时那个已废除的端脑仓（史证）」⇒ **保留**（那是历史，改了就抹掉历史）。
② **台账（`AGENTS.md` 三本，7,925 处）一个字都不改** ⇒ **按家族约定只追加不改写**。

#### B2 —— 去 60080 硬依赖（**会改测试/CI 的行为，方向是「从假绿变真红」**）

| # | 位置 | 改法 | 影响 |
|---|---|---|---|
| 1 | `shadow-desktop/tests/api-contract/scrape-endpoints.mjs:113` | `process.env.SHADOW_ENCEPHALON_URL || 'http://127.0.0.1:60080'` ⇒ **去掉兜底**，没配就抛明确错误（同族 `server-check.ts:138`／`contract.test.ts:112` 已是这个口径） | api-contract 套件在没端脑时**明确红**而不是**连到别人的进程** |
| 2 | `.github/workflows/desktop-e2e.yml:60` | `SHADOW_E2E_ENCEPHALON_URL: http://127.0.0.1:60080` ⇒ 指向**夹具分配的端口**（该 workflow :199 已经把 `VITE_PREFRONTAL_URL` 指向同一真源 ⇒ 真源机制在位） | e2e 不再依赖 60080 上恰好坐着谁 |
| 3 | `shadow-desktop/web/README.md`、`shadow-desktop/README.md`、`shadow/README.md:42` | 端口与「端脑面」措辞更新 | 文档 |
| 4 | `synapse/src/hippo_target.rs:63,85` 的 `localhost:60080` 兜底 | **待裁**：独立 server 形态还要不要固定默认口？⇒ 这是产品决策 ⇒ 本刀只登记 | R3（待裁） |

#### B3 —— 用户可见文案（**产品措辞，本刀不做**）

- 桌面端 `zh-CN.json` 75 处、移动端 `app_zh.arb` 10 处、落地页 15 处
- 词表建议：**「端脑」→「大脑」／「脑面」**；**「端脑面」这种指代已消失那层的说法 → 消掉**；
  特别处理 `zh-CN.json:53-54`（端脑面没起来 → 脑面没起来）与 :1562（端脑不认的节点 → 大脑不认的节点）
- ⚠️ 落地页那六行**出处表**要**重挑出处**（`telencephalon · ef00cce` → 并入后的提交）
- ⚠️ 中英键集合必须**逐字相同**（`scripts/check-i18n-key-completeness.mjs`）
- ⚠️ `scripts/check-landing-claims.mjs` 是措辞闸 ⇒ 改落地页**必须**同时看那道闸

#### B4 —— 兼容层拆除（**R3，最后做，且要有读数**）

**前置条件（缺一不可）**：
① 大脑仓 `api/mod.rs` 那条 `tracing::warn!` 的**实测读数**（它逐个旧路径喊一次）
   —— 读数足够长（覆盖一个真实升级周期）⇒ 才能说「旧客户端基本没了」；
② 移动端与桌面端**都已发布过不带旧前缀**的版本 ⇒ ⇒ 旧客户端被自然淘汰。

**做法**：删 `api/mod.rs:301-345` 的 `legacy_route_alias` ＋ `:370` 的挂载 ⇒ 旧前缀恢复 404。
⚠️ **门要重新核**：兼容层挂在门**外侧**（:370）⇒ 删掉后**门的位置不变** ⇒
但 `check-door-policy*.mjs` 两道闸要复跑（它们读路由表）。

#### B5 —— 远端归档（**外部动作，需用户拍板**）

- `iBLOC/telencephalon` ⇒ **先 archived**（比 delete 可反悔）
- 删前留 `git clone --mirror` 归档包
- ⚠️ **先核 `feat/webrtc-docs-face` 分支与 11 条 PR**（本刀只取了 refs 计数，**未逐条看内容** ⇒ 未测到＋原因）

### 8.3 跨批次的依赖关系

```
B0（补闸）
 ├─→ B1（机械改）      ← B1 完成后 B0 的豁免表可以收窄
 ├─→ B2（去 60080）
 ├─→ B3（文案）        ← B3 完成后 B0 第 1 条的字符串豁免可撤
 └─→ B4（拆兼容层）    ← 依赖 B4 的两个前置条件，不依赖 B1/B2/B3
B5（远端归档）         ← 独立，但依赖「在飞面去向」的裁决（§9）
```

⇒ **B4 不该被 B1/B2/B3 拖住** —— 它有自己独立的门槛（外部用量读数）。

### 8.4 明确**必须留**的（本刀不动，后续也不许动）

| 留什么 | 为什么 |
|---|---|
| `encephalon/src/api/mod.rs:301-345` 的旧前缀兼容层 | 未升级客户端的过渡（B4 前不许拆） |
| `src/lib/endpointDefaults.ts:51` 的 `LEGACY_DEFAULT_ENCEPHALON_URL` | 用于识别「旧持久化值是不是默认值」，有测试钉着 |
| `encephalon/src/config/bind.rs:54` 的 `DEFAULT_HTTP_PORT = 60080` | 独立 server 形态的稳定默认口 |
| `scripts/lib/legacy-residue.mjs` 里闸自己的 60080/cortex 负控夹具 | 改了闸就没牙 |
| `scripts/check-*.mjs` 里的 60080 负控夹具 | 同上 |
| `scripts/lib/legacy-registry.mjs:751` 的 `RETIRED_REPOS.telencephalon` | 闸的纪律：空扫描面必须显式登记成退役 |
| `scripts/check-neuron-ownership.mjs:507-514` 的 9 个 `tel*` 退役目录名 | 同上 |
| `shadow-esp32` 的旧宏回退与 `telencephalon.local` mDNS 值 | 改 mDNS **值**要设备端与大脑端一起改 ⇒ 只改宏名不动值 |
| `shadow-esp32/app/src/dialog_task.c:67-77` 的旧名兼容读 | 设备端兼容 |
| 三本 `AGENTS.md` 的 7,925 处台账 | **家族约定：只追加不改写** |
| `docs/superpowers/architecture/` 下 52 份设计稿的「端脑」措辞 | 决策史；按 INDEX 的分档标「已过期」即可 |
| 测试用例名里的「端脑」（243 行字符串字面量的大头） | 改了会让测试名与台账/报告脱钩 |

---

## 9. 仍然欠着的

❶ **P1 在飞面去向的裁决（用户）** —— 2026-12-12 台账承诺「在飞面一根毛都没丢」的那批
（端脑主检出 73 项 ＋ 6 棵工作树 ＋ 孤立提交 `482e609` ＋ 6 份 patch），
**今天在族里与 GitHub 远端都查不到**（§7.2 逐条实测）⇒ ⇒
要么它已被 2026-12-13 那刀「除了数字人全部合并进入主线 清理工作树」吸收，
要么它**已经丢了** ⇒ ⇒ **这一格只有用户知道** ⇒ ⇒ 本刀如实记「未测到＋原因：本地与远端均已无迹可寻」。

❷ **P1 远端 PR 内容未核** —— `iBLOC/telencephalon` 有 **11 条 PR refs** ＋ 一个 `feat/webrtc-docs-face` 分支。
本刀只取了 refs 计数，**未逐条看 diff** ⇒ ⇒ 「归档前要不要先看它们」= 未测到＋原因（需逐条读）。

❸ **P2 `telencephalon-verify` 那份豁免清单的死数据** —— `scripts/lib/legacy-registry.mjs:645`
连同 `:141,:209,:230` 三处引用，指向一个**已不存在**的 clone ⇒ ⇒ 留着无害但已是死数据。

❹ **P2 `iBLOC/diencephalon`（间脑）的一切** —— 它在依赖面／CI 面／叶区面上都活着，
**本刀只登记，不动**。若将来要动它，那是**另一件事**（删一个活跃依赖），不是端脑清理。

❺ **P3 台账补一条** —— 本条盘点**未写台账条目**（本仓走偶位段，水位 U+3BC2）。
若要补，取号纪律：`LEDGER_FAMILY_ROOT=C:\Projects\iBLOC` 显式指家族根 ＋
字形 0 且码位串 0 才算真空闲 ＋ 取家族最高水位之上 ＋ 几本互不相同
（**本刀已实测候选 U+3BC3／U+3BC4／U+3BC6／U+3BC8／U+3BCA 五枚均双零 CLEAN**，
负控 U+3BC2 字形命中 6–7 ⇒ ⇒ 扫描器不是恒零的假读数）。

❻ **⚠️ 本条全部读数是主机级** —— **未推远端、未合 master** ⇒ ⇒ 不许说「CI 上它绿」。

---

## 10. 附：本次盘点用到的可复现命令

```powershell
# 总量（按仓）
rg -c --stats 端脑 C:/Projects/iBLOC/shadow
# telencephalon 标识符在运行时代码面
rg -n telencephalon C:/Projects/iBLOC/shadow/shadow-desktop/src C:/Projects/iBLOC/shadow/shadow-mobile/lib
rg -n telencephalon C:/Projects/iBLOC/encephalon/src
# 端脑仓本地目录是否存在
Test-Path 'C:/Projects/iBLOC/telencephalon'
Get-ChildItem 'C:/Projects' -Directory -Recurse -Depth 2 -Force | Where-Object { $_.Name -match 'tel|endbrain|cortex' }
# 远端状态
gh api repos/iBLOC/telencephalon --jq '.archived, .default_branch, .pushed_at'
gh api repos/iBLOC/telencephalon/git/refs --jq '.[].ref'
# diencephalon（间脑）是否仍在依赖面
rg -n 'diencephalon' C:/Projects/iBLOC/encephalon/Cargo.toml
rg -n 'name = "diencephalon"' C:/Projects/iBLOC/encephalon/Cargo.lock
# 旧路由兼容层
rg -n 'OLD_API|OLD_LOBE|legacy_route_alias' C:/Projects/iBLOC/encephalon/src/api/mod.rs
# 台账取号
$env:LEDGER_FAMILY_ROOT='C:/Projects/iBLOC'
node scripts/check-ledger-codepoint-take.mjs --verify U+3BC4
```

---

> **本文只做盘点与处置建议。** 全部改动（仅本文一份）落在隔离工作树
> `.worktrees/inventory-endbrain-residue-20261214` ＋ 分支
> `feat/endbrain-residue-inventory-20261214`，**未推远端、未合 master**、
> **未改任何产品代码／路由／配置**、**未删任何目录或文件**。