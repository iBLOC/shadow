import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/screens/ontology_screen.dart';
import 'package:shadow_mobile/services/ontology_client.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'package:shadow_mobile/widgets/brain/ontology_browser_panel.dart';

/// **本体浏览器**（2026-12-03）—— 结构／数据／SQL 三面的判据。
///
/// ⚠️ 钉五件事：
/// ① 结构面：schema 三族各成一组（出处徽章跟着来）；
/// ② 数据面：**进面即拉第一页**（不许让用户面对一块空白）；
/// ③ 点行开实体剖面；
/// ④ 分页：回来超过一页 ⇒ 有「加载更多」，翻页时 offset 真的递增；
/// ⑤ 三态：**读不到 ≠ 没有**（失败态与空态分开）。
///
/// ⚠️ 断言钉**中文文案** ⇒ ⇒ locale 必须固定（2026-12-03 的教训：测试
/// 环境缺省是 en，钉中文的判据找不到字）。
class _FakeOntologyClient extends OntologyClient {
  _FakeOntologyClient({
    this.schemaError = false,
    this.triplesPage = const <OntologyTriple>[],
  }) : super(endpoint: PrefrontalClient());

  final bool schemaError;
  final List<OntologyTriple> triplesPage;

  /// 每一次 listTriples 的 `(offset, limit)` —— 分页判据要对着它数。
  final List<String> pages = <String>[];
  final List<String> entityNames = <String>[];
  String? lastSql;

  @override
  String tenantId() => 'tenant-one';

  @override
  Future<OntologySchemaView> getSchema({String? tenantId}) async {
    if (schemaError) {
      throw Exception('ontology unreachable');
    }
    return const OntologySchemaView(
      tenantId: 'tenant-one',
      classes: {
        'Person': OntologySchemaEntry(
          id: 'Person',
          label: '人',
          sourceKind: 'builtin',
        ),
      },
      attributes: {
        'hobby': OntologySchemaEntry(
          id: 'hobby',
          label: '爱好',
          sourceKind: 'taught',
        ),
      },
    );
  }

  @override
  Future<List<OntologyTriple>> listTriples({
    String? tenantId,
    String? subject,
    String? predicate,
    String? predicatePrefix,
    int offset = 0,
    int limit = 200,
  }) async {
    pages.add('$offset:$limit');
    return triplesPage.skip(offset).take(limit).toList();
  }

  @override
  Future<OntologyEntityView> getEntity(String name, {String? tenantId}) async {
    entityNames.add(name);
    return OntologyEntityView(
      entity: name,
      classes: const <String>['Person'],
      attributes: triplesPage.take(1).toList(),
      relations: const <OntologyTriple>[],
    );
  }

  @override
  Future<OntologyQueryResult> query(String sql, {String? tenantId}) async {
    lastSql = sql;
    return const OntologyQueryResult(
      columns: <String>['subject', 'predicate'],
      rows: <List<String>>[
        <String>['bookkeeping:abc', 'bookkeeping_amount'],
      ],
      rowCount: 1,
    );
  }
}

OntologyTriple _triple(String id, String subject, String predicate) =>
    OntologyTriple(
      id: id,
      subject: subject,
      predicate: predicate,
      objectKind: 'literal',
      objectId: '1299',
      sourceKind: 'taught',
    );

void main() {
  Widget build(OntologyClient client) => ProviderScope(
    overrides: [ontologyClientProvider.overrideWithValue(client)],
    child: MaterialApp(
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      locale: const Locale('zh'),
      home: const Scaffold(body: OntologyBrowserPanel()),
    ),
  );

  testWidgets('结构面：schema 三族各成一组，出处徽章跟着来', (tester) async {
    await tester.pumpWidget(build(_FakeOntologyClient()));
    await tester.pumpAndSettle();

    expect(find.text('类'), findsOneWidget);
    expect(find.text('属性类型'), findsOneWidget);
    // 出处要看得见：内置 ＆ 用户新增分得开。
    expect(find.text('Person · 内置'), findsOneWidget);
    expect(find.text('hobby · 用户新增'), findsOneWidget);
    // 没有的那一族不占位。
    expect(find.text('关系类型'), findsNothing);
  });

  testWidgets('结构面：读不到就说读不到（不许画成「还没有」）', (tester) async {
    await tester.pumpWidget(build(_FakeOntologyClient(schemaError: true)));
    await tester.pumpAndSettle();

    expect(find.text('读不到本体面'), findsOneWidget);
    expect(find.textContaining('ontology unreachable'), findsOneWidget);
    expect(find.text('还没有本体事实'), findsNothing);
  });

  testWidgets('数据面：进面即拉第一页，行渲染出来', (tester) async {
    final client = _FakeOntologyClient(
      triplesPage: [_triple('t-1', 'bookkeeping:abc', 'bookkeeping_amount')],
    );
    await tester.pumpWidget(build(client));
    // 切到数据面。
    await tester.tap(find.text('数据'));
    await tester.pumpAndSettle();

    expect(client.pages, isNotEmpty);
    expect(client.pages.first, '0:51');
    expect(find.textContaining('bookkeeping:abc · bookkeeping_amount'),
        findsOneWidget);
  });

  testWidgets('数据面：回来超过一页 ⇒ 有「加载更多」，翻页 offset 递增', (tester) async {
    final client = _FakeOntologyClient(
      triplesPage: List.generate(
        51,
        (i) => _triple('t-$i', 'bookkeeping:s-$i', 'bookkeeping_amount'),
      ),
    );
    await tester.pumpWidget(build(client));
    await tester.tap(find.text('数据'));
    await tester.pumpAndSettle();

    // 第一页：请求 51 条、回来 51 ⇒ 有下一页（50 条入列，多的那条是证据）。
    expect(client.pages.first, '0:51');
    // ⚠️ **懒加载列表里的东西判据必须先滚**（ListView 只建视口内的子项
    // ⇒ 「屏外」被读成「不存在」）—— 先把列表拖到底再找按钮。
    await tester.drag(find.byType(ListView), const Offset(0, -4000));
    await tester.pumpAndSettle();
    expect(find.text('加载更多'), findsOneWidget);

    await tester.tap(find.text('加载更多'));
    await tester.pumpAndSettle();
    expect(client.pages, contains('50:51'));
    // 第二页真的把新的一行接上来了（不是把第一页又抄一遍）。
    expect(find.textContaining('bookkeeping:s-50 ·'), findsOneWidget);
  });

  testWidgets('数据面：点行开实体剖面（getEntity 被调）', (tester) async {
    final client = _FakeOntologyClient(
      triplesPage: [_triple('t-1', 'bookkeeping:abc', 'bookkeeping_amount')],
    );
    await tester.pumpWidget(build(client));
    await tester.tap(find.text('数据'));
    await tester.pumpAndSettle();

    await tester.tap(find.textContaining('bookkeeping:abc · bookkeeping_amount'));
    await tester.pumpAndSettle();

    expect(client.entityNames, contains('bookkeeping:abc'));
    expect(find.text('实体剖面'), findsOneWidget);
  });

  testWidgets('查询面：SQL 发给查询面，行数如实说', (tester) async {
    final client = _FakeOntologyClient();
    await tester.pumpWidget(build(client));
    await tester.tap(find.text('查询'));
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byType(TextField),
      'SELECT subject FROM triples',
    );
    await tester.tap(find.text('运行'));
    await tester.pumpAndSettle();

    expect(client.lastSql, 'SELECT subject FROM triples');
    expect(find.text('1 行'), findsOneWidget);
    expect(find.text('bookkeeping_amount'), findsOneWidget);
  });
}
