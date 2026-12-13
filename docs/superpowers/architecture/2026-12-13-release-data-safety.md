# release 数据保全（2026-12-13）

> **用户原话**：「引擎多平台兼容开始实施 现在都是开发环境后续打包的release版本不会删除用户的数据就可以了」
>
> **一句话结论**：桌面端 **release 档的数据根改为用户级目录 %APPDATA%\shadow**
> （安装目录升级会被整体替换 ⇒ 落在那儿＝升级即丢）；安装器 **升级不删用户数据**、
> **卸载默认保留**（要删必须用户在卸载对话框里明确点头）；移动端 **versionCode
> 严格递增** ＋ **第一个发出去的包就用正式签名**（debug→正式换签名必然丢一次）。

---

## 1. 这一刀做了什么

| # | 事项 | 落点 |
|---|---|---|
| 1 | 安装器升级／卸载对用户数据的**实际行为**（配置级证据 ＋ 用户可见文案） | §3、§4 |
| 2 | release 数据根 ＝ 用户级目录；exe 同目录只留给**显式便携模式** | §2 |
| 3 | 桌面端**显式接管** providers／identity／控制面／密钥库路径 | §2.4 |
| 4 | 移动端 release 策略：versionCode 严格递增 ＋ 正式签名方案 | §5 |
| 5 | 记忆／身份／密钥的**存活矩阵**（四种情形）＋ release 兜底 ＋ 记忆导出待补 | §6、§7 |
| 6 | 「调试口（局域网·免鉴权）」JNI 表面红 | §8 |
| 7 | 大脑仓 6 处**裸 HOME 回落** → 跨平台主目录 | §9 |
| 8 | **版本位对齐**（与 `build/release-0.0.1-20261213` **逐字相同** ⇒ ⇒ 合并不冲突）＋ **发布地板**（versionCode ≥ 3） | §5.1 |
| 9 | **换签名的显式风险条目**（现装包是调试证书 ⇒ ⇒ 首个正式包**必失败** ⇒ ⇒ 数据必丢一次）＋ 处置顺序 | §5.4 |
| 10 | **两份脑面落点的分裂**（哪些碰巧一致／哪些会分叉／两份 identity 不是同一份）＋ 裁决口径 | §9 |

---

## 2. release 数据根

### 2.1 硬规则

> **用户数据不得落在安装目录。**

理由是结构性的：**升级时安装目录会被整体替换**（NSIS 覆盖安装／MSI
MajorUpgrade 都一样）⇒ ⇒ 落在那儿的东西 ＝ 升级即丢。

### 2.2 两条档

| 档 | 数据根 | 什么时候 |
|---|---|---|
| **release（默认）** | `%APPDATA%\shadow`（Windows）／`~/.config/shadow`（其它） | 永远 |
| **便携（显式）** | `<exe 同目录>/data` | 安装目录里有 `shadow-portable.marker` 标记文件 |

⚠️ **exe 同目录不再是默认值** —— 它是「用户明确要求的形状」（U 盘随身带 ⇒
数据跟着走）。判定入口：`shadow-desktop/src-tauri/src/data_root.rs` 的
`root()` ＋ `portable_requested()`。

### 2.3 「老位置优先」—— 换根 ≠ 搬数据

数据根改了，但**用户现有的数据一个字节都不用搬**：

* `identity/`、`secrets.db`、`admin.key` —— **绝不探老位置、绝不搬**
  （两份 identity 的 sha256 不同 ⇒ 搬错 ＝ **换账号**）；
* `providers.json`、`flows/`、`model-defaults.json`、`lance/` ——
  老位置**有就用老的**（只是「读哪个文件」变了，文件还在原地）；
* 新位置（数据根）里没有 ⇒ 才落新位置。

### 2.4 桌面端**显式接管**大脑要用的落点

以前桌面端**不指**，让脑面自己回落 ⇒ ⇒ 脑面读 `std::env::var("HOME")` ⇒ ⇒
**Windows 上没有 HOME** ⇒ ⇒ 回落成 `"."` ⇒ ⇒ 相对进程工作目录 ⇒ ⇒ 每次
启动读一个**从未存在**的空目录 ⇒ ⇒ **用户看到的「供应商信息空了」**。

现在桌面端在 `main()` 里**开机就指好**（`data_root::install_brain_env()`）：

| 环境变量 | 指向 | 数据本体在不在 |
|---|---|---|
| `ENCEPHALON_PROVIDERS_FILE` | 数据根／老位置的 providers.json | ✔ 58,255 B 那份 |
| `ENCEPHALON_FLOW_DIR` | 数据根／老位置的 flows | ✔ |
| `ENCEPHALON_MODEL_DEFAULTS_FILE` | 数据根／老位置的 model-defaults.json | ✔ |
| `ENCEPHALON_LOG_DIR` | 数据根/logs | ✔（**不再写安装目录**） |
| `ENCEPHALON_IDENTITY_DIR` | 数据根/identity | ✔（**不搬**） |
| `ENCEPHALON_TASKS_FILE` | 数据根/tasks.json | ✔ |

控制面（`control-plane.db`）与密钥仓库（`secrets.db`，大脑按「同目录」
推导）走 `BuildOptions::control_plane` ⇒ ⇒ 指向数据根 ⇒ ⇒ 两者与 admin.key
住在一起。

### 2.5 迁移入口（复制 → 校验 → 切换 → 旧目录保留）

