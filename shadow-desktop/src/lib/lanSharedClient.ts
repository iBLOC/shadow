/**
 * 局域网大脑共享 —— 桌面端客户端（第 0 刀地基 ＋ 第 1 刀配对面／消费面）。
 *
 * ## 它调什么
 *
 * 后端命令（桌面端 Rust 侧 `shadow-desktop/src-tauri/src/lan_shared/`）：
 *   · `lan_shared_status`            —— 当前状态（开关／地址／本机身份／条目数）
 *   · `lan_shared_set_enabled`       —— 启停共享（**默认关**）
 *   · `lan_shared_identity`          —— 本机网络身份（device.id／SSID／网段）
 *   · `lan_shared_list`              —— 白名单条目
 *   · `lan_shared_add_current_peer`  —— **一键**把当前对端加进白名单（用户不手输网段）
 *   · `lan_shared_remove`            —— 移除一条
 *   · `lan_shared_browse`            —— 局域网里发现的大脑
 *
 * 配对面与消费面（第 1 刀）：
 *   · `lan_shared_pair_begin`        —— 生成配对码（**带外**：只走屏幕／二维码）
 *   · `lan_shared_pair_claims`       —— 待确认的认领
 *   · `lan_shared_pair_decide`       —— 批准／拒绝一条认领
 *   · `lan_shared_pair_list`         —— 已建立的配对
 *   · `lan_shared_pair_revoke`       —— 吊销一条配对
 *   · `lan_shared_pair_claim`        —— 用对端给的码去认领
 *   · `lan_shared_peer_infer`        —— 用对端算力跑一次推理
 *   · `lan_shared_audit_list`        —— 审计流水
 *   · `lan_shared_capabilities`      —— 本机能服务哪些能力（**逐档**给路由）
 *
 * 能力清单从后端取：`served === false` 的那一档**没有路由**
 * ⇒ ⇒ 前端不许把它列进可勾选清单（`video_gen` 就是这一档）。
 *
 * ⚠️ **第 0 刀只管地基**：共享推理／共享记忆／共享文件从第 1 刀起由后端逐档挂上来。
 * ⚠️ 白名单的判定是**三维合取**（设备 × 网段 × SSID）⇒ 后端判 ⇒ 前端不重复判。
 */

import { invoke } from '@tauri-apps/api/core';

export interface LanSharedIdentity {
  device_id: string;
  ssid: string | null;
  cidr: string | null;
  kind: string;
}

export interface LanSharedEntry {
  id: string;
  peer_device_id: string;
  cidr: string | null;
  ssid: string | null;
  require: string[];
  enabled: boolean;
  note: string | null;
}

export interface LanSharedStatus {
  running: boolean;
  addr: string | null;
  identity: LanSharedIdentity;
  entries: number;
  sharing_enabled: boolean;
}

export interface LanSharedPeer {
  name: string;
  host: string;
  port: number;
  device_id: string;
  capabilities: string[];
}

export async function lanSharedStatus(): Promise<LanSharedStatus> {
  return invoke<LanSharedStatus>('lan_shared_status');
}

export async function lanSharedSetEnabled(enabled: boolean): Promise<void> {
  await invoke('lan_shared_set_enabled', { enabled });
}

export async function lanSharedIdentity(): Promise<LanSharedIdentity> {
  return invoke<LanSharedIdentity>('lan_shared_identity');
}

export async function lanSharedList(): Promise<LanSharedEntry[]> {
  return invoke<LanSharedEntry[]>('lan_shared_list');
}

export async function lanSharedAddCurrentPeer(
  peerDeviceId: string,
  peerName?: string,
): Promise<LanSharedEntry> {
  return invoke<LanSharedEntry>('lan_shared_add_current_peer', {
    peerDeviceId,
    peerName: peerName ?? null,
  });
}

export async function lanSharedRemove(entryId: string): Promise<void> {
  await invoke('lan_shared_remove', { entryId });
}

export async function lanSharedBrowse(timeoutMs: number): Promise<LanSharedPeer[]> {
  return invoke<LanSharedPeer[]>('lan_shared_browse', { timeoutMs });
}

/* ── 配对面与消费面（第 1 刀） ────────────────────────────────────── */

/**
 * 授权面 —— 逐项能力／资源清单。
 *
 * v1 只有 `inference.capabilities` 与 `memory.modes` 有内容；
 * 其余三档一律传空数组（**不授**就是不给）。
 */
export interface LanSharedGrants {
  inference: { capabilities: string[] };
  files: { model_ids: string[] };
  memory: { zones: string[]; modes: string[] };
  agents: { names: string[] };
}

