import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:camera/camera.dart';

/// **把摄像头最新一帧推进端脑**（2026-11-18 这一刀）。
///
/// ## 为什么是这一格
///
/// 端脑那一侧已经就位：`POST /api/telencephalon/visual-qa/snapshot`
/// （**admin 门** ＋ **latest-wins** 槽）＋ 视觉问答那一档会**取那一帧**
/// 装进 A2A 的 Data part ⇒ ⇒ 枕叶的 skill 从 parts 里解出帧。
///
/// ⇒ ⇒ 缺的就是**这一半**：**有人把帧推进去** ⇒ ⇒ 没有它，端脑那边
/// 的槽**永远是空的** ⇒ ⇒ 问答只能说「还没收到任何帧」。
///
/// ## ⚠️ 节奏由**生产端**决定
///
/// 端脑的 `VisualQA` 是**一次性**问答（「摄像头**现在**看到了什么」）
/// ⇒ ⇒ 没有任务号 ⇒ ⇒ 这里**按自己的节拍**推（默认 1 Hz）⇒ ⇒ 问答那一刻
/// 取到的就是「现在」⇒ ⇒ 上一帧没有保留价值。
class VisualSnapshotPusher {
  /// 推帧的**间隔**（默认 1 Hz）。
  ///
  /// ⚠️ **1 Hz 是「够用」的档位，不是「省电」的档位** ⇒ ⇒ 真机上前台
  /// 1 Hz 会持续耗电 ⇒ ⇒ 调用方要能停（[stop]）。
  static const Duration defaultInterval = Duration(seconds: 1);

  /// 端脑那个面（**admin 门**）。
  static const String endpoint = '/api/telencephalon/visual-qa/snapshot';

  final Future<Uint8List> Function() _grabFrame;
  final Future<Map<String, dynamic>> Function(Map<String, dynamic> body) _post;
  final String _cameraId;
  final Duration _interval;

  Timer? _timer;
  bool _pushing = false;
  int _pushed = 0;
  int _failed = 0;
  String? _lastError;

  VisualSnapshotPusher({
    required this._grabFrame,
    required this._post,
    this._cameraId = 'mobile-camera',
    this._interval = defaultInterval,
  });

  bool get isPushing => _pushing;

  /// 成功推过几帧。
  int get pushedCount => _pushed;

  /// 失败过几帧（**不许静默** ⇒ ⇒ 调用方要能看见）。
  int get failedCount => _failed;

  /// 最近一次失败的原因（**失败要说真话**）。
  String? get lastError => _lastError;

  /// 开始按节拍推帧。
  ///
  /// ⚠️ **幂等**：已经在推就直接返回 ⇒ ⇒ 重复调用**不会**起两个定时器
  /// （两个定时器 ⇒ 同一帧推两遍 ⇒ 白耗电 ＋ 白占带宽）。
  void start() {
    if (_pushing) return;
    _pushing = true;
    _timer = Timer.periodic(_interval, (_) => _pushOnce());
  }

  /// 停止推帧。
  void stop() {
    _timer?.cancel();
    _timer = null;
    _pushing = false;
  }

  /// 推**一次**（供「立刻推一帧」那种用法）。
  ///
  /// ⚠️ **失败不抛**：推帧是**后台节拍**上的事 ⇒ ⇒ 抛出去会把调用方
  /// 的流程带崩 ⇒ ⇒ 但**必须记下来**（[lastError]／[failedCount]）
  /// ⇒ ⇒ 不许静默。
  Future<bool> pushOnce() => _pushOnce();

  Future<bool> _pushOnce() async {
    try {
      final bytes = await _grabFrame();
      if (bytes.isEmpty) {
        _failed += 1;
        _lastError = 'captured frame is empty';
        return false;
      }
      await _post(<String, dynamic>{
        'camera_id': _cameraId,
        'format': 'image/jpeg',
        'data_b64': base64Encode(bytes),
        'captured_at': DateTime.now().toUtc().toIso8601String(),
      });
      _pushed += 1;
      _lastError = null;
      return true;
    } catch (e) {
      // ⚠️ **失败长得像成功**的那一族 ⇒ ⇒ 记下来，不静默。
      _failed += 1;
      _lastError = e.toString();
      return false;
    }
  }

  void dispose() {
    stop();
  }
}

/// 从 [CameraController] 取一帧**字节**。
///
/// ⚠️ **为什么不是「文件路径」**：相机插件的 `takePicture()` 给的是**文件**
/// ⇒ ⇒ 那个文件对端脑**没有用**（端脑要的是**字节** ⇒ ⇒ base64）⇒ ⇒
/// 这一步把文件**读成字节**。
///
/// ⚠️ **相机没初始化 ⇒ ⇒ 抛**（不是返空帧）⇒ ⇒ 推帧器会记下失败
/// ⇒ ⇒ 不静默。
Future<Uint8List> grabFrameBytesFrom(CameraController? controller) async {
  if (controller == null || !controller.value.isInitialized) {
    throw StateError('camera not initialized');
  }
  final file = await controller.takePicture();
  return File(file.path).readAsBytes();
}
