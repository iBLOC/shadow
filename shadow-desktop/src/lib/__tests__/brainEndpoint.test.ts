/**
 * 端脑地址解析的**行为**判据 —— 钉的是 2026-12-10 随机端口那一刀的契约。
 *
 * ## 为什么要有这个文件
 *
 * 端口改成系统当场分配 ⇒ ⇒ **编译期不存在**那个端口 ⇒ ⇒ 默认值只能是
 * ⇒ ⇒ 「端口 0」⇒ ⇒ **不可连**。这一条如果只写在注释里 ⇒ ⇒ 没人拦着
 * ⇒ ⇒ 哪天有人「顺手」把它改回 60080 ⇒ ⇒ 而 60080 上（本机实测）就坐着
 * ⇒ ⇒ 一台**真的端脑面** ⇒ ⇒ 桌面端会与它正面撞车 ⇒ ⇒ 而界面上
 * ⇒ ⇒ **看不出任何异常**（失败长得像成功）。
 *
 * 所以这里钉的是**优先级**与**形状**两条：
 * ① 用户自己配的地址**赢过一切**（不许被任何默认值盖掉）；
 * ② 兜底**必须**是端口 0（不许是任何写死的端口）。
 */

import { beforeEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_TELEENCEPHALON_URL,
  LEGACY_DEFAULT_TELEENCEPHALON_URL,
} from '../endpointDefaults';
import { isUserConfiguredUrl, resolveBrainBaseUrl } from '../brainEndpoint';
import {
  brainBaseUrlFromAddr,
  getRuntimeBrainAddr,
  isUsableBrainAddr,
  setRuntimeBrainAddr,
} from '../runtimeBrainAddr';

describe('端脑地址解析 —— 随机端口那一刀', () => {
  beforeEach(() => {
    setRuntimeBrainAddr(null);
  });

  it('兜底默认值是**端口 0**（不可连）⇒ ⇒ 绝不是任何写死的端口', () => {
    expect(DEFAULT_TELEENCEPHALON_URL).toBe('http://127.0.0.1:0');
    // ⚠️ **不许回退到写死的端口** —— 60080 上本机就坐着另一张脑面。
    expect(DEFAULT_TELEENCEPHALON_URL).not.toContain('60080');
  });

  it('旧默认（60080）**只**用于识别，不当默认值', () => {
    expect(LEGACY_DEFAULT_TELEENCEPHALON_URL).toBe('http://127.0.0.1:60080');
    expect(DEFAULT_TELEENCEPHALON_URL).not.toBe(LEGACY_DEFAULT_TELEENCEPHALON_URL);
  });

  it('**用户自己配的地址赢过一切**（构建期与运行时都盖不掉它）', () => {
    const resolved = resolveBrainBaseUrl({
      userUrl: 'http://192.168.1.50:7777',
      userConfigured: true,
      buildTimeUrl: 'https://prefrontal.example.com',
      runtimeAddr: '127.0.0.1:54321',
    });
    expect(resolved).toBe('http://192.168.1.50:7777');
  });

  it('用户**没**配过 ⇒ ⇒ 用户那一格不算数（别把默认值当用户配置）', () => {
    const resolved = resolveBrainBaseUrl({
      userUrl: 'http://127.0.0.1:60080',
      userConfigured: false,
      runtimeAddr: '127.0.0.1:54321',
    });
    expect(resolved).toBe('http://127.0.0.1:54321');
  });

  it('构建期 VITE **赢过运行时端口**（尊重构建者）', () => {
    const resolved = resolveBrainBaseUrl({
      buildTimeUrl: 'https://prefrontal.example.com',
      runtimeAddr: '127.0.0.1:54321',
    });
    expect(resolved).toBe('https://prefrontal.example.com');
  });

  it('运行时实际端口在（无用户配置、无构建期）⇒ ⇒ 用它', () => {
    setRuntimeBrainAddr('127.0.0.1:54321');
    expect(resolveBrainBaseUrl({})).toBe('http://127.0.0.1:54321');
  });

  it('运行时端口从**单一真源**取（不显式传也能拿到）', () => {
    setRuntimeBrainAddr('127.0.0.1:54321');
    expect(getRuntimeBrainAddr()).toBe('127.0.0.1:54321');
    expect(resolveBrainBaseUrl({ runtimeAddr: '127.0.0.1:11111' })).toBe('http://127.0.0.1:11111');
  });

  it('什么都没有 ⇒ ⇒ 兜底到**端口 0**（如实失败，不蒙一个端口）', () => {
    expect(resolveBrainBaseUrl({})).toBe(DEFAULT_TELEENCEPHALON_URL);
    expect(resolveBrainBaseUrl({})).toBe('http://127.0.0.1:0');
  });

  it('**端口 0** 不算可用的运行时地址（「还没绑上」那一格）', () => {
    expect(isUsableBrainAddr('127.0.0.1:0')).toBe(false);
    expect(isUsableBrainAddr('')).toBe(false);
    expect(isUsableBrainAddr(null)).toBe(false);
    expect(isUsableBrainAddr('127.0.0.1:54321')).toBe(true);
  });

  it('不可用的地址 ⇒ ⇒ base URL 是 **null**（不返回猜的地址）', () => {
    expect(brainBaseUrlFromAddr('127.0.0.1:0')).toBeNull();
    expect(brainBaseUrlFromAddr('')).toBeNull();
    expect(brainBaseUrlFromAddr(null)).toBeNull();
    expect(brainBaseUrlFromAddr('127.0.0.1:54321')).toBe('http://127.0.0.1:54321');
  });

  it('旧默认 60080 **不被**当成「用户自己配的」', () => {
    expect(isUserConfiguredUrl('http://127.0.0.1:60080')).toBe(false);
    expect(isUserConfiguredUrl('http://192.168.1.50:7777')).toBe(true);
    expect(isUserConfiguredUrl('')).toBe(false);
  });
});
