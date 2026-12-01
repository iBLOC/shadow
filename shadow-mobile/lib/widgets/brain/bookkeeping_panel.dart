import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/telencephalon_provider.dart';
import '../empty_state.dart';
import '../glass_card.dart';
import '../chat/bookkeeping_summary.dart' show bookkeepingCategoryLabel;

/// **账目面板** —— 本体派生的记账视图（移动端）。
///
/// ⚠️ **这一面不自己算数**：月过滤、按币种汇总、月份列表全部来自端脑
/// `GET /shadow/v1/bookkeeping/entries`（从本体三元组派生）⇒ ⇒ 两端看到的
/// 是**同一份数字**；客户端只负责排版。
///
/// ⚠️ **读不出来就说真话**：没有账目是空态；端脑/海马体读失败是错误态
/// 并带原话 —— 两者不许混成一句「暂无数据」。
class BookkeepingPanel extends ConsumerStatefulWidget {
  const BookkeepingPanel({super.key});

  @override
  ConsumerState<BookkeepingPanel> createState() => _BookkeepingPanelState();
}

class _BookkeepingPanelState extends ConsumerState<BookkeepingPanel> {
  Map<String, dynamic>? _ledger;
  String? _error;
  bool _loading = true;
  String? _month;
  // 行内操作：哪一行在忙（删除/更正）＋ 那一次的原话失败（不与读失败混）。
  String? _busyId;
  String? _actionError;
  // **回收站那一面**（`deleted=1`）：只列软撤的账目，可恢复／可彻底删。
  bool _inBin = false;

  @override
  void initState() {
    super.initState();
    // 首屏读**当前月**（端脑缺省也是当前月）。
    _load(null);
  }

