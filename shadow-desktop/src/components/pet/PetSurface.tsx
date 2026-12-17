/**
 * 桌宠那一面 —— **透明背景的桌面宠物**。
 *
 * ⚠️ **这一面只有一块画布** —— 桌宠不是聊天界面 ⇒ ⇒ 没有标题、没有按钮、
 *    没有底色 ⇒ ⇒ **页面底色必须是透明的**（不然桌宠就是一块矩形色块
 *    盖在桌面上）。
 *
 * ⚠️ **拖动 vs 点击** —— 桌宠要能**被拖走**，也要**点一下能唤起对话**
 *    ⇒ ⇒ 按下之后**先等一会儿**：没挪动 ⇒ 是点击；挪动了 ⇒ 拖窗口。
 *    ⚠️ **为什么不能一按下就拖** —— OS 的拖拽循环会把 mouseup 吃掉
 *    ⇒ ⇒ 点击事件**永远不会到** ⇒ ⇒ 点不开。
 *
 * ⚠️ **不许在宿主侧抠色** —— alpha 是**渲染侧**给的（离屏相机清屏色
 *    alpha=0）⇒ ⇒ 这里只管把 alpha 原样画出来。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { AvatarFace } from '../brand/AvatarFace';
import { fetchAvatarStatus, type AvatarStatus } from '../../lib/mirageAvatar';
import { useAvatarFrames } from '../../lib/useAvatarFrames';
import { safeInvokeOrThrow } from '../../lib/tauriSafe';

/** 按下多久之后还没挪动 ⇒ 算「拖动」而不是「点击」（毫秒）。 */
const DRAG_THRESHOLD_MS = 140;

/** 指针挪多远算「在拖」（像素）。 */
const DRAG_THRESHOLD_PX = 4;

export function PetSurface() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<AvatarStatus | null>(null);
  const [reason, setReason] = useState<string | null>(null);

  // ⚠️ **页面底色必须透明** —— 窗体是透明的（Rust 那一侧
  //    `transparent(true)`）⇒ ⇒ WebView 的底色也得透明。
  //    ⚠️ 用 `!important` ⇒ ⇒ 压得住全局样式表里那条 `body` 底色。
  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = 'html, body, #root { background: transparent !important; }';
    document.head.appendChild(style);
    return () => {
      style.remove();
    };
  }, []);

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

  // ⚠️ **只在「看得见」的时候拉帧** —— 桌宠窗是**启动时就建好**的
  //    （配置声明 ⇒ 与主窗同一条创建路径）⇒ ⇒ 它大部分时间是**藏着的**
  //    ⇒ ⇒ 藏着还拉帧 ＝ 白烧 360×640×4 的 IPC 带宽（12 fps ≈ 11 MB/s）
  //    ⇒ ⇒ 藏着就不拉。
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const v = await getCurrentWindow().isVisible();
        if (alive) setVisible(v);
      } catch {
        // 拿不到可见性 ⇒ ⇒ 当作不可见（宁可不拉帧，也不要白烧带宽）。
      }
    };
    void check();
    const timer = window.setInterval(check, 1000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  // ❷ **帧** —— 订阅那个**共用**的泵（这个窗口是一个**独立**的 JS 上下文
  //    ⇒ ⇒ 它有自己那一份泵 ⇒ ⇒ 桌面上的桌宠与应用内那一份**互不抢帧**）。
  useAvatarFrames(canvasRef, status?.ready === true && visible, setReason);

  const startDragging = useCallback(async () => {
    try {
      await getCurrentWindow().startDragging();
    } catch (e) {
      console.warn('[pet] 拖不动：', e);
    }
  }, []);

  const openMainWindow = useCallback(async () => {
    try {
      await safeInvokeOrThrow('show_window');
    } catch (e) {
      console.warn('[pet] 唤起主窗口失败：', e);
    }
  }, []);

  // ⚠️ **按下 → 先按住一会儿** —— 过了阈值还没挪 ⇒ 是点击；挪了 ⇒ 拖窗口。
  const press = useRef<{ x: number; y: number; timer: number | null; moved: boolean } | null>(
    null,
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      press.current = {
        x: e.clientX,
        y: e.clientY,
        moved: false,
        timer: window.setTimeout(() => {
          void startDragging();
        }, DRAG_THRESHOLD_MS),
      };
    },
    [startDragging],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const p = press.current;
      if (!p || p.moved) return;
      const moved =
        Math.abs(e.clientX - p.x) > DRAG_THRESHOLD_PX ||
        Math.abs(e.clientY - p.y) > DRAG_THRESHOLD_PX;
      if (!moved) return;
      p.moved = true;
      if (p.timer !== null) {
        window.clearTimeout(p.timer);
        p.timer = null;
      }
      void startDragging();
    },
    [startDragging],
  );

  const onPointerUp = useCallback(() => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    if (p.timer !== null) {
      window.clearTimeout(p.timer);
      p.timer = null;
    }
    // ⚠️ **没挪过 ⇒ 是点击** ⇒ ⇒ 唤起主窗口（桌宠是应用的入口之一）。
    if (!p.moved) void openMainWindow();
  }, [openMainWindow]);

  const ready = status?.ready === true;

  return (
    <div
      data-testid="pet-surface"
      className="fixed inset-0 flex items-center justify-center"
      style={{ background: 'transparent', cursor: 'grab' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {ready ? (
        <canvas
          ref={canvasRef}
          width={status.width}
          height={status.height}
          data-testid="pet-canvas"
          className="h-full w-full"
          style={{ objectFit: 'contain' }}
        />
      ) : (
        // ⚠️ **数字人起不来 ⇒ ⇒ 退回那张 2D 脸**（规格 §6）—— 不是一块空白。
        <AvatarFace size={96} label="Shadow" />
      )}
      {reason ? (
        <span data-testid="pet-reason" className="sr-only">
          {reason}
        </span>
      ) : null}
    </div>
  );
}
