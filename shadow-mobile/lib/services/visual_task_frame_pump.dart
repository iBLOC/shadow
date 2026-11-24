import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

/// **端脑那边的一个视觉监控任务**（手机这一侧的最小投影）。
///
/// ⚠️ **字段名逐字照**端脑 `src/visual_task/store.rs` 的 `VisualTask`
/// ⇒ ⇒ `id` / `status` / `frame_source_url` ⇒ ⇒ 解析不出来就**老实说解析
/// 不出来** ⇒ ⇒ 不许拿默认值糊过去。
class VisualTaskRef {
  final String id;
  final String status;
  final String frameSourceUrl;

  const VisualTaskRef({
    required this.id,
    required this.status,
    required this.frameSourceUrl,
  });

  /// 从端脑那一行 JSON 投影成这一格（**字段名逐字**）。
  ///
  /// ⚠️ **id 缺失 ⇒ ⇒ 返回 null**（那一行不是任务 ⇒ ⇒ 调用方丢掉它）
  /// ⇒ ⇒ 不许拿空串顶替（空串会变成一条「推给空 id 的帧」）。
  static VisualTaskRef? fromJson(Map<String, dynamic> json) {
    final Object? id = json['id'];
    if (id is! String || id.isEmpty) return null;
    final Object? status = json['status'];
    final Object? url = json['frame_source_url'];
    return VisualTaskRef(
      id: id,
      status: status is String ? status : '',
      frameSourceUrl: url is String ? url : '',
    );
  }

  /// **还在跑吗** —— ⚠️ 端脑 `VisualTaskStatus` **没有** `rename_all`
  /// ⇒ ⇒ 字面量就是 `Running` / `Stopped` / `Failed`（**不是** `running`）。
  bool get isRunning => status == 'Running';

  /// **手机能喂吗** —— ⚠️ **只有 `local://` 有投递地址**
  /// （端脑 `src/visual_task/frame_sources.rs` 的 `local_delivery_id`
  /// ⇒ ⇒ `http://` / `rtsp://` / `a2a://` / `zenoh://` **都没有**）
  /// ⇒ ⇒ 喂了也是 409「no push target」⇒ ⇒ **不喂**。
  bool get isFeedable =>
      isRunning && frameSourceUrl.trim().toLowerCase().startsWith('local://');
}

/// **一拍**的结果（判据要看得见这一拍干了什么）。
class VisualTaskPumpTick {
  /// 这一拍**有没有活**（有可喂的任务）。
  final bool hasWork;

  /// 这一拍认出来的**可喂任务 id**（逐字）。
  final List<String> feedableTaskIds;

  /// 推成功了几帧（**按任务数**算，不是按帧数）。
  final int pushed;

  /// 推失败了几帧（**按任务数**算）。
  final int failed;

  /// 这一拍**取到几字节**（0 ⇒ ⇒ 没取到）。
  final int frameBytes;

  /// 这一拍的**真话**（没有 ⇒ ⇒ 一切正常）。
  final String? error;

  const VisualTaskPumpTick({
    required this.hasWork,
    required this.feedableTaskIds,
    required this.pushed,
    required this.failed,
    required this.frameBytes,
    this.error,
  });
}

/// **开相机的结果**（成功／失败的真话／**顶掉了谁**）。
///
/// ⚠️ **「顶掉了谁」也要回来** ⇒ ⇒ 顶掉是**一件发生过的事**
/// ⇒ ⇒ 不许只在别处悄悄发生 ⇒ ⇒ 那一档**必须能记账**（不许静默）。
class CameraOpenOutcome {
  /// 开成了吗。
  final bool ok;

  /// 没开成的**真话**（null ＝ 开成了）。
  final String? error;

  /// **顶掉了谁**（null ＝ 没顶掉谁）。
  final String? displaced;

  const CameraOpenOutcome({
    required this.ok,
    this.error,
    this.displaced,
  });

  const CameraOpenOutcome.success({this.displaced}) : ok = true, error = null;

  const CameraOpenOutcome.failure(String this.error)
      : ok = false,
        displaced = null;
}

