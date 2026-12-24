/**
 * 真运行级读数 —— 桌面客户端 ↔ **真的大脑**（不是 mock）。
 *
 * ⚠️ **为什么要有这一份**：组件级判据（`EncephalonTaskSection.test.tsx`）用的是
 * **mock 客户端** ⇒ ⇒ mock **不校验请求体** ⇒ ⇒ 「请求体少一个字段」这一类缺陷
 * 在组件级**永远抓不到**（每一步都绿，而真打过去是 400）⇒ ⇒ 必须有一层
 * **真发出去**的判据。
 *
 * ⚠️ **它默认是跳过的**（`SHADOW_LIVE_ENCEPHALON` 不等于 `1` 就整份跳过）⇒ ⇒
 * CI 里没有大脑也不会红 ⇒ ⇒ 但它也**不假装绿**（跳过就是跳过，不是通过）。
 *
 * ## 怎么跑（真的大脑 ⇒ 真请求）
 *
 * ```powershell
 * # 1. 起一个真的大脑（独立形态：数据网关+大脑+海马体+neuron 一个进程）
 * $env:ENCEPHALON_ADMIN_KEY = 'live-admin-token'
 * $env:ENCEPHALON_TASKS_FILE = 'C:/Projects/iBLOC/shadow/.local/live-tasks.json'
 * C:/Projects/iBLOC/encephalon/target/debug/encephalon-server.exe --port 60190 --bind 127.0.0.1
 *
 * # 2. 跑这一份
 * $env:SHADOW_LIVE_ENCEPHALON = '1'
 * $env:SHADOW_LIVE_ENCEPHALON_URL = 'http://127.0.0.1:60190'
 * $env:SHADOW_LIVE_ADMIN_TOKEN = 'live-admin-token'
 * npx vitest run tests/lib/encephalonTasksLive.test.ts
 *
 * # 3.（跨进程重启后还在）把第 2 步打印出来的任务号带回来
 * $env:SHADOW_LIVE_EXPECT_TASK_ID = 'task-1'
 * ```
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { encephalonClient } from '../../src/lib/encephalonClient';
import { __resetAdminTokenCache } from '../../src/lib/adminToken';
import { useTaskBoardDataStore } from '../../src/stores/taskBoardDataStore';

const LIVE = process.env.SHADOW_LIVE_ENCEPHALON === '1';
const TOKEN = process.env.SHADOW_LIVE_ADMIN_TOKEN ?? '';
/** ⚠️ **必须显式给出** —— 本机 60080 上坐着**另一张真的大脑面**
 *  ⇒ ⇒ 蒙一个端口 = 把任务写进**别人的大脑**⇒ ⇒ 如实失败，别猜。 */
const BASE_URL = process.env.SHADOW_LIVE_ENCEPHALON_URL ?? '';
/** 上一轮跑出来的任务号 —— 用来验「**杀进程重启后还在**」。 */
const EXPECT_ID = process.env.SHADOW_LIVE_EXPECT_TASK_ID ?? '';

/** 桌面的 web 形态没有 sidecar ⇒ admin token 从 localStorage 取（见 `lib/adminToken.ts`）。 */
function useToken(token: string | null): void {
  if (token === null) {
    window.localStorage.removeItem('shadow-admin-token');
  } else {
    window.localStorage.setItem('shadow-admin-token', token);
  }
  __resetAdminTokenCache();
}

