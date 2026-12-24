import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/brain_model_source_provider.dart';
import '../../services/encephalon/encephalon_mobile_provider.dart';
import '../../services/error_exit.dart';
// ⚠️ **本地权重的注册那套** —— 与全局默认那一行共用同一份。
import 'local_model_registration.dart';

/// 「跟随全局默认」在下拉框里的哨兵值。
///
/// 不能用空串 —— `DropdownButton` 的 value 语义是「精确匹配某一项」，
/// 空串容易和别的空值撞在一起。
const String _kFollowGlobal = '__follow_global__';

/// 一个叶区的「对话模型」覆盖行：跟随全局 / 本地权重 / 某个云端。
///
/// 能力 tab 首卡的叶区段与叶区 Agents 页**共用这一行** —— 同一份状态
/// （`brainModelSourceProvider`）、同一条下发链（`applyLobeOverride`），
/// 两处改的是同一件事，就不许有两份实现各算各的。
///
/// ⚠️ 只管**对话模型**这一类：大脑的 per-lobe 覆盖（路由负载的
/// `lobe_models`）只有这一维；语音等分档默认大脑只给了全局。
class LobeModelOverrideRow extends ConsumerWidget {
  /// 叶区名（大脑登记表里的名字 —— 路由负载 `lobe_models` 的键）。
  final String lobe;

  /// 行首标题（null = 不画 —— 宿主自己已经画了叶区是谁）。
  final String? title;

  /// 标题下的一行说明（叶区是干什么的；空 = 不画）。
  final String? subtitle;

  /// 只列**能看图**的候选（大脑目录里 `capability == 'vision'` 那一类）。
  ///
  /// ⚠️ 大脑的槽位表说这一叶区的对话模型 `input` 里带 `image`
  /// ⇒ ⇒ 它的对话模型**必须能看图** ⇒ ⇒ 给一个纯文本模型当选项
  /// ＝ 给一个**必然失败**的选项（失败长得像成功）。
  ///
  /// ⚠️ 只影响**候选**；「当前实际生效」那一行仍然按**全部**选项算
  /// ⇒ ⇒ 界面不会把「生效中但看不了图」这件事藏起来（另有一句提醒）。
  final bool visionOnly;

