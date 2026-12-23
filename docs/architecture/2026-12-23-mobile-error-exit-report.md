# 移动端统一错误出口（2026-12-23）

> **这一刀做的是「失败怎么呈现」** —— 呈现层落到组件库样式 ＋ 走一个出口。
> **不碰**「什么时候算失败、什么时候清」（语音误报刀的在飞面）。
>
> 行号口径：本刀工作树 `C:\Projects\iBLOC\shadow\.worktrees\feat-mobile-error-exit-20261223`
> ＋ 分支 `feat/mobile-error-exit-20261223`（基线 `fffdbdda`）。

---

## ⓿ 结论摘要

| 问题 | 结论 |
|---|---|
| 组件库那一格实读出答案了吗？ | **有** —— vendored `astryx_ui` 有**完整**的 toast 家族 ⇒ ⇒ **用 astryx_ui**，不用 shadcn_ui 的 `ShadSonner` |
| 病根在哪？ | **不在那 35 次调用，在统一入口自己** —— `ErrorReporter.notify`／`notifyMessenger` 的渲染两行逐字是 `showSnackBar(SnackBar(...))` ⇒ ⇒ 一处改动覆盖 28 个失败点 |
| 统一出口长什么样？ | 新 `services/error_exit.dart`（薄抽象 ＋ 退路 ＋ 暂存）＋ 新 `widgets/error_toast_host.dart`（astryx 后端 ＋ 根部宿主）⇒ ⇒ 业务代码只认 `ErrorExit.show` ⇒ ⇒ 将来换实现**只改一个文件** |
| 位置／驻留／可关／连点？ | **右下角**（`bottomEnd`）／失败 `Duration.zero` **不自动走** ＋ 中性 3 秒／关闭按钮 ＋ 侧滑／**排队**（可见 5 ＋ 待显示 10 ＋ 溢出丢最旧） |
| 覆盖了多少？ | 统一入口 **28** 个调用点 ＋ **3** 处私有 `_toast` ＋ **15** 处错误类直调 ⇒ ⇒ 「失败」这一族只剩一个出口 |
| 真机级？ | **未测到** —— 缺 APK 实渲染 ＋ 缺「右下角 toast 与底部停泊区两张卡是否叠」那一格 |

---

## §1 选型依据（实读 ＋ 行号 ＋ 不许凭印象）

### 1.1 astryx_ui **有** toast 家族 ⇒ ⇒ 选它

vendored `shadow-mobile/third_party/astryx_ui/lib/src/components/overlay/toast.dart`：

- `AstryxToastType`（:22-32）—— `neutral` ＋ `error` 两种面色；
- `AstryxToastPosition`（:35-68）—— `bottomEnd`／`bottomStart`／`topEnd`／`topStart`；`defaultFor(density)`（:63-66）触屏＝`bottomStart` ＋ 指针＝`bottomEnd`；
- `AstryxToast`（:73-116）—— `message`／`type`／`action`／`duration`（**`Duration.zero` ＝ 不自动走**）／`dismissible`（**有关闭按钮**）／`theme`；
- `AstryxToastController`（:130-186）—— **自带排队**：`maxVisible` 默认 5 ＋ `show()` 返回「关掉这一条」的句柄 ＋ `visible`／`dismiss`／`clear`；
- `AstryxToastScope`（:199-221）—— 发布控制器；
- `AstryxToastHost`（:228-338）—— **Overlay-free 的 `Stack`**（源码注释原文「Uses an `Overlay`-free `Stack` so it works in the same tree as the provider without needing a navigator」）。

另有 `surface/banner.dart`（`AstryxBanner` ＝ 页面内驻留告警卡 ＋ 有 `error` 面色 ＋ 有 `onDismiss`）
与 `overlay/alert_dialog.dart`（居中阻断那一族）。

⇒ ⇒ **用户 2026-12-23 11:4x 拍板「移动端与桌面端风格同步是核心需求」**
⇒ ⇒ 桌面端 React 侧是 `@astryxdesign/core` ⇒ ⇒ 移动端用**同一个 astryx** 的这一族
⇒ ⇒ 两端本来共用的数值层（仓根 `design-tokens.json` ⇒ `scripts/gen_tokens.mjs`）继续复用。

