/// **本机模型评估（端脑档）** —— 评估**这台设备上真的跑得起来的模型**。
///
/// ## 为什么不是「扫本地目录 ＋ MNN 引擎」那一套（2026-12-06 这一刀）
///
/// 以前那个评估器（services/mnn/mnn_runtime.dart 里的 MnnModelEvaluator）
/// 在真机上**永远返回「本机还没有可评估的模型」** ⇒ ⇒ 用户点「本机模型评估」
/// 什么都不会发生。病根是**三处**（每一处单独都够致命）：
///
/// ❶ **盘上布局对不上**。端脑把模型放在
/// {files}/models/{engine}/{model}（真机读数：
/// /data/user/0/com.ibloc.shadow/files/models/tts/voxcpm-0.5b）⇒ ⇒ 而旧
/// 评估器把 {files}/models 的**一级子目录**当成「模型」⇒ ⇒ 它看到的是
/// llm/、tts/、asr/ 这些**引擎目录**⇒ ⇒ 一枚模型都列不出来。
///
/// ❷ **格式判据对不上**。旧评估器只认 **MNN 格式**（config.json ＋
/// llm.mnn）⇒ ⇒ 端脑下载的是 **safetensors / onnx / mpk** ⇒ ⇒ 就算
/// 扫到目录也过不了它那一关。
///
/// ❸ **引擎对不上**。App 的真实推理栈是**端脑（neuron）**：candle / ort /
/// mistralrs ⇒ ⇒ 而旧评估器测的是 **MNN-LLM**（libllm.so）⇒ ⇒ 即便
/// 前两关过了，测出来的也不是「本机跑这个模型有多快」。
///
/// ⇒ ⇒ 所以这一档**不再自己猜盘上布局、不再自己猜格式、不再挑引擎**：
/// **盘上有什么，问端脑**（目录面是端脑自报的部署真相）⇒ ⇒ **能不能跑、
/// 多快，走端脑真发一次**（同 ASR / TTS 那两条腿的形状）⇒ ⇒ 失败照实。
///
/// ## 产出的东西
///
/// 一份 shadow.device-model-profile/1 画像（schema 见
/// docs/superpowers/architecture/device-model-profile.schema.json）⇒ ⇒
/// scripts/recommend-model.mjs 拿它出「这台设备该用哪枚模型」。
///
/// ⚠️ **画像里只有速度与体积，没有质量分** ⇒ ⇒ 推荐说的是「快」，不是
/// 「好」。界面与报告都要说清这一句。
library;

import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:path/path.dart' as p;

import '../output_judge.dart';
import '../telencephalon/telencephalon_client.dart';
import 'device_info.dart';

/// 「这一档跑不起来」—— 端脑没起来 / 端口未知。
class DeviceBenchmarkUnavailable implements Exception {
  DeviceBenchmarkUnavailable(this.reason);

  final String reason;

  @override
  String toString() => reason;
}

/// 一枚模型的一档（backend）跑出来的结果。
///
/// ⚠️ **失败也是一条结果**（ok=false ＋ 原话）—— 不是「跳过」。
/// 「这一条腿在这台机器上跑不起来」正是画像里最值钱的那一格。
class BenchRun {
  BenchRun({
    required this.backend,
    required this.ok,
    this.decodeTokPerS,
    this.generatedChars,
    this.generatedTokens,
    this.elapsedMs,
    this.error,
    this.detail,
  });

  /// 引擎档 —— **端脑自报的那一档**（candle / ort / mistralrs…）。
  final String backend;

  final bool ok;

  /// 解码速度（token/秒）—— 只在**引擎自己报了 token 数**时才有。
  ///
  /// ⚠️ **没有 usage 就没有这个数**（不许拿「字符数 ÷ 4」编一个出来：
  /// 那是一个**看起来像样但不是真的**速度 —— 这正是旧评估器的老毛病）。
  final double? decodeTokPerS;

  /// 引擎真的产出的字符数。
  final int? generatedChars;

  /// 引擎自报的输出 token 数。
  final int? generatedTokens;

  /// 这一档跑了多久（毫秒）。
  final double? elapsedMs;

  /// 失败原话（端脑/引擎说的那句，不许包成笼统失败）。
  final String? error;

  /// 补充说明（跑成了什么：回复几个字、向量几维、音频几字节…）。
  final String? detail;

