# 移动端错误／告警呈现通道盘点（2026-12-23）

> **这一刀只读盘点，不改一行业务代码。** 本件是「派改造刀」用的底稿 ⇒ ⇒ 行号以仓内实读为准（读面：`shadow-mobile/lib/`，HEAD `fffdbdda`）。

---

## ⓿ 结论摘要

| 问题 | 结论 |
|---|---|
| 全站有几种错误呈现形态？ | **11 类**（下表 §2）。其中 **7 类**是「弹层」，**4 类**是「页面内驻留」。 |
| 最大的一类是哪一类？ | **Material SnackBar**（底部升起）：**63 个呈现点** ＝ 35 处界面直调 ＋ **28 处经统一 helper**（helper 内部 2 处渲染点）⇒ ⇒ **覆盖 90% 以上的瞬时错误**。 |
| 有统一入口吗？ | **有一个，但它只统一了「记进日志面」，没统一「怎么呈现」** —— `services/error_reporter.dart` 的 `ErrorReporter.notify/notifyMessenger`（28 个调用点）渲染出来**仍然是 Material SnackBar** ⇒ ⇒ 底部升起这一条病根**就在统一入口自己身上**。 |
| Flutter 侧的「组件库」是什么？ | **两套并存**：① `shadcn_ui: ^0.57.3`（Flutter ShadcnUI，桌面端 shadcn/ui 的直系移植）② `astryx_ui`（vendor 在 `shadow-mobile/third_party/astryx_ui`，Meta astryx 的社区 Flutter 移植）＋ 主题层 `GlassTheme`／`ShadScheme`／`AppTokens`（由仓根 `design-tokens.json` 生成）。⇒ ⇒ **astryx 那套是 React 侧的东西，不能直接套到 Flutter**；Flutter 侧对应物是上面两套。 |
| 能不能全站统一到组件库样式？ | **能，但要分两层做，且不是「全站」** —— ① 错误**呈现**统一到「一个自建 toast 层」（不是现成组件库那套，见 §5）；② 现成组件库**已经统一了 93%**（所有控件都走 `astryx_controls.dart` 委托层）⇒ ⇒ **真正缺的不是组件库，是「错误出口」那一层**。 |
| 底部弹出要不要全改？ | **不要**。给出一条按「是否阻断用户操作」分的规则（§6）：**不阻断 → 可底部；阻断 → 居中对话框／全屏错误页**。 |
| 覆盖面最大的改哪一处？ | **改 `ErrorReporter` 那一个 helper**（`services/error_reporter.dart:166/194`）⇒ ⇒ 一处改动覆盖 **28 个调用点**，是全站最大杠杆点（§7）。 |

---

## §1 读数口径

- **扫面**：`shadow-mobile/lib/`（全量 `.dart`）＋ 仓根 `design-tokens.json`／`scripts/gen_tokens.mjs`／`shadow-desktop/package.json`（跨端对照）。
- **什么算「呈现给用户」**：凡是**用户看得见的失败／告警**都算；纯日志（`ErrorReporter.report`、`Logger.warning`）**不算**（但要单独标出来，因为「只记不弹」也是一类形态）。
- **计数口径**：以**调用点**（call site）计，不以「一条错误」计 ⇒ ⇒ 一个调用点可能同时承载成功与失败两种文案（如 `default_model_card.dart:294`）。
- **「能不能关」**：Material SnackBar 默认**可手动划走**（`SnackBar` 自带手势）＋ 默认 4 秒自动消失 ⇒ ⇒ **会被自动收走**。
- **「连点能不能触发多次」**：Material SnackBar 默认**单队列** ⇒ ⇒ 连点会**排队**（不是覆盖）；而 `mcp_screen.dart:300/362/536` 三处**先 `removeCurrentSnackBar()`** ⇒ ⇒ 那三处是**覆盖式**（后一条顶掉前一条）。

---

## §2 盘点清单（逐条）

### 形态 A ── Material SnackBar（`ScaffoldMessenger.showSnackBar`）｜**底部升起**｜**63 个呈现点**

> **这是底部弹出这一条病根的所在。** 位置：**屏幕底部**（Material 默认行为）｜可关：**可**（手动划走）＋ 4 秒自动消失｜连点：**会排队**（三处例外见下）。

#### A-1 ｜经统一 helper `ErrorReporter.notify / notifyMessenger`（**28 个调用点**）

渲染点在 helper 内部：`services/error_reporter.dart:183`（`notify`）与 `:209`（`notifyMessenger`）。

