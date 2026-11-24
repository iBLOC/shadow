import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;

import 'package:shadow_mobile/services/ontology_client.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';

/// 本体（ontology）客户端的端点契约测试。
///
/// 这些断言锁的是**线上的真实契约** —— 改之前先对着
/// `hippocampus-server/src/handlers_ontology.rs` 核一遍：
///
/// - `GET  /hippocampus/api/ontology/{tenant}/templates` ⇒ `TemplateSummary[]`
/// - `POST /hippocampus/api/ontology/{tenant}/templates` body `{ package }`
///   ⇒ `{ entity, created }`
/// - `POST /hippocampus/api/ontology/{tenant}/templates/{id}/dry-run`
///   body `{ tables }` ⇒ `DryRunReport`（**什么都不写**）
/// - `POST /hippocampus/api/ontology/{tenant}/templates/{id}/ingest`
///   body `{ tables }` ⇒ `PackageIngestOutcome`（**这一发真写事实**）
///
/// ⚠️ 这一面走**端脑透传** ⇒ ⇒ URL 前缀是 `/hippocampus` ⇒ ⇒ 拼错前缀 ⇒ ⇒
/// 端脑回 404 ⇒ ⇒ 看起来像「本体面没实现」。
void main() {
  PrefrontalClient endpoint() {
    final pf = PrefrontalClient(baseUrl: 'http://127.0.0.1:60080');
    pf.setShadowKey('shadow-key');
    pf.setAdminToken('admin-token');
    pf.setTenantId('t1');
    return pf;
  }

  test('列表走 GET /hippocampus/api/ontology/{tenant}/templates，并带门闩', () async {
    final requests = <http.Request>[];
    final client = OntologyClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        requests.add(request);
        return http.Response(
          jsonEncode([
            {'id': 'my_ontology', 'version': 1, 'tables': 1, 'classes': 1, 'glossary': 1}
          ]),
          200,
        );
      }),
    );

    final list = await client.listTemplates();

    expect(requests, hasLength(1));
    expect(requests.first.method, 'GET');
    expect(
      requests.first.url.toString(),
      contains('/hippocampus/api/ontology/t1/templates'),
    );
    expect(requests.first.headers['X-Shadow-Key'], 'shadow-key');
    expect(requests.first.headers['X-Admin-Token'], 'admin-token');
    expect(list.single.id, 'my_ontology');
    expect(list.single.version, 1);
  });

  test('保存走 POST 同端点，body 是 { package }', () async {
    late http.Request captured;
    final client = OntologyClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        captured = request;
        // ⚠️ **UTF-8 bytes**（不是 `http.Response(String)`）—— 那个默认按
        // latin1 编码 ⇒ ⇒ body 里有中文（「模板:」）⇒ ⇒ 直接抛
        // 「Contains invalid characters」⇒ ⇒ 夹具自己炸了，测的却是别人。
        return http.Response.bytes(
          utf8.encode(
            jsonEncode({'entity': '模板:my_ontology@1', 'created': true}),
          ),
          201,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      }),
    );

    const pkg = TemplatePackage(
      id: 'my_ontology',
      version: 1,
      ontology: SchemaTemplate(
        classes: [ClassTemplate(id: 'Thing')],
        attributeTypes: [AttributeTypeTemplate(id: 'title', datatype: 'string')],
      ),
      tables: [
        TableTemplate(
          table: 'items',
          template: ImportTemplate(
            className: 'Thing',
            keyColumn: 'id',
            attributes: [AttributeMapping(column: 'name', name: 'title')],
          ),
        ),
      ],
      glossary: {'口径': '同一口径'},
    );

    final outcome = await client.saveTemplate(pkg);

    expect(captured.method, 'POST');
    expect(
      captured.url.toString(),
      contains('/hippocampus/api/ontology/t1/templates'),
    );
    final body = jsonDecode(captured.body) as Map<String, dynamic>;
    expect(body.keys, contains('package'));
    final sent = body['package'] as Map<String, dynamic>;
    expect(sent['id'], 'my_ontology');
    expect(sent['version'], 1);
    expect((sent['ontology'] as Map<String, dynamic>)['classes'], isA<List>());
    final sentTables = sent['tables'] as List;
    expect(sentTables, hasLength(1));
    expect(
      (sentTables.first as Map<String, dynamic>)['template']
          as Map<String, dynamic>,
      containsPair('class', 'Thing'),
    );
    expect(sent['glossary'], {'口径': '同一口径'});
    expect(outcome.created, isTrue);
    expect(outcome.entity, '模板:my_ontology@1');
  });

  test('试运行走 .../dry-run，body 是 { tables }', () async {
    late http.Request captured;
    final client = OntologyClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        captured = request;
        return http.Response(
          jsonEncode({
            'templateId': 'my_ontology',
            'version': 1,
            'tables': const [],
            'totalWouldAdd': 3,
            'totalWouldSkipDuplicates': 0,
            'totalWouldSkipOutranked': 0,
            'unresolvedRelations': const [],
          }),
          200,
        );
      }),
    );

    final report = await client.dryRunTemplate('my_ontology', const [
      TableData(name: 'items', headers: ['id', 'name'], rows: [['1', 'a']]),
    ]);

    expect(
      captured.url.toString(),
      contains('/hippocampus/api/ontology/t1/templates/my_ontology/dry-run'),
    );
    final body = jsonDecode(captured.body) as Map<String, dynamic>;
    expect(body.keys, contains('tables'));
    final tables = body['tables'] as List;
    expect((tables.first as Map<String, dynamic>)['headers'], ['id', 'name']);
    expect(report.totalWouldAdd, 3);
    expect(report.templateId, 'my_ontology');
  });

  test('摄取走 .../ingest，body 是 { tables } —— 这一发会真的写事实', () async {
    late http.Request captured;
    final client = OntologyClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        captured = request;
        return http.Response(
          jsonEncode({
            'templateId': 'my_ontology',
            'version': 1,
            'schemaEntries': 2,
            'tables': [
              {
                'report': {
                  'entities': 1,
                  'triples': 2,                  'classAssertions': 1,
                  'attributes': 1,
                  'relations': 0,
                  'skippedRows': 0,
                  'skippedEmpty': 0,
                  'relationTargets': const [],
                  'observedDatatypes': {'title': 'string'},
                },
                'added': 2,
                'duplicatesSkipped': 0,
                'outrankedSkipped': 0,
                'superseded': const [],
                'schema': {
                  'classes': const [],
                  'relationTypes': const [],
                  'attributeTypes': const [],
                },
              },
            ],
          }),
          200,
        );
      }),
    );

    final outcome = await client.ingestTemplatePackage('my_ontology', const [
      TableData(name: 'items', headers: ['id', 'name'], rows: [['1', 'a']]),
    ]);

    expect(
      captured.url.toString(),
      contains('/hippocampus/api/ontology/t1/templates/my_ontology/ingest'),
    );
    final body = jsonDecode(captured.body) as Map<String, dynamic>;
    expect(body.keys, contains('tables'));
    final tables = body['tables'] as List;
    expect((tables.first as Map<String, dynamic>)['headers'], ['id', 'name']);
    expect(outcome.schemaEntries, 2);
    expect(outcome.tables.single.added, 2);
    expect(outcome.tables.single.report.triples, 2);
  });

  test('从表格推断走端脑自己的面（**不带** /hippocampus 前缀）', () async {
    late http.Request captured;
    final client = OntologyClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        captured = request;
        return http.Response(
          jsonEncode({
            'result': {
              'templateId': 'my_ontology',
              'version': 1,
              'wrote': false,
              'package': {
                'id': 'my_ontology',
                'version': 1,
                'tables': const [],
                'glossary': const {},
              },
            }
          }),
          200,
        );
      }),
    );

    final pkg = await client.inferTemplatePackage(
      fileName: 'rows.xlsx',
      mediaType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      dataBase64: 'UEsDBA==',
    );

    // ⚠️ `/hippocampus` 是**海马体**那一面的前缀 ⇒ ⇒ 打端脑自己的面带上它
    // ⇒ ⇒ 404 ⇒ ⇒ 看着像「这条路没实现」。
    expect(
      captured.url.toString(),
      contains('/api/telencephalon/data/task'),
    );
    expect(captured.url.toString(), isNot(contains('/hippocampus')));
    expect(captured.method, 'POST');
    final body = jsonDecode(captured.body) as Map<String, dynamic>;
    expect(body['inferOnly'], isTrue);
    expect(body['dataBase64'], 'UEsDBA==');
    expect(body['fileName'], 'rows.xlsx');
    expect(body['tenant'], 't1');
    expect(pkg.id, 'my_ontology');
  });

  test('直接摄取走端脑那条路，body 带 defaultMap（**不建模板包**）', () async {
    // ⚠️ 「模板包不是必要的，没有模板包也应该支持用户任意格式的表格」⇒ ⇒
    // 这一格**不要求**先有模板包 ⇒ ⇒ body 里带的是 `defaultMap`
    // ⇒ ⇒ **不是** `inferOnly`（那一路不写事实）。
    late http.Request captured;
    final client = OntologyClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        captured = request;
        // ⚠️ **UTF-8 bytes**（不是 `http.Response(String)`）—— 那个默认按
        // latin1 编码 ⇒ ⇒ body 里有中文（「编号」）⇒ ⇒ 直接抛
        // 「Contains invalid characters」⇒ ⇒ 夹具自己炸了，测的却是别人。
        return http.Response.bytes(
          utf8.encode(
            jsonEncode({
              'result': {
                'templateId': 'rows',
                'version': 1,
                'wrote': true,
                'package': {
                  'id': 'rows',
                  'version': 1,
                  'tables': [
                    {
                      'table': 'Sheet1',
                      'template': {
                        'class': 'Sheet1',
                        'keyColumn': '编号',
                        'attributes': const [],
                        'relations': const [],
                      },
                    },
                  ],
                  'glossary': const {},
                },
                'direct': [
                  {
                    'report': {
                      'entities': 1,
                      'triples': 2,
                      'classAssertions': 1,
                      'attributes': 1,
                      'relations': 0,
                      'skippedRows': 0,
                      'skippedEmpty': 0,
                    },
                    'added': 2,
                    'duplicatesSkipped': 0,
                    'outrankedSkipped': 0,
                  },
                ],
              },
            }),
          ),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      }),
    );

    final outcome = await client.ingestSpreadsheetDirect(
      fileName: 'rows.xlsx',
      mediaType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      dataBase64: 'UEsDBA==',
    );

    expect(
      captured.url.toString(),
      contains('/api/telencephalon/data/task'),
    );
    expect(captured.url.toString(), isNot(contains('/hippocampus')));
    final body = jsonDecode(captured.body) as Map<String, dynamic>;
    expect(body['defaultMap'], isTrue);
    expect(body.containsKey('inferOnly'), isFalse);
    expect(body['tenant'], 't1');
    // ⚠️ 回执里带**逐表的账** ＋ **推导出来的映射**（界面照抄给人看）。
    expect(outcome.tables.single.added, 2);
    expect(outcome.package!.tables.single.template.className, 'Sheet1');
    expect(outcome.package!.tables.single.template.keyColumn, '编号');
  });

  test('直接摄取：回执里没有 direct ⇒ ⇒ 当场报错（不悄悄给一份空账）', () async {
    final client = OntologyClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        return http.Response(jsonEncode({'result': {'wrote': true}}), 200);
      }),
    );

    await expectLater(
      client.ingestSpreadsheetDirect(
        fileName: 'rows.xlsx',
        mediaType: 'application/octet-stream',
        dataBase64: 'UEsDBA==',
      ),
      throwsA(
        isA<StateError>().having(
          (e) => e.message,
          'message',
          contains('没有回直接摄取的账'),
        ),
      ),
    );
  });

  test('回执里没有包 ⇒ ⇒ 当场报错（不悄悄给一份空模板）', () async {
    final client = OntologyClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        return http.Response(jsonEncode({'result': {'wrote': false}}), 200);
      }),
    );

    await expectLater(
      client.inferTemplatePackage(
        fileName: 'rows.xlsx',
        mediaType: 'application/octet-stream',
        dataBase64: 'UEsDBA==',
      ),
      throwsA(
        isA<StateError>().having(
          (e) => e.message,
          'message',
          contains('没有回推断出来的模板包'),
        ),
      ),
    );
  });

  test('服务端回的不是 JSON 时，把那句话原样说出来', () async {
    final client = OntologyClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        return http.Response('Storage error: lance scan stream', 200);
      }),
    );

    await expectLater(
      client.listTemplates(),
      throwsA(
        isA<StateError>().having(
          (e) => e.message,
          'message',
          contains('Storage error'),
        ),
      ),
    );
  });

  test('服务端回 4xx 时，把状态码与那段话带出来', () async {
    final client = OntologyClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        return http.Response("template 'x' not found", 404);
      }),
    );

    await expectLater(
      client.getTemplate('x'),
      throwsA(
        isA<StateError>().having(
          (e) => e.message,
          'message',
          allOf(contains('404'), contains("template 'x' not found")),
        ),
      ),
    );
  });
}
