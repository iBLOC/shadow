/// 「**加速后端 ＋ 实测选优**」那张卡（2026-12-10）。
///
/// ## 它是干什么的
///
/// 用户逐字：「benchmark 能力集成到 shadow，用户可以执行一遍 benchmark 自动
/// 选择最优方案」⇒ ⇒ 这一格让用户**看见**这台机器上有哪些加速工具
/// （**机器侧** ＋ **产物侧**两半都摊开），并**真跑一格**把读数落盘 ⇒ ⇒
/// 下一次注册按**实测**走（neuron 那份落盘配置）。
///
/// ## 四态照实（不许合成一句）
///
/// ❶ **读不到清单** ⇒ ⇒ 说真话（**不许**画成「这台机器没有加速工具」——
///    「读不到」与「没有」是两件事）。
/// ❷ **机器在但产物没编** ⇒ ⇒ 两半分开说（机器侧一行、产物侧一行）⇒ ⇒
///    读者看得出到底差在哪。
/// ❸ **没跑过** ⇒ ⇒ 与「跑过但失败」分两句（否则用户白跑一遍）。
/// ❹ **跑完了** ⇒ ⇒ 显示**服务器的原话**（tok/s 与选优理由都由服务端算）。
///
/// ⚠️ **客户端不许自己算** —— 腿清单、读数、选优结论**全部**来自端脑那一面
///    （那一面直接调 neuron 仓那份库 ⇒ ⇒ 与桌面端那条**逐字同形**）⇒ ⇒
///    客户端只负责**如实转述**。
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/telencephalon_provider.dart';
import '../../services/error_reporter.dart';
import '../../services/telencephalon/telencephalon_client.dart';

/// 一族加速工具（**机器侧** ＋ **产物侧**两半）。
class AccelFamily {
  final String id;

  /// 机器侧：`present`／`absent`／`blocked`。
  final String hostState;
  final String hostEvidence;

  /// 产物侧：`compiled`／`not_compiled`。
  final String legState;
  final String legEngine;
  final String legDevice;

  /// 服务端给这一族写的那句话（照实转述）。
  final String note;
  final bool matched;

  const AccelFamily({
    required this.id,
    required this.hostState,
    required this.hostEvidence,
    required this.legState,
    required this.legEngine,
    required this.legDevice,
    required this.note,
    required this.matched,
  });

  factory AccelFamily.fromJson(Map<String, dynamic> json) {
    final host = (json['host'] as Map?)?.cast<String, dynamic>() ?? const {};
    final leg = (json['leg'] as Map?)?.cast<String, dynamic>() ?? const {};
    return AccelFamily(
      id: (json['pattern'] as String?) ?? '',
      hostState: (host['state'] as String?) ?? '',
      hostEvidence: (host['evidence'] as String?) ?? '',
      legState: (leg['state'] as String?) ?? '',
      legEngine: (leg['engine'] as String?) ?? '',
      legDevice: (leg['device'] as String?) ?? '',
      note: (json['note'] as String?) ?? '',
      matched: json['matched'] == true,
    );
  }

  /// **这条腿这个产物真的编了**（机器在不在是**另一件事**）。
  bool get legCompiled => legState == 'compiled';
}

/// 一条**可跑**的腿（引擎 ＋ 设备档）。
///
/// ⚠️ **只从编译过了的族里取** —— 产物里没编的腿**不出现**在可选列表里
/// ⇒ ⇒ 用户点了也跑不起来的那种选项**不摆出来**。
class AccelLeg {
  final String engine;
  final String device;

  const AccelLeg(this.engine, this.device);

  String get label => device.isEmpty ? engine : '$engine · $device';

  @override
  bool operator ==(Object other) =>
      other is AccelLeg && other.engine == engine && other.device == device;

  @override
  int get hashCode => Object.hash(engine, device);
}

/// 七族里**编进去了**的那些腿（去重 ＋ 保序）。
List<AccelLeg> accelLegsOf(List<AccelFamily> families) {
  final out = <AccelLeg>[];
  for (final f in families) {
    if (!f.legCompiled) continue;
    final leg = AccelLeg(f.legEngine, f.legDevice);
    if (!out.contains(leg)) out.add(leg);
  }
  return out;
}

/// 打开那张卡。
Future<void> showNeuronBackendBench(BuildContext context, {String? model}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    builder: (_) => FractionallySizedBox(
      heightFactor: 0.85,
      child: NeuronBackendBenchSheet(model: model),
    ),
  );
}

/// 那张卡本体 —— **读面 ＋ 跑一格**。
class NeuronBackendBenchSheet extends ConsumerStatefulWidget {
  const NeuronBackendBenchSheet({super.key, this.model});

  /// 预选的那枚模型（从模型页进来时带）。
  final String? model;

  @override
  ConsumerState<NeuronBackendBenchSheet> createState() =>
      _NeuronBackendBenchSheetState();
}

