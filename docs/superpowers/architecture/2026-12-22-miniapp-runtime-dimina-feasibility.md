# 内置小程序运行时（dimina）—— 第一轮取证与方案

> **性质**：**只取证 ＋ 只写文档**。本文件**不含任何产品代码改动**。
> **取件**：全部走国内镜像（`ghproxy.net` 浅克隆 ／ `gh-proxy.com` 读 API ／ `registry.npmmirror.com` 读包元数据）。
> **上游快照**：`didi/dimina` @ `8c50055ea074e58e3bc5b6915c71248beb954f0f`（2026-12-21 20:20:44 +0800，HEAD of `main`）。
> **本刀未编译任何东西**（遵「全局只允许一把刀在编」纪律）⇒ ⇒ 本文里所有「能跑」都是**读出来的**，不是**跑出来的**。

---

## 0. 结论速览（先看这一段）

| 问题 | 结论 | 依据强度 |
|---|---|---|
| **许可能不能商用／二次分发** | **能。Apache-2.0**，允许商用与再分发，只需随包附 LICENSE、改过的文件标注改动、保留版权与归属声明。**上游仓里没有 NOTICE 文件** ⇒ ⇒ Apache-2.0 §4(d) 的 NOTICE 转派义务**不触发** | 逐字读 LICENSE（见 §1.2） |
| **能不能进 Tauri 桌面端** | **能，且是官方现成件**：仓里带 `tauri-plugin-dimina`（Tauri 2 Rust 插件，1.9.4，crates.io 已发）＋ 预编译桌面运行时 | 读 `desktop/sdk/tauri/`（见 §1.4） |
| **能不能进 Flutter 移动端** | **能**：上游有 `examples/flutter`，走 `MethodChannel('com.didi.dimina/host')` ＋ Android 原生全屏容器（非 PlatformView） | 读 `examples/flutter/`（见 §1.4.2） |
| **能不能在 Windows 边车里跑** | **能，但要先验证两件事**（本刀未测）：① 编译器的 node 依赖在 win32-x64 上的原生二进制是否齐；② 桌面运行时是否需要系统 WebView2（**需要**——我们已有，版本兼容性未测） | 部分实测（包元数据）＋ 标注未测（见 §7） |
| **能不能带编译器** | **能**：`@dimina/compiler` 1.5.2 已发 npm（Apache-2.0），bin `dmcc`，要求 node ≥ 22.22.3，产物是目录树 | 读 npm 元数据 ＋ 读 `fe/packages/compiler/` |
| **包能不能导入、能不能管** | **能**：桌面端导入**编译产物目录**（`importApp(absolutePath)`，Tauri 权限 `dimina:allow-import`）；移动端安装 **Dimina ZIP** | 读 `docs/Host-Package-Management.md` ＋ `desktop/sdk/tauri/README.md` |
| **市场分享的签名** | ⚠️ **上游不签包**。只有「更新 manifest 里可选的 `sha256`」，且上游文档明写「如需防止发布源被篡改，**还应由宿主增加签名校验**」⇒ ⇒ **签名与信任模型必须我们自造** | 读 `docs/MiniProgram-Update.md:275` |
| **逐项授权能不能承住** | ⚠️ **上游不是沙箱**：桌面运行时自述「同源 iframe + Worker **不是恶意第三方代码的完整沙箱**；未提供网络域名授权清单、任意文件系统 API、强制独占进程或 CPU/内存配额」⇒ ⇒ 授权闸必须**宿主自建** | 读 `desktop/README.md`「身份与运行边界」 |
| **我方有没有现成授权面可承接** | **移动端有一整套**（三档 `ask/full/off` ＋ 三层串联 ＋ Allow/Deny 卡片 ＋ 逐项授权列表）；**桌面端没有**（桌面端的 `capability*` 是「模型能力档」，不是设备授权） | 见 §3.4 |
| **推荐路线** | **③ 混合**：桌面端走**真 dimina 运行时**，移动端**先走 Web 容器**，共用一套宿主授权闸与包信任模型 | 见 §5.2 |

---

## 1. A · dimina 真身（外部取证）

### 1.1 仓库与维护状态（实测）

| 项 | 读数 | 取件方式 |
|---|---|---|
| 仓库 | `https://github.com/didi/dimina` | — |
| 默认分支 | `main` | API 快照 |
| 描述 | "Dimina MiniProgram - DiDi's Open-Source MiniProgram / 星河小程序 - 滴滴开源小程序" | API 快照 |
| 许可（API 字段） | `Apache-2.0` | API 快照 |
| star / fork / watch | **992 / 117 / 21** | API 快照（`gh-proxy.com` 转发 api.github.com） |
| open issues | **37** | 同上 |
| 创建 / 最后推送 | 2025-04-24 / **2026-12-21T12:21:09Z** | 同上 |
| 是否归档 | 否 | 同上 |
| 本地克隆 HEAD | `8c50055e`（2026-12-21 20:20:44 +0800） | `git clone --depth 1`（ghproxy.net） |
| 仓规模 | 4 270 文件 / 40 494 435 字节 | 同上 |
| 第三方依赖 | `third_party/quickjs`（QuickJS，MIT 口味许可）、`third_party/quickjs-debugger`、`third_party/wamr`（**Apache-2.0**） | 读 `third_party/` |

**npm / crates.io 发行节奏（实测）**

| 包 | 最新版 | 发布时刻 | 许可 |
|---|---|---|---|
| `@dimina/compiler` | **1.5.2** | 2026-12-21T11:22:25Z | Apache-2.0 |
| `@dimina/desktop-sdk` | **1.9.4**（另有 `next` = 1.9.4-beta.4） | 2026-12-21T11:54:53Z | Apache-2.0 |
| `@dimina/fe-container-sdk` | 1.9.4（工作区包） | 仓内 | Apache-2.0 |
| `tauri-plugin-dimina`（crates.io） | **1.9.4** | 2026-12-21T11:53:27Z | Apache-2.0 |
| `@dimina/generator` | ❌ **未发 npm**（404） | — | — |

⚠️ **维护节奏读数**：**仓库创建 20 个月，已迭代到 1.9.x，最近 8 天内发布过 4 个 beta ＋ 2 个 stable**（1.9.4-beta.2 → 1.9.4）。⇒ ⇒ 这是**高频迭代中的年轻项目**，不是稳定基座。**版本必须钉死**（见 §5.3）。

### 1.2 许可红线结论（LICENSE 逐字）

**LICENSE 文件 = Apache License 2.0 全文（11 615 字节），逐字已取**（取证件 `evidence/2026-12-22-dimina/dimina-LICENSE.txt`）。

与本方案直接相关的四条原文：

> **2. Grant of Copyright License.** Subject to the terms and conditions of this License, each Contributor hereby grants to You a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright license to reproduce, prepare Derivative Works of, publicly display, publicly perform, sublicense, and distribute the Work and such Derivative Works in Source or Object form.

> **4. Redistribution.** You may reproduce and distribute copies of the Work or Derivative Works thereof in any medium, with or without modifications, and in Source or Object form, provided that You meet the following conditions:
> (a) You must give any other recipients of the Work or Derivative Works a copy of this License; and
> (b) You must cause any modified files to carry prominent notices stating that You changed the files; and
> (c) You must retain, in the Source form of any Derivative Works that you distribute, all copyright, patent, trademark, and attribution notices from the Source form of the Work, excluding those notices that do not pertain to any part of the Derivative Works; and
> (d) If the Work includes a "NOTICE" text file as part of its distribution, then any Derivative Works that You distribute must include a readable copy of the attribution notices contained within such NOTICE file…

**判定**

| 问题 | 判定 | 依据 |
|---|---|---|
| 能商用吗 | ✅ **能** | §2 明文授予「perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable」的复制/分发/再创作/再分发权，**无 copyleft、无附加限制** |
| 能二次分发吗 | ✅ **能** | §4 明文「in any medium, with or without modifications, and in Source or Object form」⇒ ⇒ 我们的桌面端安装包、移动端 APK、预编译运行时随包分发**都合法** |
| 要改协议吗 | ❌ **不用改** | §4 尾段允许我们对**自己的修改**另加条款，「provided that Your use, reproduction, and distribution of the Work otherwise complies with the conditions stated in this License」⇒ ⇒ 我们的产品可以闭源，**但对 dimina 那一部分仍须按 Apache-2.0 履行 §4(a)(b)(c)** |
| 有无附加限制 | ⚠️ **有三条义务**（不是限制，是义务） | ① **随包附 LICENSE 副本**（§4(a)）② **改了哪些文件就标注改了**（§4(b)）③ **保留上游版权与归属声明**（§4(c)） |
| 要不要转派 NOTICE | ❌ **不需要** | 实测：**上游仓根目录没有 NOTICE 文件** ⇒ ⇒ §4(d) 不触发 |
| 商标 | ⚠️ §6：**不授权用滴滴的商标/产品名** | 「This License does not grant permission to use the trade names, trademarks, service marks, or product names of the Licensor, except as required for reasonable and customary use in describing the origin of the Work」⇒ ⇒ 产品文案里可以说「基于 didi/dimina（Apache-2.0）」，**不可**自称「滴滴小程序」或用其标识 |
| 第三方依赖 | ✅ 全 permissive | QuickJS（MIT 口味）／ WAMR（Apache-2.0，含 MIT/BSD/CC0 子目录）／ 仓内 `desktop/sdk/dist/licenses/` 随包附原生依赖许可 |
| 专利 | ⚠️ §3：作者有专利许可；**我们若直接卷入专利诉讼，该专利许可可被终止** | 对我们的使用无实际影响，但法务应知情 |

**⇒ 一句话红线**：**能商用、能二次分发、不用改协议、不用开放我们的产品源码**；代价是三条**分发义务**（附 LICENSE 副本 ＋ 标改动 ＋ 留归属声明），以及**不许用它的商标**。

### 1.3 语言与运行时构成（实测）

