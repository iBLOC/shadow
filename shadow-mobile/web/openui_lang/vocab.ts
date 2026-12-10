/**
 * OpenUI Lang 这一侧两个组件的**词表**（状态 / 优先级）。
 *
 * ⚠️ **与 A2UI 那一份逐字对齐** —— A2UI 的 TaskCard 与 OpenUI 的 TaskCard 是
 * **同一个业务组件的两条协议** ⇒ ⇒ 同一个「任务」在两条面上必须说同一句话
 * ⇒ ⇒ 词表漂了 ⇒ ⇒ 用户在 A2UI 面看到 pending、在 OpenUI 面看到 in_progress
 * ⇒ ⇒ **界面在说两套话**。
 *
 * ⚠️ **为什么不直接 import A2UI 那一份**（`lib/services/a2ui/shadow_catalog.dart`）：
 * 那一份在 **Dart** 里，而本目录是 **WebView 里的 JS** ⇒ ⇒ 两端语言不同
 * ⇒ ⇒ 词表在这里写一份，**靠父仓的闸钉住两份一致**
 * （`scripts/check-openui-lang-contract.mjs`）。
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
