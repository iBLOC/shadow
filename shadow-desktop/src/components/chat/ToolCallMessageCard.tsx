import { useTranslation } from 'react-i18next';

import { ToolPartRouter } from './ToolPartRouter';
import { A2uiToolSurface, a2uiEvents, a2uiReport } from './A2uiToolSurface';
import { artifactImageRefsOf, imageAttachmentsOf, videoAttachmentOf } from '../../lib/clientTools';
import { VideoAttachment } from './VideoAttachment';
import { ArtifactImageTile } from './ArtifactImageTile';
import { BookkeepingCard } from './BookkeepingCard';
import type { ToolField } from './ClientToolForm';
import type { ToolUIPart } from './toolPartTypes';
import type { ToolCallMessage } from '../../types';

/**
 * Map a client-side tool call onto the AI SDK tool-part shape the
 * existing chat components already speak.
 *
 * Why an adapter instead of a second renderer: `ToolPartRouter` /
 * `ClientToolForm` / `ToolApprovalCard` / `ToolOutputCard` were built
 * for the AI SDK's `UIMessage` parts, but the desktop chat page does
 * **not** run on `useChat` — it consumes the telencephalon SSE stream
 * directly and keeps its own message list. Rather than write a second
 * set of tool cards, we translate the brain's `tool_call` event into
 * the shape those components expect.
 */
export function toToolUIPart(
  call: ToolCallMessage,
  /**
   * 覆盖「结果」那一份。
   *
   * ⚠️ **为什么要能覆盖**：原始执行结果里可能有**不该给人看的原始字节**
   * （A2UI 事件 JSON）⇒ ⇒ 「界面要显示的那份」与「执行结果」**不是同一件事**。
   * 用 `{ value }` 包一层 ⇒ ⇒ 「没传」与「传了 undefined」能分开。
   */
  output?: { value: unknown },
): ToolUIPart {
  const base = {
    type: 'tool-toolCall',
    toolCallId: call.id,
    input: call.args,
  };

  switch (call.status) {
    case 'pending':
    case 'running':
      return { ...base, state: 'running' };
    case 'awaiting-approval':
      return {
        ...base,
        state: 'approval-requested',
        approval: { id: call.id },
      };
    case 'awaiting-input':
      return { ...base, state: 'input-available' };
    case 'succeeded':
      return {
        ...base,
        state: 'output-available',
        output: output ? output.value : call.result,
      };
    case 'failed':
      return { ...base, state: 'output-error', errorText: call.errorText };
  }
}

export interface ToolCallMessageCardProps {
  call: ToolCallMessage;
  /** Field descriptors for tools that collect user input. */
  fields?: ToolField[];
  onApprove?: () => void | Promise<void>;
  onDeny?: () => void | Promise<void>;
  onSubmitInput?: (input: Record<string, unknown>) => void | Promise<void>;
}

/**
 * A client-side tool call rendered in the chat stream.
 *
 * The router picks the surface by state: an approval prompt, an input
 * form, a running card, or the finished result card.
 */
