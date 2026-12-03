import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../screens/ontology_screen.dart' show ontologyClientProvider;
import '../../services/ontology_client.dart';

/// 「**本体浏览器**」—— 本体网络里的结构与数据的**通用**查看面。
///
/// ## 为什么要有这一面（2026-12-03）
///
/// 「记账」那一刀把账目写成了本体三元组（`bookkeeping:*` 主体 ＋
/// `bookkeeping_*` 谓词族）⇒ ⇒ 数据都在本体里，可看的面却是**按场景
/// 一页一页地长**（账目页、记忆页……）。用户裁定：**专门页面没必要**
/// —— 本体网络就是原数据 ⇒ ⇒ 一面通用查看器（结构 ＋ 数据 ＋ SQL）
/// 看**任何**写进本体的东西，此后新场景只需要新谓词，浏览面零新增。
///
/// ## 三面
///
/// ❶ **结构** —— schema 里的类／关系类型／属性类型 ＋ **出处**
///    （`builtin` 内置 ／ `taught` 用户教 ／ `imported` 导入）。
/// ❷ **数据** —— 三元组（主体／谓词前缀过滤 ＋ `offset` 分页）；
///    点一行看**实体剖面**（类 ＋ 属性 ＋ 关系，关系可以往下钻）。
/// ❸ **查询** —— 对本租户三元组表跑 SQL（海马体 `POST …/query`，
///    隔离是结构性的）。
///
/// ## 三态（**读不到 ≠ 没有**）
///
/// 本仓纪律：请求失败**不许**画成「还没有」⇒ ⇒ 各面**分开说**。
enum OntologyBrowserView { structure, data, query }

/// 每页拉多少条（请求 `+1` 条用来判「还有下一页」）。
const int _browserPageSize = 50;

class OntologyBrowserPanel extends ConsumerStatefulWidget {
  const OntologyBrowserPanel({super.key});

  @override
  ConsumerState<OntologyBrowserPanel> createState() =>
      _OntologyBrowserPanelState();
}

class _OntologyBrowserPanelState extends ConsumerState<OntologyBrowserPanel> {
  OntologyBrowserView _view = OntologyBrowserView.structure;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: SegmentedButton<OntologyBrowserView>(
            segments: <ButtonSegment<OntologyBrowserView>>[
              ButtonSegment<OntologyBrowserView>(
                value: OntologyBrowserView.structure,
                label: Text(l10n.ontologyBrowserTabStructure),
                icon: const Icon(Icons.account_tree_outlined, size: 16),
              ),
              ButtonSegment<OntologyBrowserView>(
                value: OntologyBrowserView.data,
                label: Text(l10n.ontologyBrowserTabData),
                icon: const Icon(Icons.table_chart_outlined, size: 16),
              ),
              ButtonSegment<OntologyBrowserView>(
                value: OntologyBrowserView.query,
                label: Text(l10n.ontologyBrowserTabQuery),
                icon: const Icon(Icons.terminal_outlined, size: 16),
              ),
            ],
            selected: <OntologyBrowserView>{_view},
            onSelectionChanged: (Set<OntologyBrowserView> picked) =>
                setState(() => _view = picked.first),
          ),
        ),
        Expanded(
          child: switch (_view) {
            OntologyBrowserView.structure => const _StructureView(),
            OntologyBrowserView.data => const _DataView(),
            OntologyBrowserView.query => const _QueryView(),
          },
        ),
      ],
    );
  }
}

// ── 结构 ─────────────────────────────────────────────────────────────

class _StructureView extends ConsumerWidget {
  const _StructureView();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final client = ref.watch(ontologyClientProvider);
    return FutureBuilder<OntologySchemaView>(
      future: client.getSchema(),
      builder: (
        BuildContext context,
        AsyncSnapshot<OntologySchemaView> snapshot,
      ) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          // ⚠️ **读不到就说读不到**（带上原因）——不许画成「还没有」。
          return _Notice(
            icon: Icons.cloud_off_outlined,
            title: l10n.memoryFactsUnreadable,
            detail: snapshot.error.toString(),
          );
        }
        final schema = snapshot.data!;
        final classes = _rowsOf(schema.classes);
        final relations = _rowsOf(schema.relations);
        final attributes = _rowsOf(schema.attributes);
        if (classes.isEmpty && relations.isEmpty && attributes.isEmpty) {
          return _Notice(
            icon: Icons.hub_outlined,
            title: l10n.memoryFactsEmpty,
            detail: '',
          );
        }
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
          children: <Widget>[
            _SchemaGroup(
              title: l10n.memoryFactsKindClass,
              rows: classes,
            ),
            _SchemaGroup(
              title: l10n.memoryFactsKindRelation,
              rows: relations,
            ),
            _SchemaGroup(
              title: l10n.memoryFactsKindAttribute,
              rows: attributes,
            ),
          ],
        );
      },
    );
  }

  static List<_SchemaRow> _rowsOf(Map<String, OntologySchemaEntry> entries) =>
      entries.entries
          .map(
            (MapEntry<String, OntologySchemaEntry> e) => _SchemaRow(
              id: e.key,
              label: e.value.label,
              sourceKind: e.value.sourceKind,
            ),
          )
          .toList()
        ..sort((_SchemaRow a, _SchemaRow b) => a.id.compareTo(b.id));
}

