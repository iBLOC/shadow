// ⚠️ **菜单表面探针** —— 子菜单浮出层在产品里**零调用点**
//   ⇒ ⇒ 想在真机原生窗口里量它，只能拿**仓里同一份接线**渲染出来。
//   ⚠️ 这里用的每一个组件都是从 shadow-desktop/src 导入的**产品源码**
//   ⇒ ⇒ 量到的是**产品接线**的形状，不是另写一份。
import React from 'react';
import ReactDOM from 'react-dom/client';

import { AstryxThemeProvider } from '../../../shadow-desktop/src/components/AstryxThemeProvider';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '../../../shadow-desktop/src/components/ui/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '../../../shadow-desktop/src/components/ui/dropdown-menu';

import '../../../shadow-desktop/src/index.css';
import '../../../shadow-desktop/src/styles/menu-surface.css';

const box: React.CSSProperties = {
  background: '#1f2937',
  borderRadius: 12,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: '#e5e7eb',
};

function Probe() {
  return (
    <div style={{ padding: 40 }}>
      <h1 style={{ fontSize: 18, color: '#e5e7eb' }}>菜单表面探针（仓里同一份接线）</h1>
      <ContextMenu>
        <ContextMenuTrigger>
          <div data-testid="probe-ctx-trigger" style={{ ...box, width: 280, height: 96 }}>
            右键这里（ContextMenu）
          </div>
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

      <div style={{ height: 28 }} />
      <DropdownMenu>
        <DropdownMenuTrigger>
          <button
            data-testid="probe-dd-trigger"
            type="button"
            style={{ ...box, padding: '10px 16px' }}
          >
            点这里（DropdownMenu）
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>普通行 A</DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>子菜单（SubMenu）</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem>子项 A</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>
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
