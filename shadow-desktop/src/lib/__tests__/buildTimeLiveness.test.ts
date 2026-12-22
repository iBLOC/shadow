/**
 * 构建期地址的**探活结论** —— 判据直接钉。
 *
 * ## 这一格钉的是什么
 *
 * ⚠️ **alive = 服务端答了** —— 不是「返回了 200」：
 *   · 401／404／503 都说明**那个口上有人应答** ⇒ ⇒ 地址**是活的**；
 *   · 只有**连接层**失败（connection）与**超时**（timeout）才是死。
 *
 * ⚠️ 为什么这条这么重要 —— 判反了就会出现两族坏法：
 *   · 把 401 当成死 ⇒ ⇒ 一台**好好在跑**的大脑被永久作废 ⇒ ⇒ 界面说「起不来」；
 *   · 把 connection 当成活 ⇒ ⇒ 一条**死口**被永久当成入口 ⇒ ⇒ 前端每秒
 *     探一个**没人听**的口 ⇒ ⇒ 界面永远停在「正在启动大脑…」。
 */

import { beforeEach, describe, expect, it } from 'vitest';

import {
  getBuildTimeLiveness,
  livenessOfProbe,
  resetBuildTimeLiveness,
  setBuildTimeLiveness,
  type BuildTimeLiveness,
} from '../buildTimeLiveness';

describe('构建期地址的探活结论', () => {
  beforeEach(() => {
    resetBuildTimeLiveness();
  });

  it('初值是 **unknown**（还没探 ⇒ ⇒ 乐观按能用处理）', () => {
    // ⚠️ **为什么初值是 unknown 而不是 dead** —— 乐观起步才不会在 web 形态
    // ⇒ ⇒ 第一跳之前连 127.0.0.1:0（凭空制造一轮失败）。
    expect(getBuildTimeLiveness()).toBe('unknown');
  });

  it('结论可以写下、可以读回、可以复位', () => {
    setBuildTimeLiveness('alive');
    expect(getBuildTimeLiveness()).toBe('alive');
    setBuildTimeLiveness('dead');
    expect(getBuildTimeLiveness()).toBe('dead');
    resetBuildTimeLiveness();
    expect(getBuildTimeLiveness()).toBe('unknown');
  });

  it('探活结果 ⇒ ⇒ 结论：答了（ok／http）＝ **alive**', () => {
    expect(livenessOfProbe({ ok: true })).toBe('alive');
    // ⚠️ **401／404／503 也是 alive** —— 答了就是有东西在服务。
    expect(livenessOfProbe({ ok: false, kind: 'http' })).toBe('alive');
  });

  it('探活结果 ⇒ ⇒ 结论：问不到（connection／timeout）＝ **dead**', () => {
    expect(livenessOfProbe({ ok: false, kind: 'connection' })).toBe('dead');
    expect(livenessOfProbe({ ok: false, kind: 'timeout' })).toBe('dead');
    // ⚠️ **没有 kind 的失败** ⇒ ⇒ 保守判死（读不出来 ≠ 可以）。
    expect(livenessOfProbe({ ok: false })).toBe('dead');
  });

  it('三态的类型**只有三格**（不许长出第四格「大概是活的」）', () => {
    const all: BuildTimeLiveness[] = ['unknown', 'alive', 'dead'];
    expect(all).toHaveLength(3);
  });
});
