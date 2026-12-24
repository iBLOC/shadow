import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { encephalonClient, type LobeInfo, type FlowMeta } from '../lib/encephalonClient';
import { buildTimeEncephalonUrl } from '../lib/endpointDefaults';
import {
  isBuildTimeUrl,
  isUserConfiguredUrl,
  resolveBrainBaseUrl,
} from '../lib/brainEndpoint';
import { getBuildTimeLiveness } from '../lib/buildTimeLiveness';
// ⚠️ **复原与迁移的判定住在纯函数里**（2026-12-22 真机事故那一刀）——
// ⇒ ⇒ 判据能**直接钉**它 ⇒ ⇒ 不再藏在 zustand 的回调里（那一格没人钉过）。
import {
  migrateEncephalonConnection,
  resolveRehydratedConnection,
} from './encephalonConnection';
import { isUsableBrainAddr } from '../lib/runtimeBrainAddr';
import { probeEngineTier, unknownEngineTier, type EngineTier } from '../lib/engineTierProbe';

export type EncephalonStatus = 'stopped' | 'starting' | 'running' | 'stopping' | 'unreachable' | 'error';

export interface EncephalonConnection {
  baseUrl: string;
  apiKey: string;
  /**
   * 这个 baseUrl 是不是**用户自己配的**？
   *
   * ⚠️ **为什么要有这一格**（2026-12-10 随机端口那一刀）：端口是系统当场
   * ⇒ ⇒ 分配的 ⇒ ⇒ **每次启动都不一样** ⇒ ⇒ 持久化下来的那个地址**必然**
   * ⇒ ⇒ 是**上一轮**的端口 ⇒ ⇒ 拿它去连 ⇒ ⇒ 连的是**没人听的旧口**
   * ⇒ ⇒ ⇒ 界面说「连不上」而真因是「地址过期了」⇒ ⇒ **失败长得像成功**。
   *
   * ⚠️ **所以**：用户**没**配过时 ⇒ ⇒ 这一格是 false ⇒ ⇒ 迁移时旧默认值
   * ⇒ ⇒ 被认出来 ⇒ ⇒ 换成**运行时实际端口**；用户**配过** ⇒ ⇒ true
   * ⇒ ⇒ ⇒ 那个地址**永远赢**（不许被任何默认值盖掉）。
   * */
  userConfigured: boolean;
}

export interface EncephalonSupervisorInfo {
  enabled: boolean;
  restartCount: number;
}

interface EncephalonState {
  connection: EncephalonConnection;
  status: EncephalonStatus;
  encephalonId: string | null;
  defaultAgent: string | null;
  lobes: LobeInfo[];
  flows: FlowMeta[];
  lastCheck: Date | null;
  error: string | null;
  supervisor: EncephalonSupervisorInfo;

  /**
   * **引擎自报生效档**（按槽，默认 llm）—— 「模型已就绪／可以服务」
   * 的**唯一**判据来源。
   *
   * ⚠️ **`/health` 不算就绪**（2026-12-13 实测：`/health` 答 healthy 时
   * 权重**还没加载**）⇒ ⇒ 「面通」≠「模型可服务」。
   *
   * ⚠️ **三态不许塌成两态**：`effective`（引擎自报了）／
   * `notReported`（面答了但没报）／`unknown`（**问不到** ⇒ 不许说
   * 「起不来」）。
   *
   * ⚠️ **不是阻塞门** —— 引擎自报只在**运行时真正起来**之后才有值
   * ⇒ ⇒ 拿它当启动闸会**自锁** ⇒ ⇒ 它只是**读数**，不参与 `status`。
   */
  engineTier: EngineTier;

