import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/capabilities/capability.dart';
import 'package:shadow_mobile/services/capabilities/device_data_channel.dart';
import 'package:shadow_mobile/services/client_tools/client_tool_registry.dart';
import 'package:shadow_mobile/services/location/reverse_geocode_client.dart';

/// 定位那一刀的判据（2026-12-08 立，2026-12-09 补上**逆地理那一格**）：
///  ① get_current_location 在表里，带 location 这一档能力；
///  ② 参数只有权限声明 —— 不接受地名、不接受半径；
///  ③ **回坐标 ＋ 回城市名**（城市名＝逆地理，2026-12-09 补上）；
///  ④ 没系统权限 ⇒ 响亮失败，且一次都不去碰原生定位、**也不去问上游**；
///  ⑤ 没坐标 ⇒ 响亮失败，且**压根不去问上游**；
///  ⑥ 上游答「这个点没有城市名」（海面）⇒ **不许**拿 `locality` 顶替；
///  ⑦ 上游挂了就降级（坐标照旧）⇒ ⇒ 但**必须说清**（`city_status` ＋ 真因）；
///  ⑧ 描述里写明「没有 city 字段时不许编城市名」。
///
/// ⚠️ 这些判据不需要真机：DeviceDataChannel 可注入 ⇒ ⇒ 不用等 GPS；
/// 逆地理那一半也**可注入** ⇒ ⇒ 不用联网。两条真读数另用探针验
/// （真 HTTP 上游 ＋ 真机直连）。
class _FakeChannel extends DeviceDataChannel {
  _FakeChannel({this.granted = true});

  final bool granted;

  /// 原生定位被调用了几次 —— 没权限时必须是 0。
  int locationCalls = 0;

  @override
  Future<bool> hasOsPermission(String capabilityWire) async => granted;

  @override
  Future<PermissionRequestOutcome> requestPermissionDetailed(
    String capabilityWire,
  ) async => const PermissionRequestOutcome.unavailable();

  @override
  Future<Map<String, Object?>> getCurrentLocation() async {
    locationCalls++;
    return <String, Object?>{
      'latitude': 32.0617,
      'longitude': 118.7778,
      'accuracyMeters': 1200.0,
      'timestampMs': 1765195200000,
      'provider': 'network',
      'stale': false,
    };
  }
}

/// 通道「声称成功」但一个坐标都不给 —— 必须响亮失败，不许静默回 null。
class _EmptyChannel extends _FakeChannel {
  @override
  Future<Map<String, Object?>> getCurrentLocation() async {
    locationCalls++;
    return const <String, Object?>{};
  }
}

/// **假的上游**（逆地理）—— 数着被问了几次、问的是哪一对坐标。
class _FakeReverse extends ReverseGeocodeClient {
  _FakeReverse({this.result, this.error});

  final ReverseGeocodeResult? result;
  final ReverseGeocodeException? error;

  /// 逆地理被问了几次 —— 「没坐标就不许问上游」那条判据就靠它。
  int calls = 0;
  double? lastLatitude;
  double? lastLongitude;
  String? lastLanguage;

  @override
  Future<ReverseGeocodeResult> reverseGeocode({
    required double latitude,
    required double longitude,
    String? language,
  }) async {
    calls++;
    lastLatitude = latitude;
    lastLongitude = longitude;
    lastLanguage = language;
    final e = error;
    if (e != null) throw e;
    return result ?? const ReverseGeocodeResult();
  }
}

ClientToolRegistry _registry(
  DeviceDataChannel channel, [
  ReverseGeocodeClient? reverse,
]) =>
    buildMobileClientTools(
      setAccentColor: (_) async {},
      setDarkMode: (_) async {},
      fetchSurfaceEvents: (_) async => const [],
      generateImage: (_) async => <String, dynamic>{},
      deviceDataChannel: channel,
      reverseGeocodeClient: reverse,
    );

