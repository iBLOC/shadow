import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'endbrain_endpoint.dart';
import '../l10n/current_l10n.dart';
import '../providers/telencephalon_provider.dart';
import 'telencephalon/telencephalon_client.dart';
import '../utils/failure_kind.dart';
import 'hippocampus/hippocampus_error_code.dart';

/// hippocampus 的任务按租户分区。
///
/// 这是**兜底**租户 —— 「背后没有人」时读写的就是这一桶（海马体自己
/// 省略租户时也回落 `"default"`）。
///
/// 正常路径上租户由**端脑报出的身份**决定（`providers/identity_provider.dart`）：
/// 有账号就是账号的人格（`persona-xxx`），两端（桌面 / 手机）用同一个
/// 账号时算出**同一个人格** ⇒ 同一份记忆。
const String defaultTaskTenantId = 'default';

/// Telencephalon API Client
/// All backend endpoints are served by telencephalon (its address is configured at runtime).
/// Task, memory, and session endpoints are served by the embedded
/// hippocampus at /hippocampus/*.
///
/// **方言警告（2026-10-28）**：这个类说的是**前额叶方言**，不是端脑
/// 方言 —— 路径是 `/api/sessions`、`/api/agents`、`/api/skills`、
/// `/api/providers`、`/api/soul/*`、`/api/mcp/servers`、
/// `/hippocampus/api/*`。而嵌入式大脑挂起来的那条面（端脑的
/// `cortex_router`）说的是**端脑方言**：`/shadow/v1/*`、
/// `/api/telencephalon/*`、`/models/providers`。
///
/// 两者**没有交集**。所以「改嵌大脑」之后，这个 client **不能**指向
/// 嵌入式大脑的端脑面 —— 那样只会把「连接被拒」换成「404」。
/// 已经迁到端脑方言的调用见 `TelencephalonClient`。
///
/// 仍然留在这里的那些（soul / tasks / memory / providers / skills /
/// mcp / agents 列表页）在端脑里**没有对应概念**，需要单独决定由
/// 零信任网络里的哪个服务提供（记忆按用户的要求走网络上的
/// hippocampus，不在移动端本地）。
class PrefrontalClient {
  /// 端脑的默认地址 —— **空（「还没配」）**。
  ///
  /// ⚠️ **这里没有默认端口**（2026-12-10，桌面端随机端口那一刀）：桌面端
  /// 那张面（桌面脑面）的端口**运行时才知道**（Rust 侧绑 `127.0.0.1:0`，
  /// 取 `listener.local_addr()` 的真实端口）⇒ ⇒ 移动端**不许**把任何固定
  /// 端口当默认 ⇒ ⇒ 「没配」就是**真的没配** ⇒ ⇒ 请求那一格必须**先判它**
  /// （判不过就**报错**，不许静默兜底 —— 静默兜底会让失败长得像成功）。
  ///
  /// ⚠️ 与 `TelencephalonClient.defaultBaseUrl` **同源**（同一处常量
  /// `endbrain_endpoint.unconfiguredEndpoint`）⇒ ⇒ 两张面不会各写一份
  /// 字符串、也就不会漂。
  static const String defaultBaseUrl = unconfiguredEndpoint;

  /// 端脑地址。
  ///
  /// ⚠️ **可变**（以前是 `final`）—— 因为它要跟着**用户配置的那个端脑**
  /// 走（见 `prefrontalClientProvider`）。⚠️ 但**实例**不能重建 ⇒ 重建
  /// 会把租户重置回 `default` ⇒ 记忆页就会读到**另一个桶**
  /// （失败长得像成功）⇒ ⇒ 改地址走 `setBaseUrl`，不换实例。
  String baseUrl;
  final http.Client _client;

  /// 海马体租户 —— 记忆与任务都按它分区。
  ///
  /// 以前这里是写死的 `'default'`。现在它由**端脑报出的身份**决定
  /// （`providers/identity_provider.dart` 问 `GET /shadow/v1/identity`），
  /// 兜底才是 `'default'`（老部署逐字节不变）。
  String _tenantId = defaultTaskTenantId;

  /// 当前租户（记忆与任务都按它分区）。
  String get tenantId => _tenantId;

  /// 换租户 —— 身份解析之后调它。
  void setTenantId(String? tenantId) {
    _tenantId = (tenantId == null || tenantId.isEmpty)
        ? defaultTaskTenantId
        : tenantId;
  }

  PrefrontalClient({String? baseUrl, http.Client? client})
    : baseUrl = baseUrl ?? defaultBaseUrl,
      _client = client ?? http.Client();

  /// 换端脑地址 —— **只换地址，不换实例**（租户要留着）。
  void setBaseUrl(String url) {
    baseUrl = url;
  }

  /// 门闩 —— `X-Shadow-Key`（客户端 ↔ 自己端脑那扇门）。
  ///
  /// ⚠️ **为什么记忆面现在也需要它**（2026-11-17）：端脑的门型表把
  /// `/hippocampus/*` 归成 `auto` 门 ⇒ ⇒ 读（`/api/memory`、`/api/search`）
  /// 落**读门**（shadow key ∪ admin token）、写落**写门**（admin token）
  /// ⇒ ⇒ 而**内嵌端脑的 shadow key 一定非空**（宿主 `ensure_secret` 生成
  /// `<filesDir>/shadow.key` 并递进端脑）⇒ ⇒ **不带这把钥匙 ⇒ 401**。
  ///
  /// ⇒ ⇒ 后果：手机端带上本机海马体（`mobile-memory` 档）之后，记忆面若
  /// 仍不带钥匙 ⇒ ⇒ **海马体建好了、路由挂上了、客户端却被门挡在外面**
  /// ⇒ ⇒ 记忆页还是「读不到」（失败长得像成功）。
  ///
  /// ⚠️ 远端端脑用的是**它自己**那把 ⇒ ⇒ 这里只带**本机内嵌端脑**那把
  /// ⇒ ⇒ 地址指向远端时，带的是远端自己的 key（由 `AppConfigService` 决定，
  /// 见 `prefrontalClientProvider`）。
  String? _shadowKey;

  /// 当前带的门闩（诊断用；**不要**打进日志 —— 它是秘密）。
  String? get shadowKey => _shadowKey;

  /// 换门闩 —— 内嵌端脑起来后由 `_pointClientsAtAgentSurface` 递进来。
  void setShadowKey(String? key) {
    _shadowKey = (key == null || key.isEmpty) ? null : key;
  }

  /// admin token —— 写门（`auto` 门的非 GET 那一支）**只认**它。
  ///
  /// ⚠️ 与桌面对齐（`shadow-desktop/src/lib/hippocampusClient.ts` 的
  /// `readDoorHeaders`）：读门 = shadow key ∪ admin token；写门 = admin token
  /// ⇒ ⇒ **两组都要带**，读写都过 ⇒ ⇒ 只带一把 ⇒ 读过了、写不过
  /// ⇒ ⇒ 「记忆能读、任务写不进去」（失败长得像成功）。
  String? _adminToken;

  /// 当前带的 admin token（诊断用；**不要**打进日志 —— 它是秘密）。
  String? get adminToken => _adminToken;

  /// 换 admin token。
  void setAdminToken(String? token) {
    _adminToken = (token == null || token.isEmpty) ? null : token;
  }

