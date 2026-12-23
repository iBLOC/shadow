import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:logging/logging.dart';

import '../tts_engine.dart';
import '../chat_turn_control.dart';
import '../multimodal/multimodal.dart';
import '../services/brain/brain_face_client.dart';
import '../services/encephalon/encephalon_client.dart';
import '../services/conversation_media.dart';
import '../services/client_tools/client_tool_registry.dart';
import '../services/chat_background_service.dart';
import '../agui/agui_bridge.dart';
import '../agui/agui_client.dart';
import '../agui/agui_device_tool.dart';
import '../agui/agui_driver.dart';
import '../agui/agui_tool_outcome_gate.dart';
import '../agui/agui_types.dart';
import '../agui/lobe_tool_result.dart';
import '../services/weather/weather_client.dart';
import '../services/documents/documents_client.dart';
import '../services/prefrontal_client.dart';
import '../services/capabilities/capability.dart';
import '../services/capabilities/capability_declaration.dart';
import '../services/capabilities/sensitive_packages.dart';
import '../services/database/app_settings.dart';
import '../services/openui/openui_program.dart';
import '../services/openui/openui_speech.dart';
import '../services/visual_snapshot_capture.dart';
import '../utils/chat_quote.dart';
import 'capability_policy_provider.dart';
import 'conversation_mode_provider.dart';
import 'a2ui_provider.dart';
import 'encephalon_provider.dart';
import 'shadow_name_provider.dart';
import '../services/encephalon/encephalon_mobile_provider.dart';
import 'brain_model_source_provider.dart';
import 'render_tier.dart';
import 'theme_provider.dart';
import '../l10n/current_l10n.dart';
import '../agents/main_agent/main_agent_prompt.dart';
import '../agents/providers/agent_provider.dart';

/// 兜底的档位：**每次询问**。
///
/// ⚠️ 策略提供者没注入时用它 ⇒ ⇒ 默认最保守（fail-closed）。
AuthorizationMode alwaysAskCapability(Capability capability) =>
    AuthorizationMode.askEveryTime;

/// 「意图签名」：把用户指令规范化成检索键（learner 按它把相似轮次
/// 分组、再蒸馏成 flow 草稿）。
///
/// ⚠️ 规则刻意**笨**：去空白与标点、小写、截前 40 字符 ——
/// **确定性比聪明重要**（同一句话两次必须得到同一个键；
/// 签名错了顶多分组不准，不会错动作）。
String intentSignatureOf(String? input) {
  if (input == null) return '';
  final flattened = input
      .toLowerCase()
      .replaceAll(RegExp(r'[\s，。！？、,.!?;；:："\u300c\u300d()（）]+'), '');
  if (flattened.isEmpty) return '';
  return flattened.length > 40 ? flattened.substring(0, 40) : flattened;
}

/// 每条助手回复的**客户端侧** token 读数（与桌面端 `src/lib/tokenStats.ts`
/// 同一条口径 —— 两端数字必须能对上）。
///
/// ⚠️ 大脑的流**不回传 usage**（客户端 `StreamEvent` 与服务端 SSE 形状里
/// 都没有这个字段）⇒ 总量只能**估算**：CJK 字形在 BPE 下约 1 token/字，
/// 拉丁文本平均约 4 字符/token。
class MessageTokenStats {
  /// 估算的 token 数（见 [estimateTokens]）。
  final int tokens;

  /// 流式窗口的墙钟时长（首个 delta → 完成），毫秒。
  final int durationMs;

  /// tokens / (durationMs / 1000)；没流过（窗口为 0）时为 0。
  final double tokensPerSecond;

  const MessageTokenStats({
    required this.tokens,
    required this.durationMs,
    required this.tokensPerSecond,
  });
}

/// 粗略的客户端 token 估算器 —— 与桌面端 `estimateTokens` **逐字同源**
/// （同一组码位区间、同一个 ceil 口径），两端显示的总量才不会分叉。
int estimateTokens(String text) {
  if (text.isEmpty) return 0;
  var cjk = 0;
  var other = 0;
  for (final cp in text.runes) {
    if (_isCjkCodePoint(cp)) {
      cjk++;
    } else {
      other++;
    }
  }
  if (cjk == 0 && other == 0) return 0;
  final total = cjk + (other + 3) ~/ 4; // ceil(other / 4)
  return total < 1 ? 1 : total;
}

bool _isCjkCodePoint(int cp) {
  return (cp >= 0x4e00 && cp <= 0x9fff) || // CJK 统一表意文字
      (cp >= 0x3400 && cp <= 0x4dbf) || // CJK 扩展 A
      (cp >= 0x3040 && cp <= 0x30ff) || // 平假名＋片假名
      (cp >= 0xac00 && cp <= 0xd7af) || // 谚文音节
      (cp >= 0x3000 && cp <= 0x303f) || // CJK 标点
      (cp >= 0xff00 && cp <= 0xffef); // 全角形式
}

/// 由回复文本与它的流式窗口组装读数 —— 与桌面端 `computeTokenStats` 同一条
/// 口径：[startedAt] 应当是**首个 delta 到达**（回落请求起点），速度反映的
/// 是**生成**而不是排队。
MessageTokenStats computeTokenStats(
  String text,
  DateTime startedAt,
  DateTime endedAt,
) {
  final tokens = estimateTokens(text);
  final raw = endedAt.difference(startedAt).inMilliseconds;
  final durationMs = raw < 0 ? 0 : raw;
  final seconds = durationMs / 1000;
  final tokensPerSecond = seconds > 0 ? tokens / seconds : 0.0;
  return MessageTokenStats(
    tokens: tokens,
    durationMs: durationMs,
    tokensPerSecond: tokensPerSecond,
  );
}

/// Chat message model for the UI
class ChatMessageModel {
  final String content;
  final ChatRole role;
  final String? attachmentPath;
  final MultimodalInputType? attachmentType;

  /// 这条消息其实是**一张工具调用卡片**（不是文字气泡）。
  ///
  /// 大脑让客户端干活时（换主题之类），对话流里插入一条 `role=assistant`
  /// 但 `content` 为空、带着 [toolCall] 的消息 —— UI 渲染成卡片。
  final ToolCallModel? toolCall;

  /// 这条消息**落进对话流**的时刻（卡片下方显示 HH:mm）。
  /// 客户端现发时是落笔那一刻；从服务端历史切进来时是大脑记的那份。
  final DateTime? createdAt;

  /// 助手回复的 token 读数。⚠️ 只有**经这条链路流式生成**的回复才有 ——
  /// 服务端历史没有这份读数 ⇒ 那些卡片下方只有时间，**不编数字**。
  final MessageTokenStats? tokenStats;

  /// 这条回复**因为设备「该安静」而没朗读**（音量 0 ／ 静音档 ／ 振动档
  /// ／ 勿扰）⇒ ⇒ 气泡旁给一个「**仍要朗读**」开关。
  ///
  /// ⚠️ **跳过 ≠ 失败** ⇒ ⇒ 不走失败横幅（那是「TTS 坏了」那一套）⇒ ⇒
  /// 就地一行提示 ＋ 一个开关 ⇒ ⇒ 用户执意要听就能点（2026-11-16 用户原话：
  /// 「回复的时候给个开关提示如果用户执意要打开也可以打开」）。
  final bool ttsSkipped;

  /// 跳过的**原因**（原话，不重包）⇒ ⇒ 界面能说清「为什么没声」。
  final String? ttsSkipReason;

  /// 这条消息里**画出来的那块 A2UI 面**（surface id 列表）。
  ///
  /// ⚠️ **AG-UI 承载**的那条路：大脑在 AG-UI 流里发官方
  /// `ACTIVITY_SNAPSHOT` ⇒ ⇒ ops 喂进 processor ⇒ ⇒ surface 才存在
  /// ⇒ ⇒ 这里才有 id ⇒ ⇒ 界面才画得出（没有 id ⇒ 界面上什么都没有）。
  final List<String> a2uiSurfaceIds;

  /// ⚠️ **这一轮被用户按停了**（不是出错）。
  ///
  /// ⚠️ **为什么要有这一格**：停止之后半截回复**留着**（用户看得见它）⇒ ⇒
  /// 但要**标出来** ⇒ ⇒ 否则界面会让人以为它**跑完了** ⇒ ⇒ **界面在说假话**。
  ///
  /// ⚠️ 与「出错」**分开**：出错是**另一条**系统气泡；「按停」是**这一条
  /// 回复自己**带一个「已停止」的标。
  final bool stopped;

  /// 这一条**用户消息**带的图，在资料库里的 artifactId（归档之后）。
  ///
  /// ⚠️ 归档发生在**发出去那一刻** ⇒ ⇒ 「所有聊天图片都归档」；这一格让
  /// 当前会话里的气泡能按引用画（字节不在消息里）。⚠️ 从服务端历史重建
  /// 的旧轮**没有**这一格（大脑的会话轮只存文本）⇒ ⇒ 那一格仍欠（见台账）。
  final List<String> artifactIds;

  /// ⚠️ 这一条是**「主动消息」**（前额叶评估通过 ⇒ ⇒ 影**主动**开口说的）。
  ///
  /// ⚠️ **为什么要单独一格**：主动消息**不是**对用户那句话的回复 ⇒ ⇒ 若与
  /// 普通助手回复长得一模一样 ⇒ ⇒ 用户会以为「影在回答我刚才那句」⇒ ⇒
  /// **界面在说假话** ⇒ ⇒ 界面上给它**一个标**（「主动消息」）。
  final bool proactive;

  ChatMessageModel(
    this.content,
    this.role, {
    this.attachmentPath,
    this.attachmentType,
    this.toolCall,
    this.createdAt,
    this.tokenStats,
    this.ttsSkipped = false,
    this.ttsSkipReason,
    this.a2uiSurfaceIds = const <String>[],
    this.stopped = false,
    this.artifactIds = const <String>[],
    this.proactive = false,
  });

  /// 复制一份（改其中一格）⇒ ⇒ 标记「已跳过」时**不动**其它字段。
  ChatMessageModel copyWith({
    String? content,
    ChatRole? role,
    bool? ttsSkipped,
    String? ttsSkipReason,
    List<String>? a2uiSurfaceIds,
    bool? stopped,
    bool? proactive,
  }) {
    return ChatMessageModel(
      content ?? this.content,
      role ?? this.role,
      attachmentPath: attachmentPath,
      attachmentType: attachmentType,
      toolCall: toolCall,
      createdAt: createdAt,
      tokenStats: tokenStats,
      ttsSkipped: ttsSkipped ?? this.ttsSkipped,
      ttsSkipReason: ttsSkipReason ?? this.ttsSkipReason,
      a2uiSurfaceIds: a2uiSurfaceIds ?? this.a2uiSurfaceIds,
      stopped: stopped ?? this.stopped,
      artifactIds: artifactIds,
      proactive: proactive ?? this.proactive,
    );
  }
}

enum ChatRole { user, assistant, system }

/// 长按气泡 ⇒ ⇒ **引用**到输入框：**待引用的那一条**。
///
/// ⚠️ 它是**草稿态**，**不是**对话历史 ⇒ ⇒ 发出去就没了（用完即清）。
class QuotedMessage {
  /// 被引的是**谁**说的（决定引用条上写「你的消息」还是「助手的回复」）。
  final ChatRole role;

  /// 被引那条的**原文**（截断前 —— 片段是显示与发送时才截的）。
  final String text;

  /// 它在会话里的第几条。
  final int index;

  const QuotedMessage({
    required this.role,
    required this.text,
    required this.index,
  });
}

/// L10n keys for provider messages (resolved in UI with AppLocalizations).
enum ChatStateL10nKey {
  errorGeneric,

  /// **一份附件发不出去**（读不出／这一档还没接／太大／张数超了）。
  ///
  /// ⚠️ 为什么只有这一个 key（以前有「附件不可用」那一个）：附件这一刀
  /// **通了**（图片／纯文本／PDF／wav/mp3 都会真发）⇒ ⇒ 「不可用」现在
  /// **只**适用于**还没接的那一档** ⇒ ⇒ 而「发不出去」是**完全不同**的
  /// 失败 ⇒ ⇒ 两者用**同一个带 reason 的键**就能说清 ⇒ ⇒ **不拆成两句**
  /// ⇒ ⇒ 用户看到的横幅**带原因**（「unsupported file type: .mp4」／
  /// 「file is too large …」）⇒ ⇒ 用户能做的事（换一份／转成 PDF／别发
  /// 这么大）就分得出来了。
  errorAttachmentFailed,

  /// **大脑还没就绪**（用户在大脑启动完成前发了消息；或大脑被手动停着）。
  ///
  /// ⚠️ **这不是「掩盖失败」**：请求真的失败了，横幅照样是红横幅 ——
  /// 但文案**点名真因**（「大脑还在启动/已被停止」）而不是甩一段裸的
  /// `SocketException: Connection refused` ⇒ ⇒ 用户知道该做的事是
  /// 「稍等再试」，而不是以为 App 坏了。判断条件见
  /// [`ChatNotifier._brainRunningProvider`] 的注入点：**大脑没在跑 ＋
  /// 失败是连接形状**才落这一档；大脑在跑时的失败照旧报原文。
  errorBrainNotReady,

  /// **会话没建起来**（2026-12-03）—— 大脑那一步（`POST /shadow/v1/conversations`）
  ///   失败 ⇒ ⇒ 界面**按族分因**（大脑那枚**数字码**）⇒ ⇒ 「没配」「不成立」
  ///   「重了」「坏了」在聊天这一格**分得开**。
  ///
  /// ⚠️ **以前这一格只有单元级读数** —— `ConversationModeNotifier.connect()`
  ///   那条路在移动端**没有任何调用点** ⇒ ⇒ 「会话创建失败」在真机上**走不到**
  ///   ⇒ ⇒ 失败长得像成功（用户只看到一句笼统的 `Error: …`）。
  ///   ⇒ ⇒ 现在挂在**真在跑**的那一跳上（`createConversation`）。
  errorSessionCreateFailed,
}

/// 那次失败的**机器码**（大脑那枚**数字码**）—— **只从错误对象上取**。
///
/// ⚠️ **不从文案里猜** ⇒ ⇒ 换个文案就失效那一族，不会发生在这一刀。
/// ⚠️ 非那一类异常 ⇒ ⇒ `null`（**不编**）—— 「解不出」与「机器码是 0」
///   是**两件事**（大脑的码从 4000 起）。
int? chatErrorCodeOf(Object e) =>
    e is EncephalonException ? e.code : null;

/// 这一轮失败在**哪一步**。
///
/// ⚠️ **为什么要有它** —— 「会话创建失败」与「这一轮生成失败」是**两件事**
///   ⇒ ⇒ 界面要说得清是**哪一步** ⇒ ⇒ 而**码**说得出「为什么」。
enum ChatTurnFailureStage { createConversation }

/// Chat state
class ChatState {
  final List<ChatMessageModel> messages;
  final String? errorMessage;
  final ChatStateL10nKey? errorMessageL10nKey;
  final String? errorMessageArg;

  /// 那次失败的**机器码**（大脑那枚**数字码**）—— 界面**按族分因**用。
  ///
  /// ⚠️ **并列字段**（不替换 `errorMessage`）⇒ ⇒ 既有读法全不受影响。
  /// ⚠️ 解不出 ⇒ ⇒ `null`（**不编码**）⇒ ⇒ 「没有机器码」与「机器码是 0」
  ///   是**两件事**（大脑的码从 4000 起）。
  final int? errorCode;
  final bool isRecordingAudio;
  final List<MultimodalInput> attachments;

  /// ⚠️ **这里以前还有一个 `voiceState`** —— 一个**全仓没人写、没人读**的
  /// 死字段 ⇒ ⇒ 它与 `ConversationState.voiceState` **同名同义** ⇒ ⇒ 两份
  /// 实现 ⇒ ⇒ 删掉（2026-11-23）⇒ ⇒ 长对话的阶段面**只有一处**：
  /// `ConversationState.voiceState`（那是**形态**的owner ⇒ ⇒ 对话形态与
  /// 它的阶段放在一起）。
  ///
  /// ⚠️ 「录音中」那一格的真相**仍然是这里**（`isRecordingAudio`）——
  /// 麦克风开没开是**录音器**的事实，不是**形态**的事实 ⇒ ⇒ 两件事各有一个
  /// 真源。
  final String streamingText;
  final String? sessionId;

  /// 当前会话的**叶区名**（大脑的 ~agent~）。
  ///
  /// ⚠️ 它只是**副标签** —— 会话的「身份」是标题（从
  /// ~messages~ 派生，见 ~lib/utils/conversation_title.dart~），
  /// 大脑那份数据里**没有标题字段**。
  final String? activeConversationAgent;

  /// **切会话失败**时记下打不开的是**哪一条**（会话 id）。
  ///
  /// ⚠️ 它同时是**闸门**：非空 ⇒ ~canChat~ 为假 ⇒ ⇒ 切失败之后
  /// **不许再往别的会话里写消息** ⇒ ⇒ 否则用户以为自己在 B、
  /// 消息却落进 A ⇒ ⇒ **消息落错会话**（它看起来是成功的 ⇒ 比
  /// 「发不出去」严重得多）。
  final String? failedSwitchSessionId;

  /// **待引用**的那一条（长按气泡 ⇒ ⇒ 引用到输入框）。
  ///
  /// ⚠️ 它是**草稿**，不是历史 ⇒ ⇒ 一次发送就**用掉**（见
  /// [_sendToEncephalon] 里那一格）⇒ ⇒ 否则下一句普通发言也会带着它。
  final QuotedMessage? quotedMessage;

  /// **默认渲染档**（设置页「外观」组那一行）—— **落盘**在既有
  /// `app_settings` 表 ⇒ ⇒ 重启后这一档还在。
  ///
  /// ⚠️ **零数据模型改动** —— 消息里**不记**「当时那一档」⇒ ⇒ 切档
  /// **只影响后续消息**（已经在列表里的那些不改观感）。
  final RenderTier defaultTier;

  /// **对话内的临时覆盖**（那枚芯片）—— **内存态**（不落盘）。
  ///
  /// ⚠️ **覆盖优先于默认档**（对话内临时芯片 ＞ 设置里的默认档）。
  final RenderTier? renderTierOverride;

  /// **有效档** ＝ 临时覆盖 ?? 默认档。
  RenderTier get renderTier => renderTierOverride ?? defaultTier;

  /// **这一轮要不要注入 OpenUI 程序** —— 只有 `openui` 档注入。
  ///
  /// ⚠️ `auto` ＝ **今天的行为**（不注入 ⇒ ⇒ 普通对话一个字都不受影响）。
  ///
  /// ⚠️ **它现在是派生量**（默认档落盘 ＋ 临时覆盖）⇒ ⇒ 不再是「活在一格
  /// 内存里、重启即丢」的开关。
  bool get openUiMode => renderTier == RenderTier.openui;

  /// **程序要不要当原文显示**（`text` 档的旁路）。
  bool get renderProgramsAsText => renderTier == RenderTier.text;

