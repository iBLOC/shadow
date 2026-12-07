import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shadow_mobile/asr_engine.dart';
import 'package:shadow_mobile/main.dart' as app;
import 'package:shadow_mobile/tts_engine.dart';

/// **真机承重判据** —— 「盘上有 rerank 权重 ⇒ ⇒ 端脑不许说没注册」
/// **＋ 排得对、且分数量级对**。
///
/// ⚠️ **为什么不经 UI**：上一刀的设备侧判据等「开始评估」按钮跑完（4 分钟
/// 上限）⇒ ⇒ 手机上加载 2.25 GB 的 rerank 权重要更久 ⇒ ⇒ 那个等待上限
/// 先到 ⇒ ⇒ 判红在「等太久」而不是「rerank 到底行不行」。
/// ⇒ ⇒ 这一刀**直打 HTTP**（真凭据 ⇒ 真门 ⇒ 真路由 ⇒ 真模型）⇒ ⇒
/// 读数就是**那一格**本身，不掺 UI 等待。
///
/// ⚠️ **失败要照贴**：把端脑的**原话**打出来（不是「失败」）⇒ ⇒ 判红时
/// 能直接看出是 `NoRegisteredModel`（加载面没修好）还是别的（真因不同）。
///
/// ⚠️ **判据不止「谁排第一」**（2026-12-07 那一刀的收获）：成对分隔符差一个
/// token 那一族里，**弱相关**文档的分数会从 0.54 塌到 0.003 ⇒ ⇒ **排序恰好
/// 没翻** ⇒ ⇒ 只查「top > second」的判据**照样绿** ⇒ ⇒ 这里**同时查三档**：
/// 相关 ≳ 0.9／弱相关 ∈ (0.3, 0.95)／无关 ≲ 0.01。
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    '真机：盘上 rerank 权重 ⇒ 端脑不许说 NoRegisteredModel，且排得对',
    (tester) async {
      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 2));

      // ❶ 等端脑起来。
      var port = 0;
      for (var i = 0; i < 60; i++) {
        final agentPort = TtsEngine.runtimeAgentPort?.call() ?? 0;
        final neuronPort = TtsEngine.runtimeNeuronPort?.call() ?? 0;
        port = agentPort > 0 ? agentPort : neuronPort;
        if (port > 0) break;
        await tester.pump(const Duration(milliseconds: 500));
      }
      expect(port, greaterThan(0), reason: '端脑没起来（端口未知）');

      // ❷ 拿**真**的门钥匙（一条规则一处实现：问 AsrEngine）。
      final headers = AsrEngine.doorHeaders();
      debugPrint('[rerank-device] port=$port headerKeys=${headers.keys.toList()}');

      final client = HttpClient();
      try {
        // ❸ 先看目录面：盘上到底有没有 rerank（读门）。
        final catalogResp = await _get(client, port, '/v1/models', headers);
        debugPrint('[rerank-device] catalog status=${catalogResp.status}');
        debugPrint('[rerank-device] catalog body=${_trim(catalogResp.body)}');

        final catalog = jsonDecode(catalogResp.body) as Map<String, dynamic>;
        final onDisk = <Map<String, dynamic>>[];
        for (final e in (catalog['data'] as List<dynamic>? ?? <dynamic>[])) {
          if (e is Map<String, dynamic> && e['is_on_disk'] == true) {
            onDisk.add(e);
          }
        }
        debugPrint('[rerank-device] onDisk=$onDisk');

        final hasRerank = onDisk.any(
            (e) => (e['id']?.toString() ?? '').startsWith('rerank/'));
        if (!hasRerank) {
          debugPrint('[rerank-device] 盘上没 rerank ⇒ 这一格判不了（不是失败）');
          return;
        }

        // ❹ **直打 /v1/rerank** —— 承重那一格。
        // ⚠️ **两段都要**：中文那一段是「排序翻转」那一族，英文那一段是
        // 「塌了但排序恰好没翻」那一族 ⇒ ⇒ 少一段就留一个盲区。
        final cases = <_Case>[
          const _Case(
            name: 'cn',
            query: '中国的首都在哪里',
            docs: <String>[
              '中国的首都是北京。',
              '苹果是一种水果。',
              '上海是中国的直辖市。',
            ],
            // 按 docs 下标：相关／弱相关／无关
            relevant: 0,
            weak: 2,
            irrelevant: 1,
          ),
          const _Case(
            name: 'en',
            query: 'What is the capital of China?',
            docs: <String>[
              'Beijing is the capital of China.',
              'Apples are a fruit.',
              'Shanghai is a municipality in China.',
            ],
            relevant: 0,
            weak: 2,
            irrelevant: 1,
          ),
        ];

        for (final c in cases) {
          final body = jsonEncode(<String, dynamic>{
            'model': 'bge-reranker-base',
            'query': c.query,
            'documents': c.docs,
            'top_n': c.docs.length,
          });
          final sw = Stopwatch()..start();
          final resp = await _post(client, port, '/v1/rerank', body, headers);
          sw.stop();
          debugPrint('[rerank-device] ${c.name} status=${resp.status} ms=${sw.elapsedMilliseconds}');
          debugPrint('[rerank-device] ${c.name} body=${_trim(resp.body)}');

          // ❺ 判据：**不许**是 NoRegisteredModel（加载面没修好）。
          expect(
            resp.body.contains('NoRegisteredModel'),
            isFalse,
            reason: '端脑仍然说 NoRegisteredModel ⇒ ⇒ 加载面没修好：'
                '${resp.body}',
          );

          expect(resp.status, 200, reason: 'HTTP 非 200：${resp.body}');

          // ❻ **排序**：相关文档排第一。
          final decoded = jsonDecode(resp.body) as Map<String, dynamic>;
          final data = (decoded['data'] as List<dynamic>).cast<Map<String, dynamic>>();
          expect(data, isNotEmpty, reason: '回包没有 data：${resp.body}');
          final topDoc = data.first['document']?.toString() ?? '';
          expect(
            topDoc,
            c.docs[c.relevant],
            reason: '${c.name}: 排第一的不是相关文档（回包：${resp.body}）',
          );

          // ❼ **分数量级三档**（这一族最阴的地方：塌了但排序没翻）。
          double scoreOf(int idx) => data
              .firstWhere((e) => e['index'] == idx)['relevance_score']
              .toDouble();
          final rel = scoreOf(c.relevant);
          final weak = scoreOf(c.weak);
          final irr = scoreOf(c.irrelevant);
          debugPrint('[rerank-device] ${c.name} rel=$rel weak=$weak irr=$irr');
          expect(
            rel,
            greaterThan(0.9),
            reason: '${c.name}: 相关文档分数 $rel 不大于 0.9（判别力塌了）',
          );
          expect(
            weak,
            inInclusiveRange(0.3, 0.95),
            reason: '${c.name}: 弱相关文档分数 $weak 不在 (0.3, 0.95)（塌了 or 顶满了）',
          );
          expect(
            irr,
            lessThan(0.01),
            reason: '${c.name}: 无关文档分数 $irr 不小于 0.01',
          );
        }
      } finally {
        client.close(force: true);
      }
    },
  );
}