  /// 拼请求 URI —— **地址没配就报错**（不许拼出相对 URI）。
  ///
  /// ⚠️ 「没配」⇒ ⇒ 直接 `Uri.parse('/api/...')` ⇒ ⇒ 那是个**相对 URI**
  /// ⇒ ⇒ 客户端会拿它去问「没有主机」⇒ ⇒ 错误长得像「网络坏了」
  /// ⇒ ⇒ **失败长得像成功**（说错了因）⇒ ⇒ 这里**先判、判不过就出声**。
  Uri _u(String path) {
    if (!isEndpointConfigured(baseUrl)) {
      throw PrefrontalApiException(
        endpointNotConfiguredMessage,
        // ⚠️ **族码由错误体派生** ⇒ ⇒ 这里给出**本地**造的「没配」那一族
        // （`config_error` ⇒ `FailureKind.notConfigured`）⇒ ⇒ 界面显示
        // 「没配」而不是「读不到」（不许说假话）。
        body: endpointNotConfiguredBodyHippocampus,
      );
    }
    return Uri.parse('$baseUrl$path');
  }

  /// 基础请求方法
  Future<T> _request<T>(
    String method,
    String path, {
    Map<String, dynamic>? body,
    Map<String, String>? headers,
    T Function(dynamic)? parser,
  }) async {
    final uri = _u(path);
    final requestHeaders = {
      'Content-Type': 'application/json',
      // ⚠️ 门闩（2026-11-17）—— `/hippocampus/*` 是 `auto` 门 ⇒ 读面要
      // shadow key ∪ admin token ⇒ 不带 ⇒ 401 ⇒ ⇒ 记忆面「读不到」。
      // ⇒ ⇒ 空值**绝不下发**（不塞空串 —— 空串头会被判成「带了一个空的
      // 门闩」⇒ ⇒ 401 且看不出原因）。
      if (_shadowKey != null && _shadowKey!.isNotEmpty)
        'X-Shadow-Key': _shadowKey!,
      // ⚠️ 写门只认 admin token ⇒ ⇒ 写操作（upsert / DELETE）要它。
      if (_adminToken != null && _adminToken!.isNotEmpty)
        'X-Admin-Token': _adminToken!,
      ...?headers,
    };

    http.Response response;

    switch (method.toUpperCase()) {
      case 'GET':
        response = await _client.get(uri, headers: requestHeaders);
        break;
      case 'POST':
        response = await _client.post(
          uri,
          headers: requestHeaders,
          body: body != null ? json.encode(body) : null,
        );
        break;
      case 'PUT':
        response = await _client.put(
          uri,
          headers: requestHeaders,
          body: body != null ? json.encode(body) : null,
        );
        break;
      case 'DELETE':
        response = await _client.delete(uri, headers: requestHeaders);
        break;
      default:
        throw PrefrontalApiException('Unsupported method: $method');
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      if (parser != null) {
        final data = response.body.isNotEmpty
            ? json.decode(response.body)
            : null;
        return parser(data);
      }
      return response.body.isNotEmpty ? json.decode(response.body) : null as T;
    } else {
      throw PrefrontalApiException(
        'API Error: ${response.statusCode} - ${response.body}',
        // ⚠️ **把证据交出去**（2026-12-02）—— message **逐字不变**
        // ⇒ ⇒ 既有判据仍成立 ⇒ ⇒ 但状态码与全量错误体不再被压成一句话
        // ⇒ ⇒ 界面这才**分得清因**（海马体面那枚字符串族码）。
        status: response.statusCode,
        body: response.body,
      );
    }
  }

  // ⚠️ **前额叶方言的这一族已经删掉了**（2026-11-03）。
  //
  // `/api/providers`、`/api/skills`、`/api/agents` 这一族是**旧方言** ——
  // 端脑**没有**这些路由（旧路径在端脑那边一律 **404**）⇒ ⇒ 界面把它画成
  // 「一个都没有」⇒ ⇒ **失败长得像成功**。
  //
  // ⇒ 现在的真相源（端脑面）：
  // - 供应商 ⇒ `GET /models/providers`（`TelencephalonClient.listProviders`）
  // - 叶区/agent ⇒ `GET /shadow/v1/agents`（`listAgents`）
  // - MCP ⇒ `GET /api/telencephalon/mcp/servers`（`listMcpServers`）
  // - 技能 ⇒ 端脑**没有**「技能登记表」这张面 ⇒ 那个数**未定义**（不是 0）

  // ============ Task APIs ============

  /// 获取任务列表 —— `GET /api/tasks?tenantId=`
  /// （省略租户时服务端回落 `"default"`）。
  Future<List<TaskResponse>> getTasks({String? tenantId}) async {
    final tenant = tenantId ?? _tenantId;
    final data = await _request<List<dynamic>>(
      'GET',
      '/hippocampus/api/tasks?tenantId=${Uri.encodeComponent(tenant)}',
    );
    return data.map((t) => TaskResponse.fromJson(t)).toList();
  }

  /// 创建任务
  Future<TaskResponse> createTask(CreateTaskRequest request) async {
    return await _request<TaskResponse>(
      'POST',
      '/hippocampus/api/tasks',
      body: request.toJson(),
      parser: (data) => TaskResponse.fromJson(data),
    );
  }

  /// 查询单个任务
  Future<TaskResponse> getTask(
    String taskId, {
    String? tenantId,
  }) async {
    final tenant = tenantId ?? _tenantId;
    return await _request<TaskResponse>(
      'GET',
      '/hippocampus/api/tasks/$tenant/$taskId',
      parser: (data) => TaskResponse.fromJson(data),
    );
  }

  /// 更新任务。
  ///
  /// hippocampus 的 upsert 只接受 `TaskRecord` 的字段；title /
  /// description / priority 会被服务端丢弃 —— 与桌面端
  /// `prefrontalClient.updateTask` 的行为一致（同样是仅前端字段）。
  Future<TaskResponse> updateTask(
    String taskId, {
    String? tenantId,
    String? title,
    String? description,
    String? priority,
    String? status,
    List<String>? tags,
  }) async {
    final tenant = tenantId ?? _tenantId;
    final current = await getTask(taskId, tenantId: tenant);
    final body = <String, dynamic>{
      'taskId': current.id,
      'tenantId': tenant,
      'source': current.source ?? 'local',
      'targetAgent': current.targetAgent ?? '',
      'status': status ?? current.status,
      'receivedAt': current.createdAt.toIso8601String(),
      'completedAt': current.completedAt?.toIso8601String(),
      'tags': tags ?? current.tags,
      'steps': current.steps.map((s) => s.toJson()).toList(),
      // 仅前端字段：hippocampus 的 UpsertTaskRequest 没有这些列，
      // serde 默认忽略未知字段，所以这里带上也不会报错 —— 但也不会被持久化。
      'title': ?title,
      'description': ?description,
      'priority': ?priority,
    };
    return await _request<TaskResponse>(
      'POST',
      '/hippocampus/api/tasks',
      body: body,
      parser: (data) => TaskResponse.fromJson(data),
    );
  }

  /// 删除任务
  Future<void> deleteTask(
    String taskId, {
    String? tenantId,
  }) async {
    final tenant = tenantId ?? _tenantId;
    await _request<void>('DELETE', '/hippocampus/api/tasks/$tenant/$taskId');
  }

