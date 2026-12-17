import { useEffect, useRef, useState } from 'react';
import { AvatarFace } from '../brand/AvatarFace';
import { fetchAvatarStatus, type AvatarStatus } from '../../lib/mirageAvatar';
import { useAvatarFrames } from '../../lib/useAvatarFrames';
import { useAvatarPanelStore } from '../../stores/avatarPanelStore';

/**
 * 陪伴形态 —— **应用内**那一份（**常驻**）。
 *
 * ⚠️ **为什么常驻一小块** —— 陪伴形态是两态：
 *    ❶ 应用开着 ⇒ ⇒ 形象在**应用里** ⇒ ⇒ 它得**一直看得见**，
 *       不是「要点一下才出现」⇒ ⇒ 这一块就常驻在应用右下角。
 *    ❷ 应用关掉 ⇒ ⇒ 形象变成**桌面上那只透明桌宠**（见 `PetSurface`）。
 *
 * ⚠️ **点它 ⇒ ⇒ 打开控制面板** —— 常驻块只负责「在」，
 *    驱骨／播动作那些操作在**对话页那个面板**里（面板开着时两块画布
 *    共用一个帧泵 ⇒ ⇒ 谁都不掉帧）。
 */
export function CompanionWidget() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<AvatarStatus | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const setPanelOpen = useAvatarPanelStore((s) => s.setOpen);

  // ❶ **问一次状态** —— 数字人在不在、为什么不在。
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

  const ready = status?.ready === true;

  // ❷ **帧** —— 订阅那个共用泵（不许自己拉帧）。
  useAvatarFrames(canvasRef, ready, setReason);

  return (
    <div
      data-testid="companion-widget"
      className="pointer-events-auto fixed bottom-4 right-4 z-40 flex cursor-pointer flex-col items-center"
      onClick={() => setPanelOpen(true)}
      title="Shadow"
    >
      {ready ? (
        <canvas
          ref={canvasRef}
          width={status.width}
          height={status.height}
          data-testid="companion-canvas"
          // ⚠️ **360×640 的帧缩到一小块** ⇒ ⇒ 超采样 ⇒ ⇒ 边缘不糊。
          className="h-[214px] w-[120px]"
          style={{ objectFit: 'contain' }}
        />
      ) : (
        // ⚠️ **数字人起不来 ⇒ ⇒ 退回那张 2D 脸**（规格 §6）—— 不是一块空白。
        <AvatarFace size={56} label="Shadow" />
      )}
      {reason ? (
        <span data-testid="companion-reason" className="sr-only">
          {reason}
        </span>
      ) : null}
    </div>
  );
}
