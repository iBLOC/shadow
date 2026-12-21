import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';

import 'encephalon_test_endpoint.dart';

///
/// ⚠️ **地址不再写死**（2026-12-10，桌面端随机端口那一刀）——
/// 桌面端那张面是**随机端口**（端口运行时才知道；那一刀已在同一分支提交：
/// 3f4f30f7，**未推远端**）⇒ ⇒ 这一族的地址**从 ENCEPHALON_URL 来**
/// （`--dart-define=ENCEPHALON_URL=http://127.0.0.1:<设备侧口>`）⇒ ⇒
/// **没配 ⇒ 明确跳过**（说清为什么），**配了却探不通 ⇒ 红**（不许静默跳过：
/// 连不上却算绿 ＝ 失败长得像成功）。
/// ⇒ ⇒ 桥法：`adb reverse tcp:<设备侧口> tcp:<宿主实际口>` —— 宿主侧那个口
/// ⇒ ⇒ 就是桌面端脑面的**实际**口（**每次启动都不一样** ⇒ ⇒ 不许写死）。
/// ⇒ ⇒ 移动端**产品面**已经不假设任何固定端口了（「没配」就是没配 ⇒ ⇒
/// 请求会明确报错）。
final String TELE_ULR = encephalonTestUrl;
const Duration timeout = Duration(seconds: 10);


void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  group('Memory Flow Integration Tests', () {
    testWidgets('memory search via Prefrontal', (WidgetTester tester) async {
      if (!await requireEncephalonReachable(TELE_ULR)) return;

      final response = await http
          .get(Uri.parse('$TELE_ULR/api/memory/search?q=test&limit=5'))
          .timeout(timeout);

      expect(response.statusCode, 200, reason: 'Memory search should succeed');

      final data = jsonDecode(response.body);
      expect(
        data['success'],
        true,
        reason: 'Search response should be successful',
      );
    });

    testWidgets('session creation and memory association flow', (
      WidgetTester tester,
    ) async {
      if (!await requireEncephalonReachable(TELE_ULR)) return;

      final sessionPayload = {
        'name': 'Memory Test Session ${DateTime.now().millisecondsSinceEpoch}',
      };

      final sessionResponse = await http
          .post(
            Uri.parse('$TELE_ULR/api/sessions'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(sessionPayload),
          )
          .timeout(timeout);

      expect(
        sessionResponse.statusCode,
        200,
        reason: 'Session creation should succeed',
      );

      final sessionData = jsonDecode(sessionResponse.body);
      expect(
        sessionData['success'],
        true,
        reason: 'Session creation response should be successful',
      );

      if (sessionData['data'] != null) {
        final sessionId = sessionData['data']['id'];

        final messagePayload = {
          'role': 'user',
          'content': 'Test memory message',
        };

        final messageResponse = await http
            .post(
              Uri.parse('$TELE_ULR/api/sessions/$sessionId/messages'),
              headers: {'Content-Type': 'application/json'},
              body: jsonEncode(messagePayload),
            )
            .timeout(timeout);

        expect(
          messageResponse.statusCode,
          200,
          reason: 'Message addition should succeed',
        );

        final deleteResponse = await http
            .delete(Uri.parse('$TELE_ULR/api/sessions/$sessionId'))
            .timeout(timeout);

        expect(
          deleteResponse.statusCode,
          200,
          reason: 'Session deletion should succeed',
        );
      }
    });

    testWidgets('conversations listing flow', (WidgetTester tester) async {
      if (!await requireEncephalonReachable(TELE_ULR)) return;

      final createPayload = {
        'name': 'Conv Test Session ${DateTime.now().millisecondsSinceEpoch}',
      };

      await http
          .post(
            Uri.parse('$TELE_ULR/api/sessions'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(createPayload),
          )
          .timeout(timeout);

      final response = await http
          .get(Uri.parse('$TELE_ULR/api/conversations'))
          .timeout(timeout);

      expect(
        response.statusCode,
        200,
        reason: 'Conversations listing should succeed',
      );

      final data = jsonDecode(response.body);
      expect(
        data['success'],
        true,
        reason: 'Conversations response should be successful',
      );
    });

    testWidgets('multiple session lifecycle flow', (WidgetTester tester) async {
      if (!await requireEncephalonReachable(TELE_ULR)) return;

      final sessionIds = <String>[];

      for (int i = 0; i < 3; i++) {
        final sessionPayload = {
          'name':
              'Multi Session Test ${DateTime.now().millisecondsSinceEpoch}-$i',
        };

        final createResponse = await http
            .post(
              Uri.parse('$TELE_ULR/api/sessions'),
              headers: {'Content-Type': 'application/json'},
              body: jsonEncode(sessionPayload),
            )
            .timeout(timeout);

        if (createResponse.statusCode == 200) {
          final data = jsonDecode(createResponse.body);
          if (data['data'] != null) {
            sessionIds.add(data['data']['id']);
          }
        }
      }

      expect(
        sessionIds.length,
        greaterThan(0),
        reason: 'Should create at least one session',
      );

      final listResponse = await http
          .get(Uri.parse('$TELE_ULR/api/sessions'))
          .timeout(timeout);

      expect(
        listResponse.statusCode,
        200,
        reason: 'Session listing should succeed',
      );

      for (final sessionId in sessionIds) {
        await http
            .delete(Uri.parse('$TELE_ULR/api/sessions/$sessionId'))
            .timeout(timeout);
      }
    });
  });
}
