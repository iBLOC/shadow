import 'package:flutter/services.dart';

import 'asr_self_test.dart';

/// **真机自测入口的 Dart 侧接线**（2026-12-08）。
///
/// ## 它做什么
///
/// ⚠️ 宿主（Kotlin）在 [`AsrSelfTestHost`] 收到自测意图 ⇒ ⇒ 调
/// `runSelfTest` ⇒ ⇒ 这里**跑一次真实那一跳**（录麦 → pcmToWav → 端脑）
/// ⇒ ⇒ 并把**证据**打进 logcat。
///
/// ## 为什么用 `print`
///
/// ⚠️ 真机读数要靠 logcat ⇒ ⇒ Android 上 stdout 进 logcat
/// ⇒ ⇒ `debugPrint` 在 release 产物里会被裁掉 ⇒ ⇒ 这里用 `print`。
///
/// ## 防重入
///
/// ⚠️ 连发两次意图 ⇒ ⇒ 两次都在开麦 ⇒ ⇒ 麦克风抢不到
/// ⇒ ⇒ **只让一个在跑**（后来的直接跳过并说明原因）。
class AsrSelfTestBinding {
  AsrSelfTestBinding._();

  /// 通道名 —— 与宿主侧 `AsrSelfTestHost.CHANNEL` **逐字一致**。
  ///
  /// ⚠️ **不许从 Kotlin 侧引用**（Dart 看不到 Kotlin 的常量）⇒ ⇒ 两边各写一份
  /// ⇒ ⇒ **必须一致** ⇒ ⇒ 拼错了的表现是「Dart 侧收不到调用」⇒ ⇒
  /// ⇒ ⇒ **症状像「没触发」** ⇒ ⇒ 改这一处时要同时改两处。
  static const String channel = AsrSelfTest.hostChannel;

  static const MethodChannel _channel = MethodChannel(channel);

  static bool _running = false;

  /// **接上** —— 在 App 起来时调一次。
  static void attach() {
    _channel.setMethodCallHandler((call) async {
      switch (call.method) {
        case 'runSelfTest':
          // ⚠️ **参数是可选的** —— `model`（显式选哪条腿）＋ `label`
          // （这一轮叫什么，进日志前缀与 WAV 文件名）⇒ ⇒ 缺了就走默认腿。
          final args = call.arguments;
          final String? model;
          final String? label;
          final String? play;
          if (args is Map) {
            final m = args['model'];
            final l = args['label'];
            final p = args['play'];
            model = m is String ? m : null;
            label = l is String ? l : null;
            play = p is String ? p : null;
          } else {
            model = null;
            label = null;
            play = null;
          }
          await _runOnce(model: model, label: label, play: play);
          return null;
        case 'isAvailable':
          // ⚠️ 只答**前提**，不跑（跑要占用麦克风）。
          final port = AsrSelfTest.port;
          // ignore: avoid_print
          print('ASR-SELFTEST: isAvailable port=$port');
          return port > 0;
        default:
          return null;
      }
    });
    // ignore: avoid_print
    print('ASR-SELFTEST: 通道已接上');
  }

  static Future<void> _runOnce({String? model, String? label, String? play}) async {
    if (_running) {
      // ignore: avoid_print
      print('ASR-SELFTEST: 上一轮还在跑 ⇒ ⇒ 这一轮跳过');
      return;
    }
    _running = true;
    try {
      await AsrSelfTest.run(model: model, label: label, play: play);
    } catch (e, st) {
      // ignore: avoid_print
      print('ASR-SELFTEST: ✖ 自测抛异常：$e');
      // ignore: avoid_print
      print('ASR-SELFTEST: 堆栈 $st');
    } finally {
      _running = false;
    }
  }
}
