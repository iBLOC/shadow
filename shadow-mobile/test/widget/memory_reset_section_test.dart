import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/memory_generation_provider.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/screens/memory_screen.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/settings/memory_reset_section.dart';

/// **完全重置所有记忆**那一格 —— 那个「核按钮」。
///
/// ⚠️ 这一格的危险是**误触就全清空** ⇒ ⇒ 判据钉四件事：
///   ① 没打口令 ⇒ ⇒ 按钮不许亮、端脑一次都没被叫；
///   ② 打对了 ⇒ ⇒ 端脑收到**逐字**那一句（客户端不许自己改写）；
///   ③ 有没删掉的 ⇒ ⇒ 必须**照实说**（不许显示成「已清空」）；
///   ④ 清空成功 ⇒ ⇒ 界面上的记忆读数**跟着盘上走**（不许停留在重置前）。
void main() {
  late _FakeClient client;

  Widget harness({PrefrontalClient? prefrontal, bool withProbe = false}) =>
      ProviderScope(
        overrides: [
          telencephalonClientProvider.overrideWithValue(client),
          if (prefrontal != null) prefrontalClientProvider.overrideWithValue(prefrontal),
        ],
        child: MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            ...GlobalMaterialLocalizations.delegates,
          ],
          supportedLocales: const [Locale('zh'), Locale('en')],
          locale: const Locale('zh'),
          home: Scaffold(
            body: SingleChildScrollView(
              child: Column(
                children: <Widget>[
                  const MemoryResetSection(),
                  // 「记忆页挂在那儿」的替身 —— 它看的就是记忆页看的那份列表。
                  if (withProbe) const _MemoryCountProbe(),
                ],
              ),
            ),
          ),
        ),
      );

  setUp(() {
    client = _FakeClient();
  });

  AppLocalizations l10nOf(WidgetTester tester) => AppLocalizations.of(
        tester.element(find.byType(MemoryResetSection)),
      )!;

  testWidgets('没打口令 ⇒ 按钮不许亮，端脑一次都没被叫', (tester) async {
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    expect(
      tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
      isNull,
      reason: '没打对口令 ⇒ ⇒ 按钮不许亮',
    );

    // ⚠️ 「差不多」的口令也不算（少一个字）。
    await tester.enterText(find.byType(TextField), '重置');
    await tester.pumpAndSettle();
    expect(tester.widget<FilledButton>(find.byType(FilledButton)).onPressed, isNull);
    expect(client.resets, isEmpty);
  });

  testWidgets('打了「完全重置」⇒ 端脑收到**逐字**那一句', (tester) async {
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), resetConfirmPhraseZh);
    await tester.pumpAndSettle();
    expect(
      tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
      isNotNull,
    );

    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    expect(client.resets.length, 1);
    expect(client.resets.single, resetConfirmPhraseZh);
  });

  testWidgets('英文那句（RESET ALL）也能触发 ⇒ 英文界面下不用打中文', (tester) async {
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), resetConfirmPhraseEn);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    expect(client.resets.single, resetConfirmPhraseEn);
  });

  testWidgets('有没删掉的 ⇒ 必须说「还有没删掉」，不许说成已清空', (tester) async {
    client.outcome = {
      'tenant': 'persona-x',
      'deleted_memories': 12,
      'failed_memories': 3,
      'deleted_triples': 0,
      'failed_triples': 0,
      'deleted_graph_nodes': 0,
      'failed_graph_nodes': 0,
      'capped': false,
    };
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), resetConfirmPhraseZh);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    final l10n = l10nOf(tester);
    expect(find.text(l10n.memoryResetPartial(12, 0, 0, 3)), findsOneWidget);
    expect(find.text(l10n.memoryResetResult(12, 0, 0)), findsNothing);
  });

  testWidgets('端脑报错 ⇒ 如实说清不掉', (tester) async {
    client.error = StateError('401 missing or invalid admin token');
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), resetConfirmPhraseZh);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    final l10n = l10nOf(tester);
    expect(
      find.textContaining(l10n.memoryResetFailed('')),
      findsOneWidget,
    );
    expect(find.text(l10n.memoryResetEmpty), findsNothing);
    // ⚠️ **没清成 ⇒ 不许说「记忆被整体改过」**——图谱那些面靠这个信号重取，
    //   一发失败的重置就去惊动它们，等于拿「什么都没发生」冒充「盘上变了」。
    final container = ProviderScope.containerOf(
      tester.element(find.byType(MemoryResetSection)),
    );
    expect(container.read(memoryGenerationProvider), 0);
  });

  /// 重置之前盘上那一行（夹具抄 `GET /api/memory` 的真回包）。
  const oneRowOnDisk =
      '[{"id":"m1","uri":"memory://user/name","content":"一条还在的记忆",'
      '"dimension":"User","created_at":"2026-12-05T00:00:00Z"}]';

  testWidgets('重置成功 ⇒ 挂着的记忆列表跟着盘上走（不许停留在重置前的旧读数）', (
    tester,
  ) async {
    // ⚠️ **夹具＝真客户端 ＋ 记账的假 http**（不是重写 listMemories 的替身）——
    //   要证的是「重置之后**真的又发了一发列表请求**」；替身会把这一发藏掉。
    final http_ = _FakeHttp();
    final prefrontal = PrefrontalClient(
      baseUrl: 'http://127.0.0.1:60080',
      client: http_,
    );
    await tester.pumpWidget(harness(prefrontal: prefrontal, withProbe: true));
    await tester.pumpAndSettle();

    final container = ProviderScope.containerOf(
      tester.element(find.byType(MemoryResetSection)),
    );
    int listCalls() => http_.urls
        .where((u) => u.contains('/hippocampus/api/memory'))
        .length;

    // 重置之前：记忆页读过，列表里有一行。
    http_.responseBody = oneRowOnDisk;
    await container.read(memoryNotifierProvider.notifier).loadMemories();
    await tester.pump();
    expect(find.text('rows=1'), findsOneWidget);
    final before = listCalls();

    // 盘上清空了（之后每一发列表都回空）⇒ 打口令、按下去。
    http_.responseBody = '[]';
    await tester.enterText(find.byType(TextField), resetConfirmPhraseZh);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    expect(
      listCalls(),
      before + 1,
      reason: '重置成功之后必须重新列一次（读数以盘上为准）',
    );
    expect(
      find.text('rows=0'),
      findsOneWidget,
      reason: '挂着的列表不许停留在重置前的旧读数',
    );
  });

  testWidgets('重置成功 ⇒ 「记忆被整体改过」的世代号 +1（图谱那些面靠它重取）', (
    tester,
  ) async {
    // ⚠️ **生产侧**——监听侧的判据在 memory_center_test 里（世代变了 ⇒ 图重取）；
    //   这一条钉的是另一半：重置成功 ⇒ ⇒ 世代号必须真的 +1。
    //   少这一步，图谱永远挂着重置前的旧图（2026-12-05 真机那一格）。
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    final container = ProviderScope.containerOf(
      tester.element(find.byType(MemoryResetSection)),
    );
    final before = container.read(memoryGenerationProvider);

    await tester.enterText(find.byType(TextField), resetConfirmPhraseZh);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    expect(client.resets, hasLength(1), reason: '前提：重置真的发出去了');
    expect(
      container.read(memoryGenerationProvider),
      before + 1,
      reason: '重置成功 ⇒ 世代号必须 +1',
    );
  });

  testWidgets('重置成功时没人在看列表 ⇒ 下一次读到的也是新读数', (tester) async {
    final http_ = _FakeHttp();
    final prefrontal = PrefrontalClient(
      baseUrl: 'http://127.0.0.1:60080',
      client: http_,
    );
    await tester.pumpWidget(harness(prefrontal: prefrontal));
    await tester.pumpAndSettle();

    final container = ProviderScope.containerOf(
      tester.element(find.byType(MemoryResetSection)),
    );
    int listCalls() => http_.urls
        .where((u) => u.contains('/hippocampus/api/memory'))
        .length;

    // 重置之前：记忆页读过一次（那一行留在常驻的 provider 里）。
    http_.responseBody = oneRowOnDisk;
    container.read(memoryNotifierProvider);
    await tester.pump();
    expect(container.read(memoryNotifierProvider).memories, hasLength(1));
    final before = listCalls();

    http_.responseBody = '[]';
    await tester.enterText(find.byType(TextField), resetConfirmPhraseZh);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    // ⚠️ 这里的 `read` ＝「用户回到记忆页」那一下 —— 不作废的话，读到的
    //   还是重置前那个 provider（零请求、旧行原样在）。⚠️ **承重的是「多发
    //   了一发列表请求」那一条**——重建后的 provider 起始态本来就是空，
    //   只看「列表是空的」会把「没重取」也放过。
    container.read(memoryNotifierProvider);
    await tester.pump();
    expect(listCalls(), before + 1, reason: '回到记忆页必须重新列一次');
    expect(
      container.read(memoryNotifierProvider).isLoading,
      isFalse,
      reason: '那一发要跑完（不许把「正在读」当成读数）',
    );
  });
}

