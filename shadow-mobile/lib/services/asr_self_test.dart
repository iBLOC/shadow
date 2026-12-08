// ignore_for_file: avoid_print
//
// ⚠️ **为什么整份文件都 ignore `avoid_print`** —— 这份文件的**全部**产出
// 就是**证据日志**（真机读数靠 `adb logcat | grep ASR-SELFTEST` 取）
// ⇒ ⇒ `debugPrint` 在 release 里会被裁掉 ⇒ ⇒ 只能用 `print`。

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';

import '../asr_engine.dart';
import 'pcm_audio_recorder.dart';

/// **真机自测入口（debug-only）** —— 「手机录音 → 端脑 → neuron → 文本」那一跳。
///
/// ## 它为什么存在
///
/// ⚠️ **设备不许 `input` 注入**（台账明载：MIX4 上 `adb shell input tap` 无效果）
/// ⇒ ⇒ App 的「按住说话」那条路**在真机上按不出来**
/// ⇒ ⇒ 而上一刀的读数是**独立探针**（AAudio）⇒ ⇒ **App 自己那条路**仍未量。
///
/// ⇒ ⇒ 这里做一个**只进 debug 产物**的自测入口：App 起来 ⇒ ⇒ 自动
/// **录一段真实麦克风** ⇒ ⇒ 走**App 自己的** `pcmToWav` ⇒ ⇒ 打端脑
/// `voice/transcribe` ⇒ ⇒ 打出**可 grep 的证据日志**。
///
/// ## 它量的是「App 那一跳」，不是「换一个 App 重跑一遍」
///
/// ⚠️ 走的是**同一套** `PcmAudioRecorder`（Dart）⇒ ⇒ Kotlin
/// `PcmAudioRecorder.kt`（**AudioRecord**）⇒ ⇒ PCM ⇒ ⇒
/// `AsrEngine.pcmToWav`（**44 字节头**）⇒ ⇒ base64 ⇒ ⇒
/// `POST /api/telencephalon/voice/transcribe` ⇒ ⇒ 端脑 ⇒ ⇒ neuron。
/// ⇒ ⇒ **一处都不换** ⇒ ⇒ 量的就是 App 自己的那一跳。
///
/// ## 为什么用 `print` 而不是 `debugPrint`
///
/// ⚠️ **debug-only 产物**里 `debugPrint` 会被裁掉（release 走 `kReleaseMode`）
/// ⇒ ⇒ 而真机读数要靠 **logcat**（`adb logcat | grep`）⇒ ⇒ 这里用
/// `print` ⇒ ⇒ Android 上 stdout 进 logcat。
///
/// ## 触发方式
///
/// ⚠️ **不许靠手势**（设备不许注入）⇒ ⇒ 用**意图**触发：
/// ```sh
/// adb shell am start -n com.ibloc.shadow/.MainActivity \
///   -a com.ibloc.shadow.action.SELF_TEST_ASR
/// ```
/// ⇒ ⇒ `MainActivity` 看这个 action ⇒ ⇒ 转发给 Dart。
///
/// ## `model`（显式选腿）与 `label`（这一轮叫什么）
///
/// ⚠️ 端脑那一面 `TranscribeRequest.model` **是按 id 选引擎**的 ⇒ ⇒
/// 给了 `qwen3-asr-0.6b` 就走 **llama.cpp 那条腿**（Qwen3-ASR）
/// ⇒ ⇒ 「与上游 transformers 逐字对照」才有可能成立
/// ⇒ ⇒ 不给就走默认那条（sherpa／SenseVoice）。
///
/// ⚠️ **录音那一段完全一样** —— 只换「拿这段字节去问哪个引擎」
/// ⇒ ⇒ 于是两条腿的转写**可比**（同一段音频）。
class AsrSelfTest {
  AsrSelfTest._();

  /// 意图 action —— 与宿主侧 `MainActivity` 一致。
  static const String action = 'com.ibloc.shadow.action.SELF_TEST_ASR';

  /// **端脑面端口**（现读）—— 0 ⇒ ⇒ 大脑还没起来。
  static int get port => AsrEngine.runtimeAgentPort?.call() ?? 0;

  /// 录多少秒。
  static const int _seconds = 8;

  /// 证据日志的**统一前缀**（真机读数就 grep 它）。
  static const String tag = 'ASR-SELFTEST';

  /// **宿主通道名** —— 与 Kotlin 侧 `AsrSelfTestHost.CHANNEL` 逐字一致。
  ///
  /// ⚠️ **Dart 侧只有这一处**（绑定那一类走它）⇒ ⇒ 改的时候只有一处要改。
  static const String hostChannel = 'com.ibloc.shadow/asr_self_test';

  static const MethodChannel _host = MethodChannel(hostChannel);

