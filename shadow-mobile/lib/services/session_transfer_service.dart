import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;

import 'endbrain_endpoint.dart';
import 'telencephalon/telencephalon_client.dart';
import '../l10n/current_l10n.dart';

import 'error_reporter.dart';

class DiscoveredPeer {
  final String id;
  final String name;
  final String host;
  final int port;
  final List<String> capabilities;
  final DateTime lastSeen;
  final bool isLocal;

  DiscoveredPeer({
    required this.id,
    required this.name,
    required this.host,
    required this.port,
    this.capabilities = const [],
    DateTime? lastSeen,
    this.isLocal = false,
  }) : lastSeen = lastSeen ?? DateTime.now();

  String get url => 'http://$host:$port';

  /// 探活打的是 **open 门** 的 agent card（A2A 官方形状：`name` ＋ `skills[]`），
  /// 不是 `/v1/models`（那是 **read 门** ⇒ 没有钥匙 ⇒ 401 ⇒ 对端永远进不了列表）。
  factory DiscoveredPeer.fromAgentCard(
    Map<String, dynamic> json,
    String host,
    int port,
  ) {
    final caps =
        (json['skills'] as List<dynamic>?)
            ?.map((e) => (e as Map<String, dynamic>)['id'] as String?)
            .whereType<String>()
            .toList() ??
        [];
    final name = ((json['name'] as String?) ?? '').trim();

    return DiscoveredPeer(
      id: '$host:$port',
      name: name.isNotEmpty ? name : 'Shadow ($host:$port)',
      host: host,
      port: port,
      capabilities: caps,
    );
  }
}

class SessionTransferService {
  final http.Client _client;
  final String _localUrl;
  final TelencephalonClient? _telencephalon;

  SessionTransferService({http.Client? client, String? baseUrl, TelencephalonClient? telencephalon})
    : _client = client ?? http.Client(),
      // ⚠️ **没有默认端口**（2026-12-10，桌面端随机端口那一刀）—— 桌面端
      // 那张面的端口**运行时才知道** ⇒ ⇒ 「没配」就是**真的没配**
      // （空）⇒ ⇒ **不许**兜底到任何端口。
      _localUrl = baseUrl ?? unconfiguredEndpoint,
      _telencephalon = telencephalon;

  String get localBaseUrl => _localUrl;
  TelencephalonClient? get telencephalonClient => _telencephalon;

  /// ⚠️ **探活打 open 门** —— `GET /.well-known/agent.json`。
  ///
  /// 以前打 `GET /v1/models`：那一格在门表里是 **read 门**（认影子锁 ∪ admin），
  /// 而探活发生在「还没拿到那台大脑的钥匙」的时刻 ⇒ ⇒ **必 401** ⇒ ⇒
  /// peer 进不了列表 ⇒ 用户看到的是「连不上」，而真因是「没带凭据」
  /// ⇒ **失败长得像成功**（与 `telencephalon_client.health()`／
  /// `lan_brain_settings_group` 的探活口径对照：那一族早就用 open 门）。
  Future<DiscoveredPeer> probePeer(String url) async {
    final uri = Uri.parse('$url/.well-known/agent.json');
    final response = await _client.get(uri);

    if (response.statusCode != 200) {
      throw Exception('Failed to probe peer: ${response.statusCode}');
    }

    final json = jsonDecode(response.body) as Map<String, dynamic>;
    final uriObj = uri;
    final host = uriObj.host;
    final port = uriObj.port;

    return DiscoveredPeer.fromAgentCard(json, host, port);
  }