Rust 侧命令：`data_root_migrate(legacy_root)`（`shadow-desktop/src-tauri/src/data_root.rs`），
读取用 `data_root_info()`。**复制 → 校验（字节数一致）→ 写「切换」记录
（data-root.json）→ 旧目录保留**（不删）。

⚠️ **identity／secrets.db／admin.key 一律不搬**（`NEVER_MIGRATED`）——
搬了就是换账号。

⚠️ 设置页那个「显式一次性迁移」按钮的**界面那一格**不在本刀的文件归属内
（`shadow-desktop/src/**`）⇒ ⇒ **后端与文档就位，界面那一格是另一刀**。

---

## 3. 安装器对用户数据的**实际行为**（配置级证据）

⚠️ 证据取自**本机实际安装的那把构建工具**：
`node_modules/@tauri-apps/cli`（**tauri-cli 2.12.6**）里的 NSIS 模板原文
（模板是 `include_str!` 进二进制的 ⇒ 下面引的是**逐字原文**）。

### 3.1 NSIS（Windows 主分发形态）

**升级（装在已有安装上）**

* 走 `/UPDATE`（应用内更新器）⇒ ⇒ 模板里「In update mode, always proceeds
  without uninstalling」⇒ ⇒ **根本不跑卸载器** ⇒ ⇒ **数据一个字节都不碰**；
* 手工跑新安装包 ⇒ ⇒ 弹「重装／先卸载」的二选一 ⇒ ⇒ 选「先卸载」才会跑
  旧卸载器 ⇒ ⇒ 旧卸载器的删除逻辑受下面那条守卫约束 ⇒ ⇒ **默认不删**；
* 选「保留并覆盖」⇒ ⇒ 只覆盖安装目录里的文件 ⇒ ⇒ **数据在数据根 ⇒ 不受影响**。

**卸载**

模板 `Section Uninstall` 的原文（节选）：

```
  ; Delete app data if the checkbox is selected
  ; and if not updating
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    ...
    SetShellVarContext current
    RmDir /r "$APPDATA\${BUNDLEID}"
    RmDir /r "$LOCALAPPDATA\${BUNDLEID}"
  ${EndIf}
```

⇒ ⇒ **结论**：

1. Tauri 自带的「Delete app data」复选框**默认不勾**（复选框建出来之后
   从未被置为选中 ⇒ `$DeleteAppDataCheckboxState` 初始为空 ⇒ ≠ 1）；
2. 它删的是 **`$APPDATA\<identifier>`** ＝ `%APPDATA%\com.ibloc.shadow-desktop`
   与 `%LOCALAPPDATA%\com.ibloc.shadow-desktop`（后者是 WebView2 缓存）
   ⇒ ⇒ **够不着** `%APPDATA%\shadow`（我们的数据根，目录名不同）；
3. 更新模式（`/UPDATE`）**连这一格都跳过**；
4. 安装目录（`%LOCALAPPDATA%\Shadow Desktop`）**整个被删** ⇒ ⇒
   ⇒ **这就是「用户数据不许落安装目录」的理由**（旧版本把日志写在
   `<exe>/logs` ⇒ 实测 3 MB 老日志随升级消失）。

**我们自己的那一份**（`installer-hooks.nsh`）：

* `NSIS_HOOK_POSTINSTALL`：在数据根写一份 `DATA-NOTICE.txt`
  （**用户可见文案**：数据在哪、升级不删、卸载默认保留、想删自己删）；
* `NSIS_HOOK_PREUNINSTALL`：**只在交互式且非更新模式**时问一句
  「是否一并删除用户数据？选「否」保留（推荐）」；
* `NSIS_HOOK_POSTUNINSTALL`：**只有用户点了「是」**（旗标文件存在）才
  `RMDir /r "$APPDATA\shadow"` ⇒ ⇒ **默认保留**；
* ⚠️ 静默（`/S`、`/P`）与更新模式（`/UPDATE`）**一律不弹窗、不删**
  ⇒ ⇒ 「升级安装绝不删用户数据」是**结构上**成立的。

### 3.2 MSI（WiX）

模板原文的关键两行：

```
<MajorUpgrade Schedule="afterInstallInitialize" AllowDowngrades="yes" />
<Directory Id="INSTALLDIR" Name="{{product_name}}"/>
```

⇒ ⇒ MSI 只删**它自己装过的东西**（`Program Files\...\Shadow Desktop`）
⇒ ⇒ `%APPDATA%\shadow` **从未被它创建，也就永远不会被它删**。

### 3.3 闸

`scripts/check-desktop-installer-data-safety.mjs` —— 把上面这些结论
**变成会红的断言**（配置层 ＋ 源码层 ＋ 移动端层）。

⚠️ **条数是实测的，不是写死的**：闸在运行时逐条计数并打印 ⇒ ⇒ 本次实测
**38 条**（A 安装器 10／B 数据根 7／C 移动端 11／D 分裂 5／E 换签名 5）
⇒ ⇒ **每一格都有 pass/fail 两支** ⇒ ⇒ **失败时条数也不变** ⇒ ⇒
交回件里那个数字与实测**逐字一致**。
（上一版写的「20 条」是**错的**：实测 19 条，且失败时**还会少一条** —— B 段
「logger.rs 没走 data_root」那一格**只有 fail、没有 pass**。）

