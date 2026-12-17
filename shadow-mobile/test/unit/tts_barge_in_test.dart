import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/multimodal/multimodal_input_manager.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/services/app_config_service.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';
import 'package:shadow_mobile/tts_engine.dart';

import 'agui_fakes.dart';

/// **「语音输入打断朗读」那一族**（2026-11-23 这一刀）。
///
/// ⚠️ **用户逐字**：「仅当用户**语音输入**时才打断 TTS 播放」⇒ ⇒ 这一族
/// 钉的是**两件**事：
/// ❶ **打断要真的生效** —— 不只是「停掉正在播的」，**在途的合成**也得
///    作废（否则用户说完话，影又突然念起来 ⇒ ⇒ 看起来没生效）；
/// ❷ **只有语音输入才打断** —— **打字不许打断**（负控：用户可能在一边
///    读着一边打字 ⇒ ⇒ 突然没声＝另一种「失败长得像成功」）。
///
/// ⚠️ **「被打断」有自己的名字** —— 它既不是「失败」也不是「静音跳过」
/// ⇒ ⇒ 混进失败流 ⇒ ⇒ 横幅会把「按用户说的做」说成「出错了」。
class CountingTtsEngine extends TtsEngine {
  final List<String> events;
  int stopCalls = 0;
  int speakCalls = 0;

  CountingTtsEngine({this.events = const <String>[]});

  @override
  Future<void> stop() async {
    stopCalls++;
    events.add('stop');
  }

  @override
  Future<TtsSpeakResult> speak(
    String text, {
    String lang = 'zh-CN',
    bool allowFallback = true,
    String? lobe,
    bool reportSkip = true,
    bool force = false,
  }) async {
    speakCalls++;
    events.add('speak');
    return const TtsSpeakResult.spoke();
  }
}

/// **假的多模态管理器** —— 记录「麦克风什么时候开的」（不碰真平台通道）。
class FakeMultimodalManager extends MultimodalInputManager {
  final List<String> events;
  bool permission = true;

  FakeMultimodalManager(this.events);

  @override
  Future<bool> hasAudioPermission() async {
    events.add('permission');
    return permission;
  }

  @override
  Future<String?> startAudioRecording() async {
    events.add('record');
    return '/tmp/fake-recording.pcm';
  }
}

/// **假的大脑**（只假运输层：driver／协议归约／执行器都是真的）。
class FakeClient extends EncephalonClient {
  FakeClient() : super(baseUrl: 'http://127.0.0.1:60080');

