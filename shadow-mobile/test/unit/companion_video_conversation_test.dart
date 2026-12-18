import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/providers/conversation_mode_provider.dart';
import 'package:shadow_mobile/services/video_frame_collector.dart';
import 'package:shadow_mobile/services/visual_snapshot_pusher.dart';

/// **陪伴模式「打开视频」那一格**的判据（2026-12-18 这一刀）。
///
/// ## 这一族在测什么
///
/// ⚠️ **真机读数（Fold 5 / SM-F946U / Android 15，2026-12-18）**：
/// ❶ 陪伴模式点「视频对话」⇒ ⇒ 相机**真的**开了
///    （`dumpsys media.camera`：`Client Package Name: com.ibloc.shadow`
///    ⇒ ⇒ 设备只允许**一颗**相机：`Open count: 1 (Max allowed: 1)`）✔；
/// ❷ 点「关闭」⇒ ⇒ 界面**写「关闭」**、预览面板也撤了
///    ⇒ ⇒ **而相机还开着**（`Active Camera Clients` 里**仍然**是
///    `com.ibloc.shadow`）✘ ⇒ ⇒ **说假话**；
/// ❸ 退出陪伴模式 ⇒ ⇒ **相机还是没还** ✘；
/// ❹ 开着视频时再开内建相机 ⇒ ⇒ 平台层把前一颗**直接关掉**
///    （logcat：`Use cases [...] now DETACHED for camera`）⇒ ⇒
///    **视频对话静默死掉** ✘ ⇒ ⇒ **失败长得像成功**；
/// ❺ 陪伴模式里那一档**永远不是「采集中」**（界面一直写「摄像头就绪」）
///    ⇒ ⇒ **大脑看不看得见，界面不知道** ✘。
///
/// ⇒ ⇒ 这几条判据把上面那五个格子**逐条钉住**。
///
/// ⚠️ **相机在单测里造不出来**（要平台通道、要真摄像头）⇒ ⇒ 那一格
/// **替掉**（[FakeCollector] 只把「占位账本」换成假的）⇒ ⇒ 逻辑可测。
class FakeCollector extends VideoFrameCollector {
  int openFrontCalls = 0;
  int releaseCalls = 0;
  int stopCapturingCalls = 0;
  CameraHolder? releasedHolder;

  @override
  bool get isInitialized => true;

  @override
  bool get isMirrored => true;

  @override
  Future<VideoCollectorOpenStatus> openFront({
    CameraHolder holder = CameraHolder.chat,
  }) async {
    openFrontCalls += 1;
    return VideoCollectorOpenStatus.ok;
  }

  @override
  Future<List<VideoFrame>> stopCapturing() async {
    stopCapturingCalls += 1;
    return <VideoFrame>[];
  }

  @override
  Future<CameraHolder?> releaseCamera({
    CameraHolder holder = CameraHolder.monitor,
  }) async {
    releaseCalls += 1;
    releasedHolder = holder;
    return null;
  }
}

/// **造一套「假采集器 ＋ 假推帧器」**（定时器拉到一小时 ⇒ ⇒ 不许在用例里自己响）。
({FakeCollector collector, VisualSnapshotPusher pusher, ConversationModeNotifier notifier})
_build() {
  final FakeCollector collector = FakeCollector();
  final VisualSnapshotPusher pusher = VisualSnapshotPusher(
    grabFrame: () async => Uint8List.fromList(<int>[1]),
    post: (Map<String, dynamic> body) async =>
        <String, dynamic>{'accepted': true},
    interval: const Duration(hours: 1),
  );
  final ConversationModeNotifier notifier = ConversationModeNotifier(
    videoCollector: collector,
    snapshotPusher: pusher,
  );
  return (collector: collector, pusher: pusher, notifier: notifier);
}

