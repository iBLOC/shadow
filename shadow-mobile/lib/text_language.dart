/// **通用文本语种** —— 移动端这一侧。
///
/// ## 真相源在家族级 crate（不在这里）
///
/// ⚠️⚠️ **2026-12-08 的两刀**：第一刀发现 **TTS 链路上根本没有语种字段**
/// ⇒ ⇒ 英文文本被喂进**纯中文 VITS** ⇒ ⇒ 合成出**胡话** ⇒ ⇒ 而端点回
/// **200 ＋ 非空音频** ⇒ ⇒ **失败长得像成功**。第二刀把语种从 **TTS 私有的
/// 二元枚举**升级成**全链路词汇**（synapse-languages，家族级 crate）⇒ ⇒
/// ASR／TTS／LLM 三个模态**共用同一套词汇与语义**。
///
/// ⚠️ **服务器那边才是真相源**（neuron → synapse-languages）—— 检测优先、
/// 提示兜底 ⇒ ⇒ **客户端这一侧判错也不会造成胡话**（服务器会自己重判）
/// ⇒ ⇒ 这一份只管两件服务器管不了的事：
///
/// ❶ **Android 内置腿的 locale** —— 那一腿**不经过服务器** ⇒ ⇒ 没人替它判
///    ⇒ ⇒ 客户端不判 ⇒ ⇒ 英文回复会用中文的嗓子念（另一种胡话）。
/// ❷ **给服务器的提示** —— 判不出语种时（纯数字／纯标点）兜底。
///
/// ## 判据与家族级 crate **逐条对齐**
///
/// ⚠️ **相对多数**（不是「有没有汉字」）—— 一句英文里夹一个中文词，字母仍然
/// 压倒性地多 ⇒ ⇒ 判英文（正确）⇒ ⇒ 「含汉字 ⇒ 中文」那一刀会把
/// 「请翻译成中文：hello world」判成中文 ⇒ ⇒ 于是英文那半句被中文族硬合成。
///
/// ⚠️ **相等 ⇒ ⇒ 判英文** —— 混排时英文侧的容错更高（中文族合成英文会出
/// 胡话；英文族念中文至少是「带口音的中文」）。
library;

/// 一段文本的语种。
enum TextLanguage {
  /// 中文（汉字为主）。
  chinese,

  /// 英文（以 ASCII 字母为主）。
  english,

  /// 日文（**假名**出现 ⇒ ⇒ 汉字日文靠假名认出来）。
  japanese,

  /// 韩文（谚文）。
  korean,

  /// 粤语。
  cantonese,

  /// **判不出来** —— 没有可数的字符。
  ///
  /// ⚠️ 「判不出」**不许当成中文** ⇒ ⇒ 那会让纯数字内容被中文族硬合成。
  unknown;
}

/// **语言词表的一行**（规范 id ＋ 显示名）。
class TextLanguageInfo {
  /// **规范 id**（BCP-47 主子标签）。
  final String id;

  /// **显示名**（错误文案用）。
  final String label;

  const TextLanguageInfo(this.id, this.label);
}

/// **语言词表** —— 与 synapse-languages 的 LANGUAGES **逐字一致**。
///
/// ⚠️ **跨仓闸钉住这一格**（scripts/check-language-vocabulary-cross-repo.mjs）
/// ⇒ ⇒ 客户端写的 id 与服务器认的是同一套 ⇒ ⇒ 两端不许各说各话。
///
/// ⚠️ **不含 unknown** —— unknown 不是一种语言，是「判不出来」。
const List<TextLanguageInfo> kTextLanguages = [
  TextLanguageInfo('zh', '中文'),
  TextLanguageInfo('en', '英文'),
  TextLanguageInfo('ja', '日文'),
  TextLanguageInfo('ko', '韩文'),
  TextLanguageInfo('yue', '粤语'),
];

/// **音色 locale 映射** —— 这一族要交给 TTS 引擎的 locale。
///
/// ⚠️ **与桌面端那份逐字一致**（`TEXT_LANGUAGE_LOCALES`）⇒ ⇒ 跨仓闸钉住
/// 这一格 ⇒ ⇒ 两端不许各写各的一档。
///
/// ⚠️ **未知语种 ⇒ zh-CN** —— 与桌面端同一兜底（不许猜成别的）。
const Map<String, String> kTextLanguageLocales = {
  'zh': 'zh-CN',
  'en': 'en-US',
  'ja': 'ja-JP',
  'ko': 'ko-KR',
  'yue': 'zh-HK',
  'unknown': 'zh-CN',
};

extension TextLanguageX on TextLanguage {
  /// **规范 id**（判不出 ⇒ ⇒ null ⇒ ⇒ 交给服务器自己判）。
  String? get id => switch (this) {
        TextLanguage.chinese => 'zh',
        TextLanguage.english => 'en',
        TextLanguage.japanese => 'ja',
        TextLanguage.korean => 'ko',
        TextLanguage.cantonese => 'yue',
        TextLanguage.unknown => null,
      };

