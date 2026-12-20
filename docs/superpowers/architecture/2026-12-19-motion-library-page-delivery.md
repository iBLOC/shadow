# 动作库管理页（桌面端）—— 交付文档

> 事项：Mirage 实时数字人｜刀：shadow 桌面端「动作库管理页」对接 mirage 侧那一族接口
> 分支：`feat/auto-20261219-59eed53f`（工作树 `C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261219-59eed53f`）
> 基线 commit：`05857ff8`
> 状态：**已改完、未合 master、未推远端**（对外发布与 PR 须用户另行点头）

## 一、结论

桌面端多了一个**独立可达的动作库管理页**：列出／导入／删除／改名／预览五件事都能做，
全部**只调 mirage 那一族接口**——库根、格式解析、限额校验、越界拒绝**一件都不在客户端**。
错误按 mirage 的**三族**分型透出（外加客户端自己那一族），界面**不许**合成一句「导入失败」。

本版是**按订正后的真实契约重写**的：那一族接口**长在 `mirage_embed::Mirage` 实例上**
（不是一个独立的 `MotionLibrary` 类型），字段是 `display_name／origin／installed／fps／key_count／tags`，
错误是 `MotionStoreError` 的三个变体。桌面端那一层**对着真 mirage 编译并跑过运行时契约探针**
（读数见 §五）。

## 二、契约映射表

| mirage 侧（能力提供方） | 桌面端 Rust | 前端（界面那一格） | 说明 |
|---|---|---|---|
| `motion_library_open(Option<&Path>) -> Result<(), MotionStoreError>` | `mirage_motion_library_core::with_library`：**每次动手前重开一次**，且**只传 `None`** | 无（客户端不选库根） | 库根归 mirage 决定（`MIRAGE_MOTION_DIR` → LOCALAPPDATA → HOME → 临时目录） |
| `motion_library_root() -> &Path` | `core::root()` → `MotionLibraryRootDto{root}` | `fetchMotionLibraryRoot()` | 客户端**不许**自己拼路径 |
| `motion_library_list() -> Vec<MotionEntry>` | `core::list()` → `MotionLibraryListDto{entries, builtinError, loadError, root}` | `fetchMotionLibrary()` | 内置在前、用户在后；**两处「静默缺失」一并报出来** |
| `motion_library_register(&Path) -> Result<MotionEntry, MotionStoreError>` | `core::register(&staged)`；`staged` 来自 `stage_import(file_name, bytes)` | `registerMotion(fileName, bytes)` | **拷进库根、源文件不动**；客户端只把字节**原样**暂存成临时文件 |
| `motion_library_delete(&str) -> Result<(), MotionStoreError>` | `core::delete(id)` | `deleteMotion(id)` | 只对**用户条目**开放；内置那六条由 mirage 拒 |
| `motion_library_rename(&str, &str) -> Result<(), MotionStoreError>` | `core::rename(id, display_name)` | `renameMotion(id, displayName)` | 改的是**显示名**，id 是身份不许改 |
| `play_motion_id(&str)`（**既有**，不另开通道） | `Avatar::play_motion_id` → 薄壳命令 `mirage_avatar_play_motion_id` | `playAvatarMotionById(id)` | 预览复用既有通道；**播之前要重开一次库**（见 §三❺） |
| `MotionEntry`：`id／display_name／origin／file_name／path／size_bytes／duration_ms／fps／bone_count／key_count／tags／installed` | `MotionLibraryEntryDto`（**逐字段对齐**） | `MotionEntry` | 界面拿的是**后端那一格**，不自己猜 |
| `MotionStoreError`：`NotInstalled／OutOfScope／Failed` | `MotionLibraryError{kind, message}`（`from_store` **照原样分型**） | `MotionFailureKind` | **分型透出 ＋ 原文一字不改** |

### 错误四族怎么处置（**不许合成一句**）

| kind | 来源 | 界面怎么处置 |
|---|---|---|
| `not_installed` | mirage 说「本来就没有」 | **安静跳过**：不弹红条，只留一句轻回执 ＋ 刷新清单 |
| `out_of_scope` | mirage 说「越界」 | **当安全事件**：界面说「那个路径不在动作库里」＋ 后端原话 |
| `failed` | mirage 说「真失败」 | **原因原文透给用户**（魔数不对／文件太大／索引坏了…） |
| `unavailable` | 桌面端这一格自己不行（接口起不来／暂存写不下去） | 另说，不与上面三族混用 |

## 三、这一刀落了什么

