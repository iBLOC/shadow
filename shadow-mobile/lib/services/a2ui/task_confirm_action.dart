import 'package:a2ui_core/a2ui_core.dart' show A2uiRendererAction;

/// **确认卡的动作名** —— 端脑出的名字，客户端认这个名字。
///
/// ⚠️ **两端必须逐字一致**（桌面端是同一套字面量）⇒ ⇒ 不一致 ⇒ ⇒ 按钮
/// 看得见、点了没反应（**假按钮**）⇒ ⇒ 父仓那道闸逐字对账。
class TaskConfirmActions {
  const TaskConfirmActions._();

  /// 确认这一条任务。
  static const String confirm = 'confirmTask';

  /// 取消这一条任务。
  static const String cancel = 'cancelTask';

  /// 动作载荷里带任务号的那一格。
  static const String taskIdKey = 'task_id';
}

/// **「确认／取消这条任务」的命令** —— 从 A2UI 的动作解出来的。
class TaskConfirmCommand {
  const TaskConfirmCommand({required this.taskId, required this.confirmed});

  /// 要确认／取消的那条任务（端脑分配的任务号）。
  final String taskId;

  /// true＝确认，false＝取消。
  final bool confirmed;
}

/// 把一个 A2UI 动作解成命令 —— **不是**确认卡的动作 ⇒ ⇒ `null`。
///
/// ⚠️ **为什么单独一个纯函数**：动作的**认领**（哪个名字是哪个命令）与
/// **执行**（去端脑确认）必须分开 ⇒ ⇒ 这一格能被单测钉住 ⇒ ⇒ 「端脑出了
/// 一个新动作名、客户端没接」这种假按钮，在这一格就会红。
///
/// ⚠️ **没有任务号 ⇒ ⇒ `null`** ⇒ ⇒ 不许瞎猜一条任务去确认（那会把别的
/// 任务确认掉）⇒ ⇒ 「取事实≠推理」那条纪律在客户端也成立。
TaskConfirmCommand? taskConfirmCommandOf(A2uiRendererAction action) {
  final isConfirm = action.name == TaskConfirmActions.confirm;
  final isCancel = action.name == TaskConfirmActions.cancel;
  if (!isConfirm && !isCancel) return null;
  final rawId = action.context[TaskConfirmActions.taskIdKey];
  if (rawId is! String || rawId.trim().isEmpty) return null;
  return TaskConfirmCommand(taskId: rawId.trim(), confirmed: isConfirm);
}
