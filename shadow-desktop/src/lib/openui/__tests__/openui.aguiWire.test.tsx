// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

import { AguiClient } from '../../agui/client';
import { runAguiTurn } from '../../agui/conversationTurn';
import { OpenUiProgramStream, openUiTurnInstruction } from '../program';
import { OpenUiSurface } from '../../../components/chat/OpenUiSurface';

/**
 * 端脑形状的 AG-UI 线缆（**逐字**对着端脑 `src/api/shadow/agui.rs`）。
 *
 * ⚠️ 端脑**只发 `data:`**（不带 event 名）⇒ ⇒ 一帧一行 ⇒ ⇒ 桌面端的
 * `parseSseDataLines` 按行取。
 */
function aguiFrames(deltas: string[]): string[] {
  const frames: string[] = [
    'data:' + JSON.stringify({ type: 'RUN_STARTED', threadId: 't1', runId: 'r1', protocolVersion: '1.0' }) + '\n\n',
    'data:' + JSON.stringify({ type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' }) + '\n\n',
  ];
  for (const delta of deltas) {
    frames.push('data:' + JSON.stringify({ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta }) + '\n\n');
  }
  frames.push(
    'data:' + JSON.stringify({ type: 'TEXT_MESSAGE_END', messageId: 'm1' }) + '\n\n',
    'data:' + JSON.stringify({ type: 'RUN_FINISHED', threadId: 't1', runId: 'r1' }) + '\n\n',
  );
  return frames;
}

/** 一个假 fetch：把那些帧**分块**吐出来（模拟真流）。 */
function fakeFetch(frames: string[]): {
  fetchImpl: typeof fetch;
  calls: { url: string; body: string }[];
} {
  const calls: { url: string; body: string }[] = [];
  const encoder = new TextEncoder();
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), body: String(init.body ?? '') });
    let i = 0;
    const body = {
      getReader: () => ({
        read: async () =>
          i < frames.length
            ? { done: false, value: encoder.encode(frames[i++]) }
            : { done: true, value: undefined },
      }),
    };
    return {
      ok: true,
      status: 200,
      statusText: 'ok',
      text: async () => '',
      body,
    } as unknown as Response;
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

/**
 * **OpenUI Lang 面由现有 `ag-ui:stream` 驱动** —— 这一族判据钉的就是这一条。
 *
 * ⚠️ 走的是**桌面端真链路**：AguiClient（真 SSE 解析）→ driver → runAguiTurn
 * → 官方流式解析器 ⇒ ⇒ 不是「另写一条路把程序喂给渲染器」。
 */
describe('ag-ui:stream ⇒ ⇒ OpenUI Lang 面', () => {
  it('TaskCard：线缆里的文本 ⇒ ⇒ 官方解析器出根 ⇒ ⇒ 官方渲染器画出那张卡', async () => {
    const program = 'root = TaskCard("Ship the release", null, "in_progress", "high")';
    const { fetchImpl, calls } = fakeFetch(aguiFrames([program.slice(0, 20), program.slice(20)]));
    const client = new AguiClient({
      baseUrl: 'http://127.0.0.1:8787',
      readHeaders: async () => ({}),
      fetchImpl,
    });
    const stream = new OpenUiProgramStream();
    let text = '';
    let firstFrameAfter = -1;
    let deltaIndex = 0;
    const result = await runAguiTurn(
      client,
      { conversationId: 'conv-1', content: [{ type: 'text', text: '这个任务怎么样了' }] },
      {
        onTextDelta: (delta) => {
          text += delta;
          deltaIndex += 1;
          const snap = stream.push(delta);
          if (firstFrameAfter < 0 && snap.root) firstFrameAfter = deltaIndex;
        },
        onToolCall: async () => {
          throw new Error('this turn must not call a tool');
        },
        onToolFailed: () => {},
        onToolResult: () => {},
      },
    );

    expect(result.text).toBe(program);
    // ⚠️ **首帧必须在流结束之前** ⇒ ⇒ 增量更新是真的，不是最后一次性画。
    expect(firstFrameAfter).toBeGreaterThan(0);
    expect(firstFrameAfter).toBeLessThan(2);

    render(<OpenUiSurface response={text} />);
    expect(screen.getByTestId('openui-task-card')).toBeTruthy();
    expect(screen.getByText('Ship the release')).toBeTruthy();

    // 请求走的是**端脑那条路径**。
    expect(calls[0].url).toContain('/shadow/v1/conversations/conv-1/ag-ui:stream');
  });

  it('AgentStatusIndicator：同样由线缆驱动 ⇒ ⇒ 画出那一枚', async () => {
    const program = 'root = AgentStatusIndicator("prefrontal", "thinking", "working")';
    const { fetchImpl } = fakeFetch(aguiFrames([program]));
    const client = new AguiClient({
      baseUrl: 'http://127.0.0.1:8787',
      readHeaders: async () => ({}),
      fetchImpl,
    });
    let text = '';
    await runAguiTurn(
      client,
      { conversationId: 'conv-2', content: [{ type: 'text', text: '前额叶在干嘛' }] },
      {
        onTextDelta: (delta) => {
          text += delta;
        },
        onToolCall: async () => {
          throw new Error('this turn must not call a tool');
        },
        onToolFailed: () => {},
        onToolResult: () => {},
      },
    );
    render(<OpenUiSurface response={text} />);
    expect(screen.getByTestId('openui-agent-status')).toBeTruthy();
    expect(screen.getByText('prefrontal')).toBeTruthy();
  });

  it('OpenUI 模式 ⇒ ⇒ 官方提示词随**那一轮的用户内容**发出去', async () => {
    const { fetchImpl, calls } = fakeFetch(aguiFrames(['root = TaskCard("x")']));
    const client = new AguiClient({
      baseUrl: 'http://127.0.0.1:8787',
      readHeaders: async () => ({}),
      fetchImpl,
    });
    await runAguiTurn(
      client,
      {
        conversationId: 'conv-3',
        content: [
          { type: 'text', text: openUiTurnInstruction('p') },
          { type: 'text', text: '这个任务怎么样了' },
        ],
      },
      {
        onTextDelta: () => {},
        onToolCall: async () => {
          throw new Error('this turn must not call a tool');
        },
        onToolFailed: () => {},
        onToolResult: () => {},
      },
    );
    const sent = JSON.parse(calls[0].body);
    expect(sent.messages[0].content[0].text).toContain('openui-lang');
    expect(sent.messages[0].content[0].text).toContain('TaskCard(title: string');
    expect(sent.messages[0].content[1].text).toBe('这个任务怎么样了');
  });
});
