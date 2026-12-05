import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../screens/memory_screen.dart';
import '../../services/error_reporter.dart';

/// 记忆条目列表 —— **独立页与「本体记忆」那一格共用一份**（2026-11-23）。
///
/// ⚠️ **为什么抽出来**：以前「记忆管理」只有**一个地方**（`/manage/memory` 那个
/// 独立页）⇒ ⇒ 移动端底 tab「记忆」里**没有**它 ⇒ ⇒ 用户在"能力"那一侧才
/// 找得到 ⇒ ⇒ 而"记忆"又散在两个地方 ⇒ ⇒ ⇒ 这一格并进记忆中心之后，
/// **实现只有一份** ⇒ ⇒ 两处行为不会漂。
///
/// ⚠️ **删除是不可逆的** ⇒ ⇒ 每行都带一个按钮 ⇒ ⇒ **先确认**（取消一条都不删）。
/// **只看哪一层** —— 热层／冷层／都要。
///
/// ⚠️ **热层是写缓冲窗口**（短命）⇒ ⇒ 「热记忆」那一格常常很空 ⇒ ⇒
/// 那不是「坏了」，是「刚写的那几条还没晋升」。
enum MemoryLayerFilter { all, hot, cold }

class MemoryRowsPanel extends ConsumerWidget {
  /// **true**＝独立页那一面（自己滚动）；**false**＝嵌在别的滚动面里
  /// （不自己滚 ⇒ 免得嵌套滚动）。
  final bool scrollable;

  /// **只看哪一层**（默认都要）。
  final MemoryLayerFilter layer;

  const MemoryRowsPanel({
    super.key,
    this.scrollable = true,
    this.layer = MemoryLayerFilter.all,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final state = ref.watch(memoryNotifierProvider);
    // ⚠️ **按层筛** —— 热／冷两层在**同一条列表**里（服务端
    // `list_memories` 扫两层）⇒ ⇒ 要分开显示就得在这里筛。
    final visible = switch (layer) {
      MemoryLayerFilter.all => state.memories,
      MemoryLayerFilter.hot => state.hotMemories,
      MemoryLayerFilter.cold => state.coldMemories,
    };
    if (visible.isEmpty) {
      // ⚠️ **按层筛完是空的** ⇒ ⇒ 「这一层现在没有」≠「没有记忆」⇒ ⇒
      // ⇒ 那一层自己的话（热层是**写缓冲窗口**，空是常态；冷层空是另一回事）
      // ⇒ ⇒ 不许拿「还没有记忆」那一档来盖。
      if (layer == MemoryLayerFilter.hot) {
        return Padding(
          padding: const EdgeInsets.all(16),
          child: Text(
            l10n.memoryManageHotEmpty,
            style: Theme.of(context).textTheme.bodySmall,
          ),
        );
      }
      if (layer == MemoryLayerFilter.cold) {
        return Padding(
          padding: const EdgeInsets.all(16),
          child: Text(
            l10n.memoryManageColdEmpty,
            style: Theme.of(context).textTheme.bodySmall,
          ),
        );
      }
      // ⚠️ **「读不到」与「还没有」是三态里的两态**（2026-11-23 真机复验
      // 当场逮到）—— 删掉最后一条记忆之后，列表是空的 ⇒ ⇒ 而这里原来
      // 说的是「没有记忆面（海马体未启用），或请求失败」⇒ ⇒ ⇒
      // **把"空的"说成"读不到"** ⇒ ⇒ 用户以为海马体没启用 ⇒ ⇒
      // ⇒ **读不到 ≠ 没有** 这一族被混掉了。
      //
      // ⇒ ⇒ 有 error ⇒ ⇒ 「读不到」（带原因）；没有 error ⇒ ⇒ 「还没有」。
      final error = state.error;
      // ⚠️ **按族分因**（2026-12-02）—— 与独立页**共用一份归类**
      // ⇒ ⇒ 两处不会漂（同一张表两份实现是这一族最贵的坑）。
      // ⇒ ⇒ 没有码 ⇒ ⇒ **老句子一字不改**（零破坏面）。
      final label = error != null
          ? memoryFailureLabel(l10n, state.errorCode)
          : null;
      if (error == null) {
        return Padding(
          padding: const EdgeInsets.all(16),
          child: Text(
            l10n.memoryEmpty,
            style: Theme.of(context).textTheme.bodySmall,
          ),
        );
      }
      return Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (label != null)
              Text(
                label,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
            Text(
              // ⚠️ **有族码时不许再说「海马体未启用」**（只对「没配」成立）。
              label != null
                  ? l10n.failureKindReason(error)
                  : l10n.memoryUnavailableHint('端脑', error),
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
      );
    }
    return ListView.builder(
      shrinkWrap: !scrollable,
      physics: scrollable
          ? const AlwaysScrollableScrollPhysics()
          : const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.symmetric(horizontal: 16),
      itemCount: visible.length,
      itemBuilder: (BuildContext context, int index) {
        final memory = visible[index];
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: MemoryRowCard(
            memory: memory,
            onDelete: () => _confirmDelete(context, ref, memory),
          ),
        );
      },
    );
  }

  Future<void> _confirmDelete(
    BuildContext context,
    WidgetRef ref,
    MemoryInfo memory,
  ) async {
    final l10n = AppLocalizations.of(context)!;
    final raw = memory.content.trim();
    final label = raw.length > 24 ? '${raw.substring(0, 24)}…' : raw;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        title: Text(l10n.commonDelete),
        content: Text(l10n.commonDeleteConfirmNamed(label)),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text(l10n.commonCancel),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(l10n.commonConfirmDelete),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    final ok = await ref
        .read(memoryNotifierProvider.notifier)
        .deleteMemory(memory.id);
    if (!ok && context.mounted) {
      final error = ref.read(memoryNotifierProvider).error ?? '';
      ErrorReporter.notify(
        context,
        tag: 'memory_rows_panel',
        message: l10n.commonDeleteFailed(error),
      );
    }
  }
}

/// 一行记忆（带删除按钮）。
///
/// ⚠️ **为什么与独立页共用**：删除是**不可逆**的 ⇒ ⇒ 两处如果各写一份 ⇒ ⇒
/// 迟早一处有确认、一处没有 ⇒ ⇒ ⇒ **一份实现**。
class MemoryRowCard extends StatelessWidget {
  final MemoryInfo memory;
  final VoidCallback onDelete;

