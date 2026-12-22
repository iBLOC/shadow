/**
 * 大脑就绪门的**判定** —— 纯函数 ⇒ ⇒ 判据直接钉。
 *
 * ## 这一格钉的是什么
 *
 * 桌面端那扇门**有四个态**，不是两个：
 *
 * · `ready` ⇒ 大脑答了 ⇒ 放行；
 * · `starting` ⇒ **问不到** ⇒ 还在启动（大脑刚起来那十几秒就是这个）；
 * · `failed` ⇒ **有权威的失败**（脑面自己报 conflict/failed，或者
 *   服务端答了 5xx）；
 * · `unauthorized` ⇒ **大脑起来了，只是没给钥匙**（401/403）。
 *
 * ⚠️ 最后那一格**不许**并进 `failed` ⇒ ⇒ 大脑明明活着，说它「起不来」
 * 是骗人 ⇒ ⇒ 而且「重试」对它没用（钥匙不对，重试一万次还是 401）。
 */
import { describe, it, expect } from 'vitest';
import { brainStartupPhaseOf, brainStartupMessageOf } from '../brainStartupGate';
import { resolveBrainBaseUrl } from '../brainEndpoint';
import type { BrainProbeResult } from '../brainProbe';
import type { BrainFaceStatus } from '../brainFace';

const ok: BrainProbeResult = { ok: true, payload: { id: 'encephalon' } };
const conn: BrainProbeResult = { ok: false, kind: 'connection', message: 'network down' };
const timeout: BrainProbeResult = { ok: false, kind: 'timeout', message: 'probe timed out after 3000ms' };
const http503: BrainProbeResult = { ok: false, kind: 'http', status: 503, message: 'encephalon 503: nope' };
const http401: BrainProbeResult = { ok: false, kind: 'http', status: 401, message: 'encephalon 401: Unauthorized' };

function face(state: BrainFaceStatus['state'], error?: string): BrainFaceStatus {
  // ⚠️ **样本地址** —— 脑面的口是**系统当场分配**的（端口 0 ⇒ ⇒ 随机）
  // ⇒ ⇒ 这里用一枚中性的端口 ⇒ ⇒ 免得让人读成「脑面就在 60080」。
  return { state, addr: '127.0.0.1:54321', error: error ?? null, owned: state === 'listening' };
}