  /// 把一条任务**复制**到另一个租户 —— `POST /hippocampus/api/tasks`。
  ///
  /// 海马体的任务键是 `{tenant_id}::{task_id}`
  /// （`hippocampus-core/src/task.rs` 的 `InMemoryTaskBackend::save`）⇒
  /// 同一个 taskId 换个租户 upsert，得到的是**新租户里的新一行**，不是搬家。
  /// 「`default` 桶 → 账号人格桶」的迁移靠的就是它。
  Future<TaskResponse> copyTaskToTenant({
    required String taskId,
    required String fromTenant,
    required String toTenant,
  }) async {
    final current = await getTask(taskId, tenantId: fromTenant);
    final body = <String, dynamic>{
      'taskId': current.id,
      'tenantId': toTenant,
      'source': current.source ?? 'local',
      'targetAgent': current.targetAgent ?? '',
      'status': current.status,
      'receivedAt': current.createdAt.toIso8601String(),
      'completedAt': current.completedAt?.toIso8601String(),
      'tags': current.tags,
      'steps': current.steps.map((s) => s.toJson()).toList(),
    };
    return await _request<TaskResponse>(
      'POST',
      '/hippocampus/api/tasks',
      body: body,
      parser: (data) => TaskResponse.fromJson(data),
    );
  }

  // ============ Memory APIs ============

  /// 列出记忆 —— `GET /api/memory?tenantId=&dimension=&limit=`
  /// （dimension 请求侧**小写**：海马体只认 user/agent/session/resources）。
  Future<List<MemoryResponse>> listMemories({
    String? tenantId,
    String? dimension,
    int limit = 200,
  }) async {
    final tenant = tenantId ?? _tenantId;
    final query = <String, String>{
      'tenantId': tenant,
      if (dimension != null) 'dimension': dimension.toLowerCase(),
      'limit': '$limit',
    };
    final path =
        '/hippocampus/api/memory?${Uri(queryParameters: query).query}';
    final data = await _request<List<dynamic>>('GET', path);
    return data
        .map((m) => MemoryResponse.fromJson(m as Map<String, dynamic>))
        .toList();
  }

  /// 搜索记忆 —— `POST /api/search`（**不是** `GET /api/memory/search`）。
  ///
  /// ⚠️ 海马体**没有** `GET /api/memory/search` 这条路由（路由表里搜索是
  /// `POST /api/search`）⇒ 以前这里打的那条路必然 404。
  ///
  /// 响应形状是 `[{memory: {...}, score, source}]` —— 记忆本体在 `memory`
  /// 里，`score` 在**外层**（桌面端 `lib/hippocampusClient.ts` 的
  /// `searchMemories` 是同一套形状）。
  ///
  /// ⚠️⚠️ **`minScore` 必须显式给 0.0**（2026-11-17 修）——
  /// 海马体的 `/api/search` 在**没给**这一格时用 **`0.3`**（服务端默认）
  /// ⇒ ⇒ 而「空查询」（或很弱的查询）的得分**本来就低于 0.3** ⇒ ⇒
  /// ⇒ **结果被整条滤掉** ⇒ ⇒ 界面上「一条记忆都没有」⇒ ⇒
  /// ⇒ **失败长得像成功**（明明有记忆，页面上是空的）。
  /// ⇒ ⇒ 端脑那条记忆叶区也是显式给 `0.0` 的（同一口径）。
  Future<List<MemoryResponse>> searchMemory(
    String query, {
    int limit = 20,
    String? tenantId,
    double minScore = 0.0,
  }) async {
    final tenant = tenantId ?? _tenantId;
    final data = await _request<List<dynamic>>(
      'POST',
      '/hippocampus/api/search',
      body: {
        'query': query,
        'limit': limit,
        // ⇒ ⇒ **不许**让服务端那个 0.3 的默认把结果滤掉。
        'minScore': minScore,
        'tenantId': tenant,
      },
    );
    return data.map((r) {
      final raw = r as Map<String, dynamic>;
      final memory =
          (raw['memory'] as Map<String, dynamic>?) ?? const <String, dynamic>{};
      return MemoryResponse.fromJson(memory).copyWith(
        score: (raw['score'] as num?)?.toDouble(),
      );
    }).toList();
  }

  /// 添加记忆
  Future<void> addMemory(AddMemoryRequest request) async {
    await _request('POST', '/hippocampus/api/memory', body: request.toJson());
  }

  /// 删除一条记忆 —— `DELETE /api/memory/{id}`（2026-11-23 补上）。
  ///
  /// ⚠️ **为什么手机端以前没有这一条**：桌面端早就有删除按钮
  /// （`MemoryPage.tsx`）⇒ ⇒ **手机上没有** ⇒ ⇒ 两端不对等 ⇒ ⇒ 用户在
  /// 手机上只能看着一条记忆**删不掉** ⇒ ⇒ 「界面没有的功能＝没有那件事」
  /// （失败长得像成功）。
  ///
  /// ⚠️ **写门只认 admin token** ⇒ ⇒ `_request` 已经带上（见它上面那句
  /// 注释）⇒ ⇒ 这里**不许**自己另拼一套头。
  ///
  /// ⚠️ **服务端现在连图节点一起删**（2026-11-23：以前只删记忆行 ⇒ ⇒ 用户
  /// 在「本体图谱」那一格**仍然看得见**那条"已经删掉"的记忆 ⇒ ⇒ 删除在
  /// 用户看得见的那一面没生效）⇒ ⇒ 回执里的 `graph_nodes_removed` 说清连
  /// 着删了几枚。
  Future<int> deleteMemory(String id) async {
    final data = await _request<Map<String, dynamic>>(
      'DELETE',
      '/hippocampus/api/memory/${Uri.encodeComponent(id)}',
    );
    return (data['graph_nodes_removed'] as num?)?.toInt() ?? 0;
  }

  /// 复制一条记忆到另一个租户 —— `POST /api/memory`。
  ///
  /// ⚠️ 海马体**没有按 uri 的 upsert** —— `POST /api/memory` 永远**追加
  /// 新行**（`hippocampus-server/src/handlers.rs` 的 `add_memory`），
  /// 而 `PUT /api/memory/{id}` **不能改 tenant**（只能改 content/dimension）
  /// ⇒ 换桶只能「复制」。
  Future<MemoryResponse> copyMemory({
    required String uri,
    required String content,
    required String dimension,
    String? sessionId,
    required String tenantId,
  }) async {
    final data = await _request<Map<String, dynamic>>(
      'POST',
      '/hippocampus/api/memory',
      body: {
        'uri': uri,
        'content': content,
        'dimension': dimension.toLowerCase(),
        'sessionId': ?sessionId,
        'tenantId': tenantId,
      },
    );
    return MemoryResponse.fromJson(data);
  }

  // ============ Conversation APIs ============

  // ⚠️ **人格（soul）那一族已从这里摘掉**（2026-12-03 路由归属那一刀）——
  //    这一族原来住在**前额叶仓**（`/api/soul/*`）⇒ ⇒ 端脑**压根没有**那条
  //    路由 ⇒ ⇒ 手机这一跳**必然 404** ⇒ ⇒ 失败长得像成功。
  //    ⇒ ⇒ 现在端脑挂载（`/api/telencephalon/soul/*`）⇒ ⇒ 客户端走**端脑
  //    方言**（见 `telencephalon/telencephalon_client.dart` 的那一族）。
  //    ⇒ ⇒ 留在这里的那些方法**只会**再打一次 404 ⇒ ⇒ 摘掉（不是「留着备用」）。

