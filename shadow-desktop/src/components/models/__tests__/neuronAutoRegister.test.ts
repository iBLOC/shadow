/**
 * **自动注册那一手** —— 发出去的 `engine` **必须来自 `engine_impl`**。
 *
 * ⚠️ **这是「引擎名不猜」那一族的判据** —— 真机读数：目录条目的
 * `engine` 是**族**（`asr`），`engine_impl` 才是**实现名**（`candle`）⇒ ⇒
 * 拿 `engine` 去注册 ⇒ ⇒ 端脑回 **500「Invalid ASR engine: unknown
 * AsrImpl: asr」** ⇒ ⇒ 自动注册**静悄悄失败** ⇒ ⇒ 用户下载完了、
 * 界面显示成功、转写还是不通（失败长得像成功）。
 *
 * ⚠️ **这条判据是「反向验证」逼出来的** —— 退化（把 `engine_impl` 换成
 * `engine`）时它**当场红** ⇒ ⇒ 尺子不是恒绿的。
 *
 * ⚠️ 与移动端 `test/unit/neuron_catalog_parse_test.dart` 的同名族
 * **逐字同源**（同一套口径：引擎名来自 `engine_impl`）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  entryForPullJob,
  registerAsrEngineIfNeeded,
} from '../NeuronCatalogCard';
import type {
  NeuronCatalogEntry,
  NeuronPullJob,
} from '../../../lib/telencephalonClient';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** 目录里那条 ASR 条目的真形状（真机读数：engine=族、engine_impl=实现名）。 */
const asrEntry: NeuronCatalogEntry = {
  id: 'asr/whisper-base',
  engine: 'asr',
  engine_impl: 'candle',
  available: true,
  size_bytes: 0,
  file_count: 0,
  default_repo: 'modelscope:openai-whisper/whisper-base',
  path: '/data/user/0/com.ibloc.shadow/files/models/asr/whisper-base',
  capabilities: ['asr'],
};

const pullJob: NeuronPullJob = {
  job_id: 'job-1',
  status: 'completed',
  reference: 'modelscope:openai-whisper/whisper-base',
  engine: 'asr',
  bytes_downloaded: 0,
};

describe('自动注册 ASR 引擎 —— 引擎名从哪一格来', () => {
  it('❶ **engine 那一格必须来自 `engine_impl`**（不是 `engine` —— 那是族）', async () => {
    const calls: { engine: string; modelId: string; pathOrRepo?: string }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(init?.body as string);
        calls.push(body);
        return new Response(JSON.stringify({ status: 'loaded' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );
    const { telencephalonClient } = await import('../../../lib/telencephalonClient');
    const spy = vi
      .spyOn(telencephalonClient.neuron, 'registerModel')
      .mockImplementation(async (req) => {
        calls.push(req);
      });

    const r = await registerAsrEngineIfNeeded(asrEntry);

    expect(r.registered).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    const sent = spy.mock.calls[0][0];
    // ⚠️ **这一格**：`engine_impl`（实现名 `candle`）⇒ ⇒ 真机 **200**。
    expect(sent.engine).toBe('candle');
    // ⚠️ **不许是 `engine`**（族 `asr`）⇒ ⇒ 真机 **500「Invalid ASR engine」**。
    expect(sent.engine).not.toBe('asr');
    // ⚠️ **模型 id 是去前缀的那截**（`asr/whisper-base` ⇒ ⇒ `whisper-base`）。
    expect(sent.modelId).toBe('whisper-base');
    // ⚠️ **落点原样递**（大脑自报的那个目录）。
    expect(sent.pathOrRepo).toBe(
      '/data/user/0/com.ibloc.shadow/files/models/asr/whisper-base',
    );
  });

  it('❷ **任务 ⇒ 目录条目**：engine ＋ reference 对上才算同一条', () => {
    expect(entryForPullJob(pullJob, [asrEntry])?.id).toBe('asr/whisper-base');
    // ⚠️ **reference 对不上 ⇒ ⇒ 查不到**（不许拿别的条目去注册）。
    expect(
      entryForPullJob(
        { ...pullJob, reference: 'modelscope:other/other' },
        [asrEntry],
      ),
    ).toBeNull();
    // ⚠️ **engine 对不上 ⇒ ⇒ 也查不到**。
    expect(
      entryForPullJob({ ...pullJob, engine: 'tts' }, [asrEntry]),
    ).toBeNull();
  });

  it('❸ **没有 engine_impl ⇒ ⇒ 不注册**（注册面是写门，不许乱发）', async () => {
    const { telencephalonClient } = await import('../../../lib/telencephalonClient');
    const spy = vi
      .spyOn(telencephalonClient.neuron, 'registerModel')
      .mockImplementation(async () => {});

    const r = await registerAsrEngineIfNeeded({
      ...asrEntry,
      engine_impl: undefined,
    });

    expect(r.registered).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
});