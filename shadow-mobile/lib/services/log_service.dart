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

/// **落盘钩子** —— 一条日志要落盘时叫它（可选；没装就只在内存里）。
typedef LogPersistHook = void Function(LogEntry entry);

/// **立刻落盘**（失败那族用）—— 入队 ＋ **当场**写下去。
///
/// ⚠️ **为什么失败那族要单独一条通道**（2026-12-07 那一刀）：
/// 异步写盘在**猝死**时可能什么都没写下去 ⇒ ⇒ 「崩溃前的最后几行」
/// —— 那恰恰是取证对象 —— 会丢 ⇒ ⇒ 失败那族改走**同步**写
/// ⇒ ⇒ 它当场就在盘上；流水（info／debug）仍旧按批异步写
/// ⇒ ⇒ **它们不是取证对象**。
typedef LogPersistUrgentHook = void Function(LogEntry entry);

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

  /// **显式分组**（可选）—— 「这一族是同一件事」⇒ ⇒ 调用点自己说。
  ///
  /// ## 为什么要有这一格（2026-12-06 那一刀）
  ///
  /// ⚠️ **归一化只能抹「形状上就会变」的那几样**（数字／uuid／hash／时间）
  /// ⇒ ⇒ 上游原文**每次都不一样**的那种失败（「删除模型失败：xxx」）⇒ ⇒
  ///    键每次都不同 ⇒ ⇒ 合不上 ⇒ ⇒ 这时要**调用点自己声明**：「这一族是
  ///    同一件事」⇒ ⇒ 于是有了这一格。
  ///
  /// ⚠️ **分组里要带上「哪一个」** —— 同一个模型删不掉与另一个模型删不掉
  ///    是**两件事** ⇒ ⇒ 分组写成 `model-delete:<id>` 那种 ⇒ ⇒ 合的只是
  ///    **同一个对象**的同一种失败。
  final String? dedupGroup;

  LogEntry({
    required this.timestamp,
    required this.source,
    required this.level,
    required this.tag,
    required this.message,
    this.stack,
    this.occurrences = 1,
    this.lastSeen,
    this.dedupGroup,
  });

  /// **去重键** —— 「同一类失败」的身份。
  ///
  /// ## 键里放了什么
  ///
  /// 来源｜级别｜tag｜**归一化后的正文**（[normalizeForKey]）。
  ///
  /// ## ⚠️ 键里**不放**什么
  ///
  /// ⚠️ **栈不放** —— 同一个失败每次的栈行号会变 ⇒ ⇒ 放进键就永远合不上
  ///    ⇒ ⇒ 去重等于没做。⚠️ **时间不放** —— 时间是**要单独记**的那一格
  ///    （[timestamp] 第一次／[lastSeen] 最后一次）。
  String get dedupKey {
    // ⚠️ **显式分组优先** —— 调用点说「这一族是同一件事」⇒ ⇒ 就按它合
    // ⇒ ⇒ 归一化管不了的「每次原文都不一样」的失败也能合上一行。
    final family = dedupGroup ?? normalizeForKey(message);
    return '${source.name}|${level.name}|$tag|$family';
  }

  /// **把正文里「每次都会变」的那几样抹掉** —— 让**带变量的同一类失败**
  /// 也能合上一行（2026-12-06 那一刀：正文带数字／uuid／hash 时合不上）。
  ///
  /// ## 抹哪几样（**按这个顺序** —— 先长的后短的，否则 uuid 会被数字拆散）
  ///
  /// ❶ **ISO 时间**（`2026-12-05T21:39:12.345Z`）⇒ ⇒ `<ts>`
  /// ❷ **UUID** ⇒ ⇒ `<id>`
  /// ❸ **长 hex**（≥12 位：模型 hash／commit id）⇒ ⇒ `<hex>`
  /// ❹ **数字**（端口／耗时／分片序号／行号）⇒ ⇒ `<n>`
  ///
  /// ## ⚠️ 抹的是**键**，不是**正文**
  ///
  /// 面板与报告里显示的**仍然是第一次那条的原话**（含那个数字）⇒ ⇒
  /// 合行只发生在「身份判定」这一层 ⇒ ⇒ 不改用户看见的任何一句话。
  static String normalizeForKey(String message) {
    var s = message.trim();
    s = s.replaceAll(_isoTime, '<ts>');
    s = s.replaceAll(_uuid, '<id>');
    s = s.replaceAll(_longHex, '<hex>');
    s = s.replaceAll(_timeOfDay, '<t>');
    // ⚠️ **数字后面跟着「量词／单位」⇒ ⇒ 这个数字是变量** ⇒ ⇒ 抹掉。
    //
    //   「第 3 次」「等了 5 秒」「overflowed by 42 pixels」⇒ ⇒ 同一件事
    //   ⇒ ⇒ 合成一行。⚠️ **白名单刻意窄** —— 「HTTP 404 Not Found」里的
    //   404 后面没有量词 ⇒ ⇒ 不会被抹（404 与 500 仍是两件事）。
    s = s.replaceAllMapped(
      _counterNumber,
      (m) => '<n>${m.group(2)}${m.group(3)}',
    );
    s = s.replaceAllMapped(_number, (m) {
      final run = m.group(0)!;
      // ⚠️ **只抹「值位置」的数字** —— 无差别抹掉每一个数字，会把
      // 「HTTP 404」与「HTTP 500」合成**一条** ⇒ ⇒ 那是把两件事说成一件
      // ⇒ ⇒ 那比刷屏更坏 ⇒ ⇒ 不许。
      //
      //   ❶ 位数 ≥ 4（端口／耗时／分片序号／毫秒）⇒ ⇒ 抹
      //   ❷ 后面紧跟字母（`1200ms`）⇒ ⇒ 抹
      //   ❸ 前面是 `=`／`#`（`port=1201`）⇒ ⇒ 抹
      //   ❹ 前面是字母（`sha256`）⇒ ⇒ **不抹**（固定词，不是变量）
      if (run.length >= 4) return '<n>';
      final before = m.start > 0 ? s[m.start - 1] : '';
      final after = m.end < s.length ? s[m.end] : '';
      if (_isLetter(after)) return '<n>';
      if (before == '=' || before == '#') return '<n>';
      return run;
    });
    return s.length > 160 ? s.substring(0, 160) : s;
  }

  static bool _isLetter(String c) =>
      c.isNotEmpty && (c.codeUnitAt(0) >= 0x41 && c.codeUnitAt(0) <= 0x5A ||
          c.codeUnitAt(0) >= 0x61 && c.codeUnitAt(0) <= 0x7A);

  static final RegExp _isoTime = RegExp(
    r'\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?',
  );
  static final RegExp _uuid = RegExp(
    r'[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}',
  );
  static final RegExp _longHex = RegExp(r'\b[0-9a-fA-F]{12,}\b');
  static final RegExp _timeOfDay = RegExp(r'\d{1,2}:\d{2}:\d{2}(?:\.\d+)?');
  static final RegExp _counterNumber = RegExp(
    r'(?<!\d)(\d{1,3})(\s*)(毫秒|分钟|小时|次|项|条|遍|个|轮|回|步|秒|天|字|页|张|块|'
    r'pixels?|px|ms|msec|secs?|seconds?|minutes?|hours?|days?|bytes?|kb|mb|gb|'
    r'times|items?|attempts?|retries)(?![A-Za-z0-9_])',
  );
  static final RegExp _number = RegExp(r'\d+(?:\.\d+)?');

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
    dedupGroup: dedupGroup,
  );


  /// **把这一条压到「单条上限」之内** —— 一条巨型失败不许吃掉整个缓冲。
  ///
  /// ⚠️ **截断要留痕** ⇒ ⇒ 末尾写明「已截断＋原长」⇒ ⇒ 不许让人以为
  /// 那就是完整原文。
  LogEntry capped() {
    final msg = message.length <= LogState.maxMessageChars
        ? message
        : '${message.substring(0, LogState.maxMessageChars)}'
            '…（正文已截断：原长 ${message.length} 字）';
    final st = stack;
    final cappedStack = (st == null || st.length <= LogState.maxStackChars)
        ? st
        : '${st.substring(0, LogState.maxStackChars)}'
            '…（栈已截断：原长 ${st.length} 字）';
    return LogEntry(
      timestamp: timestamp,
      source: source,
      level: level,
      tag: tag,
      message: msg,
      stack: cappedStack,
      occurrences: occurrences,
      lastSeen: lastSeen,
      dedupGroup: dedupGroup,
    );
  }

  /// **从落盘的一行读回来** —— 坏行返回 null（不许炸）。
  ///
  /// ⚠️ **容错** —— 盘上那一份可能是旧版本写的（字段缺了／多了）⇒ ⇒ 缺的
  /// 用缺省值、多余的忽略 ⇒ ⇒ 不许因为一条坏行把整份日志扔掉。
  static LogEntry? tryFromJson(Map<String, dynamic> json) {
    try {
      final timestamp = DateTime.tryParse((json['timestamp'] as String?) ?? '');
      if (timestamp == null) return null;
      final source = LogSource.values.firstWhere(
        (s) => s.name == json['source'],
        orElse: () => LogSource.client,
      );
      final level = LogLevel.values.firstWhere(
        (l) => l.name == json['level'],
        orElse: () => LogLevel.info,
      );
      return LogEntry(
        timestamp: timestamp,
        source: source,
        level: level,
        tag: (json['tag'] as String?) ?? 'unknown',
        message: (json['message'] as String?) ?? '',
        stack: json['stack'] as String?,
        occurrences: (json['occurrences'] as num?)?.toInt() ?? 1,
        lastSeen: json['lastSeen'] == null
            ? null
            : DateTime.tryParse(json['lastSeen'] as String),
        dedupGroup: json['dedupGroup'] as String?,
      );
    } catch (_) {
      return null;
    }
  }

  Map<String, dynamic> toJson() => {
    'timestamp': timestamp.toIso8601String(),
    'source': source.name,
    'level': level.name,
    'tag': tag,
    'message': message,
    'stack': stack,
    'occurrences': occurrences,
    'lastSeen': lastSeen?.toIso8601String(),
    'dedupGroup': dedupGroup,
  };
}

