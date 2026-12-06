import { invoke } from '@tauri-apps/api/core';
import {
  createJSONStorage,
  type PersistStorage,
  type StateStorage,
} from 'zustand/middleware';

import type { Conversation } from '../types';

/**
 * **会话历史写盘那一格** —— 历史的**物理引擎** ＋ 写盘那一份的形状。
 * 这一格管三件事：
 *
 * ## ❶ 别把图片字节写进历史
 *
 * ⚠️ 一张 1024×1024 的 base64 **几百 KB** ⇒ ⇒ 历史几轮就吃满任何配额
 * ⇒ ⇒ 写盘**抛错** ⇒ ⇒ 那一轮**根本没存下来**
 * ⇒ ⇒ 重开之后历史里那张图**不在了**（用户看到的现象）。
 *
 * ⇒ ⇒ 字节**只在资料库那一面**，历史里只留**引用**（`artifactId`）
 * ⇒ ⇒ 重开时按引用取回字节重画（`ArtifactImageTile`）。
 *
 * ⚠️ **没归档的那一条不许剥字节** —— 剥了那张图就**彻底没了**
 * （字节不在资料库里、也不在历史里）⇒ ⇒ 只在**有归档**时才换成引用。
 *
 * ## ❷ 写不下要说真话
 *
 * ⚠️ 写盘失败 ⇒ ⇒ **内存里变了、盘上没变** ⇒ ⇒ 不许假装存下来了
 * ⇒ ⇒ 把**原话**记下来给界面说（`persistError`）。
 *
 * ## ❸ 物理引擎按运行形态分家（2026-11-27）
 *
 * ⚠️ **桌面端（Tauri）的历史不该住在 localStorage** —— 那是 **web 形态的
 * 遗留物**：约 5MB 配额、清掉 WebView 数据就没了。桌面端有自己的文件系统：
 *
 * · **Tauri 形态**（`__TAURI_INTERNALS__` 在场）⇒ 历史落
 *   `<config_dir>/shadow/conversation-history.json`
 *   （`conversation_history_read` ＋ `conversation_history_write` 两个自有命令；
 *   写是**原子**的：先 `.tmp` 再 rename —— 写一半崩溃时旧的那份还在）；
 * · **web/dev 形态**（真浏览器、`pnpm dev:web`、演练脚本）⇒ localStorage 照旧
 *   —— 它仍是这三种场合的**真运行面**，不是遗物。
 *
 * ⚠️ **迁移那一格** —— 老用户的历史还住在 localStorage：文件还没有时
 * **读它**（localStorage 当**迁移源**），第一次**成功写盘之后**把它请出去
 * （5MB 配额还给人用）。**写成功之前不许删** —— 删了又没写进去，
 * 那份历史就彻底没了。
 */

/** 写盘失败时的**原话**（null = 这一次写进去了）。 */
let lastError: string | null = null;

type StorageErrorListener = (message: string | null) => void;

const errorListeners = new Set<StorageErrorListener>();

/**
 * **写盘失败的听众** —— zustand persist 的动作里看不见**异步**写盘的错误
 * （Tauri 文件引擎是 async 的 ⇒ 错在 `set` 之后才回来）⇒ ⇒ 引擎把它
 * **推**给订阅者（`conversationStore` 借这一条把 `persistError` 补进状态）。
 */
export function onStorageError(listener: StorageErrorListener): () => void {
  errorListeners.add(listener);
  return () => {
    errorListeners.delete(listener);
  };
}

/** 最近一次写盘失败的原话（null = 没有失败）。 */
export function lastStorageError(): string | null {
  return lastError;
}

/** 记下（或清掉）写盘失败的原话 ＋ 推给所有听众。 */
export function setStorageError(message: string | null): void {
  lastError = message;
  for (const listener of errorListeners) listener(message);
}

/**
 * **写盘的那一份状态** —— 把图片字节换成引用。
 *
 * ⚠️ **只动图片条目**（`result.images[].b64`）⇒ ⇒ 其余形状**一个字不动**
 * （报告、产物引用、归档失败那句都在）。
 */
