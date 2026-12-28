import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shadcn_ui/shadcn_ui.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../chat_turn_control.dart';
import '../../providers/chat_provider.dart';
import '../../providers/render_tier.dart';
import '../../router/app_router.dart';
import '../../utils/conversation_title.dart';
import '../../utils/chat_quote.dart';
import '../../providers/conversation_mode_provider.dart';
import '../../utils/chat_state_l10n.dart';
import '../../utils/failure_kind.dart';
import '../../services/encephalon/encephalon_client.dart';
import '../../utils/chat_debug_json.dart';
import '../../utils/chat_timeline.dart';
import 'chat_timeline_view.dart';
import '../../theme/app_colors.dart';
import '../../multimodal/multimodal.dart';
import '../../widgets/chat_bubble.dart';
import 'a2ui_inline_block.dart';
import '../../services/openui/openui_program.dart';
import '../../services/openui/openui_surface.dart';
import 'artifact_image.dart';
import 'message_bubbles.dart';
import 'tool_call_card.dart';
import 'unified_input_bar.dart';
import 'long_conversation_bar.dart';
import 'camera_preview.dart';
import 'message_action_sheet.dart';
import 'image_action_sheet.dart';
import 'media_preview.dart';
import '../models/lobe_labels.dart';

/// 失败横幅那一格 —— **族**（如果有）＋ **原文**。
///
/// ⚠️ **没有族 ⇒ ⇒ 只有原文**（老句子一字不改 ⇒ ⇒ 零破坏面）⇒ ⇒
///   「没有机器码」与「不认识那一族」是**两件事**。
/// ⚠️ 大脑那枚**数字码** ⇒ ⇒ 「没配」「没有」「不成立」「重了」「坏了」
///   在这一格**分得开**（2026-12-03）。
/// ⚠️ **「没有模型可跑」那一族**（`failureMeansNoModel` ⇒ 认字面，不是码）
///   ⇒ ⇒ 原文下面**多一行「去下载模型」**——
///   此前那一格只有一句 404 原话 ⇒ 用户不知道「去哪儿把模型弄来」
///   ⇒ ⇒ **失败长得像死胡同**（2026-12-03 用户逐字：没有模型时不是
///   跳转模型设置页面）。
class ChatErrorText extends StatelessWidget {
  final ChatState chatState;
  final AppLocalizations l10n;

  const ChatErrorText({
    super.key,
    required this.chatState,
    required this.l10n,
  });

  @override
  Widget build(BuildContext context) {
    final original =
        chatState.displayErrorMessage(l10n) ?? chatState.errorMessage ?? '';
    final lines = failureLines(
      l10n,
      encephalonFailureKind(chatState.errorCode),
      original,
    );
    final style = TextStyle(color: AppColors.error, fontSize: 12);
    // ⚠️ **原话里认不出「没有模型」就一个字不加**（零破坏面）。
    final noModel = failureMeansNoModel(original) ||
        failureMeansNoModel(chatState.errorMessageArg ?? '');
    if (lines.length == 1 && !noModel) {
      return Text(lines.first, style: style);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        // ⚠️ 单行（没有族）＋引导行 ⇒ 只画原文一遍（first 与 last 同串）。
        Text(lines.first, style: style),
        if (lines.length > 1) ...[
          const SizedBox(height: 2),
          Text(lines.last, style: style),
        ],
        if (noModel) ...[
          const SizedBox(height: 4),
          // ⚠️ **跳模型设置页** —— 与 A2UI 那一格的「去设置」
          // （`a2ui_inline_block.dart` 的 `openModelSettings`）同一条路：
          // `context.push(AppRoutes.models)` ⇒ ⇒ 「去哪儿修」只有一个答案。
          TextButton.icon(
            onPressed: () => context.push(AppRoutes.models),
            icon: const Icon(Icons.download, size: 16),
            label: Text(
              l10n.chatNoModelGoDownload,
              style: const TextStyle(fontSize: 12),
            ),
            style: TextButton.styleFrom(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              minimumSize: Size.zero,
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              visualDensity: VisualDensity.compact,
              foregroundColor: AppColors.error,
            ),
          ),
        ],
      ],
    );
  }
}

/// Local chat view for on-device inference
class LocalChatView extends ConsumerStatefulWidget {
  final ChatState chatState;
  final AppLocalizations l10n;
  final bool isDark;
  final ScrollController scrollController;
  final TextEditingController promptController;
  final VoidCallback onSendMessage;
  final VoidCallback onSpeak;
  final VoidCallback onPickImage;
  final VoidCallback onCaptureImage;
  final VoidCallback onPickFile;
  final VoidCallback onStartAudioRecording;

  /// 松手 ⇒ 结束录音。[cancel] 为真表示**放弃**（按住时滑到两侧松手）。
  final Future<void> Function(bool cancel) onFinishRecording;

  /// 相机钮**长按** ⇒ 拍视频（轻触是拍照片）。
  final VoidCallback onCaptureVideo;

  /// **时间线**（正本读口那一段：更早的消息 ＋ 三态）—— 可空。
  final TimelineView? timeline;

  /// 「重试」—— 读口失败时顶部那条**可点**的失败条（不是红框弹窗）。
  final VoidCallback? onRetryHistory;

  /// 问句检索那一栏（可空 ⇒ ⇒ 不画）。
  final RecallCitation? recallCitation;

  /// **正在检索**（那一档还没回来）。
  final bool citationPending;

  /// 点一条引用 ⇒ 定位到时间线上那一条。
  final void Function(RecallHit hit)? onLocateCitation;

  /// 某条引用**在不在已加载的窗口里**（落不到 ⇒ 诚实地说「还没加载到」）。
  final bool Function(String messageId)? isCitationLoaded;

  /// 多选态开着吗。
  final bool selectionMode;

  /// 多选态里被勾选的那些 id。
  final Set<String> selectedMessageIds;

  /// 切勾选（多选态）。
  final void Function(String messageId)? onToggleSelection;

  /// 定位高亮的那一条（点引用之后亮一下）。
  final String? highlightedMessageId;

  /// 更早消息那一段的行 key（定位用 —— Scrollable.ensureVisible 要它）。
  final Map<String, GlobalKey> timelineRowKeys;

  const LocalChatView({
    super.key,
    required this.chatState,
    required this.l10n,
    required this.isDark,
    required this.scrollController,
    required this.promptController,
    required this.onSendMessage,
    required this.onSpeak,
    required this.onPickImage,
    required this.onCaptureImage,
    required this.onPickFile,
    required this.onStartAudioRecording,
    required this.onFinishRecording,
    required this.onCaptureVideo,
    this.timeline,
    this.onRetryHistory,
    this.recallCitation,
    this.citationPending = false,
    this.onLocateCitation,
    this.isCitationLoaded,
    this.selectionMode = false,
    this.selectedMessageIds = const <String>{},
    this.onToggleSelection,
    this.highlightedMessageId,
    this.timelineRowKeys = const <String, GlobalKey>{},
  });

  @override
  ConsumerState<LocalChatView> createState() => _LocalChatViewState();
}

class _LocalChatViewState extends ConsumerState<LocalChatView> {
  /// **每条消息第一次被画出来时定下的那一档**（键＝消息下标）。
  ///
  /// ⚠️ **为什么记在视图这一层**：消息模型**零改动**（不许给消息加「当时
  /// 那一档」那个字段）⇒ ⇒ 「它当时按哪一档画的」只能记在**渲染这一侧**。
  /// ⚠️ 连**正文**一起记 ⇒ ⇒ 同一个下标换了内容（切会话／重生成）⇒ ⇒
  /// 那一格**重记**（不拿旧档套新消息）。
  final Map<int, ({String content, RenderTier tier})> _messageTiers = {};

