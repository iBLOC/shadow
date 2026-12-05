import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../providers/telencephalon_provider.dart';
import '../services/error_reporter.dart';
import '../services/soul_service.dart';
import '../services/telencephalon/telencephalon_client.dart';
import '../utils/failure_kind.dart';
import '../widgets/glass_card.dart';
import '../theme/app_colors.dart';
import '../generated/l10n/app_localizations.dart';

/// ⚠️ **这一族改指端脑了**（2026-12-03 路由归属那一刀）—— 它原来打的是
///    **前额叶方言**（`/api/soul/*`）⇒ ⇒ 端脑**压根没有**那条路由 ⇒ ⇒
///    这一跳**必然 404** ⇒ ⇒ 失败长得像成功 ⇒ ⇒ 现在打**端脑方言**
///    （`/api/telencephalon/soul/*`）⇒ ⇒ 手机只认端脑那一个地址。
final soulServiceProvider = Provider<SoulService>((ref) {
  final client = ref.watch(telencephalonClientProvider);
  return SoulService(client: client);
});

final soulHistoryProvider =
    FutureProvider.family<List<SoulVersionResponse>, String>((
      ref,
      agentId,
    ) async {
      final service = ref.watch(soulServiceProvider);
      return await service.getVersionHistory(agentId);
    });

final currentSoulProvider = FutureProvider.family<String?, String>((
  ref,
  agentId,
) async {
  final service = ref.watch(soulServiceProvider);
  return await service.getCurrentSoul(agentId);
});

class SoulScreen extends ConsumerStatefulWidget {
  final String agentId;

  const SoulScreen({super.key, this.agentId = 'chat'});

  @override
  ConsumerState<SoulScreen> createState() => _SoulScreenState();
}

class _SoulScreenState extends ConsumerState<SoulScreen> {
  late TextEditingController _controller;
  bool _hasChanges = false;
  bool _isLoading = true;
  String? _currentSoul;

  /// ⚠️ **当前人格读失败的原因**（2026-12-03）——
  ///
  /// ⚠️ **为什么要有这一格** —— `getSoul` 以前把失败吞成 `null`
  /// ⇒ ⇒ 编辑框**空白** ⇒ ⇒ 用户以为人格被清空了 ⇒ ⇒ **失败长得像成功**。
  /// ⇒ ⇒ 现在失败**说真话**（原因在这一格，不在空白里）。
  ///
  /// ⚠️ **这一跳现在有族可归了**（2026-12-03 路由归属那一刀）—— 端脑挂载
  ///    这一面以后，失败体是端脑自己的 `{"error":{"code":4040,…}}`
  ///    ⇒ ⇒ **有数字码** ⇒ ⇒ 「这一格没有」「没配」「不成立」「坏了」
  ///    在人格面上**分得开**（以前这一面**归不了族**）。
  String? _loadError;

