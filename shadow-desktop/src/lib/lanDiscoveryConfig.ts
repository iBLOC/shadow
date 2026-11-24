/**
 * 「局域网大脑发现」开关 —— 桌面端把脑面放到局域网上的**显式**决定。
 *
 * ## 它管什么
 *
 * 开着 ⇒ 脑面（60080）宽绑到所有网卡 ＋ mDNS 自报 `_ibloc-brain._tcp`
 * ⇒ 手机端能在「局域网大脑」里发现这台桌面。Rust 侧的接线见
 * `src-tauri/src/lan_discovery_config.rs`（落盘 ＋ 启动时读）与
 * `telencephalon_http.rs`（按开关选绑定地址 ＋ 绑成功后自报）。
 *
 * ## ⚠️ 保存 ≠ 生效
 *
 * 绑哪儿是**启动时**定死的（与零信任客户端开关同一先例）⇒⇒ 保存只落盘，
 * **重启后生效** —— 界面必须把这句话说清楚。
 *
 * ## ⚠️ 这份配置里没有秘密
 *
 * admin token / shadow key 在**手机**的配置槽里，门照旧认凭据 ——
 * 这里只有一个布尔开关（落盘被拷走也换不来任何门）。
 */

import { safeInvoke, safeInvokeOrThrow } from './tauriSafe';

/** 没配过时的默认值（web 构建下也用这份渲染）。 */
export interface LanDiscoveryConfig {
  enabled: boolean;
}

export const DEFAULT_LAN_DISCOVERY_CONFIG: LanDiscoveryConfig = {
  enabled: false,
};

/** 读当前配置（web 构建回落默认值 ⇒ 卡照常渲染，保存时会明确报不可用）。 */
export async function getLanDiscoveryConfig(): Promise<LanDiscoveryConfig> {
  const cfg = await safeInvoke<unknown>(
    'lan_discovery_get_config',
    undefined,
    DEFAULT_LAN_DISCOVERY_CONFIG,
  );
  const r = (cfg ?? {}) as Record<string, unknown>;
  return { enabled: Boolean(r.enabled) };
}

/**
 * 保存开关。⚠️ 只落盘 —— 重启后生效。
 * 走 `safeInvokeOrThrow`，**不吞错**（吞了就是「点了保存没反应」）。
 */
export async function setLanDiscoveryEnabled(
  enabled: boolean,
): Promise<LanDiscoveryConfig> {
  const saved = await safeInvokeOrThrow<unknown>('set_lan_discovery_enabled', {
    enabled,
  });
  const r = (saved ?? {}) as Record<string, unknown>;
  return { enabled: Boolean(r.enabled) };
}
