#[![CI](https://github.com/iBLOC/shadow/actions/workflows/ci.yml/badge.svg)](https://github.com/iBLOC/shadow/actions/workflows/ci.yml)

# Shadow (影) — 每个人的影子 / A Personal Agent for Everyone

![Shadow 的虚拟形象 —— 银发紫瞳，光只占一条边](brand/avatar/shadow-hero.jpg)

**一句话**：Shadow 是跑在**用户自己设备上**的个人助理（AI 影子）—— 桌面端与移动端是**同一个 agent 的两个终端**，共享同一套大脑、同一份设计语言。

> **真相源**：`AGENTS.md`(AGENTS.md)（台账体例，持续更新）＋ `ARCHITECTURE.md`(ARCHITECTURE.md)。
> 本 README 只做**索引与摘要** —— 长内容一律给链接，不在这里造第二份真相源。
> **对外承诺口径**：本 README **不新增**对外承诺；今天能对外讲的能力只有第 3 节那四件，口径与落地页一致；没上线的轴一律进第 6 节的「规划中」或「未测到」。

## 1. 下载 / Download

**一个仓库，一个下载入口** —— 桌面端与移动端都在本仓的 [Releases 页面](https://github.com/iBLOC/shadow/releases/latest)。

| 平台 | 文件 | 说明 |
|---|---|---|
| Windows | `*.msi` | 安装包 |
| macOS | `*.dmg` | Apple Silicon / Intel 通用 |
| Linux | `*.deb` · `*.AppImage` · `*.rpm` | 依发行版挑 |
| Android | `*.apk` | 按 ABI 分包（`arm64-v8a` / `x86_64`） |

发布由 [`.github/workflows/release.yml`](.github/workflows/release.yml)（最近改动 `6b7d4466`）在 `v*` 标签上触发：三个桌面平台的 Tauri 包 ＋ Android APK 挂到同一个 Release 上；桌面端的自动更新也从这个页面取 `latest.json`。

> ⚠️ 这一节说的是**构建产物入口**；**功能承诺**以第 3 节为准。

## 2. 架构分层 / Architecture

```text
客户端（桌面 WebView ／ 移动端 Dart）
   │  HTTP —— 唯一入口：大脑那张面
   ▼
大脑 encephalon（进程内 ／ .so 内）
   │
   ├─ 「大脑那张面」＝ 一张 router（由大脑统一组装，三处宿主同形）
   │    ├─ 大脑方言   /shadow/v1/*     ← 大脑 encephalon
   │    ├─ 推理面     /v1/*            ← neuron（唯一推理实例，router-only）
   │    └─ 记忆面     /hippocampus/*   ← 海马体（大脑 boot 时建的那份状态）
   │
   ├─ 大脑 encephalon ＝ **组件**：只提供路由与方言，
   │    **自己不起 http-server**（说它「自带一个口」是错的 —— 那张面由宿主起）
   │    └─ 叶区 temporal / prefrontal / parietal（大脑内的 native lobe）
   │
   └─ neuron ＝ **router-only**：推理面挂在脑面根上，不再自己监听端口
```

**那张面由宿主起，不是由大脑起。** 真正 `bind` 端口、`axum::serve` 的是**宿主**：

| 宿主 | 谁起面 | 绑在哪 | 面里有什么 |
|---|---|---|---|
| 桌面端 Tauri 主进程 | 桌面 Rust 侧 `encephalon_http::serve`（同进程 spawn） | `127.0.0.1:<系统分配的端口>`（端口 0 ＝ 系统当场分配；**实际端口**由 Rust 侧交给前端） | 大脑方言 ＋ 推理面 ＋ `/hippocampus` |
| 移动端 `libencephalon.so` | .so 内的 Encephalon 启动面 | `127.0.0.1:<随机端口>`，端口经 JNI 交回宿主 | 大脑方言 ＋ 推理面 ＋ `/hippocampus`（⚠️ **2026-12-09 订正**：发行默认档是 `mobile-memory` ⇒ ⇒ **海马体在产物里**，那张面也挂着；只有非默认的 `mobile` 档才没有） |

**客户端不直接调推理。** 意图路由、工具调用（`tool_call`）、工作流、人格注入全都发生在大脑与叶区 ⇒ ⇒ 绕过它们，对话照样能回话，但 agent 的能力会**静默失效**（桌面端真实发生过：对话直连 neuron，于是永远收不到 `tool_call`）。客户端**只有一个入口** —— 大脑那张面。

这条规则不是口头约定：`scripts/check-brain-chain.mjs`（引入 `e0ae904a`）把它写成可执行检查并接进 CI；改造全文见 [`docs/superpowers/architecture/2026-10-29-brain-chain.md`](docs/superpowers/architecture/2026-10-29-brain-chain.md)。

### 各层与出处

| 层 | 位置 | 职责 | 出处（提交 · 代码位置） |
|---|---|---|---|
| 桌面宿主 | [`shadow-desktop/`](shadow-desktop/) | Tauri 2 ＋ React 19；主进程**内嵌**大脑 | `shadow-desktop/src-tauri/src/encephalon_http.rs`（`d4456745`） |
| 移动宿主 | [`shadow-mobile/`](shadow-mobile/) | Flutter 3.47.8 ＋ shadcn_ui；Android 进程内嵌 `libencephalon.so` | `shadow-mobile/android/app/src/main/kotlin/com/ibloc/shadow/EncephalonRuntime.kt` |
| 边缘端 | [`shadow-esp32/`](shadow-esp32/) | Zephyr 4.4.x ＋ C 的 thin client（v0.x 概念阶段） | `shadow-esp32/README.md`（ADR-0001／0002） |
| 大脑 encephalon | 兄弟仓 | 统一组装那张面 | encephalon `befc606` → `src/surface.rs` |
| agent 运行时（⚠️ **端脑这一层已于 2026-12-12 废除并并入大脑仓**） | 兄弟仓 | **组件**：只贡献路由与方言；能力词表 11 档 | encephalon `aef9858` → `src/lobes/manifest.rs` |
| 叶区 temporal／prefrontal／parietal | 兄弟仓 | 大脑内的 native lobe（对话／工具／人格注入） | encephalon `aef9858` → `src/lobes/mod.rs` |
| 推理运行时 neuron | 兄弟仓 | **router-only**：推理面 `/v1/*` 挂在脑面根上 | neuron `bc3b5dc` → `src/server/mod.rs` |
| 认知库 synapse | 兄弟仓 | 认知／本体面；WASM agent 运行时 | synapse `38c90af` |
| 记忆 hippocampus | 兄弟仓 | `/hippocampus/*`；`tenant_id` 是数据面一等列 | hippocampus `bac063c` → `hippocampus-storage/src/lance/dataset.rs` |
| 数字人 mirage | 兄弟仓 | VRM 渲染（⚠️ 数字人屏幕那一档**还没做**） | mirage `3075e52` |
| 零信任线路 | 兄弟仓 ziti-rust | ziti v2 线路层（客户端代理 ＋ 双面挂载） | `ziti-rust/crates/ziti-v2` |

## 3. 已具备能力（✅ 已具备可承诺 · 每条带出处）

> **纪律**：今天**能对外承诺**的只有下面四件 ⇒ ⇒ 这张表就是对外口径的**上界** ⇒ ⇒
> 其余任何能力要么进第 6 节的「规划中」，要么进「未测到」⇒ ⇒ 不许在别处偷偷加一条。

| 能力 | 出处（文件 · 提交 · 关键代码位置） | 读数（2026-12-11 主机级） |
|---|---|---|
| ① **模型从国内镜像下载**（魔搭优先）· **断了能续** · 下完即用 · 权重按 **sha256** 对账 | 模型源优先级：neuron `bc3b5dc` → `src/models/supported.rs:66`（`SOURCE_PRIORITY = ["modelscope","hf-mirror","huggingface"]`）；续传：neuron `bc3b5dc` → `src/models/resumable.rs`（Range ＋ `.part` 游标）；对账：`scripts/neuron-bundled-models.json`（`ccff464c`，逐条钉 sha256／bytes／许可／上游）＋ `scripts/fetch-bundled-models.mjs:116-122`（对不上就删掉并以退出码 2 失败）；判据：`scripts/check-neuron-model-download.mjs`（`11a1c532`） | **15/15 绿**（N3 续传／N6 下完即用／N9–N12 源与计划） |
| ② **大脑地址**可配、可持久（换台机器接同一套大脑由你决定） | `shadow-desktop/src/stores/encephalonStore.ts:90`（`setBaseUrl` 同步 client；改名见 `d4456745`）＋ `:185` `onRehydrateStorage`（重启复原）；设置页 `shadow-desktop/src/pages/EncephalonStatusPage.tsx`（`d4456745`） | 客户端地址面在位（大脑状态面 ＋ store 持久化） |
| ③ 记忆**按身份分桶**、检索按租户隔离；**保留期**可配、可一键清空 | 分桶：hippocampus `bac063c` → `hippocampus-storage/src/lance/dataset.rs:75`（`tenant_id` 是不许为空的顶层列，不塞在 metadata JSON 里）；客户端把「身份」接到「租户」：`shadow-desktop/src/stores/memoryStore.ts:214`（人格 id 即租户）＋ `shadow-desktop/src/lib/hippocampusClient.ts:119`（「一个海马体、多个灵魂」）；判据：`scripts/check-tenant-source.mjs`（`49a97236`）／`scripts/check-memory-retention.mjs`（`2a8e7f00`）／`scripts/check-memory-layer-surface.mjs`（`72564cc9`） | **4/4 绿**（租户来源）＋ **8/8 绿**（保留期）＋ **5/5 绿**（记忆层） |
| ④ **零信任**的**承载级实现**已在（客户端代理 ＋ 双面挂载） | 双面挂载：encephalon `befc606` → `src/ziti.rs`；桌面客户端代理：`shadow-desktop/src-tauri/src/encephalon_http.rs:287`（`d4456745`）；设置面：`shadow-desktop/src/components/settings/ZitiClientCard.tsx`（`ae768414`）；线路层：`ziti-rust/crates/ziti-v2`；判据：`scripts/check-ziti-face.mjs`（`54aaed48`） | ⚠️ 承载级实现已在，**网络本身未跑过**（见第 6 节） |

## 4. 怎么跑起来 / Run it

**前置**：兄弟仓必须放在**与本仓同级**的目录（`../encephalon`、`../synapse`、`../hippocampus`、`../neuron`…）⇒ ⇒ 桌面端的 Rust 侧是 path 依赖（`shadow-desktop/src-tauri/Cargo.toml` 直接依赖 `encephalon` 与 `synapse`，大脑／海马体／叶区／neuron 由 `encephalon` 传递引入）⇒ ⇒ 放错位置 ⇒ ⇒ 依赖解析不到。

### 桌面端（`shadow-desktop/`）

```bash
pnpm install
pnpm tauri dev          # 起桌面端（大脑在主进程内）
pnpm dev:web            # 只跑前端（浏览器壳）
```

校验：

```bash
pnpm exec tsc --noEmit
pnpm exec vitest run
pnpm build:web
cargo check --tests --manifest-path src-tauri/Cargo.toml
```

桌面端是**进程内**跑大脑的（不是独立 sidecar 进程）：它的 Rust 侧直接 path 依赖两个兄弟仓 —— `encephalon` 与 `synapse`；大脑 / 海马体 / 叶区 / neuron 都由 `encephalon` **传递**引入（`encephalon/Cargo.toml` 里才有 `../encephalon`）。克隆后需要把兄弟仓放在**与本仓同级**的目录（`../<repo>`），否则 path 依赖解析不到。
### 移动端（`shadow-mobile/`）

Flutter **3.47.8**（Dart 3.13.7，与 CI 一致）＋ JDK 17 ＋ Android SDK（compileSdk 36、NDK `30.0.14904198`、CMake `3.22.1`）。

```bash
flutter pub get
flutter analyze --no-fatal-infos --no-fatal-warnings
flutter test
flutter build apk --debug        # → build/app/outputs/flutter-apk/app-debug.apk
```

⚠️ APK 里的 `libencephalon.so` 必须**逐 ABI** 备齐（当前只发 `arm64-v8a` 与 `x86_64`）⇒ ⇒ 否则装得上、跑起来却**没有那个运行时**（表现为功能静默消失，不是崩溃）。

### 边缘端（`shadow-esp32/`）

Zephyr 4.4.x ＋ west（`west build`），板级 `esp32s3_devkitc` ⇒ ⇒ 这一端是 **thin client**，模型跑在大脑／neuron 那一侧。详见 [`shadow-esp32/README.md`](shadow-esp32/README.md)。

### 一键起栈（Linux）

[`scripts/start-dev.sh`](scripts/start-dev.sh) 能把整栈拉起来（`--mobile` / `--web` / `--status` / `--stop`）⇒ ⇒ 它是 **bash 脚本**（面向 Linux 那台开发机）⇒ ⇒ Windows 本机请用上面各自端的命令。

## 5. 门与开发流 / Gates & release

- **仓内 118 道** `scripts/check-*.mjs` 闸（含本刀新增的 README 措辞闸）＋ **43 个** workflow（`.github/workflows/`）⇒ ⇒ 「绿」这个字**不含量**：每盏灯的结论都**带分母**（真判 N ｜ 判不了 K ｜ 红 M）。
- **本地跑一道闸**：

```bash
node scripts/run-gate-once.mjs scripts/check-brain-chain.mjs     # 退出码 0 绿／1 红；2（判不了）被转成显眼提示
node scripts/run-gate-once.mjs --strict scripts/check-xxx.mjs    # 原样透传退出码
node scripts/check-readme-claims.mjs --self-test                # 证明这道闸真的会红
```

- **生成物漂移**（改了真相源必须重跑生成器）：

```bash
node scripts/gen_tokens.mjs --check
node scripts/gen_nav.mjs --check
node brand/gen-icons.mjs --check
node brand/gen-avatar.mjs --check
```

- **判读通道**：闸步走 `run-gate-once` ⇒ ⇒ 结论落盘 ⇒ ⇒ `scripts/lib/gate-tally.mjs --report` 汇总 ⇒ ⇒ 「带分母的绿灯」。分母纪律的守门人：`scripts/check-gate-tally-coverage.mjs`（**有闸但没分母**＝新增即错）。
- **发布**：推 `v*` 标签 ⇒ ⇒ [`.github/workflows/release.yml`](.github/workflows/release.yml) 先过 Rust 防线（`cargo check` / `test` / `clippy`）⇒ ⇒ 三个桌面平台的 Tauri 包 ＋ Android APK ⇒ ⇒ 同一个 Release（[Releases 页面](https://github.com/iBLOC/shadow/releases/latest)）⇒ ⇒ 桌面端自动更新从该页取 `latest.json`。
- **加一道新闸的规矩**（本刀自己就是这么加的）：① 接线面**独立成 workflow**（`ci.yml` 是共享文件）⇒ ⇒ ② 闸步走 `run-gate-once` ＋ ③ job 有分母汇总 ＋ ④ 闸自带 `--self-test`（含负控）。

## 6. 已知缺口（三档）

### 6.1 ✅ 已具备可承诺

就是第 3 节那四件事 ⇒ ⇒ 本节不重复列，避免两处各判各的。

### 6.2 🟡 规划中（未上线：依赖哪一笔提交）

- **局域网内**从家里那台机器取模型文件 —— 🟡 **规划中**（模型文件分发：清单面、Range 字节面、种子节点选择、架构／版本前置判定都还没有）⇒ ⇒ 可写「设计已定稿」，**不能写「已能共享」**（设计稿 `1e216a6a` §5.1）。
- **跨网络推理路由**（把请求送到对端那台大脑去算）—— 🟡 **规划中**（共享授权闸、算力节点选择、过载降级都还没有）（设计稿 `1e216a6a` §5.2）。
- **公共记忆区**／私人记忆区（按人分公私区）—— 🟡 **规划中**（已提交树里没有可见域字段：记忆只有 `tenant_id` 一维）（设计稿 `1e216a6a` §5.3）。
- 两台大脑互相发现 —— 🟡 **规划中**（那条链 2026-12-04 已整条删除，闸翻成**负向锚**：`scripts/check-lan-discovery.mjs`，`a43f501e`）。
- 配对 / 按能力项的授权 / 网络白名单 / 多人共用一台推理实例的隔离与配额 —— 🟡 **规划中**（设计稿 §2.4／§2.5／§6）。
- 独立服务端对局域网的**入站鉴权** —— 🟡 **规划中**（现在只有一层 CORS，没有入站令牌校验）。
- 大脑的 ACL 控制面接线、一台机器多账号 —— 🟡 **规划中**（`src/acl` 已提交但**未接线**）。
- 零信任的 enrollment（发身份文件）与「不可用时显式失败」 —— 🟡 **规划中**。

### 6.3 ⚪ 未测到 ＋ 原因

- **零信任网络本身本仓一次都没跑过**（今天没有 controller ＋ edge router）⇒ ⇒ 只能说「承载级实现已在，网络未验」，**不能写成「已通」**（`encephalon@befc606` → `src/ziti.rs` 模块头自陈）。
- **一处已登记的跨租户回落**：海马体自陈「`GraphDecisionStore::get` 在本租户未命中时回落扫描所有租户」⇒ ⇒ `GET /api/decisions/{id}` 仍可能返回他人的决策 ⇒ ⇒ **隔离性今天不能这么承诺**（`hippocampus@bac063c` → `hippocampus-server/src/auth.rs:86-92`）。
- **注入侧没有二次过滤**：检索侧按租户过滤了，但注入前没有第二道可见域过滤 ⇒ ⇒ 这是「公共区／私人区」落地时必须补的那一格。
- **ESP32 固件的单元测试为零**（`tests/` 目录不存在）⇒ ⇒ 那一端只过 `west build`。
- **本刀还没上 CI** ⇒ ⇒ 本刀所有读数都是**主机级**／**CI 布局级** ⇒ ⇒ 不许说「CI 上它绿了」。

## 7. 文档索引

| 文档 | 内容 |
|---|---|
| [`AGENTS.md`](AGENTS.md) | **唯一知识库（canonical）**：台账、架构决定、坑、验证记录。**改动前先读它。** |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | 平台架构：链路、组件职责、端口、协议。 |
| [`docs/superpowers/architecture/INDEX.md`](docs/superpowers/architecture/INDEX.md) | 架构文档索引（多数是带日期的快照）⇒ ⇒ **先看它再点进任何一份**。 |
| [`docs/superpowers/specs/`](docs/superpowers/specs/) · [`plans/`](docs/superpowers/plans/) · [`scenarios/`](docs/superpowers/scenarios/) | 历史设计记录（描述的是**当时**的决策，不是现状）。 |
| `docs/superpowers/landing/2026-12-11-landing-user-stories-family-lan-sharing.md` | 落地页用户故事底稿（逐能力标注状态与出处）—— **未上线**：依赖 `6fa26425`（分支 `feat/landing-user-stories-20261211`）。 |
| `landing/` ＋ `scripts/check-landing-claims.mjs` | 对外落地页与其措辞闸 —— **未上线**：依赖 `b8668251`（分支 `feat/landing-page-20261211`）。 |

> 现状与历史记录冲突时，以 `AGENTS.md` ＋ `ARCHITECTURE.md` 为准。

## 8. 许可与联系

- **许可**：仓根**当前没有** `LICENSE` 文件（`git ls-files` 里只有第三方目录自带的许可）⇒ ⇒ 许可条款**待定** ⇒ ⇒ 本 README **不代声明**。
- **联系**：GitHub 组织 `iBLOC` —— 问题与讨论走本仓的 Issues／Discussions；下载与发行走 [Releases 页面](https://github.com/iBLOC/shadow/releases/latest)。

## 9. 贡献 / Contributing

改动前先读 [`AGENTS.md`](AGENTS.md)。跨端改动要**同时**改两端并跑齐第 5 节的守门员；生成物（token／导航／图标／虚拟形象）改完必须重跑生成器，CI 会查漂移。**每一条对外承诺都要有出处**（文件 ＋ 提交 ＋ 代码位置）—— 这一条由 `scripts/check-readme-claims.mjs` 钉住。
