import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../providers/chat_provider.dart';
import '../providers/conversation_mode_provider.dart';
import '../utils/build_phase_guard.dart';
import '../screens/chat_screen.dart';
import '../screens/model_management_screen.dart';
import '../screens/settings_screen.dart';
import '../screens/task_board_screen.dart';
import '../screens/mcp_screen.dart';
import '../screens/skills_screen.dart';
import '../screens/providers_screen.dart';
import '../screens/conversation_screen.dart';
import '../screens/ontology_screen.dart';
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
class AppRoutes {
  static const String chat = '/';
  static const String taskBoard = '/tasks';
  static const String conversation = '/conversations';
  static const String manage = '/manage';
  static const String manageProviders = '/manage/providers';
  static const String manageModels = '/manage/models';
  static const String manageMcp = '/manage/mcp';
  static const String manageSkills = '/manage/skills';
  static const String manageAgents = '/manage/agents';
  static const String manageMemory = '/manage/memory';
  /// 「新建本体」—— 模板包（骨架 ＋ 表映射 ＋ 口径）⇒ ⇒ 形状与桌面端同构。
  static const String ontology = '/ontology';
  static const String settings = '/settings';
  static const String promptSettings = '/settings/prompt';
  static const String voice = '/voice';
  static const String liveStream = '/livestream';
  static const String customerService = '/customer-service';
  // ⚠️ 2026-11-03：**Group 入口已下线** —— 端脑没有 group 概念
  // （`/api/group/*` 一律 404）⇒ ⇒ 代码留档在 `screens/group_screen.dart`
  // ＋ `services/group_service.dart` ⇒ ⇒ 要恢复 revert 本次提交即可。
  static const String flows = '/flows';
  static const String discovery = '/discovery';
  static const String logs = '/logs';
  // **资料库**（2026-11-20）—— 生成的产物（图片／视频）归档那一页。
  // 入口在「能力」hub 的卡片格里（不占底部 tab —— 底部四格不动）。
  static const String library = '/library';

  /// **记忆 tab**（2026-11-22）—— 三块内容 ＋ 上方 tabs（资料库／本体图谱／
  /// 任务经验）。
  static const String memory = '/memory';
  static const String encephalonEmbedded = '/settings/encephalon';
  static const String identity = '/settings/identity';

  // Legacy routes (redirect)
  static const String agents = '/agents';
  static const String models = '/models';
  static const String providers = '/providers';
  static const String mcp = '/mcp';
  static const String skills = '/skills';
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

/// GoRouter configuration for Shadow Mobile
final GoRouter appRouter = GoRouter(
  initialLocation: AppRoutes.chat,
  debugLogDiagnostics: true,
  observers: [appRouteObserver],
  routes: [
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
    GoRoute(
      path: AppRoutes.manageProviders,
      name: 'manageProviders',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const ProvidersScreen())),
    ),
    GoRoute(
      path: AppRoutes.manageModels,
      name: 'manageModels',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const ModelManagementScreen())),
    ),
    GoRoute(
      path: AppRoutes.manageMcp,
      name: 'manageMcp',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const MCPScreen())),
    ),
    GoRoute(
      path: AppRoutes.manageSkills,
      name: 'manageSkills',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const SkillsScreen())),
    ),
    GoRoute(
      path: AppRoutes.manageAgents,
      name: 'manageAgents',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const AgentsScreen())),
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
    // Prompt settings
    GoRoute(
      path: AppRoutes.promptSettings,
      name: 'promptSettings',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const PromptSettingsScreen())),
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
    // **资料库** —— 生成的产物归档（与聊天重开取回同一份存储面）。
    GoRoute(
      path: AppRoutes.library,
      name: 'library',
      pageBuilder: (context, state) =>
          _fadePage(state, _wrapInShell(state, const LibraryScreen())),
    ),
    // Embedded Encephalon runtime (NDK .so) —— 与桌面端同款的大脑
    GoRoute(
      path: AppRoutes.encephalonEmbedded,
      name: 'encephalonEmbedded',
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
    // Legacy redirects
    GoRoute(
      path: AppRoutes.agents,
      redirect: (context, state) => AppRoutes.manageAgents,
    ),
    GoRoute(
      path: AppRoutes.models,
      redirect: (context, state) => AppRoutes.manageModels,
    ),
    GoRoute(
      path: AppRoutes.providers,
      redirect: (context, state) => AppRoutes.manageProviders,
    ),
    GoRoute(
      path: AppRoutes.mcp,
      redirect: (context, state) => AppRoutes.manageMcp,
    ),
    GoRoute(
      path: AppRoutes.skills,
      redirect: (context, state) => AppRoutes.manageSkills,
    ),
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
