//! **设备枚举层** —— 摄像头／麦克风／扬声器三类设备的**统一枚举面**。
//!
//! ## 为什么要有这一层（2026-12-20 设备选择刀）
//!
//! ① **webview 那一侧在打包桌面端里枚举不出东西** —— wry 0.55.1
//!    （tauri 2.11.2 锁定）的 `PermissionRequested` 只自动放行剪贴板
//!    ⇒ ⇒ `getUserMedia` 恒被拒（`NotAllowedError`）
//!    ⇒ ⇒ Chromium 那一侧的 `navigator.mediaDevices.enumerateDevices()`
//!    拿不到授权 ⇒ ⇒ **label 全空**、`deviceId` 是**每会话加盐**的哈希
//!    ⇒ ⇒ 拿它当真相源＝把「拿不到」写成「没有」。
//! ② **Rust 那一侧能拿到真名与稳定 id** —— WASAPI 的
//!    `PKEY_Device_FriendlyName`（真名）＋ endpoint id（稳定）⇒ ⇒
//!    **系统枚举是真相源**，浏览器那一层只是**兜底**（web 形态用）。
//!
//! ## 三类设备各走哪条（**不重复实现**）
//!
//! · **摄像头** —— `enumerate_uvc`（相机刀：`src-tauri/src/camera/`，
//!   Windows 走 Media Foundation）⇒ ⇒ **本模块不碰相机**。
//! · **麦克风／扬声器** —— 本模块（Windows 走 WASAPI 的
//!   `IMMDeviceEnumerator`；其它平台诚实报不支持）。
//!
//! ## id 口径（与相机那一格同形）
//!
//! · `device_id` ＝ `<前缀>_<FNV-1a64 平台路径>16 进制`（**短且稳定**
//!   ⇒ ⇒ 落盘的是它，不是平台路径）。
//! · `platform_path` ＝ 平台原生路径（WASAPI 的 endpoint id）——
//!   **点名用**它，UI 不用显示它。
//! · **「系统默认」不是一个设备** —— 它是哨兵值 `default`（前端那一侧
//!   的常量，见 `src/lib/devices.ts`）⇒ ⇒ 选它＝「不点名，让系统挑」。
//!
//! ## 不可用设备怎么表示
//!
//! **枚举得到但状态不对**（拔了／被禁用／不在位）⇒ ⇒ `state` 字段
//! 如实写 `unplugged`／`disabled`／`notpresent`，**不从列表里藏掉**
//! ⇒ ⇒ 界面能说「你选的那台现在不在」；而**一个都没枚举到**是另一件事
//! （枚举失败 ⇒ ⇒ 报错码，不许写成空列表）。

use serde::{Deserialize, Serialize};

/// **麦克风**这一类。
pub const KIND_MICROPHONE: &str = "microphone";
/// **扬声器**这一类。
pub const KIND_SPEAKER: &str = "speaker";

/// **「系统默认」的哨兵值** —— 与前端 `src/lib/devices.ts` 的
/// `DEFAULT_DEVICE_ID` **逐字相同**（两端各写一份常量，但**值必须一致**
/// ⇒ ⇒ 前端那侧有一条判据钉它）。
pub const DEFAULT_DEVICE_ID: &str = "default";

/// **设备状态位**（WASAPI `DEVICE_STATE` 的位值 —— 写成裸位值是为了让
/// 「状态位 ⇒ 状态名」这条规则留在**平台无关**的那一半，可单测）。
pub mod state_bits {
    /// 设备在工作。
    pub const ACTIVE: u32 = 0x1;
    /// 设备被禁用（设备面板里被关掉）。
    pub const DISABLED: u32 = 0x2;
    /// 设备不在位（拔了但驱动还留着记录）。
    pub const NOTPRESENT: u32 = 0x4;
    /// 设备被拔掉。
    pub const UNPLUGGED: u32 = 0x8;
}

