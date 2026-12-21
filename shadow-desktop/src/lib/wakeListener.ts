/**
 * **唤醒桥** —— 前端与原生侧之间的那一根线。
 *
 * ## 它做三件事
 *
 * ❶ **把配置推上去** —— 前端是配置的**真相源**（`shadow.wake.v1`），
 *    原生侧只持有一份运行时副本 ⇒ ⇒ 改了名字要**立刻**推上去
 *    （否则原生侧还拿旧名字去匹配 ⇒ ⇒ 「配了不生效」）。
 *
 * ❷ **把麦克风选择对齐** —— 读**设备 store**（`shadow.devices.v1`
 *    那个）里**麦克风那一栏**（设备契约那一格）⇒ ⇒ 唤醒用的就是用户
 *    选的那台 ⇒ ⇒ 哨兵值 `default` ＝ 系统默认。
 *
 *    ⚠️ **只读那个 store，不自己再解析一遍 localStorage** ——
 *    解析两遍就会漂（格式一改，唤醒这一侧默默读错 ⇒ ⇒ 「选了没用」）。
 *
 * ❸ **接命中** —— 原生侧命中 ⇒ ⇒ 把那句话记进待发队列
 *    ⇒ ⇒ 对话页取走 ⇒ ⇒ **走对话页那一条发送路径**（不另开一条）。
 *
 * ## 为什么「命中后要叫出主窗口」
 *
 * ⚠️ 命中发生在**后台**（主窗口可能藏着，形象在桌面上）⇒ ⇒
 * 用户看不见发生了什么 ⇒ ⇒ 原生侧会把主窗口叫出来（进「应用内」那态），
 * 然后那句话由对话页发出去 ⇒ ⇒ 用户看见的就是「它被叫醒了，答上了」。
 */
import { safeEventListen, safeInvoke } from './tauriSafe';
import { useWakeStore, wakeCandidates } from '../stores/wakeStore';
import { useDeviceStore } from '../stores/deviceStore';
import { DEFAULT_DEVICE_ID } from './devices';

/** **命中事件名** —— 与原生侧 `WAKE_HIT_EVENT` 逐字相同。 */
export const WAKE_HIT_EVENT = 'wake://hit';

/** **状态事件名** —— 与原生侧 `WAKE_STATE_EVENT` 逐字相同。 */
export const WAKE_STATE_EVENT = 'wake://state';

/** **原生侧的状态读数**。 */
export interface WakeStatus {
  state: 'idle' | 'listening' | 'error' | string;
  running: boolean;
  present: boolean;
  name: string;
  aliases: string[];
  deviceId: string;
  lastOutcome: 'hit' | 'miss' | 'timeout' | null;
  lastMatched: string | null;
  lastErrorCode: string | null;
  modelReady: boolean;
}

/** **原生侧的一次命中**。 */
export interface WakeHit {
  matched: string;
  transcript: string;
}

/**
 * **读设备选择里「麦克风」那一栏** —— 读不到就落回哨兵值 `default`。
 *
 * ⚠️ **走设备 store 那一把尺** —— 设备选择是 `useDeviceStore` 的事
 *    ⇒ ⇒ 这里**只读它** ⇒ ⇒ 不许自己再解析一遍 localStorage
 *    （解析两遍就会漂 ⇒ ⇒ 格式一改，唤醒这一侧默默读错 ⇒ ⇒ 「选了没用」）。
 * ⚠️ **只读选择，不读枚举** —— 与设备契约同一条（枚举是现场）。
 * ⚠️ **读不到不是错** —— 那是「用户还没配」⇒ ⇒ 落回系统默认。
 */
export function readSelectedMicrophoneId(): string {
  const id = useDeviceStore.getState().selection?.microphone;
  return id && id.trim() ? id : DEFAULT_DEVICE_ID;
}

/**
 * **读用户选的那台的现场路径**（WASAPI endpoint id）—— 点名用。
 *
 * ⚠️ **枚举是现场** —— 那一台现在插着才有 ⇒ ⇒ 读不到就落回 `null`
 *    ⇒ ⇒ 原生侧改走「按设备 id 点名」（枚举时再找一遍）。
 */
export function readSelectedMicrophonePlatformPath(): string | null {
  const state = useDeviceStore.getState();
  const id = state.selection?.microphone;
  if (!id || id === DEFAULT_DEVICE_ID) return null;
  const hit = (state.devices?.microphone ?? []).find((d) => d.deviceId === id);
  return hit?.platformPath ?? null;
}

/**
 * **把当前配置推给原生侧** —— 改了名字／换了麦克风都调它。
 */
export async function pushWakeConfig(): Promise<void> {
  const state = useWakeStore.getState();
  await safeInvoke('wake_configure', {
    options: {
      name: state.name,
      aliases: state.aliases,
      deviceId: readSelectedMicrophoneId(),
      platformPath: readSelectedMicrophonePlatformPath(),
    },
  });
}

/**
 * **读原生侧的状态读数**（读不到 ⇒ `null`，不是「空闲」）。
 */
export async function fetchWakeStatus(): Promise<WakeStatus | null> {
  return safeInvoke<WakeStatus>('wake_status', undefined, null);
}

/**
 * **起桥** —— 推配置 ＋ 接命中 ＋ 接状态。
 *
 * @returns 收摊函数（组件卸载时调）。
 */
export async function startWakeBridge(
  onHit?: (hit: WakeHit) => void,
  onState?: (status: WakeStatus) => void,
): Promise<() => void> {
  await pushWakeConfig();

  const unlistenHit = await safeEventListen<WakeHit>(WAKE_HIT_EVENT, (hit) => {
    // ⚠️ **先记进待发队列**（对话页会取走）⇒ ⇒ 即使那一刻对话页还没挂上，
    //    这句话也不会丢 ⇒ ⇒ 「叫到了但没反应」不会发生。
    useWakeStore.getState().setPendingUtterance(hit.transcript || hit.matched);
    onHit?.(hit);
  });

  const unlistenState = await safeEventListen<WakeStatus>(
    WAKE_STATE_EVENT,
    (status) => {
      onState?.(status);
    },
  );

  return () => {
    unlistenHit();
    unlistenState();
  };
}

/**
 * **当前候选词**（给界面显示用）。
 */
export function currentWakeCandidates(): string[] {
  return wakeCandidates(useWakeStore.getState());
}