  /// **一轮对话的控制面**（`lib/chat_turn_control.dart` 那份状态机）。
  ///
  /// ⚠️ **为什么不再是一个 `isLoading` 布尔**：那个布尔**只**表示
  /// 「有一轮在飞」⇒ ⇒ ① 等待期**发不了**下一条（而且是**静默丢**——
  /// `generateResponse` 里 `if (state.isLoading) return;` ⇒ ⇒ 用户按了
  /// 发送**什么都不发生**）⇒ ⇒ ② 说不出「排队中」还是「在飞」⇒ ⇒
  /// 界面没法告诉用户「你那句在等」。
  ///
  /// ⇒ ⇒ 现在**唯一**的真相源是这一份 ⇒ ⇒ 「在飞」是它的**派生**
  /// ⇒ ⇒ 不可能再分叉（桌面端那份**逐字同口径**）。
  final ChatTurnState turn;

  /// 用户选的发送模式（排队 / 打断）—— **默认排队**。
  ///
  /// ⚠️ **为什么默认是排队**：安全默认 —— 用户**按了发送就该有反应**，
  /// 而「打断」会掐掉正在跑的推理 ⇒ ⇒ 那是**要显式选的**动作。
  ChatSendMode get sendMode => turn.mode;

  /// **排队中**的消息（有序）⇒ ⇒ 队首先发。
  List<QueuedChatMessage> get pendingQueue => turn.queue;

  /// **有没有轮次在飞** —— **派生**自 [turn]（不再有第二个真相源）。
  bool get isLoading => turn.phase != ChatTurnPhase.idle;

  const ChatState({
    this.messages = const [],
    this.errorMessage,
    this.errorMessageL10nKey,
    this.errorMessageArg,
    this.errorCode,
    this.isRecordingAudio = false,
    this.attachments = const [],
    this.streamingText = '',
    this.sessionId,
    this.activeConversationAgent,
    this.failedSwitchSessionId,
    this.quotedMessage,
    this.defaultTier = defaultRenderTier,
    this.renderTierOverride,
    this.turn = const ChatTurnState(
      mode: ChatSendMode.queue,
      phase: ChatTurnPhase.idle,
      queue: <QueuedChatMessage>[],
      activeId: null,
    ),
  });

  /// 能不能发消息。
  ///
  /// 移动端**只有大脑一条链路**（`/shadow/v1/*` → 嵌入式大脑 → 大脑 → 叶区），
  /// 本地 LiteRT 已下线 ⇒ 没有任何「本地引擎就绪」的前置条件。
  ///
  /// ⚠️ 这里**曾经**是 `isInitialized || isLitertReady || mode == ChatMode.off`
  /// —— 前两个都是**本地引擎**的状态 ⇒ 没装本地模型的设备上**输入框整个
  /// 是禁用的**，移动端对话页一条消息都发不出去（`425e666` 修过一次）。
  /// ⇒ ⇒ **别再拿「本地引擎状态」当可用性判据**。
  ///
  /// ✅ 现在只剩**一个**前置条件：**当前会话的身份是确定的**
  /// ⇒ ⇒ 判据 = 「上一次切会话**没有失败**」。
  ///
  /// ⚠️ 为什么切失败就不许写：切失败 ⇒ **没有换会话**（界面上的还是
  /// 上一条）⇒ ⇒ 而用户以为他已经换过去了 ⇒ ⇒ 再写下去，消息会落进
  /// **另一条**会话 ⇒ ⇒ **消息落错会话**（它看起来是成功的）。
  /// ⇒ ⇒ 用户明确「关掉错误横幅」= 接受留在当前这条 ⇒ 那时闸门打开
  /// （见 `clearError()`）。
  bool get canChat => failedSwitchSessionId == null;

  static const _omit = _CopyWithOmit();

  ChatState copyWith({
    List<ChatMessageModel>? messages,
    Object? errorMessage = _omit,
    Object? errorMessageL10nKey = _omit,
    Object? errorMessageArg = _omit,
    Object? errorCode = _omit,
    bool? isRecordingAudio,
    List<MultimodalInput>? attachments,
    String? streamingText,
    // ⚠️ 用哨兵才能把它**置空** —— 「草稿会话」（还没在大脑建）就是
    // 「没有 session id」⇒ ⇒ 而 `sessionId ?? this.sessionId` 永远清不掉。
    Object? sessionId = _omit,
    Object? activeConversationAgent = _omit,
    Object? failedSwitchSessionId = _omit,
    Object? quotedMessage = _omit,
    RenderTier? defaultTier,
    Object? renderTierOverride = _omit,
    ChatTurnState? turn,
  }) {
    final explicitError = !identical(errorMessage, _omit);
    final clearError = explicitError && errorMessage == null;
    return ChatState(
      messages: messages ?? this.messages,
      errorMessage: explicitError ? errorMessage as String? : this.errorMessage,
      errorMessageL10nKey: clearError
          ? null
          : (identical(errorMessageL10nKey, _omit)
                ? this.errorMessageL10nKey
                : errorMessageL10nKey as ChatStateL10nKey?),
      errorMessageArg: clearError
          ? null
          : (identical(errorMessageArg, _omit)
                ? this.errorMessageArg
                : errorMessageArg as String?),
      // ⚠️ **码跟着错误一起清** —— 一次**新**失败不许带着**旧**码
      //   ⇒ ⇒ 否则界面会拿旧码说新错的因（说错因）。
      errorCode: clearError
          ? null
          : (identical(errorCode, _omit)
                ? this.errorCode
                : errorCode as int?),
      isRecordingAudio: isRecordingAudio ?? this.isRecordingAudio,
      attachments: attachments ?? this.attachments,
      streamingText: streamingText ?? this.streamingText,
      sessionId: identical(sessionId, _omit)
          ? this.sessionId
          : sessionId as String?,
      activeConversationAgent: identical(activeConversationAgent, _omit)
          ? this.activeConversationAgent
          : activeConversationAgent as String?,
      failedSwitchSessionId: identical(failedSwitchSessionId, _omit)
          ? this.failedSwitchSessionId
          : failedSwitchSessionId as String?,
      quotedMessage: identical(quotedMessage, _omit)
          ? this.quotedMessage
          : quotedMessage as QuotedMessage?,
      defaultTier: defaultTier ?? this.defaultTier,
      renderTierOverride: identical(renderTierOverride, _omit)
          ? this.renderTierOverride
          : renderTierOverride as RenderTier?,
      turn: turn ?? this.turn,
    );
  }
}

class _CopyWithOmit {
  const _CopyWithOmit();
}

/// 等用户点头的一次工具调用。
class _PendingToolCall {
  final String sessionId;
  final ToolCallModel model;
  final ClientTool tool;

  const _PendingToolCall({
    required this.sessionId,
    required this.model,
    required this.tool,
  });
}

/// 没有配置人设时的取值。
///
/// 具名函数而不是闭包字面量 —— 初始化列表里的 `() => null` 会被 Dart
/// 当成构造器体（`=>` 在初始化列表里有别的含义），解析直接炸。
String? noSystemPrompt() => null;

/// Chat notifier
class ChatNotifier extends StateNotifier<ChatState> {
  static final _log = Logger('ChatNotifier');

  final TtsEngine _ttsEngine;

  /// 大脑 client —— 对话走**脑面方言**（`/shadow/v1/conversations`），
  /// 与桌面端同一条链路，也正是嵌入式大脑挂起来的那条面。
  ///
  /// 之前这里用的是 `PrefrontalClient`（前额叶方言：
  /// `/api/sessions` + `/hippocampus/api/sessions`）—— 那条路在
  /// 「改嵌大脑」之后不存在了：脑面是 `/shadow/v1/*`。
  final EncephalonClient _encephalonClient;
  /// **多模态输入管理器** —— **可注入**（判据能塞一个假的进来 ⇒ ⇒ 不用
  /// 真去碰麦克风权限／录音那一族平台通道 ⇒ ⇒ 那一格才测得到）。
  final MultimodalInputManager _multimodalManager;

  /// 聊天图片归档（可空 ⇒ 没接线就不归档，**如实降级**）。
  final Future<String?> Function({
    required String name,
    required Uint8List bytes,
    required String mime,
  })?
  _archiveChatImage;

  /// 人设提示词 —— 随**会话创建**送进大脑（`createConversation({ system })`）。
  ///
  /// 大脑把它记进会话记录并转发给叶区，模型才真的按这个人设说话。
  /// 用函数而不是值：提示词设置页改了人设之后，**下一个**会话就用新的，
  /// 而不必重建整个 ChatNotifier（那会把当前对话冲掉）。
  final String? Function() _systemPromptProvider;

  /// 客户端工具注册表 —— 大脑让**这台设备**干的活（换主题之类）。
  ///
  /// 与大脑本地工具的分工：大脑本地工具改大脑自己的状态，客户端工具
  /// 改**用户眼前这台设备**的状态。
  final ClientToolRegistry _clientTools;

  /// 某个能力**当前**的授权档位（每次询问 / 完全访问）。
  ///
  /// ⚠️ 用**函数**而不是值 —— 档位是运行时可改的（用户在设置里改）
  /// ⇒ ⇒ 每次工具调用时才读 ⇒ ⇒ 改完立刻生效，不用重建 ChatNotifier。
  ///
  /// ⚠️ 没注入 ⇒ 一律「每次询问」（fail-closed）。
  final AuthorizationMode Function(Capability capability) _capabilityModeFor;

  /// 等用户点头的工具调用（调用 id → 这次调用的上下文）。
  ///
  /// 用户点「允许」之后要能接着执行 ⇒ 光有卡片不够，得把
  /// 「会话 id + 参数 + 工具」一起留着。
  final Map<String, _PendingToolCall> _pendingToolCalls = {};

  /// **AG-UI 那一路的审批等号**（调用 id → 等结果的 Completer）。
  ///
  /// ⚠️ AG-UI 路大脑**不等**设备 ⇒ ⇒ 工具结果要**随下一次请求**带回去
  /// ⇒ ⇒ driver 会 `await` 这一格 ⇒ ⇒ 用户点「允许」之前就挂在这儿。
  final Map<String, Completer<AguiToolOutcome>> _aguiApprovals = {};

  /// **AG-UI 那一轮的运输层**（真 HTTP 客户端）。
  ///
  /// ⚠️ **只创建一次** ⇒ ⇒ 每轮复用同一个 ⇒ ⇒ 不泄漏连接
  /// （而 `AguiClient` 自己默认**每轮新建**一个 ⇒ ⇒ 用久了连接越挂越多）。
  ///
  /// ⚠️ 判据注入一个**假**的 ⇒ ⇒ 真的大脑那一格不必起 ⇒ ⇒ 判据跑得快、跑得稳。
  final http.Client _aguiHttp;

  /// ⚠️ **这段对话带过的图** —— 下一轮要**再带一次**（媒体留在上下文里）。
  ///
  /// ⚠️ 为什么客户端要再带：大脑的会话记录**只记引用、不记字节** ⇒ ⇒
  ///   下一轮的上下文里那张图**不在了** ⇒ ⇒ 模型看不见它 ⇒ ⇒ 「图发出
  ///   去了、对话里却没有」。口径见 `services/conversation_media.dart`。
  final ConversationMedia _conversationMedia = ConversationMedia();

  /// **这一轮的中止器** —— 「停止」按下去 ⇒ ⇒ 取消它 ⇒ ⇒ 这一发**真的断了**
  /// （订阅被取消 ⇒ ⇒ 连接关闭 ⇒ ⇒ 大脑那一侧看见断连）。
  ///
  /// ⚠️ **为什么不用外层的 `subscription.cancel()`**：Dart 的 `async*`
  /// 取消**只在下一个 `yield` 处生效** ⇒ ⇒ 而那一层卡在 `await for`
  /// ⇒ ⇒ **取消传不下去** ⇒ ⇒ `cancel()` **永远不返回** ⇒ ⇒ 那一发
  /// 永远断不了 ⇒ ⇒ 「停止」按了没反应。（实测过的坑，见
  /// `lib/agui/agui_client.dart` 里 [`AguiCancelToken`] 那段说明。）
  ///
  /// ⚠️ **这是兜底**：真正的「停」是**大脑那一侧**的取消令牌
  /// （`POST /shadow/v1/conversations/{id}/ag-ui:cancel`）⇒ ⇒ 那一跳
  /// 会**真的取消在飞的那次推理**并**落库**⇒ ⇒ 这一个只管「界面立刻
  /// 停下来」。
  AguiCancelToken? _activeTurnCancel;


  /// **排队中那些消息附带的界面回显**（附件气泡之类）——
  /// 排队那一格**不发出去** ⇒ ⇒ 等它**真的发出去**时才落进消息流。
  ///
  /// ⚠️ **为什么不在状态机里**：状态机那份（`lib/chat_turn_control.dart`）
  /// **不认识**消息模型 ⇒ ⇒ 塞进去就是两份形状 ⇒ ⇒ 这里用一张旁表，
  /// 按消息 id 对。
  final Map<String, List<ChatMessageModel>> _queueEchoes = {};

  /// **这一轮是不是被用户按停的**。
  ///
  /// ⚠️ **两个来源都算**：① 用户按了「停止」（本地那一下）⇒ ⇒ ② 大脑回的
  /// `RUN_FINISHED { outcome: cancelled }`（服务端确认）⇒ ⇒
  /// **任一为真 ⇒ 这一轮就是「被停的」** ⇒ ⇒ 半截回复**标出来**。
  bool _stoppedThisTurn = false;

  /// **这一轮失败在「哪一步」**（2026-12-03）—— 「建会话」这一步失败
  /// ⇒ ⇒ 界面**说得出是哪一步**（而不是一句笼统的 `Error: …`）。
  ///
  /// ⚠️ **每轮清零**（见漏斗那一格）⇒ ⇒ 上一轮的标记不会**染到**这一轮。
  ChatTurnFailureStage? _turnFailureStage;

  /// **本轮已点过头的「手机操作」** —— 「模拟用户行为一轮只授权一次」的缓存。
  ///
  /// 用户拍板的逻辑（2026-11-12）：手机操作这族工具在「每次询问」档下，
  /// **一轮只问第一次** ⇒ ⇒ 用户点头后，同一轮里后续的手机操作直接放行
  /// ⇒ ⇒ 否则每个动作都弹一张卡片，任务页面一关，任务就卡死在授权上。
  ///
  /// ⚠️ 只收 [Capability.mobileUse] —— 其他能力（日历/联系人…）是
  /// **数据面**（外泄面），每一条都要过目，不缓存。
  ///
  /// ⚠️ 敏感目标（支付类前台包，见 sensitive_packages.dart）一出现
  /// ⇒ ⇒ 本缓存立即作废 ⇒ ⇒ 退回逐次询问（见 [_runToolCall]）。
  final Set<Capability> _turnGrantedMobileUse = <Capability>{};

  /// **本轮见过敏感目标** —— 支付类 App 到过前台 ⇒ 本轮的手机操作
  /// 退回「每次都问」，已授权的缓存一并作废（宁可多问，不可错放）。
  bool _sensitiveTargetSeenThisTurn = false;

  /// **本轮的工具轨迹**（「历史工具记录存思维定式」的数据入口）——
  /// 每次客户端工具执行完成记一行；轮末（成功/出错都算）一次性
  /// POST 给大脑的 traces/ingest（learner 从这里蒸馏 flow 草稿）。
  final List<Map<String, dynamic>> _turnToolTrajectory = <Map<String, dynamic>>[];

  /// 本轮的用户指令 —— ingest 的 user_input 与 intent_signature 素材。
  String? _turnUserInput;

  /// 客户端合成调用 id 用的计数器。
  ///
  /// 大脑**会带**调用 id（`tool_call_id`，大脑生成的 uuid）⇒ 这个计数器
  /// 只是**兜底**：大脑没带（旧版大脑）时客户端自己造一个。
  /// 用**单调递增**的序号而不是随机串：同一次会话里序号唯一就够，
  /// 而且卡片按 id 排序时是稳定的（随机串会让卡片顺序看起来乱跳）。
  int _toolCallCounter = 0;

  /// 大脑侧的会话 id（`/shadow/v1/conversations/{id}`）。
  String? _currentSessionId;

  ChatNotifier(
    this._ttsEngine,
    this._encephalonClient, {
    String? Function()? systemPromptProvider,
    ClientToolRegistry? clientTools,
    // 能力档位的读取口 —— 注入是为了**运行时**能改档位。
    AuthorizationMode Function(Capability capability)? capabilityModeFor,
    // AG-UI 那一轮的**运输层**（判据注入一个假的 http 客户端；生产不传）。
    http.Client? aguiHttpClient,
    // A2UI 那个 service —— **注入**（不是 `ref.read`）。
    //
    // ⚠️⚠️ **2026-11-17 修掉的编译缺口**：这一格原来写的是
    // `ref.read(a2uiAgentServiceProvider)` ⇒ ⇒ **但 `ChatNotifier` 是
    // `StateNotifier`** ⇒ ⇒ 它**没有 `ref`** ⇒ ⇒ 整个 lib 编不过 ⇒ ⇒
    // 连**别人的**判据与 APK 构建都一起挂（Gradle 的 Flutter 那一步也是
    // 编 Dart）。
    //
    // ⚠️ **口径与本文件既有的一族一致**：别的 service（`encephalonClient`
    // 那些）也是**在 provider 里 `ref.read` 完再注进来** ⇒ ⇒ 这里照抄那
    // 一族 ⇒ ⇒ 不是另立一套规矩。
    this._a2uiAgentService,
    // 「嵌入式大脑此刻在不在跑」—— 注入的**函数**（不是值）。
    //
    // ⚠️ 为什么要有它：大脑启动要十几秒，这段窗口里发出的消息会失败。
    // 就绪门（`readinessGate`）会**等**它起来，但起不来（超时／用户手动停）
    // 时请求还是会失败 ⇒ ⇒ 失败横幅要**点名真因**（「大脑还没就绪」），
    // 而不是甩一段裸的连接错误。没有这一格，横幅只能说「Error: …」。
    //
    // ⚠️ 函数而非值：状态是运行时变的（starting → running），每次失败
    // 时**现读**。没注入（判据）⇒ 恒「在跑」⇒ 行为与从前逐字一致。
    this._brainRunningProvider,
    // 多模态输入管理器 —— **注入**（判据用；生产不传）。
    MultimodalInputManager? multimodalManager,
    // ⚠️ **聊天图片归档**（2026-12-01）—— **注入**（`StateNotifier` 没有
    // `ref` ⇒ ⇒ 资料库客户端在 provider 里 `ref.read` 完再注进来，与
    // `encephalonClient` 那一族同一口径）。没注入（判据）⇒ 不归档：
    // 图照样发，只是资料库里没有（**如实降级**，不是假装归档成功）。
    Future<String?> Function({
      required String name,
      required Uint8List bytes,
      required String mime,
    })?
    archiveChatImage,
    // ⚠️ **落盘那一份设置仓储**（既有 `app_settings` 表）—— 注入是为了
    // **判据**能换掉它（测试里用内存替身 ⇒ ⇒ 不碰真盘）。
    // ⚠️ **没注入 ⇒ ⇒ 不落盘**（那一族判据与只读调用方）。
    AppSettingsRepository? settings,
  }) : _systemPromptProvider = systemPromptProvider ?? noSystemPrompt,
       _clientTools = clientTools ?? ClientToolRegistry(),
       _capabilityModeFor = capabilityModeFor ?? alwaysAskCapability,
       _aguiHttp = aguiHttpClient ?? http.Client(),
       _archiveChatImage = archiveChatImage,
       // ⚠️ **这条 lint（prefer_initializing_formals）在私有字段上没法用**
       // ⇒ ⇒ initializing formal 会把参数名变成 `_multimodalManager`
       // ⇒ ⇒ **外部调不了那个名字**（私有命名参数）⇒ ⇒ 只能走公开名。
       // ignore: prefer_initializing_formals
       _multimodalManager = multimodalManager ?? MultimodalInputManager(),
       // ⚠️ **同上面那条 lint 的理由** —— initializing formal 会把参数名
       // 变成 `_settings` ⇒ ⇒ 外部调不了那个名字 ⇒ ⇒ 只能走公开名。
       // ignore: prefer_initializing_formals
       _settings = settings,
       super(const ChatState()) {
    // ⚠️ **读盘在构造之后立刻开始** ⇒ ⇒ 首帧可能还是默认档 ⇒ ⇒ 读到
    // 之后那一帧翻过去（异步恢复，与外观那一族同一口径）。
    _restoreDefaultTier();
  }

