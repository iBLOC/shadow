/// **高德 URI API 的搜索链接** —— 内置地图页唯一的数据入口。
///
/// ## 为什么是它（2026-12-09）
///
/// 官方参数表（https://developer.amap.com/api/uri-api/guide/search/search）：
/// `keyword` 必选；`center` / `city` / `view` / `src` / `callnative` 可选；
/// **没有 `key` 这一格** ⇒ ⇒ 「内置地图页」不欠用户账号、密钥或信用卡。
///
/// ⚠️ **它是网页入口，不是地图 SDK**：底图与 POI 仍由高德提供
/// ⇒ ⇒ 我们内置的是**入口与承载**（怎么开、失败怎么退），不是地理数据。
///
/// ⚠️ **不要把 `callnative` 改成 1**：那会在手机上尝试拉起高德 App
/// ⇒ ⇒ 而这把工具的立身之本恰恰是「**没有地图 App 也能看**」。
library;

/// 高德 URI API 的搜索主机。
const String kAmapSearchHost = 'uri.amap.com';

/// 高德 URI API 的搜索路径。
const String kAmapSearchPath = '/search';

/// 来源标记（官方建议填；出问题时高德按它溯源）。
const String kAmapSourceTag = 'shadow';

/// **一次地图搜索请求** —— 校验过的、可直接变成链接的那一份。
///
/// ⚠️ 构造即校验：空关键词、只给纬度不给经度、经纬度越界
/// ⇒ ⇒ **当场抛** `FormatException` ⇒ ⇒ 不把坏参数带进链接
/// （坏链接在网页里只会显示一张空白地图 ⇒ ⇒ 失败长得像成功）。
class MapRequest {
  MapRequest._({
    required this.keyword,
    this.city,
    this.latitude,
    this.longitude,
  });

  /// 校验后的请求。
  factory MapRequest({
    required String keyword,
    String? city,
    double? latitude,
    double? longitude,
  }) {
    final trimmed = keyword.trim();
    if (trimmed.isEmpty) {
      throw const FormatException('a map search needs a non-empty keyword');
    }
    if ((latitude == null) != (longitude == null)) {
      throw const FormatException(
        'latitude and longitude must be given together',
      );
    }
    if (latitude != null && (latitude < -90 || latitude > 90)) {
      throw const FormatException('latitude must be between -90 and 90');
    }
    if (longitude != null && (longitude < -180 || longitude > 180)) {
      throw const FormatException('longitude must be between -180 and 180');
    }
    final trimmedCity = (city ?? '').trim();
    return MapRequest._(
      keyword: trimmed,
      city: trimmedCity.isEmpty ? null : trimmedCity,
      latitude: latitude,
      longitude: longitude,
    );
  }

  /// 要在地图上找的东西（地名 / 商户名 / 地址）。
  final String keyword;

  /// 限定城市或区县（**可空** —— 空就是全国搜索）。
  final String? city;

  /// 搜索中心纬度（**可空**，与 [longitude] 同进同出）。
  final double? latitude;

  /// 搜索中心经度（**可空**，与 [latitude] 同进同出）。
  final double? longitude;

  /// 变成高德 URI API 的搜索链接。
  ///
  /// ⚠️ `center` 的格式是 **`lon,lat`**（官方文档：`center=lon,lat`）
  /// ⇒ ⇒ 顺序写反就是「把杭州搜到新疆去」⇒ ⇒ 顺序由这条注释和判据一起钉住。
  Uri toSearchUri() {
    return Uri.https(kAmapSearchHost, kAmapSearchPath, <String, String>{
      'keyword': keyword,
      if (city != null) 'city': city!,
      if (latitude != null && longitude != null) 'center': '$longitude,$latitude',
      'view': 'map',
      'src': kAmapSourceTag,
      'callnative': '0',
    });
  }

  /// 变成路由查询参数（地图页从深链读回来时用）。
  Map<String, String> toQueryParameters() => <String, String>{
    'keyword': keyword,
    if (city != null) 'city': city!,
    if (latitude != null) 'latitude': '$latitude',
    if (longitude != null) 'longitude': '$longitude',
  };
}
