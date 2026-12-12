import 'package:a2ui_core/a2ui_core.dart' show A2uiRendererAction;
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/a2ui/task_confirm_action.dart';

/// **确认卡的按钮必须有出口**（2026-12-09 这一刀）。
///
/// 端脑那张带「确认／取消」的卡用的是官方基础目录的 `Button` ⇒ ⇒ 动作名
/// 由**端脑**定 ⇒ ⇒ 客户端**必须认同一个名字** ⇒ ⇒ 不认 ⇒ ⇒ 按钮看得见、
/// 点了没反应（**假按钮**）⇒ ⇒ 这一格把两件事钉住：
/// ❶ 名字认得出；❷ **没有任务号不许瞎猜一条去确认**。
A2uiRendererAction _action(String name, Map<String, dynamic> context) {
  return A2uiRendererAction(
    name: name,
    surfaceId: 'shadow.task-confirm-task-1',
    sourceComponentId: 'confirm',
    timestamp: DateTime.utc(2026, 12, 9),
    context: context,
  );
}

void main() {
  test('确认动作 ⇒ 命令带着任务号', () {
    final command = taskConfirmCommandOf(
      _action(TaskConfirmActions.confirm, {'task_id': 'task-1'}),
    );
    expect(command, isNotNull);
    expect(command!.taskId, 'task-1');
    expect(command.confirmed, isTrue);
  });

  test('取消动作 ⇒ confirmed 是 false', () {
    final command = taskConfirmCommandOf(
      _action(TaskConfirmActions.cancel, {'task_id': 'task-1'}),
    );
    expect(command, isNotNull);
    expect(command!.confirmed, isFalse);
  });

  test('别的动作 ⇒ null（不许抢别的按钮）', () {
    expect(
      taskConfirmCommandOf(
        _action('openModelSettings', {'lobe': 'occipital'}),
      ),
      isNull,
    );
  });

  test('没有任务号 ⇒ null（不许瞎猜一条去确认）', () {
    expect(
      taskConfirmCommandOf(_action(TaskConfirmActions.confirm, {})),
      isNull,
    );
    expect(
      taskConfirmCommandOf(
        _action(TaskConfirmActions.confirm, {'task_id': '   '}),
      ),
      isNull,
    );
  });
}
