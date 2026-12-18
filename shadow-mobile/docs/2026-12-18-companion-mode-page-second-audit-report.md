# 陪伴模式页面 · 第二轮缺陷普查（2026-12-18）

> 事项：shadow 移动端陪伴模式。
> 上一刀（2026-12-14 U+3B85）＝「陪伴模式 —— 而这一刀真正的收获：『陪伴模式』不是一页，是聊天页里的一种形态」；
> 上一刀（2026-12-18 U+3B83）＝「陪伴模式打开视频不工作」。
> **这一刀** ＝ 事情两半都已落地之后，**再做一轮陪伴模式页面的缺陷普查**，把找到的**真缺陷**修掉、落判据、落读数、落台账。

---

## §0 结论

- **这一刀落了 4 条真缺陷**（全是「失败长得像成功」那一族），并落 **13 条新判据**（单元 9 ＋ widget 4），**13/13 绿**。
- **另有 2 条查过但判定不改**（一条与**既有判据**冲突、一条两种读法都说得通）—— 依据见 §3。
- **编译级读数零新增**：flutter analyze 本刀 **101** ＝ master 基线 **101**；test/unit **1358 过／15 跳／0 红**（基线 1349，**+9**＝本刀新判据）；test/widget **614 过／1 跳／0 红**（基线 610，**+4**）。
- **闸读数**：十道相关闸里 **8 道绿**，**2 道红但与基线逐条相同**（零新增）—— 详见 §4.3。
- **本刀没有编正式包、没有装机** —— 这一格**欠着**，逐条写在 §5（不假绿）。

---

## §1 普查范围与读法

这一刀**不是**重做上一刀的两半（头像入口 ✅ 已落地、陪伴模式页面分析与优化 ✅ 已落地），而是**再扫一遍页面本体**：

| 读的面 | 文件 |
|---|---|
| 入口 | shadow-mobile/lib/widgets/chat/companion_mode_entry.dart |
| 陪伴条（页面的输入面） | shadow-mobile/lib/widgets/chat/long_conversation_bar.dart |
| 对话形态那一档 | shadow-mobile/lib/providers/conversation_mode_provider.dart |
| 陪伴回路 | shadow-mobile/lib/providers/companion_loop_provider.dart |
| 聊天那条（失败横幅那一格） | shadow-mobile/lib/providers/chat_provider.dart |
| 接线 | shadow-mobile/lib/widgets/chat/local_chat_view.dart、shadow-mobile/lib/screens/chat_screen.dart |

**读法**：逐个读「界面那一格说的」与「状态里真的」对不对得上；凡是「界面说 A、实际是 B」的地方，都是这一族。

---

## §2 四条真缺陷（逐条）

### ❶ 「退出陪伴」这一格**没有失败出口** ⇒ ⇒ 用户被卡在陪伴模式里、零提示

- **现象**：在陪伴模式开着视频时点「退出」（陪伴条上的键盘钮／右上角那枚头像）⇒ ⇒ 若相机那一步抛异常 ⇒ ⇒ **界面留在陪伴模式**，用户点了没反应、**零提示** ⇒ ⇒ 失败长得像成功。
- **根因（到行）**：
  - conversation_mode_provider.dart:384 的 closeVideoConversation() 以前是**裸 await** ⇒ ⇒ 相机插件一抛，异常一路甩给调用方；
  - conversation_mode_provider.dart:337 的 startMessageMode() **没有** try/catch ⇒ ⇒ 异常 ⇒ ⇒ 那一行 state = state.copyWith(mode: ConversationMode.message …) **永远执行不到** ⇒ ⇒ 模式永不翻回；
  - 两条退出入口**各写各的**：陪伴条那枚键盘钮与右上角那枚头像各自调 startMessageMode()，其中一条**连 await 都没有** ⇒ ⇒ 异常变成 unhandled async error ⇒ ⇒ 用户**同样什么都看不到**。
