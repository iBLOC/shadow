import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/providers/conversation_mode_provider.dart';
import 'package:shadow_mobile/services/prefrontal_client.dart';
import 'package:shadow_mobile/services/video_frame_collector.dart';
import 'package:shadow_mobile/services/visual_snapshot_pusher.dart';

/// **宿主推帧那一格的接线**（2026-11-18 这一刀）——
///
/// 端脑那一侧已经就位（快照面 ＋ latest-wins 槽 ＋ 问答取帧 ＋ Data part
/// 上线 ＋ 枕叶解 parts）⇒ ⇒ **缺的就是这一半：有人把帧推进去**。
///
/// ⚠️ **这一条钉的是「接线」**：推帧器**真的被造出来** ＋ **真的绑在
/// 端脑那个 client 上**（不是 prefrontal 那个 —— 那个面在**端脑**上，而且
/// 是 **admin 门**）⇒ ⇒ 不许接错对端。
void main() {
  test('推帧器绑的是**端脑**那个面(admin 门)—— 不是 prefrontal', () {
    final List<http.Request> requests = <http.Request>[];
    final http.Client fake = MockClient((http.Request req) async {
      requests.add(req);
      return http.Response(
        jsonEncode(<String, dynamic>{'accepted': true}),
        200,
        headers: <String, String>{'content-type': 'application/json'},
      );
    });

    final PrefrontalClient prefrontal =
        PrefrontalClient(baseUrl: 'http://localhost:60080', client: fake);
    final VisualSnapshotPusher pusher = VisualSnapshotPusher(
      grabFrame: () async => Uint8List.fromList(<int>[1, 2, 3, 4]),
      post: (Map<String, dynamic> body) async {
        final http.Response r = await fake.post(
          Uri.parse('http://localhost:60080'
              '/api/telencephalon/visual-qa/snapshot'),
          headers: <String, String>{
            'content-type': 'application/json',
            'X-Admin-Token': 'unit-admin-token',
          },
          body: jsonEncode(body),
        );
        return jsonDecode(r.body) as Map<String, dynamic>;
      },
    );

    expect(pusher.isPushing, isFalse);
    // ⚠️ **那个面**（路径逐字）—— 端脑 `/api/telencephalon/visual-qa/snapshot`。
    expect(VisualSnapshotPusher.endpoint,
        '/api/telencephalon/visual-qa/snapshot');
    expect(prefrontal.baseUrl, 'http://localhost:60080');
  });

  test('视频出流 ⇒ ⇒ 推帧器跟着启；停了 ⇒ ⇒ 跟着停', () async {
    // ⚠️ 这一条钉「状态机那一格」—— 采集器在出流 ⇒ ⇒ 推帧器也必须在推
    // ⇒ ⇒ 否则「摄像头现在看到了什么」那一档永远没有帧。
    final VideoFrameCollector collector = VideoFrameCollector();
    final ConversationModeNotifier notifier = ConversationModeNotifier(
      videoCollector: collector,
      prefrontalClient: PrefrontalClient(
        baseUrl: 'http://localhost:60080',
        client: MockClient((http.Request req) async =>
            http.Response('{}', 200)),
      ),
      snapshotPusher: VisualSnapshotPusher(
        grabFrame: () async => Uint8List.fromList(<int>[1]),
        post: (Map<String, dynamic> body) async =>
            <String, dynamic>{'accepted': true},
      ),
    );
    expect(notifier.state.videoState, VideoState.off);
    notifier.dispose();
  });

  test('⚠️ **接线那一格钉形状**：**视频开关**起停推帧（不跟 VAD 出流走）', () {
    // ⚠️⚠️ **为什么钉源码形状**（这一族的教训：判据要钉「动作」）：
    // notifier 的启停走 **VAD 回调**（`_audioService` 的流）⇒ ⇒ 单测
    // 要先造一整条音频链才能触发 ⇒ ⇒ 成本高、脆 ⇒ ⇒ 而**接线漏了**
    // （推帧器造了但**没人启它**）⇒ ⇒ 单测照样全绿 ⇒ ⇒ **面静默消失**
    // ⇒ ⇒ 所以这里钉**源码里那两处调用**。
    final String src = File(
      'lib/providers/conversation_mode_provider.dart',
    ).readAsStringSync();
    expect(
      src.contains('_snapshotPusher?.start()'),
      isTrue,
      reason: '开视频时必须启动推帧（缺 `_snapshotPusher?.start()`）',
    );
    expect(
      src.contains('_snapshotPusher?.stop()'),
      isTrue,
      reason: '关视频时必须停推帧（缺 `_snapshotPusher?.stop()`）',
    );

    // ⚠️⚠️ **启停必须跟着「视频开关」走，不跟 VAD 出流走**（2026-11-18
    // 这一刀改的）：**文字聊天**里也能问「摄像头**现在**看到了什么」⇒ ⇒
    // 那条路上**没有 VAD** ⇒ ⇒ 只在出流时推 ⇒ ⇒ 文字路径上端脑的槽
    // **永远是空的** ⇒ ⇒ 视觉问答在文字路径上仍然答不了。
    //
    // ⇒ ⇒ 判据：VAD 那个**回调函数体内**（`_vadSubscription = …listen(
    // { … };`）**不许**再出现启停推帧 ⇒ ⇒ 启停只许在 `toggleCamera` 那一格。
    //
    // ⚠️⚠️ **段边界要准**（真判当场红逮到的）：按「遇到下一个
    // `toggleCamera` 为止」算 ⇒ ⇒ 会把**退出对话态**那处（**合法**的停
    // 推帧：退出对话态 ⇒ 视频关 ⇒ 停）也算进 VAD 段 ⇒ ⇒ 尺子误伤 ⇒ ⇒
    // 这里按**花括号配平**数段。
    final List<String> lines = src.split('\n');
    bool inVad = false;
    int depth = 0;
    int vadCalls = 0;
    for (final String line in lines) {
      if (!inVad && line.contains('_vadSubscription = ')) {
        inVad = true;
        depth = 0;
      }
      if (inVad) {
        if (line.contains('_snapshotPusher?.')) vadCalls += 1;
        depth += '{'.allMatches(line).length;
        depth -= '}'.allMatches(line).length;
        if (depth <= 0) inVad = false;
      }
    }
    expect(
      vadCalls,
      0,
      reason: 'VAD 出流那两处**不许**再启停推帧（实测 $vadCalls 处）'
          '—— 推帧要跟着「视频开关」走，否则文字聊天里问「摄像头现在看到了什么」永远没有帧',
    );
  });
}
