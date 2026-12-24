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
 *
 * ⚠️⚠️⚠️ **这一面与主弹窗那一面在「什么时候问状态」上不一样** ——
 *    ❶ **主弹窗**（`MirageAvatarDialog`）的 effect 挂在 `isOpen` 上
 *       ⇒ ⇒ 它**每次被打开时**都重新问一次状态
 *       ⇒ ⇒ 它永远问得到**当下**的真话。
 *    ❷ **桌宠这一面**的 effect 挂在 `[]`（只问一次）
 *       ⇒ ⇒ 而这个窗是**启动时就建好**的（`tauri.conf.json` 声明）
 *       ⇒ ⇒ 那一次采样常常落在「模型还在起」的那一刻
 *       （158 MB 的 VRM ＋ 着色器编译 ⇒ ⇒ 真机读数：进程起 ⇒ **14 秒**
 *       后才 `数字人起来了`）
 *       ⇒ ⇒ 采样到「还不行」就**再也没有第二次**
 *       ⇒ ⇒ ⇒ **小窗里永远没有人偶**（画布甚至都不会被挂上）。
 *    ⇒ ⇒ 下面：挂载问一次 ＋ **露出来时再问一次** ＋ **还没起来就继续问**。
 *
 * ⚠️⚠️ **「我现在看得见吗」—— 事件是主路，轮询是兜底** ——
 *    Rust 侧 `open_pet()` / `close_pet()` **本来就知道**桌宠什么时候被显示
 *    ⇒ ⇒ 它直接发事件告诉这一面（`pet://visibility`）⇒ ⇒ 不用等轮询。
 *    为什么不能只靠轮询：
 *      ❶ 窗**藏着**时浏览器把隐藏页的计时器降频 ⇒ ⇒ 极端时到分钟级
 *         ⇒ ⇒ 桌宠露出来后可能**几十秒**才知道自己露出来了。
 *      ❷ 轮询**问不到**就当「看不见」⇒ ⇒ 一次失败 ⇒ ⇒ 桌宠**永远**
 *         不拉帧 ⇒ ⇒ 小窗里永远没有人偶。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { AvatarFace } from '../brand/AvatarFace';
import { retireBootSplash } from '../../lib/bootSplash';
import { fetchAvatarStatus, type AvatarStatus } from '../../lib/mirageAvatar';
import { useAvatarFrames } from '../../lib/useAvatarFrames';
import { safeInvokeOrThrow } from '../../lib/tauriSafe';
import { subscribePetVisibility } from '../../lib/petWindow';
import { usePetSettingsStore } from '../../stores/petSettingsStore';

/** 按下多久之后还没挪动 ⇒ 算「拖动」而不是「点击」（毫秒）。 */
const DRAG_THRESHOLD_MS = 140;

/** 指针挪多远算「在拖」（像素）。 */
const DRAG_THRESHOLD_PX = 4;

/** **兜底**轮询的间隔（毫秒）—— 事件才是主路。 */
const VISIBILITY_POLL_MS = 1000;

/** **还没起来时**多久重问一次状态（毫秒）。 */
const STATUS_RETRY_MS = 1500;

