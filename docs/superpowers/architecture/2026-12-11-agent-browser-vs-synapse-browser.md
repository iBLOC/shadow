# agent-browser 的「内置管理器」逐项取证 ＋ synapse 能不能纯 Rust 做跨平台浏览器 ＋ 与我们既有方案的同口径对比

> 2026-12-11 · iBLOC/shadow · 「看一下 agent-browser 这个开源项目是如何实现内置管理器的；纯 Rust 实现 synapse 中能否实现跨平台浏览器；之前有个方案了，对比一下」
> 取证日期 **2026-12-11**（本文所有外部断言的抓取日）· 本轮**只评估、不实现**：仓内除本文件、索引与台账外**没有一行产品代码改动**，**没有新增任何依赖**，**没有跑过 agent-browser**。

---

## 0. 口径与来源纪律（先说清这份文档凭什么）

| 条 | 口径 |
|---|---|
| **事实源** | agent-browser 官方仓库 [`vercel-labs/agent-browser`](https://github.com/vercel-labs/agent-browser)（`main`，HEAD `ddf1e81`，最新 release **v0.45.0**，发布 **2026-11-25**）的一手文件：README／LICENSE／package.json／`cli/Cargo.toml`／`cli/src/**`／`docs/content/docs/**`／`.github/workflows/release.yml`／CHANGELOG |
| **抓取通道** | `api.github.com` contents API（直连可用）→ 逐文件 base64 解码**落盘**再本地检索；`raw.githubusercontent.com` 直连与经代理（`127.0.0.1:7898`）**均 SSL 握手失败** ⇒ 未取到 ⇒ 改走 API 通道（未改用户 git 配置） |
| **二手** | 中文博客／聚合站**一律不进断言**；本轮**未采用任何二手来源** |
| **官方自报 vs 第三方复现** | 分开标注。本文对 agent-browser 的**体积／内存／冷启动数字全部是「官方自报」**（出自它自己的 CHANGELOG）⇒ ⇒ **第三方复现未查到**（原因：无人公开复现其自测基准）⇒ ⇒ 不许当已验证事实 |
| **我们仓侧** | 只描述**已提交**行为，每条给**文件＋行号／commit**；未查到的写「未查到＋原因」 |
| **人日** | **估算**，口径写在 §7.4；不是承诺 |
| **本轮不做** | 不构建、不安装、不运行 agent-browser；不动兄弟仓任何文件；不改主检出在飞面 |

---

## 1. 结论先行（五条）

1. **agent-browser 的「内置管理器」今天确实是纯 Rust 的** —— 官方 CHANGELOG **v0.20.0**（commit `235fa88`）逐字：「**100% native Rust** — Removed the entire Node.js/Playwright daemon. The Rust native daemon is now the only implementation. No Node.js runtime or Playwright dependency required.」（**线索里「默认 Node(Playwright) daemon」已过期**：那是 v0.20.0 之前；更早的版本里它是 `--native` 实验开关）。
2. **但「纯 Rust」有四个残余面**：npm 启动器（仅首次）、Next.js Dashboard、**iOS 走 Appium/XCUITest（要 Node）**、构建/发布链（pnpm＋Node 24）。**iOS 那条最要紧** ⇒ ⇒ 「纯 Rust 跨五平台」这句话在 iOS 上**不成立**。
3. **synapse 能不能纯 Rust 做跨平台浏览器** —— 分两层：**❶ 自研浏览器内核＝不能**（JS 引擎自研＝V8 级工作量）；**❷ 用 Rust 驱动现成内核＝能**，而且**我们已经做了一半**：synapse `src/tools/web/` 已是「Rust 门面 ＋ 外进程 Rust 引擎（obscura）＋ SSRF 门 ＋ 摘要钉死」的完整只读网页能力面，端脑那一侧的接线也已提交。**真正缺的不是浏览器，是「交互（填表/点击）」与「凭据 vault」**。
4. **「之前的方案」在仓内找到了**（不是一个，是四条已提交的东西）：synapse 的 web 能力面 ＋ 端脑 `web_provider` 接线 ＋ shadow 的引擎起停/L4 演练脚本 ＋ 桌面端 vendored 的 Rust WebDriver 插件（但那个驱动的是**自家 Tauri app 的 WebView**，不是浏览网站）。
5. **⚠️ 订正一条已入账本的旧结论**：Nod 对比文档（`2026-12-11-agent-landscape-nod-comparison.md` §5 L2）写「我们今天没有网页操作面」——**在服务端不成立**（我们已有 `web_fetch`/`web_read` 且有真机读数）。成立的是「**没有交互面、没有凭据面**」⇒ ⇒ 那条 L2（`secret_ref` 协议）的前置不是「先立浏览器面」，而是「先解锁 `web_act` 两道锁 ＋ 补 vault」。

---

## 2. agent-browser 的「内置管理器」逐项：怎么实现的、哪部分是 Rust

> 「内置管理器」＝ CLI ＋ 后台守护进程 ＋ 浏览器 ＋ 安全/会话/凭据四层，本节逐项拆。
> **语言标签口径**：**Rust 实现** ＝ 该能力在 Rust 侧完整实现；**Node 实现** ＝ 该能力只在 Node 侧；**两者都有** ＝ 两个实现都在；**未查到** ＝ 官方一手源里没找到。

| # | 面 | 实现方式（官方口径） | 语言 | 来源 |
|---|---|---|---|---|
| 1 | **CLI 前端** | `bin/agent-browser.js`：按平台/架构找原生二进制 → 必要时 `chmod 755` → `linkNative()` **把包管理器的 bin 入口改指向原生二进制** → `spawn`。官方注释逐字：首次之后「later invocations skip Node.js entirely」 | **两者都有**（Node 只作一次性启动器 ＋ 实际 CLI 是 Rust） | `bin/agent-browser.js`（逐字注释） |
| 2 | **守护进程模型** | 每个 `--session` **一个 daemon ＋ 一个浏览器**；Unix 用 **unix domain socket**，Windows 用 **TCP**（只写 `.port` 文件，没有 `.sock`）；socket 目录 `~/.agent-browser`；CLI 首条命令自动起 daemon | **Rust 实现** | `cli/src/native/daemon.rs:40-63`（`bind_listener`／`SessionFile::Socket`）；README「How it works」 |
| 3 | **生命周期：空闲退出** | 默认**空闲 1 小时** → 保存已配置的 restore state → 关浏览器 → 退出；`AGENT_BROWSER_IDLE_TIMEOUT_MS=0` 恢复常驻；**headed／用户附加的浏览器永不自动关**；provider 托管的云浏览器可清理 | **Rust 实现** | CHANGELOG「The daemon now ships a **default idle timeout of 1 hour**…」；`cli/src/native/daemon.rs:325-332`（`remaining_idle_timeout`／`arm_idle_sleep`）；`cli/src/session_settings/mod.rs` 的 `DEFAULT_IDLE_TIMEOUT_MS` |
| 4 | **生命周期：并发准入** | 目录级 **admission lock**（3 秒超时）＋ 最大 daemon 数上限（`admission::limit_from_env`） | **Rust 实现** | `cli/src/admission.rs:3-98`（⚠️ 这是**进程数闸**，**不是**动作审批闸，别混） |
| 5 | **浏览器二进制下载** | `agent-browser install` 读 Chrome for Testing 的 **last-known-good-versions-with-downloads.json**，取 **Stable** 渠道的下载 URL，下载并解压到本机缓存目录；**浏览器不随包** | **Rust 实现** | `cli/src/install.rs:8`（URL 常量）、`:254-296`（`fetch_download_url` 取 `channels.Stable`） |
| 6 | **平台前置** | macOS < 13 拒绝下载 Chrome（并给出手工装 Chrome 的指引）；Linux 需 `install --with-deps` 装系统库（root 直接调包管理器，非 root 用 sudo） | **Rust 实现**（调用系统工具） | `cli/src/install.rs:187-237`（`validate_macos_version`／`check_macos_version`）；`docs/content/docs/installation.mdx` |
| 7 | **会话与 profile** | `--session <名>`＝命名会话（各有 daemon＋浏览器）；`--profile <dir>`＝复用 Chrome profile（**改 profile 会重启浏览器，daemon 继续跑**）；`--state`/`--restore` 存 cookies／localStorage；`--state` 曾「配了不生效」，后修复 | **Rust 实现** | `docs/content/docs/sessions.mdx`；CHANGELOG（`--state` 未接上 ⇒ 已修，#1241） |
| 8 | **附加外部浏览器** | `--cdp <port/url>`／`--auto-connect`／`connect`；共享一个 Chrome 时按 **CDP target id** 记住自己的 tab（`--pin-tab` ⇒ tab 被外部关掉时报 `tab_gone` 而不是默默换邻居） | **Rust 实现** | `docs/content/docs/cdp-mode.mdx`；CHANGELOG「persistent session-to-tab binding」 |
| 9 | **安全设置的持久化** | `--allowed-domains`／`--action-policy`／`--confirm-actions` 写在 socket 目录的 **owner-only** 文件 `<session>.settings`，**在新值生效前**先落盘 ⇒ daemon 崩溃／被 kill／升级都不静默丢围栏；文件解析失败 ⇒ daemon 拒启动；Unix 上别人可读 ⇒ 拒启动 | **Rust 实现** | `docs/content/docs/sessions.mdx`（安全设置段逐字） |
| 10 | **auth vault（凭据不进模型上下文）** | `cli/src/native/auth.rs`：**AES-GCM**；密钥取 `AGENT_BROWSER_ENCRYPTION_KEY`（64 位 hex）或 `~/.agent-browser/.encryption-key`；文件权限 Unix `600`/`700`、Windows 用 `icacls` 限当前用户；**凭据不过 daemon 的 IPC 通道**（CLI 本地处理 vault 操作）；`auth login` 由 CLI 把凭据**打进页面**，模型只看到结果 | **Rust 实现** | `cli/src/native/auth.rs:57-98`；`docs/content/docs/security.mdx:24,44,96` |
| 11 | **domain allowlist** | `--allowed-domains` 拦**导航／子资源／WebSocket／EventSource／sendBeacon**；Chromium 会话里**禁 WebRTC peer connection**（防 STUN/TURN 绕过 HTTP 拦截）；**与 `--cdp`／`--auto-connect`／`--profile`／`--restore`／`--state` 互斥**（那些面下无法保证围栏）；**iOS／Safari／Ladybird 不支持**；官方自认「**不是 OS 防火墙**」 | **Rust 实现** | `docs/content/docs/security.mdx:27,36,37`；`skill-data/core/references/trust-boundaries.md` |
| 12 | **action policy／确认门** | `--action-policy`（按**动作类别** allow/deny，类别映射到具体动作，如 `click` 覆盖 `dblclick`/`tap`）；`--confirm-actions`（危险动作先问）；`--confirm-interactive`：**非 TTY 一律自动拒**、**60 秒不答自动拒** | **Rust 实现** | `cli/src/native/policy.rs`（`ACTION_CATEGORIES`）；`docs/content/docs/security.mdx:28,41-42` |
| 13 | **content boundary（防提示注入）** | `--content-boundaries`：用**每进程 CSPRNG nonce** 的结构化标记分隔「可信工具输出」与「不可信页面内容」；官方自认「defense-in-depth，依赖编排方尊重标记」 | **Rust 实现** | `docs/content/docs/security.mdx:26,38`；`skill-data/core/references/trust-boundaries.md:23` |
| 14 | **快照与 `@eN` ref** | `snapshot` 出**无障碍树** ＋ 每个元素一个 ref；**元素存活则 ref 存活**；元素被替换／页面或 iframe 被导航 ⇒ **ref 失效且不复用 id**，用旧 ref 会报「Ref @eN is from a document that is no longer loaded」；同名歧义 ⇒ **动作失败而不是猜**；`back`/`forward` 命中 bfcache 时旧 ref 仍有效（Chrome 每 tab 缓存 6 个文档） | **Rust 实现** | `docs/content/docs/snapshots.mdx`（Ref lifecycle 段）；`cli/src/native/snapshot.rs` |
| 15 | **MCP server** | `agent-browser mcp` 起 **stdio** MCP server；工具面＝**全量命令面**（官方 CHANGELOG 早期条目逐字：「Supports **150+ commands**」）；官方仓内 MCP 工具清单文件 `packages/@agent-browser/sandbox/mcp-tools.json` = **163,165 字节**（官方自报） | **Rust 实现** | `cli/src/mcp.rs`（441,596 字节）；`packages/@agent-browser/sandbox/mcp-tools.json` |
| 16 | **引擎（浏览器内核）** | 默认 **Chrome for Testing**；另有 **Lightpanda**（Zig，CDP）、**Obscura**（**Rust ＋ 真 V8**，CDP）、**Firefox**（WebDriver **BiDi**，Rust 客户端）、**iOS Safari**（Appium/XCUITest）、云 provider（Browserbase／Browserless／Browser Use／Kernel／AgentCore） | **Rust 实现**（**iOS 那条除外**） | `docs/content/docs/engines/{chrome,lightpanda,obscura,firefox}.mdx`、`docs/content/docs/ios.mdx` |
| 17 | **跨平台分发** | 原生二进制：**macOS arm64/x64、Linux x64/arm64（glibc ＋ musl）、Windows x64-msvc**；npm 按平台装对应的 `@agent-browser/cli-*` 可选依赖（7 个平台包）；另有 Homebrew 与 cargo 两条路 | **Rust 实现** | `packages/@agent-browser/cli-*`；`.github/workflows/release.yml`（平台矩阵） |
| 18 | **Dashboard（观测面板）** | `packages/dashboard` 是 **Next.js** 应用 | **Node 实现** | `packages/dashboard/package.json` |
| 19 | **构建/发布链** | `pnpm build:source` 先建 dashboard 再建原生 CLI；cargo install 路径也要求 Node 24 ＋ pnpm 11 ＋ Rust | **两者都有** | `package.json` scripts；`docs/content/docs/installation.mdx` |

### 2.1 「纯 Rust」到哪一步 —— 残余的 Node 面清单（不许含糊）

| 残余面 | 是什么 | 严重度 |
|---|---|---|
| **npm 启动器** | `bin/agent-browser.js`（2963 字节 Node）。**首次**跑之后把包管理器的 bin 入口改指向原生二进制 ⇒ 之后完全不过 Node | 低（一次性） |
| **Dashboard** | Next.js（`packages/dashboard`）。要观测面板 ⇒ 就要 Node | 中（可选功能） |
| **iOS 路径** | `docs/content/docs/ios.mdx` 逐字要求 `npm install -g appium` ＋ `appium driver install xcuitest`；真机还要 **Apple 证书签 WebDriverAgent**。Rust 侧只有**客户端**（`cli/src/native/webdriver/{ios.rs,appium.rs}`） | **高**（⇒ 「纯 Rust 跨五平台」在 iOS 上**不成立**） |
| **构建/发布** | pnpm ＋ Node 24 ＋ Rust（源码构建） | 低（只影响构建机） |
| **周边 TS 资产** | `skills/`、`evals/`、`benchmarks/`、`examples/`、`docs/`（Next.js 文档站） | 低（不参与运行时） |

### 2.2 官方自报的性能数字（⚠️ **官方自报，第三方复现未查到**）

| 指标 | Node daemon 时代 | Rust daemon | 出处 |
|---|---|---|---|
| 安装体积 | 710 MB | **7 MB**（**99×**） | CHANGELOG v0.20.0 |
| daemon 内存 | 143 MB | **8 MB**（**18×**） | 同上 |
| 冷启动 | 1002 ms | **617 ms**（**1.6×**） | 同上 |

⚠️ 这三个数是它**自己测自己**；我们**没有复现**，也不该当已验证事实引用。

### 2.3 许可

| 面 | 事实 | 来源 |
|---|---|---|
| README 徽章 | 逐字「License: **Apache-2.0**」 | README |
| 仓库根 `LICENSE` | Apache License 2.0 全文（10,931 字节） | `LICENSE` |
| `package.json` | `"license": "Apache-2.0"` | `package.json` |
| `cli/Cargo.toml` | `license = "Apache-2.0"` | `cli/Cargo.toml` |
| ⇒ ⇒ **四处一致** | Apache-2.0：可商用、可修改、须保留版权与 NOTICE | — |
| ⚠️ 附带第三方资产 | `cli/src/native/a11y/` 内含 **axe-core**（自带两份 LICENSE） | `cli/src/native/a11y/LICENSE-axe-core*.txt` |

### 2.4 ⚠️ 一个决定性的形态事实：**它是 CLI，不是库**

`cli/Cargo.toml` **没有 `[lib]` 节**，仓内也**没有 `cli/src/lib.rs`** ⇒ ⇒ 它只发布**二进制**（crates.io 上的 `cargo install agent-browser` 同样只装可执行文件）。
⇒ ⇒ **我们不能在 synapse 里「`use agent-browser::…`」** ⇒ ⇒ 想要它的能力，只有三条路：**当外部进程调它**（CLI/MCP 文本协议）／**fork/vendor 它的源码**（要自己背 Apache-2.0 与维护成本）／**自己按它的协议形状写**。这一条决定了 §7 的推荐。

---

## 3. synapse 能不能纯 Rust 做跨平台浏览器（两层，不混）

### 3.1 ❶ 自研浏览器内核（排版引擎／JS 引擎／网络栈）—— **不能**

| 理由 | 依据 |
|---|---|
| JS 引擎自研＝V8／JSC／SpiderMonkey 级工作量（数十万行 ＋ 多年），而且要过的不是「能跑」，是「跟现代网页兼容」 | 通用工程事实；**反证就在官方文档里**：agent-browser 自己**没有**自研内核，而是去接 Chrome／Firefox／Lightpanda／Obscura |
| 纯 Rust 的引擎**并不等于**不用 JS 引擎 —— Obscura 逐字：「a headless browser engine written in Rust. It runs real JavaScript through **V8**」（⇒ Rust 只换外壳，V8 仍是 C++） | `docs/content/docs/engines/obscura.mdx`（官方一手） |
| ⇒ ⇒ 结论：**自研内核＝不能**（在我们要的工期与人力下）；**正确的纯 Rust 形态＝「Rust 客户端 ＋ 现成内核」** | — |

### 3.2 ❷ 用 Rust 驱动现成内核（CDP／WebDriver／系统 WebView）＋ 进程与会话管理 —— **能**，逐平台

| 平台 | 结论 | 路线 | 依赖与代价 | 依据 |
|---|---|---|---|---|
| **Windows** | **能** | ❶ Rust CDP 客户端 → Chrome for Testing（随包或下载）；❷ 系统 WebView2 → W3C WebDriver | ❶ 要随包一个 Chromium（体积大，官方**未给** Chrome 体积数 ⇒ 未查到）；❷ 要求系统已装 WebView2 Runtime | ❶ `cli/src/install.rs` ＋ release.yml（`x86_64-pc-windows-msvc`）；❷ 我们仓内 `shadow-desktop/src-tauri/vendor/tauri-plugin-wdio-webdriver/src/platform/windows.rs`（MIT，已提交） |
| **macOS** | **能** | ❶ Chrome for Testing（**x64 ＋ arm64 两套**）；❷ 系统 WKWebView | ❶ macOS < 13 官方**拒下载** Chrome；❷ 要 Xcode | `cli/src/install.rs:187-237`；release.yml（两套 darwin 目标）；wdio 插件 `src/platform/macos.rs` |
| **Linux** | **能** | ❶ Chrome for Testing（**有 musl 静态目标**）；❷ Firefox via **WebDriver BiDi**（Rust 客户端）；❸ 系统 WebKitGTK | ❶ 要 `install --with-deps` 装系统库；❷ 要系统装 Firefox（或 Zen）；❸ 要系统 WebKitGTK | `.github/workflows/release.yml`（gnu ＋ musl 四目标）；`docs/content/docs/engines/firefox.mdx` |
| **Android** | **能，但受限** | ❶ Android 系统 WebView（**版本随设备碎片化**）＋ Appium/UIAutomator2（**要 Node**）；❷ ADB ＋ CDP 通道 | ⚠️ **官方 agent-browser 未查到 Android 引擎或 Android 原生二进制** ⇒ ⇒ 这条是我们的推断，不是官方口径；真机自动化现实路径依赖 Appium（Node） | `docs/content/docs/engines/` 只有 chrome/firefox/lightpanda/obscura/ladybird/eve ⇒ **未查到 Android**；我们仓内 wdio 插件有 `src/platform/android.rs`（已提交） |
| **iOS** | **能，但代价最高** | Appium ＋ **XCUITest**（**要 Node**）或 XCUITest 原生；驱动系统 Safari／WKWebView | iOS **不允许第三方浏览器引擎** ⇒ ⇒ 只能驱动系统 WebView；真机要 **Apple 开发者证书**签 WebDriverAgent；官方自报首启 30–60 秒 | `docs/content/docs/ios.mdx`（官方一手，逐字）；agent-browser iOS 侧 Rust 只有客户端 `cli/src/native/webdriver/ios.rs` |

### 3.3 synapse 现状取证（**只列已提交**，文件＋行号）

| 面 | 事实 | 位置 |
|---|---|---|
| **网页能力面本体** | `web_fetch`／`web_read`／`web_act` **三个自有名工具**（引擎那 38 个 `browser_*` 名字**一个都不许露出来**，防与 Playwright MCP 撞名） | `synapse/src/tools/web/mod.rs:193`（`web_fetch`）、`:280`（`web_read`）、`:344`（`web_act`）、`:461`（`register_all`）；撞名与预算理由见 `mod.rs:1-30` |
| **引擎是外进程** | 契约逐字：「引擎是**外进程**，本仓**不 vendor** 它的代码」 | `synapse/src/tools/web/engine.rs:3-5` |
| **引擎协议** | obscura 的 **MCP over HTTP**（端点形如 `http://127.0.0.1:3111/mcp`）；走 HTTP 而非 stdio 的原因写在注释里 | `synapse/src/tools/web/engine.rs:405-431` |
| **参数名逐字对过真 schema** | 记录了四处对不上（`text` vs `value`、`select` 收 selector 不收 ref、`scroll` 方向、`form` 收数组），并写明「**静默做错事比报错更坏**」 | `synapse/src/tools/web/engine.rs:8-40` |
| **ref 语义** | 引擎的 ref **按导航纪元编号**（`e4-1`），换页即过期 | `synapse/src/tools/web/engine.rs:35-42` |
| **门（SSRF）** | 字面私网／环回／link-local／云元数据一律拒；**探测**到 fake-IP 解析器时**只**放开 benchmark 段；规则复用 `wasm::host_http::ip_is_disallowed_with` | `synapse/src/tools/web/policy.rs:1-30,60-95` |
| **只读优先** | 交互动作默认**关**（`WebPolicy::allow_interactive` 默认 false）⇒ 端脑无确认流时交互＝被拒 | `synapse/src/tools/web/mod.rs:60-88,124-132` |
| **分发链钉死** | obscura **v0.2.7** 的 **20 个发行资产 sha256 逐条钉死**（含 stealth/no-render 变体） | `synapse/src/tools/web/engine_binary.rs:26-56` |
| **出成 MCP server** | MCP server 名 `shadow-web`，三个工具；端脑注册它就能用 | `synapse/src/tools/web/server.rs:19-31` |
| **命名空间注册** | `router.register_namespace("web")` | `synapse/src/skills/namespace.rs:207` |
| **提交状态** | synapse：commit `8e2baae`（2026-11-18，「收口在飞面 … ＋ web 工具族」），`git status` 对 `src/tools/web` **干净** | `git log -- src/tools/web` |
| **端脑那一侧的接线** | `src/tools/web_provider.rs`（**已提交**：commit `48e20fa`，2026-11-18，master HEAD `ef00cce`）：配置面／环境变量门控、**没端点就明说 SKIP**（不挂载＝模型看不见用不了的工具）、provider **只列 `web_fetch`/`web_read`** | `telencephalon/src/tools/web_provider.rs` |
| **两道锁（今天交互不可用）** | ① `web_act` 不在 `ToolPolicy.allowed`；② provider 不列它 —— 因为**端脑没有交互确认流** ⇒ ⇒ `NeedsConfirmation` 等于被拒 | 端脑 `AGENTS.md` 2026-11-16 条（台账原文：「`web_act` 两道锁（白名单不含、provider 不列）⇒ ⇒ 端脑**交互确认流**还是没有」） |
| **真机读数（L4）** | 真端脑 ＋ 真引擎（obscura，3117 端口）＋ 真模型 ⇒ ⇒ **模型自己调了 `web_fetch`**（`CUSTOM(telencephalon_tool_result)`，`name=web_fetch`，`ok=true`）⇒ ⇒ 负控：另一台**没有 web 能力**的端脑 ⇒ ⇒ **零条**工具事件，模型明说「当前会话未提供 `web_fetch` 工具」⇒ ⇒ **差分证明不是背出来的** | 端脑 `AGENTS.md` 2026-11-16 条 ④；shadow `shadow-desktop/AGENTS.md` ⑨（真 SSE 字节落盘 1148 字节，DOM 上 `data-testid="tool-output-web_fetch"` 真画出来了） |
| **引擎起停（宿主侧）** | `scripts/start-obscura-web-engine.ps1`（起 `obscura mcp --http --port`，并**显式警告** `OBSCURA_ALLOW_PRIVATE_NETWORK=1` 这个逃生口「全有全无 ⇒ 连 169.254.169.254 也会真去连 ⇒ 门面那一层必须更严」）；`scripts/run-l4-web-live-drill.ps1`（L4 真机演练） | 两者**均已提交**（`git ls-files scripts`） |
| **进程管理能力** | synapse 自己的进程面只有两处：`mcp/stdio_client.rs`（std::process Command）与 ACP 客户端注释 ⇒ ⇒ **还没有**「起一个浏览器进程并管它生命周期」的能力 | `synapse/src/mcp/stdio_client.rs:3,40`；`synapse/src/acp/mod.rs:21` |

---

## 4. 「之前的方案」：仓内找到了什么，逐条对比

### 4.1 找到了（**已提交**的东西，不是设想）

| # | 方案 | 形态 | 已做到哪 | 出处 |
|---|---|---|---|---|
| **甲** | **synapse 的 web 能力面**（`src/tools/web/`） | Rust 库 ＋ **外进程 Rust 引擎**（obscura，MCP over HTTP） | 三个自有名工具 ＋ SSRF 门 ＋ 只读优先 ＋ 摘要钉死 ＋ 运行时自省（缺能力就报缺） ＋ 截断 | `synapse/src/tools/web/**`（commit `8e2baae`） |
| **乙** | **端脑 `web_provider` 接线** | Rust 模块 | env/配置双源门控 ＋ 没端点就 SKIP ＋ provider 只列只读两工具 ＋ 9 条判据 ＋ 变异两处当场红 | `telencephalon/src/tools/web_provider.rs`（commit `48e20fa`） |
| **丙** | **shadow 侧引擎起停 ＋ L4 演练** | PowerShell | 起停 obscura ＋ 钉住回环端点 ＋ 真模型真 SSE 落盘 | `scripts/start-obscura-web-engine.ps1`、`scripts/run-l4-web-live-drill.ps1` |
| **丁** | **桌面端 vendored Rust WebDriver 插件** | Rust 插件（MIT，v1.4.0，49 个文件已提交） | 47 个 W3C WebDriver 端点 ＋ 平台文件 windows/macos/linux/**android**/**ios** ⇒ ⚠️ **它驱动的是自家 Tauri app 的 WebView**（WKWebView／WebView2／WebKitGTK），**不是浏览任意网站**；README 自己写着「Never include it in production builds」 | `shadow-desktop/src-tauri/vendor/tauri-plugin-wdio-webdriver/` |
| **戊** | **桌面端 Playwright／WDIO／tauri-driver** | TS 测试栈 | ⚠️ **只做 e2e 测试，不进产品面**；且 2026-09-25 评估记「**0 个 workflow 跑 e2e**」 | `docs/superpowers/architecture/2026-09-25-e2e-coverage-assessment.md` |
| **己** | **文档里的「L2 凭据那半」**（`secret_ref` 协议） | 设计稿 | 15–20 人日；⚠️ 该文写「前置是浏览器／网页能力面立项」⇒ ⇒ **本文已订正这个前置**（§1.5） | `docs/superpowers/architecture/2026-12-11-agent-landscape-nod-comparison.md:227,259` |

### 4.2 没找到（明确写清搜了哪些面）

| 搜的面 | 搜法 | 结论 |
|---|---|---|
| shadow 仓 `docs/superpowers/{architecture,specs,plans,scenarios}/` | 关键词 `browser｜CDP｜WebDriver｜Playwright｜网页操作面｜浏览器能力面` | **无**任何「CDP 客户端方案」「自研内核方案」「引入 agent-browser 方案」的设计稿；命中的都是**测试栈**（e2e 评估）或**UI 语义**（ontology browser） |
| shadow 仓 `scripts/` | 同上关键词 ＋ `obscura` | 只有**起引擎**与**L4 演练**两个脚本（丙），没有浏览器客户端代码 |
| synapse 仓 `src/` ＋ `docs/` | 同上关键词 | 只有 `src/tools/web/**`（甲）；**没有** CDP 客户端、没有内核、没有移动端引擎适配 |
| 端脑仓 `src/` | 同上关键词 | 只有 `src/tools/web_provider.rs`（乙） |
| 仓内 `agent-browser` 字样 | `git ls-files` 全仓 | **零命中**（⇒ 我们今天没有任何 agent-browser 相关代码或文档） |

---

## 5. 同口径对比表（四条候选路线）

> 人日口径见 §7.4。「体积」一栏只填**官方自报**或**我们已量**的，别的写「未量」。

| 维度 | ❶ **agent-browser 原样接**（当 MCP／CLI 外进程） | ❷ **synapse 自写 Chrome(CDP) 引擎** | ❸ **vendor/fork agent-browser 的 Rust CDP 客户端** | ❹ **维持 obscura ＋ 补交互与凭据（推荐）** |
|---|---|---|---|---|
| **形态** | 外部可执行文件 ＋ stdio MCP（**CLI，不是库**） | Rust crate（synapse 内） | Rust crate（抄它的实现，Apache-2.0 义务随身） | 沿用现有 `WebEngine` trait ＋ obscura |
| **运行时依赖** | **Node（iOS 路径必需）／dashboard 必需**；Chrome for Testing 另下；appium＋Xcode（iOS） | 无 Node；**随包或下载一个 Chromium** | 无 Node；**随包或下载一个 Chromium** | 无 Node；**随包 obscura（已钉 20 个资产摘要）** |
| **体积** | CLI **7 MB**（官方自报）＋ Chrome（**官方未给数 ⇒ 未查到**） | Chromium 体积**未量**（随包口径） | 同 ❷ ＋ 源码维护成本 | obscura 体积**未量**；**今天已经在装**（脚本 + 摘要） |
| **跨平台** | macOS/Linux/Windows 原生二进制 ✅；**Android 未查到**；**iOS 要 Node** | 桌面三平台 ✅；Android/iOS 要另配 | 同 ❷ | 现状＝桌面三平台（obscura 资产含 linux/macos/windows × x64/arm64）✅；移动端未做 |
| **凭据隔离** | ✅ **强**（vault 在它那边，凭据不过 IPC）——但**审计权在它手里**，我们的「秘密不进日志/不进上下文」闸接不到它的内部 | ⚠️ 我们自己写（工作量在 ❷ 里） | ⚠️ 同 ❷ | ⚠️ **今天没有**（这正是 L2 那半） |
| **许可** | Apache-2.0 ✅（四处一致） | 我们自己的代码 | Apache-2.0 ＋ **须保留版权/NOTICE** ＋ 背维护分叉 | obscura：仓内只钉了**资产摘要**，**其许可条款本轮未核** ⇒ ⚠️ 未查到 |
| **纪律契合度** | ⚠️ **工具面太大**：官方 150+ 命令；我们端脑 `ToolPolicy.allowed` 是**硬编码集合**且有测试要求「白名单 ⊆ 真 server 工具清单」⇒ ⇒ 接它＝改白名单体系 ＋ 预算事故（我们的 obscura 面 38 工具/13,260 字符已被压成 3 个） | ✅ 高（形状自己定） | ⚠️ 中（背分叉 ＋ 上游 0.x 工具名会变——**这正是我们当初把 obscura 压成三工具的原因**） | ✅ **最高**（形状已经是我们自己的） |
| **人日（估算）** | **12–20**（包一层 ＋ 白名单改造 ＋ 凭据策略对齐 ＋ 归因审计） | **15–25**（CDP 客户端 ＋ 快照/ref ＋ 动作层 ＋ 跨平台打包） | **20–30**（❷ ＋ 分叉维护 ＋ 同步上游） | **交互 10–15 ＋ 凭据 15–20 ＋ （可选）Chrome 引擎 15–25** |

---

## 6. 三档结论

### 6.1 我们已有（不必再评估，直接用）

| 项 | 出处 |
|---|---|
| 网页能力面的**形状**（三个自有名工具 ＋ 引擎名字不外露 ＋ 上下文预算纪律） | `synapse/src/tools/web/mod.rs:1-30` |
| **SSRF 门**（比引擎自身更严 ＋ fake-IP 口径 ＋ 规则复用） | `synapse/src/tools/web/policy.rs` |
| **分发链钉死**（20 个资产 sha256） | `synapse/src/tools/web/engine_binary.rs` |
| **端脑那一侧的挂载纪律**（没端点就 SKIP ⇒ 模型看不见用不了的工具） | `telencephalon/src/tools/web_provider.rs` |
| **真机读数**（真模型自己调 `web_fetch` ＋ 负控差分） | 端脑 `AGENTS.md` 2026-11-16 条 ④ |
| **桌面端 Rust WebDriver 资产**（若将来要系统 WebView 路线） | `shadow-desktop/src-tauri/vendor/tauri-plugin-wdio-webdriver/` |

### 6.2 值得借鉴（带落点与人日）

| 项（借鉴自 agent-browser） | 落点 | 人日 | 为什么值得 |
|---|---|---|---|
| **ref 生命周期语义**（元素存活才有效；**失效不复用 id**；同名歧义⇒失败而不是猜） | synapse `tools/web` 的动作层 ＋ 引擎适配 | **3–6** | 我们今天的 ref 语义绑死在 obscura 的「导航纪元编号」上 ⇒ ⇒ 换引擎就会漂；把语义**提到我们这一层**才稳 |
| **动作策略分类**（按类别 allow/deny ＋ 类别→动作映射） | synapse 动作层 ＋ 端脑白名单 | **5–8** | 我们今天只有「只读/交互」两档 ⇒ ⇒ 太粗；agent-browser 的分类法可以直接抄（规则型，**不抄**模型 checker） |
| **内容边界 ＋ nonce**（可信工具输出 vs 不可信页面内容） | synapse 工具返回 ＋ 端脑渲染 | **5–10** | 与我们「失败要说真话」「红/判不了/假绿三态」是同一族问题；**页面内容冒充工具输出**正是我们三态里最危险的「假绿」 |
| **安全设置持久化**（owner-only 文件 ＋ 先落盘后生效 ＋ 解析失败拒启动） | synapse 会话面 ＋ 端脑会话面 | **3–5** | 我们的围栏今天是**进程内**的 ⇒ ⇒ 重启就没了 |
| **vault 语义**（模型只见 `secret_ref`；值由服务端在真正发起请求时代入；工具返回不回传秘密） | synapse ＋ 端脑 ＋ 宿主凭据 UI | **15–20** | 这就是 L2 那半；**前提已从「立浏览器面」变成「解锁 `web_act` ＋ 补 vault」** |
| **（可选）Chrome 引擎档** | synapse `WebEngine` 新实现 | **15–25** | obscura 是**无渲染/轻量**引擎 ⇒ 复杂站点可能不够；真 Chrome 兼容面是「值得加的**档**」，不是替代 |

### 6.3 不适用（带原因）

| 项 | 为什么不适用 |
|---|---|
| **把它当 Rust 库引入** | ❌ **它没有 lib target**（`cli/Cargo.toml` 无 `[lib]`、无 `cli/src/lib.rs`）⇒ ⇒ 引入＝fork/vendor，不是依赖 |
| **把它的全量工具面直接挂给模型** | ⚠️ 150+ 命令 vs 我们端脑硬编码白名单 ＋ 每轮全量 `exposed_tools` 的预算 ⇒ ⇒ **必然**要再包一层 ⇒ ⇒ 那就等于自己写，只是多背一个进程 |
| **它的 Dashboard（Next.js）** | 与我们「桌面端 Tauri ＋ 移动端 Flutter」的形态相反；且它要 Node |
| **它的 npm 分发面** | 我们「零依赖倾向」＋ 国内镜像纪律（我们自己的 npm 面已切 npmmirror）⇒ ⇒ 多一个 Node 安装面＝多一个供给面 |
| **iOS 走 Appium（Node）** | 与「纯 Rust」目标直接冲突；且真机要 Apple 证书 ⇒ ⇒ 移动端那格今天**不承诺** |
| **它的 `--allowed-domains` 语义整版照搬** | 它自己写明「**不是 OS 防火墙**」，且与 `--profile`/`--state`/`--cdp` **互斥** ⇒ ⇒ 我们要的是**我们的**门（synapse `policy.rs` 已在，且比引擎严）⇒ ⇒ 借的是**分类法**，不是拦截实现 |
| **它的 checker 式审批** | 我们三态分明（红／判不了／假绿），模型判定会把越界读成绿 ⇒ ⇒ 不抄（与 Nod 那条结论一致） |

---

## 7. 推荐路线 ＋ 人日口径

### 7.1 推荐：**❹ 维持 obscura ＋ 补交互与凭据；只借它的协议形状；Chrome 作为可选档**

理由（四条，按权重排）：

1. **我们不是从零开始** —— 能力面、门、摘要钉死、端脑挂载、真机读数**都已提交**（§3.3）。agent-browser 给我们的是**同一个形状的另一种实现**，替换它＝把已验证的东西推倒重来。
2. **它的核心资产我们拿不走** —— 它是 CLI 不是库（§2.4）；要用它的 Rust 实现 ⇒ fork ⇒ ⇒ 背 Apache-2.0 义务 ＋ 上游 0.x 工具名会变（**这正是我们当初把 obscura 的 38 个工具压成 3 个的原因**，见 `synapse/src/tools/web/mod.rs:1-30`）。
3. **它的强项（vault ＋ 动作策略 ＋ 边界标记）恰恰是要按我们纪律重写的那三样** —— 我们的纪律是「秘密不进日志/不进模型上下文」「三态分明」「规则型对照」⇒ ⇒ 直接用它 ⇒ 我们的闸接不到它的内部 ⇒ ⇒ **等于没有我们的闸**。
4. **它的弱项（工具面过大、Node 残余、Chrome 要另下）正好踩我们的雷** —— 端脑白名单是硬编码集合 ＋ 每轮全量暴露的预算 ⇒ ⇒ 接它＝改端脑白名单体系。

**具体三步（都不在本轮实现）**：

| 步 | 做什么 | 落点 | 人日 |
|---|---|---|---|
| **第一步** | 解锁交互：把 `web_act` 的**两道锁**拆掉 ⇒ ⇒ **端脑的交互确认流**必须先有（读/草稿直接跑；点击/填表/提交先问人；批准一次性）＋ 动作策略分类 | 端脑 `web_provider` ＋ `ToolPolicy` ＋ synapse 动作层 | **10–15** |
| **第二步** | 补 vault：`secret_ref` 协议 ＋ 「值由服务端代入、工具返回不回传秘密」＋ 明文不落盘闸 | synapse ＋ 端脑 ＋ 宿主凭据 UI | **15–20** |
| **第三步（可选）** | 加 Chrome 兼容档：在 `WebEngine` trait 上加一个 CDP 实现（若做，**照 §6.2 的 ref 语义与动作分类**，不照搬它的实现） | synapse | **15–25** |

### 7.2 什么时候该反过来选 ❶（把 agent-browser 当外部进程）

只有一种情况：**我们要的是「今天就有 Chrome 全兼容 ＋ 开箱即用的交互动作」，而愿意接受「我们自己的闸接不到它的内部」** ⇒ ⇒ 那就把它当**一个黑盒引擎**（像今天的 obscura 一样被我们的门面罩住）⇒ ⇒ 门面照 `tools/web` 现成的三工具形状写 ⇒ ⇒ 代价＝12–20 人日 ＋ 一个 Chrome 下载 ＋ 一个 7 MB 二进制 ⇒ ⇒ **但仍然不能直接把它挂给模型**（工具面 ＋ 预算）。

### 7.3 明确不做（本轮）

不实现任何功能、不新增任何依赖、不 fork、不 vendoring、不写半截代码。

### 7.4 人日估算口径

- **一名熟悉本栈的 Rust 工程师**，含单元/判据测试 ＋ 一轮真机读数 ＋ 判据接线；
- **不含**：产品 UI 大改、CI 流水线接线、iOS／Android 适配、Chrome 打包体积优化、端脑交互确认流的**产品化设计**（第一步里那 10–15 人日**含**最小确认流，不含完整审批面）；
- **不含**：fork／vendor 后的上游同步成本（那条只在 ❸ 成立）；
- 数字是**量级估算**，用于排序，不是承诺；真实排期须先做「第一步」的详细设计。

---

## 8. 待用户裁定项

| # | 待裁 | 选项 | 我的倾向 |
|---|---|---|---|
| 1 | **路线** | ❹ 维持 obscura 补齐 ／ ❶ 把 agent-browser 当黑盒引擎 ／ ❷ 自写 CDP 客户端 | **❹**（理由见 §7.1） |
| 2 | **第一步是否现在做**（解锁交互 ＋ 端脑确认流） | 现在做 ／ 先做第二步 vault ／ 都缓 | **先第一步**（它才是 vault 有意义的前提） |
| 3 | **Chrome 兼容档要不要** | 要 ／ 不要（obscura 够） | **要，但排在第三**；且必须先量 obscura 在真实站点上的失败率 |
| 4 | **移动端那格** | iOS 承诺（要 Node＋证书）／ Android 承诺（要 Appium）／ **两格都不承诺** | **两格都不承诺**（纯 Rust 目标与 Appium 冲突） |
| 5 | **是否把 agent-browser 列为「持续跟踪的参考实现」** | 列（每次发版复核）／ 不列 | **列**，但只在 §2 那种「形态变化」时复核（它发版很勤） |

---

## 9. 未查到清单 ＋ 局限

| 项 | 状态 ＋ 原因 |
|---|---|
| agent-browser 的 **Chrome for Testing 下载体积** | **未查到**（官方文档不给数） |
| obscura 的**许可条款** | **未核**（本轮只钉了资产 sha256，没取它的 LICENSE 文本） |
| agent-browser 的**第三方性能复现** | **未查到**（§2.2 全部是官方自报） |
| agent-browser 的 **Android 支持** | **未查到**（官方引擎目录里没有；§3.2 Android 那行是**我们的推断**） |
| agent-browser **crates.io 上的库形态** | **未查到**（crates.io API 抓取失败）⇒ ⇒ 但仓库事实已足够定论：**没有 `[lib]` ⇒ 不是库** |
| agent-browser 的**第三方集成案例** | 本轮未查（不影响本文任何结论） |
| **本机未跑过 agent-browser** | ⚠️ 本轮是评估任务 ⇒ ⇒ 它的行为一律按官方文档读，**没实测** |
| **我们这一侧的未提交面** | 本轮**不描述**主检出的在飞改动；本文引用的每个仓内文件都已核对**已提交** |
| **CI 没跑** | 本仓未推远端 ⇒ ⇒ 全部读数是**主机级**（本刀只落文档面 ⇒ ⇒ 链路没动过） |

---

## 10. 一句话复述

> agent-browser 的内置管理器**已经整体是 Rust**（官方 v0.20.0 起 Node/Playwright daemon 被删干净），只有 iOS（Appium）、Dashboard（Next.js）、npm 启动器与构建链还留着 Node；**synapse 能纯 Rust 做跨平台浏览器，但只能做「Rust 客户端 ＋ 现成内核」这一层**（自研内核＝不能），而**这一层我们已经做了一半**（synapse `src/tools/web/` ＋ 端脑 `web_provider` ＋ 真机读数）⇒ ⇒ **真正要补的是交互与凭据，不是浏览器**；**agent-browser 的价值是「协议形状与安全模型」，不是「代码」**（它是 CLI 不是库）⇒ ⇒ 推荐**只借形状、维持自有引擎面**。
