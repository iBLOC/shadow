import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, Workflow, Play, MessageSquare, X } from 'lucide-react';
import { useTelencephalonStore } from '../stores/telencephalonStore';
import { telencephalonClient, type FlowMeta } from '../lib/telencephalonClient';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { EmptyState } from '../components/ui/empty-state';
import { Input } from '../components/ui/input';

export function FlowsPage() {
  const { t } = useTranslation();
  const flows = useTelencephalonStore((s) => s.flows);
  const refreshFlows = useTelencephalonStore((s) => s.refreshFlows);
  const [running, setRunning] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  /**
   * **一次暂停在等的那些事**（2026-11-20）—— 有值 ⇒ 界面给「回答/放弃」。
   *
   * ⚠️ 那枚 `interruptId` 是**官方那把钥匙**：resume 要**逐字**带它回去
   * ⇒ ⇒ 现编一枚 ⇒ 服务端 404（「答的不是那一次」）。
   */
  const [pendingPause, setPendingPause] = useState<{
    flowId: string;
    interruptId: string;
    message: string;
  } | null>(null);
  const [answer, setAnswer] = useState('');
  const [answering, setAnswering] = useState(false);

  useEffect(() => { void refreshFlows(); }, [refreshFlows]);

  const run = async (f: FlowMeta) => {
    setRunning(f.id);
    setResult(null);
    setPendingPause(null);
    try {
      // ⚠️ **按 id 跑**（P3）：服务端只有 `/api/flows/{id}/run` ⇒ ⇒
      //    `FlowMeta` 本来就带 id ⇒ ⇒ 零额外往返。
      const r = await telencephalonClient.runFlow(f.id, { example: 'input' });
      // ⚠️ **暂停不是失败** —— 它有**自己的结局**（`status:"paused"`）⇒ ⇒
      //    这里把「在等什么」说清楚 ＋ **记下那枚 id**（回答要带它回去）
      //    ⇒ ⇒ 而不是把 `outputs` 显示成 `undefined`（失败长得像成功）。
      if (r.status === 'paused') {
        const ask = r.requestedInput?.message ?? '';
        const id = r.requestedInput?.id ?? '';
        setPendingPause({ flowId: f.id, interruptId: id, message: ask });
        setResult(ask || t('flows.paused'));
      } else if (r.status === 'cancelled') {
        setResult(t('flows.cancelled'));
      } else {
        setResult(JSON.stringify(r.outputs, null, 2));
      }
    } catch (e) {
      setResult(`Error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setRunning(null);
    }
  };

  /**
   * **回答/放弃一次暂停**（2026-11-20）—— 官方 `ResumeEntry` 家族。
   *
   * ⚠️ `interruptId` **逐字**来自暂停那一次（`pendingPause`）⇒ ⇒ 钥匙
   * 不许现编。回答之后的结局还是**三值**（可能再暂停 ⇒ 界面继续等）。
   */
  const respond = async (status: 'resolved' | 'cancelled') => {
    if (!pendingPause) return;
    setAnswering(true);
    try {
      const r = await telencephalonClient.resumeFlow(
        pendingPause.flowId,
        pendingPause.interruptId,
        status,
        status === 'resolved' ? answer : undefined,
      );
      if (r.status === 'paused') {
        // **再停一次** —— 一次 run 可以问多轮 ⇒ 换成新的那一枚继续等。
        const ask = r.requestedInput?.message ?? '';
        const id = r.requestedInput?.id ?? '';
        setPendingPause({ flowId: pendingPause.flowId, interruptId: id, message: ask });
        setResult(ask || t('flows.paused'));
      } else if (r.status === 'cancelled') {
        setPendingPause(null);
        setResult(t('flows.cancelled'));
      } else {
        setPendingPause(null);
        setResult(JSON.stringify(r.outputs, null, 2));
      }
      setAnswer('');
    } catch (e) {
      setResult(`Error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setAnswering(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1>{t('flows.title')}</h1>
          <p className="subtitle">{t('flows.subtitle')}</p>
        </div>
        <Button variant="ghost" icon={<RefreshCw size={18} />} onClick={() => void refreshFlows()}>
          {t('flows.refresh')}
        </Button>
      </header>

      <Card>
        <CardContent className="p-0">
          {flows.length === 0 ? (
            <EmptyState
              icon={<Workflow size={48} />}
              title={t('flows.emptyTitle')}
              description={t('flows.emptyHint')}
              size="sm"
              className="py-12"
            />
          ) : (
            <table className="w-full">
              <thead>
                <tr className="border-b border-border text-left text-sm text-muted-foreground">
                  <th className="px-4 py-3 font-medium">{t('flows.name')}</th>
                  <th className="px-4 py-3 font-medium">{t('flows.version')}</th>
                  <th className="px-4 py-3 font-medium">{t('flows.tags')}</th>
                  <th className="px-4 py-3 font-medium">{t('flows.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {flows.map((f) => (
                  <tr key={f.id} className="border-b border-border last:border-b-0">
                    <td className="px-4 py-3 text-sm font-medium">{f.name}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{f.version}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {(f.tags ?? []).join(', ')}
                    </td>
                    <td className="px-4 py-3">
                      <Button
                        size="sm"
                        variant="outline"
                        icon={<Play size={14} />}
                        loading={running === f.id}
                        onClick={() => void run(f)}
                      >
                        {running === f.id ? t('flows.running') : t('flows.run')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {pendingPause && (
        <Card>
          <CardContent className="flex flex-col gap-3 p-4">
            <div className="text-sm font-medium">{pendingPause.message || t('flows.paused')}</div>
            <div className="flex items-center gap-2">
              <Input
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder={t('flows.answerPlaceholder')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void respond('resolved');
                }}
              />
              <Button
                size="sm"
                icon={<MessageSquare size={14} />}
                loading={answering}
                onClick={() => void respond('resolved')}
              >
                {t('flows.answer')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                icon={<X size={14} />}
                disabled={answering}
                onClick={() => void respond('cancelled')}
              >
                {t('flows.abandon')}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {result && (
        <pre className="max-h-64 overflow-auto rounded-md border border-border bg-muted/40 p-3 text-sm">
          {result}
        </pre>
      )}
    </div>
  );
}
