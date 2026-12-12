import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shadow_mobile/kws_wake.dart';
import 'package:shadow_mobile/main.dart' as app;
import 'package:shadow_mobile/services/asr_self_test.dart';
import 'package:shadow_mobile/services/wake_session.dart';
import 'package:shadow_mobile/webrtc_client.dart';

/// **真机承重判据（刀十）** —— 「**握上**」＋「**颞叶收到**」。
///
/// ## 这一刀在证明什么
///
/// ⇒ ⇒ 手机的语音会话**不**连设备内嵌的大脑，而是连**宿主那台大脑**
/// ⇒ ⇒ （宽绑定 `0.0.0.0:60190`）⇒ ⇒ 那一台大脑的叶区表里**有一枚带 URL 的
/// ⇒ ⇒ ⇒ `temporal`**（真的颞叶进程）⇒ ⇒ ⇒ 于是：
/// ⇒ ⇒ **手机 ⇒ ⇒ 宿主大脑 ⇒ ⇒ 真颞叶** 三方真会议。
///
/// ## 为什么这一格必须走**宿主**
///
/// ⇒ ⇒ 设备内嵌的大脑里那个 `temporal` 是 **native 且没有 URL** ⇒ ⇒
/// ⇒ ⇒ 语音那一支「没有叶区 ⇒ ⇒ 大脑不许自己应答」⇒ ⇒ ⇒ 握不上。
///
/// ## 「颞叶收到」那一格站在**宿主那一侧**
///
/// ⇒ ⇒ 媒体面是「**大脑持 PC** ⇄ **叶区拨进媒体通道**」⇒ ⇒ ⇒ 手机的
/// ⇒ ⇒ 音频到大脑为止 ⇒ ⇒ ⇒ 再由媒体通道送进颞叶 ⇒ ⇒ ⇒
/// ⇒ ⇒ ⇒ 所以「颞叶收到」= **颞叶进程自己的日志**里出现
/// ⇒ ⇒ ⇒ 「媒体通道收到音频（第一帧）」⇒ ⇒ ⇒ 判据读**宿主日志**，
/// ⇒ ⇒ ⇒ 而本文件负责**造出那一帧**（麦克风真在发 ＋ 会话真活着）。
///
/// ## 会话 id 是两边的**对账钥匙**
///
/// ⇒ ⇒ 本文件打印 `session=<id>` ⇒ ⇒ ⇒ 宿主那侧（颞叶／大脑日志）
/// ⇒ ⇒ ⇒ 按同一个 id 找 ⇒ ⇒ ⇒ 两边说的是**同一场会**。
const String _hostBrain = String.fromEnvironment(
  'HOST_BRAIN',
  defaultValue: 'http://192.168.31.147:60190',
);

const String _wakeWordFile = 'kws_wake_word.wav';