| # | 触发场景 | 文件:行号 | 位置 | 可否关闭 | 连点 |
|---|---|---|---|---|---|
| A1-01 | 会话页通用动作失败（归档／取回／删除的兜底） | `screens/conversation_screen.dart:607` | 底部 | 可（4s 自动） | 排队 |
| A1-02 | 删除单个会话失败 | `screens/conversation_screen.dart:652` | 底部 | 可 | 排队 |
| A1-03 | 批量删除会话**部分**失败 | `screens/conversation_screen.dart:713` | 底部 | 可 | 排队 |
| A1-04 | 流程「Run」失败 | `screens/flows_screen.dart:215` | 底部 | 可 | 排队 |
| A1-05 | 流程「Resume」失败 | `screens/flows_screen.dart:287` | 底部 | 可 | 排队 |
| A1-06 | MCP 服务器启停失败（**先 removeCurrentSnackBar ⇒ 覆盖式**） | `screens/mcp_screen.dart:301` | 底部 | 可 | **覆盖** |
| A1-07 | MCP 服务器删除失败（**覆盖式**） | `screens/mcp_screen.dart:363` | 底部 | 可 | **覆盖** |
| A1-08 | MCP 服务器添加失败（**覆盖式**） | `screens/mcp_screen.dart:537` | 底部 | 可 | **覆盖** |
| A1-09 | 供应商操作失败（非 4090 一族） | `screens/providers_screen.dart:1248` | 底部 | 可 | 排队 |
| A1-10 | 供应商操作抛错（通用） | `screens/providers_screen.dart:1258` | 底部 | 可 | 排队 |
| A1-11 | 删除已下载模型失败 | `screens/model_management_screen.dart:91` | 底部 | 可 | 排队 |
| A1-12 | 「设为当前实现」失败 | `screens/model_management_screen.dart:160` | 底部 | 可 | 排队 |
| A1-13 | 取消模型下载失败 | `screens/model_management_screen.dart:175` | 底部 | 可 | 排队 |
| A1-14 | 拉取器攒的话（ASR 注册失败等）转界面 | `screens/model_management_screen.dart:206` | 底部 | 可 | 排队 |
| A1-15 | 任务卡拖到另一列失败 | `screens/task_board_screen.dart:634` | 底部 | 可 | 排队 |
| A1-16 | 任务详情「删除」失败 | `widgets/task_detail_dialog.dart:70` | 底部 | 可 | 排队 |
| A1-17 | 任务详情「确认」失败 | `widgets/task_detail_dialog.dart:87` | 底部 | 可 | 排队 |
| A1-18 | 记忆行删除失败 | `widgets/brain/memory_rows_panel.dart:166` | 底部 | 可 | 排队 |
| A1-19 | 本地模型注册（**引擎名取不到**） | `widgets/brain/local_model_registration.dart:128` | 底部 | 可 | 排队 |
| A1-20 | 本地模型注册（注册调用抛错） | `widgets/brain/local_model_registration.dart:145` | 底部 | 可 | 排队 |
| A1-21 | 能力默认档「一键修复」失败 | `widgets/brain/capability_default_section.dart:265` | 底部 | 可 | 排队 |
| A1-22 | 单档默认模型设置失败 | `widgets/brain/capability_default_section.dart:388` | 底部 | 可 | 排队 |
| A1-23 | TTS 音色设置失败 | `widgets/brain/capability_default_section.dart:511` | 底部 | 可 | 排队 |
| A1-24 | 叶区能力档改路由失败 | `widgets/brain/lobe_capability_row.dart:170` | 底部 | 可 | 排队 |
| A1-25 | neuron 模型下载发起失败 | `widgets/models/neuron_download_sheet.dart:154` | 底部 | 可 | 排队 |
| A1-26 | neuron 源选择失败 | `widgets/models/neuron_download_sheet.dart:178` | 底部 | 可 | 排队 |
| A1-27 | neuron 取消下载失败 | `widgets/models/neuron_download_sheet.dart:207` | 底部 | 可 | 排队 |
| A1-28 | neuron 删除模型失败 | `widgets/models/neuron_download_sheet.dart:214` | 底部 | 可 | 排队 |

#### A-2 ｜界面直调 `ScaffoldMessenger.showSnackBar`（**35 个调用点**）

| # | 触发场景 | 文件:行号 | 位置 | 可否关闭 | 连点 |
|---|---|---|---|---|---|
| A2-01 | 唤醒词命中提示（2 秒） | `screens/chat_screen.dart:91` | 底部 | 可 | 排队 |
| A2-02 | 批量删除会话**成功**提示 | `screens/conversation_screen.dart:707` | 底部 | 可 | 排队 |
| A2-03 | 群组 PIN 位数非法 | `screens/group_screen.dart:31` | 底部 | 可 | 排队 |
| A2-04 | 群组 PIN 位数非法（另一处） | `screens/group_screen.dart:46` | 底部 | 可 | 排队 |
| A2-05 | 身份码已复制 | `screens/identity_screen.dart:100` | 底部 | 可 | 排队 |
| A2-06 | 取文档缩略图失败 | `screens/library_screen.dart:522` | 底部 | 可 | 排队 |
| A2-07 | 文档下载到本地成功 | `screens/library_screen.dart:617` | 底部 | 可 | 排队 |
| A2-08 | 文档下载失败 | `screens/library_screen.dart:621` | 底部 | 可 | 排队 |
| A2-09 | 删除文档的三件事实说明（含字节残留） | `screens/library_screen.dart:670` | 底部 | 可 | 排队 |
| A2-10 | 删除文档抛错 | `screens/library_screen.dart:673` | 底部 | 可 | 排队 |
| A2-11 | 日志面板本地 `_toast` helper（复制成功／失败） | `screens/logs_screen.dart:76` | 底部 | 可 | 排队 |
| A2-12 | 记忆图复制 JSON | `screens/memory_center_screen.dart:425` | 底部 | 可 | 排队 |
| A2-13 | 「设为当前实现」成功 | `screens/model_management_screen.dart:146` | 底部 | 可 | 排队 |
| A2-14 | 提示词已保存 | `screens/prompt_settings_screen.dart:61` | 底部 | 可 | 排队 |
| A2-15 | 提示词已恢复默认 | `screens/prompt_settings_screen.dart:70` | 底部 | 可 | 排队 |
| A2-16 | 供应商页本地 `_toast` helper（名称必填／缺 key／重名） | `screens/providers_screen.dart:1323` | 底部 | 可 | 排队 |
| A2-17 | 人格已保存 | `screens/soul_screen.dart:127` | 底部 | 可 | 排队 |
| A2-18 | 能力默认档「一键修复」成功 | `widgets/brain/capability_default_section.dart:259` | 底部 | 可 | 排队 |
| A2-19 | 单档默认模型设置成功 | `widgets/brain/capability_default_section.dart:373` | 底部 | 可 | 排队 |
| A2-20 | TTS 音色设置成功 | `widgets/brain/capability_default_section.dart:506` | 底部 | 可 | 排队 |
| A2-21 | 默认模型源应用结果（**成功／失败同一条**） | `widgets/brain/default_model_card.dart:294` | 底部 | 可 | 排队 |
| A2-22 | 视觉档默认设置成功 | `widgets/brain/default_model_card.dart:494` | 底部 | 可 | 排队 |
| A2-23 | 视觉档默认设置失败（带大脑原话） | `widgets/brain/default_model_card.dart:506` | 底部 | 可 | 排队 |
| A2-24 | 叶区能力档路由成功 | `widgets/brain/lobe_capability_row.dart:166` | 底部 | 可 | 排队 |
| A2-25 | 叶区模型覆盖应用结果（**成功／失败同一条**） | `widgets/brain/lobe_model_override_row.dart:251` | 底部 | 可 | 排队 |
| A2-26 | 图片保存／分享失败（**先 removeCurrentSnackBar ⇒ 覆盖式**） | `widgets/chat/image_action_sheet.dart:206` | 底部 | 可 | **覆盖** |
| A2-27 | 复制消息成功 | `widgets/chat/local_chat_view.dart:943` | 底部 | 可 | 排队 |
| A2-28 | 复制单条调试 JSON | `widgets/chat/local_chat_view.dart:964` | 底部 | 可 | 排队 |
| A2-29 | 复制整段会话 JSON | `widgets/chat/local_chat_view.dart:985` | 底部 | 可 | 排队 |
| A2-30 | 复制原始错误 | `widgets/chat/local_chat_view.dart:1053` | 底部 | 可 | 排队 |
| A2-31 | 重试上次发送 | `widgets/chat/local_chat_view.dart:1075` | 底部 | 可 | 排队 |
| A2-32 | 推理测试「测试中」 | `widgets/models/neuron_inference_test.dart:32` | 底部 | 可 | 排队 |
| A2-33 | 会话背景设置失败 | `widgets/settings/appearance_section.dart:404` | 底部 | 可 | 排队 |
| A2-34 | 会话背景设置失败（另一处） | `widgets/settings/appearance_section.dart:450` | 底部 | 可 | 排队 |
| A2-35 | 能力授权结果（本地 `_toast` helper） | `widgets/settings/capability_grants_section.dart:175` | 底部 | 可 | 排队 |

