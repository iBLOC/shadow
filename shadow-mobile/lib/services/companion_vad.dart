// ignore_for_file: avoid_print
//
// ⚠️ **这一份是「产品面」** —— 不是自测腿。
// ⇒ ⇒ 陪伴回路**真的在用**它 ⇒ ⇒ 自测腿只是**复用**同一份 ⇒ ⇒ 一份实现。
import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import '../asr_engine.dart';

/// **VAD 那一面回错了** —— 说清是哪一类，不许吞成「没人说话」。
class CompanionVadException implements Exception {
  final String reason;

  const CompanionVadException(this.reason);

  @override
  String toString() => 'CompanionVadException: $reason';
}

/// **一个语音区间** —— VAD 切出来的一段。
class CompanionSegment {
  final double start;
  final double end;

  const CompanionSegment(this.start, this.end);

  double get duration => end - start;

  @override
  String toString() => '[$start..$end]';
}

/// **VAD 那一面**（抽象）—— 让判据能喂**假的**区间（不用真引擎、不用真网络）。
///
/// ⚠️ **为什么要抽出来**：端点判定那一格承重 ⇒ ⇒ 判据必须能**确定性地**
/// ⇒ ⇒ 喂出「有一段／没一段／段顶到末尾／段太短」这几种形状 ⇒ ⇒
/// ⇒ ⇒ 真引擎给不出这几种形状（它只会给「真答案」）⇒ ⇒ 抽象这一层是
/// ⇒ ⇒ **判据能存在**的前提。
abstract class CompanionVadProbe {
  /// **切一段 PCM** ⇒ ⇒ 返回语音区间（空表 ⇒ ⇒ 「这一段没人说话」）。
  Future<List<CompanionSegment>> detect(Uint8List pcm);
}

/// **真 VAD 客户端** —— 走**手机内嵌大脑**那张面（`POST /v1/audio/vad`）。
///
/// ## 为什么不用客户端那套振幅判定
///
/// ⚠️ 客户端那套是**启发式**（滚动低分位 ＋ 相对阈值）⇒ ⇒ 噪声大时误切、
/// 轻声时切不出 ⇒ ⇒ 「这句话说完没有」判错 ⇒ ⇒ **整条陪伴回路跟着错**
/// （切早了 ⇒ ⇒ 说的话被拦腰砍断；切晚了 ⇒ ⇒ 下一句被并进上一句）。
/// ⇒ ⇒ 而端脑那档是**真图**（silero-vad）⇒ ⇒ 判据是**引擎输出**，
/// ⇒ ⇒ 不是**我们猜的**。
///
/// ## 它打的是哪张面
///
/// ⚠️ **手机内嵌大脑那张面**（neuron 的 `/v1/audio/vad`）⇒ ⇒ 与 ASR 那条
/// **同一台大脑、同一个端口** ⇒ ⇒ 不多一个要起来的进程。
class CompanionVadClient implements CompanionVadProbe {
  /// **multipart 的边界** —— 手拼 body（不用 `http.MultipartRequest`）
  /// ⇒ ⇒ 单测的假客户端拦得住它。
  static const String boundary = '----shadowcompanionvad';

  final http.Client _http;

  /// **端脑面的端口**（现读 ⇒ 大脑重启自动跟）。
  final int Function() port;

  /// **admin token**（现读）。
  final String Function() token;

  /// **那一档**（neuron 目录面里的裸名）—— 空 ⇒ ⇒ 不点名（用注册表里那枚）。
  final String? model;

  CompanionVadClient({
    http.Client? httpClient,
    required this.port,
    required this.token,
    this.model,
  }) : _http = httpClient ?? http.Client();

