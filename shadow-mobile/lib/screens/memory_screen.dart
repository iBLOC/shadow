import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../generated/l10n/app_localizations.dart';
import '../services/prefrontal_client.dart';
import '../services/hippocampus/hippocampus_error_code.dart';
import '../utils/failure_kind.dart';
import '../widgets/brain/memory_rows_panel.dart';
import '../widgets/empty_state.dart';

final memoryNotifierProvider =
    StateNotifierProvider<MemoryNotifier, MemoryState>((ref) {
      return MemoryNotifier(ref.watch(prefrontalClientProvider));
    });

class MemoryState {
  final List<MemoryInfo> memories;
  final bool isLoading;
  final String? error;

  /// ⚠️ **机器码**（2026-12-02）—— 给机器看的那一枚**海马体族码**。
  ///
  /// ⚠️ **并列字段**（不替换 `error`）⇒ ⇒ 既有读法全不受影响 ⇒ ⇒ 零破坏面。
  /// ⚠️ 解不出 ⇒ ⇒ `null`（**不编码**）⇒ ⇒ 「没有机器码」与「机器码是空串」是两件事。
  final String? errorCode;

  final String searchQuery;
  final String? selectedDimension;

  const MemoryState({
    this.memories = const [],
    this.isLoading = false,
    this.error,
    this.errorCode,
    this.searchQuery = '',
    this.selectedDimension,
  });

  MemoryState copyWith({
    List<MemoryInfo>? memories,
    bool? isLoading,
    Object? error = _omit,
    Object? errorCode = _omit,
    String? searchQuery,
    Object? selectedDimension = _omit,
  }) {
    return MemoryState(
      memories: memories ?? this.memories,
      isLoading: isLoading ?? this.isLoading,
      // ⚠️⚠️ **哨兵**（2026-11-17 修）—— 以前写的是 `error: error`
      // ⇒ ⇒ 任何一次**没提 error** 的更新都把错误**清成 null**
      // ⇒ ⇒ 「加载失败」那条横幅**下一次更新就没了**⇒ ⇒ 用户只看到
      // ⇒ ⇒ 「空的记忆列表」⇒ ⇒ **失败长得像成功**。
      // ⇒ ⇒ 与 `ChatState.copyWith` 同一族（那边早就是哨兵了）。
      error: identical(error, _omit) ? this.error : error as String?,
      // ⚠️ **哨兵**（同 `error` 那一格）—— 以前若写 `errorCode: errorCode`
      // ⇒ ⇒ 任何一次**没提 errorCode** 的更新都把码**清成 null**
      // ⇒ ⇒ 「加载失败」下一次更新就没了 ⇒ ⇒ **失败长得像成功**（同族）。
      errorCode: identical(errorCode, _omit)
          ? this.errorCode
          : errorCode as String?,
      searchQuery: searchQuery ?? this.searchQuery,
      // ⚠️ **同一族**：以前写的是 `selectedDimension: selectedDimension`
      // ⇒ ⇒ 任何一次更新都把**维度筛选**悄悄重置回 null
      // ⇒ ⇒ 用户选完维度、列表一刷新就没了。
      selectedDimension: identical(selectedDimension, _omit)
          ? this.selectedDimension
          : selectedDimension as String?,
    );
  }

  /// **还在热层的那些**（刚写入、**还没**进向量空间）。
  ///
  /// ⚠️ 热层是**写缓冲窗口**（短命）⇒ ⇒ 多数时候这里很空 ⇒ ⇒ 那不是
  /// 「坏了」，是「刚写的那几条还没晋升」。
  List<MemoryInfo> get hotMemories =>
      memories.where((m) => m.isHot).toList();

  /// **已经进冷层的那些**（有向量、能被「按意思找」碰到）。
  List<MemoryInfo> get coldMemories =>
      memories.where((m) => !m.isHot).toList();

  List<MemoryInfo> get filteredMemories {
    // ⚠️⚠️ **维度名的大小写**（2026-11-17 修）——
    // 界面上的筛选值是 **'User'／'Agent'／'Session'**（首字母大写），
    // 而海马体给回来的 `dimension` 是**小写**（`user`／`agent`／`session`
    // —— 服务端那一侧认的也是小写）⇒ ⇒ 直接 `!=` 比 ⇒ ⇒ **一条都对不上**
    // ⇒ ⇒ ⇒ 用户一点「用户」维度，列表**整个空了**（而记忆还在）
    // ⇒ ⇒ ⇒ **失败长得像成功**。
    //
    // ⚠️⚠️ **归一只有一处**（2026-11-17 自曝）—— 头一版是「两边各归一
    // 一次」（`wanted` 归一 + `m.dimension` 归一）⇒ ⇒ 那条规则有**两份
    // 实现** ⇒ ⇒ 改一边、另一边还在 ⇒ ⇒ 「大小写无关」**没有真的被改掉**
    // ⇒ ⇒ 变异打掉其中一份**测不出来** ⇒ ⇒ **尺子钝了没人知道**
    // ⇒ ⇒ 现在归一走**同一个函数** ⇒ ⇒ 一处错 ⇒ ⇒ 两边一起错 ⇒ ⇒ 判据
    // 能逮到。
    final wanted = selectedDimension == null
        ? null
        : normalizeDimension(selectedDimension!);
    return memories.where((m) {
      if (wanted != null && normalizeDimension(m.dimension) != wanted) {
        return false;
      }
      if (searchQuery.isNotEmpty) {
        return m.content.toLowerCase().contains(searchQuery.toLowerCase());
      }
      return true;
    }).toList();
  }
}

