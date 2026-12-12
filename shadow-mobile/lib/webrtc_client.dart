import 'dart:async';
import 'dart:convert';

import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:web_socket_channel/io.dart';

import 'asr_engine.dart';
import 'services/app_config_service.dart';

/// **手机侧的 WebRTC 客户端** —— 「唤醒命中 ⇒ ⇒ 建会」那一段。
///
/// ## 为什么客户端在**手机**这一侧
///
/// ⚠️ **大脑（端脑那一档）已经是 WebRTC 服务端**（应答 offer ＋ 自己持 PC）
/// ⇒ ⇒ 手机要做的就是**标准客户端**：发 offer ⇒ ⇒ 收 answer ⇒ ⇒ 握上。
///
/// ⚠️ **而且手机这一侧必须自带 Opus 编解码** —— 手机的 Rust 那一档
/// ⇒ ⇒ **没有编解码**（neuron 只有 TTS **出** Opus ⇒ ⇒ 没有实时**编解码**）
/// ⇒ ⇒ ⇒ 所以走 flutter_webrtc（libwebrtc 自带编解码 ＋ 麦克风直接进轨
/// ⇒ ⇒ ⇒ ⇒ 不手搓 PCM→Opus）⇒ ⇒ ⇒
///
/// ## 线上形状（与大脑那一族**逐字**对齐）
///
/// ⇒ ⇒ 首条：`{"type":"offer","session_id":…,"modality":"voice","sdp":…}`
/// ⇒ ⇒ 大脑回：`{"type":"connected",…}` ＋ `{"type":"answer",…}`
/// ⇒ ⇒ **非 trickle** ⇒ ⇒ 候选**内嵌在 SDP 里** ⇒ ⇒ 不另收 candidate 帧。
/// ⇒ ⇒ 出错时大脑回 `{"type":"error","message":…}` ⇒ ⇒ ⇒ 原话带出来。
class WebRtcVoiceClient {
  /// **门钥匙** —— 与 ASR／TTS 那两条腿**同一把**（一条规则一处实现 ⇒ ⇒
  /// ⇒ ⇒ 不另抄一把 ⇒ ⇒ ⇒ 也**不塞空串**（空串会把门骗开）。
  Map<String, String> _doorHeaders() => AsrEngine.doorHeaders();

  RTCPeerConnection? _pc;
  MediaStream? _stream;
  IOWebSocketChannel? _ws;
  bool _running = false;

  /// **握上了**（回调：会话 id）。
  void Function(String sessionId)? onConnected;

  /// **失败要说真话** —— 这一族不许沉默（把大脑的**原话**带出来）。
  void Function(String reason)? onError;

  /// **过程日志**（给界面/自测看）。
  void Function(String line)? onLog;

  /// **读数** —— 信令收了几帧。
  int recvFrames = 0;

  bool get isRunning => _running;

  /// **真握上了**（不是「说握上了」⇒ ⇒ 是 PC 自己的状态）。
  bool get isConnected =>
      _pc?.connectionState == RTCPeerConnectionState.RTCPeerConnectionStateConnected;

  /// **信令地址** —— 大脑那张面的 WS。
  ///
  /// ⚠️ **为什么剥掉 `/api/a2a`** —— 叶区公布的入口**可能含**那个前缀
  /// ⇒ ⇒ 而**信令面不在那个前缀底下** ⇒ ⇒ ⇒ （颞叶那一侧同一规则）
  static String signalingUrl(String baseUrl, String sessionId) {
    var base = baseUrl.trim();
    while (base.endsWith('/')) {
      base = base.substring(0, base.length - 1);
    }
    if (base.endsWith('/api/a2a')) {
      base = base.substring(0, base.length - '/api/a2a'.length);
    }
    final wsBase = base.startsWith('https://')
        ? 'wss://${base.substring('https://'.length)}'
        : (base.startsWith('http://')
            ? 'ws://${base.substring('http://'.length)}'
            : base);
    return '$wsBase/api/webrtc/voice/sessions/$sessionId/ws';
  }

