import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../asr_engine.dart';
import '../../generated/l10n/app_localizations.dart';
import '../../providers/brain_model_source_provider.dart';
import '../../providers/encephalon_provider.dart';
import '../../services/asr/asr_readiness.dart';
import '../../services/error_reporter.dart';
import '../models/capability_labels.dart';

/// 「默认模型」卡里**对话以外**的那几行 —— 语音识别 / 语音合成 / 图片生成 …
/// 每一类各自一个默认模型。
///
/// ## 为什么要有这一段
///
/// ⚠️ 以前「默认模型」只有**一个**槽（文本）⇒ ⇒ 「语音识别用哪个模型」
/// 「语音合成用哪个模型」这件事**界面上没人管** ⇒ ⇒ 大脑只能拿「第一个
/// 注册的引擎」⇒ ⇒ 用户选的语音模型**根本没人用**（失败长得像成功）。
///
/// 现在每一类能力各有一个默认模型（大脑的 `Capability` 词表是单一真源）
/// ⇒ ⇒ 界面照大脑给的词表渲染，不自己造词。
///
/// ## 只给「选了真有用」的档
///
/// ⚠️ 大脑词表里**不是每一档都有读者**（见 [consumedCapabilityTiers]）：
/// - 对话档（llm）走路由面 ⇒ ⇒ 在卡片顶上那一行，**不在这里**（以前这里
///   也画了一行「文本」⇒ ⇒ 同一页两个文本模型入口、只有一个生效）；
/// - 大脑不读的档（向量 / 重排 / …）⇒ ⇒ 不给下拉，只说一句「暂时没得选」。
///
/// ## 写路径
///
/// ⚠️ **先下发大脑、成功了才落本地** —— 反过来做的话，大脑拒了（比如那个
/// 模型 id 没注册）而本地已经记下 ⇒ ⇒ 界面显示「已设置」⇒ ⇒ 实际没生效
/// ⇒ ⇒ 失败长得像成功。
///
/// ⚠️ 下发的是**整份**（大脑那一面是整份替换）⇒ ⇒ 所以要把本地副本与
/// 大脑当前值**合并**后再发，否则会把大脑那边已有的档位抹掉。
class CapabilityDefaultSection extends ConsumerWidget {
  const CapabilityDefaultSection({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final viewAsync = ref.watch(capabilityDefaultsProvider);
    // ⚠️⚠️ **当前值读大脑面**（2026-11-20）—— 默认模型的唯一真源是大脑面
    // （`/model/defaults`）⇒ ⇒ 能力目录那份**不带**默认值 ⇒ ⇒ 混在一处读
    // ⇒ ⇒ 界面读到空表（失败长得像成功）⇒ ⇒ 这里各读各的那一半。
    final defaultsAsync = ref.watch(brainModelDefaultsProvider);
    final candidatesAsync = ref.watch(capabilityOptionsProvider);
    // ⚠️ **盘上有的本地模型**（2026-12-20 真机读数驱动）—— 与桌面端**逐字
    // 同源** ⇒ ⇒ 红条判据必须与下拉候选用同一把尺（「已注册面 ∪ 盘上那批」）
    // ⇒ ⇒ 否则「下拉里有、下面却标它用不了」＝自相矛盾。
    // ⚠️⚠️ **从下拉候选里取，不另取一次目录面**（2026-12-20 订正）——
    // 候选本身就是「已注册面 ∪ 盘上那批」合成出来的（盘上那批在合成时
    // 标了 `onDisk`）⇒ ⇒ 同一份数据 ⇒ ⇒ 不用在 **widget build 期**再取
    // 一次目录面 ⇒ ⇒ 那一次会起一个 30 秒的等脑面定时器 ⇒ ⇒ 撞 Riverpod
    // 「Providers are not allowed to modify other providers during their
    // initialization」（debug 模式必炸）＋ widget 测试的 pending-timer 断言
    // ⇒ ⇒ 这两条断言当场各逮到过一次（agents_screen_test）。

    return viewAsync.when(
      loading: () => const Padding(
        padding: EdgeInsets.all(12),
        child: Center(child: CircularProgressIndicator()),
      ),
      // 读不到大脑 ⇒ 说真话（大脑没起 / 钥匙不对 / 地址不对），
      // 不画成「没有这一档」。
      //
      // ⚠️ **直接显示大脑的原话**（不套一层「错误详情」模板）⇒ ⇒
      // 排查时能看到**它到底说了什么**（404 / 403 / 连接失败）。
      error: (_, e) => Text(
        e.toString(),
        style: Theme.of(context).textTheme.bodySmall,
      ),
      data: (view) {
        // ⚠️ **大脑面那份当前值** —— 读不到时**说真话**（不画成「没有默认值」）。
        final defaults = defaultsAsync.valueOrNull?.defaults ?? const <String, String>{};
        final candidates =
            candidatesAsync.valueOrNull ??
            const <String, List<CapabilityCandidateOption>>{};
        final local = ref.watch(brainModelSourceProvider).capabilityDefaults;
        if (view.capabilities.isEmpty) {
          return Text(
            l10n.capabilityDefaultsEmpty,
            style: Theme.of(context).textTheme.bodySmall,
          );
        }
        // ⚠️ **判据是大脑说的「全局默认有人读」那份清单**（2026-11-22）——
        // ⇒ ⇒ 视频生成与翻译那两档**真的有下拉**了（用户原话：「全局视频
        // 模型 翻译模型 也需要支持配置」）⇒ ⇒ 而它们**确实有人读**（大脑的
        // videos 门面 ＋ 颞叶的翻译档）⇒ ⇒ 不是「给了个没人用的下拉」。
        final tiers = consumedCapabilityTiers(
          view.capabilities,
          view.globalDefaultConsumed,
          view.engineResolved,
        );
        final notRead = unconsumedCapabilityTiers(
          view.capabilities,
          view.globalDefaultConsumed,
          view.engineResolved,
        );
        // ⚠️ **当前默认值此刻用不了** ⇒ ⇒ 必须说出来 —— 「存得进去、
        // 用不了」若界面不吭声 ⇒ ⇒ 用户以为配好了 ⇒ ⇒ 真到用语音时
        // 才发现 503 ⇒ ⇒ 失败长得像成功。
        //
        // ⚠️ 放行表用**这一页真正提供的候选**（`candidates`）＝「已注册 ∪
        // 目录面（asr/tts 只并云供应商，image_gen 整档并）」⇒ ⇒ 与下拉里
        // 能选的那些是**同一份** ⇒ ⇒ 不会出现「下拉里有、下面却标它用不了」
        // 这种自相矛盾。
        final unusable = unusableCapabilityDefaults(
          defaults,
          view.engineResolved,
          view.registered,
          catalog: {
            for (final entry in candidates.entries)
              entry.key: [for (final o in entry.value) o.id],
          },
          served: view.served,
          // ⚠️ **「盘上有」那一批要放行**（2026-12-20）—— 与下拉候选同源。
          localOnDisk: {
            for (final entry in candidates.entries)
              if (entry.value.any((o) => o.onDisk))
                entry.key: [for (final o in entry.value) if (o.onDisk) o.id],
          },
        );
        // ⚠️ **「用不了」有两种原因**（2026-11-16）—— 分开说，不许混成一句：
        // ① 大脑**不服务**这一档（词表里有、背后没有调用入口 ⇒ 视频那一档）；
        // ② 大脑服务这一档、但那个模型 id **还没注册**。
        // ⇒ ⇒ 混成一句 ⇒ 用户以为「注册一下引擎就好了」⇒ ⇒ 对视频那一档来说
        // 那是不可能的（大脑整条链没有视频生成端点）。
        final unserved = unusable
            .where((u) => !isServedCapability(u.capability, view.served))
            .toList();
        final notRegistered = unusable
            .where((u) => isServedCapability(u.capability, view.served))
            .toList();
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (unserved.isNotEmpty) ...[
              Text(
                l10n.capabilityDefaultsUnservedNow,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(context).colorScheme.error,
                ),
              ),
              for (final u in unserved)
                Text(
                  '${catalogCapabilityLabel(l10n, u.capability)} · ${u.modelId}',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: Theme.of(context).colorScheme.error,
                  ),
                ),
              const SizedBox(height: 8),
            ],
            if (notRegistered.isNotEmpty) ...[
              Text(
                l10n.capabilityDefaultsUnusableNow,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(context).colorScheme.error,
                ),
              ),
              for (final u in notRegistered)
                Text(
                  '${catalogCapabilityLabel(l10n, u.capability)} · ${u.modelId}',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: Theme.of(context).colorScheme.error,
                  ),
                ),
              const SizedBox(height: 8),
            ],
            // ⚠️ **一键修复**（2026-12-20）—— 判据说真话之后，红条里这一批
            // 是**真的**用不了 ⇒ ⇒ 只报一条红字 ＝ 把活留给用户 ⇒ ⇒ 给一个
            // 「重置成不指定」的一键出口（换成可用项由下拉承担）。
            if (unusable.isNotEmpty)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton(
                  onPressed: () => _repairUnusable(
                    context,
                    ref,
                    unusable.map((u) => u.capability).toList(),
                  ),
                  child: Text(l10n.capabilityDefaultsRepairUnusable),
                ),
              ),
            for (final cap in tiers)
              _CapabilityRow(
                capability: cap,
                // ⚠️ 大脑是**当前值的真源**；大脑刚重启（运行态槽清空）
                // 而本地还留着 durable 副本时 ⇒ ⇒ 显示本地的值，
                // 但**不假装它已经在大脑生效**（下发在保存时做）。
                current: defaults[cap] ?? local[cap],
                candidates: candidates[cap] ?? const [],
              ),
            // ⚠️ **TTS 音色行**（2026-11-21 音色刀）—— 跟着 tts 那一档的
            // 当前模型走：模型有内置音色清单 ⇒ 给下拉；没有 ⇒ 一句状态话
            // （不画空下拉）。用户原话「每个 tts 模型都有内置的音色……
            // 无法被选择」。
            _TtsVoiceRow(
              ttsModel: defaults['tts'] ?? local['tts'],
              voicesByModel: view.voices,
              currentVoice: defaultsAsync.valueOrNull?.ttsVoice,
            ),
            // ⚠️ 大脑不读的档 ⇒ ⇒ **说出来**，不是悄悄藏掉（用户会找
            // 「向量模型去哪了」）⇒ ⇒ 也不给下拉（选了没人用）。
            if (notRead.isNotEmpty)
              Text(
                l10n.brainTiersNotReadNote(
                  notRead
                      .map((cap) => catalogCapabilityLabel(l10n, cap))
                      .join(' / '),
                ),
                style: Theme.of(context).textTheme.bodySmall,
              ),
          ],
        );
      },
    );
  }

  /// **一键修复**（2026-12-20 真机读数驱动）—— 红条里剩下那一批是**真的**
  /// 用不了（权重没下载 / 模型被删了 / 大脑整条链没服务这一档）⇒ ⇒ 只报一条
  /// 红字 ＝ 把活留给用户 ⇒ ⇒ 给一个「重置成不指定」的一键出口（**换成可用
  /// 项**由下拉承担 —— 那一格给的就是此刻能用的候选）。
  Future<void> _repairUnusable(
    BuildContext context,
    WidgetRef ref,
    List<String> targets,
  ) async {
    final l10n = AppLocalizations.of(context)!;
    final client = ref.read(encephalonClientProvider);
    final messenger = ScaffoldMessenger.of(context);
    // ⚠️ **基线＝本地副本 ∪ 大脑当前值**（大脑那一面是**整份替换** ⇒ ⇒ 只发
    // 要清的那几档 ⇒ ⇒ 会把别的档位抹掉）。
    final local = ref.read(brainModelSourceProvider).capabilityDefaults;
    final view = ref.read(brainModelDefaultsProvider).valueOrNull;
    final next = clearedCapabilityDefaults(
      // ⚠️ **基线不是并集**（2026-12-20 真机读数驱动）—— 脑面非空 ⇒ 以
      // 脑面为准（脑面没有的格是**残留**）；脑面全空 ⇒ 以本地副本为准。
      local: capabilityDefaultsBaseline(
        local: local,
        remote: view?.defaults ?? const <String, String>{},
      ),
      remote: view?.defaults ?? const <String, String>{},
      capabilities: targets,
    );
    try {
      // ⚠️ **先大脑、后本地**（同 _apply 那条纪律）—— 大脑收下了才落本地。
      await client.setCapabilityDefaults(next);
      for (final cap in targets) {
        await ref
            .read(brainModelSourceProvider.notifier)
            .setCapabilityDefault(cap, null);
      }
      // ⚠️ **被清的档里有 asr ⇒ ⇒ 旧的「还没装引擎／还没注册」当场作废**
      // ⇒ ⇒ 档被清成「不指定」⇒ ⇒ 那两句（说的都是「配的那枚」）不再是
      // 当前事实。
      if (targets.contains(asrCapability)) {
        AsrEngine.invalidateConfigGapFailures();
      }
      ref.invalidate(capabilityDefaultsProvider);
      // ⚠️ **大脑面那份也要重读** —— 它才是「当前值」的真源。
      ref.invalidate(brainModelDefaultsProvider);
      if (!context.mounted) return;
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.capabilityDefaultsRepaired(targets.length))),
      );
    } catch (e) {
      // ⚠️ **说真话**：把大脑的原话带出来。
      if (!context.mounted) return;
      ErrorReporter.notifyMessenger(
        messenger,
        tag: 'capability_default_section',
        message: '${l10n.encephalonModelSourceFailed}: $e',
        error: e,
      );
    }
  }
}

