import 'dart:ui' show PlatformDispatcher;

import '../telencephalon/telencephalon_client.dart';

/// 一次判定的**依据**（端脑答的形状，逐字段落下来）。
class GeoEvidence {
  /// `coordinate`（坐标）／`timezone`（时区）／`locale`（区域码）。
  final String source;

  /// 人话 —— 说清这个依据**是什么**、**弱到什么程度**。
  final String detail;

  const GeoEvidence({required this.source, required this.detail});

  factory GeoEvidence.fromJson(Map<String, dynamic> json) => GeoEvidence(
    source: (json['source'] as String?) ?? 'unknown',
    detail: (json['detail'] as String?) ?? '',
  );
}

/// 一次判定的结果。
///
/// ⚠️ **`determined: false` ⇒ 判不了** —— 调用方**必须**把它说出来，
/// 不许拿「界面语言」冒充「用户在某国」。
class GeoCountryResult {
  /// **判没判出来**。
  final bool determined;

  /// ISO 3166-1 alpha-2（如 `FR`）。
  final String? iso2;

  /// ISO 3166-1 alpha-3（如 `FRA`）。
  final String? iso3;

  final String? nameEn;
  final String? nameZh;
  final String? continent;

  /// `high` ／ `medium` ／ `low` ／ `undetermined`。
  final String confidence;

  /// 判定依据（**一条都不能省**）。
  final List<GeoEvidence> evidence;

  /// 到最近的**他国**边界的距离（公里）—— 越近越可能判错。
  final double? distanceToBorderKm;

  /// 数据集版本 —— 知道自己在跟哪一份数据说话。
  final String datasetVersion;

  /// 数据来源与许可（公共领域 ⇒ ⇒ 无署名义务，但我们仍然署名）。
  final String attribution;

  /// 是否**离线可得**（这一族判定永远是 true：边界表编译进端脑产物）。
  final bool offline;

  const GeoCountryResult({
    required this.determined,
    required this.iso2,
    required this.iso3,
    required this.nameEn,
    required this.nameZh,
    required this.continent,
    required this.confidence,
    required this.evidence,
    required this.distanceToBorderKm,
    required this.datasetVersion,
    required this.attribution,
    required this.offline,
  });

  factory GeoCountryResult.fromJson(Map<String, dynamic> json) {
    final rawEvidence = json['evidence'];
    return GeoCountryResult(
      determined: json['determined'] == true,
      iso2: json['iso2'] as String?,
      iso3: json['iso3'] as String?,
      nameEn: json['name_en'] as String?,
      nameZh: json['name_zh'] as String?,
      continent: json['continent'] as String?,
      confidence: (json['confidence'] as String?) ?? 'undetermined',
      evidence: rawEvidence is List
          ? rawEvidence
              .whereType<Map<String, dynamic>>()
              .map(GeoEvidence.fromJson)
              .toList(growable: false)
          : const <GeoEvidence>[],
      distanceToBorderKm: (json['distance_to_border_km'] as num?)?.toDouble(),
      datasetVersion: (json['dataset_version'] as String?) ?? '',
      attribution: (json['attribution'] as String?) ?? '',
      offline: json['offline'] == true,
    );
  }

  /// 有没有判出国家。
  bool get hasCountry => determined && iso2 != null && iso2!.isNotEmpty;
}

/// 判定这一跳失败 —— **带真因**。
///
/// ⚠️ **不许静默降级**：问端脑失败就是失败 ⇒ ⇒ 调用方拿到的是「问不到」，
/// 而不是「判定为空」⇒ ⇒ 否则界面会把「没问成」画成「没判定出来」。
class GeoCountryException implements Exception {
  final String message;
  final int? status;

  const GeoCountryException(this.message, {this.status});

  @override
  String toString() => 'GeoCountryException: $message';
}

/// **国家归属** —— 移动端这一侧的取数口。
///
/// ⚠️ **为什么走端脑**：边界表编译进**端脑产物**（数据集与判定算子都在大脑侧）
/// ⇒ ⇒ 移动端**不内置**那份表 ⇒ ⇒ 也不许在 Dart 侧另写一份判定 ⇒ ⇒
/// 移动端只**问端脑**。
class GeoCountryClient {
  final TelencephalonClient _client;

  /// ⚠️ 默认用**全局那一个**端脑客户端（`defaultTelencephalonClient`）
  /// ⇒ ⇒ 注入是为了单测与多实例场景，不是为了另起一条链路。
  GeoCountryClient([TelencephalonClient? client])
    : _client = client ?? defaultTelencephalonClient;

  /// **强信号**：坐标 ⇒ 国家。
  ///
  /// ⚠️ 坐标从哪来是**调用方**的事（定位授权那一格）⇒ ⇒ 本方法**不碰定位**，
  /// 也**不申请任何权限**。
  Future<GeoCountryResult> countryForCoordinates({
    required double latitude,
    required double longitude,
  }) async {
    final json = await _ask({
      'latitude': latitude,
      'longitude': longitude,
    });
    return GeoCountryResult.fromJson(json);
  }

  /// 设备当前的**格式区域码**（如 `CN`）。
  ///
  /// ⚠️ **可覆写**（单测要确定性）⇒ ⇒ 生产实现读 `PlatformDispatcher`。
  String? deviceRegion() => PlatformDispatcher.instance.locale.countryCode;

  /// **弱信号**：只用设备的**格式区域**（locale 的区域码）⇒ ⇒ **零权限**、
  /// **零定位**、**不联网**（除了问端脑这一跳）。
  ///
  /// ⚠️ 这一格的结果**一定是 `low`** —— 区域码是「界面／格式用哪个国家」，
  /// **不是**「人在哪个国家」⇒ ⇒ 端脑的依据里会写明这一点 ⇒ ⇒ 不许把它
  /// 当成「用户在 X 国」对外说。
  Future<GeoCountryResult> countryForDeviceLocale() async {
    final region = deviceRegion();
    if (region == null || region.isEmpty) {
      throw const GeoCountryException(
        '设备没有区域码（locale 没有 countryCode）⇒ ⇒ 判不了',
      );
    }
    final json = await _ask({'locale': region});
    return GeoCountryResult.fromJson(json);
  }

  /// **弱信号**：只用 **IANA 时区名**（如 `Asia/Shanghai`）⇒ ⇒ **零权限**。
  ///
  /// ⚠️ 时区**也是弱信号** —— 一个时区跨多个国家（`America/Chicago`）⇒ ⇒
  /// 端脑只会在**该时区唯一对应一国**时给出结论，且置信度**低**。
  Future<GeoCountryResult> countryForTimeZone(String timeZone) async {
    if (timeZone.isEmpty) {
      throw const GeoCountryException('时区名为空 ⇒ ⇒ 判不了');
    }
    final json = await _ask({'timezone': timeZone});
    return GeoCountryResult.fromJson(json);
  }

  Future<Map<String, dynamic>> _ask(Map<String, dynamic> body) async {
    try {
      return await _client.detectCountry(
        latitude: body['latitude'] as double?,
        longitude: body['longitude'] as double?,
        locale: body['locale'] as String?,
        timezone: body['timezone'] as String?,
      );
    } on TelencephalonException catch (e) {
      throw GeoCountryException(
        '问端脑判定国家失败：${e.message}',
        status: e.status,
      );
    }
  }
}