  /// **显示名**（与 Rust 侧 Language::label() **逐字同形**）。
  String get label => switch (this) {
        TextLanguage.chinese => '中文',
        TextLanguage.english => '英文',
        TextLanguage.japanese => '日文',
        TextLanguage.korean => '韩文',
        TextLanguage.cantonese => '粤语',
        TextLanguage.unknown => '未知语种',
      };

  /// **给服务器的提示标签**（判不出 ⇒ ⇒ null ⇒ ⇒ 交给服务器自己判）。
  String? get hintTag => id;

  /// **Android 内置腿要的 locale** —— 原生 TtsManager.speak 认
  /// zh-CN／en-US（别的一律回落设备默认）⇒ ⇒ 这里给全这几种。
  ///
  /// ⚠️ **值来自共享映射表**（2026-12-08 第六刀）⇒ ⇒ 桌面端那份与这一份
  /// **逐字一致** ⇒ ⇒ 跨仓闸钉住这一格 ⇒ ⇒ 两端不许各写各的一档。
  String get androidLocale => kTextLanguageLocales[id ?? 'unknown'] ?? 'zh-CN';
}

/// **是不是 CJK 表意文字**（与家族级 crate **同一组码位**）。
bool isCjkIdeograph(int cp) =>
    (cp >= 0x4E00 && cp <= 0x9FFF) || // 统一表意文字基本区
    (cp >= 0x3400 && cp <= 0x4DBF) || // 扩展 A
    (cp >= 0xF900 && cp <= 0xFAFF) || // 兼容表意文字
    (cp >= 0x20000 && cp <= 0x2FA1F); // 扩展 B～F ＋ 兼容补充

/// **是不是日文假名**（平假名／片假名）。
bool isJapaneseKana(int cp) =>
    (cp >= 0x3040 && cp <= 0x309F) || (cp >= 0x30A0 && cp <= 0x30FF);

/// **是不是韩文谚文**（含兼容谚文）。
bool isKoreanHangul(int cp) =>
    (cp >= 0xAC00 && cp <= 0xD7AF) || (cp >= 0x1100 && cp <= 0x11FF);

/// **是不是 ASCII 字母**。
bool isAsciiLetter(int cp) =>
    (cp >= 0x41 && cp <= 0x5A) || (cp >= 0x61 && cp <= 0x7A);

/// **从文本判语种** —— 字符构成**可数** ⇒ ⇒ 这是事实，不是猜测。
///
/// ⚠️ 与家族级 crate 的 detect_language **同一口径**
/// ⇒ ⇒ 两边的判据用**同一组用例**钉住（见 test/unit/text_language_test.dart）。
TextLanguage detectTextLanguage(String text) {
  var han = 0;
  var kana = 0;
  var hangul = 0;
  var latin = 0;
  for (final cp in text.runes) {
    if (isCjkIdeograph(cp)) {
      han++;
    } else if (isJapaneseKana(cp)) {
      kana++;
    } else if (isKoreanHangul(cp)) {
      hangul++;
    } else if (isAsciiLetter(cp)) {
      latin++;
    }
  }
  if (han == 0 && kana == 0 && hangul == 0 && latin == 0) {
    return TextLanguage.unknown;
  }
  // ⚠️ **假名 ⇒ 日文**（先判它，否则「漢字だけ」那种真歧义会被拉丁字母带偏）。
  if (kana > 0 && (kana + han) > latin) return TextLanguage.japanese;
  if (hangul > 0 && hangul > latin) return TextLanguage.korean;
  // ⚠️ **相对多数**；相等判英文（见上面「判据」那一节）。
  return han > latin ? TextLanguage.chinese : TextLanguage.english;
}

/// **解析调用方给的语种提示** —— zh／zh-CN／en／en-US／ja／ko／yue 都认。
///
/// ⚠️ **判不出来就返回 null** ⇒ ⇒ 「没有提示」与「提示不认识」**不许混成
/// 中文**（那会把纯数字内容喂给中文族）。
/// **BCP-47 归一** —— 与家族级 crate 的 `normalize_tag` **同一口径**。
///
/// ⚠️ **只截主标签**（`zh-CN` → `zh`／`pt_BR` → `pt`／`yue-Hant-HK` → `yue`）
/// ⇒ ⇒ **不许做前缀匹配** —— 前缀匹配会把「**zhongwen**」（拼音）判成中文、
/// 把「**engineering**」判成英文 ⇒ ⇒ 那是**误判** ⇒ ⇒ 误判＝把英文内容
/// 喂进中文族 ⇒ ⇒ **胡话**（失败长得像成功）。
///
/// ⚠️ **ASCII 小写**（BCP-47 的 tag 只允许 ASCII）⇒ ⇒ **手写** ASCII 小写，
/// 不用 `toLowerCase()`（那是 Unicode 小写 ⇒ ⇒ 与 Rust 侧那份**不是同一口径**）。
String normalizeLanguageTag(String tag) {
  final trimmed = tag.trim();
  final buf = StringBuffer();
  for (final r in trimmed.runes) {
    if (r >= 0x41 && r <= 0x5A) {
      buf.writeCharCode(r + 0x20);
    } else {
      buf.writeCharCode(r);
    }
  }
  final s = buf.toString();
  final cut = s.indexOf(RegExp(r'[-_]'));
  return cut < 0 ? s : s.substring(0, cut);
}

