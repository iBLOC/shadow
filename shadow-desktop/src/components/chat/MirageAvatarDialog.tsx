import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from '../ui/modal';
import { Button } from '../ui/button';
import { AvatarFace } from '../brand/AvatarFace';
import {
  MIRAGE_RAISE_ARM,
  drawAvatarFrame,
  fetchAvatarFrame,
  fetchAvatarStatus,
  playAvatarMotion,
  resetAvatar,
  sendAvatarPose,
  type AvatarStatus,
} from '../../lib/mirageAvatar';

/** 取帧的间隔（毫秒）—— 10 fps（小窗档；见 lib/mirageAvatar.ts 的带宽口径）。 */
const FRAME_INTERVAL_MS = 100;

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
        <div className="flex flex-wrap items-center justify-center gap-2">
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
