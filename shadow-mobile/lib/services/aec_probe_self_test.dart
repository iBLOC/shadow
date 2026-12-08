// ignore_for_file: avoid_print
//
// ⚠️ **回声取证腿（debug-only）** —— 它量的是「**麦克风里有没有 agent 自己的声音**」。
//
// ## 为什么要有这一腿
//
// 「全双工」＝ agent 说话时**麦克风不关** ⇒ ⇒ 那么 agent 的声音会顺着扬声器
// ⇒ ⇒ 回到麦克风 ⇒ ⇒ **用户的话被吞** ⇒ ⇒ 「全双工」变成「两个声音互相吵」。
// ⇒ ⇒ 要全双工 ⇒ ⇒ 先得知道「**回声消得掉吗**」。
//
// ⚠️ **这一格只能实测** —— 平台 AEC 多数机型**只在通信类音源上生效**
// ⇒ ⇒ 用 `MIC` 录 ⇒ ⇒ 回声原样进来（真机读数 2026-12-08：录麦与声源的
// ⇒ ⇒ 语音段边界**逐位对齐**）⇒ ⇒ 所以这里要**逐档音源各录一遍**。
//
// ## 它做什么
//
// ❶ 读**平台效果器可用性**（AEC／NS／AGC 各一档）
// ❷ 用**指定音源**开麦 ⇒ ⇒ 放一段**已知内容**的声源 ⇒ ⇒ 收工
// ❸ 把录到的那一段**落盘**（文件名带音源名）⇒ ⇒ 探针拉回主机
// ⇒ ⇒ 主机侧用 `scripts/compare-wav-echo.mjs` 与原始声源**逐样本对照**
// ⇒ ⇒ ⇒ **回声在不在**那一句就是主机侧算出来的（不是我们嘴上说的）。
import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:path_provider/path_provider.dart';

import 'asr_self_test.dart';
import 'pcm_audio_recorder.dart';

/// **回声取证**（debug-only）。
class AecProbeSelfTest {
  /// **证据日志的前缀**。
  static const String tag = 'AEC-PROBE';

  /// **跑一次** —— [source] 是音源档（mic／voiceCommunication／voiceRecognition）。
  static Future<void> run({
    String? label,
    String? source,
    String? play,
    bool? aec,
    int? delay,
  }) async {
    final leg = _safe(label ?? 'default');
    final src = _safe(source ?? 'mic');
    // ⚠️ **A/B 对照** —— 回声消除那一格必须**只差「APM 开没开」**：
    // ⚠️ 同一段声源、同一档音源、**同一条出声路径** ⇒ ⇒ 残差相关必须掉下来。
    final aecOn = aec == true;
    // ⚠️ **延迟帧数进文件名** ⇒ ⇒ 扫延迟时几份**不会互相盖**。
    final delayFrames = delay ?? 0;
    final tag2 = aecOn ? 'on' : 'off';
    print('$tag[$leg]: ==== 回声取证开始（音源=$src  AEC=$tag2  延迟=$delayFrames 帧）====');

    final recorder = PcmAudioRecorder();
    print('$tag[$leg]: 平台效果器 ⇒ ⇒ ${await recorder.getAudioEffects()}');

    final chunks = <int>[];
    recorder.onAudioChunk = (c) => chunks.addAll(c);
    final started = await recorder.startRecording(
      source: src,
      aec: aecOn,
      aecDelayFrames: delayFrames,
    );
    print('$tag[$leg]: 开麦（音源=$src）⇒ ⇒ $started');
    if (!started) {
      print('$tag[$leg]: ✖ 麦克风没开起来 ⇒ ⇒ 这一格判不了');
      return;
    }

    // ⚠️ **先静默一小段**（录麦的起点与放声的起点之间要有间隔
    // ⇒ ⇒ 主机侧才好把两段对齐 ⇒ ⇒ 回声延迟才量得准）。
    await Future<void>.delayed(const Duration(milliseconds: 700));
    await _play(play, leg);
    // ⚠️⚠️ **等声源**播完**再停录** —— 以前只等 2 秒 ⇒ ⇒ 录到的只有声源的
    // ⇒ ⇒ 头两秒 ⇒ ⇒ 那一格的读数**只覆盖了一小段**（能判「在不在」，
    // ⇒ ⇒ 判不了「弱了多少」⇒ ⇒ 宁可多等：声源 7.15 s ＋ 尾巴 1.5 s）。
    await Future<void>.delayed(const Duration(milliseconds: 9000));

    // ⚠️ **APM 的统计量**（ERL／ERLE／延迟）—— 「消掉了多少」的第一手读数。
    // ⚠️ **必须读在停录之前** —— 停录会**释放 APM** ⇒ ⇒ 之后就空了（真撞）。
    final stats = await recorder.getAecStats();
    print('$tag[$leg]: APM stats: ${stats.isEmpty ? '（没有这一格）' : stats}');
    final pcm = await recorder.stopRecording();
    final bytes = pcm ?? Uint8List(0);
    print('$tag[$leg]: 录到 ${bytes.length} B PCM');
    if (bytes.isEmpty) {
      print('$tag[$leg]: ✖ 一个字节都没录到 ⇒ ⇒ 这一格判不了');
      return;
    }

    // ⚠️ **插值里要写全 `${...}`** —— `'$tag2$d{delayFrames}'` 会把 `$d` 当变量
    // ⚠️ ⇒ ⇒ 编译期红（真撞：2026-12-08）。
    final path = await _dump(leg, src, '${tag2}d${delayFrames}', bytes);
    print('$tag[$leg]: WAV 已落盘 $path');
    print('$tag[$leg]: ==== 结束 ====');
  }

