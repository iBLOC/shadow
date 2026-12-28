import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../generated/l10n/app_localizations.dart';
import '../asr_engine.dart';
import '../providers/chat_provider.dart';
import '../providers/encephalon_provider.dart';
import '../services/encephalon/encephalon_client.dart';
import '../utils/chat_selection_export.dart';
import '../utils/chat_timeline.dart';
import '../utils/chat_timeline_api.dart';
import '../widgets/chat/chat_timeline_view.dart';
import '../providers/wake_word_provider.dart';
import '../services/encephalon/encephalon_mobile_provider.dart';
import '../services/wake_word_service.dart';
import '../providers/conversation_mode_provider.dart';
import '../providers/theme_provider.dart';
import '../widgets/continue_on_desktop_dialog.dart';
import '../widgets/chat/local_chat_view.dart';
import '../widgets/chat/media_preview.dart';
import '../widgets/chat/in_app_camera_overlay.dart';
import '../services/in_app_camera_service.dart';
import '../widgets/chat/companion_mode_entry.dart';
import '../widgets/chat/conversation_mode_switcher.dart';
import '../widgets/responsive.dart';
import '../theme/app_colors.dart';

class ChatScreen extends ConsumerStatefulWidget {
  const ChatScreen({super.key, this.cameraDriverFactory});

  /// **判据注入用** —— 真机不给 ⇒ ⇒ 用真的插件（`PluginInAppCameraDriver`）。
  ///
  /// ⚠️ 为什么聊天页要开这一格：相机那一层**自带**这一格（`InAppCameraOverlay`
  /// 的 `driverFactory`）⇒ ⇒ 聊天页只**透传** ⇒ ⇒ 不许在聊天页另写一份相机
  /// 实现（一份实现不许两份）⇒ ⇒ 承载级判据（聊天页上按 📷）才有牙。
  final InAppCameraDriver Function()? cameraDriverFactory;

