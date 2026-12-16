import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/screens/providers_screen.dart';
import 'package:shadow_mobile/services/encephalon/brain_transport.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';

const _jsonHeaders = {
  'content-type': 'application/json; charset=utf-8',
};

Map<String, dynamic> _providerJson(List<Map<String, dynamic>> models) => {
      'id': 'prov-mimo',
      'name': 'Xiaomi MiMo',
      'provider_type': 'openai',
      'api_base': 'https://api.xiaomimimo.com/v1',
      'base_url': 'https://api.xiaomimimo.com/v1',
      'api_standard': 'openai',
      'enabled': true,
      'selected_model': null,
      'preset_id': 'xiaomi-mimo',
      'builtin': false,
      'models': models,
    };

/// 大脑那份形状的模型清单（读视图：`capabilities` 数组 ＋ 来源列）。
List<Map<String, dynamic>> _brainModels() => [
      {
        'id': 'mimo-v2.5-tts',
        'name': 'mimo-v2.5-tts',
        'capabilities': ['tts'],
        'capability_source': 'catalog',
        'available': true,
      },
    ];

void main() {
  test(
    '⚠️ 连接断了（Broken pipe）⇒ ⇒ 换一条**新连接**重试一次 ⇒ ⇒ 拉模型清单照样成功',
    () async {
      var calls = 0;
      final client = EncephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: MockClient((req) async {
          calls++;
          if (calls == 1) {
            // ⚠️ **这就是用户截图里那一条的形状**（Android／Linux：errno 32
            // ⇒ 逐字「Broken pipe」）。
            throw http.ClientException('Broken pipe', req.url);
          }
          return http.Response(
            jsonEncode({
              'models': _brainModels(),
              'count': _brainModels().length,
            }),
            200,
            headers: _jsonHeaders,
          );
        }),
      );

      final models = await client.fetchProviderModels('prov-mimo');
      expect(
        calls,
        2,
        reason: '断了必须换新连接再试一次（一次就放弃 ⇒ 用户看到裸的 Broken pipe）',
      );
      expect(models.single.id, 'mimo-v2.5-tts');
    },
  );

  test(
    '⚠️ 断了两次 ⇒ ⇒ 抛「传输层失败」（**不是**把裸的 ClientException 甩给界面）',
    () async {
      var calls = 0;
      final client = EncephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: MockClient((req) async {
          calls++;
          throw http.ClientException('Broken pipe', req.url);
        }),
      );

      await expectLater(
        client.fetchProviderModels('prov-mimo'),
        throwsA(
          isA<BrainTransportException>()
              .having((e) => e.retried, 'retried', isTrue)
              .having((e) => e.toString(), 'toString', contains('Broken pipe'))
              .having((e) => e.toString(), 'toString',
                  contains('/models/providers/prov-mimo/fetch-models')),
        ),
      );
      expect(calls, 2, reason: '只重试一次 ⇒ 不许无限重发');
    },
  );

  test(
    '⚠️ **不幂等**的 POST（建会话）断了 ⇒ ⇒ **不许重发**（会把一条会话建两遍）',
    () async {
      var calls = 0;
      final client = EncephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: MockClient((req) async {
          calls++;
          throw http.ClientException('Broken pipe', req.url);
        }),
      );

      await expectLater(
        client.createConversation(agent: 'temporal'),
        throwsA(isA<BrainTransportException>()
            .having((e) => e.retried, 'retried', isFalse)),
      );
      expect(
        calls,
        1,
        reason: '非幂等的写操作断了只报失败 ⇒ 绝不许自动重发',
      );
    },
  );

  test(
    '⚠️ 大脑重启换了口 ⇒ ⇒ 重试要打**新口**（拿旧口重发一定还是死的）',
    () async {
      final seen = <Uri>[];
      late EncephalonClient client;
      client = EncephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: MockClient((req) async {
          seen.add(req.url);
          if (seen.length == 1) {
            // ⚠️ 第一次：连接断了 ⇒ ⇒ 顺手把脑面指到**新口**（大脑重启了）。
            client.setBaseUrl('http://127.0.0.1:60081');
            throw http.ClientException('Broken pipe', req.url);
          }
          return http.Response(
            jsonEncode({'models': _brainModels(), 'count': _brainModels().length}),
            200,
            headers: _jsonHeaders,
          );
        }),
      );

      await client.fetchProviderModels('prov-mimo');
      expect(seen.length, 2);
      expect(
        seen[1].port,
        60081,
        reason: '重试必须重新解析地址（脑面端口是运行时随机的）',
      );
    },
  );

  test(
    '⚠️ 大脑回了 500 ⇒ ⇒ **不许重试**（那是判决，重试还是那个判决）',
    () async {
      var calls = 0;
      final client = EncephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: MockClient((req) async {
          calls++;
          return http.Response(
            jsonEncode({'error': 'upstream is down'}),
            500,
            headers: _jsonHeaders,
          );
        }),
      );

      await expectLater(
        client.fetchProviderModels('prov-mimo'),
        throwsA(isA<EncephalonException>()),
      );
      expect(calls, 1, reason: '大脑的判决不重试');
    },
  );

  test(
    '⚠️⚠️ 刷新失败 ⇒ ⇒ **整页不许变红** ⇒ ⇒ 错只落在**这一条**身上（列表照旧）',
    () async {
      final client = EncephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: MockClient((req) async {
          final path = req.url.path;
          if (path == '/models/providers' && req.method == 'GET') {
            return http.Response(
              jsonEncode([_providerJson(const [])]),
              200,
              headers: _jsonHeaders,
            );
          }
          if (path == '/models/providers/presets') {
            return http.Response(
              jsonEncode(const []),
              200,
              headers: _jsonHeaders,
            );
          }
          if (path == '/models/providers/prov-mimo/fetch-models') {
            // ⚠️ 这一发**永远断** ⇒ ⇒ 刷新必然失败。
            throw http.ClientException('Broken pipe', req.url);
          }
          return http.Response('{}', 404);
        }),
      );

      final notifier = ProvidersNotifier(client);
      await notifier.loadProviders();
      expect(notifier.state.providers.length, 1, reason: '列表读到了');

      await notifier.refreshModels('prov-mimo');

      expect(
        notifier.state.error,
        isNull,
        reason: '一条刷新失败不许掀整页（否则用户连别的供应商都点不了）',
      );
      expect(
        notifier.state.providerErrors['prov-mimo'],
        isNotNull,
        reason: '错必须落在这一条自己身上',
      );
      expect(
        notifier.state.providers.length,
        1,
        reason: '列表照旧（用户还要挑别的供应商）',
      );
    },
  );

  test(
    '⚠️ 刷新成功 ⇒ ⇒ 这一条之前的错被清掉（不许留旧错吓人）',
    () async {
      var failFetch = true;
      final client = EncephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: MockClient((req) async {
          final path = req.url.path;
          if (path == '/models/providers' && req.method == 'GET') {
            return http.Response(
              jsonEncode([_providerJson(const [])]),
              200,
              headers: _jsonHeaders,
            );
          }
          if (path == '/models/providers/presets') {
            return http.Response(
              jsonEncode(const []),
              200,
              headers: _jsonHeaders,
            );
          }
          if (path == '/models/providers/prov-mimo/fetch-models') {
            if (failFetch) {
              throw http.ClientException('Broken pipe', req.url);
            }
            return http.Response(
              jsonEncode({
                'models': _brainModels(),
                'count': _brainModels().length,
              }),
              200,
              headers: _jsonHeaders,
            );
          }
          return http.Response('{}', 404);
        }),
      );

      final notifier = ProvidersNotifier(client);
      await notifier.loadProviders();
      await notifier.refreshModels('prov-mimo');
      expect(notifier.state.providerErrors['prov-mimo'], isNotNull);

      failFetch = false;
      await notifier.refreshModels('prov-mimo');
      expect(
        notifier.state.providerErrors['prov-mimo'],
        isNull,
        reason: '拉到了 ⇒ 这一条的错必须清掉',
      );
    },
  );
}
