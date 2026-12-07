import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/services/benchmark/device_benchmark.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// **端脑档评估器**的判据（2026-12-06）。
///
/// ⚠️ **这些用例钉的是「不许假数字」那几条**：
/// · 速度**只**来自引擎自报的 token 数（usage.completion_tokens）——
///   拿字符数除四编一个速度，是这一族最贵的假数字；
/// · 没自报 token 数就**没有速度**（留空，不是猜一个）；
/// · 失败**照实**（原话带出去），不许吞成笼统失败；
/// · 只测**盘上真有**的模型（目录里有、还没下载的那几枚不占一格）；
/// · **出了字不等于出了人话** ⇒ 乱码那一轮判失败，不折速度。
NeuronCatalogEntry _entry({
  String id = 'llm/demo-llm',
  String engine = 'llm',
  bool available = true,
  int? sizeBytes = 100 * 1024 * 1024,
  int? fileCount = 3,
  String engineImpl = 'candle',
}) {
  return NeuronCatalogEntry(
    id: id,
    engine: engine,
    available: available,
    sizeBytes: sizeBytes,
    fileCount: fileCount,
    engineImpl: engineImpl,
  );
}

Map<String, dynamic> _chatBody({
  String content = '我是一个跑在这台手机上的小语言模型，可以陪你聊天和干活。',
  int? completionTokens,
}) {
  return <String, dynamic>{
    'id': 'chat-1',
    'object': 'chat.completion',
    'model': 'demo-llm',
    'choices': <Map<String, dynamic>>[
      <String, dynamic>{
        'index': 0,
        'message': <String, dynamic>{'role': 'assistant', 'content': content},
        'finish_reason': 'stop',
      },
    ],
    if (completionTokens != null)
      'usage': <String, dynamic>{
        'prompt_tokens': 12,
        'completion_tokens': completionTokens,
        'total_tokens': 12 + completionTokens,
      },
  };
}

/// **一个 JSON 回包** —— ⚠️ http 的 Response(String body, …) 会**按
/// content-type 头挑编码** ⇒ ⇒ 没有头的回包被它当 base64 解 ⇒ ⇒ 一段
/// 正常 JSON 会变成「Invalid argument (string)」。⇒ ⇒ 自己按字节给。
http.Response _json(String body, [int status = 200]) => http.Response.bytes(
      utf8.encode(body),
      status,
      headers: <String, String>{
        'content-type': 'application/json; charset=utf-8',
      },
    );

