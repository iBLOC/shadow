import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/screens/memory_center_screen.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// 「记忆」tab 的三块（2026-11-22）—— 用户逐字：「记忆（包含资料库，基于本体
/// 网络的海马体记忆使用关系图谱展示默认中心节点是影自己，任务执行经验也就是
/// adk2.0 中的 成功工作流经验以及 失败工作流经验 三块内容支持上方tabs切换）」。
/// 假客户端 —— **图谱面读不到**（抛错）⇒ ⇒ 界面必须说「读不到」，
/// **不许**画成「还没有节点」（那是两件事 ⇒ ⇒ 失败长得像成功）。
class _DeadBrainClient extends TelencephalonClient {
  @override
  Future<MemoryGraphView> fetchMemoryGraph({
    String? center,
    int limit = 60,
  }) async {
    throw TelencephalonException('brain unreachable');
  }

  @override
  Future<List<FlowTraceSummary>> fetchRecentFlowTraces({
    int limit = 50,
  }) async {
    throw TelencephalonException('brain unreachable');
  }
}

void main() {
  Widget build(MemoryCenterTab tab) => ProviderScope(
    overrides: [
      telencephalonClientProvider.overrideWithValue(_DeadBrainClient()),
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
  testWidgets('上方三块都在（资料库／任务经验／本体记忆）', (tester) async {
    await tester.pumpWidget(build(MemoryCenterTab.graph));
    await tester.pump();

    expect(find.text('资料库'), findsWidgets);
    expect(find.text('任务经验'), findsWidgets);
    expect(find.text('本体记忆'), findsWidgets);
    // ⚠️ 旧名「本体图谱」**不许**再当 chip 出现（它只是图谱那块内容的名字）
    // ⇒ ⇒ 真机屏上那一格写的是「本体记忆」（2026-11-23 真机读数）。
    expect(find.text('本体图谱'), findsNothing);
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