void main() {
  group('get_current_location', () {
    test('在工具表里，且带 location 这一档能力', () {
      final tool = _registry(_FakeChannel()).lookup('get_current_location');
      expect(tool, isNotNull);
      expect(tool!.capability, Capability.location);
      expect(tool.capability!.wire, 'location');
    });

    test('参数只有权限声明 —— 不接受地名、不接受半径', () {
      final tool = _registry(_FakeChannel()).lookup('get_current_location')!;
      final props = (tool.parameters!['properties'] as Map).keys.toSet();
      expect(props, <String>{'required_permissions'});
      final enumValues =
          ((tool.parameters!['properties'] as Map)['required_permissions']
              as Map)['items']['enum'] as List;
      expect(enumValues, <String>['location']);
    });

    test('回坐标 **＋ 城市名**（逆地理那一格，2026-12-09 补上）', () async {
      final reverse = _FakeReverse(
        result: const ReverseGeocodeResult(
          city: '南京市',
          locality: '鼓楼区',
          region: '江苏省',
          country: '中华人民共和国',
          countryCode: 'CN',
        ),
      );
      final tool = _registry(_FakeChannel(), reverse).lookup(
        'get_current_location',
      )!;
      final out = await tool.execute(<String, dynamic>{}) as Map;

      // 坐标那一族照旧（别为了加城市名把老字段弄坏）。
      expect(out['latitude'], 32.0617);
      expect(out['longitude'], 118.7778);
      expect(out['accuracy_m'], 1200.0);
      expect(out['provider'], 'network');
      expect(out['stale'], isFalse);

      // 城市名那一族。
      expect(out['city'], '南京市');
      expect(out['city_status'], 'ok');
      expect(out['locality'], '鼓楼区');
      expect(out['region'], '江苏省');
      expect(out['country'], '中华人民共和国');
      expect(out['country_code'], 'CN');
      expect(out['city_source'], 'BigDataCloud');

      // ⚠️ **城市名必须是从这台设备刚拿到的坐标算出来的** ⇒ 逐字对上。
      expect(reverse.calls, 1);
      expect(reverse.lastLatitude, 32.0617);
      expect(reverse.lastLongitude, 118.7778);
      expect(reverse.lastLanguage, isNotEmpty);
    });

    test('没系统权限 ⇒ 响亮失败，且**一次都不碰**原生定位、也不问上游', () async {
      final channel = _FakeChannel(granted: false);
      final reverse = _FakeReverse(
        result: const ReverseGeocodeResult(city: '南京市'),
      );
      final tool =
          _registry(channel, reverse).lookup('get_current_location')!;
      await expectLater(
        tool.execute(<String, dynamic>{}),
        throwsA(isA<StateError>()),
      );
      expect(channel.locationCalls, 0, reason: '没权限就不该调用原生定位');
      expect(reverse.calls, 0, reason: '没拿到坐标就不该去问上游');
    });

    test('通道声称成功却没有坐标 ⇒ 响亮失败，且**压根不去问上游**', () async {
      final reverse = _FakeReverse(
        result: const ReverseGeocodeResult(city: '南京市'),
      );
      final tool = _registry(_EmptyChannel(), reverse).lookup(
        'get_current_location',
      )!;
      await expectLater(
        tool.execute(<String, dynamic>{}),
        throwsA(isA<StateError>()),
      );
      expect(
        reverse.calls,
        0,
        reason: '一次失败的定位不该变成一次网络请求',
      );
    });

    test('上游说「这个点没有城市名」⇒ **不许拿 locality 顶替**', () async {
      // ⚠️ 真探针读到的海面那一份：`city` 空、`locality`＝「莱恩群岛」。
      final reverse = _FakeReverse(
        result: const ReverseGeocodeResult(locality: '莱恩群岛'),
      );
      final tool = _registry(_FakeChannel(), reverse).lookup(
        'get_current_location',
      )!;
      final out = await tool.execute(<String, dynamic>{}) as Map;

      expect(out['city_status'], 'no_city');
      expect(out.containsKey('city'), isFalse, reason: '不许凭空造一个城市名');
      expect(out.containsKey('name'), isFalse);
      expect(out['locality'], '莱恩群岛', reason: '区／群岛那一层要如实留着');
      // ⚠️ 坐标照旧（城市名是加餐，不是主菜）。
      expect(out['latitude'], 32.0617);
    });

    test('上游挂了 ⇒ 降级（坐标照旧）＋ **说清**降级了（带真因）', () async {
      final reverse = _FakeReverse(
        error: const ReverseGeocodeException(
          'the reverse geocoder timed out after 8s (api.bigdatacloud.net)',
        ),
      );
      final tool = _registry(_FakeChannel(), reverse).lookup(
        'get_current_location',
      )!;
      final out = await tool.execute(<String, dynamic>{}) as Map;

      expect(out['city_status'], 'unavailable');
      expect(out['city_error'], contains('timed out'));
      expect(out.containsKey('city'), isFalse);
      // ⚠️ **坐标不许跟着一起丢** —— 天气接口直接吃它。
      expect(out['latitude'], 32.0617);
      expect(out['longitude'], 118.7778);
    });

    test('描述里写明「没有 city 字段时不许编城市名」', () {
      final tool = _registry(_FakeChannel()).lookup('get_current_location')!;
      expect(tool.description, contains('city'));
      expect(tool.description, contains('must not invent'));
      // ⚠️ 旧文案（「只回坐标」）今天**已经不成立** ⇒ ⇒ 不许再出现。
      expect(tool.description, isNot(contains('coordinates only')));
    });
  });

  group('get_weather', () {
    test('有坐标优先用坐标，且不许猜地名', () {
      final tool = _registry(_FakeChannel()).lookup('get_weather')!;
      expect(tool.description, contains('Prefer latitude plus longitude'));
      expect(tool.description, contains('Never invent'));
    });
  });
}