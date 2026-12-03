import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/chat_provider.dart';
import '../../providers/conversation_mode_provider.dart';
import '../../services/hippocampus/hippocampus_error_code.dart';
import '../../services/voice_endpoint_detector.dart';
import '../../utils/failure_kind.dart';
import 'chat_input_attachments.dart';

/// **长对话条** —— 长对话模式下**替换输入框**的那一条。
///
/// ## 为什么是「替换输入框」而不是「另开一页」
///
/// ⚠️ 用户诉求逐字：「这种长对话模式也需要实现一下 主要是替换输入框 保留对话
/// 内容 便于 agent 渲染图片 图表或其他内容」⇒ ⇒ 对话**留在同一个页面、同一条
/// 消息流**里 ⇒ ⇒ agent 点名的那些面（图片／图表／a2ui）继续长在它们被点名
/// 的那句话下面 ⇒ ⇒ **另开一页就会把那些面留在上一页**（用户回不去）。
///
/// ## 它**不是**「另一个模式」—— 是**同一个对话的另一种输入面**
///
/// ⇒ ⇒ **附件照常能传**（相册／文件／拍照 ⇒ ⇒ 同一套回调 ⇒ ⇒ 一份实现）。
/// ⇒ ⇒ **视频对话照常能开**（开摄像头出流 ⇒ ⇒ 端脑看得见 ⇒ ⇒ 消息流上方
/// 那块视频预览**照旧**）。
/// ⇒ ⇒ **不需要输入文本**（这一格换成大麦克风）⇒ ⇒ 但**别的什么都不少**。
///
/// ## 五个态，**每一个都有自己的真源**
///
/// - **录音中** ⇒ ⇒ `ChatState.isRecordingAudio`（麦克风开没开）—— ⚠️ 权限
///   被拒时这一格**自己会说真话**（没开麦 ⇒ 不是「录音中」）。
/// - **听到你说话** ⇒ ⇒ 客户端 VAD 的判据（真振幅）。
/// - **转写中** ⇒ ⇒ `ConversationState.voiceState == processing`（这一轮**还没
///   发出去**）。
/// - **思考中** ⇒ ⇒ `ChatState.isLoading`（在等 agent 回答）。
/// - **空闲** ⇒ ⇒ 上面几样都不是。
///
/// ⚠️ **朗读（屏幕）不在上面几格里** —— 原生两腿都**不等播完**就返回
/// ⇒ ⇒ 那段播放期间「在等回答」**已经是假** ⇒ ⇒ 麦克风在朗读途中**照样可点**
/// ⇒ ⇒ 打断（barge-in）才做得到。
///
/// ## 端点：**客户端 VAD**（大脑是通用 AG-UI 服务 ⇒ ⇒ 端脑零改动）
///
/// ⚠️ 真振幅从**原生 RMS**来（录制循环就地算）⇒ ⇒ 客户端判「说完」⇒ ⇒
/// **说完自动停** ⇒ ⇒ 不需要用户手动点停。
///
/// ⚠️ **不许拿伪造的振幅判** ⇒ ⇒ 以前那条流是 `elapsed % 1000` 造的假波形
/// ⇒ ⇒ 现在是真的（见 `PcmAudioRecorder.computeRms` ＋ `audioAmplitudeStream`）。
class LongConversationBar extends ConsumerStatefulWidget {
  /// 开始录音（→ `ChatNotifier.startAudioRecording`）。
  final VoidCallback onStartRecording;

  /// 结束这一段（[cancel] 恒为假 —— 长对话里**没有**「滑到两侧放弃」那一族
  /// 手势）⇒ ⇒ 走的是**同一份**「录完 → 一次性转写 → 发送」的实现
  /// （`ChatScreen._finishRecording`）⇒ ⇒ 一份实现，不许两份。
  final Future<void> Function(bool cancel) onFinishRecording;

  /// 附件：相册（与打字那条**同一份**回调）。
  final VoidCallback? onPickImage;

  /// 附件：文件。
  final VoidCallback? onPickFile;

  /// 附件：拍照（走内建相机叠加层 ⇒ ⇒ 拍完原地进附件）。
  final VoidCallback? onCaptureImage;

  const LongConversationBar({
    super.key,
    required this.onStartRecording,
    required this.onFinishRecording,
    this.onPickImage,
    this.onPickFile,
    this.onCaptureImage,
  });

  @override
  ConsumerState<LongConversationBar> createState() =>
      _LongConversationBarState();
}

class _LongConversationBarState extends ConsumerState<LongConversationBar> {
  /// **客户端端点判定器**（VAD）—— 真振幅进来 ⇒ ⇒ 判「这一段说完了没」。
  ///
  /// ⚠️ **从 provider 取**（不是自己 new）⇒ ⇒ 参数与时钟**可注入** ⇒ ⇒ 判据
  /// 能喂一串振幅把它走完（不用真麦克风、不用真等时间）。
  VoiceEndpointDetector get _vad => ref.read(voiceEndpointDetectorProvider);

