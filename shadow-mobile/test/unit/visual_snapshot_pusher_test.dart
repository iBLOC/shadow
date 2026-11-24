import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/visual_snapshot_pusher.dart';

/// **宿主推帧那一格**的判据（2026-11-18 这一刀）——
///
/// 端脑那一侧已经就位（`POST /api/telencephalon/visual-qa/snapshot` ＋
/// latest-wins 槽 ＋ 问答取帧 ＋ Data part 上线 ＋ 枕叶解 parts）⇒ ⇒
/// **缺的就是这一半：有人把帧推进去** ⇒ ⇒ 没有它，端脑的槽**永远是空的**
/// ⇒ ⇒ 问答只能说「还没收到任何帧」。
///
/// ⚠️ **判据钉「动作」不钉「存在」**（这一族的教训）：钉的是
/// ❶ 真的**把帧发出去了**（body 形状逐字照端脑那份契约）❷ 失败**记下来**
/// （不许静默）❸ **幂等**（重复 start 不起两个定时器 ⇒ ⇒ 同一帧推两遍
/// ＝ 白耗电 ＋ 白占带宽）。
void main() {
  test('推帧 ⇒ ⇒ 真的把帧 POST 出去(body 形状逐字照端脑那份契约)', () async {
    final List<Map<String, dynamic>> sent = <Map<String, dynamic>>[];
    final VisualSnapshotPusher pusher = VisualSnapshotPusher(
      grabFrame: () async => Uint8List.fromList(<int>[1, 2, 3, 4]),
      post: (Map<String, dynamic> body) async {
        sent.add(body);
        return <String, dynamic>{'accepted': true};
      },
    );

    final bool ok = await pusher.pushOnce();
    expect(ok, isTrue);
    expect(pusher.pushedCount, 1);
    expect(pusher.failedCount, 0);
    expect(sent.length, 1);

    // ⚠️ **形状逐字**（端脑 `src/api/visual_snapshot.rs` 的
    // `VisualSnapshotFrame` —— 那是线上契约）。
    final Map<String, dynamic> body = sent.single;
    expect(body['camera_id'], 'mobile-camera');
    expect(body['format'], 'image/jpeg');
    // base64（不是裸字节 ⇒ ⇒ 端脑那个面吃的就是 base64）。
    expect(body['data_b64'], 'AQIDBA==');
    expect(body['captured_at'], isA<String>());
    expect((body['captured_at']! as String).isNotEmpty, isTrue);

    // ⚠️ **那个面**（admin 门）—— 路径逐字。
    expect(VisualSnapshotPusher.endpoint,
        '/api/telencephalon/visual-qa/snapshot');
  });

  test('取帧失败 ⇒ ⇒ **失败要记下来**(不许静默)', () async {
    final VisualSnapshotPusher pusher = VisualSnapshotPusher(
      grabFrame: () async => throw StateError('camera not initialized'),
      post: (Map<String, dynamic> body) async => <String, dynamic>{},
    );

    final bool ok = await pusher.pushOnce();
    expect(ok, isFalse);
    expect(pusher.failedCount, 1);
    expect(pusher.pushedCount, 0);
    expect(pusher.lastError, contains('camera not initialized'));
  });

  test('回传失败 ⇒ ⇒ 也算失败(端脑没收到就是没收到)', () async {
    final VisualSnapshotPusher pusher = VisualSnapshotPusher(
      grabFrame: () async => Uint8List.fromList(<int>[1]),
      post: (Map<String, dynamic> body) async =>
          throw StateError('401'),
    );
    final bool ok = await pusher.pushOnce();
    expect(ok, isFalse);
    expect(pusher.failedCount, 1);
    expect(pusher.lastError, contains('401'));
  });

  test('空帧 ⇒ ⇒ 拒(不许把空字节推进去)', () async {
    final List<Map<String, dynamic>> sent = <Map<String, dynamic>>[];
    final VisualSnapshotPusher pusher = VisualSnapshotPusher(
      grabFrame: () async => Uint8List(0),
      post: (Map<String, dynamic> body) async {
        sent.add(body);
        return <String, dynamic>{};
      },
    );
    final bool ok = await pusher.pushOnce();
    expect(ok, isFalse);
    expect(sent, isEmpty);
    expect(pusher.lastError, contains('empty'));
  });

  test('幂等：重复 start 只起一个定时器(不许同一帧推两遍)', () {
    final VisualSnapshotPusher pusher = VisualSnapshotPusher(
      grabFrame: () async => Uint8List.fromList(<int>[1]),
      post: (Map<String, dynamic> body) async => <String, dynamic>{},
    );
    pusher.start();
    pusher.start();
    expect(pusher.isPushing, isTrue);
    pusher.stop();
    expect(pusher.isPushing, isFalse);
  });
}
