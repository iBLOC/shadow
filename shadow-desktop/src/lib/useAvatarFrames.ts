import { useEffect, useRef, type RefObject } from 'react';
import { drawAvatarFrame, subscribeFrames } from './mirageAvatar';

/**
 * 把数字人的帧**画到这块画布**上 —— 一个泵，多块画布。
 *
 * ⚠️ **为什么不自己拉帧** —— 渲染器**只有一份**（进程里那一个 `Avatar`）
 *    ⇒ ⇒ 两处各拉各的会互相抢锁 ⇒ ⇒ 帧率被对半分
 *    ⇒ ⇒ 这里只**订阅**那个泵。
 */
export function useAvatarFrames(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  enabled: boolean,
  onError?: (reason: string) => void,
): void {
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    if (!enabled) return;
    const off = subscribeFrames((frame, reason) => {
      if (!frame) {
        // ⚠️ **失败要说出为什么** —— 帧通道把渲染侧的真实原因带回来了。
        onErrorRef.current?.(reason ?? '取帧失败');
        return;
      }
      drawAvatarFrame(canvasRef.current, frame);
    });
    return off;
  }, [enabled, canvasRef]);
}
