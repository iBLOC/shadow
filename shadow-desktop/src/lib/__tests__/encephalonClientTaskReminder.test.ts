import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EncephalonClient, TASK_REMIND_BEFORE_DEFAULT } from '../encephalonClient';

/**
 * 建任务请求体里的**提醒字段**。
 *
 * ⚠️ **契约来源（逐字实读，2026-12-23）** —— 大脑（`encephalon`）任务库
 * `src/lobes/task_store.rs`：`CreateTaskRequest`（L61-69）收
 * `reminder: Option<ReminderRequest>`；`ReminderRequest`（L71-75）收
 * `remind_before: Option<String>` ＋ `repeat: Option<String>`；
 * `parse_remind_before`（L1394-1423）只认 `<N>min`／`<N>h`，缺省 ⇒ 15 分钟。
 *
 * ⚠️ **为什么这一条要有牙** —— 键名写错（驼峰）⇒ ⇒ serde **静默丢掉**
 * ⇒ ⇒ 建出来的任务**没有提醒配置** ⇒ ⇒ **失败长得像成功**（服务端 200）。
 */
type Post = { url: string; body: Record<string, any> };

describe('EncephalonClient.createTask：提醒字段（大脑契约那一格）', () => {
  const posts: Post[] = [];

  beforeEach(() => {
    posts.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const url = String(input);
        const method = String((init && init.method) || 'GET');
        if (method === 'POST') {
          posts.push({
            url,
            body: JSON.parse(String((init && init.body) || '{}')),
          });
          return new Response(
            JSON.stringify({
              id: 'task-1',
              title: '和客户开会',
              status: 'Pending',
              priority: 'Medium',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response('{}', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('建任务的请求体带 reminder.remind_before（缺省 15min）', async () => {
    const c = new EncephalonClient({ baseUrl: 'http://127.0.0.1:60080' });
    await c.createTask({ title: '和客户开会' });

    expect(posts.length).toBe(1);
    expect(posts[0].url).toContain('/api/encephalon/tasks');
    expect(posts[0].body.reminder).toEqual({ remind_before: '15min', repeat: 'once' });
    expect(posts[0].body.reminder.remind_before).toBe(TASK_REMIND_BEFORE_DEFAULT);
  });

  it('调用方给的提前量照发（同一形状，同一记法）', async () => {
    const c = new EncephalonClient({ baseUrl: 'http://127.0.0.1:60080' });
    await c.createTask({ title: '和客户开会', remindBefore: '2h' });

    expect(posts[0].body.reminder).toEqual({ remind_before: '2h', repeat: 'once' });
  });

  it('键名是**蛇形**（驼峰会被 serde 静默丢掉 ⇒ ⇒ 失败长得像成功）', async () => {
    const c = new EncephalonClient({ baseUrl: 'http://127.0.0.1:60080' });
    await c.createTask({ title: '和客户开会' });

    expect(Object.keys(posts[0].body)).toContain('reminder');
    expect(posts[0].body.reminder.remindBefore).toBeUndefined();
    expect(posts[0].body.remind_before).toBeUndefined();
  });
});