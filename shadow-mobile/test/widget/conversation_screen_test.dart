import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/router/app_router.dart';
import 'package:shadow_mobile/screens/conversation_screen.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/theme/astryx_bridge.dart';
import 'package:shadow_mobile/theme/app_tokens.g.dart';
import 'test_helper.dart';

/// 端脑那边回什么。
///
/// ⚠️ **为什么必须显式给一份响应**（这条以前踩过）：
/// 不覆盖 client ⇒ 真 client 去打 `127.0.0.1:60080` ⇒ 本机没人监听
/// ⇒ **连接被拒** ⇒ 而「读不到」在旧 UI 上被画成「**暂无会话**」
/// ⇒ ⇒ 这份测试**过去是绿的，但绿的原因不是它想测的东西**
/// （它以为在测「空列表」，其实测的是「**失败**」）。
/// ⇒ 现在失败会**说真话** ⇒ ⇒ 不给响应，这份测试就没有意义了。
///
/// 「失败 ≠ 空」那一面（连同真 client + 真传输层的契约）在
/// `mobile_conversation_contract_test.dart` 里。
Future<http.Response> Function(http.Request) _server(
  String body, {
  int status = 200,
}) => (req) async => http.Response(
      body,
      status,
      headers: {'content-type': 'application/json; charset=utf-8'},
    );

Future<void> pumpConversationScreen(
  WidgetTester tester, {
  required Future<http.Response> Function(http.Request) handler,
}) async {
  final container = ProviderContainer(
    overrides: [
      telencephalonClientProvider.overrideWithValue(
        TelencephalonClient(
          baseUrl: 'http://127.0.0.1:60080',
          client: MockClient(handler),
        ),
      ),
    ],
  );
  addTearDown(container.dispose);

  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      // ⚠️ **Astryx 作用域必须包在根部**（2026-11-27 顺手收账）：EmptyState
      // 已委托 AstryxEmptyState（986200de）⇒ 它要求祖先有 AstryxTheme
      // ⇒ 真 App 在 main.dart 根部挂了 ShadowAstryxScope ⇒ 而这份测试
      // 裸起 MaterialApp ⇒ 空列表那条分支一进 EmptyState 就抛
      // 「No AstryxTheme found」⇒ 7 条用例全红（与本文件测的东西无关）。
      child: ShadowAstryxScope(
        accentSeed: AppTokens.accentSeed,
        child: MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
          ],
          supportedLocales: const [Locale('en')],
          locale: const Locale('en'),
          home: const ConversationScreen(),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  // ⚠️ **把「等大脑就绪」的门摘掉**（多选批量删除那刀加的）——
  //
  // 列表一渲染就 watch 了 chatProvider ⇒ ⇒ a2ui 那条链
  // （a2uiAgentServiceProvider → a2uiServerUrlProvider）watch 了
  // encephalonMobileProvider ⇒ ⇒ EncephalonMobileNotifier 一构造就把
  // 「等嵌入式大脑起来」的门挂到端脑 client 上 ⇒ ⇒ widget 测试里大脑
  // **永远不会起来**（没有平台通道）⇒ ⇒ 门后的**每一次** client 请求
  // 都挂着不返回 ⇒ ⇒ 归档／删除这些**写动作**从来没被这份测试碰到过
  //（也正因为如此，此前这份文件只测过 GET）。
  //
  // 生产语义不变：真机上大脑起来了门自己放行；这里摘掉只是**测试环境**
  // 没有「大脑起来」那一格。单一删除／归档的单条路径将来真要在这里
  // 测，同样吃这一句。
  container.read(telencephalonClientProvider).setReadinessGate(null);
}

/// 端脑**真的**会回的那份会话 JSON —— 逐字照抄 Rust 那边的 serde 形状。
///
/// 判据源：
/// - `telencephalon/src/api/shadow.rs` 的 `ConversationView`
///   `{ id, agent, created_at, updated_at, history[] }`
/// - `telencephalon/src/api/shadow/conversations.rs` 的 `ConversationTurn`
///   `{ role, text, at }`（`role` 是 serde 的**小写**变体名：`user` / `agent`）
Map<String, dynamic> _serverConv(
  String id,
  String agent,
  List<Map<String, String>> history,
) => {
  'id': id,
  'agent': agent,
  'created_at': '2026-11-01T04:23:45.123456789Z',
  'updated_at': '2026-11-01T05:00:00.987654321Z',
  'history': history
      .map(
        (h) => {
          'role': h['role'],
          'text': h['text'],
          'at': '2026-11-01T04:23:45.123456789Z',
        },
      )
      .toList(),
};

