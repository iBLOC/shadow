import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:logging/logging.dart';
import 'package:shadow_mobile/providers/log_provider.dart';
import 'package:shadow_mobile/services/error_reporter.dart';
import 'package:shadow_mobile/services/log_service.dart';

/// **显式分组 ＋ 量词规则 ＋ 启动窗口兜住**（2026-12-06 那一刀）。
///
/// ## ❶ 显式分组（dedupGroup）
///
/// 上游原文**每次都不一样**（「删除模型失败：xxx」）⇒ ⇒ 归一化管不了 ⇒ ⇒
/// 键每次都不同 ⇒ ⇒ 合不上 ⇒ ⇒ 调用点自己声明「这一族是同一件事」。
///
/// ## ❷ 量词规则
///
/// 「overflowed by 42 pixels」「第 3 次」⇒ ⇒ 数字后面跟着**量词／单位**
/// ⇒ ⇒ 那个数字是变量 ⇒ ⇒ 抹掉 ⇒ ⇒ 合成一行。⚠️ 白名单**窄** ⇒ ⇒
/// 「HTTP 404」与「HTTP 500」**仍是两件事**。
///
/// ## ❸ 启动窗口
///
/// 面板**还没装上**时报出来的失败 ⇒ ⇒ 以前只进控制台 ⇒ ⇒ 用户拿不到
/// ⇒ ⇒ 现在**先兜住**，装上之后**排空** ⇒ ⇒ 启动那一段的失败不丢。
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
    ErrorReporter.uninstall();
  });

  Future<void> flush() async {
    await Future<void>.delayed(Duration.zero);
  }

  test('显式分组：没给分组 ⇒ 仍按正文判（两段原文是两件事）', () async {
    ErrorReporter.report(tag: 'model_delete', error: '第一次的原文');
    ErrorReporter.report(tag: 'model_delete', error: '完全不同的另一段原文');
    await flush();

    final logs = container.read(logServiceProvider.notifier).state.logs;
    expect(logs.where((l) => l.tag == 'model_delete'), hasLength(2),
        reason: '没给分组 ⇒ ⇒ 仍然按正文判 ⇒ ⇒ 两段原文是两件事');
  });

  test('显式分组：同一个分组 ⇒ 合成一行（×2）', () async {
    ErrorReporter.report(
      tag: 'model_delete',
      error: '第一次的原文',
      dedupGroup: 'model-delete:llm/qwen3-0.6b',
    );
    ErrorReporter.report(
      tag: 'model_delete',
      error: '完全不同的另一段原文',
      dedupGroup: 'model-delete:llm/qwen3-0.6b',
    );
    await flush();

    final logs = container.read(logServiceProvider.notifier).state.logs;
    final merged = logs.where((l) => l.tag == 'model_delete').toList();
    expect(merged, hasLength(1));
    expect(merged.first.occurrences, 2);
    expect(merged.first.message, contains('第一次的原文'),
        reason: '合行只改「身份判定」⇒ ⇒ 面板上仍是第一次那条的原话');
  });

  test('显式分组：不同分组 ⇒ 不合（不同的模型是两件事）', () async {
    ErrorReporter.report(tag: 'model_delete', error: 'a', dedupGroup: 'model-delete:A');
    ErrorReporter.report(tag: 'model_delete', error: 'b', dedupGroup: 'model-delete:B');
    await flush();

    final logs = container.read(logServiceProvider.notifier).state.logs;
    expect(logs.where((l) => l.tag == 'model_delete'), hasLength(2));
  });

  test('量词规则：溢出像素不同 ⇒ 合成一行', () {
    final service = LogService();
    service.addLog(LogEntry(
      timestamp: DateTime(2026, 12, 6),
      source: LogSource.client,
      level: LogLevel.error,
      tag: 'flutter',
      message: 'A RenderFlex overflowed by 42 pixels on the right.',
    ));
    service.addLog(LogEntry(
      timestamp: DateTime(2026, 12, 6),
      source: LogSource.client,
      level: LogLevel.error,
      tag: 'flutter',
      message: 'A RenderFlex overflowed by 43 pixels on the right.',
    ));

    expect(service.state.logs, hasLength(1),
        reason: '像素数是每次都会变的那个量 ⇒ ⇒ 同一件事 ⇒ ⇒ 合成一行');
    expect(service.state.logs.first.occurrences, 2);
  });

  test('量词规则：中文「第 N 次」⇒ 合成一行', () {
    expect(LogEntry.normalizeForKey('第 3 次重试失败'), '第 <n> 次重试失败');
  });

  test('量词规则：状态码**不抹**（404 与 500 仍是两件事）', () {
    expect(LogEntry.normalizeForKey('HTTP 404 Not Found'), 'HTTP 404 Not Found');
    expect(LogEntry.normalizeForKey('HTTP 500'), 'HTTP 500');
  });

  test('启动窗口：装面板之前报的失败 ⇒ 装上之后仍在面板里', () async {
    ErrorReporter.uninstall();
    ErrorReporter.report(tag: 'boot:AppConfigService.init', error: '启动期失败：配置读不出来');

    final bootContainer = ProviderContainer();
    final bootSub = wireDartLoggingIntoLogPanel(bootContainer);
    await Future<void>.delayed(Duration.zero);

    final logs = bootContainer.read(logServiceProvider.notifier).state.logs;
    expect(logs.any((l) => l.message.contains('启动期失败')), isTrue,
        reason: '启动那一段的失败以前只进控制台 ⇒ ⇒ 用户拿不到 ⇒ ⇒ 现在兜住');

    await bootSub.cancel();
    bootContainer.dispose();
    ErrorReporter.uninstall();
    // 把本用例的接线补回来（tearDown 会再卸一次，幂等）。
    subscription = wireDartLoggingIntoLogPanel(container);
  });
}
