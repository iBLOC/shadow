import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

import 'log_service.dart';

/// **日志落盘** —— 「崩溃之后日志还在」那一格（2026-12-07 那一刀）。
///
/// ## 为什么要有这一格
///
/// ⚠️ **内存缓冲救不了崩溃现场** —— App 被杀／崩了 ⇒ ⇒ 内存里的日志**全没**
/// ⇒ ⇒ 「出问题时复制给 agent」在**崩溃**那一族上仍然做不到 ⇒ ⇒ 落盘。
///
/// ## 形状
///
/// · **两个文件**：`shadow_logstream.current.jsonl` ＋ `…previous.jsonl`
///   （后者是轮转用的）⇒ ⇒ 每个上限 **1 MB** ⇒ ⇒ 总共 ≤ 2 MB ⇒ ⇒ 有界。
/// · **JSONL**（一行一条 JSON）⇒ ⇒ 追加是 O(1) ⇒ ⇒ 崩了也只会写坏**半行**
///   ⇒ ⇒ 坏行**跳过**（不许炸）。
/// · **app 私有目录**（`getApplicationDocumentsDirectory()`）⇒ ⇒ 别的 App
///   读不到 ⇒ ⇒ 与这个 App 其它落盘数据（配置／会话）**同一口径**。
///
/// ## ⚠️ **隐私边界**（说清楚，不含糊）
///
/// 日志正文**可能含用户内容**（聊天片段／模型名／路径）⇒ ⇒ 它落在**app
/// 私有沙箱**里 ⇒ ⇒ 别的 App 读不到 ⇒ ⇒ 但**用户自己的对话**确实会被写进
/// 那个文件 ⇒ ⇒ 「清日志」那一格**连盘上那一份一起清**。
class LogPersistence {
  static const String currentName = 'shadow_logstream.current.jsonl';
  static const String previousName = 'shadow_logstream.previous.jsonl';

  /// **单个文件上限** —— 1 MB（两个文件 ⇒ ⇒ 总共 ≤ 2 MB）。
  static const int maxFileBytes = 1024 * 1024;

  /// **待写队列上限** —— 崩得太快时不许把内存撑爆（丢最旧的待写）。
  static const int maxQueue = 500;

  final Directory dir;

  /// **还没落盘的那些行**。
  final List<String> _pending = [];

  /// **定时落盘**（每 3 秒一批）—— 不让每条日志都去碰一次磁盘。
  Timer? _timer;

  bool _writing = false;

  /// **上一场的日志**（读回来的那些）。
  final List<LogEntry> restored = [];

  LogPersistence(this.dir);

  /// 打开（**目录可注入** ⇒ ⇒ 单测可测）＋ 读回上一场。
  ///
  /// ⚠️ `autoFlush: false` ⇒ ⇒ 不起定时器（单测用）⇒ ⇒ 手动 flush。
  static Future<LogPersistence> open({
    Directory? dir,
    bool autoFlush = true,
  }) async {
    final target = dir ?? await getApplicationDocumentsDirectory();
    final persistence = LogPersistence(target);
    await persistence._readBack();
    if (autoFlush) {
      persistence._timer = Timer.periodic(
        const Duration(seconds: 3),
        (_) => persistence.flush(),
      );
    }
    return persistence;
  }

  /// **收摊**（定时器不许漏）。
  void dispose() {
    _timer?.cancel();
    _timer = null;
  }

  /// **一条日志排队落盘** —— 调用方**不等**（写入是异步的）。
  void append(LogEntry entry) {
    try {
      _pending.add(jsonEncode(entry.toJson()));
    } catch (e) {
      debugPrint('[LogPersistence] encode failed: $e');
      return;
    }
    if (_pending.length > maxQueue) {
      // ⚠️ 崩得太快 ⇒ ⇒ 丢**最旧**的待写（新的更相关）。
      _pending.removeAt(0);
    }
  }

