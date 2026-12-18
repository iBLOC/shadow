import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../l10n/current_l10n.dart';
import '../../providers/chat_provider.dart';
import '../../providers/conversation_mode_provider.dart';

/// **退出陪伴模式** —— **一份实现**（两条入口共用它）。
///
/// ⚠️ **为什么要有这一份**（2026-12-19 这一刀）—— 退出陪伴有**两条**入口：
/// ❶ 陪伴条上那枚**键盘**钮（`LongConversationBar._onExit`）；
/// ❷ 右上角那枚**头像**（`CompanionModeEntry`）。
/// ⇒ ⇒ 以前**各写各的** ⇒ ⇒ 一边 await 一边**不** await ⇒ ⇒ 失败那一声
/// ⇒ ⇒ 谁也没接住 ⇒ ⇒ 用户**什么都看不到** ⇒ ⇒ 失败长得像成功那一族。
///
/// ⚠️ **这一份保证三件事**：
/// ❶ **一定翻回打字态** —— 不许把人**卡在陪伴模式**里（点了退出没反应、
///    零提示）；
/// ❷ **失败说真话** —— 失败**递到聊天那条的红横幅**上（陪伴条已经拆了 ⇒ ⇒
///    那一格已经没人看了 ⇒ ⇒ 写那儿＝没写 ⇒ ⇒ 又变成静默）；
/// ❸ **异常不外泄** —— 不许变成 unhandled async error（用户看不见堆栈，
///    也读不到「出了什么事」）。
Future<void> exitCompanionMode(WidgetRef ref) async {
  final notifier = ref.read(conversationModeProvider.notifier);
  final bool clean;
  try {
    clean = await notifier.startMessageMode();
  } catch (e) {
    // ⚠️ **兜底** —— `startMessageMode` 自己已经兜住了 ⇒ ⇒ 走到
    // ⇒ ⇒ 这里说明有**没兜住**的路径 ⇒ ⇒ 不许把异常甩出去（用户看不见）
    // ⇒ ⇒ 也不许静默 ⇒ ⇒ 写进横幅说真话。
    ref
        .read(chatProvider.notifier)
        .reportFailure(currentL10n().companionModeExitFailed(e.toString()));
    return;
  }
  if (clean) return;
  // ⚠️ **失败已经写在** `conversationModeProvider.errorMessage` **里**
  // ⇒ ⇒ 把它**递到聊天那条的横幅**上 ⇒ ⇒ 横幅**留着**（能手动关）。
  final reason = ref.read(conversationModeProvider).errorMessage;
  if (reason == null) return;
  ref.read(chatProvider.notifier).reportFailure(reason);
}
