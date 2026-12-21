# WASM 运行时迁入大脑 ＋ 多端兼容 ＋ ABI 版本握手（第一刀）

> 事项：叶区 WASM 化与端脑去留 ｜ 刀：2026-12-21 第一刀（WASM 运行时迁移与多端兼容）
> 用户逐字：「**wasm 运行时迁入大脑需要多端兼容**」
> 本文只写**已实读**的事实（文件＋行号）与**已跑**的读数；未跑的一律写「未测到＋缺什么数据」。

---

## ❶ 一句话结论

**运行时本来就在大脑仓这一侧**（`synapse` 是大脑仓自己的基础库，`encephalon` 是大脑仓本体），
真正缺的不是「搬」，而是三样：**按 target 裁剪的开关**（今天 `wasmtime` 无条件依赖 ⇒
32 位 ARM 编不出来）、**ABI 版本握手**（今天 `synapse/src` 零命中 `synapse_abi_version`
⇒ 不兼容组件被静默接受 ⇒ 表现为「静默少一个叶区」）、**安装面先握手后注册叶区**
（今天只存字节不看内容）。
⇒ ⇒ 本刀把这三样都落进了隔离工作树，并配一道机器判据闸（11 条判据 ＋ 11 枚对抗式变异自检）。

---

## ❷ 取证：WASM 运行时的真实形态与依赖落点

### ❷❶ 三仓边界（本刀实读，**纠正上一轮复核件的一处归属错误**）

| 仓 | 它是什么 | 与 WASM 的关系 |
|---|---|---|
| `synapse` | **大脑仓的基础库**（`Cargo.toml` 首行描述「shared foundation library for the Shadow platform」）；脑仓 `encephalon` 用 path 依赖吃它（`encephalon/Cargo.toml:45`：`synapse = { path = "../synapse", features = ["ziti"] }`） | **WASM 运行时的实现本体在这里**：`src/wasm/runtime.rs`（`WasmRuntime`／`Engine`／`Linker`／`Store`）、`src/wasm/instance.rs`、`src/wasm/manager.rs`、`src/wasm/registry.rs`、`src/wasm/package.rs`、`src/wasm/host_http.rs` |
| `encephalon` | **大脑仓本体**（描述：「Encephalon — the complete agent: A2A server + lobe routing + 间脑 + 海马体 + a single neuron inference runtime」） | **叶区形态与安装面在这里**：`src/registry/mod.rs:13-23`（`LobeKind` 四个变体）、`src/a2a/skill_router.rs:329-340`（`LobeKind::Wasm` 派发）、`src/api/wasm_install.rs`（安装 → 注册叶区）、`src/wasm/http_bridge.rs`（桥）、`src/mcp/runtime.rs`（MCP 侧运行面） |
| `mcp-wasm` | **客侧组件**（`crate-type = ["cdylib", "rlib"]`，描述：「runs inside the brain (Encephalon) as a WebAssembly module」） | 跑在大脑里的 WASM 镜像；`wasmtime` 在它这里**只是 dev-dependency**（宿主侧测试用） |

⚠️ **纠正**：上一轮复核件（`2026-12-21-leaf-wasm-pilot-recheck.md`）把 `LobeKind` 的位置写成
`synapse/src/registry/mod.rs:13-23` ⇒ ⇒ **那个路径在 `synapse` 里不存在** ⇒ ⇒
真身是 `encephalon/src/registry/mod.rs:13-23`（本刀实读确认：`pub enum LobeKind` 在第 13 行，
`Wasm` 变体在第 15 行）。
⇒ ⇒ **「大脑仓 = synapse」这个说法本身要拆开**：`synapse` 是大脑仓的**库**，`encephalon` 是大脑仓的**本体**；
本刀按用户指令把**运行时依赖与 feature gate 落进 `synapse`**（运行时实现就在那儿），
并把**安装面的握手落进 `encephalon`**（叶区注册在那儿）。

### ❷❷ 运行时依赖落点（改前）

- `synapse/Cargo.toml`：`wasmtime = "50"` ＋ `wat = "1"` 写在 **`[dependencies]`（无条件）**
  ⇒ ⇒ **任何 target 都会把 wasmtime 拖进依赖图** ⇒ ⇒ 32 位 ARM 必然编不出来。
  注释已写明版本口径（2026-11-20 由 20 抬到 50，MSRV 1.97）。
