import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;

import '../encephalon_endpoint.dart';
import '../client_tools/client_tool_registry.dart';
import '../asr/asr_readiness.dart';
import '../capabilities/capability_declaration.dart';
import '../error_reporter.dart';
import '../models/neuron_model_id.dart';
import 'brain_transport.dart';
import '../../utils/chat_timeline.dart';
import '../../utils/conversation_title.dart';
import '../../utils/failure_kind.dart';

/// 建任务时**默认**的提醒提前量（线上形状：`reminder.remind_before`）。
///
/// ⚠️ **契约来源（逐字实读，2026-12-23）** —— 大脑（`encephalon`）任务库：
/// `src/lobes/task_store.rs` 的 `CreateTaskRequest`（L61-69）收
/// `reminder: Option<ReminderRequest>`；`ReminderRequest`（L71-75）收
/// `remind_before: Option<String>` ＋ `repeat: Option<String>`；
/// `parse_remind_before`（L1394-1423）只认 **`<N>min`** ＋ **`<N>h`**，
/// 空／缺省 ⇒ **15 分钟**。
///
/// ⚠️ **与桌面端同名字段、同一时间格式、同一缺省** ——
/// `shadow-desktop/src/lib/encephalonClient.ts` 的
/// `TASK_REMIND_BEFORE_DEFAULT`（同一个值 `15min`）。
const String kTaskRemindBeforeDefault = '15min';

class SessionExport {
  final String sessionId;
  final List<Map<String, dynamic>> messages;
  final int sizeBytes;

  const SessionExport({
    required this.sessionId,
    required this.messages,
    required this.sizeBytes,
  });

  factory SessionExport.fromJson(Map<String, dynamic> json) {
    return SessionExport(
      sessionId: json['session_id'] ?? json['id'] ?? '',
      messages:
          (json['messages'] as List<dynamic>?)
              ?.map((e) => Map<String, dynamic>.from(e as Map))
              .toList() ??
          [],
      sizeBytes: json['size_bytes'] ?? 0,
    );
  }
}

/// Encephalon connection config
class EncephalonConfig {
  final String baseUrl;
  final String? apiKey;
  const EncephalonConfig({required this.baseUrl, this.apiKey});
}

class AgentCard {
  final String name;
  final String description;
  final String version;
  final String url;
  final List<String> inputModalities;
  final List<String> outputModalities;
  final List<String> capabilities;

  AgentCard({
    required this.name,
    required this.description,
    required this.version,
    required this.url,
    required this.inputModalities,
    required this.outputModalities,
    required this.capabilities,
  });

  factory AgentCard.fromJson(Map<String, dynamic> json) {
    final meta = json['metadata'] as Map<String, dynamic>? ?? const {};
    return AgentCard(
      name: json['name'] as String,
      description: json['description'] as String? ?? '',
      version: json['version'] as String? ?? '',
      url: json['url'] as String? ?? '',
      inputModalities:
          (meta['input_modalities'] as List?)?.cast<String>() ?? const [],
      outputModalities:
          (meta['output_modalities'] as List?)?.cast<String>() ?? const [],
      capabilities: (meta['capabilities'] as List?)?.cast<String>() ?? const [],
    );
  }
}

class LobeInfo {
  final String name;
  final String kind;
  final String url;
  final bool enabled;
  final List<String> skills;
  final AgentCard agentCard;
  final String healthStatus;

  /// 大脑给这个叶区存的**配置袋**（服务端判据：
  /// `encephalon/src/api/shadow.rs` → `lobe_to_json` → `"config": l.config`）。
  ///
  /// ⚠️ 这是「**改单个叶区**」唯一能落笔的地方 ——
  /// 大脑的 `PATCH /api/encephalon/agents/{name}/config` 会把这里的键
  /// **合并**进去（服务端：`update_lobe_config`）⇒ ⇒ 界面上的「设置」必须写进
  /// 这个袋 ⇒ 不然点完「保存」什么也没发生 ⇒ **失败长得像成功**。
  ///
  /// ⚠️ 别拿它当「模型路由」：大脑的模型路由是**整份下发**
  /// （`POST /api/encephalon/lobes/models`）⇒ 单叶区改模型没有诚实的做法
  /// （把各叶区的**有效值**回填会把「跟随全局默认」钉死）⇒ ⇒ 这一袋只装
  /// 叶区自己的配置。
  final Map<String, dynamic> config;

  LobeInfo({
    required this.name,
    required this.kind,
    required this.url,
    required this.enabled,
    required this.skills,
    required this.agentCard,
    required this.healthStatus,
    this.config = const {},
  });

  factory LobeInfo.fromJson(Map<String, dynamic> json) => LobeInfo(
    name: json['name'] as String,
    kind: (json['kind'] as String?) ?? 'native',
    url: (json['url'] as String?) ?? '',
    enabled: (json['enabled'] as bool?) ?? true,
    skills: ((json['skills'] as List?)?.cast<String>()) ?? const [],
    agentCard: AgentCard.fromJson(json['agent_card'] as Map<String, dynamic>),
    healthStatus: (json['health_status'] as String?) ?? 'unknown',
    config:
        (json['config'] as Map<String, dynamic>?)?.map(
          (k, v) => MapEntry(k, v),
        ) ??
        const {},
  );
}

/// 大脑的**原生叶区**（native lobe）及其当前生效的默认模型。
///
/// 这是「模型使用的最小单位是叶区」在客户端的映射。**叶区列表不硬编码**
/// —— 从脑面读：大脑注册了哪些原生叶区就显示哪些。
///
/// **只有 native 叶区进这张表**（`LobeKind::Native` 是大脑**进程内**执行、
/// 由大脑自己发 LLM 请求的那种）：
/// - **External（外部 A2A）** —— 大脑只把请求**转发**给对端，用什么模型
///   是对端自己的事 ⇒ **不需要在这里配置模型信息**；
/// - **Wasm** —— 本质上是**自定义叶区**，有自己的配置 ⇒ **独立配置**；
/// - **Prompt** —— 大脑用系统提示词执行，不需要模型路由。
class NativeLobeInfo {
  final String name;

  /// 这个叶区请求 LLM 用的 OpenAI 兼容端点。
  final String openaiBaseUrl;

  /// 当前**生效**的默认模型。`null` = 回落本地 neuron 权重。
  final String? defaultModel;

  /// 叶区是干什么的（来自大脑的 manifest）。
  ///
  /// 用户要挑「哪个叶区用云端」时得**认得出**它是哪一块 —— 比如
  /// prefrontal 是「Task scheduling, flow selection, executive function」
  /// （任务决策），temporal 是「Conversation / chat」。
  final String description;

  const NativeLobeInfo({
    required this.name,
    required this.openaiBaseUrl,
    this.defaultModel,
    this.description = '',
  });

  factory NativeLobeInfo.fromJson(Map<String, dynamic> json) {
    final manifest = json['manifest'] as Map<String, dynamic>? ?? const {};
    return NativeLobeInfo(
      name: json['name'] as String? ?? '',
      openaiBaseUrl: json['openai_base_url'] as String? ?? '',
      defaultModel: json['default_model'] as String?,
      description: manifest['description'] as String? ?? '',
    );
  }
}

/// 大脑答的「当前是谁」。
///
/// 三件事分开，因为它们不是一回事：人（principal）、人格（persona =
/// 记忆的隔离单元）、设备。`identified` 为 false 表示背后**没有人**
/// —— 这台机器还没账号，请求也没带凭证。
class EncephalonIdentity {
  /// 人，例如 `principal:alice`。
  final String? principal;

  /// 默认落进哪个人格。
  final String? persona;

  /// 哪台设备。
  final String? device;

  /// 背后有没有人。
  final bool identified;

  /// 这个人此刻能用的空间与角色。
  final List<IdentityPersona> personas;

  const EncephalonIdentity({
    this.principal,
    this.persona,
    this.device,
    this.identified = false,
    this.personas = const [],
  });

  factory EncephalonIdentity.fromJson(Map<String, dynamic> json) {
    final list = (json['personas'] as List?) ?? const [];
    return EncephalonIdentity(
      principal: json['principal'] as String?,
      persona: json['persona'] as String?,
      device: json['device'] as String?,
      identified: json['identified'] as bool? ?? false,
      personas: list
          .whereType<Map<String, dynamic>>()
          .map(IdentityPersona.fromJson)
          .toList(),
    );
  }
}

/// 一个可用的空间与它在授权里的角色。
class IdentityPersona {
  final String persona;
  final String role;

  const IdentityPersona({required this.persona, required this.role});

  factory IdentityPersona.fromJson(Map<String, dynamic> json) {
    return IdentityPersona(
      persona: json['persona'] as String? ?? '',
      role: json['role'] as String? ?? '',
    );
  }
}

class AgentsResponse {
  final String encephalonId;
  final String instanceName;
  final String defaultAgent;
  final List<LobeInfo> agents;

  AgentsResponse({
    required this.encephalonId,
    required this.instanceName,
    required this.defaultAgent,
    required this.agents,
  });