  const LobeModelOverrideRow({
    super.key,
    required this.lobe,
    this.title,
    this.subtitle,
    this.visionOnly = false,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final sourceState = ref.watch(brainModelSourceProvider);
    // ⚠️ **候选面 = 云端 ∪ 本地**（2026-12-03「本地也要按枚选」刀）—
    // 本地那一枚枚也是候选 ⇒ ⇒ 不然全局那一行挑得到本地、这里挑不到
    // ⇒ ⇒ 两处各算各的。
    final options = [
      ...(ref.watch(brainProviderOptionsProvider).value ??
          const <BrainModelOption>[]),
      ...(ref.watch(brainLocalChatOptionsProvider).value ??
          const <BrainModelOption>[]),
    ];

    final override = sourceState.lobeOverrides[lobe];
    final rawValue = override?.raw ?? _kFollowGlobal;

    // ⚠️ **候选按这一叶区的要求过滤** —— 槽位表说它的对话模型 `input`
    // 里带 `image` ⇒ ⇒ 只列**能看图**的那一类 ⇒ ⇒ 不给一个必然失败的
    // 选项（纯文本模型当视觉上游必坏）。
    final candidates = visionOnly
        ? options
              .where((o) => o.chatCategory == ModelChatCategory.vision)
              .toList()
        : options;

    // ⚠️ **旧格式覆盖（cloud:<pid>，只有供应商段）在这里归一化**：解析
    // 回退该供应商第一条能对话的模型 ⇒ 显示按实际生效的那一枚；供应商
    // 没了 ⇒ 生效回落全局默认 ⇒ 显示跟随全局（与 effectiveLobeSource
    // 一致 —— 界面显示的跟实际跑的是一回事）。
    final overridePid = override?.cloudModelId;
    var normalized = rawValue;
    if (override != null &&
        overridePid != null &&
        override.cloudModel == null) {
      BrainModelOption? match;
      for (final o in options) {
        if (o.id == overridePid) {
          match = o;
          break;
        }
      }
      normalized = match == null
          ? _kFollowGlobal
          : (BrainModelSource.cloudModel(match.id, match.model).raw ??
              _kFollowGlobal);
    } else if (override != null &&
        override.isLocal &&
        override.localModel == null) {
      // ⚠️ **旧存值（笼统的 local）⇒ 归一化成「本地候选里的第一枚」**
      // （与 resolve 同一格）—— 那一档不再是可选项 ⇒ ⇒ 显示的那一
      // 枚就是下发链算的那一枚。
      final local = firstLocalChatOption(options);
      // ⚠️⚠️ **本地一个候选都没有 ⇒ 不许落成「跟随全局默认」** ——
      // 那一格仍是「这一叶区走本地」（旧契约：null = 强制本地）⇒ ⇒
      // 显示旧值（灰的、不可选）⇒ ⇒ 说真话：本地模型一个都看不到。
      normalized = local == null
          ? BrainModelSource.local
          : (BrainModelSource.localModel(local.model).raw ?? _kFollowGlobal);
    }

    // 覆盖指向的那枚模型**被删了** ⇒ 下拉框里没有这一项 ⇒ 退回「跟随
    // 全局」。（不退回的话 `DropdownButton` 会因为找不到匹配项而断言失败 ——
    // 整个页面直接崩。）
    // ⚠️ **旧存值（笼统 local）且本地一个候选都没有** ⇒ 那一格摆**旧值**
    // （不可选）⇒ ⇒ 不许落成「跟随全局默认」（那会静默改掉用户显式设
    // 的「这一叶区走本地」）。
    final legacyLocal = override != null &&
        override.isLocal &&
        override.localModel == null &&
        firstLocalChatOption(options) == null;

    final selectable = <String>{
      _kFollowGlobal,
      if (legacyLocal) BrainModelSource.local,
      // ⚠️ **没有笼统的「整个 neuron」那一项**（2026-12-03「本地也要
      // 按枚选」刀）—— 本地是一枚枚可选的。
      for (final o in candidates)
        o.isLocal
            ? (BrainModelSource.localModel(o.model).raw ?? '')
            : (BrainModelSource.cloudModel(o.id, o.model).raw ?? ''),
    };
    final currentValue =
        selectable.contains(normalized) ? normalized : _kFollowGlobal;

    // 「当前实际生效」—— 跟路由负载用**同一套**算法
    // （`effectiveLobeSource`），否则界面显示的跟实际跑的不是一回事。
    // ⚠️ 这里传**全部**选项（不是过滤后的候选）⇒ ⇒ 「生效中但看不了图」
    // 那一格能被**说出来**（下面那句提醒）⇒ ⇒ 界面不撒这个谎。
    final effective = effectiveLobeSource(
      routing: sourceState.routing,
      lobe: lobe,
      options: options,
    );

    // ⚠️ **生效中的那个看不了图** ⇒ ⇒ 说出来（不静默）：这一叶区要的是
    // 能看图的对话模型，而现在生效的是纯文本那一类。
    // ⚠️ 模型级候选之后（2026-12-03），判的是**生效的那枚模型**（不是
    // 供应商）：生效模型不在「能看图」的候选里 ⇒ 生效中的是纯文本 ⇒
    // 说出来。`null` = 本地权重 ⇒ 不判（保持旧行为）。
    final effectiveModelId = upstreamModelIdOf(effective, options);
    final visionMismatch =
        visionOnly &&
        effectiveModelId != null &&
        !candidates.any((o) => o.model == effectiveModelId);

    final textTheme = Theme.of(context).textTheme;
    final description = subtitle?.trim() ?? '';

    return Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (title != null) Text(title!, style: textTheme.titleSmall),
              if (description.isNotEmpty)
                Text(
                  description,
                  style: textTheme.bodySmall,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              Text(
                _effectiveText(l10n, effective, options),
                style: textTheme.bodySmall,
              ),
              if (visionMismatch)
                Text(
                  l10n.brainLobeVisionMismatch,
                  style: textTheme.bodySmall?.copyWith(
                    color: Theme.of(context).colorScheme.error,
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(width: 12),
        // ⚠️ Flexible ＋ isExpanded ＋ 单行截断 —— 不展开时按钮的固有
        // 宽度＝**最长候选**（显示区是全体候选的 IndexedStack）＋箭头，
        // 长供应商名会把外层 Row 撑到右溢出（真机 2026-11-15 能力页
        // 黄黑条纹同族；这一行与叶区 Agents 页共用）。
        Flexible(
          child: DropdownButton<String>(
            value: currentValue,
            isExpanded: true,
            underline: const SizedBox.shrink(),
            items: [
              DropdownMenuItem(
                value: _kFollowGlobal,
                child: Text(l10n.encephalonLobeFollowGlobal),
              ),
              // ⚠️ **没有笼统的「整个 neuron」那一项**（本地按枚选）。
              // ⚠️ 唯一例外：**旧存值**那一格（本地一个候选都没有时）——
              // 摆出来说真话，但**不可选**（不是又加回去一个桶）。
              if (legacyLocal)
                DropdownMenuItem(
                  value: BrainModelSource.local,
                  enabled: false,
                  child: Text(
                    l10n.encephalonModelLocalNeuron,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              for (final o in candidates)
                DropdownMenuItem(
                  value: o.isLocal
                      ? BrainModelSource.localModel(o.model).raw
                      : BrainModelSource.cloudModel(o.id, o.model).raw,
                  child: Text(
                    o.displayName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
            ],
            onChanged: (value) async {
              if (value == null) return;
              final source = value == _kFollowGlobal
                  ? const BrainModelSource.auto()
                  : BrainModelSource.parse(value);
              // ⚠️⚠️ **本地那一枚：先确保它在 neuron 注册表里真的在**
              // （注册面 = 大脑 neuron/admin/model）⇒ ⇒ 不然存得进去、
              // 请求必败、界面却说「已应用」（失败长得像成功）⇒ ⇒ 与
              // 全局默认那一行**同一套**注册。
              final localId = source.localModel;
              if (localId != null) {
                final registered = await ensureLocalModelRegistered(
                  context,
                  ref,
                  localId,
                );
                if (!registered) return; // 失败已出声 ⇒ 不往下走。
              }
              final ok = await ref
                  .read(encephalonMobileProvider.notifier)
                  .applyLobeOverride(lobe, source);
              if (!context.mounted) return;
              // ⚠️ **成功与失败两种语气** —— 成功是「确认」（会自己走），
              // 失败是**失败**（驻留、可关）⇒ ⇒ 不许再混成一条。
              if (ok) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text(l10n.encephalonLobeRoutingApplied)),
                );
              } else {
                ErrorExit.show(
                  l10n.encephalonLobeRoutingFailed,
                  kind: ErrorExitKind.error,
                  context: context,
                );
              }
            },
          ),
        ),
      ],
    );
  }

  /// 「当前用的是哪个」的说明文字。
  String _effectiveText(
    AppLocalizations l10n,
    BrainModelSource effective,
    List<BrainModelOption> options,
  ) {
    if (effective.isLocal) return l10n.encephalonLobeEffectiveLocal;
    // ⚠️ 按实际生效的那枚模型显示（auto = 第一条；旧格式覆盖 = 该供应
    // 商第一条能对话的 —— 与下发链同一把尺，见 effectiveModelIdOf）。
    final modelId = effectiveModelIdOf(effective, options);
    if (modelId == null) return l10n.encephalonLobeEffectiveLocal;
    for (final o in options) {
      if (o.model == modelId) {
        return l10n.encephalonLobeEffectiveCloud(o.displayName);
      }
    }
    return l10n.encephalonLobeEffectiveLocal;
  }
}