| 层 | 技术 | 出处 |
|---|---|---|
| 编译器 | **TypeScript/Node**（工作区包 `fe/packages/compiler`，vite 打包成 `dist/`，bin `dmcc`） | `fe/packages/compiler/package.json` |
| 编译依赖 | `oxc-parser`（napi 原生）＋ `esbuild` ＋ `esbuild-wasm` ＋ `@vue/compiler-sfc` ＋ `sass` ＋ `less` ＋ `postcss` ＋ `@noble/hashes` | 同上 |
| 桌面宿主 | **Go**（`desktop/main.go`，"基于 MyGo"），复用 DMCC/Service/Render ＋ Web 容器 | `desktop/README.md` |
| 桌面逻辑引擎 | **Web Worker**（在系统 WebView 里） | README 平台运行时表 |
| Android 逻辑引擎 | **QuickJS**（仓内 `android/engine_qjs`，源码在 `third_party/quickjs`） | README ＋ 目录实读 |
| iOS 逻辑引擎 | **JavaScriptCore**（`iOS/dimina`，Swift Package，`Package.swift`） | README |
| Harmony | QuickJS | README |
| Web | Web Worker | README |
| WASM | **WAMR**（`third_party/wamr`）用于 wasm 技能 | 目录实读 |
| 视图层 | 一律 **WebView**：Android WebView ／ WKWebView ／ Harmony WebView ／ 桌面 WebView2 | README |

**⇒ 「自研还是 V8/JSCore」的答案：都不是。** 逻辑层用 **QuickJS（Android/Harmony）** ＋ **JavaScriptCore（iOS）** ＋ **Web Worker（桌面/Web）**。视图层永远是 WebView。

### 1.4 宿主形态（实测，重点）

#### 1.4.1 桌面端：四个宿主 SDK，Tauri 2 是一等公民

`desktop/sdk/` 下四套调用库：**`tauri/`（Rust 插件）、`node/`、`qt/`、`dotnet/`**；`desktop/README.md` 逐字：「在现有 **Electron、Tauri、Qt、.NET** 客户端中调用独立小程序窗口」。

**`tauri-plugin-dimina` 1.9.4**（`desktop/sdk/tauri/Cargo.toml` 逐字）：

```toml
[package]
name = "tauri-plugin-dimina"
version = "1.9.4"
license = "Apache-2.0"
description = "Standalone Dimina mini-program windows for Tauri 2 hosts"
links = "tauri-plugin-dimina"
include = ["src/**", "tests/**", "permissions/**", "build.rs", "Cargo.toml", "README.md", "LICENSE"]

[dependencies]
tauri = { version = "2", default-features = false }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
reqwest = { version = "0.12", default-features = false, features = ["json"] }
tokio = { version = "1", features = ["process", "time", "io-util", "sync", "rt", "macros"] }
```

**命令面（`desktop/sdk/tauri/src/lib.rs` 逐字，10 个 `#[tauri::command]`）**：
`start` / `open` / `windows` / `set_diagnostics_enabled` / `get_diagnostics_json` / `focus` / `close` / `close_all` / `import` / `dispose`。

**权限面（`desktop/sdk/tauri/permissions/default.toml` 逐字）**：

```toml
[default]
description = "Open and manage standalone mini-program windows using the host-configured runtime."
permissions = [
  "allow-start", "allow-open", "allow-focus", "allow-close",
  "allow-close-all", "allow-windows", "allow-dispose",
  "allow-set-diagnostics-enabled", "allow-get-diagnostics-json"
]
```

（导入需额外 `dimina:allow-import`，见 `tauri/README.md`。）

**宿主注册原生 API（`lib.rs:39` 逐字）**：

```rust
    pub fn api<F, Fut>(
        mut self,
        name: impl Into<String>,
        options: NativeApiOptions,
        handler: F,
    ) -> Self
    where
        F: Fn(serde_json::Value, NativeApiContext) -> Fut + Send + Sync + 'static,
        Fut: std::future::Future<Output = Result<serde_json::Value>> + Send + 'static,
```

⇒ ⇒ **这就是我们「本体 CRUD / agent 调用 / 联网」三条能力的挂载点**：宿主在 Rust 侧注册处理器，小程序用标准 `wx.*` 名字调用。

**运行时装载方式**：`runtimePath` 指向**一个可执行文件**（Windows：`Dimina Desktop.exe` ＋ 同目录依赖；系统需装 **WebView2 Runtime**）⇒ ⇒ 桌面端**天然是「独立进程 ＋ 独立 WebView2 窗口」**，与我们的「桌宠独立窗口」心智一致，也天然隔离于我们的主窗口。

**小程序不嵌入 Tauri 自身的 WebView**（`tauri/README.md` 逐字：「小程序不会嵌入 Tauri 自身的 WebView」）⇒ ⇒ 我们**不会**把第三方代码塞进我们的主 WebView 上下文。

#### 1.4.2 移动端：Flutter 官方示例现成

- `examples/flutter/`：Dart 通道 `lib/dimina_host.dart`，通道名 **`com.didi.dimina/host`**，方法 `openMiniProgram` / `closeMiniProgram`。
- Android 侧 `MainActivity.kt`：`Dimina.init(applicationContext, …)` ＋ `Dimina.getInstance().startMiniProgram(this, miniProgram)`；**原生全屏容器，不用 PlatformView**。
- 资源布局：小程序放在 `jsapp/<appId>/`，通过 **Gradle composite build** 引用 `android/dimina`。
- Android 要求：**API 26+、Java 17、ARM64**（`Flutter-Integration.md`「支持范围」表逐字）。
- iOS 也在范围内（iOS 15+），但**本项目移动端事实是 Android arm64 唯一目标**（见 §2.2）⇒ ⇒ 移动端接 dimina 的成本几乎全在 Android 侧。

#### 1.4.3 Web 端：`@dimina/fe-container-sdk`

工作区包 `fe/packages/container-sdk`（1.9.4），供浏览器内跑小程序（Web Worker 逻辑层 ＋ 浏览器渲染）；另有 `@dimina/generator`（**未发 npm**，仓内工作区包）＝ AI 生成小程序那套（见 §1.7）。

### 1.5 包格式与分发（实测）

#### 1.5.1 编译产物（桌面端形态）

`desktop/sdk/README.md` 逐字：

```text
your-product/
├── dimina-runtime/             # 将 runtime/{platform-arch}/ 整个目录复制到这里
└── miniapps/
    └── your-app-id/
        ├── main/app-config.json
        ├── main/logic.js
        ├── main/static/        # 编译器收集的本地图片
        ├── main/...            # 页面脚本和样式
        └── sub_xxx/...         # 有分包时一并保留
```

#### 1.5.2 安装包（移动端形态：Dimina ZIP）

`docs/Host-Package-Management.md` 逐字：

> 本地安装接收 **Dimina ZIP**。`packagePath` 是宿主可读的本地文件绝对路径，不是网络地址。
> ZIP 根目录**至少包含**：
> ```text
> config.json
> main/app-config.json
> main/logic.js
> ```

`config.json` 形状（逐字）：

```json
{"appId":"demo","name":"业务页面","path":"pages/index/index","versionCode":1,"versionName":"1.0.0"}
```

⚠️ **「至少包含」⇒ ⇒ 我们可以在 ZIP 根目录里加自己的文件**（如 `shadow-manifest.json`）⇒ ⇒ **「能力授权清单随包走」在包格式上可行**（见 §5.4）。

#### 1.5.3 导入限制（桌面端逐字）

> 导入小程序时，选择含 `main/app-config.json`、`main/logic.js` 的 **Dimina 编译产物目录**。**不直接执行小程序源码或微信原始 wxapkg**。导入文件复制到宿主数据目录，限制为 **256 MiB / 20000 文件，拒绝符号链接**。不会覆盖已导入版本。

⇒ ⇒ **桌面端导入的是「编译产物目录」，不是源码、也不是 zip** ⇒ ⇒ 我们的「市场分享包」在桌面端要么解 zip 后指向目录，要么直接给目录。

#### 1.5.4 包签名与校验 —— ⚠️ 上游**不做签名**

- 全仓 grep `signature|checksum|sha256|verifyPackage|packageSign|integrity` ⇒ **与「小程序包签名」相关的命中为 0**；命中的全部是 **发布流水线自身的校验**（`desktop/scripts/publish.mjs` 校验 npm `integrity`／crates `checksum`／Release 附件 `sha256:`，以及 `docs/Desktop-Releasing.md` 的 `SHA256SUMS-desktop.txt`）—— 那是**上游发制品时的防篡改**，不是**给用户小程序包签名**。
- 唯一的包级校验是**移动端更新 manifest 里可选的 `sha256`**（`docs/MiniProgram-Update.md:84,94`）。
- 上游**明确把签名推给宿主**（`docs/MiniProgram-Update.md:275` 逐字）：

> - 生产包建议始终填写 `sha256`；如需防止发布源被篡改，**还应由宿主增加签名校验**，而不只依赖哈希。

⇒ ⇒ **市场分享的签名与信任模型必须我们自造**（见 §5.4）。

#### 1.5.5 自定义组件与 API 权限清单 —— ⚠️ **没有内建权限模型**

