# 移动端「语音输入失败」误报 —— 取证、修法与读数（2026-12-23）

> 本件是「移动端已配置 ASR／TTS 仍弹『语音输入失败』」那一刀（父仓台账
> **U+3DBD（㶽）**）的**架构件**。
>
> ⚠️ **职责边界**：本件只答两件事 —— ❶ **什么时候算失败**（失败是真的
> 吗）＋ ❷ **什么时候清掉**（这条失败还成立吗）。
> ⇒ ⇒ **告警卡的形态（位置／样式／统一出口）归另一把刀**（错误弹窗盘点
> 与统一那一刀）⇒ ⇒ 本件**一个字都没改**那两处。
> ⇒ ⇒ 交界处有一条已知坑，本刀**绕开了**：`voice_notice_card.dart` 的停泊
> 区那棵子树**没有 Overlay 祖先** ⇒ ⇒ 里面用 Tooltip 会让整棵 App 红屏
> （2026-11-20 真机取证）⇒ ⇒ **不许在那张卡里加 Tooltip**。

---

## ❶ 真因一句话

**那一次失败被写进了进程级静态字段（只写不清），配置就绪之后没有任何
一条通路把它作废；告警卡每次 `initState` 都把这条陈旧失败当「当前事实」
重新画出来** ⇒ ⇒ 于是用户早就配好 ASR 了，屏幕上还挂着「这台大脑还没装
语音识别引擎」。

⚠️ **比「没及时修正」更硬**：修正函数**本来就存在**（`AsrEngine.
clearFailure()`／`TtsEngine.clearFailure()`）⇒ ⇒ **生产代码零调用点**
⇒ ⇒ 不是「忘了调」，是**那条修正函数压根没人调**。

---

## ❷ 证据链（逐段文件 ＋ 行号）

### ❷❶ 文案只有一个渲染点

| 位置 | 内容 |
|---|---|
| `shadow-mobile/lib/l10n/app_zh.arb:275` | `"asrFailed": "语音输入失败：{reason}"` |
| `shadow-mobile/lib/l10n/app_en.arb:289` | `"asrFailed": "Voice input failed: {reason}"` |
| `shadow-mobile/lib/generated/l10n/app_localizations_zh.dart:697-698` | `return '语音输入失败：$reason';`（生成物） |
| **`shadow-mobile/lib/widgets/voice/voice_notice_card.dart:271`** | **`l10n.asrFailed(reason)` —— 全仓唯一渲染点** |

### ❷❷ 上游调用链：谁发起 → 失败从哪冒泡 → 进哪个提示通道

**发起（谁真的发了转写请求）**
- `shadow-mobile/lib/screens/chat_screen.dart:457` → `ref.read(asrEngineProvider).transcribe(input.data, lobe: …)`（对话页「按住说话」松手，`_finishRecording` 在 `:447`）
- `shadow-mobile/lib/providers/companion_loop_provider.dart:526` → `.transcribe(pcm, lobe: lobe)`（陪伴回路 `sendUtterance`）
- `shadow-mobile/lib/services/companion_self_test.dart:64` → `AsrEngine().transcribe(pcm)`（**仅 debug 自测**）
- `shadow-mobile/lib/screens/chat_screen.dart:454` → `AsrEngine.reportFailure('没录到声音（录音器没交出音频）')`（原生录音器没交出音频那一族）

**失败从哪一层冒泡**
- `shadow-mobile/lib/asr_engine.dart` `transcribe()` 内 6 处 `_reportFailure(...)`：`:264`（PCM 空「没录到声音」）／ `:271`（端口未知「大脑没起来」）／ `:291`（`大脑不可达：$e`）／ `:300`（HTTP 非 200，走 `classifyAsrFailure`）／ `:309`（空转写）／ `:316`（回应解不开）
- `asr_engine.dart:71-105` `classifyAsrFailure({status, body})` —— 三族 `AsrFailureKind`：`noEngineRegistered`（错误体含 `NoRegisteredModel`）／ `modelNotRegistered`（含 `ModelNotRegistered`）／ `failed`（其余）⇒ ⇒ **判据靠错误体字形，不靠状态码**（与桌面端 `shadow-desktop/src/lib/asrFailure.ts:53` 逐字同源）
- `asr_engine.dart:164-188` `_reportFailure`：`:176` `debugPrint`／ `:180` `ErrorReporter.report(tag:'asr_engine', …)`／ **`:184-186` 写三个静态字段**／ `:187` `_failures.add(reason)`（广播流）

