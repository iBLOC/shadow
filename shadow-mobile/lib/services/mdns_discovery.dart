import 'package:flutter/services.dart';

/// mDNS 扫到的一台服务。
///
/// ⚠️ **局域网大脑那一族已退场**（2026-12-04 用户裁定：局域网发现很不安全，
/// 整条删除）⇒ ⇒ 这里不再有「扫到一台大脑 ⇒ 变出端脑地址」那一格
/// （`brainServiceType` / `brainBaseUrl` / `role` 连同选择器一起摘掉）；
/// 剩下的只有**设备发现**（`_shadow._tcp`）那一条，且只在零信任开启时可用。
class DiscoveredService {
  final String name;
  final String host;
  final int port;
  final Map<String, String> txtRecords;

  DiscoveredService({
    required this.name,
    required this.host,
    required this.port,
    required this.txtRecords,
  });

  factory DiscoveredService.fromMap(Map<dynamic, dynamic> map) {
    final txt = Map<String, String>.from(map['txtRecords'] as Map? ?? {});
    return DiscoveredService(
      name: map['name'] as String? ?? '',
      host: map['host'] as String? ?? '',
      port: map['port'] as int? ?? 0,
      txtRecords: txt,
    );
  }
}

class MdnsDiscoveryService {
  static const MethodChannel _channel = MethodChannel('com.ibloc.shadow/mdns');

  /// 泛化入口：任意服务类型都能扫（Android 侧本来就从 Dart 接 serviceType
  /// —— `MainActivity.kt` 的 `discoverMdns` 分支 —— 所以这里零 Android 改动）。
  static Future<List<DiscoveredService>> discover({
    required String serviceType,
    int timeoutSeconds = 5,
  }) async {
    try {
      final result = await _channel.invokeMethod<List<dynamic>>(
        'discoverMdns',
        {'serviceType': serviceType, 'timeout': timeoutSeconds * 1000},
      );

      if (result == null) return [];

      return result
          .map((e) => DiscoveredService.fromMap(e as Map<dynamic, dynamic>))
          .toList();
    } on PlatformException catch (e) {
      throw Exception('mDNS discovery failed: ${e.message}');
    }
  }

  /// 共鸣设备发现（历史线）—— 泛化入口的薄壳。
  static Future<List<DiscoveredService>> discoverResonance({
    int timeoutSeconds = 5,
  }) {
    return discover(
      serviceType: '_shadow._tcp',
      timeoutSeconds: timeoutSeconds,
    );
  }

  static Future<DiscoveredService?> resolveService(String serviceName) async {
    try {
      final result = await _channel.invokeMethod<Map<dynamic, dynamic>>(
        'resolveMdns',
        {'serviceName': serviceName},
      );

      if (result == null) return null;

      return DiscoveredService.fromMap(result);
    } on PlatformException catch (e) {
      throw Exception('mDNS resolve failed: ${e.message}');
    }
  }
}