  /// 这一条消息按哪一档渲染 —— **第一次看见时**定下，之后不变。
  ///
  /// ⚠️ **切档只影响后续消息** ⇒ ⇒ 已经在列表里的那些**不改观感**
  /// （切到 `text` 不会让历史程序消息变回源码）。
  RenderTier _tierOfMessage(int index, String content, RenderTier current) {
    final cached = _messageTiers[index];
    if (cached != null && cached.content == content) return cached.tier;
    _messageTiers[index] = (content: content, tier: current);
    return current;
  }
  /// 当前聊天那行字：**标题 · 叶区名**。
  ///
  /// ⚠️ 标题 = **第一条用户发言**（`deriveConversationTitle`）⇒ ⇒
  /// 它就是**屏幕上**这段聊天的话题 ⇒ ⇒ 规则只有一份
  /// （`lib/utils/conversation_title.dart`）。
  ///
  /// ⚠️ **没有标题就不显示这一行**（2026-12-28）—— 以前这里拿「新会话」
  /// 那种假标题占位 ⇒ ⇒ 那是**会话**这个概念的用户面 ⇒ ⇒ 撤掉。
  String? _conversationLabel(ChatState state, AppLocalizations l10n) {
    final title = _firstUserMessage(state.messages);
    final agent = state.activeConversationAgent;
    // 叶区名走**用户语言**（与列表页同一条规矩：`lobeDisplayName`）。
    // ⚠️ 以前这里逐字贴大脑的机器名 ⇒ ⇒ 同一件事在列表页叫「颞叶」、
    // 在对话页顶上叫 `temporal` ⇒ ⇒ 一处两名（2026-11-26 真机复拍逮到）。
    final lobe =
        (agent == null || agent.isEmpty) ? null : lobeDisplayName(l10n, agent);
    // ⚠️ **没有标题就不拿假标题占位**（2026-12-28）—— 以前这里拿「新会话」
    // 占位 ⇒ ⇒ 那是**会话**这个概念的用户面 ⇒ ⇒ 撤掉。
    // ⇒ ⇒ 但**叶区名留着**（那不是会话标题，是「你在跟谁说话」）⇒ ⇒
    // 有叶区名就**只显示叶区名**（不拿假标题撑场面）。
    if (title == null) return lobe;
    if (lobe == null) return title;
    return '$title · $lobe';
  }

  /// 第一条**用户**发言 —— 会话的标题就是它。
  String? _firstUserMessage(List<ChatMessageModel> messages) {
    for (final m in messages) {
      if (m.role != ChatRole.user) continue;
      final title = deriveConversationTitle(m.content);
      if (title != null) return title;
    }
    return null;
  }

  /// HH:mm（24 小时制）—— 与桌面端
  /// `toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })`
  /// 同一条口径。手动拼，不拉 DateFormat（省掉 locale data 初始化）。
  String _formatMessageTime(DateTime t) =>
      '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

