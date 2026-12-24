import 'package:flutter/material.dart';

import '../services/encephalon/encephalon_client.dart';
import 'chat/markdown_text.dart';
import 'responsive.dart';
import 'visual_qa_clarification_chip.dart';

class ChatMessage {
  final String content;
  final MessageRole role;
  final ClarificationPayload? clarification;

  /// **头上那行标**（如「主动消息」）—— null ⇒ 不画。
  ///
  /// ⚠️ 为什么气泡自己带这一格：「主动消息」**不是**对用户那句话的回复
  /// ⇒ ⇒ 与普通助手回复长得一模一样 ⇒ ⇒ 用户会以为「影在回答我刚才那句」
  /// ⇒ ⇒ **界面在说假话** ⇒ ⇒ 它得有一个标。
  final String? label;

  ChatMessage._(this.content, this.role, {this.clarification, this.label});

  factory ChatMessage.user(String content) =>
      ChatMessage._(content, MessageRole.user);

  factory ChatMessage.assistant(String content) =>
      ChatMessage._(content, MessageRole.assistant);

  factory ChatMessage.system(String content) =>
      ChatMessage._(content, MessageRole.system);

  factory ChatMessage.assistantWithClarification(
    String content,
    ClarificationPayload clarification,
  ) => ChatMessage._(
    content,
    MessageRole.assistant,
    clarification: clarification,
  );

  /// **带标**的助手消息（「主动消息」那一族）。
  factory ChatMessage.assistantLabelled(String content, String label) =>
      ChatMessage._(content, MessageRole.assistant, label: label);
}

enum MessageRole { user, assistant, system }

class MessageBubble extends StatelessWidget {
  final ChatMessage message;
  final void Function(ClarificationCandidate candidate)? onClarificationPick;

  const MessageBubble({
    super.key,
    required this.message,
    this.onClarificationPick,
  });

  @override
  Widget build(BuildContext context) {
    final isUser = message.role == MessageRole.user;
    final isSystem = message.role == MessageRole.system;

    if (message.clarification != null && !isUser) {
      return Align(
        alignment: Alignment.centerLeft,
        child: ConstrainedBox(
          constraints: BoxConstraints(
            maxWidth: cappedBubbleWidth(context, fraction: 0.9, cap: 560),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (message.content.isNotEmpty)
                Container(
                  margin: const EdgeInsets.symmetric(vertical: 4),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Theme.of(context).colorScheme.surfaceContainerHighest
                        .withValues(alpha: 0.5),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    message.content,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.onSurface,
                    ),
                  ),
                ),
              VisualQaClarificationChip(
                clarification: message.clarification!,
                onPick: (c) => onClarificationPick?.call(c),
              ),
            ],
          ),
        ),
      );
    }

    return Align(
      alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 4),
        padding: const EdgeInsets.all(12),
        constraints: BoxConstraints(
          maxWidth: cappedBubbleWidth(context, fraction: 0.75, cap: 480),
        ),
        decoration: BoxDecoration(
          color: isUser
              ? Theme.of(context).colorScheme.primary
              : isSystem
              ? Theme.of(context).colorScheme.errorContainer
              // 助手回复是一张**卡片** ⇒ ⇒ 底色走主题里的「卡片」那一档
              // （比页面底色浮一档）。以前取的是 `surfaceContainerHighest`，
              // 而那个角色在主题里**没填** ⇒ ⇒ 兑成了页面底色 ⇒ ⇒ 卡片
              // 与页面没有区分，只剩一圈描边。
              : Theme.of(context).cardTheme.color ??
                    Theme.of(context).colorScheme.surface,
          borderRadius: BorderRadius.circular(12),
          // 助手回复是一张**卡片**（与桌面端同一条样式：border border-border
          // bg-card）—— 用户气泡实底主色、系统气泡错误底色，都不描边。
          border:
              isUser || isSystem
                  ? null
                  : Border.all(
                    color: Theme.of(context).colorScheme.outlineVariant,
                  ),
        ),
        // 用户原话照画（用户打的星号就是星号）；**助手与系统消息按
        // Markdown 画** —— 模型的回复是 Markdown 写的，裸 Text 会把
        // `**` 与 `#` 原样给用户看（2026-11-26 真机走查）。
        child: _body(context, isUser, isSystem),
      ),
    );
  }

  /// 气泡正文 —— **有标就先把那行标画在上面**。
  ///
  /// ⚠️ 「主动消息」那一族靠这一格与普通助手回复**分得开**（长得一样 ⇒ ⇒
  /// 用户以为那是「回我刚才那句」⇒ ⇒ 界面在说假话）。
  Widget _body(BuildContext context, bool isUser, bool isSystem) {
    final content = isUser
        ? Text(
            message.content,
            style: TextStyle(
              color: Theme.of(context).colorScheme.onPrimary,
            ),
          )
        : MarkdownText(
            message.content,
            color: isSystem
                ? Theme.of(context).colorScheme.onErrorContainer
                : Theme.of(context).colorScheme.onSurface,
          );
    final label = message.label;
    if (label == null || label.isEmpty) return content;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w500,
            color: Theme.of(context).colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 4),
        content,
      ],
    );
  }
}

/// 卡片下方那一行小字：时间（左）＋ token 读数徽章。
///
/// 纯展示件 —— 数字由调用方格式化；布局与桌面端 ConversationPage 的
/// meta 行同一条：时间 · 「N tokens · X.X tok/s」小徽章（bg-muted、
/// mono、10px）。两个字段都是 null ⇒ 什么都不画。
class MessageMetaRow extends StatelessWidget {
  final String? timeText;
  final String? statsText;

  const MessageMetaRow({super.key, this.timeText, this.statsText});

  @override
  Widget build(BuildContext context) {
    final time = timeText;
    final stats = statsText;
    if (time == null && stats == null) return const SizedBox.shrink();
    final secondary = Theme.of(context).colorScheme.onSurfaceVariant;
    return Padding(
      padding: const EdgeInsets.only(top: 2, left: 4, right: 4),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (time != null)
            Text(time, style: TextStyle(fontSize: 11, color: secondary)),
          if (time != null && stats != null) const SizedBox(width: 8),
          if (stats != null)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              decoration: BoxDecoration(
                color: Theme.of(
                  context,
                ).colorScheme.surfaceContainerHighest.withValues(alpha: 0.6),
                borderRadius: BorderRadius.circular(4),
              ),
              child: Text(
                stats,
                style: TextStyle(
                  fontSize: 10,
                  color: secondary,
                  fontFamily: 'monospace',
                ),
              ),
            ),
        ],
      ),
    );
  }
}
