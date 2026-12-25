/**
 * 「桌面端全局默认模型」判据 —— 2026-12-25 那一刀的闸。
 *
 * ## 这一刀修的是什么（真机读数驱动）
 *
 * 用户把桌面端「全局默认模型」配成 mimo，对话请求里带的 model 仍是
 * `llm/Qwen/Qwen3-0.6B` ⇒ ⇒ neuron 回 404 `no_engine_for_model`。
 *
 * 实读证据（本机，2026-12-25）：
 * · 脑面 `GET /model/defaults` ⇒ `defaults.llm = "mimo-v2.6-flash"`（**在**）
 * · 脑面 `GET /api/encephalon/lobes/routing` ⇒ `default_model = null`（**空**）
 * · 脑面 `GET /api/encephalon/lobes/capability-catalog` ⇒
 *   `global_default_consumed` = asr,tts,image_gen,video_gen,translation,rerank,embedding
 *   ⇒ ⇒ **不含 llm** ⇒ ⇒ 顶层 `defaults.llm` **没有人读**
 * · neuron `GET /v1/models` ⇒ `llm/Qwen/Qwen3-0.6B`（available=true，**目录面 id**）
 * · neuron 注册面 ⇒ 裸名 `qwen3-0.6b`（**两个命名空间**）
 *
 * ⇒ ⇒ **唯一根因**：llm 的全局默认**真消费面是路由面 `default_model`**，
 * 而桌面端 ① 把值写在**没人读的分档表**上、② 路由面**没有 durable 副本**、
 * ③ **没有开机重放**、④ 界面上**没有全局默认控件** ⇒ ⇒ 脑面重启后路由面
 * 归零 ⇒ ⇒ 会话取值回落第三档 `get_available_model()` ⇒ ⇒ 它把**目录面
 * id 原样**带出去 ⇒ ⇒ neuron 404。
 *
 * ## 移动端为什么没有这个问题
 *
 * 移动端三件套齐全：**durable 副本**（`brain_model_routing`）＋
 * **接管/启动链重放** ＋ **运行时补发**
 * （`shadow-mobile/lib/services/encephalon/encephalon_mobile_provider.dart:574-645`）。
 * 桌面端补的就是后两件。
 */

import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  BRAIN_MODEL_ROUTING_STORAGE_KEY,
  readBrainModelRoutingSnapshot,
  writeBrainModelRoutingSnapshot,
} from '@/lib/brainModelRouting';
import {
  buildRoutingReplayPayload,
  findRoutingOwner,
  replayGlobalModelRouting,
} from '@/lib/brainModelRoutingReplay';
import { encephalonClient, type ModelProvider } from '@/lib/encephalonClient';

const MiMo: ModelProvider = {
  id: 'prov-mimo',
  name: 'Xiaomi MiMo',
  provider_type: 'openai',
  api_base: 'https://api.xiaomimimo.com/v1',
  models: [
    {
      id: 'mimo-v2.6-flash',
      name: 'mimo-v2.6-flash',
      model_id: 'mimo-v2.6-flash',
      is_default: false,
      capabilities: ['llm'],
      supports_vision: false,
      supports_function_calling: false,
    },
  ],
};

const builtin: ModelProvider = {
  id: 'builtin-neuron',
  name: '本地 neuron（内置）',
  provider_type: 'neuron',
  api_base: 'http://127.0.0.1:60080/v1',
  models: [
    {
      id: 'qwen3-0.6b',
      name: 'qwen3-0.6b',
      model_id: 'qwen3-0.6b',
      is_default: false,
      capabilities: ['llm'],
      supports_vision: false,
      supports_function_calling: false,
    },
  ],
};

