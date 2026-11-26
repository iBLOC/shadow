import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../navigation/nav.g.dart';
import '../../providers/brain_model_source_provider.dart';
import '../../providers/chat_provider.dart';
import '../../theme/app_colors.dart';
import '../../widgets/glass_card.dart';
import '../../widgets/glass_app_bar.dart';
import '../../services/prefrontal_client.dart';
import '../settings_screen.dart';

/// **能力页**（2026-11-22 重设计）—— 能力 ＋ 设置**合并**成这一页。
///
/// ⚠️ **为什么合并**（用户逐字：「能力页面与设置页面合并」）—— 设置**不再
/// 是一个底 tab**（「我」那一格退场）⇒ ⇒ 它的内容住进这一页 ⇒ ⇒ 用户
/// 不用在底栏里找「我」。
///
/// ⚠️ **两个 tab 的分工**——
/// · **模型**：默认模型（全局 ＋ 各 agent）＋ 模型与资源（供应商／本地模型／
///   MCP／技能／本体／流程）＋ 叶区与记忆（Agent／记忆条目／资料库）；
/// · **系统**：原来设置页的那些组（外观／语音／运行时／连接／能力授权／
///   存储／零信任／局域网／高级）—— **同一份实现**（设置页那页原样嵌进来，
///   不重写一份 ⇒ ⇒ 两处不会各说各话）。
///
/// ⚠️ **默认模型只有一份实现** —— 全局默认模型与各 agent 默认模型**都在
/// Agent 页**（/manage/agents）⇒ ⇒ 这里只给**入口**（两张卡）⇒ ⇒ 同一个
/// 设置**不摆两处**（两份实现 ⇒ ⇒ 漂）。
class ManagementHubScreen extends ConsumerWidget {
  const ManagementHubScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final hubState = ref.watch(hubNotifierProvider);