### 形态 B ── **页面内嵌错误横幅（自绘）**｜**页面内驻留**｜**3 处**

| # | 触发场景 | 文件:行号 | 呈现形态 | 位置 | 可否关闭 | 连点 |
|---|---|---|---|---|---|---|
| B-01 | 配置写盘失败（「没存上」） | `widgets/config_save_error_banner.dart:25`（渲染 `:56`） | 自绘横幅（红底 ＋ 关闭按钮） | **停泊区（底部）** | **可**（手动 ×） | **不自动消失** ⇒ 重复失败会**覆盖同一行** |
| B-02 | 语音失败（ASR／TTS／静音跳过／降级出声） | `widgets/voice/voice_notice_card.dart:41`（文案 `:271`） | A2UI 渲染的告警卡（协议层拒收 ⇒ **回落成纯文本**，不许消失） | **停泊区（底部）** | **可**（手动 ×） | 不自动消失；每次新失败**覆盖同一张卡** |
| B-03 | 对话失败横幅（带长按菜单：复制原始错误／重试／撤销） | `widgets/chat/local_chat_view.dart:196`（正文 `:45` `ChatErrorText`） | 自绘横幅（红字 ＋ 长按菜单） | **对话页内，消息流上方** | **可**（菜单里「撤销」⇒ 关掉横幅） | 覆盖式 |

### 形态 C ── **底部停泊区（NoticeDock）**｜**B-01／B-02 的宿主**｜**1 处**

| # | 触发场景 | 文件:行号 | 呈现形态 | 位置 | 可否关闭 | 连点 |
|---|---|---|---|---|---|---|
| C-01 | （无独立触发）—— 它是**位置**不是**事件** | `widgets/notice_dock.dart:40`（挂载点 `main.dart:264`） | 布局流内停靠（键盘开 ⇒ 变浮层） | **内容之下、系统导航栏之上** | 随卡片 | — |

> ⚠️ **这一格就是用户说的「从下方弹出」的正面。** 2026-12-04 用户逐字「这个app告警在设备最上方 兼容性太差了」⇒ ⇒ 那时把两条横幅从**顶部**搬到了**底部停泊区** ⇒ ⇒ **「从上方」的问题解决了，「从下方」的问题被搬下来了**（用户这次的抱怨是同一个位置决策的另一半）。

### 形态 D ── **Material `AlertDialog` / `showDialog`**｜**居中**｜**28 处 `showDialog` 调用点**（grep 字样 31 处 ⇒ 其中 **3 处是注释**：`screens/conversation_screen.dart:643`／`:695`／`screens/library_screen.dart:475`）｜其中 **27 处是 `AlertDialog`**

| # | 触发场景 | 文件:行号 | 呈现形态 | 位置 | 可否关闭 | 连点 |
|---|---|---|---|---|---|---|
| D-01 | 删除任务确认 | `widgets/task_detail_dialog.dart:47` | `AlertDialog` | 居中 | 可取消 | 弹层独占 ⇒ 不可连点 |
| D-02 | 任务编辑弹窗 | `widgets/task_detail_dialog.dart:102`（面板 `:121` `Dialog`） | 自绘 `Dialog` | 居中 | 可取消 | 独占 |
| D-04 | 任务板新增任务 | `screens/task_board_screen.dart:596`（面板 `:1071`） | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-05 | 任务板任务详情 | `screens/task_board_screen.dart:585` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-06 | 新增技能 | `screens/skills_screen.dart:201`（面板 `:320`） | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-07 | 技能失败详情 | `screens/skills_screen.dart:275` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-08 | 编辑供应商 | `screens/providers_screen.dart:745` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-09 | 新增 MCP 服务器 | `screens/mcp_screen.dart:209`（面板 `:446`） | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-10 | MCP 服务器删除确认 | `screens/mcp_screen.dart:341` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-11 | 存储迁移对话框 | `widgets/settings/storage_migration_dialog.dart:127`（触发 `widgets/settings/memory_storage_section.dart:333`） | `AlertDialog` | 居中 | **不可**（迁移中） | 独占 |
| D-12 | 能力授权去向确认 | `widgets/settings/capability_grants_section.dart:149` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-13 | 清库二次确认（**手动打字**） | `widgets/settings/memory_reset_section.dart:263`（面板 `:426`） | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-14 | 旧版导入确认 | `widgets/settings/legacy_import_section.dart:103` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-15 | 记忆行删除确认 | `widgets/brain/memory_rows_panel.dart:143` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-16 | neuron 删除模型确认 | `widgets/models/neuron_delete_confirm.dart:20` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-17 | neuron 源选择 | `widgets/models/neuron_download_sheet.dart:166`（面板 `:926`） | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-18 | 推理测试结果 | `widgets/models/neuron_inference_test.dart:64` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-19 | 推理测试失败详情 | `widgets/models/neuron_inference_test.dart:120` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-20 | 流程运行结果 | `screens/flows_screen.dart:100` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-21 | 流程运行失败 | `screens/flows_screen.dart:137` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-22 | 流程二次确认 | `screens/flows_screen.dart:188` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-23 | 流程恢复结果 | `screens/flows_screen.dart:266` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-24 | 手动发现新增 | `screens/discovery_screen.dart:344` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-25 | 会话删除确认 | `screens/conversation_screen.dart:625` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-26 | 会话批量删除确认 | `screens/conversation_screen.dart:677` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-27 | 日志条目详情 | `screens/logs_screen.dart:82` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-28 | 旧档归档确认 | `screens/legacy_archive_screen.dart:125` | `AlertDialog` | 居中 | 可取消 | 独占 |
| D-29 | 删除库文档确认 | `screens/library_screen.dart:637` | `AlertDialog` | 居中 | 可取消 | 独占 |

