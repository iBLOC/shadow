import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../generated/l10n/app_localizations.dart';
import '../providers/memory_generation_provider.dart';
import '../providers/telencephalon_provider.dart';
import '../providers/shadow_name_provider.dart';
import '../services/error_reporter.dart';
import '../services/telencephalon/telencephalon_client.dart';
import '../theme/app_colors.dart';
import '../utils/memory_graph_debug_json.dart';
import '../widgets/brain/memory_manage_panel.dart';
import '../widgets/brain/memory_rows_panel.dart';
import '../widgets/brain/ontology_browser_panel.dart';
import '../widgets/brain/ontology_graph_view.dart';
import '../widgets/glass_card.dart';
import 'library_screen.dart';

/// 「记忆」tab 里的**三块内容**（用户逐字：「记忆（包含资料库…成功工作流经验以及
/// 失败工作流经验 三块内容支持上方tabs切换）」）。
///
/// ⚠️ **三块不是三张路由，是一页三格** —— 切 tab 不换页（页面栈不涨）
/// ⇒ ⇒ 旧 deep link（/library）仍然进得来（落到第一块）。
///
/// ⚠️ **账目那一格已摘**（2026-12-03）：账目以本体为唯一真相源 ⇒ ⇒
/// 看归**本体浏览器**（「本体」子面），操作归**聊天工具**
/// （`bookkeeping_delete`／`bookkeeping_correct`）⇒ ⇒ 不再为单一场景
/// 养一块专用的浏览格（通形：新场景只加谓词，不加页面）。
enum MemoryCenterTab { manage, library, graph, experience }

/// **记忆中心**（2026-11-22）—— 「记忆」tab 的落地页。
///
/// ① **资料库** —— 生成产物的归档（复用 LibraryScreen 那一页，**不重写**
///    一份 ⇒ ⇒ 两处永远说同一件事）；
/// ② **本体图谱** —— 海马体的本体图（端脑代理），**默认中心节点是影自己**
///    ⇒ ⇒ 点别的节点可以改中心；
/// ③ **任务经验** —— ADK2.0 的**成功**／**失败**工作流经验（端脑的执行轨迹面）
/// ⇒ ⇒ 成功/失败按质量分分档，**没有分＝未知**（第三种状态，不塞进任何一边）。
class MemoryCenterScreen extends ConsumerStatefulWidget {
  const MemoryCenterScreen({super.key, this.initialTab = MemoryCenterTab.library});

  /// 旧 deep link（/library）落到哪一块。
  final MemoryCenterTab initialTab;



  @override
  ConsumerState<MemoryCenterScreen> createState() => _MemoryCenterScreenState();
}

class _MemoryCenterScreenState extends ConsumerState<MemoryCenterScreen> {
  // ⚠️ **旧 deep link（/library）落到「资料库」那一格** —— 而「记忆管理」
  // 是**第一格**（用户 2026-11-25：「记忆」这一个入口要看得见四类记忆）
  // ⇒ ⇒ 一个旧链接不该把用户丢进一个它不认识的新格。
  late MemoryCenterTab _tab = widget.initialTab == MemoryCenterTab.manage
      ? MemoryCenterTab.library
      : widget.initialTab;

  // ⚠️ **「本体记忆」那一格里的两个子视图**（2026-11-24）：
  // **图**（记忆派生出来的那张投影）／**本体**（schema ＋ 三元组 ⇒ ⇒
  // 「我的模型 ＋ 本体模型」）⇒ ⇒ ⇒ 两个面**摆在一格** ⇒ ⇒ 用户不必在
  // 两个地方找「本体」。
  bool _showFacts = false;

  // ── 图谱 ─────────────────────────────────────────────────
  MemoryGraphView? _graph;
  String? _graphError;
  bool _graphLoading = false;

  /// **用户改过的中心节点**（null ＝ 缺省 ＝ 影自己）。
  String? _centerOverride;

  // ── 任务经验 ─────────────────────────────────────────────
  List<FlowTraceSummary> _traces = const <FlowTraceSummary>[];
  String? _traceError;
  bool _traceLoading = false;

  bool _graphLoaded = false;
  bool _tracesLoaded = false;

  @override
  void initState() {
    super.initState();
    if (_tab == MemoryCenterTab.graph) _loadGraph();
    if (_tab == MemoryCenterTab.experience) _loadTraces();
  }

