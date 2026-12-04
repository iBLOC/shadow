import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../asr_engine.dart';

/// **登记结果** —— 「这个人现在有几条声纹」由端脑回（一人多声纹）。
class VoiceprintEnrollResult {
  /// 挂到了谁名下（= 传进去的 principal）。
  final String personId;

  /// 这个人现在有几条声纹了。
  final int samplesForPerson;

  /// 向量几维（CAM++ ⇒ 192）。**向量本身不回**（生物特征不外传）。
  final int dim;

  const VoiceprintEnrollResult({
    required this.personId,
    required this.samplesForPerson,
    required this.dim,
  });
}

/// **识别结果** —— 与端脑 `SpeakerIdentifyResponse` 同形状。
///
/// ⚠️ **四态各有各的话**：确认命中（≥0.82）／灰区候选（0.70–0.82，
/// `matched` 但 `!confirmed`）／没匹配（都是 false）／这一格失败（抛
/// [VoiceprintException] —— 「没接」与「没有」不许同形）。
class VoiceprintIdentifyResult {
  final bool attempted;
  final bool matched;
  final bool confirmed;
  final String? personId;
  final double similarity;
  final int dim;

  /// 这一格是怎么来的／为什么没成 —— 端脑原话（空串＝一切正常）。
  final String reason;

  const VoiceprintIdentifyResult({
    required this.attempted,
    required this.matched,
    required this.confirmed,
    required this.personId,
    required this.similarity,
    required this.dim,
    required this.reason,
  });

  /// **是不是账号主人自己** —— 一次字符串比较（person_id 与 principal
  /// 同一形状才比得上；这正是「同人 ⇒ 主人」那一格的口径）。
  bool isSelf(String principal) => personId == principal;
}

/// **失败** —— 带**端脑原话**（界面照实说，不重包装饰）。
class VoiceprintException implements Exception {
  final String message;

  /// HTTP 状态码（判不了时为 null —— 例如没挂钩子、端口 0）。
  final int? statusCode;

  const VoiceprintException(this.message, {this.statusCode});

  @override
  String toString() => message;
}

/// **声纹客户端** —— 走端脑 voice 门面的声纹腿（与转写同一张门、同一把钥匙）。
///
/// ## 为什么不进 `telencephalon_client.dart`
///
/// 那份文件此刻**别的会话在飞**（共享工作树纪律：别人在飞的文件连注释都不加）
/// ⇒ ⇒ 独立一份小客户端；钥匙与端口**复用** [AsrEngine] 的钩子
/// （`runtimeAgentPort`／`doorHeaders`）⇒ ⇒ 大脑重启自动跟、门上的钥匙
/// **只有一份实现**。
class VoiceprintClient {
  VoiceprintClient({http.Client? httpClient}) : _http = httpClient ?? http.Client();

  final http.Client _http;

  /// **端脑面**的基址（端口现读 ⇒ 大脑重启自动跟 —— 与转写同一格）。
  String get _brainBaseUrl =>
      'http://127.0.0.1:${AsrEngine.runtimeAgentPort?.call() ?? 0}';

  Future<http.Response> _post(String path, Map<String, dynamic> body) {
    return _http.post(
      Uri.parse('$_brainBaseUrl$path'),
      headers: {
        'Content-Type': 'application/json',
        ...AsrEngine.doorHeaders(),
      },
      body: json.encode(body),
    );
  }

  /// **登记一条声纹** —— `personId` 递账号的 principal（「同人 ⇒ 主人」
  /// 那一格要它与凭据同一形状）。
  ///
  /// PCM（16k/单声道/16bit）进门，WAV 头在这条路上补（与转写同一格）。
  Future<VoiceprintEnrollResult> enroll(
    Uint8List pcm, {
    required String personId,
    String source = 'settings-enroll',
  }) async {
    final wav = AsrEngine.pcmToWav(pcm);
    final response = await _post('/api/telencephalon/voice/speaker/enroll', {
      'audio': base64Encode(wav),
      'personId': personId,
      'source': source,
    });
    final body = response.body;
    if (response.statusCode != 200) {
      throw VoiceprintException(
        _errorMessage(body, fallback: '登记失败（HTTP ${response.statusCode}）'),
        statusCode: response.statusCode,
      );
    }
    final json = jsonDecode(body) as Map<String, dynamic>;
    return VoiceprintEnrollResult(
      personId: (json['personId'] as String?) ?? personId,
      samplesForPerson: (json['samplesForPerson'] as num?)?.toInt() ?? 0,
      dim: (json['dim'] as num?)?.toInt() ?? 0,
    );
  }

  /// **识别一段声音** —— 失败抛 [VoiceprintException]（不许装「没匹配」）。
  Future<VoiceprintIdentifyResult> identify(Uint8List pcm) async {
    final wav = AsrEngine.pcmToWav(pcm);
    final response = await _post('/api/telencephalon/voice/speaker/identify', {
      'audio': base64Encode(wav),
    });
    final body = response.body;
    if (response.statusCode != 200) {
      throw VoiceprintException(
        _errorMessage(body, fallback: '识别失败（HTTP ${response.statusCode}）'),
        statusCode: response.statusCode,
      );
    }
    final json = jsonDecode(body) as Map<String, dynamic>;
    return VoiceprintIdentifyResult(
      attempted: (json['attempted'] as bool?) ?? true,
      matched: (json['matched'] as bool?) ?? false,
      confirmed: (json['confirmed'] as bool?) ?? false,
      personId: json['personId'] as String?,
      similarity: (json['similarity'] as num?)?.toDouble() ?? 0.0,
      dim: (json['dim'] as num?)?.toInt() ?? 0,
      reason: (json['reason'] as String?) ?? '',
    );
  }

  /// 端脑失败体是 `{"error":{"code":…,"message":…}}` ⇒ 摘那句**原话**；
  /// 不是这个形状（老脑／代理剥了体）⇒ 回落一句带状态码的实话。
  static String _errorMessage(String body, {required String fallback}) {
    try {
      final json = jsonDecode(body);
      if (json is Map) {
        final error = json['error'];
        if (error is Map) {
          final message = error['message'];
          if (message is String && message.trim().isNotEmpty) return message;
        }
        // 兜底：有的失败体直接是顶层 message。
        final message = json['message'];
        if (message is String && message.trim().isNotEmpty) return message;
      }
    } catch (_) {
      // 不是 JSON ⇒ 照实回落（截一段，不把长体糊进界面）。
    }
    return body.trim().isEmpty
        ? fallback
        : (body.length <= 160 ? body : '${body.substring(0, 160)}…');
  }
}