  const MemoryRowCard({super.key, required this.memory, required this.onDelete});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Card(
      child: Padding(
        // 右边的内边距只有 4 —— 删除键自带 48dp 的点击区，已经够了。
        padding: const EdgeInsets.fromLTRB(12, 10, 4, 10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  _DimensionChip(dimension: memory.dimension),
                  const SizedBox(height: 6),
                  Text(memory.content),
                  if (memory.score != null) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Score: ${memory.score!.toStringAsFixed(2)}',
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            IconButton(
              icon: const Icon(Icons.delete_outline, size: 20),
              tooltip: l10n.commonDelete,
              onPressed: onDelete,
            ),
          ],
        ),
      ),
    );
  }
}

/// 维度徽章（User / Agent / Session / Resources）。
///
/// ⚠️ **底色走主题，不走 Material 原色**（2026-11-26 真机走查）：以前是
/// `Colors.blue`／`purple`／`green`／`orange` 的**实底彩块** —— 全 App 是
/// 黑白灰（设计语言：影子没有颜色），只有这一枚是高饱和蓝。维度靠**文字**
/// 区分（对色弱也更稳），颜色只负责「这是一个标签」。
class _DimensionChip extends StatelessWidget {
  final String dimension;

  const _DimensionChip({required this.dimension});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: scheme.secondaryContainer,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        _label(l10n),
        style: TextStyle(
          color: scheme.onSecondaryContainer,
          fontSize: 11,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }

  /// 维度名 —— 认得的走词表，认不得的**原样给出**（不编一个名字）。
  ///
  /// ⚠️ 两头大小写都收：服务端回的是 `"User"`（PascalCase），逐字比会漏。
  String _label(AppLocalizations l10n) {
    switch (dimension.toLowerCase()) {
      case 'user':
        return l10n.dimensionUser;
      case 'agent':
        return l10n.dimensionAgent;
      case 'session':
        return l10n.dimensionSession;
      default:
        return dimension;
    }
  }
}