describe('桌面端「全局默认模型」—— 路由面是唯一真消费面', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('durable 副本：键名与移动端同名，读写往返', () => {
    // ⚠️ **键名与移动端同名** ⇒ ⇒ 两端是「同一个决定」⇒ ⇒ 对账时不会看成两件事。
    expect(BRAIN_MODEL_ROUTING_STORAGE_KEY).toBe('brain_model_routing');
    const w = writeBrainModelRoutingSnapshot({ defaultModel: 'mimo-v2.6-flash' });
    expect(w.ok).toBe(true);
    expect(readBrainModelRoutingSnapshot().defaultModel).toBe('mimo-v2.6-flash');
    // ⚠️ **本地没有 localStorage ⇒ ⇒ 那也是「没存住」** ⇒ ⇒ 不许装存住了。
    const orig = globalThis.localStorage;
    // @ts-expect-error —— 故意拿掉 localStorage 试「存不住」那条路。
    delete (globalThis as { localStorage?: Storage }).localStorage;
    const w2 = writeBrainModelRoutingSnapshot({ defaultModel: 'x' });
    expect(w2.ok).toBe(false);
    expect(w2.error).toBeTruthy();
    (globalThis as { localStorage?: Storage }).localStorage = orig;
  });

  it('owner 查找：内置 neuron 那半与本地权重**不算** owner（无独立供应商端点）', () => {
    expect(findRoutingOwner([MiMo], 'mimo-v2.6-flash')?.id).toBe('prov-mimo');
    // ⚠️ **内置条目没有独立上游** ⇒ ⇒ 不能当 owner（否则注册出来的是个死端点）。
    expect(findRoutingOwner([builtin], 'qwen3-0.6b')).toBeUndefined();
    // ⚠️ **找不到 ⇒ ⇒ 说不清是哪一枚**（不许静默跳过）。
    expect(findRoutingOwner([MiMo], 'mimo-v2.6-pro')).toBeUndefined();
  });

  it('重放负载：路由键是**上游模型 id**（model_id），不是目录面复合 id', () => {
    const payload = buildRoutingReplayPayload([MiMo], 'mimo-v2.6-flash');
    expect(payload).not.toBeNull();
    expect(payload!.default_model).toBe('mimo-v2.6-flash');
    expect(payload!.providers).toEqual([
      {
        id: 'prov-mimo',
        base_url: 'https://api.xiaomimimo.com/v1',
        model: 'mimo-v2.6-flash',
      },
    ]);
    // ⚠️ **找不到 owner ⇒ ⇒ 返回 null** —— 不许发空负载（会把用户配的路由盖掉）。
    expect(buildRoutingReplayPayload([MiMo], 'mimo-v2.6-pro')).toBeNull();
    expect(buildRoutingReplayPayload([MiMo], '')).toBeNull();
  });

  it('重放：路由面为空 ⇒ ⇒ 把副本装回去（这正是脑面重启后的那一格）', async () => {
    writeBrainModelRoutingSnapshot({ defaultModel: 'mimo-v2.6-flash' });
    vi.spyOn(encephalonClient, 'listProviders').mockResolvedValue([MiMo]);
    vi.spyOn(encephalonClient, 'getLobeRouting').mockResolvedValue({
      default_model: null,
      lobe_models: {},
      lobe_capability_models: {},
    });
    const push = vi
      .spyOn(encephalonClient, 'setLobeModels')
      .mockResolvedValue({
        default_model: 'mimo-v2.6-flash',
        applied: {},
        overrides: {},
        unknown: [],
        registered: 1,
      });

    const r = await replayGlobalModelRouting();
    expect(r.replayed).toBe(true);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][0].default_model).toBe('mimo-v2.6-flash');
  });

  it('重放：路由面**已有值** ⇒ ⇒ 不动（不许把用户后来改的值盖回去）', async () => {
    writeBrainModelRoutingSnapshot({ defaultModel: 'mimo-v2.6-flash' });
    vi.spyOn(encephalonClient, 'listProviders').mockResolvedValue([MiMo]);
    vi.spyOn(encephalonClient, 'getLobeRouting').mockResolvedValue({
      default_model: 'mimo-v2.6-pro',
      lobe_models: {},
      lobe_capability_models: {},
    });
    const push = vi.spyOn(encephalonClient, 'setLobeModels');

    const r = await replayGlobalModelRouting();
    expect(r.replayed).toBe(false);
    expect(r.skipped).toBe('already-applied');
    expect(push).not.toHaveBeenCalled();
  });

  it('重放：没有副本 ⇒ ⇒ 跳过（不是故障）；读不到目录 ⇒ ⇒ 如实说失败', async () => {
    const r0 = await replayGlobalModelRouting();
    expect(r0.replayed).toBe(false);
    expect(r0.skipped).toBe('no-snapshot');

    writeBrainModelRoutingSnapshot({ defaultModel: 'mimo-v2.6-flash' });
    const listSpy = vi
      .spyOn(encephalonClient, 'listProviders')
      .mockRejectedValue(new Error('brain unreachable'));
    const push = vi.spyOn(encephalonClient, 'setLobeModels');
    const r1 = await replayGlobalModelRouting();
    expect(r1.replayed).toBe(false);
    expect(r1.error).toContain('brain unreachable');
    // ⚠️ **读不到目录 ⇒ ⇒ 这一发整个不发** —— 拿空目录去下发会把用户配的
    // 路由**静默盖掉**（`default_model` 变 null ⇒ ⇒ 用户选的模型当场消失）。
    expect(listSpy).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('重放：副本里有、但没有供应商认它 ⇒ ⇒ **不许发空负载**，如实说', async () => {
    writeBrainModelRoutingSnapshot({ defaultModel: 'mimo-v2.6-pro' });
    vi.spyOn(encephalonClient, 'listProviders').mockResolvedValue([MiMo]);
    vi.spyOn(encephalonClient, 'getLobeRouting').mockResolvedValue({
      default_model: null,
      lobe_models: {},
      lobe_capability_models: {},
    });
    const push = vi.spyOn(encephalonClient, 'setLobeModels');

    const r = await replayGlobalModelRouting();
    expect(r.replayed).toBe(false);
    expect(r.error).toContain('mimo-v2.6-pro');
    // ⚠️ **不许发空负载**（会把用户配的路由静默盖掉）。
    expect(push).not.toHaveBeenCalled();
  });
});
