/**
 * **确认卡的动作** —— 端脑那张带「确认／取消」的卡，按下去之后去哪儿。
 *
 * ⚠️ **两端必须逐字一致**（移动端是同一套字面量）⇒ ⇒ 不一致 ⇒ ⇒ 按钮
 * 看得见、点了没反应（**假按钮**）⇒ ⇒ 父仓那道闸逐字对账。
 */

/** 确认这一条任务。 */
export const TASK_CONFIRM_ACTION = 'confirmTask';

/** 取消这一条任务。 */
export const TASK_CANCEL_ACTION = 'cancelTask';

/** 动作载荷里带任务号的那一格。 */
export const TASK_ID_CONTEXT_KEY = 'task_id';

export type TaskConfirmCommand = { taskId: string; confirmed: boolean };

/**
 * 把一个 A2UI 动作解成命令 —— **不是**确认卡的动作 ⇒ ⇒ `null`。
 *
 * ⚠️ **没有任务号 ⇒ ⇒ `null`** ⇒ ⇒ 不许瞎猜一条任务去确认（那会把别的
 * 任务确认掉）⇒ ⇒ 「取事实≠推理」那条纪律在客户端也成立。
 */
export function taskConfirmCommandOf(action: {
  name: string;
  context?: unknown;
}): TaskConfirmCommand | null {
  const isConfirm = action.name === TASK_CONFIRM_ACTION;
  const isCancel = action.name === TASK_CANCEL_ACTION;
  if (!isConfirm && !isCancel) return null;
  const context = action.context;
  if (!context || typeof context !== 'object') return null;
  const raw = (context as Record<string, unknown>)[TASK_ID_CONTEXT_KEY];
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  return { taskId: raw.trim(), confirmed: isConfirm };
}

/**
 * 一条 A2UI op 属于哪张面（`createSurface.surfaceId`）—— 没有 ⇒ `null`。
 *
 * ⚠️ **为什么要有它**：按钮点过之后**那张卡要自己走掉**（用户看得见「这件事
 * 办完了」）⇒ ⇒ 撤卡要认得出哪条 op 是那张面的。
 */
export function a2uiOpSurfaceId(op: unknown): string | null {
  if (!op || typeof op !== 'object') return null;
  const createSurface = (op as { createSurface?: { surfaceId?: unknown } }).createSurface;
  const id = createSurface?.surfaceId;
  return typeof id === 'string' ? id : null;
}