/// **归一用例表** —— 与家族级 crate 的 `LANGUAGE_TAG_CASES` **逐字一致**。
///
/// ⚠️ **跨仓闸钉住这一格**（scripts/check-language-vocabulary-cross-repo.mjs）
/// ⇒ ⇒ 客户端与服务器归一口径漂了就红 ⇒ ⇒ 两份必漂这条病被治。
///
/// ⚠️ **「不截断」的那两行才是承重的** —— `zhongwen`／`engineering`
/// 归一后**必须还是自己** ⇒ ⇒ 一旦有人把归一改成前缀匹配 ⇒ ⇒ 这两行
/// 立刻变样 ⇒ ⇒ 跨仓闸当场红。
const List<List<String>> kLanguageTagCases = [
  ['zh', 'zh'],
  ['zh-CN', 'zh'],
  ['zh_Hans', 'zh'],
  ['cmn-Hans', 'cmn'],
  ['en', 'en'],
  ['en-US', 'en'],
  ['EN-us', 'en'],
  ['en_US', 'en'],
  ['ja', 'ja'],
  ['ja-JP', 'ja'],
  ['ko', 'ko'],
  ['ko-KR', 'ko'],
  ['yue', 'yue'],
  ['yue-Hant-HK', 'yue'],
  ['ru', 'ru'],
  ['pt_BR', 'pt'],
  ['zhongwen', 'zhongwen'],
  ['engineering', 'engineering'],
  ['', ''],
];

/// **解析调用方给的语种提示** —— zh／zh-CN／en／en-US／ja／ko／yue 都认。
///
/// ⚠️ **判不出来就返回 null** ⇒ ⇒ 「没有提示」与「提示不认识」**不许混成
/// 中文**（那会把纯数字内容喂给中文族）。
///
/// ⚠️ **先归一再精确匹配** —— **不许前缀匹配**：「zhongwen」（拼音）会被
/// 前缀匹配当成中文 ⇒ ⇒ 英文内容被喂进中文族 ⇒ ⇒ **胡话**。
TextLanguage? parseTextLanguageHint(String? hint) {
  final h = hint == null ? '' : normalizeLanguageTag(hint);
  switch (h) {
    case 'zh':
    case 'cmn':
      return TextLanguage.chinese;
    case 'en':
      return TextLanguage.english;
    case 'ja':
      return TextLanguage.japanese;
    case 'ko':
      return TextLanguage.korean;
    case 'yue':
      return TextLanguage.cantonese;
    default:
      return null;
  }
}

/// **这一段文本到底是什么语种** —— **检测优先，提示兜底**。
///
/// ⚠️ **与服务器同一口径** ⇒ ⇒ 客户端写的提示**只**在判不出来时兜底
/// ⇒ ⇒ 客户端写死 zh-CN 也不会把英文翻成中文。

/// **输出语言指令** —— 与家族级 crate 的 `reply_instruction` **逐字一致**。
///
/// ⚠️ **跨仓闸钉住这一格**（scripts/check-language-vocabulary-cross-repo.mjs）
/// ⇒ ⇒ 端脑云腿那条（Rust）与客户端这一份（Dart）**不许各写各的一句**
/// ⇒ ⇒ 两句不一样 ⇒ ⇒ 两端行为不一样 ⇒ ⇒ **失败长得像成功**。
const Map<String, String> kReplyInstructions = {
  'zh': '请用中文回答。',
  'en': 'Reply in English.',
  'ja': '日本語で回答してください。',
  'ko': '한국어로 답변해 주세요.',
  'yue': '請用粵語回答。',
};

/// **这一种语种的输出语言指令**（判不出 ⇒ ⇒ null ⇒ ⇒ 不注入 ⇒ ⇒ 老行为不变）。
String? replyInstructionFor(TextLanguage lang) => kReplyInstructions[lang.id];

TextLanguage resolveTextLanguage(String text, {String? hint}) {
  final detected = detectTextLanguage(text);
  if (detected != TextLanguage.unknown) return detected;
  return parseTextLanguageHint(hint) ?? TextLanguage.unknown;
}
