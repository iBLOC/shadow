import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../generated/l10n/app_localizations.dart';
import '../providers/memory_generation_provider.dart';
import '../providers/encephalon_provider.dart';
import '../providers/shadow_name_provider.dart';
import '../services/error_reporter.dart';
import '../services/encephalon/encephalon_client.dart';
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
/// ② **本体图谱** —— 海马体的本体图（大脑代理），**默认中心节点是影自己**
///    ⇒ ⇒ 点别的节点可以改中心；
/// ③ **任务经验** —— ADK2.0 的**成功**／**失败**工作流经验（大脑的执行轨迹面）
/// ⇒ ⇒ 成功/失败按质量分分档，**没有分＝未知**（第三种状态，不塞进任何一边）。
class MemoryCenterScreen extends ConsumerStatefulWidget {
  // ⚠️ **默认落「记忆管理」**（2026-12-19 重设计）—— 底 tab「记忆」第一眼
  // 看到的应该是**记忆**，不是相册；资料库退居第二格。
  // 旧 deep link `/library` 早已重定向到 `/resources`（app_router.dart），
  // 不再经过这个构造函数 ⇒ ⇒ 「旧链接不落 manage」的那道护栏随之退役。
  const MemoryCenterScreen({super.key, this.initialTab = MemoryCenterTab.manage});

  /// 旧 deep link（/library）落到哪一块。
  final MemoryCenterTab initialTab;

  @override
  ConsumerState<MemoryCenterScreen> createState() => _MemoryCenterScreenState();
}

class _MemoryCenterScreenState extends ConsumerState<MemoryCenterScreen> {
  late MemoryCenterTab _tab = widget.initialTab;

  // ⚠️ **「本体记忆」那一格里的两个子视图**（2026-11-24）：
  // **图**（记忆派生出来的那张投影）／**本体**（schema ＋ 三元组 ⇒ ⇒
  // 「我的模型 ＋ 本体模型」）⇒ ⇒ ⇒ 两个面**摆在一格** ⇒ ⇒ 用户不必在
  // 两个地方找「本体」。
  bool _showFacts = false;