  @override
  Widget build(BuildContext context) {
    final chatState = widget.chatState;
    final isDark = widget.isDark;
    final l10n = widget.l10n;
    // ⚠️ **没有标题就不显示那一行**（会话概念退役后的诚实做法）。
    final chatLabel = _conversationLabel(chatState, l10n);
    // ⚠️ **更早的那一段**（正本读口给的）—— 恒为「从旧到新」。
    final olderMessages = widget.timeline?.messages ?? const <CanonicalMessage>[];
    final convState = ref.watch(conversationModeProvider);
    final isConversationMode = convState.mode == ConversationMode.conversation;

    return Column(
      children: [
        // Error banner
        //
        // ⚠️ 长按横幅 ⇒ 毛玻璃菜单（复制原始错误 / 重试上次发送 /
        // 撤销＝关掉横幅）。右侧的关闭按钮照旧 —— 长按是加法，不是替代。
        if (chatState.errorMessage != null)
          GestureDetector(
            onLongPress: () => _showErrorActions(context),
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: (isDark ? AppColors.error : AppColors.errorLight)
                    .withValues(alpha: 0.2),
                border: Border(
                  bottom: BorderSide(
                    color: isDark
                        ? AppColors.darkBorder
                        : AppColors.lightBorder,
                  ),
                ),
              ),
              child: Row(
                children: [
                  Icon(Icons.error_outline, color: AppColors.error, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: ChatErrorText(
                      chatState: chatState,
                      l10n: l10n,
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close, size: 18),
                    // ⚠️ 这里**曾经**是一个**空闭包**（注释写着
                    // "This will be handled by the parent"）——
                    // 但父级从来没处理 ⇒ 横幅**关不掉**，它会一直挂在
                    // 对话页顶上。
                    //
                    // `ChatNotifier.clearError()` 之前是**零调用方**的死方法，
                    // 现在接上了。
                    onPressed: () =>
                        ref.read(chatProvider.notifier).clearError(),
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(),
                    color: AppColors.error,
                  ),
                ],
              ),
            ),
          ),
        // 当前是**哪条会话**。
        //
        // ⚠️ 大脑的会话**没有标题字段** ⇒ 标题是客户端**派生**的 ⇒ ⇒
        // 多会话里唯一的身份线索就是它 ⇒ ⇒ 不显示它 ⇒ 用户根本不知道
        // 自己在哪条会话里 ⇒ ⇒ 「消息落到哪条会话」成了一件**用户猜**的事。
        //
        // ✅ 关键：标题从 ~state.messages~（**屏幕上真正显示的那些消息**）
        // 派生 ⇒ ⇒ 而不是另存一份 ⇒ ⇒ 界面显示的这条，与「下一条消息会
        // 落进去的那条」，**必然是同一条** ⇒ ⇒ 不变量是**结构上**成立的。
        //
        // ⚠️ 切会话失败时这里显示的**仍然是旧那条**（失败就不换）⇒ ⇒
        // 用户看得见自己还在哪儿 ⇒ ⇒ 而输入框同时被禁用（~canChat~）
        // ⇒ ⇒ 在他明确承认之前，不会有消息落进**别的**会话。
        // ⚠️ **两个条件都要成立**（2026-12-28 修回归）：
        //   ① 有会话（~sessionId != null~）⇒ ⇒ 那条**正在聊的**聊天确实存在
        //      （没会话时这一行没有身份可指 ⇒ ⇒ 不画）
        //   ② 有标题（~chatLabel != null~）⇒ ⇒ 没有标题就不拿假标题占位
        //      （以前这里拿「新会话」占位 ⇒ ⇒ 那是**会话**概念的用户面 ⇒ ⇒ 撤掉）
        // ⚠️ 只留 ② ⇒ ⇒ 无会话时这一行会渲染出**第一条用户发言**
        //    （与气泡里那一句同名 ⇒ ⇒ 屏幕上同一句话出现两次 ⇒ ⇒ 长对话
        //    那一族判据「消息流还在」量到两条 ⇒ ⇒ 红）。
        if (chatState.sessionId != null && chatLabel != null)
          Padding(
            key: const ValueKey('active-conversation'),
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: Row(
              children: [
                Icon(
                  Icons.forum_outlined,
                  size: 14,
                  color: isDark
                      ? AppColors.darkTextSecondary
                      : AppColors.lightTextSecondary,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    chatLabel,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12,
                      color: isDark
                          ? AppColors.darkTextSecondary
                          : AppColors.lightTextSecondary,
                    ),
                  ),
                ),
              ],
            ),
          ),
        // Video preview (shown in conversation mode with camera enabled)
        if (isConversationMode && convState.videoState != VideoState.off)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            child: Row(
              children: [
                // Camera preview
                const CameraPreviewWrapper(),
                const SizedBox(width: 12),
                // Video status and controls
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(
                            Icons.videocam,
                            size: 16,
                            color: AppColors.success,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            getVideoStatusText(convState.videoState),
                            style: TextStyle(
                              fontSize: 12,
                              color: isDark
                                  ? AppColors.darkTextSecondary
                                  : AppColors.lightTextSecondary,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      // Video control buttons
                      Row(
                        children: [
                          VideoControlButton(
                            icon: Icons.flip_camera_ios,
                            label: AppLocalizations.of(context)!.cameraFlip,
                            onPressed: () {
                              ref
                                  .read(conversationModeProvider.notifier)
                                  .flipCamera();
                            },
                          ),
                          const SizedBox(width: 8),
                          VideoControlButton(
                            icon: Icons.videocam_off,
                            label: AppLocalizations.of(context)!.cameraClose,
                            onPressed: () {
                              ref
                                  .read(conversationModeProvider.notifier)
                                  .toggleCamera();
                            },
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        // Message list
        Expanded(
          child: chatState.messages.isEmpty && olderMessages.isEmpty
              // 空状态**必须能滚动**。
              //
              // 为什么：键盘弹起后消息区（这个 `Expanded`）在**小屏横屏**
              // 上会被压到 0 高 —— 2026-10-31 真机（RK3566 / Android 11 /
              // 1280x720）实测报「BOTTOM OVERFLOWED BY 102 PIXELS」。
              //
              // 根因：`Center` 给子件的是**松约束**，而原来那个 `Column`
              // 是 `mainAxisSize: max` ⇒ 它取的是 `maxHeight`（= 0）⇒
              // 64(图标) + 16(间距) + 22(文字) = 102px 的内容正好溢出 102px，
              // 图标因此被画到输入栏上面。
              //
              // 修法（Flutter 官方那套「可滚动区里居中」的配方）：
              // `SingleChildScrollView` + `ConstrainedBox(minHeight)` ——
              // 有空间就居中，没空间就**滚动**，**任何情况下都不溢出**。
              ? LayoutBuilder(
                  builder: (context, constraints) => SingleChildScrollView(
                    child: ConstrainedBox(
                      constraints: BoxConstraints(
                        minHeight: constraints.maxHeight,
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(
                            Icons.chat_bubble_outline,
                            size: 64,
                            color: isDark
                                ? AppColors.darkTextSecondary
                                : AppColors.lightTextSecondary,
                          ),
                          const SizedBox(height: 16),
                          // ⚠️ **空态（2026-12-28）** —— 聊天记录那一套的
                          // 空态（规格 §5.3）：一句标题 ＋ 一句提示。
                          Text(
                            l10n.chatTimelineEmptyTitle,
                            style: Theme.of(context).textTheme.titleMedium
                                ?.copyWith(
                                  color: isDark
                                      ? AppColors.darkTextSecondary
                                      : AppColors.lightTextSecondary,
                                ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            l10n.chatTimelineEmptyHint,
                            textAlign: TextAlign.center,
                            style: Theme.of(context).textTheme.bodySmall
                                ?.copyWith(
                                  color: isDark
                                      ? AppColors.darkTextSecondary
                                      : AppColors.lightTextSecondary,
                                ),
                          ),
                          const SizedBox(height: 12),
                          // ⚠️ **发问提示**（同一个输入框，不新开面板，§5.1）。
                          Text(
                            l10n.chatTimelineAskHint,
                            textAlign: TextAlign.center,
                            style: Theme.of(context).textTheme.bodySmall
                                ?.copyWith(
                                  color: isDark
                                      ? AppColors.darkTextSecondary
                                      : AppColors.lightTextSecondary,
                                ),
                          ),
                        ],
                      ),
                    ),
                  ),
                )
              : ListView.builder(
                  controller: widget.scrollController,
                  padding: const EdgeInsets.all(16),
                  itemCount:
                      1 +
                      olderMessages.length +
                      chatState.messages.length +
                      (chatState.streamingText.isNotEmpty ? 1 : 0) +
                      (widget.recallCitation == null ? 0 : 1),
                  itemBuilder: (context, rawIndex) {
                    // ① 顶部状态行 —— 三态 ＋ 到顶（**唯一**口径，§5.3）。
                    if (rawIndex == 0) {
                      return TimelineTopLineBar(
                        line: widget.timeline == null
                            ? const TimelineTopLineNone()
                            : timelineTopLine(widget.timeline!),
                        onRetry: widget.onRetryHistory,
                        isDark: isDark,
                      );
                    }
                    var offset = rawIndex - 1;
                    // ② 更早的那一段（正本读口给的）⇒ ⇒ **插在前面**。
                    if (offset < olderMessages.length) {
                      final older = olderMessages[offset];
                      return TimelineMessageRow(
                        key: widget.timelineRowKeys[older.id] ??
                            ValueKey(older.id),
                        message: older,
                        isDark: isDark,
                        highlighted:
                            widget.highlightedMessageId == older.id,
                        selected:
                            widget.selectedMessageIds.contains(older.id),
                        selectionMode: widget.selectionMode,
                        onToggleSelection:
                            widget.onToggleSelection == null
                                ? null
                                : () => widget.onToggleSelection!(older.id),
                      );
                    }
                    offset -= olderMessages.length;
                    // ③ 流式那条（位置不变）。
                    if (chatState.streamingText.isNotEmpty &&
                        offset == chatState.messages.length) {
                      // ⚠️ **流式途中也可能是一段 OpenUI 程序** ——
                      // 判据用**稳定的语法特征**（第一行 `root =`）⇒ ⇒
                      // 不会在流式中途从「文字」翻成「面」⇒ ⇒ 界面不说假话。
                      // ⚠️ **`text` 档的旁路**：那一档里程序**不当程序画**
                      // ⇒ ⇒ 这段流式文本按**普通文本**显示。
                      final streamingIsOpenUi =
                          chatState.renderTier != RenderTier.text &&
                          looksLikeOpenUiProgram(chatState.streamingText);
                      return Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: streamingIsOpenUi
                                ? OpenUiSurfaceBlock(
                                    program: chatState.streamingText,
                                  )
                                : MessageBubble(
                                    key: const ValueKey('streaming'),
                                    message: ChatMessage.assistant(
                                      chatState.streamingText,
                                    ),
                                  ),
                          ),
                          const SizedBox(width: 40),
                        ],
                      );
                    }
                    // ④ 引用栏（问句检索的结果）⇒ ⇒ 挂在答案下面。
                    if (offset >= chatState.messages.length) {
                      final citation = widget.recallCitation;
                      if (citation == null) {
                        return const SizedBox.shrink();
                      }
                      return RecallCitationPanel(
                        citation: citation,
                        pending: widget.citationPending,
                        isDark: isDark,
                        onLocate: widget.onLocateCitation,
                        isLoaded: widget.isCitationLoaded,
                      );
                    }
                    // ⑤ 活消息 —— **沿用旧的下标语义**（下面那一整段都用它）。
                    final index = offset;
                    final msg = chatState.messages[index];
                    final role = _convertRole(msg.role);
                    final isAssistant = msg.role == ChatRole.assistant;
                    final isVoice =
                        msg.attachmentType == MultimodalInputType.voice;
                    final isImage =
                        msg.attachmentType == MultimodalInputType.image ||
                        msg.attachmentType == MultimodalInputType.camera;
                    final isAudio =
                        msg.attachmentType == MultimodalInputType.audio;
                    final isVideo =
                        msg.attachmentType == MultimodalInputType.video;
                    final isFile =
                        msg.attachmentType == MultimodalInputType.file;
                    // 工具卡片不进长按菜单 —— 它是对话状态机的一半
                    // （授权/执行/回传都挂着号），撤/重试都会把它搅乱。
                    final isToolCard = msg.toolCall != null;
                    // ⚠️ **这一条消息是不是一段 OpenUI Lang 程序** ——
                    // 判据在协议层（`looksLikeOpenUiProgram`）⇒ ⇒ 与桌面端
                    // 那份**同一条规则**⇒ ⇒ 两端认的是同一种东西。
                    //
                    // ⚠️ **按哪一档画** —— 那一档是这条消息**第一次被画出来**
                    // 时的档（切档**只影响后续**消息 ⇒ ⇒ 历史那条不改观感）。
                    final RenderTier messageTier = _tierOfMessage(
                      index,
                      msg.content,
                      chatState.renderTier,
                    );
                    final isOpenUiProgram =
                        isAssistant &&
                        messageTier != RenderTier.text &&
                        looksLikeOpenUiProgram(msg.content);
                    final bubble = Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: msg.toolCall != null
                              ? Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    ToolCallCard(call: msg.toolCall!),
                                    // ⚠️ **界面画在这条消息里** —— 不是顶部面板、
                                    // 不是另一个页面。
                                    // ⇒ 模型点名要的那块界面，就画在**它被点名的
                                    // 那一句话下面** ⇒ ⇒ 「对话里内联」。
                                    A2uiInlineBlock(call: msg.toolCall!),
                                  ],
                                )
                              : isVoice
                              ? VoiceMessageBubble(
                                  durationMs: null,
                                  onPlay: () => ref
                                      .read(chatProvider.notifier)
                                      .playVoiceMessage(index),
                                )
                              : isImage
                              ? (msg.attachmentPath == null &&
                                      msg.artifactIds.isNotEmpty)
                                  // ⚠️ **重开按引用重画**（2026-12-01）——
                                  // 旧轮的图只有资料库引用（字节在文档面）；
                                  // 没有引用也没有本地路径 ⇒ 照旧画文本泡
                                  // （没有图硬画一张＝失败长得像成功）。
                                  ? Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        for (final artifactId
                                            in msg.artifactIds)
                                          Padding(
                                            padding:
                                                const EdgeInsets.only(bottom: 4),
                                            child: ArtifactImageTile(
                                              artifactId: artifactId,
                                            ),
                                          ),
                                      ],
                                    )
                                  : ImageMessageBubble(
                                      imagePath: msg.attachmentPath,
                                      // ⚠️ **单击 ⇒ ⇒ 全屏预览**（2026-11-20
                                      // 用户逐字：「对话内容中的图片 视频支持
                                      // 单击全屏预览」）—— 这一格以前只是
                                      // debugPrint（点了**什么也不发生**）。
                                      onTap: msg.attachmentPath == null
                                          ? null
                                          : () => openImagePreview(
                                                context,
                                                path: msg.attachmentPath,
                                              ),
                                      // ⚠️ **长按 ⇒ ⇒ 保存到相册 / 分享到微信**
                                      // （2026-11-17）—— 用户自己发进来的那张
                                      // 图**也能带走**。
                                      onLongPress: msg.attachmentPath == null
                                          ? null
                                          : () => showImageActionsForFile(
                                                context,
                                                msg.attachmentPath!,
                                              ),
                                    )
                              : isAudio
                              ? AudioMessageBubble(
                                  onPlay: () => ref
                                      .read(chatProvider.notifier)
                                      .playVoiceMessage(index),
                                )
                              : isVideo
                              ? VideoMessageBubble(
                                  videoPath: msg.attachmentPath,
                                  // ⚠️ **单击 ⇒ ⇒ 全屏播放**（同上一条
                                  // 裁定）——以前这一格**连 tap 都没有**。
                                  onTap: msg.attachmentPath == null
                                      ? null
                                      : () => openVideoPreview(
                                            context,
                                            VideoPreviewSource(
                                              path: msg.attachmentPath,
                                            ),
                                          ),
                                )
                              : isFile
                              ? FileMessageBubble(
                                  filePath: msg.attachmentPath,
                                  fileName: msg.content.isNotEmpty
                                      ? msg.content
                                      : null,
                                )
                              : isOpenUiProgram
                              // ⚠️ **OpenUI Lang 程序 ⇒ 画面，不画字** ——
                              // 这条消息是一段程序（第一行 `root =`）⇒ ⇒
                              // 界面画那块面 ⇒ ⇒ 与 A2UI 那块面**同一个位置**
                              // （消息里）⇒ ⇒ 「模型点名要的那块界面，就画在
                              // **它被点名的那一句话下面**」。
                              ? OpenUiSurfaceBlock(program: msg.content)
                              : MessageBubble(
                                  key: ValueKey(index),
                                  message: _toChatMessage(
                                    msg.content,
                                    role,
                                    // ⚠️ **主动消息带一个标**（l10n）——
                                    //   与普通助手回复**分得开**。
                                    label: msg.proactive
                                        ? l10n.proactiveTitle
                                        : null,
                                  ),
                                ),
                        ),
                        if (isAssistant &&
                            !isVoice &&
                            !isImage &&
                            !isVideo &&
                            !isFile &&
                            msg.toolCall == null)
                          // ⚠️ **OpenUI 程序这一格现在也有喇叭按钮**（2026-12-17）——
                          // 以前这里藏起来，理由是「念一段代码对用户没有意义」；
                          // 现在程序会被派生成**人话**再念（lib/services/openui/
                          // openui_speech.dart）⇒ ⇒ 那个理由**不成立了** ⇒ ⇒
                          // 按钮留着（想再听一遍时用得上）。
                          //
                          // ⚠️ **这一格念的是「最后一条」回复**（既有行为：
                          // 喇叭按钮一直是这个语义）—— 不在这一刀里改。
                          IconButton(
                            icon: const Icon(Icons.volume_up, size: 20),
                            onPressed: widget.onSpeak,
                            tooltip: 'Speak response',
                          ),
                      ],
                    );
                    // ⚠️ 助手文本气泡的卡片下方带一行**读数**：时间 ＋
                    // token 速度／总量（服务端历史没有这份读数 ⇒ 只显时间，
                    // 不编数字）。工具卡片与附件气泡不是回复 ⇒ 不带。
                    final showMeta =
                        isAssistant &&
                        !isVoice &&
                        !isImage &&
                        !isAudio &&
                        !isVideo &&
                        !isFile;
                    final content =
                        showMeta
                            ? Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  bubble,
                                  // ⚠️ **AG-UI 承载的那块面** —— 画在这条消息下面
                                  // ⇒ ⇒ 不是顶部面板、不是另开一页。
                                  if (msg.a2uiSurfaceIds.isNotEmpty)
                                    A2uiSurfacesBlock(
                                      surfaceIds: msg.a2uiSurfaceIds,
                                    ),
                                  MessageMetaRow(
                                    timeText:
                                        msg.createdAt == null
                                            ? null
                                            : _formatMessageTime(
                                              msg.createdAt!,
                                            ),
                                    statsText:
                                        msg.tokenStats == null
                                            ? null
                                            : l10n.messageTokenStatsSummary(
                                              msg.tokenStats!.tokens,
                                              msg.tokenStats!.tokensPerSecond
                                                  .toStringAsFixed(1),
                                            ),
                                  ),
                                  // ⚠️ **「已停止」** —— 这一轮是**用户按停的**。
                                  // ⇒ ⇒ 它**不是**一条完整的回复 ⇒ ⇒ 必须
                                  // 标出来 ⇒ ⇒ 否则界面会让人以为它跑完了
                                  // ⇒ ⇒ **界面在说假话**。
                                  // ⚠️ 与「出错」**分开**（出错是另一条系统气泡）。
                                  if (msg.stopped)
                                    Padding(
                                      padding: const EdgeInsets.only(top: 4),
                                      child: Tooltip(
                                        message: l10n.chatStoppedHint,
                                        child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Icon(
                                              Icons.stop_circle_outlined,
                                              size: 14,
                                              color: Theme.of(
                                                context,
                                              ).colorScheme.onSurfaceVariant,
                                            ),
                                            const SizedBox(width: 4),
                                            Text(
                                              l10n.chatStopped,
                                              style: Theme.of(
                                                context,
                                              ).textTheme.labelSmall?.copyWith(
                                                color: Theme.of(
                                                  context,
                                                ).colorScheme.onSurfaceVariant,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  // ⚠️ **「这次没朗读」就地看得见** ＋ 一个
                                  // 「仍要朗读」开关（用户 2026-11-16 原话：
                                  // 「回复的时候给个开关提示如果用户执意要
                                  // 打开也可以打开」）⇒ ⇒ 跳过不吞死（文字
                                  // 还在屏上），用户执意要听就能点。
                                  if (msg.ttsSkipped)
                                    _TtsSkippedRow(
                                      notice: l10n.ttsSkippedNotice(
                                        msg.ttsSkipReason ?? '',
                                      ),
                                      label: l10n.ttsSpeakAnyway,
                                      onSpeakAnyway: () => ref
                                          .read(chatProvider.notifier)
                                          .speakText(msg.content, force: true),
                                    ),
                                ],
                              )
                            : bubble;
                    if (isToolCard) {
                      // 工具卡片：**只给调试 JSON**（没有纯文本可复制，
                      // 撤/重试会搅乱状态机 —— 见上方注释）。工具卡片的
                      // 参数/结果恰恰是调试最缺的那一半，所以长按保留，
                      // 菜单按能力裁剪后只剩「复制为 JSON」与「取消」。
                      return GestureDetector(
                        onLongPress: () => _showMessageActions(
                          context,
                          index,
                          msg,
                          toolCard: true,
                        ),
                        child: bubble,
                      );
                    }
                    return GestureDetector(
                      onLongPress: () =>
                          _showMessageActions(context, index, msg),
                      // ⚠️ **多选态** ⇒ ⇒ 点一下就是切勾选（不是打开菜单）。
                      onTap: widget.selectionMode
                          ? () => widget.onToggleSelection?.call(
                                localViewMessageId(index),
                              )
                          : null,
                      child: content,
                    );
                  },
                ),
        ),
        // Input bar
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: isDark
                ? AppColors.darkSurfaceGlass
                : AppColors.lightSurfaceGlass,
            border: Border(
              top: BorderSide(
                color: isDark ? AppColors.darkBorder : AppColors.lightBorder,
              ),
            ),
          ),
          child: SafeArea(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                // Attachments preview
                if (chatState.attachments.isNotEmpty)
                  Container(
                    height: 60,
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: ListView.builder(
                      scrollDirection: Axis.horizontal,
                      itemCount: chatState.attachments.length,
                      itemBuilder: (context, index) {
                        final attachment = chatState.attachments[index];
                        return AttachmentChip(
                          type: attachment.type,
                          path: attachment.path ?? '',
                          // ⚠️ 这里**曾经**是一个 TODO 空闭包 ——
                          // 附件选了之后**删不掉**。
                          onRemove: () => ref
                              .read(chatProvider.notifier)
                              .removeAttachment(index),
                        );
                      },
                    ),
                  ),
                // ⚠️ **引用条** —— 长按气泡 ⇒ ⇒「引用」⇒ ⇒ 引用条出现在
                // 输入框**上方**（不是塞进输入框里的字）⇒ ⇒ 用户接着打的
                // 那句**不受打扰**⇒ ⇒ 要取消就点那个 ×。
                if (chatState.quotedMessage != null)
                  _QuoteBar(
                    quote: chatState.quotedMessage!,
                    authorLabel:
                        chatState.quotedMessage!.role == ChatRole.user
                        ? l10n.chatQuoteFromUser
                        : l10n.chatQuoteFromAssistant,
                    dismissLabel: l10n.chatQuoteDismiss,
                    onDismiss: () =>
                        ref.read(chatProvider.notifier).clearQuotedMessage(),
                  ),
                // ⚠️ **排队中**的那几条 —— 用户看得见「我那句在等」。
                //
                // ⚠️ **为什么摆在输入区上面**：它们**还没发出去**⇒ ⇒ 不在
                // 消息流里（消息流＝已经说出口的话）⇒ ⇒ 摆在这儿。
                //
                // ⚠️ **每条带「立即发送」** ⇒ ⇒ 点了就**推入打断**
                // （取消当前轮 → 先发它）⇒ ⇒ 与桌面端**同口径**。
                if (chatState.pendingQueue.isNotEmpty)
                  _QueuedMessagesBar(
                    queue: chatState.pendingQueue,
                    queuedLabel: l10n.chatQueued,
                    sendNowLabel: l10n.chatSendNow,
                    removeLabel: l10n.chatRemoveFromQueue,
                    onSendNow: (String id) =>
                        ref.read(chatProvider.notifier).promoteQueued(id),
                    onRemove: (String id) =>
                        ref.read(chatProvider.notifier).dropQueued(id),
                  ),
                // ⚠️ **发送模式**（排队 / 打断）—— **只在有轮次在飞时出现**。
                //
                // ⚠️ **为什么要有这一格**：等待期再发一条，**走哪条路**是
                // 用户的决定 ⇒ ⇒ 「排队」不丢消息、「打断」立刻插话 ⇒ ⇒
                // 两个都得有 ⇒ ⇒ 而**默认是排队**（误触不会掐掉正在跑的推理）。
                if (chatState.isLoading)
                  _SendModeBar(
                    mode: chatState.sendMode,
                    label: l10n.chatSendModeLabel,
                    queueLabel: l10n.chatSendModeQueue,
                    queueHint: l10n.chatSendModeQueueHint,
                    interruptLabel: l10n.chatSendModeInterrupt,
                    interruptHint: l10n.chatSendModeInterruptHint,
                    onChanged: (ChatSendMode mode) =>
                        ref.read(chatProvider.notifier).changeSendMode(mode),
                  ),
                // ⚠️ **渲染档**（默认渲染档 ＋ 对话内临时覆盖）—— 这一枚
                // 芯片决定**下一轮**按哪一档渲染。
                //
                // ⚠️ **临时覆盖优先于默认档**（对话内临时芯片 ＞ 设置里的
                // 默认档）⇒ ⇒ 芯片上显示的是**当前生效的那一档**。
                //
                // ⚠️ **为什么不在长对话那条路上** —— 长对话那条路**没有**
                // 输入框（桌面端那一格同样没有）⇒ ⇒ 那一格没有「下一轮」
                // 可选 ⇒ ⇒ 这一枚芯片只跟着**普通输入区**走。
                if (!isConversationMode)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: _RenderTierChip(
                        tier: chatState.renderTier,
                        defaultTier: chatState.defaultTier,
                        overridden: chatState.renderTierOverride != null,
                        onPick: (RenderTier? tier) => ref
                            .read(chatProvider.notifier)
                            .setRenderTierOverride(tier),
                      ),
                    ),
                  ),
                // ⚠️ **一个**输入框 —— 轻触打字、长按说话；文件入口挪到
                // 右边变成「＋」；相机钮轻触拍照、**长按录像**。
                //
                // ⚠️ 以前这一行是「附件钮 ＋ 键盘/麦克风切换钮 ＋（TextField
                // 或 VoiceInputView 二选一）＋ 发送钮」⇒ ⇒ 「我想说话」要先
                // **切模式**、再长按 ⇒ ⇒ 两步 ⇒ ⇒ 现在**一步**。
                // ⚠️ **长对话模式下输入框被替换**（用户逐字：「主要是替换输入框
                // 保留对话内容」）⇒ ⇒ **消息流不动**（上面那一整块照旧）⇒ ⇒
                // agent 点名的面（图片／图表／a2ui）继续长在它们被点名的那句话
                // 下面。
                //
                // ⚠️ **附件／相机那一族在长对话里没有** —— 它们住在**打字**那条
                // 输入框上 ⇒ ⇒ 退出长对话就回来（不许让「换输入框」变成「功能
                // 消失」）⇒ ⇒ 这一格是**取舍**，不是遗漏。
                if (isConversationMode)
                  LongConversationBar(
                    // ⚠️ **附件与视频照常** —— 长对话**不是**另一个功能，
                    // 只是**换了输入面** ⇒ ⇒ 同一份回调 ⇒ ⇒ 一份实现。
                    onPickImage: widget.onPickImage,
                    onPickFile: widget.onPickFile,
                    onCaptureImage: widget.onCaptureImage,
                  )
                else
                  UnifiedInputBar(
                    controller: widget.promptController,
                    // ⚠️ **等待回复时**输入框**不再禁用** ⇒ ⇒ 用户可以
                    // **接着打字**、**接着发下一条**（按模式：排队 / 打断）。
                    //
                    // ⚠️ 以前是 `canChat && !isLoading` ⇒ ⇒ 整个输入条
                    // 被禁 ⇒ ⇒ 用户**连字都打不了** ⇒ ⇒ 「发下一条」
                    // 更是没门 ⇒ ⇒ 而「我按了发送、界面没动静」与
                    // 「它没收到」**长得一模一样**。
                    enabled: chatState.canChat,
                    isLoading: chatState.isLoading,
                    onStop: () {
                      ref.read(chatProvider.notifier).stopCurrentTurn();
                    },
                    stopLabel: l10n.chatStopGenerating,
                    cancellingLabel: l10n.chatCancelling,
                    hintText: l10n.tapToTypeHoldToTalk,
                    focusedHintText: l10n.askSomething,
                    recordingText: l10n.releaseToSend,
                    cancelText: l10n.releaseToCancel,
                    cancelZoneText: l10n.cancel,
                    cameraText: l10n.releaseToCamera,
                    galleryLabel: l10n.gallery,
                    fileLabel: l10n.file,
                    cameraLabel: l10n.photoOrVideo,
                    onSend: widget.onSendMessage,
                    onStartRecording: widget.onStartAudioRecording,
                    onFinishRecording: widget.onFinishRecording,
                    onPickImage: widget.onPickImage,
                    onPickFile: widget.onPickFile,
                    onCapturePhoto: widget.onCaptureImage,
                    onCaptureVideo: widget.onCaptureVideo,
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  // ---- 长按毛玻璃菜单（消息 / 错误横幅）--------------------------------

  /// 长按一条消息 ⇒ 毛玻璃菜单（复制 / 复制为 JSON / 重试 / 撤销）。
  ///
  /// 动作按消息类型裁剪：
  /// - 复制：只有**有文字内容**的气泡给（附件气泡的内容是路径/空，
  ///   复制它没有意义）。⚠️ 工具卡片不给（`content` 本来就是空）。
  /// - 复制为 JSON：**所有消息都给**（含工具卡片）—— 这是给开发 agent
  ///   调试用的，它要看的恰恰是解析后的字段（工具参数/结果、token 读数、
  ///   会话 id），纯文本复制拿不到这些。
  /// - 重试：用户消息 ⇒ 从这条重来；助手消息 ⇒ 重新生成；
  ///   附件气泡与工具卡片不给。
  /// - 撤销：文本气泡都给；工具卡片整格不给（见上）。
  Future<void> _showMessageActions(
    BuildContext context,
    int index,
    ChatMessageModel msg, {
    bool toolCard = false,
  }) async {
    final l10n = AppLocalizations.of(context)!;
    final canCopy = !toolCard && msg.content.isNotEmpty;
    final canRetry =
        canCopy &&
        (msg.role == ChatRole.user || msg.role == ChatRole.assistant);
    // ⚠️ **引用**与「复制」同一条规则：只有**有文字**的那条能给
    // （工具卡片的内容是空的、附件气泡的是**路径** ⇒ ⇒ 引用它们没有
    // 意义 ⇒ ⇒ 那一格在菜单里就被裁掉了）。
    final canQuote = canCopy;
    // ⚠️ **这一条是不是正在生成的那一条**？
    //
    // ⚠️ **为什么长按它就应该是「停止生成」**：用户看到「正在回话」⇒ ⇒
    // 他长按最新那条 ⇒ ⇒ 想要的是**停下来**⇒ ⇒ 而菜单里写着「撤销」
    // ⇒ ⇒ 他点了 ⇒ ⇒ 以前那一格是**写死的空操作**
    // （`undoMessage` 第一行 `if (state.isLoading) return;`）⇒ ⇒
    // **点了没反应** ⇒ ⇒ 用户的话变成了「撤销没用」。
    //
    // ⇒ ⇒ **钮上的字＝它会做的事** ⇒ ⇒ 这一条正在生成 ⇒ ⇒ 菜单那一项
    // 写「停止生成」、按下去**真的停掉这一轮**。
    final isGenerating =
        widget.chatState.isLoading &&
        index == widget.chatState.messages.length - 1 &&
        msg.role == ChatRole.user;
    final action = await showMessageActionSheet(
      context,
      canCopy: canCopy,
      // 调试 JSON 永远可复制 —— 连**空内容**的消息也算（工具卡片就是
      // 空 content + toolCall），所以不跟着 `canCopy` 走。
      canCopyJson: true,
      canCopyConversationJson: widget.chatState.messages.isNotEmpty,
      canRetry: canRetry,
      // ⚠️ **等待期间**：只有「正在生成的那一条」给这一项（写成「停止生成」）
      // ⇒ ⇒ 别的那些**不给**（撤销它们在生成期间是空操作 ⇒ ⇒ 给了就是
      // 「按了没反应」⇒ ⇒ 那才是真的在骗人）。
      canUndo: !toolCard && (!widget.chatState.isLoading || isGenerating),
      canQuote: canQuote,
      labels: MessageActionLabels(
        copy: l10n.messageActionCopy,
        copyJson: l10n.messageActionCopyJson,
        copyConversationJson: l10n.messageActionCopyConversationJson,
        retry: l10n.messageActionRetry,
        undo: isGenerating ? l10n.chatStopGenerating : l10n.messageActionUndo,
        cancel: l10n.cancel,
        quote: l10n.messageActionQuote,
      ),
    );
    if (!context.mounted || action == null || action == MessageAction.dismiss) {
      return;
    }
    final chatState = widget.chatState;
    final notifier = ref.read(chatProvider.notifier);
    switch (action) {
      case MessageAction.copy:
        await Clipboard.setData(ClipboardData(text: msg.content));
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(l10n.messageCopiedToast),
            duration: const Duration(seconds: 1),
          ),
        );
      case MessageAction.copyJson:
        // 载荷是**这一条 + 会话上下文**（第几条、一共几条、会话 id、
        // 叶区）—— 只有一条消息的 JSON 在调试里几乎没用。
        await Clipboard.setData(
          ClipboardData(
            text: buildChatMessageDebugJson(
              message: msg,
              index: index,
              messages: chatState.messages,
              sessionId: chatState.sessionId,
              agent: chatState.activeConversationAgent,
            ),
          ),
        );
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(l10n.messageDebugJsonCopiedToast),
            duration: const Duration(seconds: 1),
          ),
        );
      case MessageAction.copyConversationJson:
        // 整段聊天记录 —— 开发 agent 一次拿到完整因果链（谁先说了什么、
        // 工具在哪一轮被点名、流式尾巴与原始错误）。
        await Clipboard.setData(
          ClipboardData(
            text: buildChatConversationDebugJson(
              messages: chatState.messages,
              sessionId: chatState.sessionId,
              agent: chatState.activeConversationAgent,
              streamingText: chatState.streamingText,
              errorMessage: chatState.errorMessage,
            ),
          ),
        );
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(l10n.messageDebugJsonCopiedToast),
            duration: const Duration(seconds: 1),
          ),
        );
      case MessageAction.retry:
        if (msg.role == ChatRole.user) {
          await notifier.retryFromUserMessage(index);
        } else {
          await notifier.retryAssistantMessage(index);
        }
      case MessageAction.undo:
        // ⚠️ **正在生成的那一条 ⇒ ⇒ 这一项是「停止生成」** ⇒ ⇒ 真的停掉
        // 这一轮（大脑取消 ＋ 本地断流）⇒ ⇒ 钮上的字＝它会做的事。
        if (isGenerating) {
          await notifier.stopCurrentTurn();
        } else {
          notifier.undoMessage(index);
        }
      case MessageAction.quote:
        // ⚠️ **引用**＝把这一条放进「待发的那句」里 ⇒ ⇒ 引用条出现在
        // 输入框上方 ⇒ ⇒ **下一句**发出去时会带着它（见
        // `ChatNotifier._consumePendingQuote`）⇒ ⇒ 用完即清。
        notifier.quoteMessage(index);
      case MessageAction.dismiss:
        break;
    }
  }

  /// 长按错误横幅 ⇒ 复制原始错误 / 重试上次发送 / 撤销（关掉横幅）。
  Future<void> _showErrorActions(BuildContext context) async {
    final l10n = AppLocalizations.of(context)!;
    final chatState = widget.chatState;
    final raw = chatState.errorMessage ?? '';
    // 切会话失败的闸门还关着 ⇒ 重试没有意义（横幅说的就是这件事）。
    final hasRetryableUser =
        chatState.failedSwitchSessionId == null &&
        chatState.messages.any((m) => m.role == ChatRole.user);
    final action = await showMessageActionSheet(
      context,
      canCopy: raw.isNotEmpty,
      // 错误横幅不是一条消息 ⇒ 没有「单条 JSON」；但**整段聊天记录 + 错误**
      // 正是要贴给开发 agent 的那一份 ⇒ ⇒ 给整段那项。
      canCopyConversationJson: chatState.messages.isNotEmpty,
      canRetry: hasRetryableUser,
      canUndo: true,
      labels: MessageActionLabels(
        copy: l10n.messageActionCopy,
        copyJson: l10n.messageActionCopyJson,
        copyConversationJson: l10n.messageActionCopyConversationJson,
        retry: l10n.messageActionRetry,
        undo: l10n.messageActionUndo,
        cancel: l10n.cancel,
        // ⚠️ 错误横幅**不是一条消息** ⇒ ⇒ 没有「引用谁」⇒ ⇒ 菜单里
        // **不给**这一项（`canQuote` 保持假）。
        quote: l10n.messageActionQuote,
      ),
    );
    if (!context.mounted || action == null || action == MessageAction.dismiss) {
      return;
    }
    final notifier = ref.read(chatProvider.notifier);
    switch (action) {
      case MessageAction.copy:
        // 复制**原始**错误文本（不带 l10n 包装）—— 给报错/贴日志用的就是它。
        await Clipboard.setData(ClipboardData(text: raw));
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(l10n.messageCopiedToast),
            duration: const Duration(seconds: 1),
          ),
        );
      case MessageAction.copyJson:
        // 横幅没有「这一条」⇒ 菜单永远不给这项；这里只是穷尽 switch。
        break;
      case MessageAction.copyConversationJson:
        await Clipboard.setData(
          ClipboardData(
            text: buildChatConversationDebugJson(
              messages: chatState.messages,
              sessionId: chatState.sessionId,
              agent: chatState.activeConversationAgent,
              streamingText: chatState.streamingText,
              errorMessage: chatState.errorMessage,
            ),
          ),
        );
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(l10n.messageDebugJsonCopiedToast),
            duration: const Duration(seconds: 1),
          ),
        );
      case MessageAction.retry:
        await notifier.retryLastFailure();
      case MessageAction.undo:
        notifier.clearError();
      case MessageAction.quote:
        // ⚠️ 横幅**不是消息** ⇒ ⇒ 不许引用（菜单里根本没给这一项）
        // ⇒ ⇒ 这一支只是穷尽 switch。
        break;
      case MessageAction.dismiss:
        break;
    }
  }

  MessageRole _convertRole(ChatRole role) {
    switch (role) {
      case ChatRole.user:
        return MessageRole.user;
      case ChatRole.assistant:
        return MessageRole.assistant;
      case ChatRole.system:
        return MessageRole.system;
    }
  }

  ChatMessage _toChatMessage(
    String content,
    MessageRole role, {
    String? label,
  }) {
    switch (role) {
      case MessageRole.user:
        return ChatMessage.user(content);
      case MessageRole.assistant:
        return label == null
            ? ChatMessage.assistant(content)
            : ChatMessage.assistantLabelled(content, label);
      case MessageRole.system:
        return ChatMessage.system(content);
    }
  }
}

