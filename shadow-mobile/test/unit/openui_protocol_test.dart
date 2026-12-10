import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/openui/openui_protocol.dart';
import 'package:shadow_mobile/services/openui/openui_report.dart';
import 'package:shadow_mobile/services/openui/openui_session.dart';

/// **OpenUI Lang 协议层**的判据（移动端这一侧）。
///
/// ⚠️ **判据不是我们自己写的** —— 「这段程序合法吗」由**官方解析器**判
/// （在 WebView 那一侧）⇒ ⇒ 这一层只钉**形状**与**判据的落点**。
void main() {
  group('认脸：这段文字是不是一段 OpenUI Lang 程序', () {
    test('第一行就是 root = ⇒ ⇒ 是程序', () {
      expect(
        OpenUiProtocol.looksLikeOpenUiProgram(
          'root = TaskCard("Ship the release", "write the notes", "in_progress", "high")',
        ),
        isTrue,
      );
    });

    test('前面有空白 ⇒ ⇒ 仍然是程序（模型常带一个换行）', () {
      expect(
        OpenUiProtocol.looksLikeOpenUiProgram(
          '\n  root = AgentStatusIndicator("temporal", "idle")',
        ),
        isTrue,
      );
    });

    test('官方消息协议那个标记 ⇒ ⇒ 也是程序', () {
      expect(
        OpenUiProtocol.looksLikeOpenUiProgram(']]>openui:content{...}'),
        isTrue,
      );
    });

    test('普通文字 ⇒ ⇒ **不是**程序（不许误判 ⇒ ⇒ 界面会闪）', () {
      expect(
        OpenUiProtocol.looksLikeOpenUiProgram('好的，我把那个任务记下了。'),
        isFalse,
      );
      expect(OpenUiProtocol.looksLikeOpenUiProgram(''), isFalse);
      // ⚠️ **root 不在第一行** ⇒ ⇒ 不是程序（官方语法规则的第一条）。
      expect(
        OpenUiProtocol.looksLikeOpenUiProgram(
          '这是我要做的：\nroot = TaskCard("a")',
        ),
        isFalse,
      );
    });
  });

  group('官方渲染结果：形状逐字固定', () {
    test('好形状 ⇒ ⇒ 解出来', () {
      final OpenUiRenderReport report = OpenUiRenderReport.fromJson(
        <String, dynamic>{
          'kind': 'frame',
          'rootType': 'TaskCard',
          'errorCount': 0,
          'errors': <dynamic>[],
          'painted': true,
          'streaming': false,
          'at': 123,
        },
      );
      expect(report.rootType, 'TaskCard');
      expect(report.errorCount, 0);
      expect(report.painted, isTrue);
      expect(report.streaming, isFalse);
      expect(report.at, 123);
    });

    test('坏形状 ⇒ ⇒ **响亮地失败**（不许静默 ⇒ ⇒ 失败会长得像成功）', () {
      expect(
        () => OpenUiRenderReport.fromJson(<String, dynamic>{
          'kind': 'frame',
          'rootType': 'TaskCard',
          'errorCount': 'zero',
          'errors': <dynamic>[],
          'painted': true,
          'streaming': false,
          'at': 1,
        }),
        throwsA(isA<FormatException>()),
      );
      expect(
        () => OpenUiRenderReport.fromJson(<String, dynamic>{
          'kind': 'frame',
          'rootType': 'TaskCard',
          'errorCount': 0,
          'errors': <dynamic>[],
          'streaming': false,
          'at': 1,
        }),
        throwsA(isA<FormatException>()),
      );
    });
  });

  group('这一轮的会话：一轮一个 ⇒ ⇒ 上一轮不混进这一轮', () {
    test('增量逐块累加（原文不改写）', () {
      final OpenUiSession session = OpenUiSession();
      session.pushDelta('root = TaskCard(');
      session.pushDelta('"a", "b")');
      expect(session.program, 'root = TaskCard("a", "b")');
    });

    test('重置 ⇒ ⇒ 上一轮的程序**不在**这一轮里', () {
      final OpenUiSession session = OpenUiSession();
      session.pushDelta('root = TaskCard("a")');
      session.record(
        const OpenUiRenderReport(
          rootType: 'TaskCard',
          errorCount: 0,
          errors: <String>[],
          painted: true,
          streaming: false,
          at: 1,
        ),
      );
      expect(session.hasRoot, isTrue);
      session.reset();
      expect(session.program, '');
      expect(session.hasRoot, isFalse);
      expect(session.errorCount, 0);
    });
  });

  group('词表：与端脑发的那几档逐字对齐', () {
    test('任务状态五档 / 优先级三档 / 叶区状态五档', () {
      expect(OpenUiProtocol.taskStatusValues, hasLength(5));
      expect(
        OpenUiProtocol.taskStatusValues,
        containsAll(<String>[
          'pending',
          'in_progress',
          'completed',
          'cancelled',
          'overdue',
        ]),
      );
      expect(OpenUiProtocol.taskPriorityValues, hasLength(3));
      expect(
        OpenUiProtocol.taskPriorityValues,
        containsAll(<String>['low', 'medium', 'high']),
      );
      expect(OpenUiProtocol.agentStatusValues, hasLength(5));
    });
  });
}
