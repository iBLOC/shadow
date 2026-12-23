# 家族版本规范 —— 第一个发布版本 = 0.0.1（2026-12-13）

> **用户原话**：「更新所有项目的版本和文档都从release0.01开始包括neuron 和 synapse」
>
> 信封：epoch=2026-12-13 | authority=measured | scope=family | status=active | supersedes=none
> 分支：`feat/version-0.0.1-20261213`（基线 `71616322`）｜工作树：`C:\Projects\iBLOC\shadow\.worktrees\version-0.0.1-20261213`
> 实读日期：**2026-12-13**（§4 的每个版本号、§7 的每个包名，都是这一天**逐个文件／逐个 API 查**出来的，不是从旧文档抄的）＋ **2026-12-14 补正**（§4.1／§4.2 的版本位与落点、§5.1／§5.2 的标签面、§6.3 的例外理由、§8.2／§8.3❷、§9.4 —— 逐条实读，标注处均写明日期）＋ **2026-12-14 再补正**（**resonance 归一**：§4.1／§4.2、§5.2、§6.3、§7.7、§9.4 —— 用户 2026-12-14 定「也按0.0.1」＋ 逐条实读）。

> **这份文档的地位**：**后面所有发版的依据**。
> §2（版本名口径）／§3（两个版本位与两格地板）从今天起生效；
> §4 是**版本位的唯一事实源**（谁改了版本位 ⇒ ⇒ 改完回来更新这张表 ＋ 日期）；
> §5 是**分发路径**（家族首发走 GitHub 地址，不走 crates.io）；
> §6 是**不一致会被谁发现**的口径；§7 是**crates.io 占用名单（**备录**，不是阻断门）**；
> §8 是**下一刀可直接施工的单子**；§9 是**「不改也有账」的例外表**。

---

## 1. 一句话口径

**家族第一个发布版本 = `0.0.1`；此后每次发版递增；家族内所有仓同步。**

「家族」＝ iBLOC 这一套栈（shadow 两端 ＋ 大脑那一族：neuron／synapse／端脑仓／叶区族／海马体那一族）。
「递增」＝ **每次发版都要动**，不是「攒到某个点再动」。

⚠ **分发路径（2026-12-13 用户拍板）**：家族首发**不走 crates.io**，改用 **GitHub 地址**取版本
（git 依赖／按 tag 取版本）⇒ ⇒ crates.io 的名字**今天不占、不阻塞** ⇒ ⇒ 详见 §5。

---

## 2. 版本名口径

| 规则 | 内容 |
|---|---|
| 起点 | `0.0.1`（**没有** 0.0.0、没有 0.1.0、没有 1.0.0） |
| 递增 | 每发一版 +1（0.0.1 → 0.0.2 → 0.1.0 → …），**不跳号** |
| 同步 | 一次发版涉及的所有仓／所有包**同一个版本号** |
| 谁定 | **本规范**（§2 的规则覆盖 §4 表里全部家族自有包；「待归一」只表示**还没执行**，不表示目标值另定） |

⚠️ **「同步」不是「一个仓一个版本号」**：一个仓里可以有多个包
（例：`hippocampus` 仓里 `hippocampus-core`／`-storage`／`-cli`／`-server`／`-mcp`／`-bench` 六个成员包），
但它们**同属一次发布** ⇒ ⇒ 同一个版本号。

⚠️ **第三方谱系不归一**：跟着上游走的包（例：`lance-graph` 随上游 lance 14 走 0.5.4、
`object_store` 是 lance vendor 的那一份）**不是家族版本位** ⇒ ⇒ 它们改不改由上游决定。

---

## 3. 两个版本位不是一件事（不许折成一格）

### 3.1 两张表

|  | **versionName**（版本名） | **versionCode**（装机序号） |
|---|---|---|
| 给谁看 | 人：界面、关于页、发行说明 | 系统：装机顺序、商店判新旧 |
| 取值 | `0.0.1` 起，§2 口径 | **单调递增，只增不复用** |
| 能不能重复 | 换签名重发时**可能**重复 | **永不复用** |
| 谁定 | 产品口径（§2） | 安装机制（§3.2） |

**起步对应关系：`0.0.1` ↔ `1`。** 此后**两者各自递增**（版本名按 §2 走；versionCode 每次发版 +1）。

### 3.2 为什么必须分开

- 应用商店／系统**只按 versionCode 判新旧**，**根本不看 versionName**。
- 换签名必然要**卸载重装**（Android 不允许跨签名覆盖 ⇒ `INSTALL_FAILED_UPDATE_INCOMPATIBLE`）
  ⇒ ⇒ 重装的那一枚**又是同一个 versionName**（0.0.1）⇒ ⇒ **同一个版本名会有好几枚不同的 versionCode**。
- 内测通道／灰度包／热修包同理 ⇒ ⇒ versionCode 必须**只增不减**。

⇒ ⇒ 把「给人看的序号」和「装机顺序计数器」折成一格 ⇒ ⇒ 必然出现
「同一个版本名装两遍」「降级装不上（`INSTALL_FAILED_VERSION_DOWNGRADE`）」「商店拒收」。

### 3.3 发布地板：**两格**，不许折成一格

| 格 | 变量 | 问的问题 | 基数是什么 |
|---|---|---|---|
| **安装地板** | `minVersionCode` | 「这一版**装得上**吗」 | 设备上**现装包**的最大 versionCode（**debug 签名的包也占这一格** —— Android 拒绝降级安装**与签名无关**） |
| **发布地板** | `minReleaseVersionCode` | 「这一版**能作为正式版发出去**吗」 | **已正式发布（正式签名）的最大 versionCode** —— **debug 签名的包不算已发布、不占这一格** |

**当前实读（2026-12-13）**

| 读数 | 值 | 出处 |
|---|---|---|
| 设备上现装包 | versionCode=**2** ／ versionName=**0.0.1** ／ 证书 `CN=Android Debug` | `shadow-mobile/android/app/build.gradle.kts` L37-41（master 上的注释里逐字写着「从未作为正式发布发出去过 ⇒ 从 0 起算」） |
| 正式签名材料 | **尚未生成**（`key.properties` 不存在 ⇒ `hasReleaseKeystore` 假） | 同上 ＋ `docs/superpowers/architecture/2026-12-13-release-data-safety.md` §6.2 |
| ⇒ **已正式发布（正式签名）** | **0** | 由上面两条推出来（从来没有一个正式签名的包被发出去过） |
| **master 的地板现值** | `minVersionCode = 1`／`publishedVersionCode = 0`／`minReleaseVersionCode = published + 1`（＝1） | 同上 L32／L48／L61（**已按两格口径落地**，§3.4） |
| ⇒ **首个正式签名包** | versionCode = **1** | §3.3 规则 |
| ⇒ 首个正式包发出之后 | `publishedVersionCode` 变 **1** ⇒ ⇒ 下一版发布地板 = **2** | §3.3 规则 |

### 3.4 ✅ **两格已经分开了**（2026-12-13 合并后）—— 顺带指出：尺子自己还留着一处旧断言

⚠ **这里曾经折成一格**（本规范当天上午的读数）：master 上 `publishedVersionCode = 2`
—— 那个 2 的来源是**设备上那枚 debug 包的读数**
⇒ ⇒ 被当成了「已发布」写进**发布地板的基数**
⇒ ⇒ 首个正式包被要求带 versionCode 3（而按 §3.3 该带 **1**）。

⇒ ⇒ **已经修好了**（合并 commit **`6be7e985`**「merge: 并入 feat/mobile-official-signing-20261213 —— 移动端正式签名那一刀」）：

| 位置 | 修之前（master 旧口径） | 修之后（master 现状） |
|---|---|---|
| `shadow-mobile/pubspec.yaml` | `version: 0.0.1+2` | **`version: 0.0.1+1`** |
| `build.gradle.kts` `minVersionCode` | `2` | **`1`** |
| `build.gradle.kts` `publishedVersionCode` | `2` | **`0`** |
| `build.gradle.kts` `minReleaseVersionCode` | `= published + 1` ⇒ 3 | **`= published + 1` ⇒ 1**（写法不动，规则不动） |
| `scripts/check-desktop-installer-data-safety.mjs` | `PUBLISHED_VERSION_CODE = 2`／`SIBLING_VERSION = '0.0.1+2'` | **`PUBLISHED_VERSION_CODE = 0`／`SIBLING_VERSION = '0.0.1+1'`**（尺子同步） |

⇒ ⇒ **两格分开了**：「已正式发布 = 0」⇒ ⇒ 首个正式包 versionCode = 1；
「安装地板 = 1」⇒ ⇒ 换签名必须先卸载（本来就必须）⇒ ⇒ 卸载后装机地板归零 ⇒ ⇒ 装得上。
⇒ ⇒ master 的 gradle 注释（L37-59）已经**逐字写明**这条口径（「口径（2026-12-13 用户裁决）」）。

⚠ **但尺子自己还留着一处旧断言** —— master 的 `scripts/check-desktop-installer-data-safety.mjs`
**L446-448 仍要求**那份文档写「下一版 versionCode ≥ 3」
⇒ ⇒ 而 `docs/superpowers/architecture/2026-12-13-release-data-safety.md`
**L23／L255／L526 也仍写着「≥ 3」**
⇒ ⇒ **尺子的一条判据（判「≥ 1」的新口径）与另一条判据（判「≥ 3」的旧口径）互相打架**
⇒ ⇒ **文档面欠账**：那一条断言要么改成「≥ 1（首个正式包）／发出后 ≥ 2」，
要么那份文档的旧句子改掉 ⇒ ⇒ **属那一刀的文档面，本规范只登记，不代改**。


## 4. 族内版本清单（2026-12-13 实读）

### 4.1 主线现状（各仓 `main`／`master` 的 version 位）

