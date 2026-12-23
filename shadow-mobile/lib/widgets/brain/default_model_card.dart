import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/brain_model_source_provider.dart';
import '../../providers/encephalon_provider.dart';
import '../../services/encephalon/encephalon_mobile_provider.dart';
import '../../services/error_exit.dart';
import '../glass_card.dart';
import 'capability_default_section.dart';
// ⚠️ **本地权重的注册那套**（已注册 ⇄ 要注册 ⇄ 真注册）—— 与叶区
// 那一行共用同一份（不许一处注册、一处不注册）。
import 'local_model_registration.dart';

/// 「默认模型」卡 —— 大脑**每一类**模型的**全局**默认各用哪个。
///
/// 住在能力 tab 落地首屏，是「大脑用哪个模型」的**全局**入口（叶区那一层
/// 在「代理」页 —— 见下面的「叶区段不在这里」）。
///
/// ## 不是二选一
///
/// ⚠️ 以前这张卡是一组单选（本地权重 / 某个云端）⇒ ⇒ 读起来像「整个大脑
/// 要么本地、要么云端」。实际上大脑是**混合态**：每一类模型各有各的默认
/// （对话可以走云端、语音识别留在本地），每个叶区还能单独换一边。
/// ⇒ ⇒ 所以卡片是一张**按类的表**，一类一行，各选各的：
///
/// - **对话模型**（[_ChatModelRow]）—— 本地权重或某个云端；写路由面
///   （`applyModelSource` ⇒ 落盘 + 下发大脑，不重启生效）；
/// - **语音识别 / 语音合成 / 图片生成 …**（[CapabilityDefaultSection]）——
///   大脑真的会读的那几档，写分档默认面。
///
/// ⚠️ **叶区段不在这里** —— 它在「代理」页（`agents_screen.dart`）⇒ ⇒
/// 「每个叶区用哪个模型」这件事**只有一处**能改。两处各算各的 ⇒ ⇒ 用户
/// 在这一页改了、那边显示的却是另一份（那一族的老坑）。
///
/// ⚠️ 这一刀之前同一件事被**拆成两半**：这里有一整段叶区段（每个叶区一行
/// ＋ 按**全局** `engine_resolved` 给**每一个**叶区渲染全部档 ⇒ ⇒ 前额叶
/// 底下也冒出「语音识别 / 语音合成」），代理页只有一行对话下拉。
///
/// ⚠️ 选项**直读大脑**的供应商目录（App 本地不镜像供应商表）：
/// loading / error 都要说真话，不许静默空列表装作「没有云供应商」。
class DefaultModelCard extends ConsumerWidget {
  const DefaultModelCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final sourceState = ref.watch(brainModelSourceProvider);
    final optionsAsync = ref.watch(brainProviderOptionsProvider);
    // ⚠️ **本地（neuron 权重）也按枚选**（2026-12-03「本地也要按枚选」
    // 刀）：本地那一档不再是「整个 neuron」一个桶，而是**盘上注册着的
    // 那一枚枚** ⇒ ⇒ 两个来源合并成**一份候选面**（云端 + 本地）。
    final localOptionsAsync = ref.watch(brainLocalChatOptionsProvider);
    final localOptions =
        localOptionsAsync.value ?? const <BrainModelOption>[];