/// **一台音频设备**（麦克风／扬声器）—— 前端 `DeviceDescriptor` 的
/// **同形**（camelCase）。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDeviceInfo {
    /// **稳定短 id**（见模块头的 id 口径）。
    pub device_id: String,
    /// 系统友好名（WASAPI 的 `PKEY_Device_FriendlyName`）。
    pub label: String,
    /// 设备类别（`microphone`／`speaker`）。
    pub kind: String,
    /// 枚举来源（今天恒 `system` —— 浏览器那一层是兜底，见前端）。
    pub source: String,
    /// 是不是这一类别的**系统默认设备**。
    pub is_default: bool,
    /// 设备状态（`active`／`disabled`／`unplugged`／`notpresent`／
    /// `unknown`）。
    pub state: String,
    /// 平台原生路径（WASAPI 的 endpoint id）—— **点名用**。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub platform_path: Option<String>,
}

#[derive(Debug, thiserror::Error)]
pub enum DeviceError {
    /// 这一平台还没有原生枚举（Linux／macOS 那一支）。
    #[error("device enumeration is not supported on this platform yet: {0}")]
    UnsupportedPlatform(String),
    /// 枚举失败（COM／属性存储那一层出错）。
    #[error("device enumeration failed: {0}")]
    EnumerateFailed(String),
}

impl DeviceError {
    /// **稳定的错误码**（序列化进前端；与 `video_source::CommandError`
    /// 同规矩 —— 界面按码说真话，不靠文案猜）。
    pub fn code(&self) -> &'static str {
        match self {
            Self::UnsupportedPlatform(_) => "DEVICES_UNSUPPORTED_PLATFORM",
            Self::EnumerateFailed(_) => "DEVICES_ENUMERATE_FAILED",
        }
    }
}

impl serde::Serialize for DeviceError {
    fn serialize<S: serde::Serializer>(&self, ser: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut s = ser.serialize_struct("DeviceError", 2)?;
        s.serialize_field("code", self.code())?;
        s.serialize_field("message", &self.to_string())?;
        s.end()
    }
}

// ── 平台分派 ────────────────────────────────────────────────────────────

#[cfg(target_os = "windows")]
mod wasapi;
#[cfg(not(target_os = "windows"))]
mod unsupported;

/// **枚举本机的麦克风与扬声器** —— 平台实现。
#[cfg(target_os = "windows")]
fn enumerate_platform() -> Result<Vec<AudioDeviceInfo>, DeviceError> {
    wasapi::enumerate()
}

/// **其它平台** —— 诚实说「不支持」。
#[cfg(not(target_os = "windows"))]
fn enumerate_platform() -> Result<Vec<AudioDeviceInfo>, DeviceError> {
    unsupported::enumerate()
}

/// **Tauri 命令：枚举本机的麦克风与扬声器**。
///
/// ⚠️ **异步**（不是同步命令）：COM 初始化 ＋ 跨进程查询要几毫秒
///    ⇒ ⇒ 同步命令会占住主线程 ⇒ ⇒ 界面会卡一下（同 `device_audio.rs`）。
#[tauri::command]
pub async fn enumerate_audio_devices() -> Result<Vec<AudioDeviceInfo>, DeviceError> {
    tauri::async_runtime::spawn_blocking(enumerate_platform)
        .await
        .map_err(|e| DeviceError::EnumerateFailed(format!("task join failed: {e}")))?
}

// ── 平台无关的纯逻辑（单测钉住；不碰任何平台 API）──────────────────────

