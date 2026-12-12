// @vitest-environment jsdom
/**
 * **OpenUI Lang 协议产线率 ＋ 流式首帧** —— 真模型 ＋ 真 AG-UI 线缆 ＋ 真客户端。
 *
 * ## 这一族测的是哪一段
 *
 * ⚠️ **测的是「桌面端这一段」**：模型产出的 OpenUI Lang 程序 ⇒ ⇒ 端脑形状的
 * AG-UI SSE 线缆 ⇒ ⇒ **桌面端真链路**（AguiClient → driver → runAguiTurn →
 * 官方流式解析器）⇒ ⇒ 组件树。
 *
 * ⚠️ **为什么中间那段是本机 SSE 服务**：这台机器上的端脑**没有可用 LLM**
 * （/v1/models 每一枚都 supported:false）⇒ ⇒ 端脑发不出「模型产的」AG-UI 帧
 * ⇒ ⇒ 本机服务**替端脑**做两件事：① 调模型；② 把模型的增量**翻成端脑形状
 * 的 AG-UI 帧**（帧形状逐字对着端脑 src/api/shadow/agui.rs）
 * ⇒ ⇒ **模型是真的、线缆是端脑形状的、客户端是生产那一份**。
 *
 * ## 请求面 = 生产那一版
 *
 * ⚠️ **用户轮里带官方提示词**（openUiTurnInstruction）—— 与桌面端生产路径
 * **逐字同形**（AG-UI 请求面没有 system 字段 ⇒ ⇒ 官方提示走「用户轮附加」
 * 这一条路）⇒ ⇒ 测出来的产线率**就是**生产会拿到的那个数。
 *
 * ## 口径
 *
 * · **产线率** ＝「这一次的回复能被官方解析器解出组件树**且**官方解析器零错」
 *   的比例（官方解析器 ＋ 官方 schema ⇒ ⇒ 判据不是我们自己写的）。
 * · **首帧（桌面端这一段）** ＝「第一块增量到达」到「增量组件树第一次有根」
 *   之间的毫秒数（**我们能控制的那一段**）。
 * · **首帧（端到端）** ＝「客户端发出请求」到「组件树第一次有根」之间的毫秒数
 *   （**含模型的等待** ⇒ ⇒ 这一段主要由模型决定）。
 *
 * ## 怎么跑
 *
 *     $env:SHADOW_OPENUI_LIVE = '1'
 *     $env:SHADOW_OPENUI_SAMPLES = '20'      # 可选，默认 20
 *     $env:SHADOW_OPENUI_REPORT  = '<报告落点.json>'   # 可选
 *     pnpm vitest run src/lib/openui/__tests__/openui.protocolRate.live.test.ts
 *
 * ⚠️ **没设环境变量就整组跳过** ⇒ ⇒ 常规 vitest run 不受影响。
 * ⚠️ **模型凭据从本机 ~/.shadow/providers.json 读**（桌面端自己那份配置）
 * ⇒ ⇒ **不落仓库、不打日志**。
 */
import { describe, it, expect } from 'vitest';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { AguiClient } from '../../agui/client';
import { runAguiTurn } from '../../agui/conversationTurn';
import { OpenUiProgramStream, openUiTurnInstruction } from '../program';

const LIVE = process.env.SHADOW_OPENUI_LIVE === '1';
const SAMPLES = Number(process.env.SHADOW_OPENUI_SAMPLES ?? '20');
const REPORT =
  process.env.SHADOW_OPENUI_REPORT ?? join(homedir(), '.shadow', 'openui-protocol-rate.json');

/** 样本：任务那一族 ＋ 叶区状态那一族（两个组件都要被问到）。 */
const ASKS: string[] = [
  '帮我建一个任务：明天上午把发布说明写完，优先级高',
  '把「修掉登录页那个白屏」记成一个待办，状态是进行中',
  '我现在有哪些待办？给我看最重要的那一条',
  '前额叶现在在做什么？给我看它的状态',
  '海马体那边跑得怎么样？显示一下状态',
  '颞叶是不是卡住了？看看它现在的状态和一句话说明',
  '记一个任务：下周把回归测试补齐，中等优先级',
  '把「给客户发报价单」列为逾期任务',
  '端脑的叶区现在谁在干活？给我看状态',
  '列一个任务：更新依赖版本，低优先级',
];

