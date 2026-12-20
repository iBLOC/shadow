/**
 * **本地模型页的下载面** —— 「校验中」那一行不许整行消失、切页不许丢任务
 * （2026-12-19 那一刀）。
 * ============================================================================
 *
 * ## 这一族钉什么
 *
 * ❶ 进页 ⇒ ⇒ **拉一次任务表** ⇒ ⇒ 正在下的那行从服务端回来了（切页／重启
 *    之后不许整行不见）。
 * ❷ 「校验中」（verifying）那一行**在页面上** ⇒ ⇒ 摘要算完之前它不许消失。
 * ❸ 有在跑的 ⇒ ⇒ **轮询没停表**（2000 ms 又问一次）⇒ ⇒ 「完成」那一拍
 *    采得到 ⇒ ⇒ ASR 自动注册跑得到。
 * ❹ 页面卸载 ⇒ ⇒ **停表**（不空转）⇒ ⇒ 但 store 是模块级单例 ⇒ ⇒ 下次
 *    进页必须重新起表（❸ 与 ❹ 是一对）。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

import { LocalModelsPage } from '../LocalModelsPage';
import {
  stopModelDownloadPolling,
  useModelDownloadStore,
} from '../../stores/modelDownloadStore';

type Json = Record<string, unknown>;

/** neuron's 任务面里「校验中」那一条（服务端给 percent≈99）。 */
function verifyingJob(): Json {
  return {
    job_id: 'job-1',
    status: 'verifying',
    reference: 'Qwen/Qwen3-0.6B',
    engine: 'llm',
    bytes_downloaded: 1_073_741_824,
    total_bytes: 1_073_741_824,
    percent: 99,
  };
}

/** **替身大脑** —— 任务表回那一条，其余面空。 */
function mockBrain(jobs: Json[]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const json = (data: unknown) =>
      ({
        ok: true,
        status: 200,
        json: async () => data,
      }) as unknown as Response;
    if (url.includes('/v1/models/pull')) return json({ data: jobs });
    if (url.includes('/v1/models/available')) return json({ data: [] });
    if (url.includes('/v1/models/supported')) return json({ data: [] });
    if (url.includes('/v1/models')) return json({ data: [] });
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** 这一遍真打过的任务表次数。 */
function pullCalls(fetchMock: ReturnType<typeof mockBrain>): number {
  return fetchMock.mock.calls.filter((c) => String(c[0]).includes('/v1/models/pull'))
    .length;
}

describe('本地模型页 —— 下载面（校验中那一档 ＋ 任务行不许消失）', () => {
  beforeEach(() => {
    // ⚠️ **store 是模块级单例** ⇒ ⇒ 每条用例前把面清空（上一条留下的会漏
    //    给这一条 ⇒ ⇒ 失败长得像成功）。
    useModelDownloadStore.setState({
      available: [],
      supported: [],
      catalog: [],
      jobs: {},
      loadError: null,
      isInitialized: false,
    });
  });

  afterEach(() => {
    // ⚠️ **停表** —— 轮询表是**模块级**的 ⇒ ⇒ 不停 ⇒ ⇒ 下一条用例会读到
    //    上一条留下的那一拍（跨用例串味）。
    stopModelDownloadPolling();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('❶ 进页 ⇒ ⇒ 拉了一次任务表 ⇒ ⇒ 「校验中」那一行在页面上', async () => {
    const fetchMock = mockBrain([verifyingJob()]);
    render(<LocalModelsPage />);

    expect(await screen.findByTestId('neuron-pull-job-1')).toBeInTheDocument();
    // ⚠️ **任务表真的被拉了**（不是靠旧状态渲染出来的）。
    expect(pullCalls(fetchMock)).toBeGreaterThan(0);
  });

  it('❷ 切页再回来 ⇒ ⇒ 那行还在（这一遍是**重新拉的**）', async () => {
    mockBrain([verifyingJob()]);
    const first = render(<LocalModelsPage />);
    await screen.findByTestId('neuron-pull-job-1');
    first.unmount();

    // ⚠️ **把 store 里的任务表清空** ⇒ ⇒ 第二遍那一行只可能来自**服务端**
    //    ⇒ ⇒ 「切页回来任务还在」这一格不是靠旧状态撑着的。
    useModelDownloadStore.setState({ jobs: {} });
    render(<LocalModelsPage />);
    expect(await screen.findByTestId('neuron-pull-job-1')).toBeInTheDocument();
  });

  it('❸ 有在跑的 ⇒ ⇒ 轮询没停表（2000 ms 后又问一次）', async () => {
    const fetchMock = mockBrain([verifyingJob()]);
    render(<LocalModelsPage />);
    await screen.findByTestId('neuron-pull-job-1');

    const before = pullCalls(fetchMock);
    await waitFor(
      () => {
        expect(pullCalls(fetchMock)).toBeGreaterThan(before);
      },
      { timeout: 6000, interval: 100 },
    );
  });

  it('❹ 页面卸载 ⇒ ⇒ 停表（不空转）', async () => {
    const fetchMock = mockBrain([verifyingJob()]);
    const { unmount } = render(<LocalModelsPage />);
    await screen.findByTestId('neuron-pull-job-1');

    // ⚠️ **先证明表真的在跑** —— 不然「卸载后没再问」是「表压根没起过」。
    const running = pullCalls(fetchMock);
    await waitFor(
      () => {
        expect(pullCalls(fetchMock)).toBeGreaterThan(running);
      },
      { timeout: 6000, interval: 100 },
    );

    unmount();
    const afterUnmount = pullCalls(fetchMock);
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(pullCalls(fetchMock)).toBe(afterUnmount);
  });
});
