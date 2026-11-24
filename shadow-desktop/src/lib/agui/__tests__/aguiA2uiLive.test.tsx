// @vitest-environment jsdom
/**
 * **AG-UI 那块面 ⇒ 真端脑 ⇒ 真客户端 ⇒ 真 DOM**（活体那一格）。
 *
 * ## 这一格补的是哪一格
 *
 * · 第三刀：端脑**真 HTTP ＋ 真 SSE** ⇒ 流里真有一条 activity（**端脑侧**）。
 * · 第四刀：官方 SDK ⇒ DOM 里那张卡画出来了（**用夹具**）。
 *
 * ⇒ ⇒ **两半之间那根线没人拉过** ⇒ ⇒ 「端脑吐出来的面」与「客户端画出来的
 * 面」**从没在同一个进程里对过账** ⇒ ⇒ 而 `a2ui.live.test.tsx` 的头里
 * 逐字写着这一格**欠着**（「内联承载那一格的活体证据欠着」）。
 *
 * ⚠️ **失败长得像成功，这一格最爱**：端脑吐面那一跳若断了 ⇒ ⇒ 界面**只是
 * 少了一块面板** ⇒ ⇒ 用户看到的是「它没给我看板」⇒ ⇒ 没有任何报错。
 *
 * ## 这一格钉的四件事
 *
 * ❶ **真端脑真吐面**（真 HTTP ＋ 真 SSE ＋ **真任务表**）⇒ ⇒ 恰好一条
 *    `ACTIVITY_SNAPSHOT`，逐字是官方那五个字段。
 * ❷ **逐字对账** ⇒ ⇒ 真进程产出的**那张卡**与仓里那份**发布的契约**那张卡
 *    一字不差（只许 `id`／`title` 不同 —— 那是活体数据与本次建的探针）。
 * ❸ **走生产那一圈**（`AguiClient` → `AguiDriver` → `runAguiTurn`）
 *    ⇒ ⇒ 面交到界面手上（**不许**被这一轮的成败吞掉）。
 * ❹ **DOM** ⇒ ⇒ 用户看见的是**那张真任务卡**（我建的那条），不是一块空面板、
 *    也不是一个降级占位。
 *
 * ## ⚠️ 为什么它**默认跳过**
 *
 * 没设 `AGUI_LIVE_URL` / `AGUI_LIVE_KEY` / `AGUI_LIVE_ADMIN_TOKEN`
 * ⇒ ⇒ 整组跳过 ⇒ ⇒ CI 与全量跑不受影响 ⇒ ⇒ **不许**让「端脑没起」变成一条红。
 *
 * ## ⚠️ 为什么它**要求那一轮结束得掉**
 *
 * ❶ jsdom 下的 `fetch` 是 undici 那份 ⇒ ⇒ **不能**喂它一个 jsdom 的
 *    `AbortSignal` ⇒ ⇒ 「读到面就收流」这条路在**这个环境**里走不通
 *    ⇒ ⇒ 那一圈（生产那一圈）必然**等这一轮结束**。
 * ❷ 于是**默认模型那档必须是「结束得掉」的**：默认那档 `llm/Qwen` 是个
 *    **目录**（不是模型、**没有引擎**）⇒ ⇒ 回合**秒失败** ⇒ ⇒ 读数
 *    60 毫秒内拿到（⚠️ 而**面**在 15 毫秒就到了 ⇒ ⇒ 面与模型彻底解耦）。
 * ❸ ⚠️ 若把默认模型换成**真模型**（本地 candle 在 CPU 上一轮要几分钟 ⇒ ⇒
 *    没有 max_tokens）⇒ ⇒ 这一格会**超时** ⇒ ⇒ **那是模型太慢，不是面
 *    出问题** ⇒ ⇒ 父仓那个包装脚本会**先把默认模型钉回**那一档。
 *
 * ## 怎么跑
 *
 * ```powershell
 * # ① 起一台**回环**端脑（脚本自己管钥匙：只写文件、不打印）
 * pwsh -NoProfile -File scripts\start-a2ui-live-brain.ps1 -Port 60091
 * # ② 跑活体判据（**它自己会先把默认模型钉到「结束得掉」那一档**）
 * pwsh -NoProfile -File scripts\run-agui-a2ui-live.ps1 -Port 60091
 * # ③ 验完**立刻停**（这台在局域网里是敞着的）
 * pwsh -NoProfile -File scripts\start-a2ui-live-brain.ps1 -Stop
 * ```
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

import { AguiClient } from '../client';
import { runAguiTurn } from '../conversationTurn';
import { buildAguiUserParts } from '../bridge';
import { A2uiOpsSurface } from '../../../components/chat/A2uiToolSurface';
import type { A2uiMessage } from '../../a2uiProtocol';
import type { AguiEvent } from '../types';

const LIVE_URL = process.env.AGUI_LIVE_URL;
const LIVE_KEY = process.env.AGUI_LIVE_KEY;
const LIVE_ADMIN = process.env.AGUI_LIVE_ADMIN_TOKEN;

const live = Boolean(LIVE_URL && LIVE_KEY && LIVE_ADMIN);

function base(): string {
  return (LIVE_URL ?? '').replace(/\/+$/, '');
}

/** 仓里那份**发布的契约**（官方 `ACTIVITY_SNAPSHOT` 的形状）。 */
const contract = JSON.parse(
  readFileSync(
    resolve(process.cwd(), 'src/lib/agui/__tests__/fixtures/agui_activity_v1.json'),
    'utf8',
  ),
) as {
  content: [
    {
      version: string;
      createSurface: {
        surfaceId: string;
        catalogId: string;
        components: Record<string, unknown>[];
      };
    },
  ];
};

