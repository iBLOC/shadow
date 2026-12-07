import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_ai_toolkit/flutter_ai_toolkit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/ai/brain_llm_provider.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_mobile_service.dart';

/// 大脑（neuron）后端的 [BrainLlmProvider] —— **推理归 neuron 管**这条
/// 契约的判据级测试。
///
/// 验的是**接线形状**，不是模型输出：
/// - 请求走进程内 `infer('/v1/chat/completions')`（不是 Kotlin 本地引擎）；
/// - 请求体是 OpenAI 形状（messages ＋ 图片 data URL）；
/// - 音频附件**不静默丢弃** —— 回一句明说（失败长得像成功的反面）。
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel('com.ibloc.shadow/encephalon_runtime');

  late List<MethodCall> calls;
  late Uint8List lastBody;

  /// 装一个假的 native 推理通道。
  ///
  /// [response] = native 返回的响应体（UTF-8 文本）；
  /// [status] = HTTP 状态码；
  /// [noReply] = native 压根没回（.so 没加载 / 运行时没起）。
  void mockChannel({
    String response = '{"choices":[{"message":{"content":"你好"}}]}',
    int status = 200,
    bool noReply = false,
  }) {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      calls.add(call);
      if (call.method != 'infer') return null;
      if (noReply) return null;
      final args = call.arguments as Map;
      lastBody = Uint8List.fromList(List<int>.from(args['body'] as List));
      return {
        'status': status,
        'body': Uint8List.fromList(utf8.encode(response)),
      };
    });
  }

  setUp(() {
    calls = <MethodCall>[];
    lastBody = Uint8List(0);
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  BrainLlmProvider buildProvider() {
    return BrainLlmProvider(
      service: EncephalonMobileService(),
      failureText: () => '推理失败',
      audioHint: () => '语音转写还没接大脑',
    );
  }

  /// 解出最后一次 infer 请求体（OpenAI 形状）。
  Map<String, dynamic> lastPayload() {
    return jsonDecode(utf8.decode(lastBody)) as Map<String, dynamic>;
  }

  test('请求走进程内 infer ⇒ /v1/chat/completions（不是 Kotlin 本地引擎）',
      () async {
    mockChannel();
    final provider = buildProvider();

    final chunks = await provider
        .sendMessageStream('你好')
        .toList();

    expect(calls.any((c) => c.method == 'infer'), isTrue);
    final inferCall = calls.firstWhere((c) => c.method == 'infer');
    final args = inferCall.arguments as Map;
    expect(args['path'], '/v1/chat/completions');
    expect(chunks.join(), '你好');
  });

  test('请求体是 OpenAI 形状（messages 里带 user 角色）', () async {
    mockChannel();
    final provider = buildProvider();

    await provider.sendMessageStream('讲个笑话').toList();

    final payload = lastPayload();
    final messages = payload['messages'] as List;
    expect(messages, isNotEmpty);
    final last = messages.last as Map;
    expect(last['role'], 'user');
    expect(last['content'], '讲个笑话');
  });

  test('native 没回 ⇒ 明说失败，不装成功', () async {
    mockChannel(noReply: true);
    final provider = buildProvider();

    final chunks = await provider.sendMessageStream('你好').toList();

    expect(chunks.join(), contains('推理失败'));
  });

  test('native 回非 2xx ⇒ 失败说明里带上状态码（可定位）', () async {
    mockChannel(status: 500, response: 'boom');
    final provider = buildProvider();

    final chunks = await provider.sendMessageStream('你好').toList();

    expect(chunks.join(), contains('推理失败'));
    expect(chunks.join(), contains('500'));
  });

  test('响应形状不对 ⇒ 原样给片段，不吞成空成功', () async {
    mockChannel(response: 'not json at all');
    final provider = buildProvider();

    final chunks = await provider.sendMessageStream('你好').toList();

    expect(chunks.join(), contains('推理失败'));
    expect(chunks.join(), contains('not json'));
  });

  // ── 2026-12-03「默认视觉模型」刀：带图分流 ──────────────────────
  group('视觉回落（带图的那一问按宿主闭包换模型发）', () {
    final image = FileAttachment(
      name: 'pic.png',
      mimeType: 'image/png',
      bytes: Uint8List.fromList([1, 2, 3]),
    );

    BrainLlmProvider withVision(String? Function(bool hasMedia) override) {
      return BrainLlmProvider(
        service: EncephalonMobileService(),
        failureText: () => '推理失败',
        audioHint: () => '语音转写还没接大脑',
        visionModelOverride: override,
      );
    }

    test('⚠️ 带图 + 宿主给回落模型 ⇒ 请求体带 model=<上游模型 id>', () async {
      mockChannel();
      final provider =
          withVision((hasMedia) => hasMedia ? 'vision-default-id' : null);

      await provider.sendMessageStream('这是什么', attachments: [image]).toList();

      final payload = lastPayload();
      expect(
        payload['model'],
        'vision-default-id',
        reason: '对话默认看不了图 ⇒ 回落到默认视觉模型（方向永远安全）',
      );
      // messages 照旧 —— 回落只换 model 字段，不带别的形状变化。
      final messages = payload['messages'] as List;
      expect(messages, isNotEmpty);
    });

    test('⚠️ 纯文本 ⇒ 请求体不带 model（路由照旧，不多发字段）', () async {
      mockChannel();
      final provider =
          withVision((hasMedia) => hasMedia ? 'vision-default-id' : null);

      await provider.sendMessageStream('你好').toList();

      expect(
        lastPayload().containsKey('model'),
        isFalse,
        reason: '不回落就不带 model —— 请求体本来没有这一格',
      );
    });

    test('⚠️ 带图但视觉默认没配（闭包回 null）⇒ 不带 model（上游报错就报错，说真话）', () async {
      mockChannel();
      final provider = withVision((hasMedia) => null);

      await provider.sendMessageStream('这是什么', attachments: [image]).toList();

      expect(lastPayload().containsKey('model'), isFalse);
    });

    test('⚠️ 没传闭包（这一格不配）⇒ 带图也不带 model（行为不变）', () async {
      mockChannel();
      final provider = buildProvider();

      await provider.sendMessageStream('这是什么', attachments: [image]).toList();

      expect(lastPayload().containsKey('model'), isFalse);
    });
  });

  // ── 2026-12-03「本地也要按枚选」刀：请求体必须点名所选模型 ──────
  group('当前对话默认（请求体的 model 字段）', () {
    BrainLlmProvider withChatModel(String? model) {
      return BrainLlmProvider(
        service: EncephalonMobileService(),
        failureText: () => '推理失败',
        audioHint: () => '语音转写还没接大脑',
        chatModelOverride: () => model,
      );
    }

    test('⚠️ 选了那一枚 ⇒ 请求体带 model=那一枚（聊天面板真的用它）', () async {
      mockChannel();
      final provider = withChatModel('qwen3-0.6b');

      await provider.sendMessageStream('你好').toList();

      expect(
        lastPayload()['model'],
        'qwen3-0.6b',
        reason: '手机这条路直进 adapter_dispatch ⇒ model 是唯一的指向',
      );
    });

    test('⚠️ 没点名 ⇒ 不带 model（由大脑自己挑，老语义）', () async {
      mockChannel();
      final provider = withChatModel(null);

      await provider.sendMessageStream('你好').toList();

      expect(lastPayload().containsKey('model'), isFalse);
    });

    test('⚠️ 视觉回落**覆写**当前默认（带图那一问用视觉那一枚）', () async {
      mockChannel();
      final provider = BrainLlmProvider(
        service: EncephalonMobileService(),
        failureText: () => '推理失败',
        audioHint: () => '语音转写还没接大脑',
        chatModelOverride: () => 'text-model',
        visionModelOverride: (hasMedia) => hasMedia ? 'vlm-model' : null,
      );
      // ⚠️ bytes 要 Uint8List（const 不行）⇒ 这一格用非常量构造。
      final withImage = FileAttachment(
        name: 'pic.png',
        mimeType: 'image/png',
        bytes: Uint8List.fromList([1, 2, 3]),
      );

      await provider.sendMessageStream('这是什么', attachments: [withImage]).toList();
      expect(lastPayload()['model'], 'vlm-model');

      await provider.sendMessageStream('你好').toList();
      expect(lastPayload()['model'], 'text-model',
          reason: '纯文本那一问用当前默认（视觉回落只管带媒体的那一问）');
    });
  });
}
