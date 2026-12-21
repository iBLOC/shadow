// @vitest-environment jsdom
/**
 * **「设备」那张卡** —— 四条判据：
 *
 * ① **三类设备各一行**（摄像头／麦克风／扬声器），每行一个下拉 ＋ 一个
 *    试听或测试按钮；
 * ② **枚举结果进得来** —— 打开麦克风那一行的下拉，能看到系统枚举到的那台；
 * ③ **选了就落盘**（落的是系统 id）—— 这一格是「设置页可持久化」的正面读数；
 * ④ **用共享卡皮**（`data-settings-card`）—— 不许另起一套控件样式。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const invokeMock = vi.hoisted(() => vi.fn());

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    // ⚠️ **键透传 ＋ 变量替换** —— 键名用来定位，`{{message}}` 那一档
    //   **要真的被换掉**（否则「错误说出来」这一格在判据里看不见）。
    t: (key: string, opts?: Record<string, unknown>) =>
      opts
        ? key.replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(opts[name] ?? ''))
        : key,
  }),
}));

import { DevicesCard } from '../DevicesCard';
import { useDeviceStore } from '../../../stores/deviceStore';
import {
  DEFAULT_DEVICE_ID,
  defaultSelectionMap,
  emptyDeviceMap,
} from '../../../lib/devices';
import { openOptions } from '../../../../tests/helpers/select';

const KEY = 'shadow.devices.v1';

beforeEach(() => {
  localStorage.clear();
  invokeMock.mockReset();
  (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
  useDeviceStore.setState({
    selection: defaultSelectionMap(),
    devices: emptyDeviceMap(),
    errors: {},
  });
  invokeMock.mockImplementation(async (cmd: string) => {
    if (cmd === 'enumerate_uvc') {
      return [{ deviceId: 'uvc_a', label: 'Camera A' }];
    }
    if (cmd === 'enumerate_audio_devices') {
      return [
        { deviceId: 'wasapi_in_a', label: 'Mic A', kind: 'microphone', isDefault: true, state: 'active' },
        { deviceId: 'wasapi_out_a', label: 'Speaker A', kind: 'speaker', state: 'active' },
      ];
    }
    return [];
  });
});

describe('DevicesCard', () => {
  it('① 三类设备各一行（下拉 ＋ 试听或测试按钮）', () => {
    render(<DevicesCard />);
    for (const kind of ['camera', 'microphone', 'speaker']) {
      expect(screen.getByTestId(`devices-select-${kind}`)).toBeInTheDocument();
      expect(screen.getByTestId(`devices-test-${kind}`)).toBeInTheDocument();
    }
    // ⚠️ ④ 用的是**共享卡皮** —— 不许另起一套控件样式。
    expect(screen.getByTestId('settings-card-devices')).toHaveAttribute(
      'data-settings-card',
    );
  });

  it('② 枚举结果进得来（系统枚举到的那台出现在下拉里）', async () => {
    render(<DevicesCard />);
    const trigger = screen.getByTestId('devices-select-microphone');
    await waitFor(() => {
      expect(useDeviceStore.getState().devices.microphone).toHaveLength(1);
    });
    const options = await openOptions(trigger);
    // ⚠️ 那一项的**可见文字**还带着「（系统默认）」后缀 ⇒ ⇒ 判据按**包含**
    //   读，不按逐字相等读（文案会变，身份不变）。
    expect(options.some((o) => o.label.includes('Mic A'))).toBe(true);
    // ⚠️ 第一项恒是「系统默认」⇒ ⇒ 默认行为不变。
    expect(options[0].label).toBe('settings.devices.systemDefault');
  });

  it('③ 选了就落盘（落的是系统 id）', async () => {
    render(<DevicesCard />);
    const trigger = screen.getByTestId('devices-select-microphone');
    await waitFor(() => {
      expect(useDeviceStore.getState().devices.microphone).toHaveLength(1);
    });
    await openOptions(trigger);
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (el) => (el.textContent ?? '').includes('Mic A'),
    );
    expect(option).toBeTruthy();
    fireEvent.click(option as HTMLElement);

    await waitFor(() => {
      expect(useDeviceStore.getState().selection.microphone).toBe('wasapi_in_a');
    });
    const persisted = JSON.parse(localStorage.getItem(KEY) as string);
    expect(persisted.state.selection.microphone).toBe('wasapi_in_a');
    expect(persisted.state.selection.camera).toBe(DEFAULT_DEVICE_ID);
  });

  it('④ 枚举失败要说真话（不是「这台机器没有设备」）', async () => {
    invokeMock.mockImplementation(async (cmd: string) => {
      if (cmd === 'enumerate_audio_devices') throw new Error('DEVICES_ENUMERATE_FAILED');
      return [];
    });
    render(<DevicesCard />);
    await waitFor(() => {
      expect(screen.getByTestId('devices-error-microphone')).toBeInTheDocument();
    });
    expect(
      screen.getByTestId('devices-error-microphone').textContent ?? '',
    ).toContain('DEVICES_ENUMERATE_FAILED');
  });
});
