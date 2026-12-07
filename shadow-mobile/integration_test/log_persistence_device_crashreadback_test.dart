// 真机读数（崩溃现场读回段）—— 「猝死之后重开 ⇒ ⇒ 取证对象回到面板里」。
//
// ⚠️ 这一段跑之前，**猝死段**（log_persistence_device_crash_test.dart）
// 已经在真机上**把 App SIGKILL 掉了** ⇒ ⇒ 盘上留下的是**一个死掉的进程**
// 写下的东西。
//
// ❶ **失败那条回到面板里** ⇒ ⇒ 崩溃现场**能交给 agent**
//    （这一格是「App 崩了，日志也没了」那一族的全部意义）。
// ❷ **流水那条没回来** ⇒ ⇒ 「分级」是真的（不是「全都一样」）。
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shadow_mobile/main.dart' as app;
import 'package:shadow_mobile/providers/log_provider.dart';
import 'package:shadow_mobile/services/log_persistence.dart';
import 'package:shadow_mobile/services/log_service.dart';

const String crashErrorMarker = 'IBLOC_PERSIST_CRASH_ERROR_V1';
const String crashInfoMarker = 'IBLOC_PERSIST_CRASH_INFO_V1';

void main() {
  final IntegrationTestWidgetsFlutterBinding binding =
      IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  binding.framePolicy = LiveTestWidgetsFlutterBindingFramePolicy.fullyLive;

  final List<String> failures = <String>[];

  testWidgets('真机：崩溃之后重开 ⇒ ⇒ 取证对象回到面板里、流水那条没回来', (tester) async {
    try {
      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));

      final ProviderContainer container = ProviderScope.containerOf(
        tester.element(find.byType(MaterialApp)),
      );

      // ❶ **等读回** —— 启动读回是异步的（它不挡首屏）。
      bool errorBack = false;
      for (int i = 0; i < 40; i++) {
        await tester.pump(const Duration(milliseconds: 500));
        final List<LogEntry> logs = container.read(logServiceProvider).logs;
        errorBack = logs.any((LogEntry e) => e.message.contains(crashErrorMarker));
        if (errorBack) break;
      }
      expect(
        errorBack,
        isTrue,
        reason: '崩溃现场的失败那条没回到面板 ⇒ ⇒ 「崩了日志也没了」没治好',
      );

      // ❷ **流水那条不该回来** —— 它随那个死掉的进程一起没了。
      final List<LogEntry> logs = container.read(logServiceProvider).logs;
      expect(
        logs.any((LogEntry e) => e.message.contains(crashInfoMarker)),
        isFalse,
        reason: '流水那条竟回来了 ⇒ ⇒ 「分级」不成立（要么全丢要么全不丢）',
      );

      // ❸ **盘上也得对得上** —— 失败那条在、流水那条不在。
      final Directory dir = await getApplicationDocumentsDirectory();
      final File file = File('${dir.path}/${LogPersistence.currentName}');
      final String text = await file.readAsString();
      expect(text.contains(crashErrorMarker), isTrue);
      expect(text.contains(crashInfoMarker), isFalse);
    } catch (error) {
      failures.add('崩溃现场读回：$error');
      rethrow;
    }
  });

  test('【结论】把这次的真机验证结果**如实**报给驱动脚本', () async {
    final String verdict = failures.isEmpty ? 'PASS' : 'FAIL';
    IntegrationTestWidgetsFlutterBinding.instance.reportData =
        <String, dynamic>{
      'shadow_verdict': verdict,
      'shadow_failures': failures,
    };
    // ignore: avoid_print
    print('--- VERDICT --- $verdict failures=$failures');
    expect(failures, isEmpty, reason: '有检查没过：${failures.join(' | ')}');
  });
}