/// 维度名**归一** —— **一处**实现（两边都走它）。
///
/// ⚠️ 为什么住在**外面**（而不是 `MemoryState` 的私有静态）：判据要能
/// 直接问它 ⇒ ⇒ 「这条规则现在是什么形状」必须是**可问的**，不是「藏在
/// 两个调用点里、每个都归一一次」。
String normalizeDimension(String dimension) => dimension.trim().toLowerCase();

/// **从异常对象上取那枚族码** —— 码**只从证据上取**（
/// `PrefrontalApiException.code`）⇒ ⇒ **不从文案里猜** ⇒ ⇒
/// 换个文案就失效那一族，不会发生在这一刀。
///
/// ⚠️ 非那一类异常 ⇒ ⇒ `null`（**不编**）—— 「解不出」与「机器码是空串」
///    是**两件事**。
String? memoryErrorCodeOf(Object e) =>
    e is PrefrontalApiException ? e.code : null;

/// **族码 ⇒ 界面那一格的话** —— 独立页与记忆行面板**共用一份**。
///
/// ⚠️ **同一张表两份实现**是这一族最贵的坑（改一边、另一边还在 ⇒ ⇒
/// 变异打掉其中一份**测不出来** ⇒ ⇒ 尺子钝了没人知道）⇒ ⇒ 这里**只有一份**。
///
/// ⚠️⚠️ **2026-12-02：这一格被搬走了** —— 面内自己归类 ⇒ ⇒ 每个面各归
/// 一次 ⇒ ⇒ **三份实现** ⇒ ⇒ 漂了没人知道 ⇒ ⇒ 现在归类在**通用层**
/// （`lib/utils/failure_kind.dart`）⇒ ⇒ 记忆／任务／人格／会话**共用一份**
/// ⇒ ⇒ 「没有码 ⇒ ⇒ 没有族」那道守卫也**下沉**到码⇒族那一层（**一处**）。
String? memoryFailureLabel(AppLocalizations l10n, String? code) =>
    failureKindLabel(l10n, hippocampusFailureKind(code));

/// 「**没传**」的哨兵 —— 让 `copyWith` 能**显式**把某格置空。
class _CopyWithOmit {
  const _CopyWithOmit();
}

const _omit = _CopyWithOmit();

class MemoryInfo {
  final String id;
  final String content;
  final String dimension;
  final DateTime createdAt;
  final double? score;

  /// **还在热层吗** —— `true` ＝ 还在热层（**没有**向量）。
  ///
  /// ⚠️ **判据**（2026-11-25 源码级读数）：热层 `hot.lance` **没有**
  /// `embedding` 列 ⇒ ⇒ 热层的行没有向量；冷层 `memory.lance` 的
  /// `embedding` 列**非空** ⇒ ⇒ 冷层的行必有向量 ⇒ ⇒ 「有没有向量」
  /// 就是「在哪一层」。
  ///
  /// ⚠️ **热层是写缓冲窗口** ⇒ ⇒ 它短命 ⇒ ⇒ 多数时候看到的是冷层。
  final bool isHot;

  MemoryInfo({
    required this.id,
    required this.content,
    required this.dimension,
    required this.createdAt,
    this.score,
    this.isHot = false,
  });

  factory MemoryInfo.fromJson(Map<String, dynamic> json) {
    return MemoryInfo(
      id: json['id'] ?? '',
      content: json['content'] ?? '',
      dimension: json['dimension'] ?? 'Agent',
      createdAt: DateTime.tryParse(json['created_at'] ?? '') ?? DateTime.now(),
      score: json['score']?.toDouble(),
      // ⚠️ **热／冷的判据** —— 服务端给的是「有没有向量」。
      // （`isHot` 显式给了就用它；否则按「有没有 embedding 字段」判。）
      isHot: json.containsKey('isHot')
          ? json['isHot'] == true
          : json['embedding'] == null,
    );
  }
}

class MemoryNotifier extends StateNotifier<MemoryState> {
  final PrefrontalClient _client;

