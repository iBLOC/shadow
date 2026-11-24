import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:shadow_mobile/generated/l10n/app_localizations.dart';
import 'package:shadow_mobile/navigation/nav.g.dart';
import 'package:shadow_mobile/router/app_router.dart';
import 'package:shadow_mobile/widgets/chat/conversation_mode_switcher.dart';

import 'test_helper.dart';

/// **入口隐藏**这一族（2026-11-16）—— 用户诉求逐字：
/// 「直播和智能客服页面先隐藏」。
///
/// ⚠️ 这一族最容易变成「**删了一半**」：
/// ❶ 清单里去了 id，但**页面代码**也删了 ⇒ ⇒ 说好「先隐藏」其实变成「下线」
///    ⇒ ⇒ 想恢复时得重写一整页。
/// ❷ 页面还在，但清单没去 ⇒ ⇒ 界面上**还看得见** ⇒ ⇒ 「隐藏」是假的。
/// ❸ 顺手把**别的**入口也砍了（语音 / 底 tab）⇒ ⇒ 「隐藏两格」变成「砍掉一半」。
///
/// ⇒ ⇒ 这三条各钉一条判据：**入口没了** ＋ **代码留档** ＋ **别的没被误伤**。
void main() {
  testSetup();

  group('对话形态清单：只剩「对话」一格（2026-11-23 入口收口）', () {
    test('形态清单只剩「对话」⇒ 语音 / 直播 / 客服三个入口都没了', () {
      // ⚠️ 逐字钉住**顺序与集合** —— 只钉「不含 voice」的话，
      // 哪天清单被清空了也会绿 ⇒ ⇒ 那就变成「一个入口都没有」。
      expect(conversationModes.map((m) => m.id).toList(), ['chat']);
      expect(conversationModes.any((m) => m.id == 'voice'), isFalse);
      expect(conversationModes.any((m) => m.id == 'livestream'), isFalse);
      expect(conversationModes.any((m) => m.id == 'customer-service'), isFalse);
    });

    test('隐藏的是**入口**，不是能力 ⇒ ⇒ 路由与页面代码都留档（可恢复）', () {
      expect(AppRoutes.liveStream, '/livestream');
      expect(AppRoutes.customerService, '/customer-service');
      expect(File('lib/screens/livestream_screen.dart').existsSync(), isTrue);
      expect(
        File('lib/screens/customer_service_screen.dart').existsSync(),
        isTrue,
      );
    });

    test('底 tab 仍是四个 ⇒ ⇒ 隐藏没顺手砍掉别的入口', () {
      // ⚠ 2026-11-23：底 tab **换过一轮**（用户逐字：「四个tab分别为 对话／
      // 任务／记忆／能力」）⇒ ⇒ **「我」退场、「记忆」进场** ⇒ ⇒ 数目仍
      // 是四格 ⇒ ⇒ 这条判据的**本意**（隐藏直播／客服没顺手砍掉别的入口）
      // **仍然成立** ⇒ ⇒ 只改**那一份名字**，不改**判据要钉的东西**。
      expect(
        mobileNavTabs.map((t) => t.id).toList(),
        ['chat', 'tasks', 'memory', 'capability'],
      );
    });

    test('收口的是**入口**，不是能力 ⇒ ⇒ 语音的能力与路由都留档', () {
      // ⚠️ 2026-11-23（用户逐字：「语音对话和上面的电话图标只保留电话图标」）：
      // **形态条上那一格**没了 ⇒ ⇒ 但**语音能力**与 **`/voice` 深链**都留着
      // ⇒ ⇒ 语音的**唯一入口**变成 AppBar 那枚**电话图标**（它现在是**长对话
      // 模式**的开关）⇒ ⇒ 能力没被误伤。
      expect(AppRoutes.voice, '/voice');
      expect(AppRoutes.voice, isNot('/'));
    });

    test('底 tab 的「对话」那一格**覆盖** /voice ⇒ ⇒ 深链进来时它要亮', () {
      // ⚠️ `/voice` **不在**形态清单里了（形态条只剩一格）⇒ ⇒ 底 tab 的高亮
      // 就靠 alsoRoutes 兜住 ⇒ ⇒ 少了这一条，从深链进来时「对话」那一格
      // **不亮** ⇒ ⇒ 用户不知道自己站在哪。
      final chatTab = mobileNavTabs.firstWhere((t) => t.id == 'chat');
      expect(chatTab.alsoRoutes, contains('/voice'));
    });
  });

  group('独立语音页已删（死文件不许复活）', () {
    test('voice_conversation_screen.dart 不在树里', () {
      // 它是一份**不记记忆**的死文件（推理不进端脑会话）⇒ ⇒ 留在树里
      // 就是给下一个人留一条「看起来能用」的入口。
      expect(
        File('lib/screens/voice_conversation_screen.dart').existsSync(),
        isFalse,
      );
    });

    test('那份假测试也不在（它从来没 import 那个页面）', () {
      // ⚠️ 旧测试只渲染了一个占位 Text ⇒ ⇒ 页面**删了它还绿**
      // ⇒ ⇒ 它钉的不是任何东西 ⇒ ⇒ 跟着一起走。
      expect(
        File('test/widget/voice_conversation_screen_test.dart').existsSync(),
        isFalse,
      );
    });
  });

  group('承载级：形态切换条**整条不画**（清单只剩一格）', () {
    testWidgets('对话页顶上**一个格都没有** ⇒ ⇒ 语音只剩 AppBar 那枚电话图标', (
      tester,
    ) async {
      final router = GoRouter(
        routes: [
          GoRoute(
            path: '/',
            builder: (context, state) =>
                const Scaffold(body: ConversationModeSwitcher()),
          ),
        ],
      );
      addTearDown(router.dispose);

      await tester.pumpWidget(
        MaterialApp.router(
          routerConfig: router,
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: const [Locale('zh')],
        ),
      );
      await tester.pumpAndSettle();

      // ⚠️ 断言用**本地化实例**，不写死中英文 —— 翻译一改不该跟着改。
      final l10n = l10nOf(tester);
      // ⚠️ 清单**只剩一格** ⇒ ⇒ 切换器**自己**缩成零高 ⇒ ⇒ 界面上**一个格都
      // 不许有**（哪怕文案换成别的说法）。
      expect(find.text(l10n.surfaceChat), findsNothing);
      expect(find.text(l10n.surfaceVoice), findsNothing);
      expect(find.text(l10n.surfaceLivestream), findsNothing);
      expect(find.text(l10n.surfaceCustomerService), findsNothing);
    });
  });
}