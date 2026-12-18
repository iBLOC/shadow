# 移动端「陪伴模式打开视频」—— 根因、改动、读数、未测格子

> 日期 2026-12-18 ｜ 派单：「昨天我测试移动端在陪伴模式打开视频这个工作流好像无法正常工作」（用户测的是 **2026-12-17**）
> 工作树 `C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261218-4878cca0` ｜ 分支 `feat/auto-20261218-4878cca0` ｜ 基线 master `2efc093f`
> 本刀提交 **`6c767f04`**（9 文件 ＋386／−10）｜ **已合 master（`031081df`／`0d62cbb6`／返工合并 `96c0c030`）、已推远端（远端 `origin/master` 已含本刀）**｜**主检出的在飞面一个字没动**

## 0. 结论（先说结论）

1. **用户说的「打开视频」＝陪伴条上那枚「视频对话」**（`shadow-mobile/lib/widgets/chat/long_conversation_bar.dart:330` → `conversationModeProvider.toggleCamera()`），**不是**「录一段视频」⇒ ⇒ 断点在那**一格**。
2. **三个断点，全部在代码里、可复现**：
   - **关掉视频时不还相机** ⇒ 手机上那颗相机一直被自己占着（界面说关了，其实还开着）
   - **退出陪伴模式那一段从来没跑过** ⇒ 相机还是不还
   - **界面那一格从不跟帧走** ⇒ 陪伴模式里「采集中」永不出现、恒为「摄像头就绪」⇒ ⇒ **大脑看不看得见，界面不知道**
3. **本刀修了这三处**，真机（Fold 5）读数：修后**四格全绿**；**基线（正式包 master 0.0.1）在同一台机、同一会话三格当场复现**。
4. **正式包已补齐**（用户 2026-12-18 16:3x 授权后做的）：**正式签名 release 包**已**覆盖安装**到 Fold 5 —— 证书 SHA-256 `5581851b…89fb9f` ＝ 与设备上那个包**同一把钥匙**（⇒ 不必卸载）｜`firstInstallTime` **逐字未变（10:00:11）** ⇒ ⇒ **用户数据一颗没动** ｜ 正式包上**四格读数全绿**（开档＝「采集中...」／关档＝`DISCONNECT`＋`[]`／开内建相机＝先还后拿／退出陪伴＝`DISCONNECT`＋`[]`）⇒ ⇒ **用户手机上那个包已经带上本刀的修复**。
5. **本刀已合 master 并推上远端** —— 合并提交 **`031081df`**（双亲 `140257cc`＋`0176102b`，祖先链**含本刀修复 `6c767f04`**）→ 本刀再把它推到 master **`0d62cbb6`**（双亲 `e8909d20`＋`020cc318`；`git merge-tree --write-tree` **EXIT=0 零冲突**）⇒ ⇒ 远端 `origin/master` **已含本刀**（`0d62cbb6` 是它的祖先，`merge-base --is-ancestor` EXIT=0；**此后又前进到 `336b52b6`**）⇒ ⇒ **这一刀已经在真 CI 上跑过**（13 道红的逐条归因见 §4「CI 级」）｜**返工那一刀（2026-12-18 晚）**：交付报告与台账的 9 条缺陷修完后，由合并提交 **`96c0c030`**（双亲 `01f219ed`＋`7be20b0f`）再进 master 并推上远端 ⇒ ⇒ 推后**独立读回**：远端 master ＝ **`336b52b6`**（合并提交，双亲 `96c0c030`＋`893c8222`；而 `96c0c030` 的双亲是 `01f219ed`＋`7be20b0f`）⇒ ⇒ 两个文件与本地**逐字节一致**（sha256 相等、U+FFFD 计数 0）｜⚠️ 本轮补读数那一笔落地后远端**会再前进一笔**（最终 sha 见交回回执；这一格只记「已合已推 ＋ 双亲链」这个事实）｜**那一轮 CI 实跑**：替换字符闸 **检出 37／共 89／基线登记 34／未登记 3 处** ＝ 与基线 `140257cc` **逐字相同** ⇒ ⇒ 本刀那份报告**不再被点名**。
6. **过程中撞到的一个硬伤**：本机 `flutter build --no-pub` 会**跳过插件注册表生成** ⇒ ⇒ 那个测试包里**所有 Flutter 插件都是死的**（相机、权限全无）⇒ ⇒ 「点了没反应」的第一嫌疑不是产品，是**那个包能不能跑**。治法与差分自检见 §7。

## 1. 六条候选入口逐条判定

