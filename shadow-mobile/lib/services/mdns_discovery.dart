import 'dart:async';
import 'package:flutter/services.dart';

class DiscoveredService {
  final String name;
  final String host;
  final int port;
  final Map<String, String> txtRecords;

  DiscoveredService({
    required this.name,
    required this.host,
    required this.port,
    required this.role,
    required this.txtRecords,
  });

  /// TXT `role` 自报值 —— 局域网大脑自报 `telencephalon`（共鸣设备没有它）。
  final String role;

  factory DiscoveredService.fromMap(Map<dynamic, dynamic> map) {
    final txt = Map<String, String>.from(map['txtRecords'] as Map? ?? {});
    return DiscoveredService(
      name: map['name'] as String? ?? '',
      host: map['host'] as String? ?? '',
      port: map['port'] as int? ?? 0,
      role: txt['role'] ?? '',
      txtRecords: txt,
    );
  }

  /// `http://host:port` —— 发现结果 → 端脑地址（写配置槽的那一格）。
  String get brainBaseUrl {
    final h = host.isEmpty ? '' : host;
    return 'http://$h:$port';
  }
}

class MdnsDiscoveryService {
  static const MethodChannel _channel = MethodChannel('com.ibloc.shadow/mdns');

  /// 局域网大脑发现的服务类型 —— 与桌面端 `shadow-desktop/src-tauri/src/mdns.rs`
  /// 的 [`BRAIN_SERVICE_TYPE`] 逐字一致（`check-lan-discovery.mjs` 钉着这一格）。
  static const brainServiceType = '_ibloc-brain._tcp';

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
