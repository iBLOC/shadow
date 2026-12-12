import 'package:flutter/services.dart';

/// 一次「系统权限弹窗申请」的**结果**。
///
/// ⚠️ 为什么要四个字段而不是一个布尔 —— 因为「弹不出来」这件事
/// **必须**与「用户点了拒绝」分得开：
/// - 用户点了拒绝 ⇒ ⇒ 系统框**出现过** ⇒ ⇒ 下次还能弹 ⇒ ⇒ 留在原地就行；
/// - 系统拒绝再弹 ⇒ ⇒ 压根没弹 ⇒ ⇒ 只能去系统设置页 ⇒ ⇒ **没得选**。
///
/// ⇒ ⇒ 两者混成一个布尔 ⇒ ⇒ 用户点了「拒绝」我们却把他送去系统设置页
/// ⇒ ⇒ 那是「失败长得像成功」的近亲（**做错的事长得像做对的事**）。
class PermissionRequestOutcome {
  /// 用户批了没。
  final bool granted;

  /// **系统框到底弹了没有**。
  final bool dialogShown;

  /// 系统**拒绝再弹**（用户拒绝过两次 / 勾了「不再询问」/ iOS 上拒绝过一次）。
  final bool permanentlyDenied;

  /// 这次请求被**后一次**顶掉了 ⇒ ⇒ 这次压根没走到用户面前。
  ///
  /// ⚠️ 必须单独标出来：顶掉 ≠ 「系统拒绝再弹」
  /// ⇒ ⇒ 混为一谈 ⇒ ⇒ 用户会被莫名送去系统设置页。
  final bool superseded;

  const PermissionRequestOutcome({
    required this.granted,
    required this.dialogShown,
    required this.permanentlyDenied,
    required this.superseded,
  });

  /// 「什么都没发生」（通道不在 / 调用失败 / 能力不认识）。
  ///
  /// ⚠️ 保守起见当作「弹不出来」⇒ ⇒ 界面会退到系统设置页
  /// ⇒ ⇒ 这是**唯一**不会把用户带偏的默认（宁可多走一步，不撒谎）。
  const PermissionRequestOutcome.unavailable()
      : granted = false,
        dialogShown = false,
        permanentlyDenied = false,
        superseded = false;

  /// 从原生回的 Map 还原 —— 字段名与 Kotlin / Swift 侧**一字不差**。
  factory PermissionRequestOutcome.fromMap(Map<Object?, Object?> raw) {
    bool flag(String key) => raw[key] == true;
    return PermissionRequestOutcome(
      granted: flag('granted'),
      dialogShown: flag('dialogShown'),
      permanentlyDenied: flag('permanentlyDenied'),
      superseded: flag('superseded'),
    );
  }

  /// 「弹不出来」⇒ ⇒ 只能退到系统设置页。
  bool get needsSystemSettings =>
      !granted && !dialogShown && !superseded;
}

/// **设备数据通道** —— 与 Kotlin 侧 `DeviceDataBridge` 对话。
///
/// ## 边界（很重要）
///
/// 这一层**只做数据搬运**：Dart 问「给我这个时间窗内的日历」，
/// Kotlin 去问 Android 的 `CalendarContract`，把结果搬回来。
///
/// ⚠️ **授权判定不在这里** —— 在两处，且都在 Dart 侧：
/// 1. 应用层的档位（每次询问 / 完全访问）⇒ 聊天流里的 Allow / Deny 卡片；
/// 2. 系统层的权限（READ_CALENDAR 等）⇒ 用户在系统弹窗里自己批。
///
/// ⇒ ⇒ 但 Kotlin 侧**仍然会自己再查一遍权限**（见 `DeviceDataBridge`）
/// ⇒ ⇒ **Dart 说「有权限」不算数**，原生层没有权限就是拒绝 ⇒ ⇒
/// 这是**fail-closed** 的关键：万一 Dart 侧的判断逻辑出 bug，
/// 原生那道门仍然拦得住。
class DeviceDataChannel {
  static const MethodChannel _channel = MethodChannel(
    'com.ibloc.shadow/device_data',
  );

  /// 原生层把「这个能力没有系统权限」报上来的错误码。
  static const String permissionDeniedCode = 'PERMISSION_DENIED';

  const DeviceDataChannel();

  /// 这个能力在 **OS 层**有没有拿到权限（**只读**，不弹窗）。
  Future<bool> hasOsPermission(String capabilityWire) async {
    try {
      final granted =
          await _channel.invokeMethod<bool>('hasPermission', {
            'capability': capabilityWire,
          }) ??
          false;
      return granted;
    } on MissingPluginException {
      // 原生通道没装（单测 / 裁剪版）⇒ ⇒ 保守：**当作没有**。
      // ⚠️ 宁可界面显示「未授予」，也不要谎称已授予。
      return false;
    } on PlatformException {
      return false;
    }
  }

