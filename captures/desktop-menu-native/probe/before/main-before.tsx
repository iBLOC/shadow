// ⚠️ **「改前」探针** —— 用 **HEAD（master）的改前源码**渲染同一份接线。
//   ⚠️ 改前那三个文件里**没有**：表面类 shadow-menu-surface ／
//      menuDataTestId="shadow-menu-submenu" ／ styles/menu-surface.css
//   ⇒ ⇒ 这里量到的就是改前那一档。
import React from 'react';
import ReactDOM from 'react-dom/client';

import { AstryxThemeProvider } from '../../../../shadow-desktop/src/components/AstryxThemeProvider';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from './context-menu.before';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from './dropdown-menu.before';

import '../../../../shadow-desktop/src/index.css';

const box: React.CSSProperties = {
  background: '#1f2937', borderRadius: 12, display: 'flex',
  alignItems: 'center', justifyContent: 'center', color: '#e5e7eb',
};

function Probe() {
  return (
    <div style={{ padding: 40 }}>
      <h1 style={{ fontSize: 18, color: '#e5e7eb' }}>菜单表面探针（**改前** · HEAD 源码）</h1>
      <ContextMenu>
        <ContextMenuTrigger>
          <div data-testid="probe-ctx-trigger" style={{ ...box, width: 280, height: 96 }}>右键这里（ContextMenu）</div>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem>普通行 A</ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger>子菜单（SubMenu）</ContextMenuSubTrigger>
            <ContextMenuSubContent>
              <ContextMenuItem>子项 A</ContextMenuItem>
              <ContextMenuItem>子项 B</ContextMenuItem>
            </ContextMenuSubContent>
          </ContextMenuSub>
        </ContextMenuContent>
      </ContextMenu>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <AstryxThemeProvider>
      <Probe />
    </AstryxThemeProvider>
  </React.StrictMode>,
);
