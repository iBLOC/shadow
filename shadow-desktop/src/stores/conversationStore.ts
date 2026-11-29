import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Conversation, Message } from '../types';
import {
  createConversationStorage,
  lastStorageError,
  onStorageError,
  stripImageBytesForStorage,
} from '../lib/conversationStorage';

interface ConversationState {
  conversations: Conversation[];
  activeConversationId: string | null;
  /**
   * **写盘失败**（本地存储写不下）⇒ ⇒ 内存里变了、**盘上没变**。
   *
   * ⚠️ 这一格**不持久化**（它是「现在这一格」的实话，不是历史）。
   */
  persistError: string | null;
  addConversation: (conversation: Conversation) => void;
  removeConversation: (id: string) => void;
  updateConversation: (id: string, updates: Partial<Conversation>) => void;
  setActiveConversation: (id: string | null) => void;
  addMessage: (conversationId: string, message: Message) => void;
  updateMessage: (conversationId: string, messageId: string, updates: Partial<Message>) => void;
  setSessionId: (conversationId: string, sessionId: string) => void;
  clearConversations: () => void;
}

/**
 * **上一次报给界面的那个错** —— 免得每次动作都多写一次盘。
 */
let reportedError: string | null = null;

/**
 * **把「写不进去」这件事说出来**（去重：同一个错只报一次）。
 *
 * ⚠️ Tauri 文件引擎的写盘是**异步**的 ⇒ ⇒ 错在 `set` 之后才回来，
 * `commit` 里那句看不见它 ⇒ ⇒ 走引擎的失败回调（文件尾上的订阅）。
 */
function reportStorageError(err: string | null): void {
  if (err === reportedError) return;
  reportedError = err;
  useConversationStore.setState({ persistError: err });
}

/**
 * **写一次 ＋ 把「写不进去」这件事说出来**。
 *
 * ⚠️ 写盘发生在 zustand persist 内部（`set` 之后）⇒ ⇒ 错只能**写完之后**
 * 才看得见 ⇒ ⇒ 这里写完再补一句状态。
 *
 * ⚠️ **不抛** —— 抛出去会一路冒到那一轮 ⇒ ⇒ 用户看到的是「模型失败了」
 * （其实是**存盘失败**）⇒ ⇒ 失败长得像成功那一族。
 */
function commit(
  set: (patch: Partial<ConversationState>) => void,
  patch: Partial<ConversationState>,
): void {
  set(patch);
  // 同步路径（web 引擎）：错误在这一次动作里就已落地 ⇒ 这里补一句状态。
  reportStorageError(lastStorageError());
}

export const useConversationStore = create<ConversationState>()(
  persist(
    (set, get) => ({
      conversations: [],
      activeConversationId: null,
      persistError: null,
      addConversation: (conversation) =>
        commit(set, {
          conversations: [...get().conversations, conversation],
          activeConversationId: conversation.id,
        }),
      removeConversation: (id) =>
        commit(set, {
          conversations: get().conversations.filter((c) => c.id !== id),
          activeConversationId:
            get().activeConversationId === id ? null : get().activeConversationId,
        }),
      updateConversation: (id, updates) =>
        commit(set, {
          conversations: get().conversations.map((c) =>
            c.id === id ? { ...c, ...updates, updatedAt: new Date() } : c
          ),
        }),
      setActiveConversation: (id) => commit(set, { activeConversationId: id }),
      addMessage: (conversationId, message) =>
        commit(set, {
          conversations: get().conversations.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  messages: [...c.messages, message],
                  updatedAt: new Date(),
                }
              : c
          ),
        }),
      updateMessage: (conversationId, messageId, updates) =>
        commit(set, {
          conversations: get().conversations.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === messageId ? { ...m, ...updates } : m
                  ),
                  updatedAt: new Date(),
                }
              : c
          ),
        }),
      setSessionId: (conversationId, sessionId) =>
        commit(set, {
          conversations: get().conversations.map((c) =>
            c.id === conversationId
              ? { ...c, sessionId, updatedAt: new Date() }
              : c
          ),
        }),
      clearConversations: () =>
        commit(set, { conversations: [], activeConversationId: null }),
    }),
    {
      name: 'prefrontal-conversation-storage',
      // ⚠️ **写盘时把图片字节换成引用**（2026-11-27）——
      // localStorage 约 5MB ⇒ ⇒ 一张 base64 几百 KB ⇒ ⇒ 写不下就抛
      // ⇒ ⇒ 那一轮**根本没存下来** ⇒ ⇒ 重开之后历史里那张图**不在了**
      // ⇒ ⇒ 字节**只在资料库那一面**，历史里只留 `artifactId`。
      storage: createConversationStorage<ConversationState>(),
      partialize: (state) => ({
        ...state,
        conversations: stripImageBytesForStorage(state.conversations),
        // ⚠️ 「写不进去」是**现在这一格**的实话 ⇒ ⇒ 不进历史。
        persistError: null,
      }),
    }
  )
);

// ⚠️ **异步路径**（Tauri 文件引擎）—— 写盘错误在动作之后才回来，
// 引擎把它推过来（同一条 persistError 通道，不另开一格）。
onStorageError(reportStorageError);