  MemoryNotifier(this._client) : super(const MemoryState()) {
    loadMemories();
  }

  /// **资源行不是记忆**（2026-12-05）—— 端脑自己的书签（MCP 服务器／技能／
  /// wasm 元数据）也住在海马体里（`dimension=resources`）⇒ ⇒ 读面不筛 ⇒
  /// 「完全重置」后它们还在列表里 ⇒ ⇒ 用户看着「记忆没清空」—— 那是
  /// 书签，不是记忆。重置那一格**刻意不删** resources（删了＝大脑装不起来）
  /// ⇒ ⇒ 读面与重置口径对齐：**页面能显示的，重置都清得掉**。
  ///
  /// ⚠️ **归一走同一个函数**（`normalizeDimension`）—— 响应侧是
  ///   `Resources`（枚举全名），逐字比对不上。
  static bool _userVisibleMemory(MemoryResponse m) =>
      normalizeDimension(m.dimension) != 'resources';

  Future<void> loadMemories() async {
    state = state.copyWith(isLoading: true, error: null, errorCode: null);
    try {
      // ⚠️⚠️ **列表走 `GET /api/memory`**（2026-11-17 修）——
      // 以前这里打的是 `searchMemory('')`（**空查询的搜索**）⇒ ⇒
      // ⇒ ① 空查询在混合检索里**没有词**⇒ ⇒ 得分低于服务端的 `min_score`
      // ⇒ ⇒ 整条被滤掉 ⇒ ⇒ ② 就算不过滤，「搜索」也不是「列表」这一格
      // ⇒ ⇒ ⇒ **界面上「一条记忆都没有」，明明有**⇒ ⇒ **失败长得像成功**。
      // ⇒ ⇒ 桌面端列的就是 `listMemories`（同一口径，桌面端是对的）。
      final results = await _client.listMemories(
        dimension: state.selectedDimension,
      );
      state = state.copyWith(
        memories: results
            .where(_userVisibleMemory)
            .map(
              (m) => MemoryInfo.fromJson({
                'id': m.id,
                'content': m.content,
                'dimension': m.dimension,
                'created_at': m.createdAt.toIso8601String(),
                'score': m.score,
                // ⚠️ **热／冷** —— 服务端已经判过了（有没有向量）。
                'isHot': !m.hasVector,
              }),
            )
            .toList(),
        isLoading: false,
      );
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        error: e.toString(),
        // ⚠️ **码从证据上取**（不许从文案里猜）⇒ ⇒ 无码就是 null（不编）。
        errorCode: memoryErrorCodeOf(e),
      );
    }
  }

  Future<void> search(String query) async {
    state = state.copyWith(searchQuery: query);
    if (query.isEmpty) {
      await loadMemories();
      return;
    }
    try {
      final results = await _client.searchMemory(query);
      state = state.copyWith(
        memories: results
            .where(_userVisibleMemory)
            .map(
              (m) => MemoryInfo.fromJson({
                'id': m.id,
                'content': m.content,
                'dimension': m.dimension,
                'created_at': m.createdAt.toIso8601String(),
                'score': m.score,
              }),
            )
            .toList(),
      );
    } catch (e) {
      state = state.copyWith(
        error: e.toString(),
        errorCode: memoryErrorCodeOf(e),
      );
    }
  }

  void setDimension(String? dimension) {
    state = state.copyWith(selectedDimension: dimension);
  }

  /// 删除一条记忆（2026-11-23 补上）—— **桌面上早就有，手机上以前没有**。
  ///
  /// ⚠️ **不可逆** ⇒ ⇒ 确认框在**界面**那一层 ⇒ ⇒ 这里只管做。
  /// ⚠️ **删完必须重列** ⇒ ⇒ 界面上那一行**要消失** ⇒ ⇒ 不然用户看着它
  /// 还在（界面说的与盘上发生的不是一回事）。
  ///
  /// ⚠️ **服务端现在连图节点一起删** ⇒ ⇒ 用户在「本体图谱」那一格**也**
  /// 看不见它了（以前只删记忆行 ⇒ ⇒ 那一格仍看得见 ⇒ ⇒ 删除在用户看得见
  /// 的那一面没生效）。
  Future<bool> deleteMemory(String id) async {
    try {
      await _client.deleteMemory(id);
      await loadMemories();
      return true;
    } catch (e) {
      state = state.copyWith(
        error: e.toString(),
        // ⚠️ **码从证据上取**（不许从文案里猜）⇒ ⇒ 无码就是 null（不编）。
        errorCode: memoryErrorCodeOf(e),
      );
      return false;
    }
  }
}

class MemoryScreen extends ConsumerWidget {
  const MemoryScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final memoryState = ref.watch(memoryNotifierProvider);

