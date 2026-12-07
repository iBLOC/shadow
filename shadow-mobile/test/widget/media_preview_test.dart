import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations_en.dart';
import 'package:shadow_mobile/multimodal/multimodal.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/providers/conversation_mode_provider.dart';
import 'package:shadow_mobile/providers/service_provider.dart';
import 'package:shadow_mobile/providers/theme_provider.dart';
import 'package:shadow_mobile/services/client_tools/client_tool_registry.dart';
import 'package:shadow_mobile/widgets/chat/image_action_sheet.dart';
import 'package:shadow_mobile/widgets/chat/local_chat_view.dart';
import 'package:shadow_mobile/widgets/chat/media_preview.dart';
import 'package:shadow_mobile/widgets/chat/message_bubbles.dart';
import 'package:shadow_mobile/widgets/chat/tool_call_card.dart';

import '../unit/agui_fakes.dart';
import 'test_helper.dart';

/// 一个**能塞初始消息**的 notifier（判据专用；与 message_quote_test 同款）。
class SeedableChatNotifier extends ChatNotifier {
  SeedableChatNotifier() : super(MockTts(), ToolMockClient());

  void seed(List<ChatMessageModel> messages) {
    state = ChatState(
      messages: messages,
      sessionId: 'conv-1',
      activeConversationAgent: 'prefrontal',
    );
  }
}