❶ **五件事都落在独立页上**——`src/pages/MotionLibraryPage.tsx` ＋ 路由 `/motion-library`
　＋ **侧栏一格**（由 `agent-surface.json` 生成 ⇒ 清单是唯一事实源）＋ **设置页「数字人」分区**一格。

❷ **核心层与薄壳分家**——**新** `src-tauri/src/mirage_motion_library_core.rs`（**零 Tauri 依赖**
　⇒ 探针能直接 include **这一份**）＋ `mirage_motion_library.rs` 只做「收命令／扔阻塞线程池／回结果」
　⇒ 与数字人那一族（`mirage_avatar_core.rs` ⇄ `mirage_avatar.rs`）**同一口径**。

❸ **错误四族分型透出**（见上表）——「本来就没有」**安静跳过**、「越界」**当安全事件**、
　「真失败」**原因原文**、客户端自己那一族另说 ⇒ ⇒ 界面那一行**不是**一句废话。

❹ **DTO 与 mirage 侧 `MotionEntry` 逐字段对齐**——含 `origin`（builtin｜user）、`installed`、
　`fps`、`key_count`、`tags` ⇒ ⇒ 「文件不在位」那一格**标得出来**（且**预览按钮禁用**——
　预览它必然失败 ⇒ 不许让它看着像一条好动作）。

❺ **库根由 mirage 决定（客户端不许挑路径）**——桌面端只调 `motion_library_open(None)`；
　原先那条**带路径**的 `motion_library_open` 命令**被撤掉** ⇒ ⇒ 界面**没有「换一个库」这一格**。

❻ **导入姿势**——webview 拿不到文件真实路径 ⇒ ⇒ 客户端只把字节**原样**暂存成临时文件，
　把**那个路径**交给 mirage 的 register ⇒ ⇒ **不解魔数／不解轨／不算摘要／不看扩展名**
　⇒ ⇒ 「合不合法」**由 mirage 判**，界面显示的是 **mirage 的原话**。

❼ **预览之前要重开一次库**——库是**磁盘上的账**；数字人那个 mirage 实例起来时读的那份索引
　**已经过时** ⇒ ⇒ 不重开 ⇒ ⇒ 「刚导入的那条」永远播不了 ⇒ ⇒ 播之前 `motion_library_open(None)`
　重读一遍（**只调 mirage 那一族接口**，客户端不自己读索引）。

❽ **两处「静默缺失」报出来**——内置库读不出来（`builtinError`）／索引读不出来（`loadError`）
　⇒ ⇒ mirage 只把原因存着、不报 ⇒ ⇒ 不报出来 ⇒ ⇒ 界面看着像「库里只有用户那几条」
　⇒ ⇒ **静默缺失长得像成功** ⇒ ⇒ 这一格必须报。

❾ **内置那六条的 id 与顺序钉住**——`gaze_sway／nod／talk_emphasis／greet_wave／
　look_around／turn_around`（与 mirage 侧内置动作库**逐条一致**）⇒ ⇒ 判据钉住，不许改。
　⚠️ **2026-12-20 就地订正**：原列 **七条**（多一条 `weight_shift`／「重心转移」）⇒ ⇒
　用户逐字「**重心转移这个动作太奇怪了去掉**」⇒ ⇒ 桌面端动作库那一格已把它摘掉 ⇒ ⇒
　**其余六条的 id 与顺序逐字未动**。

❿ **判据跟着接线长**——`scripts/check-mirage-desktop.mjs` 从 **141 条到 154 条**，
　自检从 **61 条到 67 条**（6 枚新变异演练）⇒ ⇒ 新增的判据把「真实形状／不许自己建库／
　库根不许客户端挑／三族不许揉成一句／核心层零 Tauri／DTO 字段对齐／界面按分型处置／
　预览前要重开库／没有「换一个库」／内置六条顺序」**都钉住**。

## 四、触及文件与区段

### 新增（7）