    return Scaffold(
      backgroundColor: Colors.transparent,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: Text(l10n.memory),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () =>
                ref.read(memoryNotifierProvider.notifier).loadMemories(),
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: TextField(
              decoration: InputDecoration(
                hintText: l10n.searchModels,
                prefixIcon: const Icon(Icons.search),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
                filled: true,
              ),
              onChanged: (value) =>
                  ref.read(memoryNotifierProvider.notifier).search(value),
            ),
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(
              children: [
                FilterChip(
                  label: Text(l10n.filterAll),
                  selected: memoryState.selectedDimension == null,
                  onSelected: (_) => ref
                      .read(memoryNotifierProvider.notifier)
                      .setDimension(null),
                ),
                const SizedBox(width: 8),
                FilterChip(
                  label: Text(l10n.dimensionUser),
                  selected: memoryState.selectedDimension == 'User',
                  onSelected: (_) => ref
                      .read(memoryNotifierProvider.notifier)
                      .setDimension('User'),
                ),
                const SizedBox(width: 8),
                FilterChip(
                  label: Text(l10n.dimensionAgent),
                  selected: memoryState.selectedDimension == 'Agent',
                  onSelected: (_) => ref
                      .read(memoryNotifierProvider.notifier)
                      .setDimension('Agent'),
                ),
                const SizedBox(width: 8),
                FilterChip(
                  label: Text(l10n.dimensionSession),
                  selected: memoryState.selectedDimension == 'Session',
                  onSelected: (_) => ref
                      .read(memoryNotifierProvider.notifier)
                      .setDimension('Session'),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          Expanded(
            child: memoryState.isLoading
                ? const Center(child: CircularProgressIndicator())
                // ⚠️ **三态，不是两态**（2026-11-12）：以前只有
                // 「加载中 / 空」⇒ ⇒ 请求 404 / 网络失败也画成「暂无记忆」
                // ⇒ ⇒ **读不到长得像没有**。手机上的内置大脑是 `mobile`
                // profile（不含 hippocampus）⇒ `/hippocampus/api/search`
                // 根本没挂 ⇒ 这条分支就是手机上**必然**走的那一条。
                : memoryState.error != null
                ? _buildUnavailableState(
                    context,
                    memoryState.error!,
                    memoryState.errorCode,
                  )
                : memoryState.filteredMemories.isEmpty
                ? _buildEmptyState(context)
                : _buildMemoryList(context, ref),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyState(BuildContext context) {
    return EmptyState(icon: Icons.psychology_outlined, title: AppLocalizations.of(context)!.memoryEmpty);
  }

  /// 「读不到」的第三态 —— **说真话**：这台设备的记忆面没挂 / 请求失败。
  ///
  /// ⚠️ 与 [`_buildEmptyState`] 分开是这一格的全部意义：**空 ≠ 读不到**。
  Widget _buildUnavailableState(
    BuildContext context,
    String reason,
    String? code,
  ) {
    final l10n = AppLocalizations.of(context)!;
    final scheme = Theme.of(context).colorScheme;
    // ⚠️ **按族分因**（2026-12-02）—— 有码 ⇒ ⇒ 说人话（是哪一族）；
    // 没有码 ⇒ ⇒ **老句子一字不改** ⇒ ⇒ 零破坏面。
    final label = memoryFailureLabel(l10n, code);
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.cloud_off_outlined, size: 48, color: scheme.outline),
            const SizedBox(height: 12),
            Text(
              l10n.memoryUnavailable,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: scheme.onSurface),
            ),
            // ⚠️ **族文案**（有码才有 ⇒ ⇒ 没有码这一格**不出现**）。
            if (label != null) ...[
              const SizedBox(height: 8),
              Text(
                label,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: scheme.onSurface,
                ),
              ),
            ],
            const SizedBox(height: 8),
            Text(
              // ⚠️ **有族码时不许再说「海马体未启用」** —— 那句只对「没配」
              // 成立 ⇒ ⇒ 有码 ⇒ ⇒ 只说「原因：<原文>」⇒ ⇒ **不说假话**。
              label != null
                  ? l10n.failureKindReason(reason)
                  : l10n.memoryUnavailableHint('端脑', reason),
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ],
        ),
      ),
    );
  }

  /// 记忆条目列表 —— **与「本体记忆」那一格共用一份**（2026-11-23）。
  ///
  /// ⚠️ **为什么共用**：以前这一面只有独立页有 ⇒ ⇒ 移动端底 tab「记忆」里
  /// **没有** ⇒ ⇒ 两个地方各写一份 ⇒ ⇒ 迟早一处有确认、一处没有 ⇒ ⇒
  /// ⇒ **一份实现**。
  Widget _buildMemoryList(BuildContext context, WidgetRef ref) =>
      const MemoryRowsPanel();

}
