# 陪伴模式「打开视频」三断点 —— 合线 ＋ 正式签名包 ＋ Fold 5 真机四格（2026-12-18）

> 这一份是**合线与装机那一刀**的报告。
> 修复本体与第一轮真机读数在 `2026-12-18-companion-video-conversation-report.md`（本刀合入的那一版）里；
> 本份记的是「两笔提交合进 master → 正式签名 arm64 release 包 → **覆盖装到 Fold 5** → **正式包上**的四格真机读数」。

## 0. 一句话结论

两笔提交已在一个**隔离工作树**里合进 shadow master 的线上（合并提交 `031081df`，真三方合并、**零冲突面**、两边语义都在）；
正式签名 arm64 release 包已出（172,211,833 B，`classes.dex` 内**含** `GeneratedPluginRegistrant`，证书与设备上那个包**逐字相同**）；
已**覆盖装**到 Fold 5（`firstInstallTime` **2026-12-18 10:00:11 未变** ⇒ ⇒ 没卸载、用户数据全留）；
**正式包上**四格真机读数全绿（开档→CONNECT＋「采集中...」／关档→DISCONNECT＋`Active Camera Clients` 回到 `[]`／开内建相机→先 DISCONNECT 后 CONNECT 且平台**踢不掉**它／退出陪伴→DISCONNECT＋`[]`）。

---

## 1. ✅ 这一刀落了什么

### 1.1 合线（真三方合并 · 零冲突面）

| 项 | 读数 |
|---|---|
| 合并提交 | `031081df150f169150e2b4a702e5d3d424676e1b` |
| 双亲 | `140257cc`（master）＋ `0176102b`（修复分支尖端） |
| 所在分支 | `merge/companion-video-20261218`（工作树 `.worktrees/feat-auto-20261218-15978e01`） |
| 事前预判 | `git merge-tree --write-tree master feat/auto-20261218-4878cca0` ⇒ ⇒ **EXIT=0、零冲突面**、树 `0e84a3fe57e0853c154343aea8f79f5178d8267c` |
| 合出来的树 vs `master` | **11 个文件 ＋606／−10**（＝修复本体那 11 个，一字不多） |
| 合出来的树 vs 修复分支尖端 | **35 个文件**（neuron 那刀）**一行未丢** |
| l10n 两族键共存 | `cameraFrameNotDelivered`（本刀）＋ `neuronFailureInsufficientDiskSpace`（neuron 那刀）在 arb 与生成物里**同时在** |
| neuron 五个面仍在 | `/v1/models/supported`｜`available`｜`sources`｜`pull`｜`delete` 逐个 grep 命中 |

### 1.2 出包（正式签名 · arm64 · 注册表在包里）

| 项 | 读数 |
|---|---|
| 绝对路径 | `C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261218-15978e01\shadow-mobile\build\app\outputs\flutter-apk\app-release.apk` |
| 字节数 | **172,211,833 B** |
| sha256 | `D4FEE88D3213FB3B52C7619CECA272C84B13C968A02A7C4E3863BB17B27609B8` |
| mtime | 2026-12-18 16:00:42 |
| 构建来源 commit | **`031081df`**（合并提交；树即装机那一版） |
| 构建命令 | `flutter build apk --release --target-platform android-arm64 --no-pub` |
| **注册表自检** | 产物内 **1 个 dex**（`classes.dex` ＝ **5,226,752 B**）逐字节扫 ⇒ ⇒ **命中** `io/flutter/plugins/GeneratedPluginRegistrant` |
| 注册表来源 | `build-installers-20261215` 那份已验证模板，sha256 `26B14EE75322AD45DA718FF9949E724D8559D28B893B7F5DC64DB7E7FBCA51E5`，**23 插件／dev 插件 0** |
| ABI | 仅 `arm64-v8a`（与上一版正式包同口径） |
| 签名 | APK Signature Scheme **v2**；`CN=shadow release, OU=Shadow Client, O=iBLOC, L=Shanghai, ST=Shanghai, C=CN`；证书 SHA-256 `5581851b0f7ca87129fb3f6029474041635d58ceb0c543c45e59291af789fb9f` |
| 版本口径 | versionCode=1／versionName=0.0.1（**未动** ⇒ ⇒ 同版本覆盖装，不是发版） |
| `libencephalon.so` | **复用**（这一轮没有脑仓改动 ⇒ ⇒ 不重编那 50 分钟）：从 `build-release-master-20261218` 的 jniLibs 拷进本工作树并复核 sha256 ＝ **`6CB85E1E556C3D18D96EA7A975EFBF41ED6534285D1E813312A65B63E2ADE018`**（387,389,688 B）＝ 期望值 |
| keystore | `C:\Users\87462\.ibloc-signing\shadow-release.jks`；经**被 gitignore 的** `shadow-mobile/android/app/key.properties` 接进去 |

