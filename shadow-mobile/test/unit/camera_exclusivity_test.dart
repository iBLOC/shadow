import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/video_frame_collector.dart';
import 'package:shadow_mobile/services/visual_task_frame_pump.dart';

/// **相机独占那一格**（2026-11-23 这一刀）的判据。
///
/// ⚠️ **这一格以前是「静默」的**：手机上相机**独占**（聊天自视要前置、
/// 监控要后摄 ⇒ ⇒ 两颗镜头不能并存）⇒ ⇒ 于是
/// ❶ **顶掉不记账**（聊天那一档的前摄被翻成后摄，界面一个字不说
///    ⇒ ⇒ 用户以为还在自拍、其实镜头已经对着车后），
/// ❷ **放手不还原**（监控那一档没活了 ⇒ ⇒ 相机整个收掉 ⇒ ⇒ 聊天那一路
///    **界面还开着视频、相机却没了** ⇒ ⇒ 静默死掉）。
///
/// ⇒ ⇒ 这一刀把它做成「**顶掉有账 ＋ 放手能还原**」。
///
/// ⚠️ **判据钉「动作」不钉「存在」**：相机在单测里造不出来
/// ⇒ ⇒ 占位那一格是**纯逻辑**（[CameraLease]）⇒ ⇒ **可测**；
/// 而接线那一格**钉源码形状**（这一族的规矩）。
void main() {
  test('❶ 占位账本：占的人换了 ⇒ ⇒ **被顶掉的要记下来**', () {
    final CameraLease lease = CameraLease();
    expect(lease.holder, isNull);
    expect(lease.displaced, isNull);

    lease.claim(CameraHolder.chat);
    expect(lease.holder, CameraHolder.chat);
    expect(lease.displaced, isNull, reason: '第一次占 ⇒ ⇒ 没有顶掉谁');

    // ⚠️ **换人占** ⇒ ⇒ 那就是**顶掉** ⇒ ⇒ 要记下来（好还原）。
    lease.claim(CameraHolder.monitor);
    expect(lease.holder, CameraHolder.monitor);
    expect(
      lease.displaced,
      CameraHolder.chat,
      reason: '顶掉谁必须**有账**（不记 ⇒ ⇒ 放手时不知道该还原给谁）',
    );
  });

  test('❷ 占位账本：**只放自己占的**（别人的不碰）', () {
    final CameraLease lease = CameraLease();
    lease.claim(CameraHolder.monitor);

    expect(
      lease.release(CameraHolder.chat),
      isNull,
      reason: '不是自己占的 ⇒ ⇒ **不许放**（碰了＝把别人的监控弄死）',
    );
    expect(lease.holder, CameraHolder.monitor, reason: '占位没动');

    final CameraHolder? displaced = lease.release(CameraHolder.monitor);
    expect(displaced, isNull, reason: '这次没顶掉过谁 ⇒ ⇒ 没有要还原的');
    expect(lease.holder, isNull, reason: '放掉了 ⇒ ⇒ 没人占');
  });

  test('❸ 占位账本：放的时候 ⇒ ⇒ **把被顶掉的那一档交还**', () {
    final CameraLease lease = CameraLease();
    lease.claim(CameraHolder.chat);
    lease.claim(CameraHolder.monitor);

    final CameraHolder? displaced = lease.release(CameraHolder.monitor);
    expect(
      displaced,
      CameraHolder.chat,
      reason: '⚠️ **必须交还**（不交还 ⇒ ⇒ 聊天那一路「界面开着视频、'
          '相机却没了」⇒ ⇒ 静默死掉）',
    );
    expect(lease.holder, isNull);
    expect(lease.displaced, isNull);
  });

  test('❹ 泵：顶掉了 ⇒ ⇒ **记账**（不许静默）', () async {
    final VisualTaskFramePump pump = VisualTaskFramePump(
      listTasks: () async => <VisualTaskRef>[
        const VisualTaskRef(
          id: 'task-a',
          status: 'Running',
          frameSourceUrl: 'local://uuid-a',
        ),
      ],
      grabFrame: () async => Uint8List.fromList(<int>[1]),
      pushFrame: (String taskId, Map<String, dynamic> body) async =>
          <String, dynamic>{'accepted': true},
      openCamera: () async =>
          const CameraOpenOutcome.success(displaced: 'chat'),
      releaseCamera: () async {},
    );

    final VisualTaskPumpTick tick = await pump.tick();

    expect(tick.pushed, 1);
    expect(pump.displacedCount, 1, reason: '顶掉是**发生过的事** ⇒ ⇒ 必须记账');
    expect(pump.lastDisplaced, 'chat');
    expect(
      pump.lastError,
      contains('displaced'),
      reason: '顶掉也要**出声**（不许静默）',
    );
  });

  test('❺ 泵：相机开不起来 ⇒ ⇒ **说真话**（失败那一档也带真话）', () async {
    final VisualTaskFramePump pump = VisualTaskFramePump(
      listTasks: () async => <VisualTaskRef>[
        const VisualTaskRef(
          id: 'task-a',
          status: 'Running',
          frameSourceUrl: 'local://uuid-a',
        ),
      ],
      grabFrame: () async => Uint8List.fromList(<int>[1]),
      pushFrame: (String taskId, Map<String, dynamic> body) async =>
          <String, dynamic>{},
      openCamera: () async => const CameraOpenOutcome.failure(
        'camera is held by another holder',
      ),
      releaseCamera: () async {},
    );

    final VisualTaskPumpTick tick = await pump.tick();

    expect(tick.pushed, 0);
    expect(pump.cameraErrors, 1);
    expect(pump.lastError, contains('held by another holder'));
    expect(pump.displacedCount, 0);
  });

  test('❻ 接线：采集器那一格**有占位账本 ＋ 监控优先 ＋ 独占分档**', () {
    final String src = File(
      'lib/services/video_frame_collector.dart',
    ).readAsStringSync();

    expect(src.contains('enum CameraHolder'), isTrue);
    expect(src.contains('class CameraLease'), isTrue);
    expect(
      src.contains('CameraHolder? get holder'),
      isTrue,
      reason: '「现在谁占着」必须**能问出来**（独占那一格的**真账**）',
    );
    expect(
      src.contains('CameraHolder? get displacedHolder'),
      isTrue,
      reason: '「顶掉了谁」必须**能问出来**（⇒ ⇒ 放手时知道该还原给谁）',
    );
    expect(
      src.contains('Future<VideoCollectorOpenStatus> openFront('),
      isTrue,
      reason: '镜头词汇归采集器 ⇒ ⇒ 聊天那一路不必 import camera 插件',
    );
    expect(
      src.contains('Future<CameraHolder?> releaseCamera({'),
      isTrue,
      reason: '释放要**交还被顶掉的那一档**（不交还 ⇒ ⇒ 聊天那一路静默死掉）',
    );
    expect(
      src.contains('cameraBusy'),
      isTrue,
      reason: '「相机正被另一档占着」要**单独一档**（不许压成「开不起来」）',
    );
    expect(
      src.contains('_lease.holder == CameraHolder.monitor'),
      isTrue,
      reason: '⚠️ **监控优先**（后摄优先）⇒ ⇒ 聊天那一档不许把监控的相机抢走',
    );
  });

  test('❼ 接线：两端都认这一格（监控占位 ＋ 放手还原 ＋ 聊天知道自己被顶掉）', () {
    final String monitor = File(
      'lib/providers/visual_task_monitor_provider.dart',
    ).readAsStringSync();
    final String chat = File(
      'lib/providers/conversation_mode_provider.dart',
    ).readAsStringSync();

    expect(
      monitor.contains('holder: CameraHolder.monitor'),
      isTrue,
      reason: '监控那一路占相机 ⇒ ⇒ 要**登记占位**',
    );
    expect(
      monitor.contains('holder: CameraHolder.monitor'),
      isTrue,
    );
    expect(
      monitor.contains('releaseCamera('),
      isTrue,
    );
    expect(
      monitor.contains('restoreCameraIfNeeded'),
      isTrue,
      reason: '⚠️ **放手要能还原**（不还原 ⇒ ⇒ 聊天那一路静默死掉）',
    );
    expect(
      monitor.contains('displacedHolder'),
      isTrue,
      reason: '顶掉了谁 ⇒ ⇒ 要**记账**（不许静默）',
    );

    expect(
      chat.contains('openFront(holder: CameraHolder.chat)'),
      isTrue,
      reason: '聊天那一路要**前置**（默认那档）⇒ ⇒ 而且占位要登记',
    );
    expect(
      chat.contains('void onCameraDisplaced()'),
      isTrue,
      reason: '⚠️ **界面必须跟着变**（否则预览还按前置在画 ⇒ ⇒ 看着像没变）',
    );
    expect(
      chat.contains('Future<void> restoreCameraIfNeeded()'),
      isTrue,
      reason: '监控放手之后聊天那一路要能**把前置要回来**',
    );
    expect(
      chat.contains('VideoCollectorOpenStatus.cameraBusy'),
      isTrue,
      reason: '「被占着」要**分档**说出来（不许静默换镜头）',
    );
  });
}