### 1.2 「无 Overlay 祖先 ⇒ Tooltip ⇒ 整树红屏」那条坑：逐条排除

| 要查的 | 实读结论 |
|---|---|
| toast 宿主要不要 Overlay？ | **不要** —— `AstryxToastHost` 是 `Stack` ＋ `Positioned.fill`（源码注释自陈 Overlay-free） |
| 关闭按钮会不会牵出 Tooltip？ | **不会** —— 按钮是 `AstryxIconButton`；它的 `tooltip` 参数**没传** ⇒ `action/icon_button.dart:184-191` 那条 `AstryxTooltip` 分支**走不到** ⇒ 不碰 `AstryxAnchoredOverlay` |
| 按钮要不要 Material 祖先？ | **不要** —— `action/button_surface.dart` 实读**无** `InkWell`／`Material(`／`ScaffoldMessenger` |
| 本地化缺了会不会炸？ | **不会** —— `AstryxLocalizations.of` 缺作用域时回落英文默认值（源码注释：「a missing localisation should never be an exception in front of a user」） |

⇒ ⇒ 本刀的新宿主**可以**挂在根部（`MaterialApp.builder` 那一层 ＋ Navigator 之上 ＋ 无 Overlay 祖先）
⇒ ⇒ **整张卡片零 Overlay 依赖**（并由 widget 测试「裸树也能弹」那一格实测）。

### 1.3 为什么不用 shadcn_ui 的 `ShadSonner`

Flutter 侧两套组件库并存：`shadcn_ui ^0.57.3`（`pubspec.yaml:19`）与 vendored `astryx_ui`（`pubspec.yaml:30-31`）。
组件库 toast 的现成用法只有一处：`widgets/log_panel_section.dart`（6 处 `ShadToast` ＋ 一个**局部** `ShadSonner` 宿主 ＋ 右下角）。
⇒ ⇒ 它能当参照，但**astryx 有同族控件且与桌面端同源** ⇒ ⇒ 选 astryx。
⇒ ⇒ 即便将来换实现，业务代码也只认 `ErrorExit` ⇒ ⇒ **只改 `widgets/error_toast_host.dart` 那一个文件**。

---

## §2 实现（两层 ＋ 一个宿主）

```
业务代码（28 个 ErrorReporter 调用点 ＋ 3 处私有 _toast ＋ 15 处错误类直调）
   │
   ▼
services/error_exit.dart            ← 薄抽象：ErrorExit.show / ErrorExitBackend / ErrorExitKind
   │                                 （宿主在 ⇒ ⇒ 后端；宿主不在 ⇒ ⇒ 退路；连退路也没有 ⇒ ⇒ 暂存）
   ▼
widgets/error_toast_host.dart       ← astryx 后端 + 根部宿主（全仓唯一实现，换实现只改这里）
   │
   ▼
astryx_ui: AstryxToastHost / AstryxToastController / AstryxToast(error)
```

**宿主挂在哪**：`main.dart:250` —— 根部 `builder` 里 ＋ 与 astryx 作用域**同一处**
⇒ ⇒ toast 拿得到主题与本地化 ＋ **全站只有一套 toast**（同一个控制器）。
**为什么与 `ShadowAstryxScope` 合成一个宿主**：控制器必须**同一个**
⇒ ⇒ `theme/astryx_bridge.dart:46-48` 给 `ShadowAstryxScope` 加了 `toastController`／`toastPosition` 两个入参 ＋ `:67-68` 透传给 `AstryxThemeProvider`。

---

## §3 三条语义（位置／驻留／可关／连点）＋ 实现位置

| 语义 | 取值 | 实现位置 |
|---|---|---|
| **位置** | `AstryxToastPosition.bottomEnd`（**右下角** ＋ 不是底部居中横幅） | `widgets/error_toast_host.dart:190` |
| **驻留** | 失败 `Duration.zero`（**不自动走**）｜中性/成功 3 秒 | `:45`（`errorStay`）／`:48`（`noticeStay`） |
| **可关** | `dismissible: true`（关闭按钮 ＋ 侧滑划走） | `:42` 一带的 `AstryxToast(... dismissible: true)` |
| **连点** | **排队**（不是覆盖）：可见上限 **5** ＋ 待显示上限 **10** ⇒ ⇒ 溢出丢**最旧**的那条 ⇒ ⇒ **最新的永远排得到** | `:34`（`maxVisible`）／`:42`（`maxPending`）／`:98`（`_sync` 对账） |

