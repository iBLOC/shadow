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

/// **真机读数（第一段）** —— 「面板里那条失败 ⇒ ⇒ 真的落到真机目录的盘上」。
///
/// ⚠️ 这一段**只**证「写」：走 App 自己的那条路（面板 ⇒ addLog ⇒ 落盘钩子
/// ⇒ ⇒ 真机 app_flutter 目录里的文件）⇒ ⇒ 那一格在**真设备**上成立。
///
/// ⚠️ **第二段在另一个文件**（`log_persistence_device_readback_test.dart`）：
/// 那一段证「读回」—— 进程被**真的**杀掉之后重开 ⇒ ⇒ 上一场的那条回到面板里。
/// 两段之间必须**真的** `am force-stop` ⇒ ⇒ 它们**不能**在同一个测试进程里
/// （杀了自己就断 ⇒ ⇒ 那不是「重启」，那是「自杀」）。
const String marker = 'IBLOC_PERSIST_DEVICE_MARKER_V1';

/// 盘上带**标记**的那几行有几条。
Future<int> markerLines(File file) async {
  if (!await file.exists()) return 0;
  final String text = await file.readAsString();
  return text.split('\n').where((String l) => l.contains(marker)).length;
}

void main() {
  final IntegrationTestWidgetsFlutterBinding binding =
      IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  // ⚠️ **fullyLive** —— 否则帧被 binding 跳过 ⇒ ⇒ 布局永远不落地。
  binding.framePolicy = LiveTestWidgetsFlutterBindingFramePolicy.fullyLive;

  final List<String> failures = <String>[];

  testWidgets('真机：面板里那条失败 ⇒ ⇒ 真的落到真机目录的盘上', (tester) async {
    try {
      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));

      final ProviderContainer container = ProviderScope.containerOf(
        tester.element(find.byType(MaterialApp)),
      );
      final LogService service = container.read(logServiceProvider.notifier);

      final Directory dir = await getApplicationDocumentsDirectory();
      final File file = File('${dir.path}/${LogPersistence.currentName}');

      // ❶ **先确认落盘那一段接上了** —— 钩子挂上之前写的日志不会落盘
      // ⇒ ⇒ 反复写同一条（去重只影响面板，**落盘在去重之前**）
      // ⇒ ⇒ 直到它真的上盘。
      int onDisk = 0;
      for (int i = 0; i < 40; i++) {
        service.addLog(
          LogEntry(
            timestamp: DateTime.now(),
            source: LogSource.client,
            level: LogLevel.error,
            tag: 'device-persist-test',
            message: marker,
          ),
        );
        await tester.pump(const Duration(milliseconds: 500));
        onDisk = await markerLines(file);
        if (onDisk > 0) break;
      }
      expect(
        onDisk,
        greaterThan(0),
        reason: '标记没落到盘上（${file.path}）⇒ ⇒ 落盘链断在 App 内部',
      );

      // ❷ **盘上那一份是真 JSONL** —— 一行一条、字段齐 ⇒ ⇒ 不是乱码。
      final List<String> lines = (await file.readAsString())
          .split('\n')
          .where((String l) => l.trim().isNotEmpty)
          .toList();
      expect(lines, isNotEmpty, reason: '盘上是空的');
      expect(
        lines.first.contains('"timestamp"'),
        isTrue,
        reason: '盘上那行不是日志 JSON ⇒ ⇒ 写进去的不是日志',
      );
    } catch (error) {
      failures.add('写盘：$error');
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
