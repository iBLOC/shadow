import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/widgets/models/capability_labels.dart';

/// **模型形态**词表（llm / vlm / slm / vslm）的用户语言判据。
///
/// ⚠️ **形态 ≠ 能力档** —— 能力档说的是「做什么」（asr / tts / forecast …）；
/// 形态说的是「**是什么形状的模型**」（能不能看图、能不能听声音）。
/// 用户原话：「**vlm 可以向下兼容成 llm，但 llm 不能兼容成 vlm**」
/// ⇒ ⇒ 界面上必须能分清「文本模型」与「视觉模型」—— 说错就是
/// 「纯文本模型看不了图却被说成能顶上」（失败长得像成功）。
///
/// ⚠️ **用户语言不出现缩写**（产品要求）：那一栏说「视觉模型」，不说
/// 「vlm」⇒ ⇒ 四档逐字钉死。
void main() {
  /// 拿一份中文 l10n（形态标签全是用户语言，钉的是**译文**）。
  Future<AppLocalizations> zhL10n(WidgetTester tester) async {
    late AppLocalizations l10n;
    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        locale: const Locale('zh'),
        home: Builder(
          builder: (context) {
            l10n = AppLocalizations.of(context)!;
            return const SizedBox.shrink();
          },
        ),
      ),
    );
    await tester.pumpAndSettle();
    return l10n;
  }

  testWidgets('⚠️ 四档形态逐字钉死（用户语言，不是缩写）', (tester) async {
    final l10n = await zhL10n(tester);

    expect(modelClassLabel(l10n, 'llm'), l10n.modelClassLlm);
    expect(modelClassLabel(l10n, 'vlm'), l10n.modelClassVlm);
    expect(modelClassLabel(l10n, 'slm'), l10n.modelClassSlm);
    expect(modelClassLabel(l10n, 'vslm'), l10n.modelClassVslm);

    // ⚠️ **四档互不相同** —— 形态词表不许塌成两三个说法。
    final labels = <String>{
      l10n.modelClassLlm,
      l10n.modelClassVlm,
      l10n.modelClassSlm,
      l10n.modelClassVslm,
    };
    expect(labels.length, 4, reason: '四档形态必须各有各的说法：$labels');
  });

  testWidgets('⚠️ 界面文案里不出现 llm/vlm/slm/vslm 缩写', (tester) async {
    final l10n = await zhL10n(tester);

    for (final entry in {
      'llm': l10n.modelClassLlm,
      'vlm': l10n.modelClassVlm,
      'slm': l10n.modelClassSlm,
      'vslm': l10n.modelClassVslm,
    }.entries) {
      expect(
        entry.value.toLowerCase(),
        isNot(contains(entry.key)),
        reason: '形态「${entry.key}」的用户语言不许露出缩写本身',
      );
    }
  });

  testWidgets('⚠️ 认不出的形态原样显示（不吞、不编）', (tester) async {
    final l10n = await zhL10n(tester);
    // ⚠️ 端脑将来若下发新形态词，客户端**原样显示**（不静默换成别的说法
    // —— 换了就是「界面说的那一类」与「端脑说的那一类」不是一回事）。
    expect(modelClassLabel(l10n, 'xsr'), 'xsr');
    expect(modelClassLabel(l10n, null), '');
  });
}
