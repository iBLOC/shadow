import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;

import 'package:shadow_mobile/services/client_tools/client_tool_registry.dart';
import 'package:shadow_mobile/services/documents/documents_client.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';

/// **资料库那一刀的契约测试**（2026-11-20）。
///
/// 钉的是「聊天里生成的图片，重开会话还能看见」那条链的**每一格**：
/// - 生成时归档（结果里带 `artifactId`）、回传载荷只带**引用**（永无 b64）；
/// - 端脑落账的 `[tool_result]` 轮文本能被解析回来、重建成按引用取字节的工具卡；
/// - 文档面客户端的上传是**裸字节**（不是 JSON）、删除回包是 snake_case 三件事实。
void main() {
  // ---- pickReportPayload：引用过去，字节留下 ------------------------------

  test('pickReportPayload 带上 artifacts 引用 —— 且**永无 base64**', () {
    final payload = pickReportPayload(<String, dynamic>{
      'report': 'Generated image 1024x1024',
      'images': [
        <String, dynamic>{
          'b64': 'aV' * 400, // 几百 KB 的假象 —— 只要不出现就是对的
          'size': '1024x1024',
          'mime': 'image/png',
          'artifactId': 'doc-1',
        },
      ],
      'artifacts': [
        <String, Object?>{'id': 'doc-1', 'mime': 'image/png', 'name': 'image-1.png'},
      ],
    });
    expect(payload, isA<Map>());
    final map = payload as Map;
    expect(map['report'], 'Generated image 1024x1024');
    expect(map['images'], isNull, reason: '字节不进模型上下文');
    final refs = map['artifacts'] as List;
    expect(refs, hasLength(1));
    expect((refs.single as Map)['id'], 'doc-1');
    expect(jsonEncode(map).contains('b64'), isFalse,
        reason: '载荷里不允许出现 base64 的任何形状');
  });

  test('没有 artifacts 的工具回传只带 report（模型那一半就这一句）', () {
    final payload = pickReportPayload(<String, dynamic>{
      'report': 'Theme changed',
      'applied': 'accent',
    });
    expect((payload as Map)['report'], 'Theme changed');
    expect(payload.containsKey('applied'), isFalse,
        reason: '与桌面端同一条规则：非 report 字段不进模型上下文');
    expect(payload.containsKey('artifacts'), isFalse);
  });

  test('artifacts 里认不出的条目被跳过（不抛）', () {
    final refs = artifactRefsOf(<String, dynamic>{
      'artifacts': [
        'not-a-map',
        <String, dynamic>{'mime': 'image/png'},
        <String, dynamic>{'id': 'doc-2', 'mime': 'video/mp4'},
      ],
    });
    expect(refs, hasLength(1));
    expect(refs.single['id'], 'doc-2');
  });

  // ---- 轮文本解析：重开重建的那一半 ---------------------------------------

  const turnText =
      '[tool_result] generate_image → ok: {"report":"Generated image","artifacts":'
      '[{"id":"doc-1","mime":"image/png","name":"image-1.png","size":"1024x1024"}]}';

  test('端脑落账的 [tool_result] 轮文本能解析回来（ok + JSON 载荷）', () {
    final parsed = parseToolResultTurnText(turnText);
    expect(parsed, isNotNull);
    expect(parsed!.name, 'generate_image');
    expect(parsed.ok, isTrue);
    expect((parsed.payload as Map)['report'], 'Generated image');
  });

  test('failed 形状认得出（失败不许长得像成功）', () {
    final parsed = parseToolResultTurnText(
      '[tool_result] set_theme → failed: {"error":"no colour"}',
    );
    expect(parsed!.ok, isFalse);
    expect(parsed.name, 'set_theme');
  });

  test('非 JSON 的字符串载荷原样回来（老轮次）', () {
    final parsed = parseToolResultTurnText('[tool_result] set_theme → ok: accent applied');
    expect(parsed!.ok, isTrue);
    expect(parsed.payload, 'accent applied');
  });

  test('report 那句话里**含**分隔符 ⇒ 切段仍取第一处（payload 完整）', () {
    // ⚠️ **边界**：report 是模型/人写的一句话 ⇒ ⇒ 它**可能**含
    // 「 → ok: 」⇒ ⇒ 切段必须取**第一处**（name 里不会有）⇒ ⇒ 否则
    // payload 被从中间切开 ⇒ ⇒ JSON 解不动 ⇒ ⇒ 重开时图片又没了。
    final parsed = parseToolResultTurnText(
      '[tool_result] generate_image → ok: '
      '{"report":"生成的图 → ok: 很棒","artifacts":[{"id":"d1","mime":"image/png"}]}',
    );
    expect(parsed!.name, 'generate_image');
    expect(parsed.payload, isA<Map>());
    expect((parsed.payload as Map)['report'], '生成的图 → ok: 很棒');
    expect((parsed.payload as Map)['artifacts'], hasLength(1));
  });

  test('没有分隔符 / 不是工具轮 ⇒ null（照旧画文本泡）', () {
    expect(parseToolResultTurnText('普通的一句回复'), isNull);
    expect(parseToolResultTurnText('[tool_result] weird'), isNull);
  });

  test('带产物引用的轮 ⇒ 重建工具卡（图片按引用、无 b64、reported=true）', () {
    final call = restoredToolCallFromTurnText(turnText, at: DateTime(2026, 11, 20));
    expect(call, isNotNull);
    expect(call!.name, 'generate_image');
    expect(call.status, ToolCallStatus.succeeded);
    expect(call.id.startsWith('restored-'), isTrue,
        reason: '合成 id 不可能与真调用的 id 相撞');
    expect(call.reported, isTrue, reason: '落账本身就是「回传过」的凭证');
    final result = call.result! as Map;
    final images = result['images'] as List;
    expect(images, hasLength(1));
    final image = images.single as Map;
    expect(image['artifactId'], 'doc-1');
    expect(image['mime'], 'image/png');
    expect(image.containsKey('b64'), isFalse, reason: '重开的卡按引用取字节');
    expect((result['artifacts'] as List), hasLength(1));
  });

  test('没有产物引用的轮 ⇒ null（不硬画一张不存在的图）', () {
    expect(
      restoredToolCallFromTurnText(
        '[tool_result] set_theme → ok: {"report":"Theme changed"}',
        at: DateTime.now(),
      ),
      isNull,
    );
    // 报失败的产物轮照样重建 —— 卡片如实显示 failed。
    final failed = restoredToolCallFromTurnText(
      '[tool_result] generate_image → failed: {"artifacts":[]}',
      at: DateTime.now(),
    );
    expect(failed, isNull, reason: '空引用清单 = 没东西可重建');
  });

  // ---- DocumentsClient：线上契约（对 handlers_documents.rs） --------------

  PrefrontalClient endpoint() {
    final pf = PrefrontalClient(baseUrl: 'http://127.0.0.1:60080');
    pf.setShadowKey('shadow-key');
    pf.setAdminToken('admin-token');
    pf.setTenantId('t1');
    return pf;
  }

  Map<String, dynamic> docJson(String id) => <String, dynamic>{
        'id': id,
        'tenant_id': 't1',
        'name': 'image-1.png',
        'mime': 'image/png',
        'size': 1234,
        'blob_key': 't1/$id/image-1.png',
        'text': 'a cat',
        'tags': <String>[],
        'source': 'generate_image',
        'created_at': '2026-11-20T10:00:00Z',
        'updated_at': '2026-11-20T10:00:00Z',
        'metadata': <String, dynamic>{'kind': 'artifact', 'extracted': true},
      };

  test('上传是**裸字节**（不是 JSON），查询串带 name/mime/kind/text/source', () async {
    late http.Request captured;
    final client = DocumentsClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        captured = request;
        return http.Response(jsonEncode(docJson('doc-9')), 201);
      }),
    );

    final doc = await client.upload(
      name: 'image-1.png',
      bytes: Uint8List.fromList(<int>[0x89, 0x50, 0x4E, 0x47]),
      mime: 'image/png',
      text: 'a cat',
      source: 'generate_image',
    );

    expect(captured.method, 'POST');
    expect(captured.url.path, contains('/hippocampus/api/documents/t1/upload'));
    expect(captured.url.queryParameters['name'], 'image-1.png');
    expect(captured.url.queryParameters['mime'], 'image/png');
    expect(captured.url.queryParameters['kind'], 'artifact');
    expect(captured.url.queryParameters['text'], 'a cat');
    expect(captured.url.queryParameters['source'], 'generate_image');
    // ⚠️ **body 就是文件内容本身** —— 一旦 jsonEncode，存回去的是 Base64 文本。
    expect(captured.bodyBytes, <int>[0x89, 0x50, 0x4E, 0x47]);
    expect(captured.headers['X-Admin-Token'], 'admin-token',
        reason: '上传是写门 —— 只认 admin token');
    expect(doc.id, 'doc-9');
    expect(doc.kind, 'artifact');
  });

  test('blob 面没配置（503）⇒ 服务端的原话被带出来（不静默）', () async {
    final client = DocumentsClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        return http.Response('the blob store is not configured', 503);
      }),
    );
    await expectLater(
      client.upload(
        name: 'x.png',
        bytes: Uint8List(1),
        mime: 'image/png',
      ),
      throwsA(isA<StateError>().having(
        (e) => e.message,
        'message',
        contains('blob store is not configured'),
      )),
    );
  });

  test('列表走 GET /api/documents?tenantId=…，认 snake_case 的 Document', () async {
    late http.Request captured;
    final client = DocumentsClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        captured = request;
        return http.Response(jsonEncode(<String, dynamic>{'documents': [docJson('doc-1')]}), 200);
      }),
    );

    final docs = await client.list(limit: 50);

    expect(captured.method, 'GET');
    expect(captured.url.path, contains('/hippocampus/api/documents'));
    expect(captured.url.queryParameters['tenantId'], 't1');
    expect(captured.url.queryParameters['limit'], '50');
    expect(docs, hasLength(1));
    expect(docs.single.kind, 'artifact');
    expect(docs.single.isImage, isTrue);
    // ⚠️ toLocal() 之后判断「同一时刻」—— 测试机的时区不能当契约。
    expect(
      docs.single.createdAt!.isAtSameMomentAs(DateTime.utc(2026, 11, 20, 10)),
      isTrue,
    );
  });

  test('取回是裸字节（content-type 服务端给），删除回 snake_case 三件事实', () async {
    final requests = <http.Request>[];
    final client = DocumentsClient(
      endpoint: endpoint(),
      client: http_testing.MockClient((request) async {
        requests.add(request);
        if (request.url.path.endsWith('/content')) {
          return http.Response.bytes(
            <int>[1, 2, 3],
            200,
            headers: {'content-type': 'image/png'},
          );
        }
        return http.Response(
          jsonEncode(<String, dynamic>{
            'success': true,
            'deleted': true,
            'bytes_deleted': false,
            'bytes_error': 'blob backend misconfigured',
          }),
          200,
        );
      }),
    );

    final content = await client.download('doc-1');
    expect(requests.first.url.path, endsWith('/documents/t1/doc-1/content'));
    expect(content.bytes, <int>[1, 2, 3]);
    expect(content.mime, 'image/png');

    final removed = await client.remove('doc-1');
    expect(requests.last.method, 'DELETE');
    expect(removed.deleted, isTrue);
    expect(removed.bytesDeleted, isFalse, reason: '三件事实分开：字节没删净');
    expect(removed.bytesError, 'blob backend misconfigured');
  });

  // ⚠️ 「租户拿不到 ⇒ 当场报错」那道守卫与本体面同族（`_tenant` 里那段），
  // 但 `PrefrontalClient.setTenantId('')` 会**兜底回 default**（非空 String）
  // ⇒ 走公共 API 造不出空租户 ⇒ 守卫是纵深防御，公共 API 测不到它
  // （本体面那一刀也注了同一条：「这里的 `?? ''` 是死码」）。
}
