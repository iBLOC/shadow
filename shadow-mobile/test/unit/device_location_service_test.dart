import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/location/device_country_service.dart';
import 'package:shadow_mobile/services/location/device_location_service.dart';

/// **假读数器** —— 位置这一档的读法是可注入的 ⇒ ⇒ 单测不碰平台通道。
class _FakeReader implements DeviceCoordinateReader {
  _FakeReader({this.fix, this.error});

  final DeviceFix? fix;
  final Object? error;
  int reads = 0;

  @override
  Future<DeviceFix> read() async {
    reads++;
    final e = error;
    if (e != null) throw e;
    return fix!;
  }
}

void main() {
  group('位置服务（粗粒度那一档）', () {
    test('坐标**降格**成城市级：原始读数不许原样出去', () async {
      final service = DeviceLocationService(
        reader: _FakeReader(
          fix: const DeviceFix(
            latitude: 39.9042,
            longitude: 116.4074,
            accuracyMeters: 12,
            timestampMs: 1731300000000,
            provider: 'network',
          ),
        ),
      );

      final reading = await service.readCoarse();

      // ⚠️ 39.9042 ⇒ 39.9；116.4074 ⇒ 116.41（保留两位小数）。
      expect(reading.latitude, closeTo(39.9, 1e-9));
      expect(reading.longitude, closeTo(116.41, 1e-9));
      // ⚠️ **不许**把原始那一份留着（那才是「精确位置」）。
      expect(reading.latitude, isNot(closeTo(39.9042, 1e-9)));
    });

    test('精度**不许报得比实际更准**：坐标取整了 ⇒ 至少一格', () async {
      final service = DeviceLocationService(
        reader: _FakeReader(
          fix: const DeviceFix(
            latitude: 39.9042,
            longitude: 116.4074,
            // ⚠️ 平台说「只准到 12 米」—— 但坐标已经被我们取整到 ≈1.4 km
            // ⇒ ⇒ 报 12 米就是**骗人**（比实际更准）。
            accuracyMeters: 12,
          ),
        ),
      );

      final reading = await service.readCoarse();

      expect(reading.accuracyMeters, closeTo(kLocationCellDiameterMeters, 1e-9));
    });

    test('平台给的精度比格子大 ⇒ ⇒ 照实报平台那一档', () async {
      final service = DeviceLocationService(
        reader: _FakeReader(
          fix: const DeviceFix(
            latitude: 39.9042,
            longitude: 116.4074,
            accuracyMeters: 5000,
          ),
        ),
      );

      final reading = await service.readCoarse();

      expect(reading.accuracyMeters, closeTo(5000, 1e-9));
    });

    test('stale / provider / timestamp 透传（不许把缓存说成「刚刚定位」）', () async {
      final service = DeviceLocationService(
        reader: _FakeReader(
          fix: const DeviceFix(
            latitude: 39.9042,
            longitude: 116.4074,
            timestampMs: 1731300000000,
            provider: 'network',
            stale: true,
          ),
        ),
      );

      final reading = await service.readCoarse();

      expect(reading.stale, isTrue);
      expect(reading.provider, 'network');
      expect(reading.timestampMs, 1731300000000);
    });

    test('给模型的那一份写明口径：粗粒度 ＋ 设备来源', () async {
      final service = DeviceLocationService(
        reader: _FakeReader(
          fix: const DeviceFix(
            latitude: 39.9042,
            longitude: 116.4074,
            provider: 'network',
          ),
        ),
      );

      final payload = (await service.readCoarse()).toToolPayload();

      expect(payload['granularity'], kLocationGranularityCoarse);
      expect(payload['granularity'], 'coarse');
      expect(payload['source'], 'device');
      expect(payload['latitude'], closeTo(39.9, 1e-9));
      expect(payload['longitude'], closeTo(116.41, 1e-9));
      // ⚠️ 载荷里**不许**出现未取整的那一份坐标（哪怕换个键名）。
      expect(payload.values, isNot(contains(39.9042)));
      expect(payload.values, isNot(contains(116.4074)));
    });

    test('平台没这个能力 ⇒ 响亮失败（不许降级成 0,0，也不进缓存）', () async {
      final service = DeviceLocationService(
        reader: _FakeReader(
          error: const DeviceLocationUnsupported('原生桥没有「getCurrentLocation」'),
        ),
      );

      await expectLater(
        service.readCoarse(),
        throwsA(isA<DeviceLocationUnsupported>()),
      );
      expect(service.cached, isNull);
    });

    test('有能力但这次拿不到 ⇒ 响亮失败（真因不许被吃掉）', () async {
      final service = DeviceLocationService(
        reader: _FakeReader(
          error: const DeviceLocationUnavailable(
            '系统定位服务没开',
            code: 'LOCATION_UNAVAILABLE',
          ),
        ),
      );

      await expectLater(
        service.readCoarse(),
        throwsA(isA<DeviceLocationUnavailable>()),
      );
      expect(service.cached, isNull);
    });

    test('可清除：清掉内存里那一份，并如实说「本机从不落盘」', () async {
      final service = DeviceLocationService(
        reader: _FakeReader(
          fix: const DeviceFix(latitude: 39.9042, longitude: 116.4074),
        ),
      );

      await service.readCoarse();
      expect(service.cached, isNotNull);

      final report = service.clearCollected();

      expect(service.cached, isNull);
      expect(report.clearedMemoryCache, isTrue);
      // ⚠️ 本机**从不落盘** ⇒ ⇒ 报告必须这么写 ⇒ ⇒ 不许吹成「清掉了所有痕迹」。
      expect(report.persisted, 'none');
    });

    test('没读过也允许清（不许抛错）—— 报告说「内存里本来就没有」', () {
      final service = DeviceLocationService(
        reader: _FakeReader(
          fix: const DeviceFix(latitude: 39.9042, longitude: 116.4074),
        ),
      );

      final report = service.clearCollected();

      expect(report.clearedMemoryCache, isFalse);
      expect(report.persisted, 'none');
    });
  });
}
