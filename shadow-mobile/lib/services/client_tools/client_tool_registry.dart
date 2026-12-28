import 'dart:convert';
import 'dart:math' show Random;
import 'dart:typed_data' show Uint8List;
import 'dart:ui' show Color;
// ⚠️ `TargetPlatform` 在 **package:flutter/foundation.dart** 里
// ⇒ ⇒ `dart:ui` **不导出**它（那里只有 `Color`）。
import 'package:flutter/foundation.dart' show TargetPlatform, debugPrint;

import '../../generated/l10n/app_localizations.dart';
import '../../l10n/current_l10n.dart';
import '../a2ui/a2ui_surface_events.dart';
import '../capabilities/accessibility_ops.dart';
import '../capabilities/capability.dart';
import '../capabilities/capability_tools.dart';
import '../capabilities/device_data_channel.dart';
import '../capabilities/intent_ops.dart';
import '../weather/weather_client.dart';
/// **客户端工具** —— 在**用户这台设备上**执行的那一半。
///
/// 大脑的 `tool_call` SSE 事件带着工具名和参数。工具分两种：
/// - **大脑本地工具**（`encephalon::tools`）：改大脑自己的状态；
/// - **客户端工具**（本文件）：改**用户眼前这台设备**的状态 —— 主题色、
///   明暗、窗口、剪贴板、通知。
///
/// 客户端执行完把结果回传大脑（`EncephalonClient.reportToolResult`），
/// 大脑再把结果喂回模型 —— 这一整条闭环就是「模型自己让客户端换主题」。
///
/// 与桌面端的关系：两端各有一份注册表，因为**能做什么由设备决定**
/// —— 手机没有窗口可最小化，桌面端没有麦克风权限可申请。
class ClientTool {
  final String name;

  /// 一句话说明这个工具干什么（显示在卡片上）。
  final String description;

  /// 要用户点头才执行吗？
  ///
  /// 「把主题换成靛蓝」这种**用户已经要求过**的动作不需要再问一遍；
  /// 但「删掉这条记忆」这种不可逆的动作必须先确认。
  final bool requiresApproval;

  /// 参数的 **JSON Schema** —— **告诉模型这个工具吃什么**。
  ///
  /// 没有它，模型只知道有 `set_theme` 这个工具，不知道它要一个 `color`
  /// 还是 `dark` ⇒ 只能瞎猜，或者干脆不调。
  ///
  /// **为什么是 `Map` 而不是一套 Dart 类型**：这份东西**就是 JSON**
  /// （要塞进发给模型的 `tools` 数组），再包一层类型只会多一次转换。
  ///
  /// ⚠️ **两端（手机 / 桌面）的同名工具必须导出同样的内容** ⇒ 不然同一个
  /// 模型在手机上和桌面上行为不一样。
  final Map<String, dynamic>? parameters;

  /// 这个工具要**哪一档设备能力**才能跑（可空）。
  ///
  /// ⚠️ 普通工具（`set_theme` 之类）**没有**能力这一说 ⇒ ⇒ 所以可空。
  /// 能力这一层是「**用户配的是能力、不是工具名**」那件事的落点
  /// （见 `capabilities/capability.dart`）⇒ ⇒ 同一个能力下的读 / 写工具
  /// 共享同一档授权 ⇒ ⇒ 授权语义对用户是稳定的。
  ///
  /// ⚠️ **2026-11-03**：这个字段是 `services/capabilities/capability_tools.dart`
  /// （设备能力工具：日历 / 联系人 / 短信 / 相册）需要的 —— 那个文件把
  /// `capability: Capability.xxx` 传进来 ⇒ ⇒ 而这里原来**没有**这个参数
  /// ⇒ ⇒ `dart analyze` 报 `undefined_named_parameter`。
  final Capability? capability;

  /// 真正干活的地方。**抛异常 = 执行失败**（错误会回传给大脑，
  /// 这样模型知道自己这条路走不通，而不是卡在等结果上）。
  final Future<Object?> Function(Map<String, dynamic> args) execute;

  /// 需要**本次工具调用**上下文的执行入口（可选）。
  ///
  /// ⚠️ 单开一格而不是改 [execute] 的签名：三十多个工具与它们的判据都按
  /// 单参形状写死 ⇒ ⇒ 改签名会把它们全部变成编译错。只有真的需要
  /// `toolCallId` 的工具（记账的幂等键）才走这一格；
  /// 执行方**优先用这一格**（见 `chat_provider._runToolCall`）。
  final Future<Object?> Function(
    Map<String, dynamic> args,
    ClientToolContext ctx,
  )?
  executeWithContext;

  const ClientTool({
    required this.name,
    required this.description,
    this.requiresApproval = false,
    this.parameters,
    this.capability,
    required this.execute,
    this.executeWithContext,
  });
}

/// 执行客户端工具时可以带上的**本次调用**上下文。
class ClientToolContext {
  /// 这次工具调用的稳定 id（同一次调用重试/重批复用同一个）——
  /// 记账的 `clientEntryId` 由它派生 ⇒ ⇒ 网络失败重试不会重复入账。
  final String? toolCallId;

  /// 这一轮用户发的图在资料库里的 artifactId（发送那一刻归档）。
  /// 记账的**证据图**取第一张（订单截图）。
  final List<String> attachmentArtifactIds;

  const ClientToolContext({
    this.toolCallId,
    this.attachmentArtifactIds = const <String>[],
  });
}

/// 一条工具调用的执行结果。
class ClientToolOutcome {
  final bool ok;
  final Object? result;
  final String? errorText;

  const ClientToolOutcome.success(this.result)
    : ok = true,
      errorText = null;

  const ClientToolOutcome.failure(this.errorText)
    : ok = false,
      result = null;
}

/// 一次工具调用的状态。
enum ToolCallStatus {
  /// 刚收到 `tool_call`，还没开始执行。
  pending,

  /// 正在执行。
  running,

  /// 等用户点头（工具声明了 `requiresApproval`）。
  awaitingApproval,

  /// 执行成功。
  succeeded,

  /// 执行失败 —— 工具抛异常、或者大脑不认这个工具。
  failed,
}

/// 这一次的结果**是谁交付**的。
///
/// ⚠️ **为什么多这一档**（2026-11-23 界面那一格）：叶区**自己**跑的工具
/// ⇒ ⇒ 结果**这一轮**已经被模型用掉了 ⇒ ⇒ **不存在**「还没回传大脑」
/// 这一格 ⇒ ⇒ 卡片上那两句「reported／NOT reported to encephalon」
/// 在这一路上**都是假话** ⇒ ⇒ 所以要有第三档 [ToolCallDelivery.local]。
///
/// ⚠️ **可空** ⇒ ⇒ null ＝ 老那一路（靠 [ToolCallModel.reported] 那一格说）
/// ⇒ ⇒ **既有**卡片一个字不用改。
enum ToolCallDelivery {
  /// 客户端跑完、结果**随下一次请求**带回去（老那一路）。
  inline,

  /// **大脑自己**跑的工具 ⇒ ⇒ 结果**这一轮**已经被模型用掉了。
  local,
}

/// 一次工具调用的完整记录 —— 对话流里那张卡片的数据源。
class ToolCallModel {
  /// 调用 id。大脑**带** id 时用大脑那个（`tool_call_id`），
  /// 大脑没带（旧版大脑）时客户端自己合成一个 ——
  /// 这样「结果回传」和「卡片」才能对上号。
  final String id;

  /// 工具名。
  final String name;

  /// 工具说明（来自客户端注册表；未知工具没有）。
  final String? description;

  /// 这个调用要的是**哪一档设备能力**（可空）。
  ///
  /// ⚠️ 只有能力工具（读日历 / 写日历 / 联系人 / 短信 / 相册）有
  /// ⇒ ⇒ 普通工具（`set_theme`）是 null。
  ///
  /// ⚠️ 授权卡片靠它把 `calendar_read_events` 翻成「读取日历」——
  /// 用户点头前看到的必须是**人话**，不是工具名。
  final Capability? capability;

  /// 这次调用**需要哪些权限**（能力级 token）。
  ///
  /// ⚠️ 它是**工具真实**要的那一档 ⇒ ⇒ **不是** agent 声明的那一档
  /// ⇒ ⇒ 两者对不上时，这次调用**根本不会执行**
  /// ⇒ ⇒ 所以卡片上显示的这份是「**实际要什么**」，不是「它说它要什么」。
  final List<String> requiredPermissions;

  /// 工具参数。
  final Map<String, dynamic> args;

  final ToolCallStatus status;

  /// 执行结果（成功时）。
  final Object? result;

  /// 失败原因（失败时）。
  final String? errorText;

  /// 执行耗时（毫秒）。
  final int? latencyMs;

  /// 这次调用**画出来**的 surface（内联渲染用）。
  ///
  /// ⚠️ 它是**界面**那一半 —— 模型那一半只有 `report`（见
  /// [pickReportPayload]）⇒ ⇒ 组件树不进模型上下文。
  ///
  /// ⚠️ 只有**画得出**的 surface 才会进来（`beginRendering` 才有根组件）
  /// ⇒ ⇒ 只有 `surfaceUpdate` 的那些**不进来** ⇒ ⇒ 不画半成品。
  final List<String> a2uiSurfaceIds;

  /// 结果**有没有成功回传给大脑**。
  ///
  /// 这是两件事：工具在本地跑成了 ≠ 大脑知道了。两端要分开显示，
  /// 否则「本地换了主题、大脑那头模型还在等」会被看成成功。
  final bool reported;

  /// 回传失败的原因（工具本身成功，但结果没送回大脑）。
  final String? reportErrorText;

  /// 结果**是谁交付**的（**可空** ⇒ ⇒ null ＝ 老那一路：靠 [reported] 那一格说）。
  ///
  /// ⚠️ **为什么多这一档**（2026-11-23 界面那一格）：叶区**自己**跑的工具
  /// ⇒ ⇒ 结果**这一轮**已经被模型用掉了 ⇒ ⇒ **不存在**「还没回传大脑」
  /// 这一格 ⇒ ⇒ 卡片上那两句「reported／NOT reported to encephalon」
  /// 在这一路上**都是假话** ⇒ ⇒ 所以要有第三档 [ToolCallDelivery.local]。
  final ToolCallDelivery? delivery;

  const ToolCallModel({
    required this.id,
    required this.name,
    this.description,
    this.capability,
    this.requiredPermissions = const [],
    this.args = const {},
    this.status = ToolCallStatus.pending,
    this.result,
    this.errorText,
    this.latencyMs,
    this.reported = false,
    this.reportErrorText,
    this.a2uiSurfaceIds = const [],
    this.delivery,
  });

  ToolCallModel copyWith({
    String? description,
    Capability? capability,
    List<String>? requiredPermissions,
    Map<String, dynamic>? args,
    ToolCallStatus? status,
    Object? result,
    String? errorText,
    int? latencyMs,
    bool? reported,
    String? reportErrorText,
    List<String>? a2uiSurfaceIds,
    ToolCallDelivery? delivery,
  }) {
    return ToolCallModel(
      id: id,
      name: name,
      description: description ?? this.description,
      capability: capability ?? this.capability,
      requiredPermissions: requiredPermissions ?? this.requiredPermissions,
      args: args ?? this.args,
      status: status ?? this.status,
      result: result ?? this.result,
      errorText: errorText ?? this.errorText,
      latencyMs: latencyMs ?? this.latencyMs,
      reported: reported ?? this.reported,
      reportErrorText: reportErrorText ?? this.reportErrorText,
      a2uiSurfaceIds: a2uiSurfaceIds ?? this.a2uiSurfaceIds,
      delivery: delivery ?? this.delivery,
    );
  }
}

/// 客户端工具注册表 —— 工具名 → 工具。
class ClientToolRegistry {
  final Map<String, ClientTool> _tools;

  ClientToolRegistry([Iterable<ClientTool> tools = const []])
    : _tools = {for (final t in tools) t.name: t};

  ClientTool? lookup(String name) => _tools[name];

  bool supports(String name) => _tools.containsKey(name);

  Iterable<String> get names => _tools.keys;
}

/// 大脑 `tool_call.args` 的线上形态有**两种**，必须都认：
/// - **字符串**（JSON 文本）—— 大脑的 `EncephalonStreamEvent::ToolCall`
///   里 `args: String`，serde 序列化出来就是一段 JSON 文本；
/// - **对象** —— 有些路径传的是已经拆好的 map。
///
/// 认错的后果很具体：拿到字符串还当对象用 ⇒ 参数全是空的，
/// 「把主题换成靛蓝」会退化成「换成默认色」，而且**看不出哪里错了**。
Map<String, dynamic> parseToolArgs(Object? raw) {
  if (raw == null) return <String, dynamic>{};
  if (raw is Map) {
    return Map<String, dynamic>.from(raw);
  }
  if (raw is String) {
    final text = raw.trim();
    if (text.isEmpty) return <String, dynamic>{};
    try {
      final decoded = jsonDecode(text);
      if (decoded is Map) return Map<String, dynamic>.from(decoded);
      return <String, dynamic>{'value': decoded};
    } catch (_) {
      // 不是 JSON —— 当成纯文本参数，别把整个调用丢掉。
      return <String, dynamic>{'value': text};
    }
  }
  return <String, dynamic>{'value': raw};
}

