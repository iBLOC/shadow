import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../generated/l10n/app_localizations.dart';
import '../../providers/chat_provider.dart';
import '../../providers/conversation_mode_provider.dart';
import '../../services/hippocampus/hippocampus_error_code.dart';
import '../../services/encephalon/encephalon_mobile_provider.dart';
import '../../providers/companion_loop_provider.dart';
import '../../utils/failure_kind.dart';
import 'avatar_face.dart';
import 'chat_input_attachments.dart';
import 'companion_mode_exit.dart';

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
/// ⇒ ⇒ **视频对话照常能开**（开摄像头出流 ⇒ ⇒ 大脑看得见 ⇒ ⇒ 消息流上方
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
/// ## 端点：**客户端 VAD**（大脑是通用 AG-UI 服务 ⇒ ⇒ 大脑零改动）
///
/// ⚠️ 真振幅从**原生 RMS**来（录制循环就地算）⇒ ⇒ 客户端判「说完」⇒ ⇒
/// **说完自动停** ⇒ ⇒ 不需要用户手动点停。
///
/// ⚠️ **不许拿伪造的振幅判** ⇒ ⇒ 以前那条流是 `elapsed % 1000` 造的假波形
/// ⇒ ⇒ 现在是真的（见 `PcmAudioRecorder.computeRms` ＋ `audioAmplitudeStream`）。
class LongConversationBar extends ConsumerStatefulWidget {
  /// 附件：相册（与打字那条**同一份**回调）。
  final VoidCallback? onPickImage;

  /// 附件：文件。
  final VoidCallback? onPickFile;

  /// 附件：拍照（走内建相机叠加层 ⇒ ⇒ 拍完原地进附件）。
  final VoidCallback? onCaptureImage;

  const LongConversationBar({
    super.key,
    this.onPickImage,
    this.onPickFile,
    this.onCaptureImage,
  });

  @override
  ConsumerState<LongConversationBar> createState() =>
      _LongConversationBarState();
}

class _LongConversationBarState extends ConsumerState<LongConversationBar> {
  /// **陪伴回路**（麦克风常开 ⇒ ⇒ VAD 切句 ⇒ ⇒ 交出去 ⇒ ⇒ 自动续听）。
  ///
  /// ⚠️ **端点判定归它** —— 客户端那套振幅启发式**退役**（真 VAD 在大脑那档）
  /// ⇒ ⇒ 「这句话说完没有」不再是我们猜的 ⇒ ⇒ 一份实现。
  late final CompanionLoopNotifier _loop;

  /// **进陪伴过没** —— 用来把「刚进来那一帧（麦还没开）」与「**暂停**了」
  /// 分开 ⇒ ⇒ 不许闪一下「已暂停」（那是假的）。
  bool _started = false;

