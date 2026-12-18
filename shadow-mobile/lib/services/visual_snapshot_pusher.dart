import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

/// **把摄像头最新一帧推进大脑**（2026-11-18 这一刀）。
///
/// ## 为什么是这一格
///
/// 大脑那一侧已经就位：`POST /api/encephalon/visual-qa/snapshot`
/// （**admin 门** ＋ **latest-wins** 槽）＋ 视觉问答那一档会**取那一帧**
/// 装进 A2A 的 Data part ⇒ ⇒ 枕叶的 skill 从 parts 里解出帧。
///
/// ⇒ ⇒ 缺的就是**这一半**：**有人把帧推进去** ⇒ ⇒ 没有它，大脑那边
/// 的槽**永远是空的** ⇒ ⇒ 问答只能说「还没收到任何帧」。
///
/// ## ⚠️ 节奏由**生产端**决定
///
/// 大脑的 `VisualQA` 是**一次性**问答（「摄像头**现在**看到了什么」）
/// ⇒ ⇒ 没有任务号 ⇒ ⇒ 这里**按自己的节拍**推（默认 1 Hz）⇒ ⇒ 问答那一刻
/// 取到的就是「现在」⇒ ⇒ 上一帧没有保留价值。
class VisualSnapshotPusher {
  /// 推帧的**间隔**（默认 1 Hz）。
  ///
  /// ⚠️ **1 Hz 是「够用」的档位，不是「省电」的档位** ⇒ ⇒ 真机上前台
  /// 1 Hz 会持续耗电 ⇒ ⇒ 调用方要能停（[stop]）。
  static const Duration defaultInterval = Duration(seconds: 1);

  /// 大脑那个面（**admin 门**）。
  static const String endpoint = '/api/encephalon/visual-qa/snapshot';

  final Future<Uint8List> Function() _grabFrame;
  final Future<Map<String, dynamic>> Function(Map<String, dynamic> body) _post;
  final String _cameraId;
  final Duration _interval;

  Timer? _timer;
  bool _pushing = false;
  int _pushed = 0;
  int _failed = 0;
  String? _lastError;

  /// **推成功过一帧** ⇒ ⇒ 界面可以说「采集中」。
  ///
  /// ⚠️ **为什么要有这一格**（2026-12-18 这一刀）：**推帧器是唯一知道
  /// 「帧到底到没到大脑」的那一档** ⇒ ⇒ 界面不许自己猜（「摄像头就绪」
  /// **不等于**「大脑看得见」）⇒ ⇒ 推成功了才许说「采集中」。
  ///
  /// ⚠️ **参数＝已经推成功的帧数**（不是 bool）⇒ ⇒ 调用方能分得清
  /// 「第一帧到了」与「又到了一帧」。
  void Function(int pushedCount)? onDelivered;

  /// **推帧失败** ⇒ ⇒ **失败要说真话**（界面要看得见 ⇒ ⇒ 不许静默）。
  void Function(String error)? onFailed;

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
      // ⚠️ **报出去**（2026-12-18 这一刀）—— 帧**真的**到了大脑 ⇒ ⇒
      // ⇒ 界面才许说「采集中」⇒ ⇒ 「摄像头就绪」与「大脑看得见」**不再
      // ⇒ ⇒ 同形**（失败长得像成功那一族）。
      onDelivered?.call(_pushed);
      return true;
    } catch (e) {
      // ⚠️ **失败长得像成功**的那一族 ⇒ ⇒ 记下来，不静默。
      _failed += 1;
      _lastError = e.toString();
      // ⚠️ **也说出去**（不许只记在计数器里 ⇒ ⇒ 界面看不见）。
      onFailed?.call(_lastError!);
      return false;
    }
  }

  void dispose() {
    stop();
  }
}

/// ⚠️ **取帧那一半住在采集器上**（2026-12-17 这一刀）—— 以前这里是
/// 一个自由函数 [`grabFrameBytesFrom`] ⇒ ⇒ 谁都能自己去 `takePicture()`
/// ⇒ ⇒ 同一颗相机上**两个取帧者**撞车 ⇒ ⇒ 后到那个抛 `CameraException`
/// ⇒ ⇒ **失败长得像成功**（帧没到，用户只看到大脑说「还没有帧」）。
///
/// ⇒ ⇒ 现在**只有一个**入口（`VideoFrameCollector.grabFrameBytes`）
/// ⇒ ⇒ 它**串行**（一个拍完下一个才拍）⇒ ⇒ 推帧器／VAD 采集／按需取帧
/// 三家**共用一条队列** ⇒ ⇒ 不再自己人挤自己人。
