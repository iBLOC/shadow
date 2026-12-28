import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { composeSystemPrompt, encephalonClient } from '../lib/encephalonClient';
import { AguiClient } from '../lib/agui/client';
import { runAguiTurn } from '../lib/agui/conversationTurn';
import { collectCarriedMedia, priorImageArtifactIds } from '../lib/agui/carriedMedia';
import type { AguiContentPart } from '../lib/agui/types';
import type { ActionPayload } from '@a2ui/web_core';
import {
  beginCancel,
  closeTurn,
  decidePromote,
  decideSend,
  finishTurn,
  initialChatTurnState,
  isTurnBusy,
  removeQueued,
  setSendMode,
  type ChatSendMode,
  type ChatTurnState,
  type QueuedChatMessage,
} from '../lib/chatTurnControl';
import { ToolOutcomeGate } from '../lib/agui/toolOutcomeGate';
import { buildAguiUserParts, parseDataUrl, toAguiTools, toToolOutcome } from '../lib/agui/bridge';
import { parseLobeToolResult } from '../lib/agui/lobeToolResult';
import { computeTokenStats } from '../lib/tokenStats';
import { isIntentionalAbort } from '../lib/abort';
import {
  buildChatConversationDebugJson,
  buildChatMessageDebugJson,
} from '../lib/chatDebugJson';
import {
  intentSignatureOf,
  trajectoryStep,
  type ToolTrajectoryStep,
} from '../lib/toolTrajectory';
import { useConversationStore } from '../stores/conversationStore';
// ⚠️ **唤醒（叫名字）** —— 命中后那句话走**这一页那一条**发送路径（2026-12-20）。
import { useWakeStore } from '../stores/wakeStore';
import { useThemeStore } from '../stores/themeStore';
import { isChatBackgroundDataUrl } from '../lib/chatBackground';
import { usePromptStore } from '../stores/promptStore';
import {
  selectEffectiveRenderTier,
  useChatDisplayStore,
} from '../stores/chatDisplayStore';
import { documentsClient } from '../lib/documentsClient';
import { setTurnAttachmentArtifactIds } from '../lib/chatAttachmentArtifacts';
import { ArtifactImageTile } from '../components/chat/ArtifactImageTile';
import {
  Button,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui';
import {
  HISTORY_PAGE_LIMIT,
  appendHistoryPage,
  hitSnippet,
  initialTimelineView,
  mergeTimeline,
  timelineEntryCreatedAt,
  timelineEntryId,
  timelineTopLine,
  type LocalMessageLike,
  type RecallHit,
  type TimelineView,
} from '../lib/chatTimeline';
import { askRecall, loadHistoryPage } from '../lib/chatTimelineApi';
import { fillCrossEndTemplate } from '../lib/crossEndTemplate';
import {
  buildChatSelectionExport,
  chatSelectionExportToJson,
  type CitedByFact,
  type ExportableMessage,
} from '../lib/chatSelectionExport';
import { VoiceButton } from '../components/ui/voice-button';
import { notifyAvatarUserEvent } from '../lib/mirageAvatar';
import { recordAvatarAction } from '../lib/avatarAction';
import { LongConversationBar } from '../components/chat/LongConversationBar';
import { ConversationErrorBanner } from '../components/chat/ConversationErrorBanner';
import { isAsrConfigGap, type AsrFailureKind } from '../lib/asrFailure';
import { asrReadiness, type AsrReadiness } from '../lib/asrReadiness';
import { createVideoFrameSampler, type VideoFrameSampler } from '../lib/videoFrameSampler';
import { ChartCard } from '../components/chatbi';
import { VisualQaClarificationChip } from '../components/chat/VisualQaClarificationChip';
import { ConversationModeSwitcher } from '../components/chat/ConversationModeSwitcher';
import { FeishuPublishedCard } from '../components/chat/FeishuPublishedCard';
import { AudioEventChip } from '../components/chat/AudioEventChip';
import { AssistantSpeakButton } from '../components/chat/AssistantSpeakButton';
import { ToolCallMessageCard } from '../components/chat/ToolCallMessageCard';
import { A2uiOpsSurface } from '../components/chat/A2uiToolSurface';
import { OpenUiSurface } from '../components/chat/OpenUiSurface';
import { looksLikeOpenUiProgram, openUiTurnInstruction } from '../lib/openui/program';
// ⚠ **「默认渲染档」的枚举面** —— 唯一真相源在 `lib/openui/renderTier`
// ⇒ ⇒ 加值 = 改那一个文件（页面只取值）。
import {
  allowsProgramSurface,
  HISTORY_RENDER_TIER,
  injectsOpenUiInstruction,
  normalizeRenderTier,
  type RenderTier,
} from '../lib/openui/renderTier';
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
  Bot,
  User,
  MessageSquare,
  Sparkles,
  FileJson,
  Paperclip,
  Phone,
  Square,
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
  /** 大脑侧的会话 id（回传结果要用）。 */
  encephalonConversationId: string;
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
  const { t, i18n } = useTranslation();
  const {
    conversations,
    addConversation,
    updateConversation,
    addMessage,
    updateMessage,
    setSessionId,
    persistError,
  } = useConversationStore();

  /**
   * **这一台机器上「那条一直在的聊天」** —— **入口即它**（§1.2）。
   *
   * ⚠️ **界面不再有「挑一条」这一步** ⇒ ⇒ 活动那条**由形态决定**，
   * ⇒ ⇒ 不是用户在一列里点出来的（那一列已经撤了）。
   *
   * ⚠️ **录音／录像那几条不是这条流** ⇒ ⇒ 它们另有落点。
   */
  const streamConversation =
    conversations.find((c) => (c.kind ?? 'text') === 'text') ?? null;
  const activeConversationId = streamConversation?.id ?? null;
  const activeConversation = streamConversation;

  const [input, setInput] = useState('');
  /**
   * **一轮对话的控制面**（`lib/chatTurnControl.ts` 那份纯状态机）。
   *
   * ⚠️ **为什么不是一个 `isLoading` 布尔**：原来那个布尔**只**表示
   * 「有一轮在飞」⇒ ⇒ ① 等待期**发不了**下一条（按钮禁了，Enter 键那条
   * 路却**没禁** ⇒ ⇒ 真会并发发两条 ⇒ ⇒ 那个布尔被第二条**提前熄灭**
   * ⇒ ⇒ 「正在回复」的指示灯说假话）；② 说不出「排队中」还是「在飞」
   * ⇒ ⇒ 界面没法告诉用户「你那句在等」。
   *
   * ⇒ ⇒ 现在**唯一**的真相源是 `turnState.phase` ⇒ ⇒ 「在飞」是它的
   * 派生（`isTurnBusy`）⇒ ⇒ 不可能再分叉。
   */
  const [turnState, setTurnState] = useState<ChatTurnState>(initialChatTurnState());
  /**
   * 状态机的**同步副本** —— 异步回调里读 `useState` 拿到的是**旧值**
   * ⇒ ⇒ 判定必须读这份 ref（`useState` 的那份只给界面渲染用）。
   */
  const turnStateRef = useRef<ChatTurnState>(turnState);
  /**
   * **这一轮的中止器** —— 停止按钮按下去 ⇒ ⇒ 它 abort ⇒ ⇒ **这一发真的断了**
   * （AG-UI 那条 `AbortSignal` 管线早就铺好了，只是**从来没人用过**）。
   */
  const turnAbortRef = useRef<AbortController | null>(null);
  /**
   * 这一轮收口时**要不要自动发队首**。
   *
   * ⚠️ **打断的那一轮不要** —— 新的那条优先（队列保持原顺序）⇒ ⇒
   * 否则「打断」会变成「插队到队尾」⇒ ⇒ 看起来像没生效。
   */
  const turnDrainsQueueRef = useRef(true);
  /**
   * 这一轮**是不是被用户按停的**。
   *
   * ⚠️ **「按停」不是「出错」** ⇒ ⇒ 不许落一条红色错误气泡 ⇒ ⇒
   * 半截回复要**留着并标出来**（`stopped: true`）⇒ ⇒ 界面不许说它跑完了。
   */
  const stoppedRef = useRef(false);
  /** 「正在回复」—— **派生**自状态机（不再有第二个真相源）。 */
  const isLoading = isTurnBusy(turnState);

  /** 写状态机 —— **ref 与 state 一起写**（异步回调读的是 ref 那份）。 */
  const applyTurnState = useCallback((next: ChatTurnState) => {
    turnStateRef.current = next;
    setTurnState(next);
  }, []);
  // 本轮工具轨迹（「历史工具记录喂思维定式」）—— ref 不触发渲染，
  // 轮末 finally 里一次性喂给大脑。
  const turnToolTrajectory = useRef<ToolTrajectoryStep[]>([]);
  /**
   * **时间线状态**（三态 ＋ 两个过程态）—— §5.3。
   *
   * ⚠️ **「已到顶」只认服务端的 has_more**（§13.4）⇒ ⇒ 不另设标志位。
   */
  const [timeline, setTimeline] = useState<TimelineView>(initialTimelineView());
  /** 问句检索的三态 ＋ 未就绪（§5.5）。 */
  const [recallState, setRecallState] = useState<
    'idle' | 'pending' | 'hits' | 'no_history' | 'no_match' | 'unavailable'
  >('idle');
  const [recallHits, setRecallHits] = useState<RecallHit[]>([]);
  /** 检索链逐源跳过（降级要如实暴露）。 */
  const [recallDegraded, setRecallDegraded] = useState<string[]>([]);
  const [recallError, setRecallError] = useState<string | null>(null);
  /** 「这条还没加载到」那一句话（§5.2）。 */
  const [recallNotice, setRecallNotice] = useState<string | null>(null);
  /** 被检索引用的事实 —— 导出时写进 cited_by（**只写真发生过的**）。 */
  const [citedFacts, setCitedFacts] = useState<CitedByFact[]>([]);
  /** 多选态 ＋ 勾中的那些。 */
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  /** 复制结果（成功与失败都出声 —— 静默失败＝复制成功的假象）。 */
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  /** 引用定位高亮的那一条。 */
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // ⚠️ 动作失败时的**原话**（不说真话 = 界面骗人）。
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  /**
   * **归因**（第二格）—— 只有「配置缺口」那一族才带「去添加模型」的出口。
   */
  const [lifecycleErrorKind, setLifecycleErrorKind] = useState<AsrFailureKind | null>(
    null,
  );
  /**
   * **「这台大脑的 asr 档现在指向谁」** —— 出口的第三格。
   *
   * ⚠️ **读不到 ⇒ ⇒ `null`** ⇒ ⇒ 横幅回落成「两个出口都指向那两页」
   * ⇒ ⇒ 绝不给用户一个「跳过去没有那页」的出口。
   *
   * ⚠️ 与移动端 `tts_error_banner.dart` **逐字同源**（同一个判据源、
   * 同一个「读不到就回落」口径）。
   */
  const [asrTierState, setAsrTierState] = useState<AsrReadiness | null>(null);
  /**
   * 摆一条生命周期错误 —— **归因跟着走**。
   *
   * ⚠️ 归因**只在 ASR 那一族**有 ⇒ ⇒ 别的错误（归档／删除）传 `null`
   * ⇒ ⇒ 横幅上**不会**留着上一条 ASR 的出口。
   */
  const showLifecycleError = useCallback(
    (message: string | null, kind?: AsrFailureKind) => {
      setLifecycleError(message);
      setLifecycleErrorKind(message === null ? null : (kind ?? null));
      // ⚠️ **配置缺口那一族 ⇒ ⇒ 读一次「这台大脑的 asr 档指向谁」** ——
      // ⇒ ⇒ 出口才说得清「还差哪一格」（大脑的云腿要先解析出一个 id ⇒
      // ⇒ asr 档没指 ⇒ 加完供应商还是 `NoRegisteredModel`）。
      // ⚠️ **读不到 ⇒ ⇒ 回落 `null`** ⇒ ⇒ 横幅给「两个出口都指向那两页」
      // ⇒ ⇒ 判不了 ≠ 没有。
      if (message !== null && isAsrConfigGap(kind)) {
        void encephalonClient
          .readAsrReadiness()
          .then((raw) =>
            setAsrTierState(
              raw
                ? asrReadiness(raw.tierModelId, raw.cloudModelIds)
                : null,
            ),
          )
          .catch(() => setAsrTierState(null));
      } else {
        setAsrTierState(null);
      }
    },
    [],
  );
  // 调试 JSON：右键消息弹出的菜单（屏幕坐标 + 是第几条消息）。
  // 右键是桌面端「长按」的等价手势 —— 触屏上的长按在这里没有可靠的事件源。
  // 调试 JSON：右键消息弹出的菜单。
  // 右键是桌面端「长按」的等价手势 —— 触屏上的长按在这里没有可靠的事件源。
  // ⚠️ 只留「是哪一条消息」—— 坐标、翻转、贴边全交给 Radix ContextMenu。
  const [debugMenu, setDebugMenu] = useState<{ index: number } | null>(null);
  // 复制结果提示：**失败也要说**（静默失败＝「复制成功」的假象）。
  const [debugNotice, setDebugNotice] = useState<{
    kind: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [stagedImages, setStagedImages] = useState<StagedImage[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  // ⚠️ showCreateMenu / createMenuRef 已删（2026-12-15）—— 新建会话菜单
  //    改由 Radix DropdownMenu 自管开关与定位 ⇒ ⇒ 不再需要自己那份布尔状态。
  const fileInputRef = useRef<HTMLInputElement>(null);
  // ⚠️ **长对话模式** —— 它**不是**另一个模式，是**同一个对话的另一种输入面**
  // ⇒ ⇒ 消息流**一个字不动** ⇒ ⇒ agent 点名的那些面（图片／图表／a2ui）继续
  // 长在被点名的那句话下面 ⇒ ⇒ ⇒ 用户逐字：「其实就是换一种交互模式」。
  //
  // ⚠️ **深链 /voice ⇒ ⇒ 直接进长对话态** —— 与移动端**同一句口径**
  // （移动端 2026-11-16 就把独立语音页删了，/voice 只表示「进对话页的语音
  // 输入态」）⇒ ⇒ 桌面端这一刀**同构** ⇒ ⇒ 语音**能力**没删，删的是那个
  // **另起一间的旧页面**（那一页挂的是**大脑没有的** WebRTC 路由 ⇒ ⇒ 死的）。
  const location = useLocation();
  const navigate = useNavigate();
  // ⚠️ **A2UI 面里的按钮出口**（2026-12-01）—— 大脑的
  // `shadow.configure-vision` 卡片带一个「去设置」按钮；不接这一格
  // ⇒ ⇒ 按钮看得见、点了没反应（假按钮）。
  //
  // ⚠️ 引用要**稳定**：`A2uiOpsSurface` 用它做 `useMemo` 的依赖 ⇒ ⇒
  // 每次渲染一个新函数 ⇒ 面会被重新喂进 processor ⇒ 等于每帧重建。
  const onA2uiAction = useCallback(
    (action: ActionPayload) => {
      if (action.name === 'openModelSettings') {
        // ⚠️ **2026-12-18 拆三页那一刀** —— 「模型设置」现在是**「默认模型」**
        //    那一页（`/models/defaults`）⇒ ⇒ 「本地模型」那一页是资产管理，
        //    「指档」那一格不在那儿 ⇒ ⇒ 出口要落在对的那一页。
        navigate('/models/defaults');
      }
    },
    [navigate],
  );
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
  // ⚠️ **默认渲染档**（2026-12-23 桌面端那一刀）—— 这一页按哪一档渲染正文。
  //
  // ⚠️ **三档**（枚举的唯一真相源在 `lib/openui/renderTier`）：
  //   · auto   —— 今天的行为（不注入规则；模型自己吐程序仍画成面）；
  //   · openui —— 完整 OpenUI（每一轮都注入官方规则 ⇒ 模型被要求回程序）；
  //   · text   —— 正文当普通文本（不注入规则 ⇒ 程序按原文显示）。
  //
  // ⚠️ **为什么档位在「发送之前」定下**：官方提示词随**那一轮的用户内容**
  // 一起发出去（AG-UI 请求面**没有** system 字段 ⇒ ⇒ 大脑的系统提示在
  // **会话创建**时固定 ⇒ ⇒ 只能走「用户轮附加」这一条路）⇒ ⇒ 已经发
  // 出去的那一轮**改不了**。
  //
  // ⚠️ **临时覆盖 > 默认档**：芯片那一格是对话内的临时覆盖
  // ⇒ ⇒ 设置里的默认档是「常态」，芯片是「这一阵」。
  const effectiveTier = useChatDisplayStore(selectEffectiveRenderTier);
  const renderTierOverride = useChatDisplayStore((s) => s.renderTierOverride);
  const setRenderTierOverride = useChatDisplayStore((s) => s.setRenderTierOverride);
  // ⚠️ **每条消息到达时那一档** —— 切档**只影响后续消息** ⇒ ⇒ 已经在屏上的
  // ⇒ ⇒ 那一条**不改画法**（那＝观势突变）⇒ ⇒ 盘上的老消息按今天的行为画。
  const messageRenderTiers = useChatDisplayStore((s) => s.messageRenderTier);
  const messageRenderTierOf = (id: string): RenderTier =>
    messageRenderTiers[id] ?? HISTORY_RENDER_TIER;

  // ⚠️ **activeConversation 由形态决定** —— 见上面的 streamConversation。

  useEffect(() => {
    // ⚠️ **用户往上翻时不许被拽下去**（§5.4）⇒ ⇒ 只在本来就在底部时跟。
    if (!atBottomRef.current) return;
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

  // ⚠️ 新建会话菜单的「点击外部 / Esc 关闭」**已交给 Radix**（DropdownMenu
  //    自带）⇒ ⇒ 这一段手写的 document 级监听连同 showCreateMenu / createMenuRef
  //    状态一起删掉 ⇒ ⇒ 少一条真相源，也少一个「菜单关了但状态还在」的缝。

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
                ? t('conversation.audioRecordingTitle', { defaultValue: '语音会话' })
                : t('conversation.videoRecordingTitle', { defaultValue: '视频会话' }),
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

  /**
   * **保证「那条一直在的聊天」存在** —— **入口即它**（§1.2）。
   *
   * ⚠️ **不再有「新建会话」入口** ⇒ ⇒ 这条流**自己长出来**：
   * 用户第一次打开聊天页 ⇒ ⇒ 页面给他一条空的流 ⇒ ⇒ 他直接说第一句。
   *
   * ⚠️ **标题不叫「会话」** —— 叫「聊天记录」（文案禁用词表，§4.2）。
   */
  const ensureStream = (): Conversation => {
    const state = useConversationStore.getState();
    const existing = state.conversations.find((c) => (c.kind ?? 'text') === 'text');
    if (existing) return existing;
    const conversation: Conversation = {
      id: crypto.randomUUID(),
      kind: 'text',
      title: t('chatTimeline.title'),
      messages: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    state.addConversation(conversation);
    return conversation;
  };

  // ⚠️ **入口即那条一直在的聊天** —— 页面开着就有这条流（§1.2）。
  useEffect(() => {
    ensureStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 正本会话 id（脑仓那一侧）—— 读口与检索口都用它。 */
  const sessionId = activeConversation?.sessionId ?? null;

  /**
   * **本地缓存里那一条** —— 只当**富渲染补全**（§3.4：本地镜像降级为缓存）。
   */
  const localPairs = useMemo(() => {
    const messages = activeConversation?.messages ?? [];
    return messages.map((m) => {
      const like: LocalMessageLike = {
        id: m.id,
        role: m.role,
        content: m.content,
        timestamp:
          m.timestamp instanceof Date
            ? m.timestamp.toISOString()
            : String(m.timestamp),
      };
      return { like, message: m };
    });
  }, [activeConversation?.messages]);

  /** 时间线 —— 正本 ⨯ 本地缓存（§3.4：前端不造第二份真相源）。 */
  const timelineEntries = useMemo(
    () => mergeTimeline(timeline.messages, localPairs.map((p) => p.like)),
    [timeline.messages, localPairs],
  );

  /**
   * **界面那一格一条** —— 富渲染用本地那份，**身份用正本那份**。
   *
   * ⚠️ **正本有而本地没有的那些** ⇒ ⇒ 合成一条**只有正文**的气泡
   * ⇒ ⇒ （工具卡那些富字段本地才有 ⇒ ⇒ 没有就不画，**不编**）。
   */
  const renderItems = useMemo(() => {
    const byLike = new Map<LocalMessageLike, Message>();
    for (const p of localPairs) byLike.set(p.like, p.message);
    const items: Array<{ messageId: string; msg: Message }> = [];
    for (const entry of timelineEntries) {
      const messageId = timelineEntryId(entry);
      const local = entry.local ? byLike.get(entry.local) : undefined;
      if (local) {
        items.push({ messageId, msg: local });
        continue;
      }
      const c = entry.canonical;
      if (!c) continue;
      items.push({
        messageId,
        msg: {
          id: c.id,
          role: c.role,
          content: c.content,
          timestamp: new Date(c.created_at),
        },
      });
    }
    return items;
  }, [timelineEntries, localPairs]);

  /** **读口** —— 取一页正本历史（§13.3）。 */
  const reloadHistory = useCallback(async () => {
    if (!sessionId) {
      setTimeline((v) => ({ ...v, state: 'empty', error: null, loadingOlder: false }));
      return;
    }
    setTimeline((v) => ({ ...v, state: 'loading', error: null }));
    try {
      const page = await loadHistoryPage(sessionId, { limit: HISTORY_PAGE_LIMIT });
      // ⚠️ **把会话带上**（护栏 ❷）—— 这一页属于哪个会话，调用方知道。
      setTimeline((v) => appendHistoryPage(v, page, 'newer', sessionId));
    } catch (err) {
      setTimeline((v) => ({
        ...v,
        state: v.messages.length > 0 ? 'ready' : 'error',
        error: err instanceof Error ? err.message : String(err),
        loadingOlder: false,
      }));
    }
  }, [sessionId]);

  useEffect(() => {
    void reloadHistory();
  }, [reloadHistory]);

  /**
   * **往上翻一页**（§5.4）—— 同一时刻只允许**一个**在途请求（in-flight 锁）。
   *
   * ⚠️ **游标不透明** ⇒ ⇒ 本客户端**只原样传**（§13.3）。
   */
  const loadingOlderRef = useRef(false);
  const loadOlder = useCallback(async () => {
    if (loadingOlderRef.current) return;
    if (!sessionId) return;
    const cursor = timeline.olderCursor;
    if (!cursor) {
      setTimeline((v) => ({ ...v, atTop: true }));
      return;
    }
    loadingOlderRef.current = true;
    setTimeline((v) => ({ ...v, loadingOlder: true }));
    try {
      const page = await loadHistoryPage(sessionId, {
        limit: HISTORY_PAGE_LIMIT,
        before: cursor,
      });
      // ⚠️ **把会话带上**（护栏 ❷）—— 会话换过以后回来的这一页是**陈旧回包**
      //   ⇒ ⇒ 由纯逻辑层丢掉（不许混进新会话的时间线）。
      setTimeline((v) => appendHistoryPage(v, page, 'older', sessionId));
    } catch (err) {
      setTimeline((v) => ({
        ...v,
        loadingOlder: false,
        error: err instanceof Error ? err.message : String(err),
      }));
    } finally {
      loadingOlderRef.current = false;
    }
  }, [sessionId, timeline.olderCursor]);

  /** 滚动 —— 顶部触发向上加载 ＋ 记「在不在底部」。 */
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const handleTimelineScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nearTop = el.scrollTop <= 200;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 80;
    atBottomRef.current = atBottom;
    setShowJumpToLatest(!atBottom);
    if (nearTop) void loadOlder();
  }, [loadOlder]);

  /** **跳到最新**（§5.4）。 */
  const jumpToLatest = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    // ⚠️ **老 WebView 未必有 Element.scrollTo** ⇒ ⇒ 有才调。
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      return;
    }
    el.scrollTop = el.scrollHeight;
  }, []);

  /**
   * **问一句** —— 与发普通消息**同一个入口**（§5.1）。
   *
   * ⚠️ **「未就绪」与「没找到」是两件事**（§14.4）⇒ ⇒ 三族分开记（§5.5）。
   */
  const runRecall = useCallback(
    async (question: string) => {
      // ⚠️ **还没有正本会话** ⇒ ⇒ 无从检索（**不是**「没找到」）。
      if (!sessionId) return;
      setRecallState('pending');
      try {
        const res = await askRecall(sessionId, question);
        setRecallHits(res.hits);
        setRecallDegraded(res.degraded_sources);
        setRecallState(res.outcome);
        // ⚠️ **被检索引用的事实** —— 只写**确实发生过**的 ⇒ 导出时写进 cited_by。
        if (res.outcome === 'hits' && res.hits.length > 0) {
          const fact = {
            question,
            outcome: res.outcome,
            at: new Date().toISOString(),
          };
          setCitedFacts((prev) => [
            ...prev,
            ...res.hits.map((h) => ({ messageId: h.message_id, facts: [fact] })),
          ]);
        }
      } catch (err) {
        setRecallHits([]);
        setRecallState('unavailable');
        setRecallError(err instanceof Error ? err.message : String(err));
      }
    },
    [sessionId],
  );

  /**
   * **引用 → 定位 ＋ 高亮**（§5.2）。
   *
   * ⚠️ **落不到原处** ⇒ ⇒ 先往上翻一页再定位；**还不成** ⇒ ⇒ 诚实说
   * ⇒ ⇒ 「这条还没加载到」（**不许**静默不跳）。
   */
  const locateMessage = useCallback(
    async (messageId: string) => {
      const scrollToId = (): boolean => {
        const el = scrollRef.current;
        if (!el) return false;
        const node = Array.from(
          el.querySelectorAll<HTMLElement>('[data-message-id]'),
        ).find((n) => n.dataset.messageId === messageId);
        if (!node) return false;
        node.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightId(messageId);
        window.setTimeout(
          () => setHighlightId((cur) => (cur === messageId ? null : cur)),
          2400,
        );
        return true;
      };
      if (scrollToId()) return;
      await loadOlder();
      if (!scrollToId()) setRecallNotice(t('chatTimeline.notLoadedYet'));
    },
    [loadOlder, t],
  );


  /** 一个时间 → ISO 串（**复原后可能是字符串** ⇒ ⇒ 两种都得认）。 */
  const isoOf = (value: Date | string | null | undefined): string | null => {
    if (!value) return null;
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };

  /** 多选 → 复制为聊天记录 JSON（§5.6，v2 信封）。 */
  const copySelectionJson = useCallback(async () => {
    const picked = timelineEntries.filter((e) =>
      selectedIds.includes(timelineEntryId(e)),
    );
    if (picked.length === 0) return;
    const exportable: ExportableMessage[] = picked.map((entry) => {
      const c = entry.canonical;
      const l = entry.local;
      return {
        id: timelineEntryId(entry),
        session_id: c?.session_id ?? sessionId ?? '',
        role: c?.role ?? 'user',
        content: c?.content ?? l?.content ?? '',
        created_at: timelineEntryCreatedAt(entry),
        speaker: c?.speaker ?? null,
        seq: c?.seq ?? null,
        artifactIds: c?.artifact_ids ?? [],
        // ⚠️ **前端不算 reply_to**（§13.2 缺口③）⇒ ⇒ 原样留空。
        replyTo: null,
        citedBy: [],
        stableIndex: entry.index,
      };
    });
    const exported = buildChatSelectionExport({
      selected: exportable,
      allCount: timelineEntries.length,
      sessionId,
      title: activeConversation?.title ?? null,
      createdAt: isoOf(activeConversation?.createdAt),
      updatedAt: isoOf(activeConversation?.updatedAt),
      citedBy: citedFacts,
      mode:
        selectedIds.length === timelineEntries.length ? 'all' : 'selected',
    });
    try {
      await navigator.clipboard.writeText(chatSelectionExportToJson(exported));
      setCopyNotice(t('conversation.debugJson.copied'));
    } catch (err) {
      setCopyNotice(
        t('conversation.debugJson.copyFailed', {
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }, [
    timelineEntries,
    selectedIds,
    sessionId,
    activeConversation,
    citedFacts,
    t,
  ]);

  /** 勾选 / 取消勾选。 */
  const toggleSelect = (messageId: string) => {
    setSelectedIds((prev) =>
      prev.includes(messageId)
        ? prev.filter((id) => id !== messageId)
        : [...prev, messageId],
    );
  };

  // 复制结果 2.5 秒后自动消失（新提示到来时重新计时）。
  useEffect(() => {
    if (!copyNotice) return;
    const timer = window.setTimeout(() => setCopyNotice(null), 2500);
    return () => window.clearTimeout(timer);
  }, [copyNotice]);

  const topLine = timelineTopLine(timeline);

  /** 录音／录像那几条 —— **不是这条流**，另有落点（能力保留）。 */
  const recordingConversation =
    conversations.find((c) => c.kind === 'audio' || c.kind === 'video') ?? null;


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
  // ⇒ ⇒ 与「相册」**同一份**暂存结构 ⇒ ⇒ 大脑收到的是**真的画面**。
  // ⚠️ **2026-12-20 换 Rust 面**：webview 的 getUserMedia 在 wry 0.55.1 下恒被拒
  //    （权限请求无人应答）⇒ 拍照走 `camera_capture`（原生）。
  const capturePhoto = async () => {
    try {
      const f = await invoke<{ jpegB64: string; width: number; height: number; label: string }>(
        'camera_capture',
      );
      const dataUrl = `data:image/jpeg;base64,${f.jpegB64}`;
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], 'camera.jpg', { type: 'image/jpeg' });
      setStagedImages(prev => [...prev, { id: crypto.randomUUID(), dataUrl, file }]);
    } catch (e) {
      // ⚠️ **失败要说真话**（不许静悄悄变成「点了没反应」）。
      showLifecycleError(e instanceof Error ? e.message : String(e));
    }
  };

  // ⚠️ **视频对话**（桌面端）⇒ ⇒ 摄像头**定期采帧** ⇒ ⇒ 每帧变成一张图片
  // 附件 ⇒ ⇒ 随这一轮一起送上去 ⇒ ⇒ ⇒ **大脑零改动**（它收到的是图片）。
  const toggleVideo = async () => {
    if (videoSamplerRef.current?.running) {
      videoSamplerRef.current.stop();
      videoSamplerRef.current = null;
      setVideoOn(false);
      return;
    }
    const sampler = createVideoFrameSampler({
      onError: (message) => showLifecycleError(message),
    });
    try {
      await sampler.start((dataUrl) => {
        void (async () => {
          try {
            const blob = await (await fetch(dataUrl)).blob();
            // ⚠️ 帧现在是 JPEG（Rust 原生采帧的编码档），MIME 跟着说真话。
            const file = new File([blob], 'video-frame.jpg', { type: 'image/jpeg' });
            // ⚠️ **只留最近几张** ⇒ ⇒ 不然附件会塞爆。
            setStagedImages((prev) => [
              ...prev.slice(-3),
              { id: crypto.randomUUID(), dataUrl, file },
            ]);
          } catch (e) {
            showLifecycleError(e instanceof Error ? e.message : String(e));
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

  // ---- 客户端工具（大脑让这台设备干的活）--------------------------------
  //
  // 大脑**带**调用 id（`tool_call_id`）时直接用大脑那个；
  // 大脑没带（旧版大脑）时自己合成一个兜底 —— 用**单调递增**的
  // 序号而不是随机串：同一段对话里序号唯一就够，而且卡片顺序稳定
  // （随机串会让卡片看起来乱跳）。
  const toolCallSeq = useRef(0);
  const pendingToolCalls = useRef(new Map<string, PendingClientTool>());
  // AG-UI 那一路：工具结果**随下一次请求带回去** ⇒ ⇒ 大脑**不等**设备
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

  /** 把工具执行结果**结算**给大脑（AG-UI 那一路）。
   *
   *  ⚠️ AG-UI 的工具结果**不**走 `/tool-results` 旁路 ⇒ ⇒ 大脑**不等**设备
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
  /** 执行一个客户端工具，然后把结果回传大脑。 */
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
      // ⚠️ `toolCallId` 让**同一次工具调用**的重试/重批共用一个幂等键
      //    （记账的 clientEntryId 由它派生 ⇒ ⇒ 网络失败重试不重复入账）。
      result = await tool.execute(call.args, { input, toolCallId: call.id });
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
    // ⚠️ **回给大脑的只有 `report` 那一句** —— 组件树是**给界面**的，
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
    encephalonClient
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

  /**
   * **按发送** ⇒ ⇒ **该走哪条路**？—— 判定在**纯函数**里（可判据），
   * 这一层只负责执行。
   *
   * ⚠️ **为什么原来那个函数不许直接发**：它在等待期**也**会发 ⇒ ⇒
   * Enter 键那条路**绕过了**被禁用的发送钮 ⇒ ⇒ **两轮并发** ⇒ ⇒
   * 那个 `isLoading` 布尔被第二条**提前熄灭** ⇒ ⇒ 「正在回复」的指示灯
   * 说假话 ⇒ ⇒ 而且用户那句**要么被静默丢、要么并发跑出去**。
   *
   * ⇒ ⇒ 现在**只有这一条路**能发消息（按钮与 Enter 键都走它）⇒ ⇒
   * 等待期的行为由**模式**决定（排队 / 打断）⇒ ⇒ 不再有「第二处发消息」。
   */
  const handleSendMessage = async (overrideText?: string) => {
    // ⚠️ **长对话那一路**把转写出来的文字**直接**送进来 ⇒ ⇒ 而这个函数也会
    // 被 onClick 调用 ⇒ ⇒ onClick 递进来的是**事件对象** ⇒ ⇒ 只认字符串。
    const text = typeof overrideText === 'string' ? overrideText : input;
    if ((!text.trim() && stagedImages.length === 0) || !activeConversationId) return;
    // 本轮的用户输入 —— 意图签名的原料（setInput('') 之前先抓住）。
    const promptText = text;
    // ⚠️ **发问即检索**（§5.1）—— 与发普通消息**同一个输入框**、同一次发送
    // ⇒ ⇒ 这一跳在发出去的同时走；命中即在答案下面挂「引用了这些」。
    void runRecall(promptText);
    // ⚠️ 图片要在清空前**抓住**（setStagedImages([]) 之后就没了）
    // ⇒ ⇒ AG-UI 那一路把它们**内联**进这一轮的内容。
    const stagedImagesSnapshot = stagedImages;
    // ⚠️ **所有聊天图片都归档**（2026-12-01 用户口径）—— 发出去那一刻就
    // 把字节写进**资料库**（kind=artifact）⇒ ⇒ 图不只活在协议里：重开、
    // 资源页都看得见；记账的**证据图**也用它（随工具上下文下发）。
    // ⚠️ 归档失败**不挡发送**（只记日志）—— 「没归档」不许长得像「没发出去」。
    const artifactIds: string[] = [];
    // 第 i 张图 → 归档后的引用（AG-UI part 的 metadata 用它；大脑落进会话轮）。
    const artifactIdByImage = new Map<number, string>();
    for (const [index, img] of stagedImagesSnapshot.entries()) {
      try {
        const { mediaType, base64 } = parseDataUrl(img.dataUrl);
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const doc = await documentsClient.upload({
          name: img.file?.name || 'chat-image',
          bytes,
          mime: mediaType,
          kind: 'artifact',
          source: 'chat_attachment',
        });
        artifactIds.push(doc.id);
        artifactIdByImage.set(index, doc.id);
      } catch (err) {
        console.warn('chat image archive failed', err);
      }
    }
    // ⚠️ **内容在这里就定好** ⇒ ⇒ 排队的那一条与真发出去的那一条
    // **同形**（同一份附件字节）⇒ ⇒ 「排队」不会把附件弄丢。
    const content: AguiContentPart[] = buildAguiUserParts(
      promptText,
      stagedImagesSnapshot,
      artifactIdByImage,
    );
    const message: QueuedChatMessage = {
      id: crypto.randomUUID(),
      text: promptText,
      content,
      artifactIds,
    };

    // ⚠️ **清输入框**（不管是直接发还是进队列 —— 用户那句话已经被记住了）。
    setInput('');
    setStagedImages([]);

    const decision = decideSend(turnStateRef.current, message);
    applyTurnState(decision.state);
    switch (decision.effect.kind) {
      case 'start':
        await startTurn(decision.effect.message);
        break;
      case 'enqueue':
        // ⚠️ **进队列** ⇒ ⇒ 界面上出现一条「排队中」的气泡 ⇒ ⇒
        // 用户看得见「我那句在等」⇒ ⇒ 不是静默丢。
        break;
      case 'cancel-then-start':
        // ⚠️ **打断** ⇒ ⇒ 先取消当前轮（服务端落库 ＋ 本地断流）⇒ ⇒
        // **再**发这条新的。
        await interruptAndStart(decision.effect.message);
        break;
    }
  };

  /**
   * **唤醒命中 ⇒ 把那句话当用户说的第一句发出去**（2026-12-20）。
   *
   * ⚠️ **只有这一条路能发消息**（`handleSendMessage`）⇒ ⇒ 唤醒**不另开一条**
   * ⇒ ⇒ 命中与手打在这一格是**同一条**（排队／打断那些语义也就一致了）。
   *
   * ⚠️ **命中时还没有会话 ⇒ 先建一个并激活它** —— 「叫到名字就开始对话」
   * 就是这一句；建完 `activeConversationId` 变 ⇒ ⇒ 这个 effect 再跑一次
   * ⇒ ⇒ 那句话随后就发出去了。
   *
   * ⚠️ **取走才发**（取走即清空）⇒ ⇒ 不会发两遍；没取走就继续等
   * ⇒ ⇒ 「叫到了但没反应」不会发生（那句话**不会丢**）。
   */
  useEffect(() => {
    const pending = useWakeStore.getState().pendingUtterance;
    if (!pending) return;
    if (!activeConversationId) {
      // ⚠️ **没有流就长出一条来** —— 不再是「新建会话」按钮（§1.2）。
      ensureStream();
      return;
    }
    useWakeStore.getState().takePendingUtterance();
    void handleSendMessage(pending);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversationId]);

  /**
   * **跑一轮**（AG-UI）—— 真话都从这里出。
   *
   * ⚠️ **为什么与「按发送」分开**：判定（走哪条路）是纯函数 ⇒ ⇒ 可判据；
   * 这一层只管**跑**。
   */
  const startTurn = async (message: QueuedChatMessage) => {
    const promptText = message.text;
    // ⚠️ **会话 id 在这一轮里**收窄一次** ⇒ ⇒ 下面那一大段不用反复判空
    // ⇒ ⇒ （队列里那条被发出来时，会话可能已经被切走了 ⇒ ⇒ 那就**不发**。
    // ⇒ ⇒ **静默发到一个已经不在的会话上**＝消息凭空消失。）
    const convLocalId = activeConversationId;
    if (!convLocalId) return;

    // ⚠ **这一轮按哪一档走** —— 在**这一轮真正开跑**的时刻抓一次
    // ⇒ ⇒ 队列里排队的那条，**开跑时**的档位说了算。
    // ⚠ 从 store 现读（不读闭包里的旧值）⇒ ⇒ 芯片/设置刚改完就发 ⇒ ⇒ 立刻生效。
    const turnRenderTier = selectEffectiveRenderTier(useChatDisplayStore.getState());

    // 这一轮的图引用：用户气泡按它画；工具执行时当作证据图候选。
    setTurnAttachmentArtifactIds(message.artifactIds ?? []);
    const userMessage: Message = {
      id: message.id,
      role: 'user',
      content: promptText,
      timestamp: new Date(),
      // ⚠️ **只存引用、不存字节** —— 重开时按 artifactId 从资料库取回。
      attachments: (message.artifactIds ?? []).map((id) => ({
        id,
        name: 'chat-image',
        type: 'image',
      })),
    };

    addMessage(convLocalId, userMessage);

    // ⚠️ **用户消息真的发出去了** ⇒ ⇒ 上报一个「发消息」事件
    // ⇒ ⇒ 形象转一圈（判定、防抖、冷却全在 mirage 侧 ⇒ ⇒ 客户端只报事件）。
    //
    // ⚠️⚠️ **回执不许再丢**（2026-12-20 这一刀）—— 过去这里是 `void` 掉的
    // ⇒ ⇒ mirage 侧判出来的「转了没／为什么没转」**一个字都没留下**
    // ⇒ ⇒ 事发当时「转没转」**永久读不到**（失败长得像成功那一族）。
    // ⇒ ⇒ 现在把回执**原样**记进这个会话的账（见 lib/avatarAction.ts）。
    void notifyAvatarUserEvent('message').then((outcome) => {
      recordAvatarAction('message', outcome, {
        conversationId: convLocalId,
        triggerMessageId: message.id,
      });
    });

    try {
      const conversation = conversations.find(c => c.id === convLocalId);
      let conversationId = conversation?.sessionId;
      // ⚠️ **前面几轮带过的图 ⇒ ⇒ 这一轮要再带一次**（2026-12-17 这一刀 · 桌面端那一半）。
      // ⚠️ 为什么：大脑那边的**对话史只有文字** ⇒ ⇒ 上一轮那张图**不在下一轮的上下文里**
      //   ⇒ ⇒ 模型看不见它 ⇒ ⇒ 「图发出去了、对话里却没有」⇒ ⇒ 失败长得像成功。
      // ⚠️ 字节在**资料库**（发出去那一刻就归档了）⇒ ⇒ 大脑只记引用、不记字节 ⇒ ⇒
      //   这一格按 artifactId **取回字节**再带上 ⇒ ⇒ 与移动端那一格逐字同尺。
      const carriedMedia = await collectCarriedMedia({
        artifactIds: priorImageArtifactIds(
          conversation?.messages ?? [],
          message.id,
        ),
        // ⚠️ 这一轮自己刚带的那几张**不许带两遍**。
        excludeArtifactIds: message.artifactIds ?? [],
        fetchBytes: async (id) => {
          try {
            const content = await documentsClient.download(id);
            return { bytes: content.bytes, mime: content.mime };
          } catch (err) {
            // ⚠️ 取不回来 ⇒ ⇒ 跳过那一张，**不许把这一轮打死**（但要留一笔痕）。
            console.warn('carried media fetch failed', id, err);
            return null;
          }
        },
      });
      let lastError: Error | null = null;
      // ⚠️ **流式气泡的 id 提到循环外** ⇒ ⇒ 「被停止」那一格要能找到它
      // ⇒ ⇒ 把半截回复**标出来**（不许让它看起来像一条完整的回复）。
      let streamingId: string | null = null;
      // ⚠️ **这一轮的中止器** ⇒ ⇒ 停止按钮按下去 ⇒ ⇒ 它 abort
      // ⇒ ⇒ **这一发真的断了**（AG-UI 那条 `AbortSignal` 管线早就铺好，
      // 只是从来没人创建过这个控制器）。
      //
      // ⚠️ **提到循环外**：重试（会话失效那一次）要**沿用同一个信号**
      // ⇒ ⇒ 否则「重试到一半按停止」会停不掉。
      const abort = new AbortController();
      turnAbortRef.current = abort;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          if (!conversationId || attempt > 0) {
            const newConv = await encephalonClient.createConversation({
              // 人设随会话创建送进大脑（`composeSystemPrompt` 把
              // `/no_think` 基线和人设拼在一起）。大脑把它记进会话记录，
              // 链路上每个叶区都拿得到 —— 直连 neuron 的老路已经没有了。
              system: composeSystemPrompt(systemPrompt),
            });
            conversationId = newConv.id;
            setSessionId(convLocalId, conversationId);
          }

          let accumulated = '';
          let chatbiPayload: ChatBiPayload | undefined;
          // Local engines stream slowly (seconds per token on CPU) —
          // render the reply incrementally instead of only after the
          // stream ends, which looked like a hung app.
          streamingId = null;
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
            // ⚠️ 大脑可能换端口 ⇒ ⇒ **每次发请求前读一次**（不缓存）。
            baseUrl: encephalonClient.getBaseUrl(),
            readHeaders: () => encephalonClient.readHeaders(),
            // ⚠️ **界面文案随用户的语言走** —— 大脑在 `Accept-Language` 里挑
            // 语言 ⇒ ⇒ 少了这个头 ⇒ ⇒ 脑仓画出来的是**英文**面
            // （`Tasks (0)` / `No tasks yet.`）⇒ ⇒ 中文界面里中英混排。
            locale: () => i18n.language,
          });
          const turn = await runAguiTurn(
            aguiClient,
            {
              conversationId: convId,
              // ⚠️ 图片**内联**（大脑不去拉远程 URL）⇒ ⇒ 客户端必须带字节。
              // ⚠️ **排队的那一条与直发的那一条同形**（内容在按发送时就定好了）
              // ⇒ ⇒ 「排队」不会把附件弄丢。
              // ⚠️ **渲染档** ⇒ ⇒ openui 档才注入官方提示词，随**这一轮的用户内容**
              // 一起发出去（AG-UI 请求面没有 system 字段 ⇒ ⇒ 大脑的系统
              // 提示在会话创建时固定 ⇒ ⇒ 只能走「用户轮附加」）。
              // ⚠️ **提示词放在最前面** ⇒ ⇒ 用户真正问的那句在最后 ⇒ ⇒
              // 模型最后读到的是**用户的问题**。
              content: injectsOpenUiInstruction(turnRenderTier)
                ? [
                    { type: 'text', text: openUiTurnInstruction(systemPrompt) },
                    ...message.content,
                  ]
                : message.content,
              // ⚠️ **前面几轮那几张图 ⇒ ⇒ 这一轮一起带**（客户端再带一次）。
              carriedMedia,
              // **这台设备能跑的工具**告诉模型 —— 大脑透传给 LLM，
              // 模型才知道 `set_theme` 要吃一个 `color`。
              tools: toAguiTools(desktopClientTools),
            },
            {
              onTextDelta: (delta, acc) => {
                accumulated = acc;
                if (firstDeltaAt === null) firstDeltaAt = Date.now();
                if (!streamingId) {
                  streamingId = crypto.randomUUID();
                  // ⚠ **记下这一条到达时那一档** ⇒ ⇒ 切档**只影响后续消息**
                  // ⇒ ⇒ 已经在屏上的程序消息不许改画法（那＝观感突变）。
                  useChatDisplayStore.getState().setMessageRenderTier(streamingId, turnRenderTier);
                  addMessage(convLocalId, {
                    id: streamingId,
                    role: 'assistant',
                    content: delta,
                    timestamp: new Date(),
                    token_stats: liveStats(),
                  });
                } else {
                  updateMessage(convLocalId, streamingId, {
                    content: acc,
                    token_stats: liveStats(),
                  });
                }
              },
              onToolCall: async (call) => {
                // 大脑让**这台设备**干活（换主题之类）。
                //
                // ⚠️ AG-UI 那一路：**结果随下一次请求带回去** ⇒ ⇒ 大脑**不等**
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
                  // 带回去的 ⇒ ⇒ 卡片不能写「已回传大脑」。
                  delivery: 'inline',
                };
                addMessage(convLocalId, {
                  id: callId,
                  role: 'assistant',
                  content: '',
                  timestamp: new Date(),
                  tool_call: callMessage,
                });
                const pending: PendingClientTool = {
                  encephalonConversationId: convId,
                  localConversationId: convLocalId,
                  call: callMessage,
                };
                pendingToolCalls.current.set(callId, pending);
                const settled = aguiToolGate.current.open(callId);
                if (!tool) {
                  // 大脑点了一个这台设备不会的活。**明确失败并交回** ——
                  // 闷着不吭声的话，模型会一直等一个永远不来的结果。
                  patchToolCall(convLocalId, callId, {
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
                  patchToolCall(convLocalId, callId, {
                    status: 'awaiting-approval',
                  });
                } else if (tool.collectsInput) {
                  patchToolCall(convLocalId, callId, {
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
                addMessage(convLocalId, {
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
                  addMessage(convLocalId, {
                    id: streamingId,
                    role: 'assistant',
                    content: '',
                    timestamp: new Date(),
                    a2ui_surface: surface,
                  });
                } else {
                  updateMessage(convLocalId, streamingId, {
                    a2ui_surface: surface,
                  });
                }
              },
            },
            // ⚠️ **中止信号递进去** ⇒ ⇒ 这一轮可以被**真的停掉**
            // ⇒ ⇒ 「停止」不是「把界面藏起来」，是**这一发真的断了**。
            { signal: abort.signal },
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
            updateMessage(convLocalId, streamingId, {
              content: finalContent,
              chatbi: chatbiPayload,
              token_stats: finalStats ?? liveStats(),
            });
          } else {
            addMessage(convLocalId, {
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
          // ⚠️ **「用户按了停止」不是错误** ⇒ ⇒ 不许落一条红色错误气泡
          // ⇒ ⇒（那会让「我按了停止」看起来像「它坏了」⇒ ⇒ 界面在说假话）。
          //
          // ⚠️ 判据：`AbortError` ＝ **我们自己叫停的**（`lib/abort.ts` 那份
          // 判别器）⇒ ⇒ 真故障（断网、超时）**照样**报错。
          if (isIntentionalAbort(error, abort.signal)) {
            stoppedRef.current = true;
            break;
          }
          lastError = error instanceof Error ? error : new Error(String(error));
          const errorStr = String(error).toLowerCase();
          const isSessionError =
            errorStr.includes('session') ||
            errorStr.includes('not found') ||
            errorStr.includes('invalid') ||
            errorStr.includes('expired') ||
            errorStr.includes('conversation');

          if (isSessionError && attempt === 0) {
            setSessionId(convLocalId, '');
            conversationId = undefined;
            continue;
          }
          break;
        }
      }

      // ⚠️ **被停止的那一轮** ⇒ ⇒ 半截回复**留着**（用户看得见它）⇒ ⇒
      // 但要**标出来**（它不是一条完整的回复）⇒ ⇒ 界面不许说它跑完了。
      if (stoppedRef.current) {
        if (streamingId) {
          updateMessage(convLocalId, streamingId, {
            stopped: true,
          });
        } else {
          addMessage(convLocalId, {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: t('conversation.stoppedEmpty'),
            timestamp: new Date(),
            stopped: true,
          });
        }
      } else {
        const errorMessage: Message = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: t('conversation.error', { error: lastError?.message || 'Unknown error' }),
          timestamp: new Date(),
        };
        addMessage(convLocalId, errorMessage);
      }
    } finally {
      turnAbortRef.current = null;
      stoppedRef.current = false;
      // ⚠️ **收口那一轮** ⇒ ⇒ 「正在回复」的灯熄灭 ⇒ ⇒ 然后**轮到队列**
      // ⇒ ⇒ 队首自动发（用户 2026-11-26 裁定：停止后自动发队首）。
      // ⚠️ **打断的那一轮不自动发** ⇒ ⇒ 新的那条优先（队列保持原顺序）。
      const drained = turnDrainsQueueRef.current
        ? finishTurn(turnStateRef.current)
        : { state: closeTurn(turnStateRef.current), next: null };
      applyTurnState(drained.state);
      // 出错的轮也算「轮末」⇒ 轨迹照喂（带 ok:false 的失败步骤）。
      flushToolTrajectory(promptText);
      if (drained.next) {
        // ⚠️ **队列里的那条现在才真的发出去**（它进队列时**没有**加过气泡）。
        await startTurn(drained.next);
      }
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  /**
   * **停止正在跑的那一轮** —— 用户按「停止」。
   *
   * ⚠️ **顺序是关键**：**先叫服务端停**（服务端要**落库** ⇒ ⇒ 模型下一轮
   * 才看得见用户问过什么）**再断本地流**。
   *
   * ⚠️ **为什么不能先断本地流**：断了 ⇒ ⇒ 连接关掉 ⇒ ⇒ 大脑那一侧的驱动
   * **被 drop** ⇒ ⇒ 它的取消令牌**没人处理** ⇒ ⇒ **不落库** ⇒ ⇒
   * 「停止」在用户那边成了，服务端那边那一轮**从对话里消失了**。
   *
   * ⚠️ **大脑取消成功 ⇒ ⇒ 那一轮自己会收口**（`RUN_FINISHED` 带
   * `outcome: cancelled`）⇒ ⇒ 本地**不必**再断流 ⇒ ⇒ 界面收到那一帧
   * 就知道「这一轮被停了」。
   *
   * ⚠️ **兜底**：大脑没响应（网络断了／它正忙）⇒ ⇒ 本地 abort
   * ⇒ ⇒ 界面**立刻**停下来（不能吊死用户）。
   */
  const stopActiveTurn = async () => {
    if (!isTurnBusy(turnStateRef.current)) return;
    applyTurnState(beginCancel(turnStateRef.current));
    const convId = conversations.find((c) => c.id === activeConversationId)?.sessionId;
    if (convId) {
      try {
        await encephalonClient.cancelAguiTurn(convId);
      } catch {
        // ⚠️ **大脑没响应不是「用户按错了」** ⇒ ⇒ 不弹红框（那会把
        // 「我按了停止」说成「它坏了」）⇒ ⇒ 走下面的本地兜底。
      }
    }
    // ⚠️ **本地兜底**：服务端那一轮要是没收口（网络／它正忙）⇒ ⇒
    // 这一发**本地断掉** ⇒ ⇒ 界面立刻停下来。
    if (isTurnBusy(turnStateRef.current)) {
      turnAbortRef.current?.abort();
    }
  };

  /**
   * **打断** —— 取消当前轮，**然后**发那条新的。
   *
   * ⚠️ **新的那条优先** ⇒ ⇒ 当前轮收口时**不**自动发队首
   * ⇒ ⇒ 队列保持原顺序（新的那条跑完之后，队首再上）。
   */
  const interruptAndStart = async (message: QueuedChatMessage) => {
    turnDrainsQueueRef.current = false;
    await stopActiveTurn();
    turnDrainsQueueRef.current = true;
    await startTurn(message);
  };

  /**
   * 队列里那条「**立即发送**」⇒ ⇒ **推入打断**（取消当前轮 → 先发它）。
   */
  const promoteQueued = async (queueId: string) => {
    const decision = decidePromote(turnStateRef.current, queueId);
    applyTurnState(decision.state);
    switch (decision.effect.kind) {
      case 'start':
        await startTurn(decision.effect.message);
        break;
      case 'cancel-then-start':
        await interruptAndStart(decision.effect.message);
        break;
      case 'not-found':
        // ⚠️ **队列里没有这一条** ⇒ ⇒ 什么都不做（不许编一条出来）。
        break;
    }
  };

  /** 队列里那条「移除」。 */
  const dropQueued = (queueId: string) => {
    applyTurnState(removeQueued(turnStateRef.current, queueId));
  };

  /** 切发送模式（排队 / 打断）。 */
  const changeSendMode = (mode: ChatSendMode) => {
    applyTurnState(setSendMode(turnStateRef.current, mode));
  };



  return (
    <div className="flex h-[calc(100vh-3rem)] overflow-hidden rounded-lg border border-border bg-card">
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
        {/* Says it out loud when this app's own encephalon face is not the
            one answering on the bound port — see src/lib/brainFace.ts. */}
        <BrainFaceBanner />
        {/* ⚠️ **写盘失败要说真话**（2026-11-27）—— 本地存储写不下 ⇒ ⇒
            内存里变了、**盘上没变** ⇒ ⇒ 用户得知道「这一轮没存下来」
            ⇒ ⇒ 不许界面装作存好了（失败长得像成功那一族）。 */}
        {persistError ? (
          <ConversationErrorBanner
            message={`${t('conversation.historyNotSaved')}：${persistError}`}
          />
        ) : null}
        {lifecycleError ? (
          <ConversationErrorBanner
            message={lifecycleError}
            kind={lifecycleErrorKind}
            asrReadiness={asrTierState}
            onNavigate={(route) => {
              // ⚠️ 跳走之前**收掉这条横幅** ⇒ ⇒ 否则旧出口留在屏上。
              showLifecycleError(null);
              navigate(route);
            }}
          />
        ) : null}
        {activeConversation ? (
          <>
            {/* ⚠️ **录音／录像那几条不是这条流** —— 能力保留，用户面不叫「会话」。 */}
            {recordingConversation ? (
              <div className="border-b border-border p-3" data-testid="chat-recording-panel">
                <RecordingPanel
                  session={recordingConversation}
                  onSessionChange={(id, updates) => updateConversation(id, updates)}
                />
              </div>
            ) : null}
            {/* 时间线顶栏 —— 标题 ＋ 多选（§5.6）。 */}
            <div
              className="flex items-center justify-between border-b border-border px-4 py-2"
              data-testid="chat-timeline-bar"
            >
              <h3 className="text-sm font-semibold text-foreground">
                {t('chatTimeline.title')}
              </h3>
              <Button
                variant={selectionMode ? 'primary' : 'ghost'}
                size="sm"
                onClick={() => {
                  setSelectionMode((v) => !v);
                  setSelectedIds([]);
                }}
                data-testid="chat-timeline-selection-toggle"
              >
                {selectionMode
                  ? t('chatTimeline.exitSelection')
                  : t('chatTimeline.selectionMode')}
              </Button>
            </div>
            <div
              ref={scrollRef}
              onScroll={handleTimelineScroll}
              className="flex flex-1 flex-col gap-4 overflow-y-auto p-6"
              data-testid="chat-timeline"
            >
              {/* 顶部状态行 —— 三态（§5.3）。 */}
              {topLine.kind === 'loading' ? (
                <div
                  className="text-center text-xs text-muted-foreground"
                  data-testid="chat-timeline-loading-older"
                >
                  {t('chatTimeline.loadingOlder')}
                </div>
              ) : null}
              {topLine.kind === 'at_top' ? (
                <div
                  className="text-center text-xs text-muted-foreground"
                  data-testid="chat-timeline-at-top"
                >
                  {t('chatTimeline.noHistory')}
                </div>
              ) : null}
              {topLine.kind === 'error' ? (
                <div
                  className="flex items-center justify-center gap-2 text-xs text-destructive"
                  data-testid="chat-timeline-load-error"
                >
                  <span>{fillCrossEndTemplate(t('chatTimeline.loadFailed'), { error: topLine.message })}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void reloadHistory()}
                    data-testid="chat-timeline-retry"
                  >
                    {t('chatTimeline.retry')}
                  </Button>
                </div>
              ) : null}
              {/* ⚠️ **空态只在「确实没有」时出现** —— 读口失败时**不许**同时说
                  「还没有聊天记录」（那＝失败长得像成功那一族，§5.3／§13.6）。 */}
              {renderItems.length === 0 && timeline.state !== 'error' ? (
                <div
                  className="flex flex-1 flex-col items-center justify-center gap-4 text-center"
                  data-testid="chat-timeline-empty"
                >
                  <div className="flex h-20 w-20 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
                    <Sparkles size={48} />
                  </div>
                  <h2 className="text-xl font-semibold text-foreground">
                    {t('chatTimeline.emptyTitle')}
                  </h2>
                  <p className="max-w-md text-sm text-muted-foreground">
                    {t('chatTimeline.emptyHint')}
                  </p>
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
                  {renderItems.map((item, messageIndex) => {
                    const msg = item.msg;
                    return (
                    <ContextMenu
                      key={item.messageId}
                      open={debugMenu?.index === messageIndex}
                      onOpenChange={(open) => {
                        if (!open) setDebugMenu(null);
                      }}
                    >
                    {/* ⚠️ 缩进刻意保持原样：这次迁移只动浮层的两条边界，
                        消息气泡体内的每一行逐字不动 ⇒ ⇒ 评审时只看得到
                        「浮层从哪儿开始、到哪儿结束」。 */}
                    <ContextMenuTrigger asChild>
                    <div
                      onContextMenu={(e) => {
                        // 右键 = 桌面端的「长按」。preventDefault 是必须的：
                        // 否则 WebView2 会盖一层系统菜单，把我们的入口挡住。
                        // ⚠️ 菜单的定位交给 Radix（它在指针处开、用浮层碰撞检测夹边）
                        // ⇒ ⇒ 这里只负责「记下是哪一条消息」。
                        e.preventDefault();
                        setDebugMenu({ index: messageIndex });
                      }}
                      data-message-id={item.messageId}
                      className={cn(
                        'flex max-w-[80%] gap-3',
                        msg.role === 'user' && 'self-end flex-row-reverse',
                        // ⚠️ **引用定位高亮**（§5.2）—— 点引用即跳到这里并高亮一下。
                        highlightId === item.messageId && 'rounded-lg ring-2 ring-primary'
                      )}
                    >
                      {/* ⚠️ **多选态**（§5.6）—— 勾选后「复制为聊天记录 JSON」。 */}
                      {selectionMode ? (
                        <input
                          type="checkbox"
                          className="mt-2 h-4 w-4 flex-shrink-0"
                          checked={selectedIds.includes(item.messageId)}
                          onChange={() => toggleSelect(item.messageId)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={t('chatTimeline.selectionMode')}
                          data-testid="chat-timeline-select"
                        />
                      ) : null}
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
                        ) : msg.role === 'assistant' &&
                          allowsProgramSurface(messageRenderTierOf(msg.id)) &&
                          looksLikeOpenUiProgram(msg.content) ? (
                          // ⚠️ **OpenUI Lang 面**（官方 @openuidev/react-lang 渲染器）
                          // ⇒ ⇒ 模型的这一轮回的是**一段程序** ⇒ ⇒ 按程序画
                          // ⇒ ⇒ 不是把程序当文字贴在气泡里。
                          //
                          // ⚠️ **判据是「第一行就是 root =」**（官方语法规则的第一条）
                          // ⇒ ⇒ **不是**「能不能解析出来」⇒ ⇒ 流式中途不会在
                          // 「文字」与「面」之间来回翻 ⇒ ⇒ 界面不会闪。
                          <OpenUiSurface
                            response={msg.content}
                            isStreaming={
                              turnState.phase === 'running' &&
                              messageIndex === activeConversation.messages.length - 1
                            }
                          />
                        ) : msg.content.trim() !== '' || !msg.a2ui_surface ? (
                          <div className={cn(
                            'whitespace-pre-wrap break-words rounded-lg px-4 py-3 text-sm leading-relaxed',
                            msg.role === 'user' ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-foreground'
                          )}>
                            {msg.content}
                          </div>
                        ) : null}
                        {/* ⚠️ **用户自己发的图**（2026-12-01）—— 发送那一刻
                          * 归档进资料库，气泡按**引用**画（字节不在消息里）
                          * ⇒ ⇒ 重开、资源页都看得见同一张。 */}
                        {msg.role === 'user' && (msg.attachments?.length ?? 0) > 0 ? (
                          <div className="flex flex-wrap gap-2" data-testid="user-attachments">
                            {msg.attachments!.map((att) => (
                              <ArtifactImageTile
                                key={att.id}
                                artifactId={att.id}
                                alt={att.name}
                                testId="user-attachment-image"
                              />
                            ))}
                          </div>
                        ) : null}
                        {msg.a2ui_surface ? (
                          // ⚠️ **面画在这条消息下面** —— 不是顶部面板、不是另开一页。
                          <A2uiOpsSurface
                            messages={msg.a2ui_surface.messages}
                            onAction={onA2uiAction}
                          />
                        ) : null}
                        <div className={cn(
                          'flex items-center gap-2 px-2 text-xs text-muted-foreground',
                          msg.role === 'user' && 'flex-row-reverse text-right'
                        )}>
                          <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          {/* ⚠️ **「已停止」** —— 这一轮是**用户按停的**。
                           * ⇒ ⇒ 它**不是**一条完整的回复 ⇒ ⇒ 必须标出来
                           * ⇒ ⇒ 否则界面会让人以为它跑完了 ⇒ ⇒ **界面在说假话**。
                           * ⚠️ 与「出错」**分开**（出错是另一条红色气泡）。 */}
                          {msg.stopped && (
                            <span
                              className="rounded bg-muted px-1.5 py-0.5 text-[10px]"
                              data-testid="message-stopped"
                              title={t('conversation.stoppedHint')}
                            >
                              {t('conversation.stopped')}
                            </span>
                          )}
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
                          {msg.role === 'assistant' && (
                            /* ⚠️ **要念什么由这一格说了算** —— OpenUI 程序
                               ⇒ ⇒ 念「人话」，不念源码（缺陷真身，2026-12-17）。 */
                            <AssistantSpeakButton content={msg.content} />
                          )}
                        </div>
                      </div>
                    </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      <ContextMenuItem
                        onSelect={() =>
                          void copyDebugJson(
                            buildChatMessageDebugJson({
                              conversation: activeConversation,
                              message: msg,
                              index: messageIndex,
                            }),
                          )
                        }
                        data-testid="conversation-copy-message-json"
                      >
                        <FileJson size={14} className="text-muted-foreground" />
                        <span className="flex-1">{t('conversation.debugJson.copyMessage')}</span>
                      </ContextMenuItem>
                      <ContextMenuItem
                        onSelect={() =>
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
                      </ContextMenuItem>
                    </ContextMenuContent>
                    </ContextMenu>
                    );
                  })}
                  {/* ⚠️ **跳到最新**（§5.4）—— 用户往上翻时浮一枚。 */}
                  <div className="sticky bottom-0 flex justify-end">
                    {showJumpToLatest ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="shadow-md"
                        onClick={jumpToLatest}
                        data-testid="chat-timeline-jump-to-latest"
                      >
                        {t('chatTimeline.jumpToLatest')}
                      </Button>
                    ) : null}
                  </div>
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




              {/* ⚠️ **问句检索那一栏**（§5.1／§5.5）—— 命中即引用；未就绪即诚实说明。 */}
              {recallState !== 'idle' ? (
                <div className="border-t border-border bg-card px-4 py-2" data-testid="chat-timeline-recall">
                  {recallState === 'pending' ? (
                    <p className="text-xs text-muted-foreground" data-testid="chat-recall-pending">
                      {t('chatTimeline.recallPending')}
                    </p>
                  ) : null}
                  {recallState === 'unavailable' ? (
                    <div className="flex flex-col gap-1" data-testid="chat-recall-unavailable">
                      <p className="text-xs text-muted-foreground">
                        {t('chatTimeline.recallUnavailable')}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t('chatTimeline.recallUnavailableHint')}
                      </p>
                      {recallError ? (
                        <p className="text-[11px] text-muted-foreground">{recallError}</p>
                      ) : null}
                    </div>
                  ) : null}
                  {recallState === 'no_match' ? (
                    <p className="text-xs text-muted-foreground" data-testid="chat-recall-no-match">
                      {t('chatTimeline.recallNoMatch')}
                    </p>
                  ) : null}
                  {recallState === 'no_history' ? (
                    <p className="text-xs text-muted-foreground" data-testid="chat-recall-no-history">
                      {t('chatTimeline.recallNoHistory')}
                    </p>
                  ) : null}
                  {recallState === 'hits' ? (
                    <div className="flex flex-col gap-2" data-testid="chat-recall-hits">
                      <p className="text-xs font-medium text-foreground">
                        {t('chatTimeline.recallHitsTitle')}
                      </p>
                      {recallDegraded.length > 0 ? (
                        <p className="text-xs text-muted-foreground" data-testid="chat-recall-degraded">
                          {t('chatTimeline.recallDegraded')}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        {recallHits.map((hit) => (
                          <button
                            key={hit.message_id}
                            type="button"
                            className="rounded-md border border-border bg-muted px-2 py-1 text-left text-xs text-foreground hover:bg-accent"
                            onClick={() => void locateMessage(hit.message_id)}
                            data-testid="chat-recall-hit"
                          >
                            <span className="mr-1 text-muted-foreground">
                              {new Date(hit.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            <span>{hitSnippet(hit)}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {recallNotice ? (
                    <p className="text-xs text-muted-foreground" data-testid="chat-recall-notice">
                      {recallNotice}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {copyNotice ? (
                <p
                  className="px-4 py-1 text-xs text-muted-foreground"
                  data-testid="chat-timeline-copy-notice"
                >
                  {copyNotice}
                </p>
              ) : null}
              {selectionMode ? (
                <div
                  className="flex items-center justify-between border-t border-border bg-card px-4 py-2"
                  data-testid="chat-timeline-selection-bar"
                >
                  <span className="text-xs text-muted-foreground">
                    {fillCrossEndTemplate(t('chatTimeline.selectionCount'), { count: selectedIds.length })}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={selectedIds.length === 0}
                      onClick={() => void copySelectionJson()}
                      data-testid="chat-timeline-copy-selection"
                    >
                      {t('chatTimeline.copySelectionJson')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setSelectionMode(false);
                        setSelectedIds([]);
                      }}
                      data-testid="chat-timeline-exit-selection"
                    >
                      {t('chatTimeline.exitSelection')}
                    </Button>
                  </div>
                </div>
              ) : null}
            <div className="border-t border-border bg-card p-4">
              {/* ⚠️ **排队中**的那几条 —— 用户看得见「我那句在等」。
               *
               * ⚠️ **为什么排在输入区上面**：它们**还没发出去** ⇒ ⇒ 不在
               * 消息流里（消息流＝已经说出口的话）⇒ ⇒ 摆在这儿。
               *
               * ⚠️ **每条带「立即发送」** ⇒ ⇒ 点了就**推入打断**
               * （取消当前轮 → 先发它）⇒ ⇒ 与移动端**同口径**。
               */}
              {turnState.queue.length > 0 && (
                <div className="mb-2 flex flex-col gap-1" data-testid="chat-queue">
                  {turnState.queue.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm"
                      data-testid="chat-queue-item"
                    >
                      <span className="flex-1 truncate text-muted-foreground">{item.text}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {t('conversation.queued')}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          void promoteQueued(item.id);
                        }}
                        title={t('conversation.sendNow')}
                      >
                        {t('conversation.sendNow')}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => dropQueued(item.id)}
                        aria-label={t('conversation.removeFromQueue')}
                        title={t('conversation.removeFromQueue')}
                      >
                        <X size={14} />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              {/* ⚠️ **发送模式**（排队 / 打断）—— **只在有轮次在飞时出现**。
               *
               * ⚠️ **为什么要有这一格**：等待期再发一条，**走哪条路**是
               * 用户的决定 ⇒ ⇒ 「排队」不丢消息、「打断」立刻插话 ⇒ ⇒
               * 两个都得有 ⇒ ⇒ 而**默认是排队**（误触不会掐掉正在跑的推理）。
               */}
              {isLoading && (
                <div className="mb-2 flex items-center gap-2" data-testid="chat-send-mode">
                  <span className="text-xs text-muted-foreground">
                    {t('conversation.sendModeLabel')}
                  </span>
                  {(['queue', 'interrupt'] as ChatSendMode[]).map((mode) => (
                    <Button
                      key={mode}
                      size="sm"
                      variant={turnState.mode === mode ? 'primary' : 'ghost'}
                      onClick={() => changeSendMode(mode)}
                      title={t(`conversation.sendMode.${mode}Hint`)}
                    >
                      {t(`conversation.sendMode.${mode}`)}
                    </Button>
                  ))}
                </div>
              )}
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
                  onError={(error, kind) => showLifecycleError(error, kind)}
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
                                {/* ⚠️ **渲染档芯片**（2026-12-23 桌面端默认渲染档那一刀）——
                  * 这一枚显示**当前生效的那一档**（临时覆盖 > 设置里的默认档）
                  * ⇒ ⇒ 点开可以**临时覆盖**（只影响后续消息）。
                  * ⚠️ **默认 auto** ⇒ ⇒ 普通对话**一个字都不受影响**。
                  * ⚠️ openui 档时模型回的是**一段程序** ⇒ ⇒ 那一轮画成面。 */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant={effectiveTier === 'auto' ? 'ghost' : 'primary'}
                      size="sm"
                      icon={<Sparkles size={18} />}
                      disabled={isLoading}
                      aria-label={t('conversation.renderTierLabel')}
                      title={t('conversation.renderTierHint')}
                      data-testid="conversation-render-tier"
                      data-tier={effectiveTier}
                      data-overridden={renderTierOverride !== null ? 'true' : 'false'}
                    />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuLabel>{t('conversation.renderTierMenuLabel')}</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={effectiveTier}
                      onValueChange={(next) => setRenderTierOverride(normalizeRenderTier(next))}
                    >
                      <DropdownMenuRadioItem value="auto">
                        {t('conversation.renderTierAuto')}
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="openui">
                        {t('conversation.renderTierOpenui')}
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="text">
                        {t('conversation.renderTierText')}
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => setRenderTierOverride(null)}>
                      {t('conversation.renderTierFollowDefault')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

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
                  onError={(error, kind) => {
                    // ⚠️ **失败要说给用户听** —— 以前只 `console.error`
                    // ⇒ ⇒ 界面**一声不吭**（失败长得像成功）
                    // ⇒ ⇒ 现在摆到**用户看得见**的那条横幅上。
                    // ⚠️ **归因也跟着走** ⇒ ⇒ 「没装引擎」那一族才有出口。
                    showLifecycleError(error, kind);
                    console.error('Voice error:', error);
                  }}
                  disabled={isLoading}
                />
                {/* ⚠️ **发送 / 停止** —— **同一个位置**，按状态换。
                 *
                 * ⚠️ **等待回复时那个钮是「停止」** ⇒ ⇒ 不是把钮禁了
                 * ⇒ ⇒ 用户想停**停得掉**（以前**整条路都停不掉**）。
                 * ⚠️ **「正在取消…」那一格也要有话说** ⇒ ⇒ 取消要等大脑
                 * 收口并落库（几百毫秒）⇒ ⇒ 不说 ⇒ ⇒ 看起来像「按了没反应」。
                 */}
                {turnState.phase === 'running' ? (
                  <Button
                    variant="primary"
                    icon={<Square size={18} />}
                    onClick={() => {
                      void stopActiveTurn();
                    }}
                    title={t('conversation.stopGenerating')}
                  >
                    {t('conversation.stop')}
                  </Button>
                ) : turnState.phase === 'cancelling' ? (
                  <Button variant="primary" disabled title={t('conversation.cancelling')}>
                    {t('conversation.cancelling')}
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    icon={<Send size={18} />}
                    onClick={() => {
                      void handleSendMessage();
                    }}
                    disabled={!input.trim() && stagedImages.length === 0}
                  />
                )}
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
              <p className="mt-2 text-center text-xs text-muted-foreground" data-testid="chat-timeline-ask-hint">
                {t('chatTimeline.askHint')}
              </p>
              <p className="mt-2 text-center text-xs text-muted-foreground">
                {t('conversation.pressEnter')}, {t('conversation.shiftEnterForNewLine')}
              </p>
            </div>
          </>
        ) : (
          <div
            className="flex flex-1 flex-col items-center justify-center gap-4 text-muted-foreground"
            data-testid="chat-timeline-empty"
          >
            <MessageSquare size={64} className="opacity-50" />
            <h3 className="text-lg font-medium text-foreground">
              {t('chatTimeline.emptyTitle')}
            </h3>
            <p className="max-w-md text-sm text-muted-foreground">
              {t('chatTimeline.emptyHint')}
            </p>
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
          ⚠️ **浮层本体已搬进每条消息的 Radix `ContextMenu`**（见上面的 map）：
          定位／翻转／视口碰撞／点外关闭全部交给组件库 ⇒ ⇒ 不再手搓
          `Math.min(x, window.innerWidth - 248)` 那套夹取，也不再需要那块
          全屏背板。Esc / 滚动关闭仍由上面的 effect 负责（受控 open）。 */}
      {/* 复制结果 —— 成功与失败都出声（失败静默＝复制成功的假象）。 */}
      {debugNotice && (
        <div
          role="status"
          className={cn(
            // ⚠️ 投影走 `overlay-surface`（styles/overlays.css ① —— 全仓唯一出处）
            'overlay-surface fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-md px-3 py-2 text-xs',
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
