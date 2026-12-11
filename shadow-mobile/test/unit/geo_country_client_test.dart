import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;
import 'package:shadow_mobile/services/location/geo_country_client.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// **区域码可覆写** ⇒ ⇒ 单测不依赖宿主机的 locale。
class _FixedRegionClient extends GeoCountryClient {
  _FixedRegionClient(super.client, this._region);

  final String? _region;

  @override
  String? deviceRegion() => _region;
}

/// 端脑答的形状（中文 ⇒ ⇒ 必须走 utf-8，否则 body 编码会炸）。
http.Response _json(Object body, {int status = 200}) =>
    http.Response.bytes(
      utf8.encode(jsonEncode(body)),
      status,
      headers: const {'content-type': 'application/json; charset=utf-8'},
    );

void main() {
  group('GeoCountryClient（移动端国家判定）', () {
    late List<http.Request> seen;
    late http.Response Function(http.Request) handler;

    TelencephalonClient makeClient() => TelencephalonClient(
      baseUrl: 'http://127.0.0.1:60080',
      client: http_testing.MockClient((request) async {
        seen.add(request);
        return handler(request);
      }),
    );

    setUp(() {
      seen = <http.Request>[];
      handler = (_) => _json(<String, dynamic>{});
    });

    test('坐标判定：把经纬递到端脑，解析出国家与置信度', () async {
      handler = (_) => _json({
        'determined': true,
        'iso2': 'FR',
        'iso3': 'FRA',
        'name_en': 'France',
        'name_zh': '法国',
        'continent': 'Europe',
        'confidence': 'high',
        'evidence': [
          {
            'source': 'coordinate',
            'detail': '坐标落在法国多边形内',
          },
        ],
        'distance_to_border_km': 132.5,
        'dataset_version': 'natural-earth-10m-2025-01',
        'attribution': 'Natural Earth (public domain)',
        'offline': true,
      });

      final client = GeoCountryClient(makeClient());
      final r = await client.countryForCoordinates(
        latitude: 48.8566,
        longitude: 2.3522,
      );

      expect(r.determined, isTrue);
      expect(r.hasCountry, isTrue);
      expect(r.iso2, 'FR');
      expect(r.iso3, 'FRA');
      expect(r.nameZh, '法国');
      expect(r.continent, 'Europe');
      expect(r.confidence, 'high');
      expect(r.distanceToBorderKm, 132.5);
      expect(r.datasetVersion, 'natural-earth-10m-2025-01');
      expect(r.attribution, 'Natural Earth (public domain)');
      expect(r.offline, isTrue);
      expect(r.evidence, hasLength(1));
      expect(r.evidence.first.source, 'coordinate');
      expect(r.evidence.first.detail, contains('法国'));

      // ⚠️ 请求面：打的是端脑那一条路，body 里只有坐标。
      expect(seen, hasLength(1));
      expect(seen.first.method, 'POST');
      expect(seen.first.url.path, '/shadow/v1/geo/country');
      final body = jsonDecode(seen.first.body) as Map<String, dynamic>;
      expect(body['latitude'], 48.8566);
      expect(body['longitude'], 2.3522);
      expect(body.containsKey('locale'), isFalse);
      expect(body.containsKey('timezone'), isFalse);
    });

    test('判不了：端脑答 determined=false ⇒ 如实说判不了（不是抛错）', () async {
      handler = (_) => _json({
        'determined': false,
        'iso2': null,
        'iso3': null,
        'confidence': 'undetermined',
        'evidence': const <Map<String, dynamic>>[],
        'dataset_version': 'natural-earth-10m-2025-01',
        'offline': true,
      });

      final client = GeoCountryClient(makeClient());
      final r = await client.countryForCoordinates(latitude: 0, longitude: 0);

      expect(r.determined, isFalse);
      expect(r.hasCountry, isFalse);
      expect(r.confidence, 'undetermined');
      expect(r.iso2, isNull);
    });

    test('失败要说真话：端脑 500 ⇒ 抛 GeoCountryException 并带状态码', () async {
      handler = (_) => _json({'error': 'boom'}, status: 500);

      final client = GeoCountryClient(makeClient());
      Object? caught;
      try {
        await client.countryForCoordinates(latitude: 1, longitude: 2);
      } catch (e) {
        caught = e;
      }

      expect(caught, isA<GeoCountryException>());
      expect((caught! as GeoCountryException).status, 500);
      expect(caught.toString(), contains('GeoCountryException'));
    });

    test('弱信号：区域码那一路 body 里只有 locale', () async {
      handler = (_) => _json({
        'determined': true,
        'iso2': 'CN',
        'iso3': 'CHN',
        'name_zh': '中国',
        'confidence': 'low',
        'evidence': [
          {
            'source': 'locale',
            'detail': '区域码是格式区域，不是定位结果',
          },
        ],
        'dataset_version': 'natural-earth-10m-2025-01',
        'offline': true,
      });

      final client = _FixedRegionClient(makeClient(), 'CN');
      final r = await client.countryForDeviceLocale();

      expect(seen, hasLength(1));
      final body = jsonDecode(seen.first.body) as Map<String, dynamic>;
      // ⚠️ 弱信号那一路**不许**偷偷带坐标。
      expect(body.containsKey('latitude'), isFalse);
      expect(body.containsKey('longitude'), isFalse);
      expect(body['locale'], 'CN');
      expect(r.confidence, 'low');
      expect(r.evidence.first.source, 'locale');
    });

    test('弱信号：没有区域码 ⇒ 直接说判不了（不许瞎猜）', () async {
      final client = _FixedRegionClient(makeClient(), null);
      Object? caught;
      try {
        await client.countryForDeviceLocale();
      } catch (e) {
        caught = e;
      }

      expect(caught, isA<GeoCountryException>());
      expect(caught.toString(), contains('判不了'));
      // ⚠️ 判不了 ⇒ ⇒ **一个请求都不该发出去**。
      expect(seen, isEmpty);
    });

    test('弱信号：时区那一路 body 里只有 timezone', () async {
      handler = (_) => _json({
        'determined': true,
        'iso2': 'JP',
        'iso3': 'JPN',
        'name_zh': '日本',
        'confidence': 'low',
        'evidence': [
          {
            'source': 'timezone',
            'detail': '时区 Asia/Tokyo 唯一对应一国',
          },
        ],
        'dataset_version': 'natural-earth-10m-2025-01',
        'offline': true,
      });

      final client = GeoCountryClient(makeClient());
      final r = await client.countryForTimeZone('Asia/Tokyo');

      final body = jsonDecode(seen.first.body) as Map<String, dynamic>;
      expect(body['timezone'], 'Asia/Tokyo');
      expect(body.containsKey('latitude'), isFalse);
      expect(body.containsKey('locale'), isFalse);
      expect(r.confidence, 'low');
      expect(r.evidence.first.source, 'timezone');
    });
  });
}
