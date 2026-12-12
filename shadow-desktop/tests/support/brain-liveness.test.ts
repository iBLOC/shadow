// @vitest-environment node
/**
 * **公开健康面探针**的判据 —— 「**两形都认**」这条**必须有承重的用例**。
 *
 * ⚠️ **为什么这一族要有判据** —— 2026-12-09 真机：合约套件把探针**钉死**
 * `/healthz` ⇒ ⇒ 端脑本体那一族**恒 404** ⇒ ⇒ **打包闸只要 60080 上有端脑
 * 就红** ⇒ ⇒ **出不了安装包** ⇒ ⇒ 而那一族与「独立大脑 server」那一族
 * **路径不同** ⇒ ⇒ 修法不是**钉到另一个路径**，而是**两形都认**。
 *
 * ⇒ ⇒ **这条判据盯的就是「回落真的发生了」** ⇒ ⇒ 少一条 ⇒ ⇒ 下一个人
 * 又把它钉回一个路径 ⇒ ⇒ **没人会发现** ⇒ ⇒ **恒绿**。
 *
 * ⚠️ **真 HTTP** —— 用 `node:http` 起**真**假端脑（不是 mock fetch）⇒ ⇒
 * 判的是**探针真打出去**的那条路。
 */
import { describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { brainGetFirst } from './brain-api';
import { BRAIN_LIVENESS_PATHS } from './brain-liveness';

type Route = { status: number; body: string };

/** 起一台**真**的假端脑（路由表＝路径 → 状态码＋回包）。 */
function startFakeBrain(routes: Record<string, Route>) {
  const server = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    const hit = routes[path];
    if (!hit) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
      return;
    }
    res.writeHead(hit.status, { 'content-type': 'application/json' });
    res.end(hit.body);
  });
  return new Promise<{ base: string; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as AddressInfo).port;
      resolve({
        base: `http://127.0.0.1:${port}`,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
  });
}

describe('公开健康面探针（两形都认）', () => {
  it('独立大脑 server 那一形：/healthz 200 ⇒ ⇒ 命中它，且**不**再探第二面', async () => {
    const s = await startFakeBrain({ '/healthz': { status: 200, body: '{"status":"healthy"}' } });
    try {
      const r = await brainGetFirst(BRAIN_LIVENESS_PATHS, s.base);
      expect(r.hit?.path).toBe('/healthz');
      expect(r.hit?.status).toBe(200);
      // ⚠️ **负控**：命中了就**不许**再往下探（否则多打一发）
      expect(r.tried).toHaveLength(1);
    } finally {
      await s.close();
    }
  });

  it('端脑本体那一形：/healthz 404 ⇒ ⇒ **回落**到 /.well-known/agent.json', async () => {
    const s = await startFakeBrain({ '/.well-known/agent.json': { status: 200, body: '{"name":"telencephalon"}' } });
    try {
      const r = await brainGetFirst(BRAIN_LIVENESS_PATHS, s.base);
      // ⚠️⚠️ **承重那一格**：**回落**真的发生了 ⇒ ⇒ 而 404 那一条**先走过**
      expect(r.tried.map((t) => t.path)).toEqual(['/healthz', '/.well-known/agent.json']);
      expect(r.tried[0].status).toBe(404);
      expect(r.hit?.path).toBe('/.well-known/agent.json');
      expect(r.hit?.status).toBe(200);
    } finally {
      await s.close();
    }
  });

  it('两形都没有 ⇒ ⇒ 如实说「没找到」（不是「形状不对」）', async () => {
    const s = await startFakeBrain({});
    try {
      const r = await brainGetFirst(BRAIN_LIVENESS_PATHS, s.base);
      expect(r.hit).toBeNull();
      expect(r.tried).toHaveLength(2);
      expect(r.tried.every((t) => t.status === 404)).toBe(true);
    } finally {
      await s.close();
    }
  });

  it('撞门（401）⇒ ⇒ **停止再探**（换路径也一样）⇒ ⇒ 如实带回门码', async () => {
    const s = await startFakeBrain({ '/healthz': { status: 401, body: '{"error":"door_closed"}' } });
    try {
      const r = await brainGetFirst(BRAIN_LIVENESS_PATHS, s.base);
      expect(r.hit).toBeNull();
      expect(r.tried).toHaveLength(1);
      expect(r.tried[0].status).toBe(401);
    } finally {
      await s.close();
    }
  });
});
