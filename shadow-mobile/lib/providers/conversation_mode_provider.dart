import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../services/audio_ws_service.dart';
import '../services/video_frame_collector.dart';
import '../services/prefrontal_client.dart';
import '../services/visual_snapshot_pusher.dart';
import '../l10n/current_l10n.dart';
import 'encephalon_provider.dart';

enum ConversationMode { message, conversation }

/// **长对话的阶段**。
///
/// ⚠️ **今天它说的是「这一轮还在飞没」**（`processing` ＝ 转写 → 生成 →
/// 朗读还没走完）⇒ ⇒ 「录音中」那一格**不靠它** ⇒ ⇒ 那一格的真相在
/// `ChatState.isRecordingAudio`（麦克风开没开）⇒ ⇒ 两件事各有一个真源
/// ⇒ ⇒ 不许一份事实写两处。
///
/// ⚠️ `listening` / `recording` / `speaking` 三个值目前**没有活写者**
/// ⇒ ⇒ 它们是给那条**死掉的 WS 音频腿**留的位置（大脑侧压根没有
/// `/api/sessions/{id}/audio` 那条路由）⇒ ⇒ 留着不碍事，但**不许**拿它们
/// 当「界面现在是什么态」的判据。
enum VoiceState { idle, listening, recording, processing, speaking }

enum VideoState { off, on, streaming }

class ConversationState {
  final ConversationMode mode;
  /// **长对话这一轮还在飞没**（`processing`）—— 长对话的阶段面。
  ///
  /// ⚠️ 「录音中」**不在这里** ⇒ ⇒ 那一格的真相是 `ChatState.isRecordingAudio`
  /// ⇒ ⇒ 「麦克风开着」与「这一轮在飞」是**两件事**，各有一个真源。
  final VoiceState voiceState;
  final VideoState videoState;
  final bool isMirrored;
  final String? errorMessage;

  /// ⚠️ **那枚机器码**（海马体面：**字符串**族码，2026-12-03）——
  /// 给机器看的那一枚。
  ///
  /// ⚠️ **并列字段**（不替换 `errorMessage`）⇒ ⇒ 既有读法全不受影响。
  /// ⚠️ 解不出 ⇒ ⇒ `null`（**不编码**）⇒ ⇒ 「没有机器码」与「机器码是空串」是两件事。
  final String? errorCode;

  final String? sessionId;

  const ConversationState({
    this.mode = ConversationMode.message,
    this.voiceState = VoiceState.idle,
    this.videoState = VideoState.off,
    this.isMirrored = true,
    this.errorMessage,
    this.errorCode,
    this.sessionId,
  });

  ConversationState copyWith({
    ConversationMode? mode,
    VoiceState? voiceState,
    VideoState? videoState,
    bool? isMirrored,
    Object? errorMessage = _omit,
    Object? errorCode = _omit,
    String? sessionId,
  }) {
    return ConversationState(
      mode: mode ?? this.mode,
      voiceState: voiceState ?? this.voiceState,
      videoState: videoState ?? this.videoState,
      isMirrored: isMirrored ?? this.isMirrored,
      // ⚠️⚠️ **哨兵**（2026-12-03）—— 以前写的是 `errorMessage: errorMessage`
      // ⇒ ⇒ 任何一次**没提 errorMessage** 的更新都把错误**清成 null**
      // ⇒ ⇒ 「相机被监控占着」那一格**下一次语音状态更新就没了**
      // ⇒ ⇒ 用户以为相机好了 ⇒ ⇒ **失败长得像成功**（同 `MemoryState` 那一族）。
      errorMessage: identical(errorMessage, _omit)
          ? this.errorMessage
          : errorMessage as String?,
      // ⚠️ **哨兵**（同 `errorMessage` 那一格）—— 码**跟着错误一起清**
      // ⇒ ⇒ 「旧码留在新错误旁边」也不许（说错因）。
      errorCode: identical(errorCode, _omit)
          ? this.errorCode
          : errorCode as String?,
      sessionId: sessionId ?? this.sessionId,
    );
  }
}

/// 「**没传**」的哨兵 —— 让 `copyWith` 能**显式**把某格置空。
class _CopyWithOmit {
  const _CopyWithOmit();
}

const _omit = _CopyWithOmit();

