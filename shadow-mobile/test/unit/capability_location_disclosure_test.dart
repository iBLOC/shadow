import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_en.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_zh.dart';
import 'package:shadow_mobile/services/capabilities/capability.dart';
import 'package:shadow_mobile/services/capabilities/capability_i18n.dart';

/// **定位那一档的授权卡文案**（2026-12-09）—— 判据。
///
/// ⚠️ **为什么这一格必须有判据**：授权卡上那句话是**用户点头前读到的唯一说明**
/// ⇒ ⇒ 它一旦与真实行为脱节 ⇒ ⇒ 用户点头点的就是一个**不存在的承诺**
/// ⇒ ⇒ 那是「失败长得像成功」的**界面版本**。
/// ⚠️ 2026-12-08 那句话写的是「**只取经纬度**」⇒ ⇒ 2026-12-09 补上逆地理
/// 之后**这对坐标会出设备**去一个免密钥的第三方 ⇒ ⇒ 那句话**已经不成立**
/// ⇒ ⇒ 必须改，而且必须**钉住**（不然下一次改工具又会把文案落在后面）。
void main() {
  group('定位授权卡文案（用户点头前读到的唯一说明）', () {
    test('中文：说清「把经纬度反查成城市名」', () {
      final text =
          capabilityRequestText(AppLocalizationsZh(), Capability.location);
      expect(text, contains('反查'));
      expect(text, contains('城市名'));
    });

    test('英文：说清 reverse-look-up ＋ city name', () {
      final text =
          capabilityRequestText(AppLocalizationsEn(), Capability.location);
      expect(text, contains('reverse'));
      expect(text, contains('city name'));
    });

    test('两门语言都**不许**再说「只取经纬度」（那句话已经不成立）', () {
      expect(
        capabilityRequestText(AppLocalizationsZh(), Capability.location),
        isNot(contains('只取经纬度')),
        reason: '逆地理那一格补上之后，这句话是**假话**',
      );
      expect(
        capabilityRequestText(AppLocalizationsEn(), Capability.location),
        isNot(contains('coordinates only')),
        reason: '逆地理那一格补上之后，这句话是**假话**',
      );
    });

    test('两门语言都要说清「坐标会发给第三方」这一格', () {
      expect(
        capabilityRequestText(AppLocalizationsZh(), Capability.location),
        contains('逆地理'),
        reason: '坐标会出设备 ⇒ ⇒ 用户点头前必须看得见',
      );
      expect(
        capabilityRequestText(AppLocalizationsEn(), Capability.location),
        contains('reverse-geocoding'),
        reason: '坐标会出设备 ⇒ ⇒ 用户点头前必须看得见',
      );
    });
  });
}
