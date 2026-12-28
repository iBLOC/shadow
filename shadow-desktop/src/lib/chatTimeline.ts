/**
 * 聊天记录时间线 —— **纯逻辑层**（无 React、无网络）。
 *
 * ## 它是什么
 *
 * 「一条一直在的聊天」那条**连续时间线**的模型层：
 * · 正本消息（canonical message）↔ 界面消息的映射；
 * · 向上加载的**页边界**与**已到顶**判定（口径来自服务端，不在前端算）；
 * · 引用 → 定位（locate ＋ highlight）；
 * · 三态（空态／无历史／加载失败）与「检索未就绪」的**降级**口径。
 *
 * ## 契约来源（**不许自己另立**）
 *
 * · 正本消息格字段名：热记忆规格 §13.2（`id`／`session_id`／`role`／`content`／
 *   `created_at`／`speaker`／`seq`／`artifact_ids`／`reply_to`）；
 * · 唯一读口与信封：§13.3（`items`／`next_cursor`／`prev_cursor`／`has_more`／
 *   `degraded_sources`）；
 * · 「已到顶」＝ `has_more=false`：§13.4（**只用一个标志位**）；
 * · 问句检索三态：§14.4（`hits`／`no_history`／`no_match`——**不许用空数组表达「没找到」**）。
 *
 * ⚠️ **前端不许自己造状态机**（§3.4）：本页**不排序**、**不算页边界**、
 * **不算 `reply_to`**、**不建索引**。它只做「把服务端给的东西按原样摆出来」。
 */

/** 读口默认页大小（§13.5：默认 50，上限 200）。 */
export const HISTORY_PAGE_LIMIT = 50;
/** 读口页大小上限（§13.5）。 */
export const HISTORY_PAGE_LIMIT_MAX = 200;

/**
 * 正本消息（canonical message）—— **正本原样**（§13.2）。
 *
 * ⚠️ `seq` 与 `artifact_ids` **今天正本侧还没有**（§13.2 缺口①②）⇒ ⇒
 * 形状上**可为 null／可缺省**，前端**不许自己造**。
 */
export interface CanonicalMessage {
  id: string;
  session_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  /** RFC3339 UTC。 */
  created_at: string;
  /** 说话人事实（JSON 串）——**有才带**，没有不给键（§13.2）。 */
  speaker?: string | null;
  /** 会话内单调序号——【等接口】公开类型今天还没有（§13.2 缺口①）。 */
  seq?: number | null;
  /** 图片引用——【等接口】正本侧今天还没有（§13.2 缺口②）。 */
  artifact_ids?: string[] | null;
}

/**
 * 读口回包信封（§13.3）。
 *
 * ⚠️ 游标**不透明**：前端**不许构造、不许解析、不许改**（§13.3）。
 */
export interface HistoryPage {
  /** 恒为「从旧到新」（§13.3）⇒ ⇒ 前端**直接追加**即可。 */
  items: CanonicalMessage[];
  next_cursor: string | null;
  prev_cursor: string | null;
  /** `false` **就是**「已到顶」（§13.4）—— 只用这一个标志位。 */
  has_more: boolean;
  /** 检索链逐源跳过——**降级要如实暴露**（§13.6）。 */
  degraded_sources: string[];
}

/**
 * 读口**形状不认识**时的错。
 *
 * ⚠️ **不许**把别的形状当空列表（那＝「恒空且不报错」那一族：§13.6）。
 */
export class HistoryShapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HistoryShapeError';
  }
}

/** 问句检索的三态 outcome（§14.4）。 */
export type RecallOutcome = 'hits' | 'no_history' | 'no_match';

/** 一条命中（§14.3）—— 字段名与正本逐字一致。 */
export interface RecallHit {
  /** 正本一条消息的 id（§14.5：**必须落回正本一条消息**）。 */
  message_id: string;
  session_id: string;
  role: 'user' | 'assistant' | 'system';
  created_at: string;
  seq?: number | null;
  /** 给界面显示的片段（可截断）。 */
  snippet: string;
  score?: number | null;
  /** 来源标识（§14.7）：派生/召回内容带来源消息 id。 */
  source?: { kind: string; source_message_ids?: string[] } | null;
}

/** 问句检索回包（§14.3）。 */
export interface RecallResponse {
  outcome: RecallOutcome;
  hits: RecallHit[];
  sources_used: string[];
  degraded_sources: string[];
}

