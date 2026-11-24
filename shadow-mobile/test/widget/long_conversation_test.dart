import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/multimodal/multimodal.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/providers/conversation_mode_provider.dart';
import 'package:shadow_mobile/providers/service_provider.dart';
import 'package:shadow_mobile/providers/theme_provider.dart';
import 'package:shadow_mobile/screens/chat_screen.dart';
import 'package:shadow_mobile/services/voice_endpoint_detector.dart';
import 'package:shadow_mobile/widgets/chat/chat_input_attachments.dart';
import 'package:shadow_mobile/widgets/chat/long_conversation_bar.dart';
import 'package:shadow_mobile/widgets/chat/unified_input_bar.dart';
import 'package:shadow_mobile/widgets/chat_bubble.dart';

import 'test_helper.dart';

/// **长对话模式**这一族（2026-11-23）—— 用户逐字：「语音对话和上面的电话图标
/// 只保留电话图标 这种长对话模式也需要实现一下 主要是替换输入框 保留对话内容
/// 便于 agent 渲染图片 图表或其他内容」＋「引入vad不就行了 长对话也应该允许上传
/// 附件或者切换为视频对话但是不需要输入文本了其实就是换一种交互模式本质上功能
/// 都是一样的vad在客户端实现即可」。
///
/// ⚠️ 这一族钉的是**四件事**，缺一件就白做：
/// ❶ **入口收口** —— 形态条上**没有**「语音对话」那一格了 ⇒ ⇒ 语音只剩
///    AppBar 那枚电话图标。
/// ❷ **替换输入框** —— 长对话态下**打字那条输入框不在**了 ⇒ ⇒ 换成长对话条。
/// ❸ **保留对话内容** —— 消息流**还在** ⇒ ⇒ agent 点名的面（图片／图表／a2ui）
///    继续长在它们被点名的那句话下面 ⇒ ⇒ **另开一页就会把它们留在上一页**。
/// ❹ **功能一点不少** —— 长对话**不是**另一个功能，只是**换了输入面** ⇒ ⇒
///    **附件照常能传**（＋ 入口）＋ **视频对话照常能开**（视频钮）⇒ ⇒ 客户端
///    VAD 判「说完」⇒ ⇒ **自动结束这一段**（不用手动点停）。
class _ProbeChatNotifier extends MockChatNotifier {
  _ProbeChatNotifier() {
    state = state.copyWith(
      messages: [
        ChatMessageModel(
          '之前那一轮还在',
          ChatRole.user,
          createdAt: DateTime.now(),
        ),
      ],
    );
  }

  /// 真的被叫起过几次。
  int startCalls = 0;

  /// 真的被收掉过几次。
  int stopCalls = 0;

  /// **振幅流**（客户端 VAD 的唯一输入）—— 判据自己喂。
  final StreamController<double> _amp = StreamController<double>.broadcast();

  @override
  Stream<double> get audioAmplitudeStream => _amp.stream;

  /// 喂一拍振幅。
  void emitAmplitude(double amplitude) => _amp.add(amplitude);

  @override
  Future<void> startAudioRecording() async {
    startCalls++;
    state = state.copyWith(isRecordingAudio: true);
  }

  @override
  Future<MultimodalInput?> stopAudioRecording({bool keepAttachment = true}) async {
    stopCalls++;
    state = state.copyWith(isRecordingAudio: false);
    // ⚠️ **交不出音频** ⇒ ⇒ 走「没录到声音」那一支 ⇒ ⇒ 这一刀只验**流程**
    // （录音真被叫起／真被收掉），**不验转写**（那要真端脑 ＋ 真 ASR 档）。
    return null;
  }

  @override
  void dispose() {
    _amp.close();
    super.dispose();
  }
}