describe('门的判定 —— 四态', () => {
  it('① 大脑答了 ⇒ **ready**', () => {
    expect(brainStartupPhaseOf({ probe: ok, face: null })).toBe('ready');
    expect(brainStartupPhaseOf({ probe: ok, face: face('conflict') })).toBe('ready');
  });

  it('② 问不到（连接层失败）⇒ **starting**（不是「起不来」）', () => {
    expect(brainStartupPhaseOf({ probe: conn, face: null })).toBe('starting');
    expect(brainStartupPhaseOf({ probe: conn, face: face('starting') })).toBe('starting');
  });

  it('③ 这一跳挂住（超时）⇒ **starting**（⇒ 循环继续，不许判死）', () => {
    expect(brainStartupPhaseOf({ probe: timeout, face: null })).toBe('starting');
  });

  it('④ 大脑面自己说 **conflict** ⇒ **failed** ＋ 系统原话', () => {
    const f = face('conflict', 'Only one usage of each socket address is normally permitted. (os error 10048)');
    const inputs = { probe: http401, face: f };
    // ⚠️ 脑面那条**优先** ⇒ ⇒ 即使探活回的是 401（我们在跟别人的脑说话）。
    expect(brainStartupPhaseOf(inputs)).toBe('failed');
    expect(brainStartupMessageOf(inputs)).toContain('os error 10048');
  });

  it('⑤ 大脑面自己说 **failed** ⇒ **failed** ＋ 系统原话', () => {
    const f = face('failed', 'permission denied');
    const inputs = { probe: conn, face: f };
    expect(brainStartupPhaseOf(inputs)).toBe('failed');
    expect(brainStartupMessageOf(inputs)).toBe('permission denied');
  });

  it('⑥ 服务端答了 5xx ⇒ **failed** ＋ 原话', () => {
    const inputs = { probe: http503, face: null };
    expect(brainStartupPhaseOf(inputs)).toBe('failed');
    expect(brainStartupMessageOf(inputs)).toContain('503');
  });

  it('⑦ 401 ⇒ **unauthorized**（**不是** failed ⇒ 大脑明明活着）', () => {
    const inputs = { probe: http401, face: null };
    expect(brainStartupPhaseOf(inputs)).toBe('unauthorized');
    expect(brainStartupMessageOf(inputs)).toContain('401');
  });

  it('⑧ 没有大脑面（web 形态）时，判定只靠探活 ⇒ 不许凭空说「起不来」', () => {
    expect(brainStartupPhaseOf({ probe: conn, face: null })).toBe('starting');
    expect(brainStartupPhaseOf({ probe: timeout, face: null })).toBe('starting');
  });

  it('⑨ 就绪时**没有**原话（不许显示上一跳的错误）', () => {
    expect(brainStartupMessageOf({ probe: ok, face: null })).toBeNull();
  });

  // ⚠️ 2026-12-20 真机实测那一刀：Rust 侧说「在监听」，而那个口探不到
  // ⇒ ⇒ 那张面**已经死了**（海马体 panic ⇒ axum::serve 从没跑）
  // ⇒ ⇒ 以前判 `starting` ⇒ ⇒ 界面永远转圈 ⇒ ⇒ 没有失败出口。
  it('⑩ Rust 说「在监听」但那个口探不到 ⇒ **failed**（不是还在启动）', () => {
    const inputs = { probe: conn, face: face('listening') };
    expect(brainStartupPhaseOf(inputs)).toBe('failed');
    expect(brainStartupMessageOf(inputs)).toContain('does not answer');
  });

  it('⑪ Rust 说「口已占住、还没开始服务」（bound）⇒ 还在来 ⇒ **starting**', () => {
    expect(brainStartupPhaseOf({ probe: conn, face: face('bound') })).toBe('starting');
    expect(brainStartupPhaseOf({ probe: timeout, face: face('bound') })).toBe('starting');
  });

  // ⚠️⚠️ **2026-12-22 真机事故的承重那一格** ——
  // 构建期地址（**死的**那条）赢过运行时实际口 ⇒ ⇒ 前端探一个**没人听**的口
  // ⇒ ⇒ 脑面说「在监听」而那一跳问不到 ⇒ ⇒ 判 failed ⇒ ⇒ 界面说「大脑起不来」
  // ⇒ ⇒ 而真脑**好好地服务着** ⇒ ⇒ **失败长得像成功**。
  // ⇒ ⇒ 地址那一格修好之后 ⇒ ⇒ 前端探的是**运行时实际口** ⇒ ⇒ 答了 ⇒ ⇒ ready。
  it('⑫ 探的是**对的那张面**（运行时实际口）⇒ ⇒ 脑面说「在监听」也只判 **ready**', () => {
    const base = resolveBrainBaseUrl({
      form: 'tauri',
      buildTimeUrl: 'http://127.0.0.1:60138',
      runtimeAddr: '127.0.0.1:63302',
    });
    // ⚠️ **承重** —— 探的必须是那个**活的**口，不是那条死口。
    expect(base).toBe('http://127.0.0.1:63302');
    expect(brainStartupPhaseOf({ probe: ok, face: face('listening') })).toBe('ready');

    // ⚠️ **反向读数（负控）** —— 换成那条死口 ⇒ ⇒ 那一格**真的**判 failed。
    // ⇒ ⇒ 这条负控证明上面那条不是「碰巧绿」。
    const dead = resolveBrainBaseUrl({
      form: 'tauri',
      buildTimeUrl: 'http://127.0.0.1:60138',
    });
    expect(dead).toBe('http://127.0.0.1:60138');
    expect(brainStartupPhaseOf({ probe: conn, face: face('listening') })).toBe('failed');
  });
});