  /// **切一段 PCM** ⇒ ⇒ 返回语音区间（空表 ⇒ ⇒ 「这一段没人说话」）。
  @override
  Future<List<CompanionSegment>> detect(Uint8List pcm) async {
    final p = port();
    if (p <= 0) {
      throw const CompanionVadException('端脑面端口未知（大脑还没起来）');
    }
    if (pcm.isEmpty) return const [];

    final wav = AsrEngine.pcmToWav(pcm);
    final head = <int>[
      ...('--$boundary\r\n').codeUnits,
      ...('Content-Disposition: form-data; name="file"; filename="utterance.wav"\r\n')
          .codeUnits,
      ...('Content-Type: audio/wav\r\n\r\n').codeUnits,
    ];
    final tail = <int>[...('\r\n--$boundary\r\n').codeUnits];
    final m = model;
    if (m != null && m.isNotEmpty) {
      tail.addAll(
        ('Content-Disposition: form-data; name="model"\r\n\r\n').codeUnits,
      );
      tail.addAll(('$m\r\n').codeUnits);
    }
    tail.addAll(('--$boundary--\r\n').codeUnits);

    final request = http.Request(
      'POST',
      Uri.parse('http://127.0.0.1:$p/v1/audio/vad'),
    )
      ..headers.addAll(AsrEngine.doorHeaders())
      ..headers['Content-Type'] = 'multipart/form-data; boundary=$boundary'
      ..bodyBytes = <int>[...head, ...wav, ...tail];

    final http.Response response;
    try {
      // ⚠️ **必须走注入的那个客户端** ⇒ ⇒ 单测的假客户端才拦得住它
      // ⇒ ⇒ （`request.send()` 会**自带**一个新客户端 ⇒ ⇒ 注入的缝是死的
      // ⇒ ⇒ ⇒ 判据会「绿着测一个不存在的东西」）。
      response = await http.Response.fromStream(await _http.send(request));
    } catch (e) {
      throw CompanionVadException('VAD 那张面打不通：$e');
    }
    if (response.statusCode != 200) {
      throw CompanionVadException(
        'VAD 那张面回了 ${response.statusCode}：${response.body}',
      );
    }
    try {
      final data = json.decode(response.body) as Map<String, dynamic>;
      final segs = (data['segments'] as List?) ?? const [];
      return segs.map((s) {
        final m2 = s as Map<String, dynamic>;
        return CompanionSegment(
          (m2['start'] as num).toDouble(),
          (m2['end'] as num).toDouble(),
        );
      }).toList();
    } catch (e) {
      throw CompanionVadException('VAD 回包解不开：$e');
    }
  }
}

/// **一次端点** —— 「这一句说完了」＋ 裁出来的那一句（裸 PCM）。
class CompanionEndpoint {
  /// **裁出来的那一句**（裸 PCM，16 kHz／单声道／16 bit）。
  final Uint8List pcm;

  /// 这一句在整段录音里的**起点**（秒）。
  final double startSec;

  /// 这一句的**终点**（秒）。
  final double endSec;

  const CompanionEndpoint({
    required this.pcm,
    required this.startSec,
    required this.endSec,
  });

  double get durationSec => endSec - startSec;
}

/// **端点判定状态机**（纯）—— 喂 PCM ⇒ ⇒ 问 VAD ⇒ ⇒ 判「这一句说完了」
/// ⇒ ⇒ 裁出那一句。
///
/// ## 它怎么判
///
/// ❶ **窗口**：只把**最近 `windowMs`** 那几秒送去问 VAD ⇒ ⇒ 不必把整段
///   录音反复上传（省流量 ＋ 省算力）。
/// ❷ **端点**：VAD 报的**最后一段**的终点，距**此刻**已经静默了
///   `hangoverMs` ⇒ ⇒ 「这一句说完了」⇒ ⇒ 那一段的终点就是**切口**。
/// ❸ **太短不算一句**：咳嗽／碰麦 ⇒ ⇒ 那一段不到 `minSpeechMs` ⇒ ⇒ 不切。
///
/// ⚠️ **为什么它是纯的**：时钟、VAD 客户端、采样率**都从缝里进来**
/// ⇒ ⇒ 单测能**确定性地**把它走完（不用真麦克风、不用真等时间）。
class CompanionEndpointWatcher {
  /// **问 VAD 的那一份**（产品实现或假的 ⇒ ⇒ 判据用后者）。
  final CompanionVadProbe probe;

  final int sampleRate;
  final int windowMs;
  final int pollIntervalMs;
  final int hangoverMs;
  final int minSpeechMs;

  /// **时钟（毫秒）** —— 可注入 ⇒ ⇒ 单测不用真等。
  final int Function() clockMs;