- `encephalon/Cargo.toml`：`wasmtime = "50"`（端脑并入大脑仓时带进来的那笔依赖）—— **本刀未改**（理由见 ❹❸）。
- `mcp-wasm/Cargo.toml`：`wasmtime = "50"` 只在 `[dev-dependencies]` ⇒ ⇒ 客侧镜像里**没有** wasmtime ✔。

### ❷❸ 为什么「32 位 ARM 跑不了」是**结构性**的（不是配置问题）

本机 cargo 缓存里的上游源码（实读）：

- `~/.cargo/registry/src/index.crates.io-1949cf8c6b5b557f/cranelift-codegen-0.137.3/src/isa/`
  ⇒ 只有 `pulley_shared`／`riscv64`／`s390x`／`aarch64`／`x64` 五个目录
  ⇒ ⇒ **没有 arm32、没有 x86 32 位** ⇒ ⇒ wasmtime（cranelift 的宿主）在
  32 位 ARM／32 位 x86 上**没有代码生成器**。
- 家族仓里早就有这条记录：`shadow-mobile/android/app/build.gradle.kts:264-266`
  「**armeabi-v7a 暂不做**（2026-10-29 决定）—— 背景：阻断是 cranelift-codegen（wasmtime 的代码生成器）：
  "no supported isa found for arch `armv7`"」。

### ❷❹ ABI 契约在哪、为什么今天是空的

- 契约文档：`synapse/docs/wasm-agent-abi.md`「## ABI version」一节写明
  **每个镜像 MUST 导出 `synapse_abi_version() -> i32`，返回 `1`；宿主拒绝版本不符的镜像**；
  末节「## Stability policy」写明跨 `abi_version` 宿主一律拒绝。
- **改前**：`synapse/src` 全树检索 `synapse_abi_version` ⇒ **零命中**
  ⇒ ⇒ 规范写了、代码没实现 ⇒ ⇒ 不兼容的镜像**照样被装进大脑、照样注册成叶区**，
  派发时才发现「没有 bridge」⇒ ⇒ 症状是「**静默少一个叶区**」。

---

## ❸ 多端兼容矩阵（本刀实读＋可判依据）

「能不能装」＝该端**产物里有没有这个运行时**；「能不能跑」＝该端**有没有 wasmtime 可用后端**。

| 端 | 能不能装 | 能不能跑 | 依据（文件＋行号／实读） | 缺口 |
|---|---|---|---|---|
| **Windows x64**（桌面端 `shadow-desktop`） | 能 | 能 | cranelift 有 `x64` 后端（`cranelift-codegen-0.137.3/src/isa/x64`）⇒ wasmtime 可编可跑；`synapse` 的 `wasmtime` 声明在 target 表内（`synapse/Cargo.toml`） | **未测到**：一枚真 wasm 组件在真桌面端跑起来的读数（本刀只到判据级＋源码级） |
| **macOS arm64** | 未测到 | 架构面**能**（`aarch64` 后端在） | 同上（`src/isa/aarch64`） | **未测到＋缺什么数据**：缺一台 macOS 机器与一次 `cargo check --target aarch64-apple-darwin` 读数 |
| **macOS x64** | 未测到 | 架构面**能**（`x64` 后端在） | 同上 | **未测到＋缺什么数据**：同上（Intel Mac 读数） |
| **Linux x64**（独立脑仓 `encephalon-server`／CI） | 未测到 | 架构面**能**（`x64` 后端在） | 同上 | **未测到＋缺什么数据**：本机无 Linux；本刀没在 ubuntu runner 上跑过该闸 |
| **Android arm64**（出厂唯一 ABI） | **能**（且**只**这一种） | 架构面**能**（`aarch64` 后端在） | 出厂 ABI 集：`shadow-mobile/android/app/build.gradle.kts:280` `val supportedAbis = listOf("arm64-v8a")`；构建入口 `encephalon/scripts/build-android.ps1`（默认 target `aarch64-linux-android`，档位 `mobile-memory`）；**依赖图实测**：`cargo metadata --filter-platform aarch64-linux-android` ⇒ wasmtime/cranelift 家族 **26 个包在图里** ✔ | **未测到＋缺什么数据**：缺本刀的 `aarch64-linux-android` **交叉编译**读数（本机空闲内存 0.27–0.33 GiB ⇒ 按全局约定**挂起编译**；另需 NDK `30.0.14904198` ＋ `rustup target add aarch64-linux-android`） |
| **Android armv7** | **不能装**（不在出厂 ABI 集里） | **不能跑：运行时不支持** | ① 不在出厂集：`build.gradle.kts:280` 只列 `arm64-v8a`（`:264-266` 记着「暂不做」的决定与 cranelift 阻断原文）；② 运行时无后端：`cranelift-codegen-0.137.3/src/isa/` **无 arm32** ⇒ wasmtime 编不出来；③ **依赖图实测**：`cargo metadata --filter-platform armv7-linux-androideabi` ⇒ wasmtime/cranelift 家族 **0 个包**（x86_64／aarch64 各 26 个）⇒ ⇒ **裁剪是真的**，不是文本声明；④ 本刀把它**变成可判**：不支持端走**桩**（`synapse/src/wasm/runtime_stub.rs`，装载返回一句带架构名与支持面的可读错） | **端到端编不出来还有第二堵墙**：上游 `lance-core` 的 32 位 ARM SIMD 探针（`encephalon/Cargo.toml` 的 mobile 段自述）⇒ ⇒ 本刀只把**运行时那一堵**变成显式可判，没解海马体那一堵 |
| **Android x86_64**（模拟器） | **不能装** | — | `build.gradle.kts:251-260` 自述：APK 曾逐字声明 `native-code: 'arm64-v8a' 'x86_64'`，而 `lib/x86_64/` 里**没有** `libencephalon.so` ⇒ ⇒ 那一版已被收窄成只声明真正有运行时的那一个 | 恢复 x86_64 需要编出 x86_64 的 `.so` ＋ 补齐同目录随包库 |
| **iOS** | 不在范围（家族**没有** iOS 脑仓构建档） | 未测到 | `shadow-mobile/ios/` 只是 Flutter 骨架；脑仓的原生库构建脚本 `encephalon/scripts/build-android.ps1` **只出 Android 的 `.so`** | **未测到＋缺什么数据**：缺 iOS 构建档（xcframework ＋ 链接口径）＋ 一台 iOS 真机读数 |

