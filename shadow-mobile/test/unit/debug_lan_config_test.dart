import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/app_config_service.dart';

/// 调试口（局域网 ＋ **免鉴权**）的持久开关判据。
///
/// ⚠️ 这一格是「把整张大脑面敞给局域网」⇒ ⇒ **默认必须关**，且
/// **读不到 / 读坏一律回关**（fail-closed）—— 判据钉的就是这几条：
/// 一个坏文件不许把大脑敞开。
void main() {
  late Directory dir;
  late File cfgFile;

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('shadow-debug-lan');
    cfgFile = File('${dir.path}/app_config.json');
    AppConfigService.configFileOverride = () async => cfgFile;
    // ⚠️ 单例 ⇒ 每个用例开始前都要从「什么都没有」重读一遍。
    await AppConfigService().init();
  });

  tearDown(() async {
    AppConfigService.configFileOverride = null;
    if (dir.existsSync()) dir.deleteSync(recursive: true);
  });

  test('没配过 ⇒ 默认关、端口 0（随机）', () {
    expect(AppConfigService().debugLanEnabled, isFalse);
    expect(AppConfigService().debugLanPort, 0);
  });

  test('显式打开 ⇒ 真的落盘，重读后仍然是开的', () async {
    await AppConfigService().setDebugLan(enabled: true, port: 39999);

    expect(AppConfigService().debugLanEnabled, isTrue);
    expect(AppConfigService().debugLanPort, 39999);

    // ⚠️ 断言到**文件里**，不是只断言内存 —— 「写不进 ≠ 写进了」。
    final raw = jsonDecode(cfgFile.readAsStringSync()) as Map<String, dynamic>;
    expect(raw['debugLanEnabled'], isTrue);
    expect(raw['debugLanPort'], 39999);

    // 重读（模拟重启 App）。
    await AppConfigService().init();
    expect(AppConfigService().debugLanEnabled, isTrue);
    expect(AppConfigService().debugLanPort, 39999);
  });

  test('关掉 ⇒ 配置文件里不留默认壳', () async {
    await AppConfigService().setDebugLan(enabled: true, port: 39999);
    await AppConfigService().setDebugLan(enabled: false);

    final raw = jsonDecode(cfgFile.readAsStringSync()) as Map<String, dynamic>;
    expect(raw.containsKey('debugLanEnabled'), isFalse);
    expect(raw.containsKey('debugLanPort'), isFalse);
  });

  test('端口越界 ⇒ 落 0（随机端口），开关不受影响', () async {
    await AppConfigService().setDebugLan(enabled: true, port: 70000);
    expect(AppConfigService().debugLanPort, 0);
    expect(AppConfigService().debugLanEnabled, isTrue);
  });

  test('⚠️ 文件坏了（半截 JSON）⇒ 回默认关（fail-closed）', () async {
    await AppConfigService().setDebugLan(enabled: true, port: 39999);
    cfgFile.writeAsStringSync('{"debugLanEnabled": tr');

    await AppConfigService().init();

    expect(
      AppConfigService().debugLanEnabled,
      isFalse,
      reason: '读不到配置时必须回默认关 —— 否则一个坏文件就把大脑敞给局域网',
    );
  });

  test('⚠️ 值不是布尔真 / 端口不是整数 ⇒ 不算开', () async {
    cfgFile.writeAsStringSync(
      jsonEncode({'debugLanEnabled': 'yes', 'debugLanPort': 'abc'}),
    );

    await AppConfigService().init();

    expect(AppConfigService().debugLanEnabled, isFalse);
    expect(AppConfigService().debugLanPort, 0);
  });
}