  Future<List<DiscoveredPeer>> discoverPeers({
    Duration timeout = const Duration(seconds: 5),
  }) async {
    final peers = <DiscoveredPeer>[];

    // ⚠️ **「本机」那一枚从**实际地址**取**（2026-12-10）——
    // 以前这里是**凭空造**的 `localhost:60080` ⇒ ⇒ 那是一个**假 peer**
    // （那个口上也许什么都没有）⇒ ⇒ 探测它必然失败 ⇒ ⇒ 失败长得像成功。
    //
    // ⇒ ⇒ 现在从**端脑 client 实际在用的地址**取（内嵌端脑接管期间就是
    // 那台**随机端口**的端脑面；没接管就是用户配的那个）⇒ ⇒ 配了才有，
    // 没配**就没有这一枚**（**不许**兜底任何端口）。
    final localAddr = hostPortOfUrl(_telencephalon?.baseUrl) ??
        hostPortOfUrl(_localUrl);
    if (localAddr != null) {
      peers.add(
        DiscoveredPeer(
          id: 'local',
          name: currentL10n().deviceThisMachine,
          host: localAddr.host,
          port: localAddr.port,
          capabilities: const [],
          isLocal: true,
        ),
      );
    } else {
      // ⚠️ **出声**（不许静默）—— 没配 ⇒ ⇒ 没有「本机」这一枚。
      ErrorReporter.report(
        tag: 'session_transfer_service',
        error: '端脑面还没配 ⇒ ⇒ 「本机」那一枚没法从实际地址取出来',
      );
    }

    if (_telencephalon != null) {
      try {
        final agents = await _telencephalon.listAgents();
        for (final lobe in agents.agents) {
          if (!lobe.enabled) continue;
          final uri = Uri.tryParse(lobe.url);
          if (uri == null) continue;
          final host = uri.host;
          final port = uri.hasPort ? uri.port : (uri.scheme == 'https' ? 443 : 80);
          if (host.isEmpty || port <= 0) continue;
          if (peers.any((p) => p.host == host && p.port == port)) continue;
          peers.add(
            DiscoveredPeer(
              id: 'telencephalon:${lobe.name}',
              name: lobe.agentCard.name.isNotEmpty ? lobe.agentCard.name : lobe.name,
              host: host,
              port: port,
              capabilities: lobe.skills,
            ),
          );
        }
      } catch (_) {
        // telencephalon unreachable — fall back to local-only discovery
        ErrorReporter.report(
          tag: 'session_transfer_service',
          error: '端脑连不上 ⇒ ⇒ 只能发现本机这一台（会话迁移的对面没被找到）',
        );
      }
    }

    return peers;
  }

  /// 这一发要带的钥匙 —— **一处实现**，与 `telencephalon_client.dart::_headers`
  /// 同一口径（门表 `telencephalon/src/api/door_policy.txt`：
  /// `/api/sessions/*` 是 auto 门 ⇒ GET 走 **read** ⇒ 认影子锁 ∪ admin）。
  ///
  /// ⚠️ **拿不到就不带那个头** —— 绝不塞空串：空串与空串 `ct_eq` 相等
  /// ⇒ 等于把门骗开（`security/api_key.rs::verify_admin_token`）。
  Map<String, String> _doorHeaders({bool jsonBody = false}) {
    final h = <String, String>{};
    if (jsonBody) h['Content-Type'] = 'application/json';
    final brain = _telencephalon;
    if (brain != null) {
      if (brain.apiKey != null && brain.apiKey!.isNotEmpty) {
        h['X-Shadow-Key'] = brain.apiKey!;
      }
      if (brain.adminToken != null && brain.adminToken!.isNotEmpty) {
        h['X-Admin-Token'] = brain.adminToken!;
      }
    }
    return h;
  }

  Future<SessionExport> exportSession(String sessionId) async {
    // ⚠️ **地址没配就报错**（不许兜底任何端口）—— 桌面端那张面的端口
    // 运行时才知道 ⇒ ⇒ 「没配」⇒ ⇒ **明确报错**，不许拼出相对 URI。
    if (!isEndpointConfigured(_localUrl)) {
      throw StateError(endpointNotConfiguredMessage);
    }
    final response = await _client.get(
      Uri.parse('$_localUrl/api/sessions/$sessionId/export'),
      headers: _doorHeaders(jsonBody: true),
    );

    if (response.statusCode != 200) {
      throw Exception('Failed to export session: ${response.statusCode}');
    }

    final json = jsonDecode(response.body) as Map<String, dynamic>;
    return SessionExport.fromJson(json);
  }

  Future<Map<String, dynamic>> importSession(SessionExport export) async {
    if (_telencephalon == null) {
      throw StateError('telencephalon is required for session transfer; configure it in the backend settings');
    }
    final convo = await _telencephalon.importSessionAsConversation(export: export);
    return {
      'conversation_id': convo.id,
      'telencephalon_url': _telencephalon.baseUrl,
      'transferred_via': 'telencephalon',
    };
  }

  void dispose() {
    _client.close();
  }
}
