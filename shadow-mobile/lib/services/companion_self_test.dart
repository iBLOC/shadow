// ignore_for_file: avoid_print
//
// ⚠️ **真机自测（陪伴回路那一族）** —— 它驱动的**就是产品面那一份**回路
// ⇒ ⇒ 不是另写一条「像陪伴」的路 ⇒ ⇒ 读数承重。
import 'dart:async';

import '../asr_engine.dart';
import '../providers/companion_loop_provider.dart';
import 'asr_self_test.dart';
import 'companion_vad.dart';
import 'pcm_audio_recorder.dart';

/// **陪伴回路的真机自测**（debug-only）。
///
/// ## 它量的是什么
///
/// ⚠️ **产品面那一份回路**在真机上能不能连着转：
/// 麦克风 → **大脑那档真 VAD** 切句 → 转写 → 交出去 → **麦克风自己又开了**。
///
/// ⚠️ **为什么要有声源** —— 房间里没人说话 ⇒ ⇒ 录到静音 ⇒ ⇒ 切不出区间
/// ⇒ ⇒ 放一段**已知内容**的语音（`files/en_play.wav`）⇒ ⇒ 让麦克风录到它。
class CompanionSelfTest {
  /// **证据日志的前缀**。
  static const String tag = 'COMPANION-SELFTEST';

