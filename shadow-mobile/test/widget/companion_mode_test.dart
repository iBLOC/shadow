import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/multimodal/multimodal.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/providers/companion_loop_provider.dart';
import 'package:shadow_mobile/providers/conversation_mode_provider.dart';
import 'package:shadow_mobile/providers/service_provider.dart';
import 'package:shadow_mobile/providers/theme_provider.dart';
import 'package:shadow_mobile/screens/chat_screen.dart';
import 'package:shadow_mobile/services/companion_vad.dart';
import 'package:shadow_mobile/widgets/chat/avatar_face.dart';
import 'package:shadow_mobile/widgets/chat/companion_mode_entry.dart';
import 'package:shadow_mobile/widgets/chat/long_conversation_bar.dart';
import 'package:shadow_mobile/widgets/chat/unified_input_bar.dart';

import 'test_helper.dart';

/// **陪伴模式**这一族（2026-12-13）—— 用户逐字：「我觉得移动端可以用头像图标
/// 代替右上角的电话图标作为陪伴模式的logo 陪伴模式的页面还需要分析 优化」。
///
/// ⚠️ 这一族钉的是**四件事**，缺一件就白做：
/// ❶ **入口是头像**（不是电话图标）⇒ ⇒ 电话图标**不许**再出现；
/// ❷ **可访问性语义齐备**（tooltip ＋ 读屏标签）⇒ ⇒ 不许是无标签纯图标；
/// ❸ **界面上明写「陪伴模式」**⇒ ⇒ 进陪伴模式以后用户**不用猜**；
/// ❹ **文案说真话**⇒ ⇒ 陪伴态的空闲/暂停/大钮标签**不许**说旧的形态。
class _ProbeChatNotifier extends MockChatNotifier {
  _ProbeChatNotifier() {
    state = state.copyWith(
      messages: [
        ChatMessageModel('之前那一轮还在', ChatRole.user, createdAt: DateTime.now()),
      ],
    );
  }

  @override
  Future<void> startAudioRecording() async {
    state = state.copyWith(isRecordingAudio: true);
  }

  @override
  Future<MultimodalInput?> stopAudioRecording({
    bool keepAttachment = true,
  }) async {
    state = state.copyWith(isRecordingAudio: false);
    return null;
  }
}

/// **假的 VAD** —— 什么都不切（这一族不验端点判定）。
class _SilentProbe implements CompanionVadProbe {
  @override
  Future<List<CompanionSegment>> detect(Uint8List pcm) async => const [];
}

/// **假的陪伴回路** —— 只为把「已经陪了几轮」那一格**摆出来**（真回路要大脑）。
class _FakeCompanionLoop extends CompanionLoopNotifier {
  _FakeCompanionLoop(CompanionLoopState initial)
    : super(
        probe: _SilentProbe(),
        openMic: () async => true,
        closeMic: () async {},
        sendUtterance: (pcm) async => true,
        // ⚠️ **订阅归回路自己**（2026-12-17）—— 这一份判据不关心 PCM 那一格。
        attachAudioFeed: (_) {},
      ) {
    state = initial;
  }
}

/// **精确取「入口那一枚」的 tooltip** —— `find.byTooltip` 会把 `Tooltip` 与
/// 它内部的 `RawTooltip` **一起**命中 ⇒ ⇒ 计数会翻倍 ⇒ ⇒ 不许用它数。
Finder entryTooltipWith(String message) => find.ancestor(
  of: find.byKey(CompanionModeEntry.entryKey),
  matching: find.byWidgetPredicate((w) => w is Tooltip && w.message == message),
);

/// **精确取「陪伴条上」的 tooltip**（同上，作用域换成那一条）。
Finder barTooltipWith(String message) => find.descendant(
  of: find.byType(LongConversationBar),
  matching: find.byWidgetPredicate((w) => w is Tooltip && w.message == message),
);

