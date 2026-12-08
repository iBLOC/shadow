import { describe, expect, it } from 'vitest';

import {
  LANGUAGE_TAG_CASES,
  REPLY_INSTRUCTIONS,
  TEXT_LANGUAGES,
  TEXT_LANGUAGE_LOCALES,
  detectTextLanguage,
  localeForLanguage,
  normalizeLanguageTag,
  parseLanguageHint,
  replyInstructionFor,
  resolveTextLanguage,
} from '../language';

describe('语种（与 synapse-languages 同一口径）', () => {
  it('词表：5 条、逐字、不含 unknown', () => {
    expect(TEXT_LANGUAGES.length).toBe(5);
    expect(TEXT_LANGUAGES.map((l) => l.id)).toEqual(['zh', 'en', 'ja', 'ko', 'yue']);
    expect(TEXT_LANGUAGES.map((l) => l.label)).toEqual([
      '中文',
      '英文',
      '日文',
      '韩文',
      '粤语',
    ]);
  });

  it('归一：只截主标签（与家族级 crate 同一口径）', () => {
    expect(normalizeLanguageTag('zh-CN')).toBe('zh');
    expect(normalizeLanguageTag('EN-us')).toBe('en');
    expect(normalizeLanguageTag('  zh  ')).toBe('zh');
    expect(normalizeLanguageTag('yue-Hant-HK')).toBe('yue');
    expect(normalizeLanguageTag('pt_BR')).toBe('pt');
    expect(normalizeLanguageTag('')).toBe('');
  });

  it('前缀不是语种：zhongwen（拼音）不许当成中文', () => {
    // ⚠️ **承重**：前缀匹配会把「zhongwen」当成中文 ⇒ ⇒ 英文内容被中文
    // 嗓子念 ⇒ ⇒ **胡话**（失败长得像成功）。
    expect(parseLanguageHint('zhongwen')).toBeNull();
    expect(parseLanguageHint('engineering')).toBeNull();
    expect(parseLanguageHint('english')).toBeNull();
    // ⚠️ 但**真的**是语种的那种写法照旧认。
    expect(parseLanguageHint('en_US')).toBe('en');
    expect(parseLanguageHint('cmn-Hans')).toBe('zh');
  });

  it('检测：相对多数／假名⇒日文／谚文⇒韩文／相等⇒英文', () => {
    expect(detectTextLanguage('hello world')).toBe('en');
    expect(detectTextLanguage('今天天气不错，我们一起出去走走吧。')).toBe('zh');
    expect(detectTextLanguage('こんにちは')).toBe('ja');
    expect(detectTextLanguage('안녕하세요 반갑습니다')).toBe('ko');
    // ⚠️ **相对多数**（不是「有没有汉字」）—— 一句英文里夹一个中文词。
    expect(detectTextLanguage('请翻译成中文：hello world')).toBe('en');
    // ⚠️ 判不出就是判不出（不许当成中文）。
    expect(detectTextLanguage('2026')).toBe('unknown');
  });

  it('提示只兜底、不当判据', () => {
    expect(resolveTextLanguage('hello world', 'zh-CN')).toBe('en');
    expect(resolveTextLanguage('2026', 'en')).toBe('en');
    expect(resolveTextLanguage('2026')).toBe('unknown');
  });

  it('输出语言指令：五句、逐字（跨仓闸钉住）', () => {
    expect(replyInstructionFor('zh')).toBe('请用中文回答。');
    expect(replyInstructionFor('en')).toBe('Reply in English.');
    expect(replyInstructionFor('ja')).toBe('日本語で回答してください。');
    expect(replyInstructionFor('ko')).toBe('한국어로 답변해 주세요.');
    expect(replyInstructionFor('yue')).toBe('請用粵語回答。');
    expect(replyInstructionFor('unknown')).toBeNull();
    expect(Object.keys(REPLY_INSTRUCTIONS).length).toBe(5);
  });

  it('音色 locale：五档映射（与移动端那份逐字一致）', () => {
    expect(localeForLanguage('zh')).toBe('zh-CN');
    expect(localeForLanguage('en')).toBe('en-US');
    expect(localeForLanguage('ja')).toBe('ja-JP');
    expect(localeForLanguage('ko')).toBe('ko-KR');
    expect(localeForLanguage('yue')).toBe('zh-HK');
    expect(localeForLanguage('unknown')).toBe('zh-CN');
    expect(Object.keys(TEXT_LANGUAGE_LOCALES).length).toBe(6);
  });

  it('归一用例表：与家族级 crate 逐字一致（跨仓闸钉住）', () => {
    for (const [tag, expected] of LANGUAGE_TAG_CASES) {
      expect(normalizeLanguageTag(tag), tag).toBe(expected);
    }
  });
});
