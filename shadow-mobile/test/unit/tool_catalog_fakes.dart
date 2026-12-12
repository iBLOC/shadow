import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// 一台**假端脑** —— 只实现这一族三件事：
/// ① `GET /api/telencephalon/tools`（工具清单）② `GET /api/telencephalon/mcp/servers`
/// ③ `POST /api/telencephalon/admin/mcp/servers/{id}/start|stop`。
///
/// ⚠️ **停掉一台 ⇒ ⇒ 它的工具从清单里消失** —— 与端脑 `McpRuntime::stop`
/// 那一口（`persist_state(..., vec![], ...)`）**同一口径**
/// ⇒ ⇒ 所以「关掉一台 ⇒ 数字真的少」这条判据是**承重**的
/// （不是界面自己减一）。
class FakeToolBrain {
  /// 端脑真收到过的请求（判据要钉「真的打上去了」）。
  final List<String> requests = [];

  /// 那台 MCP 是不是在跑。
  bool haRunning = true;

  /// 让工具清单读不到（端脑 500）⇒ ⇒ 判据「读不到 ≠ 0」。
  bool toolListFails = false;

  /// 让启停失败（端脑 500）⇒ ⇒ 判据「开关失败要说真话」。
  bool toggleFails = false;

  /// 端脑那一份清单（**真源**）。
  List<Map<String, dynamic>> get tools => [
    {
      'name': 'web:web_fetch',
      'bare_name': 'web_fetch',
      'provider': 'mcp',
      'source': 'web',
      'web_builtin': true,
      'user_only': false,
      'exposed': true,
      'description': '抓一个页面',
    },
    if (haRunning)
      {
        'name': 'mcp:ha:light_on',
        'bare_name': 'light_on',
        'provider': 'mcp',
        'source': 'ha',
        'web_builtin': false,
        'user_only': false,
        'exposed': false,
        'description': '开灯',
      },
  ];

  /// 那几台 MCP 服务器（端脑 admin 面那份清单）。
  List<Map<String, dynamic>> get servers => [
    {
      'id': 'srv-ha',
      'name': 'ha',
      'state': haRunning ? 'running' : 'stopped',
    },
  ];

  TelencephalonClient client() => TelencephalonClient(
    baseUrl: 'http://127.0.0.1:60080',
    apiKey: 'shadow-key-abc',
    client: MockClient((req) async {
      requests.add('${req.method} ${req.url.path}');
      final path = req.url.path;
      if (path == '/api/telencephalon/tools') {
        if (toolListFails) {
          return http.Response('boom', 500);
        }
        return _json({
          'count': tools.length,
          'exposed_count': tools.where((t) => t['exposed'] == true).length,
          'by_provider': {'mcp': tools.length, 'device': 0, 'wasm': 0},
          'tools': tools,
        });
      }
      if (path == '/api/telencephalon/mcp/servers') {
        // ⚠️ 端脑那一面的形状是**对象**（`servers` 那一格）—— 客户端按
        // `json['servers']` 取 ⇒ ⇒ 假端脑必须给同一个形状。
        return _json({'servers': servers});
      }
      if (path.endsWith('/stop') || path.endsWith('/start')) {
        if (toggleFails) {
          return http.Response('boom', 500);
        }
        haRunning = path.endsWith('/start');
        return _json({'id': 'srv-ha', 'name': 'ha', 'state': haRunning ? 'running' : 'stopped'});
      }
      return http.Response('not found', 404);
    }),
  );

  http.Response _json(Object body) => http.Response(
    jsonEncode(body),
    200,
    headers: {'content-type': 'application/json; charset=utf-8'},
  );
}
