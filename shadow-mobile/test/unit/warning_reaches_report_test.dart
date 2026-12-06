import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:logging/logging.dart';
import 'package:shadow_mobile/providers/log_provider.dart';
import 'package:shadow_mobile/services/error_reporter.dart';
import 'package:shadow_mobile/services/log_service.dart';

/// **「warning 进了日志面」这个前提，被钉成判据**（2026-12-06 那一刀）。
///
/// ## 为什么要有这一刀
///
/// 上一刀收了两族（error ＋ warning）⇒ ⇒ 但那一条**前提**当时是**口头**的：
/// 「warning 是不是真的都进了日志面？」⇒ ⇒ 口头的前提不算前提 ⇒ ⇒
/// 留成欠账。
///
/// ## 这一刀钉住的是哪几件
///
/// ❶ **`Logger.warning` ⇒ 进日志面**（真走那条接线：`Logger.root.onRecord`
///    → `addDartLog` → `LogService`）⇒ ⇒ 前提**可证**。
/// ❷ **⇒ 进可复制报告**（用户要粘给 agent 的那份文本里真的有它）。
/// ❸ **info 不进报告**（只有失败那一族进 ⇒ ⇒ 报告不是流水）。
void main() {
  late ProviderContainer container;
  late StreamSubscription<LogRecord> subscription;

  setUp(() {
    container = ProviderContainer();
    subscription = wireDartLoggingIntoLogPanel(container);
  });

  tearDown(() async {
    await subscription.cancel();
    container.dispose();
    // ⚠️ 全局钩子不还原 ⇒ ⇒ 会漏到别的用例里（ErrorReporter 自带卸载口）。
    ErrorReporter.uninstall();
  });

  Future<void> flush() async {
    // 写入走的是 runOutsideBuild（微任务）⇒ ⇒ 让出一轮事件循环。
    await Future<void>.delayed(Duration.zero);
  }

  test('Logger.warning ⇒ 进日志面 ⇒ 进可复制报告', () async {
    Logger('probe').warning('样板：这条告警必须出现在报告里');

    await flush();

    final logs = container.read(logServiceProvider.notifier).state.logs;
    expect(logs.any((l) => l.level == LogLevel.warning), isTrue,
        reason: '前提：package:logging 的 WARNING 必须落到日志面');
    expect(logs.any((l) => l.message.contains('样板')), isTrue);

    final report = formatErrorReport(logs: logs);
    expect(report.contains('样板'), isTrue,
        reason: '用户要粘给 agent 的那份文本里必须有它');
    expect(report, contains('warnings'));
  });

  test('info 不进报告（报告是失败清单，不是流水）', () async {
    Logger('probe').info('样板：这条流水不进报告');

    await flush();

    final logs = container.read(logServiceProvider.notifier).state.logs;
    expect(logs.any((l) => l.message.contains('流水不进报告')), isTrue);
    expect(formatErrorReport(logs: logs), isNot(contains('流水不进报告')));
  });

  test('warning 也会被合成一行（×N）⇒ ⇒ 报告里带次数', () async {
    Logger('probe').warning('样板：重复的告警');
    await flush();
    Logger('probe').warning('样板：重复的告警');
    await flush();

    final logs = container.read(logServiceProvider.notifier).state.logs;
    final merged = logs.where((l) => l.message.contains('重复的告警')).toList();
    expect(merged, hasLength(1));
    expect(merged.first.occurrences, 2);
    expect(formatErrorReport(logs: logs), contains('×2'));
  });
}
