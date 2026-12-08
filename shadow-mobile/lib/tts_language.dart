/// **TTS 的语种** —— 移动端这一侧。
///
/// ## 真相源在 neuron（不在这里）
///
/// ⚠️⚠️ **2026-12-08 真机撞出来的真缺陷**：整条 TTS 链路上**没有语种这个
/// 字段** —— Dart 的 speak(text, lang) 只把 lang 递给 **Android 腿**
/// 与**外部腿**，走**端脑**／**neuron** 那两条本地腿时 lang **直接被丢掉**
/// ⇒ ⇒ 英文文本被喂进**纯中文 VITS** ⇒ ⇒ 合成出来的是**胡话** ⇒ ⇒ 而端点
/// 回的是 **200 ＋ 非空音频** ⇒ ⇒ **失败长得像成功**。
///
/// ⚠️ **服务器那边才是真相源**（neuron/src/tts/language.rs）——
/// **检测优先、提示兜底** ⇒ ⇒ **客户端这一侧判错也不会造成胡话**
/// （服务器会自己重判）⇒ ⇒ 这一份只管两件服务器管不了的事：
///
/// ❶ **Android 内置腿的 locale** —— 那一腿**不经过服务器** ⇒ ⇒ 没人替它判
///    ⇒ ⇒ 客户端不判 ⇒ ⇒ 英文回复会用中文的嗓子念（另一种胡话）。
/// ❷ **给服务器的提示** —— 判不出语种时（纯数字／纯标点）兜底。
///
/// ## 判据与 neuron 那份**逐条对齐**
///
/// ⚠️ **相对多数**（不是「有没有汉字」）—— 一句英文里夹一个中文词，字母仍然
/// 压倒性地多 ⇒ ⇒ 判英文（正确）⇒ ⇒ 「含汉字 ⇒ 中文」那一刀会把
/// 「请翻译成中文：hello world」判成中文 ⇒ ⇒ 于是英文那半句被中文族硬合成。
///
/// ⚠️ **相等 ⇒ ⇒ 判英文** —— 混排时英文侧的容错更高（中文族合成英文会出
/// 胡话；英文族念中文至少是「带口音的中文」）。
library;

/// 一段文本的语种。
enum TtsTextLanguage {
  /// 中文（含 CJK 扩展区）。
  chinese,

  /// 英文（以 ASCII 字母为主）。
  english,

  /// **判不出来** —— 两种字符都没有（纯数字／纯标点）。
  ///
  /// ⚠️ 「判不出」**不许当成中文** ⇒ ⇒ 那会让纯数字内容被中文族硬合成。
  unknown;

  /// **给服务器的提示标签**（判不出 ⇒ ⇒ null ⇒ ⇒ 交给服务器自己判）。
  String? get hintTag => switch (this) {
        TtsTextLanguage.chinese => 'zh',
        TtsTextLanguage.english => 'en',
        TtsTextLanguage.unknown => null,
      };

  /// **Android 内置腿要的 locale** —— 原生 TtsManager.speak 认
  /// zh-CN／en-US（别的一律回落设备默认）⇒ ⇒ 这里只给这两个。
  String get androidLocale => switch (this) {
        TtsTextLanguage.chinese => 'zh-CN',
        TtsTextLanguage.english => 'en-US',
        TtsTextLanguage.unknown => 'zh-CN',
      };
}

/// **是不是 CJK 表意文字**（与 neuron 那份**同一组码位**）。
bool isCjkIdeograph(int cp) =>
    (cp >= 0x4E00 && cp <= 0x9FFF) || // 统一表意文字基本区
    (cp >= 0x3400 && cp <= 0x4DBF) || // 扩展 A
    (cp >= 0xF900 && cp <= 0xFAFF) || // 兼容表意文字
    (cp >= 0x20000 && cp <= 0x2FA1F); // 扩展 B～F ＋ 兼容补充

/// **从文本判语种** —— 字符构成**可数** ⇒ ⇒ 这是事实，不是猜测。
///
/// ⚠️ 与 neuron/src/tts/language.rs 的 detect_language **同一口径**
/// ⇒ ⇒ 两边的判据用**同一组用例**钉住（见 test/unit/tts_language_test.dart）。
TtsTextLanguage detectTtsLanguage(String text) {
  var han = 0;
  var latin = 0;
  for (final cp in text.runes) {
    if (isCjkIdeograph(cp)) {
      han++;
    } else if ((cp >= 0x41 && cp <= 0x5A) || (cp >= 0x61 && cp <= 0x7A)) {
      latin++;
    }
  }
  if (han == 0 && latin == 0) return TtsTextLanguage.unknown;
  // ⚠️ **相对多数**；相等判英文（见上面「判据」那一节）。
  return han > latin ? TtsTextLanguage.chinese : TtsTextLanguage.english;
}

/// **解析调用方给的语种提示** —— zh／zh-CN／en／en-US 都认。
///
/// ⚠️ **判不出来就返回 null** ⇒ ⇒ 「没有提示」与「提示不认识」**不许混成
/// 中文**（那会把纯数字内容喂给中文族）。
TtsTextLanguage? parseTtsLanguageHint(String? hint) {
  final h = hint?.trim().toLowerCase() ?? '';
  if (h.isEmpty) return null;
  if (h.startsWith('zh') || h.startsWith('cmn')) return TtsTextLanguage.chinese;
  if (h.startsWith('en')) return TtsTextLanguage.english;
  return null;
}

/// **这一段文本到底是什么语种** —— **检测优先，提示兜底**。
///
/// ⚠️ **与服务器同一口径**（neuron 的 resolve_language）⇒ ⇒ 客户端写的
/// 提示**只**在判不出来时兜底 ⇒ ⇒ 客户端写死 zh-CN 也不会把英文翻成中文。
TtsTextLanguage resolveTtsLanguage(String text, {String? hint}) {
  final detected = detectTtsLanguage(text);
  if (detected != TtsTextLanguage.unknown) return detected;
  return parseTtsLanguageHint(hint) ?? TtsTextLanguage.unknown;
}
