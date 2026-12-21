/**
 * **设备契约** —— 摄像头／麦克风／扬声器的**统一描述与选择口径**。
 *
 * ## 这一层是什么
 *
 * 家族口径：「**能力提供方持有状态、客户端只调接口**」⇒ ⇒ 这一层就是
 * 设备面那条口径的客户端侧：它**只描述设备**（枚举／选择／持久化），
 * **不碰采集与播放的实现**（那是陪伴模式视觉链与语音链那两把的范围）。
 *
 * ## 真相源：系统枚举（**不是**浏览器枚举）
 *
 * ⚠️ 打包桌面端里 webview 的 `getUserMedia` **恒被拒**（wry 0.55.1 的
 *    `PermissionRequested` 只自动放行剪贴板 ⇒ ⇒ 相机刀已把这一格
 *    整段搬到 Rust 原生，见 `src-tauri/src/camera/mod.rs:5-16`）
 *    ⇒ ⇒ Chromium 那一侧的 `enumerateDevices()` **拿不到授权**
 *    ⇒ ⇒ **label 全空**、`deviceId` 是**每会话加盐**的哈希。
 * ⇒ ⇒ 所以：**系统枚举（Rust：Media Foundation ／ WASAPI）是真相源**，
 *    浏览器那一层只在 **web 形态**（没有 Tauri）时兜底。
 *
 * ## 两套枚举的 id 怎么对得上（**这是本契约最要紧的一格**）
 *
 * · **系统 id**（本文件的 `DeviceDescriptor.deviceId`）
 *   —— 形如 `uvc_<16hex>`（相机）／`wasapi_in_<16hex>`／
 *   `wasapi_out_<16hex>`（音频）—— **稳定**：重启不变、驱动更新不变、
 *   **可落盘**。
 * · **浏览器 id**（`navigator.mediaDevices` 给的那串）
 *   —— Chromium 把它做成**按源加盐的哈希** ⇒ ⇒ **与系统 id 没有任何
 *   算术关系** ⇒ ⇒ **两套 id 之间不存在可推导的映射**。
 * ⇒ ⇒ **取舍：以系统 id 为准**（落盘的是它），**浏览器 id 永不落盘**。
 * ⇒ ⇒ 浏览器那一侧的消费（麦克风 `getUserMedia`／扬声器
 *   `setSinkId`）需要系统设备时，走**名字映射**：
 *   `matchBrowserDevice()` —— 在**同一次枚举快照**内按友好名
 *   （大小写与空白归一）匹配 ⇒ ⇒ 匹配不到就**回落默认并说真话**，
 *   不许猜。
 *
 * ## 「系统默认」不是一个设备
 *
 * 它是**哨兵值** `'default'`（`DEFAULT_DEVICE_ID`）⇒ ⇒
 * 「不点名，让系统挑」这件事在契约里是**一个值**，不是「某台设备的 id」。
 * ⚠️ 它与 Rust 侧 `src-tauri/src/devices/mod.rs` 的
 * `DEFAULT_DEVICE_ID` **必须逐字相同**。
 *
 * ## 不可用设备怎么表示
 *
 * · 枚举得到但状态不对（拔了／被禁用／不在位）⇒ ⇒ `state` 如实写
 *   `unplugged`／`disabled`／`notpresent`，**不从列表里藏掉**。
 * · 选的那台**这次没枚举到**（拔了／换机器）⇒ ⇒ `resolveSelection()`
 *   返回 `unavailable` ⇒ ⇒ 界面说「你选的那台现在不在」并给回落出口。
 * · **一个都没枚举到**是**另一件事** —— 那是枚举失败（错误码在
 *   `errors` 段），不许显示成「这台机器没有设备」。
 */

/** 三类设备。 */
export type DeviceKind = 'camera' | 'microphone' | 'speaker';

/** 枚举来源：**系统枚举**（真相源）or **浏览器枚举**（web 形态兜底）。 */
export type DeviceSource = 'system' | 'browser';

/** 设备状态。 */
export type DeviceState =
  | 'active'
  | 'disabled'
  | 'unplugged'
  | 'notpresent'
  | 'unknown';

/**
 * **「系统默认」的哨兵值** —— 与 Rust 侧
 * `src-tauri/src/devices/mod.rs` 的 `DEFAULT_DEVICE_ID` 逐字相同。
 */
export const DEFAULT_DEVICE_ID = 'default';