⚠️ **一条贯穿全表的事实**：wasmtime 的后端是**四个 64 位架构**（x86_64／aarch64／riscv64／s390x）
⇒ ⇒ 「多端兼容」在 wasm 这一族里的真实含义是「**64 位端都能跑，32 位端一律不行**」
⇒ ⇒ 本刀把这个事实从「一条埋在 cargo 报错里的线索」变成「**一张表 ＋ 一条 build.rs 规则 ＋ 一个可判的依赖图**」。

---

## ❹ 第一刀：落在隔离工作树的三处改动

> 三个仓各一支分支，**未合主线、未推远端**；各仓主检出的在飞面**一字未动**。

### ❹❶ `synapse`（大脑库的运行时本体）—— 按 target 裁剪 ＋ 握手

1. **依赖按 target 裁剪**：`synapse/Cargo.toml` 的 `wasmtime` 从无条件 `[dependencies]` 移到
   `[target.'cfg(not(any(target_arch = "wasm32", target_arch = "arm", target_arch = "x86")))'.dependencies]`
   且 `optional = true`；`wat` 只在测试里用 ⇒ 搬进 `[dev-dependencies]`。
   ⇒ ⇒ 32 位 ARM／32 位 x86／wasm32 客侧的**依赖图里没有 wasmtime**（`cargo tree` 一眼可判）。
2. **feature 门**：`wasm-runtime = ["dep:wasmtime"]`，且 `default = ["wasm-runtime"]`
   ⇒ ⇒ 默认**不许关掉**（关掉＝静默降级）；真口径是 `cfg(wasm_runtime)` ＝ **feature 开 ∧ target 受支持**。
3. **唯一口径在 `synapse/build.rs`**：`SUPPORTED_ARCHES = ["x86_64","aarch64","riscv64","s390x"]`
   ＋ `cargo::rustc-cfg=wasm_runtime` ＋ `cargo::rustc-check-cfg=cfg(wasm_runtime)`
   ⇒ ⇒ 源码里**只认这一个 cfg**，不许在业务代码里手写 `target_arch` 判断。
4. **不支持端是「桩」不是「消失」**：`synapse/src/wasm/runtime_stub.rs`
   ⇒ 公开面一字不变（消费方零改动）＋ 每次装载返回**可读的错**
   （带架构名与支持面：`arch 'arm' has no wasmtime/cranelift code generator (supported arches: …)`）
   ⇒ ⇒ **失败长得像失败**。