  /// 振幅流的订阅 —— ⚠️ **只订一次**（每次重建都订 ⇒ ⇒ 订阅越堆越多）。
  StreamSubscription<double>? _ampSub;

  /// 正在收尾（转写 ＋ 发送）⇒ ⇒ **不许重入**。
  bool _finishing = false;

  /// VAD 说「正在说话」。
  bool _heard = false;

  @override
  void initState() {
    super.initState();
    // ⚠️ **订一次** —— 真振幅是 VAD 的**唯一**输入。
    _ampSub = ref
        .read(chatProvider.notifier)
        .audioAmplitudeStream
        .listen(_onAmplitude);
  }

  @override
  void dispose() {
    _ampSub?.cancel();
    super.dispose();
  }

  /// **一拍振幅** ⇒ ⇒ 喂 VAD ⇒ ⇒ 端点到了就**自动收尾**。
  void _onAmplitude(double amplitude) {
    if (!mounted) return;
    final endpoint = _vad.onAmplitude(amplitude);
    final speaking = _vad.isSpeaking;
    if (speaking != _heard) {
      setState(() => _heard = speaking);
    }
    if (endpoint) {
      // ⚠️ **VAD 判定「这一段说完了」** ⇒ ⇒ 自动收尾 ⇒ ⇒ 与手动点停
      // **同一条路**（同一份转写 ＋ 发送实现）⇒ ⇒ 一份实现，不许两份。
      _finishTurn();
    }
  }

  /// **收掉这一段**（转写 → 发送 → 等这一轮走完）。
  Future<void> _finishTurn() async {
    if (_finishing) return;
    _finishing = true;
    try {
      final conv = ref.read(conversationModeProvider.notifier);
      // ⚠️ **轮号是闸** ⇒ ⇒ 回来的那一轮号对不上 ⇒ ⇒ 不许盖掉新一轮的态。
      final token = conv.beginVoiceTurn();
      await widget.onFinishRecording(false);
      conv.endVoiceTurn(token);
    } finally {
      _finishing = false;
      _vad.reset();
      if (mounted) setState(() => _heard = false);
    }
  }

  /// 点那枚大钮（开始录／收掉这一段）。
  Future<void> _onTapMic() async {
    if (_finishing) return;
    if (ref.read(chatProvider).isRecordingAudio) {
      await _finishTurn();
      return;
    }
    // ⚠️ **上一轮还在飞** ⇒ ⇒ 不许再开一轮（两轮抢同一条会话 ⇒ ⇒ 后一句会
    // 被**静默丢掉** ⇒ ⇒ 失败长得像成功）。
    if (ref.read(conversationModeProvider).voiceState == VoiceState.processing) {
      return;
    }
    if (ref.read(chatProvider).isLoading) return;

    // ⚠️ **每次开录都把检测器归零** ⇒ ⇒ 上一段的噪声底不许漏进这一段。
    _vad.reset();
    if (mounted) setState(() => _heard = false);
    widget.onStartRecording();
  }

  /// **退出长对话** ⇒ ⇒ 换回打字输入框 ⇒ ⇒ 对话内容**留在原处**。
  void _onExit() {
    ref.read(conversationModeProvider.notifier).startMessageMode();
  }