/**
 * 问句检索**能力未就绪**（端点 404／未实现／形状不认识）。
 *
 * ⚠️ 这一族**不许**被画成「没找到相关内容」——那是两件事（§14.4）。
 */
export class RecallUnavailableError extends Error {
  /** 界面该说的话的键（§2.3 跨端文案键）。 */
  readonly reason: 'not_implemented' | 'bad_shape' | 'failed';
  constructor(reason: 'not_implemented' | 'bad_shape' | 'failed', message: string) {
    super(message);
    this.name = 'RecallUnavailableError';
    this.reason = reason;
  }
}

/**
 * 严格解析读口回包（§13.3／§13.6）。
 *
 * ⚠️ **形状不认识 ⇒ 报错**，不是空列表 —— 否则「取不到」与「没有」混成一个
 * （失败长得像成功那一族）。
 */
export function parseHistoryPage(raw: unknown): HistoryPage {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new HistoryShapeError('history page must be an object with items');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.items)) {
    throw new HistoryShapeError('history page carries no items array');
  }
  const items: CanonicalMessage[] = [];
  for (const entry of obj.items) {
    if (!entry || typeof entry !== 'object') {
      throw new HistoryShapeError('history page item must be an object');
    }
    const m = entry as Record<string, unknown>;
    if (typeof m.id !== 'string' || m.id === '') {
      throw new HistoryShapeError('history page item carries no id');
    }
    if (m.role !== 'user' && m.role !== 'assistant' && m.role !== 'system') {
      throw new HistoryShapeError(`history page item carries an unknown role: ${String(m.role)}`);
    }
    if (typeof m.content !== 'string') {
      throw new HistoryShapeError('history page item carries no content');
    }
    if (typeof m.created_at !== 'string') {
      throw new HistoryShapeError('history page item carries no created_at');
    }
    items.push({
      id: m.id,
      session_id: typeof m.session_id === 'string' ? m.session_id : '',
      role: m.role,
      content: m.content,
      created_at: m.created_at,
      speaker: typeof m.speaker === 'string' ? m.speaker : null,
      seq: typeof m.seq === 'number' ? m.seq : null,
      artifact_ids: Array.isArray(m.artifact_ids) ? m.artifact_ids.map(String) : null,
    });
  }
  return {
    items,
    next_cursor: typeof obj.next_cursor === 'string' ? obj.next_cursor : null,
    prev_cursor: typeof obj.prev_cursor === 'string' ? obj.prev_cursor : null,
    has_more: obj.has_more === true,
    degraded_sources: Array.isArray(obj.degraded_sources)
      ? obj.degraded_sources.map(String)
      : [],
  };
}

/**
 * 严格解析问句检索回包（§14.3／§14.4）。
 *
 * ⚠️ **`outcome="hits"` ＋ `hits=[]` 是非法格**（§14.4）⇒ ⇒ 客户端**判红**
 * （不许把它画成「没找到」）。
 */
export function parseRecallResponse(raw: unknown): RecallResponse {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new RecallUnavailableError('bad_shape', 'recall response must be an object');
  }
  const obj = raw as Record<string, unknown>;
  const outcome = obj.outcome;
  if (outcome !== 'hits' && outcome !== 'no_history' && outcome !== 'no_match') {
    throw new RecallUnavailableError('bad_shape', `recall outcome unknown: ${String(outcome)}`);
  }
  if (!Array.isArray(obj.hits)) {
    throw new RecallUnavailableError('bad_shape', 'recall response carries no hits array');
  }
  const hits: RecallHit[] = [];
  for (const entry of obj.hits) {
    if (!entry || typeof entry !== 'object') {
      throw new RecallUnavailableError('bad_shape', 'recall hit must be an object');
    }
    const h = entry as Record<string, unknown>;
    if (typeof h.message_id !== 'string' || h.message_id === '') {
      // ⚠️ 落不到正本一条消息上的命中**不许**出现在 hits 里（§14.5）。
      throw new RecallUnavailableError('bad_shape', 'recall hit carries no message_id');
    }
    if (typeof h.snippet !== 'string') {
      throw new RecallUnavailableError('bad_shape', 'recall hit carries no snippet');
    }
    hits.push({
      message_id: h.message_id,
      session_id: typeof h.session_id === 'string' ? h.session_id : '',
      role: (h.role === 'user' || h.role === 'assistant' || h.role === 'system'
        ? h.role
        : 'user'),
      created_at: typeof h.created_at === 'string' ? h.created_at : '',
      seq: typeof h.seq === 'number' ? h.seq : null,
      snippet: h.snippet,
      score: typeof h.score === 'number' ? h.score : null,
      source: (() => {
        if (!h.source || typeof h.source !== 'object') return null;
        const s = h.source as { kind?: unknown; source_message_ids?: unknown };
        return {
          kind: typeof s.kind === 'string' ? s.kind : 'unknown',
          source_message_ids: Array.isArray(s.source_message_ids)
            ? s.source_message_ids.map(String)
            : undefined,
        };
      })(),
    });
  }
  if (outcome === 'hits' && hits.length === 0) {
    // ⚠️ 非法格（§14.4）⇒ ⇒ **报错**，不许画成「没找到」。
    throw new RecallUnavailableError('bad_shape', 'recall outcome=hits but hits is empty');
  }
  return {
    outcome,
    hits,
    sources_used: Array.isArray(obj.sources_used) ? obj.sources_used.map(String) : [],
    degraded_sources: Array.isArray(obj.degraded_sources)
      ? obj.degraded_sources.map(String)
      : [],
  };
}