class _SchemaGroup extends StatelessWidget {
  const _SchemaGroup({required this.title, required this.rows});

  final String title;
  final List<_SchemaRow> rows;

  @override
  Widget build(BuildContext context) {
    if (rows.isEmpty) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Text(title, style: Theme.of(context).textTheme.labelSmall),
        for (final _SchemaRow entry in rows)
          ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            leading: Icon(_sourceIcon(entry.sourceKind), size: 18),
            title: Text(entry.label.isEmpty ? entry.id : entry.label),
            // ⚠️ **出处要看得见** ⇒ ⇒ 「内置」与「用户新增」在界面上**分得开**
            // （用户要问的正是这个）。
            subtitle: Text(
              '${entry.id} · ${_sourceLabel(l10n, entry.sourceKind)}',
            ),
          ),
      ],
    );
  }
}

// ── 数据 ─────────────────────────────────────────────────────────────

class _DataView extends ConsumerStatefulWidget {
  const _DataView();

  @override
  ConsumerState<_DataView> createState() => _DataViewState();
}

class _DataViewState extends ConsumerState<_DataView> {
  final TextEditingController _subject = TextEditingController();
  final TextEditingController _prefix = TextEditingController();

  List<OntologyTriple>? _rows;
  String? _error;
  bool _loading = false;
  int _offset = 0;
  bool _hasMore = false;

  @override
  void initState() {
    super.initState();
    // ⚠️ **进面即拉第一页** —— 数据面不许让用户面对一块空白（那长得像
    // 「没有数据」）；过滤条件变了之后仍由「查询」按钮显式触发。
    _load();
  }

  @override
  void dispose() {
    _subject.dispose();
    _prefix.dispose();
    super.dispose();
  }

  Future<void> _load({int offset = 0, bool append = false}) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final client = ref.read(ontologyClientProvider);
      // ⚠️ **多拉一条用来判「还有没有下一页」** —— 回包没有总数，
      // 拿 `limit+1` 长度对上限比一下就够了（展示时把多的那条截掉）。
      final rows = await client.listTriples(
        subject: _subject.text.trim(),
        predicatePrefix: _prefix.text.trim(),
        offset: offset,
        limit: _browserPageSize + 1,
      );
      if (!mounted) return;
      setState(() {
        _hasMore = rows.length > _browserPageSize;
        final page = rows.length > _browserPageSize
            ? rows.sublist(0, _browserPageSize)
            : rows;
        _rows = append ? [...?_rows, ...page] : page;
        _offset = offset;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loading = false;
        if (!append) _rows = null;
      });
    }
  }

  void _openEntity(String name) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (BuildContext sheetContext) => Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(sheetContext).viewInsets.bottom,
        ),
        child: DraggableScrollableSheet(
          expand: false,
          builder: (
            BuildContext context,
            ScrollController scrollController,
          ) =>
              _EntitySheet(
            name: name,
            scrollController: scrollController,
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
          child: Row(
            children: <Widget>[
              Expanded(
                child: TextField(
                  controller: _subject,
                  decoration: InputDecoration(
                    isDense: true,
                    border: const OutlineInputBorder(),
                    labelText: l10n.ontologyBrowserSubjectHint,
                  ),
                  onSubmitted: (_) => _load(),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: _prefix,
                  decoration: InputDecoration(
                    isDense: true,
                    border: const OutlineInputBorder(),
                    labelText: l10n.ontologyBrowserPrefixHint,
                  ),
                  onSubmitted: (_) => _load(),
                ),
              ),
              const SizedBox(width: 8),
              IconButton(
                onPressed: _loading ? null : () => _load(),
                icon: const Icon(Icons.search),
                tooltip: l10n.ontologyBrowserApply,
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Align(
            alignment: Alignment.centerLeft,
            child: ActionChip(
              avatar: const Icon(Icons.person_outline, size: 16),
              label: Text(l10n.memoryFactsMine),
              onPressed: () {
                // 「我的模型」＝ 用户实体（`user:{租户}`）身上的那几格。
                final tenant = ref.read(ontologyClientProvider).tenantId();
                _subject.text = 'user:$tenant';
                _prefix.clear();
                _load();
              },
            ),
          ),
        ),
        Expanded(child: _body(l10n)),
      ],
    );
  }

  Widget _body(AppLocalizations l10n) {
    if (_loading && _rows == null) {
      return const Center(child: CircularProgressIndicator());
    }
    final error = _error;
    if (error != null) {
      // ⚠️ **读不到就说读不到** —— 不许画成「还没有」。
      return _Notice(
        icon: Icons.cloud_off_outlined,
        title: l10n.memoryFactsUnreadable,
        detail: error,
      );
    }
    final rows = _rows;
    if (rows == null) {
      return const SizedBox.shrink();
    }
    if (rows.isEmpty) {
      return _Notice(
        icon: Icons.table_chart_outlined,
        title: l10n.ontologyBrowserEmpty,
        detail: '',
      );
    }
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
      children: <Widget>[
        for (final OntologyTriple t in rows)
          Card(
            margin: const EdgeInsets.symmetric(vertical: 4),
            child: ListTile(
              dense: true,
              leading: Icon(
                t.isRelation ? Icons.hub_outlined : Icons.tag_outlined,
                size: 18,
              ),
              title: Text(
                '${t.subject} · ${t.predicate}',
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.bodySmall,
              ),
              subtitle: Text(
                '${t.objectId} · ${_sourceLabel(l10n, t.sourceKind)}',
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
              onTap: () => _openEntity(t.subject),
            ),
          ),
        if (_hasMore)
          TextButton(
            onPressed: _loading
                ? null
                : () => _load(offset: _offset + _browserPageSize, append: true),
            child: Text(l10n.ontologyBrowserLoadMore),
          )
        else
          // ⚠️ **截断要如实** —— 一页装不下这件事不许悄悄发生。
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              l10n.ontologyBrowserTruncated,
              style: Theme.of(context).textTheme.bodySmall,
              textAlign: TextAlign.center,
            ),
          ),
      ],
    );
  }
}

