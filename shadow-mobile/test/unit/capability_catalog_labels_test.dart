import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_en.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_zh.dart';
import 'package:shadow_mobile/widgets/models/capability_labels.dart';

/// **目录面那一档的文案** —— 每一档都要说人话（2026-12-07）。
///
/// ⚠️ **这一刀钉的是「`vad` 那一行不许显示生词」**：端脑的能力词表里**已经有
/// `vad`**（那一刀把它并进了 `served` ＋ `registered`）⇒ ⇒ 目录面会**列出**
/// 这一档 ⇒ ⇒ 而客户端没有这一档的文案 ⇒ ⇒ 模型页那一行显示的是**生词
/// `vad`**（default 分支原样显示 ⇒ ⇒ 「不吞」是对的，但**没有词就是没有词**）
/// ⇒ ⇒ 与桌面端**同一句**（zh「语音活动检测」／en「Voice activity detection」）。
///
/// ⚠️ **负控钉的是「不吞」那一格**：认不出的能力档**原样显示**（不许吞成空串）
/// ⇒ ⇒ 这一格不许被这一刀顺手改掉 ⇒ ⇒ 它同时也是「default 分支还活着」的证据。
void main() {
  test('语音活动检测那一档有中文文案（不许显示生词 vad）', () {
    final l10n = AppLocalizationsZh();
    final label = catalogCapabilityLabel(l10n, 'vad');
    expect(label, '语音活动检测');
    expect(label, isNot('vad'));
    expect(label, isNotEmpty);
  });

  test('英语那一档也有文案（不许落回中文、也不许是生词）', () {
    final l10n = AppLocalizationsEn();
    final label = catalogCapabilityLabel(l10n, 'vad');
    expect(label, 'Voice activity detection');
    expect(label, isNot('vad'));
    // 两个语种**各说各的话** ⇒ ⇒ 证明两个词表都落到位（不是其中一份兜底）。
    expect(label, isNot(catalogCapabilityLabel(AppLocalizationsZh(), 'vad')));
  });

  test('认不出的能力档原样显示（不吞）', () {
    final l10n = AppLocalizationsZh();
    expect(catalogCapabilityLabel(l10n, 'totally-unknown'), 'totally-unknown');
    expect(catalogCapabilityLabel(l10n, null), '');
  });
}