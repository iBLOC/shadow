import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/memory_generation_provider.dart';
import '../../providers/encephalon_provider.dart';
import '../../router/app_router.dart';
import '../../screens/memory_screen.dart';
import '../../services/documents/documents_client.dart';
import '../../services/encephalon/encephalon_client.dart';
import '../../theme/app_colors.dart';
import '../glass_card.dart';
import 'memory_rows_panel.dart';
import 'ontology_graph_view.dart';

/// **记忆管理** —— 四类记忆**一处可见**。
///
/// ## 四类各是什么（用户 2026-11-25：「我们昨天修改的热记忆冷记忆 图记忆
/// 文档都可以在这里看到」）
///
/// ❶ **热记忆** —— 刚写进来、**还没**进向量空间的行（热层 `hot.lance`）；
/// ❷ **冷记忆** —— 已经进向量空间的行（冷层 `memory.lance`）；
/// ❸ **图记忆** —— 本体图谱（节点与关系）；
/// ❹ **文档** —— 资料库那一面（**带搜索**：按文件找／按内容找／按意思找）。
///
/// ## 为什么是**一页**而不是四个入口
///
/// ⚠️ 「记忆」这件事在手机上**散在三个格子**（资料库／任务经验／本体记忆）
/// ⇒ ⇒ 用户问「我那条记忆在哪」要跨格找 ⇒ ⇒ ⇒ 这一页把四类**收在一处**，
/// 每类点开看明细 ⇒ ⇒ 「一处可见」是这一刀的全部意义。
///
/// ## ⚠️ 三条诚实线（不许画成「没有」）
///
/// ❶ **读不到 ≠ 没有** —— 图谱读不到就说读不到（带原因）；
/// ❷ **热层空 ≠ 坏了** —— 热层是**写缓冲窗口**，空是常态；
/// ❸ **文档的正文/向量来源**逐条显示 —— 「这张图没有正文，因为这台大脑
///    没有装能读图的模型」与「这段正文是 OCR 认出来的」是**两件事**。
class MemoryManagePanel extends ConsumerStatefulWidget {
  const MemoryManagePanel({super.key});

  @override
  ConsumerState<MemoryManagePanel> createState() => _MemoryManagePanelState();
}

/// 记忆管理的四类。
enum _ManageCategory { hot, cold, graph, documents }

class _MemoryManagePanelState extends ConsumerState<MemoryManagePanel> {
  /// 当前展开的那一类（null ＝ 只看四张概览卡）。
  _ManageCategory? _category;

  // ── 图记忆 ───────────────────────────────────────────────
  MemoryGraphView? _graph;
  String? _graphError;
  bool _graphLoading = false;

  // ── 文档 ────────────────────────────────────────────────
  List<LibraryDocument> _documents = const <LibraryDocument>[];
  LibrarySearchResults? _results;
  String? _docsError;
  bool _docsLoading = false;
  Timer? _debounce;

