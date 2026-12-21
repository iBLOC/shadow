/**
 * **唤醒设置的持久化面** —— 「用户给的那个名字」。
 *
 * ## 落盘口径
 *
 * · **持久化键** `shadow.wake.v1`（zustand persist）—— 与设备选择的
 *   `shadow.devices.v1` **同一套分工**（前端落盘、原生只拿运行时副本）。
 * · **只落名字与别名** —— 待发的那句话（`pendingUtterance`）是**现场**，
 *   落盘就是一句谎（重启后把昨天的话再发一遍）。
 * · **没有「开／关」字段** —— 唤醒是「数字形象存在就开着」的
 *   ⇒ ⇒ 用户在这一层**开不了也关不了**（要停就收形象）。
 *
 * ## 一个名字，两条线
 *
 * ⚠️ 会议接入那条线把名字当**语义线索**（≤ 8 字，变体随名字动态生成）；
 * 唤醒这条线把**同一个**名字当**关键词**。
 * ⇒ ⇒ 桌面端**只有这一个名字设置** ⇒ ⇒ 不做成两套。
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import {
  DEFAULT_WAKE_NAME,
  WAKE_PERSIST_KEY,
  buildWakeCandidates,
} from '../lib/wakeName';

export interface WakeStoreState {
  /** **主名**（用户给的那个名字）。 */
  name: string;
  /** **别名**（额外候选词）。 */
  aliases: string[];
  /** **待发的那句话**（命中后等对话页取走）—— **不落盘**。 */
  pendingUtterance: string | null;
  /** 改名字。 */
  setName: (value: string) => void;
  /** 加一个别名。 */
  addAlias: (value: string) => void;
  /** 删一个别名。 */
  removeAlias: (value: string) => void;
  /** **记下待发的话**。 */
  setPendingUtterance: (value: string | null) => void;
  /** **取走待发的话**（取走即清空 ⇒ ⇒ 不会发两遍）。 */
  takePendingUtterance: () => string | null;
}

export const useWakeStore = create<WakeStoreState>()(
  persist(
    (set, get) => ({
      name: DEFAULT_WAKE_NAME,
      aliases: [],
      pendingUtterance: null,

      setName: (value) => set({ name: value }),
      addAlias: (value) =>
        set((state) => ({
          aliases: state.aliases.includes(value)
            ? state.aliases
            : [...state.aliases, value],
        })),
      removeAlias: (value) =>
        set((state) => ({
          aliases: state.aliases.filter((a) => a !== value),
        })),
      setPendingUtterance: (value) => set({ pendingUtterance: value }),
      takePendingUtterance: () => {
        const pending = get().pendingUtterance;
        if (pending) set({ pendingUtterance: null });
        return pending;
      },
    }),
    {
      name: WAKE_PERSIST_KEY,
      // ⚠️ **只落名字与别名** —— 待发的话是现场，不落盘。
      partialize: (state) => ({ name: state.name, aliases: state.aliases }),
    },
  ),
);

/**
 * **当前候选词** —— 主名 ＋ 别名（归一后去重）。
 */
export function wakeCandidates(state: {
  name: string;
  aliases: string[];
}): string[] {
  return buildWakeCandidates(state.name, state.aliases);
}