  /// **这一句攒下来的 PCM**（裸字节）。
  final List<int> _utterance = <int>[];

  /// **送去问 VAD 的窗口**（裸字节）。
  final List<int> _window = <int>[];

  /// 这一句的起点（**绝对样本号**）。
  int _utteranceStartSample = 0;

  /// 窗口的起点（**绝对样本号**）。
  int _windowStartSample = 0;

  /// 一共推进来多少样本。
  int _totalSamples = 0;

  /// 上一次问 VAD 的时刻。
  int _lastPollMs = 0;

  /// **上一轮问的结果里「有人在说」没**。
  bool _hasSpeech = false;

  /// **问过 VAD 几次**（诊断用）—— ⇒ ⇒ 真机读数靠它判断「事件流到底通没通」
  /// ⇒ ⇒ （零次 ⇒ ⇒ 一个字节都没进来；很多次 ⇒ ⇒ 事件流通了）。
  int polls = 0;

  CompanionEndpointWatcher({
    required this.probe,
    this.sampleRate = 16000,
    this.windowMs = 4000,
    this.pollIntervalMs = 400,
    this.hangoverMs = 700,
    this.minSpeechMs = 300,
    int Function()? clockMs,
  }) : clockMs = clockMs ?? (() => DateTime.now().millisecondsSinceEpoch);

  /// **VAD 说「这一段里有人在说」**（上一轮问的结果）。
  bool get hasSpeech => _hasSpeech;

  /// **这一句攒了多久**（毫秒）—— 界面上「说到哪儿了」那一格。
  int get utteranceMs =>
      ((_totalSamples - _utteranceStartSample) * 1000) ~/ sampleRate;

  /// **喂一块 PCM**（16 kHz／单声道／16 bit）。
  void onChunk(Uint8List pcm) {
    if (pcm.isEmpty) return;
    final samples = pcm.length ~/ 2;
    _utterance.addAll(pcm);
    _window.addAll(pcm);
    _totalSamples += samples;
    final maxWindowSamples = (windowMs * sampleRate) ~/ 1000;
    var windowSamples = _window.length ~/ 2;
    if (windowSamples > maxWindowSamples) {
      final dropSamples = windowSamples - maxWindowSamples;
      _window.removeRange(0, dropSamples * 2);
      _windowStartSample += dropSamples;
    }
  }

  /// **该不该问一次 VAD**（按 poll 间隔）—— 不许每个块都问（那是白烧算力）。
  bool get dueForPoll => (clockMs() - _lastPollMs) >= pollIntervalMs;

  /// **问一次 VAD** ⇒ ⇒ 有端点就返回那一句（没有 ⇒ null）。
  Future<CompanionEndpoint?> poll() async {
    _lastPollMs = clockMs();
    polls++;
    if (_utterance.isEmpty || _window.isEmpty) return null;
    final segments = await probe.detect(Uint8List.fromList(_window));
    _hasSpeech = segments.isNotEmpty;
    if (segments.isEmpty) return null;
    final last = segments.last;
    if (last.duration * 1000 < minSpeechMs) return null;
    final absEnd = _windowStartSample + (last.end * sampleRate).round();
    // ⚠️ **这一段是「上一句」的残留** ⇒ ⇒ 不许拿它当新的一句。
    if (absEnd <= _utteranceStartSample) return null;
    // ⚠️ **还在说** ⇒ ⇒ 语音段几乎顶到窗口末尾 ⇒ ⇒ 不切。
    final hangoverSamples = (hangoverMs * sampleRate) ~/ 1000;
    if (absEnd > _totalSamples - hangoverSamples) return null;
    final endSample = absEnd - _utteranceStartSample;
    final cutBytes = endSample * 2;
    final bytes = _utterance.length >= cutBytes
        ? _utterance.sublist(0, cutBytes)
        : List<int>.from(_utterance);
    final startSec = _utteranceStartSample / sampleRate;
    final endSec = absEnd / sampleRate;
    _utterance.clear();
    _utteranceStartSample = _totalSamples;
    _window.clear();
    _windowStartSample = _totalSamples;
    return CompanionEndpoint(
      pcm: Uint8List.fromList(bytes),
      startSec: startSec,
      endSec: endSec,
    );
  }
}