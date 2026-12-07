import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shadow_mobile/asr_engine.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/main.dart' as app;
import 'package:shadow_mobile/services/benchmark/device_benchmark.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/tts_engine.dart';
import 'package:shadow_mobile/widgets/brain/model_benchmark_sheet.dart';

/// **真机读数** —— 「本机模型评估」这个按钮在**真设备**上到底有没有功能。
///
/// 用户逐字：「本机模型评估按钮没有任何功能点击不进行评估」。
///
/// ⚠️ **为什么这一格必须上真机**：判据级（进程内 widget 测试）用的是**假
/// 端脑** ⇒ ⇒ 它证得到「逻辑对」，证不到三件只有真机才有的事：
/// ❶ 端脑**起没起**（端口、门钥匙、admin token 现读）；
/// ❷ 目录回包在真机上**长什么样**（`{files}/models/{engine}/{model}`）；
/// ❸ 真推理**跑不跑得动**（权重在不在、这一 build 编没编那一族引擎）。
///
/// ⚠️ **判据不许空绿**：如果这台设备上真的一枚模型都没下载，「本机还没有
/// 可评估的模型」这句是**真话** ⇒ ⇒ 那就不该判红。所以判据分两支：
/// · 盘上有 N 枚 ⇒ 界面必须把它们**逐枚列出来**（成功或失败都行），且
///   **不许**再出现那句「还没有可评估的模型」；
/// · 盘上一枚都没有 ⇒ 那句空话允许出现，但测试要**把这件事实打印出来**
///   （读数归读数，不许静默）。
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    '真机：点「开始评估」⇒ 盘上真有的模型被逐枚列出（不是一句「没有模型」）',
    (tester) async {
      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 2));

      // ❶ 等端脑起来（嵌入式大脑启动要几秒）。
      var port = 0;
      for (var i = 0; i < 40; i++) {
        final agentPort = TtsEngine.runtimeAgentPort?.call() ?? 0;
        final neuronPort = TtsEngine.runtimeNeuronPort?.call() ?? 0;
        port = agentPort > 0 ? agentPort : neuronPort;
        if (port > 0) break;
        await tester.pump(const Duration(milliseconds: 500));
      }
      expect(
        port,
        greaterThan(0),
        reason: '端脑没起来（端口未知）⇒ ⇒ 这一格判不了，但不许当成「没有模型」',
      );

      // ❷ 用**真实**的门钥匙与目录面（一条规则一处实现：钥匙问 AsrEngine）。
      final headers = AsrEngine.doorHeaders();
      final client = TelencephalonClient(
        baseUrl: 'http://127.0.0.1:$port',
        apiKey: headers['X-Shadow-Key'],
        adminToken: headers['X-Admin-Token'],
      );
      final catalog = await client.neuronCatalog();
      final onDisk = catalog
          .where((NeuronCatalogEntry e) => e.isOnDisk)
          .toList(growable: false);
      // 读数（真机上用 adb logcat 看）：目录里有什么、盘上真有哪几枚。
      debugPrint('[bench-device] catalog=${catalog.length} onDisk=${onDisk.length}');
      for (final e in onDisk) {
        debugPrint('[bench-device] onDisk: ${e.id} engine=${e.engine} '
            'impl=${e.engineImpl} bytes=${e.sizeBytes} files=${e.fileCount}');
      }

      // ❸ 挂真的评估器（端口 / 钥匙 / 目录全是真的）。
      final runner = DeviceBenchmarkRunner(
        neuronPort: () => port,
        doorHeaders: () => headers,
        catalogLoader: () async => catalog,
      );

      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(
            // ⚠️ **三族 delegate 都要** —— 只挂 Material/Widgets 时 Flutter 会
            // 抛「zh 不被所有 delegate 支持」（debug 下当异常 ⇒ 测试直接红）。
            localizationsDelegates: const <LocalizationsDelegate<dynamic>>[
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            supportedLocales: const <Locale>[Locale('zh'), Locale('en')],
            locale: const Locale('zh'),
            home: Scaffold(
              body: ModelBenchmarkSheet(
                runner: runner,
                // ⚠️ MNN 档在真机上会扫本地目录（慢）且端脑档已覆盖
                // 「端脑真跑得动的」⇒ ⇒ 这一格只测主路。
                runMnnProfile: false,
                // ⚠️ 落盘要问宿主路径（这里是真设备，能落）⇒ ⇒ 保留。
                saveProfile: true,
              ),
            ),
          ),
        ),
      );
      await tester.pump();

      // ❹ 点「开始评估」。
      expect(find.byType(FilledButton), findsOneWidget,
          reason: '按钮不在 ⇒ ⇒ 用户点不到（这一格就无从谈起）');
      await tester.tap(find.byType(FilledButton));
      await tester.pump();

      // ❺ 等它跑完（结果是真推理：0.5B 模型几十 token 要几秒）。
      //    判「跑完」＝按钮重新出现（跑的时候它换成「评估中…」）。
      var waited = 0;
      while (waited < 240000) {
        await tester.pump(const Duration(milliseconds: 500));
        waited += 500;
        if (find.byType(FilledButton).evaluate().isNotEmpty) break;
      }
      expect(
        find.byType(FilledButton),
        findsOneWidget,
        reason: '评估 4 分钟还没跑完 ⇒ ⇒ 主路被挂住了',
      );

      // ❻ 判据（分两支，见文件头）。
      if (onDisk.isEmpty) {
        // 这一支是「空话但是真话」—— 允许，但已经在 ❷ 打印了读数。
        expect(
          find.textContaining('还没有可评估'),
          findsOneWidget,
          reason: '盘上一枚都没有，界面却没说清为什么 ⇒ ⇒ 用户看不懂',
        );
      } else {
        for (final entry in onDisk) {
          expect(
            find.textContaining(entry.id),
            findsWidgets,
            reason: '盘上真有 ${entry.id}，评估却没把它列出来 ⇒ ⇒ '
                '这正是用户报的那一格（「点了不进行评估」）',
          );
        }
        expect(
          find.textContaining('还没有可评估'),
          findsNothing,
          reason: '盘上有 ${onDisk.length} 枚模型，界面却说没有可评估的 ⇒ ⇒ 假话',
        );
        // 至少有一行「档：…」的读数（真跑过才会画出来）。
        expect(
          find.textContaining(': '),
          findsWidgets,
          reason: '没有画任何一档的结果 ⇒ ⇒ 评估没真跑',
        );
      }
    },
  );
}