/// **视觉监控那一格的手机侧泵**（2026-11-23 这一刀）。
///
/// ## 这一格补的是哪一块
///
/// 端脑那边（上一刀）已经有了：agent 铸 `local://<uuid>` 活源 ⇒ ⇒ 服务端
/// 按 **task id** 收帧 ⇒ ⇒ 客户端**只认 task id**（投递地址不泄漏成契约）。
///
/// ⇒ ⇒ 缺的就是**这一半**：**有人按 task id 把帧送过去** ⇒ ⇒ 没有它，
/// 端脑那边的槽**永远是空的** ⇒ ⇒ 「盯着前面的车」那一档**永远没有画面**。
///
/// ## 三条规矩（这一族的教训）
///
/// ❶ **没任务就不取帧** —— 闲时**不开相机**（省电）⇒ ⇒ 「没接上」不是失败，
///    是**无活可干** ⇒ ⇒ 但**要记账**（不许静默）。
/// ❷ **一帧喂多个任务** —— 1 Hz 取**一次**帧 ⇒ ⇒ 推给**所有**可喂任务
///    ⇒ ⇒ 相机在手机上**独占**（两颗镜头不能并存）⇒ ⇒ 多任务不能各要各的帧。
/// ❸ **一个任务推失败不牵连别的** —— 但**必须记账**（[failedCount]／
///    [lastError]）⇒ ⇒ 不许静默。
class VisualTaskFramePump {
  /// **列任务**（端脑那张公开面）。
  final Future<List<VisualTaskRef>> Function() listTasks;

  /// **取一帧字节**（相机没开 ⇒ ⇒ 抛 ⇒ ⇒ 这一拍记失败）。
  final Future<Uint8List> Function() grabFrame;

  /// **按 task id 推一帧**。
  final Future<Map<String, dynamic>> Function(
    String taskId,
    Map<String, dynamic> body,
  ) pushFrame;

  /// **开（或翻到）监控要的那颗相机** ⇒ ⇒ 回结果（成功／失败真话／**顶掉了谁**）。
  final Future<CameraOpenOutcome> Function() openCamera;

  /// **把相机还回去**（没活干时）。
  final Future<void> Function() releaseCamera;

  /// **有活时的节拍**（默认 1 Hz —— 端脑那边 `MAX_FRAMES_PER_TASK` 也是
  /// 按 1 Hz 估的 24 小时 ⇒ ⇒ 两边同一个节拍 ⇒ ⇒ 帧不会攒）。
  final Duration activeInterval;

  /// **没活时的节拍**（默认 3 s）⇒ ⇒ 闲时不快轮询（省电）。
  final Duration idleInterval;

  /// **相机 id**（进 body 的 `camera_id`）。
  final String cameraId;

  Timer? _timer;
  bool _running = false;
  bool _cameraHeld = false;
  bool _lastTickHadWork = false;

  int _pushed = 0;
  int _failed = 0;
  int _idleTicks = 0;
  int _listErrors = 0;
  int _frameErrors = 0;
  int _cameraErrors = 0;
  int _displaced = 0;
  String? _lastDisplaced;
  String? _lastError;
  List<String> _lastFeedableTaskIds = <String>[];

  VisualTaskFramePump({
    required this.listTasks,
    required this.grabFrame,
    required this.pushFrame,
    required this.openCamera,
    required this.releaseCamera,
    this.activeInterval = const Duration(seconds: 1),
    this.idleInterval = const Duration(seconds: 3),
    this.cameraId = 'mobile-rear-camera',
  });

  bool get isRunning => _running;
  int get pushedCount => _pushed;
  int get failedCount => _failed;
  int get idleTicks => _idleTicks;
  int get listErrors => _listErrors;
  int get frameErrors => _frameErrors;
  int get cameraErrors => _cameraErrors;

  /// **顶掉过几档**（手机相机独占 ⇒ ⇒ 监控那一档一开，聊天那一档的前摄就被顶走）
  /// ⇒ ⇒ **顶掉是发生过的事** ⇒ ⇒ 必须**记账**（不许静默）。
  int get displacedCount => _displaced;

  /// **上一次顶掉了谁**（null ＝ 没顶掉过）。
  String? get lastDisplaced => _lastDisplaced;
  String? get lastError => _lastError;
  List<String> get lastFeedableTaskIds =>
      List<String>.unmodifiable(_lastFeedableTaskIds);

  /// **起泵**（幂等 —— 重复 start **不起两个定时器** ⇒ ⇒ 同一帧推两遍
  /// ＝ 白耗电 ＋ 白占带宽）。
  void start() {
    if (_running) return;
    _running = true;
    _schedule();
  }

  /// **停泵**（并把相机还回去）。
  Future<void> stop() async {
    _running = false;
    _timer?.cancel();
    _timer = null;
    await _releaseCameraIfHeld();
  }

  /// **收摊**。
  Future<void> dispose() async {
    await stop();
  }

  void _schedule() {
    _timer?.cancel();
    _timer = Timer(_nextInterval, () async {
      await tick();
      if (_running) _schedule();
    });
  }

  Duration get _nextInterval =>
      _lastTickHadWork ? activeInterval : idleInterval;