  @override
  Future<Conversation> createConversation({
    String? agent,
    String? systemPrompt,
  }) async {
    final now = DateTime.now();
    return Conversation(
      id: 'conv-barge-in',
      agent: agent ?? 'test-agent',
      createdAt: now,
      updatedAt: now,
      history: const [],
    );
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel('com.ibloc.shadow/tts');

  late List<MethodCall> nativeCalls;
  late Directory tempDir;
  late File tempFile;

  Iterable<MethodCall> played() =>
      nativeCalls.where((c) => c.method == 'playAudio');
  Iterable<MethodCall> stopped() =>
      nativeCalls.where((c) => c.method == 'stop');

  setUp(() async {
    nativeCalls = [];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      nativeCalls.add(call);
      if (call.method == 'isInitialized') return true;
      if (call.method == 'playAudio') return true;
      return null;
    });

    tempDir = await Directory.systemTemp.createTemp('tts_barge_');
    tempFile = File('${tempDir.path}/app_config.json');
    AppConfigService.configFileOverride = () async => tempFile;
    await AppConfigService().setTtsEngineType(null);
    await AppConfigService().setTtsExternalUrl(null);
    await AppConfigService().setEncephalonAdminToken('admin-test-token');

    // 大脑面端口（真机上每次冷启都变 ⇒ 这里钉一个假的）。
    TtsEngine.runtimeAgentPort = () => 39203;
    TtsEngine.runtimeAdminToken = null;
    TtsEngine.clearFailure();
  });

  tearDown(() async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
    AppConfigService.configFileOverride = null;
    TtsEngine.runtimeAgentPort = null;
    TtsEngine.runtimeAdminToken = null;
    TtsEngine.clearFailure();
    if (await tempDir.exists()) {
      await tempDir.delete(recursive: true);
    }
  });

  /// 回一包音频（脑腿 200 ＋ audio/mpeg）。
  http.Response audioBytes() => http.Response.bytes(
        List<int>.filled(8, 1),
        200,
        headers: {'content-type': 'audio/mpeg'},
      );

  test('❶ 打断 ⇒ 原生那边真的停（那一格归原生管：MediaPlayer ＋ Android TTS）', () async {
    final engine = TtsEngine(
      httpClient: MockClient((req) async => audioBytes()),
    );

    await engine.speak('你好');
    expect(played(), hasLength(1));

    await engine.stop();

    expect(stopped(), hasLength(1));
  });

  test('❷ 合成这一段路上用户开口 ⇒ 这一轮不许再出声（承重）', () async {
    // ⚠️ **这一格是承重的**：合成是**一次网络往返** ⇒ ⇒ 用户在那一段里
    // 开口 ⇒ ⇒ 那一刻压根**还没播** ⇒ ⇒ 只停「正在播的」等于没停 ⇒ ⇒
    // 合成回来以后照样会播 ⇒ ⇒ 「打断」看起来没生效。
    final gate = Completer<http.Response>();
    final engine = TtsEngine(
      httpClient: MockClient((req) async {
        await gate.future;
        return audioBytes();
      }),
    );

    final speakFuture = engine.speak('你好');
    await pumpEventQueue();
    await engine.stop(); // ← 用户开始语音输入
    gate.complete(audioBytes());

    final result = await speakFuture;

    expect(played(), isEmpty, reason: '被打断的那一轮不许再播');
    expect(result.spoke, isFalse);
    expect(result.skipped, isFalse);
    // ⚠️ **被打断有自己的名字**（不许与「静音跳过」「失败」混成一件事）。
    expect(result.interrupted, isTrue);
    // ⚠️ **打断不是故障** ⇒ ⇒ 不许进失败流（弹红条＝把「按我说的做」
    // 说成「出错了」）。
    expect(TtsEngine.lastFailure, isNull);
  });

  test('❸ 没有打断 ⇒ 照常出声（epoch 机制不许误伤正常朗读）', () async {
    final engine = TtsEngine(
      httpClient: MockClient((req) async => audioBytes()),
    );

    final result = await engine.speak('你好');

    expect(played(), hasLength(1));
    expect(result.spoke, isTrue);
    expect(result.interrupted, isFalse);
  });

  test('❹ 打断之后 ⇒ 下一轮朗读照常出声（打断不许变成永久闸）', () async {
    final engine = TtsEngine(
      httpClient: MockClient((req) async => audioBytes()),
    );

    await engine.stop();
    final result = await engine.speak('你好');

    expect(played(), hasLength(1));
    expect(result.spoke, isTrue);
  });

  test('❺ 语音输入开始 ⇒ 打断朗读，且**在开麦之前**', () async {
    final events = <String>[];
    final tts = CountingTtsEngine(events: events);
    final mm = FakeMultimodalManager(events);
    final notifier = ChatNotifier(
      tts,
      FakeClient(),
      aguiHttpClient: FakeAguiBrain(
        rounds: const <List<String>>[],
        framesFor: (round, request) =>
            <String>[aguiText('这是一条测试回复'), aguiFinished()],
      ),
      multimodalManager: mm,
    );

    await notifier.startAudioRecording();

    expect(tts.stopCalls, 1);
    // ⚠️ **顺序是承重的**：麦克风一开就在收声音 ⇒ ⇒ 打断必须**在开麦
    // 之前** ⇒ ⇒ 否则朗读的尾巴会被录进去（回声）⇒ ⇒ 用户的话被吞掉。
    expect(
      events.indexOf('stop'),
      lessThan(events.indexOf('record')),
      reason: '打断必须在开麦之前：events=$events',
    );
    expect(notifier.state.isRecordingAudio, isTrue);
  });

  test('❻ 文字那条路 ⇒ 不许打断（用户逐字：仅当用户语音输入时）', () async {
    final events = <String>[];
    final tts = CountingTtsEngine(events: events);
    final mm = FakeMultimodalManager(events);
    final notifier = ChatNotifier(
      tts,
      FakeClient(),
      aguiHttpClient: FakeAguiBrain(
        rounds: const <List<String>>[],
        framesFor: (round, request) =>
            <String>[aguiText('这是一条测试回复'), aguiFinished()],
      ),
      multimodalManager: mm,
    );

    await notifier.generateResponse('你好');

    // ⚠️ **负控**：文字（打字）那条路**不许**碰 TTS ⇒ ⇒ 用户一边读着一
    // 边打字时，突然没声＝另一种「失败长得像成功」。
    expect(tts.stopCalls, 0);
    expect(tts.speakCalls, 1, reason: '文字那条路照常自动朗读');
  });

  test('❽ 播放中被掐断 ⇒ 这一轮报「被打断」（不许报「出声了」）', () async {
    // ⚠️ **这一格是承重的** —— 原生现在**在轮末才 resolve**（播完 true ／
    // 被打断或出错 false）⇒ ⇒ 「播到一半被用户语音输入掐断」这一格才判得
    // 出来 ⇒ ⇒ 不许报成「出声了」（声音断了）⇒ ⇒ 也不许报成「失败」
    // （那是故障的读法，而这一刀是**用户自己要它停的**）。
    //
    // ⚠️ **与桌面端同形** —— 桌面端 `TtsSpeakResult.interrupted`
    // （`shadow-desktop/src/lib/tts.ts`）⇒ ⇒ 两端同一契约。
    final gate = Completer<bool>();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      nativeCalls.add(call);
      if (call.method == 'isInitialized') return true;
      // ⚠️ **轮末才回话** —— 这一格模拟「原生等到播完／被打断才 resolve」。
      if (call.method == 'playAudio') return gate.future;
      return null;
    });

    final engine = TtsEngine(
      httpClient: MockClient((req) async => audioBytes()),
    );

    final speakFuture = engine.speak('你好');
    await pumpEventQueue();

    // ⚠️ **用户开始语音输入** ⇒ ⇒ 打断 ⇒ ⇒ 原生那一轮以「没播完」收场。
    await engine.stop();
    gate.complete(false);

    final result = await speakFuture;
    expect(result.spoke, isFalse, reason: '声音断了 ⇒ 不许说「出声了」');
    expect(result.interrupted, isTrue, reason: '这一格必须叫「被打断」');
    expect(result.skipped, isFalse);
    // ⚠️ **打断不是故障** ⇒ ⇒ 不许进失败流（弹红条＝把「按我说的做」说成
    // 「出错了」）。
    expect(TtsEngine.lastFailure, isNull);
  });

  test('❾ 「这一轮忙」那一格（与桌面端 `ttsService.isBusy()` 同形）', () async {
    // ⚠️ **为什么要有这一格** —— 「等朗读结束」必须等**整轮**（含在途合成）
    // ⇒ ⇒ 只看「此刻在不在播」会漏掉「还在合成」那一段 ⇒ ⇒ 麦克风提前开
    // ⇒ ⇒ 录进 agent 自己的朗读 ⇒ ⇒ 用户的话被吞掉。
    final gate = Completer<bool>();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
      nativeCalls.add(call);
      if (call.method == 'isInitialized') return true;
      if (call.method == 'playAudio') return gate.future;
      return null;
    });

    final engine = TtsEngine(
      httpClient: MockClient((req) async => audioBytes()),
    );

    expect(engine.isBusy, isFalse, reason: '还没开始 ⇒ 不忙');
    final speakFuture = engine.speak('你好');
    await pumpEventQueue();
    expect(
      engine.isBusy,
      isTrue,
      reason: '这一轮还在途（合成 ∪ 播放）⇒ ⇒ 「忙」为真',
    );

    gate.complete(true);
    await speakFuture;
    expect(engine.isBusy, isFalse, reason: '那一轮结束了 ⇒ ⇒ 「忙」为假');
  });

  test('❼ 麦克风权限没给 ⇒ 不打断朗读（没开麦就不该白掐）', () async {
    final events = <String>[];
    final tts = CountingTtsEngine(events: events);
    final mm = FakeMultimodalManager(events)..permission = false;
    final notifier = ChatNotifier(
      tts,
      FakeClient(),
      aguiHttpClient: FakeAguiBrain(rounds: const <List<String>>[]),
      multimodalManager: mm,
    );

    await notifier.startAudioRecording();

    expect(tts.stopCalls, 0);
    expect(notifier.state.errorMessage, isNotNull);
  });
}
