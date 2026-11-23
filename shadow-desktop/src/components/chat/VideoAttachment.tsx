import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, PlayCircle, VideoOff } from 'lucide-react';

import { documentsClient } from '../../lib/documentsClient';

/**
 * **一段视频**（工具产物 / 资料库条目）—— 画在这条消息里。
 *
 * ⚠️ **两处来源，一处渲染**：聊天里的工具产物与资料库里的条目
 * ⇒ ⇒ 走**同一个组件** ⇒ ⇒ 两处永远说同一件事
 * （抄第二份播放器迟早漂）。
 *
 * ⚠️ **归档优先**（`artifactId` 优先于 `url`）：`generate_video` 的 CDN
 * 链接**有时效** ⇒ ⇒ 归档过的那一份字节在文档面 ⇒ ⇒ 永不过期。
 * ⇒ ⇒ 没归档才退回直链（**如实**：哪天过期就放不了）。
 *
 * ⚠️ **三态都画**（失败长得像成功那一族的对立面）：
 * · 取字节中 ⇒ 转圈；
 * · 取不回 ⇒ **原话说出来**（不是一块永远黑着的框）；
 * · 就绪 ⇒ 播。
 */

export interface VideoAttachmentProps {
  /** 归档那一份的文档 id（**优先**）。 */
  artifactId?: string;
  /** 上游直链（**有时效**）—— 没有归档时的退路。 */
  url?: string;
  /** 测试与调用方用（e.g. `tool-call-video`）。 */
  testId?: string;
}

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; src: string; mime: string }
  | { kind: 'failed'; reason: string };

export function VideoAttachment({ artifactId, url, testId }: VideoAttachmentProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | undefined;

    const cleanup = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };

    // ⚠️ **归档优先** —— 直链有时效，归档那份永不过期。
    if (artifactId) {
      documentsClient
        .download(artifactId)
        .then((content) => {
          if (cancelled) return;
          // ⚠️ 字节在 blob 面 ⇒ ⇒ **自己造一个 object URL**
          // （直链会被浏览器的跨域/防盗链策略挡住；blob URL 不走网络）。
          const blob = new Blob([content.bytes as unknown as BlobPart], {
            type: content.mime,
          });
          objectUrl = URL.createObjectURL(blob);
          setState({ kind: 'ready', src: objectUrl, mime: content.mime });
        })
        .catch((e: unknown) => {
          if (cancelled) return;
          setState({
            kind: 'failed',
            reason: e instanceof Error ? e.message : String(e),
          });
        });
      return () => {
        cancelled = true;
        cleanup();
      };
    }

    if (url) {
      setState({ kind: 'ready', src: url, mime: 'video/mp4' });
      return () => {
        cancelled = true;
        cleanup();
      };
    }

    setState({ kind: 'failed', reason: t('video.noSource') });
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [artifactId, url, t]);

  if (state.kind === 'failed') {
    return (
      <div
        className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
        data-testid={testId ? `${testId}-failed` : 'video-attachment-failed'}
        role="alert"
      >
        <VideoOff size={16} className="shrink-0" />
        <span>
          {t('video.unavailable')}
          {state.reason ? `：${state.reason}` : ''}
        </span>
      </div>
    );
  }

  if (state.kind === 'loading') {
    return (
      <div
        className="flex items-center gap-2 rounded-md border border-border bg-card p-3 text-sm text-muted-foreground"
        data-testid={testId ? `${testId}-loading` : 'video-attachment-loading'}
      >
        <Loader2 size={16} className="shrink-0 animate-spin" />
        <span>{t('video.loading')}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1" data-testid={testId}>
      <video
        src={state.src}
        controls
        preload="metadata"
        className="max-h-96 w-auto max-w-full rounded-md border border-border bg-black"
        data-testid={testId ? `${testId}-player` : 'video-attachment-player'}
      />
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <PlayCircle size={12} />
        {t('video.inline')}
      </span>
    </div>
  );
}