| # | 入口 | 落点（文件:行） | 陪伴模式下通/不通 | 依据 |
|---|---|---|---|---|
| 1 | **陪伴条上的「视频对话」**（开摄像头出流） | `lib/widgets/chat/long_conversation_bar.dart:330`（IconButton）→ `_onToggleVideo:133` → `lib/providers/conversation_mode_provider.dart:397` `toggleCamera()` | **本刀修前：不通过（本刀主线断点）**；**修后：通** | 真机：开档⇒`CONNECT device 1`＋界面「采集中...」；关档⇒`DISCONNECT`＋`Active Camera Clients` 回到 `[]`；基线同一动作**不还** |
| 2 | **应用内相机录一段视频** | `lib/widgets/chat/in_app_camera_view.dart`（`InAppCameraView`）／`lib/services/in_app_camera_service.dart`（`PluginInAppCameraDriver.open({needAudio})`，只申请 `Permission.camera`、不申请麦克风）；入口在 `lib/widgets/chat/unified_input_bar.dart:701`（轻触拍照／**长按录像**）＋ `lib/screens/chat_screen.dart:337`（**调用点**）；**录像链路本身是存在的**：`lib/services/in_app_camera_service.dart:127`（`open({useFrontCamera, needAudio})`）／`:195`（`_initController({required bool needAudio})`）／`:200`（`enableAudio: needAudio`） | **陪伴模式下不可达**（链路在代码里**存在**，但那条输入条被陪伴模式替换掉了） | ＋菜单（`lib/widgets/chat/chat_input_attachments.dart`）只有 **相册／文件／拍照**（真机 dump 逐字：`相册`／`文件`／`拍照`）；录像入口只在**打字输入条**的📷**长按**上，而**陪伴模式替换掉了那条输入条**（`lib/widgets/chat/local_chat_view.dart:820` 换成 `LongConversationBar`）⇒ ⇒ 落点清晰，**不硬造修复**（不是「没做」，是「那条路在陪伴模式下走不到」） |
| 3 | **播放聊天里的视频** | `lib/widgets/chat/media_preview.dart`（`VideoPreviewTile:452`／`VideoPreviewPage:560`／`openVideoPreview:429`） | 与陪伴模式**无关**（文字聊天路径） | 静态定位；**本刀未在陪伴模式复测** ⇒ 记「未测」 |
| 4 | **抽帧送视觉** | `lib/services/video_frame_collector.dart`（`openFront:317`／`releaseCamera:521`／`stopCapturing:410`／`grabFrameBytes` 串行队列 `_grabTail`）→ `lib/multimodal/multimodal_input_manager.dart:75/81/85`（`importCapturedFile` → `captured_videos`） | **通** | 真机「采集中...」只有**帧真的到了大脑**才出现 ⇒ ⇒ 抽帧＋推帧这条链路**通** |
| 5 | **陪伴模式视觉流（宿主推帧那一档）** | `lib/services/visual_snapshot_pusher.dart`（1 Hz）／`lib/services/visual_snapshot_capture.dart`／`lib/providers/visual_task_monitor_provider.dart`（后摄 `holder: CameraHolder.monitor`，会顶掉聊天那一档） | 修前**「通但状态说假话」**；修后**通且状态跟帧走** | `VideoState.streaming` 修前只由**死掉的 WS VAD 腿**写 ⇒ 陪伴模式里永不出现 |
| 6 | **实时预览**（`CameraPreviewWrapper`） | `lib/widgets/chat/camera_preview.dart`；只在 `lib/widgets/chat/local_chat_view.dart:286`（`if (isConversationMode && convState.videoState != VideoState.off)`）出现 | **通**（修后） | 真机预览面板出现／撤掉，符合 `videoState` |

> 附：台账侧的旁证 —— `shadow-mobile/AGENTS.md` 㭳（12-17，「陪伴模式显示 vad 开启但收不到回应」＝PCM 回调被别人摘掉）与 㭻（12-17，「这是一辆什么车？→ no frame yet」＝宿主推帧那一格从来没有帧）都指向**陪伴模式这一族**，但那两条修的是**麦克风**与**取帧时序**，**不是本刀的「视频对话」入口**。

## 2. 根因（到文件:行）

### 断点一：关档不还相机（最重的一处）

- `lib/providers/conversation_mode_provider.dart:397` `toggleCamera()` 的关档分支**只停推帧**，**没有** `releaseCamera(...)` ⇒ ⇒ 手机上那颗相机**一直被自己占着**。
- 真机读数（基线正式包）：界面已经写「关闭」，`dumpsys media.camera` 的 `Active Camera Clients` 里**仍然**是 `com.ibloc.shadow`。
- 三个后果：❶ 用户以为摄像头关了、**其实还开着**（那一格说假话）｜❷ 推帧停了但**相机还开着**（白耗电）｜❸ 下一个要用相机的人（内建相机）会把它**顶掉** —— 平台层只允许**一颗**相机（真机 `Open count: 1 (Max allowed: 1)`）⇒ ⇒ 前一颗被**直接关掉** ⇒ ⇒ **视频对话静默死掉**（界面还写着「摄像头就绪」）⇒ ⇒ **失败长得像成功**。

### 断点二：退出陪伴模式那一段从来没跑过

- `lib/providers/conversation_mode_provider.dart:321` `startMessageMode()` 判的是 `videoState == VideoState.streaming`，
- 而**那个态在陪伴模式里永远不出现**（推流那一格挂在**死掉的** WS VAD 腿上 —— 大脑压根没有 `/api/sessions/{id}/audio` 那条路由）⇒ ⇒ 这一段**从来没跑过** ⇒ ⇒ 退出陪伴时**相机一直没还**。

### 断点三：界面那一格从不跟帧走

- `VideoState.streaming` 修前只由死腿写 ⇒ ⇒ 陪伴模式里界面**恒为「摄像头就绪」**、**永不出现「采集中」** ⇒ ⇒ 「大脑看不看得见」界面**不知道** ⇒ ⇒ 失败长得像成功。
- 而**推帧器是唯一知道「帧到没到大脑」的那一档**（`lib/services/visual_snapshot_pusher.dart`）⇒ ⇒ 真相在那儿，界面没接。

### 断点四：相机独占 ⇒ 内建相机把视频对话顶掉

- `lib/screens/chat_screen.dart:337`（**调用点**：`onCaptureVideo: () => _openInAppCamera(InAppCameraMode.video)`）／方法本体在 **`lib/screens/chat_screen.dart:367`** `_openInAppCamera()` —— 它**不先关视频对话** ⇒ ⇒ 开内建相机时平台层直接 `now DETACHED for camera` 把前一颗**静默关掉** ⇒ ⇒ 视频对话死掉而界面毫无异样。

## 3. 改动清单（提交 `6c767f04`，9 文件 ＋386／−10）

