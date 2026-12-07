import 'dart:convert';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/services/app_config_service.dart';
import 'package:shadow_mobile/tts_engine.dart';

/// **默认腿** —— 2026-12-04 用户裁定：「如果不配置模型默认渲初始化
/// Android 内置 tts」。
///
/// ⚠️ 这一族钉的是**四件事**（缺一件就白修）：
/// ❶ **没配模型 ⇒ ⇒ 默认腿是 Android 内置**（这一格才是裁定的落点）；
/// ❷ **配了模型 ⇒ ⇒ 仍走端脑腿**（能力页那张表才是「用哪个模型」的
///    真相源 ⇒ ⇒ 那一格不能被这次裁定吃掉）；
/// ❸ **判不了（还没读到大脑）⇒ ⇒ 不猜** ⇒ ⇒ 保持端脑腿 ⇒ ⇒ 绝不把
///    「没读到」当成「没配」；
/// ❹ **用户明选的那条腿优先** ⇒ ⇒ 且**明选 brain 也必须落盘**
///    （默认档不再是「写死 brain」⇒ ⇒ 写盘那一格跟着翻）。
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late Directory tempDir;
  late File tempFile;

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('tts_default_leg_');
    tempFile = File('${tempDir.path}/app_config.json');
    AppConfigService.configFileOverride = () async => tempFile;
    TtsEngine.hasConfiguredTtsModel = null;
    await AppConfigService().setTtsEngineType(null);
  });

  tearDown(() async {
    AppConfigService.configFileOverride = null;
    TtsEngine.hasConfiguredTtsModel = null;
    if (await tempDir.exists()) {
      await tempDir.delete(recursive: true);
    }
  });

  test('❶ 没配模型 ⇒ ⇒ 默认腿是 Android 内置（这一格是裁定的落点）', () async {
    TtsEngine.hasConfiguredTtsModel = false;
    final engine = TtsEngine();
    expect(await engine.loadEngineSelection(), TtsEngineType.androidBuiltIn);
  });

  test('❷ 配了模型 ⇒ ⇒ 默认腿仍是端脑（能力页那张表才是真相源）', () async {
    TtsEngine.hasConfiguredTtsModel = true;
    final engine = TtsEngine();
    expect(await engine.loadEngineSelection(), TtsEngineType.brain);
  });

  test('❸ 判不了 ⇒ ⇒ 不猜（绝不把「没读到」当成「没配」）', () async {
    TtsEngine.hasConfiguredTtsModel = null;
    final engine = TtsEngine();
    expect(await engine.loadEngineSelection(), TtsEngineType.brain);
  });

  test('❸½ 接线：读到「没配」⇒ ⇒ 引擎被告知「没配」（默认腿才落得下去）',
      () {
    applyTtsModelConfigured(
      AsyncValue<BrainModelDefaultsView>.data(
        const BrainModelDefaultsView(defaults: <String, String>{}),
      ),
    );
    expect(TtsEngine.hasConfiguredTtsModel, isFalse);
  });

  test('❺½ 接线：读到「配了」⇒ ⇒ 引擎被告知「配了」', () {
    applyTtsModelConfigured(
      AsyncValue<BrainModelDefaultsView>.data(
        const BrainModelDefaultsView(defaults: <String, String>{'tts': 'mimo-tts'}),
      ),
    );
    expect(TtsEngine.hasConfiguredTtsModel, isTrue);
  });

  test('❻½ 接线：还没读到 / 读失败 ⇒ ⇒ **不推**（判不了 ≠ 没有）', () {
    TtsEngine.hasConfiguredTtsModel = null;
    applyTtsModelConfigured(AsyncValue<BrainModelDefaultsView>.loading());
    expect(TtsEngine.hasConfiguredTtsModel, isNull);
    applyTtsModelConfigured(
      AsyncValue<BrainModelDefaultsView>.error('读不到', StackTrace.current),
    );
    expect(TtsEngine.hasConfiguredTtsModel, isNull);
  });

  test('❹ 用户明选的那条腿优先于默认腿', () async {
    TtsEngine.hasConfiguredTtsModel = false;
    await AppConfigService().setTtsEngineType(TtsEngineType.rust.value);
    final engine = TtsEngine();
    expect(await engine.loadEngineSelection(), TtsEngineType.rust);
  });

  test('❺ 明选「大脑」也必须落盘（默认档不再是写死 brain）', () async {
    // ⚠️ 这一格钉的是**写盘那一行** —— 以前 brain 不写（它被当成默认壳）
    // ⇒ ⇒ 默认档一翻 ⇒ ⇒ 用户明选 brain 就再也落不下去 ⇒ ⇒ 重启后被
    // 默认腿接管 ⇒ ⇒ 「配了等于没配」。
    await AppConfigService().setTtsEngineType(TtsEngineType.brain.value);
    final decoded =
        jsonDecode(await tempFile.readAsString()) as Map<String, dynamic>;
    expect(decoded['ttsEngineType'], 'brain');
    // 读回来也得是 brain（不是「没配」⇒ ⇒ 也不是默认腿）。
    TtsEngine.hasConfiguredTtsModel = false;
    final engine = TtsEngine();
    expect(await engine.loadEngineSelection(), TtsEngineType.brain);
  });
}