/// **从异常对象上取那枚族码** —— 码**只从证据上取**（不许从文案里猜）
/// ⇒ ⇒ 换个文案就失效那一族，不会发生在这一刀。
///
/// ⚠️ 非那一类异常 ⇒ ⇒ `null`（**不编**）—— 「解不出」与「机器码是空串」
///    是**两件事**。
String? _sessionErrorCodeOf(Object e) =>
    e is PrefrontalApiException ? e.code : null;

/// **失败那句话**（说真话）—— 原因为空时才有那句硬编码英文兜底。
///
/// ⚠️ **为什么不用硬编码英文当主句** —— 它只说「失败了」不说「为什么」
/// ⇒ ⇒ 「没配」「没有」「不成立」「坏了」全长得一模一样 ⇒ ⇒ 分不开。
String _sessionFailureMessage(Object e) {
  final reason = e is PrefrontalApiException ? e.message : e.toString();
  if (reason.isEmpty) return 'Failed to create session';
  return reason;
}

class ConversationModeNotifier extends StateNotifier<ConversationState> {
  AudioWsService? _audioService;
  final VideoFrameCollector _videoCollector;
  final PrefrontalClient _prefrontalClient;
  /// **宿主推帧那一半**（2026-11-18 这一刀）：视频在出流时，把**最新一帧**
  /// 推进大脑的快照槽 ⇒ ⇒ 「摄像头**现在**看到了什么」那一档才有帧可问。
  ///
  /// ⚠️ **可注入**（同采集器那一路的规矩）⇒ ⇒ 单测能塞一个假的进来 ⇒ ⇒
  /// 不用真的连相机、也不用真的打大脑。
  final VisualSnapshotPusher? _snapshotPusher;
  String? _sessionId;
  final String? _baseUrl;

  StreamSubscription<AudioWsState>? _stateSubscription;
  StreamSubscription<String>? _vadSubscription;
  StreamSubscription<String>? _transcriptionSubscription;

  /// **已经收摊了没**（2026-12-18 这一刀）—— 推帧是**后台节拍**上的事
  /// ⇒ ⇒ 收摊那一刻可能**还有一帧在飞** ⇒ ⇒ 它回来以后不许再改态。
  bool _disposed = false;

  final _transcriptionController = StreamController<String>.broadcast();
  Stream<String> get transcriptionStream => _transcriptionController.stream;

  ConversationModeNotifier({
    String? sessionId,
    String? baseUrl,
    VideoFrameCollector? videoCollector,
    PrefrontalClient? prefrontalClient,
    VisualSnapshotPusher? snapshotPusher,
  })  : _sessionId = sessionId,
        _baseUrl = baseUrl,
        _videoCollector = videoCollector ?? VideoFrameCollector(),
        _prefrontalClient =
            prefrontalClient ?? PrefrontalClient(baseUrl: baseUrl),
        // ⚠️ **这条 lint（prefer_initializing_formals）在私有字段上没法用**
        // ⇒ ⇒ initializing formal 会把参数名变成 `_snapshotPusher`
        // ⇒ ⇒ **外部调不了那个名字**（私有命名参数）⇒ ⇒ 只能走公开名
        // ⇒ ⇒ 这条 info 是**故意留着**的。
        // ignore: prefer_initializing_formals
        _snapshotPusher = snapshotPusher,
        super(const ConversationState()) {
    // ⚠️ **推帧那一格的上报**（2026-12-18 这一刀）—— **推帧器是唯一知道
    // 「帧到底到没到大脑」的那一档** ⇒ ⇒ 这里把它的两声接过来 ⇒ ⇒
    // ⇒ 状态机才分得清「摄像头就绪」与「大脑真的看得见」（失败也要出声）。
    _snapshotPusher?.onDelivered = _onFrameDelivered;
    _snapshotPusher?.onFailed = _onFrameFailed;
  }

