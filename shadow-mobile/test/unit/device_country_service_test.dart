import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' as http_testing;
import 'package:shadow_mobile/services/location/device_country_service.dart';
import 'package:shadow_mobile/services/location/geo_country_client.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';

/// **区域码可覆写** ⇒ ⇒ 单测不依赖宿主机的 locale。
class _RegionClient extends GeoCountryClient {
  _RegionClient(super.client, this._region);

  final String? _region;

  @override
  String? deviceRegion() => _region;
}

/// 端脑答的形状（中文 ⇒ ⇒ 必须走 utf-8）。
http.Response _json(Object body, {int status = 200}) =>
    http.Response.bytes(
      utf8.encode(jsonEncode(body)),
      status,
      headers: const {'content-type': 'application/json; charset=utf-8'},
    );

/// 坐标来自**假平台**（不碰通道）。
class _FakeReader implements DeviceCoordinateReader {
  _FakeReader(this.fix, {this.error});

  final DeviceFix? fix;
  final Object? error;

  @override
  Future<DeviceFix> read() async {
    final e = error;
    if (e != null) throw e;
    return fix!;
  }
}

void main() {
  group('DeviceCountryService（移动端坐标 ⇒ 国家）', () {
    late List<http.Request> seen;
    late http.Response Function(http.Request) handler;

    TelencephalonClient makeBrain() => TelencephalonClient(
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

    test('坐标优先：有坐标 ⇒ 坐标判定（端脑内置边界表 ⇒ 离线）', () async {
      handler = (_) => _json({
        'determined': true,
        'iso2': 'FR',
        'iso3': 'FRA',
        'name_zh': '法国',
        'confidence': 'high',
        'evidence': [
          {'source': 'coordinate', 'detail': '坐标落在法国多边形内'},
        ],
        'dataset_version': 'natural-earth-10m-2025-01',
        'offline': true,
      });

      final service = DeviceCountryService(
        geo: GeoCountryClient(makeBrain()),
        reader: _FakeReader(
          const DeviceFix(latitude: 48.8566, longitude: 2.3522),
        ),
      );

      final outcome = await service.currentCountry();

      expect(outcome.signal, CountrySignal.coordinate);
      expect(outcome.determined, isTrue);
      expect(outcome.hasCountry, isTrue);
      expect(outcome.result!.iso2, 'FR');
      expect(outcome.result!.confidence, 'high');
      expect(outcome.isWeakSignal, isFalse);
      expect(outcome.fix!.latitude, 48.8566);

      // ⚠️ 请求面：只有坐标，**不许**混进弱信号。
      expect(seen, hasLength(1));
      expect(seen.first.url.path, '/shadow/v1/geo/country');
      final body = jsonDecode(seen.first.body) as Map<String, dynamic>;
      expect(body['latitude'], 48.8566);
      expect(body['longitude'], 2.3522);
      expect(body.containsKey('locale'), isFalse);
      expect(body.containsKey('timezone'), isFalse);
    });

    test('平台没这个能力 ⇒ 响亮失败（不许被弱信号兜底掩盖）', () async {
      handler = (_) => _json({'determined': true, 'iso2': 'CN', 'confidence': 'low'});

      final service = DeviceCountryService(
        geo: _RegionClient(makeBrain(), 'CN'),
        reader: _FakeReader(
          null,
          error: const DeviceLocationUnsupported('原生桥没这个方法'),
        ),
      );

      Object? caught;
      try {
        await service.currentCountry();
      } catch (e) {
        caught = e;
      }

      expect(caught, isA<DeviceLocationUnsupported>());
      // ⚠️ 「没这个能力」**不许**降级成格式区域 ⇒ ⇒ 一个请求都不该发。
      expect(seen, isEmpty);
    });

    test('权限没批 ⇒ 退到格式区域（弱信号，标 low，不许带坐标）', () async {
      handler = (_) => _json({
        'determined': true,
        'iso2': 'CN',
        'name_zh': '中国',
        'confidence': 'low',
        'evidence': [
          {'source': 'locale', 'detail': '区域码是格式区域，不是定位结果'},
        ],
        'offline': true,
      });

      final service = DeviceCountryService(
        geo: _RegionClient(makeBrain(), 'CN'),
        reader: _FakeReader(
          null,
          error: const DeviceLocationUnavailable(
            '没有「大致位置」权限',
            code: 'PERMISSION_DENIED',
          ),
        ),
      );

      final outcome = await service.currentCountry();

      expect(outcome.signal, CountrySignal.localeFallback);
      expect(outcome.isWeakSignal, isTrue);
      expect(outcome.result!.confidence, 'low');
      expect(outcome.result!.evidence.first.source, 'locale');
      expect(outcome.note, contains('弱信号'));

      final body = jsonDecode(seen.first.body) as Map<String, dynamic>;
      expect(body['locale'], 'CN');
      expect(body.containsKey('latitude'), isFalse);
      expect(body.containsKey('longitude'), isFalse);
    });

    test('什么信号都没有 ⇒ 判不了（不是失败，也不许猜）', () async {
      final service = DeviceCountryService(
        geo: _RegionClient(makeBrain(), null),
        reader: _FakeReader(
          null,
          error: const DeviceLocationUnavailable('拿不到位置'),
        ),
      );

      final outcome = await service.currentCountry();

      expect(outcome.signal, CountrySignal.none);
      expect(outcome.result, isNull);
      expect(outcome.determined, isFalse);
      expect(outcome.note, contains('判不了'));
      // ⚠️ 判不了 ⇒ ⇒ **一个请求都不该发出去**。
      expect(seen, isEmpty);
    });

    test('不许兜底：allowWeakFallback=false ⇒ 平台没数据就直接抛', () async {
      final service = DeviceCountryService(
        geo: _RegionClient(makeBrain(), 'CN'),
        reader: _FakeReader(
          null,
          error: const DeviceLocationUnavailable('拿不到位置'),
        ),
      );

      Object? caught;
      try {
        await service.currentCountry(allowWeakFallback: false);
      } catch (e) {
        caught = e;
      }

      expect(caught, isA<DeviceLocationUnavailable>());
      expect(seen, isEmpty);
    });

    test('失败要说真话：端脑这一跳失败 ⇒ 抛错，不降级成判不了', () async {
      handler = (_) => _json({'error': 'boom'}, status: 500);

      final service = DeviceCountryService(
        geo: GeoCountryClient(makeBrain()),
        reader: _FakeReader(
          const DeviceFix(latitude: 48.8566, longitude: 2.3522),
        ),
      );

      Object? caught;
      try {
        await service.currentCountry();
      } catch (e) {
        caught = e;
      }

      expect(caught, isA<GeoCountryException>());
      expect((caught! as GeoCountryException).status, 500);
    });

    test('判不了是**正常回答**：端脑答 determined=false ⇒ 不抛', () async {
      handler = (_) => _json({
        'determined': false,
        'confidence': 'undetermined',
        'evidence': const <Map<String, dynamic>>[],
        'offline': true,
      });

      final service = DeviceCountryService(
        geo: GeoCountryClient(makeBrain()),
        reader: _FakeReader(
          const DeviceFix(latitude: 0, longitude: 0),
        ),
      );

      final outcome = await service.currentCountry();

      expect(outcome.determined, isFalse);
      expect(outcome.hasCountry, isFalse);
      expect(outcome.result!.confidence, 'undetermined');
    });

    test('坐标越界 ⇒ 报错带真因（不许拿 0,0 顶）', () async {
      final service = DeviceCountryService(
        geo: GeoCountryClient(makeBrain()),
        reader: _FakeReader(null, error: const DeviceLocationUnavailable('坐标越界')),
      );

      Object? caught;
      try {
        await service.currentCountry(allowWeakFallback: false);
      } catch (e) {
        caught = e;
      }

      expect(caught, isA<DeviceLocationUnavailable>());
      expect(seen, isEmpty);
    });

    test('原生形状不对 ⇒ 报错带真因（没有经纬度就不判）', () {
      expect(
        () => DeviceFix.fromNative(<Object?, Object?>{'accuracyMeters': 30}),
        throwsA(isA<DeviceLocationUnavailable>()),
      );
      expect(
        () => DeviceFix.fromNative(<Object?, Object?>{
          'latitude': 200.0,
          'longitude': 3.0,
        }),
        throwsA(isA<DeviceLocationUnavailable>()),
      );
    });

    test('原生通道那一路：按**原生回的确切形状**解析出坐标 ⇒ 判定成国家', () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(
        PlatformDeviceCoordinateReader.channel, (call) async {
          expect(call.method, 'getCurrentLocation');
          return <Object?, Object?>{
            'latitude': 39.9042,
            'longitude': 116.4074,
            'accuracyMeters': 120.0,
            'timestampMs': 1731300000000,
            'provider': 'network',
            'stale': false,
          };
        },
      );
      addTearDown(() {
        messenger.setMockMethodCallHandler(
          PlatformDeviceCoordinateReader.channel,
          null,
        );
      });

      handler = (_) => _json({
        'determined': true,
        'iso2': 'CN',
        'name_zh': '中华人民共和国',
        'confidence': 'high',
        'evidence': [
          {'source': 'coordinate', 'detail': '坐标落在中华人民共和国多边形内'},
        ],
        'offline': true,
      });

      final service = DeviceCountryService(geo: GeoCountryClient(makeBrain()));
      final outcome = await service.currentCountry();

      expect(outcome.signal, CountrySignal.coordinate);
      expect(outcome.result!.iso2, 'CN');
      expect(outcome.fix!.latitude, 39.9042);
      expect(outcome.fix!.longitude, 116.4074);
      expect(outcome.fix!.accuracyMeters, 120.0);
      expect(outcome.fix!.provider, 'network');
      expect(outcome.fix!.stale, isFalse);
    });

    test('原生通道那一路：平台报「没这个方法」⇒ 响亮失败', () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(
        PlatformDeviceCoordinateReader.channel, (call) async {
          throw MissingPluginException('no implementation');
        },
      );
      addTearDown(() {
        messenger.setMockMethodCallHandler(
          PlatformDeviceCoordinateReader.channel,
          null,
        );
      });

      final service = DeviceCountryService(
        geo: _RegionClient(makeBrain(), 'CN'),
      );

      Object? caught;
      try {
        await service.currentCountry();
      } catch (e) {
        caught = e;
      }

      expect(caught, isA<DeviceLocationUnsupported>());
      expect(seen, isEmpty);
    });
  });
}
