# 家族版本规范 —— 第一个发布版本 = 0.0.1（2026-12-13）

> **用户原话**：「更新所有项目的版本和文档都从release0.01开始包括neuron 和 synapse」
>
> 信封：epoch=2026-12-13 | authority=measured | scope=family | status=active | supersedes=none
> 分支：`feat/version-0.0.1-20261213`（基线 `71616322`）｜工作树：`C:\Projects\iBLOC\shadow\.worktrees\version-0.0.1-20261213`
> 实读日期：**2026-12-13** —— §4 的每个版本号、§6 的每个包名，都是这一天**逐个文件／逐个 API 查**出来的，不是从旧文档抄的。

> **这份文档的地位**：**后面所有发版的依据**。
> §2（版本名口径）／§3（两个版本位与两格地板）从今天起生效；
> §4 是**版本位的唯一事实源**（谁改了版本位 ⇒ ⇒ 改完回来更新这张表 ＋ 日期）；
> §5 是**不一致会被谁发现**的口径；§6 是**发布前提**（按包名列）；
> §7 是**下一刀可直接施工的单子**；§8 是**「不改也有账」的例外表**。

---

## 1. 一句话口径

**家族第一个发布版本 = `0.0.1`；此后每次发版递增；家族内所有仓同步。**

「家族」＝ iBLOC 这一套栈（shadow 两端 ＋ 大脑那一族：neuron／synapse／端脑仓／叶区族／海马体那一族）。
「递增」＝ **每次发版都要动**，不是「攒到某个点再动」。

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
| 设备上现装包 | versionCode=**2** ／ versionName=**0.0.1** ／ 证书 `CN=Android Debug` | `shadow-mobile/android/app/build.gradle.kts`（master 上的注释里的实测读数） |
| 正式签名材料 | **尚未生成**（`key.properties` 不存在 ⇒ `hasReleaseKeystore` 假） | 同上 ＋ `docs/superpowers/architecture/2026-12-13-release-data-safety.md` §5.2 |
| ⇒ **已正式发布（正式签名）** | **0** | 由上面两条推出来（从来没有一个正式签名的包被发出去过） |
| ⇒ **首个正式签名包** | versionCode = **1** | §3.3 规则 |
| ⇒ 首个正式包发出之后 | `publishedVersionCode` 变 **1** ⇒ ⇒ 下一版发布地板 = **2** | §3.3 规则 |

### 3.4 ⚠️ **今天 master 上那两格被折成了一格**（本规范指出的第一处口径错误）

`shadow-mobile/android/app/build.gradle.kts`（**master**）里：

- `val publishedVersionCode = 2` —— 这个 2 的来源是**设备上那枚 debug 包的读数**
  （它自己的注释就写着「设备上现装的包（**实测读数**）」）⇒ ⇒ 它被当成了
  **「已发布」** 写进**发布地板的基数** ⇒ ⇒ 按 §3.3 它应该是 **0**。
- `val minReleaseVersionCode = publishedVersionCode + 1` ⇒ 现在算出 **3** ⇒ ⇒
  **首个正式包被要求带 versionCode 3**，而按 §3.3 它该带 **1**。
- `val minVersionCode = 2` —— 这一格是**安装地板**，**它是对的**（设备上确实装着 versionCode 2 的 debug 包）
  ⇒ ⇒ 但它与「首个正式包 versionCode = 1」**冲突**：一个 versionCode 1 的正式包过不了
  `require(flutter.versionCode >= minVersionCode)` 那道断言。

#### ✅ 解法**已经有人做出来了** —— 正式签名那一支

`feat/mobile-official-signing-20261213`（commit `004806a9`「feat(mobile): first officially-signed release APK (versionCode 1)」）上：

| 位置 | master（**旧口径**） | 正式签名那一支（**本规范的正解**） |
|---|---|---|
| `shadow-mobile/pubspec.yaml` | `version: 0.0.1+2` | **`version: 0.0.1+1`** |
| `build.gradle.kts` `minVersionCode` | `2` | **`1`** |
| `build.gradle.kts` `publishedVersionCode` | `2` | **`0`** |
| `build.gradle.kts` `minReleaseVersionCode` | `= published + 1` ⇒ 3 | **`= published + 1` ⇒ 1**（写法不动，规则不动） |