    return GlassCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                Icons.star_outline,
                size: 20,
                color: Theme.of(context).colorScheme.primary,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  l10n.encephalonModelSourceTitle,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            l10n.encephalonModelSourceHint,
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 12),
          optionsAsync.when(
            data: (options) => _ChatModelRow(
              sourceState: sourceState,
              // ⚠️ **云端 + 本地 合成一份候选面**（本地按枚选）——
              // 下拉里「本地那一枚」与「云端那一枚」是同一类东西，
              // 用户不该被两个来源分成两套心智。
              options: [...options, ...localOptions],
            ),
            loading: () => const Padding(
              padding: EdgeInsets.all(12),
              child: Center(child: CircularProgressIndicator()),
            ),
            // 读不到目录 ⇒ 说真话（大脑没起 / 钥匙不对 / 地址不对），
            // 不画成「没有可选模型」。
            error: (_, _) => Text(
              l10n.encephalonModelOptionsUnavailable,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
          const SizedBox(height: 12),
          // ⚠️ **默认视觉模型**（2026-12-03）—— 对话默认那枚看不了图时，
          // 带图的那一问自动回落到这一档（读者＝发送面的分流闭包）。
          const _VisionModelRow(),
          const SizedBox(height: 12),
          const CapabilityDefaultSection(),
          const SizedBox(height: 8),
          // ⚠️ **只做导航/说明，不复制任何模型状态** —— 复制一份状态就是
          // 「两处各算各的」那一族的老坑。
          const _LobeModelsHint(),
        ],
      ),
    );
  }
}

/// 底部那一行：**各叶区用哪个模型就在下面这一页设置**。
///
/// ⚠️ **不再给「去代理页」那个按钮**（2026-11-23）—— 这张卡**搬进**了
/// 代理页 ⇒ ⇒ 那个按钮会从代理页跳回代理页 ⇒ ⇒ **点了没反应**
/// ⇒ ⇒ 不如一句话说清「在下面」。
class _LobeModelsHint extends StatelessWidget {
  const _LobeModelsHint();

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final textTheme = Theme.of(context).textTheme;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Icon(
          Icons.account_tree_outlined,
          size: 16,
          color: Theme.of(context).colorScheme.primary,
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(l10n.brainModelCardLobeHint, style: textTheme.bodySmall),
        ),
      ],
    );
  }
}

/// 「对话模型」这一行 —— 全局默认的对话模型：本地权重，或某个云端的
/// **某一枚**模型（候选是模型级 —— 2026-12-03「默认对话模型要选具体
/// 模型」刀；旧实现一家供应商只出一条、生效模型靠 selected_model 隐式
/// 决定 ⇒ 用户永远挑不了那家下面其他具体的模型）。
///
/// 文本模型与视觉模型都是对话上游（视觉 = 还能看图的对话模型）⇒ ⇒
/// 同一个下拉里，每条带上自己是哪一种；显示名带供应商前缀（同一枚
/// 模型 id 可以挂在两家供应商下）。
class _ChatModelRow extends ConsumerWidget {
  final BrainModelSourceState sourceState;
  final List<BrainModelOption> options;

