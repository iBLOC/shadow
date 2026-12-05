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

/// **分格清理**那一格（2026-12-05 用户逐字：「分为多个清理按钮 有一个全部
/// 清理 点击弹窗 输入确认完全删除后点击确定执行删除」）。
///
/// ⚠️ 判据钉五件事：
///   ① **没打对口令 ⇒ 按钮不许亮、一次都没发**（记忆格认「完全重置」对；
///     人脸/声纹/文件/全部清理认「完全删除」对——两对不许混）；
///   ② **发出去的就是用户打的那句原话**（客户端不许兜底、不许改写）；
///   ③ **有没删掉的 ⇒ 照实说**（不许显示成已清空）；
///   ④ 清了记忆格 ⇒ **挂着的列表读数作废＋世代号 +1**（图谱那些面靠它重取）；
///   ⑤ **全部清理 ＝ 串着调四格**（人脸→声纹→文件→记忆），不是另一条魔法路径。
void main() {
  late _FakeClient client;

  Widget harness({bool withProbe = false, PrefrontalClient? prefrontal}) {
    final pf = prefrontal ??
        (PrefrontalClient(baseUrl: 'http://127.0.0.1:60080', client: _NoHttp())
          ..setTenantId('persona-x'));
    return ProviderScope(
      overrides: [
        telencephalonClientProvider.overrideWithValue(client),
        prefrontalClientProvider.overrideWithValue(pf),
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
  }

  setUp(() {
    client = _FakeClient();
  });

  AppLocalizations l10nOf(WidgetTester tester) => AppLocalizations.of(
        tester.element(find.byType(MemoryResetSection)),
      )!;

  /// 打开第 [index] 行的弹窗（行序＝记忆/人脸/声纹/文件/全部清理）。
  Future<void> openDialog(WidgetTester tester, int index) async {
    await tester.tap(find.byType(FilledButton).at(index));
    await tester.pumpAndSettle();
  }

  testWidgets('没打对口令 ⇒ 确定钮不许亮，一次都没发', (tester) async {
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    // 五行都渲染了。
    expect(find.byType(TextField), findsNothing);
    await openDialog(tester, 1); // 人脸那一格。

    // 「差不多」的口令也不算：老口令（完全重置）在 wipe 格**不许**开闸。
    await tester.enterText(find.byType(TextField), '完全重置');
    await tester.pumpAndSettle();
    final confirm = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, '确定删除'),
    );
    expect(confirm.onPressed, isNull, reason: 'wipe 格只认「完全删除」对');
    expect(client.wipes, isEmpty);
  });

  testWidgets('人脸格打了「完全删除」⇒ 端脑收到租户＋**逐字**那句', (tester) async {
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await openDialog(tester, 1);
    await tester.enterText(find.byType(TextField), wipeConfirmPhraseZh);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, '确定删除'));
    await tester.pumpAndSettle();

    expect(client.wipes, hasLength(1));
    expect(client.wipes.single.$1, 'persona-x', reason: '租户一并上送');
    expect(client.wipes.single.$2, wipeConfirmPhraseZh, reason: '原话上送');
    expect(client.resets, isEmpty, reason: '人脸格不许碰记忆重置');
  });

  testWidgets('记忆格认「完全重置」对 ⇒ 发的是那句原话；失败照实说', (tester) async {
    client.resetOutcome = {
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

    await openDialog(tester, 0);
    await tester.enterText(find.byType(TextField), resetConfirmPhraseZh);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, '确定删除'));
    await tester.pumpAndSettle();

    expect(client.resets.single.$2, resetConfirmPhraseZh);
    final l10n = l10nOf(tester);
    expect(find.text(l10n.memoryResetPartial(12, 0, 0, 3)), findsOneWidget);
    expect(find.text(l10n.memoryWipeResult(0)), findsNothing);
  });

  testWidgets('清了记忆格 ⇒ 挂着的列表跟着盘上走＋世代号 +1', (tester) async {
    final http_ = _FakeHttp();
    final prefrontal = PrefrontalClient(
      baseUrl: 'http://127.0.0.1:60080',
      client: http_,
    )..setTenantId('persona-x');
    await tester.pumpWidget(harness(withProbe: true, prefrontal: prefrontal));
    await tester.pumpAndSettle();

    final container = ProviderScope.containerOf(
      tester.element(find.byType(MemoryResetSection)),
    );
    // 重置之前：记忆页读过，列表里有一行。
    http_.responseBody =
        '[{"id":"m1","uri":"memory://user/n","content":"一行","dimension":"User",'
        '"created_at":"2026-12-05T00:00:00Z"}]';
    await container.read(memoryNotifierProvider.notifier).loadMemories();
    await tester.pump();
    expect(find.text('rows=1'), findsOneWidget);
    int listCalls() => http_.urls
        .where((u) => u.contains('/hippocampus/api/memory'))
        .length;
    final before = listCalls();
    final generationBefore = container.read(memoryGenerationProvider);

    // 盘上清空 ⇒ 打口令、确定。
    http_.responseBody = '[]';
    await openDialog(tester, 0);
    await tester.enterText(find.byType(TextField), resetConfirmPhraseZh);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, '确定删除'));
    await tester.pumpAndSettle();

    expect(listCalls(), before + 1, reason: '挂着的列表必须重取');
    expect(find.text('rows=0'), findsOneWidget);
    expect(
      container.read(memoryGenerationProvider),
      generationBefore + 1,
      reason: '图谱那些面靠世代号重取',
    );
  });

  testWidgets('「全部清理」＝ 串着调四格（不是另一条魔法路径）', (tester) async {
    await tester.pumpWidget(harness());
    await tester.pumpAndSettle();

    await openDialog(tester, 4);
    await tester.enterText(find.byType(TextField), wipeConfirmPhraseZh);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, '确定删除'));
    await tester.pumpAndSettle();

    expect(client.wipes, hasLength(3), reason: '人脸／声纹／文件三格');
    expect(
      client.wipes.map((w) => w.$3).toList(),
      ['/hippocampus/api/graph/visual/faces/wipe',
       '/hippocampus/api/graph/visual/voiceprints/wipe',
       '/hippocampus/api/documents/wipe'],
      reason: '顺序＝人脸 → 声纹 → 文件',
    );
    expect(client.resets, hasLength(1), reason: '最后是记忆与图谱');
    expect(client.resets.single.$2, wipeConfirmPhraseZh);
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

