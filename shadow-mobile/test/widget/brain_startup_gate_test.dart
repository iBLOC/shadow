import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_en.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_mobile_provider.dart';
import 'package:shadow_mobile/widgets/brain/brain_startup_gate.dart';
import 'package:shadow_mobile/widgets/brain/startup_face.dart';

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

/// 一个**可以在用例里翻面**的门 —— 只覆写那一个 provider
/// （`brainStartupGateStateProvider`）⇒ ⇒ 真 provider 根本不会被构造。
class _Flip {
  _Flip(BrainStartupPhase phase)
      : provider = StateProvider<BrainStartupGateState>(
          (_) => _gateOf(phase),
        ) {
    container = ProviderContainer(
      overrides: [
        brainStartupGateStateProvider.overrideWith((ref) => ref.watch(provider)),
      ],
    );
  }

  final StateProvider<BrainStartupGateState> provider;
  late final ProviderContainer container;

  void to(BrainStartupPhase phase) =>
      container.read(provider.notifier).state = _gateOf(phase);
}

BrainStartupGateState _gateOf(
  BrainStartupPhase phase, {
  String? message,
  Future<void> Function()? onStart,
}) {
  return BrainStartupGateState(
    phase: phase,
    message: message,
    onStart: onStart ?? () async {},
  );
}

