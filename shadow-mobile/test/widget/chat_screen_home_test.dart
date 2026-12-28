import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/providers/chat_provider.dart';
import 'package:shadow_mobile/providers/conversation_mode_provider.dart';
import 'package:shadow_mobile/providers/service_provider.dart';
import 'package:shadow_mobile/providers/theme_provider.dart';
import 'package:shadow_mobile/screens/chat_screen.dart';
import 'package:shadow_mobile/widgets/chat_bubble.dart';
import 'package:shadow_mobile/widgets/chat/avatar_face.dart';
import 'package:shadow_mobile/widgets/chat/companion_mode_entry.dart';

import 'test_helper.dart';

/// 移动端首页（`/` 路由 = 对话页）的回归测试。
///
/// 这一轮把本地 LiteRT 从对话链路上摘掉了，首页跟着重做。这里锁的是
/// **首页必须干净、入口必须可达**这两件事：
///
/// ① AppBar 右侧**曾经**恒为空 —— 三个 action 都挂在
///    `chatState.isInitialized || chatState.isLitertReady` 上，
///    而这两个字段说的都是**本地**引擎，在移动端**永远为真不了**
///    ⇒ 「设置」页从此进不去。
/// ② 首页**曾经**必然挂着一根红色横幅（本地引擎初始化失败），
///    还必然有三条红色 system 气泡（启动旁白）。
/// ③ 本地模型**下载框**曾经会在进首页时弹出来。
class _ErrorChatNotifier extends MockChatNotifier {
  _ErrorChatNotifier() {
    state = state.copyWith(errorMessage: '大脑没起来');
  }
}

