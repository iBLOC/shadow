import { beforeEach, describe, expect, it } from 'vitest';

import { useWakeStore, wakeCandidates } from '../wakeStore';
import { DEFAULT_WAKE_NAME, WAKE_PERSIST_KEY } from '../../lib/wakeName';

/**
 * **唤醒设置的持久化面**（2026-12-20）。
 *
 * ⚠️ 承重两格：
 * · **落盘键**是 `shadow.wake.v1`（与设备选择的 `shadow.devices.v1` 同一套分工）；
 * · **待发的那句话不落盘** —— 落盘就是一句谎（重启后把昨天的话再发一遍）。
 */
describe('唤醒设置的持久化面', () => {
  beforeEach(() => {
    localStorage.clear();
    useWakeStore.setState({
      name: DEFAULT_WAKE_NAME,
      aliases: [],
      pendingUtterance: null,
    });
  });

  it('默认名字是默认那个', () => {
    expect(useWakeStore.getState().name).toBe(DEFAULT_WAKE_NAME);
  });

  it('待发那句话：取走即清空（不会发两遍）', () => {
    useWakeStore.getState().setPendingUtterance('小夏，在吗');
    expect(useWakeStore.getState().pendingUtterance).toBe('小夏，在吗');
    expect(useWakeStore.getState().takePendingUtterance()).toBe('小夏，在吗');
    expect(useWakeStore.getState().pendingUtterance).toBeNull();
    // 再取一次 ⇒ 空（不是又来一遍）。
    expect(useWakeStore.getState().takePendingUtterance()).toBeNull();
  });

  it('别名：重复的加不进去', () => {
    useWakeStore.getState().addAlias('影');
    useWakeStore.getState().addAlias('影');
    expect(useWakeStore.getState().aliases).toEqual(['影']);
    useWakeStore.getState().removeAlias('影');
    expect(useWakeStore.getState().aliases).toEqual([]);
  });

  it('落盘键是 shadow.wake.v1，且只落名字与别名', () => {
    useWakeStore.getState().setName('影');
    useWakeStore.getState().setPendingUtterance('影，在吗');
    const raw = localStorage.getItem(WAKE_PERSIST_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw as string) as {
      state: { name: string; aliases: string[]; pendingUtterance?: string };
    };
    expect(parsed.state.name).toBe('影');
    // ⚠️ **待发的那句话不落盘** —— 它是现场。
    expect(parsed.state.pendingUtterance).toBeUndefined();
  });

  it('候选词：主名 ＋ 别名', () => {
    expect(wakeCandidates({ name: '小夏', aliases: ['影'] })).toEqual(['小夏', '影']);
  });
});