| 文件 | 改了什么 |
|---|---|
| `lib/providers/conversation_mode_provider.dart` | **新** `closeVideoConversation()`（停推帧 → 停采集 → **`releaseCamera(holder: CameraHolder.chat)` 还相机**）｜`toggleCamera` 关档／`startMessageMode`／`dispose` **三条路都走它**｜**新** `_onFrameDelivered`／`_onFrameFailed`（成功 ⇒ `VideoState.streaming`；失败 ⇒ 说真话并带原因）｜`restoreCameraIfNeeded` 由 `== off` 改判 `!= off`（否则「采集中」时前置要不回来）｜`_disposed` 守卫（收摊后不许再改态）｜`startMessageMode` 的判据由 `== streaming` 改 `!= off` |
| `lib/services/visual_snapshot_pusher.dart` | **新** `onDelivered`／`onFailed` 两声 —— 推帧器是唯一知道帧到没到大脑的那一档 |
| `lib/screens/chat_screen.dart` | `_openInAppCamera` 改 async：**开内建相机前先 `closeVideoConversation()`**（相机独占 ⇒ 先真的关掉，不让平台层静默顶掉） |
| `lib/l10n/app_zh.arb` / `app_en.arb` ＋ `lib/generated/l10n/*` | **新 1 键** `cameraFrameNotDelivered`（zh「摄像头画面没送到大脑」／en「Camera frames are not reaching the brain」）｜`flutter gen-l10n` EXIT=0 |
| `test/unit/companion_video_conversation_test.dart` | **新判据 7 条** |
| `shadow-mobile/AGENTS.md` | 台账条目（U+3B83） |

未改任何版本号｜未改 API 契约（端点集合一字未增）｜未删任何闸｜未改任何闸｜未动别的会话在飞的改动。

## 4. 实跑读数（分级，标明归属）

### 判据级（主机）✔

- 新判据 `test/unit/companion_video_conversation_test.dart` ⇒ ⇒ **7/7 绿**（EXIT=0）
- 存量 `flutter test --no-pub test/unit` ⇒ ⇒ **1349 过／15 跳／0 红**（EXIT=0）
- 存量 `flutter test --no-pub test/widget` ⇒ ⇒ **591 过／1 跳／0 红**（EXIT=0）

### 负控（尺子有牙）✔

- 变异①：摘掉 `releaseCamera(holder: CameraHolder.chat)` ⇒ ⇒ **❶❷❼ 红**（EXIT=1）
- 变异②：摘掉 `onDelivered` 接线 ⇒ ⇒ **❸ 红**（Expected streaming／Actual on）
- **基线演练（实际做过的形状）**：把 `conversation_mode_provider.dart` 与 `chat_screen.dart` **那一组**逐字换回 `HEAD`（**保留**修后的 `visual_snapshot_pusher.dart`）⇒ ⇒ 新判据 **6 条红**（❶❷❸❹❻❼），**只有 ❺ 绿** ⇒ ⇒ **基线确实坏、判据确实有牙**
  - ⚠️ **为什么不能三个文件一起换回**：修前的 `visual_snapshot_pusher.dart` **没有** `onDelivered`／`onFailed`（`git show 2efc093f:shadow-mobile/lib/services/visual_snapshot_pusher.dart` 逐字可查：零命中）⇒ ⇒ 三个文件一起换回会让 **❺ 所在用例编译失败**（❺ 测的就是推帧器那两声）⇒ ⇒ 「三个文件一起换回」这个形状**当时没有做成** ⇒ ⇒ **原负控现场无留存**。
  - ⚠️ **换回用的备份不是基线副本**：演练时先把修后文件备份成 `baseline-}*.dart`（sha256 `5CE97183…`）⇒ ⇒ 经 sha256 比对与**修后**文件**逐字节相同** ⇒ ⇒ 那是**还原用备份**，**不是**基线副本 ⇒ ⇒ 事后**无法**用它复原出基线副本 ⇒ ⇒ 这一格的读数**不可复核**，只作过程留痕（基线 blob 仍可从 `git show 2efc093f:…` 逐字查）。
- 每次演练完**按字节还原**（sha256 逐字相同），**不用** `git restore`／`git checkout-index`（恢复类动作＝销毁在飞内容 ⇒ 未经同意不许做）

### 编译级 ✔

- `flutter analyze --no-pub`：**本刀 101 issues ／ 基线 101 issues** ⇒ ⇒ 逐条 diff 只差一条**既存** info 的行号（`prefer_initializing_formals` 140→144）⇒ ⇒ **零新增**

### 闸级 ✔

| 闸 | 读数 |
|---|---|
| `check-i18n-key-completeness` | **EXIT=0**（1371/1371，0 问题） |
| `check-mobile-a11y-contract` | EXIT=0 |
| `check-mobile-test-assertions` | EXIT=0 |
| `check-client-tools` | EXIT=0（移动端 30 工具） |
| `check-android-release-registrant` | **EXIT=0**（注册 **23** 个／dev 依赖 **8** 个／**dev 插件 0** 个）—— 注册表**已生成**（照 Flutter 工具模板自生成，sha256 `26B14EE7…`）⇒ ⇒ 这一格从「判不了」变成**真判绿** |
| `check-gate-discipline` | **EXIT=1，58 条违规＋1 存量债** —— 本刀**未加闸、未改 workflows** ⇒ ⇒ 结构上**零新增**；**返工后复跑仍 58＋1 ⇒ ⇒ 与落笔时同数**（违规全部落在**别的**闸上：`neuron-android-report`／`memory-reset-surface`／`neuron-accel-chain` 等） |
| `check-ledger-codepoints`（撞号闸） | **EXIT=0**（**合并后 master 面**实跑：三面零违规，各 **1175** 条条目；48 条既存撞号 ＋ 234 处歧义引用 ＝ 基线那笔债） |
| `check-ledger-readability` | **EXIT=0**（**合并后 master 面**实跑：三面各 6/6） |
| `check-ledger-codepoint-take --verify U+3B83` | 落笔前 **0／0（CLEAN）** ⇒ 落笔当时 字形 **4** ／ 串 **10** ⇒ **已被本条占用**；**返工后复跑** 字形 **10** ／ 串 **29**（副本面变多：工作树／索引／提交树 ＋ 两份隔离副本各一份）⇒ ⇒ **命中全部是本条自己** ⇒ ⇒ **自占，不是新占用**｜负控 U+3C9B 字形 **41** ／ 串 **33** ⇒ ⇒ 扫描器**不是恒零的假读数** ✔ |
| `check-replacement-chars`（替换字符闸） | **EXIT=1**（检出 **38** 处／共 **92** 个／基线登记 **34** 处／**未登记 4 处**）—— ⚠️ **返工前那 4 处里有 1 处就是本报告文件自己的 3 个 U+FFFD**（`桌` 后面跟 3 个 U+FFFD 再接 `端`）⇒ ⇒ **本刀已把那 3 个坏字符去掉** ⇒ ⇒ 返工后**回到基线 3 处**（父仓 `AGENTS.md` 两处 ＋ `shadow-desktop/src-tauri/src/lan_shared/client.rs` 一处）⇒ ⇒ **本刀这一格从 4 回到基线 3**；**远端 CI 那一轮已复核**：`96c0c030` 上读数＝检出 **37** ／ 共 **89** ／ 基线登记 **34** ／ **未登记 3 处**（＝ 基线逐字相同，本报告文件**不再被点名**） |

