/// OpenUI Lang 的**组件渲染层** —— 我们那两个业务组件的 Flutter 画法。
///
/// ⚠️ **与 A2UI 那一份同形**（同一个业务组件的两条协议 ⇒ ⇒ 同一张卡在两条面上
/// 必须长得一样）⇒ ⇒ 字段名、状态词表、优先级词表逐字对着 A2UI 那份
/// （词表住在 `openui_catalog.g.dart`，由 `fixtures/openui/catalog.json`
/// 投影而来 ⇒ ⇒ 跨端一份真相）。
///
/// ⚠️ **协议层给我们的是「引擎」不是「组件」** —— `open_intelligent_ui_core`
/// 的 `OpenUiView` 负责解析后的树怎么走、事件怎么路由；**画成什么样是我们
/// 的事** ⇒ ⇒ 这两个 builder 就是我们的那一份。
library;

import 'package:flutter/material.dart';
import 'package:open_intelligent_ui_core/open_intelligent_ui_core.dart';

import '../../theme/app_tokens.g.dart';

/// 从 props 里读一个字符串（**读不到就是读不到** ⇒ 不许编）。
String? _stringProp(OpenUiNode node, String name) {
  final value = node.props[name];
  if (value is String) return value;
  return null;
}

/// `TaskCard` —— 任务看板上的那张卡。
///
/// ⚠️ **status / priority 是协议值** —— 原样显示、不翻译
/// （A2UI 那份也是原样显示 ⇒ 两端对同一个任务的说法必须一致）。
Widget buildOpenUiTaskCard(BuildContext context, OpenUiNode node) {
  final scheme = Theme.of(context).colorScheme;
  final status = _stringProp(node, 'status') ?? 'pending';
  final priority = _stringProp(node, 'priority') ?? 'medium';
  final description = _stringProp(node, 'description');
  final title = _stringProp(node, 'title') ?? '';

  // ⚠️ **不认识的值不许当成「没事」** —— 落灰（看不懂），不落绿
  // （看起来健康）⇒ ⇒ 失败不许长得像成功。
  final (statusColor, statusIcon) = switch (status) {
    'in_progress' => (scheme.primary, Icons.play_circle_outline),
    'completed' => (AppTokens.statusSuccess, Icons.check_circle_outline),
    'cancelled' => (scheme.outline, Icons.cancel_outlined),
    'overdue' => (AppTokens.statusError, Icons.error_outline),
    _ => (scheme.outline, Icons.circle_outlined),
  };
  final priorityColor = switch (priority) {
    'high' => AppTokens.statusError,
    'medium' => AppTokens.statusWarning,
    _ => AppTokens.statusSuccess,
  };

  return Card(
    margin: const EdgeInsets.symmetric(vertical: AppTokens.spaceXs),
    child: Padding(
      padding: const EdgeInsets.all(AppTokens.spaceLg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(statusIcon, color: statusColor, size: 20),
              const SizedBox(width: AppTokens.spaceSm),
              Expanded(
                child: Text(
                  title,
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: AppTokens.fontSizeSm,
                    color: scheme.onSurface,
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppTokens.spaceSm,
                  vertical: AppTokens.spaceNone + 2,
                ),
                decoration: BoxDecoration(
                  color: priorityColor.withValues(alpha: 0.2),
                  borderRadius: BorderRadius.circular(AppTokens.radiusXs),
                ),
                child: Text(
                  priority.toUpperCase(),
                  style: TextStyle(
                    fontSize: AppTokens.fontSizeXs,
                    color: priorityColor,
                  ),
                ),
              ),
            ],
          ),
          if (description != null && description.isNotEmpty) ...<Widget>[
            const SizedBox(height: AppTokens.spaceSm),
            Text(
              description,
              style: TextStyle(
                color: scheme.onSurfaceVariant,
                fontSize: AppTokens.fontSizeSm,
              ),
            ),
          ],
        ],
      ),
    ),
  );
}

