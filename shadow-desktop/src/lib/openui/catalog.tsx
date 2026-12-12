/**
 * OpenUI Lang 的**组件目录** —— **官方** `@openuidev/react-lang` 的形状。
 *
 * ## 为什么是官方而不是自己写一套
 *
 * ⚠️ 本仓的 A2UI 那一族**已经**是官方 SDK（@a2ui/web_core ＋ @a2ui/react）
 * ⇒ ⇒ 这一族**继续**走官方（用户定的口径：「有官方实现就优先用官方」）
 * ⇒ ⇒ 这里用官方 `defineComponent` ＋ 官方 `createLibrary`
 * ⇒ ⇒ 组件签名、提示词、解析器、渲染器**全是官方那一份**
 * ⇒ ⇒ 桌面端**不抄**第二份协议实现。
 *
 * ## 两个组件
 *
 * ⚠️ **只有两个**（与 A2UI 目录同形）：TaskCard 与 AgentStatusIndicator
 * ⇒ ⇒ 字段名、状态词表、优先级词表**逐字**对着 A2UI 那一份
 * （词表住在 `./vocab.ts`，对齐由判据钉着）。
 *
 * ## ⚠️ 颜色
 *
 * **只取设计令牌**（--success / --warning / --destructive）⇒ ⇒ 绝不写死 hex
 * （`scripts/check-agent-surface.mjs` 盯的就是这件事）。
 */
import { z } from 'zod/v4';
import { createLibrary, defineComponent } from '@openuidev/react-lang';
import type { ComponentRenderProps } from '@openuidev/react-lang';

import {
  OPENUI_AGENT_STATUS_VALUES,
  OPENUI_TASK_PRIORITY_VALUES,
  OPENUI_TASK_STATUS_VALUES,
} from './vocab';

/**
 * 状态 → 视觉。
 *
 * ⚠️ 与 A2UI 那一份**同口径**（同样的令牌、同样的映射）⇒ ⇒ 两条面长得一样。
 */
const TASK_STATUS_STYLE: Record<string, string> = {
  pending: 'bg-muted text-muted-foreground',
  in_progress: 'bg-brand/10 text-[hsl(var(--warning))]',
  completed: 'bg-brand/10 text-[hsl(var(--success))]',
  cancelled: 'bg-muted text-muted-foreground line-through',
  overdue: 'bg-destructive/10 text-destructive',
};

const AGENT_STATUS_STYLE: Record<string, string> = {
  idle: 'bg-muted text-muted-foreground',
  thinking: 'bg-brand/10 text-[hsl(var(--warning))]',
  executing: 'bg-brand/10 text-brand',
  error: 'bg-destructive/10 text-destructive',
  // ⚠️ **「我们不知道」不是「没事」** —— 没探活过的叶区就是这一档。
  unknown: 'bg-muted text-muted-foreground border border-dashed border-muted-foreground',
};

/**
 * TaskCard —— 任务看板上的那张卡（**OpenUI Lang 这一条协议**）。
 *
 * ⚠️ `description` 是**给模型看的**语义（官方提示词会把它印进组件签名）
 * ⇒ ⇒ 写得具体一点，模型才知道什么时候用哪个组件。
 */
export const OpenUiTaskCard = defineComponent({
  name: 'TaskCard',
  props: z.object({
    title: z.string(),
    description: z.string().optional(),
    status: z.enum(OPENUI_TASK_STATUS_VALUES).optional(),
    priority: z.enum(OPENUI_TASK_PRIORITY_VALUES).optional(),
  }),
  description:
    'One concrete task on the task board. Use it for a task, a to-do item or a ' +
    'work item — with its title, an optional description, its lifecycle status ' +
    '(pending, in_progress, completed, cancelled, overdue) and its priority ' +
    '(low, medium, high).',
  component: ({
    props,
  }: ComponentRenderProps<{
    title: string;
    description?: string;
    status?: string;
    priority?: string;
  }>) => {
    const status = props.status ?? 'pending';
    const priority = props.priority ?? 'medium';
    return (
      <div
        className="flex flex-col gap-1 rounded-lg border border-border bg-card p-3"
        data-testid="openui-task-card"
        data-status={status}
        data-priority={priority}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-foreground">{props.title}</span>
          <span
            className={
              'rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wide ' +
              (TASK_STATUS_STYLE[status] ?? TASK_STATUS_STYLE.pending)
            }
            data-testid="openui-task-status"
          >
            {status}
          </span>
        </div>
        {props.description ? (
          <span className="text-xs text-muted-foreground" data-testid="openui-task-description">
            {props.description}
          </span>
        ) : null}
        <span
          className="text-[10px] uppercase tracking-wide text-muted-foreground"
          data-testid="openui-task-priority"
        >
          {priority}
        </span>
      </div>
    );
  },
});

/**
 * AgentStatusIndicator —— 叶区状态那一枚（**OpenUI Lang 这一条协议**）。
 *
 * ⚠️ **缺 status 声明 ≠ 「就绪」** ⇒ ⇒ 缺省落 unknown，不落 idle。
 */
export const OpenUiAgentStatusIndicator = defineComponent({
  name: 'AgentStatusIndicator',
  props: z.object({
    agentName: z.string(),
    status: z.enum(OPENUI_AGENT_STATUS_VALUES).optional(),
    message: z.string().optional(),
  }),
  description:
    'The live status of one agent or brain lobe. Use it to report which agent ' +
    'is working, its status (idle, thinking, executing, error, unknown) and an ' +
    'optional one-line message.',
  component: ({
    props,
  }: ComponentRenderProps<{ agentName: string; status?: string; message?: string }>) => {
    const status = props.status ?? 'unknown';
    return (
      <div
        className="flex items-center gap-2 rounded-lg border border-border bg-card p-3"
        data-testid="openui-agent-status"
        data-status={status}
      >
        <span
          className={
            'rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wide ' +
            (AGENT_STATUS_STYLE[status] ?? AGENT_STATUS_STYLE.unknown)
          }
        >
          {status}
        </span>
        <span className="text-sm text-foreground">{props.agentName}</span>
        {props.message ? (
          <span className="text-xs text-muted-foreground">{props.message}</span>
        ) : null}
      </div>
    );
  },
});

/**
 * 桌面端的 **OpenUI Lang 组件库**（官方 `createLibrary`）。
 *
 * ⚠️ **root 写死 TaskCard 的理由**：官方提示词生成器把库的 root 印进
 * **四条**语法规则（`root = <Root>(...)`）⇒ ⇒ 库里没有 root ⇒ ⇒ 提示词里
 * 会出现一个**不存在的组件 `Root`** ⇒ ⇒ 模型照抄 ⇒ ⇒ 整条程序
 * 「unknown component」⇒ ⇒ 产线率归零。
 * ⇒ ⇒ 所以 root 必须是一个**真实存在**的组件。
 *
 * ⚠️ **但两个组件都能当根** —— 官方解析器的入口是**语句名 `root`**
 * （`pickEntry` 先找叫 root 的语句）⇒ ⇒ 根上放哪个组件由**模型**按
 * 提示词末尾的那条规则选（见 `program.ts` 的 `OPENUI_ROOT_RULES`）
 * ⇒ ⇒ 库里不必为此再加第三个组件。
 */
export const openUiLibrary = createLibrary({
  root: 'TaskCard',
  components: [OpenUiTaskCard, OpenUiAgentStatusIndicator],
});

/** 组件名清单（判据与提示词自检用）。 */
export const OPENUI_COMPONENT_NAMES = ['TaskCard', 'AgentStatusIndicator'] as const;
