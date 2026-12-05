import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_zh.dart';
import 'package:shadow_mobile/providers/log_provider.dart';
import 'package:shadow_mobile/screens/logs_screen.dart';
import 'package:shadow_mobile/services/log_service.dart';

/// **系统日志页**的判据 —— 「日志页显示的是真日志」＋「能复制给 agent」。
///
/// ## 这一刀钉住的是哪几件
///
/// ❶ **假数据退场** —— 这一页以前硬塞了三条编造的示例日志（「端脑启动
///    成功」／「数据库超时」／「连不上海马体」）⇒ ⇒ 用户看见的是**谎话**
///    ⇒ ⇒ 现在页面只读日志面 ⇒ ⇒ 示例那三条必须**不在**页面上。
/// ❷ **复制错误报告** —— 一次复制 ⇒ ⇒ 剪贴板里那份文本**带抬头、带栈、
///    带错误正文** ⇒ ⇒ 可以直接粘给 agent。
/// ❸ **复制失败必须说出来** —— 失败不许长得像成功。
void main() {
  late List<MethodCall> clipboardCalls;
  late LogService service;
  var clipboardFails = false;

  final l10n = AppLocalizationsZh();

  setUp(() {
    clipboardCalls = [];
    clipboardFails = false;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        if (clipboardFails) {
          throw PlatformException(code: 'E', message: '剪贴板不可用');
        }
        clipboardCalls.add(call);
      }
      return null;
    });

    service = LogService();
    service.addDartLog('EncephalonRuntime', 'INFO', '端脑启动成功');
    service.addClientError(tag: 'TtsEngine', message: '出声音失败');
    // ⚠️ **warning 级也在报告里** —— 用户逐字那一刀（告警也是失败）。
    service.addDartLog('ReminderInbox', 'WARNING', '提醒没送出去');
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, null);
  });

  Widget wrap() {
    return ProviderScope(
      overrides: [logServiceProvider.overrideWith((ref) => service)],
      child: MaterialApp(
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: const [Locale('zh'), Locale('en')],
        // ⚠️ **钉死 locale** —— 测的是中文那一份（平台默认语言在测试里是 en
        //    ⇒ ⇒ 不钉住的话页面显示的是英文文案，断言会对不上）。
        locale: const Locale('zh'),
        home: const LogsPage(),
      ),
    );
  }

  String clipboardText() {
    final args = clipboardCalls.first.arguments as Map;
    return args['text'] as String;
  }

  testWidgets('页面显示的是真日志，不是编造的示例', (tester) async {
    await tester.pumpWidget(wrap());
    await tester.pump();

    expect(find.textContaining('出声音失败'), findsOneWidget);
    expect(find.textContaining('端脑启动成功'), findsOneWidget);
    expect(find.textContaining(l10n.logsTelencephalonStarted), findsNothing,
        reason: '以前那三条示例日志是编造的 ⇒ ⇒ 一条都不许再出现');
  });

  testWidgets('「复制问题报告」：剪贴板里那份能直接粘给 agent', (tester) async {
    await tester.pumpWidget(wrap());
    await tester.pump();

    await tester.tap(find.byTooltip(l10n.logsCopyIssueReport));
    await tester.pump();

    expect(clipboardCalls, hasLength(1));
    final text = clipboardText();
    expect(text, contains('=== Shadow Mobile Issue Report ==='));
    expect(text, contains('出声音失败'));
    expect(text, contains('TtsEngine'));
    expect(text, contains('提醒没送出去'),
        reason: 'warning 级也是失败 ⇒ ⇒ 必须在那份报告里');
  });

  testWidgets('单条也能复制（不必先导出一份）', (tester) async {
    await tester.pumpWidget(wrap());
    await tester.pump();

    // ⚠️ **按「那一条」定位，不按 tooltip 定位** —— 现在列表里同时有错误、
    //    告警与信息三条 ⇒ ⇒ 按 tooltip 找「第一个」会点到**别的行**上
    //    ⇒ ⇒ 找到含错误正文那一格，点它自己的复制按钮。
    final tile = find
        .ancestor(
          of: find.textContaining('出声音失败'),
          matching: find.byType(ListTile),
        )
        .first;
    await tester.tap(find.descendant(of: tile, matching: find.byIcon(Icons.copy)));
    await tester.pump();

    expect(clipboardCalls, hasLength(1));
    expect(clipboardText(), contains('出声音失败'));
  });

  testWidgets('复制失败必须说出来（不许长得像成功）', (tester) async {
    clipboardFails = true;
    await tester.pumpWidget(wrap());
    await tester.pump();

    await tester.tap(find.byTooltip(l10n.logsCopyIssueReport));
    await tester.pump();

    expect(find.textContaining(l10n.logsCopyFailed('')), findsOneWidget,
        reason: '复制失败要说出来（含原因）⇒ ⇒ 否则用户以为已经复制走了');
  });
}