  // ============ Session APIs ============

  Future<SessionResponse> createSession({String? name}) async {
    final data = await _request<Map<String, dynamic>>(
      'POST',
      '/hippocampus/api/sessions',
      body: {'name': name},
      parser: (data) => data,
    );
    return SessionResponse.fromJson(data);
  }

  Future<List<String>> listSessions() async {
    final data = await _request<List<dynamic>>(
      'GET',
      '/hippocampus/api/sessions',
    );
    return data.map((s) => s.toString()).toList();
  }

  Stream<String> chatCompletionsStream({
    String? model,
    required List<Map<String, dynamic>> messages,
    bool useTools = false,
  }) async* {
    final uri = _u('/api/chat/completions');
    final requestHeaders = {'Content-Type': 'application/json'};

    final client = http.Client();
    try {
      final body = <String, dynamic>{
        'model': ?model,
        'messages': messages,
        'stream': true,
        'use_tools': useTools,
      };

      final request = http.Request('POST', uri);
      request.headers.addAll(requestHeaders);
      request.body = json.encode(body);

      final response = await client.send(request);

      if (response.statusCode != 200) {
        throw PrefrontalApiException(
          'Chat completions stream error: ${response.statusCode}',
        );
      }

      String buffer = '';
      await for (final bytes in response.stream) {
        buffer += utf8.decode(bytes);
        final lines = buffer.split('\n');
        buffer = lines.removeLast();
        for (final line in lines) {
          if (line.startsWith('data: ')) {
            final data = line.substring(6);
            if (data.isNotEmpty && data != '[DONE]') {
              yield data;
            }
          }
        }
      }
    } finally {
      client.close();
    }
  }

  void dispose() {
    _client.close();
  }

  Future<Map<String, dynamic>> request(
    String method,
    String path, {
    Map<String, dynamic>? body,
  }) async {
    final uri = _u(path);
    final requestHeaders = {'Content-Type': 'application/json'};

    http.Response response;

    switch (method.toUpperCase()) {
      case 'GET':
        response = await _client.get(uri, headers: requestHeaders);
        break;
      case 'POST':
        response = await _client.post(
          uri,
          headers: requestHeaders,
          body: body != null ? json.encode(body) : null,
        );
        break;
      case 'PUT':
        response = await _client.put(
          uri,
          headers: requestHeaders,
          body: body != null ? json.encode(body) : null,
        );
        break;
      case 'DELETE':
        response = await _client.delete(uri, headers: requestHeaders);
        break;
      default:
        throw PrefrontalApiException('Unsupported method: $method');
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      if (response.body.isNotEmpty) {
        return json.decode(response.body);
      }
      return {};
    } else {
      throw PrefrontalApiException(
        'API Error: ${response.statusCode} - ${response.body}',
        // ⚠️ **把证据交出去**（2026-12-02）—— message **逐字不变**
        // ⇒ ⇒ 既有判据仍成立 ⇒ ⇒ 但状态码与全量错误体不再被压成一句话
        // ⇒ ⇒ 界面这才**分得清因**（海马体面那枚字符串族码）。
        status: response.statusCode,
        body: response.body,
      );
    }
  }

  Future<List<dynamic>> requestList(
    String method,
    String path, {
    Map<String, dynamic>? body,
  }) async {
    final uri = _u(path);
    final requestHeaders = {'Content-Type': 'application/json'};

    http.Response response;

    switch (method.toUpperCase()) {
      case 'GET':
        response = await _client.get(uri, headers: requestHeaders);
        break;
      case 'POST':
        response = await _client.post(
          uri,
          headers: requestHeaders,
          body: body != null ? json.encode(body) : null,
        );
        break;
      case 'PUT':
        response = await _client.put(
          uri,
          headers: requestHeaders,
          body: body != null ? json.encode(body) : null,
        );
        break;
      case 'DELETE':
        response = await _client.delete(uri, headers: requestHeaders);
        break;
      default:
        throw PrefrontalApiException('Unsupported method: $method');
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      if (response.body.isNotEmpty) {
        final decoded = json.decode(response.body);
        if (decoded is List) return decoded;
        if (decoded is Map && decoded['data'] is List) return decoded['data'];
      }
      return [];
    } else {
      throw PrefrontalApiException(
        'API Error: ${response.statusCode} - ${response.body}',
        // ⚠️ **把证据交出去**（2026-12-02）—— message **逐字不变**
        // ⇒ ⇒ 既有判据仍成立 ⇒ ⇒ 但状态码与全量错误体不再被压成一句话
        // ⇒ ⇒ 界面这才**分得清因**（海马体面那枚字符串族码）。
        status: response.statusCode,
        body: response.body,
      );
    }
  }
}

// ============ Request/Response Models ============

class AddProviderRequest {
  final String type;
  final String apiKey;
  final String? baseUrl;
  final String? model;

  AddProviderRequest({
    required this.type,
    required this.apiKey,
    this.baseUrl,
    this.model,
  });

  Map<String, dynamic> toJson() => {
    'type': type,
    'api_key': apiKey,
    if (baseUrl != null) 'base_url': baseUrl,
    if (model != null) 'model': model,
  };
}

class UpdateProviderRequest {
  final String? apiKey;
  final String? baseUrl;
  final String? model;
  final bool? enabled;

  UpdateProviderRequest({this.apiKey, this.baseUrl, this.model, this.enabled});

  Map<String, dynamic> toJson() => {
    if (apiKey != null) 'api_key': apiKey,
    if (baseUrl != null) 'base_url': baseUrl,
    if (model != null) 'model': model,
    if (enabled != null) 'enabled': enabled,
  };
}

/// Sub-task (step) of a hippocampus task record.
///
/// The backend serialises `TaskStep` in camelCase (`stepId`, `dependsOn`,
/// `startedAt`, ...), matching the desktop `TaskStep` contract in
/// `shadow-desktop/src/lib/prefrontalClient.ts`.
class TaskStepResponse {
  final String stepId;
  final int order;
  final List<String> dependsOn;
  final String status;
  final DateTime? startedAt;
  final DateTime? completedAt;
  final String? error;
  /// Raw `StepTarget` payload. Kept verbatim so an update round-trip can
  /// hand the server back exactly what it sent — `TaskStep.target` is a
  /// required field on the Rust side.
  final Map<String, dynamic>? target;

  TaskStepResponse({
    required this.stepId,
    this.order = 0,
    this.dependsOn = const [],
    this.status = 'pending',
    this.startedAt,
    this.completedAt,
    this.error,
    this.target,
  });

  factory TaskStepResponse.fromJson(Map<String, dynamic> json) {
    DateTime? parse(String? key) {
      final raw = json[key];
      if (raw == null) return null;
      return DateTime.tryParse(raw.toString());
    }

    final rawTarget = json['target'];
    return TaskStepResponse(
      stepId: (json['stepId'] ?? json['step_id'] ?? '').toString(),
      order: (json['order'] as num?)?.toInt() ?? 0,
      dependsOn: (json['dependsOn'] ?? json['depends_on']) is List
          ? ((json['dependsOn'] ?? json['depends_on']) as List)
              .map((e) => e.toString())
              .toList()
          : const <String>[],
      status: (json['status'] ?? 'pending').toString(),
      startedAt: parse('startedAt') ?? parse('started_at'),
      completedAt: parse('completedAt') ?? parse('completed_at'),
      error: json['error'] as String?,
      target: rawTarget is Map<String, dynamic>
          ? Map<String, dynamic>.from(rawTarget)
          : null,
    );
  }

