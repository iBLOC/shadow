/// OpenUI Lang 的**程序层** —— 认脸 ＋ 给模型的指令。
///
/// ## 这一层只做两件事
///
/// (1) **认脸**：这段文字是不是一段 OpenUI Lang 程序。
/// (2) **指令**：让模型用 OpenUI Lang 回话的那段提示词（官方生成器出的）。
///
/// ## 协议层是谁
///
/// ⚠️ **解析器不是我们写的** —— 官方 `@openuidev/lang-core` 1.3.0 是框架无关的
/// 那一半，**官方没有 Dart 版** ⇒ ⇒ 移动端用**协议等价的纯 Dart 移植**
/// （vendor 在 `third_party/ai_sdk_openui`，与官方的逐条等价由父仓
/// `scripts/check-openui-port-parity.mjs` 对拍钉着）。
///
/// ⚠️ **组件目录不是我们写的** —— 业务组件（TaskCard／AgentStatusIndicator）
/// 是本仓的，由 `fixtures/openui/catalog.json`（跨端一份真相）投影而来。
library;

import 'package:ai_sdk_openui/ai_sdk_openui.dart';

import 'openui_catalog.g.dart';

/// 官方消息协议的标记前缀（`]]>openui:` 那一族）。
const String openUiMessageMarker = ']]>openui:';

/// 这一段文字**是不是**一段 OpenUI Lang 程序。
///
/// ⚠️ 判据 = **官方语法规则的第一条**：入口语句必须叫 `root`
/// ⇒ ⇒ 程序的第一行是 `root = X(...)` ⇒ ⇒ 开头有这一行就是程序。
///
/// ⚠️ 也认官方消息协议（`]]>openui:`）—— 那是**存下来的一条消息**的形状。
///
/// ⚠️ **为什么用「开头」而不是「能不能解析出来」**：流式过程中半截文本常常
/// 也能解析出一个 root（解析器会补全）⇒ ⇒ 用「能不能解析」判 ⇒ ⇒ 气泡
/// 会在流式中途从「文字」翻成「面」⇒ ⇒ 用户看着像闪了一下 ⇒ ⇒ 那是**界面在
/// 说假话**。⇒ ⇒ 用**稳定的语法特征**判（第一行就是 `root =`）。
bool looksLikeOpenUiProgram(String text) {
  final trimmed = text.trimLeft();
  if (trimmed.startsWith(openUiMessageMarker)) return true;
  return RegExp(r'^root\s*=').hasMatch(trimmed);
}

/// 本仓的 OpenUI 组件库（协议层形状）—— 根组件 **TaskCard**。
///
/// ⚠️ **根组件只有一个**（TaskCard）⇒ ⇒ 与桌面端那份同口径；
/// 而「两个组件都能当根」这件事由**指令层**告诉模型（见 `openUiRootRules`）
/// —— 与桌面端 `OPENUI_ROOT_RULES` 逐字同款。
OpenUiLibrary buildOpenUiLibrary() => OpenUiLibrary(
  root: openUiCatalog.rootComponent,
  components: openUiCatalog.components,
);

/// 官方提示词**末尾**追加的两条规则（官方 `additionalRules` ⇒ ⇒ 官方生成器
/// 自己把它们排在提示词最后 ⇒ ⇒ 那是模型最后读到的那一段）。
///
/// ⚠️ **为什么需要它们**（与桌面端那份同款，都是实测出来的、不是猜的）：
///
/// (1) **根组件**：官方提示词把库的 root（TaskCard）印进四条语法规则
///     ⇒ ⇒ 模型会照着写 `root = TaskCard(...)` ⇒ ⇒ 那**不是**本库唯一能当根的
///     组件 ⇒ ⇒ 这一条把「两个组件都能当根」说清楚。
///
/// (2) **可选参数是位置参数**：官方语法规则第 6 条说参数是**位置**的、第 7 条说
///     可选参数只能**从末尾省** ⇒ ⇒ 模型想「有 status、没有 description」时
///     会卡住（或写成冒号语法 ⇒ ⇒ 官方解析器**默默**按位置读 ⇒ ⇒ 值跑错位
///     ⇒ ⇒ 界面显示错的字段）⇒ ⇒ 这一条把「中间要空就写 null」说清楚。
const List<String> openUiRootRules = <String>[
  'Root component: the root statement must be exactly one of '
      '`root = TaskCard(...)` or `root = AgentStatusIndicator(...)`. '
      'Use AgentStatusIndicator when the reply reports the live status of an '
      'agent or a brain lobe; use TaskCard for a task, a to-do item or any other '
      'concrete work item. Never write `Root(...)` — there is no component named '
      'Root in this library.',
  'Optional arguments are positional. To leave an optional argument in the '
      'middle empty, pass null for it — e.g. `root = TaskCard("Ship the release", '
      'null, "in_progress", "high")`. Never use `name: value` syntax.',
  'Language: write every user-visible string (title, description, message) in '
      'the language the user is writing in. Keep the enumerated values '
      '(status, priority) exactly as the vocabulary lists them — those are '
      'protocol values, never translated.',
];

/// 官方系统提示词（**官方生成器**出的，不是手抄的）。
///
/// ⚠️ **preamble** 是**本应用给模型的那句话**（人设/角色）⇒ ⇒ 官方把它放在
/// 提示词最前面 ⇒ ⇒ 人设与语法规则都在 ⇒ ⇒ 模型知道「用哪两个组件、语法怎么写」。
String openUiSystemPrompt({String? preamble}) {
  final library = buildOpenUiLibrary();
  return library.systemPrompt(
    PromptOptions(
      preamble: preamble,
      additionalRules: openUiRootRules,
    ),
  );
}

/// 把官方提示词**附在用户那一轮后面**。
///
/// ⚠️ 移动端走 AG-UI 那条路 ⇒ ⇒ 请求体里**没有** system 字段（大脑的系统提示
/// 在**会话创建**时固定）⇒ ⇒ 官方提示只能走「用户轮附加」这一条路。
String openUiTurnInstruction({String? preamble}) => <String>[
  '',
  'Answer this turn as an OpenUI Lang program for the mobile client.',
  'The program must follow the OpenUI Lang specification below verbatim.',
  '',
  openUiSystemPrompt(preamble: preamble),
].join('\n');
