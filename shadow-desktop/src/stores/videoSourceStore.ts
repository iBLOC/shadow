import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke } from '@tauri-apps/api/core';
import { encephalonClient, type EncephalonVideoSourcesSnapshot, type VideoSource } from '../lib/encephalonClient';
// ⚠️ Map 字段的持久化往返 —— JSON.stringify(Map) ＝「{}」⇒ ⇒ 重启后那个字段
//   变成普通对象 ⇒ ⇒ .values() 抛 TypeError（真机 2026-12-20 的那份崩溃）。
import { mapToEntries, toMap } from './persistMap';

export type { VideoSource } from '../lib/encephalonClient';

export interface RawDevice {
  deviceId: string;
  label: string;
  serial?: string;
  /** 原生档位摘要（面积最大的三档，"宽×高"串；`camera_formats` 给的真数据）。 */
  formatsSummary?: string;
}

export type SyncState = 'idle' | 'pushing' | 'stale';

interface VideoSourceState {
  catalog: Map<string /* deviceId */, VideoSource>;
  activeId: string | null;
  available: Map<string /* deviceId */, RawDevice>;
  sync: SyncState;
  lastSyncAt?: number;
  /** ⚠️ 最近一次**推送失败**的原因（原文）⇒ ⇒ 「读不到/写不进」的现场证据。 */
  syncError?: string;
  /** ⚠️ 最近一次**本机枚举失败**的原因（原文；非 Windows 平台会报
   *  CAMERA_UNSUPPORTED_PLATFORM）⇒ 「识别不了」要说真话，不许吞成「没有设备」。 */
  localError?: string;

