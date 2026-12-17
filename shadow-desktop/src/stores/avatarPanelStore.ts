import { create } from 'zustand';

/**
 * 数字人**控制面板**的开合。
 *
 * ⚠️ **为什么不是一个局部 state** —— 面板有两个入口：
 *    ❶ 对话页右上角那张脸（`ConversationModeSwitcher`）
 *    ❷ 应用里**常驻**那一块（`CompanionWidget`）
 *    ⇒ ⇒ 两处要开的是**同一个**面板 ⇒ ⇒ 状态得在**外面**
 *    （局部 state 只能自己开自己那份）。
 */
export const useAvatarPanelStore = create<{ open: boolean; setOpen: (open: boolean) => void }>(
  (set) => ({
    open: false,
    setOpen: (open) => set({ open }),
  }),
);