  /// **把待写的那些写下去** —— 失败不许把 App 带崩。
  Future<void> flush() async {
    if (_pending.isEmpty || _writing) return;
    _writing = true;
    final batch = List<String>.from(_pending);
    _pending.clear();
    try {
      final file = File('${dir.path}/$currentName');
      final payload = '${batch.join('\n')}\n';
      // ⚠️ **轮转**：当前文件加上这一批会超上限 ⇒ ⇒ 旧的挪成 previous。
      if (await file.exists() &&
          await file.length() + payload.length > maxFileBytes) {
        final previous = File('${dir.path}/$previousName');
        if (await previous.exists()) await previous.delete();
        await file.rename(previous.path);
      }
      await file.writeAsString(payload, mode: FileMode.append, flush: true);
    } catch (e) {
      // ⚠️ **落盘失败不许连累 App** ⇒ ⇒ 这一批丢掉（内存里还有）。
      debugPrint('[LogPersistence] flush failed: $e');
    } finally {
      _writing = false;
    }
  }

  /// **同步落盘** —— 当场写下去（不等那一批，也不等定时器）。
  ///
  /// ## 为什么要有这一格（2026-12-07 那一刀）
  ///
  /// ⚠️ **异步写盘在猝死时可能什么都没写下去** —— 进程被 SIGKILL／native
  /// 崩掉 ⇒ ⇒ 还没落地的异步 IO **永远不会完成** ⇒ ⇒ 「崩溃前的最后几行」
  /// （**那恰恰是取证对象**）会丢 ⇒ ⇒ 「崩溃之后日志还在」只剩一半。
  /// ⇒ ⇒ 失败那族（error／warning）改走**同步**写 ⇒ ⇒ 它当场就在盘上。
  ///
  /// ## ⚠️ 代价
  ///
  /// 同步 IO **占住调用线程**（几 ms）⇒ ⇒ 只给**失败那族**用
  /// ⇒ ⇒ 流水（info／debug）仍旧按批异步写（它们不是取证对象）。
  void flushSync() {
    if (_pending.isEmpty) return;
    final batch = List<String>.from(_pending);
    _pending.clear();
    try {
      final file = File('${dir.path}/$currentName');
      final payload = '${batch.join('\n')}\n';
      // ⚠️ **异步写还在飞 ⇒ ⇒ 不轮转**（否则它会往被挪走的那个文件上写）。
      if (!_writing &&
          file.existsSync() &&
          file.lengthSync() + payload.length > maxFileBytes) {
        final previous = File('${dir.path}/$previousName');
        if (previous.existsSync()) previous.deleteSync();
        file.renameSync(previous.path);
      }
      file.writeAsStringSync(payload, mode: FileMode.append, flush: true);
    } catch (e) {
      // ⚠️ **落盘失败不许连累 App** ⇒ ⇒ 这一批丢掉（内存里还有）。
      debugPrint('[LogPersistence] sync flush failed: $e');
    }
  }

  /// **读回上一场**（崩溃前那些）⇒ ⇒ 面板里看得见 ⇒ ⇒ 用户能复制给 agent。
  Future<void> _readBack() async {
    for (final name in [previousName, currentName]) {
      final file = File('${dir.path}/$name');
      if (!await file.exists()) continue;
      List<String> lines;
      try {
        lines = await file.readAsLines();
      } catch (e) {
        debugPrint('[LogPersistence] read failed ($name): $e');
        continue;
      }
      for (final line in lines) {
        if (line.trim().isEmpty) continue;
        final entry = decodeLine(line);
        if (entry != null) restored.add(entry);
      }
    }
  }

  /// **一行 JSON ⇒ 一条日志** —— 坏行跳过去（不许炸）。
  static LogEntry? decodeLine(String line) {
    try {
      final decoded = jsonDecode(line);
      if (decoded is! Map) return null;
      return LogEntry.tryFromJson(decoded.cast<String, dynamic>());
    } catch (_) {
      return null;
    }
  }

  /// **把盘上那一份也清掉** —— 「清日志」那一格不许只清内存。
  Future<void> clear() async {
    _pending.clear();
    for (final name in [currentName, previousName]) {
      final file = File('${dir.path}/$name');
      try {
        if (await file.exists()) await file.delete();
      } catch (e) {
        debugPrint('[LogPersistence] clear failed ($name): $e');
      }
    }
  }
}