  setBaseUrl: (url: string) => void;
  setApiKey: (key: string) => void;
  /**
   * 把**运行时实际端口**（Rust 侧报上来的那个口）写进地址。
   *
   * ⚠️ **用户配过 ⇒ ⇒ 不动**（用户配的永远赢）—— 这一格是纪律，不是巧合。
   * ⚠️ **端口 0 ⇒ ⇒ 不动**（那不是「还没绑上」的形状 ⇒ ⇒ 拿它去连是连 0 号口）。
   */
  setRuntimeBaseUrl: (url: string) => void;
  /**
   * 按**当前形态 ＋ 探活结论**重算一次 base URL 并写回。
   *
   * ⚠️ **为什么要有这一格**（2026-12-22 真机事故那一刀）：
   *   构建期地址是**构建那一刻**烧进去的 ⇒ ⇒ 运行时可能已经死了
   *   ⇒ ⇒ 探不通 ⇒ ⇒ 那一格**永久作废** ⇒ ⇒ 地址必须**当场**重算
   *   ⇒ ⇒ 落回**运行时实际口** ⇒ ⇒ 而不是继续拿那个死口一轮轮地探。
   *
   * ⚠️ **用户真的配过的地址不受影响** —— 重算走的是
   *   `resolveBrainBaseUrl` ⇒ ⇒ 用户那一格仍然赢 ⇒ ⇒ 这一格**只**在
   *   「当前地址就是**探不通的构建期地址**」时才会换。
   */
  reconcileBaseUrl: () => string;
  refreshStatus: () => Promise<void>;
  refreshLobes: () => Promise<void>;
  refreshFlows: () => Promise<void>;
}

/**
 * 大脑地址的**默认值** —— 构建期可用 VITE_PREFRONTAL_URL 指过来
 * （web 形态没有 sidecar ⇒ 只能靠它指到真脑）。
 *
 * ⚠️ **真相源只有这一处** —— connection.baseUrl 是「用户可配、持久化、重启后复原」的那个
 * ⇒ ⇒ 客户端**只读**它（lib/prefrontalClient.ts / lib/hippocampusClient.ts）
 * ⇒ ⇒ 任何模块**不许**在加载时改写它 ⇒ ⇒ 改写 = 把用户配的地址抹掉。
 *
 * ⚠️ **优先级只有一处写死**（`lib/brainEndpoint.ts` 的 resolveBrainBaseUrl）：
 * 用户配的 > 构建期 VITE > **运行时实际端口** > 兜底（只有 host）。
 * ⇒ ⇒ 这里**只**负责「用户没配过时」的那一份初值。
 */
const DEFAULT_BASE_URL = resolveBrainBaseUrl({ buildTimeUrl: buildTimeEncephalonUrl() });

// ⚠️ **持久化键改名** —— 旧键名 `shadow-cortex-store` 是**历史拼写**，
// 但它是**存储键**（不是概念）⇒ ⇒ 直接改名会让用户已配置的大脑地址 /
// 影子锁**静默丢失**（失败长得像成功）⇒ ⇒ 这里读旧键、搬一次、再用新键。
const STORE_KEY = 'shadow-encephalon-store';
const LEGACY_STORE_KEY = 'shadow-cortex-store';
try {
  if (typeof localStorage !== 'undefined'
    && !localStorage.getItem(STORE_KEY)
    && localStorage.getItem(LEGACY_STORE_KEY)) {
    localStorage.setItem(STORE_KEY, localStorage.getItem(LEGACY_STORE_KEY) as string);
  }
} catch {
  /* localStorage 不可用（隐私模式 / 非浏览器）⇒ 忽略 */
}

/** Response shape from the embedded `encephalon_status` Tauri command
 *  (`src-tauri/src/lib.rs::encephalon_status`). The supervisor-style
 *  fields used here are derived from `encephalon_attached`:
 *  encephalon has no supervision concept, so being attached is the
 *  closest equivalent. */
interface EncephalonStatusPayload {
  bus_receivers: number;
  gateway_sensor_count: number;
  gateway_sensors: string[];
  gateway_video_cameras: number;
  encephalon_attached: boolean;
}