/** 端脑那个系统提示词的**基线**（桌面端 composeSystemPrompt 的那一族）。 */
const BASELINE_SYSTEM = 'You are the shadow assistant.';

interface ProviderConfig {
  base_url: string;
  api_key: string;
  selected_model: string;
}

function readProvider(): ProviderConfig | null {
  const path = join(homedir(), '.shadow', 'providers.json');
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    const providers = Array.isArray(raw)
      ? (raw as unknown as ProviderConfig[])
      : [raw as unknown as ProviderConfig];
    const hit = providers.find(
      (p) =>
        p && typeof p.base_url === 'string' && typeof p.api_key === 'string' && p.api_key.length > 0,
    );
    return hit ?? null;
  } catch {
    return null;
  }
}

/** 端脑形状的 AG-UI 帧（**逐字**对着端脑 src/api/shadow/agui.rs）。 */
function frame(event: Record<string, unknown>): string {
  return 'data:' + JSON.stringify(event) + '\n\n';
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

/** AG-UI 的 ContentPart[] ⇒ ⇒ 模型看得懂的 user 文本（**逐字**照生产那一份）。 */
function aguiContentToText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => {
      const p = part as { type?: string; text?: unknown };
      return p && p.type === 'text' && typeof p.text === 'string' ? p.text : '';
    })
    .filter((text) => text.length > 0)
    .join('\n');
}

interface SampleReading {
  ask: string;
  ok: boolean;
  errorCount: number;
  rootType: string | null;
  replyChars: number;
  ttftMs: number | null;
  firstFrameFromFirstDeltaMs: number | null;
  firstFrameFromRequestMs: number | null;
  raw: string;
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(Math.max(rank, 0), sorted.length - 1)] ?? null;
}

