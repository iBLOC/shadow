import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/brain_model_source_provider.dart';
import 'package:shadow_mobile/providers/telencephalon_provider.dart';
import 'package:shadow_mobile/services/database/app_settings.dart';
import 'package:shadow_mobile/services/telencephalon/telencephalon_client.dart';
import 'package:shadow_mobile/widgets/brain/capability_default_section.dart';

import 'test_helper.dart';

/// 「**TTS 音色**」那一格（2026-11-21 音色刀）。
///
/// ⚠️ 用户原话：「tts 模型的音色依然无法被选择，每个 tts 模型都有内置的
/// 音色」—— 这一格钉的是：
/// ① 音色下拉**在场**（选项来自端脑 capability-catalog 的 `voices`）；
/// ② 选中 ⇒ 下发大脑面第三格 `tts_voice`（**三态**：值／null）；
/// ③ **没有清单的模型不画空下拉**（只给一句状态话）——选了没人用＝失败
/// 长得像成功。
void main() {
  testSetup();

  late _FakeTelencephalonClient fakeClient;

  /// 端脑面（能力目录）：带音色清单。
  CapabilityDefaultsView viewWithVoices(Map<String, List<String>> voices) =>
      CapabilityDefaultsView(
        capabilities: const ['llm', 'tts'],
        engineResolved: const ['asr', 'tts'],
        registered: const <String, List<String>>{
          'asr': ['whisper-model'],
          'tts': [],
        },
        voices: voices,
      );

  Widget buildSection({
    CapabilityDefaultsView? view,
    Map<String, String> defaults = const {'tts': 'speech-02-hd'},
    String? ttsVoice = 'female-shaonv',
  }) {
    fakeClient = _FakeTelencephalonClient()
      ..serverDefaults = defaults
      ..serverTtsVoice = ttsVoice;
    return ProviderScope(
      overrides: [
        brainProviderOptionsProvider.overrideWith(
          (ref) => Future.value(usableBrainOptions(const [])),
        ),
        capabilityDefaultsProvider.overrideWith(
          (ref) => Future.value(
            view ??
                viewWithVoices(const {
                  'speech-02-hd': [
                    'female-shaonv',
                    'female-yujie',
                    'male-qn-qingse',
                  ],
                }),
          ),
        ),
        capabilityOptionsProvider.overrideWith(
          (ref) => Future.value(
            capabilityOptionsByCapability(
              const {},
              const ['asr', 'tts'],
              const <String, List<String>>{
                'asr': ['whisper-model'],
                'tts': [],
              },
            ),
          ),
        ),
        appSettingsRepositoryProvider.overrideWithValue(_FakeAppSettings()),
        telencephalonClientProvider.overrideWithValue(fakeClient),
      ],
      child: const MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: SingleChildScrollView(child: CapabilityDefaultSection()),
        ),
      ),
    );
  }

  /// 音色那一行的下拉（按 label 文本找）。
  final voiceDropdown = find.byWidgetPredicate((w) {
    final key = w.key;
    return w is DropdownButtonFormField<String> &&
        key is ValueKey<String> &&
        key.value.startsWith('tts-voice-');
  });

  testWidgets('音色下拉在场，选项来自端脑的 voices', (tester) async {
    await tester.pumpWidget(buildSection());
    await tester.pumpAndSettle();

    expect(voiceDropdown, findsOneWidget);
    // ⚠️ 展开看菜单项（`DropdownButtonFormField` 不暴露 items 字段）。
    await tester.tap(voiceDropdown);
    await tester.pumpAndSettle();
    expect(find.text('female-shaonv'), findsWidgets);
    expect(find.text('female-yujie'), findsWidgets);
    expect(find.text('male-qn-qingse'), findsWidgets);
  });

  testWidgets('选一枚音色 ⇒ 下发大脑面第三格（值）', (tester) async {
    await tester.pumpWidget(buildSection());
    await tester.pumpAndSettle();

    await tester.tap(voiceDropdown);
    await tester.pumpAndSettle();
    await tester.tap(find.text('female-yujie').last);
    await tester.pumpAndSettle();

    expect(fakeClient.lastTtsVoice, isNotNull);
    expect(fakeClient.lastTtsVoice!.value, 'female-yujie');
  });

  testWidgets('选「跟随模型默认音色」⇒ 下发 null（清空，不是缺席）', (
    tester,
  ) async {
    await tester.pumpWidget(buildSection());
    await tester.pumpAndSettle();

    await tester.tap(voiceDropdown);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Follow the model\'s default voice').last);
    await tester.pumpAndSettle();

    expect(fakeClient.lastTtsVoice, isNotNull);
    expect(fakeClient.lastTtsVoice!.value, isNull, reason: 'clear must be null, not absent');
  });

  testWidgets('⚠️ 模型没有内置音色清单 ⇒ 不画空下拉，只给一句状态话', (
    tester,
  ) async {
    await tester.pumpWidget(
      buildSection(
        view: viewWithVoices(const {}),
        defaults: const {'tts': 'voxcpm2'},
      ),
    );
    await tester.pumpAndSettle();

    expect(voiceDropdown, findsNothing);
    expect(find.textContaining('voxcpm2'), findsWidgets);
  });

  testWidgets('MiMo 那一族：九枚（含中文音色）逐字在下拉里', (tester) async {
    // ⚠️ **这一格钉的是「族」不是「某枚」** —— MiMo 的官方预置音色清单
    // （**文档出处**）是：mimo_default／冰糖／茉莉／苏打／白桦／Mia／Chloe／
    // Milo／Dean ⇒ ⇒ 而 **voice id 可以是中文**（MiniMax 那族是英文连字符）
    // ⇒ ⇒ 「下拉只认 ASCII id」的界面在这一族上**会整列丢掉**。
    //
    // ⚠️ 客户端是**精确键查找**（`voices[当前 tts 模型]`）⇒ ⇒ 这一格同时
    // 钉住「键对得上」——MiMo 的型号 id 在目录面里是**裸的** `mimo-v2.5-tts`
    // ⇒ ⇒ 键命中 ⇒ ⇒ 下拉才有内容。
    await tester.pumpWidget(
      buildSection(
        view: viewWithVoices(const {
          'mimo-v2.5-tts': [
            'mimo_default',
            '冰糖',
            '茉莉',
            '苏打',
            '白桦',
            'Mia',
            'Chloe',
            'Milo',
            'Dean',
          ],
        }),
        defaults: const {'tts': 'mimo-v2.5-tts'},
        ttsVoice: 'mimo_default',
      ),
    );
    await tester.pumpAndSettle();

    expect(voiceDropdown, findsOneWidget);
    await tester.tap(voiceDropdown);
    await tester.pumpAndSettle();
    for (final v in [
      'mimo_default',
      '冰糖',
      '茉莉',
      '苏打',
      '白桦',
      'Mia',
      'Chloe',
      'Milo',
      'Dean',
    ]) {
      expect(find.text(v), findsWidgets, reason: '$v must be offered');
    }
  });

  testWidgets('选一枚中文音色 ⇒ 下发的就是那枚中文 id', (tester) async {
    await tester.pumpWidget(
      buildSection(
        view: viewWithVoices(const {
          'mimo-v2.5-tts': ['mimo_default', '冰糖', '茉莉'],
        }),
        defaults: const {'tts': 'mimo-v2.5-tts'},
        ttsVoice: 'mimo_default',
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(voiceDropdown);
    await tester.pumpAndSettle();
    await tester.tap(find.text('冰糖').last);
    await tester.pumpAndSettle();

    expect(fakeClient.lastTtsVoice, isNotNull);
    expect(fakeClient.lastTtsVoice!.value, '冰糖');
  });
}

class _FakeTelencephalonClient extends TelencephalonClient {
  Map<String, String> serverDefaults = const {};
  String? serverTtsVoice;

  /// 最后一次下发的音色三态（`{value: …}`；null ＝ 显式清空）。
  ({String? value})? lastTtsVoice;

  @override
  Future<Map<String, dynamic>> getCapabilityDefaults() async => {
    'capabilities': const ['llm', 'tts'],
    'engine_resolved': const ['asr', 'tts'],
    'registered': const <String, List<String>>{
      'asr': ['whisper-model'],
      'tts': [],
    },
    'voices': const <String, List<String>>{
      'speech-02-hd': ['female-shaonv', 'female-yujie', 'male-qn-qingse'],
    },
  };

  @override
  Future<Map<String, dynamic>> getBrainModelDefaults() async => {
    'defaults': Map<String, String>.from(serverDefaults),
    'lobe_defaults': const <String, Map<String, String>>{},
    if (serverTtsVoice != null) 'tts_voice': serverTtsVoice,
  };

  @override
  Future<Map<String, dynamic>> setBrainModelDefaults(
    Map<String, String> defaults, {
    Map<String, Map<String, String>>? lobeDefaults,
    ({String? value})? ttsVoice,
  }) async {
    lastTtsVoice = ttsVoice;
    return {
      'defaults': Map<String, String>.from(defaults),
      'lobe_defaults': const <String, Map<String, String>>{},
      'tts_voice': ttsVoice?.value,
    };
  }
}

class _FakeAppSettings implements AppSettingsRepository {
  final Map<String, String> values = {};

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}
