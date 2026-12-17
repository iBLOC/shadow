/**
 * 桌宠窗口 —— 前端侧的**身份**。
 *
 * ⚠️ **为什么靠 label 认** —— 桌宠那一面与主界面**是同一个前端包**
 *    （同一个 index.html、同一个 bundle）⇒ ⇒ 只能靠**窗口自己是谁**
 *    来分流 ⇒ ⇒ 窗口 label 就是那个身份。
 *    ⚠️ label 与 Rust 侧 `PET_LABEL` 一一对应。
 */
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauri } from './platform';

/** 桌宠窗口的 label —— 与 Rust 侧 `PET_LABEL` 一一对应。 */
export const PET_WINDOW_LABEL = 'pet';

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
