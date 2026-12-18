# 移动端「陪伴模式打开视频」—— 根因、改动、读数、未测格子

> 日期 2026-12-18 ｜ 派单：「昨天我测试移动端在陪伴模式打开视频这个工作流好像无法正常工作」（用户测的是 **2026-12-17**）
> 工作树 `C:\Projects\iBLOC\shadow\.worktrees\feat-auto-20261218-4878cca0` ｜ 分支 `feat/auto-20261218-4878cca0` ｜ 基线 master `2efc093f`
> 本刀提交 **`6c767f04`**（9 文件 ＋386／−10）｜ **未合 master、未推远端、主检出一字未动**

## 0. 结论（先说结论）

1. **用户说的「打开视频」＝陪伴条上那枚「视频对话」**（`shadow-mobile/lib/widgets/chat/long_conversation_bar.dart:330` → `conversationModeProvider.toggleCamera()`），**不是**「录一段视频」⇒ ⇒ 断点在那**一格**。
2. **三个断点，全部在代码里、可复现**：
   - **关掉视频时不还相机** ⇒ 手机上那颗相机一直被自己占着（界面说关了，其实还开着）
   - **退出陪伴模式那一段从来没跑过** ⇒ 相机还是不还
   - **界面那一格从不跟帧走** ⇒ 陪伴模式里「采集中」永不出现、恒为「摄像头就绪」⇒ ⇒ **大脑看不看得见，界面不知道**
3. **本刀修了这三处**，真机（Fold 5）读数：修后**四格全绿**；**基线（正式包 master 0.0.1）在同一台机、同一会话三格当场复现**。
4. **正式包已补齐**（用户 2026-12-18 16:3x 授权后做的）：**正式签名 release 包**已**覆盖安装**到 Fold 5 —— 证书 SHA-256 `5581851b…89fb9f` ＝ 与设备上那个包**同一把钥匙**（⇒ 不必卸载）｜`firstInstallTime` **逐字未变（10:00:11）** ⇒ ⇒ **用户数据一颗没动** ｜ 正式包上**四格读数全绿**（开档＝「采集中...」／关档＝`DISCONNECT`＋`[]`／开内建相机＝先还后拿／退出陪伴＝`DISCONNECT`＋`[]`）⇒ ⇒ **用户手机上那个包已经带上本刀的修复**。
5. **过程中撞到的一个硬伤**：本机 `flutter build --no-pub` 会**跳过插件注册表生成** ⇒ ⇒ 那个测试包里**所有 Flutter 插件都是死的**（相机、权限全无）⇒ ⇒ 「点了没反应」的第一嫌疑不是产品，是**那个包能不能跑**。治法与差分自检见 §7。

## 1. 四条候选入口逐条判定

| # | 入口 | 落点（文件:行） | 陪伴模式下通/不通 | 依据 |
|---|---|---|---|---|
| 1 | **陪伴条上的「视频对话」**（开摄像头出流） | `lib/widgets/chat/long_conversation_bar.dart:330`（IconButton）→ `_onToggleVideo:133` → `lib/providers/conversation_mode_provider.dart:397` `toggleCamera()` | **本刀修前：不通过（本刀主线断点）**；**修后：通** | 真机：开档⇒`CONNECT device 1`＋界面「采集中...」；关档⇒`DISCONNECT`＋`Active Camera Clients` 回到 `[]`；基线同一动作**不还** |
| 2 | **应用内相机录一段视频** | `lib/widgets/chat/in_app_camera_view.dart`（`InAppCameraView`）／`lib/services/in_app_camera_service.dart`（`PluginInAppCameraDriver.open({needAudio})`，只申请 `Permission.camera`、不申请麦克风）；入口在 `lib/widgets/chat/unified_input_bar.dart:701`（轻触拍照／**长按录像**）＋ `lib/screens/chat_screen.dart:337` | **未实现（显式取舍，不是缺陷）** | ＋菜单（`lib/widgets/chat/chat_input_attachments.dart`）只有 **相册／文件／拍照**（真机 dump 逐字：`相册`／`文件`／`拍照`）；录像入口只在**打字输入条**的📷**长按**上，而**陪伴模式替换掉了那条输入条**（`lib/widgets/chat/local_chat_view.dart:820` 换成 `LongConversationBar`）⇒ ⇒ 落点清晰，**不硬造修复** |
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

