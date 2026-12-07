import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/log_persistence.dart';
import 'package:shadow_mobile/services/log_service.dart';

/// **分级落盘**（2026-12-07 那一刀）—— 「猝死时不丢取证对象」那一格。
///
/// ## 这一刀钉住的是哪几件
///
/// ❶ **失败那族（error／warning）走「立刻落盘」通道** ⇒ ⇒ **当场**写下去。
/// ❷ **流水（info／debug）仍走批量通道** ⇒ ⇒ 不为它们付同步 IO 的钱。
/// ❸ **同步落盘** ⇒ ⇒ 不等 flush、不等定时器，盘上**当场**就有。
/// ❹ **同步落盘失败不许连累日志面**（不许把 App 带崩）。
/// ❺ **没装「立刻」通道 ⇒ ⇒ 失败那族退回批量** ⇒ ⇒ 那一族在猝死时会丢
///    ⇒ ⇒ **不许假装不丢**（降级要如实记）。
void main() {
  late Directory dir;

  setUp(() {
    dir = Directory.systemTemp.createTempSync('shadow_log_urgent');
  });

  tearDown(() {
    if (dir.existsSync()) dir.deleteSync(recursive: true);
  });

  LogEntry entry(String message, {LogLevel level = LogLevel.info}) {
    return LogEntry(
      timestamp: DateTime(2026, 12, 7, 8, 0, 0),
      source: LogSource.app,
      level: level,
      tag: 'test',
      message: message,
    );
  }

  test('失败那族 ⇒ ⇒ 走「立刻落盘」那条通道（当场写，不等批量）', () {
    final urgent = <LogEntry>[];
    final batch = <LogEntry>[];
    final service = LogService();
    service.attachPersistence(
      onLog: batch.add,
      onClear: () async {},
      onUrgent: urgent.add,
    );

    service.addLog(entry('失败了', level: LogLevel.error));
    service.addLog(entry('也失败了', level: LogLevel.warning));

    expect(urgent, hasLength(2),
        reason: '失败那族没走立刻通道 ⇒ ⇒ 猝死时会丢取证对象');
    expect(batch, isEmpty,
        reason: '失败那族不该再走批量通道 ⇒ ⇒ 否则会被写两遍');
  });

  test('流水 ⇒ ⇒ 仍走批量通道（不为它们付同步 IO 的钱）', () {
    final urgent = <LogEntry>[];
    final batch = <LogEntry>[];
    final service = LogService();
    service.attachPersistence(
      onLog: batch.add,
      onClear: () async {},
      onUrgent: urgent.add,
    );

    service.addLog(entry('流水一条', level: LogLevel.info));
    service.addLog(entry('流水两条', level: LogLevel.debug));

    expect(urgent, isEmpty, reason: '流水不是取证对象 ⇒ ⇒ 不许同步写');
    expect(batch, hasLength(2));
  });

  test('同步落盘 ⇒ ⇒ 当场就在盘上（不等 flush、不等定时器）', () async {
    final persistence = await LogPersistence.open(dir: dir, autoFlush: false);
    persistence.append(entry('当场落盘的那一条'));
    // ⚠️ **这里没有 flush()** ⇒ ⇒ 落盘只能靠那个同步通道。
    persistence.flushSync();

    final file = File('${dir.path}/${LogPersistence.currentName}');
    expect(file.existsSync(), isTrue, reason: '同步落盘没把文件写出来');
    expect(file.readAsStringSync(), contains('当场落盘的那一条'));
  });

  test('同步落盘失败不许连累日志面', () {
    final service = LogService();
    service.attachPersistence(
      onLog: (_) {},
      onClear: () async {},
      onUrgent: (_) => throw StateError('磁盘炸了'),
    );

    service.addLog(entry('这一条照样要进面板', level: LogLevel.error));
    expect(service.state.logs, hasLength(1));
  });

  test('没装「立刻」通道 ⇒ ⇒ 失败那族退回批量（不许假装不丢）', () {
    final batch = <LogEntry>[];
    final service = LogService();
    service.attachPersistence(
      onLog: batch.add,
      onClear: () async {},
    );

    service.addLog(entry('失败了', level: LogLevel.error));
    expect(batch, hasLength(1),
        reason: '没装立刻通道时失败那族必须退回批量（而不是悄悄丢掉）');
  });
}