  /// Wire representation — mirrors the Rust `TaskStep` serde
  /// (`rename_all = "camelCase"`).
  Map<String, dynamic> toJson() => {
        'stepId': stepId,
        'order': order,
        'dependsOn': dependsOn,
        'status': status,
        'startedAt': startedAt?.toIso8601String(),
        'completedAt': completedAt?.toIso8601String(),
        'error': error,
        if (target != null) 'target': target,
      };
}

/// 任务的展示标题。
///
/// `TaskRecord` 没有 title 列，所以正常情况下标题写在 `payload.title`
/// （客户端创建任务时放进去的那份）。旧数据可能直接带 `title` 字段，
/// 两种都读。
String taskTitleOf(Map<String, dynamic> json) {
  final direct = json['title'];
  if (direct != null && direct.toString().trim().isNotEmpty) {
    return direct.toString();
  }
  final payload = json['payload'];
  if (payload is Map) {
    final nested = payload['title'];
    if (nested != null && nested.toString().trim().isNotEmpty) {
      return nested.toString();
    }
  }
  return '';
}

/// A task record as returned by the hippocampus task API.
///
/// Field names follow `hippocampus-core/src/task.rs::TaskRecord`, which
/// carries `#[serde(rename_all = "camelCase")]` — so the wire format is
/// `taskId` / `receivedAt` / `targetAgent`. The snake_case spelling is
/// accepted as a fallback so the client keeps working if that attribute
/// is ever dropped.
///
/// `title` / `description` / `priority` are presentation-only — the
/// hippocampus `TaskRecord` has no such columns, so an upsert drops them
/// and the list API never returns them. Same caveat as the desktop client.
class TaskResponse {
  final String id;
  final String title;
  final String status;
  final String? priority;
  final String? description;
  final String? source;
  final String? targetAgent;
  final List<String> tags;
  final List<TaskStepResponse> steps;
  final DateTime createdAt;
  final DateTime? completedAt;

  TaskResponse({
    required this.id,
    required this.title,
    required this.status,
    this.priority,
    this.description,
    this.source,
    this.targetAgent,
    this.tags = const [],
    this.steps = const [],
    required this.createdAt,
    this.completedAt,
  });

  factory TaskResponse.fromJson(Map<String, dynamic> json) {
    final rawSteps = json['steps'];
    DateTime? parseDate(String camel, String snake) {
      final raw = json[camel] ?? json[snake];
      if (raw == null) return null;
      return DateTime.tryParse(raw.toString());
    }

    return TaskResponse(
      id: (json['taskId'] ?? json['task_id'] ?? json['id'] ?? '').toString(),
      title: taskTitleOf(json),
      status: (json['status'] ?? 'pending').toString(),
      priority: json['priority'] as String?,
      description: json['description'] as String?,
      source: json['source'] as String?,
      targetAgent:
          (json['targetAgent'] ?? json['target_agent'])?.toString(),
      tags: json['tags'] is List
          ? (json['tags'] as List).map((e) => e.toString()).toList()
          : const <String>[],
      steps: rawSteps is List
          ? rawSteps
              .whereType<Map<String, dynamic>>()
              .map(TaskStepResponse.fromJson)
              .toList()
          : const <TaskStepResponse>[],
      createdAt: parseDate('receivedAt', 'received_at') ??
          parseDate('createdAt', 'created_at') ??
          DateTime.now(),
      completedAt: parseDate('completedAt', 'completed_at'),
    );
  }
}

/// 创建 hippocampus 任务。
///
/// `UpsertTaskRequest`（hippocampus-server/src/handlers.rs）的
/// `taskId` / `targetAgent` 是必填字段，缺任意一个后端都会返回 400。
/// `title` / `priority` 在 `TaskRecord` 里没有对应列，upsert 会丢弃它们
/// —— 因此改放进 `payload`：`payload` 是后端真实持久化的 JSON 列，
/// 列表接口再从 `payload.title` 把标题读回来。
class CreateTaskRequest {
  final String title;
  final String? priority;
  final String? taskId;
  final String? targetAgent;
  final String? status;
  final Map<String, dynamic>? payload;

  CreateTaskRequest({
    required this.title,
    this.priority,
    this.taskId,
    this.targetAgent,
    this.status,
    this.payload,
  });

  Map<String, dynamic> toJson() => {
    if (taskId != null) 'taskId': taskId,
    if (targetAgent != null) 'targetAgent': targetAgent,
    if (status != null) 'status': status,
    'source': 'local',
    if (payload != null) 'payload': payload,
    // 仅前端字段：后端没有这些列，serde 默认忽略未知字段。
    'title': title,
    if (priority != null) 'priority': priority,
  };
}

class MemoryResponse {
  final String id;
  final String uri;
  final String content;

  /// 海马体的 dimension 响应侧是**枚举全名**（`User` / `Agent` / `Session`
  /// / `Resources`），请求侧才是小写。
  final String dimension;
  final DateTime createdAt;
  final double? score;

  /// **这一行带不带向量** —— 热层与冷层的**判据**。
  ///
  /// ⚠️ **为什么这一个字段就能分两层**（2026-11-25 源码级读数）：
  /// 冷层 `memory.lance` 的 `embedding` 列是**非空**的（schema 规定）
  /// ⇒ ⇒ 冷层的行**必有**向量；而热层 `hot.lance` **根本没有这一列**
  /// ⇒ ⇒ 热层的行**没有**向量 ⇒ ⇒ 「有没有向量」＝「还在不在热层」。
  ///
  /// ⇒ ⇒ `false` ＝ **热层**（刚写入、还没进向量空间）；
  /// `true` ＝ **冷层**（已进向量空间，能被「按意思找」查到）。
  final bool hasVector;

  MemoryResponse({
    required this.id,
    required this.content,
    required this.createdAt,
    this.uri = '',
    this.dimension = 'Agent',
    this.score,
    this.hasVector = false,
  });

  MemoryResponse copyWith({
    String? id,
    String? uri,
    String? content,
    String? dimension,
    DateTime? createdAt,
    double? score,
  }) {
    return MemoryResponse(
      id: id ?? this.id,
      uri: uri ?? this.uri,
      content: content ?? this.content,
      dimension: dimension ?? this.dimension,
      createdAt: createdAt ?? this.createdAt,
      score: score ?? this.score,
    );
  }

  factory MemoryResponse.fromJson(Map<String, dynamic> json) {
    return MemoryResponse(
      id: json['id'] ?? '',
      uri: json['uri'] ?? '',
      content: json['content'] ?? '',
      dimension: json['dimension'] ?? 'Agent',
      createdAt: DateTime.parse(
        json['created_at'] ?? DateTime.now().toIso8601String(),
      ),
      score: json['score']?.toDouble(),
      // ⚠️ **热／冷的判据**（见字段注释）—— 只有真向量才算冷层。
      hasVector: json['embedding'] != null,
    );
  }
}

