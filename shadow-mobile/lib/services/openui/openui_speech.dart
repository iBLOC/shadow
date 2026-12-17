/// OpenUI Lang 的**朗读口径** —— 一段程序 ⇒ 要念的「人话」。
///
/// ## 为什么要有这一层（缺陷真身）
///
/// ⚠️ **OpenUI 模式下 TTS 会把整个返回（程序源码）念出来** —— 用户 2026-12-17
/// 原话：「open UI模式会导致TTS的朗读有问题，会把整个返回朗读回来。」
/// ⇒ ⇒ 移动端的真身在 chat_provider：**自动朗读**念的是 response（那段源码）
/// ⇒ ⇒ 源码进 TTS ⇒ ⇒ 念出来是「root 等于 TaskCard …」那种胡话。
///
/// ## 这一层的口径
///
/// **不是「让 TTS 闭嘴」，而是「念人话」** —— 一段 OpenUI 程序的**语义**在它的
/// 组件树里（root.props）⇒ ⇒ 从那里挑出**该念的字段**（标题／描述／消息）
/// ⇒ ⇒ 词表值（状态／优先级）**不许原样念**（in_progress 念出来是一串字母）
/// ⇒ ⇒ 用**本地化的说法**（跨端一份真相在 fixtures/openui/catalog.json 的
/// speech 一节 ⇒ ⇒ 两端投影由 scripts/check-openui-catalog.mjs 钉着）。
///
/// ⚠️ **与桌面端那份逐字同款**（shadow-desktop/src/lib/openui/speech.ts）
/// ⇒ ⇒ 两端不许各写各的口径 ⇒ ⇒ 跨端契约由 fixtures/openui/speech-cases.json
/// 钉着（两端各断言同一份期望值）。
///
/// ⚠️ **没有可念的人话 ⇒ ⇒ 不出声**（返回 null）⇒ ⇒ **绝不回落成念源码** ——
/// 那正是这个缺陷本身（「失败长得像成功」：界面看着有朗读，念出来却是代码）。
library;

import 'package:flutter/foundation.dart' show debugPrint;
import 'package:ai_sdk_openui/ai_sdk_openui.dart' show parseMessage;
import 'package:ai_sdk_openui/lang_core.dart' show createStreamingParser;

import '../../text_language.dart';
import 'openui_program.dart';
import 'openui_speech.g.dart';

/// 一段程序 ⇒ 要念的「人话」。
///
/// ⚠️ locale 与话里的词**必须同一档** ⇒ ⇒ 否则是「嘴说中文、词说英文」
/// ⇒ ⇒ 那正是「胡话」（失败长得像成功）。
class OpenUiProgramSpeech {
  const OpenUiProgramSpeech({required this.text, required this.locale});

  /// 要念的文本（人话；**不含任何源码**）。
  final String text;

  /// 念它用哪个 locale。
  final String locale;

  /// ⚠️ **值语义**（桌面端那份是对象字面量 ⇒ ⇒ 按值比）⇒ ⇒ 两端语义**同款**
  /// ⇒ ⇒ 「念几次都是同一句」这条判据在两端写法一致。
  @override
  bool operator ==(Object other) =>
      other is OpenUiProgramSpeech &&
      other.text == text &&
      other.locale == locale;

  @override
  int get hashCode => Object.hash(text, locale);
}

/// 念出来的一段（要么是自由文本，要么是「前缀 ＋ 词表说法」）。
class _SpeechPart {
  const _SpeechPart(this.value, {this.vocab, this.label = const <String, String>{}});

  final String value;
  final String? vocab;
  final Map<String, String> label;

  bool get isText => vocab == null;
}

/// 一段程序 ⇒ 它的根组件（组件名 ＋ 字段）；解析不出来 ⇒ ⇒ null。
///
/// ⚠️ **官方语义**（不传 rootName ⇒ 「没有 root 就是画不出来」）—— 与
/// openui_protocol.dart 那一层**同款**。
///
/// ⚠️ **不许静默**（静默吞异常那一族）⇒ ⇒ 留痕，但**不打断朗读**：解析不了
/// ⇒ ⇒ 这一段没有可念的人话 ⇒ ⇒ 界面按「没有」处理。
Map<String, Object?>? _rootOf(String program) {
  try {
    final parser = createStreamingParser(buildOpenUiLibrary().toJsonSchema());
    final result = parser.set(program, complete: true);
    final root = result.root;
    if (root == null) return null;
    return <String, Object?>{
      'typeName': root.typeName,
      'props': root.props,
    };
  } catch (e) {
    debugPrint('[openui:speech] 解析这段程序失败 ⇒ ⇒ 这一轮没有可念的人话：$e');
    return null;
  }
}

