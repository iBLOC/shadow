import 'package:flutter/material.dart';

import '../generated/l10n/app_localizations.dart';
import '../services/legacy_migration/legacy_import_service.dart';
import '../services/legacy_migration/legacy_models.dart';
import '../widgets/glass_app_bar.dart';

/// **已导入的旧版数据** —— 逐条可读、可数。
///
/// ## 为什么是「只读的一页」
///
/// 这批数据是**从旧包搬过来的历史** ⇒ ⇒ 它不是新包自己的会话 ⇒ ⇒ 不该
/// 混进对话列表（那会把「旧包的通话记录」说成「你跟影的对话」）。
/// ⇒ ⇒ 它有自己的一页 ⇒ ⇒ 看得到、点得开、数得清。
class LegacyArchiveScreen extends StatefulWidget {
  const LegacyArchiveScreen({super.key});

  @override
  State<LegacyArchiveScreen> createState() => _LegacyArchiveScreenState();
}

class _LegacyArchiveScreenState extends State<LegacyArchiveScreen> {
  final LegacyImportService _service = LegacyImportService();

  LegacyArchive? _archive;
  List<LegacyCallRecord> _records = const [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    final archive = await _service.readArchive();
    final records = await _service.readRecords();
    if (!mounted) return;
    setState(() {
      _archive = archive;
      _records = records;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    if (l10n == null) return const SizedBox.shrink();
    if (_loading) {
      return Scaffold(
        backgroundColor: Colors.transparent,
        appBar: GlassAppBar(title: l10n.legacyArchiveTitle),
        body: const Center(child: CircularProgressIndicator()),
      );
    }
    final archive = _archive;
    if (archive == null) {
      return Scaffold(
        backgroundColor: Colors.transparent,
        appBar: GlassAppBar(title: l10n.legacyArchiveTitle),
        body: Center(child: Text(l10n.legacyArchiveEmpty)),
      );
    }
    return Scaffold(
      backgroundColor: Colors.transparent,
      appBar: GlassAppBar(title: l10n.legacyArchiveTitle),
      body: ListView.separated(
        itemCount: _records.length,
        separatorBuilder: (_, _) => const Divider(height: 1),
        itemBuilder: (context, index) {
          final record = _records[index];
          return ListTile(
            title: Text(record.contactName.isEmpty
                ? record.number
                : '${record.contactName}（${record.number}）'),
            subtitle: Text(
              l10n.legacyArchiveRecordLine(
                _formatTime(record.callTimeMs),
                record.direction,
                record.transcript.trim().isEmpty
                    ? l10n.legacyArchiveNoTranscript
                    : record.transcript.trim(),
                record.recordingFiles.length,
              ),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            onTap: () => _showDetail(context, record),
          );
        },
      ),
    );
  }

  Future<void> _showDetail(
    BuildContext context,
    LegacyCallRecord record,
  ) async {
    final l10n = AppLocalizations.of(context);
    if (l10n == null) return;
    final verdict = record.verdict;
    final lines = <String>[
      l10n.legacyArchiveFieldNumber(record.number),
      l10n.legacyArchiveFieldTime(_formatTime(record.callTimeMs)),
      l10n.legacyArchiveFieldDirection(record.direction),
      l10n.legacyArchiveFieldStatus(record.analysisStatus),
      l10n.legacyArchiveFieldRecordings(record.recordingFiles.length),
    ];
    if (verdict != null) {
      lines.add(
        l10n.legacyArchiveFieldVerdict(
          verdict.category,
          verdict.riskScore,
          verdict.reason,
        ),
      );
      if (verdict.isPlaceholder) {
        lines.add(l10n.legacyArchiveVerdictPlaceholder);
      }
    }
    if (record.transcript.trim().isNotEmpty) {
      lines.add('${l10n.legacyArchiveFieldTranscript}\n${record.transcript.trim()}');
    }
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(record.contactName.isEmpty
            ? record.number
            : '${record.contactName}（${record.number}）'),
        content: SingleChildScrollView(child: Text(lines.join('\n\n'))),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: Text(l10n.legacyImportClose),
          ),
        ],
      ),
    );
  }

  String _formatTime(int ms) {
    if (ms <= 0) return '-';
    final dt = DateTime.fromMillisecondsSinceEpoch(ms);
    String two(int v) => v.toString().padLeft(2, '0');
    return '${dt.year}-${two(dt.month)}-${two(dt.day)} ${two(dt.hour)}:${two(dt.minute)}:${two(dt.second)}';
  }
}
