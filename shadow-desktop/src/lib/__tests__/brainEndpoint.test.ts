/**
 * 大脑地址解析的**行为**判据 —— 钉的是 2026-12-10 随机端口 ＋ 2026-12-22
 * 真机事故两刀的契约。
 *
 * ## 这一格钉的是什么
 *
 * ① **用户自己配的地址赢过一切**（不许被任何默认值盖掉）；
 * ② **兜底必须是端口 0**（不许是任何写死的端口）；
 * ③ **按形态分流**（2026-12-22 真机事故那一刀）：
 *    · **Tauri 形态** ⇒ ⇒ **运行时实际口赢过构建期地址**；
 *    · **web 形态** ⇒ ⇒ **构建期地址赢过运行时实际口**（那边没有 sidecar）。
 * ④ **构建期地址必须探得通才用** —— 探不通 ⇒ ⇒ 落回运行时实际口。
 *
 * ⚠️ **为什么 ③ 是真缺陷而不是风格问题**（2026-12-22 真机实测）：
 * 构建期地址是**构建那一刻**烧进去的 ⇒ ⇒ 到了运行时它**可能已经死了**
 * ⇒ ⇒ 实测：12-20 那台脑的随机口 60138 早已退场，而 12-22 的开发构建把它
 * **烧进了前端** ⇒ ⇒ 前端探一个**没人听的死口** ⇒ ⇒ 而真脑在运行时随机口
 * 上好好地服务 ⇒ ⇒ 界面却判「大脑起不来」——**失败长得像成功**。
 *
 * ⚠️ **为什么 ④ 不能省**：光换顺序还不够 —— 构建期地址**活着**的时候它就是
 * 唯一入口（web 形态）⇒ ⇒ 但它**死**的时候必须**永久作废**
 * ⇒ ⇒ 否则「死口」会从别的路（持久化复原）**绕回来**。
 */

import { beforeEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_ENCEPHALON_URL,
  LEGACY_DEFAULT_ENCEPHALON_URL,
} from '../endpointDefaults';
import {
  isBuildTimeUrl,
  isUserConfiguredUrl,
  resolveBrainBaseUrl,
} from '../brainEndpoint';
import {
  brainBaseUrlFromAddr,
  getRuntimeBrainAddr,
  isUsableBrainAddr,
  setRuntimeBrainAddr,
} from '../runtimeBrainAddr';
import {
  getBuildTimeLiveness,
  resetBuildTimeLiveness,
  setBuildTimeLiveness,
} from '../buildTimeLiveness';