/** 三类设备的**顺序**（设置页那三行的顺序）。 */
export const DEVICE_KINDS: readonly DeviceKind[] = ['camera', 'microphone', 'speaker'];

/** 一台设备的统一描述。 */
export interface DeviceDescriptor {
  /** **稳定 id**（系统 id）—— 落盘的就是它。 */
  deviceId: string;
  /** 友好名（系统的真名；读不到就退回 id，**不编假名**）。 */
  label: string;
  /** 设备类别。 */
  kind: DeviceKind;
  /** 枚举来源。 */
  source: DeviceSource;
  /** 是不是这一类别的**系统默认设备**。 */
  isDefault: boolean;
  /** 设备状态。 */
  state: DeviceState;
  /** 平台原生路径（WASAPI endpoint id ／ 摄像头 symbolic link）—— **点名用**。 */
  platformPath?: string;
}

/** `enumerate_uvc`（相机那一格）返回的形状。 */
export interface RawCameraDevice {
  deviceId: string;
  label: string;
  kind?: string;
  serial?: string | null;
  platformPath?: string | null;
}

/** `enumerate_audio_devices`（本刀新增）返回的形状。 */
export interface RawAudioDevice {
  deviceId: string;
  label: string;
  kind: string;
  source?: string;
  isDefault?: boolean;
  state?: string;
  platformPath?: string | null;
}

/** 浏览器 `enumerateDevices()` 的那一类。 */
export type BrowserMediaDeviceKind = 'videoinput' | 'audioinput' | 'audiooutput';

/** 浏览器 `MediaDeviceInfo` 的最小形状（只要我们真用的字段）。 */
export interface BrowserMediaDeviceInfo {
  deviceId: string;
  kind: BrowserMediaDeviceKind;
  label: string;
  groupId: string;
}

/**
 * **相机枚举 ⇒ 统一描述**。
 *
 * ⚠️ **相机的「系统默认」＝ 枚举序第一台** —— 因为 `camera_capture` 的
 *    `device_id` 为空时就是「系统枚举序第一台」（相机刀的定义，见
 *    `src-tauri/src/camera/mod.rs:100`）⇒ ⇒ 契约里照此标
 *    `isDefault`，不许另造一个含义。
 */
export function toCameraDescriptors(raw: RawCameraDevice[]): DeviceDescriptor[] {
  return (raw ?? []).map((d, index) => ({
    deviceId: d.deviceId,
    label: d.label || d.deviceId,
    kind: 'camera' as DeviceKind,
    source: 'system' as DeviceSource,
    isDefault: index === 0,
    state: 'active' as DeviceState,
    ...(d.platformPath ? { platformPath: d.platformPath } : {}),
  }));
}

/** **音频枚举 ⇒ 统一描述**。 */
export function toAudioDescriptors(raw: RawAudioDevice[]): DeviceDescriptor[] {
  const out: DeviceDescriptor[] = [];
  for (const d of raw ?? []) {
    if (d.kind !== 'microphone' && d.kind !== 'speaker') continue;
    out.push({
      deviceId: d.deviceId,
      label: d.label || d.deviceId,
      kind: d.kind,
      source: (d.source === 'browser' ? 'browser' : 'system') as DeviceSource,
      isDefault: d.isDefault === true,
      state: (d.state ?? 'unknown') as DeviceState,
      ...(d.platformPath ? { platformPath: d.platformPath } : {}),
    });
  }
  return out;
}

/**
 * **浏览器枚举 ⇒ 统一描述**（web 形态兜底）。
 *
 * ⚠️ **没有授权时 label 全空** ⇒ ⇒ 那一档显示成 `deviceId`（Chromium
 *    给的那串加盐哈希）—— **不编名字**。
 */
export function toBrowserDescriptors(raw: BrowserMediaDeviceInfo[]): DeviceDescriptor[] {
  const kindMap: Record<BrowserMediaDeviceKind, DeviceKind> = {
    videoinput: 'camera',
    audioinput: 'microphone',
    audiooutput: 'speaker',
  };
  return (raw ?? [])
    .filter((d) => d.kind in kindMap)
    .map((d) => ({
      deviceId: d.deviceId,
      label: d.label || d.deviceId,
      kind: kindMap[d.kind],
      source: 'browser' as DeviceSource,
      isDefault: false,
      state: 'unknown' as DeviceState,
    }));
}

