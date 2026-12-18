import 'package:flutter/material.dart';
import 'package:shadow_mobile/services/in_app_camera_service.dart';

/// **假相机驱动** —— 判据环境里 camera 插件起不来（要平台通道、要真摄像头）
/// ⇒ ⇒ 判据只能靠假实现驱动 ⇒ ⇒ 判据才有牙。
///
/// ⚠️ 为什么**抽成共享件**（不是每个判据文件各写一份）：相机这一族的判据
/// 有两处（相机叠加层那一族 ＋ 聊天页承载级那一族）⇒ ⇒ 一份实现不许两份
/// ⇒ ⇒ 两处都从这里取。
class FakeInAppCameraDriver implements InAppCameraDriver {
  FakeInAppCameraDriver({
    this.openStatus = InAppCameraOpenStatus.ok,
    this.photoFails = false,
  });

  final InAppCameraOpenStatus openStatus;
  final bool photoFails;

  final String photoPath = '/tmp/fake_photo.jpg';
  final String recordPath = '/tmp/fake_video.mp';

  bool opened = false;
  bool closed = false;
  bool recording = false;
  int photoCalls = 0;

  @override
  bool get isReady => opened && openStatus == InAppCameraOpenStatus.ok;

  @override
  bool get isRecording => recording;

  @override
  bool get isFrontCamera => false;

  @override
  Future<InAppCameraOpenStatus> open({
    bool useFrontCamera = false,
    bool needAudio = false,
  }) async {
    opened = true;
    return openStatus;
  }

  /// 原始帧的宽高比（横放那一档）—— 16:9 ⇒ ⇒ 竖屏时那一帧是 9:16。
  @override
  double? get previewAspectRatio => 16 / 9;

  /// 预览框带一把**尺子**（key）⇒ ⇒ 判据能量它**在屏上到底多宽多高**
  /// ⇒ ⇒ 「画面有没有被拉变形」这件事**量得出来**。
  @override
  Widget buildPreview() => const SizedBox(
    key: Key('fake_camera_frame'),
    width: 9,
    height: 16,
    child: ColoredBox(color: Colors.black),
  );

  @override
  Future<String?> takePhoto() async {
    photoCalls++;
    return photoFails ? null : photoPath;
  }

  @override
  Future<bool> startRecording() async {
    recording = true;
    return true;
  }

  @override
  Future<String?> stopRecording() async {
    recording = false;
    return recordPath;
  }

  @override
  Future<bool> switchCamera() async => true;

  @override
  Future<void> close() async {
    closed = true;
  }
}