/// 内容语种 ⇒ 朗读语种。
///
/// ⚠️ **嘴和词必须同一档** ⇒ ⇒ 否则「中文嗓子念 pending」＝胡话。
/// ⚠️ 语种是**从字节读出的事实**（detectTextLanguage）—— 与桌面端同一口径
/// ⇒ ⇒ 两端同一份契约。
String _speechLocaleOf(String content) {
  final locale =
      kTextLanguageLocales[detectTextLanguage(content).id ?? 'unknown'] ?? 'zh-CN';
  return openUiSpeechLocales.containsKey(locale) ? locale : openUiSpeechFallbackLocale;
}

/// 一条回复 ⇒ 要念的话。
///
/// ⚠️ **不是 OpenUI 程序 ⇒ ⇒ 原样念**（普通对话**一个字都不受影响**）。
/// ⚠️ **是程序但没有可念的人话 ⇒ ⇒ null**（界面据此不出声 ⇒ ⇒ 「点了没反应」
/// 那种假成功也不会发生）。
/// ⚠️ **locale 只在程序那条路上给**（普通回复的语种仍由引擎按内容判）。
({String text, String? locale})? speakableReply(String content) {
  if (!looksLikeOpenUiProgram(content)) {
    if (content.trim().isEmpty) return null;
    return (text: content, locale: null);
  }
  final speech = openUiProgramSpeech(content);
  if (speech == null) return null;
  return (text: speech.text, locale: speech.locale);
}

/// 一段 OpenUI 程序 ⇒ 要念的「人话」。
///
/// ⚠️ **不是程序 ⇒ ⇒ null**（调用方照旧原样念那段文字）。
/// ⚠️ **是程序但没有可念的人话 ⇒ ⇒ null**（**绝不回落成念源码**）。
OpenUiProgramSpeech? openUiProgramSpeech(String program) {
  if (!looksLikeOpenUiProgram(program)) return null;

  // ⚠️ **官方消息协议**（存下来的一条消息：]]>openui:content）⇒ ⇒ 先取正文。
  final source = parseMessage(program).content;

  final root = _rootOf(source);
  if (root == null) return null;

  // ⚠️ 目录里没有这个组件 ⇒ ⇒ 不念（**绝不把源码念出来**）。
  final spec = openUiSpeechComponents[root['typeName'] as String];
  if (spec == null) return null;

  final props = root['props'] as Map<String, Object?>;
  final parts = <_SpeechPart>[];
  for (final slot in spec.slots) {
    final raw = props[slot.prop];
    if (raw is! String) continue;
    final value = raw.trim();
    if (value.isEmpty) continue;
    if (slot.isText) {
      parts.add(_SpeechPart(value));
      continue;
    }
    // ⚠️ **词表里没有这一档 ⇒ ⇒ 不念这一格**（绝不把源码里的原值念出来）。
    if ((openUiSpeechLabels[slot.vocab]?[value]) == null) continue;
    parts.add(_SpeechPart(value, vocab: slot.vocab, label: slot.label));
  }

  // ⚠️ **一句人话都没有 ⇒ ⇒ 不出声**（光秃秃的「状态：待办」没有上下文，
  // 对用户没有意义 ⇒ ⇒ 而且它会让界面看着「有朗读」却什么也没说）。
  final content = parts.where((p) => p.isText).map((p) => p.value).join(' ');
  if (content.trim().isEmpty) return null;

  final locale = _speechLocaleOf(content);
  final rules = openUiSpeechLocales[locale]!;
  final sentences = <String>[];
  for (final part in parts) {
    if (part.isText) {
      sentences.add(part.value);
      continue;
    }
    final prefix =
        part.label[locale] ?? part.label[openUiSpeechFallbackLocale] ?? '';
    final word =
        openUiSpeechLabels[part.vocab]?[part.value]?[locale] ??
        openUiSpeechLabels[part.vocab]?[part.value]?[openUiSpeechFallbackLocale] ??
        '';
    final sentence = prefix + word;
    if (sentence.trim().isNotEmpty) sentences.add(sentence);
  }
  if (sentences.isEmpty) return null;

  return OpenUiProgramSpeech(
    text: sentences.join(rules.join) + rules.end,
    locale: locale,
  );
}