    return Scaffold(
      // ⚠️ 头部与底 tab **同名同源** —— 用户点的是「能力」tab（agent-surface
      // 单一真源，经 gen_nav 生成），落地页头部若写死 l10n.manage（「管理」）
      // ⇒ 两处两个名字 ⇒ 用户以为自己点错了地方。navLabel 保证这页改名时
      // tab 与头部永远一起改。
      appBar: GlassAppBar(
        title: navLabel(l10n, 'nav.tab.capability'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => _refreshAll(context, ref),
          ),
        ],
      ),
      body: Container(
        decoration: BoxDecoration(
          gradient: isDark ? AppColors.darkGradient : AppColors.lightGradient,
        ),
        child: SafeArea(
          child: _CapabilityTabs(
            modelsTab: _modelsTab(context, ref, hubState, l10n),
            systemTab: _systemTab(context, ref),
          ),
        ),
      ),
    );
  }

  /// 刷新 hub 计数 ＋ 默认模型卡的目录（直读大脑，失败在卡片里说真话）。
  ///
  /// ⚠️ **叶区模型槽位表也一起刷** —— 它是端脑给的（逐叶区：哪个叶区要哪
  /// 几档模型）⇒ ⇒ 端脑改了叶区职责，这一格必须跟着重读，否则代理页
  /// 显示的是旧的槽位。
  Future<void> _refreshAll(BuildContext context, WidgetRef ref) async {
    await ref.read(hubNotifierProvider.notifier).loadAllCounts();
    ref.invalidate(brainProviderOptionsProvider);
    ref.invalidate(lobeModelSlotsProvider);
  }

  // ── 「模型」那一档 ────────────────────────────────────────

  Widget _modelsTab(
    BuildContext context,
    WidgetRef ref,
    HubState hubState,
    AppLocalizations l10n,
  ) {
    // ⚠️ **整页只有一条滚动物** —— 原来只有 Expanded 里的 grid 可滚，
    // 「默认模型」首卡（单选列表 ＋ 分档默认下拉）钉在 Column 固定区：
    // 云供应商一多首卡比一屏还高 ⇒ 固定区溢出、grid 被压到 0 ⇒ 整页滚不动
    // （真机 MIX 4 实测）。改成 slivers：分区标题与卡片格子住在同一条
    // CustomScrollView 里，滚的是整页。
    return CustomScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          sliver: SliverToBoxAdapter(
            child: _SectionTitle(l10n.capabilitySectionDefaults),
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
          sliver: SliverToBoxAdapter(
            child: Row(
              children: [
                Expanded(
                  child: _ManagementCard(
                    icon: Icons.tune,
                    title: l10n.capabilityCardGlobalDefaults,
                    subtitle: l10n.capabilityCardDefaultsDesc,
                    onTap: () => context.push('/manage/agents'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _ManagementCard(
                    icon: Icons.smart_toy_outlined,
                    title: l10n.capabilityCardAgentDefaults,
                    subtitle: l10n.capabilityCardDefaultsDesc,
                    onTap: () => context.push('/manage/agents'),
                  ),
                ),
              ],
            ),
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          sliver: SliverToBoxAdapter(
            child: _SectionTitle(l10n.capabilitySectionResources),
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
          sliver: SliverGrid(
            // maxCrossAxisExtent 而非固定 crossAxisCount：手机上
            // 仍是 2 列（≈390dp 宽），折叠屏展开（≈700dp）自动
            // 变 3 列。
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent: 260,
              mainAxisSpacing: 16,
              crossAxisSpacing: 16,
              childAspectRatio: 1.2,
            ),
            delegate: SliverChildListDelegate(
              _resourceCards(context, hubState, l10n),
            ),
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
          sliver: SliverToBoxAdapter(
            child: _SectionTitle(l10n.capabilitySectionLobes),
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
          sliver: SliverGrid(
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent: 260,
              mainAxisSpacing: 16,
              crossAxisSpacing: 16,
              childAspectRatio: 1.2,
            ),
            delegate: SliverChildListDelegate(
              _lobeCards(context, hubState, l10n),
            ),
          ),
        ),
      ],
    );
  }

  /// 「模型与资源」那几格（供应商／本地模型／MCP／技能／本体／流程）。
  List<Widget> _resourceCards(
    BuildContext context,
    HubState hubState,
    AppLocalizations l10n,
  ) {
    return [
      _ManagementCard(
        icon: Icons.business,
        title: l10n.providers,
        // ⚠️ **「读不到」不能显示成「0」** —— 端脑没起来 / 钥匙不对 /
        // 地址不对，三种情况都会让这个数取不到 ⇒ ⇒ 显示「未知」。
        subtitle: hubState.isLoading
            ? '...'
            : (hubState.providerError != null
                  ? l10n.unknown
                  : l10n.hubCountActive(hubState.providerCount)),
        onTap: () => context.push('/manage/providers'),
      ),
      _ManagementCard(
        icon: Icons.inventory_2,
        title: l10n.models,
        subtitle: hubState.isLoading ? '...' : l10n.hubModelsLocal,
        onTap: () => context.push('/manage/models'),
      ),
      _ManagementCard(
        icon: Icons.integration_instructions,
        title: l10n.mcp,
        // ⚠️ **「读不到」不能显示成「0」** —— 端脑没起来 / 钥匙不对 /
        // 地址不对，三种情况都会让这个数取不到 ⇒ ⇒ 显示「未知」。
        subtitle: hubState.isLoading
            ? '...'
            : (hubState.mcpError != null
                  ? l10n.unknown
                  : l10n.hubCountServers(hubState.mcpServerCount)),
        onTap: () => context.push('/manage/mcp'),
      ),
      _ManagementCard(
        icon: Icons.psychology,
        title: l10n.skills,
        // ⚠️ **「读不到」不能显示成「0」** —— 端脑没起来 / 钥匙不对 /
        // 地址不对，三种情况都会让这个数取不到 ⇒ ⇒ 显示「未知」。
        subtitle: hubState.isLoading
            ? '...'
            : (hubState.skillError != null
                  ? l10n.unknown
                  : l10n.hubCountActive(hubState.skillCount)),
        onTap: () => context.push('/manage/skills'),
      ),
      _ManagementCard(
        icon: Icons.hub_outlined,
        title: l10n.surfaceOntology,
        // ⚠️ 本体面**读不到**也不能显示成「0」⇒ ⇒ 显示「未知」。
        subtitle: hubState.isLoading ? '...' : l10n.hubOntologySubtitle,
        onTap: () => context.push('/ontology'),
      ),
      _ManagementCard(
        icon: Icons.account_tree,
        title: navLabel(l10n, 'surface.flows'),
        // ⚠️ 「读不到」**不能**显示成「0 flows」—— 那看起来像
        // 「真的没有流程」。端脑没起来 / 钥匙不对 / 地址不对，
        // 三种情况都会让这个数取不到 ⇒ 显示「未知」。
        subtitle: hubState.isLoading
            ? '...'
            : (hubState.flowError != null
                  ? l10n.unknown
                  : l10n.hubCountFlows(hubState.flowCount)),
        onTap: () => context.push('/flows'),
      ),
    ];
  }

  /// 「叶区与记忆」那几格（Agent／记忆条目／资料库）。
  List<Widget> _lobeCards(
    BuildContext context,
    HubState hubState,
    AppLocalizations l10n,
  ) {
    return [
      _ManagementCard(
        icon: Icons.smart_toy,
        title: l10n.agents,
        // ⚠️ **「读不到」不能显示成「0」** —— 端脑没起来 / 钥匙不对 /
        // 地址不对，三种情况都会让这个数取不到 ⇒ ⇒ 显示「未知」。
        subtitle: hubState.isLoading
            ? '...'
            : (hubState.agentError != null
                  ? l10n.unknown
                  : l10n.hubCountOnline(hubState.agentCount)),
        onTap: () => context.push('/manage/agents'),
      ),
      _ManagementCard(
        icon: Icons.memory,
        title: l10n.memory,
        // ⚠️ **「读不到」不能显示成「0」** —— 端脑没起来 / 钥匙不对 /
        // 地址不对，三种情况都会让这个数取不到 ⇒ ⇒ 显示「未知」。
        subtitle: hubState.isLoading
            ? '...'
            : (hubState.memoryError != null
                  ? l10n.unknown
                  : l10n.hubCountDocs(hubState.memoryCount)),
        // ⚠️ **指到记忆中心的第三格**（2026-11-23）—— 「记忆管理」已并进
        // 底 tab「记忆」的**本体记忆**那一格（图 ＋ 记忆条目）⇒ ⇒ ⇒
        // 这里不再有第二处入口 ⇒ ⇒ 「记忆」只有一个入口。
        onTap: () => context.push('/memory?tab=ontology'),
      ),
      _ManagementCard(
        // **资料库**（2026-11-20）—— 生成的产物（图片／视频）归档那一页。
        // 聊天里生成的图在这里能翻、能存相册、能删；重开会话时聊天里
        // 那张图也从同一个地方取回字节（一个存储面，两个读者）。
        // ⚠️ 它也是「记忆」tab 的第一块 ⇒ ⇒ 两处进的是**同一页**。
        icon: Icons.photo_library_outlined,
        title: l10n.libraryTitle,
        subtitle: '${l10n.libraryFilterImages} · ${l10n.libraryFilterVideos}',
        onTap: () => context.push('/library'),
      ),
    ];
  }

  // ── 「系统」那一档 ────────────────────────────────────────

  Widget _systemTab(BuildContext context, WidgetRef ref) {
    // ⚠️ **设置页那一份实现原样嵌进来** —— 不重写（两份实现 ⇒ ⇒ 漂）
    // ⇒ ⇒ 外观／语音／运行时／连接／授权／存储／零信任／局域网／高级
    // 全部还在，只是不再占一个底 tab。
    // ⚠️ **危险区（重置引擎）这一份有** —— 2026-11-24 对话页那枚齿轮被摘掉
    // ⇒ ⇒ 「清当前会话」那一格没了对话页的入口 ⇒ ⇒ **搬到这里**，而且**带
    // 真动作**（不是一个点了没反应的按钮）⇒ ⇒ 那一格跟着**动作**走。
    return SettingsScreen(
      onReset: () => ref.read(chatProvider.notifier).reset(),
      embedded: true,
    );
  }
}

/// **两个 tab 的切换条**（模型／系统）—— 顶部分段，不是底 tab。
class _CapabilityTabs extends StatefulWidget {
  final Widget modelsTab;
  final Widget systemTab;

  const _CapabilityTabs({required this.modelsTab, required this.systemTab});

  @override
  State<_CapabilityTabs> createState() => _CapabilityTabsState();
}

class _CapabilityTabsState extends State<_CapabilityTabs> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final labels = [l10n.capabilityTabModels, l10n.capabilityTabSystem];
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: Row(
            children: [
              for (var i = 0; i < labels.length; i++)
                Expanded(
                  child: Padding(
                    padding: EdgeInsets.only(right: i == labels.length - 1 ? 0 : 8),
                    child: _Segment(
                      label: labels[i],
                      active: _index == i,
                      onTap: () => setState(() => _index = i),
                    ),
                  ),
                ),
            ],
          ),
        ),
        Expanded(child: _index == 0 ? widget.modelsTab : widget.systemTab),
      ],
    );
  }
}