/** 契约里那张卡（逐字对账的**参照物**）。 */
const contractCard = contract.content[0].createSurface.components.find(
  (c) => c.component === 'TaskCard',
) as Record<string, unknown>;

async function createConversation(): Promise<string> {
  const resp = await fetch(base() + '/shadow/v1/conversations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shadow-Key': LIVE_KEY! },
    body: '{}',
  });
  if (!resp.ok) {
    throw new Error('建会话失败：HTTP ' + resp.status + ' ' + (await resp.text().catch(() => '')));
  }
  const body = (await resp.json()) as { id?: string };
  if (!body.id) throw new Error('建会话失败：响应里没有 id');
  return body.id;
}

async function deleteConversation(id: string): Promise<void> {
  await fetch(base() + '/shadow/v1/conversations/' + encodeURIComponent(id), {
    method: 'DELETE',
    headers: { 'X-Admin-Token': LIVE_ADMIN! },
  }).catch(() => undefined);
}

/**
 * 种一条**真**任务 ⇒ ⇒ 面里那张卡有**活的数据**（不是录下来的字节）。
 *
 * ⚠️ **状态要补一次**：`CreateTaskRequest` **没有 status 字段** ⇒ ⇒ 建出来
 * 的是 `Pending` ⇒ ⇒ 契约那张卡是 `in_progress` ⇒ ⇒ 逐字对账前先改状态。
 * ⚠️ `TaskStatus` **没有 serde rename** ⇒ ⇒ 线上那个词是 `"InProgress"`
 * （PascalCase）⇒ ⇒ 小写的 `in_progress` 会被 serde 拒掉。
 */
async function seedTask(title: string): Promise<string> {
  const resp = await fetch(base() + '/api/telencephalon/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': LIVE_ADMIN! },
    body: JSON.stringify({
      title,
      description: '本周进展汇总',
      priority: 'high',
      tags: ['agui-a2ui-live'],
    }),
  });
  if (!resp.ok) {
    throw new Error('建任务失败：HTTP ' + resp.status + ' ' + (await resp.text().catch(() => '')));
  }
  const task = (await resp.json()) as { id?: string };
  if (!task.id) throw new Error('建任务失败：响应里没有 id');

  const st = await fetch(
    base() + '/api/telencephalon/tasks/' + encodeURIComponent(task.id) + '/status',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Token': LIVE_ADMIN! },
      body: JSON.stringify({ status: 'InProgress' }),
    },
  );
  if (!st.ok) {
    throw new Error('改状态失败：HTTP ' + st.status + ' ' + (await st.text().catch(() => '')));
  }
  return task.id;
}

async function deleteTask(id: string): Promise<void> {
  await fetch(base() + '/api/telencephalon/tasks/' + encodeURIComponent(id), {
    method: 'DELETE',
    headers: { 'X-Admin-Token': LIVE_ADMIN! },
  }).catch(() => undefined);
}

