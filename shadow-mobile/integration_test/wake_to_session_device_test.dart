import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shadow_mobile/asr_engine.dart';
import 'package:shadow_mobile/kws_wake.dart';
import 'package:shadow_mobile/main.dart' as app;
import 'package:shadow_mobile/services/asr_self_test.dart';
import 'package:shadow_mobile/services/wake_session.dart';
import 'package:shadow_mobile/tts_engine.dart';
import 'package:shadow_mobile/webrtc_client.dart';

/// **真机承重判据** —— 「**唤醒命中 ⇒ ⇒ 自动建会 ⇒ ⇒ 与大脑握上**」。
///
/// ## 这一刀在证明什么
///
/// ⇒ ⇒ 手机侧的 WebRTC **客户端**那一族（刀九）能不能在**真机**上
/// ⇒ ⇒ 走完 **offer → answer → ICE → connected**（真 peer connection）。
///
/// ⇒ ⇒ 而「命中 ⇒ ⇒ 建会」那一跳**不许**手工点 ⇒ ⇒ 判据站在**自动**那一侧：
/// ⇒ ⇒ **KWS 命中 ⇒ ⇒ 自动建会 ⇒ ⇒ connected**（一气呵成，中间没有手动动作）。
///
/// ## 对端是**设备内嵌的大脑**
///
/// ⚠️ 为什么不用「宿主那台大脑」—— 它绑 **127.0.0.1** ⇒ ⇒ 手机连不上
/// ⇒ ⇒ ⇒ 而**设备自己**的大脑就是**大脑**（同一份 router）⇒ ⇒ ⇒ 零外部依赖。
///
/// ⚠️ **为什么要先登记一个叶区** —— 大脑的语音那一支**没有叶区就响亮报错**
/// ⇒ ⇒ ⇒ （「握上了、却没有大脑」⇒ ⇒ ⇒ 失败长得像成功）⇒ ⇒ ⇒
/// ⇒ ⇒ ⇒ 所以这里登记一个**只回地址、不干活**的假叶区（名字必须是 temporal
/// ⇒ ⇒ ⇒ ⇒ —— 语音模态默认解析到它）。
///
/// ## 唤醒词怎么进到麦克风里
///
/// ⚠️ **App 自己播**（playWavTracked ⇒ ⇒ AudioTrack 自己解码）⇒ ⇒
/// ⇒ ⇒ **App 不会离开前台** ⇒ ⇒ ⇒ 麦克风不会被系统收走
/// ⇒ ⇒ ⇒ （外部播放器一前台 ⇒ ⇒ App 落到后台 ⇒ ⇒ **Android 收走麦克风**
/// ⇒ ⇒ ⇒ ⇒ 那一格读数是 RMS 0.003 的底噪 —— 2026-12-09 上一刀的实测）。
///
/// ⇒ ⇒ 而这一段 WAV 是**已知命中**的那一段（16 kHz／16 bit／单声道）
/// ⇒ ⇒ ⇒ 走**扬声器** ⇒ ⇒ 系统重采样 ⇒ ⇒ 麦克风收到的是**正确语速**
/// ⇒ ⇒ ⇒ （走**文件**那一格会踩 44.1 kHz 喂进 16 kHz 解码器的坑）。
const String _wakeWordFile = 'kws_wake_word.wav';

/// **把声源备好** —— 从 **assets** 取（随包走）⇒ ⇒ 写进 App 自己的 files 目录。
///
/// ⚠️ **为什么必须自己写进去** —— 原生那条通道把**相对名**按 `filesDir` 解
/// ⇒ ⇒ ⇒ 而每次 `flutter test integration_test/…` 都是**全新安装**
/// ⇒ ⇒ ⇒ App 数据目录当场被清空 ⇒ ⇒ ⇒ 「用 adb 预先推进去」那一招失效
/// ⇒ ⇒ ⇒ （真机实测 2026-12-09：放声源 #1..#8 全部 false ⇒ ⇒ 原话「声源不在」）
/// ⇒ ⇒ ⇒ ⇒ 所以声源必须**随包走**，判据自己把它落到 files 目录。
///
/// ⚠️ **`getApplicationSupportDirectory()` 就是 `context.filesDir`**
/// ⇒ ⇒ 与原生那条通道解的是**同一个目录**（path_provider_android 的实现）。
Future<String> _prepareWakeWord() async {
  final bytes = await rootBundle.load('integration_test/fixtures/kws_wake_word.wav');
  // ⚠️ **别拿它的 `toString()` 当路径** —— 真机实测 2026-12-09：
  // `getApplicationSupportDirectory()` 回的是 **Directory 对象**，
  // 而 `'$dir'` 拼出来的是 `Directory: '/data/user/0/com.ibloc.shadow/files'`
  // ⇒ ⇒ ⇒ 写文件报 **PathNotFoundException** ⇒ ⇒ ⇒ 要取 **`.path`**。
  final dir = await getApplicationSupportDirectory();
  final f = File('${dir.path}/$_wakeWordFile');
  await f.writeAsBytes(bytes.buffer.asUint8List(), flush: true);
  debugPrint('[wake-to-session] 声源已就位：${f.path}（${f.lengthSync()} B）');
  return f.path;
}