  /// A2UI 那个 service —— 由 provider 注进来（见上面那个参数）。
  final A2uiAgentService? _a2uiAgentService;

  /// 「嵌入式大脑此刻在不在跑」—— 由 provider 注进来（见构造器）。
  final bool Function()? _brainRunningProvider;

  /// **落盘那一份设置仓储**（既有 `app_settings` 表）—— null ⇒ 不落盘。
  final AppSettingsRepository? _settings;

  // Multimodal input methods
  Future<void> pickImage() async {
    final input = await _multimodalManager.pickImageFromGallery();
    if (input != null) {
      state = state.copyWith(attachments: [...state.attachments, input]);
    }
  }

  /// 把**内建相机**拍回来的文件挂成附件（候选行）。
  ///
  /// ⚠️ 「拍完了却没进候选」那条病根就在这一层 ⇒ ⇒ 所以这里**不许**静默：
  /// 文件不在 / 拷不进 ⇒ ⇒ 说真话（错误横幅），不许假装没事。
  ///
  /// ⚠️ 走的是 **App 内建相机**（InAppCameraOverlay）⇒ ⇒ 不再走系统相机
  /// ⇒ ⇒ 那个 intent 回合（回合一断就静默丢照片）根本不存在了。
  Future<bool> attachCapturedFile(String path, {required bool isVideo}) async {
    final input = await _multimodalManager.importCapturedFile(
      File(path),
      isVideo: isVideo,
    );
    if (input == null) {
      state = state.copyWith(errorMessage: currentL10n().captureFailed);
      return false;
    }
    state = state.copyWith(attachments: [...state.attachments, input]);
    return true;
  }

  /// **放弃这次录音**（按住时滑到两侧松手）⇒ ⇒ 不转写、不发送。
  ///
  /// ⚠️ 必须把录音器**真的关掉** ⇒ ⇒ 否则麦克风一直占着（用户听不到自己
  /// 说话、也录不进下一段）。
  Future<void> cancelAudioRecording() async {
    await _multimodalManager.cancelAudioRecording();
    state = state.copyWith(isRecordingAudio: false);
  }

  Future<void> pickFile() async {
    final input = await _multimodalManager.pickFile();
    if (input != null) {
      state = state.copyWith(attachments: [...state.attachments, input]);
    }
  }

  void setAudioChunkCallback(void Function(Uint8List)? callback) {
    _multimodalManager.setAudioChunkCallback(callback);
  }

  /// **录音振幅**（归一化 0..1）—— 客户端 VAD 的**唯一**输入。
  ///
  /// ⚠️ 这一条流以前**没人订阅** ⇒ ⇒ 那个「时间取模」的假波形是**死代码**
  /// ⇒ ⇒ 现在它接的是**原生真 RMS**（录制循环就地算）⇒ ⇒ 「说完自动停」
  /// 才有地基。
  ///
  /// ⚠️ **谁要判端点，谁就订它** ⇒ ⇒ 别在别处再造一份「振幅」⇒ ⇒ 一份真源。
  Stream<double> get audioAmplitudeStream => _multimodalManager.amplitudeStream;

  /// **开始录音（语音输入）** —— ⚠️ **先掐掉朗读，再开麦**。
  ///
  /// ⚠️ **为什么**：手机**同时**放声音和收声音 ⇒ ⇒ 朗读还在放的时候开麦
  /// ⇒ ⇒ 麦克风把**自己的朗读**录进去（回声）⇒ ⇒ 转写出来的是「影在念
  /// 上一条回答」⇒ ⇒ 用户说的话被吞掉 ⇒ ⇒ 失败长得像成功。
  ///
  /// ⚠️ **打断不是失败**：这一刀是**用户自己**要的（他要说话）⇒ ⇒ 不许
  /// 报成故障（弹红条＝把「按我说的做」说成「出错了」）。
  ///
  /// ⚠️ **顺序**：① 先查权限（没权限就别白掐朗读）② 再掐朗读 ③ **最后**
  /// 才开麦 —— 麦克风一开就在收声音了 ⇒ ⇒ 那之前必须已经安静。
  ///
  /// ⚠️ **只有语音输入才打断**（用户逐字：「仅当用户语音输入时才打断
  /// TTS 播放」）⇒ ⇒ **打字不许打断**（用户可能在一边读着一边打字 ⇒
  /// ⇒ 突然没声＝另一种「失败长得像成功」）。
  Future<void> startAudioRecording() async {
    final hasPermission = await _multimodalManager.hasAudioPermission();
    if (!hasPermission) {
      // ⚠️ **不许写死英文**（2026-12-19 这一刀）—— 这一句以前是硬编码的
      // ⇒ ⇒ `Microphone permission denied` ⇒ ⇒ 中文界面下顶部那条
      // ⇒ ⇒ 红横幅冒的是**英文** ⇒ ⇒ 违反本仓既有规矩「说真话也要说对语言
      // ⇒ ⇒ 的真话」（同一族：2026-12-13 那一刀把陪伴模式的失败文案全改成
      // ⇒ ⇒ l10n；这一格是**漏网**的那一条）。
      state = state.copyWith(errorMessage: currentL10n().micPermissionDenied);
      return;
    }
    // ⚠️ **打断朗读** —— 用户开始语音输入 ⇒ ⇒ 正在播的那一记立刻掐掉
    // （在途的合成也会作废 ⇒ ⇒ 不会在用户说完话之后又突然念起来）。
    //
    // ⚠️ **这一行是取证点** —— 真机上要能看见「语音输入开始 ⇒ ⇒ 打断」
    // 这一刀真的落下去了（logcat 里有这一句 ⇒ ⇒ 后面两段能接上）。
    debugPrint('[ChatNotifier] 语音输入开始 ⇒ 打断朗读');
    await _ttsEngine.stop();
    final path = await _multimodalManager.startAudioRecording();
    if (path != null) {
      state = state.copyWith(isRecordingAudio: true);
    }
  }

  ///
  /// ⚠️ [keepAttachment] ＝ 语音对话态传 **false**：音频块在对话态下已经
  /// 实时走 WS 流（服务端 ASR），本地这份 PCM 文件不该再当附件挂上去
  /// （大脑链路只收纯文本 ⇒ 挂上去必报「附件不可用」）。文本态默认 true。
  /// ⚠️ **返回录到的那份** —— 语音对话态要拿它去**转写**（大脑
  /// `voice/transcribe`）⇒ ⇒ 以前返回 `void` ⇒ ⇒ 调用方拿不到音频。
  Future<MultimodalInput?> stopAudioRecording({bool keepAttachment = true}) async {
    final input = await _multimodalManager.stopAudioRecording();
    state = state.copyWith(isRecordingAudio: false);
    if (input != null && keepAttachment) {
      state = state.copyWith(attachments: [...state.attachments, input]);
    }
    return input;
  }

  void removeAttachment(int index) {
    final attachments = List<MultimodalInput>.from(state.attachments);
    if (index >= 0 && index < attachments.length) {
      attachments.removeAt(index);
      state = state.copyWith(attachments: attachments);
    }
  }

  void clearAttachments() {
    state = state.copyWith(attachments: []);
  }

  void sendGreeting() {
    final greeting = currentL10n().chatGreeting;
    state = state.copyWith(
      messages: [
        ...state.messages,
        ChatMessageModel(greeting, ChatRole.assistant, createdAt: DateTime.now()),
      ],
    );
  }

  /// 写状态机 —— **唯一**的写入口（state 里的那一格就是它）。
  void _applyTurnState(ChatTurnState next) {
    state = state.copyWith(turn: next);
  }

  /// **新消息 id** —— 排队那一格与真正发出去的那一条**同一个 id**
  /// ⇒ ⇒ 界面上「排队中」的那条与消息流里那一条**对得上**。
  String _newMessageId() =>
      '${DateTime.now().microsecondsSinceEpoch}-${_messageIdCounter++}';

  int _messageIdCounter = 0;

  /// **停止正在跑的那一轮** —— 用户按「停止」。
  ///
  /// ⚠️ **顺序是关键**：**先叫大脑停**（大脑要**落库** ⇒ ⇒ 模型下一轮
  /// 才看得见用户问过什么）**再断本地流**。
  ///
  /// ⚠️ **为什么不能先断本地流**：断了 ⇒ ⇒ 连接关掉 ⇒ ⇒ 大脑那一侧的驱动
  /// **被 drop** ⇒ ⇒ 它的取消令牌**没人处理** ⇒ ⇒ **不落库** ⇒ ⇒
  /// 「停止」在用户那边成了，服务端那边那一轮**从对话里消失了**。
  ///
  /// ⚠️ **大脑取消成功 ⇒ ⇒ 那一轮自己会收口**（流结束）⇒ ⇒ 本地**不必**
  /// 再断流 ⇒ ⇒ 界面收到流结束就知道「这一轮被停了」。
  ///
  /// ⚠️ **兜底**：大脑没响应（网络断了／它正忙）⇒ ⇒ 本地取消订阅
  /// ⇒ ⇒ 界面**立刻**停下来（不能吊死用户）。
  Future<void> stopCurrentTurn() async {
    if (!state.isLoading) return;
    _stoppedThisTurn = true;
    _applyTurnState(beginCancel(state.turn));
    final String? sessionId = state.sessionId;
    if (sessionId != null && sessionId.isNotEmpty) {
      try {
        await _encephalonClient.cancelAguiTurn(sessionId);
      } catch (_) {
        // ⚠️ **大脑没响应不是「用户按错了」** ⇒ ⇒ 不弹红框（那会把
        // 「我按了停止」说成「它坏了」）⇒ ⇒ 走下面的本地兜底。
      }
    }
    // ⚠️ **本地兜底**：服务端那一轮要是没收口 ⇒ ⇒ 这一发**本地断掉**。
    if (state.isLoading) {
      _activeTurnCancel?.cancel();
      _activeTurnCancel = null;
    }
  }

  /// **打断** —— 取消当前轮，**然后**发那条新的。
  ///
  /// ⚠️ **新的那条优先** ⇒ ⇒ 当前轮收口时**不**自动发队首
  /// ⇒ ⇒ 队列保持原顺序（新的那条跑完之后，队首再上）。
  Future<void> _interruptAndStart(
    QueuedChatMessage message, {
    bool attachPendingQuote = false,
  }) async {
    _drainQueueOnFinish = false;
    await stopCurrentTurn();
    _drainQueueOnFinish = true;
    final List<ChatMessageModel> echo =
        _queueEchoes.remove(message.id) ?? const <ChatMessageModel>[];
    await _sendToEncephalon(
      message.text,
      attachPendingQuote: attachPendingQuote,
      prebuiltContent: message.content,
      messageId: message.id,
      localEcho: echo,
    );
  }

  /// **这一轮收口时要不要自动发队首**。
  ///
  /// ⚠️ **打断的那一轮不要** —— 新的那条优先（队列保持原顺序）。
  bool _drainQueueOnFinish = true;

  /// 队列里那条「**立即发送**」⇒ ⇒ **推入打断**（取消当前轮 → 先发它）。
  Future<void> promoteQueued(String queueId) async {
    final PromoteDecision decision = decidePromote(state.turn, queueId);
    _applyTurnState(decision.state);
    switch (decision.effect) {
      case PromoteStartEffect(:final QueuedChatMessage message):
        final List<ChatMessageModel> echo =
            _queueEchoes.remove(message.id) ?? const <ChatMessageModel>[];
        await _sendToEncephalon(
          message.text,
          prebuiltContent: message.content,
          messageId: message.id,
          localEcho: echo,
        );
      case PromoteCancelThenStartEffect(:final QueuedChatMessage message):
        await _interruptAndStart(message);
      case PromoteNotFoundEffect():
        // ⚠️ **队列里没有这一条** ⇒ ⇒ 什么都不做（不许编一条出来）。
        break;
    }
  }

  /// 队列里那条「移除」。
  void dropQueued(String queueId) {
    _queueEchoes.remove(queueId);
    _applyTurnState(removeQueued(state.turn, queueId));
  }

  /// 切发送模式（排队 / 打断）。
  ///
  /// ⚠️ **名字叫 `changeSendMode` 而不是 `setSendMode`** ⇒ ⇒ 后者与状态机
  /// 那份**顶层函数同名**⇒ ⇒ 同名会**遮蔽**它 ⇒ ⇒ 这一格就会调到
  /// 自己（签名还不一样）⇒ ⇒ 编译直接红。
  void changeSendMode(ChatSendMode mode) {
    _applyTurnState(setSendMode(state.turn, mode));
  }

  /// **设默认渲染档**（设置页「外观」组那一行）—— **落盘**。
  ///
  /// ⚠️ **落盘在既有 `app_settings` 表**（不新开表）⇒ ⇒ 重启后这一档还在。
  /// ⚠️ **切档只影响后续消息** —— 已经在列表里的那些**不改观感**。
  Future<void> setDefaultRenderTier(RenderTier tier) async {
    if (state.defaultTier == tier) return;
    state = state.copyWith(defaultTier: tier);
    await _persistDefaultTier(tier);
  }

  /// **临时覆盖**（对话内那枚芯片）—— **内存态**（不落盘）。
  ///
  /// ⚠️ **覆盖优先于默认档**（对话内临时芯片 ＞ 设置里的默认档）。
  /// ⚠️ 传 null ⇒ ⇒ **回到默认档**（清掉这次覆盖）。
  void setRenderTierOverride(RenderTier? tier) {
    if (state.renderTierOverride == tier) return;
    state = state.copyWith(renderTierOverride: tier);
  }

  /// **读盘**：把上次选的那一档读回来（重启后默认档还在）。
  Future<void> _restoreDefaultTier() async {
    final AppSettingsRepository? repo = _settings;
    if (repo == null) return;
    try {
      final raw = await repo.get(renderTierSettingKey);
      if (!mounted) return;
      final restored = RenderTier.parse(raw);
      // ⚠️ **不许覆盖用户在读盘期间改过的那一档** —— 读盘是异步的 ⇒ ⇒
      // 落地可能晚于用户的手 ⇒ ⇒ 只在**还没人动过**时才落。
      if (state.defaultTier != defaultRenderTier) return;
      state = state.copyWith(defaultTier: restored);
    } catch (e) {
      // ⚠️ **读盘失败 ⇒ 留在默认档** —— 盘坏了不该让 App 进不去。
      Logger('ChatProvider').warning('restoreDefaultRenderTier failed: $e');
    }
  }

  /// **落盘**：写回 `app_settings`（既有表 ⇒ 不新开表）。
  Future<void> _persistDefaultTier(RenderTier tier) async {
    final AppSettingsRepository? repo = _settings;
    if (repo == null) return;
    try {
      await repo.set(renderTierSettingKey, tier.id);
    } catch (e) {
      // ⚠️ **写盘失败要说真话**（不许静默吞掉 ⇒ ⇒ 让人以为「存上了」）。
      Logger('ChatProvider').warning('persistDefaultRenderTier failed: $e');
    }
  }

  /// **按发送** ⇒ ⇒ **该走哪条路**？—— 判定在**纯函数**里
  /// （`lib/chat_turn_control.dart`）⇒ ⇒ 这一层只负责执行。
  ///
  /// ⚠️ **为什么原来那个函数不许直接发**：它在等待期**也**直接返回
  /// ⇒ ⇒ 用户按了发送**什么都不发生**（**静默丢**）⇒ ⇒ 而且界面**一声
  /// 不吭** ⇒ ⇒ 「我明明按了发送」与「它没收到」长得一模一样。
  ///
  /// ⇒ ⇒ 现在**只有这一条路**能发消息 ⇒ ⇒ 等待期的行为由**模式**决定
  /// （排队 / 打断）⇒ ⇒ 不再有「按了没反应」。
  Future<void> generateResponse(String prompt) async {
    if (prompt.isEmpty) return;

    // ⚠️ 这里**曾经**有个守卫：`mode == ChatMode.litert && isLitertReady`。
    // 那两个条件说的都是**本地** LiteRT 引擎 ⇒ 没装本地模型的设备上
    // **一条消息都发不出去**（函数直接返回，什么都不发生）。
    //
    // 现在本地 LiteRT 已下线，移动端**只有大脑一条链路** ——
    // 「所有通信都要走 大脑 → 大脑 → 叶区」这条规则在移动端也成立。
    //
    // ⚠️ **「用户新说的话」** ⇒ ⇒ 带上前面积压的那条引用
    // ⇒ ⇒ 重试那条路**不走这里**（它自己调 [_sendToEncephalon]）
    // ⇒ ⇒ 「重发原文」就是原文。
    //
    // ⚠️ **内容不在这里定好** ⇒ ⇒ 引用是在 [_submit] 里**消费**的
    // ⇒ ⇒ 这里先拼好 ⇒ ⇒ 引用就**丢了**（界面上引用了、模型压根不知道）
    // ⇒ ⇒ ⇒ **内容必须在引用消费之后才生成**。
    await _submit(
      QueuedChatMessage(id: _newMessageId(), text: prompt, content: const []),
      attachPendingQuote: true,
    );
  }

