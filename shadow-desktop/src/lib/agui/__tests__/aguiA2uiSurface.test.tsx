// @vitest-environment jsdom
/**
 * **AG-UI 承载的那块面 ⇒ 用户真的看见它**（端到端那一跳的**客户端侧**）。
 *
 * ## 这一格为什么之前没人钉
 *
 * ⚠️ 端脑那侧第三刀钉死了「真 HTTP ＋ 真 SSE ⇒ 流里真有一条 activity」
 * ⇒ ⇒ 但那格量的是「**端脑真的吐了面**」
 * ⇒ ⇒ **不是**「客户端画出来了」⇒ ⇒ 客户端这一跳一直是空的：
 * · `aguiA2uiActivity.test.ts` ⇒ 只到「ops 非空」（**没有 DOM**）；
 * · `a2ui.inline.test.tsx` ⇒ 走的是**客户端工具结果**那条路（A2A 形状），
 *   **不是** AG-UI 承载那条路（官方 `ACTIVITY_SNAPSHOT`）。
 *
 * ⚠️ 而用户的裁决是「**agui 主要是对用户**」⇒ ⇒ 「用户看得见」这一格
 * 恰恰是承重的那一格 ⇒ ⇒ 它不红，谁都以为通了。
 *
 * ## 这一格钉的四件事
 *
 * ❶ **逐字契约** ⇒ 官方 SDK 真的建出面（surface 在、root 在、组件在）；
 * ❷ **DOM** ⇒ 用户看见的是那张**任务卡**（`写周报`），不是一块空面板；
 * ❸ **走的是生产那一圈**（`AguiClient` → `AguiDriver` → `runAguiTurn`）
 *    ⇒ ⇒ 不是「直接调 `a2uiOpsFromEvent`」那种自造捷径；
 * ❹ **零翻译** ⇒ 契约里的 `content` 逐字就是喂进官方 SDK 的那批消息。
 *
 * ## ⚠️ 为什么「DOM」这一格不是多余的
 *
 * 官方 SDK 在 `allowUnknownElements: true` 下会把**不认识**的组件降级成
 * 占位 ⇒ ⇒ 「面出来了、卡片是空的」⇒ ⇒ **失败长得像成功**。
 * ⇒ ⇒ 所以判据必须断言**卡片真的画出来了**（`a2ui-task-card` ＋ 标题文字），
 * 而不是只断言「surface 非空」。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

import { AguiClient } from '../client';
import { runAguiTurn } from '../conversationTurn';
import { A2uiOpsSurface } from '../../../components/chat/A2uiToolSurface';
import { surfaceFromMessages } from '../../a2uiProtocol';
import { a2uiOpsFromEvent } from '../a2uiActivity';
import type { AguiEvent } from '../types';

/**
 * **发布的契约**（官方 `ACTIVITY_SNAPSHOT` 的形状）——
 * 与端脑仓那份**逐字一致**（父仓 `scripts/check-agui-a2ui-wire.mjs` 钉着）。
 *
 * ⚠️ 这里读的是**仓里那一份文件** ⇒ ⇒ 契约漂了 ⇒ ⇒ 两端一起漂 ⇒ ⇒
 * 判据跟着漂 ⇒ ⇒ 所以父仓那道闸才是「漂了会红」的那一格。
 */
const contract = JSON.parse(
  readFileSync(
    resolve(process.cwd(), 'src/lib/agui/__tests__/fixtures/agui_activity_v1.json'),
    'utf8',
  ),
) as AguiEvent & { content: unknown[] };

/** 生产那个 SSE 帧形状（`data:` 一行一帧，端脑只发 `data:`）。 */
function frame(event: unknown): string {
  return 'data:' + JSON.stringify(event) + '\n\n';
}

/** 真客户端（假 fetch，但**走的是生产那一圈**）。 */
function makeClient(chunks: string[]) {
  const encoder = new TextEncoder();
  let i = 0;
  const body = {
    getReader() {
      return {
        read: async () =>
          i < chunks.length
            ? { done: false, value: encoder.encode(chunks[i++]) }
            : { done: true, value: undefined },
      };
    },
  };
  const fetchImpl = (async () =>
    ({
      ok: true,
      status: 200,
      statusText: 'test',
      text: async () => '',
      body,
    }) as unknown as Response) as unknown as typeof fetch;
  return new AguiClient({
    baseUrl: 'http://127.0.0.1:8787',
    readHeaders: async () => ({}),
    fetchImpl,
  });
}

