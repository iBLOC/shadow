/**
 * astryx 跨端基准片 —— **桌面端渲染面**
 *
 * ## 它渲染的是什么
 *
 * 一张 4x4 的色卡（400x400）：16 格 = 跨端角色表里 16 个**颜色**角色，
 * 每格一格颜色，底色固定 #808080。
 *
 * ## 它用的是**真**东西（不是抄一份）
 *
 * ① 主题对象：`src/styles/astryxTheme.ts` 的 `shadowAstryxTheme`
 *    （= 桌面端 AstryxThemeProvider 用的同一个对象）
 * ② 主题容器：`@astryxdesign/core/theme` 的 `Theme`
 *    （= 桌面端 AstryxThemeProvider 用的同一个组件）
 * ③ 运行时层：`src/stores/themeStore.ts` 的 `setTheme()`
 *    （= 桌面端 applyAppearance() 那一层：把主题色三槽写进根节点）
 * ④ 令牌投影：`src/styles/tokens.css`（design-tokens.json 的生成物）
 * ⑤ 格位布局：`astryx-slots.resolved.json`（角色表的解析结果）
 *
 * ## 实测怎么取
 *
 * 每格用 `var(--color-*)` 上色 ⇒ ⇒ **浏览器自己的 CSS 引擎**决定最终颜色
 * （含 light-dark() 解析、color-scheme、alpha）。
 * 实测值直接读**那一格自己**的 getComputedStyle ⇒ ⇒ 读的就是它渲染出来的值。
 *
 * ⚠️ 两个踩过的坑（写在代码里，免得下一个人再踩一遍）：
 *   ① 探针元素必须放在**主题容器里面** —— `light-dark()` 是按元素自己的
 *      computed `color-scheme` 解析的，容器外的探针永远拿到亮色那一档。
 *   ② `reset.css` 必须引 —— 主题容器把 `data-theme` 同步到 <html>，
 *      而 **runtime 层写���根节点上的 `light-dark(...)` 要靠 <html> 的
 *      color-scheme 才切得动** ⇒ ⇒ 没有 reset.css，主题色三槽两档同值。
 */

import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Theme } from '@astryxdesign/core/theme';

import { shadowAstryxTheme } from '../src/styles/astryxTheme';
import { useThemeStore } from '../src/stores/themeStore';
import '@astryxdesign/core/reset.css';
import '../src/styles/tokens.css';

import resolved from '../../astryx-slots.resolved.json';

type Mode = 'light' | 'dark';

const mode: Mode =
  new URLSearchParams(window.location.search).get('mode') === 'dark' ? 'dark' : 'light';

const sheet = resolved.sheet;

/** 一格 = 一个角色，颜色直接走 CSS 变量（浏览器解析）。 */
function Sheet() {
  return (
    <div
      id="sheet"
      style={{
        width: sheet.width + 'px',
        height: sheet.height + 'px',
        background: sheet.backdrop,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {sheet.cells.map((cell) => (
        <div
          key={cell.index}
          data-role={cell.role}
          style={{
            position: 'absolute',
            left: cell.x + 'px',
            top: cell.y + 'px',
            width: sheet.cell + 'px',
            height: sheet.cell + 'px',
            backgroundColor: 'var(' + cell.slot + ')',
          }}
        />
      ))}
    </div>
  );
}

/**
 * 实测：读**每一格自己**的 computed 颜色（它就在主题容器里 ⇒ 拿到的是
 * 这一档真正解析出来的值），阴影角色用一个**容器内**的探针读 box-shadow。
 */
function measure(): Record<string, string> {
  const out: Record<string, string> = {};
  const host = document.getElementById('sheet')!;
  const probe = document.createElement('div');
  probe.style.position = 'absolute';
  probe.style.left = '-9999px';
  probe.style.width = '1px';
  probe.style.height = '1px';
  host.appendChild(probe);

  for (const [roleId, meta] of Object.entries(resolved.roles)) {
    const slot = (meta as { desktopSlot: string }).desktopSlot;
    if (meta.measure === 'value') {
      probe.style.boxShadow = 'none';
      probe.style.boxShadow = 'var(' + slot + ')';
      out[roleId] = getComputedStyle(probe).boxShadow;
      continue;
    }
    const cell = host.querySelector('[data-role="' + roleId + '"]');
    out[roleId] = cell ? getComputedStyle(cell).backgroundColor : 'MISSING';
  }
  probe.remove();
  return out;
}

function App() {
  useEffect(() => {
    // 运行时层：主题色三槽（--color-accent / --color-on-accent / --color-accent-muted）
    // 是 store 里 applyAppearance() 写进根节点的 ⇒ ⇒ 这里走**同一个 store**。
    useThemeStore.getState().setTheme(mode);
    // 等一帧，让主题容器的 CSS 规则与运行时层都落地。
    requestAnimationFrame(() => {
      (window as unknown as { __resolved: unknown }).__resolved = measure();
      (window as unknown as { __ready: boolean }).__ready = true;
    });
  }, []);

  return (
    <Theme theme={shadowAstryxTheme} mode={mode}>
      <Sheet />
    </Theme>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