| # | 仓／包 | 版本位位置（文件:行） | 主线实读 | 状态 |
|---|---|---|---|---|
| 1 | shadow 桌面端（Tauri 应用版本） | `shadow-desktop/src-tauri/tauri.conf.json` L4 | `0.0.1` | ✅ 已归一（主线） |
| 2 | shadow 桌面端（Rust 包） | `shadow-desktop/src-tauri/Cargo.toml` L3 | `0.0.1` | ✅ 已归一（主线） |
| 3 | shadow 桌面端（npm 包） | `shadow-desktop/package.json` L4 | `0.0.1` | ✅ 已归一（主线） |
| 4 | shadow 桌面端（e2e 私件） | `shadow-desktop/e2e-tests/package.json` L3 | `1.0.0` → **本刀改成 `0.0.1`** | ✅ 已归一（私件，不发布） |
| 5 | shadow 移动端（Flutter 应用） | `shadow-mobile/pubspec.yaml` L4 | **`0.0.1+1`**（正式签名那一支已合进 master `6be7e985`） | ✅ 版本名已归一；**versionCode ＝ 1**，与 §3.3 起步对应关系一致 |
| 6 | shadow 移动端（两个地板） | `shadow-mobile/android/app/build.gradle.kts` L32／L48／L61 | **`1`／`0`／`= published + 1`（＝1）** | ✅ **已按两格口径落地**（§3.4）——⚠ 那道闸 L446-448 仍钉着旧口径「≥ 3」（欠账，§3.4 末） |
| 7 | shadow-benchmark（仓内测量件） | `benchmark/Cargo.toml` L3 | `0.1.0` | ⚪ 不在发布口径内（私件，本仓不发布它） |
| 8 | onnx-probe（仓内探针件） | `bench-helper-apk/tools/onnx-probe/Cargo.toml` L3 | `0.1.0` | ⚪ 不在发布口径内（同上） |
| 9 | neuron | `neuron/Cargo.toml` L3 | **`0.0.1`** | ✅ **已在主线**（main；归一合并 commit `1829b7f`） |
| 10 | synapse | `synapse/Cargo.toml` L3 | **`0.0.1`** | ✅ **已在主线**（master `9149c7d`） |
| 11 | synapse-privacy | `synapse/crates/privacy/Cargo.toml` L3 | **`0.0.1`** | ✅ 已在主线（跟着 synapse） |
| 12 | synapse-modalities | `synapse/crates/modalities/Cargo.toml` L3 | **`0.0.1`** | ✅ 已在主线 |
| 13 | synapse-languages | `synapse/crates/languages/Cargo.toml` L3 | **`0.0.1`** | ✅ 已在主线 |
| 14 | encephalon（端脑仓根包） | `encephalon/Cargo.toml` **L23**（`[workspace.package]`）／**L30**（`[package]`） | **`0.0.1`** | ✅ **已归一（主线）** —— 归一 commit `e2b4583` **已合 master**（祖先判定 `--is-ancestor` **exit=0**）｜⚠ 行号按 2026-12-14 实读改写（原记 L17／L24，漂了） |
| 15 | geo-country（端脑仓成员包） | `encephalon/crates/geo-country/Cargo.toml` L3 | `version.workspace = true`（随端脑仓 ⇒ **继承 `0.0.1`**） | ✅ **已在主线**（随端脑仓；名**未被占** ⇒ 可直接发） |
| 16 | prefrontal-core | `prefrontal/Cargo.toml` L3 | **`0.0.1`** | ✅ **已归一（主线）** —— 归一 commit `586cd7f` **已合 main**（祖先判定 exit=0） |
| 16b | github-search-agent | `prefrontal/agents/github_search/Cargo.toml` L3 | **`0.0.1`** | ✅ **已归一（主线）** —— 归一 commit `586cd7f` **已合 main**（祖先判定 exit=0）｜⚠ **归属 prefrontal**，不是 neuron —— 见 §7.3 的更正 |
| 17 | amygdala-lobe | `amygdala/Cargo.toml` L3 | **`0.0.1`** | ✅ **已归一（主线）** —— 归一 commit `3b5ce61` **已合 master**（祖先判定 exit=0） |
| 18 | diencephalon | `diencephalon/Cargo.toml` L3 | **`0.0.1`** | ✅ **已归一（主线）** —— 归一 commit `1a4499f` **已合 master**（祖先判定 exit=0） |
| 19 | occipital-lobe | `occipital/Cargo.toml` L3 | **`0.0.1`** | ✅ **已归一（主线）** —— 归一 commit `f37646a` **已合 master**（祖先判定 exit=0） |
| 20 | parietal | `parietal/Cargo.toml` L3 | **`0.0.1`** | ✅ **已归一（主线）** —— 归一 commit `5aedd39` **已合 master**（祖先判定 exit=0）｜⚠️ 仓名／crate 名是 `parietal`，**不是** `parietal-lobe` |
| 21 | temporal-lobe | `temporal/Cargo.toml` L3 | **`0.0.1`** | ✅ **已归一（主线）** —— 归一 commit `9ae5d22` **已合 master**（祖先判定 exit=0） |
| 22 | hippocampus 仓（6 个成员包） | `hippocampus/Cargo.toml` L16（`[workspace.package]`） | **`0.0.1`** | ✅ **已归一（主线）** —— 归一 commit `100e829` **已合 master**（祖先判定 exit=0）｜⚠ 其中 **hippocampus-core（第 23 行）与 hippocampus-bench（第 23b 行）是显式版本位**，其余**四个**（storage／cli／server／mcp）走 `version.workspace` |
| 23 | hippocampus-core | `hippocampus/hippocampus-core/Cargo.toml` L3 | **`0.0.1`** | ✅ **已归一（主线）**（归一 commit `100e829` 已合 master）｜名**被占** ⇒ §7.2 |
| 23b | hippocampus-bench | `hippocampus/hippocampus-bench/Cargo.toml` L3 | **`0.0.1`** | ✅ **已归一（主线）**（归一 commit `100e829` 已合 master）｜⚠ **显式版本位**（L3），不像其余**四个**成员包走 `version.workspace` ⇒ ⇒ 归一那一刀**单独改了这一行** |
| 24 | mirage 仓（7 个成员包） | `mirage/Cargo.toml` L19（`[workspace.package]`） | `0.0.1` | ✅ **已归一（主线；家族内唯一）** |
| 25 | mirage-core | `mirage/crates/mirage-core/Cargo.toml` L3 | `version.workspace = true` ⇒ 继承 `0.0.1` | ✅ 已归一（名**被占** ⇒ §7.2） |
| 26 | hengjian 仓（6 个成员包） | `hengjian/Cargo.toml` L6（`[workspace.package]`） | **`0.0.1`** | ✅ **已归一（主线）** —— 归一 commit `60bbdfe` **已合 master**（祖先判定 exit=0） |
| 27 | mcp-wasm | `mcp-wasm/Cargo.toml` L3 | **`0.0.1`** | ✅ **已归一（main）** —— 归一 commit `7761b76` **已合 main**（祖先判定 exit=0）｜⚠ **例外仓**：remote 计数 **1**（origin ＝ `https://github.com/iBLOC/mcp-wasm.git`，**已推远端**，默认分支 `main`，最新推送 `dcb89e7f` —— 2026-12-23 实测）、tag 数 **0**（**仍不切家族标签** ⇒ §6.3）｜⚠ **2026-12-23 口径订正**：原写的「不建远端仓／不推远端」**已过期**（事实：它**已有远端且已推远端**）⇒ ⇒ 例外理由改成「**有远端，但远端地址与最新推送 sha 必须如实标注**」（登记面 ＝ `scripts/lib/family-exception-remotes.json` ⇒ ⇒ 闸实读远端来核对） |
| 28 | ziti-v2 | `ziti-rust/crates/ziti-v2/Cargo.toml` L3 | `0.0.1` | ✅ **已归一（2026-12-14 实读）** —— ⚠ **版本位在成员 crate，不在根 manifest**：根 `Cargo.toml` 是**纯虚拟 workspace**（**无 `[package]` 节** ⇒ 根根本没有版本位）⇒ ⇒ 判「自家仓」不能只看根目录有没有 `[package]`；本包 `publish = false`（L15）＋ crates.io 404 ⇒ ⇒ 归一 commit `a226757`（**已合 master**）＋ synapse lock 同步 commit `94f715d`（**已合 master**）⇒ §8.3❷ |
| 29 | lance-graph | `lance-graph/crates/lance-graph/Cargo.toml` L3 | `0.5.4` | ⚫ **第三方谱系**（随上游 lance 14 走）⇒ 不参与家族版本口径 |
| 30 | resonance（引擎 crate） | `resonance/engine/Cargo.toml` L3 | **`0.0.1`** | ✅ **已归一（2026-12-14 实读）** —— 归一 commit `64580f4` **已合 master**（合并 commit `ed9f38b`，祖先判定 `--is-ancestor` exit=0）｜⚠ **仓根无 manifest**（零 Cargo.toml／零 package.json）⇒ ⇒ **六处版本位逐个点名**（§4.1 末的「三层写法」表） |
| 31 | resonance（服务端 crate） | `resonance/server/Cargo.toml` L3 | **`0.0.1`** | ✅ 已归一（同上）｜⚠ **crate 包名 `server` 与 crates.io 第三方重名** ⇒ ⇒ §7.7 那条**前置提示**（**当前不阻塞**：家族走 GitHub 地址 ＋ tag 分发，§5） |
| 32 | resonance 桌面端（Rust 包） | `resonance/resonance-desktop/src-tauri/Cargo.toml` L3 | **`0.0.1`** | ✅ 已归一（同上） |
| 33 | resonance 桌面端（Tauri 应用版本） | `resonance/resonance-desktop/src-tauri/tauri.conf.json` L4 | **`0.0.1`** | ✅ 已归一（同上） |
| 34 | resonance 桌面端（npm 包） | `resonance/resonance-desktop/package.json` L4 | **`0.0.1`** | ✅ 已归一（同上）｜⚠ **private: true**（不发布）⇒ ⇒ npm 上**不存在**（实读 404） |
| 35 | resonance 前端（npm 包） | `resonance/web/package.json` L3 | **`0.0.1`** | ✅ 已归一（同上）｜⚠ **private: true**（不发布）⇒ ⇒ npm 上**不存在**（实读 404） |

