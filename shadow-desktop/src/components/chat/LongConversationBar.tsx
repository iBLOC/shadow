import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, Keyboard, Loader2, Mic, MicOff, Paperclip, Video, VideoOff } from 'lucide-react';

import { ttsService } from '@/lib/tts';
import {
  VoiceEndpointDetector,
  createWebAudioMeter,
  type AmplitudeMeter,
} from '@/lib/voiceEndpointDetector';
import { AsrTranscribeError, asrFailureText, type AsrFailureKind } from '@/lib/asrFailure';
import { transcribeBlobToText } from '@/lib/voiceTranscribe';

/**
 * **长对话条** —— 长对话模式下**替换输入框**的那一条。
 *
 * ## 为什么是「替换输入框」而不是「另开一页」
 *
 * ⚠️ 用户诉求逐字：「长对话也应该允许上传附件或者切换为视频对话但是不需要
 * 输入文本了其实就是换一种交互模式本质上功能都是一样的」⇒ ⇒ 对话**留在同一个
 * 页面、同一条消息流**里 ⇒ ⇒ agent 点名的那些面（图片／图表／a2ui）继续长在
 * 它们被点名的那句话下面 ⇒ ⇒ **另开一页就会把那些面留在上一页**。
 *
 * ## 它**不是**「另一个模式」—— 是**同一个对话的另一种输入面**
 *
 * ⇒ ⇒ **附件照常能传**（桌面端既有能力＝图片：相册 ＋ 拍照 ⇒ ⇒ 同一份回调
 * ⇒ ⇒ 一份实现）。
 * ⇒ ⇒ **视频对话照常能开**（开摄像头出流 ⇒ ⇒ 端脑看得见）。
 * ⇒ ⇒ **不需要输入文本**（这一格换成大麦克风）⇒ ⇒ 但**别的什么都不少**。
 *
 * ## 端点：**客户端 VAD**（大脑是通用 AG-UI 服务 ⇒ ⇒ 端脑零改动）
 *
 * ⚠️ 真振幅从**WebAudio 的 RMS**来 ⇒ ⇒ 客户端判「说完」⇒ ⇒ **说完自动停**
 * ⇒ ⇒ 不需要用户手动点停。
 *
 * ⚠️ **不许拿伪造的振幅判** ⇒ ⇒ 判据的输入必须是**真**能量。
 */
export interface LongConversationBarProps {
  /** 这一段转写出来了 ⇒ ⇒ **直接发出去**（长对话里**没有**输入框可填）。 */
  onTranscribed: (text: string) => void | Promise<void>;
  /** 出错了（说真话，不静悄悄变成「没反应」）。 */
  onError?: (message: string, kind?: AsrFailureKind) => void;
  /** 附件：图片（相册）。 */
  onPickImage?: () => void;
  /** 附件：拍照。 */
  onCapturePhoto?: () => void;
  /** 切换视频对话（开／关摄像头出流）。 */
  onToggleVideo?: () => void;
  /** 视频对话**开着**吗（决定画哪个图标）。 */
  videoOn?: boolean;
  /** 退出长对话 ⇒ ⇒ 换回打字输入框 ⇒ ⇒ 对话内容**留在原处**。 */
  onExit: () => void;
  /** 禁用（大钮不可用）。 */
  disabled?: boolean;
  /** 缝：判据可注入 ⇒ ⇒ 判据不必拉真麦克风、不用真等时间。 */
  createDetector?: () => VoiceEndpointDetector;
  /** 缝：振幅表可注入。 */
  createMeter?: (stream: MediaStream) => AmplitudeMeter;
}

type Phase = 'idle' | 'recording' | 'processing';