void main() {
  testSetup();

  /// 首页用的 override 集合。
  ///
  /// ⚠️ 2026-11-18：那块 **A2UI 独立面板**已下线 ⇒ ⇒ **不再有**「面板开/关」
  /// 那个开关 ⇒ ⇒ 这里**不用**再覆盖它 ⇒ ⇒ 覆盖集合回到「最朴素的四个」。
  List<Override> homeOverrides() => [
    serviceProvider.overrideWith((ref) => MockServiceNotifier()),
    themeModeProvider.overrideWith((ref) => MockThemeNotifier()),
    chatProvider.overrideWith((ref) => MockChatNotifier()),
    conversationModeProvider.overrideWith(
      (ref) => MockConversationModeNotifier(),
    ),
  ];

  Future<void> pumpChat(
    WidgetTester tester, {
    List<Override> overrides = const [],
  }) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [...homeOverrides(), ...overrides],
        child: MaterialApp(
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
          ],
          supportedLocales: const [Locale('en')],
          locale: const Locale('en'),
          home: const ChatScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  group('ChatScreen 首页', () {
    testWidgets('AppBar 右侧的入口都在（语音）＋ 齿轮**摘掉了**', (
      WidgetTester tester,
    ) async {
      await pumpChat(tester);

      // ⚠️ 以前这三个 action 的条件是
      // `chatState.isInitialized || chatState.isLitertReady` —— 恒假
      // ⇒ AppBar 右侧**空无一物**，设置页进不去。
      // ⚠️ 2026-11-24 用户逐字：「对话页的齿轮删除吧这里后期可能会加一个
      // 小的虚拟形象」⇒ ⇒ 齿轮**摘掉了** ⇒ ⇒ 那一格**留给后期的小虚拟形象**
      // ⇒ ⇒ 设置改从「能力」→「系统」那一档进（「清当前会话」那一格也搬去了
      // 那里）⇒ ⇒ 摘它**不丢能力**（那条由 management_hub_screen_test 钉着）。
      expect(find.byIcon(Icons.settings), findsNothing);
      // ⚠️ **2026-12-13**：那枚**电话图标**换成了**头像图标**（用户逐字：
      // 「用头像图标代替右上角的电话图标作为陪伴模式的logo」）⇒ ⇒ 电话图标
      // ⇒ ⇒ **不许**再出现 ⇒ ⇒ 陪伴模式入口**得在位**。
      expect(find.byIcon(Icons.phone), findsNothing);
      expect(find.byKey(CompanionModeEntry.entryKey), findsOneWidget);
      // ⚠️ 2026-12-09：2026-11-24 摘掉齿轮后**留下的那一格**现在**不再空着**
      // ⇒ ⇒ 是「影」的那张脸（2D 静态图那一档；VRM 是数字人屏幕那一档）。
      // ⇒ ⇒ 断言钉住**两件事**：那一格**真的有脸** ＋ 它的资产路径**逐字**是
      // ⇒ ⇒ 投影产物 `assets/brand/shadow-avatar.png` ⇒ ⇒ 改了投影路径就红。
      // ⇒ ⇒ **2026-12-13 起这一格就是陪伴模式入口那一枚** ⇒ ⇒ AppBar 上
      // ⇒ ⇒ **只剩一枚脸**（不许两枚脸并排）。
      expect(find.byType(AvatarFace), findsOneWidget);
      final faceImage = tester.widget<Image>(
        find.descendant(
          of: find.byType(AvatarFace),
          matching: find.byType(Image),
        ),
      );
      expect(faceImage.image, isA<AssetImage>());
      expect((faceImage.image as AssetImage).assetName, AvatarFace.assetPath);
      // ⚠️ 2026-11-18：这里**曾经**还有第三个 —— 一个常驻的 `widgets` 按钮
      // （开/关那块 A2UI **独立面板**）⇒ ⇒ 面板下线 ⇒ ⇒ 它也摘了
      // ⇒ ⇒ **AppBar 上不再有「另一个界面」的入口**。
      expect(find.byIcon(Icons.widgets_outlined), findsNothing);
      expect(find.byIcon(Icons.widgets), findsNothing);
    });

    testWidgets('对话页上**没有**第二个界面（A2UI 的面只内联在消息里）', (
      WidgetTester tester,
    ) async {
      await pumpChat(tester);

      // ⚠️ 2026-11-18 用户诉求逐字：「现在移动端 对话也没按和agent2ui页面
      // 还是两个页面 有没有一种可能合并为一个页面使用a2ui 传输协议使用ag-ui」
      // ⇒ ⇒ 那块**独立面板**（走 A2A、自带输入条与连接状态栏）下线了
      // ⇒ ⇒ 现在**只有对话那一个输入框** ⇒ ⇒ 用户看到的**只有一个页面**。
      final l10n = l10nOf(tester);
      expect(find.text(l10n.tapToTypeHoldToTalk), findsOneWidget);
      // 面板那个输入框的占位（「让大脑画界面…」）不许再出现。
      expect(find.text(l10n.askA2ui), findsNothing);
      // 其它入口一个不少（摘面板没有误伤对话）。
      // ⚠️ 2026-11-24：齿轮也摘了（用户逐字）⇒ ⇒ 那一格留给后期的小虚拟形象。
      expect(find.byIcon(Icons.settings), findsNothing);
      // ⚠️ **2026-12-28：历史入口撤了**（那是「会话列表」的入口）
      // ⇒ ⇒ 入口即那条一直在的聊天 ⇒ ⇒ 这里钉**它不许再出现**。
      expect(find.byIcon(Icons.history), findsNothing);
    });

    testWidgets('进首页不会弹本地模型下载框', (WidgetTester tester) async {
      await pumpChat(tester);

      final l10n = l10nOf(tester);
      expect(find.text(l10n.downloadNow), findsNothing);
      expect(find.text(l10n.waitForWifi), findsNothing);
      expect(find.text(l10n.mobileNetworkDetected), findsNothing);
    });

    testWidgets('干净的首页：没有红色横幅，也没有红色 system 气泡', (WidgetTester tester) async {
      await pumpChat(tester);

      // 红色横幅（本地引擎初始化失败时的那根）。
      expect(find.byIcon(Icons.error_outline), findsNothing);
      // 红色 system 气泡（启动旁白曾经走的就是 system 角色）。
      expect(find.byType(MessageBubble), findsNothing);
    });

    testWidgets('输入框可用：提示是「轻触输入 · 长按说话」而不是「初始化中…」', (WidgetTester tester) async {
      await pumpChat(tester);

      final l10n = l10nOf(tester);
      // ⚠️ 2026-11-15 起未聚焦的提示是**手势提示**（长按＝说话）⇒ ⇒
      // 聚焦后才是「输入内容…」（askSomething）。
      expect(find.text(l10n.tapToTypeHoldToTalk), findsOneWidget);
      expect(find.text(l10n.initializing), findsNothing);
    });

    testWidgets('错误横幅能被 × 关掉', (WidgetTester tester) async {
      await pumpChat(
        tester,
        overrides: [chatProvider.overrideWith((ref) => _ErrorChatNotifier())],
      );

      // 横幅在。
      expect(find.byIcon(Icons.error_outline), findsOneWidget);
      expect(find.text('大脑没起来'), findsOneWidget);

      // ⚠️ 以前这个 × 的 onPressed 是**空闭包**（注释写着
      // "This will be handled by the parent"，但父级从来没处理）
      // ⇒ 横幅**关不掉**，会一直挂在对话页顶上。
      await tester.tap(find.byIcon(Icons.close));
      await tester.pumpAndSettle();

      expect(find.byIcon(Icons.error_outline), findsNothing);
      expect(find.text('大脑没起来'), findsNothing);
    });
  });
}
