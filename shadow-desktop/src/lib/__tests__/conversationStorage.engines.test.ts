// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import {
  createConversationStorage,
  isTauriRuntime,
  lastStorageError,
  onStorageError,
} from '../../lib/conversationStorage';

/**
 * **物理引擎按运行形态分家**（2026-11-27）——
 *
 * ⚠️ 桌面端（Tauri）的历史不该住在 localStorage（约 5MB 配额、清 WebView 数据
 * 就没了）⇒ ⇒ Tauri 下走**自有文件命令**；web/dev 形态回落 localStorage；
 * localStorage 同时是**迁移源**（文件还没有时读它，第一次写成功后请出去）。
 */

const STORAGE_KEY = 'prefrontal-conversation-storage';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

function tauriStub(): void {
  (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
}
function tauriUnstub(): void {
  delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
}
async function invokeMock(): Promise<Mock> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke as unknown as Mock;
}

describe('引擎选择', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    tauriUnstub();
  });

  it('web 形态 ⇒ 写 localStorage（真运行面就是它）', async () => {
    const storage = createConversationStorage<{ v: number }>();
    await storage!.setItem(STORAGE_KEY, { state: { v: 1 }, version: 0 });
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
    const invoke = await invokeMock();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('Tauri 形态 ⇒ 走 conversation_history_write（不碰 localStorage）', async () => {
    tauriStub();
    expect(isTauriRuntime()).toBe(true);
    const invoke = await invokeMock();
    invoke.mockResolvedValue(null);
    const storage = createConversationStorage<{ v: number }>();
    await storage!.setItem(STORAGE_KEY, { state: { v: 1 }, version: 0 });
    expect(invoke).toHaveBeenCalledWith('conversation_history_write', {
      contents: expect.any(String),
    });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(lastStorageError()).toBeNull();
  });
});

describe('迁移那一格', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    tauriUnstub();
  });

  it('文件还没有 ⇒ 读 localStorage 那份旧的（迁移源）', async () => {
    tauriStub();
    localStorage.setItem(STORAGE_KEY, '{"state":{"v":9},"version":0}');
    const invoke = await invokeMock();
    invoke.mockResolvedValue(null);
    const storage = createConversationStorage<{ v: number }>();
    const got = await storage!.getItem(STORAGE_KEY);
    expect(JSON.stringify(got)).toContain('"v":9');
  });

  it('文件里有 ⇒ 直接用文件那份（不读 localStorage）', async () => {
    tauriStub();
    const invoke = await invokeMock();
    invoke.mockResolvedValue('{"state":{"v":7},"version":0}');
    const storage = createConversationStorage<{ v: number }>();
    const got = await storage!.getItem(STORAGE_KEY);
    expect(JSON.stringify(got)).toContain('"v":7');
  });

  it('第一次写成功 ⇒ 把 localStorage 那份旧的请出去（配额还给人用）', async () => {
    tauriStub();
    localStorage.setItem(STORAGE_KEY, '{"state":{"v":9},"version":0}');
    const invoke = await invokeMock();
    invoke.mockResolvedValue(null);
    const storage = createConversationStorage<{ v: number }>();
    await storage!.getItem(STORAGE_KEY);
    await storage!.setItem(STORAGE_KEY, { state: { v: 10 }, version: 0 });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('⚠️ 写失败 ⇒ localStorage 那份**留着**（删了又没写进去＝历史彻底没了）＋ 原话说出来', async () => {
    tauriStub();
    localStorage.setItem(STORAGE_KEY, '{"state":{"v":9},"version":0}');
    const invoke = await invokeMock();
    invoke.mockRejectedValue(new Error('disk full'));
    const storage = createConversationStorage<{ v: number }>();
    await storage!.getItem(STORAGE_KEY);
    await storage!.setItem(STORAGE_KEY, { state: { v: 10 }, version: 0 });
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
    expect(lastStorageError()).toContain('disk full');
  });

  it('异步写失败也要说给界面听（onStorageError 回调被叫到）', async () => {
    tauriStub();
    const invoke = await invokeMock();
    invoke.mockRejectedValue(new Error('disk gone'));
    const storage = createConversationStorage<{ v: number }>();
    const seen: (string | null)[] = [];
    onStorageError((m) => seen.push(m));
    await storage!.setItem(STORAGE_KEY, { state: { v: 1 }, version: 0 });
    expect(seen).toContain('disk gone');
  });
});

describe('store 那一格（Tauri 形态端到端）', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.resetModules();
    tauriUnstub();
  });

  it('Tauri 下 addConversation 真的写文件命令；写失败 ⇒ persistError 说真话', async () => {
    tauriStub();
    const invoke = await invokeMock();
    invoke.mockRejectedValue(new Error('disk on fire'));
    const { useConversationStore } = await import('../../stores/conversationStore');
    useConversationStore.getState().addConversation({
      id: 'conv-1',
      title: 't',
      messages: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    // ⚠️ 异步引擎 ⇒ 错在动作之后才回来 ⇒ 等一拍宏任务（罩住所有微任务）。
    await new Promise((r) => setTimeout(r, 0));
    expect(useConversationStore.getState().persistError).toContain('disk on fire');
  });
});