- **改法**：
  ❶ closeVideoConversation() **逐段兜住**、**不甩异常**，并且**按实际结果**写态：相机没还回去 ⇒ ⇒ videoState **保持原样**（不许写「已关」）＋ 失败**说真话**；返回值改成 Future<bool>（还回去了没）。
  ❷ startMessageMode() 每一段自己兜住，**一定**翻回打字态；**删掉**那里无条件写的 videoState: VideoState.off（相机没还回去时写「已关」＝说假话）。
  ❸ **新** widgets/chat/companion_mode_exit.dart:22 的 exitCompanionMode(ref) —— **一份实现**，两条退出入口都走它；失败**递到聊天那条的红横幅**（chat_provider.dart:2574 新 reportFailure）⇒ ⇒ 陪伴条拆了以后那一格没人看了，写那儿＝没写。
- **判据**：test/unit/companion_mode_page_audit_test.dart ❶ 组 **3 条**（相机还不回去仍翻回打字态／还回去了干净退出／closeVideoConversation 不甩异常）。

### ❷ 陪伴条上**只显示一处失败**，别的失败被它吞掉

- **现象**：陪伴条那一格只有**一句**话 ⇒ ⇒ 相机那一档一旦有错 ⇒ ⇒ 「麦克风哑了」「VAD 打不通」「大脑没在服务」**三样全被吞掉** ⇒ ⇒ 界面写着「相机不可用」⇒ ⇒ 而陪伴模式其实**已经失聪** ⇒ ⇒ 失败长得像成功。
- **根因（到行）**：long_conversation_bar.dart 以前是 anyError ?? brainMessage ?? phase（anyError = convError ?? loop.error）⇒ ⇒ **单句** ⇒ ⇒ 优先级一刀切；而**有族码**的那条分支里**只**画了相机 ⇒ ⇒ 连回路自己的失败**都不显示**。
- **改法**：long_conversation_bar.dart:239 起改成**失败清单** errorLines（族文案 ＋ 原文 ＋ 回路 ＋ 大脑），**一句一行、互不吞**；没有失败时才显示阶段文案（老句子一个字不改）。
- **判据**：test/widget/companion_mode_page_audit_test.dart ❶ 组 **3 条**（相机错＋回路错 ⇒ ⇒ 两句都在／只有回路错 ⇒ ⇒ 那一句在／一处错都没有 ⇒ ⇒ 阶段文案照旧）＋ ❷ 组 **1 条**（失败清单里**有**大脑那一格）。

### ❸ 进陪伴时，**上一段那已经不成立的旧错**还挂着

- **现象**：上一段陪伴开视频失败（相机被占着）⇒ ⇒ 那句「相机不可用」留在态里 ⇒ ⇒ 退出陪伴、**再进** ⇒ ⇒ 那句错**还在** ⇒ ⇒ 而视频那一档**根本没开** ⇒ ⇒ 界面说了一个**已经不成立的失败**（说假话那一族）。
- **根因（到行）**：conversation_mode_provider.dart:312 以前 startConversationMode() 不碰 errorMessage ⇒ ⇒ 旧错一路带进下一段。
- **改法**：进陪伴时，**视频那一档已经关了** ⇒ ⇒ 那句错**已经不成立** ⇒ ⇒ **收走**；而视频**还开着**的时候**不许**清（它**现在**还成立）。
- **判据**：test/unit/companion_mode_page_audit_test.dart ❸ 组 **2 条**（关了 ⇒ ⇒ 收走／还开着 ⇒ ⇒ 不许清）。

### ❹ 麦克风权限被拒 ⇒ ⇒ 失败文案是**硬编码英文**

- **现象**：中文界面下，顶部红横幅冒的是英文 Microphone permission denied ⇒ ⇒ 违反本仓既有规矩「**说真话也要说对语言的真话**」（2026-12-13 那一刀把陪伴模式的失败文案全改成 l10n，这一格是**漏网**的那一条）。
- **根因（到行）**：chat_provider.dart:801 以前写死 errorMessage: Microphone permission denied。
- **改法**：走 l10n 新键 micPermissionDenied（zh／en 各一）；**另**新 companionModeCameraReleaseFailed（带 reason）与 companionModeExitFailed（带 reason）两键，供 ❶ 用。
- **判据**：test/unit/companion_mode_page_audit_test.dart ❹ 组 **2 条**（源码里不许再有那句硬编码英文／三条新键两个语言面都在）。

---

## §3 两条「查过、判定**不改**」（带依据）

### ❺ 入口**连点两下** ⇒ ⇒ 进一半退一半 —— **既有行为，有判据钉着**

