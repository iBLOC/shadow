// @vitest-environment jsdom
/**
 * 数字人 —— **画出来**才算数；起不来 ⇒ ⇒ 退回那张 2D 脸（规格 §6）。
 *
 * ⚠️ 这一族钉的是**三件事**：
 *   ❶ 数字人在 ⇒ ⇒ canvas 在 ＋ **帧真的被画上去**（不是「拿到帧就算数」）；
 *   ❷ 数字人不在 ⇒ ⇒ **退回 2D 脸** ＋ **真实原因**（不是一块空白）；
 *   ❸ 驱骨／播动作 ⇒ ⇒ **真的调了命令**（不是几个不接线的按钮）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const avatar = vi.hoisted(() => ({
  status: null as unknown,
  frame: null as unknown,
  statusFails: false,
  calls: [] as string[],
  drawn: [] as unknown[],
}));

vi.mock('../../../lib/mirageAvatar', () => ({
  MIRAGE_RAISE_ARM: { bone: 'RightUpperArm', euler: [0, 0, 70] },
  fetchAvatarStatus: async () => {
    avatar.calls.push('status');
    if (avatar.statusFails) return { ok: false as const, reason: '模型没找到' };
    return { ok: true as const, value: avatar.status };
  },
  fetchAvatarFrame: async () => {
    avatar.calls.push('frame');
    return { ok: true as const, value: avatar.frame };
  },
  sendAvatarPose: async (pose: unknown) => {
    avatar.calls.push('pose:' + JSON.stringify(pose));
    return { ok: true as const, value: true };
  },
  playAvatarMotion: async () => {
    avatar.calls.push('motion');
    return { ok: true as const, value: true };
  },
  resetAvatar: async () => {
    avatar.calls.push('reset');
    return { ok: true as const, value: true };
  },
  drawAvatarFrame: (_canvas: unknown, frame: unknown) => {
    avatar.calls.push('draw');
    avatar.drawn.push(frame);
    return true;
  },
  // ⚠️ **帧泵** —— 面板改成订阅那个共用泵了 ⇒ ⇒ 替身要**立刻喂一帧**
  //    （测试不等真实计时器）。
  subscribeFrames: (listener: (frame: unknown) => void) => {
    avatar.calls.push('subscribe');
    if (avatar.frame) listener(avatar.frame);
    return () => {};
  },
}));

// ⚠️ **模态框原语在 jsdom 里不出内容** —— 这一族钉的是数字人那一格
//    ⇒ ⇒ 模态框换成「开了就渲染 children」的替身。
vi.mock('../../../ui/modal', () => ({
  Modal: ({ isOpen, children }: { isOpen: boolean; children: React.ReactNode }) =>
    isOpen ? <div data-testid="modal">{children}</div> : null,
}));

import { MirageAvatarDialog } from '../MirageAvatarDialog';

beforeEach(() => {
  avatar.calls = [];
  avatar.drawn = [];
  avatar.statusFails = false;
  avatar.status = {
    ready: true,
    reason: null,
    width: 180,
    height: 320,
    model: 'anna.vrm',
  };
  avatar.frame = { width: 180, height: 320, rgba: new Array(180 * 320 * 4).fill(7) };
});

describe('MirageAvatarDialog —— 数字人那一格', () => {
  it('① 数字人在 ⇒ ⇒ canvas 在 ＋ 帧真的被画上去', async () => {
    render(<MirageAvatarDialog isOpen onClose={() => {}} />);
    await waitFor(() => {
      expect(screen.getByTestId('mirage-canvas')).toBeTruthy();
    });
    await waitFor(() => {
      expect(avatar.calls).toContain('draw');
    });
    expect(screen.queryByTestId('mirage-fallback')).toBeNull();
    expect(avatar.drawn.length).toBeGreaterThan(0);
  });

  it('② 数字人起不来 ⇒ ⇒ 退回 2D 脸 ＋ 说清真实原因', async () => {
    avatar.status = {
      ready: false,
      reason: '渲染器起不来：没有 GPU',
      width: 180,
      height: 320,
      model: null,
    };
    render(<MirageAvatarDialog isOpen onClose={() => {}} />);
    await waitFor(() => {
      expect(screen.getByTestId('mirage-fallback')).toBeTruthy();
    });
    expect(screen.queryByTestId('mirage-canvas')).toBeNull();
    expect(screen.getByTestId('mirage-reason').textContent).toContain('没有 GPU');
  });

  it('③ 命令根本调不到（web 构建）⇒ ⇒ 也退回 2D 脸，不许炸', async () => {
    avatar.statusFails = true;
    render(<MirageAvatarDialog isOpen onClose={() => {}} />);
    await waitFor(() => {
      expect(screen.getByTestId('mirage-fallback')).toBeTruthy();
    });
    expect(screen.getByTestId('mirage-reason').textContent).toContain('模型没找到');
  });

  it('④ 点「抬右臂」⇒ ⇒ 真的调了驱骨命令（右臂 +70 度）', async () => {
    render(<MirageAvatarDialog isOpen onClose={() => {}} />);
    await waitFor(() => {
      expect(screen.getByTestId('mirage-raise-arm')).toBeTruthy();
    });
    screen.getByTestId('mirage-raise-arm').click();
    await waitFor(() => {
      expect(avatar.calls.some((c) => c.startsWith('pose:'))).toBe(true);
    });
    const call = avatar.calls.find((c) => c.startsWith('pose:'));
    expect(call).toContain('RightUpperArm');
  });

  it('⑤ 点「播动作」⇒ ⇒ 真的调了动作命令', async () => {
    render(<MirageAvatarDialog isOpen onClose={() => {}} />);
    await waitFor(() => {
      expect(screen.getByTestId('mirage-play-motion')).toBeTruthy();
    });
    screen.getByTestId('mirage-play-motion').click();
    await waitFor(() => {
      expect(avatar.calls).toContain('motion');
    });
  });

  it('⑥ 数字人不在 ⇒ ⇒ 按钮不许是「能点但没接线」的假交互', async () => {
    avatar.status = {
      ready: false,
      reason: '没找到模型',
      width: 180,
      height: 320,
      model: null,
    };
    render(<MirageAvatarDialog isOpen onClose={() => {}} />);
    await waitFor(() => {
      expect(screen.getByTestId('mirage-fallback')).toBeTruthy();
    });
    expect((screen.getByTestId('mirage-raise-arm') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('mirage-play-motion') as HTMLButtonElement).disabled).toBe(true);
  });
});