class LogState {
  final List<LogEntry> logs;
  final LogSource? sourceFilter;
  final LogLevel? levelFilter;
  final bool autoScroll;

  /// **条数上限** —— 2026-12-07 那一刀：从 1 000 抬到 **10 000**。
  ///
  /// ⚠️ **为什么抬**：日志的用途是「出问题时复制给 agent 修」⇒ ⇒ 出问题时
  ///    往往已经过去很久 ⇒ ⇒ 存得越久 ⇒ ⇒ 「那件事前面的上下文」还在 ⇒ ⇒
  ///    agent 少问一轮。1 000 条按 1 Hz 的流水只够**十几分钟**。
  static const int maxLogs = 10000;

  /// **总量上限（字符）** —— 「条数大」与「内存有界」必须**同时**成立。
  ///
  /// ⚠️ **为什么要有这一格**：10 000 条 × 每条 4 KB 正文 ＋ 2 KB 栈 ⇒ ⇒
  ///    最坏 **60 MB** ⇒ ⇒ 手机上那一下就是 OOM ⇒ ⇒ **日志全丢**
  ///    （那比存少一点更坏）⇒ ⇒ 于是**条数**与**总量**两个闸一起管：
  ///    正常条目（每条一两百字）能存满 10 000 条；巨型条目由**总量**兜住。
  static const int maxTotalChars = 2000000;

