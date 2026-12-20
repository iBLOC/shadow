// @vitest-environment jsdom
/**
 * **设备选择的持久化面** —— 五条判据：
 *
 * ① 枚举走**系统命令**（桌面端）：摄像头走 `enumerate_uvc`，麦克风／
 *    扬声器走 `enumerate_audio_devices`；
 * ② **每一类各记各的错** —— 摄像头枚举失败不许把麦克风那一行也变成失败；
 * ③ 选择**落盘**（落的是系统 id）；
 * ④ **枚举结果不落盘** —— 「此刻插着哪几台」是现场，落盘就是一句谎；
 * ⑤ **不认别的类别的 id** —— 摄像头 id 不许被存成麦克风的选择。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const invokeMock = vi.hoisted(() => vi.fn());

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

import { useDeviceStore } from '../../src/stores/deviceStore';
import {
  DEFAULT_DEVICE_ID,
  defaultSelectionMap,
  emptyDeviceMap,
} from '../../src/lib/devices';

const KEY = 'shadow.devices.v1';

/** 桌面端形态：`isTauri()` 走真判定 ⇒ ⇒ 走系统枚举那条路。 */
function enterDesktopMode(): void {
  (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
}

beforeEach(() => {
  localStorage.clear();
  invokeMock.mockReset();
  enterDesktopMode();
  useDeviceStore.setState({
    selection: defaultSelectionMap(),
    devices: emptyDeviceMap(),
    errors: {},
  });
});

describe('device store', () => {
  it('① 枚举走系统命令：摄像头一条、音频一条', async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === 'enumerate_uvc') {
        return [{ deviceId: 'uvc_a', label: 'Camera A', platformPath: '\\\\?\\usb#vid_x' }];
      }
      if (cmd === 'enumerate_audio_devices') {
        return [
          { deviceId: 'wasapi_in_a', label: 'Mic A', kind: 'microphone', isDefault: true, state: 'active' },
          { deviceId: 'wasapi_out_a', label: 'Speaker A', kind: 'speaker', state: 'active' },
        ];
      }
      throw new Error(`unexpected command: ${cmd}`);
    });

    await useDeviceStore.getState().enumerate();
    const { devices, errors } = useDeviceStore.getState();
    expect(errors).toEqual({});
    expect(devices.camera.map((d) => d.deviceId)).toEqual(['uvc_a']);
    expect(devices.microphone.map((d) => d.deviceId)).toEqual(['wasapi_in_a']);
    expect(devices.speaker.map((d) => d.deviceId)).toEqual(['wasapi_out_a']);
    expect(devices.microphone[0].isDefault).toBe(true);
  });

  it('② 每一类各记各的错 —— 摄像头枚举失败不许连累麦克风', async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === 'enumerate_uvc') throw new Error('CAMERA_ENUMERATE_FAILED');
      if (cmd === 'enumerate_audio_devices') {
        return [
          { deviceId: 'wasapi_in_a', label: 'Mic A', kind: 'microphone', state: 'active' },
        ];
      }
      throw new Error(`unexpected command: ${cmd}`);
    });

    await useDeviceStore.getState().enumerate();
    const { devices, errors } = useDeviceStore.getState();
    expect(errors.camera).toContain('CAMERA_ENUMERATE_FAILED');
    expect(errors.microphone).toBeUndefined();
    expect(errors.speaker).toBeUndefined();
    // ⚠️ 摄像头那一类失败 ⇒ ⇒ 那一类**空**，但别的一类照常有。
    expect(devices.camera).toEqual([]);
    expect(devices.microphone).toHaveLength(1);
  });

  it('③ 选择落盘（落的是系统 id）', async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === 'enumerate_audio_devices') {
        return [
          { deviceId: 'wasapi_in_a', label: 'Mic A', kind: 'microphone', state: 'active' },
          { deviceId: 'wasapi_in_b', label: 'Mic B', kind: 'microphone', state: 'active' },
        ];
      }
      return [];
    });
    await useDeviceStore.getState().enumerate();
    useDeviceStore.getState().select('microphone', 'wasapi_in_b');

    expect(useDeviceStore.getState().selection.microphone).toBe('wasapi_in_b');
    const raw = localStorage.getItem(KEY);
    expect(raw).not.toBeNull();
    const persisted = JSON.parse(raw as string);
    expect(persisted.state.selection.microphone).toBe('wasapi_in_b');
    // ⚠️ 别的两类的默认**不许**被这一次的写带着变。
    expect(persisted.state.selection.camera).toBe(DEFAULT_DEVICE_ID);
    expect(persisted.state.selection.speaker).toBe(DEFAULT_DEVICE_ID);
  });

  it('④ 枚举结果不落盘（现场不是状态）', async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === 'enumerate_audio_devices') {
        return [
          { deviceId: 'wasapi_in_a', label: 'Mic A', kind: 'microphone', state: 'active' },
        ];
      }
      return [];
    });
    await useDeviceStore.getState().enumerate();
    useDeviceStore.getState().select('microphone', 'wasapi_in_a');

    const persisted = JSON.parse(localStorage.getItem(KEY) as string);
    expect(persisted.state.devices).toBeUndefined();
    expect(persisted.state.errors).toBeUndefined();
    expect(JSON.stringify(persisted)).not.toContain('Mic A');
  });

  it('⑤ 不认别的类别的 id —— 摄像头 id 不许被存成麦克风的选择', async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === 'enumerate_uvc') {
        return [{ deviceId: 'uvc_a', label: 'Camera A' }];
      }
      if (cmd === 'enumerate_audio_devices') {
        return [
          { deviceId: 'wasapi_in_a', label: 'Mic A', kind: 'microphone', state: 'active' },
        ];
      }
      return [];
    });
    await useDeviceStore.getState().enumerate();

    // 先把麦克风点成一台真的麦克风，再拿摄像头 id 去覆盖它。
    useDeviceStore.getState().select('microphone', 'wasapi_in_a');
    useDeviceStore.getState().select('microphone', 'uvc_a');
    expect(useDeviceStore.getState().selection.microphone).toBe(DEFAULT_DEVICE_ID);
  });

  it('默认行为不变：三类初始选择都是「系统默认」', () => {
    const { selection } = useDeviceStore.getState();
    expect(selection.camera).toBe(DEFAULT_DEVICE_ID);
    expect(selection.microphone).toBe(DEFAULT_DEVICE_ID);
    expect(selection.speaker).toBe(DEFAULT_DEVICE_ID);
  });
});
