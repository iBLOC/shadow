import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Memory, SearchResult } from '../types';
import { hippocampusClient, HippocampusRequestError } from '../lib/hippocampusClient';
import { ontologyClient } from '../lib/ontologyClient';

/** 新增记忆时调用方能给的东西（其余字段由服务端生成）。 */
export interface NewMemoryInput {
  content: string;
  dimension: Memory['dimension'];
  /** 默认用 store 里的 `currentSessionId`。 */
  sessionId?: string;
}

/** 更新记忆时能改的字段 —— 与海马体 `UpdateMemoryRequest` 对齐（只有这两个）。 */
export interface MemoryPatch {
  content?: string;
  dimension?: Memory['dimension'];
}

interface MemoryState {
  memories: Memory[];
  searchResults: SearchResult[];
  /** 是否已经执行过一次搜索 —— 用来区分「搜索到 0 条」和「还没搜」。 */
  hasSearched: boolean;
  isLoading: boolean;
  error: string | null;
  /**
   * 那次失败的**机器码**（海马体那族的字符串码）—— 界面**按族分因**用。
   *
   * ⚠️ 与 `error` 是**同一个失败的两格**（不是两份真相）⇒ ⇒ `error` 给人看，
   *    `errorCode` 给机器看 ⇒ ⇒ 解不出 ⇒ ⇒ `null`（**不编码**）。
   */
  errorCode: string | null;
  currentSessionId: string | null;
  /**
   * 当前人格 / 租户 id —— `null` = 还没定（海马体按默认租户 `"default"` 读）。
   *
   * 它决定「这个助理的记忆」在海马体里的哪一份：将来一个海马体承载多个
   * 灵魂（家庭里只部署一个海马体、每人各有一个助理）时，各助理用各自的
   * tenant id，同一份数据里互不串味，**不用改海马体 schema**。
   *
   * ⚠️ **权威是端脑，不是这里** —— 租户由 `stores/identityStore.ts` 问端脑
   * 「你是谁」之后落进来（`setPersona`）。本字段只是那份答案的**镜像**
   * （顺带持久化，重开应用时能立刻对上），不是可以随手改的东西 ——
   * 手改这里会和端脑算出来的桶对不上。
   */
  personaId: string | null;
  addMemory: (input: NewMemoryInput) => Promise<void>;
  removeMemory: (id: string) => Promise<void>;
  updateMemory: (id: string, patch: MemoryPatch) => Promise<void>;
  searchMemories: (query: string, limit?: number) => Promise<void>;
  fetchMemories: (dimension?: Memory['dimension']) => Promise<void>;
  setSession: (sessionId: string) => void;
  setPersona: (personaId: string | null) => void;
  clearError: () => void;
}

/**
 * 失败 ⇒ ⇒ **两格**：给人看的文案 ＋ 给机器看的**码**。
 *
 * ⚠️ 码从**错误对象**上取（`HippocampusRequestError.code`）⇒ ⇒ **不从文案里猜**
 * ⇒ ⇒ 文案一改 ⇒ ⇒ 界面的分因**不受影响**。
 * ⚠️ 不是那个错误对象 ⇒ ⇒ 没有码（`null`）⇒ ⇒ **不许编**。
 */
const toFailure = (
  e: unknown,
  fallback: string,
): { error: string; errorCode: string | null } => {
  if (e instanceof HippocampusRequestError) {
    return { error: e.message, errorCode: e.code ?? null };
  }
  if (e instanceof Error) {
    return { error: e.message, errorCode: null };
  }
  return { error: fallback, errorCode: null };
};

/**
 * 记忆 store。
 *
 * ## 数据从哪来
 *
 * 全部走 **端脑里嵌着的海马体**（`{端脑}/hippocampus/api/*`），细节见
 * `lib/hippocampusClient.ts`。这个 store **不再持有自己的 base URL** ——
 * 地址统一取 `useTelencephalonStore.connection.baseUrl`，避免两个真相源
 * 各自漂移（之前这里硬编码 `http://localhost:8081`，而桌面端根本没有
 * 独立的海马体进程，那个地址从来就不通）。
 *
 * ## 语义变化（相对旧版）
 *
 * - `addMemory` / `removeMemory` / `updateMemory` 以前是**纯本地**操作
 *   （改了 store 数组就完事），现在会**先写后端再更新本地**，失败时
 *   保留原状态并把错误放进 `error`。
 * - `searchMemories` 不再接受 `dimension` —— 海马体的搜索端点
 *   （`POST /api/search`）只吃 `query/limit/minScore/tenantId`；维度过滤
 *   改走 `fetchMemories(dimension)`（`GET /api/memory?dimension=`）。
 */
