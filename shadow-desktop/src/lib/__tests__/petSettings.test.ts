/**
 * 桌宠设置 —— 前端那一侧的判据（**真相源在 Rust 那一侧**）。
 *
 * ⚠️ **为什么只测「接线」** —— 真正的生效路径在 Rust 那一侧（闸与装机判据负责）
 *    ⇒ ⇒ 这里钉的是「前端调的是哪条命令」＋「帧率真的落到了泵上」。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
const setAvatarFrameRate = vi.fn();

vi.mock('../tauriSafe', () => ({
  safeInvoke: (...args: unknown[]) => invoke(...args),
  safeInvokeOrThrow: vi.fn(),
  safeEventListen: vi.fn(async () => () => undefined),
}));

vi.mock('../mirageAvatar', async (importOriginal) => {
  // ⚠️ **部分 mock** —— 常量（DEFAULT_FPS／FRAME_INTERVAL_MS）也要是真的。
  const actual = await importOriginal<typeof import('../mirageAvatar')>();
  return {
    ...actual,
    setAvatarFrameRate: (...args: unknown[]) => setAvatarFrameRate(...args),
  };
});

import { DEFAULT_FPS, FRAME_INTERVAL_MS } from '../mirageAvatar';
import {
  fetchPetSettings,
  setPetEnabled,
  setPetFps,
  setPetGameMode,
  setPetSize,
} from '../petSettings';
import { usePetSettingsStore } from '../../stores/petSettingsStore';

const SETTINGS = {
  enabled: true,
  sizePercent: 100,
  fps: 60,
  gameMode: false,
  effectiveVisible: true,
  displayWidth: 270,
  displayHeight: 480,
  frameWidth: 540,
  frameHeight: 960,
  frameIntervalMs: 17,
};

describe('桌宠设置 —— 前端接线', () => {
  beforeEach(() => {
    invoke.mockReset();
    setAvatarFrameRate.mockReset();
    invoke.mockResolvedValue(SETTINGS);
    usePetSettingsStore.setState({ settings: null, loaded: false });
  });

  it('❶ 默认帧率是 60（名义间隔 17 ms）', () => {
    expect(DEFAULT_FPS).toBe(60);
    expect(FRAME_INTERVAL_MS).toBe(Math.round(1000 / DEFAULT_FPS));
    expect(FRAME_INTERVAL_MS).not.toBe(50);
  });

  it('❷ 读设置走的是 Rust 那一侧的命令', async () => {
    const s = await fetchPetSettings();
    expect(invoke).toHaveBeenCalledWith('pet_settings_get', undefined, null);
    expect(s?.fps).toBe(60);
  });

  it('❸ 三项各自走自己的命令（参数逐字对）', async () => {
    await setPetEnabled(true);
    expect(invoke).toHaveBeenCalledWith('pet_settings_set_enabled', { enabled: true }, null);
    await setPetSize(125);
    expect(invoke).toHaveBeenCalledWith('pet_settings_set_size', { percent: 125 }, null);
    await setPetFps(30);
    expect(invoke).toHaveBeenCalledWith('pet_settings_set_fps', { fps: 30 }, null);
    await setPetGameMode(true);
    expect(invoke).toHaveBeenCalledWith('pet_settings_set_game_mode', { enabled: true }, null);
  });

  it('❹ **帧率真的落到了帧泵**（不是只改 UI 数字）', async () => {
    const store = usePetSettingsStore.getState();
    await store.load();
    expect(setAvatarFrameRate).toHaveBeenCalledWith(60);
    invoke.mockResolvedValue({ ...SETTINGS, fps: 30 });
    await usePetSettingsStore.getState().setFps(30);
    expect(setAvatarFrameRate).toHaveBeenLastCalledWith(30);
  });

  it('❺ 问不到时也不许卡住（web 构建走这一档）', async () => {
    invoke.mockResolvedValue(null);
    const store = usePetSettingsStore.getState();
    await store.load();
    expect(usePetSettingsStore.getState().loaded).toBe(true);
    expect(usePetSettingsStore.getState().settings).toBeNull();
  });
});
