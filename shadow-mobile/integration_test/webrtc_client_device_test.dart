import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:shadow_mobile/asr_engine.dart';
import 'package:shadow_mobile/main.dart' as app;
import 'package:shadow_mobile/services/wake_session.dart';
import 'package:shadow_mobile/tts_engine.dart';

/// **真机承重判据** —— 「手机侧 WebRTC 客户端 ＋ 大脑那一族握上了」。
///
/// ## 这一刀在证明什么
///
/// ⇒ ⇒ 大脑（端脑那一档）已经是 **WebRTC 服务端**（应答 offer ＋ 自己持 PC）
/// ⇒ ⇒ ⇒ 手机这一侧要做的是**标准客户端** ⇒ ⇒ ⇒ 这一刀把那条腿钉死：
/// ⇒ ⇒ ⇒ **offer → answer → ICE → connected**（真机 ＋ 真 peer connection）。
///
/// ## 对端是**设备内嵌的大脑**
///
/// ⚠️ 为什么不用「宿主那台大脑」—— 它要 `0.0.0.0` 重启（**兄弟在飞面**）
/// ⇒ ⇒ ⇒ 而**设备自己**的大脑就是**大脑**（同一份 router）⇒ ⇒ ⇒ 零外部依赖
/// ⇒ ⇒ ⇒ ⇒ 「客户端能不能与大脑握上」这一格先在这里证。
///
/// ⚠️ **为什么要先登记一个叶区** —— 大脑的语音那一支**没有叶区就响亮报错**
/// ⇒ ⇒ ⇒ （「握上了、却没有大脑」⇒ ⇒ ⇒ 失败长得像成功）⇒ ⇒ ⇒ ⇒
/// ⇒ ⇒ ⇒ 所以这里登记一个**只回地址、不干活**的假叶区（名字必须是 `temporal`
/// ⇒ ⇒ ⇒ ⇒ —— 语音模态默认解析到它）。
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    '真机：手机侧 WebRTC 客户端 ⇒ ⇒ 与大脑握上（offer/answer/ICE/connected）',
    (tester) async {
      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));

      // ❶ 等**设备内嵌的大脑**起来（端口现读）。
      var agentPort = 0;
      for (var i = 0; i < 120; i++) {
        agentPort = TtsEngine.runtimeAgentPort?.call() ?? 0;
        if (agentPort > 0) break;
        await tester.pump(const Duration(milliseconds: 500));
      }
      expect(agentPort, greaterThan(0), reason: '内嵌大脑没起来（端口 0）');
      debugPrint('[webrtc-client] agentPort=$agentPort');

      final headers = AsrEngine.doorHeaders();
      debugPrint('[webrtc-client] headerKeys=${headers.keys.toList()}');

      // ❷ **登记一个假叶区**（名字必须是 `temporal` ⇒ 语音模态默认解析到它）。
      final reg = await http.post(
        Uri.parse(
          'http://127.0.0.1:$agentPort/api/telencephalon/admin/agents/register',
        ),
        headers: <String, String>{...headers, 'Content-Type': 'application/json'},
        body: jsonEncode(<String, dynamic>{
          'name': 'temporal',
          'endpoint': 'http://127.0.0.1:19999',
          'description': '真机判据用的占位叶区（只回地址、不干活）',
        }),
      );
      debugPrint('[webrtc-client] register status=${reg.statusCode} body=${reg.body}');
      expect(reg.statusCode >= 200 && reg.statusCode < 300, isTrue,
          reason: '登记叶区失败：${reg.body}');

      // ❸ **建会** —— 命中之后那一跳，走的是**同一个**客户端。
      final session = WakeSession();
      session.brainBaseUrl = 'http://127.0.0.1:$agentPort';
      session.onLog = (l) => debugPrint('[webrtc-client] $l');
      session.onError = (e) => debugPrint('[webrtc-client] ERROR $e');
      String? sessionId;
      session.onSession = (sid) => sessionId = sid;

      final started = await session.client.start(
        baseUrl: session.brainBaseUrl,
        sessionId: 'probe-${DateTime.now().millisecondsSinceEpoch}',
      );
      debugPrint('[webrtc-client] started=$started');
      expect(started, isTrue, reason: '建会没起来');

      // ❹ 等 **connected**（真 ICE ＋ 真 DTLS）。
      final deadline = DateTime.now().add(const Duration(seconds: 40));
      while (sessionId == null && DateTime.now().isBefore(deadline)) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      final stats = await session.client.stats();
      debugPrint('[webrtc-client] connected=${session.client.isConnected} sessionId=$sessionId stats=$stats');

      expect(session.client.isConnected, isTrue, reason: '没握上（connected 不为真）');
      expect(sessionId, isNotNull, reason: '没收到 connected 回调');

      await session.stop();
    },
  );
}
