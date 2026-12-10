import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/services/endbrain_endpoint.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'package:shadow_mobile/services/session_transfer_service.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/utils/failure_kind.dart';

/// 「桌面脑面的端口运行时才知道」这一刀的**行为判据**（2026-12-10）。
///
/// ## 这一刀在钉什么
///
/// 桌面端那张面（桌面脑面）改成**随机端口**（Rust 侧绑 `127.0.0.1:0`，取
/// `listener.local_addr()` 的真实端口）⇒ ⇒ 那个端口**运行时才知道**
/// ⇒ ⇒ 移动端**不许**把任何固定端口当桌面脑面的默认 ⇒ ⇒
///
/// - 「没配」就是**真的没配**（空），**不许**静默兜底到任何端口；
/// - 没配时请求**明确报错**（不许拼出相对 URI 变成说不清的连接错误）；
/// - 两张面（端脑面 / 记忆面）的默认地址**同源**（同一处常量）。
///
/// ⚠️ **桌面端那一刀已在同一分支提交**（3f4f30f7，**未推远端**） —— 移动端这一面已经不假设固定端口了，但
///    「桌面端运行时把真实端口报上来」那一条**还没落地** ⇒ ⇒ 在那之前
///    跨设备续接只能靠**用户手填** `host:port`。
void main() {
  group('端脑面地址：没有「默认端口」', () {
    test('两个 client 的默认地址**同源**且都是「未配置」（不是任何端口）', () {
      expect(PrefrontalClient.defaultBaseUrl, unconfiguredEndpoint);
      expect(TelencephalonClient.defaultBaseUrl, unconfiguredEndpoint);
      expect(unconfiguredEndpoint, isEmpty);
      expect(unconfiguredEndpoint, isNot(contains('60080')));
      expect(isEndpointConfigured(PrefrontalClient.defaultBaseUrl), isFalse);
      expect(isEndpointConfigured(TelencephalonClient.defaultBaseUrl), isFalse);
    });

    test('两个 client 新建时都**没有地址**（不回落任何端口）', () {
      expect(PrefrontalClient().baseUrl, isEmpty);
      expect(TelencephalonClient().baseUrl, isEmpty);
    });

    test('端脑 client 没配地址时：请求**明确报错**（族码归「没配」）', () async {
      final client = TelencephalonClient();
      Object? caught;
      try {
        await client.health();
      } catch (e) {
        caught = e;
      }

      expect(caught, isA<TelencephalonException>());
      expect(caught.toString(), contains('not configured'));
      // ⇒ ⇒ 族码归到「没配」那一族 ⇒ ⇒ 界面显示「没配」而不是「读不到」。
      final code =
          caught is TelencephalonException ? caught.code : null;
      expect(telencephalonFailureKind(code), FailureKind.notConfigured);
    });

    test('前额叶 client 没配地址时：请求**明确报错**（族码归「没配」）', () async {
      final client = PrefrontalClient();
      Object? caught;
      try {
        await client.listSessions();
      } catch (e) {
        caught = e;
      }

      expect(caught, isA<PrefrontalApiException>());
      expect(caught.toString(), contains('not configured'));
      expect(prefrontalFailureKindOf(caught!), FailureKind.notConfigured);
    });
  });

  group('host:port 解析：非法就失败（**不许兜底**）', () {
    test('合法形状解析出 host 与 port', () {
      final parsed = parseHostPort('192.168.1.10:8080');
      expect(parsed, isNotNull);
      expect(parsed!.host, '192.168.1.10');
      expect(parsed.port, 8080);
      expect(parsed.hostPort, '192.168.1.10:8080');
      expect(parsed.httpUrl, 'http://192.168.1.10:8080');
    });

    test('空 / 非数字 / 越界 / 缺主机 ⇒ ⇒ **解析失败**（不是默认端口）', () {
      expect(parseHostPort(''), isNull);
      expect(parseHostPort('   '), isNull);
      expect(parseHostPort('192.168.1.10'), isNull);
      expect(parseHostPort('192.168.1.10:'), isNull);
      expect(parseHostPort('192.168.1.10:abc'), isNull);
      expect(parseHostPort('192.168.1.10:0'), isNull);
      expect(parseHostPort('192.168.1.10:65536'), isNull);
      expect(parseHostPort(':8080'), isNull);
    });

    test('整段地址（带 scheme）也认 —— 用户整个粘进来也不算错', () {
      final parsed = parseHostPort('http://192.168.1.10:8080');
      expect(parsed?.host, '192.168.1.10');
      expect(parsed?.port, 8080);
    });
  });

  group('会话迁移：不再有凭空造出来的 peer', () {
    test('没配地址时：discoverPeers **不产出** localhost:60080 那个假 peer', () async {
      final service = SessionTransferService(
        client: MockClient((_) async => http.Response('{}', 404)),
      );

      final peers = await service.discoverPeers();

      expect(
        peers.any((p) => p.host == 'localhost' && p.port == 60080),
        isFalse,
        reason: '不许凭空造一个 localhost:60080 的假 peer',
      );
      expect(peers.where((p) => p.isLocal), isEmpty);
    });

    test('配了地址时：「本机」那一枚从**实际地址**取', () async {
      final service = SessionTransferService(
        client: MockClient((_) async => http.Response('{}', 404)),
        baseUrl: 'http://127.0.0.1:43210',
      );

      final peers = await service.discoverPeers();
      final local = peers.where((p) => p.isLocal).toList();

      expect(local.length, 1);
      expect(local.single.host, '127.0.0.1');
      expect(local.single.port, 43210);
    });

    test('没配地址时：exportSession **明确报错**（不许打到一个假地址上）', () async {
      final service = SessionTransferService(
        client: MockClient((_) async => http.Response('{}', 200)),
      );

      await expectLater(
        service.exportSession('s1'),
        throwsA(isA<StateError>()),
      );
    });
  });
}
