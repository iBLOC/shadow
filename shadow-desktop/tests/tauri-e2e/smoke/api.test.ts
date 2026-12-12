import { expect } from '@wdio/globals';
import { brainGet, brainGetFirst } from '../../support/brain-api';
import { BRAIN_LIVENESS_PATHS } from '../../support/brain-liveness';
import '../wdio-hooks';

describe('Shadow Desktop - 端脑 API (Tauri Wdio)', () => {
  it('应该检查端脑健康状态', async () => {
    // ⚠️ **探的是公开健康面** —— 而**这一族有两形**（路径不同）：
    //   · **独立大脑 server**（CI 那台 `encephalon-server`）⇒ ⇒ **有 `/healthz`**
    //     ⇒ ⇒ `{"status":"healthy","encephalon":"running",…}`；
    //   · **端脑本体／桌面 app 内嵌的端脑面** ⇒ ⇒ **没有 `/healthz`**（恒 404）
    //     ⇒ ⇒ 那一形的公开面是 **`/.well-known/agent.json`**（门型表里是 `open`）。
    // ⇒ ⇒ **两形都认**（候选清单＝`brain-liveness.ts`）⇒ ⇒ **不许钉死一个路径**
    //     ⇒ ⇒ 否则**换一族就红**（2026-12-09 真机在合约套件上**真红过**：
    //     打包闸只要 60080 上有端脑就红 ⇒ ⇒ 出不了安装包）。
    const r = await brainGetFirst(BRAIN_LIVENESS_PATHS);
    const shape = r.tried.map((t) => `${t.path}→${t.status}`).join(' ');
    const hit = r.hit;
    expect(hit, `公开健康面没找到：${shape}`).not.toBeNull();
    if (!hit) throw new Error(`公开健康面没找到：${shape}`);
    expect(hit.status).toBe(200);
    if (hit.path === '/healthz') {
      expect(hit.body).toContain('healthy');
    } else {
      // 端脑本体那一形：公开面是 **agent card** ⇒ ⇒ 它得**是个非空 JSON 对象**
      const card = JSON.parse(hit.body) as Record<string, unknown>;
      expect(Object.keys(card).length).toBeGreaterThan(0);
    }
  });

  it('应该获取智能体列表', async () => {
    const res = await brainGet('/api/telencephalon/agents');
    expect(res.status).toBe(200);
    expect(res.body).toContain('lobes');
  });

  it('应该列出对话', async () => {
    // ⚠️ 断言**状态码 + JSON 形状**，不是「body 非空」⇒ ⇒ 404/401 的错误页也非空
    const res = await brainGet('/shadow/v1/conversations');
    expect(res.status).toBe(200);
    expect(Array.isArray(JSON.parse(res.body))).toBe(true);
  });

  it('应该获取供应商列表', async () => {
    const res = await brainGet('/models/providers');
    expect(res.status).toBe(200);
    expect(res.body).toContain('provider_type');
  });
});