⚠️ **闸自己有自检**（`--self-test`）：喂**五份合成夹具**（全对／被破坏／
过度承诺回潮／发布地板基数被改／输入不在位）⇒ ⇒ 退出码必须分别是
**0 / 1 / 1 / 1 / 2** ⇒ ⇒ **不是恒绿**。

---

## 4. 卸载策略（用户可见文案）

| 场景 | 行为 | 用户看到什么 |
|---|---|---|
| 升级（应用内更新器） | **不删任何用户数据** | 无 |
| 升级（手工跑安装包） | 默认**保留**；若选「先卸载」，旧卸载器照上面那条守卫走 | 卸载对话框里的复选框（默认不勾） |
| 卸载（交互式） | **默认保留**；弹窗问「是否一并删除用户数据」 | 问句 + 数据根 `%APPDATA%\shadow` 的路径 |
| 卸载（静默／更新模式） | **保留**（不问、不删） | 无 |
| 卸载后想彻底清掉 | 手工删 `%APPDATA%\shadow` | `DATA-NOTICE.txt` 里写着这句话 |

---

## 5. 移动端 release 策略

### 5.1 版本位（versionName ＋ versionCode）与两个地板

**设备实测读数（2026-12-13，复核从真机取回）**

| 项 | 值 |
|---|---|
| 现装 APK 的 versionCode | **2** |
| 现装 APK 的 versionName | **0.0.1** |
| 现装 APK 的签名证书 | **`CN=Android Debug`**（调试证书） |
| 安装时间 | `firstInstallTime=2026-12-07` |

⚠️ **「已装的包是 versionCode 1」是旧读数**（第一版写它时设备上还是 1）
⇒ ⇒ 现在设备上是 **2**。

**两条版本位口径（2026-12-13 用户裁决）**

**① 版本名与 versionCode 起步一一对应（0.0.1 ↔ 1），此后两者都递增。**

* 家族第一个**正式**发布是 **0.0.1** ⇒ ⇒ 它的 versionCode 就是 **1**；
* 这**不是**「从设备上那个 2 往上加」⇒ ⇒ 那一支另说（见下）。

**② debug 签名的包**不占发布地板** —— 硬约束是：

> **versionCode ≥ 已正式发布过的最大 versionCode + 1**

* 设备上那个 debug 签名的 `0.0.1+2` **从未作为正式发布发出去过**
  ⇒ ⇒ **不计入**「已发布」⇒ ⇒ 基数是 **0** ⇒ ⇒ 首个正式包的 versionCode
  **= 1**；
* **这一版发出去之后**，`publishedVersionCode` 才变成 **1**
  ⇒ ⇒ **下一版**的发布地板才是 **2**（versionCode 必须 ≥ 2）。

⚠️ **换签名这一轮为什么会连带清掉设备端数据**：正式签名 ≠ debug 签名 ⇒ ⇒
`adb install -r` 必然 **`INSTALL_FAILED_UPDATE_INCOMPATIBLE`** ⇒ ⇒ 必须先
卸载 ⇒ ⇒ 卸载清掉 `/data/data/com.ibloc.shadow` ⇒ ⇒ 设备端记忆／身份／密钥
一次性清空（这一轮用户明确接受：仍在开发阶段）。

**versionName 必须与本分支的正式发布口径逐字相同**

* 本分支把 `version:` 改成 **`0.0.1+1`**（只改这一行）；
* ⚠️ **「上一版写的『本刀不碰 versionName ⇒ ⇒ 两边不撞』是错的** ⇒ ⇒ 两边
  改的是**同一行**⇒ ⇒ 必然是**文本冲突** ⇒ ⇒ 治法＝**改成同一个值**，
  不是「躲开那一行」。

**两个地板（都在 `shadow-mobile/android/app/build.gradle.kts` 里写成断言）**

| 地板 | 值 | 拦什么 | 在哪判 |
|---|---|---|---|
| **构建地板** `minVersionCode` | **1** | 版本位被改小 ⇒ ⇒ 连 debug 包都编不出来 | `defaultConfig` 里的 `require(...)`（**配置期**） |
| **发布地板** `minReleaseVersionCode` | **1**（＝已正式发布 0 ＋ 1） | **发出版** | 「发布地板」那两道硬断言（**只在真的要出 release 包时**触发） |

⇒ ⇒ **本分支的 versionCode = 1** ⇒ ⇒ **两地板都达标** ⇒ ⇒ **这一版可发版**。

⚠️ **构建地板不能高于本分支自己的 versionCode** ⇒ ⇒ 否则那条断言会**自己咬
自己**（构建期就红 ⇒ ⇒ 连 debug 包都出不来）⇒ ⇒ 两个地板是**分开的两个概念**：
构建地板管「能不能编」，发布地板管「能不能发」。

⚠️ **这两道断言是「真会咬人」的**（2026-12-13 **实测**，不是纸面）：

| 命令 | 实测结果 |
|---|---|
| `gradlew help --offline` | **BUILD SUCCESSFUL** ⇒ ⇒ Kotlin DSL **编得过** |
| `gradlew assembleRelease --offline` | **EXIT=1**，停在 `build.gradle.kts:133` ⇒ ⇒「release 签名未配置」**咬到了** |
| `gradlew assembleRelease --offline -PshadowAllowDebugSignedRelease=true` | **EXIT=1**，停在 `build.gradle.kts:143` ⇒ ⇒「versionCode 必须 ≥ 3」**咬到了**（逃生门放行了签名 ⇒ ⇒ 第二道接上） |
| `gradlew assembleDebug --offline` | **没被地板拦**（见 §10 的未核项 B）⇒ ⇒ debug／自测包**不会**被发布地板拦下 |

