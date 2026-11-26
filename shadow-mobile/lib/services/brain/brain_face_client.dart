import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import '../prefrontal_client.dart';

/// **大脑那张面** —— neuron's OpenAI 兼容面，被 merge 在**端脑的根**上
/// ⇒ ⇒ 地址就是「端脑的地址 ＋ `/v1`」。
///
/// ## 它管的是哪一格
///
/// 用户 2026-11-25 拍板：**「如果有多模态向量化模型的情况下图片文档需要
/// 做向量化索引；如果没有可能需要作ocr或者图像理解后再做向量化」**
/// ⇒ ⇒ 这一格有**两个分支**，而**先问哪一句**决定走哪一支：
///
/// ① **有没有能吃图片的向量模型？** ⇒ ⇒ 有 ⇒ ⇒ **直接向量化**
///    （图片本身进向量空间，不绕文本）；
/// ② **没有** ⇒ ⇒ **先抽文本** —— **OCR**（认字）⇒ ⇒ 不行就
///    **图像理解**（看图说话）⇒ ⇒ 拿到文本再交给文本向量模型；
/// ③ **两样都没有** ⇒ ⇒ **如实说没有**（不拿二进制预览冒充正文）。
///
/// ## ⚠️ 事实边界（2026-11-25 真机读数）
///
/// - neuron's 模型目录里 **embedding 全是文本塔**（MiniLM／BGE／E5／
///   GTE／EmbeddingGemma）⇒ ⇒ **今天没有多模态向量模型** ⇒ ⇒ ① 这一支
///   **无模型可依**，② 才是活的那一支；
/// - **能吃图的是 VLM**（Mage-VL、WeVisOne-VL，走 chat 面，
///   `input_modalities = ["image","text"]`）；
/// - **OCR 在代码面存在**（`POST /v1/ocr/recognize`，PP-OCR）⇒ ⇒ 但它
///   **不在模型目录里** ⇒ ⇒ 只能靠**运行时注册**才出现 ⇒ ⇒ 所以本客户端
///   **先问目录**（`GET /v1/models`），有才走。
///
/// ## ⚠️⚠️ **目录只列「目录」**（2026-11-25 真机读数）
///
/// `/v1/models` 那个端点 **只吐上游目录条目**（真机：41 条 —— asr 6／
/// embedding 5／imagegen 1／llm 17／rerank 3／tts 2／vision 7），**运行时
/// 注册的模型一个都不在里面** ⇒ ⇒ **靠目录找 OCR ⇒ ⇒ 永远找不到**
/// ⇒ ⇒ 所以 OCR 那一支必须**探针式**：目录里有就用目录里的，**没有也照样
/// 打一次**（`model: ''` ⇒ 端脑用「注册表里的第一枚 OCR」）⇒ ⇒ 501
/// （NotImplemented）＝「这台大脑没有 OCR」⇒ ⇒ 退到下一段。
///
/// ⇒ ⇒ **通形：目录是「上游有什么」，注册表是「这台机器装了什么」——
/// 两张面不是一张 ⇒ ⇒ 想知道「装了没」，得问那台机器，别问目录。**
class BrainFaceClient {
  final PrefrontalClient _endpoint;
  final http.Client _client;

  /// **最近一次 POST 失败的样子** —— 「为什么没抽到」那一格要有话可说。
  ///
  /// ⚠️ **异常不许被吞掉**：异常（网络错、解析错）与「这台大脑没有这个模型」
  /// 是**两件不同的事** ⇒ ⇒ 合得说「没抽到」可以，**合得说「没装」不可以**。
  ///
  /// ⇒ ⇒ 形状：`http:<状态码>` （端脑说不行）／`exception`（请求自身崩了）／
  /// `null`（还没发过任何请求）。
  String? _lastFailure;

  BrainFaceClient({required PrefrontalClient endpoint, http.Client? client})
    : _endpoint = endpoint,
      _client = client ?? http.Client();

  /// 脑面的 base —— 「端脑的地址 ＋ `/v1`」。
  String get base => '${_endpoint.baseUrl}/v1';

  Map<String, String> _headers({String? contentType}) => <String, String>{
    // ⚠️ 空值**绝不下发**（塞空串 ⇒ 等于把门骗开 ⇒ ⇒ 401 且看不出原因）。
    if (_endpoint.shadowKey != null && _endpoint.shadowKey!.isNotEmpty)
      'X-Shadow-Key': _endpoint.shadowKey!,
    if (_endpoint.adminToken != null && _endpoint.adminToken!.isNotEmpty)
      'X-Admin-Token': _endpoint.adminToken!,
    if (contentType != null) 'Content-Type': contentType,
  };

