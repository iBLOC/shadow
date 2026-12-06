import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/error_reporter.dart';
import 'package:shadow_mobile/services/log_service.dart';

/// **存储放大那一格**（2026-12-07 那一刀）—— 用户逐字：「日志主要是在出问题时
/// 可以复制并由 agent 来解决 bug 使用的，不带栈应该也可以定位到问题，主要是
/// 存储的数量应该大一些」。
///
/// ## 这一刀钉住的是哪几件
///
/// ❶ **条数上限抬到 10 000**（1 000 ⇒ ⇒ 十几分钟 ⇒ ⇒ 几小时后上下文早没了）。
/// ❷ **总量上限兜住** —— 「条数大」与「内存有界」必须**同时**成立，否则
///    手机上那一下 OOM ⇒ ⇒ **日志全丢**（比存少一点更坏）。
/// ❸ **单条截断留痕** —— 一条巨型失败不许吃掉整个缓冲；截断了要**写明**。
/// ❹ **失败那一族在大缓冲下仍然不被流水挤掉**。
/// ❺ **报告的上下文 20 行** —— 「不带栈也能定位问题」靠的就是**出错前那几行**。
/// ❻ **报告抬头带「缓冲里一共存了多少」**。
void main() {
  final base = DateTime(2026, 12, 7, 0, 20, 0);

  LogEntry entry(
    int seconds, {
    required LogLevel level,
    required String tag,
    required String message,
    String? stack,
  }) {
    return LogEntry(
      timestamp: base.add(Duration(seconds: seconds)),
      source: LogSource.client,
      level: level,
      tag: tag,
      message: message,
      stack: stack,
    );
  }

  int totalChars(List<LogEntry> logs) {
    var total = 0;
    for (final e in logs) {
      total += e.message.length + (e.stack?.length ?? 0);
    }
    return total;
  }

  test('条数上限抬到 10 000（1 000 条按 1 Hz 只够十几分钟）', () {
    expect(LogState.maxLogs, 10000);
  });

  test('2 000 条流水都还在（旧上限 1 000 会被截掉一半）', () {
    final service = LogService();
    for (var i = 0; i < 2000; i++) {
      service.addLog(entry(i, level: LogLevel.info, tag: 'tick', message: '心跳 $i'));
    }

    expect(service.state.logs, hasLength(2000),
        reason: '存量大 ⇒ ⇒ 出错时「那件事前面的上下文」还在 ⇒ ⇒ agent 少问一轮');
  });

  test('总量上限兜住 ⇒ 巨型正文灌满时总量回落', () {
    final service = LogService();
    final big = 'x' * 3900;
    for (var i = 0; i < 1000; i++) {
      service.addLog(entry(i, level: LogLevel.info, tag: 'big', message: big));
    }

    expect(totalChars(service.state.logs), lessThanOrEqualTo(LogState.maxTotalChars),
        reason: '「条数大」与「内存有界」必须同时成立 ⇒ ⇒ 否则手机上那一下 OOM ⇒ ⇒ 日志全丢');
    expect(service.state.logs.length, lessThan(1000),
        reason: '超预算的旧条目被淘汰了');
  });

  test('单条正文超上限 ⇒ 截断**并留痕**', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'x', message: 'y' * 10000));

    final message = service.state.logs.first.message;
    expect(message.length, lessThanOrEqualTo(LogState.maxMessageChars + 40));
    expect(message, contains('正文已截断'),
        reason: '截断了要写明 ⇒ ⇒ 不许让人以为那就是完整原文');
  });

  test('单条栈超上限 ⇒ 截断**并留痕**（栈是锦上添花）', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'x', message: 'm', stack: 's' * 5000));

    final stack = service.state.logs.first.stack!;
    expect(stack.length, lessThanOrEqualTo(LogState.maxStackChars + 40));
    expect(stack, contains('栈已截断'));
  });

  test('大缓冲下失败那一族仍然不被流水挤掉', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'brain', message: '大脑起不来'));
    for (var i = 0; i < 5000; i++) {
      service.addLog(entry(i + 1, level: LogLevel.info, tag: 'tick', message: '心跳 $i'));
    }

    expect(service.state.logs.any((l) => l.message == '大脑起不来'), isTrue);
  });

  test('报告带**20 行上下文**（不带栈也能定位问题靠的就是它）', () {
    // ⚠️ **日志是「新→旧」**（index 0 ＝ 最新）⇒ ⇒ 上下文在**后面**。
    final logs = <LogEntry>[
      entry(100, level: LogLevel.error, tag: 'brain', message: '大脑起不来'),
      ...List.generate(
        30,
        (i) => entry(i, level: LogLevel.info, tag: 'ctx', message: 'ctx${29 - i}'),
      ),
    ];

    final report = formatErrorReport(logs: logs);
    expect(report, contains('ctx29'));
    expect(report, contains('ctx10'), reason: '第 20 行上下文在');
    expect(report, isNot(contains('ctx09')), reason: '第 21 行不在（上限就是 20）');
    expect(report, contains('Context (20 lines before):'));
  });

  test('报告抬头带「缓冲里一共存了多少」', () {
    final logs = <LogEntry>[
      entry(0, level: LogLevel.error, tag: 'x', message: '出错了'),
    ];
    final report = formatErrorReport(logs: logs);

    expect(report, contains('Stored logs: 1 / ${LogState.maxLogs}'));
  });
}
