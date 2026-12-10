import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/services/openui/openui_report.dart';

import 'agui_fakes.dart';

/// **OpenUI Lang 那一路**在 **AG-UI 流**上的接线判据（移动端）。
///
/// ⚠️ **只假运输层** ⇒ ⇒ driver／SSE 解析／provider **全都是真的**
/// ⇒ ⇒ 这里钉的是**生产那一路**。
///
/// ⚠️ **官方提示词是注入的**（`openUiTurnInstructionProvider`）⇒ ⇒ 这一族
/// 不碰产物、不联网 ⇒ ⇒ 只钉「**有没有附上去、附在哪儿**」。
void main() {
  /// 那一段官方提示词（**假的** ⇒ ⇒ 判据不依赖产物）。
  const String fakeInstruction = 'FAKE-OFFICIAL-PROMPT';

  ChatNotifier notifierWith({required FakeAguiBrain brain}) {
    return ChatNotifier(
      MockTts(),
      ToolMockClient(),
      aguiHttpClient: brain,
      openUiTurnInstructionProvider: () async => fakeInstruction,
    );
  }

  /// 请求面里用户轮的那几个 part。
  List<Map<String, dynamic>> userParts(FakeAguiBrain brain) {
    final List<dynamic> messages =
        brain.requests.single['messages'] as List<dynamic>;
    final List<dynamic> content =
        (messages.single as Map)['content'] as List<dynamic>;
    return content.cast<Map<String, dynamic>>();
  }

  ChatMessageModel? lastAssistant(ChatNotifier notifier) {
    final List<ChatMessageModel> assistants = notifier.state.messages
        .where((ChatMessageModel m) => m.role == ChatRole.assistant)
        .toList();
    return assistants.isEmpty ? null : assistants.last;
  }

  group('请求面：官方提示词附在**用户轮**上', () {
    test('OpenUI 模式开着 ⇒ ⇒ 官方提示词是**第一条** text part', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('root = TaskCard("a", "b")'), aguiFinished()],
      ]);
      final notifier = notifierWith(brain: brain);

      notifier.setOpenUiMode(true);
      await notifier.generateResponse('帮我建个任务');

      final List<Map<String, dynamic>> parts = userParts(brain);
      expect(parts, hasLength(2));
      expect(parts.first['type'], 'text');
      expect(parts.first['text'], fakeInstruction);
      // ⚠️ **用户真正问的那句在最后** ⇒ ⇒ 模型最后读到的是**用户的问题**。
      expect(parts.last['text'], '帮我建个任务');
    });

    test('OpenUI 模式关着 ⇒ ⇒ 请求里**一个字都不多**', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('好的'), aguiFinished()],
      ]);
      final notifier = notifierWith(brain: brain);

      await notifier.generateResponse('换个色');

      final List<Map<String, dynamic>> parts = userParts(brain);
      expect(parts, hasLength(1));
      expect(parts.single['text'], '换个色');
    });

    test('默认就是**关着**（普通对话一个字都不受影响）', () {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('好'), aguiFinished()],
      ]);
      final notifier = notifierWith(brain: brain);
      expect(notifier.state.openUiMode, isFalse);
    });
  });

  group('回复面：这一段是不是一段程序', () {
    test('模型回的是程序 ⇒ ⇒ 那条消息被标成 OpenUI', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[
          aguiText('root = TaskCard("Ship the release", "notes", "in_progress", "high")'),
          aguiFinished(),
        ],
      ]);
      final notifier = notifierWith(brain: brain);

      notifier.setOpenUiMode(true);
      await notifier.generateResponse('帮我建个任务');

      final ChatMessageModel? message = lastAssistant(notifier);
      expect(message, isNotNull);
      expect(message!.openUi, isTrue);
      expect(message.content, startsWith('root = TaskCard('));
      // ⚠️ **A2UI 那一路**的面 id **一个都不许有** ⇒ ⇒ 两条路互不污染。
      expect(message.a2uiSurfaceIds, isEmpty);
    });

    test('模型回的是普通文字 ⇒ ⇒ **不是** OpenUI（不许误判）', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('好的，我把那个任务记下了。'), aguiFinished()],
      ]);
      final notifier = notifierWith(brain: brain);

      notifier.setOpenUiMode(true);
      await notifier.generateResponse('帮我建个任务');

      final ChatMessageModel? message = lastAssistant(notifier);
      expect(message, isNotNull);
      expect(message!.openUi, isFalse);
    });

    test('模式关着、模型却回了一段程序 ⇒ ⇒ 照样标成 OpenUI（判据看**内容**）', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('root = TaskCard("a")'), aguiFinished()],
      ]);
      final notifier = notifierWith(brain: brain);

      await notifier.generateResponse('帮我建个任务');

      expect(lastAssistant(notifier)!.openUi, isTrue);
    });
  });

  group('官方判据与读数', () {
    test('官方渲染结果进 state ⇒ ⇒ 那一格是**官方**判的', () {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('好'), aguiFinished()],
      ]);
      final notifier = notifierWith(brain: brain);

      notifier.recordOpenUiReport(
        const OpenUiRenderReport(
          rootType: 'TaskCard',
          errorCount: 0,
          errors: <String>[],
          painted: true,
          streaming: false,
          at: 42,
        ),
      );

      expect(notifier.state.openUiReport, isNotNull);
      expect(notifier.state.openUiReport!.rootType, 'TaskCard');
      expect(notifier.state.openUiReport!.painted, isTrue);
      expect(notifier.state.openUiReport!.errorCount, 0);
    });

    test('「WebView 渲染段」**单独**记（与端到端段不许混）', () {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('好'), aguiFinished()],
      ]);
      final notifier = notifierWith(brain: brain);

      notifier.recordOpenUiFirstFrame(const Duration(milliseconds: 97));

      expect(notifier.state.openUiFirstFrameMs, 97);
    });

    test('新一轮 ⇒ ⇒ 上一轮的官方判据**清零**（不许拿着旧的话说新一轮）', () async {
      final brain = FakeAguiBrain(rounds: <List<String>>[
        <String>[aguiText('好'), aguiFinished()],
        <String>[aguiText('好'), aguiFinished()],
      ]);
      final notifier = notifierWith(brain: brain);

      notifier.recordOpenUiReport(
        const OpenUiRenderReport(
          rootType: 'TaskCard',
          errorCount: 0,
          errors: <String>[],
          painted: true,
          streaming: false,
          at: 1,
        ),
      );
      expect(notifier.state.openUiReport, isNotNull);

      await notifier.generateResponse('再来一轮');

      expect(notifier.state.openUiReport, isNull);
    });
  });
}
