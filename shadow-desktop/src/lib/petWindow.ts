/**
 * 桌宠窗口 —— 前端侧的**身份**。
 *
 * ⚠️ **为什么靠 label 认** —— 桌宠那一面与主界面**是同一个前端包**
 *    （同一个 index.html、同一个 bundle）⇒ ⇒ 只能靠**窗口自己是谁**
 *    来分流 ⇒ ⇒ 窗口 label 就是那个身份。
 *    ⚠️ label 与 Rust 侧 `PET_LABEL` 一一对应。
 *
 * ⚠️ **「我现在看得见吗」—— Rust 侧说了算** —— 桌宠的显示／隐藏都是
 *    Rust 做的（`open_pet()` / `close_pet()`）⇒ ⇒ 它**本来就知道**
 *    ⇒ ⇒ 它直接发事件告诉这一面（`pet://visibility`）
 *    ⇒ ⇒ 这一面不必靠轮询去问一件后端已经知道的事。
 *    ⚠️ 事件名与载荷与 Rust 侧 `PET_VISIBILITY_EVENT` / `PetVisibility`
 *    **一一对应**（改了就是断链）。
 */
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauri } from './platform';
import { safeEventListen } from './tauriSafe';

/** 桌宠窗口的 label —— 与 Rust 侧 `PET_LABEL` 一一对应。 */
export const PET_WINDOW_LABEL = 'pet';

/** **桌宠可见性**事件名 —— 与 Rust 侧 `PET_VISIBILITY_EVENT` 一一对应。 */
export const PET_VISIBILITY_EVENT = 'pet://visibility';

/** 可见性载荷 —— 与 Rust 侧 `PetVisibility` 一一对应。 */
export interface PetVisibility {
  /** 桌宠现在**看得见**吗。 */
  visible: boolean;
}

/** 这一面是不是**桌宠那一面**（不是主界面）。 */
export function isPetWindow(): boolean {
  if (!isTauri()) return false;
  try {
    return getCurrentWindow().label === PET_WINDOW_LABEL;
  } catch (e) {
    // ⚠️ 拿不到 label ⇒ ⇒ 宁可当成主界面（不许把主界面画成桌宠）。
    return false;
  }
}

/**
 * 订阅「桌宠露出来了／收起来了」。
 *
 * ⚠️ **为什么这一格不许省** —— 桌宠的**画面**是这一面**自己拉帧**画的
 *    ⇒ ⇒ 它必须知道「我现在看得见吗」
 *    ⇒ ⇒ 而这件事 Rust 侧**本来就知道** ⇒ ⇒ 直接问它，别轮询。
 *    ⚠️ **轮询那一格的两个真缺陷**（2026-12-19 真机读数）：
 *      ❶ 窗**藏着**时浏览器把隐藏页的计时器降频 ⇒ ⇒ 极端时到分钟级
 *         ⇒ ⇒ 桌宠露出来后可能**几十秒**才知道自己露出来了。
 *      ❷ 轮询**问不到**就当「看不见」⇒ ⇒ 一次失败 ⇒ ⇒ 桌宠**永远**
 *         不拉帧 ⇒ ⇒ 小窗里永远没有人偶。
 *    ⇒ ⇒ **事件是主路**（Rust 主动说），轮询只当兜底。
 *
 * @returns 退订函数。
 */
export function subscribePetVisibility(
  onVisibility: (visible: boolean) => void,
): () => void {
  // ⚠️ **`safeEventListen` 是 async** ⇒ ⇒ 退订函数要**晚一点**才拿到
  //    ⇒ ⇒ 自己兜住（组件先卸载了 ⇒ ⇒ 拿到就立刻退订）。
  let unlisten: (() => void) | null = null;
  let cancelled = false;
  void safeEventListen<PetVisibility>(PET_VISIBILITY_EVENT, (payload) => {
    onVisibility(Boolean(payload?.visible));
  }).then((off) => {
    if (cancelled) {
      off();
      return;
    }
    unlisten = off;
  });
  return () => {
    cancelled = true;
    unlisten?.();
    unlisten = null;
  };
}