/// **排队中**的那几条 —— 输入区上方那一摞「我那句在等」。
///
/// ⚠️ **为什么摆在输入区上方**：它们**还没发出去** ⇒ ⇒ 不在消息流里
/// （消息流＝已经说出口的话）⇒ ⇒ 摆在这儿。
///
/// ⚠️ **每条带「立即发送」** ⇒ ⇒ 点了就**推入打断**（取消当前轮 → 先发它）
/// ⇒ ⇒ 与桌面端**同口径**（`lib/chat_turn_control.dart` 那份状态机）。
class _QueuedMessagesBar extends StatelessWidget {
  final List<QueuedChatMessage> queue;
  final String queuedLabel;
  final String sendNowLabel;
  final String removeLabel;
  final void Function(String id) onSendNow;
  final void Function(String id) onRemove;

  const _QueuedMessagesBar({
    required this.queue,
    required this.queuedLabel,
    required this.sendNowLabel,
    required this.removeLabel,
    required this.onSendNow,
    required this.onRemove,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final QueuedChatMessage item in queue)
            Container(
              key: ValueKey<String>('queued-${item.id}'),
              margin: const EdgeInsets.only(bottom: 4),
              padding: const EdgeInsets.fromLTRB(12, 6, 4, 6),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerHighest.withValues(alpha: 0.45),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: scheme.outlineVariant,
                  style: BorderStyle.solid,
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          item.text,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                        Text(
                          queuedLabel,
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: scheme.primary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  TextButton(
                    onPressed: () => onSendNow(item.id),
                    child: Text(sendNowLabel),
                  ),
                  IconButton(
                    onPressed: () => onRemove(item.id),
                    icon: const Icon(Icons.close, size: 18),
                    tooltip: removeLabel,
                    visualDensity: VisualDensity.compact,
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// **发送模式**（排队 / 打断）—— 等待回复期间那一行小钮。
///
/// ⚠️ **默认是「排队」**：用户**按了发送就该有反应**，而「打断」会掐掉
/// 正在跑的推理 ⇒ ⇒ 那是**要显式选的**动作。
class _SendModeBar extends StatelessWidget {
  final ChatSendMode mode;
  final String label;
  final String queueLabel;
  final String queueHint;
  final String interruptLabel;
  final String interruptHint;
  final void Function(ChatSendMode mode) onChanged;

  const _SendModeBar({
    required this.mode,
    required this.label,
    required this.queueLabel,
    required this.queueHint,
    required this.interruptLabel,
    required this.interruptHint,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        children: [
          Text(
            label,
            style: theme.textTheme.labelSmall?.copyWith(
              color: scheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(width: 8),
          _ModeChip(
            label: queueLabel,
            hint: queueHint,
            selected: mode == ChatSendMode.queue,
            onTap: () => onChanged(ChatSendMode.queue),
          ),
          const SizedBox(width: 6),
          _ModeChip(
            label: interruptLabel,
            hint: interruptHint,
            selected: mode == ChatSendMode.interrupt,
            onTap: () => onChanged(ChatSendMode.interrupt),
          ),
        ],
      ),
    );
  }
}

/// **模式那一枚小钮**（排队 / 打断）。
/// **渲染档那一枚芯片** —— 显示**当前生效**的那一档 ＋ 点它临时改。
///
/// ⚠️ **临时覆盖优先于默认档** ⇒ ⇒ 芯片上显示的是**生效档**（不是默认档）。
/// ⚠️ 芯片**高亮**＝「当前有临时覆盖」（不是「OpenUI 开着」）⇒ ⇒ 用户一眼
/// 看得出「这一轮跟设置里的默认值不一样」。
class _RenderTierChip extends StatelessWidget {
  final RenderTier tier;
  final RenderTier defaultTier;
  final bool overridden;
  final ValueChanged<RenderTier?> onPick;

  const _RenderTierChip({
    required this.tier,
    required this.defaultTier,
    required this.overridden,
    required this.onPick,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Tooltip(
      message: l10n.chatRenderTierHint,
      child: InkWell(
        onTap: () => _pick(context),
        borderRadius: BorderRadius.circular(999),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
          decoration: BoxDecoration(
            color: overridden
                ? scheme.primary.withValues(alpha: 0.16)
                : Colors.transparent,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(
              color: overridden ? scheme.primary : scheme.outlineVariant,
            ),
          ),
          child: Text(
            renderTierLabel(l10n, tier),
            style: theme.textTheme.labelSmall?.copyWith(
              color: overridden ? scheme.primary : scheme.onSurfaceVariant,
            ),
          ),
        ),
      ),
    );
  }

  /// **临时改这一轮** —— 底部那张单子里选一档（或「跟随默认」清掉覆盖）。
  Future<void> _pick(BuildContext context) async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await showShadSheet<Object?>(
      context: context,
      side: ShadSheetSide.bottom,
      builder: (sheetContext) {
        return ShadSheet(
          title: Text(l10n.chatRenderTierSheetTitle),
          description: Text(l10n.chatRenderTierSheetDesc),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // 「跟随默认」—— 清掉这次临时覆盖（回到设置里那一档）。
                _RenderTierOption(
                  title: l10n.chatRenderTierFollowDefault,
                  subtitle: renderTierLabel(l10n, defaultTier),
                  selected: !overridden,
                  onTap: () => Navigator.of(sheetContext).pop(_followDefault),
                ),
                for (final option in RenderTier.values)
                  _RenderTierOption(
                    title: renderTierLabel(l10n, option),
                    subtitle: renderTierDesc(l10n, option),
                    selected: overridden && option == tier,
                    onTap: () => Navigator.of(sheetContext).pop(option),
                  ),
              ],
            ),
          ),
        );
      },
    );
    if (picked == null) return; // 取消 ≠ 改档
    onPick(picked == _followDefault ? null : picked as RenderTier);
  }
}

/// 「跟随默认」那一个的**哨兵**（`null` ＝ 用户取消了 ⇒ 不能拿来当它）。
const Object _followDefault = Object();

/// 底单里的一行（一档 ＋ 一句说明 ＋ 选中标记）。
class _RenderTierOption extends StatelessWidget {
  final String title;
  final String subtitle;
  final bool selected;
  final VoidCallback onTap;

  const _RenderTierOption({
    required this.title,
    required this.subtitle,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    // ⚠️ **不用 `InkWell`** —— 那张底单是 shad 的面（**没有 Material 祖先**）
    // ⇒ ⇒ `InkWell` 在那儿会抛「No Material widget found」⇒ ⇒ 用手势自己接。
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(title, style: theme.textTheme.bodyMedium),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
            ),
            if (selected) Icon(Icons.check, size: 18, color: scheme.primary),
          ],
        ),
      ),
    );
  }
}

