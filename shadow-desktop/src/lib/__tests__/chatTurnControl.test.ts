/**
 * 「一轮对话的控制面」的判据 —— **逐条钉住那族语义**。
 *
 * ⚠️ **为什么这些判据住在 `lib/` 而不是页面里**：桌面端那一页**零判据
 * 覆盖**（一千多行，直接读 `telencephalonClient`）⇒ ⇒ 逻辑不抽出来
 * 就只能靠端到端碰运气 ⇒ ⇒ 这里把「等待回复期间用户能做什么」收成
 * **纯函数** ⇒ ⇒ 逐格可钉。
 *
 * ⚠️ **与移动端同口径**：移动端有一份**逐字同形**的 Dart 版
 * （`shadow-mobile/test/unit/chat_turn_control_test.dart`）⇒ ⇒
 * 两端跑**同一条规则** ⇒ ⇒ 两端不许各说各话。
 */

import { describe, expect, it } from 'vitest';
import {
  beginCancel,
  closeTurn,
  decidePromote,
  decideSend,
  finishTurn,
  initialChatTurnState,
  isTurnBusy,
  removeQueued,
  setSendMode,
  type ChatTurnState,
  type QueuedChatMessage,
} from '../chatTurnControl';

function msg(id: string, text: string): QueuedChatMessage {
  return { id, text, content: [{ type: 'text', text }] };
}

function running(state: ChatTurnState, activeId = 'turn-1'): ChatTurnState {
  return { ...state, phase: 'running', activeId };
}