  /// **送一条消息出去**（判定 → 执行）。
  ///
  /// ⚠️ **判定是纯函数** ⇒ ⇒ 可判据（`lib/chat_turn_control.dart`）：
  /// · 空闲 ⇒ ⇒ 直接发；
  /// · 在飞 ＋ 排队 ⇒ ⇒ **进队列**（界面出现「排队中」）；
  /// · 在飞 ＋ 打断 ⇒ ⇒ **取消当前轮，然后立刻发这一条**。
  ///
  /// ⚠️ **引用在这一格消费**（不是在里面）⇒ ⇒ 因为**内容必须在引用消费
  /// 之后才生成** ⇒ ⇒ 否则「界面引用了、模型压根不知道」⇒ ⇒ 而排队的那
  /// 一条更要紧（它要等很久才发出去 ⇒ ⇒ 引用的句子不能等那么久才拼）。
  Future<void> _submit(
    QueuedChatMessage message, {
    bool attachPendingQuote = false,
    List<ChatMessageModel> localEcho = const [],
    List<Map<String, String>>? attachments,
  }) async {
    // ⚠️ **引用在这一格消费**（不是在里面）⇒ ⇒ 因为**内容必须在引用消费
    // 之后才生成** ⇒ ⇒ 否则「界面引用了、模型压根不知道」。
    final String outgoing = attachPendingQuote
        ? _consumePendingQuote(message.text)
        : message.text;
    // ⚠️ **这段对话带过的图 ⇒ ⇒ 这一轮再带一次**（2026-12-17 这一刀）。
    //
    // ⚠️ 为什么：大脑那边的**对话史只有文字** ⇒ ⇒ 用户上一轮发的那张图
    //   **不在下一轮的上下文里** ⇒ ⇒ 模型看不见它 ⇒ ⇒ 「图发出去了、对话里
    //   却没有」⇒ ⇒ **失败长得像成功**。
    //
    // ⚠️ **这一轮自己刚带的那几张不许带两遍**（用户刚发的那张图既在这一轮
    //   里、又在「带过」里 ⇒ ⇒ 带两遍就是白跑一趟字节）。
    final Set<String> sentArtifactIds = <String>{
      for (final Map<String, String> payload
          in attachments ?? const <Map<String, String>>[])
        if ((payload['artifactId'] ?? '').isNotEmpty) payload['artifactId']!,
    };
    // ⚠️ **去重不许只靠 `artifactId`** —— 那是**可选**的（只有归档成功
    //   才有）⇒ ⇒ 归档没发生就判不出「同一张」⇒ ⇒ 同一张图在这一轮里
    //   被带两遍（请求体里两个一模一样的 image part ⇒ ⇒ 白跑一趟字节，
    //   模型还看两遍）⇒ ⇒ **失败长得像成功**。
    // ⇒ ⇒ 追加**字节**这一把尺（`excludePayloads`）⇒ ⇒ 两种情况都去得掉。
    final List<Map<String, dynamic>> content = buildAguiUserContent(
      outgoing,
      aguiInlineFilesFromAttachments(<Map<String, String>>[
        ...?attachments,
        ..._conversationMedia.carried(
          excludeArtifactIds: sentArtifactIds,
          excludePayloads: attachments ?? const <Map<String, String>>[],
        ),
      ]),
    );
    final QueuedChatMessage effective = QueuedChatMessage(
      id: message.id,
      text: outgoing,
      content: content,
    );
    final SendDecision decision = decideSend(state.turn, effective);
    _applyTurnState(decision.state);
    switch (decision.effect) {
      case StartEffect(:final QueuedChatMessage message):
        await _sendToEncephalon(
          message.text,
          // ⚠️ **引用已经消费过了** ⇒ ⇒ 这里**不许**再消费一遍
          // ⇒ ⇒ 否则引用被拼两次。
          attachPendingQuote: false,
          prebuiltContent: message.content,
          messageId: message.id,
          localEcho: localEcho,
          attachments: attachments,
        );
      case EnqueueEffect():
        // ⚠️ **进队列** ⇒ ⇒ 界面上出现一条「排队中」的气泡 ⇒ ⇒
        // 用户看得见「我那句在等」⇒ ⇒ 不是静默丢。
        //
        // ⚠️ **附件回显随它一起等** ⇒ ⇒ 等它**真的发出去**时才落进消息流
        // ⇒ ⇒ 附件气泡不会「先出现、后没有」。
        if (localEcho.isNotEmpty) _queueEchoes[message.id] = localEcho;
        break;
      case CancelThenStartEffect(:final QueuedChatMessage message):
        // ⚠️ **打断** ⇒ ⇒ 先取消当前轮（服务端落库 ＋ 本地断流）⇒ ⇒
        // **再**发这条新的。
        if (localEcho.isNotEmpty) _queueEchoes[message.id] = localEcho;
        await _interruptAndStart(message);
        break;
    }
  }

  /// 带附件的发送。
  ///
  /// ⚠️ **附件现在能真发了**（2026-11-16 这一刀，从「只有图片」扩到**全
  /// 类型**）：大脑那条链路（`/shadow/v1/conversations`）加了 `attachments`
  /// 字段 ⇒ ⇒ 文件被读成 base64 随消息发出去 ⇒ ⇒ 大脑按 MIME **分档** ⇒ ⇒
  /// 变成模型认得的那种形状 ⇒ ⇒ **模型真的能读那份文件**。
  ///
  /// ⚠️ **分档的依据是**扩展名／MIME**，**不是**「用户是从哪儿选的」⇒ ⇒
  /// 「＋」里选的一个 `.txt` 与一个 `.jpg` 走**同一条路**（各自按自己的
  /// MIME 分档）⇒ ⇒ 否则「从相册选」这个来源会**决定**能不能发 ⇒ ⇒ 用户
  /// 会看到「同一份文件，换个入口就能发」。
  ///
  /// ⚠️ **还没接的那一档（视频、Word/Excel、别的音频格式）⇒ ⇒ 明确报错**
  /// （而不是静默丢掉）⇒ ⇒ 而且要说清是**「这一类还没接」**（不是「你配
  /// 得不对」）⇒ ⇒ 用户去换模型**也没用** ⇒ ⇒ 不能让他白折腾。
  Future<void> generateResponseWithAttachments(
    String prompt,
    List<MultimodalInput> attachments,
  ) async {
    // ⚠️ **不再因为「在飞」就静默丢** ⇒ ⇒ 走同一条路（排队 / 打断）
    // ⇒ ⇒ 用户按了发送**必有反应**。
    if (attachments.length > AttachmentEncoder.maxAttachmentsPerMessage) {
      _setAttachmentFailure(
        'too many attachments (max ${AttachmentEncoder.maxAttachmentsPerMessage})',
      );
      return;
    }

    // ⚠️ **读成 base64** ⇒ ⇒ 读不出／这一档还没接／太大 ⇒ ⇒ 一律**带
    // 原因**报错 ⇒ ⇒ 绝不许把一段未知字节假装成能发的东西发出去。
    final payloads = <Map<String, String>>[];
    for (final attachment in attachments) {
      final file = attachment.data;
      if (file is! File) {
        _setAttachmentFailure('not a readable file');
        return;
      }
      final encoded = await _multimodalManager.encodeAttachment(file);
      final payload = encoded.payload;
      if (payload == null) {
        _setAttachmentFailure(encoded.reason ?? 'unknown reason');
        return;
      }
      payloads.add(payload);
    }

    // ⚠️ **所有聊天图片都归档**（2026-12-01 用户口径）—— 发出去那一刻
    // 就把字节写进**资料库**（`kind=artifact`）⇒ ⇒ 图不再只活在协议里：
    // 重开、别的面（资料库页）都看得见；记账的**证据图**也用它（这一轮
    // 的 artifactId 会随工具上下文下发给 `bookkeeping_record`）。
    //
    // ⚠️ **归档失败不许挡住发送**（与生成图那条同一口径）：图照样发给
    // 大脑，只是资料库里没有；原因记日志（不把「没归档」说成「没发出去」）。
    final archivedByPath = <String, String>{};
    for (var i = 0; i < attachments.length; i++) {
      final attachment = attachments[i];
      if (attachment.type != MultimodalInputType.image &&
          attachment.type != MultimodalInputType.camera) {
        continue;
      }
      final path = attachment.path;
      if (path == null || path.isEmpty) continue;
      try {
        final file = File(path);
        final bytes = await file.readAsBytes();
        final mime = payloads[i]['media_type'] ?? 'application/octet-stream';
        final name = file.uri.pathSegments.isNotEmpty
            ? file.uri.pathSegments.last
            : 'chat-image.jpg';
        final archive = _archiveChatImage;
        if (archive == null) continue;
        final id = await archive(name: name, bytes: bytes, mime: mime);
        if (id != null && id.isNotEmpty) archivedByPath[path] = id;
      } catch (e) {
        _log.warning('chat image archive failed: $e');
      }
    }
    _turnAttachmentArtifactIds = archivedByPath.values.toList(growable: false);
    // ⚠️ **最近一次发出去的图**（2026-12-04）—— 资料库那份引用与缓存路径
    // 同一批记下；归档全失败 ⇒ 这里保持**上一批**的值（不是清空）⇒ ⇒
    // 「把刚发那张设成背景」在归档失败的轮次还能从缓存那份兜底。
    if (archivedByPath.isNotEmpty) {
      _lastSentImageArtifactIds = archivedByPath.values.toList(growable: false);
    }
    // ⚠️ **引用随附件载荷走**（2026-12-01）—— AG-UI 的 part metadata 带上
    // 「这张图在资料库里的 id」⇒ ⇒ 大脑落进会话轮 ⇒ ⇒ 重开时按引用重画。
    for (var i = 0; i < attachments.length; i++) {
      final path = attachments[i].path;
      if (path == null || path.isEmpty || i >= payloads.length) continue;
      final id = archivedByPath[path];
      if (id != null && id.isNotEmpty) {
        payloads[i]['artifactId'] = id;
      }
    }

    // ⚠️ **记住这段对话带过的图**（2026-12-17 这一刀）—— 下一轮要**再带
    //   一次** ⇒ ⇒ 图才留在模型的上下文里（大脑那边只记引用、不记字节 ⇒ ⇒
    //   得由客户端再带）。**只记图**：文本类附件内联进 prompt ⇒ ⇒ 每一轮
    //   都带一遍就顶爆上下文。
    _conversationMedia.remember(payloads);

    // ⚠️ **候选行在「发出去」这一刻就清** —— 不是等这一轮跑完。
    //
    // ⚠️ **为什么**（2026-11-26 用户逐字：「图片已经发送出去了但是还在
    // 输入框里没有被删除」）：清空那一行原来挂在 `await _submit(...)`
    // **之后** ⇒ ⇒ 而 `_submit` 里那一跳是**整轮对话**（大脑流式回完
    // 才返回）⇒ ⇒ 那张图会在输入框里**挂到这一轮说完**（几十秒）⇒ ⇒
    // 用户看着就是「图明明发出去了，输入框里还留着它」⇒ ⇒ **失败长得
    // 像成功**。
    //
    // ⚠️ **清在「附件都读成了 base64」之后** ⇒ ⇒ 读失败那一支**不走到
    // 这里** ⇒ ⇒ 附件还在候选行里 ⇒ ⇒ 用户还能重发。
    state = state.copyWith(attachments: const []);

    // ⚠️ **记住这一轮发出去的那张图** —— 「用我刚发的那张图生成」时，
    // 模型给的是 `last` ⇒ ⇒ 客户端要能把它**取回来**。
    for (final attachment in attachments) {
      if (attachment.type == MultimodalInputType.image ||
          attachment.type == MultimodalInputType.camera) {
        final path = attachment.path;
        if (path != null && path.isNotEmpty) {
          _lastSentImagePath = path;
        }
        break;
      }
    }

    await _submit(
      QueuedChatMessage(id: _newMessageId(), text: prompt, content: const []),
      // ⇒ ⇒ 带附件的那一句**也是用户新说的话** ⇒ ⇒ 引用一样拼上去。
      attachPendingQuote: true,
      attachments: payloads,
      // ⚠️ **本地回显也要带上附件**（2026-11-21 真机取证）：以前回显只有
      // 文字泡 ⇒ ⇒ 发图的人**自己看不到那张图**（大脑收到了、模型看懂了，
      // 对话流里却什么都没有）⇒ ⇒ 图/视频也就没有可点预览的入口。
      // 有本地落点的（图/视频/文件）各回显成自己的气泡；没有落点的
      // （内录音频等）保持原样。
      localEcho: [
        for (final attachment in attachments)
          if (attachment.path != null)
            ChatMessageModel(
              '',
              ChatRole.user,
              attachmentPath: attachment.path,
              attachmentType: attachment.type,
              artifactIds: archivedByPath[attachment.path] != null
                  ? <String>[archivedByPath[attachment.path]!]
                  : const <String>[],
              createdAt: DateTime.now(),
            ),
      ],
    );
    // ⚠️ **候选行已经在上面清过了**（交出去那一刻就清）⇒ ⇒ 这里**不再**清
    // ⇒ ⇒ 否则「发完了才清」那条老路径会让人以为清空是「发成功」的标志
    // ⇒ ⇒ 而真相是「**交出去了**」。
  }

  /// **一份附件发不出去** ⇒ ⇒ 记下**原因**（横幅要说得清是哪一份、为什么）。
  void _setAttachmentFailure(String reason) {
    state = state.copyWith(
      errorMessage: currentL10n().chatAttachmentFailed(reason),
      // ⚠️ **原因也要存进 `errorMessageArg`** ⇒ ⇒ 否则 `displayErrorMessage`
      // 重渲染时会拿不到它 ⇒ ⇒ 横幅上只剩一个空括号。
      errorMessageArg: reason,
      errorMessageL10nKey: ChatStateL10nKey.errorAttachmentFailed,
    );
  }