class _ModeChip extends StatelessWidget {
  final String label;
  final String hint;
  final bool selected;
  final VoidCallback onTap;

  const _ModeChip({
    required this.label,
    required this.hint,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Tooltip(
      message: hint,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(999),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
          decoration: BoxDecoration(
            color: selected
                ? scheme.primary.withValues(alpha: 0.16)
                : Colors.transparent,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(
              color: selected ? scheme.primary : scheme.outlineVariant,
            ),
          ),
          child: Text(
            label,
            style: theme.textTheme.labelSmall?.copyWith(
              color: selected ? scheme.primary : scheme.onSurfaceVariant,
            ),
          ),
        ),
      ),
    );
  }
}

/// **引用条** —— 输入框上方那一行「你正在引用哪一条」。
///
/// ⚠️ **为什么是「条」而不是把引文塞进输入框**：用户接着要打的那句
/// **不该被引文占着**（那是两件事）⇒ ⇒ 引文单独一行、点 × 就取消
/// ⇒ ⇒ 用户接着打的字**一个字都不用改**。
///
/// ⚠️ **为什么写「谁说的」**：引的是助手那句还是自己那句 ⇒ ⇒ 意思完全
/// 不同 ⇒ ⇒ 只给一段文字 ⇒ ⇒ 用户会分不清「我引的是它」还是「我说的」。
class _QuoteBar extends StatelessWidget {
  final QuotedMessage quote;
  final String authorLabel;
  final String dismissLabel;
  final VoidCallback onDismiss;