export function ToolCallMessageCard({
  call,
  fields,
  onApprove,
  onDeny,
  onSubmitInput,
}: ToolCallMessageCardProps) {
  const { t } = useTranslation();

  // ⚠️ **A2UI 内联** —— 工具结果里带了 A2UI 事件 ⇒ ⇒ 界面就画在**这条消息里**
  // （不是顶部面板、不是另一个页面）⇒ ⇒ 用户往回翻还能看见它。
  const inlineEvents = a2uiEvents(call.result);

  // ⚠️ **图片内联** —— generate_image 的结果里带了 base64 图片 ⇒ ⇒ 同样画在
  // **这条消息里**（用户往回翻还能看见）；base64 本身**不许**再进输出卡片
  // （几百 KB 的字节甩在用户脸上 = 一坨协议字节）。
  const images = imageAttachmentsOf(call.result);

  // ⚠️ **按引用取字节的那一支**（2026-11-27，与移动端孪生）——
  // 历史里的工具卡**只有引用**（字节在资料库里，**不在会话历史里**）
  // ⇒ ⇒ 按 id 取回字节重画 ⇒ ⇒ 「重开之后那张图还在」这件事才成立。
  //
  // ⚠️ **两支不重叠**：带 b64 的条目**不进来** ⇒ ⇒ 同一次生成**只画一张**
  // （现场画的那一张已经在了）。
  const artifactImages = artifactImageRefsOf(call.result);

  // ⚠️ **归档失败如实说**（不静默）—— 生成成功了、但资料库里**没有**
  // ⇒ ⇒ 重开取不回 ⇒ ⇒ 用户得知道这件事（与移动端同一句口径）。
  const archiveErrorRaw =
    call.result && typeof call.result === 'object' && !Array.isArray(call.result)
      ? (call.result as { archiveErrorText?: unknown }).archiveErrorText
      : undefined;
  const archiveError =
    typeof archiveErrorRaw === 'string' && archiveErrorRaw !== ''
      ? archiveErrorRaw
      : null;

  // ⚠️ **视频内联** —— `generate_video` 的结果里带了视频（归档引用或直链）
  // ⇒ ⇒ 同样画在**这条消息里**（用户往回翻还能看见）⇒ ⇒ 与图片同一路。
  // ⚠️ 以前桌面端**一个 `<video>` 都没有** ⇒ ⇒ 视频生成了、归档了，
  // 对话里却**没有任何能看的东西** ⇒ ⇒ 用户只能去资料库翻。
  const video = videoAttachmentOf(call.result);

  // ⚠️ **结果卡片只显示 `report` 那一句** —— 事件／图片／视频那几半**已经画出来**了；
  // 再把原始 JSON 一并甩出来 ⇒ 用户看到的是一坨协议字节（而不是人话）。
  const report = a2uiReport(call.result);
  const displayOutput =
    (inlineEvents || images.length > 0 || artifactImages.length > 0 || video) && report
      ? { value: report }
      : undefined;

  return (
    <div className="flex flex-col gap-1">
      {inlineEvents ? <A2uiToolSurface events={inlineEvents} /> : null}
      {images.length > 0 ? (
        <div className="flex flex-col gap-2" data-testid="tool-call-images">
          {images.map((img, i) => (
            <img
              key={i}
              src={img.url}
              alt={img.size ? `generated image (${img.size})` : 'generated image'}
              className="max-h-96 w-auto max-w-full rounded-md border border-border"
            />
          ))}
        </div>
      ) : null}
      {artifactImages.length > 0 ? (
        <div className="flex flex-col gap-2" data-testid="tool-call-artifact-images">
          {artifactImages.map((ref, i) => (
            <ArtifactImageTile
              key={`${ref.artifactId}-${i}`}
              artifactId={ref.artifactId}
              testId={`tool-call-artifact-image-${i}`}
            />
          ))}
        </div>
      ) : null}
      {video ? (
        <div className="flex flex-col gap-2" data-testid="tool-call-video">
          <VideoAttachment
            artifactId={video.artifactId}
            url={video.url}
            testId="tool-call-video"
          />
        </div>
      ) : null}
      {call.name === 'bookkeeping_record' ? (
        // ⚠️ 记账走**自己的卡**（待入账/已入账/失败三态 ＋ 缺格点名）——
        // 通用审批卡只把 JSON 摊在 `<details>` 里，用户看不清「要记的是
        // 哪一笔」；而这一格恰恰要在**确认前**看清。
        <BookkeepingCard
          call={call}
          onApprove={onApprove ? () => onApprove() : undefined}
          onDeny={onDeny ? () => onDeny() : undefined}
        />
      ) : (
        <ToolPartRouter
          part={toToolUIPart(call, displayOutput)}
          toolName={call.name}
          input={call.args}
          fields={fields}
          title={call.description ?? call.name}
          onApprove={onApprove ? () => onApprove() : undefined}
          onDeny={onDeny ? () => onDeny() : undefined}
          onSubmitInput={
            onSubmitInput ? (_toolCallId, output) => onSubmitInput(output) : undefined
          }
        />
      )}
      {archiveError ? (
        <div
          className="px-2 text-xs text-muted-foreground"
          data-testid="tool-call-archive-error"
        >
          {/* ⚠️ **原话独立于 i18n 插值** —— 插值会被词表吃掉，
              这一句必须**原样**落在界面上（失败要原话说出来）。 */}
          {t('clientTools.notArchived')}
          {archiveError ? `：${archiveError}` : ''}
        </div>
      ) : null}
      {footerText(call) && (
        <div
          className="px-2 text-xs text-muted-foreground"
          data-testid="tool-call-report-status"
        >
          {footerText(call)}
        </div>
      )}
    </div>
  );
}

/**
 * The one-line footer: how long it took, and — more importantly —
 * whether the result actually made it back to the brain.
 */
function footerText(call: ToolCallMessage): string | null {
  switch (call.status) {
    case 'succeeded': {
      const took = call.latencyMs != null ? ` in ${call.latencyMs}ms` : '';
      // ⚠️ 叶区**自己**跑的工具 ⇒ ⇒ 结果**已经**在这一轮被模型用掉了
      // ⇒ ⇒ 写「随下一轮带回去」是**假的**（那一句在 local 这一路上
      // 会把「已经生效」说成「还没生效」）⇒ ⇒ 失败长得像成功。
      if (call.delivery === 'local') {
        return `done${took} · result used in this turn`;
      }
      // ⚠️ AG-UI 那一路**没有**旁路回传 ⇒ ⇒ 措辞不许写「reported to
      // telencephalon」⇒ ⇒ 那句话在那一路上是**假的**。
      if (call.delivery === 'inline') {
        return `done${took} · result carried in the next turn`;
      }
      return call.reported
        ? `done${took} · reported to telencephalon`
        : `done${took} · NOT reported to telencephalon`;
    }
    case 'failed':
      // ⚠️ 叶区自己跑的工具失败 ⇒ ⇒ 模型**这一轮**已经看到了失败
      // ⇒ ⇒ 措辞不许说「下一轮才带回去」。
      if (call.delivery === 'local') {
        return 'failed · the tool failed in this turn';
      }
      if (call.delivery === 'inline') {
        return 'failed · failure carried in the next turn';
      }
      return call.reported
        ? 'failed · reported to telencephalon'
        : 'failed · NOT reported to telencephalon';
    case 'awaiting-approval':
      return 'waiting for your approval';
    case 'awaiting-input':
      return 'waiting for your input';
    default:
      return null;
  }
}
