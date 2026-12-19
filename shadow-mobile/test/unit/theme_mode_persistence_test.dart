import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart' show ThemeMode;
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/theme_provider.dart';
import 'package:shadow_mobile/services/app_config_service.dart';

/// 明暗档（浅色 / 深色 / 跟随系统）的**落盘往返**。
///
/// ## 为什么要有这一族
///
/// 明暗档原来只活在内存里 ⇒ ⇒ 用户明明选了「深色」，重启 / Activity 重建
/// 就回到「跟随系统」⇒ ⇒ **配了等于没配**，而界面上没有任何症状。
///
/// ## 钉四格
///
/// ❶ **默认是跟随系统**（没选过 / 文件不存在）；
/// ❷ 选了固定档 ⇒ **重启后还在**（真的读盘，不是读内存）；
/// ❸ 回到跟随系统 ⇒ 文件里**不留**那一格（同一套「只写非默认」的规矩）；
/// ❹ 坏值不许带进界面：认不出的字符串 / 文件坏了 ⇒ 当作没选过；
/// ❺ 写不进去 ⇒ 报「没存上」，内存回到盘上的真值（不假装存上了）。
///
/// 与 `test/unit/chat_background_config_test.dart` 同一范式：`configFileOverride`
/// 指临时文件，`init()` 强制重读 ⇒ 真读盘。
void main() {
  late Directory tempDir;
  late File tempFile;

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('theme_mode_config_test_');
    tempFile = File('${tempDir.path}/app_config.json');
    AppConfigService.configFileOverride = () async => tempFile;
  });

  tearDown(() async {
    AppConfigService.configFileOverride = null;
    if (await tempDir.exists()) {
      await tempDir.delete(recursive: true);
    }
  });

  /// 与 `main()` 同一条顺序：**先** `init()`（读盘），**再**建 notifier
  /// （它构造时同步读内存里那一档 ⇒ 首帧就是用户选的档）。
  Future<ThemeModeNotifier> boot() async {
    await AppConfigService().init();
    final notifier = ThemeModeNotifier();
    addTearDown(notifier.dispose);
    return notifier;
  }

  Map<String, dynamic> readDisk() =>
      jsonDecode(tempFile.readAsStringSync()) as Map<String, dynamic>;

  group('明暗档 —— 默认', () {
    test('❶ 没选过 ⇒ 跟随系统（不是某一档）', () async {
      final notifier = await boot();
      expect(notifier.state, ThemeMode.system);
      expect(AppConfigService().themeMode, isNull);
    });
  });

  group('明暗档 —— 落盘', () {
    for (final (mode, wire) in [
      (ThemeMode.dark, 'dark'),
      (ThemeMode.light, 'light'),
    ]) {
      test('❷ 选了 ${mode.name} ⇒ 界面立刻变，重启后还是 ${mode.name}', () async {
        final notifier = await boot();
        await notifier.setThemeMode(mode);
        expect(notifier.state, mode);

        // 盘上真的是那一档（不是只有内存里有）。
        expect(readDisk()['themeMode'], wire);

        // init() 每次都重读文件 ⇒ 这里是一次**真的**重启。
        final reopened = await boot();
        expect(reopened.state, mode);
      });
    }

    test('❸ 回到跟随系统 ⇒ 文件里**不留**那一格', () async {
      final notifier = await boot();
      await notifier.setThemeMode(ThemeMode.dark);
      await notifier.setThemeMode(ThemeMode.system);

      expect(readDisk(), isNot(contains('themeMode')));

      final reopened = await boot();
      expect(reopened.state, ThemeMode.system);
    });
  });

  group('明暗档 —— 坏值', () {
    test('❹ 盘上是认不出的字符串 ⇒ 当作没选过（跟随系统）', () async {
      tempFile.writeAsStringSync(jsonEncode({'themeMode': 'sepia'}));

      final notifier = await boot();
      expect(notifier.state, ThemeMode.system);
      expect(AppConfigService().themeMode, isNull);
    });

    test('❹ 整个文件坏了（不是 JSON）⇒ 跟随系统，而且不炸', () async {
      tempFile.writeAsStringSync('{not json');

      final notifier = await boot();
      expect(notifier.state, ThemeMode.system);
    });
  });

  group('明暗档 —— 写盘失败', () {
    test('❺ 写不进去 ⇒ 报「没存上」，内存回到盘上的真值', () async {
      final notifier = await boot();
      await notifier.setThemeMode(ThemeMode.dark);

      // 让写盘**必然失败**：把落点换到一个不存在的目录
      // （与 `app_config_save_failure_test.dart` 同一个手法）。
      final broken = File('${tempDir.path}/no-such-dir/app_config.json');
      AppConfigService.configFileOverride = () async => broken;

      await AppConfigService().setThemeMode('light');

      final cfg = AppConfigService();
      expect(cfg.lastSaveError, isNotNull);
      expect(cfg.lastSaveError, contains('PathNotFoundException'));
      // 内存不是新值 —— 界面/下一次启动都不会说「改了」。
      expect(cfg.themeMode, 'dark');
      // 文件里也确实是旧值（真值只有一个）。
      expect(readDisk()['themeMode'], 'dark');
    });
  });
}
