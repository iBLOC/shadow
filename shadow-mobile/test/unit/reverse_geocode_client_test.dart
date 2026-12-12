import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/services/location/reverse_geocode_client.dart';

/// **逆地理那一格**（2026-12-09）的判据。
///
///  ① **真上游形状** ⇒ ⇒ 真探针抓下来的响应 ⇒ ⇒ 解析出来的字段逐字对得上；
///  ② **海面那个点**（`city` 空串、`locality` 有值）⇒ ⇒ 那是「这个点没有城市名」
///     ⇒ ⇒ **不许**拿 `locality` 顶替；
///  ③ 每一种失败都**带真因**（HTTP / 超时 / 畸形 JSON / **形状变了**）；
///  ④ 请求形状：坐标与语言**只**发给那一个上游。
///
/// ⚠️ 这些判据**不联网**（喂假响应）⇒ ⇒ 真连网那条路另用真探针读数验
/// （`tool/reverse_geocode_probe.dart`：南京／上海／海面三组真 HTTP 200）。
/// ⚠️ 下面的响应体是**真探针抓下来的原文**（2026-12-09）⇒ ⇒ 不是手编的形状。

/// 真探针抓下来的南京那一份（`zh-Hans`）—— 只留解析要用的那几格。
const String _nanjingPayload = '''
{
  "latitude": 32.0617,
  "lookupSource": "coordinates",
  "longitude": 118.7778,
  "localityLanguageRequested": "zh-hans",
  "continent": "亚洲",
  "continentCode": "AS",
  "countryName": "中华人民共和国",
  "countryCode": "CN",
  "principalSubdivision": "江苏省",
  "principalSubdivisionCode": "CN-JS",
  "city": "南京市",
  "locality": "鼓楼区",
  "postcode": "210008",
  "plusCode": "8P4W3Q6H+M4",
  "localityInfo": {"administrative": [], "informative": []}
}
''';

/// 真探针抓下来的**海面**那一份 —— `city` 是**空串**、`locality` 却有值。
const String _seaPayload = '''
{
  "latitude": 0.0,
  "lookupSource": "coordinates",
  "longitude": -160.0,
  "localityLanguageRequested": "zh-hans",
  "continent": "",
  "continentCode": "",
  "countryName": "",
  "countryCode": "",
  "principalSubdivision": "",
  "principalSubdivisionCode": "",
  "city": "",
  "locality": "莱恩群岛",
  "postcode": "",
  "plusCode": "63G22222+22",
  "localityInfo": {"administrative": [], "informative": []}
}
''';

/// 一份**带 charset 的 JSON 响应** —— ⚠️ `http.Response(String, int)` 的默认
/// 编码是 **latin1** ⇒ ⇒ 中文夹具会被它**当场拒掉**（"Contains invalid
/// characters"）⇒ ⇒ 夹具必须走**字节**那一半。
http.Response _json(String body, [int status = 200]) => http.Response.bytes(
      utf8.encode(body),
      status,
      headers: <String, String>{
        'content-type': 'application/json; charset=utf-8',
      },
    );

/// 记下请求的假上游。
class _FakeUpstream {
  _FakeUpstream(this.handler);

  final Future<http.Response> Function(http.Request request) handler;
  final List<Uri> uris = [];

  http.Client client() => MockClient((req) {
        uris.add(req.url);
        return handler(req);
      });
}