void main() {
  testSetup();

  Future<void> pumpChat(
    WidgetTester tester, {
    List<Override> extra = const [],
  }) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          serviceProvider.overrideWith((ref) => MockServiceNotifier()),
          themeModeProvider.overrideWith((ref) => MockThemeNotifier()),
          chatProvider.overrideWith((ref) => _ProbeChatNotifier()),
          conversationModeProvider.overrideWith(
            (ref) => MockConversationModeNotifier(),
          ),
          ...extra,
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
  }

  group('❶ 入口：电话图标 ⇒ ⇒ 头像图标', () {
    testWidgets('右上角那枚是**头像**，电话图标**不许**再出现', (WidgetTester tester) async {
      await pumpChat(tester);

      // ⚠️ **电话图标退役** —— 它说的是「打电话」⇒ ⇒ 而这一枚钮做的是
      // ⇒ ⇒ 「陪伴模式」⇒ ⇒ 图标必须说得上话。
      expect(find.byIcon(Icons.phone), findsNothing);
      // ⚠️ **陪伴模式入口在位**。
      expect(find.byKey(CompanionModeEntry.entryKey), findsOneWidget);
      // ⚠️ **它真的是仓内那张脸**（投影产物，路径逐字）。
      expect(find.byType(AvatarFace), findsOneWidget);
      final faceImage = tester.widget<Image>(
        find.descendant(
          of: find.byType(AvatarFace),
          matching: find.byType(Image),
        ),
      );
      expect(faceImage.image, isA<AssetImage>());
      expect((faceImage.image as AssetImage).assetName, AvatarFace.assetPath);
    });

    testWidgets('AppBar 上**只有一枚脸**（不许两枚脸并排）', (WidgetTester tester) async {
      await pumpChat(tester);

      // ⚠️ 2026-12-13：AppBar 原先有**两枚脸**（一枚静态展示 ＋ 一枚电话）
      // ⇒ ⇒ 现在静态那枚撤了 ⇒ ⇒ 只剩陪伴模式入口那一枚。
      expect(find.byType(AvatarFace), findsOneWidget);
    });
  });

  group('❷ 可访问性语义齐备（不许是无标签纯图标）', () {
    testWidgets('tooltip ＝「陪伴模式」＋ 读屏标签**同一句**', (WidgetTester tester) async {
      await pumpChat(tester);
      final l10n = l10nOf(tester);

      // ⚠️ **视觉提示**（长按弹出）。
      expect(entryTooltipWith(l10n.companionMode), findsOneWidget);
      // ⚠️ **读屏念出来的那一句** —— 不许是空的 ⇒ ⇒ 不许是无标签纯图标。
      final semantics = tester.getSemantics(
        find.byKey(CompanionModeEntry.entryKey),
      );
      expect(semantics.label, l10n.companionMode);
      expect(semantics.flagsCollection.isButton, isTrue);
    });

    testWidgets('进了陪伴模式 ⇒ ⇒ 标签变成「结束陪伴模式」', (WidgetTester tester) async {
      await pumpChat(tester);
      final l10n = l10nOf(tester);

      expect(entryTooltipWith(l10n.companionModeEnd), findsNothing);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();

      // ⚠️ **开着与关着不许长一个样**（那一族的老规矩）⇒ ⇒ 标签也跟着变。
      expect(entryTooltipWith(l10n.companionModeEnd), findsOneWidget);
      expect(entryTooltipWith(l10n.companionMode), findsNothing);
    });
  });

  group('❸ 界面上明写「陪伴模式」', () {
    testWidgets('点入口 ⇒ ⇒ 标识条在（头像 ＋「陪伴模式」）', (WidgetTester tester) async {
      await pumpChat(tester);
      final l10n = l10nOf(tester);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();

      // ⚠️ **陪伴条在位**（它替换的是输入框，不是另开一页）。
      expect(find.byType(LongConversationBar), findsOneWidget);
      expect(find.byType(UnifiedInputBar), findsNothing);
      // ⚠️ **界面上明写「陪伴模式」** ⇒ ⇒ 用户不用猜「我现在是不是在陪伴」。
      expect(find.text(l10n.companionMode), findsWidgets);
      // ⚠️ **脸有两枚**：AppBar 那枚入口 ＋ 标识条上那枚 logo。
      expect(find.byType(AvatarFace), findsNWidgets(2));
    });

    testWidgets('陪过几轮 ⇒ ⇒ 回合数**看得见**', (WidgetTester tester) async {
      await pumpChat(
        tester,
        extra: [
          companionLoopProvider.overrideWith(
            (ref) => _FakeCompanionLoop(
              const CompanionLoopState(
                phase: CompanionPhase.listening,
                turns: 3,
              ),
            ),
          ),
        ],
      );
      final l10n = l10nOf(tester);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();

      // ⚠️ **「已经陪了几轮」是陪伴模式最有价值的一格**（多轮是它与「发一条」
      // ⇒ ⇒ 的分界）⇒ ⇒ 而它原先**界面上根本没有**。
      expect(find.text(l10n.companionModeTurns(3)), findsOneWidget);
    });
  });

  group('❹ 文案说真话（不许说旧的形态）', () {
    testWidgets('陪伴态空闲时**不是**「点按说话，说完再点一次」', (WidgetTester tester) async {
      await pumpChat(tester);
      final l10n = l10nOf(tester);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();

      // ⚠️ **陪伴态里麦克风是常开的** ⇒ ⇒ 不需要「点一下才录」⇒ ⇒ 那句话
      // ⇒ ⇒ 描述的是**另一种交互**（语音输入）⇒ ⇒ 不许出现在这里。
      expect(find.text(l10n.longConversationTapToTalk), findsNothing);
      expect(find.text(l10n.companionModeIdle), findsOneWidget);
    });

    testWidgets('大钮说「暂停聆听」⇒ ⇒ **不是**「结束长对话」', (WidgetTester tester) async {
      await pumpChat(tester);
      final l10n = l10nOf(tester);

      await tester.tap(find.byKey(CompanionModeEntry.entryKey));
      await tester.pumpAndSettle();

      // ⚠️ **大钮 toggle 的是「暂停／继续」** ⇒ ⇒ 标签必须说**这一个动作**
      // ⇒ ⇒ 「结束」是**退出陪伴**（键盘钮／右上角那枚头像）。
      expect(barTooltipWith(l10n.companionModePause), findsOneWidget);
      // ⚠️ **界面上不许还留着「长对话」那套叫法** ⇒ ⇒ 口径统一。
      // ⚠️ （**视频**那一枚说的是「视频对话」—— 那是**另一个功能**的名字，
      // ⇒ ⇒ 不属于这一族 ⇒ ⇒ 不在断言范围里。）
      expect(barTooltipWith(l10n.longConversationEnd), findsNothing);
    });
  });
}