  Future<void> _load(String? month, {bool? deleted}) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final ledger = await ref
          .read(telencephalonClientProvider)
          .listBookkeepingEntries(
            month: month,
            deleted: deleted ?? _inBin,
          );
      if (!mounted) return;
      setState(() {
        _ledger = ledger;
        _month = ledger['month'] as String?;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      // 原话保留 —— 错误态原样展示（不塞进 l10n 插值）。
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  /// **撤回一笔**（硬删，行内已二次确认）—— 删完重读，数字只有派生那一份。
  Future<void> _deleteEntry(String id) async {
    setState(() {
      _busyId = id;
      _actionError = null;
    });
    try {
      await ref.read(telencephalonClientProvider).deleteBookkeepingEntry(id);
      await _load(_month);
    } catch (e) {
      if (!mounted) return;
      setState(() => _actionError = e.toString());
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  /// **恢复**一笔（把软撤标记撤掉 ⇒ 它回到正常那一面）。
  Future<void> _restoreEntry(String id) async {
    setState(() {
      _busyId = id;
      _actionError = null;
    });
    try {
      await ref.read(telencephalonClientProvider).restoreBookkeepingEntry(id);
      await _load(_month);
    } catch (e) {
      if (!mounted) return;
      setState(() => _actionError = e.toString());
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  /// **彻底抹掉**一笔（硬删、不可恢复；只给回收站里的「彻底删除」）。
  Future<void> _purgeEntry(String id) async {
    setState(() {
      _busyId = id;
      _actionError = null;
    });
    try {
      await ref.read(telencephalonClientProvider).purgeBookkeepingEntry(id);
      await _load(_month);
    } catch (e) {
      if (!mounted) return;
      setState(() => _actionError = e.toString());
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  /// **更正一笔**：先冲正原笔（写反向新笔、原笔不动），再记一条新的。
  Future<void> _correctEntry(
    Map<String, dynamic> entry,
    Map<String, dynamic> patch,
  ) async {
    final id = entry['id'] as String;
    final l10n = AppLocalizations.of(context)!;
    setState(() {
      _busyId = id;
      _actionError = null;
    });
    try {
      final client = ref.read(telencephalonClientProvider);
      await client.reverseBookkeepingEntry(
        id,
        clientEntryId: _bookkeepingUuidV4(),
        // 冲正笔落在**原日期**（同月配平）。
        occurredAt: entry['occurredAt'] as String?,
        note: '${l10n.bookkeepingReverses} $id',
      );
      await client.createBookkeepingEntry(<String, dynamic>{
        'clientEntryId': _bookkeepingUuidV4(),
        'direction': patch['direction'],
        'amount': patch['amount'],
        'currency': entry['currency'],
        if ((patch['merchant'] as String?)?.isNotEmpty == true)
          'merchant': patch['merchant'],
        'occurredAt': patch['occurredAt'],
        if ((patch['category'] as String?)?.isNotEmpty == true)
          'category': patch['category'],
        if ((patch['note'] as String?)?.isNotEmpty == true) 'note': patch['note'],
        if (entry['evidence'] != null) 'evidenceArtifactId': entry['evidence'],
      });
      await _load(_month);
    } catch (e) {
      if (!mounted) return;
      setState(() => _actionError = e.toString());
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final scheme = Theme.of(context).colorScheme;

    if (_loading && _ledger == null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: 12),
            Text(
              l10n.bookkeepingLoading,
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ],
        ),
      );
    }

    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: GlassCard(
            padding: const EdgeInsets.all(16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.bookkeepingLoadError,
                  key: const Key('bookkeeping-error'),
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: scheme.error,
                  ),
                ),
                const SizedBox(height: 6),
                // ⚠️ 原话逐字落在界面上（不许被词表吃掉）。
                Text(
                  _error!,
                  style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
                ),
                const SizedBox(height: 12),
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton(
                    onPressed: () => _load(_month),
                    child: Text(l10n.bookkeepingRetry),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    final ledger = _ledger;
    if (ledger == null) return const SizedBox.shrink();

    final summary = ledger['summary'] as List<dynamic>? ?? const <dynamic>[];
    final entries = ledger['entries'] as List<dynamic>? ?? const <dynamic>[];
    // ⚠️ **冲正笔折在原笔下面** ⇒ ⇒ 顶层只列「不是冲正笔」的那些。
    final topEntries = entries
        .where((e) => (e as Map)['reverses'] == null)
        .toList(growable: false);
    final months = <String>{
      ...(ledger['months'] as List<dynamic>? ?? const <dynamic>[])
          .whereType<String>(),
      if (_month != null) _month!,
    }.toList()
      ..sort((a, b) => b.compareTo(a));

    return Column(
      key: const Key('bookkeeping-panel'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: Row(
            children: [
              Text(
                l10n.bookkeepingMonth,
                style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
              ),
              const SizedBox(width: 8),
              DropdownButtonHideUnderline(
                child: DropdownButton<String>(
                  value: _month,
                  isDense: true,
                  items: [
                    for (final month in months)
                      DropdownMenuItem<String>(
                        value: month,
                        child: Text(
                          month,
                          style: TextStyle(
                            fontSize: 13,
                            color: scheme.onSurface,
                          ),
                        ),
                      ),
                  ],
                  onChanged: (value) {
                    if (value == null || value == _month) return;
                    setState(() => _month = value);
                    _load(value);
                  },
                ),
              ),
              const Spacer(),
              // ⚠️ **回收站**（2026-12-01）—— 删除是**软撤** ⇒ ⇒ 删错了能捞回来
              // ⇒ ⇒ 这一面只列软撤的账目，可恢复／可彻底删。
              TextButton(
                key: const Key('bookkeeping-bin-toggle'),
                onPressed: () {
                  setState(() => _inBin = !_inBin);
                  _load(_month);
                },
                child: Text(l10n.bookkeepingBin),
              ),
              IconButton(
                tooltip: l10n.bookkeepingRetry,
                onPressed: _loading ? null : () => _load(_month),
                icon: _loading
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.refresh, size: 20),
              ),
            ],
          ),
        ),
        if (summary.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (final raw in summary)
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: _SummaryPill(
                        row: raw as Map<String, dynamic>,
                        l10n: l10n,
                      ),
                    ),
                ],
              ),
            ),
          ),
        if (_actionError != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Text(
              '${l10n.bookkeepingActionFailed}: $_actionError',
              key: const Key('bookkeeping-action-error'),
              style: TextStyle(fontSize: 12, color: scheme.error),
            ),
          ),
        Expanded(
          child: entries.isEmpty
              ? EmptyState(
                  key: const Key('bookkeeping-empty'),
                  icon: Icons.receipt_long,
                  title: l10n.bookkeepingEmpty,
                  description: l10n.bookkeepingEmptyHint,
                  buttonLabel: l10n.bookkeepingGoChat,
                  onButtonPressed: () => context.go('/chat'),
                )
              : ListView.builder(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                  itemCount: topEntries.length,
                  itemBuilder: (context, index) {
                    final entry = topEntries[index] as Map<String, dynamic>;
                    final id = entry['id'] as String? ?? '$index';
                    // ⚠️ **冲正与原笔折成一组**（P2）—— 冲正笔不单独占一行。
                    final reversedBy = entry['reversedBy'] as String?;
                    final reversal = reversedBy == null
                        ? null
                        : entries
                            .cast<Map<String, dynamic>>()
                            .where((e) => e['id'] == reversedBy)
                            .firstOrNull;
                    return _EntryTile(
                      key: Key('bookkeeping-entry-$id'),
                      entry: entry,
                      reversal: reversal,
                      l10n: l10n,
                      busy: _busyId == entry['id'],
                      inBin: _inBin,
                      onDelete: _deleteEntry,
                      onCorrect: _correctEntry,
                      onRestore: _restoreEntry,
                      onPurge: _purgeEntry,
                    );
                  },
                ),
        ),
      ],
    );
  }
}

class _SummaryPill extends StatelessWidget {
  const _SummaryPill({required this.row, required this.l10n});