⇒ ⇒ **两格分开了**：「已正式发布 = 0」⇒ ⇒ 首个正式包 versionCode = 1；
「安装地板 = 1」⇒ ⇒ 换签名必须先卸载（本来就必须）⇒ ⇒ 卸载后装机地板归零 ⇒ ⇒ 装得上。

⚠️ **而且那一支把「尺子与被测物」一起改了**（这才是家族约定，不是巧合）：
`scripts/check-desktop-installer-data-safety.mjs` 与 `docs/superpowers/architecture/2026-12-13-release-data-safety.md`
**都在那一支的改动面里**（`git diff --name-only master...feat/mobile-official-signing-20261213` 实读）。

⚠️ **那一支还没合 master**（祖先判定 `merge-base --is-ancestor` **exit=1**）⇒ ⇒
今天 master 上的「本分支不可发版（versionCode=2 < 3）」那条警告是**旧口径下的**警告
⇒ ⇒ **正式签名那一支合进 master 之前，master 的发布地板算不准**。

⇒ ⇒ **本规范把那一支当作口径的正解**：它合进 master 时，**尺子 ＋ 被测物 ＋ 那份文档 ＋ 本规范 §3.4 一起对齐**；
master 上那三个数（2／2／3）在合并后**直接作废**。

---

## 4. 族内版本清单（2026-12-13 实读）

### 4.1 主线现状（各仓 `main`／`master` 的 version 位）

