import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, ArrowLeft, Download, Pencil, Play, RefreshCw, Trash2 } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
} from '../components/ui';
import { AvatarFace } from '../components/brand/AvatarFace';
import {
  fetchAvatarStatus,
  playAvatarMotionById,
  type AvatarStatus,
} from '../lib/mirageAvatar';
import { useAvatarFrames } from '../lib/useAvatarFrames';
import {
  deleteMotion,
  fetchMotionLibrary,
  fetchMotionLibraryRoot,
  readFileBytes,
  registerMotion,
  renameMotion,
  type MotionEntry,
  type MotionFailureKind,
} from '../lib/motionLibrary';
import { isTauri } from '../lib/platform';

/** 一次失败的读数 —— **分型 ＋ 后端原话**（不许合成一句「导入失败」）。 */
interface Failure {
  kind: MotionFailureKind;
  reason: string;
}

/**
 * 那一族失败**各是什么话** —— 界面按分型取话，不自己猜。
 *
 * ⚠️ **越界那一格是安全事件** —— 「那个路径不在动作库里」
 *    ⇒ ⇒ 不能与「文件太大」共用一句。
 */
function familyKey(kind: MotionFailureKind): string {
  switch (kind) {
    case 'not_installed':
      return 'motionLibrary.errorNotInstalled';
    case 'out_of_scope':
      return 'motionLibrary.errorOutOfScope';
    case 'unavailable':
      return 'motionLibrary.errorUnavailable';
    default:
      return 'motionLibrary.errorFailed';
  }
}