### 产物级 ✔

- debug 变体 APK：**262,698,045 B**／mtime 2026-12-18 14:32:51／sha256 `0836233A83BBCD271F8785C6277F62839C01B74D675752E4E5BC62D344D1B405`
- 产物自检：dex 内 `io/flutter/plugins/GeneratedPluginRegistrant` **命中 classes20.dex**（插件注册表这一格已在包里）
- debug 变体装机 `adb install -r -d` ⇒ ⇒ **Success** ⇒ ⇒ 那一刻**正式包 `com.ibloc.shadow` 一个字没动**（`lastUpdateTime` 仍 2026-12-18 13:02:58，`firstInstallTime` 10:00:11）

**正式签名 release 包 —— A 组（本报告采信的**唯一**正式包读数）✔**

> **A 组 ＝ 构建自合并提交 `031081df` 的那一支**（`031081df` 的祖先链**含本刀修复 `6c767f04`**）｜**原始 dumpsys 留存于仓内** `captures/companion-video-formal-20261218/`（全量 **937,598 B** ＋ 事件摘录 ＋ 装后 `dumpsys package` ＋ 4 张 PNG）⇒ ⇒ **可复核**。

| 项 | 读数 |
|---|---|
| 产物 | `build/app/outputs/flutter-apk/app-release.apk`＝**172,211,833 B**／sha256 `D4FEE88D3213FB3B52C7619CECA272C84B13C968A02A7C4E3863BB17B27609B8`／mtime 2026-12-18 **16:00:42**／构建来源 commit **`031081df`** |
| 构建命令 | `flutter build apk --release --target-platform android-arm64 --no-pub`（`--no-pub` ⇒ ⇒ 插件注册表**必须手放**，见 §7） |
| 签名 | APK Signature Scheme **v2**；`CN=shadow release, OU=Shadow Client, O=iBLOC, L=Shanghai, ST=Shanghai, C=CN`；证书 SHA-256 `5581851b0f7ca87129fb3f6029474041635d58ceb0c543c45e59291af789fb9f` ＝ 与设备上那个包**同一把钥匙** ⇒ ⇒ **覆盖安装不必卸载**（卸载＝记忆/身份/密钥全丢） |
| 版本位 | `aapt2 dump badging` ⇒ ⇒ `name='com.ibloc.shadow' versionCode='1' versionName='0.0.1'`／`native-code: 'arm64-v8a'` ⇒ ⇒ **版本位一字未动**（家族那一刀统一，本刀不碰） |
| R8 后自检 | 产物内 **1 个 dex**（`classes.dex` ＝ **5,226,752 B**；注册表缺失时会掉到 2,657,304 B）逐字节扫 ⇒ ⇒ **命中** `io/flutter/plugins/GeneratedPluginRegistrant`｜`lib/arm64-v8a/libencephalon.so` **387,389,688 B** 在包内（sha256 `6CB85E1E…` ＝ 期望值） |
| 装机 | `adb install -r -d` ⇒ ⇒ **Success**｜`lastUpdateTime` → 2026-12-18 **16:02:00**｜**`firstInstallTime` 仍 2026-12-18 10:00:11（逐字未变 ⇒ 数据保全）**｜`signatures` 仍 `[254d44e9]`（**没换签名**） |
| 四格真机读数 | 2026-12-18 **16:03:35–16:05:52**（PID **22675**）—— 逐格读数见下面「正式包级」一节 |

> **B 组（我在 16:48:05 出的那一支）＝ 过程留痕，**不作证据**** —— 产物 **172,207,545 B**（164.2 MB）／sha256 `C5B18F72B3D7118DF1E116241F39B77E7ACA34DF420C5774726A5B112678DBEF`／mtime 2026-12-18 16:48:05／构建 **412.5 s**；装机 `adb install -r -d` ⇒ ⇒ **Success**、`lastUpdateTime` → **16:49:09**、**`firstInstallTime` 仍 10:00:11**（数据同样一颗没动）｜四格读数在 **16:54–16:55**（PID 1982）｜⚠️ **该组读数无原始 dumpsys 留存**（本机 scratch 里的 `cameradump.txt` 只覆盖 13:53–14:38，**不含** 16:54–16:55 那段）⇒ ⇒ **不作证据**，只作为「那一格当时确实跑过」的留痕。

### 真机级 ✔（Fold 5 / SM-F946U / Android 15 / 1080×1920 / dpr 2.625）

脑起来了：`✅ Encephalon .so loaded successfully` ／ `✅ Encephalon started on port 34293` ／ `✅ model routing set`