- `lib/screens/chat_screen.dart:337` `_openInAppCamera()` **不先关视频对话** ⇒ ⇒ 开内建相机时平台层直接 `now DETACHED for camera` 把前一颗**静默关掉** ⇒ ⇒ 视频对话死掉而界面毫无异样。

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
- **基线演练**：把三个 lib 文件逐字换回 `HEAD` ⇒ ⇒ 新判据 **6 条红**（❶❷❸❹❻❼），只有 ❺ 绿 ⇒ ⇒ **基线确实坏、判据确实有牙**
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
| `check-android-release-registrant` | **EXIT=2「判不了」**（注册表是**生成物**，本树尚未生成 ⇒ ⇒ 非红） |
| `check-gate-discipline` | **EXIT=1，58 条违规＋1 存量债** —— 本刀**未加闸、未改 workflows** ⇒ ⇒ 结构上**零新增** |
| `check-ledger-codepoints`（撞号闸） | **EXIT=0**（三面零违规：1173／1172／1172 条条目） |
| `check-ledger-readability` | **EXIT=0**（三面各 6/6） |
| `check-ledger-codepoint-take --verify U+3B83` | 落笔前 **0／0（CLEAN）** ⇒ 落笔后 字形 **4** ／ 串 **10** ⇒ **已被本条占用**；负控 U+3C9B 字形 26／串 19 ⇒ ⇒ 扫描器**不是恒零的假读数** ✔ |

### 产物级 ✔

- debug 变体 APK：**262,698,045 B**／mtime 2026-12-18 14:32:51／sha256 `0836233A83BBCD271F8785C6277F62839C01B74D675752E4E5BC62D344D1B405`
- 产物自检：dex 内 `io/flutter/plugins/GeneratedPluginRegistrant` **命中 classes20.dex**（插件注册表这一格已在包里）
- debug 变体装机 `adb install -r -d` ⇒ ⇒ **Success** ⇒ ⇒ 那一刻**正式包 `com.ibloc.shadow` 一个字没动**（`lastUpdateTime` 仍 2026-12-18 13:02:58，`firstInstallTime` 10:00:11）

**正式签名 release 包（用户 16:3x 授权后补出）✔**

| 项 | 读数 |
|---|---|
| 产物 | `build/app/outputs/flutter-apk/app-release.apk`＝**172,207,545 B**（164.2 MB）／mtime 2026-12-18 16:48:05／sha256 `C5B18F72B3D7118DF1E116241F39B77E7ACA34DF420C5774726A5B112678DBEF`／构建 **412.5 s** |
| 签名 | `apksigner verify --print-certs` ⇒ ⇒ `Signer #1 certificate DN: CN=shadow release, OU=Shadow Client, O=iBLOC, L=Shanghai, ST=Shanghai, C=CN`／**SHA-256 `5581851b0f7ca87129fb3f6029474041635d58ceb0c543c45e59291af789fb9f`** ＝ 与设备上那个包**同一把钥匙** ⇒ ⇒ **覆盖安装不必卸载**（卸载＝记忆/身份/密钥全丢） |
| 版本位 | `aapt2 dump badging` ⇒ ⇒ `name='com.ibloc.shadow' versionCode='1' versionName='0.0.1'`／`native-code: 'arm64-v8a'` ⇒ ⇒ **版本位一字未动**（家族那一刀统一，本刀不碰） |
| R8 后自检 | dex 内 `io/flutter/plugins/GeneratedPluginRegistrant` **命中 classes.dex**（`@Keep` ⇒ R8 没裁掉它）｜`lib/arm64-v8a/libencephalon.so` **387,389,688 B** 在包内 |
| 装机 | `adb install -r -d` ⇒ ⇒ **Success**｜`lastUpdateTime` → 2026-12-18 16:49:09｜**`firstInstallTime` 仍 2026-12-18 10:00:11（逐字未变 ⇒ 数据保全）**｜`signatures` 仍 `[254d44e9]`（**没换签名**） |
| 一处副作用 | 覆盖安装后系统重新征询**通知权限**（`POST_NOTIFICATIONS: granted=false`）⇒ ⇒ 按原状态点了「允许」（那枚权限是应用**前台服务**要的）⇒ ⇒ 恢复原状 |

### 真机级 ✔（Fold 5 / SM-F946U / Android 15 / 1080×1920 / dpr 2.625）

脑起来了：`✅ Encephalon .so loaded successfully` ／ `✅ Encephalon started on port 34293` ／ `✅ model routing set`

