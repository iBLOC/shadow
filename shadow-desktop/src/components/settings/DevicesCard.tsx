/**
 * **设置页的「设备」卡** —— 摄像头／麦克风／扬声器三类各一行。
 *
 * ## 这一刀只做「描述与选择」
 *
 * ⚠️ **不碰采集与播放的实现** —— 陪伴模式视觉链（取帧）与语音链
 *    （录音／朗读）那两把的范围。
 *    ⇒ ⇒ 这一张卡**只**做：枚举 → 下拉 → 落盘 → 试听／测试。
 *    ⇒ ⇒ 「选了哪台」怎么被那条链消费，是**那两把**的事（口径见
 *    `docs/superpowers/architecture/2026-12-20-desktop-device-selection-contract.md`）。
 *
 * ## 三个测试按钮各证明什么
 *
 * · **摄像头** —— 采一帧出来（`camera_capture`）⇒ ⇒ 证明「这台能用」。
 * · **麦克风** —— 打开选中的那台麦克风，听 3 秒电平 ⇒ ⇒ 证明「这台能响」。
 *   ⚠️ 电平表**复用产品那份** `createWebAudioMeter`（不另写一份 RMS）。
 * · **扬声器** —— 播一段 0.6 秒的合成音 ⇒ ⇒ 证明「这台能出声」。
 *   ⚠️ **能指定输出设备吗** —— `HTMLMediaElement.setSinkId` 是**浏览器
 *   层**的接口（id 与系统 id 不可互推）⇒ ⇒ 走**名字映射**；
 *   而 **Web Speech 根本不接受设备 id** ⇒ ⇒ 那一格**说真话**，不假装。
 *
 * ## 「读不到」与「没有」分开说
 *
 * 枚举失败 ⇒ ⇒ 那一行显示错误码／原文；枚举成功但一台都没有 ⇒ ⇒
 * 另一句话。**两者不许混成一句「没有设备」**。
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, Mic, RefreshCw, Volume2 } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { Button } from '../ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { SettingsCard, SettingRow } from './SettingsCard';
import { useDeviceStore } from '../../stores/deviceStore';
import {
  DEFAULT_DEVICE_ID,
  activeDevices,
  enumerateBrowserDevices,
  matchBrowserDevice,
  resolveSelection,
  type DeviceDescriptor,
  type DeviceKind,
} from '../../lib/devices';
import { encodeWav16Bit } from '../../lib/audio';
import { createWebAudioMeter, type AmplitudeMeter } from '../../lib/voiceEndpointDetector';

/** 一次探针（测试按钮）的状态。 */
interface ProbeState {
  status: 'idle' | 'busy' | 'ok' | 'error';
  message?: string;
  /** 摄像头那一格：取到的那一帧（data URL）。 */
  frameUrl?: string;
}

const IDLE: Record<DeviceKind, ProbeState> = {
  camera: { status: 'idle' },
  microphone: { status: 'idle' },
  speaker: { status: 'idle' },
};

/** **错误 ⇒ 一句能给人看的话**。 */
function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * **合成一段 0.6 秒的测试音**（440 Hz 正弦）—— 复用产品那份 WAV 编码器
 * （`src/lib/audio.ts` 的 `encodeWav16Bit`）⇒ ⇒ 不另写一份 WAV 头。
 */
function makeTestToneDataUri(): string {
  const rate = 16000;
  const count = Math.round(rate * 0.6);
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    samples[i] = 0.25 * Math.sin((2 * Math.PI * 440 * i) / rate);
  }
  const bytes = encodeWav16Bit(samples, rate);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

/** **能指定输出设备的那个元素**（`setSinkId` 不在旧版 lib.dom 里）。 */
type SinkCapable = HTMLMediaElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