/// **对话里的图与视频 ⇒ 单击全屏预览**（2026-11-20 用户逐字：
/// 「对话内容中的图片 视频支持单击全屏预览」）。
///
/// 钉三层：
/// ❶ **生产接线**（LocalChatView 的图片/视频气泡 ⇒ 真的打开预览页）；
/// ❷ **组件**（工具卡 b64 图、工具卡视频块、预览页三态）；
/// ❸ **纯函数**（工具结果 → 预览源的解析：归档优先、processing 不给块）。
void main() {
  testSetup();

  // 1x1 透明 PNG（够解码，不占体积）。
  final pngBytes = base64Decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4'
    'nGNgYGD4DwABBAEAHcL+KQAAAABJRU5ErkJggg==',
  );

  Widget wrap(
    Widget child, {
    List<Override> overrides = const [],
  }) {
    return ProviderScope(
      overrides: overrides,
      child: MaterialApp(
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: const [Locale('en'), Locale('zh')],
        locale: const Locale('en'),
        home: child,
      ),
    );
  }

  // ── ❸ 纯函数：工具结果 → 预览源 ────────────────────────────────────

  group('videoSourceOfToolResult', () {
    test('归档过 ⇒ 取 artifactId（CDN 链接有时效，归档那份永不过期）', () {
      final src = videoSourceOfToolResult({
        'report': 'ok',
        'video': {
          'url': 'https://cdn.example/v.mp4',
          'artifactId': 'art-1',
          'status': 'succeeded',
        },
      });
      expect(src, isNotNull);
      expect(src!.artifactId, 'art-1');
    });

    test('没归档 ⇒ 退回 url', () {
      final src = videoSourceOfToolResult({
        'video': {'url': 'https://cdn.example/v.mp4', 'status': 'succeeded'},
      });
      expect(src!.url, 'https://cdn.example/v.mp4');
      expect(src.artifactId, isNull);
    });

    test('processing 形状 ⇒ null（点不开的块比没有块更糟）', () {
      expect(
        videoSourceOfToolResult({
          'video': {'task_id': 't1', 'status': 'processing'},
        }),
        isNull,
      );
      expect(videoSourceOfToolResult({'report': 'no video at all'}), isNull);
      expect(videoSourceOfToolResult(null), isNull);
    });
  });

  // ── ❷ 组件 ────────────────────────────────────────────────────────

  testWidgets('工具卡 b64 图：单击 ⇒ 全屏预览；长按动作保留', (tester) async {
    // ⚠️ 有界尺寸：生产里图总在卡片里有界；测试里 1×1 的 PNG 会把
    // 命中盒缩成一个点 ⇒ tap 落空（warnIfMissed）。
    await tester.pumpWidget(
      wrap(
        Scaffold(
          body: Center(
            child: SizedBox(
              width: 100,
              height: 100,
              child: LongPressImage(bytes: pngBytes),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.byType(LongPressImage));
    await tester.pumpAndSettle(
      const Duration(milliseconds: 100),
      EnginePhase.sendSemanticsUpdate,
      const Duration(seconds: 5),
    );
    expect(find.byType(ImagePreviewPage), findsOneWidget);
    expect(find.byType(InteractiveViewer), findsOneWidget);

    // ✕ 关闭 ⇒ 回到卡片。
    await tester.tap(find.byIcon(Icons.close));
    await tester.pumpAndSettle(
      const Duration(milliseconds: 100),
      EnginePhase.sendSemanticsUpdate,
      const Duration(seconds: 5),
    );
    expect(find.byType(ImagePreviewPage), findsNothing);
  });

  testWidgets('图片预览：文件没了 ⇒ 说出来（不破图占位）', (tester) async {
    await tester.pumpWidget(
      wrap(
        Scaffold(
          body: Center(
            child: ImagePreviewPage(path: '/definitely/not/here.png'),
          ),
        ),
      ),
    );
    expect(
      find.text('The file is gone (cache cleared or device changed)'),
      findsOneWidget,
    );
  });

  testWidgets('预览页：长按 ⇒ **注入的动作真的被叫到**（资料库那一格靠它）',
      (tester) async {
    var pressed = 0;
    await tester.pumpWidget(
      wrap(
        Scaffold(
          body: ImagePreviewPage(
            bytes: pngBytes,
            onLongPress: (ctx) async => pressed++,
          ),
        ),
      ),
    );

    await tester.longPressAt(tester.getCenter(find.byType(ImagePreviewPage)));
    await tester.pump();

    expect(pressed, 1);
  });

  testWidgets('预览页：**没注入** ⇒ 长按什么也不发生（不崩、不瞎叫）',
      (tester) async {
    await tester.pumpWidget(
      wrap(Scaffold(body: ImagePreviewPage(bytes: pngBytes))),
    );

    await tester.longPressAt(tester.getCenter(find.byType(ImagePreviewPage)));
    await tester.pump();

    expect(tester.takeException(), isNull);
    expect(find.byType(ImagePreviewPage), findsOneWidget);
  });

  testWidgets('工具卡：成功形状给视频块；processing 不给', (tester) async {
    ToolCallModel callWith(Map<String, dynamic> result) => ToolCallModel(
      id: 'c1',
      name: 'generate_video',
      args: const {},
      status: ToolCallStatus.succeeded,
      result: result,
    );

    await tester.pumpWidget(
      wrap(Scaffold(body: ToolCallCard(call: callWith({
        'report': 'done',
        'video': {'url': 'https://cdn.example/v.mp4', 'status': 'succeeded'},
      })))),
    );
    expect(find.byType(VideoPreviewTile), findsOneWidget);
    expect(find.text('Tap to play video'), findsOneWidget);

    await tester.pumpWidget(
      wrap(Scaffold(body: ToolCallCard(call: callWith({
        'report': 'processing',
        'video': {'task_id': 't1', 'status': 'processing'},
      })))),
    );
    expect(find.byType(VideoPreviewTile), findsNothing);
  });

  testWidgets('视频预览页：放不了 ⇒ 原话说出来（不是一张黑屏）', (tester) async {
    // 注入一个**必失败**的控制器工厂（测试环境没有真播放器平台）。
    await tester.pumpWidget(
      wrap(
        Scaffold(
          body: VideoPreviewPage(
            source: const VideoPreviewSource(url: 'https://example/v.mp4'),
            controllerFactory: (src) async =>
                throw StateError('codec not available'),
          ),
        ),
      ),
    );
    // 先 loading（转圈），再**如实报错**。
    await tester.pump();
    await tester.pumpAndSettle();
    expect(find.textContaining('codec not available'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
  });

  testWidgets('视频气泡：单击 ⇒ 调用预览（以前连 tap 都没有）', (tester) async {
    var tapped = 0;
    await tester.pumpWidget(
      wrap(
        Scaffold(
          body: VideoMessageBubble(
            videoPath: '/tmp/whatever.mp4',
            onTap: () => tapped++,
          ),
        ),
      ),
    );
    await tester.tap(find.byType(VideoMessageBubble));
    expect(tapped, 1);
  });

  // ── ❶ 生产接线：LocalChatView 的气泡 ⇒ 真的打开预览页 ──────────────

  Widget chatViewWith(List<ChatMessageModel> messages) {
    final notifier = SeedableChatNotifier()..seed(messages);
    return ProviderScope(
      overrides: [
        serviceProvider.overrideWith((ref) => MockServiceNotifier()),
        themeModeProvider.overrideWith((ref) => MockThemeNotifier()),
        chatProvider.overrideWith((ref) => notifier),
        conversationModeProvider.overrideWith(
          (ref) => MockConversationModeNotifier(),
        ),
      ],
      child: MaterialApp(
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
        ],
        supportedLocales: const [Locale('en')],
        locale: const Locale('en'),
        home: Scaffold(
          body: LocalChatView(
            chatState: notifier.state,
            l10n: AppLocalizationsEn(),
            isDark: false,
            scrollController: ScrollController(),
            promptController: TextEditingController(),
            onSendMessage: () {},
            onSpeak: () {},
            onPickImage: () {},
            onCaptureImage: () {},
            onPickFile: () {},
            onStartAudioRecording: () {},
            onFinishRecording: (cancel) async {},
            onCaptureVideo: () {},
          ),
        ),
      ),
    );
  }

  testWidgets('图片气泡单击 ⇒ 全屏预览真的打开（以前只 debugPrint）', (tester) async {
    // ⚠️ **不碰真 IO**：testWidgets 体在 fake-async 区里跑，
    // `Directory.systemTemp.createTemp` 这类真异步 IO **永不完成**
    // （CRUMB 二分实测）。tap 接线与文件存在与否无关 ⇒ 用假路径即可
    // （预览页对「文件没了」那一支另有判据钉住）。
    await tester.pumpWidget(
      chatViewWith([
        ChatMessageModel(
          '',
          ChatRole.user,
          attachmentPath: '/tmp/shadow-preview-absent.png',
          attachmentType: MultimodalInputType.image,
        ),
      ]),
    );
    await tester.pumpAndSettle(
      const Duration(milliseconds: 100),
      EnginePhase.sendSemanticsUpdate,
      const Duration(seconds: 5),
    );

    await tester.tap(find.byType(ImageMessageBubble));
    await tester.pumpAndSettle(
      const Duration(milliseconds: 100),
      EnginePhase.sendSemanticsUpdate,
      const Duration(seconds: 5),
    );
    expect(find.byType(ImagePreviewPage), findsOneWidget);
    expect(find.byType(InteractiveViewer), findsOneWidget);
  });

  testWidgets('视频气泡单击 ⇒ 全屏播放页真的打开', (tester) async {
    // ⚠️ 同图片那条：**不碰真 IO**（fake-async 区里真异步永不完成）。
    await tester.pumpWidget(
      chatViewWith([
        ChatMessageModel(
          '',
          ChatRole.user,
          attachmentPath: '/tmp/shadow-preview-absent.mp4',
          attachmentType: MultimodalInputType.video,
        ),
      ]),
    );
    await tester.pumpAndSettle(
      const Duration(milliseconds: 100),
      EnginePhase.sendSemanticsUpdate,
      const Duration(seconds: 5),
    );

    await tester.tap(find.byType(VideoMessageBubble));
    // ⚠️ 这里**不能** pumpAndSettle：测试环境没有播放器平台，
    // `initialize()` 的 Completer 永不完成 ⇒ 转圈永不落定（真机上有平台）。
    // 有界泵两帧足够让 push 过渡走完。
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.byType(VideoPreviewPage), findsOneWidget);
    // 三态里的「报错」那一支由上面**注入工厂**那条用例钉住。
  });
}