- **扩展 Bridge（这是我们的自定义能力通道）**：`docs/API-Reference.md:515`「第三方扩展 Bridge 允许宿主向小程序暴露自定义能力，小程序通过 `wx.extBridge`、`wx.extOnBridge`、`wx.extOffBridge` 三个 API 与之通信，**无需修改框架核心代码**」。
  - 通信模型（逐字）：小程序 JS → Service 逻辑层 → Container（Android/iOS/Harmony/**Web**）→ 路由到已注册的 `ExtModuleHandler` → 宿主扩展模块。
  - `module` 不得为保留名 `DMServiceBridgeModule`。
- **桌面端的一次性原生 API 通道**：`desktop/sdk/Native-APIs.md` 逐字：「注册名称按公共 API 参考中 Android / iOS / Harmony 已提供的入口校验，**不会增加任意顶层 `wx` 方法**」＋「宿主仍可注册允许的一次性移动 API **来覆盖内置异步实现**」。
  ⇒ ⇒ **覆盖内置的 `wx.request` 是合法的**（异步移动 API），这正是我们掐「联网」的那一刀。
- ⚠️ **包内没有「申请某能力」的声明模型**（无 permissionList / scope 之类的东西）⇒ ⇒ **能力清单随包走必须我们自己在包旁加一份 manifest**（§5.4）。

### 1.6 编译器与工具链（实测）

**`@dimina/compiler` 1.5.2**（npm，Apache-2.0）：

- `bin: { "dmcc": "dist/bin/index.js" }`
- `engines: { "node": ">=22.22.3" }`
- CLI（`fe/packages/compiler/src/bin/index.js` 逐字）：`dmcc build [-c/--work-path <path>] [-s/--target-path <path>] [-w/--watch] [--no-app-id-dir] [--sourcemap] [--compatibility-report]`
- 官方用法（`desktop/sdk/README.md` 逐字）：`npx @dimina/compiler build -c . -s ./dist`
- **增量打包有**：`fe/packages/compiler/src/bin/compile.js` 读 `compile-cache.json`（按 appId ＋ mtime ＋ 编译器 mtime 判定），`--watch` 走 `chokidar` ＋ 依赖图增量重建
- **原生二进制依赖**：`oxc-parser`（napi）＋ `esbuild` ＋ `sass`。**`oxc-parser` 0.163.0 的 optionalDependencies 含 `@oxc-parser/binding-win32-x64-msvc`**（npmmirror 实读）⇒ ⇒ Windows x64 有对应原生包
- ⚠️ `esbuild`/`sass` 的 win32-x64 二进制**未逐个核对**（见 §7）

**Windows 边车式执行的三条现实约束**（据实）：

1. **node 版本**：dmcc 要求 `>=22.22.3`（本机 node 是 v25.2.1，满足；但**随包分发必须钉一个具体版本**）。
2. **离线**：`npx @dimina/compiler` 首次执行**要联网装依赖** ⇒ ⇒ 边车方案必须**预先 vendor**（`npm pack` ＋ 落地 `node_modules` 树），运行时**不联网**。
3. **Windows 侧构建器**：桌面运行时的**源码构建**要 Go 1.27.3+ ＋ Node 22.22.3+ ＋ pnpm 12.28.0+ ＋ Rust stable（BLE 辅助程序），Windows 还要 MSVC 工具链 ⇒ ⇒ **我们不构建它，只取预编译制品**（上游文档明确：「接入方不需要安装 Rust」，BLE 辅助程序随运行时打包）。

### 1.7 「AI 生成小程序」—— 与我们要的编码 agent 闭环高度重合

`docs/AI-MiniProgram-Web.md`（逐字要点）：

- Web 首版提供**模型适配、源码生成、浏览器本地编译、隔离预览和本地保存**；**模型由宿主开发者提供，可以运行在云端；编译和小程序执行不经过编译服务器**。
- 开发面接法（逐字）：

```js
import { createGenerator, createPreview, createProjectStore } from '@dimina/generator'
const provider = { async generate({ system, prompt, files, messages, signal }) { return myModel.generateProject({...}) } }
const generator = createGenerator({ provider })
```

- **导入/导出源码 ZIP**（≤ 2 MiB，源码 ≤ 80 文件 / ≤ 1 MiB），导出时补 `project.config.json` ＋ `README.md`。
- 自动修复：编译/校验失败后**自动修复一次**（`maxRepairs: 0` 可关）。
- ⚠️ **Android、iOS、Harmony 的生成接入尚未实现**。

⇒ ⇒ **「用户写需求 → 编码 agent 出源码 → 本地编译 → 预览 → 保存」这条闭环，dimina 的 Web 侧已经有一半**；缺的是①把它接到我们的模型面（neuron）②移动端那一半（我们自己写）。

### 1.8 维护状态小结（据实）

- 活跃度：**高**（昨天有提交、有 npm/crate 发布；37 个 open issue）。
- 「仅供内部使用」声明：**未发现**。README 明写「滴滴开源的跨端小程序框架」「参与共建」「PRs Welcome」。
- 桌面化：**上游自己做**（不是社区 fork）—— 桌面运行时、四个宿主 SDK、发布流水线都在本仓。
- 已知 fork 做跨平台/桌面化：**未取证**（本次未查 fork 列表；star/fork 总数 992/117 已取）。

---

## 2. B · 我方嵌入面（本机实读）

### 2.1 桌面端（shadow-desktop，Tauri 2 ＋ React 19）

| 项 | 实读 | 出处 |
|---|---|---|
| Tauri | `tauri = "~2.11"`（features 含 `wry`、`unstable`），`tauri-build = "~2.6"` | `shadow-desktop/src-tauri/Cargo.toml:39,101-110` |
| 已注册插件 | **7 个**：single-instance / opener / wdio-webdriver / store / updater / autostart / notification | `src-tauri/src/lib.rs:492-517` |
| **有没有 shell 插件** | ❌ **没有**（`tauri-plugin-shell` 零命中） | grep |
| **有没有 `externalBin`** | ❌ **没有**（`tauri.conf.json` 无该键，grep 零命中） | grep ＋ 配置 |
| 打包 | `bundle.targets = "all"`；Windows 段只有 `nsis`（`installMode: currentUser`、`installerHooks: ./installer-hooks.nsh`）；**无 wix/msi 段** | `tauri.conf.json:52,71-86` |
| 资源机制 | `bundle.resources` 是「源路径 → 目标相对路径」的 map（10 条：`*.onnx`/`*.dll`/`*.vrm`） | `tauri.conf.json:53-70` |
| 前端 | React `^19.1.0`；pnpm（有 `pnpm-lock.yaml`、`pnpm-workspace.yaml`）；**无 engines/volta/packageManager/.nvmrc** | `package.json:63-64`、`pnpm-workspace.yaml` |
| 仓内 node 运行时 | ❌ **没有**（node/pnpm 都在 `C:\Users\87462\AppData\Local\pnpm`）；`shadow-desktop/.pnpm-store` 不存在（全局 store 在用户目录） | 实读 |
| 现成「外挂可执行文件」先例 | ✅ **有**：`src-tauri/src/vr_glasses.rs`（`mirage-vr.exe` 随包走 ＋ `SHADOW_VR_SIDECAR` 环境变量点名 ＋ `taskkill /IM` 收） | `vr_glasses.rs:3-11,23,41-57,82-88,115-116` |
| 子进程**唯一收口** | ✅ `src-tauri/src/quiet_process.rs`（Windows 下 `CREATE_NO_WINDOW`） | `quiet_process.rs:20-50` |
| 「外部 exe ＋ 真 IPC」先例 | ✅ **有**：`src-tauri/src/acp_dispatch.rs` —— stdio 子进程 ＋ 家族自己的 `synapse::acp::AcpClient`（ACP 派活，默认 agent 表 `opencode acp` / `mcode acp`） | `acp_dispatch.rs:1,36,55-104,267,297` |
| 现成「在 webview 里载外部内容」面 | ✅ 两套**原生 webview**（非 iframe）：`src-tauri/src/preview_window.rs`（OS 级 `WebviewWindowBuilder` ＋ `WebviewUrl::External`）与 `src-tauri/src/inline_preview.rs`（`Window::add_child`，依赖 `unstable`） | 两文件；命令注册 `lib.rs:748-752` |
| **iframe 路线** | ❌ **已被明确否决**：「it shares DOM context with the main window (XSS / state-leak risk) / preview navigation can reload / replace the main chat surface / devtools / CSP / zoom settings can't be tuned per-preview」；全前端 grep `iframe` **0 命中** | `preview_window.rs:10-16` |
| 历史上有没有过 sidecar 后端 | 有，但**已被移除**：「The encephalon is no longer spawned as a sidecar binary. Shadow-Desktop is a thin client that talks to encephalon via /shadow/v1/* … HTTP」 | `src-tauri/Cargo.toml:140` |

**⇒ 对本方案的含义**

1. **「外挂 node 边车」有落点**：Tauri 的 `externalBin`（我们**还没有**）或 `bundle.resources` ＋ Rust 侧 `quiet_process::tokio_command` 拉起 ＋ `stdin/stdout` 或本地端口 IPC —— **与 `acp_dispatch.rs` 的形状完全一致**（我们已经在这么干 ACP agent）。
2. **dimina 的桌面运行时落点**与 `vr_glasses.rs` 同型：`bundle.resources` 登记 `dimina-runtime/`（**注意**：上游 `tauri/README.md` 给的正是 `bundle.resources` 写法，与我们现有机制**同构**）。
3. ⚠️ **我们没有 Tauri shell 插件 ⇒ 前端不能直接拉起任意 exe** ⇒ ⇒ 编译器边车必须由 **Rust 侧新命令**驱动（与现有 `vr_glasses_*` 同型）。
4. ⚠️ `bundle.resources` 现在**一条 `.exe` 都没有** ⇒ ⇒ 引入 dimina 运行时是**第一次**在 Tauri 资源面登记可执行文件，**打包/签名/杀软误报**风险要单独评估（见 §7）。

### 2.2 移动端（shadow-mobile，Flutter）

| 项 | 实读 | 出处 |
|---|---|---|
| Flutter 约束 | `sdk: ^3.13.0` | `shadow-mobile/pubspec.yaml:7` |
| webview 依赖 | **只有 `webview_flutter: 4.13.0`**（钉死版本）；**无 `flutter_inappwebview`** | `pubspec.yaml:74` |
| webview 现有消费方 | 只有一处「看报告」界面 | `lib/widgets/library/report_viewer_screen.dart:5,55,81` |
| **架构目标** | **只有 `arm64-v8a`**（defaultConfig / debug / release 三处都声明）；x86_64 与 armeabi-v7a **被显式排除**并写明理由 | `android/app/build.gradle.kts:280,343,374,416` |
| minSdk | **24** | `build.gradle.kts:317` |
| ndkVersion | 30.0.14904198 | `build.gradle.kts:229` |
| 平台通道前缀 | `com.ibloc.shadow/`（**14 个通道**已注册） | `MainActivity.kt:49-76`、`AGENTS.md:55-65,93` |
| 通道写法范式 | Dart `MethodChannel('com.ibloc.shadow/xxx')` ＋ Kotlin `MethodChannel(...).setMethodCallHandler(::onMethodCall)` ＋ 两侧常量**逐字对齐** | `MainActivity.kt:904`（device_data）、`:157`（intent_actions） |
| iOS | **在仓里且有真代码**：`ios/Runner/AppDelegate.swift` **818 行**，内含完整 `DeviceDataBridge` | `ios/Runner/AppDelegate.swift:22-95` |

**⇒ 对本方案的含义**

1. **dimina 的 Flutter 接法与我们已有范式几乎同形**：它的通道名是 `com.didi.dimina/host`，我们是 `com.ibloc.shadow/*` ⇒ ⇒ **建议我们自己起一个通道名**（如 `com.ibloc.shadow/miniapp`），Dart 侧薄封装、Kotlin 侧转发到 `Dimina.getInstance().startMiniProgram(... )`。
2. ⚠️ **minSdk 24 vs dimina 要求 API 26+** ⇒ ⇒ 接 dimina Android SDK **必须把 minSdk 抬到 26**（影响面未测，见 §7）。
3. ⚠️ dimina 的 Android SDK **没有 Maven 中央坐标**；上游 `jitpack.yml` 是「本地 publishToMavenLocal」的 jitpack 配置 ⇒ ⇒ 我们要么 **vendor `android/dimina` ＋ `android/engine_qjs` 源码**（上游 flutter 示例就是这么做的：composite build），要么依赖 jitpack 在线构建（国内可达性未测）。

### 2.3 家族已有的「插件／协议」体系 —— 别造第二套

| 既有体系 | 入口 | 本质 | 与小程序运行时是不是一件事 |
|---|---|---|---|
| **A2UI / AG-UI** | `shadow-desktop/src/lib/a2uiProtocol.ts:49-64`（桌面端适配层，626 行）＋ `shadow/a2ui/catalogs/v1/catalog.json`（**整个目录只有这 1 个文件**，1933 字节，两个组件：`TaskCard` / `AgentStatusIndicator`） | **声明式 UI 协议**：大脑发 JSON 组件树，客户端用官方 `@a2ui/react` 渲染，**零协议翻译** | ❌ 不是。它**不加载、不执行第三方代码**，没有包管理、没有生命周期、没有沙箱 |
| **ACP 派活面** | `src-tauri/src/acp_dispatch.rs:55-104` | **外部可执行文件注册 ＋ stdio IPC 派活**（默认 `opencode acp` / `mcode acp`） | ⚠️ 最接近，但它是「编码 agent 通道」，不是通用小程序容器 |
| **MCP 目录** | `src-tauri/src/mcp_catalog.rs:39` | 静态目录，注释自陈「**这份目录当前是『目录》，不是『能力』**」 | ❌ 不是 |
| **LAN 授权面** | `src-tauri/src/lan_shared/capability.rs:19`（词表来自大脑仓 `Capability::ALL` 11 枚）＋ `src/lib/lanSharedClient.ts:109`（`LanSharedGrants`） | **设备间**能力授予（能力项 × 资源 × 对端身份） | ⚠️ 形态最像「逐项授权」，但它管的是「能不能调某能力」，**不是「能不能跑某段代码」** |
| **wasm 宿主运行时** | `synapse/src/wasm/`（7 文件：`runtime.rs` / `host_http.rs` / `instance.rs` / `manager.rs` / `package.rs` / `registry.rs` / `abi.rs`） | 另一条「执行来宾代码」的车道（wasmtime） | ❌ 不是，但**它的出网闸与配额模型值得抄**（见 §3.3） |
| 「小程序」概念 | — | ❌ **全仓 grep `小程序|miniprogram|mini-program|dimina` 零命中** | 我们是第一条 |

### 2.4 「协议渲染路线」与「自带编译器的运行时路线」的分工（写清冲突点）

| | **A2UI / AG-UI（已有）** | **dimina（拟引入）** |
|---|---|---|
| 谁写 UI | **大脑**写 JSON 组件树 | **小程序作者**写 WXML/WXSS/JS |
| 产物 | 消息流里的组件树 | **可分发的代码包** |
| 谁渲染 | 客户端**固定的一小组**组件（官方 SDK） | 小程序**自带**视图层（WebView 里） |
| 生命周期 | 一轮对话 | **一个安装态应用**（有 storage、有分包、有版本） |
| 能力 | 无（只能画） | 存储/网络/文件/设备（且**默认开着**） |
| 冲突点 | ① 同一屏同时出现 A2UI 面板与小程序窗口 ⇒ **两套视觉与两套交互**；② 小程序能否**反向**驱动 agent？⇒ 答案是「能，但它发的是 HTTP/扩展 Bridge 调用，不是 A2UI 消息」；③ **两套能力授权词汇**并存（`Capability::ALL` 11 枚 vs 小程序自定义能力）⇒ ⇒ **必须有一张映射表** | |

**⇒ 建议的分工（不是本刀实现）**：**A2UI 继续做「agent 对话内的声明式卡片」，dimina 做「用户自建的独立应用」**；两者**不混用渲染层**，但**共享同一套「能力授权词汇表」**（见 §5.5）。

---

## 3. C · 能力与授权面（本机实读）

### 3.1 海马体本体网络的增删改查

**唯一 HTTP 服务器**：Rust + axum，`hippocampus-server` crate（`hippocampus-server/src/main.rs:74` 建路由、`:79` 起服）。
**路由注册处**：`hippocampus-server/src/lib.rs:936`（`build_router_with_mode`），本体面路由在 `lib.rs:996-1052`，图谱面在 `lib.rs:1053-1080`。

#### 3.1.1 本体面（`/api/ontology/{tenant}/*`，14 个方法-路径对）

| 方法 | 路径 | handler | 路由行 | handler 行 |
|---|---|---|---|---|
| GET | `/api/ontology/{tenant}/schema` | `get_schema` | `lib.rs:996` | `handlers_ontology.rs:81` |
| GET | `/api/ontology/{tenant}/triples` | `list_triples` | `lib.rs:1000` | `handlers_ontology.rs:425` |
| DELETE | `/api/ontology/{tenant}/triples/{id}` | `retract_triple` | `lib.rs:1005` | `handlers_ontology.rs:455` |
| GET | `/api/ontology/{tenant}/entity/{name}` | `get_entity` | `lib.rs:1009` | `handlers_ontology.rs:363` |
| POST | `/api/ontology/{tenant}/teach` | `teach_fact` | `lib.rs:1013` | `handlers_ontology.rs:130` |
| POST | `/api/ontology/{tenant}/import` | `import_ontology` | `lib.rs:1017` | `handlers_ontology.rs:217` |
| POST | `/api/ontology/{tenant}/summarize` | `summarize` | `lib.rs:1021` | `handlers_ontology.rs:286` |
| POST | `/api/ontology/{tenant}/query` | `query_ontology` | `lib.rs:1025` | `handlers_ontology.rs:383` |
| POST | `/api/ontology/{tenant}/ingest` | `ingest_table` | `lib.rs:1029` | `handlers_ontology.rs:520` |
| GET/POST | `/api/ontology/{tenant}/templates` | `list_templates` / `save_template` | `lib.rs:1037` | `:614` / `:580` |
| GET | `/api/ontology/{tenant}/templates/{id}` | `get_template` | `lib.rs:1041` | `:643` |
| POST | `.../templates/{id}/dry-run` | `dry_run_template` | `lib.rs:1045` | `:682` |
| POST | `.../templates/{id}/ingest` | `ingest_template_package` | `lib.rs:1049` | `:720` |

#### 3.1.2 图谱层（本体三元组的底层承载）

`POST/GET /api/graph/nodes`（`lib.rs:1059-1061`）、`GET /api/graph/nodes/{node_id}`（`:1061`）、`POST /api/graph/nodes/{node_id}/invalidate`（`:1062`）、`POST/GET /api/graph/edges`（`:1066-1067`）、`POST /api/graph/edges/{edge_id}/invalidate`（`:1068`）、`GET /api/graph/traverse/{start_node_id}`（`:1072`）、`GET /api/graph/search/{query}`（`:1076`）、`GET /api/graph/at/{at}`（`:1080`）；另有 `POST /api/entities`（`:1053`）、`POST /api/relations`（`:1054`）。

#### 3.1.3 请求/响应形状

**写一条事实**（`handlers_ontology.rs:103-128` 逐字）：

```rust
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeachRequest {
    pub subject: String,
    pub predicate: String,
    pub object: String,
    /// "entity" (default) or "literal" (an attribute value).
    #[serde(default)]
    pub object_type: String,
    /// The datatype of a literal object (string / number / bool / date).
    #[serde(default)]
    pub datatype: Option<String>,
    #[serde(default)]
    pub taught_by: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
}
```

返回 `201` ＋ `{ triple, superseded: Vec<String> }`（`TeachResponse`，`:126-128`）。空字段 ⇒ 400 `empty_subject_or_predicate` / `empty_object`；未知 datatype ⇒ 400 `invalid_datatype`（已知仅 `string/number/bool/date`）。

**图节点**（`handlers.rs:1054-1062`）：`{ nodeId, labels: string[], properties: object, tenantId? }` ⇒ 返回 `{ success: true, node_id }`。
**边**（`handlers.rs:1175-1184`）：`{ sourceNodeId, targetNodeId, relationship, fact, properties, tenantId? }`。

#### 3.1.4 分页与批量

- **分页**：`TripleQuery` 有 `offset` / `limit`（`handlers_ontology.rs:406-423`，**参数名是 snake_case**——该结构体没写 `rename_all`）；图谱列表**只有 `limit`**（默认 50，`handlers.rs:1140`）；**全仓无 `cursor`/`page`/`per_page`**。
- **批量**：① `POST /import`（整份外部本体，`format: json|turtle` ＋ `content`，返回 `{ ontology, schema_entries, facts }`）；② `POST /ingest`（模板 ＋ 一张表 ⇒ 返回 `{ report, added, duplicates_skipped, outranked_skipped, superseded, schema }`）；③ `POST /templates/{id}/ingest`（多张表）。
- ⚠️ **没有**「本体三元组批量直写」端点（只有单条 `teach`）；**没有** `PUT/PATCH`（更正语义＝`teach` 写新值，旧条目标 `superseded_by` 保留历史）。

#### 3.1.5 本体模型（两层：模式 ＋ 实例）

- **模式层**：`OntologySchema { tenant_id, classes: BTreeMap, relations: BTreeMap, attributes: BTreeMap }`（`hippocampus-core/src/ontology/types.rs:274-323`）。
- **实例层**：`Triple { id, tenant_id, subject, predicate, object, source, confidence, created_at, superseded_by }`（`types.rs:156-172`）；`ObjectValue = Entity{id} | Literal{value, datatype}`（`:60-67`）；`TripleSource = Extracted{memory_uri} | Taught{taught_by, note} | Imported{ontology, iri}`（`:107-124`）。
- **两层是显式的**（`hippocampus-core/src/ontology/store.rs:67` 逐字：「本体面：模式（类／关系类型／属性类型）＋ 实例（三元组）」）；实现层**三元组＝带类型的边**（`store.rs:96-99` `GraphOntologyStore`；标记键 `MARKER_KEY="ontology_kind"`，`:55-58`）。

#### 3.1.6 鉴权（现有可复用面）

- 本体面**在统一鉴权闸之内**（`hippocampus-server/src/lib.rs:1189-1195` 挂 `auth::authenticate` 中间件；`/health` 在闸外）。
- 凭据：`Authorization: Bearer <token>` 优先，或 `X-Hippocampus-Token`（`auth.rs:27-29,119-120,766-777`）。
- 三模式（`auth.rs:13-19`）：`none`（本地可信）／`static`（`HIPPOCAMPUS_AUTH_TOKENS="tok:tenant,…"`，`auth.rs:109-117`）／`jwt`。
- **写方法判定**（`auth.rs:436-442`）：`POST|PUT|PATCH|DELETE` ⇒ 只读凭据写不了。
- **租户绑定**：路径里的 `{tenant}` 必须落在凭据覆盖范围内，不一致即拒（`auth.rs:35-41,492-499`）；租户 id 必须「 boring」（`<=64`、仅 `[A-Za-z0-9._-]`，`auth.rs:222-230`）。
- ⚠️ **本体面没有 admin token 那一层**；`x-admin-token` 是**海马体→大脑的出向门头**（`handlers_embedding.rs:24-26,57-64`）；真正带口令门槛的是 wipe 面（`handlers_wipe.rs:33-46`：`完全删除` / `DELETE ALL`）。

**⇒ 给小程序的最小面**（建议，不实现）：**只暴露 `teach` / `list_triples` / `get_entity` / `query` / `import` / `ingest` 六个**，且**必须走 `static` 模式的按 appId 限权凭据**（每小程序一枚 token ⇒ 绑定一个 tenant），**绝不发 admin token**。

### 3.2 agent 层调用

**主入口 = 大脑（encephalon）`/shadow/v1/*`**（`encephalon/src/api/shadow.rs:86-124` 路由表逐字）：

```rust
.route("/shadow/v1/agents", get(list_agents))
.route("/shadow/v1/agents/{name}", get(get_agent))
.route("/shadow/v1/conversations", post(create_conversation))
.route("/shadow/v1/conversations/{id}/messages", post(send_message))
.route("/shadow/v1/conversations/{id}/messages:stream", post(send_message_stream))
.route("/shadow/v1/conversations/{id}/ag-ui:stream", post(agui::send_message_stream_agui))
.route("/shadow/v1/conversations/{id}/tool-results", post(post_tool_result))
```

- 认证门：`require_shadow_key` 中间件（`shadow.rs:126-128`）。
- 请求体 `SendMessageRequest`（`shadow.rs:804-857`）：`text`（必填）、`agent?`、`tools?`（客户端工具，OpenAI function 形状）、`await_tool_result`、**`capability_modes: Option<HashMap<String,String>>`**（注释逐字：「**Knowing is not granting.** The brain uses this to know what the device is willing to do — never to authorise on the user's behalf」）。
- 桌面端客户端封装：**`shadow-desktop/src/lib/encephalonClient.ts`** —— `listAgents()`(`:2027`)、`getAgent()`(`:2031`)、`createConversation()`(`:2035`)、`sendMessage()`(`:2097`)、SSE `messages:stream`(`:2158`)、`reportToolResult()`(`:2221`)；类型 `AgentCard`(`:53`)/`LobeInfo`(`:65`)/`SendMessageRequest`(`:234`)/`SendMessageResponse`(`:269`)/`StreamEvent`(`:336`)。
- 其它 agent 面：**前额叶** `prefrontal/src/server/routes.rs`（`/api/a2a`(`:29`)、`/api/chat/completions`(`:67`)、`/api/tools/{tool_name}/execute`(`:72`)、`/api/agents`(`:85-86`)、`/api/sessions/*`(`:47-63`)）；**synapse** `synapse/src/lobe/a2a_server.rs:297-312`；**neuron 不是 agent 面**（是能力提供方：`/v1/chat/completions`→`adapter_dispatch`，`neuron/src/server/mod.rs:151`）。
- 客户端工具注册表：`shadow-desktop/src/lib/clientTools.ts` —— `ClientTool`(`:66-106`)、`ClientToolRegistry`(`:114`)、`toOpenAiTools`(`:406`)、`desktopClientTools`(`:857`，20 处 `.register(`)。

**⇒ 给小程序的最小面**：`POST /shadow/v1/conversations` ＋ `POST …/messages`（**非流式**优先，流式要另做 SSE 转发）。**问题**：`/shadow/v1/*` 要 `shadow key`，小程序绝不能拿 ⇒ ⇒ 需要**宿主侧的代理**（宿主持 key，小程序拿到的是「宿主代发」的一层）。

### 3.3 联网能力

**出网请求分布（实测按仓）**：synapse（provider 运行时 `providers/openai.rs:15,47,237` 等 ＋ 传输层 ＋ `http_client.rs`）、prefrontal（`llm.rs:265,281,314,495`）、encephalon（`api/providers.rs`、`api/voice.rs`、`hippo_store.rs`、`ziti_client.rs`）、neuron（模型下载）、desktop Tauri Rust（`src-tauri/src/embedding_endpoint.rs:85,114,135`、`inline_preview.rs:202,207`、`lan_shared/client.rs:146`）。

**集中管控面：只有三处，且都只管局部**

1. **wasm 来宾出网闸**（`synapse/src/wasm/host_http.rs`，**唯一「拦在 socket 之前」的守卫**）—— 逐字：

> The gate (the whole point) — `guard_url` rejects, before any socket is opened:
> - any scheme other than `http`/`https`;
> - a missing/empty host;
> - `localhost`, `.localhost`, `.local`, `.internal` names;
> - **every** IP address that is loopback / private (RFC1918) / link-local / multicast / unspecified / the CGNAT & doc & benchmark ranges;
> - for a hostname: it is resolved and **every** resolved address must pass the IP test (fail closed…)

   类型：`GuardError{DisallowedScheme, MissingHost, LocalOrPrivate, Resolve}`、`HttpPolicy{ max_requests, max_request_bytes, max_response_bytes, allow_fakeip_range }`、错误码 `E_NO_TRANSPORT=-1 … E_OOB=-12`。
   ⚠️ 作用域**只限 wasm 来宾的一个 ABI import**（`env.http_request`），**不覆盖宿主自身出网**；且 `allow_fakeip_range` 的文档自认「with this knob on, **name-based** SSRF is no longer caught」。
2. **wasm 网络策略枚举**（`encephalon/src/wasm/runtime.rs:9-48`）：`DenyAll` / `AllowLoopback` / `AllowEgress{ allowed_hosts }`。
3. **回环不走代理**（`synapse/src/http_client.rs`）：这是**代理处理**统一点，**不是白名单**。

**⇒ 明确回答「有没有一个可以插桩/拦截所有出网请求的集中点」：不存在。** `reqwest::Client` 在各仓**各自 new**（synapse/prefrontal/neuron/desktop 互不复用），业务仓里 `allowlist|whitelist|egress|deny_list|blocklist` **零命中**（命中全是文档散文／vendor／副本）。

**⇒ 对本方案的含义**：**小程序的联网必须走宿主自己的一条出网通道**（不能直接给 `wx.request` 放行），否则我们既管不住域名、也拦不住 SSRF 到本机端口（`http://127.0.0.1:60636` 就是我们的大脑端口！）。

### 3.4 授权模型（现有可承接面）

#### 3.4.1 移动端：**有一整套**（可直接承接）

| 层 | 文件:行 | 事实 |
|---|---|---|
| 档位枚举 | `shadow-mobile/lib/services/capabilities/capability.dart` | `enum AuthorizationMode { askEveryTime('ask'), fullAccess('full'), disabled('off') }`；9 枚 `Capability`（`calendar_read` / `calendar_write` / `contacts` / `sms` / `photos` / `notifications_read` / `mobile_use` / `media_generate` / `intent_action`） |
| 持久化 | 同上（`CapabilityPolicyStore`，键 `capabilityModes`） | `modeFor()` 未配置 ⇒ **默认 `askEveryTime`**（注释逐字：「默认值必须是**最保守**的那个…默认『完全访问』⇒ ⇒ 那不是『授权』，那是『默认同意』」） |
| 解析失败 | `fromWire` | **fail-closed**：认不出来 ⇒ 整条丢掉 ⇒ 保持「每次询问」 |
| 策略层 | `shadow-mobile/lib/providers/capability_policy_provider.dart` | 三层串联（系统权限 → 应用层档位 → 执行时那道闸）逐字注释；`deviceActionsAllowedFor(policy)` 是**纯函数**（可单测） |
| 声明层 | `lib/services/capabilities/capability_declaration.dart` | `PermissionDeclarationVerdict{matched, missing, mismatch}`；判据逐字：「**声明 ⊆ 真实需要**」＋「**声明不能放大权限**」 |
| 工具层 | `lib/services/client_tools/client_tool_registry.dart:30,40,65` | `ClientTool{ requiresApproval, capability }`；档位 `off` ⇒ 工具**从 `tools` 数组里消失**（`:376`） |
| 执行闸 | `lib/providers/chat_provider.dart:2048,2225,2261` | `_needsApproval`（两道闸：工具自声明 ＋ 能力档位）；**拒绝会把拒绝本身回传大脑**（`:2261-2266`） |
| **授权 UI（Flutter）** | `lib/widgets/chat/tool_call_card.dart:228-246`（Allow/Deny 两钮）＋ `lib/widgets/settings/capability_grants_section.dart:35,203`（逐项授权列表）＋ `lib/services/capabilities/capability_i18n.dart:15,38-45`（**「这句是用户点头前读到的唯一说明 ⇒ 必须说人话」**） | 已有现成范式 |

#### 3.4.2 桌面端：**没有**「按能力逐项授权」那一套

- `shadow-desktop/src` grep `capabilityModes|authorizationMode|AuthorizationMode` ⇒ **0 命中**。
- 桌面端的 `capability*` 是**另一个含义**：「模型能力档（llm/asr/tts/vad）」（`src/lib/capabilityDefaults.ts:31,461,471`、`src/components/business/AgentCapabilityPicker.tsx:11-14`）。
- 桌面端**有**审批卡与记账卡：`src/components/chat/ToolApprovalCard.tsx:14-15,47,128,146`（approve/deny）、`src/components/chat/BookkeepingCard.tsx:107,259,275`、i18n `src/i18n/zh-CN.json:703-704,991-992`。

#### 3.4.3 家族里的其它授权面

- **LAN 共享授权**（`src-tauri/src/lan_shared/capability.rs:19`；前端 `src/lib/lanSharedClient.ts:109` `LanSharedGrants{ inference.capabilities, files.model_ids, memory.zones/modes, agents.names }`）—— **设备间**授权，与「小程序能不能跑某能力」**不是一回事**。
- **ACP 权限裁决**（`src/types/index.ts:526` `AcpPermissionDecision = 'allow' | 'allow_always' | 'deny'`）—— 外部编码 agent 的权限裁决，**范式可抄**。

### 3.5 模型类型分类面（neuron）—— 要不要为「小程序运行沙箱」加一格？

**结论：不加。**

- 分类面定义：`neuron/src/models/category.rs`（`CATEGORIES_CONTRACT = "neuron.models.categories/1"`(`:55`)、`ALL_CATEGORIES`(`:75`)、`CategoryMeta`(`:86`，字段 `id/label/kind/local/criteria`)、`CATEGORY_META`(`:104`)、`classify`(`:233`)、`categories_surface`(`:308`)、`describe_categories`(`:439`)）；路由 `neuron/src/server/mod.rs:100-101`（`/v1/models/categories`）。
- 那面是**模型类型/可用性分类**（类型轴 `types[]` ＋ 分类轴 `categories[]`），**与「小程序运行沙箱」无关**。
- ⚠️ 加格成本真实存在：分类取值域是**闭集**（`ALL_CATEGORIES` 与 `CATEGORY_META` 必须等长，测试 `the_category_vocabulary_is_closed` 钉住）⇒ ⇒ 往里塞「小程序沙箱」会**污染模型分类语义**。
- 若要给「小程序市场」配模型（如编码 agent 用哪枚 LLM），该走**另一个面**：`/v1/engines/recommendation`（`neuron/src/server/mod.rs:113`）。

**⇒ 小程序的能力词汇表应当是**「本体 CRUD / agent 调用 / 联网 / 存储 / 文件 / 设备…」**这一套新词表**，与 `Capability::ALL`（11 枚，设备能力）**并列而非混入**；映射表在宿主侧维护。

---

## 4. 关键风险（据实，不修饰）

| # | 风险 | 证据 | 后果 |
|---|---|---|---|
| R1 | **上游不是沙箱** | `desktop/README.md` 逐字：「同源 iframe + Worker **不是恶意第三方代码的完整沙箱**；**未提供网络域名授权清单、任意文件系统 API、强制独占进程或 CPU/内存配额**」 | 用户导入第三方包 ⇒ **代码在我们进程里跑**，我们的授权闸必须**逐条覆盖**（尤其 `wx.request` 默认开着） |
| R2 | **桌面运行时的网络/存储是内置的** | `desktop/sdk/Native-APIs.md`：`request`、存储、剪贴板、文件选择、TCP/UDP、BLE **随完整运行时提供，无需宿主逐个注册** | 只写「授权弹层」不够 ⇒ ⇒ 必须**覆盖内置实现**（注册同名处理器）才能真正断网 |
| R3 | **上游高频迭代** | 8 天内 4 beta ＋ 2 stable；仓库创建仅 20 个月 | 必须**钉版本 ＋ vendor 源码 ＋ 离线取件**，不能「跟着 latest 走」 |
| R4 | **移动端 Android SDK 无中央仓** | `jitpack.yml` 是本地 `publishToMavenLocal` 流程；上游 flutter 示例用 composite build | ⇒ 要么 vendor 源码（我们要背 `engine_qjs` 的 NDK 编译），要么依赖 jitpack 在线构建（国内可达性未测） |
| R5 | **minSdk 24 → 26** | dimina 要求 API 26+；我们 `minSdk = 24` | 连带影响未测（其它原生依赖） |
| R6 | **桌面运行时需要 WebView2** | 上游文档：Windows 需装 WebView2 Runtime | 我们已有（本来就是 Tauri/WebView2 应用）⇒ ⇒ **版本兼容未测** |
| R7 | **把 .exe 放进 Tauri 资源面是第一次** | `bundle.resources` 现在 10 条全是 `onnx/dll/vrm`，**零 `.exe`** | 打包体积、杀软误报、代码签名与公证（上游明确要求：「打包时仍须完成对应平台运行时依赖、**签名和公证**」） |
| R8 | **上游不签包** | §1.5.4 | 市场分享的信任模型**完全自建**（§5.4） |
| R9 | **本体面没有「批量直写」与「更新」端点** | §3.1.4 | 小程序侧要做「可视化业务流转」⇒ 需要在宿主侧补一层批量/更新封装 |
| R10 | **agent 面要 shadow key** | §3.2 | 小程序不能直连 ⇒ 要宿主代发 ＋ 审计 |

---

## 5. 方案

### 5.1 三条路线对比

> 人日量级是**估算**（依据：已实读的接入面数量 ＋ 上游 SDK 形态），**不是实测读数**。含「我方侧」工作量，不含产品打磨与市场运营。

| 维度 | **① 真 dimina 运行时嵌入**（原生宿主 ＋ 边车 node 编译） | **② Web 路线**（跨端小程序框架编译到 H5，复用现有 WebView） | **③ 混合**（真运行时只上桌面端，移动端先走 Web） |
|---|---|---|---|
| **桌面端跑小程序** | ✅ 官方 `tauri-plugin-dimina`（独立窗口 ＋ 独立进程 ＋ 独立 WebView2） | ✅ `@dimina/fe-container-sdk` 嵌现有/子 webview（我们已有 `preview_window.rs` / `inline_preview.rs` 两套子 webview 面） | ✅ 同 ① |
| **移动端跑小程序** | ✅ dimina Android SDK（QuickJS ＋ Android WebView）＋ `MethodChannel`；**但**要 vendor 源码 ＋ minSdk 26 | ✅ `webview_flutter` **已装**（4.13.0），成本最低 | ✅ 先 Web（后端不变），Android 原生留待二期 |
| **导入小程序包** | ✅ 桌面：导入**编译产物目录**（`importApp`）；移动：安装 Dimina ZIP | ✅ 两种形态都行（Web 侧直接喂目录/ZIP） | ✅ 同 ① |
| **管理包（多包/版本）** | ✅ 上游有 `isExistsApp`/`getAppVersionInfo`/`installMiniProgram`/`uninstallMiniProgram`（Android/iOS/Harmony 都有） | ⚠️ 要自己写（IndexedDB/文件目录管理） | ✅ 同 ① |
| **带编译器** | ✅ `@dimina/compiler`（npm）＋ node 边车；桌面可做**真离线 vendor** | ✅ 同一个编译器（编译产物一样） | ✅ 同 ① |
| **本体 CRUD** | ✅ 宿主注册扩展 Bridge（`wx.extBridge`）或覆盖内置 API ⇒ Rust handler ⇒ hippocampus | ✅ 同（Web 扩展模块亦支持） | ✅ 同 ① |
| **agent 调用** | ✅ 宿主代发 `/shadow/v1/conversations/{id}/messages` | ✅ 同 | ✅ 同 ① |
| **联网** | ⚠️ **必须覆盖内置 `wx.request`**（否则默认全开） | ⚠️ 同（Web 侧要自己做 fetch 拦截） | ✅ 同 ① |
| **逐项授权** | ⚠️ 宿主自建（上游无权限模型 ＋ 非沙箱） | ⚠️ 同 | ✅ 同 ① |
| **市场 ＋ 分享** | ⚠️ **签名/信任模型自建**（上游不签包） | ⚠️ 同 | ⚠️ 同 |
| **编码 agent 闭环** | ✅ 上游 `@dimina/generator` 已有骨架（**未发 npm**，要 vendor 或自研适配器）；移动端那一半没有 | ✅ 同 | ✅ 同 ① |
| **代价（我方）** | 桌面 8–12 ＋ 移动 10–15 ＋ 桥接/授权 8–12 ⇒ **≈ 26–39 人日** | 桌面 6–9 ＋ 移动 3–5 ＋ 桥接/授权 6–9 ⇒ **≈ 15–23 人日** | 桌面 12–17 ＋ 移动 3–5 ＋ 共用桥接/授权 8–12 ⇒ **≈ 23–34 人日** |
| **主要风险** | R4（Android SDK 无仓 ＋ NDK 编 QuickJS）＋ R5（minSdk）＋ R7（首次把 .exe 进打包面） | R1/R2（授权仍自建）＋ **桌面端 iframe 已被我们自己否决过**（需走子 webview/独立窗口）＋ **没有原生能力**（BLE/TCP/UDP 缺失）＋ Web 侧无版本管理 | 同 ①，但**移动端能力与桌面端不一致**（用户会问「为什么手机上少一半」） |
| **可回退性** | 低（装了 SDK 就是装了） | **高**（Web 容器可整体撤掉） | **高**（只有桌面端是重承诺） |

### 5.2 推荐路线：**③ 混合**，分四阶段

**理由（三条）**

1. **桌面端走真运行时几乎不增成本**：上游**已经写好了 Tauri 2 插件**，落点（`bundle.resources` ＋ Rust 注册插件）与我们的 `vr_glasses.rs` / `acp_dispatch.rs` 同型 ⇒ ⇒ 桌面端的边际成本主要在**边车编译器** ＋ **授权闸**，不在运行时。
2. **移动端的真运行时成本被高估为「必须」，实为「可以后置」**：Android SDK 要 vendor QuickJS（NDK 编）＋ 抬 minSdk ⇒ ⇒ 这是**独立的一条刀**，不该与桌面端绑在一刀里；而 Web 侧**已有 `webview_flutter`**，本体 CRUD/agent/联网三条能力**在 Web 侧一样能拿到**（都是宿主代发的 HTTP）。
3. **风险集中在授权而不是运行时**：R1/R2 表明**无论哪条路线，授权闸都得宿主自建** ⇒ ⇒ 授权闸是**共投资产**，先做它不吃亏。

**阶段切分**

| 阶段 | 目标 | 出口判据 |
|---|---|---|
| **P0 · 授权词汇与闸（先做，不挑路线）** | 定义「小程序能力」词表（本体CRUD／agent／网络／存储／文件…）＋ 落地 `Capability × appId` 两维授权模型（扩展移动端 `CapabilityPolicyStore` 的键结构）＋ 桌面端授权卡 | 纯函数单测钉住「默认全 ask」「拒绝回传」「解析失败 fail-closed」 |
| **P1 · 桌面端真运行时 ＋ 边车编译器** | 接 `tauri-plugin-dimina` ＋ 资源登记 ＋ `importApp` ＋ 三个能力的扩展 Bridge ＋ node 边车跑 `dmcc build` | 真机能：导入一个编译产物 → 打开窗口 → 调一次本体 `teach` → 授权卡出现 |
| **P2 · 移动端（先 Web，后原生）** | `webview_flutter` 容器 ＋ 同套授权闸 ＋ 同套包格式 | 真机（arm64）能跑同一个包 |
| **P3 · 市场与签名 ＋ 编码 agent 闭环** | 包签名/校验/能力清单随包走（§5.4）＋ 市场 UI；接 `@dimina/generator`（vendor 或自研 provider 适配器）到 neuron's LLM 面 | 装一个「别人签的包」与一个「自己签的包」，签名状态展示正确；描述需求 → 出源码 → 本地编译 → 预览 → 保存 |

### 5.3 「带编译器 ＋ 边车 node」链路设计（桌面端）

**链路**

```
用户源码（小程序工程目录）
   │  dmcc build -c <project> -s <out>          ← 边车 node 进程
   ▼
Dimina 编译产物目录（appId/…：main/app-config.json + main/logic.js + 页面 + static/）
   │  ① 宿主侧校验（结构/体积/文件数/拒绝符号链接）
   │  ② 签名校验（若包带签名）
   │  ③ 写入 miniapps/<appId>/
   ▼
Dimina 桌面运行时（独立进程：Dimina Desktop.exe + WebView2）
   ▲  宿主注册的能力（Rust handler）→ 本体 CRUD / agent / 受管网络
   ▼
小程序窗口（独立 WebView2 窗口）
```

**依赖清单（逐项，含落地口径）**

| 依赖 | 结论 | 落地口径 |
|---|---|---|
| node 运行时 | **必须**（`dmcc` 要 `>=22.22.3`） | 随包分发一份 **node.exe**（钉版本 ＋ 随 LICENSE 归档）；落点建议 `src-tauri/resources/dimina-toolchain/node/`；**或**改用 `bundle.externalBin`（Tauri 官方 sidecar 机制，我们**目前没有**，但加它很便宜） |
| 编译器 | `@dimina/compiler@1.5.2`（Apache-2.0） | `npm pack` 取 tgz ＋ **vendor 整棵依赖树**（`oxc-parser` win32-x64-msvc ＋ `esbuild` ＋ `sass` …）⇒ **运行时零联网**；国内取件走 `registry.npmmirror.com` |
| 产物形态 | **目录树**（不是 zip） | 桌面端 `packagesDir` 指向含 `<appId>/` 的目录；导入走 `importApp(absolutePath)`（Tauri 权限 `dimina:allow-import`） |
| 离线 | **可以做到全离线** | 前提：**不执行 `npx`**（npx 每次可能去 registry 查）⇒ 改成直接调用 vendor 目录里的 `dist/bin/index.js` |
| 增量 | ✅ 上游有 `compile-cache.json` ＋ `--watch` | 编辑器体验可复用 |
| 体积 | ⚠️ **未测**（见 §7） | 落地前量一次：node.exe ＋ vendor 树 ＋ dimina runtime ＋ 小程序包 |
| 签名 | ❌ 上游不提供 | 我们自签（§5.4） |

**Rust 侧接线（形状照抄现有范式）**

- 启动编译器：新增 `#[tauri::command]`（仿 `vr_glasses::vr_glasses_launch`）→ `quiet_process::tokio_command(node_exe)` ＋ `.args(["<vendor>/@dimina/compiler/dist/bin/index.js", "build", "-c", work, "-s", out])` ⇒ **子进程收口唯一**（`quiet_process.rs`），Windows 下不弹黑窗（`CREATE_NO_WINDOW`）。
- 通信：**一次性 stdout 解析**（仿 `worktree_manager.rs:39,76` 的 git 子进程范式）—— 编译是一次性任务，不需要常驻 IPC。
- 运行时管理：**直接用 `tauri-plugin-dimina`**（它自己管进程生命周期 ＋ 退出回收）。

### 5.4 「市场 ＋ 分享」的前置：签名与信任模型

**前置事实**

1. 上游**不签包**（§1.5.4）⇒ ⇒ 信任模型**全部自建**。
2. 桌面端导入的是**目录** ⇒ ⇒ 我们可以在目录里**多放一个文件**；移动端 ZIP **根目录「至少包含」**三个文件 ⇒ ⇒ **额外文件允许** ⇒ ⇒ **能力清单随包走可行**。

**建议的「市场包」结构**

```text
<market-package>.zip
├── config.json                 # dimina 原生：appId/name/path/versionCode/versionName
├── main/app-config.json        # dimina 原生
├── main/logic.js               # dimina 原生
├── main/…                      # dimina 原生（页面/样式/static）
├── shadow-manifest.json        # 我们加：能力清单与元数据
└── signature.ed25519           # 我们加：清单签名
```

**`shadow-manifest.json`（建议字段）**

```json
{
  "schema": "shadow.miniapp/1",
  "appId": "com.example.flow",
  "name": "业务流程看板",
  "version": "1.0.0",
  "author": "…",
  "source": "market|local|self-signed",
  "requestedCapabilities": [
    { "id": "ontology.read",  "scope": ["tenant:default"] },
    { "id": "ontology.write", "scope": ["tenant:default"] },
    { "id": "agent.invoke",   "scope": ["agent:default"] },
    { "id": "network.http",   "scope": ["deny-all"] }
  ],
  "entry": { "appConfig": "main/app-config.json", "logic": "main/logic.js" },
  "payload": { "sha256": "…" },
  "publisherKeyId": "…"
}
```

**签名与校验（建议）**

| 环节 | 规则 |
|---|---|
| **谁签** | 三种来源三种信任：① **官方市场签**（平台持私钥，Ed25519）② **作者自签**（作者持私钥，公钥随市场条目发布）③ **未签名**（本地导入的第三方包） |
| **签什么** | `shadow-manifest.json` 的**规范化字节**（不含 `signature.ed25519` 本身）＋ `payload.sha256`（覆盖 `main/` 与 `config.json`） |
| **怎么校验** | 安装前：① 验签 ⇒ ② 比对 payload sha256 ⇒ ③ 结构校验（必需文件存在、体积 ≤ 256 MiB、文件数 ≤ 20000、**拒绝符号链接**）⇒ ④ 全部通过才原子发布（失败保留旧包） |
| **用户看到什么** | 安装前清单页：包名、作者、**签名状态**（已验证／作者自签／未签名）、**逐项能力清单**（默认全「每次询问」）、体积、来源、更新时间 |
| **未签名的包** | 允许安装，但：① 明确标「未验证」② **所有能力默认「每次询问」**（与移动端 fail-closed 口径一致）③ 不允许请求「免询问」档 |
| **能力清单的效力** | 清单是**申请**，不是**授权** ⇒ ⇒ 运行期仍由授权闸裁决（§5.5）⇒ ⇒ **清单里没有的能力 ⇒ 运行时也不给**（fail-closed） |

### 5.5 逐项授权的落点设计（我方）

**三处落点（每处都要有）**

1. **声明面（包旁）**：`shadow-manifest.json#requestedCapabilities`（§5.4）⇒ **清单里没有 ⇒ 运行期也不给**。
2. **裁决面（宿主）**：新增 **`Capability × appId` 两维策略**。
   - 移动端现有：`CapabilityPolicyStore` 键是 `capabilityModes`（**全局一维**）⇒ ⇒ **要扩成两维**（`appId → capability → mode`），**现有单维语义要保持兼容**（不然移动端既有闸会红）。
   - 桌面端**目前没有**这套 ⇒ ⇒ 新建（可复用移动端的 `AuthorizationMode{ask,full,off}` 三档语义 ＋ 落盘位置用现有 `tauri-plugin-store`）。
   - **默认档必须是 `ask`**（与移动端逐字口径一致：「默认『完全访问』⇒ ⇒ 那不是『授权』，那是『默认同意』」）。
3. **呈现面（宿主画，不许小程序自绘）**：
   - 桌面端：复用 `ToolApprovalCard.tsx`（approve/deny）＋ 新增「逐项授权列表」页（仿移动端 `capability_grants_section.dart`）。
   - 移动端：复用 `tool_call_card.dart` ＋ `capability_grants_section.dart`。
   - ⚠️ **文案必须说人话**（移动端口径逐字：「这句是**用户点头前读到的唯一说明** ⇒ ⇒ 必须说人话 ⇒ ⇒ 不能拿工具描述（那是**写给模型**的英文技术散文）顶替」）。
   - **拒绝 ⇒ 把拒绝回传小程序**（失败回调 ＋ 明确原因 ＋ 不重试轰炸）—— 这是「拒绝后怎么表现」的答案：**像失败一样失败，而不是静默挂起**。

**四条能力各自的接法**

| 能力 | 挂载点 | 授权粒度 | 拒绝表现 |
|---|---|---|---|
| **本体 CRUD** | 宿主注册扩展 Bridge（模块名如 `ShadowOntology`）→ Rust handler → hippocampus HTTP（**按小程序一枚 static token ⇒ 绑定一个 tenant**） | `ontology.read` / `ontology.write`（可再细分 import/ingest/delete） | 小程序侧 `fail` 回调 ＋ `errMsg` 说人话 |
| **agent 调用** | 宿主代发 `POST /shadow/v1/conversations` ＋ `…/messages`（**宿主持 shadow key**） | `agent.invoke`（可再细分 agent 名 ＋ 工具名） | 同上；宿主侧留审计 |
| **联网** | ⚠️ **必须覆盖内置 `wx.request`**（注册同名处理器 ＋ 域名白名单 ＋ 禁私网/回环）；或走我们自己的一条受管通道 | `network.http`（＋ 域名白名单子项） | 同上 |
| **存储/文件/设备** | dimina 内置的那些**默认开着** ⇒ 若要逐项授权，**同样必须覆盖**（`setStorage`/`getStorage`/`chooseMessageFile`…） | 各一枚 | 同上 |

**关键风险提醒（R2 的落点）**：⚠️ **只加「授权弹层」是不够的** —— 上游文档逐字说内置能力「随完整运行时提供，**无需宿主逐个注册**」⇒ ⇒ **必须逐个覆盖内置实现**，否则用户看到的授权弹层是**假的**。

### 5.6 首个可交付切面（最小但像真的）

**切面定义**

> **用户导入一个小程序包 → 宿主里跑起来 → 调一次本体 CRUD → 逐项授权弹层 → 结果可视化。**

**范围（刻意收窄）**

| 维度 | 取值 |
|---|---|
| 平台 | **仅桌面端**（Windows） |
| 包形态 | **Dimina 编译产物目录**（不是 zip、不是源码）；由我们用 `dmcc` 现场编一个示例小程序 |
| 小程序 | 一个「本体看板」示例页：列出 `tenant=default` 的三元组、显示一张表；顶部一个按钮「新增一条事实」 |
| 能力 | **只开 `ontology.read` ＋ `ontology.write`**；其余（网络/存储/设备）一律不申请 |
| 授权 | 首次调用 ⇒ 桌面端弹 Allow/Deny 卡（复用 `ToolApprovalCard` 形状）；拒绝 ⇒ 小程序收到 `fail` ＋ 人话原因 |
| 可视化 | **用小程序自己的页面渲染**（**不用 A2UI**，避免两条渲染线混用） |
| 编译器 | 边车 node ＋ vendor `@dimina/compiler` ⇒ 现场编译示例小程序源码 |

**工作量级（估算）**：**6–9 人日**

| 子项 | 人日 |
|---|---|
| 边车 node ＋ vendor 编译器 ＋ `dmcc build` 跑通（**含离线包**） | 2–3 |
| dimina 运行时取件（国内镜像 ＋ sha256 核对）＋ `bundle.resources` 登记 ＋ 插件注册 | 1–2 |
| 导入面（选目录 → 结构校验 → `importApp`） | 1 |
| 扩展 Bridge ＋ 本体两个动作（read/write）＋ static token 绑定 tenant | 1–2 |
| 授权卡 ＋ 两维策略落地（先只做 appId 一维也行）＋ 拒绝路径 | 1–2 |

**前置缺口清单（缺了就得先补）**

1. ⛔ **桌面运行时取件通道**：GitHub Releases 附件名已知（`dimina-desktop-sdk-{ver}-windows-amd64.zip` ＋ `SHA256SUMS-desktop.txt`），但**本次未取到 release 列表**（见 §7）⇒ 需先确认国内镜像可得 ＋ sha256 一致。
2. ⛔ **WebView2 版本兼容**：我们的 WebView2 与 dimina 运行时的要求是否冲突（未测）。
3. ⛔ **许可证归档动作**：随包附 Apache-2.0 副本 ＋ NOTICE 说明（上游无 NOTICE ⇒ 只需保留归属声明）＋ **在产品里标注「基于 didi/dimina」**。
4. ⚠️ **首次在 Tauri 资源面放 `.exe`**：打包体积 ＋ 杀软误报 ＋ **Windows 代码签名与公证**（上游明确要求）。
5. ⚠️ **本体调用凭据**：每小程序一枚 static token ＋ tenant 绑定（**绝不发 admin token**）。
6. ⚠️ **授权模型要扩 appId 维度**：移动端 `CapabilityPolicyStore` 现为全局一维；桌面端从零建。
7. ⚠️ **内置能力默认开**：即使切面只申请本体能力，**默认的 `wx.request` 仍开着** ⇒ ⇒ 切面里必须**先覆盖掉 `request`**（否则「逐项授权」是假的）。

---

## 6. 取证件

| 文件 | 内容 |
|---|---|
| `evidence/2026-12-22-dimina/dimina-LICENSE.txt` | 上游 Apache-2.0 **逐字**副本（11 615 字节），来源 `didi/dimina@8c50055e` |
| `evidence/2026-12-22-dimina/upstream-facts.json` | 实测事实快照：版本、日期、star/fork、许可、依赖、发行物命名 |
| `evidence/2026-12-22-dimina/upstream-excerpts.md` | 上游关键文档**逐字节选**（桌面运行时边界 / 原生 API 清单 / 扩展 Bridge / 包管理 / AI 生成）＋ 归属声明 |

---

## 7. 未测到项（逐条，不许含糊）

| # | 未测到 | 缺什么数据 | 怎么补 |
|---|---|---|---|
| U1 | **dimina 运行时没跑起来过**（未装、未编、未启动 `Dimina Desktop.exe`） | 无任何运行时级读数 | 装预编译 runtime ＋ 打开一个示例小程序 ⇒ 记窗口/进程/日志 |
| U2 | **`dmcc build` 没在 Windows 真跑过** | 只读了包元数据与依赖清单，**没执行** | `npm pack @dimina/compiler@1.5.2` ＋ vendor ＋ 在 Windows x64 跑一次 `build` |
| U3 | **依赖的 win32-x64 原生二进制未逐个核对** | `oxc-parser` 有 `binding-win32-x64-msvc`（已核）｜**`esbuild`/`sass` 未核** | `npm pack` 后查 `node_modules/**/package.json` 的 `optionalDependencies` |
| U4 | **离线包体积未量** | 无 | vendor 完量一次（node ＋ 依赖树 ＋ runtime ＋ 包） |
| U5 | **桌面运行时 Release 附件的可得性未验** | GitHub API 经镜像多次失败；`releases` 页面经 `gh-proxy.com` 拿到的是**代理落地页**（不是 release 列表）⇒ ⇒ **最新版本号与附件 URL 未知** | 换镜像（ghfast/ghproxy）取 release 列表 ＋ 核对 `SHA256SUMS-desktop.txt` |
| U6 | **WebView2 版本兼容未测** | 无 | 装 runtime 后跑一次 ⇒ 看窗口起不起来 |
| U7 | **dimina Android SDK 能否进 shadow-mobile 未验** | 未 vendor、未编 QuickJS、未改 minSdk | ① vendor `android/dimina` ＋ `android/engine_qjs` ⇒ ② minSdk 24→26 ③ 连带影响清单 |
| U8 | **minSdk 24→26 的连带影响未知** | 无 | 列出所有依赖的 minSdk 要求 |
| U9 | **「本体调用凭据」按 appId 限权的可行性未验** | hippocampus 只有 none/static/jwt 三模式；**没有**「按小程序限权」的现成语义 | 设计「static token ＋ 每小程序一枚」或「jwt grant 扩展」 |
| U10 | **dimina 扩展 Bridge 在桌面端的实际注册名与参数形状未实跑** | 只读了文档 | 真跑一次 `wx.extBridge`（含 `fail` 分支） |
| U11 | **「覆盖内置 `wx.request`」是否真能拦住所有出网未验** | 文档说「宿主仍可注册允许的一次性移动 API 来覆盖内置异步实现」⇒ 但**未实跑验证覆盖 `request` 生效** | 实跑：小程序发 `wx.request` ⇒ 看是否被宿主拦到 |
| U12 | **无沙箱带来的实际风险未量化** | 已知「同源 iframe + Worker 非完整沙箱」⇒ 但**未实测**小程序能否读到宿主上下文 | 造一个恶意样本小程序 ⇒ 实测它能摸到什么 |
| U13 | **上游 fork 生态未查**（是否有社区在做桌面化/跨平台） | GitHub forks 端点未取 | API 取 fork 列表 |
| U14 | **star/fork 读数是单次快照**（经 `gh-proxy.com` 转发） | 非官方 API 直连 | 换直连/多镜像复核 |
| U15 | **A2UI 与小程序同屏的视觉/交互冲突未验** | 只做了代码层面对照 | 出一个「对话里开小程序」的原型看 |
| U16 | **包签名的密码学方案只到设计层** | 未实现、未跑 | 用 `ed25519` 跑一次「签→验→篡改→拒」四步 |
| U17 | **本刀零编译、零单测**（遵纪律） | 无编译级/单测级读数 | 见 §7 补测条件 |
| U18 | **@dimina/generator 未发 npm** ⇒ 其**实际 API 形状**只从文档读到 | 未安装 | vendor 源码读 `fe/packages/generator/` |
| U19 | **桌面运行时的存储隔离/目录约定未实读全** | 只读到「Go 存储以 appId 分目录」「MyGo Session 隔离」 | 读 `desktop/storage.go` ＋ 实跑 |

**补测条件（遵家族纪律）**：编译级／单测级读数需**空闲内存 ≥ 2048 MiB ＋ cargo/rustc ＝ 0 ＋ C 盘 ≥ 100 GiB**（本轮 C 盘 838.90 GiB ✔，内存与并发编译状态**未复核**）。

---

## 8. 复现命令（怎么验证本文）

```powershell
# 取上游（国内镜像）
git clone --depth 1 https://ghproxy.net/https://github.com/didi/dimina.git $env:TEMP\dimina-probe