  Map<String, dynamic> toJson() => <String, dynamic>{
        'backend': backend,
        'ok': ok,
        if (decodeTokPerS != null) 'decode_tok_per_s': decodeTokPerS,
        if (generatedChars != null) 'generated_chars': generatedChars,
        if (generatedTokens != null) 'generated_tokens': generatedTokens,
        if (elapsedMs != null) 'elapsed_ms': elapsedMs,
        if (error != null) 'error': error,
        if (detail != null) 'detail': detail,
      };
}

/// **端脑档**评估器。
///
/// ⚠️ **依赖全部注入**（端口 / 门钥匙 / 目录来源 / http 客户端）⇒ ⇒ 单测
/// 不需要设备，也不需要真脑。
class DeviceBenchmarkRunner {
  DeviceBenchmarkRunner({
    http.Client? httpClient,
    required this.neuronPort,
    required this.doorHeaders,
    required this.catalogLoader,
    this.maxNewTokens = 48,
    this.prompt = '请用至少二十个字介绍你自己。',
    this.onProgress,
    this.deviceInfoLoader,
  }) : _http = httpClient ?? http.Client();

  final http.Client _http;

  /// **neuron 面端口**（现读 ⇒ 大脑重启换端口自动跟）。
  final int? Function() neuronPort;

  /// **门钥匙**（现读 ⇒ 大脑重启换钥匙自动跟）。
  final Map<String, String> Function() doorHeaders;

  /// **盘上有什么**（端脑目录面 —— 部署真相由端脑自报）。
  final Future<List<NeuronCatalogEntry>> Function() catalogLoader;

  /// 计时那一轮要几个 token（够测速度，又不至于跑太久）。
  final int maxNewTokens;

  /// 计时用的提示词。
  ///
  /// ⚠️ **要够长**：输出太短（< 8 字）时 OutputJudge.judge 会判「短得没法
  /// 测」⇒ ⇒ 那会把「模型跑通了」误报成「跑失败」。
  final String prompt;

  /// 进度回调（当前在评估哪一枚）—— 界面用它显示「正在跑 …」。
  final void Function(String modelId)? onProgress;

  /// **设备信息**（画像里 device 那一格）—— 注入点（单测不跑 getprop）。
  ///
  /// ⚠️ **默认那一档会起一个真进程**（getprop）⇒ ⇒ 真机上秒回 ⇒ ⇒ 但在
  /// 单测的假时钟里它**永不完成** ⇒ ⇒ 评估会卡在最后一步（界面一直显示
  /// 「评估中…」）⇒ ⇒ 所以它必须**可注入**。
  final Future<Map<String, dynamic>> Function()? deviceInfoLoader;

  /// neuron 面（本地模型那套 /v1/*）的基址。
  String get _neuronBase => 'http://127.0.0.1:${neuronPort() ?? 0}';

  /// 跑一整轮，产出画像。
  Future<Map<String, dynamic>> buildProfile() async {
    final port = neuronPort() ?? 0;
    if (port <= 0) {
      throw DeviceBenchmarkUnavailable('端脑没起来（neuron 面端口未知）');
    }

    final catalog = await catalogLoader();
    // ⚠️ **只测盘上真有的** —— 目录里有、还没下载的那几枚不在这张纸上。
    final onDisk = catalog.where((NeuronCatalogEntry e) => e.isOnDisk).toList();

    final backends = <String, dynamic>{};
    final models = <Map<String, dynamic>>[];

    for (final entry in onDisk) {
      onProgress?.call(entry.id);
      final run = await _runOne(entry);
      backends.putIfAbsent(
        run.backend,
        () => <String, dynamic>{
          'available': run.ok,
          if (!run.ok && run.error != null) 'detail': run.error,
        },
      );
      models.add(<String, dynamic>{
        'id': entry.id,
        'format': formatOf(entry),
        'size_mb': (entry.sizeBytes ?? 0) / (1024.0 * 1024.0),
        'engine': entry.engine,
        'runs': <Map<String, dynamic>>[run.toJson()],
      });
    }

    return <String, dynamic>{
      'schema': 'shadow.device-model-profile/1',
      'captured_at': DateTime.now().toUtc().toIso8601String(),
      // ⚠️ **设备信息不许拖住结果** —— getprop 读不到就留占位（一份设备字段
      // 是 unknown 的画像仍然可用，一份缺 device 的画像不可用）。
      'device': await _deviceInfo(),
      'backends': backends,
      'models': models,
    };
  }

