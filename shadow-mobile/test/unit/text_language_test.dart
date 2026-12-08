import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/text_language.dart';

/// ⚠️ **判据与家族级 crate（synapse-languages）逐条对齐** —— 两边用
/// **同一组用例** ⇒ ⇒ 谁改了判据，另一边的闸就会红。
void main() {
  group('语种判定（与 synapse-languages 同一口径）', () {
    test('英文 / 中文', () {
      expect(detectTextLanguage('The tribal chieftain called for the boy.'),
          TextLanguage.english);
      expect(detectTextLanguage('今天天气不错，我们一起出去走走吧。'),
          TextLanguage.chinese);
    });

    test('判不出来不许落中文', () {
      expect(detectTextLanguage('2026'), TextLanguage.unknown);
      expect(detectTextLanguage('   '), TextLanguage.unknown);
    });

    test('相对多数：一句英文里夹一个中文词 ⇒ 判英文', () {
      expect(detectTextLanguage('请翻译成中文：hello world'),
          TextLanguage.english);
      expect(detectTextLanguage('这是一句中文，夹杂少量 English 单词'),
          TextLanguage.chinese);
    });

    test('假名 / 谚文是各自的语种', () {
      expect(detectTextLanguage('こんにちは、元気ですか'),
          TextLanguage.japanese);
      expect(detectTextLanguage('今日はいい天気ですね'),
          TextLanguage.japanese);
      expect(detectTextLanguage('안녕하세요 반갑습니다'),
          TextLanguage.korean);
    });

    test('码位范围精确', () {
      expect(isCjkIdeograph(0x20000), isTrue); // 扩展 B
      expect(isCjkIdeograph(0x3400), isTrue); // 扩展 A
      expect(isCjkIdeograph(0x41), isFalse);
      expect(isJapaneseKana(0x3042), isTrue); // あ
      expect(isJapaneseKana(0x30A2), isTrue); // ア
      expect(isJapaneseKana(0x4E00), isFalse);
      expect(isKoreanHangul(0xAC00), isTrue); // 가
      expect(isKoreanHangul(0x41), isFalse);
    });
  });

  group('提示只兜底、不当判据', () {
    test('客户端写死 zh-CN 也不许把英文翻成中文', () {
      expect(resolveTextLanguage('hello world', hint: 'zh-CN'),
          TextLanguage.english);
      expect(resolveTextLanguage('2026', hint: 'en'), TextLanguage.english);
      expect(resolveTextLanguage('2026'), TextLanguage.unknown);
    });

    test('提示解析：认得的全认，认不得的**不猜**', () {
      expect(parseTextLanguageHint('zh-CN'), TextLanguage.chinese);
      expect(parseTextLanguageHint('EN-us'), TextLanguage.english);
      expect(parseTextLanguageHint('ja-JP'), TextLanguage.japanese);
      expect(parseTextLanguageHint('ko-KR'), TextLanguage.korean);
      expect(parseTextLanguageHint('yue-Hant-HK'), TextLanguage.cantonese);
      expect(parseTextLanguageHint('ru'), isNull);
      expect(parseTextLanguageHint(''), isNull);
    });

  group('归一口径（跨仓闸的另一头）', () {
    test('只截主标签（与家族级 crate 同一口径）', () {
      expect(normalizeLanguageTag('zh-CN'), 'zh');
      expect(normalizeLanguageTag('EN-us'), 'en');
      expect(normalizeLanguageTag('  zh  '), 'zh');
      expect(normalizeLanguageTag('yue-Hant-HK'), 'yue');
      expect(normalizeLanguageTag('pt_BR'), 'pt');
      expect(normalizeLanguageTag(''), '');
    });

    test('前缀不是语种：zhongwen（拼音）不许当成中文', () {
      // ⚠️ **承重**：前缀匹配会把「zhongwen」当成中文 ⇒ ⇒ 英文内容被喂进
      // 中文族 ⇒ ⇒ **胡话**（失败长得像成功）。
      expect(parseTextLanguageHint('zhongwen'), isNull);
      expect(parseTextLanguageHint('engineering'), isNull);
      expect(parseTextLanguageHint('english'), isNull);
      // ⚠️ 但**真的**是语种的那种写法照旧认。
      expect(parseTextLanguageHint('en_US'), TextLanguage.english);
      expect(parseTextLanguageHint('cmn-Hans'), TextLanguage.chinese);
    });

    test('归一用例表：与家族级 crate 逐字一致（跨仓闸钉住）', () {
      for (final c in kLanguageTagCases) {
        expect(normalizeLanguageTag(c[0]), c[1], reason: c[0]);
      }
    });
  });
  });

  group('词表（跨仓闸的另一头）', () {
    test('id 与显示名逐字对上', () {
      expect(kTextLanguages.length, 5);
      expect(kTextLanguages.first.id, 'zh');
      expect(kTextLanguages.first.label, '中文');
      for (final l in kTextLanguages) {
        expect(l.id.isNotEmpty, isTrue);
        expect(l.label.isNotEmpty, isTrue);
      }
      // ⚠️ **每个 id 都要能解析回自己** ⇒ ⇒ 词表与解析器不许各说各话。
      for (final l in kTextLanguages) {
        expect(parseTextLanguageHint(l.id)?.id, l.id, reason: l.id);
      }
    });

    test('unknown 不是一种语言 ⇒ 不许进词表', () {
      expect(kTextLanguages.any((l) => l.id == 'unknown'), isFalse);
      expect(TextLanguage.unknown.id, isNull);
      expect(TextLanguage.unknown.label, '未知语种');
    });

    test('id 与扩展里的 getter 逐字一致', () {
      expect(TextLanguage.chinese.id, 'zh');
      expect(TextLanguage.chinese.label, '中文');
      expect(TextLanguage.english.id, 'en');
      expect(TextLanguage.english.label, '英文');
      expect(TextLanguage.japanese.id, 'ja');
      expect(TextLanguage.korean.id, 'ko');
      expect(TextLanguage.cantonese.id, 'yue');
    });
  });

  group('输出语言指令', () {
    test('五种语种各有一句，且与家族级 crate 逐字一致（跨仓闸钉住）', () {
      expect(kReplyInstructions.length, 5);
      expect(kReplyInstructions['zh'], '请用中文回答。');
      expect(kReplyInstructions['en'], 'Reply in English.');
      expect(
          replyInstructionFor(TextLanguage.chinese), '请用中文回答。');
      expect(replyInstructionFor(TextLanguage.english), 'Reply in English.');
      // ⚠️ **判不出 ⇒ ⇒ 没有指令**（不许猜）⇒ ⇒ 老行为不变。
      expect(replyInstructionFor(TextLanguage.unknown), isNull);
    });
  });
}