| 文件 | 区段 |
|---|---|
| `shadow-desktop/src-tauri/src/mirage_motion_library_core.rs` | **整份新文件**：错误四族（`MotionLibraryErrorKind`／`MotionLibraryError`／`from_store`）＋ DTO（`MotionLibraryEntryDto`／`MotionLibraryRootDto`／`MotionLibraryListDto`）＋ `to_dto` ＋ mirage 实例宿主（`Mirage::new` 占位渲染器 ⇒ 零 GPU 代价）＋ `with_library`（**每次动手前重开一次库**）＋ `root／list／register／delete／rename` ＋ `stage_import／drop_staged` ＋ 4 条单测 |
| `shadow-desktop/src-tauri/src/mirage_motion_library.rs` | **整份新文件**：5 条 Tauri 薄壳命令（`motion_library_root／list／register／delete／rename`） |
| `shadow-desktop/src/lib/motionLibrary.ts` | **整份新文件**：类型（`MotionEntry／MotionLibraryList／MotionLibraryRoot／MotionFailureKind`）＋ `toMotionLibraryFailure` ＋ 5 扇门 ＋ `readFileBytes` ＋ `BUILTIN_MOTION_IDS` |
| `shadow-desktop/src/pages/MotionLibraryPage.tsx` | **整份新文件**：独立页（列出／导入／删除确认／改名／预览台 ＋ 空态／加载／错误／文件不在位标记） |
| `shadow-desktop/src/lib/__tests__/motionLibrary.test.ts` | **整份新文件**：9 条判据 |
| `shadow-desktop/src/pages/__tests__/MotionLibraryPage.test.tsx` | **整份新文件**：10 条判据 |
| `docs/superpowers/architecture/2026-12-19-motion-library-page-delivery.md` | 本文档 |

### 改动（桌面端）

| 文件 | 区段 |
|---|---|
| `shadow-desktop/src-tauri/src/mirage_avatar_core.rs` | ❶ `Avatar::play_motion_id`：**播之前 `motion_library_open(None)` 重开一次库** ❷ `use` 行：`Path` 与 `motion_store::{MotionEntry, MotionStoreError}` **撤回**（那两行归新的核心层文件，本文件用不到） |
| `shadow-desktop/src-tauri/src/mirage_avatar.rs` | 薄壳命令 `mirage_avatar_play_motion_id`（预览那条通道） |
| `shadow-desktop/src-tauri/src/lib.rs` | ❶ `mod mirage_motion_library_core;` ❷ `generate_handler!`：**注册 5 条**（撤掉带路径的 `motion_library_open`） |
| `shadow-desktop/src/App.tsx` | 路由 `/motion-library` |
| `shadow-desktop/src/pages/SettingsPage.tsx` | 设置页「数字人」分区 ＋ 入口按钮 |
| `shadow-desktop/src/lib/mirageAvatar.ts` | `playAvatarMotionById(id)` |
| `shadow-desktop/src/i18n/zh-CN.json` ＋ `en-US.json` | `motionLibrary` **37 键**（新增错误四族各一句 ＋ `missingFile／fps／keys`）＋ `surface.motionLibrary` ＋ `settings.section.digitalHuman` ＋ `settings.digitalHuman` 4 键 |
| `shadow-desktop/src/navigation/nav.g.ts` | **生成物**（`node scripts/gen_nav.mjs` 重生成） |
| `shadow-desktop/AGENTS.md` | 台账条目（占 U+3C64）—— 本刀那条**按订正后的真实契约重写** |

### 改动（父仓 / 移动端）

| 文件 | 区段 |
|---|---|
| `agent-surface.json` | 登记 `motion-library` 能力（form: desktop=page／mobile=none，icon `activity`，canonical `/motion-library`）＋ 桌面侧栏 capability 段一格 |
| `shadow-mobile/lib/l10n/app_zh.arb` ＋ `app_en.arb` | `surfaceMotionLibrary` |
| `shadow-mobile/lib/generated/l10n/app_localizations*.dart` | **生成物**（`flutter gen-l10n`，工具链逐字节复现既有生成物已验） |
| `shadow-mobile/lib/navigation/nav.g.dart` | **生成物** |
| `scripts/check-mirage-desktop.mjs` | ❿ 族改钉**真实契约**（141 → **154** 条）＋ 自检（61 → **67** 条）＋ 6 枚新变异演练 ＋ `FILES` 加 `motionRustCore` |

### **没碰**的

未改任何版本号｜未增删任何端点｜未删任何闸｜未改弱任何既有闸（❿ 族**只加**判据）
｜未碰 neuron｜未碰脑仓｜未碰移动端**代码**（只补两条 ARB 文案 ＋ 生成物）
｜未碰主检出的在飞面（5 个未跟踪文件一件未动）｜**未合 master、未推远端**。

## 五、分级读数

