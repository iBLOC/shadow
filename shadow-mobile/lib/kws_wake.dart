import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:web_socket_channel/io.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import 'asr_engine.dart';
import 'services/pcm_audio_recorder.dart';
import 'tts_engine.dart';

/// **一条 KWS 命中** —— 与 neuron's `/v1/audio/kws` 那一档**同一形状**。
class KwsWakeHit {
  const KwsWakeHit({
    required this.keyword,
    required this.tokens,
    required this.startTime,
  });

  /// **命中的词**（产品词表里 `@` 后面那串中文）。
  final String keyword;

  /// **拼音 token 串**。
  final String tokens;

  /// 命中的起始时刻（秒）—— 这个会话**自己**的时间轴。
  final double startTime;

  factory KwsWakeHit.fromJson(Map<String, dynamic> j) => KwsWakeHit(
        keyword: j['keyword']?.toString() ?? '',
        tokens: j['tokens']?.toString() ?? '',
        startTime: (j['start_time'] as num?)?.toDouble() ?? 0.0,
      );
}

/// **常驻关键词唤醒** —— 手机本地：麦克风 → 本地 neuron 的**流式** KWS → 命中。
///
/// ## 为什么这一档在**手机本地**
///
/// ⚠️ **neuron 嵌在 App 进程里** ⇒ ⇒ `/v1/audio/kws` 就在**本机**那个口上
/// ⇒ ⇒ 「唤醒」**全程零网络** ⇒ ⇒ 而端脑在**别的机器**上 ⇒ ⇒ 唤醒绕端脑
/// ＝ 跨网往返 ＋ 断网即废 ⇒ ⇒ 且「唤醒」是**对话的入口**（对话还没开始）
/// ⇒ ⇒ 不该是端脑的一项「能力」。
///
/// ## 为什么走**流式**那一条（`/v1/audio/kws/stream`），不是 `/v1/audio/kws`
///
/// ⚠️ `/v1/audio/kws` 是 **multipart 一段音频** ⇒ ⇒ **无状态** ⇒ ⇒ 逐窗
/// 独立送 ⇒ ⇒ **跨在窗边界上的那个词被切成两半 ⇒ ⇒ 两半都检不出**
/// （真机实测：0.777 s 截短 ⇒ ⇒ `hits: []`，独立 ASR 只听到「小影像。」）
/// ⇒ ⇒ ⇒ 常驻采集要的是**一条有状态的会话**（decoder 状态跨窗保留）。
///
/// ## 麦克风那一格复用**现成**的通道
///
/// ⚠️ `PcmAudioRecorder` 已经有 **EventChannel 连续推 PCM**（16 kHz／单声道／
/// 16 bit）⇒ ⇒ 这一档**不新增任何原生代码** ⇒ ⇒ 也不碰任何在飞面。
class KwsWake {
  KwsWake({PcmAudioRecorder? recorder}) : _recorder = recorder ?? PcmAudioRecorder();

  final PcmAudioRecorder _recorder;

  WebSocketChannel? _channel;

  /// **命中了** —— 调用方接这个（命中 ⇒ ⇒ 起会／通知大脑）。
  void Function(KwsWakeHit hit)? onHit;

  /// **失败要说真话** —— 这一族不许沉默。
  void Function(String reason)? onError;

  /// **每一块麦克风 PCM 的原件**（自测/取证用）——
  ///
  /// ⚠️ **为什么要有它** —— 「没命中」有**两种**：① 麦克风采到的音频里**根本没有**
  /// ⇒ ⇒ 唤醒词；② 采到了但引擎不认 ⇒ ⇒ ⇒ **两种红长得一样** ⇒ ⇒ ⇒
  /// ⇒ ⇒ 把原件交出去 ⇒ ⇒ ⇒ 宿主那边用**同一把尺子**再打一遍 ⇒ ⇒ ⇒
  /// ⇒ ⇒ 真因当场分开（不许猜）。
  void Function(Uint8List chunk)? onPcmChunk;

  /// **状态**（给界面/自测看）。
  void Function(String line)? onLog;

  bool _running = false;

  /// 已经喂了多少帧／多少字节（自测读数用）。
  int fedFrames = 0;
  int fedBytes = 0;

  /// **已经命中过几次**。
  int hitCount = 0;

  bool get isRunning => _running;

