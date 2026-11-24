import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../generated/l10n/app_localizations.dart';
import '../providers/brain_model_source_provider.dart';
import '../services/database/database_helper.dart';
import '../services/database/repository_factory.dart';
import '../services/database/repositories.dart';
import '../services/database/agent_settings.dart';
import '../providers/telencephalon_provider.dart';
import '../widgets/brain/lobe_model_slots.dart';
// ⚠️ **全局默认模型**（2026-11-22）—— 用户逐字：「全局默认模型和各agent默认
// 模型均在Agent页面设置吧」⇒ ⇒ 它与逐叶区那一格**同一页**⇒ ⇒ 能力页那边
// 只留**入口**（同一个设置不许摆两处 ⇒ ⇒ 两份实现必然漂）。
import '../widgets/brain/default_model_card.dart';
import '../widgets/glass_card.dart';
// ⚠️ **叶区 / agent 的显示名**（2026-11-22）—— 端脑那边只有英文原名 ⇒ ⇒
// 界面顶着英文名 ⇒ ⇒ 用户原话：「各个agent都是英语名称 这个需要i18n支持」。
import '../widgets/models/lobe_labels.dart';
import '../widgets/empty_state.dart';
import '../theme/app_colors.dart';

final agentRepositoryProvider = Provider<IAgentRepository>((ref) {
  // ⚠️ 真相源是**端脑面**（叶区登记表）⇒ ⇒ 地址跟着端脑走（内嵌大脑、远端
  // 端脑都自动对）⇒ ⇒ 不再走前额叶方言（那条路端脑**没有** ⇒ 404 ⇒
  // 列表永远是空的 ⇒ 失败长得像成功）。
  final client = ref.watch(telencephalonClientProvider);
  return RepositoryFactory.createAgentRepository(client);
});

final agentsProvider = StateNotifierProvider<AgentsNotifier, AgentsState>((
  ref,
) {
  return AgentsNotifier(ref.watch(agentRepositoryProvider));
});

class AgentsState {
  final List<AgentSettings> agents;
  final bool isLoading;
  final String? error;

  const AgentsState({
    this.agents = const [],
    this.isLoading = false,
    this.error,
  });

  AgentsState copyWith({
    List<AgentSettings>? agents,
    bool? isLoading,
    String? error,
  }) {
    return AgentsState(
      agents: agents ?? this.agents,
      isLoading: isLoading ?? this.isLoading,
      error: error,
    );
  }
}

class AgentsNotifier extends StateNotifier<AgentsState> {
  final IAgentRepository _repository;

  AgentsNotifier(this._repository) : super(const AgentsState()) {
    _init();
  }

  Future<void> _init() async {
    await DatabaseHelper.instance.database;
    await _repository.initializeDefaultAgents();
    await loadAgents();
  }

  Future<void> loadAgents() async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final agents = await _repository.getAll();
      state = state.copyWith(agents: agents, isLoading: false);
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
    }
  }
}

/// 叶区 Agents 页 —— **唯一的 agent 面**。
///
/// 这里收口两件原本分裂的事：
/// - agent 是谁、什么状态（本页列表，直读端脑登记表）；
/// - 这个叶区用哪个模型（**按端脑的槽位表**逐叶区渲染 —— 这个叶区需要
///   对话模型就出对话行、需要语音就出语音行、端脑**不消费**的那几档只给
///   一句状态说明，**绝不给下拉**）。
///
/// ⚠️ 旧的「Settings」假对话框已删：它展示原始 settings 键值对、
/// 「保存」只是把**没改过**的 map 原样写回（写了个寂寞）；
/// 恒灰的启停开关也删了 —— 端脑没有「启停叶区」这张面，
/// 删掉比灰着诚实。
class AgentsScreen extends ConsumerWidget {
  const AgentsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final agentsState = ref.watch(agentsProvider);

    final l10n = AppLocalizations.of(context)!;