| 格 | 读数 |
|---|---|
| 开档 | camera service 事件 `CONNECT device 1 client for package com.ibloc.shadow.devicetest`（HAL `device 1` ＝ cost 51／Facing **Front**＝前置）＋ 界面翻成「**采集中...**」（只有帧真到了大脑才出现 ⇒ ⇒ **推帧通路通**） |
| 关档 | `DISCONNECT device 1` ＋ `Active Camera Clients` **回到 `[]`** ⇒ ⇒ **相机真还了** |
| 开内建相机（＋→拍照） | 事件顺序 `DISCONNECT device 1` → `CONNECT device 0` ⇒ ⇒ **先还后拿、干净交接**；**没有**平台层那条 `now DETACHED for camera` |
| 退出陪伴模式 | `DISCONNECT device 1` ＋ `Active Camera Clients` **回到 `[]`** ⇒ ⇒ **相机真还了** |

### 基线对照级 ✔（同一台机、同一会话、正式包 master 0.0.1、不含本刀修复）

| 格 | 基线读数 |
|---|---|
| 开档 | 相机被占（`device 0`）＋ 状态文字**恒为「摄像头就绪」**（开档 8 秒后仍**不出现**「采集中」） |
| 关档 | `Active Camera Clients` **仍不空**（`device 0 is open. Client PID: 18678`）⇒ ⇒ **界面撤了面板、相机还开着** |
| 退出陪伴模式 | **仍不空** |

### 正式包级 ✔（用户 2026-12-18 16:3x 授权后补做 · 正式签名包 · 用户数据一颗没动）

脑起来了：`✅ Encephalon started on port 44235` ＋ `✅ model routing set`｜UI dump 逐字读状态｜`dumpsys media.camera` 读占用

| 格 | 读数 |
|---|---|
| 开档 | `CONNECT device 1 client for package com.ibloc.shadow`（**cost 51 ＝ 前置**）＋ 界面**「采集中...」**（＋预览面板「翻转」「关闭」出现）⇒ ⇒ 帧真到了大脑 |
| 关档 | `DISCONNECT device 1`（16:54:53）＋ `Active Camera Clients` **回到 `[]`** ＋ 预览面板**撤掉** ⇒ ⇒ **相机真还了** |
| 开内建相机（＋→拍照） | 事件 `16:55:16 DISCONNECT device 1` → `16:55:16 CONNECT device 0` ⇒ ⇒ **先还后拿、干净交接**；此刻占用的是 `device 0`（内建相机，后摄） |
| 退出陪伴模式 | `DISCONNECT device 1`（16:55:41）＋ `Active Camera Clients` **回到 `[]`** ⇒ ⇒ **相机真还了** |

整段事件流水（本次演练 PID 1982）：`16:54:38 CONNECT d1` → `16:54:53 DISCONNECT d1` → `16:55:04 CONNECT d1` → `16:55:16 DISCONNECT d1` → `16:55:16 CONNECT d0` → `16:55:27 DISCONNECT d0` → `16:55:33 CONNECT d1` → `16:55:41 DISCONNECT d1` ⇒ ⇒ **每一次都成对，没有一次留下孤儿相机**。

### CI 级 ⛔

本机到 github.com 的 push 通道 SNI 级不通 ⇒ ⇒ 这一刀**没在真 CI 上跑过**。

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
```

## 6. 没测到的格子（逐条，不装绿）

1. ~~正式签名 release 包那一格没测~~ ⇒ ⇒ **已补**（用户 16:3x 授权后编出并覆盖安装，四格读数全绿，见上）。⚠️ 但**发布链那一格仍未测**：合 master、推远端、真 CI 上编 APK —— 这三件**都还没做**（本刀未合、未推）。
2. **「帧到没到大脑」只有间接读数** —— 「采集中」证明**送达过**，但**没有大脑侧回执日志** ⇒ ⇒ 想钉死「大脑消费了那一帧」还要大脑那一侧一条读数。
3. **基线那次「视频对话」开出来的是后摄（`device 0`／cost 66／Facing Back），本刀版开的是前置（`device 1`）—— 原因未查实**（候选：监控那一档抢占了前置／`availableCameras()` 顺序／`_pickIndex(front)` 的回退分支）；本刀**没改镜头选择** ⇒ ⇒ **不归因**。
4. **「播放聊天里的视频」（入口 3）未在陪伴模式复测**（只做了静态定位）。
5. **「陪伴模式录一段视频」（入口 2）＝ 未实现** ⇒ ⇒ 没有可测的格子（要测得先把它实现）。
6. **内建相机的录像长按路径（`unified_input_bar.dart:701`）未在真机上跑过**（本刀只改了它的前置：先关视频对话）。
7. **跨进程／重启后的相机占用未测**（本刀只测了同一进程内开→关→开→退出）。
8. **CI 级未测**（未推远端）；**移动端 CI 仍不编 APK**。
9. **桌���端完全未碰**（同一组件在桌面端是 `rounded-lg` 那一族，与本刀无关）。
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