/// 把注册表导成 OpenAI 的 `tools` 数组 —— **发给模型的那一份**。
///
/// 大脑把它透传给 LLM；模型决定调某个工具时，大脑再把 `tool_call` 事件
/// 发回这台设备 ⇒ 这就是「模型自己让客户端换主题」的**起点**。
///
/// ⚠️ **两端（手机 / 桌面）的同名工具必须导出同样的内容** ⇒ 不然同一个模型
/// 在手机上和桌面上行为不一样。
///
/// 没有 `parameters` 的工具 ⇒ 参数表是空的 ⇒ 模型只能不带参数调它 ⇒ 工具
/// 自己会明确失败（不默默什么也不做）。
List<Map<String, dynamic>> toOpenAiTools(
  ClientToolRegistry registry, {
  /// **要排除的工具名** —— 它们**不出现在**发给模型的那一份里。
  ///
  /// ⚠️ **为什么需要**：用户把某个能力设成「彻底关闭」⇒ ⇒ 那个能力对
  /// 模型**不存在** ⇒ ⇒ 模型**不该**在 `tools` 数组里看见它
  /// ⇒ ⇒ 否则模型会浪费回合去调一个必然被拒的工具。
  ///
  /// ⚠️ **可选带默认值** ⇒ ⇒ 旧的调用点 `toOpenAiTools(registry)` 不受影响
  /// ⇒ ⇒ 跨端闸与兄弟的既有测试都照旧跑。
  Set<String> excludedNames = const {},
}) {
  return registry.names
      .where((name) => !excludedNames.contains(name))
      .map((name) {
    final tool = registry.lookup(name)!;
    return <String, dynamic>{
      'type': 'function',
      'function': <String, dynamic>{
        'name': tool.name,
        'description': tool.description,
        'parameters': tool.parameters ?? <String, dynamic>{
          'type': 'object',
          'properties': <String, dynamic>{},
        },
      },
    };
  }).toList();
}

/// 「档位 = 彻底关闭」的那些能力，对应的**工具名**。
///
/// ⚠️ **为什么按能力挑、而不是让调用方按工具名挑**：用户配的是**能力**
/// ⇒ ⇒ 同一个能力下的读 / 写工具共享同一档 ⇒ ⇒ 过滤也必须按能力走
/// ⇒ ⇒ 否则「关了读日历」可能只挡住读、却漏了写。
///
/// ⚠️ 普通工具（`set_theme` 之类）**没有**能力 ⇒ ⇒ 永远不在这个集合里
/// ⇒ ⇒ 「彻底关闭日历」不会误伤换主题。
Set<String> disabledCapabilityToolNames(
  ClientToolRegistry registry,
  AuthorizationMode Function(Capability capability) modeFor,
) {
  final out = <String>{};
  for (final name in registry.names) {
    final capability = registry.lookup(name)?.capability;
    if (capability == null) continue;
    if (modeFor(capability) == AuthorizationMode.disabled) out.add(name);
  }
  return out;
}

/// 「**这个平台压根没有**」的那些能力，对应的工具名。
///
/// ⚠️ iOS 没有公开的短信读取 API ⇒ ⇒ 短信这个能力在 iOS 上**不存在**
/// ⇒ ⇒ 那个工具**不该**出现在发给模型的 `tools` 数组里
/// ⇒ ⇒ 否则模型会调一个**注定失败**的工具 ⇒ ⇒ 白白浪费一个回合
/// ⇒ ⇒ 而且用户看到的是「报错」而不是「这平台没有这能力」。
///
/// ⚠️ 这一条与「用户关掉了某个能力」**语义不同**（一个是平台没有，
/// 一个是用户不让用）⇒ ⇒ 但对模型来说**效果一样**（都看不见）
/// ⇒ ⇒ 于是两件事都归到「不该给模型看」这一类。
Set<String> unsupportedCapabilityToolNames(
  ClientToolRegistry registry, {
  TargetPlatform? platform,
}) {
  final out = <String>{};
  for (final name in registry.names) {
    final capability = registry.lookup(name)?.capability;
    if (capability == null) continue;
    if (!capabilitySupportedOn(capability, platform: platform)) out.add(name);
  }
  return out;
}

/// 取 surface 的**原始事件** —— 注入进来的。
///
/// ⚠️ **为什么注入**：工具这一层不该自己去碰大脑的地址 / 钥匙
/// ⇒ ⇒ 真相源是 [A2uiAgentService]（它已经在用既有传输与凭据）
/// ⇒ ⇒ 单测里换成喂 fixture 的假 fetcher 就行。
typedef A2uiSurfaceEventFetcher =
    Future<List<Map<String, Object?>>> Function(String view);

/// 一份工具结果有**两个读者**：**界面**（要整棵组件树）与**模型**（要一句话）。
///
/// ⚠️ 把组件树原样喂回模型 ⇒ 模型上下文被一堆 JSON 淹了 ⇒ ⇒
/// 这里只把 `report` 那一句交出去 ⇒ ⇒ 界面那份仍然完整。
///
/// ⚠️ **产物引用（`artifacts`）跟着 report 一起过去**（2026-11-20 资料库
/// 那一刀）：那是一份**只有 id／mime／名字的引用清单**（几十字节），
/// **没有 base64** ⇒ ⇒ 大脑把它逐字落进 `[tool_result]` 轮文本 ⇒ ⇒
/// 重开会话时客户端从轮文本把引用解析回来、按引用取回字节重画图片卡。
/// ——没有这一步，「聊天里生成的图重开就没了」修不了。
///
/// ⚠️ 没有 `report` 的工具**原样回传**（别把别人的结果改形状）。
///
/// ⚠️ **与桌面端 `pickReportPayload` 同一处规则**
/// （`shadow-desktop/src/lib/clientTools.ts`）
/// ⇒ ⇒ 两端给模型看的东西一样。
Object? pickReportPayload(Object? result) {
  if (result is Map) {
    final report = result['report'];
    if (report is String && report.trim().isNotEmpty) {
      final refs = artifactRefsOf(result);
      return <String, Object?>{
        'report': report,
        if (refs.isNotEmpty) 'artifacts': refs,
      };
    }
  }
  return result;
}

/// 工具结果里的**产物引用清单**（`{ artifacts: [{ id, mime, name, size? }] }`）。
///
/// ⚠️ **只有引用，永无 base64** —— 这份清单会进模型上下文、也会落进
/// 会话历史 ⇒ 塞字节就是把几百 KB 摊进上下文。
/// ⚠️ 认不出的条目**跳过**（不抛）。
List<Map<String, Object?>> artifactRefsOf(Object? result) {
  if (result is! Map) return const [];
  final artifacts = result['artifacts'];
  if (artifacts is! List) return const [];
  final out = <Map<String, Object?>>[];
  for (final item in artifacts) {
    if (item is! Map) continue;
    final id = item['id'];
    if (id is! String || id.isEmpty) continue;
    out.add(<String, Object?>{
      'id': id,
      'mime': item['mime'] is String ? item['mime'] as String : '',
      'name': item['name'] is String ? item['name'] as String : '',
      if (item['size'] is String && (item['size'] as String).isNotEmpty)
        'size': item['size'] as String,
    });
  }
  return out;
}

/// **产物归档器** —— 生成的东西进资料库（文档面 `kind=artifact`）。
///
/// ⚠️ **注入的是纯运输那一半**（DocumentsClient 的 upload）—— 工具这一层
/// 不该自己去碰大脑的地址／钥匙（与 `generateImage` 同一条家法）。
/// 单测里可以塞假实现（或干脆不传 ⇒ 不归档 ⇒ 界面照旧能看，只是
/// 资料库里没有、重开会话取不回 —— 如实，不装）。
typedef ArchiveImageFn =
    Future<Map<String, dynamic>> Function({
      required String name,
      required Uint8List bytes,
      required String mime,
      String? text,
      String? source,
    });

/// 视频那一半：**先把上游 CDN 的 mp4 下载下来**（那个链接**有时效**，
/// 过期就永远取不回）再归档。回 `{id, mime, name}`（文档面那条）。
typedef ArchiveVideoFromUrlFn =
    Future<Map<String, dynamic>> Function({
      required String url,
      required String taskId,
      required String model,
      String? text,
      String? source,
    });

/// **重开会话时**从大脑落账的 `[tool_result]` 轮文本里解析工具回传。
///
/// 大脑的落账形状（`shadow.rs` `format_tool_result`）：
/// `[tool_result] {name} → ok|failed: {payload}` —— payload 是客户端
/// 回传的 `result` Value 原样序列化（对象 ⇒ 紧凑 JSON；字符串 ⇒ 原文）。
///
/// ⚠️ **取第一处分隔符** —— name 里不会有 `→ ok:`，但 payload（report
/// 那句话）里**可能**有 ⇒ ⇒ 从第一处切开，后面整段都是 payload。
/// ⚠️ JSON 解不动的**原样当字符串**（老轮次、非 JSON 的回传）——
/// 解析失败回落文本泡，不崩、不装。
({String name, bool ok, Object? payload})? parseToolResultTurnText(String text) {
  const prefix = '[tool_result] ';
  if (!text.startsWith(prefix)) return null;
  final rest = text.substring(prefix.length);
  var idx = rest.indexOf(' → ok: ');
  var ok = true;
  var sepLen = ' → ok: '.length;
  final failedIdx = rest.indexOf(' → failed: ');
  if (failedIdx != -1 && (idx == -1 || failedIdx < idx)) {
    idx = failedIdx;
    ok = false;
    sepLen = ' → failed: '.length;
  }
  if (idx <= 0) return null;
  final name = rest.substring(0, idx).trim();
  if (name.isEmpty) return null;
  final payloadText = rest.substring(idx + sepLen);
  Object? payload = payloadText;
  try {
    payload = jsonDecode(payloadText);
  } on FormatException {
    // 不是 JSON ⇒ 原样当字符串（老轮次长得就是这样）。
  }
  return (name: name, ok: ok, payload: payload);
}

/// **重开会话时**把带产物引用的 `[tool_result]` 轮**重建成工具卡**。
///
/// 生成图片那条链的重开修复：生成时客户端把图归档进资料库、回传载荷带上
/// `artifacts` 引用 ⇒ 大脑逐字落进轮文本 ⇒ 这里把轮文本解析回来、
/// 重建出一张**按引用取字节**的工具卡（字节从资料库取回，不在历史里）。
///
/// 返回 null = 这条轮没有可重建的东西（老轮次、没有产物引用的回传）⇒
/// 照旧画文本泡 —— **不装**（没有图硬画一张 = 失败长得像成功）。
///
/// ⚠️ `id` 是**合成的**（轮文本里没有 call id）⇒ 前缀 `restored-` 让
/// 它在界面上不可能与真调用的 id 相撞。
ToolCallModel? restoredToolCallFromTurnText(String text, {required DateTime at}) {
  final parsed = parseToolResultTurnText(text);
  if (parsed == null) return null;
  final payload = parsed.payload;
  if (payload is! Map) return null;
  final refs = artifactRefsOf(payload);
  if (refs.isEmpty) return null;
  final report = payload['report'] is String
      ? payload['report'] as String
      : parsed.name;
  final images = <Map<String, dynamic>>[
    for (final ref in refs)
      if ((ref['mime'] as String? ?? '').startsWith('image/'))
        <String, dynamic>{
          'artifactId': ref['id'],
          'mime': ref['mime'] ?? 'image/png',
          'size': ref['size'] ?? '',
        },
  ];
  Map<String, dynamic>? videoRef;
  for (final ref in refs) {
    if ((ref['mime'] as String? ?? '').startsWith('video/')) {
      videoRef = <String, dynamic>{
        'artifactId': ref['id'],
        'mime': ref['mime'] ?? 'video/mp4',
      };
      break;
    }
  }
  return ToolCallModel(
    id: 'restored-${at.millisecondsSinceEpoch}-${parsed.name}',
    name: parsed.name,
    status: parsed.ok ? ToolCallStatus.succeeded : ToolCallStatus.failed,
    result: <String, dynamic>{
      'report': report,
      'images': images,
      if (videoRef != null) 'video': videoRef,
      'artifacts': refs,
    },
    // ⚠️ 这条是**历史回放**：回传那件事早已发生过（落账本身就是凭证）。
    reported: true,
  );
}

/// 工具结果里**按引用**的图片条目 —— 重开重建的那一路：只有 `artifactId`
/// （字节在资料库里），没有 b64。
///
/// ⚠️ **同时带 b64 的条目不进来** —— 现场生成的图两个都有 ⇒ b64 那一支
/// 已经画了 ⇒ 这里再画一遍就是**重复**（同一次生成画两张）。
List<Map<String, Object?>> artifactImageRefsOf(Object? result) {
  if (result is! Map) return const [];
  final images = result['images'];
  if (images is! List) return const [];
  final out = <Map<String, Object?>>[];
  for (final item in images) {
    if (item is! Map) continue;
    final id = item['artifactId'];
    if (id is! String || id.isEmpty) continue;
    final b64 = item['b64'];
    if (b64 is String && b64.isNotEmpty) continue;
    out.add(<String, Object?>{
      'artifactId': id,
      'mime': item['mime'] is String && (item['mime'] as String).isNotEmpty
          ? item['mime'] as String
          : 'image/png',
    });
  }
  return out;
}

/// 工具执行结果里的**图片附件**（`{ images: [{ b64, size, mime? }] }`），
/// 解成字节给 `tool_call_card` 渲染。
///
/// ⚠️ **shape 是两端共用的契约**：桌面端同一形状的解析在
/// `shadow-desktop/src/lib/clientTools.ts` 的 `imageAttachmentsOf`
/// ⇒ ⇒ 改这里必须连桌面端一起改（工具参数表有闸盯着，渲染形状靠这条注释守）。
///
/// ⚠️ 认不出的条目**跳过**（不抛）—— 一张坏图不该把整块结果画崩；
/// base64 解不动的也跳过。
List<Uint8List> imageAttachmentBytesOf(Object? result) {
  if (result is! Map) return const [];
  final images = result['images'];
  if (images is! List) return const [];
  final out = <Uint8List>[];
  for (final item in images) {
    if (item is! Map) continue;
    final b64 = item['b64'];
    if (b64 is! String || b64.isEmpty) continue;
    try {
      out.add(base64Decode(b64));
    } catch (e) {
      // 解不动的条目跳过（不把整块结果画崩）—— 但**要出声**：
      // 静默跳过＝「数据坏了」没人知道（失败长得像成功）。
      debugPrint('imageAttachmentBytesOf: 跳过一个解不动的条目: $e');
    }
  }
  return out;
}

