import 'dart:convert';
import 'dart:typed_data';

import 'package:camera/camera.dart';

import 'error_reporter.dart';
import 'video_frame_collector.dart';

/// **「问设备要一帧」那一次的结果**（成功／失败的真话）。
///
/// ⚠️ **失败一定要有话可说**（失败不许长得像成功）⇒ ⇒ [error] 在失败时
/// **必填** ⇒ ⇒ 大脑那边能把它原样报给用户。
class VisualSnapshotCaptureResult {
  /// 成没成。
  final bool ok;

  /// 没成的话**为什么**。
  final String? error;

  /// 那一帧是**哪颗**相机拍的（进 body 的 `camera_id`）。
  final String? cameraId;

  /// 那一帧多少字节。
  final int? bytes;

  const VisualSnapshotCaptureResult.success({
    required this.cameraId,
    required this.bytes,
  })  : ok = true,
        error = null;

  const VisualSnapshotCaptureResult.failure(this.error)
      : ok = false,
        cameraId = null,
        bytes = null;
}

/// **「大脑问这台设备要一帧」那一次的宿主那一半**（2026-12-17 这一刀）。
///
/// ## 这一格补的是哪一块
///
/// 大脑那一侧（这一刀同时改的）已经有了：**槽里没帧 ⇒ ⇒ 大脑把「取一帧」
/// 这个活派给这台设备** ⇒ ⇒ 设备拍一帧 ⇒ ⇒ 推进 `/api/encephalon/
/// visual-qa/snapshot` ⇒ ⇒ 续轮里大脑就拿那一帧去问枕叶。
///
/// ⇒ ⇒ 缺的就是**这一半**：**有人按那一声去拍一帧**。
///
/// ## 三条规矩（这一族的教训）
///
/// ❶ **相机已经开着就不要再抢** —— 用户开着自视时按需取帧 ⇒ ⇒ 用它**现在**
///    的画面 ⇒ ⇒ **不顶掉**他的自视（顶掉了界面看着没变、镜头已经转了
///    ⇒ ⇒ 失败长得像成功）。
/// ❷ **取帧走串行那一条** —— 同一颗相机上**同时只允许一个**取帧者
///    ⇒ ⇒ 否则后到那个抛 `CameraException` ⇒ ⇒ 帧没到 ⇒ ⇒ 用户只看到
///    大脑说「还没有帧」。
/// ❸ **失败要说真话** —— 权限被拒／没摄像头／被别人占着 ⇒ ⇒ **各有各的
///    一档** ⇒ ⇒ 不许压成一句「开不了」。
class VisualSnapshotCapture {
  /// 相机**已经开着**没有。
  final bool Function() isCameraOpen;

  /// **开相机**（要后摄）—— 回那一档（成功／失败的真话）。
  final Future<VideoCollectorOpenStatus> Function() openCamera;

  /// **取一帧字节**（**串行**那一条路）。
  final Future<Uint8List> Function() grabFrame;

  /// **把那一帧推进大脑的槽**（admin 面）。
  final Future<void> Function(Map<String, dynamic> body) pushSnapshot;

  /// **把相机还回去**（只还**自己开的那一次** ⇒ ⇒ 用户的自视不动）。
  final Future<void> Function()? releaseCamera;

  /// 那一帧的 `camera_id`（**逐字**：大脑把它原样装进 A2A 的 Data part）。
  final String Function() cameraId;

  const VisualSnapshotCapture({
    required this.isCameraOpen,
    required this.openCamera,
    required this.grabFrame,
    required this.pushSnapshot,
    required this.cameraId,
    this.releaseCamera,
  });

  /// **拍一帧 ⇒ ⇒ 推进大脑的槽**。
  Future<VisualSnapshotCaptureResult> captureAndPush() async {
    // ⚠️ **相机已经开着 ⇒ ⇒ 不抢**（规矩 ❶）⇒ ⇒ 就用它现在的画面。
    final bool wasOpen = isCameraOpen();
    if (!wasOpen) {
      final VideoCollectorOpenStatus status = await openCamera();
      if (status != VideoCollectorOpenStatus.ok) {
        final String why = videoCollectorOpenFailureText(
          status,
          lensHint: '（视觉问答要后摄）',
        );
        ErrorReporter.report(
          tag: 'visual_snapshot_capture',
          error: why,
          summary: '取帧失败（相机开不起来）',
        );
        return VisualSnapshotCaptureResult.failure(why);
      }
    }
    try {
      final Uint8List bytes = await grabFrame();
      if (bytes.isEmpty) {
        const String why = 'captured frame is empty';
        ErrorReporter.report(
          tag: 'visual_snapshot_capture',
          error: why,
          summary: '取帧失败（空的）',
        );
        return VisualSnapshotCaptureResult.failure(why);
      }
      final String id = cameraId();
      // ⚠️ **body 形状逐字照**大脑 `visual_snapshot.rs` 的契约
      // ⇒ ⇒ `camera_id` / `format` / `data_b64` / `captured_at`。
      await pushSnapshot(<String, dynamic>{
        'camera_id': id,
        'format': 'image/jpeg',
        'data_b64': base64Encode(bytes),
        'captured_at': DateTime.now().toUtc().toIso8601String(),
      });
      return VisualSnapshotCaptureResult.success(
        cameraId: id,
        bytes: bytes.length,
      );
    } catch (e) {
      ErrorReporter.report(
        tag: 'visual_snapshot_capture',
        error: e,
        summary: '取帧失败',
      );
      return VisualSnapshotCaptureResult.failure('$e');
    } finally {
      // ⚠️ **只还自己开的那一次**（规矩 ❶）⇒ ⇒ 用户的自视**不动**。
      if (!wasOpen) {
        await releaseCamera?.call();
      }
    }
  }
}

/// **把这一格接到真实的采集器与大脑面上**（一处接线）。
///
/// ⚠️ **为什么单独一个函数**：单测里相机**造不出来**（要平台通道、要真
/// 摄像头）⇒ ⇒ 接线与**逻辑**必须分开 ⇒ ⇒ 逻辑那一半在上面的类里
/// ⇒ ⇒ 单测塞假的进去就能钉住「拍一帧 → 推进槽 → 报实话」那条正路径。
VisualSnapshotCapture buildVisualSnapshotCapture({
  required VideoFrameCollector collector,
  required Future<Map<String, dynamic>> Function(Map<String, dynamic> body)
      pushSnapshot,
}) {
  return VisualSnapshotCapture(
    isCameraOpen: () => collector.isInitialized,
    openCamera: () => collector.open(
      // ⚠️ **要后摄**（「面前是什么」⇒ ⇒ 得看前面 ⇒ ⇒ 不许拿前置顶替
      // ⇒ ⇒ 那是「失败长得像成功」那一族）。
      preferredDirection: CameraLensDirection.back,
      holder: CameraHolder.visualQa,
    ),
    // ⚠️ **串行那一条**（规矩 ❷）⇒ ⇒ 不与推帧器／VAD 采集撞车。
    grabFrame: collector.grabFrameBytes,
    pushSnapshot: (Map<String, dynamic> body) async {
      await pushSnapshot(body);
    },
    cameraId: () => collector.isRearFacing
        ? 'mobile-rear-camera'
        : 'mobile-front-camera',
    releaseCamera: () async {
      await collector.releaseCamera(holder: CameraHolder.visualQa);
    },
  );
}