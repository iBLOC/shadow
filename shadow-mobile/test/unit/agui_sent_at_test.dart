import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/agui/agui_types.dart';

/// **发送时间那一格** —— 用户按下发送时的本地时间随请求走，端脑据此说
/// 「今天」是哪一天。
///
/// ⚠️ 为什么要有判据：「带上了」与「构造了但没发出去」在界面上长得一模一样。
void main() {
  group('发送时间', () {
    test('本地时间带数值时区偏移（不是不带偏移的 ISO 串）', () {
      expect(
        formatSentAtWithOffset(
          DateTime(2026, 12, 8, 19, 35, 0),
          const Duration(hours: 8),
        ),
        '2026-12-08T19:35:00+08:00',
      );
    });

    test('西半球与半小时时区两种形状', () {
      expect(
        formatSentAtWithOffset(
          DateTime(2026, 12, 8, 7, 5, 9),
          const Duration(hours: -5),
        ),
        '2026-12-08T07:05:09-05:00',
      );
      expect(
        formatSentAtWithOffset(
          DateTime(2026, 12, 8, 19, 35, 0),
          const Duration(hours: 5, minutes: 30),
        ),
        '2026-12-08T19:35:00+05:30',
      );
    });

    test('formatSentAt 用的是这台机器的本地时区', () {
      final text = formatSentAt(DateTime(2026, 12, 8, 19, 35, 0));
      expect(text.startsWith('2026-12-08T19:35:00'), true);
      expect(RegExp(r'[+-]\d{2}:\d{2}$').hasMatch(text), true);
    });

    test('请求体里真的有 sentAt（不是构造了没发）', () {
      const req = AguiRunRequest(
        messages: [],
        sentAt: '2026-12-08T19:35:00+08:00',
      );
      expect(req.toJson()['sentAt'], '2026-12-08T19:35:00+08:00');
    });

    test('不带 ⇒ 不发这一段（老端脑照旧）', () {
      final json = const AguiRunRequest(messages: []).toJson();
      expect(json.containsKey('sentAt'), false);
    });

    test('续轮重建请求时带着它', () {
      const req = AguiRunRequest(
        threadId: 't1',
        messages: [],
        sentAt: '2026-12-08T19:35:00+08:00',
      );
      final rebuilt = req.copyWith(messages: const []);
      expect(rebuilt.toJson()['sentAt'], '2026-12-08T19:35:00+08:00');
    });
  });
}