void main() {
  test('❶ 关掉「视频对话」⇒ ⇒ **相机必须还回去**（真机读数：以前一直没还）', () async {
    final FakeCollector collector = FakeCollector();
    final VisualSnapshotPusher pusher = VisualSnapshotPusher(
      grabFrame: () async => Uint8List.fromList(<int>[1]),
      post: (Map<String, dynamic> body) async =>
          <String, dynamic>{'accepted': true},
      interval: const Duration(hours: 1),
    );
    final ConversationModeNotifier notifier = ConversationModeNotifier(
      videoCollector: collector,
      snapshotPusher: pusher,
    );
    addTearDown(notifier.dispose);

    await notifier.toggleCamera();
    expect(notifier.state.videoState, VideoState.on);
    expect(collector.openFrontCalls, 1);
    expect(pusher.isPushing, isTrue, reason: '开着 ⇒ ⇒ 推帧器在推');

    await notifier.toggleCamera();

    expect(notifier.state.videoState, VideoState.off);
    expect(
      collector.releaseCalls,
      1,
      reason: '⚠️ **相机必须还回去** —— 不还 ⇒ ⇒ 那颗相机一直被自己占着 ⇒ ⇒ '
          '界面写「关闭」而相机还开着（说假话）＋ 下一个要用相机的人把这一档顶掉',
    );
    expect(
      collector.releasedHolder,
      CameraHolder.chat,
      reason: '还的是**自己占的那一档**（监控那一档占着 ⇒ ⇒ 不许碰）',
    );
    expect(pusher.isPushing, isFalse, reason: '关掉 ⇒ ⇒ 推帧停（不许白推）');
  });

  test('❷ 退出陪伴模式 ⇒ ⇒ **相机必须还回去**（以前那一段从来没跑过）', () async {
    final ({
      FakeCollector collector,
      VisualSnapshotPusher pusher,
      ConversationModeNotifier notifier,
    }) parts = _build();
    addTearDown(parts.notifier.dispose);

    await parts.notifier.startConversationMode();
    await parts.notifier.toggleCamera();
    expect(parts.notifier.state.videoState, VideoState.on);
    expect(parts.collector.releaseCalls, 0);

    await parts.notifier.startMessageMode();

    expect(parts.notifier.state.videoState, VideoState.off);
    expect(
      parts.collector.releaseCalls,
      1,
      reason: '⚠️ **退出陪伴 ⇒ ⇒ 相机必须还回去** —— 以前这里判的是 '
          '`videoState == streaming`，而**那个态在陪伴模式里永远不出现**'
          '⇒ ⇒ 这一段从来没跑过 ⇒ ⇒ 相机一直没还',
    );
    expect(parts.pusher.isPushing, isFalse);
  });

  test('❸ 帧真的到了大脑 ⇒ ⇒ 那一档翻成「采集中」（不许一直写「就绪」）', () async {
    final ({
      FakeCollector collector,
      VisualSnapshotPusher pusher,
      ConversationModeNotifier notifier,
    }) parts = _build();
    addTearDown(parts.notifier.dispose);

    await parts.notifier.toggleCamera();
    expect(
      parts.notifier.state.videoState,
      VideoState.on,
      reason: '相机刚开 ⇒ ⇒ 「就绪」（帧还没到）',
    );

    await parts.pusher.pushOnce();

    expect(
      parts.notifier.state.videoState,
      VideoState.streaming,
      reason: '⚠️ **帧到了 ⇒ ⇒ 才许说「采集中」** —— 以前「采集中」只由死掉的 '
          'WS VAD 腿写 ⇒ ⇒ 陪伴模式里它永远不出现 ⇒ ⇒ 界面一直写「摄像头就绪」',
    );
    expect(parts.notifier.state.errorMessage, isNull);
  });

  test('❹ 帧没送到大脑 ⇒ ⇒ **失败要说真话**（不许继续装「就绪」）', () async {
    final FakeCollector collector = FakeCollector();
    final VisualSnapshotPusher pusher = VisualSnapshotPusher(
      grabFrame: () async => Uint8List.fromList(<int>[1]),
      post: (Map<String, dynamic> body) async => throw StateError('401'),
      interval: const Duration(hours: 1),
    );
    final ConversationModeNotifier notifier = ConversationModeNotifier(
      videoCollector: collector,
      snapshotPusher: pusher,
    );
    addTearDown(notifier.dispose);

    await notifier.toggleCamera();
    await pusher.pushOnce();

    expect(
      notifier.state.videoState,
      VideoState.on,
      reason: '帧没到 ⇒ ⇒ 不许说「采集中」（那是说假话）',
    );
    expect(
      notifier.state.errorMessage,
      isNotNull,
      reason: '⚠️ **失败要说真话**（不许静默 —— 用户以为大脑看得见）',
    );
    expect(
      notifier.state.errorMessage,
      contains('401'),
      reason: '**原因要带出来**（不许只写一句「失败了」）',
    );
  });

  test('❺ 推帧器：成功与失败**各报一声**（界面才分得清「到没到」）', () async {
    int delivered = 0;
    String? failure;
    final VisualSnapshotPusher pusher = VisualSnapshotPusher(
      grabFrame: () async => Uint8List.fromList(<int>[1]),
      post: (Map<String, dynamic> body) async => <String, dynamic>{},
      interval: const Duration(hours: 1),
    );
    pusher.onDelivered = (int n) => delivered = n;
    pusher.onFailed = (String e) => failure = e;

    await pusher.pushOnce();
    expect(delivered, 1, reason: '推成功 ⇒ ⇒ 报一声');
    expect(failure, isNull);

    final VisualSnapshotPusher failing = VisualSnapshotPusher(
      grabFrame: () async => Uint8List.fromList(<int>[1]),
      post: (Map<String, dynamic> body) async => throw StateError('boom'),
      interval: const Duration(hours: 1),
    );
    String? failure2;
    failing.onFailed = (String e) => failure2 = e;
    await failing.pushOnce();
    expect(failure2, contains('boom'), reason: '推失败 ⇒ ⇒ **也要报一声**');
  });

  test('❻ 接线：开内建相机之前 ⇒ ⇒ 「视频对话」那一档要**真的关掉**', () {
    final String src = File('lib/screens/chat_screen.dart').readAsStringSync();
    expect(
      src.contains('closeVideoConversation()'),
      isTrue,
      reason: '⚠️ **相机独占**（真机：`Open count: 1 (Max allowed: 1)`）⇒ ⇒ '
          '开内建相机之前必须先把「视频对话」关掉（相机还回去）⇒ ⇒ 否则平台层'
          '把前一颗**直接关掉** ⇒ ⇒ **视频对话静默死掉**',
    );
  });

  test('❼ 接线：相机是**还**给「聊天自视」那一档的（只放自己占的）', () {
    final String src = File(
      'lib/providers/conversation_mode_provider.dart',
    ).readAsStringSync();
    expect(
      src.contains('releaseCamera(holder: CameraHolder.chat)'),
      isTrue,
      reason: '还相机要**指名那一档**（监控占着 ⇒ ⇒ 不许碰别人的）',
    );
  });
}
