/**
 * 「局域网共享记忆 · 家人可写」—— **授权 / 审计 / 冲突**三件的**可执行判据核心**。
 *
 * ## 这个文件是什么（不许误解）
 *
 * ⚠️ **它不是运行时的替身** —— 运行时真相源**在脑仓**（授权表、审计、共享面）与
 * **海马体**（记忆正本）。本文件是那三件契约的**可执行规格**：
 * 每一行判定都写成**纯函数**，脑面实现按本文实现，本文件负责**钉住语义**
 * （正控／负控都能跑出读数）。
 *
 * ⚠️ **不许**在本文件里加「运行时兜底」⇒ ⇒ 它一旦变成第二套判定，就是双份真相源。
 *
 * ## 三件各落在哪
 *
 * | 件 | 本文件的纯函数 | 运行时的真相源 |
 * |---|---|---|
 * | ① 写路径授权 | [authorizeZoneMode] | 脑仓 `src/lan_shared/grants.rs` |
 * | ② 审计 | [buildMemoryAuditRow] | 脑仓 `src/lan_shared/grants.rs` 的 `AuditRecord` |
 * | ③ 冲突处理 | [resolveZoneWrite] | 海马体 `hippocampus-storage/src/lance/storage.rs` |
 *
 * ## 契约出处
 *
 * `docs/superpowers/architecture/2026-12-28-lan-shared-memory-write-contract.md`
 *
 * ## ⚠️ 形状纪律（不许留兼容层）
 *
 * v1 的授权形状是 `memory: { zones: [string], modes: [string] }`（两个平铺数组）
 * ⇒ ⇒ **v2 改成 `memory: { zones: [{zone, modes}] }`**（逐区带模式）
 * ⇒ ⇒ 本文件**只认新形状**；[migrateLegacyMemoryGrant] 是**一次性迁移**，
 * **不是**兼容读取路径（迁移完只落新形状，之后只认新形状）。
 */

// ── ① 写路径授权（契约 §3）────────────────────────────────────

/** **区的两种模式**（契约 §3.2：取值域 `read` / `write`）。 */
export const MEMORY_MODE_READ = 'read';
export const MEMORY_MODE_WRITE = 'write';

/** **记忆模式全集**（唯一真相源 —— 别处不许另抄一份）。 */
export const MEMORY_MODES = [MEMORY_MODE_READ, MEMORY_MODE_WRITE];

/**
 * **授权拒绝的原因码**（契约 §3.6）。
 *
 * ⚠️ **`memory_read_only` 不在这里** —— 它是 v1 的口径（整个记忆档只给读），
 * v2 允许写 ⇒ ⇒ 留着它就是双份口径 ⇒ ⇒ **作废**。
 */
export const MEMORY_DENIALS = {
  /** 能力项（记忆区这一枚）压根没授。 */
  capabilityNotGranted: 'capability_not_granted',
  /** 能力项授了，但**这一块区**没授。 */
  zoneNotGranted: 'memory_zone_not_granted',
  /** 这一块区授了，但**只授了读**，却来写。 */
  modeNotAllowed: 'memory_mode_not_allowed',
  /** 请求的区**不是本机真实存在的 tenant**。 */
  zoneUnknown: 'memory_zone_unknown',
};

/** **拒绝 ⇒ HTTP 状态码**（契约 §3.6）。 */
export const MEMORY_DENIAL_STATUS = {
  [MEMORY_DENIALS.capabilityNotGranted]: 403,
  [MEMORY_DENIALS.zoneNotGranted]: 403,
  [MEMORY_DENIALS.modeNotAllowed]: 403,
  [MEMORY_DENIALS.zoneUnknown]: 404,
};

/**
 * **授权表里「记忆区」那一键的 v2 形状**。
 *
 * @typedef {{ zones: Array<{zone: string, modes: string[]}> }} MemoryGrantV2
 */

