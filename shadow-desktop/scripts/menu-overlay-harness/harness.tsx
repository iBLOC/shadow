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
 *
 * ⚠️⚠️ **2026-12-24（浮层阴影单一来源那一刀）**：本台架扩了五格 ——
 *   ④ 对话框（产品的 `ui/dialog`）＝ 组件库对话框那一族；
 *   ⑤ 确认框（产品的 `ui/alert-dialog`）＝ role=alertdialog 那一族；
 *   ⑥ PWA 安装横幅（**产品类名逐字**：PWAInstallPrompt.tsx:75）；
 *   ⑦ 复制结果浮条（**产品类名逐字**：ConversationPage.tsx:2131）；
 *      ⚠️ 2026-12-24：这两条随产品一起改成 `overlay-surface`（浮层投影
 *        **全仓唯一**出处＝styles/overlays.css ①）⇒ ⇒ 台架跟着改。
 *   ⑧ **同一枚下拉菜单在三种页面上下文**里各开一次（亮底卡片／暗色区块／
 *      滚动容器内）⇒ ⇒ 「同一类菜单在多个页面下」那一格有了**真渲染**读数。
 *   ⇒ ⇒ ①②③④⑤⑧ 是**产品组件**；⑥⑦ 是「产品类名的逐字复刻」
 *      （触发它们需要应用态：安装提示事件／会话复制）。
 */
import React from 'react';
import ReactDOM from 'react-dom/client';

import '../../src/index.css';
import '../../src/i18n';
import { AstryxThemeProvider } from '../../src/components/AstryxThemeProvider';
import { ConversationCreateMenu } from '../../src/components/chat/ConversationCreateMenu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../src/components/ui/alert-dialog';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '../../src/components/ui/context-menu';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../src/components/ui/dialog';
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

/** ④ 对话框 ＋ ⑤ 确认框（产品封装；受控开合） */
function OverlayDialogs() {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [alertOpen, setAlertOpen] = React.useState(false);
  return (
    <>
      <button
        type="button"
        data-testid="open-dialog"
        onClick={() => setDialogOpen(true)}
        style={{ marginRight: 8 }}
      >
        开对话框
      </button>
      <button type="button" data-testid="open-alert" onClick={() => setAlertOpen(true)}>
        开确认框
      </button>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>对话框（组件库原语）</DialogTitle>
          </DialogHeader>
        </DialogContent>
      </Dialog>

      <AlertDialog open={alertOpen} onOpenChange={setAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认框（role=alertdialog）</AlertDialogTitle>
            <AlertDialogDescription>对话框那一族。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction>好</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** ⑥ PWA 安装横幅 ＋ ⑦ 复制结果浮条 —— **产品类名逐字**（见文件头） */
function ProductToasts() {
  return (
    <>
      <div
        className="overlay-surface fixed bottom-4 right-4 z-50 w-[min(420px,92vw)] rounded-lg bg-card p-4"
        role="dialog"
        aria-label="PWA 安装横幅（产品类名逐字）"
        data-testid="pwa-install-surface"
        style={{ fontSize: 12 }}
      >
        PWA 安装横幅 —— 产品类名逐字（PWAInstallPrompt.tsx:75）
      </div>
      <div
        className="overlay-surface fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-md px-3 py-2 text-xs"
        data-testid="copy-toast-surface"
        style={{ fontSize: 12 }}
      >
        复制结果浮条 —— 产品类名逐字（ConversationPage.tsx:2131）
      </div>
    </>
  );
}

/** ⑧ 同一枚下拉菜单 × 三种页面上下文 */
function MenuInContexts() {
  return (
    <>
      <Section title="⑧a 亮底卡片里">
        <div style={{ background: 'hsl(var(--card))', padding: 16, borderRadius: 12 }}>
          <ConversationCreateMenu onNewText={() => {}} onNewAudio={() => {}} onNewVideo={() => {}} />
        </div>
      </Section>
      <Section title="⑧b 暗色区块里">
        <div style={{ background: 'hsl(var(--muted))', padding: 16, borderRadius: 12 }}>
          <ConversationCreateMenu onNewText={() => {}} onNewAudio={() => {}} onNewVideo={() => {}} />
        </div>
      </Section>
      <Section title="⑧c 滚动容器里">
        <div style={{ height: 120, overflowY: 'auto', background: 'hsl(var(--card))', padding: 16 }}>
          <div style={{ height: 200 }} />
          <ConversationCreateMenu onNewText={() => {}} onNewAudio={() => {}} onNewVideo={() => {}} />
          <div style={{ height: 200 }} />
        </div>
      </Section>
    </>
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

      <Section title="④⑤ 对话框 ＋ 确认框（产品的 ui/dialog ＋ ui/alert-dialog）">
        <OverlayDialogs />
      </Section>

      <ProductToasts />

      <MenuInContexts />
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
