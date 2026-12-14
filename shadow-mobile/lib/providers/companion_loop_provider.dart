import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../asr_engine.dart';
import '../l10n/current_l10n.dart';
import '../services/companion_vad.dart';
import 'chat_provider.dart';

/// **陪伴回路走到哪一步了**。
enum CompanionPhase {
  /// 不在陪伴态。
  idle,

  /// **麦克风开着，在听**（这一格才是「陪伴」与「发一条」的分界）。
  listening,

  /// **VAD 说「有人在说」**。
  hearing,

  /// **正在把这一句交出去**。
  sending,

  /// **交出去了，这一轮还在走**（等回复）。
  waiting,
}

/// **陪伴回路的状态**。
class CompanionLoopState {
  final CompanionPhase phase;

  /// **已经交出去几轮** —— 「多轮」那一格的真源（不是「发了几条消息」）。
  final int turns;

  /// 上一句切出来的**起点**（秒）—— 留证据。
  final double? lastStartSec;

  /// 上一句切出来的**终点**（秒）—— 留证据。
  final double? lastEndSec;

  /// **失败要说真话** —— 麦克风没开起来／VAD 那张面打不通，都在这儿。
  final String? error;

  const CompanionLoopState({
    this.phase = CompanionPhase.idle,
    this.turns = 0,
    this.lastStartSec,
    this.lastEndSec,
    this.error,
  });

  CompanionLoopState copyWith({
    CompanionPhase? phase,
    int? turns,
    Object? lastStartSec = _omit,
    Object? lastEndSec = _omit,
    Object? error = _omit,
  }) {
    return CompanionLoopState(
      phase: phase ?? this.phase,
      turns: turns ?? this.turns,
      lastStartSec: identical(lastStartSec, _omit)
          ? this.lastStartSec
          : lastStartSec as double?,
      lastEndSec: identical(lastEndSec, _omit)
          ? this.lastEndSec
          : lastEndSec as double?,
      error: identical(error, _omit) ? this.error : error as String?,
    );
  }
}

/// **「没传」的哨兵** —— 让 `copyWith` 能**显式**把某格置空。
class _CopyWithOmit {
  const _CopyWithOmit();
}

const _omit = _CopyWithOmit();

/// **陪伴模式下「大脑没在服务」有哪几档**（2026-12-13「页面分析」那一刀）。
enum CompanionBrainDown {
  /// 大脑在服务（**或还没到那一步**）—— 不出声。
  none,

  /// 大脑**没能起来**（启动失败）—— 原因带原话。
  failed,

  /// **用户喊停过**大脑 —— 要用户自己去把它开起来。
  stoppedByUser,
}

/// **判「大脑没在服务」**（纯函数 ⇒ ⇒ 单测能直接打它 ⇒ ⇒ 不引任何依赖）。
///
/// ⚠️ **「停了」有两种**（那一族的老坑）—— `stopped` **也是初始态**
/// （App 刚起来、大脑还没拉起来）⇒ ⇒ 光看「状态是 stopped」⇒ ⇒ 一进陪伴
/// ⇒ ⇒ 就说「大脑被停掉了」⇒ ⇒ 那是**撒谎**（失败长得像成功那一族）
/// ⇒ ⇒ 「用户喊停过」必须**单独**看（`brainStopped && brainStoppedByUser`）。
///
/// ⚠️ **为什么这一格值得有** —— 陪伴模式**自动**把话交出去 ⇒ ⇒ 大脑不在
/// ⇒ ⇒ 用户说的话**送不出去**⇒ ⇒ 而界面上还写着「我在听」⇒ ⇒ 那就是
/// ⇒ ⇒ **失败长得像成功**。
CompanionBrainDown companionBrainDown({
  required bool brainFailed,
  required bool brainStopped,
  required bool brainStoppedByUser,
}) {
  if (brainFailed) return CompanionBrainDown.failed;
  if (brainStopped && brainStoppedByUser) {
    return CompanionBrainDown.stoppedByUser;
  }
  return CompanionBrainDown.none;
}

