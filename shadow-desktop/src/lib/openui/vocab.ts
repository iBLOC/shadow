/**
 * OpenUI Lang 这一侧两个组件的**词表**（状态 / 优先级）。
 *
 * ⚠️ **与 A2UI 那一份逐字对齐** —— A2UI 的 TaskCard 与 OpenUI 的 TaskCard 是
 * **同一个业务组件的两条协议** ⇒ ⇒ 同一个「任务」在两条面上必须说同一句话
 * ⇒ ⇒ 词表漂了 ⇒ ⇒ 用户在 A2UI 面看到 pending、在 OpenUI 面看到 in_progress
 * ⇒ ⇒ **界面在说两套话**。
 *
 * ⚠️ **为什么不直接 import A2UI 那一份**（`lib/a2uiProtocol.ts`）：那一份会拖
 * 官方 A2UI SDK（@a2ui/web_core ＋ @a2ui/react）⇒ ⇒ 模块求值时就要 DOM
 * ⇒ ⇒ 本模块（官方 OpenUI 运行时）**不许**依赖 A2UI 栈（两套官方运行时互不
 * 牵扯）⇒ ⇒ 词表在这里重写一份，**靠判据钉住两份一致**
 * （`__tests__/openui.catalog.test.ts`）。
 */

/** TaskCard.status 的五档 —— **逐字**对着端脑 task_status_label 会发的那五档。 */
export const OPENUI_TASK_STATUS_VALUES = [
  'pending',
  'in_progress',
  'completed',
  'cancelled',
  'overdue',
] as const;

/** TaskCard.priority 的三档（端脑把 Urgent 归到 high）。 */
export const OPENUI_TASK_PRIORITY_VALUES = ['low', 'medium', 'high'] as const;

/** AgentStatusIndicator.status 的五档。 */
export const OPENUI_AGENT_STATUS_VALUES = [
  'idle',
  'thinking',
  'executing',
  'error',
  'unknown',
] as const;

export type OpenUiTaskStatus = (typeof OPENUI_TASK_STATUS_VALUES)[number];
export type OpenUiTaskPriority = (typeof OPENUI_TASK_PRIORITY_VALUES)[number];
export type OpenUiAgentStatus = (typeof OPENUI_AGENT_STATUS_VALUES)[number];