  /// **跑一拍**（判据直接调它 ⇒ ⇒ 不用等定时器 ⇒ ⇒ 读数不靠等）。
  Future<VisualTaskPumpTick> tick() async {
    // ❶ **列任务** —— 任务 id 怎么送达手机：**轮询端脑那张公开面**
    // ⇒ ⇒ **不解析 agent 的散文回复**（那是给眼睛看的，不是给机器用的）。
    List<VisualTaskRef> tasks;
    try {
      tasks = await listTasks();
    } catch (e) {
      _listErrors += 1;
      _lastError = 'list visual tasks failed: $e';
      return VisualTaskPumpTick(
        hasWork: false,
        feedableTaskIds: <String>[],
        pushed: 0,
        failed: 0,
        frameBytes: 0,
        error: _lastError,
      );
    }

    final List<VisualTaskRef> feedable = tasks
        .where((VisualTaskRef t) => t.isFeedable)
        .toList(growable: false);
    _lastFeedableTaskIds =
        feedable.map((VisualTaskRef t) => t.id).toList(growable: false);

    // ❷ **没活 ⇒ ⇒ 不取帧**（省电）⇒ ⇒ 但**要记账**。
    if (feedable.isEmpty) {
      _lastTickHadWork = false;
      _idleTicks += 1;
      await _releaseCameraIfHeld();
      return VisualTaskPumpTick(
        hasWork: false,
        feedableTaskIds: _lastFeedableTaskIds,
        pushed: 0,
        failed: 0,
        frameBytes: 0,
      );
    }
    _lastTickHadWork = true;

    // ❸ **相机** —— 监控要**后摄**（盯住前面的车 ⇒ ⇒ 得用后摄）
    // ⇒ ⇒ 开不起来 ⇒ ⇒ **说真话**（不许拿前置顶替）。
    final CameraOpenOutcome camera = await openCamera();
    if (!camera.ok) {
      _cameraErrors += 1;
      _lastError = camera.error ?? 'camera open failed';
      return VisualTaskPumpTick(
        hasWork: true,
        feedableTaskIds: _lastFeedableTaskIds,
        pushed: 0,
        failed: 0,
        frameBytes: 0,
        error: camera.error,
      );
    }
    // ⚠️ **顶掉了谁** ⇒ ⇒ **记账**（不静默）⇒ ⇒ 顶掉是「发生过的事」。
    String? cameraNote;
    if (camera.displaced != null) {
      _displaced += 1;
      _lastDisplaced = camera.displaced;
      cameraNote = 'camera displaced ${camera.displaced}';
      _lastError = cameraNote;
    }
    _cameraHeld = true;

    // ❹ **取一帧**（**只取一次** ⇒ ⇒ 一帧喂所有任务）。
    Uint8List bytes;
    try {
      bytes = await grabFrame();
    } catch (e) {
      _frameErrors += 1;
      _lastError = 'grab frame failed: $e';
      return VisualTaskPumpTick(
        hasWork: true,
        feedableTaskIds: _lastFeedableTaskIds,
        pushed: 0,
        failed: 0,
        frameBytes: 0,
        error: _lastError,
      );
    }
    if (bytes.isEmpty) {
      _frameErrors += 1;
      _lastError = 'captured frame is empty';
      return VisualTaskPumpTick(
        hasWork: true,
        feedableTaskIds: _lastFeedableTaskIds,
        pushed: 0,
        failed: 0,
        frameBytes: 0,
        error: _lastError,
      );
    }

    // ⚠️ **body 形状逐字照**端脑 `VisualSnapshotFrame`
    // ⇒ ⇒ `camera_id` / `format` / `data_b64` / `captured_at`。
    final Map<String, dynamic> body = <String, dynamic>{
      'camera_id': cameraId,
      'format': 'image/jpeg',
      'data_b64': base64Encode(bytes),
      'captured_at': DateTime.now().toUtc().toIso8601String(),
    };

    // ❺ **喂** —— 一个任务失败**不牵连**别的 ⇒ ⇒ 但**记账**。
    int pushed = 0;
    int failed = 0;
    for (final VisualTaskRef task in feedable) {
      try {
        await pushFrame(task.id, body);
        pushed += 1;
        _pushed += 1;
      } catch (e) {
        failed += 1;
        _failed += 1;
        _lastError = 'push frame to task ${task.id} failed: $e';
      }
    }
    // ⚠️ **成功那一拍不许把「顶掉了谁」顺手清掉** —— 那一格也是**发生过的事**
    // ⇒ ⇒ 成功只清「上一拍的错」，**不清这一拍的顶掉记录**。
    if (failed == 0) _lastError = cameraNote;

    return VisualTaskPumpTick(
      hasWork: true,
      feedableTaskIds: _lastFeedableTaskIds,
      pushed: pushed,
      failed: failed,
      frameBytes: bytes.length,
      error: failed == 0 ? null : _lastError,
    );
  }

  Future<void> _releaseCameraIfHeld() async {
    if (!_cameraHeld) return;
    _cameraHeld = false;
    try {
      await releaseCamera();
    } catch (e) {
      _cameraErrors += 1;
      _lastError = 'release camera failed: $e';
    }
  }
}