describe.skipIf(!LIVE)('OpenUI Lang 协议产线率 ＋ 流式首帧（真模型 ＋ 真 AG-UI 线缆）', () => {
  it('样本逐条跑 ⇒ ⇒ 给出产线率与首帧读数', async () => {
    const provider = readProvider();
    expect(provider, 'providers.json 里没有可用的云供应商 ⇒ ⇒ 测不了').not.toBeNull();
    const cfg = provider!;

    // ⚠️ **本机 SSE 服务**：替端脑调模型 ＋ 把模型的增量**翻成端脑形状的帧**。
    const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
      const body = await readBody(req);
      let userText = '';
      try {
        const parsed = JSON.parse(body) as { messages?: { content?: unknown }[] };
        userText = aguiContentToText(parsed.messages?.[0]?.content);
      } catch {
        userText = '';
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      });
      res.write(frame({ type: 'RUN_STARTED', threadId: 't', runId: 'r', protocolVersion: '1.0' }));
      res.write(frame({ type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' }));
      try {
        const upstream = await fetch(cfg.base_url + '/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + cfg.api_key,
          },
          body: JSON.stringify({
            model: cfg.selected_model,
            stream: true,
            messages: [
              { role: 'system', content: BASELINE_SYSTEM },
              { role: 'user', content: userText },
            ],
          }),
        });
        if (!upstream.ok || !upstream.body) {
          res.write(frame({ type: 'RUN_ERROR', message: 'model HTTP ' + upstream.status }));
          res.end();
          return;
        }
        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          buffer += decoder.decode(chunk.value, { stream: true });
          let idx = buffer.indexOf('\n');
          while (idx >= 0) {
            const line = buffer.slice(0, idx).replace(/\r$/, '').trim();
            buffer = buffer.slice(idx + 1);
            idx = buffer.indexOf('\n');
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (payload === '[DONE]') continue;
            let parsed: any;
            try {
              parsed = JSON.parse(payload);
            } catch {
              continue;
            }
            const content = parsed?.choices?.[0]?.delta?.content;
            if (typeof content === 'string' && content.length > 0) {
              res.write(frame({ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: content }));
            }
          }
        }
      } catch (error) {
        res.write(frame({ type: 'RUN_ERROR', message: String(error) }));
        res.end();
        return;
      }
      res.write(frame({ type: 'TEXT_MESSAGE_END', messageId: 'm1' }));
      res.write(frame({ type: 'RUN_FINISHED', threadId: 't', runId: 'r' }));
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    const readings: SampleReading[] = [];
    for (let i = 0; i < SAMPLES; i += 1) {
      const ask = ASKS[i % ASKS.length]!;
      // ⚠️ **生产形状**：用户轮 = 官方提示词（openUiTurnInstruction）＋ 用户的那句。
      const client = new AguiClient({
        baseUrl: 'http://127.0.0.1:' + port,
        readHeaders: async () => ({}),
      });
      const stream = new OpenUiProgramStream();
      let firstFrameAt: number | null = null;
      let firstDeltaAt: number | null = null;
      let reply = '';
      const requestAt = Date.now();
      await runAguiTurn(
        client,
        {
          conversationId: 'c1',
          content: [
            { type: 'text', text: openUiTurnInstruction(BASELINE_SYSTEM) },
            { type: 'text', text: ask },
          ],
        },
        {
          onTextDelta: (delta) => {
            reply += delta;
            if (firstDeltaAt === null) firstDeltaAt = Date.now();
            const snap = stream.push(delta);
            if (firstFrameAt === null && snap.root) firstFrameAt = Date.now();
          },
          onToolCall: async () => {
            throw new Error('模型不该点设备工具');
          },
          onToolFailed: () => {},
          onToolResult: () => {},
        },
      );
      const final = stream.finish();
      readings.push({
        ask,
        ok: final.root !== null && final.meta.errors.length === 0,
        errorCount: final.meta.errors.length,
        rootType: final.root ? final.root.typeName : null,
        replyChars: reply.length,
        ttftMs: firstDeltaAt !== null ? firstDeltaAt - requestAt : null,
        firstFrameFromFirstDeltaMs:
          firstFrameAt !== null && firstDeltaAt !== null ? firstFrameAt - firstDeltaAt : null,
        firstFrameFromRequestMs: firstFrameAt !== null ? firstFrameAt - requestAt : null,
        raw: reply.slice(0, 600),
      });
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));

    // —— 汇总 ——
    const okCount = readings.filter((r) => r.ok).length;
    const rate = readings.length > 0 ? okCount / readings.length : 0;
    const firstFrameValues = readings
      .map((r) => r.firstFrameFromFirstDeltaMs)
      .filter((v): v is number => typeof v === 'number');
    const e2eValues = readings
      .map((r) => r.firstFrameFromRequestMs)
      .filter((v): v is number => typeof v === 'number');
    const ttftValues = readings
      .map((r) => r.ttftMs)
      .filter((v): v is number => typeof v === 'number');
    const byRoot: Record<string, number> = {};
    for (const r of readings) {
      const key = r.rootType ?? 'none';
      byRoot[key] = (byRoot[key] ?? 0) + 1;
    }

    const report = {
      samples: readings.length,
      okCount,
      protocolRate: rate,
      rootTypes: byRoot,
      firstFrameFromFirstDeltaMs: {
        p50: percentile(firstFrameValues, 50),
        p90: percentile(firstFrameValues, 90),
        max: firstFrameValues.length ? Math.max(...firstFrameValues) : null,
      },
      firstFrameFromRequestMs: {
        p50: percentile(e2eValues, 50),
        p90: percentile(e2eValues, 90),
      },
      modelTtftMs: {
        p50: percentile(ttftValues, 50),
        p90: percentile(ttftValues, 90),
      },
      readings,
    };
    try {
      writeFileSync(REPORT, JSON.stringify(report, null, 2), 'utf8');
    } catch {
      /* 报告落点写不了 ⇒ ⇒ 读数仍在控制台 */
    }
    console.log('OPENUI_PROTOCOL_RATE ' + JSON.stringify(report, null, 2));

    // ⚠️ **停止线**：产线率 < 80% ⇒ ⇒ 这一族**停** ⇒ ⇒ 报证据（不是悄悄放过）。
    expect(rate, '产线率低于 80% ⇒ ⇒ 按约定停在这里（证据见报告）').toBeGreaterThanOrEqual(0.8);
  }, 900000);
});