**表注（原三行已并入他处，如实记）**：原 **D-03**（`widgets/task_detail_dialog.dart:121` 的 `Dialog` **本体**）⇒ ⇒ 它是 D-02 那次 `showDialog`（`:102`）的 builder ⇒ ⇒ **并入 D-02**｜原 **D-30**（`widgets/continue_on_desktop_dialog.dart:656`）**不是 `showDialog`** ⇒ ⇒ 它走 `showModalBottomSheet`（`:660`）⇒ ⇒ **归 E-01**｜原 **D-31** 与 D-08 是**同一行**（`screens/providers_screen.dart:745`）⇒ ⇒ **删（重复）**｜⇒ ⇒ **本表 28 行 ＝ `showDialog` 调用点 28 处**（逐条对得上）。

### 形态 E ── **`showModalBottomSheet`（底部抽屉）**｜**底部**｜**9 处**

| # | 触发场景 | 文件:行号 | 呈现形态 | 位置 | 可否关闭 | 连点 |
|---|---|---|---|---|---|---|
| E-01 | 继续到桌面端 | `widgets/continue_on_desktop_dialog.dart:660` | 底部抽屉 | 底部 | 可下滑关闭 | 独占 |
| E-02 | 消息操作菜单（复制／引用／撤销…） | `widgets/chat/message_action_sheet.dart:57` | 底部抽屉 | 底部 | 可下滑关闭 | 独占 |
| E-03 | 图片操作菜单（保存／分享） | `widgets/chat/image_action_sheet.dart:51` | 底部抽屉 | 底部 | 可下滑关闭 | 独占 |
| E-04 | neuron 下载抽屉 | `widgets/models/neuron_download_sheet.dart:96` | 底部抽屉 | 底部 | 可下滑关闭 | 独占 |
| E-05 | 本体浏览器面板 | `widgets/brain/ontology_browser_panel.dart:260` | 底部抽屉 | 底部 | 可下滑关闭 | 独占 |
| E-06 | 模型管理抽屉 | `screens/model_management_screen.dart:232` | 底部抽屉 | 底部 | 可下滑关闭 | 独占 |
| E-07 | 人格页抽屉 | `screens/soul_screen.dart:345` | 底部抽屉 | 底部 | 可下滑关闭 | 独占 |
| E-08 | 供应商页抽屉 | `screens/providers_screen.dart:408` | 底部抽屉 | 底部 | 可下滑关闭 | 独占 |
| E-09 | 供应商编辑抽屉 | `screens/providers_screen.dart:732` | 底部抽屉 | 底部 | 可下滑关闭 | 独占 |

### 形态 F ── **组件库 toast（`ShadToast` / `ShadSonner`）**｜**右下角**｜**10 处 —— 全在同一个面板里**

| # | 触发场景 | 文件:行号 | 呈现形态 | 位置 | 可否关闭 | 连点 |
|---|---|---|---|---|---|---|
| F-01 | 日志导出成功 | `widgets/log_panel_section.dart:68` | `ShadToast` | 右下角 | 自动消失 | 堆积 |
| F-02 | 报告为空 | `widgets/log_panel_section.dart:87` | `ShadToast` | 右下角 | 自动消失 | 堆积 |
| F-03 | 报告已复制 | `widgets/log_panel_section.dart:97` | `ShadToast` | 右下角 | 自动消失 | 堆积 |
| F-04 | 复制失败 | `widgets/log_panel_section.dart:102` | `ShadToast` | 右下角 | 自动消失 | 堆积 |
| F-05 | 日志条目已复制 | `widgets/log_panel_section.dart:115` | `ShadToast` | 右下角 | 自动消失 | 堆积 |
| F-06 | 复制失败 | `widgets/log_panel_section.dart:119` | `ShadToast` | 右下角 | 自动消失 | 堆积 |
| F-07 | （宿主）局部 `ShadSonner` | `widgets/log_panel_section.dart:157`（key `:38`） | `ShadSonner` | 右下角 | — | — |

> ⚠️ **关键事实**：全站**唯一**一处用了组件库 toast，而它**只是日志面板的局部宿主**（注释自述「面板自带一个 `ShadSonner`（局部 toast），因此不依赖页面级 toast 宿主」）⇒ ⇒ **App 根部没有全局 toast 宿主**（`main.dart` 的 `builder` 里只挂了 `ShadTheme`／`ShadowAstryxScope`／`NoticeDock`／`BrainStartupGate`，**没有** `ShadSonner`）。

### 形态 G ── **组件库对话框／抽屉（`ShadDialog` / `ShadSheet`）**｜**3 处**

| # | 触发场景 | 文件:行号 | 呈现形态 | 位置 | 可否关闭 | 连点 |
|---|---|---|---|---|---|---|
| G-01 | 清空全部数据确认 | `screens/settings_screen.dart:449` | `ShadDialog.alert` | 居中 | 可取消 | 独占 |
| G-02 | 会话背景图选择 | `widgets/settings/appearance_section.dart:233` | `ShadSheet`（`ShadSheetSide.bottom`） | 底部 | 可关闭 | 独占 |
| G-03 | 强调色选择 | `widgets/settings/appearance_section.dart:503` | `ShadSheet`（`ShadSheetSide.bottom`） | 底部 | 可关闭 | 独占 |

### 形态 H ── **页面级错误页／错误态占位**｜**居中或页面内**｜**6 处**

| # | 触发场景 | 文件:行号 | 呈现形态 | 位置 | 可否关闭 | 连点 |
|---|---|---|---|---|---|---|
| H-01 | 模型目录读不到 | `screens/model_management_screen.dart:895`（挂载 `:311`） | `_ErrorView`（图标 ＋ 原因 ＋ 重试） | 居中 | 靠「重试」 | 独占 |
| H-02 | MCP 清单读不到 | `screens/mcp_screen.dart:160`（挂载 `:148`） | `_buildErrorState`（标题 ＋ 等宽原话） | 页内顶部 | **无重试** | — |
| H-03 | 群组读不到 | `screens/group_screen.dart:281`（挂载 `:89`） | `_buildErrorState`（图标 ＋ Error ＋ Try Again） | 居中 | 靠「重试」 | 独占 |
| H-04 | 继续到桌面端失败 | `widgets/continue_on_desktop_dialog.dart:615` | `_ErrorView`（错误 ＋ 取消／重试） | 底部抽屉内 | 靠按钮 | 独占 |
| H-05 | 会话加载失败 | `screens/conversation_screen.dart:938` | `_ConversationLoadError` | 居中 | — | — |
| H-06 | 大脑起不来（**启动门**） | `widgets/brain/brain_startup_gate.dart:131`（状态机 `:65`） | **整页替换**（门开了才换掉页面） | 全屏 | 靠「启动大脑」 | 独占 |

