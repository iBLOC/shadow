#!/usr/bin/env node
/**
 * 说话人事实闸 —— 「这一轮是谁说的」能不能活到重开
 * ============================================================================
 *
 * ## 它钉什么
 *
 * 这一格能力的危险不是「读不出说话人」，而是**事实静默丢了、而失败长得像成功**：
 * 端脑递过来的事实被吞成 None，或老库没有那一列而读面假装「有一个空的」。
 * 所以判据量整条线（端脑写端 → HTTP wire → core → Lance 列 → 读面派生）：
 *
 *   S1 **只有一处存储**：事实落 Lance messages 表的 speaker 列；读面派生回事实；
 *      端脑不另建第二份历史表。
 *   S2 **演进接在首次打开**：老表缺列 ⇒ 首开补一列全 null（官方 AllNulls API），
 *      补列在 open_or_create 里，不是调用方自觉。
 *   S3 **演进失败说真话**：补列失败 ⇒ Err ⇒ connect 失败；撞乐观锁 ⇒ 重开确认
 *      列在即算成功，列不在 ⇒ 原错抛出（不静默降级）。
 *   S4 **写端不许吞事实**：序列化失败是写错误（Result + 问号），不是 None。
 *   S5 **两扇门都带事实**：非流式收口与流式终局都走 maybe_spoken_by。
 *   S6 **两端 wire 同形**：海马体与端脑的 add_message 都是 Option<String>；
 *      没有事实时不给线上添 null 噪音（缺席是事实，不是空壳）。
 *   S7 **判据真跑**：存储层 3 条 ＋ HTTP→Lance 真链路 3 条 ＋ wire 1 条 ＋ 端脑 4 条。
 *   S8 **读端不静默挂全链**：坏 JSON ⇒ None ＋ warn；列缺席 ⇒ 说真话（Err）。
 *   S9 **写失败不许长得像成功**（消息面 ＋ `handlers.rs` 整个面）：错误类型是
 *      `(StatusCode, String)`，core 的 NotFound ⇒ 404；这一面零裸 `String`。
 *   S10 **整个 handler 面零裸 String**：视觉／声纹／文档／本体／存储五个面
 *      都不许再拿 `String` 当错误类型（axum 会把它渲染成 200 + 纯文本）。
 *   S11 **失败路径的判据不许退化**：负控判据要在位（不许改名／删掉），
 *      且必须**钉状态码**（404／503／400），不许退回「200 ＋ 错误文本」那套。
 *   S12 **「没有」不许被压成「坏了」**：core 里 blob 的 `NotFound` 要保住
 *      （不许压成 `Storage`）⇒ ⇒ 「blob 没有」在 server 面才是 404 而不是 500。
 *   S13 **失败必须带机器码**：core 的错误族有稳定码表（ErrorCode）⇒ server
 *      面回 `{"code","message"}` 的 JSON ⇒ ⇒ 端脑按码分派（调用方**不读文案**）。
 *   S14 **关系这一族真的落盘**：复用现有图数据集（nodes／edges）⇒ ⇒ 端点
 *      统一成**实体 id** ⇒ ⇒ 存储层不再是 deferred 桩 ⇒ ⇒ 同一实例接线。
 *   S15 **端脑这一跳不许把机器码压成文案**：端脑的 hippocampus 面用端脑
 *      自己的规范错误体 ⇒ ⇒ 海马体那枚精确码放进 details.upstream_code
 *      ⇒ ⇒ 粗判看 code、细判看 upstream_code（调用方不读文案）。
 *   S16 **客户端这一跳也不许把机器码压成文案**：两端客户端把端脑那枚
 *      数字码解出来挂在错误对象上 ⇒ ⇒ **真正会分支的那一端**按码分支。
 *   S17 **记忆中心这一跳：失败要按族分因**：海马体面（字符串族码）⇒ ⇒
 *      客户端解出族码 ⇒ ⇒ store 留住它 ⇒ ⇒ 界面**按族**说人话。
 *
 * ## 用法
 *
 *   node scripts/check-speaker-facts.mjs              # 判
 *   node scripts/check-speaker-facts.mjs --self-test  # 判据自检（N/N）
 *
 * 退出码：**0 绿 / 1 红 / 2 判不了**（兄弟仓没 checkout ⇒ ≠ 没问题）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sibling } from './lib/sibling-repo.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const RULE_COUNT = 21;

function hits(src, needle) {
  if (!needle) return 0;
  return src.split(needle).length - 1;
}

/** 取「族⇒文案」那一族的键名清单 —— 词表是**嵌套** JSON ⇒ ⇒ 逐字搜不到
 *  `failure.kind.notConfigured` ⇒ ⇒ 得**解析**出来才算数。 */
function jsonKindKeys(src) {
  try {
    const j = JSON.parse(src);
    const kind = j && j.failure && j.failure.kind;
    return kind && typeof kind === 'object' ? Object.keys(kind) : [];
  } catch {
    return [];
  }
}

