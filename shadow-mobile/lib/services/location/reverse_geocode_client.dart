import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

/// **逆地理数据源 —— BigDataCloud**（免 Key / 免注册 / 免信用卡 / 客户端直连）。
///
/// ## 为什么是它（2026-12-09：**条款与政策正文已逐字直读** ＋ 真探针读数）
///
/// - **免 Key、免注册、免付费** —— 条款 3.2 条逐字：「BigDataCloud provides a
///   single package which is accessible without the use of an API key, and
///   therefore does not require you to create an account, or pay any fees
///   (Free API Package)」⇒ ⇒ 同一个口径：内置工具不欠用户任何账号、密钥或信用卡
///   （与天气族 Open-Meteo 同款）。
/// - **商用可用** —— 官方答复逐字：「BigDataCloud's free APIs are available for
///   use on commercial websites and applications, provided your usage complies
///   with the terms and conditions of the relevant API package」⇒ ⇒ 产品将来
///   收费**也不必**换源（但 3.4 那条「不得用于与本司业务竞争的产品」仍是边界）。
/// - **客户端直连是政策硬要求** —— 公平使用政策逐字：「The API call must originate
///   from the client where the coordinates are retrieved — not from a separate
///   server」「You may not retrieve coordinates on the client and transmit them
///   to a server for processing before calling this API」⇒ ⇒ 本仓的形状**必须**是
///   「**手机直连 ＋ 手机自己的坐标**」⇒ ⇒ 这就是它**只能**挂在定位那一格上、
///   而不能做成端脑侧服务的原因。
/// - **只准用「调用设备当前、经许可取得的坐标」** —— 政策逐字：「The API must only
///   be used to convert current geo-coordinates obtained with permission from
///   the calling client device」「Pre-stored coordinates, or coordinates
///   belonging to another client or user, must not be passed to this endpoint」
///   ⇒ ⇒ 「没坐标就不请求」这条判据**不只是省流量，它是合规**。
/// - **不许把上游打成不可用** —— 条款 3.4 逐字：「at a frequency or in a way that
///   is likely to make the system inaccessible to third parties」⇒ ⇒ 我们的调用是
///   **每次工具调用一次、且从各自用户的 IP 发出** ⇒ ⇒ 天然分散 ⇒ ⇒ 不必额外限流。
/// - ⚠️ **没有承诺的可用性** —— 条款 3.5 逐字：「we offer no guarantee as to
///   availability, quality or accessibility to the Free API Package」⇒ ⇒ 所以
///   **城市名只能是加餐**：上游挂了就降级（坐标照旧）⇒ ⇒ 这条设计不是保守，
///   是政策自己写的。
/// - ⚠️ **违规会被封 IP** —— 政策逐字：「Calls that violate this policy may result
///   in your IP address being banned… If your IP is banned you will receive a 402
///   error」⇒ ⇒ 402 是**真因**，不许当成「没城市名」⇒ ⇒ 客户端对非 200 一律带真因。
///
/// ⚠️ **这一格的依据到哪一层** —— 条款正文（`/terms-and-conditions`，2026-10-25
/// 更新）与公平使用政策（2026-04-15 更新）**逐字直读**（2026-12-09，内置浏览器
/// 读到；直读之前那一版依据只是**搜索摘要**）＋ 真探针五组真 HTTP 200 ⇒ ⇒ 现在
/// 写在这里的每一条都有正文出处。
///
/// ## 为什么**不用** Nominatim（OSMF）
///
/// OSMF 政策：≤ 1 req/s、必须带有效 User-Agent/Referer、必须展示署名、ODbL
/// ⇒ ⇒ 且只服务 openstreetmap.org 的搜索框 ⇒ ⇒ 不适合客户端直连高频调用。
const String kReverseGeocodeSourceName = 'BigDataCloud';
const String kReverseGeocodeBase =
    'https://api.bigdatacloud.net/data/reverse-geocode-client';

/// 逆地理的失败 —— **带真因**。
///
/// ⚠️ **不许静默、不许长得像成功**：上游挂了就说挂了（工具层会把这一格降级成
/// `city_status = unavailable` 并把真因带上）⇒ ⇒ 模型才看得见「城市名没查到」
/// 与「这里真的没有城市」是**两件事**。
class ReverseGeocodeException implements Exception {
  final String message;
  const ReverseGeocodeException(this.message);