  const _ChatModelRow({
    required this.sourceState,
    required this.options,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final textTheme = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    final notifier = ref.read(encephalonMobileProvider.notifier);

    // 实际在用的是哪个 —— 用户没显式选过时是「自动」（第一条可对话
    // 选项，没有就是本地权重）。resolve 与下发链用**同一份**选项列表。
    final effective = BrainModelSource.resolve(sourceState.source, options);
    // ⚠️ 候选是模型级 ⇒ 下拉值带**模型段**（cloud:<pid>|<model>）。旧格式
    // 存值（只有供应商段）在这里被**归一化**成实际生效的那一枚显示 ——
    // 不然 DropdownButton 找不到匹配项（调试态整页断言崩）。
    // ⚠️ **本地那一枚的来源串是 `local:<id>`**（items 里那一项就是这么
    // 写的）⇒ ⇒ 这里也得按本地那一档算 ⇒ ⇒ 不然 `initialValue` 匹配
    // 不到任何一项 ⇒ ⇒ `DropdownButton` 断言崩（调试态整页崩）。
    // ⚠️ **没有可选项 ⇒ 不选中任何一项**（`initialValue: null`）——
    // 硬塞一个不存在的值会让 `DropdownButtonFormField` 断言崩（整
    // 页建不出来）⇒ ⇒ 那一格空着＝真话（本地一个候选都没有）。
    // ⚠️ **旧存值（笼统 local）且本地一个候选都没有** ⇒ 那一格摆**旧值**
    // （不可选）⇒ ⇒ 不许落成「跟随全局默认」/ 空选中（那会静默改掉
    // 用户显式设的「走本地」）⇒ ⇒ 说真话：本地模型一个都看不到。
    final legacyLocal = sourceState.source.isLocal &&
        sourceState.source.localModel == null &&
        firstLocalChatOption(options) == null;
    final selected = legacyLocal
        ? BrainModelSource.local
        : (effective == null
            ? null
            : (effective.isLocal
                ? BrainModelSource.localModel(effective.model).raw
                : BrainModelSource.cloudModel(effective.id, effective.model).raw));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        DropdownButtonFormField<String>(
          // ⚠️ key 里带当前值 ⇒ ⇒ 换完之后这一行会**重建** ⇒ ⇒ 下拉框里
          // 显示的是新值（`initialValue` 只在首次 build 时读）。
          key: ValueKey<String>('chat-default-$selected'),
          initialValue: selected,
          isExpanded: true,
          decoration: InputDecoration(
            labelText: l10n.brainChatModelLabel,
            border: const OutlineInputBorder(),
            isDense: true,
          ),
          items: [
            // ⚠️ **没有笼统的「整个 neuron」那一项**（2026-12-03「本地也
            // 要按枚选」刀）—— 本地权重是**一枚枚**可选的 ⇒ ⇒ 用户挑得
            // 到具体哪一枚（挑不到 ＝ 选了个空桶）。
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
            for (final o in options)
              DropdownMenuItem(
                // ⚠️ **本地那一枚的来源串是 `local:<id>`**（本地权重没有
                // 供应商 ⇒ ⇒ 不与云端的 `cloud:<pid>|<mid>` 混淆）。
                value: o.isLocal
                    ? BrainModelSource.localModel(o.model).raw
                    : BrainModelSource.cloudModel(o.id, o.model).raw,
                // ⚠️⚠️ **账本判「本机装不下」⇒ 置灰**（2026-12-05）——
                // 能选、一用就 400（minicpm5-2b 真机那一格）不许再发生；
                // 判不了（false/null）不置灰。
                enabled: o.memoryBlocked != true,
                child: Row(
                  children: [
                    Flexible(
                      child: Text(
                        o.displayName,
                        overflow: TextOverflow.ellipsis,
                        style: o.memoryBlocked == true
                            ? textTheme.bodyMedium?.copyWith(
                                color: scheme.outline,
                              )
                            : null,
                      ),
                    ),
                    const SizedBox(width: 8),
                    if (o.memoryBlocked == true)
                      Flexible(
                        child: Text(
                          o.memoryNote ?? '',
                          overflow: TextOverflow.ellipsis,
                          style: textTheme.labelSmall?.copyWith(
                            color: scheme.outline,
                          ),
                        ),
                      )
                    else
                      Text(
                        o.chatCategory == ModelChatCategory.vision
                            ? l10n.modelCategoryVision
                            : l10n.modelCategoryText,
                        style: textTheme.labelSmall?.copyWith(
                          color: scheme.primary,
                        ),
                      ),
                  ],
                ),
              ),
          ],
          onChanged: (value) async {
            if (value == null) return;
            final source = BrainModelSource.parse(value);
            // ⚠️ **本地那一枚：先确保它在 neuron 注册表里真的在**
            // （注册面 = 大脑 `POST /api/encephalon/neuron/admin/model`）
            // ⇒ ⇒ 选完就能用，不必等重启（启动扫描只覆盖开机时就在盘上的
            // 那批 ⇒ ⇒ 这一次下载的那枚不在里面 ⇒ ⇒ 注册面是唯一即时
            // 通路）。**注册失败要说真话**（不静默换一枚）。
            final localId = source.localModel;
            if (localId != null) {
              final registered = await ensureLocalModelRegistered(
                context,
                ref,
                localId,
              );
              if (!registered) return; // 失败已出声 ⇒ 不往下走。
            }
            final ok = await notifier.applyModelSource(source);
            if (!context.mounted) return;
            // ⚠️ **成功与失败两种语气** —— 成功是「确认」（会自己走），
            // 失败是**失败**（驻留、可关）⇒ ⇒ 不许再混成一条。
            if (ok) {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text(l10n.encephalonModelSourceApplied)),
              );
            } else {
              ErrorExit.show(
                l10n.encephalonModelSourceFailed,
                kind: ErrorExitKind.error,
                context: context,
              );
            }
          },
        ),
        const SizedBox(height: 6),
        // 这一类此刻落在哪一边 —— 混合态要一眼看得出来。
        Row(
          children: [
            _SourceBadge(
              // ⚠️ **本地那一枚也是「本地」**（不是云端）—— 徽章说错就是
              // 界面在撒谎（用户会以为走了云端）。
              label: effective == null || effective.isLocal
                  ? l10n.brainModelBadgeLocal
                  : l10n.brainModelBadgeCloud,
            ),
            if (effective != null) ...[
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  // ⚠️ **本地那一枚只显示模型名** —— 它没有地址（本地
                  // 权重）⇒ ⇒ 画「 · <id>」会多出一个空的点 ⇒ ⇒
                  // 看着像地址栏。
                  effective.isLocal
                      ? effective.model
                      : '${effective.baseUrl} · ${effective.model}',
                  style: textTheme.bodySmall,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ],
        ),
        if (options.isEmpty) ...[
          const SizedBox(height: 8),
          Text(l10n.encephalonModelNoCloudProvider, style: textTheme.bodySmall),
        ],
      ],
    );
  }
}

