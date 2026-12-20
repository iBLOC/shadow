import { create } from 'zustand';
import {
  encephalonClient,
  shouldRegisterAsrEngine,
  type NeuronAvailableEntry,
  type NeuronCatalogEntry,
  type NeuronPullJob,
  type NeuronRemovalReport,
  type NeuronSupportedEntry,
} from '../lib/encephalonClient';
import type { NeuronCategoryFace } from '../lib/encephalonClient';

/**
 * **本地模型下载面** —— **neuron 驱动**（2026-12-18「客户端只消费 neuron
 * 模型面」那一刀）。
 * ============================================================================
 *
 * ## 它替代了什么
 *
 * 以前这个 store 背后是 `lib/modelDownloadService.ts`：一份**客户端自带的
 * 静态模型表**（`AVAILABLE_MODELS` 五条硬编码）＋ 一个**浏览器下载器**
 * （`fetch` ＋ 流式 reader ＋ IndexedDB 存 Blob）＋ 一个**客户端删除器**
 * （IndexedDB `delete`）⇒ ⇒ 三件事客户端都在自己干 ⇒ ⇒ 「目录」是
 * 客户端抄的、「下载」是客户端下的、「删除」是客户端删的 ⇒ ⇒ 与
 * **大脑里真正在跑的那份**对不上。
 *
 * ⇒ ⇒ 现在这一层只做三件事：**发起**（`POST /v1/models/pull`）、
 * **查进度**（`GET /v1/models/pull`）、**删**（`POST /v1/models/delete`）。
 *
 * ## ⚠️ 三条不许越的线
 *
 * ❶ **客户端不下载** —— 权重落在 neuron 管的模型库里 ⇒ ⇒ 客户端**不许**
 *    自己拉字节、不许自己算 sha256、不许自己判磁盘空间 ⇒ ⇒ 那一格都是
 *    neuron's（`failure_kind` ＋ `space` 回报什么，界面说什么）。
 * ❷ **客户端不排源** —— 候选源由 `GET /v1/models/sources` 给（按优先级
 *    排 ＝ 回退顺序）⇒ ⇒ 用户点哪一源就递哪个 `source`；**不点**就
 *    让 neuron 自己回退（`source` 不给 ⇒ ⇒ 服务端按优先级挑）⇒ ⇒
 *    客户端**不许自己实现回退**。
 * ❸ **客户端不删文件** —— `POST /v1/models/delete` 由 neuron 执行 ⇒ ⇒
 *    客户端**不许**碰盘上的目录 ⇒ ⇒ 也不许有第二套「本地删除」。
 */

interface ModelDownloadStoreState {
  /** **可得面**（neuron 说：此刻真能下载或已经就绪的那些）。 */
  available: NeuronAvailableEntry[];
  /** **支持面**（neuron 说：引擎当前真能跑的那些，含下不了的那族）。 */
  supported: NeuronSupportedEntry[];
  /**
   * **目录面**（neuron 的 `GET /v1/models`）—— 补两列只有它有的：
   * 「这条模型吃什么」的**来源**（引擎自报／出厂清单／兜底）。
   *
   * ⚠️ **读不到不许拖垮别的面** —— 目录面读失败 ⇒ ⇒ 模态来源那一格空着
   * （界面说「不知道」），**但下载面照常能用**。
   */
  catalog: NeuronCatalogEntry[];
  /**
   * **类型/分类面**（neuron 的 `GET /v1/models/categories`）—— 「模型类型」
   * 与「为什么下不了」的**唯一来源**（2026-12-19「两端模型页改走 neuron
   * 类型面」那一刀）。
   *
   * ⚠️ **读不到 ⇒ null**（不是空面）—— 「读不到」与「这台大脑没有类型」
   * 是两件不同的事 ⇒ ⇒ 界面要能说「读不到」，不许画一个空的档位栏。
   */
  categories: NeuronCategoryFace | null;
  /** 类型面读不到的原因（界面说真话）。 */
  categoriesError: string | null;
  /** 下载任务（按 job_id）—— 进度与失败分型都在这里。 */
  jobs: Record<string, NeuronPullJob>;
  /** 读不到面的原因（界面说真话，不画成「没有模型」）。 */
  loadError: string | null;
  isInitialized: boolean;

  init: () => Promise<void>;
  refresh: () => Promise<void>;
  /** **发起下载**（source ＝ 用户点的那一源；空 ＝ 让 neuron 回退）。 */
  startDownload: (
    entry: NeuronAvailableEntry,
    source?: string,
  ) => Promise<void>;
  /** **删除**（neuron 执行；回执三态由界面分型透出）。 */
  removeDownload: (entry: NeuronAvailableEntry) => Promise<NeuronRemovalReport>;
}

/** 轮询表（模块级 —— 只有一份，store 重挂载不重起）。 */
let pollTimer: ReturnType<typeof setInterval> | null = null;