/** 端脑那圈帧：run 开始 → 面 → 收口。 */
function brainFrames(): string[] {
  return [
    frame({
      type: 'RUN_STARTED',
      threadId: 't',
      runId: 'r1',
      timestamp: 1,
      protocolVersion: '1.0',
    }),
    frame(contract),
    frame({ type: 'RUN_FINISHED', threadId: 't', runId: 'r1' }),
  ];
}

describe('AG-UI 承载的那块面 ⇒ 用户看得见', () => {
  it('❶ 逐字契约 ⇒ 官方 SDK 建出面（不是空壳）', () => {
    const ops = a2uiOpsFromEvent(contract);
    expect(ops).not.toBeNull();
    expect(ops).toHaveLength(1);
    // ⚠️ **零翻译** ⇒ 喂进官方 SDK 的就是契约里那一条，一个字没改。
    expect(ops![0]).toBe(contract.content[0]);

    const surface = surfaceFromMessages(ops!);
    expect(surface).not.toBeNull();
    expect(surface!.id).toBe('shadow.tasks');
    expect(surface!.rootId).toBe('root');
    // ⚠️ **组件树真的在** ⇒ root + title + task0 三个。
    expect(surface!.componentsModel.getAll().size).toBe(3);
  });

  it('❷ **DOM**：用户看见的是那张任务卡（不是一块空面板）', async () => {
    const ops = a2uiOpsFromEvent(contract)!;
    render(<A2uiOpsSurface messages={ops} />);

    // ⚠️ **外框在**（AG-UI 承载那一档自己的 testid）。
    await waitFor(() => expect(screen.getByTestId('a2ui-agui-surface')).toBeTruthy());
    // ⚠️ **卡片真的画出来了** ⇒ 这一格才是「用户看得见」的重量所在。
    await waitFor(() => expect(screen.getByTestId('a2ui-task-card')).toBeTruthy());
    expect(screen.getByText('写周报')).toBeTruthy();
    expect(screen.getByText('本周进展汇总')).toBeTruthy();
    // ⚠️ **状态原样显示**（协议值不翻译）。
    expect(screen.getByTestId('a2ui-task-status').textContent).toBe('in_progress');
    // ⚠️ **不许降级成占位** ⇒ 「面出来了、卡片是空的」＝失败长得像成功。
    expect(screen.queryByTestId('a2ui-unknown-component')).toBeNull();
  });

  it('❸ **走生产那一圈**（客户端 → driver → turn）⇒ 面照样交到界面手上', async () => {
    const client = makeClient(brainFrames());
    const delivered: { ops: unknown[]; messageId: string }[] = [];

    const res = await runAguiTurn(
      client,
      { conversationId: 'c1', content: [{ type: 'text', text: 'a2ui:tasks' }] },
      {
        onTextDelta: () => {},
        onToolCall: async () => ({ ok: true, content: '' }),
        onToolFailed: () => {},
        onToolResult: () => {},
        onA2uiSurface: (ops, messageId) => {
          delivered.push({ ops, messageId });
        },
      },
    );

    // ⚠️ **面真的走过 driver ⇒ 交到界面那一层了**。
    expect(res.surfaces).toHaveLength(1);
    expect(delivered).toHaveLength(1);
    expect(delivered[0].messageId).toBe('a2ui-surface-shadow.tasks');
    // ⚠️ **逐字** ⇒ 界面拿到的那批 ops 就是契约里那一条。
    //
    // ⚠️ **为什么不是 toBe** ⇒ ⇒ 这一格过了 SSE 序列化（JSON.stringify →
    // JSON.parse）⇒ ⇒ 拿到的是**新对象** ⇒ ⇒ 引用相等必然不成立
    // ⇒ ⇒ 「逐字」这一格该问的是「**值**一字不差吗」⇒ ⇒ 逐字序列化比对。
    expect(delivered[0].ops[0]).toEqual(contract.content[0]);
    expect(JSON.stringify(delivered[0].ops[0])).toBe(JSON.stringify(contract.content[0]));
  });

  it('❹ **只有面、没有话**也算一轮有答案（面不许被吞掉）', async () => {
    const client = makeClient(brainFrames());
    const res = await runAguiTurn(
      client,
      { conversationId: 'c1', content: [{ type: 'text', text: 'a2ui:tasks' }] },
      {
        onTextDelta: () => {},
        onToolCall: async () => ({ ok: true, content: '' }),
        onToolFailed: () => {},
        onToolResult: () => {},
      },
    );
    // ⚠️ 这一轮**一个字都没有** ⇒ 但面在 ⇒ ⇒ 不是「空回复」。
    expect(res.text).toBe('');
    expect(res.surfaces).toHaveLength(1);
  });
});
