import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/brain_model_source_provider.dart';
import '../models/capability_labels.dart';
import 'lobe_capability_row.dart';
import 'lobe_model_override_row.dart';

/// 一个原生叶区的**模型槽位** —— 「这个叶区自己需要哪几档模型」。
///
/// ⚠️ **槽位表由端脑给**（`GET /api/telencephalon/lobes/model-slots`）⇒ ⇒
/// 「哪个叶区要哪几档」这件事**不猜**：前额叶只出现对话那一行；颞叶出现
/// 对话 ＋ 语音识别 ＋ 语音合成 ＋ 翻译；顶叶出现对话 ＋ 时序；枕叶出现
/// 对话 ＋ 视觉。
///
/// ⚠️ **读不到就说读不到** —— 显示端脑的原话，**不画成「这个叶区不需要
/// 任何模型」**（那是两件不一样的事）。
///
/// ⚠️ **给不给下拉由端脑说了算**：端脑说这一档支持逐叶区覆盖
/// （`per_lobe_capable`）⇒ ⇒ 给下拉；端脑**没说**（老端脑）⇒ ⇒ 退回
/// 旧口径（`engine_resolved`）⇒ ⇒ 行为与上一刀**逐字一致**。
/// ⚠️ **没有候选就不给下拉** —— 只能选「跟随全局」的空下拉 ＝「选了没人用」
/// （失败长得像成功）⇒ ⇒ 那时只给一句状态说明。
class LobeModelSlots extends ConsumerWidget {
  /// 叶区名（端脑登记表里的名字 —— 路由负载 `lobe_models` 的键）。
  final String lobe;

  const LobeModelSlots({super.key, required this.lobe});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final textTheme = Theme.of(context).textTheme;
    final slotsAsync = ref.watch(lobeModelSlotsProvider);
    // 端脑说「按引擎 id 解析」的那几档 —— 它们与 asr / tts 一样**有**
    // per-lobe 读者。⚠️ 这一格读不到 ⇒ ⇒ 只按固定那两档判（**不编**）。
    final engineResolved = ref.watch(
      capabilityDefaultsProvider.select(
        (v) => v.valueOrNull?.engineResolved ?? const <String>[],
      ),
    );
    // ⚠️ **端脑说哪几档支持逐叶区覆盖**（`per_lobe_capable`）——
    // null ＝ 老端脑没这个字段 ⇒ ⇒ 退回旧口径（`engine_resolved`）。
    // ⚠️ **客户端不许自己硬编码那份名单** —— 这一格只做转发。
    final perLobeCapable = ref.watch(
      capabilityDefaultsProvider.select(
        (v) => v.valueOrNull?.perLobeCapable,
      ),
    );
    // ⚠️ **候选**（端脑的「已注册面」＋ 目录面按档合成）—— 下拉里能选什么。
    final options = ref.watch(
      capabilityOptionsProvider.select(
        (v) =>
            v.valueOrNull ??
            const <String, List<CapabilityCandidateOption>>{},
      ),
    );

    return slotsAsync.when(
      loading: () => const Padding(
        padding: EdgeInsets.all(12),
        child: Center(child: CircularProgressIndicator()),
      ),
      // ⚠️ **直接显示端脑的原话** —— 与仓里其它「读不到」那一格同一口径
      // （排查时要看得到它到底说了什么）。
      error: (e, _) => Text(e.toString(), style: textTheme.bodySmall),
      data: (view) {
        final spec = view.forLobe(lobe);
        if (spec == null) {
          // ⚠️ 端脑**没给这一叶区定义槽位** ⇒ ≠ 「这一叶区不需要任何
          // 模型」—— 分开说。
          return Text(
            l10n.brainLobeSlotMissing(lobe),
            style: textTheme.bodySmall,
          );
        }
        if (spec.slots.isEmpty) {
          return Text(
            l10n.brainLobeSlotEmpty(lobe),
            style: textTheme.bodySmall,
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final slot in spec.slots)
              _SlotRow(
                lobe: lobe,
                slot: slot,
                engineResolved: engineResolved,
                perLobeCapable: perLobeCapable,
                candidates: options[slot.capability] ?? const [],
              ),
          ],
        );
      },
    );
  }
}

/// 一条槽位 ⇒ 渲染成该叶区**自己**的那一行。
class _SlotRow extends StatelessWidget {
  final String lobe;
  final LobeModelSlot slot;
  final List<String> engineResolved;

