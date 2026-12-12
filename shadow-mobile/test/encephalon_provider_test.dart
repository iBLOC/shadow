import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;
import 'package:shadow_mobile/providers/encephalon_provider.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';

void main() {
  group('EncephalonNotifier', () {
    late http.Client mockClient;
    late EncephalonClient client;

    setUp(() {
      mockClient = http_testing.MockClient((request) async {
        final path = request.url.path;
        if (path == '/.well-known/agent.json') {
          return http.Response(
            jsonEncode({'id': 'tele-1', 'name': 'test-encephalon'}),
            200,
          );
        }
        if (path == '/shadow/v1/agents') {
          return http.Response(
            jsonEncode({
              'encephalon': {
                'id': 'tele-1',
                'instance_name': 'inst',
                'default_agent': 'prefrontal',
              },
              'agents': [],
            }),
            200,
          );
        }
        return http.Response('Not Found', 404);
      });
      client = EncephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: mockClient,
      );
    });

    test('initial state is stopped and **unconfigured** (no default port)', () {
      final notifier = EncephalonNotifier(client: client);
      expect(notifier.state.status, EncephalonStatus.stopped);
      // ⚠️ **2026-12-10 桌面端随机端口那一刀** —— 桌面端那张面的端口
      // **运行时才知道** ⇒ ⇒ 「没配」就是**真的没配**（空）⇒ ⇒ **不许**
      // 兜底到任何固定端口（那会让「连不上」长得像「连上了别的东西」）。
      expect(notifier.state.connection.baseUrl, isEmpty);
      expect(notifier.state.encephalonId, isNull);
    });

    test('setBaseUrl updates client and state', () {
      final notifier = EncephalonNotifier(client: client);
      notifier.setBaseUrl('http://10.0.0.5:60080');
      expect(notifier.state.connection.baseUrl, 'http://10.0.0.5:60080');
      expect(client.baseUrl, 'http://10.0.0.5:60080');
    });

    test('setAdminToken updates client (no state field exposed)', () {
      final notifier = EncephalonNotifier(client: client);
      notifier.setAdminToken('top-secret');
      expect(client.adminToken, 'top-secret');
    });

    test('setAdminToken(null) clears the token', () {
      final notifier = EncephalonNotifier(client: client);
      notifier.setAdminToken('first');
      notifier.setAdminToken(null);
      expect(client.adminToken, isNull);
    });

    test('refreshStatus marks running on 200 and records encephalon id',
        () async {
      final notifier = EncephalonNotifier(client: client);
      await notifier.refreshStatus();
      expect(notifier.state.status, EncephalonStatus.running);
      expect(notifier.state.encephalonId, 'tele-1');
      expect(notifier.state.lastCheck, isNotNull);
      expect(notifier.state.error, isNull);
    });

    test('refreshStatus marks unreachable on transport failure', () async {
      final failingClient = EncephalonClient(
        baseUrl: 'http://127.0.0.1:1',
        client: http_testing.MockClient(
          (request) async => throw Exception('connection refused'),
        ),
      );
      final notifier = EncephalonNotifier(client: failingClient);
      await notifier.refreshStatus();
      expect(notifier.state.status, EncephalonStatus.unreachable);
      expect(notifier.state.error, isNotNull);
      expect(notifier.state.lastCheck, isNotNull);
    });

    test('refreshLobes parses encephalon envelope', () async {
      final notifier = EncephalonNotifier(client: client);
      await notifier.refreshLobes();
      expect(notifier.state.encephalonId, 'tele-1');
      expect(notifier.state.defaultAgent, 'prefrontal');
      expect(notifier.state.lobes, isEmpty);
    });

    test('refreshLobes marks error on failure but does not flip status', () async {
      final failingClient = EncephalonClient(
        baseUrl: 'http://127.0.0.1:1',
        client: http_testing.MockClient(
          (request) async => throw Exception('boom'),
        ),
      );
      final notifier = EncephalonNotifier(client: failingClient);
      await notifier.refreshLobes();
      expect(notifier.state.error, isNotNull);
      expect(notifier.state.status, EncephalonStatus.stopped);
    });
  });
}