  @override
  ConsumerState<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends ConsumerState<ChatScreen> {
  final TextEditingController _promptController = TextEditingController();
  final ScrollController _scrollController = ScrollController();

  /// **时间线**（正本读口那一段）—— 纯状态（模型在 utils/chat_timeline.dart）。
  TimelineView _timeline = initialTimelineView();

  /// 问句检索那一栏（可空 ⇒ ⇒ 不画）。
  RecallCitation? _citation;

  /// **正在检索**（那一档还没回来）。
  bool _citationPending = false;

  /// 那一次检索**发生的时间**（导出里的 cited_by.at 用它）。
  DateTime? _citationAt;

  /// 多选态开着吗。
  bool _selectionMode = false;

  /// 多选态里被勾选的那些 id。
  final Set<String> _selectedMessageIds = <String>{};

  /// 定位高亮的那一条（点引用之后亮一下）。
  String? _highlightedMessageId;

  /// 用户在底部吗（自动滚动只看这一条，§5.4）。
  bool _atBottom = true;

  /// **等会话 id 的那个定时器**（可取消）——
  /// ⚠️ **为什么不用 ~Future.delayed~**：那个定时器**取消不掉** ⇒ ⇒ 页面
  /// 一收掉，它还挂在测试框架上 ⇒ ⇒ 判据级红在「Timer is still pending」
  /// ⇒ ⇒ 那不是被测那一格的错 ⇒ ⇒ 这里改成**自己握着的 Timer**，
  /// **dispose 时撤掉**。
  Timer? _sessionIdTimer;

  /// **高亮撤掉的那个延时**（同样可取消，理由同上）。
  Timer? _highlightTimer;

  /// 更早消息那一段的行 key（定位用 —— Scrollable.ensureVisible 要它）。
  final Map<String, GlobalKey> _timelineRowKeys = <String, GlobalKey>{};

  /// 往上翻的**在途锁**（同一时刻只允许一个在途请求，§5.4）。
  bool _loadingOlder = false;

  /// 时间线认的是哪一条会话（换一条 ⇒ 重来一遍）。
  String? _timelineSessionId;

  /// 相机叠加层开着没（null ＝ 关着）。
  ///
  /// ⚠️ 为什么是**状态**而不是「再跳一页」：跳页 ⇒ ⇒ 聊天页**整页重建**
  /// ⇒ ⇒ 输入框里已经打的字**可能丢**、滚动位置**跳回**、附件行**闪一下**
  /// ⇒ ⇒ 用户感觉「换了个页」⇒ ⇒ 那不是一体化。
  /// ⇒ ⇒ 叠在同一棵 widget 树上 ⇒ ⇒ 聊天页**一秒都没动过**。
  InAppCameraMode? _cameraMode;
  ProviderSubscription<AsyncValue<WakeWordEvent>>? _wakeWordSub;

  /// **转写流**的订阅 —— ⚠️ **只订一次**。
  ///
  /// ⚠️ 以前那条是 `ref.listen(notifier)` ⇒ ⇒ **每次 notifier 的状态变一次**
  /// 就**再订一遍**那个流 ⇒ ⇒ 订阅越堆越多 ⇒ ⇒ 而长对话**恰恰**让这个
  /// notifier 的状态变得频繁 ⇒ ⇒ 泄漏被放大 ⇒ ⇒ 改成 initState 订一次、
  /// dispose 退订。
  StreamSubscription<String>? _transcriptionSub;

  @override
  void initState() {
    super.initState();
    // ⚠️ **滚动监听** —— 顶部触发更早一页 ＋ 记「在不在底部」（§5.4）。
    _scrollController.addListener(_onScroll);
    _wakeWordSub = ref.listenManual<AsyncValue<WakeWordEvent>>(
      wakeWordEventsProvider,
      (prev, next) {
        if (next is AsyncData<WakeWordEvent>) {
          _onWakeWord(next.value);
        }
      },
    );
    // ⚠️ **转写流只订这一次**（理由见字段注释）⇒ ⇒ 页面没了就退订。
    _transcriptionSub = ref
        .read(conversationModeProvider.notifier)
        .transcriptionStream
        .listen((transcription) {
          if (!mounted) return;
          if (transcription.isNotEmpty) {
            ref.read(chatProvider.notifier).generateResponse(transcription);
          }
        });
  }

  void _onWakeWord(WakeWordEvent event) {
    if (!mounted) return;
    if (_promptController.text.isEmpty) {
      _promptController.text = 'Hello!';
      _scrollToBottom();
    }
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: const Text('🎤 Heard you'),
        duration: const Duration(seconds: 2),
      ),
    );
  }

  @override
  void dispose() {
    _sessionIdTimer?.cancel();
    _highlightTimer?.cancel();
    _wakeWordSub?.close();
    _scrollController.removeListener(_onScroll);
    _transcriptionSub?.cancel();
    _promptController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOut,
        );
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final chatState = ref.watch(chatProvider);
    final l10n = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    // ⚠️ **大脑那一格只 watch 一次**（2026-12-06）—— 「启动中」横幅与
    // 「引擎没注册上」横幅读的是**同一份**状态 ⇒ ⇒ 两处各 watch 一次会
    // 让人以为它们看的是两件事。
    final brainState = ref.watch(encephalonMobileProvider);
    // 聊天背景图 —— 设置里选的图；null = 用默认渐变底。
    final bgPath = ref.watch(themeAppearanceProvider).chatBackgroundPath;
    // ⚠️ **视频背景** —— 对话里刚生成的那段视频可以直接当背景
    // （2026-11-26 用户逐字：「聊天记录的上下文刚生成的图片或者视频都可以
    // 作为聊天背景」）⇒ ⇒ 背景不止是「一张图」。
    final bgVideoPath =
        ref.watch(themeAppearanceProvider).chatBackgroundVideoPath;

    ref.listen(chatProvider, (previous, next) {
      // ⚠️ **自动滚动只在用户本来就在底部时发生**（§5.4）—— 用户往上翻
      // 的时候**不许**被拽下去。
      if (previous?.messages.length != next.messages.length && _atBottom) {
        _scrollToBottom();
      }
      // ⚠️ **会话 id 一出现就跑一次读口**（入口即历史，§1.2）。
      final sessionId = next.sessionId;
      if (sessionId != null &&
          sessionId.isNotEmpty &&
          sessionId != _timelineSessionId) {
        _timelineSessionId = sessionId;
        unawaited(_loadFirstPage(sessionId));
      }
    });


    // ⚠️ **不再把 PCM 块实时推给 WS** —— 大脑侧**没有**
    // `/api/sessions/{id}/audio` 那条路由（大脑的语音面只有**请求-应答**的
    // `voice/transcribe` / `voice/synthesize`）⇒ ⇒ 推过去是**死流量**，
    // 而转写改走松手时的**一次性请求**（见 `_stopRecordingAndSend`）。
    //
    // ⚠️⚠️ **但这一页不许再碰「麦克风 PCM 回调」那一格**（2026-12-17 那一刀）——
    // 以前这里挂着一个监听：**形态一变就把那个回调置空**（WS 死腿留下的）⇒ ⇒
    // 而陪伴回路**不是** autoDispose ⇒ ⇒ 置空之后**没人再挂回来**⇒ ⇒
    // **第二次**进陪伴模式（或陪伴中切视频）⇒ ⇒ 麦克风开着、界面写着「我在听」
    // ⇒ ⇒ 但**一个字节都进不了回路**⇒ ⇒ VAD 一次都不问 ⇒ ⇒ **零错误、零回应**
    // （静默失聪）⇒ ⇒ **失败长得像成功**。
    //
    // ⇒ ⇒ **订阅归消费者**：陪伴回路自己挂、自己摘（见
    // `providers/companion_loop_provider.dart`）⇒ ⇒ **那一格只有一个主人**
    // ⇒ ⇒ 判据钉住（`test/unit/companion_audio_feed_test.dart`）。

    // 「本地模型没准备好就弹下载框」那一段**整块删掉**了 ——
    // 移动端本地 LiteRT 已下线，模型不再由客户端下载，
    // 也没有「模型不存在」这个状态可言。
    //
    // ⚠️ **A2UI 的「独立面板」这一格也删掉了（2026-11-18）** ——
    // 用户诉求逐字：「现在移动端 对话也没按和agent2ui页面还是两个页面
    // 有没有一种可能合并为一个页面使用a2ui 传输协议使用ag-ui」
    // ⇒ ⇒ 那块面板走的是 **A2A**（`/a2a` ＋ 自己的输入条 ＋ 自己的连接状态栏
    // ＋ **不记会话**）⇒ ⇒ 它让用户看到的是「对话」与「另一个界面」两块
    // ⇒ ⇒ **同一个页面里住着两条协议**。
    //
    // ⇒ ⇒ 现在**只有一条**：AG-UI 承载的 A2UI 面，**内联在对话消息里**
    // （`local_chat_view.dart` 的 `A2uiSurfacesBlock`）⇒ ⇒ 一个页面。
    // ⇒ ⇒ 能力**零损失**：面板能给的只有 `tasks`／`agents` 两个视图，而大脑
    // 在 AG-UI 路里对**同样两个视图**用**同一套** `a2ui::render_view` 产出
    // （`encephalon/src/api/shadow/agui.rs`），且**关键词兜底**同样生效
    // （「我的任务」⇒ tasks）⇒ ⇒ 用户在**对话框**里说一句就出面
    // ⇒ ⇒ 而且**这一条还记会话**（面板那条不记）。

    // ⚠️ **这一页**永远是对话页** ⇒ 标题/图标不跟着任何形态变
    //（A2UI 的面**内联在消息里** ⇒ 它没有自己的页头 ⇒ 更不必借整页的标题说事）。
    String getModeTitle() => l10n.appTitle;

    IconData getModeIcon() => Icons.chat_bubble_outline;

    return Scaffold(
      backgroundColor: Colors.transparent,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: Row(
          children: [
            Icon(getModeIcon(), color: AppColors.primary),
            const SizedBox(width: 8),
            Text(getModeTitle()),
          ],
        ),
        actions: [
          // ⚠️ 2026-12-13：AppBar 里原先有**两枚脸**（一枚静态展示 ＋ 一枚
          // 电话图标）⇒ ⇒ 用户看到的却是「打电话」⇒ ⇒ 而这一枚钮真正做的
          // 事是**陪伴模式**⇒ ⇒ 现在**只剩一枚脸**（陪伴模式入口那一枚）
          // ⇒ ⇒ 静态那枚撤掉 ⇒ ⇒ **两枚脸并排**的重复感没有了。
          // ⇒ ⇒ 而「2026-11-24 留给后期的小虚拟形象」那一格**兑现了**：
          // ⇒ ⇒ 虚拟形象＝影子的脸 ＋ 真动作（进／出陪伴模式）。
          // ⚠️ 这里**曾经**是 `chatState.isInitialized || chatState.isLitertReady`.
          // 那两个字段说的都是**本地** LiteRT 引擎 ⇒ 在移动端**恒为假**
          // ⇒ AppBar 右侧三个入口（继续在桌面 / 语音 / 设置）**永远不可见**，
          // 「设置」页从此进不去。
          //
          // 现在判据是 `canChat`（恒真 —— 本地引擎下线后没有前置条件了），
          // 「继续在桌面」额外要求**已经有会话**（sessionId 在首条消息后才有）。
          //
          // ⚠️ **2026-12-28：这一格的历史入口撤掉了** —— 「会话列表」
          // 那个概念整个退役（规格 §4.1）⇒ ⇒ 聊天页**不再有**挑一条
          // 对话的入口 ⇒ ⇒ 往上翻即是历史（时间线）。
          if (chatState.sessionId != null)
            IconButton(
              icon: const Icon(Icons.swap_horiz),
              onPressed: () {
                final sessionId = chatState.sessionId;
                if (sessionId != null) {
                  showContinueOnDesktopDialog(context, sessionId);
                }
              },
              tooltip: l10n.continueDesktopTitle,
            ),
          // ⚠️ **陪伴模式入口** —— 头像图标（2026-12-13 用户逐字）⇒ ⇒
          // 这一枚**就是**陪伴模式的标识 ⇒ ⇒ 位置不动（右上角最右）。
          // ⚠️ **多选态**（§5.6）—— 勾选消息 ⇒ ⇒「复制为聊天记录 JSON」。
          if (_selectionMode) ...[
            TextButton(
              onPressed: _selectedMessageIds.isEmpty
                  ? null
                  : _copySelectionJson,
              child: Text(
                l10n.chatTimelineSelectionCount(
                  _selectedMessageIds.length,
                ),
              ),
            ),
            TextButton(
              onPressed: _copySelectionJson,
              child: Text(l10n.chatTimelineCopySelectionJson),
            ),
            TextButton(
              onPressed: () => setState(() {
                _selectionMode = false;
                _selectedMessageIds.clear();
              }),
              child: Text(l10n.chatTimelineExitSelection),
            ),
          ] else
            IconButton(
              icon: const Icon(Icons.checklist),
              onPressed: () => setState(() => _selectionMode = true),
              tooltip: l10n.chatTimelineSelectionMode,
            ),
          const CompanionModeEntry(),
          // ⚠️ **这里**曾经**有一个 `widgets` 常驻按钮**（开/关那块 A2UI 面板）
          // ⇒ ⇒ 2026-11-18 摘掉了（理由见上面那段注释）⇒ ⇒ 现在**只有**
          // 「在对话里说一句话 ⇒ 那一句话下面长出界面」这一种形态
          // ⇒ ⇒ AppBar 上**不再有第二个界面**的入口。
          //
          // ⚠️ **2026-11-24 齿轮也摘掉了**（用户逐字：「对话页的齿轮删除吧
          // 这里后期可能会加一个小的虚拟形象」）⇒ ⇒ 那一格**留给后期的小
          // 虚拟形象**。
          // ⇒ ⇒ **2026-12-13 兑现了**：那个「小虚拟形象」＝影子的脸 ＋
          // ⇒ ⇒ 陪伴模式的真动作（右上角那一枚头像）。
          // ⇒ ⇒ 摘它**不丢能力**：设置内容早就在「能力」→「系统」那一档
          // （同一份实现嵌进去）；「清当前会话」那一格**搬去了那里**（带真
          // 动作）⇒ ⇒ ⇒ 通形：**摘一个入口之前先问「谁还在用它」** ⇒ ⇒
          // 唯一消费者被摘 ⇒ ⇒ 那一格要么搬走、要么变成孤儿。
        ],
      ),
      // 折叠屏展开后屏宽 ≈ 700dp：内容限宽居中，不拉满整屏
      //（列表、输入条、形态切换器一起收进 kContentMaxWidth）。
      //
      // 聊天背景图：设置里选的图铺在整页内容底下（Stack 最底层），
      // 上面罩一层主题底色的半透明遮罩 —— 图片看得见，文字也可读。
      // 图片文件不在了（清缓存 / 换机）→ errorBuilder 退回空，
      // 「图没了」自然落回默认渐变，不许把聊天页画崩。
      body: Stack(
        children: [
          // ⚠️ **视频背景优先** —— 两个槽位互斥（换图时清视频）⇒ ⇒
          // 这里再判一次只是兜底（老配置里可能两个都有）。
          if (bgVideoPath != null) ...[
            Positioned.fill(
              child: ChatVideoBackground(path: bgVideoPath),
            ),
            Positioned.fill(
              child: ColoredBox(
                color:
                    (isDark
                            ? AppColors.darkBackground
                            : AppColors.lightBackground)
                        .withValues(alpha: 0.72),
              ),
            ),
          ] else if (bgPath != null) ...[
            Positioned.fill(
              child: Image.file(
                File(bgPath),
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => const SizedBox.shrink(),
              ),
            ),
            Positioned.fill(
              child: ColoredBox(
                color:
                    (isDark
                            ? AppColors.darkBackground
                            : AppColors.lightBackground)
                        .withValues(alpha: 0.72),
              ),
            ),
          ],
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: kContentMaxWidth),
              child: Column(
                children: [
                  // 对话形态（对话 / 语音 / 直播 / 客服）是对话的方式，不是并列 tab
                  const ConversationModeSwitcher(),
                  // ⚠️ **「大脑启动中」横幅**（2026-11-20 用户逐字：「大脑启动前
                  // 需要有一个 loading 不然用户发了消息就会报错」）—— 嵌入式
                  // 大脑冷启动要十几秒（抽资源 ＋ 加载 .so），这段窗口里发消息
                  // 是允许的（就绪门会**等**它起来），但用户**看不见**「在等什么」
                  // ⇒ ⇒ 一条细横幅把等待说出来 ⇒ ⇒ 用户知道慢有慢的道理。
                  // 大脑就绪（或启动失败／被手动停）⇒ 横幅消失。
                  if (brainState.status == EncephalonMobileStatus.starting)
                    _BrainStartingBanner(l10n: l10n, isDark: isDark),
                  // ⚠️ **「引擎没注册上」横幅**（2026-12-06「大脑就绪」分级
                  // 那一刀）—— 大脑起来了（界面说就绪）⇒ ⇒ 但远端引擎没进
                  // neuron 的派发表 ⇒ ⇒ 第一条消息会得到「no engine
                  // registered for model 'xxx'」⇒ ⇒ 界面提前把真话说出来。
                  // ⇒ ⇒ 而「还没注册」（unknown）与「注册上了」（applied）
                  // **一律不出声** —— 预期内的等待不许变成噪音。
                  if (shouldReportRoutingFailure(brainState))
                    _BrainRoutingFailedBanner(
                      l10n: l10n,
                      isDark: isDark,
                      error: brainState.routing.error,
                    ),
                  // ⚠️ **这里**曾经**长着 A2UI 的独立面板**（封顶屏高 42%）
                  // ⇒ ⇒ 2026-11-18 摘掉了 ⇒ ⇒ **A2UI 的面不再有「面板」这一形态**
                  // ⇒ ⇒ 它只以「**内联在对话消息里**」的样子出现
                  // ⇒ ⇒ ⇒ **这一页从头到尾只有一个页面**。
                  Expanded(
                    child: LocalChatView(
                      chatState: chatState,
                      l10n: l10n,
                      isDark: isDark,
                      scrollController: _scrollController,
                      promptController: _promptController,
                      onSendMessage: _sendMessage,
                      onSpeak: () =>
                          ref.read(chatProvider.notifier).speakLastResponse(),
                      onPickImage: () =>
                          ref.read(chatProvider.notifier).pickImage(),
                      onCaptureImage: () => _openInAppCamera(InAppCameraMode.photo),
                      onPickFile: () =>
                          ref.read(chatProvider.notifier).pickFile(),
                      onStartAudioRecording: () =>
                          ref.read(chatProvider.notifier).startAudioRecording(),
                      onFinishRecording: _finishRecording,
                      onCaptureVideo: () => _openInAppCamera(InAppCameraMode.video),
                      // ⚠️ **时间线那一段**（更早的消息 ＋ 三态 ＋ 引用栏）。
                      timeline: _timeline,
                      onRetryHistory: _loadFirstPageForCurrentSession,
                      recallCitation: _citation,
                      citationPending: _citationPending,
                      onLocateCitation: _locateCitation,
                      isCitationLoaded: _isCitationLoaded,
                      selectionMode: _selectionMode,
                      selectedMessageIds: _selectedMessageIds,
                      onToggleSelection: _toggleSelection,
                      highlightedMessageId: _highlightedMessageId,
                      timelineRowKeys: _timelineRowKeys,
                    ),
                  ),
                ],
              ),
            ),
          ),
          // ⚠️ **相机叠加层** —— 叠在聊天页**自己身上**（不跳页 ⇒ ⇒ 聊天页
          // 不重建 ⇒ ⇒ 输入框里打的字不丢 ⇒ ⇒ 拍完附件**原地**出现）。
          // ⚠️ 2026-12-17：这一层**改挂根 Overlay**（占满整屏 ⇒ ⇒ 头上没有
          // 白边；聊天页仍在底下活着 ⇒ ⇒ 一体化不破）⇒ ⇒ 在这里它**什么都不画**。
          // ⚠️ **「跳到最新」**（§5.4）—— 不在底部时右下角浮一枚。
          if (!_atBottom)
            Positioned(
              right: 16,
              bottom: 88,
              child: FloatingActionButton.small(
                onPressed: _scrollToBottom,
                tooltip: l10n.chatTimelineJumpToLatest,
                child: const Icon(Icons.arrow_downward),
              ),
            ),
          if (_cameraMode != null)
            InAppCameraOverlay(
              mode: _cameraMode!,
              driverFactory: widget.cameraDriverFactory,
              onCaptured: _onCameraCaptured,
              onCancel: _onCameraCancel,
            ),
        ],
      ),
    );
  }

  /// **内建相机** ⇒ ⇒ 不再走系统相机。
  ///
  /// ⚠️ 为什么改：系统相机那条路是 **intent 回合** ⇒ ⇒ 回合一断，照片就
  /// **静默丢了**（真机实测 MIX 4 / MIUI：OneShotCamera 一被拉起就崩 ——
  /// 「FATAL EXCEPTION: JpegEncoderThread」⇒ ⇒
  /// 「Force finishing activity com.android.camera/.OneShotCamera」）
  /// ⇒ ⇒ 用户只看到「按了没反应」，候选里什么都没有。
  /// ⇒ ⇒ 自己拍 ⇒ ⇒ 拍完直接进附件。
  Future<void> _openInAppCamera(InAppCameraMode mode) async {
    // ⚠️ **相机独占**（真机读数：`Open count: 1 (Max allowed: 1)` ⇒ ⇒
    // 同一台机**一次只允许一颗**相机开着）⇒ ⇒ 先把「视频对话」那一档
    // **真的关掉**（相机还回去）⇒ ⇒ 否则内建相机会把采集器那一档**顶掉**
    // （平台层直接把前一颗关掉）⇒ ⇒ **视频对话静默死掉**（界面还写着
    // 「摄像头就绪」⇒ ⇒ 大脑那一头一帧也收不到）⇒ ⇒ **失败长得像成功**。
    await ref
        .read(conversationModeProvider.notifier)
        .closeVideoConversation();
    if (!mounted) return;
    // ⚠️ **不再跳页** —— 相机是**叠在聊天页自己身上的一层**（一体化）。
    setState(() => _cameraMode = mode);
  }

  /// 拍到了 ⇒ ⇒ **原地**进附件（候选行真的多一条）＋ 这一层收摊。
  Future<void> _onCameraCaptured(InAppCameraCapture capture) async {
    await ref
        .read(chatProvider.notifier)
        .attachCapturedFile(capture.path, isVideo: capture.isVideo);
    if (!mounted) return;
    // ⚠️ 成功失败都**要收摊** —— 不许让相机一直盖在聊天页上。
    // 失败的话 provider 已经说了真话（errorMessage）。
    setState(() => _cameraMode = null);
  }

  /// 用户关掉了相机 ⇒ ⇒ **不带任何东西**（不许挂半截附件）。
  void _onCameraCancel() {
    if (!mounted) return;
    setState(() => _cameraMode = null);
  }

  void _sendMessage() {
    final prompt = _promptController.text.trim();
    final chatState = ref.read(chatProvider);
    final hasAttachments = chatState.attachments.isNotEmpty;

    // 如果没有文字也没有附件，直接返回
    if (prompt.isEmpty && !hasAttachments) return;

    _promptController.clear();

    if (hasAttachments) {
      // 大脑链路**只处理纯文本** ⇒ 带附件会明确报错（错误横幅说清楚原因）。
      // 以前这里是「静默清掉附件、只发文字」—— 用户以为图发出去了，
      // 其实那张图根本没进对话。
      ref
          .read(chatProvider.notifier)
          .generateResponseWithAttachments(prompt, chatState.attachments);
      return;
    }

    if (prompt.isNotEmpty) {
      ref.read(chatProvider.notifier).generateResponse(prompt);
      // ⚠️ **同时问一次**（§5.1）—— 同一个输入框、**不开新面板**、
      // **不加模式切换** ⇒ ⇒ 发普通消息与发问走的是同一条路。
      unawaited(_askRecall(prompt));
    }
  }

  /// **松手** ⇒ 结束这次录音。
  ///
  /// ⚠️ [cancel] 为真 ⇒ 用户按住时**滑到了两侧** ⇒ ⇒ 那是**放弃** ⇒ ⇒
  /// 不转写、不发送、但**必须把录音器关掉**（否则麦克风一直占着 ⇒ ⇒ 下
  /// 一段录不进去、用户也听不到自己说话）。
  ///
  /// ⚠️ 正常松手 ⇒ ⇒ 录到的 PCM **不当附件**挂上去 —— 大脑链路只收纯
  /// 文本，挂上去只会白报一条「附件不可用」横幅 ⇒ ⇒ 改走**一次性转写**：
  /// 大脑 `voice/transcribe` ⇒ ⇒ **模型由能力页那张「语音识别」档决定**。
  ///
  /// ⚠️ **这里没有「实时流」**：原来那条 WS 音频腿（`/api/sessions/{id}/audio`）
  /// **大脑侧压根没有这条路由** ⇒ ⇒ 以前推过去的音频块是**死流量**。
  Future<void> _finishRecording(bool cancel) async {
    if (cancel) {
      await ref.read(chatProvider.notifier).cancelAudioRecording();
      return;
    }
    final input = await ref
        .read(chatProvider.notifier)
        .stopAudioRecording(keepAttachment: false);
    if (input == null) {
      // ⚠️ **失败要说真话** —— 「没录到音频」**不许静默返回**（那等于让
      // 用户以为「说完了话、什么都没发生」）⇒ ⇒ 报出去 ⇒ ⇒ 全局横幅看得见。
      AsrEngine.reportFailure('没录到声音（录音机没交出音频）');
      return;
    }
    final result = await ref.read(asrEngineProvider).transcribe(
          input.data,
          lobe: ref.read(chatProvider).activeConversationAgent,
        );
    if (!result.ok) return;
    final text = result.text ?? '';
    if (text.isNotEmpty) {
      ref.read(chatProvider.notifier).generateResponse(text);
    }
  }


  /// ── 时间线（正本读口那一段）────────────────────────────────────

  /// **滚动** ⇒ ⇒ 顶部触发更早一页 ＋ 记「在不在底部」（§5.4）。
  void _onScroll() {
    if (!_scrollController.hasClients) return;
    final position = _scrollController.position;
    final atBottom = position.pixels >= position.maxScrollExtent - 40;
    if (atBottom != _atBottom && mounted) {
      setState(() => _atBottom = atBottom);
    }
    // ⚠️ **距顶 ≤ 200px ⇒ 取更早一页**（§5.4）—— in-flight 锁在 _loadOlder。
    if (position.pixels <= 200) {
      unawaited(_loadOlder());
    }
  }

  /// **第一页** —— 会话 id 一出现就跑一次（入口即历史，§1.2）。
  Future<void> _loadFirstPage(String sessionId) async {
    try {
      final page = await loadHistoryPage(
        ref.read(encephalonClientProvider),
        sessionId,
      );
      if (!mounted) return;
      setState(() {
        _timeline = appendHistoryPage(
          initialTimelineView(),
          page,
          mode: 'newer',
        );
      });
    } catch (e) {
      // ⚠️ **失败要说真话** —— 顶部那条可重试的失败条（不是红框弹窗）。
      if (!mounted) return;
      setState(() {
        _timeline = TimelineView(
          state: TimelineState.error,
          error: _errorText(e),
        );
      });
    }
  }

  /// 「重试」—— 重新拉第一页。
  Future<void> _loadFirstPageForCurrentSession() async {
    final sessionId = _timelineSessionId;
    if (sessionId == null || sessionId.isEmpty) return;
    await _loadFirstPage(sessionId);
  }

  /// **往上翻一页**（§5.4）—— **同一时刻只允许一个在途请求**。
  Future<void> _loadOlder() async {
    if (_loadingOlder) return;
    if (_timeline.atTop) return;
    final cursor = _timeline.olderCursor;
    final sessionId = _timelineSessionId;
    if (cursor == null || cursor.isEmpty) return;
    if (sessionId == null || sessionId.isEmpty) return;
    _loadingOlder = true;
    setState(() {
      _timeline = _timeline.copyWith(loadingOlder: true);
    });
    try {
      final page = await loadHistoryPage(
        ref.read(encephalonClientProvider),
        sessionId,
        before: cursor,
      );
      if (!mounted) return;
      setState(() {
        // ⚠️ 更早的**插在前面**（§5.4）—— 顺序仍是服务端给的「从旧到新」。
        _timeline = appendHistoryPage(_timeline, page, mode: 'older');
        _loadingOlder = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _timeline = _timeline.copyWith(
          loadingOlder: false,
          error: _errorText(e),
        );
        _loadingOlder = false;
      });
    }
  }

  /// **问句检索**（§5.1）—— 发普通消息的**同时**问一次（同一个输入框）。
  Future<void> _askRecall(String question) async {
    final sessionId = await _awaitSessionId();
    if (sessionId == null || !mounted) return;
    setState(() => _citationPending = true);
    try {
      final response = await askRecall(
        ref.read(encephalonClientProvider),
        sessionId,
        question,
      );
      if (!mounted) return;
      setState(() {
        _citation = RecallCitation(
          question: question,
          outcome: response.outcome,
          hits: response.hits,
          degradedSources: response.degradedSources,
        );
        _citationAt = DateTime.now();
        _citationPending = false;
      });
    } on RecallUnavailableError catch (e) {
      // ⚠️ **未就绪**（404／未实现／形状不认识）⇒ ⇒ 诚实的降级状态，
      // **不假装能答**、**不显示空引用**（§5.5）。
      if (!mounted) return;
      setState(() {
        _citation = RecallCitation(
          question: question,
          outcome: '',
          unavailableReason: e.reason,
        );
        _citationAt = DateTime.now();
        _citationPending = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _citation = RecallCitation(
          question: question,
          outcome: '',
          unavailableReason: RecallUnavailableReason.failed,
        );
        _citationAt = DateTime.now();
        _citationPending = false;
      });
    }
  }

  /// 等会话 id 出现（**最多 3 秒**）—— 首条消息时它才刚建起来。
  ///
  /// ⚠️ **轮询用自己握着的 Timer**（不是 ~Future.delayed~）—— 后者**取消不掉**
  /// ⇒ ⇒ 页面收掉之后它还挂在测试框架上 ⇒ ⇒ 判据级红在「Timer is still
  /// pending」⇒ ⇒ 那一格与被测的东西无关 ⇒ ⇒ dispose 时撤掉（见上面）。
  Future<String?> _awaitSessionId() async {
    for (var i = 0; i < 30; i++) {
      if (!mounted) return null;
      final sessionId = ref.read(chatProvider).sessionId;
      if (sessionId != null && sessionId.isNotEmpty) return sessionId;
      final gate = Completer<void>();
      _sessionIdTimer = Timer(const Duration(milliseconds: 100), () {
        if (!gate.isCompleted) gate.complete();
      });
      await gate.future;
    }
    return null;
  }

  /// 点引用 ⇒ 定位到时间线上那一条（§5.2）。
  void _locateCitation(RecallHit hit) {
    final index = locateByMessageId(_timeline.messages, hit.messageId);
    if (index == null) {
      // ⚠️ 落不到 ⇒ ⇒ **自动触发一次向上加载**（§5.2）⇒ ⇒ 引用栏那一格
      // 同时诚实地说「这条还没加载到，先往上翻」。
      unawaited(_loadOlder());
      return;
    }
    final key = _timelineRowKeys[hit.messageId];
    final target = key?.currentContext;
    if (target != null) {
      Scrollable.ensureVisible(
        target,
        duration: const Duration(milliseconds: 300),
        alignment: 0.5,
      );
    }
    setState(() => _highlightedMessageId = hit.messageId);
    // ⚠️ 同样用**自己握着的 Timer**（理由见 _awaitSessionId 上面那段）。
    _highlightTimer?.cancel();
    _highlightTimer = Timer(const Duration(seconds: 2), () {
      if (!mounted) return;
      setState(() {
        if (_highlightedMessageId == hit.messageId) {
          _highlightedMessageId = null;
        }
      });
    });
  }

  /// 某条引用**在不在已加载的窗口里**（落不到 ⇒ 诚实地说）。
  bool _isCitationLoaded(String messageId) {
    return locateByMessageId(_timeline.messages, messageId) != null;
  }

  /// 切勾选（多选态）。
  void _toggleSelection(String messageId) {
    setState(() {
      if (!_selectedMessageIds.remove(messageId)) {
        _selectedMessageIds.add(messageId);
      }
    });
  }

  /// **复制为聊天记录 JSON**（§5.6）—— 剪贴板里是**一份结构化 JSON**。
  Future<void> _copySelectionJson() async {
    final chatState = ref.read(chatProvider);
    final selected = <ExportableMessage>[];
    // ① 更早的那一段（**正本 id**）。
    for (var i = 0; i < _timeline.messages.length; i++) {
      final m = _timeline.messages[i];
      if (!_selectedMessageIds.contains(m.id)) continue;
      selected.add(
        ExportableMessage(
          canonical: m,
          artifactIds: m.artifactIds ?? const <String>[],
          stableIndex: i,
        ),
      );
    }
    // ② 活消息（**客户端视图 id** ——【等接口】正本 id 还没透出来）。
    for (var i = 0; i < chatState.messages.length; i++) {
      final msg = chatState.messages[i];
      final id = localViewMessageId(i);
      if (!_selectedMessageIds.contains(id)) continue;
      selected.add(
        ExportableMessage(
          canonical: CanonicalMessage(
            id: id,
            sessionId: chatState.sessionId ?? '',
            role: _roleWire(msg.role),
            content: msg.content,
            createdAt: msg.createdAt?.toUtc().toIso8601String() ?? '',
            artifactIds: msg.artifactIds.isEmpty ? null : msg.artifactIds,
          ),
          artifactIds: msg.artifactIds,
          stableIndex: _timeline.messages.length + i,
        ),
      );
    }
    // ⚠️ **cited_by 只写确实发生过的检索事实** ⇒ ⇒ 没发生过 ⇒ 空数组。
    final citedBy = <CitedByFact>[];
    for (final m in selected) {
      final facts = _citationFactsFor(m.id);
      if (facts.isEmpty) continue;
      citedBy.add(CitedByFact(messageId: m.id, facts: facts));
    }
    final exported = buildChatSelectionExport(
      selected: selected,
      allCount: _timeline.messages.length + chatState.messages.length,
      sessionId: chatState.sessionId,
      agent: chatState.activeConversationAgent,
      citedBy: citedBy,
      copiedAt: DateTime.now(),
    );
    await Clipboard.setData(
      ClipboardData(text: chatSelectionExportToJson(exported)),
    );
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          AppLocalizations.of(context)!.chatTimelineCopySelectionJson,
        ),
      ),
    );
  }

  /// **确实发生过的**检索事实（没发生过 ⇒ 空数组，**不编**）。
  List<RecallCitationFact> _citationFactsFor(String messageId) {
    final citation = _citation;
    if (citation == null || citation.isUnavailable) {
      return const <RecallCitationFact>[];
    }
    final hit = citation.hits.where((h) => h.messageId == messageId);
    if (hit.isEmpty) return const <RecallCitationFact>[];
    final at = (_citationAt ?? DateTime.now()).toUtc().toIso8601String();
    return <RecallCitationFact>[
      RecallCitationFact(
        question: citation.question,
        outcome: citation.outcome,
        at: at,
      ),
    ];
  }

  /// 角色 → 正本那三个拼法。
  String _roleWire(ChatRole role) {
    switch (role) {
      case ChatRole.user:
        return kRoleUser;
      case ChatRole.assistant:
        return kRoleAssistant;
      case ChatRole.system:
        return kRoleSystem;
    }
  }

  /// 失败的原话（诚实）—— 大脑的错就报大脑那句。
  String _errorText(Object e) {
    if (e is EncephalonException) return e.message;
    return '$e';
  }
}

