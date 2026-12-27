import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shadow_mobile/services/client_tools/client_tool_registry.dart';
import 'package:shadow_mobile/services/location/device_country_service.dart';
import 'package:shadow_mobile/services/weather/weather_client.dart';

/// **「取位置 → 取天气」那条链** —— 位置能力升为正式能力之后，
/// 最要紧的一格：**位置那一跳拿到的坐标，天气那一跳拿到的必须是同一份**。
///
/// ## 为什么钉它
/// ❶ 模型是**两跳**走的：先 `get_current_location`（拿粗坐标）⇒ ⇒ 再
///    `get_weather`（带那对坐标）⇒ ⇒ 两跳都在客户端直连，不绕大脑。
/// ❷ **最小化采集的收口在第一跳** ⇒ ⇒ 天气那一跳（第三方）拿到的
///    **必须**是取整后的那一对，不许是第一跳的原值。
/// ❸ 天气那一跳**不许**偷偷再解析一次地名（那是另一条数据面）。
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const forecastBody =
      '{"latitude":39.9,"longitude":116.41,"timezone":"Asia/Shanghai",'
      '"current":{"time":"2026-12-28T10:00","temperature_2m":4.5,'
      '"relative_humidity_2m":61,"apparent_temperature":2.0,'
      '"precipitation":0.0,"weather_code":3,"wind_speed_10m":7.2,'
      '"wind_direction_10m":90},'
      '"daily":{"time":["2026-12-28"],"weather_code":[3],'
      '"temperature_2m_max":[6.0],"temperature_2m_min":[1.0],'
      '"precipitation_sum":[0.0],"precipitation_probability_max":[10],'
      '"wind_speed_10m_max":[8.0]}}';

  /// 把原生那一跳**装上**（回一份比城市级细得多的原始读数）。
  void installLocationMock() {
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(
      PlatformDeviceCoordinateReader.channel,
      (call) async {
        // ⚠️ 这**同一个通道**上还有别的方法（权限那一格）⇒ ⇒ 一并接住
        // ⇒ ⇒ 否则「系统权限没批」会先失败，链根本走不到第二跳。
        if (call.method == 'hasPermission') return true;
        if (call.method == 'requestPermissionDetailed') {
          return <Object?, Object?>{
            'granted': true,
            'dialogShown': true,
            'permanentlyDenied': false,
            'superseded': false,
          };
        }
        expect(call.method, 'getCurrentLocation');
        // ⚠️ 原生那一层给的是**原始读数**（比城市级细得多）。
        return <Object?, Object?>{
          'latitude': 39.904218,
          'longitude': 116.407396,
          'accuracyMeters': 15.0,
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
  }

  ({List<String> urls, WeatherClient client}) fakeWeather() {
    final urls = <String>[];
    final client = WeatherClient(
      httpClient: MockClient((req) async {
        urls.add(req.url.toString());
        return http.Response(
          forecastBody,
          200,
          headers: <String, String>{'content-type': 'application/json'},
        );
      }),
    );
    return (urls: urls, client: client);
  }

  ClientToolRegistry registryWith(WeatherClient weather) {
    return buildMobileClientTools(
      setAccentColor: (_) async {},
      setDarkMode: (_) async {},
      fetchSurfaceEvents: (_) async => const [],
      generateImage: (_) async => <String, dynamic>{},
      weatherClient: weather,
    );
  }

  test('两跳走通：位置那一跳的**粗坐标**就是天气那一跳用的坐标', () async {
    installLocationMock();
    final upstream = fakeWeather();
    final registry = registryWith(upstream.client);

    final locationTool = registry.lookup('get_current_location')!;
    final locationResult =
        await locationTool.execute(<String, dynamic>{}) as Map<String, dynamic>;
    final location = locationResult['location'] as Map<String, dynamic>;

    final lat = (location['latitude'] as num).toDouble();
    final lon = (location['longitude'] as num).toDouble();

    // ⚠️ 第一跳就已经是粗的（不是原生那份）。
    expect(lat, closeTo(39.9, 1e-9));
    expect(lon, closeTo(116.41, 1e-9));

    final weatherTool = registry.lookup('get_weather')!;
    final weatherResult = await weatherTool.execute(<String, dynamic>{
      'latitude': lat,
      'longitude': lon,
    }) as Map<String, dynamic>;

    // ❶ 天气那一跳**只发了一次**（按坐标查 ⇒ 不打地理编码）。
    expect(upstream.urls.length, 1);
    expect(upstream.urls.single, contains('latitude=39.9'));
    expect(upstream.urls.single, contains('longitude=116.41'));
    // ⚠️ **不许**把原生那份更细的坐标发出去（那是外泄面）。
    expect(upstream.urls.single, isNot(contains('39.904218')));
    expect(upstream.urls.single, isNot(contains('116.407396')));

    // ❷ 结果里那对坐标与请求里那一对**逐字相同**（同一份，不是各算各的）。
    final resultLocation = weatherResult['location'] as Map<String, dynamic>;
    expect(resultLocation['latitude'], closeTo(lat, 1e-9));
    expect(resultLocation['longitude'], closeTo(lon, 1e-9));
  });

  test('天气那一跳拿不到数据 ⇒ 失败带真因（不许静悄悄给一个空天气）', () async {
    installLocationMock();
    final registry = registryWith(
      WeatherClient(
        httpClient: MockClient((req) async => http.Response('nope', 500)),
      ),
    );
    final locationTool = registry.lookup('get_current_location')!;
    final locationResult =
        await locationTool.execute(<String, dynamic>{}) as Map<String, dynamic>;
    final location = locationResult['location'] as Map<String, dynamic>;

    await expectLater(
      registry.lookup('get_weather')!.execute(<String, dynamic>{
        'latitude': location['latitude'],
        'longitude': location['longitude'],
      }),
      throwsA(isA<Exception>()),
    );
  });
}