class _Segment extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _Segment({
    required this.label,
    required this.active,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: active
              ? AppColors.primary.withValues(alpha: 0.18)
              : Colors.transparent,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: active
                ? AppColors.primary
                : Colors.grey.withValues(alpha: 0.35),
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 13,
            fontWeight: active ? FontWeight.w600 : FontWeight.w400,
          ),
        ),
      ),
    );
  }
}

/// 分区标题 —— 把卡片分成几组（「默认模型／模型与资源／叶区与记忆」）。
class _SectionTitle extends StatelessWidget {
  final String text;

  const _SectionTitle(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 4),
      child: Text(
        text,
        style: Theme.of(context).textTheme.titleSmall?.copyWith(
          color: AppColors.primary,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

class _ManagementCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  const _ManagementCard({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GlassCard(
      onTap: onTap,
      padding: const EdgeInsets.all(16),
      child: Column(
        // ⚠️ **mainAxisSize ＝ min**（2026-11-23）—— 这张卡**两种高度**都用
        // （格子里的 ＝ 有界；整宽的那张 ＝ 在 ListView 里 ⇒ **高度无界**）
        // ⇒ ⇒ 配 Flexible 必须是 min ＋ 松配合 ⇒ ⇒ 否则 Flutter 当场抛
        // 「非零 flex 撞无界高度」（**失败长得像成功**：整页都建不出来）。
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(icon, size: 32, color: AppColors.primary),
          const SizedBox(height: 12),
          // ⚠️ **两行字都要可压缩**（2026-11-23）—— 格子高度是按比例算的
          // （childAspectRatio）⇒ ⇒ 窄屏（两列 ⇒ 每格更窄 ⇒ 副行折成两行）
          // ⇒ ⇒ 固定高度装不下 ⇒ ⇒ **RenderFlex 溢出**（黄黑条纹那一族）
          // ⇒ ⇒ 两段文字都 Flexible ＋ 省略号 ⇒ ⇒ 溢出时被截断，不越界。
          Flexible(
            child: Text(
              title,
              textAlign: TextAlign.center,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(
                context,
              ).textTheme.titleLarge?.copyWith(fontSize: 15),
            ),
          ),
          const SizedBox(height: 4),
          Flexible(
            child: Text(
              subtitle,
              textAlign: TextAlign.center,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
        ],
      ),
    );
  }
}