| # | 仓／包 | 版本位位置（文件:行） | 主线实读 | 状态 |
|---|---|---|---|---|
| 1 | shadow 桌面端（Tauri 应用版本） | `shadow-desktop/src-tauri/tauri.conf.json` L4 | `0.0.1` | ✅ 已归一（主线） |
| 2 | shadow 桌面端（Rust 包） | `shadow-desktop/src-tauri/Cargo.toml` L3 | `0.0.1` | ✅ 已归一（主线） |
| 3 | shadow 桌面端（npm 包） | `shadow-desktop/package.json` L4 | `0.0.1` | ✅ 已归一（主线） |
| 4 | shadow 桌面端（e2e 私件） | `shadow-desktop/e2e-tests/package.json` L3 | `1.0.0` → **本刀改成 `0.0.1`** | ✅ 已归一（私件，不发布） |
| 5 | shadow 移动端（Flutter 应用） | `shadow-mobile/pubspec.yaml` L4 | master `0.0.1+2`；**正式签名那一支 `0.0.1+1`（未合 master）** | 🟡 版本名已归一；**versionCode 的正解在正式签名那一支**（§3.4） |
| 6 | shadow 移动端（两个地板） | `shadow-mobile/android/app/build.gradle.kts` | master `2`／`2`／`= published + 1` | 🟡 master 是**旧口径**；正解在正式签名那一支（§3.4） |
| 7 | shadow-benchmark（仓内测量件） | `benchmark/Cargo.toml` L3 | `0.1.0` | ⚪ 不在发布口径内（私件，本仓不发布它） |
| 8 | onnx-probe（仓内探针件） | `bench-helper-apk/tools/onnx-probe/Cargo.toml` L3 | `0.1.0` | ⚪ 不在发布口径内（同上） |
| 9 | neuron | `neuron/Cargo.toml` L3 | **`0.0.1`** | ✅ **已在主线**（main；归一合并 commit `1829b7f`） |
| 10 | synapse | `synapse/Cargo.toml` L3 | **`0.0.1`** | ✅ **已在主线**（master `9149c7d`） |
| 11 | synapse-privacy | `synapse/crates/privacy/Cargo.toml` L3 | **`0.0.1`** | ✅ 已在主线（跟着 synapse） |
| 12 | synapse-modalities | `synapse/crates/modalities/Cargo.toml` L3 | **`0.0.1`** | ✅ 已在主线 |
| 13 | synapse-languages | `synapse/crates/languages/Cargo.toml` L3 | **`0.0.1`** | ✅ 已在主线 |
| 14 | encephalon（端脑仓根包） | `encephalon/Cargo.toml` L17（`[workspace.package]`）／L24（`[package]`） | `0.1.0` | 🟡 待归一（归一 commit `e2b4583` **未合主线**，§4.2） |
| 15 | geo-country（端脑仓成员包） | `encephalon/crates/geo-country/Cargo.toml` L3 | `version.workspace`（随端脑仓） | 🟡 待归一（名**未被占** ⇒ 可直接发） |
| 16 | prefrontal-core | `prefrontal/Cargo.toml` L3 | `0.1.0` | 🟡 待归一（§4.2） |
| 17 | amygdala-lobe | `amygdala/Cargo.toml` L3 | `0.1.0` | 🟡 待归一（§4.2） |
| 18 | diencephalon | `diencephalon/Cargo.toml` L3 | `0.1.0` | 🟡 待归一（§4.2） |
| 19 | occipital-lobe | `occipital/Cargo.toml` L3 | `0.1.0` | 🟡 待归一（§4.2） |
| 20 | parietal | `parietal/Cargo.toml` L3 | `0.1.0` | 🟡 待归一（§4.2；⚠️ 仓名／crate 名是 `parietal`，**不是** `parietal-lobe`） |
| 21 | temporal-lobe | `temporal/Cargo.toml` L3 | `0.1.0` | 🟡 待归一（§4.2） |
| 22 | hippocampus 仓（6 个成员包） | `hippocampus/Cargo.toml` L16（`[workspace.package]`） | `0.1.0` | 🟡 待归一（§4.2） |
| 23 | hippocampus-core | `hippocampus/hippocampus-core/Cargo.toml` L3 | `0.1.0` | 🟡 待归一（名**被占** ⇒ §6.2） |
| 24 | mirage 仓（7 个成员包） | `mirage/Cargo.toml` L19（`[workspace.package]`） | `0.0.1` | ✅ **已归一（主线；家族内唯一）** |
| 25 | mirage-core | `mirage/crates/mirage-core/Cargo.toml` L3 | `version.workspace = true` ⇒ 继承 `0.0.1` | ✅ 已归一（名**被占** ⇒ §6.2） |
| 26 | hengjian 仓（6 个成员包） | `hengjian/Cargo.toml` L6（`[workspace.package]`） | `0.1.0` | 🟡 待归一（§4.2） |
| 27 | mcp-wasm | `mcp-wasm/Cargo.toml` L3 | `0.1.0` | 🟡 待归一（§4.2） |
| 28 | ziti-v2 | `ziti-rust/crates/ziti-v2/Cargo.toml` L3 | `0.1.0` | 🟡 待归一（⚠️ **分支还没建**，见 §4.2） |
| 29 | lance-graph | `lance-graph/crates/lance-graph/Cargo.toml` L3 | `0.5.4` | ⚫ **第三方谱系**（随上游 lance 14 走）⇒ 不参与家族版本口径 |

⚠️ **两个「同名但不是两个仓」**：

- `hippo-base`（`Cargo.toml` L16 = 0.1.0）与 `hippo-iso`（L16 = 0.1.0）是
  **`hippocampus` 仓的两个 git 工作树**（`.git` 文件指向 `hippocampus/.git/worktrees/`）⇒ ⇒ **算一个仓**。
- `hippocampus` 与 `mirage` 两个仓都是**虚拟 workspace**（根 manifest 没有 `[package]`）⇒ ⇒
  它们**自己不是一个包**，包名是各成员包（见 §6.4 的备录：crates.io 上 `hippocampus`／`mirage`
  这两个名字**被别人占着，但我们没有这两个包名 ⇒ ⇒ 不是冲突**）。

### 4.2 版本归一的**落点**（分支与 commit，2026-12-13 实读）