# 许可原文
Get-Content $env:TEMP\dimina-probe\LICENSE -Raw

# Tauri 插件面（版本/权限/命令）
Get-Content $env:TEMP\dimina-probe\desktop\sdk\tauri\Cargo.toml -Raw
Get-Content $env:TEMP\dimina-probe\desktop\sdk\tauri\permissions\default.toml -Raw

# 运行时边界（⚠️ 非沙箱）
Select-String -Path $env:TEMP\dimina-probe\desktop\README.md -Pattern '不是恶意第三方代码的完整沙箱'

# 编译器包元数据（国内 npm 镜像）
Invoke-RestMethod https://registry.npmmirror.com/%40dimina%2Fcompiler | Select-Object name,version,license
```

**我方侧取证点**（全部只读）：
`hippocampus-server/src/lib.rs:936-1052`（本体路由）｜`hippocampus-server/src/handlers_ontology.rs:103-128`（写形状）｜`hippocampus-server/src/auth.rs:13-19,385-442`（鉴权）｜`encephalon/src/api/shadow.rs:86-128,804-857`（agent 面）｜`shadow-desktop/src/lib/encephalonClient.ts:2027-2232`（客户端）｜`synapse/src/wasm/host_http.rs`（出网闸范式）｜`shadow-mobile/lib/services/capabilities/capability.dart`（三档授权）｜`shadow-mobile/lib/providers/chat_provider.dart:2048,2225,2261`（执行闸）｜`neuron/src/models/category.rs:55-104,308,439`（分类面）｜`shadow-desktop/src-tauri/src/quiet_process.rs:20-50`（子进程收口）｜`shadow-desktop/src-tauri/src/acp_dispatch.rs:55-104`（stdio IPC 范式）。
