import 'package:shadow_mobile/services/database/app_settings.dart';


/// **内存替身** —— 那一格落盘（既有 `app_settings` 表）在判据里**不许碰真盘**。
///
/// ⚠️ 只替**读／写**两格 ⇒ ⇒ 表还是那张表、键还是那些键 ⇒ ⇒ 判的是
/// 「有没有落盘、落的是哪一档」，不是「另造了一个台账」。
class FakeAppSettings extends AppSettingsRepository {
  final Map<String, String> values = <String, String>{};

  @override
  Future<String?> get(String key) async => values[key];

  @override
  Future<void> set(String key, String value) async {
    values[key] = value;
  }

  @override
  Future<void> remove(String key) async {
    values.remove(key);
  }
}
