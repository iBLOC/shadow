import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/log_provider.dart';
import 'package:shadow_mobile/services/error_reporter.dart';
import 'package:shadow_mobile/services/log_service.dart';

/// **错误回报器**的判据 —— 「每一个 error 都要能在日志里看到，并可复制发给
/// agent 修」这一刀的**承重部分**。
///
/// ## 这一刀钉住的是哪几件
///
/// ❶ **单一入口**：report／notify 都把错误交给日志面（tag／正文／栈在位）。
/// ❷ **全局钩子**：框架错误与引擎异步错误**也**进日志面 —— 那一格是
///    「界面没弹提示 ⇒ 误读成没出错」的病根。
/// ❸ **报告格式**：正文、栈、错误前的上下文、抬头（版本／平台／时间）。
/// ❹ **接进日志面**：启动装的那把刀真把错误写进了 LogService。
void main() {
  late void Function(FlutterErrorDetails)? savedFlutterHandler;
  late bool Function(Object, StackTrace)? savedAsyncHandler;
  late List<ErrorReport> reports;

  setUp(() {
    savedFlutterHandler = FlutterError.onError;
    savedAsyncHandler = PlatformDispatcher.instance.onError;
    // ⚠️ **测试框架那两个处理器会把「故意制造的错误」当成用例失败**
    //    ⇒ ⇒ 先换成哑的（这一刀只关心「错误有没有进日志面」）。
    FlutterError.onError = (details) {};
    PlatformDispatcher.instance.onError = (error, stack) => true;
    reports = [];
    ErrorReporter.install(sink: reports.add);
  });

  tearDown(() {
    ErrorReporter.uninstall();
    FlutterError.onError = savedFlutterHandler;
    PlatformDispatcher.instance.onError = savedAsyncHandler;
  });

  group('单一入口', () {
    test('report：错误交给日志面，tag／正文／栈都在', () {
      ErrorReporter.report(
        tag: 'mcp_screen',
        error: 'HTTP 503',
        stack: StackTrace.current,
      );

      expect(reports, hasLength(1));
      expect(reports.first.tag, 'mcp_screen');
      expect(reports.first.message, contains('HTTP 503'));
      expect(reports.first.stackText, isNotEmpty);
    });

    test('report：摘要拼在正文前面（人话在前，原文在后）', () {
      ErrorReporter.report(
        tag: 'x',
        error: 'no engine registered',
        summary: '读取记忆失败',
      );

      expect(reports.first.message, contains('读取记忆失败'));
      expect(reports.first.message, contains('no engine registered'));
    });

    test('report：日志面自己抛了也不许把 App 带崩', () {
      ErrorReporter.install(
        sink: (report) => throw StateError('日志面炸了'),
      );

      expect(
        () => ErrorReporter.report(tag: 'x', error: 'boom'),
        returnsNormally,
      );
    });

    test('report：还没装 sink 时不抛（只落控制台）', () {
      ErrorReporter.uninstall();

      expect(
        () => ErrorReporter.report(tag: 'x', error: 'boom'),
        returnsNormally,
      );
    });

    testWidgets('notify：既记进日志面，也弹同样的提示', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => ErrorReporter.notify(
                  context,
                  tag: 'chat_screen',
                  message: '发送失败',
                  error: 'HTTP 500',
                ),
                child: const Text('go'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('go'));
      await tester.pump();

      expect(reports, hasLength(1));
      expect(reports.first.tag, 'chat_screen');
      expect(reports.first.message, contains('发送失败'));
      expect(find.text('发送失败'), findsOneWidget,
          reason: '弹给用户看的那句话必须与原来一模一样');
    });
  });

  group('全局钩子（没被接住的错误）', () {
    test('框架错误：FlutterError.onError 也进日志面', () {
      final error = StateError('build 里炸了');
      FlutterError.onError!(
        FlutterErrorDetails(
          exception: error,
          stack: StackTrace.current,
        ),
      );

      expect(reports, hasLength(1));
      expect(reports.first.tag, 'FlutterError');
      expect(reports.first.message, contains('build 里炸了'));
    });

    test('引擎异步错误：PlatformDispatcher.onError 也进日志面', () {
      final error = StateError('future 炸了');
      PlatformDispatcher.instance.onError!(
        error,
        StackTrace.current,
      );

      expect(reports, hasLength(1));
      expect(reports.first.tag, 'UncaughtAsyncError');
      expect(reports.first.message, contains('future 炸了'));
    });
  });

  group('给 agent 的报告', () {
    test('正文、栈、抬头、错误前的上下文都在', () {
      final service = LogService();
      service.addDartLog('App', 'INFO', '大脑启动');
      service.addClientError(tag: 'TtsEngine', message: '出声音失败');

      final report = formatErrorReport(logs: service.state.logs);

      expect(report, contains('=== Shadow Mobile Issue Report ==='));
      expect(report, contains('Issues: 1 (errors 1 / warnings 0)'));
      expect(report, contains('出声音失败'));
      expect(report, contains('TtsEngine'));
      expect(report, contains('Context (1 lines before):'),
          reason: '错误之前那几行才是因 ⇒ ⇒ 报告必须带上');
      expect(report, contains('大脑启动'));
    });

    test('栈单独一格（不与正文混在一起）', () {
      final service = LogService();
      service.addClientError(
        tag: 'X',
        message: '炸了',
        stack: '#0 frame one',
      );

      final report = formatErrorReport(logs: service.state.logs);

      expect(report, contains('Stack:'));
      expect(report, contains('#0 frame one'));
    });

    test('没有错误时如实说没有（不许编一条出来）', () {
      final service = LogService();
      service.addDartLog('App', 'INFO', '一切正常');

      final report = formatErrorReport(logs: service.state.logs);

      expect(report, contains('Issues: 0 (errors 0 / warnings 0)'));
      expect(report, contains('(no error or warning entries)'));
    });

    test('warning 级也在报告里（告警也是失败）', () {
      final service = LogService();
      service.addDartLog('ReminderInbox', 'WARNING', '提醒没送出去');

      final report = formatErrorReport(logs: service.state.logs);

      expect(report, contains('Issues: 1 (errors 0 / warnings 1)'));
      expect(report, contains('提醒没送出去'));
      expect(report, contains('WARNING'));
    });

    test('错误在前、告警在后（两族都收，但硬的那族先说）', () {
      final service = LogService();
      service.addDartLog('ReminderInbox', 'WARNING', '告警那条');
      service.addClientError(tag: 'TtsEngine', message: '错误那条');

      final report = formatErrorReport(logs: service.state.logs);

      // ⚠️ **盯块头，不盯正文** —— 正文还会出现在**上下文行**里 ⇒ ⇒ 盯正文
      //    会「碰巧」为真 ⇒ ⇒ 承重的那一格必须是**告警那一块的块头**。
      // ⚠️ **认块头的尾巴**（' ---'）—— 上下文行里那一行是「… ReminderInbox: 正文」
      //    ⇒ ⇒ 带 ' ---' 的那个字符串**只**可能是块头 ⇒ ⇒ 承重得住。
      final warningBlock = report.indexOf('WARNING [app] ReminderInbox ---');
      expect(warningBlock, greaterThan(0), reason: '告警那一块必须在报告里');
      expect(report.indexOf('错误那条'), lessThan(warningBlock),
          reason: '错误在前、告警在后');
    });

    test('同一类失败：次数与最后一次时间都写在报告里', () {
      final service = LogService();
      service.addClientError(tag: 'UsbRouting', message: 'USB 路由探测失败');
      service.addClientError(tag: 'UsbRouting', message: 'USB 路由探测失败');

      final report = formatErrorReport(logs: service.state.logs);

      expect(report, contains('×2'),
          reason: 'agent 要知道它不是一次，是一直错');
      expect(report, contains('last '));
    });

    test('报告封顶：剩下的如实说还差多少条（不许让 agent 以为那就是全部）', () {
      final service = LogService();
      for (var i = 0; i < 60; i++) {
        service.addClientError(tag: 'x$i', message: '失败 $i');
      }

      final report = formatErrorReport(logs: service.state.logs, maxEntries: 50);

      expect(report, contains('showing the first 50'));
      expect(report, contains('10 more omitted'));
    });
  });

  group('接进日志面', () {
    test('启动装的那把刀真把错误写进了 LogService', () async {
      final container = ProviderContainer();
      addTearDown(container.dispose);

      installErrorReporting(container);
      ErrorReporter.report(tag: 'x', error: 'boom');

      // ⚠️ 写入走 runOutsideBuild（微任务）⇒ ⇒ 等一拍再断言。
      await Future<void>.delayed(Duration.zero);

      final logs = container.read(logServiceProvider).logs;
      expect(logs, hasLength(1));
      expect(logs.first.level, LogLevel.error);
      expect(logs.first.source, LogSource.client);
      expect(logs.first.tag, 'x');
      expect(logs.first.message, contains('boom'));
    });
  });
}