export function LongConversationBar({
  onTranscribed,
  onError,
  onPickImage,
  onCapturePhoto,
  onToggleVideo,
  videoOn = false,
  onExit,
  disabled = false,
  createDetector,
  createMeter,
}: LongConversationBarProps) {
  const { t } = useTranslation();

  const [phase, setPhase] = useState<Phase>('idle');
  /** VAD 说「正在说话」⇒ ⇒ 那一格**不是**「在录」的同义反复。 */
  const [heard, setHeard] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const detectorRef = useRef<VoiceEndpointDetector>(
    createDetector ? createDetector() : new VoiceEndpointDetector(),
  );
  const heardRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const meterRef = useRef<AmplitudeMeter | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  /** 正在收尾（转写 ＋ 发送）⇒ ⇒ **不许重入**。 */
  const finishingRef = useRef(false);
  /** 停止这一段录制 —— **走 ref** ⇒ ⇒ 振幅那一路不必等它定义完
   * （它俩互相引用 ⇒ ⇒ 直接调用会撞「定义前使用」）。 */
  const stopRecordingRef = useRef<() => void>(() => {});

  useEffect(() => {
    return () => {
      unsubscribeRef.current?.();
      meterRef.current?.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  /** **一拍振幅** ⇒ ⇒ 喂 VAD ⇒ ⇒ 端点到了就**自动收尾**。 */
  const onLevel = useCallback((level: number) => {
    const detector = detectorRef.current;
    const endpoint = detector.onAmplitude(level);
    const speaking = detector.isSpeaking;
    if (speaking !== heardRef.current) {
      heardRef.current = speaking;
      setHeard(speaking);
    }
    if (endpoint) {
      // ⚠️ **VAD 判定「这一段说完了」** ⇒ ⇒ 自动收尾 ⇒ ⇒ 与手动点停
      // **同一条路**（同一份转写实现）⇒ ⇒ 一份实现，不许两份。
      stopRecordingRef.current();
    }
  }, []);

  /** 收掉麦克风（**不**含转写）。 */
  const releaseMic = useCallback(() => {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    meterRef.current?.stop();
    meterRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  /** **收掉这一段**（转写 → 送出去）。 */
  const finishTurn = useCallback(async () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    try {
      const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
      chunksRef.current = [];
      releaseMic();
      const text = await transcribeBlobToText(blob);
      if (text) {
        await onTranscribed(text);
      } else {
        // ⚠️ 录到的东西**没有**说话 ⇒ ⇒ 说真话（不许静悄悄）。
        const message = t('voice.noSpeechDetected');
        setError(message);
        onError?.(message);
      }
    } catch (e) {
      // ⚠️ **归因过的那句**（「这台大脑没装语音识别引擎」≠「端脑转写失败」）
      // ⇒ ⇒ 界面要看到**能指路的**那句话，不许甩原始 JSON。
      const kind = e instanceof AsrTranscribeError ? e.kind : undefined;
      const message =
        e instanceof AsrTranscribeError
          ? asrFailureText(e, t)
          : e instanceof Error
            ? e.message
            : String(e);
      setError(message);
      // ⚠️ **归因跟着走**（第二格）⇒ ⇒ 横幅据此决定给不给出口。
      if (kind) {
        onError?.(message, kind);
      } else {
        onError?.(message);
      }
    } finally {
      finishingRef.current = false;
      detectorRef.current.reset();
      heardRef.current = false;
      setHeard(false);
      setPhase('idle');
    }
  }, [onError, onTranscribed, releaseMic, t]);

  /** 停止这一段录制 ⇒ ⇒ 录器停 ⇒ ⇒ onstop 里转写。 */
  const stopRecording = useCallback(() => {
    setPhase('processing');
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      void finishTurn();
    }
  }, [finishTurn]);

  // ⚠️ 把「停止这一段」交给振幅那一路（它定义在前面 ⇒ ⇒ 只能后挂）。
  stopRecordingRef.current = stopRecording;

  /** 点那枚大钮（开始录／收掉这一段）。 */
  const onTapMic = useCallback(async () => {
    if (disabled || finishingRef.current) return;
    if (phase === 'recording') {
      stopRecording();
      return;
    }
    if (phase === 'processing') return;

    setError(null);
    // ⚠️ **语音输入 ⇒ 打断朗读**（与那一枚钮同一族）⇒ ⇒ 麦克风一开就在收声音
    // ⇒ ⇒ 打断必须**在开麦之前**（晚一步 ⇒ ⇒ 朗读被录进去 ⇒ ⇒ 用户的话被吞掉）。
    ttsService.stop();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      const recorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus',
      });
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        void finishTurn();
      };
      recorder.start(100);
      recorderRef.current = recorder;
      streamRef.current = stream;

      const meter = createMeter ? createMeter(stream) : createWebAudioMeter(stream);
      meterRef.current = meter;
      unsubscribeRef.current = meter.subscribe(onLevel);

      // ⚠️ **每次开录都把检测器归零** ⇒ ⇒ 上一段的噪声底不许漏进这一段。
      detectorRef.current.reset();
      heardRef.current = false;
      setHeard(false);
      setPhase('recording');
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      onError?.(message);
    }
  }, [createMeter, disabled, finishTurn, onError, onLevel, phase, stopRecording]);

  const busy = phase === 'processing';

  let phaseLabel: string;
  if (phase === 'recording') {
    // ⚠️ **「听到你说话」**是 VAD 说的 ⇒ ⇒ 不是「在录」的同义反复。
    phaseLabel = heard ? t('longConversation.heard') : t('longConversation.listening');
  } else if (phase === 'processing') {
    phaseLabel = t('voice.processing');
  } else {
    phaseLabel = t('longConversation.tapToTalk');
  }

  return (
    <div className="flex items-end gap-3 rounded-lg border border-border bg-muted px-3 py-2">
      {/* ⚠️ **附件照常能传** —— 与打字那条**同一份**回调 ⇒ ⇒ 一份实现。 */}
      <button
        type="button"
        className="rounded p-2 text-muted-foreground hover:text-foreground disabled:opacity-50"
        onClick={onPickImage}
        disabled={disabled || busy}
        title={t('longConversation.image')}
        aria-label={t('longConversation.image')}
      >
        <Paperclip size={18} />
      </button>
      <button
        type="button"
        className="rounded p-2 text-muted-foreground hover:text-foreground disabled:opacity-50"
        onClick={onCapturePhoto}
        disabled={disabled || busy}
        title={t('longConversation.photo')}
        aria-label={t('longConversation.photo')}
      >
        <Camera size={18} />
      </button>

      {/* ⚠️ **大圆钮** —— 点一下开始、再点一下结束（**说完自动停**由 VAD 那一路接管）。 */}
      <button
        type="button"
        className={
          'flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full ' +
          (phase === 'recording' ? 'bg-destructive text-destructive-foreground' : 'bg-primary text-primary-foreground')
        }
        onClick={() => {
          void onTapMic();
        }}
        disabled={disabled || busy}
        title={phase === 'recording' ? t('voice.stopRecording') : t('voice.startRecording')}
        aria-label={phase === 'recording' ? t('voice.stopRecording') : t('voice.startRecording')}
      >
        {busy ? (
          <Loader2 size={20} className="animate-spin" />
        ) : phase === 'recording' ? (
          <MicOff size={20} />
        ) : (
          <Mic size={20} />
        )}
      </button>

      {/* ⚠️ **失败要说真话** —— 这一格会把错误**显示出来** ⇒ ⇒ 不许吞成「没反应」。 */}
      <div className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
        {error ?? phaseLabel}
      </div>

      {/* ⚠️ **视频对话** —— 开摄像头出流 ⇒ ⇒ 端脑看得见 ⇒ ⇒ 与打字那条
       * **同一个能力** ⇒ ⇒ 一份实现。 */}
      <button
        type="button"
        className="rounded p-2 text-muted-foreground hover:text-foreground disabled:opacity-50"
        onClick={onToggleVideo}
        disabled={disabled}
        title={t('longConversation.video')}
        aria-label={t('longConversation.video')}
      >
        {videoOn ? <Video size={18} /> : <VideoOff size={18} />}
      </button>

      {/* ⚠️ **退出长对话** ⇒ ⇒ 换回打字输入框 ⇒ ⇒ 对话内容**留在原处**。 */}
      <button
        type="button"
        className="rounded p-2 text-muted-foreground hover:text-foreground"
        onClick={onExit}
        title={t('longConversation.exit')}
        aria-label={t('longConversation.exit')}
      >
        <Keyboard size={18} />
      </button>
    </div>
  );
}