### 1.3 装机（数据一颗不动）

| 项 | 装前 | 装后 |
|---|---|---|
| `firstInstallTime` | 2026-12-18 **10:00:11** | 2026-12-18 **10:00:11**（**逐字相同** ⇒ ⇒ **没卸载、用户数据全留**） |
| `lastUpdateTime` | 2026-12-18 13:02:58 | 2026-12-18 **16:02:00** |
| versionCode／versionName | 1／0.0.1 | 1／0.0.1（未动） |
| 证书 | 设备上的 `base.apk` 拉下来跑 `apksigner` ＝ `5581851b…` | 新包证书**逐字相同** ⇒ ⇒ 覆盖装不必卸载 |
| `adb install -r -d` | — | **Success** |
| 设备上别的包 | `com.ibloc.shadow.devicetest`／`com.ibloc.shadow.test` | **一个没动**（卸载属破坏性动作，未经同意不做） |

### 1.4 真机四格（全部在**正式包** `com.ibloc.shadow` 上 · Fold 5 / SM-F946U / Android 15 / 1080×1920 / dpr 2.625）

**① 开档（16:03:35）**
- camera service 事件：`CONNECT device 1 client for package com.ibloc.shadow (PID 22675, priority 0)`
- `dumpsys media.camera` → `Active Camera Clients` ＝ `[(Camera ID: 1, Cost: 51, PID: 22675, Score: 0, State: 2, Client Package Name: com.ibloc.shadow)]`
- 界面：那一档翻成 **「采集中...」**（**新语义**：只有帧真到了大脑，界面才这么写）
- 截图：`captures/companion-video-formal-20261218/01-video-on-formal.png`

**② 关档（16:03:58）**
- `now DETACHED for camera`（**本进程自己的** camera2 关闭，`Camera2CameraImpl` PID 22675）→ `Camera 1: start to disconnect` → `DISCONNECT device 1 client for package com.ibloc.shadow (PID 22675)`
- `Active Camera Clients` 回到 **`[]`** ← 这一格就是那个断点（旧包：关掉了界面写着「关闭」，相机**还被自己占着**）
- 界面：视频面板整个消失；截图 `02-video-off-formal.png`

**③ 开内建相机（**开着视频时**，16:05:07）**
- 事件序：`now DETACHED`（本进程自己关）→ `Camera 1: start to disconnect` → `disconnect: Disconnected client for camera 1 for PID 22675` → `wouldEvictLocked: [cost info] **current cost=0**, adding cost=66` → `Camera 0: Opened` → `CONNECT device 0 client for package com.ibloc.shadow (PID 22675, priority 0)`
- **先 DISCONNECT 后 CONNECT** ✔；`current cost=0` ⇒ ⇒ 平台要踢的相机数是 **0** ⇒ ⇒ **没有静默顶掉**（旧包这一格是被平台直接关掉，视频对话**静默死掉**）
- `Active Camera Clients` 只有一个（`Camera ID: 0, Cost: 66`）；界面：「采集中…」**消失**（旧包这一格会继续写「摄像头就绪」）
- 截图 `03-inapp-camera-after-video-formal.png`

**④ 退出陪伴模式（**开着视频时**，16:05:52）**
- `now DETACHED` → `disconnect: Disconnected client for camera 1 for PID 22675` → `DISCONNECT device 1 client for package com.ibloc.shadow (PID 22675)`
- `Active Camera Clients` 回到 **`[]`** ← 这一段旧代码**从来没跑过**（判的是 `videoState == streaming`，而陪伴模式里那个态永不出现）
- 界面：顶部按钮从「结束陪伴模式」变回「陪伴模式」；截图 `04-exit-companion-mode-formal.png`

### 1.5 基线对照（**同一台机的 camera service 历史事件日志**，不是本轮跑的）

设备上 `dumpsys media.camera` 的事件日志把旧包的历史留着（本轮没清过那段）：