export function PetSurface() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<AvatarStatus | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  // ⚠️ **桌宠设置** —— 尺寸变了 ⇒ ⇒ 离屏重建 ⇒ ⇒ 帧的宽高跟着变
  //    ⇒ ⇒ canvas 的后备存储必须跟上（否则新帧会被裁掉）。
  const petSettings = usePetSettingsStore((s) => s.settings);

  // ⚠️ **第一帧那张启动画片在这里退场** —— 它是「React 还没接手」那一瞬的
  //    占位 ⇒ ⇒ 平时由 `StartupScreen` 摘掉
  //    ⇒ ⇒ **桌宠这一面永远没有 StartupScreen**（它只画自己那块画布）
  //    ⇒ ⇒ 不摘 ⇒ ⇒ 小窗正中**永远**压着一枚蚀标（黑圆盘）——
  //    ⇒ ⇒ 那不是人偶，是启动画片。
  useEffect(() => {
    retireBootSplash();
  }, []);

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
  //    ⚠️ **这一格可以随时重来** —— 模型是异步起来的 ⇒ ⇒ 问一次不等于
  //    「问出来的就是最后的答案」。
  const readStatus = useCallback(async () => {
    const r = await fetchAvatarStatus();
    if (r.ok) {
      setStatus(r.value);
      setReason(r.value.ready ? null : r.value.reason);
    } else {
      setStatus(null);
      setReason(r.reason);
    }
  }, []);

  // ⚠️ **挂载时问一次** —— 窗是启动时就建好的 ⇒ ⇒ 这一问多半会撞上
  //    「模型还在起」⇒ ⇒ 所以它**不是唯一一次**（见下面两格）。
  useEffect(() => {
    void readStatus();
  }, [readStatus]);

  // ⚠️ **只在「看得见」的时候拉帧** —— 桌宠窗是**启动时就建好**的
  //    （配置声明 ⇒ 与主窗同一条创建路径）⇒ ⇒ 它大部分时间是**藏着的**
  //    ⇒ ⇒ 藏着还拉帧 ＝ 白烧 540×960×4 的 IPC 带宽（20 fps ≈ 41.5 MB/s）
  //    ⇒ ⇒ 藏着就不拉。
  const [visible, setVisible] = useState(false);
  // ⚠️ **轮询有没有成功过** —— 决定「问不到」时怎么办（见下面）。
  const pollWorks = useRef(false);

  useEffect(() => {
    let alive = true;
    const apply = (v: boolean) => {
      if (alive) setVisible(v);
    };
    // ❶ **主路：Rust 主动说「你露出来了／收起来了」**。
    const off = subscribePetVisibility(apply);
    // ❷ **兜底：轮询**（事件漏了也认得出来 —— 比如那一面挂上监听之前
    //    Rust 就已经把桌宠显示出来了）。
    const check = async () => {
      try {
        const v = await getCurrentWindow().isVisible();
        pollWorks.current = true;
        // ⚠️ **轮询只说「看见了」** —— 「收起来了」由事件说（Rust 那边
        //    才是真相）⇒ ⇒ 轮询**不许**把「收起来了」说成「看不见」。
        if (v) apply(true);
      } catch (e) {
        console.warn('[pet] 问不到可见性：', e);
        // ⚠️ **问不到不许把人偶锁在小窗外面** —— 轮询从来没成功过
        //    ⇒ ⇒ 按「看得见」处理（宁可多拉几帧，也不许小窗里
        //    永远没有人偶）。
        if (!pollWorks.current) apply(true);
      }
    };
    void check();
    const timer = window.setInterval(check, VISIBILITY_POLL_MS);
    return () => {
      alive = false;
      off();
      window.clearInterval(timer);
    };
  }, []);

  // ⚠️ **露出来了 ⇒ ⇒ 重新问一次状态** —— 窗是启动时就建好的 ⇒ ⇒ 挂载
  //    那一次采样可能落在「模型还没起来」的那一刻
  //    ⇒ ⇒ 露面时必须按**当下**的真话再问一次（主弹窗就是这么做的）。
  useEffect(() => {
    if (!visible) return;
    void readStatus();
    // ⚠️ **尺寸变了要重新问一次** —— 帧的宽高跟着状态走（2026-12-25）。
  }, [visible, readStatus, petSettings?.frameWidth, petSettings?.frameHeight]);

  // ⚠️ **还没起来 ⇒ ⇒ 继续问** —— 不许停在第一次的坏消息上
  //    （那是「失败长得像成功」的亲戚：画布永远不挂 ⇒ ⇒ 人偶永远不出现）。
  useEffect(() => {
    if (!visible) return;
    if (status?.ready === true) return;
    const timer = window.setInterval(() => {
      void readStatus();
    }, STATUS_RETRY_MS);
    return () => window.clearInterval(timer);
  }, [visible, status?.ready, readStatus]);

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
    },
    [openMainWindow],
  );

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