class _NeuronBackendBenchSheetState extends ConsumerState<NeuronBackendBenchSheet> {
  List<AccelFamily> _families = const [];
  List<AccelLeg> _legs = const [];
  List<Map<String, dynamic>> _cells = const [];
  Map<String, dynamic>? _selection;
  List<NeuronCatalogEntry> _models = const [];
  String? _error;
  String? _runError;
  String? _runNote;
  bool _loading = true;
  bool _running = false;
  String? _pickedModel;
  AccelLeg? _pickedLeg;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    final client = ref.read(telencephalonClientProvider);
    if (mounted) setState(() { _loading = true; _error = null; });
    try {
      final matchRaw = await client.accelMatchJson();
      final match = (matchRaw as Map).cast<String, dynamic>();
      final families = ((match['patterns'] as List?) ?? const [])
          .whereType<Map>()
          .map((e) => AccelFamily.fromJson(e.cast<String, dynamic>()))
          .toList();
      final benchRaw = await client.accelBenchJson(widget.model);
      final bench = (benchRaw as Map).cast<String, dynamic>();
      final cells = ((bench['cells'] as List?) ?? const [])
          .whereType<Map>()
          .map((e) => e.cast<String, dynamic>())
          .toList();
      final selection = (bench['selection'] as Map?)?.cast<String, dynamic>();
      final catalog = await client.neuronCatalog();
      // ⚠️ **只留盘上真的有、且是对话模型的那些** —— 实测量的是吞吐 ⇒ ⇒
      //    目录里没下载的、还有非对话的，都跑不了这一格。
      final models = catalog
          .where((e) => e.available && e.engine == 'llm')
          .toList();
      if (!mounted) return;
      setState(() {
        _families = families;
        _legs = accelLegsOf(families);
        _cells = cells;
        _selection = selection;
        _models = models;
        _pickedModel = widget.model ??
            (models.isNotEmpty ? models.first.modelId : null);
        _pickedLeg = _legs.isNotEmpty ? _legs.first : null;
        _loading = false;
      });
    } catch (e) {
      ErrorReporter.report(
        tag: 'neuron_backend_bench',
        error: e,
        summary: 'accel bench read failed',
      );
      if (!mounted) return;
      setState(() { _error = e.toString(); _loading = false; });
    }
  }

  /// **跑一格** ⇒ ⇒ 落盘 ⇒ ⇒ 跑完**重读一次**（读数变了 ⇒ ⇒ 界面得跟着变）。
  Future<void> _run() async {
    final model = _pickedModel;
    final leg = _pickedLeg;
    if (model == null || leg == null) return;
    setState(() { _running = true; _runError = null; _runNote = null; });
    final client = ref.read(telencephalonClientProvider);
    try {
      final res = await client.accelBenchRunJson(
        model: model,
        engine: leg.engine,
        device: leg.device.isEmpty ? null : leg.device,
        repeats: 3,
      );
      if (!mounted) return;
      setState(() { _running = false; _runNote = _describeRun(res); });
      await _load();
    } catch (e) {
      ErrorReporter.report(
        tag: 'neuron_backend_bench',
        error: e,
        summary: 'accel bench run failed',
      );
      if (!mounted) return;
      setState(() { _running = false; _runError = e.toString(); });
    }
  }

  /// **服务端那几句话**（tok/s 与选优理由都由服务端算 ⇒ ⇒ 客户端不重算）。
  String _describeRun(Map<String, dynamic> res) {
    final l10n = AppLocalizations.of(context)!;
    final cell = (res['cell'] as Map?)?.cast<String, dynamic>();
    final outcome = (cell?['outcome'] as Map?)?.cast<String, dynamic>();
    final describe = (cell?['describe'] as String?) ?? '';
    final saved = res['saved'];
    final saveError = res['save_error'] as String?;
    final parts = <String>[];
    if (describe.isNotEmpty) parts.add(describe);
    final tps = outcome?['tok_per_s'];
    if (tps is num) {
      parts.add(l10n.accelBenchTokPerS(tps.toStringAsFixed(1)));
    }
    if (saved == 'ok') {
      parts.add(l10n.accelBenchSaved);
    } else if (saveError != null && saveError.isNotEmpty) {
      parts.add(l10n.accelBenchSaveFailed(saveError));
    }
    return parts.isEmpty ? l10n.accelBenchRunOk : parts.join(' · ');
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Scaffold(
      backgroundColor: Colors.transparent,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: Text(l10n.accelBenchTitle),
        actions: <Widget>[
          IconButton(
            icon: const Icon(Icons.close),
            tooltip: l10n.accelBenchClose,
            onPressed: () => Navigator.of(context).maybePop(),
          ),
        ],
      ),
      body: _body(l10n),
    );
  }

  Widget _body(AppLocalizations l10n) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_error != null) {
      // ⚠️ **读不到 ≠ 没有** —— 说真话 ＋ 给重试。
      return _Message(
        text: l10n.accelBenchLoadFailed(_error!),
        onRetry: _load,
      );
    }
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: <Widget>[
        _sectionTitle(l10n.accelBenchMatchTitle),
        ..._families.map((f) => _familyTile(l10n, f)),
        const SizedBox(height: 12),
        _sectionTitle(l10n.accelBenchBenchTitle),
        _selectionBlock(l10n),
        ..._cells.map((c) => _cellTile(l10n, c)),
        const SizedBox(height: 12),
        _sectionTitle(l10n.accelBenchRunTitle),
        _runBlock(l10n),
      ],
    );
  }

  Widget _sectionTitle(String text) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 8),
    child: Text(
      text,
      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
    ),
  );

  Widget _familyTile(AppLocalizations l10n, AccelFamily f) {
    final theme = Theme.of(context);
    return Card(
      margin: const EdgeInsets.symmetric(vertical: 4),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Row(
              children: <Widget>[
                Text(f.id, style: const TextStyle(fontFamily: 'monospace')),
                const Spacer(),
                Text(
                  f.matched ? l10n.accelBenchMatched : l10n.accelBenchNotMatched,
                  style: TextStyle(
                    color: f.matched ? Colors.green : theme.colorScheme.error,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            // ⚠️ **两半分两行** —— 合成一句就看不出到底差在哪。
            Text('${l10n.accelBenchMachine}: ${f.hostState}'),
            if (f.hostEvidence.isNotEmpty)
              Text(
                f.hostEvidence,
                style: const TextStyle(fontSize: 11, fontFamily: 'monospace'),
              ),
            Text('${l10n.accelBenchBuild}: ${f.legState}'),
            if (f.legCompiled)
              Text('${f.legEngine} · ${f.legDevice}'),
            if (f.note.isNotEmpty)
              Text(
                f.note,
                style: const TextStyle(fontSize: 12),
              ),
          ],
        ),
      ),
    );
  }

  Widget _selectionBlock(AppLocalizations l10n) {
    final sel = _selection;
    if (sel == null) {
      return Text(l10n.accelBenchNoReading);
    }
    final reason = (sel['reason'] as String?) ?? '';
    final kind = (sel['kind'] as String?) ?? '';
    final engine = (sel['engine'] as String?) ?? '';
    final device = (sel['device'] as String?) ?? '';
    final tps = sel['tok_per_s'];
    final lines = <String>[
      if (kind.isNotEmpty) '${l10n.accelBenchSelection}（$kind）',
      if (engine.isNotEmpty) '$engine · $device',
      if (tps is num) l10n.accelBenchTokPerS(tps.toStringAsFixed(1)),
      if (reason.isNotEmpty) reason,
    ];
    if (lines.isEmpty) return Text(l10n.accelBenchNoReading);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: lines.map((l) => Text(l)).toList(),
      ),
    );
  }

  Widget _cellTile(AppLocalizations l10n, Map<String, dynamic> cell) {
    final modelId = (cell['model_id'] as String?) ?? '';
    final engine = (cell['engine'] as String?) ?? '';
    final device = (cell['device'] as String?) ?? '';
    final describe = (cell['describe'] as String?) ?? '';
    return ListTile(
      dense: true,
      title: Text(
        '$modelId · $engine · $device',
        style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
      ),
      subtitle: describe.isEmpty ? null : Text(describe),
    );
  }

  Widget _runBlock(AppLocalizations l10n) {
    if (_legs.isEmpty) {
      // ⚠️ **产物里没编的腿不摆出来** —— 但**为什么**要照实说。
      return Text(l10n.accelBenchNoLeg);
    }
    if (_models.isEmpty) {
      return Text(l10n.accelBenchNoModel);
    }
    final busy = _running;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Text('${l10n.accelBenchPickModel}:'),
        Wrap(
          spacing: 8,
          children: _models
              .map((m) => ChoiceChip(
                label: Text(m.modelId, style: const TextStyle(fontSize: 12)),
                selected: m.modelId == _pickedModel,
                onSelected: busy
                    ? null
                    : (_) => setState(() => _pickedModel = m.modelId),
              ))
              .toList(),
        ),
        const SizedBox(height: 8),
        Text('${l10n.accelBenchPickLeg}:'),
        Wrap(
          spacing: 8,
          children: _legs
              .map((l) => ChoiceChip(
                label: Text(l.label),
                selected: l == _pickedLeg,
                onSelected: busy
                    ? null
                    : (_) => setState(() => _pickedLeg = l),
              ))
              .toList(),
        ),
        const SizedBox(height: 12),
        FilledButton(
          onPressed: busy ? null : _run,
          child: Text(busy ? l10n.accelBenchRunning : l10n.accelBenchRun),
        ),
        if (_runNote != null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(_runNote!),
          ),
        if (_runError != null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              l10n.accelBenchRunFailed(_runError!),
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ),
      ],
    );
  }
}

/// 一句「读不到」＋ 一个重试 —— **不许**画成空清单。
class _Message extends StatelessWidget {
  final String text;
  final Future<void> Function() onRetry;

  const _Message({required this.text, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(text, textAlign: TextAlign.center),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: () => onRetry(),
              child: Text(l10n.retry),
            ),
          ],
        ),
      ),
    );
  }
}