```
  12-18 13:53:52 : CONNECT device 1 client for package com.ibloc.shadow (PID 18678, priority 0)   ← 旧正式包
  12-18 13:54:40 : DISCONNECT device 1 client for package com.ibloc.shadow (PID 18678)
  12-18 13:54:40 : CONNECT device 0 client for package com.ibloc.shadow (PID 18678, priority 0)
  12-18 13:55:43 : DISCONNECT device 0 client for package com.ibloc.shadow (PID 18678)             ← 相隔 63 秒才还
  12-18 14:38:15 : CONNECT device 0 client for package com.ibloc.shadow (PID 18678, priority 0)
  12-18 14:41:07 : DISCONNECT device 0 client for package com.ibloc.shadow (PID 0)
  12-18 14:41:07 : DIED client(s) with PID 2193, reason: (Binder died unexpectedly)                 ← 进程死了才还
```

⇒ ⇒ **旧正式包把相机攥着不放，直到进程被杀** —— 这就是「关档不还相机」在真机上的签名。
⇒ ⇒ 本轮（PID 22675）：每一次 CONNECT 后面都紧跟着对应动作的一次 DISCONNECT（16:03:35↔16:03:58、16:04:43↔16:05:07、16:05:41↔16:05:52）。

---

## 2. ⚠ 真撞

**❶ 「四处必撞」是错的，但「不冲突」也不等于「两边语义都在」** —— 事前以为 `chat_screen.dart`／两份 arb／三份生成 l10n／`shadow-mobile/AGENTS.md` 必撞 ⇒ ⇒ 实际 `git merge-tree --write-tree` **零冲突面** ⇒ ⇒ 原因是两边改的**行**不重叠（neuron 那刀动模型面那几族文件，本刀动相机归还那几行）⇒ ⇒ **治法：不靠 git 说，靠树说** —— 把合出来的树分别对 `master` 与对修复分支尖端各 diff 一次（11 文件／35 文件）＋ 逐个 l10n 键查两族共存 ＋ neuron 的五个面逐个 grep 还在 ⇒ ⇒ 任何一边被吃掉都会立刻露出来。

**❷ keystore 路径被 Java Properties 吃掉** —— 第一遍出包在 `:app:validateSigningRelease` 红了：`Keystore file 'C:\...\android\app\C:Users87462.ibloc-signingshadow-release.jks' not found` ⇒ ⇒ 根因＝`key.properties` 里 `storeFile=C:\Users\...` 是 **Windows 反斜杠** ⇒ ⇒ Java Properties 把 `\U`／`\.` 当转义 ⇒ ⇒ 值被啃成 `C:Users87462.ibloc-signingshadow-release.jks` ⇒ ⇒ Gradle 把它当**相对路径**接在 app 目录后面 ⇒ ⇒ 治法：路径写**正斜杠**（`C:/Users/87462/.ibloc-signing/shadow-release.jks`）⇒ ⇒ 第二遍过（口令本身含 `*`，不受影响）。

**❸ `--no-pub` 那个坑照旧在，但这一格的治法有可核口径** —— 本机 `pub get` 仍跑不通 ⇒ ⇒ 出包仍走 `--no-pub` ⇒ ⇒ **插件注册表必须手放** ⇒ ⇒ 本轮照 Flutter 工具自己的模板口径核过（`flutter_tools/lib/src/flutter_plugins.dart:471` 的 `_androidPluginRegistryTemplateNewEmbedding` ＋ `.flutter-plugins-dependencies` → 每个插件 pubspec 的 `package`／`pluginClass` → 非 dev 依赖）⇒ ⇒ **26 个 android 插件条目 − 1 个 dev（`integration_test`）− `path_provider_android`（纯 Dart 插件 `dartPluginClass`）− `vad`（ffi 插件）＝ 23 条** ⇒ ⇒ 与 2026-12-15 那份已验证模板**逐条一致**（sha256 `26B14EE7…`）⇒ ⇒ 产物自检：dex 内命中 `io/flutter/plugins/GeneratedPluginRegistrant`，且 `classes.dex` ＝ **5,226,752 B**（注册表缺失时会掉到 2,657,304 B）⇒ ⇒ 这一格是「尺子有牙」的：**它量的是包，不是文件**。