  final Map<String, dynamic> row;
  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final currency = row['currency'] as String? ?? '';
    final expense = (row['expense'] as num?)?.toDouble() ?? 0;
    final income = (row['income'] as num?)?.toDouble() ?? 0;
    final count = row['count'] as num? ?? 0;
    return GlassCard(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Text(
                currency,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: scheme.onSurface,
                ),
              ),
              const SizedBox(width: 8),
              Text(
                '$count ${l10n.bookkeepingCount}',
                style: TextStyle(fontSize: 11, color: scheme.onSurfaceVariant),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            '${l10n.bookkeepingExpense} ${expense.toStringAsFixed(2)}',
            style: TextStyle(fontSize: 12, color: scheme.error),
          ),
          Text(
            '${l10n.bookkeepingIncome} ${income.toStringAsFixed(2)}',
            style: TextStyle(fontSize: 12, color: scheme.tertiary),
          ),
          Text(
            '${l10n.bookkeepingBalance} ${(income - expense).toStringAsFixed(2)}',
            style: TextStyle(fontSize: 12, color: scheme.onSurface),
          ),
        ],
      ),
    );
  }
}

class _EntryTile extends StatefulWidget {
  const _EntryTile({
    super.key,
    required this.entry,
    required this.l10n,
    required this.busy,
    required this.inBin,
    required this.onDelete,
    required this.onCorrect,
    required this.onRestore,
    required this.onPurge,
    this.reversal,
  });

  final Map<String, dynamic> entry;
  final AppLocalizations l10n;
  final bool busy;
  /// 回收站那一面（只列软撤的账目）。
  final bool inBin;
  /// 与这一笔配对的**冲正笔**（原笔才有）—— 折成一组显示。
  final Map<String, dynamic>? reversal;
  final Future<void> Function(String id) onDelete;
  final Future<void> Function(
    Map<String, dynamic> entry,
    Map<String, dynamic> patch,
  )
  onCorrect;
  final Future<void> Function(String id) onRestore;
  final Future<void> Function(String id) onPurge;

  @override
  State<_EntryTile> createState() => _EntryTileState();
}

class _EntryTileState extends State<_EntryTile> {
  // 删除是**两步**（硬删不可恢复）；更正是**冲正＋新笔**（原笔保留）。
  bool _confirming = false;
  bool _editing = false;
  late String _direction;
  late final TextEditingController _amount;
  late final TextEditingController _merchant;
  late final TextEditingController _occurredAt;
  late final TextEditingController _category;
  late final TextEditingController _note;

  @override
  void initState() {
    super.initState();
    final entry = widget.entry;
    _direction = entry['direction'] == 'income' ? 'income' : 'expense';
    _amount = TextEditingController(
      text: ((entry['amount'] as num?)?.toDouble() ?? 0).toStringAsFixed(2),
    );
    _merchant = TextEditingController(text: entry['merchant'] as String? ?? '');
    _occurredAt = TextEditingController(
      text: entry['occurredAt'] as String? ?? '',
    );
    _category = TextEditingController(text: entry['category'] as String? ?? '');
    _note = TextEditingController(text: entry['note'] as String? ?? '');
  }

