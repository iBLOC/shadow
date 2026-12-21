//! **其它平台的音频设备枚举** —— **诚实报不支持**。
//!
//! ⚠️ **为什么不是「返回空列表」** —— 空列表与「这台机器上真的没有
//!    麦克风／扬声器」**长得一模一样** ⇒ ⇒ 界面会显示「一个设备都没有」
//!    ⇒ ⇒ 而真相是「这一格还没实现」⇒ ⇒ 那是「失败长得像成功」。
//!    ⇒ ⇒ 报错误码（`DEVICES_UNSUPPORTED_PLATFORM`）⇒ ⇒ 前端能把
//!    「不支持」与「没有」**分成两句话说**。
//!
//! ⚠️ **接入路径（不另起一套）** —— macOS 走 CoreAudio
//!    （`AudioObjectGetPropertyData` ＋ `kAudioHardwarePropertyDevices`，
//!    与 `device_audio.rs` 的那层薄 FFI 同形）；Linux 走 ALSA／PipeWire
//!    （或 `cpal` —— 它**已在依赖图里**〔经 `rodio`〕，但它在 Windows
//!    上**不暴露稳定设备 id**⇒ ⇒ 不能当真相源）。
//!    ⇒ ⇒ 两条路都只加**一个平台模块**，类型与命令层一字不动。

use super::{AudioDeviceInfo, DeviceError};

/// **其它平台** —— 报不支持（不是「没有设备」）。
pub(super) fn enumerate() -> Result<Vec<AudioDeviceInfo>, DeviceError> {
    Err(DeviceError::UnsupportedPlatform(
        "audio device enumeration is implemented for Windows (WASAPI) only".to_string(),
    ))
}