  /// **问脑面此刻有哪些模型** —— 分成四格（各有各的用处）。
  ///
  /// ⚠️ `available` **缺省即真** ⇒ ⇒ 目录里那批（带 `available:false`
  /// 的）算「这台机器没装」，而**运行时注册**的那些（OCR／vision 注册表
  /// 里的行根本没有这个字段）算「装着」⇒ ⇒ 两边都不被漏掉。
  Future<BrainModelCatalog> catalog() async {
    final catalog = BrainModelCatalog();
    final response = await _client.get(
      Uri.parse('$base/models'),
      headers: _headers(),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      return catalog;
    }
    Map<String, dynamic> decoded;
    try {
      decoded = jsonDecode(response.body) as Map<String, dynamic>;
    } on FormatException {
      return catalog;
    }
    final data = (decoded['data'] as List?) ?? const [];
    for (final raw in data) {
      if (raw is! Map) continue;
      final id = raw['id'] as String? ?? '';
      if (id.isEmpty) continue;
      final available = raw['available'] is bool
          ? raw['available'] as bool
          : true;
      if (!available) continue;
      final caps = <String>{
        for (final c in ((raw['capabilities'] as List?) ?? const []))
          '$c',
      };
      final modalities = <String>{
        for (final m in ((raw['input_modalities'] as List?) ?? const []))
          '$m',
      };
      if (caps.contains('ocr')) catalog.ocrModels.add(id);
      if (caps.contains('embedding')) {
        catalog.embeddingModels.add(id);
        // ⚠️ **「能吃图片的向量模型」** —— 这是①那一支的唯一凭据。
        if (modalities.contains('image')) {
          catalog.multimodalEmbeddingModels.add(id);
        }
      }
      if (caps.contains('llm') && modalities.contains('image')) {
        catalog.visionModels.add(id);
      }
    }
    return catalog;
  }

  /// **图片 ⇒ 文本** —— **OCR → 图像理解 → 没有**（三段，逐段退）。
  ///
  /// ⚠️ **每一步都要真的成功** ⇒ ⇒ 拿到非空文本才算成功 ⇒ ⇒ 空文本
  /// **不**当作「抽到了」⇒ ⇒ 退到下一段。
  Future<ImageTextExtraction> extractText(
    Uint8List bytes, {
    required String mime,
    BrainModelCatalog? catalog,
  }) async {
    final cat = catalog ?? await this.catalog();
    final dataUrl = 'data:$mime;base64,${base64Encode(bytes)}';

    // ---- ❶ OCR —— **探针式**（不是「目录式」）--------------------------
    //
    // ⚠️ **不许只看目录**（见类头那条「目录只列目录」）⇒ ⇒ 目录里**没有**
    // OCR 也**照样打一次**（`model: ''` ⇒ 端脑用「注册表里的第一枚 OCR」）
    // ⇒ ⇒ 501 ＝「这台大脑没有 OCR」⇒ ⇒ 退到下一段（图像理解）。
    //
    // ⚠️ 候选顺序：目录里那几枚（若有）先试 ⇒ ⇒ 最后试「默认」那一枚 ⇒ ⇒
    // 目录里那枚失败**不许**连坐掉默认那枚。
    var ocrAlive = false;
    final failures = <String>[];
    for (final model in <String>[...cat.ocrModels, '']) {
      final reply = await _postJson('/ocr/recognize', <String, dynamic>{
        'model': model,
        'image': <String, dynamic>{
          'type': 'image_url',
          'image_url': <String, dynamic>{'url': dataUrl},
        },
      });
      // 失败（非 2xx／回包不是 JSON）＝ 这一枚不可用 ⇒ ⇒ 下一枚。
      if (reply == null) {
        failures.add('OCR:' + (_lastFailure ?? 'unknown'));
        continue;
      }
      // 200 ⇒ **OCR 真的跑了**（哪怕没认出字）⇒ ⇒ 这一台大脑**有** OCR。
      ocrAlive = true;
      final text = (reply['text'] as String? ?? '').trim();
      if (text.isNotEmpty) {
        return ImageTextExtraction(
          text: text,
          source: 'ocr',
          model: model.isEmpty ? null : model,
        );
      }
    }

    if (cat.visionModels.isNotEmpty) {
      final model = cat.visionModels.first;
      final reply = await _postJson('/chat/completions', <String, dynamic>{
        'model': model,
        'messages': <Map<String, dynamic>>[
          <String, dynamic>{
            'role': 'user',
            'content': <Map<String, dynamic>>[
              <String, dynamic>{
                'type': 'text',
                'text': '用一句话写出这张图里的文字与内容。',
              },
              <String, dynamic>{
                'type': 'image_url',
                'image_url': <String, dynamic>{'url': dataUrl},
              },
            ],
          },
        ],
        'max_tokens': 512,
      });
      if (reply != null) {
        final text = _chatText(reply);
        if (text.isNotEmpty) {
          return ImageTextExtraction(text: text, source: 'vision', model: model);
        }
      } else {
        failures.add('vision:' + (_lastFailure ?? 'unknown'));
      }
    }

    return ImageTextExtraction(
      text: '',
      source: 'none',
      model: null,
      // ⚠️ **「有能读图的模型吗」以探针为准**，不以目录为准 ⇒ ⇒ 目录里
      // 写着 OCR 却不在这儿（**目录只列目录**）⇒ ⇒ 这一格要是照目录说，
      // 界面就会说谎。
      //
      // ⚠️ **异常不得冒充「没装」**：请求自身崩了就是「没得到」，
      // 而不是「这台大脑没有这个模型」。
      reason: (ocrAlive || cat.visionModels.isNotEmpty)
          ? '脑面有能读图的模型，但这一次没抽出文字'
          : failures.any((f) => f.endsWith('exception'))
              ? '脑面请求失败（网络或解析出错）'
              : '这台大脑没有装能读图的模型（OCR／图像理解）',
    );
  }

