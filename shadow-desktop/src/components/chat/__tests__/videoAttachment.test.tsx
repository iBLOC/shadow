// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

/**
 * **视频在对话里真的能播**（2026-11-23）——
 *
 * ⚠️ **为什么钉这一格**：桌面端以前**一个 `<video>` 都没有** ⇒ ⇒
 * `generate_video` 成功之后，对话里只有 report 那一行字 ⇒ ⇒
 * 用户看到的是「工具跑过了」，**看不到视频、也点不开** ⇒ ⇒
 * 「取到了」与「用户看得见」在眼前仍然**长得一模一样**。
 *
 * ⚠️ **钉的是「真的有播放器」**，不是「函数被调过」——
 * 一个只画了个图标、不挂 `<video>` 的实现照样能骗过「调用计数」那类断言。
 */

const { client } = vi.hoisted(() => ({
  client: {
    download: vi.fn(),
  },
}));

vi.mock('../../../lib/documentsClient', () => ({
  documentsClient: client,
}));

import { ToolCallMessageCard } from '../ToolCallMessageCard';
import type { ToolCallMessage } from '../../../types';

afterEach(() => {
  vi.clearAllMocks();
  // ⚠️ **stub 的还原纪律**（与 clientTools.imageGen.test.ts 同一条）：
  // vitest 默认 unstubGlobals: false ⇒ 泄漏给同一 worker 的后续文件。
  vi.restoreAllMocks();
});

/** 一条成功的工具调用（形状与端脑下发的同构）。 */
function videoCall(result: unknown): ToolCallMessage {
  return {
    id: 'c1',
    name: 'generate_video',
    args: {},
    status: 'succeeded',
    result,
  };
}

describe('工具卡里的视频 —— 真的有播放器', () => {
  it('归档过 ⇒ 按 artifactId 取回字节 ⇒ 画出一个能播的 <video>', async () => {
    client.download.mockResolvedValue({
      name: 'v.mp4',
      mime: 'video/mp4',
      bytes: new Uint8Array([1, 2, 3]),
    });

    render(
      <ToolCallMessageCard
        call={videoCall({
          report: 'generated',
          video: {
            url: 'https://cdn.example/v.mp4',
            artifactId: 'art-1',
            status: 'succeeded',
          },
        })}
      />,
    );

    // ⚠️ **字节按 artifactId 取**（不是按直链）—— 归档那份永不过期。
    await waitFor(() => expect(client.download).toHaveBeenCalledWith('art-1'));
    const player = await screen.findByTestId('tool-call-video-player');
    expect(player.tagName.toLowerCase()).toBe('video');
    expect(player).toHaveAttribute('controls');
  });

  it('⚠️ 取不回字节 ⇒ **原话说出来**（不是一块永远黑着的框）', async () => {
    client.download.mockRejectedValue(
      new Error('HTTP 404: this document was indexed by metadata only'),
    );

    render(
      <ToolCallMessageCard
        call={videoCall({ report: 'generated', video: { artifactId: 'art-x' } })}
      />,
    );

    const failed = await screen.findByTestId('tool-call-video-failed');
    expect(failed).toHaveTextContent('404');
    expect(screen.queryByTestId('tool-call-video-player')).toBeNull();
  });

  it('processing 形状 ⇒ **不给块**（点不开的块比没有块更糟）', () => {
    render(
      <ToolCallMessageCard
        call={videoCall({
          report: 'processing',
          video: { task_id: 't1', status: 'processing' },
        })}
      />,
    );
    expect(screen.queryByTestId('tool-call-video')).toBeNull();
    expect(client.download).not.toHaveBeenCalled();
  });
});
