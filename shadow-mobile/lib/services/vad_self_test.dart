// ignore_for_file: avoid_print
//
// ⚠️ **为什么整份文件都 ignore `avoid_print`** —— 这份文件的**全部**产出
// 就是**证据日志**（真机读数靠 `adb logcat | grep VAD-SELFTEST` 取）
// ⇒ ⇒ `debugPrint` 在 release 里会被裁掉 ⇒ ⇒ 只能用 `print`。

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';

import '../asr_engine.dart';
import 'asr_self_test.dart';
import 'pcm_audio_recorder.dart';

/// **真机自测入口（debug-only）** —— 「手机上那一档 VAD」的那一跳。
///
/// ## 它量的是什么
///
/// ⚠️ **量的是「App 自己那条路」**：App 自己的 client（带 App 自己那把
/// admin token）⇒ ⇒ 打**手机内嵌大脑那张面**上的 `POST /v1/audio/vad`
/// ⇒ ⇒ 回的是**语音区间**（不是音频、不是文本）。
///
/// ⇒ ⇒ 与桌面端那一刀（㧮 条）**对照的是同一段音频** ⇒ ⇒ 承重的判据是
/// **「跨设备、跨架构、同一引擎、同一段字节 ⇒ 区间逐字一致」**。
///
/// ## 它与 [AsrSelfTest] 的分工
///
/// ⚠️ [AsrSelfTest] 量的是「录音 → 端脑 → neuron → **文本**」那一跳
/// ⇒ ⇒ 这一份量的是「**同一段音频** → neuron → **区间**」⇒ ⇒ 两份共用
/// **同一个录麦与同一个 WAV 封装**（⇒ ⇒ 字节逐字同源）。
///
/// ## 为什么权重走**产品链**（不手工塞）
///
/// ⚠️ 手工把 `silero_vad.onnx` 塞进 `filesDir/models` ⇒ ⇒ 证的是
/// 「盘上有图就能切」⇒ ⇒ **证不到**「用户自己下载的那份能不能切」。
/// ⇒ ⇒ 这里**让 App 自己去下**（`POST /v1/models/pull` ⇒ ⇒ neuron's
/// puller ⇒ ⇒ 落进 `filesDir/models/vad/silero-vad/`）⇒ ⇒ 然后**同一张面**
/// 打 `/v1/audio/vad` ⇒ ⇒ 这一格才承重。
///
/// ## 触发方式
///
/// ⚠️ 设备不许 `input` 注入 ⇒ ⇒ 用**意图**触发（与 ASR 那一支同款形状）：
/// ```sh
/// adb shell am start -n com.ibloc.shadow/.MainActivity \\
///   -a com.ibloc.shadow.action.SELF_TEST_VAD
/// ```
class VadSelfTest {
  VadSelfTest._();

  /// 意图 action —— 与宿主侧 `VadSelfTestHost.ACTION_SELF_TEST_VAD` 一致。
  static const String action = 'com.ibloc.shadow.action.SELF_TEST_VAD';

  /// 证据日志的**统一前缀**（真机读数就 grep 它）。
  static const String tag = 'VAD-SELFTEST';

  /// **那一档**（neuron 侧目录面里 `vad/silero-vad` 的裸名）。
  static const String modelId = 'silero-vad';

  /// **宿主通道** —— 与 [AsrSelfTest] 同一条（一个 handler ＋ 若干 method）。
  static const MethodChannel _host = MethodChannel(AsrSelfTest.hostChannel);

  /// 录多少秒（与 [AsrSelfTest] 同款 ⇒ ⇒ 两份的音频长度可对照）。
  static const int _seconds = 8;

  /// 下完权重等多久（秒）—— 1.8 MB 的图，**留够余量**。
  static const int _pullTimeoutSec = 300;