describe.skipIf(!LIVE)('大脑任务面 —— 真的大脑', () => {
  beforeAll(() => {
    // ⚠️ **没给地址 ⇒ ⇒ 如实失败**（不许蒙一个口）
    if (!BASE_URL) {
      throw new Error(
        'SHADOW_LIVE_ENCEPHALON_URL 没设 ⇒ ⇒ 不知道真的大脑在哪个口（本机 60080 上坐着另一张真的大脑面 ⇒ ⇒ 蒙端口 = 写进别人的大脑）'
      );
    }
    encephalonClient.setBaseUrl(BASE_URL);
    useToken(TOKEN);
  });

  it('负控：没有钥匙 ⇒ 读门不放行（证明门不是摆设、客户端没走后门）', async () => {
    useToken(null);
    try {
      await expect(encephalonClient.getTasks()).rejects.toThrow(/401/);
    } finally {
      useToken(TOKEN);
    }
  });

  it('建一条 ⇒ 桌面的 store 看得见 ⇒ 确认 ⇒ 状态真的变', async () => {
    const created = await encephalonClient.createTask({
      title: '真运行级探针',
      description: '桌面 → 真的大脑',
    });
    const id: string = created?.id ?? created?.task_id;
    expect(id, '大脑建出来的任务必须有任务号').toBeTruthy();
    // eslint-disable-next-line no-console
    console.log(`LIVE_TASK_ID=${id}`);

    // —— 走**生产那条路**：store 的切片 → 客户端 → 形状模块 ——
    await useTaskBoardDataStore.getState().fetchEncephalonTasks();
    const state = useTaskBoardDataStore.getState();
    expect(state.encephalonError).toBeNull();

    const seen = state.encephalonTasks.find((t) => t.id === id);
    expect(seen, '桌面任务板必须看得见这条大脑任务').toBeTruthy();
    expect(seen?.title).toBe('真运行级探针');
    expect(seen?.confirmed, '刚建出来的任务还没点头').toBe(false);

    // —— 确认（写门：POST ⇒ auto ⇒ admin）——
    await useTaskBoardDataStore.getState().confirmEncephalonTask(id, true);

    const after = useTaskBoardDataStore
      .getState()
      .encephalonTasks.find((t) => t.id === id);
    expect(after?.confirmed, '确认之后这条应当已经点头').toBe(true);
  });

  it('建任务时带截止时间 ⇒ 大脑**真的**存下了（形状钉住）', async () => {
    // ⚠️ 这一条钉的是**请求体的键名**：桌面以前把 dueTime（驼峰）发出去
    // ⇒ ⇒ 大脑的 CreateTaskRequest 收 due_time（蛇形）⇒ ⇒ serde
    // **静默丢掉** ⇒ ⇒ 建出来的任务**永远没有截止时间**。
    // ⇒ ⇒ 客户端若哪天又改回驼峰 ⇒ ⇒ 这一条立刻红。
    const created = await encephalonClient.createTask({
      title: '带截止时间的探针',
      dueTime: '2030-01-02T03:04:05Z',
    });
    const id: string = created?.id ?? created?.task_id;
    expect(id, '大脑建出来的任务必须有任务号').toBeTruthy();

    const listed = await encephalonClient.getTasks();
    const raw = (listed as Array<Record<string, unknown>>).find((t) => t.id === id);
    expect(raw, '刚建的任务必须立刻在读面里').toBeTruthy();
    expect(
      raw?.due_time,
      '截止时间必须以 **due_time** 发出去（发驼峰的 dueTime ⇒ 被大脑静默丢掉）',
    ).toBeTruthy();
  });

  it('改一条 ⇒ 读回来是新的（走生产那条路：store → 客户端 → 大脑）', async () => {
    const created = await encephalonClient.createTask({ title: '待改的探针' });
    const id: string = created?.id ?? created?.task_id;

    await useTaskBoardDataStore
      .getState()
      .updateEncephalonTask(id, { title: '改过的标题', priority: 'High' });

    const after = useTaskBoardDataStore
      .getState()
      .encephalonTasks.find((t) => t.id === id);
    expect(after?.title, '改完重读 ⇒ 列表里必须是新标题').toBe('改过的标题');
    expect(after?.priority, '优先级也要真的改掉').toBe('High');
  });

  it('删一条 ⇒ 读面里没有了', async () => {
    const created = await encephalonClient.createTask({ title: '待删的探针' });
    const id: string = created?.id ?? created?.task_id;

    await useTaskBoardDataStore.getState().deleteEncephalonTask(id);

    const stillThere = useTaskBoardDataStore
      .getState()
      .encephalonTasks.some((t) => t.id === id);
    expect(stillThere, '删完重读 ⇒ 列表里不许再有它').toBe(false);

    const listed = await encephalonClient.getTasks();
    expect(
      (listed as Array<Record<string, unknown>>).some((t) => t.id === id),
      '大脑那边也必须真的没了',
    ).toBe(false);
  });

  it('杀进程重启后还在（真运行级的落盘读数）', async () => {
    if (!EXPECT_ID) return; // 没给任务号 ⇒ 这一条不跑（不是「通过」）
    await useTaskBoardDataStore.getState().fetchEncephalonTasks();
    const found = useTaskBoardDataStore
      .getState()
      .encephalonTasks.some((t) => t.id === EXPECT_ID);
    expect(found, `重启后大脑任务 ${EXPECT_ID} 必须还在`).toBe(true);
  });
});