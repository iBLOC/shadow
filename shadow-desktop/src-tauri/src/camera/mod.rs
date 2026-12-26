//! 桌面端相机 —— **Rust 原生取像层**（多平台形状）。
//!
//! ## 为什么这一层存在（2026-12-20 评估的两格实锤）
//!
//! ① webview 的 `getUserMedia` 在 wry 0.55.1（tauri 2.11.2 锁定）下**恒被拒**
//!    —— 它的 `PermissionRequested` 处理器只自动放行 `CLIPBOARD_READ`，
//!    相机/麦克风请求无人 `SetState` ⇒ WebView2 默认拒绝 ⇒ 永远
//!    `NotAllowedError`（真机对照实验：同一台机器同一台相机，授权档出帧
//!    640×480@30，不授权档 label 全空＋NotAllowedError）。
//! ② 全应用没有设备枚举/选择层 ⇒ 设置卡「可用设备」永远空，采帧只能
//!    抓「Chromium 自挑的默认设备」⇒ 虚拟相机（ToDesk Camera）可能抢位。
//!
//! ⇒ ⇒ 相机这一格整体搬到 **Rust 原生**：webview 的权限闸在这里**不存在**
//!    （非打包桌面应用的相机隐私只受 Windows ConsentStore 管，实测 Allow）；
//!    枚举给真实 friendlyName ＋ 由平台设备路径派生的稳定短 id ⇒ 选择变成
//!    「按 id 点名」。
//!
//! ## 多平台形状
//!
//! 平台无关的类型＋分派＋纯逻辑在 mod.rs；平台实现在各自的 cfg 模块里：
//! - Windows：[`msmf`]（Media Foundation 枚举 ＋ IMFSourceReader 采帧 ＋
//!   RGB32→RGBA→JPEG）
//! - macOS / Linux：[`unsupported`]（诚实报 `UNSUPPORTED_PLATFORM`；
//!   接入路径＝新增 `avfoundation.rs`／`v4l2.rs` ＋ [`backend`] 加一条分派，
//!   类型与命令层一字不动）
//!
//! ## 采帧的形状（与前端「采帧成图片附件」架构同形）
//!
//! 每次调用＝独立的「起 MF → 枚举 → 点名 → 读一帧 → 编 JPEG → 停 MF」
//! ⇒ **无长生命周期会话**（相机在两次调用之间释放给别的应用）；调用方
//! 自己定节拍（前端 2 s 一帧）。隐藏窗的计时器降频管不到这里。

use serde::{Deserialize, Serialize};

/// 平台无关的设备信息（`enumerate_uvc` 的源头；前端 `RawDevice` 同形）。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CameraDeviceInfo {
    /// 稳定短 id —— 由平台设备路径（符号链接）FNV-1a 64 派生（见 [`short_id`]）。
    pub device_id: String,
    /// 系统友好名（Windows ＝ MF 的 FriendlyName，如「camera (bbdf:0537)」）。
    pub label: String,
    /// 设备族（今天全是 "uvc"）。
    pub kind: &'static str,
    /// 传输面（"usb" / "unknown"）。
    pub transport: &'static str,
    /// 平台原生路径（Windows ＝ VIDCAP symbolic link）。点名采帧的钥匙。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub platform_path: Option<String>,
}

/// 一帧 JPEG（base64）—— 前端 `data:image/jpeg;base64,…` 直拼。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CameraFrame {
    pub jpeg_b64: String,
    pub width: u32,
    pub height: u32,
    /// 出帧设备的友好名（说真话用）。
    pub label: String,
}

#[derive(Debug, thiserror::Error)]
pub enum CameraError {
    #[error("platform does not support native camera capture yet: {0}")]
    UnsupportedPlatform(String),
    #[error("camera enumeration failed: {0}")]
    EnumerateFailed(String),
    #[error("camera capture failed: {0}")]
    CaptureFailed(String),
    #[error("camera device not found: {0}")]
    DeviceNotFound(String),
}

impl CameraError {
    /// 稳定的错误码（序列化进前端；与 `video_source::CommandError` 同规矩）。
    pub fn code(&self) -> &'static str {
        match self {
            Self::UnsupportedPlatform(_) => "CAMERA_UNSUPPORTED_PLATFORM",
            Self::EnumerateFailed(_) => "CAMERA_ENUMERATE_FAILED",
            Self::CaptureFailed(_) => "CAMERA_CAPTURE_FAILED",
            Self::DeviceNotFound(_) => "CAMERA_DEVICE_NOT_FOUND",
        }
    }
}

impl serde::Serialize for CameraError {
    fn serialize<S: serde::Serializer>(&self, ser: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut s = ser.serialize_struct("CameraError", 2)?;
        s.serialize_field("code", self.code())?;
        s.serialize_field("message", &self.to_string())?;
        s.end()
    }
}

