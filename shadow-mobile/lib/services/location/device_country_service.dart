import 'package:flutter/services.dart';

import 'geo_country_client.dart';

/// 设备的一次定位读数 —— **只搬设备自己拿到的**（不编坐标）。
///
/// ⚠️ 形状与原生桥 `DeviceDataBridge.getCurrentLocation()` **一字不差**：
/// `{ latitude, longitude, accuracyMeters, timestampMs, provider, stale }`
///
/// ⚠️ **为什么坐标与城市名分属两层**：这一层是**原生桥** ⇒ ⇒ 它只搬设备
/// 自己拿到的定位 ⇒ ⇒ 城市名是**网络反查**那一层的事（`services/location/`
/// 里的反查客户端）⇒ ⇒ 本文件**只管坐标** ⇒ ⇒ 国家判定走**大脑侧**
/// （端脑内置边界表 ⇒ ⇒ 离线 ⇒ ⇒ 不查任何地理服务）。
class DeviceFix {
  final double latitude;
  final double longitude;

  /// 水平精度（米）—— 平台给多少是多少，**不猜**。
  final double? accuracyMeters;

  /// 这次定位的时间戳（毫秒）。
  final int? timestampMs;

  /// 哪个 provider 给的（`network` ／ `gps` ／ `passive` …）。
  final String? provider;

  /// `true` ⇒ 这次**没拿到新定位**，回的是十分钟内的缓存
  /// ⇒ ⇒ 城市级用途仍可用，但**不许**把它说成「刚刚定位」。
  final bool stale;

  const DeviceFix({
    required this.latitude,
    required this.longitude,
    this.accuracyMeters,
    this.timestampMs,
    this.provider,
    this.stale = false,
  });

  /// 从原生回的 map 里还原 —— **形状不对就报错**（不许拿 0,0 顶）。
  factory DeviceFix.fromNative(Map<Object?, Object?> raw) {
    final lat = _asDouble(raw['latitude']);
    final lon = _asDouble(raw['longitude']);
    if (lat == null || lon == null) {
      throw const DeviceLocationUnavailable(
        '原生回的位置里没有可用的经纬度 ⇒ ⇒ 判不了（不许拿 0,0 顶）',
      );
    }
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      throw DeviceLocationUnavailable(
        '原生回的坐标越界（lat=$lat, lon=$lon）⇒ ⇒ 判不了',
      );
    }
    return DeviceFix(
      latitude: lat,
      longitude: lon,
      accuracyMeters: _asDouble(raw['accuracyMeters']),
      timestampMs: (raw['timestampMs'] as num?)?.toInt(),
      provider: raw['provider'] as String?,
      stale: raw['stale'] == true,
    );
  }

  static double? _asDouble(Object? v) {
    if (v is num) return v.toDouble();
    if (v is String) return double.tryParse(v);
    return null;
  }
}

/// 读定位的**口** —— 可注入 ⇒ ⇒ 单测不必碰平台通道。
abstract class DeviceCoordinateReader {
  Future<DeviceFix> read();
}

/// 平台**没有这个能力** —— 接线缺失。
///
/// ⚠️ 与「有能力、这次没拿到」**必须分开**：
/// - 「没这个能力」⇒ ⇒ 原生桥还没接上 ⇒ ⇒ **不许**被弱信号兜底掩盖
///   （否则「接线漏了」会被画成「位置没拿到」，然后一路降级到界面语言）；
/// - 「有、但没拿到」⇒ ⇒ 权限没批／系统定位关着 ⇒ ⇒ 可以退到弱信号（标 low）。
class DeviceLocationUnsupported implements Exception {
  final String message;

  const DeviceLocationUnsupported(this.message);

  @override
  String toString() => 'DeviceLocationUnsupported: $message';
}

/// 平台**有能力、这次没拿到** —— 带真因（**不许静默降级**）。
class DeviceLocationUnavailable implements Exception {
  final String message;

  /// 原生层的错误码（`PERMISSION_DENIED` ／ `LOCATION_UNAVAILABLE` …）。
  final String? code;

  const DeviceLocationUnavailable(this.message, {this.code});

  @override
  String toString() => 'DeviceLocationUnavailable: $message';
}

/// **默认的坐标来源** —— 走原生桥那个通道。
///
/// ⚠️ 通道名与方法名**与 Kotlin 侧一字不差**（`com.ibloc.shadow/device_data`
/// 的 `getCurrentLocation`）⇒ ⇒ 原生那一半接上就直接能用，
/// 不许在这里另起一个名字（两份线协议必然漂移）。
class PlatformDeviceCoordinateReader implements DeviceCoordinateReader {
  const PlatformDeviceCoordinateReader();

  /// 与 Kotlin 侧 `DeviceDataBridge` **同一个通道**。
  static const MethodChannel channel = MethodChannel(
    'com.ibloc.shadow/device_data',
  );

  /// 原生方法名。
  static const String method = 'getCurrentLocation';

  @override
  Future<DeviceFix> read() async {
    final Map<Object?, Object?> raw;
    try {
      raw =
          await channel.invokeMethod<Map<Object?, Object?>>(method) ??
          const <Object?, Object?>{};
    } on MissingPluginException {
      throw const DeviceLocationUnsupported(
        '原生桥没有「getCurrentLocation」这个方法 ⇒ ⇒ 定位那一半还没接上',
      );
    } on PlatformException catch (e) {
      throw DeviceLocationUnavailable(
        e.message ?? '拿不到位置',
        code: e.code,
      );
    }
    return DeviceFix.fromNative(raw);
  }
}

