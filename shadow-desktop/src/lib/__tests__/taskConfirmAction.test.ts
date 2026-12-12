import { describe, expect, it } from 'vitest';

import {
  TASK_CANCEL_ACTION,
  TASK_CONFIRM_ACTION,
  a2uiOpSurfaceId,
  taskConfirmCommandOf,
} from '../taskConfirmAction';

/**
 * **确认卡的按钮必须有出口**（2026-12-09 这一刀）。
 *
 * 端脑那张带「确认／取消」的卡用的是官方基础目录的 `Button` ⇒ ⇒ 动作名
 * 由**端脑**定 ⇒ ⇒ 客户端**必须认同一个名字** ⇒ ⇒ 不认 ⇒ ⇒ 按钮看得见、
 * 点了没反应（**假按钮**）。
 */
describe('确认卡的动作', () => {
  it('确认动作 ⇒ 命令带着任务号', () => {
    const command = taskConfirmCommandOf({
      name: TASK_CONFIRM_ACTION,
      context: { task_id: 'task-1' },
    });
    expect(command).toEqual({ taskId: 'task-1', confirmed: true });
  });

  it('取消动作 ⇒ confirmed 是 false', () => {
    const command = taskConfirmCommandOf({
      name: TASK_CANCEL_ACTION,
      context: { task_id: 'task-1' },
    });
    expect(command).toEqual({ taskId: 'task-1', confirmed: false });
  });

  it('别的动作 ⇒ null（不许抢别的按钮）', () => {
    expect(
      taskConfirmCommandOf({ name: 'openModelSettings', context: { lobe: 'occipital' } }),
    ).toBeNull();
  });

  it('没有任务号 ⇒ null（不许瞎猜一条去确认）', () => {
    expect(taskConfirmCommandOf({ name: TASK_CONFIRM_ACTION, context: {} })).toBeNull();
    expect(taskConfirmCommandOf({ name: TASK_CONFIRM_ACTION })).toBeNull();
  });

  it('op 的面 id 认得出（撤卡要用）', () => {
    expect(
      a2uiOpSurfaceId({
        version: '1.0',
        createSurface: { surfaceId: 'shadow.task-confirm-task-1' },
      }),
    ).toBe('shadow.task-confirm-task-1');
    expect(a2uiOpSurfaceId({ hello: 1 })).toBeNull();
  });
});
