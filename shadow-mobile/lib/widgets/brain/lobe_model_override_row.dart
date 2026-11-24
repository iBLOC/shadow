import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/brain_model_source_provider.dart';
import '../../services/encephalon/encephalon_mobile_provider.dart';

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
/// ⚠️ 只管**对话模型**这一类：端脑的 per-lobe 覆盖（路由负载的
/// `lobe_models`）只有这一维；语音等分档默认端脑只给了全局。
class LobeModelOverrideRow extends ConsumerWidget {
  /// 叶区名（端脑登记表里的名字 —— 路由负载 `lobe_models` 的键）。
  final String lobe;

  /// 行首标题（null = 不画 —— 宿主自己已经画了叶区是谁）。
  final String? title;

  /// 标题下的一行说明（叶区是干什么的；空 = 不画）。
  final String? subtitle;

  /// 只列**能看图**的候选（大脑目录里 `capability == 'vision'` 那一类）。
  ///
  /// ⚠️ 端脑的槽位表说这一叶区的对话模型 `input` 里带 `image`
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
    final options =
        ref.watch(brainProviderOptionsProvider).value ??
        const <BrainModelOption>[];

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

    // 覆盖指向的供应商**被删了** ⇒ 下拉框里没有这一项 ⇒ 退回「跟随
    // 全局」。（不退回的话 `DropdownButton` 会因为找不到匹配项而断言失败 ——
    // 整个页面直接崩。）
    final selectable = <String>{
      _kFollowGlobal,
      BrainModelSource.local,
      for (final o in candidates) BrainModelSource.cloud(o.id).raw ?? '',
    };
    final currentValue =
        selectable.contains(rawValue) ? rawValue : _kFollowGlobal;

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
    final effectiveId = effective.cloudModelId;
    final visionMismatch =
        visionOnly &&
        effectiveId != null &&
        !candidates.any((o) => o.id == effectiveId);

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
              DropdownMenuItem(
                value: BrainModelSource.local,
                child: Text(l10n.encephalonModelLocalNeuron),
              ),
              for (final o in candidates)
                DropdownMenuItem(
                  value: BrainModelSource.cloud(o.id).raw,
                  child: Text(
                    o.name,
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
              final ok = await ref
                  .read(encephalonMobileProvider.notifier)
                  .applyLobeOverride(lobe, source);
              if (!context.mounted) return;
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text(
                    ok
                        ? l10n.encephalonLobeRoutingApplied
                        : l10n.encephalonLobeRoutingFailed,
                  ),
                ),
              );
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
    final id = effective.cloudModelId;
    if (id == null) {
      // 「自动」= 第一条可对话选项（options 已过滤 ⇒ 直接取第一条）。
      return options.isEmpty
          ? l10n.encephalonLobeEffectiveLocal
          : l10n.encephalonLobeEffectiveCloud(options.first.name);
    }
    for (final o in options) {
      if (o.id == id) return l10n.encephalonLobeEffectiveCloud(o.name);
    }
    return l10n.encephalonLobeEffectiveLocal;
  }
}
