import { create } from 'zustand';

import { setAvatarFrameRate } from '../lib/mirageAvatar';
import {
  fetchPetSettings,
  setPetEnabled,
  setPetFps,
  setPetGameMode,
  setPetSize,
  subscribePetSettings,
  type PetSettings,
} from '../lib/petSettings';

export interface PetSettingsState {
  /** 此刻生效的那一格（`null` ＝ 还没问出来）。 */
  settings: PetSettings | null;
  /** 问过了没有（问过就能显示，不必一直转圈）。 */
  loaded: boolean;
  /** 问一次 Rust（并订阅后续事件）。 */
  load: () => Promise<void>;
  /** 桌宠开关。 */
  setEnabled: (enabled: boolean) => Promise<void>;
  /** 桌宠大小（百分比）。 */
  setSize: (percent: number) => Promise<void>;
  /** 桌宠帧率（fps）。 */
  setFps: (fps: number) => Promise<void>;
  /** 游戏模式（运行时态）。 */
  setGameMode: (enabled: boolean) => Promise<void>;
}

/**
 * **把设置落到帧泵** —— 「设置值 → 实际节流」的那一环。
 *
 * ⚠️ **为什么这一格不能省** —— 设置页改帧率只改数字 ⇒ ⇒ 帧泵还按老间隔跑
 *    ⇒ ⇒ 「设了 60 帧、实际还是 20 帧」（失败长得像成功）。
 */
function applyToPump(settings: PetSettings | null): void {
  if (!settings) return;
  setAvatarFrameRate(settings.fps);
}

let subscribed = false;

/** **订阅 Rust 那边主动发来的设置事件**（整个进程只订阅一次）。 */
function ensureSubscribed(): void {
  if (subscribed) return;
  subscribed = true;
  subscribePetSettings((settings) => {
    applyToPump(settings);
    usePetSettingsStore.setState({ settings });
  });
}

export const usePetSettingsStore = create<PetSettingsState>()((set) => ({
  settings: null,
  loaded: false,

  load: async () => {
    ensureSubscribed();
    const settings = await fetchPetSettings();
    if (settings) {
      applyToPump(settings);
      set({ settings, loaded: true });
      return;
    }
    // ⚠️ **问不到（web 构建）** —— 落回「问过了」那一档，不许永远转圈。
    set({ loaded: true });
  },

  setEnabled: async (enabled) => {
    const settings = await setPetEnabled(enabled);
    if (!settings) return;
    applyToPump(settings);
    set({ settings });
  },

  setSize: async (percent) => {
    const settings = await setPetSize(percent);
    if (!settings) return;
    applyToPump(settings);
    set({ settings });
  },

  setFps: async (fps) => {
    const settings = await setPetFps(fps);
    if (!settings) return;
    applyToPump(settings);
    set({ settings });
  },

  setGameMode: async (enabled) => {
    const settings = await setPetGameMode(enabled);
    if (!settings) return;
    applyToPump(settings);
    set({ settings });
  },
}));
