import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { desktopNav } from '../../navigation/nav.g';
import { cn } from '../../lib/utils';
import { AvatarFace } from '../brand/AvatarFace';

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
          ⚠️ 它**不可点** ⇒ ⇒ 不给它加假交互（没接的动作比没有更糟）。 */}
      <AvatarFace size={28} label={t('layout.brandName')} />
    </div>
  );
}