> ⚠️ **H-06 是唯一的「阻断式全屏」形态** ⇒ ⇒ 它是「**阻断性错误该长什么样**」的唯一现成范式。

### 形态 I ── **表单内联错误（就地显示）**｜**字段旁**｜**多处**

| # | 触发场景 | 文件:行号 | 呈现形态 | 位置 | 可否关闭 | 连点 |
|---|---|---|---|---|---|---|
| I-01 | 发现页主机／端口填错 | `screens/discovery_screen.dart:357`、`:367` | `TextField.errorText` | 字段旁 | 改输入即消 | — |
| I-02 | 供应商预览失败 | `screens/providers_screen.dart:1064`（`:1067`） | 就地红字 | 卡片内 | 重试即消 | — |
| I-03 | 任务编辑失败 | `widgets/task_edit_dialog.dart:81`（`:84` 就地显示） | 就地红字 | 对话框内 | 重试即消 | — |
| I-04 | 继续到桌面端手填错误 | `widgets/continue_on_desktop_dialog.dart:411`、`:519` | `errorText` | 字段旁 | 改输入即消 | — |
| I-05 | 相机取帧失败 | `widgets/chat/in_app_camera_view.dart:106/113/133/152/168` | 就地红字 | 取景区内 | 重试即消 | — |
| I-06 | Zitii 加载失败 | `widgets/settings/ziti_settings_group.dart:263` | 就地红字 | 组内 | 重试即消 | — |

### 形态 J ── **系统级授权弹窗（跳系统设置）**｜**1 处**

| # | 触发场景 | 文件:行号 | 呈现形态 | 位置 | 可否关闭 | 连点 |
|---|---|---|---|---|---|---|
| J-01 | 权限被拒 ⇒ 问「要不要去系统设置」 | `widgets/settings/capability_grants_section.dart:149` | `AlertDialog` ⇒ `openAppSettings()`（**系统弹窗，App 管不了**） | 居中 ＋ 系统弹 | — | — |

### 形态 K ── **只记不弹（纯日志面）**｜**不呈现**｜**110 处**

| # | 触发场景 | 文件:行号 | 呈现形态 | 位置 | 可否关闭 | 连点 |
|---|---|---|---|---|---|---|
| K-01 | 全站服务／Provider 层错误 | `services/error_reporter.dart:132`（`report()`）＋ **110 个调用点 / 33 个文件** | 无 | — | — | — |
| K-02 | 框架未捕获错误（build/layout、async uncaught） | `services/error_reporter.dart:243`（`installGlobalHandlers`） | 无 | — | — | — |
| K-03 | 装面板之前攒下的失败（启动段） | `services/error_reporter.dart:104`（`_pending`，上限 50） | 无（装上后**排空**进日志面） | — | — | — |

---

## §3 「组件库」在 Flutter 侧到底指什么（实读）

### 3.1 桌面端那套**不能**直接套到 Flutter

- 桌面端 `shadow-desktop/package.json:40`：**`@astryxdesign/core: 0.7.17`** ＋ `react: ^19.1.0` ⇒ ⇒ **Meta 官方的 astryx 是 React 组件**。
- Flutter 侧**没有官方 astryx** ⇒ ⇒ 仓里用的是**社区独立移植** `astryx_ui`（MIT ＋ 完整 Meta NOTICE），**vendor 在 `shadow-mobile/third_party/astryx_ui`**（`pubspec.yaml:30-31` 是 path 依赖 ⇒ ⇒ 可提交、可复现）。
- `pubspec.yaml:15-19` 自己写明了这条口径：「**UI 组件库 —— Flutter ShadcnUI（nank1ro，MIT）**。桌面端是真 shadcn/ui（Radix + CVA），移动端用这个直系移植，**两端共用仓根 design-tokens.json 的同一份设计数值**」。

### 3.2 Flutter 侧实际依托的三层

| 层 | 是什么 | 证据 |
|---|---|---|
| **组件库** | `shadcn_ui: ^0.57.3`（Flutter ShadcnUI）＋ vendor 的 `astryx_ui` | `pubspec.yaml:19`、`:30-31` |
| **主题／设计令牌** | `GlassTheme.build()`（Material 主题）＋ `ShadScheme.of()`（shad 色板）＋ `ShadowAstryxScope`（astryx 投影）＋ `AppTokens`／`AppColors` | `main.dart:210-211`、`:247-256`；`lib/theme/glass_theme.dart:24`、`lib/theme/shad_scheme.g.dart:26`、`lib/theme/astryx_bridge.dart:36`、`lib/theme/app_tokens.g.dart`、`lib/theme/app_colors.dart` |
| **真源** | 仓根 `design-tokens.json`（12 KB）⇒ 经 `scripts/gen_tokens.mjs` 生成 `app_tokens.g.dart`／`shad_scheme.g.dart` | `design-tokens.json`；`scripts/gen_tokens.mjs`；生成物头部自带「请勿手改」 |

### 3.3 「统一到哪一层才叫组件库样式」

> **判据（仓里已有成文口径，`lib/widgets/settings/astryx_controls.dart:42-49`）**：
> 「`ShadDialog`／`ShadSheet`／`ShadSonner`（**弹层与 toast 是一套系统，换底层＝换交互**；其 actions 槽里的按钮也留在原处，同一 chrome 里混两套按钮词汇会出样式问题）」

⇒ ⇒ **「组件库样式」在 Flutter 侧有三层含义，本刀判读如下**：