  /// **把这一段落盘**（文件名带**音源档** ⇒ ⇒ 三档不会互相盖）。
  static Future<String> _dump(String leg, String src, String aecTag, List<int> pcm) async {
    try {
      final dir = await getApplicationDocumentsDirectory();
      final wav = _pcmToWav(pcm);
      // ⚠️ **文件名带 AEC 开关** ⇒ ⇒ A/B 两份**不会互相盖**。
      final file = File('${dir.path}/aec_${leg}_${src}_$aecTag.wav');
      await file.writeAsBytes(wav);
      return file.path;
    } catch (e) {
      print('$tag[$leg]: ✖ 落盘失败：$e');
      return '';
    }
  }

  /// **PCM → WAV**（44 字节 RIFF 头）—— 与 ASR 那一支同款做法。
  static List<int> _pcmToWav(List<int> pcm) {
    final out = BytesBuilder();
    final dataLen = pcm.length;
    void u32(int v) {
      final bd = ByteData(4)..setUint32(0, v, Endian.little);
      out.add(bd.buffer.asUint8List());
    }

    void u16(int v) {
      final bd = ByteData(2)..setUint16(0, v, Endian.little);
      out.add(bd.buffer.asUint8List());
    }

    out.add('RIFF'.codeUnits);
    u32(36 + dataLen);
    out.add('WAVE'.codeUnits);
    out.add('fmt '.codeUnits);
    u32(16);
    u16(1);
    u16(1);
    u32(16000);
    u32(32000);
    u16(2);
    u16(16);
    out.add('data'.codeUnits);
    u32(dataLen);
    out.add(pcm);
    return out.toBytes();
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
      // ⚠️ **走我们自己的出声路径**（`AudioTrack` 自己解码）⇒ ⇒
      // ⚠️ ① 播出去的波形**拿得到** ⇒ ⇒ 回声消除才有远端参考；
      // ⚠️ ② A/B 两轮**同一条出声路径** ⇒ ⇒ 只差「APM 开没开」。
      final ok = await AsrSelfTest.playWavTracked(path);
      print('$tag[$leg]: 声源 $path（跟踪播放）⇒ ⇒ 开始播=$ok');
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