  /// **建一个会话**（语音那条腿的入场券）。
  ///
  /// ⚠️⚠️ **原因不许只进日志**（2026-12-03）—— 以前这里
  /// `catch (e) { debugPrint(...); return null; }` ⇒ ⇒ **原因被吞**
  /// ⇒ ⇒ 调用方只知道「没建起来」不知道「为什么」⇒ ⇒ 界面只能说
  /// ⇒ ⇒ 一句**硬编码英文**（`Failed to create session`）⇒ ⇒ 说不出因。
  /// 
  /// ⚠️ 现在**原样往上抛** ⇒ ⇒ 调用方（`connect`）拿得到异常对象
  /// ⇒ ⇒ ⇒ ⇒ **码**（`PrefrontalApiException.code`，海马体面那枚**字符串**族码）
  /// ⇒ ⇒ 也在异常对象上 ⇒ ⇒ **按族分因**时**不必**从文案里猜。
  Future<String?> _createSession() async {
    try {
      final session = await _prefrontalClient.createSession();
      debugPrint('ConversationModeNotifier: Created session ${session.id}');
      return session.id;
    } catch (e) {
      debugPrint('ConversationModeNotifier: Failed to create session: $e');
      rethrow;
    }
  }

  Future<bool> connect() async {
    if (_sessionId == null) {
      try {
        _sessionId = await _createSession();
      } catch (e) {
        // ⚠️ **原因与码都交出去**（2026-12-03）—— 不许只 debugPrint。
        state = state.copyWith(
          errorMessage: _sessionFailureMessage(e),
          errorCode: _sessionErrorCodeOf(e),
        );
        return false;
      }
      if (_sessionId == null) {
        state = state.copyWith(errorMessage: 'Failed to create session');
        return false;
      }
      state = state.copyWith(sessionId: _sessionId);
    }

    _audioService = AudioWsService(sessionId: _sessionId!, baseUrl: _baseUrl);

    _stateSubscription = _audioService!.stateStream.listen((wsState) {
      switch (wsState) {
        case AudioWsState.disconnected:
          state = state.copyWith(voiceState: VoiceState.idle);
          break;
        case AudioWsState.connecting:
          state = state.copyWith(voiceState: VoiceState.listening);
          break;
        case AudioWsState.connected:
          state = state.copyWith(voiceState: VoiceState.idle);
          break;
        case AudioWsState.listening:
          state = state.copyWith(voiceState: VoiceState.listening);
          break;
        case AudioWsState.speaking:
          state = state.copyWith(voiceState: VoiceState.speaking);
          break;
        case AudioWsState.error:
          state = state.copyWith(
            voiceState: VoiceState.idle,
            errorMessage: 'Audio connection error',
          );
          break;
      }
    });

    _vadSubscription = _audioService!.vadStream.listen((vadState) async {
      if (vadState == 'listening') {
        state = state.copyWith(voiceState: VoiceState.listening);
      } else if (vadState == 'speaking') {
        state = state.copyWith(voiceState: VoiceState.speaking);
        if (state.videoState == VideoState.on) {
          await _videoCollector.startCapturing();
          // ⚠️ **推帧器不在这儿启**（2026-11-18 这一刀改的）—— 它跟着
          // 「**视频开没开**」走（见 `toggleCamera`）⇒ ⇒ 因为**文字聊天**
          // 里也能问「摄像头现在看到了什么」⇒ ⇒ 那条路上**没有 VAD** ⇒ ⇒
          // 只在出流时推 ⇒ ⇒ 文字路径上大脑的槽**永远是空的**。
          state = state.copyWith(videoState: VideoState.streaming);
        }
      } else if (vadState == 'idle') {
        state = state.copyWith(voiceState: VoiceState.idle);
        if (state.videoState == VideoState.streaming) {
          await _videoCollector.stopCapturing();
          // ⚠️ **推帧器不在这儿停**（同上）—— 它跟着「视频开没开」走。
          state = state.copyWith(videoState: VideoState.on);
        }
      }
    });

    _transcriptionSubscription = _audioService!.transcriptionStream.listen((
      text,
    ) {
      _transcriptionController.add(text);
    });

    return await _audioService!.connect();
  }

  /// **长对话这一轮**的编号 —— 判「回来的那一轮还是不是这一轮」用。
  int _voiceTurn = 0;

  /// **开一轮**（录完 → 转写 → 生成 → 朗读）⇒ ⇒ 返回这一轮的号。
  ///
  /// ⚠️ **为什么要有这个号**：用户在朗读途中点麦克风（**打断**）⇒ ⇒ 上一轮
  /// 的 await 会在这一刻回来 ⇒ ⇒ 它若无条件写「空闲」⇒ ⇒ 就会把**正在录的
  /// 那一轮**盖成空闲 ⇒ ⇒ 界面说「空闲」而麦克风开着 ⇒ ⇒ 失败长得像成功。
  /// ⇒ ⇒ 回来的那一轮**号对不上** ⇒ ⇒ 不许盖。
  int beginVoiceTurn() {
    _voiceTurn++;
    state = state.copyWith(voiceState: VoiceState.processing);
    return _voiceTurn;
  }

