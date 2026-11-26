/// 「一轮对话的控制面」—— **等待回复期间**用户能做的事，全在这一份里。
///
/// ## 它解决什么
///
/// 端上原本只有两个状态：「空闲」与「在飞」⇒ ⇒ 在飞的时候：
///
/// · 移动端长按消息的「撤销」**第一行就是 `if (state.isLoading) return;`**
///   ⇒ ⇒ 点了**什么都不会发生**（写死的空操作）；
/// · **没有**可中止那一轮的按钮 ⇒ ⇒ 想停只能杀进程；
/// · **整个输入条被禁掉**（`enabled: canChat && !isLoading`）⇒ ⇒ 等待期
///   连打字都不行 ⇒ ⇒ 发下一条更是没门。
///
/// ⇒ ⇒ 这一份把「一轮的生命周期」收成**可判据的纯状态机**：
/// `idle → running → cancelling → idle`，外加一条**有序队列**。
///
/// ## 两种发送模式（用户可以选）
///
/// | 模式 | 等待期再发一条 | 语义 |
/// |---|---|---|
/// | `queue`（**默认**） | 进队列，等这一轮跑完自动发 | 不丢消息；误触不会掐掉正在跑的推理 |
/// | `interrupt` | 先取消当前轮，再立刻发这一条 | 插话；被取消的那一轮**仍然进模型上下文**（端脑落了库）⇒ ⇒ 模型接得上上一句 |
///
/// ⚠️ **默认是 `queue`** —— 安全默认：用户**按了发送就该有反应**，而
/// 「打断」会掐掉正在跑的推理 ⇒ ⇒ 那是**要显式选的**动作。
///
/// ## 队列里那条「立即发送」＝ 推入打断
///
/// 队列项带一个「立即发送」⇒ ⇒ 点了就**取消当前轮**并**先发它**
/// ⇒ ⇒ 队列里其余的**保持原顺序**（不因为插队而乱序）。
///
/// ## 「停止」之后队列怎么办
///
/// **自动发队首**（用户 2026-11-26 裁定）—— 「停止」＝ 这一轮结束 ⇒ ⇒
/// 轮到队列了 ⇒ ⇒ 队首立刻发。与「排队＝等前一轮结束就发」的定义自洽。
///
/// ⚠️ **打断是另一条路**：打断＝取消当前轮 ＋ **立刻发那条新的** ⇒ ⇒
/// 队列**不**在这一刻自动发（新的那条优先）⇒ ⇒ 队列等新那条跑完再发。
///
/// ## 为什么是**纯函数**
///
/// 桌面端有一份**逐字同口径**的 TS 版
/// （`shadow-desktop/src/lib/chatTurnControl.ts`）⇒ ⇒ 两端判据跑**同一条
/// 规则** ⇒ ⇒ 两端不许各说各话。
library;

/// **用户选的发送模式**。
enum ChatSendMode {
  /// 排队：等这一轮跑完再发（**默认** —— 误触不会掐掉正在跑的推理）。
  queue,

  /// 打断：先取消当前轮，再立刻发这一条。
  interrupt,
}

/// **一轮对话走到哪一步了**。
enum ChatTurnPhase {
  /// 没有轮次在飞。
  idle,

  /// 有一轮在飞（等回复）。
  running,

  /// **正在取消**那一轮（等端脑收口并落库）⇒ ⇒ 界面要显示「正在取消…」。
  cancelling,
}

/// **排队中的一条消息**（用户按了发送、但还没发出去的那一句）。
class QueuedChatMessage {
  /// 这一条自己的 id（界面上标「排队中」与「立即发送」要用）。
  final String id;

  /// 用户按发送时打的那句话。
  final String text;

  /// 这一轮的内容（文本 ＋ 内联附件）—— 与真正发出去的那份**同形**。
  final List<Map<String, dynamic>> content;

  const QueuedChatMessage({
    required this.id,
    required this.text,
    required this.content,
  });
}

/// **一轮对话的控制面状态**。
class ChatTurnState {
  /// 用户选的发送模式（默认 [ChatSendMode.queue]）。
  final ChatSendMode mode;

  /// 这一轮走到哪一步了。
  final ChatTurnPhase phase;

  /// **排队中**的消息（有序）⇒ ⇒ 队首先发。
  final List<QueuedChatMessage> queue;

  /// 正在跑的那一轮的 id（`null`＝没有轮次在飞）。
  final String? activeId;

  const ChatTurnState({
    required this.mode,
    required this.phase,
    required this.queue,
    required this.activeId,
  });