/// **大脑就绪门**（2026-11-23 用户逐字：「大脑启动的 loading 应该覆盖每一个
/// 页面，在大脑启动前所有页面的接口请求都会报错，用户体验很差，为应用增加
/// 一个加载过程直到大脑启动」）。
///
/// 钉的是**七格**：
/// ❶ **页面没被构建** ⇒ ⇒ 请求**压根没发出去**（这一格是整件事的承重）；
/// ❷ **就绪 ⇒ 放行**（页面这时才被构建；门开着 ⇒ ⇒ 不留那张脸）；
/// ❸ **起不来 ⇒ 原话说出来** ＋ 「重试」（不装还在启动：那一圈是静止的）；
/// ❹ **用户喊停过 ⇒ 不是转圈** ⇒ ⇒ 「大脑已停止」＋「启动大脑」；
/// ❺ **门开了那一下**（2026-12-18）⇒ ⇒ 页面**立刻**进树，脸盖在上面淡出 320ms
///    才摘 —— 那一下不接事件、对读屏隐身、不画按钮，而且是**同一张脸**
///    （入场不重演）、页面**没被重建**；
/// ❻ **系统要求减少动效** ⇒ ⇒ 脸一张都不演、门一开就摘（不演淡出）；
/// ❼ 门在退场途中又关上 ⇒ ⇒ 脸回去当整屏（不卡在「退场中」）。
void main() {
  final l10n = AppLocalizationsEn();

  Widget app(_Flip flip, List<String> builds) {
    final page = ProbePage(builds);
    return UncontrolledProviderScope(
      container: flip.container,
      child: MaterialApp(
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: const [Locale('en'), Locale('zh')],
        locale: const Locale('en'),
        home: BrainStartupGate(child: page),
      ),
    );
  }

  /// 系统说「减少动效」—— 从门的**上面**把这句话传下去（判的是门接没接线）。
  Widget reducedMotionApp(_Flip flip, List<String> builds) {
    final page = ProbePage(builds);
    return UncontrolledProviderScope(
      container: flip.container,
      child: MaterialApp(
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: const [Locale('en'), Locale('zh')],
        locale: const Locale('en'),
        home: Builder(
          builder: (context) => MediaQuery(
            data: MediaQuery.of(context).copyWith(disableAnimations: true),
            child: BrainStartupGate(child: page),
          ),
        ),
      ),
    );
  }

  _Flip flipOf(BrainStartupPhase phase, WidgetTester tester) {
    final flip = _Flip(phase);
    addTearDown(flip.container.dispose);
    return flip;
  }

  StartupFace faceOf(WidgetTester tester) =>
      tester.widget<StartupFace>(find.byType(StartupFace));

  testWidgets('❶ 启动中 ⇒ **页面根本没被构建**（⇒ 请求压根没发出去），脸是在转的那张', (
    tester,
  ) async {
    final flip = flipOf(BrainStartupPhase.starting, tester);
    final builds = <String>[];
    await tester.pumpWidget(app(flip, builds));
    await tester.pump();

    expect(find.text(l10n.brainStartupStarting), findsOneWidget);
    expect(find.text(l10n.brainStartupHint), findsOneWidget);
    final orbit = tester.widget<StartupOrbit>(find.byType(StartupOrbit));
    expect(orbit.stillRing, isNull);
    final progressBefore = orbit.progress;
    await tester.pump(const Duration(milliseconds: 400));
    expect(
      tester.widget<StartupOrbit>(find.byType(StartupOrbit)).progress,
      isNot(progressBefore),
    );
    // ⚠️ **承重那一格** —— 页面没进 widget 树 ⇒ ⇒ 它的 initState 没跑
    // ⇒ ⇒ 那些接口请求**没有发生**（不是「发生了但被遮住」）。
    expect(builds, isEmpty, reason: '页面没被构建 ⇒ 请求没发出去');
    expect(find.text('页面本体'), findsNothing);
  });

  testWidgets('❷ 就绪 ⇒ 放行（页面这时才被构建）；门开着 ⇒ ⇒ 不留那张脸', (
    tester,
  ) async {
    final flip = flipOf(BrainStartupPhase.ready, tester);
    final builds = <String>[];
    await tester.pumpWidget(app(flip, builds));
    await tester.pump();

    expect(builds, hasLength(1));
    expect(find.text('页面本体'), findsOneWidget);
    expect(find.byType(StartupFace), findsNothing);
    expect(find.byType(StartupOrbit), findsNothing);
  });

  testWidgets('❸ 起不来 ⇒ **原话说出来** ＋ 「重试」；那一圈是静止的红圈（不装还在启动）', (
    tester,
  ) async {
    var retried = 0;
    final flip = flipOf(BrainStartupPhase.failed, tester);
    flip.container.read(flip.provider.notifier).state = _gateOf(
      BrainStartupPhase.failed,
      message: 'native boot failed: ENOMEM',
      onStart: () async => retried++,
    );
    final builds = <String>[];
    await tester.pumpWidget(app(flip, builds));
    await tester.pump();

    expect(find.text(l10n.brainStartupFailed), findsOneWidget);
    expect(find.text('native boot failed: ENOMEM'), findsOneWidget);
    expect(faceOf(tester).tone, StartupTone.broken);
    final orbit = tester.widget<StartupOrbit>(find.byType(StartupOrbit));
    expect(orbit.stillRing, isNotNull);
    await tester.pump(const Duration(milliseconds: 500));
    expect(tester.widget<StartupOrbit>(find.byType(StartupOrbit)).progress, orbit.progress);
    expect(find.text(l10n.brainStartupRetry), findsOneWidget);
    expect(builds, isEmpty);

    await tester.tap(find.text(l10n.brainStartupRetry));
    await tester.pump();
    expect(retried, 1);
  });

  testWidgets('❹ 用户喊停过 ⇒ **不是转圈** ⇒ 「大脑已停止」＋「启动大脑」', (
    tester,
  ) async {
    var started = 0;
    final flip = flipOf(BrainStartupPhase.stoppedByUser, tester);
    flip.container.read(flip.provider.notifier).state = _gateOf(
      BrainStartupPhase.stoppedByUser,
      onStart: () async => started++,
    );
    final builds = <String>[];
    await tester.pumpWidget(app(flip, builds));
    await tester.pump();

    expect(find.text(l10n.brainStartupStopped), findsOneWidget);
    expect(tester.widget<StartupOrbit>(find.byType(StartupOrbit)).stillRing, isNotNull);
    expect(faceOf(tester).tone, StartupTone.halted);
    expect(find.text(l10n.brainStartupStart), findsOneWidget);
    expect(find.text(l10n.brainStartupRetry), findsNothing);
    expect(builds, isEmpty);

    await tester.tap(find.text(l10n.brainStartupStart));
    await tester.pump();
    expect(started, 1);
  });

  testWidgets('❺ 门开了 ⇒ 页面**立刻**进树；脸盖在上面淡出 320ms 才摘（不接事件、对读屏隐身、不画按钮；同一张脸；页面没被重建）', (
    tester,
  ) async {
    final flip = flipOf(BrainStartupPhase.starting, tester);
    final builds = <String>[];
    await tester.pumpWidget(app(flip, builds));
    await tester.pump();
    final faceBefore = tester.state(find.byType(StartupFace));
    expect(builds, isEmpty);

    flip.to(BrainStartupPhase.ready);
    await tester.pump();

    // 页面**立刻**在树里（请求不等动画）。
    expect(builds, hasLength(1));
    expect(find.text('页面本体'), findsOneWidget);
    // 脸还在 —— 变成了退场层。
    expect(faceOf(tester).exit, isNotNull);
    expect(faceOf(tester).actionLabel, isNull);
    expect(find.byType(FilledButton), findsNothing);
    // ⚠️ **同一张脸**（element 原地不动）⇒ ⇒ 它的入场不会重演一遍。
    expect(tester.state(find.byType(StartupFace)), same(faceBefore));
    // 不接事件、对读屏隐身。
    expect(tester.widget<IgnorePointer>(find.byKey(kStartupFacePointerKey)).ignoring, isTrue);
    expect(tester.widget<ExcludeSemantics>(find.byKey(kStartupFaceSemanticsKey)).excluding, isTrue);

    // 走到一半：还在、还没到底。
    await tester.pump(const Duration(milliseconds: 160));
    expect(find.byType(StartupFace), findsOneWidget);
    expect(
      tester.widget<FadeTransition>(find.byKey(kStartupExitFadeKey)).opacity.value,
      allOf(greaterThan(0), lessThan(1)),
    );

    // 走完 320ms ⇒ 摘掉；页面还在、而且**没被重建**。
    await tester.pump(kStartupExitDuration);
    await tester.pump();
    expect(find.byType(StartupFace), findsNothing);
    expect(find.text('页面本体'), findsOneWidget);
    expect(builds, hasLength(1));
  });

  testWidgets('❻ 系统要求「减少动效」⇒ 脸一张都不演（门接了这句话）；门一开就摘，不演淡出', (
    tester,
  ) async {
    final flip = flipOf(BrainStartupPhase.starting, tester);
    final builds = <String>[];
    await tester.pumpWidget(reducedMotionApp(flip, builds));
    await tester.pump();

    // 门把「减少动效」递给了脸。
    expect(faceOf(tester).animate, isFalse);
    final orbit = tester.widget<StartupOrbit>(find.byType(StartupOrbit));
    await tester.pump(const Duration(milliseconds: 700));
    expect(tester.widget<StartupOrbit>(find.byType(StartupOrbit)).progress, orbit.progress);
    expect(builds, isEmpty);

    flip.to(BrainStartupPhase.ready);
    await tester.pump();

    expect(builds, hasLength(1));
    expect(find.text('页面本体'), findsOneWidget);
    expect(find.byType(StartupFace), findsNothing);
  });

  testWidgets('❼ 门在退场途中又关上 ⇒ 脸回去当整屏（不卡在「退场中」）', (
    tester,
  ) async {
    final flip = flipOf(BrainStartupPhase.starting, tester);
    final builds = <String>[];
    await tester.pumpWidget(app(flip, builds));
    await tester.pump();

    flip.to(BrainStartupPhase.ready);
    await tester.pump();
    expect(find.byType(StartupFace), findsOneWidget);

    flip.to(BrainStartupPhase.stopping);
    await tester.pump();

    expect(faceOf(tester).exit, isNull);
    expect(find.text(l10n.brainStartupStopping), findsOneWidget);
    expect(builds, hasLength(1), reason: '退场途中页面进过树');
    expect(find.text('页面本体'), findsNothing, reason: '门又关上 ⇒ 页面出树');
    expect(tester.widget<IgnorePointer>(find.byKey(kStartupFacePointerKey)).ignoring, isFalse);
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
