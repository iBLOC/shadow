import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// **视觉监控那一格的接线**（2026-11-23 这一刀）——
///
/// 端脑那边（上一刀）已经就位：agent 铸一条 local:// 活源 ＋ 服务端
/// **按 task id** 收帧 ⇒ ⇒ 客户端**只认 task id**。
///
/// ⇒ ⇒ 缺的就是手机这一半 ⇒ ⇒ 这一刀钉的是**接线**：
/// ❶ **两个面路径逐字**（列任务＝公开面；推帧＝admin 面 ＋ 带着 admin 钥匙）
/// ❷ **监控那一路要后摄**（盯前面的车 ⇒ ⇒ 得用后摄）
/// ❸ **推帧只递 task id**（投递地址不泄漏成契约）
/// ❹ **App 起来就起泵**（不接在某个页面后面 ⇒ ⇒ 页面不打开就不喂）
void main() {
  test('❶ 列任务 ⇒ ⇒ 打端脑那张公开面（路径逐字）', () async {
    final List<http.Request> seen = <http.Request>[];
    final http.Client fake = MockClient((http.Request req) async {
      seen.add(req);
      return http.Response(
        jsonEncode(<String, dynamic>{
          'count': 1,
          'tasks': <Map<String, dynamic>>[
            <String, dynamic>{
              'id': 'task-a',
              'status': 'Running',
              'frame_source_url': 'local://uuid-a',
            },
          ],
        }),
        200,
        headers: <String, String>{'content-type': 'application/json'},
      );
    });

    final TelencephalonClient client = TelencephalonClient(
      baseUrl: 'http://localhost:60080',
      apiKey: 'unit-shadow-key',
      adminToken: 'unit-admin-token',
      client: fake,
    );

    final List<Map<String, dynamic>> rows = await client.listVisualTasks();

    expect(rows.length, 1);
    expect(rows.single['id'], 'task-a');
    expect(seen.single.method, 'GET');
    expect(seen.single.url.path, '/api/telencephalon/visual-tasks');
  });

  test('❶ 按 task id 推帧 ⇒ ⇒ 打 admin 面（路径逐字 ＋ 带着 admin 钥匙）', () async {
    final List<http.Request> seen = <http.Request>[];
    final http.Client fake = MockClient((http.Request req) async {
      seen.add(req);
      return http.Response(
        jsonEncode(<String, dynamic>{'accepted': true}),
        200,
        headers: <String, String>{'content-type': 'application/json'},
      );
    });

    final TelencephalonClient client = TelencephalonClient(
      baseUrl: 'http://localhost:60080',
      apiKey: 'unit-shadow-key',
      adminToken: 'unit-admin-token',
      client: fake,
    );

    final Map<String, dynamic> body = <String, dynamic>{
      'camera_id': 'mobile-rear-camera',
      'format': 'image/jpeg',
      'data_b64': 'AQIDBA==',
      'captured_at': '2026-11-23T00:00:00.000Z',
    };
    await client.pushVisualTaskFrame('task-a', body);

    expect(seen.single.method, 'POST');
    expect(
      seen.single.url.path,
      '/api/telencephalon/admin/visual-tasks/task-a/frames',
    );
    expect(
      seen.single.headers['X-Admin-Token'],
      'unit-admin-token',
      reason: '那个面是 admin 门 ⇒ ⇒ 必须带 admin 钥匙（不带 ⇒ ⇒ 401）',
    );
    expect(jsonDecode(seen.single.body), body);
  });

  test('❷❸ 接线：监控那一路要**后摄**，推帧**只递 task id**', () {
    final String src = File(
      'lib/providers/visual_task_monitor_provider.dart',
    ).readAsStringSync();

    expect(
      src.contains('preferredDirection: CameraLensDirection.back'),
      isTrue,
      reason: '监控要盯住**前面的车** ⇒ ⇒ 得用**后摄**'
          '（缺 preferredDirection: CameraLensDirection.back）',
    );
    expect(
      src.contains('pushFrame: client.pushVisualTaskFrame'),
      isTrue,
      reason: '推帧必须走端脑那个面（按 task id）',
    );
    expect(
      src.contains('client.listVisualTasks()'),
      isTrue,
      reason: '任务 id 怎么送达手机 ⇒ ⇒ 靠**轮询**端脑那张公开面'
          '（不许解析 agent 的散文回复）',
    );
    expect(
      src.contains('local://'),
      isFalse,
      reason: '⚠️ **投递地址不泄漏成契约** ⇒ ⇒ 客户端代码里不许出现 '
          'local://（服务端自己从 task.frame_source_url 反解）',
    );
  });

  test('❹ App 起来就起泵（不接在某个页面后面）', () {
    final String src = File('lib/main.dart').readAsStringSync();
    expect(
      src.contains('visualTaskMonitorProvider'),
      isTrue,
      reason: '监控那一格要接在 **App 根**（接在页面后面 ⇒ ⇒ 页面不打开就不喂）',
    );
  });

  test('❺ 采集器：默认仍是**前置**（聊天自视那一路一个字没改）', () {
    final String src = File(
      'lib/services/video_frame_collector.dart',
    ).readAsStringSync();
    expect(
      src.contains('_pickIndex(CameraLensDirection.front)'),
      isTrue,
      reason: '默认必须仍是**前置**（按方向挑）⇒ ⇒ 聊天自视那一路不受影响',
    );
    expect(
      src.contains('preferredDirection'),
      isTrue,
      reason: '要哪颗由调用方说（监控那一格要后摄）',
    );
    expect(
      src.contains('noRequestedLens'),
      isTrue,
      reason: '要的那颗镜头没有 ⇒ ⇒ **不许拿别的顶替** ⇒ ⇒ 必须有那一档',
    );
  });
}
