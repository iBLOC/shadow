import 'dart:async';

import '../kws_wake.dart';
import '../webrtc_client.dart';

/// **「唤醒 ⇒ ⇒ 建会」那一段** —— 常驻唤醒命中之后，**自动**起一次语音会话。
///
/// ## 这一段为什么单独一个类
///
/// ⚠️ 「命中」与「建会」是**两件事** ⇒ ⇒ 而「建会」要**一个大脑地址**
/// ⇒ ⇒ ⇒ 所以接线必须**显式**说清「建会连谁」⇒ ⇒ ⇒ 不许隐式连 localhost
/// ⇒ ⇒ ⇒（那会把「没配大脑」变成「连上了自己」）。
///
/// ⚠️ **失败要说真话** —— 命中了但建会失败 ⇒ ⇒ **必须出声**
/// ⇒ ⇒ ⇒ 「唤醒了却没人说话」长成「没唤醒」⇒ ⇒ ⇒ 那是最坏的一种红。
class WakeSession {
  WakeSession({KwsWake? wake, WebRtcVoiceClient? client})
      : _wake = wake ?? KwsWake(),
        _client = client ?? WebRtcVoiceClient();

  final KwsWake _wake;
  final WebRtcVoiceClient _client;

  /// **大脑地址**（缺省＝设置里配的那台远端大脑）。
  String? brainBaseUrl;

  /// **命中了**（回调）。
  void Function(KwsWakeHit hit)? onWake;

  /// **建会成功**（回调：会话 id）。
  void Function(String sessionId)? onSession;

  /// **失败**（回调：原因）。
  void Function(String reason)? onError;

  void Function(String line)? onLog;

  KwsWake get wake => _wake;
  WebRtcVoiceClient get client => _client;

  /// **开常驻唤醒** —— 命中 ⇒ ⇒ **自动**建会。
  Future<bool> start() async {
    _wake.onLog = (l) => onLog?.call(l);
    _wake.onError = (r) => onError?.call(r);
    _wake.onHit = (hit) {
      onWake?.call(hit);
      onLog?.call('命中「${hit.keyword}」⇒ ⇒ 建会');
      _startSession();
    };
    return _wake.start();
  }

  /// **建会** —— 命中之后那一跳。
  ///
  /// ⚠️ **不 await** —— 建会是**后台**动作 ⇒ ⇒ 命中那一格**不等它**
  /// ⇒ ⇒ ⇒ （等了就变成「建会慢 ⇒ ⇒ 唤醒响应慢」⇒ ⇒ ⇒ 那是另一件事）。
  void _startSession() {
    unawaited(() async {
      _client.onError = (r) => onError?.call('建会失败：$r');
      _client.onLog = (l) => onLog?.call(l);
      _client.onConnected = (sid) => onSession?.call(sid);
      final ok = await _client.start(baseUrl: brainBaseUrl);
      if (!ok) {
        onError?.call('建会没起来（这一格判不了）');
      }
    }());
  }

  /// **收工**。
  Future<void> stop() async {
    await _client.stop();
    await _wake.stop();
  }
}