**❹ `flutter analyze` 逐条对比要按「内容」比，不能按「行号」比** —— 合线让 `conversation_mode_provider.dart` 长了 98 行 ⇒ ⇒ 既存那条 `prefer_initializing_formals` 的行号从 140 挪到 144 ⇒ ⇒ 若按行号比会误判成「新增」⇒ ⇒ 治法：按 `(severity｜rule｜file｜message)` 集合比 ⇒ ⇒ **ONLY_IN_BASELINE=0／ONLY_IN_MERGE=0**（101 ＝ 101，零新增、零消失）。

---

## 3. ⚠ 读数与权威等级

### 3.1 判据级（主机 · 秒级）✔

| 判据 | 读数 |
|---|---|
| `flutter test --no-pub test/unit/companion_video_conversation_test.dart` | **7/7 绿**（EXIT=0） |
| `check-android-release-registrant` | EXIT=0（注册 **23** 个／dev 依赖 8 个／**dev 插件 0** 个） |
| `check-ledger-codepoints`（撞号闸） | EXIT=0（**1174** 条条目：码位两两不同 ＋ 注解与真实码位一致；48 条基线豁免撞号 ＋ 234 处歧义引用 ＝ 基线那笔债，本条不重复红） |
| `check-ledger-readability`（可读性闸） | EXIT=0（worktree／index／commit 三个面各 **6/6** 条判据） |
| `check-ledger-codepoint-take --verify` | 见 §4.2 |

### 3.2 编译级（分钟级）✔ 与基线逐条对比

| 项 | 基线（master `140257cc`，独立 detached 工作树） | 本刀（合并提交 `031081df`） | 结论 |
|---|---|---|---|
| `flutter analyze --no-pub` | **101 issues** | **101 issues** | **零新增、零消失**（集合比 ONLY_IN_BASELINE=0／ONLY_IN_MERGE=0）；唯一差异是既存那条 `prefer_initializing_formals` 行号 **140→144** |
| `flutter test --no-pub test/unit` | **1342 过／15 跳／0 红**（EXIT=0） | **1349 过／15 跳／0 红**（EXIT=0） | **＋7**（＝本刀新判据那 7 条），**零红** |
| `flutter test --no-pub test/widget` | **591 过／1 跳／0 红**（EXIT=0） | **591 过／1 跳／0 红**（EXIT=0） | 逐条同数、**零红** |

> 基线口径：本刀另起了一个 **detached 工作树**（`.worktrees/baseline-master-20261218-companion`，停在 master `140257cc`），用**同一套** `flutter test --no-pub` 跑了一遍 master 的 `test/unit` ＋ `test/widget` ⇒ ⇒ 上表左列就是那两遍的读数 ⇒ ⇒ 差值 ＋7 条正是本刀新判据文件 `test/unit/companion_video_conversation_test.dart`（7 条）⇒ ⇒ **零新增红**。

### 3.3 闸级 ✔

| 闸 | 读数 |
|---|---|
| `check-i18n-key-completeness` | EXIT=0（被引用键 **1376** 个，词表 zh 1935／en 1935，问题 **0** 条） |
| `check-mobile-a11y-contract` | EXIT=0（Dart 15 方法／Kotlin 15 方法／全局动作 6 个，两端契约逐字对齐） |
| `check-mobile-test-assertions` | EXIT=0（无条件承重 6；恒进 0；真·假绿 0） |
| `check-client-tools` | EXIT=0（移动端 **30** 个工具；2 条 known-gap 已登记，阻断 **0** 项） |
| `check-gate-discipline` | EXIT=1（**138** 道闸｜已接进 CI **132**｜**58** 条违规 ＋ 1 条存量债）⇒ ⇒ 违规全部落在**别的**闸上（`asr-baseline-parity`／`device-embedding`／`device-rerank`／`memory-reset-surface`／`neuron-accel-chain` 等）⇒ ⇒ **本刀那几族一个都没被点名**（`neuron-client-catalog-only`／`android-release-registrant`／companion 相关：全文命中 **0**）⇒ ⇒ 本刀**未加闸、未改 workflows** ⇒ ⇒ 结构上**零新增红** |

### 3.4 产物级 ✔

- 产物自检（dex 内注册表）：**命中**（`classes.dex` 5,226,752 B）
- 签名：`CN=shadow release`（不是 debug 签）
- 装机：firstInstallTime **未变**

### 3.5 CI 级 ⛔

- 本刀**不推 origin/master** ⇒ ⇒ **没在真 CI（GitHub Actions）上跑过** ⇒ ⇒ 「CI 绿」这一格是**空的**

---

## 4. 圈码与合线水位