  @override
  String toString() => 'ReverseGeocodeException: $message';
}

/// 一次逆地理的结果 —— **城市名可以没有**。
///
/// ⚠️ **海面上真的没有城市名**（实测 2026-12-09：`(0, -160)` 那个点
/// `city` 回**空串**、而 `locality` 回「莱恩群岛」）⇒ ⇒ 「这个点没有城市」
/// 是一个**真实形状**，不是一个错误 ⇒ ⇒ 所以 [hasCity] 是独立的一格。
///
/// ⚠️ **`city` 只有一个来源** —— 上游的 `city` 字段 ⇒ ⇒ **不许拿 `locality`
/// 顶替它**（区／街道／群岛那一层不是城市名）⇒ ⇒ 这一条钉在判据里。
class ReverseGeocodeResult {
  /// 城市名（上游 `city`）—— 可能是 **null**（这个点没有城市名）。
  final String? city;

  /// 区／县／街道一级（上游 `locality`）—— **不是**城市名。
  final String? locality;

  /// 省／州一级（上游 `principalSubdivision`）。
  final String? region;

  /// 国家（上游 `countryName`）。
  final String? country;

  /// 国家代码（上游 `countryCode`）。
  final String? countryCode;

  const ReverseGeocodeResult({
    this.city,
    this.locality,
    this.region,
    this.country,
    this.countryCode,
  });

  /// 有没有**城市名**（不是「有没有地点名」）。
  bool get hasCity => city != null && city!.isNotEmpty;
}

/// 设备语言 → 上游要的 `localityLanguage`。
///
/// ⚠️ **zh 必须写 `zh-Hans`** —— 实测（2026-12-09 真探针）：同一个南京，
/// `zh` ⇒ ⇒ **繁体**（鼓樓區），`zh-Hans` ⇒ ⇒ **简体**（鼓楼区）
/// ⇒ ⇒ 「本地写法」**不等于**「简体」⇒ ⇒ 这一格是**测出来的**，不是猜的。
///
/// ⚠️ 非中文一律 `en` —— 上游只认得这一族写法（`zh-Hans` / `zh` / `en` …）。
String reverseGeocodeLanguageFor(String deviceLanguageCode) =>
    deviceLanguageCode == 'zh' ? 'zh-Hans' : 'en';

/// **逆地理的取数那一半**（坐标 → 城市名）。
///
/// ⚠️ **注入 http.Client** ⇒ 单测可以喂假响应，不必真连网
/// ⇒ ⇒ 真连网那条路（DNS / TLS / 上游形状）另用真探针读数验。
class ReverseGeocodeClient {
  final http.Client _http;

  /// 一次网络往返的上限（超时 ⇒ 明确失败，不许挂着）。
  final Duration timeout;

  ReverseGeocodeClient({
    http.Client? httpClient,
    this.timeout = const Duration(seconds: 8),
  }) : _http = httpClient ?? http.Client();

  /// 坐标 → 城市名。
  ///
  /// ⚠️ **语言由调用方给**（不给就在这里编一个默认值）⇒ ⇒ 因为「这台设备用
  /// 什么语言」是**宿主**那一层的事（设备语言＝界面语言，见 `l10n/current_l10n.dart`）
  /// ⇒ ⇒ 这一层不该自己去摸 `PlatformDispatcher` ⇒ ⇒ 也才能在单测里钉住
  /// 「请求里带的是哪一门语言」。
  ///
  /// ⚠️ **「这个点没有城市名」不是失败** —— 返回 [ReverseGeocodeResult] 且
  /// [ReverseGeocodeResult.hasCity] 为 false ⇒ ⇒ 上游答了、只是那一格是空的。
  Future<ReverseGeocodeResult> reverseGeocode({
    required double latitude,
    required double longitude,
    String? language,
  }) async {
    final uri = Uri.parse(kReverseGeocodeBase).replace(
      queryParameters: <String, String>{
        'latitude': latitude.toString(),
        'longitude': longitude.toString(),
        'localityLanguage': language ?? 'en',
      },
    );
    final body = await _fetchJson(uri);
    // ⚠️ 上游答了、但**没有 `city` 那一格** ⇒ ⇒ 那是**形状变了**
    // （不是「这个点没有城市」）⇒ ⇒ 响亮失败 ⇒ ⇒ 绝不让「形状不认识」
    // 长得像「这里没有城市」。
    if (!body.containsKey('city')) {
      throw ReverseGeocodeException(
        'the reverse geocoder answered without a "city" field — the payload '
        'shape changed (${uri.host})',
      );
    }
    final city = _asText(body['city']);
    final locality = _asText(body['locality']);
    final region = _asText(body['principalSubdivision']);
    final country = _asText(body['countryName']);
    final countryCode = _asText(body['countryCode']);
    return ReverseGeocodeResult(
      city: city.isEmpty ? null : city,
      locality: locality.isEmpty ? null : locality,
      region: region.isEmpty ? null : region,
      country: country.isEmpty ? null : country,
      countryCode: countryCode.isEmpty ? null : countryCode,
    );
  }