class AddMemoryRequest {
  final String content;
  final Map<String, String>? metadata;

  /// 海马体要求 uri 与 dimension（dimension 请求侧**小写**）。不给的话
  /// 服务端直接 400 —— 所以这两个是必填的。
  final String uri;
  final String dimension;

  /// 租户 —— 不给就落进服务端默认的 `"default"` 桶。
  final String? tenantId;
  final String? sessionId;

  AddMemoryRequest({
    required this.content,
    this.metadata,
    this.uri = 'memory://mobile',
    this.dimension = 'Agent',
    this.tenantId,
    this.sessionId,
  });

  Map<String, dynamic> toJson() => {
    'uri': uri,
    'content': content,
    'dimension': dimension.toLowerCase(),
    if (sessionId != null) 'sessionId': sessionId,
    if (tenantId != null) 'tenantId': tenantId,
    if (metadata != null) 'metadata': metadata,
  };
}

class ConversationResponse {
  final String id;
  final String title;
  final DateTime createdAt;
  final DateTime updatedAt;
  final int messageCount;

  ConversationResponse({
    required this.id,
    required this.title,
    required this.createdAt,
    required this.updatedAt,
    required this.messageCount,
  });

  factory ConversationResponse.fromJson(Map<String, dynamic> json) {
    return ConversationResponse(
      id: json['id'] ?? '',
      title: json['title'] ?? currentL10n().conversationNewSession,
      createdAt: DateTime.parse(
        json['created_at'] ?? DateTime.now().toIso8601String(),
      ),
      updatedAt: DateTime.parse(
        json['updated_at'] ?? DateTime.now().toIso8601String(),
      ),
      messageCount: json['message_count'] ?? 0,
    );
  }
}

class MessageResponse {
  final String id;
  final String role;
  final String content;
  final DateTime createdAt;

  MessageResponse({
    required this.id,
    required this.role,
    required this.content,
    required this.createdAt,
  });

  factory MessageResponse.fromJson(Map<String, dynamic> json) {
    return MessageResponse(
      id: json['id'] ?? '',
      role: json['role'] ?? 'user',
      content: json['content'] ?? '',
      createdAt: DateTime.parse(
        json['created_at'] ?? DateTime.now().toIso8601String(),
      ),
    );
  }
}

class AddMCPServerRequest {
  final String name;
  final String command;
  final List<String> args;
  final Map<String, String> env;

  AddMCPServerRequest({
    required this.name,
    required this.command,
    required this.args,
    required this.env,
  });

  Map<String, dynamic> toJson() => {
    'name': name,
    'command': command,
    'args': args,
    'env': env,
  };
}

/// ⚠️ **人格（soul）那两个模型搬走了**（2026-12-03）—— 它们跟着端脑方言
///    一起搬进 `telencephalon/telencephalon_client.dart`（那里是它们**唯一**
///    的用法）⇒ ⇒ 这里**不留副本**（副本＝两份实现 ⇒ ⇒ 漂了没人知道）。

class PrefrontalApiException implements Exception {
  final String message;

  /// ⚠️ **状态码** —— 界面分因的第一手证据（401＝没门闩、404＝没这条面、503＝没配）。
  final int? status;

  /// ⚠️ **全量错误体** —— 族码**由它派生**（不许从文案里猜）。
  final String? body;

  /// **码由 body 派生** ⇒ ⇒ 调用点只管把证据交出去，不重复解析。
  ///
  /// ⚠️ **解不出就是解不出**（`null`）⇒ ⇒ 「没有机器码」与「机器码是空串」
  ///    是**两件事** ⇒ ⇒ **不许编**一枚。
  late final String? code = parseHippocampusErrorCode(body ?? '');

  /// 端脑那枚**数字码**（并列字段，2026-12-03）—— 这一跳打的是**端脑**
  /// （`memoryBaseUrl`）⇒ ⇒ 端脑自己回的错是
  /// `{"error":{"code":4040,…}}` ⇒ ⇒ **数字码**（端脑自己的码空间）。
  ///
  /// ⚠️ **与 [code] 是两个码空间** —— [code] 是**海马体面**那枚**字符串**族码
  ///    ⇒ ⇒ 两个字段**各管一面** ⇒ ⇒ **不许互相冒充**（把端脑的数字码塞进
  ///    [code] ⇒ ⇒ 「没配」会被说成「没有」⇒ ⇒ 界面说错因）。
  ///
  /// ⚠️ 解不出 ⇒ ⇒ `null`（**不编码**）⇒ ⇒ 「没有机器码」与「机器码是 0」
  ///    是**两件事**（端脑的码从 4000 起）。
  late final int? numericCode = parseTelencephalonErrorCode(body ?? '');

  PrefrontalApiException(this.message, {this.status, this.body});

  @override
  String toString() => 'PrefrontalApiException: $message';
}

/// 这枚异常**能取到的族** —— 两个码空间**各管一面**。
///
/// ⚠️ **守卫只有一处**（在「码 ⇒ 族」那一层）—— 这里只**选**该用哪一枚码
///    ⇒ ⇒ **不重复实现**归类（改一边、另一边还在 ⇒ ⇒ 尺子失灵）。
///
/// ⚠️ **面自己的码空间优先** —— 海马体面回了字符串族码 ⇒ ⇒ 就是它说了算
///    ⇒ ⇒ 端脑那枚数字码**不冒充**它。
FailureKind? prefrontalFailureKindOf(Object e) {
  if (e is PrefrontalApiException) {
    return hippocampusFailureKind(e.code) ??
        telencephalonFailureKind(e.numericCode);
  }
  if (e is TelencephalonException) {
    return telencephalonFailureKind(e.code);
  }
  return null;
}

class SessionResponse {
  final String id;
  final String? name;
  final DateTime createdAt;

  SessionResponse({required this.id, this.name, required this.createdAt});

  factory SessionResponse.fromJson(Map<String, dynamic> json) {
    return SessionResponse(
      id: json['id'] ?? '',
      name: json['name'],
      createdAt: DateTime.parse(
        json['created_at'] ?? DateTime.now().toIso8601String(),
      ),
    );
  }
}

class ProcessResponse {
  final String response;
  final List<String>? toolCalls;

  ProcessResponse({required this.response, this.toolCalls});

  factory ProcessResponse.fromJson(Map<String, dynamic> json) {
    return ProcessResponse(
      response: json['response'] ?? '',
      toolCalls: json['tool_calls'] != null
          ? List<String>.from(json['tool_calls'])
          : null,
    );
  }
}

// ============ Hub State (for Management Hub) ============

/// Hub state holding counts for all management categories
class HubState {
  final int providerCount;
  final int skillCount;
  final int agentCount;
  final int mcpServerCount;
  final int flowCount;

  /// **已下载的本地模型数**（neuron 目录里盘上真有的那些 —— `isOnDisk`）。
  ///
  /// ⚠️ 2026-12-04「本地模型页重做」刀：模型卡改叫「本地模型」之后，
  /// 副标题从静态标签换成一个**真数** —— 与兄弟卡（供应商 N 个可用）
  /// 同一口径。
  final int localModelCount;

