import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/memory_generation_provider.dart';
import '../../providers/telencephalon_provider.dart';
import '../../screens/memory_screen.dart' show memoryNotifierProvider;

/// 中文确认口令 —— 与端脑 `memory_reset::CONFIRM_PHRASE_ZH` **逐字**相同。
const String resetConfirmPhraseZh = '完全重置';

/// 英文确认口令 —— 与端脑 `memory_reset::CONFIRM_PHRASE_EN` **逐字**相同。
const String resetConfirmPhraseEn = 'RESET ALL';

/// **两句都认** —— 用户逐字要的是「打字『完全重置』确认」⇒ ⇒ 这一句在
/// **任何界面语言下**都得能打出来 ⇒ ⇒ 而英文界面下让用户打中文也不合理
/// ⇒ ⇒ 两句都收 ⇒ ⇒ **逐字**仍然逐字（「差不多」一律不算）。
const List<String> resetAcceptedPhrases = <String>[
  resetConfirmPhraseZh,
  resetConfirmPhraseEn,
];

/// 打出来的话**逐字**落在收的那几句里吗（首尾空白不算）。
bool isResetConfirmed(String typed) {
  final text = typed.trim();
  return text.isNotEmpty && resetAcceptedPhrases.contains(text);
}

/// **完全重置所有记忆** —— 那个「核按钮」（2026-12-03）。
///
/// ## 用户要的是什么（逐字）
///
/// 「设置中加入完全重置所有记忆的功能需要用户打字完全重置确认触发」
///
/// ⇒ ⇒ **打字确认是这一格的定义**，不是装饰：没打对 ⇒ ⇒ 按钮不许亮。
///
/// ## 为什么**打字**、不是「再点一次确认」
///
/// ⚠️「再点一次」挡不住**手快**；而这一格删的是「这个大脑记得关于用户的一切」
/// ⇒ ⇒ 宁可多打四个字 ⇒ ⇒ 也不许「点两下就没了」。
///
/// ## 为什么**服务端也要认这句口令**
///
/// 界面这一格是「让人不容易误触」；端脑那一格（`telencephalon/src/
/// memory_reset.rs`）是「让一个写坏的客户端**也**清不掉」⇒ ⇒ 两道都留着
/// 才叫「确认」。
///
/// ## 失败要说真话
///
/// 回包带**删掉的**与**没删掉的**两个数 ⇒ ⇒ 「清掉了 12 条，还有 3 条没删掉」
/// 必须**照实说** ⇒ ⇒ 不许在有失败时显示「已全部清空」。
class MemoryResetSection extends ConsumerStatefulWidget {
  const MemoryResetSection({super.key});

  @override
  ConsumerState<MemoryResetSection> createState() => _MemoryResetSectionState();
}

class _MemoryResetSectionState extends ConsumerState<MemoryResetSection> {
  final _typed = TextEditingController();
  bool _working = false;
  Map<String, dynamic>? _outcome;
  String? _error;

  @override
  void dispose() {
    _typed.dispose();
    super.dispose();
  }

  bool get _matches => isResetConfirmed(_typed.text);

  int get _failed =>
      (_outcome?['failed_memories'] as int? ?? 0) +
      (_outcome?['failed_triples'] as int? ?? 0) +
      (_outcome?['failed_graph_nodes'] as int? ?? 0);

  int get _deleted =>
      (_outcome?['deleted_memories'] as int? ?? 0) +
      (_outcome?['deleted_triples'] as int? ?? 0) +
      (_outcome?['deleted_graph_nodes'] as int? ?? 0);

  Future<void> _reset() async {
    // ⚠️ **没打对就不许发**（服务端也会拒，但界面这一层是「让人不容易误触」）。
    if (!_matches || _working) return;
    setState(() {
      _working = true;
      _error = null;
      _outcome = null;
    });
    // ⚠️ **容器先取好** —— 重置要跑一会儿（逐行删），用户可能在这期间离开
    //   这一页 ⇒ ⇒ 离开之后 `ref` 不能再用，而「读数作废」这一步**不许跳过**。
    final container = ProviderScope.containerOf(context);
    try {
      final result = await ref
          .read(telencephalonClientProvider)
          .resetAllMemories(_typed.text.trim());
      // ⚠️ **盘上清空了 ⇒ 界面上的读数必须跟着走**（2026-12-05 真机）——
      //   记忆列表住在常驻的 provider 里、图谱住在记忆中心那一屏的状态里
      //   ⇒ ⇒ 不作废 ⇒ ⇒ 回到那两页看到的仍是**重置前**的旧读数
      //   ⇒ ⇒ 「清空了」与「没清空」同形。
      //   · 列表：直接作废那个 provider（没人挂着也作废 ⇒ 下次读是新读数）；
      //   · 图谱等自己缓存的面：听世代号自己重取（见 `memoryGenerationProvider`）。
      //   ⚠️ **不问删掉了几条**——哪怕一条都没删（本来就没有），读数也以盘上为准。
      container.invalidate(memoryNotifierProvider);
      container.read(memoryGenerationProvider.notifier).state++;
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
    final scheme = Theme.of(context).colorScheme;
    final phrase = l10n.memoryResetPhrase;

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
              color: scheme.onSurface,
            ),
          ),
          const SizedBox(height: 4),
          const SizedBox(height: 4),
          Text(
            l10n.memoryResetDesc,
            style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 4),
          Text(
            l10n.memoryResetKeeps,
            style: TextStyle(fontSize: 11, color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _typed,
            decoration: InputDecoration(
              labelText: l10n.memoryResetConfirmLabel(phrase),
              hintText: phrase,
            ),
            onChanged: (_) => setState(() {
              _error = null;
            }),
          ),
          const SizedBox(height: 8),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: scheme.error,
              foregroundColor: scheme.onError,
            ),
            onPressed: _matches && !_working ? _reset : null,
            child: _working
                ? const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : Text(l10n.memoryResetAction),
          ),
          if (_typed.text.trim().isNotEmpty && !_matches) ...[
            const SizedBox(height: 6),
            Text(
              l10n.memoryResetMismatch,
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ],
          if (_error != null) ...[
            const SizedBox(height: 6),
            Text(
              l10n.memoryResetFailed(_error!),
              style: TextStyle(fontSize: 12, color: scheme.error),
            ),
          ],
          if (_outcome != null && _failed > 0) ...[
            const SizedBox(height: 6),
            Text(
              l10n.memoryResetPartial(
                _outcome!['deleted_memories'] as int? ?? 0,
                _outcome!['deleted_triples'] as int? ?? 0,
                _outcome!['deleted_graph_nodes'] as int? ?? 0,
                _failed,
              ),
              style: TextStyle(fontSize: 12, color: scheme.error),
            ),
          ],
          if (_outcome != null && _failed == 0 && _deleted == 0) ...[
            const SizedBox(height: 6),
            Text(
              l10n.memoryResetEmpty,
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ],
          if (_outcome != null && _failed == 0 && _deleted > 0) ...[
            const SizedBox(height: 6),
            Text(
              l10n.memoryResetResult(
                _outcome!['deleted_memories'] as int? ?? 0,
                _outcome!['deleted_triples'] as int? ?? 0,
                _outcome!['deleted_graph_nodes'] as int? ?? 0,
              ),
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ],
          if (_outcome != null && _outcome!['capped'] == true) ...[
            const SizedBox(height: 6),
            Text(
              l10n.memoryResetCapped,
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
          ],
        ],
      ),
    );
  }
}
