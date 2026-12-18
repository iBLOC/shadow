import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/encephalon_provider.dart';
import 'package:shadow_mobile/services/encephalon/encephalon_client.dart';
import 'package:shadow_mobile/widgets/models/neuron_download_sheet.dart';

import 'test_helper.dart';

/// ⚠️⚠️ **下载抽屉的「装不下」置灰**（2026-12-05「选得进 ≠ 跑得动」刀）——
/// 目录判读说这条模型这台机器装不下 ⇒ 下载钮**禁用** ＋ 副标题写明两个数。
/// 判读与运行时同源（服务端出仓的 `memory` 列）⇒ ⇒ 客户端这一格只画不判。
///
/// ⚠️ **替身吃的是真 JSON**（不是造好的对象）⇒ ⇒ 解析那一段也在判据里。
class _FakeBrain extends EncephalonClient {
  _FakeBrain() : super(baseUrl: 'http://127.0.0.1:1');

  @override
  Future<List<NeuronCatalogEntry>> neuronCatalog() async => [
        // ⚠️ **正控**：判「装不下」（voxcpm2 在 16 GB 机上的真读数形状）。
        // default_repo 在场 ⇒ 唯一的禁用理由就是「装不下」（负控精度）。
        NeuronCatalogEntry.fromJson({
          'id': 'tts/voxcpm2',
          'engine': 'tts',
          'engine_impl': 'burn',
          'available': false,
          'source': 'modelscope',
          'default_repo': 'modelscope:openbmb/voxcpm2',
          'capabilities': ['tts'],
          'memory': {
            'required_bytes': 10000000000,
            'budget_bytes': 9664178040,
            'fits': false,
          },
        }),
        // ⚠️ **负控**：判「装得下」⇒ 下载钮照常能点。
        NeuronCatalogEntry.fromJson({
          'id': 'tts/voxcpm-0.5b',
          'engine': 'tts',
          'engine_impl': 'burn',
          'available': false,
          'source': 'modelscope',
          'default_repo': 'modelscope:openbmb/voxcpm-0.5b',
          'capabilities': ['tts'],
          'memory': {
            'required_bytes': 2000000000,
            'budget_bytes': 9664178040,
            'fits': true,
          },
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

  OutlinedButton buttonOfRow(WidgetTester tester, String modelId) {
    final row = find.ancestor(
      of: find.text(modelId),
      matching: find.byType(ListTile),
    );
    return tester.widget<OutlinedButton>(
      find.descendant(of: row, matching: find.byType(OutlinedButton)),
    );
  }

  testWidgets('账本判「装不下」⇒ 折叠段收起不占推荐位 ＋ 展开后下载钮禁用 ＋ 副标题写明那两个数', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(app(_FakeBrain()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    // ⚠️⚠️ **折叠段在场且默认收起**（2026-12-06 用户逐字：「不推荐的折叠
    // 起来」）—— 头部带计数；行本体在展开前**不出现**（不占推荐位）。
    expect(find.textContaining('exceed device memory'), findsOneWidget);
    expect(find.text('voxcpm2'), findsNothing,
        reason: '折叠段收起 ⇒ 行本体不画（不占推荐位）');

    // 展开「装不下」那段。
    await tester.tap(find.textContaining('exceed device memory'));
    await tester.pumpAndSettle(const Duration(milliseconds: 300));

    // ⚠️ **下载钮禁用**（default_repo 在场 ⇒ 禁用的唯一理由是装不下）。
    expect(
      buttonOfRow(tester, 'voxcpm2').onPressed,
      isNull,
      reason: '下了也永远跑不动 ⇒ 不许让用户白烧 9.2 GB 流量',
    );
    // ⚠️ **副标题写明两个数**（需要 vs 预算——「为什么禁」要说得清）。
    expect(find.textContaining('10.0 GB'), findsOneWidget);
    expect(find.textContaining('9.7 GB'), findsOneWidget);

    // ⚠️ **负控**：装得下的那一行 ⇒ 下载钮**能点**（不许误伤）。
    expect(
      buttonOfRow(tester, 'voxcpm-0.5b').onPressed,
      isNotNull,
      reason: 'voxcpm-0.5b（2 GB < 9.7 GB）装得下 ⇒ 照常能下载',
    );
  });
}
