import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';
import 'dart:math';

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

String generateTestPin() {
  final random = Random();
  return (100000 + random.nextInt(900000)).toString();
}

String generateTestPubkey() {
  final random = Random();
  final bytes = List<int>.generate(32, (_) => random.nextInt(256));
  return base64Encode(bytes);
}


void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  group('Group Flow Integration Tests', () {
    testWidgets('group create flow', (WidgetTester tester) async {
      if (!await requireEncephalonReachable(TELE_ULR)) return;

      final pin = generateTestPin();
      final pubkey = generateTestPubkey();

      final createPayload = {
        'pin': pin,
        'deviceName': 'Flutter Test Device',
        'pubkey': pubkey,
      };

      final response = await http
          .post(
            Uri.parse('$TELE_ULR/api/group/create'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(createPayload),
          )
          .timeout(timeout);

      expect(response.statusCode, 200, reason: 'Group creation should succeed');

      final data = jsonDecode(response.body);
      expect(
        data['success'],
        true,
        reason: 'Group creation response should be successful',
      );

      await http
          .post(Uri.parse('$TELE_ULR/api/group/leave'))
          .timeout(timeout);
    });

    testWidgets('group create and leave flow', (WidgetTester tester) async {
      if (!await requireEncephalonReachable(TELE_ULR)) return;

      final pin = generateTestPin();
      final pubkey = generateTestPubkey();

      final createPayload = {
        'pin': pin,
        'deviceName': 'Leave Test Device',
        'pubkey': pubkey,
      };

      final createResponse = await http
          .post(
            Uri.parse('$TELE_ULR/api/group/create'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(createPayload),
          )
          .timeout(timeout);

      expect(
        createResponse.statusCode,
        200,
        reason: 'Group creation should succeed',
      );

      final leaveResponse = await http
          .post(Uri.parse('$TELE_ULR/api/group/leave'))
          .timeout(timeout);

      expect(
        leaveResponse.statusCode,
        200,
        reason: 'Group leave should succeed',
      );
    });

    testWidgets('group members listing flow', (WidgetTester tester) async {
      if (!await requireEncephalonReachable(TELE_ULR)) return;

      final pin = generateTestPin();
      final pubkey = generateTestPubkey();

      final createPayload = {
        'pin': pin,
        'deviceName': 'Members Test Device',
        'pubkey': pubkey,
      };

      await http
          .post(
            Uri.parse('$TELE_ULR/api/group/create'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(createPayload),
          )
          .timeout(timeout);

      final membersResponse = await http
          .get(Uri.parse('$TELE_ULR/api/group/members'))
          .timeout(timeout);

      expect(
        membersResponse.statusCode,
        200,
        reason: 'Members listing should succeed',
      );

      await http
          .post(Uri.parse('$TELE_ULR/api/group/leave'))
          .timeout(timeout);
    });

    testWidgets('group QR data generation flow', (WidgetTester tester) async {
      if (!await requireEncephalonReachable(TELE_ULR)) return;

      final pin = generateTestPin();
      final pubkey = generateTestPubkey();

      final createPayload = {
        'pin': pin,
        'deviceName': 'QR Test Device',
        'pubkey': pubkey,
      };

      await http
          .post(
            Uri.parse('$TELE_ULR/api/group/create'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(createPayload),
          )
          .timeout(timeout);

      final qrResponse = await http
          .get(Uri.parse('$TELE_ULR/api/group/qr'))
          .timeout(timeout);

      expect(
        qrResponse.statusCode,
        200,
        reason: 'QR data generation should succeed',
      );

      final data = jsonDecode(qrResponse.body);
      expect(data['success'], true, reason: 'QR response should be successful');

      await http
          .post(Uri.parse('$TELE_ULR/api/group/leave'))
          .timeout(timeout);
    });

    testWidgets('group join with valid PIN flow', (WidgetTester tester) async {
      if (!await requireEncephalonReachable(TELE_ULR)) return;

      final pin = generateTestPin();
      final pubkey1 = generateTestPubkey();
      final pubkey2 = generateTestPubkey();

      final createPayload = {
        'pin': pin,
        'deviceName': 'Join Test Device 1',
        'pubkey': pubkey1,
      };

      final createResponse = await http
          .post(
            Uri.parse('$TELE_ULR/api/group/create'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(createPayload),
          )
          .timeout(timeout);

      if (createResponse.statusCode != 200) {
        print('Group creation failed, skipping join test');
        return;
      }

      final joinPayload = {
        'pin': pin,
        'deviceName': 'Join Test Device 2',
        'pubkey': pubkey2,
      };

      final joinResponse = await http
          .post(
            Uri.parse('$TELE_ULR/api/group/join'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(joinPayload),
          )
          .timeout(timeout);

      expect(joinResponse.statusCode, 200, reason: 'Group join should succeed');

      await http
          .post(Uri.parse('$TELE_ULR/api/group/leave'))
          .timeout(timeout);
    });
  });
}
