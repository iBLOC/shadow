import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/app_config_service.dart';
import 'package:shadow_mobile/tts_engine.dart';

/// **TTS 引擎的选择必须落盘** —— 「配了等于没配」那一族。
///
/// ⚠️ 2026-11-09 实测的病根：TtsEngine.setEngineType / setExternalUrl
/// **只改内存字段** ⇒ ⇒ 设置页每个 widget 都 new 一个实例 ⇒ ⇒ 选完就丢；
/// 而且**说话那条路**（chat provider）用的是**另一个实例** ⇒ ⇒
/// 用户选了「Rust」、实际说话还是 Android 内置 ⇒ ⇒ **界面看着配好了，
/// 实际从来没生效**（失败长得像成功）。
void main() {
  late Directory tempDir;
  late File tempFile;

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('tts_persist_');
    tempFile = File('${tempDir.path}/app_config.json');
    AppConfigService.configFileOverride = () async => tempFile;
    TtsEngine.hasConfiguredTtsModel = null;
  });

  tearDown(() async {
    AppConfigService.configFileOverride = null;
    // ⚠️ **那个静态值不许漏到别的用例**（它是进程级的 ⇒ ⇒ 漏出去 ⇒ ⇒
    // 下一个用例看到的默认腿是上一个用例留下的）。
    TtsEngine.hasConfiguredTtsModel = null;
    if (await tempDir.exists()) {
      await tempDir.delete(recursive: true);
    }
  });

  group('TtsEngine —— 引擎选择必须落盘', () {
    test('选 Rust ⇒ 落盘 ⇒ **另一个实例**读回来还是 Rust', () async {
      final engine = TtsEngine();
      await engine.setEngineType(TtsEngineType.rust);

      // ⚠️ 落盘这件事本身要看得见（不是只在内存里）。
      final raw = jsonDecode(await tempFile.readAsString()) as Map<String, dynamic>;
      expect(raw['ttsEngineType'], 'rust');

      // ⚠️ 关键断言：**新实例**（＝重启后／另一条说话路径）必须读回同一个选择。
      final fresh = TtsEngine();
      await fresh.initialize();
      expect(fresh.engineType, TtsEngineType.rust);
    });

    test('外部服务地址 ⇒ 落盘 ⇒ 新实例读得回', () async {
      final engine = TtsEngine();
      await engine.setExternalUrl('http://tts.example.com/speak');

      final raw = jsonDecode(await tempFile.readAsString()) as Map<String, dynamic>;
      expect(raw['ttsExternalUrl'], 'http://tts.example.com/speak');

      final fresh = TtsEngine();
      await fresh.initialize();
      expect(fresh.externalUrl, 'http://tts.example.com/speak');
    });

    test('孪生：没配过 ⇒ 默认腿按「有没有配语音合成模型」定；明选的那条**要落盘**',
        () async {
      // ⚠️ **判据翻了**（2026-12-04 用户裁定：「如果不配置模型默认渲初始化
      // Android 内置 tts」）⇒ ⇒ 默认腿不再写死 brain ⇒ ⇒ 这一格**对着新
      // 契约重写**（不是把断言删掉）。
      //
      // ❶ **判不了**（还没读到大脑）⇒ ⇒ 不猜 ⇒ ⇒ 保持端脑腿。
      TtsEngine.hasConfiguredTtsModel = null;
      final fresh = TtsEngine();
      await fresh.initialize();
      expect(fresh.engineType, TtsEngineType.brain);
      expect(fresh.externalUrl, '');

      // ❷ **没配模型** ⇒ ⇒ 默认腿是 Android 内置（那一格才是裁定的落点）。
      TtsEngine.hasConfiguredTtsModel = false;
      final noModel = TtsEngine();
      await noModel.initialize();
      expect(noModel.engineType, TtsEngineType.androidBuiltIn);

      // ❸ **配了模型** ⇒ ⇒ 默认腿仍是端脑（能力页那张表才是真相源 ⇒ ⇒
      // 那一格不能被这次裁定吃掉）。
      TtsEngine.hasConfiguredTtsModel = true;
      final withModel = TtsEngine();
      await withModel.initialize();
      expect(withModel.engineType, TtsEngineType.brain);

      // ❹ **明选「大脑」也要落盘** —— 默认档不再是「写死 brain」⇒ ⇒ 它是
      // **显式选择** ⇒ ⇒ 不落盘 ⇒ ⇒ 重启后被默认腿接管 ⇒ ⇒ 「配了等于
      // 没配」（2026-11-09 那一族的老坑，换了个方向再回来一次）。
      final cfg = AppConfigService();
      await cfg.setTtsEngineType('brain');
      final raw =
          jsonDecode(await tempFile.readAsString()) as Map<String, dynamic>;
      expect(raw['ttsEngineType'], 'brain');

      // 读回来也得是 brain（不是「没配」⇒ ⇒ 也不是默认腿）。
      TtsEngine.hasConfiguredTtsModel = false;
      final picked = TtsEngine();
      await picked.initialize();
      expect(picked.engineType, TtsEngineType.brain);
    });

    test('显式选「Android 内置」⇒ **要写进配置**（它是选择，不是默认壳）', () async {
      final engine = TtsEngine();
      await engine.setEngineType(TtsEngineType.androidBuiltIn);

      final raw = jsonDecode(await tempFile.readAsString()) as Map<String, dynamic>;
      expect(raw['ttsEngineType'], 'android');

      // 新实例读得回这个**显式**选择（重启后不许退回默认）。
      final fresh = TtsEngine();
      await fresh.initialize();
      expect(fresh.engineType, TtsEngineType.androidBuiltIn);
    });
  });
}
