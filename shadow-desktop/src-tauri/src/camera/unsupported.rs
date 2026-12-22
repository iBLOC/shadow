//! 非 Windows 平台 —— **诚实失败**（`CAMERA_UNSUPPORTED_PLATFORM`）。
//!
//! ⚠️ 这里返回的是**错误**，不是空列表 —— 「还没实现」与「没有相机」是
//! 两件事，混在一起就是失败长得像成功（前台会拿到明确的错误码与文案，
//! 不猜）。接入路径：新增 `avfoundation.rs`（macOS）／`v4l2.rs`（Linux）
//! ＋ `mod.rs::backend()` 加一条分派 —— 类型与命令层一字不动。

use super::{CameraBackend, CameraDeviceInfo, CameraError, CameraFrame};

pub struct UnsupportedBackend;

const WHY: &str = "native camera backend is implemented for Windows (Media Foundation) only; \
see src-tauri/src/camera/mod.rs for the per-platform module layout";

impl CameraBackend for UnsupportedBackend {
    fn enumerate(&self) -> Result<Vec<CameraDeviceInfo>, CameraError> {
        Err(CameraError::UnsupportedPlatform(WHY.into()))
    }

    fn capture(&self, _device_id: Option<&str>) -> Result<CameraFrame, CameraError> {
        Err(CameraError::UnsupportedPlatform(WHY.into()))
    }

    fn formats(
        &self,
        _device_id: Option<&str>,
    ) -> Result<Vec<super::CameraFormatInfo>, CameraError> {
        Err(CameraError::UnsupportedPlatform(WHY.into()))
    }
}