| 仓 | 归一 commit | 落点 | 主线现状 | 状态 |
|---|---|---|---|---|
| neuron | `06e5c9c` | **已合 main**（merge commit **`1829b7f`**） | main 上 `version = "0.0.1"`（祖先判定 `--is-ancestor` **exit=0**） | ✅ **已在主线**（并已推远端） |
| synapse | `8a5c584` | **已合 master**（merge commit **`9149c7d`** ＝ master HEAD） | master 上 `version = "0.0.1"` | ✅ **已在主线**（并已推远端） |
| 大脑仓（encephalon） | `e2b4583` | 分支 `feat/version-0.0.1-20261213` | master 仍 `0.1.0`（等 HOME 回落那一刀推完 master） | 🟡 **未合主线** |
| prefrontal | — | 分支已建（tip = main HEAD） | `0.1.0` | 🟡 未合主线（归一待落） |
| amygdala | — | 分支已建 | `0.1.0` | 🟡 同上 |
| diencephalon | — | 分支已建 | `0.1.0` | 🟡 同上 |
| occipital | — | 分支已建 | `0.1.0` | 🟡 同上 |
| parietal | — | 分支已建 | `0.1.0` | 🟡 同上 |
| temporal | — | 分支已建 | `0.1.0` | 🟡 同上 |
| hippocampus（＋hippo-base／hippo-iso 两个工作树） | — | 分支已建 | `0.1.0` | 🟡 同上 |
| hengjian | — | 分支已建 | `0.1.0` | 🟡 同上 |
| mcp-wasm | — | 分支已建 | `0.1.0` | 🟡 同上 |
| ziti-rust | — | **分支未建** | `0.1.0` | 🟡 分支待建 ＋ 归一待落 |
| mirage | — | 不需要 | 主线就是 `0.0.1` | ✅ 已归一 |

⇒ ⇒ **叶区族那一族 11 个仓**（含 mirage —— 它主线已经是 0.0.1，不需要归一那一刀）
**除 neuron／synapse 外都还没合主线**。

⇒ ⇒ **合并顺序有讲究**（neuron 台账 U+3B51 条已记）：**synapse 先合、neuron 后合**
⇒ ⇒ 否则 neuron 仓的 `--locked` 构建会红（neuron 的 `Cargo.lock` 记的是 synapse 三个成员 crate 的版本号）。

⚠️ **「已基于当前主线、无需 rebase」这一条只对已合的两仓成立**：
neuron `1829b7f` 与 synapse `9149c7d` 落的那天主线还没长出后来的合并
⇒ ⇒ 它们**已经在主线上了**，不需要 rebase；
而**还没合的叶区族那些分支** ⇒ ⇒ 合并前要按当时的主线重新对一次。

**两笔已落 commit 的改动面**（`git show --stat` 实读）：

| 仓 | commit | 改了哪些 |
|---|---|---|
| neuron | `06e5c9c` | `Cargo.toml`／`Cargo.lock`／`AGENTS.md`（台账 U+3B51）／`docs/.vitepress/config.ts`／`docs/package.json`／`docs/package-lock.json`／`tools/acestep-candle-probe/{Cargo.toml,Cargo.lock}`／`tools/acestep-candle-runner/{Cargo.toml,Cargo.lock}` |
| synapse | `8a5c584` | `Cargo.toml`／`Cargo.lock`／`AGENTS.md`（台账 U+3B51）／`README.md`／`crates/{languages,modalities,privacy}/Cargo.toml`／`docs/`（vitepress config、guide/intro、guide/opentelemetry-integration、wasm-compilation-guide、zh 双份、package.json、package-lock.json）／`templates/agent/Cargo.toml`／`src/a2a/card.rs` |

⚠️ **归一那一刀要一起动的三样东西**（三笔已落 commit 都是这么做的 ⇒ ⇒ 这是家族约定）：
① **版本位**（`Cargo.toml`／`package.json`）② **锁文件**（`Cargo.lock` 里 path 依赖的版本要求）
③ **文档口径**（README／CHANGELOG／docs／vitepress config／台账）。

---

## 5. 版本号不一致会被发现的口径

### 5.1 怎么核（四条）

| # | 手段 | 核什么 | 今天谁在做 |
|---|---|---|---|
| ① | **仓内自证** | 桌面端三个版本位（`tauri.conf.json` / `src-tauri/Cargo.toml` / `package.json`）必须一致；移动端 `pubspec.yaml` 与 `build.gradle.kts` 必须一致 | ⚠️ **没有闸**（人肉核对） |
| ② | **移动端地板断言** | 构建地板：`require(flutter.versionCode >= minVersionCode)`<br>发布地板：release 任务里 `flutter.versionCode < minReleaseVersionCode ⇒ throw GradleException` | ✅ `scripts/check-desktop-installer-data-safety.mjs` 钉住写法（master 与正式签名那一支**各钉各的**） |
| ③ | **家族对账** | 本表 §4 —— 每个仓的 version 位 ＋ crates.io 上的已发布版本 | ⚠️ **没有闸**（人肉核对 ＋ 更新本表） |
| ④ | **crates.io 事实** | `GET https://crates.io/api/v1/crates/<包名>`（存在？max_version？）<br>`GET https://crates.io/api/v1/crates/<包名>/owners`（是谁的？） | ✅ 本规范 §6 已**逐个**实读一遍（2026-12-13，43 个名字） |