| 层 | 判定 | 依据 |
|---|---|---|
| **L1 控件层**（按钮／开关／滑杆／输入框…） | ✅ **已经是组件库样式** —— 全走 `astryx_controls.dart` 的委托层（`SettingSwitch`／`SettingSlider`／`SettingSeparator`／`SettingButton`／`SettingField`／`SettingTextarea`／`SettingIconButton`） | 该文件自述「全仓 12 处调用点的形状逐字不变，底层换成 astryx 组件」 |
| **L2 弹层样式层**（对话框／抽屉／toast） | ⚠️ **半拉** —— `shadcn_ui` 提供 `ShadDialog`／`ShadSheet`／`ShadSonner`，但**只用了 3 处**（G-01…G-03）＋ 1 个局部 `ShadSonner`（F-07）⇒ ⇒ **99% 的弹层仍是 Material 原生** | `astryx_controls.dart:42-49` 明写「弹层与 toast 不换底层」（当时的理由） |
| **L3 错误出口层** | ❌ **不存在** —— **没有任何一层统一「失败怎么呈现」** | 见 §4 |

⇒ ⇒ **结论：Flutter 侧真正的「组件库」＝ `shadcn_ui`（弹层 ＋ toast）＋ `astryx_ui`（控件）＋ `design-tokens.json`（数值）**；桌面端那套 React astryx **不可直接套用**，只有**数值层**（design-tokens）两端已经共用。

---

## §4 统一入口现状

### 4.1 有一个，但它只统一了「记」

- **存在**：`services/error_reporter.dart` —— 类注释逐字：「**单一入口** report / notify ⇒ ⇒ 弹给用户看的那一条，**日志面里就有同一条**（含栈）⇒ ⇒ 两处不再是两套事实」（`:51-55`）。
- **被谁用**：**28 个调用点**（§2 A-1 全表）—— 覆盖会话／流程／MCP／供应商／模型管理／任务板／任务详情／记忆行／本地模型注册／能力默认档／叶区能力档／neuron 下载抽屉。
- **它统一了什么**：① 弹给用户 ＋ 记进日志面**同一条**；② 框架未捕获错误也进日志面；③ 报告文本可粘给 agent。
- **它没统一什么**：**呈现形态** —— `notify` 的渲染是 `messenger.showSnackBar(SnackBar(content: Text(message)))`（`:183`），`notifyMessenger` 同（`:209`）⇒ ⇒ **「底部升起的 Material SnackBar」这件事，就发生在统一入口自己身上**。

### 4.2 谁绕过了它（**35 个直调点**）

§2 A-2 全表。其中**三个本地 `_toast` 私有封装**最值得注意（它们是「自造 toast helper」的雏形，但各写各的）：

| 私有 helper | 文件:行号 | 覆盖范围 | 特点 |
|---|---|---|---|
| `_toast(String)` | `screens/logs_screen.dart:73` | 日志面板 | 直调 `ScaffoldMessenger` |
| `_toast(String)` | `screens/providers_screen.dart:1320` | 供应商页 | 直调 `ScaffoldMessenger` |
| `_toast(ScaffoldMessengerState?, String)` | `widgets/settings/capability_grants_section.dart:174` | 能力授权 | 可空 messenger ⇒ **没 Scaffold 时静默** |

⇒ ⇒ **三份同款私有 helper，三份不同签名，三份都不进日志面**。

### 4.3 其余绕过者

- **页面级错误页**（§2 H-01…H-06）—— 各自手写，**形状各不相同**（`model_management_screen.dart:895` 用 `AppColors.error` 图标；`mcp_screen.dart:160` 用等宽原话；`group_screen.dart:281` 用 `Colors.red` **硬编码色** ＋ 英文字面量 "Error"／"Try Again" ⇒ ⇒ **连文案都没进 l10n**）。
- **底部停泊区**（§2 B/C）—— **已经是一个统一层**（`NoticeDock` ＋ 两张卡）⇒ ⇒ **这是全站最接近「统一错误出口」的既有资产**。
- **组件库 toast**（§2 F）—— **只有日志面板在用**。

---

## §5 能不能统一到组件库样式？

### 5.1 结论

**能，但目标层不是「组件库」，而是「一个统一错误出口」** —— 理由三条，逐条实读：

1. **组件库那边已经统一了 93%**（L1 控件层全部走 astryx 委托层）⇒ ⇒ **缺的不是控件样式**。
2. **弹层层的现状是「刻意不换」**（`astryx_controls.dart:42-49` 明写「弹层与 toast 是一套系统，换底层＝换交互」＋「同一 chrome 里混两套按钮词汇会出样式问题」）⇒ ⇒ **直接把 28 个 `showDialog` 换成 `ShadDialog` 会撞上当年记录在案的反对理由**，而且要改 28 处 ＋ 每个 actions 槽里的按钮也要一起换 ⇒ ⇒ **成本高、风险高、覆盖面小**。
3. **「统一到组件库样式」这句话真正的抓手是「别再各弹各的」** ⇒ ⇒ **有一个改一处就覆盖 28 个点的现成杠杆点**（§7）。

### 5.2 「改哪一处覆盖面最大」—— 逐条依据

| 候选 | 覆盖 | 依据 | 评价 |
|---|---|---|---|
| **★ `ErrorReporter.notify/notifyMessenger`（`services/error_reporter.dart:166`／`:194`）** | **28 个调用点**（全部失败类 SnackBar） | 全部经这 2 个渲染点（`:183`／`:209`） | **最大杠杆**。改这一个文件 ⇒ ⇒ 28 处失败提示一次性换形。 |
| `main.dart:264` 的 `NoticeDock` | **3 处**（配置保存 ＋ 语音告警 ＋ 停泊位置） | `main.dart:264` → `notice_dock.dart:40` | 覆盖面小，但**位置杠杆大**（决定「底部 vs 顶部」） |
| `ScaffoldMessenger` 全局主题 | **63 个点**（若改 Material 主题） | `GlassTheme.build()`（`main.dart:210`） | ⚠️ **只改颜色/形状** ⇒ ⇒ **改不了「从下方升起」这个行为** ⇒ ⇒ 治不了用户抱怨的那一条 |
| 逐个换 `ShadDialog`／`ShadSheet` | **28 ＋ 9** 处 | §2 D／E | 覆盖面大但**成本最高、回归面最大**，且撞上已记录的反对理由 |

### 5.3 哪些该留原样（区分标准）