**最终进的提示通道 —— 不是 SnackBar，是自绘的底部停泊区**
- `AsrEngine.failures`（`asr_engine.dart:123` 静态广播流）→ **唯一订阅者** `shadow-mobile/lib/widgets/voice/voice_notice_card.dart:187`
- 卡片把失败**渲染成一块 A2UI 面**：`voice_notice_card.dart:240-252` `_publish()` → `localNoticeServiceProvider.show(LocalNoticeService.voiceNoticeSurfaceId, buildNoticeSurface(…))` → `shadow-mobile/lib/services/a2ui/local_notice_service.dart:83`
- 停泊位置：`shadow-mobile/lib/widgets/notice_dock.dart:40` `class NoticeDock` → `:64-73` `_cards()`（`ConfigSaveErrorBanner()` ＋ `VoiceNoticeCard()` 同一个 Column）→ 挂在 `shadow-mobile/lib/main.dart:264` ⇒ ⇒ **停在内容之下、系统导航栏之上** ⇒ ⇒ 用户那句「从下方弹出」的观感来自**位置**，不是动画
- `shadow-mobile/lib/services/error_reporter.dart` 的 `report`（`:164`）只进日志面；**只有** `notify`／`notifyMessenger` 才弹 SnackBar ⇒ ⇒ ASR 这条链走的是 `report`（`:180`）⇒ ⇒ **不进 SnackBar**

### ❷❼ 状态缓存路径：为什么配置之后那一次失败**仍然算数**

| 环节 | 文件:行号 | 事实 |
|---|---|---|
| 写 | `asr_engine.dart:184-186` | `_lastFailure`／`_lastFailureKind`／`_lastFailureDetail` **只在 `_reportFailure` 里写** |
| 活多久 | `asr_engine.dart:125/132/140` | **静态字段 ⇒ 进程级 ⇒ 活到 App 退出** |
| 清口 | `asr_engine.dart:143-147` `clearFailure()` | **存在，但生产代码零调用**（调用点全在 `test/`）⇒ ⇒ 平行盘点刀实读同一条 |
| 重放 | `voice_notice_card.dart:116-137`（`initState`） | `:120` `final asrFailure = AsrEngine.lastFailure;` ⇒ ⇒ **每次卡片重建都把它当当前事实重画**（`:135` 的注释逐字记着「补上已经发生的那一次 … 启动时那次失败永远看不见 … 就是这一格补的」） |

**配置 ASR／TTS 之后有没有触发任何失效或重算？—— 没有。** 逐条实读：

| 写路径 | 文件:行号 | 做了什么 | 碰 ASR 失败状态了吗 |
|---|---|---|---|
| 能力页改那一档 | `shadow-mobile/lib/widgets/brain/capability_default_section.dart:364` | `client.setCapabilityDefaults(next)` → 落本地 → `ref.invalidate(capabilityDefaultsProvider)`／`brainModelDefaultsProvider` → SnackBar | **没有** |
| 模型页「设为当前实现」 | `shadow-mobile/lib/screens/model_management_screen.dart:138` | 同上 | **没有** |
| 下载完自动注册 ASR 引擎 | `shadow-mobile/lib/providers/neuron_pull_provider.dart:371-392` | `neuronRegisterModel(capability:'asr', …)` | **没有** |
| 宿主推配置状态 | `shadow-mobile/lib/providers/brain_model_source_provider.dart:2482` `applyTtsModelConfigured` | 只推 `TtsEngine.hasConfiguredTtsModel = id.isNotEmpty`（`:2486`） | **没有**（而且 **ASR 侧连这样一条通道都没有** ⇒ ⇒ 两端不对称） |

⇒ ⇒ **结论**：那一次失败一旦写进去，**没有任何东西会把它作废** ⇒ ⇒ 界面
一直把它当当前事实 ⇒ ⇒ **误报**。

---

## ❸ 这一刀改了什么（全部在移动端 Dart 侧；**零 Rust／零端脑／零 neuron**）

### ❸❶ 新增一条「作废通路」（只作废**配置缺口族**）

`shadow-mobile/lib/asr_engine.dart`
- 新增 `invalidations` 广播流（**方向与失败流相反** ⇒ 失败流＝往前推，失效流＝往回收 ⇒ ⇒ 不许混成一条）
- 新增 `invalidateConfigGapFailures()` —— 作废 `noEngineRegistered` ＋ `modelNotRegistered` **两族**
- 新增 `invalidateNoEngineFailure()` —— **只**作废 `noEngineRegistered` 那一句
- 新增 `hasConfiguredAsrModel`（宿主推过来的「asr 档有指向」）
- `clearFailure()` 改成「清了才广播一次失效」⇒ ⇒ 屏上那一块据此收掉

⚠️ **真失败族（`failed`）与「没录到声音」那一族（无归因）原样留着**
⇒ ⇒ **不许为了让错误消失把真错误一起吞掉**（闸 S2 钉着这一条）。

### ❸❼ 什么时候该清 —— 业务判据（三条，各有各的依据）