  /// **跑一次** —— 三段，全部走 App 自己那条路。
  ///
  /// [play] 声源：`'auto'` ⇒ 放 `<filesDir>/en_play.wav`；一段路径 ⇒ 放它；
  ///        空 ⇒ **不放**（那一轮录的是环境音 ⇒ ⇒ 当**负控**用）。
  static Future<void> run({String? label, String? play}) async {
    final leg = _safe(label ?? 'default');
    print('$tag[$leg]: ==== VAD 自测开始 ====');

    final port = AsrEngine.runtimeAgentPort?.call() ?? 0;
    print('$tag[$leg]: 端脑面 port=$port');
    if (port <= 0) {
      print('$tag[$leg]: ✖ 端脑面端口为 0 ⇒ ⇒ 嵌入式大脑还没起来');
      return;
    }
    final token = (AsrEngine.runtimeAdminToken?.call() ?? '').trim();
    print('$tag[$leg]: admin token 长度=${token.length}');

    // ---- ❶ **产品链**：目录面拿地址 ⇒ ⇒ 自己下 ⇒ ⇒ 轮询到完成 ----
    final reference = await _defaultRepo(port, token);
    if (reference == null || reference.isEmpty) {
      print('$tag[$leg]: ✖ 目录面没给出 default_repo ⇒ ⇒ 这一格判不了');
      return;
    }
    if (!await _ensurePulled(port, token, reference)) {
      print('$tag[$leg]: ✖ 权重没下好 ⇒ ⇒ 这一格判不了');
      return;
    }

    // ---- ❷ **真语音** ⇒ ⇒ 切出区间 ----
    await _vadLeg(port, token, leg, play, positive: true);

    // ---- ❸ **静音负控** ⇒ ⇒ 零段 ----
    await _vadLeg(port, token, leg, null, positive: false);
  }

  /// **目录面拿下载地址** —— `GET /v1/models` ⇒ ⇒ 找 `vad/silero-vad` 那一行
  /// ⇒ ⇒ 拿它的 `default_repo`（**neuron 说了算**，客户端不编地址）。
  static Future<String?> _defaultRepo(int port, String token) async {
    try {
      final resp = await http.get(
        Uri.parse('http://127.0.0.1:$port/v1/models'),
        headers: _headers(token),
      );
      print('$tag[pull]: GET /v1/models → ${resp.statusCode}');
      if (resp.statusCode != 200) return null;
      final decoded = json.decode(resp.body) as Map<String, dynamic>;
      final rows = (decoded['data'] as List?) ?? const [];
      for (final row in rows) {
        final m = row as Map<String, dynamic>;
        if (m['id'] == 'vad/$modelId') {
          final repo = (m['default_repo'] as String?) ?? '';
          print('$tag[pull]: 目录面命中 vad/$modelId default_repo=$repo');
          return repo;
        }
      }
      print('$tag[pull]: 目录面里没有 vad/$modelId 那一行');
      return null;
    } catch (e) {
      print('$tag[pull]: ✖ 目录面读失败：$e');
      return null;
    }
  }

  /// **下权重并等它跑完** —— `POST /v1/models/pull` ⇒ ⇒ 轮询任务表。
  ///
  /// ⚠️ **幂等**：上一轮已下完 ⇒ ⇒ 不重下（否则每次跑都白下一遍）。
  static Future<bool> _ensurePulled(
    int port,
    String token,
    String reference,
  ) async {
    try {
      // ⚠️ **幂等**：盘上已经有那一枚 ⇒ ⇒ 这一轮**不重下**。
      // ⇒ ⇒ 判据是「**盘上有没有**」⇒ ⇒ 不是「任务表里有没有历史」——
      // ⇒ ⇒ 任务表是**进程内**的 ⇒ ⇒ App 一重启就没了 ⇒ ⇒ 靠它判幂等
      // ⇒ ⇒ 等于「没判」（真机实测：重启后照样重下一遍 1.8 MB）。
      final dir = await _modelsDir();
      if (dir != null && dir.isNotEmpty) {
        final f = File('$dir/models/vad/$modelId/silero_vad.onnx');
        if (f.existsSync()) {
          print('$tag[pull]: ⚠ 盘上已有 ${f.path}（${f.lengthSync()} B）⇒ ⇒ 这一轮不重下');
          return true;
        }
      }
      final done = await _jobs(port, token);
      final already = done.where(
        (j) => j.reference == reference && j.status == 'completed',
      );
      if (already.isNotEmpty) {
        final j = already.last;
        print('$tag[pull]: ⚠ 上一轮已下完（job=${j.jobId} bytes=${j.bytesDownloaded}）⇒ ⇒ 这一轮不重下');
        return true;
      }
      final resp = await http.post(
        Uri.parse('http://127.0.0.1:$port/v1/models/pull'),
        headers: _headers(token, jsonBody: true),
        body: jsonEncode(<String, dynamic>{
          'reference': reference,
          'engine': 'vad',
          'id': modelId,
        }),
      );
      print('$tag[pull]: POST /v1/models/pull → ${resp.statusCode} ${resp.body}');
      if (resp.statusCode != 200 && resp.statusCode != 202) return false;
      final body = json.decode(resp.body) as Map<String, dynamic>;
      final jobId = (body['job_id'] as String?) ?? '';
      if (jobId.isEmpty) return false;
      final deadline = DateTime.now().add(Duration(seconds: _pullTimeoutSec));
      while (DateTime.now().isBefore(deadline)) {
        final jobs = await _jobs(port, token);
        final hit = jobs.where((j) => j.jobId == jobId);
        if (hit.isNotEmpty) {
          final j = hit.first;
          print('$tag[pull]: 状态=${j.status} 已收=${j.bytesDownloaded} 总=${j.totalBytes} 百分比=${j.percent} 文件=${j.currentFile} 错=${j.error}');
          if (j.status == 'completed') return true;
          if (j.status == 'failed' || j.status == 'cancelled') return false;
        }
        await Future<void>.delayed(const Duration(seconds: 3));
      }
      print('$tag[pull]: ✖ 超时（${_pullTimeoutSec}s）');
      return false;
    } catch (e) {
      print('$tag[pull]: ✖ 下载那一段抛了：$e');
      return false;
    }
  }

