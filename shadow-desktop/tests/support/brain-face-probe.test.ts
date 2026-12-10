import { describe, expect, it } from 'vitest';

import {
  BRAIN_FACE_PROBE_PATH,
  DOOR_ERROR_MARKER,
  classifyBrainFaceResponse,
} from './brain-face-probe';

describe('脑面在线判据 —— 404 不作数（2026-12-10 随机端口那一刀 ＋ 用户前提纠正）', () => {
  it('探的是脑面**真实存在**的路由', () => {
    expect(BRAIN_FACE_PROBE_PATH).toBe('/api/telencephalon/status');
    // ⚠️ **不许**用 /healthz 判 —— 那条路由**只有独立大脑 server 才有**
    //    ⇒ ⇒ 进程内的脑面对它回 404 **是正常的** ⇒ ⇒ 用它判 = 无效推断。
    expect(BRAIN_FACE_PROBE_PATH).not.toContain('health');
  });

  it('200 ⇒ ⇒ 脑面在', () => {
    const v = classifyBrainFaceResponse(200, '{}');
    expect(v.ok).toBe(true);
  });

  it('401 **且**是端脑门表的错 ⇒ ⇒ 脑面**也在**（门关着而已）', () => {
    const body = JSON.stringify({
      error: DOOR_ERROR_MARKER,
      door: 'read',
      path: '/api/telencephalon/status',
      policy_line: 37,
    });
    const v = classifyBrainFaceResponse(401, body);
    expect(v.ok).toBe(true);
  });

  it('401 **但不是**门表的错 ⇒ ⇒ **不是**脑面（别的服务在听同一个口）', () => {
    const v = classifyBrainFaceResponse(401, JSON.stringify({ error: 'unauthorized' }));
    expect(v.ok).toBe(false);
  });

  it('**404 ⇒ ⇒ 不是脑面**（脑面**没有**这条路由 ⇒ ⇒ 别的服务在答）', () => {
    const v = classifyBrainFaceResponse(404, 'Not Found');
    expect(v.ok).toBe(false);
  });

  it('500 ⇒ ⇒ 不是脑面在线（不许当成「在」）', () => {
    expect(classifyBrainFaceResponse(500, '').ok).toBe(false);
  });
});