  @override
  void initState() {
    super.initState();
    // ⚠️ **进陪伴** —— 麦克风**常开** ⇒ ⇒ 这一条从这儿起就是「一直在听」
    // ⇒ ⇒ 这才是「陪伴」（旧行为是「点一下录一句」⇒ ⇒ 那是语音输入）。
    _loop = ref.read(companionLoopProvider.notifier);
    // ⚠️ **不许在建树期间改 provider**（Riverpod 明令）⇒ ⇒ 推到**下一帧**。
    // ⇒ ⇒ 判据红过一次：这一句放在 initState 里直接改态 ⇒ ⇒ 整族判据连坐红。
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _started = true;
      unawaited(_loop.start());
    });
  }

  @override
  void dispose() {
    // ⚠️ **退陪伴** —— 关麦、停回路 ⇒ ⇒ 不许把麦留在后台开着。
    // ⇒ ⇒ **只关麦、不落态**（`shutdown`）⇒ ⇒ 卸载途中落态会通知一个
    // ⇒ ⇒ **已经拆掉**的界面 ⇒ ⇒ Flutter 断言崩（判红过一次）。
    //
    // ⚠️ **还要推到微任务** —— Riverpod 明令「不许在 widget 生命周期里改
    // ⇒ ⇒ provider」（dispose 也算）⇒ ⇒ 关麦要改 chat provider 的态
    // ⇒ ⇒ ⇒ ⇒ 推到生命周期之外（判红过一次）。
    unawaited(Future<void>.microtask(_loop.shutdown));
    super.dispose();
  }

  /// 点那枚大钮 —— **暂停／继续**陪伴。
  ///
  /// ⚠️ **为什么不是「开始录／再点一次发」** —— 那是**语音输入**那一族
  /// ⇒ ⇒ 陪伴态里麦克风**常开** ⇒ ⇒ 这枚钮只剩「先别听」这一个动作
  /// ⇒ ⇒ 用户想让机器闭嘴时能闭嘴。
  Future<void> _onTapMic() async {
    if (_loop.phase == CompanionPhase.idle) {
      await _loop.resume();
      return;
    }
    await _loop.pause();
  }

  /// **退出长对话** ⇒ ⇒ 换回打字输入框 ⇒ ⇒ 对话内容**留在原处**。
  Future<void> _onExit() async {
    // ⚠️ **走那一份**（2026-12-19 这一刀）⇒ ⇒ 失败说真话、异常不外泄、
    // ⇒ ⇒ 且**一定**翻回打字态（不许把人卡在陪伴模式里）。
    await exitCompanionMode(ref);
  }

  /// **切换视频对话**（开／关摄像头出流）⇒ ⇒ 大脑**看得见**。
  Future<void> _onToggleVideo() async {
    await ref.read(conversationModeProvider.notifier).toggleCamera();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    // ⚠️ **陪伴回路的阶段面** —— 端点判定归**大脑那档真 VAD** ⇒ ⇒ 界面不许
    // 自己演「说到哪儿了」⇒ ⇒ 这一格是**唯一**的真源。
    final loop = ref.watch(companionLoopProvider);
    // ⚠️ **麦克风那一格用回路的阶段**（唯一真源）—— 不再 watch
    // ⇒ ⇒ `chatProvider.isRecordingAudio` ⇒ ⇒ 那一格在**界面卸载时**
    // ⇒ ⇒ 会被通知 ⇒ ⇒ 通知一个已拆掉的界面 ⇒ ⇒ 断言崩（判红过一次）。
    final isRecording =
        loop.phase == CompanionPhase.listening ||
        loop.phase == CompanionPhase.hearing;
    final canAttach = ref.watch(
      chatProvider.select((s) => s.canChat && !s.isLoading),
    );
    final videoOn = ref.watch(
      conversationModeProvider.select((s) => s.videoState != VideoState.off),
    );
    final convError = ref.watch(
      conversationModeProvider.select((s) => s.errorMessage),
    );
    // ⚠️ **回路自己的失败**（麦克风没开起来／VAD 打不通）⇒ ⇒ **要说真话**
    // ⇒ ⇒ 不许吞成「在听」（那会静默失灵）。
    final loopError = loop.error;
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
    if (loop.phase == CompanionPhase.hearing) {
      // ⚠️ **「听到你说话」**是**真 VAD**说的 ⇒ ⇒ 不是「在录」的同义反复。
      phase = l10n.longConversationHeard;
    } else if (loop.phase == CompanionPhase.sending) {
      phase = l10n.longConversationTranscribing;
    } else if (loop.phase == CompanionPhase.waiting) {
      phase = l10n.longConversationThinking;
    } else if (loop.phase == CompanionPhase.listening) {
      // ⚠️ **陪伴态里麦克风是常开的** ⇒ ⇒ **不需要**「点一下才录」⇒ ⇒
      // 旧句子「点按说话，说完再点一次」描述的是**另一种交互**（语音输入）
      // ⇒ ⇒ 在陪伴模式里说那句话＝**说错了** ⇒ ⇒ 换成陪伴口径。
      phase = l10n.companionModeIdle;
    } else if (_started) {
      // ⚠️ **暂停** ⇒ ⇒ 麦克风**确实**关着 ⇒ ⇒ 说「暂停」而不是「在听」
      // ⇒ ⇒ 说「在听」就是撒谎（失败长得像成功那一族）。
      phase = l10n.companionModePaused;
    } else {
      // ⚠️ **还没开麦**（刚进来那一帧）⇒ ⇒ 不许闪一下「已暂停」（那是假的）。
      phase = l10n.companionModeStarting;
    }

    // ⚠️ **忙**＝这一轮**还在飞**（交出去中／等回答）⇒ ⇒ 大钮**禁用** ⇒ ⇒
    // 不会开出两轮。
    final busy =
        loop.phase == CompanionPhase.sending ||
        loop.phase == CompanionPhase.waiting;

    // ⚠️ **大钮那一句** —— 它 toggle 的是「**暂停**／**继续**」⇒ ⇒ 标签必须
    // 说**这一个动作** ⇒ ⇒ 旧标签写的是「结束长对话」⇒ ⇒ 与真实动作对不上
    // ⇒ ⇒ 「结束」是**退出陪伴**（右上角那枚头像／键盘钮），不是这一枚。
    final micLabel = busy
        ? l10n.companionModeBusy
        : (isRecording ? l10n.companionModePause : l10n.companionModeResume);

    // ⚠️ **大脑那一格**（2026-12-13「陪伴模式页面分析」那一刀）——
    // 陪伴模式**自动**把话交出去 ⇒ ⇒ 大脑不在服务时**用户说的话送不出去**
    // ⇒ ⇒ 不许拿「我在听」顶着 ⇒ ⇒ 那一格要说真话（失败长得像成功那一族）。
    //
    // ⚠️ **打字那条为什么没这一格**：发消息**要用户按一下**⇒ ⇒ 那一次失败
    // ⇒ ⇒ 错误横幅会替它说话（`chatBrainNotReady`）⇒ ⇒ 陪伴模式这一格
    // ⇒ ⇒ **没有那一下** ⇒ ⇒ 不说就等于「说了话没人接」。
    final brain = ref.watch(encephalonMobileProvider);
    // ⚠️ **判据在纯函数里**（`companionBrainDown`）⇒ ⇒ 「停了有两种」那个
    // ⇒ ⇒ 坑只有一处 ⇒ ⇒ 单测也能直接打它。
    final brainDown = companionBrainDown(
      brainFailed: brain.status == EncephalonMobileStatus.error,
      brainStopped: brain.status == EncephalonMobileStatus.stopped,
      brainStoppedByUser: brain.stoppedByUser,
    );
    final String? brainMessage = switch (brainDown) {
      CompanionBrainDown.none => null,
      CompanionBrainDown.stoppedByUser => l10n.companionModeBrainStopped,
      CompanionBrainDown.failed => l10n.companionModeBrainFailed(
        brain.errorMessage ?? l10n.encephalonStatusError,
      ),
    };

    // ⚠️ **失败清单**（2026-12-19 这一刀）—— 相机 ＋ 回路 ＋ 大脑 ⇒ ⇒
    // ⇒ ⇒ **互不吞** ⇒ ⇒ 哪一格失败都说真话 ⇒ ⇒ 界面**不再**只剩一句
    // ⇒ ⇒ 「相机不可用」而把「麦克风哑了」藏起来。
    final errorLines = <String>[
      ?convErrorLabel,
      ?convError,
      ?loopError,
      ?brainMessage,
    ];

    return Column(
      mainAxisSize: MainAxisSize.min,
      // ⚠️ **与下面那一条同宽** ⇒ ⇒ 标识条不会比条窄一截（视觉齐平）。
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // ⚠️ **陪伴模式的标识条** —— 头像 ＋「陪伴模式」＋ 回合数
        // ⇒ ⇒ 进陪伴模式以后，界面上**明写**这一格 ⇒ ⇒ 用户不用猜。
        _CompanionModeHeader(
          turns: loop.turns,
          label: l10n.companionMode,
          turnsLabel: l10n.companionModeTurns,
        ),
        const SizedBox(height: 6),
        Container(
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
                label: micLabel,
              ),
              const SizedBox(width: 10),
              Expanded(
                // ⚠️ **失败要一句一行，互不吞**（2026-12-19 这一刀）—— 这一格
                // ⇒ ⇒ 以前是 `anyError ?? brainMessage ?? phase` ⇒ ⇒
                // ⇒ ⇒ **只有一句** ⇒ ⇒ 相机那一处错一存在 ⇒ ⇒ 「麦克风哑了」
                // ⇒ ⇒ 「VAD 打不通」「大脑没在服务」**三样全被吞掉** ⇒ ⇒ 界面
                // ⇒ ⇒ 写着「相机不可用」⇒ ⇒ 而陪伴模式其实**已经失聪**
                // ⇒ ⇒ ⇒ 失败长得像成功。
                // ⇒ ⇒ 而且**有族码**的那条分支里**只**画了相机 ⇒ ⇒ 连回路
                // ⇒ ⇒ 自己的失败**都不显示**。
                // ⇒ ⇒ 现在**逐句列出**（族文案 ＋ 原文 ＋ 回路 ＋ 大脑）。
                child: errorLines.isEmpty
                    ? Text(
                        phase,
                        // ⚠️ **窄屏不许把话截断**（2026-12-13 页面分析）⇒ ⇒ 两行
                        // ⇒ ⇒ 320dp 屏上「我在听 —— 你说完我就回」不会被砍成
                        // ⇒ ⇒ 「我在听 —— 你说…」⇒ ⇒ 大钮是 48px ⇒ ⇒ 两行放得下。
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: isRecording
                              ? scheme.primary
                              : scheme.onSurfaceVariant,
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
                          for (int i = 0; i < errorLines.length; i++)
                            Padding(
                              padding: EdgeInsets.only(
                                bottom: i == errorLines.length - 1 ? 0 : 2,
                              ),
                              child: Text(
                                errorLines[i],
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: theme.textTheme.bodyMedium?.copyWith(
                                  color: scheme.error,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ),
                        ],
                      ),
              ),
              // ⚠️ **视频对话** —— 开摄像头出流 ⇒ ⇒ 大脑看得见 ⇒ ⇒ 与打字那条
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
                // ⚠️ **口径对齐**（2026-12-13）—— 它退出的是**陪伴模式**⇒ ⇒
                // ⇒ ⇒ tooltip 不许还说「结束长对话」⇒ ⇒ 界面上**一处叫法**。
                tooltip: l10n.companionModeEnd,
              ),
            ],
          ),
        ),
      ],
    );
  }

  /// **大圆钮** —— 点一下开始、再点一下结束（**说完自动停**由 VAD 那一路接管）。
  Widget _buildMicButton(
    ColorScheme scheme, {
    required bool isRecording,
    required bool busy,
    required String label,
  }) {
    return Tooltip(
      // ⚠️ **同行另外两枚（视频／键盘）都有 tooltip** ⇒ ⇒ 大钮没有就是
      // ⇒ ⇒ **不一致** ⇒ ⇒ 补上（2026-12-13 页面分析）。
      message: label,
      // ⚠️ **语义标签只给一处** —— 下面那个 `Semantics` 已经带了 label
      // ⇒ ⇒ Tooltip 再带一份 ⇒ ⇒ 读屏念两遍。
      excludeFromSemantics: true,
      child: Semantics(
        button: true,
        enabled: !busy,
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
      ),
    );
  }
}

