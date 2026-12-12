import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/services/database/app_settings.dart';
import 'package:shadow_mobile/widgets/brain/capability_default_section.dart';
import 'package:shadow_mobile/widgets/models/capability_labels.dart';

import 'test_helper.dart';

/// 「当前默认值」那一格 —— **第三种原因**：「这一族引擎没编进这一版产物」。
///
/// ⚠️⚠️ **这一条是补「两端不对等」那笔账的**（2026-12-09）—— 上一刀把纯
/// 函数层两端都补齐了（桌面端 6 条 ＋ 移动端 6 条）⇒ ⇒ 但**界面层**只有
/// 桌面端有（4 条）⇒ ⇒ 手机上那一格**界面怎么说的**从没被量过 ⇒ ⇒
/// ⇒ 这一条补上 ⇒ ⇒ 两端对等。
///
/// ⚠️ **这一刀钉的是「不许混成一句」** —— 「用不了」本来有三种原因：
///   ① 端脑**不服务**这一档（背后没有调用入口）；
///   ② 那个模型 id **还没注册**（注册一下就好）；
///   ③ **这一族引擎压根没编进这一版产物**（**永远注册不上**）。
/// ⇒ ⇒ ③ 混进 ② ⇒ ⇒ 用户以为「注册一下引擎就好了」⇒ ⇒ 那是假的
/// ⇒ ⇒ ⇒ 所以 ③ **单独一块**、单独一句话、单独带**大脑的原话**。
/// **设置仓储的替身** —— 立刻答完（不许挂住）。
///
/// ⚠️ **为什么要替** —— 真那一份走 SQLite ⇒ ⇒ `BrainModelSourceNotifier._load()`
///   会在**测试结束之后**才回来 ⇒ ⇒ 那时 notifier 已被 dispose ⇒ ⇒ 抛
///   「Tried to use … after `dispose` was called」⇒ ⇒ 用例**红了**（而且红得
///   莫名其妙）⇒ ⇒ 这里让它**立刻**答完 ⇒ ⇒ 那一拍在 `pumpAndSettle` 里就
///   落地了（**不许**把「异步尾巴」漏到 tearDown 里）。
class _FakeSettings extends AppSettingsRepository {
  @override
  Future<String?> get(String key) async => null;

  @override
  Future<void> set(String key, String value) async {}

  @override
  Future<void> remove(String key) async {}
}

void main() {
  testSetup();

  /// **大脑的原话**（逐字）—— neuron's `/v1/models` 那一列原样带出去。
  const reason =
      "This build does not include the 'sherpa' engine for the asr tier (engines built into this build: candle).";

  Future<void> pumpSection(
    WidgetTester tester, {
    required Map<String, String> defaults,
    Map<String, String> unsupportedById = const {},
  }) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          capabilityDefaultsProvider.overrideWith(
            (ref) => const CapabilityDefaultsView(
              capabilities: ['llm', 'asr', 'tts'],
              engineResolved: ['asr', 'tts'],
              registered: {'asr': [], 'tts': []},
              served: ['llm', 'asr', 'tts'],
              globalDefaultConsumed: ['asr', 'tts'],
            ),
          ),
          brainModelDefaultsProvider.overrideWith(
            (ref) => BrainModelDefaultsView(defaults: defaults),
          ),
          capabilityOptionsProvider.overrideWith(
            (ref) => const <String, List<CapabilityCandidateOption>>{},
          ),
          brainUnsupportedByIdProvider.overrideWith(
            (ref) => unsupportedById,
          ),
          // ⚠️ **设置仓储替身** —— 不让那一拍的异步尾巴漏到 tearDown。
          appSettingsRepositoryProvider.overrideWith((ref) => _FakeSettings()),
        ],
        child: const MaterialApp(
          localizationsDelegates: [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: [Locale('zh'), Locale('en')],
          locale: Locale('zh'),
          home: Scaffold(
            body: SingleChildScrollView(child: CapabilityDefaultSection()),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets(
    '⚠️ 默认值指向那一族 ⇒ 单独一块 ＋ 带**大脑的原话**（逐字）＋ 不与「还没注册」重复',
    (tester) async {
      await pumpSection(
        tester,
        defaults: const {'asr': 'sherpa-model'},
        unsupportedById: const {'sherpa-model': reason},
      );
      final l10n = l10nOf(tester);

      // ⚠️ **第三族那一句话**（从 l10n 取，不写死中文 ⇒ 翻译一改，测试跟着改）。
      expect(
        find.text(l10n.capabilityDefaultsEngineNotBuiltNow),
        findsOneWidget,
        reason: '「这一族引擎没编进这一版产物」要单独说',
      );
      // ⚠️ **大脑的原话逐字在屏上**（不许客户端自己编一句）。
      expect(find.text(reason), findsOneWidget);

      // ⚠️⚠️ **不许混进「还没注册」那一族** —— 这一族**永远**注册不上 ⇒ ⇒
      //   说「还没注册」＝骗人（用户会一直去注册，注册不上）。
      expect(find.text(l10n.capabilityDefaultsUnusableNow), findsNothing);

      // ⚠️ **同一枚只出现一次** —— 两族各出现一次＝同一句话说了两遍、其中
      //   一遍还是错的 ⇒ ⇒ 这一条判据是**承重**的。
      final line =
          '${catalogCapabilityLabel(l10n, 'asr')} · sherpa-model';
      expect(find.text(line), findsOneWidget);
    },
  );

  testWidgets('负控：目录面说**支持**（映射里是别的 id）⇒ 不报第三族', (tester) async {
    await pumpSection(
      tester,
      defaults: const {'asr': 'whisper-base'},
      unsupportedById: const {'sherpa-model': reason},
    );
    final l10n = l10nOf(tester);
    expect(find.text(l10n.capabilityDefaultsEngineNotBuiltNow), findsNothing);
  });

  testWidgets('负控：目录面**没给这一列**（读不到 ⇒ 空表）⇒ 不报（判不了 ≠ 判成不行）', (tester) async {
    await pumpSection(tester, defaults: const {'asr': 'sherpa-model'});
    final l10n = l10nOf(tester);
    expect(find.text(l10n.capabilityDefaultsEngineNotBuiltNow), findsNothing);
  });
}
