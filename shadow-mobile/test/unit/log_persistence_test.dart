import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/log_persistence.dart';
import 'package:shadow_mobile/services/log_service.dart';

/// **日志落盘**（2026-12-07 那一刀）—— 「崩溃之后日志还在」那一格。
///
/// ## 这一刀钉住的是哪几件
///
/// ❶ **写一条 ⇒ 盘上有 ⇒ 下一场读得回来**（崩溃前那些还在）。
/// ❷ **读回的进面板** ⇒ ⇒ 用户能直接复制给 agent。
/// ❸ **轮转 ⇒ 总量有界**（两个文件各 ≤ 1 MB ⇒ ⇒ 不会把手机撑爆）。
/// ❹ **坏行跳过去**（崩了只会写坏半行 ⇒ ⇒ 不许因为它把整份日志扔掉）。
/// ❺ **清日志连盘上那一份一起清**（不许只清内存）。
/// ❻ **落盘失败不许连累日志面**。
/// ❼ **读回的那批不再落盘**（否则每开一次 App 就把上一场再写一遍）。
void main() {
  late Directory dir;

  setUp(() {
    dir = Directory.systemTemp.createTempSync('shadow_log_persist');
  });

  tearDown(() {
    if (dir.existsSync()) dir.deleteSync(recursive: true);
  });

  LogEntry entry(String message, {LogLevel level = LogLevel.info}) {
    return LogEntry(
      timestamp: DateTime(2026, 12, 7, 6, 0, 0),
      source: LogSource.app,
      level: level,
      tag: 'test',
      message: message,
    );
  }

  test('写一条 ⇒ 盘上有 ⇒ 下一场读得回来', () async {
    final persistence = await LogPersistence.open(dir: dir, autoFlush: false);
    persistence.append(entry('崩溃前的那一条'));
    await persistence.flush();

    final file = File('${dir.path}/${LogPersistence.currentName}');
    expect(file.existsSync(), isTrue);
    expect(file.readAsStringSync().trim(), contains('崩溃前的那一条'));

    // 下一场（新的 LogPersistence）⇒ ⇒ 读得回来。
    final next = await LogPersistence.open(dir: dir, autoFlush: false);
    expect(next.restored, hasLength(1));
    expect(next.restored.first.message, '崩溃前的那一条');
  });

  test('读回的进面板 ⇒ 用户能直接复制给 agent', () async {
    final first = await LogPersistence.open(dir: dir, autoFlush: false);
    first.append(entry('面板里要看得见我', level: LogLevel.error));
    await first.flush();

    final next = await LogPersistence.open(dir: dir, autoFlush: false);
    final service = LogService();
    for (final restored in next.restored) {
      service.addLog(restored);
    }

    expect(service.state.logs, hasLength(1));
    expect(service.state.logs.first.message, '面板里要看得见我');
    expect(service.state.logs.first.level, LogLevel.error);
  });

  test('轮转 ⇒ 总量有界（两个文件各 ≤ 1 MB）', () async {
    final persistence = await LogPersistence.open(dir: dir, autoFlush: false);
    final batch = 'x' * 600000;

    persistence.append(entry(batch));
    await persistence.flush();
    persistence.append(entry(batch));
    await persistence.flush();

    final current = File('${dir.path}/${LogPersistence.currentName}');
    final previous = File('${dir.path}/${LogPersistence.previousName}');
    expect(previous.existsSync(), isTrue, reason: '超上限 ⇒ ⇒ 旧的挪成 previous');
    expect(current.existsSync(), isTrue);
    expect(await previous.length(), lessThanOrEqualTo(LogPersistence.maxFileBytes));
    expect(await current.length(), lessThanOrEqualTo(LogPersistence.maxFileBytes));
  });

  test('坏行跳过去 ⇒ 不许因为它把整份日志扔掉', () async {
    final file = File('${dir.path}/${LogPersistence.currentName}');
    file.writeAsStringSync(
      '这不是 JSON\n'
      '${jsonEncode(entry('好的一条').toJson())}\n'
      '{"timestamp": 不是时间}\n',
    );

    final persistence = await LogPersistence.open(dir: dir, autoFlush: false);
    expect(persistence.restored, hasLength(1));
    expect(persistence.restored.first.message, '好的一条');
  });

  test('清日志 ⇒ 连盘上那一份一起清（不许只清内存）', () async {
    final persistence = await LogPersistence.open(dir: dir, autoFlush: false);
    persistence.append(entry('要清掉的那一条'));
    await persistence.flush();
    expect(
      File('${dir.path}/${LogPersistence.currentName}').existsSync(),
      isTrue,
    );

    final service = LogService();
    service.attachPersistence(
      onLog: persistence.append,
      onClear: persistence.clear,
    );
    service.addLog(entry('内存里的那条'));
    service.clearLogs();

    expect(service.state.logs, isEmpty);
    // ⚠️ **清盘是异步的**（不许让 UI 等 IO）⇒ ⇒ 这里等它真的删完。
    await Future<void>.delayed(const Duration(milliseconds: 200));
    expect(
      File('${dir.path}/${LogPersistence.currentName}').existsSync(),
      isFalse,
      reason: '「清日志」不许只清内存 ⇒ ⇒ 盘上那一份也清',
    );
  });

  test('落盘失败不许连累日志面', () {
    final service = LogService();
    service.attachPersistence(
      onLog: (_) => throw StateError('磁盘炸了'),
      onClear: () async {},
    );

    service.addLog(entry('这一条照样要进面板'));
    expect(service.state.logs, hasLength(1));
  });

  test('读回的那批不再落盘（否则每开一次 App 就重写一遍上一场）', () async {
    final first = await LogPersistence.open(dir: dir, autoFlush: false);
    first.append(entry('上一场的三条'));
    await first.flush();

    final next = await LogPersistence.open(dir: dir, autoFlush: false);
    final service = LogService();
    // ⚠️ **顺序**：先读回（此刻**没挂**落盘钩子）⇒ ⇒ 再挂上。
    for (final restored in next.restored) {
      service.addLog(restored);
    }
    service.attachPersistence(
      onLog: next.append,
      onClear: next.clear,
    );
    service.addLog(entry('这一场新写的'));
    await next.flush();

    final file = File('${dir.path}/${LogPersistence.currentName}');
    final lines = file
        .readAsLinesSync()
        .where((l) => l.trim().isNotEmpty)
        .toList();
    expect(lines, hasLength(2),
        reason: '上一场那一条 + 这一场新的一条 ⇒ ⇒ 没有重复写');
  });
}