  /// 端脑说哪几档支持逐叶区覆盖（null ＝ 老端脑没这个字段）。
  final List<String>? perLobeCapable;

  /// 这一档**此刻**的候选（下拉里能选什么）。
  final List<CapabilityCandidateOption> candidates;

  const _SlotRow({
    required this.lobe,
    required this.slot,
    required this.engineResolved,
    this.perLobeCapable,
    this.candidates = const [],
  });

  @override
  Widget build(BuildContext context) {
    // ⚠️ **对话那一档**走**路由面**（`lobe_models`）⇒ ⇒ 复用同一行组件
    // （同一份状态、同一条下发链 —— 两处改的是同一件事，就不许有两份
    // 实现各算各的）。
    if (slot.isChat) {
      return Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: LobeModelOverrideRow(
          lobe: lobe,
          // ⚠️ 这一叶区的对话模型要能看图 ⇒ ⇒ 下拉只列能看图的那一类。
          visionOnly: slot.needsVision,
        ),
      );
    }
    // ⚠️ **端脑真的会读这一档的 per-lobe 覆盖、且有候选** ⇒ ⇒ 给下拉。
    // 两者缺一 ⇒ ⇒ 只给状态说明（空下拉 ＝「选了没人用」）。
    //
    // ⚠️ **两档「缺」要说两句话**（2026-11-21 真机读到）：① **没有读者**
    // （端脑不读这一档的 per-lobe 覆盖）⇒ 「端脑暂不读这一档」；② **有读者
    // 但此刻没有候选**（这台大脑没注册这类引擎）⇒ 「支持逐叶区配置，但此刻
    // 没有可选的引擎」—— ⚠️ 混成一句 ⇒ ⇒ 海马体那两档（embedding/rerank：
    // 端脑**读**它们，只是这台大脑没注册引擎）会被说成「端脑不读」＝**说反
    // 了**（失败长得像成功的又一族：界面把「没装引擎」说成「不支持」）。
    final hasReader = tierHasPerLobeReader(
      slot.capability,
      engineResolved,
      perLobeCapable,
    );
    if (tierOffersPerLobeDropdown(
      slot.capability,
      engineResolved,
      perLobeCapable,
      hasCandidates: candidates.isNotEmpty,
    )) {
      return LobeCapabilityRow(lobe: lobe, capability: slot.capability);
    }
    // ⚠️ **端脑不消费**这一档的 per-lobe 覆盖 ⇒ ⇒ 只给一句状态说明，
    // **绝不给下拉**（给了就是「选了没人用」＝失败长得像成功）。
    return Padding(
      padding: const EdgeInsets.only(left: 24, bottom: 8),
      child: Text(
        _statusText(context, hasReader: hasReader),
        style: Theme.of(context).textTheme.bodySmall,
      ),
    );
  }

  /// 「这一档现在的状态」那一句话。
  String _statusText(BuildContext context, {required bool hasReader}) {
    final l10n = AppLocalizations.of(context)!;
    final label = catalogCapabilityLabel(l10n, slot.capability);
    final fallback = slot.fallback;
    if (fallback != null && fallback.isNotEmpty) {
      // ⚠️ 兜底说的是**模型形态**（llm / vlm / slm / vslm），不是能力档 ⇒ ⇒
      // 用**形态那张表**翻（`modelClassLabel`）⇒ ⇒ 视觉档空了会说
      // 「暂由视觉模型顶上」，**不会**说「暂由对话模型顶上」——
      // 后者是「llm 顶视觉」＝ 纯文本模型看不了图（失败长得像成功）。
      //
      // ⚠️ **形态词不许当能力档词翻** —— 两套词表各管各的（混起来会互相
      // 顶缸：`vision` 是纯视觉识别能力档，`vlm` 是能看图的对话模型形态）。
      final fallbackLabel = modelClassLabel(l10n, fallback);
      return l10n.brainLobeSlotFallback(label, fallbackLabel);
    }
    // ⚠️ **有读者但没候选** ＝ 「支持逐叶区配置，只是这台大脑此刻没注册
    // 这类引擎」——**不是**「端脑不读这一档」。
    if (hasReader) {
      return l10n.brainLobeSlotNoEngine(label);
    }
    return l10n.brainLobeSlotUnconsumed(label);
  }
}
