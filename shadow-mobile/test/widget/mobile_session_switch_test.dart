import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/providers/encephalon_provider.dart';
import 'package:shadow_mobile/router/app_router.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';

import '../unit/agui_fakes.dart';
import 'test_helper.dart';

/// 移动端的「多会话」—— 以前**切不了**。
///
/// ① `ChatNotifier` 只有**一条**会话（`_currentSessionId`）
/// ⇒ 会话列表页点开任何一条历史会话，**看到的还是当前那条**
/// ⇒ 「点了一下像切了会话，实际没切」⇒ **失败长得像成功**；
/// ② 会话列表页把 `sessionId` 用 `context.push(..., extra: {...})` 带过去，
/// 而**路由压根不读 `state.extra`** ⇒ ⇒ 那个 id **带过去就丢了**；
/// ③ 「新对话」对话框里那个**标题输入框无处可存**（大脑的会话没有标题
/// 字段）⇒ 而「创建」按钮只是 `Navigator.pop` ⇒ **什么也没创建**；
/// ④ 会话管理页在 UI 上**没有入口** ⇒ 用户根本进不去。
class MockEncephalonClient extends EncephalonClient {
  MockEncephalonClient() : super(baseUrl: 'http://127.0.0.1:60080');

  int createConversationCalls = 0;

  /// 大脑侧「存着」的会话。
  final Map<String, Conversation> conversations = {};

  /// ⚠️ **AG-UI 那一路**：大脑那一面走 `ag-ui:stream`（POST ＋ SSE）
  /// ⇒ ⇒ 这里假的是**运输层** ⇒ ⇒ 「消息发到哪条会话」从**路径**里看。
  final FakeAguiBrain brain = FakeAguiBrain(
    rounds: <List<String>>[
      <String>[aguiText('这是一条测试回复'), aguiFinished()],
    ],
  );

  /// 发了几轮（legacy 那个计数器叫「发了几次消息」）。
  int get streamMessageCalls => brain.roundCount;

  /// 最近一次发到哪条会话。
  String? get lastStreamedConversationId => brain.lastConversationId;

  @override
  Future<Conversation> createConversation({
    String? agent,
    String? systemPrompt,
  }) async {
    createConversationCalls++;
    final now = DateTime.now();
    final conversation = Conversation(
      id: 'conv-new-$createConversationCalls',
      agent: agent ?? 'temporal',
      createdAt: now,
      updatedAt: now,
      history: const [],
    );
    conversations[conversation.id] = conversation;
    return conversation;
  }

  @override
  Future<Conversation> getConversation(String id) async {
    final conversation = conversations[id];
    if (conversation == null) {
      throw Exception('no such conversation: $id');
    }
    return conversation;
  }
}