| 格 | 读数 |
|---|---|
| 开档 | camera service 事件 `CONNECT device 1 client for package com.ibloc.shadow.devicetest`（HAL `device 1` ＝ cost 51／Facing **Front**＝前置）＋ 界面翻成「**采集中...**」（只有帧真到了大脑才出现 ⇒ ⇒ **推帧通路通**） |
| 关档 | `DISCONNECT device 1` ＋ `Active Camera Clients` **回到 `[]`** ⇒ ⇒ **相机真还了** |
| 开内建相机（＋→拍照） | 事件顺序 `DISCONNECT device 1` → `CONNECT device 0` ⇒ ⇒ **先还后拿、干净交接**；**没有**平台层那条 `now DETACHED for camera` |
| 退出陪伴模式 | `DISCONNECT device 1` ＋ `Active Camera Clients` **回到 `[]`** ⇒ ⇒ **相机真还了** |

### 基线对照级 ✔（同一台机 · **旧正式包 master 0.0.1** · 不含本刀修复 · 读数**同源于仓内 dumpsys**）

基线那一格用的是**同一台机 camera service 的历史事件日志**（旧正式包 PID 18678 那几行）—— **不是**同一时段的受控 A/B（受控 A/B 要把旧包装回去 ⇒ ⇒ 要卸载 ⇒ ⇒ 数据会丢 ⇒ ⇒ **不做**）。

仓内原始读数（`captures/companion-video-formal-20261218/dumpsys-media-camera-excerpt.txt`，逐字）：
`13:53:52 CONNECT device 1 (PID 18678)` →（**关档 ⇒ 没有任何 DISCONNECT**）→ `13:54:40 DISCONNECT device 1` ＋ `13:54:40 CONNECT device 0` → `13:55:43 DISCONNECT device 0` → `14:38:15 CONNECT device 0 (PID 18678)` → `14:41:07 DISCONNECT device 0 (PID 0)` ＋ `14:41:07 DIED client(s) with PID 2193, reason: (Binder died unexpectedly)`

| 格 | 基线读数 | 证据位置 |
|---|---|---|
| 开档 | 相机被占（`device 0`／**cost 66 ＝ 后摄**）＋ 状态文字**恒为「摄像头就绪」**（开档 8 秒后仍**不出现**「采集中」） | 活读数（`Active Camera Clients` ＝ `[(Camera ID: 0, Cost: 66, PID: 18678, …)]`；`Device 0 is open. Client PID: 18678`）—— ⚠️ 这一份活读数只留在**本机 scratch**（`.scratch/video-companion-20261218/cameradump.txt`，覆盖 13:53–14:38），**未入仓**；**事件日志那一半在仓内** |
| 关档 | 相机**不还** —— 事件日志里 `13:53:52 CONNECT device 1` 之后**没有任何 DISCONNECT**；直到 `13:54:40` 开内建相机时**被平台层顶掉**才有 `DISCONNECT device 1` ⇒ ⇒ **界面撤了面板、相机还开着** | 仓内 `dumpsys-media-camera-excerpt.txt` |
| 退出陪伴模式 | **仍不空** —— 旧包一路攥着，直到 `14:41:07` **进程被杀**（`DIED client(s) with PID 2193`）才还 ⇒ ⇒ 这就是「关档不还相机」在真机上的签名 | 仓内 `dumpsys-media-camera-excerpt.txt` |

**对照结论**：旧包 `13:53:52 CONNECT` 之后**没有配对的 DISCONNECT**；本刀（A 组 PID 22675）**每一次 CONNECT 后面都紧跟着对应动作的一次 DISCONNECT** ⇒ ⇒ 一边是「关档不还相机」的签名，一边是修好后的签名。

### 正式包级 ✔（**A 组** · 正式签名包 · 用户数据一颗没动 · **原始 dumpsys 仓内可复核**）

脑起来了：`✅ Encephalon started on port 44235` ＋ `✅ model routing set`｜UI dump 逐字读状态｜`dumpsys media.camera` 读占用｜**证据落仓**：`captures/companion-video-formal-20261218/`

| 格 | 读数（A 组 · PID **22675** · 2026-12-18） |
|---|---|
| 开档 | `16:03:35 CONNECT device 1 client for package com.ibloc.shadow (PID 22675, priority 0)`＋ `Active Camera Clients` ＝ `[(Camera ID: 1, Cost: 51, PID: 22675, …)]`（**cost 51 ＝ 前置**）＋ 界面**「采集中...」**（＋预览面板「翻转」「关闭」出现）⇒ ⇒ 帧真到了大脑｜截图 `captures/companion-video-formal-20261218/01-video-on-formal.png` |
| 关档 | `16:03:58 DISCONNECT device 1` ＋ `Active Camera Clients` **回到 `[]`** ＋ 预览面板**撤掉** ⇒ ⇒ **相机真还了**（这一格就是那个断点：旧包关掉了界面却还占着相机）｜截图 `02-video-off-formal.png` |
| 开内建相机（＋→拍照） | `16:05:07` 事件序：`now DETACHED` → `Camera 1: start to disconnect` → `wouldEvictLocked: [cost info] **current cost=0**, adding cost=66` → `Camera 0: Opened` → `16:05:07 CONNECT device 0` ⇒ ⇒ **先 DISCONNECT 后 CONNECT**、且 `current cost=0` ⇒ ⇒ 平台要踢的相机数是 **0** ⇒ ⇒ **没有静默顶掉**（旧包这一格是被平台直接关掉 ⇒ ⇒ 视频对话**静默死掉**）｜截图 `03-inapp-camera-after-video-formal.png` |
| 退出陪伴模式 | `16:05:52 DISCONNECT device 1` ＋ `Active Camera Clients` **回到 `[]`** ⇒ ⇒ **相机真还了**（旧代码**从来没跑过**这一段：它判的是 `videoState == streaming`，而陪伴模式里那个态永不出现）｜截图 `04-exit-companion-mode-formal.png` |

