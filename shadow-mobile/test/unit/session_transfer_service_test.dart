import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/services/session_transfer_service.dart';

void main() {
  group('SessionTransferService.importSession', () {
    test('uses telencephalon and returns conversation_id, telencephalon_url, transferred_via', () async {
      final mockClient = MockClient((request) async {
        if (request.url.path.contains('/shadow/v1/conversations/')) {
          final body = request.body;
          expect(body.contains('"history"'), isTrue);
          return http.Response(
            '{"id": "conv-prefrontal-test", "agent": "prefrontal", "created_at": "2026-07-05T00:00:00.000Z", "updated_at": "2026-07-05T00:00:00.000Z", "history": []}',
            200,
          );
        }
        return http.Response('{}', 404);
      });

      final telencephalon = TelencephalonClient(
        baseUrl: 'http://localhost:60080',
        client: mockClient,
      );

      final service = SessionTransferService(
        client: mockClient,
        telencephalon: telencephalon,
      );

      final export = SessionExport(
        sessionId: 'test-session-123',
        messages: [
          {'role': 'user', 'text': 'Hello', 'timestamp': DateTime.now().millisecondsSinceEpoch},
          {'role': 'assistant', 'text': 'Hi there', 'timestamp': DateTime.now().millisecondsSinceEpoch},
        ],
        sizeBytes: 1024,
      );

      final result = await service.importSession(export);

      expect(result['conversation_id'], startsWith('conv-'));
      expect(result['telencephalon_url'], 'http://localhost:60080');
      expect(result['transferred_via'], 'telencephalon');
    });

    test('throws StateError when telencephalon is null', () async {
      final service = SessionTransferService();

      final export = SessionExport(
        sessionId: 'test-session-123',
        messages: [],
        sizeBytes: 0,
      );

      expect(
        () => service.importSession(export),
        throwsA(isA<StateError>()),
      );
    });
  });

  // ── 凭据那一格（判据源：telencephalon/src/api/door_policy.txt）──
  group('SessionTransferService.probePeer', () {
    // 探活发生在「还没拿到那台大脑的钥匙」的时刻 ⇒ 打 **open 门**的 agent card；
    // 打 `/v1/models`（read 门）⇒ 无凭据 ⇒ 401 ⇒ peer 进不了列表，
    // 而界面只说「连不上」＝失败长得像成功。
    test('探活打 open 门的 /.well-known/agent.json，不打 read 门的 /v1/models', () async {
      final hits = <String>[];
      final mock = MockClient((request) async {
        hits.add(request.url.path);
        if (request.url.path == '/.well-known/agent.json') {
          return http.Response(
            '{"name":"Shadow desktop","skills":[{"id":"chat"},{"id":"memory"}]}',
            200,
          );
        }
        // 真现场：read 门没有凭据 ⇒ 401
        return http.Response('{"error":"missing credential"}', 401);
      });

      final p = await SessionTransferService(client: mock)
          .probePeer('http://192.168.31.5:60080');

      expect(hits, ['/.well-known/agent.json']);
      expect(p.name, 'Shadow desktop');
      expect(p.capabilities, ['chat', 'memory']);
    });

    test('open 门那一发不带凭据也不会抛（探活靠它）', () async {
      final mock = MockClient((request) async {
        expect(request.headers['X-Admin-Token'], isNull);
        return http.Response('{"name":"Peer"}', 200);
      });
      final peer = await SessionTransferService(client: mock)
          .probePeer('http://127.0.0.1:60080');
      expect(peer.id, '127.0.0.1:60080');
    });
  });

  group('SessionTransferService.exportSession credentials', () {
    test('/api/sessions/*/export 是 auto 门 ⇒ GET 走 read ⇒ 递影子锁 ∪ admin', () async {
      Map<String, String>? seen;
      final mock = MockClient((request) async {
        seen = request.headers;
        return http.Response('{"session_id":"s1","messages":[],"size_bytes":0}', 200);
      });
      final brain = TelencephalonClient(
        baseUrl: 'http://192.168.31.5:60080',
        apiKey: 'shadow-key-test',
        adminToken: 'admin-token-test',
        client: mock,
      );
      await SessionTransferService(
        client: mock,
        baseUrl: 'http://192.168.31.5:60080',
        telencephalon: brain,
      ).exportSession('s1');

      expect(seen!['X-Shadow-Key'], 'shadow-key-test');
      expect(seen!['X-Admin-Token'], 'admin-token-test');
    });

    test('钥匙拿不到时**不带**那个头 —— 绝不塞空串（空串与空串相等 ⇒ 门被骗开）', () async {
      Map<String, String>? seen;
      final mock = MockClient((request) async {
        seen = request.headers;
        return http.Response('{"session_id":"s1","messages":[],"size_bytes":0}', 200);
      });
      await SessionTransferService(client: mock, baseUrl: 'http://127.0.0.1:60080')
          .exportSession('s1');

      expect(seen!['X-Shadow-Key'], isNull);
      expect(seen!['X-Admin-Token'], isNull);
    });
  });
}