function readText(path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

/** 取一段窗口（按标记定位）——**不要整份裸搜**。 */
function blockAround(src, marker, after = 1200) {
  const i = src.indexOf(marker);
  if (i < 0) return '';
  return src.slice(i, Math.min(src.length, i + after));
}

// ── 词元：钉「那一格怎么写」的那部分 ──────────────────────────────────────
const COL_FIELD = 'Field::new("speaker", DataType::Utf8, true),';
const INSERT_PARAM = 'speaker: Option<&str>,';
const INSERT_COL = 'Arc::new(StringArray::from(vec![speaker])),';
const STORAGE_PASS = 'message.speaker.as_deref(),';
const EVOLVE_CALL = 'ensure_message_speaker_column(ds, message_uri, &storage_options).await?;';
const EVOLVE_API = 'NewColumnTransform::AllNulls(';
const EVOLVE_ERR = '"lance messages: adding the speaker column failed: {e}"';
const EVOLVE_CONFIRM = 'let confirmed = reopened.schema().field("speaker").is_some();';
const EVOLVE_HAS = 'let has_speaker = dataset.schema().field("speaker").is_some();';
const WIRE_CALL = 'let facts = turn_facts_wire_of(turn)?;';
const WIRE_FN = 'pub fn speaker_wire_of(speaker: Option<&SpeakerFacts>) -> Result<Option<String>, String> {';
const FACTS_FN = 'pub fn speaker_facts_of(raw: Option<&str>) -> Option<SpeakerFacts> {';
const MAYBE_CALL = 'ConversationTurn::maybe_spoken_by(TurnRole::Agent';
const MAYBE_FN = 'pub fn maybe_spoken_by(';
const HANDLER_PASS = 'req.speaker';
const HANDLER_FIELD = 'speaker: Option<String>,';
const TYPE_FIELD = 'pub speaker: Option<String>,';
const TYPE_SKIP = 'skip_serializing_if = "Option::is_none"';
// ⚠️ 2026-12-02：U+3948（视觉刀）把「事实信封」重构成
//    `turn_facts_wire_of` / `turn_facts_of` ⇒ ⇒ 旧锚点（`speaker_facts_of(...)`
//    直接读回）**已不存在** ⇒ ⇒ 红的是**尺子**不是代码 ⇒ ⇒ 尺子跟现行口径走。
const READ_BACK = 'let (speaker, artifact_ids) = turn_facts_of(m.speaker.as_deref());';
const COLUMN_READ = 'option_string_from_row(';
const READ_PASS = 'speaker: Option<String>,';
// S9：消息面的错误类型不许是 `String`（axum 把它渲染成 200 + 纯文本
// ⇒ ⇒ 「没写进去」长得像「写进去了」⇒ ⇒ 事实跟着静默丢）。
// ⚠️ 2026-12-01：**产品口径挪了家** —— 错误类型从 `(StatusCode, String)`
//    换成了 **`ApiError`**（带机器码的 JSON 体）⇒ ⇒ 尺子跟着口径走。
const HANDLER_ERR_SHAPE = 'Result<Json<Message>, ApiError>';
const STATUS_OF_FN = 'fn status_of(e: &hippocampus_core::Error) -> StatusCode {';
const STATUS_OF_404 = 'hippocampus_core::Error::NotFound(_) => StatusCode::NOT_FOUND,';
const ADD_MESSAGE_FN = 'pub async fn add_message(';
// S10：整个 handler 面零裸 `String` 错误类型（判**形状**，不判「有几处」）。
const BARE_SIG = /-> Result<.*, String> \{/g;
// 「一刀 500」的兜底（core 错误族 ⇒ ⇒ NotFound 也被糊成 500 ⇒ ⇒「没有」与「坏了」同形）。
// ⚠️ 判据按**形状**代理：core 族的那一刀就长这样 ⇒ ⇒ **不是** core 族的错误
//    （例：axum 的 header 构造错 ⇒ `InvalidHeaderValue`）请用**别的写法** ⇒ ⇒
//    那种 500 是对的，不该被这一条误伤。
const BLANKET_500 = '.map_err(|e| ApiError::from_core(&e, StatusCode::INTERNAL_SERVER_ERROR))?';
// S12：core 里 blob 的「没有」要保住（不许压成 Storage）。
const BLOB_FROM_FAITHFUL = 'BlobError::NotFound(detail) => crate::Error::NotFound(detail),';
const TUPLE_SIG = /-> Result<.*, \(StatusCode, String\)> \{/g;
const STATUS_OF_USE = 'status_of(&e)';
// S9：族表的**运行时**判据（闸只能钉形状 ⇒ ⇒ 「NotFound 真的映成 404」要靠它）。
const STATUS_OF_RUNTIME_TEST = 'fn every_error_family_maps_to_its_own_face';
const STATUS_OF_IMPORT = 'use crate::handlers::status_of;';
// S11：失败路径的判据（负控）—— 名字在位 ＋ 钉住状态码 ＋ 旧形状零处。
const OLD_200_TEST_NAME = 'graph_get_node_missing_returns_200_with_error_body';
// S13：机器码面（**定义侧**）—— core 的族表、server 的错误体、端脑的分派。
const ERROR_CODE_ENUM = 'pub enum ErrorCode {';
const ERROR_CODE_AS_STR = "pub fn as_str(&self) -> &'static str {";
const ERROR_CODE_FN = 'pub fn code(&self) -> ErrorCode {';
const API_ERROR_BODY = 'pub struct ErrorBody {';
const API_ERROR_CODE_FIELD = 'pub code: String,';
const API_ERROR_MESSAGE_FIELD = 'pub message: String,';
const API_ERROR_INTO_RESPONSE = 'impl IntoResponse for ApiError {';
const API_ERROR_FROM_CORE = 'pub fn from_core(e: &hippocampus_core::Error, status: StatusCode) -> Self {';
const API_ERROR_FROM_CORE_CODE = 'code: e.code().as_str().to_string(),';
const BRAIN_REMOTE_VARIANT = 'Remote {';
const BRAIN_REMOTE_CODE = 'code: String,';
const BRAIN_REMOTE_CODE_FN = 'fn remote_code(body: &str) -> Option<(String, String)> {';
const BRAIN_REMOTE_USE = 'TelencephalonError::Remote {';
// S13 里顺带钉住端脑的关系面契约（hippo_store.rs 归这一条 ⇒ ⇒ 不另开同文件规则）。
const BRAIN_RELATION_CONTRACT = '两端点是**实体 id**';
const BRAIN_RELATION_NOT_FOUND = '404 `entity_not_found`';
// S14：关系落盘面（映射契约 ＋ 存储层 ＋ 接线 ＋ 端脑取证注释）。
const ENTITY_NODE_PREFIX = 'pub const ENTITY_NODE_PREFIX: &str = "entity:";';
const ENTITY_NODE_ID_FN = 'pub fn entity_node_id(entity_id: &str) -> String {';
const RELATION_TO_EDGE_FN = 'pub fn relation_to_edge(relation: &Relation) -> GraphEdge {';
// ❸ 的第二格：节点 id 必须**由（租户 ＋ 实体 id）确定性派生** ⇒ ⇒ 重复写是覆盖。
const ENTITY_NODE_UUID_FN = 'pub fn entity_node_uuid(tenant_id: &str, entity_id: &str) -> Uuid {';
const ENTITY_NODE_UUID_USE = 'id: entity_node_uuid(&entity.tenant_id, &entity.entity_id),';
const ENTITY_NODE_UUID_TENANT = 'hasher.update(tenant_id.as_bytes());';
const OVERWRITE_JUDGE = 'the_same_entity_written_twice_leaves_one_row';
const STORAGE_GRAPH_DEFERRED = 'graph ops deferred';
const STORAGE_SET_GRAPH = 'pub fn set_graph_backend(&self, backend: Arc<dyn GraphBackend>) {';
const STORAGE_ADD_NODE_ENTITY = 'backend.add_node(&entity_to_node(entity)).await';
const STORAGE_GET_NODE_ENTITY = 'backend.get_node(tenant_id, &entity_node_id(entity_id)).await?';
const STORAGE_ADD_EDGE_RELATION = 'backend.add_edge(&relation_to_edge(relation)).await';
const SERVER_GRAPH_WIRING = 'lance.set_graph_backend(backend.clone());';
const BRAIN_SCOUT_CONTRACT = '不再是记忆行 uuid';
// ❸：core 的端点统一成**实体 id**（String，不是 uuid）。
const RELATION_SOURCE_ID = 'pub source_id: String,';
const RELATION_TARGET_ID = 'pub target_id: String,';
// ❷：handler 面的机器码（这一格归 S9／S10，不另开同文件规则）。
const HANDLER_ENTITY_NOT_FOUND = 'entity_not_found';
const HANDLER_EMPTY_ENTITY_ID = 'empty_entity_id';
const HANDLER_API_ERROR_TAIL = ', ApiError> {';
// ❸：判据不许退回「断言一个谎」那版。
const OLD_FAKE_SUCCESS_TEST = 'relation_add_does_not_fake_success';
const RELATION_ROUNDTRIP_TEST = 'relation_add_roundtrip';
// S15：端脑的 hippocampus 面（**端脑自己的规范形状** ＋ 机器码穿过去）。
// ⚠️ 两个码空间：端脑的码是**数字**（4000/4040/…），海马体的是**字符串**
//    （not_found／empty_entity_id…）⇒ ⇒ 两边**不能互相冒充** ⇒ ⇒ 端脑
//    按**族**映一张表（只此一份），精确的那枚放进 details.upstream_code。
const BRAIN_FROM_HIPPO_FN = 'pub fn from_hippocampus(e: &hippocampus_core::Error) -> (StatusCode, Json<Value>) {';
const BRAIN_FAMILY_NOT_FOUND = '"not_found" | "blob_not_found" =>';
const BRAIN_FAMILY_INVALID = '"invalid_input" =>';
const BRAIN_FAMILY_EXISTS = '"already_exists" =>';
const BRAIN_FAMILY_CONFIG = '"config_error" =>';
const BRAIN_UPSTREAM_CODE = '"upstream_code": upstream';
const BRAIN_FROM_HIPPO_USE = '.map_err(|e| ApiError::from_hippocampus(&e))?;';
const BRAIN_PLAIN_ERROR_BODY = 'serde_json::json!({"error": "';
const BRAIN_STORAGE_ERROR_TEXT = 'format!("storage error: {}"';
const BRAIN_GRAPH_ERROR_TEXT = 'format!("graph error: {}"';
const BRAIN_OLD_HINT_FIELD = '"_hint"';
const BRAIN_MACHINE_CODE_TEST = 'fn a_hippocampus_failure_keeps_its_machine_code()';
const BRAIN_STORAGE_CODE_TEST = 'fn a_hippocampus_storage_failure_is_an_internal_error()';
// S16：**客户端这一跳**（真正会分支的那一端）也不许把机器码压成文案。
const DESK_PARSE_FN = 'export function parseTelencephalonErrorCode(body: string): number | undefined {';
const DESK_CODE_ASSIGN = 'this.code = parseTelencephalonErrorCode(body);';
const DESK_TEST_PARSE = 'expect(parseTelencephalonErrorCode(NEW_SHAPE)).toBe(4040);';
const DESK_TEST_NO_FABRICATE = 'expect(code).not.toBe(0);';
const MOB_PARSE_FN = 'int? parseTelencephalonErrorCode(String body) {';
const MOB_CODE_FIELD = 'final int? code;';
const MOB_CODE_ASSIGN = ": code = parseTelencephalonErrorCode(body ?? '');";
const MOB_TEST_PARSE = 'expect(parseTelencephalonErrorCode(newShape), 4040);';
// S19：移动端**任务面**按族分因（这一面走的是**端脑面**，⇒ ⇒ **数字码**）。
//
// ⚠️ 这一刀的由来（2026-12-02）：任务看板走的是端脑方言
//    （`/api/telencephalon/tasks`）⇒ ⇒ 它的失败体是端脑自己的
//    `{"error":{"code":4040,…}}` ⇒ ⇒ **数字码** ⇒ ⇒ 与海马体面那一族
//    是**两个码空间** ⇒ ⇒ 但**归到的族是同一族** ⇒ ⇒ 界面文案**只有一套**。
const MOB_TELI_KIND_FN = 'FailureKind? telencephalonFailureKind(int? code) {';
const MOB_TELI_KIND_NO_CODE = 'if (code == null) return null;';
const MOB_TASK_CODE_FIELD = 'final int? errorCode;';
const MOB_TASK_CODE_PICK = 'errorCode: taskErrorCodeOf(e),';
const MOB_TASK_BANNER_LABEL = 'telencephalonFailureKind(tasksState.errorCode),';
const MOB_TASK_TEST_LABEL = "expect(find.textContaining('set up for this face')";
const MOB_TEST_NO_FABRICATE = 'expect(code, isNot(0));';
// ⚠️ **锚点必须带分隔符** —— 否则「`body: r.body` 是 `body: r.bodyText` 的
//    前缀」这种空操作变异会**蒙混过关**（自检红过一轮才发现）。
const MOB_STATUS_INLINE = 'status: r.statusCode);';
const MOB_STATUS_MULTI = 'status: r.statusCode,';
const MOB_BODY_INLINE = 'body: r.body);';
const MOB_BODY_MULTI = 'body: r.body,';
// S17：记忆中心这一跳（**海马体面**：字符串族码，不是端脑面的数字码）。
const HIPPO_PARSE_FN = 'export function parseHippocampusErrorCode(body: string): string | undefined {';
const HIPPO_KIND_FN = 'export function hippocampusFailureKind(code?: string | null): FailureKind | null {';
const HIPPO_ERROR_CLASS = 'export class HippocampusRequestError extends Error {';
const HIPPO_ERROR_ASSIGN = 'this.code = parseHippocampusErrorCode(body);';
const HIPPO_ERROR_THROW = 'throw new HippocampusRequestError(';
const HIPPO_STORE_CODE_FIELD = 'errorCode: string | null;';
const HIPPO_STORE_FAILURE = '...toFailure(e, ';
const HIPPO_STORE_CODE_PICK = 'errorCode: e.code ?? null };';
const MEM_PAGE_KIND_CALL = 'hippocampusFailureKind(errorCode)';
// ⚠️ 2026-12-03（第九刀）：**族⇒文案搬进共用层**（`src/lib/failureKind.ts`）
//    —— 以前这段 switch 在**界面层**（MemoryPage）⇒ ⇒ 任务面再写一遍就是
//    **两份实现** ⇒ ⇒ 漂了没人知道 ⇒ ⇒ 锚点跟着搬家（`memory.failure.*`
//    那六个旧键一并摘掉）。
const DESK_KIND_LABEL_FN = 'export function failureKindLabel(';
const MEM_PAGE_KIND_LABEL_CALL = 'failureKindLabel(t, failureKind)';
const MEM_PAGE_LABEL_NOT_CONFIGURED = "t('failure.kind.notConfigured')";
const MEM_PAGE_LABEL_NOT_FOUND = "t('failure.kind.notFound')";
const MEM_PAGE_LABEL_INVALID = "t('failure.kind.invalidInput')";
const MEM_PAGE_LABEL_CONFLICT = "t('failure.kind.conflict')";
const MEM_PAGE_LABEL_SERVER = "t('failure.kind.serverError')";
const MEM_PAGE_LABEL_UNKNOWN = "t('failure.kind.unknown')";
const HIPPO_TEST_PARSE = "expect(parseHippocampusErrorCode(body)).toBe('not_found');";
const HIPPO_TEST_KIND = "expect(hippocampusFailureKind('config_error')).toBe('notConfigured');";
const MEM_PAGE_TEST_LABEL = "expect(screen.getByText('failure.kind.notConfigured')).toBeInTheDocument()";
// S18：移动端记忆中心这一跳（**同一族**，但走的是**移动端**那条路）。
//
// ⚠️ 移动端的记忆中心走 `prefrontal_client` 打 `/hippocampus/api/*`
//    ⇒ ⇒ **海马体面** ⇒ ⇒ 失败体是**顶层**的 `{"code":"not_found",…}`
//    ⇒ ⇒ 与桌面端**同一族** ⇒ ⇒ 但**客户端是两份** ⇒ ⇒ 两端各解各的。
//
// ⚠️⚠️ **跨端那两张表的一致性不在本闸**（它要同时读两端 ⇒ ⇒ 会破
//    「每个文件一个主人」⇒ ⇒ 自检的「恰好红 1 条」就废了）
//    ⇒ ⇒ 独立成闸 ⟪check-error-code-parity.mjs⟫。
const MOB_HIPPO_PARSE_FN = 'String? parseHippocampusErrorCode(String body) {';
const MOB_HIPPO_KIND_FN = 'FailureKind? hippocampusFailureKind(String? code) {';
const MOB_HIPPO_ERROR_CODE = "late final String? code = parseHippocampusErrorCode(body ?? '');";
const MOB_HIPPO_ERROR_STATUS = 'status: response.statusCode,';
const MOB_STATE_CODE_FIELD = 'final String? errorCode;';
const MOB_STATE_CODE_PICK = 'errorCode: memoryErrorCodeOf(e),';
const MOB_LABEL_FN = 'String? memoryFailureLabel(AppLocalizations l10n, String? code) =>';
// ⚠️ **「没有码 ⇒ ⇒ 没有族」那道守卫已下沉**（2026-12-02 第七刀）——
//    以前它在**界面层**（每个面各写一遍）⇒ ⇒ 三份实现 ⇒ ⇒ 漂了没人知道
//    ⇒ ⇒ 现在在**码⇒族**那一层（只有一处）⇒ ⇒ 锚点跟着搬家。
const MOB_NO_CODE_GUARD = 'if (code == null || code.isEmpty) return null;';
// ⚠️ **族文案搬进通用层**（`lib/utils/failure_kind.dart`）—— 记忆／任务／
//    人格／会话**共用一份** ⇒ ⇒ 锚点也住在那儿。
const MOB_LABEL_NOT_CONFIGURED = 'l10n.failureKindNotConfigured;';
const MOB_LABEL_NOT_FOUND = 'l10n.failureKindNotFound;';
const MOB_LABEL_INVALID = 'l10n.failureKindInvalidInput;';
const MOB_LABEL_CONFLICT = 'l10n.failureKindConflict;';
const MOB_LABEL_SERVER = 'l10n.failureKindServerError;';
const MOB_LABEL_UNKNOWN = 'l10n.failureKindUnknown;';
const MOB_ARB_REASON = '"failureKindReason"';
const MOB_HIPPO_TEST_PARSE = "expect(parseHippocampusErrorCode(newShape), 'not_found');";
const MOB_TEST_WIDGET = "find.textContaining('set up for this face')";
// S20（2026-12-03 第八刀）：移动端**会话面**按族分因 ＋ **失败不许被吞**。
//
// ⚠️ 这一格的由来：会话列表走的是**端脑面**（`/shadow/v1/conversations`）
//    ⇒ ⇒ 失败体是端脑自己的 `{"error":{"code":4040,…}}` ⇒ ⇒ **数字码**
//    ⇒ ⇒ 与记忆面那一族的**字符串码**是两个码空间 ⇒ ⇒ 但**归到的族是同一族**
//    ⇒ ⇒ 界面文案**只有一套**（通用层）。
//
// ⚠️ **这一刀同时治三处「失败被吞」** —— 它们长得一样：
//    ❶ 人格历史（`getSoulHistory`）⇒ ⇒ 失败被吞成 `[]` ⇒ ⇒ 界面写「暂无历史」
//       ⇒ ⇒ **失败长得像成功**；
//    ❷ 当前人格（`getSoul`）⇒ ⇒ 失败被吞成 `null` ⇒ ⇒ 编辑框空白 ⇒ ⇒ 用户以为
//       人格被清空了 ⇒ ⇒ **失败长得像成功**；
//    ❸ 会话创建（`_createSession`）⇒ ⇒ 失败**只 debugPrint** ⇒ ⇒ 原因被吞 ⇒ ⇒
//       界面只能说一句**硬编码英文** ⇒ ⇒ 说不出因。
const MOB_CONV_STATE_CODE_FIELD = 'final int? errorCode;';
const MOB_CONV_CODE_PICK = 'errorCode: conversationErrorCodeOf(e),';
const MOB_CONV_LABEL_CALL = 'telencephalonFailureKind(convState.errorCode),';
const MOB_CONV_TEST_LABEL = "expect(find.textContaining('set up for this face')";
// ⚠️ **锚点带分隔符** ⇒ ⇒ 「`return [];` 是 `return [];` 的一部分」这种空操作变异
//    蒙混过关不了（第七刀踩过：锚点是替换串的前缀 ⇒ ⇒ 变异成空操作）。
// ⚠️ 2026-12-03（第九刀，路由归属）：**人格这一族搬到端脑** ⇒ ⇒ 这一跳
//    的锚点从 `prefrontal_client.dart` 搬到 `telencephalon_client.dart`
//    ⇒ ⇒ 锚点跟着搬家（读法仍是「失败往上抛」，不许被吞成空列表）。
const MOB_SOUL_HISTORY_FN = 'Future<List<SoulVersionResponse>> getSoulHistory(String agentId) async {';
const MOB_SOUL_NO_SWALLOW = "final versions = json['versions'];";
const MOB_SOUL_SCREEN_ERROR = 'String? _loadError;';
const MOB_SESSION_RETHROW = '      rethrow;';
const MOB_SESSION_CODE_PICK = 'errorCode: _sessionErrorCodeOf(e),';
const MOB_SESSION_TEST = "expect(notifier.state.errorCode, 'config_error');";
const MOB_SOUL_TEST = "expect(find.textContaining('Failed to load history'), findsOneWidget);";
// S21（2026-12-03 第九刀）：上一刀列的四个 P2 欠账项**一次收掉** ——
//   ❶ 人格面**路由归属**（端脑挂载 `/api/telencephalon/soul/*`）
//   ❷ 会话创建失败**走可打到的路径**（`chat_provider.createConversation`）
//   ❸ 桌面端**任务面按族说人话**（两枚码 ＋ 族⇒文案共用层一份）
//   ❹ 移动端异常**两枚码**（海马体字符串码 ＋ 端脑数字码）
const BRAIN_SOUL_ROUTE = '"/api/telencephalon/soul/{agentId}"';
const BRAIN_SOUL_HISTORY_ROUTE = '"/api/telencephalon/soul/{agentId}/history"';
const BRAIN_SOUL_MERGE = 'soul::router(state.clone())';
const BRAIN_SOUL_DOOR = '/api/telencephalon/soul/*';
const MOB_SOUL_ENDPOINT = "'/api/telencephalon/soul/${Uri.encodeComponent(agentId)}'";
const MOB_PREFRONTAL_SOUL_LEGACY = "'/api/soul/";
const MOB_SOUL_CLIENT_PROVIDER = 'telencephalonClientProvider';
const MOB_SOUL_KIND_CALL = 'telencephalonFailureKind(_loadErrorCode)';
const MOB_CHAT_STAGE = 'ChatTurnFailureStage.createConversation';
// ⚠️ 2026-12-03（第九刀返工）：**有码才归因** —— 把 stage 归因**无条件**套上
//    ⇒ ⇒ 连接形状的失败（没码）也被友好文案盖掉 ⇒ ⇒ 撞上「大脑在跑时 ⇒ ⇒
//    原文照报」那条孪生负控 ⇒ ⇒ 治法＝**没码 ⇒ ⇒ 原文照报** ⇒ ⇒ 三枚锚点
//    一起钉死（取码／交码／有码才归因）。
const MOB_CHAT_CODE_SOURCE = 'final int? failureCode = chatErrorCodeOf(e);';
const MOB_CHAT_CODE_PICK = 'errorCode: failureCode,';
const MOB_CHAT_HAS_CODE_GUARD = 'final bool canNameFamily = isCreateFailure && failureCode != null;';
const MOB_PREFRONTAL_NUMERIC = "late final int? numericCode = parseTelencephalonErrorCode(body ?? '');";
const DESK_KIND_LABEL_CALL = 'failureKindLabel(';
const DESK_TASK_HIPPO_CODE = 'hippocampusErrorCode: string | null;';
const DESK_TASK_ENDBRAIN_CODE = 'endbrainErrorCode: number | null;';
const DESK_KINDS = ['notConfigured', 'notFound', 'invalidInput', 'conflict', 'serverError', 'unknown'];
const MOB_PREFRONTAL_NUMERIC_TEST = 'expect(e.numericCode, 4040);';
const MOB_CHAT_CODE_TEST = 'expect(notifier.state.errorCode, 4040);';
const MOB_CHAT_FAMILY_TEST = 'expect(find.text(l.failureKindNotFound), findsOneWidget);';
const DESK_TASK_FAMILY_TEST = "expect(screen.getByText('failure.kind.notFound')).toBeInTheDocument();";
const MAP_SOUL_ROW = 'GET /api/telencephalon/soul/{param}';

const BRAIN_TESTS = [
  'speaker_facts_survive_a_file_persistence_round_trip',
  'an_old_file_without_speaker_keys_still_loads',
  'speaker_wire_mapping_is_honest_about_failures',
  'lance_save_turn_hands_the_speaker_facts_to_the_session_manager',
];
const STORAGE_TESTS = [
  'speaker_facts_round_trip_through_lance',
  'an_old_six_column_table_is_evolved_on_first_open',
  'reconnecting_after_the_evolution_is_a_noop',
];
const E2E_TESTS = [
  'speaker_facts_survive_the_http_to_lance_round_trip',
  'a_turn_without_a_speaker_reads_back_as_absent',
  'the_speaker_column_is_on_disk_for_a_fresh_connect',
  'a_write_to_a_missing_session_is_not_a_success',
];

export function readSources() {
  const hippo = sibling(REPO_ROOT, 'hippocampus');
  const tel = sibling(REPO_ROOT, 'telencephalon');
  const files = {
    hippoTypes: join(hippo, 'hippocampus-core', 'src', 'types.rs'),
    hippoManager: join(hippo, 'hippocampus-core', 'src', 'session', 'manager.rs'),
    hippoTemporal: join(hippo, 'hippocampus-storage', 'src', 'lance', 'temporal_dataset.rs'),
    hippoStorage: join(hippo, 'hippocampus-storage', 'src', 'lance', 'storage.rs'),
    hippoHandlers: join(hippo, 'hippocampus-server', 'src', 'handlers.rs'),
    hippoHandlersVisual: join(hippo, 'hippocampus-server', 'src', 'handlers_visual.rs'),
    hippoHandlersVoiceprint: join(hippo, 'hippocampus-server', 'src', 'handlers_voiceprint.rs'),
    hippoHandlersDocuments: join(hippo, 'hippocampus-server', 'src', 'handlers_documents.rs'),
    hippoHandlersOntology: join(hippo, 'hippocampus-server', 'src', 'handlers_ontology.rs'),
    hippoHandlersStorage: join(hippo, 'hippocampus-server', 'src', 'handlers_storage.rs'),
    hippoColumnTests: join(hippo, 'hippocampus-storage', 'tests', 'message_speaker_column.rs'),
    hippoE2e: join(hippo, 'hippocampus-server', 'tests', 'message_speaker_e2e.rs'),
    hippoWireTests: join(hippo, 'hippocampus-server', 'tests', 'handler_types.rs'),
    hippoGraphE2e: join(hippo, 'hippocampus-server', 'tests', 'graph_e2e.rs'),
    hippoCrudE2e: join(hippo, 'hippocampus-server', 'tests', 'crud_e2e.rs'),
    hippoBlob: join(hippo, 'hippocampus-core', 'src', 'blob', 'mod.rs'),
    hippoError: join(hippo, 'hippocampus-core', 'src', 'error.rs'),
    hippoEntity: join(hippo, 'hippocampus-core', 'src', 'graph', 'entity.rs'),
    hippoApiError: join(hippo, 'hippocampus-server', 'src', 'api_error.rs'),
    hippoServerLib: join(hippo, 'hippocampus-server', 'src', 'lib.rs'),
    brainError: join(tel, 'src', 'error.rs'),
    brainStore: join(tel, 'src', 'hippo_store.rs'),
    brainScout: join(tel, 'src', 'lobes', 'idea_scout.rs'),
    brainConversations: join(tel, 'src', 'api', 'shadow', 'conversations.rs'),
    brainShadow: join(tel, 'src', 'api', 'shadow.rs'),
    brainSessions: join(tel, 'src', 'api', 'sessions.rs'),
    brainApiError: join(tel, 'src', 'api', 'error.rs'),
    brainHippocampusPublic: join(tel, 'src', 'api', 'hippocampus_public.rs'),
    deskClient: join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'telencephalonClient.ts'),
    deskErrorCodeTest: join(
      REPO_ROOT, 'shadow-desktop', 'src', 'lib', '__tests__', 'telencephalonErrorCode.test.ts',
    ),
    mobClient: join(
      REPO_ROOT, 'shadow-mobile', 'lib', 'services', 'telencephalon', 'telencephalon_client.dart',
    ),
    mobErrorCodeTest: join(
      REPO_ROOT, 'shadow-mobile', 'test', 'unit', 'telencephalon_error_code_test.dart',
    ),
    hippoErrorCode: join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'hippocampusErrorCode.ts'),
    hippoErrorCodeTest: join(
      REPO_ROOT, 'shadow-desktop', 'src', 'lib', '__tests__', 'hippocampusErrorCode.test.ts',
    ),
    hippoClient: join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'hippocampusClient.ts'),
    memStore: join(REPO_ROOT, 'shadow-desktop', 'src', 'stores', 'memoryStore.ts'),
    memPage: join(REPO_ROOT, 'shadow-desktop', 'src', 'pages', 'MemoryPage.tsx'),
    memPageTest: join(
      REPO_ROOT, 'shadow-desktop', 'src', 'pages', '__tests__', 'MemoryPage.errorState.test.tsx',
    ),
    mobHippoErrorCode: join(
      REPO_ROOT, 'shadow-mobile', 'lib', 'services', 'hippocampus', 'hippocampus_error_code.dart',
    ),
    mobHippoErrorCodeTest: join(
      REPO_ROOT, 'shadow-mobile', 'test', 'unit', 'hippocampus_error_code_test.dart',
    ),
    mobPrefrontal: join(REPO_ROOT, 'shadow-mobile', 'lib', 'services', 'prefrontal_client.dart'),
    mobMemoryScreen: join(REPO_ROOT, 'shadow-mobile', 'lib', 'screens', 'memory_screen.dart'),
    mobMemRowsPanel: join(
      REPO_ROOT, 'shadow-mobile', 'lib', 'widgets', 'brain', 'memory_rows_panel.dart',
    ),
    mobMemFailureTest: join(
      REPO_ROOT, 'shadow-mobile', 'test', 'widget', 'memory_failure_kind_test.dart',
    ),
    mobFailureKind: join(REPO_ROOT, 'shadow-mobile', 'lib', 'utils', 'failure_kind.dart'),
    mobTaskBoard: join(REPO_ROOT, 'shadow-mobile', 'lib', 'screens', 'task_board_screen.dart'),
    mobTelencephalonClient: join(
      REPO_ROOT, 'shadow-mobile', 'lib', 'services', 'telencephalon', 'telencephalon_client.dart',
    ),
    mobTaskFailureTest: join(
      REPO_ROOT, 'shadow-mobile', 'test', 'widget', 'task_failure_kind_test.dart',
    ),
    mobConversationScreen: join(
      REPO_ROOT, 'shadow-mobile', 'lib', 'screens', 'conversation_screen.dart',
    ),
    mobConversationModeProvider: join(
      REPO_ROOT, 'shadow-mobile', 'lib', 'providers', 'conversation_mode_provider.dart',
    ),
    mobSoulScreen: join(
      REPO_ROOT, 'shadow-mobile', 'lib', 'screens', 'soul_screen.dart',
    ),
    mobConvFailureTest: join(
      REPO_ROOT, 'shadow-mobile', 'test', 'widget', 'conversation_failure_kind_test.dart',
    ),
    mobSoulFailureTest: join(
      REPO_ROOT, 'shadow-mobile', 'test', 'widget', 'soul_failure_truth_test.dart',
    ),
    mobSessionFailureTest: join(
      REPO_ROOT, 'shadow-mobile', 'test', 'unit', 'conversation_session_failure_test.dart',
    ),
    mobArbZh: join(REPO_ROOT, 'shadow-mobile', 'lib', 'l10n', 'app_zh.arb'),
    mobArbEn: join(REPO_ROOT, 'shadow-mobile', 'lib', 'l10n', 'app_en.arb'),
    mobL10nGen: join(
      REPO_ROOT, 'shadow-mobile', 'lib', 'generated', 'l10n', 'app_localizations.dart',
    ),
    // ── 第九刀（S21）：四个 P2 欠账项那几个文件 ──────────────────────────
    brainSoulApi: join(tel, 'src', 'api', 'soul.rs'),
    brainApiMod: join(tel, 'src', 'api', 'mod.rs'),
    brainDoorPolicy: join(tel, 'src', 'api', 'door_policy.txt'),
    deskFailureKind: join(REPO_ROOT, 'shadow-desktop', 'src', 'lib', 'failureKind.ts'),
    deskTaskStore: join(REPO_ROOT, 'shadow-desktop', 'src', 'stores', 'taskBoardDataStore.ts'),
    deskEndbrainTask: join(
      REPO_ROOT, 'shadow-desktop', 'src', 'components', 'task', 'EndbrainTaskSection.tsx',
    ),
    deskHippoTask: join(
      REPO_ROOT, 'shadow-desktop', 'src', 'components', 'task', 'HippocampusTaskSection.tsx',
    ),
    deskI18nZh: join(REPO_ROOT, 'shadow-desktop', 'src', 'i18n', 'zh-CN.json'),
    deskI18nEn: join(REPO_ROOT, 'shadow-desktop', 'src', 'i18n', 'en-US.json'),
    deskEndbrainTaskTest: join(
      REPO_ROOT, 'shadow-desktop', 'src', 'components', 'task', '__tests__', 'EndbrainTaskSection.test.tsx',
    ),
    mobChatProvider: join(REPO_ROOT, 'shadow-mobile', 'lib', 'providers', 'chat_provider.dart'),
    mobChatFailureTest: join(
      REPO_ROOT, 'shadow-mobile', 'test', 'unit', 'chat_session_create_failure_test.dart',
    ),
    mobChatErrorFamilyTest: join(
      REPO_ROOT, 'shadow-mobile', 'test', 'widget', 'chat_error_family_test.dart',
    ),
    mobPrefrontalCodeTest: join(
      REPO_ROOT, 'shadow-mobile', 'test', 'unit', 'prefrontal_error_code_test.dart',
    ),
    endpointMap: join(REPO_ROOT, 'scripts', 'client-endpoint-map.txt'),
  };
  const missing = [];
  for (const path of Object.values(files)) {
    if (!existsSync(path)) missing.push(path);
  }
  const sources = {};
  for (const [key, path] of Object.entries(files)) sources[key] = readText(path);
  return { sources, missing };
}

