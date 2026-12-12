import { create } from 'zustand';
import {
  prefrontalClient,
  PrefrontalRequestError,
} from '../lib/prefrontalClient';
import type { Task } from '../lib/prefrontalClient';
import {
  encephalonClient,
  EncephalonError,
} from '../lib/encephalonClient';
import { mapEncephalonTask, type EncephalonTask } from '../lib/encephalonTasks';
import { useIdentityStore } from './identityStore';

export type TaskDetailTab = 'overview' | 'subtasks' | 'logs' | 'history';

interface TaskDetailState {
  taskId: string | null;
  activeTab: TaskDetailTab;
}

interface TaskBoardDataState {
  hippocampusTasks: Task[];
  isLoadingHippocampus: boolean;
  hippocampusError: string | null;
  /**
   * 那次失败的**机器码**（海马体面那枚**字符串**族码）—— 界面**按族分因**用。
   *
   * ⚠️ 与 `hippocampusError` 是**同一个失败的两格** ⇒ ⇒ 解不出 ⇒ ⇒ `null`
   *    （**不编码**）。
   */
  hippocampusErrorCode: string | null;

  /** 端脑任务（对话里建的）—— **与海马体那份不是一回事**。 */
  encephalonTasks: EncephalonTask[];
  isLoadingEncephalon: boolean;
  encephalonError: string | null;
  /**
   * 那次失败的**机器码**（端脑那枚**数字码**）—— 界面**按族分因**用。
   *
   * ⚠️ 与 `encephalonError` 是**同一个失败的两格** ⇒ ⇒ 解不出 ⇒ ⇒ `null`。
   */
  encephalonErrorCode: number | null;
  /** 形状认不得、被跳过的条数（**出声**，不许静默丢）。 */
  encephalonSkipped: number;

  detail: TaskDetailState;

  fetchHippocampusTasks: () => Promise<void>;

  /** 读端脑任务（对话里建的）—— 走 `/api/encephalon/tasks`。 */
  fetchEncephalonTasks: () => Promise<void>;
  /** 确认／拒绝一条端脑任务（端脑只有 `Pending` 的能确认）。 */
  confirmEncephalonTask: (taskId: string, confirmed: boolean) => Promise<void>;
  /**
   * **改**一条端脑任务（标题／优先级／截止时间）。
   *
   * ⚠️ 入参用客户端口径（`dueTime`）⇒ ⇒ 客户端在**发出去**时换成
   * 线上形状（`due_time`）⇒ ⇒ 这一层**不碰**线上形状。
   */
  updateEncephalonTask: (
    taskId: string,
    fields: { title?: string; priority?: string; dueTime?: string },
  ) => Promise<void>;
  /** 删掉一条端脑任务。 */
  deleteEncephalonTask: (taskId: string) => Promise<void>;
  refreshHippocampusTask: (taskId: string) => Promise<void>;
  updateHippocampusTask: (
    taskId: string,
    updates: Partial<
      Pick<
        Task,
        | 'status'
        | 'tags'
        | 'title'
        | 'description'
        | 'priority'
        | 'metadata'
      >
    >,
  ) => Promise<void>;
  deleteHippocampusTask: (taskId: string) => Promise<void>;

  openTaskDetail: (taskId: string, tab?: TaskDetailTab) => void;
  closeTaskDetail: () => void;
  setDetailTab: (tab: TaskDetailTab) => void;

  computeSubtaskProgress: (task: Task) => {
    completed: number;
    total: number;
    ratio: number;
  };
}

/**
 * 看板读写的租户 —— **运行时**决定，不再写死。
 *
 * 以前这里是 `const DEFAULT_TENANT = 'default'`：客户端和端脑各写各的，
 * 于是客户端的任务在 `"default"` 桶、端脑写的记忆在账号人格桶，**两边
 * 根本不在同一个地方**。
 *
 * 现在租户由端脑说了算（`stores/identityStore.ts` 问
 * `GET /shadow/v1/identity`）—— 有账号就是那个人格，没账号才是
 * `"default"`（老部署逐字节不变）。
 */