  /// **单条正文上限** —— 一条巨型失败不许吃掉整个缓冲。
  static const int maxMessageChars = 4000;

  /// **单条栈上限** —— 栈是**锦上添花**（「不带栈也能定位问题」）⇒ ⇒ 栈
  /// 截得比正文更狠。
  static const int maxStackChars = 2000;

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

  /// **落盘钩子**（可选）—— 装上才有；没有就只在内存里。
  LogPersistHook? _persistHook;

  /// **立刻落盘**（可选）—— **失败那族**走这条（当场写下去）。
  LogPersistUrgentHook? _urgentHook;

  /// **清盘钩子**（可选）—— 「清日志」那一格要**连盘上那一份一起清**。
  Future<void> Function()? _clearHook;

  /// **挂上落盘** —— 由启动那一刀装（见 log_provider.dart）。
  ///
  /// ⚠️ **onUrgent 是可选的** —— 没装它 ⇒ ⇒ 失败那族退回**批量异步**写
  /// ⇒ ⇒ 那一族在**猝死**时会丢 ⇒ ⇒ 如实记（不许假装不丢）。
  void attachPersistence({
    required LogPersistHook onLog,
    required Future<void> Function() onClear,
    LogPersistUrgentHook? onUrgent,
  }) {
    _persistHook = onLog;
    _clearHook = onClear;
    _urgentHook = onUrgent;
  }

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
  ///
  /// ## ⚠️ **流水不合行，但流水先被淘汰**（2026-12-06 那一刀定的口径）
  ///
  /// info／debug 仍是**一条一条**（流水要看得见每一次）⇒ ⇒ 但缓冲满了
  /// **先淘汰最旧的流水**，最后才动 error／warning ⇒ ⇒ 「info 刷爆」的最坏
  /// 后果（**把真正的失败挤掉**）被堵住 ⇒ ⇒ 失败那一族永远留在面板里。
  void addLog(LogEntry entry) {
    // ⚠️ **先压到「单条上限」之内** ⇒ ⇒ 一条巨型失败不许吃掉整个缓冲。
    final capped = entry.capped();
    // ⚠️ **先落盘** ⇒ ⇒ 崩了这一条也在（落盘失败**不许连累**日志面）。
    //
    // ⚠️ **失败那族走「立刻落盘」那条** —— 异步写盘在**猝死**时可能什么都
    // 没写下去 ⇒ ⇒ 「崩溃前的最后几行」（取证对象）会丢 ⇒ ⇒ 失败那族
    // **当场**写下去；流水（info／debug）仍旧按批异步写。
    final isFailure =
        capped.level == LogLevel.error || capped.level == LogLevel.warning;
    final urgent = _urgentHook;
    if (isFailure && urgent != null) {
      try {
        urgent(capped);
      } catch (e) {
        debugPrint('[LogService] urgent persist hook failed: $e');
      }
    } else {
      final persist = _persistHook;
      if (persist != null) {
        try {
          persist(capped);
        } catch (e) {
          debugPrint('[LogService] persist hook failed: $e');
        }
      }
    }
    if (capped.level == LogLevel.error || capped.level == LogLevel.warning) {
      final key = capped.dedupKey;
      final index = state.logs.indexWhere((l) => l.dedupKey == key);
      if (index >= 0) {
        final existing = state.logs[index];
        final merged = existing.copyWith(
          occurrences: existing.occurrences + 1,
          lastSeen: capped.timestamp,
        );
        final newLogs = [...state.logs]..[index] = merged;
        state = state.copyWith(logs: newLogs);
        return;
      }
    }
    final newLogs = [capped, ...state.logs];
    _evictToFit(newLogs);
    state = state.copyWith(logs: newLogs);
  }