| 判据 | 落点 | 为什么是这一条 |
|---|---|---|
| **① 配置变了 ⇒ 那句话不再成立** | 能力页 `capability_default_section.dart`（asr 那一档写成功且**值真的变了**）／模型页 `model_management_screen.dart`（「设为当前实现」同理）／一键修复（清成「不指定」） | 旧失败说的是**上一份配置**（「配的那枚还没注册」）⇒ ⇒ 档一改写，那句话就不再是当前事实 |
| **② 有一枚引擎注册了 ⇒ 「一个引擎都没注册」不成立** | `neuron_pull_provider.dart`（下载完自动注册成功） | 大脑的 `select_asr`：**asr 档没指** ⇒ ⇒ 才回落「按注册表挑」⇒ ⇒ 挑不出来才是 `NoRegisteredModel`；**档指了** ⇒ ⇒ 走那一枚 ⇒ ⇒ 挑不出来是 `ModelNotRegistered` ⇒ ⇒ 客户端**不递语种** ⇒ ⇒ 「没装引擎」那句**只在「档没指」时成立** |
| **③ 用户已经看过并关掉／跳走 ⇒ 那一格记成「已读」** | `voice_notice_card.dart` `_acknowledgeEngineState()`（由 `_dismiss()` 与 `_go()` 两条路各调一次） | 只藏界面 ⇒ ⇒ 下一次卡片重建（换页／冷启／路由变化）它**又自己回来** ⇒ ⇒ **「持续弹出」** ⇒ ⇒ 按族清（ASR 那一条／TTS 出声失败／静音跳过／降级出声各清各的）⇒ ⇒ 其余各族压着的那一条**不许被顺手清掉**（那一条可能从没显示过 ⇒ ⇒ 清了＝吞掉一条真错误） |

⇒ ⇒ **作废的是「那一次失败」，不是「这一族能力」** ⇒ ⇒ 下一次真失败照样
会重新报出来（单测 ⓵ 钉着这一条）。

### ❸❸ 三类触发点（接线）

| 触发 | 落点 | 作废哪一族 |
|---|---|---|
| 能力页改 asr 那一档 | `capability_default_section.dart` | 整族（带「旧值 vs 新值」比较 ⇒ ⇒ 这一格没改就不许作废） |
| 模型页「设为当前实现」 | `model_management_screen.dart` | 整族（同款比较） |
| 一键修复（清成「不指定」） | `capability_default_section.dart` | 整族 |
| 下载完自动注册 ASR 引擎 | `neuron_pull_provider.dart` | **只**「没装引擎」那一句 |
| 宿主推通道（大脑面那份 asr 档有指向） | `brain_model_source_provider.dart` `applyAsrModelConfigured` ← `main.dart` 的 `container.listen(brainModelDefaultsProvider …)` | **只**「没装引擎」那一句 |

### ❸❹ 界面自收（告警卡那一侧）

`shadow-mobile/lib/widgets/voice/voice_notice_card.dart`
- 订阅 `AsrEngine.invalidations` ⇒ ⇒ 收到就**自己收掉那一块**（只收「配置缺口族」那一类 ⇒ ⇒ 真失败族不许跟着消失）
- `_clearNotice()`（清面 ＋ 清本地状态）／ `_acknowledgeEngineState()`（按族清引擎那一格）
- `_go()`（用户跟着出口跳走）与 `_dismiss()`（手动关掉）**两条路都**调 `_acknowledgeEngineState()`

⚠️ **形态一个字没改** —— 位置、样式、出口文案、A2UI 面全未动 ⇒ ⇒ 归另
一把刀。

---

## ❹ 新增闸

`scripts/check-mobile-asr-stale-failure.mjs` —— **8 条判据** ＋ `--self-test`
**11 条**（含「掏空源 ⇒ 不许零红」与一条**元判据：自检条数不许为 0**
⇒ ⇒ 不许是恒零的假读数）。

| 判据 | 钉的是什么 |
|---|---|
| S1 | 作废通路三件套在（整族／只作废那一句／失效流） |
| S2 | **真失败族不在作废集合里**（不许把真错误一起吞掉） |
| S3 | 能力页写路径接上了 |
| S4 | 模型页写路径接上了（**另一条写路径** ⇒ ⇒ 漏一条就漏一条误报） |
| S5 | 注册路径接上了 |
| S6 | 宿主推通道接上了 **且** `main.dart` 真的调它 |
| S7 | 告警卡订阅失效流**并且自己收掉** |
| S8 | 关掉／跳转记「已读」（**持续弹出**不许回来） |

---

## ❺ 读数（分档，不许用低档冒充高档）

### ❺❶ 编译级（Dart 类型面 ＝ 这一刀的「借用检查器」读数）

