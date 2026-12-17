# 菜单表面探针（右键菜单 / 子菜单浮出层）—— 2026-12-17

> ⚠️ **为什么需要它**：**子菜单在产品里零调用点**（`ContextMenuSub`／`DropdownMenuSub`
>   全仓只有 ui/ 封装自己用）⇒ ⇒ 想在**真机原生窗口**里量它，只能拿**仓里同一份接线**
>   渲染出来 ⇒ ⇒ 这里渲的就是 `shadow-desktop/src/components/ui/*` 的**产品源码**，
>   不是另写一份。

## 两份探针

| 目录 | 是什么 | 读数 |
|---|---|---|
| `probe/` | **改后**：产品源码 ＋ `styles/menu-surface.css` | 右键菜单与子菜单浮出层**都**是浮层档（三层＋1px 内描边） |
| `probe/before/` | **改前**：`git show HEAD:…` 取出的改前接线（**没有**表面类／没有 `menuDataTestId`／没有那个 CSS） | 两层都是 astryx 的 `--shadow-low` 单层（`rgba(0,0,0,0.28) 0px 1px 2px 0px`） |

## 跑法（真机原生窗口）

```powershell
# 0) 依赖（工作树里没有 node_modules ⇒ 建一个指向产品那份的目录联接）
New-Item -ItemType Junction -Path shadow-desktop/node_modules -Target <某处>/shadow-desktop/node_modules
New-Item -ItemType Junction -Path captures/desktop-menu-native/probe/node_modules -Target <同上>

# 1) 编两份探针（落在 shadow-desktop/dist/probe{,-before}）
node shadow-desktop/node_modules/vite/bin/vite.js build --config captures/desktop-menu-native/probe/vite.config.ts
node shadow-desktop/node_modules/vite/bin/vite.js build --config captures/desktop-menu-native/probe/before/vite.config.ts

# 2) 起已装包（带 CDP 调试口）＋ 把工作树产物换进原生窗口（换资源不换 origin ⇒ IPC 通）
pwsh -File captures/desktop-menu-native/restart-app-cdp.ps1
node captures/desktop-menu-native/cdp-serve-new-build.mjs      # 常驻

# 3) 量（真右键 ＋ 悬停子菜单行）
node captures/desktop-menu-native/submenu-cdp.mjs http://tauri.localhost/probe/index.html
node captures/desktop-menu-native/submenu-cdp.mjs http://tauri.localhost/probe-before/index.html

# 4) 右键菜单（产品页面上的那条）
node captures/desktop-menu-native/ctxmenu-cdp.mjs
```

## 踩过的坑（留在现场，免得下一个人再踩）

- **合成 `contextmenu` 事件开不出右键菜单** ⇒ ⇒ 必须走 CDP `Input.dispatchMouseEvent(button=right)`（真事件）。
- **指针已经在那一格时浏览器不再发 mouseover** ⇒ ⇒ 浮出层永远开不了 ⇒ ⇒ 量之前先「挪开、再移过去」。
- **探针页的 `base` 必须带 `/probe/`** ⇒ ⇒ 否则产物 HTML 里是 `/assets/xxx.js`（绝对路径）⇒ ⇒ 页面会去根目录拿资产 ⇒ ⇒ 拿到的是**别的 chunk**。