// ── 实体剖面（底部抽屉）─────────────────────────────────────────────

class _EntitySheet extends ConsumerStatefulWidget {
  const _EntitySheet({required this.name, required this.scrollController});

  final String name;
  final ScrollController scrollController;

  @override
  ConsumerState<_EntitySheet> createState() => _EntitySheetState();
}

class _EntitySheetState extends ConsumerState<_EntitySheet> {
  late String _name = widget.name;
  OntologyEntityView? _view;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load(_name);
  }

  Future<void> _load(String name) async {
    setState(() {
      _error = null;
    });
    try {
      final view = await ref.read(ontologyClientProvider).getEntity(name);
      if (!mounted) return;
      setState(() {
        _name = name;
        _view = view;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _name = name;
        _error = '$e';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final view = _view;
    return ListView(
      controller: widget.scrollController,
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
      children: <Widget>[
        Row(
          children: <Widget>[
            Expanded(
              child: Text(
                l10n.ontologyBrowserEntityTitle,
                style: Theme.of(context).textTheme.titleSmall,
              ),
            ),
            IconButton(
              onPressed: () => Navigator.of(context).pop(),
              icon: const Icon(Icons.close, size: 18),
            ),
          ],
        ),
        Text(_name, style: Theme.of(context).textTheme.bodySmall),
        const SizedBox(height: 8),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Text(
              _error!,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          )
        else if (view == null)
          const Padding(
            padding: EdgeInsets.all(24),
            child: Center(child: CircularProgressIndicator()),
          )
        else ...<Widget>[
          if (view.classes.isNotEmpty) ...<Widget>[
            Text(
              l10n.ontologyBrowserEntityClasses,
              style: Theme.of(context).textTheme.labelSmall,
            ),
            Wrap(
              spacing: 6,
              children: <Widget>[
                for (final String c in view.classes) Chip(label: Text(c)),
              ],
            ),
            const SizedBox(height: 8),
          ],
          if (view.attributes.isNotEmpty) ...<Widget>[
            Text(
              l10n.ontologyBrowserEntityAttributes,
              style: Theme.of(context).textTheme.labelSmall,
            ),
            for (final OntologyTriple t in view.attributes)
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.tag_outlined, size: 16),
                title: Text(t.predicate),
                subtitle: Text(t.objectId),
              ),
          ],
          if (view.relations.isNotEmpty) ...<Widget>[
            Text(
              l10n.ontologyBrowserEntityRelations,
              style: Theme.of(context).textTheme.labelSmall,
            ),
            for (final OntologyTriple t in view.relations)
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.hub_outlined, size: 16),
                title: Text(t.predicate),
                subtitle: Text(t.objectId),
                // ⚠️ **关系可以往下钻** —— 点对象端实体切到它的剖面。
                onTap: () => _load(t.objectId),
              ),
          ],
          if (view.classes.isEmpty &&
              view.attributes.isEmpty &&
              view.relations.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Text(
                l10n.ontologyBrowserEmpty,
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ),
        ],
      ],
    );
  }
}

