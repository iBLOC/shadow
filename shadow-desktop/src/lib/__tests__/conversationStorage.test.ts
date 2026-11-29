// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { stripImageBytesForStorage } from '../../lib/conversationStorage';
import type { Conversation } from '../../types';

/**
 * **会话历史写盘那一格**（2026-11-27）——
 *
 * ⚠️ **为什么钉这一格**：桌面端的历史**只住在 localStorage**（约 5MB 配额）
 * ⇒ ⇒ 一张 1024×1024 的 base64 **几百 KB** ⇒ ⇒ 写盘**抛错**
 * ⇒ ⇒ 那一轮**根本没存下来** ⇒ ⇒ 重开之后历史里那张图**不在了**
 * （用户看到的现象）。
 *
 * ⇒ ⇒ 写盘那一份必须把**字节换成引用**（`artifactId`）⇒ ⇒ 字节**只在
 * 资料库那一面**，历史里只留引用 ⇒ ⇒ 重开时按引用取回重画。
 *
 * ⚠️ **没归档的那一条不许剥** —— 剥了那张图就**彻底没了**（字节不在资料库
 * 里、也不在历史里）⇒ ⇒ 只在**有归档**时才换成引用。
 */

const STORAGE_KEY = 'prefrontal-conversation-storage';

function conversationWithImages(images: unknown[]): Conversation {
  return {
    id: 'conv-1',
    title: 't',
    messages: [
      {
        id: 'm1',
        role: 'assistant',
        content: '',
        timestamp: new Date(),
        tool_call: {
          id: 'c1',
          name: 'generate_image',
          args: {},
          status: 'succeeded',
          result: { report: 'generated', images },
        },
      },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

/** 写盘那一份里的图片条目。 */
function imagesOf(conv: Conversation): Record<string, unknown>[] {
  const result = conv.messages[0].tool_call?.result as { images: Record<string, unknown>[] };
  return result.images;
}

describe('写盘那一份 —— 图片字节换成引用', () => {
  it('有归档 ⇒ **剥掉 base64**，引用留着', () => {
    const stripped = stripImageBytesForStorage([
      conversationWithImages([{ b64: 'AAAABBBB', mime: 'image/png', artifactId: 'art-1' }]),
    ]);
    const images = imagesOf(stripped[0]);
    expect(images[0].b64).toBeUndefined();
    expect(images[0].artifactId).toBe('art-1');
    expect(images[0].mime).toBe('image/png');
  });

  it('⚠️ 没归档 ⇒ **base64 留着**（剥了那张图就彻底没了）', () => {
    const stripped = stripImageBytesForStorage([
      conversationWithImages([{ b64: 'AAAABBBB', mime: 'image/png' }]),
    ]);
    const images = imagesOf(stripped[0]);
    expect(images[0].b64).toBe('AAAABBBB');
  });

  it('**原件不动**（现场渲染这一轮仍走 b64）', () => {
    const conv = conversationWithImages([
      { b64: 'AAAABBBB', mime: 'image/png', artifactId: 'art-1' },
    ]);
    stripImageBytesForStorage([conv]);
    expect(imagesOf(conv)[0].b64).toBe('AAAABBBB');
  });

  it('认不出的条目**跳过**（不抛）', () => {
    const stripped = stripImageBytesForStorage([
      conversationWithImages([null, 'x', { artifactId: 'art-1' }]),
    ]);
    expect(imagesOf(stripped[0])).toHaveLength(3);
  });
});

describe('会话历史真的写进 localStorage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it('写进去的那份**没有 base64**（⇒ ⇒ 一张图撑不爆配额）', async () => {
    const { useConversationStore } = await import('../../stores/conversationStore');
    const conv = conversationWithImages([
      { b64: 'AAAABBBB', mime: 'image/png', artifactId: 'art-1' },
    ]);
    useConversationStore.getState().addConversation(conv);
    useConversationStore.getState().addMessage('conv-1', conv.messages[0]);

    const raw = localStorage.getItem(STORAGE_KEY) ?? '';
    expect(raw).toContain('art-1');
    expect(raw).not.toContain('AAAABBBB');
  });

  it('内存里那份**仍带 base64**（现场那一轮照常画）', async () => {
    const { useConversationStore } = await import('../../stores/conversationStore');
    const conv = conversationWithImages([
      { b64: 'AAAABBBB', mime: 'image/png', artifactId: 'art-1' },
    ]);
    useConversationStore.getState().addConversation(conv);
    useConversationStore.getState().addMessage('conv-1', conv.messages[0]);

    const live = useConversationStore.getState().conversations[0];
    expect(imagesOf(live)[0].b64).toBe('AAAABBBB');
  });

  it('⚠️ 写不下 ⇒ **不抛** ＋ 把「没存下来」说出来（盘上还是上一次的样子）', async () => {
    const { useConversationStore } = await import('../../stores/conversationStore');
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('quota exceeded', 'QuotaExceededError');
    });
    try {
      const conv = conversationWithImages([
        { b64: 'AAAABBBB', mime: 'image/png', artifactId: 'art-1' },
      ]);
      expect(() => useConversationStore.getState().addConversation(conv)).not.toThrow();
      expect(useConversationStore.getState().persistError).toContain('quota');
    } finally {
      spy.mockRestore();
    }
  });
});
