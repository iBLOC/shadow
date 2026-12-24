import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'error_exit.dart';
import 'log_service.dart';

/// 一条**错误报告** —— 「谁在报 / 什么时候 / 报的是什么 / 栈在哪」。
///
/// ⚠️ **它与 [LogEntry] 的分工**：LogEntry 是**日志面的一行**（来源／级别／
///    正文）；ErrorReport 是**一次报错的原始材料**（异常对象／栈／摘要）
///    ⇒ ⇒ 进日志面时会被拍平成一行，但**报告格式**那一格要的是原始材料
///    ⇒ ⇒ 别把栈提前拼进正文（拼了就分不出「正文」与「栈」）。
class ErrorReport {
  final DateTime timestamp;
  final String tag;
  final Object error;
  final StackTrace? stack;
  final String? summary;

  /// **显式分组**（可选）—— 「这一族是同一件事」（见 [LogEntry.dedupGroup]）。
  final String? dedupGroup;

  const ErrorReport({
    required this.timestamp,
    required this.tag,
    required this.error,
    this.stack,
    this.summary,
    this.dedupGroup,
  });

  /// 面向人的正文 —— 日志面那一行用它（提示条只显示 summary 那一半，
  /// 免得把一整段栈怼到用户脸上）。
  String get message {
    final text = error.toString();
    final head = summary;
    if (head == null || head.isEmpty) return text;
    return '$head：$text';
  }

  /// 栈的**文本**形态（空则空串 —— 报告里不许出现 null）。
  String get stackText => stack?.toString() ?? '';
}

/// 错误进日志面的那把刀 —— 由启动那一刀装上（见 log_provider.dart）。
typedef ErrorReportSink = void Function(ErrorReport report);

/// **错误回报器** —— 「每一个 error 都要能在日志里看到，并可复制发给 agent」。
///
/// ## 这一刀真正的病根
///
/// ⚠️ **错误以前只活在 SnackBar 里** —— 几秒后就没了 ⇒ ⇒ 用户拿不走它 ⇒ ⇒
///    也没法把它发给 agent 修 ⇒ ⇒ 「App 报了错」与「用户能拿到错误」是两件事。
/// ⚠️ **更糟的一半**：**没被接住的错误**（框架错误／引擎异步错误）**连
///    SnackBar 都没有** ⇒ ⇒ 它们只进控制台 ⇒ ⇒ 面板上一片空白 ⇒ ⇒
///    「界面没报错」被误读成「没出错」。
///
/// ## 这一刀落了什么
///
/// ❶ **单一入口** report / notify ⇒ ⇒ 弹给用户看的那一条，**日志面里就有
///    同一条**（含栈）⇒ ⇒ 两处不再是两套事实。
/// ❷ **全局钩子** installGlobalHandlers ⇒ ⇒ 框架错误（build/layout）与
///    引擎异步错误（uncaught future）**也进日志面**。
/// ❸ **formatErrorReport** ⇒ ⇒ 一份**能直接粘给 agent** 的文本（版本／
///    平台／时间／每条错误／栈／错误前的上下文几行）。
///
/// ⚠️ **报告正文用英文标签，不进 l10n** —— 那份文本是**粘给 agent 看的**，
///    不是给人读的界面文案 ⇒ ⇒ 与桌面端 formatErrorForClipboard 同一口径。
class ErrorReporter {
  ErrorReporter._();

  static ErrorReportSink? _sink;
  static bool _handlersInstalled = false;

  /// ⚠️ **回归对比开关** —— 默认**走新的错误出口**（[ErrorExit]）。
  ///
  /// 打开它 ⇒ ⇒ 回到旧的 Material `SnackBar`（底部升起 ＋ 4 秒自走）
  /// ⇒ ⇒ 只为**对比与回归定位**用 ⇒ ⇒ 平时不许开。
  static bool legacySnackBarMode = false;