// ── 查询（SQL）───────────────────────────────────────────────────────

class _QueryView extends ConsumerStatefulWidget {
  const _QueryView();

  @override
  ConsumerState<_QueryView> createState() => _QueryViewState();
}

class _QueryViewState extends ConsumerState<_QueryView> {
  final TextEditingController _sql = TextEditingController();

  OntologyQueryResult? _result;
  String? _error;
  bool _loading = false;

  @override
  void dispose() {
    _sql.dispose();
    super.dispose();
  }

  Future<void> _run() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final result = await ref.read(ontologyClientProvider).query(_sql.text);
      if (!mounted) return;
      setState(() {
        _result = result;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _result = null;
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          TextField(
            controller: _sql,
            maxLines: 3,
            style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
            decoration: InputDecoration(
              isDense: true,
              border: const OutlineInputBorder(),
              labelText: l10n.ontologyBrowserTabQuery,
              // ⚠️ **列名写真的** —— 与海马体 `triples_to_batch` 逐字一致；
              // 猜出来的列名跑一次就知道是假的。
              helperText: l10n.ontologyBrowserSqlHint,
            ),
          ),
          const SizedBox(height: 8),
          FilledButton.tonalIcon(
            onPressed: _loading ? null : _run,
            icon: const Icon(Icons.play_arrow, size: 18),
            label: Text(l10n.ontologyBrowserSqlRun),
          ),
          const SizedBox(height: 8),
          Expanded(child: _resultBody(l10n)),
        ],
      ),
    );
  }

  Widget _resultBody(AppLocalizations l10n) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    final error = _error;
    if (error != null) {
      return _Notice(
        icon: Icons.cloud_off_outlined,
        title: l10n.memoryFactsUnreadable,
        detail: error,
      );
    }
    final result = _result;
    if (result == null) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Text(
          l10n.ontologyBrowserSqlRows(result.rowCount),
          style: Theme.of(context).textTheme.labelSmall,
        ),
        const SizedBox(height: 4),
        Expanded(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: SingleChildScrollView(
              child: Table(
                border: TableBorder.all(
                  color: Colors.grey.withValues(alpha: 0.35),
                ),
                defaultVerticalAlignment: TableCellVerticalAlignment.middle,
                children: <TableRow>[
                  TableRow(
                    decoration: BoxDecoration(
                      color: Colors.grey.withValues(alpha: 0.12),
                    ),
                    children: <Widget>[
                      for (final String c in result.columns)
                        Padding(
                          padding: const EdgeInsets.all(6),
                          child: Text(
                            c,
                            style: Theme.of(context).textTheme.labelSmall,
                          ),
                        ),
                    ],
                  ),
                  for (final List<String> row in result.rows)
                    TableRow(
                      children: <Widget>[
                        for (final String cellValue in row)
                          Padding(
                            padding: const EdgeInsets.all(6),
                            child: SizedBox(
                              width: 120,
                              child: Text(
                                cellValue,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: Theme.of(context).textTheme.bodySmall,
                              ),
                            ),
                          ),
                      ],
                    ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

// ── 出处徽章（与旧本体摘要面同一套词，搬进来共用）───────────────────

IconData _sourceIcon(String sourceKind) {
  switch (sourceKind) {
    case 'taught':
      return Icons.person_add_alt_outlined;
    case 'imported':
      return Icons.download_outlined;
    case 'builtin':
      return Icons.verified_outlined;
    default:
      return Icons.help_outline;
  }
}

String _sourceLabel(AppLocalizations l10n, String sourceKind) {
  switch (sourceKind) {
    case 'taught':
      return l10n.memoryFactsSourceTaught;
    case 'imported':
      return l10n.memoryFactsSourceImported;
    case 'builtin':
      return l10n.memoryFactsSourceBuiltin;
    default:
      return sourceKind;
  }
}

class _SchemaRow {
  final String id;
  final String label;
  final String sourceKind;

  const _SchemaRow({
    required this.id,
    required this.label,
    required this.sourceKind,
  });
}

/// 三态通知（**读不到 ≠ 没有**：图标＋一句话＋原因）。
class _Notice extends StatelessWidget {
  const _Notice({
    required this.icon,
    required this.title,
    required this.detail,
  });

  final IconData icon;
  final String title;
  final String detail;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 40, color: scheme.outline),
          const SizedBox(height: 10),
          Text(title, style: Theme.of(context).textTheme.titleSmall),
          if (detail.isNotEmpty) ...<Widget>[
            const SizedBox(height: 6),
            Text(
              detail,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ],
      ),
    );
  }
}
