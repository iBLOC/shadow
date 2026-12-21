//! **应用信息**（2026-12-21）—— 设置页「系统」那一节那张卡读的面。
//!
//! 用户原话：「桌面端设置 系统中增加 当前应用版本 构建时间等信息」。
//!
//! ## 真相源各归各家（不许复制一份）
//!
//! · **版本** → `AppHandle::package_info()`（tauri-build 从 `tauri.conf.json`
//!   的 `version` 注入）⇒ ⇒ 改版本只改一处，界面自动跟上；
//! · **构建时间** → 编译期环境变量 `SHADOW_BUILD_TIME`（`build.rs` 在构建时
//!   打上 UTC 时刻；外部注入同名变量可覆盖，可复现构建用）；
//! · **构建提交** → 编译期环境变量 `SHADOW_BUILD_COMMIT`（`build.rs` 跑
//!   `git rev-parse --short HEAD`；取不到 ⇒ 诚实写 `unknown`，不许编一个）；
//! · **平台** → `std::env::consts::{OS, ARCH}`（编译期常量，零依赖）。
//!
//! ## ⚠️ 读不到 ≠ 没有
//!
//! `option_env!` 而不是 `env!` —— 万一某个工具链没跑 build script
//! （rust-analyzer 偶尔这样），那几个字段落 `unknown`，**编译不许红**，
//! 界面拿到 `unknown` 也比拿不到编译错误强。

use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppBuildInfo {
    /// 应用版本（真相源 = `tauri.conf.json` 的 `version`）。
    pub version: String,
    /// 构建时间（UTC，ISO 8601 形状；`build.rs` 打进去）。
    pub build_time: String,
    /// 构建提交（git 短哈希；取不到 ⇒ `unknown`）。
    pub build_commit: String,
    /// 运行平台（如 `windows x86_64`）。
    pub platform: String,
}

/// **取应用信息** —— 设置页「系统」节那张卡从这一条读。
///
/// 前端 `safeInvoke('app_build_info')`（零参数、零可变状态 ⇒ 纯只读）。
#[tauri::command]
pub fn app_build_info(app: tauri::AppHandle) -> AppBuildInfo {
    // ⚠️ tauri 2.11 里 `package_info()` 是 `AppHandle` 的**固有方法**
    // （不经 Manager trait）⇒ ⇒ 这里**不 import** `tauri::Manager`
    // （import 了反而是 unused-import 警告，2026-12-21 冷编实测）。
    AppBuildInfo {
        version: app.package_info().version.to_string(),
        build_time: option_env!("SHADOW_BUILD_TIME").unwrap_or("unknown").to_string(),
        build_commit: option_env!("SHADOW_BUILD_COMMIT")
            .unwrap_or("unknown")
            .to_string(),
        platform: format!("{} {}", std::env::consts::OS, std::env::consts::ARCH),
    }
}

/// **Unix 秒 → `YYYY-MM-DDTHH:MM:SSZ`**（UTC）。
///
/// `build.rs` 与这一份**同一段算法**（civil-from-days，Howard Hinnant 那份
/// 公版推导）—— build.rs 是独立程序不能 include 本 crate，所以两边各放
/// 一份；判据（`#[cfg(test)]`）钉死在这一份上，build.rs 那一份是它的镜像。
///
/// ⚠️ **零依赖** —— 不为格式化一个时间戳引 chrono（桌面端依赖面已经够重）。
pub fn format_utc(unix_secs: u64) -> String {
    let days = (unix_secs / 86_400) as i64;
    let secs_of_day = unix_secs % 86_400;
    // civil-from-days：把「Unix 天数」翻成「公元年/月/日」。
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097; // [0, 146096]
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365; // [0, 399]
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); // [0, 365]
    let mp = (5 * doy + 2) / 153; // [0, 11]
    let d = doy - (153 * mp + 2) / 5 + 1; // [1, 31]
    let m = if mp < 10 { mp + 3 } else { mp - 9 }; // [1, 12]
    let year = if m <= 2 { y + 1 } else { y };
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
        year,
        m,
        d,
        secs_of_day / 3_600,
        (secs_of_day % 3_600) / 60,
        secs_of_day % 60
    )
}

#[cfg(test)]
mod tests {
    use super::format_utc;

    #[test]
    fn epoch_is_1970_01_01() {
        assert_eq!(format_utc(0), "1970-01-01T00:00:00Z");
    }

    #[test]
    fn known_instants_across_years() {
        // 20089 × 86400 = 1735689600 ⇒ 2025-01-01T00:00:00Z
        assert_eq!(format_utc(1_735_689_600), "2025-01-01T00:00:00Z");
        // 20454 × 86400 = 1767225600 ⇒ 2026-01-01T00:00:00Z（闰年 2024 过后 +365）
        assert_eq!(format_utc(1_767_225_600), "2026-01-01T00:00:00Z");
        // 同日 13:24:05
        assert_eq!(format_utc(1_735_689_600 + 13 * 3_600 + 24 * 60 + 5), "2025-01-01T13:24:05Z");
    }

    #[test]
    fn leap_day_survives() {
        // 2024-01-01 = 19723 天 × 86400 = 1704067200；2-29 是 1-01 + 31(1月) + 28(2月到28日)
        // = +59 天 ⇒ 19782 天 × 86400 = 1709164800 ⇒ 2024-02-29T00:00:00Z
        assert_eq!(format_utc(1_709_164_800), "2024-02-29T00:00:00Z");
    }
}
