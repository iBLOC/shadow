/**
 * 桌宠设置 —— 前端那一侧的接缝（**真相源在 Rust 那一侧**）。
 *
 * ⚠️ **为什么不在 localStorage 里存第二份** —— 桌面端的设置落在
 *    `config.json` 的 `pet` 那一格（Rust 侧）⇒ ⇒ 前端再存一份
 *    ⇒ ⇒ 两把尺 ⇒ ⇒ 「设置页显示开着、桌宠却不在」就是这么来的。
 *
 * ⚠️ **事件是主路** —— 设置变了 ⇒ ⇒ Rust 主动发 `pet://settings`
 *    ⇒ ⇒ 前端不必轮询（隐藏页的计时器会被降频 ⇒ ⇒ 轮询不可靠）。
 */
import { safeEventListen, safeInvoke } from './tauriSafe';

/** 桌宠设置 —— 与 Rust 侧 `PetSettingsView` 一一对应。 */
export interface PetSettings {
  /** 桌宠开关（用户想要它在场吗）。 */
  enabled: boolean;
  /** 大小（百分比）。 */
  sizePercent: number;
  /** 帧率（fps）。 */
  fps: number;
  /** 游戏模式（运行时态，**不落盘**）。 */
  gameMode: boolean;
  /** 此刻该不该在屏幕上（＝ 开关 ＆ 非游戏模式）。 */
  effectiveVisible: boolean;
  /** 桌宠窗该多大（物理像素）。 */
  displayWidth: number;
  /** 桌宠窗该多大（物理像素）。 */
  displayHeight: number;
  /** 离屏帧多大（**显示像素的 2 倍**）。 */
  frameWidth: number;
  /** 离屏帧多大（**显示像素的 2 倍**）。 */
  frameHeight: number;
  /** 名义帧间隔（毫秒）。 */
  frameIntervalMs: number;
}

/** **桌宠设置事件名** —— 与 Rust 侧 `PET_SETTINGS_EVENT` 一一对应。 */
export const PET_SETTINGS_EVENT = 'pet://settings';

/** 读桌宠设置（问不到就是 `null` —— 「问不到」与「没有」是两件事）。 */
export async function fetchPetSettings(): Promise<PetSettings | null> {
  return safeInvoke<PetSettings>('pet_settings_get', undefined, null);
}

/** 桌宠开关 —— 落盘 ＋ 生效（Rust 侧做）。 */
export async function setPetEnabled(enabled: boolean): Promise<PetSettings | null> {
  return safeInvoke<PetSettings>('pet_settings_set_enabled', { enabled }, null);
}

/** 桌宠大小（百分比）—— 落盘 ＋ 窗口尺寸 ＋ 离屏 2 倍重建（Rust 侧做）。 */
export async function setPetSize(percent: number): Promise<PetSettings | null> {
  return safeInvoke<PetSettings>('pet_settings_set_size', { percent }, null);
}

/** 桌宠帧率 —— 落盘 ＋ 动作步长对齐（Rust 侧做）。 */
export async function setPetFps(fps: number): Promise<PetSettings | null> {
  return safeInvoke<PetSettings>('pet_settings_set_fps', { fps }, null);
}

/** 游戏模式 —— 运行时态（不落盘）。 */
export async function setPetGameMode(enabled: boolean): Promise<PetSettings | null> {
  return safeInvoke<PetSettings>('pet_settings_set_game_mode', { enabled }, null);
}

/**
 * 订阅「设置变了」—— Rust 侧主动说。
 *
 * @returns 退订函数。
 */
export function subscribePetSettings(
  onSettings: (settings: PetSettings) => void,
): () => void {
  let unlisten: (() => void) | null = null;
  let cancelled = false;
  void safeEventListen<PetSettings>(PET_SETTINGS_EVENT, (payload) => {
    if (payload) onSettings(payload);
  }).then((off) => {
    if (cancelled) {
      off();
      return;
    }
    unlisten = off;
  });
  return () => {
    cancelled = true;
    unlisten?.();
    unlisten = null;
  };
}