整段事件流水（**A 组 · PID 22675**，逐字见 `captures/companion-video-formal-20261218/dumpsys-media-camera-excerpt.txt`）：
`16:03:35 CONNECT d1` → `16:03:58 DISCONNECT d1` → `16:04:43 CONNECT d1` → `16:05:07 DISCONNECT d1` → `16:05:07 CONNECT d0` → `16:05:33 DISCONNECT d0` → `16:05:41 CONNECT d1` → `16:05:52 DISCONNECT d1`
⇒ ⇒ **每一次 CONNECT 后面都紧跟着对应动作的一次 DISCONNECT ⇒ ⇒ 没有一次留下孤儿相机**。

### CI 级 ✔（**已跑** · 远端 master `01f219ed` 那一轮 · **44 道 workflow · 31 绿 13 红** · 逐条归因）

**这一刀已经在真 CI（GitHub Actions）上跑过**：远端 master **`01f219ed`**（已含本刀 `0d62cbb6`）的那一轮 ⇒ ⇒ `gh run list --commit 01f219ed` 实跑读数＝**44 道 workflow，31 绿 13 红**。
**基线对照**：基线提交 **`140257cc`** 同一批 workflow ⇒ ⇒ **44 道，31 绿 13 红** ⇒ ⇒ **红的 workflow 名单逐条相同** ⇒ ⇒ **零新增**。

**13 道红逐条归因** ——

| # | workflow | CI 日志逐字（失败原因） | 归因 |
|---|---|---|---|
| 1 | `Ledger Take Discipline` | 提交树面 ⇒ ⇒ 违例 **272** 条（存量 **66** ／ 新增 **206**），豁免 68 条（语义 64 ＋ 退役 4） | **既存红**：基线 `140257cc` 同为 **272（66／206）** ⇒ ⇒ **逐字相同**；本刀台账那枚 **U+3B83 在该 run 日志里零命中**（`3B83`／`㮃` 都搜不到）⇒ ⇒ **不是本刀引入** |
| 2 | `Commit Revert` | `❌ [R1] 静悄悄的完全回退：00025e2 在 shadow-desktop/src-tauri/Cargo.toml 上 把 700cd76 的增量整个退掉了` | **既存红**（桌面端 Cargo.toml 那条线，**不是本刀文件**）⇒ ⇒ 基线同红 |
| 3 | `E2E Typecheck` | `src/components/ui/button.tsx(151,9): error TS2322` ＋ `tests/components/add-provider-modal.test.tsx(20,3): error TS2322` ＋ `(104,7): error TS2554` | **既存红**（桌面端 React 前端类型面）⇒ ⇒ 基线同红 |
| 4 | `OpenUI Parity`（移动端 OpenUI 移植 ≡ 官方） | `npm error code EUSAGE`：`npm ci` 只能配现成的 `package-lock.json`（lockfileVersion ≥ 1） | **既存红**（构建环境缺 lockfile）⇒ ⇒ 基线同红 |
| 5 | `CI` | `❌ [no-self-test] 闸「asr-baseline-parity」没有 --self-test`／`❌ [self-test-broken] 闸「baseline-families」的 --self-test 退出码 1`／`❌ [not-wired-into-ci] 闸「device-embedding」没有接进 .github/workflows/ 下的任何一个 workflow` | **既存红**（**别的**闸的自检坏／没接进 CI）⇒ ⇒ 基线同红；**本刀那几族一个都没被点名** |
| 6 | `Release E2E Coverage` | `❌ **缺测判红**：普通 CI 档还有 **24** 条不是「已覆盖」` | **既存红**（缺测清单落在别的族上）⇒ ⇒ 基线同红 |
| 7 | `Secret Plaintext` | 扫了 **1194** 个源文件；命中 **19** 处；**新增落盘点** `encephalon\|src/lan_shared/pairing.rs`（`:810` `[file/field-type] inner: Mutex<Inner>`）；**探测器盲区 2 条**（`encephalon\|src/security/credential_signer.rs` ＋ `mobile\|lib/services/app_config_service.dart`） | **既存红**：基线 `140257cc` 的这一格**逐字相同**（同样 1194 个源文件／19 处／同样那三处）⇒ ⇒ **本刀未碰这三个文件** ⇒ ⇒ **不是本刀引入**；⚠️ `mobile\|lib/services/app_config_service.dart` 那一处是**已登记的探测器盲区**（债仍然是真的 —— `_saveConfig()` 明文落盘 —— 只是判据追不到，**不是销账**） |
| 8 | `Replacement Characters`（替换字符扫描：坏字符不许进仓） | `替换字符扫描：提交树面 ｜ 检出 **38** 处 ／ 共 **92** 个 ／ 基线登记 **34** 处`／`❌ 未登记／豁免失配：**4 处**` ⇒ ⇒ 判红 | ⚠️ **这一红里有本刀的增量**：4 处中的第 4 处就是 **`shadow-mobile/docs/2026-12-18-companion-video-conversation-report.md`（3 个 U+FFFD）**；另 3 处为基线（父仓 `AGENTS.md` 两处 ＋ `shadow-desktop/src-tauri/src/lan_shared/client.rs` 一处）⇒ ⇒ **本刀已把那 3 个坏字符去掉** ⇒ ⇒ **本刀这一格回到基线 3 处**（见上面闸表那一行） |
| 9 | `Neuron Android Benchmark Gates` | `[check-neuron-android-data] 判红（退出码 1）` | **既存红**（neuron 那族的基准数据面）⇒ ⇒ 基线同红 |
| 10 | `Baseline Rust-ification Gates` | `FAIL：自检：表里登记的基准产生器不在：neuron:scripts/gen-egemma2-parity.py`（另 4 条同类） | **既存红**（neuron 那族的基准产生器缺失）⇒ ⇒ 基线同红 |
| 11 | `Unwired Gates` | `❌ 源码里有 2 处宽绑定（扫了 594 个 .rs 文件）` | **既存红** ⇒ ⇒ 基线同红 |
| 12 | `Dead Env Vars Commit Tree` | `✗ 改名漂移（提交树面 · 设置端与读取端用了不同的名字）` ＋ `✗ 死环境变量（提交树面 · 设了但整棵树里没有任何读者）` | **既存红** ⇒ ⇒ 基线同红 |
| 13 | `pages build and deployment` | `Liquid Exception: Liquid syntax error (line 15006): Variable '{{c.root}' was not properly terminated with regexp` | **既存红**：出错的文件是**父仓 `AGENTS.md` 第 15006 行**（别的刀那一族）⇒ ⇒ **本刀的 `shadow-mobile/AGENTS.md` 里没有这处** |

