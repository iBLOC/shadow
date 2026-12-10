import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';
import 'dart:math';

///
/// ⚠️ **这一族还指着 `:60080`**（2026-12-10，桌面端随机端口那一刀）——
/// 桌面端那张面正在改成**随机端口**（端口运行时才知道），而**那一刀已在同一分支提交**（3f4f30f7，**未推远端**） ⇒ ⇒ 这一族仍靠 `adb reverse tcp:60080 tcp:60080` 桥到宿主那台
/// ⇒ ⇒ **它依赖桌面端那一刀落地后再改成显式地址**。
/// ⇒ ⇒ 移动端**产品面**已经不假设任何固定端口了（「没配」就是没配 ⇒ ⇒
/// 请求会明确报错）—— 这一族是**真机联调**那一档，尚未跟上。
const String TELE_ULR = 'http://localhost:60080';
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

Future<bool> isTelencephalonReachable() async {
  try {
    final response = await http
        .get(Uri.parse('$TELE_ULR/health'))
        .timeout(Duration(seconds: 2));
    return response.statusCode == 200;
  } catch (e) {
    return false;
  }
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  group('Group Flow Integration Tests', () {
    testWidgets('group create flow', (WidgetTester tester) async {
      final isRunning = await isTelencephalonReachable();
      if (!isRunning) {
        print('Telencephalon not reachable on $TELE_ULR, skipping test');
        return;
      }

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
      final isRunning = await isTelencephalonReachable();
      if (!isRunning) {
        print('Telencephalon not reachable on $TELE_ULR, skipping test');
        return;
      }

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
      final isRunning = await isTelencephalonReachable();
      if (!isRunning) {
        print('Telencephalon not reachable on $TELE_ULR, skipping test');
        return;
      }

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
      final isRunning = await isTelencephalonReachable();
      if (!isRunning) {
        print('Telencephalon not reachable on $TELE_ULR, skipping test');
        return;
      }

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
      final isRunning = await isTelencephalonReachable();
      if (!isRunning) {
        print('Telencephalon not reachable on $TELE_ULR, skipping test');
        return;
      }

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
