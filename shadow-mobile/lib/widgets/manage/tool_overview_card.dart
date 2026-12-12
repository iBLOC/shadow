import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/tool_catalog_provider.dart';
import '../../theme/app_colors.dart';
import '../glass_card.dart';

/// 「工具」卡 —— **一张清单**（内置浏览器工具 ＋ MCP ＋ 设备）＋ **逐台开关**。
///
/// ⚠️ **为什么 MCP 与内置工具在**同一张卡**上**：端脑的工具注册表里，
/// 内置的浏览器工具（`web_fetch`／`web_read`）**归 MCP 面**
/// （引擎在它后面，命名空间是 `web`）⇒ ⇒ 「一共有多少工具」这一格
/// **必须把 MCP 的工具算进去** ⇒ ⇒ 而「用户能不能关掉它们」＝
/// **能不能停掉那台 MCP 服务器** ⇒ ⇒ 这两格是**同一张清单**上的两件事
/// ⇒ ⇒ 分成两张卡就是「同一件事两个入口」。
///
/// ⚠️ **「读不到」不许显示成「0」** —— 端脑没起来／钥匙不对／超时，
/// 三种情况都会让这个数取不到 ⇒ ⇒ 显示「未知」＋原因。
class ToolOverviewCard extends ConsumerWidget {
  const ToolOverviewCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final state = ref.watch(toolCatalogProvider);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted = isDark ? Colors.white70 : Colors.black54;

    final countText = state.isLoading
        ? '...'
        : (state.error != null
              ? l10n.unknown
              : l10n.hubCountTools(state.totalCount));

    return GlassCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Icon(Icons.extension_outlined, size: 18, color: AppColors.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  l10n.toolOverviewTitle,
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    color: isDark ? Colors.white : Colors.black87,
                  ),
                ),
              ),
              Text(
                countText,
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: AppColors.primary,
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            state.error != null
                ? l10n.toolOverviewLoadFailed
                : l10n.toolOverviewVisible(state.visibleCount),
            style: TextStyle(fontSize: 12, color: muted),
          ),
          if (state.actionError != null) ...[
            const SizedBox(height: 6),
            Text(
              state.actionError!,
              style: TextStyle(fontSize: 12, color: Colors.redAccent),
            ),
          ],
          const SizedBox(height: 10),
          _Divider(muted: muted),
          const SizedBox(height: 8),
          // ⚠️ **内置浏览器工具那一族** —— 与 MCP 的工具**并排**在
          // 同一张清单上（它们本来就是同一族）。
          _BuiltinRow(
            names: state.builtinTools.map((t) => t.bareName).toList(),
            label: l10n.toolOverviewBuiltin,
            muted: muted,
          ),
          const SizedBox(height: 6),
          // ⚠️ **MCP 逐台开关** —— 端脑 admin 面（真接口，不是本地布尔）。
          //
          // ⚠️⚠️ **清单读不到 ⇒ 那台带几个工具是「未知」，不是「0 个」**
          // ⇒ ⇒ 端脑没起来／钥匙不对时，显示「0 个工具」就是把「没读到」
          // ⇒ ⇒ 说成「没有」⇒ ⇒ **失败长得像成功** ⇒ ⇒ 那一格给 null。
          for (final server in state.servers)
            _McpServerRow(
              server: server,
              toolCount:
                  state.error == null ? state.toolCountOf(server.name) : null,
              busy: state.busyServerIds.contains(server.id),
              muted: muted,
              onToggle: (v) => ref
                  .read(toolCatalogProvider.notifier)
                  .toggleServer(server.id, v),
            ),
          if (state.servers.isEmpty && state.serversError == null)
            Text(
              l10n.toolOverviewEmpty,
              style: TextStyle(fontSize: 12, color: muted),
            ),
          if (state.serversError != null)
            Text(
              state.serversError!,
              style: TextStyle(fontSize: 12, color: Colors.redAccent),
            ),
        ],
      ),
    );
  }
}

class _Divider extends StatelessWidget {
  final Color muted;
  const _Divider({required this.muted});

  @override
  Widget build(BuildContext context) =>
      Divider(height: 1, color: muted.withValues(alpha: 0.18));
}

/// 内置浏览器工具那一族 —— 列出裸名（`web_fetch`／`web_read`…）。
class _BuiltinRow extends StatelessWidget {
  final List<String> names;
  final String label;
  final Color muted;

  const _BuiltinRow({
    required this.names,
    required this.label,
    required this.muted,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 96,
          child: Text(label, style: TextStyle(fontSize: 12, color: muted)),
        ),
        Expanded(
          child: Text(
            names.isEmpty ? '—' : names.join(' · '),
            style: TextStyle(fontSize: 12, color: muted),
          ),
        ),
      ],
    );
  }
}

/// 一台 MCP 服务器 —— 名字 ＋ 它带几个工具 ＋ **开关**。
class _McpServerRow extends StatelessWidget {
  final McpServerEntry server;

  /// 那台带几个工具 —— **null ＝ 读不到**（不许显示成 0）。
  final int? toolCount;
  final bool busy;
  final Color muted;
  final ValueChanged<bool> onToggle;

  const _McpServerRow({
    required this.server,
    required this.toolCount,
    required this.busy,
    required this.muted,
    required this.onToggle,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        children: [
          SizedBox(
            width: 96,
            child: Text(
              l10n.mcp,
              style: TextStyle(fontSize: 12, color: muted),
            ),
          ),
          Expanded(
            child: Text(
              server.name.isEmpty ? '—' : server.name,
              style: const TextStyle(fontSize: 13),
              overflow: TextOverflow.ellipsis,
            ),
          ),
          Text(
            toolCount == null ? '—' : l10n.hubCountTools(toolCount!),
            style: TextStyle(fontSize: 12, color: muted),
          ),
          Switch(
            value: server.running,
            onChanged: busy ? null : onToggle,
          ),
        ],
      ),
    );
  }
}