  /// 读设备信息（带超时兜底）。
  Future<Map<String, dynamic>> _deviceInfo() async {
    final loader = deviceInfoLoader ?? deviceInfo;
    try {
      return await loader().timeout(const Duration(seconds: 3));
    } catch (_) {
      return <String, dynamic>{
        'id': 'unknown',
        'model': 'unknown',
        'soc': 'unknown',
        'abi': 'unknown',
      };
    }
  }

  /// 这一枚模型该记成什么格式。
  ///
  /// ⚠️ **按盘上文件判**（端脑目录回包没有格式字段）⇒ ⇒ 判不出来就写
  /// unknown —— **不许猜**（猜错的那一格会被推荐脚本当成事实）。
  static String formatOf(NeuronCatalogEntry entry) {
    final path = entry.path;
    if (path == null || path.isEmpty) return 'unknown';
    try {
      final dir = Directory(path);
      if (!dir.existsSync()) return 'unknown';
      final names = <String>[];
      for (final entity in dir.listSync()) {
        if (entity is File) {
          names.add(p.basename(entity.path).toLowerCase());
        } else if (entity is Directory) {
          // 一层就够（权重分片通常在这一层）。
          try {
            for (final sub in entity.listSync()) {
              if (sub is File) names.add(p.basename(sub.path).toLowerCase());
            }
          } catch (_) {
            // 读不到就当没有。
          }
        }
      }
      if (names.any((String n) => n.endsWith('.safetensors'))) return 'safetensors';
      if (names.any((String n) => n.endsWith('.onnx'))) return 'onnx';
      if (names.any((String n) => n.endsWith('.mpk'))) return 'mpk';
      if (names.any((String n) => n.endsWith('.gguf'))) return 'gguf';
      if (names.any((String n) => n.endsWith('.mnn'))) return 'mnn';
    } catch (_) {
      // 读不到盘 ⇒ unknown（不猜）。
    }
    return 'unknown';
  }

  /// 一枚模型跑一档。
  Future<BenchRun> _runOne(NeuronCatalogEntry entry) async {
    final backend = entry.engineImpl.isEmpty ? entry.engine : entry.engineImpl;
    switch (entry.engine) {
      case 'llm':
        return _runLlm(entry, backend);
      case 'tts':
        return _runTts(entry, backend);
      case 'asr':
        return _runAsr(entry, backend);
      case 'embedding':
        return _runEmbedding(entry, backend);
      case 'rerank':
        return _runRerank(entry, backend);
      default:
        return BenchRun(
          backend: backend,
          ok: false,
          error: '这一族（${entry.engine}）还没接上评估',
        );
    }
  }

  /// **LLM**：先跑一次不计时的（把「加载权重」挪出计时窗口），再计时一轮。
  ///
  /// ⚠️ **速度只用引擎自报的 token 数**（usage.completion_tokens）
  /// ⇒ ⇒ 没有 usage 就没有速度（不许拿字符数除四编一个）。
  Future<BenchRun> _runLlm(NeuronCatalogEntry entry, String backend) async {
    final body = jsonEncode(<String, dynamic>{
      'model': entry.modelId,
      'messages': <Map<String, String>>[
        <String, String>{'role': 'user', 'content': prompt},
      ],
      'max_tokens': maxNewTokens,
      'stream': false,
    });

    // 预热：不计时（失败也不当失败 —— 计时那一轮会把真因说出来）。
    await _postJson('/v1/chat/completions', body);

    final sw = Stopwatch()..start();
    final reply = await _postJson('/v1/chat/completions', body);
    sw.stop();
    final elapsedMs = sw.elapsedMicroseconds / 1000.0;

    if (!reply.ok) {
      return BenchRun(
        backend: backend,
        ok: false,
        elapsedMs: elapsedMs,
        error: reply.error,
      );
    }

    final text = reply.text ?? '';
    // ⚠️ **「出了字」不等于「出了人话」** —— 乱码照样能折出 token 数 ⇒ ⇒
    // 照样能报出一个像模像样的速度 ⇒ ⇒ 按文本判，不按秒表判。
    final verdict = OutputJudge.judge(text);
    if (!verdict.ok) {
      return BenchRun(
        backend: backend,
        ok: false,
        elapsedMs: elapsedMs,
        generatedChars: text.length,
        error: verdict.reason,
      );
    }

    final tokens = reply.completionTokens;
    final elapsedSec = sw.elapsedMicroseconds / 1e6;
    final decode = (tokens != null && tokens > 0 && elapsedSec > 0)
        ? tokens / elapsedSec
        : null;

    return BenchRun(
      backend: backend,
      ok: true,
      decodeTokPerS: decode,
      generatedChars: text.length,
      generatedTokens: tokens,
      elapsedMs: elapsedMs,
      detail: tokens == null
          ? '端脑没报 token 数 ⇒ 这一档不记速度'
          : '输出 $tokens token',
    );
  }

