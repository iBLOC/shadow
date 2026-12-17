import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from '../ui/modal';
import { Button } from '../ui/button';
import { AvatarFace } from '../brand/AvatarFace';
import {
  MIRAGE_RAISE_ARM,
  drawAvatarFrame,
  fetchAvatarFrame,
  fetchAvatarNaturalState,
  fetchAvatarStatus,
  playAvatarMotion,
  resetAvatar,
  sendAvatarPose,
  setAvatarNaturalEnabled,
  setAvatarNaturalSpeaking,
  type AvatarNaturalState,
  type AvatarStatus,
} from '../../lib/mirageAvatar';

/** 取帧的间隔（毫秒）—— 10 fps（小窗档；见 lib/mirageAvatar.ts 的带宽口径）。 */
const FRAME_INTERVAL_MS = 100;

/** 读自然动作状态的间隔（毫秒）—— 读数面不必跟帧一样快。 */
const NATURAL_POLL_MS = 400;

/**
 * 数字人 —— 对话页右上角那张脸点开的那一块。
 *
 * ⚠️ **数字人起不来 ⇒ ⇒ 退回那张 2D 脸**（规格 §6）
 *    ⇒ ⇒ 不是一块空白，也不是一句「加载失败」
 *    ⇒ ⇒ 2D 脸 ＋ **真实原因**。
 *
 * ⚠️ **不许假装有画面** —— 拿不到帧就不画（而不是画一张空的 canvas）。
 */
export function MirageAvatarDialog({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<AvatarStatus | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [natural, setNatural] = useState<AvatarNaturalState | null>(null);

  // ❶ **问一次状态** —— 数字人在不在、为什么不在。
  useEffect(() => {
    if (!isOpen) return;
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
  }, [isOpen]);

  // ❷ **帧循环** —— 只有数字人真的在才跑（不在 ⇒ 不画空白 canvas）。
  useEffect(() => {
    if (!isOpen || !status?.ready) return;
    let stop = false;
    let inFlight = false;
    const tick = async () => {
      if (stop || inFlight) return;
      inFlight = true;
      try {
        const r = await fetchAvatarFrame();
        if (!stop && r.ok) drawAvatarFrame(canvasRef.current, r.value);
      } finally {
        inFlight = false;
      }
    };
    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, FRAME_INTERVAL_MS);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [isOpen, status?.ready]);

  // ❸ **自然动作层** —— 形象待机时也要有活气（不是只循环一个写死的动作）。
  //
  // ⚠️ **开着它 ⇒ ⇒ 宿主自己会挑动作**（冷却 ＋ 防抖 ＋ 去重 ＋ 可复现随机源）
  // ⇒ ⇒ 界面只要负责「把读数显示出来」。
  useEffect(() => {
    if (!isOpen || !status?.ready) return;
    let stop = false;
    void (async () => {
      const r = await setAvatarNaturalEnabled(true);
      if (!stop && !r.ok) setReason(r.reason);
    })();
    return () => {
      stop = true;
    };
  }, [isOpen, status?.ready]);

  // ❹ **「现在在播哪条」** —— 读数轮询（**不是那个正式的场景报告通道**）。
  useEffect(() => {
    if (!isOpen || !status?.ready) return;
    let stop = false;
    const tick = async () => {
      const r = await fetchAvatarNaturalState();
      if (stop) return;
      if (r.ok) setNatural(r.value);
    };
    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, NATURAL_POLL_MS);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [isOpen, status?.ready]);

  const ready = status?.ready === true;

  const run = async (fn: () => Promise<unknown>) => {
    const r = (await fn()) as { ok: boolean; reason?: string };
    if (!r.ok && r.reason) setReason(r.reason);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('mirage.title')}
      description={t('mirage.description')}
    >
      <div className="flex flex-col items-center gap-3">
        {ready ? (
          <canvas
            ref={canvasRef}
            width={status.width}
            height={status.height}
            data-testid="mirage-canvas"
            className="rounded-md border border-border"
          />
        ) : (
          <div data-testid="mirage-fallback" className="flex flex-col items-center gap-2">
            <AvatarFace size={120} label={t('layout.brandName')} />
            <p className="max-w-sm text-center text-sm text-muted-foreground">
              {t('mirage.fallback')}
            </p>
            {/* ⚠️ **真实原因单独一行** —— 它是**诊断文本**（系统／库的原话），
                不是一句要翻译的 UI 短语 ⇒ ⇒ 不塞进 i18n 模板里。 */}
            {reason ? (
              <p
                data-testid="mirage-reason"
                className="max-w-sm break-words text-center text-xs text-muted-foreground/80"
              >
                {reason}
              </p>
            ) : null}
          </div>
        )}
        {natural ? (
          // ⚠️ **后两行是诊断读数**（key=value）—— 它们是**读数面**，不是 UI 文案
          //    ⇒ ⇒ 与「真实原因」同一族：不塞进 i18n 模板。
          <div
            data-testid="mirage-natural"
            className="flex w-full flex-col items-center gap-1 text-xs text-muted-foreground"
          >
            <p data-testid="mirage-natural-now">
              {t('mirage.naturalNowPlaying')}：
              {natural.currentNameZh ?? t('mirage.naturalIdleNow')}
              {natural.currentId
                ? `（${natural.currentId} · ${natural.positionMs}/${natural.durationMs ?? 0} ms）`
                : ''}
            </p>
            <p data-testid="mirage-natural-switches">
              {t('mirage.naturalSwitches')}：
              {natural.switches.length > 0
                ? natural.switches
                    .map((s) => `${s.atMs}ms ${s.id}`)
                    .join(' · ')
                : '—'}
            </p>
            <p data-testid="mirage-natural-counters">
              counters: played={natural.played} debounce={natural.rejectedDebounce} gap=
              {natural.rejectedGap} dedup={natural.rejectedDuplicate} cooldown=
              {natural.rejectedCooldown} skipped={natural.cooldownSkipped} library=
              {natural.libraryLen}
            </p>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!ready}
            data-testid="mirage-natural-toggle"
            onClick={() => void run(() => setAvatarNaturalEnabled(!(natural?.enabled ?? false)))}
          >
            {t('mirage.naturalToggle')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!ready}
            data-testid="mirage-natural-speaking"
            onClick={() => void run(() => setAvatarNaturalSpeaking(!(natural?.speaking ?? false)))}
          >
            {natural?.speaking ? t('mirage.naturalSpeaking') : t('mirage.naturalIdle')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!ready}
            data-testid="mirage-raise-arm"
            onClick={() => void run(() => sendAvatarPose(MIRAGE_RAISE_ARM))}
          >
            {t('mirage.raiseArm')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!ready}
            data-testid="mirage-play-motion"
            onClick={() => void run(() => playAvatarMotion())}
          >
            {t('mirage.playMotion')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!ready}
            data-testid="mirage-reset"
            onClick={() => void run(() => resetAvatar())}
          >
            {t('mirage.reset')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
