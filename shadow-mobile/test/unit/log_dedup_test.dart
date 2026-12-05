import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/log_service.dart';

/// **按错误类型去重 ＋ 节流**的判据（2026-12-05 那一刀）。
///
/// ## 这一刀钉住的是哪几件
///
/// ❶ **同一类失败合成一行**：第二次来的是同一个类型 ⇒ ⇒ 不新开一行 ⇒ ⇒
///    计数 +1、最后时间更新、**位置不动**（第一次那次的上下文才是因）。
/// ❷ **节流**：1 Hz 的节拍持续失败 100 次 ⇒ ⇒ 面板上**仍然只有一行** ⇒ ⇒
///    「刷屏」这一族被关掉。
/// ❸ **info／debug 不去重**：那是流水 ⇒ ⇒ 合行是另一种骗人。
/// ❹ **不同的正文不合并**：404 与 500 是两件事 ⇒ ⇒ 键里带正文。
/// ❺ **栈不进键**：同一个失败每次的栈行号都会变 ⇒ ⇒ 进了键就永远合不上。
void main() {
  final base = DateTime(2026, 12, 5, 21, 39, 12);

  LogEntry entry(
    int seconds, {
    required LogLevel level,
    required String tag,
    required String message,
    String? stack,
    LogSource source = LogSource.client,
  }) {
    return LogEntry(
      timestamp: base.add(Duration(seconds: seconds)),
      source: source,
      level: level,
      tag: tag,
      message: message,
      stack: stack,
    );
  }

  test('同一类失败合成一行：计数 +1、最后时间更新、位置不动', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'video_frame_collector', message: '抓帧失败'));
    service.addLog(entry(1, level: LogLevel.error, tag: 'video_frame_collector', message: '抓帧失败'));

    expect(service.state.logs, hasLength(1));
    final merged = service.state.logs.first;
    expect(merged.occurrences, 2);
    expect(merged.timestamp, base, reason: '第一次的时间不动 —— 报告的上下文取的是它前面那几行');
    expect(merged.lastSeen, base.add(const Duration(seconds: 1)));
  });

  test('节流：1 Hz 持续失败 100 次 ⇒ 面板上仍然只有一行', () {
    final service = LogService();
    for (var i = 0; i < 100; i++) {
      service.addLog(entry(i, level: LogLevel.error, tag: 'usb_audio_routing', message: 'USB 路由探测失败'));
    }

    expect(service.state.logs, hasLength(1));
    expect(service.state.logs.first.occurrences, 100);
  });

  test('不同的正文不合并（404 与 500 是两件事）', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'http', message: 'HTTP 404'));
    service.addLog(entry(1, level: LogLevel.error, tag: 'http', message: 'HTTP 500'));

    expect(service.state.logs, hasLength(2));
  });

  test('不同来源不合并（客户端错误与设备日志是两件事）', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'x', message: '同一条'));
    service.addLog(entry(
      1,
      level: LogLevel.error,
      tag: 'x',
      message: '同一条',
      source: LogSource.app,
    ));

    expect(service.state.logs, hasLength(2));
  });

  test('info 级不去重（流水不是失败）', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.info, tag: 'heartbeat', message: '心跳'));
    service.addLog(entry(1, level: LogLevel.info, tag: 'heartbeat', message: '心跳'));

    expect(service.state.logs, hasLength(2),
        reason: '流水合行是另一种骗人 —— 心跳要一条一条看得见');
  });

  test('warning 级也去重（告警也是失败）', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.warning, tag: 'reminder', message: '提醒没送出去'));
    service.addLog(entry(1, level: LogLevel.warning, tag: 'reminder', message: '提醒没送出去'));

    expect(service.state.logs, hasLength(1));
    expect(service.state.logs.first.occurrences, 2);
  });

  test('栈不进去重键（行号每次都变 ⇒ 进了就永远合不上）', () {
    final service = LogService();
    service.addLog(entry(
      0,
      level: LogLevel.error,
      tag: 'x',
      message: '同一条',
      stack: '#0 frame one',
    ));
    service.addLog(entry(
      1,
      level: LogLevel.error,
      tag: 'x',
      message: '同一条',
      stack: '#0 frame two',
    ));

    expect(service.state.logs, hasLength(1));
  });
}
