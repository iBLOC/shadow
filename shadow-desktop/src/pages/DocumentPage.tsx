// 记录模式 — /document/:taskId 页面数据展示。
//
// 纯 HTML 表格展示 task 事件数据（recording_events 命令，同 RecordingPage
// 的数据源）＋ **Univer 任务工作簿编辑器**（DOC-01/02/03，见
// components/document/UniverSheet.tsx：快照加载 / 防抖自动保存 / 发布到
// 飞书——真浏览器读数由 scripts/prove-univer-sheet-mount.mjs 负责）。

import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { ArrowLeft, FileText, Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';

// DOC-01 — 编辑器面（Univer）。懒加载：主包不背表格引擎的体积。
const UniverSheet = lazy(() =>
  import('../components/document/UniverSheet').then((m) => ({ default: m.UniverSheet })),
);

interface RecordingEvent {
  id: string;
  session_id: string;
  event_type: 'audio' | 'video';
  start_rel_ms: number;
  end_rel_ms: number;
  content: string;
  person_ids: string[];
  confidence: number;
}

interface SummaryReport {
  id: string;
  session_id: string;
  text: string;
  person_names: string[];
  event_count: number;
  time_range: [number, number];
}

export function DocumentPage() {
  const { t } = useTranslation();
  const { taskId = '' } = useParams<{ taskId: string }>();
  const navigate = useNavigate();
  const [events, setEvents] = useState<RecordingEvent[]>([]);
  const [report, setReport] = useState<SummaryReport | null>(null);
  const [loading, setLoading] = useState(true);
  /**
   * ⚠️ **「读不到」≠「没有」** —— 以前这里读失败是 `.catch(() => setEvents([]))`
   * ⇒ ⇒ 页面显示「No events recorded for this session.」⇒ ⇒ **读不到被说成没有**
   * ⇒ ⇒ 现在：**记住失败**（原文原因）⇒ ⇒ 渲染时**说「读不到」**
   * ⇒ ⇒ 那个「没有事件」的文案**只在真的读到空列表时**出现。
   */
  const [eventsError, setEventsError] = useState<string | null>(null);
  /** ⚠️ 同上：报告读失败也不许装作「没有报告」。 */
  const [reportError, setReportError] = useState<string | null>(null);

  useEffect(() => {
    if (!taskId) return;
    setLoading(true);
    invoke<RecordingEvent[]>('recording_events', { sessionId: taskId })
      .then((evts) => {
        setEvents(evts);
        setEventsError(null);
      })
      .catch((e: unknown) => {
        // ⚠️ **不许**把「读不到」渲染成「一个都没有」⇒ ⇒ 记下原因。
        setEvents([]);
        setEventsError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setLoading(false));
    invoke<SummaryReport | null>('recording_report', { sessionId: taskId })
      .then((r) => {
        setReport(r);
        setReportError(null);
      })
      .catch((e: unknown) =>
        setReportError(e instanceof Error ? e.message : String(e)),
      );
  }, [taskId]);

  if (!taskId) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        {t('document.missingTaskId')}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      {/* header */}
      <div className="flex items-center gap-3">
        <button
          className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-muted"
          onClick={() => navigate(-1)}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('document.back')}
        </button>
        <span className="font-mono text-sm font-medium">{taskId}</span>
      </div>

      {/* 总结报告 */}
      {report && (
        <div className="rounded-lg border border-green-500/40 bg-green-500/5 p-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <FileText className="h-4 w-4 text-green-500" />
            {t('document.summaryReport')}
          </div>
          <pre className="mt-2 whitespace-pre-wrap break-words text-sm">{report.text}</pre>
          <div className="mt-2 text-xs text-muted-foreground">
            {t('document.reportMeta', {
              count: report.event_count,
              people: report.person_names.join(', ') || t('document.noParticipants'),
            })}
          </div>
        </div>
      )}

      {/* ⚠️ 报告读不到 ⇒ 说「读不到」，**不**装作「没有报告」 */}
      {reportError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {t('document.reportUnreadable', { reason: reportError })}
        </div>
      )}

      {/* DOC-01/02/03 — 任务工作簿（Univer 编辑器；读不到/还没创建由组件自己说清） */}
      <Suspense
        fallback={(
          <div className="flex justify-center p-4">
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          </div>
        )}
      >
        <UniverSheet taskId={taskId} />
      </Suspense>

      {/* 事件表 */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center p-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : eventsError ? (
          /* ⚠️ 「读不到」≠「没有」⇒ ⇒ 这一格说「读不到」＋原因 */
          <div className="flex items-center justify-center p-8 text-sm text-destructive">
            {t('document.eventsUnreadable', { reason: eventsError })}
          </div>
        ) : events.length === 0 ? (
          <div className="flex items-center justify-center p-8 text-sm text-muted-foreground">
            {t('document.noEvents')}
          </div>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">{t('document.colType')}</th>
                <th className="px-3 py-2">{t('document.colTime')}</th>
                <th className="px-3 py-2">{t('document.colContent')}</th>
                <th className="px-3 py-2">{t('document.colConfidence')}</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e, i) => (
                <tr key={e.id} className="border-b border-border/50">
                  <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{i + 1}</td>
                  <td className="px-3 py-2">
                    <span className={cn(
                      'rounded px-1.5 py-0.5 text-[10px] font-medium',
                      e.event_type === 'audio' ? 'bg-blue-500/10 text-blue-600' : 'bg-green-500/10 text-green-600'
                    )}>
                      {e.event_type}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-muted-foreground">
                    {fmtTime(e.start_rel_ms)}–{fmtTime(e.end_rel_ms)}
                  </td>
                  <td className="px-3 py-2">{e.content}</td>
                  <td className="px-3 py-2 font-mono text-xs">{(e.confidence * 100).toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function fmtTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}