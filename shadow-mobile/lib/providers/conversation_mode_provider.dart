import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../services/audio_ws_service.dart';
import '../services/video_frame_collector.dart';
import '../services/prefrontal_client.dart';
import '../services/visual_snapshot_pusher.dart';
import '../l10n/current_l10n.dart';
import 'telencephalon_provider.dart';

enum ConversationMode { message, conversation }

/// **长对话的阶段**。
///
/// ⚠️ **今天它说的是「这一轮还在飞没」**（`processing` ＝ 转写 → 生成 →
/// 朗读还没走完）⇒ ⇒ 「录音中」那一格**不靠它** ⇒ ⇒ 那一格的真相在
/// `ChatState.isRecordingAudio`（麦克风开没开）⇒ ⇒ 两件事各有一个真源
/// ⇒ ⇒ 不许一份事实写两处。
///
/// ⚠️ `listening` / `recording` / `speaking` 三个值目前**没有活写者**
/// ⇒ ⇒ 它们是给那条**死掉的 WS 音频腿**留的位置（端脑侧压根没有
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
  /// 推进端脑的快照槽 ⇒ ⇒ 「摄像头**现在**看到了什么」那一档才有帧可问。
  ///
  /// ⚠️ **可注入**（同采集器那一路的规矩）⇒ ⇒ 单测能塞一个假的进来 ⇒ ⇒
  /// 不用真的连相机、也不用真的打端脑。
  final VisualSnapshotPusher? _snapshotPusher;
  String? _sessionId;
  final String? _baseUrl;

  StreamSubscription<AudioWsState>? _stateSubscription;
  StreamSubscription<String>? _vadSubscription;
  StreamSubscription<String>? _transcriptionSubscription;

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
        super(const ConversationState());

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
          // 只在出流时推 ⇒ ⇒ 文字路径上端脑的槽**永远是空的**。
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
  /// ⚠️ **不再拿 WS 当必经条件** —— 端脑侧**没有**
  /// `/api/sessions/{id}/audio` 这条路由（端脑的语音面只有**请求-应答**的
  /// `voice/transcribe` / `voice/synthesize`）⇒ ⇒ 真机上 WS 必然连不上。
  ///
  /// 真机实测 2026-11-15 23:02（点「语音对话」时逐字）：
  /// `ConversationModeNotifier: Failed to create session: ClientException with
  /// SocketException: Connection refused … uri=http://localhost:60080/hippocampus/api/sessions`
  /// ⇒ ⇒ 以前这里一失败就 `return` ⇒ ⇒ **对话态根本进不去** ⇒ ⇒ 语音输入
  /// 整条腿是死的。
  ///
  /// ⇒ ⇒ 语音输入改走「录一段 → **一次性转写**」（`AsrEngine` ⇒ 端脑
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

  Future<void> startMessageMode() async {
    await _audioService?.stopListening();
    if (state.mode == ConversationMode.conversation &&
        state.videoState == VideoState.streaming) {
      await _videoCollector.stopCapturing();
      _snapshotPusher?.stop();
    }
    state = state.copyWith(
      mode: ConversationMode.message,
      videoState: VideoState.off,
      // ⚠️ **退出长对话 ⇒ 阶段也归零** ⇒ ⇒ 下一轮从「空闲」起。
      voiceState: VoiceState.idle,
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
        // ⇒ ⇒ 只在出流时推 ⇒ ⇒ 端脑的槽**永远是空的** ⇒ ⇒ 视觉问答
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
      await _videoCollector.stopCapturing();
      _snapshotPusher?.stop();
      state = state.copyWith(videoState: VideoState.off);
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
    if (state.videoState != VideoState.on) return;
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
      // ⚠️ **推帧器**（2026-11-18 这一刀）—— 宿主把**最新一帧**推进端脑的
      // 快照槽 ⇒ ⇒ 视觉问答那一档才有帧可问。
      //
      // ⚠️ **端脑那个 client**（不是 prefrontal 那个）⇒ ⇒ 因为那个面在
      // **端脑**上，而且是 **admin 门**（端脑 client 才带 `X-Admin-Token`）。
      final telencephalonClient = ref.watch(telencephalonClientProvider);
      final collector = ref.watch(videoCollectorProvider);
      final pusher = VisualSnapshotPusher(
        grabFrame: () => grabFrameBytesFrom(collector.controller),
        post: telencephalonClient.pushVisualSnapshot,
      );
      ref.onDispose(() => pusher.dispose());
      return ConversationModeNotifier(
        videoCollector: collector,
        snapshotPusher: pusher,
      );
    });