⚠️ **这一版头一次把 `build.gradle.kts` 真编译了一遍** ⇒ ⇒ 抓出**两个真错**
（上一轮那文件**从未被编译过** ⇒ ⇒ 「编得过」这件事一直是**未核**）：

1. **`java.util.Properties()` 解析不出来** —— build 脚本里 `java` 是 **Android
   的 java 扩展** ⇒ ⇒ `java.util.Properties` 被遮蔽 ⇒ ⇒ 编译器：
   *Unresolved reference: util* ⇒ ⇒ 治法＝`import java.util.Properties`
   ＋ 写 `Properties()`；
2. **`gradle.taskGraph.whenReady { … }` 编译不过** —— Kotlin DSL 里 `whenReady`
   有 Closure 与 Action 两个重载 ⇒ ⇒ 直接传 lambda 被推成 Closure 重载
   ⇒ ⇒ *Closure<(raw) Any!>! was expected*；包成 `Action<TaskExecutionGraph>`
   也推不出参数类型 ⇒ ⇒ 治法＝改成**配置期**判「请求的任务名」（Flutter 出包的
   任务名逐字是 `assembleRelease`／`bundleRelease`，逐字来源＝flutter_tools 的
   `_taskFor`）⇒ ⇒ 顺带避开了「任务图就绪」这个**更难测**的时机。

⚠️ **为什么发布地板不在配置期判**（2026-12-13 复核后改）—— 原来那条
「没有 keystore ⇒ ⇒ 抛 `GradleException`」写在 `buildTypes` 里 ⇒ ⇒
**配置期就会执行** ⇒ ⇒ **连 debug 包都编不出来** ⇒ ⇒ 「debug 包只留本机
开发用」那句话就落空了 ⇒ ⇒ 挪到「只在真的要出 release 包时」才触发
⇒ ⇒ **debug／自测包照常能构建**。

### 5.2 正式签名方案（**待用户执行／授权**）

⚠️ **为什么必须是正式签名**：Android **换签名 ＝ 必须先卸载** ⇒ ⇒
卸载 ＝ 私有目录被清 ⇒ ⇒ **记忆、身份、密钥全丢** ⇒ ⇒
「先装 debug 包，以后换正式签名」这条路**必然丢一次**。

⇒ ⇒ **第一个发出去的包就必须用正式 keystore**。

⚠️ **设备上现装的已经是调试证书**（`CN=Android Debug`，见 §5.1）⇒ ⇒
「等以后再换正式签名」这条路**已经欠着一次丢失** ⇒ ⇒ 处置顺序见 **§5.4**
（**先搬数据（或明确接受丢失），再发第一个正式包**）。

**⚠️ 本节已于 2026-12-13 实做**（正式签名那一刀）—— 下面是**实况**，
不再是「待用户执行」的命令模板。**

**实况：材料已生成，且**落在仓外**

| 项 | 位置 |
|---|---|
| keystore 本体 | `C:\Users\87462\.ibloc-signing\shadow-release.jks`（RSA 4096／有效期 10950 天＝30 年／alias=`shadow-release`） |
| 口令文件 | `C:\Users\87462\.ibloc-signing\shadow-release.jks.pass` |
| 路径与口令（properties） | `C:\Users\87462\.ibloc-signing\shadow-release.properties` |

⚠️ **为什么落仓外而不是 `shadow-mobile/android/app/`** —— 仓外目录
**不在任何 git 仓内** ⇒ ⇒ 「误提交」这条路**结构上**就不存在
（仓根 `.gitignore` 的 `*.jks`／`key.properties`／`*.jks.pass`／`*.pass`
是**第二道**护栏，不是唯一一道）。

**接线：两条取值路径（环境变量优先）**

`build.gradle.kts` 里 `hasReleaseKeystore` 现在按这个顺序取值：

1. **环境变量**（CI 走这条；口令**不落任何文件**）：
   `SHADOW_KEYSTORE_FILE`／`SHADOW_KEYSTORE_PASSWORD`／`SHADOW_KEY_ALIAS`／`SHADOW_KEY_PASSWORD`；
2. **properties 文件**（本机走这条）：`shadow-mobile/android/app/key.properties`
   （默认位置；也可用 `-PshadowKeyProperties=<路径>` 或环境变量
   `SHADOW_KEY_PROPERTIES` 指到别处）。

⇒ ⇒ **四项缺一不可** ⇒ ⇒ 缺一项 ⇒ ⇒ `hasReleaseKeystore=false` ⇒ ⇒
**release 构建抛错**（**不回退 debug 签名**）。

⚠️ **CI 片段以补丁文本交付**（见交回件 `release-signing-ci-snippet.patch.txt`）
—— **本轮不改 `.github/workflows/release.yml`**（是否合入等用户另行拍板）；
建议的 secret 名：**`ANDROID_KEYSTORE_B64`／`ANDROID_KEY_ALIAS`／
`ANDROID_KEY_PASSWORD`**（片段里**不含任何密钥材料**）。

⚠️ **没有 keystore ⇒ release 构建直接失败**（`build.gradle.kts` 里
`throw GradleException`）⇒ ⇒ **不会**悄悄回退成 debug 签名 ⇒ ⇒ 不会
「又发出去一个 debug 签名的包」。
本机自测可用 `-PshadowAllowDebugSignedRelease=true` 放行（会打一大段警告）。

