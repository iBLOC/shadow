import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import 'asr_engine.dart';
import 'tts_engine.dart';

/// **本地 neuron 的 KWS（关键词唤醒）客户端** —— 手机**自己**喊自己听。
///
/// ## 为什么这一档在**手机本地**，不在端脑
///
/// ⚠️ **neuron 嵌在 App 进程里**（$libencephalon.so$）⇒ ⇒ $/v1/audio/kws$
/// 挂在**本机**那个 neuron 口上 ⇒ ⇒ **唤醒**这件事**根本不需要端脑**
/// ⇒ ⇒ 「唤醒」是**对话的入口**（对话还没开始），不是对话中的一项能力。
///
/// ⇒ ⇒ 端脑那套「lobe 能力槽」是**对话进行中**的能力路由 ⇒ ⇒ 把 KWS
/// 登记成端脑能力槽是**语义错位** ⇒ ⇒ 而且端脑在**别的机器**上 ⇒ ⇒
/// 唤醒绕端脑 ＝ 跨网往返 ＋ 断网即废。
///
/// ## 这一档与 TTS / ASR **同一个口**
///
/// ⇒ ⇒ 端口与门钥匙都**现读**（$TtsEngine.runtimeNeuronPort$ ＋
/// $AsrEngine.doorHeaders()$）⇒ ⇒ 一条规则一处实现 ⇒ ⇒ 不另开一套读数。
class KwsHit {
  const KwsHit({
    required this.keyword,
    required this.tokens,
    required this.startTime,
  });

  /// **命中的词**（产品词表里 $@$ 后面那串中文）。
  final String keyword;

  /// **拼音 token 串**（引擎内部那套建模单元）。
  final String tokens;

  /// 命中的起始时刻（秒）。
  final double startTime;

  factory KwsHit.fromJson(Map<String, dynamic> j) => KwsHit(
        keyword: j['keyword']?.toString() ?? '',
        tokens: j['tokens']?.toString() ?? '',
        startTime: (j['start_time'] as num?)?.toDouble() ?? 0.0,
      );
}

/// 一段音频的 KWS 结果。
class KwsResult {
  const KwsResult({
    required this.model,
    required this.sampleRate,
    required this.duration,
    required this.hits,
  });

  final String model;
  final int sampleRate;
  final double duration;
  final List<KwsHit> hits;

  factory KwsResult.fromJson(Map<String, dynamic> j) => KwsResult(
        model: j['model']?.toString() ?? '',
        sampleRate: (j['sample_rate'] as num?)?.toInt() ?? 0,
        duration: (j['duration'] as num?)?.toDouble() ?? 0.0,
        hits: ((j['hits'] as List<dynamic>?) ?? const <dynamic>[])
            .whereType<Map<String, dynamic>>()
            .map(KwsHit.fromJson)
            .toList(),
      );
}

/// 这一档的失败**要说真话** —— 带上 HTTP 状态与原话。
class KwsException implements Exception {
  const KwsException(this.message);

  final String message;

  @override
  String toString() => 'KwsException: $message';
}

/// **本地 KWS 那一族**。
class KwsEngine {
  KwsEngine({http.Client? client}) : _http = client ?? http.Client();

  final http.Client _http;

  /// **本地 neuron 面** —— 与 TTS / ASR 同一个口。
  static String baseUrlFor(int port) => 'http://127.0.0.1:$port';

  /// **候选端口** —— neuron 面（音频面挂这儿）＋ 端脑面（统一入口）
  /// ⇒ ⇒ 谁答就用谁（端口可能是同一个，也可能是两个）。
  static List<int> candidatePorts() {
    final out = <int>[];
    for (final p in <int>[
      TtsEngine.runtimeNeuronPort?.call() ?? 0,
      TtsEngine.runtimeAgentPort?.call() ?? 0,
    ]) {
      if (p > 0 && !out.contains(p)) out.add(p);
    }
    return out;
  }

  /// **一段 WAV → 命中了哪个唤醒词**。
  ///
  /// ⚠️ **不点名**（$model$／$keywords$ 都留空）⇒ ⇒ 用注册表里那一枚 ＋
  /// 模型目录里那份**产品词表** ⇒ ⇒ 这就是「**零配置**」的兑现面。
  ///
  /// ⚠️ **形状是 multipart**（$file$ ＝ WAV 字节）⇒ ⇒ 与 neuron's
  /// $/v1/audio/kws$ 一字不差（不许在这一层另造一种形状）。
  Future<KwsResult> detect(
    int port,
    Uint8List wav, {
    String? model,
    String? keywords,
  }) async {
    final req = http.MultipartRequest(
      'POST',
      Uri.parse('${baseUrlFor(port)}/v1/audio/kws'),
    );
    req.files.add(
      http.MultipartFile.fromBytes('file', wav, filename: 'kws.wav'),
    );
    if (model != null && model.trim().isNotEmpty) {
      req.fields['model'] = model;
    }
    if (keywords != null && keywords.trim().isNotEmpty) {
      req.fields['keywords'] = keywords;
    }
    // ⚠️ **门钥匙照 ASR 那条腿**（一条规则一处实现 ⇒ 不另抄一把）。
    req.headers.addAll(AsrEngine.doorHeaders());

    final streamed = await _http.send(req).timeout(const Duration(seconds: 120));
    final resp = await http.Response.fromStream(streamed);
    if (resp.statusCode != 200) {
      throw KwsException('HTTP ${resp.statusCode}: ${resp.body}');
    }
    final decoded = jsonDecode(resp.body);
    if (decoded is! Map<String, dynamic>) {
      throw KwsException('回包不是 JSON：${resp.body}');
    }
    return KwsResult.fromJson(decoded);
  }
}