  @override
  void dispose() {
    _amount.dispose();
    _merchant.dispose();
    _occurredAt.dispose();
    _category.dispose();
    _note.dispose();
    super.dispose();
  }

  bool get _canSave {
    final amount = double.tryParse(_amount.text.trim());
    return amount != null &&
        amount.isFinite &&
        amount > 0 &&
        _occurredAt.text.trim().isNotEmpty;
  }

  void _save() {
    if (!_canSave) return;
    widget.onCorrect(widget.entry, <String, dynamic>{
      'direction': _direction,
      'amount': double.parse(_amount.text.trim()),
      'merchant': _merchant.text.trim(),
      'occurredAt': _occurredAt.text.trim(),
      'category': _category.text.trim(),
      'note': _note.text.trim(),
    });
    setState(() => _editing = false);
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final l10n = widget.l10n;
    final entry = widget.entry;
    final income = entry['direction'] == 'income';
    final merchant = entry['merchant'] as String?;
    final occurredAt = entry['occurredAt'] as String? ?? '';
    final category = entry['category'] as String?;
    final note = entry['note'] as String?;
    final reverses = entry['reverses'] as String?;
    final currency = entry['currency'] as String? ?? '';
    final amount = (entry['amount'] as num?)?.toDouble() ?? 0;
    final directionText = income
        ? l10n.bookkeepingDirectionIncome
        : l10n.bookkeepingDirectionExpense;

    return GlassCard(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: (income ? scheme.tertiary : scheme.error).withValues(
                    alpha: 0.12,
                  ),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  directionText,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: income ? scheme.tertiary : scheme.error,
                  ),
                ),
              ),
              if (reverses != null) ...[
                const SizedBox(width: 6),
                Container(
                  key: const Key('bookkeeping-reverses'),
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                  decoration: BoxDecoration(
                    border: Border.all(color: scheme.outlineVariant),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    l10n.bookkeepingReverses,
                    style: TextStyle(
                      fontSize: 10,
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                ),
              ],
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      merchant?.isNotEmpty == true ? merchant! : '—',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w500,
                        color: scheme.onSurface,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      [
                        occurredAt,
                        bookkeepingCategoryLabel(l10n, category),
                        if (note != null && note.isNotEmpty) note,
                      ].join(' · '),
                      style: TextStyle(
                        fontSize: 11,
                        color: scheme.onSurfaceVariant,
                      ),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Text(
                '${income ? '+' : '−'}${amount.toStringAsFixed(2)} $currency',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: income ? scheme.tertiary : scheme.error,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ],
          ),
          Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              if (widget.inBin)
                // 回收站那一面：恢复（撤回软撤标记）／彻底删除（硬删）。
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    TextButton(
                      key: const Key('bookkeeping-restore'),
                      onPressed: widget.busy
                          ? null
                          : () => widget.onRestore(widget.entry['id'] as String),
                      child: Text(l10n.bookkeepingRestore),
                    ),
                    TextButton(
                      key: const Key('bookkeeping-purge'),
                      onPressed: widget.busy
                          ? null
                          : () => widget.onPurge(widget.entry['id'] as String),
                      child: Text(
                        l10n.bookkeepingPurge,
                        style: TextStyle(color: scheme.error),
                      ),
                    ),
                  ],
                )
              else
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    TextButton(
                      key: const Key('bookkeeping-correct'),
                      onPressed: widget.busy || _editing
                          ? null
                          : () => setState(() {
                              _confirming = false;
                              _editing = true;
                            }),
                      child: Text(l10n.bookkeepingCorrect),
                    ),
                    TextButton(
                      key: const Key('bookkeeping-delete'),
                      onPressed: widget.busy || _confirming
                          ? null
                          : () => setState(() {
                              _editing = false;
                              _confirming = true;
                            }),
                      child: Text(
                        l10n.bookkeepingDelete,
                        style: TextStyle(color: scheme.error),
                      ),
                    ),
                  ],
                ),
            ],
          ),
          if (_confirming)
            Column(
              key: const Key('bookkeeping-delete-confirm'),
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.bookkeepingDeleteConfirm,
                  style: TextStyle(fontSize: 12, color: scheme.error),
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    FilledButton(
                      key: const Key('bookkeeping-delete-yes'),
                      onPressed: widget.busy
                          ? null
                          : () => widget.onDelete(entry['id'] as String),
                      child: Text(l10n.bookkeepingDeleteYes),
                    ),
                    const SizedBox(width: 8),
                    TextButton(
                      onPressed: () => setState(() => _confirming = false),
                      child: Text(l10n.bookkeepingCancel),
                    ),
                  ],
                ),
              ],
            ),
          if (_editing) ...[
            // 锚：更正表单在（判据按这个 key 找它）。
            const SizedBox(
              key: Key('bookkeeping-correct-form'),
              height: 6,
            ),
            Row(
              children: [
                DropdownButton<String>(
                  value: _direction,
                  isDense: true,
                  items: [
                    DropdownMenuItem(
                      value: 'expense',
                      child: Text(l10n.bookkeepingDirectionExpense),
                    ),
                    DropdownMenuItem(
                      value: 'income',
                      child: Text(l10n.bookkeepingDirectionIncome),
                    ),
                  ],
                  onChanged: (value) =>
                      setState(() => _direction = value ?? _direction),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    key: const Key('bookkeeping-correct-amount'),
                    controller: _amount,
                    keyboardType:
                        const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(isDense: true),
                  ),
                ),
                const SizedBox(width: 6),
                Text(currency, style: const TextStyle(fontSize: 12)),
              ],
            ),
            const SizedBox(height: 6),
            TextField(
              key: const Key('bookkeeping-correct-merchant'),
              controller: _merchant,
              decoration: InputDecoration(
                isDense: true,
                labelText: l10n.bookkeepingMerchant,
              ),
            ),
            const SizedBox(height: 6),
            TextField(
              key: const Key('bookkeeping-correct-date'),
              controller: _occurredAt,
              decoration: const InputDecoration(isDense: true),
            ),
            const SizedBox(height: 6),
            TextField(
              key: const Key('bookkeeping-correct-category'),
              controller: _category,
              decoration: InputDecoration(
                isDense: true,
                labelText: l10n.bookkeepingCategoryLabel,
              ),
            ),
            const SizedBox(height: 6),
            TextField(
              key: const Key('bookkeeping-correct-note'),
              controller: _note,
              decoration: InputDecoration(
                isDense: true,
                labelText: l10n.bookkeepingNote,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              l10n.bookkeepingCorrectHint,
              style: TextStyle(fontSize: 10, color: scheme.onSurfaceVariant),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: () => setState(() => _editing = false),
                  child: Text(l10n.bookkeepingCancel),
                ),
                const SizedBox(width: 8),
                FilledButton(
                  key: const Key('bookkeeping-correct-save'),
                  onPressed: widget.busy || !_canSave ? null : _save,
                  child: Text(l10n.bookkeepingSave),
                ),
              ],
            ),
          ],
          // ⚠️ **冲正笔折在原笔下面**（P2）—— 一组两笔。
          if (widget.reversal != null)
            Padding(
              padding: const EdgeInsets.only(left: 24, top: 4),
              child: Row(
                key: const Key('bookkeeping-reversal-pair'),
                children: [
                  Text(
                    l10n.bookkeepingReverses,
                    style: TextStyle(fontSize: 10, color: scheme.onSurfaceVariant),
                  ),
                  const SizedBox(width: 6),
                  Text(
                    '${widget.reversal!['direction'] == 'income' ? l10n.bookkeepingDirectionIncome : l10n.bookkeepingDirectionExpense} '
                    '${((widget.reversal!['amount'] as num?)?.toDouble() ?? 0).toStringAsFixed(2)} '
                    '${widget.reversal!['currency'] ?? ''}',
                    style: TextStyle(fontSize: 10, color: scheme.onSurfaceVariant),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// 生成一个 v4 UUID（冲正笔的幂等键；与工具层同一个姿势，不引新依赖）。
String _bookkeepingUuidV4() {
  final rng = Random.secure();
  final bytes = List<int>.generate(16, (_) => rng.nextInt(256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  String hex(int b) => b.toRadixString(16).padLeft(2, '0');
  final h = bytes.map(hex).join();
  return '${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-'
      '${h.substring(16, 20)}-${h.substring(20)}';
}
