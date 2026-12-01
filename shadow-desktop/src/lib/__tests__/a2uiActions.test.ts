import { describe, expect, it, vi } from 'vitest';

import { BASIC_CATALOG_ID, surfaceFromMessages } from '../a2uiProtocol';

/**
 * ⚠️ **面里的按钮要有出口**（2026-12-01）。
 *
 * 端脑的 `shadow.configure-vision` 卡片带一个「去设置」按钮
 * （官方基础目录的 `Button` ＋ `action.event.name = openModelSettings`）。
 * 官方 SDK 把点击解成 `ActionPayload`，**只**从创建 processor 时给的
 * handler 出去 ⇒ ⇒ 不接 ⇒ 按钮看得见、点了没反应（假按钮）。
 *
 * 这条判据钉的是**接线**：processor 的 handler 真的挂在面上
 * （按钮本身的点击由官方 SDK 负责）。
 */
const ops = [
  {
    version: '1.0',
    createSurface: {
      surfaceId: 'shadow.configure-vision',
      catalogId: BASIC_CATALOG_ID,
      components: [
        { id: 'root', component: 'Column', children: ['cta'] },
        { id: 'cta_label', component: 'Text', text: '去设置' },
        {
          id: 'cta',
          component: 'Button',
          child: 'cta_label',
          action: {
            event: {
              name: 'openModelSettings',
              context: { lobe: 'occipital' },
            },
          },
        },
      ],
    },
  },
];

describe('A2UI 面里的按钮动作', () => {
  it('从 surface 的 action handler 出去（不是假按钮）', async () => {
    const handler = vi.fn();
    const surface = surfaceFromMessages(ops as never, [], handler);
    expect(surface).not.toBeNull();

    await surface!.dispatchAction(
      { event: { name: 'openModelSettings', context: { lobe: 'occipital' } } },
      'cta',
    );

    expect(handler).toHaveBeenCalledTimes(1);
    const action = handler.mock.calls[0][0];
    expect(action.name).toBe('openModelSettings');
    expect(action.surfaceId).toBe('shadow.configure-vision');
    expect(action.context).toEqual({ lobe: 'occipital' });
  });

  it('没有 handler ⇒ 面照建（不因为没接按钮就画不出来）', () => {
    const surface = surfaceFromMessages(ops as never);
    expect(surface).not.toBeNull();
  });
});
