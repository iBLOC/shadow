// ─────────────────────────────────────────────────────────────────────────────
// 聊天记录时间线 —— **纯逻辑层**（无 widget、无网络）。
//
// ## 它是什么
//
// 「一条一直在的聊天」那条**连续时间线**的模型层：
// · 正本消息（canonical message）↔ 界面消息的映射；
// · 向上加载的**页边界**与**已到顶**判定（口径来自服务端，不在前端算）；
// · 引用 → 定位（locate ＋ highlight）；
// · 三态（空态／无历史／加载失败）与「检索未就绪」的**降级**口径。
//
// ## 契约来源（**不许自己另立**）
//
// · 正本消息格字段名：热记忆规格 §13.2（id／session_id／role／content／
//   created_at／speaker／seq／artifact_ids／reply_to）；
// · 唯一读口与信封：§13.3（items／next_cursor／prev_cursor／has_more／
//   degraded_sources）；
// · 「已到顶」＝ has_more=false：§13.4（**只用一个标志位**）；
// · 问句检索三态：§14.4（hits／no_history／no_match —— **不许用空数组表达
//   「没找到」**）。
//
// ⚠️ **前端不许自己造状态机**（规格 §3.4）：本页**不排序**、**不算页边界**、
// **不算 reply_to**、**不建索引**。它只做「把服务端给的东西按原样摆出来」。
//
// ## 桌面孪生
//
// shadow-desktop/src/lib/chatTimeline.ts —— **同一份契约**。
// ⚠️ Dart 标识符按 Dart 惯例（lowerCamelCase）；**JSON 字段名逐字相同**。
// ─────────────────────────────────────────────────────────────────────────────

/// 读口默认页大小（§13.5：默认 50，上限 200）。
const int kHistoryPageLimit = 50;

/// 读口页大小上限（§13.5）。
const int kHistoryPageLimitMax = 200;

/// 正本消息的角色 —— **只有这三种**（别的拼法一律报错）。
const String kRoleUser = 'user';
const String kRoleAssistant = 'assistant';
const String kRoleSystem = 'system';

/// 问句检索的三态 outcome（§14.4）。
class RecallOutcome {
  /// 命中（**必非空**）。
  static const String hits = 'hits';

  /// 正本这一段**确实没有**历史。
  static const String noHistory = 'no_history';

  /// 有历史，**没命中**。
  static const String noMatch = 'no_match';

  /// 全部合法取值。
  static const List<String> all = <String>[hits, noHistory, noMatch];

  const RecallOutcome._();
}

/// 「检索能力未就绪」的三种原因（§14.8）。
class RecallUnavailableReason {
  /// 端点 404／未实现。
  static const String notImplemented = 'not_implemented';

  /// 回包形状不认识。
  static const String badShape = 'bad_shape';

  /// 别的失败（网络／5xx）。
  static const String failed = 'failed';

  const RecallUnavailableReason._();
}

/// 正本消息（canonical message）—— **正本原样**（§13.2）。
///
/// ⚠️ [seq] 与 [artifactIds] **今天正本侧还没有**（§13.2 缺口①②）⇒ ⇒
/// 形状上**可为 null／可缺省**，前端**不许自己造**。
class CanonicalMessage {
  /// 正本一条消息的 id（引用定位与导出的身份）。
  final String id;

  /// 所属会话 id。
  final String sessionId;

  /// user／assistant／system。
  final String role;

  /// 正文。
  final String content;

  /// RFC3339 UTC。
  final String createdAt;

  /// 说话人事实（JSON 串）—— **有才带**。
  final String? speaker;

  /// 会话内单调序号 ——【等接口】正本侧今天还没有（§13.2 缺口①）。
  final int? seq;

  /// 图片引用 ——【等接口】正本侧今天还没有（§13.2 缺口②）。
  final List<String>? artifactIds;

  const CanonicalMessage({
    required this.id,
    required this.sessionId,
    required this.role,
    required this.content,
    required this.createdAt,
    this.speaker,
    this.seq,
    this.artifactIds,
  });