  /// **TTS**：合成一次 ⇒ 记音频字节数与耗时。
  Future<BenchRun> _runTts(NeuronCatalogEntry entry, String backend) async {
    final reply = await _postBytes(
      '/v1/audio/speech',
      jsonEncode(<String, dynamic>{
        'model': entry.modelId,
        'input': '你好，这是一次本机语音合成的测速。',
      }),
    );
    if (!reply.ok) {
      return BenchRun(backend: backend, ok: false, error: reply.error);
    }
    return BenchRun(
      backend: backend,
      ok: true,
      elapsedMs: reply.elapsedMs,
      detail: '合成出 ${reply.bodyBytes} 字节音频',
    );
  }

  /// **ASR**：喂一段静音 ⇒ 只证「引擎能加载并跑通前向」（不证识别质量）。
  Future<BenchRun> _runAsr(NeuronCatalogEntry entry, String backend) async {
    final sw = Stopwatch()..start();
    final reply = await _postMultipart(
      '/v1/audio/transcriptions',
      field: 'file',
      filename: 'silence.wav',
      bytes: silenceWav(),
    );
    sw.stop();
    if (!reply.ok) {
      return BenchRun(
        backend: backend,
        ok: false,
        elapsedMs: sw.elapsedMicroseconds / 1000.0,
        error: reply.error,
      );
    }
    return BenchRun(
      backend: backend,
      ok: true,
      elapsedMs: sw.elapsedMicroseconds / 1000.0,
      detail: '引擎能加载并跑通前向（静音输入，只证能跑）',
    );
  }

  /// **Embedding**：向量化一句 ⇒ 记维度与耗时。
  Future<BenchRun> _runEmbedding(NeuronCatalogEntry entry, String backend) async {
    final reply = await _postJson(
      '/v1/embeddings',
      jsonEncode(<String, dynamic>{
        'model': entry.modelId,
        'input': <String>['测试'],
      }),
    );
    if (!reply.ok) {
      return BenchRun(backend: backend, ok: false, error: reply.error);
    }
    final data = reply.json?['data'];
    final first = data is List && data.isNotEmpty ? data.first : null;
    final embedding = first is Map<String, dynamic> ? first['embedding'] : null;
    final realDim = embedding is List ? embedding.length : (data is List ? data.length : 0);
    return BenchRun(
      backend: backend,
      ok: true,
      elapsedMs: reply.elapsedMs,
      detail: '向量 $realDim 维',
    );
  }

  /// **Rerank**：给候选打分 ⇒ 记命中数与耗时。
  Future<BenchRun> _runRerank(NeuronCatalogEntry entry, String backend) async {
    final reply = await _postJson(
      '/v1/rerank',
      jsonEncode(<String, dynamic>{
        'model': entry.modelId,
        'query': '车',
        'documents': <String>['一辆小轿车', '一个苹果'],
      }),
    );
    if (!reply.ok) {
      return BenchRun(backend: backend, ok: false, error: reply.error);
    }
    final data = reply.json?['data'];
    final hits = data is List ? data.length : 0;
    return BenchRun(
      backend: backend,
      ok: true,
      elapsedMs: reply.elapsedMs,
      detail: '给 $hits 条候选打了分',
    );
  }

  /// 发一个 JSON 请求（并计时）。
  Future<_Reply> _postJson(String path, String body) => _post(path, body);

  /// 发一个「回包不是 JSON」的请求（TTS 那一族）。
  Future<_Reply> _postBytes(String path, String body) => _post(path, body);

