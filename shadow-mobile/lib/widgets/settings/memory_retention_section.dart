import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/telencephalon_provider.dart';

/// **记忆保留**设置 —— 「多久之后自动忘记」。
///
/// ⚠️ **真相源是端脑的配置中心**（`memory` 段 / `retention_days`），不是 App
/// 本地配置 ⇒ ⇒ 桌面端同一张卡片写的是同一份东西 ⇒ ⇒ 两端不会各说一套。
///
/// ⚠️ **两层语义，界面上必须分开说**（否则用户以为「保存了就等于删了」）：
///   1. **立刻**：过了保留期的记忆**不再被想起**（召回面与记忆列表都筛）；
///   2. **下一轮清扫**：那些行**从盘上删掉**（默认一小时一轮）。
///
/// ⚠️ **留空 ＝ 永不自动忘记** —— 那是**从前的行为**（不给已经在用的用户添
/// 行为变化）；端脑那边对 0／负数／非法值也一律回落「永不过期」。
class MemoryRetentionSection extends ConsumerStatefulWidget {
  const MemoryRetentionSection({super.key});

  @override
  ConsumerState<MemoryRetentionSection> createState() =>
      _MemoryRetentionSectionState();
}

const _section = 'memory';
const _keyRetentionDays = 'retention_days';

class _MemoryRetentionSectionState
    extends ConsumerState<MemoryRetentionSection> {
  final _days = TextEditingController();
  bool _loading = true;
  bool _saving = false;
  bool _configured = false;
  String? _unreadable;
  String? _error;
  String? _savedNote;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _days.dispose();
    super.dispose();
  }

  /// 配置那一格 → 输入框文本（`0`／缺失 ＝ 空 ＝ 永不自动忘记）。
  static String _textOf(List<dynamic> entries) {
    for (final e in entries) {
      if (e is Map && e['key'] == _keyRetentionDays) {
        final v = e['value'];
        final n = v is num ? v.toInt() : int.tryParse('${v ?? ''}'.trim());
        if (n == null || n <= 0) return '';
        return '$n';
      }
    }
    return '';
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _unreadable = null;
    });
    try {
      final client = ref.read(telencephalonClientProvider);
      final view = await client.configSection(_section);
      final entries = (view['entries'] as List?) ?? const [];
      if (!mounted) return;
      final text = _textOf(entries);
      setState(() {
        _configured = text.isNotEmpty;
        _days.text = text;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        // ⚠️ **读不到 ≠ 没配过** —— 503（控制面没连上）不许画成「未启用」。
        _unreadable = '$e';
        _loading = false;
      });
    }
  }

  /// ⚠️ **非法输入就地拒绝**（不许「写下去再说」）—— 端脑会回落永不过期，但
  /// 让用户以为「设了 3 天」而其实没设，比直接说「填错了」糟。
  String? _validate(AppLocalizations l10n) {
    final raw = _days.text.trim();
    if (raw.isEmpty) return null;
    final n = int.tryParse(raw);
    if (n == null || n <= 0) return l10n.memoryRetentionInvalid;
    if (n > 3650) return l10n.memoryRetentionTooLarge;
    return null;
  }

  Future<void> _save() async {
    final l10n = AppLocalizations.of(context)!;
    final problem = _validate(l10n);
    if (problem != null) {
      setState(() {
        _error = problem;
        _savedNote = null;
      });
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
      _savedNote = null;
    });
    try {
      final client = ref.read(telencephalonClientProvider);
      final raw = _days.text.trim();
      if (raw.isEmpty) {
        // 空 ＝ 永不自动忘记 ⇒ 把这一格**删掉**（缺省就是永不过期）。
        await client.deleteConfig(_section, _keyRetentionDays);
      } else {
        await client.putConfig(_section, _keyRetentionDays, int.parse(raw));
      }
      if (!mounted) return;
      setState(() {
        _saving = false;
        _savedNote = l10n.memoryRetentionSaved;
      });
      await _load();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = '$e';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final scheme = Theme.of(context).colorScheme;

    if (_loading) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: Center(child: CircularProgressIndicator()),
      );
    }

    if (_unreadable != null) {
      return Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
          Text(
            l10n.memoryRetentionTitle,
            style: TextStyle(
              fontWeight: FontWeight.w600,
              fontSize: 14,
              color: scheme.onSurface,
            ),
          ),
          const SizedBox(height: 4),
          const SizedBox(height: 4),
            Row(
              children: [
                Icon(Icons.cloud_off_outlined, size: 18, color: scheme.error),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    l10n.memoryRetentionUnreadable,
                    style: TextStyle(
                      fontWeight: FontWeight.w600,
                      color: scheme.onSurface,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              _unreadable!,
              style: TextStyle(fontSize: 11, color: scheme.onSurfaceVariant),
            ),
            const SizedBox(height: 8),
            TextButton(onPressed: _load, child: Text(l10n.memoryStorageRetry)),
          ],
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l10n.memoryRetentionTitle,
            style: TextStyle(
              fontWeight: FontWeight.w600,
              fontSize: 14,
              color: scheme.onSurface,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            l10n.memoryRetentionDesc,
            style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: _configured
                      ? scheme.secondaryContainer
                      : scheme.surfaceContainerHighest,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  _configured
                      ? l10n.memoryRetentionEnabled
                      : l10n.memoryRetentionDisabled,
                  style: TextStyle(fontSize: 11, color: scheme.onSurface),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  l10n.memoryRetentionEmptyMeansNever,
                  style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: TextField(
                  controller: _days,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(
                    labelText: l10n.memoryRetentionTitle,
                    hintText: l10n.memoryRetentionPlaceholder,
                  ),
                  onChanged: (_) => setState(() {
                    _savedNote = null;
                    _error = null;
                  }),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton(
                onPressed: _saving ? null : _save,
                child: _saving
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Text(l10n.memoryRetentionSave),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            l10n.memoryRetentionTakesEffect,
            style: TextStyle(fontSize: 11, color: scheme.onSurfaceVariant),
          ),
          if (_error != null) ...[
            const SizedBox(height: 6),
            Text(
              _error!,
              style: TextStyle(fontSize: 12, color: scheme.error),
            ),
          ],
          if (_savedNote != null) ...[
            const SizedBox(height: 6),
            Text(
              _savedNote!,
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ],
        ],
      ),
    );
  }
}
