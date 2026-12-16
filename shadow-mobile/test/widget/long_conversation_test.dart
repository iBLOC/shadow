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
import 'package:shadow_mobile/widgets/chat/chat_input_attachments.dart';
import 'package:shadow_mobile/widgets/chat/companion_mode_entry.dart';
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
///    AppBar 那枚入口。
///    ⚠️ **2026-12-13**：那一枚从**电话图标**换成了**头像图标**（用户逐字：
///    「用头像图标代替右上角的电话图标作为陪伴模式的logo」）⇒ ⇒ 判据按
///    ⇒ ⇒ `CompanionModeEntry.entryKey` 定位（它不再是 `Icon` ⇒ ⇒ 按图标
///    ⇒ ⇒ 找它是找不着的）。
/// ❷ **替换输入框** —— 长对话态下**打字那条输入框不在**了 ⇒ ⇒ 换成长对话条。
/// ❸ **保留对话内容** —— 消息流**还在** ⇒ ⇒ agent 点名的面（图片／图表／a2ui）
///    继续长在它们被点名的那句话下面 ⇒ ⇒ **另开一页就会把它们留在上一页**。
/// ❹ **功能一点不少** —— 长对话**不是**另一个功能，只是**换了输入面** ⇒ ⇒
///    **附件照常能传**（＋ 入口）＋ **视频对话照常能开**（视频钮）⇒ ⇒ 端点
///    判定归**大脑那档真 VAD**（客户端那套振幅启发式已退役）⇒ ⇒ **麦克风常开**
///    ⇒ ⇒ 说完自动交出去 ⇒ ⇒ **自动续听**（这才是「陪伴」，不是「发一条」）。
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
    // （录音真被叫起／真被收掉），**不验转写**（那要真的大脑 ＋ 真 ASR 档）。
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
  }) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          ...overrides(probe),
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
    testWidgets('点 AppBar 那枚陪伴模式入口 ⇒ ⇒ 输入框**被替换**，消息流**还在**', (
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

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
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

    testWidgets('再点一次那枚陪伴模式入口 ⇒ ⇒ 换回打字输入框（对话内容仍在）', (
      WidgetTester tester,
    ) async {
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();
      expect(find.byType(LongConversationBar), findsOneWidget);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();

      expect(find.byType(LongConversationBar), findsNothing);
      expect(find.byType(UnifiedInputBar), findsOneWidget);
      expect(find.byType(MessageBubble), findsWidgets);
      expect(find.text('之前那一轮还在'), findsOneWidget);
    });

    testWidgets('长对话条 ⇒ ⇒ **麦克风常开**（陪伴：不用点一下才录）', (
      WidgetTester tester,
    ) async {
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe);
      final l10n = l10nOf(tester);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();

      // ⚠️ **进长对话 ⇒ ⇒ 麦克风自己开了** ⇒ ⇒ 这才是「陪伴」
      // ⇒ ⇒ （旧行为是「点一下才录」⇒ ⇒ 那是语音输入，不是陪伴）。
      expect(probe.startCalls, 1);
      // ⚠️ **陪伴口径**（2026-12-13）—— 陪伴态里麦克风**常开** ⇒ ⇒
      // ⇒ ⇒ 不再是「正在录音...」（那描述的是**点一下才录**的语音输入）
      // ⇒ ⇒ 而是「我在听 —— 你说完我就回」。
      expect(find.text(l10n.companionModeIdle), findsOneWidget);

      // ⚠️ **大钮此刻显示的是「停」方块**（旧行为同形：录着的时候大钮就是方块）
      // ⇒ ⇒ 判据得按**屏上真源**点 ⇒ ⇒ 不许按想当然去点麦克风图标
      // ⇒ ⇒ （判红过一次：找 `Icons.mic` ⇒ ⇒ 屏上根本没有 ⇒ ⇒ 判据自己的错）。
      expect(find.byIcon(Icons.mic), findsNothing);
      expect(find.byIcon(Icons.stop), findsOneWidget);

      // ⚠️ **大钮 = 暂停**（用户想让机器闭嘴时能闭嘴）⇒ ⇒ 真的关麦。
      await tester.tap(find.byIcon(Icons.stop));
      await tester.pumpAndSettle();
      expect(probe.stopCalls, 1);

      // ⚠️ **再点 = 继续** ⇒ ⇒ 真的又开麦 ⇒ ⇒ 还能接着陪。
      await tester.tap(find.byIcon(Icons.mic));
      await tester.pumpAndSettle();
      expect(probe.startCalls, 2);
    });

    testWidgets('长对话条上的「退出」⇒ ⇒ 回打字输入框（内容不清）', (
      WidgetTester tester,
    ) async {
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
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
      // ⚠️ 「语音对话」那一格**不许**出现（只剩 AppBar 那一个入口）。
      expect(find.text(l10n.surfaceVoice), findsNothing);
      // ⚠️ 入口**得在** —— 它是语音／陪伴的**唯一**入口。
      expect(find.byKey(CompanionModeEntry.entryKey), findsOneWidget);
      // ⚠️ **电话图标不许再出现** —— 2026-12-13 用户逐字换成了头像图标。
      expect(find.byIcon(Icons.phone), findsNothing);
    });
  });

  group('长对话**不是另一个功能**（只是换了输入面）', () {
    testWidgets('❹ 附件照常能传 ⇒ ⇒ ＋ 入口在，菜单里相册／文件／拍照三项', (
      WidgetTester tester,
    ) async {
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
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

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();

      // ⚠️ **视频入口在**（开摄像头出流 ⇒ ⇒ 大脑看得见 ⇒ ⇒ 与打字那条
      // **同一个能力**）。
      expect(find.byIcon(Icons.videocam_outlined), findsOneWidget);
    });

    testWidgets('❹ 端点判定归**大脑那档真 VAD** ⇒ ⇒ 振幅那一族**退役**（不许再收这一段）', (
      WidgetTester tester,
    ) async {
      final probe = _ProbeChatNotifier();
      await pumpChat(tester, probe: probe);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();
      expect(probe.startCalls, 1);

      // ⚠️ **喂一串真振幅**（说话 ＋ 静音）⇒ ⇒ **不许**收掉这一段
      // ⇒ ⇒ 客户端那套振幅启发式**退役**了 ⇒ ⇒ 端点只归大脑那档真 VAD
      // ⇒ ⇒ （真 VAD 那一格的判据在 `test/unit/companion_loop_test.dart`）。
      for (var i = 0; i < 15; i++) {
        probe.emitAmplitude(0.4);
        await tester.pump();
      }
      for (var i = 0; i < 9; i++) {
        probe.emitAmplitude(0.004);
        await tester.pump();
      }
      await tester.pumpAndSettle();
      expect(probe.stopCalls, 0);
    });
  });
}