void main() {
  testSetup();
    testWidgets('从会话页 push 出去再退回 ⇒ 列表必须**重新拉过**', (
      WidgetTester tester,
    ) async {
      // ⚠️ 这条量的是「**退回**列表」这条路径 —— 列表页是**从对话页 push
      // 上去**的 ⇒ ⇒ 退回时它**仍然挂载** ⇒ ⇒ `initState` **不会重跑**
      // ⇒ ⇒ 只在 `initState` 拉 ⇒ ⇒ 列表会**停在旧值**。
      // ⇒ ⇒ 2026-11-01 真机实测逮到这条（设备上退回列表后新会话不出现）。
      var gets = 0;
      final router = GoRouter(
        initialLocation: '/conversations',
        observers: [appRouteObserver],
        routes: [
          GoRoute(
            path: '/',
            builder: (context, state) => const Scaffold(body: Text('chat')),
          ),
          GoRoute(
            path: '/conversations',
            // 同上：ShadowAstryxScope 必须在根部（EmptyState 委托 astryx 后的硬前提）。
            builder: (context, state) =>
                ShadowAstryxScope(
                  accentSeed: AppTokens.accentSeed,
                  child: const ConversationScreen(),
                ),
          ),
        ],
      );
      addTearDown(router.dispose);

      final container = ProviderContainer(
        overrides: [
          telencephalonClientProvider.overrideWithValue(
            TelencephalonClient(
              baseUrl: 'http://127.0.0.1:60080',
              client: MockClient((req) async {
                if (req.method == 'GET') gets++;
                return http.Response(
                  jsonEncode([
                    _serverConv('conv-a', 'temporal', const [
                      {'role': 'user', 'text': '第一条问题'},
                    ]),
                  ]),
                  200,
                  headers: {'content-type': 'application/json; charset=utf-8'},
                );
              }),
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            routerConfig: router,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(gets, 1);

      // 点一条会话 ⇒ **push** 到对话页（列表页仍然挂载，只是被盖住）。
      await tester.tap(find.text('第一条问题'));
      await tester.pumpAndSettle();
      expect(gets, 1, reason: '被盖住的时候不必重拉');

      // 退回列表 ⇒ 必须**重新拉一次** ⇒ ⇒ 否则列表停在旧值。
      router.pop();
      await tester.pumpAndSettle();
      expect(gets, 2, reason: '退回列表必须重新拉一次');
    });
  group('ConversationScreen Widget Tests', () {
    testWidgets('renders conversation screen with scaffold', (
      WidgetTester tester,
    ) async {
      await pumpConversationScreen(tester, handler: _server('[]'));

      expect(find.byType(Scaffold), findsOneWidget);
    });

    testWidgets('shows the conversation management title', (
      WidgetTester tester,
    ) async {
      await pumpConversationScreen(tester, handler: _server('[]'));

      expect(find.text(l10nOf(tester).conversationManagement), findsOneWidget);
    });

    testWidgets('has floating action button', (WidgetTester tester) async {
      await pumpConversationScreen(tester, handler: _server('[]'));

      expect(find.byType(FloatingActionButton), findsOneWidget);
    });

    testWidgets('FAB has the new-chat label', (WidgetTester tester) async {
      await pumpConversationScreen(tester, handler: _server('[]'));

      expect(find.text(l10nOf(tester).conversationNewChat), findsOneWidget);
    });

    testWidgets('has refresh button', (WidgetTester tester) async {
      await pumpConversationScreen(tester, handler: _server('[]'));

      // ⚠️ 断的是 **AppBar 上那一个** —— 失败态里还有一个「重试」按钮
      //（也是 refresh 图标）⇒ 断言整个屏上的 refresh 数量会把两者混起来。
      expect(
        find.descendant(
          of: find.byType(AppBar),
          matching: find.byIcon(Icons.refresh),
        ),
        findsOneWidget,
      );
    });

    testWidgets('shows empty state when no conversations', (
      WidgetTester tester,
    ) async {
      // 端脑**真的**回了一个空数组 ⇒ 这才是「暂无会话」。
      await pumpConversationScreen(tester, handler: _server('[]'));

      expect(find.text(l10nOf(tester).conversationEmpty), findsOneWidget);
    });

    testWidgets('同一叶区的两条会话 ⇒ 标题是各自的用户第一句话', (
      WidgetTester tester,
    ) async {
      await pumpConversationScreen(
        tester,
        handler: _server(
          jsonEncode([
            _serverConv('conv-a', 'temporal', const [
              {'role': 'user', 'text': '帮我把主题换成靛蓝'},
              {'role': 'agent', 'text': '好，换好了'},
            ]),
            _serverConv('conv-b', 'temporal', const [
              {'role': 'user', 'text': '解释一下海马体'},
            ]),
          ]),
        ),
      );

      // ⚠️ 这两条**同一个叶区**（temporal）⇒ 标题以前都是「temporal」
      // ⇒ ⇒ 列表里两行长得**一模一样** ⇒ 用户根本分不出哪条是哪条
      // ⇒ ⇒ 「管理多个会话」在**视觉上**就不成立。
      // 现在标题取**用户自己说过的第一句话**。
      expect(find.text('帮我把主题换成靛蓝'), findsOneWidget);
      expect(find.text('解释一下海马体'), findsOneWidget);
      // 叶区名不再占标题位（它挪到副标签去了）。
      expect(find.text('temporal'), findsNothing);
      // ⚠️ 但它**没丢** —— 副标签那行还带着它（两条 ⇒ 两处）。
      //
      // ⚠️ 2026-11-26 改口径：副标签此前逐字显示端脑给的机器名 `temporal`
      // ⇒ ⇒ 而仓里的规矩是「叶区名要走 i18n」（`widgets/models/lobe_labels.dart`
      // 开头写着用户原话：「各个 agent 都是英语名称 这个需要 i18n 支持」）
      // ⇒ ⇒ 现在显示的是**用户语言**里的名字（中文「颞叶」）。
      // **不变式没变**：叶区名仍在副标签里（不是被吞了，也不回到标题位）。
      expect(
        find.textContaining(l10nOf(tester).lobeTemporal),
        findsNWidgets(2),
      );
    });

    testWidgets('人设那条轮次不进标题（它是配置，不是对话）', (
      WidgetTester tester,
    ) async {
      await pumpConversationScreen(
        tester,
        handler: _server(
          jsonEncode([
            _serverConv('conv-a', 'temporal', const [
              {'role': 'agent', 'text': '[system] 你是影'},
              {'role': 'user', 'text': '你好'},
            ]),
          ]),
        ),
      );

      expect(find.text('你好'), findsOneWidget);
      expect(find.textContaining('[system]'), findsNothing);
    });

    testWidgets('空会话（只有人设）⇒ 标题是「新会话」，叶区名仍在副标签', (
      WidgetTester tester,
    ) async {
      await pumpConversationScreen(
        tester,
        handler: _server(
          jsonEncode([
            _serverConv('conv-a', 'temporal', const [
              {'role': 'agent', 'text': '[system] 你是影'},
            ]),
          ]),
        ),
      );

      expect(find.text(l10nOf(tester).conversationNewSession), findsOneWidget);
      expect(find.textContaining('[system]'), findsNothing);
      // 叶区名走用户语言（同上面那条的改口径：不变式是「它还在副标签里」）。
      expect(
        find.textContaining(l10nOf(tester).lobeTemporal),
        findsOneWidget,
      );
    });

    testWidgets('过长的第一句 ⇒ 截断（带省略号），全文不出现', (
      WidgetTester tester,
    ) async {
      final long = '一' * 60;
      await pumpConversationScreen(
        tester,
        handler: _server(
          jsonEncode([
            _serverConv('conv-a', 'temporal', [
              {'role': 'user', 'text': long},
            ]),
          ]),
        ),
      );

      expect(find.textContaining('…'), findsOneWidget);
      expect(find.text(long), findsNothing);
    });

    testWidgets('进入会话列表 ⇒ 真的重新拉一次（不显示陈旧数据）', (
      WidgetTester tester,
    ) async {
      var gets = 0;
      final container = ProviderContainer(
        overrides: [
          telencephalonClientProvider.overrideWithValue(
            TelencephalonClient(
              baseUrl: 'http://127.0.0.1:60080',
              client: MockClient((req) async {
                gets++;
                return http.Response(
                  '[]',
                  200,
                  headers: {
                    'content-type': 'application/json; charset=utf-8',
                  },
                );
              }),
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      Widget screen() => UncontrolledProviderScope(
        container: container,
        child: ShadowAstryxScope(
          accentSeed: AppTokens.accentSeed,
          child: MaterialApp(
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const ConversationScreen(),
          ),
        ),
      );

      await tester.pumpWidget(screen());
      await tester.pumpAndSettle();
      expect(gets, 1);

      // 离开列表（模拟去对话页）。
      await tester.pumpWidget(const SizedBox());
      await tester.pumpAndSettle();

      // 再进列表 ⇒ ⚠️ **同一个 notifier 还在**（provider 不是 autoDispose）
      // ⇒ ⇒ 它手里的数据是**陈旧的** ⇒ ⇒ 除非**重新拉一次**。
      await tester.pumpWidget(screen());
      await tester.pumpAndSettle();
      expect(gets, 2);
    });

    testWidgets('消息数**不含**人设那条（与对话页一致）', (
      WidgetTester tester,
    ) async {
      await pumpConversationScreen(
        tester,
        handler: _server(
          jsonEncode([
            _serverConv('conv-a', 'temporal', const [
              {'role': 'agent', 'text': '[system] 你是影'},
              {'role': 'user', 'text': '第一条问题'},
              {'role': 'agent', 'text': '第一条回答'},
            ]),
          ]),
        ),
      );

      // 对话页**不画**人设那条 ⇒ ⇒ 列表里的条数也**不含**它
      // ⇒ ⇒ 2 条（用户 1 + 回答 1），**不是** 3。
      expect(
        find.descendant(
          of: find.byType(CircleAvatar),
          matching: find.text('2'),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: find.byType(CircleAvatar),
          matching: find.text('3'),
        ),
        findsNothing,
      );
    });

    testWidgets('读不到 ⇒ **不是**空态（失败要说真话）', (
      WidgetTester tester,
    ) async {
      await pumpConversationScreen(
        tester,
        handler: _server(
          '{"error":{"code":4010,"message":"unauthorized"}}',
          status: 401,
        ),
      );

      expect(find.text(l10nOf(tester).conversationEmpty), findsNothing);
      expect(find.textContaining('401'), findsWidgets);
    });
  });

  /// ====== 多选批量删除 ======
  ///
  /// ⚠️ 这组判据的**断言承重**都落在「端脑那边收到了什么」上
  /// （DELETE 的条数与 id）与「界面说了什么」上（已选 N 项／回执）——
  /// 不是断「某个函数被调过」⇒ ⇒ 函数搬了家判据也不钝。
  group('ConversationScreen 多选批量删除', () {
    /// 三条会话的服务端形状（id 固定 ⇒ 按id 断 DELETE 落点）。
    /// 标题 = 各自第一句用户话（互不相同 ⇒ find.text 分得清）。
    List<Map<String, dynamic>> serverList(Iterable<String> ids) => ids
        .map(
          (id) => _serverConv(id, 'temporal', [
            {'role': 'user', 'text': '问题-$id'},
          ]),
        )
        .toList();

    final jsonHeaders = {'content-type': 'application/json; charset=utf-8'};

    testWidgets('长按进多选 ⇒ 点卡片只切换选中，不跳页也不发请求', (
      WidgetTester tester,
    ) async {
      final requests = <String>[];
      await pumpConversationScreen(
        tester,
        handler: (req) async {
          requests.add('${req.method} ${req.url.path}');
          return http.Response(
            jsonEncode(serverList(['conv-a', 'conv-b'])),
            200,
            headers: jsonHeaders,
          );
        },
      );

      // 普通模式：FAB 在，多选入口在 AppBar 上。
      expect(find.byType(FloatingActionButton), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(AppBar),
          matching: find.byIcon(Icons.checklist),
        ),
        findsOneWidget,
      );

      // 长按第一条 ⇒ 进多选并选中它 ⇒ FAB 让位，勾选框每条一个。
      await tester.longPress(find.text('问题-conv-a'));
      await tester.pumpAndSettle();
      expect(
        find.text(l10nOf(tester).conversationSelectedCount(1)),
        findsOneWidget,
      );
      expect(find.byType(FloatingActionButton), findsNothing);
      expect(find.byType(Checkbox), findsNWidgets(2));

      // 点另一条 ⇒ 只切换选中（2 selected）⇒ **不发任何请求**（没跳页、
      // 没重拉）⇒ 「选择」是纯界面态，不碰端脑。
      final before = requests.length;
      await tester.tap(find.text('问题-conv-b'));
      await tester.pumpAndSettle();
      expect(
        find.text(l10nOf(tester).conversationSelectedCount(2)),
        findsOneWidget,
      );
      expect(requests.length, before, reason: '切换选中不许发请求、不许跳页');
    });

    testWidgets('AppBar 多选钮也能进；零选中时删除钮禁用（不弹框）', (
      WidgetTester tester,
    ) async {
      var deletes = 0;
      await pumpConversationScreen(
        tester,
        handler: (req) async {
          if (req.method == 'DELETE') {
            deletes++;
            return http.Response('{"deleted":true}', 200, headers: jsonHeaders);
          }
          return http.Response(
            jsonEncode(serverList(['conv-a', 'conv-b'])),
            200,
            headers: jsonHeaders,
          );
        },
      );

      await tester.tap(find.byIcon(Icons.checklist));
      await tester.pumpAndSettle();
      expect(
        find.text(l10nOf(tester).conversationSelectedCount(0)),
        findsOneWidget,
      );

      // 删除钮必须**置灰**（onPressed == null）—— 「删除 0 条」不是一次操作。
      final deleteButton = tester.widget<IconButton>(
        find
            .ancestor(
              of: find.byIcon(Icons.delete_outline),
              matching: find.byType(IconButton),
            )
            .first,
      );
      expect(deleteButton.onPressed, isNull);

      // 点它也不弹确认框（禁用钮不响应）。
      await tester.tap(find.byIcon(Icons.delete_outline));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(deletes, 0);
    });

    testWidgets('全选 ⇒ 已选=列表长度；确认框写明条数；取消 ⇒ 零 DELETE', (
      WidgetTester tester,
    ) async {
      var deletes = 0;
      await pumpConversationScreen(
        tester,
        handler: (req) async {
          if (req.method == 'DELETE') {
            deletes++;
            return http.Response('{"deleted":true}', 200, headers: jsonHeaders);
          }
          return http.Response(
            jsonEncode(serverList(['conv-a', 'conv-b'])),
            200,
            headers: jsonHeaders,
          );
        },
      );

      await tester.tap(find.byIcon(Icons.checklist));
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.select_all));
      await tester.pumpAndSettle();
      expect(
        find.text(l10nOf(tester).conversationSelectedCount(2)),
        findsOneWidget,
      );

      // 确认框标题必须带上**条数** —— 「确定删除吗」没说清要删多少。
      await tester.tap(find.byIcon(Icons.delete_outline));
      await tester.pumpAndSettle();
      expect(find.text(l10nOf(tester).conversationBatchDeleteConfirmTitle(2)), findsOneWidget);

      // 取消 ⇒ 一个 DELETE 都不发。
      await tester.tap(find.text(l10nOf(tester).commonCancel));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(deletes, 0);
    });

    testWidgets('确认后逐条发 DELETE（三条都到）；成功 ⇒ 回执说条数并退出多选', (
      WidgetTester tester,
    ) async {
      final remaining = <String>{'conv-a', 'conv-b', 'conv-c'};
      final deletes = <String>[];
      await pumpConversationScreen(
        tester,
        handler: (req) async {
          if (req.method == 'DELETE') {
            final id = req.url.pathSegments.last;
            deletes.add(id);
            remaining.remove(id);
            return http.Response('{"deleted":true}', 200, headers: jsonHeaders);
          }
          return http.Response(
            jsonEncode(serverList(remaining)),
            200,
            headers: jsonHeaders,
          );
        },
      );

      await tester.tap(find.byIcon(Icons.checklist));
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.select_all));
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.delete_outline));
      await tester.pumpAndSettle();
      await tester.tap(find.text(l10nOf(tester).commonDelete));
      await tester.pumpAndSettle();

      // ⚠️ 端脑只有单条 DELETE ⇒ 批量 = 逐条发 ⇒ **三条都要到**。
      expect(deletes.toSet(), {'conv-a', 'conv-b', 'conv-c'});
      expect(find.text(l10nOf(tester).conversationBatchDeleted(3)), findsOneWidget);
      // 成功 ⇒ 退出多选（标题回到「会话管理」，勾选框消失）。
      expect(find.text(l10nOf(tester).conversationManagement), findsOneWidget);
      expect(find.byType(Checkbox), findsNothing);
      // 列表重拉过 ⇒ 删掉的三条真的不在了（不是嘴上说删了）。
      expect(find.text('问题-conv-a'), findsNothing);
    });

    testWidgets('部分失败要说真话：原话上屏、没删成的留在选中集', (
      WidgetTester tester,
    ) async {
      final remaining = <String>{'conv-a', 'conv-b', 'conv-c'};
      await pumpConversationScreen(
        tester,
        handler: (req) async {
          if (req.method == 'DELETE') {
            final id = req.url.pathSegments.last;
            if (id == 'conv-b') {
              return http.Response(
                '{"error":{"code":500,"message":"boom"}}',
                500,
                headers: jsonHeaders,
              );
            }
            remaining.remove(id);
            return http.Response('{"deleted":true}', 200, headers: jsonHeaders);
          }
          return http.Response(
            jsonEncode(serverList(remaining)),
            200,
            headers: jsonHeaders,
          );
        },
      );

      await tester.tap(find.byIcon(Icons.checklist));
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.select_all));
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.delete_outline));
      await tester.pumpAndSettle();
      await tester.tap(find.text(l10nOf(tester).commonDelete));
      await tester.pumpAndSettle();

      // conv-a／conv-c 真删了（列表里消失）；conv-b 删失败（还在）。
      expect(find.text('问题-conv-a'), findsNothing);
      expect(find.text('问题-conv-c'), findsNothing);
      expect(find.text('问题-conv-b'), findsOneWidget);
      // 回执说真话：失败条数 ＋ 原话（带端脑回的状态码）。
      expect(find.textContaining('1 failed to delete'), findsOneWidget);
      expect(find.textContaining('500'), findsWidgets);
      // 没删成的**留在选中集** ⇒ 标题是「已选 1 项」⇒ 用户能直接重试。
      expect(
        find.text(l10nOf(tester).conversationSelectedCount(1)),
        findsOneWidget,
      );
      // 且留在选中集里的那一条，勾选框是真的勾上的。
      final boxes = tester.widgetList<Checkbox>(find.byType(Checkbox));
      expect(boxes.where((b) => b.value == true).length, 1);
    });

    testWidgets('取消（×）退多选 ⇒ 选择清空、恢复管理标题与 FAB', (
      WidgetTester tester,
    ) async {
      await pumpConversationScreen(
        tester,
        handler: (req) async {
          return http.Response(
            jsonEncode(serverList(['conv-a', 'conv-b'])),
            200,
            headers: jsonHeaders,
          );
        },
      );

      await tester.longPress(find.text('问题-conv-a'));
      await tester.pumpAndSettle();
      expect(find.byIcon(Icons.select_all), findsOneWidget);
      // ⚠️ 多选模式下「⋯」单条菜单**收起来** —— 单条动作（归档／单删）与
      // 批量语义不许混在一张卡上。
      expect(find.byIcon(Icons.more_vert), findsNothing);

      await tester.tap(find.byIcon(Icons.close));
      await tester.pumpAndSettle();
      expect(find.text(l10nOf(tester).conversationManagement), findsOneWidget);
      expect(find.byIcon(Icons.select_all), findsNothing);
      expect(find.byType(Checkbox), findsNothing);
      expect(find.byType(FloatingActionButton), findsOneWidget);
    });
  });
}