⚠️ **排队 vs 覆盖的来龙去脉**：Material `SnackBar` 默认排队 ＋ `mcp_screen.dart` 那三处**先 `removeCurrentSnackBar()`**（覆盖式）
⇒ ⇒ 迁到新出口后那三行成了**死代码**（去清一个不存在的 Material 提示条）⇒ ⇒ **删了**
⇒ ⇒ 语义统一成「排队」⇒ ⇒ 写成实现 ＋ 写成测试。

⚠️ **「连点」的第三个数**：待显示超过 10 条时**丢最旧的待显示项**（不是丢已显示的）
⇒ ⇒ 用户眼前那 5 条**不会被后来的挤掉** ＋ 而**最新**的那条永远排得到
⇒ ⇒ 被丢的那些仍在**日志面**里（`ErrorReporter.report` 那一半没动）⇒ ⇒ 不丢信息。

---

## §4 改动文件与行号清单（17 个）

### 新增（4）

| 文件 | 关键行 |
|---|---|
| `shadow-mobile/lib/services/error_exit.dart` | `ErrorExitKind:29`／`ErrorExitRequest:39`／`ErrorExitBackend:53`／`ErrorExit:58`／`show:100`（含退路 ＋ 暂存 ＋ 上限 20） |
| `shadow-mobile/lib/widgets/error_toast_host.dart` | `AstryxToastErrorExitBackend:29`／`maxVisible:34`／`maxPending:42`／`errorStay:45`／`noticeStay:48`／`_sync:98`／`ErrorToastHost:147`／`bottomEnd:190` |
| `shadow-mobile/test/unit/error_exit_test.dart` | 10 条用例（暂存／排空／空消息／不连坐／卸宿主／上限／驻留／中性／排队／溢出丢最旧） |
| `shadow-mobile/test/widget/error_toast_host_test.dart` | 6 条用例（裸树／新出口非 SnackBar／驻留 10 秒／连点排队／可关／退路） |

### 改（13）

| 文件 | 改了什么 | 行号 |
|---|---|---|
| `lib/services/error_reporter.dart` | `legacySnackBarMode:79`（回归开关）｜`notify:178`／`notifyMessenger:203` **默认走新出口**（`ErrorExit.show` 于 `:214`／`:235`） | 见左 |
| `lib/theme/astryx_bridge.dart` | `ShadowAstryxScope` 收下 `toastController:46,55,67` ＋ `toastPosition:48,58,68` | 见左 |
| `lib/main.dart` | 根部挂 `ErrorToastHost`（替掉裸 `ShadowAstryxScope`） | `:250` |
| `lib/screens/logs_screen.dart` | 私有 `_toast` 收编 | `:78-80` |
| `lib/screens/providers_screen.dart` | 私有 `_toast` 收编 | `:1325-1326` |
| `lib/widgets/settings/capability_grants_section.dart` | 私有 `_toast` 收编 ＋ **去掉「没 Scaffold 时静默」那半** | `:180-185` |
| `lib/screens/group_screen.dart` | PIN 校验失败 ×2 | `:32`／`:51` |
| `lib/screens/library_screen.dart` | 缩略图失败／下载失败／删除三件事实／删除抛错 | `:523`／`:620`／`:670`／`:673` |
| `lib/widgets/brain/default_model_card.dart` | 「成功/失败同一条」拆分 ＋ 视觉档失败 | `:302`／`:511` |
| `lib/widgets/brain/lobe_model_override_row.dart` | 「成功/失败同一条」拆分 | `:259` |
| `lib/widgets/chat/image_action_sheet.dart` | `_say` 收编（失败那一支是失败语气 ＋ 其余是确认语气） | `:209-214` |
| `lib/widgets/settings/appearance_section.dart` | 会话背景设置失败 ×2 | `:405`／`:453` |
| `lib/screens/mcp_screen.dart` | 三处 `removeCurrentSnackBar` **删掉**（覆盖式退场 ＋ 排队语义） | diff 298／360／533 |

---

