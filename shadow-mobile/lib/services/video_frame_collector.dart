import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart' show debugPrint;
import 'package:permission_handler/permission_handler.dart';

import 'error_reporter.dart';

/// **采集器开不起来的原因**（2026-11-18 这一刀）。
///
/// ⚠️ **为什么要分档**（这一族的老教训：失败长得像成功）：以前这个采集器
/// 的 `initialize()` 只回 **bool** ⇒ ⇒ 「相机权限被拒」与「这台设备没摄像头」
/// 与「相机初始化失败」**长得一模一样** ⇒ ⇒ 调用方只能说「开不了」⇒ ⇒
/// 用户不知道该去**设置里授权**还是**换设备** ⇒ ⇒ 现在**各有各的一档**。
/// **谁占着这颗相机**（2026-11-23 这一刀）。
///
/// ⚠️ **手机上相机是**独占**资源** —— 聊天自视要**前置**，监控要**后摄**
/// ⇒ ⇒ 两颗镜头**不能并存** ⇒ ⇒ 于是一方要用 ⇒ ⇒ 另一方就得**让**
/// ⇒ ⇒ 而「让」这件事**必须留痕**（不然界面看着正常、实际镜头已经转了
/// ⇒ ⇒ **失败长得像成功**）。
enum CameraHolder {
  /// 聊天自视（前置）。
  chat,

  /// 视觉监控（后摄）。
  monitor,

  /// **视觉一次性问答**（后摄）—— 大脑问设备要一帧的那一次（2026-12-17）。
  ///
  /// ⚠️ **为什么单独一档**：它是**一次性的**（拍一帧就还）⇒ ⇒ 不能跟
  /// 「聊天自视」那一档混（那一档是**常驻**的）⇒ ⇒ 混了 ⇒ ⇒ 用户开着
  /// 自视时按需取帧会把**他的自视**顶掉 ⇒ ⇒ 界面看着没变、镜头已经转了
  /// ⇒ ⇒ 失败长得像成功。
  visualQa,
}

/// **相机占位账本**（纯记账 ⇒ ⇒ **不碰相机** ⇒ ⇒ 单测里能造）。
///
/// ⚠️ **为什么单独一个类**：相机本体在单测里造不出来（要平台通道、要真摄像头）
/// ⇒ ⇒ 而「**谁占着／谁被顶掉了／顶掉了要不要还原**」这一格**是纯逻辑**
/// ⇒ ⇒ 把它摘出来 ⇒ ⇒ 那一格**可测**（不用真的开相机）。
class CameraLease {
  CameraHolder? _holder;
  CameraHolder? _displaced;

  /// **现在谁占着**（null ＝ 没人占）。
  CameraHolder? get holder => _holder;

  /// **上一次顶掉了谁**（null ＝ 没顶掉过）⇒ ⇒ 调用方要**显式记账**。
  CameraHolder? get displaced => _displaced;

  /// **占**（原来占的人**不同** ⇒ ⇒ 那就是**顶掉** ⇒ ⇒ 记下来）。
  void claim(CameraHolder holder) {
    if (_holder != holder) _displaced = _holder;
    _holder = holder;
  }

  /// **放** —— ⚠️ **只放「自己占的」**（别人占的**不碰**：碰了＝把别人的监控弄死）
  /// ⇒ ⇒ 返回**被顶掉的那一档**（若有）⇒ ⇒ 调用方**据此还原**
  /// ⇒ ⇒ 不还原 ⇒ ⇒ 聊天那一路「界面还开着视频、相机却没了」（静默死掉）。
  CameraHolder? release(CameraHolder holder) {
    if (_holder != holder) return null;
    final CameraHolder? displaced = _displaced;
    _holder = null;
    _displaced = null;
    return displaced;
  }

  /// **收摊**（相机真被释放了 ⇒ ⇒ 账也清干净）。
  void clear() {
    _holder = null;
    _displaced = null;
  }
}