/// **FNV-1a 64** —— 稳定短 id 的派生器（与相机那一格**同一把尺**：
/// 相机刀在 `camera/mod.rs` 里有同名同实现的 `fnv1a64` —— 两处各写
/// 一份是**已知重复**，但相机那份在**未合线的在飞面**上 ⇒ ⇒ 本刀不碰它；
/// 两份一旦同时在树上，合并时应收成一处）。
pub fn fnv1a64(s: &str) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.as_bytes() {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

/// **平台路径 → 稳定短 id**（前缀按类别分 ⇒ ⇒ 麦克风与扬声器不会撞号）。
pub fn short_id(kind: &str, platform_path: &str) -> String {
    format!("{}_{:016x}", id_prefix(kind), fnv1a64(platform_path))
}

/// **类别的 id 前缀**。
pub fn id_prefix(kind: &str) -> &'static str {
    match kind {
        KIND_MICROPHONE => "wasapi_in",
        KIND_SPEAKER => "wasapi_out",
        _ => "wasapi",
    }
}

/// **状态位 ⇒ 状态名**（纯函数 ⇒ 可测）。
///
/// ⚠️ **顺序有讲究** —— 位可以叠加（一个设备可能同时「未插」且
/// 「不在位」）⇒ ⇒ 先判「在工作」，再判「被禁用」，再判「被拔」，
/// 最后判「不在位」。
pub fn state_name(bits: u32) -> &'static str {
    if bits & state_bits::ACTIVE != 0 {
        "active"
    } else if bits & state_bits::DISABLED != 0 {
        "disabled"
    } else if bits & state_bits::UNPLUGGED != 0 {
        "unplugged"
    } else if bits & state_bits::NOTPRESENT != 0 {
        "notpresent"
    } else {
        "unknown"
    }
}

/// **默认设备怎么表示** —— 哨兵值，不是某个 id。
pub fn default_device_id() -> &'static str {
    DEFAULT_DEVICE_ID
}

/// **这台设备是不是这一类别的系统默认设备**（纯函数 ⇒ 可测）。
pub fn is_default_device(device_endpoint_id: &str, default_endpoint_id: Option<&str>) -> bool {
    match default_endpoint_id {
        Some(d) => d == device_endpoint_id,
        None => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_id_is_stable_prefixed_and_kind_scoped() {
        let a = short_id(KIND_MICROPHONE, r"{0.0.0.00000000}.{aaaa}");
        let b = short_id(KIND_MICROPHONE, r"{0.0.0.00000000}.{aaaa}");
        assert_eq!(a, b, "同一平台路径必须派生同一个 id");
        assert!(a.starts_with("wasapi_in_"), "麦克风前缀：{a}");
        assert_eq!(a.len(), "wasapi_in_".len() + 16);
        // ⇒ 同一个端点挂在麦克风与扬声器上 ⇒ id 必须不同（类别不同）。
        assert_ne!(a, short_id(KIND_SPEAKER, r"{0.0.0.00000000}.{aaaa}"));
    }

    #[test]
    fn state_name_reads_the_windows_device_state_bits() {
        assert_eq!(state_name(state_bits::ACTIVE), "active");
        assert_eq!(state_name(state_bits::DISABLED), "disabled");
        assert_eq!(state_name(state_bits::UNPLUGGED), "unplugged");
        assert_eq!(state_name(state_bits::NOTPRESENT), "notpresent");
        assert_eq!(state_name(0), "unknown");
        // 位可以叠加 ⇒ 「在工作」优先。
        assert_eq!(
            state_name(state_bits::ACTIVE | state_bits::UNPLUGGED),
            "active"
        );
    }

    #[test]
    fn default_device_is_a_sentinel_not_a_device() {
        assert_eq!(default_device_id(), "default");
        // ⇒ 一个真实设备的 id 永远不会撞上那个哨兵。
        assert_ne!(short_id(KIND_SPEAKER, "default"), DEFAULT_DEVICE_ID);
    }

    #[test]
    fn default_flag_only_when_endpoint_ids_match() {
        assert!(is_default_device("ep-1", Some("ep-1")));
        assert!(!is_default_device("ep-1", Some("ep-2")));
        assert!(!is_default_device("ep-1", None));
    }
}
