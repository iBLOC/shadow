import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../generated/l10n/app_localizations.dart';
import '../providers/log_provider.dart';
import '../services/error_exit.dart';
import '../services/error_reporter.dart';
import '../services/log_service.dart';

/// **系统日志页**（路由 /logs）。
///
/// ## ⚠️ 这一页以前装的是**编造的示例日志**
///
/// `_init()` 里硬塞了三条（「大脑启动成功」／「数据库超时」／「连不上
/// 海马体」）⇒ ⇒ 用户点进来看见的是**假数据**⇒ ⇒ 「日志页有内容」
/// 这件事**与真相无关**⇒ ⇒ 真机上一头雾水 ⇒ ⇒ 「界面说谎」的老毛病。
///
/// ⇒ 这一刀改成**只读日志面**（LogService，与设置 → 高级 → 日志**同
/// 一份**）⇒ ⇒ 页面显示的就是面板那一份 ⇒ ⇒ 一个真相源。
///
/// ## 这一刀同时补上的那一格
///
/// ❶ **复制错误报告** —— 一次复制 ⇒ ⇒ 直接粘给 agent 修。
/// ❷ **复制这一条** —— 单条也能单独发给 agent。
/// ❸ **展开看栈** —— 点开一条 ⇒ ⇒ 栈与正文分两格（栈不再混进正文）。
class LogsPage extends ConsumerStatefulWidget {
  const LogsPage({super.key});

  @override
  ConsumerState<LogsPage> createState() => _LogsPageState();
}

class _LogsPageState extends ConsumerState<LogsPage> {
  /// **复制问题报告** —— 装的是整个日志缓冲里的**全部 error ＋ warning**。
  ///
  /// ⚠️ **不分来源、不分筛选** ⇒ ⇒ 一份报告＝「这一轮出过的所有问题」
  ///    ⇒ ⇒ 一次复制就够 ⇒ ⇒ 筛选是**看**的旋钮，不是**抄**的旋钮。
  ///
  /// ⚠️ **同一类失败在日志面里已经合成一行**（去重＋计数）⇒ ⇒ 报告里那
  ///    一条带「×N／最后一次什么时候」⇒ ⇒ agent 看得见它**一直在错**。
  Future<void> _copyErrorReport(List<LogEntry> logs) async {
    final l10n = AppLocalizations.of(context)!;
    final hasIssue = logs.any(
      (l) => l.level == LogLevel.error || l.level == LogLevel.warning,
    );
    if (!hasIssue) {
      _toast(l10n.logsIssueReportEmpty);
      return;
    }
    try {
      await Clipboard.setData(
        ClipboardData(text: formatErrorReport(logs: logs)),
      );
      _toast(l10n.logsIssueReportCopied);
    } catch (e) {
      // ⚠️ **失败不许长得像成功** —— 复制失败必须把原因说出来。
      _toast(l10n.logsCopyFailed(e.toString()), kind: ErrorExitKind.error);
    }
  }

  Future<void> _copyEntry(LogEntry entry) async {
    final l10n = AppLocalizations.of(context)!;
    try {
      await Clipboard.setData(
        ClipboardData(text: formatLogEntryForClipboard(entry)),
      );
      _toast(l10n.logsEntryCopied);
    } catch (e) {
      _toast(l10n.logsCopyFailed(e.toString()), kind: ErrorExitKind.error);
    }
  }

  /// **提示** —— 走全局错误出口（右下角、组件库样式）。
  ///
  /// ⚠️ **失败与确认两种语气** —— 复制失败是**失败**（驻留、可关）
  /// ⇒ ⇒ 「已复制」只是**确认**（会自己走）。
  void _toast(String message, {ErrorExitKind kind = ErrorExitKind.notice}) {
    if (!mounted) return;
    ErrorExit.show(message, kind: kind, context: context);
  }

