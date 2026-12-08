/**
 * **通用文本语种** —— 桌面端这一侧。
 *
 * ## 真相源在家族级 crate（不在这里）
 *
 * ⚠️ 家族级 crate 是 `synapse-languages`（`crates/languages`）⇒ ⇒ Rust 侧四仓
 * 引**同一份** ⇒ ⇒ 词表与语义只有一处。
 *
 * ⚠️ **Dart／TS 侧不能 path-depend Rust** ⇒ ⇒ 那一侧只能**抄一份**
 * ⇒ ⇒ **两份必漂** ⇒ ⇒ 所以有跨仓闸（`scripts/check-language-vocabulary-cross-repo.mjs`）
 * **逐字比对** Rust ⇄ Dart ⇄ TS 三头 ⇒ ⇒ 这一份是**第三头**。
 *
 * ⚠️ **归一口径**（2026-12-08 第五刀）：**只截主标签**（`zh-CN` → `zh`／
 * `pt_BR` → `pt`）⇒ ⇒ **不许前缀匹配** —— 前缀匹配会把「**zhongwen**」（拼音）
 * 判成中文 ⇒ ⇒ 英文内容被中文嗓子念 ⇒ ⇒ **胡话**（失败长得像成功）。
 */

/** 一段文本的语种。 */
export type TextLanguage = 'zh' | 'en' | 'ja' | 'ko' | 'yue' | 'unknown';

/** 语言词表的一行（规范 id ＋ 显示名）。 */
export interface TextLanguageInfo {
  /** 规范 id（BCP-47 主子标签）。 */
  id: string;
  /** 显示名（错误文案用）—— 与 Rust 侧 `Language::label()` **逐字同形**。 */
  label: string;
}

/**
 * **语言词表** —— 与 synapse-languages 的 `LANGUAGES` **逐字一致**。
 *
 * ⚠️ **跨仓闸钉住这一格** ⇒ ⇒ 客户端写的 id 与服务器认的是同一套。
 *
 * ⚠️ **不含 unknown** —— unknown 不是一种语言，是「判不出来」。
 */
export const TEXT_LANGUAGES: TextLanguageInfo[] = [
  { id: 'zh', label: '中文' },
  { id: 'en', label: '英文' },
  { id: 'ja', label: '日文' },
  { id: 'ko', label: '韩文' },
  { id: 'yue', label: '粤语' },
];

/**
 * **归一用例表** —— 与家族级 crate 的 `LANGUAGE_TAG_CASES` **逐字一致**。
 *
 * ⚠️ **「不截断」的那两行才是承重的** —— `zhongwen`／`engineering`
 * 归一后**必须还是自己** ⇒ ⇒ 一旦有人把归一改成前缀匹配 ⇒ ⇒ 这两行
 * 立刻变样 ⇒ ⇒ 跨仓闸当场红。
 */
export const LANGUAGE_TAG_CASES: [string, string][] = [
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

/** **ASCII 小写**（BCP-47 的 tag 只允许 ASCII）⇒ ⇒ 不做 Unicode 大小写折叠。 */
function asciiLower(s: string): string {
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    out += c >= 0x41 && c <= 0x5a ? String.fromCodePoint(c + 0x20) : ch;
  }
  return out;
}

/**
 * **BCP-47 归一** —— 与家族级 crate 的 `normalize_tag` **同一口径**。
 *
 * ⚠️ **只截主标签**（`zh-CN` → `zh`／`pt_BR` → `pt`／`yue-Hant-HK` → `yue`）
 * ⇒ ⇒ **不许做前缀匹配** —— 前缀匹配会把「zhongwen」（拼音）判成中文。
 */
export function normalizeLanguageTag(tag: string): string {
  const lower = asciiLower(tag.trim());
  const cut = lower.search(/[-_]/);
  return cut < 0 ? lower : lower.slice(0, cut);
}

/**
 * **解析调用方给的语种提示** —— zh／zh-CN／en／en-US／ja／ko／yue 都认。
 *
 * ⚠️ **判不出来就返回 null** ⇒ ⇒ 「没有提示」与「提示不认识」**不许混成中文**。
 *
 * ⚠️ **先归一再精确匹配** —— **不许前缀匹配**。
 */