/// 工具结果里带的 surface id —— 内联渲染用。
///
/// ⚠️ **只有 `beginRendering` 才算数** ⇒ 只有 `surfaceUpdate` 那些
/// ⇒ 组件还在缓存里 ⇒ 画不出东西 ⇒ ⇒ 不画半成品。
List<String> a2uiSurfaceIdsFromToolResult(Object? result) {
  if (result is! Map) return const [];
  final events = result['a2ui_events'];
  if (events is! List) return const [];
  final maps = <Map<String, Object?>>[];
  for (final event in events) {
    if (event is Map) maps.add(Map<String, Object?>.from(event));
  }
  return a2uiRenderableSurfaceIdsFromEvents(maps);
}

/// 移动端内置的客户端工具。
///
/// 主题色的两端色调由 `app_colors.dart` 的 `deriveAccentTones` 派生
/// （与桌面端 `accent.g.ts` 同一套算法）：两端算出来的明暗两端色调必须
/// 一致，否则「模型让手机换主题」换出来的颜色和桌面端对不上。
/// **参考图 ⇒ ⇒ 字节**（data URL / 宿主解析）。
///
/// ⚠️ **data URL 自己解**；`artifact:` / `last` 交给**宿主**（它才知道
/// 资料库与这一轮发了什么）⇒ ⇒ 宿主解不出来 ⇒ ⇒ **没有** ⇒ ⇒ 明确失败。
Future<List<int>?> _resolveReferenceImageBytes(
  String spec,
  ReferenceImageResolver? resolver,
) async {
  if (spec.startsWith('data:')) {
    final comma = spec.indexOf(',');
    if (comma < 0) return null;
    try {
      return base64Decode(spec.substring(comma + 1));
    } catch (_) {
      return null;
    }
  }
  if (resolver == null) return null;
  return resolver(spec);
}

/// **参考图解析器** —— 「模型给的那一串」⇒ ⇒ **字节**。
///
/// ⚠️ **为什么是字节**：data URL 的 base64 在**注册表**那一层拼（那儿
/// 有 `dart:convert`）⇒ ⇒ 宿主（chat provider）只负责**取回**。
///
/// ⚠️ **认三种写法**（2026-11-26 用户逐字：「图片生成工具不支持图参考
/// 生成」）：`data:` URL ／ `artifact:<id>`（资料库里那张）／ `last`
/// （用户刚发的那张）。
typedef ReferenceImageResolver = Future<List<int>?> Function(String spec);