describe('大脑地址解析 —— 随机端口 ＋ 真机事故两刀', () => {
  beforeEach(() => {
    setRuntimeBrainAddr(null);
    resetBuildTimeLiveness();
  });

  it('兜底默认值是**端口 0**（不可连）⇒ ⇒ 绝不是任何写死的端口', () => {
    expect(DEFAULT_ENCEPHALON_URL).toBe('http://127.0.0.1:0');
    // ⚠️ **不许回退到写死的端口** —— 60080 上本机就坐着另一张脑面。
    expect(DEFAULT_ENCEPHALON_URL).not.toContain('60080');
  });

  it('旧默认（60080）**只**用于识别，不当默认值', () => {
    expect(LEGACY_DEFAULT_ENCEPHALON_URL).toBe('http://127.0.0.1:60080');
    expect(DEFAULT_ENCEPHALON_URL).not.toBe(LEGACY_DEFAULT_ENCEPHALON_URL);
  });

  it('**用户自己配的地址赢过一切**（构建期与运行时都盖不掉它）', () => {
    const resolved = resolveBrainBaseUrl({
      form: 'tauri',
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

  // ⚠️⚠️ **本刀的核心那一格**（2026-12-22 真机事故）——
  // Tauri 形态：运行时实际口（**新鲜**、一定是这台机器上这台脑）赢过构建期地址。
  it('**Tauri 形态：运行时实际口赢过构建期地址**（构建期地址会死，运行时的不会）', () => {
    const resolved = resolveBrainBaseUrl({
      form: 'tauri',
      buildTimeUrl: 'http://127.0.0.1:60138',
      runtimeAddr: '127.0.0.1:63302',
    });
    expect(resolved).toBe('http://127.0.0.1:63302');
    // ⚠️ **反向读数**（负控）：那枚**死口**绝不许赢。
    expect(resolved).not.toBe('http://127.0.0.1:60138');
  });

  it('**web 形态：构建期地址赢过运行时实际口**（那边没有 sidecar，它是唯一入口）', () => {
    const resolved = resolveBrainBaseUrl({
      form: 'web',
      buildTimeUrl: 'https://prefrontal.example.com',
      runtimeAddr: '127.0.0.1:54321',
    });
    expect(resolved).toBe('https://prefrontal.example.com');
  });

  it('**构建期地址探不通 ⇒ ⇒ Tauri 形态落回运行时实际口**', () => {
    setBuildTimeLiveness('dead');
    const resolved = resolveBrainBaseUrl({
      form: 'tauri',
      buildTimeUrl: 'http://127.0.0.1:60138',
      runtimeAddr: '127.0.0.1:63302',
    });
    expect(resolved).toBe('http://127.0.0.1:63302');
  });

  it('**构建期地址探不通 ⇒ ⇒ web 形态落回运行时实际口**（没有 ⇒ ⇒ 端口 0）', () => {
    setBuildTimeLiveness('dead');
    expect(
      resolveBrainBaseUrl({
        form: 'web',
        buildTimeUrl: 'http://127.0.0.1:60138',
        runtimeAddr: '127.0.0.1:63302',
      }),
    ).toBe('http://127.0.0.1:63302');
    // ⚠️ **运行时口也没有 ⇒ ⇒ 如实失败**（端口 0）⇒ ⇒ 不许蒙一个地址。
    expect(
      resolveBrainBaseUrl({ form: 'web', buildTimeUrl: 'http://127.0.0.1:60138' }),
    ).toBe(DEFAULT_ENCEPHALON_URL);
  });

  it('**构建期地址活着 ⇒ ⇒ 仍然用它**（别把探活那一格变成「一律不用」）', () => {
    setBuildTimeLiveness('alive');
    expect(
      resolveBrainBaseUrl({ form: 'web', buildTimeUrl: 'http://127.0.0.1:60138' }),
    ).toBe('http://127.0.0.1:60138');
    // ⚠️ **Tauri 形态仍然赢的是运行时实际口** —— 活着的那枚也不该盖住活的。
    expect(
      resolveBrainBaseUrl({
        form: 'tauri',
        buildTimeUrl: 'http://127.0.0.1:60138',
        runtimeAddr: '127.0.0.1:63302',
      }),
    ).toBe('http://127.0.0.1:63302');
  });

  it('**探不通的构建期地址即使用户配过 ⇒ ⇒ 运行时实际口也能接管它**', () => {
    // ⚠️ **这一格堵的是「从持久化绕回来」那条路** —— 死口被落盘成
    //   userConfigured:true 时，旧判据会让它**永远**挡住运行时实际口。
    setBuildTimeLiveness('dead');
    const resolved = resolveBrainBaseUrl({
      form: 'tauri',
      userUrl: 'http://127.0.0.1:60138',
      userConfigured: true,
      buildTimeUrl: 'http://127.0.0.1:60138',
      runtimeAddr: '127.0.0.1:63302',
    });
    expect(resolved).toBe('http://127.0.0.1:63302');
  });

  it('**用户配的别的地址不受构建期那一格影响**（探不通也仍然赢）', () => {
    setBuildTimeLiveness('dead');
    const resolved = resolveBrainBaseUrl({
      form: 'tauri',
      userUrl: 'http://192.168.1.50:7777',
      userConfigured: true,
      buildTimeUrl: 'http://127.0.0.1:60138',
      runtimeAddr: '127.0.0.1:63302',
    });
    expect(resolved).toBe('http://192.168.1.50:7777');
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
    expect(resolveBrainBaseUrl({})).toBe(DEFAULT_ENCEPHALON_URL);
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

  it('旧默认族（回环 ＋ 60080 的几种拼法）⇒ ⇒ 一律**不是**用户自己配的', () => {
    expect(isUserConfiguredUrl('http://127.0.0.1:60080')).toBe(false);
    expect(isUserConfiguredUrl('http://localhost:60080')).toBe(false);
    expect(isUserConfiguredUrl('http://[::1]:60080')).toBe(false);
    // ⚠️ **没写协议的那种拼法** —— 旧判据同样认不出它 ⇒ ⇒ 同样被洗白过
    expect(isUserConfiguredUrl('localhost:60080')).toBe(false);
    // ⚠️ **大写 ＋ 尾斜杠** —— 同一个旧默认族的另一种写法
    expect(isUserConfiguredUrl('http://LOCALHOST:60080/')).toBe(false);
  });

  it('不是旧默认族的 ⇒ ⇒ 照旧算「用户自己配的」（不许连坐）', () => {
    expect(isUserConfiguredUrl('http://192.168.1.50:7777')).toBe(true);
    // ⚠️ **同一个回环、别的端口** ⇒ ⇒ 用户配的
    expect(isUserConfiguredUrl('http://127.0.0.1:49307')).toBe(true);
    expect(isUserConfiguredUrl('http://localhost:60081')).toBe(true);
    // ⚠️ **别的机器、旧端口** ⇒ ⇒ 用户配的（不是本机旧默认族）
    expect(isUserConfiguredUrl('http://192.168.1.50:60080')).toBe(true);
    // ⚠️ **认不出来 ⇒ ⇒ 保守当成用户配的**（绝不因为解析失败而丢用户配置）
    expect(isUserConfiguredUrl('http://')).toBe(true);
  });

  it('「是不是构建期地址」⇒ ⇒ 尾斜杠与大小写**不算差别**，路径算', () => {
    expect(isBuildTimeUrl('http://127.0.0.1:60138', 'http://127.0.0.1:60138')).toBe(true);
    expect(isBuildTimeUrl('http://127.0.0.1:60138/', 'http://127.0.0.1:60138')).toBe(true);
    expect(isBuildTimeUrl('HTTP://127.0.0.1:60138', 'http://127.0.0.1:60138')).toBe(true);
    expect(isBuildTimeUrl('http://127.0.0.1:60139', 'http://127.0.0.1:60138')).toBe(false);
    // ⚠️ **没有构建期地址 ⇒ ⇒ 谁都不是构建期地址**（不许把空串当成「全都匹配」）
    expect(isBuildTimeUrl('http://127.0.0.1:60138', '')).toBe(false);
    expect(isBuildTimeUrl('', 'http://127.0.0.1:60138')).toBe(false);
  });

  it('探活结论的**单一真源**：初值 unknown，写下后读得到，复位后回到 unknown', () => {
    expect(getBuildTimeLiveness()).toBe('unknown');
    setBuildTimeLiveness('dead');
    expect(getBuildTimeLiveness()).toBe('dead');
    resetBuildTimeLiveness();
    expect(getBuildTimeLiveness()).toBe('unknown');
  });
});
