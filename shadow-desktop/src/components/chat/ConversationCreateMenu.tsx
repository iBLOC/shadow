import { useTranslation } from 'react-i18next';
import { MessageSquare, Mic, Plus, Video } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

/**
 * 新建会话菜单 —— **组件库底座（astyx DropdownMenu）＋ 统一菜单语言（menus.css）**
 *
 * ## 为什么把它抽成独立组件（2026-12-18 菜单浮层那一刀）
 *
 * ⚠️ **原本是「子菜单那一面在产品里零调用点」** —— 组件备好了（
 *   `DropdownMenuSub`），可产品里没有任何界面会打开它
 *   ⇒ ⇒ 那一面（flyout）的阴影档／圆角／描边**永远量不到**
 *   ⇒ ⇒ 「四个菜单面同一把尺」在第四个面上是空话。
 *
 * ⚠️ **抽成独立组件同时解决两件事**：
 *   ❶ 产品里有了**活体**子菜单（三种会话类型收进一级子菜单 ⇒ 能力一条不少）；
 *   ❷ 实拍台架量的是**产品这一份**（import 同一个文件 ⇒ 不是复制品）
 *      ⇒ ⇒ 台架读数与产品观感**同源**。
 *
 * ## 本刀唯一的 IA 取舍（如实写清）
 *
 * 三种会话类型（文本／语音／视频）从**平铺**收进**一级子菜单**
 *   ⇒ ⇒ 顶层面只剩一条路径；能力一条没少、没造新功能；
 *   ⇒ ⇒ 这是「让子菜单成为活体」所付的代价，已在交付报告里单列。
 */

export interface ConversationCreateMenuProps {
  /** 新建文本对话。 */
  onNewText: () => void;
  /** 新建语音对话。 */
  onNewAudio: () => void;
  /** 新建视频对话。 */
  onNewVideo: () => void;
}

export function ConversationCreateMenu({
  onNewText,
  onNewAudio,
  onNewVideo,
}: ConversationCreateMenuProps) {
  const { t } = useTranslation();

  return (
    <DropdownMenu>
      {/* ⚠️ **可访问名不许与空态那颗 CTA 同名** —— 空态那颗按钮的
          文案就是 `conversation.newChat`（"新对话"）⇒ ⇒ 若这个菜单触发器
          也用同一个名字 ⇒ ⇒ 界面上就有**两颗同名按钮** ⇒ ⇒ 读屏用户
          分不清是哪一颗 ⇒ ⇒ 连 `getByRole('button', {name})` 这种
          判据都会变成「找到多个」⇒ ⇒ 所以这里另起一个键：
          `conversation.createMenu`（"新建对话菜单"）。*/}
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          icon={<Plus size={18} />}
          aria-label={t('conversation.createMenu')}
          data-testid="conversation-new-button"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[var(--menu-surface-preferred-width)]">
        {/* ⚠️ **子菜单行** —— astryx 的 `DropdownMenuSubMenu` 把「行」与
            「它的子行」合成一个组件；wrapper 把 Radix 的 Sub／SubTrigger／
            SubContent 三件收拢成这一件（见 ui/dropdown-menu.tsx）。*/}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <MessageSquare size={14} className="text-muted-foreground" />
            <span className="flex-1">{t('conversation.newSessionType')}</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem
              onSelect={() => onNewText()}
              data-testid="conversation-new-text"
            >
              <MessageSquare size={14} className="text-muted-foreground" />
              <span className="flex-1">{t('conversation.newTextChat')}</span>
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                {t('conversation.newDefaultBadge', { defaultValue: '默认' })}
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => onNewAudio()}
              data-testid="conversation-new-audio"
            >
              <Mic size={14} className="text-muted-foreground" />
              <span className="flex-1">{t('conversation.newAudioChat')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => onNewVideo()}
              data-testid="conversation-new-video"
            >
              <Video size={14} className="text-muted-foreground" />
              <span className="flex-1">{t('conversation.newVideoChat')}</span>
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
