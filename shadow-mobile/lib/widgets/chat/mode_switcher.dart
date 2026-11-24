import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/chat_provider.dart';
import '../../providers/conversation_mode_provider.dart';
import '../../theme/app_colors.dart';

/// **电话图标** —— 语音的**唯一入口**（2026-11-23 用户逐字：「语音对话和上面
/// 的电话图标只保留电话图标」）。
///
/// ⚠️ **形态切换条上「语音对话」那一格下线了** ⇒ ⇒ 语音只剩这一枚钮 ⇒ ⇒
/// 它现在**兼**两件事：
/// - **开长对话**（把输入框换成那一条长对话条 ⇒ ⇒ **对话内容留在原处**）；
/// - **关长对话**（换回打字输入框）。
///
/// ⇒ ⇒ 换的是**输入区**，不是**页面** ⇒ ⇒ 消息流**不重建**、**不清空** ⇒ ⇒
/// agent 点名的那些面（图片／图表／a2ui）继续长在它们被点名的那句话下面。
class ModeSwitcher extends ConsumerWidget {
  const ModeSwitcher({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final convNotifier = ref.read(conversationModeProvider.notifier);
    final chatNotifier = ref.read(chatProvider.notifier);
    // ⚠️ **态要从 state 里 watch** ⇒ ⇒ 长对话开着／关着时这一格**自己会重建**
    // ⇒ ⇒ 「开着」与「关着」不许长一个样（失败长得像成功那一族）。
    final on = ref.watch(
      conversationModeProvider.select(
        (s) => s.mode == ConversationMode.conversation,
      ),
    );

    return IconButton(
      icon: on
          ? Container(
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(
                color: Theme.of(
                  context,
                ).colorScheme.primary.withValues(alpha: 0.16),
                shape: BoxShape.circle,
              ),
              child: Icon(Icons.phone, color: AppColors.primary, size: 20),
            )
          : Icon(Icons.phone, color: AppColors.primary),
      onPressed: () {
        if (on) {
          // ⚠️ **退出长对话** ⇒ ⇒ 换回打字输入框 ⇒ ⇒ 对话内容**留在原处**
          // ⇒ ⇒ 那一轮要是还在飞，它**照样跑完**（回复照样落进消息流）。
          convNotifier.startMessageMode();
          return;
        }
        // ⚠️ **进长对话** —— 问候那一句**照旧**（它是这一枚钮的既有行为，
        // 不在这一刀的口径反转范围里）。
        chatNotifier.sendGreeting();
        convNotifier.startConversationMode();
      },
      // ⚠️ **tooltip 走 l10n** —— 以前这里是硬编码的 'Voice Mode' ⇒ ⇒
      // 英文界面下那一句也是英文以外的东西 ⇒ ⇒ 现在两段都对得上。
      tooltip: on ? l10n.longConversationEnd : l10n.longConversation,
    );
  }
}