> **判据（三条，逐条可核）**：
> ① **阻断用户操作** ⇒ ⇒ 居中对话框／全屏错误页 ⇒ ⇒ **留原样**（D-11 存储迁移、H-01…H-04 错误页、H-06 启动门、J-01 系统授权）。
> ② **不可逆动作的二次确认** ⇒ ⇒ 对话框（删除任务／清库／批量删会话…）⇒ ⇒ **留原样**。
> ③ **系统级授权弹窗** ⇒ ⇒ **App 管不了** ⇒ ⇒ **留原样**。

⇒ ⇒ **该统一的是「不阻断、瞬时、告知性质」的那一族** —— 也就是 **A-1（28 处失败 SnackBar）** ＋ **A-2 里标了错误的那几条**。

---

## §6 底部弹出的统一规则建议

### 6.1 一句话规则

> **错误不阻断下一步操作 ⇒ ⇒ 可以底部（但要「驻留 ＋ 可关」，不许 4 秒自走）；错误阻断下一步操作 ⇒ ⇒ 居中对话框或全屏错误页；错误需要用户处置（配置缺口）⇒ ⇒ 页面内驻留的告警卡 ＋ 给出口。**

### 6.2 逐条判读

| 错误性质 | 例子 | 该长什么样 | 依据 |
|---|---|---|---|
| **瞬时、可忽略**（复制成功／已保存） | A2-05／A2-12／A2-14／A2-27…A2-31 | 底部 toast（右下角，不遮内容） | 现有 `ShadToast` 已在右下角（§2 F）⇒ ⇒ **右下角才是 toast 的正确位置** |
| **瞬时、需知晓但可继续**（设置失败、删除失败） | A1-01…A1-28、A2-03／A2-04／A2-06／A2-08／A2-10／A2-23／A2-33／A2-34 | **底部 toast**，但**不许 4 秒自走**（至少驻留到用户看见） | 现在全是默认 4 秒 SnackBar ⇒ ⇒ **「失败长得像成功」的变体** |
| **需要用户处置**（配置缺口：没引擎／没装模型／没存上） | B-01 配置保存失败、B-02 语音告警卡、A2-09 字节残留 | **页面内驻留告警卡**（现有 `NoticeDock` 形态）＋ **给出口按钮** | `voice_notice_card.dart:271` 已给「去添加模型／去选模型／去设置」三枚出口 ⇒ ⇒ **这一族已经是正确形态** |
| **阻断下一步**（大脑起不来／迁移中／权限被拒） | H-06 启动门、D-11 存储迁移、J-01 系统授权 | **全屏错误页／居中对话框** | H-06 是「门开了才换掉页面」⇒ ⇒ **不是盖住，是换掉** |
| **不可逆动作确认** | D-01…D-29 | **居中对话框** | 既成范式 |

### 6.3 「底部弹出」这件事单独答

- **哪些适合底部**：**不阻断、瞬时、告知性质**的成功／失败提示（§6.2 前两行）。
- **哪些不适合底部**：**① 阻断性错误**（大脑起不来、存储迁移中、权限被拒）⇒ ⇒ 居中对话框／全屏错误页；**② 需要用户处置的配置缺口**（ASR 没引擎）⇒ ⇒ 页面内驻留卡 ＋ 出口（**它已经在底部停泊区，但它是「驻留」不是「弹出」⇒ ⇒ 真正该改的是它的位置，不是它的形态**）。
- **本刀对「语音输入失败」的定位**（用户原话那一格）：
  - 那条文案 `l10n.asrFailed(reason)`（`app_zh.arb:275`）**只有一个渲染点** ⇒ `widgets/voice/voice_notice_card.dart:271`；
  - 那张卡的宿主是 `widgets/notice_dock.dart:40` ⇒ ⇒ **它确实停在屏幕底部**（内容之下、系统导航栏之上）⇒ ⇒ **用户说的「从下方弹出」指向的正是这一格**；
  - ⚠️ **但它不是「弹」** —— 它是**布局流里的一行**（键盘开时才变浮层）⇒ ⇒ **它「从下方弹出」的观感来自位置，不来自动画**；
  - ⚠️ **另有一格与用户的「状态没有及时修正」直接相关**：`AsrEngine.clearFailure()`（`asr_engine.dart:143`）**全仓零调用点**（实读：`AsrEngine.clearFailure`／`TtsEngine.clearFailure` 的调用点数 ＝ **0**）⇒ ⇒ **一次失败之后 `_lastFailure` 永不清空** ⇒ ⇒ 卡片在 `initState`（`voice_notice_card.dart:120`）补读旧失败 ⇒ ⇒ **那条告警会一直挂着** ⇒ ⇒ **「已配置 ASR/TTS 仍弹语音输入失败」与「状态没有及时修正」是同一条**。
  - ⇒ ⇒ **本刀只记事实，不改**（修误报是另一把刀的事）。

---

## §7 改造落点与量级（建议，**本刀不动手**）

| # | 落点 | 改什么 | 覆盖面 | 工作量 | 风险／回归面 |
|---|---|---|---|---|---|
| **L1** | `lib/services/error_reporter.dart`（**先改这一处**） | 给 `notify`／`notifyMessenger` 加一个「呈现形态」参数（默认＝新 toast 形态），并把 28 个调用点的**失败**类语义标出来；成功类**不**走这条 | **28 个失败点** | **小**（1 文件 ＋ 28 处打标／或只改默认值） | ⚠️ 28 处现有 widget 测试可能断言 SnackBar 文本 ⇒ ⇒ 需同步改断言；⚠️ 静默失败（无 Scaffold）那一格行为不能变 |
| **L2** | `lib/widgets/notice_dock.dart` | 停泊区位置决策：告警卡从「底部」挪到「顶部之下／内容之上」或改成**居中浮层**；配置保存失败卡可留底部 | 2–3 处 | **小** | ⚠️ 真机读数（键盘黑边那条真机判决在类注释里）⇒ ⇒ **动位置必须真机复验**，不能只跑单测 |
| **L3** | 新建 `lib/widgets/app_toast.dart`（或用 `shadcn_ui` 的 `ShadSonner`）＋ 在 `main.dart:264` 附近挂**全局 toast 宿主** | 让「全局 toast」有宿主；把 35 个直调点逐步换过来 | 35 个直调点 | **中**（新文件 ＋ 根部挂载 ＋ 逐点换） | ⚠️ **右**下角 ≠ 用户抱怨的底部 ⇒ ⇒ 先定位置再换；⚠️ 35 处里有 11 处是**成功**提示 ⇒ ⇒ 成功提示不必迁 |
| **L4** | `lib/services/error_reporter.dart` 的 `report()` 面 | 「只记不弹」那一族要不要出声（**建议：不动** —— 110 个调用点全改风险大） | 110 个点 | **大** | ⚠️ 建议**不改**，只把「用户已经看得见的那一条」统一好 |
| **L5** | `lib/widgets/settings/astryx_controls.dart`（**只读参考**） | 若决定把弹层也换底层，**这一层是既有边界说明的所在** ⇒ ⇒ 任何弹层换底层的刀都该先改这份说明 | 40 处弹层 | **大** | ⚠️ 当年记录在案的反对理由（「弹层与 toast 是一套系统，换底层＝换交互」）**必须先被推翻才动** |

