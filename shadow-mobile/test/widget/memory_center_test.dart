import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/memory_generation_provider.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/screens/memory_center_screen.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/brain/ontology_graph_view.dart';

import 'test_helper.dart';

void main() {
  testSetup();

  /// ⚠️ **本体记忆那一格**（2026-11-23）—— 「记忆管理」并进底 tab「记忆」的
  /// **第三格** ⇒ ⇒ 那一格 = **图 ＋ 记忆条目** ⇒ ⇒ 「记忆」只有一个入口。
  group('第三格＝本体记忆（图 ＋ 记忆条目）', () {
    Widget app() => MaterialApp(
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ],
      supportedLocales: const [Locale('en')],
      locale: const Locale('en'),
      home: const MemoryCenterScreen(),
    );

    testWidgets('三个 tab 的顺序＝资料库／任务经验／本体记忆（本体那一格在**第三**）', (
      WidgetTester tester,
    ) async {
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          overrides: [
            telencephalonClientProvider.overrideWithValue(_GraphClient()),
            prefrontalClientProvider.overrideWithValue(_OneRowClient()),
          ],
          child: app(),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      final library = find.text('Library').first;
      final experience = find.text('Task Experience');
      final ontology = find.text('Ontology Memory');
      expect(library, findsOneWidget);
      expect(experience, findsOneWidget);
      expect(
        ontology,
        findsOneWidget,
        reason: '本体那一格必须在（2026-11-23 的口径）',
      );
      // 三个 chip 排在一行 ⇒ ⇒ x 递增 ⇒ ⇒ **本体**在最右（= 第三）。
      final double xLibrary = tester.getTopLeft(library).dx;
      final double xExperience = tester.getTopLeft(experience).dx;
      final double xOntology = tester.getTopLeft(ontology).dx;
      expect(
        xLibrary < xExperience && xExperience < xOntology,
        isTrue,
        reason: '顺序必须是 资料库 → 任务经验 → **本体记忆**（本体那一格在第三）',
      );
    });

    testWidgets('删掉最后一条之后 ⇒ 空态说「还没有」，**不许**说成「读不到」', (
      WidgetTester tester,
    ) async {
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          overrides: [
            telencephalonClientProvider.overrideWithValue(_GraphClient()),
            prefrontalClientProvider.overrideWithValue(_EmptyRowsClient()),
          ],
          child: app(),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      await tester.tap(find.text('Ontology Memory'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      // ⚠️ **面板在图的下面** ⇒ ⇒ 而 ListView 只建视口内的子项 ⇒ ⇒
      // 判据必须**先滚到它**（否则会把"屏外"读成"没有"）。
      await tester.scrollUntilVisible(
        find.text('Memory rows'),
        260,
        maxScrolls: 40,
      );

      // ⚠️ **「读不到」与「还没有」是两态**（2026-11-23 真机复验当场逮到：
      // 删掉最后一条记忆之后列表是空的，而界面说的是「没有记忆面（海马体未
      // 启用），或请求失败」⇒ ⇒ 用户以为海马体没启用 ⇒ ⇒ **读不到 ≠ 没有**）。
      expect(
        find.text('No memories yet'),
        findsOneWidget,
        reason: '空列表要说「还没有」（不是「读不到」）',
      );
      expect(
        find.textContaining('Cannot reach the memory store'),
        findsNothing,
        reason: '没有错误 ⇒ ⇒ 不许说成「读不到」',
      );
    });

    testWidgets('第三格里同时有**图**与**记忆条目**（合并后的那一格）', (
      WidgetTester tester,
    ) async {
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          overrides: [
            telencephalonClientProvider.overrideWithValue(_GraphClient()),
            prefrontalClientProvider.overrideWithValue(_OneRowClient()),
          ],
          child: app(),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      // 切到第三格。
      await tester.tap(find.text('Ontology Memory'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      // 图 ⇒ graphview 那张面。
      expect(
        find.byType(OntologyGraphView),
        findsOneWidget,
        reason: '本体记忆那一格要有**图**（旧的那张手写放射图只画一圈 ⇒ ⇒ 用户看不到 ⇒ ⇒ 换成 graphview）',
      );
      // 记忆条目 ⇒ 「记忆管理」并进来了。
      // ⚠️ **它在图的下面** ⇒ ⇒ 而 ListView(children:) **只建视口内的子项**
      // ⇒ ⇒ 判据必须**滚下去**才看得见（否则会误判成"没有"）。
      await tester.scrollUntilVisible(
        find.text('my name is Test Zero'),
        260,
        maxScrolls: 40,
      );
      expect(
        find.text('my name is Test Zero'),
        findsOneWidget,
        reason: '「记忆管理」并进这一格（以前只有独立页有）',
      );
    });
    testWidgets('「Copy as JSON」按钮把这一刻的图原样丢进剪贴板', (tester) async {
      // ⚠️ 2026-12-04 用户逐字：「图增加一个复制为json的按钮方便调试」
      // ⇒ ⇒ 剪贴板里必须是**原样**（中心/节点/边/计数，不改名不裁剪）。
      Object? clipboardArgs;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
          if (call.method == 'Clipboard.setData') {
            clipboardArgs = call.arguments;
            return null;
          }
          return null;
        },
      );
      addTearDown(() {
        tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
          SystemChannels.platform,
          null,
        );
      });

      await pumpWidgetForTest(
        tester,
        ProviderScope(
          overrides: [
            telencephalonClientProvider.overrideWithValue(_GraphClient()),
            prefrontalClientProvider.overrideWithValue(_OneRowClient()),
          ],
          child: app(),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      await tester.tap(find.text('Ontology Memory'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      await tester.tap(find.byTooltip('Copy as JSON'));
      await tester.pump();

      expect(clipboardArgs, isNotNull, reason: '按下去 ⇒ 剪贴板得真的收到东西');
      final text = ((clipboardArgs as Map)['text'] as String?) ?? '';
      final decoded = jsonDecode(text) as Map<String, dynamic>;
      expect(decoded['center_source'], 'shadow_self');
      expect(decoded['nodes_total'], 2);
      final nodes = decoded['nodes'] as List;
      expect(
        ((nodes.first as Map)['node_id']) as String,
        'hippocampus:person:Test Zero',
        reason: '图上这一刻的节点就在剪贴板里（原样）',
      );
      expect(
        (((nodes.first as Map)['labels']) as List).single,
        'Person',
        reason: 'labels 真解析（此前全丢成空串，对不了账）',
      );
      expect(
        find.textContaining('Copied'),
        findsOneWidget,
        reason: '复制完要说一声',
      );
    });

    /// ⚠️ **记忆被整体改过 ⇒ 缓存的图必须重取**（2026-12-05 真机：「清空所有
    ///   记忆，本体记忆页面还能看到」）—— 图谱住在这一屏的状态里，还带一道
    ///   「读过了」的闩 ⇒ ⇒ 闩上了就不再读 ⇒ ⇒ 重置完回来的仍是重置前的旧图。
    testWidgets('记忆被整体改过（完全重置）⇒ 本体记忆那一格的图重取，不拿旧图', (
      tester,
    ) async {
      final graph = _CountingGraphClient();
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          overrides: [
            telencephalonClientProvider.overrideWithValue(graph),
            prefrontalClientProvider.overrideWithValue(_EmptyRowsClient()),
          ],
          child: app(),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      await tester.tap(find.text('Ontology Memory'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      expect(graph.calls, 1, reason: '第一次进这一格读一次（懒加载）');

      // 负控：切走再切回**不多读**（闩的行为照旧 —— 重取只认「整体改过」）。
      await tester.tap(find.text('Task Experience'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      await tester.tap(find.text('Ontology Memory'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      expect(graph.calls, 1, reason: '没被整体改过 ⇒ 不许多余读');

      // 完全重置成功 ⇒ 世代号 +1。
      final container = ProviderScope.containerOf(
        tester.element(find.byType(MemoryCenterScreen)),
      );
      container.read(memoryGenerationProvider.notifier).state++;
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      expect(
        graph.calls,
        2,
        reason: '「读过了」那道闩不许把重置前的旧图一直挂着',
      );
    });

    testWidgets('记忆被整体改过（完全重置）⇒ 记忆管理那一格的图也重取', (
      tester,
    ) async {
      final graph = _CountingGraphClient();
      await pumpWidgetForTest(
        tester,
        ProviderScope(
          overrides: [
            telencephalonClientProvider.overrideWithValue(graph),
            prefrontalClientProvider.overrideWithValue(_EmptyRowsClient()),
          ],
          child: app(),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      await tester.tap(find.text('Memory management'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      expect(graph.calls, 1, reason: '进这一格读一次');

      final container = ProviderScope.containerOf(
        tester.element(find.byType(MemoryCenterScreen)),
      );
      container.read(memoryGenerationProvider.notifier).state++;
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      expect(
        graph.calls,
        2,
        reason: '记忆管理那一格缓存的图也要跟着盘上走',
      );
    });
  });
}

/// 会数「读了几次」的图客户端 —— 图的内容照旧（证据面是**次数**）。
class _CountingGraphClient extends _GraphClient {
  int calls = 0;

  @override
  Future<MemoryGraphView> fetchMemoryGraph({
    String? center,
    int limit = 60,
  }) async {
    calls++;
    return super.fetchMemoryGraph(center: center, limit: limit);
  }

  @override
  Future<List<FlowTraceSummary>> fetchRecentFlowTraces({int limit = 50}) async =>
      const <FlowTraceSummary>[];
}

/// 假端脑客户端：图里有两枚节点。
class _GraphClient extends TelencephalonClient {
  _GraphClient() : super(baseUrl: 'http://127.0.0.1:1');

  @override
  Future<MemoryGraphView> fetchMemoryGraph({
    String? center,
    int limit = 60,
  }) async {
    return MemoryGraphView(
      center: const MemoryGraphNode(
        nodeId: 'hippocampus:person:Test Zero',
        labels: ['Person'],
        properties: <String, dynamic>{'name': 'Test Zero'},
      ),
      centerSource: 'shadow_self',
      nodes: const <MemoryGraphNode>[
        MemoryGraphNode(
          nodeId: 'hippocampus:person:Test Zero',
          labels: ['Person'],
          properties: <String, dynamic>{'name': 'Test Zero'},
        ),
        MemoryGraphNode(
          nodeId: 'ontology:entity:user',
          labels: ['OntologyEntity'],
          properties: <String, dynamic>{'name': 'user'},
        ),
      ],
      edges: const <MemoryGraphEdge>[],
      nodesTotal: 2,
      edgesTotal: 0,
    );
  }
}

/// 假前额叶客户端：一条记忆。
class _OneRowClient extends PrefrontalClient {
  _OneRowClient() : super(baseUrl: 'http://127.0.0.1:1');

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
  Future<List<MemoryResponse>> searchMemory(
    String query, {
    int limit = 20,
    double minScore = 0.0,
    String? tenantId,
  }) async => listMemories();
}

/// 假前额叶客户端：一条记忆也没有。
class _EmptyRowsClient extends PrefrontalClient {
  _EmptyRowsClient() : super(baseUrl: 'http://127.0.0.1:1');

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