/// **这一档开不起来时的**人话**（2026-12-17 这一刀）——
///
/// ⚠️ **为什么住在采集器这一层**：它才有那个枚举 ⇒ ⇒ 「权限被拒」与
/// 「没摄像头」与「没那颗镜头」与「被别人占着」**各有各的一档真话**
/// ⇒ ⇒ 一处实现 ⇒ ⇒ 监控那一格与视觉问答那一格**说同一句话**
/// ⇒ ⇒ 不会两处各写各的、慢慢漂成两种口径。
String videoCollectorOpenFailureText(
  VideoCollectorOpenStatus status, {
  String lensHint = '',
}) {
  switch (status) {
    case VideoCollectorOpenStatus.permissionDenied:
      return 'camera permission denied（要引导去设置）';
    case VideoCollectorOpenStatus.noCamera:
      return 'this device has no usable camera';
    case VideoCollectorOpenStatus.noRequestedLens:
      return 'this device has no rear camera$lensHint';
    case VideoCollectorOpenStatus.cameraBusy:
      return 'camera is held by another holder';
    case VideoCollectorOpenStatus.failed:
      return 'camera open failed';
    case VideoCollectorOpenStatus.ok:
      return 'camera open failed';
  }
}

enum VideoCollectorOpenStatus {
  ok,
  /// 相机权限被拒 ⇒ ⇒ **要引导去设置**（重试没用）。
  permissionDenied,
  /// 这台设备**没有**可用摄像头。
  noCamera,
  /// **要的那颗镜头这台设备没有**（例如「监控要后摄」但只有前置）
  /// ⇒ ⇒ **不许拿别的镜头冒充** ⇒ ⇒ 这一档是「要的那颗没有」。
  noRequestedLens,
  /// **相机正被另一档占着**（手机上相机**独占** ⇒ ⇒ 聊天自视与监控**不能并存**）
  /// ⇒ ⇒ 这一档是「**占着**」⇒ ⇒ 调用方要**说真话**（不许静默换镜头）。
  cameraBusy,
  /// 别的失败（初始化失败等）。
  failed,
}

class VideoFrame {
  final String path;
  final DateTime timestamp;

  VideoFrame({required this.path, required this.timestamp});
}

class VideoFrameCollector {
  CameraController? _controller;
  List<CameraDescription>? _cameras;
  int _currentCameraIndex = 0;
  bool _isInitialized = false;
  bool _isCapturing = false;
  bool _isEnabled = false;
  Timer? _captureTimer;

  /// **相机占位账本**（谁占着／谁被顶掉了）⇒ ⇒ **纯逻辑**，不碰相机。
  final CameraLease _lease = CameraLease();
  final List<VideoFrame> _frames = [];

  /// **取帧队列的尾巴**（2026-12-17 这一刀）—— 同一颗相机上**同时只允许
  /// 一个**取帧者。
  ///
  /// ⚠️ **为什么**：相机插件的 `takePicture()` 是**独占**的 ⇒ ⇒ 两个取帧者
  /// （推帧器 1 Hz ＋ VAD 采集 1 Hz ＋ 按需取帧）撞在一起 ⇒ ⇒ 后到那个抛
  /// `CameraException` ⇒ ⇒ **失败长得像成功**（帧没到，用户只看到大脑说
  /// 「还没有帧」，看不到「相机被自己人挤掉了」）。
  ///
  /// ⚠️ **为什么是「队列」而不是「标志位」**：标志位只能**拒绝**后来的那一个
  /// ⇒ ⇒ 那一帧就**丢了** ⇒ ⇒ 队列让后来的那一个**等前一个拍完** ⇒ ⇒
  /// 两边都拿到帧。
  Future<void> _grabTail = Future<void>.value();

  bool get isInitialized => _isInitialized;
  bool get isCapturing => _isCapturing;
  bool get isEnabled => _isEnabled;

  /// ⚠️ **这一格以前在说假话**（2026-11-18 这一刀修的）：它判的是
  /// 「当前索引是不是 0」⇒ ⇒ 而「0」只是 `availableCameras()` 返回顺序里的
  /// **第一个** ⇒ ⇒ **不等于前置镜头** ⇒ ⇒ 于是「镜像」这个判断在某些
  /// 设备上**是反的** ⇒ ⇒ 现在**真的看镜头方向**。
  bool get isMirrored => _currentCameraIndex < (_cameras?.length ?? 0)
      && _cameras![_currentCameraIndex].lensDirection ==
          CameraLensDirection.front;

