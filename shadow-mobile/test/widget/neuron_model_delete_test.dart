import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/models/neuron_download_sheet.dart';

/// 「本地模型删除」的行为级见证（2026-12-03「只有下载没有删除」那一刀）。
///
/// 服务端 neuron `DELETE /v1/models/{engine}/{id}` 是 `remove_dir_all`
/// **真删盘上目录**（桌面端同款端点已在用）⇒ ⇒ 本刀把**移动端入口**
/// 接上：已下载条目有删除 → 确认对话框 → DELETE 用 **engine ＋ 去前缀
/// id** → 刷目录；失败要说真话。

NeuronCatalogEntry _entry({
  String id = 'asr/sensevoice-small',
  String engine = 'asr',
  bool available = true,
}) {
  return NeuronCatalogEntry(
    id: id,
    engine: engine,
    available: available,
    sizeBytes: available ? 12345 : null,
    fileCount: available ? 3 : null,
    defaultRepo: 'modelscope:owner/repo',
    engineImpl: 'candle',
  );
}

/// 假端脑 client —— 目录在手上，DELETE 记调用（盘上真没了 ⇒ 目录翻回
/// 未下载，模拟服务端 remove_dir_all 后重读）。
class _FakeDeleteClient extends TelencephalonClient {
  _FakeDeleteClient() : super(baseUrl: 'http://127.0.0.1:1');

  List<NeuronCatalogEntry> catalog = const [];
  final List<String> deleteCalls = <String>[];
  bool failDelete = false;

  @override
  Future<List<NeuronCatalogEntry>> neuronCatalog() async => catalog;

  @override
  Future<List<NeuronPullJob>> neuronPullJobs() async => const [];

  @override
  Future<void> neuronDeleteModel({
    required String engine,
    required String id,
  }) async {
    if (failDelete) {
      throw TelencephalonException('500: boom', status: 500, body: 'boom');
    }
    deleteCalls.add('$engine/$id');
    catalog = [
      for (final e in catalog)
        if (e.id != '$engine/$id')
          e
        else
          _entry(id: e.id, engine: e.engine, available: false),
    ];
  }
}

Future<void> _pumpSheet(WidgetTester tester, _FakeDeleteClient fake) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [telencephalonClientProvider.overrideWithValue(fake)],
      child: MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        // ⚠️ 断言钉的是**中文文案** ⇒ 不固定 locale 会拿到测试环境的
        // en（"Delete"）⇒ find.text('删除') 找不到 —— 那是尺子没对着
        // 被测物，不是产品红。
        locale: const Locale('zh'),
        home: const Scaffold(body: NeuronDownloadSheet()),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  /// AlertDialog 里那个「删除」（与行上的删除入口同名 ⇒ 用祖先区分）。
  Finder dialogDelete() => find.descendant(
        of: find.byType(AlertDialog),
        matching: find.text('删除'),
      );

  testWidgets('已下载条目有删除入口；未下载条目没有（只有下载）', (tester) async {
    final fake = _FakeDeleteClient()
      ..catalog = [
        _entry(),
        _entry(id: 'asr/other', available: false),
      ];
    await _pumpSheet(tester, fake);

    // 「删除」出现在已下载行（此时无对话框 ⇒ find.text 唯一）。
    expect(find.text('删除'), findsOneWidget,
        reason: '已下载 ⇒ 绿勾旁要有删除入口');
    // 未下载那条只有「下载」。
    expect(find.text('下载'), findsOneWidget);
    expect(fake.deleteCalls, isEmpty);
  });

  testWidgets('点删除 → 取消 ⇒ 不发 DELETE，条目还在', (tester) async {
    final fake = _FakeDeleteClient()..catalog = [_entry()];
    await _pumpSheet(tester, fake);

    await tester.tap(find.text('删除'));
    await tester.pumpAndSettle();
    expect(find.text('删除这个模型？'), findsOneWidget,
        reason: '真删盘上目录 ⇒ 不可逆一格必须问一次');

    // 对话框 actions 第一个 TextButton = 取消。
    await tester.tap(
      find
          .descendant(
            of: find.byType(AlertDialog),
            matching: find.byType(TextButton),
          )
          .first,
    );
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsNothing);
    expect(fake.deleteCalls, isEmpty, reason: '取消 ⇒ 一条 DELETE 都不许发');
    expect(find.text('删除'), findsOneWidget, reason: '条目还在 ⇒ 删除入口还在');
  });

  testWidgets('确认 ⇒ DELETE 用 engine＋去前缀 id，目录刷新绿勾消失', (tester) async {
    final fake = _FakeDeleteClient()..catalog = [_entry()];
    await _pumpSheet(tester, fake);

    await tester.tap(find.text('删除'));
    await tester.pumpAndSettle();
    await tester.tap(dialogDelete());
    await tester.pumpAndSettle();

    expect(fake.deleteCalls, ['asr/sensevoice-small'],
        reason: '⚠️ id 是去前缀那截（带前缀服务端 400），engine 单独走路径');
    // 删完目录刷新：绿勾没了 ⇒ 翻回「下载」按钮。
    expect(find.byIcon(Icons.check_circle), findsNothing);
    expect(find.text('下载'), findsOneWidget);
  });

  testWidgets('删除失败 ⇒ SnackBar 说真话，条目不消失', (tester) async {
    final fake = _FakeDeleteClient()
      ..catalog = [_entry()]
      ..failDelete = true;
    await _pumpSheet(tester, fake);

    await tester.tap(find.text('删除'));
    await tester.pumpAndSettle();
    await tester.tap(dialogDelete());
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(find.textContaining('删除失败'), findsOneWidget,
        reason: '失败不许长得像成功：服务端那行错误要带出来');
    expect(find.byIcon(Icons.check_circle), findsOneWidget,
        reason: '盘上还在 ⇒ 绿勾不许说谎');
    expect(fake.deleteCalls, isEmpty);
  });
}