/// 一行 = 一个能力档位。
class _CapabilityRow extends ConsumerWidget {
  final String capability;
  final String? current;
  final List<CapabilityCandidateOption> candidates;

  const _CapabilityRow({
    required this.capability,
    required this.current,
    required this.candidates,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final value = current ?? '';

    // ⚠️ **当前值不在候选里也要显示出来** —— 那个模型可能已经被删了，
    // 也可能本来就不在目录里（本地权重）⇒ ⇒ 抹掉它 = 静默改掉用户设置。
    final items = <DropdownMenuItem<String>>[
      DropdownMenuItem(
        value: '',
        child: Text(l10n.capabilityDefaultUnset),
      ),
      for (final c in candidates)
        DropdownMenuItem(
          value: c.id,
          enabled: !c.memoryBlocked,
          // ⚠️ **账本判「本机装不下」⇒ 置灰＋说明**（2026-12-05）——
          // 能选、一用就 400（voxcpm2 / minicpm5-2b 真机那两格）不许再发生；
          // 判不了（false/null）不置灰。
          child: _MemoryAwareOptionText(option: c),
        ),
      if (value.isNotEmpty && !candidates.any((c) => c.id == value))
        DropdownMenuItem(
          value: value,
          child: Text(value, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
    ];

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: DropdownButtonFormField<String>(
        // ⚠️ key 里带当前值 ⇒ ⇒ 保存后这一行会**重建** ⇒ ⇒ 显示的是新值
        // （`initialValue` 只在首次 build 时读）。
        key: ValueKey<String>('cap-default-$capability-$value'),
        initialValue: value,
        // ⚠️ 必须展开：不展开时按钮内是 Row[最长候选的 IndexedStack,
        // 箭头]，最长候选（引擎 id）＋箭头超出字段宽 ⇒ RenderFlex 右溢出
        // （真机 2026-11-15「图片生成」行黄黑条纹）。展开后候选被约束在
        // 字段宽度内，配合上面的 ellipsis 单行截断。
        isExpanded: true,
        decoration: InputDecoration(
          labelText: catalogCapabilityLabel(l10n, capability),
          border: const OutlineInputBorder(),
          isDense: true,
        ),
        items: items,
        onChanged: (v) => _apply(context, ref, v),
      ),
    );
  }

  /// 下发这一档 —— **先大脑、后本地**。
  Future<void> _apply(BuildContext context, WidgetRef ref, String? id) async {
    final l10n = AppLocalizations.of(context)!;
    final client = ref.read(encephalonClientProvider);
    final messenger = ScaffoldMessenger.of(context);

    // ⚠️ 整份替换 ⇒ ⇒ 基线 = 本地副本 ∪ 大脑当前值（别把另一边的抹掉）。
    final local = ref.read(brainModelSourceProvider).capabilityDefaults;
    // ⚠️ **基线取大脑面那份**（默认模型的唯一真源）—— 不是能力目录那份。
    final view = ref.read(brainModelDefaultsProvider).valueOrNull;
    final trimmed = (id ?? '').trim();
    // ⚠️ **基线单独拎出来** —— 「asr 那一格改没改」要拿它当**旧值**
    // ⇒ ⇒ 改没改决定旧失败要不要作废（见下面那条作废）。
    final baseline = capabilityDefaultsBaseline(
      local: local,
      remote: view?.defaults ?? const {},
    );
    final next = mergeCapabilityDefaultsForPush(
      // ⚠️ **基线不是并集**（2026-12-20 真机读数驱动）—— 脑面非空 ⇒ 以
      // 脑面为准（脑面那份是整份替换 ⇒ ⇒ 脑面没有的格就是**残留**）；
      // 脑面全空 ⇒ 以本地副本为准（回灌源）。并集会把残留格推进脑面 ⇒ ⇒
      // 残留默认继续生效（依据见 [capabilityDefaultsBaseline]）。
      local: baseline,
      remote: view?.defaults ?? const {},
      capability: capability,
      model: trimmed,
    );

    try {
      await client.setCapabilityDefaults(next);
      // ⚠️⚠️ **asr 档被改写了 ⇒ ⇒ 「还没装引擎／还没注册」那两条不再是当
      // 前事实** ⇒ ⇒ 旧的失败当场作废（真失败族原样留着 —— **不许为了
      // 让错误消失把真错误一起吞掉**）。
      //
      // ⚠️ **这一格没改（值一样）⇒ ⇒ 不许作废** —— 那句话仍然成立
      // ⇒ ⇒ 作废了＝把一条真告警吞了。
      if (capability == asrCapability &&
          (baseline[asrCapability] ?? '').trim() !=
              (next[asrCapability] ?? '').trim()) {
        AsrEngine.invalidateConfigGapFailures();
      }
      // ⚠️ 大脑收下了才落本地（顺序反了就会出现「界面说已设置、实际没有」）。
      final persisted = await ref
          .read(brainModelSourceProvider.notifier)
          .setCapabilityDefault(capability, trimmed.isEmpty ? null : trimmed);
      ref.invalidate(capabilityDefaultsProvider);
      // ⚠️ **大脑面那份也要重读** —— 它才是「当前值」的真源。
      ref.invalidate(brainModelDefaultsProvider);
      if (!context.mounted) return;
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            persisted
                ? l10n.encephalonModelSourceApplied
                // ⚠️ **本地副本没存住 ⇒ 要说清** —— 大脑那份已经是权威了，
                // 但「重启后这一档会回到默认」必须让用户知道。
                : l10n.capabilityDefaultsAppliedButNotCached,
          ),
        ),
      );
    } catch (e) {
      // ⚠️ **说真话**：把大脑的原话带出来（它会说清是「键不认识」还是
      // 「模型没注册」）⇒ ⇒ 不许只弹一句「失败」。
      if (!context.mounted) return;
      ErrorReporter.notifyMessenger(
        messenger,
        tag: 'capability_default_section',
        message: '${l10n.encephalonModelSourceFailed}: $e',
        error: e,
      );
    }
  }
}

