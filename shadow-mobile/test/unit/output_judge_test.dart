// Judgement of one generated text — the rule that keeps a **garbage**
// backend from turning into a **fake speed**.
//
// ⚠️ These are **pure** tests (no device, no plugin): the point of
// `OutputJudge.judge` is that "did it really answer?" must be decidable
// without a phone — otherwise the check would only ever run on a device
// that happens to be plugged in.
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/output_judge.dart';

void main() {
  group('OutputJudge.judge — 真答案放行', () {
    test('一句正常的英文自我介绍通过', () {
      final v = OutputJudge.judge(
          'Hello! I am a small language model running on your phone.');
      expect(v.ok, isTrue);
      expect(v.reason, isNull);
      expect(v.text, contains('small language model'));
    });

    test('一句正常的中文回答通过', () {
      final v = OutputJudge.judge('我是一个运行在你手机上的小语言模型。');
      expect(v.ok, isTrue);
    });

    test('数字为主的答案通过（比例不压倒性）', () {
      final v = OutputJudge.judge('The answer is 2024-07-23 exactly.');
      expect(v.ok, isTrue);
    });
  });

  group('OutputJudge.judge — 假答案判失败', () {
    test('空输出判失败', () {
      final v = OutputJudge.judge('');
      expect(v.ok, isFalse);
      expect(v.reason, contains('no text'));
    });

    test('null 判失败（不是「慢」，是「没跑」）', () {
      final v = OutputJudge.judge(null);
      expect(v.ok, isFalse);
      expect(v.reason, isNotNull);
    });

    test('只有空白判失败', () {
      final v = OutputJudge.judge('   \n\t  ');
      expect(v.ok, isFalse);
    });

    test('太短判失败（折不出 token 数）', () {
      final v = OutputJudge.judge('Hi.');
      expect(v.ok, isFalse);
      expect(v.reason, contains('too short'));
    });

    test('bench 实测的那种乱码（全 F）判失败', () {
      // 那是 GPU 腿在真机上的真实产物形状。
      final v = OutputJudge.judge('FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF');
      expect(v.ok, isFalse);
      expect(v.reason, contains('degenerate'));
    });

    test('重复一个词也算退化', () {
      final v = OutputJudge.judge('哈哈哈哈哈哈哈哈哈哈');
      expect(v.ok, isFalse);
      expect(v.reason, contains('degenerate'));
    });

    test('失败时没有文本可量（不许拿它算速度）', () {
      final v = OutputJudge.judge('FFFFFFFFFFFFFFFF');
      expect(v.text, isNull);
    });
  });
}