  // ⚠️ **节点列表的展开状态**（2026-12-19 重设计）—— 收起时子树**不构建**
  //    （大图几十枚节点 ⇒ ⇒ 平铺 ＝ 一次建几十行；收起 ＝ 零成本）。
  bool _nodesOpen = false;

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
      final client = ref.read(encephalonClientProvider);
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
      final client = ref.read(encephalonClientProvider);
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
    final theme = Theme.of(context);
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
                ? theme.colorScheme.primary.withValues(alpha: 0.14)
                : Colors.transparent,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(
              color: active
                  ? theme.colorScheme.primary
                  // ⚠️ **裸灰退场**（2026-12-19）—— 未选中的描边用主题的
                  // outlineVariant（token 规矩：不许 `Colors.grey`）。
                  : theme.colorScheme.outlineVariant,
            ),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                icon,
                size: 15,
                color: active
                    ? theme.colorScheme.primary
                    : theme.colorScheme.onSurfaceVariant,
              ),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  label,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: active ? FontWeight.w600 : FontWeight.w400,
                    color: active ? theme.colorScheme.primary : null,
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
      return _EmptyState(
        icon: Icons.cloud_off_outlined,
        title: l10n.memoryGraphUnreadable,
        detail: error,
        action: _reloadButton(l10n, _loadGraph),
      );
    }
    final view = _graph;
    if (view == null) {
      return _EmptyState(
        icon: Icons.hub_outlined,
        title: l10n.memoryGraphEmpty,
        action: _reloadButton(l10n, _loadGraph),
      );
    }
    final center = view.center;
    final theme = Theme.of(context);
    return RefreshIndicator(
      onRefresh: _loadGraph,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // ⚠️ **头行瘦身**（2026-12-19 重设计）—— 旧版头行是一整块
          // GlassCard（标签行 ＋ 中心名 ＋ 图 ＋ 计数 ＋ 节点列表全在里面）
          // ⇒ ⇒ 一屏四种关注点。现在头行只说「中心是谁」，按钮跟在旁边。
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.memoryGraphCenterLabel,
                      style: theme.textTheme.titleSmall,
                    ),
                    const SizedBox(height: 2),
                    // ⚠️ **中心显示名字，不显示节点 id**（2026-11-30；2026-12-04
                    // 改口径）—— 中心是**自己**（缺省解析）⇒ 显示**用户教过的
                    // 姓名**（大脑注入；没教过显示「我」），不再贴助手的名字
                    // 「影」——中心是 user:{租户}＝用户实体，不是影。用户点开
                    // 别的节点看邻域时，显示那一枚**给人看的名字**。节点 id
                    // （`ontology:entity:user:xxx`）是命名空间，用户不需要知道。
                    Text(
                      graphCenterDisplayName(
                        center,
                        isSelfSource: view.centerSource != 'requested',
                        fallback: l10n.memoryGraphNoCenter,
                      ),
                      style: theme.textTheme.bodySmall,
                    ),
                  ],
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
          const SizedBox(height: 8),
          // ⚠️ **整张图一次画出来**（2026-11-23）—— 旧的那张手写放射图
          // 只有「中心 ＋ 一圈邻域」⇒ ⇒ 本体里的东西分散在很多节点上
          // ⇒ ⇒ 用户只看见中心那一圈 ⇒ ⇒ **"看不到"被读成"没有"**
          // ⇒ ⇒ 换成 **graphview** 的力导向图（可缩放、可拖拽）。
          if (view.nodes.isNotEmpty)
            GlassCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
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
                    style: theme.textTheme.bodySmall,
                  ),
                ],
              ),
            ),
          const SizedBox(height: 8),
          // ⚠️ **节点列表收进抽屉**（2026-12-19 重设计）—— 旧版把**每一个
          // 节点**（连同 `ontology:entity:…` 那串工程 id）平铺在图下面
          // ⇒ ⇒ 一屏全是标识符。现在默认收起，要点开才展开；id 用小号
          // 弱色字（命名空间是给人核对用的，不是主内容）。
          if (view.nodes.isNotEmpty)
            GlassCard(
              child: Theme(
                data: theme.copyWith(dividerColor: Colors.transparent),
                child: ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  childrenPadding: const EdgeInsets.only(bottom: 4),
                  // ⚠️ **子树懒构建**（2026-12-19）—— 收起时不建节点行
                  //    （AnimatedCrossFade 会把 children 建出来藏着 ⇒
                  //    平铺的成本一点没省）⇒ ⇒ 这里自己拿捏展开态。
                  initiallyExpanded: _nodesOpen,
                  onExpansionChanged: (open) => setState(() => _nodesOpen = open),
                  title: Text(
                    l10n.memoryGraphNodeList,
                    style: theme.textTheme.titleSmall,
                  ),
                  subtitle: Text(
                    l10n.memoryGraphCounts(
                      '${view.nodes.length}',
                      '${view.edges.length}',
                      '${view.nodesTotal}',
                    ),
                    style: theme.textTheme.bodySmall,
                  ),
                  children: _nodesOpen
                      ? [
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
                              subtitle: Text(
                                node.nodeId,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: theme.colorScheme.onSurfaceVariant,
                                ),
                              ),
                              onTap: node.nodeId == center?.nodeId
                                  ? null
                                  : () {
                                      setState(() => _centerOverride = node.nodeId);
                                      _loadGraph();
                                    },
                            ),
                        ]
                      : const <Widget>[],
                ),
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
                      style: theme.textTheme.titleSmall,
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

  // ── 任务经验 ───────────────────────────────────────────────

  /// **三档全列**（2026-12-19 重设计）—— 旧版只列成功／失败两档，「没有质量分」
  /// 的那几条**只给计数不给行** ⇒ ⇒ 数据在、界面藏（真机 2026-12-19：3 条
  /// unknown 只有脚注里一个数字）⇒ ⇒ 第三档也是档，照样列出。
  Widget _experienceTab(AppLocalizations l10n) {
    if (_traceLoading) {
      return const Center(child: CircularProgressIndicator());
    }
    final error = _traceError;
    if (error != null) {
      return _EmptyState(
        icon: Icons.cloud_off_outlined,
        title: l10n.memoryExperienceUnreadable,
        detail: error,
        action: _reloadButton(l10n, _loadTraces),
      );
    }
    if (_traces.isEmpty) {
      return _EmptyState(
        icon: Icons.history_toggle_off,
        title: l10n.memoryExperienceEmpty,
        action: _reloadButton(l10n, _loadTraces),
      );
    }
    final success = _traces.where((t) => t.isSuccess).toList();
    final failure = _traces.where((t) => t.isFailure).toList();
    final unknown = _traces.where((t) => t.isUnknown).toList();
    return RefreshIndicator(
      onRefresh: _loadTraces,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _traceSection(l10n, l10n.memoryExperienceSuccess, success, _TraceTone.success),
          const SizedBox(height: 12),
          _traceSection(l10n, l10n.memoryExperienceFailure, failure, _TraceTone.failure),
          const SizedBox(height: 12),
          _traceSection(l10n, l10n.memoryExperienceUnscored, unknown, _TraceTone.unknown),
        ],
      ),
    );
  }

  Widget _traceSection(
    AppLocalizations l10n,
    String title,
    List<FlowTraceSummary> rows,
    _TraceTone tone,
  ) {
    final theme = Theme.of(context);
    // ⚠️ **语义色走 token**（2026-12-19 重设计）—— 成功＝primary（强调色是
    // 信号）、失败＝error、无分＝onSurfaceVariant；不许 `Colors.green` 裸色。
    final (toneIcon, toneColor) = switch (tone) {
      _TraceTone.success => (Icons.check_circle_outline, theme.colorScheme.primary),
      _TraceTone.failure => (Icons.error_outline, theme.colorScheme.error),
      _TraceTone.unknown => (Icons.help_outline, theme.colorScheme.onSurfaceVariant),
    };
    return GlassCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(toneIcon, size: 16, color: toneColor),
              const SizedBox(width: 6),
              Text(title, style: theme.textTheme.titleSmall),
              const SizedBox(width: 6),
              Text(
                '(${rows.length})',
                style: theme.textTheme.bodySmall,
              ),
            ],
          ),
          const SizedBox(height: 6),
          if (rows.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Text(
                l10n.memoryExperienceEmpty,
                style: theme.textTheme.bodySmall,
              ),
            ),
          for (final row in rows)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: theme.colorScheme.onSurface.withValues(alpha: 0.04),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: theme.colorScheme.outlineVariant),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      (row.userInput?.trim().isNotEmpty ?? false)
                          ? row.userInput!.trim()
                          : l10n.memoryExperienceNoInput,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium,
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            l10n.memoryExperienceMeta(
                              row.source,
                              row.qualityScore?.toStringAsFixed(2) ?? '-',
                            ),
                            style: theme.textTheme.bodySmall,
                          ),
                        ),
                        if (row.qualityScore == null)
                          // ⚠️ 「没有分」要**看得见**（不是默默画个「-」）——
                          //    一枚小芯片说明第三态，与档头呼应。
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: theme.colorScheme.onSurfaceVariant
                                  .withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              l10n.memoryExperienceNoScore,
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: theme.colorScheme.onSurfaceVariant,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// 经验档的**三种语气**（2026-12-19）—— 成功／失败／无分。
enum _TraceTone { success, failure, unknown }

/// **统一空态**（2026-12-19 重设计）—— 图空／图错／经验空／经验错四处共用
/// 一个形状：图标 ＋ 一句话 ＋（可选）细节 ＋（可选）动作。
/// 以前四处各写各的（有的灰图标、有的没动作）⇒ ⇒ 「空」长得不一样。
class _EmptyState extends StatelessWidget {
  const _EmptyState({
    required this.icon,
    required this.title,
    this.detail,
    this.action,
  });

  final IconData icon;
  final String title;
  final String? detail;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: GlassCard(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 28, color: theme.colorScheme.onSurfaceVariant),
              const SizedBox(height: 8),
              Text(title, textAlign: TextAlign.center),
              if (detail != null && detail!.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  detail!,
                  textAlign: TextAlign.center,
                  style: theme.textTheme.bodySmall,
                ),
              ],
              if (action != null) ...[
                const SizedBox(height: 6),
                action!,
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// **放射状的本体图** —— 中心是「影自己」，四周是它连着的那些节点。
///
/// ⚠️ **只画一跳** —— 大脑给的就是一跳邻域 ⇒ ⇒ 图上不会出现「其实
/// 不认识」的节点 ⇒ ⇒ 界面说的与机器给的是同一份。