ClientToolRegistry buildMobileClientTools({
  required Future<void> Function(Color color) setAccentColor,
  required Future<void> Function(bool dark) setDarkMode,
  // ⚠️ **「跟随系统」那一半**（明暗档的默认档）—— **可空**（不是 required）：
  // 理由同下面那几条 ⇒ 既有那十来个调用点（测试里构造注册表的地方）不必
  // 全改 ⇒ 不接 ⇒ 工具对 `system=true` **响亮失败**
  // （「没接线」绝不长得像「跟随了」）。宿主（chat provider）**必须**接。
  Future<void> Function()? setFollowSystem,
  // ⚠️ **必填** —— 没有它就没有 `show_a2ui_surface` 这个工具
  // ⇒ ⇒ 两端发给模型的 `tools` 数组会**不一样**
  // ⇒ ⇒ 同一个模型在手机上叫不出它 ⇒ ⇒ 「两端一致」就破了。
  required A2uiSurfaceEventFetcher fetchSurfaceEvents,
  // ⚠️ **给模型看的那句话走真的 l10n** —— 默认取**当前语言**
  // （`currentL10n()`：设备语言就是界面语言）。
  // ⇒ 注入是为了**测**：单测要能钉住「英文系统里那句话**就是英文**」
  // ⇒ ⇒ 不然「硬编码中文」在中文机器上**测不出来**。
  AppLocalizations Function()? l10nProvider,
  // 设备数据通道（读日历 / 写日历 / 联系人 / 短信 / 相册）——
  // ⚠️ **可注入**是为了单测能塞一个假通道进来 ⇒ ⇒ 单测不必真的连原生层。
  DeviceDataChannel deviceDataChannel = const DeviceDataChannel(),
  // 无障碍那一层（读屏 / 点击 / 滑动）——
  // ⚠️ **同样可注入**：否则单测只能测到「服务没开 ⇒ 失败」，
  // ⇒ ⇒ 测不到「服务已开 ⇒ 真的会去点」那条正路径。
  AccessibilityOps? accessibilityOps,
  // ⚠️ **Intent 快捷路径那一层**（发邮件 / 建联系人 / 建日程 / 地图 / Wi-Fi 设置）
  // —— **可注入**（与 [accessibilityOps] 同一个理由：单测塞假的进去 ⇒ ⇒
  // 不必真的把目标 app 拉起来 ⇒ ⇒ 「真的转交了」那条正路径才钉得住）。
  //
  // ⚠️ **可空**：没接 ⇒ ⇒ 工具**响亮失败**（「没接线」绝不长得像「已转交」）。
  IntentOps? intentOps,
  // ⚠️ **必填** —— 没有它就没有 `generate_image` 这个工具
  // ⇒ ⇒ 两端发给模型的 `tools` 数组会**不一样**（桌面端总有它）
  // ⇒ ⇒ 同一个模型在手机上叫不出它 ⇒ ⇒ 「两端一致」就破了。
  // 注入的是**纯运输**那一半（`EncephalonClient.generateImage`）；
  // 解析与 report 的 l10n 都在下面工具定义里（与桌面端同构）。
  required Future<Map<String, dynamic>> Function(Map<String, dynamic> body) generateImage,
  // ⚠️ **可空**（不是 required）—— 没有它就没有 `generate_video` 这个工具
  // ⇒ ⇒ 两端发给模型的 `tools` 数组会**不一样**（桌面端总有它）
  // ⇒ ⇒ 同一个模型在手机上叫不出它 ⇒ ⇒ 「两端一致」就破了。
  //
  // ⚠️⚠️ **为什么不是 required** —— 那会让**既有那十来个调用点**（测试里
  // 构造注册表的地方）全部编不过 ⇒ ⇒ 其中有**兄弟在飞面**的文件 ⇒ ⇒ 本刀
  // 不去动它们 ⇒ ⇒ 改成**可空** ＋ 缺了就**响亮失败**（见下面 execute）
  // ⇒ ⇒ 「没接线」绝不会长得像「成功了」。
  //
  // ⚠️ 注入的是**纯运输**那一半（`EncephalonClient.generateVideo` /
  // `queryVideo`）；解析与 report 的 l10n 都在下面工具定义里（与桌面端同构）。
  Future<Map<String, dynamic>> Function(Map<String, dynamic> body)? generateVideo,
  Future<Map<String, dynamic>> Function(String taskId, String model)? queryVideo,
  // ⚠️ **视频生成的轮询预算**（**可注入** ⇒ ⇒ 判据不必真等三分钟）。
  //
  // ⚠️ 缺省 **180 秒** —— 官方那套视频要几十秒到几分钟 ⇒ ⇒ 同步等会撞
  // HTTP 超时 ⇒ ⇒ 这里有**明确的预算**。
  // ⚠️ **超时不许假装失败** —— 任务还在上游跑着 ⇒ ⇒ 报「还在生成」＋
  // 任务 id ⇒ ⇒ 用户过一会儿可以再来取（**失败长得像成功**的另一种形态
  // 是「超时被说成失败」）。
  Duration videoPollBudget = const Duration(milliseconds: 180000),
  // ⚠️ **轮询间隔**（同上，可注入 ⇒ ⇒ 判据能把它缩到毫秒级）。
  Duration videoPollInterval = const Duration(milliseconds: 3000),
  // 天气工具的**取数那一半** —— ⚠️ **可注入**（单测喂假响应，不必真连网）
  // ⇒ ⇒ 真连网那条路另用真机读数验（DNS / TLS / 上游形状）。
  WeatherClient? weatherClient,
  // ⚠️ **聊天背景的落盘那一半**（2026-11-17）—— **可注入**（单测塞假的
  // 进去 ⇒ ⇒ 判据不必真碰文件系统）＋ **可空**（宿主没接线 ⇒ ⇒ 工具
  // **响亮失败**，见 `CapabilityTools.setChatBackground`）。
  //
  // ⚠️ **为什么不是 required**：那会让**既有那十来个调用点**（测试里构造
  // 注册表的地方）全部编不过 ⇒ ⇒ 其中有**别人在飞面**的文件 ⇒ ⇒ 本刀
  // 不去动它们 ⇒ ⇒ 改成**可空** ＋ 缺了就**明确失败** ⇒ ⇒ 「没接线」
  // 绝不会长得像「成功了」。
  Future<void> Function(String? path)? setChatBackgroundPath,
  // ⚠️ **对话里刚发的那张图**（2026-12-04）—— `set_chat_background` 的
  // `attached=true` 那一半：**可空**（理由同上面那几条：既有测试构造注册表
  // 的地方不必全改）⇒ 不接 ⇒ 工具对 `attached=true` **响亮失败**
  // （「没接线」绝不长得像「设好了」）。
  //
  // ⚠️ 选取与落盘都在宿主那一半（**资料库优先、缓存兜底**，见
  // `ChatBackgroundService.resolveFromConversation`）⇒ ⇒ **模型只说
  // `attached=true`，从不递路径或 id** ⇒ ⇒ 不存在「模型指哪读哪」的面。
  Future<String> Function()? resolveAttachedBackground,
  // ⚠️ **资料库的归档那一半**（2026-11-20）—— **可空**（理由同上那几条：
  // 既有测试构造注册表的地方不必全改）⇒ 不传 ⇒ **不归档**：图在会话里
  // 照旧能看，只是资料库里没有、重开会话取不回 —— **如实降级**（结果里
  // 就没有 artifacts 引用，不是假装归档成功）。
  ArchiveImageFn? archiveImage,
  // 视频那一半：先把上游 CDN 的 mp4 下载下来再归档（链接有时效）。
  ArchiveVideoFromUrlFn? archiveVideoFromUrl,
  // ⚠️ **参考图解析**（可空）—— 宿主那一半（取回字节）。
  // ⚠️ **可空**：没接 ⇒ ⇒ 带参考图的调用**明确失败**（不许悄悄按文生图跑
  // ⇒ ⇒ 那会让用户以为「按这张图生成的」，其实生成的是另一张图）。
  ReferenceImageResolver? resolveReferenceImage,
  // ⚠️ **记账的运输那一半**（2026-11-29）—— **可空**（理由同上面那几条：
  // 既有测试构造注册表的地方不必全改）⇒ 不传 ⇒ 工具**响亮失败**
  // （「没接线」绝不长得像「已入账」）。
  //
  // 注入的是**纯运输**：`EncephalonClient.createBookkeepingEntry` /
  // `listBookkeepingEntries`；校验、幂等键与 report 都在下面的工具里
  // （与桌面端同构）。
  Future<Map<String, dynamic>> Function(Map<String, dynamic> draft)?
  createBookkeepingEntry,
  Future<Map<String, dynamic>> Function(Map<String, dynamic> query)?
  listBookkeepingEntries,
  // ⚠️ **冲正那一半**（2026-12-01）—— **可空**：不接 ⇒ 工具**响亮失败**
  // （「没接线」绝不长得像「已更正」）。
  //
  // ⚠️ 注入的是**纯运输**：传 (原笔 id, 冲正草稿) ⇒ ⇒ 大脑那边是
  // `POST /shadow/v1/bookkeeping/entries/{id}/reverse`。
  //
  // ⚠️ **产品语义（与 UI 那条路逐字同形）**：更正 ＝ **冲正原笔**（写反向
  // 新笔、原笔**不动**、留痕）**＋ 再记一条新的** ⇒ ⇒ 不许就地改写原笔
  // （那会绕过「更正留痕」这条裁定）。
  Future<Map<String, dynamic>> Function(String id, Map<String, dynamic> body)?
  reverseBookkeepingEntry,
  // ⚠️ **回收站那一半**（2026-12-03）—— **可空**：不接 ⇒ 工具**响亮失败**
  // （「没接线」绝不长得像「已删除」）。
  //
  // 注入的是**纯运输**：`EncephalonClient` 的 delete（软撤进回收站）／
  // restore（捞回）／purge（彻底抹掉，**不可恢复**）。UI 那条路（账目页）
  // 退场之后，这三格由聊天工具承接（`bookkeeping_delete`）。
  Future<void> Function(String id)? deleteBookkeepingEntry,
  Future<void> Function(String id)? restoreBookkeepingEntry,
  Future<void> Function(String id)? purgeBookkeepingEntry,
  // ⚠️ **影的名字**（2026-11-30）—— **可空**：不接 ⇒ 工具**响亮失败**。
  //
  // 用户说「你叫小影」时模型调这个工具 ⇒ ⇒ 名字落 AppConfigService
  // （关掉 App 还在）⇒ ⇒ 自我介绍、本体图中心都用它。
  // ⚠️ **模型不许自己起名**：名字只能来自用户的这句话（或设置页）。
  Future<void> Function(String? name)? setShadowName,
  // ⚠️ **「拍一帧给大脑」那一半**（2026-12-17 这一刀）—— **可空**：
  // 不接 ⇒ 工具**响亮失败**（「没接线」绝不长得像「拍到了」）。
  //
  // ⚠️ **为什么可空而不是必填**：必填会让**既有那十来个调用点**（测试里
  // 构造注册表的地方）全部编不过 ⇒ ⇒ 其中有**别人在飞面**的文件 ⇒ ⇒
  // 本刀不去动它们 ⇒ ⇒ 改成可空 ＋ 缺了就**响亮失败**。
  //
  // ⚠️ **回什么**：`{ok, camera_id, bytes}` 或 `{ok:false, error}` ⇒ ⇒
  // 大脑那边拿它当**设备回报**（失败原因原样冒给用户 ⇒ 不许静默）。
  Future<Map<String, dynamic>> Function()? captureVisualSnapshot,
}) {
  final l10n = l10nProvider ?? currentL10n;
  // ⚠️ **一个视频任务的工具结果** —— **成功 / 还在跑** 两种形状。
  //
  // ⚠️ **失败不走这里** —— 上游说 failed / cancelled ⇒ ⇒ **抛出去**（让
  // 这一次工具调用真的是失败的）⇒ ⇒ 不许做成一句「生成失败」的报告 ⇒ ⇒
  // 那会让模型把失败说成「视频好了」。
  Map<String, dynamic> videoToolResult(
    Map<String, dynamic> view,
    String taskId,
    String model,
  ) {
    final url = view['url'] as String?;
    final status = (view['status'] as String?) ?? 'unknown';
    if (status == 'succeeded' && url != null && url.isNotEmpty) {
      return <String, dynamic>{
        'report': l10n().clientToolsVideoGenerated(url),
        'video': <String, dynamic>{
          'url': url,
          'status': status,
          'task_id': taskId,
          'model': model,
        },
      };
    }
    return <String, dynamic>{
      'report': l10n().clientToolsVideoProcessing(taskId, model),
      'video': <String, dynamic>{
        'task_id': taskId,
        'status': 'processing',
        'model': model,
      },
    };
  }
  // ⚠️ **视频的归档那一半**（2026-11-20 资料库那一刀）—— 成功形状的回包
  // **当场**把上游 CDN 的 mp4 下载下来归档进文档面（那个链接**有时效**
  // ⇒ 过期就永远取不回 ⇒ 资料库那条目就废了）。失败**不掩盖生成成功**
  // —— 视频还是这个 url（report 里照旧带着），只是资料库里没有 ⇒
  // 顶层 `archiveErrorText` 如实说（不静默）。
  Future<Map<String, dynamic>> archiveVideoIfNeeded(
    Map<String, dynamic> result,
  ) async {
    final video = result['video'];
    if (archiveVideoFromUrl == null || video is! Map) return result;
    final url = video['url'];
    if (url is! String || url.isEmpty) return result;
    try {
      final doc = await archiveVideoFromUrl(
        url: url,
        taskId: video['task_id'] is String ? video['task_id'] as String : '',
        model: video['model'] is String ? video['model'] as String : '',
        source: 'generate_video',
      );
      final id = doc['id'];
      if (id is String && id.isNotEmpty) {
        final out = Map<String, dynamic>.from(result);
        out['video'] = <String, dynamic>{
          ...Map<String, dynamic>.from(video),
          'artifactId': id,
        };
        out['artifacts'] = <Map<String, Object?>>[
          <String, Object?>{
            'id': id,
            'mime': doc['mime'] as String? ?? 'video/mp4',
            'name': doc['name'] as String? ?? '',
          },
        ];
        return out;
      }
    } catch (e) {
      return <String, dynamic>{...result, 'archiveErrorText': '$e'};
    }
    return result;
  }
  final weather = weatherClient ?? WeatherClient();
  // 能力工具的**执行器** —— 工具定义在下面（必须是**字面量**形式，
  // 跨端对齐闸要看得见），干活的那一半在 `capabilities/capability_tools.dart`。
  final capabilityTools = CapabilityTools(
    channel: deviceDataChannel,
    accessibility: accessibilityOps,
    intent: intentOps,
    setChatBackgroundPath: setChatBackgroundPath,
    resolveAttachedBackground: resolveAttachedBackground,
  );
  return ClientToolRegistry([
    ClientTool(
      name: 'set_theme',
      description: 'Change the app theme colour',
      // **参数声明（给模型看的那一份）** —— 没有它，模型不知道这个工具
      // 要一个 `color` 还是 `dark` ⇒ 只能瞎猜。
      //
      // 三个参数都**不是必填**：`color` / `system` / `dark` 给哪个都算一次合法调用，
      // 一个都不给时工具**明确失败**（不默默什么也不做）。
      //
      // ⚠️ **`system`（跟随系统）不能省** —— 明暗档有三档之后，用户说「跟随系统」
      // 而工具只认 `dark: true/false` ⇒ 模型只能把它翻成**某一档** ⇒ 界面看着
      // 像成功了，其实把用户钉死在一档上（系统翻面它不跟）⇒ 那是失败长得像成功。
      //
      // ⚠️ **这段和桌面端 `clientTools.ts` 里的一字不差** —— 两端发给模型的
      // 东西不一样的话，同一个模型在手机上和桌面上行为就不一样。
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'color': <String, dynamic>{
            'type': 'string',
            'description':
                'Hex colour in #RRGGBB form, e.g. #4F46E5. Use this to change the accent colour.',
          },
          'dark': <String, dynamic>{
            'type': 'boolean',
            'description':
                'true = switch to dark mode, false = switch to light mode. Use this when the user only asks for light/dark.',
          },
          'system': <String, dynamic>{
            'type': 'boolean',
            'description':
                'true = follow the system light/dark setting. Use this when the user asks to follow the system.',
          },
        },
      },
      execute: (args) async {
        final color = _parseColor(args['color']);
        if (color != null) {
          await setAccentColor(color);
          return <String, dynamic>{'applied': 'accent', 'color': args['color']};
        }

        // 「跟随系统」排在 `dark` **前面** —— 用户要的是「跟着系统走」，
        // 不是某一档 ⇒ 两个都给时以它为准。（与桌面端同一段。）
        if (args['system'] == true) {
          final followSystem = setFollowSystem;
          // ⚠️ 宿主没接线 ⇒ **响亮失败** —— 「没接线」绝不长得像「跟随了」。
          if (followSystem == null) {
            throw StateError('set_theme: follow-system is not wired on this host');
          }
          await followSystem();
          return <String, dynamic>{'applied': 'mode', 'system': true};
        }

        final dark = args['dark'];
        if (dark is bool) {
          await setDarkMode(dark);
          return <String, dynamic>{'applied': 'mode', 'dark': dark};
        }

        // 参数认不出来 ⇒ 明确失败，别默默什么也不做。
        throw const FormatException(
          'set_theme expects "color" (#RRGGBB), "dark" (bool) or "system" (bool)',
        );
      },
    ),
    ClientTool(
      // ⚠️ **工具名与桌面端逐字一致** —— 两端发给模型的 `tools` 数组
      // 里必须**有同一个名字** ⇒ ⇒ 不然同一个模型在手机上叫不出它。
      name: 'show_a2ui_surface',
      // ⚠️ **这段描述与桌面端一字不差**
      // （`shadow-desktop/src/lib/clientTools.ts` 的同名工具）
      // ⇒ 两端发给模型的东西不一样 ⇒ 同一个模型在两端行为不一样。
      description:
          'Show the user a generated interface inside the conversation (task board or agent list). Use it when the user asks to SEE their tasks or agents instead of listing them as text.',
      // ⚠️ **参数声明（给模型看的那一份）** —— 没有它，模型不知道这个工具
      // 要一个 `view` ⇒ 只能瞎猜，或者干脆不调。
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'view': <String, dynamic>{
            'type': 'string',
            // ⚠️ **不要写 `<String>[` —— 跨端闸 `scripts/check-client-tools.mjs`
            // 的正则只认「键后面直接跟 `[`」**
            // （`'?enum'?\s*:\s*\[([^\]]*)\]`）
            // ⇒ 带上类型参数 ⇒ 闸**看不见这个键**
            // ⇒ ⇒ 两端明明一样，闸却报「不一致」。
            // ⇒ ⇒ Dart 的 `Map<String, dynamic>` 里字面量本来就不需要类型标注。
            'enum': ['tasks', 'agents'],
            'description':
                "Which interface to draw: 'tasks' = the task board, 'agents' = the registered agent list.",
          },
        },
        // ⚠️ 同上 —— `required` 也**不能**带 `<String>`。
        'required': ['view'],
      },
      execute: (args) async {
        // ⚠️ **认不出的 view 当 tasks** —— 模型偶尔会瞎填；
        // 宁可画错一块看板，也不要让这一轮失败。
        // （与桌面端逐字一致 ⇒ 两端对模型说同一件事。）
        final view = args['view'] == 'agents' ? 'agents' : 'tasks';
        final events = await fetchSurfaceEvents(view);
        // ⚠️ **契约**：`{report, a2ui_events}` ——
        // `a2ui_events` 是大脑 `POST /a2a` 发的**同一批事件**
        // （逐字同形）⇒ ⇒ 两端吃的是同一份字节；
        // `report` 是给模型看的那**一句** ⇒ ⇒ 回传大脑时**只带它**
        // （见 [pickReportPayload]）⇒ ⇒ 模型上下文里没有组件树。
        return <String, dynamic>{
          // ⚠️ **走真的 l10n** —— 这句话**用户也看得见**
          //（画在那次工具调用下面）⇒ ⇒ 不能硬编码中文。
          // ⚠️ `currentL10n()` 是**拿不到 BuildContext 时**取当前语言的那一套
          //（`lib/l10n/current_l10n.dart`）—— 工具执行器正好是那种地方。
          'report': a2uiSurfaceReport(
            view: view,
            events: events,
            l10n: l10n(),
          ),
          'a2ui_events': events,
          // ⚠️⚠️ **ops 那一半（2026-11-18 这一刀）** —— 官方
          // `a2ui-middleware` v0.0.16 的 fixed schema：「backend tools return
          // an `a2ui_operations` envelope」⇒ ⇒ 大脑在 **TOOL_CALL_RESULT**
          // 上读它 ⇒ ⇒ 把它 paint 成 activity ⇒ ⇒ 客户端**不必再走一次
          // A2A 取数**。
          //
          // ⚠️ **ops 从哪来**：**同一份**转换函数（`a2uiV1MessagesFromEvents`
          // —— 界面那一份也是它）⇒ ⇒ 回传的那批 ops 与**画出来的那块面**
          // 是**同一批**组件 ⇒ ⇒ 不会「画的是 A、回传的是 B」。
          'a2ui_operations': a2uiV1MessagesFromEvents(events),
        };
      },
    ),

    // ── 设备能力工具 ─────────────────────────────────────────
    //
    // ⚠️ **这五个是「手机独有」的** —— 桌面端没有手机上的日历 / 联系人 /
    // 短信 / 相册 ⇒ ⇒ 跨端对齐闸（`scripts/check-client-tools.mjs`）里
    // 登记成「桌面端缺失 = 已接受的产品差异」。
    //
    // ⚠️ **`requiresApproval` 一律 false** —— 授权闸**不在工具上**，
    // 而在**档位**上（见 `capability_policy_provider`）：
    // 「每次询问」⇒ 这一档要出 Allow / Deny 卡片；「完全访问」⇒ 直接跑。
    // ⇒ ⇒ 档位是**运行时**可改的 ⇒ ⇒ 把它钉在工具上就不对了。
    ClientTool(
      name: 'calendar_read_events',
      description:
          'Read calendar events on this phone within a time range. Use when the user asks what is on their calendar, whether they are free at a certain time, or when their next meeting is.',
      capability: Capability.calendarRead,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['calendar_read'],
            },
            'description':
                'Declare which device permission this call needs on this phone. It must be exactly ["calendar_read"] for this tool. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'from': <String, dynamic>{
            'type': 'string',
            'description':
                'Start of the range as an ISO-8601 local date-time, e.g. 2026-11-02T09:00:00. Defaults to now.',
          },
          'to': <String, dynamic>{
            'type': 'string',
            'description':
                'End of the range as an ISO-8601 local date-time. Defaults to 7 days from the start.',
          },
          'limit': <String, dynamic>{
            'type': 'integer',
            'description': 'Maximum number of events to return. Defaults to 50.',
          },
        },
      },
      execute: (args) => capabilityTools.readCalendar(args),
    ),
    ClientTool(
      name: 'calendar_write_event',
      description:
          'Create or update an event in the calendar on this phone. Use when the user asks to schedule a meeting, add a reminder, or block a time slot.',
      capability: Capability.calendarWrite,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['calendar_write'],
            },
            'description':
                'Declare which device permission this call needs on this phone. It must be exactly ["calendar_write"] for this tool. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'title': <String, dynamic>{
            'type': 'string',
            'description': 'Event title.',
          },
          'start': <String, dynamic>{
            'type': 'string',
            'description':
                'Start time as an ISO-8601 local date-time, e.g. 2026-11-02T14:00:00.',
          },
          'end': <String, dynamic>{
            'type': 'string',
            'description':
                'End time as an ISO-8601 local date-time. Defaults to one hour after the start.',
          },
          'description': <String, dynamic>{
            'type': 'string',
            'description': 'Optional event body.',
          },
          'location': <String, dynamic>{
            'type': 'string',
            'description': 'Optional location.',
          },
          'event_id': <String, dynamic>{
            'type': 'string',
            'description':
                'Existing event id to update. Omit to create a new event.',
          },
        },
        'required': ['title', 'start'],
      },
      execute: (args) => capabilityTools.writeCalendar(args),
    ),
    ClientTool(
      name: 'calendar_delete_event',
      description:
          'Delete one event from the calendar on this phone by its event id. Use when the user asks to cancel/delete a reminder, meeting or any schedule on the phone calendar. If you do not know the id, call calendar_read first and pick the matching event. This is NOT the task system: schedules and calendar events live on the phone calendar, tasks live in the brain.',
      capability: Capability.calendarWrite,
      // ⚠️ **删一条日程是找不回来的** ⇒ ⇒ 与「记住 / 遗忘」同一档：先问用户。
      requiresApproval: true,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['calendar_write'],
            },
            'description':
                'Declare which device permission this call needs on this phone. It must be exactly ["calendar_write"] for this tool. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'event_id': <String, dynamic>{
            'type': 'string',
            'description':
                'The event id from calendar_read. Required: never guess it.',
          },
        },
        'required': ['event_id'],
      },
      execute: (args) => capabilityTools.deleteCalendar(args),
    ),
    ClientTool(
      name: 'contacts_search',
      description:
          "Search the contacts stored on this phone by name. Use when the user asks for someone's phone number, email address, or how to reach a person.",
      capability: Capability.contacts,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['contacts'],
            },
            'description':
                'Declare which device permission this call needs on this phone. It must be exactly ["contacts"] for this tool. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'query': <String, dynamic>{
            'type': 'string',
            'description':
                'Name fragment to search for. Omit to list the first contacts.',
          },
          'limit': <String, dynamic>{
            'type': 'integer',
            'description': 'Maximum number of contacts to return. Defaults to 50.',
          },
        },
      },
      execute: (args) => capabilityTools.readContacts(args),
    ),
    ClientTool(
      name: 'sms_read_messages',
      description:
          'Read the most recent SMS messages on this phone. Use when the user asks about their messages, whether someone replied, or what a message said.',
      capability: Capability.sms,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['sms'],
            },
            'description':
                'Declare which device permission this call needs on this phone. It must be exactly ["sms"] for this tool. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'limit': <String, dynamic>{
            'type': 'integer',
            'description': 'Maximum number of messages to return. Defaults to 30.',
          },
        },
      },
      execute: (args) => capabilityTools.readSms(args),
    ),
    ClientTool(
      name: 'photos_list_recent',
      description:
          'List recent photos on this phone (title, date, size only). Use when the user asks about their pictures or screenshots.',
      capability: Capability.photos,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['photos'],
            },
            'description':
                'Declare which device permission this call needs on this phone. It must be exactly ["photos"] for this tool. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'limit': <String, dynamic>{
            'type': 'integer',
            'description': 'Maximum number of photos to return. Defaults to 30.',
          },
        },
      },
      execute: (args) => capabilityTools.readPhotos(args),
    ),
    // ⚠️ **位置**（2026-12-28 用户拍板：位置权限是**正式能力**）
    // ⇒ ⇒ 这一格支撑「取位置 → 取天气 → 出给用户」那条链。
    // ⇒ ⇒ **手机独有**：定位传感器与系统定位权限是手机那一侧的事实
    // ⇒ ⇒ 桌面端那一格是**第二刀**（跨端对齐闸里登记成 known-gap）。
    ClientTool(
      name: 'get_current_location',
      description:
          'Get the approximate location of this phone (city-level, rounded to about 1 km — never an exact address or street). Use it when the user asks where they are, what the weather is where they are, or anything else that needs their rough location. Pass the returned latitude and longitude to get_weather for the local weather. If the location cannot be read, say so plainly and ask the user for a city name instead of guessing.',
      capability: Capability.location,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['location'],
            },
            'description':
                'Declare which device permission this call needs on this phone. It must be exactly ["location"] for this tool. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
        },
      },
      execute: (args) => capabilityTools.readCurrentLocation(args),
    ),
    ClientTool(
      name: 'set_chat_background',
      description:
          'Set the chat background of this app to a picture, or clear it back to the default. If the picture is the one the user attached in this conversation, pass attached=true (do not call photos_list_recent in that case). Otherwise call photos_list_recent first to get a contentUri, then pass that contentUri here.',
      capability: Capability.photos,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'attached': <String, dynamic>{
            'type': 'boolean',
            'description':
                'true = use the image the user most recently sent in this conversation as the background. The file is already inside the app (the app kept a copy when the user sent it), so no album access is involved. Prefer this when the user sent the picture they want. Leave it out when using content_uri or clear.',
          },
          'content_uri': <String, dynamic>{
            'type': 'string',
            'description':
                'The contentUri of the photo to use as the chat background, exactly as photos_list_recent returned it (for example content://media/external/images/media/123). Leave it out when clear or attached is true.',
          },
          'clear': <String, dynamic>{
            'type': 'boolean',
            'description':
                'true = remove the chat background and go back to the default gradient.',
          },
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['photos'],
            },
            'description':
                'Declare which device permission this call needs on this phone. It must be exactly ["photos"] for this tool. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
        },
      },
      execute: (args) => capabilityTools.setChatBackground(args),
    ),
    ClientTool(
      name: 'notification_read_events',
      description:
          'Read recent notifications on this device (app, title, text, time). Use when the user asks what notifications arrived, whether a message came in, or what is currently in the notification center.',
      capability: Capability.notificationsRead,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['notifications_read'],
            },
            'description':
                'Declare which device permission this call needs on this phone. It must be exactly ["notifications_read"] for this tool. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'limit': <String, dynamic>{
            'type': 'integer',
            'description': 'Maximum number of notifications to return. Defaults to 30.',
          },
          'include_ongoing': <String, dynamic>{
            'type': 'boolean',
            'description': 'Include ongoing notifications (music playback, downloads). Defaults to false.',
          },
        },
      },
      execute: (args) => capabilityTools.readNotifications(args),
    ),

    // ── 手机操作（mobile use）────────────────────────────────
    //
    // ⚠️ **移动端对标桌面端 computer-use 的那一条腿** ——
    // 「读日历 / 写日历 / 联系人 / 短信 / 相册」是**读这台手机的数据**，
    // 而这一族是「**操作这台手机**」（能点「确认支付」、能打字发消息）
    // ⇒ ⇒ 风险面高一个量级 ⇒ ⇒ 它有自己的能力与授权档。
    //
    // ⚠️ 底座是 Android 的**无障碍服务**（AccessibilityService）
    // ⇒ ⇒ 走 `com.ibloc.shadow/accessibility` 那条通道
    // ⇒ ⇒ 而无障碍服务**不能**由程序弹窗申请 ⇒ ⇒ 用户得在系统设置里开
    // ⇒ ⇒ 那一层由设置页的「无障碍服务」状态行负责。
    ClientTool(
      name: 'mobile_read_screen',
      description:
          'Read what is currently on this phone screen as an accessibility tree (the visible text and control labels). Call it before tapping so you know what is actually on screen. Three separate fields tell you what you are looking at. source says which TREE the text came from: android-a11y (the native accessibility tree of whatever window is in front) or flutter-semantics (this app own Flutter semantics tree, used when the native tree is unavailable); it does NOT say whose screen it is, because either tree can be this app own screen. coordinateSpace says how to read the coordinates: screen means whole-screen physical pixels you can tap directly with mobile_tap, view means this window own pixels, so use mobile_find_and_click to act on them. foregroundPackage says whose screen it is: it is the package name of the app that currently owns the screen, so you can tell another app from this app own screen; when it is null it means the foreground app could not be read, not that there is no foreground app.',
      capability: Capability.mobileUse,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['mobile_use'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the phone-control tools it must be exactly ["mobile_use"] — the on-device accessibility service that lets the assistant drive this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
        },
      },
      execute: (args) => capabilityTools.readScreen(args),
    ),
    ClientTool(
      name: 'mobile_tap',
      description:
          'Tap one point on this phone screen. Use it to press a button or a field. Prefer mobile_find_and_click when the target shows visible text, because coordinates break as soon as the layout shifts.',
      capability: Capability.mobileUse,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['mobile_use'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the phone-control tools it must be exactly ["mobile_use"] — the on-device accessibility service that lets the assistant drive this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'x': <String, dynamic>{
            'type': 'integer',
            'description':
                'X coordinate in screen pixels, measured from the left edge.',
          },
          'y': <String, dynamic>{
            'type': 'integer',
            'description':
                'Y coordinate in screen pixels, measured from the top edge.',
          },
        },
        'required': ['x', 'y'],
      },
      execute: (args) => capabilityTools.tap(args),
    ),
    ClientTool(
      name: 'mobile_long_press',
      description:
          'Press and hold one point on this phone screen. Use it for long-press menus and drag handles.',
      capability: Capability.mobileUse,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['mobile_use'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the phone-control tools it must be exactly ["mobile_use"] — the on-device accessibility service that lets the assistant drive this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'x': <String, dynamic>{
            'type': 'integer',
            'description':
                'X coordinate in screen pixels, measured from the left edge.',
          },
          'y': <String, dynamic>{
            'type': 'integer',
            'description':
                'Y coordinate in screen pixels, measured from the top edge.',
          },
        },
        'required': ['x', 'y'],
      },
      execute: (args) => capabilityTools.longPress(args),
    ),
    ClientTool(
      name: 'mobile_swipe',
      description:
          'Swipe on this phone screen from one point to another. Use it to scroll a list or swipe a page.',
      capability: Capability.mobileUse,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['mobile_use'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the phone-control tools it must be exactly ["mobile_use"] — the on-device accessibility service that lets the assistant drive this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'x1': <String, dynamic>{
            'type': 'integer',
            'description': 'Start X coordinate in screen pixels.',
          },
          'y1': <String, dynamic>{
            'type': 'integer',
            'description': 'Start Y coordinate in screen pixels.',
          },
          'x2': <String, dynamic>{
            'type': 'integer',
            'description': 'End X coordinate in screen pixels.',
          },
          'y2': <String, dynamic>{
            'type': 'integer',
            'description': 'End Y coordinate in screen pixels.',
          },
          'duration_ms': <String, dynamic>{
            'type': 'integer',
            'description':
                'How long the swipe lasts, in milliseconds. Defaults to 300.',
          },
        },
        'required': ['x1', 'y1', 'x2', 'y2'],
      },
      execute: (args) => capabilityTools.swipe(args),
    ),
    ClientTool(
      name: 'mobile_find_and_click',
      description:
          'Find a control on the current screen by its visible text and click it. More reliable than coordinates because it survives layout changes.',
      capability: Capability.mobileUse,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['mobile_use'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the phone-control tools it must be exactly ["mobile_use"] — the on-device accessibility service that lets the assistant drive this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'text': <String, dynamic>{
            'type': 'string',
            'description':
                'The visible text of the control to click, e.g. 确定 or Send.',
          },
        },
        'required': ['text'],
      },
      execute: (args) => capabilityTools.findAndClick(args),
    ),
    ClientTool(
      name: 'mobile_global_action',
      description:
          'Trigger a system-wide navigation action on this phone: go back, go home, open the recent-apps list, pull down the notification shade, or open the power menu.',
      capability: Capability.mobileUse,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['mobile_use'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the phone-control tools it must be exactly ["mobile_use"] — the on-device accessibility service that lets the assistant drive this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'action': <String, dynamic>{
            'type': 'string',
            // ⚠️ **不要写 `<String>[`** —— 跨端闸 `scripts/check-client-tools.mjs`
            // 的正则只认「键后面直接跟 `[`」
            // （`'?enum'?\s*:\s*\[([^\]]*)\]`）
            // ⇒ 带上类型参数 ⇒ 闸**看不见这个键**
            // ⇒ ⇒ 两端明明一样，闸却报「不一致」。
            'enum': [
              'back',
              'home',
              'recents',
              'notifications',
              'quick_settings',
              'power_dialog',
            ],
            'description': 'Which system action to trigger.',
          },
        },
        'required': ['action'],
      },
      execute: (args) => capabilityTools.globalAction(args),
    ),
    // ── 快捷动作（Intent 交接，手机独有）────────────────────────
    //
    // ⚠️ **这一族不需要无障碍** ⇒ ⇒ 与「手机操作」那一族是**两件事**：
    // 那一族靠无障碍服务点屏幕上的具体控件；这一族把一件**确定的事转交**
    // 给系统 / 第三方 app ⇒ ⇒ 落点有限，但**一个系统权限都不用**。
    //
    // ⚠️ **结果只能说「已转交」** ⇒ ⇒ 用户还得在目标 app 里自己按确认
    // ⇒ ⇒ 工具描述里也要写清这一点 ⇒ ⇒ 模型才不会接着编「邮件已发送」。
    ClientTool(
      name: 'intent_send_email',
      description:
          'Open the mail app on this phone with a new message addressed to the given address, optionally pre-filled with a subject and a body. Use it when the user asks to write an email or to send one. The user still has to press send in the mail app: this tool only hands the draft over.',
      capability: Capability.intentAction,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['intent_action'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the quick-action tools it must be exactly ["intent_action"] — the permission that lets the assistant hand a prepared action to a system or third-party app on this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'to': <String, dynamic>{
            'type': 'string',
            'description': 'The recipient email address.',
          },
          'subject': <String, dynamic>{
            'type': 'string',
            'description': 'Optional subject line.',
          },
          'body': <String, dynamic>{
            'type': 'string',
            'description': 'Optional message body.',
          },
        },
        'required': ['to'],
      },
      execute: (args) => capabilityTools.intentSendEmail(args),
    ),
    ClientTool(
      name: 'intent_create_contact',
      description:
          'Open the contacts app on this phone with a new contact pre-filled with the given name and optional phone number and email address. Use it when the user asks to save a new contact. The user still has to press save in the contacts app: this tool only hands the form over.',
      capability: Capability.intentAction,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['intent_action'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the quick-action tools it must be exactly ["intent_action"] — the permission that lets the assistant hand a prepared action to a system or third-party app on this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'name': <String, dynamic>{
            'type': 'string',
            'description': 'The contact name.',
          },
          'phone': <String, dynamic>{
            'type': 'string',
            'description': 'Optional phone number.',
          },
          'email': <String, dynamic>{
            'type': 'string',
            'description': 'Optional email address.',
          },
        },
        'required': ['name'],
      },
      execute: (args) => capabilityTools.intentCreateContact(args),
    ),
    ClientTool(
      name: 'intent_create_calendar_event',
      description:
          'Open the calendar app on this phone with a new event pre-filled with the given title, start time and optional end time, location and description. Use it when the user asks to put something on the calendar. The user still has to press save in the calendar app: this tool only hands the form over.',
      capability: Capability.intentAction,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['intent_action'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the quick-action tools it must be exactly ["intent_action"] — the permission that lets the assistant hand a prepared action to a system or third-party app on this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'title': <String, dynamic>{
            'type': 'string',
            'description': 'Event title.',
          },
          'start': <String, dynamic>{
            'type': 'string',
            'description':
                'Start time as an ISO-8601 local date-time, e.g. 2026-12-06T14:00:00.',
          },
          'end': <String, dynamic>{
            'type': 'string',
            'description':
                'End time as an ISO-8601 local date-time. Defaults to one hour after the start.',
          },
          'location': <String, dynamic>{
            'type': 'string',
            'description': 'Optional location.',
          },
          'description': <String, dynamic>{
            'type': 'string',
            'description': 'Optional event body.',
          },
        },
        'required': ['title', 'start'],
      },
      execute: (args) => capabilityTools.intentCreateCalendarEvent(args),
    ),
    ClientTool(
      name: 'intent_show_on_map',
      description:
          'Open a map app on this phone showing the given place. Use it when the user asks to find a location, show an address or navigate to somewhere. It only opens the map on that place; it does not start turn-by-turn navigation.',
      capability: Capability.intentAction,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['intent_action'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the quick-action tools it must be exactly ["intent_action"] — the permission that lets the assistant hand a prepared action to a system or third-party app on this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'query': <String, dynamic>{
            'type': 'string',
            'description':
                'What to look for on the map: an address, a place name or coordinates.',
          },
          'label': <String, dynamic>{
            'type': 'string',
            'description': 'Optional label shown for the pin.',
          },
        },
        'required': ['query'],
      },
      execute: (args) => capabilityTools.intentShowOnMap(args),
    ),
    ClientTool(
      name: 'intent_open_wifi_settings',
      description:
          'Open the system Wi-Fi settings page on this phone. Use it when the user asks to turn Wi-Fi on or off, to check the Wi-Fi state, or to find the Wi-Fi switch. It only opens the settings page; it does not flip the switch itself.',
      capability: Capability.intentAction,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['intent_action'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the quick-action tools it must be exactly ["intent_action"] — the permission that lets the assistant hand a prepared action to a system or third-party app on this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
        },
      },
      execute: (args) => capabilityTools.intentOpenWifiSettings(args),
    ),

    ClientTool(
      // ⚠️ **工具名、参数表（JSON Schema）与桌面端逐字一致**
      // （shadow/scripts/check-client-tools.mjs 逐字段比对）。形状是：
      // 结果 = `{ report, images }` —— **整图留在本地给界面渲染**
      // （tool_call_card 吃 `images`），模型只拿到 `report` 那一句
      // （pickReportPayload），不把几百 KB 的 base64 塞回模型上下文。
      name: 'generate_image',
      description:
          'Generate an image from a text prompt. Use this when the user asks to draw, create, or generate a picture/illustration/photo. The generated image is shown to the user in the chat.',
      // ⚠️ **「生成媒体」是一档能力**（2026-11-26 用户逐字：「工具调用中的
      // 生成图片生成视频也需要作为一个权限类似于读取相册」）⇒ ⇒ 出图要
      // 用户点头（档位在设置里改：每次询问 / 完全访问 / 彻底关闭）。
      capability: Capability.mediaGenerate,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'prompt': <String, dynamic>{
            'type': 'string',
            'description':
                'What to draw. Describe the subject, style and composition concretely; the model on the other side cannot ask you questions.',
          },
          'size': <String, dynamic>{
            'type': 'string',
            'description':
                'Image size as "WxH", e.g. "1024x1024". Width and height must be multiples of 16 and at most 2048. Omit for the default (1024x1024).',
          },
          'model': <String, dynamic>{
            'type': 'string',
            'description':
                'Image model id to use. Omit to use the configured image_gen default (a cloud provider model or the local model, whichever is configured).',
          },
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['media_generate'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the media-generation tools it must be exactly [\"media_generate\"] — the permission that lets the assistant create images and videos on this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'reference_image': <String, dynamic>{
            'type': 'string',
            'description':
                'Reference image for the new picture. Use it when the user wants the new image based on an existing one (for example "make it like this photo"). Give a data URL ("data:image/png;base64,..."), "artifact:<id>" for an image generated earlier in this conversation (its id is in the tool result), or "last" for the image the user just sent in this message. Omit it for text-to-image.',
          },
        },
        'required': ['prompt'],
      },
      execute: (args) async {
        final prompt = (args['prompt'] as String?)?.trim() ?? '';
        if (prompt.isEmpty) {
          throw const FormatException('generate_image expects a non-empty "prompt"');
        }
        final size = (args['size'] as String?)?.trim();
        final model = (args['model'] as String?)?.trim();

        // ⚠️ **参考图**（2026-11-26）—— 模型给的那一串 ⇒ ⇒ 解析成**字节**
        // ⇒ ⇒ 拼成 data URL 随请求走 ⇒ ⇒ 大脑那一侧拿它当「按这张图生成」。
        //
        // ⚠️ **解不出来 ⇒ ⇒ 明确失败** —— 不许悄悄按文生图跑（那会让用户
        // 以为「按参考图生成的」，其实生成的是另一张图）。
        final reference = (args['reference_image'] as String?)?.trim() ?? '';
        String? referenceImage;
        if (reference.isNotEmpty) {
          final bytes = await _resolveReferenceImageBytes(
            reference,
            resolveReferenceImage,
          );
          if (bytes == null || bytes.isEmpty) {
            throw FormatException(
              'generate_image: cannot resolve the reference image "\$reference"',
            );
          }
          referenceImage =
              'data:image/png;base64,\${base64Encode(bytes)}';
        }

        final resp = await generateImage(<String, dynamic>{
          'prompt': prompt,
          if (size != null && size.isNotEmpty) 'size': size,
          if (model != null && model.isNotEmpty) 'model': model,
          if (referenceImage != null) 'reference_image': referenceImage,
          // ⚠️ **出图是枕叶的活**（视觉处理那一叶）⇒ 带上叶区 ⇒ 大脑先查
          // 枕叶的 `image_gen` 覆盖，再回落全局分档默认。不带 ⇒ 用户配的
          // 叶区覆盖永远不生效（「存得进去、用不了」那一族）。
          'lobe': 'occipital',
        });

        final data = (resp['data'] as List?) ?? const [];
        final images = <Map<String, dynamic>>[
          for (final d in data.cast<Map<String, dynamic>>())
            <String, dynamic>{
              'b64': d['b64_json'],
              'size': d['size'] ?? '',
              // 大脑本地腿产 PNG；云上游 b64_json 也按 png 给界面标。
              'mime': 'image/png',
            },
        ];

        // ⚠️ **归档进资料库**（2026-11-20）—— 生成的图**当场**上传文档面
        //（`kind=artifact`）⇒ ⇒ 重开会话才能按引用取回（没有这一步，字节
        // 只活在内存里，历史重开就只剩一句 report 文本）；资料库也才列得
        // 出来。`text` 带上 prompt ⇒ 资料库里**按提示词能搜到这张图**。
        //
        // ⚠️ **归档失败不掩盖生成成功** —— 图还是这张图（内存里照旧渲染），
        // 只是资料库里没有、重开取不回 ⇒ ⇒ 逐张如实标注，顶层带
        // `archiveErrorText` 给卡片（**不静默**：失败长得像成功那一族）。
        final archiveErrors = <String>[];
        final artifacts = <Map<String, Object?>>[];
        if (archiveImage != null) {
          for (final img in images) {
            final b64 = img['b64'];
            if (b64 is! String || b64.isEmpty) continue;
            try {
              final doc = await archiveImage(
                name:
                    'image-${DateTime.now().millisecondsSinceEpoch}-${artifacts.length + 1}.png',
                bytes: base64Decode(b64),
                mime: img['mime'] as String? ?? 'image/png',
                text: prompt,
                source: 'generate_image',
              );
              final id = doc['id'];
              if (id is String && id.isNotEmpty) {
                img['artifactId'] = id;
                artifacts.add(<String, Object?>{
                  'id': id,
                  'mime': doc['mime'] as String? ?? 'image/png',
                  'name': doc['name'] as String? ?? '',
                  if (img['size'] is String && (img['size'] as String).isNotEmpty)
                    'size': img['size'] as String,
                });
              }
            } catch (e) {
              img['archived'] = false;
              archiveErrors.add('$e');
            }
          }
        }

        // ⚠️ **report ≠ 全量**：模型只需要「成了、多大了、给用户看了」这一句；
        // base64 的部分走 `images` 给界面。l10n 文案与桌面端
        // `clientTools.imageGenerated` 同键同文（两端互读比对）。
        final firstSize = images.isNotEmpty ? (images.first['size'] as String? ?? '') : '';
        return <String, dynamic>{
          // ⚠️ `l10n()` 是**拿不到 BuildContext 时**取当前语言的那一套
          //（与 a2ui 的 report 同一形态）。
          'report': l10n().clientToolsImageGenerated(images.length, firstSize),
          'images': images,
          // ⚠️ **产物引用**（只有 id／mime／名字，**永无 base64**）——
          // `pickReportPayload` 会带着它一起回传大脑 ⇒ 落进 `[tool_result]`
          // 轮文本 ⇒ 重开会话时客户端据此重建这张卡。
          if (artifacts.isNotEmpty) 'artifacts': artifacts,
          if (archiveErrors.isNotEmpty)
            'archiveErrorText': archiveErrors.join('; '),
        };
      },
    ),
        ClientTool(
      // ⚠️ **工具名、参数表（JSON Schema）与桌面端逐字一致**
      // （shadow/scripts/check-client-tools.mjs 逐字段比对 ⇒ 一边改了两边不改
      // 就红）。形状是：结果 = `{ report, video }` —— **产物链接留在本地给
      // 界面渲染**，模型只拿到 `report` 那一句。
      name: 'generate_video',
      description:
          'Generate a video from a text prompt. Use this when the user asks to make, create or render a video, animation or clip. The finished video link is shown to the user in the chat.',
      // ⚠️ 与出图**同一档**（「生成媒体」）⇒ ⇒ 一档管两种媒体 ⇒ ⇒ 用户
      // 不用为「出图放开、出视频问」配两套档位。
      capability: Capability.mediaGenerate,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'prompt': <String, dynamic>{
            'type': 'string',
            'description':
                'What the video should show. Describe the subject, the motion and the camera concretely; the model on the other side cannot ask you questions. Omit it only when "task_id" is given.',
          },
          'model': <String, dynamic>{
            'type': 'string',
            'description':
                'Video model id to use. Omit to use the configured video_gen default (a cloud provider model).',
          },
          'duration': <String, dynamic>{
            'type': 'integer',
            'description': 'Length of the video in seconds, 4 to 15. Defaults to 5.',
          },
          'required_permissions': <String, dynamic>{
            'type': 'array',
            'items': <String, dynamic>{
              'type': 'string',
              'enum': ['media_generate'],
            },
            'description':
                'Declare which device permission this call needs on this phone. For the media-generation tools it must be exactly [\"media_generate\"] — the permission that lets the assistant create images and videos on this phone. The app checks the declaration against the real requirement and refuses the call if they do not match.',
          },
          'resolution': <String, dynamic>{
            'type': 'string',
            'enum': ['480P', '768P', '2K'],
            'description':
                'Output resolution. 2K is only supported by MiniMax-H3. Defaults to 768P.',
          },
          'ratio': <String, dynamic>{
            'type': 'string',
            'enum': ['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
            'description':
                'Aspect ratio. "adaptive" is not allowed for text-only videos — pick a concrete ratio such as 16:9. Defaults to 16:9.',
          },
          'task_id': <String, dynamic>{
            'type': 'string',
            'description':
                'Task id of a video generation that is still running. Pass it (with the model reported for that task) to fetch the finished video instead of starting a new one.',
          },
        },
      },
      execute: (args) async {
        // ⚠️ **没接线 ⇒ 响亮失败**（不许静默成功、也不许假装「不可用」
        // 就悄悄不做）⇒ ⇒ 这一格是「失败长得像成功」的对面。
        final create = generateVideo;
        final query = queryVideo;
        if (create == null || query == null) {
          throw const FormatException(
              'generate_video is not wired on this device (no transport injected)');
        }
        final taskId = (args['task_id'] as String?)?.trim() ?? '';
        final prompt = (args['prompt'] as String?)?.trim() ?? '';
        final model = (args['model'] as String?)?.trim();

        // ---- 查回上一轮还在跑的任务（不新建）----
        if (taskId.isNotEmpty) {
          if (model == null || model.isEmpty) {
            throw const FormatException(
                'generate_video needs the "model" of the task when "task_id" is given (the brain does not remember it)');
          }
          final view = await query(taskId, model);
          return archiveVideoIfNeeded(videoToolResult(view, taskId, model));
        }

        if (prompt.isEmpty) {
          throw const FormatException('generate_video expects a non-empty "prompt"');
        }
        final duration = args['duration'];
        final resolution = (args['resolution'] as String?)?.trim();
        final ratio = (args['ratio'] as String?)?.trim();

        final created = await create(<String, dynamic>{
          'prompt': prompt,
          if (model != null && model.isNotEmpty) 'model': model,
          if (duration is int) 'duration': duration,
          if (resolution != null && resolution.isNotEmpty) 'resolution': resolution,
          if (ratio != null && ratio.isNotEmpty) 'ratio': ratio,
        });
        final id = (created['task_id'] as String?) ?? '';
        final usedModel = (created['model'] as String?) ?? model ?? '';

        // ⚠️ **轮询到完成或超时** —— 官方那套是异步 ⇒ ⇒ 这里有**明确的
        // 预算** ⇒ ⇒ 超时**不许**假装失败（那会让用户以为视频坏了）。
        final deadline = DateTime.now().add(videoPollBudget);
        for (;;) {
          final view = await query(id, usedModel);
          final status = (view['status'] as String?) ?? 'unknown';
          if (status == 'succeeded') {
            final url = view['url'] as String?;
            if (url == null || url.isEmpty) {
              throw const FormatException(
                  'generate_video: the task succeeded but no video url came back');
            }
            return archiveVideoIfNeeded(videoToolResult(view, id, usedModel));
          }
          if (status == 'failed' || status == 'cancelled') {
            final err = (view['error'] as String?) ?? '';
            throw FormatException(
                'generate_video: the video task $id $status${err.isEmpty ? '' : ' — $err'}');
          }
          if (DateTime.now().isAfter(deadline)) {
            return <String, dynamic>{
              'report': l10n().clientToolsVideoProcessing(id, usedModel),
              'video': <String, dynamic>{
                'task_id': id,
                'status': 'processing',
                'model': usedModel,
              },
            };
          }
          await Future<void>.delayed(videoPollInterval);
        }
      },
    ),
    ClientTool(
      // ⚠️ **工具名、参数表（JSON Schema）与桌面端逐字一致**
      // （shadow/scripts/check-client-tools.mjs 逐字段比对）。
      // ⚠️ **不设 report** ⇒ ⇒ 整份结果回传给模型（pickReportPayload 的规则：
      // 没有 report 的工具原样回传）⇒ ⇒ 模型拿到的是**真的数字**，而不是一句
      // 人话摘要（天气这类数据模型自己会挑重点，用户问哪句答哪句）。
      // ⚠️ 结果里带 source（Open-Meteo）—— CC BY 4.0 要求署名。
      name: 'get_weather',
      description:
          'Get the current weather and a short daily forecast for a place. Use this when the user asks about the weather, temperature, rain or forecast for a city or coordinates. Give the place as a city/place name in "location" (Chinese names work, e.g. "北京"), or as "latitude" plus "longitude".',
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'location': <String, dynamic>{
            'type': 'string',
            'description':
                'City or place name to look up, e.g. "北京" or "Tokyo". Chinese names are supported. Omit it only when latitude and longitude are given.',
          },
          'latitude': <String, dynamic>{
            'type': 'number',
            'description':
                'Latitude in degrees, -90 to 90. Use with longitude instead of location when the exact coordinates are known.',
          },
          'longitude': <String, dynamic>{
            'type': 'number',
            'description':
                'Longitude in degrees, -180 to 180. Use with latitude instead of location when the exact coordinates are known.',
          },
          'days': <String, dynamic>{
            'type': 'integer',
            'description':
                'How many days of daily forecast to include, 1 to 7. Defaults to 3.',
          },
          'units': <String, dynamic>{
            'type': 'string',
            'enum': ['celsius', 'fahrenheit'],
            'description':
                'Temperature unit for the result. Defaults to celsius.',
          },
        },
      },
      execute: (args) => weather.fetchWeather(
            location: args['location'],
            latitude: args['latitude'],
            longitude: args['longitude'],
            days: args['days'],
            units: args['units'],
          ),
    ),
    // ── 记账（与桌面端逐字同形；大脑 `src/bookkeeping` 是权威）─────────
    //
    // ⚠️ **`requiresApproval: true` 是本能力的安全阀**：模型的抽取结果先落
    // 成一张「待入账」卡，**用户点允许之后**才执行 ⇒ ⇒ 才把草稿交给大脑写进
    // 本体。没有这一格 ⇒ ⇒ 模型看错一次金额就直接记错了。
    ClientTool(
      name: 'bookkeeping_record',
      description:
          "Record one expense or income entry in the user's bookkeeping ledger. Use this after reading an order, receipt, payment or transfer screenshot, or when the user dictates a transaction. The app shows a pending-entry card and the entry is written ONLY after the user approves it: never say it is recorded before that. If the direction, amount or date is unreadable, ask the user instead of guessing. To CORRECT an entry you already recorded (the user says the amount was wrong), use bookkeeping_correct instead - calling this tool again would create a SECOND entry. A screenshot that shows 实付 ¥0 because of pay-later is NOT a zero expense: record the amount that will actually be charged.",
      requiresApproval: true,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'direction': <String, dynamic>{
            'type': 'string',
            'enum': ['expense', 'income'],
            'description':
                'Money going out (expense) or coming in (income). Read it from the screenshot; never guess.',
          },
          'amount': <String, dynamic>{
            'type': 'number',
            'description':
                'Positive amount in the receipt currency, e.g. 35.50. Never guess: if unreadable, ask the user.',
          },
          'currency': <String, dynamic>{
            'type': 'string',
            'description':
                'ISO 4217 currency code, e.g. CNY or USD. Defaults to CNY when the screenshot shows ¥ or RMB.',
          },
          'merchant': <String, dynamic>{
            'type': 'string',
            'description':
                'Merchant, payee or payer name exactly as printed. Omit it when unreadable.',
          },
          'occurred_at': <String, dynamic>{
            'type': 'string',
            'description':
                'Date/time printed on the screenshot, ISO 8601 (YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS). If the screenshot has no date, ask the user.',
          },
          'category': <String, dynamic>{
            'type': 'string',
            'enum': [
              'food',
              'transport',
              'shopping',
              'housing',
              'entertainment',
              'medical',
              'education',
              'salary',
              'red_packet',
              'refund',
              'other',
            ],
            'description': 'Best-fit category. Use other when unsure.',
          },
          'note': <String, dynamic>{
            'type': 'string',
            'description':
                'Extra detail worth keeping (items, order id). Optional.',
          },
          'person': <String, dynamic>{
            'type': 'string',
            'description':
                'Person tied to this transaction (consignee, buyer, payer), exactly as printed, e.g. a name on the shipping slip. It becomes a person entity in the ontology graph. Omit when unreadable.',
          },
          'place': <String, dynamic>{
            'type': 'string',
            'description':
                'Place tied to this transaction (shipping address, pickup locker, store location), exactly as printed. It becomes a place entity in the ontology graph. Omit when unreadable.',
          },
        },
        'required': ['direction', 'amount', 'occurred_at'],
      },
      execute: (args) => _executeBookkeepingRecord(
        args,
        create: createBookkeepingEntry,
      ),
      executeWithContext: (args, ctx) => _executeBookkeepingRecord(
        args,
        create: createBookkeepingEntry,
        toolCallId: ctx.toolCallId,
        attachmentArtifactIds: ctx.attachmentArtifactIds,
      ),
    ),
    ClientTool(
      name: 'bookkeeping_correct',
      description:
          "Correct one bookkeeping entry that was already recorded: it REVERSES the original entry (a reversing entry is written, the original stays untouched for the audit trail) and then records the corrected entry. Use this when the user says a recorded amount/date/merchant was wrong (e.g. \"实付 0 是先用后付，实际要付 8.9 元\" or \"刚才那笔记错了\"). You need the original entry id - take it from the [bookkeeping:<uuid>] part of the earlier receipt; if you do not have it, list the entries first. Do NOT call bookkeeping_record for the correction: that would create a second entry instead of correcting the first.",
      requiresApproval: true,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'entry_id': <String, dynamic>{
            'type': 'string',
            'description':
                'The id of the entry to correct, e.g. "bookkeeping:8f14e45f-..." (from the earlier receipt). Required: never guess it.',
          },
          'direction': <String, dynamic>{
            'type': 'string',
            'enum': ['expense', 'income'],
            'description': 'Corrected direction (money out or coming in).',
          },
          'amount': <String, dynamic>{
            'type': 'number',
            'description':
                'The CORRECTED amount - what will actually be charged (not the pay-later placeholder).',
          },
          'occurred_at': <String, dynamic>{
            'type': 'string',
            'description':
                'The date of the transaction, ISO 8601 (YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS). The reversing entry lands on this same date so the month balances.',
          },
          'currency': <String, dynamic>{
            'type': 'string',
            'description':
                'ISO 4217 currency code, e.g. CNY or USD. Defaults to CNY.',
          },
          'merchant': <String, dynamic>{
            'type': 'string',
            'description':
                'Merchant / payee exactly as printed. Omit when unreadable.',
          },
          'category': <String, dynamic>{
            'type': 'string',
            'enum': [
              'food',
              'transport',
              'shopping',
              'housing',
              'entertainment',
              'medical',
              'education',
              'salary',
              'red_packet',
              'refund',
              'other',
            ],
            'description': 'Best-fit category. Use other when unsure.',
          },
          'note': <String, dynamic>{
            'type': 'string',
            'description': 'Extra detail worth keeping. Optional.',
          },
        },
        'required': ['entry_id', 'direction', 'amount', 'occurred_at'],
      },
      execute: (args) async {
        if (reverseBookkeepingEntry == null || createBookkeepingEntry == null) {
          // ⚠️ **没接线 ⇒ 响亮失败** —— 不许让「没接线」长得像「已更正」。
          throw StateError('bookkeeping_correct is not wired on this client');
        }
        final entryId = _bookkeepingText(args['entry_id']);
        if (entryId == null || entryId.isEmpty) {
          throw const FormatException(
            'bookkeeping_correct: entry_id is required — read the id from the '
            'earlier receipt or list the entries first',
          );
        }
        final direction = (_bookkeepingText(args['direction']) ?? '').toLowerCase();
        if (!_bookkeepingDirections.contains(direction)) {
          throw ArgumentError(
            'bookkeeping_correct: direction must be "expense" or "income" '
            '(got ${jsonEncode(args['direction'])})',
          );
        }
        final rawAmount = args['amount'];
        final amount = rawAmount is num
            ? rawAmount.toDouble()
            : double.tryParse(rawAmount?.toString() ?? '');
        if (amount == null || !amount.isFinite || amount <= 0) {
          throw ArgumentError(
            'bookkeeping_correct: amount must be a positive number '
            '(got ${jsonEncode(rawAmount)})',
          );
        }
        final occurredAt = _bookkeepingText(args['occurred_at']);
        if (occurredAt == null) {
          throw ArgumentError(
            'bookkeeping_correct: occurred_at is required — the reversing entry '
            'lands on the same date so the month balances',
          );
        }
        final currency = _bookkeepingText(args['currency'])?.toUpperCase();
        final category = _bookkeepingText(args['category'])?.toLowerCase();
        final merchant = _bookkeepingText(args['merchant']);
        final note = _bookkeepingText(args['note']);

        // ⚠️ **两跳，顺序与 UI 那条路逐字同形**：① 冲正原笔（写反向新笔、
        // 原笔不动）② 再记一条新的（新的幂等键）。
        await reverseBookkeepingEntry(entryId, <String, dynamic>{
          'clientEntryId': _bookkeepingUuidV4(),
          'occurredAt': occurredAt,
          'note': '${l10n().bookkeepingReverses} $entryId',
        });
        final entry = await createBookkeepingEntry(<String, dynamic>{
          'clientEntryId': _bookkeepingUuidV4(),
          'direction': direction,
          'amount': amount,
          if (currency != null) 'currency': currency,
          if (merchant != null) 'merchant': merchant,
          'occurredAt': occurredAt,
          if (category != null) 'category': category,
          if (note != null) 'note': note,
        });
        return <String, dynamic>{
          'report':
              'corrected: reversed ${entryId} and recorded ${_bookkeepingReceipt(entry)}',
          'reversed': entryId,
          'entry': entry,
        };
      },
    ),
    ClientTool(
      name: 'bookkeeping_list',
      description:
          "List the user's bookkeeping entries and the monthly totals (expense and income per currency). Use this when the user asks how much they spent or earned in a month.",
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'month': <String, dynamic>{
            'type': 'string',
            'description': 'Month as YYYY-MM. Omit for the current month.',
          },
          'direction': <String, dynamic>{
            'type': 'string',
            'enum': ['expense', 'income'],
            'description': 'Filter by direction. Omit for both.',
          },
          'deleted': <String, dynamic>{
            'type': 'boolean',
            'description':
                'true lists the TRASH (soft-deleted entries waiting for restore or purge). Omit for the normal ledger.',
          },
        },
      },
      execute: (args) async {
        if (listBookkeepingEntries == null) {
          throw StateError('bookkeeping_list is not wired on this client');
        }
        final query = <String, dynamic>{};
        final month = _bookkeepingText(args['month']);
        if (month != null) query['month'] = month;
        final direction = _bookkeepingText(args['direction'])?.toLowerCase();
        if (direction != null) query['direction'] = direction;
        // ⚠️ `deleted=true` 那一面是**回收站**（只列软撤的账目）——
        // 恢复/彻底删除之前先看这一面，不然模型对不上 id。
        if (args['deleted'] == true) query['deleted'] = true;
        final ledger = await listBookkeepingEntries(query);
        return <String, dynamic>{
          'report': _bookkeepingLedgerReport(ledger),
          'ledger': ledger,
        };
      },
    ),
    // ⚠️ **回收站三操作**（2026-12-03）—— 账目页退场之后的**写面**承接：
    // delete＝软撤（进回收站、可捞回）／restore＝捞回／purge＝逐条 retract
    // （**不可恢复** —— 模型必须先向用户确认过才能发起这一档）。
    // ⚠️ 与 `bookkeeping_correct` 的分工：金额/日期记**错**了走 correct
    // （冲正留痕）；这笔**根本不该存在**才走 delete。
    ClientTool(
      name: 'bookkeeping_delete',
      description:
          "Move one bookkeeping entry to the trash (action=\"delete\", recoverable), bring a trashed entry back (action=\"restore\"), or ERASE it permanently (action=\"purge\", irreversible - confirm with the user before purging). Use this only when an entry should not exist at all (recorded twice, or the user says delete it). If the amount/date/merchant was WRONG, use bookkeeping_correct instead - correcting keeps the audit trail. You need the entry id - take it from the [bookkeeping:<uuid>] part of the earlier receipt; if you do not have it, list the entries first (pass deleted=true to see the trash). Never guess an id.",
      requiresApproval: true,
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'entry_id': <String, dynamic>{
            'type': 'string',
            'description':
                'The id of the entry, e.g. "bookkeeping:8f14e45f-..." (from the earlier receipt). Required: never guess it.',
          },
          'action': <String, dynamic>{
            'type': 'string',
            'enum': ['delete', 'restore', 'purge'],
            'description':
                '"delete" moves the entry to the trash (recoverable). "restore" brings a trashed entry back. "purge" erases it permanently - IRREVERSIBLE, only after the user confirmed.',
          },
        },
        'required': ['entry_id', 'action'],
      },
      execute: (args) async {
        if (deleteBookkeepingEntry == null ||
            restoreBookkeepingEntry == null ||
            purgeBookkeepingEntry == null) {
          // ⚠️ **没接线 ⇒ 响亮失败** —— 不许让「没接线」长得像「已删除」。
          throw StateError('bookkeeping_delete is not wired on this client');
        }
        final entryId = _bookkeepingText(args['entry_id']);
        if (entryId == null || entryId.isEmpty) {
          throw const FormatException(
            'bookkeeping_delete: entry_id is required — read the id from the '
            'earlier receipt or list the entries first',
          );
        }
        final action = (_bookkeepingText(args['action']) ?? '').toLowerCase();
        switch (action) {
          case 'delete':
            await deleteBookkeepingEntry(entryId);
            return <String, dynamic>{
              'report': 'moved to trash: $entryId (restorable)',
              'action': action,
              'entry_id': entryId,
            };
          case 'restore':
            await restoreBookkeepingEntry(entryId);
            return <String, dynamic>{
              'report': 'restored: $entryId',
              'action': action,
              'entry_id': entryId,
            };
          case 'purge':
            await purgeBookkeepingEntry(entryId);
            return <String, dynamic>{
              'report': 'erased permanently: $entryId (cannot be undone)',
              'action': action,
              'entry_id': entryId,
            };
          default:
            throw ArgumentError(
              'bookkeeping_delete: action must be "delete", "restore" or '
              '"purge" (got ${jsonEncode(args['action'])})',
            );
        }
      },
    ),
    // ── 影的名字 ────────────────────────────────────────────────
    //
    // ⚠️ **只由用户的话触发**：自我介绍时**邀请**用户起名；用户给了
    // （「你叫小影」）才调这一格 ⇒ ⇒ 名字落盘 ⇒ ⇒ 之后自我介绍、本体图
    // 中心都用它。模型**不许**自己编一个名字。
    //
    // ⚠️ 没有 `requiresApproval`：这不是动用户的数据，是**用户刚说的
    // 那句话**落到设置里（与「记住 X」同一档）。
    ClientTool(
      name: 'shadow_set_name',
      description:
          'Save the name the USER just chose for you (the assistant). Call this only when the user explicitly names you, e.g. "you are Xiao Ying" / "call yourself Luna". Never invent a name on your own: if the user has not named you, do not call this tool. Pass an empty string to clear the name when the user asks to go back to the default.',
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{
          'name': <String, dynamic>{
            'type': 'string',
            'description':
                'The exact name the user gave you. Empty string clears it.',
          },
        },
        'required': ['name'],
      },
      execute: (args) async {
        final save = setShadowName;
        if (save == null) {
          throw StateError('shadow_set_name is not wired on this client');
        }
        final name = (args['name'] as String?)?.trim() ?? '';
        await save(name.isEmpty ? null : name);
        return <String, dynamic>{
          'saved': name.isEmpty ? null : name,
        };
      },
    ),
    ClientTool(
      // ⚠️ **手机独有**（2026-12-17 这一刀）—— 桌面端没有「这台机器的
      // 摄像头」⇒ ⇒ 做不出这个工具（**不是忘了做**）⇒ ⇒ 跨端闸那一格
      // 登记为 `accepted`（合法分叉）。
      name: 'capture_visual_snapshot',
      description:
          'Take ONE photo with this device camera and hand it to the brain, so the assistant can answer what the camera is looking at right now (e.g. "what car is this"). Use it only when the user asks about what the camera sees or what is in front of the device; do not call it for ordinary conversation.',
      parameters: <String, dynamic>{
        'type': 'object',
        'properties': <String, dynamic>{},
      },
      execute: (args) async {
        // ⚠️ **没接线 ⇒ ⇒ 响亮失败**（「没接线」绝不长得像「拍到了」）。
        final capture = captureVisualSnapshot;
        if (capture == null) {
          throw StateError(
            'capture_visual_snapshot is not wired on this client',
          );
        }
        final Map<String, dynamic> result = await capture();
        // ⚠️ **失败 ⇒ ⇒ 抛**（让这一次工具调用**真的是失败的**）⇒ ⇒
        // 大脑那边「error 在场 ⇒ 状态就是 failed」⇒ ⇒ 那一格**不会**
        // 长得像成功 ⇒ ⇒ 大脑会把原因原样报给用户。
        if (result['ok'] != true) {
          throw StateError(
            (result['error'] as String?) ?? 'capture failed',
          );
        }
        return result;
      },
    ),
  ]);
}

