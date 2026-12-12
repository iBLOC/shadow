import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../services/telencephalon/telencephalon_client.dart';
import 'telencephalon_provider.dart';

/// 清单里的**一条**工具（端脑那张面的形状，逐字照抄）。
///
/// ⚠️ **端脑是唯一真相源**（ADK 2.0 的 B4）⇒ ⇒ 客户端**不许**自己数
/// ⇒ ⇒ 数出来的那份与盘上那份会漂 ⇒ ⇒ 界面说「3 个工具」而盘上是 5 个
/// ⇒ ⇒ **失败长得像成功**。
class ToolCatalogEntry {
  /// 注册表里的**全名**（`web:web_fetch` / `mcp:<服务器名>:<工具名>`）。
  final String name;

  /// **裸名**（`web_fetch`）—— 模型看到的是这一格。
  final String bareName;

  /// 哪个 provider 面（`mcp` / `device` / `wasm`）。
  final String provider;

  /// **来源**：MCP 服务器名，或内置浏览器工具那一族的命名空间（`web`）。
  final String? source;

  /// 是不是**内置浏览器工具**那一族。
  final bool webBuiltin;

  /// 只能人手触发（模型看不见）。
  final bool userOnly;

  /// **模型看得见**（默认策略门放行）。
  final bool exposed;

  const ToolCatalogEntry({
    required this.name,
    required this.bareName,
    required this.provider,
    this.source,
    this.webBuiltin = false,
    this.userOnly = false,
    this.exposed = false,
  });

  factory ToolCatalogEntry.fromJson(Map<String, dynamic> j) => ToolCatalogEntry(
    name: j['name'] as String? ?? '',
    bareName: j['bare_name'] as String? ?? '',
    provider: j['provider'] as String? ?? '',
    source: j['source'] as String?,
    webBuiltin: j['web_builtin'] == true,
    userOnly: j['user_only'] == true,
    exposed: j['exposed'] == true,
  );
}

/// 一台 MCP 服务器（端脑 admin 面那份清单的一行）。
class McpServerEntry {
  final String id;
  final String name;

  /// 端脑说的**真相**（不是本地布尔）：`state == 'running'`。
  final bool running;

  const McpServerEntry({
    required this.id,
    required this.name,
    this.running = false,
  });

  factory McpServerEntry.fromJson(Map<String, dynamic> j) => McpServerEntry(
    id: j['id'] as String? ?? '',
    name: j['name'] as String? ?? '',
    running: j['state'] == 'running',
  );
}

/// 「工具」那一格的状态 —— ⚠️ **三态**：读不到 ≠ 0。
class ToolCatalogState {
  /// 端脑给的那份清单。
  final List<ToolCatalogEntry> tools;

  /// MCP 服务器（逐台开关）。
  final List<McpServerEntry> servers;

  final bool isLoading;

  /// **清单读不到**的原因（端脑没起来／钥匙不对／超时…）。
  final String? error;

  /// **服务器清单读不到**的原因。
  final String? serversError;

  /// **开关失败**的原因（不许静默）。
  final String? actionError;

  /// 正在开关的那几台（不许让用户连点）。
  final Set<String> busyServerIds;

  const ToolCatalogState({
    this.tools = const [],
    this.servers = const [],
    this.isLoading = false,
    this.error,
    this.serversError,
    this.actionError,
    this.busyServerIds = const {},
  });

  /// **共有多少工具**（端脑那份清单的长度）。
  int get totalCount => tools.length;

  /// 其中**模型看得见**的几个。
  int get visibleCount => tools.where((t) => t.exposed).length;

  /// **内置浏览器工具**那一族（`web_fetch`／`web_read`…）。
  List<ToolCatalogEntry> get builtinTools =>
      tools.where((t) => t.webBuiltin).toList();