| 级 | 手段 | 读数 |
|---|---|---|
| **判据级** | `node scripts/check-mirage-desktop.mjs` | **154 条判据 0 条不成立**（141 → 154）；`--self-test` **67/67**（61 → 67） |
| **判据级** | 前端判据 | `motionLibrary.test.ts` 9 条 ＋ `MotionLibraryPage.test.tsx` 10 条 ⇒ **19/19 绿** |
| **类型级** | `pnpm exec tsc -b` | **EXIT=0** |
| **承载级（形状校验）** | 独立 crate ①：**真 mirage-core ＋ 真 mirage-embed**（不开 vrm ⇒ 零 Bevy）＋ 桌面端核心层**逐字节副本**（sha256 一致 `E710A2D8…ADF`） | **编过**（25.66 s）＋ 核心层自带单测 **4/4 绿** ＋ **运行时契约探针 11 项全绿** |
| **承载级（形状校验）** | 独立 crate ②：**再加真 tauri 2.11.2**（default-features=false）＋ 薄壳**逐字节副本**（sha256 一致） | **编过**（1m53s，EXIT=0） |
| **既有全量测试面** | 本刀工作树 vs 基线（`05857ff8` 另起隔离工作树**同跑**同一条命令） | 本刀 **6 文件红／21 用例红／2259 通过／24 errors**（281 文件）｜基线 **6 文件红／22 用例红／2239 通过／25 errors**（279 文件）⇒ ⇒ 红的是**同一族并发抖动**（settings-persistence／conversation-lifecycle／ConversationPageAgui／ConversationPageTokenStats／lanDiscoveryRemoved ＋ 两边各一个不同的文件）⇒ ⇒ 各自单跑**全绿**（WorkflowStudioPage 24/24、SettingsShortcutsSection 7/7）⇒ ⇒ 本刀**新增两个文件／19 条用例全绿**（全量跑里也不红）⇒ ⇒ **零新增确定性红** |
| **闸批** | 能力清单闸／l10n 同步闸／i18n 键位闸／撞号闸／可读性闸／断言纪律闸／替换泄漏闸／环境竞争闸 | 全 **EXIT=0**（能力清单：阻断 0、提示 2 ＝ 与改前同数；i18n 1395/1395；撞号闸提交树面 **1192 条条目**零违规；可读性闸三面 6/6） |
| **闸批** | 替换字符闸 | **EXIT=1 ＝ 3 处存量债**（`AGENTS.md` 两处 ＋ `lan_shared/client.rs` 一处，**与基线同处同哈希** ⇒ **本条零命中**） |
| **闸批** | 取号闸 `--verify U+3C64`（落笔后） | **字形 8 ／ 码位串 8 ＝ 自己占自己**（工作树／索引／提交树三面 ＋ 家族扫面里的那份副本，各 2/2）｜负控 U+3CC8 ⇒ 字形 28 ／ 串 58 ✔（扫描器**不是恒零的假读数**） |
| **真编译级（整仓）** | 桌面端整仓 `cargo check` | **未取到** —— 两个原因：① mirage **主检出**还没有 `motion_library_*`（那一刀还在工作树里 ⇒ 整仓必然编不过，**这不是写错了，是等对家**）；② 本机 `llama-cpp-sys` 的 CMake/MSBuild 试编译炸了（MSB6003，长路径下通配展开失效） |
| **真机级** | 出包／装机／真跑 | **未测到**（没出包、没装机） |
| **真 CI 级** | 推远端后的 CI | **未跑**（未推远端） |

### 运行时契约探针（在真 mirage 上真跑，11 项全绿）

1. 库根**由 mirage 决定**（探针用 `MIRAGE_MOTION_DIR` 指到临时目录 ⇒ **不碰用户真目录**）；
2. 内置六条的 id 与顺序**逐条对齐**（`gaze_sway…turn_around`），且来源＝builtin、没有文件名与路径、在位；
3. **导入**成功（真文件）⇒ ⇒ 来源＝user、文件名 `<id>.mirage-motion`、**源文件仍在原处**（mirage 拷进库根，不动源文件）；
4. 清单变七＋一，用户条目**在后**；
5. **改名**只动显示名（id 不变）；
6. **删除**后回到六条；
7. 内置动作不许删 ⇒ ⇒ `failed` ＋「greet_wave 是内置动作 —— 内置那 6 条不许删／改名」；
8. 没装的那一条 ⇒ ⇒ `not_installed` ＋「动作库里没有 u_never_installed」；
9. 坏文件 ⇒ ⇒ `failed` ＋ 原话「不是能导入的动作：魔数不对（读到 "not "，要的是 "MGMO"）」；
10. DTO 序列化字段与界面那一格对齐（`displayName／origin／fileName／sizeBytes／durationMs／fps／boneCount／keyCount／tags／installed`）；
11. 错误 `kind` 词形透出（`unavailable` 等四个）。

