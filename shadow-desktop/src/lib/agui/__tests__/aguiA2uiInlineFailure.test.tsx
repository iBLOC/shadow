// @vitest-environment jsdom
/**
 * **AG-UI 承载的 A2UI 内联面 —— 官方 SDK 拒了的时候，界面必须说出错。**
 *
 * ## 这一格钉的是什么
 *
 * ⚠️ `lib/a2uiProtocol.ts` 的文件头写着：「不合规就是**一条明确的错误**（面板会把它报出来），
 *   不是一块空白」⇒ ⇒ 但**内联那条路**（`A2uiOpsSurface`）把官方 SDK 的错误数组丢掉了
 *   （`surfaceFromMessages(messages, [], onAction)` ⇒ 那个 `[]` 是**一次性垃圾桶**）
 *   ⇒ ⇒ 官方拒了整条消息 ⇒ ⇒ `surface` 是 null ⇒ ⇒ 组件返回 null
 *   ⇒ ⇒ **界面上什么都没有** ⇒ ⇒ 用户只看到「未收到回复」
 *   ⇒ ⇒ **失败长得像成功**（这一族的头号毛病）。
 *
 * ## 实测（2026-12-16 活体台架）
 *
 * 真的大脑的载荷里把组件 id 改成 `task-0`（非法 UAX #31）⇒ ⇒ 官方 SDK 整条拒
 * ⇒ ⇒ 改前：**内联面没有任何东西**，对话里只有「未收到回复」。
 * ⇒ ⇒ 改后：**界面上出现一条明确的错误**，说的是官方 SDK 的原话。
 *
 * ## 判据为什么是行为锚定的
 *
 * ⚠️ 钉的是**界面上看得见的文字**（官方 SDK 的原话）⇒ ⇒ 抽掉那条渲染路径 ⇒ ⇒ **必红**
 *   ⇒ ⇒ 不许拿「函数返回了 null」当判据（那正是静默失败本身）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, waitFor } from '@testing-library/react';

import { A2uiOpsSurface } from '../../../components/chat/A2uiToolSurface';
import { a2uiOpsFromEvent } from '../a2uiActivity';
import type { AguiEvent } from '../types';

/** 仓里那份**发布的契约**（逐字对着真的大脑吐出来的那份）。 */
const contract = JSON.parse(
  readFileSync(
    resolve(process.cwd(), 'src/lib/agui/__tests__/fixtures/agui_activity_v1.json'),
    'utf8',
  ),
) as AguiEvent;

describe('AG-UI 承载的 A2UI 内联面', () => {
  it('❶ 真契约载荷 ⇒ 面画出来 ⇒ 官方 SDK **零错**（不许常驻噪音）', async () => {
    const ops = a2uiOpsFromEvent(contract)!;
    expect(ops).toHaveLength(1);
    render(<A2uiOpsSurface messages={ops} />);
    // ⚠️ 官方 SDK 的渲染是**异步**的 ⇒ ⇒ 必须等它落定。
    await waitFor(() => expect(screen.getByTestId('a2ui-agui-surface')).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId('a2ui-task-card')).toBeTruthy());
    expect(screen.getByText('写周报')).toBeTruthy();
    // ⚠️ **零错** —— 这一条钉的是「不常驻报错」⇒ ⇒ 抽掉任何降级路径都不该红。
    expect(screen.queryByTestId('a2ui-surface-error')).toBeNull();
  });

  it('❷ 官方 SDK 拒了整条消息 ⇒ ⇒ 界面必须**说出错**（不许沉默）', async () => {
    // ⚠️ **非法 UAX #31 组件 id**（连字符不合法）⇒ ⇒ 官方 SDK 整条消息被拒。
    const broken = JSON.parse(JSON.stringify(contract)) as AguiEvent & {
      content: Array<{ createSurface: { components: Array<Record<string, unknown>> } }>;
    };
    for (const comp of broken.content[0].createSurface.components) {
      if (comp.component === 'TaskCard') comp.id = 'task-0';
    }
    const ops = a2uiOpsFromEvent(broken)!;
    render(<A2uiOpsSurface messages={ops} />);
    // ⚠️ **面画不出来**（官方拒了）⇒ ⇒ 必须有一条**看得见**的错误。
    await waitFor(() => expect(screen.getByTestId('a2ui-surface-error')).toBeTruthy());
    expect(screen.queryByTestId('a2ui-agui-surface')).toBeNull();
    const err = screen.getByTestId('a2ui-surface-error');
    expect(err.textContent && err.textContent.length).toBeGreaterThan(0);
  });
});