  refreshFromEncephalon: () => Promise<void>;
  /** 本机设备枚举（Rust 原生，`enumerate_uvc`）⇒ 填 `available`。 */
  enumerateLocal: () => Promise<void>;
  addFromAvailable: (deviceId: string) => Promise<void>;
  setActive: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/**
 * 把本地目录**推**给大脑。
 *
 * ⚠️ **失败不许被吞** —— 以前这里是 `.catch(() => {})` ⇒ ⇒ PUT 失败（401 / 422 / 网络）
 * ⇒ ⇒ 界面**照样**说「已同步」（`VideoSourcesCard` 的徽章看的就是 `sync === 'idle'`）
 * ⇒ ⇒ **失败长得像成功**（界面与大脑说的不是一回事）⇒ ⇒ 现在把 Promise **交回去**
 * ⇒ ⇒ 由调用方按成败把 `sync` 置成 `'stale'` ⇒ ⇒ 徽章变「未同步」。
 */
async function pushToEncephalon(
  catalog: Map<string, VideoSource>,
  activeId: string | null,
): Promise<void> {
  const sources = Array.from(catalog.values());
  const snapshot: EncephalonVideoSourcesSnapshot = {
    sources,
    activeId,
    // ⚠️ **字段名必须和服务端的 DTO 对齐（camelCase）** —— 服务端的
    // `DeviceBlock` 早已改名（`encephalon_version` ⇒ DTO 改成 camelCase
    // 之后就是 `encephalonVersion`）⇒ ⇒ 以前这里发的是 `cortexVersion`
    // ⇒ ⇒ 服务端反序列化**整个 `device` 块失败** ⇒ ⇒ 整个 PUT bodies 被拒
    // （422）⇒ ⇒ 而**当时**下面的 `.catch(() => {})` 把错误吞了 ⇒ ⇒ **失败长得像成功**
    // （界面说「已与大脑同步」，其实一条都没写进去）⇒ ⇒ **那个吞异常的写法已经删掉**：
    // ⇒ ⇒ 现在 PUT 失败会把 `sync` 置成 `'stale'` ⇒ ⇒ 徽章如实说「未同步」。
    device: { platform: 'web', hostname: location?.hostname ?? 'browser', encephalonVersion: 'unknown' },
  };
  // ⚠️ **UI 仍然乐观**（本地目录先变），但**成败必须回到 store** ⇒ ⇒
  // ⇒ 不许在这里吞错误（吞掉＝界面说「已同步」而大脑一条都没收到）。
  await encephalonClient.putVideoSources(snapshot, '*');
}

/**
 * 推给大脑，并把**成败**写回 `sync`。
 *
 * ⚠️ **失败 ⇒ ⇒ `sync = 'stale'`**（本地有、大脑没有）⇒ ⇒ `VideoSourcesCard`
 * 的徽章从「已同步」变成「未同步」⇒ ⇒ **界面不再说谎**；成功 ⇒ ⇒ `'idle'` ＋ 时间戳。
 */
function pushAndReport(
  set: (partial: Partial<VideoSourceState>) => void,
  catalog: Map<string, VideoSource>,
  activeId: string | null,
): void {
  pushToEncephalon(catalog, activeId).then(
    () => set({ sync: 'idle', lastSyncAt: Date.now(), syncError: undefined }),
    (e: unknown) =>
      set({
        sync: 'stale',
        syncError: e instanceof Error ? e.message : String(e),
      }),
  );
}

export const useVideoSourceStore = create<VideoSourceState>()(
  persist(
    (set, get) => ({
      catalog: new Map(),
      activeId: null,
      available: new Map(),
      sync: 'idle',

      refreshFromEncephalon: async () => {
        set({ sync: 'pushing' });
        try {
          const snapshot = await encephalonClient.listVideoSources();
          const newCatalog = new Map<string, VideoSource>();
          for (const s of snapshot.sources) {
            newCatalog.set(s.deviceId, { ...s });
          }
          set({
            catalog: newCatalog,
            activeId: snapshot.activeId ?? null,
            sync: 'idle',
            lastSyncAt: Date.now(),
          });
        } catch {
          set({ sync: 'stale' });
        }
      },

      /** 本机设备枚举 —— `available` 段终于有生产者（2026-12-20 相机刀）。
       *  ⚠️ 失败**写进 `localError`**（说真话），不许把失败吞成「没有设备」。
       *  ⚠️ 档位摘要逐台补拉（`camera_formats`）——单台失败只降级那一台的
       *     摘要，不影响整表；**先齐后置**（一次 set，不让界面看半成品）。 */
      enumerateLocal: async () => {
        try {
          const devs = await invoke<
            { deviceId: string; label: string; serial?: string | null; platformPath?: string | null }[]
          >('enumerate_uvc');
          const next = new Map<string, RawDevice>();
          for (const d of devs ?? []) {
            next.set(d.deviceId, {
              deviceId: d.deviceId,
              label: d.label,
              serial: d.serial ?? undefined,
            });
          }
          // 档位摘要（逐台；单台失败只降级那一台的摘要）
          for (const [id, dev] of next) {
            try {
              const fmts = await invoke<{ width: number; height: number; subtype: string }[]>(
                'camera_formats',
                { deviceId: id },
              );
              const top = (fmts ?? [])
                .slice()
                .sort((a, b) => b.width * b.height - a.width * a.height)
                .slice(0, 3)
                .map((f) => `${f.width}×${f.height}`)
                .join(' · ');
              next.set(id, { ...dev, formatsSummary: top || undefined });
            } catch {
              // 该台摘要缺失 ≠ 整表失败（说真话的那格留给 localError，只管真错）
            }
          }
          set({ available: next, localError: undefined });
        } catch (e) {
          set({
            available: new Map(),
            localError: e instanceof Error ? e.message : String(e),
          });
        }
      },

      addFromAvailable: async (deviceId: string) => {
        const dev = get().available.get(deviceId);
        if (!dev) return;
        const id = `vsrc_${Date.now().toString(36)}`;
        const now = new Date().toISOString();
        const newSource: VideoSource = {
          id,
          deviceId,
          label: dev.label,
          kind: 'uvc',
          serial: dev.serial,
          transport: 'browser',
          capabilities: {},
          active: false,
          createdAt: now,
          updatedAt: now,
        };
        const nextCatalog = new Map(get().catalog);
        nextCatalog.set(deviceId, newSource);
        const activeId = get().activeId ?? id;
        if (!get().activeId) {
          newSource.active = true;
        }
        set({ catalog: nextCatalog, activeId });
        pushAndReport(set, nextCatalog, activeId);
      },

      setActive: async (id: string) => {
        const nextCatalog = new Map(get().catalog);
        for (const [, src] of nextCatalog) {
          src.active = src.id === id;
          src.updatedAt = new Date().toISOString();
        }
        set({ catalog: nextCatalog, activeId: id });
        pushAndReport(set, nextCatalog, id);
      },

      remove: async (id: string) => {
        const nextCatalog = new Map(get().catalog);
        const toRemove = Array.from(nextCatalog.values()).find((s) => s.id === id);
        if (toRemove) nextCatalog.delete(toRemove.deviceId);
        const activeId = get().activeId === id ? null : get().activeId;
        set({ catalog: nextCatalog, activeId });
        pushAndReport(set, nextCatalog, activeId);
      },
    }),
    {
      name: 'shadow.videoSources.v1',
      storage: {
        getItem: (key) => {
          const raw = localStorage.getItem(key);
          if (!raw) return null;
          let parsed: (Record<string, unknown> & { state?: Record<string, unknown> }) | null = null;
          try {
            parsed = JSON.parse(raw);
          } catch {
            // ⚠️ 坏载荷不许把整个应用带崩 —— 读不出来就当没有（下次写回覆盖它）。
            return null;
          }
          const persisted = (parsed?.state ?? {}) as Record<string, unknown>;
          return {
            ...(parsed ?? {}),
            state: {
              ...persisted,
              // ⚠️⚠️ Map 字段必须逐个归一 —— JSON.stringify(Map) ＝「{}」
              //   ⇒ ⇒ 不归一的话，重启后 state.available 是**普通对象**
              //   ⇒ ⇒ state.available.values() 抛
              //   「TypeError: t.available.values is not a function」
              //   ⇒ ⇒ 真机 2026-12-20：已装包（2026-12-19 15:52 那一版）崩在
              //   设置页「视频」分区；localStorage 那份载荷逐字是
              //   「{"catalog":[],"activeId":null,"available":{},…}」。
              //   ⇒ ⇒ 旧载荷也要能读 ⇒ ⇒ toMap 容忍 {}／entries／Map。
              catalog: toMap<VideoSource>(persisted.catalog),
              available: toMap<RawDevice>(persisted.available),
            },
          };
        },
        setItem: (key, value) => {
          const persisted = (value?.state ?? {}) as Partial<VideoSourceState>;
          const toStore = {
            ...value,
            state: {
              // ⚠️ 只落盘「跨重启还成立」的那几项 ——
              //   ⚠️⚠️ **这里不许 ...persisted（整状态展开）** ——
              //     那样会把 available 这个 **Map** 也塞进载荷
              //     ⇒ ⇒ JSON.stringify(Map) ＝ {} ⇒ ⇒ 毒载荷复活。
              //   · catalog：要落盘 ⇒ ⇒ 但必须摊成 entries（直接
              //     JSON.stringify(Map) 会变成 {} ⇒ ⇒ 读回来是空表）；
              //   · available：**不**落盘 —— 它是本机枚举的现场
              //     （哪几台相机此刻插着）⇒ ⇒ 落盘就是一句谎（拔了还写着在）
              //     ⇒ ⇒ 与 previewStore 的 inlinePreviews 同一形状。
              catalog: mapToEntries<VideoSource>(persisted.catalog),
              activeId: persisted.activeId ?? null,
              sync: persisted.sync ?? 'idle',
              lastSyncAt: persisted.lastSyncAt,
              syncError: persisted.syncError,
            },
          };
          localStorage.setItem(key, JSON.stringify(toStore));
        },
        removeItem: (key) => localStorage.removeItem(key),
      },
    },
  ),
);
