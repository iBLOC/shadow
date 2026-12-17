import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/video_frame_collector.dart';
import 'package:shadow_mobile/services/visual_snapshot_capture.dart';

/// **「大脑问一声、设备拍一帧」那一格**的判据（2026-12-17 这一刀）。
///
/// ⚠️ **为什么只测这一层**：相机本体在单测里造不出来（要平台通道、要真
/// 摄像头）⇒ ⇒ 逻辑与接线必须分开 ⇒ ⇒ 这里是**逻辑**那一半 ⇒ ⇒ 单测里
/// 塞假的进去就能钉住「拍一帧 → 推进槽 → 报实话」那条正路径。
///
/// ⚠️ **失败不许长得像成功**：每一格失败都要有**原因** ⇒ ⇒ 那个原因会
/// 作为设备回报冒给大脑 ⇒ ⇒ 大脑那边「error 在场 ⇒ 状态就是 failed」。
void main() {
  Uint8List jpeg(int n) => Uint8List.fromList(List<int>.filled(n, 7));

  group('「大脑问一声、设备拍一帧」', () {
    test('相机关着 ⇒ ⇒ 开一次 → 拍一帧 → 推进槽 → **还回去**', () async {
      bool opened = false;
      bool released = false;
      Map<String, dynamic>? pushed;
      final VisualSnapshotCapture capture = VisualSnapshotCapture(
        isCameraOpen: () => false,
        openCamera: () async {
          opened = true;
          return VideoCollectorOpenStatus.ok;
        },
        grabFrame: () async => jpeg(11),
        pushSnapshot: (Map<String, dynamic> body) async {
          pushed = body;
        },
        cameraId: () => 'mobile-rear-camera',
        releaseCamera: () async {
          released = true;
        },
      );

      final VisualSnapshotCaptureResult result = await capture.captureAndPush();

      expect(result.ok, isTrue);
      expect(result.bytes, 11);
      expect(result.cameraId, 'mobile-rear-camera');
      expect(opened, isTrue);
      expect(released, isTrue, reason: '自己开的相机要还回去');
      // ⚠️ **body 形状逐字照**大脑那个面的契约。
      expect(pushed!['camera_id'], 'mobile-rear-camera');
      expect(pushed!['format'], 'image/jpeg');
      expect(pushed!['data_b64'], isNotEmpty);
      expect(pushed!['captured_at'], isNotEmpty);
    });

    test('相机**已经开着** ⇒ ⇒ 不抢用户的自视（不开、也不还）', () async {
      bool opened = false;
      bool released = false;
      final VisualSnapshotCapture capture = VisualSnapshotCapture(
        isCameraOpen: () => true,
        openCamera: () async {
          opened = true;
          return VideoCollectorOpenStatus.ok;
        },
        grabFrame: () async => jpeg(3),
        pushSnapshot: (Map<String, dynamic> body) async {},
        cameraId: () => 'mobile-front-camera',
        releaseCamera: () async {
          released = true;
        },
      );

      final VisualSnapshotCaptureResult result = await capture.captureAndPush();

      expect(result.ok, isTrue);
      expect(opened, isFalse, reason: '相机开着就不要抢');
      expect(
        released,
        isFalse,
        reason: '那不是我们开的 ⇒ ⇒ 不许还（会把用户的自视关掉）',
      );
    });

    test('相机开不起来 ⇒ ⇒ **说真话**（五种失败各有各的一档）', () async {
      final Map<VideoCollectorOpenStatus, String> expected =
        <VideoCollectorOpenStatus, String>{
          VideoCollectorOpenStatus.permissionDenied: 'permission',
          VideoCollectorOpenStatus.noCamera: 'usable camera',
          VideoCollectorOpenStatus.noRequestedLens: 'rear camera',
          VideoCollectorOpenStatus.cameraBusy: 'held',
          VideoCollectorOpenStatus.failed: 'open failed',
        };
      for (final MapEntry<VideoCollectorOpenStatus, String> entry
          in expected.entries) {
        bool grabbed = false;
        bool pushed = false;
        final VisualSnapshotCapture capture = VisualSnapshotCapture(
          isCameraOpen: () => false,
          openCamera: () async => entry.key,
          grabFrame: () async {
            grabbed = true;
            return jpeg(1);
          },
          pushSnapshot: (Map<String, dynamic> body) async {
            pushed = true;
          },
          cameraId: () => 'mobile-rear-camera',
        );

        final VisualSnapshotCaptureResult result = await capture.captureAndPush();

        expect(result.ok, isFalse);
        expect(result.error, isNotNull);
        expect(result.error, contains(entry.value));
        expect(grabbed, isFalse, reason: '相机没开起来就不许拍');
        expect(pushed, isFalse, reason: '没拍到就不许推进槽');
      }
    });

    test('拍帧失败 ⇒ ⇒ 说真话（失败不许长得像成功）', () async {
      bool pushed = false;
      final VisualSnapshotCapture capture = VisualSnapshotCapture(
        isCameraOpen: () => true,
        openCamera: () async => VideoCollectorOpenStatus.ok,
        grabFrame: () async => throw StateError('camera not initialized'),
        pushSnapshot: (Map<String, dynamic> body) async {
          pushed = true;
        },
        cameraId: () => 'mobile-rear-camera',
      );

      final VisualSnapshotCaptureResult result = await capture.captureAndPush();

      expect(result.ok, isFalse);
      expect(result.error, contains('camera not initialized'));
      expect(pushed, isFalse, reason: '没拍到就不许推进槽');
    });

    test('空的帧 ⇒ ⇒ 说真话', () async {
      bool pushed = false;
      final VisualSnapshotCapture capture = VisualSnapshotCapture(
        isCameraOpen: () => true,
        openCamera: () async => VideoCollectorOpenStatus.ok,
        grabFrame: () async => Uint8List(0),
        pushSnapshot: (Map<String, dynamic> body) async {
          pushed = true;
        },
        cameraId: () => 'mobile-rear-camera',
      );

      final VisualSnapshotCaptureResult result = await capture.captureAndPush();

      expect(result.ok, isFalse);
      expect(result.error, contains('empty'));
      expect(pushed, isFalse);
    });

    test('推进槽失败 ⇒ ⇒ 说真话（不许假装推成功了）', () async {
      final VisualSnapshotCapture capture = VisualSnapshotCapture(
        isCameraOpen: () => true,
        openCamera: () async => VideoCollectorOpenStatus.ok,
        grabFrame: () async => jpeg(5),
        pushSnapshot: (Map<String, dynamic> body) async {
          throw StateError('401 unauthorized');
        },
        cameraId: () => 'mobile-rear-camera',
      );

      final VisualSnapshotCaptureResult result = await capture.captureAndPush();

      expect(result.ok, isFalse);
      expect(result.error, contains('401'));
    });
  });
}