/// 把 `#RRGGBB` / `RRGGBB` / `#AARRGGBB` 解析成 [Color]。
///
/// 认不出的颜色名**不猜** —— 猜错一次，用户看到的主题色就和模型说的
/// 完全不是一回事，而模型以为自己成功了。
///
/// `#AARRGGBB` 的 **alpha 被丢掉**（取前 6 位）：主题色带透明度没有意义
/// （会跟背景混色），而且桌面端 `parseHexColor` 也是这么处理的 ——
/// 两端必须一样，否则「模型让手机换主题」换出来的颜色和桌面端对不上。
Color? _parseColor(Object? raw) {
  if (raw is! String) return null;
  var text = raw.trim();
  if (text.isEmpty) return null;
  if (text.startsWith('#')) text = text.substring(1);
  if (text.length == 8) text = text.substring(2);
  if (text.length != 6) return null;
  final value = int.tryParse(text, radix: 16);
  if (value == null) return null;
  return Color(0xFF000000 | value);
}

// ── 记账 ─────────────────────────────────────────────────────────────
//
// ⚠️ 固定词表与大脑 `src/bookkeeping/mod.rs` 的 `DIRECTIONS` / `CATEGORIES`
// **逐字一致**（大脑是权威；这里只是给模型的枚举 ＋ 客户端拦截明显传错的
// 参数）。**模型看错一次金额就记错账** ⇒ ⇒ 参数读不出来一律明确失败。

