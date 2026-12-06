import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/log_service.dart';

/// **去重键的归一化**（2026-12-06 那一刀）。
///
/// ## 病根
///
/// 上一刀的键＝来源｜级别｜tag｜**正文原文** ⇒ ⇒ 正文里只要带一个会变的
/// 数字（端口／耗时／分片序号／行号）⇒ ⇒ **每次的键都不同** ⇒ ⇒ 合不上
/// ⇒ ⇒ 「刷屏」那一格在真实世界里根本没被关掉。
///
/// ## 这一刀钉住的是哪几件
///
/// ❶ **数字不同 ⇒ 合一行**（同一类失败，只是那个数字变了）。
/// ❷ **UUID／长 hash／ISO 时间不同 ⇒ 合一行**。
/// ❸ **归一化只动「键」，不动「正文」** —— 面板与报告里显示的仍是
///    **第一次那条的原话**（含那个数字）⇒ ⇒ 不改用户看见的任何一句话。
/// ❹ **不同类失败仍然不合**（404 与 500 是两件事）。
void main() {
  final base = DateTime(2026, 12, 6, 9, 12, 3);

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

  test('正文里的数字不同 ⇒ 合一行（同一类失败，变的只是那个数字）', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'usb_audio', message: 'USB 路由探测失败 (port=1201)'));
    service.addLog(entry(1, level: LogLevel.error, tag: 'usb_audio', message: 'USB 路由探测失败 (port=1202)'));

    expect(service.state.logs, hasLength(1),
        reason: '数字是「每次都变」的那一格 ⇒ ⇒ 不抹掉就永远合不上');
    expect(service.state.logs.first.occurrences, 2);
  });

  test('耗时不同 ⇒ 合一行', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'http', message: '拉模型目录超时 (1200ms)'));
    service.addLog(entry(1, level: LogLevel.error, tag: 'http', message: '拉模型目录超时 (8400ms)'));

    expect(service.state.logs, hasLength(1));
  });

  test('分片序号不同 ⇒ 合一行（model-00001-of-00003 与 00002-of-00003 是同一件事）', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'pull', message: '分片下载失败 model-00001-of-00003.safetensors'));
    service.addLog(entry(1, level: LogLevel.error, tag: 'pull', message: '分片下载失败 model-00002-of-00003.safetensors'));

    expect(service.state.logs, hasLength(1));
  });

  test('UUID 不同 ⇒ 合一行', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'session', message: '会话同步失败 3f2504e0-4f89-41d3-9a0c-0305e82c3301'));
    service.addLog(entry(1, level: LogLevel.error, tag: 'session', message: '会话同步失败 9c858901-8a57-4791-81fe-4c455b099bc9'));

    expect(service.state.logs, hasLength(1));
  });

  test('长 hash 不同 ⇒ 合一行', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'model', message: '权重校验失败 sha256=a1b2c3d4e5f60718293a4b5c6d7e8f90'));
    service.addLog(entry(1, level: LogLevel.error, tag: 'model', message: '权重校验失败 sha256=0f1e2d3c4b5a69788796a5b4c3d2e1f0'));

    expect(service.state.logs, hasLength(1));
  });

  test('ISO 时间不同 ⇒ 合一行', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'clock', message: '会话时钟回拨 at 2026-12-06T09:12:03.123Z'));
    service.addLog(entry(1, level: LogLevel.error, tag: 'clock', message: '会话时钟回拨 at 2026-12-06T09:12:09.987Z'));

    expect(service.state.logs, hasLength(1));
  });

  test('归一化只动键不动正文（面板里仍是第一次那条的原话）', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'usb_audio', message: 'USB 路由探测失败 (port=1201)'));
    service.addLog(entry(1, level: LogLevel.error, tag: 'usb_audio', message: 'USB 路由探测失败 (port=1202)'));

    expect(service.state.logs.first.message, contains('1201'),
        reason: '合行只发生在「身份判定」这一层 ⇒ ⇒ 用户看见的那句话一个字都不改');
  });

  test('不同类失败仍然不合（404 与 500 是两件事）', () {
    final service = LogService();
    service.addLog(entry(0, level: LogLevel.error, tag: 'http', message: 'HTTP 404'));
    service.addLog(entry(1, level: LogLevel.error, tag: 'http', message: 'HTTP 500'));

    expect(service.state.logs, hasLength(2));
  });

  test('归一化把数字抹成 <n>、uuid 抹成 <id>、长 hex 抹成 <hex>、时间抹成 <ts>', () {
    expect(LogEntry.normalizeForKey('port=1201'), 'port=<n>');
    expect(
      LogEntry.normalizeForKey('id 3f2504e0-4f89-41d3-9a0c-0305e82c3301'),
      'id <id>',
    );
    expect(
      LogEntry.normalizeForKey('sha256=a1b2c3d4e5f60718293a4b5c6d7e8f90'),
      'sha256=<hex>',
    );
    expect(
      LogEntry.normalizeForKey('at 2026-12-06T09:12:03.123Z'),
      'at <ts>',
    );
  });

  test('**状态码那种数字不抹**（404 与 500 是两件事 ⇒ ⇒ 不许合成一条）', () {
    expect(LogEntry.normalizeForKey('HTTP 404'), 'HTTP 404');
    expect(LogEntry.normalizeForKey('HTTP 500'), 'HTTP 500');
    expect(LogEntry.normalizeForKey('sha256=a1b2c3d4e5f60718293a4b5c6d7e8f90'),
        'sha256=<hex>',
        reason: '字母后面的短数字是固定词（sha256），不是每次变的变量');
  });
}
