import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { desktopNav } from '../../navigation/nav.g';
import { cn } from '../../lib/utils';
import { AvatarFace } from '../brand/AvatarFace';
import { MirageAvatarDialog } from './MirageAvatarDialog';
import { useAvatarPanelStore } from '../../stores/avatarPanelStore';

/**
 * 对话形态切换器。
 *
 * 同一个 agent 的不同**表达形态**是对话的方式，不是并列的导航入口 ——
 * 所以它们不进侧栏，而是由对话页自己切换。
 *
 * 形态清单来自 agent-surface.json（scripts/gen_nav.mjs 生成）。
 */
export function ConversationModeSwitcher() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const modes = desktopNav.conversationModes;
  // 数字人（mirage）—— 2026-12-16 接线：点那张脸就开。
  //
  // ⚠️ **状态在外面** —— 应用里**常驻**那一块也要能开**同一个**面板
  //    ⇒ ⇒ 局部 state 只能自己开自己那份 ⇒ ⇒ 用 store。
  const avatarOpen = useAvatarPanelStore((s) => s.open);
  const setAvatarOpen = useAvatarPanelStore((s) => s.setOpen);

  // ⚠️ 形态只有一种时**切换器本身**不显示（桌面端目前是「对话 / 语音」）
  // ⇒ ⇒ 但**这一条栏**还在（它现在是「影」的那张脸的窝）
  // ⇒ ⇒ 因为「脸」是这一栏的身份标记，不该随形态数量消失。
  const showTabs = modes.length > 1;

  return (
    <div className="flex flex-shrink-0 items-center gap-2 border-b border-border bg-card/50 px-3 py-2">
      {showTabs ? (
        <div
          role="tablist"
          aria-label={t('nav.section.converse')}
          className="flex flex-1 items-center gap-1"
        >
          {modes.map((mode) => {
            const active = location.pathname === mode.route;
            const Icon = mode.icon;
            return (
              <button
                key={mode.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => navigate(mode.route)}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-primary/10 text-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Icon size={15} className="flex-shrink-0" />
                {t(mode.labelKey)}
              </button>
            );
          })}
        </div>
      ) : null}
      {/* ⚠️ 2026-12-09：移动端对话页右上角那一格（2026-11-24 摘掉齿轮后
          留下的那一格）现在**不再空着** ⇒ ⇒ 桌面端这一格是它的对应物。
          ⚠️ 2026-12-16：它**接上了** —— 点开是**数字人**（mirage 真 VRM）
          ⇒ ⇒ 现在它**可点**，而且点下去**真有东西**（不是假交互）。
          ⚠️ 数字人起不来 ⇒ ⇒ 那一格里退回**这张 2D 脸** ＋ 真实原因。 */}
      <button
        type="button"
        onClick={() => setAvatarOpen(true)}
        aria-label={t('mirage.open')}
        data-testid="mirage-open"
        className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <AvatarFace size={28} label={t('layout.brandName')} />
      </button>
      <MirageAvatarDialog isOpen={avatarOpen} onClose={() => setAvatarOpen(false)} />
    </div>
  );
}