  /// **收一轮** ⇒ ⇒ 只有「回来的还是这一轮」才回到空闲。
  void endVoiceTurn(int token) {
    if (token != _voiceTurn) return;
    state = state.copyWith(voiceState: VoiceState.idle);
  }

  /// **进对话态** —— 按住说话的那一格。
  ///
  /// ⚠️ **不再拿 WS 当必经条件** —— 大脑侧**没有**
  /// `/api/sessions/{id}/audio` 这条路由（大脑的语音面只有**请求-应答**的
  /// `voice/transcribe` / `voice/synthesize`）⇒ ⇒ 真机上 WS 必然连不上。
  ///
  /// 真机实测 2026-11-15 23:02（点「语音对话」时逐字）：
  /// `ConversationModeNotifier: Failed to create session: ClientException with
  /// SocketException: Connection refused … uri=http://localhost:60080/hippocampus/api/sessions`
  /// ⇒ ⇒ 以前这里一失败就 `return` ⇒ ⇒ **对话态根本进不去** ⇒ ⇒ 语音输入
  /// 整条腿是死的。
  ///
  /// ⇒ ⇒ 语音输入改走「录一段 → **一次性转写**」（`AsrEngine` ⇒ 大脑
  /// `voice/transcribe`）⇒ ⇒ 进对话态**不再依赖**任何 WS/session。
  Future<void> startConversationMode() async {
    if (state.videoState != VideoState.off) {
      await _videoCollector.initialize();
    }

    state = state.copyWith(
      mode: ConversationMode.conversation,
      // ⚠️ **进长对话 ⇒ 阶段归零** —— 上一轮要是还在飞（用户退出又进来），
      // 那一轮的收尾会把这一格盖掉 ⇒ ⇒ 进形态时先把「没有轮次在飞」说清楚。
      voiceState: VoiceState.idle,
      // ⚠️ **上一段那已经不成立的旧错 ⇒ ⇒ 收走**（2026-12-19 这一刀）——
      // 视频那一档**已经关了** ⇒ ⇒ 那句「相机不可用」**已经不成立**了
      // ⇒ ⇒ 留着 ⇒ ⇒ 界面说了一个**已经不成立的失败**（说假话那一族）。
      // ⇒ ⇒ 而视频**还开着**的时候**不许**清 ⇒ ⇒ 那一句**现在**还成立。
      errorMessage: state.videoState == VideoState.off
          ? null
          : state.errorMessage,
    );
  }

  void sendAudioData(Uint8List audioData) {
    _audioService?.sendAudioData(audioData);
  }

  Future<void> restartListening() async {
    await _audioService?.stopListening();
    await _audioService?.startListening();
    state = state.copyWith(voiceState: VoiceState.listening);
  }

  /// **退出陪伴模式** ⇒ ⇒ 换回打字输入框 ⇒ ⇒ 对话内容**留在原处**。
  ///
  /// ⚠️ **返回值** ＝ 「**干净**退出了没」（`true` ＝ 干净；
  /// `false` ＝ 有一段没收拾干净 ⇒ ⇒ 那一格**说真话**）。
  ///
  /// ⚠️ **退出不许被任何一段卡死**（2026-12-19 这一刀）⇒ ⇒ 每一段自己
  /// ⇒ ⇒ 兜住 ⇒ ⇒ 失败**说真话**（写进 `errorMessage`）⇒ ⇒ 但
  /// ⇒ ⇒ **一定**翻回打字态 ⇒ ⇒ 不许把人**卡在陪伴模式**里（点了「退出」
  /// ⇒ ⇒ 没反应、零提示 ⇒ ⇒ 失败长得像成功那一族）。
  Future<bool> startMessageMode() async {
    var clean = true;
    try {
      await _audioService?.stopListening();
    } catch (e) {
      clean = false;
      if (!_disposed) {
        state = state.copyWith(
          errorMessage: currentL10n().companionModeExitFailed(e.toString()),
        );
      }
    }
    // ⚠️ **退出陪伴 ⇒ ⇒ 视频那一档要**真的**关掉**（相机还回去）。
    //
    // ⚠️ **以前这里判的是 `videoState == VideoState.streaming`** ⇒ ⇒
    // 而**那个态在陪伴模式里永远不出现**（推流那一格挂在**死掉的** WS VAD
    // 腿上 —— 大脑压根没有 `/api/sessions/{id}/audio` 那条路由）⇒ ⇒
    // ⇒ 这一段**从来没跑过** ⇒ ⇒ 退出陪伴时**相机一直没还**。
    if (state.videoState != VideoState.off) {
      // ⚠️ `closeVideoConversation()` **自己**兜住（它不许把异常甩
      // ⇒ ⇒ 出来）⇒ ⇒ 这一段**不再**能把「退出陪伴」整个顶掉。
      clean = await closeVideoConversation() && clean;
    }
    if (_disposed) return clean;
    state = state.copyWith(
      mode: ConversationMode.message,
      // ⚠️ **不许在这里无条件写 `videoState: off`**（2026-12-19 这一刀）
      // ⇒ ⇒ 相机没还回去的时候那一档**不许**写「已关」（说假话）⇒ ⇒ ⇒
      // ⇒ ⇒ 真相由 `closeVideoConversation` 按**实际结果**写。
      voiceState: VoiceState.idle,
    );
    return clean;
  }

