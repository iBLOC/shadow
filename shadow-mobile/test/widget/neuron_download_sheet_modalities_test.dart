import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/encephalon_provider.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';
import 'package:shadow_mobile/widgets/models/neuron_download_sheet.dart';

import 'test_helper.dart';

/// **输入模态**（2026-11-24）—— 客户端**真的读** `/v1/models` 那一列。
///
/// ⚠️ 此前 `NeuronCatalogEntry` **没有这一列** ⇒ ⇒ 客户端拿到引擎原词
/// 却按 canonical 词判 ⇒ ⇒ 界面这一格**空着** ⇒ ⇒ 这一条钉的是
/// 「服务端那份 JSON → 目录条目 → 行上那一行字」**整条链**。
///
/// ⚠️ **替身吃的是真 JSON**（不是造好的对象）⇒ ⇒ 解析那一段也在判据里。
class _FakeBrain extends EncephalonClient {
  _FakeBrain() : super(baseUrl: 'http://127.0.0.1:1');

  @override
  Future<List<NeuronCatalogEntry>> neuronCatalog() async =>
      [
        NeuronCatalogEntry.fromJson({
          'id': 'llm/mage-vl',
          'engine': 'llm',
          'engine_impl': 'mistralrs',
          'available': false,
          'source': 'modelscope',
          'capabilities': ['llm'],
          'input_modalities': ['text', 'image'],
          'input_modalities_source': 'upstream',
        }),
        // ⚠️ **负控**：引擎没说 ⇒ ⇒ 模态空 ⇒ ⇒ 界面上**不许**出现词。
        NeuronCatalogEntry.fromJson({
          'id': 'llm/totally-unknown',
          'engine': 'llm',
          'available': false,
          'source': 'modelscope',
          'capabilities': ['llm'],
          'input_modalities': <String>[],
        }),
      ];

  @override
  Future<List<NeuronSupportedEntry>> neuronSupported() async =>
      const <NeuronSupportedEntry>[];

  @override
  Future<List<NeuronPullJob>> neuronPullJobs() async => const [];
}

void main() {
  testSetup();

  Widget app(EncephalonClient client) => ProviderScope(
    overrides: [encephalonClientProvider.overrideWithValue(client)],
    child: MaterialApp(
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ],
      supportedLocales: const [Locale('en')],
      locale: const Locale('en'),
      home: const Scaffold(body: NeuronDownloadSheet()),
    ),
  );

  testWidgets('目录行上看得见「吃什么」（引擎自报那一份）', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(app(_FakeBrain()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(
      find.textContaining('text / image'),
      findsOneWidget,
      reason: '这一行必须说清这条模型吃什么',
    );
    // ⚠️ **负控**：引擎没说那一行**不许**带模态 ⇒ ⇒ 全屏只有 Mage-VL
    // 那一行带（原来这条断言写成了「一个字都不许有」⇒ ⇒ 撞到**另一行**
    // ⇒ ⇒ 负控要卡在**真因所在的那一格**）。
    expect(find.text('totally-unknown'), findsOneWidget);
    expect(find.textContaining('text /'), findsOneWidget);
  });
}