export function evaluate(s) {
  const findings = [];
  const fail = (rule, file, detail) => findings.push({ rule, file, detail });

  // ── S1 只有一处存储 ─────────────────────────────────────────────────────
  if (hits(s.hippoTemporal, COL_FIELD) !== 1) {
    fail('S1', 'hippocampus-storage/src/lance/temporal_dataset.rs',
      'messages schema 里的 speaker 列不在位（或不止一处）⇒ 事实没有存储处');
  }
  if (hits(s.hippoTemporal, INSERT_PARAM) !== 1 || hits(s.hippoTemporal, INSERT_COL) !== 1) {
    fail('S1', 'hippocampus-storage/src/lance/temporal_dataset.rs',
      'insert_message 没有把 speaker 写进批次：列存在但不写，等于没有这一格');
  }
  if (hits(s.hippoStorage, STORAGE_PASS) !== 1) {
    fail('S1', 'hippocampus-storage/src/lance/storage.rs',
      'add_message 没把 Message.speaker 递进存储层');
  }
  if (hits(s.brainConversations, READ_BACK) !== 1) {
    fail('S1', 'telencephalon/src/api/shadow/conversations.rs',
      '读面没把 wire 派生回 ConversationTurn.speaker ⇒ 重开看不到这一轮是谁说的');
  }
  if (hits(s.brainConversations, 'Field::new("speaker"') > 0) {
    fail('S1', 'telencephalon/src/api/shadow/conversations.rs',
      '端脑自建了一份 speaker 列 ⇒ 两处存储，读面会漂');
  }

  // ── S2 演进接在首次打开 ──────────────────────────────────────────────────
  if (hits(s.hippoTemporal, EVOLVE_CALL) !== 1) {
    fail('S2', 'hippocampus-storage/src/lance/temporal_dataset.rs',
      'open_or_create 没接演进 ⇒ 老库第一次打开整笔写失败');
  }
  if (hits(s.hippoTemporal, EVOLVE_API) !== 1) {
    fail('S2', 'hippocampus-storage/src/lance/temporal_dataset.rs',
      '补列没用 AllNulls：旧行必须一个字节不动');
  }

  // ── S3 演进失败说真话 ────────────────────────────────────────────────────
  if (hits(s.hippoTemporal, EVOLVE_ERR) !== 1) {
    fail('S3', 'hippocampus-storage/src/lance/temporal_dataset.rs',
      '补列失败被吞了 ⇒ 老库静默降级，失败长得像成功');
  }
  if (hits(s.hippoTemporal, EVOLVE_CONFIRM) !== 1) {
    fail('S3', 'hippocampus-storage/src/lance/temporal_dataset.rs',
      '没有「重开确认」那一格 ⇒ 并发首开撞乐观锁时会误报失败');
  }
  if (hits(s.hippoTemporal, EVOLVE_HAS) !== 1) {
    fail('S3', 'hippocampus-storage/src/lance/temporal_dataset.rs',
      '没有先确认列在不在 ⇒ 每次打开都试图补列');
  }

  // ── S4 写端不许吞事实 ────────────────────────────────────────────────────
  if (hits(s.brainConversations, WIRE_CALL) !== 1) {
    fail('S4', 'telencephalon/src/api/shadow/conversations.rs',
      'save_turn 写端没把事实递进 add_message（或吞成 None）⇒ 事实静默丢');
  }
  if (hits(s.brainConversations, WIRE_FN) !== 1) {
    fail('S4', 'telencephalon/src/api/shadow/conversations.rs',
      'speaker_wire_of 不是 Result ⇒ 序列化失败无处说真话');
  }

  // ── S5 两扇门都带事实 ────────────────────────────────────────────────────
  const doors = hits(s.brainShadow, MAYBE_CALL);
  if (doors !== 2) {
    fail('S5', 'telencephalon/src/api/shadow.rs',
      '带说话人事实的收口门有 ' + doors + ' 处（应为 2：非流式 + 流式终局）');
  }
  if (hits(s.brainConversations, MAYBE_FN) !== 1) {
    fail('S5', 'telencephalon/src/api/shadow/conversations.rs',
      'maybe_spoken_by 没有唯一入口 ⇒ 轮次构造口径会漂');
  }

  // ── S6 两端 wire 同形 ────────────────────────────────────────────────────
  if (hits(s.hippoHandlers, HANDLER_FIELD) < 1 || hits(s.hippoHandlers, HANDLER_PASS) < 1) {
    fail('S6', 'hippocampus-server/src/handlers.rs',
      '海马体 HTTP 面没有 speaker 格或没把它递给 SessionManager');
  }
  if (hits(s.hippoTypes, TYPE_FIELD) !== 1 || hits(s.hippoTypes, TYPE_SKIP) < 1) {
    fail('S6', 'hippocampus-core/src/types.rs',
      'Message.speaker 形状漂了（缺席必须不落 null 噪音）');
  }
  if (hits(s.brainSessions, READ_PASS) < 2) {
    fail('S6', 'telencephalon/src/api/sessions.rs',
      '端脑 sessions 面两端（请求/响应）没有同形的 speaker 格');
  }
  // ⚠️ ❸ 关系的端点统一成**实体 id**（业务键字符串）—— 不是记忆行的 uuid。
  //    （types.rs 归 S6 ⇒ ⇒ 这一格归在这一条，不另开同文件规则。）
  if (hits(s.hippoTypes, RELATION_SOURCE_ID) !== 1 || hits(s.hippoTypes, RELATION_TARGET_ID) !== 1) {
    fail('S6', 'hippocampus-core/src/types.rs',
      'Relation 的端点不是实体 id（String）⇒ ⇒ 关系连的是记忆行的 uuid ⇒ ⇒ 记忆一撤关系就悬空');
  }

  // ── S7 判据真跑 ──────────────────────────────────────────────────────────
  for (const name of STORAGE_TESTS) {
    if (!s.hippoColumnTests.includes(name)) {
      fail('S7', 'hippocampus-storage/tests/message_speaker_column.rs',
        '判据「' + name + '」不在位 ⇒ 这一格没有真跑的证据');
    }
  }
  for (const name of E2E_TESTS) {
    if (!s.hippoE2e.includes(name)) {
      fail('S7', 'hippocampus-server/tests/message_speaker_e2e.rs',
        '真链路判据「' + name + '」不在位 ⇒ HTTP 面到 Lance 没被量过');
    }
  }
  if (!s.hippoWireTests.includes('add_message_request_speaker_is_optional_and_rides_through')) {
    fail('S7', 'hippocampus-server/tests/handler_types.rs',
      'wire 形状判据不在位 ⇒ 老客户端不带 speaker 会不会炸没有证据');
  }
  for (const name of BRAIN_TESTS) {
    if (!s.brainConversations.includes(name)) {
      fail('S7', 'telencephalon/src/api/shadow/conversations.rs',
        '端脑判据「' + name + '」不在位');
    }
  }

  // ── S9 写失败不许长得像成功（消息面 ＋ handlers.rs 整个面） ───────────────
  // 以前消息面的错误类型是 `String` ⇒ ⇒ axum 渲染成 **200 + 纯文本**
  // ⇒ ⇒ 「这条没写进去」是**用 200 回来的** ⇒ ⇒ 事实（谁说的）跟着静默丢。
  // ⚠️ 这一格**合成一条红**：handlers.rs 的所有形状问题聚成**一条** ⇒ ⇒
  //    **同一个文件只由一条规则负责**（它归 S9，另外五个面归 S10）⇒ ⇒
  //    同一个缺陷不会被两条规则各判一次 ⇒ ⇒ 自检的「恰好 1 条红」才立得住。
  const s9 = [];
  if (hits(s.hippoHandlers, HANDLER_ERR_SHAPE) !== 1) {
    s9.push('消息面的错误类型不是 `ApiError`（带机器码的 JSON 体）');
  }
  if ((s.hippoHandlers.match(TUPLE_SIG) || []).length !== 0) {
    s9.push('handlers.rs 里还有 `(StatusCode, String)` 错误类型 ⇒ ⇒ 那不是机器码面');
  }
  if (hits(s.hippoHandlers, STATUS_OF_FN) !== 1 || hits(s.hippoHandlers, STATUS_OF_404) !== 1) {
    s9.push('错误类型没有按 core 的 NotFound 映到 404');
  }
  // ⚠️ 锚在**函数块**上，不按「全文有几处」判 ⇒ ⇒ 全文 33 处 status_of
  //    也会因为 add_message 这一处退回裸字符串而红。
  const addMessage = blockAround(s.hippoHandlers, ADD_MESSAGE_FN, 900);
  if (!addMessage.includes(STATUS_OF_USE)) {
    s9.push('add_message 没有把错误映成状态码（map_err 还在吐裸字符串）');
  }
  const bareInMain = (s.hippoHandlers.match(BARE_SIG) || []).length;
  if (bareInMain !== 0) {
    s9.push('handlers.rs 里还有 ' + bareInMain + ' 处裸 `String` 错误类型');
  }
  const blanketInMain = hits(s.hippoHandlers, BLANKET_500);
  if (blanketInMain !== 0) {
    s9.push('handlers.rs 里还有 ' + blanketInMain + ' 处「一刀 500」的兜底 ⇒ ⇒ core 错误族不许被糊成 500');
  }
  // ⚠️ ❸ 关系的端点不存在 ⇒ ⇒ 404（**不是**让存储层的 500 冒上来）。
  const addRelation = blockAround(s.hippoHandlers, 'pub async fn add_relation(', 1600);
  if (!addRelation.includes(HANDLER_ENTITY_NOT_FOUND)) {
    s9.push('add_relation 没有把「端点不存在」映成 404 `entity_not_found`');
  }
  if (!addRelation.includes(HANDLER_EMPTY_ENTITY_ID)) {
    s9.push('add_relation 没有把「空端点」映成 400 `empty_entity_id`');
  }
  if (!s.hippoHandlers.includes(STATUS_OF_RUNTIME_TEST)) {
    s9.push('族表没有运行时判据 ⇒ ⇒ 「NotFound 真的映成 404」只有形状、没有证据');
  }
  if (s9.length > 0) {
    fail('S9', 'hippocampus-server/src/handlers.rs',
      s9.join('；') + ' ⇒ ⇒ axum 会把 `String` 渲染成 200 + 纯文本 ⇒ ⇒ 写失败长得像写成功');
  }

  // ── S10 整个 handler 面零裸 String ─────────────────────────────────────
  // ⚠️ 同一个缺陷不许被两条规则各判一次 ⇒ ⇒ **每个文件只有一个主人**：
  //    handlers.rs 归 S9；下面这五个面归 S10。
  //    签名换成 tuple **还不够** ⇒ ⇒ 本刀动的两个面还得真的用 status_of
  //    （一刀 `INTERNAL_SERVER_ERROR` 糊过去的话，NotFound 会变成 500，
  //    而**编译照样过** ⇒ ⇒ 唯一的证据是形状）。
  const otherFaces = [
    ['hippocampus-server/src/handlers_visual.rs', s.hippoHandlersVisual, true],
    ['hippocampus-server/src/handlers_voiceprint.rs', s.hippoHandlersVoiceprint, true],
    ['hippocampus-server/src/handlers_documents.rs', s.hippoHandlersDocuments, false],
    ['hippocampus-server/src/handlers_ontology.rs', s.hippoHandlersOntology, false],
    ['hippocampus-server/src/handlers_storage.rs', s.hippoHandlersStorage, false],
  ];
  for (const [file, src, mustUseStatusOf] of otherFaces) {
    const problems = [];
    const bare = (src.match(BARE_SIG) || []).length;
    if (bare !== 0) {
      problems.push('还有 ' + bare + ' 处裸 `String` 错误类型');
    }
    const tuple = (src.match(TUPLE_SIG) || []).length;
    if (tuple !== 0) {
      problems.push('还有 ' + tuple + ' 处 `(StatusCode, String)` 错误类型 ⇒ ⇒ 那不是机器码面');
    }
    if (hits(src, HANDLER_API_ERROR_TAIL) < 1) {
      problems.push('没有用 `ApiError`（带机器码的 JSON 体）');
    }
    const blanket = hits(src, BLANKET_500);
    if (blanket !== 0) {
      problems.push('还有 ' + blanket + ' 处「一刀 500」的兜底 ⇒ ⇒ core 错误族不许被糊成 500');
    }
    if (mustUseStatusOf &&
        (hits(src, STATUS_OF_IMPORT) !== 1 || hits(src, STATUS_OF_USE) < 1)) {
      problems.push('没有真的用 status_of 映状态码（NotFound ⇒ 404）');
    }
    if (problems.length > 0) {
      fail('S10', file,
        problems.join('；') + ' ⇒ ⇒ axum 会把 `String` 渲染成 200 + 纯文本 ⇒ ⇒ 失败长得像成功');
    }
  }

  // ── S11 失败路径的判据不许退化 ─────────────────────────────────────────
  // ⚠️ 这一格的由来：**一条判据在断言一个谎**（2026-12-01）—— 关系那条判据
  //    传的是非 uuid ⇒ ⇒ 解析失败被渲染成 **200 ＋ 纯文本** ⇒ ⇒ 关系**根本没建**
  //    而判据一直是绿的 ⇒ ⇒ 失败与成功**同形** ⇒ ⇒ 判据看不见真相。
  // ⇒ ⇒ 所以：**负控判据要在位**（不许改名／删掉）＋ **必须钉状态码**
  //    （不许退回「200 ＋ 错误文本」那套）。
  // ⚠️ **每个文件只有一个主人**（S7 拥有消息面那几本，这里拥有图面／CRUD 两本）
  //    ⇒ ⇒ 同一个缺陷不会被两条规则各判一次 ⇒ ⇒ 「恰好 1 条红」立得住。
  const negFaces = [
    [
      'hippocampus-server/tests/graph_e2e.rs',
      s.hippoGraphE2e,
      ['graph_get_node_missing_returns_404', 'graph_endpoint_without_backend_returns_503'],
      ['StatusCode::NOT_FOUND', 'StatusCode::SERVICE_UNAVAILABLE'],
      ['node_not_found', 'graph_backend_not_configured'],
    ],
    [
      'hippocampus-server/tests/crud_e2e.rs',
      s.hippoCrudE2e,
      [RELATION_ROUNDTRIP_TEST, OVERWRITE_JUDGE],
      ['StatusCode::BAD_REQUEST', 'StatusCode::NOT_FOUND', 'StatusCode::OK'],
      ['entity_not_found', 'empty_entity_id'],
    ],
  ];
  for (const [file, src, names, codes, machineCodes] of negFaces) {
    const problems = [];
    for (const n of names) {
      if (!src.includes(n)) problems.push('负控判据「' + n + '」不在位（被改名／删掉了）');
    }
    for (const c of codes) {
      if (!src.includes(c)) problems.push('没有钉住状态码 ' + c);
    }
    // ⚠️ 2026-12-01：失败现在是**机器可读**的 ⇒ ⇒ 判据要钉**码**，
    //    不许只钉文案（文案不是契约）。
    for (const m of machineCodes) {
      if (!src.includes(m)) problems.push('没有钉住机器码 ' + m);
    }
    if (hits(src, OLD_200_TEST_NAME) > 0) {
      problems.push('退回「200 ＋ 错误文本」那套判据了');
    }
    // ⚠️ 那一版判据断言的是一个**谎**（关系写不进去，却钉「500 ＋ deferred」）
    //    ⇒ ⇒ 关系真的落盘之后 ⇒ ⇒ 那一版必须**不在位**。
    if (hits(src, OLD_FAKE_SUCCESS_TEST) > 0) {
      problems.push('退回「断言一个谎」那版判据了（关系写不进去，却钉 500 ＋ deferred）');
    }
    if (problems.length > 0) {
      fail('S11', file,
        problems.join('；') + ' ⇒ ⇒ 失败路径的判据必须钉状态码与机器码，不许让「没建成」长得像「建成了」');
    }
  }

  // ── S12 「没有」不许被压成「坏了」（core 侧） ────────────────────────────
  // ⚠️ 这一格的由来：core 的 `From<BlobError>` 以前把 `NotFound` 一律压成
  //    `Storage` ⇒ ⇒ 「blob 没有」在 server 面**永远**只能映成 500
  //    ⇒ ⇒ 「没有」与「服务器坏了」**长得一样**（2026-12-01）。
  // ⚠️ **每个文件只有一个主人**（这本是 core 的 blob 模块，别处不碰它）。
  if (!s.hippoBlob.includes(BLOB_FROM_FAITHFUL)) {
    fail('S12', 'hippocampus-core/src/blob/mod.rs',
      'blob 的「没有」被压成 Storage 了 ⇒ ⇒ 「blob 没有」在 server 面只能映成 500 ⇒ ⇒ 「没有」与「坏了」同形');
  }

  // ── S13 失败必须带机器码（core ＋ server ＋ 端脑） ────────────────────────
  // ⚠️ 这一格的由来（2026-12-01）：以前失败是**纯文本** ⇒ ⇒ 调用方要看
  //    「**具体**为什么失败」只能去**读文案** ⇒ ⇒ 文案一改 ⇒ ⇒ 调用方的
  //    判断就断了 ⇒ ⇒ 「同一个失败，两处写了不同的码」这件事**没有机器能发现**。
  // ⇒ ⇒ 现在每一个失败都带两样东西：code（**契约**）＋ message（给人看）。
  // ⚠️ **每个文件只有一个主人**（core 的错误模块、server 的错误体模块、
  //    端脑的错误模块与 store —— 别处不碰它们）。
  const s13 = [];
  if (hits(s.hippoError, ERROR_CODE_ENUM) !== 1 ||
      hits(s.hippoError, ERROR_CODE_AS_STR) !== 1 ||
      hits(s.hippoError, ERROR_CODE_FN) !== 1) {
    s13.push('core 的错误族没有稳定机器码（ErrorCode ＋ code() ＋ as_str()）');
  }
  if (hits(s.hippoApiError, API_ERROR_BODY) !== 1 ||
      hits(s.hippoApiError, API_ERROR_CODE_FIELD) < 1 ||
      hits(s.hippoApiError, API_ERROR_MESSAGE_FIELD) < 1 ||
      hits(s.hippoApiError, API_ERROR_INTO_RESPONSE) !== 1) {
    s13.push('server 的错误体不是带 code／message 的 JSON');
  }
  if (hits(s.hippoApiError, API_ERROR_FROM_CORE) !== 1 ||
      hits(s.hippoApiError, API_ERROR_FROM_CORE_CODE) !== 1) {
    s13.push('server 的错误体没有用 core 的机器码（两处各写一遍 ⇒ ⇒ 会漂）');
  }
  if (hits(s.brainError, BRAIN_REMOTE_VARIANT) !== 1 ||
      hits(s.brainError, BRAIN_REMOTE_CODE) !== 1) {
    s13.push('端脑没有带机器码的错误变体（Remote）');
  }
  if (hits(s.brainStore, BRAIN_REMOTE_CODE_FN) !== 1 ||
      hits(s.brainStore, BRAIN_REMOTE_USE) !== 1) {
    s13.push('端脑没有按 code 分派远端失败（check_status 不认机器码）');
  }
  // ⚠️ 端脑的关系面契约（hippo_store.rs 归这一条 ⇒ ⇒ 不另开同文件规则）。
  if (!s.brainStore.includes(BRAIN_RELATION_CONTRACT) ||
      !s.brainStore.includes(BRAIN_RELATION_NOT_FOUND)) {
    s13.push('端脑的关系面契约还没订正成「实体 id ＋ 404 entity_not_found」');
  }
  if (s13.length > 0) {
    fail('S13', 'hippocampus-core/src/error.rs ｜ hippocampus-server/src/api_error.rs ｜ telencephalon/src/error.rs ｜ telencephalon/src/hippo_store.rs',
      s13.join('；') + ' ⇒ ⇒ 调用方只能读文案 ⇒ ⇒ 文案一改判断就断');
  }

  // ── S14 关系这一族真的落盘（复用图数据集，端点统一成实体 id） ──────────
  // ⚠️ 这一格的由来（2026-12-01）：关系写入以前是**四个 deferred 桩**
  //    ⇒ ⇒ 关系这一族**今天写不进去** ⇒ ⇒ 而失败与成功同形。
  // ⇒ ⇒ 用户已裁定：复用**现有**图数据集（nodes／edges），端点统一成**实体 id**
  //    （不另建第二份存储）⇒ ⇒ 写入真的落盘，且写面与读面是**同一份数据集**。
  const s14 = [];
  if (hits(s.hippoEntity, ENTITY_NODE_PREFIX) !== 1 ||
      hits(s.hippoEntity, ENTITY_NODE_ID_FN) !== 1 ||
      hits(s.hippoEntity, RELATION_TO_EDGE_FN) !== 1) {
    s14.push('实体 ⇄ 图节点的映射契约不在位（entity: 前缀 ＋ 端点映射）');
  }
  // ⚠️ **重复写必须是覆盖，不是堆行** ⇒ ⇒ 节点 id 得由（租户 ＋ 实体 id）
  //    **确定性派生** ⇒ ⇒ 而**租户必须进派生**（Lance 的删除不带租户条件
  //    ⇒ ⇒ 不带租户 ⇒ ⇒ 两个租户撞成一行 ⇒ ⇒ 跨租户数据丢失）。
  if (hits(s.hippoEntity, ENTITY_NODE_UUID_FN) !== 1 ||
      hits(s.hippoEntity, ENTITY_NODE_UUID_USE) !== 1) {
    s14.push('节点 id 没有由（租户 ＋ 实体 id）确定性派生 ⇒ ⇒ 同一个实体重复写会堆行');
  }
  if (hits(s.hippoEntity, ENTITY_NODE_UUID_TENANT) !== 1) {
    s14.push('派生里没有租户 ⇒ ⇒ 两个租户用同一个实体 id 会撞成一行 ⇒ ⇒ 跨租户数据丢失');
  }
  if (hits(s.hippoStorage, STORAGE_GRAPH_DEFERRED) !== 0) {
    s14.push('实体／关系写入又变回 deferred 桩 ⇒ ⇒ 关系这一族写不进去');
  }
  if (hits(s.hippoStorage, STORAGE_SET_GRAPH) !== 1 ||
      hits(s.hippoStorage, STORAGE_ADD_NODE_ENTITY) !== 1 ||
      hits(s.hippoStorage, STORAGE_GET_NODE_ENTITY) !== 1 ||
      hits(s.hippoStorage, STORAGE_ADD_EDGE_RELATION) !== 1) {
    s14.push('实体／关系没有真的落在图数据集上（nodes／edges）');
  }
  if (hits(s.hippoServerLib, SERVER_GRAPH_WIRING) !== 1) {
    s14.push('server 没把**同一个**图后端实例挂进存储层 ⇒ ⇒ 写面与读面不是一份数据集');
  }
  if (!s.brainScout.includes(BRAIN_SCOUT_CONTRACT)) {
    s14.push('端脑扫描器的取证注释还没订正（还在说端点是记忆行 uuid）');
  }
  if (s14.length > 0) {
    fail('S14', 'hippocampus-core/src/graph/entity.rs ｜ hippocampus-storage/src/lance/storage.rs ｜ hippocampus-server/src/lib.rs ｜ telencephalon/src/lobes/idea_scout.rs',
      s14.join('；') + ' ⇒ ⇒ 关系这一族写不进去 ⇒ ⇒ 「写失败」长得像「写成功」');
  }

  // ── S15 端脑这一跳不许把机器码压成文案 ──────────────────────────────────
  // ⚠️ 这一格的由来（2026-12-02）：海马体那面已经有机器码了 ⇒ ⇒ 但端脑这一跳
  //    把失败压成了 `format!("storage error: {}", e)` ⇒ ⇒ 机器码在**同一层**就
  //    退化成文案 ⇒ ⇒ 真正会分支的那一端（桌面／移动端）拿不到码。
  // ⇒ ⇒ 端脑这一面改用端脑自己的 `ApiError`（规范形状）⇒ ⇒ 并把海马体那枚
  //    **精确**码放进 `details.upstream_code` ⇒ ⇒ 粗判看 code、细判看 upstream_code。
  // ⚠️ **每个文件只有一个主人**（这两个文件在本闸别处无主人 ⇒ ⇒ 不与别的规则撞）。
  const s15 = [];
  if (hits(s.brainApiError, BRAIN_FROM_HIPPO_FN) !== 1) {
    s15.push('端脑没有把海马体的失败映成自己的规范错误体（from_hippocampus 不在位）');
  }
  if (hits(s.brainApiError, BRAIN_FAMILY_NOT_FOUND) !== 1 ||
      hits(s.brainApiError, BRAIN_FAMILY_INVALID) !== 1 ||
      hits(s.brainApiError, BRAIN_FAMILY_EXISTS) !== 1 ||
      hits(s.brainApiError, BRAIN_FAMILY_CONFIG) !== 1) {
    s15.push('族映射表不完整 ⇒ ⇒ 「没有」「坏了」「重复了」在端脑面会同形');
  }
  if (hits(s.brainApiError, BRAIN_UPSTREAM_CODE) !== 1) {
    s15.push('精确的上游机器码没放进 details.upstream_code ⇒ ⇒ 细判只能去读文案');
  }
  if (!s.brainApiError.includes(BRAIN_MACHINE_CODE_TEST) ||
      !s.brainApiError.includes(BRAIN_STORAGE_CODE_TEST)) {
    s15.push('端脑这一族没有判据 ⇒ ⇒ 「码真的穿过去了」只有形状、没有证据');
  }
  if (hits(s.brainHippocampusPublic, BRAIN_FROM_HIPPO_USE) < 3) {
    s15.push('hippocampus 面用 from_hippocampus 的地方不到 3 处（记忆行／节点／节点列表）');
  }
  if (hits(s.brainHippocampusPublic, BRAIN_PLAIN_ERROR_BODY) !== 0) {
    s15.push('hippocampus 面还有纯文本错误体 ⇒ ⇒ 端脑这一族的形状不统一');
  }
  if (hits(s.brainHippocampusPublic, BRAIN_STORAGE_ERROR_TEXT) !== 0 ||
      hits(s.brainHippocampusPublic, BRAIN_GRAPH_ERROR_TEXT) !== 0) {
    s15.push('hippocampus 面还在把上游失败 format! 成文案 ⇒ ⇒ 机器码在这一跳丢了');
  }
  if (hits(s.brainHippocampusPublic, BRAIN_OLD_HINT_FIELD) !== 0) {
    s15.push('hippocampus 面还在用旧的手写 hint 字段（_hint）⇒ ⇒ 不是端脑的规范形状');
  }
  if (s15.length > 0) {
    fail('S15', 'telencephalon/src/api/error.rs ｜ telencephalon/src/api/hippocampus_public.rs',
      s15.join('；') + ' ⇒ ⇒ 机器码在端脑这一跳被压成文案 ⇒ ⇒ 调用方只能读文案');
  }
  // ── S16 客户端这一跳也不许把机器码压成文案 ──────────────────────────────
  // ⚠️ 这一格的由来（2026-12-02）：端脑那一族已经带机器码了 ⇒ ⇒ 但**两端
  //    客户端**失败时只抛**原始 body 文本** ⇒ ⇒ 调用方要判断「具体为什么」
  //    只能去**读文案** ⇒ ⇒ 码到不了**真正会分支的那一端**（桌面／移动端）
  //    ⇒ ⇒ 这一刀让两端把码解出来挂在错误对象上。
  // ⚠️ **码不许被编出来** ⇒ ⇒ 解不出就是解不出（`undefined`／`null`）⇒ ⇒
  //    「没有机器码」与「机器码是 0」是**两件事**。
  // ⚠️ **每个文件只有一个主人**（这两个客户端文件在本闸别处无主人）。
  const s16 = [];
  if (hits(s.deskClient, DESK_PARSE_FN) !== 1) {
    s16.push('桌面端没有把端脑的机器码解出来（parseTelencephalonErrorCode 不在位）');
  }
  if (hits(s.deskClient, DESK_CODE_ASSIGN) !== 1) {
    s16.push('桌面端的错误对象没有从错误体派生那枚码 ⇒ ⇒ 调用方拿不到码');
  }
  if (!s.deskErrorCodeTest.includes(DESK_TEST_PARSE) ||
      !s.deskErrorCodeTest.includes(DESK_TEST_NO_FABRICATE)) {
    s16.push('桌面端这一族没有判据（解析对了／解不出时不编码）');
  }
  if (hits(s.mobClient, MOB_PARSE_FN) !== 1 ||
      hits(s.mobClient, MOB_CODE_FIELD) !== 1) {
    s16.push('移动端没有把端脑的机器码解出来（解析函数／码字段不在位）');
  }
  if (hits(s.mobClient, MOB_CODE_ASSIGN) !== 1) {
    s16.push('移动端的错误对象没有从错误体派生那枚码');
  }
  const mobBody =
    hits(s.mobClient, MOB_BODY_INLINE) + hits(s.mobClient, MOB_BODY_MULTI);
  if (mobBody < 14) {
    s16.push('移动端的 HTTP 失败点只剩 ' + mobBody + ' 处把错误体交给异常（应 ≥14）⇒ ⇒ 码解不出来');
  }
  const mobStatus =
    hits(s.mobClient, MOB_STATUS_INLINE) + hits(s.mobClient, MOB_STATUS_MULTI);
  if (mobStatus < 16) {
    s16.push('移动端的 HTTP 失败点只剩 ' + mobStatus + ' 处带上状态码（应 ≥16）');
  }
  if (!s.mobErrorCodeTest.includes(MOB_TEST_PARSE) ||
      !s.mobErrorCodeTest.includes(MOB_TEST_NO_FABRICATE)) {
    s16.push('移动端这一族没有判据（解析对了／解不出时不编码）');
  }
  if (s16.length > 0) {
    fail('S16', 'shadow-desktop/src/lib/telencephalonClient.ts ｜ shadow-mobile/lib/services/telencephalon/telencephalon_client.dart',
      s16.join('；') + ' ⇒ ⇒ 机器码到不了真正会分支的那一端 ⇒ ⇒ 客户端只能读文案');
  }
  // ── S17 记忆中心这一跳：失败要按族分因 ──────────────────────────────────
  // ⚠️ 这一格的由来（2026-12-02）：桌面端的记忆中心走的是**海马体面**
  //    （`{端脑}/hippocampus/api/*`）⇒ ⇒ 它的失败体是**顶层**的
  //    `{"code":"<字符串族码>"}` ⇒ ⇒ 与端脑面的 `{"error":{"code":<数字>}}`
  //    是**两套码空间** ⇒ ⇒ 客户端得能解**这一套**。
  // ⇒ ⇒ 而码解出来还不够 ⇒ ⇒ store 必须**留住**它 ⇒ ⇒ 界面才能**按族**说人话
  //    （今天「存储面没起」「这一格没有」「请求不成立」「重了」「坏了」
  //    在界面上是**同一句话**）。
  // ⚠️ **每个文件只有一个主人**（这几个文件在本闸别处无主人）。
  const s17 = [];
  if (hits(s.hippoErrorCode, HIPPO_PARSE_FN) !== 1) {
    s17.push('桌面端没有解海马体那族的机器码（parseHippocampusErrorCode 不在位）');
  }
  if (hits(s.hippoErrorCode, HIPPO_KIND_FN) !== 1) {
    s17.push('没有把族码归类给界面（hippocampusFailureKind 不在位）');
  }
  for (const kind of ['notConfigured', 'notFound', 'invalidInput', 'conflict', 'serverError', 'unknown']) {
    if (!s.hippoErrorCode.includes("'" + kind + "'")) {
      s17.push('族「' + kind + '」不在位 ⇒ ⇒ 「没起／没有／不成立／重了／坏了」分不开');
    }
  }
  if (hits(s.hippoClient, HIPPO_ERROR_CLASS) !== 1 ||
      hits(s.hippoClient, HIPPO_ERROR_ASSIGN) !== 1) {
    s17.push('海马体客户端的错误对象没有带机器码');
  }
  if (hits(s.hippoClient, HIPPO_ERROR_THROW) !== 1) {
    s17.push('海马体客户端失败时抛的不是那个带码的错误');
  }
  if (hits(s.memStore, HIPPO_STORE_CODE_FIELD) !== 1) {
    s17.push('记忆 store 没有留住机器码（errorCode 不在位）');
  }
  if (hits(s.memStore, HIPPO_STORE_FAILURE) < 5) {
    s17.push('记忆 store 的失败点没有把码一起交出去');
  }
  if (hits(s.memStore, HIPPO_STORE_CODE_PICK) !== 1) {
    s17.push('记忆 store 没有从错误对象上取码');
  }
  if (hits(s.memPage, MEM_PAGE_KIND_CALL) !== 1) {
    s17.push('记忆页面没有按族分因');
  }
  if (hits(s.deskFailureKind, DESK_KIND_LABEL_FN) !== 1) {
    s17.push('桌面端没有「族⇒文案」那一份共用实现（failureKindLabel 不在位）⇒ ⇒ 每个面各写一份 ⇒ ⇒ 漂了没人知道');
  }
  if (hits(s.memPage, MEM_PAGE_KIND_LABEL_CALL) !== 1) {
    s17.push('记忆页面没有走共用层（failureKindLabel 不在位）⇒ ⇒ 界面层又写了一份 switch');
  }
  const memLabels = [
    ['notConfigured', MEM_PAGE_LABEL_NOT_CONFIGURED],
    ['notFound', MEM_PAGE_LABEL_NOT_FOUND],
    ['invalidInput', MEM_PAGE_LABEL_INVALID],
    ['conflict', MEM_PAGE_LABEL_CONFLICT],
    ['serverError', MEM_PAGE_LABEL_SERVER],
    ['unknown', MEM_PAGE_LABEL_UNKNOWN],
  ];
  for (const [name, tok] of memLabels) {
    if (hits(s.deskFailureKind, tok) !== 1) {
      s17.push('「' + name + '」那一格文案不在共用层 ⇒ ⇒ 「没起／没有／不成立／重了／坏了」分不开');
    }
  }
  if (!s.hippoErrorCodeTest.includes(HIPPO_TEST_PARSE) ||
      !s.hippoErrorCodeTest.includes(HIPPO_TEST_KIND)) {
    s17.push('海马体那族码没有判据');
  }
  if (!s.memPageTest.includes(MEM_PAGE_TEST_LABEL)) {
    s17.push('记忆页面没有「按码分因」的判据');
  }
  if (s17.length > 0) {
    fail('S17', 'shadow-desktop/src/lib/hippocampusErrorCode.ts ｜ shadow-desktop/src/lib/hippocampusClient.ts ｜ shadow-desktop/src/stores/memoryStore.ts ｜ shadow-desktop/src/pages/MemoryPage.tsx ｜ shadow-desktop/src/lib/failureKind.ts',
      s17.join('；') + ' ⇒ ⇒ 界面只能说同一句话 ⇒ ⇒ 「没起」与「没有」分不开');
  }
  // ── S18 移动端记忆中心这一跳：失败也要按族分因 ───────────────────────────
  // ⚠️ 这一格的由来（2026-12-02）：桌面端那一刀做完，**移动端**这一跳
  //    仍然是「所有失败同一句话」⇒ ⇒ 手机上「没配后端」「没有这一条」
  //    「请求不成立」「服务坏了」分不开。
  // ⇒ ⇒ 移动端的记忆中心打的是 `/hippocampus/api/*`（**海马体面**）
  //    ⇒ ⇒ 同一族、但**客户端是两份** ⇒ ⇒ 两端各解各的、界面各说各的。
  // ⚠️ **每个文件只有一个主人**（这几个文件在本闸别处无主人；跨端那两张
  //    表的一致性由**另一道闸** ⟪check-error-code-parity.mjs⟫ 守）。
  const s18 = [];
  if (hits(s.mobHippoErrorCode, MOB_HIPPO_PARSE_FN) !== 1) {
    s18.push('移动端没有解海马体那族的机器码（parseHippocampusErrorCode 不在位）');
  }
  if (hits(s.mobHippoErrorCode, MOB_HIPPO_KIND_FN) !== 1) {
    s18.push('移动端没有把族码归类给界面（hippocampusFailureKind 不在位）');
  }
  for (const kind of ['notConfigured', 'notFound', 'invalidInput', 'conflict', 'serverError', 'unknown']) {
    if (!s.mobHippoErrorCode.includes(kind)) {
      s18.push('移动端族「' + kind + '」不在位 ⇒ ⇒ 「没起／没有／不成立／重了／坏了」分不开');
    }
  }
  if (hits(s.mobPrefrontal, MOB_HIPPO_ERROR_CODE) !== 1) {
    s18.push('移动端客户端的错误对象没有带机器码（码没由 body 派生）');
  }
  if (hits(s.mobPrefrontal, MOB_HIPPO_ERROR_STATUS) < 1) {
    s18.push('移动端客户端失败时没有把状态码与错误体交出去');
  }
  if (hits(s.mobMemoryScreen, MOB_STATE_CODE_FIELD) !== 1) {
    s18.push('移动端记忆状态没有留住机器码（errorCode 不在位）');
  }
  if (hits(s.mobMemoryScreen, MOB_STATE_CODE_PICK) < 3) {
    s18.push('移动端记忆状态的失败点没有把码一起交出去');
  }
  if (hits(s.mobMemoryScreen, MOB_LABEL_FN) !== 1) {
    s18.push('移动端界面没有按族分因（memoryFailureLabel 不在位）');
  }
  if (hits(s.mobHippoErrorCode, MOB_NO_CODE_GUARD) !== 1) {
    s18.push('移动端没有「没有码 ⇒ ⇒ 没有族」那道守卫 ⇒ ⇒ 「没有机器码」与「不认识那一族」被混成一件');
  }
  const mobLabels = [
    ['notConfigured', MOB_LABEL_NOT_CONFIGURED],
    ['notFound', MOB_LABEL_NOT_FOUND],
    ['invalidInput', MOB_LABEL_INVALID],
    ['conflict', MOB_LABEL_CONFLICT],
    ['serverError', MOB_LABEL_SERVER],
    ['unknown', MOB_LABEL_UNKNOWN],
  ];
  for (const [name, tok] of mobLabels) {
    if (hits(s.mobFailureKind, tok) !== 1) {
      s18.push('移动端族文案层少了「' + name + '」那一格');
    }
  }
  for (const [arbName, arb] of [['zh', s.mobArbZh], ['en', s.mobArbEn]]) {
    for (const [, tok] of mobLabels) {
      // ⚠️ 锚点带分隔符（防「前缀空操作」变异）⇒ ⇒ 取键名时**要去掉**它
      const key = tok.replace('l10n.', '').replace(/;$/, '');
      if (!arb.includes('"' + key + '"')) {
        s18.push('移动端词表（' + arbName + '）少了「' + key + '」这一格');
      }
    }
    if (!arb.includes(MOB_ARB_REASON)) {
      s18.push('移动端词表（' + arbName + '）少了「原因：」那一行');
    }
  }
  for (const [, tok] of mobLabels) {
    // ⚠️ 同上：锚点带分隔符 ⇒ ⇒ 取键名时去掉它
    const key = tok.replace('l10n.', '').replace(/;$/, '');
    if (!s.mobL10nGen.includes('String get ' + key + ';')) {
      s18.push('移动端 l10n 生成物没有「' + key + '」⇒ ⇒ 界面在真机上显示的是裸 key');
    }
  }
  if (!s.mobHippoErrorCodeTest.includes(MOB_HIPPO_TEST_PARSE) ||
      !s.mobMemFailureTest.includes(MOB_TEST_WIDGET)) {
    s18.push('移动端这一族没有判据（族码那一层／界面那一层）');
  }
  if (s18.length > 0) {
    fail('S18', 'shadow-mobile/lib/services/hippocampus/hippocampus_error_code.dart ｜ shadow-mobile/lib/services/prefrontal_client.dart ｜ shadow-mobile/lib/screens/memory_screen.dart ｜ shadow-mobile/lib/widgets/brain/memory_rows_panel.dart',
      s18.join('；') + ' ⇒ ⇒ 手机上的失败仍是同一句话 ⇒ ⇒ 两端对不齐');
  }
  // ── S19 移动端任务面：这一面走**端脑面** ⇒ ⇒ **数字码** ⇒ ⇒ 也要按族 ─────
  // ⚠️ 任务看板打的是 `/api/telencephalon/tasks`（端脑方言）⇒ ⇒ 失败体是
  //    端脑自己的 `{"error":{"code":4040,…}}` ⇒ ⇒ **数字码**
  //    ⇒ ⇒ 与海马体面那一族**是两个码空间**
  //    ⇒ ⇒ 但**归到的族是同一族** ⇒ ⇒ 界面文案**只有一套**（通用层）。
  // ⚠️ **每个文件只有一个主人**（这几个文件在本闸别处无主人）。
  const s19 = [];
  if (hits(s.mobTelencephalonClient, MOB_TELI_KIND_FN) !== 1) {
    s19.push('移动端没有把端脑那枚数字码归类（telencephalonFailureKind 不在位）');
  }
  if (hits(s.mobTelencephalonClient, MOB_TELI_KIND_NO_CODE) !== 1) {
    s19.push('移动端没有「没有码 ⇒ ⇒ 没有族」那道守卫（数字码那一族）');
  }
  if (hits(s.mobTaskBoard, MOB_TASK_CODE_FIELD) !== 1) {
    s19.push('任务面没有留住机器码（errorCode 不在位）');
  }
  if (hits(s.mobTaskBoard, MOB_TASK_CODE_PICK) < 6) {
    s19.push('任务面的失败点没有把码一起交出去');
  }
  if (hits(s.mobTaskBoard, MOB_TASK_BANNER_LABEL) !== 1) {
    s19.push('任务面没有按族分因（横幅那一格）');
  }
  if (!s.mobTaskFailureTest.includes(MOB_TASK_TEST_LABEL)) {
    s19.push('任务面没有「按族说人话」的判据');
  }
  if (s19.length > 0) {
    fail('S19', 'shadow-mobile/lib/screens/task_board_screen.dart ｜ shadow-mobile/lib/utils/failure_kind.dart',
      s19.join('；') + ' ⇒ ⇒ 任务面失败仍是同一句话 ⇒ ⇒ 「没配」与「没有」分不开');
  }
  // ── S20 移动端会话面：按族分因 ＋ **失败不许被吞** ────────────────────────
  // ⚠️ **这一面走端脑方言**（`/shadow/v1/conversations`）⇒ ⇒ 失败体是端脑
  //    自己的 `{"error":{"code":4040,…}}` ⇒ ⇒ **数字码** ⇒ ⇒ 与记忆面那一
  //    族的**字符串码**是两个码空间 ⇒ ⇒ 但**归到的族是同一族** ⇒ ⇒ 界面
  //    文案**只有一套**（通用层 `failureKindLabel`）。
  //
  // ⚠️⚠️ **这一刀同时治三处「失败被吞」** —— 它们是**同一个病**：
  //    ❶ 人格历史（`getSoulHistory`）⇒ ⇒ 失败被吞成 `[]` ⇒ ⇒ 界面写「暂无
  //       历史」⇒ ⇒ **失败长得像成功**；
  //    ❷ 当前人格（`getSoul`）⇒ ⇒ 失败被吞成 `null` ⇒ ⇒ 编辑框空白 ⇒ ⇒
  //       用户以为人格被清空了 ⇒ ⇒ **失败长得像成功**；
  //    ❸ 会话创建（`_createSession`）⇒ ⇒ 失败**只 debugPrint** ⇒ ⇒ 原因被吞
  //       ⇒ ⇒ 界面只能说一句**硬编码英文** ⇒ ⇒ 说不出因。
  //
  // ⚠️ **每个文件只有一个主人**（这几个文件在本闸别处无主人）。
  const s20 = [];
  if (hits(s.mobConversationScreen, MOB_CONV_STATE_CODE_FIELD) !== 1) {
    s20.push('会话列表面没有留住机器码（errorCode 不在位）');
  }
  if (hits(s.mobConversationScreen, MOB_CONV_CODE_PICK) < 1) {
    s20.push('会话列表面的失败点没有把码一起交出去');
  }
  if (hits(s.mobConversationScreen, MOB_CONV_LABEL_CALL) !== 1) {
    s20.push('会话列表面没有按族分因（横幅那一格）');
  }
  const soulHistoryBlock = blockAround(s.mobTelencephalonClient, MOB_SOUL_HISTORY_FN, 520);
  if (hits(soulHistoryBlock, MOB_SOUL_NO_SWALLOW) !== 1 || soulHistoryBlock.includes('catch')) {
    s20.push('人格历史那一跳又把失败吞成空列表了 ⇒ ⇒ 「失败长得像成功」');
  }
  if (hits(s.mobSoulScreen, MOB_SOUL_SCREEN_ERROR) !== 1) {
    s20.push('人格面没有留住读失败的原因 ⇒ ⇒ 编辑框空白 ⇒ ⇒ 用户以为人格被清空了');
  }
  if (hits(s.mobConversationModeProvider, MOB_SESSION_RETHROW) !== 1) {
    s20.push('会话创建失败只 debugPrint ⇒ ⇒ 原因被吞 ⇒ ⇒ 界面说不出因');
  }
  if (hits(s.mobConversationModeProvider, MOB_SESSION_CODE_PICK) !== 1) {
    s20.push('会话创建失败没有把码一起交出去 ⇒ ⇒ 界面按族分因时得从文案里猜');
  }
  if (!s.mobConvFailureTest.includes(MOB_CONV_TEST_LABEL)) {
    s20.push('会话列表面没有「按族说人话」的判据');
  }
  if (!s.mobSoulFailureTest.includes(MOB_SOUL_TEST)) {
    s20.push('人格面没有「失败说真话」的判据');
  }
  if (!s.mobSessionFailureTest.includes(MOB_SESSION_TEST)) {
    s20.push('会话创建失败没有「原因与码都留住」的判据');
  }
  if (s20.length > 0) {
    fail('S20', 'shadow-mobile/lib/screens/conversation_screen.dart ｜ shadow-mobile/lib/providers/conversation_mode_provider.dart ｜ shadow-mobile/lib/screens/soul_screen.dart ｜ shadow-mobile/lib/services/telencephalon/telencephalon_client.dart',
      s20.join('；') + ' ⇒ ⇒ 会话面失败仍是同一句话 ／ 失败长得像成功');
  }

  // ── S21 第九刀：四个 P2 欠账项一次收掉 ──────────────────────────────────
  // ❶ **人格面路由归属** —— `/api/soul/*` 原先只住在**前额叶仓** ⇒ ⇒ 端脑
  //    压根没有 ⇒ ⇒ 手机人格面**必然 404** ⇒ ⇒ 这一面**归不了族**。
  //    这一刀**端脑挂载**（`/api/telencephalon/soul/*`）＋ 移动端**改指**
  //    ⇒ ⇒ 这一跳**到得了** ⇒ ⇒ 人格面**终于有族可归**（4040 ⇒ notFound）。
  // ❷ **会话创建失败走可打到的路径** —— `ConversationModeNotifier.connect()`
  //    移动端**零调用点** ⇒ ⇒ 那一格永远走不到 ⇒ ⇒ 改挂在**真在跑**的
  //    `chat_provider.createConversation` 上 ⇒ ⇒ 界面**按族说人话**。
  // ❸ **桌面端任务面按族说人话** —— 任务看板两个分区（端脑数字码 ＋ 海马体
  //    字符串码）⇒ ⇒ **两枚码都留住** ⇒ ⇒ 族⇒文案走**共用层**一份。
  // ❹ **移动端异常两枚码** —— `PrefrontalApiException` 原先只有一个字符串
  //    `code` ⇒ ⇒ 端脑数字码**取不到** ⇒ ⇒ 加**并列**字段 `numericCode`。
  //
  // ⚠️ **每个文件只有一个主人**（这几个文件在本闸别处无主人）。
  const s21 = [];
  // ❶ 路由归属：端脑挂载这一面 ＋ 移动端改指 ＋ 前额叶死链摘掉
  if (hits(s.brainSoulApi, BRAIN_SOUL_ROUTE) < 1) {
    s21.push('端脑没有挂载人格面（/api/telencephalon/soul/{agentId} 不在位）⇒ ⇒ 手机人格面必然 404');
  }
  if (hits(s.brainSoulApi, BRAIN_SOUL_HISTORY_ROUTE) < 1) {
    s21.push('端脑的人格面没有版本流水那一跳（/history 不在位）⇒ ⇒ 界面「暂无历史」那一格没来源');
  }
  if (hits(s.brainApiMod, BRAIN_SOUL_MERGE) !== 1) {
    s21.push('端脑的人格路由没有挂进 router（soul::router 不在位）⇒ ⇒ 挂了文件也到不了');
  }
  if (hits(s.brainDoorPolicy, BRAIN_SOUL_DOOR) < 1) {
    s21.push('门型表没有开人格面（/api/telencephalon/soul/* 不在位）⇒ ⇒ 这一跳过不了门');
  }
  if (hits(s.mobTelencephalonClient, MOB_SOUL_ENDPOINT) < 1) {
    s21.push('移动端的人格面没有改指端脑方言（/api/telencephalon/soul/ 不在位）');
  }
  if (hits(s.mobPrefrontal, MOB_PREFRONTAL_SOUL_LEGACY) > 0) {
    s21.push('前额叶方言的人格路径还留着（/api/soul/*）⇒ ⇒ 死链还在 ⇒ ⇒ 手机那一跳仍然 404');
  }
  if (hits(s.mobSoulScreen, MOB_SOUL_CLIENT_PROVIDER) < 1) {
    s21.push('人格面没有改指端脑（telencephalonClientProvider 不在位）⇒ ⇒ 那一跳还在打旧方言');
  }
  if (hits(s.mobSoulScreen, MOB_SOUL_KIND_CALL) < 1) {
    s21.push('人格面没有按族分因（telencephalonFailureKind(_loadErrorCode) 不在位）⇒ ⇒ 这一面仍然归不了族');
  }
  // ❷ 会话创建失败：真在跑的那一跳 ⇒ ⇒ 按族说人话
  if (hits(s.mobChatProvider, MOB_CHAT_STAGE) < 1) {
    s21.push('会话创建失败没有标出是哪一步（ChatTurnFailureStage 不在位）⇒ ⇒ 说不出因');
  }
  if (hits(s.mobChatProvider, MOB_CHAT_CODE_SOURCE) < 1) {
    s21.push('会话创建的码没有从错误对象上取（chatErrorCodeOf 不在位）⇒ ⇒ 界面按族分因时得从文案里猜');
  }
  if (hits(s.mobChatProvider, MOB_CHAT_CODE_PICK) < 1) {
    s21.push('会话创建失败没有把码一起交出去 ⇒ ⇒ 界面按族分因时得从文案里猜');
  }
  if (hits(s.mobChatProvider, MOB_CHAT_HAS_CODE_GUARD) < 1) {
    s21.push('会话创建失败**无条件**套上了友好文案 ⇒ ⇒ 连接形状的失败（没码）也被盖掉 ⇒ ⇒ 「原文照报」那一格没了');
  }
  // ❹ 移动端那枚异常的两枚码
  if (hits(s.mobPrefrontal, MOB_PREFRONTAL_NUMERIC) !== 1) {
    s21.push('移动端那枚异常没有端脑数字码（numericCode 不在位）⇒ ⇒ 端脑面的失败归不了族');
  }
  // ❸ 桌面端任务面：两枚码 ＋ 共用层 ＋ 两份词表
  if (hits(s.deskTaskStore, DESK_TASK_HIPPO_CODE) !== 1) {
    s21.push('桌面端任务面没有留住海马体那枚字符串码');
  }
  if (hits(s.deskTaskStore, DESK_TASK_ENDBRAIN_CODE) !== 1) {
    s21.push('桌面端任务面没有留住端脑那枚数字码');
  }
  if (hits(s.deskEndbrainTask, DESK_KIND_LABEL_CALL) < 1) {
    s21.push('桌面端任务面（端脑分区）没有走共用层（failureKindLabel 不在位）');
  }
  if (hits(s.deskHippoTask, DESK_KIND_LABEL_CALL) < 1) {
    s21.push('桌面端任务面（海马体分区）没有走共用层（failureKindLabel 不在位）');
  }
  for (const [name, src] of [['zh-CN', s.deskI18nZh], ['en-US', s.deskI18nEn]]) {
    const keys = jsonKindKeys(src);
    for (const k of DESK_KINDS) {
      if (!keys.includes(k)) {
        s21.push(name + ' 词表少了「' + k + '」那一格 ⇒ ⇒ 「没起／没有／不成立／重了／坏了」分不开');
      }
    }
  }
  // 判据在位（每一条都有对应的变异）
  if (!s.mobPrefrontalCodeTest.includes(MOB_PREFRONTAL_NUMERIC_TEST)) {
    s21.push('移动端那枚异常的两枚码没有判据');
  }
  if (!s.mobChatFailureTest.includes(MOB_CHAT_CODE_TEST)) {
    s21.push('会话创建失败的「码与原因都留住」没有判据');
  }
  if (!s.mobChatErrorFamilyTest.includes(MOB_CHAT_FAMILY_TEST)) {
    s21.push('会话创建失败没有「按族说人话」的判据');
  }
  if (!s.deskEndbrainTaskTest.includes(DESK_TASK_FAMILY_TEST)) {
    s21.push('桌面端任务面没有「按族说人话」的判据');
  }
  // 对照表登记（改指那一跳得在表里钉住）
  if (!s.endpointMap.includes(MAP_SOUL_ROW)) {
    s21.push('对照表里没有端脑人格面的登记 ⇒ ⇒ 改指那一跳没人钉');
  }
  if (s21.length > 0) {
    fail('S21', 'telencephalon/src/api/soul.rs ｜ telencephalon/src/api/mod.rs ｜ telencephalon/src/api/door_policy.txt ｜ shadow-mobile/lib/services/telencephalon/telencephalon_client.dart ｜ shadow-mobile/lib/providers/chat_provider.dart ｜ shadow-mobile/lib/services/prefrontal_client.dart ｜ shadow-desktop/src/stores/taskBoardDataStore.ts ｜ shadow-desktop/src/i18n/zh-CN.json ｜ shadow-desktop/src/i18n/en-US.json',
      s21.join('；') + ' ⇒ ⇒ 这四个 P2 欠账项又回来了');
  }

  // ── S8 读端不静默挂全链 ──────────────────────────────────────────────────
  const factsBlock = blockAround(s.brainConversations, FACTS_FN, 600);
  if (!factsBlock.includes('tracing::warn')) {
    fail('S8', 'telencephalon/src/api/shadow/conversations.rs',
      '坏 JSON 被静默丢掉（一条坏行不许挂掉整个重水合，但要出声）');
  }
  if (hits(s.hippoStorage, COLUMN_READ) < 1) {
    fail('S8', 'hippocampus-storage/src/lance/storage.rs',
      '读回 speaker 没走「列缺席就说真话」的读法');
  }

  return findings;
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    selfTest();
    return;
  }

  const { sources, missing } = readSources();
  if (missing.length > 0) {
    console.error('❌ 判不了：兄弟仓没 checkout ⇒ ⇒ 缺失：');
    for (const path of missing) console.error('   - ' + path);
    console.error('（这不是「没问题」，是「没判」）');
    process.exit(2);
  }

  const findings = evaluate(sources);
  if (findings.length > 0) {
    console.error('❌ 说话人事实闸红：' + findings.length + ' 条');
    for (const finding of findings) {
      console.error('  [' + finding.rule + '] ' + finding.file);
      console.error('      ' + finding.detail);
    }
    process.exit(1);
  }
  console.log('✅ 说话人事实闸绿：' + RULE_COUNT + '/' + RULE_COUNT + ' 条判据');
}