  /// **把「视频对话」这一档**真的**关掉** —— 相机**必须**还回去。
  ///
  /// ⚠️ **为什么必须还**（2026-12-18 这一刀 —— 真机读数）：
  /// 关掉视频时以前**只**停了推帧、**没**释放相机 ⇒ ⇒ 手机上那颗相机
  /// **一直被自己占着**（真机实测：界面已经写「关闭」，`dumpsys
  /// media.camera` 的 `Active Camera Clients` 里**仍然**是
  /// `com.ibloc.shadow`）⇒ ⇒
  /// ❶ 用户以为摄像头关了、**其实还开着**（那一格说假话）⇒ ⇒
  /// ❷ 推帧停了但**相机还开着**（白耗电）⇒ ⇒
  /// ❸ 下一个要用相机的人（内建相机）会把这一档**顶掉** —— 平台层只允许
  /// **一颗**相机（真机 `Open count: 1 (Max allowed: 1)`）⇒ ⇒ 前一颗
  /// 被**直接关掉** ⇒ ⇒ **视频对话静默死掉**（界面还写着「摄像头就绪」）
  /// ⇒ ⇒ **失败长得像成功**。
  Future<bool> closeVideoConversation() async {
    // ⚠️ **推帧先停**（不许一边还相机一边推帧）。
    _snapshotPusher?.stop();
    Object? failure;
    try {
      await _videoCollector.stopCapturing();
    } catch (e) {
      failure = e;
    }
    try {
      // ⚠️ **相机还回去** —— 占位是「聊天自视」那一档 ⇒ ⇒ 只放**自己占的**
      // （监控那一档占着 ⇒ ⇒ 这里放不掉 ⇒ ⇒ 也不该放）。
      await _videoCollector.releaseCamera(holder: CameraHolder.chat);
    } catch (e) {
      failure ??= e;
    }
    if (_disposed) return failure == null;
    if (failure != null) {
      // ⚠️ **失败要说真话 ＋ 不许把异常甩出去**（2026-12-19 这一刀）——
      // 这一段以前**裸 await** ⇒ ⇒ 相机插件一抛 ⇒ ⇒ 异常一路甩给调用方
      // ⇒ ⇒ 而调用方（`startMessageMode`）**没有** try/catch ⇒ ⇒ ⇒
      // ⇒ ⇒ `mode` 那一行**永远执行不到** ⇒ ⇒ **用户被卡在陪伴
      // ⇒ ⇒ 模式里**（点了「退出」没反应、零提示）⇒ ⇒ 失败长得像成功。
      // ⇒ ⇒ 现在**逐段兜住** ⇒ ⇒ **不甩异常** ⇒ ⇒ 而且**按实际结果**写态
      // ⇒ ⇒ 相机没还回去 ⇒ ⇒ `videoState` **保持原样**（不许写
      // ⇒ ⇒ 「已关」—— 那一格说假话）⇒ ⇒ 失败**说真话**。
      state = state.copyWith(
        errorMessage: currentL10n().companionModeCameraReleaseFailed(
          failure.toString(),
        ),
      );
      return false;
    }
    if (state.videoState == VideoState.off) return true;
    state = state.copyWith(videoState: VideoState.off, errorMessage: null);
    return true;
  }

