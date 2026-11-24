import 'dart:async';

import 'package:camera/camera.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../services/telencephalon/telencephalon_client.dart';
import '../services/video_frame_collector.dart';
import '../services/visual_snapshot_pusher.dart';
import '../services/visual_task_frame_pump.dart';
import 'conversation_mode_provider.dart';
import 'telencephalon_provider.dart';

/// **视觉监控那一格的手机侧宿主**（2026-11-23 这一刀）。
///
/// ⚠️ **只在前台喂帧** —— 后台开相机是 **Android 的平台口径**（相机前台
/// 服务）⇒ ⇒ 那一格**还没拍板** ⇒ ⇒ 现在只做「**App 可见时**」那档
/// ⇒ ⇒ **不许说真机已验**。
///
/// ⚠️ **相机是独占资源** —— 聊天自视要**前置**，监控要**后摄** ⇒ ⇒ 手机上
/// 两颗镜头**不能并存** ⇒ ⇒ 现在的口径是「**有活要喂 ⇒ 后摄优先**」
/// ⇒ ⇒ 聊天那一路被顶掉时**显式记账**（[VisualTaskFramePump.cameraErrors]
/// 那一族），**不静默**。
class VisualTaskMonitor with WidgetsBindingObserver {
  final VisualTaskFramePump pump;

  bool _started = false;

  VisualTaskMonitor({required this.pump});

  bool get isRunning => pump.isRunning;

  /// **起泵**（幂等）。
  void start() {
    if (_started) return;
    _started = true;
    WidgetsBinding.instance.addObserver(this);
    pump.start();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // ⚠️ **回前台 ⇒ ⇒ 接着喂**（任务可能还在跑）。
    if (state == AppLifecycleState.resumed) {
      pump.start();
      return;
    }
    // ⚠️ **退到后台 ⇒ ⇒ 停**（相机在后台开着是 Android 的平台口径，
    // 那一格还没拍板 ⇒ ⇒ 现在宁可不喂，**也不假装还在喂**）。
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive ||
        state == AppLifecycleState.hidden ||
        state == AppLifecycleState.detached) {
      unawaited(pump.stop());
    }
  }

  /// **收摊**。
  Future<void> dispose() async {
    if (_started) {
      WidgetsBinding.instance.removeObserver(this);
      _started = false;
    }
    await pump.dispose();
  }
}

/// **宿主**（provider 接线 —— 一处）。
///
/// ⚠️ **相机这一格有真话要说** ⇒ ⇒ 采集器的 `open()` 现在**能指定方向**
/// ⇒ ⇒ 监控这一路要**后摄** ⇒ ⇒ 要的那颗没有 ⇒ ⇒ **不许拿前置顶替**
/// ⇒ ⇒ 如实回报一句（泵把它记成 `cameraErrors`）。
final visualTaskMonitorProvider = Provider<VisualTaskMonitor>((ref) {
  final TelencephalonClient client = ref.watch(telencephalonClientProvider);
  final VideoFrameCollector collector = ref.watch(videoCollectorProvider);

  final VisualTaskFramePump pump = VisualTaskFramePump(
    listTasks: () async {
      final List<Map<String, dynamic>> rows = await client.listVisualTasks();
      final List<VisualTaskRef> tasks = <VisualTaskRef>[];
      for (final Map<String, dynamic> row in rows) {
        final VisualTaskRef? task = VisualTaskRef.fromJson(row);
        if (task != null) tasks.add(task);
      }
      return tasks;
    },
    // ⚠️ **取帧** —— 复用快照那一档**同一份**实现（相机没初始化 ⇒ ⇒ 抛
    // ⇒ ⇒ 泵把它记成失败，不静默）。
    grabFrame: () => grabFrameBytesFrom(collector.controller),
    // ⚠️ **推帧** —— **只递 task id**（投递地址不泄漏成契约）。
    pushFrame: client.pushVisualTaskFrame,
    openCamera: () async {
      final VideoCollectorOpenStatus status = await collector.open(
        preferredDirection: CameraLensDirection.back,
        holder: CameraHolder.monitor,
      );
      switch (status) {
        case VideoCollectorOpenStatus.ok:
          // ⚠️ **顶掉了谁** ⇒ ⇒ 一并交回去（泵要**记账**，不许静默）
          // ⇒ ⇒ 顺便**告诉聊天那一路**（它的镜头被换走了 ⇒ ⇒ 界面得跟着变）。
          final String? displaced = collector.displacedHolder?.name;
          if (displaced != null) {
            ref.read(conversationModeProvider.notifier).onCameraDisplaced();
          }
          return CameraOpenOutcome.success(displaced: displaced);
        case VideoCollectorOpenStatus.permissionDenied:
          return const CameraOpenOutcome.failure(
            'camera permission denied（要引导去设置）',
          );
        case VideoCollectorOpenStatus.noCamera:
          return const CameraOpenOutcome.failure(
            'this device has no usable camera',
          );
        case VideoCollectorOpenStatus.noRequestedLens:
          return const CameraOpenOutcome.failure(
            'this device has no rear camera（监控要后摄）',
          );
        case VideoCollectorOpenStatus.cameraBusy:
          return const CameraOpenOutcome.failure(
            'camera is held by another holder',
          );
        case VideoCollectorOpenStatus.failed:
          return const CameraOpenOutcome.failure('camera open failed');
      }
    },
    releaseCamera: () async {
      final CameraHolder? displaced = await collector.releaseCamera(
        holder: CameraHolder.monitor,
      );
      // ⚠️ **顶掉了谁 ⇒ ⇒ 还原**（聊天那一路若还开着视频 ⇒ ⇒ 前摄要回来）
      // ⇒ ⇒ 不还原 ⇒ ⇒ 聊天那一路**静默死掉**（界面开着视频、相机没了）。
      if (displaced == CameraHolder.chat) {
        await ref
            .read(conversationModeProvider.notifier)
            .restoreCameraIfNeeded();
      }
    },
  );

  final VisualTaskMonitor monitor = VisualTaskMonitor(pump: pump);
  ref.onDispose(() {
    unawaited(monitor.dispose());
  });
  return monitor;
});
