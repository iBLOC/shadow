import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../providers/chat_provider.dart';
import '../providers/conversation_mode_provider.dart';
import '../utils/build_phase_guard.dart';
import '../screens/chat_screen.dart';
import '../screens/map_screen.dart';
import '../screens/model_management_screen.dart';
import '../screens/settings_screen.dart';
import '../screens/task_board_screen.dart';
import '../screens/mcp_screen.dart';
import '../screens/skills_screen.dart';
import '../screens/providers_screen.dart';
import '../screens/conversation_screen.dart';
import '../screens/ontology_screen.dart';
import '../screens/ontology_browser_screen.dart';
import '../screens/agents_screen.dart';
import '../screens/manage/management_hub_screen.dart';
import '../screens/prompt_settings_screen.dart';
import '../screens/livestream_screen.dart';
import '../screens/customer_service_screen.dart';
import '../screens/flows_screen.dart';
import '../screens/discovery_screen.dart';
import '../screens/identity_screen.dart';
import '../screens/logs_screen.dart';
import '../screens/library_screen.dart';
// ⚠️ **记忆中心**（2026-11-22）—— 「记忆」tab 的落地页（资料库／本体图谱／
// 任务经验 三块 ＋ 上方 tabs）。
import '../screens/memory_center_screen.dart';
import '../services/encephalon/encephalon_mobile_page.dart';
import '../widgets/main_shell.dart';

/// Route names
///
/// ⚠️ **2026-11-27：规范路径（canonical）** —— 同一个能力在两端**逐字同路径**。
/// 以前移动端把能力收在 `/manage/*` 之下（`/manage/models`），桌面端在
/// `/models` ⇒ ⇒ 同一个能力两个名字 ⇒ ⇒ 深链记不住、文档要写两套、闸也判不出来
/// （`scripts/check-agent-surface.mjs` 的 C1 就是这一条的尺子）。
///
/// 现在：`/models` `/providers` `/mcp` `/skills` `/agents` `/resources`
/// `/prompt-settings` `/telencephalon` `/identity` `/chat` 是**规范路径**；
/// 旧的 `/manage/*` `/library` `/settings/{prompt,encephalon,identity}` 一律
/// **重定向**过去（旧 deep link 一个都不断）。
class AppRoutes {
  /// 规范首页（对话）。`/` 仍是 home 别名 ⇒ ⇒ 首次启动不会 404。
  static const String chat = '/chat';

  /// home 别名（旧深链 / 书签 / initialLocation）
  static const String home = '/';

  /// **内置地图页**（2026-12-09）—— 免 Key 的高德 H5，不依赖已装的地图 App。
  ///
  /// 参数走查询串：`keyword` 必填；`city` / `latitude` / `longitude` 可选。
  static const String map = '/map';

  static const String taskBoard = '/tasks';
  static const String conversation = '/conversations';
  static const String manage = '/manage';

  // ── 规范能力路由（与桌面端逐字同路径）──────────────────────
  static const String providers = '/providers';
  static const String models = '/models';
  static const String mcp = '/mcp';
  static const String skills = '/skills';
  static const String agents = '/agents';
  static const String resources = '/resources';
  static const String promptSettings = '/prompt-settings';
  static const String telencephalon = '/telencephalon';
  static const String identity = '/identity';

  // ── 旧路由（只作重定向源留档；深层 4 个由下面的 redirect 处理）──
  static const String manageProviders = '/manage/providers';
  static const String manageModels = '/manage/models';
  static const String manageMcp = '/manage/mcp';
  static const String manageSkills = '/manage/skills';
  static const String manageAgents = '/manage/agents';
  static const String manageMemory = '/manage/memory';