⚠️ **版本位不在根 manifest 的三层写法（2026-12-14 实读）** —— 判「自家仓」**不能只看根目录**：

| 仓 | 根 manifest 的形态 | 版本位实际在哪 |
|---|---|---|
| `ziti-rust` | 根 `Cargo.toml` **只有 `[workspace]`**（纯虚拟 manifest，**无 `[package]` 节**）⇒ ⇒ 根**根本没有版本位** | **`crates/ziti-v2/Cargo.toml` L3**（成员 crate） |
| `shadow` | 仓根**根本没有 manifest**（根目录零 `*.toml`、零承载版本位的 `package.json`） | 桌面端 **`shadow-desktop/src-tauri/tauri.conf.json` L4**（＋ `shadow-desktop/src-tauri/Cargo.toml` L3／`shadow-desktop/package.json` L4）＋ 移动端 **`shadow-mobile/pubspec.yaml` L4** |
| `resonance` | 仓根**根本没有 manifest**（**比 shadow 还多一层**：它连「一份根 Cargo.toml」都没有 ⇒ ⇒ **不是 cargo workspace**，三个 crate 各自独立） | **六处**逐个点名：`engine/Cargo.toml` L3／`server/Cargo.toml` L3／`resonance-desktop/src-tauri/Cargo.toml` L3／`resonance-desktop/src-tauri/tauri.conf.json` L4／`resonance-desktop/package.json` L4／`web/package.json` L3 |

⇒ ⇒ **按 GitHub 地址取依赖时，版本号写在「实际承载版本位的那份 manifest」里**（§5）
⇒ ⇒ **不是**写在根目录那份 ⇒ ⇒ 判自家仓／判版本位，都要**按仓 ＋ 版本位字段**定位（§10 纪律 3）。

⚠️ **第三层写法的通形（2026-12-14 实读）** —— **仓根连一份 Cargo.toml 都没有**时，
「根包 ＋ workspace 成员包」那一套**够不着它**（resonance 三个 crate 各自独立、连 workspace 都不是）
⇒ ⇒ 只能**逐个点名**要读哪几份 manifest（闸里 `IN_SCOPE` 那个条目就是这么写的）⇒ ⇒ **读数照样实读**。

⚠️ **两个「同名但不是两个仓」**：

- `hippo-base`（`Cargo.toml` L16 = 0.1.0）与 `hippo-iso`（L16 = 0.1.0）是
  **`hippocampus` 仓的两个 git 工作树**（`.git` 文件指向 `hippocampus/.git/worktrees/`）⇒ ⇒ **算一个仓**。
- `hippocampus` 与 `mirage` 两个仓都是**虚拟 workspace**（根 manifest 没有 `[package]`）⇒ ⇒
  它们**自己不是一个包**，包名是各成员包（见 §7.4 的备录：crates.io 上 `hippocampus`／`mirage`
  这两个名字**被别人占着，但我们没有这两个包名 ⇒ ⇒ 不是冲突**）。

### 4.2 版本归一的**落点**（分支与 commit，2026-12-13 实读）

| 仓 | 归一 commit | 落点 | 主线现状 | 状态 |
|---|---|---|---|---|
| neuron | `06e5c9c` | **已合 main**（merge commit **`1829b7f`**） | main 上 `version = "0.0.1"`（祖先判定 `--is-ancestor` **exit=0**） | ✅ **已在主线**（并已推远端） |
| synapse | `8a5c584` | **已合 master**（merge commit **`9149c7d`** ＝ master HEAD） | master 上 `version = "0.0.1"` | ✅ **已在主线**（并已推远端） |
| 大脑仓（encephalon） | `e2b4583` | **已合 master**（祖先判定 `--is-ancestor` **exit=0**） | master 上 `version = "0.0.1"`（L23 workspace.package／L30 package） | ✅ **已在主线** |
| prefrontal | `586cd7f` | **已合 main**（祖先判定 exit=0） | main 上 `0.0.1` | ✅ **已在主线** |
| amygdala | `3b5ce61` | **已合 master**（祖先判定 exit=0） | master 上 `0.0.1` | ✅ **已在主线** |
| diencephalon | `1a4499f` | **已合 master**（祖先判定 exit=0） | master 上 `0.0.1` | ✅ **已在主线** |
| occipital | `f37646a` | **已合 master**（祖先判定 exit=0） | master 上 `0.0.1` | ✅ **已在主线** |
| parietal | `5aedd39` | **已合 master**（祖先判定 exit=0） | master 上 `0.0.1` | ✅ **已在主线** |
| temporal | `9ae5d22` | **已合 master**（祖先判定 exit=0） | master 上 `0.0.1` | ✅ **已在主线** |
| hippocampus | `100e829` | **已合 master**（祖先判定 exit=0） | master 上 `0.0.1`（L16 workspace.package） | ✅ **已在主线** |
| hippocampus（**hippo-base 支**） | `4acc6b0` | **已合 master**（祖先判定 exit=0） | master 上 `0.0.1` | ✅ **已在主线**（⚠ 那一支**刻意没动 AGENTS.md**，见 §8.2） |
| hengjian | `60bbdfe` | **已合 master**（祖先判定 exit=0） | master 上 `0.0.1` | ✅ **已在主线** |
| mcp-wasm | `7761b76` | **已合 main**（祖先判定 exit=0） | main 上 `0.0.1` | ✅ **已归一**（⚠ **例外仓**：**已推远端**（origin ＝ `https://github.com/iBLOC/mcp-wasm.git`，最新推送 `dcb89e7f`，2026-12-23 实测）／**仍不切家族标签** ⇒ §6.3 —— 「不推远端」那句**已过期**） |
| ziti-rust | `a226757` | **已合 master**（祖先判定 exit=0） | 根**无版本位**（纯虚拟 workspace）；`crates/ziti-v2` L3 = `0.0.1` | ✅ **已归一**（synapse lock 同步 commit `94f715d` 亦**已合 master**；§8.3❷） |
| mirage | — | 不需要 | 主线就是 `0.0.1` | ✅ 已归一 |
| **resonance** | `64580f4`（分支 `feat/version-0.0.1-20261214`） | **已合 master**（合并 commit **`ed9f38b`**，**已推 origin**） | master 上**六处**版本位**全 ＝ `0.0.1`**（§4.1 行 30–35） | ✅ **已归一** —— 改动面：**11 文件 12 增 12 删**（六处版本位 ＋ 三份 `Cargo.lock` ＋ `web/package-lock.json` ＋ `resonance-desktop/src/App.tsx` 的 `serverVersion` 字段）｜✅ **已切第一枚 annotated 标签 `v0.0.1`**（标签对象 `a59afc1`，peeled ＝ `ed9f38b`，`merge-base --is-ancestor` exit=0，已推远端、`ls-remote` 回读两行一致）｜⚠ **crate 包名 `server` 与 crates.io 第三方重名** ⇒ ⇒ §7.7 前置提示（**当前不阻塞**）｜⚠ **`coze-studio/` 第三方子树本刀零改动**（9939 个跟踪文件，**非 submodule**） |

⇒ ⇒ **叶区族那一族 = 9 个仓 ＋ 10 个工作树** —— `hippo-base` 与 `hippo-iso` 是 **hippocampus 仓的两个 worktree**
（同 remote、同 git dir）⇒ ⇒ 由 **`feat/version-0.0.1-20261213-hippo-base`** 这一条分支覆盖；
⚠ **hippo-base 那一支刻意没动 `AGENTS.md`**（两支都往台账顶部追加 ⇒ ⇒ 必然文本冲突）
⇒ ⇒ **不是漏写，是刻意避冲突**，合线时人工并；
mirage 不算 —— 它主线已经是 0.0.1。
⇒ ⇒ **2026-12-14 实读：全部都已在主线**（逐仓 `git merge-base --is-ancestor <归一 commit> <默认分支>` **全 exit=0**；neuron／synapse 早已合，mirage 本来就是 `0.0.1`）。

⇒ ⇒ **合并顺序有讲究**（neuron 台账 U+3B51 条已记）：**synapse 先合、neuron 后合**
⇒ ⇒ 否则 neuron 仓的 `--locked` 构建会红（neuron 的 `Cargo.lock` 记的是 synapse 三个成员 crate 的版本号）。

⚠️ **「已基于当前主线、无需 rebase」这一条（2026-12-14 实读）对**全部已合的仓**成立**：
neuron `1829b7f`、synapse `9149c7d` 早已在主线上；
叶区族那 10 笔归一 commit ＋ 大脑仓 `e2b4583` ＋ ziti-rust `a226757` ⇒ ⇒
**逐仓祖先判定全 exit=0** ⇒ ⇒ 它们**也都已经在主线上了** ⇒ ⇒ 不需要 rebase。
⚠️ **但行号会漂**（§10 纪律 3）⇒ ⇒ 表里的文件:行按 **2026-12-14 实读**写；漂了按「仓 ＋ 版本位字段」重新定位。

**两笔已落 commit 的改动面**（`git show --stat` 实读）：