  /// **装上面板之前报出来的失败** —— 启动那一段（`ensureInitialized`／配置
  /// 初始化／插件接端口）失败时，面板**还没装上** ⇒ ⇒ 那些失败**只进控制台**
  /// ⇒ ⇒ 用户拿不到 ⇒ ⇒ 这里先**兜住** ⇒ ⇒ 装上之后**排空**。
  ///
  /// ⚠️ **有上限** —— 兜住不等于无限攒 ⇒ ⇒ 满了丢最旧的（新的更相关）。
  static final List<ErrorReport> _pending = [];
  static const int _pendingLimit = 50;

  /// 装钩子前**旧的两个处理器** —— 卸的时候要原样还回去。
  static void Function(FlutterErrorDetails)? _previousFlutterHandler;
  static bool Function(Object, StackTrace)? _previousAsyncHandler;

  /// 装「错误 ⇒ 日志面」的那把刀 ＋ 全局未捕获错误的钩子。**幂等**。
  static void install({required ErrorReportSink sink}) {
    _sink = sink;
    installGlobalHandlers();
    _flushPending();
  }

  /// **把「装之前攒下的那些」排空** —— 装上面板这一刻，它们**才**看得见。
  static void _flushPending() {
    if (_pending.isEmpty) return;
    final pending = List<ErrorReport>.from(_pending);
    _pending.clear();
    for (final report in pending) {
      try {
        _sink?.call(report);
      } catch (e) {
        // ⚠️ 排空时面板自己抛了 ⇒ ⇒ 不许连坐 App ⇒ ⇒ 落回控制台。
        debugPrint('[ErrorReporter] pending sink failed: $e');
      }
    }
  }

  /// 卸掉（测试用 —— 全局钩子会改写 FlutterError.onError 与
  /// PlatformDispatcher.onError ⇒ ⇒ 不还原会漏到别的用例里）。
  @visibleForTesting
  static void uninstall() {
    _sink = null;
    _handlersInstalled = false;
    if (_previousFlutterHandler != null) {
      FlutterError.onError = _previousFlutterHandler;
    }
    if (_previousAsyncHandler != null) {
      PlatformDispatcher.instance.onError = _previousAsyncHandler;
    }
    _previousFlutterHandler = null;
    _previousAsyncHandler = null;
    // ⚠️ 卸的时候**连攒下的那些一起清掉** ⇒ ⇒ 不漏到别的用例里。
    _pending.clear();
  }

  /// **记** —— 服务层／Provider 层用这一条（那里没有界面上下文）。
  ///
  /// ⚠️ **不许在这里抛** —— 日志面自己出问题不许把 App 带崩。
  static void report({
    required String tag,
    required Object error,
    StackTrace? stack,
    String? summary,
    String? dedupGroup,
  }) {
    final report = ErrorReport(
      timestamp: DateTime.now(),
      tag: tag,
      error: error,
      stack: stack,
      summary: summary,
      dedupGroup: dedupGroup,
    );
    final sink = _sink;
    if (sink == null) {
      // ⚠️ **还没装上面板**（极早期／单测里）⇒ ⇒ **先兜住** ⇒ ⇒ 装上之后
      // 排空 ⇒ ⇒ 启动那一段的失败**不会丢**（以前只进控制台 ⇒ ⇒ 用户拿不到）。
      // ⚠️ **有上限** —— 满了丢最旧的（新的更相关）。
      if (_pending.length >= _pendingLimit) _pending.removeAt(0);
      _pending.add(report);
      debugPrint('[ErrorReporter] ${report.tag}: ${report.message}');
      return;
    }
    try {
      sink(report);
    } catch (e) {
      // ⚠️ **日志面自己抛了不许连坐 App** ⇒ ⇒ 落回控制台。
      debugPrint('[ErrorReporter] sink failed: $e');
    }
  }

