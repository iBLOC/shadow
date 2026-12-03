import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// 「暂停的回答能走回服务端」—— 移动端这一侧（2026-11-20）。
///
/// ⚠️ **这一族量的是「那一发」**：暂停那枚 `interruptId` 必须**逐字**跟着
///   回答回到服务端 ⇒ ⇒ 服务端才**按 id 配对**（父仓 U+37FB 条）⇒ ⇒ 那一轮
///   才真的续得上。
///
/// ⇒ ⇒ 三条断言：
///   ❶ **键名逐字官方**（`interruptId`／`status`／`payload`——camelCase，
///      与桌面端、与 AG-UI 那条腿**同一套词汇**）；
///   ❷ **那枚 id 逐字带回去**（现编一枚 ⇒ ⇒ 服务端 404「答的不是那一次」）；
///   ❸ **凭据是 admin**（门型 `auto` ⇒ POST ⇒ admin ⇒ 漏了就是 403）。
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late List<http.Request> seen;
  late http.Client mock;

  setUp(() {
    seen = <http.Request>[];
    mock = http_testing.MockClient((req) async {
      seen.add(req);
      if (req.url.path.endsWith('/resume')) {
        return http.Response(
          jsonEncode({'status': 'completed', 'outputs': {'summary': 'written'}}),
          200,
        );
      }
      // ⚠️ **先答存在性那一次 GET** —— `resumeFlow` 打 `/resume` 之前会先
      //   `GET /api/flows/{id}` 确认这条 flow 还在（线上 .so 对**不存在**的
      //   flow 回 200 + completed ⇒ ⇒ 客户端必须自己把关，否则界面毫无反馈）
      //   ⇒ ⇒ mock 不答这一条 ⇒ ⇒ 404 ⇒ ⇒ 抛 `FlowNotFoundException`
      //   ⇒ ⇒ 那一族量的是「resume 的键名与凭据」，不是「存在性检查」。
      if (req.method == 'GET' && req.url.path.startsWith('/api/flows/')) {
        return http.Response(jsonEncode({'id': 'flow-1', 'name': 'demo'}), 200);
      }
      return http.Response('Not Found', 404);
    });
  });

  String? headerOf(http.Request r, String name) {
    for (final entry in r.headers.entries) {
      if (entry.key.toLowerCase() == name.toLowerCase()) return entry.value;
    }
    return null;
  }

  test('回答 ⇒ 那枚 id 逐字带回去，键名逐字官方，凭据是 admin', () async {
    // ⚠️ **用 UUID 形状的 flow id** —— `_looksLikeFlowId` 判不是 UUID 时
    //   会先去 `listFlows` 按名字解析（多一次往返）⇒ ⇒ 这一条要的是
    //   「直接打那条 resume 路由」。
    const flowId = '11111111-2222-3333-4444-555555555555';
    final client = TelencephalonClient(
      baseUrl: 'http://127.0.0.1:60080',
      apiKey: 'sk-1',
      adminToken: 'admin-1',
      client: mock,
    );

    final result = await client.resumeFlow(
      flowId,
      'int-abc-123',
      'resolved',
      payload: 'yes',
    );

    // ⚠️ **存在性预检真的发生了**（先 GET 再 POST）—— 这一格是「客户端
    //   自己把关」的那条腿，掉回「端脑说啥就是啥」⇒ ⇒ 界面静默无反应。
    expect(seen.first.method, 'GET');
    expect(seen.first.url.path, '/api/flows/$flowId');
    final req = seen.last;
    expect(req.url.path, '/api/flows/$flowId/resume');
    expect(req.method, 'POST');
    final body = jsonDecode(req.body) as Map<String, dynamic>;
    final entries = body['resume'] as List<dynamic>;
    expect(entries.length, 1);
    final entry = entries.first as Map<String, dynamic>;
    // ⚠️ **键名逐字官方**（camelCase）—— 换成 snake_case ⇒ ⇒ 与 AG-UI
    //    那条腿不是同一套词汇 ⇒ ⇒ 服务端读不到。
    expect(entry['interruptId'], 'int-abc-123');
    expect(entry['status'], 'resolved');
    expect(entry['payload'], 'yes');
    // ⚠️ **门型 auto ⇒ POST ⇒ admin**。
    expect(headerOf(req, 'x-admin-token'), 'admin-1');
    // ⚠️ 结局是**三值**之一（不是「暂停」也不是「弃了」）。
    expect(result.isCompleted, isTrue);
    expect(result.outputs?['summary'], 'written');
  });

  test('三值结局：cancelled 有自己的读法（不许被当成跑完）', () {
    final cancelled = FlowRunResult.fromJson({
      'status': 'cancelled',
      'outputs': null,
      'requestedInput': {'id': 'int-1', 'reason': 'human_input'},
    });
    expect(cancelled.isCancelled, isTrue);
    expect(cancelled.isCompleted, isFalse);
    expect(cancelled.isPaused, isFalse);

    final paused = FlowRunResult.fromJson({
      'status': 'paused',
      'requestedInput': {'id': 'int-1', 'reason': 'human_input'},
    });
    expect(paused.isPaused, isTrue);
    expect(paused.isCancelled, isFalse);
  });
}