describe('一轮对话的控制面', () => {
  it('默认是「空闲 ＋ 排队模式 ＋ 队列空」', () => {
    const s = initialChatTurnState();
    expect(s.mode).toBe('queue');
    expect(s.phase).toBe('idle');
    expect(s.queue).toHaveLength(0);
    expect(isTurnBusy(s)).toBe(false);
  });

  it('空闲时按发送 ⇒ ⇒ 直接开跑（不排队）', () => {
    const decision = decideSend(initialChatTurnState(), msg('m1', '你好'));
    expect(decision.effect.kind).toBe('start');
    expect(decision.state.phase).toBe('running');
    expect(decision.state.activeId).toBe('m1');
    expect(decision.state.queue).toHaveLength(0);
  });

  it('⚠️ 在飞 ＋ 排队模式 ⇒ ⇒ 进队列（**不是**静默丢掉）', () => {
    const s = running(initialChatTurnState());
    const decision = decideSend(s, msg('m2', '排队的那句'));
    expect(decision.effect.kind).toBe('enqueue');
    expect(decision.state.queue.map((q) => q.id)).toEqual(['m2']);
    // ⚠️ 队列模式**不许**动正在跑的那一轮。
    expect(decision.state.phase).toBe('running');
    expect(decision.state.activeId).toBe('turn-1');
  });

  it('⚠️ 在飞 ＋ 打断模式 ⇒ ⇒ 先取消当前轮，再发这一条（**队列不动**）', () => {
    let s = running(initialChatTurnState());
    s = decideSend(s, msg('m2', '排队的')).state; // 先排一条
    s = setSendMode(s, 'interrupt');
    const decision = decideSend(s, msg('m3', '插话的那句'));
    expect(decision.effect.kind).toBe('cancel-then-start');
    expect(decision.state.phase).toBe('cancelling');
    // ⚠️ **队列里其余的保持原顺序**（插队不许把队列打乱）。
    expect(decision.state.queue.map((q) => q.id)).toEqual(['m2']);
  });

  it('这一轮跑完 ⇒ ⇒ 自动发队首（用户 2026-11-26 裁定）', () => {
    let s = running(initialChatTurnState());
    s = decideSend(s, msg('m2', '第一条排队')).state;
    s = decideSend(s, msg('m3', '第二条排队')).state;
    expect(s.queue.map((q) => q.id)).toEqual(['m2', 'm3']);

    const finish = finishTurn(s);
    expect(finish.next?.id).toBe('m2');
    expect(finish.state.queue.map((q) => q.id)).toEqual(['m3']);
    expect(finish.state.phase).toBe('running');
  });

  it('⚠️ 「停止」之后 ⇒ ⇒ 队列照样自动发队首', () => {
    let s = running(initialChatTurnState());
    s = decideSend(s, msg('m2', '排队的那句')).state;
    // 用户按停止 ⇒ ⇒ 进入「正在取消」。
    s = beginCancel(s);
    expect(s.phase).toBe('cancelling');
    // 取消完成 ⇒ ⇒ 那一轮收口 ⇒ ⇒ 轮到队列。
    const finish = finishTurn(s);
    expect(finish.next?.id).toBe('m2');
    expect(finish.state.phase).toBe('running');
  });

  it('队列里那条「立即发送」⇒ ⇒ 推入打断（取消当前轮 → 先发它）', () => {
    let s = running(initialChatTurnState());
    s = decideSend(s, msg('m2', '要插队的那条')).state;
    s = decideSend(s, msg('m3', '排在那条后面')).state;

    const decision = decidePromote(s, 'm2');
    expect(decision.effect.kind).toBe('cancel-then-start');
    expect(decision.state.phase).toBe('cancelling');
    // ⚠️ **被插队的那条被摘出来了，其余的保持原顺序**。
    expect(decision.state.queue.map((q) => q.id)).toEqual(['m3']);
    if (decision.effect.kind === 'cancel-then-start') {
      expect(decision.effect.message.id).toBe('m2');
    }
  });

  it('⚠️ 空闲时「立即发送」⇒ ⇒ 直接发（不用取消任何东西）', () => {
    // ⚠️ **这一格是防御性的**：正常流程里「队列非空」时**一定**有一轮在飞
    // （收口时队首立刻被摘走并开跑）⇒ ⇒ 但「没有在飞、却还有排队」这一格
    // **不能没有出路** ⇒ ⇒ 点了「立即发送」就该发出去。
    const s: ChatTurnState = {
      ...initialChatTurnState(),
      queue: [msg('m2', '排队的')],
    };
    const decision = decidePromote(s, 'm2');
    expect(decision.effect.kind).toBe('start');
    expect(decision.state.queue).toHaveLength(0);
  });

  it('⚠️ 队列里没有这一条 ⇒ ⇒ 什么都不做（**不许编一条出来**）', () => {
    const decision = decidePromote(running(initialChatTurnState()), '不存在的');
    expect(decision.effect.kind).toBe('not-found');
  });

  it('「移除」只管队列 ⇒ ⇒ 不碰正在跑的那一轮', () => {
    let s = running(initialChatTurnState());
    s = decideSend(s, msg('m2', '排队的那条')).state;
    const after = removeQueued(s, 'm2');
    expect(after.queue).toHaveLength(0);
    expect(after.phase).toBe('running');
    expect(after.activeId).toBe('turn-1');
  });

  it('⚠️ 空闲时按「停止」⇒ ⇒ 不许凭空进入「正在取消」', () => {
    const s = initialChatTurnState();
    expect(beginCancel(s).phase).toBe('idle');
  });

  it('队列空了 ⇒ ⇒ 收口之后回到空闲（**指示灯不许一直亮着**）', () => {
    const s = running(initialChatTurnState());
    const finish = finishTurn(s);
    expect(finish.next).toBeNull();
    expect(finish.state.phase).toBe('idle');
    expect(finish.state.activeId).toBeNull();
    expect(isTurnBusy(finish.state)).toBe(false);
  });

  it('⚠️ 打断收口 ⇒ ⇒ **不自动发队首**（新的那条优先，队列保持原顺序）', () => {
    let s = running(initialChatTurnState());
    s = decideSend(s, msg('m2', '排队的')).state;
    s = decideSend(s, msg('m3', '排在那条后面')).state;

    // 打断 ⇒ ⇒ 当前轮收口，但**不**顺手把队首也发出去。
    const closed = closeTurn(s);
    expect(closed.phase).toBe('idle');
    expect(closed.activeId).toBeNull();
    expect(closed.queue.map((q) => q.id)).toEqual(['m2', 'm3']);
  });
});
