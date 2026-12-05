import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/memory_generation_provider.dart';
import '../../providers/telencephalon_provider.dart';
import '../../screens/memory_screen.dart' show memoryNotifierProvider;
import '../../services/prefrontal_client.dart';

/// 中文确认口令 —— 与端脑 `memory_reset::CONFIRM_PHRASE_ZH` **逐字**相同。
const String resetConfirmPhraseZh = '完全重置';

/// 英文确认口令 —— 与端脑 `memory_reset::CONFIRM_PHRASE_EN` **逐字**相同。
const String resetConfirmPhraseEn = 'RESET ALL';

/// **两句都认** —— 用户逐字要的是「打字『完全重置』确认」⇒ 这一句在
/// **任何界面语言下**都得能打出来；英文界面下让用户打中文也不合理。
const List<String> resetAcceptedPhrases = <String>[
  resetConfirmPhraseZh,
  resetConfirmPhraseEn,
];

/// 打出来的话**逐字**落在收的那几句里吗（首尾空白不算）。
bool isResetConfirmed(String typed) {
  final text = typed.trim();
  return text.isNotEmpty && resetAcceptedPhrases.contains(text);
}

/// **中文 wipe 口令** —— 与海马体 `handlers_wipe.rs::WIPE_CONFIRM_PHRASE_ZH`
/// **逐字**相同（2026-12-05 用户逐字：「输入确认完全删除」）。
const String wipeConfirmPhraseZh = '完全删除';

/// **英文 wipe 口令** —— 与 `WIPE_CONFIRM_PHRASE_EN` **逐字**相同。
const String wipeConfirmPhraseEn = 'DELETE ALL';

/// **两句都认** —— 与 [`resetAcceptedPhrases`] 同一条纪律。
const List<String> wipeAcceptedPhrases = <String>[
  wipeConfirmPhraseZh,
  wipeConfirmPhraseEn,
];

/// wipe 口令**逐字**对得上吗（首尾空白不算）。
bool isWipeConfirmed(String typed) {
  final text = typed.trim();
  return text.isNotEmpty && wipeAcceptedPhrases.contains(text);
}

/// **分格清理**（2026-12-05 用户逐字：「人脸／声纹库也要支持清理 以及文件
/// 我觉得分为多个清理按钮 有一个全部清理 点击弹窗 输入确认完全删除后点击
/// 确定执行删除」）。
///
/// ## 为什么是**五个按钮**、不是一个
///
/// 「完全重置」把人脸、声纹、文件**顺手全清**会让一格按钮藏太多后果 ⇒
/// 分格之后每一格**只背自己那一格的责任**：想清脸就清脸，别的照旧。
/// 「全部清理」是**第五格**——它**串着调**前四格，不是另一条魔法路径。
///
/// ## 每一格都要**打字确认**
///
/// 与旧的那一格同一把尺：打字确认是**定义**，不是装饰。服务端也各认各的
/// 口令（海马体三个 wipe 端点认「完全删除」；端脑记忆重置认「完全重置」
/// 与「完全删除」两对）——写坏的客户端也清不掉。
///
/// ## 失败要说真话
///
/// 每一格的回包都带**删掉的**与**没删掉的**数 ⇒ 「清掉了 12 条，还有
/// 3 条没删掉」必须照实说，不许在有失败时显示「已全部清空」。
class MemoryResetSection extends ConsumerStatefulWidget {
  const MemoryResetSection({super.key});

  @override
  ConsumerState<MemoryResetSection> createState() => _MemoryResetSectionState();
}

