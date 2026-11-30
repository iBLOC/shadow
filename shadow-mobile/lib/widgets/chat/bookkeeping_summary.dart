import 'package:flutter/material.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../services/client_tools/client_tool_registry.dart';

/// **记账卡片的结构化摘要** —— 用户点「允许」之前要看清这一笔。
///
/// ⚠️ 通用工具卡把参数按 `key: value` 摊开（前 4 条）⇒ ⇒ 用户看到的是
/// `direction: expense` 这种协议字节 ⇒ ⇒ 「要记的是哪一笔」反而看不清。
/// 这一块只做一件事：把金额/商家/时间/分类摆成**人话**。
///
/// ⚠️ **缺必填 ⇒ 卡片点名缺哪格**，父卡片把「允许」按灰（见
/// [bookkeepingMissingFields]）—— 不许让用户批准一张注定失败的账。
class BookkeepingSummary extends StatelessWidget {
  const BookkeepingSummary({super.key, required this.call, required this.l10n});

  final ToolCallModel call;
  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final args = call.args;
    final direction = _text(args['direction'])?.toLowerCase();
    final amount = _amount(args['amount']);
    final currency = _text(args['currency'])?.toUpperCase() ?? 'CNY';
    final occurredAt =
        _text(args['occurred_at']) ?? _text(args['occurredAt']);
    final merchant = _text(args['merchant']);
    final category = _text(args['category'])?.toLowerCase();
    final note = _text(args['note']);
    final missing = bookkeepingMissingFields(args);
    final entryId = _entryId(call.result);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 8),
        Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            _DirectionChip(direction: direction, l10n: l10n),
            const Spacer(),
            Text(
              amount == null
                  ? '—'
                  : '${amount.toStringAsFixed(2)} $currency',
              style: TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.w600,
                color: scheme.onSurface,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
        ),
        if (occurredAt != null) ...[
          const SizedBox(height: 4),
          Text(
            occurredAt,
            style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
          ),
        ],
        const SizedBox(height: 6),
        _row(scheme, l10n.bookkeepingCardMerchant, merchant ?? '—'),
        _row(
          scheme,
          l10n.bookkeepingCardCategory,
          bookkeepingCategoryLabel(l10n, category),
        ),
        if (note != null) _row(scheme, l10n.bookkeepingCardNote, note),
        if (entryId != null)
          _row(scheme, l10n.bookkeepingCardEntryId, entryId, mono: true),
        if (call.status == ToolCallStatus.awaitingApproval &&
            missing.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(
            '${l10n.bookkeepingCardMissing}${missing.join(', ')}',
            style: TextStyle(fontSize: 12, color: scheme.error),
          ),
        ],
      ],
    );
  }

  Widget _row(
    ColorScheme scheme,
    String label,
    String value, {
    bool mono = false,
  }) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 64,
            child: Text(
              label,
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: TextStyle(
                fontSize: 12,
                color: scheme.onSurface,
                fontFamily: mono ? 'monospace' : null,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _DirectionChip extends StatelessWidget {
  const _DirectionChip({required this.direction, required this.l10n});

  final String? direction;
  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final income = direction == 'income';
    final label = income
        ? l10n.bookkeepingDirectionIncome
        : l10n.bookkeepingDirectionExpense;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: (income ? scheme.tertiary : scheme.error).withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: income ? scheme.tertiary : scheme.error,
        ),
      ),
    );
  }
}

/// 缺哪几格 —— 与端脑 `Validated::new` 的必填三格同一口径。
///
/// ⚠️ 父卡片用它在**批准之前**把按钮按灰 ⇒ ⇒ 不许批准一张注定失败的账。
Set<String> bookkeepingMissingFields(Map<String, dynamic> args) {
  final missing = <String>{};
  final direction = _text(args['direction'])?.toLowerCase();
  if (direction != 'expense' && direction != 'income') {
    missing.add('direction');
  }
  if (_amount(args['amount']) == null) missing.add('amount');
  if ((_text(args['occurred_at']) ?? _text(args['occurredAt'])) == null) {
    missing.add('occurred_at');
  }
  return missing;
}

/// 分类 id → 人话（固定词表，与端脑 `CATEGORIES` 一致）。
String bookkeepingCategoryLabel(AppLocalizations l10n, String? category) {
  switch (category) {
    case 'food':
      return l10n.bookkeepingCatFood;
    case 'transport':
      return l10n.bookkeepingCatTransport;
    case 'shopping':
      return l10n.bookkeepingCatShopping;
    case 'housing':
      return l10n.bookkeepingCatHousing;
    case 'entertainment':
      return l10n.bookkeepingCatEntertainment;
    case 'medical':
      return l10n.bookkeepingCatMedical;
    case 'education':
      return l10n.bookkeepingCatEducation;
    case 'salary':
      return l10n.bookkeepingCatSalary;
    case 'red_packet':
      return l10n.bookkeepingCatRedPacket;
    case 'refund':
      return l10n.bookkeepingCatRefund;
    case 'other':
      return l10n.bookkeepingCatOther;
    default:
      return category ?? l10n.bookkeepingCatOther;
  }
}

String? _text(Object? value) {
  if (value is! String) return null;
  final trimmed = value.trim();
  return trimmed.isEmpty ? null : trimmed;
}

double? _amount(Object? value) {
  final raw = value is num
      ? value.toDouble()
      : double.tryParse(value?.toString() ?? '');
  if (raw == null || !raw.isFinite || raw <= 0) return null;
  return raw;
}

String? _entryId(Object? result) {
  if (result is! Map) return null;
  final entry = result['entry'];
  if (entry is Map) {
    final id = entry['id'];
    if (id is String && id.isNotEmpty) return id;
  }
  final id = result['id'];
  return id is String && id.isNotEmpty ? id : null;
}