  /// **图片 ⇒ 向量** —— **只有**脑面真有一枚能吃图的向量模型时才试。
  ///
  /// ⚠️ **不许拿 base64 文本冒充图片向量**：请求体走的是 OpenAI 的
  /// 多模态形状（`input: [{"type":"image_url",...}]`）⇒ ⇒ 一枚只吃
  /// **文本**的向量面会**拒**（回 400）⇒ ⇒ 于是失败是**响亮的失败**，
  /// 而不是「悄悄把一段 base64 文本算成了语义向量」。
  Future<List<double>?> embedImage(
    Uint8List bytes, {
    required String mime,
    BrainModelCatalog? catalog,
  }) async {
    final cat = catalog ?? await this.catalog();
    if (cat.multimodalEmbeddingModels.isEmpty) return null;
    final dataUrl = 'data:$mime;base64,${base64Encode(bytes)}';
    final reply = await _postJson('/embeddings', <String, dynamic>{
      'model': cat.multimodalEmbeddingModels.first,
      'input': <Map<String, dynamic>>[
        <String, dynamic>{
          'type': 'image_url',
          'image_url': <String, dynamic>{'url': dataUrl},
        },
      ],
    });
    if (reply == null) return null;
    final data = (reply['data'] as List?) ?? const [];
    if (data.isEmpty || data.first is! Map) return null;
    final embedding = (data.first as Map)['embedding'] as List?;
    if (embedding == null || embedding.isEmpty) return null;
    return embedding.map((v) => (v as num).toDouble()).toList();
  }

  /// 一个 JSON POST —— **失败回 null**（不抛）⇒ ⇒ 每一段抽取都能
  /// 「不成就不成」⇒ ⇒ 于是能退到下一段。
  Future<Map<String, dynamic>?> _postJson(
    String path,
    Map<String, dynamic> body,
  ) async {
    _lastFailure = null;
    try {
      final response = await _client.post(
        Uri.parse('$base$path'),
        headers: _headers(contentType: 'application/json'),
        body: jsonEncode(body),
      );
      if (response.statusCode < 200 || response.statusCode >= 300) {
        _lastFailure = 'http:${response.statusCode}';
        return null;
      }
      final decoded = jsonDecode(response.body);
      if (decoded is! Map) {
        _lastFailure = 'not-json';
        return null;
      }
      return decoded as Map<String, dynamic>;
    } catch (_) {
      // ⚠️ **异常也要记账** —— 见 `_lastFailure` 那条注释 ⇒ ⇒ 「请求崩了」
      // 与「这台大脑没有这个模型」是**两件不同的事** ⇒ ⇒ 不许混成一句。
      _lastFailure = 'exception';
      return null;
    }
  }

  /// chat 回包里的那一段文本（OpenAI 兼容形状）。
  String _chatText(Map<String, dynamic> reply) {
    final choices = (reply['choices'] as List?) ?? const [];
    if (choices.isEmpty || choices.first is! Map) return '';
    final message = (choices.first as Map)['message'];
    if (message is! Map) return '';
    final content = message['content'];
    if (content is String) return content.trim();
    return '';
  }
}

/// **脑面此刻有哪些模型** —— 分成四格。
class BrainModelCatalog {
  /// 能认字的（OCR）。
  final List<String> ocrModels = <String>[];

  /// 能看图说话的（VLM，走 chat 面）。
  final List<String> visionModels = <String>[];

  /// 文本向量模型。
  final List<String> embeddingModels = <String>[];

  /// **能吃图片的**向量模型 —— ①那一支的唯一凭据。
  final List<String> multimodalEmbeddingModels = <String>[];

  /// 这台大脑此刻**能不能读图**。
  bool get canReadImages =>
      ocrModels.isNotEmpty || visionModels.isNotEmpty;

  /// 这台大脑此刻**有没有能吃图的向量模型**。
  bool get hasMultimodalEmbedding => multimodalEmbeddingModels.isNotEmpty;
}

/// **抽文本的结果** —— 三格：文本、从哪来、为什么没有。
class ImageTextExtraction {
  final String text;

  /// `ocr` / `vision` / `none`。
  final String source;

  /// 用的哪一枚模型（`none` 时为 null）。
  final String? model;

  /// 没有抽到时，**为什么**。
  final String? reason;

  const ImageTextExtraction({
    required this.text,
    required this.source,
    this.model,
    this.reason,
  });

  bool get hasText => text.trim().isNotEmpty;
}

/// 脑面客户端的 provider —— **现读端点**（与文档面同一把钥匙、同一个租户）。
final brainFaceClientProvider = Provider<BrainFaceClient>((ref) {
  return BrainFaceClient(endpoint: ref.watch(prefrontalClientProvider));
});