  /// 一次 HTTP GET → 一份 JSON 对象。
  ///
  /// ⚠️ **每一种失败都带真因**（超时 / 连不上 / 状态码 / 形状不对）
  /// ⇒ ⇒ 不出现「失败长得像成功」。
  Future<Map<String, dynamic>> _fetchJson(Uri uri) async {
    http.Response response;
    try {
      response = await _http.get(uri).timeout(timeout);
    } on TimeoutException catch (e) {
      throw ReverseGeocodeException(
        'the reverse geocoder timed out after ${timeout.inSeconds}s '
        '(${uri.host}): $e',
      );
    } catch (e) {
      throw ReverseGeocodeException(
        'the reverse geocoder is unreachable (${uri.host}): $e',
      );
    }
    // ⚠️ **自己按 UTF-8 解码** —— 不把解码交给响应头：真上游今天**带**
    // `charset=utf-8`（实测 2026-12-09）⇒ ⇒ `response.body` 解得对
    // ⇒ ⇒ 但万一哪天不发 charset（`http` 包的默认是 latin1）⇒ ⇒ 中文城市名
    // 会变成一串乱码 ⇒ ⇒ 这一格是**防**那一天，不是修今天的病。
    final String body;
    try {
      body = utf8.decode(response.bodyBytes);
    } on FormatException catch (e) {
      throw ReverseGeocodeException(
        'the reverse geocoder answered with a body that is not UTF-8 '
        '(${uri.host}): ${e.message}',
      );
    }
    if (response.statusCode != 200) {
      throw ReverseGeocodeException(
        'the reverse geocoder answered HTTP ${response.statusCode} '
        '(${uri.host}): ${_snippet(body)}',
      );
    }
    try {
      final decoded = jsonDecode(body);
      if (decoded is Map) {
        return Map<String, dynamic>.from(decoded);
      }
      throw ReverseGeocodeException(
        'the reverse geocoder returned a non-object payload (${uri.host})',
      );
    } on FormatException catch (e) {
      throw ReverseGeocodeException(
        'the reverse geocoder returned malformed JSON (${uri.host}): '
        '${e.message}',
      );
    }
  }
}

/// 上游的字段 → 一段文字（认不出来就是空）。
///
/// ⚠️ **为什么连 List 都认**：解析层**不许假设**「它一定是字符串」
/// ⇒ ⇒ 认不出来就当没有（**响亮地没有**，不是编一个）。
///
/// ⚠️ **空串 ⇒ 没有** —— 上游用空串表示「这一格没有」（实测：海面那个点的
/// `city` 就是空串）⇒ ⇒ 空串**不许**被当成一个叫「空」的城市名。
String _asText(Object? raw) {
  if (raw is String) return raw.trim();
  if (raw is List) {
    if (raw.length == 1) {
      final only = raw.first;
      if (only is String) return only.trim();
    }
    return '';
  }
  return '';
}

/// 错误信息里带一小截响应体（够看出「上游说了什么」，又不把整页甩出去）。
String _snippet(String body) {
  final flat = body.replaceAll(RegExp(r'\s+'), ' ').trim();
  if (flat.length <= 160) return flat;
  return '${flat.substring(0, 160)}…';
}

/// **共享的那一个**（生产路径用它）—— 顶层 final ⇒ ⇒ 第一次用时才建
/// ⇒ ⇒ 连接复用（不是每次调用都新建一个 http.Client）。
final ReverseGeocodeClient defaultReverseGeocodeClient =
    ReverseGeocodeClient();