/// 记下真客户端打出去的每一发。
class _FakeClient extends TelencephalonClient {
  _FakeClient() : super(baseUrl: 'http://127.0.0.1:1');

  final List<(String, String)> resets = [];
  final List<(String, String, String)> wipes = [];
  Object? error;
  Map<String, dynamic> resetOutcome = const {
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
    resets.add(('persona-x', confirm));
    return resetOutcome;
  }

  @override
  Future<Map<String, dynamic>> wipeFaces(String tenantId, String confirm) async {
    wipes.add((tenantId, confirm, '/hippocampus/api/graph/visual/faces/wipe'));
    return {'tenant': tenantId, 'wiped': 2};
  }

  @override
  Future<Map<String, dynamic>> wipeVoiceprints(String tenantId, String confirm) async {
    wipes.add((tenantId, confirm, '/hippocampus/api/graph/visual/voiceprints/wipe'));
    return {'tenant': tenantId, 'wiped': 1};
  }

  @override
  Future<Map<String, dynamic>> wipeDocuments(String tenantId, String confirm) async {
    wipes.add((tenantId, confirm, '/hippocampus/api/documents/wipe'));
    return {'tenant': tenantId, 'wiped': 4};
  }
}

/// 记账的假 http —— 量「列表有没有被重取」。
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

/// 什么都不发的 http —— 租户面这一格不该发任何请求。
class _NoHttp extends http.BaseClient {
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    throw StateError('no http in this test: ${request.url}');
  }
}
