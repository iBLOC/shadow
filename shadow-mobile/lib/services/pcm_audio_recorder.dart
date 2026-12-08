import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'error_reporter.dart';

class PcmAudioRecorder {
  static const _channel = MethodChannel('com.ibloc.shadow/pcm_audio');
  static const _streamChannel = EventChannel(
    'com.ibloc.shadow/pcm_audio_stream',
  );

  StreamSubscription<dynamic>? _streamSubscription;
  void Function(Uint8List)? onAudioChunk;

  void _startListening() {
    _streamSubscription?.cancel();
    _streamSubscription = _streamChannel.receiveBroadcastStream().listen(
      (dynamic data) {
        if (data is Uint8List && onAudioChunk != null) {
          onAudioChunk!(data);
        }
      },
      onError: (dynamic error) {
        debugPrint('PcmAudioRecorder stream error: $error');
        ErrorReporter.report(
          tag: 'pcm_audio_recorder',
          error: error,
          summary: 'PCM 音频流出错',
        );
      },
    );
  }

  void _stopListening() {
    _streamSubscription?.cancel();
    _streamSubscription = null;
  }

  Future<bool> hasPermission() async {
    try {
      return await _channel.invokeMethod<bool>('hasPermission') ?? false;
    } catch (e) {
      ErrorReporter.report(
        tag: 'pcm_audio_recorder',
        error: e,
        summary: '查询麦克风权限失败',
      );
      return false;
    }
  }

  /// **开麦**。
  ///
  /// ⚠️ **[source]** 是**音源档**（`mic`／`voiceCommunication`／`voiceRecognition`）
  /// ⇒ ⇒ **回声消不消得掉全看它** ⇒ ⇒ 平台 AEC 多数机型**只在通信类音源上
  /// ⇒ ⇒ 生效** ⇒ ⇒ 用 `mic` 录 ⇒ ⇒ 回声原样进来 ⇒ ⇒ 「全双工」得自己兜。
  Future<bool> startRecording({
    String? source,
    bool? aec,
    int? aecDelayFrames,
  }) async {
    try {
      _startListening();
      return await _channel.invokeMethod<bool>(
            'startRecording',
            // ⚠️ **[aec]** —— 回声消除（WebRTC APM）那一格 ⇒ ⇒ 真机实测
            // ⚠️ 平台 AEC 对 app 自己的播放**无效**（0.92-0.94）⇒ ⇒ 那一格
            // ⚠️ 只能自己兜 ⇒ ⇒ 参考＝我们自己播出去的那份 PCM。
            // ⚠️ **[aecDelayFrames]** —— 参考延后多少帧（对齐那一格：真机实测
            // ⚠️ 这台机器的麦克风通路带 ~1060 ms 延迟）。
            {
              'source': source,
              'aec': aec == true,
              'delay': aecDelayFrames ?? 0,
            },
          ) ??
          false;
    } catch (e) {
      ErrorReporter.report(
        tag: 'pcm_audio_recorder',
        error: e,
        summary: '开始录音失败',
      );
      return false;
    }
  }

  Future<Uint8List?> stopRecording() async {
    try {
      _stopListening();
      final result = await _channel.invokeMethod<Uint8List>('stopRecording');
      if (result == null) {
        // ⚠️ 原生说「没在录」⇒ ⇒ **说清楚**（不许静默返回 null ⇒ ⇒
        // 上游会以为「录到了但是空的」⇒ ⇒ 失败长得像成功）。
        debugPrint('PcmAudioRecorder.stopRecording: 原生没有交出音频（可能没在录）');
        ErrorReporter.report(
          tag: 'pcm_audio_recorder',
          error: '原生没有交出音频（可能没在录）',
        );
      }
      return result;
    } catch (e) {
      // ⚠️ 异常**不许吞成 null** ⇒ ⇒ 真因进日志。
      debugPrint('PcmAudioRecorder.stopRecording error: $e');
      ErrorReporter.report(
        tag: 'pcm_audio_recorder',
        error: e,
        summary: '停止录音失败',
      );
      return null;
    }
  }

  Future<bool> cancelRecording() async {
    try {
      _stopListening();
      return await _channel.invokeMethod<bool>('cancelRecording') ?? false;
    } catch (e) {
      ErrorReporter.report(
        tag: 'pcm_audio_recorder',
        error: e,
        summary: '取消录音失败',
      );
      return false;
    }
  }

  /// **平台音频效果器的可用性**（真机读数）—— 「aec=yes ns=yes agc=no」那种。
  ///
  /// ⚠️ **为什么读它** —— 「回声消得掉吗」这一格**只能实测** ⇒ ⇒ 这一行
  /// ⇒ ⇒ 是那一格的第一手读数（`no` ⇒ ⇒ 平台没给 ⇒ ⇒ 自己兜）。
  /// **回声消除的统计量**（ERL／ERLE／延迟 —— 真机读数用）。
  ///
  /// ⚠️ **读不到就说读不到**（返回空串）⇒ ⇒ 上层不许把它当成「消掉了」。
  Future<String> getAecStats() async {
    try {
      return await _channel.invokeMethod<String>('getAecStats') ?? '';
    } catch (e) {
      debugPrint('PcmAudioRecorder.getAecStats error: $e');
      return '';
    }
  }

  Future<String> getAudioEffects() async {
    try {
      return await _channel.invokeMethod<String>('getAudioEffects') ?? 'unknown';
    } catch (e) {
      debugPrint('PcmAudioRecorder.getAudioEffects error: $e');
      return 'unknown';
    }
  }

  Future<bool> isRecording() async {
    try {
      return await _channel.invokeMethod<bool>('isRecording') ?? false;
    } catch (e) {
      ErrorReporter.report(
        tag: 'pcm_audio_recorder',
        error: e,
        summary: '查询录音状态失败',
      );
      return false;
    }
  }

  Future<int> getElapsedTimeMs() async {
    try {
      return await _channel.invokeMethod<int>('getElapsedTimeMs') ?? 0;
    } catch (e) {
      ErrorReporter.report(
        tag: 'pcm_audio_recorder',
        error: e,
        summary: '读取录音时长失败',
      );
      return 0;
    }
  }

  /// **当前振幅**（0..32767 的 RMS）—— 客户端 VAD 的判据输入。
  ///
  /// ⚠️ **这条通道以前不存在** ⇒ ⇒ 客户端那条 `amplitudeStream` 只好拿
  /// 「时间取模」伪造一条波形 ⇒ ⇒ 那不是 VAD，是**动画** ⇒ ⇒ 「说完自动停」
  /// 永远做不出来（而且**长得像能停**）。
  ///
  /// ⚠️ 原生那边由录制循环**就地算 RMS**（`PcmAudioRecorder.computeRms`）
  /// ⇒ ⇒ 真值。
  Future<int> getAmplitude() async {
    try {
      return await _channel.invokeMethod<int>('getAmplitude') ?? 0;
    } catch (e) {
      // ⚠️ **读不到 ≠ 没有声音** —— 这一格要**说真话**：真因进日志，
      // 返回 0（⇒ 判据会当安静 ⇒ ⇒ 不会误判成「说完」）。
      debugPrint('PcmAudioRecorder.getAmplitude error: $e');
      return 0;
    }
  }

  void dispose() {
    _stopListening();
  }
}
