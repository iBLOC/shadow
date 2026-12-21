import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockPush = vi.hoisted(() => vi.fn(async () => {}));
const mockStatus = vi.hoisted(() => vi.fn(async (): Promise<unknown> => null));
/** **设备那一格的选择**（麦克风那一栏）—— 唤醒那一格直接读它。 */
const mockDeviceSelection = vi.hoisted(() => ({
  camera: 'default',
  microphone: 'default',
  speaker: 'default',
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'zh-CN' },
  }),
}));

vi.mock('../../../lib/wakeListener', () => ({
  fetchWakeStatus: () => mockStatus(),
  pushWakeConfig: () => mockPush(),
}));

// ⚠️ **设备 store 是那一把尺** —— 唤醒那一格不许自己解析持久化。
vi.mock('../../../stores/deviceStore', () => ({
  useDeviceStore: (selector: (s: { selection: Record<string, string> }) => unknown) =>
    selector({ selection: { ...mockDeviceSelection } }),
}));

import { WakeWordCard } from '../WakeWordCard';

/**
 * **唤醒那一格**（2026-12-20）—— 设置页里被推后又加回来的那一格。
 *
 * ⚠️ 承重三格：
 * · **没有开关** —— 「数字形象存在 ⇒ 始终开启」；
 * · **错误码 ⇒ 人话**（说真话，不含糊成「唤醒失败」）；
 * · **上一轮结局三态**都能显示（命中／未命中／超时）。
 */
const baseStatus = {
  state: 'listening',
  running: true,
  present: true,
  name: '小夏',
  aliases: [],
  deviceId: 'default',
  lastOutcome: null as string | null,
  lastMatched: null as string | null,
  lastErrorCode: null as string | null,
  modelReady: true,
};

describe('唤醒那一格', () => {
  afterEach(() => {
    cleanup();
    mockStatus.mockReset();
    mockPush.mockClear();
    mockDeviceSelection.microphone = 'default';
  });

  it('**没有开关** —— 形象在就一直在听', () => {
    render(<WakeWordCard />);
    // ⚠️ **不许有复选框** —— 用户逐字：「数字形象存在意味着始终开启」。
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByTestId('wake-word-always-on')).toBeTruthy();
  });

  it('名字改完会推给原生侧（否则原生侧还拿旧名字去匹配）', async () => {
    render(<WakeWordCard />);
    fireEvent.change(screen.getByTestId('wake-word-name-input'), {
      target: { value: '影' },
    });
    fireEvent.click(screen.getByTestId('wake-word-save'));
    await waitFor(() => expect(mockPush).toHaveBeenCalled());
  });

  it('麦克风那一格显示的是「系统默认」（没点名时）', async () => {
    render(<WakeWordCard />);
    await waitFor(() =>
      expect(screen.getByTestId('wake-word-mic').textContent).toBe(
        'settings.wakeWord.micDefault',
      ),
    );
  });

  it('麦克风那一格显示的是**设备那一格选的那台**（同一把尺）', async () => {
    mockDeviceSelection.microphone = 'wasapi_in_0123456789abcdef';
    render(<WakeWordCard />);
    await waitFor(() =>
      expect(screen.getByTestId('wake-word-mic').textContent).toBe(
        'wasapi_in_0123456789abcdef',
      ),
    );
  });

  it('错误码 ⇒ 人话（说真话，不含糊）', async () => {
    mockStatus.mockResolvedValue({
      ...baseStatus,
      state: 'error',
      lastErrorCode: 'WAKE_MIC_PERMISSION_DENIED',
    });
    render(<WakeWordCard />);
    await waitFor(() => {
      const node = screen.getByTestId('wake-word-error');
      expect(node.textContent).toContain(
        'settings.wakeWord.errors.micPermissionDenied',
      );
      expect(node.getAttribute('data-error-code')).toBe(
        'WAKE_MIC_PERMISSION_DENIED',
      );
    });
  });

  it('上一轮结局：超时也要能显示（三态不许塌成布尔）', async () => {
    mockStatus.mockResolvedValue({
      ...baseStatus,
      lastOutcome: 'timeout',
    });
    render(<WakeWordCard />);
    await waitFor(() =>
      expect(screen.getByTestId('wake-word-outcome').textContent).toContain(
        'settings.wakeWord.outcome.timeout',
      ),
    );
  });
});