/** **枚举浏览器那一侧的设备**（web 形态兜底；桌面端那侧通常拿不到名字）。 */
export async function enumerateBrowserDevices(): Promise<DeviceDescriptor[]> {
  const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  if (!media || typeof media.enumerateDevices !== 'function') {
    throw new Error('this runtime has no navigator.mediaDevices.enumerateDevices');
  }
  return toBrowserDescriptors(await media.enumerateDevices());
}

/**
 * **现在能用的设备**（状态是 active 的那些）。
 *
 * ⚠️ **只给下拉用** —— 「不可用」的那几台仍然留在完整列表里（界面要能
 *    说「你选的那台现在不在」）。
 */
export function activeDevices(devices: DeviceDescriptor[]): DeviceDescriptor[] {
  return (devices ?? []).filter((d) => d.state === 'active');
}

/** **一次选择的结果**。 */
export type SelectionStatus =
  /** 「系统默认」—— 没有点名。 */
  | 'default'
  /** 点名到了，而且那台现在能用。 */
  | 'selected'
  /** 点名的那台**这次没枚举到**（拔了／换机器／驱动换了）。 */
  | 'unavailable';

/** **一次选择的解析结果**。 */
export interface ResolvedSelection {
  status: SelectionStatus;
  /** 点名到的那台（只在 `selected` 时有）。 */
  device?: DeviceDescriptor;
}

/**
 * **解析一次选择** —— 「用户选的那台现在是什么状态」。
 *
 * ⚠️ **「没枚举到」≠「没有设备」** ⇒ ⇒ 这两件事分开说（前者是
 *    `unavailable`，后者由 `errors` 段承担）。
 */
export function resolveSelection(
  selectionId: string | undefined | null,
  devices: DeviceDescriptor[],
): ResolvedSelection {
  if (!selectionId || selectionId === DEFAULT_DEVICE_ID) {
    return { status: 'default' };
  }
  const hit = (devices ?? []).find((d) => d.deviceId === selectionId);
  if (!hit) {
    return { status: 'unavailable' };
  }
  // ⚠️ **枚举到了但现在不能用**（拔了／被禁用／不在位）⇒ ⇒ 与「没枚举到」
  //    **同一句实话**（「你选的那台现在不在」）⇒ ⇒ 否则下拉会退回占位符，
  //    而用户以为「它还在，只是没选中」。
  // ⚠️ `unknown` **不算不可用** —— 那是「判不出来」（浏览器那一侧没有
  //    状态位）⇒ ⇒ 判不出来时按「可用」处理（宁可多显示一次，不静默改掉
  //    用户的选择）。
  if (
    hit.state === 'disabled' ||
    hit.state === 'unplugged' ||
    hit.state === 'notpresent'
  ) {
    return { status: 'unavailable' };
  }
  return { status: 'selected', device: hit };
}

/** **名字归一**（大小写与空白）—— 名字映射的比较基准。 */
export function normalizeDeviceLabel(label: string): string {
  return (label ?? '').trim().toLowerCase();
}

/**
 * **系统设备 ⇒ 浏览器设备**（**按名字**）。
 *
 * ⚠️ **为什么只能按名字** —— 见文件头「两套枚举的 id 怎么对得上」：
 *    两套 id 之间没有可推导的关系 ⇒ ⇒ 名字是**唯一**的桥。
 * ⚠️ **匹配不到就是匹配不到** —— 返回 `null`（调用方回落默认并说真话），
 *    **不许**按「第几个」猜。
 */
export function matchBrowserDevice(
  target: DeviceDescriptor | null | undefined,
  browserDevices: DeviceDescriptor[],
): DeviceDescriptor | null {
  if (!target) return null;
  const wanted = normalizeDeviceLabel(target.label);
  if (!wanted) return null;
  const sameKind = (browserDevices ?? []).filter((d) => d.kind === target.kind);
  return (
    sameKind.find((d) => normalizeDeviceLabel(d.label) === wanted) ?? null
  );
}

/** **造一个空的「三类设备」表**（store 的初始形状）。 */
export function emptyDeviceMap(): Record<DeviceKind, DeviceDescriptor[]> {
  return { camera: [], microphone: [], speaker: [] };
}

/** **造一个空的「三类选择」表**（默认＝系统默认 ⇒ ⇒ 不改变现有行为）。 */
export function defaultSelectionMap(): Record<DeviceKind, string> {
  return {
    camera: DEFAULT_DEVICE_ID,
    microphone: DEFAULT_DEVICE_ID,
    speaker: DEFAULT_DEVICE_ID,
  };
}