/**
 * **旧形状的一次性迁移**（契约 §3.4）。
 *
 * ⚠️ 这**不是**兼容层 —— 它把旧形状**折算**成新形状，调用方**只落新形状**，
 * 之后**只认新形状**。形状判定用**字段自身**（`zones` 的元素是不是字符串），
 * 不靠版本号 ⇒ ⇒ 不会并存两套读取路径。
 *
 * @param {unknown} raw
 * @returns {MemoryGrantV2}
 */
export function migrateLegacyMemoryGrant(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const zonesIn = Array.isArray(src.zones) ? src.zones : [];
  const modesIn = Array.isArray(src.modes) ? src.modes.filter((m) => typeof m === 'string') : [];
  const zones = [];
  for (const item of zonesIn) {
    if (typeof item === 'string') {
      // 旧形状：一项 ＝ 一个区名 ＋ **全体**共用的一组模式。
      zones.push({ zone: item, modes: modesIn.length ? [...modesIn] : [MEMORY_MODE_READ] });
    } else if (item && typeof item === 'object' && typeof item.zone === 'string') {
      // 新形状：逐区带模式。
      const modes = Array.isArray(item.modes)
        ? item.modes.filter((m) => typeof m === 'string' && MEMORY_MODES.includes(m))
        : [];
      zones.push({ zone: item.zone, modes });
    }
  }
  return { zones };
}

/**
 * **区块闸**（契约 §3.1 的第 ④ 层）—— 判「这一块区授了写吗」。
 *
 * ⚠️ **判据是表，不是请求体** —— 请求体说「我就是这一块」不算数。
 *
 * @param {MemoryGrantV2} grant
 * @param {string} zone 目标区（＝海马体的 tenant）
 * @param {string} mode 要用的模式（`read` / `write`）
 * @param {{ zoneExists?: (zone: string) => boolean }} [opts]
 *        `zoneExists` ＝ 本机此刻真实存在的 tenant 集合的判定
 *        （**不传** ＝ 判不了「区不存在」，只判授权）
 * @returns {{ ok: true } | { ok: false, reason: string, status: number }}
 */
export function authorizeZoneMode(grant, zone, mode, opts = {}) {
  const zones = grant && Array.isArray(grant.zones) ? grant.zones : [];
  // ① 区**存在性**（契约 §3.6：不存在 ＝ 404，不是权限问题）。
  if (typeof opts.zoneExists === 'function' && !opts.zoneExists(zone)) {
    return deny(MEMORY_DENIALS.zoneUnknown);
  }
  // ② 逐区找那一项（**逐字**相等，不做前缀/模糊匹配）。
  const entry = zones.find((z) => z && z.zone === zone);
  if (!entry) {
    return deny(MEMORY_DENIALS.zoneNotGranted);
  }
  // ③ 模式够不够（**这一块区**的模式，不是「任一区有 write 就放行」）。
  if (!Array.isArray(entry.modes) || !entry.modes.includes(mode)) {
    return deny(MEMORY_DENIALS.modeNotAllowed);
  }
  return { ok: true };
}

/**
 * **能力闸**（契约 §3.1 的第 ③ 层）—— 「记忆区」这一枚能力项授了没。
 *
 * ⚠️ 记忆区**不**在 `Capability::ALL` 那 11 枚能力词里（它是授权表的**一档**，
 * 不是一枚能力词）⇒ ⇒ 判定看的是**授权表里 memory 那一键有没有内容**。
 *
 * @param {{ memory?: MemoryGrantV2, inference?: {capabilities?: string[]} }} grants
 * @returns {{ ok: true } | { ok: false, reason: string, status: number }}
 */
export function authorizeMemoryTier(grants) {
  const memory = grants && grants.memory ? grants.memory : { zones: [] };
  const zones = Array.isArray(memory.zones) ? memory.zones : [];
  const hasAny = zones.some((z) => z && typeof z.zone === 'string' && z.zone.length > 0);
  if (!hasAny) {
    return deny(MEMORY_DENIALS.capabilityNotGranted);
  }
  return { ok: true };
}