  /// 读口回包里的一格 —— **JSON 键名与正本逐字一致**。
  factory CanonicalMessage.fromJson(Map<String, dynamic> json) {
    return CanonicalMessage(
      id: json['id'] as String,
      sessionId: (json['session_id'] as String?) ?? '',
      role: json['role'] as String,
      content: (json['content'] as String?) ?? '',
      createdAt: (json['created_at'] as String?) ?? '',
      speaker: json['speaker'] as String?,
      seq: (json['seq'] as num?)?.toInt(),
      artifactIds: json['artifact_ids'] is List
          ? (json['artifact_ids'] as List<dynamic>).map((e) => '$e').toList()
          : null,
    );
  }

  /// 回到 JSON —— **键名与正本逐字一致**。
  Map<String, dynamic> toJson() {
    return <String, dynamic>{
      'id': id,
      'session_id': sessionId,
      'role': role,
      'content': content,
      'created_at': createdAt,
      'speaker': speaker,
      'seq': seq,
      'artifact_ids': artifactIds,
    };
  }
}

/// 读口回包信封（§13.3）。
///
/// ⚠️ 游标**不透明**：客户端**不许构造、不许解析、不许改**（§13.3）。
class HistoryPage {
  /// 恒为「从旧到新」（§13.3）⇒ ⇒ 前端**直接追加**即可。
  final List<CanonicalMessage> items;

  /// 更早一页的游标（**不透明**）。
  final String? nextCursor;

  /// 更新一页的游标（**不透明**）。
  final String? prevCursor;

  /// false **就是**「已到顶」（§13.4）—— 只用这一个标志位。
  final bool hasMore;

  /// 检索链逐源跳过 —— **降级要如实暴露**（§13.6）。
  final List<String> degradedSources;

  const HistoryPage({
    required this.items,
    this.nextCursor,
    this.prevCursor,
    required this.hasMore,
    this.degradedSources = const <String>[],
  });
}

/// 读口**形状不认识**时的错。
///
/// ⚠️ **不许**把别的形状当空列表（那＝「恒空且不报错」那一族：§13.6）。
class HistoryShapeError implements Exception {
  final String message;

  const HistoryShapeError(this.message);

  @override
  String toString() => 'HistoryShapeError: $message';
}

/// 问句检索**能力未就绪**（端点 404／未实现／形状不认识）。
///
/// ⚠️ 这一族**不许**被画成「没找到相关内容」—— 那是两件事（§14.4）。
class RecallUnavailableError implements Exception {
  /// 界面该说的话的**原因**（§2.3 跨端文案键）。
  final String reason;

  final String message;

  const RecallUnavailableError(this.reason, this.message);

  @override
  String toString() => 'RecallUnavailableError($reason): $message';
}

/// 一条命中（§14.3）—— 字段名与正本逐字一致。
class RecallHit {
  /// 正本一条消息的 id（§14.5：**必须落回正本一条消息**）。
  final String messageId;

  final String sessionId;

  final String role;

  final String createdAt;

  final int? seq;

  /// 给界面显示的片段（可截断）。
  final String snippet;

  final double? score;

  /// 来源标识（§14.7）。
  final RecallHitSource? source;

  const RecallHit({
    required this.messageId,
    required this.sessionId,
    required this.role,
    required this.createdAt,
    this.seq,
    required this.snippet,
    this.score,
    this.source,
  });
}

/// 命中的来源标识（§14.7）。
class RecallHitSource {
  /// conversation（来自会话正本）／derived（派生内容）。
  final String kind;

  /// 派生内容带的来源消息 id。
  final List<String>? sourceMessageIds;

  const RecallHitSource({required this.kind, this.sourceMessageIds});
}

/// 问句检索回包（§14.3）。
class RecallResponse {
  /// hits／no_history／no_match。
  final String outcome;

  final List<RecallHit> hits;

  final List<String> sourcesUsed;

  final List<String> degradedSources;

  const RecallResponse({
    required this.outcome,
    required this.hits,
    this.sourcesUsed = const <String>[],
    this.degradedSources = const <String>[],
  });
}