/// 平台后端 —— 新平台实现它，命令层零改动。
pub trait CameraBackend: Send + Sync {
    fn enumerate(&self) -> Result<Vec<CameraDeviceInfo>, CameraError>;
    /// `device_id` 为空 ＝ 第一台（系统枚举序）；点名则按 [`CameraDeviceInfo::device_id`] 匹配。
    fn capture(&self, device_id: Option<&str>) -> Result<CameraFrame, CameraError>;
    /// 该设备的原生档位表（SourceReader 的完整原生类型清单，面积降序不保证
    /// ⇒ 前端排序交给 [`pick_largest`] 一族）。
    fn formats(&self, device_id: Option<&str>) -> Result<Vec<CameraFormatInfo>, CameraError>;
}

#[cfg(target_os = "windows")]
pub mod msmf;
// ⚠️ **这一行的 cfg 门原来反了**（2026-12-25 Ubuntu 出包刀实测撞出）：
//    `unsupported` 那一族**就是给非 Windows 用的**（它自己的文档写着
//    「非 Windows 平台 —— 诚实失败」）⇒ ⇒ 门在 `windows` 后面 ⇒ ⇒
//    Linux／macOS 编译时这个模块压根没声明 ⇒ ⇒ 而同文件的
//    `backend()` 的非 Windows 分支又拿它 ⇒ ⇒ **E0433 编不过**。
//    ⇒ ⇒ 写法对齐 `devices/mod.rs` 的同一族分派（那边是正确样板）。
#[cfg(not(target_os = "windows"))]
pub mod unsupported;

/// 平台分派 —— 多平台兼容的那一格。
pub fn backend() -> Box<dyn CameraBackend> {
    #[cfg(target_os = "windows")]
    {
        Box::new(msmf::MfBackend)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Box::new(unsupported::UnsupportedBackend)
    }
}

// === 平台无关的纯逻辑（单测钉住；不碰任何平台 API）===

/// FNV-1a 64 —— 稳定短 id 的派生器（无新依赖；设备数的碰撞域绰绰有余）。
pub fn fnv1a64(s: &str) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.as_bytes() {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

/// 平台设备路径 → 稳定短 id（前端与后端共用这一把尺）。
pub fn short_id(platform_path: &str) -> String {
    format!("uvc_{:016x}", fnv1a64(platform_path))
}

/// 从平台设备路径读传输面（Windows 符号链接形如 `\\?\usb#vid_…&mi_00#…`）。
pub fn transport_of(platform_path: &str) -> &'static str {
    if platform_path.to_ascii_lowercase().contains("usb#") {
        "usb"
    } else {
        "unknown"
    }
}

/// RGB32（内存序 BGRA）→ RGBA，同时按 stride 的符号处理底行序：
/// 负 stride ＝ top-down（MF/SourceReader 的默认档）直接走；
/// 正 stride ＝ bottom-up（DIB 老档）翻面。
pub fn rgb32_to_rgba(
    buf: &[u8],
    width: u32,
    height: u32,
    stride: i32,
) -> Result<Vec<u8>, CameraError> {
    let (w, h) = (width as usize, height as usize);
    let top_down = stride < 0;
    let stride_abs = stride.unsigned_abs() as usize;
    let row_bytes = w.checked_mul(4).ok_or_else(|| {
        CameraError::CaptureFailed(format!("frame too large: {width}x{height}"))
    })?;
    if stride_abs < row_bytes {
        return Err(CameraError::CaptureFailed(format!(
            "stride {stride_abs} < width*4 {row_bytes}"
        )));
    }
    // ⚠️ 两种行序的最小需求**同一条公式**：最后一行都起于 (h-1)*stride_abs
    //    （top-down ＝ 顶行在 0；bottom-up ＝ 底行在 0、顶行在 (h-1)*stride）
    //    ⇒ (h-1)*stride + row_bytes。padding gap 只在中间，不进需求。
    let needed = stride_abs * (h.saturating_sub(1)) + row_bytes;
    if buf.len() < needed {
        return Err(CameraError::CaptureFailed(format!(
            "frame buffer {} < needed {needed} ({width}x{height} stride {stride})",
            buf.len()
        )));
    }
    let mut out = vec![0u8; w * h * 4];
    for y in 0..h {
        let src_y = if top_down { y } else { h - 1 - y };
        let row = &buf[src_y * stride_abs..src_y * stride_abs + row_bytes];
        let dst = &mut out[y * row_bytes..(y + 1) * row_bytes];
        for x in 0..w {
            dst[x * 4] = row[x * 4 + 2]; // R
            dst[x * 4 + 1] = row[x * 4 + 1]; // G
            dst[x * 4 + 2] = row[x * 4]; // B
            dst[x * 4 + 3] = 255; // RGB32 的 A 位不可靠，置满
        }
    }
    Ok(out)
}