  /// **当前这颗是不是后摄** —— 监控那一格要的是**后摄**（盯前面的车）。
  bool get isRearFacing => _currentCameraIndex < (_cameras?.length ?? 0)
      && _cameras![_currentCameraIndex].lensDirection ==
          CameraLensDirection.back;

  /// **现在谁占着这颗相机**（null ＝ 没人占）⇒ ⇒ 独占那一格的**真账**。
  CameraHolder? get holder => _lease.holder;

  /// **上一次顶掉了谁**（null ＝ 没顶掉过）⇒ ⇒ 调用方要**显式记账**。
  CameraHolder? get displacedHolder => _lease.displaced;

  int get currentCameraIndex => _currentCameraIndex;
  List<CameraDescription>? get cameras => _cameras;
  List<VideoFrame> get frames => List.unmodifiable(_frames);

  /// **打开相机**（权限 → 清单 → 初始化），**分档**回话。
  ///
  /// ⚠️ **权限必须真申请**（「声明 ≠ 授予」）：本仓自己的 AndroidManifest
  /// 没写 CAMERA（是 camera 插件的清单合并进来的）⇒ ⇒ 合并进来只等于
  /// 「声明」⇒ ⇒ 授予仍然要**运行期**真申请 ⇒ ⇒ 不申请 ⇒ ⇒ 未授权的机器
  /// 上**每一格**都失败（而以前那个 `catch` 会把它吞掉 ⇒ ⇒ 失败长得像
  /// 成功）。
  Future<VideoCollectorOpenStatus> open({
    CameraLensDirection? preferredDirection,
    CameraHolder holder = CameraHolder.chat,
  }) async {
    // ⚠️ **监控优先**（产品口径 2026-11-23：有活要喂 ⇒ ⇒ **后摄优先**）
    // ⇒ ⇒ 聊天那一档**不许**把监控的相机抢回来 ⇒ ⇒ 那一格回 **cameraBusy**
    // ⇒ ⇒ **不许静默换镜头**（那会让监控那一格**静默失帧**）。
    if (_lease.holder == CameraHolder.monitor &&
        holder == CameraHolder.chat) {
      return VideoCollectorOpenStatus.cameraBusy;
    }
    if (_isInitialized) {
      // ⚠️ **已经在开着** ⇒ ⇒ 要的那颗是不是现在那颗？
      // ⇒ ⇒ 是 ⇒ ⇒ 什么都不用做；不是 ⇒ ⇒ **翻过去**（不是重开）。
      if (preferredDirection == null) {
        _lease.claim(holder);
        return VideoCollectorOpenStatus.ok;
      }
      final CameraLensDirection current =
          _currentCameraIndex < (_cameras?.length ?? 0)
              ? _cameras![_currentCameraIndex].lensDirection
              : CameraLensDirection.front;
      if (current == preferredDirection) {
        // ⚠️ **同一颗镜头、换了占的人** ⇒ ⇒ 那也是**顶掉**（要记账）。
        _lease.claim(holder);
        return VideoCollectorOpenStatus.ok;
      }
      // ⚠️ **翻过去**（监控要后摄 ⇒ ⇒ 聊天那一档的前摄**被顶掉**）
      // ⇒ ⇒ 原来占着的那一档**记下来**（后面好**还原**）。
      final VideoCollectorOpenStatus status =
          await switchTo(preferredDirection);
      if (status != VideoCollectorOpenStatus.ok) {
        // ⚠️ **翻不过去 ⇒ ⇒ 相机已经关了** ⇒ ⇒ 账也要清（别留一个假占位）。
        _lease.clear();
        return status;
      }
      _lease.claim(holder);
      return status;
    }

    // ① 权限 —— 「声明 ≠ 授予」。
    var status = await Permission.camera.status;
    if (!status.isGranted) {
      status = await Permission.camera.request();
      if (!status.isGranted) {
        debugPrint('VideoFrameCollector: 相机权限被拒 ⇒ ⇒ 要引导去设置'
            '（重试没有用）');
        ErrorReporter.report(
          tag: 'video_frame_collector',
          error: '相机权限被拒',
        );
        return VideoCollectorOpenStatus.permissionDenied;
      }
    }

    // ② 相机清单
    try {
      _cameras = await availableCameras();
    } catch (e) {
      debugPrint('VideoFrameCollector: availableCameras 失败: $e');
      ErrorReporter.report(
        tag: 'video_frame_collector',
        error: e,
        summary: '读取摄像头清单失败',
      );
      return VideoCollectorOpenStatus.failed;
    }
    if (_cameras == null || _cameras!.isEmpty) {
      debugPrint('VideoFrameCollector: 这台设备没有可用摄像头');
      ErrorReporter.report(
        tag: 'video_frame_collector',
        error: '这台设备没有可用摄像头',
      );
      return VideoCollectorOpenStatus.noCamera;
    }

    // ⚠️ **默认挑「前置」** —— 按**镜头方向**挑（不是按索引 0）
    // ⇒ ⇒ 「前置」不再取决于设备把摄像头排成什么顺序 ⇒ ⇒ `isMirrored`
    //    那一格才是真的。
    // ⚠️ **要哪颗由调用方说**（默认前置 ⇒ ⇒ 聊天自视那一路一个字不用改）
    // ⇒ ⇒ 监控那一格要**后摄**（盯住前面的车 ⇒ ⇒ 得用后摄）。
    _currentCameraIndex = preferredDirection == null
        ? _pickIndex(CameraLensDirection.front)
        : _pickIndex(preferredDirection);
    if (_currentCameraIndex < 0) {
      if (preferredDirection != null) {
        // ⚠️ **要的那颗没有 ⇒ ⇒ 如实说**（不许拿前置冒充后摄
        // ⇒ ⇒ 那是「失败长得像成功」那一族）。
        debugPrint('VideoFrameCollector: 这台设备没有 '
            '${preferredDirection.name} 镜头 ⇒ ⇒ 监控那一格不能用别的顶替');
        ErrorReporter.report(
          tag: 'video_frame_collector',
          error: '这台设备没有 ${preferredDirection.name} 镜头',
        );
        return VideoCollectorOpenStatus.noRequestedLens;
      }
      // 没有前置 ⇒ ⇒ 退而求其次用**第一个**（但**说清**它是什么方向）。
      _currentCameraIndex = 0;
      debugPrint('VideoFrameCollector: 没有前置镜头 ⇒ ⇒ 用第 0 个'
          '（方向：${_cameras![0].lensDirection.name}）');
    }

    _controller = CameraController(
      _cameras![_currentCameraIndex],
      ResolutionPreset.low,
      enableAudio: false,
    );
    try {
      await _controller!.initialize();
    } catch (e) {
      debugPrint('VideoFrameCollector: 相机初始化失败: $e');
      ErrorReporter.report(
        tag: 'video_frame_collector',
        error: e,
        summary: '初始化相机失败',
      );
      _controller = null;
      return VideoCollectorOpenStatus.failed;
    }
    _isInitialized = true;
    _isEnabled = true;
    _lease.clear();
    _lease.claim(holder);
    return VideoCollectorOpenStatus.ok;
  }

