// @vitest-environment node
/**
 * 「上一轮那张图，下一轮也要看得见」—— **客户端这一侧**对着一个活的大脑跑一遍。
 *
 * ## 为什么要有这个文件（2026-12-17 · 桌面端那一半）
 *
 * 仓内单测（`carriedMedia.test.ts`）用的是**假的**取字节器 ⇒ ⇒ 它证明
 * 「接缝的形状对不对」⇒ ⇒ **证明不了**：客户端**真的**会在第二轮把上一轮那张图
 * 再带一次 ⇒ ⇒ 而且大脑**真的**看得见它。
 *
 * ⚠️ **失败长得像成功的那一族**：请求发出去是 200、模型也回话了 ⇒ ⇒
 * 「看着像通了」⇒ ⇒ 但模型看不见图（它答的是文字历史里的东西）⇒ ⇒
 * **必须有一格真读数**。
 *
 * ## 它跑的是什么（与生产逐字同形）
 *
 * · 取字节＝**真的** `documentsClient.download`（资料库那一面）；
 * · 组内容＝**真的** `collectCarriedMedia`（只带图／排除本轮已带／份数与字节预算）；
 * · 发请求＝**真的** `runAguiTurn`（本轮内容 ＋ 前面几轮带过的图）；
 * · 判定＝**真的**模型回的话（对照一组不带图 ⇒ ⇒ 那一组必须答不出图里的字）。
 *
 * ## 怎么跑
 *
 * ```powershell
 * $env:CARRIED_LIVE_URL         = 'http://127.0.0.1:<大脑口>'
 * $env:CARRIED_LIVE_KEY         = '<shadow key>'
 * $env:CARRIED_LIVE_ADMIN_TOKEN = '<admin token>'
 * pnpm vitest run src/lib/agui/__tests__/carriedMedia.live.test.ts
 * ```
 *
 * ⚠️ **颞叶那一档要钉一个带视觉的真模型**（`PATCH /api/encephalon/agents/temporal/config`
 * `{"config":{"model_id":"…"}}`）⇒ ⇒ 本判据**不改**用户的运行时配置
 * （不越权改用户设置）⇒ ⇒ 跑之前请自己钉好。
 *
 * ⚠️ 没设环境变量 ⇒ ⇒ 整组跳过 ⇒ ⇒ CI 与全量跑**不受影响**（不许让「大脑没起」
 * 变成一条红）。
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const LIVE_URL = process.env.CARRIED_LIVE_URL;
const LIVE_KEY = process.env.CARRIED_LIVE_KEY;
const LIVE_ADMIN = process.env.CARRIED_LIVE_ADMIN_TOKEN;

/** ⚠️ node 环境没有 localStorage ⇒ ⇒ admin 那把钥匙递不进去 ⇒ 这里显式注入。 */
vi.mock('../../adminToken', () => ({
  getAdminToken: async () => process.env.CARRIED_LIVE_ADMIN_TOKEN,
  adminHeaders: async () => {
    const token = process.env.CARRIED_LIVE_ADMIN_TOKEN;
    return token ? { 'X-Admin-Token': token } : {};
  },
  __resetAdminTokenCache: () => {},
}));

import { documentsClient } from '../../documentsClient';
import { useEncephalonStore } from '../../../stores/encephalonStore';
import { useIdentityStore } from '../../../stores/identityStore';
import { collectCarriedMedia, priorImageArtifactIds } from '../carriedMedia';
import { runAguiTurn } from '../conversationTurn';
import { AguiClient, buildAguiUserContent } from '../client';

const live = Boolean(LIVE_URL && LIVE_KEY);

/** 那张测试图（蓝车 ＋ 金色轮毂 ＋ 左上角 "TEST CAR"）。 */
const IMAGE_BYTES = new Uint8Array(
  readFileSync(new URL('./fixtures/test-car-wheel.png', import.meta.url)),
);

function base(): string {
  return (LIVE_URL ?? '').replace(/\/+$/, '');
}

/** 建一条**本次运行独有**的会话 ⇒ ⇒ 断言才能精确到「我建的那条」。 */
async function createConversation(): Promise<string> {
  const resp = await fetch(`${base()}/shadow/v1/conversations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shadow-Key': LIVE_KEY! },
    body: '{}',
  });
  if (!resp.ok) {
    throw new Error(`建会话失败：HTTP ${resp.status} ${await resp.text().catch(() => '')}`);
  }
  const body = (await resp.json()) as { id?: string };
  if (!body.id) throw new Error('建会话失败：响应里没有 id');
  return body.id;
}

/** 收尾：只删**本次建的**那些（走 admin 门）。 */
async function deleteConversation(id: string): Promise<void> {
  await fetch(`${base()}/shadow/v1/conversations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'X-Admin-Token': LIVE_ADMIN! },
  }).catch(() => undefined);
}

/** 跑一轮（生产那个驱动），把回话收下来。 */
async function turn(
  client: AguiClient,
  conversationId: string,
  content: ReturnType<typeof buildAguiUserContent>,
  carriedMedia?: ReturnType<typeof buildAguiUserContent>,
): Promise<string> {
  let text = '';
  const result = await runAguiTurn(
    client,
    {
      conversationId,
      content,
      ...(carriedMedia ? { carriedMedia } : {}),
      tools: [],
    },
    {
      onTextDelta: (_delta, accumulated) => {
        text = accumulated;
      },
      onToolCall: async () => ({
        ok: false,
        content: '',
        error: '本判据不带设备工具',
      }),
      onToolFailed: () => {},
      onToolResult: () => {},
    },
  );
  return result.text || text;
}