  /// 某台 MCP 服务器带几个工具。
  ///
  /// ⚠️ **按服务器名分组** —— 注册表里的名字是
  /// `mcp:<服务器名>:<工具名>`（端脑那侧拼的）⇒ ⇒ 名字才是那一格。
  int toolCountOf(String serverName) => tools
      .where((t) => !t.webBuiltin && t.source == serverName)
      .length;

  ToolCatalogState copyWith({
    List<ToolCatalogEntry>? tools,
    List<McpServerEntry>? servers,
    bool? isLoading,
    String? error,
    String? serversError,
    String? actionError,
    Set<String>? busyServerIds,
  }) {
    return ToolCatalogState(
      tools: tools ?? this.tools,
      servers: servers ?? this.servers,
      isLoading: isLoading ?? this.isLoading,
      // ⚠️ 这三格**传 null 就是清掉**（不是「保留旧值」）⇒ ⇒
      // 「读不到」与「没读」必须能互相切回来。
      error: error,
      serversError: serversError,
      actionError: actionError,
      busyServerIds: busyServerIds ?? this.busyServerIds,
    );
  }
}

/// 读工具清单 ＋ 读 MCP 服务器 ＋ 开关它们。
class ToolCatalogNotifier extends StateNotifier<ToolCatalogState> {
  final TelencephalonClient _client;

  ToolCatalogNotifier(this._client) : super(const ToolCatalogState()) {
    load();
  }

  /// ⚠️ **两条读各自成败** ⇒ ⇒ 清单读不到**不许**把服务器那一族也拖成
  /// 「读不到」（反过来也一样）⇒ ⇒ 两格分开。
  Future<void> load() async {
    state = state.copyWith(isLoading: true);

    List<ToolCatalogEntry> tools = state.tools;
    String? toolError;
    try {
      final json = await _client.listTools();
      final raw = json['tools'];
      tools = (raw is List)
          ? raw
                .whereType<Map<String, dynamic>>()
                .map(ToolCatalogEntry.fromJson)
                .toList()
          : const <ToolCatalogEntry>[];
    } catch (e) {
      toolError = e.toString();
    }

    List<McpServerEntry> servers = state.servers;
    String? serversError;
    try {
      final raw = await _client.listMcpServers();
      servers = raw
          .whereType<Map<String, dynamic>>()
          .map(McpServerEntry.fromJson)
          .toList();
    } catch (e) {
      serversError = e.toString();
    }

    state = state.copyWith(
      tools: tools,
      servers: servers,
      isLoading: false,
      error: toolError,
      serversError: serversError,
    );
  }

  /// **开关一台 MCP 服务器** ⇒ ⇒ **真的**打端脑 admin 面。
  ///
  /// ⚠️ **停掉 ⇒ ⇒ 它的工具从注册表清单里消失**（端脑 stop 会清空那台的
  /// 工具）⇒ ⇒ 所以卡上的总工具数**真的会少** ⇒ ⇒ 这不是界面自己算的
  /// ⇒ ⇒ 判据能钉「关掉一台 ⇒ 数字真的少」。
  Future<void> toggleServer(String id, bool enabled) async {
    if (id.isEmpty) return;
    state = state.copyWith(
      busyServerIds: {...state.busyServerIds, id},
      actionError: null,
    );
    String? failure;
    try {
      if (enabled) {
        await _client.startMcpServer(id);
      } else {
        await _client.stopMcpServer(id);
      }
    } catch (e) {
      failure = e.toString();
    }
    if (failure == null) {
      // ⚠️ **重读清单** ⇒ ⇒ 数字真的变（不是本地减一）。
      await load();
    }
    final busy = {...state.busyServerIds}..remove(id);
    state = state.copyWith(busyServerIds: busy, actionError: failure);
  }
}

final toolCatalogProvider =
    StateNotifierProvider<ToolCatalogNotifier, ToolCatalogState>((ref) {
      return ToolCatalogNotifier(ref.watch(telencephalonClientProvider));
    });