  factory AgentsResponse.fromJson(Map<String, dynamic> json) {
    // Newer deployments answer with a "encephalon" envelope; older ones
    // still use "cortex". Fall back to the legacy key so older instances
    // keep working.
    final envelope = (json['encephalon'] as Map<String, dynamic>?) ??
        (json['cortex'] as Map<String, dynamic>?) ??
        const {};
    final agents = (json['agents'] as List?) ?? const [];
    return AgentsResponse(
      encephalonId: envelope['id'] as String? ?? '',
      instanceName: envelope['instance_name'] as String? ?? '',
      defaultAgent: envelope['default_agent'] as String? ?? '',
      agents: agents
          .map((e) => LobeInfo.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }
}

/// 大脑在**轮次文本**里用的机器前缀 —— 服务端用它标记「这条轮次不是人说的」。
///
/// 判据源（服务端）：
/// - `encephalon/src/api/shadow/conversations.rs`
///   → `pub const SYSTEM_TURN_PREFIX: &str = "[system] ";`
/// - `encephalon/src/api/shadow.rs`
///   → `pub const TOOL_RESULT_TURN_PREFIX: &str = "[tool_result] ";`
///
/// ⚠️ **为什么客户端必须认它们**：大脑把会话的**人设**存成**第一条**轮次
/// （`role=agent` + `[system] ` 前缀）⇒ 客户端若把 history 原样画成气泡，
/// 用户就会看到**自己的配置原文**被当成大脑发言顶在最上面。
///
/// ⚠️ 服务端喂模型时**只跳人设**（`history_of()`），工具结果**留在**历史里
/// （模型要读）⇒ ⇒ 客户端也**只跳人设**，工具结果剥掉前缀再显示。
const String kSystemTurnPrefix = '[system] ';
const String kToolResultTurnPrefix = '[tool_result] ';

class ConversationTurn {
  final String role;
  final String text;
  final DateTime timestamp;
  /// 这一轮用户**发过的图片**在资料库里的引用（重开按引用重画）。
  final List<String> artifactIds;
  ConversationTurn({
    required this.role,
    required this.text,
    required this.timestamp,
    this.artifactIds = const <String>[],
  });

  /// 大脑（encephalon）的会话轮次把时间放在 `at`（RFC3339 字符串），
  /// 旧的前额叶方言放在 `timestamp`（毫秒整数）。两种形状都要认 —— 只认
  /// 后者的话，会话列表读到第一条历史就会因 `null as num` 崩掉。
  factory ConversationTurn.fromJson(Map<String, dynamic> json) =>
      ConversationTurn(
        role: (json['role'] as String?) ?? 'agent',
        text: (json['text'] as String?) ?? '',
        timestamp: parseTurnTimestamp(json),
        artifactIds: ((json['artifact_ids'] as List?) ?? const [])
            .map((e) => e.toString())
            .where((id) => id.isNotEmpty)
            .toList(),
      );

  /// 这条轮次是**人设**（大脑存的第一条 agent 轮次，带 `[system] ` 前缀）。
  ///
  /// 它是**配置**，不是对话 ⇒ **不该**被画成消息气泡。
  bool get isSystemTurn => text.startsWith(kSystemTurnPrefix);

  /// 这条轮次是**客户端工具的结果**（带 `[tool_result] ` 前缀）。
  ///
  /// 它**是**这一回合真实发生的事 ⇒ 该给用户看，只是**不该**让用户看见
  /// 这个协议内部标记。
  bool get isToolResultTurn => text.startsWith(kToolResultTurnPrefix);

  /// 剥掉机器前缀后的正文。
  ///
  /// 人设那类**不剥**（它整条不显示，剥了也没意义）⇒ ⇒ 只有工具结果会真的剥。
  String get bodyText => isToolResultTurn
      ? text.substring(kToolResultTurnPrefix.length).trim()
      : text;

  /// 轮次时间戳：优先 `at`（RFC3339），退回 `timestamp`（毫秒整数）。
  static DateTime parseTurnTimestamp(Map<String, dynamic> json) {
    final at = json['at'];
    if (at is String) {
      final parsed = DateTime.tryParse(at);
      if (parsed != null) return parsed;
    }
    final ts = json['timestamp'];
    if (ts is num) return DateTime.fromMillisecondsSinceEpoch(ts.toInt());
    // 两种形状都没有：退回纪元，调用方至少不会崩。
    return DateTime.fromMillisecondsSinceEpoch(0);
  }

  Map<String, dynamic> toJson() => {
    'role': role,
    'text': text,
    'timestamp': timestamp.millisecondsSinceEpoch,
  };
}

class Conversation {
  final String id;
  final String agent;
  final DateTime createdAt;
  final DateTime updatedAt;
  final List<ConversationTurn> history;

  /// 归档 —— **软标记**（可恢复）：会话还在，只是默认不再出现在列表里。
  ///
  /// ⚠️ 服务端判据源：`encephalon/src/api/shadow/conversations.rs`
  /// → `pub archived: bool`（`#[serde(default)]` ⇒ 老数据读得了）。
  final bool archived;

  Conversation({
    required this.id,
    required this.agent,
    required this.createdAt,
    required this.updatedAt,
    required this.history,
    this.archived = false,
  });

  factory Conversation.fromJson(Map<String, dynamic> json) => Conversation(
    id: json['id'] as String,
    agent: (json['agent'] as String?) ?? '',
    createdAt: DateTime.parse(json['created_at'] as String),
    updatedAt: DateTime.parse(json['updated_at'] as String),
    history: ((json['history'] as List?) ?? const [])
        .map((e) => ConversationTurn.fromJson(e as Map<String, dynamic>))
        .toList(),
    archived: (json['archived'] as bool?) ?? false,
  );

  /// 从大脑那份数据里派生的**可读标题**。
  ///
  /// 规则与实现见 `lib/utils/conversation_title.dart`（**唯一**一份）。
  ///
  /// 返回 `null` ⇒ 用户还没说过话（空会话）⇒ 由调用方决定回退文案。
  String? get derivedTitle {
    for (final turn in history) {
      if (turn.role != 'user') continue;
      final title = deriveConversationTitle(turn.text);
      if (title != null) return title;
    }
    return null;
  }
}

class SendMessageRequest {
  final String text;
  final String? agent;

  /// 这台设备**能跑的客户端工具**（OpenAI `tools` 数组的形状）。
  ///
  /// **谁声明什么由设备决定** —— 手机没有窗口可最小化，桌面端没有麦克风
  /// 权限可申请 ⇒ 两端发的清单本来就该不一样。
  ///
  /// 大脑已经认这个字段了（`SendMessageRequest.tools`）⇒ 它把清单连同
  /// JSON Schema 一起透传给叶区 ⇒ 模型看得见 `set_theme` 要吃一个 `color`。
  final List<Map<String, dynamic>>? tools;

  /// 要不要大脑**等**这台设备的工具结果、并在**同一回合**里接着说？
  ///
  /// 大脑点名让设备干活（换主题之类）之后，设备干完把结果回传 —— 那
  /// 是**另一个** HTTP 请求。大脑若在同一条 SSE 上等这个回传，就能把
  /// 结果喂回模型，让模型接着说「主题已经换成靛蓝了」⇒ 用户看到的是
  /// **一个**回合，而不是一张沉默的卡片。
  ///
  /// 大脑最多等 60 秒；设备不回答 ⇒ 大脑把这次工具调用当成**失败**，
  /// 模型据此告诉用户设备没回应（回合照样收尾，不会吊着）。
  ///
  /// 旧版大脑不认识这个字段（serde 忽略未知字段 ⇒ 无害）。
  final bool awaitToolResult;

  /// **这台设备给每个能力配了哪一档**（`ask`／`full`／`off`）。
  ///
  /// ⚠️ 为什么要有这一格：大脑**只看得见**「这个工具存在」＋
  /// 「它要哪个权限 token」⇒ ⇒ **看不见**「用户把它配成了哪一档」
  /// ⇒ ⇒ 「谁来按声明匹配」那条链就**缺一份输入**。
  ///
  /// ⚠️ **旧版大脑不认识这个字段 ⇒ 无害**（serde 忽略未知字段）
  /// ⇒ ⇒ 所以客户端**不必等大脑先改**就能先把这半边做掉。
  ///
  /// ⚠️ 键名是 **snake_case**（与 `await_tool_result` 同一条规矩）。
  final Map<String, String>? capabilityModes;

  /// 这条消息随带的**附件**（每项：`{media_type, data, filename?}`）。
  ///
  /// ⚠️ `data` 是**纯 base64**（**不带** `data:` 前缀）⇒ ⇒ 大脑那侧负责
  /// 拼成 `data:<media_type>;base64,<data>` ⇒ ⇒ **两端只有大脑那一处**
  /// 知道最终形状。
  ///
  /// ⚠️ **不限类型**：图片／纯文本（代码、JSON、CSV、Markdown…）／PDF／
  /// 音频（wav、mp3）都走这一格 ⇒ ⇒ 由**大脑按 MIME 分档**决定变成模型
  /// 认得的那种形状 ⇒ ⇒ 客户端**不需要**知道模型要什么形状 ⇒ ⇒ 两端
  /// 不会各猜一份。
  ///
  /// ⚠️ 为什么是 **base64 内联**而不是 URI：手机上的文件是**本地文件**
  /// ⇒ ⇒ 大脑拿不到它的路径 ⇒ ⇒ 要么内联字节，要么先上传再给 URI。
  /// 这一刀走内联。
  ///
  /// ⚠️ **旧版大脑不认识这个字段 ⇒ 无害**（serde 忽略未知字段）⇒ ⇒
  /// 所以**不必等大脑先改**就能先把这半边做掉。
  final List<Map<String, String>>? attachments;

  const SendMessageRequest({
    required this.text,
    this.agent,
    this.tools,
    this.awaitToolResult = false,
    this.capabilityModes,
    this.attachments,
  });

  Map<String, dynamic> toJson() => {
    'text': text,
    if (agent != null) 'agent': agent,
    if (tools != null && tools!.isNotEmpty) 'tools': tools,
    if (attachments != null && attachments!.isNotEmpty) 'attachments': attachments,
    if (awaitToolResult) 'await_tool_result': true,
    // ⚠️ 大脑认这个字段之前 ⇒ ⇒ serde 忽略未知字段 ⇒ ⇒ **无害**。
    if (capabilityModes != null && capabilityModes!.isNotEmpty)
      // ⚠️ **用常量，不用字面量** ⇒ ⇒ 键名只有**一个**来源
      // ⇒ ⇒ 改名时两处必然同步 ⇒ ⇒ 不会「判据绿、实际发出去的键却漂了」。
      capabilityModesKey: capabilityModes!,
  };
}

class SendMessageResponse {
  final String conversationId;
  final String agent;
  final String reply;
  final String state;
  final DateTime timestamp;

  SendMessageResponse({
    required this.conversationId,
    required this.agent,
    required this.reply,
    required this.state,
    required this.timestamp,
  });

  factory SendMessageResponse.fromJson(Map<String, dynamic> json) =>
      SendMessageResponse(
        conversationId: json['conversation_id'] as String,
        agent: json['agent'] as String,
        reply: json['reply'] as String,
        state: json['state'] as String,
        timestamp: DateTime.fromMillisecondsSinceEpoch(
          (json['timestamp'] as num).toInt(),
        ),
      );
}

class StreamEvent {
  final String type;
  final String? agent;
  final String? delta;
  final String? conversationId;
  final String? state;
  final DateTime? timestamp;
  final String? error;
  final ClarificationPayload? clarification;

  // ---- 工具事件（tool_call / tool_result）-----------------------------
  //
  // 大脑的 SSE 形状（`encephalon/src/api/shadow.rs`）：
  //   tool_call   → {type, agent, name, args, tool_call_id}
  //   tool_result → {type, agent, name, result, latency_ms}
  //
  // ⚠️ `tool_call_id` 是大脑生成的 uuid —— 客户端把它**原样回传**，
  // 大脑才能把结果对回**发起它的那一次调用**（同一个工具在一轮里
  // 调两次时，按名字匹配会分不清）。
  //
  // ⚠️ `args` 线上是**字符串**（大脑的 `ToolCall.args` 是 `String`），
  // 这里解析成 map —— 解析逻辑见 `parseToolArgs`。

  /// 工具名（`tool_call` / `tool_result`）。
  final String? name;

  /// 工具参数（`tool_call`）。已经归一成 map。
  final Map<String, dynamic>? args;

  /// 工具结果（`tool_result`）。大脑那边是任意 JSON 值。
  final Object? result;

  /// 大脑自己执行这个工具花了多久（毫秒）。
  final int? latencyMs;

  /// 工具调用 id。大脑**现在带上了** —— `tool_call` 事件里有一个
  /// `tool_call_id`（大脑生成的 uuid）⇒ 消费方把它回传，大脑就能把
  /// 「结果」和「哪一次调用」精确对上号。
  ///
  /// 拿不到时（旧版大脑）消费方才自己合成一个。
  final String? toolCallId;

  StreamEvent({
    required this.type,
    this.agent,
    this.delta,
    this.conversationId,
    this.state,
    this.timestamp,
    this.error,
    this.clarification,
    this.name,
    this.args,
    this.result,
    this.latencyMs,
    this.toolCallId,
  });

  factory StreamEvent.fromJson(Map<String, dynamic> json) => StreamEvent(
    type: json['type'] as String,
    agent: json['agent'] as String?,
    delta: json['delta'] as String?,
    conversationId: json['conversation_id'] as String?,
    state: json['state'] as String?,
    timestamp: json['timestamp'] != null
        ? DateTime.fromMillisecondsSinceEpoch(
            (json['timestamp'] as num).toInt(),
          )
        : null,
    error: json['error'] as String?,
    clarification: json['clarification'] is Map<String, dynamic>
        ? ClarificationPayload.fromJson(
            json['clarification'] as Map<String, dynamic>,
          )
        : null,
    name: json['name'] as String?,
    // `args` 线上可能是 JSON 文本也可能是对象 —— 两种都要认。
    args: json['args'] == null ? null : parseToolArgs(json['args']),
    result: json['result'],
    latencyMs: (json['latency_ms'] as num?)?.toInt(),
    toolCallId: json['tool_call_id'] as String?,
  );
}

/// Wire shape of `metadata.shadow.clarification` carried by a
/// encephalon stream event of type `"clarification"`. The visual-QA
/// router emits this when the LLM needs the user to pick a video
/// source (multi-camera setup, peer encephalon candidate, etc.).
class ClarificationPayload {
  final String kind;
  final List<ClarificationCandidate> candidates;

  const ClarificationPayload({required this.kind, required this.candidates});

  factory ClarificationPayload.fromJson(Map<String, dynamic> json) {
    final raw = json['candidates'];
    final list = raw is List
        ? raw
              .whereType<Map<String, dynamic>>()
              .map(ClarificationCandidate.fromJson)
              .toList()
        : const <ClarificationCandidate>[];
    return ClarificationPayload(
      kind: (json['kind'] as String?) ?? 'unknown',
      candidates: list,
    );
  }
}

class ClarificationCandidate {
  final String sourceId;
  final String deviceLabel;
  final String? hostLabel;

  const ClarificationCandidate({
    required this.sourceId,
    required this.deviceLabel,
    this.hostLabel,
  });

  factory ClarificationCandidate.fromJson(Map<String, dynamic> json) =>
      ClarificationCandidate(
        sourceId: (json['source_id'] as String?) ?? '',
        deviceLabel: (json['device_label'] as String?) ?? '',
        hostLabel: json['host_label'] as String?,
      );
}

class FlowMeta {
  final String id;
  final String name;
  final String version;
  final bool isDraft;
  final List<String> tags;

  FlowMeta({
    required this.id,
    required this.name,
    required this.version,
    required this.isDraft,
    required this.tags,
  });

  factory FlowMeta.fromJson(Map<String, dynamic> json) => FlowMeta(
    id: json['id'] as String,
    name: json['name'] as String,
    version: (json['version'] as String?) ?? '0.1.0',
    isDraft: (json['is_draft'] as bool?) ?? false,
    tags: ((json['tags'] as List?)?.cast<String>()) ?? const [],
  );
}

/// **按名字精确解析 flow 的 id** —— **找不到就抛，绝不兜底到第一条**。
///
/// ⚠️ **2026-11-24 真机实测**（旧实现带 `orElse: () => flows.first`）：
///   列表**非空**但没有同名时 ⇒ ⇒ **静默跑列表第一条** ⇒ ⇒
///   用户点的是 A、大脑跑的是 B，而界面显示**「运行完成」**、零提示 ⇒ ⇒
///   **失败长得像成功**（最毒的那副面孔）。
/// ⇒ ⇒ 这里**精确匹配**（不做子串：`echo_flow` **不是** `device_echo_flow`）。
/// ⇒ ⇒ 找不到就是找不到 ⇒ ⇒ **抛出来**（至少出声）。
String resolveFlowIdByName(List<FlowMeta> flows, String name) {
  for (final f in flows) {
    if (f.name == name) return f.id;
  }
  throw FlowNotFoundException(name);
}

/// **说人话的失败** —— 界面直接显示这句，**不带** Dart 的内部类名前缀。
///
/// ⚠️ 旧文案是 `Run failed: EncephalonException: flow not found: X`
///   ⇒ ⇒ **把内部类型甩给用户** ⇒ ⇒ 覆写 `toString` 把它藏起来。
/// ⚠️ 继承 `EncephalonException` ⇒ ⇒ 既有的 `isA<EncephalonException>()`
///   判据**不破**。
class FlowNotFoundException extends EncephalonException {
  final String flowName;
  FlowNotFoundException(this.flowName)
      : super('flow not found: $flowName');

  @override
  String toString() => 'flow not found: $flowName (it may have been deleted)';
}

class FlowDefinition {
  final String id;
  final String name;
  final String version;
  final String schemaVersion;
  final Map<String, dynamic> raw;
  FlowDefinition({
    required this.id,
    required this.name,
    required this.version,
    required this.schemaVersion,
    required this.raw,
  });

  factory FlowDefinition.fromJson(Map<String, dynamic> json) => FlowDefinition(
    id: json['id'] as String,
    name: json['name'] as String,
    version: (json['version'] as String?) ?? '0.1.0',
    schemaVersion: (json['schema_version'] as String?) ?? '1.0',
    raw: json,
  );
}

/// **一次 flow 运行的结局**（P3，2026-11-19）。
///
/// ⚠️ **为什么不是一个裸 outputs map**：服务端现在回**一支结构化 outcome**
/// ⇒ ⇒ 「跑完了」与「**暂停等人**」必须**分得开** ⇒ ⇒ 以前两者都是
/// HTTP 500 ＋ 一串 Rust Debug 文本 ⇒ ⇒ 手机上只能弹一个
/// 「Run failed: Execution { … }」⇒ ⇒ **暂停长得像崩溃**，官方那枚
/// `interruptId`（resume 要配的钥匙）也**拿不到**。
///
/// - 跑完：`{status:"completed", outputs:{…}}`
/// - 暂停：`{status:"paused", requestedInput:{id, reason, message?}}`
///   （字段名**逐字**是大脑那一族 camelCase —— 旧的 snake_case 是**旧 wire
///   名** ⇒ ⇒ 官方消费者读不到）
class FlowRequestedInput {
  /// 官方 `interruptId` —— **逐字**来自引擎 ⇒ ⇒ resume 要带的就是它。
  final String id;
  final String reason;
  final String? message;

  const FlowRequestedInput({
    required this.id,
    required this.reason,
    this.message,
  });

  factory FlowRequestedInput.fromJson(Map<String, dynamic> json) =>
      FlowRequestedInput(
        id: (json['id'] as String?) ?? '',
        reason: (json['reason'] as String?) ?? '',
        message: json['message'] as String?,
      );
}

class FlowRunResult {
  /// `completed` ／ `paused` ／ `cancelled`
  final String status;
  final Map<String, dynamic>? outputs;
  final FlowRequestedInput? requestedInput;

  /// **跑完了**？
  bool get isCompleted => status == 'completed';

  /// **暂停等人**？
  bool get isPaused => status == 'paused';

  /// **弃了**（回答 resume 的 `status:"cancelled"` 那一支）？
  ///
  /// ⚠️ 2026-11-20：**三值结局** —— 以前这里只有 completed/paused 两值
  /// ⇒ ⇒ 「弃了」会被读成「跑完了（没有产出）」——失败长得像成功的同族
  bool get isCancelled => status == 'cancelled';

  FlowRunResult({
    required this.status,
    this.outputs,
    this.requestedInput,
  });

  factory FlowRunResult.fromJson(Map<String, dynamic> json) {
    final raw = json['requestedInput'];
    return FlowRunResult(
      status: (json['status'] as String?) ?? 'completed',
      outputs: json['outputs'] as Map<String, dynamic>?,
      requestedInput: raw is Map
          ? FlowRequestedInput.fromJson(Map<String, dynamic>.from(raw))
          : null,
    );
  }
}

/// 大脑任务 —— temporal lobe 的 `TaskStore` 里的一条记录。
///
/// **线上形状**（`encephalon::lobes::task_store::Task`）有三个坑，
/// 认错任何一个都会解析出空值：
/// - `status` / `priority` 是 serde 的**变体名**（PascalCase）：
///   `Pending` / `InProgress` / `Completed` / `Cancelled` / `Overdue`，
///   `Low` / `Medium` / `High` / `Urgent`。**不是**小写、也不是 camelCase。
/// - 时间字段是 **snake_case**：`due_time` / `created_at` / `updated_at`。
/// - 大脑任务**没有子步骤** —— `steps` 是海马体 `TaskRecord` 的概念，
///   大脑这边对应的是「确认点」`confirmation_points`。
class EncephalonTask {
  final String id;
  final String title;
  final String? description;

  /// `Pending` / `InProgress` / `Completed` / `Cancelled` / `Overdue`
  final String status;

  /// `Low` / `Medium` / `High` / `Urgent`
  final String priority;
  final DateTime? dueTime;
  final List<String> tags;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  /// 用户是否确认过这条任务（大脑只有确认过的任务才会被调度）。
  final bool confirmed;
  final List<String> confirmationPoints;

  const EncephalonTask({
    required this.id,
    required this.title,
    this.description,
    required this.status,
    required this.priority,
    this.dueTime,
    this.tags = const [],
    this.createdAt,
    this.updatedAt,
    this.confirmed = false,
    this.confirmationPoints = const [],
  });

  factory EncephalonTask.fromJson(Map<String, dynamic> json) {
    DateTime? ts(Object? raw) =>
        raw == null ? null : DateTime.tryParse(raw.toString());

    List<String> strings(Object? raw) => raw is List
        ? raw.map((e) => e.toString()).toList()
        : const <String>[];

    return EncephalonTask(
      id: (json['id'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      description: json['description'] as String?,
      status: (json['status'] ?? 'Pending').toString(),
      priority: (json['priority'] ?? 'Medium').toString(),
      dueTime: ts(json['due_time']),
      tags: strings(json['tags']),
      createdAt: ts(json['created_at']),
      updatedAt: ts(json['updated_at']),
      confirmed: json['confirmed'] == true,
      confirmationPoints: strings(json['confirmation_points']),
    );
  }
}

/// 大脑 `TaskStatus` 的线上取值（serde 变体名，PascalCase）。
///
/// 服务端反序列化用的是变体名，发小写会被 serde 直接拒掉（400）。
class EncephalonTaskStatus {
  const EncephalonTaskStatus._();

  static const String pending = 'Pending';
  static const String inProgress = 'InProgress';
  static const String completed = 'Completed';
  static const String cancelled = 'Cancelled';
  static const String overdue = 'Overdue';
}

class EncephalonClient {
  /// 大脑的默认地址 —— **空（「还没配」）**。
  ///
  /// 移动端「改嵌大脑」之后，嵌入式大脑起来时这个地址会被换成 App
  /// 进程内那份大脑的地址（见 `EncephalonMobileNotifier`）—— 那条既有流程
  /// **不重做**（嵌入式大脑**本来就是随机端口**）。
  ///
  /// ⚠️ **这里没有默认端口**（2026-12-10，桌面端随机端口那一刀）：桌面端
  /// 那张面（桌面脑面）的端口**运行时才知道**（Rust 侧绑 `127.0.0.1:0`，
  /// 取 `listener.local_addr()` 的真实端口）⇒ ⇒ 移动端**不许**把任何固定
  /// 端口当默认 ⇒ ⇒ 「没配」就是**真的没配** ⇒ ⇒ 请求那一格必须**先判它**
  /// （判不过就**报错**，不许静默兜底 —— 静默兜底会让失败长得像成功）。
  ///
  /// ⚠️ 与 `PrefrontalClient.defaultBaseUrl` **同源**（同一处常量
  /// `encephalon_endpoint.unconfiguredEndpoint`）⇒ ⇒ 两张面不会各写一份
  /// 字符串、也就不会漂。
  static const String defaultBaseUrl = unconfiguredEndpoint;

  String _baseUrl;
  String? _apiKey;
  String? _adminToken;
  final http.Client _http;

  /// 大脑就绪门 —— 宿主挂上来（见 `EncephalonMobileNotifier`）。
  ///
  /// 嵌入式大脑启动要几秒（还得先把 LLM provider 交给它）；这段时间里
  /// 大脑 client 的地址**还没配** ⇒ ⇒ 请求被**明确拒掉**（说清是「没配」，
  /// 而不是让它变成一个说不清的连接错误）。
  /// 这个门让请求**等大脑就绪**，而不是直接失败。
  ///
  /// 约定：返回一个 Future，没就绪就一直等（超时由宿主自己管）；
  /// **没挂门**（= 用外部大脑）就立即返回，行为跟以前完全一样。
  Future<void> Function()? readinessGate;

  /// 挂/摘就绪门。
  void setReadinessGate(Future<void> Function()? gate) {
    readinessGate = gate;
  }

  EncephalonClient({
    String? baseUrl,
    String? apiKey,
    String? adminToken,
    http.Client? client,
  }) : _baseUrl = baseUrl ?? defaultBaseUrl,
       _apiKey = apiKey,
       _adminToken = adminToken,
       _http = client ?? http.Client();

  String get baseUrl => _baseUrl;
  void setBaseUrl(String url) => _baseUrl = url;
  String? get apiKey => _apiKey;
  void setApiKey(String? key) => _apiKey = key;
  String? get adminToken => _adminToken;
  void setAdminToken(String? token) => _adminToken = token;

  /// 这一张面要带的**全部**钥匙。
  ///
  /// ⚠️ **一条规则、一处实现**：客户端递的凭据集合必须与**门形**一致 ——
  /// 门认哪几把，客户端就递哪几把（判据源：
  /// `encephalon/src/api/door_policy.txt` ⇒ 读门 = **影子锁 ∪ admin token**，
  /// 写门 = admin ⇒ 判据实现 `security/api_key.rs::verify_read_credential`）。
  ///
  /// ⇒ 以前读面**只递影子锁**（admin 只在写面才带）⇒ ⇒ 在「那台大脑只认
  /// admin token」时 ⇒ 读面 **401** ⇒ 而界面把它画成「没有 / 连不上」
  /// ⇒ ⇒ **失败长得像成功**。
  ///
  /// ⚠️ **拿不到就不带那个头** —— 绝不塞空串：空串与空串 `ct_eq` 相等
  /// ⇒ 等于把门骗开（`security/api_key.rs::verify_admin_token`）。
  Map<String, String> _headers({bool jsonBody = false}) {
    final h = <String, String>{};
    if (jsonBody) h['Content-Type'] = 'application/json';
    if (_apiKey != null && _apiKey!.isNotEmpty) h['X-Shadow-Key'] = _apiKey!;
    if (_adminToken != null && _adminToken!.isNotEmpty) {
      h['X-Admin-Token'] = _adminToken!;
    }
    return h;
  }

  /// 大脑地址 —— **所有**请求的唯一收口。
  ///
  /// 这里 `await` 一下就绪门：门开完再读 `_baseUrl`，拿到的就是刚更新过
  /// 的脑面地址（嵌入式大脑起来时 `setBaseUrl` 才会改它）。
  ///
  /// 门挂在**拼地址**这一步而不是发请求那一步 —— 因为地址是发请求前
  /// 拼好的，等晚了拼出来的还是那个没人监听的地址。
  Future<Uri> _u(String path) async {
    await _awaitReady();
    // ⚠️ **地址没配就报错**（2026-12-10）—— 不许拼出相对 URI
    // （`/api/...`）⇒ ⇒ 那种 URI 会让错误长得像「网络坏了」⇒ ⇒ 说错了因。
    if (!isEndpointConfigured(_baseUrl)) {
      throw EncephalonException(
        endpointNotConfiguredMessage,
        body: endpointNotConfiguredBody,
      );
    }
    return Uri.parse('$_baseUrl$path');
  }

  /// 等大脑就绪（没挂门就立即返回）。
  Future<void> _awaitReady() async {
    final gate = readinessGate;
    if (gate == null) return;
    try {
      await gate();
    } catch (_) {
      // 门自己抛错不该把请求一起带崩 —— 照常发出去，按原来的语义失败。
    }
  }

  /// **所有发往脑面的请求都从这里走** —— **一处实现**（2026-12-16）。
  ///
  /// ⚠️ **为什么要有这一处** —— 连接断了（对端复位／写不进去）时，
  /// `package:http` 抛的是 `ClientException`（Android 上逐字是
  /// `Broken pipe`）⇒ ⇒ 以前**每一处**都把那个字符串原样甩给界面 ⇒ ⇒
  /// 用户看到的是「ClientException: Broken pipe, uri=…」⇒ ⇒ **失败长得像
  /// App 坏了** ⇒ ⇒ 而真因只是「那条连接死了，换一条就好」。
  ///
  /// ⚠️ **重试只做一次、且只给幂等的请求** —— 大脑回了 4xx／5xx 那是**判决**
  /// ⇒ ⇒ 不重试；而**建会话／发消息／注册引擎**那种 POST **不幂等**
  /// ⇒ ⇒ 重试会把同一条消息**发两遍** ⇒ ⇒ 那一族**不许重试**
  /// ⇒ ⇒ （[idempotent] 默认 false ⇒ 要重试的必须**逐处点名**）。
  ///
  /// ⚠️ **重试用的是同一个 client** —— 实测（2026-12-16 主机实测）：Dart 会
  /// 把那条坏连接从池里踢掉 ⇒ ⇒ 第二次**自动换一条新连接**。
  Future<http.Response> _send(
    String method,
    Uri uri, {
    Map<String, String>? headers,
    String? body,
    bool idempotent = false,
    Future<Uri> Function()? refreshUri,
  }) async {
    Future<http.Response> once(Uri target) {
      switch (method) {
        case 'GET':
          return _http.get(target, headers: headers);
        case 'POST':
          return _http.post(target, headers: headers, body: body);
        case 'PUT':
          return _http.put(target, headers: headers, body: body);
        case 'PATCH':
          return _http.patch(target, headers: headers, body: body);
        case 'DELETE':
          return _http.delete(target, headers: headers, body: body);
        default:
          throw ArgumentError('unsupported brain request method: $method');
      }
    }

    try {
      return await once(uri);
    } catch (e) {
      // ⚠️ **不是连接断了 ⇒ ⇒ 原样抛**（大脑的判决／形状不对／超时…）。
      if (!isBrokenConnection(e)) rethrow;
      // ⚠️ 断了，但这一发**不幂等** ⇒ ⇒ 不许重发（会把一条消息发两遍）。
      if (!idempotent) throw BrainTransportException(uri.path, e);
      try {
        // ⚠️⚠️ **重发前重新问一次「脑面在哪」**（2026-12-16）—— 大脑的端口是
        // **运行时随机**的 ⇒ ⇒ 它一重启就换了口 ⇒ ⇒ 拿旧地址重发一定还是
        // ⇒ ⇒ 死的 ⇒ ⇒ 这一格必须重新解析地址（[refreshUri]）。
        final again = refreshUri == null ? uri : await refreshUri();
        return await once(again);
      } catch (e2) {
        throw BrainTransportException(uri.path, e2, retried: true);
      }
    }
  }

  /// Raw GET — returns the decoded JSON body as-is. Use this for endpoints
  /// that answer with a JSON array; [_get] assumes an object body.
  Future<dynamic> _getJson(String path) async {
    final r = await _send(
      'GET',
      await _u(path),
      headers: _headers(),
      idempotent: true,
      refreshUri: () => _u(path),
    );
    if (r.statusCode != 200) {
      throw EncephalonException('GET $path → ${r.statusCode}: ${r.body}', status: r.statusCode, body: r.body);
    }
    return jsonDecode(r.body);
  }

  Future<Map<String, dynamic>> _get(String path) async {
    final decoded = await _getJson(path);
    return decoded as Map<String, dynamic>;
  }


  // ── 记忆中心（2026-11-22）────────────────────────────────────
  //
  // ⚠️ **这两张面都经大脑** —— 移动端**不直连**海马体（那是存储实现的
  // 脸）⇒ ⇒ 界面上看到的与机器存的是同一份 ⇒ ⇒ 大脑是移动端的后端门面。

  // ---- 人格面（soul）—— 大脑挂载（2026-12-03 路由归属那一刀）--------------
  //
  // ⚠️ **这一面原来住在前额叶仓**（`/api/soul/*`）⇒ ⇒ 大脑**压根没有**那条
  //    路由 ⇒ ⇒ 手机这一跳**必然 404** ⇒ ⇒ 失败长得像成功（编辑框空白 ⇒
  //    ⇒ 用户以为人格被清空了）⇒ ⇒ 现在大脑挂载 ⇒ ⇒ 脑面方言
  //    `/api/encephalon/soul/*`。
  //
  // ⚠️ **失败体是大脑自己的**（`{"error":{"code":4040,…}}`）⇒ ⇒ 这一面
  //    **有族可归**（`encephalonFailureKind`）⇒ ⇒ 「这一格没有」「请求
  //    不成立」「重了」「坏了」在人格面上**分得开**。

  /// 读当前人格 —— **没有 ⇒ ⇒ null**；**失败 ⇒ ⇒ 往上抛**。
  ///
  /// ⚠️ **两种 404 要分清**（2026-12-03）——
  ///   · **带大脑码的 404**（`{"error":{"code":4040}}`）⇒ ⇒ 「这一格没有」
  ///     ⇒ ⇒ 返回 `null`（「没有 ⇒ null」是**契约**）；
  ///   · **没有码的 404**（axum 默认 ⇒ ⇒ 这一台大脑压根没挂这一面）
  ///     ⇒ ⇒ **那是失败**（路由不在）⇒ ⇒ **往上抛** ⇒ ⇒ 不许画成
  ///     「没有人格」—— 那正是「失败长得像成功」。
  Future<SoulResponse?> getSoul(String agentId) async {
    try {
      final json = await _get(
        '/api/encephalon/soul/${Uri.encodeComponent(agentId)}',
      );
      return SoulResponse.fromJson(json);
    } on EncephalonException catch (e) {
      // ⚠️ **两种 404 要分清**（2026-12-03）——
      //   · **带大脑码的 404**（4040）⇒ ⇒「这一格没有」⇒ ⇒ `null`；
      //   · **没有码的 404**（这一台大脑压根没挂这一面）⇒ ⇒ **失败**
      //     ⇒ ⇒ **往上抛** ⇒ ⇒ 不许画成「没有人格」。
      if (e.status == 404 && e.code == 4040) return null;
      rethrow;
    }
  }

  /// 写当前人格（**顺带多一版** ⇒ ⇒ 版本流水不会丢）。
  Future<SoulResponse> updateSoul({
    required String agentId,
    required String soul,
    String source = 'user',
    String? reason,
    String? conversationSummary,
    String triggerType = 'user_edit',
  }) async {
    final json = await _put(
      '/api/encephalon/soul/${Uri.encodeComponent(agentId)}',
      {
        'soul': soul,
        'source': source,
        'reason': ?reason,
        'conversationSummary': ?conversationSummary,
        'triggerType': triggerType,
      },
    );
    return SoulResponse.fromJson(json);
  }

  /// 版本流水 —— **没有 ⇒ ⇒ 空列表**（这一格是「没有历史」，不是「失败」）。
  Future<List<SoulVersionResponse>> getSoulHistory(String agentId) async {
    final json = await _get(
      '/api/encephalon/soul/${Uri.encodeComponent(agentId)}/history',
    );
    final versions = json['versions'];
    if (versions is! List) return const <SoulVersionResponse>[];
    return versions
        .map((v) => SoulVersionResponse.fromJson(Map<String, dynamic>.from(v as Map)))
        .toList();
  }

  /// 取**某一版** —— 没有 ⇒ ⇒ 往上抛（4040 ⇒ ⇒ 界面**归得到族**）。
  Future<SoulVersionResponse> getSoulVersion(
    String agentId,
    String versionId,
  ) async {
    final json = await _get(
      '/api/encephalon/soul/${Uri.encodeComponent(agentId)}/version/${Uri.encodeComponent(versionId)}',
    );
    return SoulVersionResponse.fromJson(json);
  }

  /// **本体图谱**（大脑代理的海马体图谱）—— 中心节点缺省 ＝ **影自己**。
  ///
  /// ⚠️ **读不到就说读不到** —— 大脑 503（海马体没起）／401（钥匙不对）
  /// ⇒ ⇒ 界面如实说，**不许**画成「还没有节点」（那是两件事）。
  Future<MemoryGraphView> fetchMemoryGraph({
    String? center,
    int limit = 60,
  }) async {
    final c = center?.trim();
    final query = <String, String>{'limit': '$limit'};
    if (c != null && c.isNotEmpty) query['center'] = c;
    final path =
        '/api/encephalon/hippocampus/graph?${Uri(queryParameters: query).query}';
    final json = await _get(path);
    return MemoryGraphView.fromJson(json);
  }

  /// **工作流执行轨迹**（ADK2.0 的 attempt→learn 那一圈）。
  ///
  /// ⚠️ **成功/失败按质量分分档**（大脑那一份打分口径）：成功 ≥ 0.5 ／
  /// 失败 ≤ 0.3 ／ **没有分 ＝ 未知**（既不算成功，也不算失败 —— 那是
  /// 第三种状态，不许塞进任何一边）。
  Future<List<FlowTraceSummary>> fetchRecentFlowTraces({int limit = 50}) async {
    final decoded = await _getJson('/api/flows/traces?limit=$limit');
    if (decoded is! List) return const <FlowTraceSummary>[];
    final out = <FlowTraceSummary>[];
    for (final row in decoded) {
      if (row is Map<String, dynamic>) out.add(FlowTraceSummary.fromJson(row));
    }
    return out;
  }

  Future<Map<String, dynamic>> _post(
    String path,
    Map<String, dynamic> body, {
    bool idempotent = false,
  }) async {
    final r = await _send(
      'POST',
      await _u(path),
      headers: _headers(jsonBody: true),
      body: jsonEncode(body),
      idempotent: idempotent,
      refreshUri: () => _u(path),
    );
    if (r.statusCode != 200 && r.statusCode != 201) {
      throw EncephalonException('POST $path → ${r.statusCode}: ${r.body}', status: r.statusCode, body: r.body);
    }
    return jsonDecode(r.body) as Map<String, dynamic>;
  }

  /// POST expecting **no body** — the admin variant of the empty-body POST.

  /// ⚠ 2026-11-01（步 3）：POST /api/flows/draft/{id}/reject 落进了大脑的
  /// **写门（admin token）** ⇒ 走这一档。
  ///
  /// ⚠ _post 不带 admin ⇒ 门一上就 401 ⇒ 「失败长得像成功」
  /// —— 用户看到的是「驳回草稿失败」，真因是「没带钥匙」。
  Future<void> _adminPostExpectEmpty(
    String path, [
    Map<String, dynamic>? body,
  ]) async {
    final r = await _send(
      'POST',
      await _u(path),
      headers: _headers(jsonBody: true),
      body: jsonEncode(body ?? const {}),
      refreshUri: () => _u(path),
    );
    if (r.statusCode != 200 && r.statusCode != 204) {
      throw EncephalonException('POST $path → ${r.statusCode}: ${r.body}', status: r.statusCode, body: r.body);
    }
  }

  Future<Map<String, dynamic>> _adminPost(
    String path,
    Map<String, dynamic> body,
  ) async {
    final r = await _send(
      'POST',
      await _u(path),
      headers: _headers(jsonBody: true),
      body: jsonEncode(body),
      refreshUri: () => _u(path),
    );
    if (r.statusCode != 200 && r.statusCode != 201) {
      throw EncephalonException('POST $path → ${r.statusCode}: ${r.body}', status: r.statusCode, body: r.body);
    }
    return jsonDecode(r.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> _adminGet(String path) async {
    final r = await _send(
      'GET',
      await _u(path),
      headers: _headers(),
      idempotent: true,
      refreshUri: () => _u(path),
    );
    if (r.statusCode != 200) {
      throw EncephalonException('GET $path → ${r.statusCode}: ${r.body}', status: r.statusCode, body: r.body);
    }
    return jsonDecode(r.body) as Map<String, dynamic>;
  }

  Future<void> _adminDelete(String path) async {
    final r = await _send(
      'DELETE',
      await _u(path),
      headers: _headers(),
      idempotent: true,
      refreshUri: () => _u(path),
    );
    if (r.statusCode != 200 && r.statusCode != 204) {
      throw EncephalonException('DELETE $path → ${r.statusCode}: ${r.body}', status: r.statusCode, body: r.body);
    }
  }

  /// **完全重置所有记忆**（`POST /api/encephalon/hippocampus/admin/memory/reset`）。
  ///
  /// ⚠️ **写门（admin token）** —— 这一格会删数据 ⇒ ⇒ 不在读门后面。
  /// ⚠️ **口令逐字** —— 大脑只认「完全重置」／「RESET ALL」⇒ ⇒ 客户端
  ///   **不许**自己兜底塞一个 ⇒ ⇒ 界面上没打对 ⇒ ⇒ 就是打不出去。
  /// ⚠️ **租户不由客户端给** —— 大脑从**身份**派生 ⇒ ⇒ 这一格清不掉别人的桶。
  Future<Map<String, dynamic>> resetAllMemories(String confirm) {
    return _adminPost(
      '/api/encephalon/hippocampus/admin/memory/reset',
      <String, dynamic>{'confirm': confirm},
    );
  }

  /// **清空声纹库**（`POST /hippocampus/api/graph/visual/voiceprints/wipe`，
  /// 写门 admin）—— 2026-12-05 用户逐字：声纹库也要支持清理。
  ///
  /// ⚠️ **口令逐字** —— 海马体只认「完全删除」／「DELETE ALL」⇒ 界面没打对
  ///   就不该发到这一步（弹窗那层已经挡了；服务端还会再挡一道）。
  Future<Map<String, dynamic>> wipeVoiceprints(String tenantId, String confirm) {
    return _adminPost('/hippocampus/api/graph/visual/voiceprints/wipe',
        <String, dynamic>{'tenantId': tenantId, 'confirm': confirm});
  }

  /// **清空人脸库**（`POST /hippocampus/api/graph/visual/faces/wipe`，写门
  /// admin）—— 脸 ＋ person 关联两半一起清。
  Future<Map<String, dynamic>> wipeFaces(String tenantId, String confirm) {
    return _adminPost('/hippocampus/api/graph/visual/faces/wipe',
        <String, dynamic>{'tenantId': tenantId, 'confirm': confirm});
  }

  /// **清空文件索引**（`POST /hippocampus/api/documents/wipe`，写门 admin）
  /// —— 只清资料库的索引；用户设备上的原文件不归这张面管。
  Future<Map<String, dynamic>> wipeDocuments(String tenantId, String confirm) {
    return _adminPost('/hippocampus/api/documents/wipe',
        <String, dynamic>{'tenantId': tenantId, 'confirm': confirm});
  }

  /// **入账**（`POST /shadow/v1/bookkeeping/entries`，写门 admin）。
  ///
  /// ⚠️ 只有用户在本机点了「允许」才会走到这里（客户端工具
  /// `bookkeeping_record` 声明了 `requiresApproval`）—— 这一层只把校验过的
  /// 草稿交给大脑写进**本体**（`bookkeeping:<uuid>` 主体 ＋ 七格固定属性）。
  Future<Map<String, dynamic>> createBookkeepingEntry(
    Map<String, dynamic> draft,
  ) {
    return _adminPost('/shadow/v1/bookkeeping/entries', draft);
  }

  /// **国家归属判定** —— `POST /shadow/v1/geo/country`（读门）。
  ///
  /// ⚠️ **坐标优先**：给了坐标就是**强信号**（大脑拿内置边界表离线判定）；
  /// `timezone`／`locale` 只是**兜底** ⇒ ⇒ 兜底出来的结果 `confidence`
  /// 一定是 `low`，而且大脑的依据里会写明「区域码是**格式区域**，不是定位结果」。
  ///
  /// ⚠️ **判不了的时候大脑答 `determined: false`**（不是报错）⇒ ⇒ 调用方
  /// **必须**把「判不了」说出来，不许拿界面语言冒充国家。
  ///
  /// ⚠️ **这一族离线可判**：边界表编译进大脑产物 ⇒ ⇒ 除了「问大脑」这一跳，
  /// 判定过程**零网络**。
  Future<Map<String, dynamic>> detectCountry({
    double? latitude,
    double? longitude,
    String? timezone,
    String? locale,
  }) {
    final body = <String, dynamic>{};
    // ⚠️ 坐标**要么都给，要么都不给** —— 只给一个大脑会回 400（不许猜）。
    if (latitude != null) body['latitude'] = latitude;
    if (longitude != null) body['longitude'] = longitude;
    if (timezone != null && timezone.isNotEmpty) body['timezone'] = timezone;
    if (locale != null && locale.isNotEmpty) body['locale'] = locale;
    return _post('/shadow/v1/geo/country', body);
  }

  /// **账目读面**（`GET /shadow/v1/bookkeeping/entries`，读门）。
  ///
  /// 大脑从本体三元组**派生**（不建第二份存储）：按月过滤、按币种分组。
  Future<Map<String, dynamic>> listBookkeepingEntries({
    String? month,
    String? direction,
    bool deleted = false,
  }) {
    final query = <String, String>{};
    if (month != null && month.isNotEmpty) query['month'] = month;
    if (direction != null && direction.isNotEmpty) query['direction'] = direction;
    // ⚠️ `deleted=1` 那一面是**回收站**（只列软撤的账目）；缺省＝正常那一面。
    if (deleted) query['deleted'] = '1';
    // ⚠️ 查询串写在字面量里（`?` 紧挨着路径，与 graph 面同一写法）：
    // 端点地图的尺子把「? 之后」整段剥掉；写成 `$qs` 会被认成路径参数
    // ⇒ ⇒ 表里的行「客户端有调用点、但表里没登记」当场红。
    return _adminGet(
      '/shadow/v1/bookkeeping/entries?${Uri(queryParameters: query).query}',
    );
  }

  /// **删除**一笔账（`DELETE /shadow/v1/bookkeeping/entries/{id}`，写门）。
  ///
  /// ⚠️ **软撤**（不是硬删）：大脑写一格 `bookkeeping_deleted` ⇒ ⇒ 这一笔
  /// 进**回收站**（读面 `?deleted=1`）⇒ ⇒ **删错了能捞回来**。
  /// 彻底抹掉走 [purgeBookkeepingEntry]（不可恢复）。
  Future<void> deleteBookkeepingEntry(String id) async {
    await _adminDelete(
      '/shadow/v1/bookkeeping/entries/${Uri.encodeComponent(id)}',
    );
  }

  /// **恢复**一笔软撤的账（`POST /shadow/v1/bookkeeping/entries/{id}/restore`）。
  Future<void> restoreBookkeepingEntry(String id) async {
    await _adminPost(
      '/shadow/v1/bookkeeping/entries/${Uri.encodeComponent(id)}/restore',
      <String, dynamic>{},
    );
  }

  /// **彻底抹掉**一笔账（`DELETE .../{id}/purge`）—— 硬删、不可恢复。
  Future<void> purgeBookkeepingEntry(String id) async {
    await _adminDelete(
      '/shadow/v1/bookkeeping/entries/${Uri.encodeComponent(id)}/purge',
    );
  }

  /// **冲正**一笔账（`POST /shadow/v1/bookkeeping/entries/{id}/reverse`）。
  ///
  /// 写一条**反向**新笔并把 `bookkeeping_reverses` 指回原笔；原笔不动。
  /// `clientEntryId` 是幂等键（同一次「更正」的重试复用同一个）。
  Future<Map<String, dynamic>> reverseBookkeepingEntry(
    String id, {
    required String clientEntryId,
    String? occurredAt,
    String? note,
  }) {
    return _adminPost(
      '/shadow/v1/bookkeeping/entries/${Uri.encodeComponent(id)}/reverse',
      <String, dynamic>{
        'clientEntryId': clientEntryId,
        if (occurredAt != null && occurredAt.isNotEmpty) 'occurredAt': occurredAt,
        if (note != null && note.trim().isNotEmpty) 'note': note,
      },
    );
  }

  /// PATCH —— 大脑**改单个叶区**用的动词。
  ///
  /// ⚠️ **门型**：`/api/encephalon/agents/*` 在门型表里是 `auto`
  /// ⇒ ⇒ **按方法派生**（判据：`encephalon/src/api/door.rs` → 「`auto` 是
  /// **按方法派生**：GET/HEAD ⇒ `read`；其余 ⇒ `admin`」）⇒ ⇒ **PATCH 落 admin 门**
  /// ⇒ ⇒ 必须带 admin 钥匙。
  ///
  /// ⇒ `_headers()` 本来就**两把都带**（影子锁 + admin token）⇒ 这一档直接用它。
  Future<Map<String, dynamic>> _patch(
    String path,
    Map<String, dynamic> body,
  ) async {
    final r = await _send(
      'PATCH',
      await _u(path),
      headers: _headers(jsonBody: true),
      body: jsonEncode(body),
      refreshUri: () => _u(path),
    );
    if (r.statusCode != 200) {
      throw EncephalonException('PATCH $path → ${r.statusCode}: ${r.body}', status: r.statusCode, body: r.body);
    }
    return jsonDecode(r.body) as Map<String, dynamic>;
  }

  /// Probe encephalon: GET /.well-known/agent.json
  Future<Map<String, dynamic>> health() => _get('/.well-known/agent.json');

  /// **引擎自报生效档**那一面 —— neuron 的 `/v1/accel/status`。
  ///
  /// ⚠️ 脑面把 neuron 的路由**并在自己的根上** ⇒ ⇒ 打脑面就行，
  /// 不必（也不该）直连 neuron。
  ///
  /// ⚠️ **这一面答 404 ⇒ ⇒ 引擎还没合进那个分支** ⇒ ⇒ 调用方必须
  /// 当作「**问不到**」（不猜、不谎报），**不许**当成「不可用」。
  Future<Map<String, dynamic>> accelStatus() => _get('/v1/accel/status');


  /// List registered lobes (returns encephalon id + agent list)
  Future<AgentsResponse> listAgents() async {
    final json = await _get('/shadow/v1/agents');
    return AgentsResponse.fromJson(json);
  }

  /// 当前是谁 —— 人 / 人格 / 设备。
  ///
  /// 桌面与手机用**同一个账号**时，这里报出的是**同一个人**、同一个人格
  /// ⇒ 两端写进同一份记忆。
  Future<EncephalonIdentity> getIdentity() async {
    final json = await _getJson('/shadow/v1/identity');
    return EncephalonIdentity.fromJson(json);
  }

  /// 导入一个账号 —— 这台设备从此是导出方的那个人。
  ///
  /// [code] 是另一台设备导出的账号密钥，**它就是身份本身**。
  /// 大脑写文件、换掉进程级身份 ⇒ 立即生效，不用重启大脑。
  ///
  /// 端点跟着 `X-Shadow-Key` 一起受保护（`_headers()` 已经带上）。
  Future<EncephalonIdentity> importAccount(String code) async {
    final json = await _post('/shadow/v1/identity', {'code': code});
    return EncephalonIdentity.fromJson(json);
  }

  /// 大脑注册的**原生叶区**清单 + 每个叶区当前生效的默认模型。
  ///
  /// **叶区列表不硬编码** —— 从脑面读，大脑注册了哪些原生叶区就显示
  /// 哪些。外部 A2A 对端**不需要**配置模型信息（大脑只转发），WASM 是
  /// **自定义叶区、独立配置** —— 两者都不在这张表里。
  Future<List<NativeLobeInfo>> listNativeLobes() async {
    final decoded = await _getJson('/api/encephalon/lobes/list');
    final list = decoded is List ? decoded : const [];
    return list
        .whereType<Map>()
        .map((e) => NativeLobeInfo.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  /// 一次下发**整份** per-lobe 模型路由。
  ///
  /// 请求体与写进大脑槽位的**完全一样**：
  /// ```json
  /// {
  ///   "default_model": "MiniMax-M3",
  ///   "lobe_models": {"prefrontal": null, "temporal": "MiniMax-M3"},
  ///   "providers": [{"base_url": "...", "api_key": "...", "model": "..."}]
  /// }
  /// ```
  /// - [defaultModel] —— **全局默认**（`null` = 全体回落本地）；
  /// - [lobeModels] —— **完整的覆盖集合**：叶区名 → 模型 id，
  ///   `null` = 该叶区强制本地；**没出现在表里的叶区 = 跟随全局默认**；
  /// - [providers] —— 要注册进 neuron 派发表的全部远端引擎 ——
  ///   **注册是运行时的**，所以换模型来源不必重启大脑。
  ///
  /// 为什么是整份而不是一条条改：全局默认与 per-lobe 覆盖合在一起才是
  /// **有效路由**，拆成单条更新就得让调用方自己算优先级 —— 而那份规则
  /// 必须在大脑和客户端两边一模一样，很容易走偏。
  Future<Map<String, dynamic>> applyLobeModels({
    required String? defaultModel,
    required Map<String, String?> lobeModels,
    List<Map<String, String>> providers = const [],
  }) async {
    return _adminPost('/api/encephalon/lobes/models', {
      'default_model': defaultModel,
      'lobe_models': {
        for (final entry in lobeModels.entries) entry.key: entry.value,
      },
      'providers': providers,
      // ⚠️ **per-lobe 分档覆盖不在这里**（2026-11-13 订正）：大脑这一面
      // **没有**这个字段 ⇒ ⇒ 塞进来会被 serde 静默丢掉 ⇒ ⇒ 用户配的叶区
      // 语音模型永远不生效（失败长得像成功）。它走分档默认面
      // （`setCapabilityDefaults(lobeDefaults: …)`）。
    });
  }

  /// **模型能力的人工覆盖**（`model_id` → 大脑词表里的词）。
  ///
  /// ⚠️ 按 `model_id` **全局**：同一模型在多家供应商下改一次全生效
  /// （能力是**模型**的属性，不是供应商的）。
  /// ⚠️ 与「拉模型列表」分开存（那个整份替换 `provider.models` ⇒ ⇒ 写进
  /// 模型的标注必被冲掉）。
  Future<Map<String, dynamic>> getCapabilityOverrides() =>
      _adminGet('/models/capability-overrides');

  /// 写人工覆盖（**增量合并**；`null` = 删掉这条覆盖、回到自动判定）。
  ///
  /// ⚠️ 值必须是大脑词表里的词（未知词整份 400 且回词表）。
  Future<Map<String, dynamic>> putCapabilityOverrides(
    Map<String, String?> patch,
  ) =>
      _put('/models/capability-overrides', {
        'overrides': patch,
      });

  Future<Map<String, dynamic>> getAgent(String name) =>
      _get('/shadow/v1/agents/${Uri.encodeComponent(name)}');

  /// 改**单个叶区**的配置袋 —— 脑面
  /// `PATCH /api/encephalon/agents/{name}/config`。
  ///
  /// ⚠️ 服务端是**合并**语义（`update_lobe_config`：新键覆盖旧键，其余原样留着）
  /// ⇒ ⇒ 只传要改的那几个键就行，**不要**把整个袋回传（会把没改的键也写一遍）。
  ///
  /// ⚠️ 门是 **admin**（见 `_patch` 的门型说明）⇒ 没带 admin 钥匙 ⇒ 401。
  Future<Map<String, dynamic>> patchAgentConfig(
    String name,
    Map<String, dynamic> config,
  ) async {
    return _patch(
      '/api/encephalon/agents/${Uri.encodeComponent(name)}/config',
      {'config': config},
    );
  }

  Future<Conversation> createConversation({
    String? agent,
    String? systemPrompt,
  }) async {
    final body = <String, dynamic>{};
    if (agent != null) body['agent'] = agent;
    if (systemPrompt != null) body['system'] = systemPrompt;
    final json = await _post('/shadow/v1/conversations', body);
    return Conversation.fromJson(json);
  }

  Future<Conversation> getConversation(String id) async {
    final json = await _get(
      '/shadow/v1/conversations/${Uri.encodeComponent(id)}',
    );
    return Conversation.fromJson(json);
  }

  /// **停止正在跑的那一轮** —— `POST /shadow/v1/conversations/{id}/ag-ui:cancel`。
  ///
  /// ⚠️ **为什么必须有这一跳**：大脑这一侧**原本没有「取消」这个动作**
  /// ⇒ ⇒ 客户端能做的只是「断开 SSE」⇒ ⇒ 服务端**不知道**用户按了停止
  /// ⇒ ⇒ 那次推理照跑、结果被丢弃 ⇒ ⇒ 「停止」在用户那边像是停了、
  /// 在服务端却**没停**。
  ///
  /// ⇒ ⇒ 这一跳让大脑**真的取消**那一轮（**在飞的那次 LLM 请求被 drop**）
  /// ⇒ ⇒ 并且**把被取消的那一轮落库** ⇒ ⇒ **模型下一轮看得见用户问过什么**
  /// ⇒ ⇒ 「打断」才真是插话，而不是换题。
  ///
  /// ⚠️ **大脑这一面没有信封** ⇒ ⇒ 答的是**裸体** ⇒ ⇒ 不许去读
  /// `success`／`data` 那一套。
  ///
  /// ⚠️ **「没有在跑的轮」不是错** ⇒ ⇒ 大脑答 `cancelled: false` ⇒ ⇒
  /// 客户端**不要**把它当故障弹红框（「我按了停止，它说没有在跑」不是错）。
  Future<Map<String, dynamic>> cancelAguiTurn(String conversationId) {
    return _post(
      '/shadow/v1/conversations/${Uri.encodeComponent(conversationId)}/ag-ui:cancel',
      <String, dynamic>{},
    );
  }

  /// 列出会话。
  ///
  /// ⚠️ **默认只列未归档的** —— 归档是软标记，默认列表里不该再看见它
  /// （这正是归档的意义）。`archivedOnly: true` ⇒ ⇒ 只列归档的那批
  /// （归档箱）；`includeArchived: true` ⇒ ⇒ 两批都列。
  ///
  /// 判据源：`encephalon/src/api/shadow.rs` → `ListConversationsQuery`。
  Future<List<Conversation>> listConversations({
    bool includeArchived = false,
    bool archivedOnly = false,
  }) async {
    // This endpoint answers with a JSON array, so it must not go through
    // [_get] (which casts the body to a Map).
    final params = <String, String>{};
    if (includeArchived) params['include_archived'] = 'true';
    if (archivedOnly) params['archived_only'] = 'true';
    final query = params.isEmpty ? '' : '?${Uri(queryParameters: params).query}';
    final json = await _getJson('/shadow/v1/conversations$query');
    return (json as List<dynamic>)
        .map((e) => Conversation.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  /// **归档**一条会话（软标记 —— 会话还在，只是不在默认列表里）。
  ///
  /// 端点：`POST /shadow/v1/conversations/{id}/archive`
  Future<Conversation> archiveConversation(String id) async {
    final json = await _adminPost(
      '/shadow/v1/conversations/${Uri.encodeComponent(id)}/archive',
      <String, dynamic>{},
    );
    return Conversation.fromJson(json);
  }

  /// 把归档的会话**取回**默认列表。
  ///
  /// 端点：`POST /shadow/v1/conversations/{id}/unarchive`
  Future<Conversation> unarchiveConversation(String id) async {
    final json = await _adminPost(
      '/shadow/v1/conversations/${Uri.encodeComponent(id)}/unarchive',
      <String, dynamic>{},
    );
    return Conversation.fromJson(json);
  }

  /// **物理**删除一条会话。
  ///
  /// ⚠️ 它连**海马体里的那份**一起删 —— 会话行 + 它的全部消息。
  /// ⚠️ 大脑的会话**本来就存在海马体**（`LancePersistence` →
  /// `hippocampus_core::session::SessionManager`）⇒ ⇒ 删会话 = 删海马体那一份。
  /// ⚠️ **删不掉的是记忆条目**：海马体抽出来的记忆 uri 是
  /// `hippocampus://session/memories/<uuid>.md` ⇒ ⇒ 里面**没有会话 id**
  /// ⇒ ⇒ 没有键可按 ⇒ ⇒ 它们留着。
  ///
  /// 端点：`DELETE /shadow/v1/conversations/{id}`
  Future<void> deleteConversation(String id) async {
    await _adminDelete(
      '/shadow/v1/conversations/${Uri.encodeComponent(id)}',
    );
  }
  /// **读一段聊天记录**（正本读口，§13.3）——
  /// `GET /api/sessions/{session_id}/messages?limit=N[&before=&after=&at=]`
  ///
  /// ⚠️ **唯一读口**：全量读口（[getConversation]）与列表口
  /// （[listConversations]）**不与它并存使用**（§13.8 归第四刀那一波）。
  ///
  /// ⚠️ **传输层不认业务形状** ⇒ ⇒ 返回**原始 JSON**，形状校验在
  /// `lib/utils/chat_timeline_api.dart` ⇒ ⇒ 换实现不换契约。
  ///
  /// ⚠️ **游标不透明**：[before]／[after]／[at] 原样递过去 ⇒ ⇒ 客户端
  /// **不许构造、不许解析、不许改**（§13.3）。
  Future<dynamic> fetchSessionHistory(
    String sessionId, {
    int limit = kHistoryPageLimit,
    String? before,
    String? after,
    String? at,
  }) async {
    final params = <String, String>{'limit': '$limit'};
    if (before != null && before.isNotEmpty) params['before'] = before;
    if (after != null && after.isNotEmpty) params['after'] = after;
    if (at != null && at.isNotEmpty) params['at'] = at;
    final query = Uri(queryParameters: params).query;
    return _getJson(
      '/api/sessions/${Uri.encodeComponent(sessionId)}/messages?$query',
    );
  }

  /// **问句检索**（§14.2）—— `POST /api/sessions/{session_id}/recall`
  ///
  /// ⚠️ body ＝ `{question, from?, to?, budget?{max_items}}`（§14.2）——
  /// **只有** question 是必填 ⇒ ⇒ 其余是可选的窗口／预算。
  ///
  /// ⚠️ **传输层不认业务形状** ⇒ ⇒ 返回**原始 JSON**，三态与形状校验在
  /// `lib/utils/chat_timeline_api.dart`。
  Future<dynamic> recallSession(
    String sessionId, {
    required String question,
    String? from,
    String? to,
    int? maxItems,
  }) async {
    final body = <String, dynamic>{'question': question};
    if (from != null && from.isNotEmpty) body['from'] = from;
    if (to != null && to.isNotEmpty) body['to'] = to;
    if (maxItems != null) {
      body['budget'] = <String, dynamic>{'max_items': maxItems};
    }
    return _post(
      '/api/sessions/${Uri.encodeComponent(sessionId)}/recall',
      body,
    );
  }

  Future<Conversation> importSessionAsConversation({
    required SessionExport export,
    String agent = 'prefrontal',
  }) async {
    final history = export.messages
        .map(
          (m) => {
            'role': m['role'] ?? 'user',
            'text': m['text'] ?? '',
            'timestamp': (m['timestamp'] is int)
                ? m['timestamp']
                : (m['timestamp'] as num?)?.toInt() ??
                      DateTime.now().millisecondsSinceEpoch,
          },
        )
        .toList();
    final body = {'agent': agent, 'history': history};
    final json = await _post(
      '/shadow/v1/conversations/${Uri.encodeComponent(export.sessionId)}/import',
      body,
    );
    return Conversation.fromJson(json);
  }

  Future<SendMessageResponse> sendMessage(
    String conversationId,
    SendMessageRequest req,
  ) async {
    final json = await _post(
      '/shadow/v1/conversations/${Uri.encodeComponent(conversationId)}/messages',
      req.toJson(),
    );
    return SendMessageResponse.fromJson(json);
  }

  /// 把**客户端工具**的执行结果回传给大脑。
  ///
  /// 大脑的 `tool_call` 事件到达客户端 → 客户端本地执行（换主题之类）
  /// → 结果回传大脑 → 大脑喂回模型，模型才知道「主题已经换好了」。
  /// 没有这一步，大脑那边会一直等着这个工具的结果。
  ///
  /// 端点：`POST /shadow/v1/conversations/{id}/tool-results`
  ///
  /// ⚠️ 调用方要自己兜住，别让「结果回传失败」把整条对话带崩。
  /// 这里的 404 现在表示**会话 id 不对**（或者连的是没这条路由的旧版大脑）——
  /// 这条路由本身在大脑侧**已经上线**了。
  Future<void> reportToolResult(
    String conversationId, {
    required String name,
    String? toolCallId,
    required Object? result,
    bool ok = true,
  }) async {
    final body = <String, dynamic>{
      'name': name,
      'result': result,
      'ok': ok,
    };
    if (toolCallId != null) body['tool_call_id'] = toolCallId;
    await _post(
      '/shadow/v1/conversations/${Uri.encodeComponent(conversationId)}/tool-results',
      body,
    );
  }

  /// Stream message via SSE. Yields StreamEvent as they arrive.
  Stream<StreamEvent> streamMessage(
    String conversationId,
    SendMessageRequest req,
  ) async* {
    final headers = _headers(jsonBody: true);
    final request = http.Request(
      'POST',
      await _u(
        '/shadow/v1/conversations/${Uri.encodeComponent(conversationId)}/messages:stream',
      ),
    );
    request.headers.addAll(headers);
    request.body = jsonEncode(req.toJson());

    // ⚠️ **流式这一发不走收口** —— 字节已经在流了 ⇒ ⇒ 重发等于把同一条
    // 消息发两遍 ⇒ ⇒ 这一族**不许重试**（收口只管非流式请求）。
    final response = await _http.send(request);
    if (response.statusCode != 200) {
      throw EncephalonException('streamMessage → ${response.statusCode}', status: response.statusCode);
    }
    final lines = response.stream
        .transform(utf8.decoder)
        .transform(const LineSplitter());
    String? pendingData;
    await for (final raw in lines) {
      final line = raw.trim();
      if (line.isEmpty) continue;
      if (line.startsWith('data:')) {
        pendingData = line.substring(5).trim();
        if (pendingData.isEmpty) continue;
        try {
          final json = jsonDecode(pendingData) as Map<String, dynamic>;
          yield StreamEvent.fromJson(json);
        } catch (_) {
          // skip malformed
        }
      }
    }
  }

  // ---- Flow runtime API ----

  Future<List<FlowMeta>> listFlows({
    String? name,
    String? tag,
    bool? isDraft,
  }) async {
    final query = <String, String>{};
    // ⚠️ **大脑不认 `name` 这个 query 参数**（2026-11-24 真机实测：
    //   `?name=zzz_no_such` **照样回全量** ⇒ ⇒ axum 静默忽略未知 query 参数）
    //   ⇒ ⇒ **不许发过去**：发过去会让人以为「服务端已经过滤了」
    //   ⇒ ⇒ 于是「找不到名字」被当成「服务端没这条」
    //   ⇒ ⇒ 而真因是**客户端自己**的兜底 ⇒ ⇒ 静默跑错。
    // ⇒ ⇒ 名字过滤**在这一层本地做**（精确匹配，不做子串）。
    if (tag != null) query['tag'] = tag;
    if (isDraft != null) query['is_draft'] = isDraft.toString();
    final uri = (await _u('/api/flows')).replace(
      queryParameters: query.isEmpty ? null : query,
    );
    final r = await _send('GET', uri, headers: _headers(), idempotent: true);
    if (r.statusCode != 200)
      throw EncephalonException('listFlows → ${r.statusCode}', status: r.statusCode);
    final list = jsonDecode(r.body) as List<dynamic>;
    var metas = list
        .map((e) => FlowMeta.fromJson(e as Map<String, dynamic>))
        .toList();
    // ⚠️ **本地精确过滤**（大脑不认 `name` ⇒ ⇒ 过滤只能在这一层做）。
    if (name != null) {
      metas = metas.where((m) => m.name == name).toList();
    }
    return metas;
  }

  Future<FlowDefinition> createFlow(FlowDefinition flow) async {
    final json = await _adminPost('/api/flows', flow.raw);
    return FlowDefinition.fromJson(json);
  }

  Future<FlowDefinition> getFlow(String id) async {
    final json = await _get('/api/flows/${Uri.encodeComponent(id)}');
    return FlowDefinition.fromJson(json);
  }

  Future<FlowRunResult> runFlow(
    String flowIdOrName,
    Map<String, dynamic> inputs, {
    String? sessionId,
  }) async {
    // Encephalon only exposes POST /api/flows/{id}/run; resolve by name
    // via listFlows first. The id path short-circuits the list call when the
    // caller already has a UUID-shaped flowId.
    final resolvedId = _looksLikeFlowId(flowIdOrName)
        ? flowIdOrName
        : await _resolveFlowIdByName(flowIdOrName);
    // ⚠️ **直传 id 时要确认它还在**（按名那条刚查过列表 ⇒ 不必再查）。
    //   为什么必须查：大脑（**线上那个 .so**）对**不存在的 flow** 回
    //   **200 + {"status":"completed","outputs":null}**（源码写的是 404 ⇒ ⇒
    //   线上比仓库旧）⇒ ⇒ 客户端**没有异常可抛** ⇒ ⇒ 界面**静默无反应**
    //   （点了没反应、大脑零痕迹）⇒ ⇒ 那比「假成功」更坏。
    // ⇒ ⇒ 这一格只能由客户端把关 ⇒ ⇒ 查不到就**明确说出来**。
    if (_looksLikeFlowId(flowIdOrName)) {
      await _assertFlowExists(resolvedId);
    }
    final body = <String, dynamic>{'inputs': inputs};
    if (sessionId != null) body['session_id'] = sessionId;
    final json = await _adminPost(
      '/api/flows/${Uri.encodeComponent(resolvedId)}/run',
      body,
    );
    return FlowRunResult.fromJson(json);
  }

  /// **回答一次暂停**（2026-11-20）—— 官方 `ResumeEntry` 家族。
  ///
  /// ⚠️ **键名逐字官方**（camelCase）：`interruptId` / `status` / `payload`
  /// ⇒ ⇒ 与桌面端、与 AG-UI 那条腿**同一套词汇** ⇒ ⇒ 服务端按
  /// `interruptId` **配对**（配不上 ⇒ 404 点名那枚 id）。
  ///
  /// ⚠️ **钥匙**：那枚 id **逐字**来自暂停那次的 `requestedInput.id`
  /// ——现编一枚 ⇒ ⇒ 服务端 404（「答的不是那一次」）。
  ///
  /// ⚠️ 门型与 run 同一把（`auto` ⇒ POST ⇒ admin）⇒ ⇒ 走 `_adminPost`。
  Future<FlowRunResult> resumeFlow(
    String flowIdOrName,
    String interruptId,
    String status, {
    Object? payload,
  }) async {
    final resolvedId = _looksLikeFlowId(flowIdOrName)
        ? flowIdOrName
        : await _resolveFlowIdByName(flowIdOrName);
    // ⚠️ **直传 id 时要确认它还在**（按名那条刚查过列表 ⇒ 不必再查）。
    //   为什么必须查：大脑（**线上那个 .so**）对**不存在的 flow** 回
    //   **200 + {"status":"completed","outputs":null}**（源码写的是 404 ⇒ ⇒
    //   线上比仓库旧）⇒ ⇒ 客户端**没有异常可抛** ⇒ ⇒ 界面**静默无反应**
    //   （点了没反应、大脑零痕迹）⇒ ⇒ 那比「假成功」更坏。
    // ⇒ ⇒ 这一格只能由客户端把关 ⇒ ⇒ 查不到就**明确说出来**。
    if (_looksLikeFlowId(flowIdOrName)) {
      await _assertFlowExists(resolvedId);
    }
    final entry = <String, dynamic>{'interruptId': interruptId, 'status': status};
    if (payload != null) entry['payload'] = payload;
    final json = await _adminPost(
      '/api/flows/${Uri.encodeComponent(resolvedId)}/resume',
      <String, dynamic>{'resume': [entry]},
    );
    return FlowRunResult.fromJson(json);
  }

  /// 把**本机真实跑出来的**工具轨迹喂给大脑的「思维定式」闭环
  /// （POST /api/flows/traces/ingest）—— learner 会把成功轨迹蒸馏成
  /// flow 草稿（人工 promote/reject 后成为可复用的思维定式）。
  /// ⚠️ 失败轨迹也照喂（轨迹行里 `ok: false`）—— 意图检索要能
  /// 避开已知的失败路径、复用成功的。
  Future<void> ingestTrace({
    required String source,
    required List<Map<String, dynamic>> trajectory,
    String? userInput,
    String? intentSignature,
  }) async {
    final body = <String, dynamic>{'source': source, 'trajectory': trajectory};
    if (userInput != null) body['user_input'] = userInput;
    if (intentSignature != null) body['intent_signature'] = intentSignature;
    await _adminPost('/api/flows/traces/ingest', body);
  }

  bool _looksLikeFlowId(String s) {
    if (s.isEmpty) return false;
    final uuidLike = RegExp(
      r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
    );
    return uuidLike.hasMatch(s);
  }

  /// **确认这条 flow 还在** —— 不在就**明确抛出来**（不许静默）。
  ///
  /// ⚠️ 大脑（线上 .so）对**不存在的 flow** 回 **200 + completed + outputs=null**
  ///   ⇒ ⇒ 客户端若不自己把关 ⇒ ⇒ 界面**毫无反馈** ⇒ ⇒ 用户只知道「点了没反应」。
  Future<void> _assertFlowExists(String id) async {
    // ⚠️ 用**单条查询**（`GET /api/flows/{id}`）而不是**列表** ⇒ ⇒
    //   「id 形态短路名字列表」那条契约**不变**（列表不查）⇒ ⇒
    //   而且多一次请求、只查这一条。
    final uri = await _u('/api/flows/${Uri.encodeComponent(id)}');
    final r = await _send('GET', uri, headers: _headers(), idempotent: true);
    // ⚠️ **只把 404 说成「flow 不存在」** —— 网络断了／401／500 都不是这件事
    //   ⇒ ⇒ 原样抛出去（**不许谎报**，那会把真因盖掉）。
    if (r.statusCode == 404) {
      throw FlowNotFoundException(id);
    }
    if (r.statusCode != 200) {
      throw EncephalonException('flow check → ' + r.statusCode.toString(), status: r.statusCode);
    }
  }

  Future<String> _resolveFlowIdByName(String name) async {
    // ⚠️ **不许兜底到第一条**（2026-11-24 真机实测）：
    //   旧的 `orElse: () => flows.first` ⇒ ⇒ **点 A 跑 B**，而界面显示
    //   「运行完成」、零提示、零错误 ⇒ ⇒ **失败长得像成功**。
    // ⇒ ⇒ 找不到就是找不到 ⇒ ⇒ **抛出来**（至少出声）。
    final flows = await listFlows(name: name);
    return resolveFlowIdByName(flows, name);
  }

  Future<List<FlowDefinition>> listDrafts() async {
    // 服务端（encephalon flow/api/drafts.rs）回的是**裸 JSON 数组**，元素是
    // DraftFlow = { flow, provenance }（flow 嵌套在内层）—— `_get` 假定对象体，
    // 对数组 cast 直接抛 ⇒ 这里走 `_getJson`，并容忍两种形状：
    // 裸数组（现状）/ {"drafts": [...]}（历史写法）；元素外层带 flow 就解包。
    final dynamic decoded = await _getJson('/api/flows/draft');
    final List<dynamic> items;
    if (decoded is List) {
      items = decoded;
    } else if (decoded is Map && decoded['drafts'] is List) {
      items = decoded['drafts'] as List<dynamic>;
    } else {
      return const [];
    }
    return items.map((e) {
      final m = e as Map<String, dynamic>;
      final flow = m['flow'];
      return FlowDefinition.fromJson(
        flow is Map<String, dynamic> ? flow : m,
      );
    }).toList();
  }

  Future<FlowDefinition> promoteDraft(String draftId) async {
    final json = await _adminPost(
      '/api/flows/draft/${Uri.encodeComponent(draftId)}/promote',
      const {},
    );
    return FlowDefinition.fromJson(json);
  }

  Future<void> rejectDraft(String draftId) => _adminPostExpectEmpty(
    '/api/flows/draft/${Uri.encodeComponent(draftId)}/reject',
  );

  // ---- MCP Management API ----

  Future<List<Map<String, dynamic>>> listMcpServers() async {
    final json = await _adminGet('/api/encephalon/mcp/servers');
    return (json['servers'] as List<dynamic>?)
            ?.map((e) => Map<String, dynamic>.from(e as Map))
            .toList() ??
        [];
  }

  Future<Map<String, dynamic>> getMcpServer(String id) async {
    return await _adminGet('/api/encephalon/mcp/servers/${Uri.encodeComponent(id)}');
  }

  Future<List<Map<String, dynamic>>> getMcpServerTools(String id) async {
    final json = await _adminGet(
      '/api/encephalon/mcp/servers/${Uri.encodeComponent(id)}/tools',
    );
    return (json as List<dynamic>)
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
  }

  Future<List<Map<String, dynamic>>> listMcpServersForAgent(
    String agentName,
  ) async {
    final json = await _adminGet(
      '/api/encephalon/mcp/agents/${Uri.encodeComponent(agentName)}/servers',
    );
    return (json['bindings'] as List<dynamic>?)
            ?.map((e) => Map<String, dynamic>.from(e as Map))
            .toList() ??
        [];
  }

  Future<List<Map<String, dynamic>>> getAgentMcpTools(String agentName) async {
    final json = await _adminGet(
      '/api/encephalon/mcp/agents/${Uri.encodeComponent(agentName)}/tools',
    );
    return (json as List<dynamic>)
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
  }

  /// Register an MCP server on the brain.
  ///
  /// Two shapes share this one face (same as the desktop client):
  /// * **wasm** — pass `wasmName`/`wasmVersion`/`wasmSha256`, leave
  ///   `transport` null (the historical shape);
  /// * **http / stdio** — pass `transport`
  ///   (e.g. `{'kind':'http','url':…,'bearer':…}`); the empty-wasm
  ///   placeholder is still sent so brains older than the
  ///   `#[serde(default)]` fix don't reject the request outright.
  Future<Map<String, dynamic>> createMcpServer({
    required String name,
    String wasmName = '',
    String wasmVersion = '',
    String wasmSha256 = '',
    int? memoryBytes,
    int? fuel,
    int? wallClockMs,
    String? description,
    Map<String, dynamic>? transport,
  }) async {
    final body = <String, dynamic>{
      'name': name,
      'wasm': {'name': wasmName, 'version': wasmVersion, 'sha256': wasmSha256},
      if (transport != null) 'transport': transport,
    };
    if (memoryBytes != null || fuel != null || wallClockMs != null) {
      body['quota'] = {
        'memory_bytes': ?memoryBytes,
        'fuel': ?fuel,
        'wall_clock_ms': ?wallClockMs,
      };
    }
    if (description != null) body['description'] = description;
    return await _adminPost('/api/encephalon/admin/mcp/servers', body);
  }

  Future<void> deleteMcpServer(String id) async {
    await _adminDelete(
      '/api/encephalon/admin/mcp/servers/${Uri.encodeComponent(id)}',
    );
  }

  Future<Map<String, dynamic>> startMcpServer(String id) async {
    return await _adminPost(
      '/api/encephalon/admin/mcp/servers/${Uri.encodeComponent(id)}/start',
      const {},
    );
  }

  Future<Map<String, dynamic>> stopMcpServer(String id) async {
    return await _adminPost(
      '/api/encephalon/admin/mcp/servers/${Uri.encodeComponent(id)}/stop',
      const {},
    );
  }

  Future<Map<String, dynamic>> bindMcpServerToAgent(
    String agentName,
    String serverId,
  ) async {
    return await _adminPost(
      '/api/encephalon/admin/mcp/agents/${Uri.encodeComponent(agentName)}/servers/${Uri.encodeComponent(serverId)}',
      const {},
    );
  }

  Future<void> unbindMcpServerFromAgent(
    String agentName,
    String serverId,
  ) async {
    await _adminDelete(
      '/api/encephalon/admin/mcp/agents/${Uri.encodeComponent(agentName)}/servers/${Uri.encodeComponent(serverId)}',
    );
  }

  // ---- Agent Management API ----

  Future<Map<String, dynamic>> scanExternalAgents() async {
    return await _adminPost('/api/encephalon/agents/scan', const {});
  }

  Future<Map<String, dynamic>> syncExternalAgent(String providerId) async {
    return await _adminPost(
      '/api/encephalon/agents/sync/${Uri.encodeComponent(providerId)}',
      const {},
    );
  }

  Future<Map<String, dynamic>> discoverAgents() async {
    return await _get('/api/encephalon/agents/discover');
  }

  Future<Map<String, dynamic>> searchAgents({String? skill, String? q}) async {
    final query = <String, String>{};
    if (skill != null) query['skill'] = skill;
    if (q != null) query['q'] = q;
    final uri = (await _u('/api/encephalon/agents/search')).replace(
      queryParameters: query.isEmpty ? null : query,
    );
    final r = await _send('GET', uri, headers: _headers(), idempotent: true);
    if (r.statusCode != 200) {
      throw EncephalonException('searchAgents → ${r.statusCode}: ${r.body}', status: r.statusCode, body: r.body);
    }
    return jsonDecode(r.body) as Map<String, dynamic>;
  }

  Future<List<Map<String, dynamic>>> listInstalledWasm() async {
    final json = await _adminGet('/api/encephalon/admin/agents/installed');
    return (json['entries'] as List<dynamic>?)
            ?.map((e) => Map<String, dynamic>.from(e as Map))
            .toList() ??
        [];
  }

  Future<void> deleteWasm(String name, String version) async {
    await _adminDelete(
      '/api/encephalon/admin/agents/${Uri.encodeComponent(name)}/${Uri.encodeComponent(version)}',
    );
  }

  Future<Map<String, dynamic>> createPromptAgent({
    required String name,
    required String systemPrompt,
    String? version,
    String? description,
    List<String>? skills,
    String? modelProvider,
    String? modelName,
    List<String>? requiredCapabilities,
  }) async {
    final body = <String, dynamic>{'name': name, 'system_prompt': systemPrompt};
    if (version != null) body['version'] = version;
    if (description != null) body['description'] = description;
    if (skills != null) body['skills'] = skills;
    if (modelProvider != null) body['model_provider'] = modelProvider;
    if (modelName != null) body['model_name'] = modelName;
    // ⚠️ **能力声明**（llm / asr / tts …）—— 大脑按 `Capability` 词表
    // 校验 ⇒ ⇒ 不认识的词会被**整个拒绝**。
    if (requiredCapabilities != null) {
      body['required_capabilities'] = requiredCapabilities;
    }
    return await _adminPost('/api/encephalon/admin/agents/create', body);
  }

  /// 大脑的**叶区模型槽位表** —— 每个叶区**自己**需要哪几档模型。
  ///
  /// ⚠️ **只读端点**（`GET /api/encephalon/lobes/model-slots`）⇒ ⇒
  /// 「哪个叶区要哪几档」这件事**由大脑说**，客户端不自己列举 ⇒ ⇒
  /// 大脑改了叶区职责，这里自动跟着变。
  ///
  /// ⚠️ 以前客户端拿**全局**的 `engine_resolved`（asr / tts / image_gen）
  /// 给**每一个**叶区渲染全部档 ⇒ ⇒ 前额叶底下也会冒出「语音识别 /
  /// 语音合成」两行 —— 那个叶区根本不需要语音 ⇒ ⇒ 「哪个叶区要哪档」
  /// 必须是**逐叶区**的表（就是这一条）。
  ///
  /// 回包形状：
  /// ```json
  /// {"lobes": [
  ///   {"name": "temporal", "description": "Conversation / chat",
  ///    "slots": [
  ///      {"capability": "llm", "required": true, "fallback": null,
  ///       "input": ["text"], "output": ["text"]},
  ///      {"capability": "translation", "required": false, "fallback": "llm",
  ///       "input": ["text"], "output": ["text"]}
  ///    ]}
  /// ]}
  /// ```
  Future<Map<String, dynamic>> getLobeModelSlots() async {
    return await _get('/api/encephalon/lobes/model-slots');
  }

  /// **大脑的「能力目录」** —— 词表 / 服务哪几档 / 哪几档支持逐叶区覆盖 /
  /// 哪几档此刻已注册（候选 id）。
  ///
  /// ⚠️ **它不是「默认模型配置」**（2026-11-20）—— 默认模型那份**迁到大
  /// 脑面**（用户裁决：「所有的默认模型都在大脑配置所有的种类」）⇒ ⇒ 大脑
  /// 面这条路由只剩「能力目录」，**默认模型的值**从大脑面读（见
  /// [getBrainModelDefaults]）。
  ///
  /// ⚠️ **两件事分居两面**（不许混回一条路由）—— 混了「谁说了算」就又变回
  /// 没定 ⇒ ⇒ 脑面说「有哪些档」，大脑面说「用哪个」。
  Future<Map<String, dynamic>> getCapabilityDefaults() async {
    return await _get('/api/encephalon/lobes/capability-catalog');
  }

  /// **读「这台大脑的 asr 档现在指向谁」** —— 一层封装（大脑的
  /// `provider_for_model` 那套分流）。
  ///
  /// ⚠️ **读两处** —— 缺一格就会判错：
  /// ① **大脑面** `/model/defaults` ⇒ asr 档当前指着的 id
  ///    （默认模型的唯一真源在大脑面 —— 脑面那条 capability-defaults
  ///    **已下线** ⇒ ⇒ 打它会 404）；
  /// ② **脑面** `/models/providers` ⇒ 哪些 id 属于**云供应商**
  ///    （`provider_type !== 'neuron'`）⇒ ⇒ 云腿只会命中这些
  ///    （大脑的 `provider_for_model` 只在云供应商里找 —— 内置条目不在
  ///    存储里 ⇒ ⇒ 天然不会命中）；
  /// ③ **读不到就回落** —— 任一格读失败 ⇒ ⇒ 返回 `null` ⇒ ⇒ 调用方
  ///    走「本地模型」那个出口（那一格**永远存在**）⇒ ⇒ 不许因此说
  ///    「云腿不可用」。
  ///
  /// ⚠️ 与桌面端 `readAsrReadiness` **逐字同源**。
  Future<({String tierModelId, List<String> cloudModelIds})?> readAsrReadiness() async {
    try {
      final raw = await getBrainModelDefaults();
      final providers = await listProviders();
      // ⚠️ **大脑面那份的形状** —— `defaults` 是**一张表**（能力词 → id）。
      final table = raw['defaults'];
      final tierModelId =
          (table is Map ? (table[asrCapability] as String? ?? '') : '').trim();
      // ⚠️ **云 id 的口径 = 大脑那套分流**（`provider_for_model` 只在云
      // 供应商里找）⇒ ⇒ 内置 neuron 目录的本地 id 不算云。
      // ⚠️ **内置条目的判据有两层** —— 大脑的 `provider_for_model` 只在
      // **存储里**找（内置条目压根不在存储里）⇒ ⇒ 天然不会命中 ⇒ ⇒
      // 客户端用同一个口径：
      // ① `provider_type == 'neuron'`（**老脑也有这一列**）—— 主判据；
      // ② `builtin == true`（**新脑才自报**）—— 兜底。
      // ⚠️⚠️ **不许只看 `builtin`** —— 老脑**没有**这个字段 ⇒ ⇒ 它默认
      // false ⇒ ⇒ 内置目录的本地 id（`whisper-base` 那一套）会被**误判成
      // 云** ⇒ ⇒ 云腿「已接上」⇒ ⇒ 出口指向供应商页 ⇒ ⇒ 那一格（指档）
      // 永远不给 ⇒ ⇒ **半出口**又回来了。
      final cloudModelIds = <String>[];
      for (final p in providers) {
        final isBuiltin = p.builtin || p.providerType == 'neuron';
        if (isBuiltin) continue;
        for (final m in p.models) {
          final id = m.id.trim();
          if (id.isNotEmpty) cloudModelIds.add(id);
        }
      }
      return (tierModelId: tierModelId, cloudModelIds: cloudModelIds);
    } catch (_) {
      // ⚠️ **判不了 ≠ 没有** —— 读不到就说读不到（返回 null）⇒ ⇒ 调用方
      // 回落本地出口 ⇒ ⇒ 绝不许在这里编一个「云腿不可用」。
      ErrorReporter.report(
        tag: 'encephalon_client',
        error: '读大脑面的分档模型信息失败（调用方回落本地出口）',
      );
      return null;
    }
  }
  /// **读大脑面那份默认模型配置**（2026-11-20）—— 全局分档默认 ＋ 逐叶区
  /// 自定义。
  ///
  /// ⚠️ **同一个 baseUrl** —— 大脑面把大脑 router **merge 进同一张 face**
  /// ⇒ ⇒ `/model/defaults` 与大脑那几条路由**同一把地址** ⇒ ⇒ 不需要第二
  /// 个 client。
  Future<Map<String, dynamic>> getBrainModelDefaults() async {
    return await _get('/model/defaults');
  }

  /// **写大脑面那份默认模型配置**（整份替换）—— 大脑只继承，不自己存。
  Future<Map<String, dynamic>> setBrainModelDefaults(
    Map<String, String> defaults, {
    Map<String, Map<String, String>>? lobeDefaults,
    // ⚠️ **音色三态**（2026-11-21）—— record 包装把三件事分开：
    // 参数缺席（null）⇒ 键不带（不动）；`(value: null)` ⇒ 键出现且为
    // null（清空，回落族默认）；`(value: 'x')` ⇒ 替换成那一枚。
    // 与大脑面 `Option<Option<String>>` 逐字同形。
    ({String? value})? ttsVoice,
  }) async {
    // ⚠️⚠️ **线形 = 平铺两格**（2026-11-20 真撞）—— 大脑面那份的载荷是
    // `{defaults: {...}, lobe_defaults: {...}}`（各是**一张表**，不再包一层）
    // ⇒ ⇒ 写成嵌套两层 ⇒ ⇒ serde **静默丢字段** ⇒ ⇒ 「写进去了、界面说
    // 改好了、其实存的是空的」（失败长得像成功）。
    //
    // ⚠️ **三态** —— `lobeDefaults` 为 null ⇒ **键不带**（缺席＝不动）；
    // 显式空表 ⇒ 键**出现**（＝清空）⇒ ⇒ 两者必须**长得不一样**。
    return await _put('/model/defaults', {
      'defaults': defaults,
      if (lobeDefaults != null)
        'lobe_defaults': {
          for (final e in lobeDefaults.entries)
            e.key: Map<String, String>.from(e.value),
        },
      if (ttsVoice != null) 'tts_voice': ttsVoice.value,
    });
  }

  /// 写**分档默认模型**（写门 ⇒ `_headers()` 两把钥匙都带）。
  ///
  /// ⚠️ **`defaults` 整份替换** —— 下发的是全量 ⇒ ⇒ 两端不会各留一半。
  ///
  /// ⚠️ **`lobeDefaults` 是可加段**（2026-11-13）：`null`（不传）⇒ 大脑
  /// **不动**已有的逐叶区表（只改全局的调用方不该顺手抹掉叶区选择）；
  /// 传了（含空表）⇒ 整份替换那张表 —— 空表 = 清空 ⇒ 全部叶区回到跟随
  /// 全局。
  Future<Map<String, dynamic>> setCapabilityDefaults(
    Map<String, String> defaults, {
    Map<String, Map<String, String>>? lobeDefaults,
  }) async {
    // ⚠️ **脑面那条 PUT 路由下线了**（2026-11-20）—— 默认模型那份
    // **迁到大脑面**（用户裁决）⇒ ⇒ 这里**转发到大脑面** ⇒ ⇒ 大脑那份
    // 存储由大脑面下发（继承），大脑自己不再存。
    await setBrainModelDefaults(defaults, lobeDefaults: lobeDefaults);
    return await getCapabilityDefaults();
  }

  Future<Map<String, dynamic>> generateAgentDescription(
    String systemPrompt,
  ) async {
    return await _adminPost(
      '/api/encephalon/admin/agents/generate-description',
      {'system_prompt': systemPrompt},
    );
  }

  void dispose() => _http.close();

  // ============ Task APIs（大脑 temporal lobe）============

  /// 列出大脑任务（temporal lobe 的 `TaskStore`）。
  ///
  /// ⚠️ **读门不是「敞着」** —— 这条路由的门型是 **read**（`door_policy.txt` 里
  /// `/api/encephalon/tasks GET read`）⇒ ⇒ **读门认 shadow key ∪ admin token**
  /// ⇒ ⇒ 大脑**配了影子锁**时，没钥匙就是 **401**。
  /// ⚠️ **旧注释在这两件事上都是错的**（2026-11-09 实测订正）：
  /// ① 「读是开放的」—— 实测：**不带任何凭据 ⇒ 401**；带**错的**影子锁 ⇒ 401；
  ///    带 admin token ⇒ **200**（真的大脑进程实测，不是读源码推断）。
  /// ② 「任务存在大脑进程内存里 —— 进程重启就没了」—— 实测：**落盘层编进来了**
  ///    （`encephalon` 的 `mobile` feature 转发 `encephalon/flow` ⇒ `serde_json`
  ///    ⇒ `task_store` 的 `persist` 那段 `#[cfg]` 编译在）⇒ ⇒ 宿主又把
  ///    `ENCEPHALON_PROVIDERS_FILE` 指到 App 私有目录 ⇒ ⇒ 任务库落在
  ///    **同目录的 `tasks.json`** ⇒ ⇒ **大脑重启后任务仍在**（桌面端真跑级实测：
  ///    杀进程 → 重启 → 那条任务还在）。
  ///    ⚠️ 手机上的**真机读数**待跑（见父仓台账 U+3443 条）⇒ ⇒ 这一句目前是
  ///    「按编译期事实与宿主接线推的」，**不是**真机实测。
  Future<List<EncephalonTask>> listTasks() async {
    final decoded = await _getJson('/api/encephalon/tasks');
    if (decoded is! List) return const <EncephalonTask>[];
    return decoded
        .whereType<Map<String, dynamic>>()
        .map(EncephalonTask.fromJson)
        .toList();
  }

  /// 新建一条任务。
  ///
  /// [priority] 传小写（`low` / `medium` / `high` / `urgent`）—— 服务端
  /// `parse_priority` 自己认大小写，写成 `High` 也行，但小写更直观。
  /// [dueTime] 是自由文本（`parse_due_time` 认 ISO8601 与「明天下午3点」
  /// 这类中文相对时间），服务端解析失败会回 400。
  Future<EncephalonTask> createTask({
    required String title,
    String? description,
    String? dueTime,
    String? priority,
    List<String>? tags,
    /// 提醒提前量（**相对截止时间**）—— 线上是 `reminder.remind_before`，
    /// 记法 `<N>min`（例 `15min`）／`<N>h`（例 `2h`）。
    ///
    /// ⚠️ **缺省 15 分钟**（`kTaskRemindBeforeDefault`）⇒ ⇒ 与大脑的缺省、
    /// 前额叶提醒池的缺省**同款**。
    String? remindBefore,
  }) async {
    final body = <String, dynamic>{'title': title};
    if (description != null && description.isNotEmpty) {
      body['description'] = description;
    }
    if (dueTime != null && dueTime.isNotEmpty) body['due_time'] = dueTime;
    if (priority != null && priority.isNotEmpty) body['priority'] = priority;
    if (tags != null && tags.isNotEmpty) body['tags'] = tags;
    // ⚠️ **提醒（线上形状是蛇形）** ⇒ ⇒ 键名写错 ⇒ ⇒ serde **静默丢掉**
    // ⇒ ⇒ 建出来的任务**没有提醒配置** ⇒ ⇒ 永远进不了提醒窗口
    // ⇒ ⇒ **失败长得像成功**（服务端 200、任务建成了、提醒那一格是空的）。
    body['reminder'] = {
      'remind_before': remindBefore ?? kTaskRemindBeforeDefault,
      'repeat': 'once',
    };
    final json = await _adminPost('/api/encephalon/tasks', body);
    return EncephalonTask.fromJson(json);
  }

  /// 改任务状态。
  ///
  /// [status] 必须是 serde 的变体名（`Pending` / `InProgress` /
  /// `Completed` / `Cancelled` / `Overdue`）—— 发小写会被 serde 拒掉。
  Future<EncephalonTask> updateTaskStatus(
    String taskId,
    String status,
  ) async {
    final json = await _adminPost(
      '/api/encephalon/tasks/${Uri.encodeComponent(taskId)}/status',
      {'status': status},
    );
    return EncephalonTask.fromJson(json);
  }

  /// 确认（或取消确认）一条任务。
  ///
  /// **只有 `Pending` 的任务能确认** —— 服务端在别的状态上会回 400
  /// （`only Pending tasks are confirmable`）。确认时可以顺带改
  /// 标题 / 截止时间 / 优先级（`modifications`），这是大脑**唯一**能改
  /// 这些字段的入口。
  Future<EncephalonTask> confirmTask(
    String taskId, {
    required bool confirmed,
    String? title,
    String? dueTime,
    String? priority,
  }) async {
    final modifications = <String, dynamic>{};
    if (title != null && title.isNotEmpty) modifications['title'] = title;
    if (dueTime != null && dueTime.isNotEmpty) modifications['due_time'] = dueTime;
    if (priority != null && priority.isNotEmpty) {
      modifications['priority'] = priority;
    }
    final body = <String, dynamic>{
      'task_id': taskId,
      'confirmed': confirmed,
      if (modifications.isNotEmpty) 'modifications': modifications,
    };
    final json = await _adminPost(
      '/api/encephalon/tasks/${Uri.encodeComponent(taskId)}/confirm',
      body,
    );
    return EncephalonTask.fromJson(json);
  }

  /// **改任务** —— 脑面 `POST /api/encephalon/tasks/{id}/update`。
  ///
  /// ⚠️ **为什么需要它**（2026-11-09）：任务板以前**只能改状态**
  /// ⇒ ⇒ 「对话里能改标题、界面上改不了」⇒ ⇒ 两张面不齐
  /// ⇒ ⇒ 用户得先回对话才能改标题。
  ///
  /// ⚠️ **只改给了的字段**（没给的字段服务端不动）⇒ ⇒ 传 `null` = 不改。
  /// ⚠️ [status] 收**大小写不敏感**的词表（`in_progress` / `InProgress` 都行）
  /// ⇒ ⇒ 与对话面**同一把尺**（服务端同一个解析器）。
  /// ⚠️ 认不得的值服务端**明确报错**（400）⇒ ⇒ 不会静默回落成 Medium。
  Future<EncephalonTask> updateTask(
    String taskId, {
    String? title,
    String? status,
    String? priority,
    String? dueTime,
  }) async {
    final body = <String, dynamic>{};
    if (title != null && title.isNotEmpty) body['title'] = title;
    if (status != null && status.isNotEmpty) body['status'] = status;
    if (priority != null && priority.isNotEmpty) body['priority'] = priority;
    if (dueTime != null && dueTime.isNotEmpty) body['due_time'] = dueTime;
    final json = await _adminPost(
      '/api/encephalon/tasks/${Uri.encodeComponent(taskId)}/update',
      body,
    );
    return EncephalonTask.fromJson(json);
  }

  /// 删掉一条任务。
  Future<void> deleteTask(String taskId) => _adminDelete(
    '/api/encephalon/tasks/${Uri.encodeComponent(taskId)}',
  );

  // ⚠️ **WebRTC 信令 URL 这个方法删掉了**（2026-11-23）——
  //
  // ⚠️⚠️ **原来那句注释是错的**：它写着「大脑还没暴露这条端点（spec §4 未实现）」
  // ⇒ ⇒ 而大脑**确实有**：`/api/webrtc/{modality}/sessions/{id}/ws`
  // （`encephalon/src/api/webrtc_route.rs`）⇒ ⇒ **ESP32 固件今天就在用它**
  // ⇒ ⇒ ⇒ 「读不到」与「真的没有」必须分说：那条端点**存在**，只是**客户端不需要**。
  //
  // ⇒ ⇒ 客户端的语音现在是 **HTTP 闭环**（录一段 → voice/transcribe → AG-UI）
  // ⇒ ⇒ 这一段 WebRTC **零消费方** ⇒ ⇒ ⇒ 连同那句**错的注释**一起删。

  // ============ 云供应商（**大脑是唯一提供方**）============

  /// 读**大脑自己**的供应商清单（脑面 `GET /models/providers`）。
  ///
  /// ⚠️ **大脑是唯一提供方**（2026-11-02 的架构决定）：桌面端与手机端读
  /// **同一张表** ⇒ ⇒ 两端看到的、配置的、**推理用的**全是同一份数据。
  ///
  /// ⚠️ 旧路径 `/api/providers` 是**前额叶方言**，大脑**不提供** ⇒ 404 ⇒
  /// ⇒ 界面把它画成「还没有供应商」⇒ ⇒ **失败长得像成功**。
  Future<List<RegisteredProvider>> listProviders() async {
    final data = await _getJson('/models/providers');
    if (data is! List) {
      throw EncephalonException(
        'GET /models/providers → 形状不对：${data.runtimeType}',
      );
    }
    return data
        .cast<Map<String, dynamic>>()
        .map(RegisteredProvider.fromJson)
        .toList();
  }

  /// 读**预设目录**（脑面 `GET /models/providers/presets`）。
  ///
  /// ⚠️ 权威在 `synapse::providers::catalog` ⇒ ⇒ 手机**不必硬编码**一份
  /// 供应商清单（硬编码那份**已经漂了**：`qwen` 的地址与目录不同、少了 8 个）。
  Future<List<ProviderPreset>> listProviderPresets() async {
    final data = await _getJson('/models/providers/presets');
    if (data is! List) {
      throw EncephalonException(
        'GET /models/providers/presets → 形状不对：${data.runtimeType}',
      );
    }
    return data
        .cast<Map<String, dynamic>>()
        .map(ProviderPreset.fromJson)
        .toList();
  }

  /// 加一个供应商。
  ///
  /// ⚠️ 给了 [presetId] 就**只需要 API key**（base URL + API 标准由大脑的
  /// 目录给）⇒ ⇒ 这正是桌面端那套交互 ⇒ ⇒ 两端现在**打同一个接口**。
  ///
  /// ⚠️⚠️ **[providerType] 不能省**（2026-11-04 补齐）—— 大脑对「没给标准」
  /// 的兜底是 OpenAi（encephalon/src/api/providers.rs 的 add_provider）
  /// ⇒ ⇒ 手机上加的自定义供应商**一律**是 openai 标准 ⇒ ⇒ 加一个 Claude
  /// 协议的端点 ⇒ ⇒ 大脑按 OpenAI 格式发 ⇒ ⇒ 400/401 ⇒ ⇒ 而读回来的
  /// api_standard 也是 openai ⇒ ⇒ **界面看不出异常** ⇒ ⇒ 失败长得像成功。
  /// ⇒ ⇒ 桌面端 provider_add_custom 一直带这个字段 ⇒ ⇒ 两端对齐。
  Future<RegisteredProvider> addProvider({
    String? presetId,
    String? name,
    String? baseUrl,
    String? providerType,
    String? apiKey,
  }) async {
    final body = <String, dynamic>{};
    if (presetId != null) body['preset_id'] = presetId;
    if (name != null) body['name'] = name;
    if (baseUrl != null) body['api_base'] = baseUrl;
    if (providerType != null) body['provider_type'] = providerType;
    if (apiKey != null) body['api_key'] = apiKey;
    return RegisteredProvider.fromJson(await _post('/models/providers', body));
  }

  /// 改一个供应商（启停 / 选模型 / 换 key / 改定义）。
  ///
  /// ⚠️ [providerType] 与 addProvider 同理 —— 少了它 ⇒ ⇒ 大脑那条
  /// provider_type 不会被改 ⇒ ⇒ 「界面说一个标准、盘上是另一个」⇒ ⇒
  /// 改不动的那种不一致。
  Future<RegisteredProvider> updateProvider(
    String id, {
    bool? enabled,
    String? selectedModel,
    String? apiKey,
    String? name,
    String? baseUrl,
    String? providerType,
  }) async {
    final body = <String, dynamic>{};
    if (enabled != null) body['enabled'] = enabled;
    if (selectedModel != null) body['selected_model'] = selectedModel;
    if (apiKey != null) body['api_key'] = apiKey;
    if (name != null) body['name'] = name;
    if (baseUrl != null) body['api_base'] = baseUrl;
    if (providerType != null) body['provider_type'] = providerType;
    return RegisteredProvider.fromJson(
      await _put('/models/providers/${Uri.encodeComponent(id)}', body),
    );
  }

  /// 删一个供应商。
  Future<void> deleteProvider(String id) async {
    final r = await _send(
      'DELETE',
      await _u('/models/providers/${Uri.encodeComponent(id)}'),
      headers: _headers(),
      idempotent: true,
    );
    if (r.statusCode != 204 && r.statusCode != 200) {
      throw EncephalonException(
        'DELETE /models/providers/$id → ${r.statusCode}: ${r.body}',
        status: r.statusCode,
        body: r.body,
      );
    }
  }

  /// 「测试并获取模型」—— **无状态**预览（大脑面 POST /models/providers/preview）。
  ///
  /// ⚠️ 与桌面端 provider_preview_fetch **同一个端点** ⇒ ⇒ 两端「添加前
  /// 看看这个供应商有哪些模型」是同一件事 ⇒ ⇒ 不可能漂。
  ///
  /// ⚠️ **无状态** ⇒ 不落盘、不进列表 ⇒ ⇒ 预览失败不会把供应商搞坏。
  Future<List<RegisteredModel>> previewProviderModels({
    String? presetId,
    String? baseUrl,
    String? apiStandard,
    String? apiKey,
  }) async {
    final body = <String, dynamic>{};
    if (presetId != null) body['preset_id'] = presetId;
    if (baseUrl != null) body['api_base'] = baseUrl;
    if (apiStandard != null) body['api_standard'] = apiStandard;
    if (apiKey != null) body['api_key'] = apiKey;
    // ⚠️ **无状态预览 ⇒ ⇒ 幂等** ⇒ ⇒ 断了可以重发。
    final data = await _post(
      '/models/providers/preview',
      body,
      idempotent: true,
    ).timeout(
      providerModelsTimeout,
      onTimeout: () => throw EncephalonException(
        'POST /models/providers/preview'
        ' → timed out after ${providerModelsTimeout.inSeconds}s',
      ),
    );
    return _modelsFrom(data);
  }

  /// 拉模型列表并**落盘**（大脑面 POST /models/providers/{id}/fetch-models）。
  ///
  /// ⚠️ 与桌面端 provider_refresh **同一个端点** ⇒ ⇒ 模型列表的**真相只有一份**
  /// ⇒ ⇒ 手机上刷新了，桌面端也看得到（反之亦然）。
  Future<List<RegisteredModel>> fetchProviderModels(String id) async {
    // ⚠️ **幂等 ⇒ ⇒ 断了可以重发** —— 这一发只是「重新拉一次上游清单」
    // ⇒ ⇒ 重发不会多建什么、不会发两遍消息 ⇒ ⇒ 断了重试是安全的。
    final data = await _post(
      '/models/providers/${Uri.encodeComponent(id)}/fetch-models',
      const <String, dynamic>{},
      idempotent: true,
    ).timeout(
      providerModelsTimeout,
      onTimeout: () => throw EncephalonException(
        'POST /models/providers/${Uri.encodeComponent(id)}/fetch-models'
        ' → timed out after ${providerModelsTimeout.inSeconds}s',
      ),
    );
    return _modelsFrom(data);
  }

  // =========================================================================
  // neuron 目录面（挂载在脑面上的 `/v1/models` —— 与 OpenAI 推理面同一挂载）
  // =========================================================================

  /// neuron 目录**全量**（含「目录里有、还没下载」的条目）。
  ///
  /// ⚠️ 与 `/models/providers` 里内置条目的读视图是**两份形状**：这边带
  /// `engine`／`default_repo`（发起下载要用的两样）⇒ ⇒ 那边没有 ⇒ ⇒
  /// 「下载弹窗」的数据源是**这一份**，不是内置条目那份。
  Future<List<NeuronCatalogEntry>> neuronCatalog() async {
    final decoded = await neuronCatalogJson();
    final map = decoded as Map<String, dynamic>;
    final raw = (map['data'] as List?) ?? const [];
    return raw
        .cast<Map<String, dynamic>>()
        .map(NeuronCatalogEntry.fromJson)
        .toList();
  }

  /// neuron 目录面（**可覆写** —— 测试的假 client 靠它）。
  ///
  /// ⚠️ 同 [neuronPreviewModelsJson] —— `_getJson` 私有 ⇒ ⇒ 假 client
  /// 覆写不了 ⇒ ⇒ 本地候选那一读法在 widget 测试里会真发 HTTP ⇒ ⇒
  /// 钩子**必须是公开名**（Dart 私有性是库级的）。
  Future<dynamic> neuronCatalogJson() => _getJson('/v1/models');

  /// neuron **已注册**的引擎清单（脑面
  /// `GET /api/encephalon/neuron/preview/models`）。
  ///
  /// ⚠️ **这一面与 `/v1/models` 是两件事** —— 那边是**目录**（含还没下载
  /// 的），这边是**注册表里此刻真的在的引擎**（llm / tts / asr / …）⇒ ⇒
  /// 「盘上有」≠「注册成功」（内存装不下会被拒）⇒ ⇒ 选本地模型时以
  /// **这一面**为准（注册成功 ＝ 真能跑起来）。
  ///
  /// ⚠️ **只取 `llm` 那一档** —— 对话上游就它（asr / tts / 那些不是
  /// 对话模型）。
  Future<List<NeuronRegisteredModel>> neuronRegisteredLlmModels() async {
    final decoded = await neuronPreviewModelsJson();
    final map = decoded as Map<String, dynamic>;
    final raw = (map['models'] as List?) ?? const [];
    return raw
        .cast<Map<String, dynamic>>()
        .map(NeuronRegisteredModel.fromJson)
        .where((m) => m.capability == 'llm')
        .toList();
  }

  /// 大脑的「已注册模型」面（**可覆写** —— 测试的假 client 靠它）。
  ///
  /// ⚠️ **为什么单独留一个可覆写的口子** —— `_getJson` 是**私有**的 ⇒ ⇒
  /// 测试里的假 client 覆写不了 ⇒ ⇒ 本地候选那一读法在 widget 测试里
  /// 会**真发 HTTP**（打到 127.0.0.1:1 ⇒ 失败）⇒ ⇒ 界面读不到本地
  /// 候选 ⇒ ⇒ 判据测不到本地那一格。
  ///
  /// ⚠️ **必须是公开名** —— Dart 的私有性是**库级**的 ⇒ ⇒ 命名成
  /// `_xxx` 时，测试文件里那个同名方法**不是覆写**（是另一个方法）⇒ ⇒
  /// `@override` 直接编译错（override_on_non_overriding_member）。
  Future<dynamic> neuronPreviewModelsJson() =>
      _getJson('/api/encephalon/neuron/preview/models');

  /// 发起下载（neuron `POST /v1/models/pull`）—— 成功码是 **202**。
  ///
  /// ⚠️ 这条端点是**异步任务**（202 Accepted ＋ job_id）⇒ ⇒ `_post`
  /// （只认 200/201）会把「已受理」当失败抛 ⇒ ⇒ 单独写。
  ///
  /// ⚠️ **[source] ＝ 点名一个源**（`modelscope` / `hf-mirror` /
  /// `huggingface`）—— 空 ⇒ ⇒ 让 **neuron 按优先级回退**（客户端**不许
  /// 自己排源、不许自己试哪个通** ⇒ ⇒ 那是 neuron 的事）。
  Future<String> neuronPull({
    required String reference,
    required String engine,
    required String id,
    String? source,
  }) async {
    final r = await _send(
      'POST',
      await _u('/v1/models/pull'),
      headers: _headers(jsonBody: true),
      body: jsonEncode(<String, dynamic>{
        'reference': reference,
        'engine': engine,
        'id': id,
        // ⚠️ **不给 source ⇒ ⇒ 服务端按优先级回退**（客户端不许自己回退）。
        if (source != null && source.isNotEmpty) 'source': source,
      }),
    );
    if (r.statusCode != 200 && r.statusCode != 202) {
      throw EncephalonException(
        'POST /v1/models/pull → ${r.statusCode}: ${r.body}',
        status: r.statusCode,
        body: r.body,
      );
    }
    final body = jsonDecode(r.body) as Map<String, dynamic>;
    return body['job_id'] as String;
  }

  /// 下载任务列表（进度轮询用）。
  Future<List<NeuronPullJob>> neuronPullJobs() async {
    final map = await _get('/v1/models/pull');
    final raw = (map['data'] as List?) ?? const [];
    return raw
        .cast<Map<String, dynamic>>()
        .map(NeuronPullJob.fromJson)
        .toList();
  }

  /// 取消一个下载任务（neuron `DELETE /v1/models/pull/{job_id}`）。
  Future<void> neuronPullCancel(String jobId) async {
    final r = await _send(
      'DELETE',
      await _u('/v1/models/pull/${Uri.encodeComponent(jobId)}'),
      headers: _headers(),
      idempotent: true,
    );
    if (r.statusCode != 200 && r.statusCode != 204) {
      throw EncephalonException(
        'DELETE /v1/models/pull/$jobId → ${r.statusCode}: ${r.body}',
        status: r.statusCode,
        body: r.body,
      );
    }
  }

  /// **支持面**（neuron `GET /v1/models/supported`）—— 引擎当前真能跑的
  /// 模型（含「支持但没有一键下载的办法」与「明确不支持」那两族）。
  ///
  /// ⚠️ **这一面比 `/v1/models` 多两类行** ⇒ ⇒ 客户端**不许**自己造清单
  /// ⇒ ⇒ 「这个模型下不了」用户能看见**原因**。
  Future<List<NeuronSupportedEntry>> neuronSupported() async {
    final map = await _get('/v1/models/supported');
    final raw = (map['data'] as List?) ?? const [];
    return raw
        .cast<Map<String, dynamic>>()
        .map(NeuronSupportedEntry.fromJson)
        .toList();
  }

  /// **类型/分类面**（neuron `GET /v1/models/categories`）—— 「模型类型」
  /// 与「为什么下不了」的**唯一来源**。
  ///
  /// ⚠️ **档位只从这一面来** —— 客户端**不许**再从 `capabilities`／`engine`
  /// 两个字面自己派生 ⇒ ⇒ 那样会把支持面里 `engine_impl = "cloud"` 的那几行
  /// （「仅云端 API、没有开放权重」）派生成一档「Cloud」⇒ ⇒ 那一档是空的。
  ///
  /// ⚠️ **形状不认识 ⇒ null**（不是空面）—— 「读不到」与「没有类型」是两件
  /// 不同的事 ⇒ ⇒ 界面要能说「读不到」。
  ///
  /// ⚠️ **名字是 `neuronCategories`**（不是 `neuronModelCategories`）——
  /// 施工单 M1 定的名字 ⇒ ⇒ 两端同一名字 ⇒ ⇒ 读起来是同一件事。
  Future<NeuronCategoryFace?> neuronCategories() async {
    final map = await _get('/v1/models/categories');
    return parseNeuronCategoriesFace(map);
  }

  /// **可得面**（neuron `GET /v1/models/available`）—— 此刻真能下载或已经
  /// 就绪的条目（`state: downloaded | downloadable`）。
  ///
  /// ⚠️ **每条带 `download.sources` ＋ `download.space_check`** ⇒ ⇒
  /// 客户端**不用自己查源、不用自己判卷**（那两格都是 neuron 的事）。
  Future<List<NeuronAvailableEntry>> neuronAvailable() async {
    final map = await _get('/v1/models/available');
    final raw = (map['data'] as List?) ?? const [];
    return raw
        .cast<Map<String, dynamic>>()
        .map(NeuronAvailableEntry.fromJson)
        .toList();
  }

  /// **源清单面**（neuron `GET /v1/models/sources`）—— 某一枚模型的候选
  /// 源，**按优先级排**（＝服务端回退的次序）＋ 各自的 sha256。
  ///
  /// ⚠️ **这一面要触网**（摘要住在源那边）⇒ ⇒ 慢一点是正常的。
  Future<List<NeuronModelSource>> neuronModelSources(
    String modelId, {
    String? engine,
  }) async {
    final q = <String, String>{'model_id': modelId};
    if (engine != null && engine.isNotEmpty) q['engine'] = engine;
    // ⚠️ `_u()` 吃的是**路径串**（它自己拼 base）⇒ ⇒ 这里给相对路径。
    final path = Uri(
      path: '/v1/models/sources',
      queryParameters: q,
    ).toString();
    final r = await _send(
      'GET',
      await _u(path),
      headers: _headers(),
      idempotent: true,
      refreshUri: () => _u(path),
    );
    if (r.statusCode != 200) {
      throw EncephalonException(
        'GET /v1/models/sources → ${r.statusCode}: ${r.body}',
        status: r.statusCode,
        body: r.body,
      );
    }
    final map = jsonDecode(r.body) as Map<String, dynamic>;
    final raw = (map['data'] as List?) ?? const [];
    return raw
        .cast<Map<String, dynamic>>()
        .map(NeuronModelSource.fromJson)
        .toList();
  }

  /// **删除契约面**（neuron `GET /v1/models/removal`）—— 删除怎么做、回执
  /// 长什么样、哪些参数会被拒 ⇒ ⇒ 客户端照着这一份实现，不自己猜。
  Future<Map<String, dynamic>> neuronRemovalContract() async =>
      _get('/v1/models/removal');

  /// **删除一枚已下载的本地模型**（neuron `POST /v1/models/delete`）——
  /// **neuron 执行删除**（客户端**不许**自己删盘上的文件）。
  ///
  /// ⚠️ **`id` 是去掉 engine 前缀的那截**（与 [neuronPull] 同一口径）。
  /// ⚠️ **回执三态** —— `deleted`（删掉了）／`not_installed`（本来就没装
  /// ＝ **幂等成功**）／`partial`（删了一部分 ＝ 服务端回 **500**）。
  /// ⚠️ **`partial` 那一条不许当成「删除失败」** ⇒ ⇒ 500 的回执体里有
  /// `outcome` ⇒ ⇒ 把它捞出来交回去（界面按 `partial` 说「只删了一部分」）。
  Future<NeuronRemovalReport> neuronDeleteModel({
    required String engine,
    required String id,
  }) async {
    final r = await _send(
      'POST',
      await _u('/v1/models/delete'),
      headers: _headers(jsonBody: true),
      body: jsonEncode(<String, dynamic>{
        'id': id,
        'engine': engine,
      }),
      idempotent: true,
      refreshUri: () => _u('/v1/models/delete'),
    );
    if (r.statusCode == 500) {
      // ⚠️ `partial`：回执体里有 `outcome` ⇒ ⇒ 捞出来交回去。
      try {
        final parsed =
            jsonDecode(r.body) as Map<String, dynamic>;
        final report = NeuronRemovalReport.fromJson(parsed);
        if (report.outcome.isNotEmpty) return report;
      } catch (_) {
        /* 不是 JSON ⇒ 照旧当失败抛 */
      }
    }
    if (r.statusCode != 200 && r.statusCode != 204) {
      throw EncephalonException(
        'POST /v1/models/delete → ${r.statusCode}: ${r.body}',
        status: r.statusCode,
        body: r.body,
      );
    }
    if (r.statusCode == 204) {
      return const NeuronRemovalReport(outcome: 'deleted', deleted: true);
    }
    return NeuronRemovalReport.fromJson(
      jsonDecode(r.body) as Map<String, dynamic>,
    );
  }

  /// **注册一枚能力模型**（大脑的注册面
  /// `POST /api/encephalon/neuron/admin/model`）—— **写门** ⇒ ⇒ 带
  /// admin 钥匙（`_headers` 已经带上了）。
  ///
  /// ⚠️ **字段名是 camelCase**（大脑的 `ModelRegistration` 是
  /// `#[serde(rename_all = "camelCase")]`）⇒ ⇒ snake_case 会被 serde
  /// 挡在 **400「missing field modelId」** ⇒ ⇒ **那一格会探不成**
  /// （尺子没对着被测物）。
  ///
  /// ⚠️ **引擎名不许猜**：目录条目自带 `engine_impl`（大脑自报的真
  /// AsrImpl 名）⇒ ⇒ 真机读数：`candle`／`whisper` ⇒ ⇒ **200**；
  /// `sherpa`／`tract` 那一族在这个 build 里没编进去 ⇒ ⇒ 大脑回
  /// **500「Invalid ASR engine: unknown AsrImpl: X」** ⇒ ⇒ **失败要
  /// 带出去**（不许换个引擎名糊过去）。
  Future<void> neuronRegisterModel({
    required String capability,
    required String modelId,
    required String engine,
    String? pathOrRepo,
  }) async {
    final r = await _send(
      'POST',
      await _u('/api/encephalon/neuron/admin/model'),
      headers: _headers(jsonBody: true),
      body: jsonEncode(<String, dynamic>{
        'capability': capability,
        'modelId': modelId,
        'engine': engine,
        if (pathOrRepo != null && pathOrRepo.isNotEmpty)
          'pathOrRepo': pathOrRepo,
      }),
    );
    if (r.statusCode != 200 && r.statusCode != 201) {
      throw EncephalonException(
        'POST /api/encephalon/neuron/admin/model → ${r.statusCode}: ${r.body}',
        status: r.statusCode,
        body: r.body,
      );
    }
  }

  /// **推理测试**（大脑面 POST /api/encephalon/neuron/preview/test）。
  ///
  /// 对一枚**已下载的本地模型**发一次最小真推理（权重加载 ＋ 一次前向）
  /// ⇒ 「下载完了能不能真的跑起来」在**选中之前**就有答案（2026-12-04
  /// 用户逐字：「增加一个推理测试的功能」）。
  ///
  /// ⚠️ **结果体永远是 200**（`ok:false` ＋ `error`＝neuron 原话）——测试
  /// 完成了与模型失败了是两件事；失败原话**照贴**（404
  /// `no_engine_for_model` ／ 500 `load failed: …` 不许包成笼统失败）。
  ///
  /// ⚠️ **门是 admin**（真的加载权重是重操作）⇒ `_headers()` 本来就两把
  /// 都带。llm/asr 经懒注册顺手注册 ⇒ `registered=true` 时前端提示
  /// 「已顺带注册」。
  Future<NeuronModelTestOutcome> neuronTestModel({
    required String capability,
    required String modelId,
  }) async {
    final r = await _send(
      'POST',
      await _u('/api/encephalon/neuron/preview/test'),
      headers: _headers(jsonBody: true),
      body: jsonEncode(<String, dynamic>{
        'capability': capability,
        'modelId': modelId,
      }),
    );
    final body = r.body;
    if (r.statusCode != 200) {
      throw EncephalonException(
        'POST /api/encephalon/neuron/preview/test → ${r.statusCode}: $body',
        status: r.statusCode,
        body: body,
      );
    }
    return NeuronModelTestOutcome.fromJson(
      jsonDecode(body) as Map<String, dynamic>,
    );
  }

  // =========================================================================
  // 图片生成面（`image_gen` 档的门面 —— admin 门）
  // =========================================================================

  /// **图片生成**（大脑面 POST /api/encephalon/images/generations）。
  ///
  /// ⚠️ **门面会自己分流**：`model` 落在云供应商模型表 ⇒ 大脑代理
  /// （key 不出大脑）；否则 ⇒ 内嵌 neuron 的 imagegen 注册表。
  /// `model` 不给就用 `image_gen` 分档默认。
  ///
  /// ⚠️ **门是 admin** ⇒ `_headers()` 本来就**两把都带**（影子锁 ∪ admin
  /// token）⇒ 与 TTS 那一格同一档。
  ///
  /// ⚠️ body 形状与桌面端 `GenerateImageRequest` 同一份
  /// （prompt 必填；size = "WxH" 16 的倍数；n 1..=4）⇒ 两端一种请求形状。
  Future<Map<String, dynamic>> generateImage(Map<String, dynamic> body) async {
    return _post('/api/encephalon/images/generations', body);
  }

  // =========================================================================
  // 视频生成面（`video_gen` 档的门面 —— admin 门）
  // =========================================================================

  /// **视频生成**（大脑面 POST /api/encephalon/videos/generations）。
  ///
  /// ⚠️ 官方那套是**两步**（创建 ⇒ 查询）⇒ ⇒ 这里也做两步 ⇒ ⇒ 大脑**不落
  /// 状态**（零新增存储）⇒ ⇒ 查询时拿 task_id 去问供应商。
  ///
  /// ⚠️ body 形状与桌面端 `GenerateVideoRequest` 同一份（prompt 必填；
  /// model 不给就用 `video_gen` 分档默认）。
  Future<Map<String, dynamic>> generateVideo(Map<String, dynamic> body) async {
    return _post('/api/encephalon/videos/generations', body);
  }

  /// **查回一个视频任务**（第二步）。
  ///
  /// ⚠️ **model 是必带的** —— 大脑不落状态 ⇒ ⇒ 要靠它找回「哪个供应商」
  /// ⇒ ⇒ 少了它大脑会**响亮报错**（它不会瞎问一家）。
  Future<Map<String, dynamic>> queryVideo(String taskId, String model) async {
    return _get(
        '/api/encephalon/videos/generations/${Uri.encodeComponent(taskId)}?model=${Uri.encodeComponent(model)}');
  }

  // =========================================================================
  // 视觉快照面（`/api/encephalon/visual-qa/snapshot` —— admin 门）
  // =========================================================================

  /// **推一帧摄像头快照**（latest-wins ⇒ ⇒ 大脑那一槽只留**最新**那一帧）。
  ///
  /// ⚠️ **门型 admin** ⇒ ⇒ 这条带 `X-Admin-Token`（`_headers` 里自动加
  /// ⇒ ⇒ 没配 token ⇒ ⇒ 401 ⇒ ⇒ **真因要说出来**（`_post` 会抛
  /// `EncephalonException` ⇒ ⇒ 那一层负责把它画给用户）。
  ///
  /// ⚠️ **body 形状**（大脑 `src/api/visual_snapshot.rs` 的 `VisualSnapshotFrame`）：
  /// `camera_id` / `format` / `data_b64` / `captured_at`（后两个可省）⇒ ⇒
  /// 字段名**逐字照**大脑那份（那是线上契约）。
  Future<Map<String, dynamic>> pushVisualSnapshot(
    Map<String, dynamic> body,
  ) async {
    return _post('/api/encephalon/visual-qa/snapshot', body);
  }

  // =========================================================================
  // 视觉任务面（`/api/encephalon/visual-tasks` ＋ admin 面按 task id 推帧）
  // =========================================================================

  /// **列出大脑那边的视觉监控任务**（`GET /api/encephalon/visual-tasks`）。
  ///
  /// ⚠️ **这一面是读面**（大脑 `src/api/visual_task_admin.rs` 的
  /// `list_visual_tasks_handler` ⇒ ⇒ 免 admin 的那一张）⇒ ⇒ `_get` 递的
  /// 两把钥匙哪一把都够。
  ///
  /// ⚠️ **响应形状逐字**（大脑 `VisualTaskListResponse`）⇒ ⇒
  /// `count` ＋ `tasks[]` ⇒ ⇒ 这里只把 `tasks` 那一条**原样**交出去
  /// ⇒ ⇒ 解析在手机那一侧的投影里做（**一处**规矩）。
  Future<List<Map<String, dynamic>>> listVisualTasks() async {
    final Map<String, dynamic> json =
        await _get('/api/encephalon/visual-tasks');
    final Object? tasks = json['tasks'];
    if (tasks is! List) return <Map<String, dynamic>>[];
    return tasks.whereType<Map<String, dynamic>>().toList();
  }

  /// **按 task id 推一帧**（`POST /api/encephalon/admin/visual-tasks/{id}/frames`）。
  ///
  /// ⚠️ **门型 admin** ⇒ ⇒ 没配 token ⇒ ⇒ 401 ⇒ ⇒ `_post` 会抛
  /// `EncephalonException` ⇒ ⇒ **真因说出来**（不许静默）。
  ///
  /// ⚠️ **body 形状逐字照** `visual-qa/snapshot` 那个面（大脑那边吃的是
  /// `VisualSnapshotFrame`：`camera_id` / `format` / `data_b64` / `captured_at`）。
  ///
  /// ⚠️ **投递地址不泄漏成契约** —— 客户端只递 **task id** ⇒ ⇒ 服务端自己
  /// 从 `task.frame_source_url` 反解（`local_delivery_id`）⇒ ⇒ 那个
  /// `local://<uuid>` **不许**出现在客户端代码里。
  Future<Map<String, dynamic>> pushVisualTaskFrame(
    String taskId,
    Map<String, dynamic> body,
  ) async {
    return _post(
      '/api/encephalon/admin/visual-tasks/'
      '${Uri.encodeComponent(taskId)}/frames',
      body,
    );
  }

  // =========================================================================
  // 配置中心（`/api/encephalon/config/*`）—— 记忆存储的落点写在这里
  // =========================================================================

  /// 读一个配置段（`entries` ＋ `applies_when`）。
  ///
  /// ⚠️ 控制面未连接时大脑回 **503**（`config_centre_unavailable`）——
  /// 那不是「空列表」，是**读不到** ⇒ 界面必须分开说。
  Future<Map<String, dynamic>> configSection(String section) async {
    return _get('/api/encephalon/config/${Uri.encodeComponent(section)}');
  }

  /// 写一条配置。`secret: true` ⇒ 服务端密封入库、读回掩码（`***`）。
  Future<Map<String, dynamic>> putConfig(
    String section,
    String key,
    Object? value, {
    bool secret = false,
  }) async {
    return _put(
      '/api/encephalon/config/${Uri.encodeComponent(section)}/${Uri.encodeComponent(key)}',
      <String, dynamic>{'value': value, 'secret': secret},
    );
  }

  /// 删一条配置（切后端后清掉不再适用的键）。
  ///
  /// ⚠️ 404（本来就没有）**不算失败** —— 目标状态已经成立。
  Future<void> deleteConfig(String section, String key) async {
    final r = await _send(
      'DELETE',
      await _u(
        '/api/encephalon/config/${Uri.encodeComponent(section)}/${Uri.encodeComponent(key)}',
      ),
      headers: _headers(),
      idempotent: true,
    );
    if (r.statusCode != 200 && r.statusCode != 204 && r.statusCode != 404) {
      throw EncephalonException(
        'DELETE /api/encephalon/config/$section/$key → ${r.statusCode}: ${r.body}',
        status: r.statusCode,
        body: r.body,
      );
    }
  }

  /// **存储落点的默认地址**（`…/hippocampus/preview/storage-defaults`）。
  ///
  /// ⚠️ 由**大脑**回答（宿主目录 ＋ 平台默认算出来的事实）⇒ ⇒ 客户端自己
  /// 拼一个默认位置，界面显示的地方与真正落盘的地方可能不是同一个。
  Future<Map<String, dynamic>> storageDefaults() async {
    return await _get(
      '/api/encephalon/hippocampus/preview/storage-defaults',
    );
  }

  /// **记忆存储换根** —— 看进度（`idle` = 没有记录）。
  ///
  /// ⚠️ 迁移期 `/hippocampus/*` 与 `/shadow/v1/conversations*` 全部 503
  /// （`storage_migration_in_progress`）⇒ ⇒ 界面要弹阻塞提示。
  Future<Map<String, dynamic>> storageMigration() async {
    return await _get('/api/encephalon/hippocampus/storage-migration');
  }

  /// 发起换根迁移（目标 = `uri` ＋ 可选的 endpoint / region / 凭据）。
  ///
  /// 三种回答：
  /// * `{needs_migration: true, state: "copying"}` ⇒ 已开始，轮询 [storageMigration]；
  /// * `{needs_migration: false, restart_required: true}` ⇒ 源里没数据，
  ///   配置已切 ⇒ 只需重启大脑；
  /// * 抛错 ⇒ 目标不合法 / 已在迁 / 这个构建没有记忆体。
  Future<Map<String, dynamic>> startStorageMigration(
    Map<String, dynamic> target,
  ) async {
    return await _adminPost(
      '/api/encephalon/hippocampus/storage-migration',
      target,
    );
  }

  /// 放弃迁移（只在数据集之间生效）。
  Future<Map<String, dynamic>> cancelStorageMigration() async {
    return await _adminPost(
      '/api/encephalon/hippocampus/storage-migration/cancel',
      const {},
    );
  }

  /// **大脑两个模型端点的**形状不一样** ⇒ ⇒ 一个解析器吃两种。
  ///
  /// * preview ⇒ synapse 目录那份 ModelSummary（display_name / capability）
  /// * fetch-models ⇒ 大脑自己的 ModelInfo（name / capabilities[]）
  ///
  /// ⚠️ 只认一种 ⇒ ⇒ 另一半的「显示名」与「能力」会**静默丢成 null**
  /// ⇒ ⇒ 界面上分不出「这条是聊天模型还是语音模型」。
  static List<RegisteredModel> _modelsFrom(Map<String, dynamic> data) {
    final raw = (data['models'] as List?) ?? const [];
    return raw
        .cast<Map<String, dynamic>>()
        .map(RegisteredModel.fromJson)
        .toList();
  }

  /// PUT —— 这张面**没有**现成的 PUT helper（大脑的写面大多是 POST）。
  Future<Map<String, dynamic>> _put(
    String path,
    Map<String, dynamic> body,
  ) async {
    final r = await _send(
      'PUT',
      await _u(path),
      headers: _headers(jsonBody: true),
      body: jsonEncode(body),
      idempotent: true,
      refreshUri: () => _u(path),
    );
    if (r.statusCode != 200) {
      throw EncephalonException('PUT $path → ${r.statusCode}: ${r.body}', status: r.statusCode, body: r.body);
    }
    return jsonDecode(r.body) as Map<String, dynamic>;
  }
}

/// 大脑提供的一条**已配置**供应商（脑面 `/models/providers` 的读模型）。
///
/// ⚠️ 字段名**跟大脑对齐**（不是两端各抄一套）⇒ ⇒ 两端读**同一份数据**。
class RegisteredProvider {
  final String id;
  final String name;
  final String baseUrl;
  final String apiStandard;
  final bool enabled;
  final String? selectedModel;
  final String? presetId;
  final List<RegisteredModel> models;
  final String? lastError;
  final String? lastRefreshedAt;
  ///
  /// ⚠️ **模型清单的来源**（2026-11-16）—— `'upstream'`（实时拉的）/
  /// `'preset'`（按**官方文档**预设的兜底清单）/ `null`（还没拉过）。
  ///
  /// ⚠️ 有的上游**压根没有**「模型列表」这个接口（Google 的 OpenAI 兼容面
  /// ⇒ 404；百度千帆 ⇒ 302）⇒ ⇒ 那时大脑会顶上预设清单 ⇒ ⇒ 界面**必须
  /// 说清这份不是实时拉的**。
  final String? modelsSource;
  ///
  /// **供应商类型**（`neuron` / `openai_compatible` / `openai` …）。
  ///
  /// ⚠️ **为什么要有这一列** —— 「这一枚模型是云的还是本地的」这个判据
  /// **要靠它**（大脑的 `provider_for_model` 只在**云供应商**里找 ⇒ ⇒
  /// 内置条目（`provider_type == 'neuron'`）天然不会命中 ⇒ ⇒ 客户端
  /// 必须用**同一个口径**判 ⇒ ⇒ 不许自己另造一套）。
  ///
  /// ⚠️ **老脑也有这一列** ⇒ ⇒ 它是**主判据**（`builtin` 只是新脑才自报
  /// 的兜底）⇒ ⇒ 只看 `builtin` ⇒ ⇒ 老脑上会把本地 id 误判成云。
  final String providerType;

  /// **内置供应商**（neuron）—— 大脑自带的那个**本地模型**供应商。
  ///
  /// ⚠️ 它在注册表里**只读**（读视图里合成，不在存储里）⇒ ⇒ 界面据此不给
  /// 「启停 / 选模型 / 编辑 / 删除」—— 那些动作**写不进去** ⇒ ⇒ 按下去只会
  /// 拿到 400（大脑那边明确拒），界面不能给用户一个必然失败的按钮。
  final bool builtin;

  const RegisteredProvider({
    required this.id,
    required this.name,
    required this.baseUrl,
    required this.apiStandard,
    required this.enabled,
    this.selectedModel,
    this.presetId,
    this.models = const [],
    this.lastError,
    this.lastRefreshedAt,
    this.modelsSource,
    this.builtin = false,
    this.providerType = '',
  });

  factory RegisteredProvider.fromJson(Map<String, dynamic> json) {
    final providerType = (json['provider_type'] as String?) ?? '';
    return RegisteredProvider(
      id: (json['id'] as String?) ?? '',
      name: (json['name'] as String?) ?? '',
      // ⚠️ `base_url` 是大脑给的别名；`api_base` 是它自己的老字段 ⇒ 两个都读。
      baseUrl:
          (json['base_url'] as String?) ?? (json['api_base'] as String?) ?? '',
      apiStandard:
          (json['api_standard'] as String?) ?? _deriveStandard(providerType),
      enabled: json['enabled'] as bool? ?? true,
      selectedModel: json['selected_model'] as String?,
      presetId: json['preset_id'] as String?,
      models: ((json['models'] as List?) ?? const [])
          .cast<Map<String, dynamic>>()
          .map(RegisteredModel.fromJson)
          .toList(),
      lastError: json['last_error'] as String?,
      lastRefreshedAt: json['last_refreshed_at'] as String?,
      // ⚠️ 大脑那边会标出这份清单是「实时拉的」还是「按文档预设的」⇒ ⇒
      // 老数据没这个字段时按「不知道」处理（界面不乱标）。
      modelsSource: json['models_source'] as String?,
      // ⚠️ 大脑那边的内置条目会自报家门（`builtin: true`）⇒ ⇒ 老数据没这个
      // 字段时按「不是内置」处理（**不**把普通供应商误判成内置）。
      builtin: json['builtin'] as bool? ?? false,
      // ⚠️ **原样存**（归一化留给判据那一层做）⇒ ⇒ 客户端看到的与
      // 大脑说的逐字一致。
      providerType: providerType,
    );
  }

  /// 大脑没给标准时，按它自己的 `provider_type` 派生（存量里是
  /// `openai_compatible` 这种自由文本）。
  static String _deriveStandard(String providerType) {
    final t = providerType.toLowerCase();
    return (t.contains('claude') || t.contains('anthropic'))
        ? 'claude'
        : 'openai';
  }
}

/// 大脑给的**模型列表**里的一条。
class RegisteredModel {
  final String id;
  final String name;

  /// **能力**（llm / asr / tts / embedding / vision / rerank / ocr）。
  ///
  /// ⚠️ 内置条目（neuron 目录）的模型**横跨七种能力** ⇒ ⇒ 不带它 ⇒ ⇒ 界面
  /// ⇒ ⇒ 分不出「这条是聊天模型还是语音模型」。
  final String? capability;

  /// **盘上真的有吗** —— 没下载 ⇒ 选了也跑不起来 ⇒ ⇒ 界面**不许选**它。
  ///
  /// ⚠️ 没有这个字段 ＝ **不知道** ⇒ ⇒ 按「可用」处理。
  final bool? available;

  /// **输入模态**（`text` / `image` / `audio` / `video` / `pdf`）——
  /// 大脑读面算出来的（上游 → 出厂清单 → 兜底 `text`）。
  ///
  /// ⚠️ 没有这个字段 ＝ **大脑还没给**（旧版大脑）⇒ ⇒ 按「不知道」处理。
  final List<String> inputModalities;

  /// 这份模态**从哪来**（`upstream` / `catalog` / `default`）。
  ///
  /// ⚠️ 没有它 ＝ **不知道** ⇒ ⇒ 界面不乱标来源。
  final String? inputModalitiesSource;

  /// **模型形态**（llm / vlm / slm / vslm）—— **大脑算的**（单一真源在
  /// synapse 的 `providers::model_class` ⇒ ⇒ 由**输入模态**推出来）。
  ///
  /// ⚠️ **客户端不许自己再推一遍**（推两遍 ⇒ ⇒ 两份真相 ⇒ ⇒ 必漂）。
  /// ⚠️ 没有它 ＝ **大脑还没给**（旧版大脑）⇒ ⇒ 退回「模态 → 能力档」那一层。
  final String? modelClass;

  const RegisteredModel({
    required this.id,
    required this.name,
    this.capability,
    this.available,
    this.inputModalities = const [],
    this.inputModalitiesSource,
    this.modelClass,
  });

  factory RegisteredModel.fromJson(Map<String, dynamic> json) => RegisteredModel(
    id: (json['id'] as String?) ?? (json['model_id'] as String?) ?? '',
    // ⚠️ **两种形状各有一个「显示名」字段名** ⇒ ⇒ 两个都读：
    //   * 大脑自己的 ModelInfo ⇒ name
    //   * synapse 目录那份 ModelSummary（preview 端点回的就是它）⇒ display_name
    // 只认一种 ⇒ ⇒ 另一半的显示名**静默退化成 id**。
    name:
        (json['name'] as String?) ??
        (json['display_name'] as String?) ??
        (json['id'] as String?) ??
        '',
    capability: _firstCapability(json),
    available: json['available'] as bool?,
    // ⚠️ **输入模态**（2026-11-16）—— 大脑读面算的（上游 → 出厂清单 →
    // 兜底 text）；旧版大脑没这个字段 ⇒ ⇒ 空列表（界面不画）。
    inputModalities:
        ((json['input_modalities'] as List?) ?? const [])
            .whereType<String>()
            .toList(),
    inputModalitiesSource: json['input_modalities_source'] as String?,
    // ⚠️ **形态**（2026-11-23）—— 大脑算好的那一列（「能不能看图」的权威）。
    // ⚠️ 旧版大脑没这个字段 ⇒ ⇒ null（界面退回旧口径）。
    modelClass: json['model_class'] as String?,
  );

  /// 取**第一个**能力（没有 ⇒ null）。
  ///
  /// ⚠️ 两种形状：synapse 目录那份是**单个** capability（字符串），大脑自己
  /// 那份是 capabilities 数组 ⇒ ⇒ 两个都读。
  static String? _firstCapability(Map<String, dynamic> json) {
    final single = json['capability'];
    if (single is String && single.isNotEmpty) return single;
    final caps = json['capabilities'];
    if (caps is! List) return null;
    for (final c in caps) {
      if (c is String && c.isNotEmpty) return c;
    }
    return null;
  }
}

/// 大脑给的**预设目录**里的一条（脑面 `/models/providers/presets`）。
///
/// ⚠️ 权威在 `synapse::providers::catalog` ⇒ ⇒ 客户端**只读**它，不自己抄。
class ProviderPreset {
  final String id;
  final String name;
  final String baseUrl;
  final String apiStandard;
  final String? defaultModel;
  final bool requiresKey;

  const ProviderPreset({
    required this.id,
    required this.name,
    required this.baseUrl,
    required this.apiStandard,
    this.defaultModel,
    required this.requiresKey,
  });

  factory ProviderPreset.fromJson(Map<String, dynamic> json) => ProviderPreset(
    id: (json['id'] as String?) ?? '',
    name: (json['name'] as String?) ?? '',
    baseUrl: (json['base_url'] as String?) ?? '',
    apiStandard: (json['api_standard'] as String?) ?? 'openai',
    defaultModel: json['default_model'] as String?,
    requiresKey: json['requires_key'] as bool? ?? true,
  );
}

/// 大脑那枚**机器码**（数字）—— 从错误体里解出来。
///
/// ⚠️ **形状**（大脑的规范错误体）：
/// `{"error":{"code":4040,"message":"…","details":{…}}}`。
/// ⚠️ **解不出就返回 `null`** ⇒ ⇒ **不许编**一枚 ⇒ ⇒
///    「没有机器码」与「机器码是 0」是**两件事**（大脑的码从 4000 起）。
/// ⚠️ **旧形状也认**：`{"error":"<纯文本>"}`（旧版大脑）⇒ ⇒ `null` ⇒ ⇒
///    那不是失败，是「这台大脑还没升级」。
/// ⚠️ **码不是文案** —— 文案会改，码是契约 ⇒ ⇒ 调用方**按码分支**。
int? parseEncephalonErrorCode(String body) {
  if (body.isEmpty) return null;
  Object? parsed;
  try {
    parsed = jsonDecode(body);
  } catch (_) {
    return null;
  }
  if (parsed is! Map) return null;
  final Object? err = parsed['error'];
  if (err is! Map) return null;
  final Object? code = err['code'];
  if (code is int) return code;
  if (code is num && code == code.roundToDouble()) return code.toInt();
  return null;
}

/// 大脑那枚**数字码** ⇒ 界面那一**族**。
///
/// ⚠️ **这张表与海马体面那张是两套码、两张表** ⇒ ⇒ 但**归到的族是同一族**
///    ⇒ ⇒ 界面文案**只有一套**（`FailureKind`）。
///
/// ⚠️ **族码来源**（大脑自己的族映，2026-12-02 那一刀定的）：
///    `not_found`／`blob_not_found` ⇒ 4040、`invalid_input` ⇒ 4000、
///    `already_exists` ⇒ 4090、`config_error` ⇒ 5030、其余 ⇒ 5000。
///
/// ⚠️ **跨端两份实现**（桌面端 `encephalonClient.ts` 有一份同款）
///    ⇒ ⇒ 跨端一致性由父仓 ⟪check-error-code-parity.mjs⟫ **逐字钉住**。
/// ⚠️⚠️ **没有码 ⇒ ⇒ 没有族**（守卫**下沉**到这里，与海马体那一族同款）
///    ⇒ ⇒ 守卫**只有一处**（不是每个面各写一遍）。
FailureKind? encephalonFailureKind(int? code) {
  if (code == null) return null;
  switch (code) {
    case 4040:
      return FailureKind.notFound;
    case 4000:
      return FailureKind.invalidInput;
    case 4090:
      return FailureKind.conflict;
    case 5030:
      return FailureKind.notConfigured;
    case 5000:
      return FailureKind.serverError;
    default:
      return FailureKind.unknown;
  }
}

/// **大脑回的错**（带状态码 ＋ **机器码**）。
///
/// ⚠️ `message` 的形状与旧版**逐字相同** ⇒ ⇒ 既有那些「认 message 里
/// 那个串」的判定**不受影响**。
class EncephalonException implements Exception {
  final String message;
  /// HTTP 状态码（**可能**没有 ⇒ ⇒ null）。
  final int? status;
  /// 大脑那枚**机器码**（数字）—— 调用方**按码分支**，不读文案。
  ///
  /// ⚠️ 解不出 ⇒ ⇒ `null`（**不编码**）⇒ ⇒ 旧版大脑／非 JSON 体都走这一支。
  final int? code;
  /// [body] 是大脑回的**错误体原文** ⇒ ⇒ 码由它派生（**一处**解析）。
  EncephalonException(this.message, {this.status, String? body})
      : code = parseEncephalonErrorCode(body ?? '');
  @override
  String toString() => 'EncephalonException: $message';
}

class EncephalonConnection {
  final String baseUrl;
  final String? apiKey;
  const EncephalonConnection({required this.baseUrl, this.apiKey});
}

/// **一份人格的当前值**（脑面方言）—— 字段与大脑 `src/api/soul.rs` 的
/// `Soul` **逐字同款**（camelCase）⇒ ⇒ 客户端**一个字都不用改**。
class SoulResponse {
  final String agentId;
  final String soul;
  final DateTime updatedAt;

  SoulResponse({
    required this.agentId,
    required this.soul,
    required this.updatedAt,
  });

  factory SoulResponse.fromJson(Map<String, dynamic> json) {
    return SoulResponse(
      agentId: json['agentId'] as String,
      soul: json['soul'] as String,
      updatedAt: DateTime.parse(json['updatedAt'] as String),
    );
  }
}

/// **一份人格的一个版本**（脑面方言）。
class SoulVersionResponse {
  final String id;
  final String agentId;
  final String content;
  final String source;
  final String? reason;
  final String? conversationSummary;
  final String triggerType;
  final int version;
  final DateTime createdAt;

  SoulVersionResponse({
    required this.id,
    required this.agentId,
    required this.content,
    required this.source,
    this.reason,
    this.conversationSummary,
    required this.triggerType,
    required this.version,
    required this.createdAt,
  });

  factory SoulVersionResponse.fromJson(Map<String, dynamic> json) {
    return SoulVersionResponse(
      id: json['id'] as String,
      agentId: json['agentId'] as String,
      content: json['content'] as String,
      source: json['source'] as String,
      reason: json['reason'] as String?,
      conversationSummary: json['conversationSummary'] as String?,
      triggerType: json['triggerType'] as String,
      version: json['version'] as int,
      createdAt: DateTime.parse(json['createdAt'] as String),
    );
  }
}

final defaultEncephalonClient = EncephalonClient();
final defaultEncephalonConnection = EncephalonConnection(
  // ⚠️ **同源** —— 与 `EncephalonClient.defaultBaseUrl` 同一处常量
  // （「没配」＝空，**不是**任何固定端口）。
  baseUrl: EncephalonClient.defaultBaseUrl,
);

/// ⚠️⚠️ **内存账本判读**（2026-12-05「选得进 ≠ 跑得动」刀）—— 大脑目录面
/// （`/v1/models` 的 `memory` 列）出仓的那一格：这台机器装不装得下这条
/// 模型。**required/budget 与运行时真拒的同一个数同源**（neuron 的调度器
/// /账本）⇒ ⇒ 客户端据此把「装不下」的置灰，而不是「能选、一用就 400」。
class NeuronMemoryFit {
  /// 这条模型需要的字节（估算；llm＝调度器同一把尺、tts＝家族规格表）。
  final int requiredBytes;

  /// 这台机器的账本预算（llm＝MemTotal×0.8；tts＝MemTotal×0.6）。
  final int budgetBytes;

  /// 装得下吗。
  final bool fits;

  const NeuronMemoryFit({
    required this.requiredBytes,
    required this.budgetBytes,
    required this.fits,
  });

  factory NeuronMemoryFit.fromJson(Map<String, dynamic> json) =>
      NeuronMemoryFit(
        requiredBytes: (json['required_bytes'] as num?)?.toInt() ?? 0,
        budgetBytes: (json['budget_bytes'] as num?)?.toInt() ?? 0,
        fits: json['fits'] as bool? ?? false,
      );

  /// **置灰那一行的说明**（「需要 ~13.1 GB，本机预算 12.9 GB」）——
  /// 字节换 GB 用 1e9（与报错原话 `~13100000000 bytes` 的数量级一致）。
  String get note =>
      '需要 ~${(requiredBytes / 1e9).toStringAsFixed(1)} GB，'
      '本机预算 ${(budgetBytes / 1e9).toStringAsFixed(1)} GB';

  /// **这条判了「装不下」吗** —— fits=false 才置灰；fits=true / 缺席
  /// （判不了）都不置灰（「不判」≠「判成装不下」）。
  bool get isBlocked => !fits;
}

/// neuron 目录面的一条（脑面挂载 `/v1/models` 的 `data[]` 元素）。
///
/// ⚠️ `id` 是 `engine/model` 组合形状（如 `asr/sensevoice-small`）⇒ ⇒
/// pull 端点要的 `id` 是**去掉 engine 前缀**的那截 ⇒ ⇒ 用 [modelId]。
class NeuronCatalogEntry {
  final String id;
  final String engine;

  /// **盘上真的有吗** —— false ＝ 目录里有、还没下载（可以发下载）。
  final bool available;
  final int? sizeBytes;

  /// 盘上**几个文件**（大脑自报）—— 用来判「available 是不是在说假话」。
  final int? fileCount;

  /// 默认仓库（`modelscope:owner/repo` / `huggingface:owner/repo`）
  /// —— **直接当 pull 的 reference**。
  final String? defaultRepo;

  /// **落点**（大脑自报：这条模型下载后会落在哪个目录）—— 注册时
  /// **原样递给大脑**（`pathOrRepo`）⇒ ⇒ 运行时才知道去哪儿找权重。
  final String? path;

  /// 引擎档（candle / mistralrs / litert / …）—— 同一个模型在不同
  /// 引擎下**要下载的文件不一样**，行上把它亮出来，用户挑的才是
  /// 「引擎 × 模型」。
  final String engineImpl;

  /// false ＝ 历史支持模型库（老模型：仍可下载，不再推荐）。
  final bool recommended;

  /// 主源 id（modelscope / hf-mirror / huggingface）—— 国内默认魔搭。
  final String source;

  /// 目录自带的**能力词**（llm / vision / asr / tts / embedding / rerank…）
  /// —— 大脑的能力目录说了算 ⇒ ⇒ 下载后客户端拿它当**默认参数**，
  /// 不让用户手填（「添加自持模型 ＝ 挑一个下载」那一刀）。
  final List<String> capabilities;

  /// **输入模态**（2026-11-24）—— 这条模型吃什么。
  ///
  /// ⚠️ 来自 neuron 的 `/v1/models` 那一面（**引擎自报** ＝ 部署真相）⇒ ⇒
  /// **词已是 canonical 那一套**（text / image / audio / video / pdf）⇒ ⇒
  /// 客户端**只认这一套** ⇒ ⇒ 界面这一格不会空着。
  ///
  /// ⚠️ **空 ＝ 引擎没说**（**不是**「只能吃文本」）⇒ ⇒ 界面不画
  /// （不许拿空数组画一个空徽章 ⇒ ⇒ 那是在骗人）。
  final List<String> inputModalities;

  /// 那份模态从哪来（`upstream` ＝ 引擎自报；空 ＝ 没说）。
  ///
  /// ⚠️ 这一面**恒为 `upstream`**（neuron 只在引擎自报时才给模态）⇒ ⇒
  /// 界面上**不必**再画一个来源标签（画了也只是把同一件事说两遍）。
  final String? inputModalitiesSource;

  /// ⚠️⚠️ **内存账本判读**（2026-12-05）—— null ＝ 这台判不了（没有规格
  /// 表的档／家族 feature 没编）⇒ ⇒ 消费方对 null **不许置灰**。
  final NeuronMemoryFit? memory;

  const NeuronCatalogEntry({
    required this.id,
    required this.engine,
    required this.available,
    this.sizeBytes,
    this.fileCount,
    this.defaultRepo,
    this.path,
    this.engineImpl = '',
    this.recommended = true,
    this.source = '',
    this.capabilities = const [],
    this.inputModalities = const [],
    this.inputModalitiesSource,
    this.memory,
  });

  factory NeuronCatalogEntry.fromJson(Map<String, dynamic> json) =>
      NeuronCatalogEntry(
        id: json['id'] as String? ?? '',
        engine: json['engine'] as String? ?? '',
        available: json['available'] as bool? ?? false,
        sizeBytes: json['size_bytes'] as int?,
        fileCount: json['file_count'] as int?,
        defaultRepo: json['default_repo'] as String?,
        path: json['path'] as String?,
        engineImpl: json['engine_impl'] as String? ?? '',
        recommended: json['recommended'] as bool? ?? true,
        source: json['source'] as String? ?? '',
        capabilities:
            (json['capabilities'] as List?)?.whereType<String>().toList() ??
            const [],
        // ⚠️ **输入模态**（2026-11-24）—— 服务端出的**已是 canonical 词**
        // （text / image / …）⇒ ⇒ 客户端**只认这一套** ⇒ ⇒ 界面那一格
        // 不会空着（此前两端都没这一列 ⇒ ⇒ 客户端拿到引擎原词却按
        // canonical 判 ⇒ ⇒ 空着）。
        inputModalities:
            (json['input_modalities'] as List?)?.whereType<String>().toList() ??
            const [],
        inputModalitiesSource: json['input_modalities_source'] as String?,
        // ⚠️⚠️ **内存账本判读**（2026-12-05）—— `null` ＝ 这台判不了
        // （旧大脑没这一列 / 没有规格表的档）⇒ ⇒ 消费方对 null 不许置灰。
        memory: json['memory'] is Map<String, dynamic>
            ? NeuronMemoryFit.fromJson(json['memory'] as Map<String, dynamic>)
            : null,
      );

  /// **盘上真有吗** —— 界面据此说「已下载」。
  ///
  /// ⚠️ **真机读数（2026-11-25）**：`available=true` **不等于**盘上有
  /// 权重 —— 那台脑上 `available=true` 而 `size_bytes=0`／
  /// `file_count=0` ⇒ ⇒ 那个目录**是空的** ⇒ ⇒ 拿 `available` 说
  /// 「已下载」＝**说假话** ⇒ ⇒ 用户点完「下载」看到一枚绿勾，却什么
  /// 也没拿到。
  ///
  /// ⚠️ **只在大脑**明确**说「零字节 ＋ 零文件」时才降级**；字段没填
  /// （null）⇒ ⇒ 保留旧口径 ⇒ ⇒ 不许在别的设备上把真的说成没有。
  bool get isOnDisk => available && !(sizeBytes == 0 && fileCount == 0);

  /// **裸名 id** —— **无条件**去掉第一段（`asr/x` → `x`；`llm/a/b` →
  /// `a/b`）。
  ///
  /// ⚠ 与桌面端 `neuronModelId`
  /// （`shadow-desktop/src/lib/encephalonClient.ts:1259`）**逐字同源** ⇒ ⇒
  /// 两端的「盘上本地 id」候选是同一串字。
  ///
  /// ⚠ **它不是 pull 端点要的 id** —— pull 要的是 [pullId]（命名空间必须
  /// 留着，见那一条）。
  String get modelId =>
      id.contains('/') ? id.substring(id.indexOf('/') + 1) : id;

  /// **pull 端点要提交的 id** —— **只剥引擎段、保留命名空间**。
  ///
  /// ⚠ **为什么不能拿 [modelId]**（2026-12-20 真机读数驱动）——
  /// neuron 落盘 id ＝ `engine/` ＋ **提交的 id** ⇒ ⇒ 目录面那一行是
  /// `llm/Qwen/Qwen3-0.6B` ⇒ ⇒ 提交 `Qwen3-0.6B`（[modelId] 那条无条件
  /// 剥第一段的结果）⇒ ⇒ 落盘成 `llm/Qwen3-0.6B` ⇒ ⇒ **原行永远显示未
  /// 下载**，还多出一行重复条目（桌面端
  /// `shadow-desktop/src/lib/neuronModelId.ts:12-19` 记的原话）。
  ///
  /// ⚠ **服务端的原话**（neuron `src/server/dispatch.rs:473` 的
  /// `llm_bare_id` ＝ 只剥 `llm/` 前缀、`src/embedding/registry.rs:172`
  /// 的 `embedding_bare_id` ＝ 只剥 `embedding/` 前缀）—— 服务端**只剥
  /// 族前缀** ⇒ ⇒ 客户端也只许剥**引擎段**（词表命中才剥）⇒ ⇒ 与桌面
  /// 端 `pullIdFor` 同一把尺（依据见
  /// `lib/services/models/neuron_model_id.dart`）。
  String get pullId => neuronModelIdWithoutEngineSegment(id);
}

/// **该注册吗** —— 下载完的条目要不要自动注册成 ASR 引擎。
///
/// ⚠️ **只有带 asr 能力词、且带 engine_impl 的条目**才注册（注册面是
/// **写门** ⇒ ⇒ 不许乱发）。
///
/// ⚠️ **引擎名不猜**：用目录条目自带的 `engine_impl`（大脑自报的真
/// AsrImpl 名）⇒ ⇒ 真机读数：`candle`／`whisper` ⇒ ⇒ **200**；
/// `sherpa`／`tract` 那一族在这个 build 里没编进去 ⇒ ⇒ 大脑回
/// **500「Invalid ASR engine」** ⇒ ⇒ **失败要带出去**。
bool shouldRegisterAsrEngine(NeuronCatalogEntry entry) =>
    entry.capabilities.contains('asr') && entry.engineImpl.isNotEmpty;

/// neuron **注册表**里的一枚引擎（脑面
/// `GET /api/encephalon/neuron/preview/models` 的 `models[]` 元素）。
///
/// ⚠️ **与 [NeuronCatalogEntry] 是两件事** —— 那边是**目录**（能下载的
/// 清单，含还没下的）⇒ ⇒ 这边是**此刻真的注册着的引擎**（下载完 ＋ 注册
/// 成功）⇒ ⇒ 「盘上有」不等于「注册成功」（内存装不下会被拒）⇒ ⇒
/// 本地模型候选取**这一面**。
class NeuronRegisteredModel {
  /// 能力档（llm / tts / asr / …）。
  final String capability;

  /// **模型 id** —— neuron 注册表里的那个名字（**裸名**，没有 `llm/`
  /// 前缀）⇒ ⇒ 请求体里 `model` 字段点名它，neuron 才解析得到。
  final String modelId;

  /// 运行时实现（candle / mistralrs / …）—— 自报，不猜。
  final String engine;

  const NeuronRegisteredModel({
    required this.capability,
    required this.modelId,
    required this.engine,
  });

  factory NeuronRegisteredModel.fromJson(Map<String, dynamic> json) =>
      NeuronRegisteredModel(
        capability: (json['capability'] as String? ?? '').trim(),
        modelId: (json['model_id'] as String? ?? '').trim(),
        engine: (json['engine'] as String? ?? '').trim(),
      );
}

/// **推理测试的结果**（大脑 `POST /neuron/preview/test` 的回包）。
///
/// ⚠️ **失败原话照贴**（[error]＝neuron 那边的原话）——404
/// `no_engine_for_model`／500 `load failed: …` 原样到界面，不许包成
/// 笼统的「测试失败」。
class NeuronModelTestOutcome {
  final bool ok;
  final String capability;
  final String modelId;

  /// 这一次测试花了多久（毫秒）。
  final int? latencyMs;

  /// 测试**顺带完成了懒注册**（盘上有 ⇒ 首次请求就地注册）。
  final bool registered;

  /// 成功时的细节（llm 回复字数／embedding 维度／tts 字节数…）。
  final String? detail;

  /// 失败时的**原话**。
  final String? error;

  const NeuronModelTestOutcome({
    required this.ok,
    required this.capability,
    required this.modelId,
    this.latencyMs,
    this.registered = false,
    this.detail,
    this.error,
  });

  factory NeuronModelTestOutcome.fromJson(Map<String, dynamic> json) =>
      NeuronModelTestOutcome(
        ok: json['ok'] as bool? ?? false,
        capability: (json['capability'] as String? ?? '').trim(),
        modelId: (json['modelId'] as String? ?? '').trim(),
        latencyMs: (json['latencyMs'] as num?)?.toInt(),
        registered: json['registered'] as bool? ?? false,
        detail: json['detail'] as String?,
        error: json['error'] as String?,
      );
}

/// **空间判定**（neuron 报的）—— 客户端**不许自己判卷、不许自己算「够
/// 不够」** ⇒ ⇒ 这一格只**转述**。
///
/// ⚠️ **`freeBytes` ＝ 当下的剩余空间**（neuron 每次查询现采一次）⇒ ⇒
/// 下载过程中它会变 ⇒ ⇒ 界面别把它当成「下载前那一判」。
class NeuronSpaceReport {
  /// `sufficient` / `insufficient` / `unknown`。
  final String verdict;

  /// 这一份要多少字节。
  final int? neededBytes;

  /// **按几份算**（旧件还在盘上 ⇒ ⇒ 2 份 ⇒ ⇒ 要两倍空间）。
  final int? copies;

  /// 安全余量。
  final int? marginBytes;

  /// 需要的总字节（`needed × copies + margin`）。
  final int? requiredBytes;

  /// 判的那一刻的剩余空间。
  final int? freeBytesAtCheck;

  /// **当下**的剩余空间（null ＝ 测不到）。
  final int? freeBytes;

  /// 差多少（不够时的那一笔）。
  final int? gapBytes;

  /// 目标落位所在的那个卷。
  final String? volume;

  final String? checkedPath;

  /// 实测推荐磁盘占用（**未实测 ⇒ null**）。
  final int? recommendedDiskBytes;

  const NeuronSpaceReport({
    this.verdict = '',
    this.neededBytes,
    this.copies,
    this.marginBytes,
    this.requiredBytes,
    this.freeBytesAtCheck,
    this.freeBytes,
    this.gapBytes,
    this.volume,
    this.checkedPath,
    this.recommendedDiskBytes,
  });

  factory NeuronSpaceReport.fromJson(Map<String, dynamic> json) =>
      NeuronSpaceReport(
        verdict: json['verdict'] as String? ?? '',
        neededBytes: json['needed_bytes'] as int?,
        copies: json['copies'] as int?,
        marginBytes: json['margin_bytes'] as int?,
        requiredBytes: json['required_bytes'] as int?,
        freeBytesAtCheck: json['free_bytes_at_check'] as int?,
        freeBytes: json['free_bytes'] as int?,
        gapBytes: json['gap_bytes'] as int?,
        volume: json['volume'] as String?,
        checkedPath: json['checked_path'] as String?,
        recommendedDiskBytes: json['recommended_disk_bytes'] as int?,
      );

  /// **够不够** —— `unknown` ＝ 判不了（**不编成「够」**）。
  bool get isSufficient => verdict == 'sufficient';

  /// **不够**。
  bool get isInsufficient => verdict == 'insufficient';
}

/// **支持面**的一条（neuron `GET /v1/models/supported`）—— 引擎当前真能
/// 跑的模型（含「支持但没有一键下载的办法」与「明确不支持」那两族）。
class NeuronSupportedEntry {
  /// `engine/model`（如 `candle/moss-image`）。
  final String id;

  /// 去掉 engine 前缀的裸名。
  final String modelId;
  final String engine;
  final String engineImpl;
  final List<String> capabilities;

  /// false ＝ 明确不支持（带 [unsupportedReason]）。
  final bool supported;
  final String unsupportedReason;

  /// true ＝ 有一键下载的地址；false ＝ 支持但下载不了（带 [runtimeOnlyReason]）。
  final bool downloadable;
  final String runtimeOnlyReason;

  /// false ＝ 历史支持模型库（老模型：仍可下载，不再推荐）。
  final bool recommended;
  final bool onDisk;
  final String? defaultRepo;

  const NeuronSupportedEntry({
    required this.id,
    required this.modelId,
    required this.engine,
    this.engineImpl = '',
    this.capabilities = const [],
    this.supported = true,
    this.unsupportedReason = '',
    this.downloadable = false,
    this.runtimeOnlyReason = '',
    this.recommended = true,
    this.onDisk = false,
    this.defaultRepo,
  });

  factory NeuronSupportedEntry.fromJson(Map<String, dynamic> json) =>
      NeuronSupportedEntry(
        id: json['id'] as String? ?? '',
        modelId: json['model_id'] as String? ?? '',
        engine: json['engine'] as String? ?? '',
        engineImpl: json['engine_impl'] as String? ?? '',
        capabilities:
            (json['capabilities'] as List?)?.whereType<String>().toList() ??
                const [],
        supported: json['supported'] as bool? ?? true,
        unsupportedReason: json['unsupported_reason'] as String? ?? '',
        downloadable: json['downloadable'] as bool? ?? false,
        runtimeOnlyReason: json['runtime_only_reason'] as String? ?? '',
        recommended: json['recommended'] as bool? ?? true,
        onDisk: json['on_disk'] as bool? ?? false,
        defaultRepo: json['default_repo'] as String?,
      );

  /// **「下不了」的原因**（neuron 原话）—— 两个家族分开：
  /// ❶ 明确不支持（[unsupportedReason]）⇒ ⇒ 换个 loader 也没用。
  /// ❷ 支持但没有一键下载的办法（[runtimeOnlyReason]）⇒ ⇒ OCR 那一族。
  String get unavailableReason {
    if (unsupportedReason.isNotEmpty) return unsupportedReason;
    if (runtimeOnlyReason.isNotEmpty) return runtimeOnlyReason;
    return '';
  }
}

/// **可得面**的一条（neuron `GET /v1/models/available`）—— 此刻真能下载或
/// 已经就绪的条目。
class NeuronAvailableEntry {
  final String id;
  final String modelId;
  final String engine;
  final String engineImpl;
  final List<String> capabilities;

  /// `downloaded`（盘上真有）／`downloadable`（还没下）。
  final String state;
  final bool onDisk;
  final String? path;
  final int? sizeBytes;
  final int? fileCount;

  /// 第一源的 reference（直接当 pull 的 reference）。
  final String? reference;

  /// 候选源（按优先级排 ＝ 回退顺序）。
  final List<NeuronModelSource> sources;

  /// **落点**（neuron 解析的 —— 客户端**不许自己拼路径**）。
  final String? targetPath;

  /// 空间判定（neuron 说的 —— 客户端**不许自己判卷**）。
  final NeuronSpaceReport? space;

  const NeuronAvailableEntry({
    required this.id,
    required this.modelId,
    required this.engine,
    this.engineImpl = '',
    this.capabilities = const [],
    this.state = '',
    this.onDisk = false,
    this.path,
    this.sizeBytes,
    this.fileCount,
    this.reference,
    this.sources = const [],
    this.targetPath,
    this.space,
  });

  factory NeuronAvailableEntry.fromJson(Map<String, dynamic> json) {
    final download = json['download'] is Map<String, dynamic>
        ? json['download'] as Map<String, dynamic>
        : const <String, dynamic>{};
    final rawSources = (download['sources'] as List?) ?? const [];
    return NeuronAvailableEntry(
      id: json['id'] as String? ?? '',
      modelId: json['model_id'] as String? ?? '',
      engine: json['engine'] as String? ?? '',
      engineImpl: json['engine_impl'] as String? ?? '',
      capabilities:
          (json['capabilities'] as List?)?.whereType<String>().toList() ??
              const [],
      state: json['state'] as String? ?? '',
      onDisk: json['on_disk'] as bool? ?? false,
      path: json['path'] as String?,
      sizeBytes: json['size_bytes'] as int?,
      fileCount: json['file_count'] as int?,
      reference: download['reference'] as String?,
      sources: rawSources
          .cast<Map<String, dynamic>>()
          .map(NeuronModelSource.fromJson)
          .toList(),
      targetPath: download['target_path'] as String?,
      space: download['space_check'] is Map<String, dynamic>
          ? NeuronSpaceReport.fromJson(
              download['space_check'] as Map<String, dynamic>,
            )
          : null,
    );
  }

  /// **盘上真有吗**（界面据此说「已下载」）。
  bool get isDownloaded => state == 'downloaded' || onDisk;
}

/// **源清单面**的一条（neuron `GET /v1/models/sources`）—— 候选源，按
/// 优先级排（＝服务端回退的次序），带各自的 sha256。
class NeuronModelSource {
  final String sourceId;
  final String repo;
  final int priority;

  /// 镜像还是上游直链。
  final String kind;

  /// 这一源此刻取得到取不到（**要触网**才判得出来）。
  final bool reachable;

  /// 取不到的原因原话。
  final String reason;

  final int? totalBytes;

  /// **这一源的 reference**（`source_id:repo` —— 直接当 pull 的
  /// `reference`）。
  String get reference => '$sourceId:$repo';

  const NeuronModelSource({
    required this.sourceId,
    required this.repo,
    this.priority = 0,
    this.kind = '',
    this.reachable = true,
    this.reason = '',
    this.totalBytes,
  });

  factory NeuronModelSource.fromJson(Map<String, dynamic> json) =>
      NeuronModelSource(
        sourceId: json['source_id'] as String? ?? '',
        repo: json['repo'] as String? ?? '',
        priority: json['priority'] as int? ?? 0,
        kind: json['kind'] as String? ?? '',
        reachable: json['reachable'] as bool? ?? true,
        reason: json['reason'] as String? ?? '',
        totalBytes: json['total_bytes'] as int?,
      );
}

/// **删除回执**（neuron `POST /v1/models/delete`）—— 删除由 neuron 执行。
///
/// ⚠️ **`outcome`** ＝ `deleted`（删掉了）／`not_installed`（本来就没装
/// ＝ **幂等成功**）／`partial`（删了一部分 ＝ 失败）。
class NeuronRemovalReport {
  final String outcome;
  final bool deleted;
  final String? engine;
  final String? modelId;
  final String? targetPath;

  /// 删掉了多少字节。
  final int? bytesDeleted;
  final int? fileCount;

  /// 删前／删后的剩余空间 ＋ 回收了多少。
  final int? freeBytesBefore;
  final int? freeBytesAfter;
  final int? reclaimedBytes;

  final String? error;

  const NeuronRemovalReport({
    this.outcome = '',
    this.deleted = false,
    this.engine,
    this.modelId,
    this.targetPath,
    this.bytesDeleted,
    this.fileCount,
    this.freeBytesBefore,
    this.freeBytesAfter,
    this.reclaimedBytes,
    this.error,
  });

  factory NeuronRemovalReport.fromJson(Map<String, dynamic> json) =>
      NeuronRemovalReport(
        outcome: json['outcome'] as String? ?? '',
        deleted: json['deleted'] as bool? ?? false,
        engine: json['engine'] as String?,
        modelId: json['model_id'] as String?,
        targetPath: json['target_path'] as String?,
        bytesDeleted: json['bytes_deleted'] as int?,
        fileCount: json['file_count'] as int?,
        freeBytesBefore: json['free_bytes_before'] as int?,
        freeBytesAfter: json['free_bytes_after'] as int?,
        reclaimedBytes: json['reclaimed_bytes'] as int?,
        error: json['error'] as String?,
      );

  /// **本来就没装** ＝ 幂等成功（不是失败）。
  bool get isNotInstalled => outcome == 'not_installed';

  /// **只删了一部分**（服务端回 500）。
  bool get isPartial => outcome == 'partial';
}

/// 一个下载任务（`GET /v1/models/pull` 的 `data[]` 元素）。
class NeuronPullJob {
  final String jobId;

  /// pending / in_progress / completed / failed / cancelled
  final String status;
  final String reference;
  final String engine;
  final int bytesDownloaded;
  final int? totalBytes;

  /// ⚠️ **服务端算好的百分比**（0..100）—— 分母是「这份计划要下多少字节」
  /// ⇒ ⇒ 客户端不必自己猜分母 ⇒ ⇒ 「有时有百分比、有时只有字节数」
  /// （源不一致导致的）这件事在服务端就没了。
  ///
  /// ⚠️ **null ＝ 算不出**（远端没报大小）⇒ ⇒ 界面显示「已收 X 字节」
  /// **不显示假百分比**（假百分比比没有更坏：它说「快好了」，其实才下
  /// 了一个头）。
  final double? percent;
  final String? currentFile;
  final String? error;

  // ⚠️ **失败分型**（2026-12-18「客户端只消费 neuron 模型面」那一刀）——
  // neuron's `failure_kind` ⇒ ⇒ 客户端**按它分型透出**（空间不足 / 网络
  // 失败 / 校验失败 / 源不可达 / 其他）⇒ ⇒ 不许合成一句「下载失败」。
  final String? failureKind;

  /// 空间那一格（neuron **现采**的当下剩余空间 ＋ 判定口径）。
  final NeuronSpaceReport? space;

  /// 用户点名的那一源（空 ＝ 让 neuron 按优先级回退）。
  final String? sourceRequested;

  /// **实际用的**那一源（回退之后）。
  final String? sourceUsed;

  /// 回退原因（neuron 原话）。
  final String? fallbackReason;

  /// 这一失败能不能重试（neuron 说了算）。
  final bool? retryable;

  const NeuronPullJob({
    required this.jobId,
    required this.status,
    required this.reference,
    required this.engine,
    required this.bytesDownloaded,
    this.totalBytes,
    this.percent,
    this.currentFile,
    this.error,
    this.failureKind,
    this.space,
    this.sourceRequested,
    this.sourceUsed,
    this.fallbackReason,
    this.retryable,
  });

  factory NeuronPullJob.fromJson(Map<String, dynamic> json) => NeuronPullJob(
        jobId: json['job_id'] as String? ?? '',
        status: json['status'] as String? ?? '',
        reference: json['reference'] as String? ?? '',
        engine: json['engine'] as String? ?? '',
        bytesDownloaded: json['bytes_downloaded'] as int? ?? 0,
        totalBytes: json['total_bytes'] as int?,
        // ⚠️ **百分比**（服务端算的）—— 可能是 null（算不出）⇒ ⇒ 不许
        // 自己编一个 ⇒ ⇒ 老服务端没有这一格时也不炸。
        percent: (json['percent'] as num?)?.toDouble(),
        currentFile: json['current_file'] as String?,
        error: json['error'] as String?,
        // ⚠️ **失败分型** —— 服务端报什么就是什么（不自己猜是哪一类）。
        failureKind: json['failure_kind'] as String?,
        space: json['space'] is Map<String, dynamic>
            ? NeuronSpaceReport.fromJson(json['space'] as Map<String, dynamic>)
            : null,
        sourceRequested: json['source_requested'] as String?,
        sourceUsed: json['source_used'] as String?,
        fallbackReason: json['fallback_reason'] as String?,
        retryable: json['retryable'] as bool?,
      );

  /// ⚠️ **百分比（0..100）** —— 服务端给的优先；服务端没给（老服务端）
  /// ⇒ ⇒ 自己按字节算（分母是 `totalBytes`）⇒ ⇒ 两边口径一致。
  ///
  /// ⚠️ **算不出就是 null** —— 不许拿「已收字节」冒充百分比。
  double? get progressPercent {
    if (percent != null) return percent!.clamp(0.0, 100.0);
    final total = totalBytes;
    if (total == null || total <= 0) return null;
    return (bytesDownloaded / total * 100).clamp(0.0, 100.0);
  }

  /// 百分比文本（「42%」）—— 算不出时是 null（界面别显示假百分比）。
  String? get percentLabel {
    final p = progressPercent;
    if (p == null) return null;
    return '${p.round()}%';
  }

  /// 还在跑（要不要继续轮询）。
  bool get isActive => status == 'pending' || status == 'in_progress';

  /// 下载完成。
  bool get isDone => status == 'completed';

  /// 失败（错误文本在 [error]）。
  bool get isFailed => status == 'failed';
}

// ═══════════════════════════════════════════════════════════════
// 记忆中心的两张面（2026-11-22）
// ═══════════════════════════════════════════════════════════════

/// **本体图谱**（大脑代理的海马体图谱）—— 中心节点 ＋ 一跳邻域。
class MemoryGraphView {
  /// 中心节点（null ＝ 还没有「影自己」的节点 ⇒ 界面要说清楚）。
  final MemoryGraphNode? center;

  /// 中心怎么来的：**requested**（用户指定）／**shadow_self**（影自己）。
  final String centerSource;

  final List<MemoryGraphNode> nodes;
  final List<MemoryGraphEdge> edges;

  /// 租户里一共多少节点／多少边（界面用来如实说「图上只画了一部分」）。
  final int nodesTotal;
  final int edgesTotal;

  const MemoryGraphView({
    required this.center,
    required this.centerSource,
    required this.nodes,
    required this.edges,
    required this.nodesTotal,
    required this.edgesTotal,
  });

  factory MemoryGraphView.fromJson(Map<String, dynamic> json) {
    final rawNodes = json['nodes'];
    final rawEdges = json['edges'];
    final rawCenter = json['center'];
    return MemoryGraphView(
      center: rawCenter is Map<String, dynamic>
          ? MemoryGraphNode.fromJson(rawCenter)
          : null,
      centerSource: json['center_source'] as String? ?? 'shadow_self',
      nodes: rawNodes is List
          ? [
              for (final n in rawNodes)
                if (n is Map<String, dynamic>) MemoryGraphNode.fromJson(n),
            ]
          : const <MemoryGraphNode>[],
      edges: rawEdges is List
          ? [
              for (final e in rawEdges)
                if (e is Map<String, dynamic>) MemoryGraphEdge.fromJson(e),
            ]
          : const <MemoryGraphEdge>[],
      nodesTotal: (json['nodes_total'] as num?)?.toInt() ?? 0,
      edgesTotal: (json['edges_total'] as num?)?.toInt() ?? 0,
    );
  }

  /// **中心之外的邻居**（画放射图用）。
  List<MemoryGraphNode> get neighbors {
    final id = center?.nodeId;
    if (id == null) return const <MemoryGraphNode>[];
    return nodes.where((n) => n.nodeId != id).toList();
  }
}

/// 图谱里的一个节点。
class MemoryGraphNode {
  final String nodeId;
  final List<String> labels;
  final Map<String, dynamic> properties;

  const MemoryGraphNode({
    required this.nodeId,
    required this.labels,
    required this.properties,
  });

  factory MemoryGraphNode.fromJson(Map<String, dynamic> json) {
    final rawLabels = json['labels'];
    final rawProps = json['properties'];
    return MemoryGraphNode(
      nodeId: json['node_id'] as String? ?? '',
      // ⚠️ **labels 真解析**（2026-12-04）—— 此前一律丢成空串 ⇒ ⇒
      // 「复制为 JSON」带出去的 labels 全是空的、调试对不了账。
      labels: rawLabels is List
          ? [
              for (final l in rawLabels)
                if (l is String && l.isNotEmpty) l,
            ]
          : const <String>[],
      properties: rawProps is Map<String, dynamic>
          ? rawProps
          : const <String, dynamic>{},
    );
  }

  /// **给人看的名字** —— 节点 id 是命名空间（hippocampus:person:小明）
  /// ⇒ ⇒ 末段才是那件事的名字 ⇒ ⇒ 完整 id 另作副行（能抄、能对账）。
  String get shortName {
    final parts = nodeId.split(':');
    if (parts.length < 2) return nodeId;
    final tail = parts.last.trim();
    return tail.isEmpty ? nodeId : tail;
  }
}

/// 图谱里的一条关系。
class MemoryGraphEdge {
  final String sourceNodeId;
  final String targetNodeId;
  final String relationship;
  final String fact;

  const MemoryGraphEdge({
    required this.sourceNodeId,
    required this.targetNodeId,
    required this.relationship,
    required this.fact,
  });

  factory MemoryGraphEdge.fromJson(Map<String, dynamic> json) {
    return MemoryGraphEdge(
      sourceNodeId: json['source_node_id'] as String? ?? '',
      targetNodeId: json['target_node_id'] as String? ?? '',
      relationship: json['relationship'] as String? ?? '',
      fact: json['fact'] as String? ?? '',
    );
  }
}

/// **一次工作流执行轨迹** —— 成功/失败由质量分分档。
///
/// ⚠️ **「未知」是第三种状态** —— 没有质量分 ⇒ ⇒ 既不算成功，也不算失败
/// ⇒ ⇒ 不许塞进任何一边（那会让界面说错事实）。
class FlowTraceSummary {
  final String id;
  final String? flowId;
  final String source;
  final String? userInput;
  final double? qualityScore;
  final DateTime? createdAt;

  const FlowTraceSummary({
    required this.id,
    this.flowId,
    required this.source,
    this.userInput,
    this.qualityScore,
    this.createdAt,
  });

  factory FlowTraceSummary.fromJson(Map<String, dynamic> json) {
    final rawScore = json['quality_score'];
    return FlowTraceSummary(
      id: json['id'] as String? ?? '',
      flowId: json['flow_id'] as String?,
      source: json['source'] as String? ?? '',
      userInput: json['user_input'] as String?,
      qualityScore: rawScore is num ? rawScore.toDouble() : null,
      createdAt: DateTime.tryParse(json['created_at'] as String? ?? ''),
    );
  }

  /// **成功** —— 大脑那一份打分口径：成功的分**至少 0.5**。
  bool get isSuccess => (qualityScore ?? 0) >= 0.5;

  /// **失败** —— 有分但**不到 0.5**（超时失败 0.3 / 直接失败 0.0）。
  bool get isFailure => qualityScore != null && qualityScore! < 0.5;

  /// **未知** —— 没有质量分（这一格不该被算成失败）。
  bool get isUnknown => qualityScore == null;
}


// ---------------------------------------------------------------------------
// 类型/分类面（neuron `GET /v1/models/categories`）
// ---------------------------------------------------------------------------

/// **类型/分类面**的契约版本（客户端按它判「这一版我认识」）。
const String kNeuronCategoriesContract = 'neuron.models.categories/1';

/// 一个**模型类型**（类型轴那一维）—— neuron's 的原样。
class NeuronModelType {
  /// 类型 id（neuron's 的词：llm / asr / ocr …）。
  final String id;

  /// neuron's 给的显示名（原样，不翻译 —— 翻译＝客户端自造一份词表）。
  final String label;

  /// 性质（local）。
  final String kind;

  /// **是否属于本地模型页** —— false 的那一族不许进本地档位。
  final bool local;

  /// 这一档里有几条。
  final int? count;

  const NeuronModelType({
    required this.id,
    required this.label,
    required this.kind,
    required this.local,
    this.count,
  });
}

/// 一个**可用性分类**（分类轴那一维）—— **闭集六族**。
class NeuronCategory {
  /// 分类 id（local_ready / cloud_only / …）。
  final String id;

  /// neuron's 给的显示名（原样）。
  final String label;

  /// local ｜ cloud_api ｜ unsupported。
  final String kind;

  /// **是否属于本地模型页**（那三族「不可用」的是 false）。
  final bool local;

  /// 这一族**共有**的理由（neuron's 的原话；成员不一致时为空）。
  final String? reason;

  /// 这一族共几条。
  final int? count;

  const NeuronCategory({
    required this.id,
    required this.label,
    required this.kind,
    required this.local,
    this.reason,
    this.count,
  });
}

/// 一枚模型在**分类轴**上的落点（`model_categories` 的值）。
///
/// ⚠️ **字段名一字不改** —— neuron's `src/models/category.rs` 给什么就是
/// 什么（category / type / state / reason）⇒ ⇒ 客户端不许自己改名。
class NeuronModelCategoryEntry {
  /// 分类 id（local_ready / cloud_only / …）；空 ＝ 服务端没给。
  final String category;

  /// 类型 id（那一族没有本地类型时是 null）。
  final String? type;

  /// 这一条此刻的状态（neuron's 的词）。
  final String? state;

  /// neuron's 的**原话**理由（不许改写）。
  final String? reason;

  const NeuronModelCategoryEntry({
    required this.category,
    this.type,
    this.state,
    this.reason,
  });
}

/// **类型/分类面**（客户端看到的形状）。
class NeuronCategoryFace {
  /// 契约版本。
  final String contract;

  /// 类型轴（顺序＝neuron 给的顺序，客户端不重排）。
  final List<NeuronModelType> types;

  /// 分类轴（取值域＝neuron 说的那些，客户端不自己加）。
  final List<NeuronCategory> categories;

  /// id ⇒ 类型 id（一次查表就知道「它是哪一档」）。
  final Map<String, String> modelTypes;

  /// id ⇒ 分类落点 ＋ 原话理由。
  final Map<String, NeuronModelCategoryEntry> modelCategories;

  const NeuronCategoryFace({
    required this.contract,
    required this.types,
    required this.categories,
    required this.modelTypes,
    required this.modelCategories,
  });
}

String? _neuronStrOrNull(dynamic v) => v is String ? v : null;

/// **类型/分类面 ⇒ 客户端的形状** —— 纯函数（零 I/O）。
///
/// ⚠️ **读不到 ⇒ null**（不是「空的」）—— 「面读不到」与「面里没有条目」
/// 是两件不同的事 ⇒ ⇒ 界面要能说「读不到」，不许画一个空的档位栏装作
/// 「这台大脑没有类型」。
NeuronCategoryFace? parseNeuronCategoriesFace(Map<String, dynamic>? raw) {
  if (raw == null) return null;

  final types = <NeuronModelType>[];
  final rawTypes = raw['types'];
  if (rawTypes is List) {
    for (final t in rawTypes) {
      if (t is! Map) continue;
      final id = (_neuronStrOrNull(t['id']) ?? '').trim();
      if (id.isEmpty) continue;
      final label = (_neuronStrOrNull(t['label']) ?? '').trim();
      types.add(
        NeuronModelType(
          id: id,
          label: label.isEmpty ? id : label,
          kind: (_neuronStrOrNull(t['kind']) ?? 'local').trim(),
          local: t['local'] != false,
          count: t['count'] is int ? t['count'] as int : null,
        ),
      );
    }
  }

  final categories = <NeuronCategory>[];
  final rawCategories = raw['categories'];
  if (rawCategories is List) {
    for (final c in rawCategories) {
      if (c is! Map) continue;
      final id = (_neuronStrOrNull(c['id']) ?? '').trim();
      if (id.isEmpty) continue;
      final label = (_neuronStrOrNull(c['label']) ?? '').trim();
      categories.add(
        NeuronCategory(
          id: id,
          label: label.isEmpty ? id : label,
          kind: (_neuronStrOrNull(c['kind']) ?? 'local').trim(),
          local: c['local'] != false,
          reason: _neuronStrOrNull(c['reason']),
          count: c['count'] is int ? c['count'] as int : null,
        ),
      );
    }
  }

  final modelTypes = <String, String>{};
  final rawModelTypes = raw['model_types'];
  if (rawModelTypes is Map) {
    rawModelTypes.forEach((k, v) {
      final id = (k is String ? k : '').trim();
      final t = (_neuronStrOrNull(v) ?? '').trim();
      if (id.isNotEmpty && t.isNotEmpty) modelTypes[id] = t;
    });
  }

  final modelCategories = <String, NeuronModelCategoryEntry>{};
  final rawModelCategories = raw['model_categories'];
  if (rawModelCategories is Map) {
    rawModelCategories.forEach((k, v) {
      final id = (k is String ? k : '').trim();
      if (id.isEmpty || v is! Map) return;
      modelCategories[id] = NeuronModelCategoryEntry(
        category: (_neuronStrOrNull(v['category']) ?? '').trim(),
        type: _neuronStrOrNull(v['type']),
        state: _neuronStrOrNull(v['state']),
        reason: _neuronStrOrNull(v['reason']),
      );
    });
  }

  // ⚠️ **两面都空 ⇒ 当「读不到」** —— 一张空面不是「这一台没有任何类型」。
  if (types.isEmpty && categories.isEmpty) return null;

  final contract = (_neuronStrOrNull(raw['contract']) ?? '').trim();
  return NeuronCategoryFace(
    contract: contract.isEmpty ? kNeuronCategoriesContract : contract,
    types: types,
    categories: categories,
    modelTypes: modelTypes,
    modelCategories: modelCategories,
  );
}
