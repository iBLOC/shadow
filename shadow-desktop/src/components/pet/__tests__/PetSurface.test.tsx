/**
 * 桌宠那一面 —— **画出来**才算数；起不来 ⇒ ⇒ 退回那张 2D 脸（规格 §6）。
 *
 * ⚠️ 这一族钉的是**五件事**（2026-12-19 桌宠渲染那一刀）：
 *   ❶ 数字人在 ⇒ ⇒ canvas 在 ＋ **帧真的被画上去**（不是「拿到帧就算数」）；
 *   ❷ **第一帧那张启动画片被摘掉** ⇒ ⇒ 小窗正中不留蚀标（黑圆盘）；
 *   ❸ **露出来时重新问一次状态** ⇒ ⇒ 挂载那一次采样撞上「模型还在起」
 *      也不影响 ⇒ ⇒ 人偶照样出现（**主弹窗就是这么做的**）；
 *   ❹ **还没起来 ⇒ ⇒ 继续问** ⇒ ⇒ 不许停在第一次的坏消息上；
 *   ❺ **问不到可见性 ⇒ ⇒ 不许把人偶锁在小窗外面**。
 *
 * ⚠️ ❸❹❺ 是这一族的核心 —— 桌宠窗是**启动时就建好**的 ⇒ ⇒ 挂载那一问
 *    常常落在「模型还在起」的那一刻 ⇒ ⇒ 而这一面以前**只问一次**
 *    ⇒ ⇒ 人偶永远不出现。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const avatar = vi.hoisted(() => ({
  status: null as unknown,
  statusQueue: [] as unknown[],
  calls: [] as string[],
  drawn: [] as unknown[],
}));

vi.mock('../../../lib/mirageAvatar', () => ({
  fetchAvatarStatus: async () => {
    avatar.calls.push('status');
    if (avatar.statusQueue.length > 0) {
      return { ok: true as const, value: avatar.statusQueue.shift() };
    }
    return { ok: true as const, value: avatar.status };
  },
  // ⚠️ **帧泵** —— 那一面改成订阅那个共用泵了 ⇒ ⇒ 替身要**立刻喂一帧**
  //    （测试不等真实计时器）。
  subscribeFrames: (listener: (frame: unknown) => void) => {
    avatar.calls.push('subscribe');
    listener({ width: 180, height: 320, rgba: new Array(180 * 320 * 4).fill(7) });
    return () => {};
  },
  drawAvatarFrame: (_canvas: unknown, frame: unknown) => {
    avatar.calls.push('draw');
    avatar.drawn.push(frame);
    return true;
  },
}));

const win = vi.hoisted(() => ({
  visible: false,
  isVisibleThrows: false,
  visibilityListener: null as ((v: boolean) => void) | null,
}));

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    label: 'pet',
    isVisible: async () => {
      if (win.isVisibleThrows) throw new Error('问不到可见性');
      return win.visible;
    },
    startDragging: async () => {},
  }),
}));

vi.mock('../../../lib/petWindow', () => ({
  subscribePetVisibility: (cb: (v: boolean) => void) => {
    win.visibilityListener = cb;
    return () => {
      win.visibilityListener = null;
    };
  },
}));

import { PetSurface } from '../PetSurface';

const READY = {
  ready: true,
  reason: null,
  width: 180,
  height: 320,
  model: 'anna.vrm',
};

const NOT_READY = {
  ready: false,
  reason: '渲染器还没起来',
  width: 180,
  height: 320,
  model: null,
};

beforeEach(() => {
  avatar.calls = [];
  avatar.drawn = [];
  avatar.statusQueue = [];
  avatar.status = READY;
  win.visible = false;
  win.isVisibleThrows = false;
  win.visibilityListener = null;
  document.body.innerHTML = '';
});

describe('PetSurface —— 桌宠那一面', () => {
  it('① 数字人在 ⇒ ⇒ canvas 在 ＋ 帧真的被画上去', async () => {
    win.visible = true;
    render(<PetSurface />);
    await waitFor(() => {
      expect(screen.getByTestId('pet-canvas')).toBeTruthy();
    });
    await waitFor(() => {
      expect(avatar.calls).toContain('draw');
    });
    expect(screen.queryByTestId('avatar-face')).toBeNull();
  });

  it('② 第一帧那张启动画片被摘掉 ⇒ ⇒ 小窗正中不留蚀标', async () => {
    document.body.innerHTML = '<div id="boot-splash"></div>';
    win.visible = true;
    render(<PetSurface />);
    await waitFor(() => {
      expect(document.getElementById('boot-splash')).toBeNull();
    });
  });

  it('③ 露出来 ⇒ ⇒ 重新问一次状态（挂载那一次采样说「还没好」也不影响）', async () => {
    // ⚠️ **第一次采样撞上「模型还在起」** ⇒ ⇒ 第二次（露出来时）才问对。
    avatar.statusQueue = [NOT_READY, READY];
    win.visible = false;
    render(<PetSurface />);
    await waitFor(() => {
      expect(avatar.calls.filter((c) => c === 'status').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.queryByTestId('pet-canvas')).toBeNull();

    // ⚠️ **Rust 侧说「你露出来了」** ⇒ ⇒ 那一面立刻重问一次。
    win.visibilityListener?.(true);
    await waitFor(() => {
      expect(screen.getByTestId('pet-canvas')).toBeTruthy();
    });
    expect(avatar.calls.filter((c) => c === 'status').length).toBeGreaterThanOrEqual(2);
  });

  it('④ 还没起来 ⇒ ⇒ 继续问（不许停在第一次的坏消息上）', async () => {
    avatar.statusQueue = [NOT_READY, NOT_READY, READY];
    win.visible = true;
    render(<PetSurface />);
    await waitFor(
      () => {
        expect(screen.getByTestId('pet-canvas')).toBeTruthy();
      },
      { timeout: 6000 },
    );
    expect(avatar.calls.filter((c) => c === 'status').length).toBeGreaterThanOrEqual(2);
  });

  it('⑤ 问不到可见性 ⇒ ⇒ 不许把人偶锁在小窗外面', async () => {
    win.isVisibleThrows = true;
    win.visible = false;
    render(<PetSurface />);
    await waitFor(() => {
      expect(screen.getByTestId('pet-canvas')).toBeTruthy();
    });
  });

  it('⑥ 数字人起不来 ⇒ ⇒ 退回 2D 脸 ＋ 说清真实原因', async () => {
    avatar.status = NOT_READY;
    win.visible = true;
    render(<PetSurface />);
    await waitFor(() => {
      expect(screen.getByTestId('avatar-face')).toBeTruthy();
    });
    expect(screen.queryByTestId('pet-canvas')).toBeNull();
  });
});