| 仓 | commit | 改了哪些 |
|---|---|---|
| neuron | `06e5c9c` | `Cargo.toml`／`Cargo.lock`／`AGENTS.md`（台账 U+3B51）／`docs/.vitepress/config.ts`／`docs/package.json`／`docs/package-lock.json`／`tools/acestep-candle-probe/{Cargo.toml,Cargo.lock}`／`tools/acestep-candle-runner/{Cargo.toml,Cargo.lock}` |
| synapse | `8a5c584` | `Cargo.toml`／`Cargo.lock`／`AGENTS.md`（台账 U+3B51）／`README.md`／`crates/{languages,modalities,privacy}/Cargo.toml`／`docs/`（vitepress config、guide/intro、guide/opentelemetry-integration、wasm-compilation-guide、zh 双份、package.json、package-lock.json）／`templates/agent/Cargo.toml`／`src/a2a/card.rs` |

⚠️ **归一那一刀要一起动的三样东西**（三笔已落 commit 都是这么做的 ⇒ ⇒ 这是家族约定）：
① **版本位**（`Cargo.toml`／`package.json`）② **锁文件**（`Cargo.lock` 里 path 依赖的版本要求）
③ **文档口径**（README／CHANGELOG／docs／vitepress config／台账）。

---

## 5. 分发路径（家族首发走 GitHub 地址，不走 crates.io）

> **用户拍板（2026-12-13）**：「cargo 不着急可以先用github地址」

### 5.1 家族当前的依赖取得方式

| 环节 | 今天的做法 |
|---|---|
| **发布** | 各仓把**默认分支**推上 origin（`main`／`master`） |
| **取版本** | 消费方用 **GitHub 地址**取：`{ git = "https://github.com/iBLOC/<仓名>", tag = "v0.0.1" }` |
| **版本位 ↔ 标签** | **一一对应**：版本名 `0.0.1` ⇒ GitHub 标签 `v0.0.1`；每发一版，标签随版本名递增（`v0.0.2`、`v0.1.0` …），标签**不复用** |
| **crates.io** | **不走** ⇒ ⇒ 不占 crates.io 的名字 ⇒ ⇒ §7 那份占用名单**不阻塞**任何事 |

⚠ **家族里已经走通过这条路**：
`hippocampus/Cargo.toml:114` = `lance-graph = { git = "https://github.com/iBLOC/lance-graph", rev = "8153b6f4a1ddcbfd91e52fcc4e8296bf38168f01" }`
（按 **rev** 钉死，不是按 tag）⇒ ⇒ 「用 GitHub 地址取」这件事**在家族里不是新玩法**；
首发按 **tag** 取，是把它从 rev 换成语义化的版本标签。

⚠ **取版本时，版本号写在「实际承载版本位的那份 manifest」里**（2026-12-14 实读）——
`ziti-v2` 的版本位在 **`crates/ziti-v2/Cargo.toml` L3**（根 `Cargo.toml` 是纯虚拟 workspace，**无 `[package]` 节**）；
shadow 的版本位在 **`shadow-desktop/src-tauri/tauri.conf.json` L4** ＋ **`shadow-mobile/pubspec.yaml` L4**（仓根**根本没有 manifest**）
⇒ ⇒ **不是**写在根目录那份 ⇒ ⇒ 按 tag 取 `ziti-v2` 时，钉的是**成员 crate** 的那一版。

### 5.2 它与版本名口径、发布地板两格的关系

- **版本位本身不因分发路径改变**：§2 的版本名口径（0.0.1 起、每次发版递增）、
  §3 的两个版本位（versionName ／ versionCode）、§3.3 的两格地板，**一字不改**
  ⇒ ⇒ 换分发路径＝**换取得渠道**，不是换版本规则。
- **两格地板管的是 Android 装机顺序**，**不适用于 git 依赖** —— git 依赖按 **tag** 解析，
  不按装机顺序 ⇒ ⇒ 「≥ 已正式发布最大 versionCode + 1」那条**不拿来判 git 依赖**。
- **但两者的版本号必须同源**：manifest 的版本位 0.0.1 ⇒ ⇒ 标签就得是 `v0.0.1`；
  ⇒ ⇒ 「**tag 忘了打／tag 与 manifest 版本位对不上**」是这一族**新的不一致形态**
  ⇒ ⇒ 归入 §6 的对账口径（§6.3 的闸要多查这一格）。
- **标签指的是「发布时点」的那一个提交，不是「现在的 HEAD」**：主线继续往前走
  **不该**让已发布的标签漂移 ⇒ ⇒ 判法是**祖先口径**（peeled 落在默认分支的历史里，
  即 `git merge-base --is-ancestor <peeled> <默认分支 HEAD>` 退出码 0）
  ⇒ ⇒ 合一次主线、发一次版，标签就必然不再是 HEAD ⇒ ⇒ 要发新版就**新切一枚版本号的新标签**
  （`v0.0.2`），旧标签留在原地当史实。

⚠ **当前实读（2026-12-14 再补正，取代 2026-12-13 那条「tag 数全是 0」与 2026-12-14 早上那条「13 枚」）**：
**14 个家族仓的 `refs/tags/v0.0.1` 全部存在、全部 annotated、本地与远端的 tag 对象 ＋ peeled target 逐字一致**
⇒ ⇒ **一个 `v0.0.1` 标签都没打**这条**已过期**；
shadow 仓旧的 `v0.1.0`（本地与远端**各是不同对象**）**两端已删**；
⇒ ⇒ **全家族标签总数 16 枚** ＝ **14 枚 `v0.0.1`** ＋ 2 枚**非版本标签**（见下）。
⚠ **第 14 枚是 resonance**（2026-12-14 实读）：标签对象 `a59afc1`／peeled ＝ `ed9f38b`
⇒ ⇒ **`ls-remote` 回读两行一致**（tag 对象行 ＋ peeled 行）⇒ ⇒ 已推上远端。
⇒ ⇒ 标签仍是**发版那一刀**的动作（§8.5），本规范只钉住「版本位 ↔ 标签」这个对应关系。

⚠ **两枚「不是版本标签」的标签（2026-12-14 实读）** —— 判「残留版本标签」看**形状**（名字是不是版本号三段式），**不看它叫不叫「标签」**：

| 标签 | 仓 | 形态 | 位置 | 结论 |
|---|---|---|---|---|
| `rescue-parallel-eced13b` | shadow | **轻量**（不是 annotated） | **本地专属**，远端无 | **不是版本标签** ⇒ ⇒ 不在「家族只留 0.0.1 起点」的清理面 ⇒ ⇒ **保留**（它是本地救援锚点） |
| `beam-backup` | agent-memory-benchmark | **轻量** | 本地与远端**同对象** | **不是版本标签** ⇒ ⇒ 不在清理面 ⇒ ⇒ **保留** |

⇒ ⇒ 两者的名字都**不含版本号三段式形状** ⇒ ⇒ 「家族只留 0.0.1 起点」清的是**版本标签**这一族
⇒ ⇒ ⇒ 这两枚**不在清理面**（也不在家族发布口径内）。

---

## 6. 版本号不一致会被发现的口径

### 6.1 怎么核（四条）

| # | 手段 | 核什么 | 今天谁在做 |
|---|---|---|---|
| ① | **仓内自证** | 桌面端三个版本位（`tauri.conf.json` / `src-tauri/Cargo.toml` / `package.json`）必须一致；移动端 `pubspec.yaml` 与 `build.gradle.kts` 必须一致 | ⚠️ **没有闸**（人肉核对） |
| ② | **移动端地板断言** | 构建地板：`require(flutter.versionCode >= minVersionCode)`<br>发布地板：release 任务里 `flutter.versionCode < minReleaseVersionCode ⇒ throw GradleException` | ✅ `scripts/check-desktop-installer-data-safety.mjs` 钉住写法（master 与正式签名那一支**各钉各的**） |
| ③ | **家族对账** | 本表 §4 —— 每个仓的 version 位 ＋ crates.io 上的已发布版本 | ⚠️ **没有闸**（人肉核对 ＋ 更新本表） |
| ④ | **crates.io 事实（**备查项**）** | `GET https://crates.io/api/v1/crates/<包名>`（存在？max_version？）<br>`GET https://crates.io/api/v1/crates/<包名>/owners`（是谁的？） | ✅ 本规范 §7 已**逐个**实读一遍（2026-12-13，43 个名字）｜⚠ **当前发布路径不走 crates.io** ⇒ ⇒ 这一条**不是发布判据**，只是「将来若要上」时的备查 |
| ⑤ | **版本位 ↔ 标签一致（**当前发布路径的判据**）** | manifest 的版本位与 GitHub 标签必须一一对应（`0.0.1` ⇒ `v0.0.1`）⇒ ⇒ tag 缺了／对不上 ⇒ ⇒ 消费方按 tag 取不到那一版 | ⚠ **没有闸**（人肉核对；§6.3 的对账闸要带上这一格） |

### 6.2 谁来核

- **发版那一刀**：发版前逐条走 ① ②，**并更新 §4 表的实读日期**（表里写的值过期了＝本规范过期了）。
- **CI**：今天只有 `scripts/check-desktop-installer-data-safety.mjs` 钉住**移动端两个地板常量**
  ⇒ ⇒ 它**不对账家族各仓**，也**不看版本名**。
- **当前发布路径的判据**：① 各仓**版本位 ↔ GitHub 标签**一致（§5）② **版本位对账闸**（§6.3 的缺口）。
  ⇒ ⇒ **crates.io 那一条退出判据链**（它只是备查项，§7）。
- **人**：§4 表是**唯一事实源** ⇒ ⇒ 谁改了版本位，谁负责回来改这张表。

### 6.3 ✅ 缺口已补（2026-12-13 晚：已建 `scripts/check-family-version-align.mjs`）

（销账记录见本节末的 **§6.3.1**）

**今天没有任何一道闸做「家族各仓版本位互相对账」。** ⇒ ⇒ 一个仓偷偷把版本号改成 0.2.0，
没有任何东西会红 ⇒ ⇒ §2 的「同步」纪律**只靠人记**。