  /// **一帧真的到了大脑** ⇒ ⇒ 视频那一档从「就绪」翻成「采集中」。
  ///
  /// ⚠️ **为什么状态要跟着帧走**（2026-12-18 这一刀）：以前「采集中」那一
  /// 档**只**由死掉的 WS VAD 腿写 ⇒ ⇒ 陪伴模式里它**永远不出现**
  /// ⇒ ⇒ 界面一直写「摄像头就绪」⇒ ⇒ **大脑看不看得见，界面不知道**
  /// ⇒ ⇒ **失败长得像成功**。
  void _onFrameDelivered(int pushedCount) {
    if (_disposed) return;
    if (state.videoState == VideoState.off) return;
    if (state.videoState == VideoState.streaming &&
        state.errorMessage == null) {
      return;
    }
    // ⚠️ **成功就把上一次那句失败收走**（数据回来了 ⇒ ⇒ 不许赖着）。
    state = state.copyWith(
      videoState: VideoState.streaming,
      errorMessage: null,
    );
  }

  /// **推帧失败** ⇒ ⇒ **失败要说真话**（不许界面继续装「就绪」）。
  void _onFrameFailed(String error) {
    if (_disposed) return;
    if (state.videoState == VideoState.off) return;
    final l10n = currentL10n();
    state = state.copyWith(
      videoState: VideoState.on,
      errorMessage: '${l10n.cameraFrameNotDelivered}：$error',
    );
  }

  Future<void> toggleCamera() async {
    if (state.videoState == VideoState.off) {
      // ⚠️ **分档**（2026-11-18 这一刀）：以前只回 bool ⇒ ⇒ 「权限被拒」
      // 与「没摄像头」与「初始化失败」**长得一模一样** ⇒ ⇒ 用户不知道
      // 该去授权还是换设备 ⇒ ⇒ 现在**各有各的一档 ＋ 各自的真话**。
      final VideoCollectorOpenStatus status =
          await _videoCollector.openFront(holder: CameraHolder.chat);
      if (status == VideoCollectorOpenStatus.ok) {
        // ⚠️⚠️ **视频一开就推帧**（这一刀改的关键一处）—— 推帧器跟着
        // 「**视频开没开**」走，**不跟 VAD 出流走** ⇒ ⇒ 因为**文字聊天**
        // 里也能问「摄像头**现在**看到了什么」⇒ ⇒ 那条路上**没有 VAD**
        // ⇒ ⇒ 只在出流时推 ⇒ ⇒ 大脑的槽**永远是空的** ⇒ ⇒ 视觉问答
        // 在文字路径上仍然答不了。
        _snapshotPusher?.start();
        state = state.copyWith(
          videoState: VideoState.on,
          isMirrored: _videoCollector.isMirrored,
          errorMessage: null,
        );
        return;
      }
      final l10n = currentL10n();
      final String why = switch (status) {
        VideoCollectorOpenStatus.permissionDenied => l10n.cameraPermissionDenied,
        VideoCollectorOpenStatus.noCamera => l10n.cameraUnavailable,
        VideoCollectorOpenStatus.ok => '',
        // ⚠️ **要的那颗镜头这台设备没有** ⇒ ⇒ 复用「相机不可用」那一句
        // ⇒ ⇒ 不新增 l10n 键（仓里那三个键已经够说这句话）。
        VideoCollectorOpenStatus.noRequestedLens => l10n.cameraUnavailable,
        // ⚠️ **相机正被监控那一档占着**（手机上相机独占 ⇒ ⇒ 不能并存）
        // ⇒ ⇒ 复用「相机不可用」那一句（**不新增 l10n 键**）
        // ⇒ ⇒ ⚠️ **欠一格文案**：「为什么不可用」今天没说出来。
        VideoCollectorOpenStatus.cameraBusy => l10n.cameraUnavailable,
        VideoCollectorOpenStatus.failed => l10n.cameraOpenFailed,
      };
      state = state.copyWith(errorMessage: why);
    } else {
      // ⚠️ **真的关掉**（推帧停 ＋ **相机还回去**）—— 见
      // [closeVideoConversation] 的注释（真机读数：以前相机一直没还）。
      await closeVideoConversation();
    }
  }

