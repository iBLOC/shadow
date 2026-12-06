import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:shadow_mobile/router/app_router.dart';

/// **通知点回 App**（2026-12-06「通知点不进下载面」那一刀）—— 下载通知
/// 点下去 ⇒ ⇒ 回到**本地模型页**（下载抽屉所在的那一页）⇒ ⇒ 而不是
/// 「App 起来了，但我还得自己再找一遍模型在哪」。
///
/// ⚠️ 这一条钉的是**两档**：
/// ❶ **冷启动**（App 进程不在了）⇒ ⇒ 系统用启动 Intent 里的 "route"
///    extra 起 App ⇒ ⇒ 平台的初始路由就是那条通知要的落点 ⇒ ⇒
///    `appRouter` 的 `initialLocation` 必须**认它**（go_router 配了
///    `initialLocation` 就会**忽略**平台初始路由 ⇒ ⇒ 不显式认就没有）。
/// ❷ **App 还活着** ⇒ ⇒ 系统走 onNewIntent ⇒ ⇒ 引擎推
///    pushRouteInformation ⇒ ⇒ go_router 的 provider 自己接（这一档
///    不靠 `initialLocation`）。
void main() {
  group('通知的落点白名单', () {
    test('白名单里只有本地模型页', () {
      expect(kNotificationEntryRoutes, contains(AppRoutes.models));
      expect(AppRoutes.models, '/models');
    });

    test('通知点的落点 ⇒ 认它（冷启动落在那一页）', () {
      expect(
        resolveInitialLocation(AppRoutes.models, fallback: AppRoutes.chat),
        AppRoutes.models,
      );
    });

    test('⚠️ 不在白名单 ⇒ 落回默认（不许把人带进不存在的页面）', () {
      expect(
        resolveInitialLocation('/', fallback: AppRoutes.chat),
        AppRoutes.chat,
      );
      expect(
        resolveInitialLocation('/nope', fallback: AppRoutes.chat),
        AppRoutes.chat,
      );
      expect(
        resolveInitialLocation('', fallback: AppRoutes.chat),
        AppRoutes.chat,
      );
    });
  });

  group('通知本身带落点', () {
    test('起服务与更新通知**都要**带 route（只带一边 ⇒ 那一半点不动）', () {
      final src = File(
        'lib/services/background/background_run_service.dart',
      ).readAsStringSync();
      expect(src, contains('notificationInitialRoute: initialRoute'));
      expect(
        'notificationInitialRoute: initialRoute'.allMatches(src).length,
        greaterThanOrEqualTo(2),
        reason: '起服务与更新通知两处都要带落点',
      );
    });

    test('落点由调用方给（服务里不许硬编一个路径）', () {
      final src = File(
        'lib/services/background/background_run_service.dart',
      ).readAsStringSync();
      expect(src, isNot(contains("'/models'")));
    });

    test('下载通知那一格真的把落点交上去了', () {
      final src = File(
        'lib/providers/neuron_pull_provider.dart',
      ).readAsStringSync();
      expect(src, contains('initialRoute: AppRoutes.models'));
    });
  });
}