⇒ ⇒ **下一刀应补** `scripts/check-family-version-align.mjs`：

1. 扫 §4 表列出的**每个**仓的 version 位（路径＋行号都钉死）；
2. 与本表的「主线实读」逐字比对 ⇒ 不一致判红；
3. 状态为「待归一」的仓**还写着旧号** ⇒ ⇒ 判红（逼 §4.2 那几刀落地）；
4. 状态为「第三方谱系／私件」的仓**不许**被归一（防止有人手滑把 `lance-graph` 改成 0.0.1）；
5. 桌面端三个版本位必须互相一致（①）；
6. **版本位 ↔ GitHub 标签**一致（§5）：manifest 是 `0.0.1` ⇒ ⇒ 必须有 `v0.0.1` 标签；
7. 仓内**没有任何** manifest 的包名落在 §7 的占用名单里 —— ⚠ **只报告不判红**
   （当前分发走 GitHub 地址 ⇒ ⇒ 只有用户另行拍板「上 crates.io」时，这一条才升为判红）。

⚠️ 这道闸**跨仓** ⇒ ⇒ 得像 `scripts/check-legacy-residue-all.mjs` 那样处理
「兄弟仓不在位 ⇒ 判不了（退出码 2）而不是判红」。

---

#### ✅ 销账（2026-12-13 23:0x）：那道闸已经建出来了

**落点**：`scripts/check-family-version-align.mjs`（分支 `feat/family-version-align-gate-20261213`）。

⚠️ **口径订正（2026-12-13 23:4x，第二刀）**：D 段原判「**peeled ＝ 默认分支 HEAD**」
**放宽为「peeled 是默认分支 HEAD 的祖先提交」**（分支 `feat/family-version-align-ancestor-20261213`）
⇒ ⇒ **理由**：标签 ＝ **发布时点**的那一个提交 ⇒ ⇒ 主线继续往前走**不该**让发布标签判红
⇒ ⇒ 合一次主线标签就必然不再是 HEAD ⇒ ⇒ 「＝ HEAD」这条规则与「合主线」**天然对立**（合完必红）
⇒ ⇒ 改判 `git merge-base --is-ancestor <peeled> <默认分支 HEAD>`（退出码 0 ＝ 是祖先／1 ＝ 不是／
其它 ＝ **判不了**）⇒ ⇒ 「**已推上 origin**」那一格**同样**按祖先判（peeled 必须是
`origin/<默认分支>` HEAD 的祖先）⇒ ⇒ **发新版就新切一枚版本号的新标签**（`v0.0.2`），旧标签留在原地当史实。

**它判什么（与上面 7 条的对应）**：

| §6.3 的那一条 | 闸里对应的那一格 | 读哪里 |
|---|---|---|
| ① 每个仓的 version 位 | B 段 | Rust 仓根 `Cargo.toml` ＋ **workspace 成员包**（含 `version.workspace = true` 继承 ＋ `members = ["crates/*"]` 通配）；**§4.1 里那两个不是 workspace 成员的家族包**（`synapse/templates/agent` 的 my-agent、`prefrontal/agents/github_search` 的 github-search-agent）⇒ ⇒ 闸里**显式点名**；shadow 桌面端 `tauri.conf.json`／`src-tauri/Cargo.toml`／`package.json`；移动端 `pubspec.yaml` 的 versionName |
| ② 与「主线实读」比对 | B 段 | ⚠️ **不读 §4 的快照** ⇒ ⇒ 逐仓**实读**默认分支 HEAD 上的清单 ⇒ ⇒ §4 过期了不会让闸说谎（**表是账，闸是尺**） |
| ③ 「待归一」还写着旧号 ⇒ ⇒ 判红 | B 段 | 版本位 ≠ `0.0.1` ⇒ ⇒ 判红（§2 口径） |
| ④ 第三方谱系不许被归一 | E 段 | 例外仓 `lance-graph`：**任何一个**包的版本位变成 `0.0.1` ⇒ ⇒ 判红 |
| ⑤ 桌面端三处一致 | B 段 | 三处版本位必须互相一致 |
| ⑥ 版本位 ↔ GitHub 标签 | D 段 | `git for-each-ref refs/tags/v0.0.1` ⇒ ⇒ **存在 ＋ annotated ＋ peeled 落在默认分支的历史里（祖先提交）＋ 已推上 origin（同样按祖先判）**；⚠️ **不是「peeled ＝ HEAD」** —— 标签 ＝ **发布时点**的那一个提交 ⇒ ⇒ 主线继续往前走**不该**让发布标签漂移 ⇒ ⇒ 合一次主线标签就必然不再是 HEAD ⇒ ⇒ 「＝ HEAD」与「合主线」**天然对立** ⇒ ⇒ 判法＝ `git merge-base --is-ancestor <peeled> <默认分支 HEAD>`（退出码 0 ＝ 是祖先／1 ＝ 不是／其它 ＝ **判不了**） |
| ⑦ crates.io 占用名单 | — | ⚠️ **本闸不判**（§7 已降级为备录）⇒ ⇒ **这一条仍然没有闸**（将来真要上 crates.io 时再拍板） |

**另外补了三条 §6.3 没写的**：
· **清单不许过期**（A 段）：家族根下每个顶层目录都得有归属（纳入／例外）⇒ ⇒ 新仓长出来 ⇒ ⇒ 判红；
· **工作树 ↔ 默认分支一致**（B 段）：版本位改了没提交 ⇒ ⇒ 判红；
· **「release 版不得删除用户数据」有没有闸覆盖**（F 段）：`scripts/check-desktop-installer-data-safety.mjs`
  不在位／碰不到那几处 ⇒ ⇒ 判红（**缺口登记**，不许假装有）。

⚠️ **例外仓清单（11 个，闸里显式写明为什么）**：mcp-wasm（大脑功能；⚠ **2026-12-23 实测：已有远端且已推远端** —— origin ＝ `https://github.com/iBLOC/mcp-wasm.git`，默认分支 `main`，最新推送 `dcb89e7f` ⇒ ⇒ 前提改成「**有远端，但远端地址与最新推送 sha 必须如实标注**」；**仍不切家族标签**）／
mirage（数字人线未合主线）／lance-graph（第三方谱系）／
agent-memory-benchmark（第三方／基准工具仓 —— ⚠ **2026-12-14 实测纠正**：本地 main `3fb68f87`
**落后**远端 `origin/main` `5a6d0f0a` **4 笔**（`git rev-list --left-right --count main...origin/main`
⇒ ⇒ **`0  4`** ＋ `git merge-base --is-ancestor main origin/main` exit=**0** ⇒ ⇒ 本地是远端的**祖先**）
⇒ ⇒ **要跟上得 pull，不是 push**）／
ibloc-hr-agent（第三方与工具仓 —— ⚠ **remote 计数 0（无 origin）**）／
ibloc-hr-tools（第三方与工具仓 —— ⚠ **origin 指向 `gitee.com`，不是 GitHub 地址** ⇒ ⇒
「家族分发走 GitHub 地址」这格**对它不成立**）／
hippo-base／hippo-iso／synapse-wip（linked worktree，同一仓不重复计）／bench-tools／
synapse-wt-android-tls-20261213（不是 git 仓）。
⇒ ⇒ **例外不是免检**：每条都带一个**可核的前提**（前提变了 ⇒ ⇒ 判红）。
⇒ ⇒ **「有 origin」与「origin 是 GitHub 地址」是两格** —— ibloc-hr-tools **有** origin，但那是 gitee
⇒ ⇒ 例外理由必须**写「origin 是 gitee」**，不能只写「工具仓」。
✅ **那处欠账已销（2026-12-14 再补正）** —— 闸脚本 `scripts/check-family-version-align.mjs` 的 `EXCEPTIONS`
**理由串已跟上**：`ibloc-hr-tools` 写成「⚠ **origin 指向 `gitee.com`，不是 GitHub 地址** ⇒ ⇒
「家族分发走 GitHub 地址」这格**对它不成立**」（**证据**进去了，不是只写「工具仓」）；
⇒ ⇒ 而 **`resonance` 已不在例外名单里** ⇒ ⇒ 它**归一完毕**（§4.1 行 30–35／§4.2 落点表）
⇒ ⇒ **闸真正覆盖它**：`IN_SCOPE` 里有它（**六处版本位逐个点名** ＋ 工作树 ↔ 默认分支一致
＋ `v0.0.1` 标签在位／annotated／peeled 落在 master 与 origin/master 的历史里／origin 指向 GitHub 地址）。
⚠️ **为什么 resonance 必须逐个点名而不是按 workspace 成员遍历** —— 它**仓根连一份 Cargo.toml 都没有**
（三个 crate 各自独立、连 workspace 都不是）⇒ ⇒ 「根包 ＋ workspace 成员包」那一档**够不着它**
⇒ ⇒ 闸里给它单开了一条 `multi-manifest` 读取路径（**写死路径、不写读数**）⇒ ⇒ §4.1「三层写法」表。

---

## 7. crates.io 占用名单（**备录** —— 首发走 GitHub 地址，**不阻塞**）

> ⚠ **定位（2026-12-13 用户拍板）**：家族首发**不走 crates.io**，改用 **GitHub 地址**取版本（§5）
> ⇒ ⇒ 这份名单**降级为备录**：它**不再**是「发布前必须先改名」的硬门
> ⇒ ⇒ 将来若真上 crates.io，再单独拍板改名（独立一刀，§8.3❶）。

### 7.1 实读方式与**读数的出处**

`GET https://crates.io/api/v1/crates/<包名>` ＋ `GET .../owners`，
**家族 39 个可发布包名逐个查**（2026-12-13）⇒ ⇒ 另补 `hippocampus`／`mirage`／
`shadow-desktop`／`shadow-mobile`／`lance-graph` 五个同名备录 ⇒ ⇒ **共 43 个名字全部实读**。
**没有**用仓里的旧记录推断。

