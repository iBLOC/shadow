import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../screens/memory_screen.dart';

/// 记忆条目列表 —— **独立页与「本体记忆」那一格共用一份**（2026-11-23）。
///
/// ⚠️ **为什么抽出来**：以前「记忆管理」只有**一个地方**（`/manage/memory` 那个
/// 独立页）⇒ ⇒ 移动端底 tab「记忆」里**没有**它 ⇒ ⇒ 用户在"能力"那一侧才
/// 找得到 ⇒ ⇒ 而"记忆"又散在两个地方 ⇒ ⇒ ⇒ 这一格并进记忆中心之后，
/// **实现只有一份** ⇒ ⇒ 两处行为不会漂。
///
/// ⚠️ **删除是不可逆的** ⇒ ⇒ 每行都带一个按钮 ⇒ ⇒ **先确认**（取消一条都不删）。
class MemoryRowsPanel extends ConsumerWidget {
  /// **true**＝独立页那一面（自己滚动）；**false**＝嵌在别的滚动面里
  /// （不自己滚 ⇒ 免得嵌套滚动）。
  final bool scrollable;

  const MemoryRowsPanel({super.key, this.scrollable = true});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final state = ref.watch(memoryNotifierProvider);
    if (state.memories.isEmpty) {
      // ⚠️ **「读不到」与「还没有」是三态里的两态**（2026-11-23 真机复验
      // 当场逮到）—— 删掉最后一条记忆之后，列表是空的 ⇒ ⇒ 而这里原来
      // 说的是「没有记忆面（海马体未启用），或请求失败」⇒ ⇒ ⇒
      // **把"空的"说成"读不到"** ⇒ ⇒ 用户以为海马体没启用 ⇒ ⇒
      // ⇒ **读不到 ≠ 没有** 这一族被混掉了。
      //
      // ⇒ ⇒ 有 error ⇒ ⇒ 「读不到」（带原因）；没有 error ⇒ ⇒ 「还没有」。
      final error = state.error;
      return Padding(
        padding: const EdgeInsets.all(16),
        child: Text(
          error != null
              ? l10n.memoryUnavailableHint('端脑', error)
              : l10n.memoryEmpty,
          style: Theme.of(context).textTheme.bodySmall,
        ),
      );
    }
    return ListView.builder(
      shrinkWrap: !scrollable,
      physics: scrollable
          ? const AlwaysScrollableScrollPhysics()
          : const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.symmetric(horizontal: 16),
      itemCount: state.memories.length,
      itemBuilder: (BuildContext context, int index) {
        final memory = state.memories[index];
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
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.commonDeleteFailed(error))),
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
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Row(
              children: <Widget>[
                _DimensionChip(dimension: memory.dimension),
                const SizedBox(width: 8),
                if (memory.score != null)
                  Text(
                    'Score: ${memory.score!.toStringAsFixed(2)}',
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.outline,
                      fontSize: 12,
                    ),
                  ),
                const Spacer(),
                IconButton(
                  icon: const Icon(Icons.delete_outline, size: 20),
                  tooltip: AppLocalizations.of(context)!.commonDelete,
                  onPressed: onDelete,
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(memory.content),
          ],
        ),
      ),
    );
  }
}

/// 维度徽章（User / Agent / Session / Resources）。
class _DimensionChip extends StatelessWidget {
  final String dimension;

  const _DimensionChip({required this.dimension});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: _colorFor(dimension),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        dimension,
        style: const TextStyle(color: Colors.white, fontSize: 12),
      ),
    );
  }

  static Color _colorFor(String dimension) {
    switch (dimension) {
      case 'User':
        return Colors.blue;
      case 'Agent':
        return Colors.purple;
      case 'Session':
        return Colors.green;
      case 'Resources':
        return Colors.orange;
      default:
        return Colors.grey;
    }
  }
}