  /// **弹 ＋ 记** —— 界面层用这一条：用户看得见的那一条，日志面里也有。
  ///
  /// ⚠️ **没有 Scaffold 也要记** —— ScaffoldMessenger.maybeOf 取不到时
  ///    **照样记进日志面**（提示弹不出来 ≠ 错误不存在）。
  ///
  /// ⚠️ **呈现走全局错误出口**（2026-12-23）—— 默认不再弹 Material
  ///    `SnackBar`（那个从屏幕底部升起 ＋ 4 秒自走）⇒ ⇒ 现在是右下角的
  ///    组件库 toast，**驻留 ＋ 可关** ⇒ ⇒ 这一处改动覆盖 **28 个调用点**。
  ///    要回到旧行为做对比 ⇒ ⇒ [legacySnackBarMode] 或逐次 `legacySnackBar:`。
  static void notify(
    BuildContext context, {
    required String tag,
    required String message,
    Object? error,
    StackTrace? stack,
    String? dedupGroup,
    bool? legacySnackBar,
  }) {
    _report(
      tag: tag,
      message: message,
      error: error,
      stack: stack,
      dedupGroup: dedupGroup,
    );
    if (legacySnackBar ?? legacySnackBarMode) {
      final messenger = ScaffoldMessenger.maybeOf(context);
      if (messenger == null) return;
      messenger.showSnackBar(SnackBar(content: Text(message)));
      return;
    }
    // ⚠️ **默认走错误出口** —— 右下角、组件库样式、驻留、可关。
    // ⚠️ **宿主在时根本不碰 context** ⇒ ⇒ 页面已经走了也照样弹得出来
    // ⇒ ⇒ 「没 Scaffold 时静默」那一族病根（在这一支上）没了。
    ErrorExit.show(message, kind: ErrorExitKind.error, context: context);
  }

  /// **弹 ＋ 记（带 messenger 的那一支）** —— await 之后的调用点用这一条。
  ///
  /// ## 为什么要有这一支
  ///
  /// ⚠️ **await 之后再用 context 是危险的** —— 页面可能已经走了 ⇒ ⇒ 用
  ///    `ScaffoldMessenger.of(context)` 会炸（lint 也红）⇒ ⇒ 而**原来那些
  ///    调用点大多在 await 之前就把 messenger 取好了**（那是为了躲这个坑）
  ///    ⇒ ⇒ 迁移时**沿用它** ⇒ ⇒ 那一支不许逼着人家在 await 后碰 context。
  static void notifyMessenger(
    ScaffoldMessengerState messenger, {
    required String tag,
    required String message,
    Object? error,
    StackTrace? stack,
    String? dedupGroup,
    bool? legacySnackBar,
  }) {
    _report(
      tag: tag,
      message: message,
      error: error,
      stack: stack,
      dedupGroup: dedupGroup,
    );
    if (legacySnackBar ?? legacySnackBarMode) {
      messenger.showSnackBar(SnackBar(content: Text(message)));
      return;
    }
    // ⚠️ **默认走错误出口** —— 右下角、组件库样式、驻留、可关。
    ErrorExit.show(message, kind: ErrorExitKind.error, messenger: messenger);
  }

  /// 「记」的那一半（弹与不弹都先记）。
  static void _report({
    required String tag,
    required String message,
    Object? error,
    StackTrace? stack,
    String? dedupGroup,
  }) {
    if (error == null) {
      report(tag: tag, error: message, stack: stack, dedupGroup: dedupGroup);
    } else {
      report(
        tag: tag,
        error: error,
        stack: stack,
        summary: message,
        dedupGroup: dedupGroup,
      );
    }
  }

  /// **全局未捕获错误** —— 框架错误（build/layout）＋ 引擎异步错误。
  ///
  /// ⚠️ **旧处理器照旧跑** —— 默认那个 FlutterError.presentError 会把红屏
  ///    打到控制台 ⇒ ⇒ 诊断不许被这一刀吃掉。
  static void installGlobalHandlers() {
    if (_handlersInstalled) return;
    _handlersInstalled = true;

    final previousFlutterHandler = FlutterError.onError;
    _previousFlutterHandler = previousFlutterHandler;
    FlutterError.onError = (FlutterErrorDetails details) {
      report(
        tag: 'FlutterError',
        error: details.exception,
        stack: details.stack,
        summary: details.context?.toDescription(),
      );
      previousFlutterHandler?.call(details);
    };

    final previousAsyncHandler = PlatformDispatcher.instance.onError;
    _previousAsyncHandler = previousAsyncHandler;
    PlatformDispatcher.instance.onError = (Object error, StackTrace stack) {
      report(tag: 'UncaughtAsyncError', error: error, stack: stack);
      return previousAsyncHandler?.call(error, stack) ?? true;
    };
  }
}

