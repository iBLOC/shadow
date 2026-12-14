/**
 * 局域网大脑共享 —— 桌面端客户端（第 0 刀地基）。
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
 * ⚠️ **本刀不承载任何能力**：共享推理／共享记忆／共享文件是第 1–3 刀。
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
