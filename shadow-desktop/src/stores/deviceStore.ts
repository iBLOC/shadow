import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@tauri-apps/api/core';
import { isTauri } from '../lib/platform';
import {
  DEVICE_KINDS,
  defaultSelectionMap,
  emptyDeviceMap,
  enumerateBrowserDevices,
  toAudioDescriptors,
  toCameraDescriptors,
  type DeviceDescriptor,
  type DeviceKind,
  type RawAudioDevice,
  type RawCameraDevice,
} from '../lib/devices';

export type { DeviceDescriptor, DeviceKind } from '../lib/devices';

/**
 * **设备选择的持久化面** —— 「用户点了哪一台」。
 *
 * ## 落盘口径
 *
 * · **只落选择**（三类各一个 id）⇒ ⇒ 落盘的是**系统 id**（稳定）
 *   ⇒ ⇒ 重启后仍然指着同一台设备。
 * · **不落枚举结果** —— 「此刻插着哪几台」是**现场**，落盘就是一句谎
 *   （拔了还写着在）⇒ ⇒ 与 `videoSourceStore` 的 `available` 同一形状。
 * · **不落错误** —— 同理（错误是现场）。
 *
 * ## 默认行为**不变**
 *
 * 初始选择 ＝ `'default'`（系统默认）⇒ ⇒ 三条链路的行为与今天**逐字
 * 相同**（今天谁也没点名过）。
 */
interface DeviceStoreState {
  /** 三类设备各一个选择（`'default'` ＝ 系统默认）。 */
  selection: Record<DeviceKind, string>;
  /** **现场**枚举结果（不落盘）。 */
  devices: Record<DeviceKind, DeviceDescriptor[]>;
  /** **现场**错误（不落盘）—— 「读不到」与「没有」分开说。 */
  errors: Partial<Record<DeviceKind, string>>;
  /** 最近一次枚举的时间戳。 */
  enumeratedAt?: number;
  /** 枚举三类设备。 */
  enumerate: () => Promise<void>;
  /** 选一台（`'default'` ＝ 系统默认）。 */
  select: (kind: DeviceKind, deviceId: string) => void;
}

/** 错误 ⇒ 一句能给人看的话。 */
function errorText(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'string') return e;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

/**
 * **枚举三类设备**。
 *
 * ⚠️ **桌面端走系统枚举，web 形态走浏览器枚举** —— 理由见
 *    `src/lib/devices.ts` 文件头（打包桌面端里浏览器那一侧 label 全空）。
 * ⚠️ **每一类各记各的错** —— 摄像头枚举失败不许把麦克风那一行也变成
 *    「失败」（三行是三件事）。
 */
async function enumerateAll(): Promise<{
  devices: Record<DeviceKind, DeviceDescriptor[]>;
  errors: Partial<Record<DeviceKind, string>>;
}> {
  const devices = emptyDeviceMap();
  const errors: Partial<Record<DeviceKind, string>> = {};

  if (!isTauri()) {
    // ⚠️ web 形态：没有系统枚举 ⇒ ⇒ 浏览器那一层兜底（label 可能是空的）。
    try {
      const list = await enumerateBrowserDevices();
      for (const d of list) devices[d.kind].push(d);
    } catch (e) {
      for (const kind of DEVICE_KINDS) errors[kind] = errorText(e);
    }
    return { devices, errors };
  }

  // ❶ 摄像头 —— 相机刀那条命令（`enumerate_uvc`）。
  try {
    const raw = await invoke<RawCameraDevice[]>('enumerate_uvc');
    devices.camera = toCameraDescriptors(raw ?? []);
  } catch (e) {
    errors.camera = errorText(e);
  }

  // ❷ 麦克风 ＋ 扬声器 —— 本刀新增那条命令（WASAPI）。
  try {
    const raw = await invoke<RawAudioDevice[]>('enumerate_audio_devices');
    for (const d of toAudioDescriptors(raw ?? [])) devices[d.kind].push(d);
  } catch (e) {
    errors.microphone = errorText(e);
    errors.speaker = errorText(e);
  }

  return { devices, errors };
}

export const useDeviceStore = create<DeviceStoreState>()(
  persist(
    (set, get) => ({
      selection: defaultSelectionMap(),
      devices: emptyDeviceMap(),
      errors: {},

      enumerate: async () => {
        const { devices, errors } = await enumerateAll();
        set({ devices, errors, enumeratedAt: Date.now() });
      },

      select: (kind, deviceId) => {
        // ⚠️ **只接受这一类别的 id** —— 不许把摄像头 id 存成麦克风的选择
        // （那会让界面上「麦克风」那一行指向一台摄像头）。
        const known = get().devices[kind].some((d) => d.deviceId === deviceId);
        const value = deviceId === 'default' || known ? deviceId : 'default';
        set({
          selection: { ...get().selection, [kind]: value },
        });
      },
    }),
    {
      name: 'shadow.devices.v1',
      // ⚠️ **只落选择**（`partialize`）—— 枚举结果是现场，不落盘
      //   （拔了还写着在 ＝ 一句谎）。
      partialize: (state) => ({ selection: state.selection }),
    },
  ),
);