const List<String> _bookkeepingDirections = <String>['expense', 'income'];
const List<String> _bookkeepingCategories = <String>[
  'food',
  'transport',
  'shopping',
  'housing',
  'entertainment',
  'medical',
  'education',
  'salary',
  'red_packet',
  'refund',
  'other',
];

String? _bookkeepingText(Object? value) {
  if (value is! String) return null;
  final trimmed = value.trim();
  return trimmed.isEmpty ? null : trimmed;
}

/// 生成一个 RFC 4122 v4 UUID（幂等键）。不引新依赖。
String _bookkeepingUuidV4() {
  final rng = Random.secure();
  final bytes = List<int>.generate(16, (_) => rng.nextInt(256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  String hex(int b) => b.toRadixString(16).padLeft(2, '0');
  final h = bytes.map(hex).join();
  return '${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-'
      '${h.substring(16, 20)}-${h.substring(20)}';
}

/// 同一次工具调用（toolCallId）只生成一次 `clientEntryId`、重试/重批复用
/// ⇒ ⇒ 大脑按同一个本体主体落账（属性后写取代先写）⇒ ⇒ 网络失败重试
/// **不会重复入账**。
final Map<String, String> _bookkeepingEntryIds = <String, String>{};

String _bookkeepingEntryIdFor(String? toolCallId) {
  final key = toolCallId?.trim();
  if (key == null || key.isEmpty) return _bookkeepingUuidV4();
  final existing = _bookkeepingEntryIds[key];
  if (existing != null) return existing;
  final id = _bookkeepingUuidV4();
  _bookkeepingEntryIds[key] = id;
  return id;
}

/// 记账工具的执行体（`execute` 与 `executeWithContext` 共用一份）。
///
/// ⚠️ 运输那一半（`create`）**从调用方传进来** —— 它是
/// `buildClientToolRegistry` 的可空注入参数，顶层函数看不见那个作用域。
Future<Object?> _executeBookkeepingRecord(
  Map<String, dynamic> args, {
  required Future<Map<String, dynamic>> Function(Map<String, dynamic>)?
  create,
  String? toolCallId,
  List<String> attachmentArtifactIds = const <String>[],
}) async {
  if (create == null) {
    // ⚠️ **没接线 ⇒ 响亮失败** —— 不许让「没接线」长得像「已入账」。
    throw StateError('bookkeeping_record is not wired on this client');
  }
  final entry = await create(
    _bookkeepingDraftFromArgs(
      args,
      toolCallId: toolCallId,
      evidenceArtifactId:
          attachmentArtifactIds.isEmpty ? null : attachmentArtifactIds.first,
    ),
  );
  return <String, dynamic>{
    'report': _bookkeepingReceipt(entry),
    'entry': entry,
  };
}

/// 模型给的参数 → 大脑写路由的草稿。
///
/// ⚠️ **拿不准就抛**（不许悄悄记一笔错的）：方向/金额/日期缺了或读不出
/// ⇒ ⇒ 模型会看到原因并去问用户。
Map<String, dynamic> _bookkeepingDraftFromArgs(
  Map<String, dynamic> args, {
  String? toolCallId,
  String? evidenceArtifactId,
}) {
  final direction = (_bookkeepingText(args['direction']) ?? '').toLowerCase();
  if (!_bookkeepingDirections.contains(direction)) {
    throw ArgumentError(
      'bookkeeping_record: direction must be "expense" or "income" '
      '(got ${jsonEncode(args['direction'])})',
    );
  }

  final rawAmount = args['amount'];
  final amount = rawAmount is num
      ? rawAmount.toDouble()
      : double.tryParse(rawAmount?.toString() ?? '');
  if (amount == null || !amount.isFinite || amount <= 0) {
    throw ArgumentError(
      'bookkeeping_record: amount must be a positive number '
      '(got ${jsonEncode(rawAmount)})',
    );
  }

  final occurredAt =
      _bookkeepingText(args['occurred_at']) ??
      _bookkeepingText(args['occurredAt']);
  if (occurredAt == null) {
    throw ArgumentError(
      'bookkeeping_record: occurred_at is required — ask the user when the '
      'screenshot has no date',
    );
  }

  final currencyRaw = _bookkeepingText(args['currency']);
  final currency = currencyRaw?.toUpperCase();
  if (currency != null && !RegExp(r'^[A-Z]{3}$').hasMatch(currency)) {
    throw ArgumentError(
      'bookkeeping_record: currency must be a 3-letter ISO 4217 code '
      '(got ${jsonEncode(currencyRaw)})',
    );
  }

  final categoryRaw = _bookkeepingText(args['category'])?.toLowerCase();
  if (categoryRaw != null && !_bookkeepingCategories.contains(categoryRaw)) {
    throw ArgumentError(
      'bookkeeping_record: category is not in the fixed vocabulary '
      '(got ${jsonEncode(categoryRaw)})',
    );
  }

  final merchant = _bookkeepingText(args['merchant']);
  final note = _bookkeepingText(args['note']);
  final person = _bookkeepingText(args['person']);
  final place = _bookkeepingText(args['place']);

  return <String, dynamic>{
    'clientEntryId': _bookkeepingEntryIdFor(toolCallId),
    'direction': direction,
    'amount': amount,
    if (currency != null) 'currency': currency,
    if (merchant != null) 'merchant': merchant,
    'occurredAt': occurredAt,
    if (categoryRaw != null) 'category': categoryRaw,
    if (note != null) 'note': note,
    // 人／地点 ⇒ 本体图里的**实体**（大脑把关系类型也一并登记）。
    if (person != null) 'person': person,
    if (place != null) 'place': place,
    // 证据图：当轮那张订单/收据截图归档后的 artifactId（由客户端带，
    // 模型不填这一格）。
    if (evidenceArtifactId != null && evidenceArtifactId.isNotEmpty)
      'evidenceArtifactId': evidenceArtifactId,
  };
}

/// 入账成功的**回执**（模型看到的那一句 —— 卡片的完整形状留在本地）。
String _bookkeepingReceipt(Map<String, dynamic> entry) {
  final occurred = entry['occurredAt'] as String? ?? '';
  final direction = entry['direction'] as String? ?? '';
  final currency = entry['currency'] as String? ?? 'CNY';
  final amount = (entry['amount'] as num?)?.toDouble() ?? 0;
  final merchant = entry['merchant'] as String?;
  final category = entry['category'] as String? ?? 'other';
  final id = entry['id'] as String? ?? '';
  return 'recorded: $occurred $direction $currency '
      '${amount.toStringAsFixed(2)}'
      '${merchant != null ? ' at $merchant' : ''} ($category) [$id]';
}

/// 账目读面的**回执**（月汇总 ＋ 最多 50 条明细）。
String _bookkeepingLedgerReport(Map<String, dynamic> ledger) {
  final month = ledger['month'] as String? ?? '';
  final summary = ledger['summary'] as List<dynamic>? ?? const <dynamic>[];
  final head = summary.isEmpty
      ? 'no entries'
      : summary.map((raw) {
          final row = raw as Map<String, dynamic>;
          final currency = row['currency'] as String? ?? '';
          final expense = (row['expense'] as num?)?.toDouble() ?? 0;
          final income = (row['income'] as num?)?.toDouble() ?? 0;
          final count = row['count'] as num? ?? 0;
          return '$currency expense ${expense.toStringAsFixed(2)} / income '
              '${income.toStringAsFixed(2)} ($count)';
        }).join('; ');
  final entries = ledger['entries'] as List<dynamic>? ?? const <dynamic>[];
  final shown = entries.take(50).map((raw) {
    final entry = raw as Map<String, dynamic>;
    final occurred = entry['occurredAt'] as String? ?? '';
    final direction = entry['direction'] as String? ?? '';
    final currency = entry['currency'] as String? ?? '';
    final amount = (entry['amount'] as num?)?.toDouble() ?? 0;
    final merchant = entry['merchant'] as String?;
    final category = entry['category'] as String? ?? '';
    return '- $occurred $direction $currency ${amount.toStringAsFixed(2)}'
        '${merchant != null ? ' $merchant' : ''} ($category)';
  }).join('\n');
  final more = entries.length > 50 ? '\n… ${entries.length - 50} more' : '';
  return '$month: $head\n$shown$more';
}
