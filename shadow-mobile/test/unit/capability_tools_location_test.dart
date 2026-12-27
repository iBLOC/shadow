import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/services/capabilities/capability.dart';
import 'package:shadow_mobile/services/capabilities/capability_declaration.dart';
import 'package:shadow_mobile/services/capabilities/capability_tools.dart';
import 'package:shadow_mobile/services/capabilities/device_data_channel.dart';
import 'package:shadow_mobile/services/client_tools/client_tool_registry.dart';
import 'package:shadow_mobile/services/location/device_country_service.dart';
import 'package:shadow_mobile/services/location/device_location_service.dart';

/// **假通道** —— 「粗定位权限批没批」这一格。
class _FakeLocationChannel extends DeviceDataChannel {
  _FakeLocationChannel({this.granted = true});

  bool granted;

  @override
  Future<bool> hasOsPermission(String capabilityWire) async {
    // ⚠️ 只认**位置**这一档 —— 别的档一律「没批」（不许顺手放行）。
    if (capabilityWire == Capability.location.wire) return granted;
    return false;
  }

  /// 「用户点了拒绝」那一格 —— **不碰平台通道**（单测不许真去弹系统框）。
  @override
  Future<PermissionRequestOutcome> requestPermissionDetailed(
    String capabilityWire,
  ) async {
    if (granted) {
      return const PermissionRequestOutcome(
        granted: true,
        dialogShown: true,
        permanentlyDenied: false,
        superseded: false,
      );
    }
    // ⚠️ 系统框弹了、用户点了拒绝 ⇒ ⇒ 「下次还能弹」⇒ ⇒ 不是永久拒绝。
    return const PermissionRequestOutcome(
      granted: false,
      dialogShown: true,
      permanentlyDenied: false,
      superseded: false,
    );
  }
}

/// **假读数器** —— 塞一份坐标进去。
class _FakeReader implements DeviceCoordinateReader {
  @override
  Future<DeviceFix> read() async => const DeviceFix(
    latitude: 39.9042,
    longitude: 116.4074,
    accuracyMeters: 30,
    timestampMs: 1731300000000,
    provider: 'network',
  );
}

ClientToolRegistry registryWith(DeviceDataChannel channel) {
  return buildMobileClientTools(
    setAccentColor: (_) async {},
    setDarkMode: (_) async {},
    fetchSurfaceEvents: (_) async => const [],
    generateImage: (_) async => <String, dynamic>{},
    deviceDataChannel: channel,
  );
}

void main() {
  group('位置能力工具（get_current_location）', () {
    test('注册表里有它，挂的是 location 那一档', () {
      final registry = registryWith(_FakeLocationChannel());
      final tool = registry.lookup('get_current_location');
      expect(tool, isNotNull);
      expect(tool!.capability, Capability.location);
      // ⚠️ 授权闸在**档位**上，不在工具上 ⇒ ⇒ 这一格不许自己挂 requiresApproval。
      expect(tool.requiresApproval, isFalse);
    });

    test('发给模型的参数表：声明的正是 location 那一档', () {
      final registry = registryWith(_FakeLocationChannel());
      final tool = registry.lookup('get_current_location')!;
      final props = tool.parameters!['properties'] as Map<String, dynamic>;
      final decl = props['required_permissions'] as Map<String, dynamic>;
      expect(
        ((decl['items'] as Map<String, dynamic>)['enum'] as List),
        ['location'],
      );
    });

    test('声明核对：location 对得上；sms 是越权 ⇒ 拒', () {
      final ok = evaluatePermissionDeclaration(
        capability: Capability.location,
        declared: ['location'],
      );
      expect(ok.ok, isTrue);
      final bad = evaluatePermissionDeclaration(
        capability: Capability.location,
        declared: ['sms'],
      );
      expect(bad.ok, isFalse);
    });

    test('系统权限没批 ⇒ 明确失败（不返回坐标，也不返回 0,0）', () async {
      final tools = CapabilityTools(
        channel: _FakeLocationChannel(granted: false),
        location: DeviceLocationService(reader: _FakeReader()),
      );

      await expectLater(
        tools.readCurrentLocation(<String, dynamic>{}),
        throwsA(isA<StateError>()),
      );
    });

    test('有权限 ⇒ 给的是**粗粒度**那一份（坐标已取整，口径写明）', () async {
      final tools = CapabilityTools(
        channel: _FakeLocationChannel(),
        location: DeviceLocationService(reader: _FakeReader()),
      );

      final result =
          await tools.readCurrentLocation(<String, dynamic>{}) as Map<String, dynamic>;
      final location = result['location'] as Map<String, dynamic>;

      expect(result['granularity'], 'coarse');
      expect(location['granularity'], 'coarse');
      expect(location['source'], 'device');
      expect(location['latitude'], closeTo(39.9, 1e-9));
      expect(location['longitude'], closeTo(116.41, 1e-9));
      // ⚠️ 精度不许报得比实际更准（原始是 30 米 ⇒ ⇒ 至少一格）。
      expect(
        location['accuracyMeters'],
        greaterThanOrEqualTo(kLocationCellDiameterMeters),
      );
    });
  });
}