/// 「引擎没注册上」横幅 —— **失败才出声**（2026-12-06）。
///
/// ⚠️ **为什么这一条不算「多余提示」**：大脑起来了（界面说就绪）⇒ ⇒ 但
/// 远端引擎没进 neuron 的派发表 ⇒ ⇒ 用户发第一条消息会得到
/// 「no engine registered for model 'xxx'」⇒ ⇒ 界面提前把真话说出来。
/// ⇒ ⇒ 而「还没注册」与「注册上了」**一律不出声**（用户偏好：预期内的
/// 交互不许加提示 —— 失败才出声）。
class _BrainRoutingFailedBanner extends StatelessWidget {
  const _BrainRoutingFailedBanner({
    required this.l10n,
    required this.isDark,
    required this.error,
  });

  final AppLocalizations l10n;
  final bool isDark;

  /// 失败的原话（可空 —— 拿不到原话时也要说「没注册上」这件事本身）。
  final String? error;

  @override
  Widget build(BuildContext context) {
    final fg = isDark ? const Color(0xFFEF9A9A) : const Color(0xFFB71C1C);
    final bg = isDark ? const Color(0xFF3A2222) : const Color(0xFFFFEBEE);
    final reason = error;
    return Container(
      width: double.infinity,
      color: bg,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Row(
        children: [
          Icon(Icons.error_outline, size: 16, color: fg),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              reason == null || reason.isEmpty
                  ? l10n.chatBrainRoutingFailed
                  : l10n.chatBrainRoutingFailedWithReason(reason),
              style: TextStyle(color: fg, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}

/// 「大脑启动中」细横幅 —— 只在 `status == starting` 时挂在对话流上方。
///
/// ⚠️ 为什么**不禁用输入**：发送是被允许的（就绪门会等大脑起来再发）
/// ⇒ ⇒ 禁用反而把「现在打字、大脑好了正好发出去」这条顺路堵死。
/// 横幅只负责把「为什么回复慢」说出来。
class _BrainStartingBanner extends StatelessWidget {
  const _BrainStartingBanner({required this.l10n, required this.isDark});

  final AppLocalizations l10n;
  final bool isDark;

  @override
  Widget build(BuildContext context) {
    final fg = isDark ? const Color(0xFFFFD54F) : const Color(0xFF8A6D00);
    final bg = isDark ? const Color(0xFF3A3320) : const Color(0xFFFFF3CD);
    return Container(
      width: double.infinity,
      color: bg,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Row(
        children: [
          SizedBox(
            width: 14,
            height: 14,
            child: CircularProgressIndicator(strokeWidth: 2, color: fg),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              l10n.chatBrainStarting,
              style: TextStyle(color: fg, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}