/// 「默认视觉模型」这一行 —— **带图对话的回落档**。
///
/// ⚠️ 什么时候有用（2026-12-03「默认视觉模型」刀）：对话默认选的那枚
/// **看不了图/视频**时，带图的那一问自动换这一档发（读者＝发送面
/// `BrainLlmProvider.visionModelOverride`，见 customer_service_screen）。
///
/// ⚠️ 存储落在**大脑面分档默认表**的 `vision` 键（大脑词表有 vision，
/// 但分档区不渲染它 —— 那张区按「大脑自己读的档」画；这一档的读者是
/// **客户端发送面** ⇒ 在这张卡里自己渲染，不是「存了没人读」）。
/// 写路径与分档区**同一格**：先大脑、后本地，整份替换 ⇒ 先合并基线。
///
/// ⚠️ 候选 = 对话候选里**能看图**的那部分（同一份目录、同一把尺子），
/// 按上游模型 id 去重 —— 这一格存的是**模型 id**，两家挂同一枚模型时
/// 注册面也只要一份（buildModelRoutingPayload 同一把尺）。
class _VisionModelRow extends ConsumerWidget {
  const _VisionModelRow();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final textTheme = Theme.of(context).textTheme;
    final options =
        ref.watch(brainProviderOptionsProvider).value ??
        const <BrainModelOption>[];

    // 按上游模型 id 去重（显示取第一条出现的供应商前缀 —— 与注册面
    // 的去重尺子一致）。
    final seen = <String>{};
    final candidates = <BrainModelOption>[];
    for (final o in options) {
      if (o.chatCategory != ModelChatCategory.vision) continue;
      if (!seen.add(o.model)) continue;
      candidates.add(o);
    }

    // 当前值：大脑面那份为真源；本地 durable 副本兜底（大脑面还没回读
    // 时，不把用户配过的值显示成「没配」）。
    final defaults =
        ref.watch(brainModelDefaultsProvider).valueOrNull?.defaults ??
            const <String, String>{};
    final local = ref.watch(brainModelSourceProvider).capabilityDefaults;
    final current = defaults['vision'] ?? local['vision'] ?? '';

    // 当前对话默认本身能看图 ⇒ 这一行此刻用不上 —— 小字说出来（不藏）。
    final effective = BrainModelSource.resolve(
      ref.watch(brainModelSourceProvider).source,
      options,
    );
    final chatSeesImages =
        effective != null &&
        effective.chatCategory == ModelChatCategory.vision;