  /// 真正把一条消息送进「大脑 → 大脑 → 叶区」。
  ///
  /// 移动端**只有这一条路**（脑面方言 `/shadow/v1/conversations`）。
  /// 本地 LiteRT 已下线 ⇒ 这里**没有**第二条路：大脑不通就是不通，
  /// **直接把错误抛给用户**，不要静默回退 ——
  /// 静默回退的年代，本地引擎其实**从来没起来过**（`_getModelPath()`
  /// 给的是文件路径，Kotlin 那边要的是目录），用户看到的只是一条
  /// 「已就绪」的红横幅和一句永远等不来的回复。
  Future<void> _sendToEncephalon(
    String prompt, {
    List<Map<String, String>>? attachments,
    /// 这一句是**用户新说的话**吗？⇒ ⇒ 是的话才把「待引用的那条」拼上去。
    ///
    /// ⚠️ **重试那条路不许带这个标记** —— 「重发原文」就是原文
    /// ⇒ ⇒ 否则重发一条旧消息时，会把**现在**待引用的那条也拼上去
    /// ⇒ ⇒ 那不是用户要的东西（他说的是「把那条再发一遍」）。
    bool attachPendingQuote = false,
    /// **附件的本地回显**（图/视频/文件的气泡）—— 带附件发送时由
    /// [`generateResponseWithAttachments`] 构造。没有它，发图的人自己
    /// 看不到那张图（大脑收到了，对话流里却什么都没有 ⇒ 也没有可点
    /// 预览的入口）。
    List<ChatMessageModel> localEcho = const [],
    /// ⚠️ **这一轮的内容**（文本 ＋ 内联附件）—— **排队的那一条已经定好了**
    /// ⇒ ⇒ 排队的那一句与真发出去的那一句**同形**（同一份附件字节）
    /// ⇒ ⇒ 「排队」不会把附件弄丢。
    List<Map<String, dynamic>>? prebuiltContent,
    /// ⚠️ **这一条自己的 id** —— 排队那一格与真正发出去的那一条**同一个 id**
    /// ⇒ ⇒ 界面上「排队中」的那条与消息流里那一条**对得上**。
    String? messageId,
  }) async {
    // ⚠️ **新一轮 ⇒ 「手机操作一轮一次」的授权缓存清零** ——
    // 「一轮」＝ 一次发送 ⇒ 无论从哪个入口进来（发送 / 重试 / 撤销重发，
    // 它们都汇到这个漏斗），缓存都从这里重置。
    _turnGrantedMobileUse.clear();
    _sensitiveTargetSeenThisTurn = false;
    _turnToolTrajectory.clear();
    // ⚠️ **新一轮 ⇒ 「被按停」的标记清零** ⇒ ⇒ 否则上一轮的标记会
    // **染到这一轮** ⇒ ⇒ 这一轮的回复被标成「已停止」⇒ ⇒ 界面在说假话。
    _stoppedThisTurn = false;
    // ⚠️ **新一轮 ⇒ 「失败在哪一步」的标记清零** ⇒ ⇒ 否则上一轮的标记
    //   会**染到这一轮** ⇒ ⇒ 这一轮的失败被说成上一步的错（说错因）。
    _turnFailureStage = null;
    // ⚠️ **闸门（漏斗就在这儿）**：上一次切会话失败了 ⇒ 现在**不知道自己在
    // 哪条会话里** ⇒ ⇒ 不许写 ⇒ ⇒ 否则用户以为自己在 B、消息却落进 A
    // ⇒ ⇒ **消息落错会话**（它看起来是成功的）。
    // ⚠️ 原来的错误横幅**留着**（它已经说明了为什么）⇒ 别用新文案盖掉它。
    // ⚠️ 这一层是**兜底**：界面本来就用 ~canChat~ 把输入框禁了 ⇒
    // ⇒ 但守卫放在**漏斗**上 ⇒ 所有入口都归它管（一条规则、一处实现）。
    if (state.failedSwitchSessionId != null) return;

    // ⚠️ **引用在这一格拼进去**（闸门**之后**）⇒ ⇒ 闸门关着的时候
    // **不动**那个待引用的引用 ⇒ ⇒ 否则用户的话压根没发出去、引用却
    // 没了 ⇒ ⇒ 那就是「失败长得像成功」。
    //
    // ⚠️ 拼完的这句话**同时**是：界面上那条气泡的正文 ＋ 发给大脑的那句
    // ⇒ ⇒ 用户看到的与模型收到的**同一个字符串** ⇒ ⇒ 不会分叉。
    final String outgoing = attachPendingQuote ? _consumePendingQuote(prompt) : prompt;
    _turnUserInput = outgoing;

    state = state.copyWith(
      messages: [
        ...state.messages,
        ...localEcho,
        ChatMessageModel(outgoing, ChatRole.user, createdAt: DateTime.now()),
      ],
      turn: ChatTurnState(
        mode: state.turn.mode,
        phase: ChatTurnPhase.running,
        queue: state.turn.queue,
        activeId: messageId,
      ),
      errorMessage: null,
    );

    // ⚠️ **这一轮攒下来的字** —— 提到 `try` **外面** ⇒ ⇒ 因为「被按停」
    // 那一格**不走成功路径**（驱动会抛「没有 RUN_FINISHED」）⇒ ⇒
    // 半截回复**要在 catch 里救回来** ⇒ ⇒ 救不回来 ⇒ ⇒ 用户按了停止 ⇒ ⇒
    // **已经生成的那半句凭空消失** ⇒ ⇒ **界面在说假话**。
    final StringBuffer buffer = StringBuffer();

    try {
      // 大脑（嵌入式大脑）侧的会话 —— `/shadow/v1/conversations`。
      //
      // 与桌面端同一条链路：桌面端的 `ConversationPage.tsx` 也是
      // `createConversation` + `streamMessage`，人设提示词走
      // `createConversation({ system })`。
      String sessionId;
      String? createdAgent;
      final existing = _currentSessionId;
      if (existing != null) {
        sessionId = existing;
      } else {
        // ⚠️ **建会话失败要说清是「建会话」这一步**（2026-12-03）——
        //   这一跳走脑面方言（`POST /shadow/v1/conversations`）⇒ ⇒ 失败体是
        //   大脑自己的 `{"error":{"code":4040,…}}` ⇒ ⇒ **有数字码** ⇒ ⇒
        //   界面**按族分因**（「没配」「不成立」「重了」「坏了」分得开）。
        try {
          final created = await _encephalonClient.createConversation(
            systemPrompt: _systemPromptProvider(),
          );
          sessionId = created.id;
          createdAgent = created.agent;
        } catch (e) {
          // ⚠️ 记下「这一步」⇒ ⇒ 外层 catch 能说清**哪一步**失败
          //   ⇒ ⇒ 而不是一句笼统的 `Error: …`。
          _turnFailureStage = ChatTurnFailureStage.createConversation;
          rethrow;
        }
      }
      _currentSessionId = sessionId;
      state = state.copyWith(sessionId: sessionId);
      if (createdAgent != null) {
        state = state.copyWith(activeConversationAgent: createdAgent);
      }

      state = state.copyWith(streamingText: '');

      // token 读数的计时窗 —— 起算点是**首个 delta 到达**，速度反映的是
      // **生成**而不是排队（与桌面端 tokenStats.ts 同一条口径）。
      // 没收到过 delta ⇒ 没有可信的窗口 ⇒ 读数整个不挂（见成功落消息块）。
      DateTime? firstDeltaAt;

      // 这一轮有没有发生工具调用。
      //
      // 大脑让客户端干完活之后**可能不再说话**（这一轮就只有一次工具
      // 调用）—— 那时候「空回复」不是错误，工具卡片本身就是回复。
      var toolCallSeen = false;

      // 这一轮由 **AG-UI 承载**画出来的那块面（官方 `ACTIVITY_SNAPSHOT`）。
      //
      // ⚠️ 空列表＝这一轮没有面 ⇒ ⇒ 界面不画任何东西
      // ⇒ ⇒ 而不是「画了个空的」（那是在说谎）。
      final List<String> a2uiSurfaceIds = <String>[];

      // ⚠️ **AG-UI 那一路**（与桌面端同一条路：桌面 `ConversationPage.tsx`
      // 也是 AG-UI）⇒ ⇒ 大脑**不等**设备 ⇒ ⇒ 工具结果**随下一次请求**带回去。
      //
      // ⚠️ **请求面要整份带**（tools／threadId／runId）⇒ ⇒ 只发 messages
      // ⇒ ⇒ 模型**不知道这台设备会什么** ⇒ ⇒ 设备工具静默失灵。
      // ⚠️ **这一轮发给大脑的内容**（文本 ＋ 内联附件）—— 与桌面端**同一条**
      // AG-UI 请求面。
      final List<Map<String, dynamic>> userContent =
          prebuiltContent ??
          buildAguiUserContent(
            outgoing,
            aguiInlineFilesFromAttachments(attachments),
          );
      // ⚠️ **OpenUI 模式** ⇒ ⇒ 把**官方提示词**作为**第一个 text part** 放在
      // 用户那句**前面**（与桌面端 `ConversationPage.tsx` 那一格**同款**）
      // ⇒ ⇒ 开着的时候模型回的是**一段程序** ⇒ ⇒ 那一轮画成面。
      //
      // ⚠️ **末尾那个换行不是装饰** —— 大脑 `content_text` 把多个 text part
      // **直接拼起来**（`join("")`）⇒ ⇒ 不给换行 ⇒ ⇒ 用户那句会**粘在**
      // 提示词最后一行后面 ⇒ ⇒ 模型读到的是一句被粘住的话。
      final List<Map<String, dynamic>> requestContent = state.openUiMode
          ? <Map<String, dynamic>>[
              <String, dynamic>{
                'type': 'text',
                'text':
                    '${openUiTurnInstruction(preamble: _systemPromptProvider())}\n',
              },
              ...userContent,
            ]
          : userContent;
      final AguiRunRequest aguiRequest = AguiRunRequest(
        messages: <AguiMessage>[
          AguiMessage(
            role: 'user',
            // ⚠️ **内联**附件（base64）⇒ ⇒ 大脑不去拉远程 URL。
            //
            // ⚠️ **发出去的是 `outgoing`**（带引用那一版）⇒ ⇒ 不是
            // `prompt` ⇒ ⇒ 模型看到的与界面上那条气泡**是同一句**
            // ⇒ ⇒ 引用**真的**到了模型那里（不然就是「界面上引用了、
            // 模型压根不知道」）。
            // ⚠️ **内联**附件（base64）⇒ ⇒ 大脑不去拉远程 URL。
            //
            // ⚠️ **发出去的是 `outgoing`**（带引用那一版）⇒ ⇒ 不是
            // `prompt` ⇒ ⇒ 模型看到的与界面上那条气泡**是同一句**
            // ⇒ ⇒ 引用**真的**到了模型那里（不然就是「界面上引用了、
            // 模型压根不知道」）。
            content: requestContent,
          ),
        ],
        // ⚠️ **「彻底关闭」的能力不进这个数组** ⇒ ⇒ 模型**看不见**它
        // ⇒ ⇒ 既省了模型的回合，也断掉了「模型反复调一个必然被拒的
        // 工具」这条路。
        tools: toAguiTools(
          _clientTools,
          excludedNames: _disabledCapabilityToolNames(),
        ),
      );

      // ⚠️ **这一轮的中止器** ⇒ ⇒ 「停止」按下去 ⇒ ⇒ 取消它 ⇒ ⇒
      // **这一发真的断了**（最里层那个 HTTP 响应体的订阅被取消 ⇒ ⇒
      // 连接关闭 ⇒ ⇒ 大脑那一侧看见断连）⇒ ⇒ 见
      // `lib/agui/agui_client.dart` 里 [`AguiCancelToken`] 那段说明。
      final AguiCancelToken turnCancel = AguiCancelToken();
      _activeTurnCancel = turnCancel;

      final Stream<AguiDriverEvent> aguiEvents = _buildAguiDriver().streamTurn(
        sessionId,
        aguiRequest,
        cancel: turnCancel,
      );

      await for (final AguiDriverEvent event in aguiEvents) {
        switch (event.kind) {
          case 'text':
            // 首个 delta 到达 ＝ 计时窗起点（见上面的口径注释）。
            firstDeltaAt ??= DateTime.now();
            final String delta = event.delta ?? '';
            if (delta.isEmpty) break;
            buffer.write(delta);
            state = state.copyWith(streamingText: buffer.toString());
            break;
          case 'tool_call':
            // 大脑让**这台设备**干活（换主题之类）。
            // AG-UI 路里 driver 会 await 我们的执行器 ⇒ ⇒ 结果**随下一次
            // 请求**带回去（不走 legacy 的 /tool-results 旁路）。
            toolCallSeen = true;
            break;
          case 'tool_failed':
            // 失败**不许长得像成功** ⇒ ⇒ 卡片上写清为什么。
            toolCallSeen = true;
            // ⚠️ **不许整张卡换掉** —— 那样会把「已回传」那一格**抹掉**
            // ⇒ ⇒ 界面会说「还没回传」，而失败结果**早就随下一次请求**回
            // 去 ⇒ ⇒ 那是**界面在说谎**；也会把能力／权限／参数那一格**抹
            // 掉** ⇒ ⇒ 用户看到的是工具名而不是「读取日历」。
            final String failedId =
                event.call?.toolCallId ?? 'agui-tool-failed';
            final ToolCallModel? existing = _toolCallById(failedId);
            _upsertToolCall(
              (existing ??
                      ToolCallModel(
                        id: failedId,
                        name: event.call?.toolCallName ?? 'unknown',
                      ))
                  .copyWith(
                status: ToolCallStatus.failed,
                errorText: event.error,
              ),
            );
            break;
          case 'a2ui_surface':
            // ⚠️ **AG-UI 承载的那块面**（官方 `ACTIVITY_SNAPSHOT`）
            // ⇒ ⇒ ops 喂进官方 processor ⇒ ⇒ surface 才存在
            // ⇒ ⇒ 才有 id 可画 ⇒ ⇒ 零翻译。
            final List<Map<String, Object?>>? ops = event.a2uiOps;
            if (ops == null || ops.isEmpty) break;
            // ⚠️ **注进来的那个 service**（`StateNotifier` 里没有 `ref`）。
            final A2uiAgentService? service = _a2uiAgentService;
            if (service == null) break;
            service.ingestA2uiOps(ops);
            a2uiSurfaceIds.addAll(service.surfaceIds);
            break;
          case 'tool_result':
            // ⚠️ **叶区自己跑的工具结果**（大脑
            // `CUSTOM(name=encephalon_tool_result)`）⇒ ⇒ 结果**这一轮**
            // 已经被模型用掉了 ⇒ ⇒ **不存在**「还没回传大脑」这一格
            // ⇒ ⇒ 卡片上**不许**说「NOT reported to encephalon」（假话）。
            //
            // ⚠️ **这一族以前整族掉在 default 分支里**（只记一条日志）
            // ⇒ ⇒ 用户屏幕上什么都看不到 ⇒ ⇒ 「取到了」与「背出来了」
            // 在**眼前**长得一模一样（失败长得像成功）。
            //
            // ⚠️ **形状不认识 ⇒ 判失败**（不许当成功）—— 解析器那一层
            // 负责这件事（与桌面端 `lobeToolResult.ts` 逐字同口径）。
            toolCallSeen = true;
            final String lobeName =
                (event.name == null || event.name!.isEmpty) ? 'tool' : event.name!;
            final LobeToolResult parsed = parseLobeToolResult(event.result);
            final String rawId = event.toolCallId ?? '';
            _upsertToolCall(
              ToolCallModel(
                // ⚠️ **序号兜底**：大脑给 id 时带上它，没给时自己造
                // ⇒ ⇒ 一轮里两次同名工具**不会**互相覆盖（卡片按 id 认人）。
                id: 'lobe-$lobeName${rawId.isEmpty ? '' : '-$rawId'}-${_toolCallCounter++}',
                name: lobeName,
                status: parsed.ok
                    ? ToolCallStatus.succeeded
                    : ToolCallStatus.failed,
                result: parsed.output,
                errorText: parsed.ok ? null : (parsed.error ?? 'tool failed'),
                // ⚠️ **第三档**（local）—— 结果**这一轮**已经被模型用掉了。
                delivery: ToolCallDelivery.local,
              ),
            );
            break;
          case 'finished':
            // 收口事件（RUN_FINISHED）⇒ ⇒ 这一轮结束了。
            //
            // ⚠️ **接住 `outcome`** —— 大脑说「这一轮被取消了」⇒ ⇒ 那是
            // **服务端对「停止」的确认** ⇒ ⇒ 这一轮**不是跑完了**⇒ ⇒
            // 半截回复要**标出来**（界面不许说它跑完了）。
            //
            // ⚠️ 以前这一格**把 `outcome` 静默丢了** ⇒ ⇒ 「被取消」与
            // 「跑完了」在界面上**长得一模一样** ⇒ ⇒ **失败长得像成功**。
            if (event.outcome == 'cancelled' ||
                event.endState == 'CANCELLED' ||
                event.endState == 'INTERRUPTED') {
              _stoppedThisTurn = true;
            }
            break;
          default:
            // tool_result / progress 等：移动端目前不渲染，先记一条日志。
            _log.fine('ag-ui event: ${event.kind}');
        }
      }
      final response = buffer.toString();
      // ⚠️ **只有面、没有话**也是一次**有答案**的回合 ⇒ ⇒ 不许报「抱歉」。
      //
      // ⚠️ **被按停的那一轮除外** ⇒ ⇒ 「它啥也没说」不是「它坏了」⇒ ⇒
      // 不许报「抱歉」⇒ ⇒ 用户看到的是「已停止」⇒ ⇒ 而不是一句道歉。
      if (response.isEmpty &&
          !toolCallSeen &&
          a2uiSurfaceIds.isEmpty &&
          !_stoppedThisTurn) {
        throw Exception(currentL10n().chatSorryErrorShort);
      }

      // token 读数：只有**真的流过**（收到过 delta）才挂 —— 没流过就没有
      // 可信的速度窗 ⇒ 宁可不显示，不编数字（与桌面端同一条规则）。
      final stats =
          firstDeltaAt == null
              ? null
              : computeTokenStats(response, firstDeltaAt, DateTime.now());

      // ⚠️ **工具在**回合内**执行**（AG-UI 路）⇒ ⇒ 用户可能在这期间离开页面
      // ⇒ ⇒ notifier 已经被 dispose ⇒ ⇒ 这时候再写 `state` 会抛
      // 「Bad state: Tried to modify a disposed provider」⇒ ⇒ 写之前先看一眼。
      if (!mounted) {
        _flushToolTrajectory();
        return;
      }
      state = state.copyWith(
        messages: [
          ...state.messages,
          // 空回复 + 有工具调用 ⇒ 不插一条空气泡（工具卡片已经在了）。
          // ⚠️ **但「只有面、没有话」也要落一条** ⇒ ⇒ 否则面无处安放
          // ⇒ ⇒ 用户什么都看不到 ⇒ ⇒ 失败长得像成功。
          if (response.isNotEmpty || a2uiSurfaceIds.isNotEmpty)
            ChatMessageModel(
              response,
              ChatRole.assistant,
              createdAt: DateTime.now(),
              tokenStats: stats,
              a2uiSurfaceIds: a2uiSurfaceIds,
              // ⚠️ **被按停的那一轮 ⇒ ⇒ 标出来** ⇒ ⇒ 否则界面会让人以为
              // 它跑完了 ⇒ ⇒ **界面在说假话**。
              stopped: _stoppedThisTurn,
            ),
        ],
        turn: closeTurn(state.turn),
        attachments: [],
        streamingText: '',
      );
      if (response.isNotEmpty) {
        // ⚠️ **带叶区** ⇒ ⇒ 大脑按「显式 → 叶区覆盖 → 全局默认」解析
        // （叶区级那一档 TTS 覆盖才生效）。
        //
        // ⚠️ **reportSkip: false** —— 自动朗读是**后台行为**（每轮都会来
        // 一次）⇒ ⇒ 设备静音时跳过（省 TTS 算力）是**尊重用户意图**，
        // 不是故障 ⇒ ⇒ 不弹横幅（每轮弹一次 ⇒ ⇒ 变成噪音）⇒ ⇒ 手动朗读／
        // 试听那两条路才报出去。
        // ⚠️ **OpenUI 程序 ⇒ ⇒ 念「人话」，不念源码**（缺陷真身，2026-12-17）——
        // 以前这里念的是 `response`（那段程序源码）⇒ ⇒ 念出来是「root 等于
        // TaskCard …」那种胡话 ⇒ ⇒ 现在从程序里派生人话。
        //
        // ⚠️ **程序但没有可念的人话 ⇒ ⇒ 不出声** ⇒ ⇒ **绝不回落成念源码**。
        final say = _speechFor(response);
        final speakResult = say.speakable
            ? await _ttsEngine.speak(
                say.text,
                lang: say.locale,
                lobe: state.activeConversationAgent,
                reportSkip: false,
              )
            : null;
        // ⚠️ **但「回复处」要看得见**（用户 2026-11-16 原话：「回复的时候给
        // 个开关提示如果用户执意要打开也可以打开」）⇒ ⇒ 就地在那条气泡旁
        // 标一行「已跳过朗读」＋ 一个「仍要朗读」开关 ⇒ ⇒ 不弹全局横幅
        // （那会打断阅读）⇒ ⇒ 跳过不吞死：他点一下就能听。
        if (speakResult != null && speakResult.skipped) {
          _markLastAssistantTtsSkipped(speakResult.reason);
        }
      }
      _flushToolTrajectory();
    } catch (e) {
      // 出错的轮也算「轮末」⇒ 轨迹照喂（带 ok:false 的失败步骤）。
      _flushToolTrajectory();
      // ⚠️ **页面已经没了 ⇒ 不许再写 state**（会抛「disposed provider」）
      // ⇒ ⇒ 失败也要安静地收场 ⇒ ⇒ 不许把 App 带崩。
      if (!mounted) return;
      // ⚠️ **「被按停」不是出错** ⇒ ⇒ 不许落一条红色错误横幅 ⇒ ⇒
      // **半截回复要救回来**（用户看得见它）⇒ ⇒ 而且要**标出来**（它不是
      // 一条完整的回复）⇒ ⇒ 界面不许说它跑完了。
      //
      // ⚠️ **为什么这一格在这儿**：流被切断时驱动会抛「没有 RUN_FINISHED」
      // ⇒ ⇒ **走不到成功路径** ⇒ ⇒ 不在这儿救 ⇒ ⇒ **已经生成的那半句
      // 凭空消失** ⇒ ⇒ 用户按了停止、屏幕上什么都没留下 ⇒ ⇒ 界面在说假话。
      if (_stoppedThisTurn) {
        state = state.copyWith(
          messages: [
            ...state.messages,
            if (buffer.toString().isNotEmpty)
              ChatMessageModel(
                buffer.toString(),
                ChatRole.assistant,
                createdAt: DateTime.now(),
                stopped: true,
              ),
          ],
          turn: closeTurn(state.turn),
          attachments: [],
          streamingText: '',
        );
        return;
      }
      // ⚠️ **大脑没在跑 ＋ 失败是连接形状 ⇒ 点名真因**（2026-11-20 用户
      // 逐字：「大脑启动前需要有一个 loading 不然用户发了消息就会报错」）。
      //
      // 启动窗口（十几秒）里发的消息，就绪门会等它起来；门等不到（超时／
      // 用户手动停着）⇒ 请求落到没人监听的端口 ⇒ connection refused ⇒
      // 以前这条形状直接进横幅（「Error: SocketException: …」）⇒ 用户
      // 以为 App 坏了。现在换成友好文案 —— **这不是掩盖失败**：请求真的
      // 失败了，横幅照样红，只是说了用户能做的事（「稍等再试」）。
      // ⚠️ 只挑这一档：大脑在跑时的失败**照旧报原文**（那才是要修的东西）。
      final brainUp = _brainRunningProvider?.call() ?? true;
      final connectionShaped =
          e is SocketException ||
          e.toString().contains('SocketException') ||
          e.toString().contains('Connection refused') ||
          e.toString().contains('Connection closed');
      if (!brainUp && connectionShaped) {
        final friendly = currentL10n().chatBrainNotReady;
        state = state.copyWith(
          errorMessage: friendly,
          errorMessageL10nKey: ChatStateL10nKey.errorBrainNotReady,
          // ⚠️ **这一档没有码**（连接形状的失败没有机器码）⇒ ⇒ 显式清掉
          //   ⇒ ⇒ 不许拿**上一次**的旧码说这一次的因。
          errorCode: null,
          messages: [
            ...state.messages,
            ChatMessageModel(friendly, ChatRole.system, createdAt: DateTime.now()),
          ],
          turn: closeTurn(state.turn),
          attachments: [],
          streamingText: '',
        );
        return;
      }
      // ⚠️ **失败要说清是「哪一步」**（2026-12-03）—— 「建会话」这一步
      //   失败 ⇒ ⇒ 界面**按族分因**（大脑那枚数字码）⇒ ⇒ 「没配」「不成立」
      //   「重了」「坏了」在聊天这一格**分得开**。
      //
      // ⚠️⚠️ **但只有「有码」才归因**（2026-12-03 撞出来的）—— 连接形状的
      //   失败（大脑在跑、连不上）**没有族码** ⇒ ⇒ 那正是**真缺陷** ⇒ ⇒
      //   必须**原文照报**（`Error: …`）⇒ ⇒ 不许被友好文案盖掉 ⇒ ⇒
      //   通形:**有码 ⇒ ⇒ 按族说人话；没码 ⇒ ⇒ 原文照报**。
      final int? failureCode = chatErrorCodeOf(e);
      final bool isCreateFailure =
          _turnFailureStage == ChatTurnFailureStage.createConversation;
      final bool canNameFamily = isCreateFailure && failureCode != null;
      final String failureText = canNameFamily
          ? currentL10n().chatSessionCreateFailed(e.toString())
          : 'Error: $e';
      state = state.copyWith(
        errorMessage: failureText,
        errorMessageL10nKey: canNameFamily
            ? ChatStateL10nKey.errorSessionCreateFailed
            : ChatStateL10nKey.errorGeneric,
        errorMessageArg: e.toString(),
        // ⚠️ **码留住**（大脑那枚数字码）⇒ ⇒ 界面**按族分因**不必从文案里猜。
        errorCode: failureCode,
        messages: [
          ...state.messages,
          ChatMessageModel(failureText, ChatRole.system, createdAt: DateTime.now()),
        ],
        turn: closeTurn(state.turn),
        attachments: [],
        streamingText: '',
      );
    } finally {
      // ⚠️ **这一轮收口** ⇒ ⇒ 「正在回复」的灯熄灭 ⇒ ⇒ 然后**轮到队列**
      // ⇒ ⇒ 队首自动发（用户 2026-11-26 裁定：停止后自动发队首）。
      // ⚠️ **打断的那一轮不自动发** ⇒ ⇒ 新的那条优先（队列保持原顺序）。
      await _drainQueue();
    }
  }