export const useMemoryStore = create<MemoryState>()(
  persist(
    (set, get) => ({
      memories: [],
      searchResults: [],
      hasSearched: false,
      isLoading: false,
      error: null,
      errorCode: null,
      currentSessionId: null,
      personaId: null,

      addMemory: async (input) => {
        set({ isLoading: true, error: null, errorCode: null });
        try {
          const memory = await hippocampusClient.addMemory({
            uri: `memory://${Date.now()}`,
            content: input.content,
            dimension: input.dimension,
            sessionId: input.sessionId ?? get().currentSessionId ?? undefined,
          });
          set((state) => ({
            memories: [memory, ...state.memories],
            isLoading: false,
          }));
        } catch (e) {
          set({
            ...toFailure(e, 'Failed to add memory'),
            isLoading: false,
          });
        }
      },

      removeMemory: async (id) => {
        set({ isLoading: true, error: null, errorCode: null });
        try {
          await hippocampusClient.deleteMemory(id);
          set((state) => ({
            memories: state.memories.filter((m) => m.id !== id),
            searchResults: state.searchResults.filter(
              (r) => r.memory.id !== id
            ),
            isLoading: false,
          }));
        } catch (e) {
          set({
            ...toFailure(e, 'Failed to delete memory'),
            isLoading: false,
          });
        }
      },

      updateMemory: async (id, patch) => {
        set({ isLoading: true, error: null, errorCode: null });
        try {
          const memory = await hippocampusClient.updateMemory(id, patch);
          set((state) => ({
            memories: state.memories.map((m) => (m.id === id ? memory : m)),
            searchResults: state.searchResults.map((r) =>
              r.memory.id === id ? { ...r, memory } : r
            ),
            isLoading: false,
          }));
        } catch (e) {
          set({
            ...toFailure(e, 'Failed to update memory'),
            isLoading: false,
          });
        }
      },

      searchMemories: async (query, limit = 10) => {
        const trimmed = query.trim();
        if (!trimmed) {
          // 空查询 = 清掉搜索态，回落到完整列表。
          set({ searchResults: [], hasSearched: false, error: null, errorCode: null });
          return;
        }
        set({ isLoading: true, error: null, errorCode: null });
        try {
          const searchResults = await hippocampusClient.searchMemories(
            trimmed,
            limit
          );
          set({ searchResults, hasSearched: true, isLoading: false });
        } catch (e) {
          set({
            ...toFailure(e, 'Search failed'),
            isLoading: false,
          });
        }
      },

      fetchMemories: async (dimension) => {
        set({ isLoading: true, error: null, errorCode: null });
        try {
          const memories = await hippocampusClient.listMemories(
            dimension ? { dimension } : {}
          );
          set({ memories, isLoading: false });
        } catch (e) {
          set({
            ...toFailure(e, 'Failed to fetch memories'),
            isLoading: false,
          });
        }
      },

      setSession: (sessionId) => set({ currentSessionId: sessionId }),

      // 人格 id 同时也是海马体的租户 —— 改它就等于换一副「灵魂的记忆」。
      //
      // ⚠️ 正常路径上**只有身份 store 会调它**（端脑说你是谁，就落到哪
      // 个桶）；这里保留成公开 API，是为了「换一副灵魂」这件事仍可表达。
      setPersona: (personaId) => {
        hippocampusClient.setTenantId(personaId);
        // ⚠️ **本体面那本客户端也得拿到同一个租户**（2026-11-24 真浏览器级那一刀
        // 逮到的）：原来**只**喂了记忆面那一本 ⇒ ⇒ 本体面永远拿不到租户 ⇒ ⇒
        // `ontologyClient.tenant()` 当场抛「本体面要一个租户」⇒ ⇒ 桌面端的
        // 「内置」那一栏**从来没有成立过**（判据级全绿，是因为把 `currentTenant`
        // 与客户端都 mock 了）⇒ ⇒ 两条写入路径必须是**同一个**。
        ontologyClient.setTenantId(personaId);
        set({ personaId });
      },

      clearError: () => set({ error: null, errorCode: null }),
    }),
    {
      name: 'shadow-memory-storage',
      // 只持久化「当前会话」和「当前人格」—— 记忆本体在海马体里，不该在
      // localStorage 存第二份（以前持久化的 `apiBase` 指向一个不存在的
      // 服务，已移除）。
      partialize: (state) => ({
        currentSessionId: state.currentSessionId,
        personaId: state.personaId,
      }),
      // ⚠️ **这里刻意不再把持久化的人格写回 client 的租户。**
      //
      // 以前这么做是为了「重开应用后 store 记得是谁，海马体那边却还停在
      // 默认租户」。现在租户的权威是**端脑**（`stores/identityStore.ts`
      // 问 `GET /shadow/v1/identity`），持久化这份只是端脑答案的镜像 ——
      // 拿镜像当真相，会在「换了账号」时读到**上一个账号**的桶。
      //
      // 身份解析会在启动时（`App.tsx`）把正确的租户落下来，主题色记忆
      // 之类的读取都排在它后面。
    }
  )
);
