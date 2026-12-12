// **逆地理真上游探针** —— 用**产品代码**（`services/location/reverse_geocode_client.dart`）
// 打**真上游**，把真结果逐字打出来。
//
// ## 用法
//
// ```powershell
// cd shadow-mobile
// dart run tool/reverse_geocode_probe.dart 32.0617 118.7778 zh-Hans
// dart run tool/reverse_geocode_probe.dart 0 -160 zh-Hans
// ```
//
// ## 它量的是哪一格
//
// - **真上游级**：产品代码 ＋ 真 DNS/TLS ＋ 真响应形状 ⇒ ⇒ 「解析器跟不跟得上
//   上游」这一格有读数（判据那几支喂的是假响应 ⇒ ⇒ 这一支补的是**真网**那一格）。
// - ⚠️ 它**不**量「这台设备的 GPS 拿到没有」⇒ ⇒ 那一条另用真机探针（adb）。
// - ⚠️ 它**不**量「上游的条款正文」⇒ ⇒ 条款页被 Vercel Security Checkpoint 拦
//   ⇒ ⇒ 依据只到「搜索摘要 ＋ 真探针读数」那一层。
import 'dart:convert';
import 'dart:io';

import 'package:shadow_mobile/services/location/reverse_geocode_client.dart';

Future<void> main(List<String> args) async {
  final lat = double.parse(args.isNotEmpty ? args[0] : '32.0617');
  final lon = double.parse(args.length > 1 ? args[1] : '118.7778');
  final language = args.length > 2 ? args[2] : 'zh-Hans';

  final client = ReverseGeocodeClient();
  final started = DateTime.now();
  try {
    final result = await client.reverseGeocode(
      latitude: lat,
      longitude: lon,
      language: language,
    );
    stdout.writeln(jsonEncode(<String, Object?>{
      'ok': true,
      'source': kReverseGeocodeSourceName,
      'latitude': lat,
      'longitude': lon,
      'language': language,
      'elapsed_ms': DateTime.now().difference(started).inMilliseconds,
      'city': result.city,
      'locality': result.locality,
      'region': result.region,
      'country': result.country,
      'countryCode': result.countryCode,
      'hasCity': result.hasCity,
    }));
  } on ReverseGeocodeException catch (e) {
    stdout.writeln(jsonEncode(<String, Object?>{
      'ok': false,
      'source': kReverseGeocodeSourceName,
      'latitude': lat,
      'longitude': lon,
      'elapsed_ms': DateTime.now().difference(started).inMilliseconds,
      'error': e.message,
    }));
    exitCode = 1;
  }
}