5. **ABI 版本握手**（`synapse/src/wasm/abi.rs`，新）：
   - 契约常量：`SUPPORTED_ABI_VERSION = 1`、`ABI_VERSION_EXPORT = "synapse_abi_version"`；
   - 错误四档：`MissingExport`（**缺导出符号 ⇒ 判不兼容**，不许当「老镜像」放行）、
     `BadSignature`、`UnsupportedVersion`（错里带 found／supported 两个数）、`RuntimeUnavailable`；
   - **静态段** `check_exports`（装载时判：导出在不在、签名是不是 `() -> i32`）；
   - **值段** `check_version`（实例化后**调它自己报的那个数**再比）。
   - 接线：`src/wasm/runtime.rs` 的 `load_module_from_bytes`／`load_module_from_file` 走静态段；
     `execute_inner` 在**实例化之后、跑业务入口之前**走值段；另加 `handshake()` 供安装面用
     ⇒ ⇒ **业务入口在被版本不符拦下时根本不会被调用**。

### ❹❷ `mcp-wasm`（客侧）—— 自家组件必须过得了自家握手

新增导出 `synapse_abi_version() -> i32 { 1 }`（`src/lib.rs`）⇒ ⇒ 家族自产的组件
**带契约** ⇒ ⇒ 否则「握手一上线，家族唯一的组件自己被拒」。

### ❹❸ `encephalon`（大脑本体）—— 先握手，后注册叶区

`src/api/wasm_install.rs` 的安装面在**注册 `LobeKind::Wasm` 叶区之前**做
「装载（静态段）＋ 握手（值段）」⇒ ⇒ 不兼容的镜像**当场 400 拒绝**，
回包消息形如 `WASM ABI incompatible: <可读原因>`
⇒ ⇒ **不再「先注册成叶区、派发时才消失」**。

⚠️ **本刀没做、为什么**：脑仓自己那笔 `wasmtime = "50"`（`encephalon/Cargo.toml`）**仍是全 target 无条件**。
理由：脑仓**出厂只发 arm64**（`build.gradle.kts:280`）＋ 桌面端只发 x64 ⇒ ⇒
这两个 target 都有 wasmtime 后端 ⇒ ⇒ 现在改它**没有可兑现的收益**，却要动
`src/wasm/`、`src/mcp/`、`src/a2a/skill_router.rs`、`src/flow/adapter/*`、`src/lobes/mod.rs`
十来处门控（⇒ ⇒ 回归面暴涨、而本机**编不出 armv7** ⇒ ⇒ 验不了）。
⇒ ⇒ 留作**第二刀**：等 armv7 的第二堵墙（lance-core 32 位 ARM SIMD）解掉、
或者真的需要 armv7 出货时，再连同脑仓那层门控一起落。
⚠️ **本刀也明确没做**：脑仓那笔 `wasmtime` 依赖**没有**按 target 裁剪
⇒ ⇒ 判据里那一条只判 `synapse`（运行时的实现本体）⇒ ⇒ **不是漏判，是划界**（写在这里，别当成已兑现）。

---

## ❺ 判据与读数

### ❺❶ 新闸：`shadow/scripts/check-wasm-abi-handshake.mjs`（11 条判据）

| 判据 | 钉的是什么 |
|---|---|
| R01 | 握手实现在仓里（`synapse/src/wasm/abi.rs`），不是只在文档里 |
| R02 | 契约常量在位（导出名 ＋ 支持版本号） |
| R03 | **缺导出符号 ⇒ 判不兼容**（有 `MissingExport` 这一档） |
| R04 | **版本不符 ⇒ 判不兼容**（有 `UnsupportedVersion`，错里带两个数） |
| R05 | **装载前接线**（不许「有定义没接线」） |
| R06 | **值段接线**（不许只查导出存在） |
| R07 | **按 target 裁剪**（排除 wasm32／arm／x86 ＋ optional） |
| R08 | **各端开关可判**（`wasm-runtime` 在 default） |
| R09 | **不支持端是桩**（显式报错，不是编译期消失） |
| R10 | **客侧过得了握手**（mcp-wasm 导出且返回 1） |
| R11 | **先握手后注册叶区**（校验在 `LobeKind::Wasm` 注册之前） |