  /// **本地 neuron 面的口** —— 与 TTS / ASR **同一个口**（一条规则一处实现 ⇒
  /// 不另开一套读数）。
  static int get _port => TtsEngine.runtimeNeuronPort?.call() ?? 0;

  /// **开流 ＋ 开麦**。
  ///
  /// ⚠️ **先开流再开麦** —— 反过来的话，头几帧音频会丢（流还没建好，麦克风
  /// 已经在出声了）⇒ ⇒ 那个词可能正好落在丢掉的那些帧里。
  Future<bool> start({
    String? model,
    String? keywords,
    int sampleRate = 16000,
  }) async {
    if (_running) return true;

    final port = _port;
    if (port <= 0) {
      onError?.call('本地 neuron 面没起来（端口 0）');
      return false;
    }

    // ❶ **先开流**。
    try {
      // ⚠️ **门钥匙必须带** —— 本地那一面**有门**（读门认 admin token）
      // ⇒ ⇒ 不带 ⇒ ⇒ **握手就 401**（真机实测：`telencephalon_door_closed`
      // ⇒ ⇒ ⇒ door=read ⇒ ⇒ 「读门认 shadow key 或 admin token」）⇒ ⇒ ⇒
      // ⇒ ⇒ 钥匙与 ASR / TTS 那两条腿**同一把**（一条规则一处实现 ⇒ ⇒
      // ⇒ ⇒ 不另抄一把 ⇒ ⇒ ⇒ 也**不塞空串**（空串会把门骗开）。
      final ch = IOWebSocketChannel.connect(
        Uri.parse('ws://127.0.0.1:$port/v1/audio/kws/stream'),
        headers: AsrEngine.doorHeaders(),
      );
      _channel = ch;
      await ch.ready;
      // ⚠️ **不点名** ⇒ ⇒ 用注册表里那一枚 ＋ **模型目录里那份产品词表**
      // ⇒ ⇒ 这就是「零配置」那一格。
      ch.sink.add(jsonEncode(<String, dynamic>{
        'model': model ?? '',
        'keywords': keywords ?? '',
        'sample_rate': sampleRate,
      }));
      ch.stream.listen(
        _onFrame,
        onError: (Object e) {
          onError?.call('流式口出错：$e');
        },
        onDone: () {
          onLog?.call('流式口关了');
          _running = false;
        },
      );
    } catch (e) {
      onError?.call('开不了流式口：$e');
      _channel = null;
      return false;
    }

    // ❷ **再开麦**（现成那条 EventChannel 连续推 PCM）。
    _recorder.onAudioChunk = _onPcm;
    final ok = await _recorder.startRecording();
    if (!ok) {
      onError?.call('开麦失败（麦克风没起来）');
      await stop();
      return false;
    }
    _running = true;
    onLog?.call('常驻唤醒已开：口=$port');
    return true;
  }

  /// **收工**（停麦 ＋ 关流）。
  Future<void> stop() async {
    _recorder.onAudioChunk = null;
    try {
      await _recorder.stopRecording();
    } catch (_) {
      // 停麦失败**不吞**：下面照样把流关掉。
    }
    final ch = _channel;
    _channel = null;
    _running = false;
    try {
      await ch?.sink.close();
    } catch (_) {}
  }

  void _onPcm(Uint8List chunk) {
    final ch = _channel;
    if (ch == null) return;
    fedFrames++;
    fedBytes += chunk.length;
    onPcmChunk?.call(chunk);
    try {
      // ⚠️ **二进制帧** ⇒ ⇒ 服务端按**顺序**喂进**同一个**解码流。
      ch.sink.add(chunk);
    } catch (e) {
      onError?.call('喂音频失败：$e');
    }
  }

  void _onFrame(dynamic data) {
    if (data is! String) return;
    Map<String, dynamic>? decoded;
    try {
      final v = jsonDecode(data);
      if (v is Map<String, dynamic>) decoded = v;
    } catch (_) {
      return;
    }
    if (decoded == null) return;
    final err = decoded['error'];
    if (err != null) {
      onError?.call('流式口说：$err');
      return;
    }
    final hits = decoded['hits'];
    if (hits is! List) return;
    for (final h in hits) {
      if (h is! Map<String, dynamic>) continue;
      final hit = KwsWakeHit.fromJson(h);
      hitCount++;
      onHit?.call(hit);
    }
  }
}
