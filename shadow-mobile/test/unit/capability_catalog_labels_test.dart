import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_en.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_zh.dart';
import 'package:shadow_mobile/widgets/models/capability_labels.dart';

/// **目录面那一档的文案** —— 每一档都要说人话，而且**两仓不许各说各话**（2026-12-07）。
///
/// ⚠️ **这一刀钉三件事**：
/// ❶ **`vad` 那一行不许显示生词** —— 端脑的能力词表里**已经有 `vad`**（那一刀把它并进了
///    `served` ＋ `registered`）⇒ ⇒ 目录面**会列出**这一档 ⇒ ⇒ 而客户端没有这一档的
///    文案 ⇒ ⇒ 模型页那一行显示的是**生词 `vad`**（default 分支原样显示 ⇒ ⇒ 「不吞」是对的，
///    但**没有词就是没有词**）。
/// ❷ **四档逐字钉住**（llm／asr／tts／vad）⇒ ⇒ 桌面端同一槽位说的是**同一句**
///    （zh「文本模型／语音识别／语音合成／语音活动检测」）⇒ ⇒ 两仓不许漂。
/// ❸ **「不吞」那一格不许被顺手改掉** —— 认不出的能力档**原样显示**（不许吞成空串）
///    ⇒ ⇒ 它同时是「default 分支还活着」的证据。
const _zh = <String, String>{
  'llm': '文本模型',
  'asr': '语音识别',
  'tts': '语音合成',
  'vad': '语音活动检测',
};

const _en = <String, String>{
  'llm': 'Text model',
  'asr': 'Speech recognition',
  'tts': 'Speech synthesis',
  'vad': 'Voice activity detection',
};

void main() {
  test('四档在中文里逐字是那四句（不许生词、不许漂）', () {
    final l10n = AppLocalizationsZh();
    _zh.forEach((cap, want) {
      final got = catalogCapabilityLabel(l10n, cap);
      expect(got, want, reason: '中文的 $cap 那一档说错了');
      expect(got, isNot(cap));
      expect(got, isNotEmpty);
    });
  });

  test('四档在英语里逐字是那四句（不许落回中文）', () {
    final l10n = AppLocalizationsEn();
    _en.forEach((cap, want) {
      final got = catalogCapabilityLabel(l10n, cap);
      expect(got, want, reason: '英语的 $cap 那一档说错了');
      expect(got, isNot(cap));
      // 两个语种**各说各的话** ⇒ ⇒ 两份词表都落到位（不是其中一份兜底）。
      expect(got, isNot(catalogCapabilityLabel(AppLocalizationsZh(), cap)));
    });
  });

  test('认不出的能力档原样显示（不吞）', () {
    final l10n = AppLocalizationsZh();
    expect(catalogCapabilityLabel(l10n, 'totally-unknown'), 'totally-unknown');
    expect(catalogCapabilityLabel(l10n, null), '');
  });
}