function selfTest() {
  const { sources: good, missing } = readSources();
  if (missing.length > 0) {
    console.error('❌ 自检判不了：兄弟仓没 checkout');
    process.exit(2);
  }

  let total = 0;
  let failed = 0;
  const check = (name, cond) => {
    total += 1;
    if (!cond) failed += 1;
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name);
  };

  check('合规夹具零告警', evaluate(good).length === 0);

  const mutations = [
    {
      rule: 'S1',
      label: 'S1（事实没有存储处：schema 里没有那一列）',
      mutate: (s) => {
        s.hippoTemporal = s.hippoTemporal.split(COL_FIELD).join('');
      },
    },
    {
      rule: 'S2',
      label: 'S2（老库不补列：演进调用摘掉）',
      mutate: (s) => {
        s.hippoTemporal = s.hippoTemporal.split(EVOLVE_CALL).join('');
      },
    },
    {
      rule: 'S3',
      label: 'S3（演进失败被吞成成功）',
      mutate: (s) => {
        s.hippoTemporal = s.hippoTemporal.split(EVOLVE_ERR).join('"evolved anyway"');
      },
    },
    {
      rule: 'S4',
      label: 'S4（写端把事实吞成 None）',
      mutate: (s) => {
        s.brainConversations = s.brainConversations
          .split(WIRE_CALL)
          .join('let speaker = None;');
      },
    },
    {
      rule: 'S5',
      label: 'S5（收口门不带事实）',
      mutate: (s) => {
        s.brainShadow = s.brainShadow
          .split(MAYBE_CALL)
          .join('ConversationTurn::plain(TurnRole::Agent');
      },
    },
    {
      rule: 'S6',
      label: 'S6（HTTP 面不递给 SessionManager）',
      mutate: (s) => {
        s.hippoHandlers = s.hippoHandlers.split(HANDLER_PASS).join('None');
      },
    },
    {
      rule: 'S7',
      label: 'S7（真链路判据被改名/删掉）',
      mutate: (s) => {
        s.hippoE2e = s.hippoE2e
          .split('the_speaker_column_is_on_disk_for_a_fresh_connect')
          .join('renamed_fresh_connect_check');
      },
    },
    {
      rule: 'S8',
      label: 'S8（坏 JSON 静默丢掉，不出声）',
      mutate: (s) => {
        s.brainConversations = s.brainConversations
          .split('tracing::warn')
          .join('tracing::debug');
      },
    },
    {
      rule: 'S9',
      label: 'S9（写失败长得像成功：错误类型退回裸 String）',
      mutate: (s) => {
        s.hippoHandlers = s.hippoHandlers
          .split(HANDLER_ERR_SHAPE)
          .join('Result<Json<Message>, String>');
      },
    },
    {
      rule: 'S9',
      label: 'S9（「找不到」不再映成 404，被糊成 500）',
      mutate: (s) => {
        s.hippoHandlers = s.hippoHandlers
          .split(STATUS_OF_404)
          .join('hippocampus_core::Error::NotFound(_) => StatusCode::INTERNAL_SERVER_ERROR,');
      },
    },
    {
      rule: 'S10',
      label: 'S10（视觉面退回裸 String 错误类型）',
      mutate: (s) => {
        s.hippoHandlersVisual = s.hippoHandlersVisual
          .split('Result<Json<StoredResponse>, ApiError>')
          .join('Result<Json<StoredResponse>, String>');
      },
    },
    {
      rule: 'S10',
      label: 'S10（声纹面退回裸 String 错误类型）',
      mutate: (s) => {
        s.hippoHandlersVoiceprint = s.hippoHandlersVoiceprint
          .split('Result<Json<EnrollVoiceprintResponse>, ApiError>')
          .join('Result<Json<EnrollVoiceprintResponse>, String>');
      },
    },
    {
      rule: 'S11',
      label: 'S11（负控判据被改名／删掉）',
      mutate: (s) => {
        s.hippoGraphE2e = s.hippoGraphE2e
          .split('graph_get_node_missing_returns_404')
          .join('graph_get_node_missing_check');
      },
    },
    {
      rule: 'S11',
      label: 'S11（失败路径的断言退回 200 ＋ 错误文本）',
      mutate: (s) => {
        s.hippoGraphE2e = s.hippoGraphE2e
          .split('StatusCode::NOT_FOUND')
          .join('StatusCode::OK');
      },
    },
    {
      rule: 'S9',
      label: 'S9（blob 面退回「一刀 500」的兜底）',
      // ⚠️ 锚点**不许含换行** —— 海马体的文件是 CRLF ⇒ ⇒ 含换行的锚点
      //    在 JS 里永远匹配不上（自检会**静默不生效** ⇒ 看起来「没被逮到」）。
      //    ⇒ ⇒ 用「标记函数 + 其后第一处」定位 ⇒ ⇒ 与行尾无关。
      mutate: (s) => {
        const marker = 'pub async fn put_blob(';
        const i = s.hippoHandlers.indexOf(marker);
        const head = s.hippoHandlers.slice(0, i);
        const tail = s.hippoHandlers.slice(i);
        const needle = '.map_err(|e| ApiError::from_core(&e, status_of(&e)))?';
        const j = tail.indexOf(needle);
        if (i < 0 || j < 0) return;
        s.hippoHandlers = head + tail.slice(0, j) +
          '.map_err(|e| ApiError::from_core(&e, StatusCode::INTERNAL_SERVER_ERROR))?' +
          tail.slice(j + needle.length);
      },
    },
    {
      rule: 'S10',
      label: 'S10（documents 面退回「一刀 500」的兜底）',
      mutate: (s) => {
        s.hippoHandlersDocuments = s.hippoHandlersDocuments
          .split('.map_err(|e| ApiError::from_core(&e, status_of(&e)))?')
          .join('.map_err(|e| ApiError::from_core(&e, StatusCode::INTERNAL_SERVER_ERROR))?');
      },
    },
    {
      rule: 'S9',
      label: 'S9（族表的运行时判据被删/改名）',
      mutate: (s) => {
        s.hippoHandlers = s.hippoHandlers
          .split(STATUS_OF_RUNTIME_TEST)
          .join('fn every_error_family_maps_to_its_own_fac');
      },
    },
    {
      rule: 'S6',
      label: 'S6（关系的端点退回记忆行 uuid）',
      mutate: (s) => {
        s.hippoTypes = s.hippoTypes
          .split(RELATION_SOURCE_ID)
          .join('pub source_id: Uuid,');
      },
    },
    {
      rule: 'S9',
      label: 'S9（关系端点不存在不再回 404）',
      mutate: (s) => {
        s.hippoHandlers = s.hippoHandlers
          .split(HANDLER_ENTITY_NOT_FOUND)
          .join('entity_missing');
      },
    },
    {
      rule: 'S10',
      label: 'S10（documents 面不再用 ApiError）',
      mutate: (s) => {
        s.hippoHandlersDocuments = s.hippoHandlersDocuments
          .split(HANDLER_API_ERROR_TAIL)
          .join(', String> {');
      },
    },
    {
      rule: 'S11',
      label: 'S11（关系判据退回「断言一个谎」那版）',
      mutate: (s) => {
        s.hippoCrudE2e = s.hippoCrudE2e
          .split(RELATION_ROUNDTRIP_TEST)
          .join(OLD_FAKE_SUCCESS_TEST);
      },
    },
    {
      rule: 'S13',
      label: 'S13（core 的机器码族表被摘掉）',
      mutate: (s) => {
        s.hippoError = s.hippoError
          .split(ERROR_CODE_ENUM)
          .join('pub enum ErrorCodePlaceholder {');
      },
    },
    {
      rule: 'S13',
      label: 'S13（server 的错误体丢了 code 字段）',
      mutate: (s) => {
        s.hippoApiError = s.hippoApiError
          .split(API_ERROR_CODE_FIELD)
          .join('pub code_placeholder: String,');
      },
    },
    {
      rule: 'S13',
      label: 'S13（端脑不按机器码分派远端失败）',
      mutate: (s) => {
        s.brainStore = s.brainStore
          .split(BRAIN_REMOTE_USE)
          .join('TelencephalonError::NotConfigured(format!(');
      },
    },
    {
      rule: 'S14',
      label: 'S14（实体 ⇄ 图节点的映射被摘掉）',
      mutate: (s) => {
        s.hippoEntity = s.hippoEntity
          .split(ENTITY_NODE_ID_FN)
          .join('pub fn entity_node_id_placeholder(entity_id: &str) -> String {');
      },
    },
    {
      rule: 'S14',
      label: 'S14（存储层又变回 deferred 桩）',
      mutate: (s) => {
        s.hippoStorage = s.hippoStorage
          .split(STORAGE_SET_GRAPH)
          .join('pub fn set_graph_backend(&self, backend: Arc<dyn GraphBackend>) { // graph ops deferred');
      },
    },
    {
      rule: 'S14',
      label: 'S14（server 没把同一个图后端挂进存储层）',
      mutate: (s) => {
        s.hippoServerLib = s.hippoServerLib
          .split(SERVER_GRAPH_WIRING)
          .join('');
      },
    },
    {
      rule: 'S14',
      label: 'S14（节点 id 不再由实体 id 确定性派生 ⇒ ⇒ 重复写堆行）',
      mutate: (s) => {
        s.hippoEntity = s.hippoEntity
          .split(ENTITY_NODE_UUID_FN)
          .join('pub fn entity_node_uuid_placeholder(tenant_id: &str, entity_id: &str) -> Uuid {');
      },
    },
    {
      rule: 'S14',
      label: 'S14（派生里没有租户 ⇒ ⇒ 跨租户会撞成一行）',
      mutate: (s) => {
        s.hippoEntity = s.hippoEntity
          .split(ENTITY_NODE_UUID_TENANT)
          .join('');
      },
    },
    {
      rule: 'S11',
      label: 'S11（覆盖判据被删／改名）',
      mutate: (s) => {
        s.hippoCrudE2e = s.hippoCrudE2e
          .split(OVERWRITE_JUDGE)
          .join('same_entity_written_twice_check');
      },
    },
    {
      rule: 'S15',
      label: 'S15（端脑没有把海马体的失败映成规范错误体）',
      mutate: (s) => {
        s.brainApiError = s.brainApiError
          .split(BRAIN_FROM_HIPPO_FN)
          .join('pub fn from_hippocampus_placeholder(e: &hippocampus_core::Error) -> (StatusCode, Json<Value>) {');
      },
    },
    {
      rule: 'S15',
      label: 'S15（精确的上游码没放进 details ⇒ ⇒ 细判只能读文案）',
      mutate: (s) => {
        s.brainApiError = s.brainApiError
          .split(BRAIN_UPSTREAM_CODE)
          .join('"upstream": upstream');
      },
    },
    {
      rule: 'S15',
      label: 'S15（端脑这一族的判据被删／改名）',
      mutate: (s) => {
        s.brainApiError = s.brainApiError
          .split(BRAIN_MACHINE_CODE_TEST)
          .join('fn a_hippocampus_failure_check()');
      },
    },
    {
      rule: 'S15',
      label: 'S15（hippocampus 面把上游失败压回文案 ⇒ ⇒ 机器码在端脑这一跳丢了）',
      mutate: (s) => {
        s.brainHippocampusPublic = s.brainHippocampusPublic
          .split(BRAIN_FROM_HIPPO_USE)
          .join('.map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(serde_json::json!({"error": format!("storage error: {}", e)}))))?;');
      },
    },
    {
      rule: 'S16',
      label: 'S16（桌面端的错误对象不再从错误体派生那枚码）',
      mutate: (s) => {
        s.deskClient = s.deskClient
          .split(DESK_CODE_ASSIGN)
          .join('this.code = undefined;');
      },
    },
    {
      rule: 'S16',
      label: 'S16（桌面端不再解机器码）',
      mutate: (s) => {
        s.deskClient = s.deskClient
          .split(DESK_PARSE_FN)
          .join('export function parseTelencephalonErrorCode_placeholder(body: string): number | undefined {');
      },
    },
    {
      rule: 'S16',
      label: 'S16（移动端的错误对象不再从错误体派生那枚码）',
      mutate: (s) => {
        s.mobClient = s.mobClient
          .split(MOB_CODE_ASSIGN)
          .join(": code = null;");
      },
    },
    {
      rule: 'S16',
      label: 'S16（移动端有一处 HTTP 失败点没把错误体交给异常 ⇒ ⇒ 码解不出来）',
      mutate: (s) => {
        s.mobClient = s.mobClient
          .split(MOB_BODY_INLINE)
          .join('body: r.rawBody)')
          .split(MOB_BODY_MULTI)
          .join('body: r.rawBody,');
      },
    },
    {
      rule: 'S16',
      label: 'S16（移动端这一族的判据被删／改名）',
      mutate: (s) => {
        s.mobErrorCodeTest = s.mobErrorCodeTest
          .split(MOB_TEST_PARSE)
          .join('expect(parseTelencephalonErrorCode(newShape), 4041);');
      },
    },
    {
      rule: 'S17',
      label: 'S17（桌面端不再解海马体那族的机器码）',
      mutate: (s) => {
        s.hippoErrorCode = s.hippoErrorCode
          .split(HIPPO_PARSE_FN)
          .join('export function parseHippocampusErrorCode_placeholder(body: string): string | undefined {');
      },
    },
    {
      rule: 'S17',
      label: 'S17（海马体客户端的错误对象不再带机器码）',
      mutate: (s) => {
        s.hippoClient = s.hippoClient
          .split(HIPPO_ERROR_ASSIGN)
          .join('this.code = undefined;');
      },
    },
    {
      rule: 'S17',
      label: 'S17（海马体客户端失败时抛的不再是那个带码的错误）',
      mutate: (s) => {
        s.hippoClient = s.hippoClient
          .split(HIPPO_ERROR_THROW)
          .join('throw new Error(');
      },
    },
    {
      rule: 'S17',
      label: 'S17（记忆 store 不再留住机器码）',
      mutate: (s) => {
        s.memStore = s.memStore
          .split(HIPPO_STORE_CODE_FIELD)
          .join('errorCode2: string | null;');
      },
    },
    {
      rule: 'S17',
      label: 'S17（共用层少了一族文案 ⇒ ⇒ 两族说同一句话）',
      mutate: (s) => {
        s.deskFailureKind = s.deskFailureKind
          .split(MEM_PAGE_LABEL_NOT_CONFIGURED)
          .join("t('failure.kind.notConfiguredX')");
      },
    },
    {
      rule: 'S17',
      label: 'S17（记忆页面又走界面层那份 switch ⇒ ⇒ 两份实现）',
      mutate: (s) => {
        s.memPage = s.memPage
          .split(MEM_PAGE_KIND_LABEL_CALL)
          .join('localFailureLabel(t, failureKind)');
      },
    },
    {
      rule: 'S17',
      label: 'S17（海马体那族码的判据被删／改名）',
      mutate: (s) => {
        s.hippoErrorCodeTest = s.hippoErrorCodeTest
          .split(HIPPO_TEST_PARSE)
          .join("expect(parseHippocampusErrorCode(body)).toBe('missing');");
      },
    },
    {
      rule: 'S18',
      label: 'S18（移动端不再解海马体那族的机器码）',
      mutate: (s) => {
        s.mobHippoErrorCode = s.mobHippoErrorCode
          .split(MOB_HIPPO_PARSE_FN)
          .join('String? parseHippocampusErrorCode_placeholder(String body) {');
      },
    },
    {
      rule: 'S18',
      label: 'S18（移动端客户端的错误对象不再带机器码）',
      mutate: (s) => {
        s.mobPrefrontal = s.mobPrefrontal
          .split(MOB_HIPPO_ERROR_CODE)
          .join("late final String? code = null;");
      },
    },
    {
      rule: 'S18',
      label: 'S18（移动端记忆状态不再留住机器码）',
      mutate: (s) => {
        s.mobMemoryScreen = s.mobMemoryScreen
          .split(MOB_STATE_CODE_FIELD)
          .join('final String? errorCode2;');
      },
    },
    {
      rule: 'S18',
      label: 'S18（移动端族文案层少了一族 ⇒ ⇒ 两族说同一句话）',
      mutate: (s) => {
        s.mobFailureKind = s.mobFailureKind
          .split(MOB_LABEL_NOT_CONFIGURED)
          .join('l10n.failureKindNotConfiguredX');
      },
    },
    {
      rule: 'S18',
      label: 'S18（移动端摘掉「没有码 ⇒ ⇒ 没有族」那道守卫）',
      mutate: (s) => {
        s.mobHippoErrorCode = s.mobHippoErrorCode
          .split(MOB_NO_CODE_GUARD)
          .join('if (code == null) return null;');
      },
    },
    {
      rule: 'S18',
      label: 'S18（移动端词表少一族 ⇒ ⇒ 界面在真机上显示裸 key）',
      mutate: (s) => {
        s.mobArbZh = s.mobArbZh
          .split('"failureKindNotConfigured"')
          .join('"failureKindNotConfiguredX"');
      },
    },
    {
      rule: 'S18',
      label: 'S18（移动端这一族的判据被删／改名）',
      mutate: (s) => {
        s.mobMemFailureTest = s.mobMemFailureTest
          .split(MOB_TEST_WIDGET)
          .join("find.textContaining('nothing here')");
      },
    },
    {
      rule: 'S19',
      label: 'S19（移动端没有把端脑数字码归类）',
      mutate: (s) => {
        s.mobTelencephalonClient = s.mobTelencephalonClient
          .split(MOB_TELI_KIND_FN)
          .join('FailureKind? telencephalonFailureKind_placeholder(int? code) {');
      },
    },
    {
      rule: 'S19',
      label: 'S19（任务面不留住机器码）',
      mutate: (s) => {
        s.mobTaskBoard = s.mobTaskBoard
          .split(MOB_TASK_CODE_FIELD)
          .join('final int? errorCode2;');
      },
    },
    {
      rule: 'S19',
      label: 'S19（任务面的失败点不再把码一起交出去）',
      mutate: (s) => {
        s.mobTaskBoard = s.mobTaskBoard
          .split(MOB_TASK_CODE_PICK)
          .join('errorCode: null,');
      },
    },
    {
      rule: 'S19',
      label: 'S19（任务面没有按族分因）',
      mutate: (s) => {
        s.mobTaskBoard = s.mobTaskBoard
          .split(MOB_TASK_BANNER_LABEL)
          .join('null,');
      },
    },
    {
      rule: 'S19',
      label: 'S19（任务面没有「按族说人话」的判据）',
      mutate: (s) => {
        s.mobTaskFailureTest = s.mobTaskFailureTest
          .split(MOB_TASK_TEST_LABEL)
          .join("expect(find.textContaining('nothing here')");
      },
    },
    {
      rule: 'S20',
      label: 'S20（会话列表面不留住机器码）',
      mutate: (s) => {
        s.mobConversationScreen = s.mobConversationScreen
          .split(MOB_CONV_STATE_CODE_FIELD)
          .join('final int? errorCode2;');
      },
    },
    {
      rule: 'S20',
      label: 'S20（会话列表面的失败点不再把码交出去）',
      mutate: (s) => {
        s.mobConversationScreen = s.mobConversationScreen
          .split(MOB_CONV_CODE_PICK)
          .join('errorCode: null,');
      },
    },
    {
      rule: 'S20',
      label: 'S20（会话列表面没有按族分因）',
      mutate: (s) => {
        s.mobConversationScreen = s.mobConversationScreen
          .split(MOB_CONV_LABEL_CALL)
          .join('null,');
      },
    },
    {
      rule: 'S20',
      label: 'S20（人格历史那一跳又把失败吞成空列表了）',
      mutate: (s) => {
        s.mobTelencephalonClient = s.mobTelencephalonClient
          .split(MOB_SOUL_NO_SWALLOW)
          .join('return const <SoulVersionResponse>[];');
      },
    },
    {
      rule: 'S20',
      label: 'S20（会话创建失败只 debugPrint ⇒ 原因被吞）',
      mutate: (s) => {
        s.mobConversationModeProvider = s.mobConversationModeProvider
          .split(MOB_SESSION_RETHROW)
          .join('      return null;');
      },
    },
    {
      rule: 'S20',
      label: 'S20（人格面没有留住读失败的原因）',
      mutate: (s) => {
        s.mobSoulScreen = s.mobSoulScreen
          .split(MOB_SOUL_SCREEN_ERROR)
          .join('final String? _loadError2;');
      },
    },
    {
      rule: 'S21',
      label: 'S21（端脑没有挂载人格面）',
      mutate: (s) => {
        s.brainSoulApi = s.brainSoulApi
          .split(BRAIN_SOUL_ROUTE)
          .join('"/api/telencephalon/persona/{agentId}"');
      },
    },
    {
      rule: 'S21',
      label: 'S21（端脑的人格面没有版本流水那一跳）',
      mutate: (s) => {
        s.brainSoulApi = s.brainSoulApi
          .split(BRAIN_SOUL_HISTORY_ROUTE)
          .join('"/api/telencephalon/soul/{agentId}/revisions"');
      },
    },
    {
      rule: 'S21',
      label: 'S21（人格路由没有挂进 router）',
      mutate: (s) => {
        s.brainApiMod = s.brainApiMod
          .split(BRAIN_SOUL_MERGE)
          .join('soul_router_placeholder(state.clone())');
      },
    },
    {
      rule: 'S21',
      label: 'S21（门型表没有开人格面）',
      mutate: (s) => {
        s.brainDoorPolicy = s.brainDoorPolicy
          .split(BRAIN_SOUL_DOOR)
          .join('/api/telencephalon/persona/*');
      },
    },
    {
      rule: 'S21',
      label: 'S21（移动端的人格面没有改指端脑方言）',
      mutate: (s) => {
        s.mobTelencephalonClient = s.mobTelencephalonClient
          .split(MOB_SOUL_ENDPOINT)
          .join("'/api/telencephalon/persona/${Uri.encodeComponent(agentId)}'");
      },
    },
    {
      rule: 'S21',
      label: 'S21（前额叶方言的人格路径又回来了 ⇒ ⇒ 死链还在）',
      mutate: (s) => {
        s.mobPrefrontal = s.mobPrefrontal
          .split('class PrefrontalApiException implements Exception {')
          .join("class PrefrontalApiException implements Exception {\n  static const legacySoulPath = '/api/soul/legacy';");
      },
    },
    {
      rule: 'S21',
      label: 'S21（人格面没有改指端脑 ⇒ ⇒ 那一跳还在打旧方言）',
      mutate: (s) => {
        s.mobSoulScreen = s.mobSoulScreen
          .split(MOB_SOUL_CLIENT_PROVIDER)
          .join('prefrontalClientProvider');
      },
    },
    {
      rule: 'S21',
      label: 'S21（人格面没有按族分因）',
      mutate: (s) => {
        s.mobSoulScreen = s.mobSoulScreen
          .split(MOB_SOUL_KIND_CALL)
          .join('null');
      },
    },
    {
      rule: 'S21',
      label: 'S21（会话创建失败没有标出是哪一步）',
      mutate: (s) => {
        s.mobChatProvider = s.mobChatProvider
          .split(MOB_CHAT_STAGE)
          .join('ChatTurnFailureStage.sessionCreate');
      },
    },
    {
      rule: 'S21',
      label: 'S21（会话创建失败没有把码一起交出去）',
      mutate: (s) => {
        s.mobChatProvider = s.mobChatProvider
          .split(MOB_CHAT_CODE_PICK)
          .join('errorCode: null,');
      },
    },
    {
      rule: 'S21',
      label: 'S21（会话创建的码不是从错误对象上取的）',
      mutate: (s) => {
        s.mobChatProvider = s.mobChatProvider
          .split(MOB_CHAT_CODE_SOURCE)
          .join('final int? failureCode = 0;');
      },
    },
    {
      rule: 'S21',
      label: 'S21（会话创建失败无条件套上友好文案 ⇒ ⇒ 没码的失败被盖掉）',
      mutate: (s) => {
        s.mobChatProvider = s.mobChatProvider
          .split(MOB_CHAT_HAS_CODE_GUARD)
          .join('final bool canNameFamily = isCreateFailure;');
      },
    },
    {
      rule: 'S21',
      label: 'S21（移动端那枚异常没有端脑数字码）',
      mutate: (s) => {
        s.mobPrefrontal = s.mobPrefrontal
          .split(MOB_PREFRONTAL_NUMERIC)
          .join('late final int? numericCode;');
      },
    },
    {
      rule: 'S21',
      label: 'S21（桌面端任务面没有留住海马体那枚字符串码）',
      mutate: (s) => {
        s.deskTaskStore = s.deskTaskStore
          .split(DESK_TASK_HIPPO_CODE)
          .join('hippocampusErrorCode2: string | null;');
      },
    },
    {
      rule: 'S21',
      label: 'S21（桌面端任务面没有留住端脑那枚数字码）',
      mutate: (s) => {
        s.deskTaskStore = s.deskTaskStore
          .split(DESK_TASK_ENDBRAIN_CODE)
          .join('endbrainErrorCode2: number | null;');
      },
    },
    {
      rule: 'S21',
      label: 'S21（桌面端端脑任务分区没走共用层）',
      mutate: (s) => {
        s.deskEndbrainTask = s.deskEndbrainTask
          .split(DESK_KIND_LABEL_CALL)
          .join('sharedLabel(');
      },
    },
    {
      rule: 'S21',
      label: 'S21（桌面端海马体任务分区没走共用层）',
      mutate: (s) => {
        s.deskHippoTask = s.deskHippoTask
          .split(DESK_KIND_LABEL_CALL)
          .join('sharedLabel(');
      },
    },
    {
      rule: 'S21',
      label: 'S21（词表少了一族文案）',
      mutate: (s) => {
        s.deskI18nZh = s.deskI18nZh
          .split('"notConfigured":')
          .join('"notConfiguredX":');
      },
    },
    {
      rule: 'S21',
      label: 'S21（会话创建失败的判据被删／改名）',
      mutate: (s) => {
        s.mobChatFailureTest = s.mobChatFailureTest
          .split(MOB_CHAT_CODE_TEST)
          .join('expect(notifier.state.errorCode, isNull);');
      },
    },
    {
      rule: 'S21',
      label: 'S21（对照表里没有端脑人格面的登记）',
      mutate: (s) => {
        s.endpointMap = s.endpointMap
          .split(MAP_SOUL_ROW)
          .join('GET /api/telencephalon/persona/{param}');
      },
    },
  ];

  for (const mutation of mutations) {
    const mutated = { ...good };
    mutation.mutate(mutated);
    const findings = evaluate(mutated);
    check(
      mutation.label + ' ⇒ 恰好 1 条红（' + mutation.rule + '）',
      findings.length === 1 && findings[0].rule === mutation.rule
    );
  }

  if (total === 0) {
    console.error('❌ 自检空绿：用例条数 0');
    process.exit(2);
  }
  if (failed > 0) {
    console.error('❌ 自检红：' + failed + '/' + total + ' 条变异没被逮到');
    process.exit(1);
  }
  console.log('✅ 说话人事实闸自检绿：' + total + '/' + total + ' 条（判据有牙）');
}

main();