    return Scaffold(
      backgroundColor: Colors.transparent,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: Text(l10n.agents),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.read(agentsProvider.notifier).loadAgents(),
          ),
        ],
      ),
      body: agentsState.isLoading
          ? const Center(child: CircularProgressIndicator())
          : agentsState.agents.isEmpty
          ? EmptyState(icon: Icons.psychology_outlined, title: l10n.noModels)
          : _buildAgentList(context, ref, agentsState.agents),
    );
  }

  Widget _buildAgentList(
    BuildContext context,
    WidgetRef ref,
    List<AgentSettings> agents,
  ) {
    // ⚠️ **槽位表里声明、却不在 agent 清单里的叶区也要有卡**（2026-11-21）——
    // 海马体不是注册叶区（没有 native lobe 实现），端脑槽位表却为它声明了
    // 「向量 / 重排」两档；只按 agent 清单遍历 ⇒ ⇒ 那张卡根本不渲染 ⇒ ⇒
    // 用户原话「rerank embedding 模型等等都无法被选择」。叶区列表的真源
    // 是这张表（与桌面 LobeModelMatrixCard 同一口径）。
    final slotsView = ref.watch(lobeModelSlotsProvider);
    final l10n = AppLocalizations.of(context)!;
    final listed = agents.map((a) => a.id).toSet();
    final extraLobes = <LobeModelSlotSpec>[
      if (slotsView.hasValue)
        for (final spec in slotsView.value!.lobes)
          if (!listed.contains(spec.name)) spec,
    ];
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // ⚠️ **全局默认模型也在这儿**（2026-11-22）—— 全局那一格 ＋ 逐叶区
        // 那一格，同一页 ⇒ ⇒ 用户不用在两处找「默认模型」。
        //
        // ⚠️ **默认收起来**（2026-11-23）—— 这张卡很高（含分档默认表）
        // ⇒ ⇒ 一直展开会把下面的 agent 列表顶出懒加载视口 ⇒ ⇒ 前几个
        // agent 变成「看不见」（**失败长得像成功**：列表看着像空的）
        // ⇒ ⇒ 收起来只留一行标题，展开才建那张卡（顺带：那个「大脑没起
        // 就一直转」的加载圈也不会停在首屏）。
        ExpansionTile(
          title: Text(l10n.agentsGlobalDefaultModels),
          children: const [DefaultModelCard()],
        ),
        const SizedBox(height: 16),
        for (final agent in agents)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: _AgentCard(agent: agent),
          ),
        for (final spec in extraLobes)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: _SlotOnlyLobeCard(spec: spec),
          ),
      ],
    );
  }
}

/// **头像那个字母** —— 取**显示名**的第一个字符。
///
/// ⚠️ **空名字不许炸** —— `agent.name[0]` 在空串上会抛（RangeError）⇒ ⇒
/// 这里给一个兜底字符（「?」）⇒ ⇒ 一张空名的卡不该把整页搞挂。
String _initial(AppLocalizations l10n, String? name) {
  final display = lobeDisplayName(l10n, name).trim();
  if (display.isEmpty) return '?';
  return display[0];
}

/// **只在槽位表里出现的叶区**（海马体那一类）—— 名字 ＋ 描述 ＋ 它的档位行。
class _SlotOnlyLobeCard extends StatelessWidget {
  final LobeModelSlotSpec spec;

  const _SlotOnlyLobeCard({required this.spec});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    // ⚠️ **机器原名**（2026-11-22）—— 显示名 ＝ 原名时为 null ⇒ ⇒ 不重复摆。
    final rawName = lobeRawNameLine(l10n, spec.name);
    return GlassCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            // ⚠️ **显示名走 i18n**（2026-11-22）—— 端脑给的是英文原名 ⇒ ⇒
            // 界面顶着英文名 ⇒ ⇒ 「各个agent都是英语名称」。
            lobeDisplayName(l10n, spec.name),
            style: Theme.of(context).textTheme.titleMedium,
          ),
          // ⚠️ **机器原名也留着**（2026-11-22）—— 译名做标题、端脑登记表里
          // 的真名做副行 ⇒ ⇒ 用户能抄那个键进 API ⇒ ⇒ 排查时对得上机器。
          if (rawName != null) ...[
            const SizedBox(height: 2),
            Text(
              rawName,
              style: Theme.of(
                context,
              ).textTheme.bodySmall?.copyWith(color: Colors.grey),
            ),
          ],
          if (spec.description.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              spec.description,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
          const SizedBox(height: 4),
          LobeModelSlots(lobe: spec.name),
        ],
      ),
    );
  }
}

class _AgentCard extends ConsumerWidget {
  final AgentSettings agent;

  const _AgentCard({required this.agent});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final optionsAsync = ref.watch(brainProviderOptionsProvider);
    // ⚠️ **机器原名**（2026-11-22）—— 显示名 ＝ 原名时为 null ⇒ ⇒ 不重复摆。
    final rawName = lobeRawNameLine(l10n, agent.name);

