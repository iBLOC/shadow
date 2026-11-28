import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/screens/memory_screen.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'test_helper.dart';

void main() {
  testSetup();
  group('MemoryScreen Widget Tests', () {
    testWidgets('renders memory screen with scaffold', (
      WidgetTester tester,
    ) async {
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(builder: astryxRootBuilder,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const MemoryScreen(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(Scaffold), findsOneWidget);
    });

    testWidgets('has search text field', (WidgetTester tester) async {
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          child: MaterialApp(builder: astryxRootBuilder,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const MemoryScreen(),
          ),
        ),
      );

      expect(find.byIcon(Icons.search), findsOneWidget);
    });

    testWidgets('has filter chips', (WidgetTester tester) async {
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          child: MaterialApp(builder: astryxRootBuilder,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const MemoryScreen(),
          ),
        ),
      );

      expect(find.byType(FilterChip), findsWidgets);
    });

    testWidgets('has refresh button', (WidgetTester tester) async {
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          child: MaterialApp(builder: astryxRootBuilder,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const MemoryScreen(),
          ),
        ),
      );

      expect(find.byIcon(Icons.refresh), findsOneWidget);
    });

    testWidgets('can enter search query', (WidgetTester tester) async {
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          child: MaterialApp(builder: astryxRootBuilder,
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
            ],
            supportedLocales: const [Locale('en')],
            locale: const Locale('en'),
            home: const MemoryScreen(),
          ),
        ),
      );

      final searchField = find.byIcon(Icons.search);
      expect(searchField, findsOneWidget);

      await tester.tap(searchField);
      await tester.pumpAndSettle();

      expect(find.byType(TextField), findsOneWidget);
    });
  });

  /// **第三态：读不到 ≠ 没有**（2026-11-12）。
  ///
  /// ⚠️ 这一格是手机上**必然**走的那一条：内嵌大脑是 `mobile` profile
  /// （不含 hippocampus）⇒ `/hippocampus/api/search` 404 ⇒ 以前画成
  /// 「暂无记忆」⇒ ⇒ **把「这台设备没有记忆面」说成「你还没存过东西」**。
  group('三态：空 / 读不到 / 有值 必须长得不一样', () {
    Widget app() => MaterialApp(builder: astryxRootBuilder,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ],
      supportedLocales: const [Locale('en')],
      locale: const Locale('en'),
      home: const MemoryScreen(),
    );

    testWidgets('请求失败 ⇒ 说「读不到记忆库」并带上原因，不画「暂无记忆」', (
      WidgetTester tester,
    ) async {
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          overrides: [
            prefrontalClientProvider.overrideWithValue(_ThrowingClient()),
          ],
          child: app(),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Cannot reach the memory store'), findsOneWidget);
      // ⚠️ **这一句是这一格的全部意义**：失败不许被画成「空」。
      expect(find.text('No memories yet'), findsNothing);
      // 原因要带上（用户/支持人员据此区分「没配」与「请求坏了」）。
      expect(find.textContaining('404'), findsOneWidget);
    });

    testWidgets('真的没有记忆 ⇒ 才画「暂无记忆」', (WidgetTester tester) async {
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          overrides: [
            prefrontalClientProvider.overrideWithValue(_EmptyClient()),
          ],
          child: app(),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('No memories yet'), findsOneWidget);
      expect(find.text('Cannot reach the memory store'), findsNothing);
    });
  });

  /// ⚠️ **删除入口**（2026-11-23 补上）——
  ///
  /// 桌面端早就有删除按钮（`MemoryPage.tsx`）⇒ ⇒ **手机上以前没有** ⇒ ⇒
  /// 用户只能看着一条记忆**删不掉**⇒ ⇒ 「界面没有的功能＝没有那件事」
  /// （失败长得像成功）。
  ///
  /// ⇒ ⇒ 这一格钉三件事：按钮**在**、**不可逆所以先确认**、确认后**真的
  /// 打了 DELETE**（不是只画个按钮）。
  group('删除入口（桌面上早就有，手机上补上）', () {
    Widget app() => MaterialApp(builder: astryxRootBuilder,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ],
      supportedLocales: const [Locale('en')],
      locale: const Locale('en'),
      home: const MemoryScreen(),
    );

    testWidgets('每条记忆有删除按钮 ⇒ 先确认 ⇒ 确认后真的打 DELETE', (
      WidgetTester tester,
    ) async {
      final client = _OneMemoryClient();
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          overrides: [prefrontalClientProvider.overrideWithValue(client)],
          child: app(),
        ),
      );
      await tester.pumpAndSettle();

      // 那一行在场。
      expect(find.text('my name is Test Zero'), findsOneWidget);
      // 删除按钮在场。
      expect(find.byIcon(Icons.delete_outline), findsOneWidget);

      // 点它 ⇒ **先问**（不可逆）。
      await tester.tap(find.byIcon(Icons.delete_outline));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);

      // 取消 ⇒ 不删。
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(
        client.deletedIds,
        isEmpty,
        reason: '取消 ⇒ 一条都不许删（删除是不可逆副作用）',
      );

      // 再点 ⇒ 确认 ⇒ **真的打 DELETE**。
      await tester.tap(find.byIcon(Icons.delete_outline));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Confirm Delete'));
      await tester.pumpAndSettle();
      expect(
        client.deletedIds,
        ['mem-1'],
        reason: '确认后必须真的调 DELETE（不是只画个按钮）',
      );
    });
  });
}