export function parseLanguageHint(hint?: string | null): TextLanguage | null {
  const h = hint == null ? '' : normalizeLanguageTag(hint);
  switch (h) {
    case 'zh':
    case 'cmn':
      return 'zh';
    case 'en':
      return 'en';
    case 'ja':
      return 'ja';
    case 'ko':
      return 'ko';
    case 'yue':
      return 'yue';
    default:
      return null;
  }
}

/** **是不是 CJK 表意文字**（与家族级 crate **同一组码位**）。 */
function isCjkIdeograph(cp: number): boolean {
  return (
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0x20000 && cp <= 0x2fa1f)
  );
}

/** **是不是日文假名**（平假名／片假名）。 */
function isJapaneseKana(cp: number): boolean {
  return (cp >= 0x3040 && cp <= 0x309f) || (cp >= 0x30a0 && cp <= 0x30ff);
}

/** **是不是韩文谚文**（含兼容谚文）。 */
function isKoreanHangul(cp: number): boolean {
  return (cp >= 0xac00 && cp <= 0xd7af) || (cp >= 0x1100 && cp <= 0x11ff);
}

/** **是不是 ASCII 字母**。 */
function isAsciiLetter(cp: number): boolean {
  return (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a);
}

/**
 * **从文本判语种** —— 字符构成**可数** ⇒ ⇒ 这是事实，不是猜测。
 *
 * ⚠️ 与家族级 crate 的 `detect_language` **同一口径**：
 * · **假名 ⇒ 日文**（汉字日文靠假名认出来）
 * · **谚文 ⇒ 韩文**
 * · **相对多数**（不是「有没有汉字」）
 * · **相等 ⇒ 英文**（英文侧的容错更高）。
 */
export function detectTextLanguage(text: string): TextLanguage {
  let han = 0;
  let kana = 0;
  let hangul = 0;
  let latin = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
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
  if (han === 0 && kana === 0 && hangul === 0 && latin === 0) {
    return 'unknown';
  }
  if (kana > 0 && kana + han > latin) return 'ja';
  if (hangul > 0 && hangul > latin) return 'ko';
  return han > latin ? 'zh' : 'en';
}

/**
 * **这一段文本到底是什么语种** —— **检测优先，提示兜底**。
 *
 * ⚠️ 与服务器同一口径 ⇒ ⇒ 客户端写死的提示**只**在判不出来时兜底。
 */
export function resolveTextLanguage(text: string, hint?: string | null): TextLanguage {
  const detected = detectTextLanguage(text);
  if (detected !== 'unknown') return detected;
  return parseLanguageHint(hint) ?? 'unknown';
}

/**
 * **输出语言指令** —— 与家族级 crate 的 `reply_instruction` **逐字一致**。
 *
 * ⚠️ 跨仓闸钉住这一格 ⇒ ⇒ 端脑云腿（Rust）与客户端（Dart／TS）
 * **不许各写各的一句** ⇒ ⇒ 两句不一样 ⇒ ⇒ 两端行为不一样。
 */
export const REPLY_INSTRUCTIONS: Record<string, string> = {
  zh: '请用中文回答。',
  en: 'Reply in English.',
  ja: '日本語で回答してください。',
  ko: '한국어로 답변해 주세요.',
  yue: '請用粵語回答。',
};

/** **这一种语种的输出语言指令**（判不出 ⇒ ⇒ null ⇒ ⇒ 不注入）。 */
export function replyInstructionFor(lang: TextLanguage): string | null {
  return REPLY_INSTRUCTIONS[lang] ?? null;
}

/**
 * **音色 locale 映射** —— 这一族要交给 TTS 引擎的 locale。
 *
 * ⚠️ **与移动端那份逐字一致**（`kTextLanguageLocales`）⇒ ⇒ 跨仓闸钉住
 * 这一格 ⇒ ⇒ 两端不许各写各的一档。
 *
 * ⚠️ **未知语种 ⇒ zh-CN** —— 与移动端同一兜底（不许猜成别的）。
 */
export const TEXT_LANGUAGE_LOCALES: Record<string, string> = {
  zh: 'zh-CN',
  en: 'en-US',
  ja: 'ja-JP',
  ko: 'ko-KR',
  yue: 'zh-HK',
  unknown: 'zh-CN',
};

/** **这一种语种的音色 locale**（判不出 ⇒ ⇒ unknown 那档）。 */
export function localeForLanguage(lang: TextLanguage): string {
  return TEXT_LANGUAGE_LOCALES[lang] ?? TEXT_LANGUAGE_LOCALES.unknown;
}