  /// **就地申请**这个能力的系统权限（弹系统自己那个框）。
  ///
  /// ⚠️ 参数只给**能力名**，不给权限串 —— 权限串是**各平台自己的事**
  /// （Android 的 READ_CALENDAR、iOS 的 NSCalendarsUsageDescription）
  /// ⇒ ⇒ 放在 Dart 里就等于把两套平台的知识搅在一起，还会各自漂移。
  ///
  /// ⚠️ 系统弹窗是**异步**的（用户要到别的界面上点）⇒ ⇒ 原生那边要等
  /// `onRequestPermissionsResult` 回调才敢答 ⇒ ⇒ 这里等的就是那个答复。
  ///
  /// ⚠️ 拿不到权限 ⇒ 返回 false（**不抛异常**）⇒ ⇒ 调用方决定怎么报错。
  Future<bool> requestPermission(String capabilityWire) async {
    try {
      final granted =
          await _channel.invokeMethod<bool>('requestPermission', {
            'capability': capabilityWire,
          }) ??
          false;
      return granted;
    } on MissingPluginException {
      // 通道不在 ⇒ ⇒ 没有东西能弹系统框 ⇒ ⇒ 明确失败。
      return false;
    } on PlatformException {
      return false;
    }
  }

  /// **详细版**的系统权限申请 —— 弹系统框，并回「弹了没有 / 批没批」。
  ///
  /// ⚠️ 与 [requestPermission] 的差别**只有一处**：多回「系统框到底弹了没有」
  /// ⇒ ⇒ 聊天流那条路不需要它（只要一个布尔）⇒ ⇒ 那条契约保持最窄；
  /// ⇒ ⇒ 设置页那条路需要它 ⇒ ⇒ 才知道「弹不出来」时该退到系统设置页。
  ///
  /// ⚠️ 拿不到通道（单测 / 裁剪版）⇒ ⇒ 回「什么都没发生」
  /// ⇒ ⇒ 界面会退到系统设置页 ⇒ ⇒ **保守**（不谎称「已经问过用户了」）。
  Future<PermissionRequestOutcome> requestPermissionDetailed(
    String capabilityWire,
  ) async {
    try {
      final raw = await _channel.invokeMethod<Map<Object?, Object?>>(
        'requestPermissionDetailed',
        {'capability': capabilityWire},
      );
      if (raw == null) return const PermissionRequestOutcome.unavailable();
      return PermissionRequestOutcome.fromMap(raw);
    } on MissingPluginException {
      return const PermissionRequestOutcome.unavailable();
    } on PlatformException {
      return const PermissionRequestOutcome.unavailable();
    }
  }

  /// 读日历（时间窗内的事件）。
  Future<List<Map<String, Object?>>> readCalendar({
    required int startMs,
    required int endMs,
    int limit = 50,
  }) async {
    final raw =
        await _channel.invokeListMethod<Object?>('readCalendar', {
          'startMs': startMs,
          'endMs': endMs,
          'limit': limit,
        }) ??
        const [];
    return _asMaps(raw);
  }

  /// 写日历（新建；给了 [eventId] 就是改那一条）。
  Future<Map<String, Object?>> writeCalendar({
    required String title,
    required int startMs,
    required int endMs,
    String? description,
    String? location,
    String? eventId,
  }) async {
    final raw =
        await _channel.invokeMethod<Object?>('writeCalendar', {
          'title': title,
          'startMs': startMs,
          'endMs': endMs,
          'description': description,
          'location': location,
          'eventId': eventId,
        });
    return _asMap(raw);
  }

  /// **删日历**（按事件 id 删那一条）。
  ///
  /// ⚠️ 只认 `eventId`（`readCalendar` 回的那一格）—— 「按标题猜要删哪条」
  /// 不属于这一层：那是**选行**，必须先读一遍让模型挑，挑完才删。
  Future<Map<String, Object?>> deleteCalendar({required String eventId}) async {
    final raw = await _channel.invokeMethod<Object?>('deleteCalendar', {
      'eventId': eventId,
    });
    return _asMap(raw);
  }

  /// **读当前大致位置**（一次定位）—— **只回坐标**（这一层是原生桥）。
  ///
  /// ⚠️ **为什么这一层仍然只回坐标**（2026-12-09 复核）：这一层是**原生桥**
  /// ⇒ ⇒ 它只搬设备自己拿到的定位 ⇒ ⇒ 城市名是**网络那一层**的事
  /// （设备直连的免密钥上游，见 `services/location/reverse_geocode_client.dart`）
  /// ⇒ ⇒ 坐标与城市名**分属两层**，不许在原生层混着做。
  /// ⚠️ 2026-12-08 那条「逆地理要 250–300 MB 边界数据」**只挡得住离线本地方案**
  /// ⇒ ⇒ 今天的上游是**免密钥、客户端直连** ⇒ ⇒ 那一格已经补上（见上）。
  ///
  /// ⚠️ 失败**照抛**（`PlatformException`）：拿不到位置就是拿不到，
  /// 不许回一个编出来的坐标 —— 那正是「济宁」那类错误的另一个版本。
  Future<Map<String, Object?>> getCurrentLocation() async {
    final raw = await _channel.invokeMethod<Map<Object?, Object?>>(
      'getCurrentLocation',
    );
    return _asMap(raw);
  }

