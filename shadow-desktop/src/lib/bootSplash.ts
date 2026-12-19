/**
 * 第一帧那张启动画片（`index.html` 里的 `#boot-splash`）—— **文档级**的占位。
 *
 * ⚠️ **它不属于任何一个 React 组件** —— 它写在 `index.html` 里 ⇒ ⇒ 在 React
 *    挂载**之前**它就已经在那儿了 ⇒ ⇒ **谁先挂载谁负责摘**。
 *
 * ⚠️⚠️ **平时摘它的是 `StartupScreen`** ⇒ ⇒ **桌宠那一面永远没有
 *    StartupScreen**（它只画自己那块画布）⇒ ⇒ 不摘 ⇒ ⇒ 小窗正中
 *    **永远**压着一枚蚀标（黑圆盘）—— 那不是人偶，是启动画片。
 *    ⇒ ⇒ 桌宠那一面也要摘（见 `PetSurface`）。
 *
 * ⚠️ **为什么单独立一个模块** —— 别让「摘启动画片」这个动作挂在
 *    `StartupScreen` 上 ⇒ ⇒ 桌宠那一面就得把整个启动屏拖进来
 *    ⇒ ⇒ 而启动屏那一族（astryx 的 Button ＋ i18n）不是桌宠需要的。
 */

/** `index.html` 里那张「第一帧」的 id。 */
export const BOOT_SPLASH_ID = 'boot-splash';

/** 把第一帧那张静态蚀标摘掉（不在就什么都不做 —— 幂等）。 */
export function retireBootSplash(): void {
  document.getElementById(BOOT_SPLASH_ID)?.remove();
}
