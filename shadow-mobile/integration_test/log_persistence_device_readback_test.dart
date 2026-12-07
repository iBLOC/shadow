// 真机读数 —— 「日志落盘」那一族（2026-12-07 那两刀）。
//
// ## 为什么必须是**真机**
//
// 单测跑的是**宿主 OS 的临时目录** ⇒ ⇒ 「app 私有目录」「path_provider 在
// Android 上返回哪儿」「进程被杀之后文件还在不在」这三格**全是假的**
// ⇒ ⇒ 那一族（崩溃之后日志还在）**只能真机验**。
//
// ## 为什么用 `flutter drive` 而不是 `flutter test -d`
//
// ⚠️ `flutter test -d` 跑完会**把 App 卸掉** ⇒ ⇒ app 私有目录**跟着一起没了**
// ⇒ ⇒ 「上一场留下的盘上痕迹」跨不到下一段 ⇒ ⇒ 那一族根本没法验。
// ⇒ ⇒ `flutter drive --keep-app-running` 装完**留着** ⇒ ⇒ 盘上痕迹能跨段。
//
// ## 口径（跟仓里 a11y 那一族同款）
//
// ❶ 普通 `test()` 的失败**官方驱动看不见** ⇒ ⇒ 自己记一份 failures。
// ❷ 最后一条 `test()` 把**如实**的结论报给驱动脚本（`shadow_verdict`）
//    ⇒ ⇒ 驱动据此给退出码 ⇒ ⇒ **退出码即结论**（fail-closed）。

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

/// **真机读数（第二段）** —— 「进程被杀之后重开 ⇒ ⇒ 上一场的日志回到面板里」。
///
/// ⚠️ 这一段跑之前，**第一段**（`log_persistence_device_write_test.dart`
/// 已经写了一条带标记的日志，并且**真的** `am force-stop` 掉了进程
/// ⇒ ⇒ 盘上那一份是**上一个进程**留下的。
///
/// ❶ **盘上还在** ⇒ ⇒ 进程被杀掉不会带走它（它是文件）。
/// ❷ **回到面板里** ⇒ ⇒ **启动读回**那一格在真设备上通
///    （这一格是「App 崩了，日志也没了」那一族的全部意义）。
/// ❸ **读回的那批没有被再写一遍** ⇒ ⇒ 顺序对（先读回 → 再挂）
///    ⇒ ⇒ 否则每开一次 App 盘上就多一份上一场 ⇒ ⇒ 越用越涨。
const String marker = 'IBLOC_PERSIST_DEVICE_MARKER_V1';

Future<int> markerLines(File file) async {
  if (!await file.exists()) return 0;
  final String text = await file.readAsString();
  return text.split('\n').where((String l) => l.contains(marker)).length;
}

void main() {
  final IntegrationTestWidgetsFlutterBinding binding =
      IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  binding.framePolicy = LiveTestWidgetsFlutterBindingFramePolicy.fullyLive;

  final List<String> failures = <String>[];

  testWidgets('真机：杀掉进程再重开 ⇒ ⇒ 上一场的日志回到面板里', (tester) async {
    try {
      final Directory dir = await getApplicationDocumentsDirectory();
      final File file = File('${dir.path}/${LogPersistence.currentName}');

      // ❶ **起 App 之前**先看盘上 —— 那是上一个进程留下的。
      final int before = await markerLines(file);
      expect(
        before,
        greaterThan(0),
        reason: '盘上没有上一场的痕迹（${file.path}）⇒ ⇒ 上一段没写上',
      );

      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));

      final ProviderContainer container = ProviderScope.containerOf(
        tester.element(find.byType(MaterialApp)),
      );

      // ❷ **等读回** —— 启动读回是异步的（它不挡首屏）。
      bool inPanel = false;
      for (int i = 0; i < 40; i++) {
        await tester.pump(const Duration(milliseconds: 500));
        final List<LogEntry> logs = container.read(logServiceProvider).logs;
        if (logs.any((LogEntry e) => e.message.contains(marker))) {
          inPanel = true;
          break;
        }
      }
      expect(
        inPanel,
        isTrue,
        reason: '上一场的日志没回到面板 ⇒ ⇒ 启动读回那一格没通',
      );

      // ❸ **读回的那批不许被再写一遍** —— 等两个落盘周期再比。
      await tester.pump(const Duration(seconds: 7));
      final int after = await markerLines(file);
      expect(
        after,
        before,
        reason: '读回的内容被再写了一遍（$before ⇒ $after）⇒ ⇒ 接线顺序错了',
      );
    } catch (error) {
      failures.add('读回：$error');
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