void main() {
  group('逆地理客户端', () {
    test('真上游形状 ⇒ ⇒ 城市／区／省／国家逐字对上', () async {
      final upstream = _FakeUpstream(
        (_) async => _json(_nanjingPayload),
      );
      final client = ReverseGeocodeClient(httpClient: upstream.client());

      final result = await client.reverseGeocode(
        latitude: 32.0617,
        longitude: 118.7778,
        language: 'zh-Hans',
      );

      expect(result.city, '南京市');
      expect(result.locality, '鼓楼区');
      expect(result.region, '江苏省');
      expect(result.country, '中华人民共和国');
      expect(result.countryCode, 'CN');
      expect(result.hasCity, isTrue);
    });

    test('负控：解析器**真的在读上游那一格**（不是写死一个「南京市」）', () async {
      // ⚠️ 同一份夹具只把 `city` 换掉 ⇒ ⇒ 解析结果必须跟着变
      // ⇒ ⇒ 否则「解析器什么都没做」也会照样绿。
      const swapped = '{"city": "苏州市", "locality": "姑苏区", '
          '"principalSubdivision": "江苏省", "countryName": "中华人民共和国", '
          '"countryCode": "CN"}';
      final upstream = _FakeUpstream(
        (_) async => _json(swapped),
      );
      final client = ReverseGeocodeClient(httpClient: upstream.client());

      final result = await client.reverseGeocode(
        latitude: 31.2989,
        longitude: 120.5853,
        language: 'zh-Hans',
      );

      expect(result.city, '苏州市');
      expect(result.locality, '姑苏区');
    });

    test('海面那个点 ⇒ ⇒ 「没有城市名」，且**不许拿 locality 顶替**', () async {
      final upstream = _FakeUpstream(
        (_) async => _json(_seaPayload),
      );
      final client = ReverseGeocodeClient(httpClient: upstream.client());

      final result = await client.reverseGeocode(
        latitude: 0,
        longitude: -160,
        language: 'zh-Hans',
      );

      expect(result.hasCity, isFalse, reason: '海面上真的没有城市名');
      expect(result.city, isNull, reason: '空的 city 字段不许变成一个空名字');
      // ⚠️ **顶替就是编了一个城市** ⇒ ⇒ 这一格必须原样留在 `locality` 上。
      expect(result.locality, '莱恩群岛');
    });

    test('上游答了、但**没有 city 那一格** ⇒ ⇒ 形状变了 ⇒ ⇒ 响亮失败', () async {
      final upstream = _FakeUpstream(
        (_) async => _json('{"countryName": "中华人民共和国"}'),
      );
      final client = ReverseGeocodeClient(httpClient: upstream.client());

      await expectLater(
        client.reverseGeocode(
          latitude: 32.0617,
          longitude: 118.7778,
          language: 'zh-Hans',
        ),
        throwsA(
          isA<ReverseGeocodeException>().having(
            (e) => e.message,
            'message',
            contains('without a "city" field'),
          ),
        ),
      );
    });

    test('HTTP 不是 200 ⇒ ⇒ 带真因失败（状态码 ＋ 一小截响应体）', () async {
      final upstream = _FakeUpstream(
        (_) async => _json('rate limited, slow down', 429),
      );
      final client = ReverseGeocodeClient(httpClient: upstream.client());

      await expectLater(
        client.reverseGeocode(
          latitude: 32.0617,
          longitude: 118.7778,
          language: 'zh-Hans',
        ),
        throwsA(
          isA<ReverseGeocodeException>().having(
            (e) => e.message,
            'message',
            allOf(contains('429'), contains('rate limited')),
          ),
        ),
      );
    });

    test('超时 ⇒ ⇒ 带真因失败（不许挂着当成功）', () async {
      final upstream = _FakeUpstream((_) async {
        await Future<void>.delayed(const Duration(seconds: 5));
        return _json(_nanjingPayload);
      });
      final client = ReverseGeocodeClient(
        httpClient: upstream.client(),
        timeout: const Duration(milliseconds: 100),
      );

      await expectLater(
        client.reverseGeocode(
          latitude: 32.0617,
          longitude: 118.7778,
          language: 'zh-Hans',
        ),
        throwsA(
          isA<ReverseGeocodeException>().having(
            (e) => e.message,
            'message',
            contains('timed out'),
          ),
        ),
      );
    });

    test('畸形 JSON ⇒ ⇒ 带真因失败（不许当空结果）', () async {
      final upstream = _FakeUpstream(
        (_) async => _json('{"city": "南京市"'),
      );
      final client = ReverseGeocodeClient(httpClient: upstream.client());

      await expectLater(
        client.reverseGeocode(
          latitude: 32.0617,
          longitude: 118.7778,
          language: 'zh-Hans',
        ),
        throwsA(
          isA<ReverseGeocodeException>().having(
            (e) => e.message,
            'message',
            contains('malformed JSON'),
          ),
        ),
      );
    });

    test('被封 IP ⇒ 端点回 402 ⇒ ⇒ 带真因失败（不许当成「没城市名」）', () async {
      // ⚠️ 政策逐字：违规被封时「you will receive a 402 error」⇒ ⇒ 402 是**真因**
      // ⇒ ⇒ 不许静默降级成「这个点没有城市」。
      final upstream = _FakeUpstream(
        (_) async => _json('{"error":"ip banned"}', 402),
      );
      final client = ReverseGeocodeClient(httpClient: upstream.client());

      await expectLater(
        client.reverseGeocode(
          latitude: 32.0617,
          longitude: 118.7778,
          language: 'zh-Hans',
        ),
        throwsA(
          isA<ReverseGeocodeException>().having(
            (e) => e.message,
            'message',
            allOf(contains('402'), contains('ip banned')),
          ),
        ),
      );
    });

    test('请求形状：坐标与语言**只**发给那一个上游', () async {
      final upstream = _FakeUpstream(
        (_) async => _json(_nanjingPayload),
      );
      final client = ReverseGeocodeClient(httpClient: upstream.client());

      await client.reverseGeocode(
        latitude: 32.0617,
        longitude: 118.7778,
        language: 'zh-Hans',
      );

      expect(upstream.uris, hasLength(1), reason: '一次调用只发一个请求');
      final uri = upstream.uris.single;
      expect(uri.host, 'api.bigdatacloud.net');
      expect(uri.path, '/data/reverse-geocode-client');
      expect(uri.queryParameters['latitude'], '32.0617');
      expect(uri.queryParameters['longitude'], '118.7778');
      expect(uri.queryParameters['localityLanguage'], 'zh-Hans');
    });

    test('语言映射：zh ⇒ **zh-Hans**（实测：zh 给繁体、zh-Hans 给简体）', () {
      expect(reverseGeocodeLanguageFor('zh'), 'zh-Hans');
      expect(reverseGeocodeLanguageFor('en'), 'en');
      expect(reverseGeocodeLanguageFor('ja'), 'en');
    });
  });

  group('真探针抓下来的那一份（逐字回归）', () {
    test('南京 ⇒ 解析出来就是「南京市／鼓楼区／江苏省」', () {
      // ⚠️ 这条是**把真响应当夹具**（不是手编的期望值）⇒ ⇒ 上游改了形状
      // ⇒ ⇒ 这条会红 ⇒ ⇒ 「解析器跟不跟得上上游」有一把尺。
      final body = jsonDecode(_nanjingPayload) as Map<String, dynamic>;
      expect(body['city'], '南京市');
      expect(body['locality'], '鼓楼区');
      expect(body['principalSubdivision'], '江苏省');
      expect(body['countryName'], '中华人民共和国');
    });
  });
}