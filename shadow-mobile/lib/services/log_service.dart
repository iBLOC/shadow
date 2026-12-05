import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// 日志来源。`mnn` 的语义已经泛化为「本机组件（EventChannel，宿主侧
/// AppLog 抄送，通道名沿用 mnn_logs）」；`app` 是 Dart 侧 package:logging
/// 的记录（各 Notifier / Service 的运行时日志）；`client` 是**客户端
/// 错误**（全局错误监听器 `global_error_listener.dart`）。
///
/// ⚠️ **它以前叫 `prefrontal`** —— 那时它装的是遗留嵌入式 Prefrontal 的
/// SSE 流；那个运行时随「嵌入式 Prefrontal」整条删除 ⇒ ⇒ 那一路没有了 ⇒
/// ⇒ 这个来源现在**只**装客户端错误 ⇒ ⇒ 名字得跟内容对上。
enum LogSource { mnn, app, client }

enum LogLevel { debug, info, warning, error }

class LogEntry {
  final DateTime timestamp;
  final LogSource source;
  final LogLevel level;
  final String tag;
  final String message;

  /// **栈**（错误才有）—— 2026-12-05 那一刀拆出来的。
  ///
  /// ⚠️ **以前栈被拼进 [message]** ⇒ ⇒ 正文与栈混成一坨 ⇒ ⇒ 「复制这条」
  ///    给 agent 时，栈与正文分不开 ⇒ ⇒ 报告没法机器读 ⇒ ⇒ 拆成两格。
  final String? stack;

  /// 这一条**累计出现**了几次（去重之后）。
  ///
  /// ⚠️ **为什么要有这一格**（2026-12-05 那一刀）：两个 1 Hz 的节拍
  ///    （抓帧／USB 路由轮询）持续失败 ⇒ ⇒ 每秒一条 ⇒ ⇒ 面板一会儿就被
  ///    同一句话刷满 ⇒ ⇒ 用户什么别的都看不见 ⇒ ⇒ **同一类失败合成一行**
  ///    ⇒ ⇒ 次数记在这一格 ⇒ ⇒ 「它错了 3,214 次」比「3,214 行」有用。
  final int occurrences;

  /// **最后一次**出现的时间（去重之后会更新）。
  ///
  /// ⚠️ **第一次的时间仍留在 [timestamp]** ⇒ ⇒ 因为报告里那几行**上下文**
  ///    是**第一次**前面的（那才是「为什么会错」的因）⇒ ⇒ 两次都留着。
  final DateTime? lastSeen;

  LogEntry({
    required this.timestamp,
    required this.source,
    required this.level,
    required this.tag,
    required this.message,
    this.stack,
    this.occurrences = 1,
    this.lastSeen,
  });

  /// **去重键** —— 「同一类失败」的身份。
  ///
  /// ## 键里放了什么
  ///
  /// 来源｜级别｜tag｜正文（去首尾空白、截断 160 字）。
  ///
  /// ## ⚠️ 键里**不放**什么
  ///
  /// ⚠️ **栈不放** —— 同一个失败每次的栈行号会变 ⇒ ⇒ 放进键就永远合不上
  ///    ⇒ ⇒ 去重等于没做。⚠️ **时间不放** —— 时间是**要单独记**的那一格
  ///    （[timestamp] 第一次／[lastSeen] 最后一次）。
  String get dedupKey =>
      '${source.name}|${level.name}|$tag|'
      '${message.trim().length > 160 ? message.trim().substring(0, 160) : message.trim()}';

  /// 同一类失败**又来了一次** ⇒ ⇒ 计数 +1、最后时间更新、**位置不动**。
  LogEntry copyWith({int? occurrences, DateTime? lastSeen}) => LogEntry(
    timestamp: timestamp,
    source: source,
    level: level,
    tag: tag,
    message: message,
    stack: stack,
    occurrences: occurrences ?? this.occurrences,
    lastSeen: lastSeen ?? this.lastSeen,
  );