  /// **开一次会话** —— 麦克风进轨 ⇒ ⇒ 发 offer ⇒ ⇒ 等 answer ⇒ ⇒ 握上。
  ///
  /// ⚠️ **不点名大脑就判不了** —— 没有地址 ⇒ ⇒ 「这一格判不了」
  /// ⇒ ⇒ ⇒ 不许悄悄连 localhost（那会把「没配」变成「连上了自己」）。
  Future<bool> start({
    String? baseUrl,
    String? sessionId,
    Map<String, String>? headers,
  }) async {
    if (_running) return true;

    final cfg = AppConfigService();
    final base = (baseUrl ?? cfg.telencephalonBaseUrl ?? '').trim();
    if (base.isEmpty) {
      onError?.call('没有大脑地址（这一格判不了）');
      return false;
    }
    final sid = (sessionId ?? 'phone-${DateTime.now().millisecondsSinceEpoch}')
        .trim();
    final url = signalingUrl(base, sid);
    onLog?.call('建会：$url');

    try {
      // ❶ **麦克风直接进轨** —— libwebrtc 自己编码 ⇒ ⇒ 不手搓 PCM→Opus。
      _stream = await navigator.mediaDevices.getUserMedia(<String, dynamic>{
        'audio': true,
        'video': false,
      });
      _pc = await createPeerConnection(<String, dynamic>{
        // ⚠️ **不配 STUN** —— 这一段是**直连**（本机／局域网）⇒ ⇒
        // ⇒ ⇒ 配了也只是多一个外部依赖 ⇒ ⇒ ⇒ 不引入。
        'iceServers': <Map<String, dynamic>>[],
      });
      for (final track in _stream!.getTracks()) {
        await _pc!.addTrack(track, _stream!);
      }
      _pc!.onConnectionState = (RTCPeerConnectionState state) {
        onLog?.call('连接状态：$state');
        if (state == RTCPeerConnectionState.RTCPeerConnectionStateConnected) {
          onConnected?.call(sid);
        } else if (state == RTCPeerConnectionState.RTCPeerConnectionStateFailed ||
            state == RTCPeerConnectionState.RTCPeerConnectionStateClosed) {
          onError?.call('peer connection 走到 $state');
        }
      };
      _pc!.onIceCandidate = (RTCIceCandidate candidate) {
        // ⚠️ **非 trickle** ⇒ ⇒ 候选**内嵌在 SDP 里** ⇒ ⇒ ⇒ 这里**不送**。
        onLog?.call('ICE 候选已并入 SDP');
      };

      // ❷ **先本地描述、后发 offer** —— 候选要先落进 SDP。
      final offer = await _pc!.createOffer(<String, dynamic>{
        'offerToReceiveAudio': 1,
      });
      await _pc!.setLocalDescription(offer);
      await _waitIceGathering();
      final local = await _pc!.getLocalDescription();
      final sdp = local?.sdp ?? offer.sdp ?? '';
      if (sdp.isEmpty) {
        onError?.call('本地 SDP 是空的（建不了会）');
        await stop();
        return false;
      }

      // ❸ **信令** —— 带门钥匙（那一面**有门**）。
      _ws = IOWebSocketChannel.connect(
        Uri.parse(url),
        headers: headers ?? _doorHeaders(),
      );
      await _ws!.ready;
      _ws!.stream.listen(
        _onSignal,
        onError: (Object e) => onError?.call('信令出错：$e'),
        onDone: () {
          if (_running) onError?.call('信令断了');
        },
      );
      _ws!.sink.add(jsonEncode(<String, dynamic>{
        'type': 'offer',
        'session_id': sid,
        'modality': 'voice',
        'sdp': sdp,
      }));
      _running = true;
      onLog?.call('offer 已发（session=$sid）');
      return true;
    } catch (e) {
      onError?.call('建会失败：$e');
      await stop();
      return false;
    }
  }

  /// **等 ICE 收集完** —— 非 trickle ⇒ ⇒ 候选必须**先**在 SDP 里。
  Future<void> _waitIceGathering() async {
    final deadline = DateTime.now().add(const Duration(seconds: 5));
    while (DateTime.now().isBefore(deadline)) {
      if (_pc?.iceGatheringState ==
          RTCIceGatheringState.RTCIceGatheringStateComplete) {
        return;
      }
      await Future<void>.delayed(const Duration(milliseconds: 100));
    }
    onLog?.call('ICE 收集超时（用现有候选继续）');
  }

  /// **收信令** —— answer 收下 ⇒ ⇒ 远端描述 ⇒ ⇒（ICE 候选已内嵌）。
  Future<void> _onSignal(dynamic data) async {
    if (data is! String) return;
    recvFrames++;
    Map<String, dynamic> msg;
    try {
      final v = jsonDecode(data);
      if (v is! Map<String, dynamic>) return;
      msg = v;
    } catch (_) {
      return;
    }
    final type = msg['type']?.toString() ?? '';
    if (type == 'error') {
      onError?.call('大脑说：${msg['message'] ?? data}');
      return;
    }
    if (type == 'connected') {
      onLog?.call('大脑已登记会话（叶区=${msg['target_lobe']}）');
      return;
    }
    if (type == 'answer') {
      final sdp = msg['sdp']?.toString() ?? '';
      if (sdp.isEmpty) {
        onError?.call('大脑回了 answer，但 SDP 是空的');
        return;
      }
      try {
        await _pc!.setRemoteDescription(RTCSessionDescription(sdp, 'answer'));
        onLog?.call('answer 收下（${sdp.length} 字节）');
      } catch (e) {
        onError?.call('远端描述设不上：$e');
      }
      return;
    }
    if (type == 'ice_ack') {
      onLog?.call('ICE 回执：applied=${msg['applied']}');
    }
  }

  /// **收工**（停轨 ＋ 关信令 ＋ 关 PC）。
  Future<void> stop() async {
    _running = false;
    try {
      for (final t in _stream?.getTracks() ?? <MediaStreamTrack>[]) {
        await t.stop();
      }
    } catch (_) {
      // 停轨失败**不吞**：下面照样把会话关掉。
    }
    _stream = null;
    try {
      await _ws?.sink.close();
    } catch (_) {}
    _ws = null;
    try {
      await _pc?.close();
    } catch (_) {}
    _pc = null;
  }

  /// **上行读数** —— 真的发出去了多少（判据站在**发送方**）。
  Future<Map<String, int>> stats() async {
    final out = <String, int>{'sentBytes': 0, 'packetsSent': 0, 'recvBytes': 0};
    final pc = _pc;
    if (pc == null) return out;
    try {
      final reports = await pc.getStats();
      for (final report in reports) {
        if (report.type == 'outbound-rtp') {
          final bytes = report.values['bytesSent'];
          final packets = report.values['packetsSent'];
          if (bytes is num) out['sentBytes'] = out['sentBytes']! + bytes.toInt();
          if (packets is num) {
            out['packetsSent'] = out['packetsSent']! + packets.toInt();
          }
        }
        if (report.type == 'inbound-rtp') {
          final bytes = report.values['bytesReceived'];
          if (bytes is num) out['recvBytes'] = out['recvBytes']! + bytes.toInt();
        }
      }
    } catch (e) {
      onError?.call('读 stats 失败：$e');
    }
    return out;
  }
}