/// **陪伴回路** —— 「麦克风常开 ⇒ ⇒ VAD 切句 ⇒ ⇒ 交出去 ⇒ ⇒ 回到聆听」。
///
/// ## 它与「点按说话」那一族的分界
///
/// ⚠️ 旧那条是「点一下开始录、说完（或再点一下）发一条」⇒ ⇒ **一句一条**
/// ⇒ ⇒ 那是**语音输入**，不是**陪伴**。
/// ⇒ ⇒ 这一份的承重判据是「**这一轮走完之后，麦克风自己又开了**」
/// ⇒ ⇒ ⇒ **多轮**那一格（`turns`）是它的真源。
///
/// ## 为什么端点判定交给**端脑那档 VAD**
///
/// ⇒ ⇒ 见 `services/companion_vad.dart` 的口径（真图，不是客户端启发式）。
///
/// ## 为什么要**等这一轮走完**才开麦
///
/// ⚠️ 手机**同时**放声音和收声音 ⇒ ⇒ 麦克风开着的时候若正在朗读 ⇒ ⇒
/// ⇒ ⇒ 录进去的是**自己的朗读**（回声）⇒ ⇒ 用户说的话被吞掉
/// ⇒ ⇒ **失败长得像成功**。
class CompanionLoopNotifier extends StateNotifier<CompanionLoopState> {
  /// **开麦** —— 成功 ⇒ ⇒ true。
  final Future<bool> Function() openMic;

  /// **关麦**（这一轮交出去之前 ⇒ ⇒ 先关 ⇒ ⇒ 不录自己的朗读）。
  final Future<void> Function() closeMic;

  /// **把这一句交出去** —— 返回**成没成**；
  /// ⇒ ⇒ 这个 Future **在这一轮走完时才 resolve**（等回复）。
  final Future<bool> Function(Uint8List pcm) sendUtterance;

  /// **等朗读播完**（可注入）—— 麦克风 reopen **之前** ⇒ ⇒ 必经。
  ///
  /// ⚠️ **为什么单独一条缝** —— 手机**同时**放声音和收声音 ⇒ ⇒ 没有回声
  /// ⇒ ⇒ 消除 ⇒ ⇒ 「回复到了但朗读还在放」⇒ ⇒ 麦克风一开 ⇒ ⇒ 录进去的
  /// ⇒ ⇒ 是 **agent 自己的朗读** ⇒ ⇒ 下一轮把 agent 的话当成用户的话。
  /// ⇒ ⇒ 这一格是那道防线的**唯一**所在地 ⇒ ⇒ 必须**能判**（缝从缝里进来）。
  final Future<void> Function()? awaitPlayback;

  /// **端点判定**（纯 ⇒ ⇒ 可注入假时钟与假 VAD）。
  final CompanionEndpointWatcher watcher;

  /// **已经交出去几轮**（公开读法）—— 「多轮」那一格的真源。
  int get turns => state.turns;

  /// **上一句的区间**（公开读法，秒）—— 留证据。
  double? get lastStartSec => state.lastStartSec;

  /// **上一句的区间**（公开读法，秒）—— 留证据。
  double? get lastEndSec => state.lastEndSec;

  /// **当前阶段**（公开读法）—— ⚠️ `StateNotifier.state` 是 protected
  /// ⇒ ⇒ 外面（界面／判据）不许碰 ⇒ ⇒ 这里给一个**公开**的读法。
  CompanionPhase get phase => state.phase;

  /// **失败那一句**（公开读法）—— 与 [phase] 同一个道理 ⇒ ⇒ 「失败要说真话」
  /// ⇒ ⇒ 不许只落成「在听」。
  String? get error => state.error;

  bool _running = false;

  /// **不许重入** —— 一次只问一个 VAD（两个并发 ⇒ ⇒ 两份切口 ⇒ ⇒ 乱）。
  bool _polling = false;

  CompanionLoopNotifier({
    required CompanionVadProbe probe,
    required this.openMic,
    required this.closeMic,
    required this.sendUtterance,
    this.awaitPlayback,
    CompanionEndpointWatcher? watcher,
  }) : watcher = watcher ?? CompanionEndpointWatcher(probe: probe),
       super(const CompanionLoopState());

  /// **进陪伴** —— 麦克风常开。
  Future<bool> start() async {
    if (_running) return true;
    if (!mounted) return false;
    state = state.copyWith(phase: CompanionPhase.listening, error: null);
    final ok = await openMic();
    if (!ok) {
      // ⚠️ **失败要说真话** —— 麦克风没开起来却显示「在听」⇒ ⇒ 失败长得像成功。
      state = state.copyWith(
        phase: CompanionPhase.idle,
        // ⚠️ **走 l10n**（2026-12-13）—— 以前这里写死中文 ⇒ ⇒ 英文界面下
        // ⇒ ⇒ 陪伴模式的失败**念出来是中文** ⇒ ⇒ 说真话也要说对语言的真话。
        error: currentL10n().companionModeMicStartFailed,
      );
      return false;
    }
    _running = true;
    state = state.copyWith(phase: CompanionPhase.listening, error: null);
    return true;
  }

  /// **暂停**（用户想让机器闭嘴）—— 关麦，但**还能再开**。
  ///
  /// ⚠️ **与 [stop] 今天同一条动作** —— 「暂停」与「退出陪伴」的差别只在
  /// 界面那一格 ⇒ ⇒ 今天不造第二份实现 ⇒ ⇒ 同一个动作。
  Future<void> pause() => stop();