/// 「记忆页」的替身 —— 看的就是记忆页看的那份列表，屏上写行数。
class _MemoryCountProbe extends ConsumerWidget {
  const _MemoryCountProbe();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final rows = ref.watch(memoryNotifierProvider).memories.length;
    return Text('rows=$rows');
  }
}

/// 记下真客户端打出去的每一发（方法 / URL）—— 列表有没有被重取，看它。
class _FakeHttp extends http.BaseClient {
  final List<String> urls = [];
  String responseBody = '[]';

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    urls.add(request.url.toString());
    return http.StreamedResponse(
      Stream<List<int>>.value(utf8.encode(responseBody)),
      200,
      headers: const {'content-type': 'application/json'},
    );
  }
}

/// 只实现这一格用到的那一条 —— 其余一律不碰网络。
class _FakeClient extends TelencephalonClient {
  _FakeClient() : super(baseUrl: 'http://127.0.0.1:1');

  final List<String> resets = [];
  Object? error;
  Map<String, dynamic> outcome = const {
    'tenant': 'persona-x',
    'deleted_memories': 7,
    'failed_memories': 0,
    'deleted_triples': 0,
    'failed_triples': 0,
    'deleted_graph_nodes': 0,
    'failed_graph_nodes': 0,
    'capped': false,
  };

  @override
  Future<Map<String, dynamic>> resetAllMemories(String confirm) async {
    final err = error;
    if (err != null) throw err;
    resets.add(confirm);
    return outcome;
  }
}
