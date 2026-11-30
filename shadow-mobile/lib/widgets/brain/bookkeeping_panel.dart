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

  @override
  void initState() {
    super.initState();
    // 首屏读**当前月**（端脑缺省也是当前月）。
    _load(null);
  }

  Future<void> _load(String? month) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final ledger = await ref
          .read(telencephalonClientProvider)
          .listBookkeepingEntries(month: month);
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
                  itemCount: entries.length,
                  itemBuilder: (context, index) {
                    final entry = entries[index] as Map<String, dynamic>;
                    return _EntryTile(
                      key: Key('bookkeeping-entry-${entry['id'] ?? index}'),
                      entry: entry,
                      l10n: l10n,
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

class _EntryTile extends StatelessWidget {
  const _EntryTile({super.key, required this.entry, required this.l10n});

  final Map<String, dynamic> entry;
  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final income = entry['direction'] == 'income';
    final merchant = entry['merchant'] as String?;
    final occurredAt = entry['occurredAt'] as String? ?? '';
    final category = entry['category'] as String?;
    final note = entry['note'] as String?;
    final currency = entry['currency'] as String? ?? '';
    final amount = (entry['amount'] as num?)?.toDouble() ?? 0;
    final directionText = income
        ? l10n.bookkeepingDirectionIncome
        : l10n.bookkeepingDirectionExpense;

    return GlassCard(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      child: Row(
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
    );
  }
}