  /// **展开一条** —— 正文与栈分两格，栈可单独复制。
  Future<void> _showDetail(LogEntry entry) async {
    final l10n = AppLocalizations.of(context)!;
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(entry.tag.isEmpty ? entry.source.name : entry.tag),
        content: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                '${entry.timestamp.toIso8601String()} · '
                '${entry.level.name.toUpperCase()} · '
                '${entry.source.name}',
                style: Theme.of(dialogContext).textTheme.bodySmall,
              ),
              const SizedBox(height: 12),
              Text(entry.message),
              if (entry.stack != null && entry.stack!.isNotEmpty) ...[
                const SizedBox(height: 12),
                Text(
                  'Stack',
                  style: Theme.of(dialogContext).textTheme.labelLarge,
                ),
                const SizedBox(height: 4),
                SelectableText(
                  entry.stack!,
                  style: const TextStyle(
                    fontFamily: 'monospace',
                    fontSize: 11,
                  ),
                ),
              ],
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () {
              _copyEntry(entry);
              Navigator.of(dialogContext).pop();
            },
            child: Text(l10n.logsCopyEntry),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: Text(l10n.cancel),
          ),
        ],
      ),
    );
  }

  IconData _levelIcon(LogLevel level) {
    switch (level) {
      case LogLevel.debug:
        return Icons.bug_report;
      case LogLevel.info:
        return Icons.info;
      case LogLevel.warning:
        return Icons.warning;
      case LogLevel.error:
        return Icons.error;
    }
  }

  Color _levelColor(LogLevel level) {
    switch (level) {
      case LogLevel.debug:
        return Colors.grey;
      case LogLevel.info:
        return Colors.blue;
      case LogLevel.warning:
        return Colors.orange;
      case LogLevel.error:
        return Colors.red;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final logState = ref.watch(logServiceProvider);
    final logs = logState.filteredLogs;

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.logsTitle),
        actions: [
          // 级别筛选
          PopupMenuButton<String>(
            icon: const Icon(Icons.filter_list),
            tooltip: l10n.logsClearFilter,
            onSelected: (value) {
              if (value == 'all') {
                ref.read(logServiceProvider.notifier).setLevelFilter(null);
                return;
              }
              ref
                  .read(logServiceProvider.notifier)
                  .setLevelFilter(LogLevel.values.byName(value));
            },
            itemBuilder: (context) => [
              PopupMenuItem(
                value: 'all',
                child: Text(l10n.logsAllLevels),
              ),
              ...LogLevel.values.map(
                (level) => PopupMenuItem(
                  value: level.name,
                  child: Text(level.name.toUpperCase()),
                ),
              ),
            ],
          ),
          // **复制问题报告（错误＋告警）**
          IconButton(
            icon: const Icon(Icons.copy_all),
            tooltip: l10n.logsCopyIssueReport,
            onPressed: () => _copyErrorReport(logState.logs),
          ),
          IconButton(
            icon: const Icon(Icons.delete_outline),
            tooltip: l10n.logsClearAll,
            onPressed: () {
              ref.read(logServiceProvider.notifier).clearLogs();
            },
          ),
        ],
      ),
      body: Column(
        children: [
          if (logState.levelFilter != null || logState.sourceFilter != null)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Row(
                children: [
                  const Icon(Icons.filter_list, size: 16),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      l10n.logsFilterLabel(
                        logState.levelFilter?.name ?? '',
                        logState.sourceFilter?.name ?? '',
                      ),
                      style: const TextStyle(fontSize: 12),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close, size: 16),
                    tooltip: l10n.commonClearFilters,
                    visualDensity: VisualDensity.compact,
                    onPressed: () {
                      final notifier =
                          ref.read(logServiceProvider.notifier);
                      notifier.setLevelFilter(null);
                      notifier.setSourceFilter(null);
                    },
                  ),
                ],
              ),
            ),
          Expanded(
            child: logs.isEmpty
                ? Center(
                    child: Text(
                      logState.logs.isEmpty ? l10n.logsEmpty : l10n.logsNoMatch,
                      style: const TextStyle(color: Colors.grey),
                    ),
                  )
                : ListView.builder(
                    itemCount: logs.length,
                    itemBuilder: (context, index) {
                      final entry = logs[index];
                      final color = _levelColor(entry.level);
                      return ListTile(
                        dense: true,
                        leading: Icon(_levelIcon(entry.level), color: color),
                        title: Text(
                          entry.message,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        subtitle: Text(
                          '${entry.timestamp.toIso8601String()} · '
                          '[${entry.source.name}] ${entry.tag}'
                          // ⚠️ **×N** —— 同一类失败已合成一行（去重那一刀）
                          //    ⇒ ⇒ 次数写在这一行上 ⇒ ⇒ 看得见「它一直在错」。
                          '${entry.occurrences > 1 ? ' · ×${entry.occurrences}' : ''}',
                          style: const TextStyle(fontSize: 11),
                        ),
                        onTap: () => _showDetail(entry),
                        trailing: IconButton(
                          icon: const Icon(Icons.copy, size: 18),
                          tooltip: l10n.logsCopyEntry,
                          onPressed: () => _copyEntry(entry),
                        ),
                      );
                    },
                  ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  l10n.logsTotalCount(logState.logs.length),
                  style: const TextStyle(fontSize: 12, color: Colors.grey),
                ),
                Text(
                  l10n.logsShownCount(logs.length),
                  style: const TextStyle(fontSize: 12, color: Colors.grey),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
