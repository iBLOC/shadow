import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:logging/logging.dart';

import '../services/error_reporter.dart';
import '../services/log_persistence.dart';
import '../services/log_service.dart';
import '../utils/build_phase_guard.dart';

final logServiceProvider = StateNotifierProvider<LogService, LogState>((ref) {
  return LogService();
});

final filteredLogsProvider = Provider<List<LogEntry>>((ref) {
  final logState = ref.watch(logServiceProvider);
  return logState.filteredLogs;
});

/// 把 Dart 侧 package:logging 的全部记录接进日志面板（设置 → 高级 → 日志）。
///
/// App 里几十个 Notifier / Service 都在用 `Logger('…')` 打运行时日志
/// （大脑启动、模型路由、错误降级…），但 logging 包默认没有监听者 ——
/// 这些日志此前哪儿也不去。面板此前唯一的数据源是被 MIUI 封锁的
/// app-uid logcat（挂死且零输出），因此永远空白。
///
/// 放在 main() 里用 **app 生命周期的 [ProviderContainer]** 调用一次；
/// 返回订阅仅供测试管理生命周期，App 内不取消。
/// 把**错误**接进日志面 —— 「每一个 error 都要能在日志里看到」的那一刀。
///
/// ## 这一格接住了什么
///
/// ❶ **界面层弹出来的错误**（ErrorReporter.notify）—— 用户看得见的那一条，
///    日志面里**同一条**（含栈）⇒ ⇒ 两处不再是两套事实。
/// ❷ **没被接住的错误**（框架 build/layout 错误、引擎异步 uncaught）——
///    ErrorReporter.installGlobalHandlers 装的那两个钩子 ⇒ ⇒ 「界面没弹
///    提示」不再等于「没出错」。
///
/// ## ⚠️ 为什么装在这儿而不是 main.dart
///
/// main.dart 本刀动手前**带着兄弟在飞的改动**（NoticeDock／TTS 默认腿那一批）
/// ⇒ ⇒ 按路径不碰它 ⇒ ⇒ 挂在启动**已经调用的**这个函数里
/// （main() → wireDartLoggingIntoLogPanel(container)，在 runApp 之前）
/// ⇒ ⇒ 全局钩子装得比第一帧还早 ⇒ ⇒ 一行 main.dart 都不动。
///
/// ## ⚠️ 为什么写入走 runOutsideBuild
///
/// 写 provider state = 改 provider ⇒ ⇒ 落在 widget 构建期会炸
/// （runOutsideBuild 的注释里有真机读数）⇒ ⇒ 与 Dart logging 那一路
/// **同一个坑** ⇒ ⇒ 同一个解法。
void installErrorReporting(ProviderContainer container) {
  ErrorReporter.install(
    sink: (report) {
      runOutsideBuild(() {
        container.read(logServiceProvider.notifier).addLog(
              LogEntry(
                timestamp: report.timestamp,
                source: LogSource.client,
                level: LogLevel.error,
                tag: report.tag,
                message: report.message,
                stack: report.stackText.isEmpty ? null : report.stackText,
                dedupGroup: report.dedupGroup,
              ),
            );
      });
    },
  );
}

/// 把 Dart 侧 package:logging 的全部记录接进日志面板（设置 → 高级 → 日志）。
///
/// App 里几十个 Notifier / Service 都在用 Logger('…') 打运行时日志
/// （大脑启动、模型路由、错误降级…），但 logging 包默认没有监听者 ——
/// 这些日志此前哪儿也不去。面板此前唯一的数据源是被 MIUI 封锁的
/// app-uid logcat（挂死且零输出），因此永远空白。
///
/// 放在 main() 里用 **app 生命周期的 [ProviderContainer]** 调用一次；
/// 返回订阅仅供测试管理生命周期，App 内不取消。
StreamSubscription<LogRecord> wireDartLoggingIntoLogPanel(
  ProviderContainer container,
) {
  // ⚠️ **错误那一路也在这里装** —— 见上面 installErrorReporting 的理由
  // （main.dart 有兄弟在飞面 ⇒ ⇒ 挂在启动已经调用的这个函数里）。
  installErrorReporting(container);

  // ⚠️ **落盘**（崩溃那一族）—— 上一场的日志在面板里还在 ⇒ ⇒ 用户能复制给
  // agent ⇒ ⇒ 「App 崩了，日志也没了」那一族才算补上。
  //
  // ⚠️ **顺序要紧**：**先读回**（读回的那批**不再落盘**）⇒ ⇒ **再挂上**
  // ⇒ ⇒ 否则每开一次 App 就把上一场的内容再写一遍 ⇒ ⇒ 盘上全是重复。
  //
  // ⚠️ **落盘失败不许把 App 带崩** ⇒ ⇒ 整块包在 try 里 ⇒ ⇒ 没有落盘
  // 也照常用（面板只是回到「只在内存里」那一档）。
  unawaited(() async {
    try {
      final service = container.read(logServiceProvider.notifier);
      final persistence = await LogPersistence.open();
      for (final entry in persistence.restored) {
        service.addLog(entry);
      }
      service.attachPersistence(
        onLog: persistence.append,
        onClear: persistence.clear,
        // ⚠️ **失败那族当场写下去** —— 异步写盘在**猝死**时可能什么都没写
        // ⇒ ⇒ 「崩溃前的最后几行」（取证对象）会丢 ⇒ ⇒ 失败那族同步写
        // ⇒ ⇒ 流水仍旧按批异步写（它们不是取证对象）。
        onUrgent: (entry) {
          persistence.append(entry);
          persistence.flushSync();
        },
      );
    } catch (e) {
      debugPrint('[log panel] persistence setup failed: $e');
    }
  }());

  return Logger.root.onRecord.listen((record) {
    // ⚠️ `Logger.root.onRecord` 是**同步**广播流（package:logging 用
    // `StreamController.broadcast(sync: true)`）⇒ 记录一产生就**当场**回调。
    //
    // 而 App 里有人在 **build 里**打日志 —— go_router 就是其中一个
    // （`new GoRouter` → `_onRoutingTableChanged` → `log()`）⇒ 回调会
    // 落在 build 期 ⇒ 此时改 provider 会被 Riverpod 判成
    // 「在 widget 树构建期间改 provider」⇒ 整个 App 打断。
    //
    // 真实踩过：2026-11-01 真机（小米 2106118C）App 死在第一次 build。
    // ⇒ 这里把**读 + 写**整块挪到 build 期之外。
    runOutsideBuild(() {
      try {
        container.read(logServiceProvider.notifier).addDartLog(
              record.loggerName,
              record.level.name,
              record.message,
              record.error?.toString(),
            );
      } catch (e) {
        // 日志面板**不许**把 App 带崩（容器已销毁等）。
        // ignore: avoid_print
        print('log panel write failed: $e');
      }
    });
  });
}