/// App 版本／构建号 —— 报告抬头那一行。
///
/// ⚠️ **构建号来自 Flutter 注入的 dart-define**（FLUTTER_BUILD_NAME／
///    FLUTTER_BUILD_NUMBER）⇒ ⇒ 不在构建里跑（单测）时是空 ⇒ ⇒ 如实
///    写 unknown，**不许编**。
String appVersionInfo() {
  const name = String.fromEnvironment('FLUTTER_BUILD_NAME');
  const number = String.fromEnvironment('FLUTTER_BUILD_NUMBER');
  final version = name.isEmpty ? 'unknown' : name;
  final build = number.isEmpty ? 'unknown' : number;
  return '$version ($build)';
}
/// **给 agent 的报告** —— 「复制」按钮复制的就是它。
///
/// ## 形状
///
///     === Shadow Mobile Issue Report ===
///     App: 0.0.1 (1) · android
///     Generated: 2026-12-05T22:40:00.000
///     Issues: 7 (errors 3 / warnings 4)
///
///     --- #1 2026-12-05T21:39:12.345 ERROR [client] TtsEngine  (×12, last 2026-12-05T21:39:20.001) ---
///     出声音失败：TtsEngine: no model bound
///     Stack:
///     #0 ...
///     Context (5 lines before):
///       2026-12-05T21:39:10.001 INFO [app] Xxx
///
/// ## ⚠️ **warning 级也在里面**（2026-12-05 用户逐字那一刀）
///
/// ⚠️ **只收 error ⇒ ⇒ 有一半的失败根本进不了报告** —— 告警也是失败，只是
///    没那么硬（`Logger.warning` 那一族、`reminder_inbox`／`background_*`
///    那一族都在那儿）⇒ ⇒ 这一族现在**两族都收**（**错误在前、告警在后**）。
///
/// ## ⚠️ **封顶**（节流那一半）
///
/// 报告是**给人粘给 agent 的** ⇒ ⇒ 不许无限长 ⇒ ⇒ 最多 [maxEntries] 条 ⇒ ⇒
/// 剩下的**如实说**还有多少条没列 ⇒ ⇒ 不许让 agent 以为那就是全部。
///
/// ## 为什么带**上下文几行**
///
/// ⚠️ 一条错误单独看常常说不清「为什么会错」⇒ ⇒ 错误**之前**那几行往往才是
///    因（哪一步开始不对的）⇒ ⇒ 报告里带上 ⇒ ⇒ agent 少问一轮。
String formatErrorReport({
  required List<LogEntry> logs,
  // ⚠️ **上下文从 5 行抬到 20 行**（2026-12-07 那一刀）—— 「不带栈也能定位
  //    问题」靠的就是**出错前那几行** ⇒ ⇒ 5 行太少 ⇒ ⇒ 20 行。
  int contextBefore = 20,
  // ⚠️ **封顶从 50 抬到 200 条** —— 报告是给 agent 修 bug 用的 ⇒ ⇒ 存储加大的
  //    那一半要在这里**兑现** ⇒ ⇒ 超出的仍然如实写明省略了多少。
  int maxEntries = 200,
}) {
  // 两族都收：**错误在前、告警在后**（每一族内部保持「新→旧」）。
  // ⚠️ **不用 sort** —— Dart 的 List.sort **不保证稳定** ⇒ ⇒ 顺序会飘
  // ⇒ ⇒ 直接分两堆再拼（顺序天然保持）。
  final errors = <int>[];
  final warnings = <int>[];
  for (var i = 0; i < logs.length; i++) {
    if (logs[i].level == LogLevel.error) {
      errors.add(i);
    } else if (logs[i].level == LogLevel.warning) {
      warnings.add(i);
    }
  }
  final indexes = [...errors, ...warnings];

  final buffer = StringBuffer()
    ..writeln('=== Shadow Mobile Issue Report ===')
    ..writeln('App: ${appVersionInfo()} · ${defaultTargetPlatform.name}')
    ..writeln('Generated: ${DateTime.now().toIso8601String()}')
    ..writeln(
      'Issues: ${indexes.length} '
      '(errors ${errors.length} / warnings ${warnings.length})',
    )
    // ⚠️ **告诉 agent 「缓冲里一共存了多少」** —— 存储加大之后，这一格才看得出
    // 「面板里那点只是九牛一毛」⇒ ⇒ 也让 agent 知道上下文可能已经被淘汰。
    ..writeln('Stored logs: ${logs.length} / ${LogState.maxLogs}');

  if (indexes.isEmpty) {
    buffer
      ..writeln()
      ..writeln('(no error or warning entries)');
    return buffer.toString();
  }

  final shown = indexes.length > maxEntries
      ? indexes.sublist(0, maxEntries)
      : indexes;
  if (shown.length < indexes.length) {
    // ⚠️ **不许让 agent 以为那就是全部** ⇒ ⇒ 如实说还差多少。
    buffer.writeln(
      '(showing the first $maxEntries; '
      '${indexes.length - maxEntries} more omitted)',
    );
  }

  var seq = 0;
  for (final index in shown) {
    final entry = logs[index];
    seq++;
    // ⚠️ **重复的那一类**要带上「错了几次／最后一次什么时候」⇒ ⇒ 否则
    //    agent 只看到一行，看不出它一直在错。
    // ⚠️ **取局部变量再拼** —— `lastSeen` 是**公开字段** ⇒ ⇒ 空检查不
    //    能提升类型（编译器当场红）⇒ ⇒ 先落到局部变量。
    final lastSeen = entry.lastSeen;
    final repeat = entry.occurrences > 1
        ? '  (×${entry.occurrences}'
            '${lastSeen == null ? '' : ', last ${lastSeen.toIso8601String()}'})'
        : '';
    buffer
      ..writeln()
      ..writeln(
        '--- #$seq ${entry.timestamp.toIso8601String()} '
        '${entry.level.name.toUpperCase()} '
        '[${entry.source.name}] ${entry.tag}$repeat ---',
      )
      ..writeln(entry.message);

    final stack = entry.stack;
    if (stack != null && stack.isNotEmpty) {
      buffer
        ..writeln('Stack:')
        ..writeln(stack);
    }

    // 上下文：**这条之前**的几行（logs 是新→旧 ⇒ ⇒ 往后就是更早）。
    final start = index + 1;
    final end = (index + 1 + contextBefore).clamp(0, logs.length);
    if (end > start) {
      buffer.writeln('Context (${end - start} lines before):');
      for (var i = start; i < end; i++) {
        final ctx = logs[i];
        buffer.writeln(
          '  ${ctx.timestamp.toIso8601String()} '
          '${ctx.level.name.toUpperCase()} '
          '[${ctx.source.name}] ${ctx.tag}: ${ctx.message}',
        );
      }
    }
  }

  return buffer.toString();
}

/// 单条日志的复制文本 —— 「复制这条」按钮复制的就是它。
String formatLogEntryForClipboard(LogEntry entry) {
  final repeat = entry.occurrences > 1 ? '  (×${entry.occurrences})' : '';
  final buffer = StringBuffer()
    ..writeln(
      '[${entry.timestamp.toIso8601String()}] '
      '${entry.level.name.toUpperCase()} '
      '[${entry.source.name}] ${entry.tag}$repeat',
    )
    ..writeln(entry.message);
  final stack = entry.stack;
  if (stack != null && stack.isNotEmpty) {
    buffer
      ..writeln('Stack:')
      ..writeln(stack);
  }
  return buffer.toString();
}