- 现象：这一枚钮是**切换**（进／出）⇒ ⇒ 连点两下 ⇒ ⇒ 第一下进、第二下出 ⇒ ⇒ 问候说了两次、麦开了又关。
- **不改的依据**：test/widget/long_conversation_test.dart 的「**再点一次那枚陪伴模式入口 ⇒ ⇒ 换回打字输入框**（对话内容仍在）」**就是钉这个行为的判据** ⇒ ⇒ 改它＝改一条已交付的判据 ⇒ ⇒ **不改**。
- 我一度实现了「400ms 防连点」，发现会**判红**既有判据 ⇒ ⇒ 已**回退**（companion_mode_entry.dart 仍是 ConsumerWidget）。

### ❻ 跨次陪伴的**回合数不清零** —— **两种读法都说得通**

- 现象：这一段陪伴还没陪过，标识条却写着上一段的「第 N 轮」。
- **不改的依据**：test/widget/companion_mode_test.dart 的「**陪过几轮 ⇒ ⇒ 回合数看得见**」把 turns 当成**回路**的属性（假件在**进陪伴之前**就摆好 turns: 3，进陪伴后仍要看得见）⇒ ⇒ 要改它就得改一条已交付的判据；且「累计陪伴轮数」与「这一段的轮数」**两种读法都说得通** ⇒ ⇒ **不改**，如实报出。

---

## §4 读数（逐条与基线比）

### §4.1 编译级

| 读数 | 本刀 | master 基线（90a87233） | 判定 |
|---|---|---|---|
| flutter analyze --no-pub | **101 issues** | **101 issues** | **零新增**（逐条集合比：新增 0 ／ 消失 0） |

> ⚠️ **基线怎么取的**：同机同 SDK，工作树 feat-auto-20261218-3a7a7920（＝ master 90a87233）跑同一条命令 ⇒ ⇒ 逐条集合比。
> ⚠️ 本刀开新工作树时 flutter pub get 把 pubspec.lock 的镜像 URL 与 9 个包的版本改了（material_ui 1.13.0 → 1.14.0 等）⇒ ⇒ **该文件本刀不提交**（逐路径 git add，不带它）⇒ ⇒ master 上的锁文件**一个字没动**；两边包的解析版本虽不同 ⇒ ⇒ **analyze 逐条集合仍完全一致** ⇒ ⇒ 这一格的结论不受影响。

### §4.2 判据级

| 读数 | 本刀 | master 基线 | 判定 |
|---|---|---|---|
| flutter test --no-pub test/unit | **1358 过／15 跳／0 红** | 1349 过／15 跳／0 红 | **+9 ＝ 本刀新判据**（单元 9 条），零新增红 |
| flutter test --no-pub test/widget | **614 过／1 跳／0 红** | 610 过／1 跳／0 红 | **+4 ＝ 本刀新判据**（widget 4 条），零新增红 |
| **本刀新判据单独跑** | **13/13 绿**（unit 9 ＋ widget 4） | — | 全绿 |

### §4.3 闸级

| 闸 | 本刀 | master 基线 | 判定 |
|---|---|---|---|
| check-ledger-codepoints（撞号） | **EXIT=0**（1180 条条目、零违规） | EXIT=0 | 绿 |
| check-ledger-readability（可读性） | **EXIT=0**（三面各 6/6） | EXIT=0 | 绿 |
| check-i18n-key-completeness | **EXIT=0**（1355/1355） | EXIT=0 | 绿 |
| check-l10n-generated-sync | **EXIT=0**（词表 ⇄ 生成物 五条判据全绿） | EXIT=0 | 绿（新增 3 键已重生成） |
| check-mobile-a11y-contract | **EXIT=0** | EXIT=0 | 绿 |
| check-mobile-test-assertions | **EXIT=0**（恒进 0 ／ 假绿 0） | EXIT=0 | 绿 |
| check-android-release-registrant | **EXIT=0**（23 插件／dev 插件 0） | EXIT=0 | 绿（生成物 sha256 26B14EE7… 与上一刀记录**逐字一致**） |
| check-replacement-chars | **EXIT=1**（未登记 3 处） | EXIT=1，同 3 处（父仓 AGENTS.md 两处 ＋ shadow-desktop/…/client.rs 一处） | **红＝基线**（属别的刀那一族，本刀不代改） |
| check-ledger-codepoint-take（取号纪律） | **EXIT=1**（138 条新增取号违例） | **EXIT=1，同样 138 条** | **红＝基线**（存量债，本刀零新增） |
| check-failure-masking | **EXIT=1**（4 处 catch (_)） | **EXIT=1，同样 4 处**（含 companion_loop_provider.dart:274） | **红＝基线**；本刀新写的 catch **都用了异常对象** ⇒ ⇒ 不进 D1 |