export const useEncephalonStore = create<EncephalonState>()(
  persist(
    (set, get) => ({
      connection: {
        baseUrl: DEFAULT_BASE_URL,
        apiKey: '',
        // ⚠️ 初值**不是**用户配的 ⇒ ⇒ 运行时实际端口可以覆盖它。
        userConfigured: false,
      },
      status: 'stopped',
      encephalonId: null,
      defaultAgent: null,
      lobes: [],
      flows: [],
      lastCheck: null,
      error: null,
      supervisor: { enabled: true, restartCount: 0 },
      // ⚠️ 初值是「**问不到**」⇒ ⇒ 不是「不可用」（没探过 ≠ 起不来）。
      engineTier: unknownEngineTier(),

      setBaseUrl: (url) => {
        encephalonClient.setBaseUrl(url);
        // ⚠️ **用户配的地址永远赢** ⇒ ⇒ 标上「这是用户配的」
        // ⇒ ⇒ 运行时实际端口**不许**盖掉它。
        set((state) => ({
          connection: { ...state.connection, baseUrl: url, userConfigured: true },
        }));
      },

      setRuntimeBaseUrl: (url) => {
        // ⚠️ **端口 0 / 空 ⇒ ⇒ 不动** —— 那是「还没绑上」⇒ ⇒ 连它等于连 0 号口。
        if (!isUsableBrainAddr(url)) return;
        const state = get();
        // ⚠️ **用户配过 ⇒ ⇒ 不动** —— 用户配的地址**永远赢**。
        // ⚠️⚠️ **但判据是「这一格真的**是**用户配的」**，而不是一个可能被洗白的标记**：
        //   旧默认族（回环 ＋ 旧端口）**从来不是**用户配的 ⇒ ⇒ 即便持久化里写着
        //   `userConfigured: true`（旧判据认不出 `localhost` 那种拼法 ⇒ 把它洗白了）
        //   ⇒ ⇒ 运行时端口**必须**接管 ⇒ ⇒ 否则界面永远停在「正在启动大脑…」。
        // ⚠️⚠️ **构建期地址探不通 ⇒ ⇒ 它不是「用户的选择」** ⇒ ⇒ 运行时口**可以**接管
        //   （2026-12-22 真机事故那一刀）—— 旧判据只看「用户配过没有」
        //   ⇒ ⇒ 一条**探不通的构建期地址**被持久化成 userConfigured:true 时
        //   ⇒ ⇒ 运行时实际口**接管不了** ⇒ ⇒ 界面永远停在「正在启动大脑…」
        //   ⇒ ⇒ 而大脑**其实已经起来了**（失败长得像成功）。
        const currentIsDeadBuildTime =
          getBuildTimeLiveness() === 'dead'
          && isBuildTimeUrl(state.connection.baseUrl, buildTimeEncephalonUrl());
        if (
          state.connection.userConfigured
          && !currentIsDeadBuildTime
          && isUserConfiguredUrl(state.connection.baseUrl)
        ) return;
        if (state.connection.baseUrl === url) return;
        encephalonClient.setBaseUrl(url);
        // ⚠️ **接管了就把它标回「不是用户配的」** —— 否则落盘时又被当成用户配置
        //   ⇒ ⇒ 下一轮启动又回到同一个死循环。
        set((s) => ({
          connection: { ...s.connection, baseUrl: url, userConfigured: false },
        }));
      },

      reconcileBaseUrl: () => {
        const state = get();
        const current = state.connection.baseUrl;
        // ⚠️ **这一格是不是「探不通的构建期地址」** —— 是 ⇒ ⇒ 它**不是**用户的选择
        //   ⇒ ⇒ 重算之后要把 userConfigured **标回 false** ⇒ ⇒ 否则下一轮
        //   运行时实际口**接管不了**它（那一格会挡住接管）。
        const currentIsDeadBuildTime =
          getBuildTimeLiveness() === 'dead'
          && isBuildTimeUrl(current, buildTimeEncephalonUrl());
        const effective = resolveBrainBaseUrl({
          userUrl: current,
          userConfigured: state.connection.userConfigured,
          buildTimeUrl: buildTimeEncephalonUrl(),
        });
        if (effective !== current) {
          encephalonClient.setBaseUrl(effective);
          set((s) => ({
            connection: {
              ...s.connection,
              baseUrl: effective,
              userConfigured: currentIsDeadBuildTime ? false : s.connection.userConfigured,
            },
          }));
        }
        return effective;
      },

      setApiKey: (apiKey) => {
        // ⚠️ **必须同步给 client** —— 否则 store 里有 key、client 里没有
        // ⇒ 所有走 `encephalonClient.request()` 的请求都不带 `X-Shadow-Key`
        // ⇒ 大脑一旦开了 `shadow.api_key`（非开发模式），客户端全量 401。
        // （`setBaseUrl` 一直有同步，`setApiKey` 之前漏了。）
        encephalonClient.setApiKey(apiKey);
        set((state) => ({ connection: { ...state.connection, apiKey } }));
      },

      refreshStatus: async () => {
        // ⚠️ **只在「还没探过活」时写 'starting'**（2026-12-25 切页闪动那一刀）
        // ⇒ ⇒ 'stopped' 是本 store 的**初值**、且**全仓再没有第二处写它**
        // ⇒ ⇒ ⇒ 状态一旦落过结论就**再也不是它** ⇒ ⇒ 这一格判的就是「**首次探活**」。
        // ⇒ ⇒ 之后再探 ⇒ ⇒ **保持上一次的状态**（last known state）
        // ⇒ ⇒ ⇒ 切页／5 秒轮询不再把状态栏推到「连接中」⇒ ⇒ 不再闪。
        if (get().status === 'stopped') set({ status: 'starting' });
        try {
          const resp = await encephalonClient.health();
          set({
            status: 'running',
            encephalonId: (resp as { id?: string }).id ?? 'encephalon',
            error: null,
            lastCheck: new Date(),
          });
        } catch (e) {
          set({
            status: 'unreachable',
            error: e instanceof Error ? e.message : String(e),
            lastCheck: new Date(),
          });
        }
        // ⚠️ **引擎自报生效档** —— 独立探，**不参与**上面的 status 判定。
        //
        // ⚠️ **为什么必须独立**：引擎自报那一栏是**运行时注册表**里写的
        // ⇒ ⇒ 引擎真正跑起来之后才有值 ⇒ ⇒ 拿它当启动闸会**自锁**
        // ⇒ ⇒ 这一格只是**读数**（界面拿它说「引擎自报生效在 X 档」）。
        //
        // ⚠️ **探针自己兜住失败** ⇒ ⇒ 问不到 ⇒ ⇒ `unknown`（**不谎报就绪**）
        // ⇒ ⇒ 不许在这里抛、也不许把它折成「不可用」。
        const tier = await probeEngineTier(() => encephalonClient.accelStatus());
        set({ engineTier: tier });

        // Probe the in-process encephalon (Tauri-only; on the web
        // build the invoke returns null and we keep the previous
        // value). Replaces the legacy sidecar status call —
        // encephalon has no `supervision_enabled`/`restart_count`
        // fields, so we map `encephalon_attached` onto
        // `supervisor.enabled`.
        try {
          const { safeInvoke } = await import('../lib/tauriSafe');
          const raw = await safeInvoke<EncephalonStatusPayload>('encephalon_status');
          if (raw && typeof raw === 'object') {
            set((prev) => ({
              supervisor: {
                enabled: raw.encephalon_attached ?? prev.supervisor.enabled,
                restartCount: prev.supervisor.restartCount,
              },
            }));
          }
        } catch {
          /* keep previous supervisor state on transient Tauri errors */
        }
      },

      refreshLobes: async () => {
        try {
          const resp = await encephalonClient.listAgents();
          set({
            lobes: resp.agents,
            encephalonId: resp.encephalon?.id ?? get().encephalonId,
            defaultAgent: resp.encephalon?.default_agent ?? get().defaultAgent,
            lastCheck: new Date(),
            error: null,
          });
        } catch (e) {
          set({
            error: e instanceof Error ? e.message : String(e),
            lastCheck: new Date(),
          });
        }
      },

      refreshFlows: async () => {
        try {
          const flows = await encephalonClient.listFlows();
          set({ flows, error: null });
        } catch (e) {
          // ⚠️ **不许空 catch** —— 以前这里是 `catch { }` ⇒ ⇒ 流程列表读失败
          // ⇒ ⇒ 列表空着、**连错误都不记** ⇒ ⇒ 界面说「没有流程」
          // ⇒ ⇒ **「读不到」被说成「没有」** ⇒ ⇒ 现在**记错误**
          // ⇒ ⇒ 与同 store 的 `refreshLobes` / `checkHealth` 同款。
          set({
            error: e instanceof Error ? e.message : String(e),
            lastCheck: new Date(),
          });
        }
      },
    }),
    {
      name: STORE_KEY,
      // ⚠️ **version 3** —— 「旧默认族被洗白」那一刀（2026-12-15）
      //   ⇒ ⇒ v2 存下来的 `userConfigured` **可能**是错的（旧判据只认一种拼法）
      //   ⇒ ⇒ 迁移时用**修好的判据重算** ⇒ ⇒ 命中旧默认族 ⇒ ⇒ 地址清空
      //   ⇒ ⇒ ⇒ 运行时实际端口接管 ⇒ ⇒ **已装机的用户不用重装**就能恢复。
      // ⚠️ **version 2** —— 端口随机化那一刀（2026-12-10）
      // ⇒ ⇒ 旧持久化值里的地址是**上一轮的端口** ⇒ ⇒ 认出来 ⇒ ⇒ 换掉。
      version: 3,
      // ⚠️ **迁移的判定在纯函数里**（`./encephalonConnection.ts`）——
      // ⇒ ⇒ 「v1/v2 ⇒ v3 重算 userConfigured」＋「构建期地址不算用户配置」
      // ⇒ ⇒ 两格都在那儿 ⇒ ⇒ 判据**直接钉**（以前这一格藏在回调里 ⇒ ⇒ 没人钉过）。
      migrate: (persisted, version) => ({
        connection: migrateEncephalonConnection(
          (persisted as { connection?: unknown })?.connection,
          version,
        ),
      }) as unknown as EncephalonState,
      // ⚠️ **只有「用户自己配的」地址才落盘** —— 运行时实际端口**每次启动
      // ⇒ ⇒ 都不一样 ⇒ ⇒ 落盘就成了一具**尸体**（上一轮的端口）⇒ ⇒ 复原时
      // ⇒ ⇒ 连的是**没人听的旧口**⇒ ⇒ **失败长得像成功**。
      partialize: (state) => ({
        connection: {
          apiKey: state.connection.apiKey,
          baseUrl: state.connection.userConfigured ? state.connection.baseUrl : '',
          userConfigured: state.connection.userConfigured,
        },
      }),
      // ⚠️ **恢复持久化状态时必须同步给 client** ——
      // `persist` 只把 `connection` 灌回 store，**不会**调 `setBaseUrl`/`setApiKey`
      // ⇒ client 永远停在构造时的默认值（兜底地址、无 key）
      // ⇒ 用户改过地址或配过 key 的话，**重启后全部失效**，
      // 而 store 里看着是对的（最迷惑的那种坏法）。
      onRehydrateStorage: () => (state, error) => {
        // ⚠️ **出错那一格不许装作没事**（2026-12-22 真机事故那一刀）——
        // ⇒ ⇒ zustand 走的是错误分支（`state` 是 undefined）⇒ ⇒ 旧写法
        // ⇒ ⇒ **静默 return** ⇒ ⇒ 地址停在**上一轮的端口**上 ⇒ ⇒
        // ⇒ ⇒ 界面永远停在「正在启动大脑…」⇒ ⇒ 而大脑**其实已经起来了**
        // ⇒ ⇒ **失败长得像成功** ⇒ ⇒ 现在**出声**。
        if (error) {
          console.error('[encephalon-store] 持久化复原失败 ⇒ ⇒ 地址保持原样（不猜）', error);
          return;
        }
        if (!state) return;
        // ⚠️ **复原后按优先级重算一次** —— 旧值可能是**上一轮的端口**
        // ⇒ ⇒ 认出来（不是用户配的）⇒ ⇒ 换成当前该用的那个。
        // ⚠️ **判定在纯函数里**（`./encephalonConnection.ts`）⇒ ⇒ 判据直接钉。
        const effective = resolveRehydratedConnection(state.connection);
        encephalonClient.setBaseUrl(effective.baseUrl);
        encephalonClient.setApiKey(effective.apiKey);
        if (effective.baseUrl !== state.connection.baseUrl) {
          // ⚠️ **用 store 自己的 setState** —— `onRehydrateStorage` 的回调
          // ⇒ ⇒ 拿不到创建时的 `set` ⇒ ⇒ 闭包里那份是 undefined。
          useEncephalonStore.setState((s) => ({
            connection: { ...s.connection, baseUrl: effective.baseUrl },
          }));
        }
      },
    },
  ),
);

export function useEncephalonConnected(): boolean {
  return useEncephalonStore((s) => s.status === 'running');
}