/// `AgentStatusIndicator` —— 叶区状态那一枚。
///
/// ⚠️ **缺 status 声明 ≠ 「就绪」** ⇒ 缺省落 `unknown`（灰），不落 `idle`
/// —— 「没说」和「没事」是两件事。
Widget buildOpenUiAgentStatusIndicator(BuildContext context, OpenUiNode node) {
  final scheme = Theme.of(context).colorScheme;
  final status = _stringProp(node, 'status') ?? 'unknown';
  final message = _stringProp(node, 'message');
  final agentName = _stringProp(node, 'agentName') ?? '';

  final (statusColor, statusIcon) = switch (status) {
    'idle' => (AppTokens.statusSuccess, Icons.circle),
    'thinking' => (AppTokens.statusWarning, Icons.psychology),
    'executing' => (scheme.primary, Icons.play_arrow),
    'error' => (AppTokens.statusError, Icons.error_outline),
    // ⚠️ **「我们不知道」不是「没事」** —— 大脑从没探活过的叶区就是这一档
    // ⇒ 灰 ＋ 问号，不是绿灯。
    _ => (scheme.outline, Icons.help_outline),
  };

  return Container(
    margin: const EdgeInsets.symmetric(vertical: AppTokens.spaceXs),
    padding: const EdgeInsets.symmetric(
      horizontal: AppTokens.spaceMd,
      vertical: AppTokens.spaceSm,
    ),
    decoration: BoxDecoration(
      color: statusColor.withValues(alpha: 0.1),
      // ⚠️ **不许用 pill 半径** —— 这一格**会换行**（message 常常是好几行）
      // ⇒ ⇒ `radiusPill`（9999）会被 Flutter **按比例缩**到短边的一半
      // ⇒ ⇒ 边框于是变成一个大椭圆 ⇒ ⇒ **边线横穿正文**（真机实测：
      // ⇒ ⇒ 手机上一条 OpenUI 回复整块看着是坏的，文字从椭圆里探出去）。
      // ⇒ ⇒ 这一格是**多行块** ⇒ ⇒ 用普通圆角（与 `TaskCard` 同一档）。
      borderRadius: BorderRadius.circular(AppTokens.radiusMd),
      border: Border.all(color: statusColor.withValues(alpha: 0.3)),
    ),
    // ⚠️ **名字与正文分两行** —— 以前它们**并排**（`Row` ＋ 两个 `Flexible`）
    // ⇒ ⇒ 正文长 ⇒ ⇒ 那一行被撑得极高 ⇒ ⇒ 名字被顶到中间、并且
    // ⇒ ⇒ 正文**横向溢出**盒子 ⇒ ⇒ 边框与正文交叠。
    // ⇒ ⇒ 现在：名字是**上面那一枚芯片**，正文是**它下面的一段**。
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Row(
          children: <Widget>[
            Icon(statusIcon, color: statusColor, size: 16),
            const SizedBox(width: AppTokens.spaceSm),
            Expanded(
              child: Text(
                agentName,
                style: TextStyle(
                  fontWeight: FontWeight.w500,
                  color: statusColor,
                  fontSize: AppTokens.fontSizeSm,
                ),
              ),
            ),
          ],
        ),
        if (message != null && message.isNotEmpty) ...<Widget>[
          const SizedBox(height: AppTokens.spaceXs),
          Text(
            '- $message',
            style: TextStyle(
              fontSize: AppTokens.fontSizeXs,
              color: scheme.onSurfaceVariant,
            ),
          ),
        ],
      ],
    ),
  );
}

/// 本仓两个业务组件的 builder 表（协议层按组件名查它）。
Map<String, OpenUiBuilder> openUiComponentBuilders() => <String, OpenUiBuilder>{
  'TaskCard': buildOpenUiTaskCard,
  'AgentStatusIndicator': buildOpenUiAgentStatusIndicator,
};