  /// **默认状态**：空闲 ＋ 排队模式 ＋ 队列空。
  factory ChatTurnState.initial() => const ChatTurnState(
    mode: ChatSendMode.queue,
    phase: ChatTurnPhase.idle,
    queue: <QueuedChatMessage>[],
    activeId: null,
  );
}

/// **用户按了发送 ⇒ ⇒ 该走哪条路**？
sealed class SendEffect {
  const SendEffect();
}

/// 直接开跑。
class StartEffect extends SendEffect {
  /// 要发出去的那一条。
  final QueuedChatMessage message;

  const StartEffect(this.message);
}

/// 进队列（界面出现「排队中」）。
class EnqueueEffect extends SendEffect {
  const EnqueueEffect();
}

/// 先取消当前轮，再发这一条。
class CancelThenStartEffect extends SendEffect {
  /// 要发出去的那一条。
  final QueuedChatMessage message;

  const CancelThenStartEffect(this.message);
}

/// **判定「按发送」的结果**。
class SendDecision {
  /// 判定之后的状态。
  final ChatTurnState state;

  /// 界面要照着做的动作。
  final SendEffect effect;

  const SendDecision(this.state, this.effect);
}

/// 判定「按发送」到底该做什么（**纯函数** ⇒ 可判据）。
///
/// - 空闲 ⇒ ⇒ 直接发；
/// - 在飞 ＋ `queue` ⇒ ⇒ **进队列**（界面出现「排队中」）；
/// - 在飞 ＋ `interrupt` ⇒ ⇒ **取消当前轮，然后立刻发这一条**。
SendDecision decideSend(ChatTurnState state, QueuedChatMessage message) {
  if (state.phase == ChatTurnPhase.idle) {
    return SendDecision(
      ChatTurnState(
        mode: state.mode,
        phase: ChatTurnPhase.running,
        queue: state.queue,
        activeId: message.id,
      ),
      StartEffect(message),
    );
  }
  if (state.mode == ChatSendMode.interrupt) {
    // ⚠️ **打断不改队列** ⇒ ⇒ 队列里其余的保持原顺序（不因为插队而乱序）。
    return SendDecision(
      ChatTurnState(
        mode: state.mode,
        phase: ChatTurnPhase.cancelling,
        queue: state.queue,
        activeId: state.activeId,
      ),
      CancelThenStartEffect(message),
    );
  }
  return SendDecision(
    ChatTurnState(
      mode: state.mode,
      phase: state.phase,
      queue: <QueuedChatMessage>[...state.queue, message],
      activeId: state.activeId,
    ),
    EnqueueEffect(),
  );
}

/// **队列里那条「立即发送」⇒ ⇒ 推入打断**（取消当前轮 → 先发它）。
///
/// ⚠️ **队列里其余的保持原顺序** ⇒ ⇒ 插队不许把队列打乱。
sealed class PromoteEffect {
  const PromoteEffect();
}

/// 直接发它（没有轮次在飞）。
class PromoteStartEffect extends PromoteEffect {
  /// 要发出去的那一条。
  final QueuedChatMessage message;

  const PromoteStartEffect(this.message);
}

/// 先取消当前轮，再发它。
class PromoteCancelThenStartEffect extends PromoteEffect {
  /// 要发出去的那一条。
  final QueuedChatMessage message;

  const PromoteCancelThenStartEffect(this.message);
}

/// **队列里没有这一条** ⇒ ⇒ 什么都不做（**不许编一条出来**）。
class PromoteNotFoundEffect extends PromoteEffect {
  const PromoteNotFoundEffect();
}

/// **判定「立即发送」的结果**。
class PromoteDecision {
  /// 判定之后的状态。
  final ChatTurnState state;

  /// 界面要照着做的动作。
  final PromoteEffect effect;

  const PromoteDecision(this.state, this.effect);
}