⇒ ⇒ **一句话**：**基线同数、零新增**；但 ⚠️ **本刀的报告文件是第 8 条（Replacement Characters）那一红的贡献者** —— 这一格**自曝，不藏**（那 3 个坏字符**本刀已修掉**）。

> **返工落地后的那一轮（远端 `origin/master` ＝ `96c0c030`）** —— 同一批 **44** 道 workflow 跑完 ⇒ ⇒ **13 道红，红的 workflow 名单与基线 `140257cc` 逐条相同**（零新增）；而第 8 条（Replacement Characters）的读数从「检出 **38** ／ 共 **92** ／ **未登记 4 处**」变成「检出 **37** ／ 共 **89** ／ **未登记 3 处**」＝ **与基线逐字相同** ⇒ ⇒ **本刀那 3 个坏字符已经从远端树上摘掉了**（这一格本刀**摘掉了自己那一份**，剩下 3 处**不是本刀的账**）。

### 返工后复跑读数（2026-12-18 · 返工那一刀改完交付物之后）

| 级 | 项 | 读数 |
|---|---|---|
| 判据级 | `flutter test --no-pub test/unit/companion_video_conversation_test.dart` | **7/7 绿**（EXIT=0） |
| 判据级 | `flutter test --no-pub test/unit` | **1349 过／15 跳／0 红**（EXIT=0） |
| 判据级 | `flutter test --no-pub test/widget` | **591 过／1 跳／0 红**（EXIT=0） |
| 编译级 | `flutter analyze --no-pub` | **101 issues** ＝ 基线 **101** ⇒ ⇒ **零新增** |
| 闸级 | `check-replacement-chars` | **EXIT=1、未登记 3 处**（＝基线那 3 处）⇒ ⇒ **本刀这一格从 4 回到基线 3**；**远端 CI 那一轮（`96c0c030`）已复核**：检出 **37** ／ 共 **89** ／ 基线登记 **34** ／ **未登记 3 处** ＝ 与基线**逐字相同**，本报告文件**不再被点名** |
| 闸级 | `check-android-release-registrant` | **EXIT=0**（注册 **23** 个／dev 依赖 **8** 个／**dev 插件 0** 个） |
| 闸级 | `check-ledger-codepoints`（撞号闸） | **EXIT=0**（**合并后 master 面**：三面各 **1175** 条，零违规） |
| 闸级 | `check-ledger-readability` | **EXIT=0**（**合并后 master 面**：三面各 **6/6**） |
| 闸级 | `check-ledger-codepoint-take --verify U+3B83` | **已被本条占用**（字形 **10** ／ 串 **29**，命中**全部是本条自己**）⇒ ⇒ **自占，不是新占用** |
| 闸级 | `check-i18n-key-completeness` | **EXIT=0**（**1371/1371**，0 问题） |
| 闸级 | `check-mobile-a11y-contract` | **EXIT=0**（两端契约逐字对齐） |
| 闸级 | `check-mobile-test-assertions` | **EXIT=0**（无条件承重 6／恒进 0／真·假绿 0） |
| 闸级 | `check-client-tools` | **EXIT=0**（移动端 **30** 工具／阻断 **0** 项／提示 **2** 项） |
| 闸级 | `check-gate-discipline` | **EXIT=1、58 条违规＋1 存量债** ＝ 落笔时**同数** ⇒ ⇒ 本刀**零新增** |

⚠️ **这一批里唯一还红的那一道不是本刀引入的** —— `check-replacement-chars` 的 **EXIT=1** 是**基线那 3 处**造成的（父仓 `AGENTS.md` 两处 ＋ `shadow-desktop/src-tauri/src/lan_shared/client.rs` 一处）⇒ ⇒ **本刀把属于自己的那 1 处摘掉了**（4→3），剩下的**不是本刀的账**（属别的刀那一族，本刀**不动**、**不代登记**）。

## 5. 怎么验证（复现步骤）

```powershell
# ① 判据级
Set-Location '<worktree>\shadow-mobile'
flutter test --no-pub test/unit/companion_video_conversation_test.dart     # 期望 7/7
flutter analyze --no-pub                                                # 期望 101 issues（与基线同数）

# ② 真机级（只碰 Fold 5；正式包与用户数据一字不碰）
#    装：debug 变体（独立 applicationId com.ibloc.shadow.devicetest）
adb -s "<fold-serial>" install -r -d build\app\outputs\flutter-apk\app-debug.apk
adb -s "<fold-serial>" shell am start -n com.ibloc.shadow.devicetest/com.ibloc.shadow.MainActivity
#    动作：右上角「陪伴模式」→ 陪伴条右侧「视频对话」→ 读三处
adb -s "<fold-serial>" shell dumpsys media.camera | Select-String 'Active Camera Clients' -Context 0,6
#    期望：CONNECT device 1 → 界面「采集中...」→ 再点一次 → DISCONNECT + []

# ③ 基线对照：把同一个动作在正式包上跑一遍（同一台机、同一会话）
#    期望：关档后 Active Camera Clients 仍不空、界面恒为「摄像头就绪」

# ④ 闸级（本刀新增读数的那两道闸）
Set-Location '<worktree>'
node scripts/check-replacement-chars.mjs            # 期望 EXIT=1、未登记 3 处（＝基线那 3 处；返工前是 4 处，多出的那处是本报告文件）
node scripts/check-android-release-registrant.mjs   # 期望 EXIT=0（注册 23 插件／dev 插件 0）

# ⑤ CI 级（远端读回）
gh run list --repo iBLOC/shadow --commit 01f219ed --limit 100 --json name,conclusion
#    期望：44 道 workflow、31 绿 13 红；基线 140257cc 同为 13 红（红名单逐条相同）
```

