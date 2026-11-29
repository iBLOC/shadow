import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageOff, Loader2 } from 'lucide-react';

import { documentsClient } from '../../lib/documentsClient';

/**
 * **按引用渲染的一张归档产物图** —— 重开会话时那张图只有 `artifactId`
 * （字节在资料库里，**不在会话历史里**）⇒ ⇒ 这里从文档面把字节取回来画。
 *
 * ⚠️ **与移动端孪生**（`shadow-mobile/lib/widgets/chat/artifact_image.dart`
 * 的 `ArtifactImageTile`）⇒ ⇒ 两端同一件事、同一套三态。
 *
 * ⚠️ **三态都画**（失败长得像成功那一族的对立面）：
 * · 取字节中 ⇒ 转圈（不闪不跳）；
 * · 取不回（产物被删／blob 面没配／端脑不可达）⇒ **原话说出来**
 *   （不是一张破图占位，也不是静默消失）；
 * · 取回 ⇒ 画出来。
 *
 * ⚠️ **为什么不能靠 base64**：会话历史在 localStorage（约 5MB 配额）里
 * ⇒ ⇒ 一张 1024×1024 的 base64 就几百 KB ⇒ ⇒ 存不下 ⇒ ⇒ 历史整条丢掉
 * ⇒ ⇒ 字节**只在资料库那一面**，历史里只留**引用**。
 */
export interface ArtifactImageTileProps {
  /** 资料库那条文档的 id（**字节在那一面**）。 */
  artifactId: string;
  /** 测试与调用方用（e.g. `tool-call-artifact-image`）。 */
  testId?: string;
  /** 无障碍 alt。聊天里那张图没有自己的名字（字节来自模型），所以**默认**
   *  用 `artifactImage.alt`；资源页里那张图**有**名字 ⇒ ⇒ 调用方递 `doc.name`。 */
  alt?: string;
}

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; src: string; mime: string }
  | { kind: 'failed'; reason: string };

export function ArtifactImageTile({ artifactId, testId, alt }: ArtifactImageTileProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | undefined;

    const cleanup = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };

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
  }, [artifactId]);

  if (state.kind === 'failed') {
    return (
      <div
        className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
        data-testid={testId ? `${testId}-failed` : 'artifact-image-failed'}
        role="alert"
      >
        <ImageOff size={16} className="shrink-0" />
        <span>
          {t('artifactImage.unavailable')}
          {state.reason ? `：${state.reason}` : ''}
        </span>
      </div>
    );
  }

  if (state.kind === 'loading') {
    return (
      <div
        className="flex items-center gap-2 rounded-md border border-border bg-card p-3 text-sm text-muted-foreground"
        data-testid={testId ? `${testId}-loading` : 'artifact-image-loading'}
      >
        <Loader2 size={16} className="shrink-0 animate-spin" />
        <span>{t('artifactImage.loading')}</span>
      </div>
    );
  }

  return (
    <img
      src={state.src}
      alt={alt ?? t('artifactImage.alt')}
      className="max-h-96 w-auto max-w-full rounded-md border border-border"
      data-testid={testId ? `${testId}-image` : 'artifact-image-image'}
    />
  );
}
