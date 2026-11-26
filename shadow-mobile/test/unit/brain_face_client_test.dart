import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/services/brain/brain_face_client.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';

/// **脑面那一支的判据**（2026-11-25）
///
/// ⚠️ **目录只列「目录」** —— 真机读数：`/v1/models` 只吐上游目录
/// 条目（41 条：asr 6／embedding 5／imagegen 1／llm 17／rerank 3／tts 2／
/// vision 7）⇒ ⇒ **运行时注册的 OCR 模型一个都不在里面**
/// ⇒ ⇒ **靠目录找 OCR ⇒ ⇒ 永远找不到** ⇒ ⇒ OCR 那一支必须**探针式**。
Map<String, dynamic> _entry({
  required String id,
  required List<String> capabilities,
  required List<String> modalities,
  bool available = true,
}) => <String, dynamic>{
  'id': id,
  'capabilities': capabilities,
  'input_modalities': modalities,
  'available': available,
};

Map<String, dynamic> _catalog(List<Map<String, dynamic>> data) =>
    <String, dynamic>{'data': data};

/// ⚠️ **回包必须用 UTF-8 字节** —— 不能用 `http.Response(中文, 200)`。
///
/// ⚠️ **为什么**：package:http 的 `Response(String body, ...)` 用 **latin1** 编码那个字符串
/// ⇒ ⇒ 中文直接拿过来会抛
/// 「Invalid argument (string): Contains invalid characters.」
/// ⇒ ⇒ 而客户端那一层把异常**吞了** ⇒ ⇒ 失败长得像「没抽到」。
/// ⇒ ⇒ 本一条同时把「请求崩了」与「这台大脑没有这个模型」分开。
http.Response _json(Object body, [int status = 200]) => http.Response.bytes(
  utf8.encode(jsonEncode(body)),
  status,
  headers: <String, String>{'content-type': 'application/json; charset=utf-8'},
);