  /// **开前置**（聊天自视那一档）。
  ///
  /// ⚠️ **为什么单开一个方法**（而不是让调用方写 `preferredDirection: front`）：
  /// ⇒ ⇒ 镜头词汇**归采集器** ⇒ ⇒ 调用方不必 import camera 插件 ⇒ ⇒ **一处**规矩。
  Future<VideoCollectorOpenStatus> openFront({
    CameraHolder holder = CameraHolder.chat,
  }) async {
    return open(
      preferredDirection: CameraLensDirection.front,
      holder: holder,
    );
  }

  /// **按镜头方向**找索引（找不到 ⇒ −1）。
  int _pickIndex(CameraLensDirection direction) {
    final cameras = _cameras;
    if (cameras == null) return -1;
    for (var i = 0; i < cameras.length; i++) {
      if (cameras[i].lensDirection == direction) return i;
    }
    return -1;
  }

  /// **老接口**（回 bool）—— 保留给不想分档的调用方。
  ///
  /// ⚠️ **新代码请用 [open]**：这个 bool 把「权限被拒」与「没摄像头」与
  /// 「初始化失败」**压成一档** ⇒ ⇒ 那正是「失败长得像成功」的那一族。
  Future<bool> initialize() async {
    final status = await open();
    return status == VideoCollectorOpenStatus.ok;
  }