/** @returns {{ ok: false, reason: string, status: number }} */
function deny(reason) {
  return { ok: false, reason, status: MEMORY_DENIAL_STATUS[reason] ?? 403 };
}

// ── ② 审计（契约 §4）──────────────────────────────────────────

/** **审计动作名**（契约 §4.2：扩既有闭集两枚）。 */
export const ACTION_MEMORY_READ = 'memory_read';
export const ACTION_MEMORY_WRITE = 'memory_write';

/**
 * **审计动作全集**（既有四枚 ＋ 本刀两枚）。
 *
 * ⚠️ **唯一真相源** —— 脑面那一份 `AUDIT_ACTIONS` 按同一顺序扩。
 */
export const AUDIT_ACTIONS_V2 = [
  'pair_claim',
  'pair_decide',
  'pair_revoke',
  'infer',
  ACTION_MEMORY_READ,
  ACTION_MEMORY_WRITE,
];

/**
 * **落笔的人在记忆行里的位置**（契约 §4.3）。
 *
 * ⚠️ 走**既有 `metadata` 列** ⇒ ⇒ 零 schema 变更、零 schema_guard 触发。
 */
export const LAN_WRITE_METADATA_KEY = 'lan_shared_write';

/**
 * **构造一条记忆审计行**（契约 §4.2）。
 *
 * ⚠️ **「写了什么」= zone ＋ target ＋ 目标行自身的 content**（在海马体正本里）
 * ⇒ ⇒ 审计行**不复制正文**（复制正文 ＝ 同一事实存两处）。
 *
 * @param {{
 *   at: string, actor: string, action: string, result: string,
 *   reason?: string, network: object, pair_id?: string, request_id?: string,
 *   zone?: string, target?: string, capability?: string,
 * }} row
 */
export function buildMemoryAuditRow(row) {
  return {
    at: row.at,
    actor: row.actor,
    action: row.action,
    capability: row.capability ?? null,
    result: row.result,
    reason: row.reason ?? null,
    network: row.network,
    pair_id: row.pair_id ?? null,
    request_id: row.request_id ?? null,
    model: null,
    zone: row.zone ?? null,
    target: row.target ?? null,
  };
}

/**
 * **审计里不许出现的凭据串**（既有纪律 F9；本刀新增两格同样受约束）。
 */
export const FORBIDDEN_IN_AUDIT = [
  'pair_secret',
  'x-shadow-pair-sig',
  'pair_sig',
  'x-shadow-nonce',
  'otp',
];

/**
 * **审计行有没有夹带凭据**（判法＝把整行序列化成文本再找禁止串）。
 *
 * @param {unknown} row
 * @returns {boolean}
 */
export function auditRowCarriesCredential(row) {
  const text = JSON.stringify(row ?? {});
  return FORBIDDEN_IN_AUDIT.some((needle) => text.includes(needle));
}

/**
 * **审计查询的可见域**（契约 §4.4 ＋ §6.3）。
 *
 * ⚠️ **对端默认只看自己** —— 既有 `audit_recent(limit)` **无过滤参数**，
 * 不加这一层 ⇒ ⇒ 对端能看全量 ⇒ ⇒ 越权面。
 *
 * @param {string} scope `self`（默认）｜`all`
 * @returns {'self' | 'all'}
 */
export function normalizeAuditScope(scope) {
  return scope === 'all' ? 'all' : 'self';
}

/**
 * **按可见域过滤审计行**。
 *
 * @param {Array<{actor?: string}>} rows
 * @param {string} scope
 * @param {string} selfActor 请求方自己的 device.id
 * @returns {Array<object>}
 */