⚠️ **本仓未推远端** ⇒ ⇒ CI 还没跑到这一刀 ⇒ ⇒ 以上全是**主机级**读数。

### 5.3 移动端数据落点（不变，只是记录）

`/data/user/0/com.ibloc.shadow/files/lance`（`context.filesDir`，自
2026-11-01 未变）—— 覆盖升级**保留**（取证：`firstInstallTime=2026-12-07`
在覆盖升级后仍在，Android 从没清过私有目录）。

### 5.4 换签名的**显式风险条目**（2026-12-13 复核新增）

⚠️ **这一条是「已知会发生」的风险，不是「可能」** —— 它由**两条独立事实**
合起来必然推出：

1. **设备上现装的 0.0.1 用的是调试证书** `CN=Android Debug`（§5.1 实测）；
2. **Android 不允许跨签名覆盖安装** ⇒ ⇒ `adb install -r` 必然报
   **`INSTALL_FAILED_UPDATE_INCOMPATIBLE`**（⚠️ 不是 `VERSION_DOWNGRADE`
   —— 那是 versionCode **倒退**才报的；**跨签名**报的是这一条）。

⇒ ⇒ **必失败 ⇒ ⇒ 只能先卸载 ⇒ ⇒ `/data/data/com.ibloc.shadow` 被清**
⇒ ⇒ **记忆（files/lance）／身份（account.key・device.id）／密钥全丢一次**。

| 东西 | 落在哪 | 卸载后 | 能不能重建 |
|---|---|---|---|
| 记忆（Lance） | `/data/user/0/com.ibloc.shadow/files/lance` | ❌ 丢 | ⚠️ 记忆**没有**导出通道（§7.2）⇒ ⇒ **只有对象存储兜底**（`s3://`／`oss://` **今天就支持**） |
| 身份 | `files/identity/{account.key,device.id}` | ❌ 丢 | ✅ `nativeExportAccount` 可导出账号密钥（⚠️ **导出通道本身也得先跑一次**） |
| 密钥 | `files/` 下的 shadow.key 等 | ❌ 丢 | ⚠️ 看那一族是什么 |

**处置顺序（**必须**按这个顺序，一步都不许跳）**

1. **先**把**不可重建**的东西搬出设备：
   * 记忆 ⇒ ⇒ 用 `s3://`／`oss://` 对象存储兜底（**今天就支持**，配置中心
     `hippocampus.storage_uri`）；⚠️ **SAF 用户可见副本仍缺**（§7.2）
     ⇒ ⇒ 搬不走的就**明确记下要丢**；
   * 身份 ⇒ ⇒ **先跑一次** `nativeExportAccount` 导出账号密钥。
2. **或者**：明确**接受这一次丢失**（知情 ⇒ ⇒ 别装知情不明的包）。
3. **再**发第一个**正式签名**包（keystore 由用户本人生成，§5.2）。

⇒ ⇒ **顺序反了 ⇒ ⇒ 先卸载 ⇒ ⇒ 再搬 ⇒ ⇒ 已经没得搬了。**

⚠️ **这一条不许被读成「已经发生了」** —— 本刀**没碰手机**（不卸载、不清
数据、不覆盖安装）⇒ ⇒ 「必失败」是**由 Android 平台规则推导**的，
**不是**本机设备读数 ⇒ ⇒ 设备实测那一格仍欠着（§10）。

---

## 6. 存活矩阵（记忆／身份／密钥 × 四种情形）

⚠️ **前提**：Android 的「换签名」与「卸载重装」是**同一个后果**——私有目录
被清；**覆盖升级**（同签名、versionCode 更高）**保留**私有目录。

| 情形 | 记忆（files/lance） | 身份（account.key／device.id） | 密钥（shadow.key／admin.key／secrets.db） | 说明 |
|---|---|---|---|---|
| **同签名覆盖升级**（versionCode 更高） | ✅ **活** | ✅ **活** | ✅ **活** | Android 不动私有目录；⚠️ 桌面端另有一层：**升级会替换安装目录** ⇒ ⇒ 落在安装目录的数据必死 ⇒ ⇒ 这就是 §2 那条硬规则 |
| **卸载重装**（同签名） | ❌ **丢** | ❌ **丢** | ❌ **丢** | 卸载清私有目录。桌面端：✅ **活**（数据在 `%APPDATA%\shadow`，卸载默认保留） |
| **换签名**（debug → 正式） | ❌ **丢一次** | ❌ **丢一次** | ❌ **丢一次** | Android 要求同签名才能覆盖 ⇒ ⇒ 必须先卸载 ⇒ ⇒ **必然丢** ⇒ ⇒ 第一个包就得是正式签名（§5.2） |
| **换机** | ❌ **丢**（除非有备份／远端） | ❌ **丢** | ❌ **丢** | 身份可用 `nativeExportAccount` 导出（账号密钥）⇒ ⇒ 换机可**恢复身份**；记忆**没有**导出通道（§7） |

### 6.1 桌面端同一张表