接线：`.github/workflows/wasm-abi-handshake.yml`（独立文件 ⇒ 接线面零共享；
纪律闸 D4 认「任何一个 workflow」）。

### ❺❷ 三读（本机实跑）

| 读数 | 结果 |
|---|---|
| **改后绿**（对着三个隔离工作树跑） | `WASM_ABI_HANDSHAKE 11/11`，**EXIT=0** |
| **改前红**（对着三个**主检出**跑＝改前状态） | `WASM_ABI_HANDSHAKE 0/11`，**11 条红，EXIT=1** |
| **自检**（对抗式变异） | **11/11 枚变异被逮到**，EXIT=0（逐条：抽掉 abi.rs／改导出名／删 MissingExport／删 UnsupportedVersion／装载不调校验／实例化后不查版本／抹掉 target 裁剪表／默认关掉 feature／删桩／客侧不导出／注册跑在校验前面） |

⚠️ 「判不了」这一档的边界：本闸**只在三个仓都找不到时**判「判不了」（退出码 2）；
**「仓在、但那个文件还没有」判红**（改前红那一读就是靠这一档拿到的）。

### ❺❸ 依赖图级读数（本刀**实测**）—— 「按 target 裁剪」是真的

`cargo metadata --offline/镜像 --filter-platform <target>`（取件走 rsproxy.cn 镜像）逐 target 数
wasmtime/cranelift 家族包：

| target | 家族包数 | 读法 |
|---|---|---|
| `x86_64-pc-windows-msvc` | **26** | 桌面端有运行时 ✔ |
| `aarch64-linux-android` | **26** | 手机端有运行时 ✔ |
| `armv7-linux-androideabi` | **0** | **整族不在图里** ⇒ 32 位 ARM 编不出来这件事现在是**可判**的 |
| `wasm32-unknown-unknown` | **0** | 客侧镜像里也没有 wasmtime ✔ |

⚠️ 口径说明：这一格**不是**文本声明的复读 ⇒ ⇒ 它读的是 **cargo 解析出来的真实依赖图**
⇒ ⇒ 判据 R07（文本）与这一格（依赖图）**互相独立** ⇒ ⇒ 两格都绿才算裁剪成立。

### ❺❹ 编译级读数

**未测到** —— 本机空闲内存 0.27–0.33 GiB（另有多刀在编）⇒ ⇒ 按全局约定「低于 2 GiB 先挂起编译」
⇒ ⇒ 本刀**没跑** `cargo check` ⇒ ⇒ **缺什么数据**：一次 `cargo check --offline --lib -j 1`
（依赖已在本机 cargo 缓存里：wasmtime 50.0.3 等；取件走 rsproxy.cn 镜像）。

---

## ❻ 仍然欠着的（如实记）

### ❻❶ 本刀**未测到**的项（各带缺什么数据）

1. **`synapse` 的 x64 编译读数** —— 本机空闲内存 0.00 GiB（另有多刀在编）⇒ ⇒ 按全局约定
   「低于 2 GiB 先挂起编译」⇒ ⇒ 本刀**没跑** `cargo check` ⇒ ⇒ 缺什么数据：一次
   `cargo check --offline --lib -j 1`（本仓依赖已在本机 cargo 缓存里：wasmtime 50.0.3 等）。
2. **~~`cargo tree` 逐 target~~ —— **已测到**（见 ❺❸：cargo metadata --filter-platform
   实测：x86_64 26 个包／aarch64 26 个／**armv7 0 个**／wasm32 0 个）⇒ ⇒ 这一格**不再是欠账**。
   ⚠️ 途中踩到的坑（记下来）：`cargo tree`/`cargo metadata` 在**非宿主 target** 上要取
   `openssl-macros`（本仓 `reqwest_a2a 0.13` 那条边的默认 TLS 带进来的）⇒ ⇒ `--offline` 会
   直接失败（EXIT=101）⇒ ⇒ 那时读数是「**判不了**」而不是「0 个包」⇒ ⇒ 补法：允许取件走镜像。
3. **arm64 交叉编译读数** —— **未测到**：缺 NDK `30.0.14904198` ＋ `rustup target add aarch64-linux-android`
   ＋ 一次串行交叉编译（本仓 `mobile-memory` 档很重 ⇒ 更费内存）＋ **本机空闲内存**（现 0.3 GiB）。