  /// 读通讯录（可带一个模糊搜索词）。
  Future<List<Map<String, Object?>>> readContacts({
    String? query,
    int limit = 50,
  }) async {
    final raw =
        await _channel.invokeListMethod<Object?>('readContacts', {
          'query': query,
          'limit': limit,
        }) ??
        const [];
    return _asMaps(raw);
  }

  /// 读最近的短信。
  Future<List<Map<String, Object?>>> readSms({int limit = 30}) async {
    final raw =
        await _channel.invokeListMethod<Object?>('readSms', {
          'limit': limit,
        }) ??
        const [];
    return _asMaps(raw);
  }

  /// 读相册的**元数据**（标题 / 时间 / 尺寸）。
  ///
  /// ⚠️ **不取图片内容** —— 像素进模型上下文既没意义又贵。
  Future<List<Map<String, Object?>>> readPhotos({int limit = 30}) async {
    final raw =
        await _channel.invokeListMethod<Object?>('readPhotos', {
          'limit': limit,
        }) ??
        const [];
    return _asMaps(raw);
  }

  /// 把相册里的**一张图**复制进 App 自己的目录，返回那份**稳定副本**的路径。
  ///
  /// ⚠️ **为什么要这一层**（2026-11-17）—— Dart **读不了** `content://`
  /// URI ⇒ ⇒ 而模型拿到的相册图片标识**就是** content URI（`readPhotos`
  /// 给的 `contentUri`）⇒ ⇒ 原生层把字节搬进 App 目录，模型给的 URI 才
  /// **真的用得了**（聊天背景就是这样用的）。
  ///
  /// ⚠️ **返回的是 App 目录里的路径** ⇒ ⇒ 跨重启还在 ⇒ ⇒ content URI 的
  /// 临时授权失效也不影响。
  Future<String> copyMediaToAppFiles(String uri) async {
    final raw = await _channel.invokeMethod<Object?>('copyMediaToAppFiles', {
      'uri': uri,
    });
    if (raw is! String || raw.isEmpty) {
      throw StateError('the native side did not return a path for $uri');
    }
    return raw;
  }

  /// 「通知使用权」（NotificationListenerService）授了没有（**只读**，不跳页）。
  ///
  /// ⚠️ 通知使用权是**服务开关**，不是运行时权限 ⇒ ⇒ 查它要走专用方法，
  /// 语义最窄的那条通道（原生层查的是系统设置里的授权位）。
  Future<bool> notificationsAccessGranted() async {
    try {
      final granted =
          await _channel.invokeMethod<bool>('notificationsAccessGranted') ??
          false;
      return granted;
    } on MissingPluginException {
      // 原生通道没装（单测 / 裁剪版）⇒ ⇒ 保守：**当作没有**。
      return false;
    } on PlatformException {
      return false;
    }
  }

  /// 打开系统的「通知使用权」设置页。
  ///
  /// ⚠️ 通知使用权没有系统弹窗 ⇒ 一键入口只能送到设置页（与 [openAppSettings] 同族）。
  /// ⚠️ 打不开（通道不在 / 系统不认）⇒ ⇒ 返回 false（**不假装成功**）。
  Future<bool> openNotificationAccessSettings() async {
    try {
      final ok =
          await _channel.invokeMethod<bool>('openNotificationAccessSettings') ??
          false;
      return ok;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }

  /// 读设备通知栏的近期通知（按时间倒序，新的在前）。
  ///
  /// ⚠️ 服务还没连上（刚开完授权 / 系统正在重启它）⇒ 原生层会回一个**明确的错误**，
  /// 不会静悄悄给个空列表。
  Future<List<Map<String, Object?>>> readNotifications({
    int limit = 30,
    bool includeOngoing = false,
  }) async {
    final raw =
        await _channel.invokeListMethod<Object?>('readNotifications', {
          'limit': limit,
          'includeOngoing': includeOngoing,
        }) ??
        const [];
    return _asMaps(raw);
  }

  /// 打开**本 App**的系统权限页。
  ///
  /// ⚠️ 界面上写着「系统权限未授予」⇒ ⇒ 用户得有个**一键**去授的入口
  /// ⇒ ⇒ 否则那句话只是把人卡在那儿。
  ///
  /// ⚠️ 打不开（通道不在 / 系统不认）⇒ ⇒ 返回 false（**不假装成功**）。
  Future<bool> openAppSettings() async {
    try {
      final ok = await _channel.invokeMethod<bool>('openAppSettings') ?? false;
      return ok;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }

  static List<Map<String, Object?>> _asMaps(List<Object?> raw) {
    final out = <Map<String, Object?>>[];
    for (final item in raw) {
      if (item is Map) out.add(Map<String, Object?>.from(item));
    }
    return out;
  }

  static Map<String, Object?> _asMap(Object? raw) {
    if (raw is Map) return Map<String, Object?>.from(raw);
    return const {};
  }
}
