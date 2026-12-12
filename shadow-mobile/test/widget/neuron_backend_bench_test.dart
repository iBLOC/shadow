import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/models/neuron_backend_bench.dart';

/// 「**加速后端 ＋ 实测选优**」那张卡的行为级见证（2026-12-10）。
///
/// ⚠️ **它只转述，不计算** —— 腿清单、读数、选优结论**全部**来自端脑那一面
///    ⇒ ⇒ 这一格钉的是「**说真话**」：两半摊开、没编的不摆出来、读不到
///    不许画成「没有」、跑完显示服务端原话。

Map<String, dynamic> _family({
  required String id,
  required String hostState,
  required String legState,
  String engine = '',
  String device = '',
  required String note,
  bool matched = false,
}) {
  return {
    'pattern': id,
    'host': {'state': hostState, 'evidence': '$id 探针查过的地方'},
    'leg': legState == 'compiled'
        ? {'state': 'compiled', 'engine': engine, 'device': device, 'mnn_tier': null}
        : {'state': 'not_compiled', 'reason': '这个产物没编 $id 那条腿'},
    'matched': matched,
    'note': note,
  };
}

Map<String, dynamic> _matchJson(List<Map<String, dynamic>> families) =>
    {'object': 'accel_match', 'patterns': families, 'matched': <String>[]};

class _FakeAccelClient extends TelencephalonClient {
  _FakeAccelClient() : super(baseUrl: 'http://127.0.0.1:1');

  Map<String, dynamic>? match;
  Map<String, dynamic>? bench;
  Map<String, dynamic>? runResult;
  Object? throwOnMatch;
  List<NeuronCatalogEntry> catalog = const [];
  final List<Map<String, String>> runCalls = <Map<String, String>>[];

  @override
  Future<dynamic> accelMatchJson() async {
    if (throwOnMatch != null) throw throwOnMatch!;
    return match ?? const <String, dynamic>{};
  }

  @override
  Future<dynamic> accelBenchJson([String? model]) async =>
      bench ?? const <String, dynamic>{};

  @override
  Future<Map<String, dynamic>> accelBenchRunJson({
    required String model,
    required String engine,
    String? device,
    int? warmup,
    int? repeats,
  }) async {
    runCalls.add(<String, String>{
      'model': model,
      'engine': engine,
      'device': device ?? '',
    });
    return runResult ?? const <String, dynamic>{};
  }

  @override
  Future<List<NeuronCatalogEntry>> neuronCatalog() async => catalog;
}

Future<void> _pump(WidgetTester tester, _FakeAccelClient fake) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [telencephalonClientProvider.overrideWithValue(fake)],
      child: MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        // ⚠️ 断言钉的是**中文文案** ⇒ 不固定 locale 会拿到测试环境的 en。
        locale: const Locale('zh'),
        home: const Scaffold(body: NeuronBackendBenchSheet()),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

NeuronCatalogEntry _llm({String id = 'llm/qwen2.5-0.5b'}) => NeuronCatalogEntry(
  id: id,
  engine: 'llm',
  available: true,
  sizeBytes: 1024,
  fileCount: 2,
  defaultRepo: 'modelscope:owner/repo',
  engineImpl: 'candle',
);