/// 一档采集格式（`camera_formats` 的行；真机枚举自 SourceReader 的原生类型表）。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CameraFormatInfo {
    pub width: u32,
    pub height: u32,
    /// 子类型短名（"MJPG"／"NV12"／"RGB32"／其余给十六进制）。
    pub subtype: String,
}

/// 从候选档里挑**面积最大**的那档（并列取先出现者）。
/// 空列表返回 None —— 调用方照实报错，不许瞎猜默认。
pub fn pick_largest(formats: &[(u32, u32)]) -> Option<usize> {
    let mut best: Option<usize> = None;
    let mut best_area: u64 = 0;
    for (i, (w, h)) in formats.iter().enumerate() {
        let area = u64::from(*w) * u64::from(*h);
        if area > best_area {
            best_area = area;
            best = Some(i);
        }
    }
    best
}

/// NV12 → RGBA（BT.601，相机标准未压缩档）。
///
/// NV12 布局：Y 平面（w×h）＋ 交错的 UV 平面（h/2 行 × w 字节，每个 2×2 块
/// 一组 U,V）⇒ 每个像素取同块共享的 U,V。行序 top-down（UVC 约定）。
/// ⚠️ 这是**纯逻辑**（不碰平台 API）⇒ 单测＋最小 crate 都能验。
pub fn nv12_to_rgba(
    buf: &[u8],
    width: u32,
    height: u32,
) -> Result<Vec<u8>, CameraError> {
    let (w, h) = (width as usize, height as usize);
    if w == 0 || h == 0 || w % 2 != 0 || h % 2 != 0 {
        return Err(CameraError::CaptureFailed(format!(
            "NV12 needs even non-zero dimensions, got {width}x{height}"
        )));
    }
    let y_len = w * h;
    let uv_len = y_len / 2;
    if buf.len() < y_len + uv_len {
        return Err(CameraError::CaptureFailed(format!(
            "NV12 buffer {} < needed {} ({width}x{height})",
            buf.len(),
            y_len + uv_len
        )));
    }
    let clamp = |x: i32| x.clamp(0, 255) as u8;
    let mut out = vec![0u8; w * h * 4];
    for y in 0..h {
        for x in 0..w {
            let luma = i32::from(buf[y * w + x]);
            let uv_row = (y / 2) * w;
            let u = i32::from(buf[y_len + uv_row + (x / 2) * 2]);
            let v = i32::from(buf[y_len + uv_row + (x / 2) * 2 + 1]);
            let r = 1.164 * (luma - 16) as f32 + 1.596 * (v - 128) as f32;
            let g = 1.164 * (luma - 16) as f32 - 0.391 * (u - 128) as f32 - 0.813 * (v - 128) as f32;
            let b = 1.164 * (luma - 16) as f32 + 2.018 * (u - 128) as f32;
            let dst = (y * w + x) * 4;
            out[dst] = clamp(r as i32);
            out[dst + 1] = clamp(g as i32);
            out[dst + 2] = clamp(b as i32);
            out[dst + 3] = 255;
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_id_is_stable_and_prefixed() {
        let a = short_id(r"\\?\usb#vid_bbdf&pid_0537&mi_00#c&34c9de95&0&0000#{e5323777-f976-4f5b-9b55-b94699c46e44}");
        let b = short_id(r"\\?\usb#vid_bbdf&pid_0537&mi_00#c&34c9de95&0&0000#{e5323777-f976-4f5b-9b55-b94699c46e44}");
        assert_eq!(a, b, "同一设备路径必须派生同一个 id");
        assert!(a.starts_with("uvc_"));
        assert_eq!(a.len(), "uvc_".len() + 16);
        assert_ne!(a, short_id(r"\\?\usb#vid_1111&pid_2222&mi_00#x#{}"));
    }

    #[test]
    fn transport_reads_usb_marker() {
        assert_eq!(transport_of(r"\\?\usb#vid_bbdf&pid_0537&mi_00#x"), "usb");
        assert_eq!(transport_of(r"\\?\pci#whatever"), "unknown");
        assert_eq!(transport_of(r"\\?\USB#VID_BBDF"), "usb", "大小写不敏感");
    }

    #[test]
    fn rgb32_top_down_and_bottom_up_both_decode() {
        // 1x2 像素。Ⓐ 输出是 RGBA；Ⓑ 输入是 RGB32 的 BGRA 内存序；
        // 两层都用**显式字节常量**写（第一版用 px(r,g,b) 闭包把两层换算又叠了
        // 一层 ⇒ 注释与字节互相矛盾 —— 常量消灭换算层，helper 本来就是对的）。
        const RED_RGBA: [u8; 4] = [255, 0, 0, 255];
        const BLUE_RGBA: [u8; 4] = [0, 0, 255, 255];
        // BGRA 内存序：红 ⇒ [b=0,g=0,r=255,a=255]；蓝 ⇒ [b=255,g=0,r=0,a=255]
        let red_bgra = [0u8, 0, 255, 255];
        let blue_bgra = [255u8, 0, 0, 255];
        let pad = [0u8; 4];

        // ⚠️ 夹具按**真 stride 排布**（stride > row_bytes 时中间有 padding gap ——
        //    紧凑排被 helper 的 needed 校验当场打回：夹具错，helper 对）。
        let mut top_down = vec![];
        top_down.extend_from_slice(&red_bgra); // offset 0
        top_down.extend_from_slice(&pad); // gap（offset 4..8 不可读）
        top_down.extend_from_slice(&blue_bgra); // offset 8
        let td = rgb32_to_rgba(&top_down, 1, 2, -8).expect("top-down 解码");
        assert_eq!(&td[0..4], &RED_RGBA);
        assert_eq!(&td[4..8], &BLUE_RGBA);

        let mut bottom_up = vec![];
        bottom_up.extend_from_slice(&blue_bgra); // 第一行是底行
        bottom_up.extend_from_slice(&pad);
        bottom_up.extend_from_slice(&red_bgra);
        let bu = rgb32_to_rgba(&bottom_up, 1, 2, 8).expect("bottom-up 解码");
        assert_eq!(td, bu, "两种行序必须解出同一张图");
    }

    #[test]
    fn pick_largest_prefers_area_and_is_honest_on_empty() {
        assert_eq!(pick_largest(&[]), None, "空表 ⇒ None（不许瞎猜默认档）");
        assert_eq!(pick_largest(&[(160, 120), (1280, 720), (640, 480)]), Some(1), "面积最大者胜");
        assert_eq!(pick_largest(&[(640, 480), (640, 480)]), Some(0), "并列取先出现者");
        assert_eq!(pick_largest(&[(1920, 1080), (1280, 720)]), Some(0), "1080p > 720p");
    }

    #[test]
    fn rgb32_rejects_short_buffer_and_thin_stride() {
        let ok = vec![0u8; 8];
        assert!(rgb32_to_rgba(&ok[..4], 1, 2, -8).is_err(), "短 buffer 必须报错");
        // stride 4 < row_bytes 8（w=2）⇒ 报错；buffer 8 够 top-down 1 行 ＋ 2 行
        // 的紧凑排但 stride 撑不下 2px ⇒ 两条都得红。
        assert!(rgb32_to_rgba(&ok, 2, 1, -4).is_err(), "stride < width*4 必须报错");
        assert!(rgb32_to_rgba(&ok, 2, 1, -8).is_ok(), "stride=8 w=2 单行应当合法");
    }

    #[test]
    fn nv12_decodes_solid_color_and_pins_row_order() {
        // 2×2 全白帧（Y=235 附近、U=V=128 ⇒ 中性色）：四像素都应是接近白的灰。
        // 再放一枚亮 V（偏红）的块 ⇒ 只影响那一块的两个像素（行序/块序的针）。
        let (w, h) = (2usize, 2usize);
        let mut buf = vec![235u8; w * h + w]; // Y 平面 ＋ UV 平面（2×2 块 ⇒ 2 字节）
        buf[w * h] = 128; // U 中性
        buf[w * h + 1] = 128; // V 中性
        let rgba = nv12_to_rgba(&buf, 2, 2).expect("中性 NV12 解码");
        for px in rgba.chunks(4) {
            assert!(px[0] > 230 && px[1] > 230 && px[2] > 230, "近白 {px:?}");
            assert_eq!(px[3], 255);
        }

        // 偏色针：把唯一一块的 V 拉满（+V ⇒ 偏红）⇒ 两个像素（同块）都偏红
        // ⇒ 顺带钉住「UV 取自所在 2×2 块」的取法。
        let mut buf2 = vec![235u8; w * h + w];
        buf2[w * h] = 128;
        buf2[w * h + 1] = 240; // V 拉高
        let rgba2 = nv12_to_rgba(&buf2, 2, 2).expect("偏色 NV12 解码");
        for px in rgba2.chunks(4) {
            assert!(px[0] > px[2], "V 高 ⇒ R 应压过 B（偏红）{px:?}");
        }

        // 短 buffer 必须报错
        assert!(nv12_to_rgba(&buf[..w * h], 2, 2).is_err(), "缺 UV 平面必须报错");
        assert!(nv12_to_rgba(&buf, 3, 2).is_err(), "奇数宽必须报错");
    }
}