/// 这次判定**用了哪一路信号**。
enum CountrySignal {
  /// **坐标**（强信号）。
  coordinate,

  /// **格式区域**（弱信号 ⇒ ⇒ 一定是 `low`）。
  localeFallback,

  /// **IANA 时区**（弱信号 ⇒ ⇒ 一定是 `low`）。
  timeZoneFallback,

  /// 什么信号都没有 ⇒ ⇒ **判不了**。
  none,
}

/// 「设备国家」的判定结果。
class DeviceCountryOutcome {
  /// 用了哪一路信号。
  final CountrySignal signal;

  /// 端脑答的那一份 —— `null` ⇒ ⇒ **判不了**（没有信号可问）。
  final GeoCountryResult? result;

  /// 那一次定位读数 —— **只有坐标那一路**才有（兜底那一路没有）。
  final DeviceFix? fix;

  /// 人话说明（兜底／判不了时给一句为什么）。
  final String? note;

  const DeviceCountryOutcome({
    required this.signal,
    required this.result,
    this.fix,
    this.note,
  });

  /// 判出国家了没有。
  bool get determined => result?.determined == true;

  /// 有没有拿到 ISO 国家码。
  bool get hasCountry => result?.hasCountry == true;

  /// `low` 那一档 —— **兜底结果不许对外说成「用户在某国」**。
  bool get isWeakSignal =>
      signal == CountrySignal.localeFallback ||
      signal == CountrySignal.timeZoneFallback;
}

/// **「设备国家」判定** —— 「坐标 ⇒ 国家」那一段的宿主侧接线。
///
/// ## 口径（逐条承重，不许偷换）
///
/// 1. **坐标优先** ⇒ ⇒ 有坐标 ⇒ ⇒ 坐标判定（端脑内置边界表 ⇒ ⇒ **离线**）；
/// 2. **拿不到坐标** ⇒ ⇒ 退到**弱信号**（格式区域／时区）⇒ ⇒ **标 low**；
/// 3. **什么信号都没有** ⇒ ⇒ **判不了**（`result == null`）⇒ ⇒ **不许猜**；
/// 4. **端脑这一跳失败** ⇒ ⇒ **抛错**（不许降级成「判定为空」）；
/// 5. **平台没有这个能力** ⇒ ⇒ **抛错**（不许被弱信号掩盖 ⇒ ⇒ 接线漏了要看得见）。
///
/// ⚠️ **边界表不在宿主**：数据集与判定算子都在**端脑产物**里 ⇒ ⇒ 本服务
/// 只是**问端脑**（`POST /shadow/v1/geo/country`）⇒ ⇒ APK 体积零增长。
class DeviceCountryService {
  DeviceCountryService({
    GeoCountryClient? geo,
    DeviceCoordinateReader? reader,
    this.deviceTimeZone,
  }) : _geo = geo ?? GeoCountryClient(),
       _reader = reader ?? const PlatformDeviceCoordinateReader();

  final GeoCountryClient _geo;
  final DeviceCoordinateReader _reader;

  /// IANA 时区名（如 `Asia/Shanghai`）—— **可注入**。
  ///
  /// ⚠️ **默认没有** ⇒ ⇒ 时区那一路默认**不走** ⇒ ⇒ 因为 Dart 层目前
  /// **没有**系统时区的出口（原生只把时区喂给日历）⇒ ⇒ 宁可**不猜**。
  final String? Function()? deviceTimeZone;

  /// **当前设备所在国家**。
  Future<DeviceCountryOutcome> currentCountry({
    bool allowWeakFallback = true,
  }) async {
    final DeviceFix fix;
    try {
      fix = await _reader.read();
    } on DeviceLocationUnsupported {
      // ⚠️ 「没这个能力」**不许**被兜底掩盖 ⇒ ⇒ 原样抛出去。
      rethrow;
    } on DeviceLocationUnavailable catch (e) {
      if (!allowWeakFallback) rethrow;
      return _fallback(e.message);
    }

    final result = await _geo.countryForCoordinates(
      latitude: fix.latitude,
      longitude: fix.longitude,
    );
    return DeviceCountryOutcome(
      signal: CountrySignal.coordinate,
      result: result,
      fix: fix,
    );
  }

  /// 弱信号兜底：格式区域 ⇒ ⇒ 时区 ⇒ ⇒ **判不了**。
  Future<DeviceCountryOutcome> _fallback(String reason) async {
    final region = _geo.deviceRegion();
    if (region != null && region.isNotEmpty) {
      final result = await _geo.countryForDeviceLocale();
      return DeviceCountryOutcome(
        signal: CountrySignal.localeFallback,
        result: result,
        note: '定位拿不到（$reason）⇒ ⇒ 退到**格式区域**（弱信号，不是定位结果）',
      );
    }

    final zone = deviceTimeZone?.call();
    if (zone != null && zone.isNotEmpty) {
      final result = await _geo.countryForTimeZone(zone);
      return DeviceCountryOutcome(
        signal: CountrySignal.timeZoneFallback,
        result: result,
        note: '定位拿不到（$reason）⇒ ⇒ 退到**时区**（弱信号，一个时区可能跨几国）',
      );
    }

    return DeviceCountryOutcome(
      signal: CountrySignal.none,
      result: null,
      note: '定位拿不到（$reason）⇒ ⇒ 区域码与时区也没有 ⇒ ⇒ **判不了**',
    );
  }
}

/// 全局那一个 —— 与 `defaultTelencephalonClient` 同一族（**共享**，不是另起一条）。
final DeviceCountryService defaultDeviceCountryService = DeviceCountryService();