  /// **宿主那边大脑的权重根** —— `filesDir`（⇒ ⇒ 权重根＝`filesDir/models`）。
  ///
  /// ⚠️ **问宿主要，不自己猜** —— 宿主是唯一知道 `filesDir` 在哪儿的那一方
  /// ⇒ ⇒ Dart 自己拼路径 ⇒ ⇒ 拼错就变成「永远不幂等」⇒ ⇒ **失败长得像成功**。
  static Future<String?> _modelsDir() async {
    try {
      final p = await _host.invokeMethod<String>('modelsDir');
      print('$tag[pull]: 大脑权重根 = ${p ?? '(宿主没答)'}');
      return p;
    } catch (e) {
      print('$tag[pull]: ✖ 宿主没答 modelsDir：$e');
      return null;
    }
  }

  /// **读下载任务表** —— `GET /v1/models/pull` ⇒ ⇒ 那一族任务。
  static Future<List<_PullJob>> _jobs(int port, String token) async {
    try {
      final resp = await http.get(
        Uri.parse('http://127.0.0.1:$port/v1/models/pull'),
        headers: _headers(token),
      );
      if (resp.statusCode != 200) return const [];
      final decoded = json.decode(resp.body) as Map<String, dynamic>;
      final rows = (decoded['data'] as List?) ?? const [];
      return rows
          .map((r) => _PullJob.fromJson(r as Map<String, dynamic>))
          .toList();
    } catch (e) {
      print('$tag[pull]: 任务表读失败：$e');
      return const [];
    }
  }

  /// **一段音频 ⇒ ⇒ 打 `/v1/audio/vad`** ⇒ ⇒ 报读数。
  ///
  /// ⚠️ **负控那一段**用**自合成的全静音**（不引外部文件）⇒ ⇒ 判据是
  /// 「零段」⇒ ⇒ 与「有语音 ⇒ 有段」一起才承重（**有段**单独不承重：
  /// 引擎若恒返回一段，负控会把它逮住）。
  static Future<void> _vadLeg(
    int port,
    String token,
    String leg,
    String? play, {
    required bool positive,
  }) async {
    final which = positive ? 'speech' : 'silence';
    final bytes = positive
        ? await _recordSpeech(leg, play)
        : _silenceWav();
    if (bytes == null || bytes.isEmpty) {
      print('$tag[$leg][$which]: ✖ 没有音频 ⇒ ⇒ 这一格判不了');
      return;
    }
    print('$tag[$leg][$which]: 音频 ${bytes.length} B');
    // ⚠️ **落盘**（给「同一段字节跨机对照」用）—— 与 ASR 那一支同款做法。
    // ⇒ ⇒ 探针把这一份拉回主机 ⇒ ⇒ 用**主机侧同一个引擎**重跑 ⇒ ⇒
    // ⇒ ⇒ 承重的判据是「同一段字节 ⇒ 跨架构 ⇒ 区间一致」。
    await _dumpWav(leg, which, bytes);

    final resp = await _postVad(port, token, bytes);
    print('$tag[$leg][$which]: HTTP ${resp.statusCode}');
    print('$tag[$leg][$which]: 回包 ${resp.body}');
    if (resp.statusCode != 200) {
      print('$tag[$leg][$which]: ✖ 不是 200');
      return;
    }
    try {
      final data = json.decode(resp.body) as Map<String, dynamic>;
      final ratio = (data['speech_ratio'] as num?)?.toDouble();
      final dur = (data['duration'] as num?)?.toDouble();
      final speech = (data['speech'] as num?)?.toDouble();
      final segs = (data['segments'] as List?) ?? const [];
      print('$tag[$leg][$which]: ✅ duration=$dur speech=$speech ratio=$ratio');
      for (final s in segs) {
        final m = s as Map<String, dynamic>;
        print('$tag[$leg][$which]: ✅ 段 ${m['start']} .. ${m['end']}');
      }
      if (positive) {
        if (segs.isEmpty) {
          print('$tag[$leg][$which]: ✖ 真语音却零段 ⇒ ⇒ 引擎没切出来');
        } else {
          print('$tag[$leg][$which]: ✅ 段数=${segs.length}');
        }
      } else {
        if (segs.isEmpty) {
          print('$tag[$leg][$which]: ✅ 负控：零段');
        } else {
          print('$tag[$leg][$which]: ✖ 负控：静音却有 ${segs.length} 段');
        }
      }
    } catch (e) {
      print('$tag[$leg][$which]: ✖ 回包解不开：$e');
    }
  }