  /// 那次失败的**机器码**（端脑那枚**数字码**）—— 解不出 ⇒ ⇒ `null`。
  int? _loadErrorCode;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController();
    _loadSoul();
  }

  Future<void> _loadSoul() async {
    final service = ref.read(soulServiceProvider);
    // ⚠️ **失败不许变成空白**（2026-12-03）—— 以前这一跳失败时
    // ⇒ ⇒ `getSoul` 吞成 `null` ⇒ ⇒ 编辑框空着 ⇒ ⇒ 用户以为
    // ⇒ ⇒ 人格被清空了 ⇒ ⇒ **失败长得像成功** ⇒ ⇒ 现在**留住原因**。
    String? failure;
    int? failureCode;
    String? soul;
    try {
      soul = await service.getCurrentSoul(widget.agentId);
    } catch (e) {
      failure = e.toString();
      ErrorReporter.report(tag: 'soul_screen', error: e);
      // ⚠️ **码只从错误对象上取** ⇒ ⇒ 不从文案里猜。
      failureCode = e is TelencephalonException ? e.code : null;
    }
    if (mounted) {
      setState(() {
        _controller.text = soul ?? '';
        _currentSoul = soul;
        _loadError = failure;
        _loadErrorCode = failureCode;
        _isLoading = false;
      });
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _saveSoul() async {
    if (_controller.text == _currentSoul) return;

    final service = ref.read(soulServiceProvider);
    await service.updateSoulByUser(
      agentId: widget.agentId,
      newSoul: _controller.text,
    );

    setState(() {
      _hasChanges = false;
      _currentSoul = _controller.text;
    });

    ref.invalidate(soulHistoryProvider(widget.agentId));

    if (mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(AppLocalizations.of(context)!.soulSaved)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final historyAsync = ref.watch(soulHistoryProvider(widget.agentId));

    return Scaffold(
      backgroundColor: Colors.transparent,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: Text(AppLocalizations.of(context)!.soulTitle),
        actions: [
          if (_hasChanges)
            TextButton.icon(
              onPressed: _saveSoul,
              icon: const Icon(Icons.save),
              label: Text(AppLocalizations.of(context)!.commonSave),
            ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                Expanded(
                  flex: 2,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: GlassCard(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Icon(Icons.person, color: AppColors.primary),
                                const SizedBox(width: 8),
                                Text(
                                  AppLocalizations.of(context)!.soulSubtitle,
                                  style: Theme.of(
                                    context,
                                  ).textTheme.titleMedium,
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              '${AppLocalizations.of(context)!.soulDescHint} '
                              '${AppLocalizations.of(context)!.soulPriorityNote}',
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                            const SizedBox(height: 16),
                            // ⚠️ **读失败 ⇒ ⇒ 说真话**（2026-12-03）——
                            // 这一格**不许**画成「空白的人格」⇒ ⇒ 那正是
                            // ⇒ ⇒ 「失败长得像成功」⇒ ⇒ 原因在这一行。
                            if (_loadError != null)
                              Padding(
                                padding: const EdgeInsets.only(bottom: 8),
                                child: _buildLoadError(context),
                              ),
                            Expanded(
                              child: TextField(
                                controller: _controller,
                                maxLines: null,
                                expands: true,
                                textAlignVertical: TextAlignVertical.top,
                                decoration: InputDecoration(
                                  hintText: AppLocalizations.of(context)!.soulDescHintExample,
                                  border: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  filled: true,
                                  fillColor: Colors.white.withValues(
                                    alpha: 0.05,
                                  ),
                                ),
                                onChanged: (value) {
                                  if (value != _currentSoul && !_hasChanges) {
                                    setState(() => _hasChanges = true);
                                  }
                                },
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                Expanded(
                  flex: 1,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: GlassCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding: const EdgeInsets.all(16),
                            child: Row(
                              children: [
                                Icon(Icons.history, color: AppColors.primary),
                                const SizedBox(width: 8),
                                Text(
                                  AppLocalizations.of(context)!.soulVersionHistory,
                                  style: Theme.of(
                                    context,
                                  ).textTheme.titleMedium,
                                ),
                              ],
                            ),
                          ),
                          Expanded(
                            child: historyAsync.when(
                              data: (history) => _buildHistoryList(history),
                              loading: () => const Center(
                                child: CircularProgressIndicator(),
                              ),
                              error: (e, _) => Center(
                                child: Text(
                                  AppLocalizations.of(context)!.soulHistoryLoadFailed(e.toString()),
                                  style: const TextStyle(color: Colors.red),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
              ],
            ),
    );
  }

  /// **读失败那一格** —— **族**（如果有）＋ **原文**。
  ///
  /// ⚠️ **没有族 ⇒ ⇒ 只有原文**（老句子一字不改 ⇒ ⇒ 零破坏面）。
  Widget _buildLoadError(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final family = failureKindLabel(
      l10n,
      telencephalonFailureKind(_loadErrorCode),
    );
    final original = l10n.soulLoadFailed(_loadError!);
    final style = const TextStyle(color: Colors.red);
    if (family == null) {
      return Text(original, style: style);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(family, style: style),
        const SizedBox(height: 2),
        Text(original, style: style),
      ],
    );
  }

  Widget _buildHistoryList(List<SoulVersionResponse> history) {
    if (history.isEmpty) {
      return Center(child: Text(AppLocalizations.of(context)!.soulNoHistory));
    }

    return ListView.builder(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      itemCount: history.length,
      itemBuilder: (context, index) {
        final item = history[index];
        return ListTile(
          dense: true,
          leading: CircleAvatar(
            radius: 16,
            backgroundColor: item.source == 'user'
                ? AppColors.primary.withValues(alpha: 0.2)
                : AppColors.secondary.withValues(alpha: 0.2),
            child: Text(
              'v${item.version}',
              style: TextStyle(
                fontSize: 10,
                color: item.source == 'user'
                    ? AppColors.primary
                    : AppColors.secondary,
              ),
            ),
          ),
          title: Text(
            item.source == 'user' ? AppLocalizations.of(context)!.soulUserModified : AppLocalizations.of(context)!.soulAgentReview,
            style: const TextStyle(fontSize: 14),
          ),
          subtitle: Text(
            item.reason ?? AppLocalizations.of(context)!.soulNoReason,
            style: const TextStyle(fontSize: 12),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          trailing: Text(
            _formatDate(item.createdAt),
            style: Theme.of(context).textTheme.bodySmall,
          ),
          onTap: () => _showVersionDetail(item),
        );
      },
    );
  }

  String _formatDate(DateTime date) {
    return '${date.month}/${date.day} ${date.hour}:${date.minute.toString().padLeft(2, '0')}';
  }

  void _showVersionDetail(SoulVersionResponse item) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => DraggableScrollableSheet(
        initialChildSize: 0.7,
        maxChildSize: 0.9,
        minChildSize: 0.5,
        builder: (context, scrollController) => Container(
          decoration: BoxDecoration(
            color: Theme.of(context).scaffoldBackgroundColor,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
          ),
          child: Column(
            children: [
              Container(
                margin: const EdgeInsets.symmetric(vertical: 8),
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey[300],
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              Padding(
                padding: const EdgeInsets.all(16),
                child: Row(
                  children: [
                    Text(
                      AppLocalizations.of(context)!.soulVersion(item.version),
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                    const Spacer(),
                    Chip(
                      label: Text(item.source == 'user' ? AppLocalizations.of(context)!.soulUserModified : AppLocalizations.of(context)!.soulAgentReview),
                      backgroundColor: item.source == 'user'
                          ? AppColors.primary.withValues(alpha: 0.2)
                          : AppColors.secondary.withValues(alpha: 0.2),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: SingleChildScrollView(
                  controller: scrollController,
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (item.reason != null) ...[
                        Text(
                          AppLocalizations.of(context)!.soulChangeReason,
                          style: Theme.of(context).textTheme.titleSmall,
                        ),
                        const SizedBox(height: 4),
                        Text(item.reason!),
                        const SizedBox(height: 16),
                      ],
                      if (item.conversationSummary != null) ...[
                        Text(
                          AppLocalizations.of(context)!.soulConversationSummary,
                          style: Theme.of(context).textTheme.titleSmall,
                        ),
                        const SizedBox(height: 4),
                        Text(item.conversationSummary!),
                        const SizedBox(height: 16),
                      ],
                      Text(AppLocalizations.of(context)!.soulContent, style: Theme.of(context).textTheme.titleSmall),
                      const SizedBox(height: 4),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.05),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(item.content),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