/**
 * ⚠️ **轮询代数** —— 页面卸载那一拍 `stopModelDownloadPolling()` 把它 +1
 *    ⇒ ⇒ 正在飞的 `init()` 回来时若代数已变 ⇒ ⇒ **不许再起表**
 *    ⇒ ⇒ 否则「刚卸载就起表」⇒ ⇒ 那张表没人管（页面已经没了）。
 */
let pollEpoch = 0;

/** 已注册过的 job_id（去重）—— 注册面是**写面** ⇒ ⇒ 不许重复写。 */
const registeredJobs = new Set<string>();

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

/**
 * **起表**（2000 ms 一跳 —— 与 neuron's 契约写的「verifying 期间 2000 ms」
 * 同口径）⇒ ⇒ 全程只有一张表。
 */
function startPolling(
  set: (fn: (s: ModelDownloadStoreState) => Partial<ModelDownloadStoreState>) => void,
  get: () => ModelDownloadStoreState,
) {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    void refreshJobsInto(set, get).catch(() => {
      /* 轮询失败不炸界面 —— 下一拍再试 */
    });
  }, 2000);
}

/**
 * **下载完的 ASR 模型 ⇒ ⇒ 自动注册引擎**。
 *
 * ⚠️ **引擎名不猜** —— 条目自带 `engine_impl`（neuron 自报的真
 * AsrImpl 名）⇒ ⇒ 客户端不许自己拼（拼错了 ⇒ ⇒ 大脑回 500「Invalid ASR
 * engine」⇒ ⇒ 用户下载完了却转写不了）。
 * ⚠️ **失败要带出去** —— 注册失败 ≠ 下载失败，但**不许当没事发生**
 * ⇒ ⇒ 记进 `loadError`（界面说真话）。
 */
async function autoRegisterAsr(
  entry: NeuronAvailableEntry,
): Promise<void> {
  if (!shouldRegisterAsrEngine({
    capabilities: entry.capabilities,
    engine_impl: entry.engine_impl,
  })) {
    return;
  }
  const engine = (entry.engine_impl ?? '').trim();
  if (!engine) return;
  await encephalonClient.neuron.registerModel({
    capability: 'asr',
    modelId: entry.model_id,
    engine,
    ...(entry.path ? { pathOrRepo: entry.path } : {}),
  });
}

async function refreshJobsInto(
  set: (fn: (s: ModelDownloadStoreState) => Partial<ModelDownloadStoreState>) => void,
  get: () => ModelDownloadStoreState,
) {
  const list = await encephalonClient.neuron.pullJobs();
  const next: Record<string, NeuronPullJob> = {};
  for (const job of list) next[job.job_id] = job;
  set(() => ({ jobs: next }));

  // ⚠️ **下载成功 ⇒ ⇒ 自动注册那枚引擎**（「添加自持模型」这条出口自己
  //    把注册接上 —— 用户不用知道「注册」这一手）。
  // ⚠️ **只挑「这一拍刚跑完且成功」的任务** —— 失败／取消不注册（盘上
  //    没有的模型不该有引擎）⇒ ⇒ 按 job_id 去重（写面不许重复写）。
  for (const job of list) {
    if (job.status !== 'completed') continue;
    if (registeredJobs.has(job.job_id)) continue;
    registeredJobs.add(job.job_id);
    const entry = (get().available ?? []).find(
      (e) =>
        e.engine === job.engine &&
        (e.download?.reference ?? '') === job.reference,
    );
    if (!entry) continue;
    try {
      await autoRegisterAsr(entry);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn(`[neuron] ASR 引擎注册失败 (${entry.id}): ${msg}`);
      set(() => ({ loadError: msg }));
    }
  }

  // ⚠️ **有在跑的才轮询** —— 没有在跑的时候停表（不空转）。
  // ⚠️ **「校验中」也算在跑** —— 漏掉它 ⇒ ⇒ 校验期间停表 ⇒ ⇒
  //    「完成」那一拍永远采不到 ⇒ ⇒ ASR 自动注册也跑不到。
  const anyActive = Object.values(next).some(
    (j) =>
      j.status === 'pending' ||
      j.status === 'in_progress' ||
      j.status === 'verifying',
  );
  if (!anyActive) {
    stopPolling();
    // ⚠️ **任务停了 ⇒ 可得面刷新**（盘上那一列会翻绿）。
    void get().refresh();
  }
}