  Future<_Reply> _post(String path, String body) async {
    final sw = Stopwatch()..start();
    try {
      final resp = await _http
          .post(
            Uri.parse(_neuronBase + path),
            headers: <String, String>{
              'Content-Type': 'application/json',
              ...doorHeaders(),
            },
            body: body,
          )
          .timeout(const Duration(minutes: 5));
      sw.stop();
      return _Reply.from(resp, sw.elapsedMicroseconds / 1000.0);
    } catch (e) {
      sw.stop();
      return _Reply.failed('$e', sw.elapsedMicroseconds / 1000.0);
    }
  }

  /// 发一个 multipart 请求（ASR 那一族）。
  ///
  /// ⚠️ **自己拼 body，不用 http.MultipartRequest** —— 那一条走的是
  /// `send()`（不是 `BaseRequest`）⇒ ⇒ 单测的假客户端拦不住它 ⇒ ⇒
  /// 「ASR 那一族有没有真的发出去」那一格在测试里**恒真** ⇒ ⇒ 判据承重
  /// 不起来。拼 body 之后它就是一个普通 `http.Request` ⇒ ⇒ 拦得住。
  Future<_Reply> _postMultipart(
    String path, {
    required String field,
    required String filename,
    required List<int> bytes,
  }) async {
    final sw = Stopwatch()..start();
    try {
      const boundary = '----shadowbenchboundary';
      final head = <int>[];
      void writeText(String s) {
        head.addAll(s.codeUnits);
      }

      writeText('--$boundary\r\n');
      writeText('Content-Disposition: form-data; name="$field"; filename="$filename"\r\n');
      writeText('Content-Type: audio/wav\r\n\r\n');
      final tail = <int>[];
      tail.addAll(('\r\n--$boundary--\r\n').codeUnits);

      final body = <int>[
        ...head,
        ...bytes,
        ...tail,
      ];
      final request = http.Request('POST', Uri.parse(_neuronBase + path))
        ..headers.addAll(doorHeaders())
        ..headers['Content-Type'] =
            'multipart/form-data; boundary=$boundary'
        ..bodyBytes = body;
      final streamed = await _http
          .send(request)
          .timeout(const Duration(minutes: 5));
      final resp = await http.Response.fromStream(streamed);
      sw.stop();
      return _Reply.from(resp, sw.elapsedMicroseconds / 1000.0);
    } catch (e) {
      sw.stop();
      return _Reply.failed('$e', sw.elapsedMicroseconds / 1000.0);
    }
  }

  /// 一秒静音（16 kHz、单声道、16 bit）—— 只为让引擎跑通前向。
  static List<int> silenceWav() {
    const sampleRate = 16000;
    const samples = sampleRate;
    final bytes = <int>[];
    void writeString(String s) {
      for (final c in s.codeUnits) {
        bytes.add(c & 0xff);
        bytes.add((c >> 8) & 0xff);
      }
    }

    void writeU32(int v) {
      bytes.add(v & 0xff);
      bytes.add((v >> 8) & 0xff);
      bytes.add((v >> 16) & 0xff);
      bytes.add((v >> 24) & 0xff);
    }

    writeString('RIFF');
    writeU32(36 + samples * 2);
    writeString('WAVE');
    writeString('fmt ');
    writeU32(16);
    bytes..add(1)..add(0); // PCM
    bytes..add(1)..add(0); // 单声道
    writeU32(sampleRate);
    writeU32(sampleRate * 2);
    bytes..add(2)..add(0); // 块对齐
    bytes..add(16)..add(0); // 位深
    writeString('data');
    writeU32(samples * 2);
    bytes.addAll(List<int>.filled(samples * 2, 0));
    return bytes;
  }
}