/**
 * 时间线状态 —— **三态 ＋ 两个过程态**。
 *
 * · `empty` ＝ 这个窗口一条消息都没有（正本为空）⇒ **空态**；
 * · `ready` ＝ 有内容（`atTop` 说明已到顶 ⇒ 顶部显示「没有更早的了」）；
 * · `error` ＝ 读不到（可重试）⇒ **失败态**（不是红框弹窗）。
 */
export type TimelineState = 'loading' | 'empty' | 'ready' | 'error';

/** 时间线的**视图状态**（纯数据，界面照它画）。 */
export interface TimelineView {
  state: TimelineState;
  /** 恒为「从旧到新」（服务端给的顺序，前端不排）。 */
  messages: CanonicalMessage[];
  /** 还有更早的（§13.4：`has_more`）。 */
  atTop: boolean;
  /** 更早一页的游标（**不透明**，前端不许构造）。 */
  olderCursor: string | null;
  /** 正在取更早的一页（in-flight 锁）。 */
  loadingOlder: boolean;
  /** 读不到时的原话（诚实）。 */
  error: string | null;
  /** 检索链逐源跳过（降级要如实暴露）。 */
  degradedSources: string[];
  /**
   * 这一份时间线**属于哪个会话**（`null` ＝ 还没装上任何一页）。
   *
   * ⚠️ **会话换了 ⇒ ⇒ 整份换掉** —— 不许两个会话的消息混进同一条时间线
   *   ⇒ ⇒ 那是「两份真相源」那一族 ⇒ ⇒ 这一格就是那道护栏的落脚点。
   */
  sessionId: string | null;
}

/** 初始视图。 */
export function initialTimelineView(): TimelineView {
  return {
    state: 'loading',
    messages: [],
    atTop: false,
    olderCursor: null,
    loadingOlder: false,
    error: null,
    degradedSources: [],
    sessionId: null,
  };
}

/**
 * 把一页**并进**已有的时间线（§13.3：顺序恒为「从旧到新」⇒ **直接追加**）。
 *
 * ⚠️ **前端不排序、不改内容**（服务端给什么就是什么）⇒ ⇒ 只有**页边界**
 * 由服务端的 `has_more` 决定。
 *
 * ⚠️⚠️ **两条护栏**（2026-12-28 出包那一轮真渲染实拍后补 —— dev 下
 * `React.StrictMode` 让 effect 双跑 ⇒ ⇒ 读口被拉两遍 ⇒ ⇒ 同一页被追加两次
 * ⇒ ⇒ 消息条数翻倍 ⇒ ⇒ **失败长得像成功**）：
 *
 * ❶ **幂等护栏：同一页被追加两次不许翻倍** —— 按**正本 id**去重
 *    （id 由正本给、每条消息唯一 ⇒ §13.2）⇒ ⇒ 同一页追加 N 次与追加 1 次
 *    **结果逐字相同**。
 *    ⚠️ **只去重**：不排序、不改内容、**不合并两条 id 不同的消息**。
 * ❷ **会话护栏：会话换了不许把两个会话混进同一条时间线** —— 时间线知道自己
 *    属于哪个会话（`view.sessionId`）⇒ ⇒ 换了会话：
 *    · `newer`（一次整页重取）⇒ ⇒ **整份换掉**（旧会话那份作废）；
 *    · `older`（往回翻一页）⇒ ⇒ **陈旧回包直接丢弃**（那是上一个会话的）。
 *    ⇒ ⇒ 「两份真相源」那一族在客户端这一侧也堵住。
 *
 * @param sessionId 这一页**属于哪个会话**（调用方知道）⇒ ⇒ 护栏 ❷ 的依据。
 */