  /// **把缓冲压回「条数上限 ＋ 总量上限」之内**。
  ///
  /// ⚠️ **淘汰顺序**：先流水（info／debug，最旧的那条先走）⇒ ⇒ 失败那一族
  /// 最后才动 ⇒ ⇒ 「info 刷爆」挤不掉真正的失败。
  ///
  /// ⚠️ 日志是**新的在前**（index 0 ＝ 最新）⇒ ⇒ 从后往前找 ⇒ ⇒ 淘汰的
  /// 是**最旧的那条** ⇒ ⇒ 上下文还在。
  void _evictToFit(List<LogEntry> logs) {
    var total = _totalChars(logs);
    while (logs.length > LogState.maxLogs || total > LogState.maxTotalChars) {
      var victim = -1;
      for (var i = logs.length - 1; i >= 0; i--) {
        final level = logs[i].level;
        if (level == LogLevel.info || level == LogLevel.debug) {
          victim = i;
          break;
        }
      }
      // ⚠️ **一条流水都不剩了** ⇒ ⇒ 才动失败那一族（最旧的那条）。
      if (victim < 0) victim = logs.length - 1;
      total -= _charsOf(logs[victim]);
      logs.removeAt(victim);
    }
  }

  static int _charsOf(LogEntry e) => e.message.length + (e.stack?.length ?? 0);

  static int _totalChars(List<LogEntry> logs) {
    var total = 0;
    for (final e in logs) {
      total += _charsOf(e);
    }
    return total;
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
    // ⚠️ **盘上那一份也要清** —— 不许只清内存（那一格是「清日志」）。
    final clear = _clearHook;
    if (clear != null) {
      unawaited(clear());
    }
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
