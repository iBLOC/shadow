import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/services/benchmark/device_benchmark.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/brain/model_benchmark_sheet.dart';

import 'test_helper.dart';

/// **「本机模型评估」那张 sheet**的 widget 判据（2026-12-06）。
///
/// ⚠️ **这一组钉的是「按钮点了真的会评估」** —— 用户报的现象正是
/// 「点了不进行评估」⇒ ⇒ 而「按钮在、点了有反应、跑完把结果画出来」
/// 这一整条链，只有 widget 测试能钉（端到端）。
http.Response _json(String body, [int status = 200]) => http.Response.bytes(
      utf8.encode(body),
      status,
      headers: <String, String>{
        'content-type': 'application/json; charset=utf-8',
      },
    );

void main() {
  testSetup();

  DeviceBenchmarkRunner buildRunner({
    required List<NeuronCatalogEntry> catalog,
    http.Response Function(http.Request req)? reply,
  }) {
    return DeviceBenchmarkRunner(
      httpClient: MockClient((http.Request req) async {
        return reply?.call(req) ??
            _json(
              jsonEncode(<String, dynamic>{
                'choices': <Map<String, dynamic>>[
                  <String, dynamic>{
                    'message': <String, dynamic>{
                      'role': 'assistant',
                      'content': '我是一个跑在这台手机上的小语言模型，可以陪你聊天。',
                    },
                  },
                ],
                'usage': <String, dynamic>{
                  'prompt_tokens': 12,
                  'completion_tokens': 40,
                  'total_tokens': 52,
                },
              }),
            );
      }),
      neuronPort: () => 1234,
      doorHeaders: () => <String, String>{},
      catalogLoader: () async => catalog,
      // ⚠️ 设备信息默认那一档会起真进程（getprop）⇒ ⇒ 假时钟里永不完成
      // ⇒ ⇒ 这里注入一份假的。
      deviceInfoLoader: () async => <String, dynamic>{
        'id': 'test-device',
        'model': 'test-device',
        'soc': 'test-soc',
        'abi': 'arm64-v8a',
      },
    );
  }

  Future<void> pumpSheet(
    WidgetTester tester, {
    required DeviceBenchmarkRunner runner,
    bool runMnnProfile = false,
    bool saveProfile = false,
  }) async {
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
          ],
          supportedLocales: const [Locale('en')],
          locale: const Locale('en'),
          home: Scaffold(
            body: ModelBenchmarkSheet(
              runner: runner,
              runMnnProfile: runMnnProfile,
              saveProfile: saveProfile,
            ),
          ),
        ),
      ),
    );
    await tester.pump();
  }

  testWidgets('点「开始评估」⇒ 真的跑评估，并把结果画出来', (
    WidgetTester tester,
  ) async {
    await pumpSheet(
      tester,
      runner: buildRunner(
        catalog: <NeuronCatalogEntry>[
          NeuronCatalogEntry(
            id: 'llm/demo-llm',
            engine: 'llm',
            available: true,
            sizeBytes: 100 * 1024 * 1024,
            fileCount: 3,
            engineImpl: 'candle',
          ),
        ],
      ),
    );

    // 还没点 ⇒ 没有结果。
    expect(find.textContaining('demo-llm'), findsNothing);

    await tester.tap(find.byType(FilledButton));
    for (var i = 0; i < 12; i++) {
      await tester.pump();
    }

    // ⚠️ 跑完 ⇒ 那枚模型与它的档都画出来了（不是「点了没反应」）。
    expect(find.textContaining('demo-llm'), findsOneWidget);
    expect(find.textContaining('candle'), findsOneWidget);
    expect(find.textContaining('tok/s'), findsOneWidget);
    // ⚠️ 体积只留一位小数（真机读过 `2142.7825622558594 MB`）⇒ ⇒ 不许
    // 把浮点数原样打出来。
    expect(find.textContaining('100.0 MB'), findsOneWidget);
    expect(
      find.textContaining('0.000000'),
      findsNothing,
      reason: '体积被原样打成浮点数了',
    );
  });

  testWidgets('端脑没起来 ⇒ 说清「没起来」，不是一句「没有模型」', (
    WidgetTester tester,
  ) async {
    final runner = DeviceBenchmarkRunner(
      httpClient: MockClient((http.Request req) async => _json('{}')),
      neuronPort: () => 0,
      doorHeaders: () => <String, String>{},
      catalogLoader: () async => <NeuronCatalogEntry>[],
      deviceInfoLoader: () async => <String, dynamic>{'id': 'test-device'},
    );
    await pumpSheet(tester, runner: runner);

    await tester.tap(find.byType(FilledButton));
    for (var i = 0; i < 12; i++) {
      await tester.pump();
    }

    expect(find.textContaining('端脑没起来'), findsOneWidget);
  });

  testWidgets('MNN 档慢/挂也不许按住主路：端脑档的结果照样先出来', (
    WidgetTester tester,
  ) async {
    await pumpSheet(
      tester,
      runMnnProfile: true,
      runner: buildRunner(
        catalog: <NeuronCatalogEntry>[
          NeuronCatalogEntry(
            id: 'llm/demo-llm',
            engine: 'llm',
            available: true,
            sizeBytes: 1024,
            fileCount: 1,
            engineImpl: 'candle',
          ),
        ],
      ),
    );

    await tester.tap(find.byType(FilledButton));
    await tester.pump();
    await tester.pump();

    // ⚠️ MNN 档在单测环境里拿不到路径（会挂）⇒ ⇒ 但端脑档的结果**已经**
    // 画出来了 ⇒ ⇒ 「慢的那一档不许按住主路」这一格承重。
    expect(find.textContaining('demo-llm'), findsOneWidget);

    // 把假时钟推过 MNN 档的兜底上限（5 秒）⇒ ⇒ 它的 timer 触发 ⇒ ⇒
    // 测试末尾不会留下「未触发的 timer」。
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('跑失败照实：端脑的原话画在界面上', (
    WidgetTester tester,
  ) async {
    await pumpSheet(
      tester,
      runner: buildRunner(
        catalog: <NeuronCatalogEntry>[
          NeuronCatalogEntry(
            id: 'llm/demo-llm',
            engine: 'llm',
            available: true,
            sizeBytes: 1024,
            fileCount: 1,
            engineImpl: 'candle',
          ),
        ],
        reply: (http.Request req) =>
            _json(jsonEncode(<String, dynamic>{'error': 'no_engine_for_model'}), 500),
      ),
    );

    await tester.tap(find.byType(FilledButton));
    for (var i = 0; i < 12; i++) {
      await tester.pump();
    }

    expect(find.textContaining('no_engine_for_model'), findsOneWidget);
  });
}