export function DevicesCard() {
  const { t } = useTranslation();
  const { selection, devices, errors, enumeratedAt, enumerate, select } = useDeviceStore();
  // ⚠️ **枚举还没跑完 ≠ 「没有设备」** ⇒ ⇒ 那几毫秒里不许先说「你选的那台
  //    不在」／「一个都没枚举到」—— 那是**还没查就说没了**。
  const ready = enumeratedAt !== undefined;
  const [probe, setProbe] = useState<Record<DeviceKind, ProbeState>>(IDLE);
  const [liveLevel, setLiveLevel] = useState(0);

  // ⚠️ **进页面就枚举一次** —— 设备是「此刻」的现场（用户刚插上的那台
  //    不会自己出现在下拉里）。
  useEffect(() => {
    void enumerate();
  }, [enumerate]);

  const setProbeFor = useCallback((kind: DeviceKind, next: ProbeState) => {
    setProbe((prev) => ({ ...prev, [kind]: next }));
  }, []);

  // ── 摄像头：采一帧 ────────────────────────────────────────────────
  const testCamera = useCallback(async () => {
    setProbeFor('camera', { status: 'busy' });
    try {
      const target = resolveSelection(selection.camera, devices.camera);
      const frame = await invoke<{
        jpegB64: string;
        width: number;
        height: number;
        label: string;
      }>(
        'camera_capture',
        target.status === 'selected' && target.device
          ? { deviceId: target.device.deviceId }
          : undefined,
      );
      setProbeFor('camera', {
        status: 'ok',
        message: t('settings.devices.cameraTestOk', {
          label: frame.label,
          width: frame.width,
          height: frame.height,
        }),
        frameUrl: `data:image/jpeg;base64,${frame.jpegB64}`,
      });
    } catch (e) {
      setProbeFor('camera', {
        status: 'error',
        message: t('settings.devices.cameraTestFailed', { message: errorText(e) }),
      });
    }
  }, [devices.camera, selection.camera, setProbeFor, t]);

  // ── 麦克风：听 3 秒电平 ───────────────────────────────────────────
  const testMicrophone = useCallback(async () => {
    setProbeFor('microphone', { status: 'busy' });
    setLiveLevel(0);
    let stream: MediaStream | null = null;
    let meter: AmplitudeMeter | null = null;
    let unsubscribe: (() => void) | null = null;
    try {
      const target = resolveSelection(selection.microphone, devices.microphone);
      let deviceId: string | undefined;
      let label = t('settings.devices.systemDefault');
      if (target.status === 'selected' && target.device) {
        // ⚠️ **系统 id ⇒ 浏览器 id 只能靠名字映射**（两套 id 不可互推）。
        const browserDevices = await enumerateBrowserDevices().catch(
          () => [] as DeviceDescriptor[],
        );
        const hit = matchBrowserDevice(target.device, browserDevices);
        if (hit) {
          deviceId = hit.deviceId;
          label = target.device.label;
        } else {
          label = `${target.device.label} → ${t('settings.devices.systemDefault')}`;
        }
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      meter = createWebAudioMeter(stream);
      let peak = 0;
      unsubscribe = meter.subscribe((level) => {
        peak = Math.max(peak, level);
        setLiveLevel(level);
      });
      await new Promise((resolve) => setTimeout(resolve, 3000));
      setProbeFor('microphone', {
        status: 'ok',
        message: t('settings.devices.micTestOk', {
          peak: peak.toFixed(3),
          device: label,
        }),
      });
    } catch (e) {
      setProbeFor('microphone', {
        status: 'error',
        message: t('settings.devices.micTestFailed', { message: errorText(e) }),
      });
    } finally {
      unsubscribe?.();
      meter?.stop();
      stream?.getTracks().forEach((track) => track.stop());
      setLiveLevel(0);
    }
  }, [devices.microphone, selection.microphone, setProbeFor, t]);

  // ── 扬声器：播一段合成音 ─────────────────────────────────────────
  const testSpeaker = useCallback(async () => {
    setProbeFor('speaker', { status: 'busy' });
    try {
      const target = resolveSelection(selection.speaker, devices.speaker);
      const audio = new Audio(makeTestToneDataUri()) as SinkCapable;
      let label = t('settings.devices.systemDefault');
      let note = '';
      if (target.status === 'selected' && target.device) {
        const browserDevices = await enumerateBrowserDevices().catch(
          () => [] as DeviceDescriptor[],
        );
        const hit = matchBrowserDevice(target.device, browserDevices);
        if (hit && typeof audio.setSinkId === 'function') {
          await audio.setSinkId(hit.deviceId);
          label = target.device.label;
        } else {
          // ⚠️ **说真话** —— 这一条播放链路**没有**把声音送到指定设备的能力。
          label = `${target.device.label} → ${t('settings.devices.systemDefault')}`;
          note = t('settings.devices.speakerNoSink');
        }
      }
      await audio.play();
      setProbeFor('speaker', {
        status: 'ok',
        message: `${t('settings.devices.speakerTestOk', { device: label })}${note}`,
      });
    } catch (e) {
      setProbeFor('speaker', {
        status: 'error',
        message: t('settings.devices.speakerTestFailed', { message: errorText(e) }),
      });
    }
  }, [devices.speaker, selection.speaker, setProbeFor, t]);

  const rows = useMemo(
    () => [
      {
        kind: 'camera' as DeviceKind,
        icon: <Camera className="h-4 w-4" />,
        label: t('settings.devices.camera'),
        description: t('settings.devices.cameraDescription'),
        action: t('settings.devices.test'),
        onAction: () => void testCamera(),
        busy: probe.camera.status === 'busy',
      },
      {
        kind: 'microphone' as DeviceKind,
        icon: <Mic className="h-4 w-4" />,
        label: t('settings.devices.microphone'),
        description: t('settings.devices.microphoneDescription'),
        action: t('settings.devices.test'),
        onAction: () => void testMicrophone(),
        busy: probe.microphone.status === 'busy',
      },
      {
        kind: 'speaker' as DeviceKind,
        icon: <Volume2 className="h-4 w-4" />,
        label: t('settings.devices.speaker'),
        description: t('settings.devices.speakerDescription'),
        action: t('settings.devices.listen'),
        onAction: () => void testSpeaker(),
        busy: probe.speaker.status === 'busy',
      },
    ],
    [probe.camera.status, probe.microphone.status, probe.speaker.status, t, testCamera, testMicrophone, testSpeaker],
  );

  return (
    <SettingsCard
      title={t('settings.devices.title')}
      description={t('settings.devices.description')}
      icon={<Camera size={20} />}
      testId="settings-card-devices"
      badge={
        <Button
          variant="ghost"
          size="sm"
          data-testid="devices-refresh"
          onClick={() => void enumerate()}
        >
          <RefreshCw className="h-4 w-4" />
          {t('settings.devices.refresh')}
        </Button>
      }
    >
      {rows.map((row) => {
        const list = devices[row.kind];
        const options = activeDevices(list);
        const resolved = resolveSelection(selection[row.kind], list);
        const state = probe[row.kind];
        const error = errors[row.kind];
        return (
          <SettingRow
            key={row.kind}
            label={row.label}
            description={row.description}
          >
            <div className="flex flex-col items-end gap-2">
              <div className="flex items-center gap-2">
                <Select
                  value={selection[row.kind]}
                  onValueChange={(v) => select(row.kind, v)}
                  disabled={!ready || options.length === 0}
                >
                  <SelectTrigger
                    className="w-[240px]"
                    data-testid={`devices-select-${row.kind}`}
                  >
                    <SelectValue
                      placeholder={t('settings.devices.systemDefault')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={DEFAULT_DEVICE_ID}>
                      {t('settings.devices.systemDefault')}
                    </SelectItem>
                    {resolved.status === 'unavailable' && (
                      <SelectItem value={selection[row.kind]} disabled>
                        {t('settings.devices.unavailable')}
                      </SelectItem>
                    )}
                    {options.map((d) => (
                      <SelectItem key={d.deviceId} value={d.deviceId}>
                        {d.label}
                        {d.isDefault ? `（${t('settings.devices.systemDefaultBadge')}）` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  data-testid={`devices-test-${row.kind}`}
                  onClick={row.onAction}
                  disabled={row.busy}
                >
                  {row.action}
                </Button>
              </div>
              {error && (
                <p
                  className="max-w-[420px] text-xs text-destructive"
                  data-testid={`devices-error-${row.kind}`}
                >
                  {/* ⚠️ **错误原文逐字显示** —— 那是机器给的码
                      （「DEVICES_ENUMERATE_FAILED」那一类）⇒ ⇒ 不许被翻译吞掉。 */}
                  {t('settings.devices.enumerateFailed')}
                  {error}
                </p>
              )}
              {!ready && (
                <p
                  className="max-w-[420px] text-xs text-muted-foreground"
                  data-testid={`devices-enumerating-${row.kind}`}
                >
                  {t('settings.devices.enumerating')}
                </p>
              )}
              {ready && !error && options.length === 0 && (
                <p
                  className="max-w-[420px] text-xs text-muted-foreground"
                  data-testid={`devices-empty-${row.kind}`}
                >
                  {t('settings.devices.noDevices')}
                </p>
              )}
              {ready && resolved.status === 'unavailable' && (
                <p
                  className="max-w-[420px] text-xs text-muted-foreground"
                  data-testid={`devices-unavailable-${row.kind}`}
                >
                  {t('settings.devices.selectedUnavailable')}
                </p>
              )}
              {row.kind === 'microphone' && liveLevel > 0 && (
                <div
                  className="h-1.5 w-[240px] overflow-hidden rounded bg-muted"
                  data-testid="devices-level-microphone"
                >
                  <div
                    className="h-full bg-foreground/70"
                    style={{ width: `${Math.min(100, liveLevel * 100)}%` }}
                  />
                </div>
              )}
              {state.status === 'ok' && state.message && (
                <p
                  className="max-w-[420px] text-xs text-muted-foreground"
                  data-testid={`devices-status-${row.kind}`}
                >
                  {state.message}
                </p>
              )}
              {state.status === 'error' && state.message && (
                <p
                  className="max-w-[420px] text-xs text-destructive"
                  data-testid={`devices-status-${row.kind}`}
                >
                  {state.message}
                </p>
              )}
              {state.frameUrl && (
                <img
                  src={state.frameUrl}
                  alt={t('settings.devices.cameraFrameAlt')}
                  className="h-24 w-auto rounded border border-border"
                  data-testid="devices-frame-camera"
                />
              )}
            </div>
          </SettingRow>
        );
      })}
    </SettingsCard>
  );
}