describe.skipIf(!live)('AG-UI 承载的那块面 ⇒ 真端脑 ⇒ 真 DOM', () => {
  it(
    '❶❷❸❹ 真端脑吐的面 ⇒ 真客户端吃下 ⇒ DOM 里那张卡真的画出来',
    async () => {
      const title = '活体联调探针 ' + Date.now();
      let convId = '';
      let taskId = '';
      try {
        convId = await createConversation();
        taskId = await seedTask(title);

        // ── ❶ **真流**里那块面（真 HTTP ＋ 真 SSE ＋ 真任务表）──────
        const client = new AguiClient({
          baseUrl: base(),
          readHeaders: async () => ({ 'X-Shadow-Key': LIVE_KEY! }),
        });
        const events: AguiEvent[] = [];
        for await (const ev of client.streamTurn(convId, {
          messages: [{ role: 'user', content: buildAguiUserParts('a2ui:tasks') }],
        })) {
          events.push(ev);
        }

        const activities = events.filter((e) => e.type === 'ACTIVITY_SNAPSHOT');
        // ⚠️ **恰好一条** ⇒ 两条 ⇒ 客户端会画两次。
        expect(activities).toHaveLength(1);
        const activity = activities[0] as unknown as Record<string, unknown>;
        // ⚠️ **官方那五个字段**，一个不多一个不少。
        expect(Object.keys(activity).sort()).toEqual(
          ['activityType', 'content', 'messageId', 'replace', 'type'].sort(),
        );
        expect(activity.messageId).toBe('a2ui-surface-shadow.tasks');
        expect(activity.activityType).toBe('a2ui-surface');
        expect(activity.replace).toBe(true);

        // ── ❷ **逐字对账**：真进程产出的那张卡 == 发布的契约那张卡 ──────
        const content = activity.content as typeof contract.content;
        expect(content).toHaveLength(1);
        expect(content[0].version).toBe('1.0');
        expect(content[0].createSurface.surfaceId).toBe('shadow.tasks');
        expect(content[0].createSurface.catalogId).toBe(
          contract.content[0].createSurface.catalogId,
        );

        const card = content[0].createSurface.components.find(
          (c) => c.component === 'TaskCard' && c.title === title,
        ) as Record<string, unknown> | undefined;
        expect(card, '真端脑的任务表里那张卡（' + title + '）没进面').toBeTruthy();
        // ⚠️ **除 `id`／`title` 外一字不差**（id 是这次的位置、title 是活体数据）。
        const strip = (c: Record<string, unknown>) => {
          const { id: _id, title: _title, ...rest } = c;
          return rest;
        };
        expect(strip(card!)).toEqual(strip(contractCard));

        // ── ❸ **走生产那一圈** ⇒ 面交到界面手上 ─────────────────────
        const delivered: { ops: A2uiMessage[]; messageId: string }[] = [];
        let turnError: unknown = null;
        try {
          await runAguiTurn(
            client,
            { conversationId: convId, content: buildAguiUserParts('a2ui:tasks') },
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
        } catch (e) {
          turnError = e;
        }
        // ⚠️ **面交到了** ⇒ 无论这一轮后来成没成（成没成都得**如实**：
        // 失败 ⇒ 抛（下面那个 catch 就是证据）⇒ ⇒ 绝不把半截当成功）。
        expect(delivered).toHaveLength(1);
        expect(delivered[0].messageId).toBe('a2ui-surface-shadow.tasks');
        // ⚠️ **不许**是空面 ⇒ 「面出来了、内容是空的」＝失败长得像成功。
        expect((delivered[0].ops[0] as { createSurface?: unknown }).createSurface).toBeTruthy();

        // ── ❹ **DOM** ⇒ 用户看见的是那张**真**任务卡 ──────────────────
        render(<A2uiOpsSurface messages={delivered[0].ops} />);
        await waitFor(() => expect(screen.getByTestId('a2ui-agui-surface')).toBeTruthy());
        await waitFor(() => expect(screen.getByTestId('a2ui-task-card')).toBeTruthy());
        expect(screen.getByText(title)).toBeTruthy();
        expect(screen.getByText('本周进展汇总')).toBeTruthy();
        expect(screen.getByTestId('a2ui-task-status').textContent).toBe('in_progress');
        // ⚠️ **不许降级成占位** ⇒ 「面出来了、卡片是空的」＝失败长得像成功。
        expect(screen.queryByTestId('a2ui-unknown-component')).toBeNull();

        // 收尾自陈：这一轮到底成没成（**不许**糊过去）。
        if (turnError) {
          // eslint-disable-next-line no-console
          console.log(
            '[agui-a2ui-live] 这一轮随后失败了（面已经交到界面手上）：',
            String(turnError),
          );
        }
      } finally {
        if (taskId) await deleteTask(taskId);
        if (convId) await deleteConversation(convId);
      }
    },
    120000,
  );
});