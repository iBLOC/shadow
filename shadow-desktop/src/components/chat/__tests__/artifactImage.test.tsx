// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

/**
 * **历史里的工具卡，那张图还在**（2026-11-27）——
 *
 * ⚠️ **为什么钉这一格**：桌面端以前**只认 base64** ⇒ ⇒ 重开之后那张图
 * **取不回来**（字节不在会话历史里，只在资料库里）⇒ ⇒ 用户看到的是
 * 「工具跑过了」，**看不到图** ⇒ ⇒ 「取到了」与「用户看得见」
 * 在眼前**长得一模一样**。
 *
 * ⚠️ **钉的是「真的有 <img>」**，不是「函数被调过」——
 * 一个只画了个占位、不挂 `<img>` 的实现照样能骗过「调用计数」那类断言。
 *
 * ⚠️ **与移动端孪生**：移动端那张卡有「按引用取字节」那一支（2026-11-20），
 * 桌面端这一支是 2026-11-27 补上的 ⇒ ⇒ 两端现在**同一件事、同一套三态**。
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
  vi.restoreAllMocks();
});

/** 一条成功的工具调用（形状与端脑下发的同构）。 */
function imageCall(result: unknown): ToolCallMessage {
  return {
    id: 'c1',
    name: 'generate_image',
    args: {},
    status: 'succeeded',
    result,
  };
}

describe('历史里的工具卡 —— 按引用取回那张图', () => {
  it('只有 artifactId ⇒ 按 id 取回字节 ⇒ **真的画出一张 <img>**', async () => {
    client.download.mockResolvedValue({
      name: 'i.png',
      mime: 'image/png',
      bytes: new Uint8Array([1, 2, 3]),
    });

    render(
      <ToolCallMessageCard
        call={imageCall({
          report: 'generated',
          images: [{ artifactId: 'art-1', mime: 'image/png', size: '1024x1024' }],
        })}
      />,
    );

    // ⚠️ **字节按 artifactId 取**（不是按 base64）—— 字节在资料库那一面。
    await waitFor(() => expect(client.download).toHaveBeenCalledWith('art-1'));
    const img = await screen.findByTestId('tool-call-artifact-image-0-image');
    expect(img.tagName.toLowerCase()).toBe('img');
    expect(img.getAttribute('src')).toBeTruthy();
  });

  it('⚠️ 取不回字节 ⇒ **原话说出来**（不是一块永远空着的框）', async () => {
    client.download.mockRejectedValue(
      new Error('HTTP 404: this artifact was indexed by metadata only'),
    );

    render(
      <ToolCallMessageCard
        call={imageCall({ report: 'generated', images: [{ artifactId: 'art-x' }] })}
      />,
    );

    const failed = await screen.findByTestId('tool-call-artifact-image-0-failed');
    expect(failed).toHaveTextContent('404');
    expect(screen.queryByTestId('tool-call-artifact-image-0-image')).toBeNull();
  });

  it('同时带 b64 ⇒ **不重复画**（现场那张已经在了 ⇒ 同一次生成只画一张）', () => {
    render(
      <ToolCallMessageCard
        call={imageCall({
          report: 'generated',
          images: [{ b64: 'AAAA', mime: 'image/png', artifactId: 'art-1' }],
        })}
      />,
    );

    expect(screen.getByTestId('tool-call-images')).toBeInTheDocument();
    expect(screen.queryByTestId('tool-call-artifact-images')).toBeNull();
    expect(client.download).not.toHaveBeenCalled();
  });

  it('⚠️ 归档失败 ⇒ **说真话**（生成成功 ≠ 进了资料库）', () => {
    render(
      <ToolCallMessageCard
        call={imageCall({
          report: 'generated',
          archiveErrorText: 'blob backend unreachable',
        })}
      />,
    );

    const notice = screen.getByTestId('tool-call-archive-error');
    expect(notice).toHaveTextContent('blob backend unreachable');
  });
});
