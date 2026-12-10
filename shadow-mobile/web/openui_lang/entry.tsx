/**
 * WebView 页面的**入口** —— 挂载官方渲染器。
 *
 * ⚠️ **不引 CDN**：官方 devtools 在开发模式下会从 `cdn.jsdelivr.net` 拉包
 * ⇒ ⇒ 内网／离线环境里那一拉必然失败 ⇒ ⇒ 打包时用
 * `--define:process.env.NODE_ENV='"production"'` 把那段**整个消掉**
 * （官方源码里那段是 `if (process.env.NODE_ENV === "development")` ⇒ ⇒
 * 生产构建下它是**死代码** ⇒ ⇒ 官方自己就这么设计的）。
 */
import { mountOpenUiSurface } from './host';

declare global {
  interface Window {
    __shadowOpenUiMounted?: boolean;
  }
}

function boot(): void {
  // ⚠️ **不许挂两次** —— WebView 有时会把同一份页面重新初始化
  // ⇒ ⇒ 挂两次 ⇒ ⇒ 两棵 React 树 ⇒ ⇒ 界面上「同一个面出现两次」。
  if (window.__shadowOpenUiMounted) return;
  const container = document.getElementById('openui-root');
  if (!container) return;
  window.__shadowOpenUiMounted = true;
  mountOpenUiSurface(container);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