/// 严格解析读口回包（§13.3／§13.6）。
///
/// ⚠️ **形状不认识 ⇒ 报错**，不是空列表 —— 否则「取不到」与「没有」混成一个
/// （失败长得像成功那一族）。
HistoryPage parseHistoryPage(dynamic raw) {
  if (raw is! Map) {
    throw const HistoryShapeError('history page must be an object with items');
  }
  final Object? itemsRaw = raw['items'];
  if (itemsRaw is! List) {
    throw const HistoryShapeError('history page carries no items array');
  }
  final items = <CanonicalMessage>[];
  for (final entry in itemsRaw) {
    if (entry is! Map) {
      throw const HistoryShapeError('history page item must be an object');
    }
    final json = Map<String, dynamic>.from(entry);
    final id = json['id'];
    if (id is! String || id.isEmpty) {
      throw const HistoryShapeError('history page item carries no id');
    }
    final role = json['role'];
    if (role != kRoleUser &&
        role != kRoleAssistant &&
        role != kRoleSystem) {
      throw HistoryShapeError(
        'history page item carries an unknown role: $role',
      );
    }
    final content = json['content'];
    if (content is! String) {
      throw const HistoryShapeError('history page item carries no content');
    }
    final createdAt = json['created_at'];
    if (createdAt is! String) {
      throw const HistoryShapeError('history page item carries no created_at');
    }
    items.add(
      CanonicalMessage(
        id: id,
        sessionId: (json['session_id'] as String?) ?? '',
        role: role as String,
        content: content,
        createdAt: createdAt,
        speaker: json['speaker'] as String?,
        seq: (json['seq'] as num?)?.toInt(),
        artifactIds: json['artifact_ids'] is List
            ? (json['artifact_ids'] as List<dynamic>)
                .map((e) => '$e')
                .toList()
            : null,
      ),
    );
  }
  return HistoryPage(
    items: items,
    nextCursor: raw['next_cursor'] as String?,
    prevCursor: raw['prev_cursor'] as String?,
    hasMore: raw['has_more'] == true,
    degradedSources: raw['degraded_sources'] is List
        ? (raw['degraded_sources'] as List<dynamic>)
            .map((e) => '$e')
            .toList()
        : const <String>[],
  );
}

/// 严格解析问句检索回包（§14.3／§14.4）。
///
/// ⚠️ **outcome=hits ＋ hits=[] 是非法格**（§14.4）⇒ ⇒ 客户端**判红**
/// （不许把它画成「没找到」）。
RecallResponse parseRecallResponse(dynamic raw) {
  if (raw is! Map) {
    throw const RecallUnavailableError(
      RecallUnavailableReason.badShape,
      'recall response must be an object',
    );
  }
  final outcome = raw['outcome'];
  if (outcome is! String || !RecallOutcome.all.contains(outcome)) {
    throw RecallUnavailableError(
      RecallUnavailableReason.badShape,
      'recall outcome unknown: $outcome',
    );
  }
  final hitsRaw = raw['hits'];
  if (hitsRaw is! List) {
    throw const RecallUnavailableError(
      RecallUnavailableReason.badShape,
      'recall response carries no hits array',
    );
  }
  final hits = <RecallHit>[];
  for (final entry in hitsRaw) {
    if (entry is! Map) {
      throw const RecallUnavailableError(
        RecallUnavailableReason.badShape,
        'recall hit must be an object',
      );
    }
    final messageId = entry['message_id'];
    if (messageId is! String || messageId.isEmpty) {
      // ⚠️ 落不到正本一条消息上的命中**不许**出现在 hits 里（§14.5）。
      throw const RecallUnavailableError(
        RecallUnavailableReason.badShape,
        'recall hit carries no message_id',
      );
    }
    final snippet = entry['snippet'];
    if (snippet is! String) {
      throw const RecallUnavailableError(
        RecallUnavailableReason.badShape,
        'recall hit carries no snippet',
      );
    }
    final role = entry['role'];
    final sourceRaw = entry['source'];
    hits.add(
      RecallHit(
        messageId: messageId,
        sessionId: (entry['session_id'] as String?) ?? '',
        role: (role == kRoleAssistant || role == kRoleSystem)
            ? role as String
            : kRoleUser,
        createdAt: (entry['created_at'] as String?) ?? '',
        seq: (entry['seq'] as num?)?.toInt(),
        snippet: snippet,
        score: (entry['score'] as num?)?.toDouble(),
        source: sourceRaw is Map
            ? RecallHitSource(
                kind: (sourceRaw['kind'] as String?) ?? 'unknown',
                sourceMessageIds: sourceRaw['source_message_ids'] is List
                    ? (sourceRaw['source_message_ids'] as List<dynamic>)
                        .map((e) => '$e')
                        .toList()
                    : null,
              )
            : null,
      ),
    );
  }
  if (outcome == RecallOutcome.hits && hits.isEmpty) {
    // ⚠️ 非法格（§14.4）⇒ ⇒ **报错**，不许画成「没找到」。
    throw const RecallUnavailableError(
      RecallUnavailableReason.badShape,
      'recall outcome=hits but hits is empty',
    );
  }
  return RecallResponse(
    outcome: outcome,
    hits: hits,
    sourcesUsed: raw['sources_used'] is List
        ? (raw['sources_used'] as List<dynamic>).map((e) => '$e').toList()
        : const <String>[],
    degradedSources: raw['degraded_sources'] is List
        ? (raw['degraded_sources'] as List<dynamic>)
            .map((e) => '$e')
            .toList()
        : const <String>[],
  );
}

