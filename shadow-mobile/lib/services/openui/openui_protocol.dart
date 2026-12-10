import 'dart:convert';

import 'package:flutter/services.dart' show rootBundle;

/// **OpenUI Lang 的协议层**（移动端这一侧的**形状**那一半）。
///
/// ## 这一层负责什么
///
/// ❶ **认脸**：一段回复是不是一段 OpenUI Lang 程序（`root =` 开头／官方消息标记）。
/// ❷ **提示词**：官方生成器出的那份系统提示词（**随产物一起落盘**）。
/// ❸ **词表**：两个组件的状态/优先级枚举（**与 A2UI 那一份逐字对齐**）。
///
/// ## ⚠️ **提示词为什么不手抄
///
/// ⚠️ 官方提示词是**官方生成器**（`library.prompt()`）出的 ⇒ ⇒ 它会印进
/// 组件签名与语法规则 ⇒ ⇒ 手抄一份 ⇒ ⇒ 目录改了而提示词没改 ⇒ ⇒ 模型按
/// 旧签名写 ⇒ ⇒ **产线率归零而没人知道为什么**。
/// ⇒ ⇒ 所以它由**同一个官方生成器**产出成一份 JSON（`assets/openui/`）
/// ⇒ ⇒ 这一侧**只读**它 ⇒ ⇒ 漂不了。
class OpenUiProtocol {
  const OpenUiProtocol._();

  /// 官方消息协议的标记前缀（`]]>openui:` 那一族）。
  static const String openUiMessageMarker = ']]>openui:';

  /// **官方提示词**（含组件签名与语法规则）—— 随产物落盘的那一份。
  ///
  /// ⚠️ **懒加载**：第一次用时才读磁盘 ⇒ ⇒ 启动路径上不付这个 IO。
  static String? _systemPrompt;

  /// 读官方提示词（**懒加载 ＋ 缓存**）。
  ///
  /// ⚠️ **读不出来 ⇒ 抛**：那说明**产物没进包**（或 assets 声明漏了）
  /// ⇒ ⇒ 那一格必须**响亮地失败** ⇒ ⇒ 不许静默退回「手抄一份」。
  static Future<String> systemPrompt() async {
    final String? cached = _systemPrompt;
    if (cached != null) return cached;
    final String raw = await rootBundle.loadString(
      'assets/openui/openui.prompt.json',
    );
    final Object? decoded = jsonDecode(raw);
    if (decoded is! Map<String, dynamic>) {
      throw const FormatException('openui.prompt.json: 顶层不是对象');
    }
    final Object? prompt = decoded['systemPrompt'];
    if (prompt is! String || prompt.isEmpty) {
      throw const FormatException('openui.prompt.json: systemPrompt 缺失或为空');
    }
    _systemPrompt = prompt;
    return prompt;
  }

  /// **这一轮**要附在用户那一轮后面的官方提示词（**整段**）。
  ///
  /// ⚠️ **为什么走「用户轮附加」这一条路**：AG-UI 的请求面**没有** system
  /// 字段（端脑的系统提示在**会话创建**时固定）⇒ ⇒ 官方提示只能附在用户轮。
  ///
  /// ⚠️ **提示词放在最前面** ⇒ ⇒ 用户真正问的那句在最后 ⇒ ⇒ 模型最后读到
  /// 的是**用户的问题**（与桌面端同一口径）。
  ///
  /// ⚠️ **这一整段是「一处」的** —— 它由**官方生成器**（`web/openui_lang/
  /// program.ts` 的 `openUiTurnInstruction`）出 ⇒ ⇒ 落成产物里的
  /// `instruction` ⇒ ⇒ 这一侧**只读** ⇒ ⇒ 移动端与**产线率那一族**
  /// （`web/openui_lang/protocol-rate.mjs`）**读的是同一段** ⇒ ⇒ 测出来的
  /// 产线率**就是**生产会拿到的那个数 ⇒ ⇒ 漂不了。
  static Future<String> turnInstruction() async {
    final String raw = await rootBundle.loadString(
      'assets/openui/openui.prompt.json',
    );
    final Object? decoded = jsonDecode(raw);
    if (decoded is! Map<String, dynamic>) {
      throw const FormatException('openui.prompt.json: 顶层不是对象');
    }
    final Object? instruction = decoded['instruction'];
    if (instruction is! String || instruction.isEmpty) {
      throw const FormatException('openui.prompt.json: instruction 缺失或为空');
    }
    return instruction;
  }

  /// 这一段文字**是不是**一段 OpenUI Lang 程序。
  ///
  /// ⚠️ 判据 = **官方语法规则的第一条**：入口语句必须叫 `root`
  /// ⇒ ⇒ 开头有这一行就是程序。
  /// ⚠️ 也认官方消息协议（`]]>openui:content`）。
  ///
  /// ⚠️ **为什么用「开头」而不是「能不能解析出来」**：流式过程中半截文本常常
  /// 也能解析出一个 root（官方解析器会补全）⇒ ⇒ 用「能不能解析」判 ⇒ ⇒ 气泡
  /// 会在流式中途从「文字」翻成「面」⇒ ⇒ 用户看着像闪了一下 ⇒ ⇒ 那是**界面在
  /// 说假话**。⇒ ⇒ 用**稳定的语法特征**判（第一行就是 `root =`）。
  static bool looksLikeOpenUiProgram(String text) {
    final String trimmed = text.trimLeft();
    if (trimmed.startsWith(openUiMessageMarker)) return true;
    return RegExp(r'^root\s*=').hasMatch(trimmed);
  }

  /// TaskCard.status 的五档 —— **逐字**对着端脑 task_status_label 会发的那五档。
  static const List<String> taskStatusValues = <String>[
    'pending',
    'in_progress',
    'completed',
    'cancelled',
    'overdue',
  ];

  /// TaskCard.priority 的三档（端脑把 Urgent 归到 high）。
  static const List<String> taskPriorityValues = <String>[
    'low',
    'medium',
    'high',
  ];

  /// AgentStatusIndicator.status 的五档。
  static const List<String> agentStatusValues = <String>[
    'idle',
    'thinking',
    'executing',
    'error',
    'unknown',
  ];
}