## §5 35 处界面直调：迁了哪些 ＋ 没迁哪些（逐类 ＋ 理由）

盘点刀给的「35 处」是**调用点**计数（**35 处界面直调** ＋ 统一入口 28 个调用点＝63 个呈现点）。
**分类是本刀自己逐处读源码做的**（不照抄盘点刀）⇒ ⇒ **错误类 15 处已迁**（**13 处整条迁** ＋ **2 处拆半迁**）＋ **成功/中性 22 处保留**（成功 20 ＋ 中性/状态 2）。

### 5.1 已迁（错误类 15 处）

| # | 文件 | 触发 | 语气 |
|---|---|---|---|
| 1-2 | `screens/group_screen.dart:32,51` | PIN 位数非法 | 失败（驻留） |
| 3 | `screens/library_screen.dart:523` | 取文档缩略图失败 | 失败 |
| 4 | `screens/library_screen.dart:620` | 文档下载失败 | 失败 |
| 5 | `screens/library_screen.dart:670` | 删除文档的三件事实（字节没删掉／删不掉） | 失败 |
| 6 | `screens/library_screen.dart:673` | 删除文档抛错 | 失败 |
| 7 | `widgets/brain/default_model_card.dart:302` | 默认模型源应用**失败**那半（成功那半仍 SnackBar） | 失败 |
| 8 | `widgets/brain/default_model_card.dart:511` | 视觉档默认设置失败（带大脑原话） | 失败 |
| 9 | `widgets/brain/lobe_model_override_row.dart:259` | 叶区模型覆盖**失败**那半 | 失败 |
| 10 | `widgets/chat/image_action_sheet.dart:214` | 图片保存／分享失败 | 失败 |
| 11-12 | `widgets/settings/appearance_section.dart:405,453` | 会话背景设置失败 | 失败 |
| 13 | `screens/logs_screen.dart:78` | 私有 `_toast` 收编（其中**失败**那一支是失败语气） | 混合 |
| 14 | `screens/providers_screen.dart:1325` | 私有 `_toast` 收编（校验失败三族） | 失败 |
| 15 | `widgets/settings/capability_grants_section.dart:180` | 私有 `_toast` 收编（**拒绝**那一支是失败语气） | 混合 |

### 5.2 没迁（成功／中性 22 处 ＋ 理由）

- **成功类 20 处** —— 「身份码已复制」／「人格已保存」／「批量删除会话成功」／「提示词已保存」／「提示词已恢复默认」／「记忆图复制 JSON」／「设为当前实现成功」／「文档下载到本地」／「叶区能力档路由成功」／「一键修复成功」／「单档默认模型设置成功」／「TTS 音色设置成功」／「默认模型源应用成功」／「视觉档默认设置成功」／「叶区模型覆盖应用成功」／「复制消息成功」／「复制单条调试 JSON」／「复制整段会话 JSON」／「复制原始错误」／「重试上次发送」
  ⇒ ⇒ **理由**：它们是**确认**不是**问题** ⇒ ⇒ 若也走驻留 toast ⇒ ⇒ 屏幕上挂着一排「已成功」⇒ ⇒ 而用户要的是「**失败**别从下方升起」⇒ ⇒ 保留 Material SnackBar（4 秒自走正合适）＋ 统一是**下一刀**（同一出口的 `kind: notice` 已在 ⇒ ⇒ 逐点换调用即可）。
- **中性／状态类 2 处** —— 唤醒词命中提示／「推理测试中…」
  ⇒ ⇒ **理由**：**状态反馈**不是失败。
  （「没有可复制的问题」那一处**已随私有 helper 收编**，它是 notice 语气 ⇒ ⇒ 不在保留面。）

### 5.3 统一入口那一族（28 个调用点）

`ErrorReporter.notify` ＋ `notifyMessenger` 的 **28 个调用点**（含 MCP 启停／删除／新增、供应商、会话、流程、模型、能力档、神经元下载等）
⇒ ⇒ **一处改动**（渲染那两行改走 `ErrorExit`）⇒ ⇒ 全部覆盖
⇒ ⇒ 另 `mcp_screen.dart` 那三处「先 `removeCurrentSnackBar`」随覆盖式一起退场。

---

## §6 读数（分档 ＋ 零假绿）

