//! 白名单表 ＋ 「共享开着没有」那个开关 —— 两者都落在**数据根**下面。
//!
//! ## 为什么落在数据根（而不是 exe 同目录）
//!
//! 桌面端 release 档的**用户数据根**是 `%APPDATA%\shadow`（见
//! `crate::data_root`）⇒ ⇒ 升级时安装目录被整体替换**不影响**这一格
//! ⇒ ⇒ 白名单不会因为升级而丢。
//!
//! ## 两样东西
//!
//! | 文件 | 内容 | 谁写 |
//! |---|---|---|
//! | `lan-shared.json` | 白名单表（**大脑仓的 `AuthTable` 那一族**） | 大脑仓的 `AuthTable::save` |
//! | `lan-shared-settings.json` | 「共享开着没有」 | 本模块 |
//!
//! ⚠️ **默认关** —— 读不到那个开关文件 ⇒ 就当**关着**（fail-closed）。

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use encephalon::lan_shared::AuthTable;

/// 白名单表文件名（数据根下面）。
pub const TABLE_FILE: &str = "lan-shared.json";

/// 「共享开着没有」那个开关的文件名（数据根下面）。
pub const SETTINGS_FILE: &str = "lan-shared-settings.json";

/// **共享默认关** —— 用户没显式开启 ⇒ 局域网里看不到这台机器。
pub const DEFAULT_SHARING_ENABLED: bool = false;

/// 「共享开着没有」—— 持久化在数据根下面。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharingSettings {
    /// **默认 false**。
    pub sharing_enabled: bool,
}

impl Default for SharingSettings {
    fn default() -> Self {
        Self {
            sharing_enabled: DEFAULT_SHARING_ENABLED,
        }
    }
}

/// `AuthTable::load` 的两种可能形状都收（要么直接给表，要么给 `Result`）。
///
/// ⚠️ 这是**接口形状的容错**，不是「两种都支持」的许诺 —— 大脑仓那边
/// 定死一种之后，这一条 impl 就是多余的那条（编译器会把它标成未用）。
trait LoadOutcome {
    fn into_table(self) -> Result<AuthTable, String>;
}

impl LoadOutcome for AuthTable {
    fn into_table(self) -> Result<AuthTable, String> {
        Ok(self)
    }
}

impl LoadOutcome for Result<AuthTable, String> {
    fn into_table(self) -> Result<AuthTable, String> {
        self
    }
}

/// `AuthTable::save` 的两种可能形状都收（要么返回 `()`，要么返回 `Result`）。
trait SaveOutcome {
    fn into_result(self) -> Result<(), String>;
}

impl SaveOutcome for () {
    fn into_result(self) -> Result<(), String> {
        Ok(())
    }
}

impl SaveOutcome for Result<(), String> {
    fn into_result(self) -> Result<(), String> {
        self
    }
}

/// 数据根下面那两样东西的存取。
pub struct SharingStore {
    root: PathBuf,
}

impl SharingStore {
    /// 自建一个（指定数据根）。
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    /// 用**数据根**（release 档＝用户级目录）。
    pub fn from_data_root() -> Self {
        Self::new(crate::data_root::root())
    }

    /// 白名单表落在哪儿。
    pub fn table_path(&self) -> PathBuf {
        self.root.join(TABLE_FILE)
    }

    /// 开关落在哪儿。
    pub fn settings_path(&self) -> PathBuf {
        self.root.join(SETTINGS_FILE)
    }

    /// 读白名单表（**读不到 ⇒ 空表**，不编内容）。
    pub fn load_table(&self) -> AuthTable {
        let path = self.table_path();
        match AuthTable::load(&path).into_table() {
            Ok(table) => table,
            Err(e) => {
                tracing::warn!("读白名单表失败（按空表走）: {e}");
                AuthTable::default()
            }
        }
    }

    /// 写白名单表（**格式由大脑仓拥有** ⇒ ⇒ 只走 `AuthTable::save`）。
    pub fn save_table(&self, table: AuthTable) -> Result<(), String> {
        let path = self.table_path();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("建数据根失败 {}: {e}", parent.display()))?;
        }
        table.save(&path).into_result()
    }

    /// 读「共享开着没有」（**读不到 ⇒ 关着**）。
    pub fn load_settings(&self) -> SharingSettings {
        let path = self.settings_path();
        let text = match std::fs::read_to_string(&path) {
            Ok(t) => t,
            Err(_) => return SharingSettings::default(),
        };
        serde_json::from_str(&text).unwrap_or_default()
    }

    /// 写「共享开着没有」。
    pub fn save_settings(&self, settings: &SharingSettings) -> Result<(), String> {
        let path = self.settings_path();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("建数据根失败 {}: {e}", parent.display()))?;
        }
        let text = serde_json::to_string_pretty(settings)
            .map_err(|e| format!("开关序列化失败: {e}"))?;
        std::fs::write(&path, text).map_err(|e| format!("写开关失败 {}: {e}", path.display()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sharing_defaults_to_off() {
        // ⚠️ 「默认关」是这一族的地基 —— 读数不许变。
        assert!(!SharingSettings::default().sharing_enabled);
        assert!(!DEFAULT_SHARING_ENABLED);
    }

    #[test]
    fn the_settings_round_trip_through_the_data_root() {
        let dir = std::env::temp_dir().join(format!(
            "shadow-lan-shared-test-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        let store = SharingStore::new(dir.clone());
        // 读不到 ⇒ 关着
        assert!(!store.load_settings().sharing_enabled);
        store
            .save_settings(&SharingSettings {
                sharing_enabled: true,
            })
            .expect("开关必须能写下去");
        assert!(store.load_settings().sharing_enabled);
        // 关回去
        store
            .save_settings(&SharingSettings {
                sharing_enabled: false,
            })
            .expect("开关必须能写下去");
        assert!(!store.load_settings().sharing_enabled);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_table_and_the_switch_live_under_the_data_root() {
        let store = SharingStore::new(PathBuf::from("C:/data"));
        assert!(store.table_path().ends_with(TABLE_FILE));
        assert!(store.settings_path().ends_with(SETTINGS_FILE));
    }
}