  /// **录一段真语音** —— 与 [AsrSelfTest] **同一个录麦、同一个 WAV 封装**
  /// ⇒ ⇒ 字节逐字同源 ⇒ ⇒ 两份读数可对照。
  static Future<List<int>?> _recordSpeech(String leg, String? play) async {
    final recorder = PcmAudioRecorder();
    final hasPerm = await recorder.hasPermission();
    print('$tag[$leg][speech]: 麦克风权限 granted=$hasPerm');
    if (!hasPerm) return null;
    await _playSource(play, leg);
    final started = await recorder.startRecording();
    if (!started) {
      print('$tag[$leg][speech]: ✖ 录音没起来');
      return null;
    }
    await Future<void>.delayed(const Duration(seconds: _seconds));
    final pcm = await recorder.stopRecording();
    if (pcm == null || pcm.isEmpty) {
      print('$tag[$leg][speech]: ✖ 没拿到音频');
      return null;
    }
    print('$tag[$leg][speech]: 录到 ${pcm.length} B PCM');
    return AsrEngine.pcmToWav(pcm);
  }

  /// **把这一段音频落盘** —— 与 [AsrSelfTest] 同款做法。
  ///
  /// ⚠️ **为什么落盘**：承重的判据是「**同一段字节** ⇒ ⇒ 跨机（arm64 ↔ x86_64）
  /// ⇒ ⇒ 区间一致」⇒ ⇒ 主机侧得拿到**一模一样的那些字节** ⇒ ⇒ 落盘 ＋ 探针拉回。
  static Future<void> _dumpWav(String leg, String which, List<int> bytes) async {
    try {
      final dir = await getApplicationDocumentsDirectory();
      final name = 'vad_${leg}_$which.wav';
      final file = File('${dir.path}/$name');
      await file.writeAsBytes(bytes);
      print('$tag[$leg][$which]: WAV 已落盘 ${file.path} (${bytes.length} B)');
    } catch (e) {
      print('$tag[$leg][$which]: ✖ WAV 落盘失败：$e');
    }
  }

  /// **放声源** —— 复用 [AsrSelfTest] 的宿主通道（同款形状）。
  static Future<void> _playSource(String? play, String leg) async {
    final spec = (play ?? '').trim();
    if (spec.isEmpty) {
      print('$tag[$leg][speech]: 不放声源 ⇒ ⇒ 这一轮录的是环境音');
      return;
    }
    final path = spec == 'auto' ? 'en_play.wav' : spec;
    try {
      final ok = await AsrSelfTest.playWav(path);
      print('$tag[$leg][speech]: 声源 $path ⇒ ⇒ 开始播=$ok');
      await Future<void>.delayed(const Duration(milliseconds: 900));
    } catch (e) {
      print('$tag[$leg][speech]: ✖ 声源播不了：$e');
    }
  }