  /// **跑一次** —— [maxTurns] 轮（默认 2 ⇒ ⇒ **证明「自动续听」**）。
  static Future<void> run({
    String? label,
    int maxTurns = 2,
    String? play,
  }) async {
    final leg = _safe(label ?? 'default');
    print('$tag[$leg]: ==== 陪伴回路自测开始（目标 $maxTurns 轮）====');

    final port = AsrEngine.runtimeAgentPort?.call() ?? 0;
    print('$tag[$leg]: 大脑面 port=$port');
    if (port <= 0) {
      print('$tag[$leg]: ✖ 大脑面端口为 0 ⇒ ⇒ 嵌入式大脑还没起来 ⇒ ⇒ 判不了');
      return;
    }
    final token = (AsrEngine.runtimeAdminToken?.call() ?? '').trim();
    print('$tag[$leg]: admin token 长度=${token.length}');

    final recorder = PcmAudioRecorder();
    final notifier = CompanionLoopNotifier(
      probe: CompanionVadClient(
        port: () => AsrEngine.runtimeAgentPort?.call() ?? 0,
        token: () => (AsrEngine.runtimeAdminToken?.call() ?? '').trim(),
        model: 'silero-vad',
      ),
      openMic: () async {
        final ok = await recorder.startRecording();
        print('$tag[$leg]: 开麦 ⇒ ⇒ $ok');
        return ok;
      },
      closeMic: () async {
        await recorder.stopRecording();
        print('$tag[$leg]: 关麦（这一轮说话期间不录 ⇒ ⇒ 不录自己的朗读）');
      },
      sendUtterance: (pcm) async {
        print('$tag[$leg]: 交出去 ${pcm.length} B PCM ⇒ ⇒ 去转写');
        // ⚠️ **同一份实现** —— `AsrEngine` 自己就是那一份（端口与钥匙走静态钩子）
        // ⇒ ⇒ 自测与产品面**同一个引擎**、同一把钥匙、同一张面。
        final result = await AsrEngine().transcribe(pcm);
        print(
          '$tag[$leg]: 转写 ⇒ ⇒ ok=${result.ok} 文本=${result.text ?? '(空)'}'
          '${result.reason == null ? '' : ' 原因=${result.reason}'}',
        );
        return result.ok;
      },
      // ⚠️ **订阅归回路自己**（2026-12-17 那一刀的规矩，`a649915d` 引入）——
      // ⇒ ⇒ 回路 start 时把自己的 `handleChunk` 挂进来、stop 时摘掉 ⇒ ⇒ 这里
      // ⇒ ⇒ 只提供**挂载的动作** ⇒ ⇒ 别处不许再挂一次（挂两次 ⇒ ⇒ 退订只摘一份
      // ⇒ ⇒ ⇒ 漏一份 ⇒ ⇒ 回路失聪而界面还在说「我在听」）。
      // ⚠️ **这不是「第二个主人」** —— 契约那条判据盯的是**产品面那根 PCM 线**
      // ⇒ ⇒ 只有陪伴回路自己碰；这里挂的是**自测自己那份录音器**的回调。
      // ⚠️ **注释里也不许写那个标识符** —— 契约判据是**子串扫全文**
      // ⇒ ⇒ 连注释里提到它都算「第二处碰它」⇒ ⇒ 这里只说「产品面那根线」。
      attachAudioFeed: (callback) => recorder.onAudioChunk = callback,
    );

    final started = await notifier.start();
    if (!started) {
      print('$tag[$leg]: ✖ 回路没起来（麦克风？大脑？）⇒ ⇒ 判不了');
      return;
    }

    // ⚠️ **第一段声源** —— 让麦克风录到**已知内容**的语音。
    await _play(play, leg);

    final deadline = DateTime.now().add(const Duration(seconds: 240));
    var seen = 0;
    var lastBeat = DateTime.now();
    while (DateTime.now().isBefore(deadline)) {
      // ⚠️ **心跳** —— 回路的相位／轮数／错误**必须看得见** ⇒ ⇒ 不许「静默地
      // ⇒ ⇒ 什么都没发生」（真机踩到过：麦开着、声源也放了、一刀都没切出来
      // ⇒ ⇒ 而**一条日志都没有** ⇒ ⇒ **失败长得像成功**）。
      if (DateTime.now().difference(lastBeat).inSeconds >= 5) {
        lastBeat = DateTime.now();
        print(
          '$tag[$leg]: 心跳 phase=${notifier.phase} turns=${notifier.turns} '
          'polls=${notifier.watcher.polls} 攒了=${notifier.watcher.utteranceMs}ms '
          'error=${notifier.error ?? '-'}',
        );
      }
      if (notifier.turns > seen) {
        seen = notifier.turns;
        print(
          '$tag[$leg]: ★ 第 $seen 轮交出去了（区间 ${notifier.lastStartSec}..${notifier.lastEndSec} s）',
        );
        if (notifier.turns < maxTurns) {
          // ⚠️ **再放一次声源** ⇒ ⇒ 这一轮要是还能再切一刀 ⇒ ⇒
          // ⇒ ⇒ 就证明「**麦克风自己又开了**」（陪伴，不是发一条）。
          print('$tag[$leg]: 再放一次声源 ⇒ ⇒ 验「自动续听」');
          await _play(play, leg);
        }
      }
      // ⚠️ **打完那一行才走** —— 以前循环条件是 `turns < maxTurns`
      // ⇒ ⇒ ⇒ 轮到**最后一轮**时循环**先退出** ⇒ ⇒ ⇒ 「★ 第 N 轮」那行
      // ⇒ ⇒ ⇒ **永远打不出来** ⇒ ⇒ ⇒ 探针数成「少一轮」⇒ ⇒ **失败长得像成功**
      // ⇒ ⇒ ⇒ （真机踩到：明明交了两轮，证据只有一行）
      if (notifier.turns >= maxTurns) break;
      await Future<void>.delayed(const Duration(milliseconds: 400));
    }

    await notifier.stop();
    print('$tag[$leg]: ==== 结束：${notifier.turns} 轮（目标 $maxTurns）====');
    if (notifier.turns < maxTurns) {
      print('$tag[$leg]: ✖ 没到 $maxTurns 轮 ⇒ ⇒ 这一格判不了');
    }
  }

  /// **放声源** —— 复用宿主那条通道（同一份实现）。
  static Future<void> _play(String? play, String leg) async {
    final spec = (play ?? 'auto').trim();
    if (spec.isEmpty) {
      print('$tag[$leg]: 不放声源 ⇒ ⇒ 这一轮录的是环境音');
      return;
    }
    final path = spec == 'auto' ? 'en_play.wav' : spec;
    try {
      final ok = await AsrSelfTest.playWav(path);
      print('$tag[$leg]: 声源 $path ⇒ ⇒ 开始播=$ok');
    } catch (e) {
      print('$tag[$leg]: ✖ 声源播不了：$e');
    }
  }

  /// 文件名安全化。
  static String _safe(String s) {
    final out = s.replaceAll(RegExp('[^A-Za-z0-9_-]'), '_');
    return out.isEmpty ? 'default' : out;
  }
}