/// 库里有**一条**记忆（且记下被删过哪些 id）。
class _OneMemoryClient extends PrefrontalClient {
  _OneMemoryClient() : super(baseUrl: 'http://127.0.0.1:1');

  /// 被删过的 id（判据读它 ⇒ ⇒ 「真的打了 DELETE」这一格才量得到）。
  final List<String> deletedIds = <String>[];

  @override
  Future<List<MemoryResponse>> listMemories({
    String? tenantId,
    String? dimension,
    int limit = 200,
  }) async => <MemoryResponse>[
    MemoryResponse(
      id: 'mem-1',
      uri: 'memory://user/gone',
      content: 'my name is Test Zero',
      dimension: 'User',
      createdAt: DateTime(2026, 11, 23),
    ),
  ];

  @override
  Future<int> deleteMemory(String id) async {
    deletedIds.add(id);
    return 0;
  }
}

/// 记忆面**没挂**（手机上就是这个）—— 打一下就抛。
class _ThrowingClient extends PrefrontalClient {
  _ThrowingClient() : super(baseUrl: 'http://127.0.0.1:1');

  /// ⚠️ **列表走的是这一条**（2026-11-17 修）—— 以前记忆页打的是
  /// `searchMemory('')`（空查询的搜索）⇒ ⇒ 空查询没有词 ⇒ ⇒ 得分低于
  /// 服务端的 `min_score` ⇒ ⇒ **整条被滤掉** ⇒ ⇒ 明明有记忆，页面却是空的
  /// ⇒ ⇒ **失败长得像成功**。
  ///
  /// ⇒ ⇒ 列表走 `GET /api/memory` ⇒ ⇒ 这一格也必须跟着改（不然判据还在
  /// 钉**已经不走的那条路**）。
  @override
  Future<List<MemoryResponse>> listMemories({
    String? tenantId,
    String? dimension,
    int limit = 200,
  }) async {
    throw StateError('GET /hippocampus/api/memory → 404');
  }

  @override
  Future<List<MemoryResponse>> searchMemory(
    String query, {
    int limit = 20,
    double minScore = 0.0,
    String? tenantId,
  }) async {
    throw StateError('POST /hippocampus/api/search → 404');
  }
}

/// 海马体在、但库是空的。
class _EmptyClient extends PrefrontalClient {
  _EmptyClient() : super(baseUrl: 'http://127.0.0.1:1');

  @override
  Future<List<MemoryResponse>> listMemories({
    String? tenantId,
    String? dimension,
    int limit = 200,
  }) async => const <MemoryResponse>[];

  @override
  Future<List<MemoryResponse>> searchMemory(
    String query, {
    int limit = 20,
    double minScore = 0.0,
    String? tenantId,
  }) async => const <MemoryResponse>[];
}