  /// **打 `/v1/audio/vad`** —— multipart（`file` ＋ `model`）。
  ///
  /// ⚠️ **自己拼 body**（不用 `http.MultipartRequest`）⇒ ⇒ 它就是一个
  /// 普通 `http.Request` ⇒ ⇒ 单测的假客户端拦得住它。
  static Future<http.Response> _postVad(
    int port,
    String token,
    List<int> bytes,
  ) async {
    const boundary = '----shadowvadboundary';
    final head = <int>[
      ...'--$boundary\r\n'.codeUnits,
      ...'Content-Disposition: form-data; name="file"; filename="probe.wav"\r\n'
          .codeUnits,
      ...'Content-Type: audio/wav\r\n\r\n'.codeUnits,
    ];
    final tail = <int>[
      ...'\r\n--$boundary\r\n'.codeUnits,
      ...'Content-Disposition: form-data; name="model"\r\n\r\n'.codeUnits,
      ...'$modelId\r\n'.codeUnits,
      ...'--$boundary--\r\n'.codeUnits,
    ];
    final request = http.Request(
      'POST',
      Uri.parse('http://127.0.0.1:$port/v1/audio/vad'),
    )
      ..headers.addAll(_headers(token))
      ..headers['Content-Type'] = 'multipart/form-data; boundary=$boundary'
      ..bodyBytes = [...head, ...bytes, ...tail];
    final streamed = await request.send();
    return http.Response.fromStream(streamed);
  }

  /// **这一张面要带的全部钥匙** —— 与 [AsrEngine.doorHeaders] 同一口径
  /// （读门 ∪ admin token）⇒ ⇒ 写门（POST `/v1/*`）认 admin token。
  static Map<String, String> _headers(String token, {bool jsonBody = false}) {
    final h = <String, String>{};
    if (jsonBody) h['Content-Type'] = 'application/json';
    final shadow = AsrEngine.doorHeaders()['X-Shadow-Key'];
    if (shadow != null && shadow.isNotEmpty) h['X-Shadow-Key'] = shadow;
    if (token.isNotEmpty) h['X-Admin-Token'] = token;
    return h;
  }

  /// **一段自合成的全静音 WAV**（3 秒 / 16 kHz / 单声道 / 16 bit）—— 负控用。
  ///
  /// ⚠️ **不引外部文件** ⇒ ⇒ 这一格在**任何**设备上都能跑（不靠宿主推文件）。
  static List<int> _silenceWav() {
    const sampleRate = 16000;
    const samples = sampleRate * 3;
    final dataLen = samples * 2;
    final out = <int>[];
    void str(String s) => out.addAll(s.codeUnits);
    void u32(int v) {
      out.add(v & 0xff);
      out.add((v >> 8) & 0xff);
      out.add((v >> 16) & 0xff);
      out.add((v >> 24) & 0xff);
    }

    void u16(int v) {
      out.add(v & 0xff);
      out.add((v >> 8) & 0xff);
    }

    str('RIFF');
    u32(36 + dataLen);
    str('WAVE');
    str('fmt ');
    u32(16);
    u16(1); // PCM
    u16(1); // 单声道
    u32(sampleRate);
    u32(sampleRate * 2);
    u16(2);
    u16(16);
    str('data');
    u32(dataLen);
    out.addAll(List<int>.filled(dataLen, 0));
    return out;
  }

  /// 文件名安全化 —— 只留字母数字与 `_-`。
  static String _safe(String s) {
    final out = s.replaceAll(RegExp('[^A-Za-z0-9_-]'), '_');
    return out.isEmpty ? 'default' : out;
  }
}

/// **一个下载任务**（`GET /v1/models/pull` 的 `data[]` 元素）。
///
/// ⚠️ **自己解析**（不引 client 的那支）⇒ ⇒ 这一份文件**不碰**
/// `telencephalon_client.dart` ⇒ ⇒ 不与那条在飞面冲突。
class _PullJob {
  final String jobId;
  final String status;
  final String reference;
  final int bytesDownloaded;
  final int? totalBytes;
  final double? percent;
  final String? currentFile;
  final String? error;

  const _PullJob({
    required this.jobId,
    required this.status,
    required this.reference,
    required this.bytesDownloaded,
    this.totalBytes,
    this.percent,
    this.currentFile,
    this.error,
  });

  factory _PullJob.fromJson(Map<String, dynamic> json) => _PullJob(
    jobId: json['job_id'] as String? ?? '',
    status: json['status'] as String? ?? '',
    reference: json['reference'] as String? ?? '',
    bytesDownloaded: json['bytes_downloaded'] as int? ?? 0,
    totalBytes: json['total_bytes'] as int?,
    percent: (json['percent'] as num?)?.toDouble(),
    currentFile: json['current_file'] as String?,
    error: json['error'] as String?,
  );
}