/// 时间线状态 —— **三态 ＋ 两个过程态**。
///
/// · empty ＝ 这个窗口一条消息都没有（正本为空）⇒ **空态**；
/// · ready ＝ 有内容（atTop 说明已到顶 ⇒ 顶部显示「没有更早的了」）；
/// · error ＝ 读不到（可重试）⇒ **失败态**（不是红框弹窗）。
class TimelineState {
  static const String loading = 'loading';
  static const String empty = 'empty';
  static const String ready = 'ready';
  static const String error = 'error';

  const TimelineState._();
}

/// 时间线的**视图状态**（纯数据，界面照它画）。
class TimelineView {
  final String state;

  /// 恒为「从旧到新」（服务端给的顺序，前端不排）。
  final List<CanonicalMessage> messages;

  /// **已到顶**（§13.4：has_more 为假 ⇒ 没有更早的了）。
  final bool atTop;

  /// 更早一页的游标（**不透明**，前端不许构造）。
  final String? olderCursor;

  /// 正在取更早的一页（in-flight 锁）。
  final bool loadingOlder;

  /// 读不到时的原话（诚实）。
  final String? error;

  /// 检索链逐源跳过（降级要如实暴露）。
  final List<String> degradedSources;

  const TimelineView({
    required this.state,
    this.messages = const <CanonicalMessage>[],
    this.atTop = false,
    this.olderCursor,
    this.loadingOlder = false,
    this.error,
    this.degradedSources = const <String>[],
  });

  /// 改几个字段（其余原样）—— 界面状态更新用（**不改顺序、不改内容**）。
  TimelineView copyWith({
    String? state,
    List<CanonicalMessage>? messages,
    bool? atTop,
    String? olderCursor,
    bool? loadingOlder,
    String? error,
    List<String>? degradedSources,
  }) {
    return TimelineView(
      state: state ?? this.state,
      messages: messages ?? this.messages,
      atTop: atTop ?? this.atTop,
      olderCursor: olderCursor ?? this.olderCursor,
      loadingOlder: loadingOlder ?? this.loadingOlder,
      error: error ?? this.error,
      degradedSources: degradedSources ?? this.degradedSources,
    );
  }
}

/// 初始视图。
TimelineView initialTimelineView() {
  return const TimelineView(state: TimelineState.loading);
}

