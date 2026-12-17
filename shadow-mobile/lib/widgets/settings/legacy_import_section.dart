import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/legacy_import_provider.dart';
import '../../screens/legacy_archive_screen.dart';
import '../../services/legacy_migration/legacy_import_service.dart';
import '../../services/legacy_migration/legacy_models.dart';
import 'settings_row.dart';

/// **旧版数据迁移** —— 把旧包 `com.ibloc.debug` 的本地数据搬进本包。
///
/// ## 为什么要一个「设置项」而不是「启动时自动导」
///
/// * 自动导 ⇒ ⇒ **首启就会动数据** ⇒ ⇒ 而首启恰好是大脑生成身份密钥、
///   建会话存储的那一段 ⇒ ⇒ 两者叠在一起 ⇒ ⇒ 「导进去的东西会不会被首启
///   冲掉」这件事就**没法验**。
/// * 现在这一格是**用户点一下才动** ⇒ ⇒ 首启与迁移**分成两拍** ⇒ ⇒
///   首启跑完了、数据再进来 ⇒ ⇒ **顺序上没有翻车的余地**。
class LegacyImportSection extends ConsumerStatefulWidget {
  const LegacyImportSection({super.key});

  @override
  ConsumerState<LegacyImportSection> createState() =>
      _LegacyImportSectionState();
}

class _LegacyImportSectionState extends ConsumerState<LegacyImportSection> {
  /// ⚠️ **不许在 widget 里就地 new 那一份服务** —— 那样它就没有缝 ⇒ ⇒
  ///    判据只能让它真去读盘 ⇒ ⇒ 真读盘在 fake-async 区里不落地 ⇒ ⇒
  ///    那一格永远转圈 ⇒ ⇒ 整页用例全红（见 legacy_import_provider.dart
  ///    的类头：这一族的病根与两个兄弟段同源）。
  LegacyImportService get _service => ref.read(legacyImportServiceProvider);

  /// **待导入的迁移包**（外部目录里那份）。
  LegacyBundleManifest? _bundle;

  /// **已落地的归档**（私有目录里那份）。
  LegacyArchive? _archive;

  /// **归档完整性** —— 「导进去的东西还在不在」（首启有没有冲掉它）。
  LegacyArchiveIntegrity? _integrity;

  bool _loading = true;
  bool _busy = false;
  String? _error;

  /// **读不到**（不是「没有迁移包」）—— 加载态不许永远转圈。
  String? _loadError;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    final service = _service;
    try {
      final bundle = await service.detectBundle();
      final archive = await service.readArchive();
      final integrity = await service.checkIntegrity();
      if (!mounted) return;
      setState(() {
        _bundle = bundle;
        _archive = archive;
        _integrity = integrity;
        _loadError = null;
        _loading = false;
      });
    } catch (e) {
      // ⚠️ **失败要说真话** —— 读失败**不许**画成「没有迁移包」
      //    （那是失败长得像成功）⇒ ⇒ 也不许永远停在加载态（那是不出声
      //    的装死）⇒ ⇒ 说清「读不到」＋ 给一次重试。
      if (!mounted) return;
      setState(() {
        _loadError = '$e';
        _loading = false;
      });
    }
  }

  Future<void> _runImport() async {
    final l10n = AppLocalizations.of(context);
    if (l10n == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final report = await _service.importBundle();
    final archive = await _service.readArchive();
    final integrity = await _service.checkIntegrity();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _archive = archive;
      _integrity = integrity;
    });
    if (!report.ok) {
      setState(() => _error = report.error ?? '');
      return;
    }
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(l10n.legacyImportTitle),
        content: Text(
          l10n.legacyImportDone(
            report.recordsImported,
            report.recordingsImported,
            report.voiceprintsImported,
            report.reportPath,
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: Text(l10n.legacyImportClose),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    if (l10n == null) return const SizedBox.shrink();
    if (_loading) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: Center(child: CircularProgressIndicator()),
      );
    }

    // ⚠️ **读不到 ≠ 没有** —— 两件事分开说（不许合成一件）。
    if (_loadError != null) {
      final scheme = Theme.of(context).colorScheme;
      return Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              l10n.legacyImportUnreadable,
              style: TextStyle(
                fontWeight: FontWeight.w600,
                fontSize: 14,
                color: scheme.onSurface,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              _loadError!,
              style: TextStyle(fontSize: 11, color: scheme.onSurfaceVariant),
            ),
            const SizedBox(height: 8),
            TextButton(
              onPressed: _load,
              child: Text(l10n.legacyImportRetry),
            ),
          ],
        ),
      );
    }

    final bundle = _bundle;
    final archive = _archive;

    return SettingsBlock(
      children: [
        SettingsRow(
          title: bundle == null
              ? l10n.legacyImportNoBundle
              : l10n.legacyImportDetected(
                  bundle.countOf('call_records'),
                  bundle.countOf('recording_files'),
                  bundle.countOf('voiceprint_files'),
                ),
          subtitle: bundle == null
              ? null
              : l10n.legacyImportBundleHint(
                  bundle.sourcePackage,
                  bundle.sourceVersionName,
                ),
          icon: bundle == null ? Icons.inbox_outlined : Icons.inventory_2_outlined,
          dense: true,
        ),
        SettingsRow(
          title: _busy ? l10n.legacyImportRunning : l10n.legacyImportAction,
          subtitle: l10n.legacyImportActionDesc,
          icon: Icons.playlist_add_check,
          onTap: (_busy || bundle == null) ? null : _runImport,
          trailing: _busy
              ? const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.chevron_right, size: 20),
        ),
        if (archive != null)
          SettingsRow(
            title: l10n.legacyImportArchived(
              archive.recordCount,
              archive.report.recordingsImported,
            ),
            subtitle: l10n.legacyImportArchivePath(archive.report.archivePath),
            icon: Icons.folder_special_outlined,
            dense: true,
            trailing: const Icon(Icons.chevron_right, size: 20),
            onTap: () {
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => const LegacyArchiveScreen(),
                ),
              );
            },
          ),
        if (_integrity != null && !_integrity!.intact)
          SettingsRow(
            title: l10n.legacyImportArchiveDamaged(_integrity!.reason ?? ''),
            icon: Icons.warning_amber_rounded,
            destructive: true,
            dense: true,
          ),
        if (_error != null)
          SettingsRow(
            title: l10n.legacyImportFailed(_error!),
            icon: Icons.error_outline,
            destructive: true,
            dense: true,
          ),
      ],
    );
  }
}