### 5.2 谁来核

- **发版那一刀**：发版前逐条走 ① ②，**并更新 §4 表的实读日期**（表里写的值过期了＝本规范过期了）。
- **CI**：今天只有 `scripts/check-desktop-installer-data-safety.mjs` 钉住**移动端两个地板常量**
  ⇒ ⇒ 它**不对账家族各仓**，也**不看版本名**。
- **人**：§4 表是**唯一事实源** ⇒ ⇒ 谁改了版本位，谁负责回来改这张表。

### 5.3 ⚠️ 缺口（登记为待办，本刀不建）

**今天没有任何一道闸做「家族各仓版本位互相对账」。** ⇒ ⇒ 一个仓偷偷把版本号改成 0.2.0，
没有任何东西会红 ⇒ ⇒ §2 的「同步」纪律**只靠人记**。

⇒ ⇒ **下一刀应补** `scripts/check-family-version-align.mjs`：

1. 扫 §4 表列出的**每个**仓的 version 位（路径＋行号都钉死）；
2. 与本表的「主线实读」逐字比对 ⇒ 不一致判红；
3. 状态为「待归一」的仓**还写着旧号** ⇒ ⇒ 判红（逼 §4.2 那几刀落地）；
4. 状态为「第三方谱系／私件」的仓**不许**被归一（防止有人手滑把 `lance-graph` 改成 0.0.1）；
5. 桌面端三个版本位必须互相一致（①）。

⚠️ 这道闸**跨仓** ⇒ ⇒ 得像 `scripts/check-legacy-residue-all.mjs` 那样处理
「兄弟仓不在位 ⇒ 判不了（退出码 2）而不是判红」。

---

## 6. 发布前的 crates.io 前提（**按包名列**）

### 6.1 实读方式与**读数的出处**

`GET https://crates.io/api/v1/crates/<包名>` ＋ `GET .../owners`，
**家族 39 个可发布包名逐个查**（2026-12-13）⇒ ⇒ 另补 `hippocampus`／`mirage`／
`shadow-desktop`／`shadow-mobile`／`lance-graph` 五个同名备录 ⇒ ⇒ **共 43 个名字全部实读**。
**没有**用仓里的旧记录推断。

⚠️ **每一条读数的出处要分清**（这一格最容易变成「凭印象写」）：

| 读数来源 | 覆盖的包名 | 权威性 |
|---|---|---|
| **neuron／synapse 台账 U+3B51 那一刀**（独立实读：owner ＋ repository ＋ 描述） | `neuron`、`synapse`、`synapse-privacy`、`synapse-modalities`、`synapse-languages` | 两处**独立读数一致**（那一刀的 ＋ 本刀的）⇒ ⇒ 可信 |
| **本刀自己实读**（官方 API，2026-12-13） | 其余全部包名（含叶区族各包名） | 真实读数（不是推断）⇒ ⇒ 但**前额叶族那一刀落地后以那一刀为准**：若两者不一致 ⇒ ⇒ **以那一刀为准**并回头修本表 |

### 6.2 🚫 结果一：这些包名**被别人占着** ⇒ ⇒ 要发布**必须先改名**（4 个）

| 包名 | crates.io max_version | owner ／ repository | 在哪个仓 | 状态 |
|---|---|---|---|---|
| `neuron` | 0.4.0 | `secbear` ／ `github.com/secbear/neuron`（描述 "Composable async agentic AI framework for Rust"） | neuron 仓根包 | 🚫 名字被占 |
| `synapse` | 6.0.0-rc.292 | `ciresnave` ／ `github.com/ThinkersJournal/synapse` | synapse 仓根包 | 🚫 名字被占 |
| `hippocampus-core` | 0.1.1 | `PrathamGhaywat` | hippocampus 仓成员包 | 🚫 名字被占 |
| `mirage-core` | 0.1.1 | `knyaz-tishini` | mirage 仓成员包 | 🚫 名字被占 |