  /// **串行取一帧**（2026-12-17 这一刀）—— 同一颗相机上**同时只允许一个**
  /// 取帧者。
  ///
  /// ⚠️ **失败要出声**：相机没初始化 ⇒ ⇒ **抛**（不是返空帧）⇒ ⇒ 调用方
  /// 把它记成失败 ⇒ ⇒ 不静默。
  Future<String> grabFramePath() {
    final Completer<String> completer = Completer<String>();
    _grabTail = _grabTail.then((_) async {
      try {
        final CameraController? controller = _controller;
        if (controller == null || !controller.value.isInitialized) {
          throw StateError('camera not initialized');
        }
        final file = await controller.takePicture();
        completer.complete(file.path);
      } catch (e, s) {
        completer.completeError(e, s);
      }
    });
    return completer.future;
  }

  /// **取一帧的字节**（推帧器／按需取帧用）。
  ///
  /// ⚠️ **为什么读成字节而不是给路径**：大脑要的是**字节** ⇒ ⇒ base64
  /// ⇒ ⇒ 那个文件对大脑**没有用**。
  Future<Uint8List> grabFrameBytes() async {
    final String path = await grabFramePath();
    return File(path).readAsBytes();
  }

  Future<void> startCapturing() async {
    if (!_isInitialized || _isCapturing) return;

    _frames.clear();
    _isCapturing = true;

    _captureTimer = Timer.periodic(
      const Duration(seconds: 1),
      (_) => _captureFrame(),
    );
  }

  Future<void> _captureFrame() async {
    if (!_isCapturing || _controller == null) return;

    try {
      // ⚠️ **走串行那一条**（2026-12-17 这一刀）—— 这一格与推帧器、
      // 按需取帧**共用一颗相机** ⇒ ⇒ `takePicture()` 是**独占**的 ⇒ ⇒
      // 两个取帧者撞车 ⇒ ⇒ 后到那个抛异常 ⇒ ⇒ **失败长得像成功**。
      final String path = await grabFramePath();
      _frames.add(VideoFrame(path: path, timestamp: DateTime.now()));
    } catch (e) {
      // ⚠️ **失败要出声**（2026-11-18 这一刀）：以前这里是**空的 catch**
      // ⇒ ⇒ 「抓帧失败」与「抓帧成功但画面是黑的」**长得一模一样**
      // ⇒ ⇒ 失败长得像成功 ⇒ ⇒ 现在至少**说一声**。
      debugPrint('VideoFrameCollector: 抓帧失败（跳过这一帧）: $e');
      ErrorReporter.report(
        tag: 'video_frame_collector',
        error: e,
        summary: '抓帧失败（跳过这一帧）',
      );
    }
  }

  Future<List<VideoFrame>> stopCapturing() async {
    if (!_isCapturing) return [];

    _captureTimer?.cancel();
    _captureTimer = null;
    _isCapturing = false;

    return List.unmodifiable(_frames);
  }

  Future<void> switchCamera() async {
    if (_cameras == null || _cameras!.length < 2) return;

    // ⚠️ **换到「另一个方向」**（2026-11-18 这一刀）：以前是索引 +1 ⇒ ⇒
    // 设备把摄像头排成「前置、前置、后置」时 ⇒ ⇒ 连按两下**还在前置**
    // ⇒ ⇒ 「翻转」那一格**没翻过去** ⇒ ⇒ 现在**先找另一个方向的**那一台
    // ⇒ ⇒ 找不到（同方向只有一台）才退回索引 +1。
    final CameraLensDirection currentDirection =
        _cameras![_currentCameraIndex].lensDirection;
    final CameraLensDirection otherDirection =
        currentDirection == CameraLensDirection.front
            ? CameraLensDirection.back
            : CameraLensDirection.front;
    int next = _pickIndex(otherDirection);
    if (next < 0) {
      next = (_currentCameraIndex + 1) % _cameras!.length;
    }
    _currentCameraIndex = next;

    await _controller?.dispose();

    _controller = CameraController(
      _cameras![_currentCameraIndex],
      ResolutionPreset.low,
      enableAudio: false,
    );

    try {
      await _controller!.initialize();
    } catch (e) {
      debugPrint('VideoFrameCollector: 切换后初始化失败: $e');
      ErrorReporter.report(
        tag: 'video_frame_collector',
        error: e,
        summary: '切换镜头后初始化失败',
      );
    }
  }