void main() {
  group('图片 ⇒ 文本：OCR 那一支必须是探针式的', () {
    test('目录里没有 OCR，探针照样打 OCR 并用它的结果', () async {
      final seen = <String, dynamic>{};
      final mock = MockClient((req) async {
        seen[req.method + ' ' + req.url.path] = true;
        if (req.url.path == '/v1/models') {
          return _json(
            _catalog(<Map<String, dynamic>>[
              _entry(
                id: 'embedding/all-minilm-l6-v2',
                capabilities: <String>['embedding'],
                modalities: <String>['text'],
              ),
            ]),
          );
        }
        if (req.url.path == '/v1/ocr/recognize') {
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          seen['ocrModel'] = body['model'];
          return _json(<String, dynamic>{'text': '认出来的字'});
        }
        return _json(<String, dynamic>{}, 404);
      });
      final client = BrainFaceClient(
        endpoint: PrefrontalClient(baseUrl: 'http://brain'),
        client: mock,
      );

      final result = await client.extractText(
        Uint8List.fromList(<int>[1, 2, 3]),
        mime: 'image/png',
      );

      expect(result.source, 'ocr');
      expect(result.text, '认出来的字');
      // ⚠️ **空 model** ⇒ ⇒ 端脑用「注册表里的第一枚 OCR」。
      expect(seen['ocrModel'], '');
      expect(seen.containsKey('POST /v1/ocr/recognize'), isTrue);
    });

    test('OCR 端点拒绝（501）⇒ 退到「图像理解」', () async {
      final mock = MockClient((req) async {
        if (req.url.path == '/v1/models') {
          return _json(
            _catalog(<Map<String, dynamic>>[
              _entry(
                id: 'llm/microsoft/Mage-VL',
                capabilities: <String>['llm'],
                modalities: <String>['text', 'image'],
              ),
            ]),
          );
        }
        if (req.url.path == '/v1/ocr/recognize') {
          return _json(<String, dynamic>{'error': 'not_implemented'}, 501);
        }
        if (req.url.path == '/v1/chat/completions') {
          return _json(<String, dynamic>{
            'choices': <Map<String, dynamic>>[
              <String, dynamic>{
                'message': <String, dynamic>{'content': '图里有一只猫'},
              },
            ],
          });
        }
        return _json(<String, dynamic>{}, 404);
      });
      final client = BrainFaceClient(
        endpoint: PrefrontalClient(baseUrl: 'http://brain'),
        client: mock,
      );

      final result = await client.extractText(
        Uint8List.fromList(<int>[1, 2, 3]),
        mime: 'image/png',
      );

      expect(result.source, 'vision');
      expect(result.text, '图里有一只猫');
    });

    test('OCR 跑了但没认出字（空文本）⇒ 继续退下一段', () async {
      final mock = MockClient((req) async {
        if (req.url.path == '/v1/models') {
          return _json(
            _catalog(<Map<String, dynamic>>[
              _entry(
                id: 'llm/microsoft/Mage-VL',
                capabilities: <String>['llm'],
                modalities: <String>['text', 'image'],
              ),
            ]),
          );
        }
        if (req.url.path == '/v1/ocr/recognize') {
          return _json(<String, dynamic>{'text': '   '});
        }
        if (req.url.path == '/v1/chat/completions') {
          return _json(<String, dynamic>{
            'choices': <Map<String, dynamic>>[
              <String, dynamic>{
                'message': <String, dynamic>{'content': '一只白猫'},
              },
            ],
          });
        }
        return _json(<String, dynamic>{}, 404);
      });
      final client = BrainFaceClient(
        endpoint: PrefrontalClient(baseUrl: 'http://brain'),
        client: mock,
      );

      final result = await client.extractText(
        Uint8List.fromList(<int>[1, 2, 3]),
        mime: 'image/png',
      );

      expect(result.source, 'vision');
    });

    test('两样都不行 ⇒ 如实说「没装能读图的模型」', () async {
      final mock = MockClient((req) async {
        if (req.url.path == '/v1/models') {
          return _json(
            _catalog(<Map<String, dynamic>>[
              _entry(
                id: 'embedding/all-minilm-l6-v2',
                capabilities: <String>['embedding'],
                modalities: <String>['text'],
              ),
            ]),
          );
        }
        return _json(<String, dynamic>{}, 501);
      });
      final client = BrainFaceClient(
        endpoint: PrefrontalClient(baseUrl: 'http://brain'),
        client: mock,
      );

      final result = await client.extractText(
        Uint8List.fromList(<int>[1, 2, 3]),
        mime: 'image/png',
      );

      expect(result.source, 'none');
      expect(result.hasText, isFalse);
      expect(result.reason, contains('没有装'));
    });

    test('请求自身崩了 ⇒ 说「请求失败」，**不得冒充「没装」**', () async {
      final mock = MockClient((req) async {
        if (req.url.path == '/v1/models') {
          return _json(
            _catalog(<Map<String, dynamic>>[
              _entry(
                id: 'embedding/all-minilm-l6-v2',
                capabilities: <String>['embedding'],
                modalities: <String>['text'],
              ),
            ]),
          );
        }
        throw http.ClientException('网络断了');
      });
      final client = BrainFaceClient(
        endpoint: PrefrontalClient(baseUrl: 'http://brain'),
        client: mock,
      );

      final result = await client.extractText(
        Uint8List.fromList(<int>[1, 2, 3]),
        mime: 'image/png',
      );

      expect(result.source, 'none');
      expect(result.reason, contains('请求失败'));
      expect(result.reason, isNot(contains('没有装')));
    });
  });

  group('图片 ⇒ 向量：只有真能吃图的向量模型才试', () {
    test('目录里只有文本向量模型 ⇒ 一个请求不发', () async {
      var asked = 0;
      final client = BrainFaceClient(
        endpoint: PrefrontalClient(baseUrl: 'http://brain'),
        client: MockClient((req) async {
          asked += 1;
          return _json(<String, dynamic>{}, 500);
        }),
      );

      final vector = await client.embedImage(
        Uint8List.fromList(<int>[1, 2, 3]),
        mime: 'image/png',
        catalog: BrainModelCatalog(),
      );

      expect(vector, isNull);
      expect(asked, 0);
    });

    test('目录里有一枚能吃图的向量模型 ⇒ 请求走多模态形状', () async {
      Map<String, dynamic>? body;
      final catalog = BrainModelCatalog();
      catalog.multimodalEmbeddingModels.add('embedding/multimodal-e5');
      final client = BrainFaceClient(
        endpoint: PrefrontalClient(baseUrl: 'http://brain'),
        client: MockClient((req) async {
          body = jsonDecode(req.body) as Map<String, dynamic>;
          return _json(<String, dynamic>{
            'data': <Map<String, dynamic>>[
              <String, dynamic>{
                'embedding': <double>[0.1, 0.2, 0.3],
              },
            ],
          });
        }),
      );

      final vector = await client.embedImage(
        Uint8List.fromList(<int>[1, 2, 3]),
        mime: 'image/png',
        catalog: catalog,
      );

      expect(vector, <double>[0.1, 0.2, 0.3]);
      // ⚠️ **请求体必须是多模态形状** ⇒ ⇒ 只吃文本的向量面会拒（400）
      // ⇒ ⇒ 失败是响亮失败，不是「拿 base64 充当语义向量」。
      final input = (body!['input'] as List<dynamic>).first as Map<String, dynamic>;
      expect(input['type'], 'image_url');
      expect(
        (input['image_url'] as Map<String, dynamic>)['url'],
        startsWith('data:image/png;base64,'),
      );
    });
  });
}
