/// **兼容层** —— TTS 那一族的语种现在住在 text_language.dart（**通用**）。
///
/// ⚠️ 2026-12-08 第二刀：语种从 **TTS 私有**升级成**全链路词汇**
/// ⇒ ⇒ 这一族只留**兼容名** ⇒ ⇒ 旧调用点（TTS 引擎／旧判据）**一个字都不用改**。
///
/// ⚠️⚠️ **TTS 这一族的提示只认中英**（与 Rust 侧 tts/language.rs **同款**）
/// ⇒ ⇒ 通用解析认得的那几种（ja／ko／yue）**在这一族不认** ⇒ ⇒
/// **不许猜** ⇒ ⇒ 落回「判不出来」⇒ ⇒ 交给检测或 unknown。
library;

import 'text_language.dart';

export 'text_language.dart';

/// 旧名（新代码用 [TextLanguage]）。
typedef TtsTextLanguage = TextLanguage;

/// 旧名（新代码用 [detectTextLanguage]）。
TtsTextLanguage detectTtsLanguage(String text) => detectTextLanguage(text);

/// **旧名（新代码用 [parseTextLanguageHint]）** —— ⚠️ **TTS 这一族只认
/// 中英**（这一族的家族表里只有这两种）⇒ ⇒ 日文／韩文／粤语提示**不认**
/// ⇒ ⇒ 落回「判不出来」⇒ ⇒ **不许猜**。
TtsTextLanguage? parseTtsLanguageHint(String? hint) {
  final parsed = parseTextLanguageHint(hint);
  if (parsed == TextLanguage.chinese || parsed == TextLanguage.english) {
    return parsed;
  }
  return null;
}

/// 旧名（新代码用 [resolveTextLanguage]）。
TtsTextLanguage resolveTtsLanguage(String text, {String? hint}) =>
    resolveTextLanguage(text, hint: hint);