void main() {
  testSetup();

  MockEncephalonClient clientWithHistory() {
    final client = MockEncephalonClient();
    final now = DateTime.now();
    client.conversations['conv-1'] = Conversation(
      id: 'conv-1',
      agent: 'temporal',
      createdAt: now,
      updatedAt: now,
      history: [
        ConversationTurn(role: 'user', text: '第一条问题', timestamp: now),
        ConversationTurn(role: 'agent', text: '第一条回答', timestamp: now),
      ],
    );
    return client;
  }

  group('移动端多会话', () {
    test('switchTo：载入历史 + 角色映射 + 之后的消息续在它上面', () async {
      final client = clientWithHistory();
      final container = ProviderContainer(
        overrides: [
          chatProvider.overrideWith(
            (ref) => ChatNotifier(
              MockTts(),
              client,
              aguiHttpClient: client.brain,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      final ok = await container
          .read(chatProvider.notifier)
          .switchTo('conv-1');
      expect(ok, isTrue);

      final state = container.read(chatProvider);
      expect(state.sessionId, 'conv-1');
      expect(state.messages.length, 2);
      expect(state.messages[0].role, ChatRole.user);
      // ⚠️ 线上角色是 `agent`（不是 `assistant`）⇒ 只认 assistant 的话，
      // 每一句助手回复都会被画成「系统消息」气泡。
      expect(state.messages[1].role, ChatRole.assistant);
      expect(state.messages[1].content, '第一条回答');

      // 下一条消息**续在它上面** ⇒ 不再新建会话。
      await container.read(chatProvider.notifier).generateResponse('继续');
      expect(client.lastStreamedConversationId, 'conv-1');
      expect(client.createConversationCalls, 0);
    });

    test('switchTo 到不存在的会话 ⇒ 失败并说清楚，不静默', () async {
      final client = clientWithHistory();
      final container = ProviderContainer(
        overrides: [
          chatProvider.overrideWith(
            (ref) => ChatNotifier(
              MockTts(),
              client,
              aguiHttpClient: client.brain,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      final ok = await container
          .read(chatProvider.notifier)
          .switchTo('conv-missing');
      expect(ok, isFalse);
      expect(container.read(chatProvider).errorMessage, isNotNull);
    });

    test('startNewConversation：开一条**草稿** ⇒ 大脑那边**什么都没多**', () async {
      final client = clientWithHistory();
      final container = ProviderContainer(
        overrides: [
          chatProvider.overrideWith(
            (ref) => ChatNotifier(
              MockTts(),
              client,
              aguiHttpClient: client.brain,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      final ok = await container
          .read(chatProvider.notifier)
          .startNewConversation();
      expect(ok, isTrue);

      // ⚠️ **契约改了**（2026-11-01）：「新对话」**不在大脑建会话**。
      // 大脑**没有删会话的端点** ⇒ ⇒ 点了就建 ⇒ 每点一次就多一条
      // **永久留着、还删不掉**的空会话 ⇒ ⇒ 列表被自己的垃圾填满。
      final state = container.read(chatProvider);
      expect(state.sessionId, isNull);
      expect(state.messages, isEmpty);
      expect(client.createConversationCalls, 0);

      // ⇒ ⇒ 第一条消息才建 —— 而且建出来的那条就是消息落进去的那条。
      await container
          .read(chatProvider.notifier)
          .generateResponse('新会话的第一句');
      expect(client.createConversationCalls, 1);
      expect(client.lastStreamedConversationId, 'conv-new-1');
      expect(container.read(chatProvider).sessionId, 'conv-new-1');
    });

    // ⚠️ **2026-12-28 换了口径与名字** —— 原来这条叫「从**会话列表**点开一条
    // 历史会话」⇒ ⇒ 「会话列表」这个用户概念**已退役**（规格 §2／§4）⇒ ⇒
    // 那个入口没了 ⇒ ⇒ 但**路由带 extra 的深链那一路还在**（extra 里那个
    // sessionId **真的**被读了 ⇒ ⇒ 不许退回「带过去就丢」）⇒ ⇒
    // 这一族改钉**深链**本身。
    testWidgets('路由带 extra 的 sessionId ⇒ **真的**切过去（深链那一路）', (
      tester,
    ) async {
      final client = clientWithHistory();
      final container = ProviderContainer(
        overrides: [
          encephalonClientProvider.overrideWithValue(client),
          chatProvider.overrideWith(
            (ref) => ChatNotifier(
              MockTts(),
              client,
              aguiHttpClient: client.brain,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(
            routerConfig: appRouter,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: const [Locale('zh')],
          ),
        ),
      );
      await tester.pump();

      // 「点开会话列表里的一条」⇒ 路由带 extra 过去。
      // ⚠️ 这一条就是**回归点**：路由以前压根不读 `state.extra`
      // ⇒ 那个 sessionId 带过去就丢了 ⇒ 看到的还是当前那条会话。
      appRouter.go(AppRoutes.chat, extra: {'sessionId': 'conv-1'});
      await tester.pump();
      await tester.pump();

      expect(container.read(chatProvider).sessionId, 'conv-1');
      final messages = container.read(chatProvider).messages;
      expect(messages.length, 2);
      expect(messages[1].role, ChatRole.assistant);

      // ⚠️ **2026-12-28**：聊天页现在**挂载即读口**（入口即历史，规格 §1.2）
      // ⇒ ⇒ 页面一挂上就**真的**去问脑面 ⇒ ⇒ 那个请求会**等大脑就绪**
      // （就绪门那 30 秒上限 ⇒ ⇒ 树上挂着一个定时器）⇒ ⇒ 判据级要**把假
      // 时钟推过那个上限**⇒ ⇒ 否则测完那一刻还挂着定时器 ⇒ ⇒ 判据红在
      // 「Timer is still pending」⇒ ⇒ 那与被测那一格（深链有没有真的切）
      // **毫无关系** ⇒ ⇒ 这里推完时钟再收场。
      await tester.pump(const Duration(seconds: 31));
    });
  });
}