## 六、遗留缺口（**明说**）

❶ **整仓真编译要等 mirage 侧那一刀落进主检出**（`C:\Projects\iBLOC\mirage`）
　⇒ ⇒ 桌面端的 path 依赖**不用改**（仍指主检出）⇒ ⇒ 只需在那棵构建树上跑一次 `cargo check`。

❷ **预览的「真播放」那一格没量**——探针证的是「库那一族接口的行为」，
　**没证**「数字人真的把用户动作播出来」⇒ ⇒ 那要真渲染器 ＋ 真机 ⇒ ⇒ 真机级仍空。

❸ **移动端那一族没接**——移动端走 C ABI／JNI（mirage 侧另有 C ABI 出口）⇒ ⇒ 桌面端这一页
　在移动端**没有对应**（能力清单里 form 写 none ＋ 理由）⇒ ⇒ 移动端只补了两条 ARB 文案 ＋ 生成物。

❹ **「拖文件进窗口」那种导入姿势没有**——仓内刻意没接 dialog/fs 插件 ⇒ ⇒ 导入走
　`<input type="file">` ＋ 字节搬运。

❺ **客户端暂存那一份落在系统临时目录**⇒ ⇒ 成功与失败都清 ⇒ ⇒ **若 mirage 侧把 register 改成
　「原地登记」（不复制），`drop_staged` 那一行要删**（本文件与交付文档都记着）。

❻ **`MotionStore::open` 会建目录**⇒ ⇒ 桌面端每次动手前重开一次库 ⇒ ⇒ 本机第一次用会在
　`%LOCALAPPDATA%\mirage\motions` 落一个目录（**mirage 那一族的事**，客户端没拼路径）。

❼ **真 CI 未跑**（未推远端）｜**真机级未测到**（未出包、未装机）。

## 七、怎么验证（分级验证阶梯）

1. **判据自检**（秒级）——`node scripts/check-mirage-desktop.mjs` ⇒ ⇒ 154 条 0 条不成立；
   `--self-test` ⇒ ⇒ 67/67。
2. **前端判据**（十几秒）——`cd shadow-desktop && pnpm exec vitest run src/lib/__tests__/motionLibrary.test.ts src/pages/__tests__/MotionLibraryPage.test.tsx`
   ⇒ ⇒ 19/19 绿；`pnpm exec tsc -b` ⇒ ⇒ EXIT=0。
3. **承载级（真 mirage）**（几分钟）——两个隔离 crate（**不落仓内**）：核心层逐字节副本 ＋ **真** mirage
   ⇒ ⇒ 编译 ＋ 4 条单测 ＋ 运行时契约探针；薄壳逐字节副本 ＋ **真** tauri ＋ **真** mirage ⇒ ⇒ 编译。
   ⚠️ 这一级**验的是「桌面端这一份代码对着真 mirage 成立」**，**不**等于整仓编过。
4. **真编译级（整仓）**——**等 mirage 侧那一刀落进主检出**之后，在那棵构建树上跑一次桌面端 `cargo check`。
5. **真机级**——出包、装机、真跑那一页（列出／导入／删／改名／预览五件事各点一遍）。
6. **真 CI 级**——推远端之后。

## 八、合线说明

- 分支：`feat/auto-20261219-59eed53f`（基于 `05857ff8`）
- 四笔提交（**可合**）：
  | 提交 | 内容 |
  |---|---|
  | `0fb43bae` | feat(desktop)：动作库管理页对接 mirage 真实契约（25 个文件 ＋2651 行） |
  | `7dd5b868` | docs(ledger)：台账条目按订正后的真实契约重写 ＋ 落笔后读数 |
  | `aba85494` | docs(delivery)：本交付文档 ＋ 全量测试面对照 ＋ 闸批读数 |
  | （本笔） | docs：交付文档与台账的收尾补注（提交清单 ＋ 过程产物清理口径） |
- **未合 master、未推远端、未建 PR**（对外发布与 PR ⇒ 须用户另行点头）
- 本仓主检出那 5 个未跟踪文件**一件未碰**
- 过程产物已按可恢复方式清走（回收站）：两个形状校验 crate ＋ 临时构建目录 ＋ A/B 对照用的基线工作树
  ⇒ ⇒ **可恢复**（不是永久删除）；工作树里留了一个 `node_modules` junction（gitignore 内），
  便于你直接跑判据
