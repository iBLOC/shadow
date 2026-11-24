import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/screens/ontology_screen.dart';
import 'package:shadow_mobile/services/ontology_client.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'package:shadow_mobile/widgets/brain/ontology_facts_panel.dart';

import 'test_helper.dart';

/// 「本体」那一面（2026-11-24）—— **我的模型** ＋ **本体模型**。
///
/// ⚠️ 这一格是「用户的模型变成内置本体模型」的**看得见**那一半：服务端那一
/// 半（事实落成三元组 ＋ 属性不存在就新增）已经落地 ⇒ ⇒ 但**本体那张脸
/// 此前没有界面** ⇒ ⇒ 事实落了**没人看见**。
class _FakeOntologyClient extends OntologyClient {
  _FakeOntologyClient({
    required this.schema,
    required this.triples,
    this.fail = false,
  }) : super(endpoint: PrefrontalClient(baseUrl: 'http://127.0.0.1:1'));

  final OntologySchemaView schema;
  final List<OntologyTriple> triples;
  final bool fail;

  @override
  String tenantId() => 'persona-test';

  @override
  Future<OntologySchemaView> getSchema({String? tenantId}) async {
    if (fail) throw StateError('GET /hippocampus/api/ontology/x/schema → 404');
    return schema;
  }

  @override
  Future<List<OntologyTriple>> listTriples({
    String? tenantId,
    String? subject,
    String? predicate,
    int limit = 200,
  }) async {
    if (fail) throw StateError('GET /hippocampus/api/ontology/x/triples → 404');
    return triples;
  }
}

/// ⚠️ **出厂那一层是通用骨架**（类＋关系类型），**不含任何具体属性**
OntologySchemaView _schema({
  Map<String, OntologySchemaEntry> classes = const <String, OntologySchemaEntry>{},
  Map<String, OntologySchemaEntry> relations = const <String, OntologySchemaEntry>{},
  Map<String, OntologySchemaEntry> attributes = const <String, OntologySchemaEntry>{},
}) =>
    OntologySchemaView(
      tenantId: 'persona-test',
      classes: classes,
      relations: relations,
      attributes: attributes,
    );

void main() {
  testSetup();

  Widget app(OntologyClient client) => ProviderScope(
    overrides: [ontologyClientProvider.overrideWithValue(client)],
    child: MaterialApp(
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ],
      supportedLocales: const [Locale('en')],
      locale: const Locale('en'),
      home: const Scaffold(body: OntologyFactsPanel()),
    ),
  );

  testWidgets('我的模型（用户实体的属性）＋ 本体模型（schema ＋ 出处）都在场', (
    WidgetTester tester,
  ) async {
    final client = _FakeOntologyClient(
      schema: _schema(
        classes: const <String, OntologySchemaEntry>{
          'person': OntologySchemaEntry(
            id: 'person',
            label: '人',
            sourceKind: 'builtin',
          ),
        },
        relations: const <String, OntologySchemaEntry>{
          'located_in': OntologySchemaEntry(
            id: 'located_in',
            label: '位于',
            sourceKind: 'builtin',
          ),
        },
        attributes: const <String, OntologySchemaEntry>{
          'name': OntologySchemaEntry(
            id: 'name',
            label: '姓名',
            sourceKind: 'taught',
          ),
        },
      ),
      triples: const <OntologyTriple>[
        OntologyTriple(
          subject: 'user:persona-test',
          predicate: 'name',
          objectId: 'Test Zero',
          objectKind: 'literal',
          sourceKind: 'taught',
        ),
      ],
    );
    await tester.pumpWidget(app(client));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    // 我的模型 ⇒ 用户实体身上那条属性。
    expect(find.text('My models'), findsOneWidget);
    expect(find.text('name'), findsOneWidget);
    expect(find.text('Test Zero'), findsOneWidget);

    // 本体模型 ⇒ schema 里的类型 **＋ 它的出处**（内置／用户新增分得开）。
    expect(find.text('Ontology models'), findsOneWidget);
    expect(
      find.textContaining('user-added'),
      findsOneWidget,
      reason: '「用户新增的模型」那一列要看得见出处',
    );
    expect(
      find.textContaining('built-in'),
      findsNWidgets(2),
      reason: '「内置本体模型」那两格（类＋关系类型）都要看得见出处',
    );
  });

  testWidgets('本体模型那一栏分三类：类／关系类型／属性类型', (
    WidgetTester tester,
  ) async {
    final client = _FakeOntologyClient(
      schema: _schema(
        classes: const <String, OntologySchemaEntry>{
          'person': OntologySchemaEntry(
            id: 'person',
            label: '人',
            sourceKind: 'builtin',
          ),
        },
        relations: const <String, OntologySchemaEntry>{
          'located_in': OntologySchemaEntry(
            id: 'located_in',
            label: '位于',
            sourceKind: 'builtin',
          ),
        },
        attributes: const <String, OntologySchemaEntry>{
          'name': OntologySchemaEntry(
            id: 'name',
            label: '姓名',
            sourceKind: 'taught',
          ),
        },
      ),
      triples: const <OntologyTriple>[],
    );
    await tester.pumpWidget(app(client));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.text('Class'), findsOneWidget);
    expect(find.text('Relation'), findsOneWidget);
    expect(find.text('Attribute'), findsOneWidget);
    // 出厂骨架那两格真的在场（行标题是**显示名**，id 在副标题里）。
    expect(find.text('人'), findsOneWidget);
    expect(find.text('位于'), findsOneWidget);
    expect(find.textContaining('person · built-in'), findsOneWidget);
    expect(find.textContaining('located_in · built-in'), findsOneWidget);
  });

  testWidgets('读不到 ⇒ 说「读不到」，**不许**说成「还没有」', (
    WidgetTester tester,
  ) async {
    final client = _FakeOntologyClient(
      schema: _schema(),
      triples: const <OntologyTriple>[],
      fail: true,
    );
    await tester.pumpWidget(app(client));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(
      find.text('Cannot reach the ontology face'),
      findsOneWidget,
      reason: '读不到就说读不到',
    );
    expect(
      find.text('No ontology facts yet'),
      findsNothing,
      reason: '**读不到 ≠ 没有**（那一族最会骗人的形状）',
    );
  });

  testWidgets('真的没有 ⇒ 才说「还没有」', (WidgetTester tester) async {
    final client = _FakeOntologyClient(
      schema: _schema(),
      triples: const <OntologyTriple>[],
    );
    await tester.pumpWidget(app(client));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.text('No ontology facts yet'), findsOneWidget);
    expect(find.text('Cannot reach the ontology face'), findsNothing);
  });
}