  /// **跑一次** —— 返回转写文本（失败 ⇒ 返回 null 并打原因）。
  ///
  /// [model] 显式选引擎的 id（空 ⇒ ⇒ 走默认那条腿）。
  /// [label] 这一轮的名字（进日志前缀 ＋ WAV 文件名）。
  /// [play] 声源：`'auto'` ⇒ ⇒ 放 `<filesDir>/en_play.wav`；一段路径 ⇒ ⇒ 放它；
  ///        空 ⇒ ⇒ **不放**（那一轮录的是环境音）。
  static Future<String?> run({String? model, String? label, String? play}) async {
    final leg = _safe(label ?? 'default');
    print('$tag[$leg]: ==== 自测开始 ====');
    final port = AsrEngine.runtimeAgentPort?.call() ?? 0;
    print('$tag[$leg]: 端脑面 port=$port');
    if (port <= 0) {
      print('$tag[$leg]: ✖ 端脑面端口为 0 ⇒ ⇒ 嵌入式大脑还没起来（或不是 debug 产物）');
      return null;
    }
    final token = (AsrEngine.runtimeAdminToken?.call() ?? '').trim();
    print('$tag[$leg]: admin token 长度=${token.length}');

    // ---- 真麦克风（**App 自己那个** Kotlin AudioRecord）----
    final recorder = PcmAudioRecorder();
    final hasPerm = await recorder.hasPermission();
    print('$tag[$leg]: 麦克风权限 granted=$hasPerm');
    if (!hasPerm) {
      print('$tag[$leg]: ✖ 没有 RECORD_AUDIO 权限 ⇒ ⇒ 这一格判不了');
      return null;
    }
    // ---- 声源（可选）—— 让麦克风录到**已知内容**的语音 ----
    //
    // ⚠️ **为什么需要**：真机上房间里**没有人说话** ⇒ ⇒ 麦克风录到的是
    //   静音／底噪 ⇒ ⇒ 端脑会回 **200 ＋ 非空文本**（「嗯。」）⇒ ⇒
    //   ⇒ ⇒ **失败长得像成功** ⇒ ⇒ 要与上游**逐字对照**就必须有真语音。
    await _playSource(play, leg);
    final started = await recorder.startRecording();
    print('$tag[$leg]: 开始录音 success=$started');
    if (!started) {
      print('$tag[$leg]: ✖ 录音没起来');
      return null;
    }
    await Future<void>.delayed(const Duration(seconds: _seconds));
    final pcm = await recorder.stopRecording();
    if (pcm == null || pcm.isEmpty) {
      print('$tag[$leg]: ✖ 没拿到音频（pcm=${pcm?.length ?? -1} B）');
      return null;
    }
    print('$tag[$leg]: 录到 ${pcm.length} B PCM ⇒ ${pcm.length / 2} 样本');

    // ---- **App 自己的** WAV 封装（44 字节头）⇒ ⇒ 逐字节可查 ----
    final wav = AsrEngine.pcmToWav(pcm);
    print('$tag[$leg]: WAV=${wav.length} B 头=${_hex(wav.sublist(0, 44))}');
    print('$tag[$leg]: WAV 声明采样率=${_u32(wav, 24)} Hz 声道=${_u16(wav, 22)} 位深=${_u16(wav, 34)}');

    // ---- **落盘**（给「与上游逐字对照」用）----
    //
    // ⚠️ **上游 oracle 跑在主机上** ⇒ ⇒ 得把**同一段字节**拿回主机
    // ⇒ ⇒ 这里落一份**原样**的 WAV（不重采样、不改头）⇒ ⇒
    // ⇒ ⇒ 探针用 `run-as … base64` 把它取回（**base64 过 adb** ⇒ 字节不变）。
    String? wavPath;
    try {
      final dir = await getApplicationDocumentsDirectory();
      final file = File('${dir.path}/asr_self_test_$leg.wav');
      await file.writeAsBytes(wav);
      wavPath = file.path;
      print('$tag[$leg]: WAV 已落盘 $wavPath (${wav.length} B)');
    } catch (e) {
      print('$tag[$leg]: ✖ WAV 落盘失败：$e');
    }

    // ---- 打端脑那一条路由（**请求体形状与 App 逐字同形**）----
    final body = <String, dynamic>{'audio': base64Encode(wav)};
    final modelId = (model ?? '').trim();
    if (modelId.isNotEmpty) {
      body['model'] = modelId;
      print('$tag[$leg]: 显式选引擎 model=$modelId');
    } else {
      print('$tag[$leg]: 不带 model ⇒ ⇒ 走默认那条腿');
    }
    // ⚠️⚠️ **Content-Type 必须自己带**（2026-12-08 真机实测踩到）——
    //   `doorHeaders()` 只给**钥匙**（X-Admin-Token／X-Shadow-Key）⇒ ⇒ **不含**
    //   `Content-Type` ⇒ ⇒ 端脑那道门直接回 **415**
    //   （`Expected request with Content-Type: application/json`）
    //   ⇒ ⇒ App 自己那条路（`AsrEngine._postBytes`）是**显式**带了这个头的
    //   ⇒ ⇒ 这里必须**跟它逐字同形** ⇒ ⇒ 不然量的是「我少带了一个头」。
    final headers = <String, String>{
      'Content-Type': 'application/json',
      ...AsrEngine.doorHeaders(),
    };
    print('$tag[$leg]: 请求已发 port=$port bytes=${pcm.length}');
    final http.Response response;
    try {
      response = await http.post(
        Uri.parse('http://127.0.0.1:$port/api/telencephalon/voice/transcribe'),
        headers: headers,
        body: jsonEncode(body),
      );
    } catch (e) {
      print('$tag[$leg]: ✖ 端脑不可达：$e');
      return null;
    }
    print('$tag[$leg]: HTTP ${response.statusCode}');
    print('$tag[$leg]: 回包 ${response.body}');
    if (response.statusCode != 200) {
      print('$tag[$leg]: ✖ 不是 200');
      return null;
    }
    try {
      final data = json.decode(response.body) as Map<String, dynamic>;
      final text = (data['text'] as String?)?.trim() ?? '';
      final dur = data['duration_secs'];
      print('$tag[$leg]: ✅ 转写=$text');
      print('$tag[$leg]: ✅ duration_secs=$dur');
      // ⚠️ **时长守恒那一格**：录了多少秒，端脑说多少秒 ⇒ ⇒ 字节没被改。
      final recorded = pcm.length / 2 / 16000;
      print('$tag[$leg]: 录音时长=${recorded.toStringAsFixed(3)}s 端脑报=$dur');
      if (wavPath != null) {
        print('$tag[$leg]: ✅ wav=$wavPath');
      }
      return text;
    } catch (e) {
      print('$tag[$leg]: ✖ 回包解不开：$e');
      return null;
    }
  }