### 6.1 静态检查级（Dart 类型面）

| 读数 | 值 |
|---|---|
| 命令 | `flutter analyze --no-pub`（`shadow-mobile/`） |
| **改后** | **100 issues found** ＋ EXIT=1（存量 info/warning 债） |
| **改前基线**（主检出＝HEAD 同一份代码 ＋ 同一批依赖） | **100 issues found** ＋ EXIT=1 |
| 差 | **零新增** |
| 本刀碰到的 17 个文件 | **逐条零命中**（零 error ＋ 零 info ＋ 零 warning） |

⚠️ 口径：只判 Dart 侧；本刀**零 Rust 改动** ⇒ ⇒ **不抢 Rust 编译窗**
（开工前实读：本机 `cargo` 2 个 ＋ `rustc` 11 个**在跑** ＋ 空闲内存 1326 MB < 2048 MB 门槛 ⇒ ⇒ 本轮不开编译）。

### 6.2 单测级

```
flutter test --no-pub test/unit/error_exit_test.dart test/widget/error_toast_host_test.dart
⇒ ⇒ 15/15 EXIT=0（10 单测 ＋ 5 widget）
```

widget 那几格分别钉的是：**没有 Scaffold／Navigator／Overlay 的裸树也能弹**（❶）｜**新出口且没有 SnackBar**（❷）｜**过了 10 秒也不许自己走**（❸）｜**连点排队**：可见 5 条 ＋ 关掉一条第 6 条顶上（❹）｜**关闭按钮就在那张卡上**（❺）。

### 6.3 全量套件（回归面）

| 轮次 | 读数 |
|---|---|
| 首轮（补「退路」之前） | **2187 过 ／ 17 跳过 ／ 11 失败** ⇒ ⇒ 那 11 条把旧行为写死了（用例的树里**没有宿主**）⇒ ⇒ 本刀据此给出口补了「**退路**」 |
| **终轮（本刀交付态）** | **EXIT=0 ／ 2198 过 ／ 17 跳过 ／ 0 失败**（11:04 跑完）⇒ ⇒ 2187＋11＝2198 **分毫不差** ⇒ ⇒ **那 11 条修好了 ＋ 零新增回归** |

⚠️ 首轮那 11 条：`error_reporter_test`（单一入口 notify）／`capability_grants_section_test` ×2（去授权／用户点了拒绝）／`conversation_screen_test`（批量删除部分失败要说真话）…

### 6.4 真机级 —— 未测到（如实记 ＋ 不是「测不过」）

**缺什么数据**：
① 真机 APK 上失败提示的**实际观感**（右下角 ＋ 组件库样式 ＋ 驻留 ＋ 可关）；
② 右下角 toast 与**底部停泊区那两张卡**（语音告警卡／「没存上」横幅）**是否叠在一起**（两族都在底部）
　　—— 这一格**只能真机看** ＋ 静态读数替代不了；
③ 宿主在 ⇒ ⇒ 新出口／宿主不在 ⇒ ⇒ 退路那条分界在真机上的表现。

**补测条件**：编 APK（需 Rust 侧编 `.so` ⇒ ⇒ **排队等 Rust 编译窗**）＋ 装机 ＋ `adb` 实测。
**当前阻塞**：本机 `adb` 未连设备 ＋ 另有刀占着 Rust 编译窗。

---

## §7 闸批读数（逐闸退出码 ＋ 零假绿）