  @override
  void initState() {
    super.initState();
    _loadGraph();
    _loadDocuments();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  /// **重新读取** —— 四类一起重取。
  ///
  /// ⚠️ **这一格是上一刀留下的窟窿**：`MemoryNotifier` 只在**构造时**取
  /// 一次 ⇒ ⇒ 写进去的记忆**要重启 App 才看得到** ⇒ ⇒ 「屏上没有」
  /// 可能是**陈旧** ⇒ ⇒ ⇒ 这一页进得去、也重取得动 ⇒ ⇒ 「没有」不再
  /// 可能只是一份旧读数。
  Future<void> reloadAll() async {
    await Future.wait(<Future<void>>[
      ref.read(memoryNotifierProvider.notifier).loadMemories(),
      _loadGraph(),
      _loadDocuments(),
    ]);
  }

  Future<void> _loadGraph() async {
    setState(() {
      _graphLoading = true;
      _graphError = null;
    });
    try {
      final client = ref.read(encephalonClientProvider);
      final view = await client.fetchMemoryGraph();
      if (!mounted) return;
      setState(() {
        _graph = view;
        _graphLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _graphError = '$e';
        _graphLoading = false;
      });
    }
  }

  Future<void> _loadDocuments() async {
    setState(() {
      _docsLoading = true;
      _docsError = null;
    });
    try {
      final docs = await ref.read(documentsClientProvider).list(limit: 200);
      if (!mounted) return;
      setState(() {
        _documents = docs;
        _docsLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _docsError = '$e';
        _docsLoading = false;
      });
    }
  }

  /// 搜索（**防抖** —— 一次按键一次请求会把大脑打满）。
  void _onQueryChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () {
      _search(value);
    });
  }

  Future<void> _search(String query) async {
    final text = query.trim();
    if (text.isEmpty) {
      if (mounted) setState(() => _results = null);
      return;
    }
    setState(() => _docsLoading = true);
    try {
      final results = await ref.read(documentsClientProvider).search(text);
      if (!mounted) return;
      setState(() {
        _results = results;
        _docsLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _docsError = '$e';
        _docsLoading = false;
      });
    }
  }

  void _select(_ManageCategory category) {
    setState(() => _category = _category == category ? null : category);
    if (_category == _ManageCategory.graph && _graph == null) _loadGraph();
    if (_category == _ManageCategory.documents && _documents.isEmpty) {
      _loadDocuments();
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final memory = ref.watch(memoryNotifierProvider);
    final hot = memory.hotMemories.length;
    final cold = memory.coldMemories.length;
    // ⚠️ **记忆被整体改过（完全重置）⇒ 这一格缓存的图作废重取**（2026-12-05）。
    //   列表那一面不归这里管（重置那一格直接作废 `memoryNotifierProvider`）。
    ref.listen<int>(memoryGenerationProvider, (previous, next) {
      if (previous != next) _loadGraph();
    });

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  l10n.memoryManageTitle,
                  style: Theme.of(context).textTheme.titleSmall,
                ),
              ),
              TextButton.icon(
                onPressed: reloadAll,
                icon: const Icon(Icons.refresh, size: 16),
                label: Text(l10n.memoryManageReload),
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
          child: Text(
            l10n.memoryManageCounts(hot, cold),
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
          child: GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            // ⚠️ **固定行高**（不是 childAspectRatio）—— 按比例算的话，屏越宽
            // 卡越高 ⇒ ⇒ 四张卡会把**下面的明细区**挤出屏幕 ⇒ ⇒ 点开某一类
            // 却**看不见** ⇒ ⇒ **宽度不许决定高度**。
            mainAxisExtent: 76,
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            children: <Widget>[
              _categoryCard(
                l10n,
                icon: Icons.bolt_outlined,
                title: l10n.memoryManageHot,
                count: hot,
                hint: l10n.memoryManageHotHint,
                category: _ManageCategory.hot,
              ),
              _categoryCard(
                l10n,
                icon: Icons.ac_unit_outlined,
                title: l10n.memoryManageCold,
                count: cold,
                hint: l10n.memoryManageColdHint,
                category: _ManageCategory.cold,
              ),
              _categoryCard(
                l10n,
                icon: Icons.hub_outlined,
                title: l10n.memoryManageGraph,
                count: _graph?.nodesTotal ?? 0,
                hint: l10n.memoryManageGraphHint,
                category: _ManageCategory.graph,
              ),
              _categoryCard(
                l10n,
                icon: Icons.description_outlined,
                title: l10n.memoryManageDocuments,
                count: _documents.length,
                hint: l10n.memoryManageDocumentsHint,
                category: _ManageCategory.documents,
              ),
            ],
          ),
        ),
        const SizedBox(height: 8),
        Expanded(child: _detail(l10n)),
      ],
    );
  }

  Widget _categoryCard(
    AppLocalizations l10n, {
    required IconData icon,
    required String title,
    required int count,
    required String hint,
    required _ManageCategory category,
  }) {
    final active = _category == category;
    final theme = Theme.of(context);
    return InkWell(
      onTap: () => _select(category),
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: active
              ? AppColors.primary.withValues(alpha: 0.16)
              : theme.cardTheme.color,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: active
                ? AppColors.primary
                : theme.colorScheme.outlineVariant,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: <Widget>[
            Row(
              children: <Widget>[
                Icon(icon, size: 16),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    title,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                Text(
                  '$count',
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                // ⚠️ **这四张卡是点开才出明细的** —— 卡上得有「可以点」的样子
                // （2026-11-26 真机走查：以前一个箭头都没有 ⇒ ⇒ 写着
                // 「6 条冷记忆」却看不到任何一条 ⇒ ⇒ 用户只当它是一块
                // 只读的数字面板）。
                const SizedBox(width: 2),
                Icon(
                  active ? Icons.expand_more : Icons.chevron_right,
                  size: 16,
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              hint,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
      ),
    );
  }

  Widget _detail(AppLocalizations l10n) {
    switch (_category) {
      case null:
        // 还没选哪一类 ⇒ ⇒ 把「怎么往下走」说出来，而不是留一屏空白。
        // ⚠️ **空态要给出口**（2026-12-19 重设计）—— 旧版只有一行提示，
        //    数字全是 0 的时候下面一整屏空白。现在：提示 ＋ 「记忆从对话
        //    来」的一句话 ＋ 去对话的按钮。
        return Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                l10n.memoryManagePickHint,
                style: Theme.of(context).textTheme.bodySmall,
              ),
              const SizedBox(height: 12),
              Row(
                children: <Widget>[
                  Icon(
                    Icons.forum_outlined,
                    size: 16,
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      l10n.memoryManageFromChat,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              FilledButton.tonalIcon(
                onPressed: () => context.go(AppRoutes.chat),
                icon: const Icon(Icons.arrow_forward, size: 16),
                label: Text(l10n.memoryGoToChat),
              ),
            ],
          ),
        );
      case _ManageCategory.hot:
        return MemoryRowsPanel(
          layer: MemoryLayerFilter.hot,
          scrollable: true,
        );
      case _ManageCategory.cold:
        return MemoryRowsPanel(
          layer: MemoryLayerFilter.cold,
          scrollable: true,
        );
      case _ManageCategory.graph:
        return _graphDetail(l10n);
      case _ManageCategory.documents:
        return _documentsDetail(l10n);
    }
  }

  Widget _graphDetail(AppLocalizations l10n) {
    if (_graphLoading) {
      return const Center(child: CircularProgressIndicator());
    }
    final error = _graphError;
    if (error != null) {
      // ⚠️ **读不到就说读不到** —— 不画成「还没有节点」（那是两件事）。
      return _centered(
        icon: Icons.cloud_off_outlined,
        title: l10n.memoryGraphUnreadable,
        detail: error,
      );
    }
    final view = _graph;
    if (view == null) {
      return _centered(
        icon: Icons.hub_outlined,
        title: l10n.memoryGraphEmpty,
        detail: '',
      );
    }
    return ListView(
      padding: const EdgeInsets.all(16),
      children: <Widget>[
        GlassCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                l10n.memoryGraphCounts(
                  '${view.nodes.length}',
                  '${view.edges.length}',
                  '${view.nodesTotal}',
                ),
                style: Theme.of(context).textTheme.bodySmall,
              ),
              const SizedBox(height: 8),
              if (view.nodes.isNotEmpty) OntologyGraphView(graph: view),
            ],
          ),
        ),
        const SizedBox(height: 12),
        for (final node in view.nodes)
          ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.circle_outlined, size: 16),
            title: Text(node.shortName),
            subtitle: Text(node.nodeId),
          ),
      ],
    );
  }

  Widget _documentsDetail(AppLocalizations l10n) {
    final results = _results;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
      children: <Widget>[
        TextField(
          onChanged: _onQueryChanged,
          decoration: InputDecoration(
            hintText: l10n.memoryManageSearchHint,
            prefixIcon: const Icon(Icons.search),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
            ),
            filled: true,
          ),
        ),
        const SizedBox(height: 8),
        if (_docsError != null)
          Text(
            _docsError!,
            style: Theme.of(context).textTheme.bodySmall,
          )
        else if (_docsLoading)
          const Padding(
            padding: EdgeInsets.all(16),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (results != null)
          ..._searchSections(l10n, results)
        else
          ..._documentList(l10n),
      ],
    );
  }

  List<Widget> _searchSections(
    AppLocalizations l10n,
    LibrarySearchResults results,
  ) {
    if (results.isEmpty) {
      return <Widget>[
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 16),
          child: Text(
            l10n.memoryManageSearchEmpty,
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ),
      ];
    }
    final sections = <List<Widget>>[
      <Widget>[_sectionTitle(l10n.memoryManageSearchByName), ..._hits(results.keyword)],
      <Widget>[_sectionTitle(l10n.memoryManageSearchByContent), ..._hits(results.content)],
      <Widget>[_sectionTitle(l10n.memoryManageSearchByMeaning), ..._hits(results.vector)],
    ];
    return sections.expand((e) => e).toList();
  }

  Widget _sectionTitle(String text) => Padding(
    padding: const EdgeInsets.fromLTRB(0, 12, 0, 4),
    child: Text(text, style: Theme.of(context).textTheme.titleSmall),
  );

  List<Widget> _hits(List<LibraryDocumentHit> hits) {
    if (hits.isEmpty) {
      return <Widget>[
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Text(
            '-',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ),
      ];
    }
    return hits
        .map(
          (hit) => ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            title: Text(hit.document.name),
            subtitle: Text(
              '${hit.document.mime} · ${hit.score.toStringAsFixed(4)}',
            ),
          ),
        )
        .toList();
  }

  List<Widget> _documentList(AppLocalizations l10n) {
    if (_documents.isEmpty) {
      return <Widget>[
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 16),
          child: Text(
            l10n.memoryManageNoDocuments,
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ),
      ];
    }
    return _documents
        .map(
          (doc) => ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            leading: Icon(
              doc.isImage
                  ? Icons.image_outlined
                  : doc.isVideo
                  ? Icons.movie_outlined
                  : Icons.insert_drive_file_outlined,
              size: 18,
            ),
            title: Text(doc.name),
            subtitle: Text(
              '${doc.mime} · '
              '${_textSourceLabel(l10n, doc.textSource)} · '
              '${_vectorSourceLabel(l10n, doc.vectorSource)}',
            ),
          ),
        )
        .toList();
  }

  /// **「正文从哪来」** —— 逐档说，不合成一句「有正文」。
  String _textSourceLabel(AppLocalizations l10n, String? source) {
    switch (source) {
      case 'caller':
        return l10n.memoryManageTextSourceCaller;
      case 'bytes':
        return l10n.memoryManageTextSourceBytes;
      case 'ocr':
        return l10n.memoryManageTextSourceOcr;
      case 'vision':
        return l10n.memoryManageTextSourceVision;
      case 'none':
        return l10n.memoryManageTextSourceNone;
      default:
        // ⚠️ **没记来源 ≠ 没有正文** —— 这两件事在屏上要长得不一样。
        return l10n.memoryManageTextSourceUnknown;
    }
  }

  /// **「向量从哪来」** —— 哈希兜底那一档要说清「按意思找没有语义」。
  String _vectorSourceLabel(AppLocalizations l10n, String? source) {
    switch (source) {
      case 'embeddingModel':
        return l10n.memoryManageVectorSourceModel;
      case 'multimodalEmbeddingModel':
        return l10n.memoryManageVectorSourceMultimodal;
      case 'hashBagFallback':
        return l10n.memoryManageVectorSourceHashBag;
      default:
        return l10n.memoryManageVectorSourceUnknown;
    }
  }

  Widget _centered({
    required IconData icon,
    required String title,
    required String detail,
  }) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(icon, size: 40, color: Theme.of(context).colorScheme.outline),
            const SizedBox(height: 8),
            Text(title, textAlign: TextAlign.center),
            if (detail.isNotEmpty) ...<Widget>[
              const SizedBox(height: 4),
              Text(
                detail,
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ],
          ],
        ),
      ),
    );
  }
}
