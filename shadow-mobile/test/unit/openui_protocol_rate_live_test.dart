import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart' show debugPrint;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:open_intelligent_ui_core/open_intelligent_ui_core.dart';
import 'package:shadow_mobile/services/openui/openui_program.dart';
import 'package:shadow_mobile/services/openui/openui_protocol.dart';
import 'package:shadow_mobile/services/openui/openui_widgets.dart';

/// **移动端 OpenUI Lang 协议产线率** —— 真模型 ＋ 真解析链路。
///
/// ⚠️ **口径与桌面端那份逐字同款**（桌面端：
/// `shadow-desktop/src/lib/openui/__tests__/openui.protocolRate.live.test.ts`）
/// ⇒ ⇒ 两边的数**可比**：
///   · **分母** ＝ 模型被要求写 OpenUI 的次数（样本数）；
///   · **分子** ＝ 产出**能被移动端真实解析链路画出来**的次数
///     （判定＝**生产那一层**：`lib/services/openui/openui_protocol.dart`
///      的协议层判定 —— 根在 ＋ 零错 ⇒ ⇒ **不是**自写的判据）；
///   · **请求面 ＝ 生产形状**：system ＝ 基线人设；user ＝ 官方提示词
///     （`openUiTurnInstruction`）＋ **一个换行** ＋ 用户那句。
///
/// ⚠️ **那个换行不是装饰** —— 端脑 `content_text` 把多个 text part
/// **直接拼起来**（`join("")`）⇒ ⇒ 移动端注入时自己带的那个 `\n`
/// ⇒ ⇒ 这里**照抄生产那一份** ⇒ ⇒ 量出来的数**就是**生产会拿到的那个数。
///
/// ## 怎么跑
///
///     $env:SHADOW_OPENUI_LIVE = '1'
///     $env:SHADOW_OPENUI_SAMPLES = '10'
///     $env:SHADOW_OPENUI_REPORT  = '<报告落点.json>'
///     flutter test test/unit/openui_protocol_rate_live_test.dart
///
/// ⚠️ **没设环境变量就整组跳过** ⇒ ⇒ 常规 `flutter test` 不受影响。
/// ⚠️ **凭据从本机 `~/.shadow/providers.json` 读** ⇒ ⇒ **不落仓库、不打日志**。
/// ⚠️ **停止线**：产线率 < 80% ⇒ ⇒ 这一族**红**（证据在报告里）⇒ ⇒ 不悄悄放过。
void main() {
  final bool live = Platform.environment['SHADOW_OPENUI_LIVE'] == '1';

  /// 端脑那个系统提示词的**基线**（与桌面端那份**逐字同款**）。
  const String baselineSystem = 'You are the shadow assistant.';

  /// 样本：任务那一族 ＋ 叶区状态那一族（两个组件都要被问到）。
  /// ⚠️ **与桌面端那份逐字同款** ⇒ ⇒ 两边的样本池**是同一批**。
  const List<String> asks = <String>[
    '帮我建一个任务：明天上午把发布说明写完，优先级高',
    '把「修掉登录页那个白屏」记成一个待办，状态是进行中',
    '我现在有哪些待办？给我看最重要的那一条',
    '前额叶现在在做什么？给我看它的状态',
    '海马体那边跑得怎么样？显示一下状态',
    '颞叶是不是卡住了？看看它现在的状态和一句话说明',
    '记一个任务：下周把回归测试补齐，中等优先级',
    '把「给客户发报价单」列为逾期任务',
    '端脑的叶区现在谁在干活？给我看状态',
    '列一个任务：更新依赖版本，低优先级',
  ];

  test(
    'OpenUI Lang 协议产线率（真模型 ＋ 生产解析链路）',
    () async {
      if (!live) {
        markTestSkipped('SHADOW_OPENUI_LIVE 没设 ⇒ ⇒ 跳过（产线率要真模型）');
        return;
      }
      final int samples =
          int.tryParse(Platform.environment['SHADOW_OPENUI_SAMPLES'] ?? '') ??
              asks.length;
      final String home =
          Platform.environment['HOME'] ?? Platform.environment['USERPROFILE'] ?? '';
      final String reportPath = Platform.environment['SHADOW_OPENUI_REPORT'] ??
          '$home${Platform.pathSeparator}.shadow${Platform.pathSeparator}'
          'openui-mobile-protocol-rate.json';

      final Map<String, Object?>? cfg = readProvider(home);
      expect(cfg, isNotNull, reason: '~/.shadow/providers.json 里没有可用的云供应商 ⇒ ⇒ 测不了');
      final String baseUrl = cfg!['base_url']! as String;
      final String apiKey = cfg['api_key']! as String;
      final String model = cfg['selected_model']! as String;

      final OpenUiLibrary library = buildOpenUiLibrary();
      final OpenUiBuilderLookup builders = composeBuilders(
        <Map<String, OpenUiBuilder>>[openUiComponentBuilders()],
      );

      final List<Map<String, Object?>> readings = <Map<String, Object?>>[];
      for (int i = 0; i < samples; i++) {
        final String ask = asks[i % asks.length];
        // ⚠️ **生产形状**：官方提示词 ＋ **那个换行** ＋ 用户那句。
        final String userText =
            '${openUiTurnInstruction(preamble: baselineSystem)}\n$ask';
        final int started = DateTime.now().millisecondsSinceEpoch;
        final String? reply = await askModel(baseUrl, apiKey, model, userText);
        final int latency = DateTime.now().millisecondsSinceEpoch - started;
        if (reply == null) {
          readings.add(<String, Object?>{
            'ask': ask,
            'ok': false,
            'errorCount': 1,
            'reasons': const <String>['模型请求失败（HTTP 非 200 或内容为空）'],
            'rootType': null,
            'replyChars': 0,
            'latencyMs': latency,
            'raw': '',
          });
          continue;
        }
        // ⚠️ **判定＝生产那一层**（协议层）⇒ ⇒ 不是自写的判据。
        final OpenUiProgramSession session = OpenUiProgramSession(
          library: library,
          builders: builders,
        );
        session.update(reply);
        readings.add(<String, Object?>{
          'ask': ask,
          'ok': session.canRender && session.reasons.isEmpty,
          'errorCount': session.reasons.length,
          'reasons': session.reasons,
          'rootType': session.rootType,
          'replyChars': reply.length,
          'latencyMs': latency,
          'raw': reply.length > 600 ? reply.substring(0, 600) : reply,
        });
      }

      final int okCount = readings
          .where((Map<String, Object?> r) => r['ok'] == true)
          .length;
      final double rate = readings.isEmpty ? 0 : okCount / readings.length;
      final Map<String, int> byRoot = <String, int>{};
      for (final Map<String, Object?> r in readings) {
        final String key = (r['rootType'] as String?) ?? 'none';
        byRoot[key] = (byRoot[key] ?? 0) + 1;
      }
      final Map<String, Object?> report = <String, Object?>{
        'samples': readings.length,
        'okCount': okCount,
        'protocolRate': rate,
        'rootTypes': byRoot,
        'model': model,
        'baselineSystem': baselineSystem,
        'judge': '移动端生产链路（lib/services/openui/openui_protocol.dart 的协议层判定）',
        'readings': readings,
      };
      final File out = File(reportPath);
      await out.parent.create(recursive: true);
      await out.writeAsString(
        const JsonEncoder.withIndent('  ').convert(report),
        flush: true,
      );
      // ⚠️ **读数进控制台**（报告落盘之外再留一份，便于 CI 里看）。
      // ⚠️ **不打印凭据**。
      debugPrint(
        'OPENUI_MOBILE_PROTOCOL_RATE '
        '${jsonEncode(<String, Object?>{
          'samples': readings.length,
          'okCount': okCount,
          'protocolRate': rate,
          'rootTypes': byRoot,
          'report': reportPath,
        })}',
      );
      for (final Map<String, Object?> r in readings) {
        debugPrint(
          '  ${r['ok'] == true ? '✓' : '✗'} ${r['rootType'] ?? 'none'} · '
          '${r['replyChars']} 字 · ${r['latencyMs']} ms · ${r['ask']}',
        );
        if (r['ok'] != true) {
          for (final Object? reason in (r['reasons']! as List<Object?>)) {
            debugPrint('      · $reason');
          }
        }
      }

      // ⚠️ **停止线**：产线率 < 80% ⇒ ⇒ 按约定停在这里（证据见报告）。
      expect(
        rate,
        greaterThanOrEqualTo(0.8),
        reason:
            '产线率低于 80% ⇒ ⇒ 按约定停在这里（证据见报告：$reportPath）',
      );
    },
    timeout: const Timeout(Duration(minutes: 30)),
  );
}

