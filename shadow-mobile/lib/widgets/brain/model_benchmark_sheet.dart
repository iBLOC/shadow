/// ⚠️ **只剩端脑档**（2026-12-07）：宿主侧 MNN 直连链整条退役
///（Kotlin/JNI 桥、随包 libMNN*.so、Dart 的 MnnRuntime、以及这一屏里
/// 原来那条「MNN 档」）⇒ ⇒ 本机评估**只走 neuron**：盘上有什么问端脑，
/// 再走端脑真发一次，测「这台设备上它多快」。
///
/// ⇒ ⇒ 逐后端 × 加速开关的测量**不在这里** —— 那条归 benchmark
///（走 neuron 的「强制指定后端」入口，见 benchmark/tools/neuron-android-cells.mjs），
/// 宿主不许自己拼后端矩阵。///
/// ⚠️ **The numbers are speed, not quality.** The sheet says so too: a
/// faster model is not automatically a better model, and nothing here
/// ranks answer quality.
library;

import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/telencephalon_provider.dart';
import '../../asr_engine.dart';
import '../../services/benchmark/device_benchmark.dart';
import '../../tts_engine.dart';

class ModelBenchmarkSheet extends ConsumerStatefulWidget {
  const ModelBenchmarkSheet({
    super.key,
    this.runner,
    this.saveProfile = true,
  });

  /// **评估器注入点**（测试用）—— 不给就在 build 里按真脑的形状组装。
  final DeviceBenchmarkRunner? runner;

  /// **要不要把画像落盘**（默认落）—— 落盘路径要问宿主（path_provider）⇒ ⇒
  /// 在没有宿主的单测环境里那一步会挂 ⇒ ⇒ 测试里关掉它。
  final bool saveProfile;

  @override
  ConsumerState<ModelBenchmarkSheet> createState() => _ModelBenchmarkSheetState();
}

class _ModelBenchmarkSheetState extends ConsumerState<ModelBenchmarkSheet> {
  bool _running = false;
  Map<String, dynamic>? _profile;
  String? _error;
  String? _savedPath;

  /// 正在评估的那一枚（进度）—— 评估要跑真推理，用户得看得见在动。
  String? _current;

  /// 按真脑的形状组装评估器。
  ///
  /// ⚠️ **端口与钥匙都现读**（大脑每次冷启都换端口／换钥匙）⇒ ⇒ 钩子现读
  /// ⇒ ⇒ 重启后自动跟。
  DeviceBenchmarkRunner _buildRunner() {
    final injected = widget.runner;
    if (injected != null) return injected;
    final client = ref.read(telencephalonClientProvider);
    return DeviceBenchmarkRunner(
      neuronPort: () => TtsEngine.runtimeNeuronPort?.call() ?? 0,
      doorHeaders: AsrEngine.doorHeaders,
      catalogLoader: client.neuronCatalog,
      onProgress: (String id) {
        if (mounted) setState(() => _current = id);
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return SafeArea(
      child: SingleChildScrollView(
        // ⚠️ **结果可能很长**（一枚模型一行 × 若干模型）⇒ ⇒ 不滚动就会
        // 溢出（RenderFlex overflow）⇒ ⇒ 真机上「跑起来了」却看起来像
        // 「界面炸了」⇒ ⇒ 那一格会被读成「还是没功能」。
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
                child: Column(
                  children: <Widget>[
                    Text(l10n.modelBenchmarkRunning),
                    if (_current != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text(_current!,
                            style: Theme.of(context).textTheme.bodySmall),
                      ),
                  ],
                ),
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
        child: Text(
            // ⚠️ 体积只留一位小数 —— 真机读数曾是
            // `2142.7825622558594 MB`（浮点数原样打出来）⇒ ⇒ 那既难读
            // 又像 bug。
            '${m['id']}  (${m['format']}, '
            '${((m['size_mb'] as num?) ?? 0).toStringAsFixed(1)} MB)',
            style: Theme.of(context).textTheme.titleSmall),
      ));
      for (final rr in runs) {
        final r = rr as Map<String, dynamic>;
        final ok = r['ok'] == true;
        final dec = r['decode_tok_per_s'];
        final elapsed = r['elapsed_ms'];
        final detail = r['detail'];
        widgets.add(Padding(
          padding: const EdgeInsets.only(left: 12, top: 2),
          child: Text(
            ok
                ? '${r['backend']}: '
                    '${(dec as num?)?.toStringAsFixed(1) ?? '-'} tok/s'
                    '${elapsed != null ? ' · ${elapsed.toStringAsFixed(0)} ms' : ''}'
                    '${detail != null ? ' · $detail' : ''}'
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
      _current = null;
    });
    try {
      // ❶ **端脑档**（主力）：盘上有什么、能不能跑、多快。
      final brainProfile = await _buildRunner().buildProfile();
      if (!mounted) return;
      // ⚠️ **先出结果** —— 主路跑完就把结果画出来（MNN 档慢/挂都不许按住它）。
      setState(() {
        _profile = brainProfile;
        _running = false;
      });
      if (widget.saveProfile) {
        final saved = await _saveProfile(brainProfile);
        if (!mounted) return;
        setState(() => _savedPath = saved);
      }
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
      // ⚠️ 写盘不许无限期挂着（路径插件在某些宿主上会等）⇒ ⇒ 兜一个上限。
      return await _saveProfileInner(profile).timeout(const Duration(seconds: 5));
    } catch (_) {
      return null;
    }
  }

  Future<String?> _saveProfileInner(Map<String, dynamic> profile) async {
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