/// 把一页**并进**已有的时间线（§13.3：顺序恒为「从旧到新」⇒ **直接追加**）。
///
/// ⚠️ 前端**不排序、不去重**（服务端给什么就是什么）⇒ ⇒ 只有**页边界**
/// 由服务端的 has_more 决定。
///
/// [mode] ＝ 'older'（更早的一页 ⇒ **插在前面**）／'newer'（更新的一页 ⇒
/// **接在后面**）。
TimelineView appendHistoryPage(
  TimelineView view,
  HistoryPage page, {
  required String mode,
}) {
  final merged = mode == 'older'
      ? <CanonicalMessage>[...page.items, ...view.messages]
      : <CanonicalMessage>[...view.messages, ...page.items];
  // ⚠️ **「已到顶」只有一个来源**（§13.4）：has_more。
  //    has_more 在**每一页**上说的都是同一件事：「**我前面**还有没有更早的」。
  //    ⇒ ⇒ 「没有更早的了」＝ has_more 为假 ⇒ ⇒ 两页两种取法都不对，
  //    只有这一种。
  // ⚠️ **has_more 为真但没有游标** ⇒ ⇒ 翻不动 ⇒ ⇒ 也算到顶（不许假装
  //    还能翻）。
  final atTop = !page.hasMore || page.nextCursor == null;
  final degraded = <String>{
    ...view.degradedSources,
    ...page.degradedSources,
  }.toList();
  return TimelineView(
    state: merged.isEmpty ? TimelineState.empty : TimelineState.ready,
    messages: merged,
    atTop: atTop,
    // ⚠️ **更早一页的游标恒来自这一页的 next_cursor**（不透明 ⇒ 前端不许
    // 构造）。
    olderCursor: page.nextCursor,
    loadingOlder: false,
    error: null,
    degradedSources: degraded,
  );
}

/// 顶部状态行 —— **三态 ＋ 到顶**的**唯一**口径（界面照它画）。
///
/// ⚠️ 「已到顶」**只有** has_more=false 这一个来源（§13.4）⇒ ⇒
/// **不许**再有一个「到顶了」标志位。
sealed class TimelineTopLine {
  const TimelineTopLine();
}

/// 什么都不显示。
class TimelineTopLineNone extends TimelineTopLine {
  const TimelineTopLineNone();
}

/// 正在取更早的一页。
class TimelineTopLineLoading extends TimelineTopLine {
  const TimelineTopLineLoading();
}

/// 已到顶（没有更早的了）—— **不是错误**。
class TimelineTopLineAtTop extends TimelineTopLine {
  const TimelineTopLineAtTop();
}

/// 读不到 —— **可重试**。
class TimelineTopLineError extends TimelineTopLine {
  final String message;

  const TimelineTopLineError(this.message);
}

/// 由视图状态算出顶部那一行。
TimelineTopLine timelineTopLine(TimelineView view) {
  if (view.loadingOlder) return const TimelineTopLineLoading();
  if (view.error != null && view.error!.isNotEmpty) {
    return TimelineTopLineError(view.error!);
  }
  if (view.state == TimelineState.ready && view.atTop) {
    return const TimelineTopLineAtTop();
  }
  return const TimelineTopLineNone();
}

/// 活消息（客户端这一侧）的**视图 id**。
///
/// ⚠️【等接口】正本的消息 id 还没透出来（§13.7 缺口①）⇒ ⇒ 这一格先用
/// **客户端视图 id**（规格 §3.3 明写「客户端这一刀用客户端视图 id」）
/// ⇒ ⇒ **不许**把它当成正本 id ⇒ ⇒ 导出里那一格也照实带出去。
String localViewMessageId(int index) => 'local-$index';

/// 引用 → 定位（§14.5／C4）。
///
/// 返回**那一条在时间线里的下标**；**不在已加载窗口内 ⇒ 返回 null**
/// （界面据此说「这条还没加载到，先往上翻」，**不许**静默不跳）。
int? locateByMessageId(List<CanonicalMessage> messages, String messageId) {
  for (var i = 0; i < messages.length; i++) {
    if (messages[i].id == messageId) return i;
  }
  return null;
}

/// 命中 → **需要往上翻到哪一条**（§14.5）。
///
/// ⚠️ 前端**不自己算**「它在第几页」—— 它只说「**它不在已加载的窗口里**」
/// ⇒ ⇒ 界面触发一次向上加载，**加载完再定位**。
bool needsOlderLoad(List<CanonicalMessage> messages, String messageId) {
  return locateByMessageId(messages, messageId) == null;
}

/// 命中 → 界面片段（截断，给引用条显示）。
///
/// ⚠️ 片段**来自命中本身**（§14.3 的 snippet）⇒ ⇒ 前端**不许自己摘**正文
/// （那会造出第二份「原文」）。
String hitSnippet(RecallHit hit, [int max = 80]) {
  final text = hit.snippet.replaceAll(RegExp(r'\s+'), ' ').trim();
  if (text.length <= max) return text;
  return '${text.substring(0, max)}…';
}
