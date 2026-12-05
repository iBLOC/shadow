import 'dart:io';

import 'package:astryx_ui/astryx_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shadcn_ui/shadcn_ui.dart';

import '../generated/l10n/app_localizations.dart';
import '../providers/log_provider.dart';
import '../services/error_reporter.dart';
import '../services/log_service.dart';
import '../theme/app_tokens.g.dart';
import 'glass_card.dart';
import 'settings/astryx_controls.dart';

/// 日志面板 —— shadcn 版。
///
/// 2026-10-29 从 Material 迁过来：原来用的是 `SegmentedButton` /
/// `PopupMenuButton` / `Switch` / `IconButton` / `SnackBar`。设置页把它
/// 嵌进「高级」折叠区之后，Material 的水波纹会画在玻璃层上被盖住
/// （跟 `ListTile` 是同一个坑），所以筛选、开关、按钮一并换成 shadcn 控件。
///
/// 面板自带一个 [ShadSonner]（局部 toast），因此不依赖页面级 toast 宿主。
class LogPanelSection extends ConsumerStatefulWidget {
  const LogPanelSection({super.key});

  @override
  ConsumerState<LogPanelSection> createState() => _LogPanelSectionState();
}

class _LogPanelSectionState extends ConsumerState<LogPanelSection> {
  /// 「全部」在两个下拉里共用同一个占位值（enum 本身表达不了 null）。
  static const String _all = 'all';