/// 本机的云供应商配置（**只取要用的三个字段**；数组／对象两种形状都认）。
Map<String, Object?>? readProvider(String home) {
  if (home.isEmpty) return null;
  final File file = File(
    '$home${Platform.pathSeparator}.shadow${Platform.pathSeparator}providers.json',
  );
  if (!file.existsSync()) return null;
  final Object? decoded = jsonDecode(file.readAsStringSync());
  final List<Object?> list = decoded is List<Object?> ? decoded : <Object?>[decoded];
  for (final Object? item in list) {
    if (item is! Map<String, Object?>) continue;
    final Object? baseUrl = item['base_url'];
    final Object? apiKey = item['api_key'];
    final Object? model = item['selected_model'];
    if (baseUrl is! String || apiKey is! String || model is! String) continue;
    if (baseUrl.isEmpty || apiKey.isEmpty || model.isEmpty) continue;
    return <String, Object?>{
      'base_url': baseUrl,
      'api_key': apiKey,
      'selected_model': model,
    };
  }
  return null;
}

/// 真模型那一跳（**OpenAI 兼容的 `/chat/completions`**）。
Future<String?> askModel(
  String baseUrl,
  String apiKey,
  String model,
  String userText,
) async {
  final http.Response response = await http.post(
    Uri.parse('$baseUrl/chat/completions'),
    headers: <String, String>{
      'Content-Type': 'application/json',
      'Authorization': 'Bearer $apiKey',
    },
    body: jsonEncode(<String, Object?>{
      'model': model,
      // ⚠️ **给足上限** —— 这一族模型带思维链（reasoning）⇒ ⇒ 上限太小
      // ⇒ ⇒ 它思维还没写完就被截断 ⇒ ⇒ 内容是空的（那是**量测**的问题，
      // 不是产线率的问题）。
      'max_tokens': 8192,
      'messages': <Map<String, String>>[
        <String, String>{'role': 'system', 'content': 'You are the shadow assistant.'},
        <String, String>{'role': 'user', 'content': userText},
      ],
    }),
  );
  if (response.statusCode != 200) return null;
  final Object? decoded = jsonDecode(response.body);
  if (decoded is! Map<String, Object?>) return null;
  final Object? choices = decoded['choices'];
  if (choices is! List<Object?> || choices.isEmpty) return null;
  final Object? first = choices.first;
  if (first is! Map<String, Object?>) return null;
  final Object? message = first['message'];
  if (message is! Map<String, Object?>) return null;
  final Object? content = message['content'];
  return content is String && content.isNotEmpty ? content : null;
}