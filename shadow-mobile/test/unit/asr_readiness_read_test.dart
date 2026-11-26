// **读「这台大脑的 asr 档现在指向谁」** —— 读面（云 id 的口径）。
//
// ⚠️ **端脑那套分流的口径**（`provider_for_model` 只在**云供应商**里找
// ⇒ ⇒ 内置条目压根不在存储里 ⇒ ⇒ 天然不会命中）⇒ ⇒ 客户端必须用
// **同一个口径**判 ⇒ ⇒ 不许自己另造一套。
//
// ⚠️ 与桌面端 `src/lib/__tests__/asrReadiness.test.ts` **逐字同源**。
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

void main() {
  group('readAsrReadiness() —— 读两处，各读各的那一半', () {
    test('❶ asr 档指着一枚**云**模型 ⇒ ⇒ 云候选里有它', () async {
      final c = TelencephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: http_testing.MockClient((request) async {
          if (request.url.path == '/model/defaults') {
            return http.Response(
              jsonEncode({'defaults': {'asr': 'mock-asr-1'}}),
              200,
            );
          }
          if (request.url.path == '/models/providers') {
            return http.Response(
              jsonEncode([
                {
                  'id': 'builtin-neuron',
                  'provider_type': 'neuron',
                  'builtin': true,
                  'models': [
                    {'id': 'whisper-base', 'name': 'whisper-base'},
                  ],
                },
                {
                  'id': 'mockasr',
                  'provider_type': 'openai_compatible',
                  'builtin': false,
                  'models': [
                    {'id': 'mock-asr-1', 'name': 'mock-asr-1'},
                  ],
                },
              ]),
              200,
            );
          }
          return http.Response('Not Found', 404);
        }),
      );

      final raw = await c.readAsrReadiness();
      expect(raw, isNotNull);
      expect(raw!.tierModelId, 'mock-asr-1');
      // ⚠️ **内置目录的本地 id 不算云**（端脑的 `provider_for_model` 只在
      // 云供应商里找）⇒ ⇒ `whisper-base` 不许进云候选。
      expect(raw.cloudModelIds, contains('mock-asr-1'));
      expect(raw.cloudModelIds, isNot(contains('whisper-base')));
    });

    test('❷ 读不到 ⇒ ⇒ 返回 null（判不了 ≠ 没有）', () async {
      final c = TelencephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: http_testing.MockClient((request) async {
          return http.Response('Not Found', 404);
        }),
      );
      expect(await c.readAsrReadiness(), isNull);
    });

    test('❸ asr 档**没指** ⇒ ⇒ 空串（不是 null）', () async {
      final c = TelencephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: http_testing.MockClient((request) async {
          if (request.url.path == '/model/defaults') {
            return http.Response(jsonEncode({'defaults': {}}), 200);
          }
          return http.Response(jsonEncode([]), 200);
        }),
      );
      final raw = await c.readAsrReadiness();
      expect(raw, isNotNull);
      expect(raw!.tierModelId, '');
    });
  });
    test('❹ 负控：**老脑没有 `builtin` 字段** ⇒ ⇒ 内置目录的本地 id **不许**被误判成云', () async {
      // ⚠️ 这一条钉的是「老脑」那一格 —— 老端脑的读面**没有** `builtin`
      // ⇒ ⇒ 只看 `builtin` ⇒ ⇒ 默认 false ⇒ ⇒ 内置目录的本地 id
      // （`whisper-base`）会被**误判成云** ⇒ ⇒ 云腿「已接上」⇒ ⇒ 出口
      // 指向供应商页 ⇒ ⇒ 那一格（指档）永远不给 ⇒ ⇒ **半出口**又回来了。
      final c = TelencephalonClient(
        baseUrl: 'http://127.0.0.1:60080',
        client: http_testing.MockClient((request) async {
          if (request.url.path == '/model/defaults') {
            return http.Response(
              jsonEncode({'defaults': {'asr': 'whisper-base'}}),
              200,
            );
          }
          if (request.url.path == '/models/providers') {
            return http.Response(
              jsonEncode([
                {
                  'id': 'builtin-neuron',
                  'provider_type': 'neuron',
                  // ⚠️ **老脑没有 `builtin` 这一列** ⇒ ⇒ 客户端必须靠
                  // `provider_type` 认出它是内置。
                  'models': [
                    {'id': 'whisper-base', 'name': 'whisper-base'},
                  ],
                },
              ]),
              200,
            );
          }
          return http.Response('Not Found', 404);
        }),
      );

      final raw = await c.readAsrReadiness();
      expect(raw, isNotNull);
      // ⚠️ **本地 id 不许进云候选**（那一格是「云腿会不会命中」的全部依据）。
      expect(raw!.cloudModelIds, isEmpty);
    });
}