class _MemoryResetSectionState extends ConsumerState<MemoryResetSection> {
  /// ⚠️ **容器提前缓存** —— wipe 要跑一会儿，用户可能中途离开这一页；
  /// 「读数作废」这一步不许因为 context 已卸载而跳过（2026-12-05 那一刀
  /// 同一个坑：await 之后 ref/context 不能再用）。
  ProviderContainer? _container;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _container = ProviderScope.containerOf(context, listen: false);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l10n.memoryResetTitle,
            style: TextStyle(
              fontWeight: FontWeight.w600,
              fontSize: 14,
              color: theme.colorScheme.onSurface,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            l10n.memoryResetDesc,
            style: TextStyle(fontSize: 12, color: theme.colorScheme.onSurfaceVariant),
          ),
          const SizedBox(height: 4),
          Text(
            l10n.memoryResetKeeps,
            style: TextStyle(fontSize: 11, color: theme.colorScheme.onSurfaceVariant),
          ),
          const SizedBox(height: 12),
          // ❶ 记忆与图谱（原有那一格的职责不变：口令「完全重置」）。
          _WipeRow(
            title: l10n.memoryRowMemoriesTitle,
            desc: l10n.memoryRowMemoriesDesc,
            phrase: resetConfirmPhraseZh,
            accepted: isResetConfirmed,
            execute: (confirm) => ref
                .read(telencephalonClientProvider)
                .resetAllMemories(confirm),
            onMemoryWiped: () => _forgetMemoryReadings(),
          ),
          // ❷ 人脸库（口令「完全删除」——海马体三个 wipe 的那句）。
          _WipeRow(
            title: l10n.memoryWipeFacesTitle,
            desc: l10n.memoryWipeFacesDesc,
            phrase: wipeConfirmPhraseZh,
            accepted: isWipeConfirmed,
            execute: (confirm) => ref
                .read(telencephalonClientProvider)
                .wipeFaces(_tenantId(), confirm),
          ),
          // ❸ 声纹库。
          _WipeRow(
            title: l10n.memoryWipeVoiceprintsTitle,
            desc: l10n.memoryWipeVoiceprintsDesc,
            phrase: wipeConfirmPhraseZh,
            accepted: isWipeConfirmed,
            execute: (confirm) => ref
                .read(telencephalonClientProvider)
                .wipeVoiceprints(_tenantId(), confirm),
          ),
          // ❹ 文件（资料库索引）。
          _WipeRow(
            title: l10n.memoryWipeDocumentsTitle,
            desc: l10n.memoryWipeDocumentsDesc,
            phrase: wipeConfirmPhraseZh,
            accepted: isWipeConfirmed,
            execute: (confirm) => ref
                .read(telencephalonClientProvider)
                .wipeDocuments(_tenantId(), confirm),
          ),
          // ❺ 全部清理 —— **串着调**前四格，不是另一条魔法路径。
          _WipeRow(
            title: l10n.memoryWipeAllTitle,
            desc: l10n.memoryWipeAllDesc,
            phrase: wipeConfirmPhraseZh,
            accepted: isWipeConfirmed,
            execute: _wipeEverything,
            onMemoryWiped: () => _forgetMemoryReadings(),
          ),
        ],
      ),
    );
  }

  /// 当前身份的租户 —— 拿不到就当场报错（**不编**，与本体客户端同一纪律）。
  String _tenantId() {
    final tenant = ref.read(prefrontalClientProvider).tenantId;
    if (tenant.isEmpty) {
      throw StateError('租户拿不到——身份还没就绪');
    }
    return tenant;
  }

  /// 盘上清空了 ⇒ 界面上的记忆读数必须跟着走（与旧那一格同一套：
  /// 列表直接作废；图谱等自己缓存的面听世代号）。
  void _forgetMemoryReadings() {
    final container = _container;
    if (container == null) return;
    container.invalidate(memoryNotifierProvider);
    container.read(memoryGenerationProvider.notifier).state++;
  }

  /// 「全部清理」＝ 串着调前四格（人脸 → 声纹 → 文件 → 记忆与图谱）。
  ///
  /// ⚠️ **中途某格失败不吞**：抛出时前面已清的**照实保留**，回执里把
  /// 各格已删的数一起说（partial 的真话比「全清了」值钱）。
  Future<Map<String, dynamic>> _wipeEverything(String confirm) async {
    final tenant = _tenantId();
    final client = ref.read(telencephalonClientProvider);
    final faces = (await client.wipeFaces(tenant, confirm))['wiped'] as int? ?? 0;
    final voiceprints =
        (await client.wipeVoiceprints(tenant, confirm))['wiped'] as int? ?? 0;
    final documents =
        (await client.wipeDocuments(tenant, confirm))['wiped'] as int? ?? 0;
    final memory = await client.resetAllMemories(confirm);
    return <String, dynamic>{
      'wiped': faces + voiceprints + documents,
      'faces': faces,
      'voiceprints': voiceprints,
      'documents': documents,
      ...memory,
    };
  }
}

/// **一格核按钮** —— 点了弹窗、打字、确定，才执行。
class _WipeRow extends ConsumerStatefulWidget {
  const _WipeRow({
    required this.title,
    required this.desc,
    required this.phrase,
    required this.accepted,
    required this.execute,
    this.onMemoryWiped,
  });

  final String title;
  final String desc;

  /// 界面让用户照着打的那句（每格各说各的）。
  final String phrase;

  /// 口令逐字校验（记忆格认「完全重置」对；其余格认「完全删除」对）。
  final bool Function(String typed) accepted;

  final Future<Map<String, dynamic>> Function(String confirm) execute;

  /// 这一格清了记忆行 ⇒ 记忆读数要作废（人脸/声纹/文件三格不用）。
  final VoidCallback? onMemoryWiped;

  @override
  ConsumerState<_WipeRow> createState() => _WipeRowState();
}

class _WipeRowState extends ConsumerState<_WipeRow> {
  bool _working = false;
  Map<String, dynamic>? _outcome;
  String? _error;

  int _deleted(Map<String, dynamic> outcome) {
    final single = outcome['wiped'] as int?;
    if (single != null) return single;
    return (outcome['deleted_memories'] as int? ?? 0) +
        (outcome['deleted_triples'] as int? ?? 0) +
        (outcome['deleted_graph_nodes'] as int? ?? 0);
  }

  int _failed(Map<String, dynamic> outcome) =>
      (outcome['failed_memories'] as int? ?? 0) +
      (outcome['failed_triples'] as int? ?? 0) +
      (outcome['failed_graph_nodes'] as int? ?? 0);

