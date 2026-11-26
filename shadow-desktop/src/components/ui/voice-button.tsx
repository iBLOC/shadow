import { useState, useRef, useCallback, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Mic, MicOff, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AsrTranscribeError, asrFailureText, type AsrFailureKind } from '@/lib/asrFailure';
import { transcribeBlobToText } from '@/lib/voiceTranscribe';
import { ttsService } from '@/lib/tts';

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
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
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
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        }
      });

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus',
      });

      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(chunksRef.current, { type: 'audio/webm' });
        await processAudio(audioBlob);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start(100);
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

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && state === 'recording') {
      mediaRecorderRef.current.stop();
      setState('processing');
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  }, [state]);

  const processAudio = useCallback(async (audioBlob: Blob) => {
    try {
      // ⚠️ **转写这一份是共用实现**（lib/voiceTranscribe.ts）⇒ ⇒ 这一枚钮与
      // **长对话条**走**同一条路**（webm→wav16k、颞叶叶区、出错的说法）⇒ ⇒
      // ⇒ ⇒ 一份实现，不许两份。
      const text = await transcribeBlobToText(audioBlob);

      if (text) {
        onTranscription(text);
      } else {
        onError?.(t('voice.noSpeechDetected'));
      }
    } catch (error) {
      // ⚠️ **归因过的那句**（「这台大脑没装语音识别引擎」≠「端脑转写失败」）
      // ⇒ ⇒ 界面要看到**能指路的**那句话，不许甩原始 JSON。
      const kind = error instanceof AsrTranscribeError ? error.kind : undefined;
      const message =
        error instanceof AsrTranscribeError
          ? asrFailureText(error, t)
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