  /// 「新建本体」—— 模板包（骨架 ＋ 表映射 ＋ 口径）⇒ ⇒ 形状与桌面端同构。
  static const String ontology = '/ontology';
  /// **本体浏览器**（2026-12-03）—— 本体结构 ＋ 数据 ＋ SQL 的**通用**查看面
  /// （账目那一格退场后，浏览本体里的任何东西都走这一条路）。
  static const String ontologyBrowser = '/ontology-browser';
  static const String settings = '/settings';
  static const String settingsPrompt = '/settings/prompt';
  static const String voice = '/voice';
  static const String liveStream = '/livestream';
  static const String customerService = '/customer-service';
  // ⚠️ 2026-11-03：**Group 入口已下线** —— 端脑没有 group 概念
  // （`/api/group/*` 一律 404）⇒ ⇒ 代码留档在 `screens/group_screen.dart`
  // ＋ `services/group_service.dart` ⇒ ⇒ 要恢复 revert 本次提交即可。
  static const String flows = '/flows';
  static const String discovery = '/discovery';
  static const String logs = '/logs';

  /// 旧「资料库」路径 —— 规范路径是 `/resources`（与桌面端同路径）。
  static const String library = '/library';

  /// **记忆 tab**（2026-11-22）—— 三块内容 ＋ 上方 tabs（资料库／本体图谱／
  /// 任务经验）。
  static const String memory = '/memory';

  /// 旧「端脑 / 身份」路径 —— 规范路径是 `/telencephalon` 与 `/identity`。
  static const String settingsEncephalon = '/settings/encephalon';
  static const String settingsIdentity = '/settings/identity';
}

/// Wrap a page in MainShell with current route context
Widget _wrapInShell(GoRouterState state, Widget child) {
  final location = state.uri.path;
  return MainShell(currentPath: location, child: child);
}

/// Custom fade transition for smooth page switching
CustomTransitionPage<void> _fadePage(GoRouterState state, Widget child) {
  return CustomTransitionPage<void>(
    key: state.pageKey,
    child: child,
    transitionsBuilder: (context, animation, secondaryAnimation, child) {
      return FadeTransition(
        opacity: CurveTween(curve: Curves.easeInOut).animate(animation),
        child: child,
      );
    },
  );
}

/// 路由观察器 —— 让「被盖住的页面」知道自己**又露出来了**。
///
/// ⚠️ 为什么需要它：会话列表页是**从对话页 push 上去**的（点某条会话）
/// ⇒ ⇒ 退回时那一页**仍然挂载**（只是被盖住）⇒ ⇒ `initState` **不会重跑**
/// ⇒ ⇒ 「进入即刷新」只对「**新建**列表页」成立 ⇒ ⇒ 退回时列表会**停在旧值**
/// ⇒ ⇒ 2026-11-01 真机实测逮到（`scripts/prove-mobile-multi-session-on-device.ps1`
/// 那条「退回列表后新会话立刻出现」红）⇒ ⇒ ⇒ `didPopNext` 就是
/// 「我又变成当前路由了」那个信号。
final RouteObserver<ModalRoute<void>> appRouteObserver =
    RouteObserver<ModalRoute<void>>();

/// ⚠️⚠️ **通知点回来的落点**（2026-12-06「通知点回 App」那一刀）——
///
/// 前台服务那条**下载通知**点下去 ⇒ ⇒ 应当**回到下载面**（本地模型页）
/// ⇒ ⇒ 而不是「只把 App 拉起来停在对话页」⇒ ⇒ 用户看到的现象是
/// 「我点了下载通知，App 起来了，但我还得自己再找一遍模型在哪」。
///
/// ⚠️ **白名单** —— 只有这几个路径能被通知带进来 ⇒ ⇒ 别的路径
/// （哪怕拼得像）一律忽略 ⇒ ⇒ 落回默认落点 ⇒ ⇒ 通知**不许**把人带进
/// 一个 App 里根本不存在的页面（404 长得像「App 坏了」）。
const Set<String> kNotificationEntryRoutes = <String>{
  AppRoutes.models,
};

