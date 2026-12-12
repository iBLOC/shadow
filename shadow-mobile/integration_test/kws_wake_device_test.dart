import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shadow_mobile/kws_wake.dart';
import 'package:shadow_mobile/main.dart' as app;
import 'package:shadow_mobile/tts_engine.dart';

/// **真机承重判据** —— 「手机侧**常驻**唤醒」那一格。
///
/// ## 这一刀在证明什么
///
/// ⇒ ⇒ 上一刀证明了「**宿主**把音频喂进本地流式口 ⇒ ⇒ 命中」（真机级✔）
/// ⇒ ⇒ 但那**不是**常驻：常驻是**App 自己**拿着麦克风，一路喂，一路听。
/// ⇒ ⇒ 这一刀把那一格补上：**麦克风 → PCM → WS → 本地 KWS → 命中**。
///
/// ## 为什么走**流式**那一条
///
/// ⚠️ `/v1/audio/kws` 是 multipart 一段音频 ⇒ ⇒ **无状态** ⇒ ⇒ 逐窗独立送
/// ⇒ ⇒ **跨在窗边界上的那个词被切成两半 ⇒ ⇒ 两半都检不出** ⇒ ⇒ ⇒
/// ⇒ ⇒ 常驻采集要的是**一条有状态的会话**（decoder 状态跨窗保留）。
///
/// ## 失败要照贴
///
/// ⇒ ⇒ 麦克风没起来／门没钥匙／真没命中 —— 三种红长得不一样 ⇒ ⇒
/// ⇒ ⇒ 逐条打出来（`fedBytes` 是**麦克风那一格**的读数：0 ⇒ ⇒ 没采到）。
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    '真机：常驻唤醒 —— 麦克风 → 本地流式 KWS → 命中「小影小影」',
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
      debugPrint('[kws-wake] neuronPort=$neuronPort');

      // ❷ **开流 ＋ 开麦**（先开流 ⇒ 再开麦 ⇒ 头几帧不丢）。
      final wake = KwsWake();
      final hits = <KwsWakeHit>[];
      final errors = <String>[];
      wake.onHit = hits.add;
      wake.onError = (r) {
        errors.add(r);
        debugPrint('[kws-wake] ERROR $r');
      };
      wake.onLog = (l) => debugPrint('[kws-wake] $l');

      // ⚠️ **麦克风原件落盘** —— 「没命中」有两种（没采到 ＼ 采到但不认）⇒ ⇒
      // ⇒ ⇒ 两种红长得一样 ⇒ ⇒ ⇒ 把原件交给宿主那把尺子再打一遍 ⇒ ⇒ 真因分开。
      final dump = File('${Directory.systemTemp.path}/kws_mic_capture.pcm');
      final sink = dump.openWrite();
      wake.onPcmChunk = (c) => sink.add(c);

      final started = await wake.start();
      debugPrint('[kws-wake] started=$started');
      expect(started, isTrue, reason: '开不了流式口：${errors.join(' / ')}');

      // ❸ 等命中（宿主会在这段时间里在设备上播「小影小影」）。
      final deadline = DateTime.now().add(const Duration(seconds: 90));
      while (hits.isEmpty && DateTime.now().isBefore(deadline)) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      debugPrint('[kws-wake] fedFrames=${wake.fedFrames} fedBytes=${wake.fedBytes} hits=${hits.length} errors=${errors.length}');
      for (final h in hits) {
        debugPrint('[kws-wake]   hit keyword=${h.keyword} tokens=${h.tokens} at=${h.startTime}');
      }

      // ❹ 承重那一格：**采到了音频** ＋ **命中了那个词**。
      expect(wake.fedBytes, greaterThan(0), reason: '一帧都没喂进去（麦克风没起来？）');
      expect(hits, isNotEmpty, reason: '没命中唤醒词（errors=${errors.join(' / ')}）');
      expect(
        hits.any((h) => h.keyword.contains('小影小影')),
        isTrue,
        reason: '命中的不是唤醒词：${hits.map((h) => h.keyword).toList()}',
      );

      await wake.stop();
      await sink.flush();
      await sink.close();
      debugPrint('[kws-wake] dump=${dump.path} bytes=${await dump.length()}');
    },
  );
}