export function filterAuditRows(rows, scope, selfActor) {
  const s = normalizeAuditScope(scope);
  const list = Array.isArray(rows) ? rows : [];
  if (s === 'all') return [...list];
  return list.filter((r) => r && r.actor === selfActor);
}

// ── ③ 冲突处理（契约 §5）──────────────────────────────────────

/**
 * **共享区写入的语义**（契约 §5.2）：**只追加，不覆盖**。
 *
 * ⚠️ 根因（实读）：海马体存储是 Lance **append-only**、**零 CAS**／
 * **零 etag**／**零 merge_insert**，而「更新」＝ **delete 谓词 ＋ 再 append**
 * ⇒ ⇒ 「末写入胜」会静默丢数据且留下**重复行**（数据面两份真相）。
 */
export const WRITE_SEMANTIC_APPEND_ONLY = 'append_only';

/**
 * **冲突裁决**（契约 §5.4）。
 *
 * @typedef {{ outcome: 'appended', rows: number, merged: boolean, superseded: boolean }} ConflictResolution
 */

/**
 * **裁决一次共享区写入**。
 *
 * ⚠️ **确定性**（契约 §5.2）：写入是追加 ⇒ ⇒ 同一区里的行集合由「到达顺序」决定
 * ⇒ ⇒ 顺序由**海马体的单写者**串行给出 ⇒ ⇒ 同一组请求 ⇒ 同一组结果。
 *
 * ⚠️ **家人不能改别人的行** ⇒ ⇒ 主人要「让某行失效」走正本侧的软删
 * （`invalidate` ⇒ `valid_to` / `is_active=false` / `superseded_by`），
 * **不是**在共享面覆盖。
 *
 * @param {{
 *   mode: 'write',
 *   sameUriRows?: number,      // 同一 uri 已经存在的行数
 *   actorIsOwner?: boolean,    // 写的人是不是这块区的主人（A）
 *   ownerInvalidation?: boolean // 主人是否在做「让某行失效」
 * }} input
 * @returns {ConflictResolution}
 */
export function resolveZoneWrite(input) {
  const sameUriRows = Number.isInteger(input?.sameUriRows) ? input.sameUriRows : 0;
  // 主人做失效 ＝ 软删（行仍在、审计仍在）⇒ ⇒ 不是覆盖。
  if (input?.ownerInvalidation === true) {
    return { outcome: 'appended', rows: 0, merged: false, superseded: true };
  }
  // 家人写：只追加。同一 uri 已存在 ⇒ **两行都在**（各有落笔人），不合并、不覆盖。
  return {
    outcome: 'appended',
    rows: sameUriRows + 1,
    merged: false,
    superseded: false,
  };
}

/**
 * **共享写入的 uri 前缀**（契约 §6.2）。
 *
 * ⚠️ **前缀含 writer** ⇒ ⇒ 不同家人写的行**天然不同 uri**
 * ⇒ ⇒ 避开「同 uri 撞车」这条既有去重责任（hippo_store.rs:176-182）。
 *
 * @param {string} zone
 * @param {string} writerDeviceId
 * @param {string} contentHash
 * @returns {string}
 */
export function sharedWriteUri(zone, writerDeviceId, contentHash) {
  return `lan://${zone}/${writerDeviceId}/${contentHash}`;
}

/**
 * **落笔的人在记忆行 metadata 里的那一格**（契约 §4.3）。
 *
 * @param {{
 *   actor_device_id: string, actor_principal?: string, pair_id?: string,
 *   written_at: string, request_id?: string,
 * }} info
 * @returns {{ [LAN_WRITE_METADATA_KEY]: object }}
 */
export function buildWriteMetadata(info) {
  return {
    [LAN_WRITE_METADATA_KEY]: {
      actor_device_id: info.actor_device_id,
      actor_principal: info.actor_principal ?? null,
      pair_id: info.pair_id ?? null,
      written_at: info.written_at,
      request_id: info.request_id ?? null,
    },
  };
}