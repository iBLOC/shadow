import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/encephalon_provider.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';
import 'package:shadow_mobile/widgets/models/neuron_download_sheet.dart';

/// 「推理测试」那一格的行为级见证（2026-12-04 用户逐字：「增加一个推理
/// 测试的功能」）。
///
/// 下载完成 ≠ 模型能用（权重损坏／这个 build 没编那一族引擎）⇒ 对一枚
/// 已下载的本地模型发一次最小真推理，**四态照实**：测试中／✅ 通过
/// （耗时＋细节）／❌ 失败（**neuron 原话**照贴）／成功且原本未注册 ⇒
/// 「已顺带注册」。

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

class _FakeTestClient extends EncephalonClient {
  _FakeTestClient() : super(baseUrl: 'http://127.0.0.1:1');

  List<NeuronCatalogEntry> catalog = const [];
  final List<String> testCalls = <String>[];
  NeuronModelTestOutcome? outcome;
  Object? throwOnTest;

  @override
  Future<List<NeuronCatalogEntry>> neuronCatalog() async => catalog;

  @override
  Future<List<NeuronSupportedEntry>> neuronSupported() async =>
      const <NeuronSupportedEntry>[];

  @override
  Future<List<NeuronPullJob>> neuronPullJobs() async => const [];

  @override
  Future<NeuronModelTestOutcome> neuronTestModel({
    required String capability,
    required String modelId,
  }) async {
    if (throwOnTest != null) throw throwOnTest!;
    testCalls.add('$capability/$modelId');
    return outcome ??
        const NeuronModelTestOutcome(ok: true, capability: 'asr', modelId: 'x');
  }
}

Future<void> _pumpSheet(WidgetTester tester, _FakeTestClient fake) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [encephalonClientProvider.overrideWithValue(fake)],
      child: MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        // ⚠️ 断言钉的是**中文文案** ⇒ 不固定 locale 会拿到测试环境的
        // en（那是尺子没对着被测物，不是产品红）。
        locale: const Locale('zh'),
        home: const Scaffold(body: NeuronDownloadSheet()),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('已下载条目有「推理测试」入口；未下载条目没有', (tester) async {
    final fake = _FakeTestClient()
      ..catalog = [
        _entry(),
        _entry(id: 'asr/other', available: false),
      ];
    await _pumpSheet(tester, fake);

    expect(find.text('推理测试'), findsOneWidget,
        reason: '已下载 ⇒ 绿勾旁要有推理测试入口');
    expect(find.text('下载'), findsOneWidget, reason: '未下载那条只有「下载」');
  });

  testWidgets('点测试 ⇒ 探针用 engine＋裸 id；✅ 弹窗带细节与「已顺带注册」',
      (tester) async {
    final fake = _FakeTestClient()
      ..catalog = [_entry()]
      ..outcome = const NeuronModelTestOutcome(
        ok: true,
        capability: 'asr',
        modelId: 'sensevoice-small',
        latencyMs: 1234,
        registered: true,
        detail: '引擎能加载并跑通前向（静音输入，只证能跑不证识别质量）',
      );
    await _pumpSheet(tester, fake);

    await tester.tap(find.text('推理测试'));
    // ⚠️ SnackBar 有自动关闭计时器 ⇒ pumpAndSettle 永不收敛 ⇒ 有界 pump。
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pump(); // SnackBar「推理测试中…」

    expect(
      fake.testCalls,
      contains('asr/sensevoice-small'),
      reason: '⚠️ 族＝引擎档；id 是去前缀那截（与已注册面同一形状）',
    );
    expect(find.text('测试通过'), findsOneWidget);
    expect(find.textContaining('1234'), findsOneWidget, reason: '耗时要说');
    expect(
      find.textContaining('只证能跑不证识别质量'),
      findsOneWidget,
      reason: '细节照实（静音那格不许说成「识别准」）',
    );
    expect(find.text('已顺带注册这个模型'), findsOneWidget);
  });

  testWidgets('❌ 失败 ⇒ 弹窗贴 neuron 原话（不许包成笼统失败）', (tester) async {
    final fake = _FakeTestClient()
      ..catalog = [_entry()]
      ..outcome = const NeuronModelTestOutcome(
        ok: false,
        capability: 'asr',
        modelId: 'sensevoice-small',
        error:
            'HTTP 404 Not Found：{"error":{"type":"no_engine_for_model"}}',
      );
    await _pumpSheet(tester, fake);

    await tester.tap(find.text('推理测试'));
    // ⚠️ SnackBar 有自动关闭计时器 ⇒ pumpAndSettle 永不收敛 ⇒ 有界 pump。
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pump();

    expect(find.text('测试未通过'), findsOneWidget);
    expect(
      find.textContaining('no_engine_for_model'),
      findsOneWidget,
      reason: '失败原话必须到界面（用户拿得到失败的真相）',
    );
  });

  testWidgets('客户端层抛错（网络不通）⇒ 弹窗照贴原话', (tester) async {
    final fake = _FakeTestClient()
      ..catalog = [_entry()]
      ..throwOnTest = Exception('client refused');
    await _pumpSheet(tester, fake);

    await tester.tap(find.text('推理测试'));
    // ⚠️ SnackBar 有自动关闭计时器 ⇒ pumpAndSettle 永不收敛 ⇒ 有界 pump。
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pump();

    expect(find.text('测试未通过'), findsOneWidget);
    expect(find.textContaining('client refused'), findsOneWidget);
  });
}
