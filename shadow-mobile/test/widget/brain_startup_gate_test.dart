import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_en.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_mobile_provider.dart';
import 'package:shadow_mobile/widgets/brain/brain_startup_gate.dart';

// **探针页面** —— 记录自己被构建了几次。
//
// ⚠️ 为什么不用「页面里发请求」来钉：请求是异步的、还要 mock 客户端 ⇒ ⇒
// 判据会脆。**「构建次数」是同步的、可数的** ⇒ ⇒ 而且它正是那条链的
// **上游**（没构建 ⇒ ⇒ 没有 initState ⇒ ⇒ 没有请求）。
class ProbePage extends StatelessWidget {
  const ProbePage(this.builds, {super.key});

  final List<String> builds;

  @override
  Widget build(BuildContext context) {
    builds.add('built');
    return const Scaffold(body: Center(child: Text('页面本体')));
  }
}

/// **大脑就绪门**（2026-11-23 用户逐字：「大脑启动的 loading 应该覆盖每一个
/// 页面，在大脑启动前所有页面的接口请求都会报错，用户体验很差，为应用增加
/// 一个加载过程直到大脑启动」）。
///
/// 钉的是**四格**：
/// ❶ **页面没被构建** ⇒ ⇒ 请求**压根没发出去**（这一格是整件事的承重）；
/// ❷ **就绪 ⇒ 放行**（页面这时才被构建）；
/// ❸ **起不来 ⇒ 原话说出来** ＋ 「重试」（不装还在启动）；
/// ❹ **用户喊停过 ⇒ 不是转圈** ⇒ ⇒ 「大脑已停止」＋「启动大脑」。
void main() {
  final l10n = AppLocalizationsEn();

  Widget wrap(
    BrainStartupGateState gate, {
    required List<String> builds,
  }) {
    return ProviderScope(
      overrides: [
        brainStartupGateStateProvider.overrideWithValue(gate),
      ],
      child: MaterialApp(
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: const [Locale('en'), Locale('zh')],
        locale: const Locale('en'),
        home: BrainStartupGate(child: ProbePage(builds)),
      ),
    );
  }

  BrainStartupGateState gateOf(
    BrainStartupPhase phase, {
    String? message,
    void Function()? onStart,
  }) {
    return BrainStartupGateState(
      phase: phase,
      message: message,
      onStart: () async => onStart?.call(),
    );
  }

  testWidgets('❶ 启动中 ⇒ **页面根本没被构建**（⇒ 请求压根没发出去）',
      (tester) async {
    final builds = <String>[];
    await tester.pumpWidget(wrap(
      gateOf(BrainStartupPhase.starting),
      builds: builds,
    ));
    await tester.pump();

    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.text(l10n.brainStartupStarting), findsOneWidget);
    // ⚠️ **承重那一格** —— 页面没进 widget 树 ⇒ ⇒ 它的 initState 没跑
    // ⇒ ⇒ 那些接口请求**没有发生**（不是「发生了但被遮住」）。
    expect(builds, isEmpty, reason: '页面没被构建 ⇒ 请求没发出去');
    expect(find.text('页面本体'), findsNothing);
  });

  testWidgets('❷ 就绪 ⇒ 放行（页面这时才被构建）', (tester) async {
    final builds = <String>[];
    await tester.pumpWidget(wrap(
      gateOf(BrainStartupPhase.ready),
      builds: builds,
    ));
    await tester.pump();

    expect(builds, hasLength(1));
    expect(find.text('页面本体'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
  });

  testWidgets('❸ 起不来 ⇒ **原话说出来** ＋ 「重试」（不装还在启动）',
      (tester) async {
    final builds = <String>[];
    await tester.pumpWidget(wrap(
      gateOf(BrainStartupPhase.failed, message: 'native boot failed: ENOMEM'),
      builds: builds,
    ));
    await tester.pump();

    expect(find.text(l10n.brainStartupFailed), findsOneWidget);
    expect(find.text('native boot failed: ENOMEM'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
    expect(find.text(l10n.brainStartupRetry), findsOneWidget);
    expect(builds, isEmpty);
  });

  testWidgets('❹ 用户喊停过 ⇒ **不是转圈** ⇒ 「大脑已停止」＋「启动大脑」',
      (tester) async {
    final builds = <String>[];
    await tester.pumpWidget(wrap(
      gateOf(BrainStartupPhase.stoppedByUser),
      builds: builds,
    ));
    await tester.pump();

    expect(find.text(l10n.brainStartupStopped), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
    expect(find.text(l10n.brainStartupStart), findsOneWidget);
    expect(find.text(l10n.brainStartupRetry), findsNothing);
  });

  testWidgets('点「启动大脑」⇒ **真的**调了那个动作（不是摆设按钮）',
      (tester) async {
    var started = 0;
    await tester.pumpWidget(wrap(
      gateOf(BrainStartupPhase.stoppedByUser, onStart: () => started++),
      builds: <String>[],
    ));
    await tester.pump();

    await tester.tap(find.text(l10n.brainStartupStart));
    await tester.pump();
    expect(started, 1);
  });

  // ---- 纯函数：状态 → 门画哪一态 -----------------------------------------

  test('brainStartupPhaseOf：running ⇒ 放行；error ⇒ 原话；starting ⇒ 转圈', () {
    expect(
      brainStartupPhaseOf(const EncephalonMobileState(
        status: EncephalonMobileStatus.running,
      )),
      BrainStartupPhase.ready,
    );
    expect(
      brainStartupPhaseOf(const EncephalonMobileState(
        status: EncephalonMobileStatus.error,
        errorMessage: 'boom',
      )),
      BrainStartupPhase.failed,
    );
    expect(
      brainStartupPhaseOf(const EncephalonMobileState(
        status: EncephalonMobileStatus.starting,
      )),
      BrainStartupPhase.starting,
    );
  });

  test('⚠️ 两种「stopped」**必须分开**：还没起 ⇒ 转圈；用户喊停 ⇒ 说实话', () {
    // 「还没开始启动」（App 刚起来）⇒ ⇒ 转圈。
    expect(
      brainStartupPhaseOf(const EncephalonMobileState(
        status: EncephalonMobileStatus.stopped,
      )),
      BrainStartupPhase.starting,
    );
    // 「用户喊停过」⇒ ⇒ 说实话 ＋ 给按钮（**不许**转圈骗人）。
    expect(
      brainStartupPhaseOf(const EncephalonMobileState(
        status: EncephalonMobileStatus.stopped,
        stoppedByUser: true,
      )),
      BrainStartupPhase.stoppedByUser,
    );
  });
}
