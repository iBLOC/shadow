import 'package:flutter/services.dart';

import 'aec_probe_self_test.dart';
import 'asr_self_test.dart';
import 'companion_self_test.dart';
import 'vad_self_test.dart';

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
        case 'runVadSelfTest':
          // ⚠️ **VAD 那一支**（同一族自测的另一条腿）—— 录麦 → WAV →
          // ⇒ ⇒ **App 自己那张面**上的 `POST /v1/audio/vad` ⇒ ⇒ 区间。
          // ⇒ ⇒ 参数同款：这一轮叫什么（label）＋ 放不放声源（play）。
          final vArgs = call.arguments;
          String? vLabel;
          String? vPlay;
          if (vArgs is Map) {
            final l = vArgs['label'];
            final p = vArgs['play'];
            vLabel = l is String ? l : null;
            vPlay = p is String ? p : null;
          } else {
            vLabel = null;
            vPlay = null;
          }
          // ⚠️ **回执**：把「跑了没有／跑成没有」回给宿主 ⇒ ⇒ 宿主能出声
          // ⇒ ⇒ 静默失聪那一族（方法名/通道名拼错）会被 Kotlin 记下来。
          return await _runVadOnce(label: vLabel, play: vPlay);
        case 'runCompanionSelfTest':
          // ⚠️ **陪伴回路那一族** —— 驱动的是**产品面那一份**回路
          // ⇒ ⇒ 真机读数承重（不是另写一条像陪伴的路）。
          final cArgs = call.arguments;
          String? cLabel;
          String? cPlay;
          if (cArgs is Map) {
            final l = cArgs['label'];
            final p = cArgs['play'];
            cLabel = l is String ? l : null;
            cPlay = p is String ? p : null;
          }
          return await _runCompanionOnce(label: cLabel, play: cPlay);
        case 'runAecProbeSelfTest':
          // ⚠️ **回声取证那一族** —— 「麦克风里有没有 agent 自己的声音」
          // ⇒ ⇒ 这一格决定「全双工」能不能自己做 ⇒ ⇒ **只能实测**。
          final aArgs = call.arguments;
          String? aLabel;
          String? aSource;
          String? aPlay;
          bool? aAec;
          int? aDelay;
          if (aArgs is Map) {
            final l = aArgs['label'];
            final s = aArgs['source'];
            final p = aArgs['play'];
            final a = aArgs['aec'];
            final d = aArgs['delay'];
            aLabel = l is String ? l : null;
            aSource = s is String ? s : null;
            aPlay = p is String ? p : null;
            // ⚠️ **aec=on/off**（意图那边是字符串）⇒ ⇒ **A/B 对照**要的是
            // 「同一段声源、同一档音源，只差 APM 开没开」⇒ ⇒ 这一格不许糊。
            aAec = (a is String)
                ? (a.toLowerCase() == 'on' || a.toLowerCase() == 'true')
                : (a is bool ? a : null);
            // ⚠️ **delay=帧数**（对齐那一格）⇒ ⇒ 意图那边是字符串 ⇒ ⇒ 解析。
            // ⚠️ **Dart 的 `if` 不是表达式** ⇒ ⇒ 只能写成语句（真撞：编译期红）。
            if (d is int) {
              aDelay = d;
            } else if (d is String) {
              // ⚠️ Dart 里是 `int.tryParse`（`toIntOrNull` 是 Kotlin 的）。
              aDelay = int.tryParse(d.trim());
            }
          }
          return await _runAecProbeOnce(
            label: aLabel,
            source: aSource,
            play: aPlay,
            aec: aAec,
            delay: aDelay,
          );
        case 'ping':
          // ⚠️ **活性探针** —— 宿主敲一下 ⇒ ⇒ 「Dart 侧到底接没接上这条通道」
          // ⇒ ⇒ 当场有回执 ⇒ ⇒ 通道名拼错**不会**表现为「什么都没有」。
          return 'asr+vad';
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
    // ⚠️ **向宿主报个到** ⇒ ⇒ 「Dart 侧接没接上这条通道」当场有回执
    // ⇒ ⇒ 通道名拼错**在 App 起来时**就出声 ⇒ ⇒ 而不是触发自测时静默失聪。
    _channel.invokeMethod<dynamic>('selfTestReady', <String, dynamic>{
      'methods': <String>[
        'runSelfTest',
        'runVadSelfTest',
        'runCompanionSelfTest',
        // ⚠️ **回声取证那一支也得报到** —— 报到表漏了它 ⇒ ⇒ 宿主那边
        // ⚠️ 「支持哪些方法」与真能收到的方法**对不上** ⇒ ⇒ 查起来像失聪。
        'runAecProbeSelfTest',
        'ping',
      ],
    }).catchError((Object e) {
      // ignore: avoid_print
      print('ASR-SELFTEST: ✖ 宿主没接上这条通道 ⇒ ⇒ 通道名拼错了：$e');
    });
  }

  /// **回声取证那一支的防重入闩** —— 与前几支**分开**（它也占麦克风）。
  static bool _aecProbeRunning = false;

  static Future<String> _runAecProbeOnce({
    String? label,
    String? source,
    String? play,
    bool? aec,
    int? delay,
  }) async {
    if (_aecProbeRunning) {
      // ignore: avoid_print
      print('AEC-PROBE: 上一轮还在跑 ⇒ ⇒ 这一轮跳过');
      return 'skipped:busy';
    }
    _aecProbeRunning = true;
    try {
      await AecProbeSelfTest.run(
        label: label,
        source: source,
        play: play,
        aec: aec,
        delay: delay,
      );
      return 'ok';
    } catch (e, st) {
      // ignore: avoid_print
      print('AEC-PROBE: ✖ 自测抛异常：$e');
      // ignore: avoid_print
      print('AEC-PROBE: 堆栈 $st');
      return 'error:$e';
    } finally {
      _aecProbeRunning = false;
    }
  }

  /// **陪伴回路那一支的防重入闩** —— 与前两支**分开**。
  static bool _companionRunning = false;

  static Future<String> _runCompanionOnce({String? label, String? play}) async {
    if (_companionRunning) {
      // ignore: avoid_print
      print('COMPANION-SELFTEST: 上一轮还在跑 ⇒ ⇒ 这一轮跳过');
      return 'skipped:busy';
    }
    _companionRunning = true;
    try {
      await CompanionSelfTest.run(label: label, play: play);
      return 'ok';
    } catch (e, st) {
      // ignore: avoid_print
      print('COMPANION-SELFTEST: ✖ 自测抛异常：$e');
      // ignore: avoid_print
      print('COMPANION-SELFTEST: 堆栈 $st');
      return 'error:$e';
    } finally {
      _companionRunning = false;
    }
  }

  /// **VAD 那一支的防重入闩** —— 与 ASR 那一支**分开**。
  ///
  /// ⚠️ **为什么分开**：两支都会**占麦克风** ⇒ ⇒ 同时跑 ⇒ ⇒ 麦克风抢不到
  /// ⇒ ⇒ **各自一个闩**（不是共用一个）⇒ ⇒ 各自的那一支照跑。
  static bool _vadRunning = false;

  static Future<String> _runVadOnce({String? label, String? play}) async {
    if (_vadRunning) {
      // ignore: avoid_print
      print('VAD-SELFTEST: 上一轮还在跑 ⇒ ⇒ 这一轮跳过');
      return 'skipped:busy';
    }
    _vadRunning = true;
    try {
      await VadSelfTest.run(label: label, play: play);
      return 'ok';
    } catch (e, st) {
      // ignore: avoid_print
      print('VAD-SELFTEST: ✖ 自测抛异常：$e');
      // ignore: avoid_print
      print('VAD-SELFTEST: 堆栈 $st');
      return 'error:$e';
    } finally {
      _vadRunning = false;
    }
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