  /// **这一轮收口了 ⇒ ⇒ 轮到队列** ⇒ ⇒ 队首自动发。
  Future<void> _drainQueue() async {
    _activeTurnCancel = null;
    if (!mounted) return;
    final TurnFinish finish = _drainQueueOnFinish
        ? finishTurn(state.turn)
        : TurnFinish(closeTurn(state.turn), null);
    _applyTurnState(finish.state);
    final QueuedChatMessage? next = finish.next;
    if (next == null) return;
    final List<ChatMessageModel> echo =
        _queueEchoes.remove(next.id) ?? const <ChatMessageModel>[];
    await _sendToEncephalon(
      next.text,
      prebuiltContent: next.content,
      messageId: next.id,
      localEcho: echo,
    );
  }

  /// 切到**已有的**大脑会话，并把它的历史装进当前对话流。
  ///
  /// ⚠️ 为什么以前切不了：移动端只有**一条**会话（`_currentSessionId`）
  /// ⇒ 会话列表页点开任何一条历史会话，**看到的还是当前那条**
  /// ⇒ 「点了一下像切了会话，实际没切」⇒ **失败长得像成功**。
  /// 而且那个 `sessionId` 是 `context.push(..., extra: {...})` 带过去的，
  /// 路由**压根没读**（⇒ 带过去就丢了）。
  ///
  /// 现在：`_currentSessionId` 指向它 + 历史消息填进 `messages`
  /// ⇒ 下一条消息**续在它上面**（大脑那边也是同一个会话 id）。
  Future<bool> switchTo(String sessionId) async {
    if (sessionId.isEmpty) return false;
    try {
      final conversation = await _encephalonClient.getConversation(
        sessionId,
      );
      _currentSessionId = conversation.id;
      // ⚠️ **换了一段对话 ⇒ ⇒ 上一段带过的图不属于这一段** ⇒ ⇒ 清掉。
      _conversationMedia.clear();
      state = state.copyWith(
        sessionId: conversation.id,
        // 当前会话的**叶区名**（副标签）。会话的「身份」是标题 ——
        // 标题从 ~state.messages~ 派生（屏幕上真正显示的那些消息）⇒ ⇒
        // 界面显示的这条，与下一条消息会落进去的那条，**必然是同一条**。
        activeConversationAgent: conversation.agent,
        // 切成功了 ⇒ 上一次的失败**作废** ⇒ 闸门打开。
        failedSwitchSessionId: null,
        // ⚠️ **人设轮次不画成气泡** —— 大脑把会话的**人设**存成第一条轮次
        // （`role=agent` + `[system] ` 前缀）⇒ 它是**配置**，不是对话 ⇒
        // 原样画出来 ⇒ 用户看到自己的配置原文被当成大脑发言顶在最上面。
        // 口径与服务端一致：`history_of()` 喂模型时也**只跳人设**。
        messages: conversation.history
            .where((t) => !t.isSystemTurn)
            .map(_messageFromTurn)
            .toList(),
        // ⚠️ **切会话 ⇒ 那一轮不算了** ⇒ ⇒ 「正在回复」的灯灭 ⇒ ⇒
        // 而且**队列也清掉**（那些是上一条会话的话 ⇒ ⇒ 留着会发错会话）。
        turn: ChatTurnState(
          mode: state.turn.mode,
          phase: ChatTurnPhase.idle,
          queue: const <QueuedChatMessage>[],
          activeId: null,
        ),
        streamingText: '',
        errorMessage: null,
      );
      return true;
    } catch (e) {
      state = state.copyWith(
        errorMessage: 'Error: $e',
        errorMessageL10nKey: ChatStateL10nKey.errorGeneric,
        errorMessageArg: e.toString(),
        // ⚠️ **不换会话**（当前会话原样留着）⇒ ⇒ 但**记下打不开的是哪条**
        // ⇒ ⇒ ~canChat~ 变假 ⇒ ⇒ 切失败之后**不许再往别的会话里写**
        // ⇒ ⇒ 否则用户以为自己在 B、消息却落进 A ⇒ **消息落错会话**。
        // ⚠️ 界面同时显示的仍是**当前**那条（标题从 ~state.messages~ 派生）
        // ⇒ ⇒ 用户看得见自己还在哪儿 ⇒ ⇒ 这不是「静默」，是「说真话」。
        failedSwitchSessionId: sessionId,
      );
      return false;
    }
  }

  /// 开一条**新的**会话 —— **草稿**：先只在客户端存在，**真有话说**了才在大脑建。
  ///
  /// ⚠️ 为什么不能「点了就建」（2026-11-01 实测大脑的路由表）：
  /// 大脑的 shadow API **没有删会话的端点**（`encephalon/src/api/shadow.rs`
  /// 的路由表只有 list / create / get / messages / messages:stream /
  /// tool-results / import ⇒ **没有 DELETE**）⇒ ⇒ 每点一次「新对话」就往
  /// 大脑塞一条**空**会话 ⇒ ⇒ 而空会话会**落盘**（`FilePersistence` 写
  /// `conversations.json` ⇒ 活过 App 重启）⇒ ⇒ 用户点完「新对话」又返回，
  /// 那条空会话就**永久留在列表里**，而且**删不掉** ⇒ ⇒ 列表被自己的
  /// 垃圾填满 ⇒ ⇒ 「管理多个会话」被「新对话」这个按钮堵住。
  ///
  /// ✅ 现在：**草稿**只在客户端存在 ⇒ 第一条消息发出时才在大脑建
  /// （走 `_sendToEncephalon` 里**已有**的「没有当前会话 ⇒ 先建一条」
  /// 那条路 ⇒ 人设照旧带上）⇒ ⇒ 点「新对话」又返回 ⇒ 大脑**什么都没多**。
  ///
  /// ⚠️ 顺带：草稿**还没有**服务端会话 ⇒ ⇒ 对话页那行「当前会话」不画
  /// （`sessionId == null`）—— 没有会话可指 ⇒ 等第一条消息把它建出来，
  /// 那行自己会出现 ⇒ ⇒ 那时标题 = 用户自己说的第一句话。
  Future<bool> startNewConversation() async {
    // ⚠️ **不在大脑建会话** —— 见上面那段「为什么」。
    _currentSessionId = null;
    // ⚠️ **换了一段对话 ⇒ ⇒ 上一段带过的图不属于这一段** ⇒ ⇒ 清掉。
    _conversationMedia.clear();
    state = state.copyWith(
      // 草稿**还没有**服务端会话 ⇒ ⇒ 这两样要**清空**（不是沿用上一条）。
      sessionId: null,
      activeConversationAgent: null,
      // 新开一条 ⇒ 上一次切会话的失败**作废** ⇒ 闸门打开。
      failedSwitchSessionId: null,
      messages: const [],
      // ⚠️ **新开一条 ⇒ 那一轮不算了** ⇒ ⇒ 而且**队列也清掉**（那些是上一条
      // 会话的话 ⇒ ⇒ 留着会发错会话 ⇒ ⇒ **消息落错会话**）。
      turn: ChatTurnState(
        mode: state.turn.mode,
        phase: ChatTurnPhase.idle,
        queue: const <QueuedChatMessage>[],
        activeId: null,
      ),
      streamingText: '',
      errorMessage: null,
    );
    return true;
  }

  /// 大脑的轮次角色 → 客户端的气泡角色。
  ///
  /// ⚠️ 线上是 `TurnRole` 的小写名：**`user` / `agent`**
  /// —— **不是** `assistant` ⇒ 只认 `assistant` 的话，
  /// **每一句**助手回复都会被画成「系统消息」气泡。
  ChatMessageModel _messageFromTurn(ConversationTurn turn) {
    // ⚠️ **重开重建**（2026-11-20 资料库那一刀）：带产物引用的
    // `[tool_result]` 轮 ⇒ 重建工具卡 —— 图片**按引用**从资料库取回字节
    // 重画（生成时归档过 ⇒ 字节在文档面）。没有引用的老轮次照旧画文本泡
    // —— 没有图硬画一张 = 失败长得像成功。
    final restored = restoredToolCallFromTurnText(
      turn.text,
      at: turn.timestamp,
    );
    if (restored != null) {
      return ChatMessageModel(
        '',
        switch (turn.role) {
          'user' => ChatRole.user,
          'agent' || 'assistant' => ChatRole.assistant,
          _ => ChatRole.system,
        },
        toolCall: restored,
        createdAt: turn.timestamp,
      );
    }
    return ChatMessageModel(
      // 工具结果那轮带 `[tool_result] ` 前缀 ⇒ 那是**协议内部标记**：
      // 用户该看见「工具跑过了」，不该看见前缀本身 ⇒ 剥掉。
      turn.bodyText,
      switch (turn.role) {
        'user' => ChatRole.user,
        'agent' || 'assistant' => ChatRole.assistant,
        _ => ChatRole.system,
      },
      createdAt: turn.timestamp,
      // ⚠️ **重开按引用重画**（2026-12-01）—— 用户轮发过的图片在资料库里，
      // 历史里只有引用；气泡按引用取字节（[ArtifactImageTile]）。
      artifactIds: turn.artifactIds,
      attachmentType: turn.artifactIds.isEmpty
          ? null
          : MultimodalInputType.image,
    );
  }

  // ---- 客户端工具（大脑让这台设备干的活）-------------------------------

  /// **AG-UI 那一路的 driver** —— 真的大脑 ＋ 真门头。
  ///
  /// ⚠️ **门头现取**（baseUrl／apiKey／adminToken 都是 getter）⇒ ⇒
  /// 用户改了地址或钥匙，**下一轮**就用新的 ⇒ ⇒ 不用重建 ChatNotifier。
  AguiDriver _buildAguiDriver() {
    final AguiClient client = AguiClient(
      baseUrl: _encephalonClient.baseUrl,
      readHeaders: () async => shadowReadHeaders(
        apiKey: _encephalonClient.apiKey,
        adminToken: _encephalonClient.adminToken,
      ),
      // ⚠️ **界面文案随用户的语言走** —— 大脑在 `Accept-Language` 里挑语言
      // ⇒ ⇒ 少了这个头 ⇒ ⇒ 脑仓画出来的是**英文**面（`Tasks (0)` /
      // `No tasks yet.`）⇒ ⇒ 中文 App 里中英混排。
      //
      // ⚠️ **形状**：App 的语言码（`zh` / `en`）⇒ ⇒ 脑仓按连字符切主语言
      // 那一档认得（`a2ui_i18n.rs::from_accept_language`）。
      localeProvider: () => currentL10n().localeName,
      // ⚠️ **复用同一个运输层** ⇒ ⇒ 不每轮新建连接。
      httpClient: _aguiHttp,
    );
    return AguiDriver(
      client: client,
      executeTool: (AguiToolCall call) => _executeAguiTool(call),
    );
  }

  /// **AG-UI 那一路的设备工具执行器** —— driver 叫它。
  ///
  /// ⚠️ 与 legacy 路的区别只有**一处**：结果怎么回传。
  /// · legacy 路 ⇒ 走 /tool-results 旁路（_reportToolResult）；
  /// · AG-UI 路 ⇒ 大脑**不等** ⇒ ⇒ 结果**随下一次请求**带回去 ⇒ ⇒
  ///   这里**只执行**，回传由 driver 交给它（它自己拼进下一次请求）。
  ///
  /// ⚠️ **失败不许长得像成功**：判不下去 ⇒ ⇒ 卡片写明原因 ＋ 回传带 error。
  Future<AguiToolOutcome> _executeAguiTool(AguiToolCall call) async {
    // ⚠️ **调用 id** —— 大脑 AG-UI 路**一定**带（toolCallId）⇒ ⇒ 用它
    // ⇒ ⇒ 卡片与「随下一次请求带回去」的那条 tool 消息**对得上号**。
    // 万一大脑没带 ⇒ ⇒ 自己兜一个（与 legacy 路同一处兜底口径）。
    final String callId = call.toolCallId.isEmpty
        ? 'agui-tool-${_toolCallCounter++}-${call.toolCallName}'
        : call.toolCallId;
    final AguiToolDecision decision = decideAguiToolCall(
      name: call.toolCallName,
      argsJson: call.args,
      registry: _clientTools,
      modeFor: _capabilityModeFor,
    );
    if (!decision.ok) {
      _upsertToolCall(
        ToolCallModel(
          id: callId,
          name: call.toolCallName,
          status: ToolCallStatus.failed,
          errorText: decision.error,
        ),
      );
      // ⚠️ **失败也是「已回传」** —— 这条失败结果**随下一次请求**带回去
      // ⇒ ⇒ 大脑那边立刻就知道「这个活干不了」⇒ ⇒ 卡片不许停在「还没
      // 回传」⇒ ⇒ 那是**界面在说谎**。
      _markAguiToolReported(callId);
      return AguiToolOutcome(ok: false, content: '', error: decision.error);
    }
    final ClientTool tool = decision.tool!;
    final Map<String, dynamic> args = decision.args;

    // ⚠️ **先把卡片挂上** ⇒ ⇒ 用户立刻看见「大脑要干这个活」
    // ⇒ ⇒ （legacy 路也是先挂卡片再执行 ⇒ ⇒ 同一口径
    // ⇒ ⇒ 卡片不会凭空出现，也不会晚半拍才冒出来）。
    final ToolCallModel model = ToolCallModel(
      id: callId,
      name: tool.name,
      description: tool.description,
      capability: tool.capability,
      requiredPermissions: requiredPermissionsOf(tool.capability),
      args: args,
    );
    _upsertToolCall(model);

    // ⚠️ **要不要问用户** —— 与 legacy 路同一处判（档位是运行时读的）。
    if (_needsApproval(tool)) {
      final ToolCallModel pending =
          model.copyWith(status: ToolCallStatus.awaitingApproval);
      _pendingToolCalls[callId] = _PendingToolCall(
        sessionId: _currentSessionId ?? '',
        model: pending,
        tool: tool,
      );
      _upsertToolCall(pending);
      final Completer<AguiToolOutcome> completer =
          _aguiApprovals[callId] ??= Completer<AguiToolOutcome>();
      return completer.future;
    }

    // 直接执行（**不回传** legacy 旁路 ⇒ ⇒ 结果由 driver 随下一次请求带回去）。
    final (bool ok, Object? result, String? errorText) = await _runToolCall(
      sessionId: _currentSessionId ?? '',
      callId: callId,
      tool: tool,
      args: args,
      reportToEncephalon: false,
    );
    // ⚠️ **「结果已交回大脑」要如实标出来** —— AG-UI 路是「随**下一次请求**
    // 带回去」⇒ ⇒ 那**也是**回传 ⇒ ⇒ 卡片上「已回传」那一格该亮
    // ⇒ ⇒ 不亮 ⇒ ⇒ 用户以为大脑那头还没收到（其实早就收到了）。
    _markAguiToolReported(callId);
    return toToolOutcome(ok, result, errorText);
  }

  /// 把那张工具卡片标成「结果已交回大脑」。
  void _markAguiToolReported(String callId) {
    final ToolCallModel? current = _toolCallById(callId);
    if (current == null) return;
    _upsertToolCall(current.copyWith(reported: true));
  }

  /// 这个工具**要不要先问用户**。
  ///
  /// 两道闸：
  /// 1. 工具自己声明的 `requiresApproval`（普通工具用）；
  /// 2. **能力档位** —— 带能力的工具看用户配的那一档：
  ///    「每次询问」⇒ 要点头；「完全访问」⇒ 直接跑。
  ///
  /// ⚠️ 档位是**运行时**读的（用户随时能在设置里改）⇒ ⇒ 不能在
  /// 工具注册那一刻就定下来 ⇒ ⇒ 所以这件事**不能**只靠
  /// `ClientTool.requiresApproval` 那个注册期字段来表达。
  bool _needsApproval(ClientTool tool) {
    if (tool.requiresApproval) return true;
    final capability = tool.capability;
    if (capability == null) return false;
    if (_capabilityModeFor(capability) != AuthorizationMode.askEveryTime) {
      return false;
    }
    // ⚠️ **手机操作：一轮只问第一次** —— 同一轮里用户已经点过头、
    // 且本轮没见过敏感目标 ⇒ 后续调用直接放行。
    // 敏感目标一出现（[_sensitiveTargetSeenThisTurn] 置位）⇒ 缓存已作废 ⇒ 照问。
    if (capability == Capability.mobileUse &&
        _turnGrantedMobileUse.contains(capability) &&
        !_sensitiveTargetSeenThisTurn) {
      return false;
    }
    return true;
  }

  /// 当前档位下「彻底关闭」的那些能力，对应的工具名。
  ///
  /// ⚠️ **每次发送时重算** —— 档位是运行时可改的（用户随时能在设置里改）
  /// ⇒ ⇒ 用户一改档位，下一条消息发给模型的 `tools` 数组就跟着变
  /// ⇒ ⇒ 不用重建 ChatNotifier（那会把整段对话冲掉）。
  Set<String> _disabledCapabilityToolNames() {
    return {
      // 用户说「彻底关闭」的那些能力。
      ...disabledCapabilityToolNames(_clientTools, _capabilityModeFor),
      // ⚠️ **平台压根没有**的那些能力（iOS 上的短信）——
      // 效果与「彻底关闭」一样（模型看不见），但**原因不同**
      // ⇒ ⇒ 两者都要算进去，否则模型会调一个注定失败的工具。
      ...unsupportedCapabilityToolNames(_clientTools),
    };
  }

  /// 轮末把工具轨迹喂给「思维定式」（fire-and-forget：失败只记日志，
  /// 绝不影响对话本身 —— 数据面永远不能挡住对话面）。
  void _flushToolTrajectory() {
    if (_turnToolTrajectory.isEmpty) return;
    final steps = List<Map<String, dynamic>>.of(_turnToolTrajectory);
    _turnToolTrajectory.clear();
    _encephalonClient
        .ingestTrace(
          source: 'agent:shadow-mobile',
          trajectory: steps,
          userInput: _turnUserInput,
          intentSignature: intentSignatureOf(_turnUserInput),
        )
        .catchError((Object e) {
          _log.warning('ingestTrace failed: $e');
        });
  }