  /// **继续**（把麦再开起来）—— 开不起来**要说真话**。
  Future<void> resume() async {
    if (_running) return;
    await start();
  }

  /// **关掉**（界面卸载时用）—— 关麦，但**不落态**。
  ///
  /// ⚠️ **为什么不落态**：界面卸载之后那一格**已经没人看了** ⇒ ⇒ 落态会
  /// ⇒ ⇒ 通知一个**已经拆掉**的界面 ⇒ ⇒ Flutter 断言崩（判红过一次：
  /// ⇒ ⇒ 『_lifecycleState != _ElementLifecycle.defunct』）。
  Future<void> shutdown() async {
    _running = false;
    try {
      await closeMic();
    } catch (_) {
      // ⚠️ **卸载途中什么都可能已经没了** ⇒ ⇒ 不许在这里炸。
    }
  }

  /// **退陪伴** —— 关麦、停回路。
  ///
  /// ⚠️ **已经 dispose 就不许再落态** —— 界面卸载与 provider 销毁**谁先谁后**
  /// ⇒ ⇒ 不确定 ⇒ ⇒ 落态会抛「Tried to use … after dispose」⇒ ⇒ 直接挡掉。
  Future<void> stop() async {
    _running = false;
    await closeMic();
    if (!mounted) return;
    state = state.copyWith(phase: CompanionPhase.idle);
  }

  /// **麦克风的 PCM 往这儿送**（逐块）。
  void handleChunk(Uint8List chunk) {
    if (!_running) return;
    watcher.onChunk(chunk);
    if (!watcher.dueForPoll) return;
    unawaited(_poll());
  }

  /// **问一次 VAD** ⇒ ⇒ 有端点就交出去。
  Future<void> _poll() async {
    if (_polling) return;
    _polling = true;
    try {
      final CompanionEndpoint? endpoint;
      try {
        endpoint = await watcher.poll();
      } catch (e) {
        // ⚠️ **VAD 那一面打不通 ⇒ ⇒ 说真话**（不许静默 ⇒ ⇒ 界面还显示「在听」
        // ⇒ ⇒ 而其实端点永远判不出来 ⇒ ⇒ 陪伴模式静默失灵）。
        state = state.copyWith(
          error: currentL10n().companionModeVadFailed(e.toString()),
        );
        return;
      }
      if (endpoint == null) {
        if (watcher.hasSpeech && state.phase == CompanionPhase.listening) {
          state = state.copyWith(phase: CompanionPhase.hearing);
        }
        return;
      }
      await _deliver(endpoint);
    } finally {
      _polling = false;
    }
  }

  /// **交出这一句** ⇒ ⇒ 等这一轮走完 ⇒ ⇒ **回到聆听**。
  Future<void> _deliver(CompanionEndpoint endpoint) async {
    // ⚠️ **先关麦** ⇒ ⇒ 这一轮说话期间不录 ⇒ ⇒ 不把自己的朗读录进去。
    await closeMic();
    state = state.copyWith(phase: CompanionPhase.sending);
    // ⚠️ **交付时的证据**（真机读数看这一行）—— 区间 ＋ 字节数。
    debugPrint(
      '[CompanionLoop] 交出去第 ${state.turns + 1} 轮：'
      '${endpoint.startSec.toStringAsFixed(3)}..${endpoint.endSec.toStringAsFixed(3)} s'
      '（${endpoint.pcm.length} B）',
    );
    final ok = await sendUtterance(endpoint.pcm);
    state = state.copyWith(
      phase: CompanionPhase.waiting,
      turns: state.turns + 1,
      lastStartSec: endpoint.startSec,
      lastEndSec: endpoint.endSec,
      error: ok ? null : currentL10n().companionModeUtteranceFailed,
    );
    if (!_running) return;
    // ⚠️ **等朗读播完** —— 不然麦克风一开就录到 agent 自己的声音。
    if (awaitPlayback != null) await awaitPlayback!();
    if (!_running) return;
    // ⚠️ **回到聆听** —— 这才是「陪伴」而不是「发一条」：
    // ⇒ ⇒ 这一轮走完了 ⇒ ⇒ **麦克风自己又开了** ⇒ ⇒ 下一轮自动接上。
    final reopened = await openMic();
    state = state.copyWith(
      phase: reopened ? CompanionPhase.listening : CompanionPhase.idle,
      error: reopened ? null : currentL10n().companionModeMicResumeFailed,
    );
  }
}

