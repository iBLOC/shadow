import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../screens/ontology_screen.dart';
import '../../services/ontology_client.dart';

/// 「**本体**」那一面 —— **我的模型** ＋ **本体模型**（2026-11-24）。
///
/// ## 这一面为什么要有（它是「用户的模型变成内置本体模型」的**看得见**那一半）
///
/// ⚠️ 服务端那一半已经落地：用户说出的明确事实 ⇒ ⇒ 落成**一条本体三元组**
/// （主体＝`user:{租户}`）⇒ ⇒ 且**属性不存在就新增**（schema 里多出一条）。
/// ⇒ ⇒ 但**本体那张脸此前没有界面** ⇒ ⇒ 事实落了**没人看见**⇒ ⇒
/// ⇒ 「用户的模型已经变成内置本体模型」这句话**仍然只对盘上成立**。
///
/// ⇒ ⇒ 这一面摆两样东西：
///
/// ❶ **我的模型** —— 用户实体（`user:{租户}`）**身上的属性**（姓名／生日／
/// 爱好…）⇒ ⇒ 那是「用户自己那些模型」。
///
/// ❷ **本体模型** —— schema 里的**类／关系类型／属性类型** **＋ 它们的出处**
/// （`builtin` 内置 ／ `taught` 用户新增 ／ `imported` 外部导入）⇒ ⇒
/// ⇒ 那一栏**就是**用户说的「内置本体模型 ＋ 用户新增的模型」。
///
/// ## ⚠️ 出厂那一层是**通用骨架**（2026-11-24）
///
/// ⚠️ 「记忆应该是通用的，『爱好』我只是举个例子」⇒ ⇒ 出厂给的是**容器**
/// （类：人／组织／地点／事件／设备；关系类型：位于／属于／参与／关联）
/// ⇒ ⇒ 用户教的具体属性（姓名／爱好／职业…）**一律**是「用户新增」
/// ⇒ ⇒ **那一栏接纳任何词**。
///
/// ## 三态（**读不到 ≠ 没有**）
///
/// ⚠️ 本仓的纪律：请求失败**不许**画成「还没有」⇒ ⇒ 两边**分开说**。
class OntologyFactsPanel extends ConsumerWidget {
  const OntologyFactsPanel({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final client = ref.watch(ontologyClientProvider);
    return FutureBuilder<_Facts>(
      future: _load(client),
      builder: (BuildContext context, AsyncSnapshot<_Facts> snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Padding(
            padding: EdgeInsets.all(24),
            child: Center(child: CircularProgressIndicator()),
          );
        }
        if (snapshot.hasError) {
          // ⚠️ **读不到就说读不到**（带上原因）——不许画成「还没有」。
          return _Notice(
            icon: Icons.cloud_off_outlined,
            title: l10n.memoryFactsUnreadable,
            detail: snapshot.error.toString(),
          );
        }
        final facts = snapshot.data!;
        if (facts.mine.isEmpty && facts.schemaRows == 0) {
          return _Notice(
            icon: Icons.hub_outlined,
            title: l10n.memoryFactsEmpty,
            detail: '',
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            if (facts.mine.isNotEmpty) ...<Widget>[
              Text(
                l10n.memoryFactsMine,
                style: Theme.of(context).textTheme.titleSmall,
              ),
              const SizedBox(height: 6),
              for (final _FactRow row in facts.mine)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.person_outline, size: 18),
                  title: Text(row.predicate),
                  subtitle: Text(row.value),
                ),
              const SizedBox(height: 12),
            ],
            Text(
              l10n.memoryFactsSchema,
              style: Theme.of(context).textTheme.titleSmall,
            ),
            const SizedBox(height: 6),
            if (facts.schemaRows == 0)
              Text(
                l10n.memoryFactsSchemaEmpty,
                style: Theme.of(context).textTheme.bodySmall,
              ),
            // ⚠️ **三类**（类／关系类型／属性类型）⇒ ⇒ 出厂骨架那几格与用户
            // 教的那几格在界面上**分得开**。
            _SchemaGroup(
              title: l10n.memoryFactsKindClass,
              rows: facts.classes,
              sourceIcon: _sourceIcon,
              sourceLabel: _sourceLabel,
            ),
            _SchemaGroup(
              title: l10n.memoryFactsKindRelation,
              rows: facts.relations,
              sourceIcon: _sourceIcon,
              sourceLabel: _sourceLabel,
            ),
            _SchemaGroup(
              title: l10n.memoryFactsKindAttribute,
              rows: facts.attributes,
              sourceIcon: _sourceIcon,
              sourceLabel: _sourceLabel,
            ),
          ],
        );
      },
    );
  }

  static Future<_Facts> _load(OntologyClient client) async {
    // ⚠️ **两条都要**：schema（哪些类型存在）＋ triples（用户的事实）。
    // 一条失败就整体失败 ⇒ ⇒ 「读不到」那句话是**真的**读不到。
    final schema = await client.getSchema();
    final triples = await client.listTriples();
    final tenant = client.tenantId();
    final mine = triples
        .where((OntologyTriple t) => t.subject == 'user:$tenant')
        .map(
          (OntologyTriple t) => _FactRow(
            predicate: t.predicate,
            value: t.objectId,
          ),
        )
        .toList();
    List<_AttributeRow> rowsOf(Map<String, OntologySchemaEntry> entries) =>
        entries.entries
            .map(
              (MapEntry<String, OntologySchemaEntry> e) => _AttributeRow(
                id: e.key,
                label: e.value.label,
                sourceKind: e.value.sourceKind,
              ),
            )
            .toList()
          ..sort((_AttributeRow a, _AttributeRow b) => a.id.compareTo(b.id));
    final classes = rowsOf(schema.classes);
    final relations = rowsOf(schema.relations);
    final attributes = rowsOf(schema.attributes);
    return _Facts(
      mine: mine,
      classes: classes,
      relations: relations,
      attributes: attributes,
      triples: triples,
    );
  }

  static IconData _sourceIcon(String sourceKind) {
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

  static String _sourceLabel(AppLocalizations l10n, String sourceKind) {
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
}

/// 一组 schema 条目（类／关系类型／属性类型）—— 空组**不占位**。
class _SchemaGroup extends StatelessWidget {
  const _SchemaGroup({
    required this.title,
    required this.rows,
    required this.sourceIcon,
    required this.sourceLabel,
  });

  final String title;
  final List<_AttributeRow> rows;
  final IconData Function(String) sourceIcon;
  final String Function(AppLocalizations, String) sourceLabel;

  @override
  Widget build(BuildContext context) {
    if (rows.isEmpty) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Text(title, style: Theme.of(context).textTheme.labelSmall),
        for (final _AttributeRow entry in rows)
          ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            leading: Icon(sourceIcon(entry.sourceKind), size: 18),
            title: Text(entry.label.isEmpty ? entry.id : entry.label),
            // ⚠️ **出处要看得见** ⇒ ⇒ 「内置」与「用户新增」在界面上**分得开**
            // （用户要问的正是这个）。
            subtitle: Text(
              '${entry.id} · ${sourceLabel(l10n, entry.sourceKind)}',
            ),
          ),
      ],
    );
  }
}

class _Facts {
  final List<_FactRow> mine;
  final List<_AttributeRow> classes;
  final List<_AttributeRow> relations;
  final List<_AttributeRow> attributes;
  final List<OntologyTriple> triples;

  int get schemaRows => classes.length + relations.length + attributes.length;

  const _Facts({
    required this.mine,
    required this.classes,
    required this.relations,
    required this.attributes,
    required this.triples,
  });
}

class _FactRow {
  final String predicate;
  final String value;

  const _FactRow({required this.predicate, required this.value});
}

class _AttributeRow {
  final String id;
  final String label;
  final String sourceKind;

  const _AttributeRow({
    required this.id,
    required this.label,
    required this.sourceKind,
  });
}

class _Notice extends StatelessWidget {
  final IconData icon;
  final String title;
  final String detail;

  const _Notice({
    required this.icon,
    required this.title,
    required this.detail,
  });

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
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ],
      ),
    );
  }
}