  void _selectTab(MemoryCenterTab tab) {
    if (_tab == tab) return;
    setState(() => _tab = tab);
    // ⚠️ **懒加载** —— 每一格**第一次**进去才读（不进来就别打扰后端）。
    if (tab == MemoryCenterTab.graph && !_graphLoaded) _loadGraph();
    if (tab == MemoryCenterTab.experience && !_tracesLoaded) _loadTraces();
  }

  Future<void> _loadGraph() async {
    setState(() {
      _graphLoading = true;
      _graphError = null;
    });
    try {
      final client = ref.read(telencephalonClientProvider);
      final view = await client.fetchMemoryGraph(center: _centerOverride);
      if (!mounted) return;
      setState(() {
        _graph = view;
        _graphLoading = false;
        _graphLoaded = true;
      });
    } catch (e) {
      if (!mounted) return;
      ErrorReporter.report(tag: 'memory_center_screen', error: e);
      setState(() {
        _graphError = '$e';
        _graphLoading = false;
        _graphLoaded = true;
      });
    }
  }

  Future<void> _loadTraces() async {
    setState(() {
      _traceLoading = true;
      _traceError = null;
    });
    try {
      final client = ref.read(telencephalonClientProvider);
      final rows = await client.fetchRecentFlowTraces();
      if (!mounted) return;
      setState(() {
        _traces = rows;
        _traceLoading = false;
        _tracesLoaded = true;
      });
    } catch (e) {
      if (!mounted) return;
      ErrorReporter.report(tag: 'memory_center_screen', error: e);
      setState(() {
        _traceError = '$e';
        _traceLoading = false;
        _tracesLoaded = true;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    // ⚠️ **记忆被整体改过（完全重置）⇒ 这一屏缓存的图作废重取**（2026-12-05）——
    //   `_graphLoaded` 那道闩会让「读过了」的旧图一直挂着 ⇒ ⇒ 用户重置完回到
    //   这一格看到的仍是重置前的图 ⇒ ⇒ 与「没清空」同形。中心也回到缺省
    //   （原先点开的那枚节点已经被删了）；还没读过就照旧懒加载。
    ref.listen<int>(memoryGenerationProvider, (previous, next) {
      if (previous == next) return;
      _centerOverride = null;
      if (_graphLoaded) _loadGraph();
    });
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: Container(
        decoration: BoxDecoration(
          gradient: isDark ? AppColors.darkGradient : AppColors.lightGradient,
        ),
        child: SafeArea(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                // ⚠️ **四格也排一行、不横向滚**（2026-11-30 修回归；账目格
                // 2026-12-03 摘除后为四格）—— 2026-11-29 先试过「横向
                // SingleChildScrollView」⇒ ⇒ 两个真坑：① chips 里的
                // Expanded 在**无界宽度**下渲染期报
                // 「RenderFlex children have non-zero flex…」；② 这一行
                // 成了树里**第一个 Scrollable** ⇒ ⇒ 判据的
                // scrollUntilVisible 默认就滚它（横轴）⇒ ⇒ 纵列永远滚不到。
                // ⇒ ⇒ 回到**固定宽度行 ＋ Expanded 均分**：任何屏宽都
                // 看得见（窄屏文字省略，点得到），判据也不用知道布局细节。
                child: Row(
                  children: [
                      // ⚠️ **「记忆管理」放在第一格**（2026-11-25）—— 四类记忆
                      // （热／冷／图／文档）**收在一处** ⇒ ⇒ 用户不必在三个格子
                      // 之间找「我那条记忆在哪」。
                      _tabChip(
                        l10n,
                        MemoryCenterTab.manage,
                        l10n.memoryManageTitle,
                        Icons.dashboard_customize_outlined,
                      ),
                      const SizedBox(width: 8),
                      _tabChip(
                        l10n,
                        MemoryCenterTab.library,
                        l10n.memoryTabLibrary,
                        Icons.description_outlined,
                      ),
                      const SizedBox(width: 8),
                      _tabChip(
                        l10n,
                        MemoryCenterTab.experience,
                        l10n.memoryTabExperience,
                        Icons.history_toggle_off,
                      ),
                      const SizedBox(width: 8),
                      // ⚠️ **本体记忆**放在**第三格**（2026-11-23）——「记忆管理」
                      // 与「本体」**并进这一格** ⇒ ⇒ 底 tab「记忆」这一面
                      // 就是记忆的**唯一**入口 ⇒ ⇒ 「能力」那一侧不再有第二处。
                      _tabChip(
                        l10n,
                        MemoryCenterTab.graph,
                        l10n.memoryTabOntology,
                        Icons.hub_outlined,
                      ),
                    ],
                  ),
                ),
              Expanded(child: _body(l10n)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _tabChip(
    AppLocalizations l10n,
    MemoryCenterTab tab,
    String label,
    IconData icon,
  ) {
    final active = _tab == tab;
    // ⚠️ **Expanded 是对的**（2026-11-30 复归）—— 那一行是**固定宽度**的
    // Row ⇒ ⇒ 五格均分、任何屏宽都点得到；只有把它塞进横向滚动时
    // Expanded 才会撞「无界宽度下 non-zero flex」那条断言。
    return Expanded(
      child: InkWell(
        onTap: () => _selectTab(tab),
        borderRadius: BorderRadius.circular(999),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 8),
          decoration: BoxDecoration(
            color: active
                ? AppColors.primary.withValues(alpha: 0.18)
                : Colors.transparent,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(
              color: active
                  ? AppColors.primary
                  : Colors.grey.withValues(alpha: 0.35),
            ),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 15),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  label,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: active ? FontWeight.w600 : FontWeight.w400,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _body(AppLocalizations l10n) {
    switch (_tab) {
      case MemoryCenterTab.manage:
        return const MemoryManagePanel();
      case MemoryCenterTab.library:
        // ⚠️ **资料库那一页原样嵌进来**（它自己有标题栏与刷新）
        // ⇒ ⇒ **不重写一份**（两份实现 ⇒ ⇒ 漂）。
        return const LibraryScreen();
      case MemoryCenterTab.graph:
        return _graphTab(l10n);
      case MemoryCenterTab.experience:
        return _experienceTab(l10n);
    }
  }

  // ── 图谱 ───────────────────────────────────────────────────

  /// 「本体记忆」那一格 = **图** ／ **本体**（2026-11-24）。
  ///
  /// ⚠️ **两个面摆在一格** ⇒ ⇒ 用户不必在两个地方找「本体」⇒ ⇒
  /// ⚠️ 「本体」那一面（schema ＋ 三元组）**此前没有界面** ⇒ ⇒ 用户的
  /// 模型落了**没人看见** ⇒ ⇒ ⇒ 这一格补上。
  Widget _graphTab(AppLocalizations l10n) {
    return Column(
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Row(
            children: <Widget>[
              Expanded(
                child: SegmentedButton<bool>(
                  segments: <ButtonSegment<bool>>[
                    ButtonSegment<bool>(
                      value: false,
                      // ⚠️ **不许复用 `memoryTabGraph`**（那是「本体图谱」那块
                      // **内容**的名字 ⇒ ⇒ 而「本体图谱」**不许**当 chip 出现
                      // ⇒ ⇒ ⇒ 子视图这一格叫「图」）
                      label: Text(l10n.memoryFactsSubGraph),
                      icon: const Icon(Icons.hub_outlined, size: 16),
                    ),
                    ButtonSegment<bool>(
                      value: true,
                      label: Text(l10n.memoryFactsTab),
                      icon: const Icon(Icons.account_tree_outlined, size: 16),
                    ),
                  ],
                  selected: <bool>{_showFacts},
                  onSelectionChanged: (Set<bool> picked) =>
                      setState(() => _showFacts = picked.first),
                ),
              ),
            ],
          ),
        ),
        Expanded(child: _showFacts ? _factsBody() : _graphBody(l10n)),
      ],
    );
  }

  /// **本体**那一面 ＝ **本体浏览器**（2026-12-03 吸收）—— 结构 ／ 数据 ／
  /// SQL 三面收进一个通用查看器 ⇒ ⇒ 此前那个只读摘要（我的模型 ＋ schema）
  /// 被它的超集替代（「我的模型」＝ 数据面里那枚 subject 预设 chip）。
  /// ⚠️ 浏览器自己管滚动（每面各自的 ListView）⇒ ⇒ 外面**不许**再套
  /// SingleChildScrollView（无界高度会把 Expanded 撞断）。
  Widget _factsBody() {
    return const OntologyBrowserPanel();
  }

  Widget _graphBody(AppLocalizations l10n) {
    if (_graphLoading) {
      return const Center(child: CircularProgressIndicator());
    }
    final error = _graphError;
    if (error != null) {
      // ⚠️ **读不到就说读不到** —— 不画成「还没有节点」（那是两件事）。
      return _centeredCard(
        l10n,
        icon: Icons.cloud_off_outlined,
        title: l10n.memoryGraphUnreadable,
        detail: error,
        action: _reloadButton(l10n, _loadGraph),
      );
    }
    final view = _graph;
    if (view == null) {
      return _centeredCard(
        l10n,
        icon: Icons.hub_outlined,
        title: l10n.memoryGraphEmpty,
        detail: '',
        action: _reloadButton(l10n, _loadGraph),
      );
    }
    final center = view.center;
    return RefreshIndicator(
      onRefresh: _loadGraph,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          GlassCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        l10n.memoryGraphCenterLabel,
                        style: Theme.of(context).textTheme.titleSmall,
                      ),
                    ),
                    // ⚠️ **复制为 JSON**（2026-12-04 用户逐字：「图增加一个
                    // 复制为json的按钮方便调试」）—— 原样丢进剪贴板，
                    // 「图很乱」那一类的现场可以原样带走取证。
                    IconButton(
                      tooltip: l10n.memoryGraphCopyJson,
                      icon: const Icon(Icons.copy_all_outlined, size: 20),
                      onPressed: () async {
                        await Clipboard.setData(
                          ClipboardData(text: buildMemoryGraphDebugJson(view)),
                        );
                        if (!mounted) return;
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(l10n.messageCopiedToast),
                            duration: const Duration(seconds: 1),
                          ),
                        );
                      },
                    ),
                    if (_centerOverride != null)
                      TextButton(
                        onPressed: () {
                          setState(() => _centerOverride = null);
                          _loadGraph();
                        },
                        child: Text(l10n.memoryGraphBackToSelf),
                      ),
                  ],
                ),
                const SizedBox(height: 4),
                // ⚠️ **中心显示名字，不显示节点 id**（2026-11-30；2026-12-04
                // 改口径）—— 中心是**自己**（缺省解析）⇒ 显示**用户教过的
                // 姓名**（端脑注入；没教过显示「我」），不再贴助手的名字
                // 「影」——中心是 user:{租户}＝用户实体，不是影。用户点开
                // 别的节点看邻域时，显示那一枚**给人看的名字**。节点 id
                // （`ontology:entity:user:xxx`）是命名空间，用户不需要知道。
                Text(
                  graphCenterDisplayName(
                    center,
                    isSelfSource: view.centerSource != 'requested',
                    fallback: l10n.memoryGraphNoCenter,
                  ),
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: 12),
                // ⚠️ **整张图一次画出来**（2026-11-23）—— 旧的那张手写放射图
                // 只有「中心 ＋ 一圈邻域」⇒ ⇒ 本体里的东西分散在很多节点上
                // ⇒ ⇒ 用户只看见中心那一圈 ⇒ ⇒ **"看不到"被读成"没有"**
                // ⇒ ⇒ 换成 **graphview** 的力导向图（可缩放、可拖拽）。
                if (view.nodes.isNotEmpty)
                  OntologyGraphView(
                    graph: view,
                    onNodeTap: (node) {
                      setState(() => _centerOverride = node.nodeId);
                      _loadGraph();
                    },
                  ),
                const SizedBox(height: 8),
                Text(
                  l10n.memoryGraphCounts(
                    '${view.nodes.length}',
                    '${view.edges.length}',
                    '${view.nodesTotal}',
                  ),
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: 12),
                Text(
                  l10n.memoryGraphNodeList,
                  style: Theme.of(context).textTheme.titleSmall,
                ),
                for (final node in view.nodes)
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(
                      node.nodeId == center?.nodeId
                          ? Icons.adjust
                          : Icons.circle_outlined,
                      size: 18,
                    ),
                    // ⚠️ 自我节点（＝图中心）不显示节点 id ⇒ 显示**教过的
                    // 姓名**（没教显示「我」）；其余节点显示给人看的名字
                    // （值节点读 `properties.value` 的原始大小写）。
                    title: Text(
                      graphNodeDisplayName(
                        node,
                        isSelf: node.nodeId == center?.nodeId,
                      ),
                    ),
                    subtitle: Text(node.nodeId),
                    onTap: node.nodeId == center?.nodeId
                        ? null
                        : () {
                            setState(() => _centerOverride = node.nodeId);
                            _loadGraph();
                          },
                  ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          // ⚠️ **记忆条目管理并进这一格**（2026-11-23）—— 以前「记忆管理」
          // 只存在于「能力」那一侧（`/manage/memory` 独立页）⇒ ⇒ 移动端底
          // tab「记忆」里**没有**它 ⇒ ⇒ 用户在两个地方找同一件事 ⇒ ⇒ ⇒
          // 合并之后：底 tab「记忆」这一面 = **资料库 ＋ 任务经验 ＋ 本体记忆**
          // （图 ＋ 条目）⇒ ⇒ 「记忆」只有一个入口。
          Card(
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Text(
                      l10n.memoryRowsTitle,
                      style: Theme.of(context).textTheme.titleSmall,
                    ),
                  ),
                  const SizedBox(height: 8),
                  const MemoryRowsPanel(scrollable: false),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _reloadButton(AppLocalizations l10n, Future<void> Function() onTap) {
    return TextButton.icon(
      onPressed: onTap,
      icon: const Icon(Icons.refresh, size: 16),
      label: Text(l10n.memoryGraphReload),
    );
  }

  Widget _centeredCard(
    AppLocalizations l10n, {
    required IconData icon,
    required String title,
    required String detail,
    Widget? action,
  }) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: GlassCard(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 28, color: Colors.grey),
              const SizedBox(height: 8),
              Text(title, textAlign: TextAlign.center),
              if (detail.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  detail,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
              if (action != null) ...[
                const SizedBox(height: 6),
                action,
              ],
            ],
          ),
        ),
      ),
    );
  }

  // ── 任务经验 ───────────────────────────────────────────────

  Widget _experienceTab(AppLocalizations l10n) {
    if (_traceLoading) {
      return const Center(child: CircularProgressIndicator());
    }
    final error = _traceError;
    if (error != null) {
      return _centeredCard(
        l10n,
        icon: Icons.cloud_off_outlined,
        title: l10n.memoryExperienceUnreadable,
        detail: error,
        action: _reloadButton(l10n, _loadTraces),
      );
    }
    if (_traces.isEmpty) {
      return _centeredCard(
        l10n,
        icon: Icons.history_toggle_off,
        title: l10n.memoryExperienceEmpty,
        detail: '',
        action: _reloadButton(l10n, _loadTraces),
      );
    }
    final success = _traces.where((t) => t.isSuccess).toList();
    final failure = _traces.where((t) => t.isFailure).toList();
    final unknown = _traces.where((t) => t.isUnknown).length;
    return RefreshIndicator(
      onRefresh: _loadTraces,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _traceSection(l10n, l10n.memoryExperienceSuccess, success, true),
          const SizedBox(height: 12),
          _traceSection(l10n, l10n.memoryExperienceFailure, failure, false),
          if (unknown > 0) ...[
            const SizedBox(height: 8),
            Text(
              l10n.memoryExperienceUnknown(unknown),
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ],
      ),
    );
  }

  Widget _traceSection(
    AppLocalizations l10n,
    String title,
    List<FlowTraceSummary> rows,
    bool success,
  ) {
    return GlassCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                success ? Icons.check_circle_outline : Icons.error_outline,
                size: 16,
                color: success ? Colors.green : Colors.orange,
              ),
              const SizedBox(width: 6),
              Text(title, style: Theme.of(context).textTheme.titleSmall),
              const SizedBox(width: 6),
              Text(
                '(${rows.length})',
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ],
          ),
          const SizedBox(height: 6),
          if (rows.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Text(
                l10n.memoryExperienceEmpty,
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ),
          for (final row in rows)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    (row.userInput?.trim().isNotEmpty ?? false)
                        ? row.userInput!.trim()
                        : l10n.memoryExperienceNoInput,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodyMedium,
                  ),
                  const SizedBox(height: 2),
                  Text(
                    l10n.memoryExperienceMeta(
                      row.source,
                      row.qualityScore?.toStringAsFixed(2) ?? '-',
                    ),
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// **放射状的本体图** —— 中心是「影自己」，四周是它连着的那些节点。
///
/// ⚠️ **只画一跳** —— 端脑给的就是一跳邻域 ⇒ ⇒ 图上不会出现「其实
/// 不认识」的节点 ⇒ ⇒ 界面说的与机器给的是同一份。
