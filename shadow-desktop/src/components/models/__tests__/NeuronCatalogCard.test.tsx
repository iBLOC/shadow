/**
 * **下载任务行** —— 「校验中」那一档不许被滤掉（2026-12-19 那一刀）。
 * ============================================================================
 *
 * ## 这一族钉什么
 *
 * neuron's 状态词表是 `pending|in_progress|verifying|completed|failed|cancelled`
 * ⇒ ⇒ **「校验中」（verifying）也是「在跑」** ⇒ ⇒ 那一档的进度条（服务端给
 * ~99%）照实画、状态说人话（「校验中」）、任务行不许整行消失。
 *
 * ⚠️ **负控**：服务端**没给 percent** 且 total_bytes 为空 ⇒ ⇒ **不画条**
 *    ⇒ ⇒ 客户端不许自己编一个百分比（那把尺子只有 `lib/pullPercent.ts` 一处）。
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { PullJobRow } from '../NeuronCatalogCard';
import type { NeuronPullJob } from '../../../lib/encephalonClient';
import { useModelDownloadStore } from '../../../stores/modelDownloadStore';

function job(overrides: Partial<NeuronPullJob> = {}): NeuronPullJob {
  return {
    job_id: 'job-1',
    status: 'verifying',
    reference: 'Qwen/Qwen3-0.6B',
    engine: 'llm',
    bytes_downloaded: 1_073_741_824,
    total_bytes: 1_073_741_824,
    percent: 99,
    ...overrides,
  };
}

describe('下载任务行 —— 「校验中」那一档', () => {
  it('❶ 校验中 ⇒ ⇒ 进度条照实画（服务端给的 99%）＋ 状态说「校验中」而不是英文', () => {
    render(<PullJobRow job={job()} onChanged={() => {}} />);

    // ⚠️ **条真的画出来了** —— 数值＝服务端给的那个（客户端不许自己编）。
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('99');

    // ⚠️ 测试里 `t()` 是**回声**（setup.ts 把 react-i18next 替成回键）⇒ ⇒
    //    断言落在键上；**裸的内部状态词一个字都不许露**。
    expect(screen.getByText('neuronCatalog.verifying')).toBeInTheDocument();
    expect(screen.queryByText('verifying')).toBeNull();
  });

  it('❷ 负控：服务端没给 percent 也没给总量 ⇒ ⇒ **不画条**（不许编百分比）', () => {
    const { container } = render(
      <PullJobRow
        job={job({ percent: undefined, total_bytes: undefined })}
        onChanged={() => {}}
      />,
    );

    expect(screen.queryByRole('progressbar')).toBeNull();
    // ⚠️ **连一个百分号都不许出现** ⇒ ⇒ 「没有条」不等于「显示 0%」。
    expect(container.textContent).not.toContain('%');
  });

  it('❸ 在跑的那两档也不许裸吐（pending / in_progress 各有自己的词）', () => {
    const first = render(
      <PullJobRow job={job({ status: 'pending' })} onChanged={() => {}} />,
    );
    expect(screen.getByText('neuronCatalog.queued')).toBeInTheDocument();
    expect(screen.queryByText('pending')).toBeNull();
    first.unmount();

    render(<PullJobRow job={job({ status: 'in_progress' })} onChanged={() => {}} />);
    expect(screen.getByText('neuronCatalog.downloading')).toBeInTheDocument();
    expect(screen.queryByText('in_progress')).toBeNull();
  });

  it('❹ 终态与失败态照旧（完成 ⇒ 成功徽章；失败 ⇒ 失败分型那一格）', () => {
    render(<PullJobRow job={job({ status: 'completed' })} onChanged={() => {}} />);
    expect(screen.getByText('neuronCatalog.done')).toBeInTheDocument();
  });

  it('❺ 失败且服务端说「可重试」⇒ ⇒ 给「重试」按钮（不是「从头下载」）', () => {
    render(
      <PullJobRow
        job={job({ status: 'failed', retryable: true, failure_kind: 'network' })}
        onChanged={() => {}}
      />,
    );
    expect(screen.getByText('neuronCatalog.retry')).toBeInTheDocument();
  });

  it('❻ 负控：服务端说「不可重试」⇒ ⇒ **不给**那个按钮（不许客户端自己乐观）', () => {
    render(
      <PullJobRow
        job={job({ status: 'failed', retryable: false, failure_kind: 'verification' })}
        onChanged={() => {}}
      />,
    );
    expect(screen.queryByText('neuronCatalog.retry')).toBeNull();
  });

  it('❼ 点「重试」⇒ ⇒ 走**既有 startDownload 那条路**（拿可得面那一行去发起）', async () => {
    const startDownload = vi.fn().mockResolvedValue(undefined);
    const entry = {
      id: 'llm/qwen3-0.6b',
      model_id: 'qwen3-0.6b',
      engine: 'llm',
      state: 'downloadable',
      on_disk: false,
      capabilities: ['llm'],
      download: { reference: 'Qwen/Qwen3-0.6B', target_path: '/models/llm/qwen3-0.6b' },
    };
    useModelDownloadStore.setState({ available: [entry], startDownload });
    render(
      <PullJobRow
        job={job({
          status: 'failed',
          retryable: true,
          engine: 'llm',
          reference: 'Qwen/Qwen3-0.6B',
        })}
        onChanged={() => {}}
      />,
    );

    fireEvent.click(screen.getByText('neuronCatalog.retry'));
    await waitFor(() => {
      expect(startDownload).toHaveBeenCalledTimes(1);
    });
    // ⚠️ **递的正是可得面那一行** ⇒ ⇒ 客户端没自己造下载请求。
    expect(startDownload.mock.calls[0][0]).toEqual(entry);
  });

  it('❽ 源前缀不同也算同一条（用户点名的那一源 vs 目录面那一条的默认源）', async () => {
    const startDownload = vi.fn().mockResolvedValue(undefined);
    const entry = {
      id: 'asr/whisper-medium',
      model_id: 'whisper-medium',
      engine: 'asr',
      state: 'downloadable',
      on_disk: false,
      capabilities: ['asr'],
      download: {
        reference: 'hf-mirror:openai/whisper-medium',
        target_path: '/models/asr/whisper-medium',
      },
    };
    useModelDownloadStore.setState({ available: [entry], startDownload });
    render(
      <PullJobRow
        job={job({
          status: 'failed',
          retryable: true,
          engine: 'asr',
          reference: 'huggingface:openai/whisper-medium',
        })}
        onChanged={() => {}}
      />,
    );

    // ⚠️ **源前缀不同、仓库同一条** ⇒ ⇒ 重试**发得出去**（真机读数同形：
    //    失败那条是 huggingface:…，可得面那一条是 hf-mirror:…）。
    fireEvent.click(screen.getByText('neuronCatalog.retry'));
    await waitFor(() => {
      expect(startDownload).toHaveBeenCalledTimes(1);
    });
    expect(startDownload.mock.calls[0][0]).toEqual(entry);
  });

  it('❾ 负控：仓库不是同一条 ⇒ ⇒ **不许**自己拼一条下载请求（说真话：发不出去）', async () => {
    const startDownload = vi.fn().mockResolvedValue(undefined);
    const entry = {
      id: 'asr/whisper-medium',
      model_id: 'whisper-medium',
      engine: 'asr',
      state: 'downloadable',
      on_disk: false,
      capabilities: ['asr'],
      download: {
        reference: 'hf-mirror:openai/whisper-medium',
        target_path: '/models/asr/whisper-medium',
      },
    };
    useModelDownloadStore.setState({ available: [entry], startDownload });
    render(
      <PullJobRow
        job={job({
          status: 'failed',
          retryable: true,
          engine: 'asr',
          reference: 'modelscope:someone/else',
        })}
        onChanged={() => {}}
      />,
    );

    fireEvent.click(screen.getByText('neuronCatalog.retry'));
    await waitFor(() => {
      expect(screen.getByText('neuronCatalog.retryUnavailable')).toBeInTheDocument();
    });
    expect(startDownload).not.toHaveBeenCalled();
  });
});