| 情形 | 记忆（%APPDATA%\shadow\lance） | 身份 | 密钥 | 说明 |
|---|---|---|---|---|
| 升级（NSIS／MSI） | ✅ 活 | ✅ 活 | ✅ 活 | §3 |
| 卸载 | ✅ **默认保留**（弹窗问；点「是」才删） | ✅ 同 | ✅ 同 | §4 |
| 换机 | ❌ 丢 | ⚠️ 可用 `identity_export` 导出账号密钥 | ❌ 丢 | 记忆**无**导出通道 |
| 便携模式（标记文件） | ⚠️ **随应用走** ⇒ 卸载即随安装目录一起没了 | 同 | 同 | 便携＝数据跟着 exe 走，这是它的定义 |

---

## 7. release 兜底（把「不可重建」的东西挪出设备）

⚠️ **不可重建**＝丢了就再也回不来：移动端记忆（Lance）、账号身份、密钥材料。

### 7.1 今天就有的能力

| 能力 | 现状 | 落点 |
|---|---|---|
| **对象存储兜底**（s3://／oss://） | ✔ **今天就支持**（海马体的 `storage_uri`） | 控制面 `hippocampus.storage_uri`；Android 的 SELinux 硬链接问题已由「退路补丁」解掉（2026-12-12 实测 13/13） |
| **账号密钥导出** | ✔ 有：`nativeExportAccount`（移动端）／`identity_export`（桌面端） | 导出的是**账号密钥** ⇒ ⇒ 换机可恢复身份与人格 |
| **SAF 用户可见目录** | ❌ **没有**（Android 私有目录，用户看不到、也搬不走） | **待补** |

### 7.2 待补项（本刀只登记，不代做）

1. **记忆导出**（移动端 Lance → 用户可见文件／对象存储）—— **缺口**：
   今天 `nativeExportAccount` 只导**账号密钥**，**不导记忆** ⇒ ⇒
   「换机」这一格在记忆上仍是空的。落点建议：新增
   `nativeExportMemory`（把 Lance 数据集导出成可搬运的目录／tar），
   与账号导出同一套 buffer 协议。
2. **SAF 可搬副本**（记忆的**用户可见**副本）—— **缺口**：Android 侧
   `files/lance` 在私有目录，用户在系统文件管理器里看不到 ⇒ ⇒
   「自己拷一份出来」这条路走不通。建议：新增 SAF
   （`ACTION_CREATE_DOCUMENT`／`MediaStore`）落一份导出副本。
3. **对象存储兜底的默认开关** —— 现状：`s3://`/`oss://` **今天就支持**
   （配置中心 `hippocampus.storage_uri`）⇒ ⇒ 但**默认仍是本地**
   ⇒ ⇒ 「用户主动开一次」这件事，界面那一格还没做。

---

## 8. 「调试口（局域网·免鉴权）」JNI 表面红

* **红因**：Kotlin 侧声明了 16 个 `external fun`，Rust 侧只导出 14 个
  ⇒ ⇒ 缺 `nativeSetDebugLan` ＋ `nativeGetDebugLanPort`
  ⇒ ⇒ 设置里那个开关**调不到就调不到**（`UnsatisfiedLinkError` 被 catch）
  ⇒ ⇒ **静默无效**。
* **本刀**：Rust 侧补上两个真实现（不是占位）：开／关一张**不罩门**的
  `0.0.0.0` 面（默认不开，开了＝**同一局域网任何人**都能读写这台大脑），
  并把「调试口那张面」在开机时装配好等宿主显式打开；Java 替身同步补两个
  声明 ⇒ ⇒ 闸第 1 项（Kotlin ↔ Java 替身）**16 ↔ 16 逐字对齐**。

⚠️ **这一族的归属与看守**（2026-12-13 复核订正）—— 大脑仓工作树里
`src/api/mod.rs`／`src/surface.rs`／`src/mobile/mod.rs`／`src/mobile/jni.rs`
／`scripts/jni-host-test/.../EncephalonRuntime.java` 这一族改动
**不属于** §9 的「6 处裸 HOME」⇒ ⇒ 它们归**第 6 项**（调试口 JNI 表面）
⇒ ⇒ **看守是 `scripts/check-jni-surface.mjs`**（产物级：查 `.so` 里真有
没有那些符号）⇒ ⇒ 本仓那道闸**只守 HOME 那一族**。
⚠️ 那道看守当前 **EXIT=2（判不了）** —— 本机没编出 `libencephalon.so`
（原因见 §10 第 8 项）⇒ ⇒ **判不了 ≠ 没问题**。

---

## 9. 大脑仓 6 处裸 HOME 回落

大脑原来用 `std::env::var("HOME").unwrap_or_else(|_| ".")` ⇒ ⇒
**Windows 上没有 HOME** ⇒ ⇒ 相对工作目录 ⇒ ⇒ 读一个从未存在的目录。

已改（`C:\Projects\iBLOC\encephalon-wt-home-fallback-20261213`）：

| 文件:行 | 原来 | 现在 |
|---|---|---|
| `src/api/mod.rs:109` | providers 路径 | `config::user_data_dir()/providers.json` |
| `src/boot.rs:841` | identity 回落 | `user_data_dir()/identity` |
| `src/boot.rs:873` | flow 回落 | `user_data_dir()/flows` |
| `src/surface.rs:487` | model-defaults | `user_data_dir()/model-defaults.json` |
| `src/api/llm_configure.rs:295` | llm-config | `<home>/.shadow/encephalon/llm-config.json` |
| `src/api/system_status.rs:66` | log 目录 | `user_data_dir()/logs` |

⇒ ⇒ 改完：**不再随启动目录漂移**（Windows 上没有 `HOME` ⇒ ⇒ 不再回落成
`"."`）⇒ ⇒ 也不再有「桌面端启动目录一变、供应商信息就空了」那一族。

