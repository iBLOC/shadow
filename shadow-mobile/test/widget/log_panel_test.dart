import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:logging/logging.dart';
import 'package:shadcn_ui/shadcn_ui.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/log_provider.dart';
import 'package:shadow_mobile/services/log_service.dart';
import 'package:shadow_mobile/widgets/log_panel_section.dart';

import 'test_helper.dart';

/// 日志面板（设置 → 高级 → 日志）的数据桥 —— 2026-11-01 之前它**永远空白**：
///
/// 原先唯一的数据源是 `Runtime.exec("logcat …")`，而 MIUI 对 app uid 的
/// logcat 是彻底封锁的（真机实测 `run-as … logcat -d` 挂死且零输出）；
/// 备用的 Prefrontal SSE 读的是遗留运行时的端口（默认不启动 ⇒ null ⇒
/// 静默跳过）。这里钉住修复后的两座桥：
///
///  1. **EventChannel 桥**：宿主侧 AppLog（写入端抄送 + 回放）经
///     `com.ibloc.shadow/mnn_logs` 进面板 —— mock 通道在 onListen 时
///     先推回放（端脑冷启动日志）再实时；
///  2. **Dart logging 桥**：`wireDartLoggingIntoLogPanel` 把
///     `Logger.root.onRecord` 领进面板。
///
/// 另外钉住显示契约：每条日志标**真实 tag**（EncephalonRuntime…），
/// 不是写死的 `[MNN]`/`[Pre]`；面板收起重展**不重复**回放。
void main() {
  testSetup();

  final replayEntries = [
    {
      'timestamp': 1730000000000,
      'level': 'info',
      'tag': 'EncephalonRuntime',
      'message': '✅ Encephalon started on port 41207 (agent surface: 39811)',
    },
    {
      'timestamp': 1730000001000,
      'level': 'error',
      'tag': 'EncephalonRuntime',
      'message': '❌ nativeSetAdminToken returned: -3',
    },
  ];

  MockStreamHandlerEventSink? liveSink;
  var listenCount = 0;

  void installStreamMock() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockStreamHandler(
      const EventChannel('com.ibloc.shadow/mnn_logs'),
      MockStreamHandler.inline(
        onListen: (arguments, events) {
          listenCount++;
          liveSink = events;
          // 宿主 AppLog.subscribe(replay = true) 的形状：先回放存量。
          for (final entry in replayEntries) {
            events.success(entry);
          }
        },
        onCancel: (arguments) {
          liveSink = null;
        },
      ),
    );
  }

  /// mock 必须在**每个 testWidgets body 内**（pump 之前）安装 —— 装在
  /// `setUp` 里事件会静默丢失（listen 被拦截、回送不达；2026-11-01 实测，
  /// 同一 mock 装在 body 里就正常）。疑为 binding 在 setUp 与 testWidgets
  /// 之间的重置时序问题。
  Future<void> pumpPanel(
    WidgetTester tester, {
    List<Override> overrides = const [],
  }) {
    installStreamMock();
    return pumpWidgetForTest(
      tester,
      ProviderScope(
        overrides: [
          ...getTestOverrides(),
          ...overrides,
        ],
        child: withShadTheme(
          MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: const [Locale('zh'), Locale('en')],
            home: const Scaffold(
              body: SizedBox(
                height: 600,
                width: 500,
                child: LogPanelSection(),
              ),
            ),
          ),
        ),
      ),
    );
  }

  setUp(() {
    listenCount = 0;
    liveSink = null;
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockStreamHandler(
      const EventChannel('com.ibloc.shadow/mnn_logs'),
      null,
    );
  });

  testWidgets('EventChannel 桥：回放的端脑启动日志直接出现在面板里', (tester) async {
    await pumpPanel(tester);
    await tester.pump(const Duration(milliseconds: 100));

    final l10n = l10nOf(tester);
    expect(find.text(l10n.logsEmpty), findsNothing,
        reason: '有回放日志时不得显示空态');
    expect(
      find.textContaining('Encephalon started on port 41207'),
      findsOneWidget,
    );
  });

  testWidgets('显示契约：条目标真实 tag，不是写死的 [MNN]/[Pre]', (tester) async {
    await pumpPanel(tester);
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.text('[EncephalonRuntime]'), findsNWidgets(2));
    expect(find.text('[MNN]'), findsNothing);
    expect(find.text('[Pre]'), findsNothing);
  });

  testWidgets('实时事件：onListen 之后推的也进面板', (tester) async {
    await pumpPanel(tester);
    await tester.pump(const Duration(milliseconds: 100));

    liveSink?.success({
      'timestamp': 1730000002000,
      'level': 'warning',
      'tag': 'EncephalonRuntime',
      'message': 'Health check failed: timeout',
    });
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.textContaining('Health check failed'), findsOneWidget);
  });

  testWidgets('Dart logging 桥：Logger 记录经 wiring 进面板', (tester) async {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    final sub = wireDartLoggingIntoLogPanel(container);
    addTearDown(sub.cancel);

    Logger('EncephalonMobileNotifier').info('嵌入式大脑启动成功, 端口: 41207');
    await tester.pumpWidget(const SizedBox());

    // wiring 写的是这个 container 的 LogService —— 直接读状态断言。
    final state = container.read(logServiceProvider);
    expect(
      state.logs.any((e) =>
          e.source.name == 'app' &&
          e.tag == 'EncephalonMobileNotifier' &&
          e.message.contains('嵌入式大脑启动成功')),
      isTrue,
      reason: 'wireDartLoggingIntoLogPanel 必须把 root logger 的记录领进面板数据',
    );
  });

  testWidgets('SEVERE 级别映射为 error', (tester) async {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    final sub = wireDartLoggingIntoLogPanel(container);
    addTearDown(sub.cancel);

    Logger('ChatProvider').severe('发送失败');
    await tester.pumpWidget(const SizedBox());

    final state = container.read(logServiceProvider);
    expect(
      state.logs.any((e) => e.level.name == 'error' && e.message == '发送失败'),
      isTrue,
    );
  });

  testWidgets('幂等：面板收起重展不重复回放（connectMnn 只 listen 一次）',
      (tester) async {
    installStreamMock();

    // 设置页的折叠/重展**不重建 ProviderScope**（scope 挂在进程级的
    // UncontrolledProviderScope 上）—— 幂等要在**同一个 LogService** 上验：
    // 面板子树销毁 → 重建（两次 initState），但 connectMnn 只 listen 一次。
    var showPanel = true;
    late StateSetter setter;
    await pumpWidgetForTest(
      tester,
      ProviderScope(
        overrides: [
          ...getTestOverrides(),
        ],
        child: withShadTheme(
          MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: const [Locale('zh'), Locale('en')],
            home: StatefulBuilder(
              builder: (context, setState) {
                setter = setState;
                return Scaffold(
                  body: SizedBox(
                    height: 600,
                    width: 500,
                    child: showPanel ? const LogPanelSection() : null,
                  ),
                );
              },
            ),
          ),
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 100));
    expect(listenCount, 1);
    expect(find.textContaining('Encephalon started on port 41207'),
        findsOneWidget);

    // 折叠：子树销毁；再重展：重新 initState —— LogService 是同一个。
    setter(() => showPanel = false);
    await tester.pump(const Duration(milliseconds: 100));
    setter(() => showPanel = true);
    await tester.pump(const Duration(milliseconds: 100));

    expect(listenCount, 1,
        reason: 'connectMnn 必须幂等 —— 否则每次展开都重复回放同一批存量');
    expect(find.textContaining('Encephalon started on port 41207'),
        findsOneWidget);
  });

  testWidgets('工具栏按钮换底层后：真是 AstryxIconButton，且原来的无名图标按钮有了无障碍名', (tester) async {
    await pumpPanel(tester);
    // 委托层「保 API，换底层」——树里真出现 astryx 组件，而不是 import 成功就算数。
    expect(find.byType(ShadIconButton), findsNothing);
    expect(find.byType(AstryxIconButton), findsNWidgets(3),
        reason: '导出／清除／复制错误报告三枚图标按钮走 SettingIconButton → AstryxIconButton');

    final l10n = l10nOf(tester);
    // 原来 ShadIconButton 没有无障碍名（读屏只听到「按钮」）——委托层
    // 补上这一格是净增，钉的是「真正发给读屏的那句话」。
    final buttons = find.byType(AstryxIconButton);
    // matchesSemantics 对未列的 flag 是**严格**的：真节点带 isButton/
    // isEnabled/isFocusable —— 不列反而红（与 astryx_controls_test 同一课）。
    expect(
      tester.getSemantics(buttons.at(0)),
      matchesSemantics(
        label: l10n.logsExport,
        hasTapAction: true,
        isButton: true,
        hasEnabledState: true,
        isEnabled: true,
        isFocusable: true,
      ),
      reason: '导出按钮的无障碍名来自 l10n —— 丢了读屏只听到「按钮」',
    );
    expect(
      tester.getSemantics(buttons.at(1)),
      matchesSemantics(
        label: l10n.logsClearAll,
        hasTapAction: true,
        isButton: true,
        hasEnabledState: true,
        isEnabled: true,
        isFocusable: true,
      ),
      reason: '清除按钮同理（名字配错＝读屏说错动作，比没有名字更糟）',
    );
    // ⚠️ **第三枚是「复制错误报告」** —— 2026-12-05 那一刀加的：
    //    「便于复制发给 agent 修」的那一格 ⇒ ⇒ 读屏也得念得出它是什么。
    expect(
      tester.getSemantics(buttons.at(2)),
      matchesSemantics(
        label: l10n.logsCopyErrorReport,
        hasTapAction: true,
        isButton: true,
        hasEnabledState: true,
        isEnabled: true,
        isFocusable: true,
      ),
    );
  });
  testWidgets('错误条目能复制到剪贴板（便于发给 agent 修）', (tester) async {
    final clipboardCalls = <MethodCall>[];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        clipboardCalls.add(call);
      }
      return null;
    });
    addTearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, null);
    });

    final service = LogService();
    service.addClientError(
      tag: 'TtsEngine',
      message: '出声音失败',
      stack: '#0 frame one',
    );

    await pumpPanel(
      tester,
      overrides: [logServiceProvider.overrideWith((ref) => service)],
    );
    await tester.pump(const Duration(milliseconds: 100));

    // ⚠️ **按「那一条」定位，不按 tooltip 定位** —— 面板里同时有回放的那
    //    几条（同一个 tooltip）⇒ ⇒ 按 tooltip 找会「命中多个」⇒ ⇒ 找到
    //    **含错误正文那一行**，点它自己的复制按钮。
    final row = find
        .ancestor(
          of: find.textContaining('出声音失败'),
          matching: find.byType(Row),
        )
        .first;
    await tester.tap(find.descendant(of: row, matching: find.byIcon(Icons.copy)));
    await tester.pump();

    expect(clipboardCalls, hasLength(1));
    final args = clipboardCalls.first.arguments as Map;
    final text = args['text'] as String;
    expect(text, contains('出声音失败'));
    expect(text, contains('#0 frame one'),
        reason: '栈也要在复制文本里 —— agent 靠它定位');
  });
}