  final ScrollController _scrollController = ScrollController();
  final GlobalKey<ShadSonnerState> _sonnerKey = GlobalKey<ShadSonnerState>();
  bool _disposed = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_disposed) return;
      ref.read(logServiceProvider.notifier).connectMnn();
    });
  }

  @override
  void dispose() {
    _disposed = true;
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> _exportLogs() async {
    final logs = ref.read(logServiceProvider.notifier).exportLogs();
    final directory = await getApplicationDocumentsDirectory();
    final file = File(
      '${directory.path}/shadow_logs_${DateTime.now().millisecondsSinceEpoch}.csv',
    );
    await file.writeAsString(logs);

    if (!mounted) return;
    final l10n = AppLocalizations.of(context)!;
    _sonnerKey.currentState?.show(
      ShadToast(title: Text(l10n.logsExported(file.path))),
    );
  }

  /// **复制问题报告** —— 「便于复制发给 agent 修复」的那一格。
  ///
  /// ⚠️ **报告装的是**整个日志缓冲里的**全部 error ＋ warning**（不分来源／
  ///    不分筛选）⇒ ⇒ 一份报告就是「这一次会话里出过的所有问题」⇒ ⇒ 一次
  ///    复制给 agent 就够 ⇒ ⇒ 筛选只是**看**的旋钮，不是**抄**的旋钮。
  ///
  /// ⚠️ **同一类失败在日志面里已经合成一行**（计数 ×N）⇒ ⇒ 报告里那一条
  ///    带「×N／最后一次什么时候」⇒ ⇒ agent 看得见它**一直在错**。
  Future<void> _copyErrorReport() async {
    final l10n = AppLocalizations.of(context)!;
    final logs = ref.read(logServiceProvider).logs;
    final hasError =
        logs.any((l) => l.level == LogLevel.error || l.level == LogLevel.warning);
    if (!hasError) {
      _sonnerKey.currentState?.show(
        ShadToast(title: Text(l10n.logsIssueReportEmpty)),
      );
      return;
    }

    try {
      await Clipboard.setData(
        ClipboardData(text: formatErrorReport(logs: logs)),
      );
      _sonnerKey.currentState?.show(
        ShadToast(title: Text(l10n.logsIssueReportCopied)),
      );
    } catch (e) {
      // ⚠️ **失败不许长得像成功** —— 复制失败必须把原因说出来。
      _sonnerKey.currentState?.show(
        ShadToast(title: Text(l10n.logsCopyFailed(e.toString()))),
      );
    }
  }

  /// **复制这一条** —— 单条日志也能直接发给 agent。
  Future<void> _copyEntry(LogEntry entry) async {
    final l10n = AppLocalizations.of(context)!;
    try {
      await Clipboard.setData(
        ClipboardData(text: formatLogEntryForClipboard(entry)),
      );
      _sonnerKey.currentState?.show(
        ShadToast(title: Text(l10n.logsEntryCopied)),
      );
    } catch (e) {
      _sonnerKey.currentState?.show(
        ShadToast(title: Text(l10n.logsCopyFailed(e.toString()))),
      );
    }
  }

  String _sourceLabel(AppLocalizations l10n, String value) {
    return switch (value) {
      'app' => l10n.logsApp,
      'mnn' => l10n.logsDevice,
      'client' => l10n.logsClient,
      _ => l10n.commonAll,
    };
  }

  String _levelLabel(String value) {
    if (value.isEmpty) return value;
    return value[0].toUpperCase() + value.substring(1);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = ShadTheme.of(context);
    final logState = ref.watch(logServiceProvider);
    final filteredLogs = logState.filteredLogs;

    if (logState.autoScroll && _scrollController.hasClients) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_scrollController.hasClients) {
          _scrollController.animateTo(
            0,
            duration: const Duration(milliseconds: 200),
            curve: Curves.easeOut,
          );
        }
      });
    }

    return ShadSonner(
      key: _sonnerKey,
      child: GlassCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: AppTokens.spaceSm,
              runSpacing: AppTokens.spaceSm,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                // 来源筛选
                ShadSelect<String>(
                  initialValue: logState.sourceFilter?.name ?? _all,
                  minWidth: 96,
                  selectedOptionBuilder: (context, value) =>
                      Text(_sourceLabel(l10n, value)),
                  options: [
                    ShadOption(value: _all, child: Text(l10n.commonAll)),
                    ShadOption(value: 'app', child: Text(l10n.logsApp)),
                    ShadOption(value: 'mnn', child: Text(l10n.logsDevice)),
                    ShadOption(
                      value: 'client',
                      child: Text(l10n.logsClient),
                    ),
                  ],
                  onChanged: (value) {
                    if (value == null) return;
                    ref
                        .read(logServiceProvider.notifier)
                        .setSourceFilter(
                          value == _all ? null : LogSource.values.byName(value),
                        );
                  },
                ),
                // 级别筛选
                ShadSelect<String>(
                  initialValue: logState.levelFilter?.name ?? _all,
                  minWidth: 112,
                  selectedOptionBuilder: (context, value) => Text(
                    value == _all ? l10n.logsAllLevels : _levelLabel(value),
                  ),
                  options: [
                    ShadOption(value: _all, child: Text(l10n.logsAllLevels)),
                    ShadOption(value: 'debug', child: const Text('Debug')),
                    ShadOption(value: 'info', child: const Text('Info')),
                    ShadOption(value: 'warning', child: const Text('Warning')),
                    ShadOption(value: 'error', child: const Text('Error')),
                  ],
                  onChanged: (value) {
                    if (value == null) return;
                    ref
                        .read(logServiceProvider.notifier)
                        .setLevelFilter(
                          value == _all ? null : LogLevel.values.byName(value),
                        );
                  },
                ),
                // 自动滚动
                SettingSwitch(
                  label: l10n.logsAutoScroll,
                  value: logState.autoScroll,
                  onChanged: (value) {
                    ref.read(logServiceProvider.notifier).setAutoScroll(value);
                  },
                ),
                SettingIconButton(
                  icon: const Icon(Icons.download, size: 18),
                  label: l10n.logsExport,
                  variant: AstryxButtonVariant.ghost,
                  onPressed: _exportLogs,
                ),
                SettingIconButton(
                  icon: const Icon(Icons.delete_outline, size: 18),
                  label: l10n.logsClearAll,
                  variant: AstryxButtonVariant.ghost,
                  onPressed: () {
                    ref.read(logServiceProvider.notifier).clearLogs();
                  },
                ),
                // ⚠️ **「复制错误报告」排在清除之后** —— 工具栏的次序是
                // 「导出／清除／复制」⇒ ⇒ 新按钮**追加**在末尾 ⇒ ⇒ 旧用例
                // 里按序号取的那两枚（导出／清除）位置不动。
                SettingIconButton(
                  icon: const Icon(Icons.copy_all, size: 18),
                  label: l10n.logsCopyIssueReport,
                  variant: AstryxButtonVariant.ghost,
                  onPressed: _copyErrorReport,
                ),
              ],
            ),
            const SizedBox(height: AppTokens.spaceSm),
            Expanded(
              child: Container(
                decoration: BoxDecoration(
                  color: theme.colorScheme.muted.withValues(alpha: 0.4),
                  borderRadius: BorderRadius.circular(AppTokens.radiusSm),
                ),
                child: filteredLogs.isEmpty
                    ? Center(
                        child: Text(
                          l10n.logsEmpty,
                          style: theme.textTheme.small.copyWith(
                            color: theme.colorScheme.mutedForeground,
                          ),
                        ),
                      )
                    : ListView.builder(
                        controller: _scrollController,
                        reverse: true,
                        itemCount: filteredLogs.length,
                        itemBuilder: (context, index) {
                          final log = filteredLogs[index];
                          return _LogEntryTile(
                            log: log,
                            onCopy: () => _copyEntry(log),
                          );
                        },
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 单条日志。
class _LogEntryTile extends StatelessWidget {
  final LogEntry log;

  /// **复制这一条** —— 单独一条也能直接发给 agent。
  final VoidCallback onCopy;

  const _LogEntryTile({required this.log, required this.onCopy});

  Color _getLevelColor(ShadColorScheme colors) {
    switch (log.level) {
      case LogLevel.debug:
        return colors.mutedForeground;
      case LogLevel.info:
        return AppTokens.statusInfo;
      case LogLevel.warning:
        return AppTokens.statusWarning;
      case LogLevel.error:
        return colors.destructive;
    }
  }

  IconData _getLevelIcon() {
    switch (log.level) {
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

  @override
  Widget build(BuildContext context) {
    final theme = ShadTheme.of(context);
    final color = _getLevelColor(theme.colorScheme);

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(_getLevelIcon(), size: 14, color: color),
          const SizedBox(width: 4),
          // 真实 tag（logcat 的 tag / 后端流的 target），不是写死的源类型 ——
          // logcat 名单现在覆盖 EncephalonRuntime / flutter / MainActivity，
          // 一律标成「MNN」会把端脑的启动日志冒名成推理引擎的。
          Text(
            '[${log.tag.isNotEmpty ? log.tag : log.source.name}]',
            style: theme.textTheme.small.copyWith(
              fontSize: AppTokens.fontSizeXs,
              color: theme.colorScheme.mutedForeground,
            ),
          ),
          const SizedBox(width: 4),
          // ⚠️ **×N** —— 同一类失败被**合成一行**（去重那一刀）⇒ ⇒ 次数
          //    显式写在行上 ⇒ ⇒ 用户看得见「它不是一次，是一直错」。
          if (log.occurrences > 1) ...[
            Text(
              '×${log.occurrences}',
              style: theme.textTheme.small.copyWith(
                fontSize: AppTokens.fontSizeXs,
                fontWeight: FontWeight.bold,
                color: theme.colorScheme.mutedForeground,
              ),
            ),
            const SizedBox(width: 4),
          ],
          Expanded(
            child: Text(
              log.message,
              style: theme.textTheme.small.copyWith(
                fontSize: AppTokens.fontSizeXs,
                color: color,
              ),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
          ),
          // ⚠️ **复制这一条** —— 用户看到一条错误 ⇒ ⇒ 立刻能把它单独发给
          // agent（不必先导出一份 CSV 再从文件里掏）。
          IconButton(
            icon: const Icon(Icons.copy, size: 12),
            onPressed: onCopy,
            padding: EdgeInsets.zero,
            constraints: const BoxConstraints(),
            visualDensity: VisualDensity.compact,
            tooltip: AppLocalizations.of(context)?.logsCopyEntry,
          ),
        ],
      ),
    );
  }
}