    return GlassCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              CircleAvatar(
                backgroundColor: agent.isEnabled
                    ? AppColors.primary
                    : AppColors.darkTextSecondary,
                radius: 24,
                child: Text(
                  // ⚠️ **首字母也跟着走显示名**（2026-11-22）—— 头像那个
                  // 字母是名字的一部分 ⇒ ⇒ 用英文原名取 ⇒ ⇒ 中文界面上
                  // 顶着「A」而标题写着「杏仁核」（前后不一致）。
                  _initial(l10n, agent.name),
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            // ⚠️ **显示名走 i18n**（2026-11-22）。
                            lobeDisplayName(l10n, agent.name),
                            style: const TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                        if (agent.isDefault) ...[
                          const SizedBox(width: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 6,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: AppColors.primary.withValues(alpha: 0.2),
                              borderRadius: BorderRadius.circular(4),
                            ),
                            child: Text(
                              'DEFAULT',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                                color: AppColors.primary,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                    // ⚠️ **机器原名也留着**（2026-11-22）—— 译名做标题、端脑
                    // 登记表里的真名做副行 ⇒ ⇒ 用户能抄那个键进 API ⇒ ⇒ 排查
                    // 时对得上机器。显示名 ＝ 原名时（认不出的名字）不重复摆。
                    if (rawName != null) ...[
                      const SizedBox(height: 2),
                      Text(
                        rawName,
                        style: Theme.of(
                          context,
                        ).textTheme.bodySmall?.copyWith(color: Colors.grey),
                      ),
                    ],
                    if (agent.description != null)
                      Text(
                        agent.description!,
                        style: Theme.of(context).textTheme.bodySmall,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (agent.model.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Row(
                children: [
                  const Icon(
                    Icons.model_training,
                    size: 14,
                    color: Colors.grey,
                  ),
                  const SizedBox(width: 4),
                  Text(
                    agent.model,
                    style: Theme.of(
                      context,
                    ).textTheme.bodySmall?.copyWith(color: Colors.grey),
                  ),
                ],
              ),
            ),
          if (agent.skills.isNotEmpty) ...[
            const SizedBox(height: 4),
            Wrap(
              spacing: 4,
              runSpacing: 4,
              children: agent.skills.map((skill) {
                return Chip(
                  avatar: const Icon(Icons.extension, size: 14),
                  label: Text(skill, style: const TextStyle(fontSize: 11)),
                  padding: EdgeInsets.zero,
                  materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  visualDensity: VisualDensity.compact,
                );
              }).toList(),
            ),
          ],
          if (agent.mcpServers.isNotEmpty) ...[
            const SizedBox(height: 4),
            Wrap(
              spacing: 4,
              runSpacing: 4,
              children: agent.mcpServers.map((server) {
                return Chip(
                  avatar: const Icon(Icons.cloud, size: 14),
                  label: Text(server, style: const TextStyle(fontSize: 11)),
                  padding: EdgeInsets.zero,
                  materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  visualDensity: VisualDensity.compact,
                );
              }).toList(),
            ),
          ],
          // ⚠️ 模型槽位只给**原生叶区** —— 路由负载（lobe_models）按原生
          // 叶区名下发；prompt agent 不给一个静默无效的选项。
          // 目录读不到 ⇒ **说出来**（下拉只剩「跟随全局 / 本地」时，
          // 用户得知道是「读不到」而不是「真的没有云供应商」）。
          if (agent.isNativeLobe) ...[
            const SizedBox(height: 4),
            if (optionsAsync.hasError)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Text(
                  l10n.encephalonModelOptionsUnavailable,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ),
            // ⚠️ **模型槽位按端脑给的表逐叶区渲染**
            // （`GET /api/telencephalon/lobes/model-slots`）⇒ ⇒ 这一叶区
            // **自己**需要哪几档就出现哪几档（前额叶底下不会再冒出「语音
            // 识别 / 语音合成」—— 那正是拿全局 `engine_resolved` 硬套
            // 出来的根因）。
            // ⚠️ 读不到槽位表 ⇒ ⇒ 显示端脑的原话（**不**画成「这个叶区
            // 不需要任何模型」—— 那是两件不一样的事）。
            LobeModelSlots(lobe: agent.id),
          ],
        ],
      ),
    );
  }
}