/** 把字节数说成人话（界面那一层，不塞进 i18n 模板的那半）。 */
function formatBytes(bytes: number): string {
  if (bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

/**
 * 预览台 —— **数字人真的在那儿播**（不是「点了就算数」）。
 *
 * ⚠️ **数字人起不来 ⇒ ⇒ 退回那张 2D 脸 ＋ 真实原因**（规格 §6）
 *    ⇒ ⇒ 不许画一块空白，也不许说「加载失败」。
 */
function AvatarStage({
  motionId,
  onFailure,
}: {
  motionId: string | null;
  onFailure: (reason: string) => void;
}) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<AvatarStatus | null>(null);
  const [reason, setReason] = useState<string | null>(null);

  // ⚠️ **失败回调放进 ref** —— 放进依赖里 ⇒ ⇒ 父组件每次重渲染都会重播一遍。
  const onFailureRef = useRef(onFailure);
  onFailureRef.current = onFailure;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const r = await fetchAvatarStatus();
      if (cancelled) return;
      if (r.ok) {
        setStatus(r.value);
        setReason(r.value.ready ? null : r.value.reason);
      } else {
        setStatus(null);
        setReason(r.reason);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useAvatarFrames(canvasRef, status?.ready === true, setReason);

  // ⚠️ **按 id 播** —— 内置与用户动作**同域唯一** ⇒ ⇒ 宿主只递 id。
  useEffect(() => {
    if (!motionId || status?.ready !== true) return;
    let stop = false;
    void (async () => {
      const r = await playAvatarMotionById(motionId);
      if (stop) return;
      if (!r.ok) {
        setReason(r.reason);
        onFailureRef.current(r.reason);
      }
    })();
    return () => {
      stop = true;
    };
  }, [motionId, status?.ready]);

  if (!status?.ready) {
    return (
      <div
        data-testid="motion-preview-fallback"
        className="flex flex-col items-center gap-2"
      >
        <AvatarFace size={96} label={t('layout.brandName')} />
        <p className="max-w-sm text-center text-sm text-muted-foreground">
          {t('motionLibrary.previewUnavailable')}
        </p>
        {reason && (
          <p
            data-testid="motion-preview-reason"
            className="max-w-sm break-all text-center text-xs text-muted-foreground/80"
          >
            {reason}
          </p>
        )}
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      width={status.width}
      height={status.height}
      data-testid="motion-preview-canvas"
      className="h-auto max-h-[40vh] w-auto max-w-full rounded-md border border-border"
      style={{ aspectRatio: `${status.width} / ${status.height}` }}
    />
  );
}

/**
 * **动作库管理页** —— 列出／导入／删除／改名／预览，五件事。
 *
 * ⚠️ **能力在 mirage 侧** —— 库根目录、清单、导入、删除、改名**全在 mirage**
 *    ⇒ ⇒ 这一页**只调接口**：不自己管目录、不自己解 `.mirage-motion`、
 *    不自己算校验 ⇒ ⇒ 「这个文件合不合法」**由 mirage 判**，界面照它的话显示。
 *
 * ⚠️ **失败要分型** —— 「本来就没有」（安静跳过）／「越界」（安全事件）／
 *    「真失败」（原因原文）三件事**处置不同** ⇒ ⇒ 这一层照 `kind` 分派。
 */
export function MotionLibraryPage() {
  const { t } = useTranslation();
  // ⚠️ **退出口**（2026-12-24）—— 这一页是「从设置里点进来的一层」⇒ ⇒
  //    打包端**没有浏览器后退键**（WebView2 无浏览器外壳）⇒ ⇒
  //    页面自己得给一个回去的出口，否则「进得来、退不出去」。
  const navigate = useNavigate();
  const location = useLocation();
  // ⚠️ **「有没有上一层」** —— react-router 给的 `location.key` 是 'default'
  //    时说明这是**第一条**历史（深链直接进来的）⇒ ⇒ 退历史退不动
  //    ⇒ ⇒ 那种情形改走「回设置页·数字人那一节」这条**具体**的路。
  const canGoBack = location.key !== 'default';
  const goBack = useCallback(() => {
    if (canGoBack) navigate(-1);
    else navigate('/settings?section=digitalHuman');
  }, [canGoBack, navigate]);
  const [entries, setEntries] = useState<MotionEntry[] | null>(null);
  const [root, setRoot] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<MotionEntry | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    const list = await fetchMotionLibrary();
    if (list.ok) {
      setEntries(list.value.entries);
      setRoot(list.value.root);
      // ⚠️ **两处「真话」不许藏** —— 内置库读不出来／索引读不出来，
      //    都是「静默缺失长得像成功」⇒ ⇒ 必须报出来。
      const truth = list.value.builtinError || list.value.loadError;
      if (truth) {
        setFailure({ kind: 'failed', reason: truth });
      } else {
        setFailure(null);
      }
    } else {
      // ⚠️ **读不到清单 ≠ 清单是空的** ⇒ ⇒ 不落成空数组（那是「失败长得像成功」）。
      setEntries(null);
      setFailure({ kind: list.kind, reason: list.reason });
    }
    const rootCall = await fetchMotionLibraryRoot();
    if (rootCall.ok) setRoot(rootCall.value.root);
    setLoading(false);
  }, []);

  /**
   * 一次失败**怎么处置** —— 按分型分派，不合成一句。
   *
   * ⚠️ **「本来就没有」⇒ ⇒ 安静跳过** —— 不是失败，不弹红条
   *    ⇒ ⇒ 只留一句轻的回执（后端原话）＋ 把清单刷新到最新的。
   */
  const onFailure = useCallback(
    async (f: Failure) => {
      if (f.kind === 'not_installed') {
        setFailure(null);
        setNotice(
          f.reason
            ? `${t('motionLibrary.errorNotInstalled')} · ${f.reason}`
            : t('motionLibrary.errorNotInstalled'),
        );
        await refresh();
        return;
      }
      setFailure(f);
    },
    [refresh, t],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const builtin = useMemo(
    () => (entries ?? []).filter((e) => e.origin === 'builtin'),
    [entries],
  );
  const user = useMemo(
    () => (entries ?? []).filter((e) => e.origin !== 'builtin'),
    [entries],
  );

  const onPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // ⚠️ **清空 value** —— 否则连着选同一个文件不再触发 change（用户会以为坏了）。
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setFailure(null);
    setNotice(null);
    try {
      const bytes = await readFileBytes(file);
      const r = await registerMotion(file.name, bytes);
      if (r.ok) {
        setNotice(`${t('motionLibrary.imported')} · ${r.value.displayName}`);
        await refresh();
      } else {
        await onFailure({ kind: r.kind, reason: r.reason });
      }
    } catch (err) {
      setFailure({
        kind: 'failed',
        reason: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const doRename = async (entry: MotionEntry) => {
    const displayName = draft.trim();
    if (displayName === '' || displayName === entry.displayName) {
      setEditingId(null);
      return;
    }
    setBusy(true);
    setFailure(null);
    setNotice(null);
    const r = await renameMotion(entry.id, displayName);
    setBusy(false);
    if (r.ok) {
      setNotice(`${t('motionLibrary.renamed')} · ${displayName}`);
      setEditingId(null);
      await refresh();
    } else {
      await onFailure({ kind: r.kind, reason: r.reason });
    }
  };

  const doDelete = async (entry: MotionEntry) => {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    const r = await deleteMotion(entry.id);
    setBusy(false);
    setPendingDelete(null);
    if (r.ok) {
      setNotice(`${t('motionLibrary.deleted')} · ${entry.displayName}`);
      await refresh();
    } else {
      await onFailure({ kind: r.kind, reason: r.reason });
    }
  };

  const renderRow = (entry: MotionEntry) => {
    const editing = editingId === entry.id;
    return (
      <Card key={entry.id} data-testid={`motion-entry-${entry.id}`}>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <CardTitle className="flex flex-wrap items-center gap-2">
                <span className="truncate">{entry.displayName}</span>
                {entry.origin === 'builtin' ? (
                  <Badge variant="secondary">{t('motionLibrary.builtin')}</Badge>
                ) : (
                  <Badge variant="outline">{t('motionLibrary.user')}</Badge>
                )}
                {/* ⚠️ **文件不在位要说出来** —— 那一格是「未安装」，
                    预览它必然失败 ⇒ ⇒ 不许让它看着像一条好动作。 */}
                {!entry.installed && (
                  <Badge variant="destructive" data-testid={`motion-entry-missing-${entry.id}`}>
                    {t('motionLibrary.missingFile')}
                  </Badge>
                )}
                {previewId === entry.id && (
                  <Badge variant="default" data-testid="motion-entry-playing">
                    {t('motionLibrary.playing')}
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="break-all">
                <span className="font-mono">{entry.id}</span>
                {' · '}
                {t('motionLibrary.duration')} {entry.durationMs} ms
                {' · '}
                {t('motionLibrary.fps')} {entry.fps}
                {' · '}
                {t('motionLibrary.bones')} {entry.boneCount}
                {' · '}
                {t('motionLibrary.keys')} {entry.keyCount}
                {' · '}
                {t('motionLibrary.size')} {formatBytes(entry.sizeBytes)}
                {entry.fileName ? ` · ${entry.fileName}` : ''}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {editing ? (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                data-testid={`motion-rename-input-${entry.id}`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={t('motionLibrary.renamePlaceholder')}
                className="max-w-xs"
              />
              <Button
                size="sm"
                disabled={busy}
                data-testid={`motion-rename-save-${entry.id}`}
                onClick={() => void doRename(entry)}
              >
                {t('motionLibrary.renameSave')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => setEditingId(null)}
              >
                {t('motionLibrary.renameCancel')}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={!entry.installed}
                data-testid={`motion-preview-${entry.id}`}
                onClick={() => setPreviewId(entry.id)}
                icon={<Play className="h-4 w-4" />}
              >
                {t('motionLibrary.preview')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                data-testid={`motion-rename-${entry.id}`}
                onClick={() => {
                  setEditingId(entry.id);
                  setDraft(entry.displayName);
                }}
                icon={<Pencil className="h-4 w-4" />}
              >
                {t('motionLibrary.rename')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                data-testid={`motion-delete-${entry.id}`}
                onClick={() => setPendingDelete(entry)}
                icon={<Trash2 className="h-4 w-4" />}
              >
                {t('motionLibrary.delete')}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    );
  };

  const webBuild = !isTauri();

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>{t('motionLibrary.title')}</h1>
          <p className="subtitle">{t('motionLibrary.subtitle')}</p>
        </div>
        {/* ⚠️ **退出口**（2026-12-24）—— 这一页进得来就**退得回去**。
            范式照仓里既有的那一颗（`DocumentPage` 页头的返回键：
            ArrowLeft ＋ 一句「返回」＋ 退回上一层）。 */}
        <button
          type="button"
          data-testid="motion-library-back"
          onClick={goBack}
          title={t('motionLibrary.backHint')}
          className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-muted"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('motionLibrary.back')}
        </button>
      </header>

      {webBuild && (
        <Card>
          <CardContent className="space-y-1 text-sm">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-muted-foreground" />
              <span>{t('motionLibrary.webBuild')}</span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ⚠️ **失败那一行是后端的原话** —— 不是一句「导入失败」。
          上面那句话是**按分型**取的（越界＝安全事件）。 */}
      {failure && (
        <Card className="mb-4" data-testid="motion-failure">
          <CardContent className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4" />
              <span>{t(familyKey(failure.kind))}</span>
              <Badge variant="outline" data-testid="motion-failure-code">
                {failure.kind}
              </Badge>
            </div>
            <div className="break-all text-xs text-destructive" data-testid="motion-failure-reason">
              {failure.reason}
            </div>
          </CardContent>
        </Card>
      )}

      {notice && (
        <Card className="mb-4" data-testid="motion-notice">
          <CardContent className="flex items-center gap-2 text-sm">
            <span className="break-all">{notice}</span>
          </CardContent>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept=".mirage-motion"
          className="hidden"
          data-testid="motion-import-input"
          onChange={(e) => void onPickFile(e)}
        />
        <Button
          disabled={busy || webBuild}
          data-testid="motion-import-button"
          onClick={() => fileRef.current?.click()}
          icon={<Download className="h-4 w-4" />}
        >
          {t('motionLibrary.import')}
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          data-testid="motion-refresh"
          onClick={() => void refresh()}
          icon={<RefreshCw className="h-4 w-4" />}
        >
          {t('motionLibrary.refresh')}
        </Button>
        {root && (
          <code
            className="break-all text-xs text-muted-foreground"
            data-testid="motion-library-root"
          >
            {root}
          </code>
        )}
      </div>

      <div className="mb-6 flex justify-center">
        <AvatarStage
          motionId={previewId}
          onFailure={(reason) => setFailure({ kind: 'failed', reason })}
        />
      </div>

      {loading && (
        <div className="text-sm text-muted-foreground" data-testid="motion-loading">
          {t('motionLibrary.loading')}
        </div>
      )}

      {!loading && !failure && entries && entries.length === 0 && (
        <EmptyState
          title={t('motionLibrary.emptyTitle')}
          description={t('motionLibrary.emptyDescription')}
        />
      )}

      {!loading && builtin.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">{t('motionLibrary.builtinTitle')}</h2>
          <div className="grid gap-4 md:grid-cols-2">{builtin.map(renderRow)}</div>
        </section>
      )}

      {!loading && (
        <section className="mt-6 space-y-2">
          <h2 className="text-lg font-semibold">{t('motionLibrary.userTitle')}</h2>
          {user.length === 0 ? (
            <EmptyState
              size="sm"
              title={t('motionLibrary.userEmptyTitle')}
              description={t('motionLibrary.userEmptyDescription')}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">{user.map(renderRow)}</div>
          )}
        </section>
      )}

      {/* ⚠️ **删除要确认** —— 不可逆的动作不许一点就掉。 */}
      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogContent data-testid="motion-delete-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('motionLibrary.deleteConfirmTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete
                ? `${t('motionLibrary.deleteConfirmBody')} · ${pendingDelete.displayName}`
                : t('motionLibrary.deleteConfirmBody')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('motionLibrary.renameCancel')}</AlertDialogCancel>
            <AlertDialogAction
              data-testid="motion-delete-confirm"
              onClick={() => {
                if (pendingDelete) void doDelete(pendingDelete);
              }}
            >
              {t('motionLibrary.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
