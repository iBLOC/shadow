import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/a2ui/shadow_catalog.dart';
import 'package:shadow_mobile/services/openui/openui_catalog.g.dart';
import 'package:shadow_mobile/services/openui/openui_program.dart';

/// **OpenUI 组件目录** —— 与 A2UI 那份**同形**（同一个业务组件的两条协议）。
///
/// ⚠️ 这些判据钉的是「跨端/跨协议**一份真相**」——
/// 词表漂了 ⇒ ⇒ 用户在 A2UI 面看到 `pending`、在 OpenUI 面看到 `in_progress`
/// ⇒ ⇒ **界面在说两套话**。
void main() {
  group('OpenUI 组件目录', () {
    test('根组件是 TaskCard，且目录里只有那两个业务组件', () {
      expect(openUiCatalog.root, 'TaskCard');
      expect(
        openUiCatalog.components.map((c) => c.typeName).toList(),
        <String>['TaskCard', 'AgentStatusIndicator'],
      );
    });

    test('TaskCard 的字段与必填项与 A2UI 那份同形', () {
      final openUi = openUiCatalog.components
          .firstWhere((c) => c.typeName == 'TaskCard');
      expect(
        openUi.props.keys.toList(),
        <String>['title', 'description', 'status', 'priority'],
      );
      final a2ui = taskCardComponent.schema.value;
      final a2uiProps = (a2ui['properties']! as Map).keys.cast<String>();
      expect(
        a2uiProps.where((k) => k != 'component').toList(),
        openUi.props.keys.toList(),
      );
    });

    test('AgentStatusIndicator 的字段与 A2UI 那份同形', () {
      final openUi = openUiCatalog.components
          .firstWhere((c) => c.typeName == 'AgentStatusIndicator');
      expect(
        openUi.props.keys.toList(),
        <String>['agentName', 'status', 'message'],
      );
      final a2ui = agentStatusIndicatorComponent.schema.value;
      final a2uiProps = (a2ui['properties']! as Map).keys.cast<String>();
      expect(
        a2uiProps.where((k) => k != 'component').toList(),
        openUi.props.keys.toList(),
      );
    });
  });

  group('词表 —— 与 A2UI 那份逐字同值', () {
    test('任务状态五档', () {
      expect(openUiTaskStatusValues, <String>[
        'pending',
        'in_progress',
        'completed',
        'cancelled',
        'overdue',
      ]);
    });

    test('优先级三档', () {
      expect(openUiTaskPriorityValues, <String>['low', 'medium', 'high']);
    });

    test('叶区状态五档', () {
      expect(openUiAgentStatusValues, <String>[
        'idle',
        'thinking',
        'executing',
        'error',
        'unknown',
      ]);
    });

    test('⚠️ A2UI 那份的枚举与这份**逐字同值**（两端不许说两套话）', () {
      final taskStatus =
          ((taskCardComponent.schema.value['properties']! as Map)['status']!
                  as Map)['enum']! as List;
      final taskPriority =
          ((taskCardComponent.schema.value['properties']! as Map)['priority']!
                  as Map)['enum']! as List;
      final agentStatus =
          ((agentStatusIndicatorComponent.schema.value['properties']! as Map)
                  ['status']! as Map)['enum']! as List;

      expect(taskStatus.cast<String>(), openUiTaskStatusValues);
      expect(taskPriority.cast<String>(), openUiTaskPriorityValues);
      expect(agentStatus.cast<String>(), openUiAgentStatusValues);
    });
  });

  group('协议层库', () {
    test('库能建起来，根组件在组件表里', () {
      final library = buildOpenUiLibrary();
      expect(library.rootName, 'TaskCard');
      expect(library.components.length, 2);
    });

    test('官方提示词里印着两个组件的签名（模型据此写程序）', () {
      final prompt = openUiSystemPrompt();
      expect(prompt.contains('TaskCard(title: string'), isTrue);
      // ⚠️ **官方把词表印成字面量并集**（不是 `string`）⇒ ⇒ 模型据此写出的
      // status/priority 一定是那几档里的一个 ⇒ ⇒ 这里逐字钉住那份并集。
      expect(
        prompt.contains(
          'AgentStatusIndicator(agentName: string, status?: "idle" | "thinking" | '
          '"executing" | "error" | "unknown", message?: string)',
        ),
        isTrue,
      );
      expect(
        prompt.contains(
          'TaskCard(title: string, description?: string, status?: "pending" | '
          '"in_progress" | "completed" | "cancelled" | "overdue", priority?: '
          '"low" | "medium" | "high")',
        ),
        isTrue,
      );
    });

    test('⚠️ 提示词末尾那两条规则在（根组件 / 可选参数是位置参数）', () {
      final prompt = openUiSystemPrompt();
      expect(prompt.contains('root = AgentStatusIndicator(...)'), isTrue);
      expect(prompt.contains('Optional arguments are positional'), isTrue);
    });
  });
}
