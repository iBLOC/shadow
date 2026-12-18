import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/providers/companion_loop_provider.dart';
import 'package:shadow_mobile/providers/conversation_mode_provider.dart';
import 'package:shadow_mobile/providers/service_provider.dart';
import 'package:shadow_mobile/providers/theme_provider.dart';
import 'package:shadow_mobile/screens/chat_screen.dart';
import 'package:shadow_mobile/services/companion_vad.dart';
import 'package:shadow_mobile/widgets/chat/companion_mode_entry.dart';
import 'package:shadow_mobile/widgets/chat/long_conversation_bar.dart';

import 'test_helper.dart';

/// **陪伴模式页面「第二轮缺陷普查」**的 widget 判据（2026-12-19 这一刀）。
///
/// ## 这一族在测什么
///
/// ★ **失败要一句一行，互不吞** —— 陪伴条上那一格以前是
/// 「anyError ?? brainMessage ?? phase」⇒ ⇒ **只有一句** ⇒ ⇒ 相机那一处错
/// 一存在 ⇒ ⇒ 「麦克风哑了」「VAD 打不通」「大脑没在服务」**三样全被吞掉**
/// ⇒ ⇒ 界面写着「相机不可用」⇒ ⇒ 而陪伴模式其实**已经失聪**⇒ ⇒ 失败长得
/// 像成功。
class _SilentProbe implements CompanionVadProbe {
  @override
  Future<List<CompanionSegment>> detect(Uint8List pcm) async => const [];
}

/// **假的对话形态那一档** —— 相机错误要能**在进陪伴之后**才摆出来
/// （进陪伴那一刻会把上一段那已经不成立的旧错收走 ⇒ ⇒ 预设会被清掉）。
class _CameraErrorNotifier extends ConversationModeNotifier {
  _CameraErrorNotifier() : super(videoCollector: null);

  /// **摆一句相机那一档的失败**（界面要看得见它）。
  void setCameraError(String message) {
    state = state.copyWith(errorMessage: message);
  }
}

/// **假的陪伴回路** —— 回路自己的失败也要能**在进陪伴之后**才摆出来
/// （start() 会把 error 清成 null ⇒ ⇒ 预设会被清掉）。
class _FakeLoop extends CompanionLoopNotifier {
  _FakeLoop(CompanionLoopState initial)
    : super(
        probe: _SilentProbe(),
        openMic: () async => true,
        closeMic: () async {},
        sendUtterance: (pcm) async => true,
        attachAudioFeed: (_) {},
      ) {
    state = initial;
  }

  /// **摆一句回路自己的失败**（麦克风哑了／VAD 打不通……）。
  void setLoopError(String message) {
    state = state.copyWith(error: message);
  }
}

void main() {
  testSetup();

  Future<({_CameraErrorNotifier conv, _FakeLoop loop})> pumpChat(
    WidgetTester tester,
  ) async {
    // ⚠️ **假件先造好** —— provider 是**惰性**建的 ⇒ ⇒ 在 override 的闭包里
    // ⇒ ⇒ 造 ⇒ ⇒ 进来的时候（还没进陪伴）根本**还没建** ⇒ ⇒ 拿不到。
    final _CameraErrorNotifier conv = _CameraErrorNotifier();
    final _FakeLoop loop = _FakeLoop(
      const CompanionLoopState(phase: CompanionPhase.listening),
    );
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          serviceProvider.overrideWith((ref) => MockServiceNotifier()),
          themeModeProvider.overrideWith((ref) => MockThemeNotifier()),
          chatProvider.overrideWith((ref) => MockChatNotifier()),
          conversationModeProvider.overrideWith((ref) => conv),
          companionLoopProvider.overrideWith((ref) => loop),
        ],
        child: MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: const [Locale('zh')],
          locale: const Locale('zh'),
          home: const ChatScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    return (conv: conv, loop: loop);
  }

  group('❶ 失败要一句一行，**互不吞**', () {
    testWidgets('相机那一档错 ＋ 回路自己错 ⇒ ⇒ **两句都在**', (
      WidgetTester tester,
    ) async {
      final parts = await pumpChat(tester);
      final l10n = l10nOf(tester);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();
      expect(find.byType(LongConversationBar), findsOneWidget);

      // ⚠️ **两处失败同时在** —— 相机那一档 ＋ 回路自己那一档。
      parts.conv.setCameraError('相机被监控占着');
      parts.loop.setLoopError(l10n.companionModeAudioStalled);
      await tester.pumpAndSettle();

      expect(
        find.text('相机被监控占着'),
        findsOneWidget,
        reason: '相机那一档的失败要看得见',
      );
      expect(
        find.text(l10n.companionModeAudioStalled),
        findsOneWidget,
        reason: '★ 回路自己的失败**不许**被相机那一档吞掉 ⇒ ⇒ 麦克风哑了却'
            '只写着「相机不可用」⇒ ⇒ 而陪伴模式其实已经失聪 ⇒ ⇒ 失败长得像成功',
      );
    });

    testWidgets('只有回路自己错 ⇒ ⇒ 那一句在（零破坏面）', (
      WidgetTester tester,
    ) async {
      final parts = await pumpChat(tester);
      final l10n = l10nOf(tester);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();

      parts.loop.setLoopError(l10n.companionModeAudioStalled);
      await tester.pumpAndSettle();

      expect(find.text(l10n.companionModeAudioStalled), findsOneWidget);
      expect(
        find.text(l10n.companionModeIdle),
        findsNothing,
        reason: '有失败的时候**不许**再拿阶段文案顶着',
      );
    });

    testWidgets('一处失败都没有 ⇒ ⇒ **照旧**显示阶段文案（零破坏面）', (
      WidgetTester tester,
    ) async {
      await pumpChat(tester);
      final l10n = l10nOf(tester);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();

      expect(
        find.text(l10n.companionModeIdle),
        findsOneWidget,
        reason: '没有失败 ⇒ ⇒ 阶段文案照旧（老句子一个字不改）',
      );
    });
  });

  group('❷ 「大脑没在服务」那一格**不许**被吞', () {
    test('失败清单里**有**大脑那一格（源码级）', () {
      // ⚠️ **真机级读数这一格欠着** —— 要真的把大脑停掉才取得到 ⇒ ⇒
      // ⇒ ⇒ 这里只能钉住「清单里**有**它」⇒ ⇒ 免得被改回单句。
      // ⇒ ⇒ 真机那一格见交付报告的「未测到的格子」。
      final String src = File(
        'lib/widgets/chat/long_conversation_bar.dart',
      ).readAsStringSync();
      expect(
        src.contains('?brainMessage,'),
        isTrue,
        reason: '★ 大脑没在服务 ⇒ ⇒ 那一格要**单独一行** ⇒ ⇒ 不许被相机那一格'
            '或回路那一格吞掉（失败长得像成功）',
      );
      expect(
        src.contains('?loopError,'),
        isTrue,
        reason: '回路自己的失败要单独一行',
      );
      expect(
        src.contains('?convError,'),
        isTrue,
        reason: '相机那一档的失败要单独一行',
      );
    });
  });
}