⚠️ **每一条读数的出处要分清**（这一格最容易变成「凭印象写」）：

| 读数来源 | 覆盖的包名 | 权威性 |
|---|---|---|
| **neuron／synapse 台账 U+3B51 那一刀**（独立实读：owner ＋ repository ＋ 描述） | `neuron`、`synapse`、`synapse-privacy`、`synapse-modalities`、`synapse-languages` | 两处**独立读数一致**（那一刀的 ＋ 本刀的）⇒ ⇒ 可信 |
| **本刀自己实读**（官方 API，2026-12-13） | 其余全部包名（含叶区族各包名） | 真实读数（不是推断）⇒ ⇒ **叶区族那一刀（`mvs_163bea2e11624d28b113129c3949093b`）已落地 ⇒ ⇒ 两处独立读数一致** |

### 7.2 我们的**包名**被别人占着（4 个）—— 首发不阻塞，将来若上 crates.io 才要改名

| 包名 | crates.io max_version | owner ／ repository | 在哪个仓 | 状态 |
|---|---|---|---|---|
| `neuron` | 0.4.0 | `secbear` ／ `github.com/secbear/neuron`（描述 "Composable async agentic AI framework for Rust"） | neuron 仓根包 | 🚫 名字被占 |
| `synapse` | 6.0.0-rc.292 | `ciresnave` ／ `github.com/ThinkersJournal/synapse` | synapse 仓根包 | 🚫 名字被占 |
| `hippocampus-core` | 0.1.1 | `PrathamGhaywat` | hippocampus 仓成员包 | 🚫 名字被占 |
| `mirage-core` | 0.1.1 | `knyaz-tishini` | mirage 仓成员包 | 🚫 名字被占 |

### 7.3 我们的包名**空着**（34 个 cargo 包 ＋ 2 个 npm 包）—— 备录：将来若上 crates.io 可直接用

| 仓 | 空着的包名 |
|---|---|
| neuron | `acestep-candle-probe`、`acestep-candle-runner` |
| synapse | `synapse-privacy`、`synapse-modalities`、`synapse-languages`（**台账 U+3B51 那一刀独立确认过**：API 逐字回 `crate ... does not exist`）、`my-agent`（`templates/agent/Cargo.toml` L2） |
| 大脑仓 | `encephalon`、`geo-country` |
| prefrontal | `prefrontal-core`、**`github-search-agent`**（⚠ **归属更正**：它在 `prefrontal/agents/github_search/Cargo.toml` L2，**不在 neuron**） |
| 叶区族 | `amygdala-lobe`、`diencephalon`、`occipital-lobe`、`parietal`、`temporal-lobe` |
| hippocampus | `hippocampus-storage`、`hippocampus-cli`、`hippocampus-server`、`hippocampus-mcp`、`hippocampus-bench` |
| mirage | `mirage-embed`、`mirage-render`、`mirage-xr`、`mirage-demo`、`mirage-viewer`、`mirage-vr` |
| hengjian | `hengjian`、`hengjian-ai`、`hengjian-api`、`hengjian-core`、`hengjian-db`、`hengjian-tools` |
| 其它 | `mcp-wasm`、`ziti-v2` |
| shadow（npm 名） | `shadow-desktop`、`shadow-mobile` |

### 7.4 ⚪ 结果三：**同名但我们没有这个包名** ⇒ ⇒ **不是冲突**（4 个）

| 名字 | crates.io | owner | 为什么不是冲突 |
|---|---|---|---|
| `hippocampus` | EXISTS 0.0.0 | `b0xtch` | 我们的 hippocampus 仓是**虚拟 workspace**（根 manifest 无 `[package]`）⇒ ⇒ 我们的包名是 `hippocampus-core` 等六个（其中只有 `hippocampus-core` 被占，见 §7.2） |
| `mirage` | EXISTS 0.0.1 | `Tim-Raphael` | 同上（mirage 仓也是虚拟 workspace）⇒ ⇒ 我们的包名是 `mirage-core` 等七个（其中只有 `mirage-core` 被占） |
| `prefrontal` | EXISTS 0.1.0 | `scrappymonkey` | 我们的 prefrontal 仓**包名**是 `prefrontal-core`；`prefrontal` 是它的 **bin 目标名**（`prefrontal/Cargo.toml` L19 `[[bin]]`）⇒ ⇒ 不是我们的包名 ⇒ 不是冲突 |
| `temporal` | EXISTS 0.0.0 | `jasonwilliams`、`github:boa-dev:owners` | 我们的 temporal 仓**包名**是 `temporal-lobe`；`temporal` 是它的 **lib 目标名**（`temporal/Cargo.toml` L12 `[lib]`）⇒ ⇒ 不是我们的包名 ⇒ 不是冲突 |

⇒ ⇒ **crates.io 上被占的名字共 8 个**（4 个是我们的包名 ＋ 4 个只是同名）
⚠ **去重核对**：Bunny 那份清单里 `hippocampus-core` 被列了两次（一次在「我们的包名」、一次在「同名」那一组）
⇒ ⇒ **去重后就是这 8 个**，本表不重复写。

### 7.5 ⚫ 结果四：**第三方谱系**（不是我们的包，家族口径管不着）

| 名字 | crates.io max_version | owner | 说明 |
|---|---|---|---|
| `object_store` | 0.14.2 | `andygrove`、`nevi-me`、`xhochy`、`alamb`、`tustvold` | hippocampus 仓 `vendor/` 里 lance 的那一份 |
| `lance-graph` | 0.5.4 | `lance-community` | 第三方仓（随上游 lance 14 走） |

### 7.6 结论（四条，**按新定位**）

1. **名字被别人占着 ≠ 不能降版本号**（这条不变）。
   本仓这四个包**从未发布过** ⇒ ⇒ 把版本位从 0.1.0 降到 0.0.1 **不受 crates.io 约束**
   ⇒ ⇒ 这条正是 neuron／synapse 归一那一刀能落地的**前提**（台账 U+3B51 条同款口径）。

2. ⚠ **今天它不阻塞任何事** —— 家族首发**不走 crates.io**，走 **GitHub 地址**（§5）
   ⇒ ⇒ 走 GitHub 地址**不占 crates.io 的名字** ⇒ ⇒ 那四个名字**现在不用改**
   ⇒ ⇒ 「必须先改名才能发布」这句**作废**（它是从「走 crates.io」这个前提推出来的）。

3. **将来若要上 crates.io**（单独拍板再开工）：那四个包要改名（改对外 crate 名 ＋ 依赖坐标 ⇒ ⇒
   波及各仓 `Cargo.toml`、`Cargo.lock`、文档、publish 脚本、已发布下游的升级指引）
   ⇒ ⇒ **属独立一刀**；§7.3 那 34 个 cargo 包 ＋ 2 个 npm 包那时可直接用。
   ⚠️ **另有一枚**（resonance 带进来的）：**crate 包名 `server`** —— 详见 **§7.7**。

4. **改名那一刀要裁决的**（等用户拍板才开工，本刀不猜）：
   新名字怎么取（建议带家族前缀避免再撞）、旧名要不要留转发、要不要先用 token 在 crates.io 占位、
   已发布下游的升级指引怎么写。

### 7.7 ⚠ 前置提示：crate 包名 `server` 与 crates.io 第三方重名（**当前不阻塞**）

> **用户 2026-12-14 定**：「也按0.0.1」⇒ ⇒ resonance 纳入归一 ⇒ ⇒ 这一条**跟着进来**了。
> **它是一条前置提示，不是阻断门** ⇒ ⇒ 理由见下。

| 项 | 实读（2026-12-14） | 出处 |
|---|---|---|
| **我们这枚包名** | `server`（**resonance 仓** `server/Cargo.toml` L2 `name = "server"`） | `resonance/server/Cargo.toml` L2 |
| **crates.io 上同名的是谁** | **第三方 `reu/server`**（`repository` ＝ `https://github.com/reu/server`，描述 "Local directory server"） | `GET https://crates.io/api/v1/crates/server` ＋ `.../owners`（owner login ＝ `reu`） |
| **它有几版** | **只有 0.0.0 一版**（`num_versions` ＝ 1，`max_version` ＝ `0.0.0`，创建于 2025-02-09） | 同上 |
| **我们发过吗** | **没有** ⇒ ⇒ 「已发布不得降版本号」的**保留格 ＝ 0** | crates.io 上 `server` 的 owner **不是**我们 |
| 自家另两枚 crate | `resonance-engine` → **crates.io 404（不存在）**；`resonance-desktop` → **crates.io 404（不存在）** | `GET .../crates/resonance-engine`／`.../crates/resonance-desktop` |
| 自家两枚 npm 包 | `resonance-desktop` → **npm 404**；`@resonance/frontend` → **npm 404**（且仓内两个 `package.json` 都是 `private: true`） | `GET https://registry.npmjs.org/resonance-desktop`／`.../@resonance%2Ffrontend` |

⇒ ⇒ **为什么它现在不阻塞**：家族首发**走 GitHub 地址 ＋ tag 分发**（§5）⇒ ⇒ **不占 crates.io 的名字**
⇒ ⇒ 消费方按 `{ git = "https://github.com/iBLOC/resonance", tag = "v0.0.1" }` 取到的是**我们那一版**
⇒ ⇒ **与 crates.io 上那枚 `reu/server` 无关**（连名字都不参与解析）⇒ ⇒ **归一 0.0.1 不受它约束**。

⚠️ **但它是「将来若要上 crates.io」时的第一块绊脚石** ⇒ ⇒ 那时（单独拍板再开工）：
`server` 这枚**必须先改名**（对外 crate 名 ＋ 依赖坐标 ⇒ ⇒ 波及 `Cargo.toml`／`Cargo.lock`／
文档／publish 脚本）⇒ ⇒ **属独立一刀**，与 §8.3❶ 那四个包名**同一刀一起做更省事**。

