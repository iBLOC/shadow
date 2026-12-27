import 'dart:math' as math;

import 'device_country_service.dart';

/// **位置粒度** —— 对外**只有粗粒度**这一档。
///
/// ⚠️ 为什么只有一档：用户口径（2026-12-28）＝「城市级／粗粒度、**不做精确轨迹**」
/// ⇒ ⇒ 位置这一档**没有**「精确」那一档 ⇒ ⇒ 模型、第三方、落盘**都拿不到**更细的。
const String kLocationGranularityCoarse = 'coarse';

/// 坐标取整的**小数位**（2 位 ⇒ 0.01° ≈ 1.1 km 纬向）。
///
/// ⚠️ 为什么是 2 位：再粗（1 位 ≈ 11 km）会把「我在城东还是城西」也抹掉
/// ⇒ ⇒ 天气那类场景就分不出来了；再细（3 位 ≈ 100 m）就接近「精确轨迹」
/// ⇒ ⇒ 越过了用户拍板的那条线。
const int kLocationRoundingDecimals = 2;

/// 取整格子的直径（米）≈ 1.4 km ⇒ ⇒ 对外报的精度**至少**这么大。
///
/// ⚠️ 为什么要有这个数：坐标**已经取整**了 ⇒ ⇒ 实际不确定性至少一格
/// ⇒ ⇒ 报出来的精度必须**不小于**格子尺度 ⇒ ⇒ 否则就是在报一个比实际更准的数。
const double kLocationCellDiameterMeters = 1400;

/// **粗粒度位置读数** —— 对外的**唯一**形状。
///
/// ⚠️ 这一份是**两端逐字同形**的契约（桌面端那一格是第二刀）：
/// `{ latitude, longitude, accuracyMeters, timestampMs, provider, stale }`
/// ＋ 两枚**口径**字段（`granularity`／`source`）。
class CoarseLocation {
  /// 纬度 —— **已按城市级取整**（不是原始读数）。
  final double latitude;

  /// 经度 —— **已按城市级取整**（不是原始读数）。
  final double longitude;

  /// 水平精度（米）—— 取整之后**实际**的不确定性。
  final double accuracyMeters;

  /// 这次读数的时间戳（毫秒）。
  final int? timestampMs;

  /// 哪个 provider 给的（`network` ／ `passive` …）。
  final String? provider;

  /// `true` ⇒ 这次**没拿到新定位**，用的是系统缓存
  /// ⇒ ⇒ 不许把它说成「刚刚定位」。
  final bool stale;

  const CoarseLocation({
    required this.latitude,
    required this.longitude,
    required this.accuracyMeters,
    this.timestampMs,
    this.provider,
    this.stale = false,
  });

  /// 从原生读数**降格**成对外那一档 —— **取整就在这里发生**。
  ///
  /// ⚠️ **为什么取整放在这一层**（最小化采集的**唯一**收口点）：
  /// 坐标一旦离开设备，就会流向两处 —— ① **模型上下文**（云端模型会看见它）
  /// ② **天气数据源**（Open-Meteo 那种第三方）
  /// ⇒ ⇒ 取整放在**读完之后、交给任何人之前** ⇒ ⇒ 那两处拿到的**都**是粗的
  /// ⇒ ⇒ 不需要「每个下游各自记得取整」（那必然漏一处）。
  factory CoarseLocation.fromFix(DeviceFix fix) {
    final deviceAccuracy = fix.accuracyMeters ?? 0;
    return CoarseLocation(
      latitude: _roundCoarse(fix.latitude),
      longitude: _roundCoarse(fix.longitude),
      accuracyMeters: math.max(deviceAccuracy, kLocationCellDiameterMeters),
      timestampMs: fix.timestampMs,
      provider: fix.provider,
      stale: fix.stale,
    );
  }

  /// 给**模型**看的那一份（结果整份原样回传，不设 `report`）。
  Map<String, dynamic> toToolPayload() => <String, dynamic>{
    'latitude': latitude,
    'longitude': longitude,
    'accuracyMeters': accuracyMeters,
    'timestampMs': timestampMs,
    'provider': provider,
    'stale': stale,
    // ⚠️ **口径必须写出来** ⇒ ⇒ 模型不许拿粗位置当精确位置用
    // ⇒ ⇒ 也不许凭空编一条街道地址。
    'granularity': kLocationGranularityCoarse,
    'source': 'device',
  };
}

/// 坐标取整 —— 保留 [kLocationRoundingDecimals] 位小数。
double _roundCoarse(double value) {
  final factor = math.pow(10, kLocationRoundingDecimals).toDouble();
  return (value * factor).roundToDouble() / factor;
}

/// 「清除已采集的位置数据」的**结果** —— 说清清了什么、还剩什么。
class LocationClearReport {
  /// 内存里那一份缓存有没有被清掉。
  final bool clearedMemoryCache;

  /// 本机**落盘**留着的（'none' ＝ 这一档从不落盘）。
  final String persisted;

  const LocationClearReport({
    required this.clearedMemoryCache,
    required this.persisted,
  });
}

/// **位置服务** —— 这一档的宿主侧接线（读 ＋ 口径 ＋ 可清除）。
///
/// ## ⚠️ 为什么它复用 [DeviceCoordinateReader] 而不是自己再写一个
/// 仓里已经有一份「从原生桥读定位」的口（`device_country_service.dart`）
/// ⇒ ⇒ 再写第二份 ⇒ ⇒ 两份线协议必然漂移 ⇒ ⇒ **不许**。
/// ⇒ ⇒ 这一层只做**三件事**：取整（最小化采集）＋ 缓存 ＋ 可清除。
class DeviceLocationService {
  DeviceLocationService({DeviceCoordinateReader? reader})
    : _reader = reader ?? const PlatformDeviceCoordinateReader();

  final DeviceCoordinateReader _reader;

  /// 本机**内存**里那一份读数（**从不落盘** ⇒ 进程结束即消失）。
  CoarseLocation? _cached;

  /// 内存里最近一次读数（可清除的那一格）。
  CoarseLocation? get cached => _cached;

  /// 读一次**粗粒度**位置。
  ///
  /// ⚠️ **失败不许降级**：「平台没这个能力」（接线漏了）与「有能力但拿不到」
  /// （权限没批／系统定位关着）是**两件事** ⇒ ⇒ 都抛错（带真因）
  /// ⇒ ⇒ **绝不**拿 0,0 顶、也绝不悄悄换个来源。
  Future<CoarseLocation> readCoarse() async {
    final fix = await _reader.read();
    final coarse = CoarseLocation.fromFix(fix);
    _cached = coarse;
    return coarse;
  }

  /// **清除已采集的位置数据**。
  ///
  /// ⚠️ 这一档**从不落盘** ⇒ ⇒ 本机真正留着的只有内存里那一份
  /// ⇒ ⇒ 清掉它就清完了 ⇒ ⇒ 报告里如实写「本机没有留存」。
  LocationClearReport clearCollected() {
    final had = _cached != null;
    _cached = null;
    return LocationClearReport(
      clearedMemoryCache: had,
      persisted: 'none',
    );
  }
}

/// 全局那一个 —— 与 `defaultDeviceCountryService` 同一族（**共享**，不是另起一条）。
final DeviceLocationService defaultDeviceLocationService = DeviceLocationService();
