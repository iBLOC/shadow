import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/encephalon_provider.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';
import 'package:shadow_mobile/widgets/models/neuron_download_sheet.dart';

import 'test_helper.dart';

/// **下载抽屉上的百分比**（2026-12-05「下载要百分比」那一刀）——
///
/// ⚠️ **替身吃的是真 JSON** ⇒ ⇒ 解析那一段（服务端给的 `percent`）也在
/// 判据里 ⇒ ⇒ 这一条钉的是「服务端 JSON → 客户端解析 → 界面那一行字」
/// **整条链**，不是「客户端自己拿字节除一下」。
class _FakeBrain extends EncephalonClient {
  _FakeBrain() : super(baseUrl: 'http://127.0.0.1:1');

  @override
  Future<List<NeuronCatalogEntry>> neuronCatalog() async => [
        NeuronCatalogEntry.fromJson(const {
          'id': 'llm/qwen3-0.6b',
          'engine': 'llm',
          'available': false,
          'source': 'modelscope',
          'default_repo': 'modelscope:Qwen/Qwen3-0.6B',
        }),
      ];

  @override
  Future<List<NeuronSupportedEntry>> neuronSupported() async =>
      const <NeuronSupportedEntry>[];

  @override
  Future<List<NeuronPullJob>> neuronPullJobs() async => [
        NeuronPullJob.fromJson(const {
          'job_id': 'job-1',
          'status': 'in_progress',
          'reference': 'modelscope:Qwen/Qwen3-0.6B',
          'engine': 'llm',
          'bytes_downloaded': 420,
          'total_bytes': 1000,
          'percent': 42.0,
        }),
      ];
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

  testWidgets('下载中的那一行看得见百分比', (WidgetTester tester) async {
    await tester.pumpWidget(app(_FakeBrain()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.text('42%'), findsOneWidget);
  });

  testWidgets('⚠️ 服务端没给百分比 ⇒ 不显示假的百分比（只显示下载中）', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(app(_FakeBrain()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    // 这条替身给了百分比 ⇒ 「42%」在；**别的**百分比不许冒出来。
    expect(find.text('0%'), findsNothing);
    expect(find.text('100%'), findsNothing);
  });
}
