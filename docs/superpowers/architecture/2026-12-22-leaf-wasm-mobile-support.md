# 移动端也要 wasm —— 落地决策与成本（2026-12-22）

> **触发**：用户 2026-12-22 逐字「移动端也要wasm」⇒ 复核件 [`2026-12-21-leaf-wasm-pilot-recheck.md`](2026-12-21-leaf-wasm-pilot-recheck.md) 里「移动端要不要支持 wasm 组件」那一格**已拍板：要**。
> **落点**：隔离工作树 `C:\Projects\iBLOC\shadow\.worktrees\leaf-wasm-mobile-20261222`（分支 `feat/leaf-wasm-mobile-20261222`，基点 master `da0cb3da`）。
> **口径**：本轮**零产品代码改动**（只落本决策文档 ＋ 架构索引一行 ＋ 台账一条 U+3D67）；各仓主检出的在飞面一字未动；**未推远端、未合主线**；不联网 fetch origin ⇒ 只用本地已有引用。

## 0. 结论（先给答案）

**「移动端也要 wasm」在 Android arm64 上今天就能做，而且运行时已经在出厂产物里**（⇒ **不增体积**）；真实缺口只有**三格接线**。**Android armv7 不可能**（cranelift-codegen 0.137.3 没有 arm32 后端；2026-10-29 已定不做）。**iOS 是从零新建整条 Rust 链**（家族没有 iOS 脑仓构建档、没有 Podfile、没有 iOS Rust target）⇒ ⇒ 量级**未测到 ＋ 缺什么数据**（本机没有 macOS/iOS 机器 ⇒ 装/跑两格都判不了）。

⇒ ⇒ **用户 2026-12-22 已把这一格拍板完**（决策卡逐字「等 macOS 机器再定」）⇒ ⇒ **排期口径**：**Android arm64**（接线 ＋ 真机验证，可与试点选型并行）｜**iOS**（**等 macOS 机器再定** ⇒ ⇒ 本轮**不立项、不排期**；缺机器 ⇒ 装/跑两格都判不了 ⇒ 数字不给）。
⇒ ⇒ 这一格**不替代**另外两格待拍板：**试点走 A／B／C**、**「独立升级」指哪一层**（见 §6）。

## 1. 被拍板之后，复核件里哪两条前提变了（据实更正；不改史证）

| # | 复核件（2026-12-21）的判断 | 今天（2026-12-22）实况 | 证据 |
|---|---|---|---|
| ① | 「移动端不开 hippocampus ⇒ ⇒ 移动端仍**没有**组件落盘通道」（§2.1❷） | ❌ **已被发布链事实推翻** —— 出厂档位**带**海马体 ⇒ 组件字节的真相源在移动端**可达** | `shadow/scripts/build-android-ci.sh:50-51`（`FEATURES="mobile-memory"`；找不到带海马体的档就 `die`）｜`shadow/.github/workflows/release.yml:679`（「档位 = mobile-memory：海马体是功能必需」）｜`encephalon/Cargo.toml` 的 `mobile-memory = ["mobile", "hippocampus"]` 段（注释逐字：「This profile is the default … `mobile`（无海马体）那档**已经不可选**」「海马体是移动端的功能必需」；并记 Android 的 Lance `hard_link` 阻断**已解** —— object_store vendored ＋ 退路 ⇒ 2026-11-12 实测 13/13 通过） |
| ② | 「ABI 版本握手：**仍未做**（规范与实现不一致）」（§0 表） | ❌ **已过期** —— 握手实现已合入远端默认分支 | `synapse/src/wasm/abi.rs:28`（`SUPPORTED_ABI_VERSION = 1`）／`:31`（`ABI_VERSION_EXPORT = "synapse_abi_version"`）／`:79-136`（缺导出／签名不对／版本不符三种错）／`synapse/src/wasm/runtime.rs:64`（握手值段）／`:471`（版本不匹配在入口跑之前被拒的测试）｜synapse 侧提交 `b32f7c0` ＋ `00a1036`，`git merge-base --is-ancestor b32f7c0 refs/remotes/origin/master` ⇒ **EXIT=0** |

