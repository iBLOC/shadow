import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;
import 'package:shadow_mobile/asr_engine.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/router/app_router.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/tts_error_banner.dart';

/// **全局横幅的 ASR 那一面** —— 前缀不许替原因下结论 ＋ **配置缺口要给出口**。
///
/// ## 这一族在钉什么
///
/// ⚠️ 2026-11-25 真机读数（MIX4 上长按说话）：横幅上那一行是
/// 「语音没听清：这台大脑一个语音识别引擎都没注册（能力页 → 语音识别档
/// 是空的）：{"error":{"code":5002,...}}」
/// ⇒ ⇒ **前缀与真因互相矛盾**（不是没听清，是这台大脑没装引擎）
/// ⇒ ⇒ **界面还糊着一坨 JSON**（用户逐字：「这个提示太丑了」）
/// ⇒ ⇒ **只说「坏了」却不给路**（用户逐字：「提示用户先去添加模型不可以吗
/// 并提供快捷键去添加」＋「用户可以选择去添加云供应商还是去下载本地模型」）
/// ⇒ ⇒ 这一刀把三件事一起收掉：**中性前缀 ＋ 干净的人话 ＋ 两个出口**。
void main() {
  Widget app(Widget child, {TelencephalonClient? client}) => ProviderScope(
        // ⚠️ **客户端可注入** —— 「这台大脑的 asr 档指向谁」那一格是**读面**
        // ⇒ ⇒ 判据要能被测到 ⇒ ⇒ 不许靠真网络。
        overrides: [
          if (client != null)
            telencephalonClientProvider.overrideWithValue(client),
        ],
        child: MaterialApp(
          // ⚠️ **复数版**（delegates）—— 单数版不带 CupertinoLocalizations
          // ⇒ ⇒ 「zh 不被所有 delegate 支持」那条警告会把这一格打成红。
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

  /// **一台「asr 档没指」的脑** —— 云腿命不中（端脑要先解析出一个 id）。
  TelencephalonClient brainWithoutAsrTier() => TelencephalonClient(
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
  TelencephalonClient brainWithCloudAsrTier() => TelencephalonClient(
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

  testWidgets('❶ ASR 失败 ⇒ 横幅**中性前缀 ＋ 干净人话**，不许糊 JSON', (tester) async {
    AsrEngine.clearFailure();
    // ⚠️ **先报后挂**：横幅的 initState 会补读**已经发生**的那一次
    // （AsrEngine.lastFailure）⇒ ⇒ 广播流里没人听时丢掉的那条，**照样**看得见。
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
      detail: '{"error":{"code":5002,"message":"neuron ASR: NoRegisteredModel"}}',
    );

    await tester.pumpWidget(app(const TtsErrorBanner()));
    await tester.pump();

    // ⚠️ **真因那一段必须在**（它才是用户要处理的）。
    expect(find.textContaining('还没装语音识别引擎'), findsOneWidget);
    // ⚠️ **前缀不许断言成因** ——「没听清」与真因（没装引擎）互相矛盾。
    expect(find.textContaining('没听清'), findsNothing);
    // ⚠️ **界面不许糊 JSON**（用户逐字：「太丑了」）⇒ ⇒ 原话只进日志。
    expect(find.textContaining('NoRegisteredModel'), findsNothing);
    expect(find.textContaining('{'), findsNothing);
  });

  testWidgets('❷ 配置缺口 ⇒ **两个出口**都在，且点了就跳对地方', (tester) async {
    AsrEngine.clearFailure();
    final routes = <String>[];
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );

    await tester.pumpWidget(app(TtsErrorBanner(onNavigate: routes.add)));
    await tester.pump();

    // ⚠️ **两个都要有**（用户逐字：可以去添加云供应商，**也可以**去下载本地模型）。
    expect(find.text('添加云供应商'), findsOneWidget);
    expect(find.text('下载本地模型'), findsOneWidget);

    await tester.tap(find.text('添加云供应商'));
    await tester.pump();

    expect(routes, contains(AppRoutes.manageProviders));
    // ⚠️ **跳走了就把这一条收掉** —— 横幅挂在 MaterialApp.builder 里 ⇒ ⇒
    // ⇒ ⇒ 它在 Router **之上** ⇒ ⇒ 用户已经跟着出口去了新页 ⇒ ⇒ 留着
    // ⇒ ⇒ ＝旧出口追着人跑（真机截图上看得见）。
    expect(find.textContaining('还没装语音识别引擎'), findsNothing);

    // 再报一次 ⇒ ⇒ 另一个出口仍在 ⇒ ⇒ 两页都真能去。
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );
    await tester.pump();
    await tester.tap(find.text('下载本地模型'));
    await tester.pump();

    expect(routes, contains(AppRoutes.manageModels));
  });

  testWidgets('❸ 负控：**真失败**那一族**不许**给出口（给了就是假出口）', (tester) async {
    AsrEngine.clearFailure();
    AsrEngine.reportFailure(
      '转写失败（HTTP 503）',
      kind: AsrFailureKind.failed,
    );

    await tester.pumpWidget(app(const TtsErrorBanner()));
    await tester.pump();

    expect(find.textContaining('转写失败'), findsOneWidget);
    expect(find.text('添加云供应商'), findsNothing);
    expect(find.text('下载本地模型'), findsNothing);
  });

  testWidgets('❺ **判据读不到 ⇒ ⇒ 回落供应商页**（判不了 ≠ 没有）', (tester) async {
    AsrEngine.clearFailure();
    final routes = <String>[];
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );

    await tester.pumpWidget(app(TtsErrorBanner(onNavigate: routes.add)));
    await tester.pump();

    await tester.tap(find.text('添加云供应商'));
    await tester.pump();

    // ⚠️ **读不到 ⇒ ⇒ 供应商页**（那一页**永远存在**）⇒ ⇒ 绝不给一个
    // 「跳过去没有那页」的出口。
    expect(routes, contains(AppRoutes.manageProviders));
    // ⚠️ **判不了 ⇒ ⇒ 不给「指档」那一枚**（那一格**有依据**才给）。
    expect(find.text('指定语音识别模型'), findsNothing);
  });

  testWidgets('❻ **云腿没接上 ⇒ ⇒ 多给一枚「指档」出口**（半出口那一族）', (tester) async {
    AsrEngine.clearFailure();
    final routes = <String>[];
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );

    await tester.pumpWidget(app(
      TtsErrorBanner(onNavigate: routes.add),
      client: brainWithoutAsrTier(),
    ));
    await tester.pump();
    await tester.pump();

    // ⚠️ **这一条钉的是「半出口」那一族** —— asr 档没指 ⇒ ⇒ 云腿命不中
    // ⇒ ⇒ 「加供应商」单独做完**还是** NoRegisteredModel ⇒ ⇒ 那枚「指档」
    // 出口**必须给出来**（它才是缺的那一步）。
    expect(find.text('指定语音识别模型'), findsOneWidget);
    // ⚠️ **还要说清「还差哪一格」**（不只是多一枚按钮）。
    expect(find.textContaining('还没指到任何模型'), findsOneWidget);

    await tester.tap(find.text('指定语音识别模型'));
    await tester.pump();
    // ⚠️ **指档那一格在代理页**（能力档卡住在那儿）⇒ ⇒ 路由要落在那一页。
    expect(routes, contains(AppRoutes.manageAgents));
  });

  testWidgets('❼ **云腿已接上 ⇒ ⇒ 「添加云供应商」指向供应商页**（那一步做完就通）', (tester) async {
    AsrEngine.clearFailure();
    final routes = <String>[];
    AsrEngine.reportFailure(
      '这台大脑还没装语音识别引擎 —— 可以添加云供应商，或下载一个本地模型',
      kind: AsrFailureKind.noEngineRegistered,
    );

    await tester.pumpWidget(app(
      TtsErrorBanner(onNavigate: routes.add),
      client: brainWithCloudAsrTier(),
    ));
    await tester.pump();
    await tester.pump();

    await tester.tap(find.text('添加云供应商'));
    await tester.pump();

    expect(routes, contains(AppRoutes.manageProviders));
    // ⚠️ **云腿接上了 ⇒ ⇒ 不必再给「指档」那一枚**（那一格已经过了）。
    expect(find.text('指定语音识别模型'), findsNothing);
  });
  testWidgets('❹ 负控：**朗读**那一侧的前缀**不许**被这一刀顺手改掉', (tester) async {
    AsrEngine.clearFailure();

    late AppLocalizations l10n;
    await tester.pumpWidget(app(Builder(
      builder: (context) {
        l10n = AppLocalizations.of(context)!;
        return const SizedBox.shrink();
      },
    )));
    await tester.pump();

    // ⚠️ ASR 那一侧：中性上下文（不替原因下结论）。
    expect(l10n.asrFailed('X'), '语音输入失败：X');
    // ⚠️ TTS 那一侧：**原样**（「没播出来」是那一族的真话，没被波及）。
    expect(l10n.ttsSpeakFailed('Y'), '语音没播出来：Y');
  });
}