void main() {
  testSetup();

  List<Override> overrides(_ProbeChatNotifier probe) => [
    serviceProvider.overrideWith((ref) => MockServiceNotifier()),
    themeModeProvider.overrideWith((ref) => MockThemeNotifier()),
    chatProvider.overrideWith((ref) => probe),
    conversationModeProvider.overrideWith(
      (ref) => MockConversationModeNotifier(),
    ),
  ];

  Future<void> pumpChat(
    WidgetTester tester, {
    required _ProbeChatNotifier probe,
    VoiceEndpointDetector? vad,
  }) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          ...overrides(probe),
          // ⚠️ **端点判定器可覆写** ⇒ ⇒ 判据能喂一串振幅把它走完
          // （不用真麦克风、不用真等时间）。
          if (vad != null)
            voiceEndpointDetectorProvider.overrideWithValue(vad),
        ],
        child: MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            // ⚠️ **Cupertino 那一档也得在** —— zh 不被支持的委托会在测试里
            // **抛异常**（不是 warning）⇒ ⇒ 少了它 ⇒ ⇒ 整条判据红在
            // 「本地化」上，跟被测的那一格毫无关系。
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: const [Locale('zh')],
          locale: const Locale('zh'),
          home: const ChatScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  group('长对话模式：入口收口 ＋ 替换输入框 ＋ 保留对话内容', () {
    testWidgets('点 AppBar 那枚电话图标 ⇒ ⇒ 输入框**被替换**，消息流**还在**', (
      WidgetTester tester,
    ) async {
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe);

      final l10n = l10nOf(tester);

      // ⚠️ **起手是打字那条** ⇒ ⇒ 长对话前它得在。
      expect(find.byType(UnifiedInputBar), findsOneWidget);
      expect(find.byType(LongConversationBar), findsNothing);
      // ⚠️ 那枚电话图标**顺带**说一句问候（它的既有行为）⇒ ⇒ 气泡**不止**一条
      // ⇒ ⇒ 断言落在**内容**上，不落在条数上。
      expect(find.byType(MessageBubble), findsWidgets);
      expect(find.text('之前那一轮还在'), findsOneWidget);

      await tester.tap(find.byIcon(Icons.phone));
      await tester.pumpAndSettle();

      // ❷ **替换输入框** —— 打字那条**没了**，长对话条**来了**。
      expect(find.byType(LongConversationBar), findsOneWidget);
      expect(find.byType(UnifiedInputBar), findsNothing);
      // ❸ **保留对话内容** —— 之前那条消息**还在**（另起一页就会没）。
      expect(find.byType(MessageBubble), findsWidgets);
      expect(find.text('之前那一轮还在'), findsOneWidget);
      // ⚠️ **长对话条上**不许**留一个打字框**（那就不是「替换」了）。
      expect(find.text(l10n.tapToTypeHoldToTalk), findsNothing);
    });

    testWidgets('再点一次那枚电话图标 ⇒ ⇒ 换回打字输入框（对话内容仍在）', (
      WidgetTester tester,
    ) async {
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe);

      await tester.tap(find.byIcon(Icons.phone));
      await tester.pumpAndSettle();
      expect(find.byType(LongConversationBar), findsOneWidget);

      await tester.tap(find.byIcon(Icons.phone));
      await tester.pumpAndSettle();

      expect(find.byType(LongConversationBar), findsNothing);
      expect(find.byType(UnifiedInputBar), findsOneWidget);
      expect(find.byType(MessageBubble), findsWidgets);
      expect(find.text('之前那一轮还在'), findsOneWidget);
    });

    testWidgets('长对话条上的大钮 ⇒ ⇒ 真的开录 ＋ 真的收掉这一段', (
      WidgetTester tester,
    ) async {
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe);
      final l10n = l10nOf(tester);

      await tester.tap(find.byIcon(Icons.phone));
      await tester.pumpAndSettle();

      // ⚠️ **点一下 = 开始录** ⇒ ⇒ 真的调到了录音那一格。
      await tester.tap(find.byIcon(Icons.mic));
      await tester.pumpAndSettle();
      expect(probe.startCalls, 1);
      expect(find.text(l10n.longConversationRecording), findsOneWidget);

      // ⚠️ **再点一下 = 这一段结束** ⇒ ⇒ 真的收掉了 ⇒ ⇒ 走的是**同一份**
      // 「录完 → 一次性转写 → 发送」的实现（`ChatScreen._finishRecording`）。
      await tester.tap(find.byIcon(Icons.stop));
      await tester.pumpAndSettle();
      expect(probe.stopCalls, 1);
    });

    testWidgets('长对话条上的「退出」⇒ ⇒ 回打字输入框（内容不清）', (
      WidgetTester tester,
    ) async {
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe);

      await tester.tap(find.byIcon(Icons.phone));
      await tester.pumpAndSettle();
      expect(find.byType(LongConversationBar), findsOneWidget);

      await tester.tap(find.byIcon(Icons.keyboard));
      await tester.pumpAndSettle();

      expect(find.byType(LongConversationBar), findsNothing);
      expect(find.byType(UnifiedInputBar), findsOneWidget);
      expect(find.byType(MessageBubble), findsWidgets);
      expect(find.text('之前那一轮还在'), findsOneWidget);
    });

    testWidgets('❶ 入口收口：形态条上**没有**「语音对话」那一格', (
      WidgetTester tester,
    ) async {
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe);

      final l10n = l10nOf(tester);
      // ⚠️ 「语音对话」那一格**不许**出现（只剩电话图标那一个入口）。
      expect(find.text(l10n.surfaceVoice), findsNothing);
      // ⚠️ 电话图标**得在** —— 它是语音的**唯一**入口。
      expect(find.byIcon(Icons.phone), findsOneWidget);
    });
  });

  group('长对话**不是另一个功能**（只是换了输入面）', () {
    testWidgets('❹ 附件照常能传 ⇒ ⇒ ＋ 入口在，菜单里相册／文件／拍照三项', (
      WidgetTester tester,
    ) async {
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe);

      await tester.tap(find.byIcon(Icons.phone));
      await tester.pumpAndSettle();

      final l10n = l10nOf(tester);
      // ⚠️ **附件入口在** —— 长对话**不输入文本**，但**不是**不能传东西。
      expect(find.byType(AttachmentPlusButton), findsOneWidget);
      await tester.tap(find.byType(AttachmentPlusButton));
      await tester.pumpAndSettle();
      expect(find.text(l10n.gallery), findsOneWidget);
      expect(find.text(l10n.file), findsOneWidget);
      expect(find.text(l10n.takePhoto), findsOneWidget);
    });

    testWidgets('❹ 视频对话照常能开 ⇒ ⇒ 那枚视频钮在', (
      WidgetTester tester,
    ) async {
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe);

      await tester.tap(find.byIcon(Icons.phone));
      await tester.pumpAndSettle();

      // ⚠️ **视频入口在**（开摄像头出流 ⇒ ⇒ 端脑看得见 ⇒ ⇒ 与打字那条
      // **同一个能力**）。
      expect(find.byIcon(Icons.videocam_outlined), findsOneWidget);
    });

    testWidgets('❹ 客户端 VAD 判「说完」⇒ ⇒ **自动结束这一段**（不用手动点停）', (
      WidgetTester tester,
    ) async {
      var now = 0;
      final vad = VoiceEndpointDetector(
        clock: () => now,
        absoluteFloor: 0.02,
        noiseFactor: 3.0,
        speechOnFrames: 2,
        silenceHangoverMs: 800,
        minSpeechMs: 400,
      );
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe, vad: vad);

      await tester.tap(find.byIcon(Icons.phone));
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.mic));
      await tester.pumpAndSettle();
      expect(probe.startCalls, 1);

      // ⚠️ **喂一串真振幅**（说话）⇒ ⇒ 还没到端点 ⇒ ⇒ 不许收。
      for (var i = 0; i < 6; i++) {
        now += 100;
        probe.emitAmplitude(0.4);
        await tester.pump();
      }
      expect(probe.stopCalls, 0);

      // ⚠️ **然后静音 900ms**（> 800ms hangover）⇒ ⇒ **端点** ⇒ ⇒ 自动收尾。
      for (var i = 0; i < 9; i++) {
        now += 100;
        probe.emitAmplitude(0.004);
        await tester.pump();
      }
      await tester.pumpAndSettle();
      expect(probe.stopCalls, 1);
    });
  });
}