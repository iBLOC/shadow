/**
 * 菜单浮层实拍台架 —— **临时工具**（不入产品树；实拍完删）。
 *
 * ⚠️ **为什么量的是产品组件**：
 *   ① ① 菜单面用**产品的 `ConversationCreateMenu`**（新建会话菜单，含子菜单）；
 *   ② 右键菜单用**产品的 `ui/context-menu` 封装**；
 *   ③ 下拉选择用**产品的 `ui/select` 封装**；
 *   ⇒ ⇒ 台架读数与产品观感**同源**（不是复制品 ⇒ 不会「台架好看、产品难看」）。
 *
 * ⚠️ **Tailwind 扫描面**：index.css 只扫 `src/**` ⇒ ⇒ 台架自己的标记类
 *   **不进产物** ⇒ ⇒ 台架一律用**行内样式**，不写工具类。
 */
import React from 'react';
import ReactDOM from 'react-dom/client';

import '../../src/index.css';
import '../../src/i18n';
import { AstryxThemeProvider } from '../../src/components/AstryxThemeProvider';
import { ConversationCreateMenu } from '../../src/components/chat/ConversationCreateMenu';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '../../src/components/ui/context-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../src/components/ui/select';
import { useThemeStore } from '../../src/stores/themeStore';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 28 }}>
      <h2 style={{ fontSize: 13, opacity: 0.65, margin: '0 0 8px', fontWeight: 600 }}>{title}</h2>
      {children}
    </section>
  );
}

function Harness() {
  const [dark, setDark] = React.useState(true);

  React.useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      useThemeStore.setState({ theme: dark ? 'dark' : 'light' });
    } catch {
      /* 台架容错：主题 store 形状变了也不能挡住实拍 */
    }
  }, [dark]);

  return (
    <div
      style={{
        padding: 24,
        minHeight: '100vh',
        background: 'hsl(var(--background))',
        color: 'hsl(var(--foreground))',
      }}
    >
      <button
        type="button"
        data-testid="theme-toggle"
        onClick={() => setDark((v) => !v)}
        style={{
          marginBottom: 24,
          padding: '6px 12px',
          borderRadius: 8,
          border: '1px solid hsl(var(--border))',
          background: 'transparent',
          color: 'inherit',
        }}
      >
        切明暗
      </button>

      <Section title="① 产品的新建会话菜单（astyx DropdownMenu ＋ 一级子菜单）">
        <ConversationCreateMenu
          onNewText={() => {}}
          onNewAudio={() => {}}
          onNewVideo={() => {}}
        />
      </Section>

      <Section title="② 右键菜单（产品的 ui/context-menu 封装）">
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div
              data-testid="cm-trigger"
              style={{
                padding: '10px 14px',
                border: '1px dashed hsl(var(--border))',
                borderRadius: 8,
              }}
            >
              在这里右键
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuItem onSelect={() => {}}>
              <span>复制消息 JSON</span>
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => {}}>
              <span>复制整段对话 JSON</span>
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      </Section>

      <Section title="③ 下拉选择（产品的 ui/select 封装）">
        <Select defaultValue="all">
          <SelectTrigger style={{ width: 200 }} data-testid="select-trigger">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部</SelectItem>
            <SelectItem value="error">仅错误</SelectItem>
            <SelectItem value="warn">仅警告</SelectItem>
          </SelectContent>
        </Select>
      </Section>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <AstryxThemeProvider>
      <Harness />
    </AstryxThemeProvider>
  </React.StrictMode>,
);