### 6.3 ✅ 结果二：这些包名**空着** ⇒ ⇒ 可以直接用原名发布（34 个 cargo 包 ＋ 2 个 npm 包）

| 仓 | 空着的包名 |
|---|---|
| neuron | `acestep-candle-probe`、`acestep-candle-runner`（另 `my-agent`、`github-search-agent` 两个模板包） |
| synapse | `synapse-privacy`、`synapse-modalities`、`synapse-languages`（**台账 U+3B51 那一刀独立确认过**：API 逐字回 `crate ... does not exist`） |
| 大脑仓 | `encephalon`、`geo-country` |
| prefrontal | `prefrontal-core` |
| 叶区族 | `amygdala-lobe`、`diencephalon`、`occipital-lobe`、`parietal`、`temporal-lobe` |
| hippocampus | `hippocampus-storage`、`hippocampus-cli`、`hippocampus-server`、`hippocampus-mcp`、`hippocampus-bench` |
| mirage | `mirage-embed`、`mirage-render`、`mirage-xr`、`mirage-demo`、`mirage-viewer`、`mirage-vr` |
| hengjian | `hengjian`、`hengjian-ai`、`hengjian-api`、`hengjian-core`、`hengjian-db`、`hengjian-tools` |
| 其它 | `mcp-wasm`、`ziti-v2` |
| shadow（npm 名） | `shadow-desktop`、`shadow-mobile` |

### 6.4 ⚪ 结果三：**同名但我们没有这个包名** ⇒ ⇒ **不是冲突**（备录）

| 名字 | crates.io | owner | 为什么不是冲突 |
|---|---|---|---|
| `hippocampus` | EXISTS 0.0.0 | `b0xtch` | 我们的 hippocampus 仓是**虚拟 workspace**（根 manifest 无 `[package]`）⇒ ⇒ 我们的包名是 `hippocampus-core` 等六个（其中只有 `hippocampus-core` 被占，见 §6.2） |
| `mirage` | EXISTS 0.0.1 | `Tim-Raphael` | 同上（mirage 仓也是虚拟 workspace）⇒ ⇒ 我们的包名是 `mirage-core` 等七个（其中只有 `mirage-core` 被占） |

### 6.5 ⚫ 结果四：**第三方谱系**（不是我们的包，家族口径管不着）

| 名字 | crates.io max_version | owner | 说明 |
|---|---|---|---|
| `object_store` | 0.14.2 | `andygrove`、`nevi-me`、`xhochy`、`alamb`、`tustvold` | hippocampus 仓 `vendor/` 里 lance 的那一份 |
| `lance-graph` | 0.5.4 | `lance-community` | 第三方仓（随上游 lance 14 走） |

### 6.6 结论（四条）

1. **名字被别人占着 ≠ 不能降版本号。**
   本仓这四个包**从未发布过** ⇒ ⇒ 把版本位从 0.1.0 降到 0.0.1 **不受 crates.io 约束**
   （crates.io 只管「已发布的版本号不许重用」；没发布过就什么都不占）。
   ⇒ ⇒ 这条正是 neuron／synapse 归一那一刀能落地的**前提**（台账 U+3B51 条同款口径）。

2. **但要真发上 crates.io ⇒ ⇒ 那四个包必须先改名。**
   改名会改**对外 crate 名 ＋ 依赖坐标**（各仓 `Cargo.toml` 的依赖声明、`Cargo.lock`、
   文档、publish 脚本、已发布下游的升级指引全要动）⇒ ⇒ **属独立一刀**，不是本刀。

3. **可以直接发的**：§6.3 那 34 个 cargo 包 ＋ 2 个 npm 包 ⇒ ⇒ **改名那一刀不必等**，这批能先走。

4. **改名那一刀要裁决的**（留给那一刀，本刀不猜）：
   新名字怎么取（建议带家族前缀避免再撞）、旧名要不要留转发、要不要先用 token 在 crates.io 占位、
   已发布下游的升级指引怎么写。