- `flutter analyze --no-pub`（`shadow-mobile/`）⇒ ⇒ **零 error**（101 条既存
  info／warning ⇒ 与本刀无关的既有债；本刀**碰到的 7 个产品文件零 issue**
  —— 第一遍曾有 1 条 `curly_braces_in_flow_control_structures`，当场改掉）
- ⚠️ **口径**：只判 Dart 侧；本刀**零 Rust 改动** ⇒ ⇒ 不抢 Rust 编译窗

### ❺❷ 单测级（真跑）

| 套件 | 读数 |
|---|---|
| `flutter test --no-pub test/unit/asr_engine_test.dart` ＋ `test/unit/brain_model_source_test.dart` ＋ `test/widget/voice_notice_card_test.dart` | **121/121 全绿**（含新增 6 条单测 ＋ 3 条 widget 用例 ＋ 4 条 provider 用例） |

新增用例逐条：
- `⓱` 配置缺口族 ⇒ 配置一改就当场作废（连归因与大脑原话一起清）
- `⓲` **负控**：真失败族不许被作废
- `⓳` **负控**：「没录到声音」那一族不许被作废
- `⓴` 「只作废没装引擎那一句」⇒「那枚还没注册」原样留着
- `⓵` 作废的是「那一次失败」⇒ 下一次真失败照样报出来
- `⓶` 有一枚引擎注册了 ⇒「没装引擎」当场不算数
- provider 组 4 条：档指上 ⇒ 作废；真失败族负控；档没指负控；**读不到大脑面那份 ⇒ 什么都不推**（判不了 ≠ 没有）
- widget ❶′ 配置就绪 ⇒ 那条旧失败**自己收掉**；❷′ 关掉它 ⇒ 引擎那一格也清 ⇒ 重建不再回来；❸′ **负控**：真失败那一族不许被作废牵连收掉

### ❺❸ 闸级

- `node scripts/check-mobile-asr-stale-failure.mjs` ⇒ ⇒ **8/8，EXIT=0**
- `node scripts/check-mobile-asr-stale-failure.mjs --self-test` ⇒ ⇒ **11/11，EXIT=0**

### ❺❹ 真机级 —— **未测到**（如实记，不是「测不过」）

**缺什么数据**：① 真机 APK 上「配好 ASR 之后那条告警收掉」的实际渲染；
② 改档那一瞬间，屏上那块是否当场收掉；③ 手动关掉之后换页／冷启，它是否
不再回来。

**补测条件**＝编 APK（本机 **Windows 开发者模式未开** ⇒ 插件 symlink 那一步
被拦 ⇒ ⇒ 出包受阻）＋ 装机 ＋ `adb` 实测。⇒ ⇒ 本机 `adb` 当前未连设备。

### ❺❺ CI 级 —— 未测到（本刀**零推送**，远端 Actions 读数等它跑完）

---

## ❻ 真因本身有一半在脑仓那一侧（如实交代）

- 「这台大脑没装语音识别引擎」这个**真因**由脑仓抛出：`C:\Projects\iBLOC\
  encephalon\src\api\voice.rs:908` `select_asr` ⇒ `:961` 推 `capability
  default 'asr'`；`src\api\lobe_manifest.rs:286` `registered` 映射、`:313`
  `Capability::Asr => asr_registry.list_registered()`
- ⇒ ⇒ **那一侧本刀只取证、没改**（跨仓那一格归 neuron／端脑的刀）
- ⇒ ⇒ **Dart 侧能做的是**：让「配置已经就绪」这件事**作废**那条不再成立的
  失败 ⇒ ⇒ 这一刀做的就是它

---

## ❼ 与「错误弹窗统一」那一刀的交界（**只交边界，不抢活**）

本刀顺带实读到的**提示面数量**（供那把刀用；**结论归那把刀**）：

| 面 | 命中数 | 文件数 |
|---|---|---|
| `ErrorReporter.report/notify/notifyMessenger(` | **139** | 43 |
| `showSnackBar(`／`SnackBar(` | **78** | 22 |
| `showDialog(`／`AlertDialog(`／`Dialog(` | **73** | 24 |
| `showModalBottomSheet(`／`BottomSheet(` | **4** | 3 |
| `Banner` 一族（`ConfigSaveErrorBanner` 等） | **14** | 4 |

⇒ ⇒ **两条既有纪律（本刀沿用，不另造）**：❶ **A2UI 面只有一条承载**
（`scripts/check-mobile-single-a2ui-carrier.mjs`）；❷ **告警卡停泊在底部**
是 2026-12-04 用户裁定的结果（不许改回压状态栏那条）。

⚠️ **本刀明确不碰**：告警卡的**位置／样式／文案／出口**、SnackBar 的
统一、组件库（`shadcn_ui` ＋ `a2ui_flutter`）的选型 ⇒ ⇒ 全部归那一刀。