---

## §5 没测到的格子（逐条，**不假绿**）

| 格子 | 状态 | 为什么没测 |
|---|---|---|
| **真机四格**（进陪伴／退出陪伴／相机那档在陪伴模式里的表现／失败横幅在真机上的样子） | **未测** | 本刀**没有编正式包、没有装机** ⇒ ⇒ 这一格**没有读数**；改动面是逻辑与文案层，**单元＋widget 判据**覆盖的是同一批语义 |
| **相机插件真抛异常时的退出陪伴** | **未测（真机级）** | 判据用**注入的假采集器**（releaseCamera 抛 StateError）证明「不卡死 ＋ 说真话」；真机上让相机插件抛异常**不可稳定复现** ⇒ ⇒ 那一格欠着 |
| **「大脑没在服务」那一格在真机上与别的失败同屏** | **未测（真机级）** | 判据钉住「失败清单里**有**它」（源码级）＋ 纯函数 companionBrainDown 已被既有判据覆盖；要真机上同时摆出「大脑停了」＋「麦克风哑了」，需要真的把大脑停掉 ⇒ ⇒ 那一格欠着 |
| **正式包 sha256／装机 firstInstallTime 不变** | **未测** | 本刀**没编包**；上一刀（U+3B83）已给过那一族的正式包读数 |
| **移动端 CI 编 APK** | **仍空** | 移动端 CI 仍不编 APK（不是本刀造成） |
| **旧包 vs 新包受控 A/B** | **未做** | 装回去要卸载 ⇒ ⇒ 数据会丢 ⇒ ⇒ 需用户点头 |
| **对话形态那一档的 errorCode（海马体族码）** | **未取** | 那一族码只在建会话失败时写 ⇒ ⇒ 陪伴模式的相机/回路失败**没有族码** ⇒ ⇒ 失败清单里那一行显示的是**原文** |

---

## §6 可核依据

- **改动面**（逐路径提交，git add -A 未用）：
  - shadow-mobile/lib/providers/conversation_mode_provider.dart（startConversationMode 收旧错 ＋ startMessageMode 逐段兜住 ＋ closeVideoConversation 逐段兜住并按实际结果写态）
  - shadow-mobile/lib/providers/chat_provider.dart（麦克风权限文案走 l10n ＋ 新 reportFailure）
  - shadow-mobile/lib/widgets/chat/long_conversation_bar.dart（失败清单一行一句 ＋ 退出走那一份）
  - shadow-mobile/lib/widgets/chat/companion_mode_entry.dart（退出走那一份）
  - shadow-mobile/lib/widgets/chat/companion_mode_exit.dart（**新** —— 退出陪伴的**一份实现**）
  - shadow-mobile/lib/l10n/app_zh.arb ／ app_en.arb（**新 3 键**）＋ shadow-mobile/lib/generated/l10n/（flutter gen-l10n EXIT=0）
  - shadow-mobile/test/unit/companion_mode_page_audit_test.dart（**新** —— 9 条）
  - shadow-mobile/test/widget/companion_mode_page_audit_test.dart（**新** —— 4 条）
  - shadow-mobile/AGENTS.md（本刀的台账条目）
  - shadow-mobile/docs/2026-12-18-companion-mode-page-second-audit-report.md（本报告）
- **台账**：本条落在**移动端面**（shadow-mobile/AGENTS.md）⇒ ⇒ 父仓面**不落**（这一刀只动移动端）。
- **取号**：官方 scripts/check-ledger-codepoint-take.mjs --next（移动端面，水位 U+3B8F，候选 8 枚）＋ --verify 逐枚双查 ⇒ ⇒ **8 枚全 0／0** ⇒ ⇒ 取**最高**的一枚双零 ⇒ ⇒ **U+3B98**。