⚠️ **本刀只查了「名字是否被占 ＋ owner 是谁」** ⇒ ⇒ **没查本仓的历史发布记录**
（crates.io 上有没有以本仓身份发过的同名包）⇒ ⇒ 「本仓从未发布过」这句是从
**「仓内无 publish 记录」＋「名字的 owner 是他人」**两条推出来的，**不是**从本仓账号反查出来的。

---

## 7. 本仓现状与下一刀待执行项

### 7.1 第一组：正式签名那一支合进 master（§3.4）

那一支（`feat/mobile-official-signing-20261213`／`004806a9`）**已经把正解做出来了**
⇒ ⇒ 这一组**不是「再改一遍」，是「把那一支合进来，并让四处口径对齐」**：

| 位置 | master 现状 | 合进来之后应该是 |
|---|---|---|
| `shadow-mobile/pubspec.yaml` | `0.0.1+2` | `0.0.1+1` |
| `build.gradle.kts` `minVersionCode` | `2` | `1` |
| `build.gradle.kts` `publishedVersionCode` | `2` | `0` |
| `build.gradle.kts` `minReleaseVersionCode` | `= published + 1` | **写法不动**（算出 1） |
| `scripts/check-desktop-installer-data-safety.mjs` | 钉着 `PUBLISHED_VERSION_CODE = 2`／`SIBLING_VERSION = '0.0.1+2'`／夹具里的两个 2 | **那一支已改** ⇒ ⇒ 合并时别把 master 的旧常量带回来 |
| `docs/.../2026-12-13-release-data-safety.md` | 「下一版 versionCode ≥ 3」 | **那一支已改** ⇒ ⇒ 同上 |

⚠️ 那一支的基线是 `ee31471b`（比现在的 master `71616322` 早两笔）⇒ ⇒ 合并前要 rebase。

### 7.2 第二组：家族各仓归一（§4.1「待归一」那些）

- **已落主线的两仓**（neuron `1829b7f`／synapse `9149c7d`）⇒ ⇒ **不用再做**。
- **未合主线的**：大脑仓（`e2b4583` 在分支上，等 HOME 回落那一刀推完 master）
  ＋ 叶区族 10 个仓（prefrontal／amygdala／diencephalon／occipital／parietal／temporal／
  hippocampus／hengjian／mcp-wasm／ziti-rust）
  ⇒ ⇒ 在**已有**的 `feat/version-0.0.1-20261213` 分支上落那一笔即可（ziti-rust 要先建分支）。
- 归一那一笔要一起动三样（家族约定，§4.2 末）：**版本位 ＋ 锁文件 ＋ 文档口径**。
- **合并顺序**：synapse 先合、neuron 后合（neuron 的 `Cargo.lock` 记着 synapse 成员 crate 的版本号）。
- 连带要动：`ARCHITECTURE.md` L138（「今天两边都 path 依赖同一个 `../neuron`（0.1.0）」）
  —— 那句话在 neuron 合进主线**之后**就该改成 `0.0.1`。

### 7.3 第三组：crates.io 改名（§6.6 第 2 条）—— **独立一刀**

- 涉及四个包名：`neuron`／`synapse`／`hippocampus-core`／`mirage-core`；
- 改名 = 改对外 crate 名 ＋ 依赖坐标 ⇒ ⇒ 波及各仓 `Cargo.toml`、`Cargo.lock`、文档、publish 脚本；
- 建议**与 §7.2 分两刀**：归一只改数字（风险小），改名改坐标（风险大）。

### 7.4 第四组：代码里的版本文案（本刀按「不动代码」的约束留到这一刀）

| 文件:行 | 现值 | 应改成 |
|---|---|---|
| `shadow-desktop/src/pages/MCPPage.tsx` L330 | `placeholder="0.1.0"` | `placeholder="0.0.1"` |
| `shadow-desktop/src/pages/DiscoveryPage.tsx` L267 | `placeholder="v0.1.0"` | `placeholder="v0.0.1"` |
| `shadow-desktop/src/pages/WorkflowStudioPage.tsx` L309 | `version: '0.1.0'`（新建 flow 草稿的默认版本） | `version: '0.0.1'` |
| `shadow-mobile/lib/services/encephalon/encephalon_client.dart` L648／L701 | 兜底 `'0.1.0'` | 兜底 `'0.0.1'` |