/// **把声源备好** —— 从 **assets** 取（随包走）⇒ ⇒ 写进 App 自己的 files 目录。
///
/// ⚠️ **为什么必须自己写进去** —— 每次换 APK 都是一次全新安装 ⇒ ⇒ ⇒ App
/// ⇒ ⇒ 数据目录当场被清空 ⇒ ⇒ ⇒ 「用 adb 预先推进去」那一招失效 ⇒ ⇒ ⇒
/// ⇒ ⇒ ⇒ 所以声源必须**随包走**，判据自己把它落到 files 目录。
Future<String> _prepareWakeWord() async {
  final bytes = await rootBundle.load('integration_test/fixtures/kws_wake_word.wav');
  // ⚠️ **别拿它的 `toString()` 当路径** —— 真机实测 2026-12-09：
  // `getApplicationSupportDirectory()` 回的是 **Directory 对象** ⇒ ⇒ ⇒
  // ⇒ ⇒ 写文件报 **PathNotFoundException** ⇒ ⇒ ⇒ 要取 **`.path`**。
  final dir = await getApplicationSupportDirectory();
  final f = File('${dir.path}/$_wakeWordFile');
  await f.writeAsBytes(bytes.buffer.asUint8List(), flush: true);
  debugPrint('[host-brain] 声源已就位：${f.path}（${f.lengthSync()} B）');
  return f.path;
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  // ❶ **握上** —— 手机侧的客户端 ⇒ ⇒ **宿主大脑**（不是设备内嵌的那台）。
  testWidgets(
    '真机 ❶：手机侧 WebRTC 客户端 ⇒ ⇒ 与**宿主大脑**握上（offer/answer/ICE/connected）',
    (tester) async {
      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));

      debugPrint('[host-brain] 对端大脑=$_hostBrain');

      final client = WebRtcVoiceClient();
      final logs = <String>[];
      final errs = <String>[];
      client.onLog = (l) {
        logs.add(l);
        debugPrint('[host-brain] $l');
      };
      client.onError = (e) {
        errs.add(e);
        debugPrint('[host-brain] ERROR $e');
      };

      final sid = 'k10-${DateTime.now().millisecondsSinceEpoch}';
      final started = await client.start(
        baseUrl: _hostBrain,
        sessionId: sid,
        // ⚠️ **不带钥匙** —— 信令面是「开口」⇒ ⇒ ⇒ 这一格顺带证明
        // ⇒ ⇒ ⇒ 「手机不需要宿主那把钥匙也能建会」。
        headers: <String, String>{},
      );
      debugPrint('[host-brain] started=$started session=$sid errors=$errs');
      expect(started, isTrue, reason: '建会没起来：${errs.join(' / ')}');

      final deadline = DateTime.now().add(const Duration(seconds: 60));
      while (!client.isConnected && DateTime.now().isBefore(deadline)) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      debugPrint('[host-brain] connected=${client.isConnected} recvFrames=${client.recvFrames}');

      expect(client.isConnected, isTrue,
          reason: '没握上（connected 不为真）；errors=${errs.join(' / ')}');
      expect(client.recvFrames, greaterThan(0), reason: '信令一帧都没收到');

      // ⚠️ **让音频真流一会儿** —— 媒体通道那一格要的是**真的音频帧**
      // ⇒ ⇒ ⇒ 麦克风在发 ⇒ ⇒ ⇒ 大脑抽帧 ⇒ ⇒ ⇒ 送进媒体通道 ⇒ ⇒ ⇒ 颞叶收到。
      final keepUntil = DateTime.now().add(const Duration(seconds: 20));
      while (DateTime.now().isBefore(keepUntil)) {
        await tester.pump(const Duration(milliseconds: 500));
      }

      final stats = await client.stats();
      debugPrint(
        '[host-brain] session=$sid connected=${client.isConnected} '
        'recvFrames=${client.recvFrames} stats=$stats',
      );
      debugPrint('[host-brain] logs=${logs.join(' | ')}');
      expect(stats['sentBytes'] ?? 0, greaterThan(0),
          reason: '麦克风那一路真没发出去（bytesSent=0）');

      await client.stop();
    },
  );

  // ❷ **命中 ⇒ ⇒ 自动建会 ⇒ ⇒ 宿主大脑** —— 全链那一刀。
  testWidgets(
    '真机 ❷：唤醒命中「小影小影」⇒ ⇒ **自动**建会 ⇒ ⇒ 与**宿主大脑**握上',
    (tester) async {
      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));

      final wavPath = await _prepareWakeWord();

      final session = WakeSession();
      session.brainBaseUrl = _hostBrain;
      final hits = <KwsWakeHit>[];
      final errs = <String>[];
      final sessions = <String>[];
      session.onWake = (h) {
        hits.add(h);
        debugPrint('[host-brain] 命中「${h.keyword}」at=${h.startTime}');
      };
      session.onSession = (sid) {
        sessions.add(sid);
        debugPrint('[host-brain] 会话起来了：$sid');
      };
      session.onError = (e) {
        errs.add(e);
        debugPrint('[host-brain] ERROR $e');
      };
      session.onLog = (l) => debugPrint('[host-brain] $l');

      final started = await session.start();
      debugPrint('[host-brain] wake started=$started');
      expect(started, isTrue, reason: '开不了常驻唤醒：${errs.join(' / ')}');

      // ⚠️ **App 自己播**（不切前台 ⇒ ⇒ 麦克风不被系统收走）。
      final deadline = DateTime.now().add(const Duration(seconds: 90));
      var plays = 0;
      while (hits.isEmpty && DateTime.now().isBefore(deadline)) {
        await tester.pump(const Duration(milliseconds: 500));
        if (plays < 8 && DateTime.now().isBefore(deadline)) {
          final played = await AsrSelfTest.playWavTracked(wavPath);
          debugPrint('[host-brain] 放声源 #${plays + 1} ⇒ $played');
          plays++;
          await tester.pump(const Duration(seconds: 3));
        }
      }

      debugPrint(
        '[host-brain] hits=${hits.length} sessions=${sessions.length} '
        'fedFrames=${session.wake.fedFrames} fedBytes=${session.wake.fedBytes} '
        'errors=${errs.length}',
      );
      expect(session.wake.fedBytes, greaterThan(0), reason: '一帧麦克风都没喂进去');
      expect(hits, isNotEmpty, reason: '没命中唤醒词（errors=${errs.join(' / ')}）');

      // ⚠️ **自动建会**那一格 —— 不许手工点。
      final connectDeadline = DateTime.now().add(const Duration(seconds: 60));
      while (!session.client.isConnected &&
          DateTime.now().isBefore(connectDeadline)) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      final stats = await session.client.stats();
      debugPrint(
        '[host-brain] connected=${session.client.isConnected} '
        'sessions=$sessions stats=$stats',
      );
      expect(session.client.isConnected, isTrue,
          reason: '命中了但没握上（errors=${errs.join(' / ')}）');
      expect(sessions, isNotEmpty, reason: '没收到会话建立的回调');

      // ⚠️ **再撑一会儿** —— 让音频真流进媒体通道（颞叶那一格要的是帧）。
      final keepUntil = DateTime.now().add(const Duration(seconds: 20));
      while (DateTime.now().isBefore(keepUntil)) {
        await tester.pump(const Duration(milliseconds: 500));
      }
      final stats2 = await session.client.stats();
      debugPrint('[host-brain] 撑完 stats=$stats2');

      await session.stop();
    },
  );
}
