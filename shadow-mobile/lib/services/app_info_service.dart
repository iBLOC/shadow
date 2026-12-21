import 'package:flutter/services.dart';

/// 「应用信息」—— 设置 → 系统与诊断那张卡读的数据面（2026-12-21）。
///
/// ## ⚠️ 真值在宿主，Dart 不猜
///
/// 版本名／版本号来自 `PackageManager`（真相源 = pubspec.yaml 的 `version`），
/// 构建时间／构建提交来自 `BuildConfig`（gradle 构建期打进去）——
/// **Dart 侧不从 `String.fromEnvironment` 另编一份**：两份来源迟早各说各话。
///
/// ## ⚠️ 读不到 ≠ 没有
///
/// 桥不在（widget 测试／平台没接）⇒ 返回 `null` —— 卡上**明说「读不到」**，
/// **不许**拿 `0.0.0`／空串冒充数据（那是把失败伪装成值）。
class AppBuildInfo {
  /// 版本名（= pubspec.yaml 的 version，如 `0.0.1`）。
  final String version;

  /// 版本号（覆盖安装递增的那枚）。
  final int versionCode;

  /// 包名（debug 档是 `.devicetest` 后缀的另一个包 ⇒ 自报真名）。
  final String packageName;

  /// 构建时间（UTC，ISO 8601 形状；gradle 打进去）。
  final String buildTime;

  /// 构建提交（git 短哈希；取不到 ⇒ `unknown`）。
  final String buildCommit;

  /// Android 系统档（SDK int）。
  final int sdkInt;

  /// 首选 ABI（与 jniLibs 只带 arm64-v8a 的口径一致）。
  final String abi;

  const AppBuildInfo({
    required this.version,
    required this.versionCode,
    required this.packageName,
    required this.buildTime,
    required this.buildCommit,
    required this.sdkInt,
    required this.abi,
  });

  /// wire 形状逐格读，缺格**落 `unknown`／0**（不抛——半截数据也比崩好，
  /// 卡上会照实画出来）。
  factory AppBuildInfo.fromJson(Map<dynamic, dynamic> raw) {
    String str(String key) => raw[key]?.toString() ?? 'unknown';
    return AppBuildInfo(
      version: str('version'),
      versionCode: (raw['versionCode'] as num?)?.toInt() ?? 0,
      packageName: str('packageName'),
      buildTime: str('buildTime'),
      buildCommit: str('buildCommit'),
      sdkInt: (raw['sdkInt'] as num?)?.toInt() ?? 0,
      abi: str('abi'),
    );
  }
}

class AppInfoService {
  /// 通道名必须与宿主 `MainActivity.kt` 的 `APP_INFO_CHANNEL` 一字不差。
  static const MethodChannel _channel = MethodChannel(
    'com.ibloc.shadow/app_info',
  );

  /// 取应用信息 —— 桥不在／平台报错 ⇒ `null`（「读不到」，不是「没有」）。
  static Future<AppBuildInfo?> fetch() async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>('getAppInfo');
      if (raw == null) return null;
      return AppBuildInfo.fromJson(raw);
    } on MissingPluginException {
      return null;
    } on PlatformException {
      return null;
    }
  }
}