⚠️ `MCPPage.tsx` 与在飞分支 `keep/wip-shadow-main-20261212` **同文件** ⇒ ⇒ 那一刀要等它落地。

### 7.5 第五组：本规范自身的后续

- §5.3 说的**家族版本对账闸**（`check-family-version-align.mjs`）—— 本刀不建（本刀只做文档与版本口径）。
- §4.1 / §4.2 的表**每发一版更新一次**（实读日期跟着动）。
- §6.1 的「前额叶族那一刀的实读」落地后 ⇒ ⇒ **回填叶区族那几行**，并把出处那一格改成「两处独立读数一致」。

---

## 8. 例外表 —— 全仓仍然留着的旧版本号（**不改也有账**）

> 纪律：**凡是「不是家族版本位」的旧版本号，都在这儿逐条登记** ⇒ ⇒
> 任何人 grep 到 `0.1.0`／`1.0.0` 时能立刻分清「这是历史事实」还是「这是口径漏改」。
> 本表与 §4 互为反向索引：**§4 没列的家族包，本表一定有一行理由**。

### 8.1 第三方依赖／工具链版本（**不是**家族版本位）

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

### 8.2 历史快照／改前改后对照（**是事实记录**，追改＝把记录改成假的）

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

### 8.3 测试夹具／mock 数据（**不是**版本位，是造出来的假数据）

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

### 8.4 别的「版本位」——**不是**家族产品版本

| 位置 | 原值 | 理由 |
|---|---|---|
| `agent-surface.json` L4 | `"version": "1.0.0"` | 这是**能力清单自身**的 schema 版本，不是家族产品版本位 ⇒ ⇒ 把它折成产品版本＝**两件事折成一格**（§3 的纪律） |
| `benchmark/Cargo.toml` L3 | `0.1.0` | 仓内**测量件**，本仓不发布它 ⇒ 不在发布口径内（§4.1 第 7 行） |
| `bench-helper-apk/tools/onnx-probe/Cargo.toml` L3 | `0.1.0` | 仓内**探针件**，同上（§4.1 第 8 行） |
| `.github/workflows/release.yml` L35／L937 | `e.g. v0.1.0`／举例注释 | CI **活配置**（归 CI 那一刀）＋ 那是**举例**不是口径位 |
| `ARCHITECTURE.md` L138 | 两边都 path 依赖同一个 `../neuron`（`0.1.0`） | **主线的实读真值**（neuron 主线**刚刚**才合到 0.0.1 ⇒ ⇒ 这一行现在**已经过期**，合并后要改）＋ 该文件与 `keep/wip-shadow-main-20261212` 同文件 ⇒ 有冲突风险 |
| `shadow-desktop/src/pages/MCPPage.tsx` L330 等四处 | 见 §7.4 | **代码**（本刀不动代码） |

### 8.5 不是版本号（提一句，免得被误扫）

`127.0.0.1` 这类回环地址、`0x3B50` 这类码位、`sha256` 前缀 —— 全都**不是**版本号。

---

## 9. 本文档的变更纪律

1. **改了口径 ⇒ ⇒ 改这份文档**，并在 §4 表里更新「主线实读」＋「实读日期」。
2. **改了任何一个仓的 version 位 ⇒ ⇒ 回来更新 §4 表**（表过期＝本规范过期）。
3. **§4 表里的行号会漂** ⇒ ⇒ 漂了就按**仓 + 版本位字段**重新定位，别信旧行号。
4. **§6 的 crates.io 表**会过期（别人可能发版、可能改名）⇒ ⇒ **发版前重查一遍**官方 API，别信这张表。
5. **§4.2 的落点也会漂**（分支 tip／合并状态／主线 HEAD 都在动）⇒ ⇒ 合并之后回来改成实数。
6. 本文档**不在** `docs/superpowers/architecture/INDEX.md` 的表里 ——
   那张表只列 31/47 份（且两支在飞分支改同一个文件 ⇒ ⇒ 插行必冲突）⇒ ⇒ 本文档靠**仓内搜索**定位。