  /// 执行一个客户端工具，然后把结果回传大脑。
  Future<(bool, Object?, String?)> _runToolCall({
    required String sessionId,
    required String callId,
    required ClientTool tool,
    required Map<String, dynamic> args,
    // ⚠️ **回传要不要走 legacy 旁路** —— AG-UI 路大脑**不等** ⇒ ⇒ 结果
    // **随下一次请求**带回去 ⇒ ⇒ 那条路**不许**再 POST 一次。
    bool reportToEncephalon = true,
  }) async {
    final current = _toolCallById(callId);
    if (current != null) {
      _upsertToolCall(current.copyWith(status: ToolCallStatus.running));
    }

    final watch = Stopwatch()..start();
    Object? result;
    String? errorText;
    var ok = true;
    try {
      // ⚠️ 优先走「带本次调用上下文」的那一格：记账的 clientEntryId 由
      //    callId 派生 ⇒ ⇒ 同一次调用的重试/重批共用一个幂等键。
      final withContext = tool.executeWithContext;
      result = withContext != null
          ? await withContext(
              args,
              ClientToolContext(
                toolCallId: callId,
                attachmentArtifactIds: _turnAttachmentArtifactIds,
              ),
            )
          : await tool.execute(args);
    } catch (e) {
      ok = false;
      errorText = e.toString();
    }
    final elapsed = watch.elapsedMilliseconds;

    // ⚠️ **敏感目标守卫**：手机操作一族触到支付类前台包 ⇒ 本轮的
    // 「一轮一次」立即作废 ⇒ 后续每一步都重新问（用户拍板：支付等
    // 更敏感的行为除外，仍逐次确认）。读屏结果里的 foregroundPackage
    // 是客户端唯一机械可见的「现在在谁家 App 里」⇒ 判它。
    if (tool.capability == Capability.mobileUse && result is Map) {
      final foreground = result['foregroundPackage'] as String?;
      if (isSensitiveForegroundPackage(foreground)) {
        _sensitiveTargetSeenThisTurn = true;
        _turnGrantedMobileUse.clear();
      }
    }

    // ⚠️ **历史工具记录**：执行完成即入本轮轨迹（成功失败都记 ——
    // learner 蒸馏成功的成 flow 草稿；意图检索靠它避开失败路径）。
    _turnToolTrajectory.add(<String, dynamic>{
      'tool': tool.name,
      'ok': ok,
      'at': DateTime.now().toUtc().toIso8601String(),
    });

    final base =
        _toolCallById(callId) ??
        ToolCallModel(id: callId, name: tool.name, args: args);
    _upsertToolCall(
      base.copyWith(
        status: ok ? ToolCallStatus.succeeded : ToolCallStatus.failed,
        result: result,
        errorText: errorText,
        latencyMs: elapsed,
        // ⚠️ **界面那一半** —— surface id 从工具结果里取
        // ⇒ ⇒ 消息里画的就是**这次调用**画出来的那块界面
        // ⇒ ⇒ 不是另开一块面板。
        a2uiSurfaceIds: a2uiSurfaceIdsFromToolResult(result),
      ),
    );

    if (reportToEncephalon) {
      await _reportToolResult(
        sessionId,
        callId,
        tool.name,
        ok: ok,
        // ⚠️ **模型那一半只有 `report`** —— 组件树不进模型上下文
        // （见 `pickReportPayload`）⇒ ⇒ 与桌面端同一条规则。
        result: pickReportPayload(
          result ?? <String, dynamic>{'error': errorText},
        ),
      );
    }
    return (ok, result, errorText);
  }

  /// 把执行结果回传大脑。
  ///
  /// 回传失败**不能**把整条对话带崩 —— 工具在本地已经做完了，
  /// 用户看到的结果是真的；只是大脑那头模型还在等。这两件事
  /// 在卡片上分开显示（[ToolCallModel.reported] /
  /// [ToolCallModel.reportErrorText]）。
  Future<void> _reportToolResult(
    String sessionId,
    String callId,
    String name, {
    required bool ok,
    required Object? result,
  }) async {
    try {
      await _encephalonClient.reportToolResult(
        sessionId,
        name: name,
        toolCallId: callId,
        result: result,
        ok: ok,
      );
      final base =
          _toolCallById(callId) ?? ToolCallModel(id: callId, name: name);
      _upsertToolCall(base.copyWith(reported: true));
    } catch (e) {
      _log.warning('tool result report failed for $name: $e');
      final base =
          _toolCallById(callId) ?? ToolCallModel(id: callId, name: name);
      _upsertToolCall(
        base.copyWith(reportErrorText: 'not reported to encephalon: $e'),
      );
    }
  }

  /// 用户点了「允许」—— 执行这个工具并把结果回传大脑。
  Future<void> approveToolCall(String callId) async {
    final pending = _pendingToolCalls.remove(callId);
    if (pending == null) return;
    // ⚠️ 「手机操作」点头一次 ⇒ 记入本轮缓存 ⇒ 同轮后续同族调用不再弹
    // （一轮一次；敏感目标出现时由 [_runToolCall] 把缓存作废）。
    if (pending.tool.capability == Capability.mobileUse) {
      _turnGrantedMobileUse.add(Capability.mobileUse);
    }
    // ⚠️ **AG-UI 路**：结果**随下一次请求**带回去 ⇒ ⇒ **不走** legacy 旁路
    // ⇒ ⇒ 执行完把结果交给那个 Completer ⇒ ⇒ driver 接着续轮。
    final Completer<AguiToolOutcome>? aguiCompleter =
        _aguiApprovals.remove(callId);
    if (aguiCompleter != null) {
      final (bool ok, Object? result, String? errorText) = await _runToolCall(
        sessionId: pending.sessionId,
        callId: callId,
        tool: pending.tool,
        args: pending.model.args,
        reportToEncephalon: false,
      );
      final AguiToolOutcome outcome = toToolOutcome(ok, result, errorText);
      // ⚠️ 同上：AG-UI 路的结果也是「回传」⇒ ⇒ 卡片要亮「已回传」。
      _markAguiToolReported(callId);
      if (!aguiCompleter.isCompleted) aguiCompleter.complete(outcome);
      return;
    }
    await _runToolCall(
      sessionId: pending.sessionId,
      callId: callId,
      tool: pending.tool,
      args: pending.model.args,
    );
  }

  /// 用户点了「拒绝」—— 把拒绝本身回传大脑，
  /// 模型才知道这条路走不通（而不是干等着）。
  Future<void> denyToolCall(String callId) async {
    final pending = _pendingToolCalls.remove(callId);
    if (pending == null) return;
    // ⚠️ **AG-UI 路**：拒绝也要**结束**那一格 ⇒ ⇒ 否则 driver 永远等着
    // ⇒ ⇒ 「模型在等一个永远不会来的结果」⇒ ⇒ 那是失败长得像成功。
    final Completer<AguiToolOutcome>? aguiCompleter =
        _aguiApprovals.remove(callId);
    if (aguiCompleter != null) {
      _upsertToolCall(
        pending.model.copyWith(
          status: ToolCallStatus.failed,
          errorText: 'denied by user',
        ),
      );
      if (!aguiCompleter.isCompleted) {
        aguiCompleter.complete(
          const AguiToolOutcome(
            ok: false,
            content: '',
            error: 'denied by user',
          ),
        );
      }
      // ⚠️ **拒绝也是「已回传」** —— 拒绝这件事**随下一次请求**带回去
      // ⇒ ⇒ 模型知道这条路走不通（而不是干等）⇒ ⇒ 卡片不许停在「还没
      // 回传」。
      _markAguiToolReported(callId);
      return;
    }
    _upsertToolCall(
      pending.model.copyWith(
        status: ToolCallStatus.failed,
        errorText: 'denied by user',
      ),
    );
    await _reportToolResult(
      pending.sessionId,
      callId,
      pending.tool.name,
      ok: false,
      result: <String, dynamic>{'error': 'denied by user'},
    );
  }

  /// 把工具调用的最新状态写回对话流里那张卡片。
  void _upsertToolCall(ToolCallModel model) {
    // ⚠️ 工具是在**后台**跑的（执行 + 回传不阻塞 SSE 读循环）。
    // 用户在工具跑完之前离开页面 ⇒ notifier 已经被 dispose ⇒
    // 这时候再写 `state` 会抛「Bad state: Tried to modify a disposed
    // provider」。所以每次写之前先看一眼自己还在不在。
    if (!mounted) return;
    final messages = List<ChatMessageModel>.from(state.messages);
    final index = messages.indexWhere((m) => m.toolCall?.id == model.id);
    if (index >= 0) {
      final existing = messages[index];
      messages[index] = ChatMessageModel(
        existing.content,
        existing.role,
        attachmentPath: existing.attachmentPath,
        attachmentType: existing.attachmentType,
        toolCall: model,
        createdAt: existing.createdAt,
        tokenStats: existing.tokenStats,
      );
    } else {
      messages.add(ChatMessageModel('', ChatRole.assistant, toolCall: model));
    }
    state = state.copyWith(messages: messages);
  }

  /// 按调用 id 找到对话流里那张工具卡片。
  ToolCallModel? _toolCallById(String id) {
    // ⚠️ 读 `state` 在 dispose 之后**也会抛**（不只是写）。
    // 工具在后台跑，用户可能已经离开页面了 ⇒ 先看自己在不在。
    if (!mounted) return null;
    for (final message in state.messages) {
      final call = message.toolCall;
      if (call != null && call.id == id) return call;
    }
    return null;
  }

  /// **朗读最后一条回复**（气泡上那个喇叭按钮）。
  ///
  /// ⚠️ 被跳过了（设备「该安静」）⇒ ⇒ **标到那条气泡上** ⇒ ⇒ 用户看得见
  /// 「为什么没声」＋ 有一个「仍要朗读」可点。
  Future<void> speakLastResponse() async {
    final lastAssistant = state.messages.lastWhere(
      (m) => m.role == ChatRole.assistant,
      orElse: () => ChatMessageModel('', ChatRole.assistant),
    );
    if (lastAssistant.content.isNotEmpty) {
      await speakText(lastAssistant.content);
    }
  }

  /// **朗读一段文字**。
  ///
  /// [force] **用户点「仍要朗读」** ⇒ ⇒ 绕过安静判定（他执意要听 ⇒ ⇒ 替
  /// 他省算力就是替他做主）。
  ///
  /// ⚠️ **OpenUI 程序 ⇒ ⇒ 念「人话」，不念源码**（与自动朗读**同一条口径**）
  /// ⇒ ⇒ 「自动朗读念源码、手动朗读念人话」那种两套话不会发生。
  Future<void> speakText(String text, {bool force = false}) async {
    if (text.isEmpty) return;
    final say = _speechFor(text);
    // ⚠️ **程序但没有可念的人话 ⇒ ⇒ 不出声** ⇒ ⇒ **绝不回落成念源码**
    // （那正是这个缺陷本身：用户点了朗读，念出来却是代码）。
    if (!say.speakable) return;
    final result = await _ttsEngine.speak(
      say.text,
      lang: say.locale,
      lobe: state.activeConversationAgent,
      force: force,
    );
    if (result.skipped) {
      _markLastAssistantTtsSkipped(result.reason);
    }
  }

  /// **这一段回复 ⇒ 要念的话**（+ 念它用哪个语种）。
  ///
  /// ⚠️ **OpenUI 程序 ⇒ ⇒ 念「人话」，不念源码**（缺陷真身，2026-12-17）：
  /// 自动朗读与手动朗读**都走这一条** ⇒ ⇒ 两端**同一口径**
  /// （桌面端那份在 lib/openui/speech.ts ⇒ ⇒ 跨端契约由
  /// fixtures/openui/speech-cases.json 钉着）。
  ///
  /// ⚠️ **普通回复 ⇒ ⇒ 原样念**（普通对话**一个字都不受影响**）。
  ({String text, String locale, bool speakable}) _speechFor(String raw) {
    final reply = speakableReply(raw);
    if (reply == null) {
      return (text: '', locale: 'zh-CN', speakable: false);
    }
    return (
      text: reply.text,
      locale: reply.locale ?? 'zh-CN',
      speakable: reply.text.trim().isNotEmpty,
    );
  }

  /// **把「这条回复被跳过了朗读」标到气泡上** ⇒ ⇒ 用户看得见「为什么没
  /// 声」＋ 有一个「仍要朗读」可点。
  void _markLastAssistantTtsSkipped(String? reason) {
    // ⚠️ **dispose 之后读 state 也会抛** ⇒ ⇒ 先问还在不在。
    if (!mounted) return;
    final messages = state.messages;
    if (messages.isEmpty) return;
    final idx = messages.lastIndexWhere((m) => m.role == ChatRole.assistant);
    if (idx < 0) return;
    final updated = [...messages];
    updated[idx] = messages[idx].copyWith(
      ttsSkipped: true,
      ttsSkipReason: reason,
    );
    state = state.copyWith(messages: updated);
  }

  Future<void> playVoiceMessage(int index) async {
    if (index < 0 || index >= state.messages.length) return;
    final message = state.messages[index];
    if (message.attachmentType != MultimodalInputType.voice &&
        message.attachmentType != MultimodalInputType.audio) {
      return;
    }
    await _ttsEngine.speak(
      message.content.isNotEmpty ? message.content : 'Audio message',
      lobe: state.activeConversationAgent,
    );
  }

  // ---- 消息动作（长按毛玻璃菜单的后半）---------------------------------

  /// 撤销：把这条气泡从**当前对话视图**里拿掉。
  ///
  /// - **用户消息** ⇒ 连它引发的回复一起拿掉（从这条起整段截断）——
  ///   留一条「孤儿回复」会让人以为回复凭空悬着。
  /// - **助手 / 系统消息** ⇒ 只拿掉这一条。
  ///
  /// ⚠️ 大脑 shadow API 没有「删一条轮次」的端点 ⇒ 服务端那份记录动不了
  /// ⇒ 撤销是**当前视图**的动作：切走再切回来，服务端历史原样回来。
  /// 这是**说出来的**限制，不是静默 —— 别把「视图撤了」当成「服务端撤了」。
  // ---- 引用（长按气泡 ⇒ ⇒ 引用到输入框）--------------------------------

  /// 长按一条消息 ⇒ ⇒ **引用**它（引用条出现在输入框上方）。
  ///
  /// ⚠️ **只有有文字的那条能引用**：工具卡片的 `content` 是空的、附件气泡
  /// 的是**路径** ⇒ ⇒ 引用它们没有意义 ⇒ ⇒ 那一格在菜单里就被裁掉了
  /// （见 `message_action_sheet.dart` 的 `canQuote`）。
  void quoteMessage(int index) {
    if (index < 0 || index >= state.messages.length) return;
    final ChatMessageModel msg = state.messages[index];
    if (msg.content.trim().isEmpty) return;
    state = state.copyWith(
      quotedMessage: QuotedMessage(
        role: msg.role,
        text: msg.content,
        index: index,
      ),
    );
  }

  /// 取消引用（引用条上的 ×）⇒ ⇒ 待发的那句**回到没引用的样子**。
  void clearQuotedMessage() {
    if (state.quotedMessage == null) return;
    state = state.copyWith(quotedMessage: null);
  }

  /// 把「待引用的那条」拼进这句话，并**用掉**那个引用。
  ///
  /// ⚠️ **用完即清**：引用是**草稿**，不是历史 ⇒ ⇒ 不清的话，下一句
  /// 普通发言也会带着它 ⇒ ⇒ 而那不是用户说的。
  ///
  /// ⚠️ **标记取自 l10n** ⇒ ⇒ 这一格**不写死**中文 ⇒ ⇒ 英文界面下模型
  /// 看到的也是英文标记。
  String _consumePendingQuote(String prompt) {
    final QuotedMessage? quote = state.quotedMessage;
    if (quote == null) return prompt;
    state = state.copyWith(quotedMessage: null);
    return composeQuotedPrompt(
      quoted: quote.text,
      prompt: prompt,
      marker: currentL10n().chatQuoteMarker,
    );
  }

  void undoMessage(int index) {
    if (state.isLoading) return; // 回复流式生成中 ⇒ 列表不动
    if (index < 0 || index >= state.messages.length) return;
    final messages = List<ChatMessageModel>.from(state.messages);
    final isUser = messages[index].role == ChatRole.user;
    messages.removeRange(index, isUser ? messages.length : index + 1);
    state = state.copyWith(messages: messages);
  }

  /// 把一条**「主动消息」**落进**当前对话流** —— 返回 `true` ＝ 真落进去了。
  ///
  /// ## 这一格是「会话内呈现」那一半
  ///
  /// ⚠️ **桌面端口径**：桌面端 `appendProactiveToConversation` 也是往
  /// **当前会话**里插一条 `role=assistant` ⇒ ⇒ 两端的体验一致。
  ///
  /// ⚠️ **落的是客户端的对话流**（大脑那侧不存这一条）⇒ ⇒ 与桌面端同一条
  /// 口径 ⇒ ⇒ 切会话／重开 App 之后它不在流里（**常驻通知**那一半才是
  /// 「穿透」的那一半 —— 手机上 App 被杀掉时只有它还在）。
  ///
  /// ⚠️ **空正文 ⇒ ⇒ 不落**（落一条空气泡＝什么都没说）。
  bool appendProactiveMessage(String text) {
    final body = text.trim();
    if (body.isEmpty) return false;
    // ⚠️ **dispose 之后写 state 会抛** ⇒ ⇒ 先问还在不在。
    if (!mounted) return false;
    state = state.copyWith(
      messages: [
        ...state.messages,
        ChatMessageModel(
          body,
          ChatRole.assistant,
          createdAt: DateTime.now(),
          proactive: true,
        ),
      ],
    );
    return true;
  }

  /// 重试：以这条**用户消息**的原文重发（它和它后面的一切先撤掉）。
  Future<void> retryFromUserMessage(int index) async {
    if (state.isLoading) return;
    final messages = state.messages;
    if (index < 0 || index >= messages.length) return;
    if (messages[index].role != ChatRole.user) return;
    final prompt = messages[index].content;
    if (prompt.isEmpty) return;
    state = state.copyWith(messages: [...messages.sublist(0, index)]);
    // ⚠️ **直调漏斗，不走 [generateResponse]** ⇒ ⇒ 「重发原文」就是原文
    // ⇒ ⇒ 不会把**现在**待引用的那条也拼进去（那句话是用户**下一句**
    // 要说的东西，不是这一句的）。
    await _sendToEncephalon(prompt);
  }

  /// 重试：重新生成这条**助手回复** —— 按它前面最近的一条用户消息。
  Future<void> retryAssistantMessage(int index) async {
    if (state.isLoading) return;
    final messages = state.messages;
    if (index < 0 || index >= messages.length) return;
    if (messages[index].role != ChatRole.assistant) return;
    var userIdx = -1;
    for (var i = index - 1; i >= 0; i--) {
      if (messages[i].role == ChatRole.user) {
        userIdx = i;
        break;
      }
    }
    if (userIdx < 0) return;
    final prompt = messages[userIdx].content;
    if (prompt.isEmpty) return;
    state = state.copyWith(messages: [...messages.sublist(0, userIdx)]);
    // ⚠️ 同上：**直调漏斗** ⇒ ⇒ 重新生成的是**原来那句**（不带引用）。
    await _sendToEncephalon(prompt);
  }

  /// 重试上一次失败的发送（错误横幅上的「重试」）。
  ///
  /// 失败时用户消息已经**乐观地**进了列表（[_sendToEncephalon] 先插
  /// 气泡再发请求）⇒ 「重试」＝ 撤掉它和它后面的一切（包括那条 system
  /// 错误气泡）⇒ 用原文重发。
  Future<void> retryLastFailure() async {
    if (state.isLoading) return;
    // ⚠️ 切会话失败的闸门还关着 ⇒ 不知道自己在哪条会话 ⇒ 不许重试
    // （与 [_sendToEncephalon] 的漏斗同一条规则，别绕过去）。
    if (state.failedSwitchSessionId != null) return;
    var userIdx = -1;
    for (var i = state.messages.length - 1; i >= 0; i--) {
      if (state.messages[i].role == ChatRole.user) {
        userIdx = i;
        break;
      }
    }
    if (userIdx < 0) return;
    await retryFromUserMessage(userIdx);
  }