  /// **翻到指定方向的那颗**（监控要后摄 ⇒ ⇒ 这里就是「翻到后摄」）。
  ///
  /// ⚠️ **要的那颗没有 ⇒ ⇒ 如实说**（[VideoCollectorOpenStatus.noRequestedLens]）
  /// ⇒ ⇒ **不许**拿别的镜头顶替（顶替＝喂进去的帧是错的 ⇒ ⇒ 失败长得像成功）。
  Future<VideoCollectorOpenStatus> switchTo(
    CameraLensDirection direction,
  ) async {
    final int next = _pickIndex(direction);
    if (next < 0) {
      debugPrint('VideoFrameCollector: 这台设备没有 ${direction.name} 镜头');
      ErrorReporter.report(
        tag: 'video_frame_collector',
        error: '这台设备没有 ${direction.name} 镜头',
      );
      return VideoCollectorOpenStatus.noRequestedLens;
    }
    if (next == _currentCameraIndex &&
        _controller != null &&
        _controller!.value.isInitialized) {
      return VideoCollectorOpenStatus.ok;
    }
    final int previous = _currentCameraIndex;
    _currentCameraIndex = next;
    await _controller?.dispose();
    _controller = CameraController(
      _cameras![next],
      ResolutionPreset.low,
      enableAudio: false,
    );
    try {
      await _controller!.initialize();
      return VideoCollectorOpenStatus.ok;
    } catch (e) {
      debugPrint('VideoFrameCollector: 切到 ${direction.name} 后初始化失败: $e');
      ErrorReporter.report(
        tag: 'video_frame_collector',
        error: e,
        summary: '切到 ${direction.name} 后初始化失败',
      );
      _controller = null;
      _isInitialized = false;
      _currentCameraIndex = previous;
      return VideoCollectorOpenStatus.failed;
    }
  }

  void setEnabled(bool enabled) {
    _isEnabled = enabled;
  }

  CameraController? get controller => _controller;

  /// **把相机还回去**（没活干的时候 ⇒ ⇒ 不占着镜头）。
  ///
  /// ⚠️ **为什么不是 `dispose()`**：那个会把采集器整个收摊（连镜头清单
  /// 都扔）⇒ ⇒ 监控那一格只是「暂时没活」⇒ ⇒ 镜头要**留着**（省一次
  /// `availableCameras()`）。
  /// ⚠️ **只释放「自己占的」** —— 别人占的**不碰**（碰了＝把别人的监控弄死）
  /// ⇒ ⇒ 返回 null ＝「不是我的，我没动」。
  ///
  /// ⚠️ **返回被顶掉的那一档**（若有）⇒ ⇒ 调用方**据此还原**
  /// ⇒ ⇒ 不还原 ⇒ ⇒ 聊天那一路「界面还开着视频、相机却没了」（**静默死掉**）。
  Future<CameraHolder?> releaseCamera({
    CameraHolder holder = CameraHolder.monitor,
  }) async {
    if (_lease.holder != holder) return null;
    final CameraHolder? displaced = _lease.release(holder);
    await stopCapturing();
    await _controller?.dispose();
    _controller = null;
    _isInitialized = false;
    _isEnabled = false;
    return displaced;
  }

  Future<void> dispose() async {
    await stopCapturing();
    await _controller?.dispose();
    _controller = null;
    _isInitialized = false;
    _isEnabled = false;
    _lease.clear();
  }
}
