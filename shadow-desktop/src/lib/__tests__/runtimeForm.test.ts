/**
 * 「现在是哪种形态」—— 判据直接钉。
 *
 * ⚠️ **为什么这一格值得单独钉** —— 形态决定**地址优先级**（见
 * `lib/brainEndpoint.ts`）⇒ ⇒ 而它以前住在 `lib/platform.ts` 里
 * ⇒ ⇒ `brainEndpoint`（地址解析的唯一口径）要判形态 ⇒ ⇒ **循环依赖**
 * ⇒ ⇒ 判定下沉到叶子模块 `lib/runtimeForm.ts` ⇒ ⇒ platform 改为**转发**
 * ⇒ ⇒ **一份判定**（两份 ⇒ ⇒ 漂移 ⇒ ⇒ 那正是本仓反复踩的坑）。
 */

import { afterEach, describe, expect, it } from 'vitest';

import { currentRuntimeForm, isTauriForm } from '../runtimeForm';

describe('形态判定', () => {
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).__TAURI__;
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  });

  it('浏览器里 ⇒ ⇒ **web** 形态（没有 sidecar）', () => {
    expect(isTauriForm()).toBe(false);
    expect(currentRuntimeForm()).toBe('web');
  });

  it('有 `__TAURI__` ⇒ ⇒ **tauri** 形态', () => {
    (window as unknown as Record<string, unknown>).__TAURI__ = {};
    expect(isTauriForm()).toBe(true);
    expect(currentRuntimeForm()).toBe('tauri');
  });

  it('有 `__TAURI_INTERNALS__` ⇒ ⇒ **tauri** 形态（两个名字都认）', () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    expect(isTauriForm()).toBe(true);
  });
});