  Map<String, dynamic> toJson() => {
    'timestamp': timestamp.toIso8601String(),
    'source': source.name,
    'level': level.name,
    'tag': tag,
    'message': message,
    'stack': stack,
    'occurrences': occurrences,
    'lastSeen': lastSeen?.toIso8601String(),
  };
}

class LogState {
  final List<LogEntry> logs;
  final LogSource? sourceFilter;
  final LogLevel? levelFilter;
  final bool autoScroll;

  static const int maxLogs = 1000;

  LogState({
    this.logs = const [],
    this.sourceFilter,
    this.levelFilter,
    this.autoScroll = true,
  });

  LogState copyWith({
    List<LogEntry>? logs,
    LogSource? sourceFilter,
    bool clearSourceFilter = false,
    LogLevel? levelFilter,
    bool clearLevelFilter = false,
    bool? autoScroll,
  }) {
    return LogState(
      logs: logs ?? this.logs,
      sourceFilter: clearSourceFilter
          ? null
          : (sourceFilter ?? this.sourceFilter),
      levelFilter: clearLevelFilter ? null : (levelFilter ?? this.levelFilter),
      autoScroll: autoScroll ?? this.autoScroll,
    );
  }

  List<LogEntry> get filteredLogs {
    return logs.where((log) {
      if (sourceFilter != null && log.source != sourceFilter) return false;
      if (levelFilter != null && log.level != levelFilter) return false;
      return true;
    }).toList();
  }
}

class LogService extends StateNotifier<LogState> {
  LogService() : super(LogState());

  @override
  void dispose() {
    disconnectMnn();
    super.dispose();
  }

  /// 记一条日志。
  ///
  /// ## ⚠️ **error／warning 走去重**（2026-12-05 那一刀）
  ///
  /// **同一类失败**（[LogEntry.dedupKey] 相同）**不新开一行** ⇒ ⇒ 计数 +1、
  /// 最后时间更新、**位置不动**（第一次那次的上下文才是因）⇒ ⇒ 两个 1 Hz
  /// 的节拍持续失败也只占**一行** ⇒ ⇒ 面板不会被刷爆 ⇒ ⇒ 这就是**节流**。
  ///
  /// ⚠️ **info／debug 一律不去重** —— 那是**流水**，不是失败 ⇒ ⇒ 合行会
  ///    把「正常的心跳」压成一行 ⇒ ⇒ 那是另一种骗人。
  void addLog(LogEntry entry) {
    if (entry.level == LogLevel.error || entry.level == LogLevel.warning) {
      final key = entry.dedupKey;
      final index = state.logs.indexWhere((l) => l.dedupKey == key);
      if (index >= 0) {
        final existing = state.logs[index];
        final merged = existing.copyWith(
          occurrences: existing.occurrences + 1,
          lastSeen: entry.timestamp,
        );
        final newLogs = [...state.logs]..[index] = merged;
        state = state.copyWith(logs: newLogs);
        return;
      }
    }
    final newLogs = [entry, ...state.logs];
    if (newLogs.length > LogState.maxLogs) {
      newLogs.removeLast();
    }
    state = state.copyWith(logs: newLogs);
  }

  /// 记一条**客户端错误**（弹给用户看的那一条，日志面里同一条）。
  ///
  /// ⚠️ **栈不再拼进正文** —— 2026-12-05：正文与栈分两格 ⇒ ⇒ 「复制给 agent」
  ///    的文本里，机器读的部分与给人看的部分分得开。
  void addClientError({required String tag, required String message, String? stack}) {
    addLog(LogEntry(
      timestamp: DateTime.now(),
      source: LogSource.client,
      level: LogLevel.error,
      tag: tag,
      message: message,
      stack: stack,
    ));
  }

