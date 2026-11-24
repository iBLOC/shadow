import { useState, useRef, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { composeSystemPrompt, telencephalonClient } from '../lib/telencephalonClient';
import { AguiClient } from '../lib/agui/client';
import { runAguiTurn } from '../lib/agui/conversationTurn';
import { ToolOutcomeGate } from '../lib/agui/toolOutcomeGate';
import { buildAguiUserParts, toAguiTools, toToolOutcome } from '../lib/agui/bridge';
import { parseLobeToolResult } from '../lib/agui/lobeToolResult';
import { deleteConversationEverywhere, setConversationArchived } from '../lib/conversationLifecycle';
import { computeTokenStats } from '../lib/tokenStats';
import {
  buildChatConversationDebugJson,
  buildChatMessageDebugJson,
} from '../lib/chatDebugJson';
import {
  intentSignatureOf,
  lastUnsettledToolCall,
  trajectoryStep,
  type ToolTrajectoryStep,
} from '../lib/toolTrajectory';
import { useConversationStore } from '../stores/conversationStore';
import { useThemeStore } from '../stores/themeStore';
import { isChatBackgroundDataUrl } from '../lib/chatBackground';
import { usePromptStore } from '../stores/promptStore';
import { useChatDisplayStore } from '../stores/chatDisplayStore';
import { Button, EmptyState } from '../components/ui';
import { VoiceButton } from '../components/ui/voice-button';
import { LongConversationBar } from '../components/chat/LongConversationBar';
import { createVideoFrameSampler, type VideoFrameSampler } from '../lib/videoFrameSampler';
import { ChartCard } from '../components/chatbi';
import { VisualQaClarificationChip } from '../components/chat/VisualQaClarificationChip';
import { ConversationModeSwitcher } from '../components/chat/ConversationModeSwitcher';
import { FeishuPublishedCard } from '../components/chat/FeishuPublishedCard';
import { AudioEventChip } from '../components/chat/AudioEventChip';
import { MessageSpeakButton } from '../components/chat/MessageSpeakButton';
import { ToolCallMessageCard } from '../components/chat/ToolCallMessageCard';
import { A2uiOpsSurface } from '../components/chat/A2uiToolSurface';
import { BrainFaceBanner } from '../components/chat/BrainFaceBanner';
import { ComputerUsePendingModal } from '../components/computerUse/ComputerUsePendingModal';
import { RecordingPanel } from '../components/recording/RecordingPanel';
import { isChatBiPayload } from '../lib/chatbi/guards';
import type { ChatBiPayload } from '../lib/chatbi/guards';
import {
  desktopClientTools,
  parseToolArgs,
} from '../lib/clientTools';
import type {
  A2uiSurfaceMessage,
  Conversation,
  ConversationKind,
  Message,
  RecordingMode,
  ToolCallMessage,
} from '../types';
import {
  Send,
  Plus,
  Trash2,
  Archive,
  ArchiveRestore,
  Bot,
  User,
  Search,
  MessageSquare,
  Sparkles,
  Mic,
  Video,
  FileJson,
  Paperclip,
  Phone,
  X,
} from 'lucide-react';
import { cn } from '../lib/utils';

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

interface StagedImage {
  id: string;
  dataUrl: string;
  file: File;
}

/** 一次等用户点头 / 补输入的客户端工具调用。 */
interface PendingClientTool {
  /** 端脑侧的会话 id（回传结果要用）。 */
  telencephalonConversationId: string;
  /** 本地会话 id（卡片在 store 里的位置）。 */
  localConversationId: string;
  call: ToolCallMessage;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function ConversationPage() {
  const { t } = useTranslation();
  const {
    conversations,
    activeConversationId,
    addConversation,
    updateConversation,
    setActiveConversation,
    addMessage,
    updateMessage,
    setSessionId,
  } = useConversationStore();

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  // 本轮工具轨迹（「历史工具记录喂思维定式」）—— ref 不触发渲染，
  // 轮末 finally 里一次性喂给端脑。
  const turnToolTrajectory = useRef<ToolTrajectoryStep[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  // ⚠️ 归档箱开关：默认**只列没归档的**（与端脑那侧默认列表同一口径）。
  const [showArchived, setShowArchived] = useState(false);
  // ⚠️ 动作失败时的**原话**（不说真话 = 界面骗人）。
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  // 调试 JSON：右键消息弹出的菜单（屏幕坐标 + 是第几条消息）。
  // 右键是桌面端「长按」的等价手势 —— 触屏上的长按在这里没有可靠的事件源。
  const [debugMenu, setDebugMenu] = useState<{
    x: number;
    y: number;
    index: number;
  } | null>(null);
  // 复制结果提示：**失败也要说**（静默失败＝「复制成功」的假象）。
  const [debugNotice, setDebugNotice] = useState<{
    kind: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [stagedImages, setStagedImages] = useState<StagedImage[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const createMenuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // ⚠️ **长对话模式** —— 它**不是**另一个模式，是**同一个对话的另一种输入面**
  // ⇒ ⇒ 消息流**一个字不动** ⇒ ⇒ agent 点名的那些面（图片／图表／a2ui）继续
  // 长在被点名的那句话下面 ⇒ ⇒ ⇒ 用户逐字：「其实就是换一种交互模式」。
  //
  // ⚠️ **深链 /voice ⇒ ⇒ 直接进长对话态** —— 与移动端**同一句口径**
  // （移动端 2026-11-16 就把独立语音页删了，/voice 只表示「进对话页的语音
  // 输入态」）⇒ ⇒ 桌面端这一刀**同构** ⇒ ⇒ 语音**能力**没删，删的是那个
  // **另起一间的旧页面**（那一页挂的是**端脑没有的** WebRTC 路由 ⇒ ⇒ 死的）。
  const location = useLocation();
  const navigate = useNavigate();
  const [longConversation, setLongConversation] = useState(
    () => location.pathname === '/voice',
  );
  // ⚠️ **视频对话**开着吗（桌面端＝摄像头**采帧成图片附件**）。
  const [videoOn, setVideoOn] = useState(false);
  const videoSamplerRef = useRef<VideoFrameSampler | null>(null);
  // R-11 — computer-use preview-before-commit state. Modal lifecycle is
  // decoupled from message stream so a Cancel clears without re-rendering.
  // The setter is set from the assistant SSE handler at line ~176 and the
  // pending value feeds the page-level modal at line ~520.
  const [pendingCuAction, setPendingCuAction] = useState<import('../components/computerUse/ComputerUsePendingModal').ComputerUseAction | null>(null);
  // 聊天背景图 —— 非法/超限值一律按「没有背景图」处理，不渲染不报错。
  const chatBackground = useThemeStore((s) =>
    isChatBackgroundDataUrl(s.appearance.chatBackground)
      ? s.appearance.chatBackground
      : null,
  );
  // Settings → UI "Token 统计" toggle — when on, each assistant reply gets
  // a live token-count / speed line under its bubble.
  const showTokenStats = useChatDisplayStore((s) => s.showTokenStats);
  // System prompt configured on the prompt settings page. It is sent with
  // every new server-side conversation and applied to the embedded-neuron
  // conversation history, so the persona actually reaches the model.
  const systemPrompt = usePromptStore((s) => s.systemPrompt);

  const activeConversation = conversations.find(c => c.id === activeConversationId);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages]);

  // ⚠️ **Feishu 发布卡片的监听** —— ⚠️⚠️ 它原来住在**陪伴模式面板**里
  // （CompanionModePanel）⇒ ⇒ 那一块本刀被拆（WebRTC 那条死腿）⇒ ⇒ **监听器
  // 差点跟着一起没** ⇒ ⇒ ⇒ 通形：**删一块 UI ⇒ ⇒ 先看它身上有没有别的功能
  // 寄居** ⇒ ⇒ ⇒ 有 ⇒ ⇒ **搬家**，不许跟着删。
  useEffect(() => {
    function onFeishuPublished(ev: Event) {
      const detail = (ev as CustomEvent<{
        taskId: string;
        url: string;
        title?: string;
      }>).detail;
      if (!detail || !detail.taskId || !detail.url) return;
      if (!activeConversationId) return;
      const title = detail.title?.trim() || detail.taskId;
      addMessage(activeConversationId, {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: t('feishuPublished.messageContent', { title }),
        timestamp: new Date(),
        feishu_published: {
          taskId: detail.taskId,
          title,
          url: detail.url,
        },
      });
    }
    window.addEventListener('shadow:feishu-published', onFeishuPublished);
    return () => {
      window.removeEventListener('shadow:feishu-published', onFeishuPublished);
    };
  }, [activeConversationId, addMessage, t]);

  // + 三选一弹层：点击外部 / Esc 关闭。
  useEffect(() => {
    if (!showCreateMenu) return;
    const onClick = (e: MouseEvent) => {
      if (
        createMenuRef.current &&
        e.target instanceof Node &&
        !createMenuRef.current.contains(e.target)
      ) {
        setShowCreateMenu(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCreateMenu(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [showCreateMenu]);

  // 调试 JSON 菜单：Esc / 滚动关闭（滚动后菜单坐标就失效了，留着会
  // 悬在别的内容上 ⇒ ⇒ 看起来像「点这条复制了旁边那条」）。
  // 点菜单外由渲染里的全屏背板负责。
  useEffect(() => {
    if (!debugMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDebugMenu(null);
    };
    const onScroll = () => setDebugMenu(null);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [debugMenu]);

  // 复制结果提示 2 秒后自动消失（新提示到来时重新计时）。
  useEffect(() => {
    if (!debugNotice) return;
    const timer = window.setTimeout(() => setDebugNotice(null), 2000);
    return () => window.clearTimeout(timer);
  }, [debugNotice]);

  const copyDebugJson = useCallback(
    async (text: string) => {
      setDebugMenu(null);
      try {
        await navigator.clipboard.writeText(text);
        setDebugNotice({
          kind: 'ok',
          text: t('conversation.debugJson.copied'),
        });
      } catch (e) {
        // 失败不许被吞 —— 静默失败会让用户以为剪贴板里已经有 JSON 了。
        setDebugNotice({
          kind: 'error',
          text: t('conversation.debugJson.copyFailed', {
            error: e instanceof Error ? e.message : String(e),
          }),
        });
      }
    },
    [t],
  );

  // 启动时从后端拉 recording 会话，补齐 store 中尚未存在的项。
  // 这是 /recording 页面被吸收进来的关键：历史录音会话要继续出现在统一收件箱里。
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await invoke<
          Array<{
            id: string;
            mode: RecordingMode;
            started_at: string;
            ended_at: string | null;
            wallclock_start_ms: number;
          }>
        >('recording_list');
        const knownIds = new Set(conversations.map((c) => c.id));
        for (const s of list) {
          if (cancelled) break;
          if (knownIds.has(s.id)) continue;
          const kind: ConversationKind = s.mode === 'audio' ? 'audio' : 'video';
          addConversation({
            id: s.id,
            kind,
            title:
              kind === 'audio'
                ? t('conversation.audioSessionFallback', { defaultValue: '语音会话' })
                : t('conversation.videoSessionFallback', { defaultValue: '视频会话' }),
            messages: [],
            createdAt: new Date(s.started_at),
            updatedAt: new Date(s.started_at),
            recordingStartedAt: s.started_at,
            recordingEndedAt: s.ended_at,
            recordingWallclockStartMs: s.wallclock_start_ms,
          });
        }
      } catch {
        // 后端未就绪 — 忽略，统一收件箱可后续手动 + 出来。
      }
    })();
    return () => {
      cancelled = true;
    };
    // 仅启动一次；后续流式事件由 RecordingPanel 内部轮询处理。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleNewConversation = () => {
    const conversation: Conversation = {
      id: crypto.randomUUID(),
      kind: 'text',
      title: t('conversation.newChat'),
      messages: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    addConversation(conversation);
  };

  /** + 三选一弹层中语音/视频的回调。直接调 `recording_start` 写入后端，
   *  把返回的 bookkeeping 落到 conversation store；AI 不参与（record-only）。 */
  const handleCreateRecording = async (mode: RecordingMode) => {
    setShowCreateMenu(false);
    try {
      const s = await invoke<{
        id: string;
        mode: RecordingMode;
        started_at: string;
        ended_at: string | null;
        wallclock_start_ms: number;
      }>('recording_start', { mode });
      const conversation: Conversation = {
        id: s.id,
        kind: mode === 'audio' ? 'audio' : 'video',
        title:
          mode === 'audio'
            ? t('conversation.newAudioTitle', { defaultValue: '语音会话' })
            : t('conversation.newVideoTitle', { defaultValue: '视频会话' }),
        messages: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        recordingStartedAt: s.started_at,
        recordingEndedAt: s.ended_at,
        recordingWallclockStartMs: s.wallclock_start_ms,
      };
      addConversation(conversation);
    } catch (e) {
      console.error('recording_start failed', e);
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    for (const file of Array.from(files)) {
      if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) continue;
      if (file.size > MAX_IMAGE_SIZE) continue;
      const dataUrl = await fileToDataUrl(file);
      setStagedImages(prev => [...prev, { id: crypto.randomUUID(), dataUrl, file }]);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemoveImage = (id: string) => {
    setStagedImages(prev => prev.filter(img => img.id !== id));
  };

  // ⚠️ **拍照**（长对话那一面的附件入口之一）⇒ ⇒ 抓一帧 ⇒ ⇒ 变成图片附件
  // ⇒ ⇒ 与「相册」**同一份**暂存结构 ⇒ ⇒ 端脑收到的是**真的画面**。
  const capturePhoto = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
      stream.getTracks().forEach((track) => track.stop());
      const dataUrl = canvas.toDataURL('image/png');
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], 'camera.png', { type: 'image/png' });
      setStagedImages(prev => [...prev, { id: crypto.randomUUID(), dataUrl, file }]);
    } catch (e) {
      // ⚠️ **失败要说真话**（不许静悄悄变成「点了没反应」）。
      setLifecycleError(e instanceof Error ? e.message : String(e));
    }
  };

  // ⚠️ **视频对话**（桌面端）⇒ ⇒ 摄像头**定期采帧** ⇒ ⇒ 每帧变成一张图片
  // 附件 ⇒ ⇒ 随这一轮一起送上去 ⇒ ⇒ ⇒ **端脑零改动**（它收到的是图片）。
  const toggleVideo = async () => {
    if (videoSamplerRef.current?.running) {
      videoSamplerRef.current.stop();
      videoSamplerRef.current = null;
      setVideoOn(false);
      return;
    }
    const sampler = createVideoFrameSampler({
      onError: (message) => setLifecycleError(message),
    });
    try {
      await sampler.start((dataUrl) => {
        void (async () => {
          try {
            const blob = await (await fetch(dataUrl)).blob();
            const file = new File([blob], 'video-frame.png', { type: 'image/png' });
            // ⚠️ **只留最近几张** ⇒ ⇒ 不然附件会塞爆。
            setStagedImages((prev) => [
              ...prev.slice(-3),
              { id: crypto.randomUUID(), dataUrl, file },
            ]);
          } catch (e) {
            setLifecycleError(e instanceof Error ? e.message : String(e));
          }
        })();
      });
      videoSamplerRef.current = sampler;
      setVideoOn(true);
    } catch {
      // ⚠️ 失败**已经**由 onError 说出去了（这里不再重复一遍）。
    }
  };

  /** **退出长对话** ⇒ ⇒ 换回打字输入框 ⇒ ⇒ 对话内容**留在原处**。 */
  const exitLongConversation = () => {
    setLongConversation(false);
    // ⚠️ **深链进来的那一次**（路径是 /voice）⇒ ⇒ 退出时要把路径也带回去
    // ⇒ ⇒ 否则地址栏还停在 /voice ⇒ ⇒ **刷新又回到长对话态** ⇒ ⇒ 用户退不掉。
    if (location.pathname === '/voice') {
      navigate('/conversation', { replace: true });
    }
    if (videoSamplerRef.current?.running) {
      videoSamplerRef.current.stop();
      videoSamplerRef.current = null;
      setVideoOn(false);
    }
  };

  // ---- 客户端工具（端脑让这台设备干的活）--------------------------------
  //
  // 端脑**带**调用 id（`tool_call_id`）时直接用端脑那个；
  // 端脑没带（老端脑）时自己合成一个兜底 —— 用**单调递增**的
  // 序号而不是随机串：同一段对话里序号唯一就够，而且卡片顺序稳定
  // （随机串会让卡片看起来乱跳）。
  const toolCallSeq = useRef(0);
  const pendingToolCalls = useRef(new Map<string, PendingClientTool>());
  // AG-UI 那一路：工具结果**随下一次请求带回去** ⇒ ⇒ 端脑**不等**设备
  // ⇒ ⇒ 设备这边必须一定交出去 ⇒ ⇒ 结算闸守着这件事。
  const aguiToolGate = useRef(new ToolOutcomeGate());

  /** 改工具卡片上的字段 —— 从 store 里读当前值再打补丁，
   *  免得两次更新（比如「执行中」再「成功」）互相覆盖。 */
  const patchToolCall = (
    localConversationId: string,
    messageId: string,
    patch: Partial<ToolCallMessage>,
  ) => {
    const conv = useConversationStore
      .getState()
      .conversations.find(c => c.id === localConversationId);
    const current = conv?.messages.find(m => m.id === messageId)?.tool_call;
    if (!current) return;
    updateMessage(localConversationId, messageId, {
      tool_call: { ...current, ...patch },
    });
  };

  /** 把工具执行结果**结算**给端脑（AG-UI 那一路）。
   *
   *  ⚠️ AG-UI 的工具结果**不**走 `/tool-results` 旁路 ⇒ ⇒ 端脑**不等**设备
   *  ⇒ ⇒ 结果随**下一次请求**带回去 ⇒ ⇒ 这里只是把结局交还 driver。
   *  ⚠️ 结算**不许抛**：工具在本地已经做完了，用户看到的结果是真的
   *  ⇒ ⇒ 失败也要交（交一条带 error 的失败结果）⇒ ⇒ 模型不会干等。
   */
  const settleToolOutcome = (
    pending: PendingClientTool,
    ok: boolean,
    result: unknown,
    errorText?: string,
  ) => {
    const outcome = toToolOutcome(ok, ok ? result : undefined, errorText);
    // ⚠️ **只第一次有效**（用户点了两次「批准」？）⇒ ⇒ 不许再喂模型一次。
    aguiToolGate.current.settle(pending.call.id, outcome);
  };
  /** 执行一个客户端工具，然后把结果回传端脑。 */
  const runClientToolCall = async (
    pending: PendingClientTool,
    input?: Record<string, unknown>,
  ) => {
    const { call } = pending;
    const tool = desktopClientTools.lookup(call.name);
    if (!tool) {
      patchToolCall(pending.localConversationId, call.id, {
        status: 'failed',
        errorText: `unsupported tool: ${call.name}`,
      });
      // 历史工具记录：这台设备不会的活也记一条失败轨迹。
      turnToolTrajectory.current.push(trajectoryStep(call.name, false));
      settleToolOutcome(pending, false, undefined, 'unsupported tool');
      return;
    }

    patchToolCall(pending.localConversationId, call.id, { status: 'running' });
    const startedAt = Date.now();
    let result: unknown;
    let errorText: string | undefined;
    let ok = true;
    try {
      result = await tool.execute(call.args, { input });
    } catch (err) {
      ok = false;
      errorText = err instanceof Error ? err.message : String(err);
    }
    patchToolCall(pending.localConversationId, call.id, {
      status: ok ? 'succeeded' : 'failed',
      result,
      errorText,
      latencyMs: Date.now() - startedAt,
    });
    // ⚠️ **历史工具记录**：执行完成即入本轮轨迹（成功失败都记 ——
    // learner 蒸馏成功的成 flow 草稿；意图检索靠它避开失败路径）。
    turnToolTrajectory.current.push(trajectoryStep(call.name, ok));
    // ⚠️ **回给端脑的只有 `report` 那一句** —— 组件树是**给界面**的，
    // 原样喂回模型 ⇒ 模型上下文被一堆 JSON 淹了。
    // AG-UI：结果随**下一次请求**带回去 ⇒ ⇒ 这里只结算，不走旁路。
    settleToolOutcome(pending, ok, result, errorText);
  };

  /** 轮末把工具轨迹喂给「思维定式」（fire-and-forget：失败只记日志，
   *  绝不影响对话本身 —— 数据面永远不能挡住对话面）。 */
  const flushToolTrajectory = (userInput: string) => {
    if (turnToolTrajectory.current.length === 0) return;
    const steps = turnToolTrajectory.current;
    turnToolTrajectory.current = [];
    telencephalonClient
      .ingestTrace({
        source: 'agent:shadow-desktop',
        trajectory: steps,
        userInput,
        intentSignature: intentSignatureOf(userInput),
      })
      .catch((err: unknown) => {
        console.warn('ingestTrace failed:', err);
      });
  };

  const handleSendMessage = async (overrideText?: string) => {
    // ⚠️ **长对话那一路**把转写出来的文字**直接**送进来 ⇒ ⇒ 而这个函数也会
    // 被 onClick 调用 ⇒ ⇒ onClick 递进来的是**事件对象** ⇒ ⇒ 只认字符串。
    const text = typeof overrideText === 'string' ? overrideText : input;
    if ((!text.trim() && stagedImages.length === 0) || !activeConversationId) return;
    // 本轮的用户输入 —— 意图签名的原料（setInput('') 之前先抓住）。
    const promptText = text;
    // ⚠️ 图片要在清空前**抓住**（setStagedImages([]) 之后就没了）
    // ⇒ ⇒ AG-UI 那一路把它们**内联**进这一轮的内容。
    const stagedImagesSnapshot = stagedImages;

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content: promptText,
      timestamp: new Date(),
    };

    addMessage(activeConversationId, userMessage);
    setInput('');
    setStagedImages([]);
    setIsLoading(true);

    try {
      const conversation = conversations.find(c => c.id === activeConversationId);
      let conversationId = conversation?.sessionId;
      let lastError: Error | null = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          if (!conversationId || attempt > 0) {
            const newConv = await telencephalonClient.createConversation({
              // 人设随会话创建送进端脑（`composeSystemPrompt` 把
              // `/no_think` 基线和人设拼在一起）。端脑把它记进会话记录，
              // 链路上每个叶区都拿得到 —— 直连 neuron 的老路已经没有了。
              system: composeSystemPrompt(systemPrompt),
            });
            conversationId = newConv.id;
            setSessionId(activeConversationId, conversationId);
          }

          let accumulated = '';
          let chatbiPayload: ChatBiPayload | undefined;
          // Local engines stream slowly (seconds per token on CPU) —
          // render the reply incrementally instead of only after the
          // stream ends, which looked like a hung app.
          let streamingId: string | null = null;
          // Token-stats window opens at the first streamed delta so the
          // speed measures generation, not connection setup.
          let firstDeltaAt: number | null = null;
          const liveStats = () =>
            showTokenStats
              ? computeTokenStats(accumulated, firstDeltaAt ?? Date.now())
              : undefined;
          // ⚠️ **AG-UI 那一路**：协议形状用官方的，依赖不引官方的
          // ⇒ ⇒ 这一轮走 `runAguiTurn`（运输层无关）⇒ ⇒ 页面只管界面。
          // ⚠️ `conversationId` 是 `let` ⇒ ⇒ 收窄**活不进闭包**
          // ⇒ ⇒ 先抓成 const（否则回调里又变回 `string | undefined`）。
          const convId = conversationId;
          const aguiClient = new AguiClient({
            // ⚠️ 端脑可能换端口 ⇒ ⇒ **每次发请求前读一次**（不缓存）。
            baseUrl: telencephalonClient.getBaseUrl(),
            readHeaders: () => telencephalonClient.readHeaders(),
          });
          const turn = await runAguiTurn(
            aguiClient,
            {
              conversationId: convId,
              // ⚠️ 图片**内联**（端脑不去拉远程 URL）⇒ ⇒ 客户端必须带字节。
              content: buildAguiUserParts(promptText, stagedImagesSnapshot),
              // **这台设备能跑的工具**告诉模型 —— 端脑透传给 LLM，
              // 模型才知道 `set_theme` 要吃一个 `color`。
              tools: toAguiTools(desktopClientTools),
            },
            {
              onTextDelta: (delta, acc) => {
                accumulated = acc;
                if (firstDeltaAt === null) firstDeltaAt = Date.now();
                if (!streamingId) {
                  streamingId = crypto.randomUUID();
                  addMessage(activeConversationId, {
                    id: streamingId,
                    role: 'assistant',
                    content: delta,
                    timestamp: new Date(),
                    token_stats: liveStats(),
                  });
                } else {
                  updateMessage(activeConversationId, streamingId, {
                    content: acc,
                    token_stats: liveStats(),
                  });
                }
              },
              onToolCall: async (call) => {
                // 端脑让**这台设备**干活（换主题之类）。
                //
                // ⚠️ AG-UI 那一路：**结果随下一次请求带回去** ⇒ ⇒ 端脑**不等**
                // 设备 ⇒ ⇒ 这里必须**一定**交出结局（成功/失败都交）。
                const tool = desktopClientTools.lookup(call.toolCallName);
                const callId =
                  call.toolCallId ||
                  `client-tool-${toolCallSeq.current++}-${call.toolCallName}`;
                const callMessage: ToolCallMessage = {
                  id: callId,
                  name: call.toolCallName,
                  description: tool?.description,
                  args: parseToolArgs(call.args),
                  status: 'pending',
                  // ⚠️ AG-UI 没有 `/tool-results` 旁路 ⇒ ⇒ 结果是**随下一轮**
                  // 带回去的 ⇒ ⇒ 卡片不能写「已回传端脑」。
                  delivery: 'inline',
                };
                addMessage(activeConversationId, {
                  id: callId,
                  role: 'assistant',
                  content: '',
                  timestamp: new Date(),
                  tool_call: callMessage,
                });
                const pending: PendingClientTool = {
                  telencephalonConversationId: convId,
                  localConversationId: activeConversationId,
                  call: callMessage,
                };
                pendingToolCalls.current.set(callId, pending);
                const settled = aguiToolGate.current.open(callId);
                if (!tool) {
                  // 端脑点了一个这台设备不会的活。**明确失败并交回** ——
                  // 闷着不吭声的话，模型会一直等一个永远不来的结果。
                  patchToolCall(activeConversationId, callId, {
                    status: 'failed',
                    errorText: `unsupported tool: ${call.toolCallName}`,
                  });
                  turnToolTrajectory.current.push(trajectoryStep(call.toolCallName, false));
                  settleToolOutcome(
                    pending,
                    false,
                    undefined,
                    `unsupported tool: ${call.toolCallName}`,
                  );
                } else if (tool.requiresApproval) {
                  patchToolCall(activeConversationId, callId, {
                    status: 'awaiting-approval',
                  });
                } else if (tool.collectsInput) {
                  patchToolCall(activeConversationId, callId, {
                    status: 'awaiting-input',
                  });
                } else {
                  void runClientToolCall(pending);
                }
                return settled;
              },
              onToolFailed: (call, error) => {
                const pending = pendingToolCalls.current.get(call.toolCallId);
                if (!pending) return;
                patchToolCall(pending.localConversationId, pending.call.id, {
                  status: 'failed',
                  errorText: error,
                });
              },
              // ⚠️ **叶区自己跑的工具结果**：以前这里是**空的** ⇒ ⇒ 用户在屏幕上
              //    **看不到**「模型点了 web_fetch」⇒ ⇒ 「取到了」与「背出来了」
              //    在眼前**长得一模一样**（失败长得像成功）。
              // ⇒ ⇒ 现在落成**一张卡**（与设备工具**同一条**渲染路径）。
              onToolResult: (name, result) => {
                const parsed = parseLobeToolResult(result);
                const callId = `lobe-tool-${toolCallSeq.current++}-${name}`;
                const callMessage: ToolCallMessage = {
                  id: callId,
                  name: name || 'tool',
                  args: {},
                  status: parsed.ok ? 'succeeded' : 'failed',
                  ...(parsed.ok ? { result: parsed.output } : { errorText: parsed.error }),
                  // ⚠️ 结果**已经**在这一轮被模型用掉了 ⇒ ⇒ **不是**「随下一轮带回去」。
                  delivery: 'local',
                };
                addMessage(activeConversationId, {
                  id: callId,
                  role: 'assistant',
                  content: '',
                  timestamp: new Date(),
                  tool_call: callMessage,
                });
              },
              // ⚠️ **AG-UI 承载的那块面**（官方 `ACTIVITY_SNAPSHOT`）⇒ ⇒
              // 它落在**这一轮的话**下面 ⇒ ⇒ 不是另开一块面板。
              onA2uiSurface: (ops, messageId) => {
                const surface: A2uiSurfaceMessage = { messageId, messages: ops };
                if (!streamingId) {
                  // ⚠️ 这一轮**只有面、没有话** ⇒ ⇒ 也要落一条消息
                  // ⇒ ⇒ 否则面无处安放 ⇒ ⇒ 用户什么都看不到。
                  streamingId = crypto.randomUUID();
                  addMessage(activeConversationId, {
                    id: streamingId,
                    role: 'assistant',
                    content: '',
                    timestamp: new Date(),
                    a2ui_surface: surface,
                  });
                } else {
                  updateMessage(activeConversationId, streamingId, {
                    a2ui_surface: surface,
                  });
                }
              },
            },
          );
          accumulated = turn.text;
          if (turn.firstDeltaAt !== null) firstDeltaAt = turn.firstDeltaAt;
          if (accumulated.trim().startsWith('{')) {
            try {
              const parsed = JSON.parse(accumulated);
              if (isChatBiPayload(parsed)) {
                chatbiPayload = parsed;
              }
            } catch {
              // not JSON — keep as plain text
            }
          }

          const finalContent = chatbiPayload
            ? t('conversation.chatbi.chartTitle', {
                sql: chatbiPayload.sql_executed,
                ms: chatbiPayload.took_ms,
              })
            : accumulated || t('conversation.noResponse');
          // Final token-stats snapshot now that the stream has closed.
          const finalStats = (() => {
            if (!showTokenStats) return undefined;
            // For ChatBI payloads the "reply" is the chart title, not the
            // streamed text — only compute stats when we have a real
            // stream window.
            if (chatbiPayload || firstDeltaAt === null) return undefined;
            return computeTokenStats(accumulated, firstDeltaAt);
          })();
          if (streamingId) {
            // The streaming bubble already exists — finalize it.
            updateMessage(activeConversationId, streamingId, {
              content: finalContent,
              chatbi: chatbiPayload,
              token_stats: finalStats ?? liveStats(),
            });
          } else {
            addMessage(activeConversationId, {
              id: crypto.randomUUID(),
              role: 'assistant',
              content: finalContent,
              timestamp: new Date(),
              chatbi: chatbiPayload,
              token_stats: finalStats,
            });
          }
          return;
        } catch (error) {
          lastError = error instanceof Error ? error : new Error(String(error));
          const errorStr = String(error).toLowerCase();
          const isSessionError =
            errorStr.includes('session') ||
            errorStr.includes('not found') ||
            errorStr.includes('invalid') ||
            errorStr.includes('expired') ||
            errorStr.includes('conversation');

          if (isSessionError && attempt === 0) {
            setSessionId(activeConversationId, '');
            conversationId = undefined;
            continue;
          }
          break;
        }
      }

      const errorMessage: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: t('conversation.error', { error: lastError?.message || 'Unknown error' }),
        timestamp: new Date(),
      };
      addMessage(activeConversationId, errorMessage);
    } finally {
      setIsLoading(false);
      // 出错的轮也算「轮末」⇒ 轨迹照喂（带 ok:false 的失败步骤）。
      flushToolTrajectory(promptText);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  /** 归档 / 取消归档 —— 端脑先动，本地后动（详见 lib/conversationLifecycle.ts）。 */
  const handleArchive = async (conv: Conversation, archived: boolean) => {
    setLifecycleError(null);
    const outcome = await setConversationArchived(conv.id, archived);
    if (!outcome.ok) {
      setLifecycleError(outcome.error || t('conversation.archiveFailed'));
    }
  };

  /** 删除 —— 不可逆 ⇒ ⇒ 先跟用户确认。 */
  const handleDelete = async (conv: Conversation) => {
    if (!window.confirm(t('conversation.deleteConfirm'))) return;
    setLifecycleError(null);
    const outcome = await deleteConversationEverywhere(conv.id);
    if (!outcome.ok) {
      setLifecycleError(outcome.error || t('conversation.deleteFailed'));
    }
  };

  // ⚠️ 归档箱：默认**只列没归档的** ⇒ ⇒ 与端脑那侧的默认列表同一口径
  // （两端都把「归档过的」藏起来，用户得显式去翻归档箱才看得到）。
  const filteredConversations = conversations.filter(
    (c) =>
      (showArchived ? !!c.archived : !c.archived) &&
      c.title.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  return (
    <div className="flex h-[calc(100vh-3rem)] overflow-hidden rounded-lg border border-border bg-card">
      {/* Sidebar */}
      <aside className="flex w-[280px] flex-shrink-0 flex-col border-r border-border bg-card">
        <div className="flex items-center justify-between border-b border-border p-4">
          <div className="flex items-center gap-1">
            <h3 className="text-sm font-semibold text-foreground">
              {showArchived ? t('conversation.archiveBox') : t('conversation.title')}
            </h3>
            <Button
              variant="ghost"
              size="sm"
              icon={showArchived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
              onClick={() => setShowArchived((v) => !v)}
              aria-label={t('conversation.archiveBox')}
              data-testid="conversation-archive-box-toggle"
            />
          </div>
          <div className="relative" ref={createMenuRef}>
            <Button
              variant="ghost"
              size="sm"
              icon={<Plus size={18} />}
              onClick={() => setShowCreateMenu((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={showCreateMenu}
              data-testid="conversation-new-button"
            />
            {showCreateMenu && (
              <div
                role="menu"
                className="absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-md border border-border bg-card shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                  onClick={() => {
                    setShowCreateMenu(false);
                    handleNewConversation();
                  }}
                  data-testid="conversation-new-text"
                >
                  <MessageSquare size={14} className="text-muted-foreground" />
                  <span className="flex-1">{t('conversation.newTextChat')}</span>
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {t('conversation.newDefaultBadge', { defaultValue: '默认' })}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                  onClick={() => void handleCreateRecording('audio')}
                  data-testid="conversation-new-audio"
                >
                  <Mic size={14} className="text-muted-foreground" />
                  <span className="flex-1">{t('conversation.newAudioChat')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                  onClick={() => void handleCreateRecording('video')}
                  data-testid="conversation-new-video"
                >
                  <Video size={14} className="text-muted-foreground" />
                  <span className="flex-1">{t('conversation.newVideoChat')}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="relative p-3">
          <Search size={16} className="absolute left-6 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('conversation.searchPlaceholder')}
            className="w-full rounded-md border border-border bg-muted py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none"
          />
        </div>

        {lifecycleError ? (
          <div
            className="mx-2 mb-1 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            data-testid="conversation-lifecycle-error"
          >
            {lifecycleError}
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto p-2">
          {filteredConversations.length === 0 ? (
            <EmptyState
              icon={<MessageSquare size={24} />}
              title={
                showArchived
                  ? t('conversation.archiveBoxEmpty')
                  : t('conversation.noConversations')
              }
              size="sm"
            />
          ) : (
            filteredConversations.map((conv) => {
              // ⚠️ **运行状态从这里来** —— 正在跑的那条会话（isLoading
              // 属于本组件，侧栏与主区同组件）在列表条目上显示
              // 「运行中 · 工具」徽章；其他会话不受影响（客户端只知道
              // 本机的运行状态，别的设备照旧）。
              const runningBadge =
                activeConversationId === conv.id && isLoading
                  ? (() => {
                      const tool = lastUnsettledToolCall(conv.messages);
                      return tool
                        ? t('conversation.runningTool', { tool: tool.name })
                        : t('conversation.running');
                    })()
                  : null;
              const kind = conv.kind ?? 'text';
              const meta =
                kind === 'audio'
                  ? t('conversation.audioMeta')
                  : kind === 'video'
                    ? t('conversation.videoMeta')
                    : `${conv.messages.length} ${t('conversation.messages')}`;
              return (
                <div
                  key={conv.id}
                  className={cn(
                    'group flex cursor-pointer items-center gap-3 rounded-md p-3 transition-colors hover:bg-muted',
                    activeConversationId === conv.id && 'bg-foreground/10'
                  )}
                  onClick={() => setActiveConversation(conv.id)}
                  data-testid={`conversation-item-${kind}`}
                >
                  {kind === 'audio' ? (
                    <Mic size={16} className="flex-shrink-0 text-muted-foreground" />
                  ) : kind === 'video' ? (
                    <Video size={16} className="flex-shrink-0 text-muted-foreground" />
                  ) : (
                    <MessageSquare size={16} className="flex-shrink-0 text-muted-foreground" />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium text-foreground">
                      {conv.title}
                      {conv.archived ? (
                        <span className="ml-2 text-[10px] uppercase tracking-wide text-muted-foreground">
                          {t('conversation.archivedBadge')}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-xs text-muted-foreground">{meta}</span>
                    {runningBadge ? (
                      <span
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-primary"
                        data-testid="conversation-running-badge"
                      >
                        <span className="relative flex h-1.5 w-1.5">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
                          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
                        </span>
                        {runningBadge}
                      </span>
                    ) : null}
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="opacity-0 group-hover:opacity-100"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleArchive(conv, !conv.archived);
                    }}
                    aria-label={conv.archived ? t('conversation.unarchive') : t('conversation.archive')}
                    data-testid={'conversation-archive-' + conv.id}
                  >
                    {conv.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="opacity-0 group-hover:opacity-100"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(conv);
                    }}
                    aria-label={t('common.delete')}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main */}
      <main className="relative flex flex-1 flex-col overflow-hidden">
        {/* 聊天背景图：铺在内容底下，罩一层半透明底色保证文字可读。
            未设置时保持原 bg-background 底色（主题跟随）。 */}
        {chatBackground && (
          <div
            aria-hidden
            data-testid="chat-background-image"
            className="pointer-events-none absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${chatBackground})` }}
          />
        )}
        {chatBackground && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-background/70 backdrop-blur-sm"
          />
        )}
        <div className="relative flex min-h-0 flex-1 flex-col">
        <ConversationModeSwitcher />
        {/* Says it out loud when this app's own endbrain face is not the
            one answering on 60080 — see src/lib/brainFace.ts. */}
        <BrainFaceBanner />
        {activeConversation ? (
          activeConversation.kind === 'audio' || activeConversation.kind === 'video' ? (
            <RecordingPanel
              session={activeConversation}
              onSessionChange={(id, updates) => updateConversation(id, updates)}
            />
          ) : (
          <>
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
              {activeConversation.messages.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
                  <div className="flex h-20 w-20 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
                    <Sparkles size={48} />
                  </div>
                  <h2 className="text-xl font-semibold text-foreground">{t('conversation.welcome')}</h2>
                  <p className="max-w-md text-sm text-muted-foreground">{t('conversation.welcomeDesc')}</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setInput(t('conversation.helpWithTask'))}>
                      {t('conversation.helpWithTask')}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setInput(t('conversation.whatCanYouDo'))}>
                      {t('conversation.whatCanYouDo')}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setInput(t('conversation.showMyAgents'))}>
                      {t('conversation.showMyAgents')}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {activeConversation.messages.map((msg, messageIndex) => (
                    <div
                      key={msg.id}
                      onContextMenu={(e) => {
                        // 右键 = 桌面端的「长按」。preventDefault 是必须的：
                        // 否则 WebView2 会盖一层系统菜单，把我们的入口挡住。
                        e.preventDefault();
                        setDebugMenu({
                          x: e.clientX,
                          y: e.clientY,
                          index: messageIndex,
                        });
                      }}
                      className={cn(
                        'flex max-w-[80%] gap-3',
                        msg.role === 'user' && 'self-end flex-row-reverse'
                      )}
                    >
                      <div className={cn(
                        'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-white',
                        msg.role === 'user' ? 'bg-primary' : 'bg-muted-foreground'
                      )}>
                        {msg.role === 'user' ? <User size={20} /> : <Bot size={20} />}
                      </div>
                      <div className="flex flex-col gap-1">
                        {msg.tool_call ? (
                          <ToolCallMessageCard
                            call={msg.tool_call}
                            fields={
                              desktopClientTools.lookup(msg.tool_call.name)
                                ?.fields
                            }
                            onApprove={() => {
                              const pending = pendingToolCalls.current.get(
                                msg.tool_call!.id,
                              );
                              if (!pending) return;
                              pendingToolCalls.current.delete(msg.tool_call!.id);
                              void runClientToolCall(pending);
                            }}
                            onDeny={() => {
                              const pending = pendingToolCalls.current.get(
                                msg.tool_call!.id,
                              );
                              if (!pending) return;
                              pendingToolCalls.current.delete(msg.tool_call!.id);
                              patchToolCall(
                                pending.localConversationId,
                                msg.tool_call!.id,
                                {
                                  status: 'failed',
                                  errorText: 'denied by user',
                                },
                              );
                              // ⚠️ 用户拒了 ⇒ ⇒ **必须**交一条失败结果回去
                              // ⇒ ⇒ 模型才知道这条路走不通（不许干等）。
                              settleToolOutcome(
                                pending,
                                false,
                                undefined,
                                'denied by user',
                              );
                            }}
                            onSubmitInput={(input) => {
                              const pending = pendingToolCalls.current.get(
                                msg.tool_call!.id,
                              );
                              if (!pending) return;
                              pendingToolCalls.current.delete(msg.tool_call!.id);
                              void runClientToolCall(pending, input);
                            }}
                          />
                        ) : msg.chatbi ? (
                          <ChartCard
                            vizType={msg.chatbi.viz_type}
                            columns={msg.chatbi.columns}
                            rows={msg.chatbi.rows}
                            title={msg.content}
                            className="max-w-full"
                          />
                        ) : msg.audio_event ? (
                          <AudioEventChip
                            classId={msg.audio_event.classId}
                            confidence={msg.audio_event.confidence}
                            source={msg.audio_event.source}
                            timestamp={msg.audio_event.timestamp}
                          />
                        ) : msg.visual_qa_clarification ? (
                          <VisualQaClarificationChip
                            clarification={msg.visual_qa_clarification}
                            onPick={(c) => {
                              if (!activeConversationId) return;
                              addMessage(activeConversationId, {
                                id: crypto.randomUUID(),
                                role: 'user',
                                content: t('conversation.visualQa.picked', {
                                  label: c.deviceLabel,
                                }),
                                timestamp: new Date(),
                              });
                              setInput(`${c.sourceId} ${c.deviceLabel}`);
                              setTimeout(() => {
                                void handleSendMessage();
                              }, 0);
                            }}
                          />
                        ) : msg.feishu_published ? (
                          <FeishuPublishedCard data={msg.feishu_published} />
                        ) : msg.content.trim() !== '' || !msg.a2ui_surface ? (
                          <div className={cn(
                            'whitespace-pre-wrap break-words rounded-lg px-4 py-3 text-sm leading-relaxed',
                            msg.role === 'user' ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-foreground'
                          )}>
                            {msg.content}
                          </div>
                        ) : null}
                        {msg.a2ui_surface ? (
                          // ⚠️ **面画在这条消息下面** —— 不是顶部面板、不是另开一页。
                          <A2uiOpsSurface messages={msg.a2ui_surface.messages} />
                        ) : null}
                        <div className={cn(
                          'flex items-center gap-2 px-2 text-xs text-muted-foreground',
                          msg.role === 'user' && 'flex-row-reverse text-right'
                        )}>
                          <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          {showTokenStats && msg.token_stats && msg.role === 'assistant' && (
                            <span
                              className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] tabular-nums"
                              data-testid="token-stats"
                              title={t('conversation.tokenStats.tooltip', {
                                tokens: msg.token_stats.tokens,
                                seconds: (msg.token_stats.durationMs / 1000).toFixed(2),
                              })}
                            >
                              {t('conversation.tokenStats.summary', {
                                tokens: msg.token_stats.tokens,
                                speed: msg.token_stats.tokensPerSecond.toFixed(1),
                              })}
                            </span>
                          )}
                          {/* 朗读 —— TTS 兜底策略的最前端落点：有模型走大脑，
                              没模型系统默认语音接上（见 MessageSpeakButton / lib/tts）。 */}
                          {msg.role === 'assistant' && msg.content.trim() !== '' && (
                            <MessageSpeakButton text={msg.content} />
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  {isLoading && (
                    <div className="flex max-w-[80%] gap-3">
                      <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-muted-foreground text-white">
                        <Bot size={20} />
                      </div>
                      <div className="flex flex-col gap-1">
                        <div className="rounded-lg border border-border bg-card px-4 py-3">
                          <div className="flex items-center gap-1">
                            <span className="h-2 w-2 animate-pulse rounded-full bg-muted-foreground" />
                            <span className="h-2 w-2 animate-pulse rounded-full bg-muted-foreground [animation-delay:0.2s]" />
                            <span className="h-2 w-2 animate-pulse rounded-full bg-muted-foreground [animation-delay:0.4s]" />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
              <div ref={messagesEndRef} />
            </div>




            <div className="border-t border-border bg-card p-4">
              {stagedImages.length > 0 && (
                <div className="mb-2 flex gap-2 overflow-x-auto px-4 py-2">
                  {stagedImages.map(img => (
                    <div key={img.id} className="relative h-12 w-12 flex-shrink-0 overflow-hidden rounded">
                      <img src={img.dataUrl} alt="preview" className="h-full w-full object-cover" />
                      <Button
                        size="icon"
                        variant="ghost"
                        className="absolute right-0.5 top-0.5 h-[18px] w-[18px] min-w-0 rounded-full bg-black/60 p-0 text-white hover:bg-black/80"
                        onClick={() => handleRemoveImage(img.id)}
                        aria-label={t('common.delete')}
                      >
                        <X size={14} />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              {/* ⚠️ 隐藏的文件选择器**留在外面** —— 长对话态里那枚「图片」钮
              * 也要用它 ⇒ ⇒ 放进条件渲染里 ⇒ ⇒ 那一格就失联了。 */}
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_IMAGE_TYPES.join(',')}
                onChange={handleImageSelect}
                className="hidden"
                multiple
              />
              {longConversation ? (
                <LongConversationBar
                  onTranscribed={(text) => handleSendMessage(text)}
                  onError={(error) => setLifecycleError(error)}
                  onPickImage={() => fileInputRef.current?.click()}
                  onCapturePhoto={() => {
                    void capturePhoto();
                  }}
                  onToggleVideo={() => {
                    void toggleVideo();
                  }}
                  videoOn={videoOn}
                  onExit={exitLongConversation}
                  disabled={isLoading}
                />
              ) : (
              <div className="flex items-end gap-3">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Paperclip size={18} />}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading}
                />
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyPress}
                  placeholder={t('conversation.placeholder')}
                  rows={1}
                  className="min-h-[44px] max-h-[120px] flex-1 resize-none rounded-lg border border-border bg-muted px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none"
                />
                <VoiceButton
                  onTranscription={(text) => setInput(prev => prev ? `${prev} ${text}` : text)}
                  onError={(error) => console.error('Voice error:', error)}
                  disabled={isLoading}
                />
                <Button
                  variant="primary"
                  icon={<Send size={18} />}
                  onClick={() => {
                    void handleSendMessage();
                  }}
                  disabled={(!input.trim() && stagedImages.length === 0) || isLoading}
                />
                {/* ⚠️ **长对话的唯一入口** —— 一枚电话图标（与移动端同一族）。 */}
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Phone size={18} />}
                  onClick={() => setLongConversation(true)}
                  disabled={isLoading}
                  title={t('longConversation.tapToTalk')}
                />
              </div>
              )}
              <p className="mt-2 text-center text-xs text-muted-foreground">
                {t('conversation.pressEnter')}, {t('conversation.shiftEnterForNewLine')}
              </p>
            </div>
          </>
          )
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 text-muted-foreground">
            <MessageSquare size={64} className="opacity-50" />
            <h3 className="text-lg font-medium text-foreground">{t('conversation.selectOrCreate')}</h3>
            <Button variant="primary" icon={<Plus size={18} />} onClick={handleNewConversation}>
              {t('conversation.newChat')}
            </Button>
          </div>
        )}
        </div>
      </main>
      {/* R-11 — page-level preview-before-commit modal for
          computer-use actions. The modal lifecycle is independent
          of the message stream so it can block (Cancel clears the
          pending state without re-running the message render). */}
      {/* 调试 JSON —— 右键消息弹出的菜单。
          调试器（开发 agent）吃这一份：消息本身 + 第几条 + 会话上下文。
          点背板 / Esc / 滚动都会关掉它（见上面的 effect）。 */}
      {debugMenu && activeConversation && activeConversation.messages[debugMenu.index] && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setDebugMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setDebugMenu(null);
            }}
            data-testid="conversation-debug-menu-backdrop"
          />
          <div
            role="menu"
            className="fixed z-50 w-60 overflow-hidden rounded-md border border-border bg-card py-1 shadow-lg"
            style={{
              left: Math.min(debugMenu.x, Math.max(0, window.innerWidth - 248)),
              top: Math.min(debugMenu.y, Math.max(0, window.innerHeight - 104)),
            }}
            data-testid="conversation-debug-menu"
          >
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
              onClick={() =>
                void copyDebugJson(
                  buildChatMessageDebugJson({
                    conversation: activeConversation,
                    message: activeConversation.messages[debugMenu.index],
                    index: debugMenu.index,
                  }),
                )
              }
              data-testid="conversation-copy-message-json"
            >
              <FileJson size={14} className="text-muted-foreground" />
              <span className="flex-1">{t('conversation.debugJson.copyMessage')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
              onClick={() =>
                void copyDebugJson(
                  buildChatConversationDebugJson({
                    conversation: activeConversation,
                  }),
                )
              }
              data-testid="conversation-copy-conversation-json"
            >
              <FileJson size={14} className="text-muted-foreground" />
              <span className="flex-1">{t('conversation.debugJson.copyConversation')}</span>
            </button>
          </div>
        </>
      )}
      {/* 复制结果 —— 成功与失败都出声（失败静默＝复制成功的假象）。 */}
      {debugNotice && (
        <div
          role="status"
          className={cn(
            'fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-md px-3 py-2 text-xs shadow-lg',
            debugNotice.kind === 'error'
              ? 'bg-destructive text-destructive-foreground'
              : 'bg-foreground text-background',
          )}
          data-testid="conversation-debug-copy-notice"
        >
          {debugNotice.text}
        </div>
      )}
      <ComputerUsePendingModal
        action={pendingCuAction}
        onResolved={() => setPendingCuAction(null)}
      />
    </div>
  );
}
