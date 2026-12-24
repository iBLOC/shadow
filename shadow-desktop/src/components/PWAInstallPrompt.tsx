import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, X } from 'lucide-react';
import { isWeb, isTauri } from '../lib/platform';
import { Button } from './ui';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'shadow.pwa.install.dismissed';
const DISMISS_DAYS = 7;

export function PWAInstallPrompt() {
  const { t } = useTranslation();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [show, setShow] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (isTauri()) return;
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(display-mode: standalone)').matches) {
      setInstalled(true);
      return;
    }

    const lastDismiss = localStorage.getItem(DISMISS_KEY);
    if (lastDismiss) {
      const days = (Date.now() - Number(lastDismiss)) / 86400000;
      if (days < DISMISS_DAYS) return;
    }

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setShow(true);
    };
    const onInstalled = () => {
      setInstalled(true);
      setShow(false);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!show || installed || !isWeb()) return null;

  const accept = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    if (outcome === 'accepted') setInstalled(true);
    setShow(false);
  };

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setShow(false);
  };

  // ⚠️ **类名整仓零 CSS 定义**（2026-12-15 查实）—— `.pwa-install-prompt` /
  //    `.pwa-install-content` / `.pwa-install-text` 这三个类名在本仓**没有任何
  //    一条 CSS**（index.css / App.css / tailwind.config 全都没有）
  //    ⇒ ⇒ 以前它以**文档流里的裸 div** 渲染 ⇒ ⇒ 既不浮、也没有影子。
  //    现在直接用 Tailwind 工具类 ⇒ ⇒ 定位归仓的层序。
  // ⚠️ **2026-12-24（浮层阴影单一来源那一刀）**：投影走 `overlay-surface`
  //   （styles/overlays.css ① —— 全仓唯一声明浮层投影的地方）
  //   ⇒ ⇒ 不再写 `shadow-overlay`（Tailwind 那个工具类会把同一个令牌
  //   包成 `--tw-shadow` ＋ 四道透明层 ⇒ ⇒ 同一个令牌两种计算值）。
  return (
    <div
      className="overlay-surface fixed bottom-4 right-4 z-50 w-[min(420px,92vw)] rounded-lg bg-card p-4"
      role="dialog"
      aria-label={t('common.pwa.installTitle')}
    >
      <div className="flex items-center gap-3">
        <Download size={20} />
        <div className="flex flex-1 flex-col">
          <strong>{t('common.pwa.installTitle')}</strong>
          <span className="text-sm text-muted-foreground">{t('common.pwa.installDesc')}</span>
        </div>
        <Button onClick={accept}>
          {t('common.pwa.install')}
        </Button>
        <Button size="icon" variant="ghost" onClick={dismiss} aria-label={t('common.close')}>
          <X size={16} />
        </Button>
      </div>
    </div>
  );
}