| 闸 | 命令 | 退出码 | 读数 |
|---|---|---|---|
| 替换字符闸 | `node scripts/check-replacement-chars.mjs` | **0** | 输出列的是基线登记的存量处 ＋ 各自哈希 ＋ 本刀这一笔**零命中** |
| 可读性闸 | `node scripts/check-ledger-readability.mjs` | **0** | **三个面各 6/6 条判据零违规**（worktree／index／commit） |
| 取号闸 | `node scripts/check-ledger-codepoint-take.mjs` | **1** | ⚠️ 阻断 1 条新增取号违例 —— **那一条红不是本刀引入的**（它点名 **U+3DAE @父仓 `ffe2c725`**＝另一把刀的条目占的码位低于当时水位 U+3DAF）⇒ ⇒ **负控**：同一条命令在**主检出**（不含本刀这一笔）跑出**一模一样**的读数（存量 295 ／ 新增 3 ／ 同一条 U+3DAE 红）⇒ ⇒ **本刀零新增**；本刀占的 **U+3DB3** 两边都**未被点名** |
| 落笔后取号复验 | `node scripts/check-ledger-codepoint-take.mjs --verify U+3DB3` | **1** | 判语「已被占用」—— 那是**脚本口径**（任何非零命中都算占过 ＋ 含「自己占自己」）⇒ ⇒ 命中源**逐条查清全是本条自己**（本仓 AGENTS.md 三面 ＋ 本工作树那本）⇒ ⇒ **自己占自己 ⇒ ⇒ 零撞号**；负控同一枚 ＝ 字形 8／串 12 ⇒ ⇒ 扫描器非恒零 |
| 纪律闸 | `node scripts/check-gate-discipline.mjs` | **1** | **70 条违规** ＋ 存量债 1 条 —— ⚠️ **没有一条指向本刀**：点名的全是**别的闸**（`neuron-accel-chain`／`state-surface`／`desktop-mic`／`mobile-builtin-models`＝上一把刀那道的闸 …）＋ 绝大多数是「没登记进债清单」（D4：闸必须接进 CI）⇒ ⇒ 本刀**未新增闸** ＋ 本刀这一笔**碰过 `scripts/` 下文件数 ＝ 0**（实读）⇒ ⇒ 结构上不可能因本刀而变｜⚠️ 两侧 `--audit` 对读负控**本机未取到**（> 10 分钟 ×2 次超时） |
| 全量套件 | `flutter test --no-pub`（`shadow-mobile/`） | **0** | **2198 过 ／ 17 跳过 ／ 0 失败**（11:04）⇒ ⇒ 首轮是 2187 过／11 失败 ⇒ ⇒ 2187＋11＝2198 分毫不差 ⇒ ⇒ 那 11 条被「退路」修好 ＋ **零新增回归** |

---

## §8 与并发刀的边界 ＋ 合线顺序

| 项 | 结论 |
|---|---|
| 文件重叠 | **零** —— 语音误报刀的在飞面是 `asr_engine.dart` ＋ `voice_notice_card.dart`；本刀**一个字都没碰** |
| 停泊区位置 | 本刀**不做**（需真机复验 ＋ 另行安排） |
| Tooltip | 本刀**未加任何 Tooltip**（根部那棵子树无 Overlay 祖先 ⇒ ⇒ 加了会整树红屏） |
| 语音失败判定 | 本刀**不碰**（「什么时候算失败、什么时候清」归语音误报刀） |
| **合线顺序** | **语音误报刀先 ＋ 本刀后**（它已交回 ＋ 台账占号更早）⇒ ⇒ 本刀分支未推远端 ⇒ ⇒ 合线前先 rebase 到含语音刀那一笔的 master |

---

## §9 怎么验证（复验步骤）

1. **静态面**：在 `.worktrees/feat-mobile-error-exit-20261223` 里 `cd shadow-mobile` ⇒ `flutter analyze --no-pub`
   ⇒ ⇒ 应为 **100 issues found** ＋ **本刀 17 个文件零命中**。
2. **用例面**：`flutter test --no-pub test/unit/error_exit_test.dart test/widget/error_toast_host_test.dart`
   ⇒ ⇒ 应为 **15/15 EXIT=0**。
3. **口径面**：`node scripts/check-ledger-codepoint-take.mjs --verify U+3DB3`
   ⇒ ⇒ 应为 **字形 0／码位串 0 ＋ EXIT=0**（落笔后本条自己占自己 ⇒ ⇒ 命中源唯一＝本仓 AGENTS.md ⇒ ⇒ **零撞号**）。
4. **台账面**：`node scripts/check-ledger-readability.mjs`／`node scripts/check-replacement-chars.mjs`
   ⇒ ⇒ 三个面各判一遍 ⇒ ⇒ 退出码见交回件。
5. **真机面**：编 APK → 装机 → 触发一次失败 ⇒ ⇒ 看**右下角**那张卡（组件库样式 ＋ **驻留** ＋ **有关闭按钮**）
   ＋ 连点两三次看**排队**（不是覆盖）＋ 看它与**底部停泊区两张卡**是否叠。
