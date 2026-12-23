import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  selectEffectiveRenderTier,
  useChatDisplayStore,
} from '../chatDisplayStore';
import { DEFAULT_RENDER_TIER } from '../../lib/openui/renderTier';

/**
 * 「默认渲染档」的**持久化面**（2026-12-23 桌面端那一刀）。
 *
 * ⚠ 承重三格：
 * · 默认值收在**单一常量**里；
 * · 写入后**重新加载仍保持**（持久化生效）；
 * · **老 persist 数据缺这个字段 ⇒ ⇒ 回落默认值**（不许读到 undefined）。
 */
const STORE_KEY = 'shadow-chat-display-store';

/** 盘上那份原始字节（造「老数据」与「坏数据」用）。 */
function rawPersisted(): string | null {
  return localStorage.getItem(STORE_KEY);
}

describe('默认渲染档 —— 持久化面', () => {
  beforeEach(() => {
    localStorage.clear();
    // ⚠ **现场那两格每条用例都要清** —— 它们是「现在这一格」的实话
    // ⇒ ⇒ 不落盘 ⇒ ⇒ 测试之间不许互相带。
    useChatDisplayStore.setState({
      showTokenStats: false,
      renderTier: DEFAULT_RENDER_TIER,
      renderTierOverride: null,
      messageRenderTier: {},
    });
  });

  it('默认值＝单一常量里那一个', () => {
    expect(useChatDisplayStore.getState().renderTier).toBe(DEFAULT_RENDER_TIER);
  });

  it('设置项写入后**重新加载仍保持**（持久化生效）', async () => {
    // ❶ 写入（走真实的设置项那条路）。
    useChatDisplayStore.getState().setRenderTier('openui');
    // ❷ **「退出应用」那一刻盘上留下的那一份** —— 真读盘，不是编的。
    const raw = rawPersisted() as string;
    expect(raw).toContain('"renderTier":"openui"');
    // ❸ 「重开应用」＝ 内存那份清掉 + 从盘上那份复原。
    //
    // ⚠ 中间那步 `setState` 会**顺手把盘上那份改写掉**（persist 跟着写）
    // ⇒ ⇒ 复原之前得把「退出那一刻」的那一份放回去
    // ⇒ ⇒ 复原读到的才是**真的**那一份（否则这一格测的是「自己覆盖自己」）。
    useChatDisplayStore.setState({ renderTier: DEFAULT_RENDER_TIER });
    localStorage.setItem(STORE_KEY, raw);
    await useChatDisplayStore.persist.rehydrate();
    await vi.waitFor(() =>
      expect(useChatDisplayStore.getState().renderTier).toBe('openui'),
    );
  });

  it('**老 persist 数据缺这个字段** ⇒ ⇒ 回落默认值（且别的偏好不丢）', async () => {
    // 造一份「老版本」的盘上数据：只有 showTokenStats，没有 renderTier。
    // ⚠ **不带 version 键** —— 老版那份就是没有 version 的（zustand v5 遇到
    // version 对不上会整份跳过复原 ⇒ ⇒ 那是「读不到」而不是「回落默认值」）。
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({ state: { showTokenStats: true } }),
    );
    await useChatDisplayStore.persist.rehydrate();
    expect(useChatDisplayStore.getState().renderTier).toBe(DEFAULT_RENDER_TIER);
    // ⚠ **老用户别的偏好不许被这一刀弄丢**。
    expect(useChatDisplayStore.getState().showTokenStats).toBe(true);
  });

  it('盘上存了**坏值** ⇒ ⇒ 也是回落默认值（不许界面显示空白）', async () => {
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({ state: { showTokenStats: false, renderTier: 'a2ui' } }),
    );
    await useChatDisplayStore.persist.rehydrate();
    expect(useChatDisplayStore.getState().renderTier).toBe(DEFAULT_RENDER_TIER);
  });

  it('临时覆盖**优先于**默认档（覆盖在 ⇒ ⇒ 生效的是覆盖）', () => {
    useChatDisplayStore.getState().setRenderTier('openui');
    expect(selectEffectiveRenderTier(useChatDisplayStore.getState())).toBe('openui');
    useChatDisplayStore.getState().setRenderTierOverride('text');
    expect(selectEffectiveRenderTier(useChatDisplayStore.getState())).toBe('text');
    // 撤掉覆盖 ⇒ ⇒ 回到默认档。
    useChatDisplayStore.getState().setRenderTierOverride(null);
    expect(selectEffectiveRenderTier(useChatDisplayStore.getState())).toBe('openui');
  });

  it('临时覆盖与「每条消息到达时那一档」**不落盘**（现场不落盘）', () => {
    useChatDisplayStore.getState().setRenderTier('openui');
    useChatDisplayStore.getState().setRenderTierOverride('text');
    useChatDisplayStore.getState().setMessageRenderTier('m1', 'text');
    const parsed = JSON.parse(rawPersisted() as string) as {
      state: Record<string, unknown>;
    };
    expect(parsed.state.renderTier).toBe('openui');
    expect(parsed.state.renderTierOverride).toBeUndefined();
    expect(parsed.state.messageRenderTier).toBeUndefined();
  });

  it('写入的档位**逐字**落在盘上（不是别名、不是大小写变化）', () => {
    useChatDisplayStore.getState().setRenderTier('text');
    const parsed = JSON.parse(rawPersisted() as string) as {
      state: { renderTier: string };
    };
    expect(parsed.state.renderTier).toBe('text');
    // ⚠ **别把「设置项写不进去」这件事装作没事** —— 盘上必须真的有。
    expect(rawPersisted()).toBeTruthy();
    expect(vi.isMockFunction(useChatDisplayStore.getState().setRenderTier)).toBe(false);
  });
});