⚠️ **纪律**：**「没被占」不等于「可以占」** ⇒ ⇒ 这枚名字**将来要用**的话，得走 crates.io 的占位流程
（需要 token）⇒ ⇒ **不要**在归一这一刀里去碰它 ⇒ ⇒ 本刀**只登记、不动手**。

## 8. 本仓现状与下一刀待执行项

### 8.1 第一组：正式签名那一支**已合进 master**（§3.4）

那一支（`feat/mobile-official-signing-20261213`／`004806a9`）**已经把正解做出来了**，
并已合并进 master（合并 commit **`6be7e985`**）⇒ ⇒ master 现在的值：

| 位置 | master 现在的值 |
|---|---|
| `shadow-mobile/pubspec.yaml` | `0.0.1+1` |
| `build.gradle.kts` `minVersionCode` | `1` |
| `build.gradle.kts` `publishedVersionCode` | `0` |
| `build.gradle.kts` `minReleaseVersionCode` | `= published + 1` ⇒ 1 |
| `scripts/check-desktop-installer-data-safety.mjs` | `PUBLISHED_VERSION_CODE = 0`／`SIBLING_VERSION = '0.0.1+1'` |
| `docs/.../2026-12-13-release-data-safety.md` | ⚠ **仍写着「≥ 3」**（L23／L255／L526）⇒ ⇒ 欠账 |

⇒ ⇒ 这一组**只剩一条欠账**：那道闸 L446-448 的旧断言 ＋ 那份文档的旧句子（属那一刀的文档面）。


### 8.2 第二组：家族各仓归一（§4.1「待归一」那些）

- **已落主线的两仓**（neuron `1829b7f`／synapse `9149c7d`）⇒ ⇒ **不用再做**。
- **叶区族那一刀已落 10 笔归一 commit**（**现已全部合主线** —— 2026-12-14 实读：逐仓 `merge-base --is-ancestor` exit=0；各 commit 上的版本位实读＝`0.0.1`）
  —— 落点见 §4.2 的落点表。
- **大脑仓**：`e2b4583` **已合 master**（祖先判定 exit=0）。
- **ziti-rust**：✅ **已归一**（`a226757` **已合 master**；synapse lock 同步 `94f715d` 亦**已合 master** ⇒ §8.3❷）。
- **合并顺序（三段，缺一不可）**：
  ① **synapse 先合、neuron 后合**（neuron 的 `Cargo.lock` 记着 synapse 成员 crate 的版本号）；
  ② **hippocampus 先于 prefrontal／occipital／parietal／temporal**（那四个仓的锁记着 `hippocampus-core` 的版本号）；
  ③ **整族排在 synapse → neuron 之后**。
- 归一那一笔要一起动三样（家族约定，§4.2 末）：**版本位 ＋ 锁文件 ＋ 文档口径**。
- **编译读数（叶区族那一刀）**：10 仓 `cargo check` **全部 EXIT=0**；
  首轮 `--offline` 因本机 registry 缺 `opentelemetry-stdout`／`calamine`／`audiopus`／
  `tinyvec_macros`／`metrics-exporter-prometheus` 报 **101** ⇒ ⇒ 那是**环境条件**不是源码问题，
  **联网重跑全绿**。
- 连带要动：`ARCHITECTURE.md` L138（「今天两边都 path 依赖同一个 `../neuron`（0.1.0）」）
  —— 那句话在 neuron 合进主线**之后**就该改成 `0.0.1`。

### 8.3 第三组：两格（**一格已闭合、一格降级不急**）

**❶ crates.io 改名（**降级：首发不走 crates.io ⇒ ⇒ 不急**）**

- §7.6 第 2 条：首发走 GitHub 地址 ⇒ ⇒ **现在不用改名**；这份单子**留着**，
  等用户拍板「上 crates.io」再开工；
- 涉及四个包名：`neuron`／`synapse`／`hippocampus-core`／`mirage-core`；
- 改名 = 改对外 crate 名 ＋ 依赖坐标 ⇒ ⇒ 波及各仓 `Cargo.toml`、`Cargo.lock`、文档、publish 脚本。

**❷ ziti-rust 的版本位（✅ **已闭合** —— 2026-12-14 实读）**

- 实读：**根是纯虚拟 workspace**（根 manifest 没有 `[package]`，**根根本没有版本位**）；
- 唯一成员 `crates/ziti-v2/Cargo.toml`：L2 `name = "ziti-v2"`／L3 **`version = "0.0.1"`**／
  **L15 `publish = false`**（不发布）⇒ ⇒ crates.io 上 **404**（实读）；
- ✅ **已归一**：归一 commit **`a226757`**（`git merge-base --is-ancestor a226757 master` **exit=0** ⇒ **已合 master**）；
- ✅ **synapse 的 lock 已跟着重生成**：同步 commit **`94f715d`**（**已合 master**，exit=0）
  ⇒ ⇒ `synapse/Cargo.lock` L5420-5421 记的 `ziti-v2` 版本已是 `0.0.1`；
- ⇒ ⇒ 这一刀**已闭合**（§4.1 第 28 行与 §4.2 的落点表已按实读改写）。

⚠ **这一刀留下的通形（写进本规范，不是改代码）** —— **版本位可能不在根 manifest**：

- **ziti-rust**：根是**纯虚拟 workspace**（只有 `[workspace]`，**无 `[package]` 节**）⇒ ⇒ 版本位在**成员 crate**；
- **shadow**：仓根**根本没有 manifest** ⇒ ⇒ 版本位在 `shadow-desktop/src-tauri/tauri.conf.json` L4
  ＋ `shadow-mobile/pubspec.yaml` L4；
- ⇒ ⇒ **两条纪律**：① **按 GitHub 地址取依赖时，版本号写在「实际承载版本位的那份 manifest」里**（§5）
  ⇒ ⇒ **不是**写在根目录那份；② **判「自家仓」要看实际承载版本位的那份 manifest**，
  **不能只看根目录有没有 `[package]`** ⇒ ⇒ 「根目录没有版本位」≠「不是自家仓」。

### 8.4 第四组：代码里的版本文案（本刀按「不动代码」的约束留到这一刀）

| 文件:行 | 现值 | 应改成 |
|---|---|---|
| `shadow-desktop/src/pages/MCPPage.tsx` L330 | `placeholder="0.1.0"` | `placeholder="0.0.1"` |
| `shadow-desktop/src/pages/DiscoveryPage.tsx` L267 | `placeholder="v0.1.0"` | `placeholder="v0.0.1"` |
| `shadow-desktop/src/pages/WorkflowStudioPage.tsx` L309 | `version: '0.1.0'`（新建 flow 草稿的默认版本） | `version: '0.0.1'` |
| `shadow-mobile/lib/services/encephalon/encephalon_client.dart` L648／L701 | 兜底 `'0.1.0'` | 兜底 `'0.0.1'` |

⚠️ `MCPPage.tsx` 与在飞分支 `keep/wip-shadow-main-20261212` **同文件** ⇒ ⇒ 那一刀要等它落地。

### 8.5 第五组：本规范自身的后续

- §6.3 说的**家族版本对账闸**（`check-family-version-align.mjs`）—— 本刀不建（本刀只做文档与版本口径）。
- §4.1 / §4.2 的表**每发一版更新一次**（实读日期跟着动）。
- ✅ §7.1 的「前额叶族那一刀的实读」**已落地**（那一刀 `mvs_163bea2e11624d28b113129c3949093b`）
  ⇒ ⇒ 叶区族各包名的读数**现在是两处独立读数一致**（本刀 ＋ 那一刀）⇒ ⇒ §7.1 的出处格已改。
- **新加一格（§5）**：发版那一刀要**给各仓打 `v0.0.1` 标签** —— ⚠ **2026-12-13 那条读数「13 个家族仓的 tag 数全是 0」已过期**
  （2026-12-14 实读：**14 枚 `v0.0.1` 全部存在、全部 annotated、已推 origin**，见 §5.2；**第 14 枚是 resonance**，
  2026-12-14 再补正）
  ⇒ ⇒ 标签仍是**发版那一刀**的动作；本规范只钉住「版本位 0.0.1 ↔ 标签 v0.0.1」这个对应关系。

---

## 9. 例外表 —— 全仓仍然留着的旧版本号（**不改也有账**）

> 纪律：**凡是「不是家族版本位」的旧版本号，都在这儿逐条登记** ⇒ ⇒
> 任何人 grep 到 `0.1.0`／`1.0.0` 时能立刻分清「这是历史事实」还是「这是口径漏改」。
> 本表与 §4 互为反向索引：**§4 没列的家族包，本表一定有一行理由**。

### 9.1 第三方依赖／工具链版本（**不是**家族版本位）

