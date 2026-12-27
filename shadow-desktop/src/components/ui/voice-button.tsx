import { useState, useRef, useCallback, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Mic, MicOff, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  AsrTranscribeError,
  LocalAsrError,
  asrFailureText,
  localAsrFailureText,
  type AsrFailureKind,
} from '@/lib/asrFailure';
import { transcribeWavToText } from '@/lib/voiceTranscribe';
import { ttsService } from '@/lib/tts';
import { readSelectedMicrophoneId, readSelectedMicrophonePlatformPath } from '@/lib/wakeListener';

interface VoiceButtonProps {
  onTranscription: (text: string) => void;
  onError?: (error: string, kind?: AsrFailureKind) => void;
  disabled?: boolean;
  className?: string;
}

type RecordingState = 'idle' | 'recording' | 'processing';

export function VoiceButton({ onTranscription, onError, disabled, className }: VoiceButtonProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<RecordingState>('idle');
  const [recordingTime, setRecordingTime] = useState(0);
  const recordingRef = useRef(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const startRecording = useCallback(async () => {
    // ⚠️ **语音输入 ⇒ 打断朗读**（用户逐字：「仅当用户**语音输入**时才
    // 打断 TTS 播放」）⇒ ⇒ **麦克风一开就在收声音** ⇒ ⇒ 那之前必须已经
    // 安静 ⇒ ⇒ 否则朗读被录进去（回声）⇒ ⇒ 用户说的话被吞掉
    // ⇒ ⇒ 失败长得像成功。
    //
    // ⚠️ **只有语音输入才打断** ⇒ ⇒ 打字**不许**打断（用户可能在一边
    // 读着一边打字 ⇒ ⇒ 突然没声＝另一种「失败长得像成功」）。
    ttsService.stop();
    try {
      // ⚠️ **2026-12-21 换原生面**：webview 的 getUserMedia({audio}) 在
      // wry 0.55.1 下恒被拒 ⇒ 录音走 Rust 的 WASAPI（`mic_record_start`）。
      // ⚠️ **设备选择必须递下去**（2026-12-25 语音链诊断那一刀）：原生侧按
      // `device_id` 走（`wake/capture.rs:188-196`：`default` ＝ 不点名 ＝ 系统默认，
      // 否则点名那一台）⇒ ⇒ 这里**不递** ⇒ ⇒ 设置页选的麦克风对语音钮
      // **不生效**（「选了没用」）⇒ ⇒ 与唤醒/录音侧**同一把尺**：
      // 读设备 store 的「麦克风」那一栏（哨兵值 `default` 原生侧认）。
      await invoke('mic_record_start', {
        deviceId: readSelectedMicrophoneId(),
        platformPath: readSelectedMicrophonePlatformPath(),
      });
      recordingRef.current = true;
      setState('recording');
      setRecordingTime(0);

      timerRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to start recording';
      onError?.(message);
    }
  }, [onError]);

  const processAudio = useCallback(async (wavB64: string) => {
    try {
      // ⚠️ **转写这一份是共用实现**（lib/voiceTranscribe.ts）⇒ ⇒ 这一枚钮与
      // **长对话条**走**同一条路**（两条腿的解析序、颞叶叶区、出错的说法）
      // ⇒ ⇒ ⇒ 一份实现，不许两份。
      // ⚠️ **原生采的那段已经是 16 kHz 单声道 WAV（base64）** ⇒ ⇒ 直接递
      // ⇒ ⇒ 不再走浏览器那趟 WebAudio 往返（它解的是**早已不存在**的
      // webm 世界，而且在打包形态下可能直接失败）。
      const result = await transcribeWavToText(wavB64);
      const text = result.text;

      if (text) {
        onTranscription(text);
      } else {
        onError?.(t('voice.noSpeechDetected'));
      }
    } catch (error) {
      // ⚠️ **归因过的那句**（「这台大脑没装语音识别引擎」≠「大脑转写失败」
      // ≠「这台机器还没装本地语音模型」）⇒ ⇒ 界面要看到**能指路的**那句话，
      // 不许甩原始 JSON。
      const kind =
        error instanceof AsrTranscribeError || error instanceof LocalAsrError
          ? error.kind
          : undefined;
      const message =
        error instanceof AsrTranscribeError
          ? asrFailureText(error, t)
          : error instanceof LocalAsrError
            ? localAsrFailureText(error, t)
            : error instanceof Error
              ? error.message
              : 'Failed to process audio';
      // ⚠️ **归因跟着走**（第二格）⇒ ⇒ 横幅据此决定给不给「去添加模型」
      // 的出口 ⇒ ⇒ **不是 ASR 归因时不多递一个参数**（别的断言不许对不上）。
      if (kind) {
        onError?.(message, kind);
      } else {
        onError?.(message);
      }
    } finally {
      setState('idle');
      setRecordingTime(0);
    }
  }, [onTranscription, onError, t]);

  const stopRecording = useCallback(async () => {
    if (!recordingRef.current || state !== 'recording') return;
    recordingRef.current = false;
    setState('processing');
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      const r = await invoke<{ wavB64: string; sampleRate: number; seconds: number }>(
        'mic_record_stop',
      );
      await processAudio(r.wavB64);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      onError?.(message);
      setState('idle');
      setRecordingTime(0);
    }
  }, [state, processAudio, onError]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, []);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleClick = () => {
    if (state === 'recording') {
      stopRecording();
    } else if (state === 'idle') {
      startRecording();
    }
  };

  return (
    <Button
      variant={state === 'recording' ? 'destructive' : 'outline'}
      size="icon"
      onClick={handleClick}
      disabled={disabled || state === 'processing'}
      className={className}
      title={state === 'recording' ? t('voice.stopRecording') : t('voice.startRecording')}
    >
      {state === 'processing' ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : state === 'recording' ? (
        <div className="flex flex-col items-center">
          <MicOff className="h-4 w-4" />
          <span className="text-[10px] mt-0.5">{formatTime(recordingTime)}</span>
        </div>
      ) : (
        <Mic className="h-4 w-4" />
      )}
    </Button>
  );
}