/** 那张图里**猜不出来**的字（模型看不见图 ⇒ ⇒ 它说不出来）。 */
const IMAGE_ONLY_TEXT = /TEST\s*CAR/i;
/** 那张图里**独有的颜色**（金色轮毂）—— 看得见图才答得出。 */
const HUB_COLOR = /黄色|金色|金黄|yellow|gold/i;

describe.skipIf(!live)('带过的图 —— 对着活的大脑（live）', () => {
  let artifactId = '';
  const created: string[] = [];

  beforeAll(async () => {
    // ⚠️ **store 是客户端那一侧的真相源** ⇒ ⇒ 这里喂真的地址与钥匙。
    useEncephalonStore.setState({
      connection: {
        baseUrl: base(),
        apiKey: LIVE_KEY!,
        userConfigured: true,
      },
    });
    useIdentityStore.setState({ tenantId: 'default' });

    // ⚠️ **客户端归档那张图**（生产那一步：发出去的同时归档到资料库）。
    const doc = await documentsClient.upload({
      name: 'test-car-wheel.png',
      bytes: IMAGE_BYTES,
      mime: 'image/png',
      kind: 'artifact',
      source: 'chat_attachment',
    });
    artifactId = doc.id;
  });

  afterAll(async () => {
    for (const id of created) await deleteConversation(id);
  });

  it('❶ 资料库往返：取回来的字节与原图**逐字节相同**', async () => {
    expect(artifactId).toBeTruthy();
    const back = await documentsClient.download(artifactId);
    expect(back.bytes.length).toBe(IMAGE_BYTES.length);
    expect(Array.from(back.bytes)).toEqual(Array.from(IMAGE_BYTES));
  });

  it('❷ 客户端真的按 artifactId 把那张图取回来，并组成一个 image part', async () => {
    // ⚠️ **生产那一格的形状**：前面几轮的 user 消息带 attachment ⇒ ⇒ 反查出引用。
    const prior = priorImageArtifactIds([
      { id: 'm1', role: 'user', attachments: [{ id: artifactId, type: 'image' }] },
    ]);
    expect(prior).toEqual([artifactId]);

    const carried = await collectCarriedMedia({
      artifactIds: prior,
      fetchBytes: async (id) => {
        const content = await documentsClient.download(id);
        return { bytes: content.bytes, mime: content.mime };
      },
    });
    expect(carried.length).toBe(1);
    const part = carried[0];
    // ⚠️ **显式收窄**（expect 断言不收窄联合类型 ⇒ ⇒ 那样写编译不过）。
    if (!part || part.type !== 'image') {
      throw new Error('产出不是图片 part：' + JSON.stringify(part ?? null));
    }
    expect(part.metadata?.artifactId).toBe(artifactId);
    expect(part.source.type).toBe('data');
    expect(part.source.mimeType).toBe('image/png');
    // ⚠️ **字节真的在**（不是空壳）⇒ ⇒ 这一格不是「形状对、内容空」。
    expect(part.source.value.length).toBeGreaterThan(100);
  });

  it('❸ 第二轮**再带一次** ⇒ ⇒ 模型仍看得见那张图（答得出轮毂颜色）', async () => {
    const client = new AguiClient({
      baseUrl: base(),
      readHeaders: async () => ({ 'X-Shadow-Key': LIVE_KEY! }),
    });
    const convId = await createConversation();
    created.push(convId);

    // ⚠️ **第一轮**：用户发那张图（生产形状：文本 ＋ 内联图片 ＋ 资料库引用）。
    await turn(
      client,
      convId,
      buildAguiUserContent('这是一辆什么车？', [
        {
          mediaType: 'image/png',
          base64: Buffer.from(IMAGE_BYTES).toString('base64'),
          artifactId,
        },
      ]),
    );

    // ⚠️ **第二轮**：只有一句文字 ＋ **再带一次那张图**（这一刀的接缝）。
    const prior = priorImageArtifactIds([
      { id: 'm1', role: 'user', attachments: [{ id: artifactId, type: 'image' }] },
    ]);
    const carried = await collectCarriedMedia({
      artifactIds: prior,
      fetchBytes: async (id) => {
        const content = await documentsClient.download(id);
        return { bytes: content.bytes, mime: content.mime };
      },
    });
    const answer = await turn(
      client,
      convId,
      buildAguiUserContent('它的轮毂呢？'),
      carried,
    );

    // ⚠️ **真读数**：模型答出了那张图里独有的颜色 ⇒ ⇒ 它**看得见**那张图。
    expect(answer).toMatch(HUB_COLOR);
  }, 300_000);

  it('❹ 对照：第二轮**不带图** ⇒ ⇒ 模型答不出图里的字（它看不见）', async () => {
    const client = new AguiClient({
      baseUrl: base(),
      readHeaders: async () => ({ 'X-Shadow-Key': LIVE_KEY! }),
    });
    const convId = await createConversation();
    created.push(convId);

    await turn(
      client,
      convId,
      buildAguiUserContent('这是一辆什么车？', [
        {
          mediaType: 'image/png',
          base64: Buffer.from(IMAGE_BYTES).toString('base64'),
          artifactId,
        },
      ]),
    );

    // ⚠️ **旧行为**：第二轮**只带文字** ⇒ ⇒ 模型看不见那张图 ⇒ ⇒ 它答不出图里的字。
    const answer = await turn(client, convId, buildAguiUserContent('它的轮毂呢？'));

    expect(answer).not.toMatch(IMAGE_ONLY_TEXT);
  }, 300_000);
});