## 6. 没测到的格子（逐条，不装绿）

1. ~~正式签名 release 包那一格没测~~ ⇒ ⇒ **已补**（用户 16:3x 授权后编出并覆盖安装，四格读数全绿，见上）。⚠️ **发布链那一格现在补了一半**：**合 master ✅（`031081df`／`0d62cbb6`）、推远端 ✅（`origin/master` ＝ `01f219ed` 已含本刀）、真 CI 已跑 ✅**（44 道 workflow／13 道红，逐条归因见 §4）；但 ⚠️ **「真 CI 上编 APK」这一格仍然空** —— **移动端 CI 仍不编 APK**。
2. **「帧到没到大脑」只有间接读数** —— 「采集中」证明**送达过**，但**没有大脑侧回执日志** ⇒ ⇒ 想钉死「大脑消费了那一帧」还要大脑那一侧一条读数。
3. **基线那次「视频对话」开出来的是后摄（`device 0`／cost 66／Facing Back），本刀版开的是前置（`device 1`）—— 原因未查实**（候选：监控那一档抢占了前置／`availableCameras()` 顺序／`_pickIndex(front)` 的回退分支）；本刀**没改镜头选择** ⇒ ⇒ **不归因**。
4. **「播放聊天里的视频」（入口 3）未在陪伴模式复测**（只做了静态定位）。
5. **「陪伴模式录一段视频」（入口 2）＝ 陪伴模式下不可达**（录制链路在 `in_app_camera_service.dart:127/195/200` **确实存在**，只是陪伴模式替换掉了那条输入条 ⇒ ⇒ **不是「没做」，是「那条路在陪伴模式下走不到」**，与 §1 同一口径）⇒ ⇒ 没有可测的格子（要测得先让陪伴模式下能走到它）。
6. **内建相机的录像长按路径（`unified_input_bar.dart:701`）未在真机上跑过**（本刀只改了它的前置：先关视频对话）。
7. **跨进程／重启后的相机占用未测**（本刀只测了同一进程内开→关→开→退出）。
8. ~~CI 级未测~~ ⇒ ⇒ **已测**（远端 `01f219ed` 那一轮：44 道 workflow、31 绿 13 红；逐条归因见 §4；基线 `140257cc` 同为 13 红 ⇒ ⇒ 零新增）。⚠️ **移动端 CI 仍不编 APK** —— 这一格仍空。
9. **桌面端完全未碰**（同一组件在桌面端是 `rounded-lg` 那一族，与本刀无关）。
10. **USB 那台（`ee6b4832`）仍不可用**（`192.168.31.85:5555 offline`）⇒ ⇒ 那台上的读数取不到。
11. **设备上留着测试包 `com.ibloc.shadow.devicetest`**（独立 applicationId ⇒ ⇒ 不碰正式包与用户数据）—— 要清掉说一声。

## 7. 过程中的一个硬伤：测试包**没有插件注册表**

**现象**：第一次真机演练，点「视频对话」**毫无动静** —— 相机不 CONNECT、界面不变、**连一行日志都没有**。

**根因（两跳查实）**：

1. `flutter build --no-pub` ⇒ ⇒ `flutter_tools/lib/src/runner/flutter_command.dart:2056` 的 `regeneratePlatformSpecificToolingIfApplicable` 在 `!shouldRunPub` 时**直接 return** ⇒ ⇒ `injectPlugins` 那一段整个不跑 ⇒ ⇒ **`GeneratedPluginRegistrant.java` 从未生成**。
2. 产物自检：APK 的 27 个 dex 逐个扫 ⇒ ⇒ `io/flutter/plugins/GeneratedPluginRegistrant` **零命中**，而 camera／permission_handler 的类**都在** ⇒ ⇒ 插件的**类在、注册表不在** ⇒ ⇒ `io/flutter/embedding/android/FlutterActivity` 那步反射注册（`io/flutter/embedding/engine/plugins/util/GeneratedPluginRegister`）**注册不到任何插件** ⇒ ⇒ 相机、权限插件全是死的。

**治法**：照 Flutter 工具自己的模板（`flutter_plugins.dart:471` 的 `_androidPluginRegistryTemplateNewEmbedding`）与解析规则（`.flutter-plugins-dependencies` → 每个插件 pubspec 的 `package`／`pluginClass` → 非 dev 依赖）生成注册表。

**差分自检（尺子有牙）**：生成结果与 12-15 那份**已验证可用**的注册表**逐条一致（含顺序）** ⇒ ⇒ 写出的文件 sha256 `26B14EE75322AD45DA718FF9949E724D8559D28B893B7F5DC64DB7E7FBCA51E5` ⇒ ⇒ **与那份逐字节相同** ⇒ ⇒ 生成器口径被验证过 ⇒ ⇒ 重编重装后插件齐了 ⇒ ⇒ 相机才动。

> ⚠️ 这条**不是产品缺陷**，是**本机构建环境的坑** ⇒ ⇒ 但它值得留在台账里：「点了没反应」的第一嫌疑应该是**那个包能不能跑**，而不是产品逻辑。