| 位置 | 原值 | 理由 |
|---|---|---|
| `shadow-desktop/package.json` L42／L104 | `@modelcontextprotocol/sdk ^1.0.0`／`chromedriver ^131.0.0` | 第三方依赖 |
| `shadow-mobile/pubspec.yaml` L134 | `flutter_ai_toolkit: ^1.0.0` | 第三方依赖 |
| `shadow-mobile/android/settings.gradle.kts` L21 | `dev.flutter.flutter-plugin-loader` `version "1.0.0"` | Flutter 官方插件 |
| `shadow-mobile/windows/runner/Runner.rc` L72 | `#define VERSION_AS_STRING "1.0.0"` | Flutter **生成**的兜底常量（`FLUTTER_VERSION` 存在时被覆盖）⇒ 改它会被 `flutter create` 冲掉 |
| `shadow-desktop/src-tauri/vendor/tauri-plugin-wdio-webdriver/**` | 各种 | vendored 第三方 |
| `shadow-mobile/third_party/ai_sdk_openui/**` | 各种 | vendored 第三方 |
| `shadow-desktop/pnpm-lock.yaml`／`shadow-mobile/pubspec.lock`／`shadow-desktop/src-tauri/Cargo.lock` | 各种 | 锁文件（依赖解析结果，不是版本位） |
| `benchmark/suites/swe-verified-smoke.json` L410 | pytest 版本表 | 第三方测试集原文 |
| `docs/.../2026-11-02-brain-secret-store-keyring.md` L92／L311 | `android-native-keyring-store` `1.0.0` | 第三方 crate 的版本与 MSRV |
| `docs/.../2026-11-02-tool-interception-seam.md` L39 | DSH `0.1.0-rc.6` | 第三方 |
| `docs/.../2026-12-11-geo-country-offline-lookup.md` L169 | `natural-earth-10m-admin0/0.1.0` | 第三方数据集 |
| `docs/.../2026-05-19-shadow-mobile-phase1-plan.md` L43 | `image_picker ^1.0.0` | 第三方依赖 |
| `docs/.../2026-05-24-mlkit-integration.md` L9／L36 | `genai-prompt:1.0.0-beta2` | 第三方依赖 |
| `docs/.../2026-05-26-agent-soul-implementation.md` L536 | `neo4j_dart ^0.1.0` | 第三方依赖 |
| `docs/.../specs/2026-05-19-shadow-mobile-multimodal-design.md` L257 | `image_picker ^1.0.0` | 第三方依赖 |
| `docs/.../specs/2026-05-24-ui-testing-automation-design.md` L188 | `mocktail ^1.0.0` | 第三方依赖 |

### 9.2 历史快照／改前改后对照（**是事实记录**，追改＝把记录改成假的）

| 位置 | 原值 | 理由 |
|---|---|---|
| `docs/.../2026-09-23-iBLOC-progress-assessment.md` L32 | `README + CHANGELOG (v0.1.0)` | 「Repo health snapshot」里**逐字记着某个 commit 的状态**（diencephalon 8fc67d9） |
| 同上 L35 | `iBLOC/encephalon … master 5b17b06 v0.1.0` | 同上（带 commit 号的快照） |
| `docs/.../2026-12-13-release-0.0.1-first-launch-init-sherpa-windows.md` L17-20 | 改前／改后对照表（`1.0.0+1→0.0.1+2`、`0.1.0→0.0.1`） | 那张表**就是**这次改动的记录 ⇒ 改掉它＝毁掉该文档的意义 |
| 同上 L447 | `**1.0.0 / 1**` → `**0.0.1 / 2**` | 设备上的实测前后对照 |
| 同上 L498 | 本机既有 `0.1.0` 的那个快捷方式实测存在 | 对**旧构建产物**的实测记录 |
| `docs/.../2026-12-13-release-data-safety.md` L209 | 「那一支把 master 的 `1.0.0+1` 改成 `0.0.1+2`」 | 改动过程的记述 |
| `docs/.../2026-11-16-agui-telencephalon-event-reconciliation.md` L316 | 版本号手打成 `"1.0.0"` ⇒ 声明那条当场红 | 变异实验的读数记录 |
| `docs/.../2026-11-17-monitor-capability-assessment.md` L382 | `hippocampus-core v0.1.0`（锁文件路径冲突） | 实测记录（那行还嵌着一大段别的读数） |
| `docs/.../2026-10-29-brain-chain.md` L554 | 注册 `toolbot` 时带的 `"version": "0.1.0"` | 那是**外部 mock agent** 自己的版本，不是家族版本位 |
| `shadow-desktop/AGENTS.md` L1009 | `Checking shadow-desktop v0.1.0` | 台账历史条目（**台账一律不追改**） |
| `shadow-mobile/AGENTS.md` L444／L772 | `versionCode 1／1.0.0`、`v0.1.0` | 台账历史条目 |

### 9.3 测试夹具／mock 数据（**不是**版本位，是造出来的假数据）

| 位置 | 原值 | 理由 |
|---|---|---|
| `shadow-desktop/src/lib/__tests__/cortexClient.test.ts` L33／68／177／202／217 | `version: '0.1.0'`／`'1.0.0'` | 断言用的假数据 |
| `shadow-desktop/src/lib/__tests__/encephalonClientFlows.test.ts` L32 | 同上 | 同上 |
| `shadow-desktop/tests/e2e-ui/video-sources.spec.ts` L66 | `encephalonVersion: '0.1.0'` | 同上 |
| `shadow-desktop/tests/mocks/encephalonClient.ts` L19 | `version: '0.1.0'` | mock |
| `shadow-desktop/tests/protocol/discoveryProtocol.test.ts` L73／L83 | `version: '1.0.0'` | mock |
| `shadow-mobile/test/encephalon_client_test.dart`（多处） | `version: '0.1.0'`／`'1.0.0'` | 夹具 |
| `shadow-mobile/integration_test/xplat_memory_test.dart` L214 | `version: '0.1.0'` | 夹具 |
| `shadow-mobile/tool/mock_a2a_agent.mjs` L99 | `version: '0.1.0'` | mock 对端 |
| `scripts/cargo-tree-*.fixture.txt` | `neuron v0.1.0` 等 | 闸的夹具（**闸自己读的那份**） |
| `scripts/check-msrv-floor.mjs` L250／`check-neuron-ownership.mjs` L3106／L3451／`check-publish-address.mjs` L772／`check-test-env-races.mjs` L314／L359／L393／`probe-msrv-floor.mjs` L342 | 夹具里的 `0.1.0`／`1.0.0` | 闸的夹具（改它们＝改被测对象，要与对应闸一起改） |

### 9.4 别的「版本位」——**不是**家族产品版本

| 位置 | 原值 | 理由 |
|---|---|---|
| `agent-surface.json` L4 | `"version": "1.0.0"` | 这是**能力清单自身**的 schema 版本，不是家族产品版本位 ⇒ ⇒ 把它折成产品版本＝**两件事折成一格**（§3 的纪律） |
| `benchmark/Cargo.toml` L3 | `0.1.0` | 仓内**测量件**，本仓不发布它 ⇒ 不在发布口径内（§4.1 第 7 行） |
| `bench-helper-apk/tools/onnx-probe/Cargo.toml` L3 | `0.1.0` | 仓内**探针件**，同上（§4.1 第 8 行） |
| resonance `engine/Cargo.toml` L3 | **`0.0.1`** | ✅ **已归一**（2026-12-14）⇒ ⇒ **不再是例外**（§4.1 行 30／§4.2 落点表） |
| resonance `server/Cargo.toml` L3 | **`0.0.1`** | ✅ 已归一（同上）｜⚠ **crate 包名 `server` 与 crates.io 第三方重名** ⇒ ⇒ §7.7 前置提示（**当前不阻塞**） |
| resonance `resonance-desktop/src-tauri/Cargo.toml` L3 | **`0.0.1`** | ✅ 已归一（同上） |
| resonance `resonance-desktop/src-tauri/tauri.conf.json` L4 | **`0.0.1`** | ✅ 已归一（同上） |
| resonance `resonance-desktop/package.json` L4 | **`0.0.1`** | ✅ 已归一（同上）｜⚠ private: true（不发布） |
| resonance `web/package.json` L3 | **`0.0.1`** | ✅ 已归一（同上）｜⚠ private: true（不发布） |
| resonance `coze-studio/`（第三方子树，**9939 个跟踪文件**） | `0.1.0`（**版本位实测：2 个 `package.json`**；另有 144 个文件**含该字样**但不是版本位） | ⚫ **第三方子树**（**非 submodule**）⇒ ⇒ **不在家族版本口径内** ⇒ ⇒ **本刀零改动** ⇒ ⇒ 它的版本号**不归我们改**，也不登记成「家族旧版本号」 |
| `.github/workflows/release.yml` L35／L937 | `e.g. v0.1.0`／举例注释 | CI **活配置**（归 CI 那一刀）＋ 那是**举例**不是口径位 |
| `ARCHITECTURE.md` L138 | 两边都 path 依赖同一个 `../neuron`（`0.1.0`） | **主线的实读真值**（neuron 主线**刚刚**才合到 0.0.1 ⇒ ⇒ 这一行现在**已经过期**，合并后要改）＋ 该文件与 `keep/wip-shadow-main-20261212` 同文件 ⇒ 有冲突风险 |
| `shadow-desktop/src/pages/MCPPage.tsx` L330 等四处 | 见 §8.4 | **代码**（本刀不动代码） |

### 9.5 不是版本号（提一句，免得被误扫）

`127.0.0.1` 这类回环地址、`0x3B50` 这类码位、`sha256` 前缀 —— 全都**不是**版本号。

---

## 10. 本文档的变更纪律

1. **改了口径 ⇒ ⇒ 改这份文档**，并在 §4 表里更新「主线实读」＋「实读日期」。
2. **改了任何一个仓的 version 位 ⇒ ⇒ 回来更新 §4 表**（表过期＝本规范过期）。
3. **§4 表里的行号会漂** ⇒ ⇒ 漂了就按**仓 + 版本位字段**重新定位，别信旧行号。
4. **§7 的 crates.io 表**会过期（别人可能发版、可能改名）⇒ ⇒ **发版前重查一遍**官方 API，别信这张表。
5. **§4.2 的落点也会漂**（分支 tip／合并状态／主线 HEAD 都在动）⇒ ⇒ 合并之后回来改成实数。
6. **改了分发路径 ⇒ ⇒ 回来改 §5 ＋ §7 的定位**（crates.io 从阻断门降成备录，就是 2026-12-13 用户拍板那一刀）。
6. 本文档**不在** `docs/superpowers/architecture/INDEX.md` 的表里 ——
   那张表只列 31/47 份（且两支在飞分支改同一个文件 ⇒ ⇒ 插行必冲突）⇒ ⇒ 本文档靠**仓内搜索**定位。
