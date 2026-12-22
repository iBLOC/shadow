/**
 * 大脑连接（地址 ＋ 钥匙）的**复原判定** —— **纯函数**（不碰 store、不碰网络）。
 *
 * ## 为什么单独一个文件
 *
 * ⚠️ **2026-12-22 真机事故那一刀**：地址解析的优先级一旦改，「复原」这一格就得
 *   **跟着重算** —— 而它原本是**塞在 zustand 的 `onRehydrateStorage` 回调里**的
 *   ⇒ ⇒ 回调**拿不到创建时的 `set`** ⇒ ⇒ 只能回头用模块级的 store
 *   ⇒ ⇒ **判据看不见它**（回调什么时候跑、跑在哪个实例上，都不归测试管）
 *   ⇒ ⇒ 「复原后地址对不对」这一格**一直是没人钉的**。
 *
 * ⇒ ⇒ 所以：把两段判定**抽成纯函数** ⇒ ⇒ 判据**直接钉它**
 *   ⇒ ⇒ store 只负责「把结果写回去」⇒ ⇒ 判定与副作用分开。
 *
 * ## 三条判定
 *
 * ① **迁移**（v1/v2 ⇒ v3）：`userConfigured` **重算**，**不许沿用**旧判据
 *    —— 旧判据会把「旧默认族」洗白成「用户自己配的」。
 * ② **构建期地址不是「用户的选择」** —— 它是**构建那一刻烧进去**的
 *    ⇒ ⇒ 迁移时若把它当成用户配置 ⇒ ⇒ 运行时实际口**接管不了**
 *    ⇒ ⇒ 界面永远停在「正在启动大脑…」⇒ ⇒ 而大脑**其实已经起来了**。
 * ③ **复原后的地址**按 `lib/brainEndpoint.ts` 的**唯一口径**重算
 *    ⇒ ⇒ 运行时实际口优先（Tauri 形态）／构建期地址次之。
 */
import {
  isBuildTimeUrl,
  isUserConfiguredUrl,
  resolveBrainBaseUrl,
} from '../lib/brainEndpoint';
import { buildTimeEncephalonUrl } from '../lib/endpointDefaults';

/** 落盘那一份连接（**只认这几个字段**）。 */
export interface PersistedConnection {
  baseUrl?: string;
  apiKey?: string;
  userConfigured?: boolean;
}

/** 复原之后那一份连接。 */
export interface ResolvedConnection {
  baseUrl: string;
  apiKey: string;
  userConfigured: boolean;
}

/**
 * v1 / v2 ⇒ v3 的迁移 —— **纯函数**。
 *
 * ⚠️ **`userConfigured` 一律重算** —— 旧判据只认 `127.0.0.1` 一种拼法
 * ⇒ ⇒ `localhost`／`[::1]` 那种被**洗白**成「用户自己配的」
 * ⇒ ⇒ 运行时实际端口**接管不了** ⇒ ⇒ 界面永远停在「正在启动大脑…」。
 *
 * ⚠️ **构建期地址与旧默认族同族处理** —— 它**不是**用户的选择
 * ⇒ ⇒ 认出来 ⇒ ⇒ 连地址一起清掉 ⇒ ⇒ 运行时实际口才能接管。
 */
export function migrateEncephalonConnection(
  persisted: unknown,
  version: number,
  /** 构建期地址（判据可以显式钉住 ⇒ ⇒ 不必依赖 env 桩的可见性）。 */
  buildTimeUrl?: string,
): ResolvedConnection {
  // ⚠️ **v3 已经是「判据重算过」的形态** ⇒ ⇒ 原样带回（只补齐缺的那几格）。
  if (version >= 3) {
    const p = (persisted ?? {}) as PersistedConnection;
    return {
      baseUrl: p.baseUrl ?? '',
      apiKey: p.apiKey ?? '',
      userConfigured: Boolean(p.userConfigured),
    };
  }
  const old = (persisted ?? {}) as PersistedConnection;
  const baseUrl = old.baseUrl ?? '';
  const userConfigured =
    isUserConfiguredUrl(baseUrl) && !isBuildTimeUrl(baseUrl, buildTimeUrl ?? buildTimeEncephalonUrl());
  return {
    // ⚠️ **不是用户配的 ⇒ ⇒ 连地址一起清掉** —— 那是**上一轮的端口**
    // ⇒ ⇒ ⇒ 留着就是连一个**没人听的旧口**。
    baseUrl: userConfigured ? baseUrl : '',
    apiKey: old.apiKey ?? '',
    userConfigured,
  };
}

/**
 * 复原那一刻的**地址重算** —— **纯函数**。
 *
 * ⚠️ **只读，不写** ⇒ ⇒ 判据直接钉它 ⇒ ⇒ 「复原后到底连哪」这一格不再
 *   藏在 zustand 的回调里。
 */
export function resolveRehydratedConnection(
  connection: PersistedConnection,
  /** 构建期地址（判据可以显式钉住 ⇒ ⇒ 不必依赖 env 桩的可见性）。 */
  buildTimeUrl?: string,
): ResolvedConnection {
  const baseUrl = resolveBrainBaseUrl({
    userUrl: connection.baseUrl,
    userConfigured: connection.userConfigured,
    buildTimeUrl: buildTimeUrl ?? buildTimeEncephalonUrl(),
  });
  return {
    baseUrl,
    apiKey: connection.apiKey ?? '',
    userConfigured: Boolean(connection.userConfigured),
  };
}