void main() {
  testWidgets('机器侧与产物侧**两半分两行**', (tester) async {
    final fake = _FakeAccelClient()
      ..match = _matchJson([
        _family(
          id: 'cuda',
          hostState: 'present',
          legState: 'compiled',
          engine: 'candle',
          device: 'cuda',
          note: '机器在 ＋ 这个产物有腿',
          matched: true,
        ),
        _family(
          id: 'mtp',
          hostState: 'absent',
          legState: 'not_compiled',
          note: '机器侧没找到',
        ),
      ]);
    await _pump(tester, fake);

    expect(find.text('机器侧: present'), findsOneWidget);
    expect(find.text('产物侧: compiled'), findsOneWidget);
    expect(find.text('机器侧: absent'), findsOneWidget);
    expect(find.text('产物侧: not_compiled'), findsOneWidget);
    expect(find.text('机器在 ＋ 这个产物有腿'), findsOneWidget,
        reason: '服务端给这一族写的那句话要照实转述');
    expect(find.text('匹配上了'), findsOneWidget);
    expect(find.text('没匹配上'), findsOneWidget);
  });

  testWidgets('产物里没编的腿**不摆出来**', (tester) async {
    final fake = _FakeAccelClient()
      ..match = _matchJson([
        _family(
          id: 'cuda',
          hostState: 'present',
          legState: 'not_compiled',
          note: '机器在，但这个产物没编',
        ),
      ]);
    await _pump(tester, fake);

    expect(find.text('这个产物里没有可跑的加速腿'), findsOneWidget);
    expect(find.text('跑这一格'), findsNothing,
        reason: '没编的腿点了也跑不起来 ⇒ ⇒ 不许摆出来');
  });

  testWidgets('跑一格 ⇒ 端脑收到**那一枚模型 ＋ 那条腿**', (tester) async {
    final fake = _FakeAccelClient()
      ..match = _matchJson([
        _family(
          id: 'cuda',
          hostState: 'present',
          legState: 'compiled',
          engine: 'candle',
          device: 'cpu',
          note: '机器在 ＋ 这个产物有腿',
          matched: true,
        ),
      ])
      ..catalog = [_llm()];
    await _pump(tester, fake);

    // ⚠️ **钉的是那个 chip**（族卡里那行腿说明长得**一模一样** ⇒ ⇒ 只钉
    // 「文本」会数到两处 ⇒ ⇒ 那是尺子的问题，不是被测物的问题）。
    expect(find.widgetWithText(ChoiceChip, 'qwen2.5-0.5b'), findsOneWidget);
    expect(find.widgetWithText(ChoiceChip, 'candle · cpu'), findsOneWidget);

    await tester.tap(find.text('跑这一格'));
    await tester.pumpAndSettle();

    expect(fake.runCalls.length, 1);
    expect(fake.runCalls.first['model'], 'qwen2.5-0.5b');
    expect(fake.runCalls.first['engine'], 'candle');
    expect(fake.runCalls.first['device'], 'cpu');
  });

  testWidgets('读不到 ⇒ **说真话 ＋ 给重试**', (tester) async {
    final fake = _FakeAccelClient()..throwOnMatch = StateError('连不上');
    await _pump(tester, fake);

    expect(find.textContaining('读不到加速清单：'), findsOneWidget,
        reason: '「读不到」≠「这台机器没有加速工具');
    expect(find.text('重试'), findsOneWidget);
  });

  testWidgets('跑完 ⇒ 显示**服务端的话**', (tester) async {
    final fake = _FakeAccelClient()
      ..match = _matchJson([
        _family(
          id: 'cuda',
          hostState: 'present',
          legState: 'compiled',
          engine: 'candle',
          device: 'cpu',
          note: '机器在 ＋ 这个产物有腿',
          matched: true,
        ),
      ])
      ..catalog = [_llm()]
      ..runResult = {
        'object': 'accel_bench_cell',
        'cell': {
          'model_id': 'qwen2.5-0.5b',
          'engine': 'candle',
          'device': 'cpu',
          'outcome': {'status': 'measured', 'tok_per_s': 12.1, 'ttft_ms': 42.0, 'load_s': 2.6},
          'describe': '实测 12.1 tok/s',
        },
        'saved': 'ok',
      };
    await _pump(tester, fake);

    await tester.tap(find.text('跑这一格'));
    await tester.pumpAndSettle();

    expect(find.textContaining('实测 12.1 tok/s'), findsOneWidget,
        reason: '服务端写的那句要照实转述');
    expect(find.textContaining('读数已落盘'), findsOneWidget);
  });
}