  /// **放声源** —— 让麦克风能录到一段**已知内容**的语音。
  static Future<void> _playSource(String? play, String leg) async {
    final spec = (play ?? '').trim();
    if (spec.isEmpty) {
      print('$tag[$leg]: 不放声源 ⇒ ⇒ 这一轮录的是环境音');
      return;
    }
    var path = spec;
    if (spec == 'auto') {
      // ⚠️ **只给文件名** ⇒ ⇒ 宿主按**自己的 files 目录**去解 ⇒ ⇒
      //   Dart 侧不必知道绝对路径（换台设备也不会「找不着」）。
      path = 'en_play.wav';
    }
    try {
      final ok = await _host.invokeMethod<bool>('playWav', {'path': path});
      print('$tag[$leg]: 声源 $path ⇒ ⇒ 开始播=$ok');
      // ⚠️ **等一小会儿**（MediaPlayer 真正出声要一点时间）⇒ ⇒ 否则录到的
      //   是「还没开始播」的那一段 ⇒ ⇒ 又是静音。
      await Future<void>.delayed(const Duration(milliseconds: 900));
    } catch (e) {
      print('$tag[$leg]: ✖ 声源播不了：$e');
    }
  }

  /// **放一段 WAV 到扬声器上**（**公开**）—— 供 [VadSelfTest] 复用。
  ///
  /// ⚠️ **为什么是公开的**：VAD 那一支（[VadSelfTest]）也要「放声源」⇒ ⇒
  /// ⇒ 它**复用同一条宿主通道**（同一个 `playWav` 方法）⇒ ⇒ 声源那一段
  /// **只有一份实现**（不复制粘贴第二份 ⇒ ⇒ 免得两边漂）。
  ///
  /// ⚠️ **相对名按宿主自己的 files 目录解**（宿主才知道 filesDir 在哪）⇒ ⇒
  /// ⇒ Dart 侧不必知道绝对路径（换台设备也不会「找不着」）。
  /// **用我们自己的出声路径播一段 WAV**（**公开**）—— 回声消除那一格用。
  ///
  /// ⚠️ **为什么不用 [playWav]**：`MediaPlayer` 自己解码 ⇒ ⇒ 我们**拿不到**
  /// ⚠️ 播出去的波形 ⇒ ⇒ AEC 没有远端参考 ⇒ ⇒ 回声消不掉（台账 U+3A0B）。
  /// ⚠️ 这一格走 `AudioTrack`（自己解码）⇒ ⇒ 同一份 PCM 一路出声、一路当参考。
  static Future<bool> playWavTracked(String path, {String usage = 'media'}) async {
    try {
      return await _host.invokeMethod<bool>(
            'playWavTracked',
            {'path': path, 'usage': usage},
          ) ??
          false;
    } catch (e) {
      print('$tag: ✖ 声源（跟踪播放）播不了: $e');
      return false;
    }
  }

  static Future<bool> playWav(String path) async {
    try {
      return await _host.invokeMethod<bool>('playWav', {'path': path}) ?? false;
    } catch (e) {
      print('$tag: ✖ 声源播不了：$e');
      return false;
    }
  }

  /// 文件名安全化 —— 只留字母数字与 `_-`。
  static String _safe(String s) {
    final out = s.replaceAll(RegExp('[^A-Za-z0-9_-]'), '_');
    return out.isEmpty ? 'default' : out;
  }

  static String _hex(Uint8List b) =>
      b.map((e) => e.toRadixString(16).padLeft(2, '0')).join(' ');

  static int _u32(Uint8List b, int off) =>
      b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24);

  static int _u16(Uint8List b, int off) => b[off] | (b[off + 1] << 8);
}
