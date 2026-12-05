import 'dart:convert';

import '../services/error_reporter.dart';

/// 叶区**自己**跑的工具结果 —— 载荷的**唯一**解释器。
///
/// ⚠️ **为什么要有这一份**：端脑的 AG-UI 面把「lobe 本地工具的结果」发成
/// `CUSTOM(name=telencephalon_tool_result)`，而它的 `value.result` 是**一串
/// JSON**：
///   成功 ⇒ `{"ok":true,"output":…}`
///   失败 ⇒ `{"ok":false,"error":"…"}`
/// ⇒ ⇒ **界面必须认这两个字段**，才画得出对的那张卡（成功＝绿，失败＝红）。
///
/// ⚠️ **形状不认识 ⇒ 判失败**（不许当成功）：`ok` 字段不在 ⇒ ⇒ 这份结果
/// 我们**读不懂** ⇒ ⇒ 说它成功就是**赌** ⇒ ⇒ 那正是「失败长得像成功」。
///
/// ⚠️ **这一份是跨端契约**：端脑 `agent_loop.rs` 产出的形状改了，
/// 这里必须跟着改 ⇒ ⇒ 两端（桌面端 `src/lib/agui/lobeToolResult.ts` ／
/// 移动端这一份）**逐字**对齐同一份口径。
class LobeToolResult {
  /// 工具成功了吗？
  final bool ok;

  /// 成功时的输出（端脑给的那一份，原样，不解释、不改写）。
  final Object? output;

  /// 失败时的原因（**响亮**：不许空着）。
  final String? error;

  const LobeToolResult({required this.ok, this.output, this.error});
}

/// 认不出形状时用的那一句（**出声**，不静默）。
const String kUnrecognizedResultShape = 'unrecognized tool result shape';

/// 把端脑给的那份载荷解析成「成功／失败 ＋ 内容」。
///
/// ⚠️ 载荷可能是**字符串**（端脑发的是一串 JSON）⇒ ⇒ 也可能已经是对象
/// ⇒ ⇒ 两种都认 ⇒ ⇒ 但**只认一种形状**（带 `ok` 的那个）。
LobeToolResult parseLobeToolResult(Object? raw) {
  final Map<String, dynamic>? payload = _toPayload(raw);
  if (payload == null) {
    ErrorReporter.report(
      tag: 'lobe_tool_result',
      error: kUnrecognizedResultShape,
      summary: '叶区工具结果形状认不出',
    );
    return const LobeToolResult(ok: false, error: kUnrecognizedResultShape);
  }
  final Object? ok = payload['ok'];
  if (ok == true) {
    return LobeToolResult(ok: true, output: payload['output']);
  }
  if (ok == false) {
    final Object? err = payload['error'];
    final String text = (err is String && err.trim().isNotEmpty)
        ? err.trim()
        : 'the tool reported a failure';
    ErrorReporter.report(
      tag: 'lobe_tool_result',
      error: text,
      summary: '叶区工具失败',
    );
    return LobeToolResult(ok: false, error: text);
  }
  // ⚠️ `ok` 不在 ⇒ ⇒ 形状不认识 ⇒ ⇒ **不许**当成功。
  ErrorReporter.report(
    tag: 'lobe_tool_result',
    error: kUnrecognizedResultShape,
    summary: '叶区工具结果形状认不出',
  );
  return const LobeToolResult(ok: false, error: kUnrecognizedResultShape);
}

/// 载荷 → 一个对象；认不出来就 `null`（**响亮**，不返回半个对象）。
Map<String, dynamic>? _toPayload(Object? raw) {
  if (raw is String) {
    final String trimmed = raw.trim();
    if (trimmed.isEmpty) return null;
    try {
      return _asRecord(jsonDecode(trimmed));
    } catch (_) {
      return null;
    }
  }
  return _asRecord(raw);
}

/// 只认**对象**（列表／标量都不算载荷）。
Map<String, dynamic>? _asRecord(Object? value) {
  if (value is! Map) return null;
  try {
    return value.map(
      (Object? key, Object? v) => MapEntry<String, dynamic>('$key', v),
    );
  } catch (_) {
    return null;
  }
}


/// 结果**原文**的一段预览（端脑那边给的原样内容）。
///
/// ⚠️ **为什么要有它**：叶区自己跑的工具（抓回来的页／摘要…）**结果就是
/// 内容本身** ⇒ ⇒ 卡片上只剩一个「成功了」的空壳 ⇒ ⇒ 用户**看不见**模型
/// 到底抓到了什么 ⇒ ⇒ 「取到了」与「背出来了」在眼前**长得一模一样**。
///
/// ⚠️ **截断要说出来**（结尾那个 `…`）—— 不许悄悄砍掉一半还让人以为
/// 那是全部。
String? lobeToolResultPreview(Object? output, {int maxChars = 600}) {
  final String? text = _previewText(output);
  if (text == null) return null;
  final String trimmed = text.trim();
  if (trimmed.isEmpty) return null;
  if (trimmed.length <= maxChars) return trimmed;
  return '${trimmed.substring(0, maxChars)}…';
}

/// 各种形状的结果 → 一段文本（认不出来就 `null`，**响亮**，不装）。
String? _previewText(Object? output) {
  if (output == null) return null;
  if (output is String) return output;
  if (output is Map) {
    // ⚠️ **端脑那族工具的输出信封**（web_fetch／web_read…）：
    // `{"content":[{"type":"text","text":"…"}],"isError":false}`
    final Object? content = output['content'];
    if (content is List) {
      final List<String> parts = <String>[];
      for (final Object? part in content) {
        if (part is Map && part['text'] is String) {
          parts.add(part['text'] as String);
        }
      }
      if (parts.isNotEmpty) return parts.join('\n');
    }
    final Object? text = output['text'];
    if (text is String) return text;
    try {
      return jsonEncode(output);
    } catch (_) {
      return null;
    }
  }
  return output.toString();
}