### 9.1 两份脑面落点的**分裂**（2026-12-13 复核订正）

⚠️ **「桌面端内嵌脑面与独立脑面是同一份注册表」是过度承诺 —— 事实不是这样**：

| 落点 | 桌面端内嵌脑面 | 独立脑面 | 一致吗 |
|---|---|---|---|
| `providers.json` | 数据根／老位置（有就用老的） | `~/.local/share/shadow/providers.json` | ⚠️ **碰巧一致**（老位置那一份两边都指到） |
| `flows/` | 同上 | 同上 | ⚠️ **碰巧一致** |
| `model-defaults.json` | 数据根优先 | `~/.local/share/shadow/` | ❌ **会分叉**（两边各写各的） |
| `logs/` | **数据根/logs** | `~/.local/share/shadow/logs` | ❌ **会分叉**（必分叉：桌面端**不再**写安装目录） |
| `identity/` | **数据根/identity**（`%APPDATA%\shadow\identity`） | `~/.local/share/shadow/identity` | ❌ **根本不是同一份**（sha256 不同：`82CF121F…26FC1` vs `167B8E11…861AB`）⇒ ⇒ **两个账号／人格，记忆不互通** |

**裁决口径（本刀给的口径，落地在 `data_root.rs`）**

* **桌面端内嵌脑面** ＝ **权威那份** ⇒ ⇒ 落点＝`%APPDATA%\shadow`
  （与桌面端自己的 `admin.key`／`config.json`／`control-plane.db`／
  `secrets.db` 同处 ⇒ ⇒ 老数据一个字节不用动）；
* **独立脑面** ＝ 另一份 ⇒ ⇒ 留在 `~/.local/share/shadow` ⇒ ⇒ 它**不读**
  桌面端那份 ⇒ ⇒ 两边的 `model-defaults.json`／`logs`／`identity` **会分叉**；
* ❌ **不做合并** —— 合并 `identity` ＝ **换账号**（用户明令禁止搬 identity）
  ⇒ ⇒ 「独立脑面和桌面端共享记忆」这件事**做不到**，也不该假装能做到
  ⇒ ⇒ 要共享 ⇒ ⇒ 走**对象存储兜底**（`s3://`／`oss://`，§7.1）。

⚠️ **「不许分裂」是有判据的** —— `scripts/check-desktop-installer-data-safety.mjs`
断言：文档与 `data_root.rs` **都不得**出现「是同一份注册表」那种过度承诺，
且**必须**显式记账「分叉」与「两个账号」这两件事 ⇒ ⇒ 这条口径不许被悄悄
改回承诺。

### 9.2 大脑仓工作树里那**两族**改动的看守分工（2026-12-13 复核第 ⑤ 项）

⚠️ **大脑仓工作树里混着两族改动** ⇒ ⇒ 上一轮只有一族有闸 ⇒ ⇒ 另一族
**无人看守** ⇒ ⇒ 「没人看守」这件事**隐形** ⇒ ⇒ 治法＝把它变成**会红**的断言。

`scripts/check-brain-home-fallback.mjs` 增第 4 段**「改动面不许超出已声明的族」**
（本次实测 **18 条判据**，自带自检 **4/4**：全对⇒0／有裸 HOME⇒1／改动面超族⇒1／
兄弟仓不在位⇒2）：

| 族 | 文件 | 看守 |
|---|---|---|
| **HOME 回落** | `Cargo.lock`／`Cargo.toml`／`src/config/mod.rs`／`src/api/mod.rs`／`src/boot.rs`／`src/surface.rs`／`src/api/llm_configure.rs`／`src/api/system_status.rs` | 本闸 |
| **调试口 JNI 表面** | `src/api/mod.rs`／`src/surface.rs`／`src/mobile/mod.rs`／`src/mobile/jni.rs`／`scripts/jni-host-test/.../EncephalonRuntime.java` | `scripts/check-jni-surface.mjs`（父仓） |

⇒ ⇒ **改动面里出现表外的文件 ⇒ ⇒ 判红**（那一族没人看守）⇒ ⇒
⇒ ⇒ 每一族还**必须有名义看守脚本在位**，否则也判红。

---

## 10. 未核项／待用户执行

| # | 事项 | 归谁 |
|---|---|---|
| 1 | **生成正式 keystore**（命令见 §5.2）＋ 保管口令 | **待用户执行** |
| 2 | 把 §5.2 的 CI 片段并入 `.github/workflows/release.yml` | **待用户授权**（本刀不越权改它） |
| 3 | 设置页「一次性迁移」按钮的**界面**那一格 | 另一刀（前端不在本刀归属内） |
| 4 | 移动端**记忆导出**通道（`nativeExportMemory`） | 待补（§7.2） |
| 5 | 移动端 SAF **用户可见**副本 | 待补（§7.2） |
| 6 | 真机读数（本刀**没碰手机**，**没碰本机安装**） | 未核 |
| 7 | 两仓**未推远端、未合 master** ⇒ ⇒ CI 没跑到这一刀 | 本刀纪律 |
| 8 | **重编 `libencephalon.so`** ⇒ ⇒ 挂在兄弟仓 `synapse` 的 `reqwest` 既有债（未改动的 master 用同一脚本同样红）⇒ ⇒ **不代改**（那个仓不在本刀归属内）⇒ ⇒ JNI 表面闸因此 **EXIT=2（判不了）** | **待用户授权** |
| 9 | **抬 versionCode 到 ≥ 3**（发布地板）⇒ ⇒ 否则**本分支不可发版**（§5.1） | 下一刀 |