  Future<void> _confirmAndRun() async {
    final l10n = AppLocalizations.of(context)!;
    // ⚠️ 弹窗自己持有 TextField 的控制器（见 [_WipeConfirmDialog]）——
    //   在这里建＋弹窗一关就 dispose 会撞「关闭动画还在构建 TextField」的
    //   use-after-dispose（控制器必须活到 TextField 真正拆掉之后）。
    final typed = await showDialog<String>(
      context: context,
      builder: (dialogContext) => _WipeConfirmDialog(
        title: widget.title,
        hint: l10n.memoryResetConfirmLabel(widget.phrase),
        phrase: widget.phrase,
        accepted: widget.accepted,
      ),
    );
    // ⚠️ **发出去的就是用户打的那句原话**（逐字纪律：客户端不兜底、不改写
    // —— 服务端认哪几句，客户端就把原话送上去）。
    final phrase = typed?.trim() ?? '';
    if (typed == null || !mounted || _working) return;
    setState(() {
      _working = true;
      _error = null;
      _outcome = null;
    });
    try {
      final result = await widget.execute(phrase);
      if (widget.onMemoryWiped != null) {
        widget.onMemoryWiped!();
      }
      if (!mounted) return;
      setState(() {
        _outcome = result;
        _working = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _working = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final outcome = _outcome;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.title,
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      widget.desc,
                      style: TextStyle(
                        fontSize: 11,
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              FilledButton.tonal(
                style: FilledButton.styleFrom(
                  backgroundColor: theme.colorScheme.errorContainer,
                  foregroundColor: theme.colorScheme.onErrorContainer,
                ),
                onPressed: _working ? null : _confirmAndRun,
                child: _working
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Text(l10n.memoryWipeAction),
              ),
            ],
          ),
          if (outcome != null && _failed(outcome) > 0) ...[
            const SizedBox(height: 6),
            Text(
              l10n.memoryResetPartial(
                outcome['deleted_memories'] as int? ?? 0,
                outcome['deleted_triples'] as int? ?? 0,
                outcome['deleted_graph_nodes'] as int? ?? 0,
                _failed(outcome),
              ),
              style: TextStyle(fontSize: 12, color: theme.colorScheme.error),
            ),
          ] else if (outcome != null && _deleted(outcome) == 0) ...[
            const SizedBox(height: 6),
            Text(
              l10n.memoryResetEmpty,
              style: TextStyle(fontSize: 12, color: theme.colorScheme.onSurfaceVariant),
            ),
          ] else if (outcome != null) ...[
            const SizedBox(height: 6),
            Text(
              l10n.memoryWipeResult(_deleted(outcome)),
              style: TextStyle(fontSize: 12, color: theme.colorScheme.onSurfaceVariant),
            ),
          ],
          if (outcome != null && outcome['capped'] == true) ...[
            const SizedBox(height: 6),
            Text(
              l10n.memoryResetCapped,
              style: TextStyle(fontSize: 12, color: theme.colorScheme.onSurfaceVariant),
            ),
          ],
          if (_error != null) ...[
            const SizedBox(height: 6),
            Text(
              l10n.memoryResetFailed(_error!),
              style: TextStyle(fontSize: 12, color: theme.colorScheme.error),
            ),
          ],
        ],
      ),
    );
  }
}

/// **确认弹窗** —— TextField 的控制器归这一个 State 管生命周期
/// （弹窗整个拆掉之后才 dispose，关闭动画期间 TextField 还活着）。
///
/// 「确定」只在口令**逐字**对上时亮；按了把**用户打的原话** pop 回去。
class _WipeConfirmDialog extends StatefulWidget {
  const _WipeConfirmDialog({
    required this.title,
    required this.hint,
    required this.phrase,
    required this.accepted,
  });

  final String title;
  final String hint;
  final String phrase;
  final bool Function(String typed) accepted;

  @override
  State<_WipeConfirmDialog> createState() => _WipeConfirmDialogState();
}

class _WipeConfirmDialogState extends State<_WipeConfirmDialog> {
  final _typed = TextEditingController();
  bool _matches = false;

  @override
  void dispose() {
    _typed.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return AlertDialog(
      title: Text(widget.title),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(widget.hint, style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: 8),
          TextField(
            controller: _typed,
            autofocus: true,
            decoration: InputDecoration(hintText: widget.phrase),
            onChanged: (_) => setState(() {
              _matches = widget.accepted(_typed.text);
            }),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(null),
          child: Text(MaterialLocalizations.of(context).cancelButtonLabel),
        ),
        // ⚠️ **没打对就不许发**（服务端也会拒——两道都留着才叫确认）。
        FilledButton(
          style: FilledButton.styleFrom(
            backgroundColor: Theme.of(context).colorScheme.error,
          ),
          onPressed:
              _matches ? () => Navigator.of(context).pop(_typed.text) : null,
          child: Text(l10n.memoryWipeConfirmAction),
        ),
      ],
    );
  }
}