export function stripImageBytesForStorage(conversations: Conversation[]): Conversation[] {
  if (!Array.isArray(conversations)) return conversations;
  return conversations.map((conv) => {
    if (!conv || !Array.isArray(conv.messages)) return conv;
    let touched = false;
    const messages = conv.messages.map((msg) => {
      const call = msg?.tool_call;
      if (!call || !call.result || typeof call.result !== 'object' || Array.isArray(call.result)) {
        return msg;
      }
      const result = call.result as Record<string, unknown>;
      const images = result.images;
      if (!Array.isArray(images)) return msg;
      const stripped = images.map((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
        const rec = item as Record<string, unknown>;
        const artifactId = rec.artifactId;
        const hasArchive = typeof artifactId === 'string' && artifactId !== '';
        // ⚠️ **没归档 ⇒ 字节留着** —— 剥了那张图就**彻底没了**。
        if (!hasArchive) return item;
        if (typeof rec.b64 !== 'string') return item;
        const next: Record<string, unknown> = { ...rec };
        delete next.b64;
        return next;
      });
      touched = true;
      return {
        ...msg,
        tool_call: {
          ...call,
          result: { ...result, images: stripped },
        },
      };
    });
    return touched ? { ...conv, messages } : conv;
  });
}

/* ============================ 物理引擎 ============================ */

/**
 * **这一刻是不是跑在 Tauri 里**（Tauri v2 往 WebView 里注入的内部通道；
 * 与 `groupStore` 同一个认法）。
 */
export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { __TAURI_INTERNALS__?: unknown };
  return win.__TAURI_INTERNALS__ != null;
}

/**
 * **迁移源还在不在手上** —— getItem 在 localStorage 里见到过旧的那份 ⇒
 * 第一次成功写盘之后把它请出去。
 */
let legacyPending = false;

/**
 * **Tauri 引擎** —— 历史落 `<config_dir>/shadow/conversation-history.json`
 * （命令那一侧见 `src-tauri/src/conversation_history.rs`）。
 */
function tauriStateStorage(): StateStorage {
  return {
    getItem: async (name) => {
      let fromFile: string | null = null;
      try {
        const read = await invoke<string | null>('conversation_history_read');
        fromFile = typeof read === 'string' ? read : null;
      } catch (e) {
        // ⚠️ **「读不到」≠「写不进」** —— 读失败按「这一轮没有历史」起，
        // 原话进控制台；`persistError` 那一格只留给**写盘**失败那一族。
        console.error(
          '[conversation-history] 历史文件读失败（按空历史起）：',
          e instanceof Error ? e.message : String(e),
        );
      }
      if (fromFile !== null) return fromFile;
      // ⚠️ **迁移源** —— 文件还没有 ⇒ 读 localStorage 那份旧的。
      try {
        const legacy = window.localStorage.getItem(name);
        if (legacy !== null) legacyPending = true;
        return legacy;
      } catch {
        return null;
      }
    },
    setItem: async (name, value) => {
      try {
        await invoke('conversation_history_write', { contents: value });
        setStorageError(null);
      } catch (e) {
        // ⚠️ **盘上没变**（旧的那份还在）⇒ ⇒ 记下原话，别假装存下来了。
        setStorageError(e instanceof Error ? e.message : String(e));
        return;
      }
      if (legacyPending) {
        legacyPending = false;
        // ⚠️ **写成功才请出去** —— 5MB 配额还给人用。
        try {
          window.localStorage.removeItem(name);
        } catch {
          /* 请不出去就算了（best-effort） */
        }
      }
    },
    removeItem: async (name) => {
      try {
        await invoke('conversation_history_remove');
      } catch (e) {
        // ⚠️ **删不掉就说删不掉** —— 盘上那份还在 ⇒ ⇒ 界面不能当作已经删掉
        // ⇒ ⇒ 原话进控制台 ＋ 落到 storage error 那一格（与写盘失败同一族）。
        const message = e instanceof Error ? e.message : String(e);
        console.error('[conversation-history] 历史文件删失败：', message);
        setStorageError(message);
      }
      try {
        window.localStorage.removeItem(name);
      } catch {
        /* best-effort */
      }
    },
  };
}

/**
 * **web/dev 引擎** —— localStorage 照旧（真浏览器、`pnpm dev:web`、演练脚本）。
 * 与 zustand 默认那份同形状，但**写不下不抛**（失败族同 ❷）。
 */
function webStateStorage(): StateStorage {
  return {
    getItem: (name) => {
      try {
        return window.localStorage.getItem(name);
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      try {
        window.localStorage.setItem(name, value);
        setStorageError(null);
      } catch (e) {
        // ⚠️ **盘上没变**（旧的那份还在）⇒ ⇒ 记下原话，别假装存下来了。
        setStorageError(e instanceof Error ? e.message : String(e));
      }
    },
    removeItem: (name) => {
      try {
        window.localStorage.removeItem(name);
      } catch {
        /* best-effort */
      }
    },
  };
}

/**
 * **写盘用的存储** —— 形态认引擎：Tauri ⇒ 文件；web/dev ⇒ localStorage。
 */
export function createConversationStorage<S>(): PersistStorage<S> | undefined {
  return createJSONStorage<S>(() => (isTauriRuntime() ? tauriStateStorage() : webStateStorage()));
}