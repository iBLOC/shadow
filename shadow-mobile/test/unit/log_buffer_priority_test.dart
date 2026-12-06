import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/log_service.dart';

/// **流水的淘汰优先级**（2026-12-06 那一刀定的口径）。
///
/// ## 病根
///
/// 上一刀的口径是「info／debug 一律不去重」⇒ ⇒ 流水仍是一条一条 ⇒ ⇒
/// 缓冲（上限 [LogState.maxLogs]）被流水占满 ⇒ ⇒ **淘汰时按最旧走**
/// ⇒ ⇒ **真正的失败被流水挤掉** ⇒ ⇒ 面板上「一条错都看不见」。
///
/// ## 这一刀钉住的是哪几件
///
/// ❶ **失败先到、流水后灌 ⇒ 失败仍在**（⚠️ 判据必须让错误**先到** ——
///    错误是**后到**的话，它在队首，**任何**淘汰策略都碰不到它 ⇒ ⇒
///    那种判据**不承重**）。
/// ❷ **淘汰的是最旧的那条流水** ⇒ ⇒ 上下文还在。
/// ❸ **warning 也算失败那一族**（告警不许被流水挤掉）。
/// ❹ **灌满两轮缓冲，失败那一族仍在** ⇒ ⇒ 流水全被淘汰也不动它。
void main() {
  final base = DateTime(2026, 12, 6, 9, 30, 0);

  LogEntry entry(
    int seconds, {
    required LogLevel level,
    required String tag,
    required String message,
  }) {
    return LogEntry(
      timestamp: base.add(Duration(seconds: seconds)),
      source: LogSource.client,
      level: level,
      tag: tag,
      message: message,
    );
  }

  test('失败先到、流水后灌 ⇒ 失败仍在（流水刷屏挤不掉失败）', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'brain', message: '大脑起不来'));
    for (var i = 0; i < LogState.maxLogs; i++) {
      service.addLog(entry(i + 1, level: LogLevel.info, tag: 'heartbeat', message: '心跳 #$i'));
    }

    expect(service.state.logs, hasLength(LogState.maxLogs));
    expect(service.state.logs.any((l) => l.message == '大脑起不来'), isTrue,
        reason: '它是最老的一条 ⇒ ⇒ 按最旧淘汰的话第一个死的就是它 ⇒ ⇒ 这一条才承重');
  });

  test('淘汰的是最旧的那条流水 ⇒ 上下文还在', () {
    final service = LogService();
    for (var i = 0; i < LogState.maxLogs; i++) {
      service.addLog(entry(i, level: LogLevel.info, tag: 'heartbeat', message: '心跳 #$i'));
    }
    service.addLog(entry(9999, level: LogLevel.info, tag: 'heartbeat', message: '最新一条'));

    expect(service.state.logs.any((l) => l.message == '心跳 #0'), isFalse,
        reason: '最旧的那条流水先走');
    expect(service.state.logs.any((l) => l.message == '心跳 #1'), isTrue);
    expect(service.state.logs.first.message, '最新一条');
  });

  test('warning 也算失败那一族（告警不许被流水挤掉）', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.warning, tag: 'reminder', message: '提醒没送出去'));
    for (var i = 0; i < LogState.maxLogs; i++) {
      service.addLog(entry(i + 1, level: LogLevel.info, tag: 'heartbeat', message: '心跳 #$i'));
    }

    expect(service.state.logs.any((l) => l.message == '提醒没送出去'), isTrue);
  });

  test('灌满两轮缓冲 ⇒ 失败那一族仍在（流水全被淘汰也不动它）', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'brain', message: '大脑起不来'));
    for (var i = 0; i < LogState.maxLogs * 2; i++) {
      service.addLog(entry(i + 1, level: LogLevel.info, tag: 'heartbeat', message: '心跳 #$i'));
    }

    expect(service.state.logs, hasLength(LogState.maxLogs));
    expect(service.state.logs.any((l) => l.message == '大脑起不来'), isTrue,
        reason: '只要还有流水可淘汰，失败就不动');
    expect(service.state.logs.where((l) => l.level == LogLevel.info), hasLength(LogState.maxLogs - 1));
  });
}