/// **把多档画像合成一份**（端脑档 ＋ MNN 档）。
///
/// ⚠️ **同一枚模型出现在两档里 ⇒ 合并它那一行**（runs 拼起来），不生成两行
/// —— 推荐脚本按 id 看模型，重复行会变成「同一枚模型推荐两次」。
Map<String, dynamic> mergeDeviceProfiles(List<Map<String, dynamic>> profiles) {
  final device = <String, dynamic>{};
  final backends = <String, dynamic>{};
  final models = <Map<String, dynamic>>[];

  for (final profile in profiles) {
    final d = profile['device'];
    if (d is Map<String, dynamic>) {
      for (final entry in d.entries) {
        device.putIfAbsent(entry.key, () => entry.value);
      }
    }
    final b = profile['backends'];
    if (b is Map<String, dynamic>) {
      for (final entry in b.entries) {
        final existing = backends[entry.key];
        if (existing is Map<String, dynamic> &&
            entry.value is Map<String, dynamic>) {
          // 已有那一档成功过 ⇒ 就算成功（失败不许盖掉成功）。
          if (existing['available'] == true) continue;
        }
        backends[entry.key] = entry.value;
      }
    }
    final list = profile['models'];
    if (list is List) {
      for (final raw in list) {
        if (raw is! Map<String, dynamic>) continue;
        final id = raw['id'];
        final same = models.where(
          (Map<String, dynamic> m) => m['id'] == id,
        );
        if (same.isEmpty) {
          models.add(raw);
        } else {
          final target = same.first;
          final runs = target['runs'];
          final extra = raw['runs'];
          if (runs is List && extra is List) runs.addAll(extra);
        }
      }
    }
  }

  return <String, dynamic>{
    'schema': 'shadow.device-model-profile/1',
    'captured_at': DateTime.now().toUtc().toIso8601String(),
    'device': device,
    'backends': backends,
    'models': models,
  };
}

/// 一次 HTTP 回包（解析过的）。
class _Reply {
  _Reply({
    required this.status,
    required this.raw,
    required this.elapsedMs,
    this.json,
    this.bodyBytes = 0,
    this.error,
  });

  factory _Reply.from(http.Response resp, double elapsedMs) {
    final ok = resp.statusCode >= 200 && resp.statusCode < 300;
    // ⚠️ **按字节自己解 utf8**，不用 resp.body ——
    // http 的 Response.body 会**按 content-type 头**挑编码 ⇒ ⇒ 没有
    // content-type 的回包会被它当 base64 解 ⇒ ⇒ 一段正常的 JSON 会变成
    // 「Invalid argument (string): Contains invalid characters.」⇒ ⇒
    // **成功长得像失败**（这一族最贵的那种假红）。自己解 ⇒ ⇒ 头缺不缺
    // 都一样。
    final text = utf8.decode(resp.bodyBytes, allowMalformed: true);
    Map<String, dynamic>? json;
    try {
      final decoded = jsonDecode(text);
      if (decoded is Map<String, dynamic>) json = decoded;
    } catch (_) {
      // 不是 JSON（TTS 那一族回的是音频字节）—— 不算错。
    }
    if (!ok) {
      return _Reply(
        status: resp.statusCode,
        raw: text,
        elapsedMs: elapsedMs,
        json: json,
        bodyBytes: resp.bodyBytes.length,
        error: 'HTTP ${resp.statusCode}：${_shorten(text)}',
      );
    }
    return _Reply(
      status: resp.statusCode,
      raw: text,
      elapsedMs: elapsedMs,
      json: json,
      bodyBytes: resp.bodyBytes.length,
    );
  }

  factory _Reply.failed(String reason, double elapsedMs) => _Reply(
        status: 0,
        raw: reason,
        elapsedMs: elapsedMs,
        error: reason,
      );

  final int status;
  final String raw;
  final double elapsedMs;
  final Map<String, dynamic>? json;
  final int bodyBytes;
  final String? error;

  bool get ok => error == null;

  /// 回包里的回复文本（OpenAI 形状）。
  String? get text {
    final choices = json?['choices'];
    if (choices is! List || choices.isEmpty) return null;
    final first = choices.first;
    if (first is! Map<String, dynamic>) return null;
    final message = first['message'];
    if (message is Map<String, dynamic>) {
      final content = message['content'];
      if (content is String) return content;
    }
    final text = first['text'];
    return text is String ? text : null;
  }

  /// 回包里引擎自报的输出 token 数。
  int? get completionTokens {
    final usage = json?['usage'];
    if (usage is! Map<String, dynamic>) return null;
    final tokens = usage['completion_tokens'];
    return tokens is num ? tokens.toInt() : null;
  }

  static String _shorten(String s) {
    final t = s.trim();
    return t.length <= 300 ? t : '${t.substring(0, 300)}…';
  }
}
