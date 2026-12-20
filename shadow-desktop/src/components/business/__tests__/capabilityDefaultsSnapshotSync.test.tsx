/**
 * **残留默认的根除**（2026-12-20 真机读数驱动）。
 *
 * ⚠️ **真机逐字**：客户端本地副本（WebView2 localStorage，键
 * `brain_capability_defaults`）末版含 `"embedding":"wemm-embedding-2b"`
 * （**2048 维**），而脑面早已是 `all-minilm-l6-v2`（**384 维**）
 * ⇒ ⇒ 副本**只在脑面全空时**才被重下发（`CapabilityDefaultsCard.tsx` 的
 * 「重下发」那一格）⇒ ⇒ 脑面一旦被清空，wemm 会被灌回去
 * ⇒ ⇒ 记忆库维度再次对不上（**潜伏复发路径**）。
 *
 * ⇒ ⇒ 这一格钉两件事：
 * ① **脑面非空 ⇒ 副本被同步成脑面值**（残留默认自动根除）；
 * ② **脑面全空 ⇒ 副本一个字都不动**（那是「大脑重启后靠副本恢复」的
 *    **救援路径** ⇒ ⇒ 动了就等于把救援路径拆了）。
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { CapabilityDefaultsCard } from '../CapabilityDefaultsCard';
import {
  encephalonClient,
  type BrainModelDefaults,
  type CapabilityDefaultsView,
} from '../../../lib/encephalonClient';
import { CAPABILITY_DEFAULTS_STORAGE_KEY } from '../../../lib/capabilityDefaults';

afterEach(() => {
  vi.restoreAllMocks();
  globalThis.localStorage?.removeItem(CAPABILITY_DEFAULTS_STORAGE_KEY);
});

function mockBackend(defaults: Record<string, string>) {
  vi.spyOn(encephalonClient, 'getCapabilityDefaults').mockResolvedValue({
    capabilities: ['llm', 'embedding'],
    engine_resolved: [],
    registered: {},
    served: ['llm', 'embedding'],
    global_default_consumed: ['embedding'],
  } as CapabilityDefaultsView);
  vi.spyOn(encephalonClient, 'getBrainModelDefaults').mockResolvedValue({
    defaults,
  } as BrainModelDefaults);
  vi.spyOn(encephalonClient, 'listProviders').mockResolvedValue([]);
  vi.spyOn(encephalonClient.neuron, 'catalog').mockResolvedValue([]);
  vi.spyOn(encephalonClient.neuron, 'models').mockResolvedValue([]);
}

describe('残留默认 —— 脑面非空 ⇒ 副本被同步（根除）', () => {
  it('本地副本里的 wemm-embedding-2b（2048 维）被脑面值 all-minilm-l6-v2 覆盖', async () => {
    // ⚠️ **先摆好那枚残留默认**（真机读数：副本末版就是它）。
    globalThis.localStorage.setItem(
      CAPABILITY_DEFAULTS_STORAGE_KEY,
      JSON.stringify({ embedding: 'wemm-embedding-2b' }),
    );
    mockBackend({ embedding: 'all-minilm-l6-v2' });

    render(<CapabilityDefaultsCard />);

    await waitFor(() => {
      const raw = globalThis.localStorage.getItem(CAPABILITY_DEFAULTS_STORAGE_KEY);
      expect(raw).not.toBeNull();
      expect(JSON.parse(raw ?? '{}')).toEqual({
        embedding: 'all-minilm-l6-v2',
      });
    });
  });
});

describe('残留默认 —— 脑面全空 ⇒ 副本一个字都不动（救援路径不许拆）', () => {
  it('副本保持原样，重下发走的是**归一后**的值', async () => {
    globalThis.localStorage.setItem(
      CAPABILITY_DEFAULTS_STORAGE_KEY,
      JSON.stringify({ embedding: 'wemm-embedding-2b' }),
    );
    mockBackend({});
    const setCapabilityDefaults = vi
      .spyOn(encephalonClient, 'setCapabilityDefaults')
      .mockResolvedValue({ defaults: {} } as BrainModelDefaults);

    render(<CapabilityDefaultsCard />);

    // ⚠️ **副本不许被改**（脑面全空 ⇒ 不许写回）。
    await waitFor(() =>
      expect(setCapabilityDefaults).toHaveBeenCalledTimes(1),
    );
    expect(
      JSON.parse(
        globalThis.localStorage.getItem(CAPABILITY_DEFAULTS_STORAGE_KEY) ??
          '{}',
      ),
    ).toEqual({ embedding: 'wemm-embedding-2b' });
    // ⚠️ **重下发的那一份是归一后的**（只有第一段是引擎段才剥）。
    expect(setCapabilityDefaults.mock.calls[0][0]).toEqual({
      embedding: 'wemm-embedding-2b',
    });
  });
});
