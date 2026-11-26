import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/chat_turn_control.dart';

/// 「一轮对话的控制面」的判据 —— **逐条钉住那族语义**。
///
/// ⚠️ **与桌面端同口径**：桌面端有一份**逐字同形**的 TS 版
/// （`shadow-desktop/src/lib/__tests__/chatTurnControl.test.ts`）⇒ ⇒
/// 两端跑**同一条规则** ⇒ ⇒ 两端不许各说各话。
///
/// ⚠️ **为什么这些判据住在纯函数里而不是 widget 里**：这一族语义
/// （排队 / 打断 / 推入打断 / 停止后自动发队首）是**产品口径**⇒ ⇒
/// 它必须在**可判据**的地方 ⇒ ⇒ 界面只负责画。
void main() {
  QueuedChatMessage msg(String id, String text) => QueuedChatMessage(
    id: id,
    text: text,
    content: <Map<String, dynamic>>[
      <String, dynamic>{'type': 'text', 'text': text},
    ],
  );

  ChatTurnState running(ChatTurnState state, {String activeId = 'turn-1'}) =>
      ChatTurnState(
        mode: state.mode,
        phase: ChatTurnPhase.running,
        queue: state.queue,
        activeId: activeId,
      );

  group('一轮对话的控制面', () {
    test('默认是「空闲 ＋ 排队模式 ＋ 队列空」', () {
      final ChatTurnState s = ChatTurnState.initial();
      expect(s.mode, ChatSendMode.queue);
      expect(s.phase, ChatTurnPhase.idle);
      expect(s.queue, isEmpty);
      expect(isTurnBusy(s), isFalse);
    });

    test('空闲时按发送 ⇒ ⇒ 直接开跑（不排队）', () {
      final SendDecision d = decideSend(
        ChatTurnState.initial(),
        msg('m1', '你好'),
      );
      expect(d.effect, isA<StartEffect>());
      expect(d.state.phase, ChatTurnPhase.running);
      expect(d.state.activeId, 'm1');
      expect(d.state.queue, isEmpty);
    });

    test('⚠️ 在飞 ＋ 排队模式 ⇒ ⇒ 进队列（**不是**静默丢掉）', () {
      final SendDecision d = decideSend(
        running(ChatTurnState.initial()),
        msg('m2', '排队的那句'),
      );
      expect(d.effect, isA<EnqueueEffect>());
      expect(d.state.queue.map((QueuedChatMessage q) => q.id), <String>['m2']);
      // ⚠️ 队列模式**不许**动正在跑的那一轮。
      expect(d.state.phase, ChatTurnPhase.running);
      expect(d.state.activeId, 'turn-1');
    });

    test('⚠️ 在飞 ＋ 打断模式 ⇒ ⇒ 先取消当前轮，再发这一条（**队列不动**）', () {
      ChatTurnState s = running(ChatTurnState.initial());
      s = decideSend(s, msg('m2', '排队的')).state; // 先排一条
      s = setSendMode(s, ChatSendMode.interrupt);
      final SendDecision d = decideSend(s, msg('m3', '插话的那句'));
      expect(d.effect, isA<CancelThenStartEffect>());
      expect(d.state.phase, ChatTurnPhase.cancelling);
      // ⚠️ **队列里其余的保持原顺序**（插队不许把队列打乱）。
      expect(d.state.queue.map((QueuedChatMessage q) => q.id), <String>['m2']);
    });

    test('这一轮跑完 ⇒ ⇒ 自动发队首（用户 2026-11-26 裁定）', () {
      ChatTurnState s = running(ChatTurnState.initial());
      s = decideSend(s, msg('m2', '第一条排队')).state;
      s = decideSend(s, msg('m3', '第二条排队')).state;
      expect(s.queue.map((QueuedChatMessage q) => q.id), <String>['m2', 'm3']);

      final TurnFinish f = finishTurn(s);
      expect(f.next?.id, 'm2');
      expect(f.state.queue.map((QueuedChatMessage q) => q.id), <String>['m3']);
      expect(f.state.phase, ChatTurnPhase.running);
    });

    test('⚠️ 「停止」之后 ⇒ ⇒ 队列照样自动发队首', () {
      ChatTurnState s = running(ChatTurnState.initial());
      s = decideSend(s, msg('m2', '排队的那句')).state;
      // 用户按停止 ⇒ ⇒ 进入「正在取消」。
      s = beginCancel(s);
      expect(s.phase, ChatTurnPhase.cancelling);
      // 取消完成 ⇒ ⇒ 那一轮收口 ⇒ ⇒ 轮到队列。
      final TurnFinish f = finishTurn(s);
      expect(f.next?.id, 'm2');
      expect(f.state.phase, ChatTurnPhase.running);
    });

    test('队列里那条「立即发送」⇒ ⇒ 推入打断（取消当前轮 → 先发它）', () {
      ChatTurnState s = running(ChatTurnState.initial());
      s = decideSend(s, msg('m2', '要插队的那条')).state;
      s = decideSend(s, msg('m3', '排在那条后面')).state;

      final PromoteDecision d = decidePromote(s, 'm2');
      expect(d.effect, isA<PromoteCancelThenStartEffect>());
      expect(d.state.phase, ChatTurnPhase.cancelling);
      // ⚠️ **被插队的那条被摘出来了，其余的保持原顺序**。
      expect(d.state.queue.map((QueuedChatMessage q) => q.id), <String>['m3']);
      final PromoteCancelThenStartEffect e =
          d.effect as PromoteCancelThenStartEffect;
      expect(e.message.id, 'm2');
    });

    test('⚠️ 空闲时「立即发送」⇒ ⇒ 直接发（不用取消任何东西）', () {
      // ⚠️ **这一格是防御性的**：正常流程里「队列非空」时**一定**有一轮在飞
      // （收口时队首立刻被摘走并开跑）⇒ ⇒ 但「没有在飞、却还有排队」这一格
      // **不能没有出路** ⇒ ⇒ 点了「立即发送」就该发出去。
      final ChatTurnState s = ChatTurnState(
        mode: ChatSendMode.queue,
        phase: ChatTurnPhase.idle,
        queue: <QueuedChatMessage>[msg('m2', '排队的')],
        activeId: null,
      );
      final PromoteDecision d = decidePromote(s, 'm2');
      expect(d.effect, isA<PromoteStartEffect>());
      expect(d.state.queue, isEmpty);
    });

    test('⚠️ 队列里没有这一条 ⇒ ⇒ 什么都不做（**不许编一条出来**）', () {
      final PromoteDecision d = decidePromote(
        running(ChatTurnState.initial()),
        '不存在的',
      );
      expect(d.effect, isA<PromoteNotFoundEffect>());
    });

    test('「移除」只管队列 ⇒ ⇒ 不碰正在跑的那一轮', () {
      ChatTurnState s = running(ChatTurnState.initial());
      s = decideSend(s, msg('m2', '排队的那条')).state;
      final ChatTurnState after = removeQueued(s, 'm2');
      expect(after.queue, isEmpty);
      expect(after.phase, ChatTurnPhase.running);
      expect(after.activeId, 'turn-1');
    });

    test('⚠️ 空闲时按「停止」⇒ ⇒ 不许凭空进入「正在取消」', () {
      final ChatTurnState s = ChatTurnState.initial();
      expect(beginCancel(s).phase, ChatTurnPhase.idle);
    });

    test('队列空了 ⇒ ⇒ 收口之后回到空闲（**指示灯不许一直亮着**）', () {
      final TurnFinish f = finishTurn(running(ChatTurnState.initial()));
      expect(f.next, isNull);
      expect(f.state.phase, ChatTurnPhase.idle);
      expect(f.state.activeId, isNull);
      expect(isTurnBusy(f.state), isFalse);
    });

    test('⚠️ 打断收口 ⇒ ⇒ **不自动发队首**（新的那条优先，队列保持原顺序）', () {
      ChatTurnState s = running(ChatTurnState.initial());
      s = decideSend(s, msg('m2', '排队的')).state;
      s = decideSend(s, msg('m3', '排在那条后面')).state;

      final ChatTurnState closed = closeTurn(s);
      expect(closed.phase, ChatTurnPhase.idle);
      expect(closed.activeId, isNull);
      expect(closed.queue.map((QueuedChatMessage q) => q.id), <String>['m2', 'm3']);
    });
  });
}