  const _QuoteBar({
    required this.quote,
    required this.authorLabel,
    required this.dismissLabel,
    required this.onDismiss,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest.withValues(alpha: 0.45),
        borderRadius: BorderRadius.circular(12),
        border: Border(left: BorderSide(color: scheme.primary, width: 3)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.format_quote, size: 16, color: scheme.primary),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  authorLabel,
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: scheme.primary,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  quoteSnippet(quote.text),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            onPressed: onDismiss,
            icon: const Icon(Icons.close, size: 18),
            tooltip: dismissLabel,
            visualDensity: VisualDensity.compact,
          ),
        ],
      ),
    );
  }
}

/// **「这次没朗读」＋「仍要朗读」** —— 就地的一行提示。
///
/// ⚠️ **为什么就地，而不是全局横幅**：全局横幅会打断阅读，而这一格是
/// **每条回复自己的**事实（「这一条刚才没出声」）⇒ ⇒ 挂在它自己的气泡下
/// 面最贴切。
///
/// ⚠️ **跳过 ≠ 失败** ⇒ ⇒ 弱化色（不是横幅那种红）⇒ ⇒ 用户不会以为
/// TTS 坏了。
class _TtsSkippedRow extends StatelessWidget {
  const _TtsSkippedRow({
    required this.notice,
    required this.label,
    required this.onSpeakAnyway,
  });

  final String notice;
  final String label;
  final VoidCallback onSpeakAnyway;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = theme.disabledColor;
    return Padding(
      padding: const EdgeInsets.only(top: 2),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.volume_off_outlined, size: 14, color: muted),
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              notice,
              style: theme.textTheme.bodySmall?.copyWith(color: muted),
            ),
          ),
          const SizedBox(width: 4),
          // ⚠️ **开关** ⇒ ⇒ 点它 ⇒ ⇒ 绕过安静判定，强制出声（用户既然
          // 执意要听，就别替他省这一次算力）。
          TextButton(
            onPressed: onSpeakAnyway,
            style: TextButton.styleFrom(
              visualDensity: VisualDensity.compact,
              padding: const EdgeInsets.symmetric(horizontal: 8),
            ),
            child: Text(label),
          ),
        ],
      ),
    );
  }
}