/// **启动落点** —— 平台给的初始路由（通知点回来的那一条就在里面）
/// 在白名单里 ⇒ ⇒ 用它；不在 ⇒ ⇒ 回 [fallback]。
///
/// ⚠️ **纯函数** —— 不碰 Flutter ⇒ ⇒ 单测直接喂字符串就能判。
String resolveInitialLocation(
  String platformRoute, {
  required String fallback,
}) {
  if (kNotificationEntryRoutes.contains(platformRoute)) return platformRoute;
  return fallback;
}

/// 平台给的初始路由 —— **读不出来就是空串**（不许当成一条真路由）。
///
/// ⚠️ **为什么 try 包住** —— 单测／早期启动时 binding 可能还没初始化
/// ⇒ ⇒ 抛出来会把整个 App 的启动带崩 ⇒ ⇒ 读不到就当「没有」。
String readPlatformInitialRoute() {
  try {
    return WidgetsBinding.instance.platformDispatcher.defaultRouteName;
  } catch (_) {
    return '';
  }
}

/// GoRouter configuration for Shadow Mobile
final GoRouter appRouter = GoRouter(
  // ⚠️ **通知点回来的落点** —— 冷启动时（App 进程不在了 ⇒ ⇒ 系统用
  // 启动 Intent 里的 "route" extra 起 App）⇒ ⇒ 平台的初始路由就是
  // 那条通知要的落点 ⇒ ⇒ 这里认它 ⇒ ⇒ App 起来就在本地模型页。
  //
  // ⚠️ App **还活着**的那一档不用这里管 —— 系统走 onNewIntent ⇒ ⇒
  // 引擎发 pushRouteInformation ⇒ ⇒ go_router 的 provider 自己接。
  initialLocation: resolveInitialLocation(
    readPlatformInitialRoute(),
    fallback: AppRoutes.chat,
  ),
  debugLogDiagnostics: true,
  observers: [appRouteObserver],
  routes: [
    // ── 对话（规范路径 `/chat`）────────────────────────────────
    // ⚠️ 2026-11-27：规范路径与桌面端逐字同路径。`/` 作为 **home 别名**
    // 保留（首次启动、旧深链、底 tab 的 route 仍是 `/`）⇒ ⇒ 两条路由
    // 渲染**同一个** ChatScreen。
    GoRoute(
      path: AppRoutes.home,
      name: 'home',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const ChatScreen())),
    ),
    // Chat (default tab)
    GoRoute(
      path: AppRoutes.chat,
      name: 'chat',
      pageBuilder: (context, state) {
        // 「从会话列表点开某条历史会话」⇒ **真的切过去**。
        //
        // ⚠️ 以前这里把 `extra` 带过来就**丢掉**（pageBuilder 压根不读
        // `state.extra`）⇒ ⇒ 点开哪条会话看到的都是当前那条
        // ⇒ 「点了一下像切了会话，实际没切」。
        //
        // ⚠️ 切换**必须**发生在 build 期之外 —— pageBuilder 是在 build 里
        // 跑的，此时改 provider 会被 Riverpod 判成「在 widget 树构建期间
        // 改 provider」⇒ 整个 App 打断（2026-11-01 真机实证，
        // 见 `lib/utils/build_phase_guard.dart`）。
        final extra = state.extra as Map<String, dynamic>?;
        final sessionId = extra?['sessionId'] as String?;
        if (sessionId != null && sessionId.isNotEmpty) {
          final container = ProviderScope.containerOf(context, listen: false);
          runOutsideBuild(() {
            container.read(chatProvider.notifier).switchTo(sessionId);
          });
        }
        return _fadePage(state, _wrapInShell(state, const ChatScreen()));
      },
    ),
    // **内置地图页**（2026-12-09）—— 从工具 `open_map` push 上来。
    //
    // ⚠️ **不裹 MainShell**：它是从对话里推上来的**详情页**（与报告查看器同族）
    // ⇒ ⇒ 底下不该再出现底 tab；返回就回到那条对话。
    GoRoute(
      path: AppRoutes.map,
      name: 'map',
      pageBuilder: (context, state) {
        final q = state.uri.queryParameters;
        final city = (q['city'] ?? '').trim();
        return _fadePage(
          state,
          MapScreen(
            keyword: q['keyword'] ?? '',
            city: city.isEmpty ? null : city,
            latitude: double.tryParse(q['latitude'] ?? ''),
            longitude: double.tryParse(q['longitude'] ?? ''),
          ),
        );
      },
    ),
    // Tasks tab
    GoRoute(
      path: AppRoutes.taskBoard,
      name: 'tasks',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const TaskBoardScreen())),
    ),
    // Memory tab —— 资料库／任务经验／本体记忆（三块 ＋ 上方 tabs）
    //
    // ⚠️ `?tab=ontology` ⇒ ⇒ 落到**第三格**（本体记忆）⇒ ⇒ 「能力」那一侧
    // 的记忆入口可以直接指到这一格 ⇒ ⇒ **记忆只有一个入口**（2026-11-23）。
    GoRoute(
      path: AppRoutes.memory,
      name: 'memory',
      pageBuilder: (context, state) => _fadePage(
        state,
        _wrapInShell(
          state,
          MemoryCenterScreen(
            initialTab: state.uri.queryParameters['tab'] == 'ontology'
                ? MemoryCenterTab.graph
                : MemoryCenterTab.library,
          ),
        ),
      ),
    ),
    GoRoute(
      path: AppRoutes.conversation,
      name: 'conversations',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const ConversationScreen())),
    ),
    // Manage tab
    GoRoute(
      path: AppRoutes.manage,
      name: 'manage',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const ManagementHubScreen())),
    ),
    // ── 规范能力路由（2026-11-27）：与桌面端**逐字同路径** ──────────
    // 下面这一组是**真路由**（页面本身）；紧随其后的 `/manage/*` 那一组
    // 是**旧 deep link 的重定向源** ⇒ ⇒ 老链接一个都不断。
    GoRoute(
      path: AppRoutes.providers,
      name: 'providers',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const ProvidersScreen())),
    ),
    GoRoute(
      path: AppRoutes.models,
      name: 'models',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const ModelManagementScreen())),
    ),
    GoRoute(
      path: AppRoutes.mcp,
      name: 'mcp',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const MCPScreen())),
    ),
    GoRoute(
      path: AppRoutes.skills,
      name: 'skills',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const SkillsScreen())),
    ),
    GoRoute(
      path: AppRoutes.agents,
      name: 'agents',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const AgentsScreen())),
    ),
    // **资料库**（规范路径 `/resources`，与桌面端同路径）—— 生成的产物
    // 归档（与聊天重开取回同一份存储面）。
    GoRoute(
      path: AppRoutes.resources,
      name: 'resources',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const LibraryScreen())),
    ),
    // Prompt settings
    GoRoute(
      path: AppRoutes.promptSettings,
      name: 'promptSettings',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const PromptSettingsScreen())),
    ),
    // Embedded Encephalon runtime (NDK .so) —— 与桌面端同款的大脑
    GoRoute(
      path: AppRoutes.telencephalon,
      name: 'telencephalon',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const EncephalonMobilePage())),
    ),
    // 「当前是谁」—— 账号级身份 + 跨设备搬运（导出/导入）
    GoRoute(
      path: AppRoutes.identity,
      name: 'identity',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const IdentityScreen())),
    ),

    // ── 旧 deep link 重定向（2026-11-27 翻面）──────────────────
    // ⚠️ 方向**反了**：以前 `/models` → `/manage/models`（移动端把能力
    // 收在 /manage 之下）；现在规范路径是 `/models` ⇒ ⇒ 旧 `/manage/*`
    // 反过来重定向到 canonical。用户的老书签、对话里的旧深链都还进得来。
    GoRoute(
      path: AppRoutes.manageProviders,
      redirect: (_, _) => AppRoutes.providers,
    ),
    GoRoute(
      path: AppRoutes.manageModels,
      redirect: (_, _) => AppRoutes.models,
    ),
    GoRoute(
      path: AppRoutes.manageMcp,
      redirect: (_, _) => AppRoutes.mcp,
    ),
    GoRoute(
      path: AppRoutes.manageSkills,
      redirect: (_, _) => AppRoutes.skills,
    ),
    GoRoute(
      path: AppRoutes.manageAgents,
      redirect: (_, _) => AppRoutes.agents,
    ),
    GoRoute(
      path: AppRoutes.library,
      redirect: (_, _) => AppRoutes.resources,
    ),
    GoRoute(
      path: AppRoutes.settingsPrompt,
      redirect: (_, _) => AppRoutes.promptSettings,
    ),
    GoRoute(
      path: AppRoutes.settingsEncephalon,
      redirect: (_, _) => AppRoutes.telencephalon,
    ),
    GoRoute(
      path: AppRoutes.settingsIdentity,
      redirect: (_, _) => AppRoutes.identity,
    ),
    // ⚠️ **旧入口并进「本体记忆」那一格**（2026-11-23）——
    //
    // 以前「记忆管理」只有这一个独立页 ⇒ ⇒ 底 tab「记忆」里**没有**它
    // ⇒ ⇒ 用户在"能力"那一侧找记忆、在底 tab 那一侧又找不到 ⇒ ⇒ 两个
    // 地方各有一半 ⇒ ⇒ ⇒ 现在：底 tab「记忆」第三格 = **本体记忆**
    // （图 ＋ 记忆条目）⇒ ⇒ 这个旧路由**重定向**到那里 ⇒ ⇒ 老 deep
    // link 仍然进得来（落到合并后的地方）。
    GoRoute(
      path: AppRoutes.manageMemory,
      name: 'manageMemory',
      redirect: (_, _) => '${AppRoutes.memory}?tab=ontology',
    ),
    // Settings tab
    // 本体（新建本体那一屏）—— 与桌面端 `/ontology` 同一条路。
    GoRoute(
      path: AppRoutes.ontology,
      name: 'ontology',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const OntologyScreen())),
    ),
    // **本体浏览器** —— 与桌面端 `/ontology-browser` 同一条路；「记忆」中心
    // 「本体」子面是同一份 panel（两处永远说同一件事）。
    GoRoute(
      path: AppRoutes.ontologyBrowser,
      name: 'ontologyBrowser',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const OntologyBrowserScreen())),
    ),
    GoRoute(
      path: AppRoutes.settings,
      name: 'settings',
      pageBuilder: (context, state) {
        final extra = state.extra as Map<String, dynamic>?;
        // ⚠️ **不再兜一个空动作** —— 兜出来的空动作会让「重置引擎」那一格
        // 变成**点了没反应的按钮**（失败长得像成功）⇒ ⇒ 没有真动作 ⇒ ⇒
        // 那一格**整块不画**（见 SettingsScreen 的 onReset 契约）。
        final onReset = extra?['onReset'] as VoidCallback?;
        return _fadePage(
          state,
          _wrapInShell(state, SettingsScreen(onReset: onReset)),
        );
      },
    ),
    // 语音形态 —— **合并进常规对话页**（2026-11-11）。
    //
    // 以前这里是一个独立页面（VoiceConversationScreen：flutter_ai_toolkit
    // 的 LlmChatView ＋ 进程内 BrainLlmProvider）⇒ 它的对话**不进端脑的
    // 会话记录** ⇒ 语音里说过的话在会话列表/记忆里找不到。
    //
    // 现在语音只是**输入模式**：/voice 渲染的就是对话页本体（同一个
    // 消息列表、同一条端脑链路），进来时把输入切到语音态
    // （conversation mode：音频块走 WS 实时流 ⇒ 服务端 ASR 的转写文本
    // 走 generateResponse ⇒ 每一句都落端脑会话记录 ⇒ 记忆找得到）。
    //
    // ⚠️ provider 改动必须发生在 build 期之外（pageBuilder 在 build 里
    // 跑，见 build_phase_guard.dart 顶上的注释；2026-11-01 真机实证过）。
    //
    // ⚠️ 2026-11-16：独立语音页（VoiceConversationScreen）**已删**
    // （用户诉求逐字：「移动端语音对话页面已经没什么意义先删除吧」）
    // ⇒ ⇒ 删掉的是那份**不记记忆**的死文件（它的推理不进端脑会话，
    // ⇒ ⇒ 说过的话在会话列表里找不到）⇒ ⇒ /voice 这条路现在只表示
    // ⇒ ⇒ 「进对话页的语音输入态」—— 语音**能力**没删，删的是那个
    // ⇒ ⇒ 另起一间的旧页面。
    GoRoute(
      path: AppRoutes.voice,
      name: 'voice',
      pageBuilder: (context, state) {
        final container = ProviderScope.containerOf(context, listen: false);
        runOutsideBuild(() {
          container
              .read(conversationModeProvider.notifier)
              .startConversationMode();
        });
        return _fadePage(state, _wrapInShell(state, const ChatScreen()));
      },
    ),
    // ⚠️ 2026-11-16：**入口已隐藏**（用户诉求逐字：「直播和智能客服页面先隐藏」）
    // ⇒ ⇒ 形态切换器里不再有这一格（真源＝ agent-surface.json 的
    // ⇒ ⇒ navigation.mobile.conversationModes）⇒ ⇒ 页面与路由**留档**
    // ⇒ ⇒ 恢复＝把 id livestream 加回那份清单 ＋ 重跑 gen_nav.mjs。
    // Live-stream / read-aloud mode (voice-only, no digital avatar)
    GoRoute(
      path: AppRoutes.liveStream,
      name: 'livestream',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const LivestreamScreen())),
    ),
    // ⚠️ 2026-11-16：**入口已隐藏**（同上一条，用户诉求逐字：「直播和智能客服页面先隐藏」）
    // ⇒ ⇒ 页面与路由留档 ⇒ ⇒ 恢复＝把 id customer-service 加回清单 ＋ 重跑生成器。
    // Smart customer service mode (AI auto-answer calls via shadow-esp32)
    GoRoute(
      path: AppRoutes.customerService,
      name: 'customerService',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const CustomerServiceScreen())),
    ),
    // ⚠️ 2026-11-03：Group 路由已下线（理由见 `AppRoutes` 处的说明）——
    // 端脑没有 group 概念 ⇒ ⇒ 不再挂这条会打 404 的路。
    // Flows
    GoRoute(
      path: AppRoutes.flows,
      name: 'flows',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const FlowsScreen())),
    ),
    // Discovery
    GoRoute(
      path: AppRoutes.discovery,
      name: 'discovery',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const DiscoveryPage())),
    ),
    // Logs
    GoRoute(
      path: AppRoutes.logs,
      name: 'logs',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const LogsPage())),
    ),
    // ⚠️ 2026-11-27：`/resources`（资料库）、`/telencephalon`（端脑）、
    // `/identity`（身份）三条**规范路径**已经在上面的「规范能力路由」那一组
    // 里注册过 ⇒ ⇒ 这里**不再重复**（GoRouter 里同一路径注册两次是错）。
  ],
  errorBuilder: (context, state) => Scaffold(
    body: Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(Icons.error_outline, size: 64, color: Colors.red),
          const SizedBox(height: 16),
          Text(
            'Page not found',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 8),
          Text(
            state.uri.toString(),
            style: Theme.of(context).textTheme.bodyMedium
                ?.copyWith(color: Colors.grey),
          ),
          const SizedBox(height: 24),
          ElevatedButton(
            onPressed: () => context.go(AppRoutes.chat),
            child: const Text('Go Home'),
          ),
        ],
      ),
    ),
  ),
);