### 4.1 合线时的水位

- 合线**前** `--next`：父仓水位 U+3CA2／**移动端水位 U+3B7B** ⇒ ⇒ 候选窗 `U+3B7C／3B7D／3B7F／3B80／3B81／3B82／3B83／3B86`
- 本条占 **U+3B83**（落笔前逐枚双查取**最高**的一枚双零）
- 合线**后** `--next`：**移动端水位 U+3B83 ＝ 本条** ⇒ ⇒ 本条**就是**移动端面的水位

### 4.2 合线时逐枚复验更上面两枚 ⇒ ⇒ **不换号**

| 候选 | 字形命中 | 码位串命中 | 结论 |
|---|---|---|---|
| U+3B86 | 0 | **125** | **不可取** —— 被本条 ⑤ 里那份候选窗清单**自己烧掉**（写了候选名就算占号） |
| U+3B87 | 0 | **1** | **不可取** —— 被 `wip-inflight-legacy-residue-20261217` 那份隔离副本占着 |

⇒ ⇒ 两枚都不可取 ⇒ ⇒ **保持 U+3B83**（不换号、不制造空档）。

`--verify U+3B83` ⇒ ⇒ 报「已被占用（这些地方说过话）」，但**命中全部是本条自己**：三个面各（字形 2／串 5）＋ 两份隔离副本各（字形 2／串 5）⇒ ⇒ **自占，不是新占用**；
同一遍的**负控**＝ U+3CA2（㲢）⇒ ⇒ 字形命中 **10**／码位串命中 **5** ⇒ ⇒ 扫描器**不是恒零的假读数** ✔

---

## 5. ⚠ 仍然欠着的（逐条 · 不许假绿）

**❶ 真 CI 没跑过** —— 不推远端 ⇒ ⇒ GitHub Actions 那一轮是空的。

**❷ 本地 master 没有前进**（口径见 §6）—— 主检出的在飞面与本次合并**重叠 7 个文件** ⇒ ⇒ ff 会覆盖在飞工作 ⇒ ⇒ 不安全 ⇒ ⇒ 只把合并提交准备好。

**❸ 没有做「旧包 vs 新包」的受控 A/B** —— 基线那一格用的是**同一台机 camera service 的历史事件日志**（旧正式包 PID 18678 在 13:53–14:41 那几行）⇒ ⇒ 那**不是**本轮同一时段的受控对照 ⇒ ⇒ 要受控 A/B 得把旧包装回去（要卸 ⇒ ⇒ 数据会丢）⇒ ⇒ **未做**。

**❹ 「帧真送到大脑」只验到「推帧器报告送达」** —— 界面那一档写「采集中…」只说明 `onDelivered` 响了 ⇒ ⇒ 大脑那侧有没有真解出画面、那帧有没有进对话上下文，**这一格没测**（要一个能出图的模型 ＋ 一次真实问答）。

**❺ 镜头选择那笔欠账没动** —— 本刀开出来的是**前置**（device 1），旧包那次开的是**后摄**（device 0）⇒ ⇒ 差异未查实（候选：监控那一档抢占了前置／`availableCameras()` 顺序／`_pickIndex(front)` 的回退）⇒ ⇒ **不归因**。

**❻ 第二台机没复测** —— MIUI 那台没连上；ARMv7 那台（`192.168.31.85:5555`）离线且 arch 不同（装不上这个 arm64-only 包）⇒ ⇒ **没碰**。

**❼ `com.ibloc.shadow.devicetest` 还在设备上** —— 上一刀留下的测试包（独立 applicationId）⇒ ⇒ 本刀**没卸载**（卸载属破坏性动作，未经同意不做）⇒ ⇒ **要清说一声**。

**❽ 聊天里多了一张测试照片，已删** —— ③ 里那台内建相机快门按到了 ⇒ ⇒ 已用界面上的「删除」清掉 ⇒ ⇒ 聊天回到只有问候语的样子（截图 04 可见）⇒ ⇒ **不是**用户自己的数据被动过。

**❾ 语音那条腿红着** —— 设备上这颗大脑**没装语音识别引擎** ⇒ ⇒ 首屏弹「语音输入失败」横幅 ⇒ ⇒ 与本刀无关（既有问题，本刀没碰语音）。

**❿ `libencephalon.so` 是复用不是重建** —— 这一轮没有脑仓改动 ⇒ ⇒ 复用 `build-release-master-20261218` 那份并复核了 sha256 ⇒ ⇒ **脑仓侧那一格仍未重验**。

