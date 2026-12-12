import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:shadow_mobile/asr_engine.dart';
import 'package:shadow_mobile/kws_engine.dart';
import 'package:shadow_mobile/main.dart' as app;
import 'package:shadow_mobile/tts_engine.dart';

/// **真机承重判据** —— 「唤醒这件事**根本不需要端脑**」。
///
/// ## 这一刀在证明什么
///
/// 用户逐字：「neuron嵌入大脑 为什么找端脑调用kws」
/// ⇒ ⇒ neuron's KWS 面（$/v1/audio/kws$）挂在**本机**那个 neuron 口上
/// ⇒ ⇒ **手机自己**就能把唤醒词说给自己听并认出来 ⇒ ⇒ 「唤醒」是
/// **对话的入口**（对话还没开始）⇒ ⇒ 它归**手机本地**，不归端脑。
///
/// ## 为什么用「本地 TTS → 本地 KWS」这条闭环
///
/// ⚠️ **不塞一段外部录音** ⇒ ⇒ 那样只能证明「那个口能认音频」⇒ ⇒ 证不了
/// 「**手机自己的代码**能走完这一段」⇒ ⇒ 这里让**手机本地**的 TTS 说
/// 「小影小影」⇒ ⇒ 再喂**同一个口**的 KWS ⇒ ⇒ **全程零网络**。
///
/// ⚠️ **失败要照贴** —— 把 neuron's **原话**打出来 ⇒ ⇒ 判红时能直接
/// 看出是「没注册」「没钥匙」还是「真没命中」。
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    '真机：手机本地闭环 —— 本地 TTS 说「小影小影」⇒ 本地 KWS 命中（零网络）',
    (tester) async {
      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));

      // ❶ 等**本地 neuron 面**起来（端口现读 ⇒ 大脑重启换端口自动跟）。
      var neuronPort = 0;
      for (var i = 0; i < 120; i++) {
        neuronPort = TtsEngine.runtimeNeuronPort?.call() ?? 0;
        if (neuronPort > 0) break;
        await tester.pump(const Duration(milliseconds: 500));
      }
      expect(neuronPort, greaterThan(0), reason: '本地 neuron 面没起来（端口 0）');
      debugPrint('[kws-local-loop] neuronPort=$neuronPort');

      final headers = AsrEngine.doorHeaders();
      debugPrint('[kws-local-loop] headerKeys=${headers.keys.toList()}');

      // ❷ **本地 TTS** 说唤醒词 ⇒ ⇒ 拿到一段 WAV（neuron 的 speech 面
      //    默认 $response_format=wav$ ⇒ ⇒ 正好是 KWS 那一面吃的那种）。
      final ttsResp = await http
          .post(
            Uri.parse('${KwsEngine.baseUrlFor(neuronPort)}/v1/audio/speech'),
            headers: <String, String>{
              ...headers,
              'Content-Type': 'application/json',
            },
            body: jsonEncode(<String, dynamic>{
              'input': '小影小影',
            }),
          )
          .timeout(const Duration(seconds: 180));
      debugPrint('[kws-local-loop] tts status=${ttsResp.statusCode} bytes=${ttsResp.bodyBytes.length}');
      if (ttsResp.statusCode != 200) {
        debugPrint('[kws-local-loop] tts body=${ttsResp.body}');
      }
      expect(ttsResp.statusCode, 200, reason: '本地 TTS 失败：${ttsResp.body}');

      final wav = Uint8List.fromList(ttsResp.bodyBytes);
      expect(wav.length, greaterThan(1024), reason: 'TTS 回来的音频太小（${wav.length} B）');
      // ⚠️ **WAV 头**（RIFF）—— 那一面只吃 WAV ⇒ ⇒ 头不对 ⇒ ⇒ 那一格判不了。
      expect(
        String.fromCharCodes(wav.take(4)),
        'RIFF',
        reason: 'TTS 回的不是 WAV（前 4 字节不是 RIFF）',
      );

      // ❸ **本地 KWS**（不点名 ⇒ ⇒ 注册表那一枚 ＋ 产品词表）。
      final kws = await KwsEngine().detect(neuronPort, wav);
      debugPrint('[kws-local-loop] kws model=${kws.model} dur=${kws.duration} hits=${kws.hits.length}');
      for (final h in kws.hits) {
        debugPrint('[kws-local-loop]   hit keyword=${h.keyword} tokens=${h.tokens} at=${h.startTime}');
      }

      // ❹ 承重那一格：**命中了，而且就是那个词**。
      expect(kws.hits, isNotEmpty, reason: '本地 KWS 一条都没命中（模型=${kws.model}）');
      expect(
        kws.hits.any((h) => h.keyword.contains('小影小影')),
        isTrue,
        reason: '命中的不是唤醒词：${kws.hits.map((h) => h.keyword).toList()}',
      );
    },
  );
}