/// **等一个端口现读出来**（大脑每次冷启端口都变 ⇒ ⇒ 不许写死）。
Future<int> _waitForPort(int? Function()? read, Duration timeout) async {
  final deadline = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(deadline)) {
    final p = read?.call() ?? 0;
    if (p > 0) return p;
    await Future<void>.delayed(const Duration(milliseconds: 400));
  }
  return 0;
}

/// **确保叶区表里有 `temporal`** —— 并**读出**它长什么样。
///
/// ⚠️ **为什么不是「直接登记」** —— 端脑的 native 叶区（`point_lobes_at_self`）
/// ⇒ ⇒ `temporal` **本来就在**叶区表里 ⇒ ⇒ ⇒ 而登记面**已存在就 409**
/// ⇒ ⇒ ⇒ （真机实测 2026-12-09：409「agent 'temporal' already exists」）
/// ⇒ ⇒ ⇒ 所以判据先**读**（读出它有没有 URL —— 语音支要的就是这一格）
/// ⇒ ⇒ ⇒ 只有真的不在才登记。
Future<String> _ensureTemporalLobe(int agentPort) async {
  final list = await http.get(
    Uri.parse('http://127.0.0.1:$agentPort/api/telencephalon/agents'),
    headers: AsrEngine.doorHeaders(),
  );
  debugPrint('[wake-to-session] agents status=${list.statusCode}');
  var found = '';
  try {
    final j = jsonDecode(list.body);
    final lobes = (j is Map ? j['lobes'] : null);
    if (lobes is List) {
      for (final l in lobes) {
        if (l is Map && l['name'] == 'temporal') {
          found = 'kind=${l['kind']} url=${l['url']} public_url=${l['public_url']}';
        }
      }
    }
  } catch (e) {
    debugPrint('[wake-to-session] 叶区表解不开：$e');
  }
  if (found.isNotEmpty) {
    debugPrint('[wake-to-session] temporal 已在叶区表：$found');
    return found;
  }
  final resp = await http.post(
    Uri.parse(
      'http://127.0.0.1:$agentPort/api/telencephalon/admin/agents/register',
    ),
    headers: <String, String>{
      ...AsrEngine.doorHeaders(),
      'Content-Type': 'application/json',
    },
    body: jsonEncode(<String, dynamic>{
      'name': 'temporal',
      'endpoint': 'http://127.0.0.1:19999',
      'description': '真机判据用的占位叶区（只回地址、不干活）',
    }),
  );
  debugPrint('[wake-to-session] register status=${resp.statusCode} body=${resp.body}');
  if (resp.statusCode >= 200 && resp.statusCode < 300) return '新登记';
  if (resp.statusCode == 409) return '已存在（409）';
  return '登记失败（${resp.statusCode}）';
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  // ❶ **客户端 ⇒ ⇒ 大脑**（那一族单独钉死：握上了、且真的发出去了）。
  testWidgets(
    '真机 ❶：手机侧 WebRTC 客户端 ⇒ ⇒ 与（设备内嵌的）大脑握上（offer/answer/ICE/connected）',
    (tester) async {
      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));

      final agentPort =
          await _waitForPort(TtsEngine.runtimeAgentPort, const Duration(seconds: 60));
      expect(agentPort, greaterThan(0), reason: '内嵌大脑没起来（端口 0）');
      debugPrint('[wake-to-session] agentPort=$agentPort');

      final reg = await _ensureTemporalLobe(agentPort);
      debugPrint('[wake-to-session] temporal：$reg');
      expect(reg.contains('登记失败'), isFalse, reason: '叶区表里没有 temporal（$reg）');

      final client = WebRtcVoiceClient();
      final logs = <String>[];
      final errs = <String>[];
      client.onLog = (l) {
        logs.add(l);
        debugPrint('[wake-to-session] $l');
      };
      client.onError = (e) {
        errs.add(e);
        debugPrint('[wake-to-session] ERROR $e');
      };

      final started = await client.start(
        baseUrl: 'http://127.0.0.1:$agentPort',
        sessionId: 'probe-${DateTime.now().millisecondsSinceEpoch}',
      );
      debugPrint('[wake-to-session] started=$started errors=$errs');
      expect(started, isTrue, reason: '建会没起来：${errs.join(' / ')}');

      final deadline = DateTime.now().add(const Duration(seconds: 45));
      while (!client.isConnected && DateTime.now().isBefore(deadline)) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      final stats = await client.stats();
      debugPrint(
        '[wake-to-session] connected=${client.isConnected} '
        'recvFrames=${client.recvFrames} stats=$stats',
      );
      debugPrint('[wake-to-session] logs=${logs.join(' | ')}');

      expect(client.isConnected, isTrue,
          reason: '没握上（connected 不为真）；errors=${errs.join(' / ')}');
      expect(client.recvFrames, greaterThan(0), reason: '信令一帧都没收到');
      expect(stats['sentBytes'] ?? 0, greaterThan(0),
          reason: '麦克风那一路真没发出去（bytesSent=0）');

      await client.stop();
    },
  );

  // ❷ **命中 ⇒ ⇒ 自动建会**（那一刀要证明的是「自动」，不是「能建」）。
  testWidgets(
    '真机 ❷：唤醒命中「小影小影」⇒ ⇒ **自动**建会 ⇒ ⇒ 与大脑握上',
    (tester) async {
      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));

      final agentPort =
          await _waitForPort(TtsEngine.runtimeAgentPort, const Duration(seconds: 60));
      expect(agentPort, greaterThan(0), reason: '内嵌大脑没起来（端口 0）');
      debugPrint('[wake-to-session] agentPort=$agentPort');

      final reg = await _ensureTemporalLobe(agentPort);
      debugPrint('[wake-to-session] temporal：$reg');
      expect(reg.contains('登记失败'), isFalse, reason: '叶区表里没有 temporal（$reg）');

      final wavPath = await _prepareWakeWord();

      final session = WakeSession();
      session.brainBaseUrl = 'http://127.0.0.1:$agentPort';
      final hits = <KwsWakeHit>[];
      final errs = <String>[];
      final sessions = <String>[];
      session.onWake = (h) {
        hits.add(h);
        debugPrint('[wake-to-session] 命中「${h.keyword}」at=${h.startTime}');
      };
      session.onSession = (sid) {
        sessions.add(sid);
        debugPrint('[wake-to-session] 会话起来了：$sid');
      };
      session.onError = (e) {
        errs.add(e);
        debugPrint('[wake-to-session] ERROR $e');
      };
      session.onLog = (l) => debugPrint('[wake-to-session] $l');

      final started = await session.start();
      debugPrint('[wake-to-session] wake started=$started');
      expect(started, isTrue, reason: '开不了常驻唤醒：${errs.join(' / ')}');

      // ⚠️ **App 自己播**（不切前台 ⇒ ⇒ 麦克风不被系统收走）。
      final deadline = DateTime.now().add(const Duration(seconds: 90));
      var plays = 0;
      while (hits.isEmpty && DateTime.now().isBefore(deadline)) {
        await tester.pump(const Duration(milliseconds: 500));
        if (plays < 8 && DateTime.now().isBefore(deadline)) {
          final played = await AsrSelfTest.playWavTracked(wavPath);
          debugPrint('[wake-to-session] 放声源 #${plays + 1} ⇒ $played');
          plays++;
          await tester.pump(const Duration(seconds: 3));
        }
      }

      debugPrint(
        '[wake-to-session] hits=${hits.length} sessions=${sessions.length} '
        'fedFrames=${session.wake.fedFrames} fedBytes=${session.wake.fedBytes} '
        'errors=${errs.length}',
      );
      for (final h in hits) {
        debugPrint('[wake-to-session]   hit ${h.keyword} ${h.tokens} at=${h.startTime}');
      }

      expect(session.wake.fedBytes, greaterThan(0), reason: '一帧麦克风都没喂进去');
      expect(hits, isNotEmpty, reason: '没命中唤醒词（errors=${errs.join(' / ')}）');
      expect(
        hits.any((h) => h.keyword.contains('小影小影')),
        isTrue,
        reason: '命中的不是唤醒词：${hits.map((h) => h.keyword).toList()}',
      );

      // ⚠️ **自动建会**那一格 —— 不许手工点。
      final connectDeadline = DateTime.now().add(const Duration(seconds: 45));
      while (!session.client.isConnected && DateTime.now().isBefore(connectDeadline)) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      final stats = await session.client.stats();
      debugPrint(
        '[wake-to-session] connected=${session.client.isConnected} '
        'sessions=$sessions stats=$stats',
      );
      expect(session.client.isConnected, isTrue,
          reason: '命中了但没握上（errors=${errs.join(' / ')}）');
      expect(sessions, isNotEmpty, reason: '没收到会话建立的回调');

      await session.stop();
    },
  );
}
