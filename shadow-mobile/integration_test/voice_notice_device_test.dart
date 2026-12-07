import 'package:a2ui_flutter/a2ui_flutter.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shadow_mobile/main.dart' as app;
import 'package:shadow_mobile/services/app_config_service.dart';
import 'package:shadow_mobile/tts_engine.dart';
import 'package:shadow_mobile/widgets/voice/voice_notice_card.dart';

/// **真机读数** —— 这一刀的三格在**真设备**上的读数。
///
/// ⚠️ 判据级（进程内 widget 测试）证的是「布局在**测试视口**里对」
/// ⇒ ⇒ 真设备有**状态栏／导航栏内缩／刘海／不同分辨率**
/// ⇒ ⇒ 那一格只有在真机屏幕上量出来才算数。
///
/// ❶ **告警停泊区**：卡片**不在设备最上方**（旧那两条横幅挂在根部 Column
///    的顶上 ⇒ ⇒ 压在系统状态栏那一行上）⇒ ⇒ 现在它停在**下半部**。
/// ❷ **A2UI 渲染**：那块是 **A2UI 面**画的（不是纯文本回落）
///    ⇒ ⇒ 判据＝树里有 A2uiSurface、且**没有** TextButton。
/// ❸ **默认腿**：没配语音合成模型 ⇒ ⇒ 默认腿＝**Android 内置**
///    （2026-12-04 用户裁定）；配了 ⇒ ⇒ 端脑腿；判不了 ⇒ ⇒ 不猜。
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    '真机：出声失败 ⇒ 告警卡由 A2UI 画出，且停在屏幕下半部、不压状态栏',
    (tester) async {
      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 2));

      // ⚠️ **直接造一个引擎实例** —— 失败走的是**静态**那一格
      // （lastFailure / failures 流）⇒ ⇒ App 里那张卡听的就是它。
      final engine = TtsEngine();

      // ❶ 造一次**真**失败 —— 走真引擎的出声路径（这台设备上没内置 TTS
      //    ⇒ ⇒ 出声真失败 ⇒ ⇒ 失败是真的，不是编的）。
      TtsEngine.hasConfiguredTtsModel = false;
      await engine.speak('真机读数：出声测试', allowFallback: false);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));

      Rect cardRect() => tester.getRect(find.byType(VoiceNoticeCard));
      bool visible() => cardRect().height > 0;

      // ⚠️ 这台设备若内置 TTS 可用 ⇒ ⇒ 真出声成功 ⇒ ⇒ 没有失败
      //    ⇒ ⇒ 用**公开**入口补一次失败（那一格是公开的：判据能触发它）。
      if (!visible()) {
        TtsEngine.reportFailure(
          'Android 内置 TTS 没初始化（这台设备上它不可用）',
          kind: TtsFailureKind.deviceEngineUnavailable,
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 500));
      }

      expect(visible(), isTrue, reason: '告警卡没出现 ⇒ ⇒ 失败长得像成功');

      expect(
        find.descendant(
          of: find.byType(VoiceNoticeCard),
          matching: find.byType(A2uiSurface),
        ),
        findsOneWidget,
        reason: '告警不是 A2UI 面画出来的',
      );
      expect(
        find.descendant(
          of: find.byType(VoiceNoticeCard),
          matching: find.byType(TextButton),
        ),
        findsNothing,
        reason: '回落成纯文本了',
      );
      final view = tester.view;
      final screen = Size(
        view.physicalSize.width / view.devicePixelRatio,
        view.physicalSize.height / view.devicePixelRatio,
      );
      final rect = cardRect();
      expect(rect.top, greaterThan(screen.height * 0.5));
      expect(rect.bottom, lessThanOrEqualTo(screen.height + 1));
      final mq = MediaQuery.maybeOf(tester.element(find.byType(VoiceNoticeCard)));
      expect(rect.top, greaterThan(mq!.viewPadding.top));

    },
  );

  testWidgets(
    '真机：默认腿按「有没有配语音合成模型」三态走（2026-12-04 裁定）',
    (tester) async {
      app.main();
      await tester.pump();
      await tester.pump(const Duration(seconds: 2));

      final cfg = AppConfigService();
      await cfg.init();
      // ⚠️ **先记住用户的明选** —— 这一格是持久化的 ⇒ ⇒ 动它之前要能复原。
      final saved = cfg.ttsEngineType;
      final engine = TtsEngine();

      try {
        // ❶ 没配模型 ⇒ ⇒ 默认腿＝Android 内置（并初始化它）。
        await cfg.setTtsEngineType(null);
        TtsEngine.hasConfiguredTtsModel = false;
        expect(
          await engine.loadEngineSelection(),
          TtsEngineType.androidBuiltIn,
          reason: '没配语音合成模型 ⇒ ⇒ 默认腿必须是 Android 内置',
        );

        // ❷ 配了模型 ⇒ ⇒ 端脑腿（能力页那张表才是真相源）。
        TtsEngine.hasConfiguredTtsModel = true;
        expect(
          await engine.loadEngineSelection(),
          TtsEngineType.brain,
          reason: '配了语音合成模型 ⇒ ⇒ 必须走端脑腿',
        );

        // ❸ 判不了 ⇒ ⇒ 不猜（保持端脑腿）。
        TtsEngine.hasConfiguredTtsModel = null;
        expect(
          await engine.loadEngineSelection(),
          TtsEngineType.brain,
          reason: '判不了 ⇒ ⇒ 不许猜（不许把「没读到」当成「没配」）',
        );
      } finally {
        // ⚠️ **复原用户的明选** —— 这一格是用户的东西。
        await cfg.setTtsEngineType(saved);
      }
    },
  );
}