/// 一段 rerank 用例：query／docs／三档下标（相关／弱相关／无关）。
class _Case {
  const _Case({
    required this.name,
    required this.query,
    required this.docs,
    required this.relevant,
    required this.weak,
    required this.irrelevant,
  });

  final String name;
  final String query;
  final List<String> docs;
  final int relevant;
  final int weak;
  final int irrelevant;
}

class _Resp {
  _Resp(this.status, this.body);
  final int status;
  final String body;
}

String _trim(String s) => s.length <= 900 ? s : '${s.substring(0, 900)}…(${s.length} chars)';

Future<_Resp> _get(
  HttpClient client,
  int port,
  String path,
  Map<String, String> headers,
) async {
  final req = await client.getUrl(Uri.parse('http://127.0.0.1:$port$path'));
  headers.forEach((k, v) => req.headers.set(k, v));
  final resp = await req.close();
  final body = await utf8.decoder.bind(resp).join();
  return _Resp(resp.statusCode, body);
}

Future<_Resp> _post(
  HttpClient client,
  int port,
  String path,
  String body,
  Map<String, String> headers,
) async {
  final req = await client.postUrl(Uri.parse('http://127.0.0.1:$port$path'));
  headers.forEach((k, v) => req.headers.set(k, v));
  req.headers.contentType = ContentType.json;
  req.write(body);
  final resp = await req.close();
  final text = await utf8.decoder.bind(resp).join();
  return _Resp(resp.statusCode, text);
}