export const useModelDownloadStore = create<ModelDownloadStoreState>((set, get) => ({
  available: [],
  supported: [],
  catalog: [],
  categories: null,
  categoriesError: null,
  jobs: {},
  loadError: null,
  isInitialized: false,

  init: async () => {
    // ⚠️ **代数快照** —— 页面卸载会 +1 ⇒ ⇒ 回来时对不上 ⇒ ⇒ 不许起表。
    const epoch = pollEpoch;
    // ⚠️ **不再短路**（2026-12-18 拆三页那一刀顺手修）—— 「本地模型」是
    //    **资产管理**：装了什么／能下什么／占多少盘**每时每刻都在变**
    //    （下完、删完、别处改的）⇒ ⇒ 每次进页都要重拉那张面
    //    ⇒ ⇒ 以前那个「只初始化一次」的闩 ⇒ ⇒ 第二次进页看的是**陈旧**
    //    那一屏 ⇒ ⇒ 失败长得像成功。
    // ⚠️ **先把面装上**（可得面）—— 任务表里「刚跑完」那条要靠它找条目
    //    ⇒ ⇒ 面还没读就拉任务表 ⇒ ⇒ 那条会被记成「已处理」⇒ ⇒
    //    ASR 自动注册永远跑不到（下载完了却转写不了）。
    await get().refresh();
    // ⚠️ **先拉任务表** —— 切页／重启后正在下的那行不许整行消失。
    // ⚠️ **拉不到不许炸这一页** —— 「读不到」说真话（loadError）⇒ ⇒
    //    但**不许**让整个页面炸掉。
    try {
      await refreshJobsInto(set, get);
    } catch (e) {
      set({ loadError: e instanceof Error ? e.message : String(e) });
    }
    // ⚠️ **顺序是硬的** —— `refreshJobsInto` 在「没有在跑」时会自己
    //    `stopPolling()` ⇒ ⇒ 必须**先拉表、后起表** ⇒ ⇒ 反过来刚起就被停。
    // ⚠️ **代数对不上 ⇒ ⇒ 页面已经卸载了** ⇒ ⇒ 不许再起表。
    if (pollEpoch !== epoch) return;
    const anyActive = Object.values(get().jobs).some(
      (j) =>
        j.status === 'pending' ||
        j.status === 'in_progress' ||
        j.status === 'verifying',
    );
    if (anyActive) startPolling(set, get);
    set({ isInitialized: true });
  },

  refresh: async () => {
    try {
      // ⚠️ **两面一起读** —— 可得面（下载用）＋ 支持面（为什么下不了）。
      // ⚠️ **支持面读不到不许拖垮可得面** —— 老大脑没有这一面（404）⇒ ⇒
      //    「下不了的那族」不露，**但下载面照常能用** ⇒ ⇒ 失败长得像
      //    「没有模型」比「整个下载页打不开」更糟。
      // ⚠️ **类型面单独读** —— 读失败**不许**拖垮别的面（老大脑没有这一面
      //    ⇒ 404 ⇒ ⇒ 那一格说「读不到」，但下载面照常能用）⇒ ⇒ 失败长得
      //    像「这台大脑没有类型」比「整个下载页打不开」更糟。
      const categoriesPromise = encephalonClient.neuron.categories().then(
        (face) => ({ face, error: null as string | null }),
        (e) => ({
          face: null,
          error: e instanceof Error ? e.message : String(e),
        }),
      );
      const [available, supported, catalog, categoriesResult] = await Promise.all([
        encephalonClient.neuron.available(),
        encephalonClient.neuron
          .supported()
          .catch(() => [] as NeuronSupportedEntry[]),
        // ⚠️ **目录面** —— 只为「输入模态的来源」那一列 ⇒ ⇒ 读不到就空着
        //    （不许因此拖垮可得面 ⇒ ⇒ 失败长得像「没有模型」比「打不开」更糟）。
        encephalonClient.neuron
          .catalog()
          .catch(() => [] as NeuronCatalogEntry[]),
        categoriesPromise,
      ]);
      set({
        available,
        supported,
        catalog,
        categories: categoriesResult.face,
        categoriesError: categoriesResult.error,
        loadError: null,
      });
    } catch (e) {
      set({ loadError: e instanceof Error ? e.message : String(e) });
    }
  },

  startDownload: async (entry, source) => {
    const reference = entry.download?.reference ?? '';
    if (!reference) {
      throw new Error('neuron 得得面里这一条没有下载地址（download.reference 为空）');
    }
    await encephalonClient.neuron.pull({
      reference,
      engine: entry.engine,
      id: entry.model_id,
      ...(source ? { source } : {}),
    });
    // ⚠️ **任务表立刻刷一遍** —— 用户点完就要看见「在跑」。
    await refreshJobsInto(set, get);
    startPolling(set, get);
  },

  removeDownload: async (entry) => {
    // ⚠️ **删除走 neuron's 删除面** —— 客户端不碰盘上的文件。
    const report = await encephalonClient.neuron.deleteModel({
      id: entry.model_id,
      engine: entry.engine,
    });
    await get().refresh();
    return report;
  },
}));

/**
 * **页面卸载时停表**（不空转）。
 *
 * ⚠️ **代数 +1** —— 正在飞的 `init()` 回来时若代数已变 ⇒ ⇒ 不许再起表
 *    ⇒ ⇒ 「刚卸载就起表」那一格被堵死。
 */
export function stopModelDownloadPolling() {
  pollEpoch += 1;
  stopPolling();
}
