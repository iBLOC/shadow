import { useMemo } from 'react';

import { buildA2uiSurface, surfaceFromMessages } from '../../lib/a2uiProtocol';
import type { A2uiMessage } from '../../lib/a2uiProtocol';
import type { ActionListener } from '@a2ui/web_core';
import { A2uiSurface } from './A2uiSurface';

/**
 * 从工具结果里取出 **A2UI 事件**（没有就 `null`）。
 *
 * ## 契约在哪定
 *
 * 客户端工具 `show_a2ui_surface` 执行完返回：
 * `{ report: "<给模型看的一句话>", a2ui_events: [<A2A 事件…>] }`
 * ⇒ ⇒ **事件那一半给界面**，`report` 那一半**给模型**。
 *
 * ⚠️ 移动端同一份契约（`shadow-mobile/lib/services/client_tools/client_tool_registry.dart`）
 * ⇒ ⇒ 两端**逐字一致** ⇒ ⇒ 改一处就要改另一处。
 */
/**
 * 从工具结果里取出 **给模型看的那一句话**（`report`）。
 *
 * ⚠️ **为什么界面要读它**：结果卡片（`ToolOutputCard`）会把 `output`
 * 原样渲染 ⇒ ⇒ 如果把整个结果（`report` + `a2ui_events`）丢进去 ⇒
 * 用户看到的是**一坨协议 JSON** ⇒ ⇒ 而界面那一半**已经画成图了**。
 * ⇒ ⇒ 卡片只显示这句话（人话），事件交给上面的内联界面。
 *
 * ⚠️ **取不到就返回 null**（不编一句）⇒ ⇒ 调用方自己决定「不显示」。
 */
export function a2uiReport(result: unknown): string | null {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return null;
  const report = (result as { report?: unknown }).report;
  if (typeof report !== 'string' || report.trim() === '') return null;
  return report;
}

export function a2uiEvents(result: unknown): readonly unknown[] | null {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return null;
  const events = (result as { a2ui_events?: unknown }).a2ui_events;
  if (!Array.isArray(events) || events.length === 0) return null;
  return events as readonly unknown[];
}

/**
 * **消息里内联的 A2UI 界面**。
 *
 * 这里画的是「**模型在这一轮里点名要画的界面**」⇒ ⇒ 位置在**消息流里**
 * ⇒ ⇒ 用户往回翻还能看见它 ⇒ ⇒ 而不是切走就没了。
 * （⚠️ 2026-11-18：顶部那块独立面板已摘除 —— 桌面端 A2UI 只剩
 * AG-UI 内联这一条承载；本组件画的是「客户端工具结果」那一档。）
 */
export function A2uiToolSurface({ events }: { events: readonly unknown[] }) {
  const { surface, errors } = useMemo(() => buildA2uiSurface(events), [events]);

  // ⚠️ 没收到 `beginRendering` ⇒ 半成品 ⇒ **不画**（与面板那条路同一套语义）。
  // ⚠️ **但官方拒了 ⇒ ⇒ 必须说清**（见下面那段注释）⇒ ⇒ 没有错就仍然不画。
  if (!surface) {
    if (errors.length === 0) return null;
    return <A2uiSurfaceError errors={errors} testId="a2ui-inline-surface-error" />;
  }

  return (
    <div
      className="rounded-lg border border-border bg-card/40 p-3"
      data-testid="a2ui-inline-surface"
    >
      <A2uiSurface surface={surface} />
      {errors.length > 0 ? <A2uiSurfaceError errors={errors} testId="a2ui-surface-error" /> : null}
    </div>
  );
}

/**
 * **AG-UI 承载的那块面**（官方 `ACTIVITY_SNAPSHOT` 的 content）。
 *
 * ⚠️ 载荷已经是**官方 ops 数组**（A2UI v1.0 消息）⇒ ⇒ **零翻译**
 * ⇒ ⇒ 大脑不合规就是官方 SDK 拒 ⇒ ⇒ 这里**如实不画**（不画一个假的空面板）。
 */
/**
 * **官方 SDK 的错** —— 原样显示（官方已经人话化）⇒ ⇒ 不许换成自己编的文案。
 *
 * ⚠️ **为什么这一格必须存在**（2026-12-16 活体实测撞出来的）：
 *   官方 SDK 对**不合规**的载荷会**整条拒**（例如组件 id 不是合法 UAX #31）
 *   ⇒ ⇒ `surface` 是 null ⇒ ⇒ 组件返回 null
 *   ⇒ ⇒ **界面上什么都没有** ⇒ ⇒ 用户只看到「未收到回复」
 *   ⇒ ⇒ **失败长得像成功**。
 *   ⇒ ⇒ 而 `lib/a2uiProtocol.ts` 的文件头写着「不合规就是一条明确的错误，不是���块空白」
 *   ⇒ ⇒ 那句话**当时是假的**（错误数组被当成一次性垃圾桶丢掉了）⇒ ⇒ 现在补上。
 */
function A2uiSurfaceError({ errors, testId }: { errors: readonly string[]; testId: string }) {
  return (
    <div
      className="mt-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
      data-testid={testId}
    >
      {errors.map((message, index) => (
        <div key={index} data-testid="a2ui-surface-error-message">
          {message}
        </div>
      ))}
    </div>
  );
}

/**
 * **AG-UI 承载的那块面**（官方 `ACTIVITY_SNAPSHOT` 的 content）。
 *
 * ⚠️ 载荷已经是**官方 ops 数组**（A2UI v1.0 消息）⇒ ⇒ **零翻译**
 * ⇒ ⇒ 大脑不合规就是官方 SDK 拒 ⇒ ⇒ 这里**如实不画**（不画一个假的空面板）。
 */
export function A2uiOpsSurface({
  messages,
  onAction,
}: {
  messages: readonly unknown[];
  /**
   * 面里的按钮按下去之后去哪儿。
   *
   * ⚠️ 不传 ⇒ 面照画、按钮**没有出口**（假按钮）—— 调用方要为**带按钮的面**
   * 传这一个（2026-12-01：`shadow.configure-vision` 的「去设置」）。
   */
  onAction?: ActionListener;
}) {
  // ⚠️ **错误数组不许再是「一次性垃圾桶」** —— 官方 SDK 拒了载荷时，
  //   那句原话就是**唯一**能让用户知道「面没出来、为什么」的东西
  //   ⇒ ⇒ 收进状态 ⇒ ⇒ 画出来（**失败不许长得像成功**）。
  const { surface, errors } = useMemo(() => {
    const errs: string[] = [];
    const built = surfaceFromMessages(messages as A2uiMessage[], errs, onAction);
    return { surface: built, errors: errs };
  }, [messages, onAction]);

  // ⚠️ **没有面**：官方拒了 ⇒ ⇒ 说出错；本来就没内容 ⇒ ⇒ 仍然不画（半成品）。
  if (!surface) {
    if (errors.length === 0) return null;
    return <A2uiSurfaceError errors={errors} testId="a2ui-surface-error" />;
  }

  return (
    <div
      className="rounded-lg border border-border bg-card/40 p-3"
      data-testid="a2ui-agui-surface"
    >
      <A2uiSurface surface={surface} />
      {errors.length > 0 ? <A2uiSurfaceError errors={errors} testId="a2ui-surface-error" /> : null}
    </div>
  );
}