/// **陪伴回路的 provider** —— 把四条缝接上**真的**那几份。
///
/// ⚠️ **缝从缝里进来** ⇒ ⇒ notifier 本身**不知道** chat provider 长什么样
/// ⇒ ⇒ 单测能用**假的**开麦／关麦／交出去把它走完。
final companionLoopProvider =
    StateNotifierProvider<CompanionLoopNotifier, CompanionLoopState>((ref) {
      final chat = ref.read(chatProvider.notifier);

      final notifier = CompanionLoopNotifier(
        probe: CompanionVadClient(
          // ⚠️ **现读** ⇒ ⇒ 大脑重启／端口变了都跟得上。
          port: () => AsrEngine.runtimeAgentPort?.call() ?? 0,
          token: () => (AsrEngine.runtimeAdminToken?.call() ?? '').trim(),
          model: 'silero-vad',
        ),
        openMic: () async {
          await chat.startAudioRecording();
          return ref.read(chatProvider).isRecordingAudio;
        },
        closeMic: () async {
          await chat.stopAudioRecording(keepAttachment: false);
        },
        // ⚠️ **等朗读播完** —— 麦克风 reopen 之前 ⇒ ⇒ 不然录进去的是**它自己的
        // ⇒ ⇒ 朗读**（手机同时放声音和收声音 ⇒ ⇒ 没有回声消除 ⇒ ⇒ 这一格是
        // ⇒ ⇒ 唯一的防线）⇒ ⇒ 不等 ⇒ ⇒ 下一轮会把 agent 的话当成用户的话。
        awaitPlayback: () async {
          // ⚠️ **等的是「这一轮真的结束了」** —— 不是「原生此刻在不在播」。
          // ⇒ ⇒ 「还在合成」那一段（原生还没出声）也算「没结束」⇒ ⇒ 麦克风
          // 不会提前开 ⇒ ⇒ 不会录进 agent 自己的朗读 ⇒ ⇒ 用户的话被吞掉。
          //
          // ⚠️ **与桌面端同形** —— 桌面端 `ttsService.isBusy()`
          // ⇒ ⇒ 两端同一契约。
          final ttsDeadline = DateTime.now().add(const Duration(seconds: 60));
          while (ref.read(ttsEngineProvider).isBusy &&
              DateTime.now().isBefore(ttsDeadline)) {
            await Future<void>.delayed(const Duration(milliseconds: 150));
          }
        },
        sendUtterance: (pcm) async {
          final lobe = ref.read(chatProvider).activeConversationAgent;
          final result = await ref
              .read(asrEngineProvider)
              .transcribe(pcm, lobe: lobe);
          if (!result.ok) return false;
          final text = result.text ?? '';
          if (text.isEmpty) return false;
          // ⚠️ **等这一轮真的走完（含朗读）** ⇒ ⇒ 等的是「它自己这一轮」⇒ ⇒
          // 不是「全局有没有人在忙」⇒ ⇒ 不会等错、不会提前开麦。
          //
          // ⚠️ **为什么必须 await** —— 以前是「发起 + 轮询 isLoading」⇒ ⇒ 那个
          // 轮询在 `closeTurn`（= isLoading 变假）那一刻就放行 ⇒ ⇒ 而朗读的
          // **合成**恰恰从那一刻才开始 ⇒ ⇒ 麦克风提前开 ⇒ ⇒ 要么录进 agent
          // 自己的朗读，要么 `startAudioRecording` 里的 `_ttsEngine.stop()` 把
          // **它自己刚发出去的那一轮**掐掉（epoch 作废在途合成）⇒ ⇒
          // 「回复有字没声」（失败长得像成功）。
          await ref.read(chatProvider.notifier).generateResponse(text);
          // ⚠️ **兜底**：万一这一轮被排进了队列（`generateResponse` 早退了）⇒ ⇒
          // ⇒ 等它真的跑完（上限照旧 180 秒）⇒ ⇒ 别在它还在跑的时候开麦。
          final endDeadline = DateTime.now().add(const Duration(seconds: 180));
          while ((ref.read(chatProvider).isLoading ||
                  ref.read(chatProvider).turn.queue.isNotEmpty) &&
              DateTime.now().isBefore(endDeadline)) {
            await Future<void>.delayed(const Duration(milliseconds: 150));
          }
          return true;
        },
      );

      // ⚠️ **麦克风的 PCM 往回路里送**（一份真源 ⇒ ⇒ 别在别处再造一份「振幅」）。
      chat.setAudioChunkCallback(notifier.handleChunk);

      ref.onDispose(() {
        chat.setAudioChunkCallback(null);
        // ⚠️ **只关麦、不落态**（provider 销毁时那一格已经没人看了）
        // ⇒ ⇒ 且**推到微任务**（销毁途中改别的 provider 也会被 Riverpod 拦）。
        unawaited(Future<void>.microtask(notifier.shutdown));
      });

      return notifier;
    });
