import { describe, expect, it, vi } from 'vitest';

import {
  deliverProactiveNotification,
  isProactiveNotification,
  type ProactiveDeliveryPorts,
} from '../proactiveInbox';

/**
 * ⚠️ **端口全注入** ⇒ ⇒ 这份测试**不碰** Tauri、**不碰** store
 * ⇒ ⇒ 判的是「送没送到用户眼前」这一格。
 *
 * ⚠️ **端口里没有窗口可见性**（2026-12-23 用户逐字拍板「两件都要」⇒ ⇒
 * 可见性**不再参与路由**）⇒ ⇒ 下面**故意不提供** isWindowVisible。
 */
function ports(overrides: Partial<ProactiveDeliveryPorts> = {}): {
  ports: ProactiveDeliveryPorts;
  appended: string[];
  notified: string[];
  failures: string[];
} {
  const appended: string[] = [];
  const notified: string[] = [];
  const failures: string[] = [];
  const base: ProactiveDeliveryPorts = {
    appendToConversation: (text) => {
      appended.push(text);
      return true;
    },
    notify: async (title, body) => {
      notified.push(`${title}|${body}`);
      return true;
    },
    notificationTitle: '主动消息',
    onChannelFailure: (channel) => {
      failures.push(channel);
    },
  };
  return { ports: { ...base, ...overrides }, appended, notified, failures };
}

const MESSAGE = '「写文档」已完成。';

describe('proactive delivery', () => {
  it('recognizes only the proactive notification type', () => {
    expect(isProactiveNotification({ notification_type: 'Proactive' })).toBe(true);
    expect(isProactiveNotification({ notification_type: 'Reminder' })).toBe(false);
    expect(isProactiveNotification(null)).toBe(false);
  });

  // ── ❶ 两条都成功 ─────────────────────────────────────────────
  it('两条都成功 ⇒ ⇒ 会话内消息 ＋ 系统通知**都发** ＋ 照既有语义 ack', async () => {
    const { ports: p, appended, notified, failures } = ports();
    const ok = await deliverProactiveNotification(
      { notification_type: 'Proactive', message: MESSAGE },
      p,
    );
    expect(ok).toBe(true);
    // ⚠️ **两件都要** ⇒ ⇒ 两条路**都**走过（不是二选一）。
    expect(appended).toEqual([MESSAGE]);
    expect(notified).toEqual([`主动消息|${MESSAGE}`]);
    expect(failures).toEqual([]);
  });

  // ── ❷ 只有会话内成功 ─────────────────────────────────────────
  it('只有会话内成功（系统通知失败）⇒ ⇒ 仍算送到 ＋ ack（半投递不重投）', async () => {
    const { ports: p, appended, notified, failures } = ports({
      notify: vi.fn(async () => false),
    });
    const ok = await deliverProactiveNotification(
      { notification_type: 'Proactive', message: MESSAGE },
      p,
    );
    // ⚠️ **一条成功就 ack**（用户在一个出口看到了它 ⇒ ⇒ 不重复投）。
    expect(ok).toBe(true);
    expect(appended).toEqual([MESSAGE]);
    // ⚠️ **失败的那一条也要被试过**（不许因为前一条失败就不试后一条）。
    expect(notified).toEqual([]);
    // ⚠️ **半投递要看得见**（失败被报出去 ⇒ ⇒ 不静默丢失）。
    expect(failures).toEqual(['system']);
  });

  // ── ❸ 只有系统通知成功 ───────────────────────────────────────
  it('只有系统通知成功（会话内失败）⇒ ⇒ 仍算送到 ＋ ack', async () => {
    const { ports: p, appended, notified, failures } = ports({
      appendToConversation: () => false,
    });
    const ok = await deliverProactiveNotification(
      { notification_type: 'Proactive', message: MESSAGE },
      p,
    );
    expect(ok).toBe(true);
    expect(appended).toEqual([]);
    expect(notified).toEqual([`主动消息|${MESSAGE}`]);
    expect(failures).toEqual(['conversation']);
  });

  // ── ❹ 两条都失败 ─────────────────────────────────────────────
  it('两条都失败 ⇒ ⇒ 不 ack（收件箱那条留在待办里 ＋ 下一轮再来）', async () => {
    const { ports: p, appended, notified, failures } = ports({
      appendToConversation: () => false,
      notify: vi.fn(async () => false),
    });
    const ok = await deliverProactiveNotification(
      { notification_type: 'Proactive', message: MESSAGE },
      p,
    );
    expect(ok).toBe(false);
    // ⚠️ **两条都试过了**（不是「第一条失败就不试第二条」）。
    expect(appended).toEqual([]);
    expect(notified).toEqual([]);
    expect(failures).toEqual(['conversation', 'system']);
  });

  // ── ❺ 一条抛异常不许连累另一条 ───────────────────────────────
  it('会话内那一条抛异常 ⇒ ⇒ 系统通知**照样**发 ＋ 仍算送到', async () => {
    const { ports: p, appended, notified, failures } = ports({
      appendToConversation: () => {
        throw new Error('会话面炸了');
      },
    });
    const ok = await deliverProactiveNotification(
      { notification_type: 'Proactive', message: MESSAGE },
      p,
    );
    expect(ok).toBe(true);
    expect(notified).toEqual([`主动消息|${MESSAGE}`]);
    expect(failures).toEqual(['conversation']);
  });

  it('系统通知那一条抛异常 ⇒ ⇒ 会话内消息**照样**送 ＋ 仍算送到', async () => {
    const { ports: p, appended, notified, failures } = ports({
      notify: vi.fn(async () => {
        throw new Error('通知面炸了');
      }),
    });
    const ok = await deliverProactiveNotification(
      { notification_type: 'Proactive', message: MESSAGE },
      p,
    );
    expect(ok).toBe(true);
    expect(appended).toEqual([MESSAGE]);
    expect(failures).toEqual(['system']);
  });

  // ── ❻ 没有正文 ───────────────────────────────────────────────
  it('reports failure when there is no body to deliver', async () => {
    const { ports: p, appended, notified } = ports();
    const ok = await deliverProactiveNotification(
      { notification_type: 'Proactive', message: '   ' },
      p,
    );
    expect(ok).toBe(false);
    expect(appended).toEqual([]);
    expect(notified).toEqual([]);
  });

  // ── ❼ 可见性不参与路由 ───────────────────────────────────────
  it('投递面**不再问**窗口可见性（两件都要 ⇒ ⇒ 可见性不参与路由）', () => {
    const { ports: p } = ports();
    expect(Object.keys(p)).not.toContain('isWindowVisible');
    expect('isWindowVisible' in p).toBe(false);
  });
});