export const useTaskBoardDataStore = create<TaskBoardDataState>((set, get) => ({
  hippocampusTasks: [],
  isLoadingHippocampus: false,
  hippocampusError: null,
  hippocampusErrorCode: null,

  encephalonTasks: [],
  isLoadingEncephalon: false,
  encephalonError: null,
  encephalonErrorCode: null,
  encephalonSkipped: 0,

  detail: { taskId: null, activeTab: 'overview' },

  async fetchHippocampusTasks() {
    set({
      isLoadingHippocampus: true,
      hippocampusError: null,
      hippocampusErrorCode: null,
    });
    try {
      // 先把「现在是哪个租户」定下来 —— 身份还没解析出来就读，拿到的是
      // 兜底桶（切桶之后就是空桶），而看板**不会**自己再刷一次。
      const tenant = await useIdentityStore.getState().resolve();
      // `silent`: the task board polls this on mount. An unreachable
      // hippocampus must render an inline hint, not a global modal.
      const tasks = await prefrontalClient.listTasks(tenant, {
        silent: true,
      });
      set({ hippocampusTasks: tasks, isLoadingHippocampus: false });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      set({
        hippocampusError: msg,
        // ⚠️ **码只从错误对象上取** ⇒ ⇒ 不从文案里猜。
        hippocampusErrorCode:
          e instanceof PrefrontalRequestError ? (e.code ?? null) : null,
        isLoadingHippocampus: false,
      });
    }
  },

  /**
   * 读端脑任务 —— 对话里建的那些（**不是**海马体那份）。
   *
   * ⚠️ **形状认不得的那几条 ⇒ 出声**（`encephalonSkipped`）⇒ ⇒ 不静默丢。
   */
  async fetchEncephalonTasks() {
    set({
      isLoadingEncephalon: true,
      encephalonError: null,
      encephalonErrorCode: null,
    });
    try {
      const raw = await encephalonClient.getTasks();
      const mapped: EncephalonTask[] = [];
      let skipped = 0;
      for (const item of raw) {
        const task = mapEncephalonTask(item);
        if (task) {
          mapped.push(task);
        } else {
          skipped += 1;
        }
      }
      set({ encephalonTasks: mapped, encephalonSkipped: skipped, isLoadingEncephalon: false });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      set({
        encephalonError: msg,
        // ⚠️ **码只从错误对象上取** ⇒ ⇒ 不从文案里猜。
        encephalonErrorCode:
          e instanceof EncephalonError ? (e.code ?? null) : null,
        isLoadingEncephalon: false,
      });
    }
  },

  /**
   * 确认／拒绝一条端脑任务。
   *
   * ⚠️ **只有 `Pending` 的能确认**（服务端在别的状态上会回 400）⇒ ⇒ 失败
   * 就**原样抛出去**（界面上要看得见），不假装成功。
   */
  async confirmEncephalonTask(taskId: string, confirmed: boolean) {
    try {
      await encephalonClient.confirmTask(taskId, confirmed);
      await get().fetchEncephalonTasks();
    } catch (e) {
      throw e instanceof Error ? e : new Error(String(e));
    }
  },

  /**
   * **改**一条端脑任务 ⇒ ⇒ 改完**重读**（列表得立刻反映盘上的新值）。
   *
   * ⚠️ 入参用客户端口径（`dueTime`）⇒ ⇒ 客户端在**发出去**时换成线上形状。
   */
  async updateEncephalonTask(
    taskId: string,
    fields: { title?: string; priority?: string; dueTime?: string },
  ) {
    try {
      await encephalonClient.updateTask(taskId, fields);
      await get().fetchEncephalonTasks();
    } catch (e) {
      throw e instanceof Error ? e : new Error(String(e));
    }
  },

  /** **删**一条端脑任务 ⇒ ⇒ 删完**重读**（列表里那条必须消失）。 */
  async deleteEncephalonTask(taskId: string) {
    try {
      await encephalonClient.deleteTask(taskId);
      await get().fetchEncephalonTasks();
    } catch (e) {
      throw e instanceof Error ? e : new Error(String(e));
    }
  },

  async refreshHippocampusTask(taskId: string) {
    try {
      const tenant = await useIdentityStore.getState().resolve();
      const updated = await prefrontalClient.getTask(tenant, taskId);
      set((state) => ({
        hippocampusTasks: state.hippocampusTasks.map((t) => (t.task_id === taskId ? updated : t)),
      }));
    } catch (e) {
      console.warn(`[taskBoard] refreshHippocampusTask(${taskId}) failed:`, e);
    }
  },

  async updateHippocampusTask(taskId, updates) {
    const optimistic = get().hippocampusTasks.find((t) => t.task_id === taskId);
    if (!optimistic) {
      throw new Error(`Task ${taskId} not found in hippocampus cache`);
    }
    try {
      const tenant = await useIdentityStore.getState().resolve();
      const saved = await prefrontalClient.updateTask(
        tenant,
        taskId,
        updates
      );
      // hippocampus `TaskRecord` has no title/description/priority/metadata
      // columns, so the upsert drops them and the response never carries
      // them back. Keep the locally submitted values in the cache instead
      // of silently losing the user's edit.
      const updated: Task = {
        ...saved,
        ...(updates.title !== undefined ? { title: updates.title } : {}),
        ...(updates.description !== undefined
          ? { description: updates.description }
          : {}),
        ...(updates.priority !== undefined
          ? { priority: updates.priority }
          : {}),
        ...(updates.metadata !== undefined ? { metadata: updates.metadata } : {}),
      };
      set((state) => ({
        hippocampusTasks: state.hippocampusTasks.map((t) => (t.task_id === taskId ? updated : t)),
      }));
    } catch (e) {
      throw e instanceof Error ? e : new Error(String(e));
    }
  },

  async deleteHippocampusTask(taskId: string) {
    const tenant = await useIdentityStore.getState().resolve();
    await prefrontalClient.deleteTask(tenant, taskId);
    set((state) => ({
      hippocampusTasks: state.hippocampusTasks.filter((t) => t.task_id !== taskId),
      detail:
        state.detail.taskId === taskId
          ? { taskId: null, activeTab: 'overview' }
          : state.detail,
    }));
  },

  openTaskDetail(taskId: string, tab: TaskDetailTab = 'overview') {
    set({ detail: { taskId, activeTab: tab } });
  },

  closeTaskDetail() {
    set({ detail: { taskId: null, activeTab: 'overview' } });
  },

  setDetailTab(tab: TaskDetailTab) {
    set((state) => ({ detail: { ...state.detail, activeTab: tab } }));
  },

  computeSubtaskProgress(task: Task) {
    const steps = task.steps ?? [];
    const total = steps.length;
    const completed = steps.filter((s) => s.status === 'completed').length;
    const ratio = total > 0 ? completed / total : 0;
    return { completed, total, ratio };
  },
}));
