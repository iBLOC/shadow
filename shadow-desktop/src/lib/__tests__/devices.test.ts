import { describe, it, expect } from 'vitest';
import {
  DEFAULT_DEVICE_ID,
  activeDevices,
  defaultSelectionMap,
  emptyDeviceMap,
  matchBrowserDevice,
  normalizeDeviceLabel,
  resolveSelection,
  toAudioDescriptors,
  toBrowserDescriptors,
  toCameraDescriptors,
  type DeviceDescriptor,
} from '../devices';

/**
 * **设备契约**的判据 —— 六条钉死：
 *
 * ① **默认设备是哨兵值**，不是某台设备的 id（且与 Rust 侧逐字相同）；
 * ② **相机的「系统默认」＝ 枚举序第一台**（`camera_capture` 的语义）；
 * ③ **读不到名字就退回 id** —— 不编假名；
 * ④ **不可用设备不进下拉但也不消失**（`activeDevices` 只给下拉用）；
 * ⑤ **「没枚举到」≠「没有设备」**（`resolveSelection` 的三态）；
 * ⑥ **系统 id ⇒ 浏览器 id 只能按名字映射**，匹配不到就是匹配不到。
 */

describe('devices contract', () => {
  it('① 默认设备是哨兵值，且与 Rust 侧逐字相同', () => {
    expect(DEFAULT_DEVICE_ID).toBe('default');
    const selection = defaultSelectionMap();
    expect(selection.camera).toBe('default');
    expect(selection.microphone).toBe('default');
    expect(selection.speaker).toBe('default');
    // ⚠️ 哨兵值**不是**任何一台真实设备的 id ⇒ 真实 id 不会撞上它。
    expect(DEFAULT_DEVICE_ID).not.toBe('uvc_0123456789abcdef');
    expect(DEFAULT_DEVICE_ID).not.toBe('wasapi_in_0123456789abcdef');
  });

  it('② 相机的系统默认＝枚举序第一台（camera_capture 的语义）', () => {
    const list = toCameraDescriptors([
      { deviceId: 'uvc_a', label: 'Camera A' },
      { deviceId: 'uvc_b', label: 'Camera B' },
    ]);
    expect(list).toHaveLength(2);
    expect(list[0].isDefault).toBe(true);
    expect(list[1].isDefault).toBe(false);
    expect(list[0].kind).toBe('camera');
    expect(list[0].source).toBe('system');
    expect(list[0].state).toBe('active');
  });

  it('③ 读不到名字就退回 id —— 不编假名', () => {
    const list = toCameraDescriptors([{ deviceId: 'uvc_a', label: '' }]);
    expect(list[0].label).toBe('uvc_a');
    const audio = toAudioDescriptors([
      { deviceId: 'wasapi_in_a', label: '', kind: 'microphone' },
    ]);
    expect(audio[0].label).toBe('wasapi_in_a');
  });

  it('④ 音频枚举只认 microphone／speaker 两类，其余丢掉', () => {
    const list = toAudioDescriptors([
      { deviceId: 'wasapi_in_a', label: 'Mic', kind: 'microphone', isDefault: true, state: 'active' },
      { deviceId: 'wasapi_out_a', label: 'Speaker', kind: 'speaker', state: 'notpresent' },
      { deviceId: 'x', label: '别的东西', kind: 'headphone' },
    ]);
    expect(list.map((d) => d.kind)).toEqual(['microphone', 'speaker']);
    expect(list[0].isDefault).toBe(true);
    expect(list[1].state).toBe('notpresent');
    expect(list[1].source).toBe('system');
  });

  it('④b 不可用的设备不进下拉，但仍然留在完整列表里', () => {
    const list = toAudioDescriptors([
      { deviceId: 'wasapi_in_a', label: '在的', kind: 'microphone', state: 'active' },
      { deviceId: 'wasapi_in_b', label: '拔了的', kind: 'microphone', state: 'unplugged' },
    ]);
    expect(activeDevices(list).map((d) => d.deviceId)).toEqual(['wasapi_in_a']);
    expect(list).toHaveLength(2);
  });

  it('⑤ 「没枚举到」≠「没有设备」—— 三态分开', () => {
    const list = toAudioDescriptors([
      { deviceId: 'wasapi_in_a', label: '在的', kind: 'microphone', state: 'active' },
    ]);
    expect(resolveSelection('default', list).status).toBe('default');
    expect(resolveSelection(undefined, list).status).toBe('default');
    const hit = resolveSelection('wasapi_in_a', list);
    expect(hit.status).toBe('selected');
    expect(hit.device?.label).toBe('在的');
    // ⚠️ 点名的那台这次没枚举到 ⇒ ⇒ unavailable（**不是**「没有设备」）。
    expect(resolveSelection('wasapi_in_zzz', list).status).toBe('unavailable');
    // ⚠️ **枚举到了但现在不能用**（拔了／被禁用／不在位）⇒ ⇒ 同一句实话。
    const gone = toAudioDescriptors([
      { deviceId: 'wasapi_in_gone', label: '拔了的', kind: 'microphone', state: 'unplugged' },
    ]);
    expect(resolveSelection('wasapi_in_gone', gone).status).toBe('unavailable');
    // ⚠️ `unknown` ＝「判不出来」⇒ ⇒ **不算不可用**（浏览器那一侧没有状态位）。
    const unknown = toBrowserDescriptors([
      { deviceId: 'hash-1', kind: 'audioinput', label: 'Mic', groupId: 'g' },
    ]);
    expect(resolveSelection('hash-1', unknown).status).toBe('selected');
  });

  it('⑥ 系统 id ⇒ 浏览器 id 只能按名字映射；匹配不到就是匹配不到', () => {
    const system: DeviceDescriptor = {
      deviceId: 'wasapi_in_a',
      label: '麦克风 (Realtek(R) Audio)',
      kind: 'microphone',
      source: 'system',
      isDefault: false,
      state: 'active',
    };
    const browser = toBrowserDescriptors([
      { deviceId: 'browser-hash-1', kind: 'audioinput', label: '麦克风 (Realtek(R) Audio)', groupId: 'g1' },
      { deviceId: 'browser-hash-2', kind: 'audiooutput', label: '扬声器 (Realtek(R) Audio)', groupId: 'g2' },
    ]);
    const hit = matchBrowserDevice(system, browser);
    expect(hit?.deviceId).toBe('browser-hash-1');
    // ⚠️ 大小写与空白归一（系统的名字与浏览器的名字可能差一个空格）。
    expect(
      matchBrowserDevice(
        { ...system, label: '  麦克风 (realtek(r) audio) ' },
        browser,
      )?.deviceId,
    ).toBe('browser-hash-1');
    // ⚠️ **不跨类别**匹配（同名的一进一出不是同一台）。
    const speakerSystem: DeviceDescriptor = {
      ...system,
      kind: 'speaker',
      label: '扬声器 (Realtek(R) Audio)',
    };
    expect(matchBrowserDevice(speakerSystem, browser)?.deviceId).toBe('browser-hash-2');
    expect(matchBrowserDevice(system, browser)?.deviceId).not.toBe('browser-hash-2');
    // ⚠️ 匹配不到 ⇒ ⇒ null（调用方回落默认并说真话，不许按「第几个」猜）。
    expect(matchBrowserDevice({ ...system, label: '别的那台' }, browser)).toBeNull();
    expect(matchBrowserDevice(null, browser)).toBeNull();
  });

  it('浏览器枚举的 label 可能全空 —— 那就显示 id，不编名字', () => {
    const list = toBrowserDescriptors([
      { deviceId: 'hash-1', kind: 'audioinput', label: '', groupId: 'g' },
    ]);
    expect(list[0].label).toBe('hash-1');
    expect(list[0].source).toBe('browser');
    expect(list[0].state).toBe('unknown');
  });

  it('空表与默认选择表是干净的起点', () => {
    expect(emptyDeviceMap()).toEqual({ camera: [], microphone: [], speaker: [] });
    expect(normalizeDeviceLabel('  ABC  ')).toBe('abc');
  });
});