  // ⚠️ **memoryCount／memoryError 已摘**（2026-11-28）—— 能力页的「记忆」卡
  // 退场（底 tab「记忆」那一面本来就有全部三块 ⇒ 同一件事不需要两个入口）
  // ⇒ ⇒ 这一格的计数**没人消费** ⇒ 连带把 loadAllCounts 里那次
  // `searchMemory('')`（**真海马体调用**）一起摘掉 —— 刷新一次就发一次
  // 没人看的请求，是死功。
  final bool isLoading;
  final String? error;

  /// 流程计数**读不到**的原因 —— 注意它**不是**「流程数是 0」。
  ///
  /// ⚠️ **「读不到」不等于「0 条」** —— 端脑没起来、地址指着没人听的端口、
  /// 钥匙不对，三种情况都会让这个数取不到。把它说成 0 就是**失败长得像
  /// 成功**（用户会以为「我一条流程都没有」）。非空 ⇒ UI 显示「未知」，
  /// 不显示一个看起来很像真的数字。
  final String? flowError;

  /// 其余几项计数**各自**读不到的原因（语义同 [flowError]）。
  ///
  /// ⚠️ **逐项**记，不是「一个 error 管全部」—— 一张卡读不到**不能**把别的卡
  /// 的数也拖成未知（以前是一个 `Future.wait` ⇒ 一条 404 拖垮五张卡）。
  final String? providerError;
  final String? skillError;
  final String? agentError;
  final String? mcpError;
  final String? localModelError;

  const HubState({
    this.providerCount = 0,
    this.skillCount = 0,
    this.agentCount = 0,
    this.mcpServerCount = 0,
    this.flowCount = 0,
    this.localModelCount = 0,
    this.isLoading = false,
    this.error,
    this.flowError,
    this.providerError,
    this.skillError,
    this.agentError,
    this.mcpError,
    this.localModelError,
  });

  HubState copyWith({
    int? providerCount,
    int? skillCount,
    int? agentCount,
    int? mcpServerCount,
    int? flowCount,
    int? localModelCount,
    bool? isLoading,
    String? error,
    String? flowError,
    String? providerError,
    String? skillError,
    String? agentError,
    String? mcpError,
    String? localModelError,
  }) {
    return HubState(
      providerCount: providerCount ?? this.providerCount,
      skillCount: skillCount ?? this.skillCount,
      agentCount: agentCount ?? this.agentCount,
      mcpServerCount: mcpServerCount ?? this.mcpServerCount,
      flowCount: flowCount ?? this.flowCount,
      localModelCount: localModelCount ?? this.localModelCount,
      isLoading: isLoading ?? this.isLoading,
      error: error,
      flowError: flowError,
      providerError: providerError,
      skillError: skillError,
      agentError: agentError,
      mcpError: mcpError,
      localModelError: localModelError,
    );
  }
}

/// 一个计数 ＋ 它**读不到的原因**。
///
/// ⚠️ [error] 非空 ⇒ 这个数**未定义**（不是 0）⇒ ⇒ 界面显示「未知」。
class _Count {
  final int value;
  final String? error;

  const _Count(this.value, this.error);
}

/// Hub notifier that fetches counts from Prefrontal API
class HubNotifier extends StateNotifier<HubState> {
  // ⚠️ **不再持有 PrefrontalClient**（2026-11-28）—— 唯一的用处是给「记忆」卡
  // 数文档（`searchMemory('')`），那一卡退场 ⇒ 字段跟着退场（留着＝死功 ＋
  // 「构造就得起一个真 client」的负担）。
  //
  /// 流程走端脑（telencephalon）—— 它是端脑面才有的能力。
  final TelencephalonClient _telencephalonClient;

  HubNotifier({TelencephalonClient? telencephalonClient})
    : _telencephalonClient = telencephalonClient ?? TelencephalonClient(),
      super(const HubState()) {
    loadAllCounts();
  }

  /// 取一个计数 —— 取不到就**把原因记下来**，绝不用 0 冒充。
  ///
  /// ⚠️ 「读不到」≠「0 条」：端脑没起来 / 地址指着没人听的端口 / 钥匙不对，
  /// 三种情况都会让这个数取不到 ⇒ ⇒ 把它说成 0 就是**失败长得像成功**。
  Future<_Count> _count(Future<int> Function() f) async {
    try {
      return _Count(await f(), null);
    } catch (e) {
      return _Count(0, e.toString());
    }
  }

  Future<void> loadAllCounts() async {
    state = state.copyWith(isLoading: true, error: null);

    // ⚠️ **逐项**取、**逐项**记错 —— 以前是一个
    // `Future.wait([...])` ⇒ ⇒ 其中任何一条失败，整个 wait 抛掉 ⇒ ⇒
    // **五张卡的数一个都拿不到** ⇒ ⇒ 管理中枢**整体是哑的**。
    //
    // ⚠️ 而那几条里有**几条**是**旧方言**（端脑**没有**这些路由 ⇒ 一律 404）：
    // `/api/providers`、`/api/skills`、`/api/agents`、`/api/mcp/servers`。
    //
    // 现在：端脑面取（`/models/providers`、`/shadow/v1/agents`、
    // `/api/telencephalon/mcp/servers`）⇒ ⇒ 读不到的那**一项**显示「未知」，
    // 其余照常显示。
    // ⚠️ **记忆计数那条已摘**（2026-11-28）—— 「记忆」卡退场 ⇒ 没人消费这个数
    // ⇒ 每次刷新都发一次 `searchMemory('')`（真海马体调用）是死功。
    final results = await Future.wait([
      _count(() async => (await _telencephalonClient.listProviders()).length),
      _count(() async => (await _telencephalonClient.listAgents()).agents.length),
      _count(() async => (await _telencephalonClient.listMcpServers()).length),
      _count(() async => (await _telencephalonClient.listFlows()).length),
      // ⚠️ **已下载的本地模型数**（2026-12-04）—— neuron 目录里盘上真有
      // 的那些（`isOnDisk` 连「零字节＋零文件」的空目录都不认）。
      _count(() async =>
          (await _telencephalonClient.neuronCatalog())
              .where((e) => e.isOnDisk)
              .length),
    ]);
    final providers = results[0];
    final agents = results[1];
    final mcpServers = results[2];
    final flows = results[3];
    final localModels = results[4];

    // ⚠️ 技能数**未定义**（不是 0）：端脑**没有**「技能登记表」这张面 ——
    // `skills` 只是叶区上的**标签**（`GET /shadow/v1/agents` 里每个叶区带一串）
    // ⇒ ⇒ 「有多少个技能」这个问题在端脑那边**没有答案** ⇒ ⇒ 显示「未知」。
    const skills = _Count(0, '端脑没有「技能登记表」这张面（skills 只是叶区上的标签）');

    state = state.copyWith(
      providerCount: providers.value,
      skillCount: skills.value,
      agentCount: agents.value,
      mcpServerCount: mcpServers.value,
      flowCount: flows.value,
      localModelCount: localModels.value,
      isLoading: false,
      providerError: providers.error,
      skillError: skills.error,
      agentError: agents.error,
      mcpError: mcpServers.error,
      flowError: flows.error,
      localModelError: localModels.error,
    );
  }
}

// ============ Provider ============