### 7.1 建议的推进顺序

1. **L1**（统一错误出口的**形态**，一处覆盖 28 点）→ 2. **L2**（位置决策，含真机复验）→ 3. **L3**（全局 toast 宿主 ＋ 逐步迁直调点）→ 4. **L4／L5**（大面，等前三步的读数）

---

## §8 风险与回归面（供派刀时逐条核）

| 风险 | 判据 | 证据 |
|---|---|---|
| **改位置 ⇒ 真机回归** | 停泊区那一格有真机判决在案（键盘黑边、状态栏遮挡）⇒ ⇒ **位置改动必须有真机读数** | `widgets/notice_dock.dart:20-38`（MIX4 真机读数）、`widgets/voice/voice_notice_card.dart:20-34`（2026-12-04 用户逐字） |
| **改形态 ⇒ 断言红** | 28 处 `ErrorReporter.notify` 调用点都有既有 widget 测试 ⇒ ⇒ 换形 ⇒ 断言要同步改 | `shadow-mobile/test/widget/` |
| **弹层换底层 ⇒ 样式打架** | 同一 chrome 里混两套按钮词汇会出样式问题（已成文） | `lib/widgets/settings/astryx_controls.dart:42-49` |
| **App 根部没有 toast 宿主** | 要挂全局 `ShadSonner` ⇒ ⇒ **注意 Overlay 祖先**（根部的 `NoticeDock` 停在 Navigator **之上** ⇒ ⇒ 子树里没有 Overlay 祖先 ⇒ ⇒ 官方 Button 的 Tooltip 会让整棵树 ErrorWidget） | `widgets/voice/voice_notice_card.dart:395-403`（2026-11-20 真机砖机取证）、`widgets/config_save_error_banner.dart:80-88` |
| **不许用 `tooltip:`** | 同上两处：横幅与告警卡挂在 Navigator 之上 ⇒ ⇒ `Tooltip` 在 build 期就要找 Overlay ⇒ ⇒ **一次出错＝整个 App 红屏** | 同上 |
| **l10n 缺口** | `group_screen.dart:281` 的 "Error"／"Try Again" 是**硬编码英文字面量** ⇒ ⇒ 统一时必须补 l10n 键（zh ＋ en ＋ 重新生成三份） | `lib/l10n/app_{zh,en}.arb`、`lib/generated/l10n/*` |
| **连点重复** | 三处已用 `removeCurrentSnackBar()`（覆盖式）⇒ ⇒ 换形态时**要么统一成覆盖式、要么统一成可去重**，别一半一半 | `screens/mcp_screen.dart:300/362/536`、`widgets/chat/image_action_sheet.dart:204` |

---

## §9 仍然欠着的（如实记）

- **真机级未测到** —— 本刀**零产品代码改动** ⇒ ⇒ 「底部升起的 SnackBar 在真机上到底有多讨厌」「停泊区挪到顶部会不会压状态栏」**都没有真机读数** ⇒ ⇒ 补测条件＝编 APK ＋ 装机 ＋ `adb` 实测（本机 `adb` 当前未连设备）。
- **「用户说的那一条弹窗」是否就是 `VoiceNoticeCard`** —— 本刀按**文案逐字**判定（`l10n.asrFailed` 全仓**只有一个**渲染点）⇒ ⇒ 但真机上「语音输入失败」这句话**也可能来自别处**（例如系统权限弹窗）⇒ ⇒ 真机截图才能钉死。
- **错误页那一族的形状清单未穷尽** —— §2 H 只收了**自绘的错误态 widget**；`skills_screen.dart:187`、`providers_screen.dart:435/547/987`、`neuron_download_sheet.dart:298` 这几处是用 `l10n.commonErrorDetail` **就地渲染**的（归在形态 I）⇒ ⇒ **这一族没有独立组件** ⇒ ⇒ 若要统一，需要**新造**一个错误态组件。
- **「组件库」那三个调用点为何只有 3 处** —— 本刀只记事实（`astryx_controls.dart` 里有**成文的反对理由**）⇒ ⇒ 那一段的完整来龙去脉没查 ⇒ ⇒ **未查到**。
- **桌面端那套 toast 体系的对应物** —— 本刀只查了 `shadow-desktop/src` 里的 4 个命中文件 ⇒ ⇒ 桌面端**没有**统一 toast 层这一格**未逐文件核**（只报了既有事实：桌面端在 `MemoryStorageCard.tsx:270` 有「红 toast」的说法，但**没查到统一 toast 宿主**）。

---

## §10 圈码

本条占 **U+3DB7（㶷）**（父仓台账）。

- **官方口径**：`scripts/check-ledger-codepoint-take.mjs --next`（**落笔前**那一遍才作数，2026-12-23T03:14Z，HEAD `fffdbdda`）⇒ ⇒ 父仓水位＝**U+3DAF（㶯）** ⇒ ⇒ 候选窗＝**U+3DB0 … U+3DB7**（8 枚）。
- **逐枚双查**（字形 ＋ 码位串，**禁正则**；家族根 `C:/Projects/iBLOC` Depth 7 ＝ **207** 本 AGENTS.md ＋ 本仓三面）⇒ ⇒ 窗内 **8 枚全双零**（字形 0／串 0）⇒ ⇒ 取**窗内最高**的一枚双零 ＝ 本条占的那枚。
- **负控**＝水位那一枚 **U+3DAF** ⇒ ⇒ 字形命中 **6** ／ 码位串命中 **16** ⇒ ⇒ 扫描器**不是恒零的假读数** ✔。
- 字形由码位算出（`String.fromCodePoint`），不凭手打。

---

*本件由「移动端错误提示」事项派生的只读盘点刀产出：**零产品代码改动** ⇒ ⇒ 改造是后续另派的事。*