export function appendHistoryPage(
  view: TimelineView,
  page: HistoryPage,
  mode: 'older' | 'newer',
  sessionId?: string | null,
): TimelineView {
  // ---- ❷ 会话护栏 ----
  const switched =
    sessionId != null && view.sessionId != null && sessionId !== view.sessionId;
  if (switched && mode === 'older') {
    // ⚠️ 陈旧回包（上一个会话的「更早一页」）⇒ ⇒ **不许混进来** ⇒ ⇒ 原样不动。
    return { ...view, loadingOlder: false };
  }
  const base = switched ? initialTimelineView() : view;

  // ---- ❶ 幂等护栏：按正本 id 去重（同一页追加两次 ⇒ 不翻倍）----
  const seen = new Set(base.messages.map((m) => m.id));
  const fresh = page.items.filter((m) => {
    if (seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });

  const merged =
    mode === 'older'
      ? [...fresh, ...base.messages]
      : [...base.messages, ...fresh];
  // ⚠️ **「已到顶」只有一个来源**（§13.4）：has_more。
  //    has_more 在**每一页**上说的都是同一件事：「**我前面**还有没有更早的」。
  //    ⇒ ⇒ 「没有更早的了」＝ has_more 为假 ⇒ ⇒ 两页两种取法都不对，只有这一种。
  // ⚠️ **has_more 为真但没有游标** ⇒ ⇒ 翻不动 ⇒ ⇒ 也算到顶（不许假装还能翻）。
  const atTop = !page.has_more || !page.next_cursor;
  return {
    ...base,
    state: merged.length === 0 ? 'empty' : 'ready',
    messages: merged,
    atTop,
  // ⚠️ **更早一页的游标恒来自这一页的 next_cursor**（不透明 ⇒ 前端不许构造）。
    olderCursor: page.next_cursor,
    loadingOlder: false,
    error: null,
    sessionId: sessionId != null ? sessionId : base.sessionId,
    degradedSources: [
      ...new Set([...base.degradedSources, ...page.degraded_sources]),
    ],
  };
}

/**
 * 顶部状态行 —— **三态 ＋ 到顶**的**唯一**口径（界面照它画）。
 *
 * ⚠️ 「已到顶」**只有** `has_more=false` 这一个来源（§13.4）⇒ ⇒
 * **不许**再有一个「到顶了」标志位。
 */
export type TimelineTopLine =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'at_top' }
  | { kind: 'error'; message: string };

/** 由视图状态算出顶部那一行。 */
export function timelineTopLine(view: TimelineView): TimelineTopLine {
  if (view.loadingOlder) return { kind: 'loading' };
  if (view.error) return { kind: 'error', message: view.error };
  if (view.state === 'ready' && view.atTop) return { kind: 'at_top' };
  return { kind: 'none' };
}

/**
 * 引用 → 定位（§14.5／C4）。
 *
 * 返回**那一条在时间线里的下标**；**不在已加载窗口内 ⇒ 返回 null**
 * （界面据此说「这条还没加载到，先往上翻」，**不许**静默不跳）。
 */
export function locateByMessageId(
  messages: readonly CanonicalMessage[],
  messageId: string,
): number | null {
  for (let i = 0; i < messages.length; i += 1) {
    if (messages[i].id === messageId) return i;
  }
  return null;
}

/**
 * 命中 → **需要往上翻到哪一条**（§14.5）。
 *
 * ⚠️ 前端**不自己算**「它在第几页」—— 它只说「**它不在已加载的窗口里**」
 * ⇒ ⇒ 界面触发一次向上加载，**加载完再定位**。
 */
export function needsOlderLoad(
  messages: readonly CanonicalMessage[],
  messageId: string,
): boolean {
  return locateByMessageId(messages, messageId) === null;
}

/**
 * 命中 → 界面片段（截断，给引用条显示）。
 *
 * ⚠️ 片段**来自命中本身**（§14.3 的 `snippet`）⇒ ⇒ 前端**不许自己摘**正文
 * （那会造出第二份「原文」）。
 */

/**
 * **本地缓存里的一条消息** —— **只当富渲染补全**（工具卡／图表／图片引用）。
 *
 * ⚠️ 本地镜像**降级为缓存**（§1.3）⇒ ⇒ 它**不是历史源** ⇒ ⇒ 身份以正本为准。
 */