/** 一条**待确认**的认领（对方拿着配对码来要授权）。 */
export interface LanPairClaim {
  claim_id: string;
  code_masked: string;
  peer_device_id: string;
  peer_name: string | null;
  requested: string[];
  state: string;
  created_at: string;
  expires_at: string;
}

/** 一条**已建立**的配对（授权已生效或已被吊销）。 */
export interface LanPairGrant {
  pair_id: string;
  peer_device_id: string;
  peer_instance_name: string | null;
  grants: LanSharedGrants;
  issued_at: string;
  expires_at: string;
  revoked_at: string | null;
  /** 'active' | 'revoked' */
  state: string;
}

/** 认领的结果（granted／denied／expired ＋ 原因）。 */
export interface LanPairClaimResult {
  claim_id: string;
  state: string;
  expires_at: string;
  reason: string | null;
  peer_device_id: string | null;
  peer_instance_name: string | null;
  pair_id: string | null;
  grants: LanSharedGrants | null;
}

/** 一次推理的结果。 */
export interface LanInferResult {
  request_id: string;
  capability: string;
  model: string;
  output: { text: string; finish_reason: string };
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  latency_ms: number;
  served_by: string;
}

/** 审计流水的一行。 */
export interface LanAuditRow {
  at: string;
  actor: string;
  action: string;
  capability: string | null;
  result: string;
  reason: string | null;
  network: { kind: string; ssid: string | null; cidr: string | null; ssid_present: boolean };
  pair_id: string | null;
  request_id: string | null;
  model: string | null;
}

/**
 * 本机能服务哪些能力 —— **逐档**给路由。
 *
 * `served === false` 的那一档**没有路由** ⇒ 前端不许列进可勾选清单。
 */
export interface LanCapabilityCatalog {
  capabilities: { word: string; route: string | null; served: boolean }[];
  memory_modes: string[];
  routes: { infer: string; pair_claim: string; pair_claim_poll: string };
}

/** 配对码 —— **带外**分发（屏幕／二维码），绝不广播。 */
export interface LanPairBeginResult {
  code: string;
  expires_at: string;
  ttl_seconds: number;
}

/** 推理请求体 —— 形状固定为 `{ input: { messages: [...] } }`。 */
export interface LanInferRequestBody {
  input: { messages: { role: 'user' | 'assistant' | 'system'; content: string }[] };
}

export async function lanSharedPairBegin(ttlSeconds?: number): Promise<LanPairBeginResult> {
  if (ttlSeconds === undefined) {
    return invoke<LanPairBeginResult>('lan_shared_pair_begin');
  }
  return invoke<LanPairBeginResult>('lan_shared_pair_begin', { ttlSeconds });
}

export async function lanSharedPairClaims(): Promise<LanPairClaim[]> {
  return invoke<LanPairClaim[]>('lan_shared_pair_claims');
}

/**
 * 批准／拒绝一条认领。
 *
 * 拒绝时**不传** grants —— 那表示「什么都不给」。
 */
export async function lanSharedPairDecide(
  claimId: string,
  decision: 'approve' | 'deny',
  grants?: LanSharedGrants,
): Promise<void> {
  if (grants === undefined) {
    await invoke('lan_shared_pair_decide', { claimId, decision });
    return;
  }
  await invoke('lan_shared_pair_decide', { claimId, decision, grants });
}

export async function lanSharedPairList(): Promise<LanPairGrant[]> {
  return invoke<LanPairGrant[]>('lan_shared_pair_list');
}

export async function lanSharedPairRevoke(pairId: string): Promise<void> {
  await invoke('lan_shared_pair_revoke', { pairId });
}

export async function lanSharedPairClaim(
  peerDeviceId: string,
  code: string,
): Promise<LanPairClaimResult> {
  return invoke<LanPairClaimResult>('lan_shared_pair_claim', { peerDeviceId, code });
}

export async function lanSharedPeerInfer(
  peerDeviceId: string,
  capability: string,
  body: LanInferRequestBody,
): Promise<LanInferResult> {
  return invoke<LanInferResult>('lan_shared_peer_infer', { peerDeviceId, capability, body });
}

export async function lanSharedAuditList(limit: number): Promise<LanAuditRow[]> {
  return invoke<LanAuditRow[]>('lan_shared_audit_list', { limit });
}

export async function lanSharedCapabilities(): Promise<LanCapabilityCatalog> {
  return invoke<LanCapabilityCatalog>('lan_shared_capabilities');
}