/// 判定「立即发送」到底该做什么（**纯函数** ⇒ 可判据）。
PromoteDecision decidePromote(ChatTurnState state, String queueId) {
  // ⚠️ **不用 `firstOrNull`** ⇒ ⇒ 那是 `package:collection` 的扩展
  // ⇒ ⇒ 这一份**不许**为一个空判据拖进一个新依赖。
  QueuedChatMessage? target;
  for (final QueuedChatMessage q in state.queue) {
    if (q.id == queueId) {
      target = q;
      break;
    }
  }
  // ⚠️ **找不到就是找不到** ⇒ ⇒ 不许编一条出来（那会让用户以为在发别的）。
  if (target == null) {
    return PromoteDecision(state, const PromoteNotFoundEffect());
  }
  final List<QueuedChatMessage> rest = state.queue
      .where((QueuedChatMessage q) => q.id != queueId)
      .toList(growable: false);
  if (state.phase == ChatTurnPhase.idle) {
    return PromoteDecision(
      ChatTurnState(
        mode: state.mode,
        phase: ChatTurnPhase.running,
        queue: rest,
        activeId: target.id,
      ),
      PromoteStartEffect(target),
    );
  }
  return PromoteDecision(
    ChatTurnState(
      mode: state.mode,
      phase: ChatTurnPhase.cancelling,
      queue: rest,
      activeId: state.activeId,
    ),
    PromoteCancelThenStartEffect(target),
  );
}

/// **队列里那条「移除」⇒ ⇒ 从队列里删掉**。
///
/// ⚠️ **不碰正在跑的那一轮** ⇒ ⇒ 「移除」只管队列。
ChatTurnState removeQueued(ChatTurnState state, String queueId) {
  return ChatTurnState(
    mode: state.mode,
    phase: state.phase,
    queue: state.queue
        .where((QueuedChatMessage q) => q.id != queueId)
        .toList(growable: false),
    activeId: state.activeId,
  );
}

/// 用户按了「停止」⇒ ⇒ **进入「正在取消」**（界面显示「正在取消…」）。
///
/// ⚠️ **为什么要有这一格**：取消要**等端脑收口并落库**（不然「打断」之后
/// 模型看不见上一问）⇒ ⇒ 那几百毫秒里界面必须**有话说** ⇒ ⇒ 否则看起来
/// 像「按了没反应」。
ChatTurnState beginCancel(ChatTurnState state) {
  if (state.phase == ChatTurnPhase.idle) return state;
  return ChatTurnState(
    mode: state.mode,
    phase: ChatTurnPhase.cancelling,
    queue: state.queue,
    activeId: state.activeId,
  );
}

/// **这一轮收口了**（跑完 / 被停止 / 出错）⇒ ⇒ **轮到谁**？
class TurnFinish {
  /// 收口之后的状态。
  final ChatTurnState state;

  /// 下一条要发的（队列里轮到的）—— `null`＝没得发了。
  final QueuedChatMessage? next;

  const TurnFinish(this.state, this.next);
}

/// 收口那一轮并算出下一条（**纯函数** ⇒ 可判据）。
///
/// ⚠️ **自动发队首**（用户 2026-11-26 裁定）——「停止」＝ 这一轮结束
/// ⇒ ⇒ 轮到队列了 ⇒ ⇒ 队首立刻发。
TurnFinish finishTurn(ChatTurnState state) {
  if (state.queue.isEmpty) {
    return TurnFinish(
      ChatTurnState(
        mode: state.mode,
        phase: ChatTurnPhase.idle,
        queue: state.queue,
        activeId: null,
      ),
      null,
    );
  }
  final QueuedChatMessage next = state.queue.first;
  return TurnFinish(
    ChatTurnState(
      mode: state.mode,
      phase: ChatTurnPhase.running,
      queue: state.queue.sublist(1),
      activeId: next.id,
    ),
    next,
  );
}

/// **关掉**当前那一轮，**但不自动发队首**。
///
/// ⚠️ **为什么要有这一格**：**打断**是「取消当前轮 ＋ 立刻发那条新的」⇒ ⇒
/// 这一轮收口时**不该**顺手把队首也发出去 ⇒ ⇒ 否则用户那条新的**排在队首
/// 后面**⇒ ⇒ 「打断」变成了「插队到队尾」⇒ ⇒ 看起来像没生效。
///
/// ⇒ ⇒ 队列**保持原顺序**（新那条跑完之后，队首再上）。
ChatTurnState closeTurn(ChatTurnState state) {
  return ChatTurnState(
    mode: state.mode,
    phase: ChatTurnPhase.idle,
    queue: state.queue,
    activeId: null,
  );
}

/// 切发送模式。
ChatTurnState setSendMode(ChatTurnState state, ChatSendMode mode) {
  return ChatTurnState(
    mode: mode,
    phase: state.phase,
    queue: state.queue,
    activeId: state.activeId,
  );
}

/// 有没有轮次在飞（**界面判「正在回复」的唯一口径**）。
bool isTurnBusy(ChatTurnState state) => state.phase != ChatTurnPhase.idle;