export interface LocalMessageLike {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  /** ISO 字符串（本地那份存的是 Date ⇒ 比较前先归一）。 */
  timestamp: string;
}

/** 配对容差（毫秒）—— 正本与本地那份的时钟不可能逐毫秒一致。 */
export const MESSAGE_MATCH_TOLERANCE_MS = 2000;

/**
 * 同一条消息吗？（角色 ＋ 正文 ＋ 时间窗）。
 *
 * ⚠️ **今天没有正本 id 可配**（脑仓投影把正本 id 丢了，§13.7 ⇒ D2）
 * ⇒ ⇒ 只能按「角色 ＋ 正文 ＋ 时间窗」配 ⇒ ⇒ **这是欠账，不是设计**。
 */
export function isSameMessage(a: CanonicalMessage, b: LocalMessageLike): boolean {
  if (a.role !== b.role) return false;
  if (a.content.trim() !== b.content.trim()) return false;
  const ta = Date.parse(a.created_at);
  const tb = Date.parse(b.timestamp);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return false;
  return Math.abs(ta - tb) <= MESSAGE_MATCH_TOLERANCE_MS;
}

/** 时间线上的一格 —— 一条消息在界面上的存在。 */
export interface TimelineEntry {
  /** 正本那条（**没有时为 null** —— 新发还没落正本的那几条）。 */
  canonical: CanonicalMessage | null;
  /** 本地缓存那条（**富渲染补全**；正本有而本地没有时为 null）。 */
  local: LocalMessageLike | null;
  /** 稳定下标（导出排序用）。 */
  index: number;
}

/** 一格的身份 —— **正本 id 优先**（引用与导出都认它）。 */
export function timelineEntryId(entry: TimelineEntry): string {
  return entry.canonical?.id ?? entry.local?.id ?? '';
}

/** 一格的时间。 */
export function timelineEntryCreatedAt(entry: TimelineEntry): string {
  return entry.canonical?.created_at ?? entry.local?.timestamp ?? '';
}

/**
 * **正本 ⨯ 本地缓存 → 时间线**（§3.4：前端**不造第二份真相源**）。
 *
 * 三条规则（逐条都有理由）：
 *
 * ❶ **正本的顺序就是时间线的顺序** —— 服务端给什么就是什么（前端不排序）。
 * ❷ **本地缓存只补富渲染** —— 配上的那条用本地那份画（工具卡／图表／图片引用），
 *    **身份仍以正本为准**（id／seq／created_at 全部取正本）。
 * ❸ **本地那些「比正本更新」的才进时间线**（还没落正本的那几轮）；
 *    **更早的本地消息一律不进** —— 它们属于更早的历史，**由正本翻页给**
 *    ⇒ ⇒ 否则同一段历史会从两个口径各冒一次（＝两份真相源）。
 *
 * ⚠️ **正本一条都没有时**（读口还没通／这一段本来就是空的）⇒ ⇒ 本地那些全进
 * ⇒ ⇒ 「界面空着」与「界面有东西」两件事不会混成一个。
 */
export function mergeTimeline(
  canonical: readonly CanonicalMessage[],
  local: readonly LocalMessageLike[],
): TimelineEntry[] {
  const usedLocal = new Set<number>();
  const entries: TimelineEntry[] = [];
  for (const c of canonical) {
    let match = -1;
    for (let i = 0; i < local.length; i += 1) {
      if (usedLocal.has(i)) continue;
      if (isSameMessage(c, local[i])) {
        match = i;
        break;
      }
    }
    if (match >= 0) usedLocal.add(match);
    entries.push({
      canonical: c,
      local: match >= 0 ? local[match] : null,
      index: entries.length,
    });
  }
  // ⚠️ **正本最新一条的时间** —— 判「本地那条是不是更新的」
  let newestCanonical = 0;
  for (const c of canonical) {
    const t = Date.parse(c.created_at);
    if (!Number.isNaN(t) && t > newestCanonical) newestCanonical = t;
  }
  for (let i = 0; i < local.length; i += 1) {
    if (usedLocal.has(i)) continue;
    const parsed = Date.parse(local[i].timestamp);
    const localTime = Number.isNaN(parsed) ? 0 : parsed;
    if (canonical.length > 0 && localTime <= newestCanonical) continue;
    entries.push({ canonical: null, local: local[i], index: entries.length });
  }
  return entries;
}

export function hitSnippet(hit: RecallHit, max = 80): string {
  const text = hit.snippet.replace(/\s+/g, ' ').trim();
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}