/// **共享**的那个 prefrontal client —— 端脑地址跟着用户配置走，但**实例
/// 不换**。
///
/// ⚠️ 为什么不每次 `Provider` 重建一个新实例：实例上有**租户**
/// （`setTenantId` 设的，由端脑报出的身份决定）⇒ 重建 ⇒ 租户被重置回
/// `default` ⇒ 记忆页读到**另一个桶** ⇒ **失败长得像成功**。
///
/// ⇒ 所以：地址用 `setBaseUrl` 改，实例一直留着。
final sharedPrefrontalClient = PrefrontalClient();

final prefrontalClientProvider = Provider<PrefrontalClient>((ref) {
  // ⚠️ 记忆/任务/人格这些面打的是**带海马体的那台端脑** ——
  // ⚠️ **2026-12-09 订正**：原文写「嵌入式端脑**不带**海马体」⇒ ⇒ **已作废**
  // （**已作废**：它说 `/hippocampus/*` 直接 404、跟着端脑面走只会打到一台「没有海马体」
  // 的端脑）⇒ ⇒ 发行默认档 `mobile-memory` 带海马体 ⇒ ⇒ 本机
  // 那张面挂着 ⇒ ⇒ 今天缺的是**钥匙**（读门：影子锁 ∪ admin token；写门：只认
  // admin token），地址由配置决定。
  //
  // ⇒ 地址规则（`telencephalonProvider`）：**配了** ⇒ 记忆面跟配置那台；
  // **没配** ⇒ 记忆面跟**本机内嵌那台**（它带海马体）。⚠️ 不是 client 实际
  // 在用的那个：内嵌大脑启动时会把 client 指向本机端口
  // （`_pointClientsAtAgentSurface`），但**它改的是 client、不是 state**。
  //
  // ⇒ 终态：「**端脑面 = 本机内嵌那台**」＋「**记忆面 = 配的那台，没配就本机那台**」
  // —— 两张面**不必**是不同端脑了（只有多设备共享同一份记忆时才需要分开）。
  //
  // ⚠️⚠️ **这条注释在 2026-11-17 作废** —— 海马体那张面**现在在门后面**。
  // 旧说法（2026-10-31）：「`/hippocampus` 是 `build_full_app` 里**外层**
  // `nest` 的 ⇒ 与端脑 router **并列** merge ⇒ ⇒ 门（当时挂在 `shadow::router_with_store`
  // **内部**）管不到它 ⇒ ⇒ 不需要钥匙」。
  // ⇒ ⇒ **今非昔比**：端脑的门型表（`telencephalon/src/api/door_policy.txt`）
  // 有一条 `/hippocampus/*  *  auto` ⇒ ⇒ 读落**读门**（shadow key ∪ admin
  // token）、写落**写门**（admin token）⇒ ⇒ **要钥匙**。
  // ⚠️ 而**内嵌端脑的 shadow key 一定非空**（宿主 `ensure_secret` 生成
  // `<filesDir>/shadow.key` 并递进端脑）⇒ ⇒ **不带钥匙 ⇒ 401** ⇒ ⇒
  // 「本机海马体建好了、路由挂上了、客户端却被门挡在外面」⇒ ⇒ 记忆页
  // 还是「读不到」（失败长得像成功）。
  // ⇒ ⇒ 所以下面要**把内嵌端脑那把门闩递给记忆面**。
  //
  // ⚠️ 别和 `hippocampus_public::router` 混：那是**另一组**路由
  // （`/api/telencephalon/hippocampus/*`），跟本 client 打的
  // `/hippocampus/api/*` **不是同一条面**。
  //
  // ⚠️ 实例必须**共享**（不每次重建）：重建会把租户重置回 `default`
  // ⇒ 记忆页读到**另一个桶** ⇒ 失败长得像成功。
  // ⚠️ **记忆面打哪台**（2026-11-17）—— 不再直接读 `connection.baseUrl`：
  // 那个是「用户配的」⇒ ⇒ 移动端**没有任何 UI 能改它** ⇒ ⇒ 恒为**未配置**
  // （**不再是任何固定端口** —— 桌面端那张面的端口运行时才知道）
  // ⇒ ⇒ **手机上永远没人监听**（内嵌端脑用随机端口）⇒ ⇒ 记忆页必败。
  // ⇒ ⇒ 改读 `memoryBaseUrl`：配置了远端 ⇒ 指远端；没配 ⇒ 指**本机
  // 内嵌端脑**（`mobile-memory` 档下它**带海马体** ⇒ 本机记忆在它那儿）。
  final baseUrl = ref.watch(
    telencephalonProvider.select((s) => s.memoryBaseUrl),
  );
  if (sharedPrefrontalClient.baseUrl != baseUrl) {
    sharedPrefrontalClient.setBaseUrl(baseUrl);
  }
  // ⚠️ **门闩跟着地址一起给**（2026-11-17）—— `/hippocampus/*` 是 `auto` 门
  // ⇒ ⇒ 读面要 shadow key ⇒ ⇒ 记忆面不带 ⇒ 401。
  //
  // ⚠️ **哪一把**：地址指**本机内嵌端脑** ⇒ 用**内嵌那把**（宿主生成）；
  // 地址指**远端端脑** ⇒ 用**远端自己那把**（用户配的）⇒ ⇒ 两者不能混。
  // ⇒ ⇒ 这里取「配置里那把」，内嵌那把由 `_pointClientsAtAgentSurface`
  // 在接管时递进来（它知道地址换了）。
  final shadowKey = ref.watch(
    telencephalonProvider.select((s) => s.memoryShadowKey),
  );
  sharedPrefrontalClient.setShadowKey(shadowKey);
  // ⚠️ admin token 也跟着（写门只认它 ⇒ ⇒ 写操作要它）—— 与桌面对齐
  // （`readDoorHeaders` 带的是**两组**）。
  // ⚠️ 取 `memoryAdminToken`：**接管期间**它是**内嵌端脑那把**（本机海马体
  // 的写门认它）⇒ ⇒ 没接管时是**配置里那把**（远端自己的）。
  final adminToken = ref.watch(
    telencephalonProvider.select((s) => s.memoryAdminToken),
  );
  sharedPrefrontalClient.setAdminToken(adminToken);
  return sharedPrefrontalClient;
});

/// Provider for management hub state
final hubNotifierProvider = StateNotifierProvider<HubNotifier, HubState>((ref) {
  // ⚠️ 流程计数走的是**端脑面** ⇒ 必须用**共享那个**端脑 client。
  //
  // 自己 new 一个会同时坏两处：
  // ① **没带 `X-Shadow-Key`** ⇒ 端脑面上锁之后这里直接 401；
  // ② **地址指着外部端脑**（**没配时就是「未配置」，不再是任何固定端口**）
  //    ⇒ 手机上根本没人在监听那个地址（嵌入式端脑跑在 App 进程内、端口
  //    每次启动都变；桌面端那张面的端口也是运行时才分配的）。
  //
  // 两个毛病叠在一起 ⇒ 流程数**恒为 0**，而 0 又被 `catch` 吞掉 ⇒
  // 「0 条流程」看起来像「真的没有流程」—— 失败长得像成功。
  //
  // 共享那个 client 由 `EncephalonMobileNotifier._pointClientsAtAgentSurface()`
  // 负责**先递钥匙、再改地址** ⇒ 嵌入式端脑起来之后它就是对的，
  // 而且端脑面整体上锁之后这条请求**依然通**（它带着钥匙）。
  return HubNotifier(
    telencephalonClient: ref.watch(telencephalonClientProvider),
  );
});