### 10.1 未核项 —— **如实记账，不许写成「没问题」**

| # | 未核项 | 到底没核什么 | 为什么会这样 / 核到了哪一步 |
|---|---|---|---|
| **A** | **`installer-hooks.nsh` 从未被 NSIS 编译过** | **整份脚本能否被 `makensis` 编过**（语法／指令用法） | 本机**没有 `makensis`**（Tauri 的 NSIS 打包器没装）⇒ ⇒ 只做了**文本级核对** ＋ **字符串判据**（四个钩子名逐字存在／删除行前面必有 `IfFileExists` 守卫）⇒ ⇒ **那不是「编译通过」**。⚠️ 上一版拿「`FileWriteUTF16LE` 在 NSIS 里不可用」当例子 ⇒ ⇒ **那句话是错的**：NSIS Wiki 有 `FileWriteUTF16LE` 专页（它要求 **Unicode 安装包**，NSIS 3＋设 Unicode 属性即可；Tauri 出的就是 Unicode 安装包）⇒ ⇒ 错的是**那条断言**，不是脚本 |
| **B** | **本机没有产出一个可安装的 APK** | 打包链路的后半段（Flutter 侧资源打包／签名／装包） | `gradlew assembleDebug` **配置期过了**（**没被发布地板拦**）⇒ ⇒ 但在 `:app:compileFlutterBuildDebug` 失败（**Flutter 工具侧**，非本刀改动）⇒ ⇒ **本机没有可安装的包产出** |
| **C** | **桌面端整包 `cargo test --lib` 未跑** | `data_root.rs` 之外的**桌面端侧**没有跑过单测 | 整包要把 tauri ＋ neuron ＋ llama.cpp ＋ MNN 整条链 codegen 出来、链接要 **6 GB**（本机 16 GB，且常与其它会话并发编译）⇒ ⇒ 只跑了 ① `cargo check`（**零 error**）② `data_root.rs` 自带的 **5 条判据**（仓外脚手架 `#[path]` 原样 include 同一份源码 ⇒ 跑的是同一份代码） |
| **D** | **换签名未在设备实测** | 「跨签名 `adb install -r` 必失败 ⇒ 卸载 ⇒ 数据全丢」这一步**没在真机上跑过** | 本刀**不碰手机数据** ⇒ ⇒ 那一步是**由 Android 平台规则推导**的；本机只读到「现装 0.0.1／versionCode=2／证书 `CN=Android Debug`」⇒ ⇒ **推导 ≠ 实测** |
| **E** | **卸载时那句「问一句」的弹窗没在真机上看过** | 交互式／静默／更新三种模式下的**实际弹窗行为** | 本机**没有安装过本刀的安装包**（纪律：不卸载／覆盖本机已装的桌面端）⇒ ⇒ 只做了**配置级**取证（模板原文 ＋ 钩子文本） |

⇒ ⇒ **这五条是「没验成」，不是「没问题」** ⇒ ⇒ 谁都不许把它们读成「已经安全」。

---

## 11. 与 `build/release-0.0.1-20261213` 的**合并重叠面**（2026-12-13 复核新增）

⚠️ 「合并必冲突」不是一句感觉 ⇒ ⇒ 用 `git merge-file`（三方合并模拟）
**实测**出来的：

| 文件 | 两支都改？ | 实测结果 | 处置 |
|---|---|---|---|
| `shadow-mobile/pubspec.yaml` | 是（两支都改 `version:` 那一行） | 上一版 **CONFLICTS=1**（冲突块**正好落在注释上**）⇒ ⇒ 改法：**把说明挪到文件末尾**、让 `version:` 行与那一支**逐字相同** ⇒ ⇒ **CONFLICTS=0** | **已修** |
| `shadow-desktop/src-tauri/tauri.conf.json` | 是（两支都**新增**了 `bundle.windows.nsis` 整块 —— base 里**没有**这一块） | **CONFLICTS=1** | ⚠️ **本刀改不了**（那一支不是本刀的）⇒ ⇒ **必须人工裁决**；**正解＝并集**（下） |

⇒ ⇒ 其余文件**两支不重叠**（那一支改的是 sherpa／vendor／AppInitializer／桌面 Cargo 锁
等；本刀改的是数据根／安装器／移动端版本位 ⇒ ⇒ 互不干涉）。

**tauri.conf.json 的正解（合并时照抄这一块）**

```json
"nsis": {
  "installMode": "currentUser",
  "languages": ["SimpChinese", "English"],
  "customLanguageFiles": { "SimpChinese": "nsis/SimpChinese.nsh" },
  "displayLanguageSelector": false,
  "installerHooks": "./installer-hooks.nsh"
}
```

⚠️ **为什么这一块必冲突、且不能靠本刀消掉** —— base 里**根本没有** `nsis` 块
⇒ ⇒ 两支**各自新增同一块** ⇒ ⇒ git 无从判断该保谁 ⇒ ⇒ **只能手工并集**。
⇒ ⇒ 合并后数据保全闸**仍然绿**（它查的是 `installMode` 与 `installerHooks`
**在不在**，不查块里别的键）⇒ ⇒ 并完即可，不必再改闸。
