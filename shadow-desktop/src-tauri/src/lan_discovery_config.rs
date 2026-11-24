//! 「局域网大脑发现」的持久化开关 —— 桌面端把脑面放到局域网上的**显式**决定。
//!
//! ## 它管的是一句话：**「这台设备能不能被发现」**
//!
//! ⚠️ **用户裁定（2026-11-19）**：局域网发现**不绑共鸣**——它主要用于
//! **自己的设备组网**；而**共鸣复用这一条发现路径**（见 [`crate::mdns`]：
//! 两个用途共用同一套 browse/advertise 实现，按服务类型区分）。
//!
//! ## 背景
//!
//! 脑面（60080）的默认姿态是**回环**（`telencephalon_http::DEFAULT_ADDR`）——
//! 这是暴露面闸（`check-bind-exposure.mjs`）钉死的纪律：
//! **「这张面绑在哪儿」和「这张面锁没锁」是乘积关系 ⇒ 门锁上了但门对着
//! 局域网开着 ＝ 没锁。** 而手机那头（局域网后端模式）需要一个能连上的
//! 地址 ⇒ ⇒ 本模块把这个「放到局域网上」的决定做成**设置页里的开关**：
//! 落盘一份非密钥配置，启动时读它 ⇒ ⇒ 与用户手改 bind 参数走的是**同一个**
//! `telencephalon_http::serve` 接缝，行为零分叉。
//!
//! ## ⚠️ **打开才能被发现**（开关关着时是**两件事**同时不成立）
//!
//! ❶ **不自报** ⇒ ⇒ 局域网里的设备**扫不到**这台机器；
//! ❷ **只监听回环** ⇒ ⇒ 就算知道地址也**连不上**。
//!
//! ⇒ ⇒ 「能不能被发现」与「能不能被连上」是**同一件事**（同一枚开关）——
//! 这不是两条独立的纪律，是**一个姿态的两面**。
//!
//! ## ⚠️ 这份文件里**没有秘密**
//!
//! admin token / shadow key **不进**这份配置 —— 它们在手机的配置槽里
//! （`AppConfigService`），门照旧认凭据。LAN 上是**明文 HTTP** ⇒ 设置页
//! 必须把警示说清楚（欠账：TLS/配对握手另刀）。
//!
//! ## 生效时机：**下一次启动**
//!
//! 绑哪儿是 `telencephalon_http::serve` 在启动时定的 ⇒ ⇒ 保存只落盘，
//! **运行中不换面**（与 [`crate::ziti_client_config`] 同一先例）⇒ ⇒
//! 界面必须把「重启后生效」说清楚。
//!
//! ## mDNS 自报与绑定**同生**
//!
//! 开关开着 ⇒ 绑定成功之后才自报 `_ibloc-brain._tcp`；绑不上（重试中）
//! 就**不自报** —— 不广告一张不存在的脸。开关关着 ⇒ 既不宽绑也不自报，
//! 行为与今天一模一样。

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// 持久化的局域网发现配置（**非密钥**）。
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct LanDiscoveryConfig {
    /// 开关 —— 关着（默认）⇒ 回环绑定、不自报，行为与今天一致。
    #[serde(default)]
    pub enabled: bool,
}

/// 配置文件位置 —— 与 [`crate::ziti_client_config`] 同一个目录约定。
fn default_config_path() -> Option<PathBuf> {
    dirs::config_dir().map(|dir| dir.join("shadow").join("lan-discovery.json"))
}

/// 从 `path` 读配置。文件不存在 ⇒ `None`；**解析失败也 `None`**
/// （坏文件当成「没配」⇒ 回环姿态，绝不 panic）。
pub fn load_from(path: &Path) -> Option<LanDiscoveryConfig> {
    let text = std::fs::read_to_string(path).ok()?;
    match serde_json::from_str::<LanDiscoveryConfig>(&text) {
        Ok(cfg) => Some(cfg),
        Err(e) => {
            tracing::warn!("lan-discovery.json 解析失败（当成没配）: {e}");
            None
        }
    }
}

/// 把配置写到 `path`（父目录不存在就建）。
pub fn save_to(path: &Path, cfg: &LanDiscoveryConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("create {}: {e}", parent.display()))?;
    }
    let text = serde_json::to_string_pretty(cfg).map_err(|e| format!("serialize config: {e}"))?;
    std::fs::write(path, text).map_err(|e| format!("write {}: {e}", path.display()))
}

/// 启动时读开关 —— `telencephalon_http::serve` 用它决定绑回环还是绑局域网。
pub fn load_enabled() -> bool {
    load_enabled_with(&default_config_path().unwrap_or_default())
}

/// [`load_enabled`] 的可测形态（路径可注入）。
pub fn load_enabled_with(path: &Path) -> bool {
    if path.as_os_str().is_empty() {
        return false; // 拿不到 config_dir ⇒ 回环姿态
    }
    load_from(path).map(|cfg| cfg.enabled).unwrap_or(false)
}

/// 读当前配置（前端设置页用）。没配过 ⇒ 全默认（关）。
#[tauri::command]
pub fn lan_discovery_get_config() -> LanDiscoveryConfig {
    default_config_path()
        .and_then(|p| load_from(&p))
        .unwrap_or_default()
}

/// 保存开关（前端设置页用）。⚠️ **只落盘，运行中不换面** —— 重启后生效。
#[tauri::command]
pub fn set_lan_discovery_enabled(enabled: bool) -> Result<LanDiscoveryConfig, String> {
    let cfg = LanDiscoveryConfig { enabled };
    let Some(path) = default_config_path() else {
        return Err("这台机器没有可用的配置目录".to_string());
    };
    save_to(&path, &cfg)?;
    Ok(cfg)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "lan-discovery-config-test-{}-{tag}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir.join("lan-discovery.json")
    }

    #[test]
    fn roundtrip_preserves_enabled() {
        let path = temp_path("roundtrip");
        save_to(&path, &LanDiscoveryConfig { enabled: true }).unwrap();
        assert_eq!(load_from(&path), Some(LanDiscoveryConfig { enabled: true }));
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn missing_file_and_bad_json_read_as_disabled() {
        // ⚠️ 钉的是「坏文件绝不把面放到局域网上」—— 宁可回环，不可宽绑。
        let path = temp_path("missing");
        std::fs::remove_file(&path).ok();
        assert!(!load_enabled_with(&path));
        std::fs::write(&path, "{not json").unwrap();
        assert!(!load_enabled_with(&path));
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn empty_path_reads_as_disabled() {
        // 拿不到 config_dir 的机器 ⇒ 回环姿态（不 panic）。
        assert!(!load_enabled_with(Path::new("")));
    }

    #[test]
    fn disabled_explicitly_wins_over_nothing() {
        // 显式写了 enabled:false 与没文件是同一个姿态 —— 回环。
        let path = temp_path("disabled");
        save_to(&path, &LanDiscoveryConfig { enabled: false }).unwrap();
        assert!(!load_enabled_with(&path));
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
}
