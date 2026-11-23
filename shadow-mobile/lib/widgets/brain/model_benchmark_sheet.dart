/// On-device model benchmark sheet.
///
/// Runs the MNN evaluator over the models this device already has, shows
/// "model x backend" throughput, and writes the profile JSON that
/// `scripts/recommend-model.mjs` consumes.
///
/// ⚠️ **The numbers are speed, not quality.** The sheet says so too: a
/// faster model is not automatically a better model, and nothing here
/// ranks answer quality.
library;

import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../services/mnn/mnn_runtime.dart';

class ModelBenchmarkSheet extends StatefulWidget {
  const ModelBenchmarkSheet({super.key});

  @override
  State<ModelBenchmarkSheet> createState() => _ModelBenchmarkSheetState();
}

class _ModelBenchmarkSheetState extends State<ModelBenchmarkSheet> {
  bool _running = false;
  Map<String, dynamic>? _profile;
  String? _error;
  String? _savedPath;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Row(
              children: <Widget>[
                Expanded(
                  child: Text(l10n.modelBenchmark,
                      style: Theme.of(context).textTheme.titleMedium),
                ),
                IconButton(
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              // Speed only - say it where the user reads it.
              '只测速度与体积，不代表回答质量。',
              style: Theme.of(context).textTheme.bodySmall,
            ),
            const SizedBox(height: 12),
            if (_running)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 24),
                child: Center(child: Text(l10n.modelBenchmarkRunning)),
              )
            else
              FilledButton.icon(
                icon: const Icon(Icons.speed),
                label: Text(l10n.modelBenchmarkRun),
                onPressed: _run,
              ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(_error!,
                    style: TextStyle(color: Theme.of(context).colorScheme.error)),
              ),
            if (_savedPath != null)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(l10n.modelBenchmarkSaved(_savedPath!),
                    style: Theme.of(context).textTheme.bodySmall),
              ),
            if (_profile != null) ..._renderProfile(context),
          ],
        ),
      ),
    );
  }

  List<Widget> _renderProfile(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final models = (_profile!['models'] as List<dynamic>? ?? <dynamic>[]);
    if (models.isEmpty) {
      return <Widget>[
        Padding(
          padding: const EdgeInsets.only(top: 16),
          child: Text(l10n.modelBenchmarkNoModels),
        ),
      ];
    }
    final widgets = <Widget>[];
    for (final raw in models) {
      final m = raw as Map<String, dynamic>;
      final runs = (m['runs'] as List<dynamic>? ?? <dynamic>[]);
      widgets.add(Padding(
        padding: const EdgeInsets.only(top: 12),
        child: Text('${m['id']}  (${m['format']}, ${m['size_mb']} MB)',
            style: Theme.of(context).textTheme.titleSmall),
      ));
      for (final rr in runs) {
        final r = rr as Map<String, dynamic>;
        final ok = r['ok'] == true;
        final dec = r['decode_tok_per_s'];
        widgets.add(Padding(
          padding: const EdgeInsets.only(left: 12, top: 2),
          child: Text(
            ok
                ? '${r['backend']}: ${(dec as num?)?.toStringAsFixed(1) ?? '-'} tok/s'
                : '${r['backend']}: 失败 —— ${r['error'] ?? ''}',
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
              color: ok ? null : Theme.of(context).colorScheme.error,
            ),
          ),
        ));
      }
    }
    return widgets;
  }

  Future<void> _run() async {
    setState(() {
      _running = true;
      _error = null;
      _savedPath = null;
      _profile = null;
    });
    try {
      if (!await MnnRuntime.isAvailable()) {
        setState(() {
          _error = AppLocalizations.of(context)!.modelBenchmarkUnavailable;
          _running = false;
        });
        return;
      }
      final evaluator = MnnModelEvaluator();
      final profile = await evaluator.buildProfile();
      final saved = await _saveProfile(profile);
      if (!mounted) return;
      setState(() {
        _profile = profile;
        _savedPath = saved;
        _running = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _running = false;
      });
    }
  }

  /// Write the profile where the host can pick it up (and where a human
  /// can pull it with `adb`).
  Future<String?> _saveProfile(Map<String, dynamic> profile) async {
    try {
      final dir = await getApplicationSupportDirectory();
      final outDir = Directory(p.join(dir.path, 'bench-profiles'));
      await outDir.create(recursive: true);
      final device = (profile['device'] as Map<String, dynamic>?)?['id'] ?? 'device';
      final file = File(p.join(outDir.path, '$device.json'));
      await file.writeAsString(const JsonEncoder.withIndent('  ').convert(profile));
      return file.path;
    } catch (_) {
      return null;
    }
  }
}
