import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import {
  DEFAULT_RENDER_TIER,
  effectiveRenderTier,
  normalizeRenderTier,
  type RenderTier,
} from '../lib/openui/renderTier';

/**
 * Conversation-page display preferences (Settings → UI). Kept separate
 * from themeStore so each surface grows independently; persisted to
 * localStorage like the other UI stores.
 */
export interface ChatDisplayState {
  /** Show total tokens + generation speed under assistant replies. */
  showTokenStats: boolean;
  setShowTokenStats: (show: boolean) => void;

  /**
   * ⚠ **「默认渲染档」** —— 设置页 → UI 里那一项（auto｜openui｜text）。
   *
   * ⚠ **枚举的唯一真相源在 `../lib/openui/renderTier`** ⇒ ⇒ 这里只持有值。
   */
  renderTier: RenderTier;
  setRenderTier: (tier: RenderTier) => void;

  /**
   * ⚠ **对话内的临时覆盖**（对话页那枚芯片）—— **优先于**设置里的默认档。
   *
   * ⚠ `null` ＝「没有覆盖」⇒ ⇒ 跟默认档走。
   * ⚠ **不落盘** —— 它是「现在这一格」的实话（落盘即陈旧）。
   */
  renderTierOverride: RenderTier | null;
  setRenderTierOverride: (tier: RenderTier | null) => void;

  /**
   * ⚠ **每条消息到达时那一档** —— messageId ⇒ tier。
   *
   * ⚠ **为什么需要它**：切档**只影响后续消息** ⇒ ⇒ 一条**已经在屏上**的
   * 程序消息，切档之后**不许**改画法（那＝观感突变）⇒ ⇒ 得记住「这一条
   * 是**哪一档**下到的」。
   *
   * ⚠ **不落盘**（见 `partialize`）—— 重启之后盘上的老消息按
   * `HISTORY_RENDER_TIER`（今天的行为）画 ⇒ ⇒ 这是「零数据模型改动」的
   * 代价（如实记：重启后那一格会翻回 auto）。
   */
  messageRenderTier: Record<string, RenderTier>;
  setMessageRenderTier: (messageId: string, tier: RenderTier) => void;
}

export const useChatDisplayStore = create<ChatDisplayState>()(
  persist(
    (set) => ({
      showTokenStats: false,
      setShowTokenStats: (showTokenStats) => set({ showTokenStats }),

      // ⚠ **默认值收在单一常量里** —— `DEFAULT_RENDER_TIER`（renderTier.ts）
      // ⇒ ⇒ 用户定了「默认档取 auto 还是 openui」⇒ ⇒ **改那一处**即可。
      renderTier: DEFAULT_RENDER_TIER,
      setRenderTier: (renderTier) =>
        set({ renderTier: normalizeRenderTier(renderTier) }),

      renderTierOverride: null,
      setRenderTierOverride: (renderTierOverride) =>
        set({
          renderTierOverride:
            renderTierOverride === null ? null : normalizeRenderTier(renderTierOverride),
        }),

      messageRenderTier: {},
      setMessageRenderTier: (messageId, tier) =>
        set((state) => ({
          messageRenderTier: {
            ...state.messageRenderTier,
            [messageId]: normalizeRenderTier(tier),
          },
        })),
    }),
    {
      name: 'shadow-chat-display-store',
      // ⚠ **只落「用户选的」** —— 临时覆盖与「每条消息到达时那一档」是现场
      // ⇒ ⇒ 不落盘（落盘即陈旧）。
      partialize: (state) => ({
        showTokenStats: state.showTokenStats,
        renderTier: state.renderTier,
      }),
      // ⚠ **老 persist 数据没有 `renderTier` ⇒ ⇒ 回落默认值**
      // （不许读到 `undefined` ⇒ ⇒ 下拉框会显示空白 ⇒ ⇒ 失败长得像成功）。
      //
      // ⚠ **为什么不加 `version`**：zustand v5 在 `version` 与盘上那份
      // 对不上时**跳过整次复原**（没有 `migrate` 就不复原）⇒ ⇒ 老用户那份
      // 「只有 showTokenStats」的盘上数据会被**整份丢掉**（连 Token 统计的
      // 偏好都没了）⇒ ⇒ 所以这一格只靠 `merge` 归一，**不加 version**。
      merge: (persisted, current) => {
        const saved = persisted as Partial<ChatDisplayState> | undefined;
        return {
          ...current,
          ...saved,
          showTokenStats:
            typeof saved?.showTokenStats === 'boolean'
              ? saved.showTokenStats
              : current.showTokenStats,
          // ⚠ **不认识的值（缺字段／坏值）一律回落默认值**。
          renderTier: normalizeRenderTier(saved?.renderTier),
          // ⚠ **现场那两格不许被盘上的旧数据带回来**。
          renderTierOverride: current.renderTierOverride,
          messageRenderTier: current.messageRenderTier,
        };
      },
    },
  ),
);

/**
 * ⚠ **生效的那一档** —— **临时覆盖 > 默认档**。
 *
 * ⚠ 这一格是**唯一**的生效口径 ⇒ ⇒ 芯片显示、规则注入、渲染分支都读它
 * ⇒ ⇒ 三处不许各算一遍（各算一遍就会漂 ⇒ ⇒ 芯片显示 openui 而发出去
 * 没注入 ⇒ ⇒ 失败长得像成功）。
 */
export function selectEffectiveRenderTier(state: ChatDisplayState): RenderTier {
  return effectiveRenderTier(state.renderTier, state.renderTierOverride);
}