  Future<void> flipCamera() async {
    if (state.videoState == VideoState.off) return;

    await _videoCollector.switchCamera();
    state = state.copyWith(isMirrored: _videoCollector.isMirrored);
  }

  /// **相机被监控那一档顶掉了**（后摄优先 ⇒ ⇒ 聊天这一路的镜头被换走）。
  ///
  /// ⚠️ **界面必须跟着变** —— 否则预览还**按前置**在画 ⇒ ⇒ 用户看着像没变
  /// ⇒ ⇒ 而实际上镜头已经对着车后 ⇒ ⇒ **失败长得像成功**。
  void onCameraDisplaced() {
    if (state.videoState == VideoState.off) return;
    state = state.copyWith(isMirrored: _videoCollector.isMirrored);
  }

  /// **把前置要回来**（监控那一档放手了 ⇒ ⇒ 聊天这一路若还开着视频 ⇒ ⇒ 还原）。
  ///
  /// ⚠️ **只在「聊天那一路还开着视频」时才还原** ⇒ ⇒ 否则会把一个用户
  /// **已经关掉**的相机又打开（⇒ ⇒ 白耗电 ＋ 界面状态对不上）。
  ///
  /// ⚠️ **相机独占** ⇒ ⇒ 监控那一档放手之后这里才**抢得回来**
  /// ⇒ ⇒ 抢不回来 ⇒ ⇒ cameraBusy ⇒ ⇒ 界面**说真话**（不许静默）。
  Future<void> restoreCameraIfNeeded() async {
    // ⚠️ **「就绪」与「采集中」都要还原**（2026-12-18 这一刀）—— 视频那一
    // 档现在**会**翻到「采集中」（有帧真的到了大脑）⇒ ⇒ 只认「就绪」的话
    // ⇒ ⇒ 「采集中」时监控放手 ⇒ ⇒ **前置要不回来**（界面还开着视频、
    // 镜头却对着车后 ⇒ ⇒ 失败长得像成功）。
    if (state.videoState == VideoState.off) return;
    final VideoCollectorOpenStatus status =
        await _videoCollector.openFront(holder: CameraHolder.chat);
    if (status == VideoCollectorOpenStatus.ok) {
      state = state.copyWith(isMirrored: _videoCollector.isMirrored);
    }
  }

  bool get hasCamera =>
      _videoCollector.cameras != null && _videoCollector.cameras!.length > 1;

  void onSegmentsSent() {}

  void onSpeakingComplete() {
    state = state.copyWith(voiceState: VoiceState.idle);
  }

  @override
  void dispose() {
    // ⚠️ **收摊标记**（2026-12-18 这一刀）—— 推帧那一格是**后台节拍**上的
    // ⇒ ⇒ 收摊那一刻可能**还有一帧在飞** ⇒ ⇒ 它回来以后不许再改态
    // ⇒ ⇒ （改态 ⇒ ⇒ 通知一个已经拆掉的界面 ⇒ ⇒ Flutter 断言崩）。
    _disposed = true;
    _snapshotPusher?.stop();
    _stateSubscription?.cancel();
    _vadSubscription?.cancel();
    _transcriptionSubscription?.cancel();
    _transcriptionController.close();
    _audioService?.dispose();
    super.dispose();
  }
}

final videoCollectorProvider = Provider<VideoFrameCollector>((ref) {
  final collector = VideoFrameCollector();
  ref.onDispose(() => collector.dispose());
  return collector;
});

final conversationModeProvider =
    StateNotifierProvider<ConversationModeNotifier, ConversationState>((ref) {
      // ⚠️ **推帧器**（2026-11-18 这一刀）—— 宿主把**最新一帧**推进大脑的
      // 快照槽 ⇒ ⇒ 视觉问答那一档才有帧可问。
      //
      // ⚠️ **大脑那个 client**（不是 prefrontal 那个）⇒ ⇒ 因为那个面在
      // **大脑**上，而且是 **admin 门**（大脑 client 才带 `X-Admin-Token`）。
      final encephalonClient = ref.watch(encephalonClientProvider);
      final collector = ref.watch(videoCollectorProvider);
      final pusher = VisualSnapshotPusher(
        grabFrame: collector.grabFrameBytes,
        post: encephalonClient.pushVisualSnapshot,
      );
      ref.onDispose(() => pusher.dispose());
      return ConversationModeNotifier(
        videoCollector: collector,
        snapshotPusher: pusher,
      );
    });