  /// **切换视频对话**（开／关摄像头出流）⇒ ⇒ 端脑**看得见**。
  Future<void> _onToggleVideo() async {
    await ref.read(conversationModeProvider.notifier).toggleCamera();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    // ⚠️ **各看各的真源** —— 不许用本地状态去演它们。
    final isRecording = ref.watch(
      chatProvider.select((s) => s.isRecordingAudio),
    );
    final isLoading = ref.watch(chatProvider.select((s) => s.isLoading));
    final canAttach = ref.watch(
      chatProvider.select((s) => s.canChat && !s.isLoading),
    );
    final transcribing = ref.watch(
      conversationModeProvider.select(
        (s) => s.voiceState == VoiceState.processing,
      ),
    );
    final videoOn = ref.watch(
      conversationModeProvider.select((s) => s.videoState != VideoState.off),
    );
    final convError = ref.watch(
      conversationModeProvider.select((s) => s.errorMessage),
    );
    // ⚠️ **按族分因**（2026-12-03）—— 这一格原来只有一句「原文」
    // ⇒ ⇒ 「没配」「没有」「不成立」「坏了」分不开 ⇒ ⇒ 现在**有族就按族说**
    // ⇒ ⇒ 没有码 ⇒ ⇒ **不编一族** ⇒ ⇒ 保留老句子（老行为一字不改）。
    final convErrorCode = ref.watch(
      conversationModeProvider.select((s) => s.errorCode),
    );
    final convErrorLabel = failureKindLabel(
      l10n,
      hippocampusFailureKind(convErrorCode),
    );

    final String phase;
    if (isRecording) {
      // ⚠️ **「听到你说话」**是 VAD 说的 ⇒ ⇒ 不是「在录」的同义反复。
      phase = _heard ? l10n.longConversationHeard : l10n.longConversationRecording;
    } else if (transcribing) {
      phase = l10n.longConversationTranscribing;
    } else if (isLoading) {
      phase = l10n.longConversationThinking;
    } else {
      phase = l10n.longConversationTapToTalk;
    }

    // ⚠️ **忙**＝这一轮**还在飞**（转写中／等回答）⇒ ⇒ 大钮**禁用** ⇒ ⇒
    // 不会开出两轮。⚠️ **朗读不算忙** ⇒ ⇒ 朗读途中照样能点（打断）。
    final busy = transcribing || isLoading;

    return Container(
      decoration: BoxDecoration(
        color: theme.inputDecorationTheme.fillColor ?? scheme.surface,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(
          color: scheme.outlineVariant.withValues(alpha: 0.6),
        ),
      ),
      padding: const EdgeInsets.fromLTRB(4, 8, 4, 8),
      child: Row(
        children: [
          // ⚠️ **附件照常能传** —— 与打字那条**同一份**按钮与回调。
          AttachmentPlusButton(
            enabled: canAttach && !busy,
            galleryLabel: l10n.gallery,
            fileLabel: l10n.file,
            photoLabel: l10n.takePhoto,
            onPickImage: widget.onPickImage,
            onPickFile: widget.onPickFile,
            onTakePhoto: widget.onCaptureImage,
          ),
          const SizedBox(width: 4),
          _buildMicButton(
            scheme,
            isRecording: isRecording,
            busy: busy,
            label: isRecording ? l10n.longConversationEnd : l10n.longConversation,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: convErrorLabel == null
                ? Text(
                    // ⚠️ **失败要说真话** —— 相机那一档的失败（相机被监控占着等）
                    // **只有这一格**会显示 ⇒ ⇒ 不许把它吞成「没反应」。
                    //
                    // ⚠️ **没有码 ⇒ ⇒ 保留老句子**（一个字符都不改）⇒ ⇒ 零破坏面。
                    convError ?? phase,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: convError != null
                          ? scheme.error
                          : (isRecording ? scheme.primary : scheme.onSurfaceVariant),
                      fontWeight: FontWeight.w500,
                    ),
                  )
                : Column(
                    // ⚠️ **按族分因**（2026-12-03）—— 族文案**一行** ＋
                    // 原文**一行**（说真话：原始错误不许被吃掉）⇒ ⇒ 与记忆面／
                    // 任务面**同一个形状**。
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        convErrorLabel,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: scheme.error,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                      if (convError != null)
                        Text(
                          convError,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: scheme.error,
                          ),
                        ),
                    ],
                  ),
          ),
          // ⚠️ **视频对话** —— 开摄像头出流 ⇒ ⇒ 端脑看得见 ⇒ ⇒ 与打字那条
          // **同一个能力**（同一份 toggleCamera）⇒ ⇒ 一份实现。
          IconButton(
            onPressed: _onToggleVideo,
            icon: Icon(
              videoOn ? Icons.videocam : Icons.videocam_outlined,
              color: videoOn ? scheme.primary : null,
            ),
            tooltip: l10n.longConversationVideo,
          ),
          IconButton(
            onPressed: _onExit,
            icon: const Icon(Icons.keyboard),
            tooltip: l10n.longConversationEnd,
          ),
        ],
      ),
    );
  }

  /// **大圆钮** —— 点一下开始、再点一下结束（**说完自动停**由 VAD 那一路接管）。
  Widget _buildMicButton(
    ColorScheme scheme, {
    required bool isRecording,
    required bool busy,
    required String label,
  }) {
    return Semantics(
      button: true,
      label: label,
      child: GestureDetector(
        onTap: busy ? null : _onTapMic,
        child: Container(
          width: 48,
          height: 48,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            // ⚠️ **红＝在录**（不是「危险」）⇒ ⇒ 与「删除」的语义不撞。
            color: isRecording ? scheme.error : scheme.primary,
          ),
          child: busy
              ? Padding(
                  padding: const EdgeInsets.all(14),
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: scheme.onPrimary,
                  ),
                )
              : Icon(
                  isRecording ? Icons.stop : Icons.mic,
                  color: scheme.onPrimary,
                ),
        ),
      ),
    );
  }
}