    final Widget picker;
    if (candidates.isEmpty) {
      // 目录里没有能看图的候选 ⇒ 说真话，不画空下拉（选了没人用）。
      picker = Text(
        l10n.brainVisionModelEmpty,
        style: textTheme.bodySmall,
      );
    } else {
      picker = DropdownButtonFormField<String>(
        // ⚠️ key 里带当前值 ⇒ 保存后这一行重建 ⇒ 显示的是新值。
        key: ValueKey<String>('vision-default-$current'),
        initialValue: current,
        isExpanded: true,
        decoration: InputDecoration(
          labelText: l10n.brainVisionModelLabel,
          border: const OutlineInputBorder(),
          isDense: true,
        ),
        items: [
          DropdownMenuItem(
            value: '',
            child: Text(l10n.capabilityDefaultUnset),
          ),
          for (final o in candidates)
            DropdownMenuItem(
              value: o.model,
              child: Text(
                o.displayName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          // ⚠️ 当前值不在候选里也要显示（被删了 / 目录没回）—— 抹掉它
          // ＝ 静默改掉用户设置。
          if (current.isNotEmpty &&
              !candidates.any((o) => o.model == current))
            DropdownMenuItem(
              value: current,
              child: Text(
                current,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
        ],
        onChanged: (v) => _apply(context, ref, v),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        picker,
        const SizedBox(height: 4),
        Text(l10n.brainVisionModelHint, style: textTheme.bodySmall),
        if (chatSeesImages)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              l10n.brainVisionModelCapableNotice,
              style: textTheme.bodySmall,
            ),
          ),
      ],
    );
  }

  /// 下发视觉档 —— 与分档区 `_CapabilityRow._apply` 同一条路：
  /// **先大脑、后本地**，整份替换 ⇒ 先合并基线（别把别的档抹掉）。
  Future<void> _apply(BuildContext context, WidgetRef ref, String? id) async {
    final l10n = AppLocalizations.of(context)!;
    final client = ref.read(encephalonClientProvider);
    final messenger = ScaffoldMessenger.of(context);

    final local = ref.read(brainModelSourceProvider).capabilityDefaults;
    final view = ref.read(brainModelDefaultsProvider).valueOrNull;
    final trimmed = (id ?? '').trim();
    final next = mergeCapabilityDefaultsForPush(
      // ⚠️ **基线不是并集**（2026-12-20 真机读数驱动）—— 脑面非空 ⇒ 以
      // 脑面为准（脑面没有的格是**残留**）；脑面全空 ⇒ 以本地副本为准
      // （回灌源）。依据见 [capabilityDefaultsBaseline]。
      local: capabilityDefaultsBaseline(
        local: local,
        remote: view?.defaults ?? const {},
      ),
      remote: view?.defaults ?? const {},
      capability: 'vision',
      model: trimmed,
    );

    try {
      await client.setCapabilityDefaults(next);
      // ⚠️ 大脑收下了才落本地（顺序反了＝界面说已设置、实际没有）。
      final persisted = await ref
          .read(brainModelSourceProvider.notifier)
          .setCapabilityDefault('vision', trimmed.isEmpty ? null : trimmed);
      // ⚠️ 大脑面那份要重读 —— 它才是「当前值」的真源。
      ref.invalidate(brainModelDefaultsProvider);
      if (!context.mounted) return;
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            persisted
                ? l10n.encephalonModelSourceApplied
                : l10n.capabilityDefaultsAppliedButNotCached,
          ),
        ),
      );
    } catch (e) {
      // 说真话：把大脑的原话带出来（键不认识 / 模型没注册，它会说清）。
      if (!context.mounted) return;
      ErrorExit.show(
        '${l10n.encephalonModelSourceFailed}: $e',
        kind: ErrorExitKind.error,
        context: context,
      );
    }
  }
}

/// 「本地 / 云端」小徽章。
class _SourceBadge extends StatelessWidget {
  final String label;

  const _SourceBadge({required this.label});

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: scheme.primary.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(4),
      ),
      child: Text(
        label,
        style: Theme.of(context).textTheme.labelSmall?.copyWith(
              color: scheme.primary,
            ),
      ),
    );
  }
}
