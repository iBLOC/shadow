/**
 * **形象动作的账** —— 「转没转」要能核读。
 *
 * ## 这一族在钉什么
 *
 * ⚠️ 2026-12-20 那次现场：用户发「转个圈我看看」⇒ ⇒ 桌宠**到底转没转**没人说得清
 *   ⇒ ⇒ 因为回执被 `void` 掉了 ⇒ ⇒ mirage 侧判出来的「转了没／为什么没转」
 *   **一个字都没留下** ⇒ ⇒ 那一格**永久不可核读**（失败长得像成功那一族）。
 *
 * ⚠️ **尺子盯的是「落点」，不是「调用发生了」** ——
 *   调用发生了不代表留痕了 ⇒ ⇒ 每一格都去**账上读**。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BUILTIN_MOTION_IDS } from '../motionLibrary';
import type { AvatarCall, AvatarUserEventOutcome } from '../mirageAvatar';

const HERE = dirname(fileURLToPath(import.meta.url));

/** 回执替身：转了／没转／连问都没问到。 */
const turned = (motionId: string): AvatarCall<AvatarUserEventOutcome> => ({
  ok: true,
  value: { triggered: true, reason: null, motionId },
});
const notTurned = (reason: number): AvatarCall<AvatarUserEventOutcome> => ({
  ok: true,
  value: { triggered: false, reason, motionId: null },
});
const notAsked = (reason: string): AvatarCall<AvatarUserEventOutcome> => ({
  ok: false,
  reason,
});

describe('形象动作的账（转没转要能核读）', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
  });

  /** 起一个有两个会话的现场。 */
  async function seed() {
    const { useConversationStore } = await import('../../stores/conversationStore');
    useConversationStore.setState({
      conversations: [
        { id: 'conv-1', title: '一', messages: [], createdAt: new Date(), updatedAt: new Date() },
        { id: 'conv-2', title: '二', messages: [], createdAt: new Date(), updatedAt: new Date() },
      ],
      activeConversationId: 'conv-1',
    });
    const mod = await import('../avatarAction');
    return { useConversationStore, ...mod };
  }

  /** 读某个会话的账。 */
  function ledgerOf(
    useConversationStore: { getState: () => { conversations: { id: string; avatar_actions?: unknown[] }[] } },
    id: string,
  ) {
    const conv = useConversationStore.getState().conversations.find((c) => c.id === id);
    return conv?.avatar_actions ?? [];
  }

  it('❶ 转了 ⇒ ⇒ 动作 id 落在账上（**逐字照抄** mirage 侧给的）', async () => {
    const { useConversationStore, recordAvatarAction } = await seed();
    recordAvatarAction('message', turned('turn_around'), {
      conversationId: 'conv-1',
      triggerMessageId: 'msg-1',
    });
    const ledger = ledgerOf(useConversationStore as never, 'conv-1') as Record<string, unknown>[];
    expect(ledger).toHaveLength(1);
    expect(ledger[0].triggered).toBe(true);
    expect(ledger[0].motion_id).toBe('turn_around');
    expect(ledger[0].reason).toBeNull();
    expect(ledger[0].source).toBe('message');
    expect(ledger[0].trigger_message_id).toBe('msg-1');
  });

  it('❷ 没转 ⇒ ⇒ 原因码落在账上，且**说得出是哪一种**', async () => {
    const { useConversationStore, recordAvatarAction, describeAvatarAction } = await seed();
    recordAvatarAction('message', notTurned(2), { conversationId: 'conv-1' });
    const ledger = ledgerOf(useConversationStore as never, 'conv-1') as Record<string, unknown>[];
    expect(ledger[0].triggered).toBe(false);
    expect(ledger[0].reason).toBe(2);
    expect(ledger[0].motion_id).toBeNull();
    // ⚠️ 「为什么没转」要能说出**唯一**一个原因（不许含糊成「没触发」）。
    expect(describeAvatarAction(ledger[0] as never)).toContain('cooldown');
  });

  it('❸ 连问都没问到 ⇒ ⇒ 留 error（**不许**静悄悄，也不许当成「没转」）', async () => {
    const { useConversationStore, recordAvatarAction, describeAvatarAction } = await seed();
    recordAvatarAction('message', notAsked('invoke failed'), { conversationId: 'conv-1' });
    const ledger = ledgerOf(useConversationStore as never, 'conv-1') as Record<string, unknown>[];
    expect(ledger[0].error).toBe('invoke failed');
    expect(ledger[0].triggered).toBe(false);
    expect(ledger[0].reason).toBeNull();
    expect(describeAvatarAction(ledger[0] as never)).toContain('invoke failed');
  });

  it('❹ 说话那一路 ⇒ ⇒ 也进账（触发源是 speech，**没有**消息 id）', async () => {
    const { useConversationStore, recordAvatarAction } = await seed();
    recordAvatarAction('speech', turned('turn_around'), { conversationId: 'conv-1' });
    const ledger = ledgerOf(useConversationStore as never, 'conv-1') as Record<string, unknown>[];
    expect(ledger[0].source).toBe('speech');
    expect(ledger[0].trigger_message_id).toBeNull();
  });

  it('❺ 账跟着**指到的那个**会话走（不是当前会话）', async () => {
    const { useConversationStore, recordAvatarAction } = await seed();
    recordAvatarAction('message', turned('turn_around'), {
      conversationId: 'conv-2',
      triggerMessageId: 'msg-9',
    });
    expect(ledgerOf(useConversationStore as never, 'conv-1')).toHaveLength(0);
    expect(ledgerOf(useConversationStore as never, 'conv-2')).toHaveLength(1);
  });

  it('❻ 负控：**客户端不许自己造动作表**（源码里一个内置动作 id 都不许有）', () => {
    const source = readFileSync(join(HERE, '..', 'avatarAction.ts'), 'utf8');
    // ⚠️ 「要不要转、转哪一条」全在 mirage 侧 ⇒ ⇒ 客户端连 id 都不该认识。
    for (const id of BUILTIN_MOTION_IDS) {
      expect(source).not.toContain(id);
    }
  });

  it('❼ 时间戳是 ISO 8601（能直接排序、能直接读）', async () => {
    const { buildAvatarActionRecord } = await seed();
    const record = buildAvatarActionRecord('message', turned('turn_around'));
    expect(record.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(Number.isNaN(Date.parse(record.at))).toBe(false);
  });

  it('❽ 账有上限（超过就丢最旧的 ⇒ ⇒ 历史文件不会无限长）', async () => {
    const { useConversationStore, recordAvatarAction, AVATAR_ACTION_LEDGER_LIMIT } = await seed();
    for (let i = 0; i < AVATAR_ACTION_LEDGER_LIMIT + 5; i += 1) {
      recordAvatarAction('message', turned('turn_around'), {
        conversationId: 'conv-1',
        triggerMessageId: `msg-${i}`,
      });
    }
    const ledger = ledgerOf(useConversationStore as never, 'conv-1') as Record<string, unknown>[];
    expect(ledger).toHaveLength(AVATAR_ACTION_LEDGER_LIMIT);
    // ⚠️ 丢的要是**最旧的** ⇒ ⇒ 留下的最后一条是最后一次上报。
    expect(ledger[ledger.length - 1].trigger_message_id).toBe(
      `msg-${AVATAR_ACTION_LEDGER_LIMIT + 4}`,
    );
  });
});