/// **TTS 音色行**（2026-11-21 音色刀）—— 跟着 tts 档的当前模型走。
///
/// ⚠️ 音色**不是**能力档（不进 defaults 那张表）⇒ ⇒ 写大脑面的第三格
/// `tts_voice`（三态：这里永远「出现」——选空串＝显式 null＝清空回落
/// 族默认；选一枚＝替换）。大脑 voice 面继承这一格 ⇒ ⇒ 合成时不必每次递。
///
/// ⚠️ **没有清单不画空下拉**（选了没人用＝失败长得像成功）⇒ ⇒ 一句状态话。
/// ⚠️ **换了 tts 模型、现音色不在新清单** ⇒ ⇒ 明说 ＋ 保留显示（不静默
/// 改掉用户设置），让用户重选或清空。
class _TtsVoiceRow extends ConsumerWidget {
  final String? ttsModel;
  final Map<String, List<String>> voicesByModel;
  final String? currentVoice;

  const _TtsVoiceRow({
    required this.ttsModel,
    required this.voicesByModel,
    required this.currentVoice,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final model = (ttsModel ?? '').trim();
    // 没选 tts 模型 ⇒ 这一行没有意义（音色依附于模型）。
    if (model.isEmpty) return const SizedBox.shrink();
    final voices = voicesByModel[model] ?? const <String>[];
    if (voices.isEmpty) {
      return Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Text(
          l10n.ttsVoiceNoList(model),
          style: Theme.of(context).textTheme.bodySmall,
        ),
      );
    }
    final value = currentVoice ?? '';
    final known = voices.contains(value);
    final items = <DropdownMenuItem<String>>[
      DropdownMenuItem(value: '', child: Text(l10n.ttsVoiceUnset)),
      for (final v in voices)
        DropdownMenuItem(
          value: v,
          child: Text(v, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
      // ⚠️ 现音色不在清单里也显示（换模型后）——抹掉它＝静默改设置。
      if (value.isNotEmpty && !known)
        DropdownMenuItem(
          value: value,
          child: Text(value, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
    ];
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          DropdownButtonFormField<String>(
            key: ValueKey<String>('tts-voice-$model-$value'),
            initialValue: value,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: l10n.ttsVoiceLabel,
              border: const OutlineInputBorder(),
              isDense: true,
            ),
            items: items,
            onChanged: (v) => _apply(context, ref, v),
          ),
          if (value.isNotEmpty && !known)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                l10n.ttsVoiceNotInList(value, model),
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(context).colorScheme.error,
                ),
              ),
            ),
        ],
      ),
    );
  }

  /// 下发音色 —— **只动第三格**（defaults 两张表原样合并带上，整份替换
  /// 语义下不许把别处的配置抹掉）。
  Future<void> _apply(BuildContext context, WidgetRef ref, String? v) async {
    final l10n = AppLocalizations.of(context)!;
    final client = ref.read(encephalonClientProvider);
    final messenger = ScaffoldMessenger.of(context);
    final local = ref.read(brainModelSourceProvider).capabilityDefaults;
    final view = ref.read(brainModelDefaultsProvider).valueOrNull;
    // ⚠️ **基线不是并集**（2026-12-20 真机读数驱动）—— 脑面非空 ⇒ 以
    // 脑面为准（脑面没有的格是**残留**）；脑面全空 ⇒ 以本地副本为准
    // （回灌源）。依据见 [capabilityDefaultsBaseline]。
    final merged = capabilityDefaultsBaseline(
      local: local,
      remote: view?.defaults ?? const {},
    );
    final trimmed = (v ?? '').trim();
    try {
      await client.setBrainModelDefaults(
        merged,
        // 选空串 ⇒ 显式 null（清空，回落族默认）；选一枚 ⇒ 替换。
        ttsVoice: (value: trimmed.isEmpty ? null : trimmed),
      );
      ref.invalidate(brainModelDefaultsProvider);
      if (!context.mounted) return;
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.encephalonModelSourceApplied)),
      );
    } catch (e) {
      if (!context.mounted) return;
      ErrorReporter.notifyMessenger(
        messenger,
        tag: 'capability_default_section',
        message: '${l10n.encephalonModelSourceFailed}: $e',
        error: e,
      );
    }
  }
}

/// **下拉里的一行候选文字** —— 账本判「本机装不下」的那一行**置灰 ＋ 说明**
/// （2026-12-05「选得进 ≠ 跑得动」刀）。
///
/// ⚠️ **为什么不是整行只换个颜色**：下拉项 `enabled: false` 只把文字变淡，
/// 用户看不清「为什么选不了」⇒ ⇒ 说明（「需要 ~10.0 GB，本机预算 9.7 GB」）
/// 要跟在同一行（小字）⇒ ⇒ 不许让用户点了才知道（那是旧世界）。
class _MemoryAwareOptionText extends StatelessWidget {
  final CapabilityCandidateOption option;

  const _MemoryAwareOptionText({required this.option});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final label = Text(
      option.label,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: option.memoryBlocked
          ? theme.textTheme.bodyMedium?.copyWith(
              color: theme.disabledColor,
            )
          : null,
    );
    if (!option.memoryBlocked || option.memoryNote == null) return label;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        label,
        Text(
          '${option.memoryNote}',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.disabledColor,
          ),
        ),
      ],
    );
  }
}
