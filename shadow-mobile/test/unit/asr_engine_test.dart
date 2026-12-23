import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/asr_engine.dart';
import 'package:shadow_mobile/services/app_config_service.dart';

/// **语音输入**（大脑 `voice/transcribe` ＝ 能力页那张「语音识别」档说了算）
/// 的判据。
///
/// ⚠️ 这一族钉的是 2026-11-15 真机那条链：
///   ❶ 大脑面**没有** `/api/sessions/{id}/audio` 那条 WS 路由 ⇒ ⇒ 客户端
///      原来那条「实时流」腿在真机上**必然连不上** ⇒ ⇒ 「点语音对话」直接
///      `Failed to connect to audio service` ⇒ ⇒ **对话态根本进不去**；
///   ❷ 大脑**有** `POST /api/encephalon/voice/transcribe`（请求-应答）
///      ⇒ ⇒ 语音输入改走这一面 ⇒ ⇒ 与 TTS 那条腿**完全同形**；
///   ❸ **请求体不带 model** ⇒ ⇒ 大脑按能力页那张表解析（客户端不猜模型）；
///   ❹ 这一面是**写门** ⇒ ⇒ 必须带 admin token（优先用嵌入式大脑那把）。
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late Directory tempDir;
  late File tempFile;
  late List<http.Request> seen;

  MockClient scripted({int status = 200, String body = '', Object? throwOn}) {
    return MockClient((req) async {
      seen.add(req);
      if (throwOn != null) throw throwOn;
      return http.Response(
        body,
        status,
        headers: {'content-type': 'application/json'},
      );
    });
  }

  Uint8List pcm(int n) => Uint8List.fromList(List<int>.filled(n, 7));

  setUp(() async {
    seen = [];
    tempDir = await Directory.systemTemp.createTemp('asr_');
    tempFile = File('${tempDir.path}/app_config.json');
    AppConfigService.configFileOverride = () async => tempFile;
    await AppConfigService().setTtsEngineType(null);
    await AppConfigService().setEncephalonAdminToken('admin-from-config');
    AsrEngine.runtimeAgentPort = () => 40079;
    AsrEngine.runtimeAdminToken = () => 'brain-own-token';
    AsrEngine.clearFailure();
  });

  tearDown(() async {
    AppConfigService.configFileOverride = null;
    AsrEngine.runtimeAgentPort = null;
    AsrEngine.runtimeAdminToken = null;
    AsrEngine.clearFailure();
    if (await tempDir.exists()) {
      await tempDir.delete(recursive: true);
    }
  });

  test('❶ 端口 0（大脑没起来）⇒ 压根不发请求，且说清原因', () async {
    AsrEngine.runtimeAgentPort = () => 0;
    final engine = AsrEngine(httpClient: scripted());

    final result = await engine.transcribe(pcm(160));

    expect(seen, isEmpty);
    expect(result.ok, isFalse);
    expect(result.reason, contains('大脑没起来'));
    expect(AsrEngine.lastFailure, isNotNull);
  });

  test('❷ 200 回文本 ⇒ ok，且恰好转写一次', () async {
    final engine = AsrEngine(
      httpClient: scripted(body: jsonEncode({'text': '你好'})),
    );

    final result = await engine.transcribe(pcm(320));

    expect(result.ok, isTrue);
    expect(result.text, '你好');
    expect(seen, hasLength(1));
  });

  test('❸ 请求体**不带 model**（客户端不猜模型 ⇒ 能力页那张表说了算）', () async {
    final engine = AsrEngine(
      httpClient: scripted(body: jsonEncode({'text': '嗨'})),
    );

    await engine.transcribe(pcm(160));

    final payload = jsonDecode(seen.single.body) as Map<String, dynamic>;
    expect(payload.containsKey('model'), isFalse);
    expect(payload['audio'], isA<String>());
  });

  test('❹ 带叶区 ⇒ body 有 lobe（叶区级那一档覆盖才生效）', () async {
    final engine = AsrEngine(
      httpClient: scripted(body: jsonEncode({'text': '嗨'})),
    );

    await engine.transcribe(pcm(160), lobe: 'temporal');

    final payload = jsonDecode(seen.single.body) as Map<String, dynamic>;
    expect(payload['lobe'], 'temporal');
  });

  test('❺ 钩子那把 admin token（嵌入式大脑自己的）**优先于**配置里那把', () async {
    final engine = AsrEngine(
      httpClient: scripted(body: jsonEncode({'text': '嗨'})),
    );

    await engine.transcribe(pcm(160));

    expect(seen.single.headers['X-Admin-Token'], 'brain-own-token');
  });

  test('❻ 401 ⇒ 失败且**留痕**（不许静默）', () async {
    final engine = AsrEngine(
      httpClient: scripted(status: 401, body: '{"error":"door_closed"}'),
    );

    final result = await engine.transcribe(pcm(160));

    expect(result.ok, isFalse);
    expect(result.reason, contains('401'));
    expect(AsrEngine.lastFailure, isNotNull);
    expect(AsrEngine.lastFailure, contains('401'));
  });

  test('❼ 200 但**空文本** ⇒ 不许当成「听清了」', () async {
    final engine = AsrEngine(
      httpClient: scripted(body: jsonEncode({'text': '   '})),
    );

    final result = await engine.transcribe(pcm(160));

    expect(result.ok, isFalse);
    expect(result.reason, isNotNull);
  });

  test('❽ 连不上 ⇒ 失败且留痕', () async {
    final engine = AsrEngine(
      httpClient: scripted(throwOn: Exception('boom')),
    );

    final result = await engine.transcribe(pcm(160));

    expect(result.ok, isFalse);
    expect(AsrEngine.lastFailure, isNotNull);
  });

  test('❾ 空 PCM ⇒ 失败（没录到声音）', () async {
    final engine = AsrEngine(
      httpClient: scripted(body: jsonEncode({'text': '嗨'})),
    );

    final result = await engine.transcribe(Uint8List(0));

    expect(result.ok, isFalse);
    expect(seen, isEmpty);
  });

  test('❿ PCM → WAV：头逐字对（RIFF/WAVE/fmt /data）＋ 长度对', () {
    final data = Uint8List.fromList(
      List<int>.generate(320, (i) => i % 256),
    );

    final wav = AsrEngine.pcmToWav(data);

    expect(String.fromCharCodes(wav.sublist(0, 4)), 'RIFF');
    expect(String.fromCharCodes(wav.sublist(8, 12)), 'WAVE');
    expect(String.fromCharCodes(wav.sublist(12, 16)), 'fmt ');
    expect(String.fromCharCodes(wav.sublist(36, 40)), 'data');
    expect(wav.length, 44 + 320);

    final bd = ByteData.sublistView(wav);
    expect(bd.getUint32(4, Endian.little), 36 + 320); // riff chunk size
    expect(bd.getUint16(20, Endian.little), 1); // PCM
    expect(bd.getUint16(22, Endian.little), 1); // 单声道
    expect(bd.getUint32(24, Endian.little), 16000); // 采样率
    expect(bd.getUint32(28, Endian.little), 32000); // byte rate
    expect(bd.getUint16(32, Endian.little), 2); // block align
    expect(bd.getUint16(34, Endian.little), 16); // 位深
    expect(bd.getUint32(40, Endian.little), 320); // data 长度
  });

  test('⓫ reportFailure ⇒ 失败进**全局失败流**（界面听得见，不许静默）', () async {
    AsrEngine.clearFailure();

    // ⚠️ 订阅**先**挂上（广播流：没人听的时候 add ⇒ ⇒ 事件直接被丢掉）。
    final emitted =
        expectLater(AsrEngine.failures, emits(contains('没录到声音')));

    // ⚠️ 这一条是「**录音那一段**没交出音频」时走的出口 ⇒ ⇒ 必须和转写
    // 失败**同一个出口** ⇒ ⇒ 界面只有一块横幅、也只听一个流。
    AsrEngine.reportFailure('没录到声音（录音机没交出音频）');

    await emitted;
    expect(AsrEngine.lastFailure, contains('没录到声音'));
  });

  // ── 分因那一刀（2026-11-25）：「没配」与「坏了」不许混成一句 ──────
  //
  // ⚠️ **大脑的真实回包形状**（照抄大脑 src/api/voice.rs）：
  //   · 引擎一个都没注册 ⇒ **503** ＋ "neuron ASR: NoRegisteredModel:
  //     register at least one ASR model"
  //   · 配了但那枚没注册 ⇒ **503** ＋ "neuron ASR (lobe 'temporal'
  //     override -> xxx): ModelNotRegistered: xxx"
  //   · 显式 id 不认识   ⇒ **400** ＋ "neuron ASR: ModelNotRegistered: xxx"
  //   · 引擎跑了但失败   ⇒ **503** ＋ "neuron ASR: <引擎自己的话>"
  // ⇒ ⇒ **状态码分不开前三族** ⇒ ⇒ 判据必须按**字形**判。

  test('⓬ 503 + NoRegisteredModel ⇒ 说「没装语音识别引擎」，**不许**说「大脑转写失败」', () async {
    final engine = AsrEngine(
      httpClient: scripted(
        status: 503,
        body: jsonEncode({
          'error': {
            'code': 5002,
            'message':
                'neuron ASR: NoRegisteredModel: register at least one ASR model',
          },
        }),
      ),
    );

    final result = await engine.transcribe(pcm(160));

    expect(result.ok, isFalse);
    expect(result.reason, contains('还没装语音识别引擎'));
    // ⚠️ **不许**把配置缺口说成大脑故障（那会让用户去查网络/端口/钥匙）。
    expect(result.reason, isNot(contains('大脑转写失败')));
    // ⚠️ **界面不许糊一坨 JSON**（用户逐字：「这个提示太丑了」）⇒ ⇒
    // ⇒ 大脑原话**只进日志**，不进这句人话。
    expect(result.reason, isNot(contains('NoRegisteredModel')));
    expect(result.reason, isNot(contains('{')));
    // ⚠️ **归因要跟得上**（横幅据此决定给不给「去添加模型」的入口）。
    expect(AsrEngine.lastFailureKind, AsrFailureKind.noEngineRegistered);
  });

  test('⓭ 503 + ModelNotRegistered（颞叶那一格指向一枚没注册的）⇒ 说「那枚还没注册」', () async {
    final engine = AsrEngine(
      httpClient: scripted(
        status:  503,
        body: jsonEncode({
          'error': {
            'code': 5003,
            'message':
                "neuron ASR (lobe 'temporal' override -> probe-asr-candle): "
                'ModelNotRegistered: probe-asr-candle',
          },
        }),
      ),
    );

    final result = await engine.transcribe(pcm(160), lobe: 'temporal');

    expect(result.ok, isFalse);
    expect(result.reason, contains('还没注册'));
    expect(result.reason, isNot(contains('大脑转写失败')));
    // ⚠️ **界面那句干净**（原话不许糊在横幅上 ⇒ ⇒ 用户逐字「太丑了」）。
    expect(result.reason, isNot(contains('probe-asr-candle')));
    // ⚠️ **但证据不许丢** ⇒ ⇒ 原话住在 detail 那一格（＋ 日志里逐字留着）。
    expect(AsrEngine.lastFailureDetail, contains('probe-asr-candle'));
  });

  test('⓮ 503 + 引擎自己的话 ⇒ **仍是**「大脑转写失败」（真失败不许被说成没配）', () async {
    final engine = AsrEngine(
      httpClient: scripted(
        status: 503,
        body: jsonEncode({
          'error': {
            'code': 5002,
            'message': 'neuron ASR: whisper decode failed',
          },
        }),
      ),
    );

    final result = await engine.transcribe(pcm(160));

    expect(result.ok, isFalse);
    expect(result.reason, contains('转写失败'));
    expect(result.reason, contains('503'));
    expect(result.reason, isNot(contains('还没注册')));
    // ⚠️ **真失败那一族不许给「去添加模型」的入口**（跳过去帮不上忙
    // ⇒ ⇒ 给了就是**假出口**）。
    expect(AsrEngine.lastFailureKind, AsrFailureKind.failed);
  });

  test('⓯ 400 + ModelNotRegistered ⇒ 仍归「还没注册」（状态码分不开 ⇒ 靠字形）', () async {
    final engine = AsrEngine(
      httpClient: scripted(
        status: 400,
        body: jsonEncode({
          'error': {
            'code': 4004,
            'message': 'neuron ASR: ModelNotRegistered: probe-nonexistent-xyz',
          },
        }),
      ),
    );

    final result = await engine.transcribe(pcm(160));

    expect(result.ok, isFalse);
    expect(result.reason, contains('还没注册'));
    expect(result.reason, isNot(contains('大脑转写失败')));
  });

  // ── 作废那一刀（2026-12-23「语音输入失败误报」刀）──────────────────
  //
  // ⚠️ **这一族钉的是**：启动那一次的失败被写进**进程级静态字段** ⇒ ⇒ 配
  // 置早就做好了，界面还在说「这台大脑还没装语音识别引擎」⇒ ⇒ **误报**。
  // ⇒ ⇒ 作废通路必须同时满足两条：① 配置缺口族**会被**作废；② **真失败
  // 族绝不许**被作废（不许为了让错误消失把真错误一起吞掉）。

  test('⓱ 配置缺口族 ⇒ 配置一改就当场作废（连归因与大脑原话一起清）', () async {
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
      detail: 'neuron ASR: NoRegisteredModel',
    );
    // ⚠️ 订阅**先**挂上（广播流：没人听的时候 add ⇒ ⇒ 事件直接被丢掉）。
    final emitted = expectLater(AsrEngine.invalidations, emits(1));

    final changed = AsrEngine.invalidateConfigGapFailures();
    await emitted;

    expect(changed, isTrue);
    expect(AsrEngine.lastFailure, isNull);
    expect(AsrEngine.lastFailureKind, isNull);
    expect(AsrEngine.lastFailureDetail, isNull);
  });

  test('⓲ 负控：真失败族**不许**被作废（不许把真错误一起吞掉）', () {
    AsrEngine.reportFailure('转写失败（HTTP 500）', kind: AsrFailureKind.failed);

    final changed = AsrEngine.invalidateConfigGapFailures();

    expect(changed, isFalse);
    expect(AsrEngine.lastFailure, contains('HTTP 500'));
    expect(AsrEngine.lastFailureKind, AsrFailureKind.failed);
  });

  test('⓳ 负控：「没录到声音」那一族（无归因）**不许**被作废', () {
    AsrEngine.reportFailure('没录到声音（录音器没交出音频）');

    final changed = AsrEngine.invalidateConfigGapFailures();

    expect(changed, isFalse);
    expect(AsrEngine.lastFailure, contains('没录到声音'));
    expect(AsrEngine.lastFailureKind, isNull);
  });

  test('⓴ 「只作废没装引擎那一句」⇒ 「那枚还没注册」原样留着', () {
    AsrEngine.reportFailure(
      '配的那枚语音识别模型还没注册 —— 换一个能用的',
      kind: AsrFailureKind.modelNotRegistered,
    );

    final changed = AsrEngine.invalidateNoEngineFailure();

    expect(changed, isFalse);
    expect(AsrEngine.lastFailureKind, AsrFailureKind.modelNotRegistered);
  });

  test('⓵ 作废的是「那一次失败」⇒ ⇒ 下一次真失败照样报出来', () {
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎',
      kind: AsrFailureKind.noEngineRegistered,
    );
    expect(AsrEngine.invalidateConfigGapFailures(), isTrue);

    AsrEngine.reportFailure('转写失败（HTTP 500）', kind: AsrFailureKind.failed);

    expect(AsrEngine.lastFailure, contains('HTTP 500'));
    expect(AsrEngine.lastFailureKind, AsrFailureKind.failed);
  });

  test('⓶ 有一枚引擎注册了 ⇒ ⇒ 「没装引擎」那一句当场不算数', () {
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎',
      kind: AsrFailureKind.noEngineRegistered,
    );

    final changed = AsrEngine.invalidateNoEngineFailure();

    expect(changed, isTrue);
    expect(AsrEngine.lastFailure, isNull);
    expect(AsrEngine.lastFailureKind, isNull);
  });

  test('⓰ 纯函数 classifyAsrFailure：三族 ＋ 负控（空体 ⇒ 真失败那一族）', () {
    final noEngine = classifyAsrFailure(
      status: 503,
      body: 'neuron_error: NoRegisteredModel: register at least one ASR model',
    );
    expect(noEngine.kind, AsrFailureKind.noEngineRegistered);
    expect(noEngine.reason, contains('还没装语音识别引擎'));
    // ⚠️ **原话另有一格**（进日志用）⇒ ⇒ 界面那句与证据**分开**。
    expect(noEngine.detail, contains('NoRegisteredModel'));
    expect(noEngine.reason, isNot(contains('NoRegisteredModel')));

    final notRegistered = classifyAsrFailure(
      status: 503,
      body: 'neuron ASR: ModelNotRegistered: xxx',
    );
    expect(notRegistered.kind, AsrFailureKind.modelNotRegistered);

    final real = classifyAsrFailure(status: 500, body: 'boom');
    expect(real.kind, AsrFailureKind.failed);
    expect(real.reason, contains('HTTP 500'));

    // ⚠️ **负控**：空体不许被猜成「没装引擎」（那会凭空造一个原因）。
    final empty = classifyAsrFailure(status: 503, body: '');
    expect(empty.kind, AsrFailureKind.failed);
  });
}