---

## 6. 合线状态与推送口径

| 项 | sha / 状态 |
|---|---|
| 本地 `master` | `140257ccc7bb6e4a673ec5fb3ee106cd26bb36d8` |
| `origin/master` | `140257ccc7bb6e4a673ec5fb3ee106cd26bb36d8`（两者同一） |
| 合并提交 | `031081df150f169150e2b4a702e5d3d424676e1b`（第一父＝`140257cc` ⇒ ⇒ master 可直接 ff 到它） |
| 合并分支 | `merge/companion-video-20261218` |
| **为什么不推** | 另一刀还要合 master 并推 ⇒ ⇒ 两刀各自推会**互相覆盖远端** ⇒ ⇒ 推送顺序由主对话排 |
| **为什么 master 没前进** | 主检出（`C:\Projects\iBLOC\shadow`）**此刻是脏的**（22 个在飞改动），且与本次合并**重叠 7 个文件**（`shadow-mobile/AGENTS.md`、两份 arb、三份生成 l10n、`chat_screen.dart`）⇒ ⇒ 在主检出里 ff 会**覆盖在飞面** ⇒ ⇒ 而「恢复类动作」（`git restore`／`git checkout-index -f`）按家族口径**未经同意不许做** ⇒ ⇒ 本刀**只把合并提交准备好**，主检出的在飞面**一个字没碰** |

**待另一刀把在飞面提交掉（或用户点头）之后，master 前进只要一条命令**（零冲突、零覆盖）：

```powershell
git -C C:\Projects\iBLOC\shadow merge --ff-only merge/companion-video-20261218
```

---

## 7. 怎么验证（分级阶梯）

1. **判据级（主机 · 秒级）** —— `node scripts/check-ledger-codepoints.mjs`（EXIT=0／1174 条）、`node scripts/check-ledger-readability.mjs`（EXIT=0）、`node scripts/check-android-release-registrant.mjs`（EXIT=0／23 插件）、`flutter test --no-pub test/unit/companion_video_conversation_test.dart`（7/7）
2. **编译级（分钟级）** —— `flutter analyze --no-pub`（101 ＝ 基线 101）、`flutter test --no-pub test/unit`、`flutter test --no-pub test/widget`
3. **产物级（分钟级）** —— 出包后把 APK 当 zip 解开，逐个 `classes*.dex` 扫 `io/flutter/plugins/GeneratedPluginRegistrant`（**量的是包，不是文件**）；再用 `apksigner verify --print-certs` 看证书是不是 `CN=shadow release`
4. **装机级（分钟级）** —— 装前/装后各读一次 `adb shell dumpsys package com.ibloc.shadow` 的 `firstInstallTime`（**必须逐字相同**）＋ `adb shell pm list packages` 看 `devicetest` 还在
5. **真机级（分钟级）** —— 四格脚本：`adb exec-out uiautomator dump /dev/tty` 取语义树 ⇒ ⇒ 按 content-desc 的 bounds 定位再 `input tap`（**不写死坐标**）⇒ ⇒ 读 `dumpsys media.camera` 的 `Active Camera Clients` ＋ `logcat -v time` 抓 `CONNECT/DISCONNECT device`

---

## 8. 证据文件

| 文件 | 内容 |
|---|---|
| `captures/companion-video-formal-20261218/01-video-on-formal.png` | ① 开档：界面写「采集中...」 |
| `captures/companion-video-formal-20261218/02-video-off-formal.png` | ② 关档：视频面板消失 |
| `captures/companion-video-formal-20261218/03-inapp-camera-after-video-formal.png` | ③ 开内建相机：内建相机叠层开起来，「采集中…」没了 |
| `captures/companion-video-formal-20261218/04-exit-companion-mode-formal.png` | ④ 退出陪伴模式：回到普通聊天 |
| `captures/companion-video-formal-20261218/dumpsys-media-camera-excerpt.txt` | camera service 的 `Active Camera Clients` ＋ 事件日志（含旧包历史） |
| `captures/companion-video-formal-20261218/dumpsys-media-camera-after-scenarios.txt` | `dumpsys media.camera` 全量原始输出 |
| `captures/companion-video-formal-20261218/dumpsys-package-com.ibloc.shadow-after-install.txt` | 装后 `dumpsys package` 原始输出（`firstInstallTime` 在里面） |
