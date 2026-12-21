import { describe, expect, it, vi } from 'vitest';

import {
  deliverProactiveNotification,
  isProactiveNotification,
  type ProactiveDeliveryPorts,
} from '../proactiveInbox';

/**
 * ⚠️ **端口全注入** ⇒ ⇒ 这份测试**不碰** Tauri、**不碰** store
 * ⇒ ⇒ 判的是「送没送到用户眼前」这一格。
 */
function ports(overrides: Partial<ProactiveDeliveryPorts> = {}): {
  ports: ProactiveDeliveryPorts;
  appended: string[];
  notified: string[];
} {
  const appended: string[] = [];
  const notified: string[] = [];
  const base: ProactiveDeliveryPorts = {
    isWindowVisible: async () => true,
    appendToConversation: (text) => {
      appended.push(text);
      return true;
    },
    notify: async (title, body) => {
      notified.push(`${title}|${body}`);
      return true;
    },
    notificationTitle: '主动消息',
  };
  return { ports: { ...base, ...overrides }, appended, notified };
}

describe('proactive delivery', () => {
  it('recognizes only the proactive notification type', () => {
    expect(isProactiveNotification({ notification_type: 'Proactive' })).toBe(true);
    expect(isProactiveNotification({ notification_type: 'Reminder' })).toBe(false);
    expect(isProactiveNotification(null)).toBe(false);
  });

  it('puts the message into the conversation when the window is visible', async () => {
    const { ports: p, appended, notified } = ports();
    const ok = await deliverProactiveNotification(
      { notification_type: 'Proactive', message: '「写文档」已完成。' },
      p,
    );
    expect(ok).toBe(true);
    expect(appended).toEqual(['「写文档」已完成。']);
    // ⚠️ 窗口可见时**不许**弹系统通知（用户正看着界面 ⇒ 弹通知是打扰）。
    expect(notified).toEqual([]);
  });

  it('uses the system notification when the window is hidden', async () => {
    const { ports: p, appended, notified } = ports({
      isWindowVisible: async () => false,
    });
    const ok = await deliverProactiveNotification(
      { notification_type: 'Proactive', message: '「写文档」已完成。' },
      p,
    );
    expect(ok).toBe(true);
    expect(appended).toEqual([]);
    expect(notified).toEqual(['主动消息|「写文档」已完成。']);
  });

  it('reports failure when the notification could not be sent', async () => {
    // ⚠️ 送不出去 ⇒ ⇒ 返回 false ⇒ ⇒ 收件箱那条**不 ack** ⇒ ⇒ 下一轮再来。
    const { ports: p } = ports({
      isWindowVisible: async () => false,
      notify: vi.fn(async () => false),
    });
    const ok = await deliverProactiveNotification(
      { notification_type: 'Proactive', message: '「写文档」已完成。' },
      p,
    );
    expect(ok).toBe(false);
  });

  it('reports failure when there is no body to deliver', async () => {
    const { ports: p, notified } = ports();
    const ok = await deliverProactiveNotification(
      { notification_type: 'Proactive', message: '   ' },
      p,
    );
    expect(ok).toBe(false);
    expect(notified).toEqual([]);
  });
});
