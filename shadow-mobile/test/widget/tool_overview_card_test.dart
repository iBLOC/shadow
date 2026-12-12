import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/tool_catalog_provider.dart';
import 'package:shadow_mobile/widgets/manage/tool_overview_card.dart';

import '../unit/tool_catalog_fakes.dart';
import 'test_helper.dart';

/// 「工具」卡（能力页那张）—— **真 DOM** 判据：
/// ① 卡上那个数是**端脑给的**（真数）；
/// ② MCP 逐台开关**在卡上**（不是另一个页面）；
/// ③ **把开关关掉 ⇒ 卡上那个数真的少**（真源联动，不是界面自己减）；
/// ④ 端脑读不到 ⇒ 显示「未知」，**不是**「0 个工具」。
void main() {
  testSetup();

  Future<void> pumpCard(
    WidgetTester tester,
    FakeToolBrain brain,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          toolCatalogProvider.overrideWith(
            (ref) => ToolCatalogNotifier(brain.client()),
          ),
        ],
        child: MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: const [Locale('zh'), Locale('en')],
          locale: const Locale('zh'),
          home: const Scaffold(
            body: SingleChildScrollView(child: ToolOverviewCard()),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('卡上那个数是端脑给的（真数）＋ MCP 逐台开关在卡上', (tester) async {
    final brain = FakeToolBrain();
    await pumpCard(tester, brain);

    expect(
      find.text('2 个工具'),
      findsOneWidget,
      reason: '总数是端脑那份清单的长度',
    );
    expect(find.text('1 个模型看得见'), findsOneWidget);
    expect(
      find.text('web_fetch'),
      findsOneWidget,
      reason: '内置浏览器工具那一族在清单上',
    );
    expect(
      find.text('ha'),
      findsOneWidget,
      reason: 'MCP 服务器也在同一张清单上',
    );
    expect(
      find.byType(Switch),
      findsOneWidget,
      reason: '逐台开关在卡上（不是另一个页面）',
    );
  });

  testWidgets('把开关关掉 ⇒ 卡上那个数真的少（真源联动）', (tester) async {
    final brain = FakeToolBrain();
    await pumpCard(tester, brain);
    expect(find.text('2 个工具'), findsOneWidget);

    await tester.tap(find.byType(Switch));
    await tester.pumpAndSettle();

    expect(
      brain.requests.contains(
        'POST /api/telencephalon/admin/mcp/servers/srv-ha/stop',
      ),
      isTrue,
      reason: '开关真的打到端脑 admin 面',
    );
    expect(
      find.text('1 个工具'),
      findsOneWidget,
      reason: '数字真的少了（端脑清空了那台的工具）',
    );
    expect(find.text('2 个工具'), findsNothing);
  });

  testWidgets('端脑读不到 ⇒ 显示「未知」，不是「0 个工具」', (tester) async {
    final brain = FakeToolBrain()..toolListFails = true;
    await pumpCard(tester, brain);

    expect(find.text('未知'), findsOneWidget, reason: '读不到就说读不到');
    expect(
      find.text('0 个工具'),
      findsNothing,
      reason: '不许把「没读到」画成「没有」',
    );
  });
}