⚠️ `synapse/src/wasm/abi.rs:10` 的注释仍写着「今天 `synapse/src` 零命中 `synapse_abi_version` ⇒ ⇒ **没有任何一处校验它**」⇒ ⇒ **那行注释已过期**（它记的是 12-21 复核时的状态）。本件**不改**它（那是另一仓的注释，不在本刀范围）⇒ ⇒ 只在这里记下。
⚠️ 12-21 与 12-11 那两篇都是**带日期的史证**，本件**一个字不改写**（改史＝把历史记录改假）⇒ ⇒ 更正只写在本件与台账。

## 2. 今天的事实底座（逐条带 file:line）

| # | 事实 | 证据 | 对「移动端也要 wasm」意味着什么 |
|---|---|---|---|
| a | **wasm 运行时已在出厂产物里** | `synapse/Cargo.toml:271-272`：`[target.'cfg(not(any(target_arch = "wasm32", target_arch = "arm", target_arch = "x86")))'.dependencies]` ＋ `wasmtime = { version = "50", optional = true }`；`synapse/Cargo.toml:196`：`wasm-runtime = ["dep:wasmtime"]`；`:162` default features 含 `wasm-runtime`；`encephalon/Cargo.toml:69`：`wasmtime = "50"`｜产物级：12-11 那篇 `:182`（`libencephalon.so` 374.9 MB；字符串计数 `wasmtime` 258 次／`cranelift` 153 次） | ⇒ **移动端支持 wasm 不增体积**（除非将来做 armv7/x86_64，那两格已判不做）｜⚠️ 那一段体积读数是**文档转述**，本轮未实测（`.so` 不入库：`shadow/.gitignore:84`） |
| b | **按 target 裁剪 ＋ 桩机制** | `synapse/Cargo.toml:275-280` 注释逐字：「源码那边走**桩**（`src/wasm/runtime_stub.rs`）⇒ ⇒ 公开面一字不变 ⇒ ⇒ 装载时返回一句**可读的错** ⇒ ⇒ 失败长得像失败」 | 不受支持的架构上「模块在、依赖没有、错可读」⇒ ⇒ 移动端接线**不需要**改公开面 |
| c | **arm32 不可能（第一手核实）** | `C:\Users\87462\.cargo\registry\src\index.crates.io-1949cf8c6b5b557f\cranelift-codegen-0.137.3\src\isa\` 实测目录＝`aarch64 / pulley_shared / riscv64 / s390x / unwind / x64`（**无 arm32、无 x86 32 位**）｜`synapse/Cargo.toml` 注释逐字：`no supported isa found for arch 'armv7'`｜`shadow-mobile/android/app/build.gradle.kts:264-266`：「**armeabi-v7a 暂不做**（2026-10-29 决定）」 | ⇒ 移动端 wasm ＝ **arm64 单 ABI**（与今天 APK 只声明 arm64-v8a 一致：`build.gradle.kts:280` `val supportedAbis = listOf("arm64-v8a")`） |
| d | **ABI 握手已实现且在远端** | 同 §1② 那五条 | ⇒ 不兼容组件在**装载前**被显式拒绝（不是「静默少一个叶区」）⇒ ⇒ 移动端**复用同一套**，零新增 |
| e | **组件清单 ＋ 安装面已存在** | `encephalon/src/api/wasm_install.rs:50`（`InstallUrlRequest`）／`:52`（`source: InstallSource`）／`:54`（`expected_sha256`）／`:67-69`（`InstallSource::{Url{url}, UploadB64{data}}`）／`:83`（install 路由 `/api/encephalon/admin/agents/install`）／`:255-264`（sha256 真判 ＋ `hash mismatch: got …, expected …`）／`:19-26`（`InstalledWasmEntry{name,version,sha256,source,source_url,size_bytes,uploaded_at}`）／`:298`（写 fs 镜像）／`:350`（注册 `kind = LobeKind::Wasm`） | ⇒ **协议面不用新造**；缺的是移动端把组件「接进来」的那几根线 |
| f | **组件字节的真相源＝海马体 blob** | `encephalon/src/wasm/store.rs:4-7`（键 `wasm_binary:<name>:<version>`）／`:96-104`（`hippo::put_blob`） | ⇒ 移动端带海马体 ⇒ ⇒ 字节在移动端**可达** ⇒ ⇒ §1① 那条前提作废 |
| g | **Rust 侧组件落盘目录的解析顺序** | `encephalon/src/wasm/fs_mirror.rs:14`（`DEFAULT_WASM_DIR_NAME = "wasm_modules"`）／`:20-22`（`ENCEPHALON_WASM_DIR` 覆盖，含回落名）／`:28-47`（override_dir → env → `current_exe()` 同级 → `./wasm_modules`）／`:53`（`<base>/<name>/<version>.wasm`）／文件头注释逐字：**运行时仍从海马体字节经 `WasmHttpBridge` 装载，fs 镜像是非权威副本** | ⇒ Android 上 `current_exe()` 落在 `/data/app/…`（不可写）⇒ ⇒ env 覆盖在 Android 上没法从 Dart/Kotlin 侧塞进 Rust 进程 ⇒ ⇒ **缺「装在哪」的显式通道** |
| h | **移动端 Dart 侧有下载落盘范式，但零 wasm 调用** | `shadow-mobile/pubspec.yaml:62`（`path_provider: ^2.1.0`）／`shadow-mobile/lib/screens/library_screen.dart:608-610`（下载 ＋ `getApplicationDocumentsDirectory()` ＋ `Directory(p.join(docs.path,'library'))`）／`shadow-mobile/lib/widgets/chat/media_preview.dart:483-484`｜但 `shadow-mobile/lib/services/encephalon/encephalon_client.dart:2102-2103`（`listInstalledWasm` → `/api/encephalon/admin/agents/installed`）／`:2110-2112`（`deleteWasm`）／`:2007-2018`（上报三元组 `{name,version,sha256}`，**无地址**）｜`/api/encephalon/admin/agents/install` 在 `shadow-mobile/lib` **零命中** | ⇒ 移动端**装不了**组件，也**拿不到**下载地址 ⇒ ⇒ 但下载/落盘的地基是现成的 |
| i | **移动端 Rust 代码不在 shadow 仓** | `shadow-mobile` 下 `*.rs`／`Cargo.toml` **零命中**；Rust 在家族根 `encephalon`（`Cargo.toml:29` name／`:493` `crate-type = ["cdylib","rlib"]`／`:117` `jni`）／`shadow-mobile/android/app/src/main/kotlin/com/ibloc/shadow/EncephalonRuntime.kt:40`（`LIBRARY_NAME = "encephalon"`）／`:59`（`System.loadLibrary`）／`:85`（`external fun nativeStart`）／`shadow-mobile/lib/services/encephalon/encephalon_mobile_service.dart:37`（MethodChannel `com.ibloc.shadow/encephalon_runtime`）／`shadow/.gitignore:84`（`.so` 不入库）／`shadow/scripts/build-android-ci.sh:37-39,111-130`（现编现拷） | ⇒ 移动端每次出包现编 ⇒ ⇒ **改 Rust 侧要重编 `.so`**（成本里含一次出包） |
| j | **iOS 零基础** | `shadow-mobile/ios/` 只有 Flutter 骨架（git 跟踪 30 个文件，**无** Podfile／Podfile.lock／Runner.xcworkspace）｜家族无 iOS 脑仓构建档（`encephalon/scripts/` 只出 Android `.so`）｜仓内自认这一格空着：`shadow/docs/superpowers/architecture/2026-12-21-wasm-runtime-target-gate-and-abi-handshake.md:82` | ⇒ iOS 要 wasm ＝ **先有 iOS 脑仓**，不是「加个 wasm 开关」 |
| k | **移动端源码里没有平台分叉** | `encephalon/src` 全树搜 `target_os = "android"`／`target_arch = "aarch64"`／`target_arch = "arm"` ⇒ **零命中**；`encephalon/src/wasm` 内 `cfg(target_os…|target_arch…)` ⇒ **零命中** | ⇒ 移动端跑的是**同一套 Rust 代码**（靠 feature 档裁依赖，不靠 cfg 分叉）⇒ ⇒ 「移动端要 wasm」**不需要新写平台分支**，要的是**接线** |

## 3. 移动端真实缺的三格（逐格：现象 → 证据 → 缺什么 → 最小修法 → 补完能判什么）

**❶ 组件字节怎么进到运行时**
现象：Rust 侧只有两条读路径（海马体 blob／fs 镜像），移动端两条都没接上（fs 镜像默认目录不可写、env 覆盖没法传）。
证据：§2(f)(g)。
缺什么：**「装在哪」这个参数从 Dart → Kotlin → JNI → Rust 的显式通道**（或让 Rust 侧按 App 私有目录解析）。
最小修法：Rust 侧加一条「显式目录」入口（配置面或 JNI 参数），Dart 侧把 path_provider 拿到的私有目录喂进去。
补完能判什么：能判「组件在手机上能被装载」；**不能**判「能跑」（要真组件 ＋ 真机）。

⚠️ **顺带逮到一处组件字节删除路径的真缺陷（已存在的欠账，本刀只记不改）** —— 安装/读取两侧**一致**（`encephalon/src/wasm/store.rs:102-104` 写 blob key `{name}:{version}`、`store.rs:192-193` 读同一个 key）⇒ ⇒ **读得到**；但删除侧 `store.rs:153-154` 两次调的都是 **`delete_memory`**（删 Memory 行）⇒ ⇒ 字节在 **blob API** 下（`hippo_store.rs:1017-1026` 走 `PUT /api/blobs/{key}`）⇒ ⇒ **字节永远删不掉**；而且它删的 URI 形状（`hippo_store.rs:995-997` 的 `encephalon:wasm_binary:{name}:{version}`）与存取用的 `{name}:{version}` **不是同一个键** ⇒ ⇒ 两重错。服务端**有**删除面（`hippocampus` `AGENTS.md:951`／`README.md:179`：`DELETE /api/blobs/{*key}`）⇒ ⇒ 缺的是**客户端一个 `delete_blob` 封装**（`hippo_store.rs` 只有 `delete_memory_by_id:892`／`delete_memory:909`，**无** `delete_blob`）⇒ ⇒ 修法形状清楚（补客户端封装 ＋ 把删/存键统一），但**不在本刀范围**（本轮只做调查与决策文档）⇒ ⇒ 移动端若沿用「组件字节落海马体 blob」这条路 ⇒ ⇒ **卸载残留同样命中**。

⚠️ **⏩ 同日更正（刀五，已修）** —— 本段末尾「不在本刀范围／本刀只记不改」**已被 2026-12-22 的刀五取代**：那一刀**改了产品代码**（脑仓分支 `fix/wasm-blob-delete-20261222` ＝ `9adf213`，**未合未推**）⇒ ⇒ 客户端补了 **`delete_blob`**（`DELETE /api/blobs/{key}`）＋ blob 键统一成唯一真源 **`wasm_binary_blob_key`**＝`<name>:<version>`（**存量兼容**：键形状自 `aef9858` 起从未变过 ⇒ ⇒ 不许改键）＋ 删除路径改为「**先删字节、后删元数据行**」⇒ ⇒ **组件二进制字节现在删得掉**。⚠️ 读数分档：**判据级已取**（`rustfmt` 解析 EXIT=0 ＋ 回归闸谓词影子执行）／**承载级未测到**（本机另有 cargo/rustc 在编 ⇒ 遵「全局只允许一把刀在编」不开编）／**真机级未测到**（脑仓无 mock server；需一台跑着 hippocampus-server 的机器）。详见台账「移动端也要 wasm」那条的 ⑨。

**❷ 移动端能装组件吗**
现象：Dart 侧零 install 调用；Rust 侧安装面已存在且带 sha256 真判。
证据：§2(e)(h)。
缺什么：Dart 侧一个「装组件」调用 ＋ 移动端可达的**来源地址**（`InstallSource::Url` 要 URL；`UploadB64` 在手机上要把整块二进制 base64 过网，不划算）。
最小修法：Dart 侧调 `/api/encephalon/admin/agents/install`，`source = Url{url}` ＋ `expected_sha256`。
补完能判什么：能判「装得上」＋「装错会被 sha256 拒」。

**❸ 组件目录从哪来**
现象：只有「已装清单」（`/agents/installed`），没有「可安装的组件目录」。
证据：§2(e)(h)（`InstalledWasmEntry` 已有 name/version/sha256/source_url/size_bytes 五个字段的形状）。
缺什么：一格「可安装目录」服务面。
最小修法：⚠️ **桌面端是否已有现成目录面本轮未查证** ⇒ ⇒ 若无则新起一格（**未测到**）。
补完能判什么：能判「手机上有东西可装」。

## 4. 逐端矩阵：能不能装 ／ 能不能跑 ／ 依据 ／ 缺口

| 平台·ABI | 能不能装 | 能不能跑 | 依据 | 缺口 |
|---|---|---|---|---|
| **Android arm64-v8a** | ✅（今天就在装） | ⚠️ **未测到**（运行时在 `.so` 里、依赖图 26 包；**真机跑一枚真组件**未测） | `build.gradle.kts:280`；`build-android-ci.sh:37-39`；12-21 那篇 `:79`／`:183` | §3 三格 ＋ 真机验证 |
| **Android armeabi-v7a** | ❌ | ❌ | `build.gradle.kts:264-266`（2026-10-29 决定）＋ cranelift-codegen-0.137.3 `src/isa/` 无 arm32（绝对路径已核） | 不做（要 arm32 引擎＝换运行时，不在今天范围） |
| **Android x86_64** | ❌（APK 不声明） | ❌ | `build.gradle.kts:280` ＋ 同文件上方注释（x86_64 设备装得上、脑面却整个消失 ⇒ 「失败长得像成功」） | 不做 |
| **iOS** | ⚠️ **连脑仓运行时都还没有** | ❌ | `shadow-mobile/ios` 无 Podfile；`encephalon/scripts` 只出 Android `.so`；12-21 那篇 `:82` | 整条 iOS 链从零 |
| **桌面端（对照）** | ✅ | ✅（两篇有读数） | — | — |

## 5. 成本推导（逐项给依据；推不出来就写「未测到 ＋ 缺什么数据」）

**❶ Android arm64 三格接线 ＝ 1–2 人日**（复核件估的「组件分发通道 +2–3 人日」**要下调**）
依据：协议面不用新造（安装面／清单形状／sha256 真判／ABI 握手都已存在，§2(d)(e)）⇒ ⇒ 只剩三处接线。
每处的量级依据：① Dart 侧一个 HTTP 调用 ＋ 三字段映射 —— 同族调用范式已在 `encephalon_client.dart:2007-2112` ⇒ 半天；② 目录参数通道 —— JNI 多一个参数 ＋ Kotlin 传 Dart 侧目录 ⇒ 半天；③ 组件目录面 —— ⚠️ **未测到**是否已有现成实现 ⇒ 若要新起，半天到一天。**合计 1–2 人日**（不含真机验证、不含出包）。

**❷ Android arm64 真机验证 ＝ 1 人日**
依据：一枚符合 ABI v1 的真组件 ＋ 一台 arm64 真机 ＋ 一次「装得上」与一次「不兼容被拒」的实测。⚠️ **未测到 ＋ 缺什么数据**：缺一枚真组件（§8）。

**❸ iOS ＝ 未测到 ＋ 缺什么数据**
本机**没有 macOS／iOS 机器** ⇒ ⇒ 「能不能装、能不能跑」两格**都判不了**（不是判红，是没验成）。结构上要三笔：iOS 脑仓构建档（Rust cdylib ＋ `aarch64-apple-ios` target ＋ 静态链接）｜Flutter 侧 iOS 原生库接入（今天**连 Podfile 都没有**）｜真机验证。⇒ ⇒ **不给数字**（按纪律：推不出来写「未测到 ＋ 缺什么数据」）⇒ ⇒ 需要一台 macOS 机器才能估。
　　⇒ ⇒ **用户已拍板「等 macOS 机器再定」**（2026-12-22）⇒ ⇒ 这一格**本轮不立项、不排期**，也不用现在给数字 ⇒ ⇒ 机器到位后再估（届时要用的三笔结构已经写在这里）。

**❹ 零新增体积**：wasmtime 50 已在 `.so` 里（§2(a)）⇒ ⇒ 上面几笔**不含体积代价**（armv7／x86_64 才会，那两格已判不做）。

**❺ 不含在以上数字里的**：改 Rust 侧 ⇒ ⇒ **要重编 `.so` ＋ 重出 APK**（§2(i)）⇒ ⇒ 排期要跟整包出包那一刀串起来（**当前在编**的两棵构建工作树不动）。

## 6. 与 A／B／C 三条路径的关系（不替用户拍板）

- 移动端支持**不是** P2 试点的前置（试点可在桌面端跑）⇒ ⇒ 它是**独立一格**，可与试点选型并行。
- 但它**改变「独立升级」那一格的价值面**：若手机也能装 wasm 叶区，则「独立升级」在手机上也第一次有了物理落点 ⇒ ⇒ 与「独立升级指哪一层」那格**相关**（仍未拍板）。
- 成本叠加：复核件 §5 的 A／B／C 选项成本**不动**；移动端是**外加**一笔（Android 1–2 人日 ＋ 真机 1 人日；iOS 未测到）。

## 7. 反向论证（这一格不做会怎样 ／ 只做 arm64 的代价）

- **不做的代价**：手机上永远没有 wasm 叶区 ⇒ 「叶区能力在主战场之一缺席」这一格永远空着；而且**运行时已经在产物里**（白带的体积），却没有任何入口能用它 ⇒ 「白带能力零使用」。
- **只做 Android arm64 的代价**（**用户已选这一条：等 macOS 机器再定**）：iOS 缺失。但今天的 APK 本身只声明 arm64-v8a ⇒ 不做 iOS **不新增**「装不上」类失败；而且 iOS 今天连脑仓运行时都没有 ⇒ 那一格不是 wasm 的账，是**iOS 整链**的账。
- **移动端 wasm 买到了什么**：叶区组件在手机上可装、可升级（版本 ＋ sha256 ＋ ABI 握手三件套都在）⇒ 「独立升级」在移动端第一次有了物理落点。
- **代价**：接线 1–2 人日 ＋ 真机 1 人日 ＋（可能）一格组件目录面；**零新增运行时体积**；armv7／x86_64 明确不做（避免「装得上、跑不了」那类失败长得像成功）。

## 8. 仍未测到 ＋ 缺口清单

① 真机 arm64 跑一枚真组件（缺：一枚符合 ABI v1 的真组件 ＋ 一台 arm64 真机）
② iOS 一切（缺：macOS 机器 ＋ iOS 脑仓构建档）
③ 「组件目录面」是否已有现成实现（缺：桌面端／服务端目录面盘点 —— 本轮**未查证**）
④ 移动端装载真组件的内存／体积开销（未测到；wasmtime 已在产物里，但**装载**成本未测）
⑤ 编译级／单测级：本轮**零代码改动** ⇒ ⇒ 无需编译；但本件与台账的行号读数**会随代码漂**（以仓内文件为准）　⏩ 同日刀五**有产品代码改动**（脑仓 `9adf213`）⇒ ⇒ 那一刀的编译级读数见台账 ⑨：**仍未测到**（本机另有 cargo/rustc 在编 ⇒ 遵「全局只允许一把刀在编」不开编）。
⑥ **组件二进制字节删不掉**（见 §3❶ 末段）—— 已存在的欠账：删除侧按**错误的 API**（`delete_memory` 而非 blob 删除）＋**错误的键** ⇒ ⇒ 卸载后字节残留 ⇒ ⇒ 修法形状清楚（客户端补 `delete_blob` 封装 ＋ 键统一），**本刀未改**（只做调查与决策文档）⇒ ⇒ 是否单独起刀修，待用户拍板　⏩ **2026-12-22 刀五已修**（脑仓 `fix/wasm-blob-delete-20261222` ＝ `9adf213`，**未合未推**）⇒ ⇒ 本格从「待拍板」变成「已修、待验证」⇒ ⇒ 读数分档见 §3❶ 末段的更正段 ＋ 台账 ⑨。

## 9. 验证阶梯（每级只认自己的读数）

- **L1 判据级（已取）**：本件每个事实都有 file:line；台账三闸相对基线零新增红；`node scripts/check-endbrain-residue-at-ref.mjs --repo=shadow=<本刀提交>` 对提交面绿（判据 7/7）。
- **L2 承载级（未测到）**：Rust 侧编译读数（本机空闲内存见底 ⇒ 本轮不开编）＋ 真机 arm64 装载。**⏩ 同日刀五更正**：那一刀**有产品代码改动**（脑仓 `9adf213`）⇒ ⇒ 它的编译级读数**仍未测到**，但**原因换了**（本机另有 cargo/rustc 在编 ⇒ ⇒ 遵「**全局只允许一把刀在编**」不开编）⇒ ⇒ 补测条件见台账 ⑨。
- **L3 真机级（未测到）**：真组件装载成功 ＋ 不兼容组件被显式拒绝（握手那半的真机读数）。