void main() {
  group('端脑档评估器', () {
    test('盘上真有的模型才评：没下载的那一枚一个请求都不发', () async {
      final calls = <String>[];
      final client = MockClient((http.Request req) async {
        calls.add('${req.method} ${req.url.path}');
        return _json(jsonEncode(_chatBody(completionTokens: 100)), 200);
      });
      final runner = DeviceBenchmarkRunner(
        httpClient: client,
        neuronPort: () => 1234,
        doorHeaders: () => <String, String>{},
        catalogLoader: () async => <NeuronCatalogEntry>[
          _entry(),
          // 目录里有、但盘上是空的 ⇒ isOnDisk false ⇒ 不该被评。
          _entry(id: 'llm/not-downloaded', sizeBytes: 0, fileCount: 0),
        ],
      );

      final profile = await runner.buildProfile();

      expect((profile['models'] as List).length, 1);
      expect((profile['models'] as List).first['id'], 'llm/demo-llm');
      // 预热一次 ＋ 计时一次 ⇒ 恰好两发，且都打 chat 面。
      expect(calls.length, 2);
      expect(calls.every((String c) => c.contains('/v1/chat/completions')), isTrue);
    });

    test('速度只用引擎自报的 token 数（不许拿字符数除四编一个）', () async {
      final client = MockClient((http.Request req) async {
        return _json(
          jsonEncode(_chatBody(completionTokens: 1000)),
          200,
        );
      });
      final runner = DeviceBenchmarkRunner(
        httpClient: client,
        neuronPort: () => 1234,
        doorHeaders: () => <String, String>{},
        catalogLoader: () async => <NeuronCatalogEntry>[_entry()],
      );

      final profile = await runner.buildProfile();
      final run = ((profile['models'] as List).first as Map<String, dynamic>)['runs']
          .first as Map<String, dynamic>;

      expect(run['generated_tokens'], 1000);
      // 口径自证：speed = tokens / (elapsed_ms / 1000) ⇒ ⇒ 反推回 1000。
      // ⚠️ 字符数除四的口径只会得到 5 —— 那一格必须是 1000。
      final elapsedMs = (run['elapsed_ms'] as num).toDouble();
      final speed = (run['decode_tok_per_s'] as num).toDouble();
      expect(speed * elapsedMs / 1000.0, closeTo(1000, 50));
    });

    test('端脑没报 token 数 ⇒ 这一档没有速度（留空，不是猜一个）', () async {
      final client = MockClient((http.Request req) async {
        return _json(jsonEncode(_chatBody()), 200);
      });
      final runner = DeviceBenchmarkRunner(
        httpClient: client,
        neuronPort: () => 1234,
        doorHeaders: () => <String, String>{},
        catalogLoader: () async => <NeuronCatalogEntry>[_entry()],
      );

      final profile = await runner.buildProfile();
      final run = ((profile['models'] as List).first as Map<String, dynamic>)['runs']
          .first as Map<String, dynamic>;

      expect(run['ok'], isTrue);
      expect(run.containsKey('decode_tok_per_s'), isFalse);
    });

    test('跑失败照实：端脑的原话带出去，不许吞成笼统失败', () async {
      final client = MockClient((http.Request req) async {
        return _json(
          jsonEncode(<String, dynamic>{'error': 'no_engine_for_model'}),
          500,
        );
      });
      final runner = DeviceBenchmarkRunner(
        httpClient: client,
        neuronPort: () => 1234,
        doorHeaders: () => <String, String>{},
        catalogLoader: () async => <NeuronCatalogEntry>[_entry()],
      );

      final profile = await runner.buildProfile();
      final run = ((profile['models'] as List).first as Map<String, dynamic>)['runs']
          .first as Map<String, dynamic>;

      expect(run['ok'], isFalse);
      expect(run['error'] as String, contains('no_engine_for_model'));
      // 这一档也要在 backends 里留痕（「这条路在这台机器上不通」）。
      final backends = profile['backends'] as Map<String, dynamic>;
      expect((backends['candle'] as Map<String, dynamic>)['available'], isFalse);
    });

    test('出了字不等于出了人话：乱码那一轮判失败，不折速度', () async {
      final client = MockClient((http.Request req) async {
        return _json(
          jsonEncode(
              _chatBody(content: 'FFFFFFFFFFFFFFFFFFFF', completionTokens: 500)),
          200,
        );
      });
      final runner = DeviceBenchmarkRunner(
        httpClient: client,
        neuronPort: () => 1234,
        doorHeaders: () => <String, String>{},
        catalogLoader: () async => <NeuronCatalogEntry>[_entry()],
      );

      final profile = await runner.buildProfile();
      final run = ((profile['models'] as List).first as Map<String, dynamic>)['runs']
          .first as Map<String, dynamic>;

      expect(run['ok'], isFalse);
      expect(run.containsKey('decode_tok_per_s'), isFalse);
    });

    test('画像的骨架齐（schema / device / backends / models）', () async {
      final client = MockClient((http.Request req) async {
        return _json(jsonEncode(_chatBody(completionTokens: 64)), 200);
      });
      final runner = DeviceBenchmarkRunner(
        httpClient: client,
        neuronPort: () => 1234,
        doorHeaders: () => <String, String>{},
        catalogLoader: () async => <NeuronCatalogEntry>[_entry()],
      );

      final profile = await runner.buildProfile();

      expect(profile['schema'], 'shadow.device-model-profile/1');
      expect(profile['captured_at'], isA<String>());
      expect(profile['device'], isA<Map<String, dynamic>>());
      expect(profile['backends'], isA<Map<String, dynamic>>());
      final model = (profile['models'] as List).first as Map<String, dynamic>;
      expect(model['format'], isA<String>());
      expect(model['size_mb'], isA<num>());
      expect(model['runs'], isA<List>());
    });

    test('端脑没起来 ⇒ 说清「没起来」，不是「没有模型」', () async {
      final runner = DeviceBenchmarkRunner(
        httpClient:
            MockClient((http.Request req) async => _json('{}', 200)),
        neuronPort: () => 0,
        doorHeaders: () => <String, String>{},
        catalogLoader: () async => <NeuronCatalogEntry>[_entry()],
      );

      await expectLater(
        runner.buildProfile(),
        throwsA(isA<DeviceBenchmarkUnavailable>()),
      );
    });

    test('其它族也评：TTS 记字节数，ASR 记跑通', () async {
      final calls = <String>[];
      final client = MockClient((http.Request req) async {
        calls.add(req.url.path);
        if (req.url.path == '/v1/audio/speech') {
          return http.Response.bytes(<int>[1, 2, 3, 4, 5], 200);
        }
        if (req.url.path == '/v1/audio/transcriptions') {
          return _json(jsonEncode(<String, dynamic>{'text': ''}), 200);
        }
        return _json('{}', 404);
      });
      final runner = DeviceBenchmarkRunner(
        httpClient: client,
        neuronPort: () => 1234,
        doorHeaders: () => <String, String>{},
        catalogLoader: () async => <NeuronCatalogEntry>[
          _entry(id: 'tts/demo-tts', engine: 'tts', engineImpl: 'burn'),
          _entry(id: 'asr/demo-asr', engine: 'asr', engineImpl: 'candle'),
        ],
      );

      final profile = await runner.buildProfile();
      final models = profile['models'] as List;

      expect(models.length, 2);
      expect(calls, contains('/v1/audio/speech'));
      expect(calls, contains('/v1/audio/transcriptions'));
      for (final raw in models) {
        final run =
            (raw as Map<String, dynamic>)['runs'].first as Map<String, dynamic>;
        expect(run['ok'], isTrue);
      }
    });
  });

  group('画像合并', () {
    test('同一枚模型出现在两档里 ⇒ 合并成一行（runs 拼起来）', () {
      final merged = mergeDeviceProfiles(<Map<String, dynamic>>[
        <String, dynamic>{
          'schema': 'shadow.device-model-profile/1',
          'device': <String, dynamic>{'id': 'dev'},
          'backends': <String, dynamic>{
            'candle': <String, dynamic>{'available': true},
          },
          'models': <Map<String, dynamic>>[
            <String, dynamic>{
              'id': 'llm/x',
              'runs': <Map<String, dynamic>>[
                <String, dynamic>{'backend': 'candle', 'ok': true},
              ],
            },
          ],
        },
        <String, dynamic>{
          'schema': 'shadow.device-model-profile/1',
          'device': <String, dynamic>{'id': 'dev'},
          'backends': <String, dynamic>{
            'mnn': <String, dynamic>{'available': true},
          },
          'models': <Map<String, dynamic>>[
            <String, dynamic>{
              'id': 'llm/x',
              'runs': <Map<String, dynamic>>[
                <String, dynamic>{'backend': 'mnn', 'ok': true},
              ],
            },
          ],
        },
      ]);

      expect((merged['models'] as List).length, 1);
      final runs = (merged['models'] as List).first['runs'] as List;
      expect(runs.length, 2);
      expect((merged['backends'] as Map).length, 2);
    });
  });
}