/// **陪伴模式的标识条** —— 「现在在陪伴模式」的**明示**。
///
/// ⚠️ **为什么要有它**（2026-12-13 用户逐字：「用头像图标代替右上角的电话
/// 图标作为陪伴模式的logo」）⇒ ⇒ 头像不只当**入口**，也当**这一格的 logo**
/// ⇒ ⇒ 进陪伴模式以后，界面上有一处**明写「陪伴模式」**的地方 ⇒ ⇒ 用户
/// 不用去猜「我现在是不是在陪伴模式」。
///
/// ⚠️ **回合数在这一行** —— 「已经陪了几轮」是陪伴模式**最有价值的一格**
/// （多轮正是它与「发一条」的分界）⇒ ⇒ 而它原先**界面上根本没有**。
class _CompanionModeHeader extends StatelessWidget {
  const _CompanionModeHeader({
    required this.turns,
    required this.label,
    required this.turnsLabel,
  });

  /// **已经交出去几轮**（陪伴回路那一格的真源）。
  final int turns;

  /// 「陪伴模式」那一句。
  final String label;

  /// 「第 N 轮」那一句（带占位符）。
  final String Function(int) turnsLabel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Padding(
      padding: const EdgeInsets.fromLTRB(8, 0, 6, 0),
      child: Row(
        children: [
          // ⚠️ **同一张脸** —— 与 AppBar 右上角那枚**同一张** ⇒ ⇒ 用户一眼
          // 认得出「这就是陪伴模式」。
          ExcludeSemantics(child: AvatarFace(size: 20, label: label)),
          const SizedBox(width: 6),
          Text(
            label,
            style: theme.textTheme.labelMedium?.copyWith(
              color: scheme.primary,
              fontWeight: FontWeight.w600,
            ),
          ),
          const Spacer(),
          // ⚠️ **一轮都还没交出去 ⇒ ⇒ 不许显示「第 0 轮」** ⇒ ⇒ 那不是信息，
          // 是噪音 ⇒ ⇒ 陪过一轮才出现。
          if (turns > 0)
            Text(
              turnsLabel(turns),
              style: theme.textTheme.labelSmall?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
            ),
        ],
      ),
    );
  }
}