  /// 清空当前对话。
  ///
  /// **不再**释放本地引擎（本地 LiteRT 已下线）——以前这里
  /// `release()` 掉引擎再 `_initLiteRT()` 重来一遍。
  ///
  /// 也**不**销毁多模态管理器：它的 `dispose()` 会把录音器关掉，
  /// 而这个管理器是被复用的 —— 销毁一次之后语音录制就永久失灵了。
  /// 会话 id 一并清掉，下一条消息在大脑侧开一个**新会话**。
  Future<void> reset() async {
    _currentSessionId = null;
    // ⚠️ **对话清空 ⇒ ⇒ 带过的图也不属于下一段** ⇒ ⇒ 清掉。
    _conversationMedia.clear();
    state = const ChatState();
  }

  /// **把一条失败写进横幅**（说真话）—— 陪伴模式「退出」那一格用。
  ///
  /// ⚠️ **为什么需要它**（2026-12-19 这一刀）—— 退出陪伴时相机若没能还
  /// ⇒ ⇒ 那句失败写在 `conversationModeProvider.errorMessage` 里 ⇒ ⇒
  /// ⇒ ⇒ 而**陪伴条已经拆了** ⇒ ⇒ 那一格**没人看了** ⇒ ⇒ 写那儿＝没写
  /// ⇒ ⇒ ⇒ 失败又变成**静默**（失败长得像成功那一族）⇒ ⇒ 这一格把失败
  /// ⇒ ⇒ **递到聊天那条的横幅**上 ⇒ ⇒ 横幅**留着**（能手动关）。
  void reportFailure(String message) {
    state = state.copyWith(
      errorMessage: message,
      // ⚠️ **族码要一起清** —— 不许拿**上一次**的族去说这一次的因
      // ⇒ ⇒ （`displayErrorMessage` 只在有族时才用自己的文案 ⇒ ⇒
      // ⇒ ⇒ 族留着 ⇒ ⇒ 这一次的原文会被族文案盖掉 ⇒ ⇒ 说错因）。
      errorMessageL10nKey: null,
      errorMessageArg: null,
    );
  }

  void clearError() {
    state = state.copyWith(
      errorMessage: null,
      // ⚠️ 关掉横幅 = 用户明确接受「我就留在当前这条会话里」⇒ ⇒ 闸门打开
      // ⇒ ⇒ 这时候界面必须**显示当前会话**（标题从 ~state.messages~ 派生）
      // ⇒ ⇒ 「消息落到哪条会话」依然不靠猜。
      failedSwitchSessionId: null,
    );
  }
}

/// **最近一次发出去的图片路径**（模块级）。
///
/// ⚠️ **为什么是模块级**：解析参考图的那个闭包在**provider 那一层**造
/// （它才有 `ref` ⇒ 才拿得到资料库），而「刚发出去的那张图」是
/// **notifier** 记的 ⇒ ⇒ 两边要碰同一个格子 ⇒ ⇒ 进程内一份。
String? _lastSentImagePath;

/// **最近一次发出去的图，在资料库里的引用**（模块级，2026-12-04）。
///
/// ⚠️ 与 [_lastSentImagePath] 同一批、同一时刻记（归档成功才有 id）；
/// **没有图的轮次不动它** —— 它记的是「最近一次」，不是「这一轮」。
/// ⚠️ 资料库那份**跨缓存清理有效** ⇒ ⇒ 「刚发的那张图」的取图顺序是
/// 资料库优先、缓存路径兜底（`ChatBackgroundService.resolveFromConversation`）。
List<String> _lastSentImageArtifactIds = const <String>[];

/// 这一轮用户发的图，在资料库里的 artifactId（发送那一刻归档）。
///
/// ⚠️ 工具执行时要把它们带上（记账的证据图就是这一轮的那张）⇒ ⇒
/// `ClientToolContext.attachmentArtifactIds`；每轮发送开头重置。
List<String> _turnAttachmentArtifactIds = const <String>[];

/// Provider for TtsEngine
final ttsEngineProvider = Provider<TtsEngine>((ref) {
  return TtsEngine();
});

/// Provider for ChatNotifier
final chatProvider = StateNotifierProvider<ChatNotifier, ChatState>((ref) {
  // ⚠️ **聊天图片归档**（2026-12-01 用户口径：所有聊天图片都归档）——
  // `StateNotifier` 没有 `ref` ⇒ ⇒ 在这里 `ref.read` 完**注进去**。
  // 归档失败返回 null（图照样发，只是资料库里没有 ⇒ 如实降级）。
  Future<String?> archiveChatImage({
    required String name,
    required Uint8List bytes,
    required String mime,
  }) async {
    try {
      final doc = await ref
          .read(documentsClientProvider)
          .upload(
            name: name,
            bytes: bytes,
            mime: mime,
            source: 'chat_attachment',
          );
      return doc.id;
    } catch (e) {
      // 归档失败不挡发送；原因记日志（界面不把「没归档」说成「没发出去」）。
      Logger('ChatProvider').warning('archiveChatImage failed: $e');
      return null;
    }
  }

  return ChatNotifier(
    ref.watch(ttsEngineProvider),
    ref.watch(encephalonClientProvider),
    // ⚠️ **默认渲染档落盘**（既有 `app_settings` 表 ⇒ 不新开表）—— 注入
    // 仓储而不是在 notifier 里自己 new ⇒ ⇒ 判据能换掉它（内存替身）。
    settings: ref.read(appSettingsRepositoryProvider),
    // 「大脑在不在跑」—— **现读**（函数）⇒ 启动 → 就绪的切换立刻生效，
    // 不必重建 ChatNotifier（重建会把当前对话冲掉）。
    brainRunningProvider: () =>
        ref.read(encephalonMobileProvider).status ==
        EncephalonMobileStatus.running,
    // 人设：提示词设置页存的那份（没设置就用默认人设）。
    // 用 read 而不是 watch —— 改人设不该重建 ChatNotifier（会把当前对话冲掉）。
    systemPromptProvider: () {
      final base =
          ref.read(customPromptProvider) ??
          MainAgentPrompt.defaultSystemPrompt;
      // ⚠️ **影的名字**（2026-11-30）—— 用户起过名 ⇒ 附在**最后**：
      // 名字是「这个实例叫什么」的当下事实，不该被用户自己写的人设盖住
      // （人设里不写名字时，这一句仍然生效）。
      final name = ref.read(shadowNameProvider)?.trim();
      if (name == null || name.isEmpty) return base;
      return '$base\n\n## 你的名字\n'
          '用户给你起的名字是「$name」。自我介绍、自称、被问到「你是谁」时都用这个名字，'
          '不要自称「影」或「AI 助手」。';
    },
    // 客户端工具 —— 大脑让**这台设备**干的活。
    //
    // A2UI 那个 service —— **注进去**（`ChatNotifier` 是 `StateNotifier`，
    // 它**没有 `ref`** ⇒ ⇒ 那一格只能注入 ⇒ ⇒ 2026-11-17 修的编译缺口）。
    a2uiAgentService: ref.watch(a2uiAgentServiceProvider),
    // 聊天图片归档（注入；`ChatNotifier` 没有 `ref`）。
    archiveChatImage: archiveChatImage,
    //
    // 主题色 / 明暗走的是**用户的外观偏好** provider，和设置页改的
    // 是同一份 ⇒ 模型让手机换主题，换完设置页里也是同一个值。
    clientTools: buildMobileClientTools(
      // ⚠️ **「大脑问这台设备要一帧」那一半**（2026-12-17 这一刀）——
      // 相机开一下 → 拍**一**帧 → 推进大脑的槽 ⇒ ⇒ 续轮里大脑就有画面了。
      //
      // ⚠️ **失败不许长得像成功**：拍不到 ⇒ ⇒ 工具**抛** ⇒ ⇒ 大脑那边
      // 「error 在场 ⇒ 状态就是 failed」⇒ ⇒ 原因原样冒给用户。
      captureVisualSnapshot: () async {
        final VisualSnapshotCapture capture = buildVisualSnapshotCapture(
          collector: ref.read(videoCollectorProvider),
          pushSnapshot:
              ref.read(encephalonClientProvider).pushVisualSnapshot,
        );
        final VisualSnapshotCaptureResult result =
            await capture.captureAndPush();
        return <String, dynamic>{
          'ok': result.ok,
          if (result.error != null) 'error': result.error,
          if (result.cameraId != null) 'camera_id': result.cameraId,
          if (result.bytes != null) 'bytes': result.bytes,
        };
      },
      setAccentColor: (color) =>
          ref.read(themeAppearanceProvider.notifier).setAccentColor(color),
      setDarkMode: (dark) async => ref
          .read(themeModeProvider.notifier)
          .setThemeMode(dark ? ThemeMode.dark : ThemeMode.light),
      // ⚠️ **「跟随系统」那一半**（明暗档的默认档）—— 不接 ⇒ 工具对
      // `system=true` 响亮失败 ⇒ 模型只好把它翻成某一档（看着像成功了）。
      setFollowSystem: () async => ref
          .read(themeModeProvider.notifier)
          .setThemeMode(ThemeMode.system),
      // ⚠️ **聊天背景**（2026-11-17）—— 与设置页改的是**同一份**
      // （`themeAppearanceProvider`）⇒ ⇒ 模型换完背景，设置页里也是
      // 同一个值 ⇒ ⇒ 两边不会各说各话。
      //
      // ⚠️ 落盘路径**由原生层给**（`copyMediaToAppFiles` 把 content URI
      // 搬进 App 目录）⇒ ⇒ 这里只负责把那条**稳定路径**记下来。
      // ⚠️ **参考图解析**（2026-11-26）—— `artifact:<id>`（资料库里
      // 那张）／ `last`（用户刚发的那张）⇒ ⇒ 取回**字节**。
      resolveReferenceImage: (spec) async {
        if (spec.startsWith('artifact:')) {
          final id = spec.substring('artifact:'.length).trim();
          if (id.isEmpty) return null;
          try {
            final content = await ref
                .read(documentsClientProvider)
                .download(id);
            return content.bytes;
          } catch (e) {
            debugPrint('[chat] 参考图取回失败: \$e');
            return null;
          }
        }
        if (spec == 'last') {
          final path = _lastSentImagePath;
          if (path == null) return null;
          try {
            final file = File(path);
            if (!await file.exists()) return null;
            return await file.readAsBytes();
          } catch (_) {
            return null;
          }
        }
        return null;
      },
      setChatBackgroundPath: (path) => ref
          .read(themeAppearanceProvider.notifier)
          .setChatBackgroundPath(path),
      // ⚠️ **对话里刚发的那张图**（2026-12-04）—— `set_chat_background` 的
      // `attached=true` 那一半。模型只说 `attached=true`，从不递路径或 id
      // ⇒ 不存在「模型指哪读哪」的面；选取在
      // `ChatBackgroundService.resolveFromConversation`（**资料库优先**——
      // 发出那一刻就归档的 artifactId，跨缓存清理有效；缓存路径兜底），
      // 落盘是 `saveImageBytes` —— 与设置页「对话里生成的图当背景」
      // **同一份实现**。
      resolveAttachedBackground: () =>
          ChatBackgroundService.resolveFromConversation(
            artifactIds: _lastSentImageArtifactIds,
            cachePath: _lastSentImagePath,
            fetchArtifact: (id) async {
              try {
                final content = await ref
                    .read(documentsClientProvider)
                    .download(id);
                return AttachedImageBytes(content.bytes, content.mime);
              } catch (e) {
                Logger('ChatProvider').warning(
                  'chat background artifact fetch failed: $e',
                );
                return null;
              }
            },
            persist: (bytes, extension) =>
                ChatBackgroundService.saveImageBytes(
                  bytes,
                  extension: extension,
                ),
          ),
      // ⚠️ **取 surface 走既有那条 A2UI 通道** —— 脑面的地址 / 影子锁 /
      // admin token / 语言**已经**在那个 transport 里配好了
      // ⇒ ⇒ 这里不另写一套 HTTP。
      //
      // ⚠️ **用 `read` 而不是 `watch`**：地址变了整个 provider 会重建
      // ⇒ ⇒ `watch` 会把**整段对话**冲掉（那是对话的状态，不是地址的）。
      fetchSurfaceEvents: (view) =>
          ref.read(a2uiAgentServiceProvider).fetchSurfaceEvents(view),
      // 图片生成的**纯运输**那一半 —— 地址 / 影子锁 / admin token 都在
      // encephalonClientProvider 里配好了（门是 admin，client 两把都带）。
      // 同样 `read` 不 `watch`（理由同上）。
      generateImage: (body) =>
          ref.read(encephalonClientProvider).generateImage(body),
      // 视频生成的**纯运输**那一半 —— 理由与上面那张一样（门是 admin，
      // client 两把钥匙都带；用 `read` 不 `watch`，理由同上）。
      generateVideo: (body) =>
          ref.read(encephalonClientProvider).generateVideo(body),
      queryVideo: (taskId, model) =>
          ref.read(encephalonClientProvider).queryVideo(taskId, model),
      // 记账的**纯运输**那一半 —— 写门 admin / 读门 read ⇒ client 两把
      // 钥匙都带；同样 `read` 不 `watch`（地址变了不该冲掉对话）。
      createBookkeepingEntry: (draft) => ref
          .read(encephalonClientProvider)
          .createBookkeepingEntry(draft),
      listBookkeepingEntries: (query) => ref
          .read(encephalonClientProvider)
          .listBookkeepingEntries(
            month: query['month'] as String?,
            direction: query['direction'] as String?,
            deleted: query['deleted'] == true,
          ),
      // **冲正那一半**（更正＝冲正＋新笔，与 UI 那条路同形）。
      reverseBookkeepingEntry: (id, body) => ref
          .read(encephalonClientProvider)
          .reverseBookkeepingEntry(
            id,
            clientEntryId: body['clientEntryId'] as String,
            occurredAt: body['occurredAt'] as String?,
            note: body['note'] as String?,
          ),
      // **回收站那一半**（2026-12-03）—— 账目页退场后由工具承接；
      // 同样 `read` 不 `watch`。
      deleteBookkeepingEntry: (id) => ref
          .read(encephalonClientProvider)
          .deleteBookkeepingEntry(id),
      restoreBookkeepingEntry: (id) => ref
          .read(encephalonClientProvider)
          .restoreBookkeepingEntry(id),
      purgeBookkeepingEntry: (id) => ref
          .read(encephalonClientProvider)
          .purgeBookkeepingEntry(id),
      // **影的名字** —— 用户说了名字 ⇒ 落盘（AppConfigService）⇒ 提示词与
      // 本体图中心立刻跟着变；`read` 不 `watch`（换名字不该冲掉对话）。
      setShadowName: (name) => ref.read(shadowNameProvider.notifier).setName(name),
      // 天气工具的取数那一半 —— **直连公开数据源**（免 Key、免注册）
      // ⇒ ⇒ 不需要大脑路由、不需要地址、不需要 admin token
      // ⇒ ⇒ 也因此**不用 `read` 不 `watch` 的那套讲究**（它压根不看 provider）。
      weatherClient: WeatherClient(),
      // ⚠️ **资料库的归档那一半**（2026-11-20）—— 生成的产物**当场**上传
      // 文档面（`kind=artifact`）⇒ 重开会话才能按引用取回、资料库才列得
      // 出来。地址／影子锁／admin token／租户都在 prefrontalClientProvider
      // 里配好（与本体面/记忆面同一份端点 ⇒ 租户**同源**，不另造）。
      // 同样 `read` 不 `watch`（理由同上面那几条：地址变了不该冲掉对话）。
      archiveImage: ({required String name, required Uint8List bytes,
          required String mime, String? text, String? source}) async {
        final endpoint = ref.read(prefrontalClientProvider);
        // ⚠️ **图片 ⇒ 抽文本 ⇒ 再向量化**（用户 2026-11-25 的口径）：
        // **有多模态向量化模型 ⇒ ⇒ 直接向量化**；**没有 ⇒ ⇒ 先 OCR／
        // 图像理解** ⇒ ⇒ 拿到文本再交给文本向量模型。
        //
        // ⚠️ **抽不到不许挡归档** —— 图档不进库，比「这张图没有正文」
        // 严重得多 ⇒ ⇒ 每一段都吞掉它的错 ⇒ ⇒ 归档照走。
        var body = text;
        var textSource = text == null ? null : 'caller';
        List<double>? multimodal;
        if (mime.startsWith('image/') && body == null) {
          try {
            final brain = BrainFaceClient(endpoint: endpoint);
            final catalog = await brain.catalog();
            if (catalog.hasMultimodalEmbedding) {
              multimodal = await brain.embedImage(
                bytes,
                mime: mime,
                catalog: catalog,
              );
            }
            if (multimodal == null) {
              final extracted = await brain.extractText(
                bytes,
                mime: mime,
                catalog: catalog,
              );
              if (extracted.hasText) {
                body = extracted.text;
                textSource = extracted.source;
              }
            }
          } catch (_) {
            // ⚠️ **抽文本失败 ≠ 归档失败** —— 归档继续（这一格说实话就好）。
          }
        }
        final doc = await DocumentsClient(
          endpoint: endpoint,
        ).upload(
          name: name,
          bytes: bytes,
          mime: mime,
          text: body,
          source: source,
          textSource: textSource,
        );
        if (multimodal != null) {
          // ⚠️ **直接向量化那一支** —— 索引行用**那枚能吃图的向量模型**
          // 算出来的向量，而不是「先抽文本再算」。
          try {
            await DocumentsClient(endpoint: endpoint).update(
              doc.id,
              embedding: multimodal,
              vectorSource: 'multimodalEmbeddingModel',
            );
          } catch (_) {
            // ⚠️ 换向量失败 ⇒ ⇒ 那一行**仍然是**上传时算的那个向量
            // （不是没有）⇒ ⇒ 不许在这里报错。
          }
        }
        return <String, dynamic>{
          'id': doc.id,
          'mime': doc.mime,
          'name': doc.name,
        };
      },
      archiveVideoFromUrl:
          ({required String url, required String taskId,
              required String model, String? text, String? source}) async {
        // ⚠️ **先下载、后归档** —— 上游 CDN 的链接**有时效**（大脑的
        // `videos.rs` 文档原话）⇒ 过期就永远取不回 ⇒ 字节必须现在拿。
        final mp4 = await http.get(Uri.parse(url));
        if (mp4.statusCode < 200 || mp4.statusCode >= 300) {
          throw StateError(
              'video download failed (HTTP ${mp4.statusCode}) — the artifact was not archived');
        }
        final doc = await DocumentsClient(
          endpoint: ref.read(prefrontalClientProvider),
        ).upload(
          name: 'video-${DateTime.now().millisecondsSinceEpoch}.mp4',
          bytes: mp4.bodyBytes,
          mime: 'video/mp4',
          source: source,
        );
        return <String, dynamic>{
          'id': doc.id,
          'mime': doc.mime,
          'name': doc.name,
        };
      },
    ),
    // ⚠️ **档位在调用时才读** —— 用户随时能在设置里改档位
    // ⇒ ⇒ 改完立刻生效，不需要重建 ChatNotifier（那会把对话冲掉）。
    capabilityModeFor: (capability) =>
        ref.read(capabilityPolicyProvider).modeFor(capability),
  );
});

/// Provider for MultimodalInputManager
final multimodalInputManagerProvider = Provider<MultimodalInputManager>((ref) {
  return MultimodalInputManager();
});
