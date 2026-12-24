import 'dart:convert';

import 'package:a2ui_flutter/a2ui_flutter.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;
import 'package:shadow_mobile/asr_engine.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/encephalon_provider.dart';
import 'package:shadow_mobile/router/app_router.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';
import 'package:shadow_mobile/tts_engine.dart';
import 'package:shadow_mobile/widgets/notice_dock.dart';
import 'package:shadow_mobile/widgets/voice/voice_notice_card.dart';

/// **语音告警卡**（A2UI 渲染 ＋ 停在底部）—— 这一族钉的是四件事：
///
/// ❶ **说真话** —— 中性前缀 ＋ 干净人话（不许糊 JSON），且**归因跟着
///    失败一起到**（归因决定给不给出口）。
/// ❷ **配置缺口给出口，真失败不给**（给了就是假出口）⇒ ⇒ 点下去要真
///    跳到那一页 ⇒ ⇒ 跳走就把这一条收掉。
/// ❸ **A2UI 渲染** —— 那一块面**真的由官方 processor 画出来**（不许是
///    一句拼出来的文字 ⇒ ⇒ 「用了 A2UI」这句话要能被看见）。
/// ❹ **停在内容之下** —— 2026-12-04 用户逐字：「这个app告警在设备最上
///    方 兼容性太差了」⇒ ⇒ 旧那版挂在根部 Column 的**顶上** ⇒ ⇒ 压在
///    系统状态栏那一行上（真机截图逐字可见）。
void main() {
  setUp(() {
    AsrEngine.clearFailure();
    TtsEngine.clearFailure();
    TtsEngine.clearSkip();
  });

  /// **卡片自己的拓扑**（在一个 Scaffold 里）。
  Widget cardApp(Widget child, {EncephalonClient? client}) =>
      ProviderScope(
        overrides: [
          if (client != null)
            encephalonClientProvider.overrideWithValue(client),
        ],
        child: MaterialApp(
          localizationsDelegates: [
            AppLocalizations.delegate,
            ...GlobalMaterialLocalizations.delegates,
            GlobalWidgetsLocalizations.delegate,
          ],
          supportedLocales: const [Locale('zh')],
          locale: const Locale('zh'),
          home: Scaffold(body: child),
        ),
      );

  /// **与 main.dart 同拓扑** —— builder 的结果在 Navigator **之上**
  /// ⇒ ⇒ 通知面那棵子树**没有 Overlay 祖先**（官方 Button 在 props 校验
  /// 不过时会包一层 Tooltip ⇒ ⇒ 它在 build 期就要找 Overlay ⇒ ⇒ 一次
  /// 校验失败＝整棵树 ErrorWidget ⇒ ⇒ 2026-11-20 真机砖过）。
  Widget dockApp({
    void Function(String route)? onNavigate,
    EncephalonClient? client,
  }) =>
      ProviderScope(
        overrides: [
          if (client != null)
            encephalonClientProvider.overrideWithValue(client),
        ],
        child: MaterialApp(
          localizationsDelegates: [
            AppLocalizations.delegate,
            ...GlobalMaterialLocalizations.delegates,
            GlobalWidgetsLocalizations.delegate,
          ],
          supportedLocales: const [Locale('zh')],
          locale: const Locale('zh'),
          builder: (context, navigator) => NoticeDock(
            onNavigate: onNavigate,
            child: navigator ?? const SizedBox.shrink(),
          ),
          home: const Scaffold(body: SizedBox.expand()),
        ),
      );

  /// **一台「asr 档没指」的脑** —— 云腿命不中（大脑要先解析出一个 id）。
  EncephalonClient brainWithoutAsrTier() => EncephalonClient(
    baseUrl: 'http://127.0.0.1:60080',
    client: http_testing.MockClient((request) async {
      if (request.url.path == '/model/defaults') {
        return http.Response(jsonEncode({'defaults': {}}), 200);
      }
      if (request.url.path == '/models/providers') {
        return http.Response(jsonEncode([]), 200);
      }
      return http.Response('Not Found', 404);
    }),
  );

  /// **一台「asr 档指着一枚云模型」的脑** —— 云腿已接上。
  EncephalonClient brainWithCloudAsrTier() => EncephalonClient(
    baseUrl: 'http://127.0.0.1:60080',
    client: http_testing.MockClient((request) async {
      if (request.url.path == '/model/defaults') {
        return http.Response(
          jsonEncode({'defaults': {'asr': 'mock-asr-1'}}),
          200,
        );
      }
      if (request.url.path == '/models/providers') {
        return http.Response(
          jsonEncode([
            {
              'id': 'mockasr',
              'provider_type': 'openai_compatible',
              'builtin': false,
              'models': [
                {'id': 'mock-asr-1', 'name': 'mock-asr-1'},
              ],
            },
          ]),
          200,
        );
      }
      return http.Response('Not Found', 404);
    }),
  );

  testWidgets('❶ ASR 失败 ⇒ 卡片说真话，且**是 A2UI 画出来的那一块**',
      (tester) async {
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
      detail: '{"error":{"code":5002,"message":"neuron ASR: NoRegisteredModel"}}',
    );

    await tester.pumpWidget(cardApp(const VoiceNoticeCard()));
    await tester.pump();

    // ⚠️ **真因那一段必须在**（它才是用户要处理的）。
    expect(find.textContaining('还没装语音识别引擎'), findsOneWidget);
    // ⚠️ **前缀不许断言成因** ——「没听清」与真因（没装引擎）互相矛盾。
    expect(find.textContaining('没听清'), findsNothing);
    // ⚠️ **界面不许糊 JSON**（用户逐字：「太丑了」）⇒ ⇒ 原话只进日志。
    expect(find.textContaining('NoRegisteredModel'), findsNothing);
    // ⚠️ **那一块面是 A2UI 画出来的**（不是一句拼出来的文字）。
    expect(find.byType(A2uiSurface), findsOneWidget);
  });

  testWidgets('❷ 配置缺口 ⇒ 两个出口都在，点了就跳对地方并收掉这一条',
      (tester) async {
    final routes = <String>[];
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );

    await tester.pumpWidget(cardApp(VoiceNoticeCard(onNavigate: routes.add)));
    await tester.pump();

    expect(find.text('添加云供应商'), findsOneWidget);
    expect(find.text('下载本地模型'), findsOneWidget);

    await tester.tap(find.text('添加云供应商'));
    await tester.pump();

    expect(routes, contains(AppRoutes.manageProviders));
    // ⚠️ **跳走了就把这一条收掉** —— 用户已经跟着出口去了新页 ⇒ ⇒ 留着
    // ＝旧出口追着人跑。
    expect(find.textContaining('还没装语音识别引擎'), findsNothing);

    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );
    await tester.pump();
    await tester.tap(find.text('下载本地模型'));
    await tester.pump();

    expect(routes, contains(AppRoutes.manageModels));
  });

  testWidgets('❸ 负控：真失败那一族不许给出口（给了就是假出口）',
      (tester) async {
    AsrEngine.reportFailure(
      '转写失败（HTTP 503）',
      kind: AsrFailureKind.failed,
    );

    await tester.pumpWidget(cardApp(const VoiceNoticeCard()));
    await tester.pump();

    expect(find.textContaining('转写失败'), findsOneWidget);
    expect(find.text('添加云供应商'), findsNothing);
    expect(find.text('下载本地模型'), findsNothing);
  });

  testWidgets('❹ 云腿没接上 ⇒ 多给一枚「指档」出口，并说清还差哪一格',
      (tester) async {
    final routes = <String>[];
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );

    await tester.pumpWidget(cardApp(
      VoiceNoticeCard(onNavigate: routes.add),
      client: brainWithoutAsrTier(),
    ));
    await tester.pump();
    await tester.pump();

    expect(find.text('指定语音识别模型'), findsOneWidget);
    expect(find.textContaining('还没指到任何模型'), findsOneWidget);

    await tester.tap(find.text('指定语音识别模型'));
    await tester.pump();
    expect(routes, contains(AppRoutes.manageAgents));
  });

  testWidgets('❺ 云腿已接上 ⇒ 不必再给「指档」那一枚', (tester) async {
    final routes = <String>[];
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );

    await tester.pumpWidget(cardApp(
      VoiceNoticeCard(onNavigate: routes.add),
      client: brainWithCloudAsrTier(),
    ));
    await tester.pump();
    await tester.pump();

    await tester.tap(find.text('添加云供应商'));
    await tester.pump();

    expect(routes, contains(AppRoutes.manageProviders));
    expect(find.text('指定语音识别模型'), findsNothing);
  });

  testWidgets('❻ 告警停在**内容之下**（不许再压在设备最上方）', (tester) async {
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );

    await tester.pumpWidget(dockApp());
    await tester.pump();

    final noticeTop = tester.getTopLeft(find.byType(A2uiSurface)).dy;
    final contentBottom = tester.getBottomLeft(find.byType(Scaffold)).dy;
    // ⚠️ 这一格钉的是 2026-12-04 用户逐字：「这个app告警在设备最上方
    // 兼容性太差了」⇒ ⇒ 旧那版挂在根部 Column 的**顶上**（压在状态栏上）。
    expect(noticeTop, greaterThanOrEqualTo(contentBottom));
  });

  testWidgets('❼½ 键盘弹起 ⇒ ⇒ 停泊区停在键盘**之上**（不然整张卡被盖住）',
      (tester) async {
    AsrEngine.clearFailure();
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );

    await tester.pumpWidget(ProviderScope(
      child: MaterialApp(
        localizationsDelegates: [
          AppLocalizations.delegate,
          ...GlobalMaterialLocalizations.delegates,
          GlobalWidgetsLocalizations.delegate,
        ],
        supportedLocales: const [Locale('zh')],
        locale: const Locale('zh'),
        // ⚠️ **键盘那一格** —— 键盘**不缩根布局**（它缩的是页面里的
        // Scaffold）⇒ ⇒ 停泊区是根部 Column 的最后一截 ⇒ ⇒ 不加这一格
        // ⇒ ⇒ 整张卡压在键盘底下 ⇒ ⇒ 用户看不见。
        builder: (context, navigator) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            viewInsets: const EdgeInsets.only(bottom: 300),
          ),
          child: NoticeDock(child: navigator ?? const SizedBox.shrink()),
        ),
        home: const Scaffold(body: SizedBox.expand()),
      ),
    ));
    await tester.pump();

    final screenHeight =
        tester.view.physicalSize.height / tester.view.devicePixelRatio;
    final cardBottom = tester.getBottomLeft(find.byType(A2uiSurface)).dy;
    // ⚠️ 这一格钉的是「键盘弹起时那张卡还在看得见的地方」⇒ ⇒ 它的下沿
    // 必须在键盘上沿之上。
    expect(cardBottom, lessThanOrEqualTo(screenHeight - 300 + 0.5));
  });

  testWidgets('❼½½ 负控：键盘没起 ⇒ ⇒ 那一格仍是导航栏的内缩（不是键盘高度）',
      (tester) async {
    await tester.pumpWidget(dockApp());
    await tester.pump();
    final screenHeight =
        tester.view.physicalSize.height / tester.view.devicePixelRatio;
    // 测试视图里 viewPadding.bottom ＝ 0 ⇒ ⇒ 那一格就是 0 ⇒ ⇒ 卡片贴着
    // 屏幕下沿（没有键盘 ⇒ 没有那一格要避）。
    expect(NoticeDock.bottomInset(
      tester.element(find.byType(NoticeDock)),
    ), 0);
    expect(screenHeight, greaterThan(0));
  });

  testWidgets('❼ 根部拓扑（上方没有 Navigator）⇒ 不许红屏、按钮点得动',
      (tester) async {
    final routes = <String>[];
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );

    await tester.pumpWidget(dockApp(onNavigate: routes.add));
    await tester.pump();

    // ⚠️ **不许抛异常**（一次红屏＝整个 App 砖）。
    expect(tester.takeException(), isNull);
    // ⚠️ **卡片画得出来**。
    expect(find.byType(A2uiSurface), findsOneWidget);

    // ⚠️ **A2UI 的按钮点得动**（官方 Button 的动作要真的出去）。
    await tester.tap(find.text('添加云供应商'));
    await tester.pump();

    expect(routes, contains(AppRoutes.manageProviders));
    expect(tester.takeException(), isNull);
  });

  testWidgets('❽ 出声失败 ⇒ 给「语音设置」；设备没内置引擎时再给「去选模型」',
      (tester) async {
    final routes = <String>[];
    TtsEngine.reportFailure(
      'Android 内置 TTS 没初始化（这台设备上它不可用）',
      kind: TtsFailureKind.deviceEngineUnavailable,
    );

    await tester.pumpWidget(cardApp(VoiceNoticeCard(onNavigate: routes.add)));
    await tester.pump();

    expect(find.textContaining('Android 内置 TTS 没初始化'), findsOneWidget);
    expect(find.text('语音设置'), findsOneWidget);
    expect(find.text('去选语音合成模型'), findsOneWidget);

    await tester.tap(find.text('语音设置'));
    await tester.pump();
    expect(routes, contains(AppRoutes.settings));
  });

  testWidgets('❾ 负控：上游那条腿失败 ⇒ 不给「去选语音合成模型」（假出口）',
      (tester) async {
    TtsEngine.reportFailure(
      '大脑合成失败（HTTP 500）',
      kind: TtsFailureKind.engineFailed,
    );

    await tester.pumpWidget(cardApp(const VoiceNoticeCard()));
    await tester.pump();

    expect(find.textContaining('大脑合成失败'), findsOneWidget);
    expect(find.text('语音设置'), findsOneWidget);
    expect(find.text('去选语音合成模型'), findsNothing);
  });

  testWidgets('❿ 负控：朗读那一侧的前缀不许被这一刀顺手改掉', (tester) async {
    late AppLocalizations l10n;
    await tester.pumpWidget(cardApp(Builder(
      builder: (context) {
        l10n = AppLocalizations.of(context)!;
        return const SizedBox.shrink();
      },
    )));
    await tester.pump();

    expect(l10n.asrFailed('X'), '语音输入失败：X');
    expect(l10n.ttsSpeakFailed('Y'), '语音没播出来：Y');
  });

  // ── 误报那一刀（2026-12-23）────────────────────────────────────────
  //
  // ⚠️ **这一族钉的是用户逐字**：「移动端已经配置 asr 和 tts 依然会出现语音
  // 输入失败错误弹窗」⇒ ⇒ 启动那一次失败被当成了**当前事实**。
  // ⇒ ⇒ 两条纪律：① 配置就绪 ⇒ ⇒ 那条旧失败**自己收掉**；② **真失败族
  // 绝不许**跟着消失（不许为了让错误消失把真错误一起吞掉）。

  testWidgets('❶′ 配置就绪 ⇒ ⇒ 那条旧失败自己收掉（不许继续挂着）',
      (tester) async {
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );

    await tester.pumpWidget(cardApp(const VoiceNoticeCard()));
    await tester.pump();
    expect(find.textContaining('还没装语音识别引擎'), findsOneWidget);

    // ⚠️ **配置就绪 ⇒ ⇒ 引擎那一格把它作废** ⇒ ⇒ 屏上这一块必须自己收
    // 掉（不许等下一次失败来盖住它 ⇒ ⇒ 用户会一直看着一条已经不成立的
    // 告警）。
    AsrEngine.invalidateConfigGapFailures();
    await tester.pump();
    await tester.pump();

    expect(find.textContaining('还没装语音识别引擎'), findsNothing);
    expect(AsrEngine.lastFailure, isNull);
  });

  testWidgets('❷′ 关掉它 ⇒ ⇒ 引擎那一格也清（不许下次重建又弹回来）',
      (tester) async {
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );

    await tester.pumpWidget(cardApp(const VoiceNoticeCard()));
    await tester.pump();
    expect(find.textContaining('还没装语音识别引擎'), findsOneWidget);

    await tester.tap(find.byIcon(Icons.close));
    await tester.pump();
    expect(find.textContaining('还没装语音识别引擎'), findsNothing);

    // ⚠️ **引擎那一格也要清** —— 只藏界面 ⇒ ⇒ 下一次卡片重建（换页 / 冷
    // 启 / 路由变化）它又自己回来 ⇒ ⇒ **「持续弹出」**。
    expect(AsrEngine.lastFailure, isNull);

    // ⚠️ **重建一张卡 ⇒ ⇒ 不许再冒出这一条**。
    await tester.pumpWidget(cardApp(const SizedBox.shrink()));
    await tester.pump();
    await tester.pumpWidget(cardApp(const VoiceNoticeCard()));
    await tester.pump();
    expect(find.textContaining('还没装语音识别引擎'), findsNothing);
  });

  testWidgets('❸′ 负控：真失败那一族不许被作废牵连收掉', (tester) async {
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎',
      kind: AsrFailureKind.noEngineRegistered,
    );
    await tester.pumpWidget(cardApp(const VoiceNoticeCard()));
    await tester.pump();

    // ⚠️ **换成真失败那一条**（引擎刚跑过但失败）⇒ ⇒ 屏上这条是真事实。
    AsrEngine.reportFailure('转写失败（HTTP 500）', kind: AsrFailureKind.failed);
    await tester.pump();
    // ⚠️ **再泵一帧** —— 失败流是广播流 ⇒ ⇒ 监听器在**微任务**里跑 ⇒ ⇒ 它
    // setState 的那一次重建要**下一帧**才画出来 ⇒ ⇒ 少一帧就看不见新那句。
    await tester.pump();
    expect(find.textContaining('转写失败'), findsOneWidget);

    // ⚠️ **旁边发生了一次作废**（清掉引擎那一格 ⇒ ⇒ 会广播一次失效）。
    AsrEngine.clearFailure();
    await tester.pump();
    await tester.pump();

    // ⚠️ **真失败那一条不许跟着消失** —— 不许为了让错误消失把真错误吞掉。
    expect(find.textContaining('转写失败'), findsOneWidget);
  });
}
