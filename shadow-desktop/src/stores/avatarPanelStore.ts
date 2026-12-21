import { create } from 'zustand';

/**
 * 数字人**控制面板**的开合。
 *
 * ⚠️ **为什么不是一个局部 state** —— 面板的入口在
 *    **对话页右上角那张脸**（`ConversationModeSwitcher`）
 *    ⇒ ⇒ 状态得在**外面**（局部 state 只能自己开自己那份）。
 *    ⚠️ 2026-12-20：**应用里那一份常驻形象**（`CompanionWidget`）已收掉
 *    ⇒ ⇒ 形象**只有一份**（恒在桌面最上层那只小窗里）
 *    ⇒ ⇒ 这个 store 现在只服务**控制面板**这一格。
 */
export const useAvatarPanelStore = create<{ open: boolean; setOpen: (open: boolean) => void }>(
  (set) => ({
    open: false,
    setOpen: (open) => set({ open }),
  }),
);