4. **真组件端到端** —— 缺一枚**符合 ABI v1 的真组件**（本刀给 `mcp-wasm` 补了客侧导出，
   但那枚组件要重编成 `wasm32-wasip1` 才算「真组件」）⇒ ⇒ 缺什么数据：一次
   「编镜像 → 装进脑仓 → 派发一次」的端到端读数。
5. **macOS／Linux／iOS 三端读数** —— 缺机器或交叉工具链（见 ❸ 表）。

### ❻❷ 人日量级（每项带推导依据）

| 项 | 量级 | 依据（实测／推算分档） |
|---|---|---|
| 频次埋点 | **1–2 人日** | 沿用上一轮复核件：通用实现现成（`synapse/src/lobe/metrics.rs:88-105` 那类通用实现 ＋ 四个叶区已有同款接线）⇒ ⇒ 两个叶区各接一处；⚠️ **推算，未实测** |
| ABI 握手 | **本刀实做 ≈ 0.5 人日**（原先估 3–5 人日，口径要改） | 上一轮那 3–5 人的口径里含「先补 ABI 规范与接口」——而**规范已存在**（`synapse/docs/wasm-agent-abi.md`）⇒ ⇒ 本刀实做只含「接线 ＋ 判据 ＋ 三仓改动」⇒ ⇒ 真正剩下的面是：① **老镜像迁移策略**（存量已装的不兼容镜像怎么办：拒绝升级还是提示重装）——**未做**；② **移动端组件分发通道**（组件存海马体 blob，移动端不开 hippocampus）——**未做**（估 +2–3 人日，⚠️ 推算）；③ 真组件端到端 —— 未做 |
| P2 本体（一枚真叶区整体 wasm 化） | **8–12 人日** | 沿用上一轮口径；⚠️ **未测到** ＋ 缺一枚真组件的端到端实做 |
| P3 剩余两格（能力声明／心跳） | **1–3 人日** | 沿用上一轮口径（今天已自然达成五格）；⚠️ 推算 |
| **本刀新增的未测项** | — | ① armv7/arm64 的 `cargo tree` 裁剪读数（轻，等内存）；② arm64 交叉编译（重）；③ 真组件端到端（缺一枚真组件） |

### ❻❸ 反向论证（这一刀买到了什么、代价是什么）

- **只「并仓不改契约」够不够**：不够 —— 并仓解决的是**代码归属**，不解决**契约**。
  今天 `synapse/src` 零命中 `synapse_abi_version` ⇒ ⇒ 「契约」那一层**只剩文档**，
  而文档不会拒绝任何东西 ⇒ ⇒ 不兼容组件**照样进大脑、照样少一个叶区**。
  ⇒ ⇒ 本刀证明：**「ABI 版本握手」是独立于「并仓」的一件真事**，不能靠并仓顺带兑现。
- **WASM 相对 native 买到了什么**：**每叶区一个独立进程**（崩溃/升级互不影响）＋ 客侧可用任何语言。
- **代价（本刀量到的）**：① wasmtime 后端只覆盖 4 个 64 位架构 ⇒ **32 位端一律不行**（本刀把它变成显式可判）；
  ② 组件必须自带 ABI 契约（缺导出 ⇒ 被拒）⇒ ⇒ **存量镜像会被拒**（迁移策略欠着）；
  ③ 多端兼容的真正瓶颈**不在 wasmtime**，而在**下游**（lance-core 32 位 ARM SIMD 探针）。
- **不做的代价**：今天**已经在欠**——不兼容组件静默少一个叶区（用户看到的不是「不兼容」而是「功能不见了」），
  而 32 位端的失败是**构建期深处的 cryptic 报错**（`no supported isa found for arch 'armv7'`）。

### ❻❹ 交付面

- 分支：`synapse` → `feat/wasm-runtime-target-gate-abi-20261221`；
  `mcp-wasm` → `feat/abi-version-export-20261221`；
  `encephalon` → `feat/wasm-install-abi-gate-20261221`；
  `shadow` → `feat/wasm-abi-handshake-gate-20261221`。
- **未合主线、未推远端**（合线与推送由主对话按序开窗）。
- 建议合线顺序：**`mcp-wasm`（客侧补导出，最小）→ `synapse`（运行时本体，闸依赖它）→
  `encephalon`（安装面握手，依赖前两者的 API）→ `shadow`（判据闸，最后一道）**
  ⇒ ⇒ 理由：闸判 R10/R11 要读前两仓的新行为 ⇒ ⇒ **shadow 那笔必须最后合**。