  /// 接住 Dart 侧 package:logging 的记录（`Logger.root.onRecord`）。
  ///
  /// App 里几十个 Notifier / Service 都在用 `Logger('…')` 打运行时日志
  /// （大脑启动、模型路由、错误降级…），但 logging 包默认没有监听者 ——
  /// 这些日志此前哪儿也不去。这里把它们领进日志面板。
  void addDartLog(String loggerName, String level, String message, [String? error]) {
    addLog(LogEntry(
      timestamp: DateTime.now(),
      source: LogSource.app,
      level: switch (level) {
        'FINE' || 'FINER' || 'FINEST' => LogLevel.debug,
        'WARNING' => LogLevel.warning,
        'SEVERE' => LogLevel.error,
        _ => LogLevel.info,
      },
      tag: loggerName,
      message: error != null
          ? '$message ($error)'
          : message,
    ));
  }

  void clearLogs() {
    state = state.copyWith(logs: []);
  }

  void setSourceFilter(LogSource? source) {
    if (source == null) {
      state = state.copyWith(clearSourceFilter: true);
    } else {
      state = state.copyWith(sourceFilter: source);
    }
  }

  void setLevelFilter(LogLevel? level) {
    if (level == null) {
      state = state.copyWith(clearLevelFilter: true);
    } else {
      state = state.copyWith(levelFilter: level);
    }
  }

  void setAutoScroll(bool value) {
    state = state.copyWith(autoScroll: value);
  }

  /// 导出 CSV（给人看的那一份）—— **带次数**。
  ///
  /// ⚠️ **次数这一列不许省** —— 去重之后一行可能是**错了几百次** ⇒ ⇒
  ///    导出时把它写出来 ⇒ ⇒ 拿到 CSV 的人才知道那是「一直在错」。
  String exportLogs() {
    final buffer = StringBuffer();
    buffer.writeln('timestamp,source,level,tag,occurrences,message');
    for (final log in state.filteredLogs) {
      buffer.writeln(
        '${log.timestamp.toIso8601String()},${log.source.name},${log.level.name},'
        '${log.tag},${log.occurrences},${log.message}',
      );
    }
    return buffer.toString();
  }

  /// 幂等：流是进程级的（本进程 logcat），面板只是观察者。
  ///
  /// 设置页的「高级 → 日志」折叠区每次展开都会重建面板并调一次这里；
  /// 宿主侧 onListen 会先回放最近一段存量 —— 若每次都拆掉重连，
  /// 同一批存量就会被重复塞进列表。
  void connectMnn() {
    if (_mnnStream != null) return;
    _mnnStream = MnnLogStream(onLog: addLog);
    _mnnStream?.connect();
  }

  void disconnectMnn() {
    _mnnStream?.disconnect();
    _mnnStream = null;
  }

  MnnLogStream? _mnnStream;
}

class MnnLogStream {
  static const EventChannel _channel = EventChannel(
    'com.ibloc.shadow/mnn_logs',
  );

  StreamSubscription? _subscription;

  final void Function(LogEntry) onLog;

  MnnLogStream({required this.onLog});

  void connect() {
    _subscription?.cancel();
    _subscription = _channel.receiveBroadcastStream().listen(
      (dynamic event) {
        if (event is Map) {
          final entry = LogEntry(
            timestamp: DateTime.fromMillisecondsSinceEpoch(
              (event['timestamp'] as num?)?.toInt() ??
                  DateTime.now().millisecondsSinceEpoch,
            ),
            source: LogSource.mnn,
            level: _parseLevel(event['level'] as String? ?? 'info'),
            tag: event['tag'] as String? ?? 'MNN',
            message: event['message'] as String? ?? '',
          );
          onLog(entry);
        }
      },
      onError: (error) {
        debugPrint('MnnLogStream error: $error');
      },
    );
  }

  void disconnect() {
    _subscription?.cancel();
    _subscription = null;
  }

  static LogLevel _parseLevel(String level) {
    switch (level.toLowerCase()) {
      case 'debug':
        return LogLevel.debug;
      case 'info':
        return LogLevel.info;
      case 'warning':
      case 'warn':
        return LogLevel.warning;
      case 'error':
        return LogLevel.error;
      default:
        return LogLevel.info;
    }
  }
}
