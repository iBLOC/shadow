// 真机读数（猝死段）—— 「进程猝死时，取证对象还在不在」那一格。
//
// ## 这一段要量的是什么
//
// 上一刀证了「进程被杀之后日志还在」—— 但那是**被杀**（am force-stop）：
// 进程是**好好退**的 ⇒ ⇒ 那些行早已被定时器刷到盘上 ⇒ ⇒ **没量到猝死**。
//
// ⚠️ **猝死（SIGKILL／native 崩溃）时，异步写盘可能什么都没写下去**
// ⇒ ⇒ 「崩溃前的最后几行」—— 那恰恰是**取证对象** —— 会丢。
// ⇒ ⇒ 这一段在真机上**自己 SIGKILL 自己** ⇒ ⇒ 任何钩子都不会跑
// ⇒ ⇒ 定时器也没机会跑 ⇒ ⇒ 这就是最狠的那种死法。
//
// ## 判据在**盘上**，不在退出码上
//
// ⚠️ 这一段跑完，**App 已经死了** ⇒ ⇒ drive 的 VM service 断 ⇒ ⇒
// **退出码必然非 0** ⇒ ⇒ 那是**预期**，不是失败
// ⇒ ⇒ 结论由 host 侧读盘给（见 scripts/verify-log-persistence-crash-on-device.ps1）。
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

/// **失败那条**（取证对象）—— 走「立刻落盘」⇒ ⇒ 当场就在盘上。
const String crashErrorMarker = 'IBLOC_PERSIST_CRASH_ERROR_V1';

/// **流水那条** —— 只进队列 ⇒ ⇒ 等那一批才落盘 ⇒ ⇒ 猝死时随进程一起没。
const String crashInfoMarker = 'IBLOC_PERSIST_CRASH_INFO_V1';

void main() {
  final IntegrationTestWidgetsFlutterBinding binding =
      IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  binding.framePolicy = LiveTestWidgetsFlutterBindingFramePolicy.fullyLive;

  testWidgets('真机：自己 SIGKILL 自己 ⇒ ⇒ 失败那条已在盘上、流水那条没了', (tester) async {
    app.main();
    await tester.pump();
    await tester.pump(const Duration(seconds: 3));

    final ProviderContainer container = ProviderScope.containerOf(
      tester.element(find.byType(MaterialApp)),
    );
    final LogService service = container.read(logServiceProvider.notifier);

    final Directory dir = await getApplicationDocumentsDirectory();
    final File file = File('${dir.path}/${LogPersistence.currentName}');

    // ❶ **探针**：失败那条写进去 ⇒ ⇒ 看它上不上盘。
    //    （落盘钩子是**异步**挂上的 ⇒ ⇒ 挂上之前写的不会落盘 ⇒ ⇒ 得等。）
    bool onDisk = false;
    for (int i = 0; i < 40; i++) {
      service.addLog(
        LogEntry(
          timestamp: DateTime.now(),
          source: LogSource.client,
          level: LogLevel.error,
          tag: 'device-crash-test',
          message: crashErrorMarker,
        ),
      );
      await tester.pump(const Duration(milliseconds: 300));
      if (await file.exists()) {
        final String text = await file.readAsString();
        onDisk = text.contains(crashErrorMarker);
        if (onDisk) break;
      }
    }
    expect(
      onDisk,
      isTrue,
      reason: '失败那条都没落盘 ⇒ ⇒ 落盘钩子没挂上（这一段就白跑了）',
    );

    // ❷ **流水那条** —— 只进队列（那一批 3 秒后才落）。
    service.addLog(
      LogEntry(
        timestamp: DateTime.now(),
        source: LogSource.client,
        level: LogLevel.info,
        tag: 'device-crash-test',
        message: crashInfoMarker,
      ),
    );

    // ❸ **立刻自杀** —— SIGKILL ⇒ ⇒ 钩子不跑、定时器也不跑。
    //    ⚠️ 中间**不许** await ⇒ ⇒ 定时器不可能在中间刷出去。
    Process.killPid(pid, ProcessSignal.sigkill);
    // ⚠️ 下面这行**不会**执行（进程已经没了）—— 只是让静态分析闭嘴。
    await tester.pump(const Duration(seconds: 1));
  });
}
