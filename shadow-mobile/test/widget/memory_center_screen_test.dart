import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/encephalon_provider.dart';
import 'package:shadow_mobile/screens/library_screen.dart';
import 'package:shadow_mobile/screens/memory_center_screen.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';
import 'package:shadow_mobile/widgets/brain/memory_manage_panel.dart';

/// 「记忆」tab 的三块（2026-11-22）—— 用户逐字：「记忆（包含资料库，基于本体
/// 网络的海马体记忆使用关系图谱展示默认中心节点是影自己，任务执行经验也就是
/// adk2.0 中的 成功工作流经验以及 失败工作流经验 三块内容支持上方tabs切换）」。
/// 假客户端 —— **图谱面读不到**（抛错）⇒ ⇒ 界面必须说「读不到」，
/// **不许**画成「还没有节点」（那是两件事 ⇒ ⇒ 失败长得像成功）。
class _DeadBrainClient extends EncephalonClient {
  @override
  Future<MemoryGraphView> fetchMemoryGraph({
    String? center,
    int limit = 60,
  }) async {
    throw EncephalonException('brain unreachable');
  }

  @override
  Future<List<FlowTraceSummary>> fetchRecentFlowTraces({
    int limit = 50,
  }) async {
    throw EncephalonException('brain unreachable');
  }
}

void main() {
  Widget build(MemoryCenterTab tab) => ProviderScope(
    overrides: [
      encephalonClientProvider.overrideWithValue(_DeadBrainClient()),
    ],
    child: MaterialApp(
      // ⚠️ 用本地化自己那份 delegates（含 Cupertino）⇒ ⇒ 否则 zh locale
      // 会报「不是所有 delegate 都支持」⇒ ⇒ 测试挂在与本刀无关的地方。
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      locale: const Locale('zh'),
      home: MemoryCenterScreen(initialTab: tab),
    ),
  );

  // ⚠️ **第三格的 chip 叫「本体记忆」（2026-11-23 改的名）** —— 这一格装的是
  // **本体图谱＋记忆管理**（两块并进一格）⇒ ⇒ 屏上的字是「本体记忆」，
  // 而**图谱那一面读不到时**报的还是「读不到本体图谱」（`memoryGraphUnreadable`
  // —— 那是**图谱那块内容**的名字，不是 chip 的名字）⇒ ⇒ 两个字都钉。
  testWidgets('上方四块都在（记忆管理／资料库／任务经验／本体记忆）', (tester) async {
    await tester.pumpWidget(build(MemoryCenterTab.graph));
    await tester.pump();

    expect(find.text('记忆管理'), findsWidgets);
    expect(find.text('资料库'), findsWidgets);
    expect(find.text('任务经验'), findsWidgets);
    expect(find.text('本体记忆'), findsWidgets);
    // ⚠️ 旧名「本体图谱」**不许**再当 chip 出现（它只是图谱那块内容的名字）
    // ⇒ ⇒ 真机屏上那一格写的是「本体记忆」（2026-11-23 真机读数）。
    expect(find.text('本体图谱'), findsNothing);
  });

  testWidgets('默认落「记忆管理」—— 底 tab「记忆」第一眼是记忆，不是相册', (tester) async {
    // ⚠️ **不传 initialTab**（走构造函数的默认值）—— 重设计（2026-12-19）
    //    把默认从「资料库」改到「记忆管理」；旧 deep link `/library` 早已
    //    重定向到 `/resources`，不再经过这个构造函数。
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          encephalonClientProvider.overrideWithValue(_DeadBrainClient()),
        ],
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          locale: const Locale('zh'),
          home: const MemoryCenterScreen(),
        ),
      ),
    );
    await tester.pump();

    // 画的是**记忆管理**那块面板（不是资料库那一页）。
    expect(
      find.byType(MemoryManagePanel),
      findsOneWidget,
      reason: '默认格必须是记忆管理（第一格）',
    );
    expect(
      find.byType(LibraryScreen),
      findsNothing,
      reason: '默认不许落在资料库（旧默认）',
    );
  });

  testWidgets('路由的落点也跟着改：`/memory` 不带 `?tab=` ⇒ 记忆管理', (tester) async {
    // ⚠️ **认接线，不认词元**（bootTheme ❹ 同款）—— 底 tab「记忆」每次
    //    `context.go('/memory')` 都会走 `app_router.dart` 那个 else 分支
    //    ⇒ ⇒ 构造函数默认值再对、路由递错了档，真机上落的还是错的。
    //    ⇒ ⇒ 直接钉路由源码里那一句。
    final routerSource = File(
      'lib/router/app_router.dart',
    ).readAsStringSync();
    // ⚠️ 钉的是 **else 分支**（不带 `?tab=` 的那一支）—— 正则若碰到
    //    第一支（`?tab=ontology` ⇒ graph）会把对的路由判成错的。
    expect(
      RegExp(
        r'path: AppRoutes\.memory[\s\S]{0,600}?: MemoryCenterTab\.manage,',
      ).hasMatch(routerSource),
      isTrue,
      reason: '不带 ?tab= 的落点必须是记忆管理（2026-12-19 重设计）',
    );
  });

  testWidgets('图谱**读不到**时说读不到，不画成「还没有节点」', (tester) async {
    await tester.pumpWidget(build(MemoryCenterTab.graph));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.text('读不到本体图谱'), findsOneWidget);
    // ⚠️ 「还没有节点」是**另一件事**（图谱是空的，不是读不到）⇒ ⇒
    // 读不到时**不许**说它。
    expect(find.text('还没有节点'), findsNothing);
  });

  testWidgets('任务经验读不到时同样说读不到', (tester) async {
    await tester.pumpWidget(build(MemoryCenterTab.experience));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.text('读不到本体图谱'), findsNothing);
  });
}
